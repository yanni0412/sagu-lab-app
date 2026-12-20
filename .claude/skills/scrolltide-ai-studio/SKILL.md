---
name: scrolltide-ai-studio
description: "Scrolltide AI Studio: builds scroll-driven cinematic story pages (scrollytelling), where each scene rolls in like a tide as you scroll, with layered parallax art, text that fades in on cue, and wave-shaped scene transitions. It also writes a consistent image-prompt pack so AI-generated (or the user's own) pictures can replace the built-in vector art, and records the page as a 9:16 scroll video for Shorts or Reels. Use whenever the user wants a scrolling story, a parallax landing page, an interactive essay, a travel or brand story page, '스크롤하면 장면이 바뀌는 페이지', '스크롤 스토리텔링', '패럴랙스', '시처럼 넘어가는 웹페이지', or a scroll-through video of such a page. Not for ordinary multi-section business landing pages without a story, or slide decks."
---

# Scrolltide AI Studio — 스크롤로 밀려오는 이야기

## 무엇을 만드나 (10살 설명)

그림책을 넘기는 대신 **스크롤을 내리면** 장면이 바뀌는 웹페이지입니다. 한 장면 안에서는 먼 산은 천천히, 가까운 꽃은 빠르게 움직여 깊이감이 생기고(패럴랙스), 정해진 순간에 문장이 하나씩 떠오릅니다. 다음 장면은 **파도처럼** 아래에서 밀려 들어옵니다. 그래서 이름이 Scrolltide입니다.

## 산출물

- `index.html`: 휴대폰과 PC에서 모두 동작합니다. 의존성은 웹폰트뿐입니다.
- `storyboard.md`: 장면별 문장, 레이어, 이미지 프롬프트를 정리합니다(그림을 AI로 만들 계획이면).
- 장면 스크린샷 여러 장. 원하면 9:16 스크롤 영상 MP4도 만듭니다.

## 작업 순서

1. **이야기를 장면 3~6개로 나눕니다.** 장면마다 다음을 정합니다.
   - **한 가지 이미지:** 새벽 바다, 유채꽃밭처럼 한 장면에 한 장소, 한 분위기만 담습니다.
   - **문장 1~3개(비트):** 짧게 씁니다. 줄바꿈 위치까지 정하고, 한 화면에 한 문장만 보이게 합니다.
   - **색 두 개(`--top`, `--bot`):** 장면이 바뀔 때 색이 확 달라져야 "넘어갔다"가 느껴집니다.
   - **길이(`--len`, vh):** 문장 수 × 80~100vh가 기준입니다. 너무 짧으면 읽기 전에 지나갑니다.
2. `assets/scrolltide-template.html`을 복사하고 장면 `<section class="scene">`을 고칩니다. 엔진 CSS와 JS(1) 엔진)는 그대로 두고, 장면 HTML과 2) 그림 생성 부분만 바꿉니다.
3. **그림 레이어를 채웁니다.** 방법은 두 가지입니다.
   - **벡터(기본):** 템플릿처럼 SVG 도형과 시드 고정 난수(`rng`, `field`, `stars`)로 그립니다. 이미지 없이 바로 완성됩니다. 꽃이나 별은 균일하게 뿌리지 말고 무리 지어(`field`의 군집 분포) 배치해야 자연스럽습니다.
   - **이미지:** `references/image-prompts.md`를 읽고 프롬프트 팩을 `storyboard.md`에 씁니다. 사용자가 이미지를 만들어 오거나, 연결된 이미지 생성 도구가 있으면 (비용을 먼저 알리고) 생성한 뒤 `<img class="layer" ...>`로 바꿉니다. 이미지가 오기 전까지는 벡터 그림을 자리 표시자로 둡니다.
4. **확인합니다.** 휴대폰 비율과 PC 비율을 둘 다 봅니다.
   ```bash
   # 휴대폰(9:16) — 여러 지점을 한 번에
   node scripts/render.cjs index.html --mode scroll --scale 0.5 --stills 0,0.15,0.3,0.45,0.6,0.75,0.9,1 --stills-dir stills
   # PC
   node scripts/capture.cjs index.html --scroll 0.4 --width 1280 --height 760 --out desktop.png
   ```
   아래 체크리스트로 점검합니다.
