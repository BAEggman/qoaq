# 자미두수 명반 보정 — 운영 메모

- 사이트: https://baeggman.github.io/qoaq/ziwei/
- 해석 서버: https://ziwei-api.entertain456842.workers.dev — Cloudflare Worker `ziwei-api`. Cloudflare가 이 저장소의 `ziwei/worker` 폴더를 main 브랜치에 push될 때마다 자동 배포한다.

## 구조
브라우저(명반 계산·판별 질문) → Worker(API 키 보관, 하루 한도 검사) → Anthropic Claude API(스트리밍) → 브라우저.
API 키는 Cloudflare 비밀값에만 있고 페이지 코드에는 없다. 생년월일·출생 시각은 서버로 보내지 않는다.

## 설정 바꾸기 — `worker/wrangler.toml`의 [vars]
| 항목 | 기본 | 뜻 |
|---|---|---|
| MODEL | claude-sonnet-5-5 | `claude-haiku-5-5`로 바꾸면 비용 약 1/20 |
| EFFORT | medium | low / medium / high |
| DAILY_BUDGET_USD | 7 | 하루 최대 지출(달러). 실제 토큰 사용량으로 계산하고 한국 시간 자정에 초기화. 7이면 한 달 약 $200 속도 |
| PER_IP_DAILY | 5 | 한 연결(IP)당 하루 해석 횟수 |
| DAILY_LIMIT | 400 | 하루 최대 횟수(예산과 별도 안전장치) |
| ALLOWED_ORIGINS | https://baeggman.github.io | 해석 서버를 부를 수 있는 사이트 |

## 비밀값 — Cloudflare 대시보드 → Workers & Pages → ziwei-api → Settings → Variables and Secrets
- `ANTHROPIC_API_KEY` (필수)
- `ACCESS_CODE` (선택): 정하면 초대 코드를 아는 사람만 AI 해석 가능

## 비용 (Sonnet 5.5, 입력 $2 · 출력 $10 / 100만 토큰 기준 대략)
- 1회: 짧게 약 $0.05 · 보통 약 $0.10 · 깊게 약 $0.15~0.25
- 하루 예산 $7이면 보통 해석 기준 하루 약 70회, 짧게만 쓰면 약 140회
- Anthropic Console(platform.claude.com)에서 월 지출 한도를 걸어 둘 것

## 해석 방식 바꾸기
`worker/src/prompt.js` — 자미두수프로젝트 지침 원문 + 웹 봇 규칙. 고쳐서 main에 push하면 반영된다.
- 말투 규칙은 맨 위 [웹 봇 운영 규칙]: 한자 금지(한글 독음), 성향마다 "예:" 생활 장면, Fact/Claim/Disclosure → 명반 근거/해석/달라질 수 있는 점

## 판별 질문·채점표 바꾸기
`kb.js` — 예/아니오 판별 문장 39개와 별별 점수표. 명반 계산·시간 보정은 `engine.js`.
- 질문 수: `kb.js` 맨 위 `TARGET`(답 6개에서 끝)·`MAX_ASK`(모르겠다 포함 최대 8문항)
- 답 하나의 무게: `K`(0.6 = 60%만 반영). 올리면 질문 적게 끝나지만 답이 틀릴 때 더 크게 흔들린다
- 시간대 구간(새벽·아침·낮·저녁·밤·오전·오후): `engine.js`의 `BANDS`
- 문장 아래 생활 예시: 각 문항의 `ex`, 답 안내 문구: `hint`(없으면 "대체로 그렇다면 예")
- 화면 기본 표기는 한글. 결과 명반 '크게 보기'에서 한자로 바꿀 수 있다. 요약 카드 설명은 `index.html`의 `STAR_DESC`·`SHEN_DESC`·`DEC_DESC`

## 고친 뒤 꼭 할 일
`index.html` 아래쪽 스크립트 태그의 `?v=` 숫자를 올린다. GitHub Pages가 파일을 10분 동안 캐시해서, 숫자를 안 올리면 새 index.html과 예전 kb.js가 섞여 질문이 빈칸으로 보일 수 있다.
