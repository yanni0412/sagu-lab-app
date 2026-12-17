// 보는 폰 모드: 내 폰에서 실행. 짝지은 카메라 목록, 실시간 보기, 움직임 영상 보기.

import { h, toast, sheet, sheetStack, confirmSheet, fmtWhen, fmtAgo, fmtDur, fmtBytes, randHex, vibrate, sleep } from './util.js';
import { load, update, iceServers } from './settings.js';
import { decodePairing, deriveChannel } from './crypto.js';
import { Hub, DEFAULT_RELAYS } from './relay.js';
import { isAllowedRelay } from './mqtt.js';
import { dcSend, BlobReceiver } from './rtc.js';
import { startScan } from './qr.js';
import { saveFile, onBack, keepAwake } from './native.js';
import { webViewSection } from './webview.js';

const EVENT_TEXT = {
  motion: '움직임이 보였어요',
  clip: '움직임 영상이 저장됐어요',
  'power-off': '전원이 끊겼어요',
  'power-on': '전원이 다시 들어왔어요',
  'battery-low': '배터리가 얼마 안 남았어요',
  restarted: '카메라 폰이 다시 켜져서 자동으로 시작했어요',
  test: '시험 알림',
};

const EVENT_LABEL = {
  motion: '마지막 움직임',
  clip: '마지막 녹화',
  'power-off': '전원 끊김',
  'power-on': '전원 다시 들어옴',
  'battery-low': '배터리 부족',
  restarted: '자동 재시작',
  test: '시험 알림',
};

