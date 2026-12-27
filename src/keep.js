/* A story night, Storm Tide or Endless that survives a reload (phones reload background tabs by themselves).
   Kept in its own optional key (store.js), so saves and save codes are unchanged. Uncharted Coast has its own (uncharted.js).
   What is kept: the game as it last stood with the board clear: every change in a build phase, or the moment the wave was
   started. So a reload mid-wave goes back to that wave's start (after calling waves early: to the first of them). */
(function (root) {
  'use strict';
  // not kept: what is on the move (the board is clear whenever we keep), what newGame makes from the night, and screen state
  var SKIP = { towers: 1, grid: 1, enemies: 1, projs: 1, queue: 1, ev: 1, waves: 1, snaps: 1, nightDef: 1, lit: 1, spawnQ: 1, banks: 1, spot: 1, un: 1,
    noEvents: 1, paid: 1, passShown: 1, beatWanted: 1, beatShown: 1, countdownHold: 1, turnHold: 1, shake: 1, rtScale: 1, idle: 1 };
  var last = null;

  function pack(G, atStart) {
    var g = {}, snaps = {}, k;
    for (k in G) if (!SKIP[k] && k.charAt(0) !== '_' && typeof G[k] !== 'function') g[k] = G[k];
    for (k in G.snaps) if (+k >= G.wave - 1) snaps[k] = G.snaps[k]; // all Second Tide can ask for
    // how long Burst and the bell may still recharge before the next wave is started: waiting after a reload buys nothing
    var idle = atStart ? 0 : G.countdownOn && !G.turnHold ? Math.max(0, G.countdown) : G.idle;
    if (idle !== undefined) g.idle = idle;
    return { v: 1, mode: G._keep.mode, night: G._keep.night, g: g, towers: G.towers, snaps: snaps };
  }
  function num(x) { return typeof x === 'number' && isFinite(x); }
  // a fresh game from the same night, to hold the kept one against: anything that no longer fits throws
  function fits(LC, k) {
    function need(ok) { if (!ok) throw new Error('kept night does not fit'); }
    need(k && k.v === 1 && (k.mode === 'night' || k.mode === 'storm' || k.mode === 'endless'));
    need(k.mode === 'endless' ? k.night === 0 : k.night >= 1 && k.night < LC.NIGHTS.length && k.night === Math.floor(k.night));
    var g = k.g, F = LC.newGame({ seed: 1, night: k.night, storm: k.mode === 'storm', endless: k.mode === 'endless', meta: {}, noEvents: true }), key, sub;
    function like(a, b, key) { // same kind of value as a new game has, and no broken numbers
      if (b === null || b === undefined) return;
      need(a !== null && typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && (typeof b !== 'number' || num(a)));
    }
    for (key in F) if (!SKIP[key]) like(g[key], F[key], key);
    ['ab', 'fl', 'st', 'beam'].forEach(function (s) { for (sub in F[s]) like(g[s][sub], F[s][sub], sub); });
    need(g.map === F.map && g.total === F.total && g.night === F.night && (g.phase === 'prep' || g.phase === 'victory' || g.phase === 'defeat'));
    need(g.wave >= 0 && g.wave === Math.floor(g.wave) && g.wave <= g.total && g.lives >= 0 && g.shells >= 0);
    g.towerSet.forEach(function (t) { need(LC.TOWER_DEFS[t]); });
    function tower(t, seen) {
      need(t && LC.TOWER_DEFS[t.type] && num(t.c) && num(t.r) && t.c === Math.floor(t.c) && t.r === Math.floor(t.r) && t.c >= 0 && t.c < LC.COLS && t.r >= 0 && t.r < LC.ROWS);
      need(t.level === 0 || t.level === 1 || t.level === 2); need(num(t.spent) && !seen[t.c + ',' + t.r]); seen[t.c + ',' + t.r] = 1;
    }
    var seen = {}; k.towers.forEach(function (t) { tower(t, seen); need(num(t.x) && num(t.y) && num(t.cd) && num(t.id)); });
    for (key in k.snaps) { var s = k.snaps[key], at = {}; need(s && num(s.shells) && num(s.lives) && num(s.wavesCleared)); s.towers.forEach(function (t) { tower(t, at); }); }
    if (g.offer) g.offer.cards.forEach(function (c) { need(LC.FLOTSAM[c.id]); });
    (g.held || []).forEach(function (h) { need(LC.FLOTSAM[h.id]); });
    return true;
  }
  // lay the kept game over a new one of the same night
  function apply(G, k) {
    var g = JSON.parse(JSON.stringify(k.g)), key;
    for (key in g) G[key] = g[key];
    G.towers = JSON.parse(JSON.stringify(k.towers));
    G.towers.forEach(function (t) { G.grid[t.r][t.c] = t; });
    G.snaps = []; for (key in k.snaps) G.snaps[+key] = k.snaps[key];
    G.countdownOn = false; G.countdown = 0; G.beam.want = G.beam.on = false;
  }

  function write(G, atStart) {
    if (root.App.G === G && !G.paid) root.LCS.nightWrite(JSON.stringify(pack(G, atStart)));
  }
  // nothing done yet is nothing to come back to
  function worth(G) { return !!(G && G._keep && !G.paid && (G.wave || G.st.built || G._keep.picked)); }
  function mark(G) {
    return [G.phase, G.wave, G.shells, G.lives, G.haul, G.offers, G.offer ? 1 : 0, G.freeTower, G.whet, G.st.casts, G.st.bells, G.ab.charges, G.ab.keeper, JSON.stringify(G.meta),
      G.towers.map(function (t) { return t.type + t.c + ',' + t.r + ',' + t.level; }).join()].join('|');
  }
  var Keep = {
    pack: pack, fits: fits, apply: apply,
    // a run the player started: follow it (picked: they chose tonight's towers, which is already worth keeping)
    start: function (G, mode, night, picked) {
      G._keep = { mode: mode, night: night, picked: picked };
      G.onStart = function () { write(G, true); };
      last = null;
    },
    // every frame: between waves, put away whatever has changed
    tick: function (G) {
      if (G.phase === 'wave' || !worth(G)) return;
      var m = mark(G);
      if (m !== last) { last = m; write(G); }
    },
    drop: function () { last = null; root.LCS.nightDrop(); },
    // the kept night, if there is one that still fits this game; anything else is cleared away quietly
    read: function () {
      try {
        var raw = root.LCS.nightRead(); if (!raw) return null;
        var k = JSON.parse(raw); fits(root.LC, k);
        return k;
      } catch (e) { Keep.drop(); return null; }
    }
  };
  function leaving() { var G = root.App && root.App.G; if (G && G.phase !== 'wave' && worth(G)) write(G); }
  if (root.addEventListener) {
    root.addEventListener('pagehide', leaving);
    root.document.addEventListener('visibilitychange', function () { if (root.document.hidden) leaving(); });
  }
  root.LCKeep = Keep;
})(typeof window !== 'undefined' ? window : globalThis);
