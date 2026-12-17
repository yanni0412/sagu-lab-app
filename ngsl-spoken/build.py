"""NGSL-Spoken 1.2 (721개) 조사용 통합 표 만들기.

공식 원본(source/)과 한국어 뜻(ko_meanings.tsv)을 합쳐서
ngsl-spoken-721.csv(엑셀용 표), ngsl-data.js(index.html 보기 페이지용),
ngsl-spoken-report.html(데이터를 안에 넣은 한 파일짜리 보고서)을 만든다.

    python3 ngsl-spoken/build.py
"""
import csv
import io
import json
import collections
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "source"

# 내 판단으로 붙인 분류 (공식 자료에 없는 정보)
TRANSCRIPT_TAGS = {"pause", "unclear", "laughter", "breath", "cough"}   # 녹취 표시가 거의 확실
TRANSCRIPT_MAYBE = {"laugh", "noise"}                                   # 녹취 표시가 섞였을 수 있음
DISCOURSE = {  # 회화에서 말을 잇거나 맞장구칠 때 쓰는 말
    "well", "so", "like", "right", "yeah", "yes", "no", "okay", "alright",
    "actually", "basically", "anyway", "really", "just", "sort", "kind",
    "mean", "know", "guess", "suppose", "whatever", "obviously", "absolutely",
    "definitely", "totally", "exactly", "certainly", "sure", "pretty", "though",
    "sorry", "please", "thank", "bet", "cool", "dear", "stuff", "cause", "till",
}
BRITISH = {"pound", "bloody", "lovely", "round", "ring", "holiday", "council", "shall"}


def read(name, enc="utf-8-sig"):
    return (SRC / name).read_text(encoding=enc)


def fix_true(w):
    # Excel이 true를 불리언 TRUE로 바꿔 버린 흔적을 되돌린다
    return "true" if w == "TRUE" else w


