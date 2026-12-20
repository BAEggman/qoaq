#!/usr/bin/env python3
# 불의타 카드 검사. 실패가 하나라도 있으면 올리지 않는다. 경고는 하나씩 열어 보고, 그대로 둘 것은 기록에 까닭을 적는다.
# 쓰기: python3 bulyita/lint.py bulyita/cards_NN.json bulyita/log_NN.md 불의타_조문분류표_20261210.tsv [묶음 번호, 예: ①]
import json, sys, re, csv
cards = json.load(open(sys.argv[1], encoding='utf-8'))
log = open(sys.argv[2], encoding='utf-8').read() if len(sys.argv) > 2 else ''
rows = {r['id']: r for r in csv.DictReader(open(sys.argv[3], encoding='utf-8-sig'), delimiter='\t')} if len(sys.argv) > 3 else {}
batch = sys.argv[4] if len(sys.argv) > 4 else ''
HAN = '\u3400-\u9fff\uf900-\ufaff'
def han(s): return ''.join(re.findall(f'[{HAN}]+', s))
def runs(s, n): return [x for x in re.findall(f'[{HAN}]+', s) if len(x) >= n]
def rowid(cid):
    m = re.fullmatch(r'BU-([KC])(\d{4})(-\d)?', cid)
    return m and (('개론원문-%03d' if m.group(1) == 'K' else '총강-%04d') % int(m.group(2)))
subjects = {r['과목'] for r in rows.values()}
# 물음 앞 단서에 붙는 책 · 사람 이름은 orig에 없어도 된다(한글로 바꿔 적지 않는다)
NAMES = set()
for r in rows.values():
    for x in re.findall(f'[{HAN}]+', r.get('표기출전', '')): NAMES.add(x)
NAMES |= set('''張介賓 張景岳 李中梓 李士材 薛己 薛立齋 張志聰 張隱庵 馬蒔 王冰 吳崑 唐容川 唐宗海 葉天士 葉桂 朱丹溪 朱震亨 李東垣 李杲 劉完素 劉河間 張從正 張子和 張元素 王好古 羅天益 滑壽 滑伯仁
孫一奎 趙獻可 虞摶 虞搏 李時珍 汪昂 王淸任 王清任 吳瑭 吳鞠通 王孟英 王士雄 喩昌 喻昌 喩嘉言 喻嘉言 張璐 張石頑 沈金鰲 何夢瑤 陳修園 陳念祖 徐大椿 徐靈胎 尤怡 尤在涇 柯琴 成無己 張仲景 張機 華佗 扁鵲 孫思邈 巢元方
王叔和 皇甫謐 陶弘景 錢乙 陳言 陳無擇 嚴用和 楊士瀛 危亦林 戴思恭 戴原禮 王綸 汪機 萬全 龔廷賢 龔信 許浚 李梴 繆希雍 吳有性 吳又可 戴天章 余霖 余師愚 楊栗山 薛雪 薛生白 陳士鐸 傅山 程國彭 吳謙 沈目南 周學海
張錫純 石芾南 雷豊 雷豐 何廉臣 兪根初 俞根初 李用粹 林珮琴 費伯雄 王旭高 黃元御 高士宗 高世栻 楊上善 全元起 林億 呂廣 楊玄操 徐春甫 武之望 陳自明 王肯堂 張三錫 章虛谷 章楠 吳謙 程杏軒 羅美 張山雷 惲鐵樵
王履 王安道 劉純 樓英 李濂 兪震 魏之琇 江瓘 方有執 喻氏 張氏 王氏 李氏 朱氏 葉氏 薛氏 吳氏 沈氏 陳氏 內經 素問 靈樞 難經 傷寒論 金匱要略 本草綱目 景岳全書 類經 東醫寶鑑 醫學入門 醫貫 醫宗必讀 醫宗金鑑'''.split())
def is_name(seg): return seg in NAMES or any(seg in n for n in NAMES if len(n) > len(seg)) or _cover(seg)
def _cover(seg):
    # seg가 이름들만으로 이어 붙여졌는지(예: 張介賓類經)
    ok = [False] * (len(seg) + 1); ok[0] = True
    for i in range(len(seg)):
        if ok[i]:
            for L in range(2, len(seg) - i + 1):
                if seg[i:i + L] in NAMES: ok[i + L] = True
    return ok[len(seg)]
