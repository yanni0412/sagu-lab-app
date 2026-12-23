#!/usr/bin/env node
/* 단어 데이터 검사기 — 새 DAY를 추가한 뒤 꼭 실행하세요.
 *
 *   node vocab/tools/check.js          (저장소 어디서든)
 *   node check.js [데이터 폴더]         (기본값: ../data)
 *
 * 오류가 하나라도 있으면 종료 코드 1을 돌려줍니다.
 * 확인하는 것:
 *   - 필드(no·w·m·ex·ko·pt, plus의 w·m·ex·ko·pt)가 모두 채워졌는지, alt가 문자열 배열인지
 *   - 번호가 0001부터 빠짐없이 이어지는지, DAY 번호·페이지 표기가 이어지는지
 *   - 예문에 그 단어(변한 꼴 포함)가 들어 있는지, 한 번만 나오는지(여러 번이면 경고)
 *   - pt 태그가 허용된 일곱 가지 유형으로 시작하는지
 *   - 같은 예문이 두 번 쓰이지 않았는지, 구동사·패턴이 한 DAY 안에서 겹치지 않는지
 *   - 유형 분포(DAY별·전체), 구동사가 DAY를 넘어 겹치는 경우(경고)
 */
const fs = require("fs"), path = require("path"), vm = require("vm");

const dir = path.resolve(process.argv[2] || path.join(__dirname, "..", "data"));

/* index.html의 wordRe와 같은 규칙으로 변한 꼴을 만든다 */
function forms(w) {
  const s = new Set([w, w + "s", w + "es", w + "d", w + "ed", w + "ing", w + "ly"]);
  if (/e$/.test(w)) s.add(w.slice(0, -1) + "ing");
  if (/y$/.test(w)) { const b = w.slice(0, -1); s.add(b + "ied"); s.add(b + "ies"); }
  if (/[^aeiou][aeiou][bdgklmnprt]$/.test(w)) { const c = w.slice(-1); s.add(w + c + "ed"); s.add(w + c + "ing"); }
  return [...s].sort((a, b) => b.length - a.length);
}
const wordRe = w => new RegExp("\\b(" + forms(w.toLowerCase()).join("|") + ")\\b", "gi");

const TAG = /^(1형식 SV|2형식 SVC|3형식 SVO|4형식 SVOO|5형식 SVOC|구동사 · .+|패턴 · .+)$/;

const days = [];
const sandbox = { VOCAB: { day(n, page, items) { days.push({ n, page, items }); } } };
vm.createContext(sandbox);
const files = fs.readdirSync(dir).filter(f => /^day\d+\.js$/.test(f)).sort();
if (!files.length) { console.log("데이터 파일이 없어요:", dir); process.exit(1); }
for (const f of files) vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), sandbox, { filename: f });
days.sort((a, b) => a.n - b.n);

let errors = 0, warns = 0;
const err = (...a) => { errors++; console.log("오류 ", ...a); };
const warn = (...a) => { warns++; console.log("경고 ", ...a); };

const seen = new Map();            // 예문 → 카드 id
const phrasal = new Map();         // 구동사 → 처음 쓴 카드 id
const total = {}, perDay = {};
let expect = 1, cards = 0;

days.forEach((d, k) => {
  if (d.n !== k + 1) err(`DAY 번호가 이어지지 않아요: ${k + 1}번째 자리에 DAY ${d.n}`);
  if (!/^p\.\d+–\d+$/.test(d.page || "")) warn(`DAY ${d.n} 페이지 표기가 'p.4–5' 꼴이 아니에요:`, d.page);
  const patternsHere = new Map();
  perDay[d.n] = {};
  for (const it of d.items) {
    const no = +it.no;
    if (!/^\d{4}$/.test(it.no) || no !== expect) err(`번호가 이어지지 않아요: ${expect}가 와야 하는데 ${it.no} (DAY ${d.n})`);
    expect = no + 1;
    for (const [id, c] of [[it.no, it], [it.no + "+", it.plus]]) {
      cards++;
      if (!c) { err(id, "plus(파생어)가 없어요"); continue; }
      for (const k2 of ["w", "m", "ex", "ko", "pt"]) if (!c[k2] || typeof c[k2] !== "string") err(id, `'${k2}'가 비어 있어요`);
      if (c.alt !== undefined && !(Array.isArray(c.alt) && c.alt.every(x => typeof x === "string"))) err(id, "'alt'는 문자열 배열이어야 해요");
      if (!c.w || !c.ex) continue;
      const m = c.ex.match(wordRe(c.w)) || [];
      if (!m.length) err(id, `예문에 '${c.w}'(변한 꼴 포함)가 없어요 →`, c.ex);
      else if (m.length > 1) warn(id, `예문에 '${c.w}'가 ${m.length}번 나와요 →`, c.ex);
      if (seen.has(c.ex)) err(id, "예문이 중복이에요 (", seen.get(c.ex), ")");
      seen.set(c.ex, id);
      if (c.ko && !/[가-힣]/.test(c.ko)) err(id, "해석에 한글이 없어요");
      if (c.pt) {
        if (!TAG.test(c.pt)) err(id, "pt 태그가 허용된 유형이 아니에요:", c.pt);
        const t = c.pt.slice(0, 3);
        total[t] = (total[t] || 0) + 1;
        perDay[d.n][t] = (perDay[d.n][t] || 0) + 1;
        if (/^(구동사|패턴) · /.test(c.pt)) {
          if (patternsHere.has(c.pt)) err(id, `같은 DAY 안에서 '${c.pt}'가 겹쳐요 (`, patternsHere.get(c.pt), ")");
          patternsHere.set(c.pt, id);
          if (c.pt.startsWith("구동사")) {
            if (phrasal.has(c.pt)) warn(id, `구동사 '${c.pt}'가 앞에서도 쓰였어요 (`, phrasal.get(c.pt), ")");
            else phrasal.set(c.pt, id);
          }
        }
      }
    }
  }
});

const line = o => Object.entries(o).sort().map(([k, v]) => `${k.trim()} ${v}`).join(" · ");
console.log(`\nDAY ${days.length}개 · 카드 ${cards}장 · 구동사 ${phrasal.size}종`);
console.log("전체 유형:", line(total));
for (const n in perDay) console.log(`  DAY ${String(n).padStart(2, "0")}:`, line(perDay[n]));
console.log(`\n오류 ${errors} · 경고 ${warns}`);
process.exit(errors ? 1 : 0);
