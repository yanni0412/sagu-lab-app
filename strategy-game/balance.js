/* node strategy-game/balance.js — 전투 균형 실험 */
const E = require('./engine.js');
const N = 4000;
const pct = x => (x * 100).toFixed(1) + '%';

/* 같은 조건의 가상 장수끼리 한 성을 두고 싸운다. 반환: 공격 승률 */
function run({ terrain = 'plain', atk = {}, def = {}, ratio = 1.6, side = null, strategy = null }) {
  let wins = 0;
  for (let seed = 0; seed < N; seed++) {
    const g = E.newGame('sol', seed);
    const from = E.city(g, 'a'), to = E.city(g, 'b');
    Object.assign(from, { troops: Math.round(3000 * ratio), food: 99999, training: 50 });
    Object.assign(to, { troops: 3000, training: 50, wall: 30, owner: 'neoul', terrain });
    g.officers.forEach(o => (o.city = 'j', o.faction = null));
    Object.assign(g.officers[0], { city: 'a', faction: 'sol', war: 70, int: 70 }, atk);
    Object.assign(g.officers[3], { city: 'b', faction: 'neoul', war: 70, int: 70 }, def);
    g.player = side === 'def' ? 'neoul' : side === 'atk' ? 'sol' : 'noeul';
    E.attack(g, [0], 'b', from.troops);
    let last;
    while (g.battle) {
      const b = g.battle;
      if (!strategy) last = E.fight(g);
      else last = E.fight(g, b.challenge ? 'refuse' : strategy(g, b));
    }
    if (last.won) wins++;
  }
  return wins / N;
}

console.log('[지형] 병력 1.6배 공격 승률');
for (const t of Object.keys(E.TERRAINS)) console.log('  ', E.TERRAINS[t].name, pct(run({ terrain: t })));
console.log('[지력] 공격 장수 지력 (수비 70)');
for (const int of [30, 50, 70, 90]) console.log('   지력', int, pct(run({ atk: { int } })));
console.log('[무력] 공격 장수 무력 (수비 70, 일기토 포함)');
for (const war of [50, 70, 90]) console.log('   무력', war, pct(run({ atk: { war } })));
console.log('[병력비]');
for (const ratio of [1, 1.3, 1.6, 2, 2.5]) console.log('  ', ratio + '배', pct(run({ ratio })));

const keys = Object.keys(E.TACTICS);
const counter = t => keys.find(k => E.TACTICS[k].beats === t);
const strategies = {
  '돌격만': () => 'charge', '화계만': () => 'fire', '견수만': () => 'hold',
  '무작위': g => keys[(g.seed >>> 3) % 3],
  '첩보 따라 대응(실패 시 돌격)': (g, b) => (b.intel ? counter(b.plan[b.side === 'atk' ? 'def' : 'atk']) : 'charge'),
};
for (const [side, label] of [['atk', '사람이 공격 (공격 승률)'], ['def', '사람이 수비 (수비 승률)']]) {
  console.log('[전략] ' + label + ', 평야');
  for (const [name, strategy] of Object.entries(strategies))
    for (const int of [50, 90]) {
      const mine = side === 'atk' ? { atk: { int } } : { def: { int } };
      const w = run({ side, strategy, ratio: 1.6, ...mine });
      console.log('  ', name, '/ 내 지력', int, pct(side === 'atk' ? w : 1 - w));
    }
}

console.log('[세력] 세 AI 자동 대전 1500판 최종 승자');
const tally = {};
for (let seed = 0; seed < 1500; seed++) {
  const g = E.newGame('sol', seed);
  let who = 'timeout';
  while (g.turn < 240) {
    const order = Object.keys(E.FACTIONS);
    for (let i = 0; i < 3; i++) E.aiTurn(g, order[(seed + g.turn + i) % 3]); // 선공 순서를 돌려 공정하게
    const owners = new Set(g.cities.map(c => c.owner));
    if (owners.size === 1) { who = [...owners][0]; break; }
    g.winner = null; // 한 세력이 탈락해도 계속
    E.endMonth(g);
  }
  tally[who] = (tally[who] || 0) + 1;
}
console.log('  ', tally);

/* 합동 공격: 총병력은 같게 두고 방향 수만 바꾼다 */
console.log('[합동] 총병력 1.6배를 여러 방향에서 (평야, 성벽 30)');
for (const ways of [1, 2, 3]) {
  let wins = 0;
  for (let seed = 0; seed < N; seed++) {
    const g = E.newGame('sol', seed), each = Math.round(4800 / ways);
    const from = ['c', 'd', 'f'].slice(0, ways); // 한들(g)과 맞닿은 성
    for (const id of from) Object.assign(E.city(g, id), { troops: each, food: 99999, training: 50, owner: 'sol' });
    Object.assign(E.city(g, 'g'), { troops: 3000, training: 50, wall: 30, owner: 'neoul', terrain: 'plain' });
    g.officers.forEach(o => (o.city = 'j', o.faction = null));
    from.forEach((id, i) => Object.assign(g.officers[i], { city: id, faction: 'sol', war: 70, int: 70 }));
    Object.assign(g.officers[3], { city: 'g', faction: 'neoul', war: 70, int: 70 });
    g.player = 'noeul';
    E.attack(g, [0], 'g', each, from.slice(1).map((id, i) => ({ officer: i + 1, troops: each })));
    let last;
    while (g.battle) last = E.fight(g);
    if (last.won) wins++;
  }
  console.log('  ', ways + '방향', pct(wins / N));
}

/* 원군: 맞닿은 아군 성(병사 2000)이 있는 성을 칠 때 */
console.log('[원군] 공격 승률 (수비 3000, 뒤에 2000을 둔 성)');
const AID = E.RULES.aid;
for (const share of [0, AID]) {
  E.RULES.aid = share;
  const row = [1.6, 2, 2.5].map(ratio => {
    let wins = 0;
    for (let seed = 0; seed < N; seed++) {
      const g = E.newGame('sol', seed);
      const from = E.city(g, 'a'), to = E.city(g, 'b'), back = E.city(g, 'd');
      Object.assign(from, { troops: Math.round(3000 * ratio), food: 99999, training: 50 });
      Object.assign(to, { troops: 3000, training: 50, wall: 30, owner: 'neoul', terrain: 'plain' });
      Object.assign(back, { troops: 2000, training: 50, owner: 'neoul', food: 99999 });
      g.officers.forEach(o => (o.city = 'j', o.faction = null));
      Object.assign(g.officers[0], { city: 'a', faction: 'sol', war: 70, int: 70 });
      Object.assign(g.officers[3], { city: 'b', faction: 'neoul', war: 70, int: 70 });
      Object.assign(g.officers[4], { city: 'd', faction: 'neoul', war: 70, int: 70 });
      g.player = 'noeul';
      E.attack(g, [0], 'b', from.troops);
      let last;
      while (g.battle) last = E.fight(g);
      if (last.won) wins++;
    }
    return ratio + '배 ' + pct(wins / N);
  });
  console.log('  ', share ? '원군 있음' : '원군 없음', row.join('  '));
}
E.RULES.aid = AID;
