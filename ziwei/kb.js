/* kb.js — 예/아니오 판별 문장과 고정 채점표
 * 원칙: 채점표는 질문보다 먼저 정해져 있고 답을 본 뒤 바뀌지 않는다. 답에 따라 달라지는 것은 다음 문장의 순서뿐이다.
 * 문장마다 후보 명반의 '점수'(별 배치로 계산)를 구하고, 점수가 높을수록 '예'라고 답할 확률이 높다고 본다.
 *   원래 곡선 = 기본 + (최고 − 기본) × (1 − e^(−점수/1.5))   기본 30%, 최고 85% (체형 문장은 최고 60%)
 *   P(예 | 후보) = 50% + 0.6 × (원래 곡선 − 50%)  ← 답 하나의 무게를 60%로 낮춤(답이 채점표만큼 정확하지 않아도 덜 흔들리게)
 * 답 6개(모르겠다 제외)를 받으면 끝낸다. 모르겠다를 포함해 최대 8문항. 시뮬레이션에서 6개 이후로는 정확도가 오르지 않았다.
 * 공궁: 주성이 없으면 대궁(對宮) 주성을 0.6배로 빌려 온다. 밝기: 좋은 쪽은 廟·旺 ×1.15 / 陷 ×0.7, 나쁜 쪽은 반대.
 */
