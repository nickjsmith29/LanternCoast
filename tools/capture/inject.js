/* Injected by Playwright before the game's scripts. A virtual clock and seeded randomness, so that time only moves when
   the recorder says so. (Clock adapted from the studio tool's lib.mjs.) */
(function () {
  'use strict';
  var cfg = window.__lccapBoot || {};
  var EPOCH = (cfg.seed || 1) * 1000; // the game seeds a new night from Date.now()/1000
  var RealDate = Date, now = 0, nextId = 1, timers = new Map(), frames = new Map(), anims = new WeakMap();

  var rs = 1;
  function reseed(s) { rs = (s >>> 0) || 1; }
  reseed(cfg.seed);
  Math.random = function () {
    rs = (rs + 0x6D2B79F5) | 0;
    var t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  if (window.crypto) window.crypto.getRandomValues = function (a) { for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 4294967296); return a; };

  performance.now = function () { return now; };
  var VDate = new Proxy(RealDate, {
    construct: function (T, args, NT) { return Reflect.construct(T, args.length ? args : [EPOCH + Math.floor(now)], NT); },
    apply: function () { return new RealDate(EPOCH + Math.floor(now)).toString(); },
    get: function (T, p) { return p === 'now' ? function () { return EPOCH + Math.floor(now); } : Reflect.get(T, p); }
  });
  RealDate.prototype.constructor = VDate;
  window.Date = VDate;
  Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: function () { return now; } });

  function add(fn, delay, args, repeat) {
    var id = nextId++, ms = Math.max(repeat ? 4 : 1, Number(delay) || 0);
    timers.set(id, { id: id, due: now + ms, ms: ms, repeat: repeat, fn: fn, args: args });
    return id;
  }
  window.setTimeout = function (fn, d) { return add(fn, d, [].slice.call(arguments, 2), false); };
  window.setInterval = function (fn, d) { return add(fn, d, [].slice.call(arguments, 2), true); };
  window.clearTimeout = window.clearInterval = function (id) { timers.delete(id); };
  window.requestAnimationFrame = function (fn) { var id = nextId++; frames.set(id, fn); return id; };
  window.cancelAnimationFrame = function (id) { frames.delete(id); };
  window.requestIdleCallback = function (fn) { return add(function () { fn({ didTimeout: false, timeRemaining: function () { return 10; } }); }, 1, [], false); };
  window.cancelIdleCallback = window.clearTimeout;
  function call(fn, args) { try { fn.apply(null, args); } catch (e) { reportError(e); } }

  // CSS animations and transitions follow the same clock
  function sync(dt) {
    document.getAnimations().forEach(function (a) {
      var s = anims.get(a);
      if (!s) { anims.set(a, (s = { t: 0 })); a.pause(); } else s.t += dt * a.playbackRate;
      if (a.playState === 'finished') return;
      var end = a.effect && a.effect.getComputedTiming().endTime;
      if (Number.isFinite(end) && s.t >= end) a.finish(); else a.currentTime = s.t;
    });
  }

  async function advance(dt) {
    var target = now + dt;
    for (var guard = 0; guard < 100000; guard++) {
      var next = null;
      timers.forEach(function (t) { if (t.due <= target && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t; });
      if (!next) break;
      now = Math.max(now, next.due);
      if (next.repeat) next.due += next.ms; else timers.delete(next.id);
      call(next.fn, next.args);
      await null;
    }
    now = target;
    var batch = frames; frames = new Map();
    batch.forEach(function (fn) { call(fn, [now]); });
    await null;
    sync(dt);
  }

  // the player's save: earlier nights won, so the night can be opened and no first-time teaching appears
  if (cfg.save) try { localStorage.clear(); localStorage.setItem('lantern-coast-v1', JSON.stringify(cfg.save)); } catch (e) { /* ignore */ }

  // canvas words (floating shell counts, pop counts) are interface text; a lost life's "-1" can be kept
  ['fillText', 'strokeText'].forEach(function (name) {
    var real = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function (text) {
      var h = window.__lccapHide;
      if (h && h.ui && !(h.keepLeak && /^-\d+$/.test(String(text)))) return;
      return real.apply(this, arguments);
    };
  });

  window.__lccap = { advance: advance, reseed: reseed, now: function () { return now; }, sync: function () { sync(0); } };
})();
