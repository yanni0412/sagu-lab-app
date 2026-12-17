// 움직임 녹화: 움직임이 보이면 녹화를 시작하고,
// 움직임이 멈춘 뒤 8초가 지나면(또는 최대 60초가 되면) 끊어서 보관함에 저장한다.

import { addClip, enforce } from './clips.js';
import { randHex } from './util.js';

const POST_MS = 8000;
const MAX_MS = 60000;

function pickMime(hasAudio) {
  const list = hasAudio
    ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4']
    : ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm', 'video/mp4'];
  return list.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

export class MotionRecorder {
  constructor({ getStream, getThumb, getRules, onSaved, onState }) {
    this.getStream = getStream;
    this.getThumb = getThumb;
    this.getRules = getRules;
    this.onSaved = onSaved || (() => {});
    this.onState = onState || (() => {});
    this.rec = null;
    this.stopAt = 0;
    this.timer = null;
  }

  get recording() {
    return !!this.rec;
  }

  motion() {
    const now = Date.now();
    this.stopAt = now + POST_MS;
    if (!this.rec) this._start();
  }

  _start() {
    const stream = this.getStream();
    if (!stream || !window.MediaRecorder) return;
    const hasAudio = stream.getAudioTracks().length > 0;
    const mime = pickMime(hasAudio);
    let rec;
    try {
      rec = new MediaRecorder(stream, {
        mimeType: mime || undefined,
        videoBitsPerSecond: 700000,
        audioBitsPerSecond: 32000,
      });
    } catch (e) {
      console.warn('녹화 시작 실패', e);
      return;
    }
    const chunks = [];
    const clip = { id: `${Date.now()}-${randHex(3)}`, start: Date.now(), thumb: this.getThumb(), kind: 'motion' };
    rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      clearInterval(this.timer);
      if (this.rec === rec) this.rec = null;
      this.onState(false);
      const blob = new Blob(chunks, { type: rec.mimeType || mime || 'video/webm' });
      if (blob.size < 2000) return;
      clip.dur = (Date.now() - clip.start) / 1000;
      clip.size = blob.size;
      clip.mime = blob.type;
      clip.blob = blob;
      try {
        await addClip(clip);
        await enforce(this.getRules());
        const { blob: _drop, ...info } = clip;
        this.onSaved(info);
      } catch (e) {
        console.warn('영상 저장 실패', e);
      }
    };
    rec.start(1000);
    this.rec = rec;
    this.onState(true);
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      const now = Date.now();
      if (now >= this.stopAt || now - clip.start >= MAX_MS) this.stop();
    }, 500);
  }

  stop() {
    clearInterval(this.timer);
    const rec = this.rec;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        this.rec = null;
      }
    }
  }
}
