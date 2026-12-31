# 체스 아카데미

전술·전략을 배우고, AI 또는 블루투스로 1:1 대전하는 안드로이드 체스 게임입니다.
화면은 HTML/SVG/Canvas(`app/src/main/assets`), 블루투스는 네이티브 Java(`app/src/main/java`)입니다.

## APK 받기
GitHub 저장소 → **Actions** → **Build Chess APK** → 최신 실행 → `chess-academy-debug-apk` 다운로드 → 압축을 풀고 휴대폰에 설치.
(디버그 서명이라 새 빌드를 설치할 때 기존 앱을 먼저 삭제해야 할 수 있습니다.)

## 고전 전략 (배우기)
| 분야 | 수 | 내용 |
|---|---|---|
| 전술 | 19 | 포크·핀·스큐어·열어치기·디플렉션·디코이·풍차·그릭 기프트·각종 메이트 |
| 오프닝 | 15 | 이탈리안, 루이 로페즈, 퀸스 갬빗, 시실리안, 킹스 인디언 등 |
| 전략 | 13 | 슈타이니츠·타라시·님초비치의 포지션 원칙 |
| 엔드게임 | 9 | 기본 메이트, 오포지션, 루세나, 필리도르, 레티의 기동 |
| 명국 | 5 | 한 수씩 재생, 수 맞히기, 원하는 장면에서 AI와 실전 |

“모든 전략”의 범위는 위 목록입니다. 삼각기동(triangulation), 현대 오프닝 이론 등은 빠져 있습니다.
문제는 `app/src/main/assets/lessons.js` 에 한 줄씩 추가할 수 있고, 테스트가 수순의 합법성을 검사합니다.

## 3D 판, 해설, 반격
- 말과 판은 three.js로 코드에서 만든 3D 모형입니다. 좌우로 끌면 판이 돌고, 위쪽 `3D` 버튼으로 2D로 바꿉니다.
- 명국 5판은 한 수마다 해설이 있습니다 (`notes.js`).
- 배우기·수 맞히기에서 틀리면 AI가 반격을 보여 주고 `↩ 다시 두기`로 되돌립니다. 얕은 수읽기라 긴 엔드게임 평가는 정확하지 않을 수 있습니다.

## 재미 효과
말마다 움직임·잡기 동작·효과음·말풍선이 다릅니다 (나이트는 히힝 하고 뛰어올라 밟고, 룩은 부릉대며 돌진해 날려 버립니다).
체크면 왕이 떨고, 체크메이트면 쓰러집니다. 판 아래 `🎭 재미`로 끄고, 위쪽 `♪`로 소리만 끕니다. 소리는 `fun.js`에서 코드로 합성합니다.

## 설치 없이 크롬에서 열기
`python3 chess/bundle.py` 를 실행하면 `chess-academy.html` 파일 하나가 만들어집니다. 내려받아 크롬으로 열면 됩니다
(인터넷·로그인 불필요, 블루투스 대전 제외).

## 블루투스 대전
1. 두 휴대폰에 같은 APK를 설치합니다. (Android 7 이상)
2. 한 명: **방 만들기** → “검색 허용” 승인
3. 다른 한 명: **상대 찾기** → 목록에서 상대 휴대폰 이름 선택
4. 페어링 확인창이 뜨면 양쪽에서 승인

Android 11 이하에서는 검색에 위치 권한과 위치(GPS) 켜기가 필요합니다.

## 개발
- 테스트: `node chess/test/test.js`
- 화면만 보기: `app/src/main/assets/index.html` 을 브라우저로 열기 (블루투스 제외)
- 로컬 빌드: `android/gradlew -p chess assembleDebug`

## 출처
three.js r149 (MIT, `app/src/main/assets/three.LICENSE.txt`).

체스 말 그림: Colin M.L. Burnett (Cburnett), BSD 라이선스 선택 (python-chess를 통해 복사).
BSD 3-Clause — Copyright (c) Colin M.L. Burnett. Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the above copyright notice, this list of conditions and the following
disclaimer are retained; neither the name of the author nor contributors may be used to endorse derived products
without permission. THIS SOFTWARE IS PROVIDED "AS IS" WITHOUT ANY EXPRESS OR IMPLIED WARRANTIES, AND THE AUTHOR
IS NOT LIABLE FOR ANY DAMAGES ARISING FROM ITS USE.
