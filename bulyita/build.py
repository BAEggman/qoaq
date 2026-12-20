#!/usr/bin/env python3
# 불의타 전용 페이지 빌드: 한의학_인출훈련_학습과학.html(원본, 고치지 않음) → 불의타_인출훈련.html
# 쓰기: python3 bulyita/build.py   (저장소 루트에서)
import json, glob, sys, re, collections
SRC = '한의학_인출훈련_학습과학.html'
OUT = '불의타_인출훈련.html'
WARN = 'bulyita/겹침_경고.txt'
EXAM_DAY = '2028-01-01'   # 목표 시험일. 날짜가 정해지면 이 줄만 바꾼다.
def die(m): sys.exit('멈춤: ' + m)
cards, seen = [], set()
for fn in sorted(glob.glob('bulyita/cards_*.json')):
    for c in json.load(open(fn, encoding='utf-8')):
        for k in ('id', 'ch', 'gn', 'q', 'a', 'src', 'exp'):
            if k not in c or (k != 'gn' and not c[k]): die(f'{fn} {c.get("id")} 필드 {k} 비었음')
        if not c['exp'].get('logic'): die(f'{fn} {c["id"]} exp.logic 비었음')
        if c['id'] in seen: die('id 중복 ' + c['id'])
        seen.add(c['id']); cards.append({k: c[k] for k in ('id', 'ch', 'gn', 'q', 'a', 'src', 'exp')})   # orig는 검사용이라 페이지에 싣지 않는다
if not cards: die('카드가 없음')
cards.sort(key=lambda c: (c['src'], c['id']))
t = open(SRC, encoding='utf-8').read()
def once(old, new):
    global t
    if t.count(old) != 1: die('원본에서 한 번만 나와야 하는 글을 못 찾음: ' + old[:40])
    t = t.replace(old, new)
# a. 덱 바꾸기 (배열을 괄호 맞춰 잘라 냄)
head = 'const FULLDECK = '
i = t.find(head + '[')
if i < 0 or t.count(head + '[') != 1: die('FULLDECK 못 찾음')
j = i + len(head); depth = 0; instr = esc = False
for k in range(j, len(t)):
    ch = t[k]
    if instr:
        if esc: esc = False
        elif ch == '\\': esc = True
        elif ch == '"': instr = False
    elif ch == '"': instr = True
    elif ch == '[': depth += 1
    elif ch == ']':
        depth -= 1
        if depth == 0: end = k + 1; break
else: die('FULLDECK 끝을 못 찾음')
deck_js = json.dumps(cards, ensure_ascii=True, separators=(', ', ': ')).replace('</', '<\\/')
t = t[:j] + deck_js + t[end:]
# b. 저장 키 (같은 주소라 키가 같으면 기존 진도를 덮어쓴다)
once('const KEY="hanui_retrieval_v1";', 'const KEY="hanui_bulyita_v1";')
# c. 새 카드는 우선(src) 낮은 것부터
once('  news = shuffle(news).slice(0, budget);',
     '  news = shuffle(news).sort((a,b)=> a.src<b.src?-1:(a.src>b.src?1:0)).slice(0, budget);')
# d. 본 카드의 복습을 새 카드보다 먼저
once('    const ba=sa?sa.box:1, bb=sb?sb.box:1;',
     '    const na=(sa&&sa.seen>0)?0:1, nb=(sb&&sb.seen>0)?0:1; if(na!==nb) return na-nb;\n    const ba=sa?sa.box:1, bb=sb?sb.box:1;')
# e. 제목
once('<title>한의학 인출훈련 · 학습과학</title>', '<title>불의타 원문 인출훈련</title>')
once('<h1>한의학개론 학습기</h1>', '<h1>불의타 원문 학습기</h1>')
# f. 시험일 — 본 앱에 적힌 날짜와 상관없이 전용 페이지는 EXAM_DAY로 맞춘다
pat = re.compile(r'const EXAM = new Date\("\d{4}-\d{2}-\d{2}T00:00:00"\)')
if len(pat.findall(t)) != 1: die('시험일(const EXAM) 줄을 못 찾음')
t = pat.sub(f'const EXAM = new Date("{EXAM_DAY}T00:00:00")', t)
y, m, d = (int(x) for x in EXAM_DAY.split('-'))
t = re.sub(r'시험일\(\d{4}\.\d{1,2}\.\d{1,2}\)', f'시험일({y}.{m}.{d})', t)
t = re.sub(r'<span id="examDate">[^<]*</span>', f'<span id="examDate">{y}. {m}. {d}.</span>', t)
# h. 빈칸 카드에 맞춘 두 가지 — 답이 「답 — 원문. 풀이」 꼴이라 본 앱의 두 선택 기능이 그대로는 어색하다
#  h-1. 「단계 공개」: 「 — 」 앞의 답 조각만 가리고, 다 열면 원문 · 풀이까지 한꺼번에 보여 준다
once('  const parts=splitAnswer(full);',
     '  const cut = item.rev ? -1 : full.indexOf(" \u2014 ");\n  const parts=splitAnswer(cut>0 ? full.slice(0,cut) : full);')
