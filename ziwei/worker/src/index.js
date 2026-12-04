// ziwei-api — 자미두수 명반 해석 중계 Worker
// 브라우저(GitHub Pages) → 이 Worker(API 키 보관, 하루 예산 검사) → Anthropic Claude API(스트리밍) → 브라우저
// 키는 Cloudflare 비밀값 ANTHROPIC_API_KEY에만 있고, 페이지 코드에는 없다.
import { DurableObject } from 'cloudflare:workers';
import { SYSTEM_PROMPT } from './prompt.js';

const MAX_TOKENS = { QUICK: 5000, STANDARD: 14000, DEEP: 24000 };
// 100만 토큰당 달러: [입력, 출력, 캐시 쓰기(5분), 캐시 읽기] — 2026-12 Claude API 가격표 기준
const PRICE = {
  'claude-sonnet-5-5': [2, 10, 2.5, 0.1],
  'claude-haiku-5-5': [0.1, 0.5, 0.125, 0.01],
  'claude-opus-5-5': [4, 20, 5, 0.2]
};
const AVG_USD = { 'claude-sonnet-5-5': 0.1, 'claude-haiku-5-5': 0.006, 'claude-opus-5-5': 0.2 }; // '보통' 1회 평균(남은 횟수 안내용)
const MICRO = 1e6; // 저장은 마이크로달러 정수
const priceOf = (m) => PRICE[m] || PRICE['claude-sonnet-5-5'];
const reserveUsd = (m, mode) => { const p = priceOf(m); return (12000 * p[0] + MAX_TOKENS[mode] * p[1]) / 1e6; };

// 하루 지출(실제 토큰 기준)·횟수·연결별 횟수를 원자적으로 세는 저장소. 무료 플랜의 SQLite 기반 Durable Object 하나만 쓴다.
// 요청을 시작할 때 최대 비용을 예약하고, 끝나면 실제 사용량으로 정산한다.
export class Limiter extends DurableObject {
  async roll(day) { const s = this.ctx.storage; if ((await s.get('day')) !== day) { await s.deleteAll(); await s.put('day', day); } }
  async take(day, ip, o) {
    await this.roll(day);
    const s = this.ctx.storage;
    const spent = (await s.get('u')) || 0, n = (await s.get('n')) || 0, mine = (await s.get('i:' + ip)) || 0;
    const res = Math.round(o.reserve * MICRO), bud = Math.round(o.budget * MICRO);
    if (mine >= o.perIp) return { ok: false, reason: 'ip' };
    if (n >= o.maxCount || spent + res > bud) return { ok: false, reason: 'daily' };
    await s.put('u', spent + res); await s.put('n', n + 1); await s.put('i:' + ip, mine + 1);
    return { ok: true, leftUsd: (bud - spent - res) / MICRO };
  }
  async settle(day, reserve, actual, refundCount, ip) {
    const s = this.ctx.storage;
    if ((await s.get('day')) !== day) return;
    const spent = (await s.get('u')) || 0;
    await s.put('u', Math.max(0, spent - Math.round(reserve * MICRO) + Math.round(actual * MICRO)));
    if (refundCount) {
      const n = (await s.get('n')) || 0, mine = (await s.get('i:' + ip)) || 0;
      await s.put('n', Math.max(0, n - 1)); await s.put('i:' + ip, Math.max(0, mine - 1));
    }
  }
  async peek(day) {
    const s = this.ctx.storage;
    if ((await s.get('day')) !== day) return { spent: 0, n: 0 };
    return { spent: ((await s.get('u')) || 0) / MICRO, n: (await s.get('n')) || 0 };
  }
}

const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n).trim();

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

