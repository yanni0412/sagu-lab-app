// 처음부터 끝까지 시험: 카메라 폰(브라우저 A) ↔ 보는 폰(브라우저 B)
//  1. 카메라 시작, 연결 코드 QR 생성 → QR 을 다시 읽어 같은지 확인
//  2. 보는 폰에 카메라 추가 → 켜져 있음 표시
//  3. 실시간 영상이 실제로 흐르는지
//  4. 움직임 → 알림 → 녹화 → 보는 폰에서 영상 받아 재생
//  5. 사이렌 원격 켜기/끄기
//  6. 보안: 틀린 열쇠·오래된(재전송) 쪽지에는 카메라가 대답하지 않음, 중계 서버에는 암호문만
// 실행: node test/e2e.mjs   (화면 사진은 test/out/ 에 저장)
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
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

const srv = await startServers();
const baseArgs = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
  '--allow-loopback-in-peer-connection',
  '--disable-features=WebRtcHideLocalIpsWithMdns',
];
const browserCam = await chromium.launch({ args: [...baseArgs, `--use-file-for-fake-video-capture=${Y4M}`] });
const browserView = await chromium.launch({ args: baseArgs });
const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' };
const errors = [];

function seed(role, extra = {}) {
  return ({ role, relay, extra }) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const s = JSON.parse(localStorage.getItem('jikimicam.settings.v1') || '{}');
    s.role = role;
    s.relays = [relay];
    s.stun = [];
    Object.assign(s, extra);
    localStorage.setItem('jikimicam.settings.v1', JSON.stringify(s));
  };
}

