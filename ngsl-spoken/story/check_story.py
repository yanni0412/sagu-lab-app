"""story.txt가 NGSL-Spoken 721개 단어(변화형 포함)만으로 쓰였는지 검사한다.

    python3 ngsl-spoken/story/check_story.py

- 한 줄 = 한 문장이다. 줄 수와, 문장부호(. ! ?)로 끝나는 덩어리 수를 둘 다 센다.
- 이름(Ben, Mia, Max, Sam, Anna, Lee)은 단어 수 검사에서 뺀다.
- 목록 밖 단어가 있으면 줄 번호와 함께 보여 주고 종료 코드 1로 끝난다.
"""
import collections
import csv
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
NAMES = {"ben", "mia", "max", "sam", "anna", "lee"}


def normalize(t):
    t = t.replace("’", "'")
    t = re.sub(r"\bwon't\b", "will not", t, flags=re.I)
    t = re.sub(r"\bcan't\b", "can not", t, flags=re.I)
    t = re.sub(r"\blet's\b", "let us", t, flags=re.I)
    t = re.sub(r"n't\b", " not", t, flags=re.I)
    t = re.sub(r"'(m|re|ve|ll|d|s)\b", "", t, flags=re.I)
    return t


def load_lemmas():
    """단어(변화형 포함) -> 표제어"""
    rows = list(csv.DictReader(open(HERE.parent / "ngsl-spoken-721.csv", encoding="utf-8-sig")))
    m = {}
    for r in rows:                       # 표제어가 먼저, 변화형은 비어 있는 자리에만
        m[r["word"].lower()] = r["word"]
    for r in rows:
        for f in r["forms"].split():
            m.setdefault(f.lower(), r["word"])
    return m, [r["word"] for r in rows]


def read_story():
    items = []   # (줄번호, 영어, 한국어, 장제목 여부)
    for n, line in enumerate((HERE / "story.txt").read_text(encoding="utf-8").splitlines(), 1):
        s = line.strip()
        if not s or (s.startswith("#") and not s.startswith("# ") ) or s.startswith("# 형식") or s.startswith("# 사용"):
            continue
        head = s.startswith("# ")
        if head:
            s = s[2:]
        en, _, ko = s.partition(" | ")
        items.append((n, en.strip(), ko.strip(), head))
    return items


def main():
    lem, heads = load_lemmas()
    items = read_story()
    sents = [i for i in items if not i[3]]
    used = collections.Counter()
    bad = collections.defaultdict(list)
    total = 0
    for n, en, ko, head in items:
        for tok in re.findall(r"[A-Za-z]+", normalize(en)):
            w = tok.lower()
            if w in NAMES:
                continue
            if w in lem:
                used[lem[w]] += 1
                if not head:
                    total += 1
            else:
                bad[w].append((n, en))
    units = sum(len(re.findall(r"[.!?]+(?=[\"'\s]|$)", en)) for _, en, _, h in items if not h)
    print(f"문장(줄) {len(sents)}개 · 문장부호 기준 {units}개 · 단어 {total}개(이름·제목 제외)")
    print(f"721개 중 {len(used)}개 사용 · 안 쓴 단어 {721 - len(used)}개")
    if bad:
        print(f"\n목록 밖 단어 {len(bad)}개:")
        for w, where in sorted(bad.items()):
            print(f"  {w}: " + " / ".join(f"{n}행 {en}" for n, en in where[:3]))
        sys.exit(1)
    print("목록 밖 단어 없음 ✔")


if __name__ == "__main__":
    main()
