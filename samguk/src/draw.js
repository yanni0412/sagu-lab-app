// 그림은 전부 코드로 직접 그려요 (외부 이미지 없음).
import * as S from './sim.js';

const SKIN = '#f3cfa4';
const HEROES = {
  유비: { face: SKIN, hat: '#d9a92c', robe: '#2f8f5b', beard: null },
  관우: { face: '#d9675a', hat: '#1f6b43', robe: '#1f6b43', beard: '#201a17', long: true },
  장비: { face: '#e0ad82', hat: '#2b2b30', robe: '#7d2f27', beard: '#111' },
  조운: { face: SKIN, hat: '#dfe6ee', robe: '#b9c6d8', beard: null },
  황충: { face: SKIN, hat: '#a3762a', robe: '#8a6a2b', beard: '#eee' },
  제갈량: { face: SKIN, hat: '#22303f', robe: '#e9edf2', beard: '#2a2320', fan: true },
};

const circle = (c, x, y, r, fill) => {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};
const poly = (c, pts, fill) => {
  c.fillStyle = fill;
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
};
const line = (c, x1, y1, x2, y2, color, width) => {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
};
const text = (c, s, x, y, size, color = '#fff', weight = 700) => {
  c.font = `${weight} ${size}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 3;
  c.strokeStyle = 'rgba(20,14,8,.85)';
  c.strokeText(s, x, y);
  c.fillStyle = color;
  c.fillText(s, x, y);
};

// bare: 바닥 원과 이름 없이 인물만 (아이콘·홍보 이미지용)
export function drawUnit(c, unit, x, y, { bare = false } = {}) {
  const cls = S.CLASSES[unit.cls];
  const name = cls.tiers[unit.tier - 1];
  const hero = HEROES[name];
  const look = hero ?? { face: SKIN, hat: unit.tier === 2 ? '#c9c2b4' : '#7a6248', robe: cls.color };
  const ring = ['#8d8069', '#cfd6dd', '#f0b429', '#ff6b4a'][unit.tier - 1];

  if (!bare) {
    c.fillStyle = cls.color + '55';
    c.beginPath();
    c.ellipse(x, y + 17, 25, 10, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = ring;
    c.lineWidth = unit.tier >= 3 ? 3 : 2;
    c.stroke();
  }

  poly(c, [[x - 15, y + 18], [x - 9, y - 2], [x + 9, y - 2], [x + 15, y + 18]], look.robe);
  circle(c, x, y - 9, 12, look.face);
  if (look.beard) {
    const drop = look.long ? 15 : 7;
    poly(c, [[x - 8, y - 5], [x + 8, y - 5], [x, y + drop]], look.beard);
  }
  circle(c, x - 4, y - 11, 1.6, '#201a17');
  circle(c, x + 4, y - 11, 1.6, '#201a17');
  poly(c, [[x - 13, y - 13], [x - 6, y - 24], [x + 6, y - 24], [x + 13, y - 13]], look.hat);
  if (unit.tier >= 3) circle(c, x, y - 26, 3.5, ring);

  if (look.fan) {
    for (const a of [-0.6, -0.2, 0.2, 0.6]) line(c, x + 15, y + 8, x + 15 + Math.sin(a) * 17, y + 8 - Math.cos(a) * 17, '#fff', 4);
  } else if (unit.cls === 'sword') {
    line(c, x + 17, y + 10, x + 21, y - 18, '#dfe6ee', 4);
    line(c, x + 13, y + 7, x + 22, y + 9, '#6b4a2b', 3);
  } else if (unit.cls === 'spear') {
    line(c, x + 18, y + 18, x + 18, y - 22, '#8a6035', 3);
    poly(c, [[x + 13, y - 21], [x + 18, y - 31], [x + 23, y - 21]], '#dfe6ee');
  } else {
    c.strokeStyle = '#8a6035';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(x + 12, y - 2, 15, -1.2, 1.2);
    c.stroke();
    line(c, x + 17.4, y - 16, x + 17.4, y + 12, '#eee', 1);
  }
  if (!bare) text(c, name, x, y + 27, hero ? 12 : 10, hero ? '#ffe08a' : '#fff');
}

function drawEnemy(c, e, stage) {
  const { x, y, r } = e;
  if (e.kind === 'rider') {
    c.fillStyle = '#6b4a2b';
    c.beginPath();
    c.ellipse(x, y + 5, r + 3, r - 2, 0, 0, Math.PI * 2);
    c.fill();
  }
  circle(c, x, y, r, e.kind === 'boss' ? '#5b1f52' : '#8b7a63');
  circle(c, x, y + r * 0.12, r * 0.62, SKIN);
  // 황건(노란 두건)
  poly(c, [[x - r * 0.8, y - r * 0.2], [x, y - r * 1.05], [x + r * 0.8, y - r * 0.2]], e.kind === 'boss' ? '#c0392b' : '#e8bf2e');
  line(c, x - r * 0.35, y + r * 0.05, x - r * 0.12, y + r * 0.12, '#201a17', 2);
  line(c, x + r * 0.35, y + r * 0.05, x + r * 0.12, y + r * 0.12, '#201a17', 2);
  if (e.kind === 'boss') text(c, stage.boss, x, y - r - 17, 14, '#ffd0c4');
  if (e.hp < e.max) {
    c.fillStyle = '#0008';
    c.fillRect(x - r, y - r - 7, r * 2, 4);
    c.fillStyle = '#e0533d';
    c.fillRect(x - r, y - r - 7, (r * 2 * Math.max(0, e.hp)) / e.max, 4);
  }
}

export function drawGame(c, g, { dragFrom, dragAt, selected, popScale, time }) {
  c.fillStyle = '#5c6b3c';
  c.fillRect(0, 0, S.W, S.WALL_Y);
  c.fillStyle = '#b79a68';
  c.fillRect(20, 0, S.W - 40, S.WALL_Y);
  c.fillStyle = '#3f3a36';
  c.fillRect(0, S.WALL_Y, S.W, 22);
  for (let x = 4; x < S.W; x += 30) c.fillRect(x, S.WALL_Y - 7, 18, 7);
  c.fillStyle = '#3a2c1f';
  c.fillRect(0, S.WALL_Y + 22, S.W, 700);

  c.fillStyle = '#0009';
  c.fillRect(95, S.WALL_Y + 6, 200, 10);
  c.fillStyle = '#6fcf6a';
  c.fillRect(95, S.WALL_Y + 6, (200 * g.wall) / g.wallMax, 10);
  text(c, `성벽 ${g.wall}`, 55, S.WALL_Y + 11, 12);

  const held = dragFrom != null ? g.grid[dragFrom] : selected != null ? g.grid[selected] : null;
  for (let i = 0; i < g.grid.length; i++) {
    const { x, y } = S.cellCenter(i);
    const match = held && i !== (dragFrom ?? selected) && S.canMerge(held, g.grid[i]);
    c.fillStyle = match ? '#f0b42955' : '#ffffff14';
    c.fillRect(x - 33, y - 33, 66, 66);
    if (selected === i) {
      c.strokeStyle = '#fff';
      c.lineWidth = 3;
      c.strokeRect(x - 33, y - 33, 66, 66);
    }
  }
  g.grid.forEach((u, i) => {
    if (!u || i === dragFrom) return;
    const { x, y } = S.cellCenter(i);
    const scale = popScale(i);
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    c.translate(-x, -y);
    if (S.isReady(u)) {
      c.globalAlpha = 0.45 + 0.25 * Math.sin(time * 7);
      circle(c, x, y, 34, '#ffe36b');
      c.globalAlpha = 1;
    }
    drawUnit(c, u, x, y - 2);
    if (S.heroName(u)) {
      c.fillStyle = '#000a';
      c.fillRect(x - 26, y + 33 - 3, 52, 5);
      c.fillStyle = S.isReady(u) ? '#ffe36b' : '#6fb6ff';
      c.fillRect(x - 26, y + 33 - 3, 52 * u.charge, 5);
      if (S.isReady(u)) text(c, '톡!', x + 22, y - 25, 13, '#ffe36b');
    }
    c.restore();
  });

  for (const e of [...g.enemies].sort((a, b) => a.y - b.y)) {
    drawEnemy(c, e, g.stage);
    if (e.stun > 0) text(c, '💫', e.x, e.y - e.r - 4, 15);
  }
  for (const s of g.shots) {
    const color = { sword: '#d7ffe6', spear: '#ffd2a8', bow: '#cfe4ff' }[s.cls];
    line(c, s.x1, s.y1, s.x2, s.y2, color, s.cls === 'bow' ? 2 : 4);
    circle(c, s.x2, s.y2, s.cls === 'spear' ? 12 : 5, color + '99');
  }

  text(c, `${g.stage.name}  ·  ${Math.max(1, g.wave)}/${g.stage.waves} 물결`, S.W / 2, 18, 15);
  if (!g.enemies.length && !g.queue.length && g.state === 'play') {
    text(c, g.wave === 0 ? '소환 → 같은 병사끼리 끌어서 합치기' : '다음 물결이 와요', S.W / 2, 220, 16, '#ffe08a');
  }
  if (dragFrom != null && held) drawUnit(c, held, dragAt.x, dragAt.y - 20);
}
