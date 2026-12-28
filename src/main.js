/* Lantern Coast - bootstrap, layout and main loop. */
(function (root) {
  'use strict';
  var LCA = root.LCA, LC = root.LC, LCR = root.LCR, LCArt = root.LCArt, UI = root.LCUI, App = root.App;
  var $ = function (id) { return document.getElementById(id); };
  var RAIL_MIN = 58, RAIL_MAX = 72; // side rails (pause, speed, Bell and Burst on the left; stats and the wave button on the right); tiles are about 40 px at 750x342
  var last = 0, acc = 0, STEP = 1 / 60, Hold = root.LCHold;

  // Safe-area insets (viewport-fit=cover) read through a probe element, so JS sizing can avoid the notch and home indicator.
  var probe = null;
  function insets() {
    if (!probe) {
      probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.appendChild(probe);
    }
    var cs = root.getComputedStyle(probe), n = function (v) { return parseFloat(v) || 0; };
    var raw = root.__lcInsets || { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) }; // __lcInsets: screenshot tools fake a notched phone
    // The notch and the home indicator are small and sit mid-edge, while the rails keep their buttons near the corners:
    // give back most of the inset so the board uses the screen (full-screen iPhone showed wide dark bands).
    return { t: raw.t, r: Math.round(raw.r * 0.3), b: Math.round(raw.b * 0.3), l: Math.round(raw.l * 0.3), rawL: raw.l, rawR: raw.r };
  }

  // A height change under 8 px (a browser bar settling, a window edge nudged) moves nothing, so an open build ring stays where it is.
  var laid = { w: 0, h: 0, d: 0 };
  App.nudge = function () { return root.innerWidth === laid.w && (root.devicePixelRatio || 1) === laid.d && Math.abs(root.innerHeight - laid.h) < 8; };
  function resized() { if (!App.nudge() || root.innerHeight === laid.h) layout(); }

  // Landscape board: T = min(width / COLS, height / ROWS) once the two rails have taken their share.
  function layout() {
    laid.w = root.innerWidth; laid.h = root.innerHeight; laid.d = root.devicePixelRatio || 1;
    var ins = insets(), vw = root.innerWidth - ins.l - ins.r, vh = root.innerHeight - ins.t - ins.b; // keep clear of the notch, Dynamic Island and home indicator
    // computer-size windows (and big tablets): cards, battle HUD and hints are the phone ones scaled up by z. 1 on phones.
    var z = vw > vh && vw >= 1000 && vh >= 600 ? Math.max(1, Math.min(1.75, vw / 900, vh / 560)) : 1;
    z = Math.round(z * 100) / 100;
    App.uiZ = z;
    var doc = document.documentElement; doc.style.setProperty('--z', z); doc.classList.toggle('wide', z > 1);
    var app = $('app'), k = z > 1 ? Math.max(1.12, Math.min(1.6, z)) : Math.max(1, Math.min(1.12, vh / 390)), railMin = Math.round(RAIL_MIN * k); // HUD buttons grow a little on bigger phones, and so do the rails
    var fit = LCR.fit(vw - 2 * railMin, vh);
    var T = fit.T, rail = Math.max(railMin, Math.min(RAIL_MAX, Math.floor((vw - fit.bw) / 2)));
    var st = app.style;
    st.marginLeft = (ins.l + Math.max(0, Math.floor((vw - Math.min(vw, fit.bw + 2 * rail)) / 2))) + 'px'; st.marginRight = '0'; st.marginTop = ins.t + 'px';
    st.height = vh + 'px'; st.width = Math.min(vw, fit.bw + 2 * rail) + 'px';
    st.setProperty('--rail', rail + 'px'); st.setProperty('--bw', fit.bw + 'px'); st.setProperty('--bh', fit.bh + 'px');
    st.setProperty('--k', k.toFixed(3));
    st.setProperty('--insl', Math.max(0, Math.round(ins.rawL * 0.72) - ins.l) + 'px'); st.setProperty('--insr', Math.max(0, Math.round(ins.rawR * 0.72) - ins.r) + 'px'); // the rest of the notch inset: menus keep their buttons clear of the Dynamic Island
    st.setProperty('--oy', Math.max(0, Math.floor((vh - fit.bh) / 2)) + 'px');
    $('stage').style.width = fit.bw + 'px'; $('stage').style.height = fit.bh + 'px';
    // the space around #app: the overlay covers the whole screen and pads its content back into the app's box
    var box = app.getBoundingClientRect();
    st.setProperty('--appl', box.left + 'px'); st.setProperty('--appr', Math.max(0, root.innerWidth - box.right) + 'px');
    st.setProperty('--appt', box.top + 'px'); st.setProperty('--appb', Math.max(0, root.innerHeight - box.bottom) + 'px');
    var at = $('stage').getBoundingClientRect(); // the painted coast fills the screen around the board's box
    LCR.resize(T, root.devicePixelRatio || 1, { w: root.innerWidth, h: root.innerHeight, ox: at.left, oy: at.top });
    checkOrientation();
  }

  // Browsers cannot force landscape: in portrait a full-screen prompt covers the game, and hold.js holds everything behind it.
  function checkOrientation() {
    var portrait = root.innerHeight > root.innerWidth, el = $('rotate');
    if (!el) return;
    if (portrait) { var pp = $('rot-pip'); if (pp && !pp.firstChild && UI && UI.ic) pp.innerHTML = UI.ic('who-pip'); }
    el.classList.toggle('show', portrait);
  }
  function lockLandscape() {
    try {
      var o = root.screen && root.screen.orientation;
      if (o && o.lock) { var p = o.lock('landscape'); if (p && p.catch) p.catch(function () { /* needs fullscreen on most browsers */ }); }
    } catch (e) { /* optional */ }
  }

  // the slow beat on the last fog of the final wave: 1 = normal speed. It eases down for a quarter second, holds, and eases back, so it reads as deliberate.
  var SLOW_MIN = 0.4, SLOW_IN = 0.25, SLOW_OUT = 0.5;
  function slowK(ui) {
    var s = ui.slow; if (!s) return 1;
    var nw = Hold.now(); if (s.last != null && (ui.paused || ui.overlayOpen)) s.at += nw - s.last; s.last = nw; // a pause or a card holds the beat
    var e = (nw - s.at) / 1000;
    if (e >= s.dur) { ui.slow = null; return 1; }
    var k = e < SLOW_IN ? e / SLOW_IN : e > s.dur - SLOW_OUT ? (s.dur - e) / SLOW_OUT : 1;
    k = k * k * (3 - 2 * k);
    return 1 - (1 - SLOW_MIN) * k;
  }
  function frame(ts) {
    var real = ts / 1000, dt = Math.min(0.1, real - last); last = real;
    if (Hold.held()) { root.requestAnimationFrame(frame); return; } // unseen: no step, no cards, no drawing
    var now = Hold.at(ts) / 1000, G = App.G, ui = App.ui;
    UI.tick();
    if (!ui.paused && !ui.overlayOpen) {
      var k = slowK(ui), n = 0; G.rtScale = 1 / ui.speed;
      if (k < 1) { // the slow beat: every frame advances the game a little less (never whole frames skipped), eased in and out
        var d = Math.min(dt * ui.speed * k, 1 / 30); acc = 0;
        LC.step(G, d); n = 1;
        if (G.ev.length) { processEvents(G); }
      } else {
        acc += dt * ui.speed;
        while (acc >= STEP && n < 8) {
          LC.step(G, STEP); acc -= STEP; n++;
          if (G.ev.length) { processEvents(G); }
        }
      }
      if (n === 8) acc = 0;
    }
    LCA.setIntensity(G.phase === 'wave' && !ui.overlayOpen ? 1 : 0);
    if (!ui.covered) LCR.draw(G, ui, now); // a full-screen menu hides the board: don't paint it (nor build its terrain at start-up)
    UI.updateHud(G);
    root.requestAnimationFrame(frame);
  }
  function processEvents(G) {
    var ev = G.ev;
    for (var i = 0; i < ev.length; i++) { LCR.onEvent(ev[i], G); UI.onEvent(ev[i]); }
    ev.length = 0;
  }

  // resolves once the two fonts are in (or can't be had)
  function loadFonts() {
    return new Promise(function (res) {
      try {
        var l = document.createElement('link');
        l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@600;700;800&display=swap';
        l.onload = function () { if (document.fonts) Promise.all([document.fonts.load('700 16px Fredoka'), document.fonts.load('700 14px Nunito')]).then(res, res); else res(); };
        l.onerror = res;
        document.head.appendChild(l);
      } catch (e) { res(); /* offline is fine */ }
    });
  }
  // The opening (index.html) stays over the game until the first real screen has been drawn, its pictures decoded.
  // Fonts are waited for only inside the opening's minimum time: they never make it longer.
  function reveal(fonts) {
    var B = root.LCBoot;
    if (!B) return;
    var shown = Array.prototype.filter.call(document.querySelectorAll('#app img[src]'), function (i) { return i.offsetParent && i.decode; });
    var pics = Promise.all(shown.map(function (i) { return i.decode().catch(function () { /* shown as it is */ }); }));
    var cap = function (p, ms) { return Promise.race([p, new Promise(function (r) { setTimeout(r, ms); })]); };
    Promise.all([cap(pics, 800), cap(fonts, B.left())]).then(function () {
      var done = false, go = function () { if (!done) { done = true; B.ready(); } };
      root.requestAnimationFrame(function () { root.requestAnimationFrame(go); });
      setTimeout(go, 200);
    });
  }

  function boot() {
    LCR.init($('cv'));
    UI.init();
    layout();
    LCA.hush(Hold.held());
    Hold.on(function (held) { // turned, or the tab hidden or shown
      checkOrientation(); LCA.hush(held);
      if (!held && root.LCBoot) root.LCBoot.wake();
    });
    UI.boot();
    root.addEventListener('resize', resized);
    document.addEventListener('pointerdown', function once() { document.removeEventListener('pointerdown', once); lockLandscape(); });
    root.addEventListener('orientationchange', function () { setTimeout(layout, 120); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { App.ui.paused = true; UI.trackQuit(App.G, 'hidden'); } });
    root.addEventListener('pagehide', function () { UI.trackQuit(App.G, 'hidden'); });
    root.requestAnimationFrame(function (ts) { last = ts / 1000; frame(ts); });
    reveal(fonts);
  }
  // offline play: the built game registers its service worker (never on file:// or the dev server)
  function registerSW() {
    try {
      if (root.LC_CONFIG && root.LC_CONFIG.sw && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
        root.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* optional */ }); });
      }
    } catch (e) { /* optional */ }
  }
  registerSW();
  var fonts = loadFonts();
  LCArt.load().then(boot);
})(window);
