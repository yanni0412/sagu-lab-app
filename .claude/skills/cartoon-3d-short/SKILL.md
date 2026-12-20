---
name: cartoon-3d-short
description: "Claude Shorts: makes a short 3D cartoon video (9:16, roughly 8–30 seconds) entirely in code. It builds cute characters and sets from simple shapes in three.js with toon shading and outlines, animates them on a timed shot list with captions, and renders a real MP4 frame by frame with Playwright and ffmpeg. Use whenever the user wants a cartoon short, Shorts/Reels/TikTok animation, a 3D animated clip, a cute character video, '3D 카툰 쇼츠', '짧은 애니메이션 만들어줘', '캐릭터 영상', '용이 불 뿜는 영상', or an animated intro or outro, and also when they want a looping 3D character animation exported as video. Not for editing existing footage, AI photoreal video generation, or slide videos."
---

# Claude Shorts — 코드로 만드는 3D 카툰 쇼츠

## 무엇을 만드나 (10살 설명)

레고처럼 **공·원뿔·캡슐**을 조립해서 귀여운 캐릭터를 만들고, 만화처럼 보이게 **명암 3단계 + 검은 테두리**를 입힙니다. 그다음 "0~3초는 멀리서 다가가고, 6초에 불을 뿜고…" 하는 **대본표**대로 움직이게 한 뒤, **한 장씩 사진을 찍어 이어 붙여** MP4 영상으로 만듭니다.

## 산출물

- `short.html`: 브라우저에서 바로 재생되는 미리보기. Space로 멈추고, ←/→로 0.5초씩 이동하고, R로 처음부터 봅니다.
- `short.mp4`: 1080×1920, 30fps, H.264. 원하면 배경음도 넣습니다.
- 대표 장면 PNG 2~4장(포스터). 사용자에게 영상과 함께 보여 줍니다.

## 작업 순서

1. **이야기를 3막으로 짭니다.** 10~15초면 충분합니다.
   - **훅(0~2초):** 캐릭터와 제목이나 질문을 바로 보여 줍니다. 첫 1초에 무슨 영상인지 알아야 계속 봅니다.
   - **시도와 실패(중반):** 기대를 만들고 한 번 어긋나게 합니다. 웃음 포인트가 생깁니다.
   - **성공이나 반전(후반)** 다음에 **리액션 한 컷**을 넣고 끝냅니다. 처음 장면과 비슷하게 끝나면 반복 재생이 자연스럽습니다.
   - 샷 하나는 1.5~4초로 잡고, 자막은 한 줄에 12자 안팎, 최대 2줄로 씁니다.
2. `assets/short-template.html`을 복사합니다(예: `shorts/dragon/short.html`). 섹션은 1) 대본(`SHORT`, `CAPTIONS`, `SHOTS`), 2) 렌더러, 3) 배경과 소품, 4) 캐릭터, 5) 연기(`update(t)`), 6) 재생으로 나뉩니다. 대개 1·3·4·5를 고칩니다.
3. **캐릭터와 장면을 만들고 연기를 붙입니다.** 아래 "카툰 원칙"을 따릅니다.
4. **포스터 프레임으로 먼저 확인합니다.** 전체를 렌더링하기 전에 샷마다 1장씩 찍어 봅니다. 빠르고, 문제의 90%가 여기서 보입니다.
   ```bash
   node scripts/render.cjs shorts/dragon/short.html --scale 0.5 --stills 1.5,4.7,7.3,10.1 --stills-dir shorts/dragon/stills
   ```
   카메라 구도(캐릭터가 잘리지 않는지, 효과가 얼굴을 가리지 않는지), 자막 위치, 색과 명암을 확인합니다.
5. **전체 렌더링:** 먼저 절반 해상도로 확인한 뒤 최종본을 만듭니다.
   ```bash
   node scripts/render.cjs shorts/dragon/short.html --scale 0.5 --out preview.mp4    # 빠른 확인
   node scripts/render.cjs shorts/dragon/short.html --out short.mp4 [--audio bgm.mp3] # 최종 1080×1920
   ```
   GPU가 없는 환경에서 12초 영상은 절반 해상도로 30초 안팎, 원본 해상도로 그 몇 배가 걸립니다. 출력의 "페이지 문제"를 꼭 읽습니다.
6. MP4 경로, 포스터 2~4장, 길이와 해상도를 전달합니다.

## 꼭 지킬 것: 결정적(deterministic) 애니메이션

렌더러는 `window.SHORT.seek(t)`를 프레임마다 **아무 순서로나** 부를 수 있습니다. 그래서 모든 상태는 **t만으로 계산**해야 합니다.
- `Math.random()`, 누적 속도(`x += v*dt`), `performance.now()`는 `update`에서 쓰지 않습니다. 랜덤이 필요하면 `hash(i, k)`를 씁니다.
- 파티클은 `makeEmitter`처럼 "입자 i는 born 시각에 태어나 age만큼 날아갔다"로 계산합니다.
- 시간 구간 도우미로는 `ramp(t,a,b)`(0→1), `bump(t,a,b,c,d)`(올라갔다 내려옴), `backOut`(튕기며 등장)을 씁니다.

