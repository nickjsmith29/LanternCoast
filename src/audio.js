/* Tiny WebAudio synth. Nothing plays before a user gesture. */
(function (root) {
  'use strict';
  var ctx = null, master = null, unlocked = false, lastPlay = {};
  var A = { muted: false };

  function ensure() {
    if (!unlocked) return null;
    if (!ctx) {
      try {
        var C = root.AudioContext || root.webkitAudioContext;
        if (!C) return null;
        ctx = new C(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
      } catch (e) { return null; }
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* ignore */ } }
    return ctx;
  }
  A.unlock = function () { unlocked = true; ensure(); };
  A.setMuted = function (m) { A.muted = !!m; };

  function tone(freq, dur, type, vol, when, slideTo) {
    var c = ensure(); if (!c || A.muted) return;
    var t = c.currentTime + (when || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, fq, when, fq2) {
    var c = ensure(); if (!c || A.muted) return;
    var t = c.currentTime + (when || 0), n = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var s = c.createBufferSource(); s.buffer = buf;
    var f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(fq || 800, t);
    if (fq2) f.frequency.exponentialRampToValueAtTime(fq2, t + dur);
    var g = c.createGain(); g.gain.value = vol || 0.2;
    s.connect(f); f.connect(g); g.connect(master); s.start(t);
  }
  function throttle(k, ms) {
    var n = Date.now();
    if (lastPlay[k] && n - lastPlay[k] < ms) return false;
    lastPlay[k] = n; return true;
  }

  A.play = function (name) {
    if (!unlocked || A.muted) return;
    switch (name) {
      case 'place': tone(330, 0.09, 'triangle', 0.22); tone(495, 0.12, 'triangle', 0.2, 0.07); break;
      case 'upgrade': tone(440, 0.1, 'triangle', 0.2); tone(587, 0.1, 'triangle', 0.2, 0.08); tone(880, 0.18, 'triangle', 0.2, 0.16); break;
      case 'sell': tone(500, 0.12, 'square', 0.1, 0, 250); break;
      case 'harpoon': if (throttle('h', 60)) { noise(0.08, 0.12, 2400, 0, 900); tone(520, 0.07, 'sawtooth', 0.05, 0, 260); } break;
      case 'net': if (throttle('n', 80)) { noise(0.16, 0.1, 1200, 0, 500); } break;
      case 'mortar': if (throttle('m', 100)) { tone(140, 0.2, 'sine', 0.25, 0, 60); noise(0.1, 0.1, 300); } break;
      case 'burst': if (throttle('b', 60)) { noise(0.3, 0.22, 600, 0, 120); tone(90, 0.25, 'sine', 0.2, 0, 40); } break;
      case 'bell': if (throttle('bl', 120)) { tone(880, 0.9, 'sine', 0.13); tone(1320, 0.6, 'sine', 0.06); } break;
      case 'kill': if (throttle('k', 40)) tone(500 + Math.random() * 300, 0.09, 'sine', 0.14, 0, 1100); break;
      case 'leak': tone(110, 0.3, 'sine', 0.4, 0, 45); noise(0.2, 0.15, 200); break;
      case 'tide': noise(1.4, 0.2, 300, 0, 1400); break;
      case 'wave': tone(262, 0.2, 'triangle', 0.18); tone(392, 0.3, 'triangle', 0.18, 0.15); break;
      case 'clear': tone(523, 0.15, 'triangle', 0.18); tone(659, 0.15, 'triangle', 0.18, 0.12); tone(784, 0.3, 'triangle', 0.2, 0.24); break;
      case 'boss': tone(70, 1.2, 'sawtooth', 0.22, 0, 40); noise(0.8, 0.12, 150); break;
      case 'overheat': tone(220, 0.35, 'square', 0.1, 0, 110); break;
      case 'tap': tone(700, 0.04, 'sine', 0.08); break;
      case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone(f, 0.28, 'triangle', 0.2, i * 0.15); }); break;
      case 'lose': [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.4, 'sine', 0.22, i * 0.25); }); break;
      case 'rewind': tone(800, 0.6, 'sine', 0.2, 0, 200); break;
      case 'horn': if (throttle('hn', 200)) { tone(110, 0.55, 'sawtooth', 0.14, 0, 90); tone(165, 0.5, 'triangle', 0.12, 0.02, 130); noise(0.35, 0.08, 400, 0, 150); } break;
      case 'crab': if (throttle('cb', 120)) { tone(260, 0.07, 'square', 0.12, 0, 120); tone(200, 0.09, 'square', 0.1, 0.07, 90); noise(0.12, 0.1, 1800, 0, 600); } break;
      case 'snare': if (throttle('sn', 120)) { noise(0.25, 0.09, 700, 0, 1400); tone(300, 0.2, 'sine', 0.08, 0, 520); } break;
      case 'mill': if (throttle('ml', 150)) { tone(660, 0.1, 'triangle', 0.12); tone(880, 0.16, 'triangle', 0.1, 0.08); } break;
      case 'crack': if (throttle('cr', 80)) { noise(0.1, 0.14, 3200, 0, 1200); tone(900, 0.06, 'square', 0.06, 0, 400); } break;
      case 'reveal':
        [392, 523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.4, 'triangle', 0.18, i * 0.11); tone(f * 2, 0.5, 'sine', 0.05, i * 0.11 + 0.03); });
        tone(1568, 0.9, 'sine', 0.07, 0.6); tone(2093, 0.9, 'sine', 0.04, 0.7); noise(0.6, 0.05, 5000, 0.5, 9000);
        break;
    }
  };
  root.LCA = A;
})(typeof window !== 'undefined' ? window : globalThis);
