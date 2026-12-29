/* 자동 대전 도구: balance.js(실험)와 balance-check.js(검사)가 함께 쓴다 */
const E = require('./engine.js');

/* 같은 조건의 가상 장수끼리 한 성을 두고 N판 싸운다. 반환: 공격 승률(0~1) */
function attackWinRate({ terrain = 'plain', atk = {}, def = {}, ratio = 1.6, side = null, strategy = null, N = 4000 }) {
  let wins = 0;
  for (let seed = 0; seed < N; seed++) {
    const g = E.newGame('sol', seed);
    const from = E.city(g, 'a'), to = E.city(g, 'b');
    Object.assign(from, { troops: Math.round(3000 * ratio), food: 99999, training: 50 });
    Object.assign(to, { troops: 3000, training: 50, wall: 30, owner: 'neoul', terrain });
    g.officers.forEach(o => (o.city = 'j', o.faction = null));
    // 병력비 실험은 같은 장수끼리: 버릇(style)도 없앤다
    Object.assign(g.officers[0], { city: 'a', faction: 'sol', war: 70, int: 70, style: null }, atk);
    Object.assign(g.officers[3], { city: 'b', faction: 'neoul', war: 70, int: 70, style: null }, def);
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

/* 세 AI 가 천하를 다툰다. 난수 from 부터 n판의 최종 승자 수 */
function factionWins(from = 0, n = 1500) {
  const tally = { sol: 0, neoul: 0, noeul: 0, timeout: 0 };
  const order = Object.keys(E.FACTIONS);
  for (let seed = from; seed < from + n; seed++) {
    const g = E.newGame('sol', seed);
    let who = 'timeout';
    while (g.turn < 240) {
      for (let i = 0; i < 3; i++) E.aiTurn(g, order[(seed + g.turn + i) % 3]); // 선공 순서를 돌려 공정하게
      const owners = new Set(g.cities.map(c => c.owner));
      if (owners.size === 1) { who = [...owners][0]; break; }
      g.winner = null; // 한 세력이 탈락해도 계속
      E.endMonth(g);
    }
    tally[who]++;
  }
  return tally;
}

module.exports = { E, attackWinRate, factionWins };
