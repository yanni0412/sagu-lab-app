// 공통 도우미: DOM 만들기, base64url, 시간/용량 표시, 토스트 알림
// 화면에 글자를 넣을 때는 언제나 textContent 를 쓴다 (innerHTML 금지 → 스크립트 주입 방지)

// 오래된 폰의 WebView(크롬 86 미만)용 보충
if (!Element.prototype.replaceChildren) {
  Element.prototype.replaceChildren = function (...nodes) {
    while (this.firstChild) this.removeChild(this.firstChild);
    this.append(...nodes);
  };
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** h('button', {class:'btn', onclick: fn, text:'확인'}, child...) */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function randBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

export function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randHex(n) {
  return toHex(randBytes(n));
}

export function b64u(bytes) {
  let s = '';
  const a = new Uint8Array(bytes);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64u(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 일반 base64 (네이티브 파일 저장용) */
export function b64(bytes) {
  let s = '';
  const a = new Uint8Array(bytes);
  const step = 0x8000;
  for (let i = 0; i < a.length; i += step) s += String.fromCharCode.apply(null, a.subarray(i, i + step));
  return btoa(s);
}

const pad2 = (n) => String(n).padStart(2, '0');

export function fmtClock(ts = Date.now()) {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function fmtWhen(ts) {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  if (sameDay) return `오늘 ${time}`;
  if (d.toDateString() === y.toDateString()) return `어제 ${time}`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${time}`;
}

export function fmtAgo(ts) {
  if (!ts) return '';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

export function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60);
  return m ? `${m}분 ${sec % 60}초` : `${sec}초`;
}

export function fmtBytes(n) {
  if (!n) return '0MB';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))}KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)}MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)}GB`;
}

let toastTimer = null;
export function toast(msg, kind = '') {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(el);
  }
  el.textContent = msg;
  el.className = `show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = ''), kind === 'alarm' ? 6000 : 3200);
}

export function vibrate(pattern) {
  try {
    navigator.vibrate && navigator.vibrate(pattern);
  } catch {
    /* 진동 미지원 */
  }
}

/** 화면 하단에서 올라오는 시트. 닫기 함수를 돌려준다. */
export function sheet(title, body, { onClose } = {}) {
  const wrap = h('div', { class: 'sheet-wrap', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.remove();
    sheetStack.splice(sheetStack.indexOf(close), 1);
    onClose && onClose();
  };
  const panel = h(
    'div',
    { class: 'sheet', tabindex: '-1' },
    h('div', { class: 'sheet-head' }, h('h2', { text: title }), h('button', { class: 'icon-btn', 'aria-label': '닫기', text: '✕', onclick: close })),
    body
  );
  wrap.append(panel);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) close();
  });
  document.body.append(wrap);
  sheetStack.push(close);
  panel.focus({ preventScroll: true }); // 입력칸에 바로 초점을 주면 키보드가 튀어나와서 시트 자체에 준다
  return close;
}

export const sheetStack = [];

export function confirmSheet(title, message, okText, { danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      close();
      resolve(v);
    };
    const body = h(
      'div',
      {},
      h('p', { class: 'sheet-text', text: message }),
      h(
        'div',
        { class: 'row-btns' },
        h('button', { class: 'btn ghost', text: '취소', onclick: () => finish(false) }),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, text: okText, onclick: () => finish(true) })
      )
    );
    const close = sheet(title, body, { onClose: () => finish(false) });
  });
}

export function settle(promise, ms, fallback) {
  return Promise.race([promise, sleep(ms).then(() => fallback)]);
}