def main():
    stats = list(csv.DictReader(io.StringIO(read("NGSL-Spoken_12_stats.csv"))))
    defs = {fix_true(r["Word"]): r["Definition"].replace("\xa0", " ").strip()
            for r in csv.DictReader(io.StringIO(read("NGSL-Spoken_12_with_en_definitions.csv", "latin-1")))}
    teach = {}
    for r in csv.reader(io.StringIO(read("NGSL-Spoken_12_lemmatized_for_teaching.csv"))):
        if r:
            head = fix_true(r[0])
            head = "I" if head == "i" else head
            teach[head] = [x for x in r[1:] if x]
    main_rank = {r["Lemma"].lower(): int(r["SFI Rank"])
                 for r in csv.DictReader(io.StringIO(read("NGSL_12_stats.csv")))}
    sup_rows = [r[0] for r in csv.reader(io.StringIO(read("SUP_lemmatized.csv"))) if r]
    sup = {w.lower() for w in sup_rows}
    # SUP에는 요일·달 이름(대문자 시작)도 있으므로 숫자는 소문자 항목만 (May를 may로 착각하지 않게)
    sup_num = {w for w in sup_rows if w[:1].islower()}
    ko = list(csv.DictReader(io.StringIO((HERE / "ko_meanings.tsv").read_text(encoding="utf-8")), delimiter="\t"))

    rows = []
    for r in stats:
        w = fix_true(r["Lemma"])
        rank_ok = r["Rank"].isdigit()
        rows.append({
            "rank": int(r["Rank"]) if rank_ok else 337,   # 337위만 비어 있어서 true 자리로 본다
            "rank_note": "" if rank_ok else "원본 #N/A, 빈 순위 337로 추정",
            "word": w,
            "sfi": r["SFI"] if rank_ok else "",
            "u": r["U"] if rank_ok else "",
        })
    rows.sort(key=lambda x: x["rank"])

    # 검증: 순위 1~721이 빠짐없이 한 번씩, 한국어 뜻 표와 단어·순위가 정확히 일치
    assert [x["rank"] for x in rows] == list(range(1, 722)), "순위가 1~721이 아님"
    assert len(ko) == 721, f"한국어 뜻이 {len(ko)}개"
    for x, k in zip(rows, ko):
        assert int(k["rank"]) == x["rank"] and k["word"] == x["word"], (x, k)
    assert set(defs) == {x["word"] for x in rows}, set(defs) ^ {x["word"] for x in rows}
    assert set(teach) == {x["word"] for x in rows}, set(teach) ^ {x["word"] for x in rows}

    for x, k in zip(rows, ko):
        w = x["word"]
        lw = w.lower()
        x["ko"] = k["ko"]
        x["pos"] = k["ko"].split(" ", 1)[0]
        x["forms"] = " ".join(teach[w])
        x["en_def"] = defs[w]
        x["ngsl_rank"] = main_rank.get(lw, "")
        x["source_list"] = "NGSL" if lw in main_rank else ("SUP" if lw in sup else "")
        tags = []
        if lw in TRANSCRIPT_TAGS:
            tags.append("녹취표시")
        if lw in TRANSCRIPT_MAYBE:
            tags.append("녹취표시?")
        if lw in sup_num or lw == "one":
            tags.append("숫자")
        if lw in DISCOURSE:
            tags.append("회화표현")
        if lw in BRITISH:
            tags.append("영국식")
        x["tags"] = " ".join(tags)

    cols = ["rank", "word", "pos", "ko", "en_def", "forms", "tags",
            "ngsl_rank", "source_list", "sfi", "u", "rank_note"]
    with open(HERE / "ngsl-spoken-721.csv", "w", encoding="utf-8-sig", newline="") as f:
        wr = csv.DictWriter(f, fieldnames=cols)
        wr.writeheader()
        wr.writerows(rows)
    # 보기 페이지(index.html)용: [순위, 단어, 뜻, 태그, 본NGSL순위, 영어풀이, 변화형]
    slim = [[x["rank"], x["word"], x["ko"], x["tags"], x["ngsl_rank"], x["en_def"], x["forms"]]
            for x in rows]
    (HERE / "ngsl-data.js").write_text(
        "/* NGSL-Spoken 1.2 (Browne & Culligan, CC BY-SA 4.0) + 한국어 뜻. build.py가 만든 파일 */\n"
        "window.NGSL=[\n" + ",\n".join(json.dumps(s, ensure_ascii=False) for s in slim) + "\n];\n",
        encoding="utf-8")

    # 한 파일로 열 수 있는 보고서: index.html의 데이터 스크립트를 안에 직접 넣는다
    page = (HERE / "index.html").read_text(encoding="utf-8")
    data = (HERE / "ngsl-data.js").read_text(encoding="utf-8")
    tag = '<script src="ngsl-data.js"></script>'
    assert page.count(tag) == 1 and "</script" not in data
    (HERE / "ngsl-spoken-report.html").write_text(
        page.replace(tag, "<script>\n" + data + "</script>"), encoding="utf-8")

    # 요약 통계 (보고서용)
    pos = collections.Counter(x["pos"] for x in rows)
    tag = collections.Counter(t for x in rows for t in x["tags"].split())
    bands = collections.Counter()
    for x in rows:
        n = x["ngsl_rank"]
        bands["SUP(숫자)" if n == "" else "1-500" if n <= 500 else "501-1000" if n <= 1000
              else "1001-1500" if n <= 1500 else "1501-2000" if n <= 2000 else "2001+"] += 1
    print("품사(첫 품사 기준):", dict(pos.most_common()))
    print("분류 태그:", dict(tag))
    print("본 NGSL 순위 구간:", dict(bands))
    jump = sorted((x for x in rows if x["ngsl_rank"]), key=lambda x: x["rank"] - x["ngsl_rank"])
    print("구어에서 순위가 크게 오르는 단어:",
          [(x["word"], x["rank"], x["ngsl_rank"]) for x in jump[:25]])
    print("구어에서 순위가 크게 내려가는 단어:",
          [(x["word"], x["rank"], x["ngsl_rank"]) for x in jump[-15:]])


if __name__ == "__main__":
    main()
