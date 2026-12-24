// 게임 규칙만 담아요. 화면(DOM)을 몰라서 node 에서 그대로 돌려 볼 수 있어요.
export const W = 390;
export const WALL_Y = 440;
export const COLS = 5;
export const ROWS = 3;
export const CELL = 70;
export const GRID_X = 20;
export const GRID_Y = 462;

export const CLASSES = {
  sword: { color: '#2f8f5b', range: 250, cooldown: 0.9, dmg: 9, splash: 0, tiers: ['검병', '정예 검병', '유비', '관우'] },
  spear: { color: '#b5473a', range: 280, cooldown: 1.2, dmg: 9, splash: 42, tiers: ['창병', '정예 창병', '장비', '조운'] },
  bow: { color: '#3c6fb5', range: 440, cooldown: 0.7, dmg: 6, splash: 0, tiers: ['궁병', '정예 궁병', '황충', '제갈량'] },
};
export const CLASS_IDS = Object.keys(CLASSES);
export const MAX_TIER = 4;

/** 장수 필살기. charge: 게이지가 다 차는 시간(초) */
export const SKILLS = {
  유비: { name: '인덕', charge: 18, desc: '성벽 회복' },
  관우: { name: '청룡언월', charge: 14, desc: '앞줄 적을 통째로 베기' },
  장비: { name: '장판교 호통', charge: 15, desc: '모든 적 멈춤' },
  조운: { name: '단기필마', charge: 13, desc: '앞선 적 5명 돌파, 밀어내기' },
  황충: { name: '백보천양', charge: 10, desc: '가장 강한 적 저격' },
  제갈량: { name: '화공', charge: 17, desc: '전장 전체 불태우기' },
};
export const heroName = (u) => (u && u.tier >= 3 ? CLASSES[u.cls].tiers[u.tier - 1] : null);
export const isReady = (u) => !!heroName(u) && u.charge >= 1;
const unitDamage = (g, u) => CLASSES[u.cls].dmg * TIER_POWER[u.tier - 1] * g.atkMul;
// 둘을 합치면 1명이 되므로, 단계마다 2배보다 확실히 세야 합칠 이유가 있어요.
const TIER_POWER = [1, 2.5, 6.5, 17];

export const STAGES = [
  { name: '황건의 난', boss: '장보', waves: 5, hp: 20, bossHp: 420 },
  { name: '광종 전투', boss: '장각', waves: 6, hp: 27, bossHp: 900 },
  { name: '사수관', boss: '화웅', waves: 6, hp: 36, bossHp: 1700 },
  { name: '낙양 진격', boss: '동탁', waves: 7, hp: 53, bossHp: 3335 },
  { name: '호로관', boss: '여포', waves: 7, hp: 78, bossHp: 6240 },
];

export function newGame(stageIndex, upgrades = { atk: 0, wall: 0 }, rand = Math.random) {
  const wallMax = 100 + upgrades.wall * 20;
  const g = {
    stageIndex,
    stage: STAGES[stageIndex],
    atkMul: 1 + upgrades.atk * 0.1,
    rand,
    gold: 60,
    summons: 0,
    grid: Array(COLS * ROWS).fill(null),
    enemies: [],
    shots: [],
    fx: [], // 화면 효과 요청. 화면이 읽고 비워요
    wave: 0,
    queue: [],
    spawnIn: 0,
    breakIn: 2.5,
    wall: wallMax,
    wallMax,
    revived: false,
    state: 'play', // play | won | lost
    events: [],
  };
  return g;
}

export const cellCenter = (i) => ({
  x: GRID_X + (i % COLS) * CELL + CELL / 2,
  y: GRID_Y + Math.floor(i / COLS) * CELL + CELL / 2,
});

export const summonCost = (g) => 10 + g.summons * 2;
export const emptyCells = (g) => g.grid.map((u, i) => (u ? -1 : i)).filter((i) => i >= 0);

