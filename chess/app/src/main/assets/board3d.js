// 3D board and pieces (three.js). Pieces are built from code, so there are no model files.
// Renders only when something changes, to spare the battery.
(function (root) {
  'use strict';
  var T = root.THREE;
  // Clearly different sizes make the kinds easy to tell apart.
  var SIZE = { p: 0.9, r: 1.08, n: 1.16, b: 1.12, q: 1.18, k: 1.2 };
  var BADGE_Y = 0.34;
  // Viewing angle from straight above, in radians.
  var ANGLES = { low: 1.02, mid: 0.82, top: 0.12 };
  var tilt = ANGLES.mid, badges = true, badgeMats = {};
  var renderer, scene, camera, canvas, host, onTap;
  var squares = [], marks = null, meshes = {}, fading = [], tweens = [];
  var geo = {}, mat = {}, shapeKey = '', flipped = false, spin = 0, running = false;

  function v(x, y) { return new T.Vector2(x, y); }
  function lathe(points) { return new T.LatheGeometry(points.map(function (p) { return v(p[0], p[1]); }), 40); }
  function part(group, g, x, y, z) {
    var m = new T.Mesh(g);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  }
  // Common Staunton-like foot, then the body profile.
  function body(profile) {
    return lathe([[0, 0], [0.36, 0], [0.37, 0.05], [0.34, 0.09], [0.29, 0.11], [0.3, 0.15], [0.24, 0.18]].concat(profile));
  }

  function knightHead() {
    // Side view of a horse head, facing +x.
    var s = new T.Shape();
    s.moveTo(-0.22, 0);
    s.lineTo(0.2, 0);
    s.bezierCurveTo(0.2, 0.2, 0.05, 0.28, 0.03, 0.38);
    s.lineTo(0.1, 0.4);
    s.bezierCurveTo(0.18, 0.34, 0.26, 0.3, 0.33, 0.33);
    s.lineTo(0.37, 0.42);
    s.bezierCurveTo(0.3, 0.55, 0.18, 0.66, 0.06, 0.72);
    s.lineTo(0.05, 0.84);
    s.lineTo(-0.05, 0.73);
    s.bezierCurveTo(-0.27, 0.66, -0.3, 0.3, -0.22, 0);
    var g = new T.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 16 });
    g.translate(0, 0, -0.08);
    return g;
  }

  function buildShapes() {
    var ball = function (r) { return new T.SphereGeometry(r, 24, 16); };
    var box = function (x, y, z) { return new T.BoxGeometry(x, y, z); };
    geo.pbody = body([[0.15, 0.3], [0.11, 0.46], [0.2, 0.49], [0.2, 0.53], [0.09, 0.56], [0, 0.56]]);
    geo.phead = ball(0.15);
    geo.rbody = body([[0.22, 0.28], [0.2, 0.55], [0.27, 0.6], [0.28, 0.76], [0.18, 0.76], [0.18, 0.7], [0, 0.7]]);
    geo.merlon = box(0.13, 0.1, 0.09);
    geo.nbody = body([[0.25, 0.22], [0, 0.22]]);
    geo.nhead = knightHead();
    geo.eye = ball(0.028);
    geo.bbody = body([[0.17, 0.3], [0.11, 0.58], [0.21, 0.62], [0.21, 0.66], [0.11, 0.69], [0, 0.69]]);
    geo.mitre = ball(0.16);
    geo.tip = ball(0.055);
    geo.qbody = body([[0.19, 0.3], [0.12, 0.74], [0.23, 0.78], [0.23, 0.82], [0.14, 0.85], [0.23, 1.05], [0.17, 1.05], [0.1, 1.0], [0, 1.0]]);
    geo.pearl = ball(0.045);
    geo.kbody = body([[0.2, 0.32], [0.13, 0.8], [0.24, 0.84], [0.24, 0.89], [0.15, 0.92], [0.22, 1.1], [0.2, 1.13], [0, 1.15]]);
    geo.crossV = box(0.07, 0.28, 0.07);
    geo.crossH = box(0.21, 0.07, 0.07);
    geo.slit = box(0.05, 0.17, 0.34);
  }

  // A thin contrasting rim around each shape: dark around White, light around Black.
  function outline(color) {
    return new T.ShaderMaterial({
      side: T.BackSide,
      uniforms: { color: { value: new T.Color(color) } },
      vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position+normal*0.024,1.0);}',
      fragmentShader: 'uniform vec3 color;void main(){gl_FragColor=vec4(color,1.0);}'
    });
  }

  // A round label with the familiar 2D symbol: dark on a white disc for White,
  // white on a black disc for Black. All labels float at one height, so they line up like a grid.
  function badge(code) {
    if (badgeMats[code]) return badgeMats[code];
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var tex = new T.CanvasTexture(c), img = new Image(), white = code !== code.toLowerCase();
    tex.encoding = T.sRGBEncoding;
    img.onload = function () {
      var g = c.getContext('2d');
      g.drawImage(img, 14, 14, 100, 100); // the filled (dark) artwork
      if (!white) { // invert it, keeping the inner detail lines readable
        var d = g.getImageData(0, 0, 128, 128);
        for (var i = 0; i < d.data.length; i += 4) for (var k = 0; k < 3; k++) d.data[i + k] = 255 - d.data[i + k];
        g.putImageData(d, 0, 0);
      }
      g.globalCompositeOperation = 'destination-over'; // disc goes behind the symbol
      g.beginPath(); g.arc(64, 64, 58, 0, 6.2832);
      g.fillStyle = white ? '#ffffff' : '#0d0b10'; g.fill();
      g.lineWidth = 7; g.strokeStyle = white ? '#1a1410' : '#f2cf6a'; g.stroke();
      tex.needsUpdate = true;
      draw();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 45 45">' + root.PIECE_SVG[code.toLowerCase()] + '</svg>');
    return (badgeMats[code] = new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  }

  // Looking straight down the labels can be larger; they then read like a flat board.
  function fitBadge(tag, type) {
    var size = (tilt === ANGLES.top ? 0.74 : 0.48) / SIZE[type];
    tag.scale.set(size, size, 1);
    tag.position.y = BADGE_Y / SIZE[type];
    tag.visible = badges;
  }

  function makePiece(code) {
    var g = new T.Group(), t = code.toLowerCase(), white = code !== t, i, a, m;
    if (t === 'p') { part(g, geo.pbody); part(g, geo.phead, 0, 0.68); }
    else if (t === 'r') {
      part(g, geo.rbody);
      for (i = 0; i < 5; i++) {
        a = i * Math.PI * 2 / 5;
        part(g, geo.merlon, Math.cos(a) * 0.225, 0.8, Math.sin(a) * 0.225).rotation.y = -a + Math.PI / 2;
      }
    } else if (t === 'n') {
      part(g, geo.nbody);
      part(g, geo.nhead, 0, 0.2).scale.set(1.05, 1.05, 1.05);
      for (i = -1; i <= 1; i += 2) part(g, geo.eye, 0.08, 0.76, i * 0.13).userData.dark = true;
      g.rotation.y = white ? 0.25 : -0.25; // side-on, so the horse reads as a horse
    } else if (t === 'b') {
      part(g, geo.bbody);
      part(g, geo.mitre, 0, 0.85).scale.set(1, 1.35, 1);
      m = part(g, geo.slit, 0.08, 0.92); m.rotation.z = -0.6; m.userData.dark = true;
      part(g, geo.tip, 0, 1.1);
    } else if (t === 'q') {
      part(g, geo.qbody);
      for (i = 0; i < 8; i++) { a = i * Math.PI / 4; part(g, geo.pearl, Math.cos(a) * 0.21, 1.08, Math.sin(a) * 0.21); }
      part(g, geo.phead, 0, 1.08).scale.set(0.7, 0.7, 0.7);
      part(g, geo.tip, 0, 1.22);
    } else {
      part(g, geo.kbody);
      part(g, geo.crossV, 0, 1.27);
      part(g, geo.crossH, 0, 1.31);
    }
    g.children.slice().forEach(function (c) {
      c.material = c.userData.dark ? mat.detail : (white ? mat.white : mat.black);
      if (c.userData.dark) return;
      var rim = new T.Mesh(c.geometry, white ? mat.whiteRim : mat.blackRim);
      c.add(rim);
    });
    var tag = new T.Sprite(badge(code));
    tag.renderOrder = 10;
    fitBadge(tag, t);
    tag.userData.badge = true;
    g.add(tag);
    g.scale.setScalar(SIZE[t]);
    g.userData.code = code;
    return g;
  }

  function spot(i) { return new T.Vector3(i % 8 - 3.5, 0, (i >> 3) - 3.5); }

  function woodTexture(base, grain) {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = grain;
    for (var i = 0; i < 26; i++) {
      var y = Math.random() * 128;
      x.lineWidth = 0.5 + Math.random() * 2;
      x.beginPath(); x.moveTo(0, y);
      x.bezierCurveTo(40, y + Math.random() * 10 - 5, 90, y + Math.random() * 10 - 5, 128, y + Math.random() * 6 - 3);
      x.stroke();
    }
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    return tex;
  }

  function label(text, x, z) {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    g.fillStyle = '#f0d9b5'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 32, 34);
    var p = new T.Mesh(new T.PlaneGeometry(0.34, 0.34), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true }));
    p.position.set(x, 0.012, z);
    p.rotation.x = -Math.PI / 2;
    p.userData.label = true;
    scene.add(p);
  }

  function buildBoard() {
    var frame = new T.Mesh(new T.BoxGeometry(8.9, 0.34, 8.9), new T.MeshStandardMaterial({ map: woodTexture('#2f2a24', '#221d18'), roughness: 0.6 }));
    frame.position.y = -0.19;
    frame.receiveShadow = true;
    scene.add(frame);
    var light = new T.MeshStandardMaterial({ map: woodTexture('#b9c7a4', '#b0be9b'), roughness: 0.85 });
    var dark = new T.MeshStandardMaterial({ map: woodTexture('#55785f', '#4e7058'), roughness: 0.85 });
    var tile = new T.BoxGeometry(1, 0.1, 1);
    for (var i = 0; i < 64; i++) {
      var m = new T.Mesh(tile, (i % 8 + (i >> 3)) % 2 ? dark : light);
      m.position.copy(spot(i)); m.position.y = -0.05;
      m.receiveShadow = true;
      m.userData.square = i;
      squares.push(m);
      scene.add(m);
    }
    for (var k = 0; k < 8; k++) {
      label('abcdefgh'[k], k - 3.5, 4.22); label('abcdefgh'[k], k - 3.5, -4.22);
      label(String(8 - k), -4.22, k - 3.5); label(String(8 - k), 4.22, k - 3.5);
    }
  }

  function place() {
    // Look from the player's side; on narrow boards a steeper angle keeps the corners visible.
    var a = spin + (flipped ? Math.PI : 0), d;
    // Come as close as possible while the whole board and the pieces on it stay in view.
    for (d = 11; d < 30; d += 0.25) {
      camera.position.set(Math.sin(a) * Math.sin(tilt) * d, Math.cos(tilt) * d, Math.cos(a) * Math.sin(tilt) * d);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      if (fits()) break;
    }
    scene.children.forEach(function (c) { if (c.userData.label) c.rotation.z = a; });
  }

  function fits() {
    var p = new T.Vector3();
    return [[4.45, 0], [3.5, 1.8]].every(function (e) {
      return [[-1, -1], [-1, 1], [1, -1], [1, 1]].every(function (s) {
        p.set(s[0] * e[0], e[1], s[1] * e[0]).project(camera);
        return Math.abs(p.x) <= 0.995 && Math.abs(p.y) <= 0.995;
      });
    });
  }

  function frameLoop(now) {
    var active = tweens;
    tweens = []; // callbacks may add new ones while we walk the list
    var left = active.filter(function (t) {
      if (t.start === undefined) t.start = now + (t.delay || 0);
      if (now < t.start) return true;
      var k = Math.min(1, (now - t.start) / t.ms);
      t.step(t.linear ? k : k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
      if (k >= 1 && t.done) t.done();
      return k < 1;
    });
    tweens = left.concat(tweens);
    renderer.render(scene, camera);
    if (tweens.length) requestAnimationFrame(frameLoop);
    else running = false;
  }
  function draw() { if (!running) { running = true; requestAnimationFrame(frameLoop); } }

  function resize() {
    var w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    place();
    draw();
  }

  // ---------- character animation ----------
  function size(mesh) { return SIZE[mesh.userData.code.toLowerCase()]; }
  function tween(mesh, o) { o.mesh = mesh; tweens.push(o); }
  // Jumps the running animations of a piece to their end before starting new ones.
  function settle(mesh) {
    var mine = tweens.filter(function (t) { return t.mesh === mesh; });
    tweens = tweens.filter(function (t) { return t.mesh !== mesh; });
    mine.forEach(function (t) { t.step(1); if (t.done) t.done(); });
  }

  var puffGeo = null;
  function puffs(at, color, n, spread, rise, delay) {
    puffGeo = puffGeo || new T.IcosahedronGeometry(0.09, 0);
    for (var i = 0; i < n; i++) (function (i) {
      var m = new T.Mesh(puffGeo, new T.MeshBasicMaterial({ color: color, transparent: true, depthWrite: false }));
      var a = Math.random() * 6.283, r = Math.random() * spread;
      var from = at.clone(), by = new T.Vector3(Math.cos(a) * r, rise * (0.4 + Math.random()), Math.sin(a) * r);
      m.visible = false;
      scene.add(m);
      fading.push(m);
      tween(null, { ms: 420 + Math.random() * 200, delay: delay + i * 12, step: function (k) {
        m.visible = k < 1;
        m.position.copy(from).addScaledVector(by, k);
        m.scale.setScalar(0.6 + k * 1.6);
        m.material.opacity = 0.85 * (1 - k);
      }, done: function () { scene.remove(m); m.material.dispose(); fading.splice(fading.indexOf(m), 1); } });
    })(i);
  }

  function shake(delay, power) {
    tween(null, { ms: 280, delay: delay, linear: true, step: function (k) {
      scene.position.set(Math.sin(k * 40) * power * (1 - k), Math.sin(k * 55) * power * 0.6 * (1 - k), 0);
    } });
  }

  // How each kind travels: k runs 0..1 from `from` to `to`.
  var TRAVEL = {
    p: { ms: 460, move: function (m, k) { m.position.y = Math.abs(Math.sin(k * Math.PI * 2)) * 0.45; var s = 1 + 0.18 * Math.sin(k * Math.PI * 4); m.scale.set(size(m) / Math.sqrt(s), size(m) * s, size(m) / Math.sqrt(s)); } },
    n: { ms: 640, move: function (m, k, dir) { m.position.y = Math.sin(k * Math.PI) * 1.7; m.rotation.x = dir.z * Math.sin(k * Math.PI * 2) * -0.45; m.rotation.z = dir.x * Math.sin(k * Math.PI * 2) * 0.45; } },
    r: { ms: 620, move: function (m, k, dir) { m.position.y = Math.abs(Math.sin(k * 60)) * 0.035; var lean = k < 0.25 ? -0.22 : 0.28 * Math.sin(Math.min(1, (k - 0.25) / 0.75) * Math.PI); m.rotation.x = dir.z * lean; m.rotation.z = -dir.x * lean; },
      // wind up backwards, then dash
      path: function (k) { return k < 0.25 ? -0.06 * Math.sin(k / 0.25 * Math.PI) : Math.pow((k - 0.25) / 0.75, 2); } },
    b: { ms: 600, move: function (m, k) { m.position.y = Math.sin(k * Math.PI) * 0.5; m.rotation.y = m.userData.yaw + k * Math.PI * 2; } },
    q: { ms: 660, move: function (m, k) { m.position.y = Math.sin(k * Math.PI) * 1.1; m.rotation.y = m.userData.yaw + k * Math.PI * 4; } },
    k: { ms: 700, move: function (m, k, dir) { m.position.y = Math.abs(Math.sin(k * Math.PI * 3)) * 0.18; var w = Math.sin(k * Math.PI * 3) * 0.28; m.rotation.z = w * Math.abs(dir.z || 1); m.rotation.x = w * Math.abs(dir.x) * 0.5; } }
  };

  // What happens to a captured piece, depending on who took it.
  var VICTIM = {
    p: function (v, k, away) { v.rotation.z = -away.x * k * 1.6; v.rotation.x = away.z * k * 1.6; v.position.y = -0.5 * Math.max(0, k - 0.6); v.scale.setScalar(size(v) * (1 - Math.max(0, k - 0.7) * 3)); },
    n: function (v, k) { var f = Math.min(1, k * 2.5); v.scale.set(size(v) * (1 + f * 0.6), size(v) * Math.max(0.03, 1 - f) * (1 - Math.max(0, k - 0.8) * 5), size(v) * (1 + f * 0.6)); },
    r: function (v, k, away, home) { v.position.set(home.x + away.x * k * 7, Math.sin(k * Math.PI) * 3, home.z + away.z * k * 7); v.rotation.x = k * 14; v.rotation.z = k * 9; },
    b: function (v, k) { v.position.y = k * 1.8; v.rotation.y = k * 18; v.scale.setScalar(size(v) * (1 - k)); },
    q: function (v, k, away, home) { v.position.set(home.x + away.x * k * 2, k * 6, home.z + away.z * k * 2); v.rotation.z = k * 12; v.scale.setScalar(size(v) * (1 - k * 0.8)); },
    k: function (v, k) { v.position.y = -1.3 * k; v.rotation.y = k * 6; }
  };

  // Acts out one move. Returns after scheduling; `meshes` already reflects the result.
  function perform(a, board) {
    var mesh = meshes[a.from];
    if (!mesh || mesh.userData.code !== a.piece) return;
    var type = a.piece.toLowerCase(), style = TRAVEL[type];
    var capAt = a.ep ? a.to + (a.piece === 'P' ? 8 : -8) : a.to, victim = a.captured ? meshes[capAt] : null;
    delete meshes[a.from];
    if (victim) delete meshes[capAt];
    settle(mesh);
    var from = mesh.position.clone(), target = spot(a.to), dir = target.clone().sub(from).normalize();
    var yaw = mesh.rotation.y;
    mesh.userData.yaw = yaw;
    var promoted = null;
    if (board[a.to] !== a.piece) { // promotion: the new piece appears when the pawn arrives
      promoted = makePiece(board[a.to]);
      promoted.position.copy(target);
      promoted.visible = false;
      scene.add(promoted);
      meshes[a.to] = promoted;
      fading.push(mesh);
    } else meshes[a.to] = mesh;

    tween(mesh, { ms: style.ms, linear: true, step: function (k) {
      var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      mesh.position.lerpVectors(from, target, style.path ? style.path(k) : e);
      style.move(mesh, k, dir);
    }, done: function () {
      mesh.position.copy(target);
      mesh.rotation.set(0, yaw, 0);
      mesh.scale.setScalar(size(mesh));
      if (promoted) {
        scene.remove(mesh);
        fading.splice(fading.indexOf(mesh), 1);
        promoted.visible = true;
        puffs(target.clone().setY(0.4), 0xffe066, 22, 0.9, 1.6, 0);
      }
    } });

    if (type === 'r') for (var i = 0; i < 4; i++) puffs(from.clone().lerp(target, i / 5).setY(0.15), 0x9aa0a6, 4, 0.35, 0.5, 150 + i * 90); // exhaust
    if (type === 'b' || type === 'q') puffs(target.clone().setY(0.7), type === 'q' ? 0xff8ad8 : 0x8fd3ff, 14, 0.7, 0.9, style.ms - 150);
    if (type === 'n' || type === 'k') { puffs(target.clone().setY(0.1), 0xd8c29a, 10, 0.8, 0.3, style.ms - 40); shake(style.ms - 40, type === 'k' ? 0.09 : 0.05); }

    if (victim) {
      settle(victim);
      fading.push(victim);
      var home = victim.position.clone(), away = dir.clone();
      var at = style.ms * 0.82;
      tween(victim, { ms: 620, delay: at, linear: true, step: function (k) { VICTIM[type](victim, k, away, home); },
        done: function () { scene.remove(victim); fading.splice(fading.indexOf(victim), 1); } });
      puffs(target.clone().setY(0.5), 0xffb347, 16, 1.1, 1.0, at);
      shake(at, 0.11);
    }
  }

  // A happy little jump (picking a piece up) or a nervous tremble (king in check).
  function emote(i, kind) {
    var mesh = meshes[i];
    if (!mesh) return;
    settle(mesh);
    var home = spot(i), s = size(mesh);
    tween(mesh, { ms: kind === 'tremble' ? 700 : 340, delay: kind === 'tremble' ? 500 : 0, linear: true, step: function (k) {
      if (kind === 'tremble') mesh.position.x = home.x + Math.sin(k * 60) * 0.09 * (1 - k);
      else {
        var q = 1 + 0.16 * Math.sin(k * Math.PI * 2);
        mesh.position.y = Math.sin(k * Math.PI) * 0.35;
        mesh.scale.set(s / Math.sqrt(q), s * q, s / Math.sqrt(q));
      }
    }, done: function () { mesh.position.copy(home); mesh.scale.setScalar(s); } });
    draw();
  }

  // The mated king falls over; the winners hop.
  function celebrate(loserKing, winners) {
    var king = meshes[loserKing];
    if (king) {
      settle(king);
      var home = spot(loserKing);
      king.userData.fallen = true;
      tween(king, { ms: 700, delay: 700, step: function (k) { king.rotation.z = k * 1.5; king.position.x = home.x - k * 0.45; king.position.y = k * 0.25; } });
    }
    winners.forEach(function (i, n) {
      var m = meshes[i];
      if (!m) return;
      tween(m, { ms: 1400, delay: 900 + n * 70, linear: true, step: function (k) { m.position.y = Math.abs(Math.sin(k * Math.PI * 3)) * 0.5 * (1 - k * 0.4); },
        done: function () { m.position.y = 0; } });
    });
    draw();
  }

  function slide(mesh, to, jump) {
    settle(mesh);
    mesh.userData.fallen = false;
    mesh.rotation.x = mesh.rotation.z = 0;
    var from = mesh.position.clone(), target = spot(to);
    tweens.push({ ms: 300, step: function (k) {
      mesh.position.lerpVectors(from, target, k);
      mesh.position.y = Math.sin(k * Math.PI) * (jump ? 1.1 : 0.12);
    } });
  }
  function vanish(mesh) {
    fading.push(mesh);
    tweens.push({ ms: 320, step: function (k) {
      mesh.scale.setScalar(SIZE[mesh.userData.code.toLowerCase()] * (1 - k) + 0.01);
      mesh.position.y = -0.3 * k;
    }, done: function () { scene.remove(mesh); fading.splice(fading.indexOf(mesh), 1); } });
  }

  // Moves existing meshes to match the new position instead of rebuilding it.
  function sync(board, mated) {
    var loose = [], need = [], i;
    for (i = 0; i < 64; i++) { // stand a fallen king up again (after taking a move back)
      var k = meshes[i];
      if (k && k.userData.fallen && i !== mated) { settle(k); k.userData.fallen = false; k.rotation.z = 0; k.position.copy(spot(i)); }
    }
    for (i = 0; i < 64; i++) {
      var has = meshes[i];
      if (has && has.userData.code !== board[i]) { loose.push({ at: i, mesh: has }); delete meshes[i]; }
    }
    for (i = 0; i < 64; i++) if (board[i] && !meshes[i]) need.push(i);
    var quick = need.length > 4; // a whole new position: no animation
    need.forEach(function (to) {
      var best = -1, dist = 99;
      loose.forEach(function (l, k) {
        if (l.mesh.userData.code !== board[to]) return;
        var d = Math.abs(l.at % 8 - to % 8) + Math.abs((l.at >> 3) - (to >> 3));
        if (d < dist) { dist = d; best = k; }
      });
      var mesh;
      if (best >= 0 && !quick) {
        mesh = loose.splice(best, 1)[0].mesh;
        slide(mesh, to, mesh.userData.code.toLowerCase() === 'n');
      } else {
        mesh = makePiece(board[to]);
        mesh.position.copy(spot(to));
        scene.add(mesh);
      }
      meshes[to] = mesh;
    });
    loose.forEach(function (l) { if (quick) scene.remove(l.mesh); else vanish(l.mesh); });
  }

  function mark(i, color, opacity, shape) {
    var g = shape === 'dot' ? geo.dot : shape === 'ring' ? geo.ring : geo.flat;
    var m = new T.Mesh(g, new T.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false }));
    m.position.copy(spot(i)); m.position.y = 0.015;
    m.rotation.x = -Math.PI / 2;
    marks.add(m);
  }

  // view: { board, flipped, sel, targets: [{to, captured}], last: [], hint: [], threat: [], check }
  function update(view) {
    if (!renderer) return;
    if (view.flipped !== flipped) { flipped = view.flipped; spin = 0; place(); }
    if (view.action) perform(view.action, view.board);
    sync(view.board, view.mated);
    marks.children.forEach(function (m) { m.material.dispose(); });
    marks.clear();
    view.last.forEach(function (i) { mark(i, 0xffe94d, 0.5); });
    view.hint.forEach(function (i) { mark(i, 0x3d9bff, 0.65); });
    view.threat.forEach(function (i) { mark(i, 0xff3b30, 0.6); });
    if (view.sel >= 0) mark(view.sel, 0xffb300, 0.8);
    if (view.check >= 0) mark(view.check, 0xff2015, 0.75);
    view.targets.forEach(function (t) { mark(t.to, t.captured ? 0xe0301e : 0x0a1a0c, t.captured ? 0.95 : 0.6, t.captured ? 'ring' : 'dot'); });
    draw();
  }

  // Pixel position of a square inside the host element (for particle effects).
  function project(i, height) {
    var p = spot(i); p.y = height === undefined ? 0.4 : height;
    p.project(camera);
    return [(p.x + 1) / 2 * host.clientWidth, (1 - p.y) / 2 * host.clientHeight];
  }

  // Every square the touch could mean, the most visible first: a symbol (drawn on top),
  // then whatever the ray passes through, down to the board itself.
  function pick(x, y) {
    var r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1), camera);
    var pieces = Object.keys(meshes).map(function (k) { return meshes[k]; });
    var hits = ray.intersectObjects(pieces.concat(squares), true);
    // Labels come first; where two overlap, the one whose centre is nearer to the finger wins.
    function rank(h) {
      if (!h.object.userData.badge || !h.object.visible) return Infinity;
      var p = h.object.getWorldPosition(new T.Vector3()).project(camera);
      return Math.hypot((p.x + 1) / 2 * r.width - (x - r.left), (1 - p.y) / 2 * r.height - (y - r.top));
    }
    hits.sort(function (a, b) { var m = rank(a), n = rank(b); return m === n ? 0 : m - n; });
    var out = [];
    hits.forEach(function (h) {
      var o = h.object, i = o.userData.square;
      if (o.userData.badge && !o.visible) return;
      if (i === undefined) {
        while (o.parent && o.parent !== scene) o = o.parent;
        i = +Object.keys(meshes).filter(function (k) { return meshes[k] === o; })[0];
      }
      if (i >= 0 && out.indexOf(i) < 0) out.push(i);
    });
    return out;
  }

  // Returns false when WebGL is not available; the 2D board is used then.
  function init(element, tapHandler) {
    if (renderer) return true;
    if (!T) return false;
    host = element; onTap = tapHandler;
    canvas = document.createElement('canvas');
    canvas.id = 'view3d';
    try { renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true }); }
    catch (e) { renderer = null; return false; }
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    host.appendChild(canvas);
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(39, 1, 1, 60);
    scene.add(new T.HemisphereLight(0xffffff, 0x4a3a2c, 0.65));
    var sun = new T.DirectionalLight(0xfff2dc, 0.7);
    sun.position.set(-4, 9, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    var s = sun.shadow.camera; s.left = s.bottom = -6; s.right = s.top = 6;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    var rim = new T.DirectionalLight(0x8fb4ff, 0.3);
    rim.position.set(5, 4, -6);
    scene.add(rim);
    mat.white = new T.MeshStandardMaterial({ color: 0xfff1d2, roughness: 0.42, metalness: 0.02 });
    mat.black = new T.MeshStandardMaterial({ color: 0x141116, roughness: 0.38, metalness: 0.15 });
    mat.detail = new T.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.5 });
    mat.whiteRim = outline(0x35200c);
    mat.blackRim = outline(0xe9d9a8);
    buildShapes();
    geo.flat = new T.PlaneGeometry(0.98, 0.98);
    geo.dot = new T.CircleGeometry(0.16, 24);
    geo.ring = new T.RingGeometry(0.4, 0.49, 32);
    buildBoard();
    marks = new T.Group();
    scene.add(marks);
    place();

    // A short touch selects a square; dragging sideways turns the board.
    var down = null;
    canvas.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, spin: spin, moved: false }; });
    canvas.addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - down.x;
      if (Math.abs(dx) > 12) down.moved = true;
      if (down.moved) { spin = down.spin - dx / 110; place(); draw(); }
    });
    canvas.addEventListener('pointerup', function (e) {
      if (down && !down.moved) { var list = pick(e.clientX, e.clientY); if (list.length) onTap(list); }
      down = null;
    });
    canvas.addEventListener('pointercancel', function () { down = null; });
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    canvas.addEventListener('webglcontextrestored', draw);
    root.addEventListener('resize', resize);
    return true;
  }

  // options: { angle: 'low' | 'mid' | 'top', badges: boolean }
  function configure(options) {
    tilt = ANGLES[options.angle] === undefined ? ANGLES.mid : ANGLES[options.angle];
    badges = options.badges;
    if (!renderer) return;
    Object.keys(meshes).forEach(function (k) {
      var mesh = meshes[k];
      mesh.children.forEach(function (c) { if (c.userData.badge) fitBadge(c, mesh.userData.code.toLowerCase()); });
    });
    place();
    draw();
  }

  root.Board3D = {
    init: init, update: update, emote: emote,
    lean: function (i) { return meshes[i] ? meshes[i].rotation.z : 0; }, celebrate: celebrate, resize: resize, project: project, configure: configure,
    symbolHeight: function (i) { return meshes[i] ? BADGE_Y : 0; },
    reset: function () {
      if (!renderer) return;
      Object.keys(meshes).forEach(function (k) { scene.remove(meshes[k]); });
      fading.forEach(function (m) { scene.remove(m); });
      meshes = {}; fading = []; tweens = []; spin = 0; flipped = false; scene.position.set(0, 0, 0); place();
    }
  };
})(this);
