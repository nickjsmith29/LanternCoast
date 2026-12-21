/* Lantern Coast - bootstrap, layout and main loop. */
(function (root) {
  'use strict';
  var LCA = root.LCA, LC = root.LC, LCR = root.LCR, LCArt = root.LCArt, UI = root.LCUI, App = root.App;
  var $ = function (id) { return document.getElementById(id); };
  var CHROME = 138; // HUD 42 + bottom bar (strip 40 + tray 46 + padding)
  var last = 0, acc = 0, STEP = 1 / 60;

  function layout() {
    var vw = root.innerWidth, vh = root.innerHeight;
    var app = $('app'), appW = Math.min(520, vw);
    var fit = LCR.fit(appW, vh - CHROME);
    var T = fit.T;
    app.style.height = vh + 'px';
    app.style.width = Math.min(vw, Math.max(T * LC.COLS, Math.min(appW, 380))) + 'px';
    $('stage').style.width = fit.bw + 'px'; $('stage').style.height = fit.bh + 'px';
    LCR.resize(T, root.devicePixelRatio || 1);
  }

  function frame(ts) {
    var now = ts / 1000, dt = Math.min(0.1, now - last); last = now;
    var G = App.G, ui = App.ui;
    UI.tick();
    if (!ui.paused && !ui.overlayOpen) {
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
