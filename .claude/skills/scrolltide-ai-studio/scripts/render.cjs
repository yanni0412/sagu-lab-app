#!/usr/bin/env node
/*
 * render.cjs — HTML 애니메이션을 프레임 단위로 찍어 MP4로 굽습니다 (Playwright + ffmpeg).
 *
 * seek 모드 (기본) — 페이지가 window.SHORT = { width, height, fps, duration, seek(t) } 를 제공
 *   node render.cjs short.html --out short.mp4 [--scale 0.5] [--fps 30] [--from 0] [--to 12]
 *
 * scroll 모드 — 페이지를 위에서 아래로 스크롤하며 녹화 (window.SCROLLTIDE.update() 가 있으면 매 프레임 호출)
 *   node render.cjs story.html --mode scroll --out story.mp4 [--seconds 24] [--width 1080 --height 1920]
 *                   [--css-width 405] [--hold 0.8]
 *
 * 공통 옵션
 *   --stills 1.5,4.7,7.3   영상 대신 그 시각(scroll 모드는 0~1 비율)의 PNG만 저장하고 끝 (--stills-dir DIR, 기본 ./stills)
 *   --audio bgm.mp3        배경음 합치기 (영상 길이에 맞춰 자름)
 *   --frames DIR           MP4 대신(또는 ffmpeg가 없을 때) PNG 프레임 저장
 *   --poster poster.png    대표 이미지 1장 저장 (--poster-at 초 또는 스크롤 비율)
 *   --crf 18               화질 (낮을수록 고화질, 18~23 권장)
 *   --root DIR             정적 서버 최상위 폴더 (기본: HTML 폴더)
 *
 * three.js 를 CDN(jsdelivr)에서 import 하는 페이지라도, 로컬에 node_modules/three 가 있으면
 * (현재 폴더·HTML 폴더·THREE_DIR 환경변수 순으로 찾음) 그 파일로 대신 응답해 오프라인에서도 동작합니다.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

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
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.hdr': 'application/octet-stream',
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

function findThree(starts) {
  for (const s of starts.filter(Boolean)) {
    if (fs.existsSync(path.join(s, 'build', 'three.module.js'))) return s; // THREE_DIR 가 패키지 폴더 자체인 경우
    let d = path.resolve(s);
    for (;;) {
      const cand = path.join(d, 'node_modules', 'three');
      if (fs.existsSync(path.join(cand, 'build', 'three.module.js'))) return cand;
      const up = path.dirname(d);
      if (up === d) break;
      d = up;
    }
  }
  return null;
}

function hasFfmpeg() {
  try { return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0; } catch (e) { return false; }
}

const easeInOutSine = (x) => -(Math.cos(Math.PI * x) - 1) / 2;

(async () => {
  const args = parseArgs(process.argv.slice(2));
  const target = args._[0];
  if (!target) {
    console.error('사용법: node render.cjs page.html --out out.mp4 [--mode seek|scroll] [--scale 0.5] [--audio bgm.mp3] [--frames DIR]');
    process.exit(1);
  }
  const mode = args.mode || 'seek';
  const [file, query] = target.split('?');
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) { console.error('파일이 없습니다: ' + abs); process.exit(1); }
  const root = path.resolve(args.root || path.dirname(abs));
  const server = await serve(root);
  const rel = path.relative(root, abs).split(path.sep).map(encodeURIComponent).join('/');
  const extra = mode === 'seek' ? 'render=1' : '';
  const qs = [query, extra].filter(Boolean).join('&');
  const url = `http://127.0.0.1:${server.address().port}/${rel}${qs ? '?' + qs : ''}`;

  const scale = +args.scale || 1;
  let outW = Math.round((+args.width || 1080) * scale);
  let outH = Math.round((+args.height || 1920) * scale);
  let viewport, dpr;
  if (mode === 'scroll') {
    const cssW = +args['css-width'] || 405;
    dpr = outW / cssW;
    viewport = { width: cssW, height: Math.round(outH / dpr) };
  } else {
    dpr = 1;
    viewport = { width: outW, height: outH };
  }

  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport, deviceScaleFactor: dpr });
  const problems = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });
  page.on('requestfailed', (r) => problems.push('requestfailed: ' + r.url() + ' ' + ((r.failure() || {}).errorText || '')));

  const threeDir = findThree([process.env.THREE_DIR, process.cwd(), path.dirname(abs), __dirname]);
  if (threeDir) {
    await page.route(/\/npm\/three@[^/]+\/[^?]+/, (route) => {
      const m = route.request().url().match(/\/npm\/three@[^/]+\/([^?#]+)/);
      const f = m && path.join(threeDir, m[1]);
      if (f && fs.existsSync(f)) route.fulfill({ path: f, contentType: 'text/javascript' });
      else route.continue();
    });
  }

  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 }).catch((e) => problems.push('goto: ' + e.message));
  await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  await page.waitForFunction(() => window.__ready === undefined || window.__ready === true, null, { timeout: 30000 })
    .catch(() => problems.push('window.__ready 가 30초 안에 true가 되지 않았습니다'));

  let fps = +args.fps || 30;
  let frames = [];
  if (mode === 'seek') {
    const meta = await page.evaluate(() => window.SHORT && { fps: window.SHORT.fps, duration: window.SHORT.duration, ok: typeof window.SHORT.seek === 'function' });
    if (!meta || !meta.ok) {
      console.error('window.SHORT.seek(t) 가 없습니다. seek 모드 페이지가 아니면 --mode scroll 을 쓰세요.');
      if (problems.length) console.error('⚠ 페이지 문제:\n  ' + problems.join('\n  '));
      await browser.close(); server.close(); process.exit(1);
    }
    fps = +args.fps || meta.fps || 30;
    const from = +args.from || 0;
    const to = args.to !== undefined ? +args.to : meta.duration;
    const n = Math.round((to - from) * fps);
    frames = Array.from({ length: n }, (_, i) => ({ t: from + i / fps }));
  } else {
    const seconds = +args.seconds || 20;
    const hold = args.hold !== undefined ? +args.hold : 0.8;
    const n = Math.round(seconds * fps);
    frames = Array.from({ length: n }, (_, i) => {
      const t = i / fps;
      const u = Math.min(1, Math.max(0, (t - hold) / Math.max(0.001, seconds - 2 * hold)));
      return { u: easeInOutSine(u) };
    });
  }

  async function shoot(f) {
    if (mode === 'seek') {
      await page.evaluate((t) => window.SHORT.seek(t), f.t);
    } else {
      await page.evaluate((u) => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo(0, Math.round(max * u));
        if (window.SCROLLTIDE && window.SCROLLTIDE.update) window.SCROLLTIDE.update();
      }, f.u);
    }
    return page.screenshot({ type: 'png' });
  }

  if (args.stills) {
    const dir = path.resolve(args['stills-dir'] || 'stills');
    fs.mkdirSync(dir, { recursive: true });
    for (const v of String(args.stills).split(',').map((x) => x.trim()).filter(Boolean)) {
      const buf = await shoot(mode === 'seek' ? { t: +v } : { u: +v });
      const f = path.join(dir, `still_${v}.png`);
      fs.writeFileSync(f, buf);
      console.log('still ' + f);
    }
    if (problems.length) console.error('⚠ 페이지 문제 ' + problems.length + '건:\n  ' + problems.join('\n  '));
    await browser.close();
    server.close();
    process.exit(problems.some((p) => p.startsWith('pageerror')) ? 2 : 0);
  }

  if (args.poster) {
    const at = args['poster-at'] !== undefined ? +args['poster-at'] : (mode === 'seek' ? frames[Math.floor(frames.length / 2)].t : 0.5);
    const buf = await shoot(mode === 'seek' ? { t: at } : { u: at });
    fs.writeFileSync(path.resolve(args.poster), buf);
    console.log('poster ' + path.resolve(args.poster));
  }

  const useFfmpeg = !args.frames && hasFfmpeg();
  if (!useFfmpeg && !args.frames) {
    console.error('ffmpeg를 찾지 못했습니다. 설치하거나(--frames DIR 로 PNG 프레임만 저장도 가능) 다시 실행하세요.');
    await browser.close(); server.close(); process.exit(1);
  }
  const out = path.resolve(args.out || (mode === 'seek' ? 'short.mp4' : 'scroll.mp4'));
  let ff = null;
  if (useFfmpeg) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const ffArgs = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-'];
    if (args.audio) ffArgs.push('-i', path.resolve(args.audio));
    ffArgs.push('-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', String(args.crf || 18), '-preset', 'medium');
    if (args.audio) ffArgs.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
    ffArgs.push('-movflags', '+faststart', out);
    ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
  } else {
    fs.mkdirSync(path.resolve(args.frames), { recursive: true });
  }

  const started = Date.now();
  for (let i = 0; i < frames.length; i++) {
    const buf = await shoot(frames[i]);
    if (ff) {
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    } else {
      fs.writeFileSync(path.join(path.resolve(args.frames), `frame_${String(i).padStart(5, '0')}.png`), buf);
    }
    if (i % fps === 0 || i === frames.length - 1) {
      const sec = (Date.now() - started) / 1000;
      process.stdout.write(`\r프레임 ${i + 1}/${frames.length}  (${sec.toFixed(0)}초 경과)`);
    }
  }
  process.stdout.write('\n');
  if (ff) {
    ff.stdin.end();
    const code = await new Promise((r) => ff.on('close', r));
    if (code !== 0) problems.push('ffmpeg 종료 코드 ' + code);
    else console.log(`saved ${out}  (${outW}x${outH}, ${fps}fps, ${(frames.length / fps).toFixed(1)}s)`);
  } else {
    console.log(`saved ${frames.length} frames → ${path.resolve(args.frames)}`);
  }
  if (problems.length) console.error('⚠ 페이지 문제 ' + problems.length + '건:\n  ' + problems.join('\n  '));
  await browser.close();
  server.close();
  process.exit(problems.some((p) => p.startsWith('pageerror') || p.startsWith('ffmpeg')) ? 2 : 0);
})();
