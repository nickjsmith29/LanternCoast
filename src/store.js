/* Persistence with graceful fallback when localStorage is unavailable. */
(function (root) {
  'use strict';
  var KEY = 'lantern-coast-v1';
  var mem = null;
  var data = { pearls: 0, upgrades: {}, stars: 0, tutorialDone: false, muted: false, seen: {}, dailyBest: {}, dailyOverall: 0, runs: 0, normalWins: 0, stormStars: 0, stormWins: 0 };
  function load() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(KEY);
      if (raw) { var o = JSON.parse(raw); for (var k in o) data[k] = o[k]; }
    } catch (e) { /* storage unavailable */ }
  }
  function save() {
    try { if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }
  load();
  root.LCS = { data: data, save: save };
})(typeof window !== 'undefined' ? window : globalThis);
