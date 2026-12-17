// 카메라 모드: 집에 두는 중고폰에서 실행.
// 보는 폰의 연결 요청을 받아 영상을 직접(P2P) 보내고, 움직임을 감지·녹화·알린다.

import { $, h, toast, sheet, sheetStack, confirmSheet, fmtClock, fmtBytes, randHex, sleep } from './util.js';
import { load, save, update, iceServers } from './settings.js';
import { newSecret, encodePairing, deriveChannel } from './crypto.js';
import { Hub, DEFAULT_RELAYS } from './relay.js';
import { isAllowedRelay } from './mqtt.js';
import { MotionDetector } from './motion.js';
import { MotionRecorder } from './recorder.js';
import { listClips, getClip, deleteClip, clearClips, enforce, usage, persist } from './clips.js';
import { dcSend, sendBlob, capBitrate } from './rtc.js';
import { renderQr } from './qr.js';
import {
  keepAwake,
  setBrightness,
  onBack,
  setAutoStart,
  autoStartStatus,
  launchInfo,
  openOverlaySettings,
  openBatterySettings,
} from './native.js';
import { webViewSection } from './webview.js';

const MAX_VIEWERS = 4;
const ALERT_GAP = 2 * 60 * 1000; // 같은 종류 알림 사이 최소 간격
const RETRY_WAITS = [5, 10, 20, 30, 60, 60]; // 재부팅 직후 카메라가 아직 준비 안 됐을 때 다시 시도하는 간격(초)

