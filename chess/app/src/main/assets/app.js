(function () {
  'use strict';
  var E = Engine;
  var BT = window.AndroidBT || null; // provided by the Android app only
  var PROTOCOL = 1;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text; // never innerHTML: device names come from strangers
    return n;
  }
  function svg(piece) {
    return '<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">' + PIECE_SVG[piece] + '</svg>';
  }
  function button(parent, label, fn, cls) {
    var b = el('button', cls || 'ghost', label);
    b.onclick = fn;
    parent.appendChild(b);
    return b;
  }
  function load(k, d) {
    try { var v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } // false is a value
  }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  // ---------- sound & particles ----------
  var soundOn = load('sound', true), audio = null;
  function audioContext() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!soundOn || !AC) return null;
    audio = audio || new AC();
    if (audio.state === 'suspended') audio.resume();
    return audio;
  }
  function beep(freq, dur, type, delay) {
    if (!audioContext()) return;
    var t = audio.currentTime + (delay || 0), o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + dur);
  }
  var SOUND = {
    move: function () { beep(320, 0.08); },
    capture: function () { beep(160, 0.14, 'square'); },
    check: function () { beep(660, 0.12); beep(880, 0.16, 'triangle', 0.1); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { beep(f, 0.25, 'triangle', i * 0.12); }); },
    wrong: function () { beep(140, 0.25, 'sawtooth'); }
  };

  var parts = [], animating = false;
  var use3d = load('view3d', true), threat = [];
  function is3d() { return use3d && $('boardWrap').classList.contains('three'); }
  var ANGLES = [['mid', '비스듬히'], ['low', '낮게'], ['top', '위에서']];
  var look = load('look', { angle: 'mid', badges: true });
  function applyLook() {
    Board3D.configure(look);
    var a = ANGLES.filter(function (x) { return x[0] === look.angle; })[0] || ANGLES[0];
    $('angle').textContent = '📐 각도: ' + a[1];
    $('badges').textContent = '🔤 기호: ' + (look.badges ? '켬' : '끔');
  }
  // Switches between the 3D scene and the flat board (also the fallback without WebGL).
  function applyView() {
    var ok = use3d && !$('game').hidden && Board3D.init($('boardWrap'), function (list) { tap(meant(list)); });
    $('boardWrap').classList.toggle('three', !!ok);
    $('view').textContent = use3d ? '3D' : '2D';
    $('angle').hidden = $('badges').hidden = !ok;
    $('fun').textContent = '🎭 재미: ' + (funOn ? '켬' : '끔');
    if (ok) { applyLook(); Board3D.resize(); }
  }
  function burst(square, color, n) {
    var cv = $('fx'), size = cv.clientWidth, dpr = window.devicePixelRatio || 1;
    cv.width = cv.height = size * dpr;
    var p = xy(square), cell = size / 8, at = is3d() ? Board3D.project(square) : [(p[0] + 0.5) * cell, (p[1] + 0.5) * cell];
    var x = at[0], y = at[1];
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, v = (0.3 + Math.random()) * cell * 0.09;
      parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - cell * 0.03, life: 1, c: color, r: 2 + Math.random() * 3 });
    }
    if (!animating) { animating = true; requestAnimationFrame(tick); }
  }
  function tick() {
    var cv = $('fx'), ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    parts = parts.filter(function (p) { return p.life > 0; });
    parts.forEach(function (p) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.life -= 0.025;
      ctx.globalAlpha = Math.max(p.life, 0); ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
    });
    animating = parts.length > 0;
    if (animating) requestAnimationFrame(tick);
  }

  // ---------- characters ----------
  var funOn = load('fun', true);
  var master = null;
  function voice(name, delay) {
    var ctx = audioContext();
    if (!ctx) return;
    if (!master) { // keeps overlapping voices from clipping
      master = ctx.createDynamicsCompressor();
      master.connect(ctx.destination);
    }
    Fun.VOICE[name](ctx, master, ctx.currentTime + (delay || 0));
  }

  // A comic speech bubble over a square.
  function say(square, text, delay, cls) {
    var game = G.id;
    setTimeout(function () {
      if (G.id !== game || screen !== 'game') return;
      var wrap = $('boardWrap'), size = wrap.clientWidth, p = xy(square);
      var at = is3d() ? Board3D.project(square, 1.35) : [(p[0] + 0.5) * size / 8, p[1] * size / 8];
      var b = el('div', 'bubble' + (cls ? ' ' + cls : ''), text);
      b.style.left = Math.max(48, Math.min(size - 48, at[0])) + 'px';
      b.style.top = Math.max(16, at[1]) + 'px';
      wrap.appendChild(b);
      setTimeout(function () { b.remove(); }, 1300);
    }, delay || 0);
  }

  // Voice and words for a move just played.
  function perform(m, check) {
    var t = m.piece.toLowerCase();
    voice(t);
    say(m.to, Fun.SAY[m.captured ? 'take' : 'move'][t], 120);
    if (m.captured) {
      voice('hit', 0.5); voice('ouch', 0.62);
      say(m.to, Fun.SAY.ouch[G.moves.length % Fun.SAY.ouch.length], 620, 'ouch victim');
    }
    if (check) say(E.kingSquare(state().board, state().turn), Fun.SAY.check, 800, 'ouch');
    if (!is3d() && pieceEls[m.to]) { // the flat board gets a simpler wiggle
      var art = pieceEls[m.to].firstChild;
      art.getBoundingClientRect();
      art.setAttribute('class', 'act act-' + t);
    }
  }

  // ---------- screens ----------
  var screen = 'home';
  var TITLES = { home: '체스 아카데미', lessons: '배우기', ai: 'AI 대전', bt: '블루투스 대전', game: '대국' };
  function show(id) {
    screen = id;
    ['home', 'lessons', 'ai', 'bt', 'game'].forEach(function (s) { $(s).hidden = s !== id; });
    $('title').textContent = TITLES[id];
    $('back').hidden = id === 'home';
    window.scrollTo(0, 0);
  }
  function modal(title, text, buttons) {
    $('mTitle').textContent = title;
    $('mText').textContent = text || '';
    var box = $('mButtons'); box.textContent = '';
    buttons.forEach(function (b) {
      var n = button(box, b[0], function () { $('modal').hidden = true; if (b[1]) b[1](); });
      if (b[2]) n.innerHTML = svg(b[2]); // our own piece art only
    });
    $('modal').hidden = false;
  }

  // ---------- game state ----------
  var G = null, sel = -1, hintSquares = [], pieceEls = {};

  function newGame(mode, opts) {
    var s = (opts && opts.state) || E.parse((opts && opts.fen) || E.START);
    G = { mode: mode, states: [s], keys: [E.key(s)], moves: [], sans: [], mine: (opts && opts.color) || 'w', over: null, busy: false, step: 0,
          level: opts && opts.level, lesson: opts && opts.lesson, replay: opts && opts.replay, start: s,
          practice: opts && opts.practice, id: (G ? G.id : 0) + 1 };
    sel = -1; hintSquares = []; threat = []; parts = [];
    $('coach').textContent = '';
    $('board').textContent = ''; pieceEls = {};
    buildSquares();
    $('modal').hidden = true;
    show('game');
    applyView();
    if (window.Board3D) Board3D.reset();
    actions();
    render();
    if (mode === 'ai') aiTurn();
  }
  function state() { return G.states[G.states.length - 1]; }
  function flipped() { return G.mine === 'b'; }
  function xy(i) { return flipped() ? [7 - i % 8, 7 - (i >> 3)] : [i % 8, i >> 3]; }

  var squares = [];
  function buildSquares() {
    squares = [];
    for (var i = 0; i < 64; i++) {
      var p = xy(i), d = el('div', 'sq' + ((p[0] + p[1]) % 2 ? ' dark' : ''));
      d.style.left = p[0] * 12.5 + '%'; d.style.top = p[1] * 12.5 + '%';
      d.dataset.sq = E.name(i);
      if (p[0] === 0) d.appendChild(el('span', 'coord rank', E.name(i)[1]));
      if (p[1] === 7) d.appendChild(el('span', 'coord file', E.name(i)[0]));
      d.onclick = tap.bind(null, i);
      $('board').appendChild(d);
      squares.push(d);
    }
  }

  // Keep piece elements between renders so that moves slide.
  function renderPieces() {
    var b = state().board, last = G.moves[G.moves.length - 1], next = {};
    if (last && pieceEls[last.from] && G.shown !== G.moves.length) {
      if (pieceEls[last.to]) pieceEls[last.to].remove();
      pieceEls[last.to] = pieceEls[last.from]; delete pieceEls[last.from];
      if (last.castle) {
        var rf = last.castle === 'k' ? last.to + 1 : last.to - 2, rt = last.castle === 'k' ? last.to - 1 : last.to + 1;
        pieceEls[rt] = pieceEls[rf]; delete pieceEls[rf];
      }
    }
    G.shown = G.moves.length;
    for (var i = 0; i < 64; i++) {
      var n = pieceEls[i];
      if (!b[i]) { if (n) n.remove(); continue; }
      if (!n) { n = el('div', 'piece'); $('board').appendChild(n); }
      if (n.dataset.p !== b[i]) { n.dataset.p = b[i]; n.innerHTML = svg(b[i]); }
      var p = xy(i);
      n.style.transform = 'translate(' + p[0] * 100 + '%,' + p[1] * 100 + '%)';
      next[i] = n;
    }
    pieceEls = next;
  }

  function render() {
    var s = state(), last = G.moves[G.moves.length - 1];
    var targets = sel >= 0 ? E.legalMoves(s).filter(function (m) { return m.from === sel; }) : [];
    var checked = E.inCheck(s) ? E.kingSquare(s.board, s.turn) : -1;
    squares.forEach(function (d, i) {
      var t = targets.filter(function (m) { return m.to === i; })[0];
      d.classList.toggle('sel', i === sel);
      d.classList.toggle('last', !!last && (last.from === i || last.to === i));
      d.classList.toggle('check', i === checked);
      d.classList.toggle('dot', !!t);
      d.classList.toggle('full', !!(t && t.captured));
      d.classList.toggle('hint', hintSquares.indexOf(i) >= 0);
      d.classList.toggle('threat', threat.indexOf(i) >= 0);
    });
    renderPieces();
    var action = funOn ? G.action : null;
    G.action = null; // act a move out only once, never on undo or replay seeking
    if (is3d()) Board3D.update({ board: s.board, flipped: flipped(), sel: sel, targets: targets, check: checked,
      last: last ? [last.from, last.to] : [], hint: hintSquares, threat: threat, action: action,
      mated: G.over && G.mated !== undefined ? G.mated : -1 });
    renderTaken();
    var out = [];
    var lead = G.start.turn === 'b' ? 1 : 0;
    G.sans.forEach(function (m, i) { var n = i + lead; out.push((n % 2 ? (i ? '' : '1… ') : (n / 2 + 1) + '. ') + m); });
    $('moves').textContent = out.join(' ');
    $('moves').scrollLeft = 1e6;
    info();
  }

  function renderTaken() {
    var mine = G.mine, rows = { w: [], b: [] }, score = 0;
    G.moves.forEach(function (m) { if (m.captured) rows[E.colorOf(m.piece)].push(m.captured); });
    state().board.forEach(function (p) { if (p) score += (E.colorOf(p) === mine ? 1 : -1) * E.VALUE[p.toLowerCase()]; });
    [['myTaken', mine, score], ['oppTaken', E.other(mine), -score]].forEach(function (r) {
      var n = $(r[0]);
      n.innerHTML = rows[r[1]].map(svg).join('');
      if (r[2] >= 100 && !studying()) n.appendChild(el('span', '', '\u00a0 +' + Math.round(r[2] / 100)));
    });
  }

  function info() {
    var box = $('info'); box.textContent = '';
    if (studying()) {
      box.appendChild(el('b', '', (G.lesson || G.replay).title));
      box.appendChild(el('div', '', G.lesson ? G.lesson.goal : G.replay.who + ' · ' + G.moves.length + '/' + G.replay.tokens.length + '수'));
      return;
    }
    var turn = state().turn, who;
    if (G.over) who = G.over;
    else if (G.mode === 'local') who = (turn === 'w' ? '백' : '흑') + ' 차례';
    else who = turn === G.mine ? '내 차례' : (G.mode === 'ai' ? 'AI 생각 중…' : '상대 차례');
    box.appendChild(el('b', '', who));
    if (G.mode === 'bt') box.appendChild(el('div', '', '📡 ' + (btPeer || '상대') + ' · 나는 ' + (G.mine === 'w' ? '백' : '흑')));
  }

  function actions() {
    var a = $('actions'); a.textContent = '';
    if (G.mode === 'ai') {
      button(a, '💡 힌트', hint);
      button(a, '↶ 무르기', undo);
      button(a, G.practice ? '↻ 처음부터' : '새 대국', restart);
      if (G.practice) button(a, '목록', openLessons);
    } else if (G.mode === 'local') {
      button(a, '↶ 무르기', undo);
      button(a, '새 대국', function () { newGame('local'); });
    } else if (G.mode === 'bt') {
      button(a, '🤝 무승부 제안', offerDraw);
      button(a, '🏳 기권', function () {
        if (G.over) return;
        modal('기권할까요?', '', [['기권', function () { if (!G.over) { send({ t: 'resign' }); finish(E.other(G.mine), '기권'); } }], ['취소']]);
      });
      button(a, '🔁 재대국', askRematch);
    } else if (G.mode === 'replay') {
      button(a, '⏮', function () { seek(0); });
      button(a, '◀', function () { seek(G.moves.length - 1); });
      button(a, '▶', function () { seek(G.moves.length + 1); });
      button(a, '⏯ 자동', autoPlay);
      button(a, '🎯 수 맞히기', function () { guess(G.replay); });
      button(a, '⚔️ AI와 실전', function () { practise(state(), state().turn); });
      button(a, '목록', openLessons);
    } else {
      button(a, '💡 힌트', function () {
        var word = G.lesson.tokens[G.step];
        if (!word || G.busy || state().turn !== G.mine) return;
        var m = E.fromSan(state(), word);
        hintSquares = [m.from];
        $('coach').textContent = G.lesson.hint || '다음 수: ' + word;
        render();
      });
      button(a, '↻ 다시', function () { startLesson(G.lesson); });
      button(a, '⚔️ AI와 실전', function () {
        var l = G.lesson;
        practise(l.opening ? positionAfter(l.fen, l.line) : E.parse(l.fen), l.you || E.parse(l.fen).turn);
      });
      button(a, '목록', openLessons);
    }
  }

  function studying() { return G.mode === 'lesson' || G.mode === 'replay'; }

  function restart() {
    newGame(G.mode, { level: G.level, color: G.mine, state: G.start, practice: G.practice });
  }

  // ---------- moving ----------
  function myTurn() {
    if (!G || G.over || G.busy) return false;
    if (G.mode === 'replay') return false;
    return G.mode === 'local' || state().turn === G.mine;
  }

  // Tall pieces overlap in 3D: prefer a legal destination, then a piece that can be picked up.
  function meant(list) {
    if (!myTurn()) return list[0];
    var moves = E.legalMoves(state());
    var target = list.filter(function (i) { return moves.some(function (m) { return m.from === sel && m.to === i; }); })[0];
    var own = list.filter(function (i) { return moves.some(function (m) { return m.from === i; }); });
    // Tapping the same spot again steps to the piece behind.
    return target !== undefined ? target : own.length ? own[(own.indexOf(sel) + 1) % own.length] : list[0];
  }

  function tap(i) {
    if (!myTurn()) return;
    var s = state();
    if (sel >= 0) {
      var moves = E.legalMoves(s).filter(function (m) { return m.from === sel && m.to === i; });
      if (moves.length) {
        sel = -1;
        if (moves[0].promo) return choosePromotion(moves);
        return userMove(moves[0]);
      }
    }
    sel = E.colorOf(s.board[i]) === s.turn && i !== sel ? i : -1;
    render();
    if (sel >= 0 && funOn && is3d()) Board3D.emote(sel, 'hop');
  }

  function choosePromotion(moves) {
    var white = state().turn === 'w', game = G.id, ply = G.moves.length;
    modal('승진할 말 선택', '', moves.map(function (m) {
      return ['', function () { if (G.id === game && G.moves.length === ply && !G.over) userMove(m); },
        white ? m.promo.toUpperCase() : m.promo];
    }));
  }

  function userMove(m) {
    hintSquares = [];
    if (G.mode === 'lesson') return lessonMove(m);
    var ply = G.moves.length;
    play(m);
    if (G.mode === 'bt') send({ t: 'move', n: ply, m: E.uci(m) });
    if (G.mode === 'ai') {
      $('coach').textContent = '';
      if (!G.over && E.hanging(state(), G.mine).indexOf(m.to) >= 0)
        $('coach').textContent = '⚠️ 방금 옮긴 말이 손해를 보며 잡힐 수 있어요. ‘무르기’로 다시 생각해 볼 수 있어요.';
      aiTurn();
    }
  }

  function play(m) {
    var s = state(), n = E.apply(s, m);
    G.sans.push(E.san(s, m));
    G.moves.push(m); G.states.push(n); G.keys.push(E.key(n));
    var st = studying() ? { check: E.inCheck(n) } : E.status(n, G.keys);
    G.action = m;
    render();
    if (funOn) {
      perform(m, st.check);
      if (m.captured) burst(m.to, '#ffb347', 24);
      if (is3d() && st.check) Board3D.emote(E.kingSquare(n.board, n.turn), 'tremble');
      if (st.over && st.winner) {
        var loser = E.kingSquare(n.board, E.other(st.winner));
        G.mated = loser;
        if (is3d()) Board3D.celebrate(loser, n.board.map(function (p, i) { return E.colorOf(p) === st.winner ? i : -1; }).filter(function (i) { return i >= 0; }));
        say(loser, Fun.SAY.mate, 900, 'ouch');
      }
    } else if (m.captured) { SOUND.capture(); burst(m.to, '#ffb347', 36); } else SOUND.move();
    if (st.check) SOUND.check();
    if (st.over) finish(st.winner, st.reason);
  }

  function finish(winner, reason) {
    if (G.over) return;
    var text = winner === null ? '무승부' : G.mode === 'local' ? (winner === 'w' ? '백' : '흑') + ' 승리' : winner === G.mine ? '승리!' : '패배';
    G.over = text + ' · ' + reason;
    sel = -1;
    if (winner !== null && (G.mode === 'local' || winner === G.mine)) {
      SOUND.win();
      var k = E.kingSquare(state().board, E.other(winner));
      ['#f2b84b', '#5aa9e6', '#6fcf7f'].forEach(function (c) { burst(k, c, 50); });
    }
    render();
    var game = G.id, ply = G.moves.length;
    function announce() {
      if (G.id !== game || G.moves.length !== ply || screen !== 'game') return;
      modal(text, reason, G.mode === 'bt' ? [['재대국', askRematch], ['판 보기']] : [[G.practice ? '처음부터' : '새 대국', restart], ['판 보기']]);
    }
    // Let the king fall before the result covers the board.
    if (funOn && is3d() && winner !== null) setTimeout(announce, 2200);
    else announce();
  }

  function undo() {
    if (!G.moves.length) return;
    G.id++; G.busy = false; G.over = null; // cancels a pending AI reply
    do { G.moves.pop(); G.sans.pop(); G.states.pop(); G.keys.pop(); } while (G.mode === 'ai' && G.moves.length && state().turn !== G.mine);
    sel = -1; hintSquares = []; $('coach').textContent = ''; G.shown = G.moves.length;
    render();
    if (G.mode === 'ai') aiTurn();
  }

  // ---------- AI ----------
  var LEVELS = { 1: { depth: 1, noise: 180 }, 2: { depth: 2, noise: 30 }, 3: { depth: 4, noise: 4 } };
  function aiTurn() {
    if (G.over || state().turn === G.mine) return;
    var game = G.id;
    G.busy = true;
    setTimeout(function () {
      if (G.id !== game || G.mode !== 'ai') return;
      var lv = LEVELS[G.level], best = E.analyse(state(), lv.depth, lv.noise, G.keys)[0];
      G.busy = false;
      if (best) play(best.move);
    }, 350);
  }

  function reason(s, m) {
    var n = E.apply(s, m), why = [];
    if (E.inCheck(n)) why.push(E.legalMoves(n).length ? '체크로 상대를 압박' : '체크메이트!');
    if (m.captured) why.push('상대 말을 잡기');
    if (m.castle) why.push('왕을 안전하게 (캐슬링)');
    if (E.hanging(s, s.turn).indexOf(m.from) >= 0) why.push('위험한 말 피하기');
    var t = m.piece.toLowerCase();
    if (s.full <= 10 && (t === 'n' || t === 'b') && (m.from >> 3) === (s.turn === 'w' ? 7 : 0)) why.push('말 전개');
    if (s.full <= 10 && t === 'p' && ['d4', 'e4', 'd5', 'e5'].indexOf(E.name(m.to)) >= 0) why.push('중앙 차지');
    return why.join(', ') || '말의 위치를 더 좋게';
  }

  function hint() {
    if (!myTurn()) return;
    var game = G.id, ply = G.moves.length;
    $('coach').textContent = '생각 중…';
    setTimeout(function () {
      if (G.id !== game || G.moves.length !== ply) return;
      var s = state(), best = E.analyse(s, 3, 0, G.keys)[0];
      if (!best) return;
      hintSquares = [best.move.from, best.move.to];
      $('coach').textContent = '추천: ' + E.san(s, best.move) + ' — ' + reason(s, best.move);
      render();
    }, 30);
  }

  // ---------- lessons & classic games ----------
  var tab = '전술';
  function openLessons() {
    if (G) G.id++; // stop pending replies and auto play
    var done = load('done', []), list = $('lessonList'), tabs = $('tabs');
    list.textContent = ''; tabs.textContent = '';
    var cats = [];
    LESSONS.forEach(function (l) { if (cats.indexOf(l.cat) < 0) cats.push(l.cat); });
    cats.concat('명국').forEach(function (c) {
      button(tabs, c, function () { tab = c; openLessons(); }, c === tab ? 'on' : '');
    });
    var solved = LESSONS.filter(function (l) { return done.indexOf(l.title) >= 0; }).length;
    $('progress').textContent = '익힌 전략 ' + solved + ' / ' + LESSONS.length;
    function card(title, sub, isDone, fn) {
      var b = button(list, '', fn, 'card' + (isDone ? ' done' : ''));
      b.appendChild(el('b', '', (isDone ? '✅ ' : '') + title));
      b.appendChild(el('span', '', sub));
    }
    if (tab === '명국') {
      GAMES.forEach(function (g) {
        card(g.title, g.who + ' · ' + g.idea, done.indexOf(guessTitle(g)) >= 0, function () { startReplay(g); });
      });
    } else {
      LESSONS.filter(function (l) { return l.cat === tab; }).forEach(function (l) {
        card(l.title, l.goal, done.indexOf(l.title) >= 0, function () { startLesson(l); });
      });
    }
    show('lessons');
  }

  function positionAfter(fen, line) {
    return line.split(' ').reduce(function (s, w) { return E.apply(s, E.fromSan(s, w)); }, E.parse(fen));
  }

  function practise(position, color) {
    if (E.status(position).over) { $('coach').textContent = '이미 끝난 국면이에요. 앞으로 돌아가 주세요.'; return; }
    newGame('ai', { state: position, color: color, level: 2, practice: true });
  }

  function startLesson(l) {
    l.tokens = l.line.split(' ');
    newGame('lesson', { fen: l.fen, lesson: l, color: l.you || E.parse(l.fen).turn });
    advance();
  }

  // Plays the scripted reply, or finishes the lesson when the line is over.
  function advance() {
    var l = G.lesson, game = G.id;
    if (G.step >= l.tokens.length) return complete();
    if (state().turn === G.mine) return;
    G.busy = true;
    setTimeout(function () {
      if (G.id !== game) return;
      play(E.fromSan(state(), l.tokens[G.step]));
      G.step++; G.busy = false;
      commentate();
      advance();
    }, 600);
  }

  function lessonMove(m) {
    var l = G.lesson, u = E.uci(m);
    function is(word) { var e = E.fromSan(state(), word); return !!e && E.uci(e) === u; }
    var mates = l.mate && G.step === l.tokens.length - 1 && E.status(E.apply(state(), m)).reason === '체크메이트';
    if (!(is(l.tokens[G.step]) || mates || (G.step === 0 && (l.accept || []).some(is)))) return refute(m);
    $('coach').textContent = '👍 좋아요! 계속해요.';
    play(m);
    G.step++;
    commentate();
    advance();
  }

  function material(s, color) {
    return s.board.reduce(function (n, p) { return p ? n + (E.colorOf(p) === color ? 1 : -1) * E.VALUE[p.toLowerCase()] : n; }, 0);
  }

  // Plays the wrong move, then the engine's strongest answer, and offers to take it all back.
  function refute(m) {
    var game = G.id, base = G.moves.length, me = state().turn, before = state();
    var right = E.fromSan(before, G.lesson.tokens[G.step]);
    var noteBefore = $('coach').textContent;
    SOUND.wrong();
    G.busy = true;
    play(m);
    $('coach').textContent = '❌ 상대의 반격을 볼게요…';

    function finishWith(text) {
      $('coach').textContent = text;
      var again = button($('actions'), '↩ 다시 두기', function () {
        while (G.moves.length > base) { G.moves.pop(); G.sans.pop(); G.states.pop(); G.keys.pop(); }
        G.shown = G.moves.length; G.busy = false; threat = [];
        again.remove();
        $('coach').textContent = noteBefore;
        render();
      }, 'ghost again');
    }

    setTimeout(function () {
      if (G.id !== game) return;
      var now = state(), res = E.analyse(now, 3, 0);
      if (!res.length) {
        return finishWith(E.inCheck(now) ? '장군 메이트이긴 하지만, 이 문제의 정답 수를 찾아보세요.'
          : '❌ 스테일메이트! 상대가 둘 수가 없어 무승부가 됩니다.');
      }
      var reply = res[0].move, replyText = E.san(now, reply);
      var good = -E.analyse(E.apply(before, right), 3, 0).reduce(function (a, r) { return Math.max(a, r.score); }, -E.MATE);
      var got = -res[0].score;
      play(reply);
      threat = [reply.from, reply.to];
      render();
      var after = state();
      if (E.status(after).reason === '체크메이트') return finishWith('☠️ 상대의 ' + replyText + ' — 바로 체크메이트를 당해요!');
      // One more answer and counter-answer, so that exchanges are not mistaken for losses.
      var mine = E.analyse(after, 3, 0)[0], line = [replyText], end = after;
      if (mine) {
        end = E.apply(after, mine.move);
        var more = E.analyse(end, 2, 0)[0];
        if (more && more.move.captured) end = E.apply(end, more.move);
      }
      var lost = Math.round((material(before, me) - material(end, me)) / 100);
      var rightText = right ? E.san(before, right) : '';
      var text = '❌ 상대의 반격: ' + line.join(' ') + (E.inCheck(after) ? ' (장군)' : '') + '. ';
      if (got <= -E.MATE + 100) text += '이대로면 메이트를 피하기 어려워요.';
      else if (lost >= 1) text += '주고받고 나면 약 ' + lost + '점 손해예요.';
      else if (good >= E.MATE - 100) text += '바로 끝낼 수 있던 기회를 놓쳤어요.';
      else if (good - got >= 150) text += '당장 잡히지는 않아도, 정답보다 훨씬 불리해져요.';
      else text += '큰 손해는 아니지만 이 국면의 정답은 더 좋은 수예요.';
      finishWith(text + (rightText ? ' (💡 힌트로 정답 확인)' : ''));
    }, 500);
  }

  // In guess-the-move mode, explain the last two moves (yours and the reply).
  function commentate() {
    var l = G.lesson;
    if (!l.notes) return;
    var from = Math.max(0, G.moves.length - 2), out = [];
    for (var i = from; i < G.moves.length; i++) out.push(moveNote(l.notes, i));
    $('coach').textContent = out.join('\n');
  }
  function moveNote(notes, i) {
    return (Math.floor(i / 2) + 1) + (i % 2 ? '… ' : '. ') + G.sans[i] + ' — ' + notes[i];
  }

  function complete() {
    var l = G.lesson;
    G.over = 'done';
    var done = load('done', []);
    if (done.indexOf(l.title) < 0) { done.push(l.title); save('done', done); }
    $('coach').textContent = (l.notes ? moveNote(l.notes, G.moves.length - 1) + '\n' : '') + '🎉 ' + l.why;
    SOUND.win();
    burst(G.moves[G.moves.length - 1].to, '#6fcf7f', 70);
    var next = LESSONS[LESSONS.indexOf(l) + 1];
    if (next && next.cat === l.cat) button($('actions'), '다음 ▶', function () { startLesson(next); });
  }

  function guessTitle(g) { return g.title + ' — 수 맞히기'; }
  function guess(g) {
    startLesson({ title: guessTitle(g), fen: E.START, line: g.line, you: g.you, notes: g.notes,
      goal: '승자(백)의 수를 맞혀 보세요', why: g.idea + ' — 끝까지 맞혔어요!' });
  }

  function startReplay(g) {
    g.tokens = g.line.split(' ');
    newGame('replay', { replay: g });
    $('coach').textContent = '핵심: ' + g.idea + '. ▶ 로 한 수씩 보세요.';
  }

  // Shows the position after `count` moves of the replayed game.
  function seek(count, keepAuto) {
    if (!keepAuto) G.auto = false;
    var tokens = G.replay.tokens;
    count = Math.max(0, Math.min(tokens.length, count));
    while (G.moves.length > count) { G.moves.pop(); G.sans.pop(); G.states.pop(); G.keys.pop(); }
    G.shown = G.moves.length;
    while (G.moves.length < count - 1) { // skip ahead without sound
      var s = state(), m = E.fromSan(s, tokens[G.moves.length]), n = E.apply(s, m);
      G.sans.push(E.san(s, m)); G.moves.push(m); G.states.push(n); G.keys.push(E.key(n)); G.shown = -1;
    }
    if (G.moves.length < count) play(E.fromSan(state(), tokens[G.moves.length]));
    else render();
    $('coach').textContent = G.moves.length ? moveNote(G.replay.notes, G.moves.length - 1)
      : '핵심: ' + G.replay.idea + '. ▶ 로 한 수씩 보세요.';
  }

  function autoPlay() {
    if (G.auto) { G.auto = false; return; }
    if (G.moves.length >= G.replay.tokens.length) seek(0);
    G.auto = true;
    var game = G.id;
    (function step() {
      if (G.id !== game || !G.auto) return;
      if (G.moves.length >= G.replay.tokens.length) { G.auto = false; return; }
      seek(G.moves.length + 1, true);
      setTimeout(step, 1500 + 60 * $('coach').textContent.length); // time to read
    })();
  }

  // ---------- Bluetooth ----------
  var btPeer = '', btHosting = false, btConnected = false, rematchSent = false, rematchGot = false;

  function send(msg) { if (btConnected) BT.send(JSON.stringify(msg)); }

  function btStatus(text, searching) {
    $('btStatus').textContent = text;
    $('btCancel').hidden = !searching;
  }
  function btReset() {
    if (BT && (btConnected || !$('btCancel').hidden)) BT.close();
    btConnected = false; rematchSent = rematchGot = false;
    $('devices').textContent = '';
    btStatus('', false);
  }

  $('btHost').onclick = function () { btReset(); btHosting = true; btStatus('준비 중…', true); BT.host(); };
  $('btScan').onclick = function () { btReset(); btHosting = false; btStatus('검색 중…', true); BT.scan(); };
  $('btCancel').onclick = btReset;

  function startBtGame(color) {
    rematchSent = rematchGot = false;
    newGame('bt', { color: color });
  }
  function askRematch() {
    if (!btConnected || !G.over) { $('coach').textContent = btConnected ? '대국이 끝난 뒤에 할 수 있어요.' : '연결이 끊어졌어요.'; return; }
    rematchSent = true;
    send({ t: 'rematch' });
    if (rematchGot) startBtGame(E.other(G.mine));
    else $('coach').textContent = '상대의 수락을 기다리는 중…';
  }
  function offerDraw() {
    if (G.over || !btConnected) return;
    G.drawOffered = true;
    send({ t: 'draw', n: G.moves.length });
    $('coach').textContent = '무승부를 제안했어요.';
  }

  // Everything from the peer is checked before it changes the board.
  function onPeer(line) {
    var m;
    try { m = JSON.parse(line); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (m.v !== PROTOCOL) { modal('버전이 달라요', '두 휴대폰의 앱을 같은 버전으로 설치해 주세요.', [['확인']]); btReset(); }
      return;
    }
    if (!G || G.mode !== 'bt') return;
    if (m.t === 'move') {
      var s = state();
      if (G.over || s.turn === G.mine || m.n !== G.moves.length || typeof m.m !== 'string') return;
      var mv = E.fromUci(s, m.m);
      if (mv) { play(mv); $('coach').textContent = ''; }
    } else if (m.t === 'resign') {
      finish(G.mine, '상대 기권');
    } else if (m.t === 'draw') {
      var game = G.id;
      if (G.over || m.n !== G.moves.length) return;
      modal('무승부 제안', '상대가 무승부를 제안했어요.', [['수락', function () {
        if (G.id === game && !G.over && G.moves.length === m.n) { send({ t: 'drawOk', n: m.n }); finish(null, '합의'); }
      }], ['거절']]);
    } else if (m.t === 'drawOk') {
      if (G.drawOffered && m.n === G.moves.length) finish(null, '합의');
    } else if (m.t === 'rematch') {
      if (!G.over) return;
      rematchGot = true;
      if (rematchSent) startBtGame(E.other(G.mine));
      else $('coach').textContent = '상대가 재대국을 원해요. 🔁 버튼을 누르세요.';
    }
  }

  // Called from Java.
  window.onBT = function (type, data) {
    if (type === 'status') btStatus(data, true);
    else if (type === 'error') { btStatus(data, false); }
    else if (type === 'device') {
      var d = JSON.parse(data), list = $('devices');
      if (Array.prototype.some.call(list.children, function (c) { return c.dataset.a === d.address; })) return;
      var b = button(list, d.name, function () { btStatus(d.name + ' 에 연결 중…', true); BT.connect(d.address); }, 'ghost');
      b.dataset.a = d.address;
      b.appendChild(el('small', '', d.paired ? '등록된 기기' : '새로 찾은 기기'));
    } else if (type === 'connected') {
      btConnected = true; btPeer = data;
      send({ t: 'hello', v: PROTOCOL });
      $('devices').textContent = ''; btStatus('', false);
      startBtGame(btHosting ? 'w' : 'b');
    } else if (type === 'message') onPeer(data);
    else if (type === 'closed') {
      if (!btConnected) return;
      btConnected = false;
      if (G && G.mode === 'bt' && !G.over) {
        G.over = '연결 끊김';
        render();
        modal('연결이 끊어졌어요', '상대가 나갔거나 거리가 너무 멀어요.', [['다시 연결', function () { show('bt'); }], ['판 보기']]);
      }
    }
  };

  // ---------- navigation ----------
  function goBack() {
    if (!$('modal').hidden) { $('modal').hidden = true; return true; }
    if (screen === 'home') return false;
    if (screen === 'game' && G.mode === 'bt' && btConnected) {
      modal('대국에서 나갈까요?', '연결이 끊어집니다.', [['나가기', function () { G.id++; btReset(); show('home'); }], ['계속 두기']]);
      return true;
    }
    if (screen === 'game' && (studying() || G.practice)) { openLessons(); return true; }
    if (G) G.id++; // stop pending AI or lesson replies
    if (screen === 'bt') btReset();
    show('home');
    return true;
  }
  window.goBack = goBack;
  $('back').onclick = goBack;

  Array.prototype.forEach.call(document.querySelectorAll('[data-go]'), function (b) {
    b.onclick = function () {
      var go = b.dataset.go;
      if (go === 'lessons') openLessons();
      else if (go === 'local') newGame('local');
      else if (go === 'bt') {
        show('bt'); btReset();
        if (!BT) btStatus('블루투스 대전은 안드로이드 앱(APK)에서만 됩니다.', false);
        $('btHost').hidden = $('btScan').hidden = !BT;
      } else show(go);
    };
  });
  ['level', 'side'].forEach(function (id) {
    $(id).onclick = function (e) {
      if (!e.target.dataset.v) return;
      Array.prototype.forEach.call($(id).children, function (c) { c.classList.toggle('on', c === e.target); });
    };
  });
  $('startAi').onclick = function () {
    newGame('ai', { level: +$('level').querySelector('.on').dataset.v, color: $('side').querySelector('.on').dataset.v });
  };
  $('angle').onclick = function () {
    var i = ANGLES.map(function (x) { return x[0]; }).indexOf(look.angle);
    look.angle = ANGLES[(i + 1) % ANGLES.length][0];
    save('look', look); applyLook();
  };
  $('badges').onclick = function () { look.badges = !look.badges; save('look', look); applyLook(); };
  $('fun').onclick = function () {
    funOn = !funOn; save('fun', funOn);
    this.textContent = '🎭 재미: ' + (funOn ? '켬' : '끔');
  };
  $('view').textContent = use3d ? '3D' : '2D';
  $('view').onclick = function () {
    use3d = !use3d; save('view3d', use3d);
    applyView();
    if (screen === 'game') render();
  };
  $('sound').classList.toggle('off', !soundOn);
  $('sound').onclick = function () { soundOn = !soundOn; save('sound', soundOn); this.classList.toggle('off', !soundOn); };
  $('heroPiece').innerHTML = svg('N');
  show('home');
})();
