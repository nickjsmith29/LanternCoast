/* Lantern Coast - only in the test page tools/mt-pack.mjs makes, and only with ?midtide=1: from Night 5 the tide turns in the
   middle of a wave (sim.js, midTide). &night=5..28 opens that night at once, on a save kept in memory, so the save on this
   device is never read or written. It loads before store.js for that reason. */
(function (root) {
  'use strict';
  var q = new URLSearchParams(root.location.search);
  if (q.get('midtide') !== '1') return;
  var night = Math.floor(+q.get('night')) || 0;
  if (night < 5 || night > 28) night = 0;
  if (night) {
    var mem = Object.create(null), store = {
      getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; },
      clear: function () { mem = Object.create(null); }, key: function (i) { return Object.keys(mem)[i] || null; }, get length() { return Object.keys(mem).length; }
    };
    try { Object.defineProperty(root, 'localStorage', { configurable: true, get: function () { return store; } }); } catch (e) { /* checked below */ }
    var ok = false;
    try { ok = root.localStorage === store; } catch (e) { /* storage blocked */ }
    if (ok) {
      var won = {}, n;
      for (n = 1; n < night; n++) won[n] = 1;
      // a player who has got this far has seen the tide turn
      store.setItem('lantern-coast-v1', JSON.stringify({ campaign: { won: won, log: { enemies: {}, towers: {} }, v: 1 }, tutorialDone: true, seen: { tideSwept: true, tideSpots: true, tidehint: true } }));
    } else night = 0; // no save in memory, no jump: the player's own save is not a test bed
  }
  root.LCMid = {
    night: night,
    // called on every game the screens start or bring back
    apply: function (G, mode) {
      if ((mode === 'night' || mode === 'storm') && G.night >= 5) { G.midTide = 'all'; G.midAt = 0.75; }
      else { delete G.midTide; delete G.midAt; }
    }
  };
})(window);
