/* Lantern Coast - the free version's way into the full game (only used by builds made with LC_EDITION=demo).
   One card: what comes next, a button to buy, and a place to type the unlock code. Opens from Night 5's card on the map,
   from "Next night" after Night 4, and from Settings. */
(function (root) {
  'use strict';
  var LC = root.LC, LCS = root.LCS, UI = root.LCUI, E = root.LCE;
  function $(id) { return document.getElementById(id); }

  function lines(night) {
    var left = LC.NIGHTS.length - 1 - E.freeNights;
    return night ? ['Night ' + night + ' is part of the full game', 'You have cleared the free nights. ' + left + ' more nights wait down the coast, with new towers to find and the rest of the lost fleet to bring home.']
      : ['Unlock the full game', 'The free nights are yours to keep. The full game adds ' + left + ' more nights, new towers and the rest of the lost fleet.'];
  }

  // night: the night that was asked for (0 from Settings). back(): where Back goes
  UI.showGate = function (night, back) {
    var t = lines(night), buy = E.buyUrl;
    var html = '<div class="modal gate">' +
      '<div class="gt-body"><div class="gt-pip"><button class="pf-back" id="gt-back" aria-label="Back"><i>\u2039</i></button>' + UI.ic('who-pip', 'face') + '</div><div class="gt-text"><h2>' + t[0] + '</h2><p>' + t[1] + '</p>' +
      '<p class="gt-price">One price, <b>' + E.price + '</b>, with no ads and nothing else to buy.</p></div></div>' +
      '<div class="gt-act"><button class="btn glow" id="gt-buy">Get the full game<small>' + E.price + ' on itch.io</small></button>' +
      '<button class="btn alt" id="gt-have">I have an unlock code</button></div>' +
      '<div class="un-code gt-code" hidden><input id="gt-in" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="LANT-XXXX-XXXX-XXXX" aria-label="Unlock code"><button class="btn" id="gt-go">Unlock</button></div>' +
      '<p class="sub un-msg gt-msg" id="gt-msg" role="status"></p></div>';
    UI.card(html);
    UI.track('paywall_seen', { night: night || 0, from: night ? 'night' : 'settings' });
    var leave = function (ev) { UI.go(ev, back || function () { UI.showNights(); }); };
    UI.on('#gt-back', leave);
    UI.on('#gt-buy', function () {
      UI.track('buy_click', { night: night || 0 });
      if (!buy) { $('gt-msg').textContent = 'The store page is not set up yet.'; return; }
      try { root.open(buy, '_blank', 'noopener'); } catch (e) { root.location.href = buy; }
      $('gt-msg').textContent = 'Opening the store page. If nothing opens, go to ' + buy.replace(/^https?:\/\//, '') + '. Once you have bought it, come back and enter your code.';
      if ($('gt-have')) $('gt-have').classList.remove('alt');
    });
    UI.on('#gt-have', function () { var box = $('overlay').querySelector('.gt-code') || document.querySelector('.gt-code'); box.hidden = false; $('gt-have').hidden = true; $('gt-in').focus(); });
    function go(ev) {
      var r = E.redeem($('gt-in').value), m = $('gt-msg');
      if (r.ok) {
        UI.track('purchase', { via: 'code', night: night || 0 });
        m.textContent = 'Thank you! The whole coast is open now.'; m.classList.remove('bad');
        setTimeout(function () { UI.go(null, function () { UI.showNights(); }); }, 900);
      } else {
        UI.track('unlock_fail', { why: r.why });
        m.classList.add('bad');
        m.textContent = r.why === 'empty' ? 'Type the code from your itch.io page first.' : r.why === 'short' ? 'That code looks too short. It has twelve letters and numbers after LANT.' : 'That code doesn\'t match. Check it against the one on your itch.io page.';
      }
    }
    UI.on('#gt-go', go);
    $('gt-in').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(ev); ev.stopPropagation(); });
  };

  // iPhone browsers can't go full screen; the way around is the Home Screen, which opens the game with no browser around it
  UI.showHomeScreenTip = function (back) {
    var url = (root.LC_CONFIG && root.LC_CONFIG.homeUrl) || '', shown = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    UI.card('<div class="modal gate home"><div class="gt-body"><div class="gt-pip"><button class="pf-back" id="hm-back" aria-label="Back"><i>\u2039</i></button>' + UI.ic('who-pip', 'face') + '</div><div class="gt-text"><h2>Play with nothing around it</h2>' +
      '<p>iPhone browsers can\'t hide their bars, but a game saved to your Home Screen can. Open <b>' + shown + '</b> in Safari, tap Share, then Add to Home Screen.</p>' +
      '<p class="gt-price">Your progress there starts fresh. To bring it over, back it up here in Settings first, then paste the code there.</p></div></div></div>');
    UI.on('#hm-back', function (ev) { UI.go(ev, back || function () { UI.showNights(); }); });
  };
})(window);
