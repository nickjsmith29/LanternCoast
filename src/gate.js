/* Lantern Coast - the free version's way into the full game (only used by builds made with LC_EDITION=demo).
   One card: what the full game is, a button to buy it, the free Uncharted Coast, and a quiet line for people who have an
   unlock code. Opens from Night 5's card on the map, from the button after Night 4, and from Settings. */
(function (root) {
  'use strict';
  var LC = root.LC, UI = root.LCUI, E = root.LCE, LCS = root.LCS;
  function $(id) { return document.getElementById(id); }

  // night: the night that was asked for (0 from Settings). back(): where Back goes
  UI.showGate = function (night, back) {
    var buy = E.buyUrl, all = LC.NIGHTS.length - 1;
    var sail = E.unchartedFree() && UI.camp.won(E.freeNights) >= 1; // Uncharted Coast opens with the last free night
    var html = '<div class="modal gate wall">' +
      '<div class="wl-head"><button class="pf-back" id="gt-back" aria-label="Back"><i>\u2039</i></button><h2>' + (night ? 'Night ' + night + ' is part of the full game' : 'Get the full game') + '</h2></div>' +
      '<div class="gt-body">' + UI.ic('who-pip', 'face') + '<div class="gt-text">' +
      '<p>The full game is a download with all ' + all + ' nights. It plays in a browser on your computer, even without the internet.</p>' +
      '<p class="gt-price">It costs <b>' + E.price + '</b> once, with no ads and nothing else to buy.</p>' +
      '<p class="gt-carry">To bring your progress along, copy your code under Back up your progress in Settings, then paste it into the download.</p></div></div>' +
      '<div class="gt-act"><button class="btn alt" id="gt-free">' + (sail ? 'Play Uncharted Coast<small>Free, right here</small>' : 'Play the free nights<small>Nights 1 to ' + E.freeNights + '</small>') + '</button>' +
      '<button class="btn glow" id="gt-buy">Get the full game<small>' + E.price + ' on itch.io</small></button></div>' +
      '<div class="gt-code" hidden><p>Type your unlock code to open every night in this version.</p><input id="gt-in" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="LANT-XXXX-XXXX-XXXX" aria-label="Unlock code">' +
      '<div class="gt-act"><button class="btn alt" id="gt-cancel">Cancel</button><button class="btn" id="gt-go">Unlock</button></div></div>' +
      '<p class="gt-msg" id="gt-msg" role="status"></p>' +
      '<button class="gt-link" id="gt-have">I have an unlock code</button></div>';
    UI.card(html);
    var card = $('gt-msg').parentNode;
    function say(t, bad) { var m = $('gt-msg'); m.textContent = t; m.classList.toggle('bad', !!bad); }
    function coding(on) { card.classList.toggle('coding', on); card.querySelector('.gt-code').hidden = !on; say(''); }
    UI.track('paywall_seen', { night: night || 0, from: night ? 'night' : 'settings' });
    var leave = function (ev) { UI.go(ev, back || function () { UI.showNights(); }); };
    UI.on('#gt-back', leave);
    UI.on('#gt-free', function (ev) {
      if (!sail) { UI.go(ev, function () { UI.showNights(); }); return; }
      LCS.data.seen.uncharted = true; LCS.save();
      UI.go(ev, function () { UI.showUncharted(); });
    });
    UI.on('#gt-buy', function () {
      UI.track('buy_click', { night: night || 0 });
      if (!buy) { say('The store page is not set up yet.'); return; }
      try { root.open(buy, '_blank', 'noopener'); } catch (e) { root.location.href = buy; }
      say('Opening the store page. If nothing opens, go to ' + buy.replace(/^https?:\/\//, '') + ' on your computer.');
    });
    UI.on('#gt-have', function () { coding(true); $('gt-in').focus(); });
    UI.on('#gt-cancel', function () { $('gt-in').blur(); coding(false); });
    function go(ev) {
      var r = E.redeem($('gt-in').value);
      if (r.ok) {
        UI.track('purchase', { via: 'code', night: night || 0 });
        say('Thank you! The whole coast is open now.');
        setTimeout(function () { UI.go(null, function () { UI.showNights(); }); }, 900);
      } else {
        UI.track('unlock_fail', { why: r.why });
        say(r.why === 'empty' ? 'Type your unlock code first.' : r.why === 'short' ? 'That code looks too short. It has twelve letters and numbers after LANT.' : 'That isn\'t a code this game knows. Check each letter and number, then try again.', true);
      }
    }
    UI.on('#gt-go', go);
    $('gt-in').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(ev); if (ev.keyCode !== 27) ev.stopPropagation(); }); // Esc goes on to the card's Back (ui.js)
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
