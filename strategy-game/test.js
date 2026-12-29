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
// 합동 공격: 여러 성에서 함께 치고, 실패하면 살아남은 병사가 각자 돌아간다
function joint() {
  const g = E.newGame('sol', 4);
  for (const id of ['b', 'c']) E.city(g, id).owner = 'sol';
  Object.assign(E.city(g, 'b'), { troops: 2000, food: 9000 });
  Object.assign(E.city(g, 'c'), { troops: 1000, food: 9000 });
  E.city(g, 'd').owner = 'neoul';
  g.officers[1].city = 'b';
  g.officers[2].city = 'c';
  g.officers.filter(o => o.city === 'd' && !o.faction).forEach(o => (o.city = 'j'));
  return g;
}
let j = joint(); // 큰여울(d)은 달내(b)와 맞닿고 갈밭(c)과는 떨어져 있다
assert(!E.attack(j, [1], 'd', 1000, [{ officer: 2, troops: 500 }]).ok, '맞닿지 않은 성은 합동 불가');
assert.strictEqual(E.city(j, 'b').troops, 2000, '거절된 명령은 아무것도 바꾸지 않는다');
j = joint();
E.city(j, 'g').owner = 'neoul'; // 한들(g)은 갈밭(c)·큰여울(d)과 맞닿음
j.officers[2].city = 'd'; E.city(j, 'd').owner = 'sol'; Object.assign(E.city(j, 'd'), { troops: 1000, food: 9000 });
E.city(j, 'c').troops = 2000; E.city(j, 'c').food = 9000; j.officers[1].city = 'c';
assert(!E.attack(j, [1], 'g', 1000, [{ officer: 2, troops: 5000 }, { officer: 2, troops: 500 }]).ok, '한 성에서 두 부대 불가');
assert(E.attack(j, [1], 'g', 1000, [{ officer: 2, troops: 500 }]).ok);
assert.strictEqual(j.battle.atk, 1500);
assert.strictEqual(E.city(j, 'd').troops, 500);
E.fight(j, 'retreat');
assert.strictEqual(E.city(j, 'c').troops, 2000);
assert.strictEqual(E.city(j, 'd').troops, 1000);
// 원군: 첫 합 전에 부르고, 2합 뒤 도착하고, 남은 병력은 월말에 돌아간다
function siege() {
  const g = E.newGame('neoul', 4);
  Object.assign(E.city(g, 'a'), { troops: 3000, food: 9000 });
  Object.assign(E.city(g, 'b'), { owner: 'neoul', troops: 3000, food: 9000, wall: 100 });
  Object.assign(E.city(g, 'd'), { owner: 'neoul', troops: 2000, food: 9000 });
  g.officers.filter(o => !o.faction).forEach(o => (o.city = 'j'));
  g.officers[3].city = 'b';
  g.officers[4].city = 'd';
  g.player = 'noeul'; // 공격 명령은 검사에서 직접 내린다
  E.city(g, 'i').owner = 'noeul';
  assert(E.attack(g, [1], 'b', 1500).ok);
  return g;
}
let g = siege();
assert.strictEqual(g.battle.aid.length, 0, '병력이 넉넉한 AI 는 원군을 부르지 않는다');
assert(E.callAid(g, 'd').ok);
assert(!E.callAid(g, 'd').ok, '같은 성은 한 번');
const sent = Math.floor(2000 * E.RULES.aid), left = 2000 - sent;
assert.strictEqual(E.city(g, 'd').troops, left);
assert(g.officers[4].away && g.officers[4].acted);
E.fight(g, 'hold', 'hold');
assert(!g.battle.aid[0].arrived);
const before = g.battle.def;
E.fight(g, 'hold', 'hold');
assert(g.battle.aid[0].arrived && g.battle.def > before + sent * 0.5, '2합 뒤 도착');
assert(!E.callAid(g, 'd').ok, '첫 합 뒤에는 부를 수 없다');
while (g.battle) E.fight(g, g.battle.challenge ? 'refuse' : 'hold', 'hold');
assert.strictEqual(E.city(g, 'd').troops, left, '월말 전에는 돌아오지 않는다');
const back = g.returning[0].troops, kept = E.city(g, 'b').troops;
assert(back > 0 && kept > 0);
E.endMonth(g);
assert.strictEqual(E.city(g, 'd').troops >= left + back - Math.ceil((left + back) / 8), true);
assert(!g.officers[4].away && g.returning.length === 0);
// 사기 붕괴: 수비군이 처음의 30% 밑으로 줄면 50명 이상 남아도 함락
function weak(def) {
  const g = E.newGame('sol', 1);
  assert(E.attack(g, [1], 'b', 2000).ok);
  g.battle.duelUsed = true;
  g.battle.challenge = false;
  g.battle.defBase = 1000;
  g.battle.def = E.city(g, 'b').troops = def;
  return g;
}
const limit = 1000 * E.RULES.collapse;
let w = weak(limit + 400);
E.fight(w, 'hold', 'hold');
assert(w.battle && w.battle.def >= limit, '기준 위에서는 계속 싸운다');
w = weak(limit + 20);
const r2 = E.fight(w, 'hold', 'hold');
assert(r2.over && r2.won && r2.msg.includes('사기'), '기준 밑이면 붕괴');
assert.strictEqual(E.city(w, 'b').owner, 'sol');
assert.strictEqual(E.collapseAt({ defBase: 1000, aid: [{ troops: 500, arrived: true }, { troops: 900, arrived: false }] }), 1500 * E.RULES.collapse);
// 자동 진행: 사람이 지휘하는 전투를 끝까지 마친다
for (let seed = 0; seed < 50; seed++) {
  const g = E.newGame('sol', seed);
  assert(E.attack(g, [1], 'b', 2000).ok);
  const battle = g.battle;
  for (let i = 0; i < 20 && g.battle === battle; i++) assert(E.play(g, E.autoAction(g)).ok, `seed ${seed}`);
  assert.strictEqual(g.battle, null);
}