async function newPage(browser, role, extra) {
  const ctx = await browser.newContext(phone);
  await ctx.grantPermissions(['camera', 'microphone'], { origin: srv.web });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${role}] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${role} console] ${m.text()}`));
  await page.addInitScript(seed(role), { role, relay: srv.relay, extra: extra || {} });
  await page.goto(srv.web);
  return page;
}

try {
  // ---------- 1. 카메라 ----------
  const cam = await newPage(browserCam, 'camera');
  await cam.getByRole('button', { name: '지켜보기 시작' }).click();
  await cam.waitForFunction(() => document.querySelector('.cam-preview video')?.videoWidth > 0, null, { timeout: 15000 });
  await cam.waitForFunction(() => [...document.querySelectorAll('.facts dd')].some((d) => d.textContent === '1/1곳'), null, { timeout: 15000 });
  ok('카메라 시작 + 중계 서버 연결', true);
  await cam.screenshot({ path: path.join(OUT, '1-camera.png') });

  await cam.getByRole('button', { name: '연결 코드 보기' }).click();
  await cam.waitForSelector('canvas.qr');
  await cam.locator('details summary').click();
  const code = await cam.locator('textarea.code-text').inputValue();
  ok('연결 코드 형식', code.startsWith('jikimicam:1?k='), code.slice(0, 22) + '…');
  const qrText = await cam.evaluate(async () => {
    await new Promise((r) => {
      const s = document.createElement('script');
      s.src = 'vendor/jsQR.js';
      s.onload = r;
      document.head.append(s);
    });
    const c = document.querySelector('canvas.qr');
    const img = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    return window.jsQR(img.data, c.width, c.height)?.data;
  });
  ok('QR 을 다시 읽으면 같은 코드', qrText === code);
  await cam.screenshot({ path: path.join(OUT, '2-pairing.png') });
  await cam.getByRole('button', { name: '닫기' }).click();
  const camSafety = await cam.locator('.safety strong').first().textContent();

  // ---------- 2. 보는 폰 ----------
  const view = await newPage(browserView, 'viewer');
  await view.waitForSelector('.empty');
  await view.screenshot({ path: path.join(OUT, '3-viewer-empty.png') });
  await view.getByRole('button', { name: '카메라 추가' }).click();
  await view.locator('details summary').click();
  await view.locator('textarea').fill(code);
  await view.getByRole('button', { name: '추가', exact: true }).click();
  await view.waitForSelector('.cam-row');
  await view.waitForFunction(() => document.querySelector('.cam-sub.on')?.textContent.includes('켜져 있음'), null, { timeout: 15000 });
  ok('보는 폰 목록에 카메라 켜짐 표시', true);
  await view.screenshot({ path: path.join(OUT, '4-viewer-list.png') });

  // ---------- 3. 실시간 영상 ----------
  await view.locator('.cam-open').click();
  await view.waitForFunction(() => document.querySelector('.live-video')?.videoWidth > 0, null, { timeout: 25000 });
  const t0 = await view.evaluate(() => document.querySelector('.live-video').currentTime);
  await view.waitForTimeout(1500);
  const vinfo = await view.evaluate(() => {
    const v = document.querySelector('.live-video');
    return { w: v.videoWidth, h: v.videoHeight, t: v.currentTime };
  });
  ok('실시간 영상이 흐름', vinfo.t > t0 && vinfo.w === 320, `${vinfo.w}x${vinfo.h}, ${t0.toFixed(1)}s→${vinfo.t.toFixed(1)}s`);
  const viewSafety = await view.locator('.live .safety strong').textContent();
  ok('두 폰의 안전 코드가 같음', viewSafety === camSafety, viewSafety);
  await cam.waitForFunction(() => [...document.querySelectorAll('.facts dd')][0]?.textContent === '1명', null, { timeout: 5000 });
  ok('카메라 화면에 보는 사람 1명', true);

  // ---------- 4. 움직임 → 알림 → 녹화 → 받기 ----------
  await view.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('움직임'), null, { timeout: 30000 });
  ok('움직임 알림이 보는 폰에 도착', true, await view.locator('#toast').textContent());
  await view.screenshot({ path: path.join(OUT, '5-live-motion.png') });
  await cam.waitForFunction(() => !document.querySelector('.rec-badge').hidden, null, { timeout: 5000 });
  ok('카메라가 녹화 시작', true);
  await view.waitForSelector('.clips .clip', { timeout: 40000 });
  ok('녹화된 영상이 목록에 나타남', true, await view.locator('.clip-info').first().textContent());
  await view.locator('.clips .clip').first().click();
  await view.waitForFunction(() => document.querySelector('.clip-video')?.readyState >= 1, null, { timeout: 20000 });
  const clipInfo = await view.evaluate(() => {
    const v = document.querySelector('.clip-video');
    return { w: v.videoWidth, src: v.src.slice(0, 5) };
  });
  ok('영상을 받아서 재생', clipInfo.w > 0 && clipInfo.src === 'blob:', JSON.stringify(clipInfo));
  await view.screenshot({ path: path.join(OUT, '6-clip.png') });
  await view.getByRole('button', { name: '닫기' }).click();

  // ---------- 5. 사이렌 ----------
  await view.getByRole('button', { name: '사이렌' }).click();
  await view.getByRole('button', { name: '울리기' }).click();
  await cam.waitForFunction(() => document.body.classList.contains('siren'), null, { timeout: 5000 });
  await view.waitForFunction(() => document.querySelector('.ctl.danger')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  ok('사이렌 켜짐 (카메라 + 보는 폰 상태)', true);
  await view.getByRole('button', { name: '사이렌 끄기' }).click();
  await cam.waitForFunction(() => !document.body.classList.contains('siren'), null, { timeout: 5000 });
  ok('사이렌 꺼짐', true);

  // ---------- 6. 보안 ----------
  const secret = new URLSearchParams(code.split('?')[1]).get('k');
  const evil = await newPage(browserView, 'evil');
  const sec = await evil.evaluate(
    async ({ secret, relay }) => {
      const { MqttWs } = await import('/js/mqtt.js');
      const c = await import('/js/crypto.js');
      const real = await c.deriveChannel(secret);
      const wrong = await c.deriveChannel(c.newSecret());
      const got = [];
      const m = new MqttWs(relay, { onMessage: (t, p) => got.push(p) });
      m.subscribe(real.topic);
      for (let i = 0; i < 50 && !m.up; i++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 300));
      const repliesTo = async (who) => {
        let n = 0;
        for (const p of got.splice(0)) {
          const msg = await c.open(real.key, p, real.topic);
          if (msg && msg.to === who) n++;
        }
        return n;
      };
      const wait = () => new Promise((r) => setTimeout(r, 2500));
      // (가) 틀린 열쇠로 상태 물어보기
      m.publish(real.topic, await c.seal(wrong.key, { t: 'probe', v: 1, id: 'a1', from: 'evil-a', ts: Date.now() }, real.topic));
      await wait();
      const wrongKey = await repliesTo('evil-a');
      // (나) 20분 지난 쪽지 재전송
      m.publish(real.topic, await c.seal(real.key, { t: 'probe', v: 1, id: 'b1', from: 'evil-b', ts: Date.now() - 20 * 60000 }, real.topic));
      await wait();
      const replay = await repliesTo('evil-b');
      // (다) 다른 방 이름(aad)으로 잠근 쪽지
      m.publish(real.topic, await c.seal(real.key, { t: 'probe', v: 1, id: 'c1', from: 'evil-c', ts: Date.now() }, 'jikimicam/v1/other'));
      await wait();
      const wrongRoom = await repliesTo('evil-c');
      // (라) 대조군: 올바른 열쇠라면 대답해야 시험이 의미 있음
      m.publish(real.topic, await c.seal(real.key, { t: 'probe', v: 1, id: 'd1', from: 'evil-d', ts: Date.now() }, real.topic));
      await wait();
      const control = await repliesTo('evil-d');
      m.close();
      return { wrongKey, replay, wrongRoom, control };
    },
    { secret, relay: srv.relay }
  );
  ok('틀린 열쇠 쪽지 무시', sec.wrongKey === 0);
  ok('오래된(재전송) 쪽지 무시', sec.replay === 0);
  ok('다른 방으로 잠근 쪽지 무시', sec.wrongRoom === 0);
  ok('대조군: 올바른 쪽지에는 대답', sec.control === 1);

  const topics = [...srv.stats.topics];
  const plain = srv.stats.lastPayload ? srv.stats.lastPayload.toString('latin1') : '';
  ok('중계 서버의 방 이름은 무작위 값', topics.every((t) => /^jikimicam\/v1\/[0-9a-f]{32}$/.test(t)), topics.join(', '));
  ok('중계 서버를 지나는 내용은 암호문 (SDP·이름 노출 없음)', !/v=0|candidate|거실|probe|status|sdp/.test(plain + srv.stats.lastPayload?.toString('utf8')), `${srv.stats.published}개 쪽지, ${(srv.stats.bytes / 1024).toFixed(0)}KB`);

  const sizes = [...srv.stats.sizes].sort((a, b) => a - b);
  ok('쪽지 크기는 1KB 단위로만 보임 (길이로 내용 추측 방지)', sizes.every((n) => (n - 12 - 16) % 1024 === 0), sizes.join(', '));

  // ---------- 7. 화면 가리기 ----------
  await cam.getByRole('button', { name: '화면 가리기' }).click();
  await cam.waitForTimeout(300);
  await cam.screenshot({ path: path.join(OUT, '7-blackout.png') });
  await cam.locator('.blackout').dblclick();
  ok('화면 가리기 켜고 두 번 눌러 끄기', await cam.locator('.blackout').isHidden());

  // ---------- 8. 설정 화면 열고 닫기 (바꾼 값이 저장되는지) ----------
  await cam.getByRole('button', { name: '설정' }).click();
  await cam.getByLabel('카메라 이름').fill('현관');
  await cam.screenshot({ path: path.join(OUT, '8-cam-settings.png'), fullPage: false });
  await cam.getByRole('button', { name: '닫기' }).click();
  await cam.waitForFunction(() => document.querySelector('.cam-name')?.textContent === '현관', null, { timeout: 3000 });
  await view.waitForFunction(() => document.querySelector('.live-title p')?.textContent.length > 0, null, { timeout: 3000 });
  ok('카메라 설정 저장 (이름 바꾸기)', true);

  // ---------- 9. 나가기 ----------
  await view.getByRole('button', { name: '← 목록' }).click();
  await view.waitForSelector('.cam-row');
  await cam.waitForFunction(() => [...document.querySelectorAll('.facts dd')][0]?.textContent === '0명', null, { timeout: 8000 });
  ok('보는 폰이 나가면 카메라 보는 사람 0명', true);
} catch (e) {
  ok('예상치 못한 오류', false, e.message.split('\n')[0]);
} finally {
  const real = errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|stun/i.test(e));
  ok('페이지 오류 없음', real.length === 0, real.slice(0, 5).join(' | '));
  await browserCam.close();
  await browserView.close();
  await srv.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
}