(function (root) {
  'use strict';
  var E = root.ZWE;
  var QG = { 廟: 1.15, 旺: 1.15, 得: 1, 利: 1, 平: 0.9, 不: 0.75, 陷: 0.7, '': 1 };
  var QB = { 廟: 0.85, 旺: 0.85, 得: 1, 利: 1, 平: 1.05, 不: 1.15, 陷: 1.2, '': 1 };
  var SHA = ['擎羊', '陀羅', '火星', '鈴星'];
  var BASE = 0.3, TOP = 0.85, TAU = 1.5, K = 0.6, GROUP_CAP = 2, MAX_ASK = 8, TARGET = 6;

  function T(s) { var o = {}; s.trim().split(/\s+/).forEach(function (x) { var m = x.match(/^(.+?)([\d.]+)$/); o[m[1]] = +m[2]; }); return o; }
  function F(p, t, k) { return { p: p, t: T(t), k: k == null ? 1 : k }; }
  function shenIs(name) { return { f: function (ch) { return ch.shenName === name ? 3 : 0; }, r: '身宮이 ' + E.PAL_HJ[name] + '이면 3' }; }
  function noneIn(refs, stars, v, txt) {
    return { f: function (ch) { var hit = refs.some(function (r) { return items(ch, r, false).some(function (it) { return stars.indexOf(it.n) >= 0; }); }); return hit ? 0 : v; }, r: txt + ' ' + v };
  }

  /* g: 같은 뿌리의 문장 묶음(한 묶음에서 최대 2개만 묻는다) · na: '해당 없음' 버튼 문구 */
  var Q = [
    { id: 'f_ming', g: 'focus', topic: '身宮', text: '남이 시키지 않아도 내 실력·외모·자기 계발에 시간을 가장 많이 쓴다.', ex: '예: 쉬는 날에도 운동·공부·외모 관리처럼 나를 가꾸는 데 시간을 제일 많이 쓴다', x: shenIs('命宮') },
    { id: 'f_fu', g: 'focus', topic: '身宮', text: '돈이 안 되더라도 취미·신념·좋아하는 일에 깊이 빠져드는 편이다.', ex: '예: 돈이 안 되는 취미·덕질·신앙·봉사에 밤새 몰두한 적이 많다', x: shenIs('福德') },
    { id: 'f_guan', g: 'focus', topic: '身宮', text: '내 삶의 중심은 일이다. 직업과 성과에 에너지가 가장 많이 간다.', ex: '예: 나를 소개할 때 하는 일 이야기가 먼저 나오고, 일이 잘 풀려야 삶도 잘 풀린다고 느낀다', x: shenIs('官祿') },
    { id: 'f_qian', g: 'focus', topic: '身宮', text: '집에 있기보다 밖에서 사람을 만나고 돌아다닐 때 힘이 난다.', ex: '예: 주말에 집에만 있으면 처지고, 약속·여행·외근이 있는 날 오히려 기운이 난다', x: shenIs('遷移') },
    { id: 'f_cai', g: 'focus', topic: '身宮', text: '수입과 돈 관리가 늘 가장 큰 관심사다.', ex: '예: 통장 잔액·가계부·재테크를 자주 확인하고, 무엇을 고를 때 "돈이 되나"부터 따진다', x: shenIs('財帛') },
    { id: 'f_fuqi', g: 'focus', topic: '身宮', text: '연인·배우자와의 관계가 내 생활을 크게 좌우한다.', ex: '예: 연인과 사이가 좋으면 일도 잘되고, 다투면 며칠 동안 다른 일이 손에 안 잡힌다', x: shenIs('夫妻'), na: '연애 경험이 없다' },

    { id: 'i_lead', g: 'impression', topic: '命宮 주성', text: '주변에서 "듬직하다", "자존심이 세다"는 말을 자주 듣는다.', ex: '예: 모임에서 자연스럽게 결정을 맡게 되고, 남에게 아쉬운 소리를 잘 못 한다', hint: '이 중 하나라도 자주 들으면 "예"', from: [F('命宮', '紫微3 天府2 太陽1.5 七殺1.5 天梁1 武曲1 化權1')] },
    { id: 'i_think', g: 'impression', topic: '命宮 주성', text: '주변에서 "생각이 많다", "잘 따진다"는 말을 자주 듣는다.', ex: '예: 물건 하나 살 때도 후기·가격을 오래 비교하고, 말의 앞뒤가 안 맞으면 바로 눈에 띈다', hint: '이 중 하나라도 자주 들으면 "예"', from: [F('命宮', '天機3 巨門3 太陰1 天梁0.5 文昌0.5 文曲0.5 陀羅0.5')] },
    { id: 'i_gentle', g: 'impression', topic: '命宮 주성', text: '주변에서 "순하다", "편안하다", "감성적이다"는 말을 자주 듣는다.', ex: '예: 다툼을 피하고 분위기를 맞추는 편이고, 음악·영화에 쉽게 감동한다', hint: '이 중 하나라도 자주 들으면 "예"', from: [F('命宮', '天同3 太陰2.5 天府1 天相1 天機0.5')] },
    { id: 'i_social', g: 'impression', topic: '命宮 주성', text: '주변에서 "사교적이다", "재주가 많다"는 말을 자주 듣는다.', ex: '예: 처음 본 사람과도 금방 친해지고, 노래·운동·손재주 등 이것저것 잘한다는 말을 듣는다', hint: '이 중 하나라도 자주 들으면 "예"', from: [F('命宮', '貪狼3 廉貞2 太陽2 天同1 巨門0.5 破軍0.5 文曲0.5 化祿0.5')] },
    { id: 'i_drive', g: 'impression', topic: '命宮 주성', text: '주변에서 "추진력 있다", "고집이 세다"는 말을 자주 듣는다.', ex: '예: 정하면 바로 실행하고, 남이 말려도 내 방식대로 밀고 나간다', hint: '이 중 하나라도 자주 들으면 "예"', from: [F('命宮', '武曲3 七殺3 破軍2.5 廉貞1 擎羊1 火星1')] },
    { id: 'i_care', g: 'impression', topic: '命宮 주성', text: '주변에서 "반듯하다", "남을 잘 챙긴다"는 말을 자주 듣는다.', ex: '예: 약속·규칙을 잘 지키고, 동생·후배의 고민을 먼저 들어 주는 편이다', hint: '이 중 하나라도 자주 들으면 "예"', from: [F('命宮', '天相3 天梁2.5 太陽1 紫微0.5 天府0.5 左輔0.5 右弼0.5 化科0.5')] },

    { id: 's_good', g: 'study', topic: '文昌·文曲', pol: 'good', text: '글쓰기·시험·문서 작업은 남보다 수월한 편이다.', ex: '예: 보고서·과제 글쓰기가 어렵지 않고, 시험 요령을 남보다 빨리 잡는다', from: [F('命宮', '文昌2 文曲2 化科1.5 天機0.5 巨門0.5 天梁0.5 太陰0.3'), F('命三方', '文昌1.5 文曲1.5 化科1', 0.5)] },
    { id: 's_body', g: 'study', topic: '文昌·文曲', text: '책상에 앉아 하는 일보다 몸으로 하거나 사람을 상대하는 일이 더 맞다.', ex: '예: 서류 작업은 금방 지루하고, 현장 일·영업·운동처럼 움직이거나 사람을 만나는 일이 편하다', from: [F('命宮', '七殺0.7 破軍0.7 武曲0.5 貪狼0.5 擎羊0.3')], x: noneIn(['命宮', '命三方'], ['文昌', '文曲'], 1.5, '命宮·三方四正에 文昌·文曲이 없으면') },

    { id: 'a_fire', g: 'anger', topic: '命宮 煞星', text: '화가 나면 순간 확 터지지만 금방 풀린다.', ex: '예: 큰소리를 내고 나서 10분 뒤엔 아무렇지 않게 말을 건다', from: [F('命宮', '火星2.5 七殺1 破軍1 太陽0.5 廉貞0.5 貪狼0.3'), F('身', '火星2', 0.5)] },
    { id: 'a_bell', g: 'anger', topic: '命宮 煞星', text: '화가 나도 겉으론 참고 속에 오래 담아 두는 편이다.', ex: '예: 그 자리에선 웃고 넘어가지만, 몇 달이 지나도 그 일이 떠오른다', from: [F('命宮', '鈴星2 陀羅1.5 巨門1 太陰1 天機0.5 化忌1 地空0.3 地劫0.3'), F('身', '鈴星1.5 陀羅1', 0.5)] },
    { id: 'a_ram', g: 'anger', topic: '命宮 煞星', text: '불합리한 일이 생기면 그 자리에서 따지고 맞선다.', ex: '예: 새치기나 부당한 지시를 보면, 상대가 윗사람이어도 바로 말한다', from: [F('命宮', '擎羊2.5 七殺1 武曲1 巨門1 廉貞1 化權0.5'), F('身', '擎羊2', 0.5)] },
    { id: 'a_calm', g: 'anger', topic: '命宮 煞星', text: '웬만해선 화를 잘 내지 않는다.', ex: '예: 주변에서 "화내는 걸 본 적이 없다"는 말을 듣는다', from: [F('命宮', '天同2 天梁1 天府1 天相1 太陰0.5 祿存0.5 化祿0.5')], x: noneIn(['命宮'], SHA, 1, '命宮에 擎羊·陀羅·火星·鈴星이 없으면') },

    { id: 'm_save', g: 'money', topic: '財帛·空劫', pol: 'good', text: '돈은 꾸준히 모으고 지키는 편이다.', ex: '예: 월급이 들어오면 저축부터 떼어 두고, 큰돈을 쓰기 전에 오래 고민한다', from: [F('財帛', '天府2 武曲1.5 祿存1.5 太陰1 化祿1 天相0.5 紫微0.5'), F('命宮', '天府1.5 武曲1 祿存1', 0.5)] },
    { id: 'm_leak', g: 'money', topic: '財帛·空劫', pol: 'bad', text: '들어오는 만큼 나가거나, 한 번에 크게 빠져나간 적이 있다.', ex: '예: 월말이면 통장이 비거나, 빌려준 돈·투자로 큰돈을 잃은 적이 있다', from: [F('財帛', '地空2 地劫2 破軍1.5 化忌1.5 貪狼0.5 廉貞0.5 擎羊0.5'), F('命宮', '地空1 地劫1 破軍1', 0.6)] },
    { id: 'm_idle', g: 'money', topic: '財帛·空劫', text: '돈 자체에는 관심이 적은 편이다. 다른 가치가 먼저다.', ex: '예: 돈을 덜 받더라도 하고 싶은 일이나 의미 있는 일을 고른 적이 있다', from: [F('命宮', '地空1.5 地劫1.5 天梁1 天機0.5 天同0.5'), F('福德', '地空1.5 地劫1.5 天梁0.5')] },
    { id: 'm_bet', g: 'money', topic: '財帛·空劫', text: '큰 기회가 오면 승부를 거는 편이다.', ex: '예: 안정된 자리를 두고 창업·이직·큰 투자에 뛰어든 적이 있다', from: [F('命宮', '貪狼1.5 七殺1.5 破軍1 武曲1 廉貞0.5 天馬1'), F('財帛', '貪狼1.5 七殺1.5 武曲1 天馬1', 0.7)] },

    { id: 'b_close', g: 'siblings', topic: '兄弟宮', pol: 'good', text: '형제자매와 서로 의지하며 지낸다.', ex: '예: 고민이 생기면 형제자매에게 먼저 연락하고, 어려울 때 서로 돕는다', na: '형제가 없다', from: [F('兄弟', '天府2 天同2 天梁1.5 紫微1.5 太陰1.5 天相1.5 太陽1 左輔1 右弼1 天魁1 天鉞1 化祿1 化科0.5 祿存0.5')] },
    { id: 'b_far', g: 'siblings', topic: '兄弟宮', pol: 'bad', text: '형제자매와 경쟁·갈등이 있었거나 사이가 멀다.', ex: '예: 어릴 때 자주 비교당하거나 싸웠고, 지금은 명절에나 연락한다', na: '형제가 없다', from: [F('兄弟', '七殺2 破軍2 擎羊1.5 陀羅1 火星1 鈴星1 地空0.75 地劫0.75 化忌2 巨門1.5 廉貞0.5 武曲0.5')] },

    { id: 'p_support', g: 'parents', topic: '父母宮', pol: 'good', text: '자라면서 부모님(보호자)께 든든하게 지원받았다.', ex: '예: 공부·진학·독립할 때 부모님(보호자)이 돈과 마음으로 밀어 주셨다', from: [F('父母', '天梁2 天同1.5 天府1.5 太陰1.5 紫微1.5 太陽1.5 天相1 左輔1 右弼1 天魁1 天鉞1 化祿1 化科1 祿存0.5')] },
    { id: 'p_strict', g: 'parents', topic: '父母宮', text: '부모님(보호자)이 엄격했거나 기대가 컸다.', ex: '예: 성적·귀가 시간·진로에 기준이 높았고, 칭찬보다 지적을 많이 들었다', from: [F('父母', '七殺2 武曲1.5 擎羊1 廉貞1 化權1.5 紫微0.5 太陽0.5')] },
    { id: 'p_far', g: 'parents', topic: '父母宮', pol: 'bad', text: '부모님(보호자)과 거리감·갈등이 있었거나 일찍 독립했다.', ex: '예: 속마음을 부모님께 거의 말하지 않았거나, 20대 초반 전에 집을 나와 살았다', from: [F('父母', '破軍2 巨門1.5 陀羅1 火星1 鈴星1 地空0.75 地劫0.75 化忌2 天機0.75 天馬0.5')] },

    { id: 'd_anx', g: 'mind', topic: '福德宮', pol: 'bad', text: '혼자 있으면 생각이 꼬리를 물고 불안해지기 쉽다.', ex: '예: 잠들기 전에 지난 일·앞일을 계속 곱씹다가 쉽게 잠들지 못한다', from: [F('福德', '巨門2 天機1.5 化忌2 鈴星1 陀羅1 地空0.75 地劫0.75 火星0.5 太陰0.5')] },
    { id: 'd_easy', g: 'mind', topic: '福德宮', pol: 'good', text: '혼자 있을 때 대체로 마음이 편하고 낙천적이다.', ex: '예: 걱정거리가 있어도 "어떻게든 되겠지" 하고 잘 잔다', from: [F('福德', '天同2 天梁1.5 天府1.5 太陰1 化祿1 祿存1 天相1 紫微0.5')] },
    { id: 'd_thrill', g: 'mind', topic: '福德宮', text: '가만히 있으면 지루해서 새 자극이나 즐길 거리를 찾는다.', ex: '예: 쉬는 날 집에 있으면 답답해서 맛집·여행·새 취미를 찾아 나선다', from: [F('福德', '貪狼2 廉貞1.5 破軍1.5 七殺1 太陽1 天馬0.5')] },
    { id: 'd_work', g: 'mind', topic: '福德宮', text: '쉬는 날에도 일이나 목표 생각을 놓지 못한다.', ex: '예: 휴가 중에도 할 일 목록을 정리하고, 아무것도 안 한 날은 시간을 버린 것 같다', from: [F('福德', '武曲2 紫微1.5 七殺1 化權1.5 太陽0.5 天府0.5')] },

    { id: 'l_stable', g: 'love', topic: '夫妻宮', pol: 'good', text: '연애·결혼 관계가 대체로 안정적이고 오래 간다.', ex: '예: 한 사람과 몇 년씩 꾸준히 만나고, 큰 싸움 없이 지내는 편이다', na: '연애 경험이 없다', from: [F('夫妻', '天府2 天相1.5 天同1.5 太陰1.5 天梁1 紫微1 化祿1 化科1 左輔0.5 右弼0.5')] },
    { id: 'l_intense', g: 'love', topic: '夫妻宮', pol: 'bad', text: '연애가 강렬하게 시작해 기복이 큰 편이다.', ex: '예: 첫눈에 빠져 빠르게 가까워졌다가, 뜨거웠다 식었다를 반복한 적이 많다', na: '연애 경험이 없다', from: [F('夫妻', '貪狼2 廉貞2 破軍1.5 七殺1.5 火星1 鈴星1 擎羊1')] },
    { id: 'l_fight', g: 'love', topic: '夫妻宮', pol: 'bad', text: '연인·배우자와 말다툼이나 오해가 잦은 편이다.', ex: '예: 말 한마디에 서로 서운해지고, 같은 문제로 자주 다툰다', na: '연애 경험이 없다', from: [F('夫妻', '巨門2 化忌2 陀羅1 天機1 擎羊0.5 鈴星0.5')] },

    { id: 'v_many', g: 'move', topic: '天馬·遷移', text: '또래보다 이사·전학·이직을 많이 했다.', ex: '예: 이사·전학이 잦아 고향을 하나로 말하기 어렵거나, 학교·직장을 자주 옮겼다', from: [F('命宮', '天馬2 破軍1.5 七殺1 天機1 貪狼0.5 地空0.3 地劫0.3'), F('遷移', '天馬1.5 破軍0.5 七殺0.5 化祿0.5 化權0.5', 0.7), F('身', '天馬1.5', 0.5)] },
    { id: 'v_few', g: 'move', topic: '天馬·遷移', text: '한곳에 오래 머무는 편이다. 이사나 이직이 적었다.', ex: '예: 어릴 때부터 같은 동네에 오래 살았고, 학교·직장도 잘 옮기지 않았다', from: [F('命宮', '天府1.5 天同1 太陰0.5 天梁0.5 紫微0.5 武曲0.5 天相0.5')] },

    { id: 'w_thin', g: 'build', topic: '命宮 체형', top: 0.6, text: '마르거나 길쭉한 체형이다.', ex: '예: 많이 먹어도 살이 잘 안 찌고, "말랐다", "키가 커 보인다"는 말을 듣는다', from: [F('命宮', '天機2 巨門1 七殺1 破軍0.7 火星0.5 文昌0.3 文曲0.3')] },
    { id: 'w_round', g: 'build', topic: '命宮 체형', top: 0.6, text: '둥글고 살집이 있는 체형이다.', ex: '예: 얼굴이 둥근 편이고, 조금만 먹어도 살이 잘 붙는다', from: [F('命宮', '天同2 天府1.5 太陰1.5 祿存1 天相1 貪狼0.5 紫微0.5')] },
    { id: 'w_solid', g: 'build', topic: '命宮 체형', top: 0.6, text: '단단하고 다부진 체형이다.', ex: '예: 뼈대가 굵고 근육이 잘 붙어서 "다부지다", "튼튼하다"는 말을 듣는다', from: [F('命宮', '武曲2 七殺1.5 擎羊1 破軍1 廉貞0.5 太陽0.5 紫微0.5')] }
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

  /* p[0] = P(예), p[1] = P(아니오) */
  function lik(ch, q) {
    var s = optScore(ch, q), top = q.top || TOP;
    var y = 0.5 + K * (BASE + (top - BASE) * (1 - Math.exp(-s / TAU)) - 0.5);
    return { s: s, p: [y, 1 - y] };
  }

  /* 답 하나에 대한 사람이 읽는 점수: 그 답이 나올 확률이 58% 이상이면 맞음 1, 47% 이상이면 애매 0.5, 아니면 0 */
  function point(L, a) { if (a < 0) return null; var p = L.p[a]; return p >= 0.58 ? 1 : p >= 0.47 ? 0.5 : 0; }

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
    var c = this.c, exp = 0;
    for (var o = 0; o < 2; o++) {
      var po = 0; c.forEach(function (x, i) { po += post[i] * x.lik[q.id].p[o]; });
      if (po <= 0) continue;
      exp += po * H(c.map(function (x, i) { return post[i] * x.lik[q.id].p[o] / po; }));
    }
    return H(post) - exp;
  };
  Session.prototype.next = function () {
    var post = this.post(), asked = {}, perG = {}, self = this, best = null, bv = -1;
    this.ans.forEach(function (x) { asked[x.q] = 1; var g = QMAP[x.q].g; perG[g] = (perG[g] || 0) + 1; });
    var n = this.ans.filter(function (x) { return x.a >= 0; }).length, stop = n >= TARGET || this.ans.length >= MAX_ASK;
    if (!stop) Q.forEach(function (q) {
      if (asked[q.id] || (perG[q.g] || 0) >= GROUP_CAP) return;
      var g = self.gain(q, post); if (g > bv) { bv = g; best = q; }
    });
    var top = Math.max.apply(null, post);
    return { q: !stop && bv >= 0.008 ? best : null, gain: bv, top: top, post: post, answered: n, asked: this.ans.length, target: TARGET, max: MAX_ASK, enough: n >= TARGET };
  };
  Session.prototype.answer = function (qid, a) { this.ans.push({ q: qid, a: a }); };
  Session.prototype.undo = function () { return this.ans.pop(); };
  Session.prototype.scores = function () {
    var self = this;
    return this.c.map(function (c) {
      var tot = 0, n = 0;
      self.ans.forEach(function (x) { var pt = point(c.lik[x.q], x.a); if (pt != null) { tot += pt; n++; } });
      return { pts: tot, n: n };
    });
  };
  var QMAP = {}; Q.forEach(function (q) { QMAP[q.id] = q; });

  /* 채점표를 사람이 읽는 문장으로 */
  function rules(q) {
    var r = [];
    (q.from || []).forEach(function (f) {
      var where = f.p === '命三方' ? '命宮의 三方四正(대궁·삼합궁)' : f.p === '身' ? '身宮' : E.PAL_HJ[f.p];
      r.push(where + (f.k !== 1 ? ' (×' + f.k + ')' : '') + ': ' + Object.keys(f.t).map(function (k) { return k + ' ' + f.t[k]; }).join(' · '));
    });
    if (q.x) r.push(q.x.r);
    if (q.pol === 'good') r.push('밝기 보정: 廟·旺 ×1.15, 陷 ×0.7');
    if (q.pol === 'bad') r.push('밝기 보정: 廟·旺 ×0.85, 陷 ×1.2');
    r.push('예일 확률: 점수 0이면 ' + Math.round((0.5 + K * (BASE - 0.5)) * 100) + '%, 점수가 오를수록 최대 ' + Math.round((0.5 + K * ((q.top || TOP) - 0.5)) * 100) + '%');
    return r;
  }

  root.ZWQ = { Q: Q, QMAP: QMAP, Session: Session, lik: lik, point: point, optScore: optScore, rules: rules, items: items, TARGET: TARGET, MAX_ASK: MAX_ASK };
})(typeof window !== 'undefined' ? window : globalThis);
