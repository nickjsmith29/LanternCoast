/* Persistence with graceful fallback when localStorage is unavailable. */
(function (root) {
  'use strict';
  var KEY = 'lantern-coast-v1';
  var data = {
    pearls: 0, upgrades: {}, stars: 0, tutorialDone: false, muted: false, seen: {}, dailyBest: {}, dailyOverall: 0, runs: 0, normalWins: 0, stormStars: 0, stormWins: 0,
    // Night campaign: won[n] = best stars (1-3) for a night that was beaten; log = Keeper's Log discoveries
    campaign: { won: {}, log: { enemies: {}, towers: {} }, v: 1 },
    // save format 2 (Phase 0): anonymous install id for analytics, analytics opt-out, one-time tips seen
    v: 2, installId: '', analyticsOff: false
  };
  var SAVE_V = 2;
  // Storm Tide is remembered night by night. Before that, every Storm win was the Long Night's; a single best-stars
  // figure can only be given to a night when one night has been won, and is otherwise left unknown.
  function stormByNight() {
    if (data.stormWins > 0 && !data.stormWon) data.stormWon = { 12: 1 };
    var won = Object.keys(data.stormWon || {});
    if (data.stormStars > 0 && !data.stormBest) { data.stormBest = {}; if (won.length === 1) data.stormBest[won[0]] = data.stormStars; }
  }
  function load() {
    var had = false;
    try {
      var raw = root.localStorage && root.localStorage.getItem(KEY);
      if (raw) { var o = JSON.parse(raw); for (var k in o) data[k] = o[k]; had = !!o.campaign; }
    } catch (e) { /* storage unavailable */ }
    stormByNight();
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
  function newId() {
    var a = '';
    try { var u = new Uint8Array(12); root.crypto.getRandomValues(u); for (var i = 0; i < u.length; i++) a += (u[i] < 16 ? '0' : '') + u[i].toString(16); } catch (e) { /* fall through */ }
    while (a.length < 24) a += Math.floor(Math.random() * 16).toString(16);
    return a;
  }
  function save() {
    try { if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }
  // a story night in progress (keep.js): its own optional key, never part of the save or the save code
  var NIGHT = 'lantern-coast-night-v1', noNight = false;
  function nightRead() { try { return root.localStorage.getItem(NIGHT); } catch (e) { return null; } }
  function nightWrite(s) { try { if (!noNight) root.localStorage.setItem(NIGHT, s); } catch (e) { /* ignore */ } }
  function nightDrop() { try { root.localStorage.removeItem(NIGHT); } catch (e) { /* ignore */ } }
  load();
  // Save format migration. Old saves are never reset: a v1 save just gains the new fields.
  if (!data.installId) data.installId = newId();
  data.v = SAVE_V;

  // ---- save code: export / import the whole save as one short text (works across browsers) ----
  var PREFIX = 'LC1.';
  function b64enc(str) {
    var bytes = unescape(encodeURIComponent(str)), out = root.btoa(bytes);
    return out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64dec(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    return decodeURIComponent(escape(root.atob(s)));
  }
  function sum(str) { // FNV-1a, 32 bit, to catch typos and cut-off pastes
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 0x01000193) >>> 0; }
    return ('00000000' + h.toString(16)).slice(-8);
  }
  function exportCode() {
    var o = {}; for (var k in data) if (k !== 'installId') o[k] = data[k];
    var body = b64enc(JSON.stringify(o));
    return PREFIX + body + '.' + sum(body);
  }
  // returns { ok: true } after replacing the save, or { ok: false, error }
  function importCode(code) {
    try {
      code = String(code || '').replace(/\s+/g, '');
      if (code.indexOf(PREFIX) !== 0) return { ok: false, error: 'That isn\'t a Lantern Coast save code.' };
      var rest = code.slice(PREFIX.length), dot = rest.lastIndexOf('.');
      if (dot < 1) return { ok: false, error: 'Part of the code is missing. Try copying the whole thing.' };
      var body = rest.slice(0, dot);
      if (sum(body) !== rest.slice(dot + 1)) return { ok: false, error: 'Something in the code isn\'t right. Try copying it again.' };
      var o = JSON.parse(b64dec(body));
      if (!o || typeof o !== 'object' || !o.campaign || typeof o.campaign !== 'object' || typeof o.pearls !== 'number') return { ok: false, error: 'That code doesn\'t have a save in it.' };
      var keep = data.installId, k;
      for (k in data) delete data[k];
      for (k in o) data[k] = o[k];
      data.installId = keep || newId();
      data.v = SAVE_V;
      var c = data.campaign;
      if (!c.won) c.won = {}; if (!c.log) c.log = { enemies: {}, towers: {} };
      if (!c.log.enemies) c.log.enemies = {}; if (!c.log.towers) c.log.towers = {};
      save();
      nightDrop(); noNight = true; // the night in progress belongs to the old save; the page reloads now
      return { ok: true };
    } catch (e) { return { ok: false, error: 'We couldn\'t read that code. Try copying it again.' }; }
  }
  // Ask the browser not to evict our storage (Chrome/Firefox grant it from engagement; Safari ignores it unless installed).
  function requestPersist() {
    try {
      if (root.navigator && root.navigator.storage && root.navigator.storage.persist) {
        return root.navigator.storage.persisted().then(function (p) { return p ? true : root.navigator.storage.persist(); }).catch(function () { return false; });
      }
    } catch (e) { /* ignore */ }
    return Promise.resolve(false);
  }
  root.LCS = { data: data, save: save, exportCode: exportCode, importCode: importCode, requestPersist: requestPersist, nightRead: nightRead, nightWrite: nightWrite, nightDrop: nightDrop };
})(typeof window !== 'undefined' ? window : globalThis);
