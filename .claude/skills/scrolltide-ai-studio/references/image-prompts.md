# 이미지 프롬프트 팩 만들기 (Scrolltide용)

스크롤 이야기의 장면 그림을 이미지 생성 AI(어떤 도구든)로 만들 때 쓰는 규칙입니다.
목표는 **장면이 바뀌어도 같은 세계로 보이게** 하고, **레이어로 나눠 쓸 수 있게** 받는 것입니다.

## 1. 스타일 앵커 한 줄을 먼저 정한다

모든 프롬프트 맨 앞에 똑같이 붙일 문장입니다. 매체, 빛, 색, 질감을 구체적으로 씁니다.

```
STYLE: flat gouache illustration, soft paper grain, limited palette of dusty blue, canola yellow,
camellia red and warm cream, gentle morning light, no outlines, no text, no watermark
```

- 화가, 작가, 브랜드 이름을 넣지 않습니다. 특정인의 화풍을 흉내 내면 저작권과 윤리 문제가 생기고, 결과도 불안정합니다.
- "4k, masterpiece, trending" 같은 빈 단어는 넣지 않습니다. 스타일을 정하는 것은 매체, 빛, 색입니다.

## 2. 장면마다 레이어로 나눠 요청한다

패럴랙스는 앞뒤 레이어가 따로 있어야 생깁니다. 장면 하나에 보통 3장을 받습니다.

| 레이어 | 요청 방법 | 비율 |
|---|---|---|
| 배경(하늘·먼 산) | "wide background plate, no foreground objects" | 장면 비율 그대로(세로 9:16 또는 가로 16:9) |
| 중경(들판·바다) | "isolated on transparent background" 또는 단색 배경 후 누끼 | 가로로 넓게(배경보다 10~20% 크게) |
| 전경(꽃·바위·인물) | "close-up foreground elements along the bottom edge, transparent background" | 가로로 넓게 |

- 도구가 투명 배경을 못 만들면 **단색(크로마 그린 등) 배경**으로 받아서 배경을 지웁니다.
- 레이어가 움직이므로 **가장자리까지 그림이 차 있어야** 합니다. 전경과 중경은 좌우로 넉넉하게 받습니다.
- 레이어를 나누기 어렵다면 한 장을 받아 `--zoom`과 `--dx`(천천히 확대하고 옆으로 흐르기)만 써도 충분히 영화처럼 보입니다.

## 3. 인물이나 소품이 반복되면 '설정 문장'을 고정한다

```
CHARACTER: a small girl in a plain white dress and straw hat, seen from behind, about 1/6 of frame height
```

장면마다 이 문장을 그대로 복사해 넣습니다. 옷 색, 크기, 방향이 바뀌면 다른 사람처럼 보입니다.
실존 인물의 얼굴이나 이름은 쓰지 않습니다.

## 4. 프롬프트 팩 형식 (storyboard.md에 함께 저장)

```markdown
## 장면 2 — 유채꽃 (스크롤 260vh)
비트: "3월이 되면" (0.06–0.45) / "섬은 노랗게 먼저 깨어나요" (0.5–0.94)
- s2-back.png (--depth .05): STYLE + wide background plate of pale blue sky and a soft distant shield volcano, early spring haze
- s2-mid.png (--depth .2): STYLE + rolling canola flower field band, horizon line slightly curved, transparent background
- s2-front.png (--depth .95, --zoom .14): STYLE + large canola flowers in sharp focus along the bottom edge, transparent background
```

## 5. 받은 그림을 페이지에 넣기

```html
<img class="layer" src="images/s2-back.png"  style="--depth:.05" alt="">
<img class="layer" src="images/s2-mid.png"   style="--depth:.2"  alt="">
<img class="layer" src="images/s2-front.png" style="--depth:.95; --zoom:.14" alt="">
```

- `img.layer`는 `object-fit: cover; object-position: 50% 100%`(아래 기준)입니다. 하늘에 매달린 레이어(나뭇가지 등)는 `style="object-position:50% 0; --depth:-.2"`로 둡니다.
- 사진이나 그림 위에 글을 올리면 `.beat.card` 또는 `.beat.dark`로 대비를 확보합니다.
- 이미지 용량은 장면당 1MB 이하가 좋습니다(WebP 권장). 스크롤이 버벅이면 가장 먼저 의심할 곳입니다.

## 6. 비용과 권리

- 유료 생성 도구는 장면 수 × 레이어 수만큼 요청이 들어갑니다. 생성 전에 사용자에게 몇 장을 만들지 알립니다.
- 생성한 이미지를 상업적으로 써도 되는지는 그 도구의 약관을 따릅니다. 사용자가 확인하도록 한 줄 알립니다.