export async function mountViewer(root, { switchRole }) {
  let s = load();
  const selfId = 'view-' + randHex(6);
  const hubs = new Map();
  const cams = new Map(); // secret → runtime {conf, ch, safety, status, lastSeen, lastEvent}
  let live = null; // 지금 보고 있는 화면 상태

  function hubFor(relays) {
    const list = (relays && relays.length ? relays : s.relays && s.relays.length ? s.relays : DEFAULT_RELAYS).filter(isAllowedRelay);
    const key = list.join(' ');
    if (!hubs.has(key)) {
      let wasUp = 0;
      const hub = new Hub(list, {
        onState: (up) => {
          if (up > wasUp) setTimeout(probeAll, 400); // 중계 서버에 새로 붙으면 카메라 상태를 다시 물어봄
          wasUp = up;
          renderList();
        },
      });
      hubs.set(key, hub);
    }
    return hubs.get(key);
  }

  async function attach(conf) {
    if (cams.has(conf.secret)) return cams.get(conf.secret);
    const hub = hubFor(conf.relays);
    const ch = await hub.join(conf.secret, selfId);
    const rt = { conf, ch, hub, safety: ch.safety, status: null, lastSeen: 0, lastEvent: null };
    cams.set(conf.secret, rt);
    ch.on((m) => onCamMessage(rt, m));
    return rt;
  }

  function onCamMessage(rt, m) {
    if (m.t === 'status') {
      rt.status = m;
      rt.lastSeen = Date.now();
      if (m.lastEvent && (!rt.lastEvent || m.lastEvent.at > rt.lastEvent.at)) rt.lastEvent = m.lastEvent;
      renderList();
      if (live && live.rt === rt && !live.connected) live.setStatus(m);
    } else if (m.t === 'event') {
      rt.lastSeen = Date.now();
      rt.lastEvent = { kind: m.kind, at: m.at, text: m.text };
      if (m.kind !== 'clip') {
        toast(`${rt.conf.name}: ${m.text || EVENT_TEXT[m.kind] || '알림'}`, 'alarm');
        vibrate(m.kind === 'motion' ? [120, 80, 120] : [400, 150, 400]);
      }
      renderList();
      if (live && live.rt === rt && m.kind === 'clip') live.refreshClips();
    }
  }

  function probeAll() {
    for (const rt of cams.values()) rt.ch.send({ t: 'probe' });
  }

  // ---------- 목록 화면 ----------
  const listEl = h('div', { class: 'cam-list' });
  const relayEl = h('p', { class: 'muted small' });
  const listScreen = h(
    'section',
    { class: 'screen viewer' },
    h(
      'header',
      { class: 'topbar' },
      h('div', {}, h('h1', { class: 'brand', text: '지킴이캠' }), h('p', { class: 'muted', text: '우리집 카메라' })),
      h('button', { class: 'btn primary small', text: '카메라 추가', onclick: showAdd })
    ),
    listEl,
    h('footer', { class: 'list-foot' }, relayEl, h('button', { class: 'btn ghost small', text: '설정', onclick: showSettings }))
  );
  const liveHost = h('div', {});
  root.replaceChildren(listScreen, liveHost);

  function onlineState(rt) {
    if (!rt.lastSeen) return { cls: 'unknown', text: '확인 중' };
    if (Date.now() - rt.lastSeen < 75000 && rt.status && rt.status.watching !== false) return { cls: 'on', text: '켜져 있음' };
    return { cls: 'off', text: '응답 없음' };
  }

  function renderList() {
    if (live) return;
    const confs = s.viewer.cams;
    if (!confs.length) {
      listEl.replaceChildren(
        h(
          'div',
          { class: 'empty' },
          h('p', { class: 'lead', text: '아직 연결된 카메라가 없어요.' }),
          h(
            'ol',
            { class: 'steps' },
            h('li', { text: '집에 둘 폰에 지킴이캠을 깔고 ‘카메라로 쓰기’를 고르세요.' }),
            h('li', { text: '그 폰에서 ‘연결 코드 보기’를 누르세요.' }),
            h('li', { text: '이 폰에서 ‘카메라 추가’를 눌러 QR을 비추세요.' })
          )
        )
      );
    } else {
      listEl.replaceChildren(
        ...confs.map((conf) => {
          const rt = cams.get(conf.secret);
          const st = rt ? onlineState(rt) : { cls: 'unknown', text: '확인 중' };
          const b = rt && rt.status && rt.status.battery;
          const ev = rt && rt.lastEvent;
          return h(
            'article',
            { class: `cam-row ${st.cls}` },
            h(
              'button',
              { class: 'cam-open', onclick: () => openLive(conf.secret), 'aria-label': `${conf.name} 실시간 보기` },
              h('span', { class: 'window', 'aria-hidden': 'true' }, h('span', { class: `lamp ${st.cls === 'on' ? 'on' : ''}` })),
              h(
                'span',
                { class: 'cam-info' },
                h('span', { class: 'cam-title', text: conf.name }),
                h('span', { class: `cam-sub ${st.cls}`, text: st.text + (b ? `, 배터리 ${Math.round(b.level * 100)}%${b.charging ? '' : ' (충전 안 됨)'}` : '') }),
                ev ? h('span', { class: 'cam-sub', text: `${EVENT_LABEL[ev.kind] || '마지막 알림'} ${fmtAgo(ev.at)}` }) : null
              )
            ),
            h('button', { class: 'icon-btn', 'aria-label': `${conf.name} 관리`, text: '⋯', onclick: () => manageCam(conf.secret) })
          );
        })
      );
    }
    const upAll = [...hubs.values()].reduce((a, hb) => a + hb.upCount(), 0);
    const totalAll = [...hubs.values()].reduce((a, hb) => a + hb.conns.length, 0);
    relayEl.textContent = totalAll ? `중계 서버 ${upAll}/${totalAll}곳 연결됨` : '';
  }

  // ---------- 카메라 추가 ----------
  function showAdd() {
    const video = h('video', { class: 'scan-video', playsinline: true, muted: true, autoplay: true, 'aria-label': 'QR 찍는 화면' });
    const ta = h('textarea', { rows: '3', placeholder: 'jikimicam:1?k=… 로 시작하는 글자', 'aria-label': '연결 코드 붙여넣기' });
    let stopScan = null;
    const scanBtn = h('button', {
      class: 'btn primary',
      text: 'QR 찍기',
      onclick: async () => {
        if (stopScan) return;
        try {
          video.hidden = false;
          stopScan = await startScan(video, async (text) => {
            const p = decodePairing(text);
            if (!p) return;
            stopScan && stopScan();
            stopScan = null;
            await addCam(p);
            close();
          });
          scanBtn.textContent = 'QR을 화면 가운데에 비춰 주세요';
        } catch {
          video.hidden = true;
          toast('카메라를 켜지 못했어요. 아래에 글자로 붙여넣어도 돼요.', 'bad');
        }
      },
    });
    video.hidden = true;
    const close = sheet(
      '카메라 추가',
      h(
        'div',
        { class: 'form' },
        h('p', { class: 'sheet-text', text: '집에 둔 폰에서 ‘연결 코드 보기’를 누른 뒤 그 QR을 찍어 주세요.' }),
        scanBtn,
        video,
        h('details', {}, h('summary', { text: 'QR 대신 글자로 넣기' }), ta,
          h('button', {
            class: 'btn small',
            text: '추가',
            onclick: async () => {
              const p = decodePairing(ta.value);
              if (!p) return toast('연결 코드가 올바르지 않아요. 처음부터 끝까지 다 복사했는지 확인해 주세요.', 'bad');
              ta.value = '';
              await addCam(p);
              close();
            },
          }))
      ),
      { onClose: () => stopScan && stopScan() }
    );
  }

  async function addCam(p) {
    if (s.viewer.cams.some((c) => c.secret === p.secret)) {
      toast('이미 추가된 카메라예요');
      return;
    }
    s = update((x) => x.viewer.cams.push({ secret: p.secret, name: p.name, relays: p.relays, addedAt: Date.now() }));
    const d = await deriveChannel(p.secret);
    const rt = await attach(s.viewer.cams[s.viewer.cams.length - 1]);
    renderList();
    rt.ch.send({ t: 'probe' });
    vibrate(60);
    toast(`‘${p.name}’ 추가 완료. 안전 코드 ${d.safety}가 카메라 폰과 같은지 확인하세요.`);
  }

  function manageCam(secret) {
    const conf = s.viewer.cams.find((c) => c.secret === secret);
    const rt = cams.get(secret);
    if (!conf) return;
    const nameIn = h('input', { type: 'text', maxlength: '20', value: conf.name, 'aria-label': '이 폰에서 부를 이름' });
    const close = sheet(
      conf.name,
      h(
        'div',
        { class: 'form' },
        h('label', { class: 'field' }, h('span', { class: 'label', text: '이 폰에서 부를 이름' }), nameIn),
        h('p', { class: 'safety' }, '안전 코드 ', h('strong', { text: rt ? rt.safety : '-' })),
        h('p', { class: 'muted', text: '카메라 폰의 안전 코드와 같아야 해요. 다르면 다른 카메라이니 지우고 다시 추가하세요.' }),
        h('button', {
          class: 'btn danger',
          text: '이 카메라 지우기',
          onclick: async () => {
            if (!(await confirmSheet('카메라 지우기', `‘${conf.name}’를 이 폰에서 지울까요? 카메라 폰에 저장된 영상은 지워지지 않아요.`, '지우기', { danger: true }))) return;
            s = update((x) => (x.viewer.cams = x.viewer.cams.filter((c) => c.secret !== secret)));
            if (rt) {
              rt.ch.leave();
              cams.delete(secret);
            }
            close();
            renderList();
          },
        })
      ),
      {
        onClose: () => {
          const v = nameIn.value.trim().slice(0, 20);
          if (v && v !== conf.name) {
            s = update((x) => {
              const c = x.viewer.cams.find((cc) => cc.secret === secret);
              if (c) c.name = v;
            });
            if (rt) rt.conf = s.viewer.cams.find((c) => c.secret === secret);
            renderList();
          }
        },
      }
    );
  }

  // ---------- 설정 ----------
  function showSettings() {
    const turnUrl = h('input', { type: 'text', value: s.turn.url, placeholder: 'turns:turn.example.com:443', 'aria-label': 'TURN 주소' });
    const turnUser = h('input', { type: 'text', value: s.turn.user, 'aria-label': 'TURN 사용자' });
    const turnPass = h('input', { type: 'password', value: s.turn.pass, 'aria-label': 'TURN 비밀번호' });
    sheet(
      '보는 폰 설정',
      h(
        'div',
        { class: 'form' },
        h('h3', { text: '고급: 밖에서 연결이 잘 안 될 때' }),
        h('p', { class: 'muted', text: '같은 와이파이에서는 되는데 LTE·5G에서 안 되면, 두 폰에 Tailscale을 깔거나 TURN 서버를 넣어 보세요. TURN 서버는 암호화된 영상 조각을 나르기만 하고 내용은 볼 수 없어요.' }),
        h('label', { class: 'field' }, h('span', { class: 'label', text: 'TURN 주소' }), turnUrl),
        h('label', { class: 'field' }, h('span', { class: 'label', text: 'TURN 사용자 이름' }), turnUser),
        h('label', { class: 'field' }, h('span', { class: 'label', text: 'TURN 비밀번호' }), turnPass),
        h('button', {
          class: 'btn',
          text: '저장하고 다시 시작',
          onclick: () => {
            update((x) => (x.turn = { url: turnUrl.value.trim(), user: turnUser.value.trim(), pass: turnPass.value }));
            location.reload();
          },
        }),
        webViewSection(),
        h('h3', { text: '역할' }),
        h('button', {
          class: 'btn ghost',
          text: '이 폰을 카메라로 바꾸기',
          onclick: async () => {
            if (!(await confirmSheet('역할 바꾸기', '이 폰을 집에 두는 카메라로 바꿔요. 추가해 둔 카메라 목록은 남아 있어요.', '바꾸기'))) return;
            switchRole('camera');
          },
        })
      )
    );
  }

  // ---------- 실시간 보기 ----------
  async function openLive(secret) {
    const conf = s.viewer.cams.find((c) => c.secret === secret);
    const rt = cams.get(secret) || (conf && (await attach(conf)));
    if (!rt) return;
    if (live) live.close();
    live = createLive(rt);
    listScreen.hidden = true;
    liveHost.replaceChildren(live.el);
    history.pushState({ live: true }, '');
    keepAwake(true);
    live.connect();
  }

  function closeLive() {
    if (!live) return;
    live.close();
    live = null;
    liveHost.replaceChildren();
    listScreen.hidden = false;
    keepAwake(false);
    renderList();
    probeAll();
  }

  window.addEventListener('popstate', () => {
    if (live) closeLive();
  });

  function createLive(rt) {
    const video = h('video', { class: 'live-video', playsinline: true, autoplay: true, muted: true, 'aria-label': `${rt.conf.name} 실시간 영상` });
    video.muted = true;
    const overlay = h('div', { class: 'live-overlay' }, h('p', { text: '연결하는 중…' }));
    const subEl = h('p', { class: 'muted small' });
    const clipList = h('ol', { class: 'clips' });
    const btn = (text, onclick, extra = {}) => h('button', { class: 'ctl', text, onclick, ...extra });
    const bSound = btn('소리 켜기', () => {
      video.muted = !video.muted;
      bSound.textContent = video.muted ? '소리 켜기' : '소리 끄기';
      bSound.setAttribute('aria-pressed', String(!video.muted));
    }, { disabled: true });
    const bFlip = btn('카메라 전환', () => dcSend(st.dc, { op: 'flip' }));
    const bTorch = btn('플래시', () => dcSend(st.dc, { op: 'torch', on: !(st.status && st.status.torch) }));
    const bBright = btn('밝게 보기', () => {
      video.classList.toggle('boost');
      bBright.setAttribute('aria-pressed', String(video.classList.contains('boost')));
    }, { 'aria-pressed': 'false' });
    const bSnap = btn('사진 저장', snapshot);
    const bSiren = btn('사이렌', async () => {
      if (st.status && st.status.siren) return dcSend(st.dc, { op: 'siren', on: false });
      if (await confirmSheet('사이렌 울리기', '집에 있는 카메라 폰에서 큰 경보음이 30초 동안 울려요. 집에 사람이 있다면 놀랄 수 있어요.', '울리기', { danger: true })) {
        dcSend(st.dc, { op: 'siren', on: true });
      }
    }, { class: 'ctl danger' });
    const motionChk = h('input', { type: 'checkbox', role: 'switch', 'aria-label': '움직임 감지' });
    motionChk.addEventListener('change', () => dcSend(st.dc, { op: 'motion', on: motionChk.checked }));
    const controls = [bFlip, bTorch, bBright, bSnap, bSiren];
    controls.forEach((b) => (b.disabled = true));

    const el = h(
      'section',
      { class: 'screen live' },
      h(
        'header',
        { class: 'topbar' },
        h('button', { class: 'btn ghost small', text: '← 목록', onclick: () => history.back() }),
        h('div', { class: 'live-title' }, h('h1', { text: rt.conf.name }), subEl)
      ),
      h('div', { class: 'stage' }, video, overlay),
      h('div', { class: 'ctl-row' }, bSound, bFlip, bTorch, bBright, bSnap, bSiren),
      h('label', { class: 'toggle' }, h('span', { text: '움직임 감지와 녹화' }), motionChk),
      h('div', { class: 'clips-head' }, h('h2', { text: '움직임 영상' }), h('button', { class: 'btn ghost small', text: '새로고침', onclick: () => refreshClips() })),
      clipList,
      h('p', { class: 'safety' }, '안전 코드 ', h('strong', { text: rt.safety }))
    );

    const st = {
      rt,
      el,
      pc: null,
      dc: null,
      sid: null,
      connected: false,
      closed: false,
      status: null,
      remote: null,
      receiver: new BlobReceiver(),
      blobs: new Map(),
      unsub: null,
      timers: [],
    };

    function setOverlay(text, { retry = false, help = '' } = {}) {
      overlay.hidden = !text;
      if (!text) return;
      overlay.replaceChildren(
        h('p', { text }),
        help ? h('p', { class: 'muted small', text: help }) : null,
        retry ? h('button', { class: 'btn primary small', text: '다시 연결', onclick: () => connect() }) : null
      );
    }

    function setStatus(m) {
      st.status = m;
      const b = m.battery;
      const parts = [];
      if (m.watching === false) parts.push('카메라가 꺼져 있어요');
      if (b) parts.push(`배터리 ${Math.round(b.level * 100)}%${b.charging ? ' 충전 중' : ' 충전 안 됨'}`);
      if (m.viewers) parts.push(`${m.viewers}명 보는 중`);
      if (m.recording) parts.push('녹화 중');
      subEl.textContent = parts.join(', ');
      motionChk.checked = !!m.motion;
      bTorch.setAttribute('aria-pressed', String(!!m.torch));
      bTorch.hidden = !m.torchAvail;
      bSiren.textContent = m.siren ? '사이렌 끄기' : '사이렌';
      bSiren.setAttribute('aria-pressed', String(!!m.siren));
    }

    function teardown() {
      st.timers.forEach(clearTimeout);
      st.timers = [];
      if (st.unsub) st.unsub();
      st.unsub = null;
      if (st.pc) {
        if (st.sid) rt.ch.send({ t: 'bye', sid: st.sid });
        try {
          st.pc.close();
        } catch {
          /* 이미 닫힘 */
        }
      }
      st.receiver.failAll(new Error('연결이 끊겼어요'));
      st.pc = null;
      st.dc = null;
      st.connected = false;
      controls.forEach((b) => (b.disabled = true));
    }

    async function connect() {
      teardown();
      if (st.closed) return;
      setOverlay('연결하는 중…');
      const sid = randHex(8);
      st.sid = sid;
      const pc = new RTCPeerConnection({ iceServers: iceServers(s) });
      st.pc = pc;
      st.remote = new MediaStream();
      video.srcObject = st.remote;
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
      const dc = pc.createDataChannel('ctl', { ordered: true });
      dc.binaryType = 'arraybuffer';
      st.dc = dc;
      const pending = [];
      let answered = false;

      pc.ontrack = (e) => {
        st.remote.addTrack(e.track);
        if (e.track.kind === 'audio') bSound.disabled = false;
        video.play().catch(() => {});
      };
      pc.onicecandidate = (e) => e.candidate && rt.ch.send({ t: 'ice', sid, c: e.candidate.toJSON() });
      pc.onconnectionstatechange = () => {
        if (st.pc !== pc) return;
        const cs = pc.connectionState;
        if (cs === 'connected') {
          st.connected = true;
          setOverlay('');
        } else if (cs === 'disconnected') {
          setOverlay('연결이 불안정해요…');
        } else if (cs === 'failed') {
          failed();
        }
      };
      dc.onopen = () => {
        controls.forEach((b) => (b.disabled = false));
        refreshClips();
      };
      dc.onclose = () => {
        if (st.pc === pc && !st.closed && st.connected) {
          teardown();
          setOverlay('연결이 끊겼어요.', { retry: true });
        }
      };
      dc.onmessage = (e) => {
        if (st.receiver.handle(e.data)) return;
        let m;
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        if (m.op === 'status') setStatus(m);
        else if (m.op === 'clips') renderClips(m.list || []);
        else if (m.op === 'clip-new') refreshClips();
        else if (m.op === 'notice') toast(m.text);
        else if (m.op === 'event' && m.kind === 'motion') {
          video.parentElement.classList.add('flash');
          setTimeout(() => video.parentElement && video.parentElement.classList.remove('flash'), 1200);
        } else if (m.op === 'reconnect') {
          setOverlay('카메라 설정이 바뀌어 다시 연결해요…');
          st.timers.push(setTimeout(() => connect(), 1200));
        }
      };

      st.unsub = rt.ch.on(async (m) => {
        if (m.sid !== sid || st.pc !== pc) return;
        if (m.t === 'answer' && !answered && pc.signalingState === 'have-local-offer') {
          answered = true;
          try {
            await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
            for (const c of pending.splice(0)) pc.addIceCandidate(c).catch(() => {});
          } catch {
            failed();
          }
        } else if (m.t === 'ice' && m.c) {
          if (pc.remoteDescription) pc.addIceCandidate(m.c).catch(() => {});
          else pending.push(m.c);
        } else if (m.t === 'busy') {
          teardown();
          setOverlay('카메라가 바빠요.', { retry: true, help: '이미 여러 명이 보고 있거나 카메라가 멈춰 있어요.' });
        }
      });

      await pc.setLocalDescription(await pc.createOffer());
      // 중계 서버 연결을 잠깐 기다렸다가 보내고, 답이 없으면 몇 번 더 보낸다
      for (let i = 0; i < 40 && !rt.hub.upCount(); i++) await sleep(200);
      if (st.pc !== pc) return;
      const offer = { t: 'offer', sid, sdp: pc.localDescription.sdp };
      rt.ch.send(offer);
      [3000, 7000, 12000].forEach((ms) =>
        st.timers.push(setTimeout(() => !answered && st.pc === pc && rt.ch.send(offer), ms))
      );
      st.timers.push(
        setTimeout(() => {
          if (st.pc === pc && !st.connected) {
            if (!answered) {
              teardown();
              setOverlay('카메라가 대답하지 않아요.', { retry: true, help: '카메라 폰의 앱이 켜져 있는지, 와이파이에 연결돼 있는지 확인해 주세요.' });
            } else failed();
          }
        }, 25000)
      );
    }

    function failed() {
      teardown();
      setOverlay('영상 연결에 실패했어요.', {
        retry: true,
        help: '같은 와이파이에서는 되는데 밖에서 안 되면, 통신사 네트워크가 직접 연결을 막는 경우예요. 두 폰에 Tailscale을 깔거나 설정에서 TURN 서버를 넣어 보세요.',
      });
    }

    function refreshClips() {
      dcSend(st.dc, { op: 'clips' });
    }

    function renderClips(list) {
      if (!list.length) {
        clipList.replaceChildren(h('li', { class: 'muted empty-clip', text: '아직 저장된 움직임 영상이 없어요.' }));
        return;
      }
      clipList.replaceChildren(
        ...list.map((c) =>
          h(
            'li',
            {},
            h(
              'button',
              { class: 'clip', onclick: () => openClip(c) },
              c.thumb && c.thumb.startsWith('data:image/') ? h('img', { src: c.thumb, alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' }),
              h('span', { class: 'clip-info' }, h('span', { class: 'clip-when', text: fmtWhen(c.start) }), h('span', { class: 'muted small', text: `${fmtDur(c.dur)}, ${fmtBytes(c.size)}` }))
            )
          )
        )
      );
    }

    async function fetchClip(c, onProgress) {
      if (st.blobs.has(c.id)) return st.blobs.get(c.id);
      const p = st.receiver.want(c.id, onProgress);
      if (!dcSend(st.dc, { op: 'clip', id: c.id })) throw new Error('카메라와 연결되어 있지 않아요');
      const blob = await p;
      st.blobs.set(c.id, blob);
      return blob;
    }

    function openClip(c) {
      const bar = h('progress', { max: '1', value: '0', 'aria-label': '받는 중' });
      const holder = h('div', { class: 'clip-player' }, h('p', { class: 'muted', text: '카메라에서 영상을 받는 중…' }), bar);
      let url = null;
      let blob = null;
      const bSave = h('button', {
        class: 'btn primary',
        text: '내 폰에 저장',
        disabled: true,
        onclick: async () => {
          try {
            const where = await saveFile(blob, `jikimicam-${safeName(rt.conf.name)}-${stamp(c.start)}.${(c.mime || '').includes('mp4') ? 'mp4' : 'webm'}`, c.mime || 'video/webm');
            toast(`저장했어요: ${where}`);
          } catch (e) {
            toast(`저장하지 못했어요: ${e.message || e}`, 'bad');
          }
        },
      });
      const bDel = h('button', {
        class: 'btn danger',
        text: '카메라에서 지우기',
        onclick: async () => {
          if (!(await confirmSheet('영상 지우기', '카메라 폰에서 이 영상을 지울까요?', '지우기', { danger: true }))) return;
          dcSend(st.dc, { op: 'del', id: c.id });
          st.blobs.delete(c.id);
          close();
        },
      });
      const close = sheet(fmtWhen(c.start), h('div', {}, holder, h('div', { class: 'row-btns' }, bDel, bSave)), {
        onClose: () => url && URL.revokeObjectURL(url),
      });
      fetchClip(c, (r) => (bar.value = r))
        .then((b) => {
          blob = b;
          url = URL.createObjectURL(b);
          const v = h('video', { src: url, controls: true, playsinline: true, autoplay: true, class: 'clip-video' });
          holder.replaceChildren(v);
          bSave.disabled = false;
        })
        .catch((e) => holder.replaceChildren(h('p', { class: 'warn-text', text: e.message || '영상을 받지 못했어요' })));
    }

    async function snapshot() {
      if (!video.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      const g = c.getContext('2d');
      if (video.classList.contains('boost')) g.filter = 'brightness(1.8) contrast(1.15)';
      g.drawImage(video, 0, 0);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      try {
        const where = await saveFile(blob, `jikimicam-${safeName(rt.conf.name)}-${stamp(Date.now())}.jpg`, 'image/jpeg');
        toast(`사진을 저장했어요: ${where}`);
      } catch (e) {
        toast(`저장하지 못했어요: ${e.message || e}`, 'bad');
      }
    }

    if (rt.status) setStatus(rt.status);
    return {
      el,
      rt,
      get connected() {
        return st.connected;
      },
      connect,
      setStatus,
      refreshClips,
      close() {
        st.closed = true;
        teardown();
        video.srcObject = null;
      },
    };
  }

  // 뒤로 가기: 시트 → 실시간 화면 순서로 닫기
  onBack(() => {
    if (sheetStack.length) {
      sheetStack[sheetStack.length - 1]();
      return true;
    }
    if (live) {
      history.back();
      return true;
    }
    return false;
  });

  // 시작: 저장된 카메라마다 중계 채널에 붙고 상태를 물어본다
  for (const conf of s.viewer.cams) await attach(conf);
  renderList();
  probeAll();
  setInterval(() => {
    if (document.visibilityState === 'visible' && !live) probeAll();
    renderList();
  }, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') setTimeout(probeAll, 800);
  });
}

function safeName(n) {
  return String(n).replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 20) || 'cam';
}

function stamp(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
