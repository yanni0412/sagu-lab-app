// 아이콘과 썸네일 그림. 게임의 draw.js 를 그대로 써요.
import { drawUnit } from '../src/draw.js';

const HERO = { 유비: ['sword', 3], 관우: ['sword', 4], 장비: ['spear', 3], 조운: ['spear', 4], 황충: ['bow', 3], 제갈량: ['bow', 4] };

function hero(c, name, x, y, scale) {
  const [cls, tier] = HERO[name];
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  drawUnit(c, { cls, tier }, 0, 0, { bare: true });
  c.restore();
}

function background(c, w, h, cx, cy) {
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.75);
  g.addColorStop(0, '#d0892c');
  g.addColorStop(1, '#4a1410');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffffff12';
  for (let i = 0; i < 16; i++) {
    c.beginPath();
    c.moveTo(cx, cy);
    c.arc(cx, cy, w + h, (i / 16) * Math.PI * 2, ((i + 0.45) / 16) * Math.PI * 2);
    c.fill();
  }
}

function wall(c, w, y, h, size) {
  c.fillStyle = '#2c2521';
  c.fillRect(0, y, w, h - y);
  for (let x = 0; x < w; x += size * 1.7) c.fillRect(x, y - size * 0.6, size, size * 0.6);
}

function title(c, s, x, y, size) {
  c.font = `900 ${size}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = size * 0.18;
  c.strokeStyle = '#2a0f08';
  c.strokeText(s, x, y);
  c.fillStyle = '#ffe39a';
  c.fillText(s, x, y);
}

export const images = {
  'logo-600x600': [600, 600, (c) => {
    background(c, 600, 600, 300, 270);
    hero(c, '관우', 278, 340, 11.5);
  }],
  'thumbnail-1000x1000': [1000, 1000, (c) => {
    background(c, 1000, 1000, 500, 520);
    title(c, '삼국 합치기', 500, 130, 122);
    title(c, '방어', 500, 270, 122);
    hero(c, '장비', 210, 575, 6.5);
    hero(c, '조운', 800, 575, 6.5);
    hero(c, '관우', 500, 650, 10);
    wall(c, 1000, 850, 1000, 70);
    title(c, '합치면 장수가 나온다!', 500, 925, 58);
  }],
  'thumbnail-1932x828': [1932, 828, (c) => {
    background(c, 1932, 828, 1350, 420);
    title(c, '삼국 합치기 방어', 520, 300, 112);
    title(c, '합치면 장수가 나온다!', 520, 460, 62);
    [['유비', 1090, 350], ['황충', 1340, 330], ['제갈량', 1590, 350]].forEach(([n, x, y]) => hero(c, n, x, y, 4.6));
    [['장비', 1180, 540], ['관우', 1440, 540], ['조운', 1700, 540]].forEach(([n, x, y]) => hero(c, n, x, y, 6));
    wall(c, 1932, 730, 828, 60);
  }],
};
