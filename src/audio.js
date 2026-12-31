/* Tiny WebAudio synth. Nothing plays before a user gesture. */
(function (root) {
  'use strict';
  var ctx = null, master = null, unlocked = false, lastPlay = {};
  var A = { muted: false, musicOn: true, hapticsOn: false };
  var musicGain = null, mTimer = 0, mNext = 0, mStep = 0, mLevel = 0, mTarget = 0;

  var hushed = false;
  // wake it from any state but 'running' and 'closed': iOS says 'interrupted' after a call or an alarm. A refusal is ignored.
  function wake() { if (ctx.state === 'running' || ctx.state === 'closed') return; try { var p = ctx.resume(); if (p && p.catch) p.catch(function () { /* the next sound or tap asks again */ }); } catch (e) { /* ignore */ } }
  function ensure() {
    if (!unlocked) return null;
    if (!ctx) {
      try {
        var C = root.AudioContext || root.webkitAudioContext;
        if (!C) return null;
        ctx = new C(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
      } catch (e) { return null; }
    }
    if (!hushed) wake();
    return ctx;
  }
  A.unlock = function () { unlocked = true; ensure(); A.startMusic(); };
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
  // a swell of water: noise that rises, breaks and draws back
  function swell(dur, vol, f0, f1, when) {
    var c = ensure(); if (!c || A.muted) return;
    var t = c.currentTime + (when || 0), n = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = c.createBufferSource(); s.buffer = buf;
    var f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.65); f.frequency.exponentialRampToValueAtTime(f0, t + dur);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t);
  }
  function throttle(k, ms) {
    var n = Date.now();
    if (lastPlay[k] && n - lastPlay[k] < ms) return false;
    lastPlay[k] = n; return true;
  }

  // ---- music: a calm synthesised night loop (no files, so it never blocks loading). It swells while a wave is running. ----
  // Four slow chords on a pentatonic palette, a soft pad, a bell-like arpeggio and, during waves, a gentle pulse bass.
  var CH = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G (midi)
  var ARP = [0, 1, 2, 1, 2, 1, 0, 2];
  function mf(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function mtone(freq, t, dur, type, vol) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.6, dur * 0.3)); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + dur + 0.05);
  }
  function mSchedule() {
    if (!ctx || !musicGain || !A.musicOn || ctx.state !== 'running') return;
    var BEAT = 0.75, now = ctx.currentTime;
    if (mNext < now) mNext = now + 0.1;
    while (mNext < now + 1.5) {
      if (A.drums && (mStep % 2 === 0)) { tone(70, 0.18, 'sine', 0.22, mNext - now, 40); if (mStep % 4 === 2) noise(0.12, 0.08, 900, mNext - now, 400); }
      var bar = Math.floor(mStep / 8), ch = CH[bar % 4], i = mStep % 8, t = mNext;
      if (i === 0) { for (var k = 0; k < 3; k++) { mtone(mf(ch[k] + 12), t, BEAT * 8.4, 'sine', 0.05); } mtone(mf(ch[0] - 12), t, BEAT * 8, 'triangle', 0.07); }
      if (i % 2 === 0 || mLevel > 0.5) mtone(mf(ch[ARP[i]] + 24), t, BEAT * 1.6, 'sine', 0.03 + 0.03 * mLevel);
      if (mLevel > 0.3 && i % 2 === 0) mtone(mf(ch[0] - 12), t, BEAT * 0.9, 'triangle', 0.05 * mLevel);
      mNext += BEAT; mStep++;
    }
    mLevel += (mTarget - mLevel) * 0.2;
  }
  A.startMusic = function () {
    if (mTimer || !A.musicOn) return;
    var c = ensure(); if (!c) return;
    if (!musicGain) { musicGain = c.createGain(); musicGain.gain.value = 0.55; musicGain.connect(master); }
    mTimer = setInterval(mSchedule, 400); mSchedule();
  };
  A.setMusic = function (on) {
    A.musicOn = !!on;
    if (on) A.startMusic();
    else if (mTimer) { clearInterval(mTimer); mTimer = 0; }
  };
  A.setIntensity = function (x) { mTarget = x; };
  A.musicState = function () { return { timer: !!mTimer, ctx: ctx ? ctx.state : 'none', level: mLevel, target: mTarget, step: mStep }; };
  // quiet while the game can't be seen (hold.js), and back when it can
  A.hush = function (on) { hushed = !!on; if (on) A.suspend(); else A.resume(); };
  A.suspend = function () { try { if (ctx && ctx.state === 'running') ctx.suspend(); } catch (e) { /* ignore */ } };
  A.resume = function () { if (unlocked && !hushed && ctx) wake(); };

  // ---- haptics: Capacitor Haptics in the apps, the Vibration API on the web. Off by default on the web, on in the apps. ----
  var PAT = { build: 12, upgrade: [10, 40, 10], medium: 25, life: 70, lose: [40, 60, 40], win: [20, 50, 20, 50, 70], tap: 6 };
  A.haptic = function (kind) {
    if (!A.hapticsOn) return;
    try {
      var H = root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.Haptics;
      if (H) { if (kind === 'life') H.notification({ type: 'ERROR' }); else if (kind === 'lose') H.notification({ type: 'WARNING' }); else if (kind === 'win') H.notification({ type: 'SUCCESS' }); else H.impact({ style: (kind === 'upgrade' || kind === 'medium') ? 'MEDIUM' : 'LIGHT' }); return; }
      if (root.navigator && root.navigator.vibrate) root.navigator.vibrate(PAT[kind] || 10);
    } catch (e) { /* ignore */ }
  };
  A.inApp = function () { return !!(root.Capacitor && root.Capacitor.isNativePlatform && root.Capacitor.isNativePlatform()); };

  // Sounds whose body sits below 450 Hz also carry a short, quiet upper layer: a phone's speaker plays little under that,
  // and most players hear the game through one. tools/critic/sound-check.mjs measures every sound through such a filter.
  A.play = function (name, arg) {
    if (!unlocked || A.muted || hushed) return;
    switch (name) {
      case 'place': tone(330, 0.09, 'triangle', 0.22); tone(495, 0.12, 'triangle', 0.2, 0.07); break;
      case 'upgrade': tone(440, 0.1, 'triangle', 0.2); tone(587, 0.1, 'triangle', 0.2, 0.08); tone(880, 0.18, 'triangle', 0.2, 0.16); break;
      case 'sell': tone(500, 0.12, 'square', 0.1, 0, 250); break;
      case 'harpoon': if (throttle('h', 60)) { noise(0.08, 0.12, 2400, 0, 900); tone(520, 0.07, 'sawtooth', 0.05, 0, 260); } break;
      case 'net': if (throttle('n', 80)) { noise(0.16, 0.1, 1200, 0, 500); } break;
      case 'mortar': if (throttle('m', 100)) { tone(140, 0.2, 'sine', 0.25, 0, 60); noise(0.1, 0.1, 300); noise(0.09, 0.17, 1300, 0.01, 700); tone(640, 0.09, 'triangle', 0.08, 0.01, 480); } break;
      case 'burst': if (throttle('b', 60)) { noise(0.3, 0.22, 600, 0, 120); tone(90, 0.25, 'sine', 0.2, 0, 40); noise(0.18, 0.08, 1700, 0.02, 900); } break;
      case 'bell': if (throttle('bl', 120)) { tone(880, 0.9, 'sine', 0.13); tone(1320, 0.6, 'sine', 0.06); } break;
      case 'kill': if (throttle('k', 40)) { var ks = A.streak | 0; tone(480 + Math.min(ks, 12) * 45 + Math.random() * 120, 0.09, 'sine', 0.14, 0, 1100 + ks * 40); } break;
      case 'combo': tone(660, 0.12, 'triangle', 0.2); tone(880, 0.14, 'triangle', 0.2, 0.07); tone(1175, 0.2, 'triangle', 0.18, 0.14); break;
      case 'lburst': if (throttle('lb', 80)) { noise(0.35, 0.12, 2400, 0, 5200); tone(520, 0.35, 'sine', 0.14, 0, 1040); tone(780, 0.3, 'sine', 0.08, 0.05); } break;
      case 'douse': tone(240, 0.3, 'triangle', 0.18, 0, 120); noise(0.15, 0.08, 500); tone(720, 0.22, 'triangle', 0.1, 0.05, 480); noise(0.16, 0.09, 1500, 0.02, 900); break;
      case 'flash': noise(0.3, 0.1, 2600, 0, 5200); tone(300, 0.3, 'sine', 0.12, 0, 900); break;
      case 'stormbell': tone(523, 1.4, 'sine', 0.2); tone(784, 1.2, 'sine', 0.12); tone(1046, 1.0, 'sine', 0.08, 0.05); noise(0.5, 0.1, 500, 0, 2400); break;
      case 'ready': tone(988, 0.22, 'sine', 0.1); tone(1319, 0.3, 'sine', 0.08, 0.08); break;
      case 'leak': if (throttle('lk', 450)) { tone(110, 0.3, 'sine', 0.4, 0, 45); noise(0.2, 0.15, 200); tone(659, 0.2, 'triangle', 0.23, 0.09); tone(523, 0.34, 'triangle', 0.23, 0.23); } break;
      case 'tide': swell(2.6, 0.45, 220, 2200); swell(1.6, 0.18, 600, 4200, 0.7); [196, 294, 392, 587].forEach(function (f, i) { tone(f, 1.3, 'sine', 0.07, 0.5 + i * 0.22); }); break;
      case 'ebb': swell(1.8, 0.3, 1600, 300); [392, 294].forEach(function (f, i) { tone(f, 0.9, 'sine', 0.06, 0.2 + i * 0.3); }); break;
      case 'deep': tone(73, 3.2, 'sine', 0.22, 0, 55); tone(110, 2.8, 'sine', 0.1, 0.3, 98); swell(3.5, 0.12, 150, 600); tone(587, 0.9, 'sine', 0.1, 0.25); tone(494, 1.3, 'sine', 0.1, 0.75); break;
      case 'wave': tone(262, 0.2, 'triangle', 0.18); tone(392, 0.3, 'triangle', 0.18, 0.15); break;
      case 'clear': tone(523, 0.15, 'triangle', 0.18); tone(659, 0.15, 'triangle', 0.18, 0.12); tone(784, 0.3, 'triangle', 0.2, 0.24); break;
      case 'boss': tone(70, 1.2, 'sawtooth', 0.22, 0, 40); noise(0.8, 0.12, 150); tone(587, 0.5, 'triangle', 0.1, 0.1, 554); tone(466, 0.8, 'triangle', 0.1, 0.42, 440); break;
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
      // the map scene after a first win
      case 'mx-light': noise(0.35, 0.07, 1800, 0, 5200); [523, 659, 784].forEach(function (f, i) { tone(f, 0.7, 'triangle', 0.14, i * 0.04); }); tone(1568, 0.6, 'sine', 0.05, 0.1); break;
      case 'mx-star': tone([1047, 1175, 1319][arg | 0], 0.2, 'sine', 0.11); tone([2093, 2349, 2637][arg | 0], 0.14, 'sine', 0.035, 0.02); break;
      case 'mx-sail': noise(1.1, 0.06, 500, 0, 1100); swell(1.1, 0.14, 700, 2000); break;
      case 'mx-home': tone(392, 0.5, 'triangle', 0.13); tone(587, 0.7, 'sine', 0.11, 0.12); tone(1175, 0.5, 'sine', 0.04, 0.12); break;
      case 'mx-road': [659, 698, 784, 880, 988, 1047, 1175].forEach(function (f, i) { tone(f, 0.16, 'sine', 0.06, i * 0.19); }); break;
      case 'mx-wake': tone(784, 0.18, 'triangle', 0.15); tone(1175, 0.6, 'triangle', 0.14, 0.09); tone(2349, 0.5, 'sine', 0.035, 0.14); noise(0.2, 0.07, 3000, 0, 6000); break;
      case 'mx-card': tone(523, 0.12, 'sine', 0.08, 0, 784); break;
      case 'mx-sigh': tone(330, 0.55, 'sine', 0.1, 0, 440); tone(440, 0.8, 'sine', 0.08, 0.4, 262); noise(0.9, 0.04, 600, 0.3, 300); break;
      case 'mx-lamp': tone(131, 1.4, 'sine', 0.14, 0, 196); tone(392, 1.2, 'triangle', 0.08, 0.2, 523); noise(1.2, 0.05, 900, 0.2, 3600); break;
      case 'mx-slide': noise(0.9, 0.09, 400, 0, 1200); swell(0.9, 0.14, 700, 2200); break;
      case 'mx-clear': noise(1.6, 0.09, 700, 0, 5000); [262, 330, 392, 523, 659, 784].forEach(function (f, i) { tone(f, 0.9, 'triangle', 0.08, i * 0.2); }); break;
      case 'mx-coast': [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.45, 'triangle', 0.17, i * 0.1); }); tone(1568, 1.0, 'sine', 0.07, 0.42); break;
      case 'mx-turn': tone(196, 2.0, 'sine', 0.1, 0, 294); noise(2.0, 0.05, 1000, 0, 4000); break;
      case 'reveal':
        [392, 523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.4, 'triangle', 0.18, i * 0.11); tone(f * 2, 0.5, 'sine', 0.05, i * 0.11 + 0.03); });
        tone(1568, 0.9, 'sine', 0.07, 0.6); tone(2093, 0.9, 'sine', 0.04, 0.7); noise(0.6, 0.05, 5000, 0.5, 9000);
        break;
    }
  };
  root.LCA = A;
})(typeof window !== 'undefined' ? window : globalThis);
