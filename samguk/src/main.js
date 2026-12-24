import { Device } from '@apps-in-toss/web-framework';
import * as ads from './ads.js';
import { drawGame } from './draw.js';
import * as fx from './fx.js';
import * as S from './sim.js';
import * as tut from './tutorial.js';

const $ = (id) => document.getElementById(id);
const canvas = $('cv');
const ctx = canvas.getContext('2d');
const H = 680;
const SAVE_KEY = 'samguk-merge-v1';

function loadSave() {
  const base = { coins: 0, cleared: 0, atk: 0, wall: 0, mute: false, taught: false };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(SAVE_KEY)) };
  } catch {
    return base;
  }
}
const save = loadSave();
const persist = () => {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    /* 저장이 안 되면 이번 실행에서만 유지돼요 */
  }
};

let game = null;
let guide = null; // 첫 판 안내 중이면 객체
let result = null; // { won, settled, doubled }
let speed = 1;
let adShowing = false;
let dragFrom = null;
let dragAt = { x: 0, y: 0 };
let dragMoved = false;
let selected = null;

// ── 소리 ──
let audio = null;
const lastPlayed = {};
// 음 높이 목록을 순서대로 울려요
const SOUNDS = {
  summon: [[440], 0.07],
  merge2: [[523, 659], 0.09],
  merge3: [[523, 659, 784, 1047], 0.12],
  merge4: [[523, 659, 784, 1047, 1319], 0.13],
  skill: [[196, 294, 392, 587], 0.14],
  kill: [[220], 0.05],
  wall: [[90], 0.12],
  boss: [[130, 98], 0.35],
  wave: [[330], 0.2],
};
function beep(name) {
  if (save.mute || adShowing || document.hidden || !SOUNDS[name]) return;
  const now = performance.now();
  if (now - (lastPlayed[name] ?? 0) < 90) return;
  lastPlayed[name] = now;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const [notes, len] = SOUNDS[name];
    notes.forEach((freq, i) => {
      const at = audio.currentTime + i * len * 0.7;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + len);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + len);
    });
  } catch {
    /* 소리가 안 나도 게임은 계속돼요 */
  }
}
function buzz(type) {
  // 토스 앱 밖이거나 옛 버전이면 조용히 넘어가요
  try {
    Device.triggerHaptic({ type })?.catch(() => {});
  } catch {
    /* 진동 없음 */
  }
}
/** 효과를 화면에 넘기기 전에 소리와 진동을 내요 */
function feel(g) {
  for (const e of g.fx) {
    if (e.type === 'merge') {
      beep(`merge${e.tier}`);
      buzz(e.tier >= 3 ? 'success' : 'tap');
    } else if (e.type === 'skill') {
      buzz('confetti');
    } else if (e.type === 'die' && e.boss) {
      buzz('success');
    }
  }
}
const quiet = () => audio?.state === 'running' && audio.suspend();
document.addEventListener('visibilitychange', () => document.hidden && quiet());

// ── 화면 ──
function screen(name) {
  for (const id of ['lobby', 'result']) $(id).hidden = id !== name;
  $('bar').hidden = !game || name === 'result';
  $('skip').hidden = !guide || name != null;
}

function renderLobby() {
  $('coins').textContent = save.coins;
  $('mute').textContent = save.mute ? '🔇' : '🔊';
  $('stages').replaceChildren(
    ...S.STAGES.map((st, i) => {
      const b = document.createElement('button');
      b.className = 'stage';
      b.disabled = i > save.cleared;
      b.textContent = `${i + 1}. ${st.name}  —  ${st.boss}${i < save.cleared ? '  ✓' : i > save.cleared ? '  🔒' : ''}`;
      b.onclick = () => start(i);
      return b;
    }),
  );
  for (const [key, label] of [['atk', '공격력 +10%'], ['wall', '성벽 +20']]) {
    const b = $(`up-${key}`);
    const max = save[key] >= S.MAX_UPGRADE;
    const cost = S.upgradeCost(save[key]);
    b.textContent = `${label} (Lv.${save[key]})  ${max ? '최대' : `🪙${cost}`}`;
    b.disabled = max || save.coins < cost;
    b.onclick = () => {
      if (max || save.coins < cost) return;
      save.coins -= cost;
      save[key] += 1;
      persist();
      renderLobby();
    };
  }
}

