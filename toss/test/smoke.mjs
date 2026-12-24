import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
function buildTo(mock) {
  const dir = mkdtempSync(join(tmpdir(), 'sagu-toss-'));
  execFileSync('node', ['build.mjs'], { cwd: root, env: { ...process.env, OUT_DIR: dir, SDK_MOCK: mock ?? '' } });
  return `file://${dir}/index.html`;
}

const browser = await chromium.launch();
async function open(url) {
  const page = await browser.newPage({ ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.click('[data-tab="mission"]');
  return { page, errors };
}
const chips = (page) => page.textContent('#chipCount').then(Number);

// 1) 광고가 되는 환경
{
  const { page, errors } = await open(buildTo(`${root}test/sdk-mock.js`));
  const btn = page.locator('#btnRewardAd');
  for (let i = 1; i <= 5; i++) {
    await btn.click(); // 준비될 때까지 기다렸다가 눌러요
    await page.waitForFunction((n) => document.querySelector('#chipCount').textContent === String(n), i * 20);
  }
  assert.equal(await btn.isDisabled(), true, '하루 5번 제한');
  assert.equal(await chips(page), 100);

  const interstitialShows = () => page.evaluate(() => window.__adLog.filter((l) => l === 'show:ait-ad-test-interstitial-id').length);
  const start = async () => {
    await page.click('#stageGrid .stage-node[data-i="0"]');
    await page.waitForTimeout(50);
  };
  await start();
  await start();
  assert.equal(await interstitialShows(), 0);
  await start();
  assert.equal(await interstitialShows(), 1, '3번째 스테이지 시작에 전면 광고');
  for (let i = 0; i < 4; i++) await start();
  assert.equal(await interstitialShows(), 1, '3분 안에는 다시 안 나와요');

  // 보상 없이 닫으면 칩이 늘지 않아요
  await page.evaluate(() => { localStorage.removeItem('sagu-toss-reward'); window.__skipReward = true; });
  await page.click('[data-tab="mission"]');
  await btn.click();
  await page.waitForTimeout(100);
  assert.equal(await chips(page), 100);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  assert.deepEqual(errors, []);
  await page.close();
}

// 2) 진짜 SDK를 일반 브라우저에서: 광고 버튼 없이 게임은 그대로
{
  const { page, errors } = await open(buildTo());
  assert.equal(await page.locator('#btnRewardAd').count(), 0);
  await page.click('#stageGrid .stage-node[data-i="0"]');
  await page.click('#btnShoot');
  await page.waitForTimeout(500);
  assert.deepEqual(errors, []);
  await page.close();
}

await browser.close();
console.log('smoke: 모두 통과');
