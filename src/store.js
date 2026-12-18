/* Persistence with graceful fallback when localStorage is unavailable. */
(function (root) {
  'use strict';
  var KEY = 'lantern-coast-v1';
  var data = {
    pearls: 0, upgrades: {}, stars: 0, tutorialDone: false, muted: false, seen: {}, dailyBest: {}, dailyOverall: 0, runs: 0, normalWins: 0, stormStars: 0, stormWins: 0,
    // Night campaign: won[n] = best stars (1-3) for a night that was beaten; log = Keeper's Log discoveries
    campaign: { won: {}, log: { enemies: {}, towers: {} }, v: 1 }
  };
  function load() {
    var had = false;
    try {
      var raw = root.localStorage && root.localStorage.getItem(KEY);
      if (raw) { var o = JSON.parse(raw); for (var k in o) data[k] = o[k]; had = !!o.campaign; }
    } catch (e) { /* storage unavailable */ }
    var c = data.campaign;
    if (!c || typeof c !== 'object') c = data.campaign = { won: {}, log: { enemies: {}, towers: {} }, v: 1 };
    if (!c.won) c.won = {};
    if (!c.log) c.log = { enemies: {}, towers: {} };
    if (!c.log.enemies) c.log.enemies = {};
    if (!c.log.towers) c.log.towers = {};
    // An old save that already won a normal run (the old 15-wave game) counts as having beaten the whole campaign:
    // every night is open, the Long Night keeps its stars, and the fog types it met are in the Keeper's Log.
    if (!had && ((data.normalWins || 0) > 0 || (data.stars || 0) > 0)) {
      for (var n = 1; n <= 12; n++) c.won[n] = 1;
      c.won[12] = Math.max(1, data.stars || 1);
      ['wisp', 'puff', 'crawler', 'snuffer', 'fogwhale'].forEach(function (t) { c.log.enemies[t] = true; });
      c.migrated = true;
    }
  }
  function save() {
    try { if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }
  load();
  root.LCS = { data: data, save: save };
})(typeof window !== 'undefined' ? window : globalThis);
