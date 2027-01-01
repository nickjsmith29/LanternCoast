/* What is covered can't be reached: whenever a card, sheet, map, menu, veil or the turn-your-phone screen opens or closes,
   the layers under it are made `inert` (no focus, no key press) and the keyboard's focus goes to what is on top.
   All of it is worked out afresh from what is on screen, so no way of closing a layer can leave the battle switched off.
   Browsers without `inert` ignore the attribute. */
(function (root) {
  'use strict';
  var doc = root.document;
  if (!root.MutationObserver) return;
  function $(id) { return doc.getElementById(id); }
  var byKey = false; // the keyboard is being used: a new card takes the focus
  var shown = null; // the card on top when last looked
  var opener = {}; // what opened the way out of each card, to go back to

  function allCovered() {
    var boot = $('boot'), veil = doc.querySelector('body > .vl');
    return $('rotate').classList.contains('show') || !!(boot && !boot.classList.contains('gone')) || !!doc.querySelector('.mx-hand.full') ||
      !!(veil && veil.style.pointerEvents !== 'none');
  }
  // only ever undoes its own: the map scene switches parts of the map off for itself (mapscene.js)
  function cover(el, on) {
    if (on && !el.hasAttribute('inert')) { el.lcCovered = true; el.setAttribute('inert', ''); }
    else if (!on && el.lcCovered) { el.lcCovered = false; el.removeAttribute('inert'); }
  }
  // the lighthouse panel lies over part of the Village: the houses under it can't be reached, those beside it still can
  function village(o) {
    var vg = o.querySelector('.vg');
    if (!vg) return;
    var p = vg.classList.contains('panel') && vg.querySelector('.vg-panel');
    function under(s) {
      var x = s.offsetLeft + s.offsetWidth / 2, y = s.offsetTop + s.offsetHeight / 2;
      return x > p.offsetLeft && x < p.offsetLeft + p.offsetWidth && y > p.offsetTop && y < p.offsetTop + p.offsetHeight;
    }
    Array.prototype.forEach.call(vg.querySelectorAll('.vs'), function (s) { cover(s, !!p && under(s)); });
  }
  function usable(el) { return !!el && !el.disabled && !el.closest('[inert]') && el.getClientRects().length > 0 && root.getComputedStyle(el).visibility !== 'hidden'; }
  function first(card, sel) { return Array.prototype.filter.call(card.querySelectorAll(sel), usable)[0]; }
  function keyOf(card) { return card.id === 'app' ? 'app' : card.classList[0] + (card.classList[0] === 'modal' ? ' ' + card.classList[1] : ''); }

  function update() {
    var app = $('app'), o = $('overlay'), sheet = $('sheet'), all = allCovered();
    var open = o.classList.contains('show') && !o.classList.contains('leaving');
    cover(app, all);
    ['hud', 'stage', 'bottom'].forEach(function (id) { cover($(id), open); });
    Array.prototype.forEach.call(o.children, function (c) { cover(c, !!sheet && c !== sheet); });
    village(o);
    var top = all ? null : sheet || (open ? o : app), at = doc.activeElement;
    if (at && at !== doc.body && (!top || !top.contains(at) || at.closest('[inert], #overlay.leaving, .sheet.leaving'))) { at.blur(); at = doc.body; }
    if (!top) return;
    var card = top === app ? app : top.firstElementChild;
    if (!card) return;
    var fresh = card !== shown, key = keyOf(card), back = fresh && byKey && opener[key] && top.querySelector(opener[key]);
    shown = card;
    if (card === app && fresh) opener = {};
    if (usable(back)) { back.focus({ preventScroll: true }); return; }
    if (at && at !== doc.body && top.contains(at)) return;
    // the pause card's keyboard always starts on Resume; any other card takes the focus only from someone using the keys
    var to = key === 'modal mn' ? $('o-res') : byKey && card !== app && (first(card, '#ns-play, .btn:not(.alt):not(.dim)') || first(card, 'button'));
    if (to && usable(to)) to.focus({ preventScroll: true });
  }

  root.addEventListener('keydown', function (ev) {
    var at = doc.activeElement, on = at && at !== doc.body, press = ev.key === 'Enter' || ev.key === ' ';
    if (ev.key === 'Tab' || press && on) byKey = true;
    if (!press || !on) return;
    if (ev.repeat && ev.key === 'Enter' && at.tagName === 'BUTTON') { ev.preventDefault(); return; } // held down, it would press what comes up next too
    var n = at.getAttribute('data-n');
    if (shown && shown.contains(at) && (at.id || n)) opener[keyOf(shown)] = at.id ? '#' + at.id : '.nc[data-n="' + n + '"]';
  }, true);
  root.addEventListener('pointerdown', function () { byKey = false; }, true);

  var how = { attributes: true, attributeFilter: ['class', 'style'] };
  var watch = new root.MutationObserver(update);
  // the veil and the map scene's night plate come and go on the body
  new root.MutationObserver(function (list) {
    list.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1 && /^(vl|mx-hand)\b/.test(n.className)) watch.observe(n, how); }); });
    update();
  }).observe(doc.body, { childList: true });
  watch.observe($('overlay'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'id', 'inert', 'disabled'] });
  watch.observe($('rotate'), how);
  if ($('boot')) watch.observe($('boot'), how);
  update();
})(window);
