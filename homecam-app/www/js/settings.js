// 설정 저장 (이 폰 안의 앱 전용 저장소에만 저장, 백업·전송 안 함)

const KEY = 'jikimicam.settings.v1';

const DEFAULTS = {
  role: null, // 'camera' | 'viewer'
  relays: [], // 비어 있으면 기본 공개 중계 서버 사용
  stun: null, // null 이면 기본 STUN, [] 이면 사용 안 함
  turn: { url: '', user: '', pass: '' },
  cam: {
    secret: '',
    name: '거실',
    started: false,
    autoStart: true, // 폰이 다시 켜지면 자동으로 지켜보기 (안드로이드 앱에서만)
    audio: false, // 소리 전송/녹음: 법적 이유로 기본 꺼짐
    quality: 'sd', // sd: 640x480, hd: 1280x720
    facing: 'environment',
    motion: true,
    sensitivity: 2, // 1 낮음, 2 보통, 3 높음
    record: true,
    keepDays: 7,
    maxMB: 1000,
    ntfyOn: false,
    ntfyServer: 'https://ntfy.sh',
    ntfyTopic: '',
    eventsDay: '',
    eventsToday: 0,
  },
  viewer: {
    cams: [], // [{secret, name, relays, addedAt}]
  },
};

function merge(base, over) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  if (!over || typeof over !== 'object') return out;
  for (const [k, v] of Object.entries(over)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = merge(base[k], v);
    } else if (k in base) {
      out[k] = v;
    }
  }
  return out;
}

export function load() {
  try {
    return merge(DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}'));
  } catch {
    return merge(DEFAULTS, {});
  }
}

export function save(s) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function update(fn) {
  const s = load();
  fn(s);
  save(s);
  return s;
}

export function iceServers(s) {
  const list = [];
  const stun = s.stun === null ? ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] : s.stun;
  if (stun && stun.length) list.push({ urls: stun });
  if (s.turn && s.turn.url) {
    list.push({ urls: s.turn.url.split(/[\s,]+/).filter(Boolean), username: s.turn.user, credential: s.turn.pass });
  }
  return list;
}
