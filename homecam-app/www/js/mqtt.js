// 아주 작은 MQTT 3.1.1 (WebSocket) 클라이언트.
// 우리가 쓰는 기능만: 접속, 구독, 발행(QoS 0), 생존 신호(ping), 자동 재접속.
// 내용물은 이미 암호화된 바이트라서 중계 서버는 읽을 수 없다.

const te = new TextEncoder();
const td = new TextDecoder();
const KEEPALIVE = 30; // 초
const MAX_PAYLOAD = 64 * 1024;

function encLen(n) {
  const out = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
}

function str(s) {
  const b = te.encode(s);
  return [b.length >> 8, b.length & 0xff, ...b];
}

function packet(first, body) {
  const head = [first, ...encLen(body.length)];
  const out = new Uint8Array(head.length + body.length);
  out.set(head, 0);
  out.set(body, head.length);
  return out;
}

/** 접속 주소 검사: 암호화된 wss:// 만 허용 (개발용 localhost 는 예외) */
export function isAllowedRelay(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'wss:') return true;
    return u.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

export class MqttWs {
  constructor(url, { onMessage, onState } = {}) {
    this.url = url;
    this.onMessage = onMessage || (() => {});
    this.onState = onState || (() => {});
    this.topics = new Set();
    this.up = false;
    this.closed = false;
    this.retry = 0;
    this.ws = null;
    this.buf = new Uint8Array(0);
    this.pid = 1;
    this.lastRx = 0;
    this.timer = null;
    this.retryTimer = null;
  }

  connect() {
    if (this.closed || this.ws) return;
    clearTimeout(this.retryTimer);
    let ws;
    try {
      ws = new WebSocket(this.url, 'mqtt');
    } catch {
      this._scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    const clientId = 'jk' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    ws.onopen = () => {
      const body = [...str('MQTT'), 4, 0x02, KEEPALIVE >> 8, KEEPALIVE & 0xff, ...str(clientId)];
      this._send(packet(0x10, body));
      this.lastRx = Date.now();
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') return;
      this.lastRx = Date.now();
      this._feed(new Uint8Array(ev.data));
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.buf = new Uint8Array(0);
      clearInterval(this.timer);
      if (this.up) {
        this.up = false;
        this.onState(false);
      }
      this._scheduleRetry();
    };
  }

  /** 앱이 다시 화면에 나왔을 때 등: 끊겨 있으면 바로 다시 붙는다 */
  kick() {
    if (this.closed) return;
    if (!this.ws) {
      this.retry = 0;
      this.connect();
    } else if (this.up && Date.now() - this.lastRx > KEEPALIVE * 1000) {
      this._ping();
    }
  }

  _scheduleRetry() {
    if (this.closed) return;
    const base = Math.min(60000, 2000 * 2 ** Math.min(this.retry, 5));
    this.retry++;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), base / 2 + Math.random() * base / 2);
  }

  _send(bytes) {
    try {
      if (this.ws && this.ws.readyState === 1) {
        this.ws.send(bytes);
        return true;
      }
    } catch {
      /* 끊긴 소켓 */
    }
    return false;
  }

  _ping() {
    this._send(new Uint8Array([0xc0, 0x00]));
  }

  _nextPid() {
    this.pid = (this.pid % 65535) + 1;
    return this.pid;
  }

  _feed(chunk) {
    const merged = new Uint8Array(this.buf.length + chunk.length);
    merged.set(this.buf, 0);
    merged.set(chunk, this.buf.length);
    let buf = merged;
    for (;;) {
      if (buf.length < 2) break;
      let len = 0;
      let mul = 1;
      let i = 1;
      let complete = false;
      for (; i < Math.min(buf.length, 5); i++) {
        len += (buf[i] & 0x7f) * mul;
        mul *= 128;
        if (!(buf[i] & 0x80)) {
          complete = true;
          i++;
          break;
        }
      }
      if (!complete) {
        if (buf.length >= 5) {
          this.ws && this.ws.close();
          return;
        }
        break;
      }
      if (buf.length < i + len) break;
      this._handle(buf[0], buf.subarray(i, i + len));
      buf = buf.subarray(i + len);
    }
    this.buf = buf.slice();
  }

  _handle(first, body) {
    const type = first >> 4;
    if (type === 2) {
      // CONNACK
      if (body[1] !== 0) {
        this.ws && this.ws.close();
        return;
      }
      this.up = true;
      this.retry = 0;
      for (const t of this.topics) this._sendSub(t);
      clearInterval(this.timer);
      this.timer = setInterval(() => {
        if (Date.now() - this.lastRx > KEEPALIVE * 2000) {
          this.ws && this.ws.close();
          return;
        }
        this._ping();
      }, (KEEPALIVE * 1000 * 2) / 3);
      this.onState(true);
    } else if (type === 3) {
      // PUBLISH
      const qos = (first >> 1) & 3;
      const tlen = (body[0] << 8) | body[1];
      const topic = td.decode(body.subarray(2, 2 + tlen));
      let off = 2 + tlen;
      if (qos > 0) {
        const pid = (body[off] << 8) | body[off + 1];
        off += 2;
        if (qos === 1) this._send(new Uint8Array([0x40, 0x02, pid >> 8, pid & 0xff]));
      }
      const payload = body.subarray(off);
      if (payload.length <= MAX_PAYLOAD && this.topics.has(topic)) this.onMessage(topic, payload.slice());
    }
    // SUBACK(9), UNSUBACK(11), PINGRESP(13): 할 일 없음 (lastRx 갱신으로 충분)
  }

  _sendSub(topic) {
    const pid = this._nextPid();
    this._send(packet(0x82, [pid >> 8, pid & 0xff, ...str(topic), 0]));
  }

  subscribe(topic) {
    this.topics.add(topic);
    if (this.up) this._sendSub(topic);
    else this.connect();
  }

  unsubscribe(topic) {
    if (!this.topics.delete(topic)) return;
    if (this.up) {
      const pid = this._nextPid();
      this._send(packet(0xa2, [pid >> 8, pid & 0xff, ...str(topic)]));
    }
  }

  publish(topic, payload) {
    if (!this.up) return false;
    const t = str(topic);
    const body = new Uint8Array(t.length + payload.length);
    body.set(t, 0);
    body.set(payload, t.length);
    return this._send(packet(0x30, body));
  }

  close() {
    this.closed = true;
    clearTimeout(this.retryTimer);
    clearInterval(this.timer);
    if (this.ws) {
      this._send(new Uint8Array([0xe0, 0x00]));
      try {
        this.ws.close();
      } catch {
        /* 이미 닫힘 */
      }
      this.ws = null;
    }
    this.up = false;
  }
}
