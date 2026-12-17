// 이 폰이 실제로 쓰는 WebView(앱 화면을 그리는 엔진)가 무엇이고, 최신인지 알려 준다.
//
// 누가 WebView 를 맡나 (Chromium 문서 기준):
//  - 안드로이드 7~9: Chrome 앱 (com.android.chrome). 그래서 Play 스토어에서 'webview'로 찾아도 안 나온다.
//  - 안드로이드 10 이상: Android System WebView 앱 (com.google.android.webview)
import { h } from './util.js';
import { webViewInfo, openWebViewStore } from './native.js';

/**
 * 지킴이캠이 쓰는 기능 중 가장 새 것 기준의 최소 버전 (크롬 큰 버전):
 *   CSS aspect-ratio 88, CSS inset 87 (화면 가리기), flex gap 84,
 *   Blob.arrayBuffer 76 (영상 보내기), WebRTC unified plan 72
 * capacitor.config.json 의 android.minWebViewVersion 과 같게 둔다. 이보다 낮으면 webview.html 이 뜬다.
 */
export const MIN_WEBVIEW = 88;

/** 안드로이드 버전별로 받을 수 있는 마지막 큰 버전. 그 뒤로는 보안 업데이트가 없다. */
const FINAL = [
  { maxSdk: 25, major: 119, android: '7' },
  { maxSdk: 28, major: 138, android: '8·9' },
];

const NAMES = {
  'com.android.chrome': 'Chrome',
  'com.chrome.beta': 'Chrome Beta',
  'com.chrome.dev': 'Chrome Dev',
  'com.chrome.canary': 'Chrome Canary',
  'com.google.android.webview': 'Android System WebView',
  'com.google.android.webview.beta': 'Android System WebView Beta',
  'com.google.android.webview.dev': 'Android System WebView Dev',
  'com.google.android.webview.canary': 'Android System WebView Canary',
};

/** 안드로이드 보안 패치가 이보다 오래되면 '업데이트 끊긴 폰'으로 보고 격리 방법을 안내 */
const STALE_PATCH_YEARS = 2;

/** 보안 패치 날짜(YYYY-MM-DD)가 몇 년 전인지 (모르면 null) */
export function patchAgeYears(patch, now = Date.now()) {
  const t = Date.parse(patch || '');
  if (!t) return null;
  return (now - t) / (365.25 * 86400000);
}

/** 사용자 에이전트 글자에서 크롬 버전 (예: 138.0.7204.179) */
export function uaChromeVersion(ua = navigator.userAgent) {
  const m = /Chrome\/([\d.]+)/.exec(ua || '');
  return m ? m[1] : '';
}

/**
 * info: 네이티브 webViewInfo() 결과 {sdk, release, packageName, versionName} 또는 null(브라우저)
 * 돌려주는 값: { name, version, major, lines: [[글, class]], store }
 */
export function describeWebView(info, ua = navigator.userAgent) {
  const version = (info && info.versionName) || uaChromeVersion(ua);
  const major = parseInt(version, 10) || 0;
  if (!info) {
    return {
      name: 'Chrome',
      version,
      major,
      store: false,
      lines: [
        [`브라우저에서 실행 중: Chrome ${version || '(알 수 없음)'}`, 'status-line'],
        ['안드로이드 앱으로 설치하면 그 폰의 WebView로 동작해요.', 'help'],
      ],
    };
  }
  const pkg = info.packageName || '';
  const name = NAMES[pkg] || pkg || 'WebView';
  const sdk = info.sdk || 0;
  const fin = FINAL.find((f) => sdk && sdk <= f.maxSdk);
  const lines = [];
  const age = patchAgeYears(info.securityPatch);
  if (info.release || info.securityPatch) {
    const ageText = age === null ? '' : age < 1 ? ' (1년 안)' : ` (${Math.floor(age)}년 전)`;
    const stale = age !== null && age >= STALE_PATCH_YEARS;
    lines.push([`안드로이드 ${info.release || '?'} · 보안 패치 ${info.securityPatch || '알 수 없음'}${ageText}`, `status-line ${stale ? 'warn' : ''}`.trim()]);
    if (stale) {
      lines.push([
        '보안 업데이트가 끊긴 폰이에요. 카메라 전용으로만 쓰고(인터넷 서핑·다른 앱·계정 금지), 블루투스·NFC는 끄고, 가능하면 공유기의 게스트 와이파이에 연결하세요. 그러면 혹시 털려도 집의 다른 기기로 넘어가지 못해요.',
        'help',
      ]);
    }
  }
  lines.push([`WebView: ${name} ${version || '(버전 알 수 없음)'}`, 'status-line']);

  if (major && major < MIN_WEBVIEW) {
    lines.push([`너무 오래됐어요. 지킴이캠은 ${MIN_WEBVIEW} 이상이 필요해요. 아래 버튼으로 ‘${name}’ 앱을 업데이트해 주세요.`, 'status-line bad']);
  } else if (fin && major >= fin.major) {
    lines.push([`안드로이드 ${fin.android} 폰이 받을 수 있는 마지막 버전(${fin.major})이에요. 더 이상 보안 업데이트가 없으니 카메라 전용으로만 쓰세요.`, 'status-line warn']);
  } else if (fin) {
    lines.push([`최신이 아니에요. Play 스토어에서 업데이트하면 ${fin.major}까지 올라가요. 업데이트가 안 되는 폰도 있는데, 그래도 지킴이캠은 이대로 돌아가요.`, 'status-line warn']);
  } else {
    lines.push(['Play 스토어에서 계속 업데이트를 받는 버전이에요. 자동 업데이트가 켜져 있는지 가끔 확인해 주세요.', 'status-line good']);
  }

  if (sdk && sdk <= 28 && pkg.startsWith('com.android.chrome')) {
    lines.push([
      '안드로이드 7~9에서는 Chrome 앱이 WebView 역할을 해요. 그래서 Play 스토어에서 ‘webview’로 찾으면 안 나와요. ‘Chrome’을 업데이트하고, Chrome을 지우거나 ‘사용 안 함’으로 바꾸지 마세요 (그러면 공장에서 나온 오래된 WebView로 돌아가요).',
      'help',
    ]);
  } else if (pkg) {
    lines.push([`Play 스토어에서 ‘${name}’ 앱을 업데이트하면 돼요.`, 'help']);
  }
  lines.push(['이름이 비슷한 다른 회사 앱(WebView Test, Webview Kiosk 같은 것)은 설치하지 마세요. 아무 도움이 안 돼요.', 'help']);
  return { name, version, major, lines, store: true };
}

/** 설정 화면에 넣는 칸. 정보는 조금 뒤에 채워진다. */
export function webViewSection() {
  const box = h('div', { class: 'stack webview-info' }, h('h3', { text: '이 폰의 안드로이드와 WebView' }));
  webViewInfo().then((info) => {
    const d = describeWebView(info);
    for (const [text, cls] of d.lines) box.append(h('p', { class: cls, text }));
    if (d.store) box.append(h('button', { class: 'btn small', text: `Play 스토어에서 ‘${d.name}’ 열기`, onclick: () => openWebViewStore() }));
  });
  return box;
}
