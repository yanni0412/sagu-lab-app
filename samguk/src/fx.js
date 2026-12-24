// 눈에 보이는 효과만 담당해요. 게임 규칙에는 영향을 주지 않아요.
import * as S from './sim.js';

const HERO_COLOR = { 유비: '#ffd76a', 관우: '#57e39a', 장비: '#ff8b5c', 조운: '#bfe0ff', 황충: '#ffc247', 제갈량: '#ff6038' };
const calm = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let list = [];
let shake = 0;
const pops = new Map(); // 칸 번호 → 남은 시간

export function reset() {
  list = [];
  shake = 0;
  pops.clear();
}

const add = (o) => list.push({ t: 0, ...o });

function burst(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const v = speed * (0.5 + Math.random() * 0.7);
    add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, life: 0.35 + Math.random() * 0.3 });
  }
}

export function consume(g) {
  for (const e of g.fx) {
    if (e.type === 'summon') {
      const { x, y } = S.cellCenter(e.cell);
      pops.set(e.cell, 0.25);
      add({ kind: 'ring', x, y, color: '#fff', r: 34, life: 0.25 });
    } else if (e.type === 'merge') {
      const { x, y } = S.cellCenter(e.cell);
      const color = ['#fff', '#cfe4ff', '#f0b429', '#ff6b4a'][e.tier - 1];
      pops.set(e.cell, 0.35);
      burst(x, y, color, 8 + e.tier * 6, 80 + e.tier * 30);
      add({ kind: 'ring', x, y, color, r: 30 + e.tier * 14, life: 0.45 });
      if (e.hero) {
        add({ kind: 'beam', x, color, life: 0.6 });
        add({ kind: 'banner', text: `${e.hero} 등장!`, color, life: 1.1 });
        shake = 0.25;
      }
    } else if (e.type === 'die') {
      burst(e.x, e.y, e.boss ? '#ffd0c4' : '#e8bf2e', e.boss ? 40 : 6, e.boss ? 220 : 70);
      if (e.boss) shake = 0.6;
    } else if (e.type === 'skill') {
      const color = HERO_COLOR[e.hero];
      add({ kind: 'banner', text: `${e.hero} · ${e.skill}`, color, life: 1 });
      shake = 0.35;
      for (const h of e.hits) add({ kind: 'number', x: h.x, y: h.y, text: h.dmg, color, life: 0.8 });
      if (e.hero === '유비') add({ kind: 'number', x: S.W / 2, y: S.WALL_Y - 10, text: `+${e.heal}`, color: '#8dffa0', life: 1 });
      if (e.hero === '유비') add({ kind: 'wallglow', life: 0.8 });
      if (e.hero === '관우') add({ kind: 'slash', y: e.y - 40, color, life: 0.45 });
      if (e.hero === '장비') add({ kind: 'ring', x: e.from.x, y: e.from.y, color, r: 520, life: 0.6 });
      if (e.hero === '조운') add({ kind: 'dash', from: e.from, hits: e.hits, color, life: 0.4 });
      if (e.hero === '황충') add({ kind: 'arrow', from: e.from, to: e.hits[0], color, life: 0.3 });
      if (e.hero === '제갈량') for (let i = 0; i < 46; i++) add({ kind: 'flame', x: 25 + Math.random() * (S.W - 50), y: 70 + Math.random() * (S.WALL_Y - 80), life: 0.5 + Math.random() * 0.6 });
    }
  }
  g.fx.length = 0;
}

export function update(dt) {
  shake = Math.max(0, shake - dt);
  for (const [cell, t] of pops) t > dt ? pops.set(cell, t - dt) : pops.delete(cell);
  for (const o of list) {
    o.t += dt;
    if (o.kind === 'spark') {
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.vy += 160 * dt;
    }
  }
  list = list.filter((o) => o.t < o.life);
}

export const popScale = (cell) => (pops.has(cell) && !calm() ? 1 + pops.get(cell) * 1.2 : 1);
export const shakeOffset = () => (shake && !calm() ? [(Math.random() - 0.5) * shake * 18, (Math.random() - 0.5) * shake * 18] : [0, 0]);

export function draw(c) {
  let banners = 0;
  for (const o of list) {
    const p = o.t / o.life;
    c.save();
    c.globalAlpha = 1 - p * p;
    c.strokeStyle = c.fillStyle = o.color ?? '#fff';
    c.lineCap = 'round';
    if (o.kind === 'spark') {
      c.fillRect(o.x - 3, o.y - 3, 6, 6);
    } else if (o.kind === 'ring') {
      c.lineWidth = 7 * (1 - p) + 1;
      c.beginPath();
      c.arc(o.x, o.y, o.r * (0.2 + 0.8 * p), 0, Math.PI * 2);
      c.stroke();
    } else if (o.kind === 'beam') {
      c.globalAlpha *= 0.45;
      c.fillRect(o.x - 28 * (1 - p), 0, 56 * (1 - p), S.GRID_Y + 210);
    } else if (o.kind === 'wallglow') {
      c.globalAlpha *= 0.55;
      c.fillRect(0, S.WALL_Y - 14, S.W, 40);
    } else if (o.kind === 'slash') {
      const x = 10 + (S.W - 20) * Math.min(1, p * 2.5);
      c.lineWidth = 22 * (1 - p);
      c.beginPath();
      c.moveTo(10, o.y + 45);
      c.quadraticCurveTo(x / 2, o.y - 30, x, o.y + 20);
      c.stroke();
    } else if (o.kind === 'dash') {
      c.lineWidth = 8 * (1 - p);
      c.beginPath();
      c.moveTo(o.from.x, o.from.y);
      for (const h of o.hits) c.lineTo(h.x, h.y);
      c.stroke();
    } else if (o.kind === 'arrow') {
      const q = Math.min(1, p * 2);
      c.lineWidth = 9;
      c.beginPath();
      c.moveTo(o.from.x, o.from.y);
      c.lineTo(o.from.x + (o.to.x - o.from.x) * q, o.from.y + (o.to.y - o.from.y) * q);
      c.stroke();
    } else if (o.kind === 'flame') {
      const r = 15 * (1 - p) + 3;
      for (const [scale, color] of [[1, '#ff5a1f'], [0.55, '#ffd23f']]) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(o.x, o.y - p * 24, r * scale, 0, Math.PI * 2);
        c.fill();
      }
    } else if (o.kind === 'number' || o.kind === 'banner') {
      const banner = o.kind === 'banner';
      const size = banner ? 27 : 17;
      c.font = `900 ${size}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 6;
      c.strokeStyle = '#1a110a';
      const x = banner ? S.W / 2 : o.x;
      const y = banner ? 54 + 36 * banners++ : o.y - 20 - p * 30;
      if (banner && !calm()) {
        c.translate(x, y);
        c.scale(1 + Math.max(0, 0.15 - o.t) * 4, 1 + Math.max(0, 0.15 - o.t) * 4);
        c.translate(-x, -y);
      }
      c.strokeText(o.text, x, y);
      c.fillText(o.text, x, y);
    }
    c.restore();
  }
}
