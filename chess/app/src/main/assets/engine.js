// Chess rules and a small alpha-beta AI. No dependencies; works in the browser and in Node.
(function (root) {
  'use strict';

  // Squares are 0..63, a8 = 0, h1 = 63. White pieces are upper case.
  var START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  var KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  var DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  var ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var ALL = DIAG.concat(ORTHO);

  function sq(name) { return (8 - +name[1]) * 8 + name.charCodeAt(0) - 97; }
  function name(i) { return 'abcdefgh'[i % 8] + (8 - (i >> 3)); }
  function colorOf(p) { return !p ? '' : p === p.toUpperCase() ? 'w' : 'b'; }
  function other(c) { return c === 'w' ? 'b' : 'w'; }

  function parse(fen) {
    var f = fen.split(' '), board = [];
    f[0].split('/').forEach(function (row) {
      for (var i = 0; i < row.length; i++) {
        if (row[i] >= '1' && row[i] <= '8') for (var k = 0; k < +row[i]; k++) board.push('');
        else board.push(row[i]);
      }
    });
    return {
      board: board, turn: f[1] || 'w',
      castle: f[2] && f[2] !== '-' ? f[2] : '',
      ep: f[3] && f[3] !== '-' ? sq(f[3]) : -1,
      half: +(f[4] || 0), full: +(f[5] || 1)
    };
  }

  // Position identity for threefold repetition (en passant only counts when capturable).
  function key(s) {
    var ep = -1;
    if (s.ep >= 0 && legalMoves(s).some(function (m) { return m.ep; })) ep = s.ep;
    return s.board.map(function (p) { return p || '.'; }).join('') + s.turn + s.castle + ep;
  }

  function attacked(b, i, by) {
    var x = i % 8, y = i >> 3, k, d, nx, ny, p, t;
    var pawn = by === 'w' ? 'P' : 'p', py = y + (by === 'w' ? 1 : -1);
    if (py >= 0 && py < 8) {
      if (x > 0 && b[py * 8 + x - 1] === pawn) return true;
      if (x < 7 && b[py * 8 + x + 1] === pawn) return true;
    }
    for (k = 0; k < 8; k++) {
      nx = x + KNIGHT[k][0]; ny = y + KNIGHT[k][1];
      if (nx >= 0 && nx < 8 && ny >= 0 && ny < 8 && b[ny * 8 + nx] === (by === 'w' ? 'N' : 'n')) return true;
    }
    for (k = 0; k < 8; k++) {
      d = ALL[k]; nx = x + d[0]; ny = y + d[1];
      for (var step = 1; nx >= 0 && nx < 8 && ny >= 0 && ny < 8; step++, nx += d[0], ny += d[1]) {
        p = b[ny * 8 + nx];
        if (!p) continue;
        if (colorOf(p) === by) {
          t = p.toLowerCase();
          if (t === 'q' || (k < 4 ? t === 'b' : t === 'r') || (t === 'k' && step === 1)) return true;
        }
        break;
      }
    }
    return false;
  }

  function kingSquare(b, c) { return b.indexOf(c === 'w' ? 'K' : 'k'); }
  function inCheck(s, c) { c = c || s.turn; return attacked(s.board, kingSquare(s.board, c), other(c)); }

  function pseudoMoves(s) {
    var b = s.board, us = s.turn, out = [];
    function add(from, to, extra) {
      var m = { from: from, to: to, piece: b[from], captured: b[to] };
      if (extra) for (var k in extra) m[k] = extra[k];
      out.push(m);
    }
    function addPawn(from, to, extra) {
      if (to < 8 || to >= 56) ['q', 'r', 'b', 'n'].forEach(function (pr) {
        var e = { promo: pr }; for (var k in extra) e[k] = extra[k];
        add(from, to, e);
      });
      else add(from, to, extra);
    }
    for (var i = 0; i < 64; i++) {
      var p = b[i];
      if (!p || colorOf(p) !== us) continue;
      var t = p.toLowerCase(), x = i % 8, y = i >> 3, k, nx, ny, d, q;
      if (t === 'p') {
        var dir = us === 'w' ? -1 : 1, home = us === 'w' ? 6 : 1;
        ny = y + dir;
        if (!b[ny * 8 + x]) {
          addPawn(i, ny * 8 + x);
          if (y === home && !b[(ny + dir) * 8 + x]) add(i, (ny + dir) * 8 + x, { double: true });
        }
        for (k = -1; k <= 1; k += 2) {
          nx = x + k;
          if (nx < 0 || nx > 7) continue;
          q = ny * 8 + nx;
          if (b[q] && colorOf(b[q]) !== us) addPawn(i, q);
          else if (q === s.ep && !b[q]) add(i, q, { ep: true, captured: us === 'w' ? 'p' : 'P' });
        }
        continue;
      }
      var dirs = t === 'n' ? KNIGHT : t === 'b' ? DIAG : t === 'r' ? ORTHO : ALL;
      var slide = t === 'b' || t === 'r' || t === 'q';
      for (k = 0; k < dirs.length; k++) {
        d = dirs[k]; nx = x + d[0]; ny = y + d[1];
        while (nx >= 0 && nx < 8 && ny >= 0 && ny < 8) {
          q = ny * 8 + nx;
          if (colorOf(b[q]) === us) break;
          add(i, q);
          if (b[q] || !slide) break;
          nx += d[0]; ny += d[1];
        }
      }
      if (t === 'k' && i === (us === 'w' ? 60 : 4) && !attacked(b, i, other(us))) {
        var them = other(us), R = us === 'w' ? 'R' : 'r';
        if (s.castle.indexOf(us === 'w' ? 'K' : 'k') >= 0 && b[i + 3] === R && !b[i + 1] && !b[i + 2] &&
            !attacked(b, i + 1, them)) add(i, i + 2, { castle: 'k' });
        if (s.castle.indexOf(us === 'w' ? 'Q' : 'q') >= 0 && b[i - 4] === R && !b[i - 1] && !b[i - 2] && !b[i - 3] &&
            !attacked(b, i - 1, them)) add(i, i - 2, { castle: 'q' });
      }
    }
    return out;
  }

  // Returns a new state; the given one is not changed.
  function apply(s, m) {
    var b = s.board.slice(), us = s.turn;
    b[m.to] = m.promo ? (us === 'w' ? m.promo.toUpperCase() : m.promo) : b[m.from];
    b[m.from] = '';
    if (m.ep) b[m.to + (us === 'w' ? 8 : -8)] = '';
    if (m.castle === 'k') { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = ''; }
    if (m.castle === 'q') { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = ''; }
    var castle = s.castle;
    if (castle) {
      [[60, 'KQ'], [63, 'K'], [56, 'Q'], [4, 'kq'], [7, 'k'], [0, 'q']].forEach(function (r) {
        if (m.from === r[0] || m.to === r[0]) for (var i = 0; i < r[1].length; i++) castle = castle.replace(r[1][i], '');
      });
    }
    return {
      board: b, turn: other(us), castle: castle,
      ep: m.double ? (m.from + m.to) / 2 : -1,
      half: m.captured || m.piece.toLowerCase() === 'p' ? 0 : s.half + 1,
      full: s.full + (us === 'b' ? 1 : 0)
    };
  }

  function isLegal(s, m) {
    var n = apply(s, m);
    return !attacked(n.board, kingSquare(n.board, s.turn), n.turn);
  }
  function legalMoves(s) { return pseudoMoves(s).filter(function (m) { return isLegal(s, m); }); }

  function findMove(s, from, to, promo) {
    return legalMoves(s).filter(function (m) {
      return m.from === from && m.to === to && (!m.promo || m.promo === (promo || 'q'));
    })[0] || null;
  }

  // "e2e4", "e7e8q"
  function uci(m) { return name(m.from) + name(m.to) + (m.promo || ''); }
  function fromUci(s, u) { return findMove(s, sq(u.slice(0, 2)), sq(u.slice(2, 4)), u[4]); }

  function san(s, m) {
    var t = m.piece.toUpperCase(), out;
    if (m.castle) out = m.castle === 'k' ? 'O-O' : 'O-O-O';
    else {
      out = t === 'P' ? (m.captured ? name(m.from)[0] : '') : t;
      if (t !== 'P' && t !== 'K') {
        var twins = legalMoves(s).filter(function (o) { return o.to === m.to && o.piece === m.piece && o.from !== m.from; });
        if (twins.length) {
          if (!twins.some(function (o) { return o.from % 8 === m.from % 8; })) out += name(m.from)[0];
          else if (!twins.some(function (o) { return (o.from >> 3) === (m.from >> 3); })) out += name(m.from)[1];
          else out += name(m.from);
        }
      }
      if (m.captured) out += 'x';
      out += name(m.to);
      if (m.promo) out += '=' + m.promo.toUpperCase();
    }
    var n = apply(s, m);
    if (inCheck(n)) out += legalMoves(n).length ? '+' : '#';
    return out;
  }

  // Accepts SAN ("Nc3", "O-O", "a8=Q+") as written in the lessons. Check marks are optional.
  function fromSan(s, text) {
    var want = text.replace(/[+#!?]/g, '');
    return legalMoves(s).filter(function (m) { return san(s, m).replace(/[+#]/g, '') === want; })[0] || null;
  }

  // history: keys of all earlier positions including the current one.
  function status(s, history) {
    if (!legalMoves(s).length) return inCheck(s) ? { over: true, winner: other(s.turn), reason: '체크메이트' }
                                                 : { over: true, winner: null, reason: '스테일메이트' };
    if (s.half >= 100) return { over: true, winner: null, reason: '50수 규칙' };
    var rest = s.board.map(function (p, i) { return p && p.toLowerCase() !== 'k' ? { t: p.toLowerCase(), c: ((i >> 3) + i) % 2 } : null; })
      .filter(Boolean);
    var bare = !rest.length || (rest.length === 1 && (rest[0].t === 'n' || rest[0].t === 'b')) ||
      rest.every(function (r) { return r.t === 'b' && r.c === rest[0].c; });
    if (bare) return { over: true, winner: null, reason: '기물 부족' };
    if (history) {
      var k = history[history.length - 1];
      if (history.filter(function (h) { return h === k; }).length >= 3) return { over: true, winner: null, reason: '3회 동형 반복' };
    }
    return { over: false, check: inCheck(s) };
  }

  // ---------- AI ----------
  var VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  var MATE = 100000;

  function placement(t, i, c, endgame) {
    var x = i % 8, y = i >> 3, rank = c === 'w' ? 7 - y : y;
    var centre = 3.5 - Math.max(Math.abs(x - 3.5), Math.abs(y - 3.5)); // 0 (edge) .. 3 (middle)
    if (t === 'p') return rank * (endgame ? 12 : 4) + (x >= 2 && x <= 5 ? rank * 4 : 0);
    if (t === 'n') return centre * 14 - 20;
    if (t === 'b') return centre * 8 - 8 - (rank === 0 ? 10 : 0);
    if (t === 'r') return rank === 6 ? 20 : 0;
    if (t === 'q') return centre * 3;
    if (endgame) return centre * 14;
    return (rank === 0 ? 15 : -rank * 12) + (x <= 2 || x >= 6 ? 20 : 0);
  }

  function evaluate(s) {
    var heavy = 0, i, p;
    for (i = 0; i < 64; i++) { p = s.board[i].toLowerCase(); if (p && p !== 'p' && p !== 'k') heavy += VALUE[p]; }
    var endgame = heavy <= 2600, score = 0;
    for (i = 0; i < 64; i++) {
      p = s.board[i];
      if (!p) continue;
      var c = colorOf(p), t = p.toLowerCase(), v = VALUE[t] + placement(t, i, c, endgame);
      score += c === s.turn ? v : -v;
    }
    return score;
  }

  function order(moves) {
    function w(m) { return (m.captured ? 10 * VALUE[m.captured.toLowerCase()] - VALUE[m.piece.toLowerCase()] + 1000 : 0) + (m.promo === 'q' ? 900 : 0); }
    return moves.sort(function (a, b) { return w(b) - w(a); });
  }

  function quiesce(s, alpha, beta, depth) {
    var stand = evaluate(s);
    if (stand >= beta || depth === 0) return stand;
    if (stand > alpha) alpha = stand;
    var moves = order(pseudoMoves(s).filter(function (m) { return m.captured || m.promo === 'q'; }));
    for (var i = 0; i < moves.length; i++) {
      var n = apply(s, moves[i]);
      if (attacked(n.board, kingSquare(n.board, s.turn), n.turn)) continue;
      var score = -quiesce(n, -beta, -alpha, depth - 1);
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function search(s, depth, alpha, beta, ply, seen) {
    if (depth === 0) {
      if (inCheck(s) && !legalMoves(s).length) return -MATE + ply;
      return quiesce(s, alpha, beta, 6);
    }
    var moves = order(pseudoMoves(s)), any = false;
    for (var i = 0; i < moves.length; i++) {
      var n = apply(s, moves[i]);
      if (attacked(n.board, kingSquare(n.board, s.turn), n.turn)) continue;
      any = true;
      var score = -search(n, depth - 1, -beta, -alpha, ply + 1, seen);
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    if (!any) return inCheck(s) ? -MATE + ply : 0;
    return alpha;
  }

  // Scores every legal move; best first. noise (centipawns) makes weaker levels vary.
  function analyse(s, depth, noise, history) {
    var seen = history || [];
    var moves = order(legalMoves(s)), best = -Infinity;
    var scored = moves.map(function (m) {
      var n = apply(s, m), score;
      // Without noise, later moves only need to beat the best so far.
      var alpha = noise || best === -Infinity ? -Infinity : best - 1;
      score = -search(n, depth - 1, -Infinity, -alpha, 1, seen);
      if (seen.length && score > 0 && seen.indexOf(key(n)) >= 0) score = 0; // don't repeat when ahead
      if (score > best) best = score;
      return { move: m, score: score, rank: score + (noise ? Math.random() * noise : 0) };
    });
    return scored.sort(function (a, b) { return b.rank - a.rank; });
  }

  // Squares of c's pieces that the opponent can capture with a gain.
  function hanging(s, c) {
    var probe = { board: s.board, turn: other(c), castle: '', ep: -1, half: 0, full: 1 };
    var out = [];
    legalMoves(probe).forEach(function (m) {
      if (!m.captured || m.ep || out.indexOf(m.to) >= 0) return;
      var n = apply(probe, m);
      var defended = legalMoves(n).some(function (r) { return r.to === m.to; });
      if (!defended || VALUE[m.piece.toLowerCase()] < VALUE[m.captured.toLowerCase()]) out.push(m.to);
    });
    return out;
  }

  var api = {
    START: START, parse: parse, key: key, legalMoves: legalMoves, apply: apply, findMove: findMove, inCheck: inCheck,
    status: status, san: san, fromSan: fromSan, uci: uci, fromUci: fromUci, sq: sq, name: name, colorOf: colorOf, other: other,
    analyse: analyse, hanging: hanging, kingSquare: kingSquare, VALUE: VALUE, MATE: MATE
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Engine = api;
})(this);