fail, warn, seen = [], [], set()
for c in cards:
    i = c.get('id', '?')
    F = lambda m, i=i: fail.append(f'{i}: {m}')
    W = lambda m, i=i: warn.append(f'{i}: {m}')
    missing = [k for k in ('id', 'ch', 'gn', 'q', 'a', 'orig', 'src', 'exp') if k not in c or (k != 'gn' and not c[k])]
    if missing: F('필드가 비었음 ' + ' · '.join(missing)); continue
    if not re.fullmatch(r'BU-(K\d{4}|C\d{4}|B\d{3}|P\d{2}|U\d{3})(-\d)?', i): F('id 꼴이 다름')
    if i in seen: F('id 중복')
    seen.add(i)
    if subjects and c['ch'] not in subjects: F('ch가 분류표 과목 값이 아님')
    if not re.fullmatch(r'불의타[1-6]', c['src']): F('src는 불의타1~6')
    q, a, e = c['q'], c['a'], c['exp']
    # 가. 묻지 않는 것: 출전, 열린 물음, 통째 나열
    if re.search(r'출전|어느 (편|책)|무슨 (편|책)|어디에 (나오|실려)', re.sub(r'『[^』]*』', '', q)): F('출전을 묻는다')
    if re.search(r'설명하|서술하|관련 표현|특징은|에 대해|모두 (쓰|고르|대|적)|전부|나열', q): F('열린 물음이거나 나열을 통째로 묻는다')
    # 나. 한 장에 사실 하나: 빈칸 3곳까지, 답 한 덩어리 8자까지
    blanks = len(re.findall(r'\(\s*\)', q))
    if blanks > 3: F(f'빈칸이 {blanks}곳(3곳까지)')
    if ' — ' not in a: F('답은 「답 — 원문. 풀이」 꼴'); continue
    head, body = a.split(' — ', 1)
    parts = [p.strip() for p in head.split(' · ')]
    if blanks and len(parts) != blanks: F(f'빈칸은 {blanks}곳인데 답은 {len(parts)}덩어리')
    if not blanks and len(parts) > 3: F('답이 3덩어리를 넘음')
    if any(len(p) > 8 for p in parts): F('답 한 덩어리가 8자를 넘음')
    if len(q) > 120: W(f'물음이 김({len(q)}자)')
    # 다. 답을 물음에 흘리지 않는다
    qh = han(re.sub(r'『[^』]*』', '', q))
    for p in parts:
        if blanks and len(han(p)) >= 2 and han(p) in qh: W(f'답 「{p}」이 물음에도 나온다')
    # 라. 글자: 물음과 답의 한자는 orig에서 온 것이어야 하고, orig는 분류표 원문에 있어야 한다
    O = han(c['orig'])
    for seg in runs(re.sub(r'『[^』]*』|〔[^〕]*〕', ' ', q), 3):
        if seg not in O and not is_name(seg): W(f'물음의 「{seg}」이 orig에 없다')
    for seg in runs(re.sub(r'〔[^〕]*〕', ' ', body), 4):
        if seg not in O: W(f'답의 「{seg}」이 orig에 없다')
    rid = rowid(i)
    if rid and rows:
        if rid not in rows: F(f'분류표에 {rid}가 없음')
        else:
            src = han(rows[rid]['원문'])
            miss = [s.strip() for s in re.split(r'…|\.\.\.', c['orig']) if han(s) and han(s) not in src]
            if miss and rid not in log: F(f'orig가 {rid}의 원문과 다른데 기록에 없음: {miss[0][:24]}')
    # 마. 풀이의 꼴
    if not e.get('logic') or not e.get('trap'): F('exp.logic · exp.trap이 비었음')
    else:
        if '핵심 직관:' not in e['logic'] or '결정적 단서:' not in e['logic']: F('exp.logic에 「결정적 단서:」 · 「핵심 직관:」이 있어야 함')
        if not e['trap'].startswith('파놓은 함정:'): F('exp.trap은 「파놓은 함정:」으로 시작')
    if 'chain' in e and not (isinstance(e['chain'], list) and 3 <= len(e['chain']) <= 5): F('exp.chain은 3~5마디')
# 바. 내 묶음의 조문이 카드나 기록 어느 한쪽에 다 있는가
if batch and rows:
    made = {rowid(c.get('id', '')) for c in cards}
    for rid, r in rows.items():
        if r['묶음'] == batch and r['투입순서'] == '후보' and rid not in made and rid not in log:
            fail.append(f'{rid}: 카드도 기록도 없음')
for w in warn: print('경고', w)
for f in fail: print('실패', f)
print(f'카드 {len(cards)}장 · 실패 {len(fail)} · 경고 {len(warn)}')
sys.exit(1 if fail else 0)
