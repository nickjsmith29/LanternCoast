/* The filming page's own script, put into a copy of a packed game by film-page.mjs. It does nothing without ?capture.
   capture=flood is a STAGED scene: fog already walking the sand road turns onto the water lane as the tide sweeps over it.
   The game never does that (only newly spawned fog takes the new lane). capture=real stages nothing. */
(function () {
  'use strict';
  var F = window.__filmCfg;
  if (!F) return;
  var App, LC, LCR, UI, LCA, DT = 1 / 60;
  var COLS_UPRIGHT = 10; // an upright picture shows columns 0 to 10: the fork and the start of the water lane
  var bare = !F.hud, st = null, mouse = null, setting = false, baseFit, filmFit, baseStep, baseEvent;
  window.__film = { ready: false, state: state };

  var css = document.createElement('style');
  css.textContent = '#rotate{display:none!important}' +
    'html.film-lay #stage{position:fixed!important;margin:0!important;left:calc((100vw - var(--bw))/2)!important;top:calc((100vh - var(--bh))/2)!important}' +
    'html.film-zoom #stage{left:0!important}' +
    'html.film-bare,html.film-bare *{cursor:none!important}' +
    'html.film-bare body *{visibility:hidden!important}' +
    'html.film-bare body #scene,html.film-bare body #scene-gl,html.film-bare body #cv,html.film-bare body #boot,html.film-bare body #boot *{visibility:visible!important}';
  document.head.appendChild(css);

  // floating canvas words (shell counts, pop counts, "-1") are interface
  ['fillText', 'strokeText'].forEach(function (name) {
    var real = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function () { if (!bare) return real.apply(this, arguments); };
  });

  // ---------- layout: the whole board across the screen, painted coast around it ----------
  function layout() {
    var upright = window.innerHeight > window.innerWidth, film = bare || upright; // the game's own rails don't fit upright
    document.documentElement.classList.toggle('film-zoom', upright && !F.wide);
    document.documentElement.classList.toggle('film-bare', bare);
    document.documentElement.classList.toggle('film-lay', film);
    window.__filmBare = bare;
    LCR.fit = film ? filmFit : baseFit;
    var nudge = App && App.nudge;
    if (App) App.nudge = function () { return false; };
    window.dispatchEvent(new Event('resize'));
    if (App) App.nudge = nudge;
  }

  // ---------- the scene ----------
  function reset() {
    window.__filmSeed(F.seed);
    window.__filmLane = null;
    st = { t: 0, steps: 0, turned: {}, flooded: false, laneUntil: null, auto: F.auto, tide: null, calm: 0, spawned: 0, next: 0 };
  }
  function tidyUi() {
    Object.assign(App.ui, { speed: 1, paused: false, selected: null, placing: null, hauling: null, hover: null, hint: null, ask: null, slow: null, aim: null, reduceMotion: false });
    LCR.clearFx(); UI.messagesReset(); UI.hideBubble(); UI.closeOverlay();
  }

  // towers of the staged scene: none stands where a turning fog walks (column 6)
  var TOWERS = [['harpoon', 4, 5], ['harpoon', 4, 3], ['harpoon', 2, 4], ['mortar', 0, 6], ['harpoon', 8, 5], ['mortar', 10, 6], ['net', 10, 4], ['harpoon', 11, 5]]; // the net stays well clear of the fork
  var KINDS = ['wisp', 'crawler', 'wisp', 'puff', 'wisp', 'wisp', 'crawler'];
  var FORK = 15, LANE_X = 6.5; // distance along the sand road to the fork; the column the turned-back fog walk up
  var CROWD = 26, PACE = 1, GAP = 0.64; // how many fog are kept on the road, their one pace (tiles a second), the room between them
  var POP = 19.3, LAST_TURN = 21.3; // before the flood a tower pops fog here; during it, fog this far turn even if the water is not there yet

  function place(G) {
    TOWERS.forEach(function (q, i) {
      G.shells = 1e5;
      var t = LC.place(G, q[0], q[1], q[2]);
      if (!t) throw new Error('filming page: cannot place ' + q.join(' '));
      if (i % 3 === 0) LC.upgrade(G, t);
    });
  }
  function stage() {
    UI.startRun('night', 4, { quiet: true, loadout: ['harpoon', 'net', 'mortar'] });
    tidyUi();
    var G = App.G, i, q = [];
    G.seed = F.seed; G.noOffers = true;
    G.wave = 3; G.phase = 'wave'; G.waveT = 0; G.countdownOn = false; G.tide = 'low'; G.tideAnim = 0;
    G.hpMul = 3.2; G.speedMul = 1; G.lives = 999; // fog that lives through the turn
    for (i = 0; i < CROWD; i++) q.push({ t: 0, type: KINDS[i % KINDS.length] });
    G.queue = q;
    baseStep(G, DT);
    G.enemies.forEach(function (e, j) { e.s = 2 + (POP - 2.2) * j / (CROWD - 1); e._s0 = 99; e.speedMul = PACE / e.d.speed; LC.pointAt(e.R, e.s, e); });
    place(G);
    G.shells = 0; G.projs.length = 0;
    G.queue = [{ t: 1e9, type: 'wisp' }]; // the wave never ends; the crowd is topped up in front of this
    G.ev.length = 0;
  }

  // keep the crowd at its size, all at one pace, each leaving room to the one ahead of it
  function crowd(G) {
    var fog = G.enemies.filter(function (e) { return !e.dead; });
    if (st.t >= st.next && fog.length < CROWD) { G.queue.unshift({ t: 0, type: KINDS[(CROWD + st.spawned++) % KINDS.length] }); st.next = st.t + 0.5; }
    function left(e) { return (e.route === 'low' ? LC.ROUTE.high.len : e.R.len) - e.s; }
    fog.forEach(function (e) {
      var k = 1;
      fog.forEach(function (o) {
        var dx = o.x - e.x, dy = o.y - e.y, d = Math.hypot(dx, dy);
        if (o === e || d >= GAP || dx * e.dx + dy * e.dy < -0.2) return;
        var gone = left(e) - left(o);
        if (gone > 0 || (gone === 0 && e.id > o.id)) k = Math.min(k, Math.max(0.1, (d - 0.38) / (GAP - 0.38)));
      });
      e._k = e._k === undefined ? 1 : e._k + (k - e._k) * 0.15;
      e.speedMul = PACE / e.d.speed * e._k;
    });
  }
  // before the flood, fog that has walked far down the sand road is popped by the harpoon beside it: none gets past the water
  function pop(G) {
    var t = G.grid[5][4];
    G.enemies.forEach(function (e) {
      if (e.dead || e.route !== 'low' || e.s < POP || e._popped) return;
      e._popped = true; t.angle = Math.atan2(e.y - t.y, e.x - t.x); t.fireT = G.t;
      G.projs.push({ kind: 'harpoon', x: t.x, y: t.y, tid: e.id, tx: e.x, ty: e.y, speed: 13, dmg: 1e6, pierce: true, ang: t.angle, p: 0 });
      G.ev.push({ k: 'shoot', type: 'harpoon', t: t });
    });
  }

  function real() {
    UI.startRun('night', F.preset.night, { quiet: true, loadout: ['harpoon', 'net', 'mortar'] });
    var G = App.G, lit = G.lit;
    window.__lccapState.apply(LC, G, F.preset.state);
    G.lit = lit; G.noOffers = true;
    tidyUi();
  }

  function start() {
    var paused = App.ui.paused; // R while paused stays paused
    reset();
    setting = true;
    if (F.mode === 'real') real(); else stage();
    st.tide = App.G.tide;
    App.ui.paused = paused;
    setting = false;
  }

  // ---------- the turn (capture=flood only) ----------
  function dist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
  // a polyline with its corners rounded off
  function rounded(p) {
    var out = [p[0]], i, k;
    for (i = 1; i < p.length - 1; i++) {
      var a = p[i - 1], v = p[i], b = p[i + 1], li = dist(a, v), lo = dist(v, b);
      var r = Math.min(0.4, li * (i === 1 ? 1 : 0.5), lo * (i === p.length - 2 ? 1 : 0.5));
      var p1 = { x: v.x + (a.x - v.x) / li * r, y: v.y + (a.y - v.y) / li * r }, p2 = { x: v.x + (b.x - v.x) / lo * r, y: v.y + (b.y - v.y) / lo * r };
      for (k = 0; k <= 10; k++) { var t = k / 10, u = 1 - t; out.push({ x: u * u * p1.x + 2 * u * t * v.x + t * t * p2.x, y: u * u * p1.y + 2 * u * t * v.y + t * t * p2.y }); }
    }
    out.push(p[p.length - 1]);
    return out;
  }
  // an object shaped like sim.js's buildRoute, measured along the curve so the pace stays steady
  function asRoute(pts) {
    var clean = [pts[0]], cum = [0], i;
    for (i = 1; i < pts.length; i++) { var d = dist(clean[clean.length - 1], pts[i]); if (d < 1e-4) continue; cum.push(cum[cum.length - 1] + d); clean.push(pts[i]); }
    return { pts: clean, cum: cum, len: cum[cum.length - 1], cells: LC.ROUTE.high.cells, d0: heading(clean[0], clean[1]), d1: LC.ROUTE.high.d1 };
  }
  function heading(a, b) { var dx = b.x - a.x, dy = b.y - a.y, d = Math.abs(dx) + Math.abs(dy) || 1; return { dx: dx / d, dy: dy / d }; }
  function turn(G, e) {
    var here = { x: e.x, y: e.y }, high = LC.ROUTE.high.pts, low = LC.ROUTE.low, path, i;
    if (e.s < FORK) { // still on the shared road: on to the fork, then the water lane
      path = [here];
      for (i = 1; i < 5; i++) if (low.cum[i] > e.s + 0.02) path.push(low.pts[i]);
      path = rounded(path.concat(high.slice(5)));
    } else { // past the fork: swing round in one curve and walk up beside the sand road to the water lane
      var p1, p2, p3;
      if (e.dy > 0.5) { p1 = { x: e.x, y: e.y + 0.8 }; p2 = { x: LANE_X, y: e.y + 0.8 }; p3 = { x: LANE_X, y: e.y }; }
      else if (e.dy < -0.5) { p1 = { x: e.x, y: e.y - 0.9 }; p2 = { x: LANE_X, y: e.y - 0.9 }; p3 = { x: LANE_X, y: e.y - 1.8 }; }
      else { p1 = { x: e.x + 0.8, y: e.y }; p2 = { x: LANE_X, y: e.y - 0.35 }; p3 = { x: LANE_X, y: e.y - 1.2 }; }
      path = [];
      for (i = 0; i <= 40; i++) {
        var t = i / 40, u = 1 - t;
        path.push({ x: u * u * u * here.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * here.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y });
      }
      path = path.concat(rounded([p3].concat(high.slice(6))).slice(1));
    }
    e.R = asRoute(path); e.route = 'high'; e.s = 0; e._s0 = 99;
    st.turned[e.id] = true;
    var ch = LC.terrain(Math.max(0, Math.min(LC.COLS - 1, Math.floor(e.x))), Math.max(0, Math.min(LC.ROWS - 1, Math.floor(e.y))));
    if (ch === 'S') LCR.onEvent({ k: 'surf', x: e.x, y: e.y }, G); // a splash where the water catches it
  }

  function flood() {
    if (F.mode !== 'flood' || st.flooded || App.ui.paused) return;
    var G = App.G;
    st.flooded = true;
    G.tide = 'high'; G.tideTurns++;
    G.ev.push({ k: 'tide', tide: 'high' }); // the game's own sweep, sound and all
  }

  // ---------- every game step ----------
  function step(G, dt) {
    if (setting || G !== App.G) return baseStep(G, dt);
    st.t += dt; st.steps++;
    if (F.mode === 'flood') {
      if (st.auto != null && st.t >= st.auto - 1e-6) { st.auto = null; flood(); }
      G.lives = 999;
      crowd(G);
    } else if (G.lives <= 3) G.lives = 20; // losing lives must not end the scene
    baseStep(G, dt);
    if (F.mode === 'flood') {
      var sweeping = LCR.sweeping();
      if (!st.flooded) pop(G);
      G.enemies.forEach(function (e) {
        // the waterline has reached it (only fog already on the sand road; new fog takes the water lane by itself)
        if (st.flooded && e.route === 'low' && !G.ev.some(isTide)) {
          var front = LCR.filmFront(e.x);
          if (e.s >= LAST_TURN || (front === null ? !sweeping : front >= e.y)) turn(G, e);
        }
        // fog leans a little into the way it is going
        var want = e.dx > 0.3 ? 0.16 : e.dx < -0.3 ? -0.16 : 0;
        e._lean = (e._lean || 0) + (want - (e._lean || 0)) * 0.12;
      });
    }
    // the thick lane stays on the new way through the sweep and a little after it
    if (G.tide !== st.tide) { st.tide = G.tide; st.laneUntil = st.t + 8; st.calm = 0; if (F.thick) window.__filmLane = G.tide; }
    if (st.laneUntil !== null && st.t >= st.laneUntil) { st.laneUntil = null; window.__filmLane = null; }
    // capture=real: the next wave walks in once the sweep is over
    if (F.mode === 'real' && st.calm !== null && st.tide !== F.preset.tide && G.phase === 'prep' && !LCR.sweeping() && !G.ev.some(isTide)) {
      if ((st.calm += dt) >= 0.6) { st.calm = null; LC.startWave(G); }
    }
  }
  function isTide(ev) { return ev.k === 'tide'; }

  // ---------- Lantern Burst ----------
  function thickest(G) {
    var best = null, n = 0, R = LC.burstRadius(G);
    var on = G.enemies.filter(function (e) { var px = LCR.L.ox + e.x * LCR.L.T; return !e.dead && px > 0 && px < window.innerWidth && e.x > 0.3 && e.x < 15.7 && e.y > 0.3 && e.y < 7.7; });
    on.forEach(function (c) {
      var ins = on.filter(function (e) { return Math.hypot(e.x - c.x, e.y - c.y) <= R; });
      if (ins.length <= n) return;
      n = ins.length;
      var x = 0, y = 0; // a little ahead: the light lands 0.3 s after the tap
      ins.forEach(function (e) { var v = e.d.speed * G.speedMul * (e.speedMul || 1) * 0.3; x += e.x + e.dx * v; y += e.y + e.dy * v; });
      best = { x: x / n, y: y / n };
    });
    return best;
  }
  function burst() {
    var G = App.G, L = LCR.L;
    if (App.ui.paused) return;
    var at = mouse && performance.now() - mouse.at < 2000 ? { x: (mouse.x - L.ox) / L.T, y: (mouse.y - L.oy + L.cy) / L.T } : thickest(G);
    if (!at) return;
    if (F.mode === 'flood') G.ab.charges = Math.max(1, G.ab.charges);
    LC.castSpot(G, at.x, at.y);
  }

  // ---------- input ----------
  function onKey(ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var k = ev.key.toLowerCase();
    var ours = ['f', ' ', 'b', 'r', 'p', 'h', 'n'].indexOf(k) >= 0;
    if (!ours && !(bare && (k === 'escape' || k === 'enter'))) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (ev.repeat || !window.__film.ready) return;
    if (F.sound) LCA.unlock();
    if (k === 'f' || k === ' ') flood();
    else if (k === 'b') burst();
    else if (k === 'r') start();
    else if (k === 'p') App.ui.paused = !App.ui.paused;
    else if (k === 'h') { bare = !bare; layout(); }
    else if (k === 'n' && F.mode === 'real' && !App.ui.paused && LC.startWave(App.G)) st.calm = null;
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'mouse') mouse = { x: ev.clientX, y: ev.clientY, at: performance.now() }; }, true);
  ['pointerdown', 'pointerup', 'click'].forEach(function (n) {
    window.addEventListener(n, function (ev) { if (F.sound && n === 'pointerdown') LCA.unlock(); if (bare) ev.stopImmediatePropagation(); }, true);
  });

  function state() {
    if (!st) return null;
    var G = App.G, list = G.enemies.filter(function (e) { return !e.dead; }).map(function (e) { return { id: e.id, type: e.type, x: e.x, y: e.y, route: e.route, turned: !!st.turned[e.id] }; });
    var high = list.filter(function (e) { return e.route === 'high'; }).length;
    return { mode: F.mode, seconds: st.t, tide: G.tide, sweeping: LCR.sweeping(), flooded: st.flooded, wave: G.wave, phase: G.phase, lane: window.__filmLane || null,
      fog: { total: list.length, low: list.length - high, high: high }, turned: Object.keys(st.turned).length, list: list };
  }

  // ---------- start: as soon as the game is up, held still until its opening has gone ----------
  LC = window.LC; LCR = window.LCR; LCA = window.LCA;
  baseFit = LCR.fit;
  filmFit = function () {
    var cols = window.innerHeight > window.innerWidth && !F.wide ? COLS_UPRIGHT : LC.COLS;
    var T = Math.min(window.innerWidth / cols, window.innerHeight / LC.ROWS);
    return { T: T, bw: T * LC.COLS, bh: T * LC.ROWS };
  };
  window.__filmThick = F.thick;
  layout();
  (function wait() {
    App = window.App; UI = window.LCUI;
    if (!(App && App.G)) { setTimeout(wait, 10); return; }
    document.title = 'Lantern Coast filming page (staged scene)';
    baseStep = LC.step; LC.step = step;
    baseEvent = UI.onEvent; // no card may interrupt
    UI.onEvent = function (e) { if (e.k !== 'victory' && e.k !== 'defeat' && e.k !== 'offer') baseEvent(e); };
    UI.holdArrows = function () { return false; };
    LCR.hurryTide = function () {}; // a tap must not speed the sweep up
    layout();
    start();
    App.ui.paused = true;
    (function up() {
      if (document.getElementById('boot')) { setTimeout(up, 30); return; }
      App.ui.paused = false; window.__film.ready = true;
    })();
  })();
})();
