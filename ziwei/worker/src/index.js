// ziwei-api — 자미두수 명반 해석 중계 Worker
// 브라우저(GitHub Pages) → 이 Worker(API 키 보관, 한도 검사) → Anthropic Claude API(스트리밍) → 브라우저
// 키는 Cloudflare 비밀값 ANTHROPIC_API_KEY에만 있고, 페이지 코드에는 없다.
import { DurableObject } from 'cloudflare:workers';
import { SYSTEM_PROMPT } from './prompt.js';

const MAX_TOKENS = { QUICK: 5000, STANDARD: 14000, DEEP: 24000 };

// 하루 한도(사이트 전체, IP별)를 원자적으로 세는 저장소. 무료 플랜의 SQLite 기반 Durable Object 하나만 쓴다.
export class Limiter extends DurableObject {
  async take(day, ip, dailyLimit, perIp) {
    const s = this.ctx.storage;
    if ((await s.get('day')) !== day) { await s.deleteAll(); await s.put('day', day); }
    const total = (await s.get('t')) || 0, mine = (await s.get('i:' + ip)) || 0;
    if (total >= dailyLimit) return { ok: false, reason: 'daily', total };
    if (mine >= perIp) return { ok: false, reason: 'ip', total };
    await s.put('t', total + 1); await s.put('i:' + ip, mine + 1);
    return { ok: true, total: total + 1, left: dailyLimit - total - 1 };
  }
  async peek(day) {
    const s = this.ctx.storage;
    return (await s.get('day')) === day ? (await s.get('t')) || 0 : 0;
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
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const okOrigin = allowed.length === 0 || allowed.includes(origin);
    const cors = okOrigin && origin ? {
      'Access-Control-Allow-Origin': origin, Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Expose-Headers': 'x-left-today', 'Access-Control-Max-Age': '86400'
    } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });

    const daily = +env.DAILY_LIMIT || 30, perIp = +env.PER_IP_DAILY || 3;
    const lim = env.LIMITER.get(env.LIMITER.idFromName('global'));

    if (url.pathname === '/health') {
      const used = await lim.peek(kstDay());
      return json({ ok: true, ai: !!env.ANTHROPIC_API_KEY, code: !!env.ACCESS_CODE, model: env.MODEL, perIp, left: Math.max(0, daily - used) }, 200, cors);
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

    const r = await lim.take(kstDay(), req.headers.get('CF-Connecting-IP') || 'unknown', daily, perIp);
    if (!r.ok) return json({ error: 'limit', message: r.reason === 'ip' ? '오늘 이 연결에서 받을 수 있는 해석 횟수(' + perIp + '회)를 다 썼습니다.' : '오늘 사이트 전체 해석 한도에 도달했습니다. 내일 다시 시도해 주세요.' }, 429, cors);

    const user = [
      '<user_input>', 'OUTPUT MODE: ' + mode, '',
      '현재 나이: ' + clip(b.age, 12), '대운 경계 여부: ' + clip(b.edge, 12), '해석 기준일: ' + clip(b.date, 20),
      '특히 궁금한 영역: ' + (clip(b.focus, 30) || '전체'), '현재 직업·학업 상태: ' + clip(b.status, 200),
      '현재 고민: ' + clip(b.concern, 600), '피하고 싶은 해석 방식: ' + clip(b.avoid, 200), '', chart, '</user_input>'
    ].join('\n');

    const up = await fetch((env.API_BASE || 'https://api.anthropic.com') + '/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: env.MODEL || 'claude-sonnet-5-5', max_tokens: MAX_TOKENS[mode], stream: true,
        output_config: { effort: env.EFFORT || 'medium' },
        system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: user }]
      })
    });
    if (!up.ok || !up.body) {
      const t = await up.text().catch(() => '');
      return json({ error: 'upstream', status: up.status, message: friendly(up.status, t) }, 502, cors);
    }
    return new Response(up.body, { status: 200, headers: { ...cors, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-left-today': String(r.left) } });
  }
};
