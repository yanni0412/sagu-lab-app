# NGSL-Spoken 721개 단어 조사

**결론: NGSL-Spoken 1.2는 대본 없는 영어 회화의 최대 90%를 덮는 단어(표제어) 721개 목록입니다.
그중 89%(643개)는 일반 영어 상위 1,000위 단어이고, 나머지는 말할 때 유난히 많이 쓰는 단어입니다.
다만 원본에는 녹음 기록 표시(pause·unclear 등)가 단어로 섞여 있는 등 고칠 점이 6가지 있습니다.**

사구 궤적 실험실 앱(`www/`)과는 따로 떨어진 폴더라서 Android 앱 빌드에는 들어가지 않습니다.

## 폴더 안 파일

| 파일 | 내용 |
|---|---|
| `ngsl-spoken-report.html` | **HTML 보고서 (한 파일)**. 쉬운 설명, 기본 정보, 조사 결과, 데이터 문제, 721개 전체 단어장(검색·분류·발음 듣기)이 모두 들어 있어 이 파일 하나만 열면 됨 |
| `index.html` | 위 보고서의 원본. 데이터는 `ngsl-data.js`를 따로 불러옴 (두 파일이 같은 자리에 있어야 함) |
| `ngsl-spoken-721.csv` | 721개 통합 표 (엑셀에서 바로 열림, UTF-8) |
| `ko_meanings.tsv` | 이 조사에서 붙인 한국어 뜻 (순위·단어·뜻) |
| `build.py` | 원본 + 한국어 뜻을 합쳐 CSV와 `ngsl-data.js`를 만들고, 순위·단어가 서로 맞는지 검사 |
| `source/` | 공식 사이트에서 받은 원본 파일 그대로 (NGSL-Spoken 1.2 파일 5개, 비교용 NGSL 1.2 통계, 보충 목록 SUP) |

다시 만들기: `python3 ngsl-spoken/build.py` (CSV, `ngsl-data.js`, `ngsl-spoken-report.html`을 새로 만듦)

### `ngsl-spoken-721.csv` 열

| 열 | 뜻 |
|---|---|
| `rank` | 회화 순위 (1~721) |
| `word` | 단어(표제어) |
| `pos` | 첫 번째 품사 (`n.` `v.` `a.` `ad.` `prep.` `pron.` `num.` `det.` `conj.` `aux.` `int.` `art.`) |
| `ko` | 한국어 뜻 (영단어 깜빡이 `m` 필드와 같은 모양: `v. 뜻; 뜻 n. 뜻`) |
| `en_def` | 공식 쉬운 영어 풀이 |
| `forms` | 공식 변화형 (teaching 판) |
| `tags` | 조사자가 붙인 분류: `회화표현` `숫자` `영국식` `녹취표시` `녹취표시?` |
| `ngsl_rank` | 일반 영어 목록 NGSL 1.2(2,809개)에서의 순위. 숫자는 빈칸 |
| `source_list` | `NGSL` 또는 `SUP`(보충 목록) |
| `sfi`, `u` | 공식 통계 파일의 빈도 값 (아래 주의점 5번 참고) |
| `rank_note` | 순위를 추정한 경우 설명 (true 한 개) |

## 쉽게 말하면 (초등학생 버전)

영어로 수다를 떨 때 나오는 말을 100개 모아 보면, 그중 90개 정도는 이 721개 단어 안에 들어 있다는 뜻입니다.
`be`(이다), `the`, `you`, `know`(있잖아), `yeah`(응)처럼 아주 쉬운 단어가 대부분이에요.
그래서 이 721개를 귀와 입에 익히면 "무슨 말인지 하나도 모르겠다"는 순간이 크게 줄어듭니다.
단, 나머지 10%에 중요한 내용어(이름, 주제 단어)가 많아서 721개만으로 모든 대화를 알아듣지는 못합니다.

## 목록 기본 정보

