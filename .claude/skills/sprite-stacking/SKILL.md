---
name: sprite-stacking
description: "Sprite stacking (스프라이트 스태킹): makes pixel-art objects look 3D by stacking 2D slices — buses, cars, buildings, trees, characters — in a browser canvas scene that rotates smoothly, and exports slice strips or 8-direction sprite sheets for games. It also converts MagicaVoxel .vox models. Use whenever someone wants pixel art or dot art that looks three-dimensional or can be rotated, a pseudo-3D top-down pixel scene or diorama, '픽셀 버스를 3D처럼', '도트 그림을 입체로', '돌아가는 픽셀 아트', slice sprites, or NIUM-style visuals, even if they never say 'sprite stacking'. Not for real 3D meshes with lighting (use three.js), and not for flat 2D frame-by-frame sprite animation."
---

# Sprite Stacking — 픽셀 조각을 쌓아 3D처럼

## 원리 (10살 설명)

식빵을 얇게 썰었다가 다시 쌓는다고 생각하면 됩니다. 물체를 **가로로 얇게 썬 픽셀 그림(슬라이스)** 여러 장으로 만든 다음, 맨 아래 조각부터 **1픽셀씩 위로 올려** 겹쳐 그리면 입체처럼 보입니다. 돌릴 때는 모든 조각을 같은 각도로 돌리기만 하면 됩니다. 진짜 3D 엔진 없이 캔버스 하나로 되기 때문에 가볍고, 결과물이 레트로 픽셀 느낌을 유지합니다.

## 산출물

- **기본:** 의존성이 없는 HTML 파일 하나(캔버스). 드래그나 ←→로 회전하고, 휠로 확대하고, Space로 자동 회전합니다.
- **게임 에셋이 필요할 때:** 페이지에서 S 키를 누르면 슬라이스 스트립 PNG, D 키를 누르면 8방향 스프라이트 시트, P 키를 누르면 스크린샷이 저장됩니다.
- 사용자에게는 HTML 파일 경로와 서로 다른 각도의 스크린샷 2장을 함께 보여 줍니다. 한 각도만 보면 입체감과 오류를 판단할 수 없기 때문입니다.

## 작업 순서

1. `assets/sprite-stack-template.html`을 프로젝트에 복사합니다(예: `sprite-stack/index.html`). 엔진, 모델, 장면, 입력이 4개 섹션으로 나뉘어 있습니다. 대개 **2) MODELS**와 **3) SCENE**만 고치면 됩니다.
2. **모델을 만듭니다.** 방법은 세 가지입니다.
   - **빌더 API(권장):** `new VoxelModel(w, d, h)`를 만든 뒤 `box`, `ellipsoid`, `cylinder`, `carve`(구멍 내기), `paint`(얼룩·무늬)를 씁니다. 좌표는 x가 길이(→), y가 폭(화면 아래쪽), z가 높이입니다.
   - **아스키:** `VoxelModel.fromLayers(palette, layers)`를 씁니다. 작은 소품이나 캐릭터처럼 한 칸씩 직접 찍고 싶을 때 좋습니다.
   - **기존 에셋:** 슬라이스 스트립 PNG가 있으면 `await VoxelModel.fromStrip(url, w, h)`를 씁니다. MagicaVoxel `.vox`는 아래 변환 스크립트로 바꾼 뒤 불러옵니다.
3. `bake(model)`로 구운 결과를 `SPRITES.이름`에 넣고, **3) SCENE**에서 `add(이름, x, y, 회전)`으로 배치합니다. 움직이는 물체는 `{ update(o, t, dt) {...} }`를 붙입니다.
4. **눈으로 확인합니다.** 반드시 각도를 바꿔 두 번 이상 찍어 봅니다.
   ```bash
   node scripts/capture.cjs "sprite-stack/index.html?still=1&angle=-30" --out shot-a.png --width 1100 --height 700
   node scripts/capture.cjs "sprite-stack/index.html?still=1&angle=60&pixel=5" --out shot-b.png --width 1100 --height 700
   ```
   스크린샷을 열어 아래 "자주 생기는 문제"에 해당하는 게 없는지 봅니다. 종료 코드 2나 "페이지 문제" 출력이 있으면 그것부터 고칩니다.
5. 결과(HTML 경로와 스크린샷)를 전달합니다. 게임용이면 스트립이나 8방향 시트를 어떻게 쓰는지도 한 줄 덧붙입니다.

쿼리 파라미터: `still=1`은 정지 상태로 HUD를 숨겨 캡처용으로 쓰고, `angle=도`는 카메라 각도, `pixel=n`은 픽셀 크기를 정합니다.

## 모델링 요령

픽셀 아트는 "작게, 실루엣 먼저"가 핵심입니다. 슬라이스가 커질수록 느려지고 픽셀 맛이 사라집니다.

