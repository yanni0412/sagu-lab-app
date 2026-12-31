// Character voices, synthesised with WebAudio (no sound files), and their speech bubbles.
(function (root) {
  'use strict';

  var noiseCache = null;
  function noise(ctx) {
    if (!noiseCache || noiseCache.sampleRate !== ctx.sampleRate) {
      noiseCache = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = noiseCache.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var src = ctx.createBufferSource();
    src.buffer = noiseCache;
    return src;
  }
  function envelope(ctx, out, t, peak, attack, dur) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    return g;
  }
  // One note whose pitch follows `glide`: [[time offset, frequency], ...]
  function tone(ctx, out, t, type, glide, dur, peak) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(glide[0][1], t + glide[0][0]);
    for (var i = 1; i < glide.length; i++) o.frequency.linearRampToValueAtTime(glide[i][1], t + glide[i][0]);
    o.connect(envelope(ctx, out, t, peak, 0.015, dur));
    o.start(t); o.stop(t + dur + 0.02);
    return o;
  }
  function hiss(ctx, out, t, dur, peak, kind, freq, q) {
    var src = noise(ctx), f = ctx.createBiquadFilter();
    f.type = kind; f.frequency.value = freq; f.Q.value = q || 1;
    src.connect(f); f.connect(envelope(ctx, out, t, peak, 0.005, dur));
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
  function wobble(ctx, param, t, dur, rate, depth, type) {
    var l = ctx.createOscillator(), g = ctx.createGain();
    l.type = type || 'sine'; l.frequency.value = rate; g.gain.value = depth;
    l.connect(g); g.connect(param);
    l.start(t); l.stop(t + dur + 0.02);
  }

  var VOICE = {
    // A whinny: a high, trembling call falling in pitch, then hooves.
    n: function (ctx, out, t) {
      var band = ctx.createBiquadFilter();
      band.type = 'bandpass'; band.frequency.value = 1700; band.Q.value = 1.1; band.connect(out);
      var o = tone(ctx, band, t, 'sawtooth', [[0, 850], [0.12, 1500], [0.35, 1150], [0.75, 480]], 0.8, 0.55);
      wobble(ctx, o.frequency, t, 0.8, 13, 150);
      [0.84, 0.96, 1.14, 1.26].forEach(function (d, i) { hiss(ctx, out, t + d, 0.06, 0.5, 'bandpass', i % 2 ? 900 : 1300, 6); });
    },
    // A car revving: a low buzzing engine that putters, twice, with exhaust noise.
    r: function (ctx, out, t) {
      [[0, 0.32, 120], [0.34, 0.62, 190]].forEach(function (rev) {
        var lp = ctx.createBiquadFilter(), am = ctx.createGain();
        lp.type = 'lowpass'; lp.frequency.value = 700; am.gain.value = 0.6;
        am.connect(lp); lp.connect(out);
        wobble(ctx, am.gain, t + rev[0], rev[1], 28, 0.4, 'square');
        tone(ctx, am, t + rev[0], 'sawtooth', [[0, 52], [rev[1] * 0.45, rev[2]], [rev[1], 60]], rev[1], 0.55);
        hiss(ctx, out, t + rev[0], rev[1], 0.12, 'lowpass', 420);
      });
    },
    b: function (ctx, out, t) { // magic chimes
      [784, 988, 1175, 1568, 1976].forEach(function (f, i) {
        tone(ctx, out, t + i * 0.07, 'sine', [[0, f], [0.4, f * 1.01]], 0.45, 0.16);
      });
    },
    q: function (ctx, out, t) { // a haughty laugh and a sparkle
      [0, 0.14, 0.28].forEach(function (d, i) {
        tone(ctx, out, t + d, 'triangle', [[0, 720 - i * 40], [0.05, 900 - i * 50], [0.11, 640 - i * 40]], 0.12, 0.3);
      });
      [2093, 2637, 3136].forEach(function (f, i) { tone(ctx, out, t + 0.42 + i * 0.05, 'sine', [[0, f]], 0.3, 0.09); });
    },
    k: function (ctx, out, t) { // drum and a royal "ahem"
      tone(ctx, out, t, 'sine', [[0, 150], [0.25, 50]], 0.35, 0.7);
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(out);
      tone(ctx, lp, t + 0.18, 'square', [[0, 196]], 0.2, 0.22);
      tone(ctx, lp, t + 0.4, 'square', [[0, 262]], 0.38, 0.25);
    },
    p: function (ctx, out, t) { // boing
      tone(ctx, out, t, 'sine', [[0, 260], [0.09, 620], [0.16, 420]], 0.18, 0.35);
      tone(ctx, out, t + 0.2, 'sine', [[0, 360], [0.08, 760], [0.14, 560]], 0.16, 0.25);
    },
    hit: function (ctx, out, t) { // crash
      tone(ctx, out, t, 'sine', [[0, 190], [0.18, 45]], 0.25, 0.7);
      hiss(ctx, out, t, 0.28, 0.45, 'highpass', 900);
    },
    ouch: function (ctx, out, t) {
      tone(ctx, out, t, 'triangle', [[0, 640], [0.3, 160]], 0.32, 0.28);
    }
  };

  var SAY = {
    move: { p: '뿅!', n: '히히힝! 🐴', r: '부르릉! 🚗', b: '샤라랑 ✨', q: '오호호 👑', k: '에헴!' },
    take: { p: '얍! 박치기!', n: '밟았다! 🐎', r: '빵빵! 비켜! 💥', b: '사라져라~ 🪄', q: '물렀거라! 💃', k: '이놈! 👊' },
    ouch: ['으악!', '아야!', '살려줘~', '두고 보자!'],
    check: '앗, 위험해! 😱',
    mate: '항복이오… 🏳️'
  };

  root.Fun = { VOICE: VOICE, SAY: SAY };
})(this);
