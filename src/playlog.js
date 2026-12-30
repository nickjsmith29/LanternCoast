/* Lantern Coast - play log for private playtests (only in builds made with LC_PLAYLOG=1). It listens in on LCAn.track.
   - Stays on the device: console lines that start with [LC-PLAY] (playtest recordings capture the console) and the last
     50 loads in localStorage 'studio.log'. No network request, nothing personal (a random id per load, nothing more).
   - Times are in seconds. 'vis' is time with the page visible; 'rot' is the part of it spent on the turn-your-phone screen
     and 'board' the rest. Of the board time, 'idle' is all of it before the first touch or more than 30 s after the last
     one, and 'active' is what is left. The 60 s and 180 s marks are active time.
   - 'tide', 'tower_built' and 'tower_moved' lines carry 'into' (visible seconds since that night began or was resumed);
     the tower lines also 'sinceTide' (seconds since the tide last turned, null before it has). The sim is listened to for these.
   - 'checkpoint' lines repeat the totals every 15 s of visible time. They are not visits: count loads or studio.log entries.
   - Some things have no event of their own, so the board is looked at once a second: a defeat still waiting on the rewind
     card, a rewind, a night resumed after a reload, a first tower.
   - 'started' counts nights begun, which on a first launch is before any touch; 'played' says the player did something.
   - Read it with LCPlayLog.summary() and LCPlayLog.text(). It never throws into the game. */