- **크기 감:** 승용차 12~14칸, 버스 22~26칸, 나무 높이 12~16칸, 2층 가게 18~20칸. 이 비율이 깨지면 장면이 장난감처럼 어색해 보입니다.
- **윗면이 주인공:** 내려다보는 시점이라 지붕과 윗면은 회전하는 내내 보이고, 옆면은 일부만 보입니다. 지붕에 에어컨, 줄무늬, 번호 같은 디테일을 넣으면 효과가 큽니다.
- **색은 원색으로:** 엔진이 옆면을 `SIDE_SHADE`만큼, 아래 슬라이스를 `HEIGHT_SHADE`만큼 자동으로 어둡게 합니다. 직접 음영을 칠하면 이중으로 어두워집니다. 모델 하나에 3~5색, 장면 전체에 10~14색 정도가 보기 좋습니다.
- **창문과 문:** 몸체를 만든 뒤 바깥 면 한 겹을 유리색으로 칠합니다. 1칸 들여 넣고 싶으면 `carve` 후 안쪽을 칠합니다.
- **자연물:** `ellipsoid` 2~3개를 겹치고 `paint` + `rng(seed)`로 밝고 어두운 점을 흩뿌립니다. 시드를 바꿔 같은 나무가 반복되지 않게 합니다.
- **가는 물체(가로등, 표지판):** 1×1칸 기둥은 회전할 때 깜빡일 수 있습니다. 거슬리면 2×2로 만듭니다.
- **앞 방향:** 0 rad일 때 +x(오른쪽)를 봅니다. 차량은 x축 방향으로 길게 만들고 앞부분을 큰 x 쪽에 둡니다.

## 튜닝 (CONFIG)

| 값 | 효과 | 권장 |
|---|---|---|
| `TILT` | 바닥 세로 압축. 작을수록 비스듬히 내려다봄 | 0.7~0.85 |
| `LAYER` | 슬라이스 간격. 1보다 크면 조각 사이에 틈이 생김 | 1 (키를 키우려면 `PIXEL`을 올림) |
| `PIXEL` | 화면 픽셀 크기 (확대) | 3~5 |
| `SIDE_SHADE`, `HEIGHT_SHADE` | 옆면과 아래쪽 어둡기 | 0.7~0.8, 0.15~0.25 |
| `SHADOW` | 바닥 그림자 진하기 | 0.15~0.3 |

## MagicaVoxel `.vox` 가져오기

```bash
python3 scripts/vox_to_strip.py model.vox model_strip.png [--model 0] [--flip-y] [--scale 1]
```

스크립트가 실행 결과로 `fromStrip(...)` 한 줄을 출력하니 3) SCENE의 `buildScene`(async 함수)에 붙여 넣으면 됩니다. 앞뒤가 뒤집혀 보이면 `--flip-y`를 붙입니다. 이 스크립트는 표준 라이브러리만 씁니다.

## 게임 엔진에서 쓰기

- **슬라이스 스트립:** 한 장 크기가 w×d인 슬라이스를 아래(z=0)부터 가로로 이어 붙인 PNG입니다. 엔진에서는 매 프레임 `for i in 0..n: draw(slice[i], x, y - i*layer, rotation)`처럼 모든 슬라이스를 같은 회전각으로 그리면 됩니다. 정렬 기준은 화면 y입니다.
- **8방향 시트:** 회전 기능이 없는 엔진이나 성능이 중요한 경우에 씁니다. 같은 모델을 8각도로 미리 그려 둔 것입니다. 16방향이 필요하면 `SPRITESTACK.exportDirections(name, 16)`을 씁니다.

## 자주 생기는 문제

- **조각 사이에 줄무늬 틈이 보임:** `LAYER`를 1 이하로 낮춥니다.
- **물체 앞뒤 겹침 순서가 이상함:** 큰 건물을 여러 오브젝트로 쪼갭니다. 정렬은 오브젝트 중심의 화면 y로 하기 때문에 아주 긴 물체는 틀리기 쉽습니다.
- **흐릿함:** 템플릿은 `imageSmoothingEnabled = false`와 CSS `pixelated`를 이미 씁니다. 다른 곳에 옮겨 쓸 때 이 두 개를 빠뜨리지 않았는지 확인합니다.
- **느림:** 슬라이스 수(높이)가 가장 큰 비용입니다. 높이를 줄이고, 화면 밖 컬링(템플릿에 들어 있음)을 유지합니다. 바닥처럼 납작한 큰 판은 `flat: true` 한 장으로 둡니다.
- **회전하면 얇은 선이 지글거림:** 픽셀 아트를 회전하면 생기는 자연스러운 현상입니다. 선을 2칸 두께로 만들거나 `PIXEL`을 키웁니다.