function toLobby() {
  settle();
  game = null;
  guide = null;
  result = null;
  renderLobby();
  screen('lobby');
}

function start(i, teach = i === 0 && !save.taught && save.cleared === 0) {
  game = S.newGame(i, save);
  guide = teach ? tut.begin(game) : null;
  result = null;
  fx.reset();
  selected = dragFrom = null;
  adShowing = false; // 광고가 응답 없이 멈췄어도 새 판은 움직여요
  ads.load();
  screen(null);
}

function endGuide() {
  guide = null;
  selected = null;
  save.taught = true;
  persist();
  $('skip').hidden = true;
}

/** 패배 보상은 부활을 포기했을 때 딱 한 번 줘요. */
function settle() {
  if (!result || result.settled) return;
  result.settled = true;
  save.coins += S.loseReward(game);
  persist();
}

function finishGame() {
  const won = game.state === 'won';
  result = { won, settled: false, doubled: false };
  dragFrom = selected = null;
  if (won) {
    result.settled = true;
    save.coins += S.winReward(game.stageIndex);
    save.cleared = Math.max(save.cleared, game.stageIndex + 1);
    persist();
  } else if (game.revived || !ads.isReady()) {
    settle();
  }
  renderResult();
  screen('result');
}

function renderResult() {
  if (!result) return;
  const { won } = result;
  const reward = S.winReward(game.stageIndex);
  $('r-title').textContent = won ? '승리!' : '성벽이 무너졌어요';
  $('r-text').textContent = won
    ? `${game.stage.boss} 격파 · 🪙${result.doubled ? reward * 2 : reward}`
    : `${game.wave}/${game.stage.waves} 물결 · 패배 보상 🪙${S.loseReward(game)}`;

  const adBtn = $('r-ad');
  const offer = won ? !result.doubled : !game.revived && !result.settled;
  adBtn.hidden = !(offer && ads.isReady());
  adBtn.textContent = won ? `📺 광고 보고 보상 2배 (+🪙${reward})` : '📺 광고 보고 부활 (1번)';
  $('r-next').hidden = !(won && game.stageIndex + 1 < S.STAGES.length);
  $('r-retry').hidden = won;
}

$('r-ad').onclick = () => {
  let earned = false;
  const asked = result;
  const shown = ads.show({
    onReward: () => (earned = true),
    onClose: () => {
      adShowing = false;
      if (!asked || result !== asked) return; // 이미 화면을 떠났어요
      if (earned && result.won) {
        result.doubled = true;
        save.coins += S.winReward(game.stageIndex);
        persist();
      } else if (earned && S.revive(game)) {
        result = null;
        screen(null);
        return;
      }
      renderResult();
    },
  });
  if (shown) {
    adShowing = true;
    quiet();
  }
};
$('r-next').onclick = () => start(game.stageIndex + 1);
$('r-retry').onclick = () => {
  settle();
  start(game.stageIndex);
};
$('r-home').onclick = toLobby;
$('summon').onclick = () => {
  if (!game) return;
  if (guide) tut.summon(guide, game);
  else S.summon(game);
};
$('skip').onclick = endGuide;
$('teach').onclick = () => start(0, true);
$('speed').onclick = () => {
  speed = speed === 1 ? 2 : 1;
  $('speed').textContent = `${speed}×`;
};
let quitArmed = 0;
$('quit').onclick = () => {
  // 전투 중에는 두 번 눌러야 나가요 (실수 방지)
  if (game?.state === 'play' && Date.now() > quitArmed) {
    quitArmed = Date.now() + 2000;
    $('quit').textContent = '나갈까요?';
    setTimeout(() => ($('quit').textContent = '🏠'), 2000);
    return;
  }
  quitArmed = 0;
  $('quit').textContent = '🏠';
  toLobby();
};
$('mute').onclick = () => {
  save.mute = !save.mute;
  persist();
  $('mute').textContent = save.mute ? '🔇' : '🔊';
};
ads.onChange(renderResult);

