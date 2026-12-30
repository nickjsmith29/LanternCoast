/* Lantern Coast - play log for private playtests (only in builds made with LC_PLAYLOG=1). It listens in on LCAn.track.
   - Stays on the device: console lines that start with [LC-PLAY] (playtest recordings capture the console) and the last
     50 loads in localStorage 'studio.log'. No network request, nothing personal (a random id per load, nothing more).
   - Times are in seconds. 'vis' is time with the page visible, idle time included.
   - Read it with LCPlayLog.summary() and LCPlayLog.text(). It never throws into the game. */
(function (root) {
  'use strict';
  var An = root.LCAn, doc = root.document;
  if (!An || !doc) return;
  var KEY = 'studio.log', KEEP = 50, MAX_LINES = 500;
  var lines = [], sess = '', at = Date.now(), seen = 0, from = null, mark = 60, lastHide = -1e9;
  var input = null, started = 0, won = 0, lost = 0, retries = 0, far = { night: 0, wave: 0 }, hid = '';
  var losses = {}, quits = {};

  try { var u = new Uint8Array(6); root.crypto.getRandomValues(u); for (var i = 0; i < u.length; i++) sess += (u[i] < 16 ? '0' : '') + u[i].toString(16); } catch (e) { sess = Math.random().toString(16).slice(2, 14); }
  function now() { return root.performance.now(); } // milliseconds since the page was opened
  function secs(ms) { return Math.round(ms / 100) / 10; }
  function visible() { return seen + (from === null ? 0 : now() - from); }
  function stop() { if (from !== null) { seen += now() - from; from = null; } }
  function go() { if (from === null && !doc.hidden) from = now(); }

  function summary() {
    var v = visible();
    return { s: sess, v: (root.LC_CONFIG || {}).version || '', at: at, input: input, vis: secs(v), p60: v >= 60000, p180: v >= 180000,
      started: started, won: won, lost: lost, retries: retries, far: { night: far.night, wave: far.wave }, hid: hid };
  }
  function line(name, data) {
    var o = { t: secs(now()), e: name };
    for (var k in data) o[k] = data[k];
    var s = '[LC-PLAY] ' + JSON.stringify(o);
    lines.push(s); if (lines.length > MAX_LINES) lines.shift();
    root.console.log(s);
  }
  function sumLine(why) { var d = summary(); d.why = why; line('summary', d); }
  function save() {
    try {
      var all = null, me = summary(), j;
      try { all = JSON.parse(root.localStorage.getItem(KEY)); } catch (e) { /* unreadable: start over */ }
      if (!Array.isArray(all)) all = [];
      for (j = 0; j < all.length; j++) if (all[j] && all[j].s === sess) break;
      all[j] = me;
      root.localStorage.setItem(KEY, JSON.stringify(all.slice(-KEEP)));
    } catch (e) { /* no storage (private window, blocked, full): the console lines are still there */ }
  }

  function note(name, p) {
    var G = root.App && root.App.G;
    var mode = G && G.endless ? 'endless' : p.mode; // the events at the end of an Endless run call it a night
    var key = mode === 'night' ? 'night ' + p.night : mode;
    if (name === 'night_start') { started++; if (losses[key] || quits[key]) retries++; }
    if (name === 'night_end') { if (p.won) { won++; delete quits[key]; } else { lost++; losses[key] = true; } }
    if (name === 'quit_mid_night') quits[key] = true; // switching tabs counts too: a win after it takes it back
    if (mode === 'night' && p.night > 0) {
      if (p.night > far.night) far = { night: p.night, wave: 0 };
      if (p.night === far.night) far.wave = Math.max(far.wave, p.wave || p.waves || 0);
    }
    var data = {};
    for (var k in p) if (k !== 'platform') data[k] = p[k]; // the platform is read from the browser's name: not kept
    if (mode) data.mode = mode;
    line(name, data);
    save();
  }

  var track = An.track;
  An.track = function (name, props) {
    var r = track.apply(this, arguments);
    try { if (An.enabled()) note(name, props || {}); } catch (e) { /* the log must never break the game */ }
    return r;
  };

  var INPUTS = ['pointerdown', 'keydown', 'touchstart'], OPTS = { capture: true, passive: true };
  function first() {
    try {
      if (input !== null) return;
      input = secs(now());
      INPUTS.forEach(function (n) { root.removeEventListener(n, first, OPTS); });
      line('first_input', {}); save();
    } catch (e) { /* see above */ }
  }
  function leaving() {
    try {
      stop();
      var G = root.App && root.App.G;
      hid = G ? G.phase : '';
      save();
      if (now() - lastHide > 1500) { lastHide = now(); sumLine('hide'); }
    } catch (e) { /* see above */ }
  }
  function tick() {
    try {
      var v = visible() / 1000;
      if (v < mark) return;
      while (mark <= v) mark = mark === 60 ? 180 : mark + 60;
      sumLine('mark'); save();
    } catch (e) { /* see above */ }
  }

  go();
  INPUTS.forEach(function (n) { root.addEventListener(n, first, OPTS); });
  root.addEventListener('pagehide', leaving);
  root.addEventListener('pageshow', go);
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) leaving(); else go(); });
  root.setInterval(tick, 1000);
  root.LCPlayLog = { summary: summary, text: function () { return lines.join('\n'); } };
  line('load', { s: sess, v: (root.LC_CONFIG || {}).version || '' });
  save();
})(window);