export function summon(g) {
  const free = emptyCells(g);
  const cost = summonCost(g);
  if (g.state !== 'play' || !free.length || g.gold < cost) return false;
  g.gold -= cost;
  g.summons += 1;
  const cls = CLASS_IDS[Math.floor(g.rand() * CLASS_IDS.length)];
  const cell = free[Math.floor(g.rand() * free.length)];
  g.grid[cell] = { cls, tier: 1, wait: 0.3, charge: 0 };
  g.fx.push({ type: 'summon', cell });
  g.events.push('summon');
  return true;
}

export const canMerge = (a, b) => !!a && !!b && a.cls === b.cls && a.tier === b.tier && a.tier < MAX_TIER;

/** from 칸의 병사를 to 칸으로: 같으면 합치고, 다르면 자리를 바꿔요. */
export function drop(g, from, to) {
  if (g.state !== 'play' || from === to || !g.grid[from] || to < 0 || to >= g.grid.length) return false;
  const a = g.grid[from];
  const b = g.grid[to];
  if (canMerge(a, b)) {
    g.grid[to] = { cls: a.cls, tier: a.tier + 1, wait: 0.2, charge: 0.5 }; // 새 장수는 반쯤 찬 채로 시작
    g.fx.push({ type: 'merge', cell: to, tier: a.tier + 1, hero: heroName(g.grid[to]) });
    g.grid[from] = null;
    g.events.push('merge');
  } else {
    g.grid[to] = a;
    g.grid[from] = b;
  }
  return true;
}

/** 자리가 꽉 찼을 때를 위한 방출 */
export function release(g, i) {
  const u = g.grid[i];
  if (g.state !== 'play' || !u) return false;
  g.gold += 4 * 2 ** (u.tier - 1);
  g.grid[i] = null;
  return true;
}

function startWave(g) {
  g.wave += 1;
  const last = g.wave === g.stage.waves;
  const hp = g.stage.hp * (1 + (g.wave - 1) * 0.28);
  const count = 6 + g.wave * 2;
  g.queue = Array.from({ length: count }, (_, i) => {
    const fast = g.wave >= 3 && i % 5 === 4;
    return { hp: fast ? hp * 0.6 : hp, speed: fast ? 46 : 27, gold: 3, dmg: 4, r: fast ? 11 : 14, kind: fast ? 'rider' : 'foot' };
  });
  if (last) g.queue.push({ hp: g.stage.bossHp, speed: 13, gold: 30, dmg: 20, r: 27, kind: 'boss' });
  g.spawnIn = 0;
  g.events.push(last ? 'boss' : 'wave');
}

export function revive(g) {
  if (g.state !== 'lost' || g.revived) return false;
  g.revived = true;
  g.state = 'play';
  g.wall = Math.ceil(g.wallMax * 0.6);
  g.gold += 60;
  for (const e of g.enemies) e.y = Math.min(e.y, 80);
  return true;
}

/** 게이지가 찬 장수의 필살기. 맞힐 대상이 없으면 게이지를 아껴요. */
export function cast(g, i) {
  const u = g.grid[i];
  if (g.state !== 'play' || !isReady(u)) return false;
  const hero = heroName(u);
  const alive = g.enemies.filter((e) => e.hp > 0).sort((a, b) => b.y - a.y); // 성벽에 가까운 순
  if (hero === '유비' ? g.wall >= g.wallMax : !alive.length) return false;

  const dmg = unitDamage(g, u);
  const fx = { type: 'skill', hero, skill: SKILLS[hero].name, from: cellCenter(i), hits: [] };
  const hit = (e, amount) => {
    e.hp -= amount;
    fx.hits.push({ x: e.x, y: e.y, dmg: Math.round(amount) });
  };
  if (hero === '유비') {
    const heal = Math.min(g.wallMax - g.wall, u.tier === 4 ? 35 : 25);
    g.wall += heal;
    fx.heal = heal;
  } else if (hero === '관우') {
    fx.y = alive[0].y;
    for (const e of alive) if (alive[0].y - e.y <= 90) hit(e, dmg * 3);
  } else if (hero === '장비') {
    for (const e of alive) {
      e.stun = e.kind === 'boss' ? 1.5 : 3;
      hit(e, dmg * 1.5);
    }
  } else if (hero === '조운') {
    for (const e of alive.slice(0, 5)) {
      hit(e, dmg * 3);
      e.y = Math.max(70, e.y - (e.kind === 'boss' ? 25 : 80));
    }
  } else if (hero === '황충') {
    hit(alive.reduce((a, b) => (b.hp > a.hp ? b : a)), dmg * 12);
  } else {
    for (const e of alive) hit(e, dmg * 2);
  }
  u.charge = 0;
  g.fx.push(fx);
  g.events.push('skill');
  reap(g);
  return true;
}

