/* node strategy-game/test.js */
const assert = require('assert');
const E = require('./engine.js');

let s = E.newGame('sol', 1);
assert.strictEqual(s.officers.filter(o => o.faction === 'sol').length, 3);
const gold = E.city(s, 'a').gold;
assert(E.command(s, 0, 'farm').ok);
assert.strictEqual(E.city(s, 'a').gold, gold - 50);
assert(!E.command(s, 0, 'farm').ok, '한 달에 한 번만');
assert(!E.attack(s, [1], 'e', 1000).ok, '먼 성은 공격 불가');
assert(!E.move(s, 1, 'b', 100).ok, '남의 성으로 이동 불가');
assert(E.attack(s, [1], 'b', 2000).ok);
assert(!E.endTurn(s).ok, '전투 중에는 달을 못 넘김');
assert(!E.command(s, 2, 'train').ok, '전투 중 내정 불가');
while (s.battle) E.fight(s, s.battle.challenge ? 'refuse' : 'charge', 'fire');
assert.strictEqual(E.city(s, 'b').owner, 'sol');

// 후퇴하면 병사가 돌아온다
s = E.newGame('sol', 2);
E.attack(s, [1], 'c', 1000);
E.fight(s, 'retreat');
assert.strictEqual(E.city(s, 'a').troops, 2500);

// 저장/불러오기 후에도 같은 결과
const a = E.newGame('noeul', 7), b = JSON.parse(JSON.stringify(a));
for (let i = 0; i < 24; i++) for (const g of [a, b]) { E.endTurn(g); while (g.battle) E.play(g); }
assert.deepStrictEqual(a, b);

// 무작위 검사: 모든 세력을 AI 로 돌려도 값이 깨지지 않는다
const tally = {};
let turns = 0;
for (let seed = 0; seed < 300; seed++) {
  const g = E.newGame('sol', seed);
  while (!g.winner && g.turn < 240) {
    E.aiTurn(g, 'sol');
    if (!g.winner) E.endTurn(g);
    while (g.battle) E.play(g);
    for (const c of g.cities) for (const k of ['gold', 'food', 'troops', 'training', 'wall'])
      assert(Number.isFinite(c[k]) && c[k] >= 0, `seed ${seed}: ${c.id}.${k}=${c[k]}`);
  }
  tally[g.winner || 'timeout'] = (tally[g.winner || 'timeout'] || 0) + 1;
  turns += g.turn;
}
console.log('OK  AI 자동대전 300판:', tally, '평균', (turns / 300).toFixed(1), '개월');

// 방치하면(아무 명령 없이 달만 넘기면) 이길 수 없어야 한다
for (let seed = 0; seed < 50; seed++) {
  const g = E.newGame('sol', seed);
  while (!g.winner && g.turn < 120) { E.endTurn(g); while (g.battle) E.play(g); }
  assert.notStrictEqual(g.winner, 'win');
}

// 방어전: 달이 멈췄다가 전투 후 이어진다
function defense(seed) {
  const g = E.newGame('sol', seed);
  E.city(g, 'e').troops = 8000; E.city(g, 'e').food = 20000; E.city(g, 'e').owner = 'neoul';
  E.city(g, 'f').owner = 'neoul'; E.city(g, 'd').owner = 'sol'; E.city(g, 'd').troops = 1500;
  g.officers[1].city = 'd';
  E.endTurn(g);
  return g;
}
let d = defense(3);
assert(d.battle && d.battle.side === 'def' && d.turn === 0, '방어전에서 멈춰야 함');
assert(!E.endTurn(d).ok);
const saved = JSON.parse(JSON.stringify(d));
for (const g of [d, saved]) { let n = 0; while (g.battle) { assert(n++ < 50); E.play(g, g.battle.challenge ? 'accept' : 'hold'); } }
assert.deepStrictEqual(d, saved, '저장 후에도 같은 결과');
assert.strictEqual(d.turn, 1, '전투 후 다음 달로');
d = defense(3);
assert(!E.play(d, 'retreat').ok, '물러날 성이 없으면 후퇴 불가');
E.city(d, 'b').owner = 'sol';
assert(E.play(d, 'retreat').ok && E.city(d, 'd').owner === 'neoul', '수비 후퇴');

// 일기토는 전투당 한 번, 진 쪽은 부상
d = defense(5);
if (d.battle.challenge) E.play(d, 'accept'); else E.play(d, 'duel');
assert(d.battle === null || d.battle.duelUsed);
if (d.battle) assert(!E.play(d, 'duel').ok);
console.log('OK  전체 검사 통과');
