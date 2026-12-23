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
  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  // ---------- sound & particles ----------
  var soundOn = load('sound', true), audio = null;
  function beep(freq, dur, type, delay) {
    if (!soundOn) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = audio || new AC();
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
  function burst(square, color, n) {
    var cv = $('fx'), size = cv.clientWidth, dpr = window.devicePixelRatio || 1;
    cv.width = cv.height = size * dpr;
    var p = xy(square), cell = size / 8, x = (p[0] + 0.5) * cell, y = (p[1] + 0.5) * cell;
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
    var s = E.parse((opts && opts.fen) || E.START);
    G = { mode: mode, states: [s], keys: [E.key(s)], moves: [], sans: [], mine: (opts && opts.color) || 'w', over: null, busy: false, step: 0,
          level: opts && opts.level, lesson: opts && opts.lesson, id: (G ? G.id : 0) + 1 };
    sel = -1; hintSquares = []; parts = [];
    $('coach').textContent = '';
    $('board').textContent = ''; pieceEls = {};
    buildSquares();
    $('modal').hidden = true;
    show('game');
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
    });
    renderPieces();
    renderTaken();
    var out = [];
    G.sans.forEach(function (m, i) { out.push((i % 2 ? '' : (i / 2 + 1) + '. ') + m); });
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
      if (r[2] >= 100 && G.mode !== 'lesson') n.appendChild(el('span', '', '\u00a0 +' + Math.round(r[2] / 100)));
    });
  }

  function info() {
    var box = $('info'); box.textContent = '';
    if (G.mode === 'lesson') {
      box.appendChild(el('b', '', G.lesson.title));
      box.appendChild(el('div', '', G.lesson.goal));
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
      button(a, '새 대국', function () { newGame('ai', { level: G.level, color: G.mine }); });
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
    } else {
      button(a, '💡 힌트', function () {
        var u = G.lesson.line[G.step];
        if (!u) return;
        hintSquares = [E.sq(u.slice(0, 2))];
        $('coach').textContent = G.lesson.hint;
        render();
      });
      button(a, '↻ 다시', function () { newGame('lesson', { fen: G.lesson.fen, lesson: G.lesson, color: G.mine }); });
      button(a, '목록', openLessons);
    }
  }

  // ---------- moving ----------
  function myTurn() {
    if (!G || G.over || G.busy) return false;
    return G.mode === 'local' || state().turn === G.mine;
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
    var st = G.mode === 'lesson' ? { check: E.inCheck(n) } : E.status(n, G.keys);
    render();
    if (m.captured) { SOUND.capture(); burst(m.to, '#ffb347', 36); } else SOUND.move();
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
    modal(text, reason, G.mode === 'bt' ? [['재대국', askRematch], ['판 보기']] : [['새 대국', function () { newGame(G.mode, { level: G.level, color: G.mine }); }], ['판 보기']]);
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

  // ---------- lessons ----------
  function openLessons() {
    var done = load('done', []), list = $('lessonList'), cat = '';
    list.textContent = '';
    LESSONS.forEach(function (l) {
      if (l.cat !== cat) { cat = l.cat; list.appendChild(el('h2', 'cat', cat)); }
      var b = button(list, '', function () {
        newGame('lesson', { fen: l.fen, lesson: l, color: E.parse(l.fen).turn });
      }, 'card' + (done.indexOf(l.title) >= 0 ? ' done' : ''));
      b.appendChild(el('b', '', (done.indexOf(l.title) >= 0 ? '✅ ' : '') + l.title));
      b.appendChild(el('span', '', l.goal));
    });
    show('lessons');
  }

  function lessonMove(m) {
    var l = G.lesson, u = E.uci(m), last = G.step === l.line.length - 1;
    var mates = l.mate && last && E.status(E.apply(state(), m)).reason === '체크메이트';
    var ok = u === l.line[G.step] || mates || (G.step === 0 && l.accept && l.accept.indexOf(u) >= 0);
    if (!ok) {
      SOUND.wrong();
      $('coach').textContent = '❌ 다시 해 봐요! 💡 힌트를 눌러도 좋아요.';
      render();
      return;
    }
    play(m);
    G.step++;
    var game = G.id;
    if (G.step >= l.line.length) {
      G.over = 'done';
      var done = load('done', []);
      if (done.indexOf(l.title) < 0) { done.push(l.title); save('done', done); }
      $('coach').textContent = '🎉 ' + l.why;
      SOUND.win();
      burst(m.to, '#6fcf7f', 70);
      var next = LESSONS[LESSONS.indexOf(l) + 1];
      if (next) button($('actions'), '다음 ▶', function () {
        newGame('lesson', { fen: next.fen, lesson: next, color: E.parse(next.fen).turn });
      }, 'ghost');
      return;
    }
    $('coach').textContent = '👍 좋아요! 계속해요.';
    G.busy = true;
    setTimeout(function () {
      if (G.id !== game) return;
      play(E.fromUci(state(), l.line[G.step]));
      G.step++; G.busy = false;
    }, 600);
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
    if (screen === 'game' && G.mode === 'lesson') { openLessons(); return true; }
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
  $('sound').classList.toggle('off', !soundOn);
  $('sound').onclick = function () { soundOn = !soundOn; save('sound', soundOn); this.classList.toggle('off', !soundOn); };
  $('heroPiece').innerHTML = svg('N');
  show('home');
})();
