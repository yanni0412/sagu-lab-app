---
name: antialgorithm
description: "Antialgorithm: designs posters, flyers, event announcements, book or zine covers and social cards that do not look template- or AI-made. It works with a hand-made, printed feel: risograph ink layers that overlap and slip out of register, wobbly hand-drawn lines from a fixed seed, paper grain and halftone, clustered rather than uniform texture, and bold Korean type with strong scale contrast. It avoids the algorithmic defaults (purple gradients, glass cards, centered emoji heroes, one sans-serif everywhere, evenly scattered decoration) and exports a print-ready PDF (A3/A4) and high-resolution PNG. Use whenever the user wants a 포스터, 전단지, 행사 홍보물, 공연·전시 포스터, 독립출판 표지, 인스타 피드 카드, '리소 느낌', '손맛 나게', 'AI 티 안 나게', '템플릿 같지 않게', '레트로 인쇄 느낌', or says a design looks too generic, even if they never say 'antialgorithm'. Not for charts of numeric data (use dataviz), multi-page documents, or app UI components (use frontend-design)."
---

# Antialgorithm — 손으로 찍은 것 같은 포스터

목표는 **"누가 고민해서 만들었구나"** 하는 인상입니다. 기본값을 고르는 대신 결정을 내립니다: 잉크 2~3도, 글꼴 하나 + 손글씨 하나, 과감한 크기 차이, 일부러 남긴 손자국. 그러면서도 날짜·장소 같은 정보는 정확하고 잘 읽혀야 합니다.

## 산출물

- `poster.html` — 고쳐 쓸 수 있는 원본(의존성은 Google Fonts뿐)
- `poster.png` — 미리보기·SNS용 (보통 `--scale 2`)
- `poster.pdf` — 인쇄용 (`@page` 크기 그대로, 질감 포함 300ppi)
- 필요하면 `poster-flat.pdf` — 질감을 끈 가벼운 벡터 PDF(교정·웹용)

## 작업 순서

1. **사실부터 모은다.** 무엇을 / 언제(날짜·요일·시간) / 어디서 / 누가 / 무엇을 가져오면 되는지, 그리고 크기(A3·A4·인스타 등). 날짜와 요일은 직접 계산해 확인한다(`python3 -c "import datetime;print(datetime.date(2026,12,20).strftime('%A'))"`). 모르는 정보는 지어내지 말고 `[장소]`처럼 비워 두고 사용자에게 알린다.
2. **콘셉트를 한 문장으로.** "비 오는 날 골목 장터, 리소 3도, 시장 차양 줄무늬"처럼 *물성 참고 하나 + 잉크 조합 하나 + 내용에서 나온 장식 하나*. 잉크·글꼴 고르기는 `references/anti-defaults.md` 3~4절.
3. **템플릿을 복사해 고친다.** `assets/poster-template.html`을 작업 폴더로 복사. 고칠 곳:
   - `:root`의 잉크 색, `<link>`의 글꼴
   - `<!-- REPLACE -->` 아래 글 블록(위치는 mm 단위)
   - `<script>`의 그림 부분 — 차양·우산·웅덩이·도장·비를 내용에 맞는 모티프로 바꾼다
   - `keepOut` 사각형을 글 위치에 맞게 (질감이 글자를 지나가지 않게)
4. **찍어서 본다.** 매번 PNG를 직접 열어 확인하고 겹침·잘림을 고친다. 시드를 2~3개 바꿔 보고 가장 좋은 걸 고른다.
   ```bash
   node scripts/capture.cjs poster.html --selector "#poster" --scale 1 --width 1300 --height 1700 --out check.png
   node scripts/capture.cjs "poster.html?seed=42" --selector "#poster" --scale 1 --width 1300 --height 1700 --out seed42.png
   ```
5. **스스로 비평 한 바퀴.** `references/anti-defaults.md` 1절(기본값 흔적)과 5절(체크리스트)로 점검하고 한 번 더 다듬는다.
6. **내보낸다.**
   ```bash
   node scripts/capture.cjs "poster.html?seed=42" --selector "#poster" --scale 2 --width 1300 --height 1700 --out poster.png
   node scripts/capture.cjs "poster.html?seed=42" --pdf --out poster.pdf          # 인쇄용
   node scripts/capture.cjs "poster.html?seed=42&flat=1" --pdf --out poster-flat.pdf  # 가벼운 벡터판
   ```
   `capture.cjs`는 Playwright가 필요하고(`require('playwright')`), 페이지 오류·글꼴 요청 실패가 있으면 `⚠ 페이지 문제`로 알려 준다. 넘길 때 쓴 시드와 글꼴 라이선스(OFL)를 함께 적는다.

