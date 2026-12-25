/* Lantern Coast - Uncharted Coast screens: the way in, the finds (cards), the chips, and the end of a run. */
(function (root) {
  'use strict';
  var LC = root.LC, UN = LC.UN, LCS = root.LCS, LCA = root.LCA, UI = root.LCUI, App = root.App;
  function $(id) { return document.getElementById(id); }
  var ic = UI.ic;
  function save() { var d = LCS.data; return d.uncharted || (d.uncharted = { best: 0, runs: 0, last: '' }); }
  function running(G) { return G && G.un && !G.paid && G.wave > 0 && G.phase !== 'victory' && G.phase !== 'defeat'; }
  function plural(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }
  var ARM = 550; // ms before a card or a gold button on a popped-up screen takes a tap, so a tap meant for the fog doesn't pick it
  function armed(sel, fn) {
    var at = performance.now();
    UI.on(sel, function (ev) { if (ev && ev.isTrusted && performance.now() - at < ARM) return; LCA.unlock(); fn(ev); });
  }

  // ---------- towers, links, sharing ----------
  UI.unchartedTowers = function () { return UN.towersFor(LC.TOWER_ORDER.filter(function (t) { return UI.camp.tower(t); })); };
  function link(code) {
    var base = root.LC_CONFIG && root.LC_CONFIG.siteUrl;
    if (!base && /^https?:$/.test(root.location.protocol)) base = root.location.origin + root.location.pathname;
    return base ? base + '?coast=' + code : '';
  }
  function share(G, btn, ta) {
    var text = UN.shareText(G, link(G.un.code));
    function said(m) { btn.textContent = m; }
    function byHand() { ta.style.display = 'block'; ta.value = text; ta.focus(); ta.select(); said('Copy the text below'); }
    function copy() {
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { said('Copied, now send it'); }, byHand); return; } } catch (e) { /* fall through */ }
      byHand();
    }
    UI.track('share', { kind: 'uncharted', method: navigator.share ? 'sheet' : 'copy' });
    if (navigator.share) navigator.share({ title: 'Lantern Coast', text: text }).then(function () { said('Shared'); }, function (e) { if (!e || e.name !== 'AbortError') copy(); });
    else copy();
  }
  function sail(seed) { UI.startRun('uncharted', 0, { seed: seed }); }
  function newSeed() { var a = new Uint32Array(1); try { root.crypto.getRandomValues(a); } catch (e) { a[0] = (Math.random() * 4294967296) >>> 0; } return (a[0] ^ (Date.now() & 0xffff)) >>> 2; }

  // ---------- the way in ----------
  // from the map's button; `code` comes from a friend's link
  UI.showUncharted = function (code) {
    var u = save(), friend = code && UN.seedOf(code) !== null ? UN.codeOf(UN.seedOf(code)) : '';
    var mid = running(App.G) ? App.G : null;
    var html = '<div class="modal un-in"><button class="pf-back un-back" id="un-back" aria-label="Back"><i>\u2039</i></button><h2>Uncharted Coast</h2>' +
      '<p class="sub">Each trip finds a coast that isn\'t on any chart. Hold it for ' + UN.WAVES + ' waves, and pick up finds along the way that build on each other.</p>' +
      '<p class="sub un-best">' + (u.best ? 'Your best so far is ' + plural(u.best, 'wave') + '.' : 'You haven\'t held a wave out here yet.') + '</p>';
    if (mid) html += '<button class="btn" id="un-res">Back to your coast<small>' + mid.un.code + ', wave ' + mid.wave + '</small></button>';
    if (friend) html += '<button class="btn" id="un-friend">Sail to your friend\'s coast<small>' + friend + '</small></button>';
    html += '<button class="btn' + (mid || friend ? ' alt' : '') + '" id="un-new">Sail to a new coast</button>';
    html += '<div class="row2">' + (u.last && u.last !== friend ? '<button class="btn alt" id="un-last">Try ' + u.last + ' again</button>' : '') + '<button class="btn alt" id="un-type">I have a code</button></div>';
    html += '<div class="un-code" hidden><input id="un-in" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Six letters or numbers" aria-label="Coast code"><button class="btn" id="un-go">Sail there</button></div><p class="sub un-msg" id="un-msg" role="status"></p></div>';
    UI.overlay(html);
    var back = function () { if (mid) { UI.showNights(UI.showMenu); } else UI.showNights(); };
    UI.on('#un-back', back);
    UI.on('#un-res', function () { App.ui.paused = false; UI.closeOverlay(); });
    armed('#un-new', function () { sail(newSeed()); });
    armed('#un-friend', function () { u.friend = ''; LCS.save(); sail(UN.seedOf(friend)); });
    armed('#un-last', function () { sail(UN.seedOf(u.last)); });
    UI.on('#un-type', function () { var box = $('overlay').querySelector('.un-code'); box.hidden = false; $('un-type').hidden = true; $('un-in').focus(); });
    function go() { var s = UN.seedOf($('un-in').value); if (s === null) { $('un-msg').textContent = 'A coast code has six letters or numbers, like ' + UN.codeOf(123456789) + '.'; return; } sail(s); }
    UI.on('#un-go', go);
    $('un-in').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(); ev.stopPropagation(); });
  };
  // a friend's link: ?coast=CODE
  UI.unchartedLink = function () {
    var m = /[?&]coast=([A-Za-z0-9]{6})\b/.exec(root.location.search || ''), u = save();
    if (m && UN.seedOf(m[1]) !== null) { u.friend = m[1].toUpperCase(); LCS.save(); }
    if (!u.friend || UI.camp.won(4) < 1) return;
    UI.showUncharted(u.friend);
  };

  // ---------- finds ----------
  function famHeld(G, fam) { return G.un.list.filter(function (id) { return UN.CARDS[id].fam === fam; }); }
  function cardArt(c) { return '<span class="un-art">' + ic(c.art) + '</span>'; }
  function chipsHtml(G) {
    return G.un.list.map(function (id) { var c = UN.CARDS[id]; return '<button class="un-chip" data-id="' + id + '" style="--fam:' + UN.FAMILIES[c.fam].color + '" aria-label="' + c.name + ': ' + c.desc.replace(/"/g, '') + '">' + ic(c.art) + '</button>'; }).join('');
  }
  function showFinds() {
    var G = App.G; if (!G || !G.offer || !G.offer.un) return;
    var first = !G.un.list.length;
    var html = '<div class="modal br un-pick"><h2>You found something</h2><p class="sub">' + (first ? 'Keep one. It lasts the whole run, and finds of the same color work well together.' : 'Keep one. It lasts the rest of the run.') + '</p><div class="brs">';
    G.offer.cards.forEach(function (q, i) {
      var c = UN.CARDS[q.id], f = UN.FAMILIES[c.fam], mine = famHeld(G, c.fam);
      var note = mine.length ? 'Goes with your ' + (mine.length === 1 ? UN.CARDS[mine[0]].name : mine.length + ' ' + f.name + ' finds') : c.kind === 'rare' ? 'Rare. It changes how you play.' : f.line;
      html += '<button class="brb pick un-card ' + c.kind + '" data-i="' + i + '" style="--fam:' + f.color + '">' + cardArt(c) + '<b>' + c.name + '</b><em>' + f.name + (c.kind === 'rare' ? ' \u00B7 rare' : '') + '</em><span>' + c.desc + '</span><small>' + note + '</small></button>';
    });
    html += '</div><div class="un-foot">' + (G.un.list.length ? '<div class="un-chips">' + chipsHtml(G) + '</div>' : '') +
      (G.un.rerolls > 0 ? '<button class="btn alt" id="un-re">Look again<small>once a run</small></button>' : '') + '</div><p class="sub un-read" id="un-read" hidden></p></div>';
    UI.overlay(html, 'finds');
    var at = performance.now();
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-i]'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (ev.isTrusted && performance.now() - at < ARM) return;
        var i = +b.getAttribute('data-i'), id = UN.pickCard(G, i);
        if (!id) return;
        UI.track('flotsam', { id: 'un_' + id, night: 0 });
        UI.closeOverlay(); UI.toast(UN.CARDS[id].name + ' is yours. ' + UN.CARDS[id].desc, 'tide', 3200);
      });
    });
    readChips($('un-read'));
    armed('#un-re', function () { if (UN.redeal(G)) { LCA.play('tap'); showFinds(); } });
  }
  function readChips(out) {
    Array.prototype.forEach.call($('overlay').querySelectorAll('.un-chip'), function (b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); var c = UN.CARDS[b.getAttribute('data-id')]; out.hidden = false; out.innerHTML = '<b>' + c.name + '.</b> ' + c.desc; LCA.play('tap'); });
    });
  }
  // everything you're holding, opened from a chip on the board
  function showHeld(sel) {
    var G = App.G, was = App.ui.paused; App.ui.paused = true;
    var html = '<div class="modal un-held"><h2>Your finds</h2><div class="un-list">' + G.un.list.map(function (id) {
      var c = UN.CARDS[id], f = UN.FAMILIES[c.fam];
      return '<div class="un-row' + (id === sel ? ' on' : '') + '" style="--fam:' + f.color + '">' + cardArt(c) + '<div><b>' + c.name + '</b><em>' + f.name + '</em><p>' + c.desc + '</p></div></div>';
    }).join('') + '</div><button class="btn" id="un-close">Back to the coast</button></div>';
    UI.overlay(html);
    var row = $('overlay').querySelector('.un-row.on'); if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    UI.on('#un-close', function () { App.ui.paused = was; UI.closeOverlay(); });
  }

  // ---------- on the board ----------
  var shown = '', offerAt = 0;
  // called every frame while a run is up
  UI.unchartedTick = function (G) {
    var key = G.un.code + ':' + G.un.list.join(',');
    var box = $('held');
    if (key !== shown || !box.firstChild && G.un.list.length) {
      shown = key; box.classList.add('un'); box.innerHTML = chipsHtml(G);
      Array.prototype.forEach.call(box.querySelectorAll('.un-chip'), function (b) { b.addEventListener('click', function (ev) { ev.stopPropagation(); LCA.unlock(); LCA.play('tap'); showHeld(b.getAttribute('data-id')); }); });
    }
    // the finds come up once any banner or tip has been read; a pause menu opened first doesn't lose them
    if (G.offer && G.offer.un && !App.ui.overlayOpen && !App.ui.paused) {
      var bb = $('bubble');
      if (!offerAt) offerAt = performance.now();
      else if (performance.now() - offerAt > 700 && !(bb && bb.classList.contains('show') && performance.now() - offerAt < 12000)) { offerAt = 0; LCA.play('reveal'); showFinds(); }
    } else offerAt = 0;
  };
  UI.unchartedClear = function () { shown = ''; offerAt = 0; var box = $('held'); box.classList.remove('un'); box.innerHTML = ''; };
  UI.unchartedEvent = function (e, G) {
    if (e.k === 'clear') { var u = save(); if (G.wavesCleared > u.best) { u.best = G.wavesCleared; G.newBest = true; LCS.save(); } }
    else if (e.k === 'boom') LCA.play('burst');
  };
  UI.unchartedStart = function (G) {
    var u = save(); u.last = G.un.code; u.runs++; G.bestBefore = u.best; LCS.save();
    UI.unchartedClear();
    UI.track('uncharted_start', { code: G.un.code });
    UI.toast('Uncharted Coast ' + G.un.code + '. ' + UN.LOOK_NAMES[G.un.look] + ', ' + UN.WAVES + ' waves.', 'tide two', 3600);
  };

  // ---------- the end of a run ----------
  function pay(G) {
    if (G.paid) return;
    G.paid = true;
    var d = LCS.data, u = save(), r = LC.result(G);
    d.pearls += r.pearls; d.runs = (d.runs || 0) + 1; G.pearlsWon = r.pearls;
    if (r.waves > u.best) u.best = r.waves;
    G.newBest = r.waves > (G.bestBefore || 0);
    LCS.save();
    UI.track('uncharted_end', { code: G.un.code, waves: r.waves, lives: r.lives, secs: Math.round(G.t), finds: G.un.list.join(',') });
  }
  // the fifteenth wave is down: carry on, or bank it
  function showHeldIt(G) {
    var html = '<div class="modal un-won"><h2>You held the coast!</h2><p class="sub">All ' + UN.WAVES + ' waves broke against your lights, with ' + (G.lives === 1 ? '1 life' : G.lives + ' lives') + ' to spare.</p>' +
      '<p class="sub">Keep going and the fog gets tougher every wave. Your score is how many waves you last.</p>' +
      '<button class="btn" id="un-keep">Keep going<small>from wave ' + (UN.WAVES + 1) + '</small></button><button class="btn alt" id="un-fin">Finish here</button></div>';
    UI.overlay(html);
    armed('#un-keep', function () {
      if (!UN.keepGoing(G)) return;
      document.body.classList.remove('dawn'); UI.closeOverlay(); UI.fillAfter();
      UI.toast('Here comes more fog. See how long you can last.', 'tide two', 3200);
    });
    armed('#un-fin', function () { G.finished = true; UI.unchartedEnd(G); });
  }
  UI.unchartedEnd = function (G) {
    if (G.phase === 'victory' && !G.un.keep && !G.finished) { showHeldIt(G); return; }
    pay(G);
    var u = save(), n = G.wavesCleared, won = n >= UN.WAVES, seed = G.un.seed;
    var html = '<div class="modal res un-end"><div class="rl"><h2' + (won ? '' : ' class="bad"') + '>' + (won ? (G.un.keep ? 'What a night!' : 'You held the coast!') : 'The fog got through') + '</h2>' +
      '<div class="ntag">Uncharted Coast ' + G.un.code + ' \u00B7 ' + UN.LOOK_NAMES[G.un.look] + '</div>' +
      '<div class="stats' + (G.newBest ? ' nb' : '') + '"><span>Waves survived</span><b>' + n + '</b><span>Best</span><b>' + u.best + (G.newBest ? ' <em>new best!</em>' : '') + '</b><span>Lives left</span><b>' + G.lives + '</b><span class="pe">Pearls earned</span><b style="color:#bfeaff">+' + G.pearlsWon + '</b></div>' +
      (G.un.list.length ? '<p class="sub un-mine">Your finds this run. Tap one to read it.</p><div class="un-chips">' + chipsHtml(G) + '</div><p class="sub un-read" id="un-read" hidden></p>' : '<p class="sub">You didn\'t make it to your first find this time. They turn up after every second wave.</p>') +
      '</div><div class="rr"><p class="sub">Send your friend this coast and see who lasts longer.</p>' +
      '<button class="btn" id="un-new">Sail to a new coast</button><div class="row2"><button class="btn alt" id="un-again">Try this coast again</button><button class="btn alt" id="un-share">Share</button></div>' +
      '<textarea class="share" id="un-ta" readonly style="display:none"></textarea><div class="row2"><button class="btn alt" id="un-nights">All nights</button><button class="btn alt" id="un-vil">Village</button></div></div></div>';
    UI.overlay(html);
    readChips($('un-read'));
    armed('#un-new', function () { sail(newSeed()); });
    armed('#un-again', function () { sail(seed); });
    UI.on('#un-share', function () { share(G, $('un-share'), $('un-ta')); });
    UI.on('#un-nights', function () { UI.showNights(); });
    UI.on('#un-vil', function () { UI.showVillage(function () { UI.unchartedEnd(G); }); });
  };
})(window);
