/* kb.js — 판별 질문과 고정 채점표
 * 원칙: 채점표는 질문보다 먼저 정해져 있고 답을 본 뒤 바뀌지 않는다. 답에 따라 달라지는 것은 다음 질문의 순서뿐이다.
 * 점수 → 확률: p(선택지 | 후보) = (1-λ)·(점수+1)/(점수 합+선택지 수) + λ/선택지 수
 * 공궁: 주성이 없으면 대궁(對宮) 주성을 0.6배로 빌려 온다. 밝기: 좋은 쪽은 廟·旺 ×1.15 / 陷 ×0.7, 나쁜 쪽은 반대.
 */
(function (root) {
  'use strict';
  var E = root.ZWE;
  var QG = { 廟: 1.15, 旺: 1.15, 得: 1, 利: 1, 平: 0.9, 不: 0.75, 陷: 0.7, '': 1 };
  var QB = { 廟: 0.85, 旺: 0.85, 得: 1, 利: 1, 平: 1.05, 不: 1.15, 陷: 1.2, '': 1 };
  var SHA = ['擎羊', '陀羅', '火星', '鈴星'];

  function T(s) { var o = {}; s.trim().split(/\s+/).forEach(function (x) { var m = x.match(/^(.+?)([\d.]+)$/); o[m[1]] = +m[2]; }); return o; }
  function F(p, t, k) { return { p: p, t: T(t), k: k == null ? 1 : k }; }
  function shenIs(name) { return { f: function (ch) { return ch.shenName === name ? 3 : 0; }, r: '身宮이 ' + E.PAL_HJ[name] + '이면 3' }; }
  function noneIn(refs, stars, v, txt) {
    return { f: function (ch) { var hit = refs.some(function (r) { return items(ch, r, false).some(function (it) { return stars.indexOf(it.n) >= 0; }); }); return hit ? 0 : v; }, r: txt + ' ' + v };
  }

  var Q = [
    { id: 'focus', topic: '身宮', title: '성인이 된 뒤, 시간과 에너지가 가장 많이 쏠려 온 곳은?', sub: '바라는 쪽이 아니라 실제로 그래 온 쪽을 고르세요.', lam: 0.25,
      opts: [
        { text: '나 자신 — 실력·외모·자기 계발', x: shenIs('命宮') },
        { text: '마음의 만족 — 취미·신념·좋아하는 것', x: shenIs('福德') },
        { text: '일 — 직업·역할·성과', x: shenIs('官祿') },
        { text: '바깥 활동 — 사람 만나기·이동·대외 활동', x: shenIs('遷移') },
        { text: '돈 — 수입·재테크·경제적 안정', x: shenIs('財帛') },
        { text: '배우자·연인 — 가까운 한 사람과의 관계', x: shenIs('夫妻') }
      ] },
    { id: 'impression', topic: '命宮 주성', title: '나를 오래 본 사람들이 가장 자주 하는 말은?', sub: '애매하면 더 자주 듣는 쪽 하나.', lam: 0.25,
      opts: [
        { text: '믿음직하다 · 무게감 있다 · 자존심이 세다', from: [F('命宮', '紫微3 天府2 太陽1.5 七殺1.5 天梁1 武曲1 化權1')] },
        { text: '머리 회전이 빠르다 · 생각이 많다 · 잘 따진다', from: [F('命宮', '天機3 巨門3 太陰1 天梁0.5 文昌0.5 文曲0.5 陀羅0.5')] },
        { text: '순하다 · 편안하다 · 감성적이다', from: [F('命宮', '天同3 太陰2.5 天府1 天相1 天機0.5')] },
        { text: '사교적이다 · 재주가 많다 · 분위기를 잘 탄다', from: [F('命宮', '貪狼3 廉貞2 太陽2 天同1 巨門0.5 破軍0.5 文曲0.5 化祿0.5')] },
        { text: '추진력 있다 · 결단이 빠르다 · 고집이 세다', from: [F('命宮', '武曲3 七殺3 破軍2.5 廉貞1 擎羊1 火星1')] },
        { text: '반듯하다 · 원칙적이다 · 남을 잘 챙긴다', from: [F('命宮', '天相3 天梁2.5 太陽1 紫微0.5 天府0.5 左輔0.5 右弼0.5 化科0.5')] }
      ] },
    { id: 'study', topic: '文昌·文曲', title: '글쓰기·시험·문서 작업은 나에게 어떤 일인가?', sub: '성적보다 타고난 수월함을 기준으로.', lam: 0.3,
      opts: [
        { text: '원래 잘하는 편 — 남보다 수월하다', pol: 'good', from: [F('命宮', '文昌2 文曲2 化科1.5 天機0.5 巨門0.5 天梁0.5 太陰0.3'), F('命三方', '文昌1.5 文曲1.5 化科1', 0.5)] },
        { text: '노력하면 평균 이상', base: 1.2 },
        { text: '잘 안 맞는 편 — 몸으로 하거나 사람을 상대하는 일이 낫다', from: [F('命宮', '七殺0.7 破軍0.7 武曲0.5 貪狼0.5 擎羊0.3')],
          x: noneIn(['命宮', '命三方'], ['文昌', '文曲'], 1.5, '命宮·三方四正에 文昌·文曲이 없으면') }
      ] },
    { id: 'anger', topic: '命宮 煞星', title: '화가 날 때 나는 주로?', sub: '가까운 사람과 부딪칠 때를 떠올려 보세요.', lam: 0.3,
      opts: [
        { text: '순간 확 터지고 금방 풀린다', from: [F('命宮', '火星2.5 七殺1 破軍1 太陽0.5 廉貞0.5 貪狼0.3'), F('身', '火星2', 0.5)] },
        { text: '겉으론 참고 오래 담아 둔다', from: [F('命宮', '鈴星2 陀羅1.5 巨門1 太陰1 天機0.5 化忌1 地空0.3 地劫0.3'), F('身', '鈴星1.5 陀羅1', 0.5)] },
        { text: '그 자리에서 따지고 맞선다', from: [F('命宮', '擎羊2.5 七殺1 武曲1 巨門1 廉貞1 化權0.5'), F('身', '擎羊2', 0.5)] },
        { text: '화를 잘 안 내는 편이다', from: [F('命宮', '天同2 天梁1 天府1 天相1 太陰0.5 祿存0.5 化祿0.5')],
          x: noneIn(['命宮'], SHA, 1, '命宮에 擎羊·陀羅·火星·鈴星이 없으면') }
      ] },
    { id: 'money', topic: '財帛·空劫', title: '돈과 관련해 반복되는 내 패턴은?', sub: '액수보다 흐름의 모양을 기준으로.', lam: 0.3,
      opts: [
        { text: '꾸준히 모으고 지키는 편', pol: 'good', from: [F('財帛', '天府2 武曲1.5 祿存1.5 太陰1 化祿1 天相0.5 紫微0.5'), F('命宮', '天府1.5 武曲1 祿存1', 0.5)] },
        { text: '들어오는 만큼 나가거나, 한 번에 크게 빠져나간 적이 있다', pol: 'bad', from: [F('財帛', '地空2 地劫2 破軍1.5 化忌1.5 貪狼0.5 廉貞0.5 擎羊0.5'), F('命宮', '地空1 地劫1 破軍1', 0.6)] },
        { text: '돈 자체엔 관심이 적다 — 다른 가치가 먼저다', from: [F('命宮', '地空1.5 地劫1.5 天梁1 天機0.5 天同0.5'), F('福德', '地空1.5 地劫1.5 天梁0.5')] },
        { text: '큰 기회를 노리고 승부를 거는 편', from: [F('命宮', '貪狼1.5 七殺1.5 破軍1 武曲1 廉貞0.5 天馬1'), F('財帛', '貪狼1.5 七殺1.5 武曲1 天馬1', 0.7)] }
      ] },
    { id: 'siblings', topic: '兄弟宮', title: '형제자매와의 관계는?', sub: '형제가 없으면 아래 버튼을 누르세요.', lam: 0.3, skip: '형제가 없다 · 모르겠다',
      opts: [
        { text: '서로 의지하고 도움을 주고받는다', pol: 'good', from: [F('兄弟', '天府2 天同2 天梁1.5 紫微1.5 太陰1.5 天相1.5 太陽1 左輔1 右弼1 天魁1 天鉞1 化祿1 化科0.5 祿存0.5')] },
        { text: '무난하지만 각자 산다', base: 1.2, from: [F('兄弟', '天機1 武曲1 貪狼0.5 廉貞0.5')] },
        { text: '경쟁·갈등이 있었거나 거리가 멀다', pol: 'bad', from: [F('兄弟', '七殺2 破軍2 擎羊1.5 陀羅1 火星1 鈴星1 地空0.75 地劫0.75 化忌2 巨門1.5 廉貞0.5 武曲0.5')] }
      ] },
    { id: 'parents', topic: '父母宮', title: '자라면서 부모(보호자)와의 관계는 대체로?', sub: '부모·윗사람·제도권과의 관계 축입니다.', lam: 0.3, skip: '답하기 어렵다',
      opts: [
        { text: '든든하게 지원받고 보호받았다', pol: 'good', from: [F('父母', '天梁2 天同1.5 天府1.5 太陰1.5 紫微1.5 太陽1.5 天相1 左輔1 右弼1 天魁1 天鉞1 化祿1 化科1 祿存0.5')] },
        { text: '엄격했거나 기대·압박이 컸다', from: [F('父母', '七殺2 武曲1.5 擎羊1 廉貞1 化權1.5 紫微0.5 太陽0.5')] },
        { text: '거리감·갈등이 있었거나 일찍 독립했다', pol: 'bad', from: [F('父母', '破軍2 巨門1.5 陀羅1 火星1 鈴星1 地空0.75 地劫0.75 化忌2 天機0.75 天馬0.5')] },
        { text: '무난했다', base: 1.2, from: [F('父母', '天相0.5 天同0.5')] }
      ] },
    { id: 'mind', topic: '福德宮', title: '혼자 있을 때 내 마음은 주로?', sub: '쉬는 날, 할 일이 없을 때를 기준으로.', lam: 0.3,
      opts: [
        { text: '생각이 많고 쉽게 불안해진다', pol: 'bad', from: [F('福德', '巨門2 天機1.5 化忌2 鈴星1 陀羅1 地空0.75 地劫0.75 火星0.5 太陰0.5')] },
        { text: '편안하고 낙천적이다', pol: 'good', from: [F('福德', '天同2 天梁1.5 天府1.5 太陰1 化祿1 祿存1 天相1 紫微0.5')] },
        { text: '새 자극·즐길 거리를 찾는다', from: [F('福德', '貪狼2 廉貞1.5 破軍1.5 七殺1 太陽1 天馬0.5')] },
        { text: '일·목표 생각을 놓지 못한다', from: [F('福德', '武曲2 紫微1.5 七殺1 化權1.5 太陽0.5 天府0.5')] }
      ] },
    { id: 'love', topic: '夫妻宮', title: '연애·결혼 관계에서 반복되는 모습은?', sub: '경험이 없으면 아래 버튼을 누르세요.', lam: 0.3, skip: '해당 없음 · 모르겠다',
      opts: [
        { text: '안정적이고 오래 가는 편', pol: 'good', from: [F('夫妻', '天府2 天相1.5 天同1.5 太陰1.5 天梁1 紫微1 化祿1 化科1 左輔0.5 右弼0.5')] },
        { text: '강렬하게 시작해 기복이 크다', pol: 'bad', from: [F('夫妻', '貪狼2 廉貞2 破軍1.5 七殺1.5 火星1 鈴星1 擎羊1')] },
        { text: '말다툼·오해가 잦다', pol: 'bad', from: [F('夫妻', '巨門2 化忌2 陀羅1 天機1 擎羊0.5 鈴星0.5')] }
      ] },
    { id: 'move', topic: '天馬·遷移', title: '지금까지 이사·전학·이직 같은 환경 변화는?', sub: '또래와 비교해서.', lam: 0.35,
      opts: [
        { text: '많았다 — 자주 옮겨 다녔다', from: [F('命宮', '天馬2 破軍1.5 七殺1 天機1 貪狼0.5 地空0.3 地劫0.3'), F('遷移', '天馬1.5 破軍0.5 七殺0.5 化祿0.5 化權0.5', 0.7), F('身', '天馬1.5', 0.5)] },
        { text: '보통이다', base: 1.2 },
        { text: '적었다 — 한곳에 오래 머물렀다', from: [F('命宮', '天府1.5 天同1 太陰0.5 天梁0.5 紫微0.5 武曲0.5 天相0.5')] }
      ] },
    { id: 'build', topic: '命宮 체형', title: '성인 기준, 내 체형에 가장 가까운 것은?', sub: '전통 해석에서 근거가 약한 편이라 반영 비율을 낮췄습니다.', lam: 0.45,
      opts: [
        { text: '마르거나 길쭉한 편', from: [F('命宮', '天機2 巨門1 七殺1 破軍0.7 火星0.5 文昌0.3 文曲0.3')] },
        { text: '둥글고 살집이 있는 편', from: [F('命宮', '天同2 天府1.5 太陰1.5 祿存1 天相1 貪狼0.5 紫微0.5')] },
        { text: '단단하고 다부진 편', from: [F('命宮', '武曲2 七殺1.5 擎羊1 破軍1 廉貞0.5 太陽0.5 紫微0.5')] },
        { text: '보통', base: 1.5 }
      ] }
  ];

  function items(ch, ref, borrow) {
    var out = [];
    function add(p, k, majorsOnly, how) {
      p.majors.forEach(function (s) { out.push({ n: s.n, b: s.b, k: k, at: p, how: how }); if (s.m) out.push({ n: '化' + s.m, b: '', k: k, at: p, how: how, of: s.n }); });
      if (!majorsOnly) p.minors.forEach(function (s) { out.push({ n: s.n, b: s.b, k: k, at: p, how: how }); if (s.m) out.push({ n: '化' + s.m, b: '', k: k, at: p, how: how, of: s.n }); });
    }
    if (ref === '命三方') { var i = ch.mingI; [(i + 6) % 12, (i + 4) % 12, (i + 8) % 12].forEach(function (j) { add(ch.pal[j], 1, false, ''); }); return out; }
    var p = ref === '身' ? ch.pal[ch.shenI] : ch.byName[ref];
    add(p, 1, false, '');
    if (borrow !== false && p.majors.length === 0) add(ch.pal[(p.i + 6) % 12], 0.6, true, '대궁 차성');
    return out;
  }
  function refKey(ch, ref) { return ref === '命三方' ? 'T' : ref === '身' ? ch.shenI : ch.byName[ref].i; }

  function optScore(ch, o, why) {
    var s = o.base || 0, seen = {};
    (o.from || []).forEach(function (f) {
      var key = refKey(ch, f.p); if (seen[key]) return; seen[key] = 1;
      items(ch, f.p).forEach(function (it) {
        var v = f.t[it.n]; if (!v) return;
        var q = o.pol === 'good' ? QG[it.b] : o.pol === 'bad' ? QB[it.b] : 1;
        var add = f.k * it.k * v * (q == null ? 1 : q);
        s += add;
        if (why) why.push({ pal: it.at.name, n: it.of ? it.of + it.n : it.n, b: it.b, v: add, how: it.how });
      });
    });
    if (o.x) { var xv = o.x.f(ch); s += xv; if (why && xv) why.push({ rule: o.x.r, v: xv }); }
    return Math.max(0, s);
  }

  function lik(ch, q) {
    var s = q.opts.map(function (o) { return optScore(ch, o); });
    var K = s.length, tot = K;
    s.forEach(function (v) { tot += v; });
    return { s: s, p: s.map(function (v) { return (1 - q.lam) * (v + 1) / tot + q.lam / K; }) };
  }

  /* 답 하나에 대한 점수(사람이 읽는 용): 그 후보가 가장 높게 본 선택지 대비 비율 → 1 / 0.5 / 0, 근거가 없으면 null */
  function point(L, a) {
    var mx = Math.max.apply(null, L.s); if (mx < 0.75) return null;
    var r = L.s[a] / mx; return r >= 0.75 ? 1 : r >= 0.35 ? 0.5 : 0;
  }

  function H(p) { var h = 0; p.forEach(function (x) { if (x > 0) h -= x * Math.log2(x); }); return h; }

  function Session(cands) {
    this.c = cands; this.ans = [];
    cands.forEach(function (c) { c.lik = {}; Q.forEach(function (q) { c.lik[q.id] = lik(c.chart, q); }); });
  }
  Session.prototype.post = function (upto) {
    var ans = this.ans.slice(0, upto == null ? this.ans.length : upto);
    var w = this.c.map(function (c) { var v = c.prior; ans.forEach(function (x) { if (x.a >= 0) v *= c.lik[x.q].p[x.a]; }); return v; });
    var t = w.reduce(function (a, b) { return a + b; }, 0);
    return w.map(function (v) { return v / t; });
  };
  Session.prototype.gain = function (q, post) {
    var c = this.c, K = q.opts.length, exp = 0;
    for (var o = 0; o < K; o++) {
      var po = 0; c.forEach(function (x, i) { po += post[i] * x.lik[q.id].p[o]; });
      if (po <= 0) continue;
      exp += po * H(c.map(function (x, i) { return post[i] * x.lik[q.id].p[o] / po; }));
    }
    return H(post) - exp;
  };
  Session.prototype.next = function () {
    var post = this.post(), asked = {}, self = this, best = null, bv = -1;
    this.ans.forEach(function (x) { asked[x.q] = 1; });
    Q.forEach(function (q) { if (asked[q.id]) return; var g = self.gain(q, post); if (g > bv) { bv = g; best = q; } });
    var top = Math.max.apply(null, post);
    var n = this.ans.filter(function (x) { return x.a >= 0; }).length;
    return { q: bv >= 0.01 ? best : null, gain: bv, top: top, post: post, answered: n, enough: top >= 0.9 && n >= 5 };
  };
  Session.prototype.answer = function (qid, a) { this.ans.push({ q: qid, a: a }); };
  Session.prototype.undo = function () { return this.ans.pop(); };
  Session.prototype.scores = function () {
    var self = this;
    return this.c.map(function (c) {
      var tot = 0, n = 0;
      self.ans.forEach(function (x) { if (x.a < 0) return; var pt = point(c.lik[x.q], x.a); if (pt != null) { tot += pt; n++; } });
      return { pts: tot, n: n };
    });
  };

  /* 채점표를 사람이 읽는 문장으로 */
  function rules(q) {
    return q.opts.map(function (o) {
      var r = [];
      if (o.base) r.push('기본 ' + o.base);
      (o.from || []).forEach(function (f) {
        var where = f.p === '命三方' ? '命宮의 三方四正(대궁·삼합궁)' : f.p === '身' ? '身宮' : E.PAL_HJ[f.p];
        var list = Object.keys(f.t).map(function (k) { return k + ' ' + f.t[k]; }).join(' · ');
        r.push(where + (f.k !== 1 ? ' (×' + f.k + ')' : '') + ': ' + list);
      });
      if (o.x) r.push(o.x.r);
      if (o.pol === 'good') r.push('밝기 보정: 廟·旺 ×1.15, 陷 ×0.7');
      if (o.pol === 'bad') r.push('밝기 보정: 廟·旺 ×0.85, 陷 ×1.2');
      return { text: o.text, rules: r };
    });
  }

  root.ZWQ = { Q: Q, Session: Session, lik: lik, point: point, optScore: optScore, rules: rules, items: items };
})(typeof window !== 'undefined' ? window : globalThis);