## 카툰 원칙 (보기 좋은 이유)

- **실루엣:** 검은색으로 칠해도 무엇인지 알 수 있어야 합니다. 머리를 크게(몸의 70~90%) 하고 팔다리는 짧게, 뿔·날개·꼬리처럼 튀어나온 부분으로 개성을 줍니다.
- **눈이 생명:** 큰 흰자, 작은 동공, 하이라이트 점 하나. 깜빡임(`bump`로 eyes.scale.y)만 넣어도 살아 있어 보입니다.
- **찌그러짐과 늘어남(squash & stretch):** 점프 전에는 납작하게, 공중에서는 길게, 착지하면 다시 납작하게 합니다. 부피는 유지합니다(sy가 커지면 sx는 작게).
- **예비 동작(anticipation):** 큰 동작 전에는 반대로 움츠립니다(숨 들이마시기 → 불). 관객이 "온다!" 하고 준비하게 됩니다.
- **타이밍:** 느리게-빠르게-멈춤. 등장은 `backOut`으로 튕기게 하고, 직선 등속 움직임은 피합니다.
- **툰 재질과 테두리:** `MeshToonMaterial` + 3단 `gradientMap` + `BackSide` 외곽선(`part()` 함수)을 씁니다. 캐릭터는 `receive: false`로 그림자를 받지 않게 둡니다. 그래야 줄무늬 그림자(shadow acne) 없이 깨끗합니다.
- **색:** 캐릭터 주색 1개, 보조색 1~2개, 배경은 채도를 한 단계 낮춰 캐릭터가 튀게 합니다. 불이나 마법 같은 효과는 가장 밝게 합니다.
- **카메라:** 샷마다 거리를 바꿉니다(와이드 → 미디엄 → 클로즈업). 효과가 카메라 쪽으로 오면 얼굴을 가리므로 **화면을 가로지르게** 배치합니다. 넓게 보여야 하는 샷만 `fov`를 40~46으로 키웁니다.

## 쇼츠 화면 규칙

- **9:16, 1080×1920**이 기본입니다. 다른 비율이 필요하면 `SHORT.width`, `SHORT.height`와 CSS `aspect-ratio`를 함께 바꿉니다.
- **안전 영역:** 앱 UI(설명글과 오른쪽 버튼)가 아래쪽 약 20%와 오른쪽 가장자리를 가립니다. 자막과 중요한 장면은 가운데 60~70% 안에 둡니다. 템플릿 자막은 이미 그렇게 배치되어 있습니다.
- **소리:** 템플릿은 무음입니다. 배경음은 사용자가 권리를 가진 파일만 `--audio`로 넣습니다(영상 길이에 맞춰 잘림).

## 에셋과 더 깊은 내용

- 직접 조립하는 대신 glTF 모델을 쓰려면 `three/addons/loaders/GLTFLoader.js`를 씁니다. 이 저장소에는 `assets/kenney/3d/`에 CC0 모델(cube-pets, blocky-characters, mini-characters 등)이 있습니다. HTML 폴더 밖의 파일을 불러올 때는 렌더링할 때 `--root`로 상위 폴더를 지정합니다.
- 조명, 재질, 애니메이션 믹서, 포스트프로세싱이 더 필요하면 저장소의 `threejs-*` 스킬을 참고합니다.

## 자주 생기는 문제

| 증상 | 원인과 해결 |
|---|---|
| 검은 화면 | WebGL을 만들지 못함. render.cjs는 SwiftShader 플래그를 이미 넣습니다. 그래도 안 되면 `CHROMIUM_PATH`로 다른 크롬을 지정합니다 |
| three.js 로드 실패(오프라인, 차단) | 아무 상위 폴더에서 `npm i three@0.187.0`. render.cjs가 `node_modules/three`를 찾아 CDN 요청을 대신 응답합니다 |
| 자막이 네모(□)로 나옴 | 웹폰트가 늦게 로드됨. 템플릿은 자막 글자를 `document.fonts.load`로 미리 불러옵니다. 자막을 바꿔도 이 줄은 남겨 둡니다 |
| 캐릭터에 줄무늬, 칙칙함 | 캐릭터 `receive: false`를 유지하고 `sun.shadow.normalBias`를 0.03~0.05로 |
| 효과가 얼굴을 가림 | 효과 방향과 카메라가 수직에 가깝게 샷을 다시 잡습니다 |
| 프레임마다 결과가 다름 | `update(t)`에 랜덤이나 누적 상태가 있음 → `hash`와 t 기반 계산으로 바꿉니다 |
