/* engine.js — 시간 보정 · 한국 음력 변환 · 후보 명반 생성 (브라우저와 Node 공용)
 * 명반 배치: iztro(MIT). 음력: korean-lunar-calendar(한국천문연구원 기준, MIT).
 * iztro는 중국 음력(UTC+8)으로 날짜를 바꾸므로, 한국 음력 날짜와 같은 중국 음력 날짜를 가진
 * 양력일(대리 날짜)을 찾아 넘긴다. 자미두수 배치는 연간지·음력 월·일·시진·성별로만 정해지므로 결과가 같다.
 */
(function (root) {
  'use strict';
  var BR = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var BR_KO = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
  var STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var PAL_ORDER = ['命宮', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '僕役', '官祿', '田宅', '福德', '父母'];
  var PAL_HJ = { 命宮: '命宮', 兄弟: '兄弟宮', 夫妻: '夫妻宮', 子女: '子女宮', 財帛: '財帛宮', 疾厄: '疾厄宮', 遷移: '遷移宮', 僕役: '交友宮', 官祿: '官祿宮', 田宅: '田宅宮', 福德: '福德宮', 父母: '父母宮' };
  var PAL_KO = { 命宮: '명궁', 兄弟: '형제궁', 夫妻: '부처궁', 子女: '자녀궁', 財帛: '재백궁', 疾厄: '질액궁', 遷移: '천이궁', 僕役: '교우궁', 官祿: '관록궁', 田宅: '전택궁', 福德: '복덕궁', 父母: '부모궁' };
  var MODES = { none: '표준시 그대로', lmt: '경도 보정', tst: '진태양시' };

  var CITIES = [
    ['seoul', '서울', 126.98], ['incheon', '인천', 126.70], ['suwon', '수원·경기 남부', 127.03], ['uijeongbu', '의정부·경기 북부', 127.05],
    ['chuncheon', '춘천', 127.73], ['wonju', '원주', 127.95], ['gangneung', '강릉', 128.88], ['cheongju', '청주', 127.49],
    ['cheonan', '천안', 127.15], ['daejeon', '대전', 127.38], ['jeonju', '전주', 127.15], ['gwangju', '광주', 126.85],
    ['mokpo', '목포', 126.39], ['yeosu', '여수·순천', 127.66], ['daegu', '대구', 128.60], ['andong', '안동', 128.73],
    ['pohang', '포항', 129.37], ['ulsan', '울산', 129.31], ['busan', '부산', 129.08], ['changwon', '창원·마산', 128.68],
    ['jinju', '진주', 128.11], ['jeju', '제주', 126.53], ['pyongyang', '평양', 125.75]
  ];

  function naive(y, m, d, h, mi) { return Date.UTC(y, m - 1, d, h || 0, mi || 0) / 60000; }
  function parts(min) {
    var t = new Date(Math.round(min) * 60000);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes() };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(p) { return p.y + '-' + pad(p.m) + '-' + pad(p.d); }
  function hm(min) { min = ((Math.round(min) % 1440) + 1440) % 1440; return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }
  function dim(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  /* 한국 표준시 이력 (tz database Asia/Seoul) — 벽시계 기준 */
  var KR_STD = [[naive(1908, 4, 1), 510], [naive(1912, 1, 1), 540], [naive(1954, 3, 21), 510], [naive(1961, 8, 10), 540]];
  var KR_DST = [
    [1948, 6, 1, 1, 1948, 9, 13, 0], [1949, 4, 3, 1, 1949, 9, 11, 0], [1950, 4, 1, 1, 1950, 9, 10, 0], [1951, 5, 6, 1, 1951, 9, 9, 0],
    [1955, 5, 5, 1, 1955, 9, 9, 0], [1956, 5, 20, 1, 1956, 9, 30, 0], [1957, 5, 5, 1, 1957, 9, 22, 0], [1958, 5, 4, 1, 1958, 9, 21, 0],
    [1959, 5, 3, 1, 1959, 9, 20, 0], [1960, 5, 1, 1, 1960, 9, 18, 0], [1987, 5, 10, 3, 1987, 10, 11, 3], [1988, 5, 8, 3, 1988, 10, 9, 3]
  ].map(function (r) { return [naive(r[0], r[1], r[2], r[3]), naive(r[4], r[5], r[6], r[7])]; });
  function krStd(w) { var o = 507.87; for (var i = 0; i < KR_STD.length; i++) if (w >= KR_STD[i][0]) o = KR_STD[i][1]; return o; }
  function krDst(w) { for (var i = 0; i < KR_DST.length; i++) if (w >= KR_DST[i][0] && w < KR_DST[i][1]) return true; return false; }

  /* 균시차(분). 진태양시 = 지방평균시 + 균시차 */
  function eot(y, m, d) {
    var N = Math.round((naive(y, m, d) - naive(y, 1, 1)) / 1440) + 1;
    var B = 2 * Math.PI * (N - 81) / 364;
    return 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  }

  var klc = null;
  function K() { return klc || (klc = new root.ZWLIB.KoreanLunarCalendar()); }
  function s2l(y, m, d) {
    var k = K(); if (!k.setSolarDate(y, m, d)) return null;
    var r = k.getLunarCalendar(); return { y: r.year, m: r.month, d: r.day, leap: !!r.intercalation };
  }
  function l2s(y, m, d, leap) {
    var k = K(); if (!k.setLunarDate(y, m, d, !!leap)) return null;
    var r = k.getSolarCalendar(); return { y: r.year, m: r.month, d: r.day };
  }

  /* 한국 음력 (Y, M, D, 평달)과 같은 중국 음력 날짜를 가진 양력일. 없으면 60갑자 주기(±60, ±120년)에서 찾는다. */
  function proxy(Y, M, D) {
    var L = root.ZWLIB, shifts = [0, -60, 60, -120, 120];
    for (var i = 0; i < shifts.length; i++) {
      var yy = Y + shifts[i]; if (yy < 1900 || yy > 2099) continue;
      try {
        var s = L.lunar2solar(yy + '-' + M + '-' + D, false).toString();
        var b = L.solar2lunar(s);
        if (b.lunarYear === yy && b.lunarMonth === M && b.lunarDay === D && !b.isLeap) return { str: s, shift: shifts[i] };
      } catch (e) { /* 그 해에는 그 날짜가 없음 */ }
    }
    return null;
  }

  /* 한국 음력에만 있는 30일(중국 음력 그달은 29일): 29일 대리 날짜로 계산하되, 계산하는 동안만 음력 일을 30으로 바꿔 준다 */
  function withDay30(px, ti, gender) {
    var conv = root.ZWLIB.conv, orig = conv.solar2lunar, target = conv.normalizeDateStr(px.str).slice(0, 3).join('-');
    conv.solar2lunar = function (d) {
      var r = orig(d);
      if (conv.normalizeDateStr(d).slice(0, 3).join('-') !== target) return r;
      return { lunarYear: r.lunarYear, lunarMonth: r.lunarMonth, lunarDay: 30, isLeap: r.isLeap, toString: function () { return r.lunarYear + '-' + r.lunarMonth + '-30'; } };
    };
    try { return root.ZWLIB.astro.bySolar(px.str, ti, gender, false, 'zh-TW'); } finally { conv.solar2lunar = orig; }
  }

  var cache = {};
  function buildChart(Y, M, D, ti, gender) {
    var key = Y + '-' + M + '-' + D + '|' + ti + '|' + gender;
    if (cache[key]) return cache[key];
    var px = proxy(Y, M, D), a;
    if (px) a = root.ZWLIB.astro.bySolar(px.str, ti, gender, false, 'zh-TW');
    else if (D === 30 && (px = proxy(Y, M, 29))) a = withDay30(px, ti, gender);
    else throw new Error('음력 ' + Y + '년 ' + M + '월 ' + D + '일을 계산할 수 없습니다');
    var pal = new Array(12);
    a.palaces.forEach(function (p) {
      var i = BR.indexOf(p.earthlyBranch);
      var conv = function (s) { return { n: s.name, b: s.brightness || '', m: s.mutagen || '' }; };
      pal[i] = {
        i: i, br: p.earthlyBranch, stem: p.heavenlyStem, name: p.name, shen: !!p.isBodyPalace,
        majors: p.majorStars.map(conv), minors: p.minorStars.map(conv),
        adj: p.adjectiveStars.map(function (s) { return s.name; }),
        dec: p.decadal && p.decadal.range ? p.decadal.range.slice() : null, cs: p.changsheng12 || '', bs: p.boshi12 || ''
      };
    });
    var byName = {}; pal.forEach(function (p) { byName[p.name] = p; });
    var mut = {};
    pal.forEach(function (p) { p.majors.concat(p.minors).forEach(function (s) { if (s.m) mut[s.m] = { star: s.n, palace: p.name, br: p.br }; }); });
    var shen = pal.filter(function (p) { return p.shen; })[0];
    var sig = a.fiveElementsClass + '#' + pal.map(function (p) {
      return p.name + ':' + p.majors.map(function (s) { return s.n + s.b + s.m; }).join(',') + '/' + p.minors.map(function (s) { return s.n + s.m; }).join(',');
    }).join(';');
    var ch = {
      sig: sig, Y: Y, M: M, D: D, ti: ti, gender: gender, five: a.fiveElementsClass, soul: a.soul, body: a.body,
      yearGZ: STEMS[((Y - 4) % 10 + 10) % 10] + BR[((Y - 4) % 12 + 12) % 12],
      pal: pal, byName: byName, mingI: byName['命宮'].i, shenI: shen.i, shenName: shen.name, mut: mut, shift: px.shift
    };
    cache[key] = ch;
    return ch;
  }

  /* 시각은 모르고 대략 언제인지만 아는 경우의 시간대(벽시계 기준, 분) */
  var BANDS = {
    dawn: [0, 360, '새벽(0~6시)'], morning: [360, 660, '아침(6~11시)'], day: [660, 1020, '낮(11~17시)'],
    evening: [1020, 1260, '저녁(17~21시)'], night: [1260, 1440, '밤(21~24시)'], am: [0, 720, '오전(0~12시)'], pm: [720, 1440, '오후(12~24시)']
  };

  /* ---------- 입력 → 시간 분포 ---------- */
  function window_(inp) {
    var t0 = inp.time != null ? inp.time : 720, lo, hi;
    switch (inp.acc) {
      case 'exact': lo = t0 - 5; hi = t0 + 5; break;
      case '15': lo = t0 - 15; hi = t0 + 15; break;
      case '30': lo = t0 - 30; hi = t0 + 30; break;
      case '60': lo = t0 - 60; hi = t0 + 60; break;
      case 'band': var bd = BANDS[inp.band] || BANDS.am; lo = bd[0]; hi = bd[1]; break;
      case 'am': lo = 0; hi = 720; break;
      case 'pm': lo = 720; hi = 1440; break;
      default: lo = 0; hi = 1440;
    }
    return { lo: lo, hi: hi, t0: t0 };
  }

  function birthSolar(inp) {
    if (!(inp.y >= 1900 && inp.y <= 2049)) return { error: '1900~2049년 출생만 계산할 수 있습니다.' };
    if (inp.cal === 'lunar') {
      var s = l2s(inp.y, inp.m, inp.d, inp.leap);
      if (!s) return { error: inp.leap ? '그해 ' + inp.m + '월에는 윤달이 없거나 날짜가 맞지 않습니다.' : '존재하지 않는 음력 날짜입니다.' };
      return { sd: s };
    }
    if (!(inp.m >= 1 && inp.m <= 12 && inp.d >= 1 && inp.d <= dim(inp.y, inp.m))) return { error: '존재하지 않는 양력 날짜입니다.' };
    return { sd: { y: inp.y, m: inp.m, d: inp.d } };
  }

  function weights(inp) {
    return {
      mode: inp.mode === 'auto' ? { none: 0.4, lmt: 0.4, tst: 0.2 } : (function () { var o = {}; o[inp.mode] = 1; return o; })(),
      late: inp.lateZi === 'auto' ? { forward: 0.6, current: 0.4 } : (function () { var o = {}; o[inp.lateZi] = 1; return o; })(),
      leap: inp.leapRule === 'auto' ? { split: 0.6, current: 0.4 } : (function () { var o = {}; o[inp.leapRule] = 1; return o; })()
    };
  }

  /* 시간 분포: 입력 시각 범위 × 보정 방식 → (보정 후 양력일, 시진)별 가중치 */
  function timeDist(inp) {
    var bs = birthSolar(inp); if (bs.error) return bs;
    var sd = bs.sd, W = window_(inp), WT = weights(inp);
    var leak = inp.leak && inp.acc !== 'unknown' ? 0.1 : 0, ext = leak ? 120 : 0;
    var span = W.hi - W.lo, step = span + 2 * ext > 400 ? 2 : 1;
    var base = naive(sd.y, sd.m, sd.d), acc = {}, notes = {}, offs = {};
    var place = inp.place;
    for (var t = W.lo - ext; t < W.hi + ext; t += step) {
      var mid = t + step / 2;
      var dens = (mid >= W.lo && mid < W.hi ? (1 - leak) / span : 0) + (leak ? leak / (span + 2 * ext) : 0);
      var w0 = dens * step, wall = base + mid, std, dst;
      if (place.kind === 'kr') { std = krStd(wall); dst = inp.dstAuto && krDst(wall) ? 60 : 0; }
      else { std = place.utc * 60; dst = place.dst ? 60 : 0; }
      var inMain = mid >= W.lo && mid < W.hi;
      if (inMain) { if (dst) notes.dst = 1; if (place.kind === 'kr' && std === 510) notes.std830 = 1; if (place.kind === 'kr' && std < 509) notes.lmt1908 = 1; }
      var utc = wall - std - dst;
      for (var mode in WT.mode) {
        var s;
        if (mode === 'none') s = wall - dst;
        else { s = utc + place.lon * 4; if (mode === 'tst') { var pp = parts(s); s += eot(pp.y, pp.m, pp.d); } }
        if (inMain && Math.abs(mid - (W.lo + span / 2)) <= step) offs[mode] = s - wall;
        var P = parts(s), opts;
        if (P.h === 23) {
          opts = [];
          for (var lk in WT.late) opts.push({ date: lk === 'forward' ? parts(naive(P.y, P.m, P.d) + 1440) : P, ti: 0, w: WT.late[lk], late: lk });
          if (inMain) notes.lateZi = 1;
        } else opts = [{ date: P, ti: (P.h + 1) >> 1, w: 1, late: '' }];
        for (var j = 0; j < opts.length; j++) {
          var o = opts[j], key = ymd(o.date) + '|' + o.ti, e = acc[key];
          if (!e) e = acc[key] = { date: { y: o.date.y, m: o.date.m, d: o.date.d }, ti: o.ti, w: 0, paths: {} };
          var ww = w0 * WT.mode[mode] * o.w;
          e.w += ww;
          var pk = mode + (o.late ? '|' + o.late : '');
          e.paths[pk] = (e.paths[pk] || 0) + ww;
        }
      }
    }
    if (offs.none == null) offs = (function () { var o = {}; for (var m in WT.mode) o[m] = 0; return o; })();
    var list = Object.keys(acc).map(function (k) { return acc[k]; });
    var tot = list.reduce(function (a, e) { return a + e.w; }, 0);
    list.forEach(function (e) { e.w /= tot; for (var k in e.paths) e.paths[k] /= tot; });
    var bySj = new Array(12).fill(0); list.forEach(function (e) { bySj[e.ti] += e.w; });
    return { sd: sd, W: W, list: list, bySj: bySj, notes: notes, offs: offs, leak: leak, wt: WT };
  }

  /* 후보 명반 */
  function candidates(inp) {
    var td = timeDist(inp); if (td.error) return td;
    var WT = td.wt, map = {}, out = [];
    td.list.forEach(function (e) {
      var L = s2l(e.date.y, e.date.m, e.date.d);
      if (!L) return;
      var lo = [];
      if (L.leap) { for (var k in WT.leap) lo.push({ M: k === 'split' && L.d > 15 ? Math.min(L.m + 1, 12) : L.m, w: WT.leap[k], rule: k }); td.notes.leap = 1; }
      else lo.push({ M: L.m, w: 1, rule: '' });
      lo.forEach(function (v) {
        var ch = buildChart(L.y, v.M, L.d, e.ti, inp.gender), ww = e.w * v.w;
        var c = map[ch.sig];
        if (!c) { c = map[ch.sig] = { sig: ch.sig, chart: ch, prior: 0, best: -1, paths: {}, rep: null }; out.push(c); }
        c.prior += ww;
        for (var pk in e.paths) { var key = pk + (v.rule ? '|leap:' + v.rule : ''); c.paths[key] = (c.paths[key] || 0) + e.paths[pk] * v.w; }
        if (ww > c.best) { c.best = ww; c.chart = ch; c.rep = { solar: e.date, lunar: L, Meff: v.M, ti: e.ti, leapRule: v.rule }; }
      });
    });
    var tot = out.reduce(function (a, c) { return a + c.prior; }, 0);
    out.forEach(function (c) { c.prior /= tot; for (var k in c.paths) c.paths[k] /= tot; });
    out = out.filter(function (c) { return c.prior >= 0.003; });
    tot = out.reduce(function (a, c) { return a + c.prior; }, 0);
    out.forEach(function (c) { c.prior /= tot; });
    out.sort(function (a, b) { return b.prior - a.prior; });
    out.forEach(function (c, i) { c.id = i; c.label = label(c); });
    return { td: td, list: out };
  }

  function majorsText(p) { return p.majors.length ? p.majors.map(function (s) { return s.n; }).join('·') : '공궁'; }
  function label(c) {
    var ch = c.chart, m = ch.pal[ch.mingI];
    return { sj: BR[ch.ti] + '時', ming: BR[ch.mingI] + ' ' + majorsText(m), shen: PAL_KO[ch.shenName] };
  }

  /* 후보가 어떤 경로(보정 방식·23시 처리·윤달 처리)에서 나왔는지 요약 */
  function pathSummary(c) {
    var mode = {}, late = {}, leap = {}, tot = 0;
    for (var k in c.paths) {
      var v = c.paths[k], seg = k.split('|'); tot += v;
      mode[seg[0]] = (mode[seg[0]] || 0) + v;
      seg.slice(1).forEach(function (s) { if (s.indexOf('leap:') === 0) leap[s.slice(5)] = (leap[s.slice(5)] || 0) + v; else late[s] = (late[s] || 0) + v; });
    }
    var norm = function (o) { var r = []; for (var k in o) r.push([k, o[k] / tot]); return r.sort(function (a, b) { return b[1] - a[1]; }); };
    return { mode: norm(mode), late: norm(late), leap: norm(leap) };
  }

  /* 오늘 기준 세는나이(명반 대한표와 같은 기준) */
  function ageNow(ch, today) {
    var t = today || new Date();
    var L = s2l(t.getFullYear(), t.getMonth() + 1, t.getDate());
    return L ? L.y - ch.Y + 1 : null;
  }

  root.ZWE = {
    BR: BR, BR_KO: BR_KO, STEMS: STEMS, PAL_ORDER: PAL_ORDER, PAL_HJ: PAL_HJ, PAL_KO: PAL_KO, MODES: MODES, CITIES: CITIES, BANDS: BANDS,
    naive: naive, parts: parts, ymd: ymd, hm: hm, pad: pad, s2l: s2l, l2s: l2s, krStd: krStd, krDst: krDst, eot: eot,
    proxy: proxy, buildChart: buildChart, timeDist: timeDist, candidates: candidates, pathSummary: pathSummary, ageNow: ageNow, majorsText: majorsText
  };
})(typeof window !== 'undefined' ? window : globalThis);