once('    const show=()=>{ b.textContent=p; b.classList.add("shown"); };',
     '    const show=()=>{ b.textContent=p; b.classList.add("shown"); if(cut>0 && !at.querySelector(".blank:not(.shown)")){ at.textContent=curFull; $("#aFullBtn").classList.add("hide"); } };')
once('  $("#aFullBtn").classList.toggle("hide", parts.length<=1);',
     '  $("#aFullBtn").classList.toggle("hide", parts.length<=1 && cut<=0);')
#       풀이(해설)에는 답이 그대로 나오므로, 가린 조각이 남아 있는 동안은 풀이도 접어 둔다
once('    const show=()=>{ b.textContent=p; b.classList.add("shown"); if(cut>0 && !at.querySelector(".blank:not(.shown)")){ at.textContent=curFull; $("#aFullBtn").classList.add("hide"); } };',
     '    const show=()=>{ b.textContent=p; b.classList.add("shown"); if(cut>0 && !at.querySelector(".blank:not(.shown)")){ at.textContent=curFull; $("#aFullBtn").classList.add("hide"); renderExplain(cur); } };')
once('  renderExplain(item);\n',
     '  renderExplain(item);\n  if(opts.recall==="progressive" && $("#aText").querySelector(".blank:not(.shown)")) $("#explainWrap").classList.add("hide");\n')
once('$("#aFullBtn").addEventListener("click",()=>{ $("#aText").textContent=curFull; $("#aFullBtn").classList.add("hide"); });',
     '$("#aFullBtn").addEventListener("click",()=>{ $("#aText").textContent=curFull; $("#aFullBtn").classList.add("hide"); renderExplain(cur); });')
#  h-3. 본 앱 2,016문항용 「CSV 불러오기」 단추는 이 페이지에서 감춘다(누르면 불의타 덱이 다른 덱으로 바뀜)
once('<button class="ghost chip" id="importBtn">', '<button class="ghost chip" id="importBtn" style="display:none">')
#  h-2. 「양방향 인출」: 빈칸 카드는 답 → 물음으로 뒤집으면 뜻이 없으므로 이 페이지에서는 뒤집지 않는다
once('function reversible(c){ return c.a.length<=40 && !c.a.includes("→") && (c.a.match(/[.·]/g)||[]).length<=2; }',
     'function reversible(c){ return false; }')
once('양방향 인출 <span class="hint">정답 → 개념도 인출</span>',
     '양방향 인출 <span class="hint">이 페이지는 빈칸 카드라 쓰지 않음</span>')
once('<button class="chip" id="revToggle">꺼짐</button>', '<button class="chip" id="revToggle" disabled>꺼짐</button>')
if 'hanui_retrieval_v1' in t: die('옛 저장 키가 남아 있음')
open(OUT, 'w', encoding='utf-8').write(t)
print(f'{OUT}: 카드 {len(cards)}장, 우선별', {s: sum(1 for c in cards if c["src"] == s) for s in sorted({c["src"] for c in cards})})
# g. 겹침 경고 — 답의 한자가 4글자씩 70% 넘게 겹치는 카드 쌍을 적어 둔다. 빌드는 멈추지 않고, 뺄지는 ⑬이 정한다.
def base(cid): return re.sub(r'-\d+$', '', cid)
def grams(c):
    s = ''.join(re.findall(r'[㐀-鿿]+', c['a']))
    return {s[n:n + 4] for n in range(len(s) - 3)}
G = {c['id']: grams(c) for c in cards}
where = collections.defaultdict(list)
for cid, g in G.items():
    for x in g: where[x].append(cid)
share = collections.Counter()
for ids in where.values():
    if len(ids) > 40: continue
    for a in range(len(ids)):
        for b in range(a + 1, len(ids)):
            if base(ids[a]) != base(ids[b]): share[tuple(sorted((ids[a], ids[b])))] += 1
dups = sorted((a, b, n) for (a, b), n in share.items()
              if min(len(G[a]), len(G[b])) >= 6 and n / min(len(G[a]), len(G[b])) >= 0.7)
open(WARN, 'w', encoding='utf-8').write(''.join(f'{a}\t{b}\t겹치는 4글자 {n}\n' for a, b, n in dups))
print(f'겹침 경고 {len(dups)}쌍 → {WARN}')
