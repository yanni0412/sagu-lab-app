// WebRTC 도우미: 데이터 채널로 영상 파일 보내기/받기

const CHUNK = 16 * 1024;
const HIGH = 1024 * 1024;

export function dcSend(dc, obj) {
  if (dc && dc.readyState === 'open') {
    try {
      dc.send(JSON.stringify(obj));
      return true;
    } catch {
      /* 닫히는 중 */
    }
  }
  return false;
}

function drained(dc) {
  if (dc.bufferedAmount < HIGH) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      dc.removeEventListener('bufferedamountlow', done);
      dc.removeEventListener('close', fail);
      resolve();
    };
    const fail = () => {
      dc.removeEventListener('bufferedamountlow', done);
      reject(new Error('연결이 끊겼어요'));
    };
    dc.addEventListener('bufferedamountlow', done);
    dc.addEventListener('close', fail, { once: true });
  });
}

/** 파일 하나를 조각내서 보낸다 (한 채널에서 한 번에 하나씩만 호출할 것) */
export async function sendBlob(dc, id, blob, mime) {
  dc.bufferedAmountLowThreshold = 256 * 1024;
  dcSend(dc, { op: 'clip-begin', id, size: blob.size, mime });
  for (let off = 0; off < blob.size; off += CHUNK) {
    if (dc.readyState !== 'open') throw new Error('연결이 끊겼어요');
    await drained(dc);
    dc.send(await blob.slice(off, off + CHUNK).arrayBuffer());
  }
  dcSend(dc, { op: 'clip-end', id });
}

/** 받는 쪽: clip-begin → 조각들 → clip-end 를 모아 Blob 으로 */
export class BlobReceiver {
  constructor() {
    this.cur = null;
    this.waiters = new Map();
  }

  want(id, onProgress) {
    return new Promise((resolve, reject) => {
      this.waiters.set(id, { resolve, reject, onProgress });
    });
  }

  /** 처리했으면 true */
  handle(data) {
    if (typeof data !== 'string') {
      if (!this.cur) return true;
      this.cur.parts.push(data);
      this.cur.got += data.byteLength;
      const w = this.waiters.get(this.cur.id);
      w && w.onProgress && w.onProgress(this.cur.got / Math.max(1, this.cur.size));
      return true;
    }
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return false;
    }
    if (m.op === 'clip-begin') {
      this.cur = { id: m.id, size: m.size, mime: m.mime, parts: [], got: 0 };
      return true;
    }
    if (m.op === 'clip-end' && this.cur && this.cur.id === m.id) {
      const blob = new Blob(this.cur.parts, { type: this.cur.mime || 'video/webm' });
      const w = this.waiters.get(m.id);
      this.waiters.delete(m.id);
      this.cur = null;
      w && w.resolve(blob);
      return true;
    }
    if (m.op === 'clip-missing') {
      const w = this.waiters.get(m.id);
      this.waiters.delete(m.id);
      w && w.reject(new Error('카메라에 그 영상이 없어요 (이미 지워졌을 수 있어요)'));
      return true;
    }
    return false;
  }

  failAll(err) {
    for (const w of this.waiters.values()) w.reject(err);
    this.waiters.clear();
    this.cur = null;
  }
}

/** 영상 품질 상한 (오래된 폰 발열·데이터 절약) */
export function capBitrate(pc, bps) {
  for (const sender of pc.getSenders()) {
    if (!sender.track || sender.track.kind !== 'video') continue;
    try {
      const p = sender.getParameters();
      if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      p.encodings[0].maxBitrate = bps;
      sender.setParameters(p).catch(() => {});
    } catch {
      /* 지원 안 함 */
    }
  }
}

const scripts = new Map();
export function loadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(
      src,
      new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = () => resolve();
        s.onerror = () => {
          scripts.delete(src);
          reject(new Error(`${src} 를 불러오지 못했어요`));
        };
        document.head.append(s);
      })
    );
  }
  return scripts.get(src);
}
