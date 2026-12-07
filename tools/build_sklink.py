#!/usr/bin/env python3
"""카드 → Sketchy 새 과 정거장 지도를 인출훈련 SRS 에 심는다(2026-12-02).

  python3 tools/build_sklink.py <sketchy 저장소 경로>

읽는 것: <sketchy>/src/lessons/l/*.json(정거장 src 의 카드 id) · curriculum.json(보관함 과는 뺀다)
         · lesson_map.json(과를 다시 그리며 src 에서 빠진 카드의 원래 과)
쓰는 것: 한의학_인출훈련_학습과학.html 의 /*SKLINK:START*/ … /*SKLINK:END*/ 구간
  SKLINK  카드 → ['과.정거장', …]  (소품 정거장 먼저 · 셋까지 · 원래 과만 아는 카드는 '과.0' = 장면 전체)
  SKSTOP  '과.정거장' → [과 제목, 소품, 고리]
손으로 고치지 말고 다시 돌린다. 덱 파일 하나로 끝나는 꼴(외부 의존 0)은 그대로 — 그림만 사이트에서 받는다.
"""
import json, sys, re, glob, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRS = ROOT / '한의학_인출훈련_학습과학.html'
SK = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '../sketchy').resolve()
LD = SK / 'src' / 'lessons'

s = SRS.read_text(encoding='utf8')
i = s.index('const FULLDECK = ') + len('const FULLDECK = ')
deck, _ = json.JSONDecoder().raw_decode(s[i:])
ids = {c['id'] for c in deck}

cur = json.loads((LD / 'curriculum.json').read_text(encoding='utf8'))
shelf = {x['lesson'] for x in cur.get('shelf', [])}
L = {}
for fn in sorted(glob.glob(str(LD / 'l' / '*.json'))):
    x = json.loads(pathlib.Path(fn).read_text(encoding='utf8'))
    if x['id'].startswith('_') or x['id'] in shelf:
        continue
    L[x['id']] = x

def cut(t, n):
    t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', str(t or ''))).strip()
    return t if len(t) <= n else t[:n - 1] + '…'

def kind(st):
    return st.get('kind') or ('frame' if st['n'] == 0 else 'station')

hits = {}
for lid, x in L.items():
    for st in x['stations']:
        for c in st.get('src') or []:
            if c in ids:
                hits.setdefault(c, []).append((0 if kind(st) not in ('frame', 'review') and st.get('box') else 1, lid, st))
# 과를 다시 그리며 정거장 src 가 교재 출처로 바뀌어 빠진 카드 — 원래 과(lesson_map)로만 잇는다
orig = {}
for m in json.loads((LD / 'lesson_map.json').read_text(encoding='utf8')).get('lessons', []):
    for st in m.get('stations', []):
        for c in st.get('cards') or []:
            orig.setdefault(c, m['id'])
# 모델이 고른 정거장(tools/sklink_extra.json) — sketchy 정거장 JSON 은 녹음 해시 때문에 고치지 않는다
EXF = ROOT / 'tools' / 'sklink_extra.json'
extra = json.loads(EXF.read_text(encoding='utf8')).get('links', {}) if EXF.exists() else {}
# [2026-12-03] 값은 정거장 하나 또는 목록(전수 검수에서 빠진 항목을 맡는 정거장을 더함)
for c, ks in extra.items():
    for k in ([ks] if isinstance(ks, str) else ks):
        lid, n = k.rsplit('.', 1)
        st = next((t for t in L.get(lid, {}).get('stations', []) if str(t['n']) == n), None)
        if c in ids and st is not None and all(x[2] is not st for x in hits.get(c, [])):
            hits.setdefault(c, []).append((0, lid, st))
# [2026-12-03] 전수 검수에서 답과 무관하다고 본 연결을 뗀다(tools/sklink_extra.json 의 drop: 카드 → ['과.정거장'])
DROP = json.loads(EXF.read_text(encoding='utf8')).get('drop', {}) if EXF.exists() else {}
for c, ks in DROP.items():
    if c in hits:
        hits[c] = [x for x in hits[c] if f"{x[1]}.{x[2]['n']}" not in ks]
SKLINK, SKSTOP = {}, {}
for c in sorted(ids):
    # [2026-12-07] 여섯 → 열: 十問歌처럼 항목이 많은 카드는 항목마다 정거장이 걸린다
    h = sorted(hits.get(c, []), key=lambda t: t[0])[:10]
    if not h and orig.get(c) in L:
        x = L[orig[c]]
        h = [(1, x['id'], x['stations'][0])]
    if not h:
        continue
    SKLINK[c] = []
    for _, lid, st in h:
        k = f"{lid}.{st['n']}"
        SKLINK[c].append(k)
        if k not in SKSTOP:
            obj = L[lid].get('place') if kind(st) == 'frame' else st.get('obj')
            SKSTOP[k] = [cut(L[lid]['title'].split(' — ')[0], 40), cut(obj, 80), cut(st.get('hook'), 80)]

block = ('/*SKLINK:START — tools/build_sklink.py 생성물. 손으로 고치지 말 것.*/var SKLINK='
         + json.dumps(SKLINK, ensure_ascii=False, separators=(',', ':'))
         + ',SKSTOP=' + json.dumps(SKSTOP, ensure_ascii=False, separators=(',', ':')) + ';/*SKLINK:END*/')
if '/*SKLINK:START' in s:
    s = re.sub(r'/\*SKLINK:START.*?SKLINK:END\*/', lambda m: block, s, flags=re.S)
else:
    s = s.replace('const FULLDECK = ', block + '\nconst FULLDECK = ', 1)
SRS.write_text(s, encoding='utf8')
n_stop = sum(1 for c in SKLINK if not SKLINK[c][0].endswith('.0'))
print(f'카드 {len(ids)} · 연결 {len(SKLINK)}(소품 정거장 {n_stop} · 장면 전체만 {len(SKLINK) - n_stop}) · 정거장 {len(SKSTOP)} · 안 걸림 {len(ids) - len(SKLINK)}')
