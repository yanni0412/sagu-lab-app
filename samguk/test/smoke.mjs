import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
function buildTo(mock) {
  const dir = mkdtempSync(join(tmpdir(), 'samguk-'));
  execFileSync('node', ['build.mjs'], { cwd: root, env: { ...process.env, OUT_DIR: dir, SDK_MOCK: mock ?? '' } });
  return `file://${dir}/index.html`;
}
const shot = (page, name) => process.env.SHOT_DIR && page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` });

const browser = await chromium.launch();
async function open(url) {
  const page = await browser.newPage({ ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  return { page, errors };
}

{
  const { page, errors } = await open(buildTo(`${root}test/sdk-mock.js`));
  await shot(page, 'lobby');
  await page.click('.stage:first-child');

  // 첫 판 안내: 필살기 → 소환 2번 → 끌어서 합치기
  const started = Date.now();
  const step = (name) => page.waitForFunction((s) => window.__samguk.guide?.step === s, name);
  const point = async (cell) => {
    const p = await page.evaluate((i) => window.__samguk.sim.cellCenter(i), cell);
    const b = await page.locator('#cv').boundingBox();
    return [b.x + (p.x / 390) * b.width, b.y + (p.y / 680) * b.height];
  };
  await step('skill');
  await shot(page, 'tut-skill');
  assert.equal(await page.locator('#summon').isDisabled(), true);
  const y = () => page.evaluate(() => window.__samguk.game.enemies.map((e) => e.y));
  const held = await y();
  await page.waitForTimeout(300);
  assert.deepEqual(await y(), held, '안내 중에는 적이 멈춰요');
  await page.mouse.click(...(await point(11))); // 엉뚱한 곳은 무시
  assert.equal(await page.evaluate(() => window.__samguk.guide.step), 'skill');
  await page.mouse.click(...(await point(7)));
  await step('summon');
  await page.click('#summon');
  await page.click('#summon');
  await step('merge');
  await page.waitForTimeout(500);
  await shot(page, 'tut-merge');
  await page.mouse.move(...(await point(13)));
  await page.mouse.down();
  await page.mouse.move(...(await point(11)), { steps: 5 });
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__samguk.guide), null);
  assert.equal(await page.evaluate(() => window.__samguk.game.grid[11].tier), 2);
  assert.ok(Date.now() - started < 30000, '30초 안에 끝나요');

  // 두 번째부터는 안내 없이 시작
  await page.click('#quit');
  await page.click('#quit');
  await page.click('.stage:first-child');
  assert.equal(await page.evaluate(() => window.__samguk.guide), null);
  await page.click('#quit');
  await page.click('#quit');
  await page.click('#teach');
  await step('skill');
  await page.click('#skip');
  assert.equal(await page.evaluate(() => window.__samguk.guide), null);
  await page.click('#quit');
  await page.click('#quit');
  await page.click('.stage:first-child');

  // 소환 버튼 → 같은 병사 둘을 실제로 끌어서 합치기
  await page.evaluate(() => (window.__samguk.game.gold = 999));
  for (let i = 0; i < 4; i++) await page.click('#summon');
  const pair = await page.evaluate(() => {
    const { game, sim } = window.__samguk;
    for (let a = 0; a < 15; a++)
      for (let b = a + 1; b < 15; b++)
        if (sim.canMerge(game.grid[a], game.grid[b])) return [a, b].map((i) => sim.cellCenter(i));
  });
  assert.ok(pair, '병종이 3개라 4명이면 반드시 짝이 있어요');
  const box = await page.locator('#cv').boundingBox();
  const at = (p) => [box.x + (p.x / 390) * box.width, box.y + (p.y / 680) * box.height];
  await page.mouse.move(...at(pair[1]));
  await page.mouse.down();
  await page.mouse.move(...at(pair[0]), { steps: 5 });
  await page.mouse.up();
  const tiers = await page.evaluate(() => window.__samguk.game.grid.filter(Boolean).map((u) => u.tier));
  assert.deepEqual(tiers.sort(), [1, 1, 2]);

  // 장수 6명 모두 그려 보기
  await page.evaluate(() => {
    const g = window.__samguk.game;
    ['sword', 'spear', 'bow'].forEach((cls, col) => [3, 4].forEach((tier, row) => (g.grid[row * 5 + col * 2] = { cls, tier, wait: 0 })));
    g.breakIn = 0;
  });
  await page.waitForTimeout(3500);
  await shot(page, 'battle');

  // 필살기: 게이지 찬 장수 6명을 차례로 눌러 발동
  await page.evaluate(() => {
    const { game } = window.__samguk;
    game.wall = 50;
    game.grid.forEach((u) => u && (u.charge = 1));
  });
  for (const cell of [0, 2, 4, 5, 7, 9]) {
    await page.evaluate(() => {
      const { game } = window.__samguk;
      game.enemies = [1, 2, 3].map((i) => ({ hp: 1e6, max: 1e6, speed: 0, gold: 0, dmg: 0, r: 14, kind: 'foot', x: 80 * i, y: 150 + 20 * i, wait: 0 }));
      game.grid.forEach((u) => u && (u.wait = 99));
    });
    const c = await page.evaluate((i) => window.__samguk.sim.cellCenter(i), cell);
    await page.mouse.click(...at(c));
    await page.waitForFunction((i) => window.__samguk.game.grid[i].charge < 0.5, cell);
    await page.waitForTimeout(150);
    await shot(page, `skill${cell}`);
    await page.waitForTimeout(900);
  }
  assert.ok(await page.evaluate(() => window.__samguk.game.wall > 50), '유비가 성벽을 고쳐요');
  assert.ok(await page.evaluate(() => window.__adLog.includes('haptic:confetti')));

  // 패배 → 광고 부활 → 다시 패배하면 부활 없음
  const lose = () => page.evaluate(() => {
    const g = window.__samguk.game;
    g.grid.fill(null);
    g.wall = 0;
  });
  await lose();
  await page.waitForSelector('#r-ad:visible');
  await page.click('#r-ad');
  await page.waitForFunction(() => window.__samguk.game.state === 'play');
  assert.equal(await page.evaluate(() => window.__samguk.game.revived), true);
  await lose();
  await page.waitForSelector('#result:visible');
  assert.equal(await page.locator('#r-ad').isVisible(), false);
  await page.click('#r-home');

  // 승리 → 보상 2배는 한 번만
  const coins = () => page.evaluate(() => window.__samguk.save.coins);
  const before = await coins();
  await page.click('.stage:first-child');
  await page.evaluate(() => {
    const g = window.__samguk.game;
    Object.assign(g, { wave: g.stage.waves, queue: [], enemies: [] });
  });
  await page.click('#r-ad:visible');
  await page.waitForSelector('#r-ad', { state: 'hidden' });
  assert.equal((await coins()) - before, 60);
  await shot(page, 'win');
  await page.click('#r-home');
  assert.equal(await page.locator('.stage:nth-child(2)').isEnabled(), true);
  await page.click('#up-atk');
  assert.equal(await page.evaluate(() => window.__samguk.save.atk), 1);
  await page.reload();
  assert.match(await page.textContent('#up-atk'), /Lv\.1/, '저장이 유지돼요');
  assert.deepEqual(errors, []);
  await page.close();
}

// 진짜 SDK를 일반 브라우저에서: 광고 없이 게임은 그대로
{
  const { page, errors } = await open(buildTo());
  await page.click('.stage:first-child');
  await page.click('#skip');
  await page.click('#summon');
  await page.waitForTimeout(500);
  assert.deepEqual(errors, []);
  await page.close();
}

await browser.close();
console.log('smoke: 모두 통과');
