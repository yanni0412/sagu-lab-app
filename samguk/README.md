# 삼국 합치기 방어 (앱인토스 미니게임 시제품)

같은 병종·같은 단계의 병사 둘을 합치면 강해지고, 3단계부터 장수가 나옵니다.
3단계부터는 게이지가 차면 눌러서 필살기를 씁니다(`src/sim.js` 의 `SKILLS`, 효과는 `src/fx.js`).
첫 판에는 관우를 주고 필살기·소환·합치기를 안내합니다(`src/tutorial.js`, 건너뛰기 가능).
5개 전투, 보상형 광고는 "부활 1번"과 "승리 보상 2배" 두 곳입니다.

- `src/sim.js` 게임 규칙 (수치 조정은 여기)
- `src/draw.js` 그림 (전부 코드로 직접 그림)
- `src/main.js` 화면과 조작, `src/ads.js` 토스 광고

```bash
npm install
npm test          # 봇 난이도 확인 + 브라우저 검증
npm run build     # samguk-merge.ait (테스트 광고 ID)
RELEASE=1 AD_REWARDED_ID=... npm run build   # 출시용
```

출시 절차(콘솔 등록, 게임 등급분류, 광고 그룹, 사업자 등록)는 `../toss/README.md` 와
같습니다. appName 은 `samguk-merge`, 광고 그룹은 보상형 1개입니다.
등급분류 설문에는 "만화풍 전투, 피 표현 없음, 결제·유료 뽑기 없음"을 사실대로 적으세요.

아직 확인하지 않은 것: 실제 토스 앱 실행, 사람이 해 본 재미와 난이도.
