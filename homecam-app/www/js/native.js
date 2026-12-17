// 안드로이드 앱 기능 연결 (화면 켜두기, 밝기, 다운로드 폴더 저장, 뒤로 가기)
// 브라우저에서 열었을 때는 웹 표준 기능으로 대신한다.

import { b64 } from './util.js';

export const isNative = !!(window.Capacitor && window.Capacitor.nativePromise && window.androidBridge);
const N = (method, opts) => window.Capacitor.nativePromise('JikimiNative', method, opts || {});

let wakeLock = null;
let wantAwake = false;

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch {
    /* 지원 안 함 */
  }
}

document.addEventListener('visibilitychange', () => {
  if (wantAwake && !wakeLock && document.visibilityState === 'visible') requestWakeLock();
});

/** 화면이 꺼지지 않게 (카메라 폰 필수) */
export async function keepAwake(on) {
  wantAwake = on;
  if (isNative) {
    try {
      await N('keepAwake', { on });
      return;
    } catch {
      /* 아래 웹 방식으로 */
    }
  }
  if (on) await requestWakeLock();
  else if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

/** 화면 밝기 0~1, -1 이면 시스템 기본으로 되돌림 (발열·배터리 보호) */
export async function setBrightness(value) {
  if (!isNative) return;
  try {
    await N('brightness', { value });
  } catch {
    /* 무시 */
  }
}

/** 파일을 폰의 '다운로드/JikimiCam' 폴더에 저장 */
export async function saveFile(blob, name, mime) {
  if (isNative) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const step = 512 * 1024;
    for (let i = 0; i < buf.length || i === 0; i += step) {
      await N('writeChunk', { name, data: b64(buf.subarray(i, i + step)), append: i > 0 });
      if (buf.length === 0) break;
    }
    const r = await N('saveToDownloads', { name, mime });
    return r && r.location ? r.location : '다운로드/JikimiCam';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return '다운로드 폴더';
}

// ---------- 재부팅 후 자동 시작 (앱에서만) ----------

async function tryN(method, opts) {
  if (!isNative) return null;
  try {
    return await N(method, opts);
  } catch {
    return null;
  }
}

/** armed=true: 지금 지켜보는 중 → 폰이 다시 켜지면 앱을 연다 */
export const setAutoStart = (armed) => tryN('setAutoStart', { armed: !!armed });
/** {armed, overlayNeeded, overlayGranted, batteryIgnored, sdk} 또는 브라우저면 null */
export const autoStartStatus = () => tryN('autoStartStatus');
/** {fromBoot, blockedOnBoot} — 한 번 읽으면 지워진다 */
export const launchInfo = () => tryN('launchInfo');
export const openOverlaySettings = () => tryN('openOverlaySettings');
export const openBatterySettings = () => tryN('openBatterySettings');
/** {sdk, release, packageName, versionName}: 이 폰이 실제로 쓰는 WebView (브라우저에서는 null) */
export const webViewInfo = () => tryN('webViewInfo');
/** 지금 WebView 를 맡은 앱(안드로이드 7~9: Chrome, 10+: Android System WebView)의 Play 스토어 화면 */
export const openWebViewStore = () => tryN('openWebViewStore');

/** 안드로이드 뒤로 가기: 처리했으면 true 를 돌려주면 앱이 닫히지 않는다 */
export function onBack(fn) {
  window.__jikimiBack = () => {
    try {
      return !!fn();
    } catch {
      return false;
    }
  };
}
