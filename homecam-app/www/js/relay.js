// 중계(신호) 허브: 공개 MQTT 중계 서버 여러 곳에 동시에 붙어서
// 암호화된 "연결 쪽지"만 주고받는다. 한 곳이 죽어도 다른 곳으로 전달된다.
// 영상은 이 길로 다니지 않는다 (영상은 WebRTC 로 폰↔폰 직접, DTLS-SRTP 암호화).

import { MqttWs, isAllowedRelay } from './mqtt.js';
import { deriveChannel, seal, open } from './crypto.js';
import { randHex } from './util.js';

export const DEFAULT_RELAYS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const MAX_SKEW = 10 * 60 * 1000; // 폰 시계 차이 허용 범위 (재전송 공격 차단용)

export class Hub {
  constructor(relays, { onState } = {}) {
    const list = (relays && relays.length ? relays : DEFAULT_RELAYS).filter(isAllowedRelay);
    this.channels = new Map();
    this.onState = onState || (() => {});
    this.outbox = []; // 아직 중계 서버에 못 붙었을 때 보낸 쪽지: 붙는 대로 15초 안의 것만 보낸다
    this.conns = list.map(
      (url) =>
        new MqttWs(url, {
          onMessage: (topic, payload) => this._rx(topic, payload),
          onState: (up) => {
            if (up) this._flush();
            this.onState(this.upCount(), this.conns.length);
          },
        })
    );
    this._wake = () => this.conns.forEach((c) => c.kick());
    window.addEventListener('online', this._wake);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this._wake();
    });
  }

  upCount() {
    return this.conns.filter((c) => c.up).length;
  }

  async join(secret, selfId) {
    const d = await deriveChannel(secret);
    if (this.channels.has(d.topic)) return this.channels.get(d.topic);
    const ch = new Channel(this, d, selfId);
    this.channels.set(d.topic, ch);
    this.conns.forEach((c) => c.subscribe(d.topic));
    return ch;
  }

  leave(ch) {
    if (this.channels.get(ch.topic) !== ch) return;
    this.channels.delete(ch.topic);
    this.conns.forEach((c) => c.unsubscribe(ch.topic));
  }

  _publish(topic, bytes) {
    let n = 0;
    for (const c of this.conns) if (c.publish(topic, bytes)) n++;
    if (!n) {
      this.outbox.push({ topic, bytes, at: Date.now() });
      if (this.outbox.length > 50) this.outbox.shift();
    }
    return n;
  }

  _flush() {
    const now = Date.now();
    const items = this.outbox.splice(0).filter((m) => now - m.at < 15000);
    // 막 붙은 서버가 구독을 마칠 틈을 조금 준다
    setTimeout(() => items.forEach((m) => this.conns.forEach((c) => c.publish(m.topic, m.bytes))), 150);
  }

  _rx(topic, payload) {
    const ch = this.channels.get(topic);
    if (ch) ch._receive(payload);
  }

  close() {
    window.removeEventListener('online', this._wake);
    this.conns.forEach((c) => c.close());
  }
}

export class Channel {
  constructor(hub, d, selfId) {
    this.hub = hub;
    this.topic = d.topic;
    this.key = d.key;
    this.id = d.id;
    this.safety = d.safety;
    this.selfId = selfId;
    this.handlers = new Set();
    this.seen = new Map();
  }

  on(fn) {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }

  /** 받는 사람(to)을 정하면 그 사람만 처리한다. 보낸 중계 서버 수를 돌려준다. */
  async send(msg, to) {
    const env = { ...msg, v: 1, id: randHex(8), from: this.selfId, ts: Date.now() };
    if (to) env.to = to;
    const bytes = await seal(this.key, env, this.topic);
    return this.hub._publish(this.topic, bytes);
  }

  async _receive(payload) {
    const m = await open(this.key, payload, this.topic);
    if (!m || typeof m !== 'object' || typeof m.id !== 'string') return; // 열쇠가 다른 사람의 쪽지: 무시
    if (m.from === this.selfId) return;
    if (m.to && m.to !== this.selfId) return;
    const now = Date.now();
    if (Math.abs(now - (m.ts || 0)) > MAX_SKEW) return; // 오래된 쪽지 재전송 차단
    if (this.seen.has(m.id)) return; // 여러 중계 서버에서 온 같은 쪽지
    this.seen.set(m.id, now);
    if (this.seen.size > 500) {
      for (const [k, t] of this.seen) if (now - t > MAX_SKEW) this.seen.delete(k);
    }
    for (const fn of this.handlers) {
      try {
        fn(m);
      } catch (e) {
        console.error(e);
      }
    }
  }

  leave() {
    this.hub.leave(this);
    this.handlers.clear();
  }
}
