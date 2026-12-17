// 암호화: 연결 코드(32바이트 비밀값) 하나에서
//  - 중계 서버에서 쓸 "방 이름"(topic)과
//  - 모든 연결 메시지를 잠그는 AES-256-GCM 열쇠를 만든다 (HKDF-SHA256).
// 중계 서버는 무작위 방 이름과 암호문만 본다. 연결 코드는 두 폰 밖으로 나가지 않는다.

import { b64u, fromB64u, randBytes, toHex } from './util.js';

const te = new TextEncoder();
const td = new TextDecoder();
const SALT = te.encode('jikimicam-v1');
const PREFIX = 'jikimicam:1?';

export function newSecret() {
  return b64u(randBytes(32));
}

export function isValidSecret(secret) {
  try {
    return typeof secret === 'string' && fromB64u(secret).length === 32;
  } catch {
    return false;
  }
}

/** 연결 코드 → {id, topic, key, safety} */
export async function deriveChannel(secret) {
  const raw = fromB64u(secret);
  if (raw.length !== 32) throw new Error('연결 코드가 올바르지 않습니다');
  const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey', 'deriveBits']);
  const topicBits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: SALT, info: te.encode('topic') },
    base,
    128
  );
  const safetyBits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: SALT, info: te.encode('safety') },
    base,
    32
  );
  const key = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: SALT, info: te.encode('enc') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const id = toHex(topicBits);
  const s = toHex(safetyBits).toUpperCase();
  return { id, topic: `jikimicam/v1/${id}`, key, safety: `${s.slice(0, 4)}-${s.slice(4, 8)}` };
}

/** 객체 → [IV 12바이트 | 암호문]. aad(방 이름)가 다르면 열리지 않는다. */
export async function seal(key, obj, aad) {
  const iv = randBytes(12);
  // 길이로 내용을 짐작하지 못하게 1KB 단위로 공백을 채운다 (JSON 은 뒤쪽 공백을 무시)
  const json = te.encode(JSON.stringify(obj));
  const padded = new Uint8Array(Math.ceil((json.length + 1) / 1024) * 1024).fill(0x20);
  padded.set(json, 0);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, padded);
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ct), 12);
  return out;
}

/** 열쇠가 다르거나 내용이 한 글자라도 바뀌었으면 null */
export async function open(key, bytes, aad) {
  try {
    const a = new Uint8Array(bytes);
    if (a.length < 12 + 16) return null;
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: a.subarray(0, 12), additionalData: te.encode(aad) },
      key,
      a.subarray(12)
    );
    return JSON.parse(td.decode(pt));
  } catch {
    return null;
  }
}

/** QR/복사용 연결 코드 문자열 */
export function encodePairing({ secret, name, relays }) {
  const p = new URLSearchParams();
  p.set('k', secret);
  if (name) p.set('n', name.slice(0, 40));
  if (relays && relays.length) p.set('r', relays.join(' '));
  return PREFIX + p.toString();
}

export function decodePairing(text) {
  const t = String(text || '').trim();
  const at = t.indexOf(PREFIX);
  if (at < 0) return null;
  const p = new URLSearchParams(t.slice(at + PREFIX.length).split(/\s/)[0]);
  const secret = p.get('k');
  if (!isValidSecret(secret)) return null;
  const relays = (p.get('r') || '').split(' ').filter(Boolean);
  return { secret, name: (p.get('n') || '카메라').slice(0, 40), relays };
}
