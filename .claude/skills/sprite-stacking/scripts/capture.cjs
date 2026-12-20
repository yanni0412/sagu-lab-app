#!/usr/bin/env node
/*
 * capture.cjs — 로컬 HTML을 Playwright Chromium으로 열어 PNG(또는 PDF)로 저장하고,
 *               페이지에서 난 오류(JS 에러, 실패한 요청)를 함께 보고합니다.
 *
 *   node capture.cjs page.html[?query] [--out shot.png] [--width 1280] [--height 800]
 *        [--scale 2] [--selector "#poster"] [--full] [--wait 300] [--scroll 0.5]
 *        [--pdf] [--root DIR]
 *
 *   --selector  그 요소만 잘라서 저장 (PDF면 그 요소 크기의 페이지)
 *   --scroll    0~1: 페이지를 그 비율만큼 스크롤한 뒤 찍기
 *   --pdf       PDF로 저장 (CSS @page 크기가 있으면 그걸 따름)
 *   --root      정적 서버의 최상위 폴더 (기본: HTML이 있는 폴더). ../ 경로를 쓰는 페이지라면 지정.
 *
 * 페이지가 window.__ready 를 쓰면 true가 될 때까지 기다립니다 (최대 15초).
 * JS 에러(pageerror)가 있으면 종료 코드 2로 끝납니다. 출력을 꼭 읽고 고치세요.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--')) {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) a[k.slice(2)] = true;
      else { a[k.slice(2)] = next; i++; }
    } else a._.push(k);
  }
  return a;
}

function loadPlaywright() {
  for (const name of ['playwright', 'playwright-core', '@playwright/test']) {
    try { return require(name); } catch (e) { /* next */ }
    try { return require(require.resolve(name, { paths: [process.cwd()] })); } catch (e) { /* next */ }
  }
  console.error('Playwright를 찾지 못했습니다. 설치: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.cjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
};

function serve(root) {
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { rel = '/'; }
    const file = path.join(root, path.normalize(rel).replace(/^[/\\]+/, ''));
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  const target = args._[0];
  if (!target) {
    console.error('사용법: node capture.cjs page.html[?query] [--out shot.png] [--width 1280] [--height 800] [--scale 2] [--selector CSS] [--full] [--scroll 0.5] [--pdf]');
    process.exit(1);
  }

  let url;
  let server = null;
  if (/^https?:\/\//.test(target)) {
    url = target;
  } else {
    const [file, query] = target.split('?');
    const abs = path.resolve(file);
    if (!fs.existsSync(abs)) { console.error('파일이 없습니다: ' + abs); process.exit(1); }
    const root = path.resolve(args.root || path.dirname(abs));
    server = await serve(root);
    const rel = path.relative(root, abs).split(path.sep).map(encodeURIComponent).join('/');
    url = `http://127.0.0.1:${server.address().port}/${rel}${query ? '?' + query : ''}`;
  }

  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const width = +args.width || 1280;
  const height = +args.height || 800;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: +args.scale || 1 });

  const problems = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });
  page.on('requestfailed', (r) => problems.push('requestfailed: ' + r.url() + ' ' + ((r.failure() || {}).errorText || '')));

  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => problems.push('goto: ' + e.message));
  await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  await page.waitForFunction(() => window.__ready === undefined || window.__ready === true, null, { timeout: 15000 })
    .catch(() => problems.push('window.__ready 가 15초 안에 true가 되지 않았습니다'));

  if (args.scroll !== undefined && args.scroll !== true) {
    await page.evaluate((f) => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, max * f);
      if (window.SCROLLTIDE && window.SCROLLTIDE.update) window.SCROLLTIDE.update();
    }, +args.scroll);
  }
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(+args.wait || 200);

  const out = path.resolve(args.out || (args.pdf ? 'capture.pdf' : 'capture.png'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const el = args.selector ? await page.$(args.selector) : null;
  if (args.selector && !el) problems.push('selector를 찾지 못함: ' + args.selector);

  if (args.pdf) {
    const opts = { path: out, printBackground: true, preferCSSPageSize: true };
    if (el) {
      const box = await el.boundingBox();
      opts.width = Math.ceil(box.width) + 'px';
      opts.height = Math.ceil(box.height) + 'px';
    }
    await page.pdf(opts);
  } else if (el) {
    await el.screenshot({ path: out });
  } else {
    await page.screenshot({ path: out, fullPage: !!args.full });
  }
  console.log('saved ' + out);

  if (problems.length) console.error('⚠ 페이지 문제 ' + problems.length + '건:\n  ' + problems.join('\n  '));
  await browser.close();
  if (server) server.close();
  process.exit(problems.some((p) => p.startsWith('pageerror')) ? 2 : 0);
})();