| 항목 | 내용 |
|---|---|
| 이름 | NGSL-Spoken (NGSL-S) 1.2 |
| 만든 사람 | Charles Browne, Brent Culligan |
| 단어 수 | 721개 (표제어 기준: `be` 하나에 am·is·are·was·were 등이 모두 포함) |
| 덮는 비율 | 대본 없는 구어 영어의 최대 90% ("up to 90%") |
| 말뭉치 | Cambridge English Corpus의 구어 부분 (NGSL 말뭉치의 구어 하위 영역 3개) |
| 판 역사 | 1.0(2013, 822개, 89%) → 1.1(2016, 718개, 90%) → 1.2(2017년 10월, 721개) |
| 라이선스 | CC BY-SA 4.0 |
| 인용 | Browne, C., & Culligan, B. (2013). *The New General Service List - Spoken.* Retrieved from http://www.newgeneralservicelist.com |

## 조사 결과

### 1. 721개의 구성

일반 영어 목록(NGSL 1.2)에서의 순위로 나누면:

| NGSL 순위 | 단어 수 |
|---|---|
| 1–500위 | 473 |
| 501–1000위 | 170 |
| 1001–1500위 | 39 |
| 1501–2000위 | 10 |
| 2001위 이후 | 5 |
| 숫자 (보충 목록 SUP) | 24 |

첫 품사 기준: 명사 262, 동사 169, 형용사 79, 부사 75, 전치사 36, 대명사 29, 수사 25, 한정사 19, 접속사 11, 조동사 10, 감탄사 4, 관사 2.

조사자가 붙인 분류:

- **회화표현 39개**: well, like, right, yeah, okay, alright, actually, basically, anyway, I mean(mean), you know(know), sort of(sort), kind of(kind), guess, whatever, absolutely, definitely, totally, exactly, stuff 등. 상위 100위 안에만 14개가 있습니다.
- **숫자 25개**: one(NGSL 본 목록) + two~million 24개(보충 목록 SUP).
- **영국식 8개**: pound, bloody, lovely, round, ring(전화하다), holiday(휴가), council, shall. 말뭉치가 영국 쪽 녹음을 많이 포함한 흔적입니다.
- **녹취표시 5개 + 의심 2개**: 아래 주의점 1번.

### 2. 말할 때 순위가 크게 오르는 단어 / 내려가는 단어

| 오르는 단어 | 회화 ← 일반 | 내려가는 단어 | 회화 ← 일반 |
|---|---|---|---|
| alright | 294 ← 2801 | include | 477 ← 163 |
| bloody | 451 ← 2265 | study | 526 ← 187 |
| awful | 703 ← 2206 | offer | 564 ← 237 |
| dad | 381 ← 1632 | result | 546 ← 233 |
| bet | 717 ← 1958 | increase | 519 ← 230 |
| bother | 615 ← 1844 | product | 681 ← 304 |
| lovely | 497 ← 1600 | create | 721 ← 386 |
| basically | 357 ← 1435 | receive | 708 ← 396 |
| definitely | 550 ← 1557 | require | 709 ← 402 |
| yeah | 68 ← 976 | value | 669 ← 342 |
| okay | 111 ← 925 | several | 680 ← 348 |

맞장구·감정·가족 단어는 올라가고, 글(보고서·기사)에서 많이 쓰는 딱딱한 단어는 내려갑니다.

### 3. 『Word Master 하이퍼 2000』과 비교

저장소의 영단어 깜빡이(`claude/epic-hamilton-gfyr7s` 브랜치 `vocab/`, DAY 01~07의 표제어와 파생어 280개)와 겹치는 단어는
**5개(1.8%)**뿐입니다: stuff(160위), present(491위), further(552위), rate(571위), specific(655위).
Word Master는 독해·시험용 어려운 단어, NGSL-Spoken은 말하기 기초 단어라서 서로 채워 주는 관계입니다.

## 원본 데이터 주의점 (공식 파일 5개를 서로 맞춰 보고 찾음)

1. **녹음 기록 표시가 단어로 섞였다.** 녹음을 글로 옮길 때 넣는 `[pause]` `[unclear]` `[laughter]` `[breath]` `[cough]`가
   각각 24·26·131·307·438위에 있습니다. 일반 순위(649·887·2011·1611·2774위)와 비교하면 너무 높습니다.
   `laugh`(80위)와 `noise`(646위)도 섞였을 수 있습니다. 단어 자체는 실제 영어지만 이 순위를 믿기는 어렵습니다.
