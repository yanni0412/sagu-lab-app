// 움직임 영상 보관함 (카메라 폰 안의 IndexedDB, 앱 전용 공간)
// 오래된 영상부터 자동으로 지워서 용량/보관 기간을 지킨다.

const DB_NAME = 'jikimicam';
const STORE = 'clips';
let dbp = null;

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
        s.createIndex('start', 'start');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

function tx(mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const t = d.transaction(STORE, mode);
        const s = t.objectStore(STORE);
        let result;
        Promise.resolve(fn(s, (v) => (result = v))).catch(reject);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

const meta = (c) => ({ id: c.id, start: c.start, dur: c.dur, size: c.size, mime: c.mime, thumb: c.thumb, kind: c.kind || 'motion' });

export function addClip(clip) {
  return tx('readwrite', (s) => {
    s.put(clip);
  });
}

/** 최신순 목록 (영상 본체 없이 정보만) */
export function listClips() {
  return tx('readonly', (s, set) => {
    const out = [];
    const req = s.index('start').openCursor(null, 'prev');
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return set(out);
      out.push(meta(cur.value));
      cur.continue();
    };
  });
}

export function getClip(id) {
  return tx('readonly', (s, set) => {
    const req = s.get(id);
    req.onsuccess = () => set(req.result || null);
  });
}

export function deleteClip(id) {
  return tx('readwrite', (s) => {
    s.delete(id);
  });
}

export function clearClips() {
  return tx('readwrite', (s) => {
    s.clear();
  });
}

export async function usage() {
  const list = await listClips();
  return { count: list.length, bytes: list.reduce((a, c) => a + (c.size || 0), 0) };
}

/** 보관 규칙 적용: 기간이 지난 것, 용량을 넘는 오래된 것부터 삭제 */
export async function enforce({ keepDays, maxMB }) {
  const list = await listClips(); // 최신순
  const cutoff = Date.now() - keepDays * 86400000;
  const max = maxMB * 1024 * 1024;
  let total = 0;
  const doomed = [];
  for (const c of list) {
    total += c.size || 0;
    if (c.start < cutoff || total > max) doomed.push(c.id);
  }
  for (const id of doomed) await deleteClip(id);
  return doomed.length;
}

/** 브라우저가 공간 부족 때 마음대로 지우지 않도록 요청 */
export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
  } catch {
    /* 무시 */
  }
}
