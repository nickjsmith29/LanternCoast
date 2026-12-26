/* Lantern Coast - Uncharted Coast screens: the way in, the finds (cards), the chips, and the end of a run. */
(function (root) {
  'use strict';
  var LC = root.LC, UN = LC.UN, LCS = root.LCS, LCA = root.LCA, UI = root.LCUI, App = root.App;
  function $(id) { return document.getElementById(id); }
  var ic = UI.ic;
  function save() {
    var d = LCS.data, u = d.uncharted || (d.uncharted = { best: 0, runs: 0, last: '' });
    if (!u.met) u.met = {}; if (!u.fam) u.fam = {}; if (!u.charted) u.charted = {};
    return u;
  }
  function open() { return UI.camp.won(4) >= 1; }
  UI.unchartedSaved = function () { return !!save().run; };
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
  // a slow coast is charted a slice at a time behind the change of place, so nothing on screen freezes
  function chart(seed) { return function () { return !!UN.someCoast(seed, 24); }; }
  function sail(seed, ev) { UI.go(ev, function () { UI.startRun('uncharted', 0, { seed: seed }); }, chart(seed)); }
  function newSeed() { var a = new Uint32Array(1); try { root.crypto.getRandomValues(a); } catch (e) { a[0] = (Math.random() * 4294967296) >>> 0; } return (a[0] ^ (Date.now() & 0xffff)) >>> 2; }

  // ---------- the way in ----------
  // from the map's button; `code` comes from a friend's link
  UI.showUncharted = function (code) {
    var u = save(), from = code || u.friend, friend = from && UN.seedOf(from) !== null ? UN.codeOf(UN.seedOf(from)) : '';
    var mid = running(App.G) ? App.G : null, kept = !mid && u.run ? u.run : null;
    var html = '<div class="modal un-in"><button class="pf-back un-back" id="un-back" aria-label="Back"><i>\u2039</i></button><h2>Uncharted Coast</h2>' +
      '<p class="sub">Each trip finds a coast that isn\'t on any chart. Hold it for ' + UN.WAVES + ' waves, and pick up finds along the way that build on each other.</p>' +
      '<p class="sub un-best">' + (u.best ? 'Your best so far is ' + plural(u.best, 'wave') + '.' : 'You haven\'t held a wave out here yet.') + '</p>';
    if (mid) html += '<button class="btn" id="un-res">Back to your coast<small>' + mid.un.code + ', wave ' + mid.wave + '</small></button>';
    if (kept) html += '<button class="btn" id="un-kept">Back to your coast<small>' + UN.codeOf(kept.seed) + (kept.at ? ', after wave ' + kept.at : ', on the first wave') + '</small></button>';
    if (friend) html += '<button class="btn' + (mid || kept ? ' alt' : '') + '" id="un-friend">Sail to your friend\'s coast<small>' + friend + '</small></button>';
    html += '<button class="btn' + (mid || kept || friend ? ' alt' : '') + '" id="un-new">Sail to a new coast</button>';
    html += '<div class="row2">' + (u.last && u.last !== friend ? '<button class="btn alt" id="un-last">Try ' + u.last + ' again</button>' : '') + '<button class="btn alt" id="un-type">I have a code</button></div>';
    html += '<div class="un-code" hidden><input id="un-in" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Six letters or numbers" aria-label="Coast code"><button class="btn" id="un-go">Sail there</button></div><p class="sub un-msg" id="un-msg" role="status"></p></div>';
    UI.overlay(html);
    UI.on('#un-back', function (ev) { UI.go(ev, function () { UI.showNights(mid ? UI.showMenu : undefined); }); });
    UI.on('#un-res', function () { App.ui.paused = false; UI.closeOverlay(); });
    armed('#un-kept', function (ev) { UI.go(ev, function () { resume(kept); }, chart(kept.seed)); });
    armed('#un-new', function (ev) { sail(newSeed(), ev); });
    armed('#un-friend', function (ev) { u.friend = ''; LCS.save(); sail(UN.seedOf(friend), ev); });
    armed('#un-last', function (ev) { sail(UN.seedOf(u.last), ev); });
    UI.on('#un-type', function () { var box = $('overlay').querySelector('.un-code'); box.hidden = false; $('un-type').hidden = true; $('un-in').focus(); });
    function go(ev) { var sd = UN.seedOf($('un-in').value); if (sd === null) { $('un-msg').textContent = 'A coast code has six letters or numbers, like ' + UN.codeOf(123456789) + '.'; return; } sail(sd, ev); }
    UI.on('#un-go', go);
    $('un-in').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(ev); ev.stopPropagation(); });
  };
  function resume(kept) {
    try { UI.startRun('uncharted', 0, { resume: kept }); }
    catch (e) { delete save().run; LCS.save(); UI.showUncharted(); } // a save from an older build that no longer fits
  }
  // the link opened before the mode is: say so kindly, keep the coast, and offer to start playing
  function friendWaits(code) {
    UI.overlay('<div class="modal un-in"><h2>A friend sent you a coast</h2><p class="sub">Uncharted coasts open once you\'ve won Night 4. Your friend\'s coast ' + code + ' is saved for you until then.</p><button class="btn" id="un-start">Start playing</button></div>');
    armed('#un-start', function (ev) { UI.go(ev, function () { if (UI.camp.started()) UI.showNights(); else UI.startRun('night', 1); }); });
  }
  // after a page load: a friend's link (?coast=CODE), or a run that was under way. True when it has put a card up.
  UI.unchartedBoot = function () {
    var m = /[?&]coast=([A-Za-z0-9]{6})\b/.exec(root.location.search || ''), u = save(), linked = m && UN.seedOf(m[1]) !== null;
    if (linked) { u.friend = UN.codeOf(UN.seedOf(m[1])); LCS.save(); }
    if (!open()) { if (linked) { friendWaits(u.friend); return true; } return false; }
    if (linked || u.run || u.friend) { UI.showUncharted(); return true; }
    return false;
  };

  // ---------- finds ----------
  function famHeld(G, fam) { return G.un.list.filter(function (id) { return UN.CARDS[id].fam === fam; }); }
  function cardArt(c) { return '<span class="un-art">' + ic(c.art) + '</span>'; }
  function chipsHtml(G, last) {
    return (last ? G.un.list.slice(-last) : G.un.list).map(function (id) { var c = UN.CARDS[id]; return '<button class="un-chip" data-id="' + id + '" style="--fam:' + UN.FAMILIES[c.fam].color + '" aria-label="' + c.name + ': ' + c.desc.replace(/"/g, '') + '">' + ic(c.art) + '</button>'; }).join('');
  }
  function showFinds() {
    var G = App.G; if (!G || !G.offer || !G.offer.un) return;
    var u = save(); G.offer.cards.forEach(function (q) { u.met[q.id] = 1; }); LCS.save();
    var first = !G.un.list.length;
    var html = '<div class="modal br un-pick"><h2>You found something</h2><p class="sub">' + (first ? 'Keep one. It lasts the whole run, and finds of the same color work well together.' : 'Keep one. It lasts the rest of the run.') + '</p><div class="brs">';
    G.offer.cards.forEach(function (q, i) {
      var c = UN.CARDS[q.id], f = UN.FAMILIES[c.fam], mine = famHeld(G, c.fam);
      var pair = UN.comboWith(G.un.cards, q.id);
      var note = pair ? 'Pairs with your ' + UN.CARDS[pair[0]].name : mine.length ? 'You have ' + plural(mine.length, f.name + ' find') : c.kind === 'rare' ? 'Rare. It changes how you play.' : f.line;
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
        UI.closeOverlay();
        if (!UN.comboWith(G.un.cards, id)) UI.toast(UN.CARDS[id].name + ' is yours. ' + UN.CARDS[id].desc, 'tide', 3200);
      });
    });
    readChips($('un-read'));
    armed('#un-re', function () { if (UN.redeal(G)) { LCA.play('tap'); showFinds(); } });
  }
  // two finds that feed each other: named, with both pictures and a little burst of light
  function celebrate(e) {
    var old = $('un-combo'); if (old) old.remove();
    var el = document.createElement('div'), a = UN.CARDS[e.a], b = UN.CARDS[e.b];
    el.id = 'un-combo'; el.setAttribute('role', 'status');
    var sparks = ''; for (var i = 0; i < 12; i++) sparks += '<i style="--a:' + (i * 30) + 'deg;--r:' + (90 + (i % 3) * 22) + 'px"></i>';
    el.innerHTML = '<div class="uc-card"><div class="uc-sparks">' + sparks + '</div><div class="uc-pair">' + cardArt(a) + '<span class="uc-plus">+</span>' + cardArt(b) + '</div><small>You made a pair</small><b>' + e.name + '</b><p>' + a.name + ' and ' + b.name + ' now work together.</p></div>';
    $('tops').parentNode.appendChild(el);
    LCA.play('reveal'); if (LCA.haptic) LCA.haptic('medium');
    setTimeout(function () { if (el.parentNode) el.remove(); }, 2300);
  }
  UI.unchartedFinds = function () { offerAt = 0; LCA.play('reveal'); showFinds(); };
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
  var shown = '', offerAt = 0, savedKey = '', buyShown = null;
  function chips(box, G) {
    box.classList.add('un');
    box.innerHTML = (UN.canBuy(G) ? '<button class="un-buy">Buy a find<small>' + ic('ui-shell') + UN.price(G) + '</small></button>' : '') + (G.un.list.length > 4 ? '<button class="un-chip un-more" data-id="" aria-label="All ' + G.un.list.length + ' of your finds">+' + (G.un.list.length - 3) + '</button>' + chipsHtml(G, 3) : chipsHtml(G)); // a few pictures, and the rest behind a count
    Array.prototype.forEach.call(box.querySelectorAll('.un-chip'), function (b) { b.addEventListener('click', function (ev) { ev.stopPropagation(); LCA.unlock(); LCA.play('tap'); showHeld(b.getAttribute('data-id')); }); });
    var buy = box.querySelector('.un-buy');
    if (buy) buy.addEventListener('click', function (ev) { ev.stopPropagation(); LCA.unlock(); if (UN.buyFind(G)) LCA.play('mill'); });
  }
  // the run is put away between waves and as each wave starts, so a reload brings it back
  function keepSafe(G) {
    if (G.paid || G.phase === 'defeat' || !G.wave && !G.towers.length) return;
    var k = [G.un.code, G.wave, G.phase, G.un.list.length, G.offer ? G.offer.cards.map(function (c) { return c.id; }).join() : ''];
    if (G.phase !== 'wave') k.push(G.shells, G.towers.map(function (t) { return t.type + t.c + ',' + t.r + t.level; }).join());
    k = k.join('|');
    if (k === savedKey) return;
    savedKey = k;
    var p = UN.pack(G); if (!p) return;
    if (G.phase === 'victory') p.won = true;
    save().run = p; LCS.save();
  }
  // the things a new player hasn't met are each introduced once, when they first matter
  function introduce(G) {
    var seen = LCS.data.seen, bb = $('bubble');
    if (App.ui.overlayOpen || App.ui.paused || G.offer || bb.classList.contains('show') || LCR.sweeping() || document.body.classList.contains('bigon')) return;
    function tip(key, text) { seen[key] = true; LCS.save(); UI.showBubble(text, 'hint'); }
    var next = G.waves[G.wave + 1] || [], coming = function (t) { return next.some(function (g) { return g[0] === t; }); };
    if (!seen['t-lamppost'] && !UI.camp.tower('lamppost') && G.phase === 'prep' && G.wave >= 2 && G.towers.length >= 3) tip('t-lamppost', 'The Lamp Post is yours to use out here. The towers right beside it fire faster.');
    else if (!seen['t-bell'] && !UI.camp.tower('bell') && G.phase === 'prep' && coming('snuffer')) tip('t-bell', 'Snuffers are coming. A Bell Buoy stuns the fog near it and relights any tower they put out.');
    else if (!seen.bellHint && !UI.camp.won(5) && G.phase === 'wave' && G.enemies.length >= 9) { seen['t-stormbell'] = true; tip('bellHint', 'Your Storm Bell is on the left. It stuns every fog at once, so save it for a crowd.'); }
  }
  // called every frame while a run is up
  UI.unchartedTick = function (G) {
    var key = G.un.code + ':' + G.un.list.join(',') + ':' + (UN.canBuy(G) ? UN.price(G) : '');
    var box = $('held');
    if (key !== shown || !box.firstChild && G.un.list.length) { shown = key; chips(box, G); }
    keepSafe(G);
    introduce(G);
    // the finds wait for the tide to finish turning, and for a banner or tip to be read; a pause menu opened first doesn't lose them
    if (G.offer && G.offer.un && !App.ui.overlayOpen && !App.ui.paused && !LCR.sweeping() && !$('un-combo') && !UI.handsBusy()) { // the same patience as the washed-up cards; calling the next wave brings them at once
      if (!offerAt) offerAt = performance.now();
      else if (performance.now() - offerAt > 700) { offerAt = 0; LCA.play('reveal'); showFinds(); }
    } else offerAt = 0;
  };
  UI.unchartedClear = function () { shown = ''; offerAt = 0; savedKey = ''; var box = $('held'), el = $('un-combo'); box.classList.remove('un'); box.innerHTML = ''; if (el) el.remove(); };
  UI.unchartedEvent = function (e, G) {
    if (e.k === 'clear') { var u = save(); u.charted[G.un.code] = Math.max(u.charted[G.un.code] || 0, G.wavesCleared); if (G.wavesCleared > u.best) { u.best = G.wavesCleared; G.newBest = true; } LCS.save(); }
    else if (e.k === 'boom') LCA.play('burst');
    else if (e.k === 'combo') celebrate(e);
    else if (e.k === 'spared') UI.toast('The village can\'t lose any more lives to this wave. Get ready for the next one!', 'warn', 2800);
    else if (e.k === 'twist') { UI.big(e.name + '!'); UI.toast(e.line, 'tide two', 4600); }
    else if (e.k === 'place' || e.k === 'upgrade' || e.k === 'sell') UN.linked(G);
  };
  UI.unchartedStart = function (G, resumed) {
    var u = save(); u.last = G.un.code; G.bestBefore = u.best;
    if (!resumed) { u.runs++; delete u.run; u.charted[G.un.code] = u.charted[G.un.code] || 0; }
    LCS.save();
    UI.unchartedClear();
    if (resumed) {
      if (resumed.won) { G.phase = 'victory'; showHeldIt(G); return; }
      UI.toast('Welcome back. Wave ' + (G.wave + 1) + ' is next on coast ' + G.un.code + '.', 'tide two', 3600); UI.fillAfter();
      return;
    }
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
    delete u.run;
    u.charted[G.un.code] = Math.max(u.charted[G.un.code] || 0, r.waves);
    if (r.won) { var top = null, n = {}; G.un.list.forEach(function (id) { var f = UN.CARDS[id].fam; n[f] = (n[f] || 0) + 1; if (!top || n[f] > n[top]) top = f; }); if (top) u.fam[top] = 1; }
    G.newBest = r.waves > (G.bestBefore || 0);
    LCS.save();
    UI.track('uncharted_end', { code: G.un.code, waves: r.waves, lives: r.lives, secs: Math.round(G.t), finds: G.un.list.join(',') });
  }
  // the fifteenth wave is down: carry on, or bank it
  function showHeldIt(G) {
    var html = '<div class="modal un-won"><h2>You held the coast!</h2><p class="sub">All ' + UN.WAVES + ' waves broke against your lights, with ' + (G.lives === 1 ? '1 life' : G.lives + ' lives') + ' to spare.</p>' +
      '<p class="sub">Keep going and the fog gets much tougher, with something new every three waves. No single wave can take more than ' + UN.WAVE_MOST + ' of your lives. Your score is how many waves you last.</p>' +
      '<button class="btn" id="un-keep">Keep going<small>from wave ' + (UN.WAVES + 1) + '</small></button><button class="btn alt" id="un-fin">Finish here</button></div>';
    UI.overlay(html);
    armed('#un-keep', function () {
      if (!UN.keepGoing(G)) return;
      document.body.classList.remove('dawn'); UI.closeOverlay(); UI.fillAfter();
      UI.toast('Keep going! Every three waves brings something new, and spare shells can buy more finds.', 'tide two', 4600);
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
      (G.un.list.length ? '<p class="sub un-mine">What your finds did</p><div class="un-did">' + G.un.list.map(function (id) { var c = UN.CARDS[id]; return '<div style="--fam:' + UN.FAMILIES[c.fam].color + '">' + ic(c.art) + '<p><b>' + c.name + '</b><span>' + UN.did(G, id) + '</span></p></div>'; }).join('') + '</div>' : '<p class="sub">You didn\'t make it to your first find this time. They turn up after every second wave.</p>') +
      '</div><div class="rr"><p class="sub">Send your friend this coast and see who lasts longer.</p>' +
      '<button class="btn" id="un-new">Sail to a new coast</button><div class="row2"><button class="btn alt" id="un-again">Try this coast again</button><button class="btn alt" id="un-share">Share</button></div>' +
      '<textarea class="share" id="un-ta" readonly style="display:none"></textarea><div class="row2"><button class="btn alt" id="un-nights">All nights</button><button class="btn alt" id="un-vil">Village</button></div></div></div>';
    UI.overlay(html);
    armed('#un-new', function (ev) { sail(newSeed(), ev); });
    armed('#un-again', function (ev) { sail(seed, ev); });
    UI.on('#un-share', function () { share(G, $('un-share'), $('un-ta')); });
    UI.on('#un-nights', function (ev) { UI.go(ev, function () { UI.showNights(); }); });
    UI.on('#un-vil', function (ev) { UI.go(ev, function () { UI.showVillage(function () { UI.unchartedEnd(G); }); }); });
  };

  // ---------- the Keeper's Log page: finds met, families won with, coasts charted ----------
  UI.showFindsLog = function (back) {
    var u = save(), met = UN.CARD_ORDER.filter(function (id) { return u.met[id]; }), coasts = Object.keys(u.charted), wins = coasts.filter(function (c) { return u.charted[c] >= UN.WAVES; }).length;
    var html = '<div class="modal un-log"><button class="pf-back un-back" id="ul-back" aria-label="Back"><i>\u2039</i></button><h2>Uncharted Coast finds</h2><div class="ul-cols"><div class="ul-left">' +
      UN.FAMILY_ORDER.map(function (f) {
        return '<div class="ul-fam" style="--fam:' + UN.FAMILIES[f].color + '"><em>' + UN.FAMILIES[f].name + '</em>' + UN.CARD_ORDER.filter(function (id) { return UN.CARDS[id].fam === f; }).map(function (id) {
          var c = UN.CARDS[id];
          return u.met[id] ? '<button class="un-chip" data-id="' + id + '" style="--fam:' + UN.FAMILIES[f].color + '" aria-label="' + c.name + '">' + ic(c.art) + '</button>' : '<i class="ul-unk">?</i>';
        }).join('') + '</div>';
      }).join('') +
      '</div><div class="ul-right"><p class="sub un-read" id="ul-read">' + (met.length ? 'Tap a find to read it.' : 'The finds you come across are drawn in here.') + '</p>' +
      '<p class="sub">Finds met: <b>' + met.length + ' of ' + UN.CARD_ORDER.length + '</b></p>' +
      '<p class="sub">Coasts charted: <b>' + coasts.length + '</b>' + (wins ? ', and you held ' + wins : '') + '</p>' +
      '<p class="sub">Won with: <b>' + (UN.FAMILY_ORDER.filter(function (f) { return u.fam[f]; }).map(function (f) { return UN.FAMILIES[f].name; }).join(', ') || 'no family yet') + '</b></p></div></div></div>';
    UI.overlay(html, 'full desk');
    readChips($('ul-read'));
    UI.on('#ul-back', function (ev) { UI.go(ev, back); });
  };
})(window);