2. **true가 엑셀에서 TRUE로 바뀌었다.** `NGSL-Spoken_12_stats.csv`에서 `TRUE,#N/A,#N/A,#N/A`로 남아 있습니다.
   1~721위 중 337위만 비어 있어서 true를 337위로 넣었습니다(추정, `rank_note`에 표시).
3. **머리말 설명이 목록과 다르다.** 단어 목록 파일 머리말에는 'mum', 'bye', 'ave', 'calculator'가 들어 있다고 쓰여 있지만 721개에 없습니다.
4. **a의 영어 풀이가 틀렸다.** `a` → "something that is being considered".
5. **빈도 값(SFI·U)이 순위와 맞지 않는다.** 이웃한 순위 719쌍 중 355쌍이 거꾸로입니다(예: 24위 pause의 U=1278, 25위 I의 U=5528).
   순위는 회화 말뭉치 기준이고 빈도 값은 다른 기준으로 보입니다. **빈도 값으로 덮는 비율을 계산하면 안 됩니다.**
6. **'90%'는 최대치다.** 공식 표현이 "up to 90%"이고 녹음 표시까지 단어로 셌으므로, 실제 체감은 더 낮을 수 있습니다.

그 밖에: 변화형(teaching 판)에 `m` `s` `re` `aren` `wasn` 같은 축약 조각이 들어 있습니다(I'm, it's 등에서 나온 것). 대소문자도 파일마다 달라서(`I`/`i`) 합칠 때 맞춰야 합니다.

## 한국어 뜻에 대해

- 한국어 뜻·품사·분류 태그는 이 조사에서 직접 붙였습니다. 회화에서 자주 쓰는 뜻을 앞에 두고, 구어 표현(you know, I mean, kind of 등)은 괄호로 넣었습니다.
- 사람이 한 번 더 검토하면 좋습니다. 특히 뜻이 많은 기본 동사(get, take, make, put)는 대표 뜻만 넣었습니다.

## NGSL-Spoken 721개로 쓴 짧은 이야기

`story/` 폴더에 721개 단어(변화형 포함)와 이름 여섯 개(Ben, Mia, Max, Sam, Anna, Lee)만으로 쓴 이야기 *The Day Ben Was Late*가 있습니다.
9장, **253문장**(문장부호로 세면 268개), 단어 1,401개이고, 721개 중 251개를 썼습니다.

| 파일 | 내용 |
|---|---|
| `story/ben-was-late.html` | **읽기용 HTML (한 파일)**. 영어 단어를 누르면 뜻, 문단마다 한국어 번역과 듣기, 어려운 단어(300위 밖) 표시, 안 나온 단어 목록 |
| `story/story.txt` | 원고. 한 줄이 한 문장이고 `영어 | 한국어` 모양, 빈 줄이 문단 나눔 |
| `story/check_story.py` | 원고의 모든 단어가 721개 목록 안에 있는지 검사 (목록 밖 단어가 있으면 줄 번호와 함께 알려 주고 실패) |
| `story/build_story.py`, `story/story_template.html` | 검사한 뒤 `ben-was-late.html`을 만드는 스크립트와 틀 |

고칠 때: `story.txt`를 고치고 `python3 ngsl-spoken/story/build_story.py`를 실행하면 됩니다(목록 밖 단어가 있으면 만들지 않음).

검사하면서 알게 된 점: 공식 변화형 목록에 `found`(find의 과거형)가 빠져 있어서 `picked up`으로 바꿨습니다. 목록에 없는 흔한 말도 많아서(hello, breakfast, wake, smile, pen 등) 이야기를 이런 말 없이 풀어야 했습니다.

## 출처와 라이선스

- 원본: Browne, C., & Culligan, B. *The New General Service List - Spoken* 1.2, https://www.newgeneralservicelist.com/ngsl-spoken (2026-12-16 내려받음)
- 비교용: *New General Service List* 1.2 통계, 보충 목록(SUP) — 같은 사이트
- 원본은 **CC BY-SA 4.0**입니다. 이 폴더의 한국어 뜻·분류·통합 표도 같은 라이선스(CC BY-SA 4.0)를 따르며, 다시 쓸 때는 원저자 표기를 남겨야 합니다.