export async function mountCamera(root, { switchRole }) {
  let s = load();
  if (!s.cam.secret) s = update((x) => (x.cam.secret = newSecret()));
  const selfId = 'cam-' + randHex(6);
  let derived = await deriveChannel(s.cam.secret);

  let hub = null;
  let ch = null;
  let stream = null;
  let watching = false;
  let torchOn = false;
  let bat = null;
  let lowSent = false;
  let sirenNodes = null;
  let sirenTimer = null;
  let audioCtx = null;
  let lastEvent = null;
  let storage = { count: 0, bytes: 0 };
  let relayUp = 0;
  let relayTotal = 0;
  const lastAlert = {};
  let lastViewerSeen = 0; // 보는 폰 앱이 최근에 열려 있었는지 (아니면 알림을 중계 서버로 보내지 않음)
  let pendingNote = ''; // 카메라를 다시 켜려고 기다리는 중일 때 상태 글
  let retryTimer = null;
  let retryCount = 0;
  let bootLaunch = false; // 이번 실행이 재부팅 후 자동 시작인지
  let autoInfo = null; // 자동 시작 권한 상태 (브라우저에서는 null)
  const peers = new Map();
  const earlyIce = new Map();

  // ---------- 화면 ----------
  const video = h('video', { muted: true, playsinline: true, autoplay: true, 'aria-label': '카메라 미리보기' });
  video.muted = true;
  const recBadge = h('span', { class: 'rec-badge', hidden: true, text: '녹화 중' });
  const meterBar = h('span', { class: 'meter-bar' });
  const nameEl = h('h1', { class: 'cam-name' });
  const stateEl = h('span', {});
  const lamp = h('span', { class: 'lamp', 'aria-hidden': 'true' });
  const fViewers = h('dd', {});
  const fEvents = h('dd', {});
  const fRelay = h('dd', {});
  const fBattery = h('dd', {});
  const safetyEl = h('strong', {});

  const startPanel = h(
    'div',
    { class: 'start-panel' },
    h('p', { class: 'lead', text: '이 폰을 집에 두는 카메라로 씁니다.' }),
    h('p', { class: 'muted', text: '시작하면 카메라 권한을 물어봐요. 영상은 이 폰과 내가 연결한 폰 사이에서만 오가고, 움직임 영상은 이 폰 안에만 저장돼요.' }),
    h('button', { class: 'btn primary big', text: '지켜보기 시작', onclick: () => start(true) })
  );

  const livePanel = h(
    'div',
    { class: 'live-panel', hidden: true },
    h('div', { class: 'cam-preview' }, video, recBadge),
    h('div', { class: 'meter', 'aria-label': '움직임 정도' }, h('span', { class: 'meter-label', text: '움직임' }), h('span', { class: 'meter-track' }, meterBar)),
    h(
      'dl',
      { class: 'facts' },
      h('div', {}, h('dt', { text: '보는 사람' }), fViewers),
      h('div', {}, h('dt', { text: '오늘 움직임' }), fEvents),
      h('div', {}, h('dt', { text: '중계 연결' }), fRelay),
      h('div', {}, h('dt', { text: '배터리' }), fBattery)
    ),
    h(
      'div',
      { class: 'row-btns' },
      h('button', { class: 'btn primary', text: '화면 가리기', onclick: () => blackout(true) }),
      h('button', { class: 'btn', text: '연결 코드 보기', onclick: showPairing })
    )
  );

  const autoNotice = h(
    'div',
    { class: 'notice', hidden: true, role: 'status' },
    h('p', { text: '폰이 재부팅되면 자동으로 다시 켜지도록 하려면 ‘다른 앱 위에 표시’ 권한이 필요해요.' }),
    h('button', { class: 'btn small', text: '권한 허용하러 가기', onclick: () => openOverlaySettings() })
  );

  const screen = h(
    'section',
    { class: 'screen cam' },
    h(
      'header',
      { class: 'topbar' },
      h('div', {}, nameEl, h('p', { class: 'cam-state' }, lamp, stateEl)),
      h('button', { class: 'btn ghost small', text: '설정', onclick: showSettings })
    ),
    autoNotice,
    startPanel,
    livePanel,
    h('p', { class: 'safety' }, '안전 코드 ', safetyEl, h('span', { text: ' 보는 폰에도 같은 코드가 보이면 제대로 짝지어진 거예요.' }))
  );

  const clock = h('div', { class: 'bo-clock' });
  const boLamp = h('span', { class: 'lamp big', 'aria-hidden': 'true' });
  const boText = h('p', { class: 'bo-text' });
  const boFloat = h('div', { class: 'bo-float' }, clock, h('div', { class: 'bo-line' }, boLamp, boText));
  const blackoutEl = h(
    'div',
    { class: 'blackout', hidden: true, role: 'button', 'aria-label': '두 번 누르면 화면이 돌아와요', tabindex: '0' },
    boFloat,
    h('p', { class: 'bo-hint', text: '두 번 톡톡 누르면 화면이 돌아와요' })
  );
  let lastTap = 0;
  blackoutEl.addEventListener('click', () => {
    const now = Date.now();
    if (now - lastTap < 450) blackout(false);
    lastTap = now;
  });
  blackoutEl.addEventListener('keydown', (e) => e.key === 'Enter' && blackout(false));

  root.replaceChildren(screen, blackoutEl);

  function refresh() {
    nameEl.textContent = s.cam.name;
    safetyEl.textContent = derived.safety;
    stateEl.textContent = pendingNote || (!watching ? '꺼져 있음' : !s.cam.motion ? '실시간 보기만 (움직임 감지 꺼짐)' : '지켜보는 중');
    lamp.classList.toggle('on', watching);
    boLamp.classList.toggle('on', watching);
    fViewers.textContent = `${peers.size}명`;
    fEvents.textContent = `${todayEvents()}번`;
    fRelay.textContent = relayTotal ? `${relayUp}/${relayTotal}곳` : '-';
    fRelay.className = relayTotal && !relayUp ? 'bad' : '';
    fBattery.textContent = bat ? `${Math.round(bat.level * 100)}%${bat.charging ? ' 충전 중' : ''}` : '알 수 없음';
    fBattery.className = bat && !bat.charging ? 'warn' : '';
    recBadge.hidden = !recorder.recording;
    boText.textContent = watching ? `${s.cam.name} 지켜보는 중${peers.size ? `, ${peers.size}명이 보는 중` : ''}` : '꺼져 있음';
    clock.textContent = fmtClock();
  }

  function todayEvents() {
    const day = new Date().toDateString();
    return s.cam.eventsDay === day ? s.cam.eventsToday : 0;
  }

  function countEvent() {
    const day = new Date().toDateString();
    s = update((x) => {
      if (x.cam.eventsDay !== day) {
        x.cam.eventsDay = day;
        x.cam.eventsToday = 0;
      }
      x.cam.eventsToday++;
    });
  }

  // ---------- 움직임 감지 & 녹화 ----------
  const motion = new MotionDetector(video, {
    onLevel: (lv) => (meterBar.style.transform = `scaleX(${lv.toFixed(3)})`),
    onMotion: () => onMotion(),
  });
  motion.sensitivity = s.cam.sensitivity;
  motion.enabled = s.cam.motion;

  const recorder = new MotionRecorder({
    getStream: () => stream,
    getThumb: () => motion.thumbnail(),
    getRules: () => ({ keepDays: s.cam.keepDays, maxMB: s.cam.maxMB }),
    onState: () => {
      refresh();
      broadcastStatus();
    },
    onSaved: async (clip) => {
      storage = await usage();
      broadcast({ op: 'clip-new', clip });
      if (ch && Date.now() - lastViewerSeen < 3 * 60000) ch.send({ t: 'event', kind: 'clip', at: clip.start, dur: clip.dur });
    },
  });

  function onMotion() {
    if (!s.cam.motion || !watching) return;
    if (s.cam.record) recorder.motion();
    boLamp.classList.add('alert');
    lamp.classList.add('alert');
    setTimeout(() => {
      boLamp.classList.remove('alert');
      lamp.classList.remove('alert');
    }, 1500);
    alert('motion', `${fmtClock()} 움직임이 보였어요`);
  }

  /** 알림: 보는 폰(앱이 열려 있을 때) + 선택한 경우 ntfy 푸시 */
  function alert(kind, text, { force = false } = {}) {
    const now = Date.now();
    if (now - (lastAlert[kind] || 0) < ALERT_GAP) return;
    lastAlert[kind] = now;
    if (kind === 'motion') countEvent();
    lastEvent = { kind, at: now, text };
    refresh();
    // 공개 중계 서버에서 '언제 움직임이 있었는지' 같은 시간 정보조차 새지 않도록,
    // 보는 폰 앱이 최근 3분 안에 열려 있었을 때만 중계 서버로 알린다 (앱이 닫혀 있으면 어차피 못 받음)
    // (재시작 알림은 예외: 카메라가 켜질 때 보내는 상태 쪽지와 같은 시각이라 새로 드러나는 정보가 없다)
    if (ch && (force || peers.size || now - lastViewerSeen < 3 * 60000)) ch.send({ t: 'event', kind, at: now, text, name: s.cam.name });
    broadcast({ op: 'event', kind, at: now, text });
    pushNtfy(kind, text);
  }

  async function pushNtfy(kind, text) {
    if (!s.cam.ntfyOn || !s.cam.ntfyTopic) return;
    try {
      const base = s.cam.ntfyServer.replace(/\/+$/, '');
      const u = new URL(`${base}/${encodeURIComponent(s.cam.ntfyTopic)}`);
      if (u.protocol !== 'https:') return;
      u.searchParams.set('title', `지킴이캠 ${s.cam.name}`);
      u.searchParams.set('priority', kind === 'motion' ? 'high' : 'urgent');
      u.searchParams.set('tags', kind === 'motion' ? 'eyes' : 'warning');
      await fetch(u, { method: 'POST', body: text, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    } catch {
      /* 알림 실패는 조용히 넘김 */
    }
  }

  // ---------- 배터리/전원 감시 ----------
  async function watchBattery() {
    try {
      if (!navigator.getBattery) return;
      bat = await navigator.getBattery();
      bat.addEventListener('chargingchange', () => {
        if (!bat.charging) alert('power-off', '충전기가 빠졌거나 정전이에요. 배터리로 버티는 중이에요.');
        else alert('power-on', '다시 충전되고 있어요.');
        refresh();
        broadcastStatus();
      });
      bat.addEventListener('levelchange', () => {
        if (bat.charging) lowSent = false;
        else if (bat.level <= 0.15 && !lowSent) {
          lowSent = true;
          alert('battery-low', `배터리가 ${Math.round(bat.level * 100)}% 남았어요. 곧 꺼질 수 있어요.`);
        }
        refresh();
      });
    } catch {
      bat = null;
    }
  }

  // ---------- 카메라 ----------
  async function openStream() {
    const q = s.cam.quality === 'hd' ? [1280, 720] : [640, 480];
    return navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: s.cam.facing },
        width: { ideal: q[0] },
        height: { ideal: q[1] },
        frameRate: { ideal: 15, max: 20 },
      },
      audio: s.cam.audio ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true } : false,
    });
  }

  let starting = false;
  async function start(byUser) {
    if (watching || starting) return;
    starting = true;
    try {
      await startInner(byUser);
    } finally {
      starting = false;
    }
  }

  async function startInner(byUser) {
    clearTimeout(retryTimer);
    if (byUser) {
      ensureAudio();
      retryCount = 0;
    }
    try {
      stream = await openStream();
    } catch (e) {
      startPanel.hidden = false;
      livePanel.hidden = true;
      const denied = e && e.name === 'NotAllowedError';
      if (!byUser && !denied && retryCount < RETRY_WAITS.length) {
        // 재부팅 직후에는 카메라가 아직 준비 안 됐을 수 있어서 조금씩 기다렸다가 다시 시도
        const wait = RETRY_WAITS[retryCount++];
        pendingNote = `카메라 준비를 기다리는 중 (${wait}초 뒤 다시 시도)`;
        refresh();
        retryTimer = setTimeout(() => start(false), wait * 1000);
        return;
      }
      pendingNote = '';
      refresh();
      if (bootLaunch) pushNtfy('start-failed', '폰이 다시 켜졌지만 아직 카메라를 켜지 못했어요. 화면 잠금이 있다면 잠금을 풀면 바로 켜져요.');
      toast(denied ? '카메라 권한이 필요해요. 설정에서 허용해 주세요.' : '카메라를 켜지 못했어요. 다른 앱이 카메라를 쓰고 있지 않은지 확인해 주세요.', 'bad');
      return;
    }
    retryCount = 0;
    pendingNote = '';
    video.srcObject = stream;
    video.play().catch(() => {});
    watching = true;
    s = update((x) => (x.cam.started = true));
    startPanel.hidden = true;
    livePanel.hidden = false;
    motion.start();
    keepAwake(true);
    persist();
    if (!hub) {
      hub = new Hub(s.relays, {
        onState: (up, total) => {
          relayUp = up;
          relayTotal = total;
          refresh();
          if (up) announce();
        },
      });
      relayTotal = hub.conns.length;
    }
    await joinChannel();
    setAutoStart(s.cam.autoStart);
    if (bootLaunch) {
      bootLaunch = false;
      alert('restarted', `${fmtClock()} 폰이 다시 켜져서 카메라를 자동으로 다시 시작했어요.`, { force: true });
    }
    watchBattery();
    storage = await usage();
    await enforce({ keepDays: s.cam.keepDays, maxMB: s.cam.maxMB });
    refresh();
  }

  async function stop() {
    clearTimeout(retryTimer);
    pendingNote = '';
    setAutoStart(false); // 직접 멈췄으면 재부팅 때도 켜지 않는다
    watching = false;
    recorder.stop();
    motion.stop();
    siren(false);
    for (const sid of [...peers.keys()]) dropPeer(sid);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    if (ch) {
      ch.leave();
      ch = null;
    }
    if (hub) {
      hub.close();
      hub = null;
    }
    keepAwake(false);
    s = update((x) => (x.cam.started = false));
    startPanel.hidden = false;
    livePanel.hidden = true;
    refresh();
  }

  /** 자동 시작에 필요한 권한 상태를 다시 읽고, 빠진 게 있으면 첫 화면에 안내 */
  async function checkAutoStart() {
    autoInfo = await autoStartStatus();
    autoNotice.hidden = !(autoInfo && s.cam.autoStart && autoInfo.overlayNeeded && !autoInfo.overlayGranted);
    return autoInfo;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // 안드로이드 설정 화면에서 권한을 주고 돌아오면 바로 반영
    checkAutoStart();
    // 재부팅 뒤 잠금 화면 뒤에서 켜져 카메라를 못 열었던 경우: 잠금을 풀어 화면이 보이면 바로 다시 시도
    if (s.cam.started && !watching && !starting) {
      clearTimeout(retryTimer);
      retryCount = 0;
      start(false);
    }
  });

  async function joinChannel() {
    if (ch) ch.leave();
    ch = await hub.join(s.cam.secret, selfId);
    ch.on(onSignal);
    announce();
  }

  let announceTimer = null;
  function announce() {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => ch && ch.send({ t: 'status', ...statusObj() }), 300);
  }

  /** 카메라 바꾸기/화질 바꾸기: 트랙만 갈아끼움 */
  async function restartStream({ renegotiate = false } = {}) {
    if (!watching) return;
    recorder.stop();
    const old = stream;
    let next;
    try {
      if (old) old.getVideoTracks().forEach((t) => t.stop()); // 일부 폰은 카메라 두 개를 동시에 못 연다
      next = await openStream();
    } catch {
      toast('카메라를 다시 켜지 못했어요', 'bad');
      try {
        next = await openStream();
      } catch {
        return;
      }
    }
    stream = next;
    torchOn = false;
    video.srcObject = stream;
    video.play().catch(() => {});
    motion.warmup();
    if (old) old.getTracks().forEach((t) => t.stop());
    if (renegotiate) {
      // 소리 켜기/끄기는 연결을 새로 맺어야 해서 보는 폰에 다시 연결해 달라고 한다
      for (const p of peers.values()) dcSend(p.dc, { op: 'reconnect' });
      await sleep(300);
      for (const sid of [...peers.keys()]) dropPeer(sid);
      return;
    }
    for (const p of peers.values()) {
      for (const sender of p.pc.getSenders()) {
        const kind = sender.track ? sender.track.kind : null;
        const t = kind && stream.getTracks().find((x) => x.kind === kind);
        if (t) sender.replaceTrack(t).catch(() => {});
      }
    }
    broadcastStatus();
  }

  async function torch(on) {
    const t = stream && stream.getVideoTracks()[0];
    const caps = t && t.getCapabilities ? t.getCapabilities() : {};
    if (!t || !caps.torch) return false;
    try {
      await t.applyConstraints({ advanced: [{ torch: !!on }] });
      torchOn = !!on;
      motion.warmup(2000);
      return true;
    } catch {
      return false;
    }
  }

  // ---------- 사이렌 ----------
  function ensureAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    } catch {
      audioCtx = null;
    }
  }
  document.addEventListener('pointerdown', ensureAudio, { passive: true });

  function siren(on) {
    if (on && !sirenNodes) {
      ensureAudio();
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const lfo = audioCtx.createOscillator();
      const lfoGain = audioCtx.createGain();
      const g = audioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 1050;
      lfo.frequency.value = 1.4;
      lfoGain.gain.value = 420;
      g.gain.value = 0.9;
      lfo.connect(lfoGain).connect(osc.frequency);
      osc.connect(g).connect(audioCtx.destination);
      osc.start();
      lfo.start();
      sirenNodes = { osc, lfo };
      document.body.classList.add('siren');
      clearTimeout(sirenTimer);
      sirenTimer = setTimeout(() => siren(false), 30000);
    } else if (!on && sirenNodes) {
      try {
        sirenNodes.osc.stop();
        sirenNodes.lfo.stop();
      } catch {
        /* 이미 멈춤 */
      }
      sirenNodes = null;
      document.body.classList.remove('siren');
      clearTimeout(sirenTimer);
    }
    broadcastStatus();
  }

  // ---------- 보는 폰과 연결 ----------
  function statusObj() {
    const vt = stream && stream.getVideoTracks()[0];
    const caps = vt && vt.getCapabilities ? vt.getCapabilities() : {};
    return {
      name: s.cam.name,
      watching,
      motion: s.cam.motion,
      record: s.cam.record,
      recording: recorder.recording,
      viewers: peers.size,
      eventsToday: todayEvents(),
      battery: bat ? { level: bat.level, charging: bat.charging } : null,
      audio: !!(stream && stream.getAudioTracks().length),
      torch: torchOn,
      torchAvail: !!caps.torch,
      siren: !!sirenNodes,
      lastEvent,
      storage,
    };
  }

  function broadcast(obj) {
    for (const p of peers.values()) dcSend(p.dc, obj);
  }

  function broadcastStatus() {
    broadcast({ op: 'status', ...statusObj() });
  }

  async function onSignal(m) {
    if (!watching) return;
    if (m.t === 'probe' || m.t === 'offer') lastViewerSeen = Date.now();
    if (m.t === 'probe') {
      ch.send({ t: 'status', ...statusObj() }, m.from);
    } else if (m.t === 'offer' && typeof m.sdp === 'string' && typeof m.sid === 'string') {
      onOffer(m);
    } else if (m.t === 'ice' && m.c) {
      const p = peers.get(m.sid);
      if (p && p.ready) p.pc.addIceCandidate(m.c).catch(() => {});
      else if (p) p.pending.push(m.c);
      else {
        if (!earlyIce.has(m.sid)) earlyIce.set(m.sid, []);
        earlyIce.get(m.sid).push(m.c);
        setTimeout(() => earlyIce.delete(m.sid), 30000);
      }
    } else if (m.t === 'bye') {
      const p = peers.get(m.sid);
      if (p && p.viewer === m.from) dropPeer(m.sid);
    }
  }

  async function onOffer(m) {
    if (peers.has(m.sid)) return;
    if (peers.size >= MAX_VIEWERS || !stream) {
      ch.send({ t: 'busy', sid: m.sid }, m.from);
      return;
    }
    const pc = new RTCPeerConnection({ iceServers: iceServers(s) });
    const p = { pc, dc: null, viewer: m.from, sid: m.sid, pending: earlyIce.get(m.sid) || [], ready: false, q: Promise.resolve() };
    earlyIce.delete(m.sid);
    peers.set(m.sid, p);
    pc.onicecandidate = (e) => e.candidate && ch && ch.send({ t: 'ice', sid: m.sid, c: e.candidate.toJSON() }, m.from);
    pc.ondatachannel = (e) => setupDc(p, e.channel);
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') dropPeer(m.sid);
      else if (st === 'disconnected') setTimeout(() => pc.connectionState === 'disconnected' && dropPeer(m.sid), 15000);
      else if (st === 'connected') capBitrate(pc, s.cam.quality === 'hd' ? 1500000 : 700000);
      refresh();
    };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      for (const t of stream.getTracks()) pc.addTrack(t, stream);
      await pc.setLocalDescription(await pc.createAnswer());
      p.ready = true;
      for (const c of p.pending.splice(0)) pc.addIceCandidate(c).catch(() => {});
      await ch.send({ t: 'answer', sid: m.sid, sdp: pc.localDescription.sdp }, m.from);
    } catch (e) {
      console.warn('연결 실패', e);
      dropPeer(m.sid);
      return;
    }
    setTimeout(() => {
      if (peers.get(m.sid) === p && pc.connectionState !== 'connected') dropPeer(m.sid);
    }, 45000);
    refresh();
  }

  function dropPeer(sid) {
    const p = peers.get(sid);
    if (!p) return;
    peers.delete(sid);
    try {
      p.pc.close();
    } catch {
      /* 이미 닫힘 */
    }
    refresh();
    broadcastStatus();
  }

  function setupDc(p, dc) {
    p.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.onopen = () => {
      dcSend(dc, { op: 'status', ...statusObj() });
      broadcastStatus();
    };
    dc.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      handleOp(p, m).catch((err) => console.warn(err));
    };
  }

  async function handleOp(p, m) {
    switch (m.op) {
      case 'clips':
        dcSend(p.dc, { op: 'clips', list: await listClips() });
        break;
      case 'clip':
        p.q = p.q.then(async () => {
          const c = await getClip(String(m.id));
          if (!c || !c.blob) return dcSend(p.dc, { op: 'clip-missing', id: m.id });
          await sendBlob(p.dc, c.id, c.blob, c.mime);
        }).catch(() => {});
        break;
      case 'del':
        await deleteClip(String(m.id));
        storage = await usage();
        dcSend(p.dc, { op: 'clips', list: await listClips() });
        break;
      case 'siren':
        siren(!!m.on);
        if (m.on) toast('보는 폰에서 사이렌을 울렸어요', 'alarm');
        break;
      case 'flip':
        s = update((x) => (x.cam.facing = x.cam.facing === 'user' ? 'environment' : 'user'));
        await restartStream();
        break;
      case 'torch': {
        const ok = await torch(!!m.on);
        if (!ok && m.on) dcSend(p.dc, { op: 'notice', text: '이 카메라는 플래시를 켤 수 없어요 (후면 카메라에서만 될 수 있어요)' });
        broadcastStatus();
        break;
      }
      case 'motion':
        s = update((x) => (x.cam.motion = !!m.on));
        motion.enabled = s.cam.motion;
        if (!s.cam.motion) recorder.stop();
        refresh();
        broadcastStatus();
        break;
      default:
        break;
    }
  }

  // 주기적으로 상태 보내기
  setInterval(() => {
    if (!watching) return;
    broadcastStatus();
    refresh();
  }, 20000);
  setInterval(() => (clock.textContent = fmtClock()), 10000);
  // 몇 달 동안 같은 자리에 글자가 떠 있으면 화면에 자국이 남을 수 있어서 1분마다 조금씩 옮긴다
  setInterval(() => {
    if (blackoutEl.hidden) return;
    const r = () => Math.round((Math.random() - 0.5) * 60);
    boFloat.style.transform = `translate(${r()}px, ${r() * 2}px)`;
  }, 60000);

  // ---------- 화면 가리기 ----------
  function blackout(on) {
    blackoutEl.hidden = !on;
    document.body.classList.toggle('bo-on', on);
    setBrightness(on ? 0.01 : -1);
    refresh();
    if (on) blackoutEl.focus();
  }

  // ---------- 연결 코드(QR) ----------
  async function showPairing() {
    const code = encodePairing({ secret: s.cam.secret, name: s.cam.name, relays: s.relays });
    const qr = await renderQr(code, 260);
    const ta = h('textarea', { class: 'code-text', readonly: true, rows: '3', 'aria-label': '연결 코드 글자' });
    ta.value = code;
    const close = sheet(
      '연결 코드',
      h(
        'div',
        { class: 'pair' },
        h('p', { class: 'sheet-text', text: '보는 폰의 지킴이캠에서 ‘카메라 추가’를 누르고 이 QR을 비춰 주세요.' }),
        h('div', { class: 'qr-box' }, qr),
        h('p', { class: 'safety' }, '안전 코드 ', h('strong', { text: derived.safety })),
        h('p', { class: 'warn-text', text: '이 코드는 집 열쇠와 같아요. 사진을 찍어 메신저로 보내거나 SNS에 올리지 마세요. 2분 뒤 자동으로 닫혀요.' }),
        h('details', {}, h('summary', { text: 'QR을 못 찍을 때: 글자로 복사' }), ta,
          h('button', {
            class: 'btn small',
            text: '복사',
            onclick: async () => {
              try {
                await navigator.clipboard.writeText(code);
                toast('복사했어요. 보는 폰에 붙여넣은 뒤 클립보드를 비워 주세요.');
              } catch {
                ta.select();
              }
            },
          }))
      )
    );
    setTimeout(close, 120000);
  }

  // ---------- 설정 ----------
  async function showSettings() {
    storage = await usage();
    await checkAutoStart();
    const nameIn = h('input', { type: 'text', maxlength: '20', value: s.cam.name, 'aria-label': '카메라 이름' });
    const sens = select([['1', '낮게 (큰 움직임만)'], ['2', '보통'], ['3', '높게 (작은 움직임도)']], String(s.cam.sensitivity));
    const keep = select([['1', '1일'], ['3', '3일'], ['7', '7일'], ['14', '14일'], ['30', '30일']], String(s.cam.keepDays));
    const maxMb = select([['300', '300MB'], ['1000', '1GB'], ['3000', '3GB'], ['8000', '8GB']], String(s.cam.maxMB));
    const quality = select([['sd', '표준 (640×480, 발열 적음)'], ['hd', '고화질 (1280×720)']], s.cam.quality);
    const motionChk = check(s.cam.motion);
    const recordChk = check(s.cam.record);
    const audioChk = check(s.cam.audio);
    const ntfyChk = check(s.cam.ntfyOn);
    const ntfyServer = h('input', { type: 'url', value: s.cam.ntfyServer, 'aria-label': 'ntfy 서버 주소' });
    const ntfyTopicOut = h('code', { class: 'topic', text: s.cam.ntfyTopic || '(켜면 만들어져요)' });
    const autoChk = check(s.cam.autoStart);
    const overlayLine = h('p', { class: 'status-line' });
    const overlayBtn = h('button', { class: 'btn small', text: '‘다른 앱 위에 표시’ 허용하러 가기', onclick: () => openOverlaySettings() });
    const batteryLine = h('p', { class: 'status-line' });
    const batteryBtn = h('button', { class: 'btn small', text: '배터리 최적화 예외로 두기', onclick: () => openBatterySettings() });
    const renderAuto = () => {
      if (!autoInfo) {
        overlayLine.textContent = '안드로이드 앱에서만 쓸 수 있어요. 브라우저에서는 동작하지 않아요.';
        overlayLine.className = 'status-line';
        overlayBtn.hidden = batteryBtn.hidden = batteryLine.hidden = true;
        return;
      }
      const needOverlay = autoInfo.overlayNeeded && !autoInfo.overlayGranted;
      overlayLine.textContent = !autoInfo.overlayNeeded
        ? '이 폰은 추가 권한 없이 자동으로 다시 켤 수 있어요.'
        : autoInfo.overlayGranted
          ? '다른 앱 위에 표시: 허용됨'
          : '다른 앱 위에 표시: 꺼져 있음. 이대로면 재부팅 뒤 자동으로 켜지지 않아요.';
      overlayLine.className = `status-line ${needOverlay ? 'bad' : 'good'}`;
      overlayBtn.hidden = !needOverlay;
      batteryLine.textContent = autoInfo.batteryIgnored
        ? '배터리 최적화: 예외로 되어 있음'
        : '배터리 최적화: 켜져 있음. 일부 폰은 이 상태면 부팅 신호를 막아요.';
      batteryLine.className = `status-line ${autoInfo.batteryIgnored ? 'good' : 'warn'}`;
      batteryBtn.hidden = !!autoInfo.batteryIgnored;
    };
    renderAuto();
    const onVisible = async () => {
      if (document.visibilityState !== 'visible') return;
      await checkAutoStart();
      renderAuto();
    };
    document.addEventListener('visibilitychange', onVisible);
    const relaysIn = h('textarea', { rows: '3', 'aria-label': '중계 서버 주소' });
    relaysIn.value = (s.relays.length ? s.relays : DEFAULT_RELAYS).join('\n');

    const body = h(
      'div',
      { class: 'form' },
      field('카메라 이름', nameIn, '보는 폰에 표시될 이름이에요. 예: 거실, 현관, 강아지 방'),
      h('h3', { text: '움직임' }),
      toggleRow('움직임 감지', motionChk),
      field('감도', sens, '고양이·강아지가 자꾸 알림을 울리면 ‘낮게’로 바꿔 보세요.'),
      toggleRow('움직임이 보이면 녹화', recordChk),
      field('영상 보관 기간', keep),
      field('최대 저장 용량', maxMb, '넘치면 오래된 영상부터 지워져요.'),
      h('p', { class: 'muted', text: `지금 저장된 영상 ${storage.count}개, ${fmtBytes(storage.bytes)}` }),
      h('h3', { text: '영상과 소리' }),
      field('화질', quality),
      toggleRow('소리도 보내고 녹음하기', audioChk),
      h('p', { class: 'warn-text', text: '다른 사람의 대화를 몰래 녹음·청취하면 통신비밀보호법 위반이 될 수 있어요. 가족, 돌봄 선생님, 손님에게 카메라와 녹음 사실을 꼭 알려 주세요.' }),
      h('h3', { text: '앱이 닫혀 있어도 폰 알림 받기 (선택)' }),
      toggleRow('ntfy로 알림 보내기', ntfyChk),
      h('p', { class: 'muted', text: '보는 폰에 무료 앱 ‘ntfy’를 깔고 아래 주제(topic)를 구독하면, 움직임·정전 알림이 폰 알림으로 와요. 알림 문구(시간, 카메라 이름)만 ntfy 서버를 거치고, 영상·사진은 절대 보내지 않아요.' }),
      field('ntfy 서버', ntfyServer),
      h('div', { class: 'field' }, h('span', { class: 'label', text: '구독할 주제' }), ntfyTopicOut),
      h('button', { class: 'btn small', text: '시험 알림 보내기', onclick: () => { lastAlert.test = 0; alert('test', '시험 알림이에요. 잘 도착했나요?'); } }),
      h('h3', { text: '재부팅 후 자동 시작' }),
      toggleRow('폰이 다시 켜지면 자동으로 지켜보기', autoChk),
      overlayLine,
      overlayBtn,
      batteryLine,
      batteryBtn,
      h('p', { class: 'muted', text: '화면 잠금(PIN·패턴)이 있으면, 안드로이드는 누군가 잠금을 풀기 전까지 어떤 앱도 켜 주지 않아요. 잠금을 풀면 그때 바로 켜져요. 아무도 없을 때도 다시 켜지길 원하면 이 폰의 화면 잠금을 ‘없음’으로 두세요. 개인 정보가 하나도 없는 카메라 전용 폰일 때만 그렇게 하세요.' }),
      webViewSection(),
      h('h3', { text: '고급: 중계 서버' }),
      h('label', { class: 'field' }, h('span', { class: 'label', text: '한 줄에 하나, wss:// 주소만' }), relaysIn,
        h('span', { class: 'help', text: '두 폰이 서로를 찾는 암호 쪽지만 지나가는 곳이에요(영상은 안 지나감). 직접 운영하는 MQTT 서버로 바꿀 수 있어요. 바꾸면 보는 폰에서 카메라를 지우고 새 연결 코드로 다시 추가해야 해요.' })),
      h('h3', { text: '관리' }),
      h(
        'div',
        { class: 'stack' },
        h('button', { class: 'btn', text: watching ? '지켜보기 멈추기' : '지켜보기 시작', onclick: async () => { close(); watching ? await stop() : await start(true); } }),
        h('button', {
          class: 'btn',
          text: '저장된 영상 모두 지우기',
          onclick: async () => {
            if (!(await confirmSheet('영상 모두 지우기', `이 폰에 저장된 움직임 영상 ${storage.count}개를 지울까요? 되돌릴 수 없어요.`, '모두 지우기', { danger: true }))) return;
            await clearClips();
            storage = await usage();
            toast('영상을 모두 지웠어요');
            close();
          },
        }),
        h('button', {
          class: 'btn danger',
          text: '연결 코드 새로 만들기',
          onclick: async () => {
            const ok = await confirmSheet('연결 코드 새로 만들기', '지금까지 연결된 모든 보는 폰이 끊기고, 새 QR로 다시 추가해야 해요. 보는 폰을 잃어버렸거나 코드가 새어 나갔을 때 쓰세요.', '새로 만들기', { danger: true });
            if (!ok) return;
            for (const sid of [...peers.keys()]) dropPeer(sid);
            s = update((x) => (x.cam.secret = newSecret()));
            derived = await deriveChannel(s.cam.secret);
            if (hub) await joinChannel();
            refresh();
            close();
            toast('새 연결 코드를 만들었어요. 보는 폰에서 다시 추가해 주세요.');
          },
        }),
        h('button', {
          class: 'btn ghost',
          text: '이 폰을 보는 폰으로 바꾸기',
          onclick: async () => {
            if (!(await confirmSheet('역할 바꾸기', '카메라를 멈추고 보는 폰 모드로 바꿔요. 저장된 영상과 연결 코드는 남아 있어요.', '바꾸기'))) return;
            await stop();
            switchRole('viewer');
          },
        })
      )
    );

    const close = sheet('카메라 설정', body, {
      onClose: async () => {
        document.removeEventListener('visibilitychange', onVisible);
        const prev = { ...s.cam };
        s = update((x) => {
          x.cam.autoStart = autoChk.checked;
          x.cam.name = nameIn.value.trim().slice(0, 20) || '카메라';
          x.cam.sensitivity = Number(sens.value);
          x.cam.keepDays = Number(keep.value);
          x.cam.maxMB = Number(maxMb.value);
          x.cam.quality = quality.value;
          x.cam.motion = motionChk.checked;
          x.cam.record = recordChk.checked;
          x.cam.audio = audioChk.checked;
          x.cam.ntfyOn = ntfyChk.checked;
          if (/^https:\/\//.test(ntfyServer.value.trim())) x.cam.ntfyServer = ntfyServer.value.trim();
          if (x.cam.ntfyOn && !x.cam.ntfyTopic) x.cam.ntfyTopic = 'jk' + randHex(10);
        });
        motion.sensitivity = s.cam.sensitivity;
        motion.enabled = s.cam.motion;
        if (!s.cam.motion || !s.cam.record) recorder.stop();
        if (prev.keepDays !== s.cam.keepDays || prev.maxMB !== s.cam.maxMB) enforce({ keepDays: s.cam.keepDays, maxMB: s.cam.maxMB });
        if (prev.audio !== s.cam.audio || prev.quality !== s.cam.quality) await restartStream({ renegotiate: prev.audio !== s.cam.audio });
        if (prev.name !== s.cam.name) announce();
        if (prev.autoStart !== s.cam.autoStart) {
          if (watching) setAutoStart(s.cam.autoStart);
          checkAutoStart();
        }
        if (s.cam.ntfyOn && !prev.ntfyOn) toast(`ntfy 주제: ${s.cam.ntfyTopic} (설정에서 다시 볼 수 있어요)`);
        const relays = relaysIn.value.split(/\s+/).filter(Boolean).filter(isAllowedRelay);
        const nextRelays = !relays.length || relays.join(' ') === DEFAULT_RELAYS.join(' ') ? [] : relays;
        if (nextRelays.join(' ') !== s.relays.join(' ')) {
          s = update((x) => (x.relays = nextRelays));
          toast('중계 서버를 바꿨어요. 다시 시작한 뒤 보는 폰에서 새 연결 코드로 추가해 주세요.');
          setTimeout(() => location.reload(), 2500);
        }
        refresh();
        broadcastStatus();
      },
    });
    ntfyChk.addEventListener('change', () => {
      if (ntfyChk.checked && !s.cam.ntfyTopic) {
        s = update((x) => (x.cam.ntfyTopic = 'jk' + randHex(10)));
      }
      ntfyTopicOut.textContent = s.cam.ntfyTopic || '(켜면 만들어져요)';
    });
  }

  // 뒤로 가기: 시트 → 화면 가리기 순서로 닫고, 지켜보는 중에는 앱이 실수로 꺼지지 않게 막는다
  onBack(() => {
    if (sheetStack.length) {
      sheetStack[sheetStack.length - 1]();
      return true;
    }
    if (!blackoutEl.hidden) {
      blackout(false);
      return true;
    }
    if (watching) {
      toast('지켜보는 중에는 뒤로 가기로 꺼지지 않아요. 멈추려면 설정에서 ‘지켜보기 멈추기’를 누르세요.');
      return true;
    }
    return false;
  });

  refresh();
  const li = await launchInfo();
  if (li && li.fromBoot) bootLaunch = true;
  if (li && li.blockedOnBoot) {
    toast('지난번 재부팅 때 권한이 없어서 자동으로 켜지 못했어요. 설정에서 ‘다른 앱 위에 표시’를 허용해 주세요.', 'bad');
  }
  checkAutoStart();
  if (s.cam.started) start(false);
  return { stop };
}

function select(options, value) {
  const el = h('select', {});
  for (const [v, label] of options) el.append(h('option', { value: v, text: label }));
  el.value = value;
  return el;
}

function check(on) {
  const el = h('input', { type: 'checkbox', role: 'switch' });
  el.checked = !!on;
  return el;
}

function field(label, input, help) {
  return h('label', { class: 'field' }, h('span', { class: 'label', text: label }), input, help ? h('span', { class: 'help', text: help }) : null);
}

function toggleRow(label, input) {
  return h('label', { class: 'toggle' }, h('span', { text: label }), input);
}
