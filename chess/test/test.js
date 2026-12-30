// node chess/test/test.js
const assert = require('assert');
const E = require('../app/src/main/assets/engine.js');
const { LESSONS, GAMES, START } = require('../app/src/main/assets/lessons.js');

function perft(s, d) {
  if (!d) return 1;
  return E.legalMoves(s).reduce((n, m) => n + perft(E.apply(s, m), d - 1), 0);
}
// Published node counts (chessprogramming.org "Perft Results").
[[E.START, 4, 197281],
 ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -', 3, 97862],
 ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -', 4, 43238],
 ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467],
 ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379]
].forEach(([fen, d, want]) => assert.strictEqual(perft(E.parse(fen), d), want, 'perft ' + fen));

const errors = [];
function check(ok, msg) { if (!ok) errors.push(msg); }

// Plays a line, checking legality and that written check/mate marks are true.
function replay(title, fen, line) {
  let s = E.parse(fen);
  for (const word of line.split(' ')) {
    const m = E.fromSan(s, word);
    if (!m) { errors.push(`${title}: illegal move ${word}`); return null; }
    const real = E.san(s, m);
    check(!/[+#]$/.test(word) || real.slice(-1) === word.slice(-1), `${title}: ${word} is really ${real}`);
    s = E.apply(s, m);
  }
  return s;
}

assert.strictEqual(new Set(LESSONS.map(l => l.title)).size, LESSONS.length, 'duplicate titles');
for (const l of LESSONS) {
  const start = E.parse(l.fen);
  check(!E.inCheck(start, E.other(start.turn)), l.title + ': side not to move is in check');
  const end = replay(l.title, l.fen, l.line);
  if (l.mate && end) check(E.status(end).reason === '체크메이트', l.title + ': not mate');
  (l.accept || []).forEach(w => check(E.fromSan(start, w), l.title + ': illegal alternative ' + w));
  // The engine checks that tactics are the best move and that strategy moves lose nothing.
  if ((l.cat === '전술' || l.cat === '전략') && end && !l.book) {
    const depth = l.depth || 4, res = E.analyse(start, depth, 0);
    let s = start, first = l.line.split(' ')[0];
    const you = l.you || start.turn;
    if (s.turn !== you) continue;
    const mine = E.uci(E.fromSan(s, first));
    // analyse() prunes later moves, so score ours on its own.
    const score = -E.analyse(E.apply(s, E.fromSan(s, first)), depth - 1, 0)[0]?.score;
    const allow = l.cat === '전술' ? 60 : 90;
    if (Number.isFinite(score)) // A sacrifice only has to come out clearly ahead: the engine may still like a quiet move more.
    check((l.sacrifice && score >= 100) || score >= res[0].score - allow || E.uci(res[0].move) === mine,
      `${l.title}: engine prefers ${E.san(s, res[0].move)} (${res[0].score}) over ${first} (${score})`);
  }
}
for (const g of GAMES) {
  const end = replay(g.title, START, g.line);
  if (end && g.line.endsWith('#')) check(E.status(end).reason === '체크메이트', g.title + ': not mate');
}
const NOTES = require('../app/src/main/assets/notes.js');
for (const g of GAMES) {
  const n = (NOTES[g.title] || []).length, plies = g.line.split(' ').length;
  check(n === plies, `${g.title}: ${n} notes for ${plies} moves`);
}
assert.strictEqual(E.status(E.parse('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason, '스테일메이트');
assert.strictEqual(E.status(E.parse('7k/8/6K1/8/8/8/8/6B1 b - - 0 1')).reason, '기물 부족');
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
const count = {};
LESSONS.forEach(l => { count[l.cat] = (count[l.cat] || 0) + 1; });
console.log('all tests passed', count, 'games', GAMES.length);
