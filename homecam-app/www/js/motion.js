// 움직임 감지: 화면을 아주 작게(64x48) 줄여 흑백으로 바꾼 뒤,
// 직전 장면과 얼마나 많은 점이 바뀌었는지 센다. 일정 비율을 넘으면 "움직임".
// 모든 계산은 카메라 폰 안에서만 한다.

const W = 64;
const H = 48;
const N = W * H;

// 감도별: [점 하나가 '바뀌었다'고 볼 밝기 차이, 바뀐 점 비율 기준]
const LEVELS = {
  1: [30, 0.05],
  2: [24, 0.018],
  3: [18, 0.006],
};

export class MotionDetector {
  constructor(video, { onMotion, onLevel } = {}) {
    this.video = video;
    this.onMotion = onMotion || (() => {});
    this.onLevel = onLevel || (() => {});
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.prev = null;
    this.hits = 0;
    this.timer = null;
    this.warmUntil = 0;
    this.sensitivity = 2;
    this.enabled = true;
    this.level = 0;
  }

  start() {
    this.stop();
    this.warmup();
    this.timer = setInterval(() => this.tick(), 250);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.prev = null;
  }

  /** 카메라를 켜거나 바꾼 직후에는 밝기 자동 조절 때문에 몇 초 동안 무시 */
  warmup(ms = 3000) {
    this.warmUntil = Date.now() + ms;
    this.prev = null;
    this.hits = 0;
  }

  tick() {
    const v = this.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    this.ctx.drawImage(v, 0, 0, W, H);
    const px = this.ctx.getImageData(0, 0, W, H).data;
    const gray = new Uint8Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) gray[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
    const prev = this.prev;
    this.prev = gray;
    if (!prev) return;
    const [pixTh, ratioTh] = LEVELS[this.sensitivity] || LEVELS[2];
    let changed = 0;
    for (let i = 0; i < N; i++) if (Math.abs(gray[i] - prev[i]) > pixTh) changed++;
    const ratio = changed / N;
    this.level = Math.min(1, ratio / ratioTh / 2);
    this.onLevel(this.level);
    if (!this.enabled || Date.now() < this.warmUntil) {
      this.hits = 0;
      return;
    }
    this.hits = ratio > ratioTh ? this.hits + 1 : 0;
    if (this.hits >= 2) this.onMotion(ratio);
  }

  /** 지금 장면의 작은 사진 (영상 목록의 미리보기용) */
  thumbnail(width = 192) {
    const v = this.video;
    if (!v || !v.videoWidth) return '';
    const c = document.createElement('canvas');
    c.width = width;
    c.height = Math.round((width * v.videoHeight) / v.videoWidth);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.6);
  }
}
