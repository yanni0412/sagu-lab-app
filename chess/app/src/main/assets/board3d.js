// 3D board and pieces (three.js). Pieces are built from code, so there are no model files.
// Renders only when something changes, to spare the battery.
(function (root) {
  'use strict';
  var T = root.THREE;
  var SIZE = 1.1; // piece scale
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
      g.rotation.y = white ? 0.6 : -0.6; // mostly side-on, so the horse reads as a horse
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
    g.children.forEach(function (c) { c.material = c.userData.dark ? mat.detail : (white ? mat.white : mat.black); });
    g.scale.setScalar(SIZE);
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
    var frame = new T.Mesh(new T.BoxGeometry(8.9, 0.34, 8.9), new T.MeshStandardMaterial({ map: woodTexture('#4a2c1a', '#32190c'), roughness: 0.55 }));
    frame.position.y = -0.19;
    frame.receiveShadow = true;
    scene.add(frame);
    var light = new T.MeshStandardMaterial({ map: woodTexture('#e8cda0', '#d4b07c'), roughness: 0.6 });
    var dark = new T.MeshStandardMaterial({ map: woodTexture('#8d5a37', '#744627'), roughness: 0.6 });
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
    var a = spin + (flipped ? Math.PI : 0), tilt = 0.72, d = 15.2 + 4.6 * Math.abs(Math.sin(2 * a)); // back off when turned
    camera.position.set(Math.sin(a) * Math.sin(tilt) * d, Math.cos(tilt) * d, Math.cos(a) * Math.sin(tilt) * d);
    camera.lookAt(0, -0.1, 0);
    scene.children.forEach(function (c) { if (c.userData.label) c.rotation.z = a; });
  }

  function frameLoop(now) {
    tweens = tweens.filter(function (t) {
      t.start = t.start || now;
      var k = Math.min(1, (now - t.start) / t.ms);
      t.step(k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
      if (k >= 1 && t.done) t.done();
      return k < 1;
    });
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
    draw();
  }

  function slide(mesh, to, jump) {
    var from = mesh.position.clone(), target = spot(to);
    tweens.push({ ms: 300, step: function (k) {
      mesh.position.lerpVectors(from, target, k);
      mesh.position.y = Math.sin(k * Math.PI) * (jump ? 1.1 : 0.12);
    } });
  }
  function vanish(mesh) {
    fading.push(mesh);
    tweens.push({ ms: 320, step: function (k) {
      mesh.scale.setScalar(SIZE * (1 - k) + 0.01);
      mesh.position.y = -0.3 * k;
    }, done: function () { scene.remove(mesh); fading.splice(fading.indexOf(mesh), 1); } });
  }

  // Moves existing meshes to match the new position instead of rebuilding it.
  function sync(board) {
    var loose = [], need = [], i;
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
    sync(view.board);
    marks.children.forEach(function (m) { m.material.dispose(); });
    marks.clear();
    view.last.forEach(function (i) { mark(i, 0xf7e26b, 0.45); });
    view.hint.forEach(function (i) { mark(i, 0x3d9bff, 0.65); });
    view.threat.forEach(function (i) { mark(i, 0xff3b30, 0.6); });
    if (view.sel >= 0) mark(view.sel, 0x2fcf6f, 0.65);
    if (view.check >= 0) mark(view.check, 0xff2015, 0.75);
    view.targets.forEach(function (t) { mark(t.to, t.captured ? 0xc0392b : 0x102010, t.captured ? 0.9 : 0.45, t.captured ? 'ring' : 'dot'); });
    draw();
  }

  // Pixel position of a square inside the host element (for particle effects).
  function project(i) {
    var p = spot(i); p.y = 0.4;
    p.project(camera);
    return [(p.x + 1) / 2 * host.clientWidth, (1 - p.y) / 2 * host.clientHeight];
  }

  function pick(x, y) {
    var r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1), camera);
    var pieces = Object.keys(meshes).map(function (k) { return meshes[k]; });
    var hit = ray.intersectObjects(pieces.concat(squares), true)[0];
    if (!hit) return -1;
    var o = hit.object;
    if (o.userData.square !== undefined) return o.userData.square;
    while (o.parent && o.parent !== scene) o = o.parent;
    return +Object.keys(meshes).filter(function (k) { return meshes[k] === o; })[0];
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
    scene.add(new T.HemisphereLight(0xdfe8ff, 0x3a2a1c, 0.6));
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
    mat.white = new T.MeshStandardMaterial({ color: 0xe6d3ac, roughness: 0.34, metalness: 0.08 });
    mat.black = new T.MeshStandardMaterial({ color: 0x1b1519, roughness: 0.24, metalness: 0.3 });
    mat.detail = new T.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.5 });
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
      if (down && !down.moved) { var i = pick(e.clientX, e.clientY); if (i >= 0) onTap(i); }
      down = null;
    });
    canvas.addEventListener('pointercancel', function () { down = null; });
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    canvas.addEventListener('webglcontextrestored', draw);
    root.addEventListener('resize', resize);
    return true;
  }

  root.Board3D = {
    init: init, update: update, resize: resize, project: project,
    reset: function () {
      if (!renderer) return;
      Object.keys(meshes).forEach(function (k) { scene.remove(meshes[k]); });
      fading.forEach(function (m) { scene.remove(m); });
      meshes = {}; fading = []; tweens = []; spin = 0; flipped = false; place();
    }
  };
})(this);
