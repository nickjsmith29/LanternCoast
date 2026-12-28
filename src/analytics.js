/* Lantern Coast - first-party analytics. One entry point: LCAn.track(event, props).
   - Anonymous: a random install id and a per-load session id, no personal data, no cookies, no fingerprinting.
   - Batched: events are queued and sent to window.LC_CONFIG.analyticsUrl (set at build time with LC_ANALYTICS_URL).
     With no endpoint configured nothing leaves the device.
   - Safe offline: a failed send keeps the events for the next try (capped); it never throws or blocks play.
   - Opt-out: LCS.data.analyticsOff (Menu > Analytics). Off means nothing is queued or sent. */
(function (root) {
  'use strict';
  var EVENTS = ['uncharted_start', 'uncharted_end', 'app_open', 'first_tower', 'wave_start', 'wave_end', 'night_start', 'night_end', 'quit_mid_night',
    'unlock_seen', 'flotsam', 'paywall_seen', 'buy_click', 'unlock_fail', 'purchase', 'uncharted_start', 'uncharted_end', 'share', 'app_hide'];
  var cfg = root.LC_CONFIG || {};
  var URL = cfg.analyticsUrl || '';
  var MAX_QUEUE = 300, BATCH = 20, FLUSH_MS = 10000;
  var queue = [], recent = [], sess = '', timer = 0, sending = false, t0 = Date.now();

  function rid() {
    var a = '';
    try { var u = new Uint8Array(6); root.crypto.getRandomValues(u); for (var i = 0; i < u.length; i++) a += (u[i] < 16 ? '0' : '') + u[i].toString(16); } catch (e) { a = String(Date.now()); }
    return a;
  }
  sess = rid();
  function enabled() { var d = root.LCS && root.LCS.data; return !(d && d.analyticsOff); }

  function track(name, props) {
    try {
      if (!enabled() || EVENTS.indexOf(name) < 0) return;
      var ev = { e: name, t: Date.now() - t0, p: props || {} };
      recent.push(ev); if (recent.length > 200) recent.shift(); // in-memory log, used by the smoke test and for debugging
      if (!URL) return;
      queue.push(ev); if (queue.length > MAX_QUEUE) queue.shift();
      if (queue.length >= BATCH) flush(); else if (!timer) timer = setTimeout(flush, FLUSH_MS);
    } catch (e) { /* analytics must never break the game */ }
  }

  function payload(evs) {
    var d = root.LCS && root.LCS.data;
    return JSON.stringify({ id: d ? d.installId : '', s: sess, v: cfg.version || '', ed: (cfg.edition || 'full') + '/' + (cfg.target || 'web'), ev: evs });
  }
  function flush(useBeacon) {
    clearTimeout(timer); timer = 0;
    if (!URL || !queue.length || sending || !enabled()) return;
    if (root.navigator && root.navigator.onLine === false) { timer = setTimeout(flush, FLUSH_MS * 3); return; }
    var evs = queue.splice(0, queue.length), body = payload(evs);
    function requeue() { queue = evs.concat(queue).slice(-MAX_QUEUE); if (!timer) timer = setTimeout(flush, FLUSH_MS * 3); }
    try {
      if (useBeacon === true && root.navigator.sendBeacon) { if (!root.navigator.sendBeacon(URL, body)) requeue(); return; }
      sending = true;
      // text/plain keeps this a "simple" request, so no CORS preflight is needed
      root.fetch(URL, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, keepalive: true, credentials: 'omit' })
        .then(function (r) { sending = false; if (!r.ok) requeue(); }, function () { sending = false; requeue(); });
    } catch (e) { sending = false; requeue(); }
  }

  function platform() {
    var ua = (root.navigator && root.navigator.userAgent) || '';
    return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && root.navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(ua) ? 'android' : 'desktop';
  }
  function standalone() { if (root.Capacitor) return true; return !!((root.matchMedia && root.matchMedia('(display-mode: standalone)').matches) || (root.navigator && root.navigator.standalone)); }

  if (root.addEventListener) {
    // one small note each time the player leaves or switches away, so quick leavers are counted and time open is known
    var lastHide = 0;
    function leaving() { var now = Date.now(); if (now - lastHide > 1500) { lastHide = now; var G = root.App && root.App.G; track('app_hide', { phase: G ? G.phase : '', night: G ? G.night || 0 : 0, wave: G ? G.wave || 0 : 0, towers: G && G.towers ? G.towers.length : 0 }); } flush(true); }
    root.addEventListener('pagehide', leaving);
    root.document && root.document.addEventListener('visibilitychange', function () { if (root.document.hidden) leaving(); });
  }
  root.LCAn = { track: track, flush: flush, EVENTS: EVENTS, platform: platform, standalone: standalone, recent: recent, enabled: enabled,
    configured: function () { return !!URL; }, sessionId: function () { return sess; } };
})(window);
