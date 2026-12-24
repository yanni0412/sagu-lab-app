// 자동 플레이 봇으로 난이도를 확인해요: 소환하고, 합칠 수 있으면 바로 합쳐요.
import assert from 'node:assert/strict';
import * as S from '../src/sim.js';

function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

export function play(stage, upgrades, seed, { merge = true, skills = true } = {}) {
  const g = S.newGame(stage, upgrades, rng(seed));
  let t = 0;
  while (g.state === 'play' && t < 600) {
    if (Math.round(t * 10) % 5 === 0) {
      if (merge) {
        outer: for (let a = 0; a < g.grid.length; a++)
          for (let b = a + 1; b < g.grid.length; b++)
            if (S.canMerge(g.grid[a], g.grid[b])) { S.drop(g, b, a); break outer; }
      }
      S.summon(g);
      if (skills) g.grid.forEach((_, i) => S.cast(g, i));
    }
    S.step(g, 0.1);
    g.events.length = 0;
    g.fx.length = 0;
    t += 0.1;
  }
  return { state: g.state, t, wall: g.wall };
}

const N = 40;
const rate = (stage, up, opt) => {
  let win = 0, time = 0;
  for (let s = 1; s <= N; s++) {
    const r = play(stage, { atk: up, wall: up }, s * 977, opt);
    win += r.state === 'won';
    time += r.t;
  }
  return { win: win / N, time: Math.round(time / N) };
};

const table = S.STAGES.map((st, i) => ({
  stage: `${i + 1} ${st.name}`,
  noUpgrade: rate(i, 0).win,
  upgrade3: rate(i, 3).win,
  noMerge: rate(i, 0, { merge: false }).win,
  noSkill3: rate(i, 3, { skills: false }).win,
  seconds: rate(i, 3).time,
}));
console.table(table);
assert.ok(table[0].noUpgrade >= 0.95, '1스테이지는 거의 항상 이겨야 해요');
assert.ok(table[4].upgrade3 >= 0.3, '마지막 스테이지도 강화하면 깰 수 있어야 해요');
assert.ok(table[4].noMerge <= 0.2, '합치지 않으면 마지막은 못 깨야 해요');