// ── 끌어서 합치기 (눌러서 고르고 다시 눌러도 돼요) ──
function toGame(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: ((ev.clientX - r.left) / r.width) * S.W, y: ((ev.clientY - r.top) / r.height) * H };
}
function cellAt({ x, y }) {
  const col = Math.floor((x - S.GRID_X) / S.CELL);
  const row = Math.floor((y - S.GRID_Y) / S.CELL);
  return col >= 0 && col < S.COLS && row >= 0 && row < S.ROWS ? row * S.COLS + col : null;
}
canvas.addEventListener('pointerdown', (ev) => {
  if (!game || game.state !== 'play') return;
  dragAt = toGame(ev);
  const i = cellAt(dragAt);
  if (guide) {
    if (guide.step === 'skill' && i === tut.HERO_CELL && S.cast(game, i)) guide.step = 'summon';
    if (guide.step !== 'merge') return;
    if (selected === tut.RIGHT && i === tut.LEFT) {
      S.drop(game, selected, i);
      endGuide();
      return;
    }
    if (i !== tut.RIGHT) return;
  }
  if (selected != null && i != null && i !== selected) {
    S.drop(game, selected, i);
    selected = null;
    return;
  }
  if (i == null || !game.grid[i]) return;
  dragFrom = i;
  dragMoved = false;
  canvas.setPointerCapture(ev.pointerId);
});
canvas.addEventListener('pointermove', (ev) => {
  if (dragFrom == null) return;
  dragAt = toGame(ev);
  if (cellAt(dragAt) !== dragFrom) dragMoved = true;
});
canvas.addEventListener('pointerup', (ev) => {
  if (dragFrom == null) return;
  const from = dragFrom;
  dragFrom = null;
  if (guide) {
    const to = cellAt(toGame(ev));
    if (to === tut.LEFT && S.drop(game, from, to)) endGuide();
    else selected = from; // 톡 눌러 고른 뒤 왼쪽 병사를 눌러도 돼요
    return;
  }
  const bin = $('release').getBoundingClientRect();
  if (ev.clientX >= bin.left && ev.clientX <= bin.right && ev.clientY >= bin.top && ev.clientY <= bin.bottom) {
    S.release(game, from);
    selected = null;
    return;
  }
  const to = cellAt(toGame(ev));
  if (dragMoved && to != null) S.drop(game, from, to);
  // 게이지가 찬 장수를 톡 누르면 필살기 (대상이 없으면 그냥 고르기)
  if (!dragMoved && selected == null && S.cast(game, from)) return;
  selected = !dragMoved && selected !== from ? from : null;
});
canvas.addEventListener('pointercancel', () => (dragFrom = null));
$('release').onclick = () => {
  if (game && !guide && selected != null) S.release(game, selected);
  selected = null;
};

function fit() {
  const box = $('field');
  const scale = Math.min(box.clientWidth / S.W, box.clientHeight / H);
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${S.W * scale}px`;
  canvas.style.height = `${H * scale}px`;
  canvas.width = Math.round(S.W * scale * dpr);
  canvas.height = Math.round(H * scale * dpr);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
}
new ResizeObserver(fit).observe($('field'));

let last = 0;
let acc = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (game && !document.hidden && !adShowing) {
    for (acc += dt * speed; acc >= 1 / 60; acc -= 1 / 60) {
      if (guide) tut.update(guide, game);
      if (tut.frozen(guide)) {
        acc = 0;
        break;
      }
      S.step(game, 1 / 60);
    }
    for (const e of game.events) beep(e);
    game.events.length = 0;
    if (game.state !== 'play' && !result) finishGame();
  }
  if (game) {
    feel(game);
    fx.consume(game);
    if (!adShowing) fx.update(dt);
    const [sx, sy] = fx.shakeOffset();
    ctx.save();
    ctx.translate(sx, sy);
    drawGame(ctx, game, { dragFrom, dragAt, selected, popScale: fx.popScale, time: now / 1000 });
    fx.draw(ctx);
    ctx.restore();
    if (guide) tut.draw(ctx, guide, now / 1000);
    $('gold').textContent = game.gold;
    $('summon').disabled = guide ? guide.step !== 'summon' : game.gold < S.summonCost(game) || !S.emptyCells(game).length;
    $('summon').classList.toggle('pulse', guide?.step === 'summon');
    $('cost').textContent = S.summonCost(game);
  }
  requestAnimationFrame(loop);
}

$('skills').replaceChildren(
  ...Object.entries(S.SKILLS).map(([hero, k]) => {
    const row = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = hero;
    row.append(name, ` ${k.desc}`);
    return row;
  }),
);
ads.setupSafeArea();
ads.load();
renderLobby();
screen('lobby');
requestAnimationFrame(loop);
if (__TEST__) window.__samguk = { sim: S, save, get game() { return game; }, get guide() { return guide; } };
