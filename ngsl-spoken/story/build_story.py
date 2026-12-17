"""story.txt를 읽기용 HTML 한 파일로 만든다. (단어 데이터는 안에 넣는다)

    python3 ngsl-spoken/story/build_story.py

만들기 전에 check_story.py와 같은 검사를 하고, 목록 밖 단어가 있으면 멈춘다.
"""
import importlib.util
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("check_story", HERE / "check_story.py")
cs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cs)

# ── 읽고 검사 ──
lem, _ = cs.load_lemmas()
items = cs.read_story()
# 문단 나눔(빈 줄)을 살리려고 원본 줄을 직접 훑는다
chapters, cur = [], None
for raw in (HERE / "story.txt").read_text(encoding="utf-8").splitlines():
    s = raw.strip()
    if s.startswith("# 형식") or s.startswith("# 사용"):
        continue
    if s.startswith("# "):
        en, _, ko = s[2:].partition(" | ")
        cur = {"en": en.strip(), "ko": ko.strip(), "paras": [[]]}
        chapters.append(cur)
    elif not s:
        if cur and cur["paras"][-1]:
            cur["paras"].append([])
    else:
        en, _, ko = s.partition(" | ")
        cur["paras"][-1].append([en.strip(), ko.strip()])
for c in chapters:
    c["paras"] = [p for p in c["paras"] if p]

sentences = sum(len(p) for c in chapters for p in c["paras"])
bad, words = set(), 0
import re
for c in chapters:
    for p in c["paras"]:
        for en, _ in p:
            for tok in re.findall(r"[A-Za-z]+", cs.normalize(en)):
                w = tok.lower()
                if w in cs.NAMES:
                    continue
                if w in lem:
                    words += 1
                else:
                    bad.add(w)
if bad:
    sys.exit(f"목록 밖 단어가 있어 만들지 않습니다: {sorted(bad)}")

# ── 시계 그림(9시) ──
def clock():
    cx = cy = 100
    t = []
    for i in range(12):
        a = math.radians(i * 30)
        r1, r2 = (70, 80) if i % 3 == 0 else (75, 80)
        t.append(f'<line x1="{cx + r1 * math.sin(a):.1f}" y1="{cy - r1 * math.cos(a):.1f}" '
                 f'x2="{cx + r2 * math.sin(a):.1f}" y2="{cy - r2 * math.cos(a):.1f}" '
                 f'stroke="#101418" stroke-width="{5 if i % 3 == 0 else 3}" stroke-linecap="round"/>')
    return ('<svg viewBox="0 0 200 200" role="img" aria-label="아홉 시를 가리키는 시계">'
            '<circle cx="50" cy="34" r="17" fill="#101418"/><circle cx="150" cy="34" r="17" fill="#101418"/>'
            '<circle cx="100" cy="100" r="88" fill="#fff" stroke="#101418" stroke-width="9"/>'
            + "".join(t) +
            '<line x1="100" y1="100" x2="54" y2="100" stroke="#101418" stroke-width="9" stroke-linecap="round"/>'
            '<line x1="100" y1="100" x2="100" y2="40" stroke="#101418" stroke-width="6" stroke-linecap="round"/>'
            '<circle cx="100" cy="100" r="8" fill="#ffb800" stroke="#101418" stroke-width="4"/></svg>')

safe = lambda s: s.replace("</", "<\\/")
html = (HERE / "story_template.html").read_text(encoding="utf-8")
data_js = (HERE.parent / "ngsl-data.js").read_text(encoding="utf-8")
assert "</script" not in data_js
for k, v in {
    "__STORY__": safe(json.dumps(chapters, ensure_ascii=False)),
    "__DATA__": data_js,
    "__CLOCK__": clock(),
    "__N_SENT__": str(sentences),
    "__N_WORDS__": f"{words:,}",
    "__N_CH__": str(len(chapters)),
}.items():
    assert k in html, k
    html = html.replace(k, v)
out = HERE / "ben-was-late.html"
out.write_text(html, encoding="utf-8")
print(f"만듦: {out.name} · {len(chapters)}장 · {sentences}문장 · {words}단어 · {out.stat().st_size // 1024}KB")
