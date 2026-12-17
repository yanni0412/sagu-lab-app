// 안드로이드 네이티브 기능 시험 (안드로이드 쪽은 가짜 네이티브 브리지로 흉내)
// [재부팅 후 자동 시작]
//  1. 부팅으로 열린 앱: 첫 카메라 열기가 실패해도(카메라 준비 전) 다시 시도해서 손대지 않고 시작
//  2. 보는 폰에 "다시 켜져서 자동으로 시작" 알림
//  3. 지켜보는 중이면 자동 시작 '무장', 멈추면 '해제', 설정에서 끄면 '해제'
//  4. '다른 앱 위에 표시' 권한이 없으면 첫 화면 안내 → 허용하고 돌아오면 안내 사라짐
//  5. 지난 부팅 때 권한 때문에 막혔으면 다음에 열 때 알려 줌
// [WebView 확인]
//  6. 설정에 이 폰이 쓰는 WebView 앱·버전과 상태 (안드로이드 9 + Chrome 138 = 마지막 버전, 120 = 업데이트 필요)
//  7. WebView 가 너무 오래되면 뜨는 webview.html 이 안드로이드 버전에 맞는 앱(Chrome / Android System WebView)을 알려 줌
// 실행: node test/native.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { startServers } from './servers.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out');
fs.mkdirSync(OUT, { recursive: true });
const Y4M = path.join(here, 'fake.y4m');
if (!fs.existsSync(Y4M)) {
  console.error('먼저 python3 test/make-y4m.py test/fake.y4m 를 실행하세요');
  process.exit(1);
}

const results = [];
function ok(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

const srv = await startServers({ webPort: 18081, mqttPort: 18831 });
const secret = crypto.randomBytes(32).toString('base64url');
const args = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
  '--allow-loopback-in-peer-connection',
  '--disable-features=WebRtcHideLocalIpsWithMdns',
];
const browser = await chromium.launch({ args: [...args, `--use-file-for-fake-video-capture=${Y4M}`] });
const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' };
const errors = [];

/** 앱 설정 미리 넣기 + (camera 일 때) 가짜 안드로이드 브리지 */
function boot({ settings, fake }) {
  const s = JSON.parse(localStorage.getItem('jikimicam.settings.v1') || '{}');
  localStorage.setItem('jikimicam.settings.v1', JSON.stringify(Object.assign(s, settings, { cam: Object.assign(s.cam || {}, settings.cam || {}) })));
  if (!fake) return;
  const state = { armed: false, overlayGranted: false, fromBoot: fake.fromBoot, blocked: fake.blocked };
  window.__fake = state;
  window.__nativeCalls = [];
  window.androidBridge = {};
  window.Capacitor = {
    nativePromise: async (plugin, method, opts) => {
      window.__nativeCalls.push({ plugin, method, opts: opts || {} });
      const status = () => ({ armed: state.armed, overlayNeeded: true, overlayGranted: state.overlayGranted, batteryIgnored: false, sdk: 34 });
      if (method === 'setAutoStart') {
        state.armed = !!opts.armed;
        return status();
      }
      if (method === 'autoStartStatus') return status();
      if (method === 'launchInfo') {
        const r = { fromBoot: state.fromBoot, blockedOnBoot: state.blocked };
        state.fromBoot = false;
        state.blocked = false;
        return r;
      }
      if (method === 'webViewInfo') return fake.webview || { sdk: 28, release: '9', securityPatch: '2020-05-01', packageName: 'com.android.chrome', versionName: '138.0.7204.179' };
      if (method === 'openOverlaySettings') {
        state.overlayGranted = true; // 사용자가 설정에서 허용했다고 치기
        return {};
      }
      return {};
    },
  };
  // 잠금 화면 뒤에서 켜진 상황: 화면이 안 보이고, 안드로이드 9+ 는 안 보이는 앱의 카메라를 막는다
  if (fake.locked) {
    window.__locked = true;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__locked ? 'hidden' : 'visible') });
  }
  // 부팅 직후 첫 번째 카메라 열기는 실패 (카메라 서비스가 아직 준비 안 된 상황)
  const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.__gum = 0;
  navigator.mediaDevices.getUserMedia = (c) => {
    window.__gum++;
    if (window.__locked) return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    if (window.__gum === 1 && fake.failFirst) return Promise.reject(new DOMException('Could not start video source', 'NotReadableError'));
    return orig(c);
  };
}

