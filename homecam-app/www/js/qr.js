// QR 코드 그리기/읽기 (라이브러리는 앱 안에 포함된 것만 사용)

import { loadScript } from './rtc.js';

export async function renderQr(text, px = 240) {
  await loadScript('vendor/qrcode.js');
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const scale = Math.max(2, Math.floor(px / (n + quiet * 2)));
  const size = (n + quiet * 2) * scale;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.className = 'qr';
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', '연결 QR 코드');
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) g.fillRect((col + quiet) * scale, (r + quiet) * scale, scale, scale);
  return c;
}

/** 카메라로 QR 읽기. stop() 으로 멈춤. 찾으면 onFound(text) */
export async function startScan(video, onFound) {
  await loadScript('vendor/jsQR.js');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 960 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = stream;
  video.muted = true;
  await video.play().catch(() => {});
  const c = document.createElement('canvas');
  const g = c.getContext('2d', { willReadFrequently: true });
  let stopped = false;
  const timer = setInterval(() => {
    if (stopped || video.readyState < 2 || !video.videoWidth) return;
    const w = Math.min(640, video.videoWidth);
    const hgt = Math.round((w * video.videoHeight) / video.videoWidth);
    c.width = w;
    c.height = hgt;
    g.drawImage(video, 0, 0, w, hgt);
    const img = g.getImageData(0, 0, w, hgt);
    const found = window.jsQR(img.data, w, hgt, { inversionAttempts: 'dontInvert' });
    if (found && found.data) onFound(found.data);
  }, 200);
  return function stop() {
    stopped = true;
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
}
