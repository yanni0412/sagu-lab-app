// 콘솔에 올릴 이미지를 다시 만들어요:  node store/make.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}store/images`;
const tmp = mkdtempSync(join(tmpdir(), 'samguk-store-'));
const browser = await chromium.launch();

// 1) 아이콘 · 썸네일
const bundle = await build({ entryPoints: [`${root}store/art.js`], bundle: true, format: 'iife', globalName: 'art', write: false });
const art = await browser.newPage();
await art.setContent('<canvas></canvas>');
await art.addScriptTag({ content: bundle.outputFiles[0].text });
for (const name of await art.evaluate(() => Object.keys(art.images))) {
  const data = await art.evaluate(async (key) => {
    await document.fonts.ready;
    const [w, h, paint] = art.images[key];
    const canvas = document.querySelector('canvas');
    canvas.width = w;
    canvas.height = h;
    // 투명한 곳이 없는 PNG
    paint(canvas.getContext('2d', { alpha: false }));
    return canvas.toDataURL('image/png').split(',')[1];
  }, name);
  writeFileSync(`${out}/${name}.png`, Buffer.from(data, 'base64'));
}

// 2) 스크린샷: 실제 게임 화면 (636×1048)
execFileSync('node', ['build.mjs'], { cwd: root, env: { ...process.env, OUT_DIR: tmp, SDK_MOCK: `${root}test/no-toss.js` } }); // 여백 없는 화면
const page = await browser.newPage({ viewport: { width: 318, height: 524 }, deviceScaleFactor: 2, hasTouch: true });
await page.goto(`file://${tmp}/index.html`);

/** 전투 장면 하나를 꾸며요. 장수와 적을 놓고 게임이 그리게 둬요. */
async function scene(stage, units, enemies) {
  await page.evaluate(({ stage }) => {
    localStorage.setItem('samguk-merge-v1', JSON.stringify({ cleared: 4, taught: true, coins: 120 }));
    window.stage = stage;
  }, { stage });
  await page.reload();
  await page.click(`.stage >> nth=${stage}`);
  await page.evaluate(({ units, enemies, stage }) => {
    const g = window.__samguk.game;
    units.forEach(([cell, cls, tier, charge = 0.6]) => (g.grid[cell] = { cls, tier, charge, wait: 0 }));
    Object.assign(g, { wave: g.stage.waves, queue: [], gold: 74, summons: 8 });
    g.enemies = enemies.map(([kind, x, y, hp = 0.7]) => {
      const boss = kind === 'boss';
      const max = boss ? g.stage.bossHp * 3 : 4000;
      return { kind, x, y, r: boss ? 27 : kind === 'rider' ? 11 : 14, hp: max * hp, max, speed: 4, gold: 3, dmg: 0, wait: 1 };
    });
  }, { units, enemies, stage });
}
const shot = (name) => page.screenshot({ path: `${out}/screenshot-${name}.png` });
const crowd = [['foot', 70, 190], ['foot', 130, 240], ['rider', 205, 200], ['foot', 270, 170], ['foot', 325, 250], ['rider', 160, 310], ['foot', 250, 290]];
const army = [[1, 'sword', 3], [2, 'spear', 2], [6, 'sword', 4, 1], [7, 'bow', 3], [8, 'spear', 3], [11, 'bow', 1], [12, 'bow', 2], [13, 'sword', 1]];

await scene(2, army, crowd);
await page.waitForTimeout(150);
await shot('1-battle');

await page.evaluate(() => window.__samguk.sim.cast(window.__samguk.game, 6));
await page.waitForTimeout(160);
await shot('2-skill');

await scene(4, [[0, 'sword', 3], [2, 'bow', 4, 1], [4, 'spear', 4, 1], [6, 'sword', 4], [8, 'bow', 3], [12, 'spear', 3]], [['boss', 195, 230, 0.8], ['foot', 90, 260], ['rider', 290, 290], ['foot', 140, 170]]);
await page.waitForTimeout(150);
await shot('3-boss');

await scene(1, [[5, 'sword', 2], [6, 'spear', 1], [7, 'sword', 2], [8, 'bow', 2], [11, 'spear', 1]], crowd.slice(0, 4));
await page.evaluate(() => window.__samguk.sim.drop(window.__samguk.game, 5, 7));
await page.waitForTimeout(200);
await shot('4-merge');

// 3) 가로형: 실제 화면 세 장을 나란히
const { readFileSync } = await import('node:fs');
const uris = ['1-battle', '2-skill', '3-boss'].map((n) => `data:image/png;base64,${readFileSync(`${out}/screenshot-${n}.png`).toString('base64')}`);
const wide = await browser.newPage({ viewport: { width: 1504, height: 741 } });
await wide.setContent(`<body style="margin:0;height:741px;display:flex;align-items:center;justify-content:center;gap:36px;background:#4a1410">
  ${uris.map((u) => `<img src="${u}" style="height:680px;border-radius:24px">`).join('')}</body>`);
await wide.screenshot({ path: `${out}/screenshot-wide-1504x741.png` });

await browser.close();
console.log(`images -> ${out}`);