// 버릇: 지휘관은 즐겨 쓰는 전술을 더 자주 고른다
{
  let hit = 0;
  for (let seed = 0; seed < 600; seed++) {
    const g = E.newGame('sol', seed);
    assert(E.attack(g, [1], 'b', 2000).ok); // 우강철은 돌격파
    if (g.battle.plan.atk === E.STYLES[1]) hit++;
  }
  assert(hit > 600 * 0.65, `버릇대로 ${hit}/600`);
}

// 속임: 지력 60 이하는 속이지 않고, 높을수록 자주 속인다. 속일 때는 버릇이 이기는 전술을 낸다
{
  assert.strictEqual(E.bluffChance({ int: 60 }), 0);
  assert.strictEqual(E.bluffChance({ int: 75 }), E.RULES.bluff / 2);
  assert.strictEqual(E.bluffChance({ int: 99 }), E.RULES.bluff);
  const share = int => {
    let n = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const g = E.newGame('sol', seed);
      E.city(g, 'b').owner = 'neoul'; // 처음에는 빈 성이라 수비 장수가 없다
      Object.assign(g.officers[3], { city: 'b', faction: 'neoul', war: 99, int, style: 'charge' });
      assert(E.attack(g, [1], 'b', 2000).ok);
      if (g.battle.plan.def === E.TACTICS.charge.beats) n++;
    }
    return n / 2000;
  };
  assert(share(90) > share(60) + 0.1, `속임 비율 ${share(60)} → ${share(90)}`);
}

// 내정 위임: 위임한 성의 쉬는 장수만 일하고, 끄면 일하지 않는다
{
  const a = E.newGame('sol', 3), b = E.newGame('sol', 3);
  assert(!E.delegate(a, 'b', 'basic').ok, '남의 성은 위임할 수 없다');
  assert(E.delegate(a, 'a', 'basic').ok);
  assert(E.delegate(b, 'a', 'grow').ok && E.delegate(b, 'a', '').ok);
  assert(!E.delegate(a, 'a', '없는방침').ok);
  E.endTurn(a); E.endTurn(b);
  assert(a.log.some(x => x.includes('[위임]')), '위임한 성은 일한다');
  assert(!b.log.some(x => x.includes('[위임]')), '끈 성은 일하지 않는다');
}

// 위임 방침: 방어는 징병 뒤 남는 돈으로 성벽, 성장은 개간·상업부터
{
  const c = { gold: 500, food: 3000, troops: 2500, training: 50, wall: 40, farm: 40, trade: 40 };
  assert.strictEqual(E.POLICIES.defend.pick(c), 'recruit');
  assert.strictEqual(E.POLICIES.defend.pick({ ...c, gold: 60, training: 90 }), 'wall');
  assert.strictEqual(E.POLICIES.grow.pick(c), 'farm');
  assert.strictEqual(E.POLICIES.basic.pick(c), 'recruit');
}

