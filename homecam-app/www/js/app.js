// 시작점: 이 폰의 역할(카메라 / 보는 폰)에 맞는 화면을 연다.

import { load, update } from './settings.js';
import { h } from './util.js';
import { mountCamera } from './camera.js';
import { mountViewer } from './viewer.js';
import { onBack } from './native.js';

const root = document.getElementById('app');

function switchRole(role) {
  update((s) => (s.role = role));
  location.reload();
}

function unsupported() {
  const missing = [];
  if (!window.isSecureContext) missing.push('보안 연결(https)');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) missing.push('카메라');
  if (!window.RTCPeerConnection) missing.push('실시간 영상(WebRTC)');
  if (!window.crypto || !crypto.subtle) missing.push('암호화');
  if (!window.indexedDB) missing.push('저장소');
  return missing;
}

function chooser() {
  const pick = (role) => () => switchRole(role);
  root.replaceChildren(
    h(
      'section',
      { class: 'screen chooser' },
      h('div', { class: 'hero' }, h('span', { class: 'window big', 'aria-hidden': 'true' }, h('span', { class: 'lamp on' })), h('h1', { class: 'brand', text: '지킴이캠' })),
      h('p', { class: 'lead', text: '이 폰을 어떻게 쓸까요?' }),
      h(
        'div',
        { class: 'choices' },
        h(
          'button',
          { class: 'choice', onclick: pick('camera') },
          h('span', { class: 'choice-title', text: '카메라로 쓰기' }),
          h('span', { class: 'choice-text', text: '집에 두는 중고폰이에요. 충전기에 꽂고 화면이 켜진 채로 세워 두세요.' })
        ),
        h(
          'button',
          { class: 'choice', onclick: pick('viewer') },
          h('span', { class: 'choice-title', text: '보는 폰으로 쓰기' }),
          h('span', { class: 'choice-text', text: '내가 들고 다니는 폰이에요. 집 카메라를 보고 움직임 알림을 받아요.' })
        )
      ),
      h('p', { class: 'muted small', text: '회원가입도, 클라우드 저장도 없어요. 영상은 두 폰 사이에서만 암호화되어 오가고, 움직임 영상은 카메라 폰 안에만 저장돼요.' })
    )
  );
  onBack(() => false);
}

async function main() {
  const missing = unsupported();
  if (missing.length) {
    root.replaceChildren(
      h('section', { class: 'screen' }, h('h1', { class: 'brand', text: '지킴이캠' }), h('p', { class: 'lead', text: `이 폰(또는 브라우저)에서는 ${missing.join(', ')} 기능을 쓸 수 없어요.` }), h('p', { class: 'muted', text: 'Play 스토어에서 ‘Android System WebView’와 ‘Chrome’을 최신으로 업데이트한 뒤 다시 열어 보세요.' }))
    );
    return;
  }
  const s = load();
  try {
    if (s.role === 'camera') await mountCamera(root, { switchRole });
    else if (s.role === 'viewer') await mountViewer(root, { switchRole });
    else chooser();
  } catch (e) {
    console.error(e);
    root.replaceChildren(
      h('section', { class: 'screen' }, h('h1', { class: 'brand', text: '지킴이캠' }), h('p', { class: 'lead', text: '앱을 여는 중에 문제가 생겼어요.' }), h('p', { class: 'muted', text: String(e && e.message ? e.message : e) }), h('button', { class: 'btn', text: '처음 화면으로', onclick: () => switchRole(null) }))
    );
  }
}

main();
