/* Lantern Coast - campaign screens: night select, unlock reveal card, Keeper's Log. */
(function (root) {
  'use strict';
  var LC = root.LC, LCS = root.LCS, LCA = root.LCA, UI = root.LCUI, Camp = UI.camp, App = root.App;
  function $(id) { return document.getElementById(id); }
  var ic = UI.ic;

  // ---- what each night reward is, as the player reads it ----
  function rewardInfo(rw) {
    switch (rw.kind) {
      case 'tower':
        var def = LC.TOWER_DEFS[rw.id];
        return { art: 'tower-' + rw.id, name: def.name, line: def.blurb, tag: 'New tower', short: def.name };
      case 'lens':
        return { art: 'ui-beam', name: 'Lighthouse Lens', line: 'Upgrade the beam with shells: stronger, wider, and finally it aims itself.', tag: 'New upgrade', short: 'Lens' };
      case 'mode':
        return { art: 'ui-daily', name: 'Daily Tide', line: 'A fresh seeded challenge every day with two rule twists, and a result you can share.', tag: 'New mode', short: 'Daily Tide' };
      case 'pearls':
        return { art: null, name: '+' + rw.n + ' pearls', line: 'A haul of pearls washed ashore. Rebuild the village for permanent perks.', tag: 'Reward', short: '+' + rw.n + ' pearls' };
      case 'lamp':
        return { art: 'ui-beam', name: 'Moonlight Lamp', line: 'Your lighthouse now shines a cool silver-blue beam. Purely for looks, and yours to keep.', tag: 'Lamp colour', short: 'Moonlight lamp' };
      case 'storm':
        return { art: 'ui-tide-high', name: 'Storm Tide', line: 'The Long Night again, with faster fog and a late surge. For keepers who want a real fight.', tag: 'New mode', short: 'Storm Tide' };
    }
    return { art: null, name: '?', line: '', tag: '', short: '?' };
  }
  UI.rewardInfo = rewardInfo;
  function artHtml(info, cls) {
    return info.art ? ic(info.art, cls) : '<span class="pearl big ' + (cls || '') + '"></span>';
  }
  function tideNote(N) {
    if (!N.tides) return '';
    var turns = 0; for (var i = 1; i < N.tides.length; i++) if (N.tides.charAt(i) !== N.tides.charAt(i - 1)) turns++;
    return turns ? 'Tide turns ' + (turns === 1 ? 'once' : turns + 'x') : '';
  }

  // ---------- night select ----------
  var BOOK = '<svg viewBox="0 0 24 24" class="bk"><path d="M4 4.5h6.5a2 2 0 0 1 1.5.7 2 2 0 0 1 1.5-.7H20v14h-6.5a2 2 0 0 0-1.5.8 2 2 0 0 0-1.5-.8H4z" fill="#FFD98A" stroke="#0A1226" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 5.4v13" stroke="#0A1226" stroke-width="1.8"/></svg>';
  var LOCK = '<svg class="lk" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" fill="#FFD98A" stroke="#0A1226" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#FFD98A" stroke-width="2.5"/></svg>';
  function miniStars(n) {
    var h = '';
    for (var i = 1; i <= 3; i++) h += '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.8-4.8 4.6 1.2 6.5L12 17.2 6.1 20.4l1.2-6.5L2.5 9.3l6.6-.8z" fill="' + (i <= n ? '#FFD25A' : '#27345a') + '" stroke="#0A1226" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    return '<span class="ms">' + h + '</span>';
  }

  // Daily Tide streak and the last seven days
  function dailyCal() {
    if (!Camp.daily()) return '';
    var dots = '', k, st = UI.streak();
    for (k = -6; k <= 0; k++) dots += '<i class="' + (UI.dailyDone(k) ? 'on' : '') + (k === 0 ? ' today' : '') + '"></i>';
    return '<div class="dcal"><span>' + (st ? '<b>' + st + '</b>-day streak' : 'Daily streak') + '</span><span class="dots">' + dots + '</span></div>';
  }
  // difficulty per night: tap the chip on a night card to cycle Calm, Normal, Stormy (saved)
  function diffOf(n) { var d = LCS.data.diff; return (d && d[n]) || 'normal'; }
  function diffName(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  UI.showNights = function (back) {
    var d = LCS.data, next = Camp.next(), html = '', n, N, LAST = LC.NIGHTS.length - 1, curMap = '';
    var tot = Camp.stars();
    html += '<div class="ns"><div class="ns-top">' + (back ? '<button class="bk-btn" id="ns-back" aria-label="Back">&lsaquo;</button>' : '<span class="moon"></span>') +
      '<div class="tt"><h1>Lantern Coast</h1><small>' + UI.nextGoal() + ' \u00B7 <b>' + tot + '</b>/' + (LAST * 3) + '\u2605</small></div>' +
      '<div class="pearls sm"><span class="pearl"></span><span>' + d.pearls + '</span></div></div>';
    html += '<div class="ns-list" id="ns-list"><div class="trail" id="tr"></div><div class="trail lit" id="trl"></div>';
    for (n = 1; n <= LAST; n++) {
      N = LC.NIGHTS[n];
      if ((N.map || 'harbor') !== curMap) {
        curMap = N.map || 'harbor'; var M = LC.MAPS[curMap];
        html += '<div class="mh"><span>' + M.name + '</span><small>Nights ' + n + '\u2013' + (curMap === 'harbor' ? 12 : n + 7) + '</small></div>';
      }
      var won = Camp.won(n), open = Camp.unlocked(n), isNext = open && !won && n === next;
      var rw = rewardInfo(N.reward);
      html += '<button class="nc' + (won ? ' won' : '') + (isNext ? ' next' : '') + (!open ? ' lock' : '') + (n === 12 ? ' long' : '') + '" data-n="' + n + '">' +
        '<span class="node"><b>' + n + '</b>' + (open ? '' : LOCK) + '</span>' +
        '<span class="nb"><span class="nn">' + N.name + '</span><span class="nsb">' + N.sub + '</span>' +
        (open && won < 3 ? '<span class="chl">\u2605 ' + LC.challengeText(n) + '</span>' : '') + '<span class="nmeta"><i>' + N.total + ' waves</i>' + (open && n !== 12 ? '<i class="dif ' + diffOf(n) + '" data-n="' + n + '">' + diffName(diffOf(n)) + '</i>' : '') + (tideNote(N) ? '<i class="tdn">' + tideNote(N) + '</i>' : '') + (won ? miniStars(won) : '') + '</span></span>' +
        '<span class="rw' + (won ? ' got' : '') + '">' + (won ? '<span class="rwa">' + artHtml(rw) + '</span><em>' + rw.short + '</em>' : '<span class="rwa q"><b>?</b></span><em>Win to reveal</em>') + '</span>' +
        (isNext ? '<span class="go">Play</span>' : '') + '</button>';
    }
    html += '</div>';
    var lg = Camp.logCount();
    html += '<div class="ns-foot"><div id="ns-msg"></div>' + dailyCal() + '<div class="modes">' +
      modeBtn('m-storm', 'ui-tide-high', 'Storm Tide', Camp.storm() ? 'best ' + (d.stormStars || 0) + '/3' : 'Win night 12', Camp.storm()) +
      modeBtn('m-daily', 'ui-daily', 'Daily Tide', Camp.daily() ? 'new today' : 'Win night 3', Camp.daily()) +
      '</div><div class="modes">' +
      modeBtn('m-endless', 'ui-wave', 'Endless', Camp.storm() ? LC.MAPS[endMap()].name + ' \u00B7 best ' + (d.endlessBest || 0) : 'Win night 12', Camp.storm()) +
      modeBtn('m-weekly', 'ui-daily', 'Weekly Tide', Camp.daily() ? (UI.weeklyDone() ? 'resets in ' + UI.weekLeft() : 'new this week') : 'Win night 3', Camp.daily()) +
      '</div><div class="row2"><button class="btn alt sm" id="ns-vil">' + ic('decor-house') + 'Village</button><button class="btn alt sm" id="ns-log">' + BOOK + 'Keeper\'s Log<small>' + lg.have + '/' + lg.all + '</small></button></div></div></div>';
    UI.overlay(html, 'full');
    var list = $('ns-list');
    var cards = list.querySelectorAll('.nc'), first = cards[0], lastC = cards[cards.length - 1];
    var card = list.querySelector('.nc[data-n="' + next + '"]');
    $('tr').style.top = (first.offsetTop + 44) + 'px'; $('tr').style.height = (lastC.offsetTop - first.offsetTop) + 'px';
    $('trl').style.top = (first.offsetTop + 44) + 'px'; $('trl').style.height = Math.max(0, (card ? card.offsetTop : lastC.offsetTop) - first.offsetTop) + 'px';
    if (card) list.scrollTop = Math.max(0, card.offsetTop - list.clientHeight / 2 + card.offsetHeight / 2);
    var msgT = 0;
    function msg(t) { var m = $('ns-msg'); m.textContent = t; m.classList.add('show'); clearTimeout(msgT); msgT = setTimeout(function () { m.classList.remove('show'); }, 2200); }
    Array.prototype.forEach.call(list.querySelectorAll('.dif'), function (chip) {
      chip.addEventListener('click', function (ev) {
        ev.stopPropagation(); ev.preventDefault();
        var n = +chip.getAttribute('data-n'), L = ['normal', 'calm', 'stormy'], nx = L[(L.indexOf(diffOf(n)) + 1) % L.length];
        var d = LCS.data; d.diff = d.diff || {}; if (nx === 'normal') delete d.diff[n]; else d.diff[n] = nx; LCS.save();
        chip.className = 'dif ' + nx; chip.textContent = diffName(nx); LCA.play('tap');
        msg(nx === 'calm' ? 'Calm: gentler fog, no extra stars' : nx === 'stormy' ? 'Stormy: tougher fog, +25% pearls' : 'Normal');
      });
    });
    Array.prototype.forEach.call(list.querySelectorAll('.nc'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var k = +b.getAttribute('data-n'); LCA.unlock(); LCA.play('tap');
        if (!Camp.unlocked(k)) { msg('Win Night ' + (k - 1) + ' to open this night'); return; }
        UI.startRun('night', k);
      });
    });
    UI.on('#m-storm', function () { if (Camp.storm()) UI.startRun('storm', 12); else msg('Win The Long Night to unlock Storm Tide'); });
    var eb = $('m-endless');
    if (Camp.storm() && endMaps().length > 1) { var chip = document.createElement('i'); chip.className = 'mapchip'; chip.textContent = '\u21BB'; chip.setAttribute('aria-label', 'Change coast'); eb.appendChild(chip); }
    UI.on('#m-endless', function (ev) {
      if (!Camp.storm()) { msg('Win The Long Night to unlock Endless'); return; }
      if (ev.target.closest && ev.target.closest('.mapchip')) {
        var m = endMaps(); LCS.data.endlessMap = m[(m.indexOf(endMap()) + 1) % m.length]; LCS.save();
        eb.querySelector('small').textContent = LC.MAPS[endMap()].name + ' \u00B7 best ' + (LCS.data.endlessBest || 0); return;
      }
      UI.startRun('endless', 0, { map: endMap() });
    });
    UI.on('#m-weekly', function () { if (Camp.daily()) UI.startRun('weekly'); else msg('Win Night 3 to unlock the Weekly Tide'); });
    UI.on('#m-daily', function () { if (Camp.daily()) UI.startRun('daily'); else msg('Win Night 3 to unlock the Daily Tide'); });
    UI.on('#ns-vil', function () { UI.showVillage(function () { UI.showNights(back); }); });
    UI.on('#ns-log', function () { UI.showLog(function () { UI.showNights(back); }); });
    UI.on('#ns-back', function () { if (back) back(); });
  };
  // Endless runs on a coast you have reached (its first night is open); tap the map chip to change coast
  function endMaps() { var out = ['harbor']; if (Camp.unlocked(13)) out.push('kelp'); if (Camp.unlocked(21)) out.push('ice'); return out; }
  function endMap() { var m = endMaps(), c = LCS.data.endlessMap; return m.indexOf(c) >= 0 ? c : 'harbor'; }
  function modeBtn(id, art, name, sub, ok) {
    return '<button class="mode' + (ok ? '' : ' lock') + '" id="' + id + '">' + ic(art) + '<b>' + name + '</b><small>' + sub + '</small></button>';
  }

  // ---------- unlock reveal ----------
  UI.showReveal = function (G, r) {
    var n = G.night, N = LC.NIGHTS[n], rw = N.reward, info = rewardInfo(rw), d = LCS.data;
    var spark = '';
    for (var i = 0; i < 10; i++) spark += '<i style="--a:' + (i * 36) + 'deg;--d:' + (0.35 + (i % 4) * 0.12).toFixed(2) + 's;--r:' + (84 + (i % 3) * 14) + 'px"></i>';
    var html = '<div class="reveal"><div class="rv-head"><span>Night ' + n + ' cleared</span><div class="stars sm">' + UI.starsHtml(r.stars) + '</div>' +
      '<small>' + N.name + ' \u00B7 +' + r.pearls + (G.bonusPearls ? ' +' + G.bonusPearls + ' bonus' : '') + ' pearls \u00B7 ' + r.lives + ' lives left</small></div>' +
      '<div class="rv-tag">' + info.tag + '</div>' +
      '<div class="rv-art"><div class="rays"></div><div class="halo"></div><div class="sparks">' + spark + '</div>' + artHtml(info, 'art') + '</div>' +
      '<h2>' + info.name + '</h2><p class="what">' + info.line + '</p>';
    var primary, act;
    if (rw.kind === 'tower' || rw.kind === 'lens') { primary = 'Try it next night'; act = function () { UI.startRun('night', n + 1); }; }
    else if (rw.kind === 'mode' && rw.id === 'daily') { primary = 'Play Daily Tide'; act = function () { UI.startRun('daily'); }; }
    else if (rw.kind === 'storm') { primary = 'Try Storm Tide'; act = function () { UI.startRun('storm', 12); }; }
    else { var lastN = LC.NIGHTS.length - 1; primary = n < lastN ? 'Next night' : 'Night select'; act = function () { if (n < lastN) UI.startRun('night', n + 1); else UI.showNights(); }; }
    html += '<button class="btn glow" id="rv-go">' + primary + '</button><button class="btn alt" id="rv-nights">Night select</button><button class="btn alt" id="rv-share">Share</button>' + UI.dailyNote(n) + UI.homeTipHtml() + '</div>';
    UI.overlay(html, 'reveal-bg');
    UI.track('unlock_seen', { night: n, kind: rw.kind, id: rw.id || rw.type || '', stars: r.stars });
    LCA.play('reveal');
    UI.on('#rv-go', act);
    UI.on('#rv-nights', function () { UI.showNights(); });
    UI.on('#rv-share', function () { UI.share(G, r, $('rv-share')); });
  };

  // ---------- save code (export / import) ----------
  UI.showSaveCode = function (back) {
    var html = '<div class="modal sc"><h2>Save code</h2><p class="sub">Your whole save as one line of text. Copy it to keep a backup, or paste it on another phone or browser to continue there.</p>' +
      '<textarea class="share" id="sc-out" readonly rows="3"></textarea><button class="btn alt" id="sc-copy">Copy my code</button>' +
      '<p class="sub" style="margin-top:14px">Restore from a code</p><textarea class="share" id="sc-in" rows="3" placeholder="Paste a code that starts with LC1."></textarea>' +
      '<div class="scmsg" id="sc-msg"></div><button class="btn alt" id="sc-go">Restore</button><button class="btn dim" id="sc-back">Back</button></div>';
    UI.overlay(html);
    var out = $('sc-out'), msg = $('sc-msg');
    out.value = LCS.exportCode();
    function say(t, bad) { msg.textContent = t; msg.className = 'scmsg' + (bad ? ' bad' : ''); }
    UI.on('#sc-copy', function () {
      out.focus(); out.select(); try { out.setSelectionRange(0, 99999); } catch (e) { /* ignore */ }
      var ok = false;
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(out.value).then(function () { say('Copied.'); }, function () { say('Select the text above and copy it.'); }); ok = true; } } catch (e) { ok = false; }
      if (!ok) say('Select the text above and copy it.');
    });
    var armed = false;
    UI.on('#sc-go', function () {
      var v = $('sc-in').value;
      if (!v.trim()) { say('Paste a save code first.', true); return; }
      if (!armed) { armed = true; $('sc-go').textContent = 'Tap again: replaces this save'; say('Restoring replaces the progress on this device.'); return; }
      var res = LCS.importCode(v);
      if (!res.ok) { armed = false; $('sc-go').textContent = 'Restore'; say(res.error, true); return; }
      say('Restored. Loading...');
      setTimeout(function () { try { root.location.reload(); } catch (e) { UI.boot(); } }, 500);
    });
    UI.on('#sc-back', function () { if (back) back(); else UI.closeOverlay(); });
  };

  // ---------- Keeper's Log ----------
  UI.showLog = function (back) {
    var sel = null;
    function entries() {
      var out = [];
      LC.TOWER_ORDER.forEach(function (t) {
        var def = LC.TOWER_DEFS[t], ok = Camp.tower(t), un = Camp.unlockNight(t);
        out.push({ kind: 'tower', id: t, art: 'tower-' + t, ok: ok, name: def.name, desc: def.blurb, tip: def.tip, hint: un ? 'Win Night ' + un + ' to discover it.' : '' });
      });
      LC.ENEMY_ORDER.forEach(function (t) {
        var def = LC.ENEMY_DEFS[t], ok = Camp.enemy(t);
        out.push({ kind: 'enemy', id: t, art: 'enemy-' + t, ok: ok, name: def.name, desc: def.desc, tip: def.tip, hint: 'Meet it on a night to discover it.' });
      });
      return out;
    }
    var all = entries();
    function render() {
      var lg = Camp.logCount(), h = '<div class="log"><div class="log-top"><button class="bk-btn" id="lg-back" aria-label="Back">&lsaquo;</button><div class="tt"><h1>Keeper\'s Log</h1><small>' + lg.have + ' of ' + lg.all + ' discovered</small></div></div><div class="log-body">';
      ['tower', 'enemy'].forEach(function (k) {
        h += '<h3>' + (k === 'tower' ? 'Defenders' : 'Fog') + '</h3><div class="grid">';
        all.filter(function (e) { return e.kind === k; }).forEach(function (e) {
          var on = sel && sel.kind === e.kind && sel.id === e.id;
          h += '<button class="lc' + (e.ok ? '' : ' unk') + (on ? ' on' : '') + '" data-k="' + e.kind + '" data-i="' + e.id + '"><span class="la">' + ic(e.art, e.ok ? '' : 'sil') + (e.ok ? '' : '<b>?</b>') + '</span><span class="ln">' + (e.ok ? e.name : '???') + '</span></button>';
        });
        h += '</div>';
      });
      h += '</div><div class="log-detail">';
      if (!sel) h += '<p class="empty">Tap an entry to read it.</p>';
      else if (!sel.ok) h += '<div class="ld-art"><span class="la unk">' + ic(sel.art, 'sil') + '<b>?</b></span></div><div class="ld-tx"><div class="tn">Undiscovered</div><div class="td">' + sel.hint + '</div></div>';
      else h += '<div class="ld-art">' + ic(sel.art) + '</div><div class="ld-tx"><div class="tn">' + sel.name + '</div><div class="td">' + sel.desc + '</div><div class="tip"><b>Tip</b> ' + sel.tip + '</div></div>';
      h += '</div></div>';
      UI.overlay(h, 'full');
      var body = document.querySelector('.log-body'); if (body && render.scroll) body.scrollTop = render.scroll;
      Array.prototype.forEach.call(document.querySelectorAll('#overlay .lc'), function (b) {
        b.addEventListener('click', function (ev) {
          ev.stopPropagation(); LCA.play('tap');
          var kind = b.getAttribute('data-k'), id = b.getAttribute('data-i');
          render.scroll = document.querySelector('.log-body').scrollTop;
          sel = all.filter(function (e) { return e.kind === kind && e.id === id; })[0];
          render();
        });
      });
      UI.on('#lg-back', function () { if (back) back(); else UI.closeOverlay(); });
    }
    sel = all.filter(function (e) { return e.ok; }).pop() || all[0];
    render();
  };
})(window);
