// node chess/test/test.js
const assert = require('assert');
const E = require('../app/src/main/assets/engine.js');
const LESSONS = require('../app/src/main/assets/lessons.js');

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

for (const l of LESSONS) {
  let s = E.parse(l.fen);
  assert(!E.inCheck(s, E.other(s.turn)), l.title + ': side not to move is in check');
  l.line.forEach((u, i) => {
    const m = E.fromUci(s, u);
    assert(m, `${l.title}: illegal move ${u}`);
    s = E.apply(s, m);
  });
  if (l.mate) assert.strictEqual(E.status(s).reason, '체크메이트', l.title);
  (l.accept || []).forEach(u => assert(E.fromUci(E.parse(l.fen), u), l.title + ' accept ' + u));
  // Tactics: the engine agrees the first move is (one of) the best.
  if (l.cat === '전술') {
    const res = E.analyse(E.parse(l.fen), 4, 0);
    const mine = res.find(r => E.uci(r.move) === l.line[0]);
    assert(mine.score >= res[0].score - 30, `${l.title}: engine prefers ${E.uci(res[0].move)} (${res[0].score} vs ${mine.score})`);
    console.log('  ok', l.title, mine.score);
  }
}
assert.strictEqual(E.status(E.parse('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason, '스테일메이트');
assert.strictEqual(E.status(E.parse('7k/8/6K1/8/8/8/8/6B1 b - - 0 1')).reason, '기물 부족');
console.log('all tests passed');
let t = Date.now();
E.analyse(E.parse('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 6 5'), 3, 0);
console.log('depth 3 ms', Date.now() - t);