(function (root) {
  'use strict';
  var An = root.LCAn, doc = root.document;
  if (!An || !doc) return;
  var KEY = 'studio.log', KEEP = 50, MAX_LINES = 500, IDLE = 30000, CHECK = 15000;
  var lines = [], sess = '', at = Date.now(), seen = 0, from = null, mark = 60, lastHide = -1e9;
  var input = null, started = 0, won = 0, lost = 0, retries = 0, far = { night: 0, wave: 0 }, hid = '';
  var played = false, resumed = false, defeats = 0;
  var rotEl = doc.getElementById('rotate'), upright = false, turned = 0, rotSaid = false;
  var known = null, built = 0, beaten = null; // the game last looked at, its towers built by then, and the one that stands defeated
  var idle = 0, touchedAt = null, checked = 0; // board time nobody was there for, the last touch, the last checkpoint
  var runOf = null, runAt = 0, tideAt = null; // the run being timed, and (in visible time) when it began and its tide last turned
  // by night, and carried from load to load: lost, left, and defeated with the rewind card still unanswered
  var losses = {}, quits = {}, down = {};

  try { var u = new Uint8Array(6); root.crypto.getRandomValues(u); for (var i = 0; i < u.length; i++) sess += (u[i] < 16 ? '0' : '') + u[i].toString(16); } catch (e) { sess = Math.random().toString(16).slice(2, 14); }
  function now() { return root.performance.now(); } // milliseconds since the page was opened
  function secs(ms) { return Math.round(ms / 100) / 10; }
  function settle() { // puts the time since the last call into the totals
    if (from === null) return;
    var t = now(), d = t - from;
    seen += d;
    if (upright) turned += d;
    else idle += d - (touchedAt === null ? 0 : Math.max(0, Math.min(d, touchedAt + IDLE - from))); // awake only for a while after a touch
    from = t;
  }
  function visible() { settle(); return seen; }
  function stop() { settle(); from = null; }
  function go() { if (from === null && !doc.hidden) from = now(); }
  function rotShown() { return !!rotEl && rotEl.classList.contains('show'); }
  function turn() {
    try {
      settle(); upright = rotShown();
      if (upright && !rotSaid) { rotSaid = true; line('rotate_shown', {}); save(); }
    } catch (e) { /* see below */ }
  }

  function summary() {
    var v = visible(), b = v - turned, a = b - idle;
    return { s: sess, v: (root.LC_CONFIG || {}).version || '', at: at, input: input, vis: secs(v), rot: secs(turned), board: secs(b), idle: secs(idle), active: secs(a), p60: a >= 60000, p180: a >= 180000,
      played: played, resumed: resumed, started: started, won: won, lost: lost, defeats: defeats, retries: retries, far: { night: far.night, wave: far.wave }, hid: hid };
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
      me.marks = { lost: losses, quit: quits, down: down };
      for (j = 0; j < all.length; j++) if (all[j] && all[j].s === sess) break;
      all[j] = me;
      root.localStorage.setItem(KEY, JSON.stringify(all.slice(-KEEP)));
    } catch (e) { /* no storage (private window, blocked, full): the console lines are still there */ }
  }

  // pick up what earlier loads knew; entries from before there were marks are passed over
  function recall() {
    try {
      var all = JSON.parse(root.localStorage.getItem(KEY)), i = all.length, m = null, k;
      while (i-- && !m) m = all[i] && all[i].marks;
      for (k in m.lost) losses[k] = true;
      for (k in m.quit) quits[k] = true;
      for (k in m.down) down[k] = true;
    } catch (e) { /* none, unreadable or blocked */ }
  }

  function modeOf(G) { return G.un ? 'uncharted' : G.endless ? 'endless' : G.storm ? 'storm' : 'night'; }
  function keyOf(mode, night) { return mode === 'night' ? 'night ' + night : mode; }
  function towersBuilt(G) { return (G.st && G.st.built) || 0; }
  function reach(mode, night, wave) {
    if (mode !== 'night' || !(night > 0)) return;
    if (night > far.night) far = { night: night, wave: 0 };
    if (night === far.night) far.wave = Math.max(far.wave, wave || 0);
  }
  function boardLine(name, G) { line(name, { mode: modeOf(G), night: G.night || 0, wave: G.wave || 0 }); }
  function timing(G) { if (runOf !== G) { runOf = G; runAt = visible(); tideAt = null; } }
  function since(then) { return then === null ? null : secs(visible() - then); }
  function simLine(name, G, data) {
    data.mode = modeOf(G); data.night = G.night || 0; data.wave = G.wave || 0; data.into = since(runAt);
    line(name, data); save();
  }
  // the sim says nothing to LCAn about the tide or the towers: its calls are listened to
  function listen(name, then) {
    var LC = root.LC, was = LC && LC[name];
    if (!was) return;
    LC[name] = function (G) {
      var tide = G.tide, r = was.apply(this, arguments);
      try { if (An.enabled() && G === (root.App && root.App.G)) then(G, tide, r, arguments); } catch (e) { /* the log must never break the game */ }
      return r;
    };
  }
  listen('step', function (G, tide) {
    if (G.tide === tide) return;
    timing(G); tideAt = visible();
    simLine('tide', G, { from: tide, to: G.tide });
  });
  listen('place', function (G, tide, t) {
    if (!t) return;
    timing(G);
    simLine('tower_built', G, { type: t.type, c: t.c, r: t.r, sinceTide: since(tideAt) });
  });
  listen('haul', function (G, tide, moved, args) {
    if (!moved) return;
    var t = args[1];
    timing(G);
    simLine('tower_moved', G, { type: t.type, c: t.c, r: t.r, sinceTide: since(tideAt) });
  });
  function look() {
    var G = root.App && root.App.G;
    if (!G) return;
    if (beaten && beaten.phase !== 'defeat') { // the tide was turned back
      delete down[keyOf(modeOf(beaten), beaten.night)];
      // the wave now waiting to be fought, not the one before it that the board counts as done
      line('rewind', { mode: modeOf(beaten), night: beaten.night || 0, wave: (beaten.wave || 0) + 1 }); beaten = null; save();
    }
    if (G !== known) {
      known = G; built = towersBuilt(G); timing(G);
      if (G._keep) { // a run under way that was never announced: it was kept through a reload
        resumed = true; reach(modeOf(G), G.night, G.wave);
        boardLine('night_resumed', G); save();
      }
    }
    if (input !== null && !played && towersBuilt(G) > built) { played = true; save(); }
    if (G.phase === 'defeat' && beaten !== G) {
      beaten = G;
      var key = keyOf(modeOf(G), G.night);
      if (!down[key]) { // already there: the same defeat, seen again after a reload
        down[key] = true; defeats++; reach(modeOf(G), G.night, G.wave);
        boardLine('defeat', G); save();
      }
    }
  }

  function note(name, p) {
    var G = root.App && root.App.G;
    if (name === 'night_start' && G) { known = G; built = towersBuilt(G); runOf = null; timing(G); }
    look();
    var mode = G && G.endless ? 'endless' : p.mode; // the events at the end of an Endless run call it a night
    var key = keyOf(mode, p.night);
    if (name === 'night_start') { started++; if (losses[key] || quits[key] || down[key]) retries++; delete down[key]; }
    if (name === 'night_end') { delete down[key]; if (p.won) { won++; delete quits[key]; delete losses[key]; } else { lost++; losses[key] = true; } }
    if (name === 'uncharted_start' || name === 'uncharted_end') delete down.uncharted;
    if (name === 'quit_mid_night') quits[key] = true; // switching tabs counts too: a win after it takes it back
    if (name === 'wave_start' && input !== null) played = true;
    reach(mode, p.night, p.wave || p.waves);
    var data = {};
    // left out: the platform (read from the browser's name) and lives_lost (wrong when the next wave is called early)
    for (var k in p) if (k !== 'platform' && k !== 'lives_lost') data[k] = p[k];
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
      if (input !== null || rotShown() || root.innerHeight > root.innerWidth) return; // a tap on the turn-your-phone screen isn't play
      look(); // before the game acts on this tap
      input = secs(now());
      if (known) built = towersBuilt(known);
      INPUTS.forEach(function (n) { root.removeEventListener(n, first, OPTS); });
      line('first_input', {}); save();
    } catch (e) { /* see above */ }
  }
  function touched() { // every touch keeps the clock of a player who is there running; one on the turn-your-phone screen doesn't
    try {
      if (rotShown() || root.innerHeight > root.innerWidth) return;
      settle(); touchedAt = now();
    } catch (e) { /* see above */ }
  }
  function leaving() {
    try {
      stop();
      look();
      var G = root.App && root.App.G;
      hid = G ? G.phase : '';
      save();
      if (now() - lastHide > 1500) { lastHide = now(); sumLine('hide'); }
    } catch (e) { /* see above */ }
  }
  function tick() {
    try {
      look();
      var all = visible(), v = (all - turned - idle) / 1000;
      if (!doc.hidden && all - checked >= CHECK) {
        checked = all;
        var d = summary(); d.checkpoint = true; line('checkpoint', d); save();
      }
      if (v < mark) return;
      while (mark <= v) mark = mark === 60 ? 180 : mark + 60;
      sumLine('mark'); save();
    } catch (e) { /* see above */ }
  }

  recall();
  go();
  INPUTS.forEach(function (n) { root.addEventListener(n, first, OPTS); root.addEventListener(n, touched, OPTS); });
  root.addEventListener('pagehide', leaving);
  root.addEventListener('pageshow', go);
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) leaving(); else go(); });
  root.setInterval(tick, 1000);
  root.LCPlayLog = { summary: summary, text: function () { return lines.join('\n'); } };
  line('load', { s: sess, v: (root.LC_CONFIG || {}).version || '' });
  save();
  if (rotEl && root.MutationObserver) new root.MutationObserver(turn).observe(rotEl, { attributes: true, attributeFilter: ['class'] });
  turn();
})(window);