async function open(role, settings, fake) {
  const ctx = await browser.newContext(phone);
  await ctx.grantPermissions(['camera', 'microphone'], { origin: srv.web });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${role}] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${role} console] ${m.text()}`));
  await page.addInitScript(boot, { settings, fake });
  await page.goto(srv.web);
  return { ctx, page };
}

const base = { relays: [srv.relay], stun: [] };
const calls = (page, method) => page.evaluate((m) => window.__nativeCalls.filter((c) => c.method === m).map((c) => c.opts), method);

try {
  // 보는 폰 (이미 짝지어 둔 상태)
  const { page: view } = await open('viewer', { ...base, role: 'viewer', viewer: { cams: [{ secret, name: '거실', relays: [srv.relay], addedAt: Date.now() }] } });
  await view.waitForSelector('.cam-row');

  // ---------- 1. 부팅으로 열린 카메라 ----------
  const { page: cam } = await open('camera', { ...base, role: 'camera', cam: { secret, name: '거실', started: true, autoStart: true } }, { fromBoot: true, blocked: false, failFirst: true });
  await cam.waitForFunction(() => document.querySelector('.cam-state')?.textContent.includes('카메라 준비를 기다리는 중'), null, { timeout: 5000 });
  ok('첫 카메라 열기 실패 → 기다렸다 다시 시도 안내', true);
  await cam.waitForFunction(() => document.querySelector('.cam-preview video')?.videoWidth > 0, null, { timeout: 15000 });
  ok('손대지 않아도 다시 시도해서 지켜보기 시작', (await cam.evaluate(() => window.__gum)) === 2, `카메라 열기 ${await cam.evaluate(() => window.__gum)}번`);
  const armed1 = await calls(cam, 'setAutoStart');
  ok('지켜보기 시작하면 자동 시작 무장', armed1.length && armed1[armed1.length - 1].armed === true);
  ok('화면 켜두기 요청', (await calls(cam, 'keepAwake')).some((o) => o.on === true));

  // ---------- 2. 보는 폰 알림 ----------
  await view.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('다시 켜져서'), null, { timeout: 15000 });
  ok('보는 폰에 재시작 알림 도착', true, await view.locator('#toast').textContent());
  await view.waitForFunction(() => [...document.querySelectorAll('.cam-sub')].some((e) => e.textContent.includes('자동 재시작')), null, { timeout: 5000 });
  ok('카메라 목록에 "자동 재시작" 표시', true);
  const onNow = await view
    .waitForFunction(() => [...document.querySelectorAll('.cam-sub')].some((e) => e.textContent.includes('켜져 있음')), null, { timeout: 8000 })
    .then(() => true, () => false);
  ok('목록에서 카메라가 다시 "켜져 있음"', onNow, onNow ? '' : await view.locator('.cam-row').first().textContent());
  await view.screenshot({ path: path.join(OUT, 'native-1-viewer.png') });

  // ---------- 4. 권한 안내 ----------
  ok('권한 없으면 첫 화면에 안내', await cam.locator('.notice').isVisible());
  await cam.screenshot({ path: path.join(OUT, 'native-2-camera-notice.png') });
  await cam.getByRole('button', { name: '권한 허용하러 가기' }).click();
  await cam.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await cam.waitForFunction(() => document.querySelector('.notice')?.hidden === true, null, { timeout: 3000 });
  ok('권한을 주고 돌아오면 안내가 사라짐', true);

  // ---------- 3. 설정에서 끄기/켜기, 멈추기 ----------
  await cam.getByRole('button', { name: '설정' }).click();
  await cam.getByText('재부팅 후 자동 시작').scrollIntoViewIfNeeded();
  ok('설정에 권한 상태 표시', (await cam.locator('.status-line').first().textContent()).includes('허용됨'));
  const wv = cam.locator('.webview-info');
  await wv.getByText('Chrome 138.0.7204.179').waitFor({ timeout: 3000 });
  const wvText = await wv.textContent();
  ok('설정에 이 폰의 WebView 앱과 버전', wvText.includes('Chrome 138.0.7204.179'), wvText.slice(0, 60));
  ok('안드로이드 9 + 138 = 마지막 버전 안내', wvText.includes('마지막 버전(138)'));
  ok('안드로이드 버전과 보안 패치 날짜(몇 년 전) 표시', wvText.includes('안드로이드 9 · 보안 패치 2020-05-01') && /\(\d+년 전\)/.test(wvText));
  ok('보안 패치가 오래된 폰이면 격리 안내 (카메라 전용, NFC 끄기, 게스트 와이파이)', wvText.includes('게스트 와이파이') && wvText.includes('NFC'));
  ok("안드로이드 9 는 'webview' 대신 Chrome 을 업데이트하라고 안내", wvText.includes('‘Chrome’을 업데이트'));
  await wv.scrollIntoViewIfNeeded();
  await cam.screenshot({ path: path.join(OUT, 'native-4-webview.png') });
  await wv.getByRole('button', { name: 'Play 스토어에서 ‘Chrome’ 열기' }).click();
  ok('버튼을 누르면 Play 스토어 열기 요청', (await calls(cam, 'openWebViewStore')).length === 1);
  await cam.screenshot({ path: path.join(OUT, 'native-3-settings.png') });
  await cam.getByText('폰이 다시 켜지면 자동으로 지켜보기').click();
  await cam.getByRole('button', { name: '닫기' }).click();
  await cam.waitForFunction(() => window.__fake.armed === false, null, { timeout: 3000 });
  ok('설정에서 끄면 무장 해제', true);
  await cam.getByRole('button', { name: '설정' }).click();
  await cam.getByText('폰이 다시 켜지면 자동으로 지켜보기').click();
  await cam.getByRole('button', { name: '닫기' }).click();
  await cam.waitForFunction(() => window.__fake.armed === true, null, { timeout: 3000 });
  ok('다시 켜면 무장', true);
  await cam.getByRole('button', { name: '설정' }).click();
  await cam.getByRole('button', { name: '지켜보기 멈추기' }).click();
  await cam.waitForFunction(() => window.__fake.armed === false && !document.querySelector('.start-panel').hidden, null, { timeout: 3000 });
  ok('직접 멈추면 무장 해제 (재부팅 때 켜지지 않음)', true);

  // ---------- 4-2. 잠금 화면 뒤에서 켜짐 → 잠금 풀면 바로 시작 ----------
  await view.evaluate(() => {
    const el = document.querySelector('#toast');
    if (el) el.textContent = '';
  });
  const { page: cam3 } = await open('camera3', { ...base, role: 'camera', cam: { secret, name: '거실', started: true, autoStart: true } }, { fromBoot: true, blocked: false, failFirst: false, locked: true });
  await cam3.waitForFunction(() => window.__gum >= 1 && !document.querySelector('.start-panel').hidden, null, { timeout: 5000 });
  ok('잠금 화면 뒤에서는 카메라를 못 열고 기다림', (await cam3.evaluate(() => document.querySelector('.cam-preview video')?.videoWidth || 0)) === 0);
  await cam3.evaluate(() => {
    window.__locked = false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await cam3.waitForFunction(() => document.querySelector('.cam-preview video')?.videoWidth > 0, null, { timeout: 8000 });
  ok('잠금을 풀어 화면이 보이면 바로 지켜보기 시작', true);
  await view.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('다시 켜져서'), null, { timeout: 15000 });
  ok('그때 보는 폰에 재시작 알림', true);
  await cam3.getByRole('button', { name: '설정' }).click();
  await cam3.getByRole('button', { name: '지켜보기 멈추기' }).click();

  // ---------- 5. 지난 부팅 때 막혔던 경우 ----------
  const { page: cam2 } = await open('camera2', { ...base, role: 'camera', cam: { secret: crypto.randomBytes(32).toString('base64url'), started: false, autoStart: true } }, {
    fromBoot: false,
    blocked: true,
    failFirst: false,
    webview: { sdk: 28, release: '9', packageName: 'com.android.chrome', versionName: '120.0.6099.230' },
  });
  await cam2.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('자동으로 켜지 못했어요'), null, { timeout: 5000 });
  ok('지난 재부팅 때 막혔으면 다음에 열 때 안내', true);
  await cam2.getByRole('button', { name: '설정' }).click();
  await cam2.locator('.webview-info').getByText('138까지').waitFor({ timeout: 3000 });
  ok('오래된 Chrome(120)이면 "138까지 올라가요" 안내', true);

  // ---------- 6. 브라우저(앱 아님)에서는 조용히 꺼져 있음 ----------
  const { page: web } = await open('web', { ...base, role: 'camera', cam: { secret: crypto.randomBytes(32).toString('base64url'), started: false } });
  await web.getByRole('button', { name: '설정' }).click();
  ok('브라우저에서는 "앱에서만" 안내', (await web.locator('.status-line').first().textContent()).includes('안드로이드 앱에서만'));
  await web.locator('.webview-info').getByText('브라우저에서 실행 중').waitFor({ timeout: 3000 });
  ok('브라우저에서는 WebView 대신 브라우저 버전 표시', true);
  const [newer, stuck] = await web.evaluate(async () => {
    const m = await import('/js/webview.js');
    const recent = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
    const text = (info) => m.describeWebView(info).lines.map((l) => l[0]).join(' ');
    return [
      text({ sdk: 34, release: '14', securityPatch: recent, packageName: 'com.google.android.webview', versionName: '143.0.7499.40' }),
      text({ sdk: 28, release: '9', securityPatch: '2020-05-01', packageName: 'com.android.chrome', versionName: '137.0.7151.72' }),
    ];
  });
  ok('안드로이드 10+ 는 Android System WebView 로 안내', newer.includes('Android System WebView 143.0.7499.40') && newer.includes('계속 업데이트'));
  ok('최근 보안 패치면 격리 경고 없음', newer.includes('(1년 안)') && !newer.includes('업데이트가 끊긴'));
  ok('Chrome 137 에서 멈춘 폰: "업데이트가 안 돼도 이대로 돌아가요"', stuck.includes('138까지') && stuck.includes('이대로 돌아가요'));

  // ---------- 7. WebView 가 너무 오래됐을 때 뜨는 화면 ----------
  const uaOf = (android, chrome) =>
    `Mozilla/5.0 (Linux; Android ${android}; Pixel Build/XYZ; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${chrome} Mobile Safari/537.36`;
  for (const [android, chrome, want, pkg] of [
    ['9', '70.0.3538.110', 'Chrome', 'com.android.chrome'],
    ['10', '80.0.3987.99', 'Android System WebView', 'com.google.android.webview'],
  ]) {
    const ctx = await browser.newContext({ ...phone, userAgent: uaOf(android, chrome) });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`[webview.html] ${e.message}`));
    await pg.goto(`${srv.web}/webview.html`);
    const txt = await pg.locator('body').textContent();
    const href = await pg.locator('#store').getAttribute('href');
    ok(`오래된 WebView 화면: 안드로이드 ${android} → ‘${want}’ 업데이트`, txt.includes(chrome) && txt.includes(`‘${want}’ 앱을 업데이트`) && href.endsWith(`id=${pkg}`), href);
    if (android === '9') await pg.screenshot({ path: path.join(OUT, 'native-5-webview-old.png') });
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ ...phone, userAgent: uaOf('9', '138.0.7204.179') });
    const pg = await ctx.newPage();
    await pg.goto(`${srv.web}/webview.html`);
    ok('버전이 충분한데 이 화면이 뜨면 "다시 열어 보세요"', (await pg.locator('#title').textContent()).includes('열지 못했어요'));
    await ctx.close();
  }
} catch (e) {
  ok('예상치 못한 오류', false, e.message.split('\n')[0]);
} finally {
  const real = errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|stun/i.test(e));
  ok('페이지 오류 없음', real.length === 0, real.slice(0, 5).join(' | '));
  await browser.close();
  await srv.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
}