function reap(g) {
  g.enemies = g.enemies.filter((e) => {
    if (e.hp > 0) return true;
    g.gold += e.gold;
    g.fx.push({ type: 'die', x: e.x, y: e.y, boss: e.kind === 'boss' });
    g.events.push('kill');
    return false;
  });
}

export function step(g, dt) {
  if (g.state !== 'play') return;

  if (g.queue.length) {
    g.spawnIn -= dt;
    if (g.spawnIn <= 0) {
      const e = g.queue.shift();
      g.enemies.push({ ...e, max: e.hp, x: 40 + g.rand() * (W - 80), y: 70, wait: 0 });
      g.spawnIn = 0.75;
    }
  } else if (!g.enemies.length) {
    if (g.wave === g.stage.waves) {
      g.state = 'won';
      return;
    }
    g.breakIn -= dt;
    if (g.breakIn <= 0) {
      if (g.wave > 0) g.gold += 12;
      startWave(g);
      g.breakIn = 3;
    }
  }

  for (const u of g.grid) {
    if (heroName(u)) u.charge = Math.min(1, u.charge + dt / SKILLS[heroName(u)].charge);
  }

  for (const e of g.enemies) {
    if (e.stun > 0) {
      e.stun -= dt;
      continue;
    }
    if (e.y < WALL_Y - e.r) {
      e.y = Math.min(WALL_Y - e.r, e.y + e.speed * dt);
    } else {
      e.wait -= dt;
      if (e.wait <= 0) {
        e.wait = 1;
        g.wall = Math.max(0, g.wall - e.dmg);
        g.events.push('wall');
      }
    }
  }

  g.grid.forEach((u, i) => {
    if (!u) return;
    u.wait -= dt;
    if (u.wait > 0) return;
    const c = CLASSES[u.cls];
    const from = cellCenter(i);
    let target = null;
    for (const e of g.enemies) {
      if (e.hp <= 0 || Math.hypot(e.x - from.x, e.y - from.y) > c.range) continue;
      if (!target || e.y > target.y) target = e; // 성벽에 가장 가까운 적부터
    }
    if (!target) return;
    const dmg = unitDamage(g, u);
    if (c.splash) {
      for (const e of g.enemies) if (Math.hypot(e.x - target.x, e.y - target.y) <= c.splash) e.hp -= dmg;
    } else {
      target.hp -= dmg;
    }
    g.shots.push({ x1: from.x, y1: from.y - 14, x2: target.x, y2: target.y, cls: u.cls, t: 0.12 });
    u.wait = c.cooldown;
  });

  reap(g);
  g.shots = g.shots.filter((s) => (s.t -= dt) > 0);
  if (g.wall <= 0) g.state = 'lost';
}

export const winReward = (stageIndex) => 30 + stageIndex * 15;
export const loseReward = (g) => g.wave * 3;
export const upgradeCost = (level) => 40 + level * 30;
export const MAX_UPGRADE = 10;