5. (선택) **스크롤 영상:**
   ```bash
   node scripts/render.cjs index.html --mode scroll --seconds 24 --out scrolltide.mp4 [--audio bgm.mp3]
   ```
   기본 출력은 1080×1920이고 CSS 폭 405px 휴대폰 화면으로 녹화합니다. 길이는 문장 수 × 2.5~3초면 읽을 시간이 됩니다.
6. HTML 경로, 스크린샷, (있으면) 영상, `storyboard.md`를 전달합니다.

## 엔진 사용법 (CSS 변수만 알면 됨)

| 변수·속성 | 어디에 | 의미 |
|---|---|---|
| `--len` | `.scene` | 장면 스크롤 길이(vh). 100vh는 장면이 화면에 붙어 있지 않은 구간입니다 |
| `--top`, `--bot` | `.scene` | 장면 배경 그라데이션. `--top`은 장면 경계 물결 색도 됩니다 |
| `--p` | 자동 | 장면 진행도 0→1. 어떤 CSS에서든 `calc(var(--p) * ...)`로 씁니다(해 뜨기, 떨어지는 꽃) |
| `--gp` | 자동 | 문서 전체 진행도(진행 막대, 물결 흐름) |
| `--depth` | `.layer` | 0보다 크면 아래에서 올라와 자리 잡고, 0보다 작으면 위에서 내려옵니다. 클수록 많이 움직입니다(가까움) |
| `--dx`, `--zoom` | `.layer` | 가로 흐름, 다가가는 확대 |
| `data-at="a-b"` | `.beat` | 진행도 a~b 동안 보임. a=0이면 처음부터 보이고, b=1이면 끝까지 남습니다 |
| `.beat` 클래스 | | `hero`(큰 제목), `low`(아래), `mid`(가운데), `dark`(밝은 배경용 어두운 글), `card`(복잡한 그림 위 반투명 카드) |

레이어는 장면 진행이 끝나면(p=1) **원래 자리**에 오도록 설계되어 있어 장면 끝에 빈틈이 생기지 않습니다. 새 효과를 만들 때도 "p=1일 때 정지 상태"를 기준으로 하면 안전합니다.

## 연출 원칙

- **한 화면에 한 생각:** 비트끼리 구간이 겹치지 않게 합니다(`0.06-0.45`, `0.5-0.94`처럼 틈을 둠).
- **글은 빈 곳에:** 그림이 복잡한 곳 위에 글이 오면 `card`나 `dark`를 쓰거나 위치(`mid`, `low`)를 옮깁니다. 캡처에서 3초 안에 읽히는지 확인합니다.
- **움직임의 위계:** 먼 것은 `--depth` 0.05~0.1, 중간은 0.2~0.45, 가까운 것은 0.6~1.0으로 둡니다. 모두 같이 움직이면 깊이감이 사라집니다.
- **장면마다 하나의 '움직이는 주인공':** 떠오르는 해, 떨어지는 꽃, 차오르는 밀물. 이것이 스크롤하는 손에 보상을 줍니다.
- **접근성:** `prefers-reduced-motion`이면 레이어 이동을 끕니다(템플릿에 포함). 글은 모두 실제 텍스트로 둡니다(그림 속 글자 금지).
- **성능:** `transform`과 `opacity`만 애니메이션합니다. 이미지는 장면당 1MB 이하(WebP)로 하고, 레이어는 장면당 5개 안팎으로 둡니다.

## 체크리스트 (캡처를 보고)

- [ ] 첫 화면에 제목과 "스크롤하라"는 신호가 보인다
- [ ] 휴대폰(9:16)과 PC(16:9) 모두에서 주요 그림이 잘리지 않는다(`preserveAspectRatio="xMidYMax slice"` 기준 하단 정렬)
- [ ] 장면 경계에서 물결이 보이고, 그 아래 빈 띠(배경 노출)가 없다
- [ ] 모든 비트가 읽힐 만큼 오래, 대비가 충분하게 보인다
- [ ] 마지막 비트(`b=1`)가 끝까지 남아 이야기가 닫힌다
- [ ] 페이지 오류 출력이 없다
