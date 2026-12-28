/* Lantern Coast - the hold: while the game can't be seen (a phone upright under the "turn your phone" screen, or a hidden
   tab), nothing the player should see starts, moves on or runs out.
   It is one clock. Everything that shows things takes its time and its timers from here, by naming them at the top of the
   file (var performance = LCHold.clock, setTimeout = LCHold.after, clearTimeout = LCHold.clear): the clock stands still
   while held and timers keep what was left of them. A timer made with full = true (a message on screen) gets its whole time
   again on return. Real time (analytics, painting budgets) stays on the browser's own clock. */
(function (root) {
  'use strict';
  var doc = root.document, real = function () { return root.performance.now(); };
  var off = 0, since = null, upright = false, hidden = false, timers = {}, seq = 0, subs = [];
  var H = root.LCHold = { count: 0, releasedAt: 0 }; // count: how many times it has let go
  H.held = function () { return since !== null; };
  H.now = function () { return (since === null ? real() : since) - off; };
  H.at = function (stamp) { return (since === null ? stamp : Math.min(stamp, since)) - off; }; // an event's or a frame's time, on this clock
  H.clock = { now: H.now };
  function arm(id) {
    var q = timers[id];
    q.h = root.setTimeout(function () { delete timers[id]; q.fn(); }, Math.max(0, q.due - H.now()));
  }
  H.after = function (fn, ms, full) {
    var id = ++seq;
    timers[id] = { fn: fn, ms: ms || 0, due: H.now() + (ms || 0), full: !!full, h: 0 };
    if (since === null) arm(id);
    return id;
  };
  H.clear = function (id) { var q = timers[id]; if (q) { root.clearTimeout(q.h); delete timers[id]; } };
  H.on = function (fn) { subs.push(fn); };
  // messages get their whole time again, and whoever draws one starts it over
  H.replay = function () {
    Object.keys(timers).forEach(function (id) { var q = timers[id]; if (!q.full) return; root.clearTimeout(q.h); q.due = H.now() + q.ms; if (since === null) arm(id); });
    subs.forEach(function (fn) { fn(since !== null); });
  };
  function apply() {
    var hold = upright || hidden;
    if (hold === (since !== null)) return;
    doc.documentElement.classList.toggle('held', hold); // CSS animations stand still too (style.css)
    if (hold) {
      since = real();
      Object.keys(timers).forEach(function (id) { root.clearTimeout(timers[id].h); });
      subs.forEach(function (fn) { fn(true); });
    } else {
      off += real() - since; since = null; H.count++; H.releasedAt = real();
      Object.keys(timers).forEach(function (id) { if (!timers[id].full) arm(id); });
      H.replay();
    }
  }
  function look() {
    upright = root.innerHeight > root.innerWidth; hidden = !!doc.hidden;
    apply();
  }
  // registered before anyone else's listeners, so they already see the right answer
  root.addEventListener('resize', look);
  root.addEventListener('orientationchange', function () { look(); root.setTimeout(look, 130); });
  doc.addEventListener('visibilitychange', look);
  // so that nothing can stay stuck if a browser forgets to say it has turned back
  doc.addEventListener('pointerdown', look, true);
  root.setInterval(look, 500);
  look();
})(window);