// 침공 경고: 장수가 있는 이웃 적이 방어력만큼 병력을 모을 수 있을 때만
{
  const g = E.newGame('sol', 1);
  assert.strictEqual(E.threat(g, 'a'), null, '시작할 때는 이웃이 모두 빈 성');
  Object.assign(E.city(g, 'b'), { owner: 'neoul', troops: 9000 });
  assert.strictEqual(E.threat(g, 'a'), null, '장수 없는 성은 못 쳐들어온다');
  Object.assign(g.officers[3], { city: 'b', faction: 'neoul' });
  assert(E.threat(g, 'a'));
  E.city(g, 'b').troops = 1000;
  assert.strictEqual(E.threat(g, 'a'), null);
}

// 위임한 성은 경고가 뜨면 방어로, 사라지면 골라 둔 방침으로
{
  const g = E.newGame('sol', 1);
  assert.strictEqual(E.activePolicy(g, 'a'), null);
  assert(E.delegate(g, 'a', 'grow').ok);
  assert.strictEqual(E.activePolicy(g, 'a'), 'grow');
  Object.assign(E.city(g, 'b'), { owner: 'neoul', troops: 9000 });
  Object.assign(g.officers[3], { city: 'b', faction: 'neoul' });
  assert.strictEqual(E.activePolicy(g, 'a'), 'defend');
  assert.strictEqual(g.delegated.a, 'grow', '골라 둔 방침은 그대로');
  E.city(g, 'b').troops = 100;
  assert.strictEqual(E.activePolicy(g, 'a'), 'grow');
}

// 넘기기: 새 경고나 전투가 없으면 최대 개월까지, 새 경고가 생기면 그 달에 멈춘다
{
  const quiet = E.newGame('sol', 1);
  quiet.cities.forEach(c => c.owner !== 'sol' && (c.troops = 99999, c.food = 0, c.gold = 0)); // 공격 기회 없음
  quiet.officers.filter(o => o.faction !== 'sol').forEach(o => Object.assign(o, { faction: null, city: 'j' }));
  assert.strictEqual(E.skip(quiet, 6).months, 6);

  const g = E.newGame('sol', 1);
  g.officers.filter(o => o.faction && o.faction !== 'sol').forEach(o => Object.assign(o, { faction: null, city: 'j' }));
  Object.assign(E.city(g, 'b'), { owner: 'neoul', troops: 9000, food: 0, gold: 0 });
  Object.assign(g.officers[3], { city: 'b', faction: 'neoul' });
  assert(E.threat(g, 'a'), '이미 떠 있는 경고');
  const r = E.skip(g, 3);
  assert(r.months === 3 || g.battle || /새 (침공 경고|공격 기회)/.test(r.msg), r.msg);
  assert(E.skip(E.newGame('sol', 2), 0).months === 0);
}

// 공격 기회: 병력이 충분한 이웃만, 넘기기는 새로 생긴 기회에서 멈춘다
{
  const g = E.newGame('sol', 1);
  g.officers.filter(o => o.faction !== 'sol').forEach(o => Object.assign(o, { faction: null, city: 'j' }));
  g.cities.forEach(c => c.owner !== 'sol' && (c.troops = 99999));
  assert.deepStrictEqual(E.chances(g), []);
  E.city(g, 'b').troops = 100;
  assert(E.chances(g).some(x => x.from === 'a' && x.to === 'b'));
  assert.strictEqual(E.skip(g, 2).months, 2, '이미 있던 기회로는 멈추지 않는다');
  E.city(g, 'b').troops = 99999; E.city(g, 'c').troops = 99999;
  E.city(g, 'a').troops = 100; E.city(g, 'a').food = 99999;
  Object.assign(E.city(g, 'b'), { troops: 2000, wall: 0 });
  assert.deepStrictEqual(E.chances(g), []);
  E.city(g, 'a').gold = 9999;
  assert(E.delegate(g, 'a', 'basic').ok); // 징병하다 보면 기회가 생긴다
  const r = E.skip(g, 12);
  assert(/새 공격 기회/.test(r.msg) && r.months < 12, r.msg);
  const [offer] = r.offers, force = E.quickForce(g, offer.from);
  assert(offer && force.officers.length && force.officers.length <= 3 && force.troops + force.left === E.city(g, 'a').troops);
  assert(!E.quickAttack(g, offer.to, offer.from).ok, '남의 성에서는 출진 불가');
  assert(E.quickAttack(g, offer.from, offer.to).ok);
}

// 균형 검사 (약 30초). 빨리 규칙만 볼 때는 SKIP_BALANCE=1 node test.js
if (process.env.SKIP_BALANCE) console.log('--  균형 검사 건너뜀');
else {
  const r = require('./balance-check.js').check();
  console.log(r.lines.join('\n'));
  assert(r.ok, '균형 검사 실패:\n' + r.failures.join('\n'));
}
console.log('OK  전체 검사 통과');