## 크기 바꾸기

모든 치수는 mm라서 `@page`, `#poster`의 width/height, 두 SVG의 `viewBox`만 같이 바꾸면 됩니다(그다음 글 위치·그림 좌표를 새 비율에 맞게 옮김). 화면용 크기도 mm로 적으면 1:1로 나옵니다(1mm = 3.7795px).

| 용도 | width × height | 캡처 |
|---|---|---|
| A3 포스터 | 297mm × 420mm | PDF |
| A4 전단 | 210mm × 297mm | PDF |
| 인스타 피드 4:5 (1080×1350) | 285.75mm × 357.19mm | `--scale 1` PNG |
| 인스타 스토리 9:16 (1080×1920) | 285.75mm × 508mm | `--scale 1` PNG |

- 인쇄용 300dpi PNG가 필요하면 `--scale 3.125`(= 300 ÷ 96). A3면 약 3510×4960px.
- 인쇄소가 도련(재단 여백)을 요구하면 사방 3mm씩 키우고 글자는 안쪽 5mm 이상에 둔다.

## 템플릿의 손맛 도구

| 도구 | 하는 일 | 조절 |
|---|---|---|
| `rng(seed)`, `j(a)` | 시드 고정 난수, ±a mm 흔들림 | `?seed=` |
| `wobble(points, amp, close)` | 점들을 지나는 '손으로 그은' 곡선 | amp 0.3~0.8 |
| `circlePts(cx, cy, rx, ry, n, a0, a1)` | 원·호의 점 목록 → wobble에 넣기 | |
| 판 레이어 `#yellow #red #black` | 잉크별 레이어, `multiply`로 겹친 곳에 제3의 색 | 각 `transform`의 translate가 판 어긋남(0.5~1mm) |
| `#ink` / `#inkHtml` 필터 | 가장자리 번짐 + 잉크 빠짐 점 | `scale`(번짐), 행렬 마지막 값 7.3(빠짐 양: 낮출수록 많이 빠짐) |
| `#dots` 패턴 | 망점(하프톤) 그림자 | r, 간격, 각도 |
| `#grain` | 종이 결 | opacity |
| `keepOut` + `crosses()` | 비 같은 질감이 글·그림을 피해 가게 | 사각형 [x1,y1,x2,y2] mm, `PAD` |
| 바람 띠(`gust`) | 균일하지 않고 뭉치고 비는 분포 | sin 주파수 |

**세로 제목은 `.stack` 클래스로.** `writing-mode: vertical-rl`은 폰트의 세로 메트릭에 따라 글자 간격이 1.4em까지 벌어져 높이를 예측하기 어렵습니다. `.stack`(width 1em + 줄마다 한 글자)은 높이 = 글자 수 × line-height × 크기 로 정확히 계산됩니다. 어절 사이를 띄우려면 `<span>`으로 감싸 `margin-bottom`을 줍니다(`.sub` 참고).

## 하지 않는 것

- 실존 단체·브랜드·사람의 로고, 이름, 연락처를 허락 없이 넣어 진짜 공지처럼 만들기. 예시에는 일반적인 표현만 씁니다.
- 질감 때문에 날짜·장소가 안 읽히는 것. 번짐은 큰 글자에, 작은 글씨(4mm 이하)는 약하게.
- 랜덤을 화면 전체에 고르게 뿌리기 — 뭉치고 비게(바람 띠, 군집).

## 문제 해결

| 증상 | 원인 → 해결 |
|---|---|
| 글자 일부가 다른 글꼴로 나옴 | 한글 웹폰트 부분 로딩 → 템플릿 끝의 `document.fonts.load` 부분을 지우지 말 것. 새 글꼴은 `<link>`에 추가 |
| `Identifier 'top' has already been declared` | `top`, `name`, `status` 같은 전역 이름을 `const`로 쓰면 충돌 → 다른 이름으로 |
| PDF가 수십 MB | 번짐 필터와 종이 결이 300ppi 이미지로 들어감(인쇄엔 정상) → 가벼운 파일은 `?flat=1` |
| PDF에서 글자를 선택할 수 없음 | 같은 이유(필터 적용 글자는 이미지화) → 교정용은 `?flat=1` |
| 빗줄기가 글자를 지나감 | `keepOut` 사각형이 글 위치와 안 맞음 → 캡처 후 위치 다시 맞추기, `PAD` 키우기 |
| 그림이 너무 깨끗해 보임 | 판 어긋남 translate를 0.8~1.2로, `wobble` amp를 0.7로 |
| 너무 지저분함 | 필터 `scale`을 0.5로, 빠짐 값 7.3 → 8, grain opacity 0.35 |
