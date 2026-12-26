/* Lantern Coast - editions and the full-game unlock.
   Build-time setting LC_EDITION decides what a build is:
     full  (default) every night is open. The web version, the iPhone app and the paid download use this.
     demo            Nights 1 to FREE_NIGHTS are free; the rest ask for an unlock code (or the paid download).
   An unlock code looks like LANT-XXXX-XXXX-XXXX: eight random letters and digits plus a four character check made
   from the build's secret salt. The check runs on the device, so this is a speed bump for casual sharing, not copy
   protection: the whole game ships in the page. Make codes with tools/make-codes.mjs (same salt). */
(function (root) {
  'use strict';
  var cfg = root.LC_CONFIG || {};
  var ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base 32: no I, L, O or U to misread
  var FREE_NIGHTS = typeof cfg.freeNights === 'number' ? cfg.freeNights : 4;
  var demo = cfg.edition === 'demo';

  // 32 bit hash with a salt, run twice with different seeds for 64 bits (plenty for a typo check)
  function mix(str, seed) {
    var h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed, i, ch;
    for (i = 0; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return [h1 >>> 0, h2 >>> 0];
  }
  function checkOf(body, salt) {
    var h = mix(salt + ':' + body, 7), out = '', i, v = h[0];
    for (i = 0; i < 4; i++) { out += ALPHA.charAt(v & 31); v = i === 1 ? h[1] : v >>> 5; }
    return out;
  }
  // 'lant-1234 abcd...' -> '1234ABCD...' (the LANT prefix is dropped) (the letters people mix up are read as the ones Crockford means)
  function clean(code) {
    var c = String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (c.indexOf('LANT') === 0) c = c.slice(4);
    return c.replace(/O/g, '0').replace(/[IL]/g, '1');
  }
  function format(body12) { return 'LANT-' + body12.slice(0, 4) + '-' + body12.slice(4, 8) + '-' + body12.slice(8, 12); }
  function make(salt, rnd) {
    var body = '', i; rnd = rnd || Math.random;
    for (i = 0; i < 8; i++) body += ALPHA.charAt(Math.floor(rnd() * 32));
    return format(body + checkOf(body, salt));
  }
  // returns { ok: true } or { ok: false, why: 'empty' | 'short' | 'wrong' }
  function check(code, salt) {
    var c = clean(code);
    if (!c) return { ok: false, why: 'empty' };
    if (c.length < 12) return { ok: false, why: 'short' };
    if (c.length > 12) return { ok: false, why: 'wrong' };
    return checkOf(c.slice(0, 8), salt) === c.slice(8) ? { ok: true } : { ok: false, why: 'wrong' };
  }

  var E = root.LCE = {
    demo: demo, freeNights: FREE_NIGHTS, price: cfg.price || '$4.99', buyUrl: cfg.buyUrl || '',
    make: make, check: check, clean: clean,
    // true when this device may play every night
    owned: function () {
      if (!demo) return true;
      var d = root.LCS && root.LCS.data; return !!(d && d.fullGame && check(d.fullGame, cfg.salt || '').ok); // a save moved to another device brings its code along
    },
    // a night that the free version doesn't include
    gated: function (n) { return demo && !E.owned() && !(n <= FREE_NIGHTS); },
    // true when the free version should still open Uncharted Coast (it replaces the old daily game, so it is free by default)
    unchartedFree: function () { return cfg.unchartedFree !== false; },
    // try a code the player typed; on success the save remembers it
    redeem: function (code) {
      var r = check(code, cfg.salt || '');
      if (r.ok && root.LCS) { root.LCS.data.fullGame = clean(code); root.LCS.save(); }
      return r;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
