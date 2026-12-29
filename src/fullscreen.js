/* Lantern Coast - full screen where the browser allows it.
   Computers, Android and iPad let a page go full screen from a tap (also inside an itch.io frame, which allows it).
   iPhone Safari does not let any page go full screen, so there the game can only fill the whole window, and the way to
   get rid of Safari's bars is to open the game from the Home Screen (see LC_HOME_URL, docs/itch-release.md). */
(function (root) {
  'use strict';
  var d = root.document, el = d.documentElement, cfg = root.LC_CONFIG || {};
  function fsEl() { return d.fullscreenElement || d.webkitFullscreenElement || null; }
  var tapped = 0;
  var FS = root.LCFS = {
    supported: function () { if (cfg.target === 'crazygames') return false; /* CrazyGames adds its own button and bans ours */ return !!((el.requestFullscreen || el.webkitRequestFullscreen) && d.fullscreenEnabled !== false && d.webkitFullscreenEnabled !== false); },
    active: function () { return !!fsEl(); },
    // an installed web app or the iPhone app already has no browser around it
    chromeless: function () { return !!(root.Capacitor || (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches) || (root.navigator && root.navigator.standalone)); },
    enter: function () {
      if (!FS.supported() || FS.active()) return;
      try {
        var p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' });
        var lock = function () { try { var o = root.screen && root.screen.orientation; if (o && o.lock) o.lock('landscape').catch(function () { /* optional */ }); } catch (e) { /* optional */ } };
        if (p && p.then) p.then(lock, function () { /* refused: no harm done */ }); else lock();
      } catch (e) { /* refused */ }
    },
    exit: function () { try { (d.exitFullscreen || d.webkitExitFullscreen).call(d); } catch (e) { /* ignore */ } },
    // the second half of a double tap is not a second wish: it would leave what the first tap just entered
    toggle: function () { var now = Date.now(); if (now - tapped < 600) return; tapped = now; if (FS.active()) FS.exit(); else FS.enter(); },
    // where full screen can't be had: the game is on an iPhone, in a browser
    iphoneBrowser: function () { return !FS.supported() && !FS.chromeless() && root.LCAn && root.LCAn.platform() === 'ios'; }
  };
  // on a phone or tablet in the itch.io frame, the first tap goes full screen: nobody there is going to look for a button
  if (cfg.target === 'itch' && root.matchMedia && root.matchMedia('(pointer: coarse)').matches) {
    var first = function () { d.removeEventListener('click', first, true); if (FS.supported() && !FS.active()) FS.enter(); };
    d.addEventListener('click', first, true);
  }
  function changed() { try { root.dispatchEvent(new Event('resize')); var b = d.getElementById('ns-fs'); if (b) b.classList.toggle('on', FS.active()); var r = d.getElementById('o-fs'); if (r) r.setAttribute('aria-checked', String(FS.active())); } catch (e) { /* ignore */ } }
  d.addEventListener('fullscreenchange', changed); d.addEventListener('webkitfullscreenchange', changed);
})(window);
