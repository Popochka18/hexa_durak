/* ═══════════════════════════════════════════════════════════════════════
   Гекса-Дурак · ЭФФЕКТЫ
   Пыль и искры на отдельном холсте + синтезированный звук (без ассетов).
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';
var HD = window.HD;

/* ── Частицы ───────────────────────────────────────────────────────── */

var cv, ctx, parts = [], raf = null, dpr = 1;

function resize() {
  if (!cv) return;
  var r = cv.parentNode.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width  = Math.round(r.width  * dpr);
  cv.height = Math.round(r.height * dpr);
  cv.style.width  = r.width + 'px';
  cv.style.height = r.height + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function loop() {
  raf = null;
  ctx.clearRect(0, 0, cv.width / dpr, cv.height / dpr);

  for (var i = parts.length - 1; i >= 0; i--) {
    var p = parts[i];
    p.life -= 1;
    if (p.life <= 0) { parts.splice(i, 1); continue; }

    p.vy += p.g;
    p.vx *= p.drag;
    p.vy *= p.drag;
    p.x += p.vx;
    p.y += p.vy;

    var t = p.life / p.max, alpha = p.fade === 'in-out' ? Math.sin(t * Math.PI) : t;

    ctx.globalAlpha = Math.max(0, Math.min(1, alpha)) * p.a;
    if (p.kind === 'ring') {
      ctx.strokeStyle = p.c;
      ctx.lineWidth = p.w * t;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1.6 - t), 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = p.c;
      ctx.lineWidth = p.r;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  if (parts.length) raf = requestAnimationFrame(loop);
}

function kick() { if (!raf && parts.length) raf = requestAnimationFrame(loop); }

function rnd(a, b) { return a + Math.random() * (b - a); }

var FX = {
  init: function (canvas) {
    cv = canvas;
    ctx = cv.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
  },

  resize: resize,

  /** Пыль от удара картой о сукно. */
  dust: function (x, y, power) {
    power = power || 1;
    var n = Math.round(10 * power), i;
    for (i = 0; i < n; i++) {
      var a = rnd(0, Math.PI * 2), s = rnd(0.6, 3.4) * power;
      parts.push({
        kind: 'dust', x: x + rnd(-14, 14), y: y + rnd(-8, 8),
        vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.45 - rnd(0.1, 0.7),
        g: 0.012, drag: 0.955, r: rnd(0.7, 2.3),
        c: Math.random() < 0.3 ? '#d8c9a4' : '#9c8f74',
        a: rnd(0.18, 0.5), life: rnd(34, 70) | 0, max: 70, fade: 'in-out'
      });
    }
    parts.push({
      kind: 'ring', x: x, y: y, vx: 0, vy: 0, g: 0, drag: 1,
      r: 20 * power, w: 2.4, c: 'rgba(240,225,190,.55)',
      a: 0.5, life: 20, max: 20, fade: 'out'
    });
    kick();
  },

  /** Искры козыря — тёплое золото. */
  sparks: function (x, y, power) {
    power = power || 1;
    var n = Math.round(20 * power), i;
    for (i = 0; i < n; i++) {
      var a = rnd(0, Math.PI * 2), s = rnd(1.6, 7) * power;
      parts.push({
        kind: 'spark', x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7 - rnd(0.4, 1.6),
        g: 0.14, drag: 0.93, r: rnd(0.9, 2.1),
        c: Math.random() < 0.45 ? '#ffd98a' : (Math.random() < 0.5 ? '#ffae3c' : '#fff3cf'),
        a: rnd(0.55, 1), life: rnd(24, 52) | 0, max: 52, fade: 'out'
      });
    }
    parts.push({
      kind: 'ring', x: x, y: y, vx: 0, vy: 0, g: 0, drag: 1,
      r: 26 * power, w: 3, c: 'rgba(255,196,92,.7)',
      a: 0.8, life: 22, max: 22, fade: 'out'
    });
    FX.dust(x, y, power * 0.6);
  },

  /** Тусклая вспышка при объявлении джокера. */
  arcane: function (x, y) {
    for (var i = 0; i < 26; i++) {
      var a = rnd(0, Math.PI * 2), s = rnd(0.5, 3.2);
      parts.push({
        kind: 'dust', x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - rnd(0.3, 1.2),
        g: -0.02, drag: 0.96, r: rnd(0.8, 2.6),
        c: Math.random() < 0.5 ? '#c9a6ff' : '#8fe6d0',
        a: rnd(0.3, 0.8), life: rnd(40, 80) | 0, max: 80, fade: 'in-out'
      });
    }
    parts.push({
      kind: 'ring', x: x, y: y, vx: 0, vy: 0, g: 0, drag: 1,
      r: 34, w: 2.6, c: 'rgba(190,160,255,.65)', a: 0.75, life: 30, max: 30, fade: 'out'
    });
    kick();
  },

  clear: function () { parts.length = 0; if (ctx) ctx.clearRect(0, 0, cv.width, cv.height); }
};

/* ── Звук ──────────────────────────────────────────────────────────── */

var actx = null, master = null, enabled = true, noise = null;

function audio() {
  if (actx) return actx;
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  actx = new AC();
  master = actx.createGain();
  master.gain.value = 0.5;
  master.connect(actx.destination);
  return actx;
}

function noiseBuffer(c) {
  if (noise) return noise;
  var len = c.sampleRate * 1.2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noise = b;
  return b;
}

function burst(o) {
  var c = audio();
  if (!c || !enabled) return;
  var src = c.createBufferSource(); src.buffer = noiseBuffer(c);
  var flt = c.createBiquadFilter(); flt.type = o.type || 'lowpass';
  flt.frequency.setValueAtTime(o.f0, c.currentTime);
  flt.frequency.exponentialRampToValueAtTime(Math.max(60, o.f1), c.currentTime + o.dur);
  if (o.q) flt.Q.value = o.q;
  var g = c.createGain();
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.exponentialRampToValueAtTime(o.vol, c.currentTime + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + o.dur);
  src.connect(flt); flt.connect(g); g.connect(master);
  src.start(); src.stop(c.currentTime + o.dur + 0.02);
}

function tone(freq, dur, vol, type, slideTo) {
  var c = audio();
  if (!c || !enabled) return;
  var o = c.createOscillator(), g = c.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, c.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  o.connect(g); g.connect(master);
  o.start(); o.stop(c.currentTime + dur + 0.02);
}

var SFX = {
  unlock: function () { var c = audio(); if (c && c.state === 'suspended') c.resume(); },
  setEnabled: function (v) { enabled = !!v; if (enabled) SFX.unlock(); },
  isEnabled: function () { return enabled; },

  /** Глухой удар карты о сукно. */
  thud: function () {
    burst({ f0: 1400, f1: 180, dur: 0.13, vol: 0.16 });
    tone(90, 0.1, 0.05, 'sine', 55);
  },
  /** Козырь: удар + звон. */
  trumpHit: function () {
    burst({ f0: 2600, f1: 300, dur: 0.16, vol: 0.15 });
    tone(1180, 0.34, 0.055, 'triangle', 1770);
    setTimeout(function () { tone(1560, 0.26, 0.035, 'sine', 2340); }, 55);
  },
  /** Свиток джокера. */
  arcane: function () {
    tone(320, 0.5, 0.05, 'sine', 780);
    setTimeout(function () { tone(470, 0.45, 0.04, 'triangle', 940); }, 90);
    burst({ type: 'bandpass', f0: 900, f1: 2600, dur: 0.5, vol: 0.05, q: 6 });
  },
  shuffle: function () {
    for (var i = 0; i < 7; i++) {
      setTimeout(function () { burst({ f0: 3200, f1: 700, dur: 0.07, vol: 0.07 }); }, i * 62);
    }
  },
  take: function () { burst({ f0: 900, f1: 140, dur: 0.3, vol: 0.13 }); tone(220, 0.28, 0.05, 'sine', 120); },
  sweep: function () { burst({ f0: 2200, f1: 500, dur: 0.34, vol: 0.1 }); },
  draw:  function () { burst({ f0: 2600, f1: 900, dur: 0.06, vol: 0.06 }); },
  click: function () { tone(660, 0.05, 0.035, 'square', 520); },
  win:   function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.5, 0.06, 'triangle'); }, i * 110); }); },
  lose:  function () { [392, 330, 262, 196].forEach(function (f, i) { setTimeout(function () { tone(f, 0.6, 0.06, 'sine'); }, i * 140); }); }
};

HD.fx  = FX;
HD.sfx = SFX;

})();
