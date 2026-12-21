/* Lantern Coast - bootstrap, layout and main loop. */
(function (root) {
  'use strict';
  var LCA = root.LCA, LC = root.LC, LCR = root.LCR, LCArt = root.LCArt, UI = root.LCUI, App = root.App;
  var $ = function (id) { return document.getElementById(id); };
  var RAIL_MIN = 58, RAIL_MAX = 72; // side rails (pause, speed, Bell and Burst on the left; stats and the wave button on the right); tiles are about 40 px at 750x342
  var last = 0, acc = 0, STEP = 1 / 60, rotating = false;

  // Landscape board: T = min(width / COLS, height / ROWS) once the two rails have taken their share.
  function layout() {
    var vw = root.innerWidth, vh = root.innerHeight;
    var app = $('app'), k = Math.max(1, Math.min(1.12, vh / 390)), railMin = Math.round(RAIL_MIN * k); // HUD buttons grow a little on bigger phones, and so do the rails
    var fit = LCR.fit(vw - 2 * railMin, vh);
    var T = fit.T, rail = Math.max(railMin, Math.min(RAIL_MAX, Math.floor((vw - fit.bw) / 2)));
    var st = app.style;
    st.height = vh + 'px'; st.width = Math.min(vw, fit.bw + 2 * rail) + 'px';
    st.setProperty('--rail', rail + 'px'); st.setProperty('--bw', fit.bw + 'px'); st.setProperty('--bh', fit.bh + 'px');
    st.setProperty('--k', k.toFixed(3));
    st.setProperty('--oy', Math.max(0, Math.floor((vh - fit.bh) / 2)) + 'px');
    $('stage').style.width = fit.bw + 'px'; $('stage').style.height = fit.bh + 'px';
    LCR.resize(T, root.devicePixelRatio || 1);
    checkOrientation();
  }

  // Browsers cannot force landscape: in portrait a full-screen prompt covers the game and pauses it.
  function checkOrientation() {
    var portrait = root.innerHeight > root.innerWidth, el = $('rotate');
    if (!el) return;
    el.classList.toggle('show', portrait); rotating = portrait;
    if (portrait) LCA.setIntensity(0);
  }
  function lockLandscape() {
    try {
      var o = root.screen && root.screen.orientation;
      if (o && o.lock) { var p = o.lock('landscape'); if (p && p.catch) p.catch(function () { /* needs fullscreen on most browsers */ }); }
    } catch (e) { /* optional */ }
  }

  function frame(ts) {
    var now = ts / 1000, dt = Math.min(0.1, now - last); last = now;
    var G = App.G, ui = App.ui;
    UI.tick();
    if (!ui.paused && !ui.overlayOpen && !rotating) {
      acc += dt * ui.speed * (performance.now() < (ui.slowUntil || 0) ? 0.3 : 1); G.rtScale = 1 / ui.speed;
      var n = 0;
      while (acc >= STEP && n < 8) {
        LC.step(G, STEP); acc -= STEP; n++;
        if (G.ev.length) { processEvents(G); }
      }
      if (n === 8) acc = 0;
    }
    LCA.setIntensity(G.phase === 'wave' && !ui.overlayOpen ? 1 : 0);
    LCR.draw(G, ui, now);
    UI.updateHud(G);
    root.requestAnimationFrame(frame);
  }
  function processEvents(G) {
    var ev = G.ev;
    for (var i = 0; i < ev.length; i++) { LCR.onEvent(ev[i], G); UI.onEvent(ev[i]); }
    ev.length = 0;
  }

  function loadFonts() {
    try {
      var l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@600;700;800&display=swap';
      document.head.appendChild(l);
    } catch (e) { /* offline is fine */ }
  }

  function boot() {
    LCR.init($('cv'));
    UI.init();
    layout();
    UI.boot();
    root.addEventListener('resize', layout);
    document.addEventListener('pointerdown', function once() { document.removeEventListener('pointerdown', once); lockLandscape(); });
    root.addEventListener('orientationchange', function () { setTimeout(layout, 120); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) LCA.resume(); if (document.hidden) { LCA.suspend(); App.ui.paused = true; UI.trackQuit(App.G, 'hidden'); } });
    root.addEventListener('pagehide', function () { UI.trackQuit(App.G, 'hidden'); });
    root.requestAnimationFrame(function (ts) { last = ts / 1000; frame(ts); });
    loadFonts();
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
  LCArt.load().then(boot);
})(window);