function friendly(status, text) {
  if (status === 401 || status === 403) return '서버의 API 키가 맞지 않거나 권한이 없습니다. (관리자 확인 필요)';
  if (/credit balance/i.test(text)) return 'API 잔액이 부족합니다. (관리자 확인 필요)';
  if (status === 429) return '요청이 몰려 잠시 막혔습니다. 1분 뒤 다시 시도해 주세요.';
  if (status === 529 || status >= 500) return 'Claude 서버가 혼잡합니다. 잠시 뒤 다시 시도해 주세요.';
  return '해석 요청이 거절되었습니다. (' + status + ')';
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const okOrigin = allowed.length === 0 || allowed.includes(origin);
    const cors = okOrigin && origin ? {
      'Access-Control-Allow-Origin': origin, Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Expose-Headers': 'x-left-today', 'Access-Control-Max-Age': '86400'
    } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });

    const model = env.MODEL || 'claude-sonnet-5-5', avg = AVG_USD[model] || 0.1;
    const budget = +env.DAILY_BUDGET_USD || 7, perIp = +env.PER_IP_DAILY || 5, maxCount = +env.DAILY_LIMIT || 400;
    const lim = env.LIMITER.get(env.LIMITER.idFromName('global')), day = kstDay();

    if (url.pathname === '/health') {
      const pk = await lim.peek(day), leftN = Math.max(0, maxCount - pk.n);
      return json({ ok: true, ai: !!env.ANTHROPIC_API_KEY, code: !!env.ACCESS_CODE, model, perIp, left: leftN, estLeft: Math.min(leftN, Math.floor(Math.max(0, budget - pk.spent) / avg)) }, 200, cors);
    }
    if (url.pathname !== '/interpret' || req.method !== 'POST') return json({ error: 'not_found' }, 404, cors);
    if (!okOrigin) return json({ error: 'origin', message: '허용되지 않은 사이트에서 온 요청입니다.' }, 403, cors);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_key', message: '서버에 API 키가 아직 설정되지 않았습니다.' }, 503, cors);

    let b;
    try { b = await req.json(); } catch (e) { return json({ error: 'bad_json', message: '요청 형식이 잘못되었습니다.' }, 400, cors); }
    const chart = clip(b.chart, 9000);
    if (chart.length < 300 || chart.indexOf('[명반 원문]') !== 0 || chart.indexOf('[12궁]') < 0 || chart.indexOf('[四化 요약') < 0)
      return json({ error: 'bad_chart', message: '명반 형식이 올바르지 않습니다. 사이트에서 명반을 다시 만들어 주세요.' }, 400, cors);
    if (env.ACCESS_CODE && clip(b.code, 100) !== env.ACCESS_CODE) return json({ error: 'code', message: '초대 코드가 맞지 않습니다.' }, 401, cors);
    const mode = MAX_TOKENS[b.mode] ? b.mode : 'STANDARD';

    const ip = req.headers.get('CF-Connecting-IP') || 'unknown', reserve = reserveUsd(model, mode);
    const r = await lim.take(day, ip, { budget, reserve, perIp, maxCount });
    if (!r.ok) return json({ error: 'limit', message: r.reason === 'ip' ? '오늘 이 연결에서 받을 수 있는 해석 횟수(' + perIp + '회)를 다 썼습니다. 내일 다시 이용해 주세요.' : '오늘 사이트 전체 해석 예산을 다 썼습니다. 내일 다시 시도해 주세요.' }, 429, cors);
    const refund = () => ctx.waitUntil(lim.settle(day, reserve, 0, true, ip));

    const user = [
      '<user_input>', 'OUTPUT MODE: ' + mode, '',
      '현재 나이: ' + clip(b.age, 12), '대운 경계 여부: ' + clip(b.edge, 12), '해석 기준일: ' + clip(b.date, 20),
      '특히 궁금한 영역: ' + (clip(b.focus, 30) || '전체'), '현재 직업·학업 상태: ' + clip(b.status, 200),
      '현재 고민: ' + clip(b.concern, 600), '피하고 싶은 해석 방식: ' + clip(b.avoid, 200), '', chart, '</user_input>'
    ].join('\n');

    let up;
    try {
      up = await fetch((env.API_BASE || 'https://api.anthropic.com') + '/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' },
        body: JSON.stringify({
          model, max_tokens: MAX_TOKENS[mode], stream: true,
          output_config: { effort: env.EFFORT || 'medium' },
          system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: user }]
        })
      });
    } catch (e) { refund(); return json({ error: 'upstream', message: 'Claude 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' }, 502, cors); }
    if (!up.ok || !up.body) {
      const t = await up.text().catch(() => '');
      refund();
      return json({ error: 'upstream', status: up.status, message: friendly(up.status, t) }, 502, cors);
    }

    // 흘려보내면서 실제 토큰 사용량을 읽어 정산한다. 끝나든, 방문자가 중지하든 한 번만 정산.
    const p = priceOf(model), dec = new TextDecoder(), reader = up.body.getReader();
    const u = { seen: false, final: false, inp: 0, out: 0, cw: 0, cr: 0, est: 0 };
    let buf = '', settled = false;
    const finish = () => {
      if (settled) return; settled = true;
      let usd = reserve;
      if (u.seen) {
        const out = u.final ? u.out : Math.max(u.out, Math.ceil(u.est * 1.2));
        usd = (u.inp * p[0] + out * p[1] + u.cw * p[2] + u.cr * p[3]) / 1e6;
      }
      ctx.waitUntil(lim.settle(day, reserve, usd, false, ip));
    };
    const tap = (chunk) => {
      buf += dec.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const line = buf.slice(0, i).split('\n').find((l) => l.startsWith('data:')); buf = buf.slice(i + 2);
        if (!line) continue;
        let o; try { o = JSON.parse(line.slice(5)); } catch (e) { continue; }
        if (o.type === 'message_start' && o.message && o.message.usage) {
          const x = o.message.usage; u.seen = true;
          u.inp = x.input_tokens || 0; u.cw = x.cache_creation_input_tokens || 0; u.cr = x.cache_read_input_tokens || 0; u.out = x.output_tokens || 0;
        } else if (o.type === 'content_block_delta' && o.delta) u.est += String(o.delta.text || o.delta.thinking || '').length;
        else if (o.type === 'message_delta' && o.usage) { u.out = o.usage.output_tokens || u.out; u.final = true; }
      }
    };
    const stream = new ReadableStream({
      async pull(ctl) {
        try {
          const { done, value } = await reader.read();
          if (done) { finish(); ctl.close(); return; }
          tap(value); ctl.enqueue(value);
        } catch (e) { finish(); ctl.error(e); }
      },
      cancel(reason) { finish(); return reader.cancel(reason); }
    });
    return new Response(stream, { status: 200, headers: { ...cors, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-left-today': String(Math.max(0, Math.floor(r.leftUsd / avg))) } });
  }
};
