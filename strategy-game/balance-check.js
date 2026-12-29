/* node strategy-game/balance-check.js — 균형이 기준을 벗어나면 실패(종료 코드 1) */
const { E, attackWinRate, factionWins } = require('./sim.js');

// 세력: 1500판씩 8구간 평균이 500 ± 20
const BLOCKS = 8, BLOCK = 1500, TARGET = 500, WINS_TOL = 20;
// 병력비: 아래 기준 승률(%)에서 3%p 미만. 규칙을 일부러 바꿨다면 새 값으로 고친다
const RATIO_BASE = { 1: 1.8, 1.3: 20.5, 1.6: 52.4, 2: 85.0, 2.5: 98.4 }, RATIO_TOL = 3;

function check() {
  const lines = [], failures = [];
  const report = (ok, text) => { lines.push(`${ok ? 'OK  ' : '실패'} ${text}`); if (!ok) failures.push(text); };

  const blocks = Array.from({ length: BLOCKS }, (_, i) => factionWins(i * BLOCK, BLOCK));
  for (const f of Object.keys(E.FACTIONS)) {
    const mean = blocks.reduce((a, t) => a + t[f], 0) / BLOCKS;
    report(Math.abs(mean - TARGET) <= WINS_TOL,
      `${E.FACTIONS[f].name} 평균 우승 ${mean.toFixed(1)} (기준 ${TARGET}±${WINS_TOL}, 구간 ${Math.min(...blocks.map(t => t[f]))}~${Math.max(...blocks.map(t => t[f]))})`);
  }
  for (const ratio of Object.keys(RATIO_BASE).map(Number).sort((a, b) => a - b)) {
    const got = attackWinRate({ ratio }) * 100, base = RATIO_BASE[ratio];
    report(Math.abs(got - base) < RATIO_TOL, `병력 ${ratio}배 공격 승률 ${got.toFixed(1)}% (기준 ${base}±${RATIO_TOL}%p)`);
  }
  return { ok: !failures.length, lines, failures };
}

module.exports = { check };
if (require.main === module) {
  const r = check();
  console.log(r.lines.join('\n'));
  console.log(r.ok ? '균형 검사 통과' : `균형 검사 실패: ${r.failures.length}건`);
  process.exitCode = r.ok ? 0 : 1;
}
