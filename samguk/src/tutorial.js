// 첫 판 안내: 관우 필살기 → 병사 2명 소환 → 합치기. 안내하는 동안에는 전투가 멈춰요.
import * as S from './sim.js';

export const HERO_CELL = 7;
export const LEFT = 11;
export const RIGHT = 13;

export function begin(g) {
  g.grid[HERO_CELL] = { cls: 'sword', tier: 4, wait: 0, charge: 1 };
  g.breakIn = 0.2;
  // step: wait(적이 다가오는 중) → skill → summon → merge
  return { step: 'wait', summoned: 0 };
}

export const frozen = (t) => !!t && t.step !== 'wait';

export function update(t, g) {
  if (t.step === 'wait' && g.enemies.some((e) => e.y > 190)) t.step = 'skill';
}

/** 안내용 소환은 운에 맡기지 않고 검병을 정해진 자리에 놓아요. */
export function summon(t, g) {
  if (t.step !== 'summon') return;
  const cell = t.summoned === 0 ? LEFT : RIGHT;
  g.gold -= S.summonCost(g);
  g.summons += 1;
  g.grid[cell] = { cls: 'sword', tier: 1, wait: 0.3, charge: 0 };
  g.fx.push({ type: 'summon', cell });
  g.events.push('summon');
  if (++t.summoned === 2) t.step = 'merge';
}

const MESSAGES = {
  wait: ['적이 몰려와요!', '장수 관우가 도우러 왔어요'],
  skill: ['빛나는 관우를 톡!', '필살기를 써 보세요'],
  summon: ['아래 「소환」을 두 번 눌러요'],
  merge: ['같은 병사를 끌어서', '겹치면 더 강해져요'],
};

export function draw(c, t, time) {
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#1a110ae6';
  c.fillRect(30, 300, S.W - 60, 76);
  c.font = '800 18px system-ui, sans-serif';
  c.fillStyle = '#ffe08a';
  const lines = MESSAGES[t.step];
  lines.forEach((line, i) => c.fillText(line, S.W / 2, 338 + (i - (lines.length - 1) / 2) * 26));

  c.font = '40px system-ui, sans-serif';
  c.fillStyle = '#fff';
  const bob = Math.sin(time * 7) * 6;
  if (t.step === 'skill') {
    const { x, y } = S.cellCenter(HERO_CELL);
    c.fillText('👆', x + 8, y + 40 + bob);
  } else if (t.step === 'summon') {
    c.fillText('👇', S.W / 2 - 50, 652 + bob);
  } else if (t.step === 'merge') {
    const from = S.cellCenter(RIGHT);
    const to = S.cellCenter(LEFT);
    const p = Math.min(1, ((time % 1.4) / 1.4) * 1.3);
    c.fillText('👆', from.x + (to.x - from.x) * p + 8, from.y + 20);
  }
  c.restore();
}
