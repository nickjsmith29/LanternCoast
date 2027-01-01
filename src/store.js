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
  var SAVE_V = 2, BLANK = JSON.stringify(data);
  function tidy(d) {
    var c = d.campaign;
    if (!c || typeof c !== 'object') c = d.campaign = { won: {}, log: { enemies: {}, towers: {} }, v: 1 };
    if (!c.won) c.won = {};
    if (!c.log) c.log = { enemies: {}, towers: {} };
    if (!c.log.enemies) c.log.enemies = {};
    if (!c.log.towers) c.log.towers = {};
    return c;
  }
  // a save as this build reads it: the fields it lacks are filled in
  function whole(o) { var d = JSON.parse(BLANK); for (var k in o) d[k] = o[k]; tidy(d); return d; }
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
    var c = tidy(data);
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

  // ---- one save, possibly open in several tabs ----
  // Every tab holds the whole save and writes all of it, so before writing (and when told of another tab's write) a tab
  // takes in what is on disk: `base` is the save as this tab last saw it there, so what differs from it is this tab's own.
  var disk = null, base = '', unsaved = false, news = false;
  function read() { try { return root.localStorage.getItem(KEY); } catch (e) { return null; } }
  var COUNTS = { pearls: 1, runs: 1, normalWins: 1, stormWins: 1 }; // both changed: add up; other numbers are bests
  function plain(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  // in place: screens hold on to data and the objects inside it
  function merge(mine, was, theirs) {
    var keys = {}, k;
    for (k in mine) keys[k] = 1;
    for (k in theirs) keys[k] = 1;
    for (k in keys) {
      var m = mine[k], b = was[k], t = theirs[k];
      if (same(t, b)) continue; // the other tab didn't touch it
      if (plain(m) && plain(t) && k !== 'run') merge(m, plain(b) ? b : {}, t); // an Uncharted run is one piece, never mixed
      else if (same(m, b)) { if (t === undefined) delete mine[k]; else mine[k] = t; }
      else if (typeof m === 'number' && typeof t === 'number') mine[k] = COUNTS[k] ? Math.max(0, t + m - (b || 0)) : Math.max(m, t);
    }
  }
  function sync() {
    var raw = read(), theirs;
    if (raw === null || raw === disk) return false; // nothing there (never saved, cleared or blocked): what we hold stands
    try { theirs = whole(JSON.parse(raw)); } catch (e) { return false; }
    var before = JSON.stringify(data), next = JSON.stringify(theirs);
    merge(data, JSON.parse(base), theirs);
    disk = raw; base = next;
    if (JSON.stringify(data) === before) return false;
    news = true;
    return true;
  }
  // take in the other tab's save and bring what is on screen up to date (never a run: only the map and the Village)
  function pull() {
    sync();
    if (!news || root.document && root.document.hidden) return false; // a hidden tab redraws when it is looked at
    news = false;
    var A = root.LCA, UI = root.LCUI;
    if (A) {
      A.setMuted(!!data.muted);
      if (A.musicOn === !!data.musicOff) A.setMusic(!data.musicOff);
      if (data.haptics !== undefined) A.hapticsOn = !!data.haptics;
    }
    if (UI && UI.refreshMap) UI.refreshMap();
    if (UI && UI.refreshVillage) UI.refreshVillage();
    if (UI && UI.refreshSettings) UI.refreshSettings();
    return true;
  }
  function write() {
    try {
      var s = JSON.stringify(data);
      root.localStorage.setItem(KEY, s);
      disk = base = s; unsaved = false;
    } catch (e) { unsaved = true; } // blocked or full: the game plays on, and says so (ui.js)
    return !unsaved;
  }
  function save() { sync(); write(); }
  if (root.addEventListener) {
    root.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) pull(); });
    root.addEventListener('pageshow', function (e) { if (e.persisted) pull(); });
    root.document.addEventListener('visibilitychange', function () { if (!root.document.hidden) pull(); });
  }
  // a story night in progress (keep.js): its own optional key, never part of the save or the save code
  var NIGHT = 'lantern-coast-night-v1', noNight = false;
  function nightRead() { try { return root.localStorage.getItem(NIGHT); } catch (e) { return null; } }
  function nightWrite(s) { try { if (!noNight) root.localStorage.setItem(NIGHT, s); } catch (e) { /* ignore */ } }
  function nightDrop() { try { root.localStorage.removeItem(NIGHT); } catch (e) { /* ignore */ } }
  disk = read();
  load();
  // Save format migration. Old saves are never reset: a v1 save just gains the new fields.
  if (!data.installId) data.installId = newId();
  data.v = SAVE_V;
  base = JSON.stringify(data);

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
  // returns { ok: true, saved } after replacing the save (saved: false when it could only be held in memory), or { ok: false, error }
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
      o = whole(o);
      for (k in data) delete data[k];
      for (k in o) data[k] = o[k];
      data.installId = keep || newId();
      data.v = SAVE_V;
      stormByNight();
      var saved = write(); // replaces what is there: nothing of the old save is taken in
      if (!saved) { disk = read(); base = JSON.stringify(data); }
      nightDrop(); noNight = saved; // the night in progress belongs to the old save; when saved, the page reloads now
      return { ok: true, saved: saved };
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
  root.LCS = { data: data, save: save, sync: sync, pull: pull, unsaved: function () { return unsaved; }, exportCode: exportCode, importCode: importCode, requestPersist: requestPersist, nightRead: nightRead, nightWrite: nightWrite, nightDrop: nightDrop };
})(typeof window !== 'undefined' ? window : globalThis);
