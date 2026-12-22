/* Lantern Coast - campaign screens: night select, unlock reveal card, Keeper's Log. */
(function (root) {
  'use strict';
  var LC = root.LC, LCS = root.LCS, LCA = root.LCA, UI = root.LCUI, Camp = UI.camp, App = root.App, Story = root.LCStory;
  function $(id) { return document.getElementById(id); }
  var ic = UI.ic;

  // ---- what each night reward is, as the player reads it ----
  function rewardInfo(rw) {
    switch (rw.kind) {
      case 'tower':
        var def = LC.TOWER_DEFS[rw.id];
        return { art: 'tower-' + rw.id, name: def.name, line: def.blurb + '.', tag: 'New tower', short: def.name };
      case 'lens':
        return { art: 'ui-stormbell', name: 'Storm Bell', line: 'Ring it to stun all the fog, reveal what\'s hiding and relight any towers that went dark. It takes a while to recharge.', tag: 'New ability', short: 'Storm Bell' };
      case 'mode':
        return { art: 'ui-daily', name: 'Daily and Weekly Tide', line: 'A new challenge every day with two twists, and a bigger one every week with three. Share your score with friends.', tag: 'New modes', short: 'Tide modes' };
      case 'pearls':
        return { art: null, name: '+' + rw.n + ' pearls', line: 'Pearls have washed ashore. Spend them in the village on upgrades you keep.', tag: 'Reward', short: '+' + rw.n + ' pearls' };
      case 'lamp':
        return { art: 'ui-moonlamp', name: 'Moonlight Lamp', line: 'Your lighthouse now shines silver-blue. It\'s just for looks, and it\'s yours to keep.', tag: 'New look', short: 'Moonlight lamp' };
      case 'node':
        return { art: 'lens-' + (rw.id === 'k_bell' ? 'bell' : 'lens'), name: LC.KEEPER_TREE.filter(function (k) { return k.id === rw.id; })[0].name, line: 'A free upgrade for your lighthouse: ' + LC.KEEPER_TREE.filter(function (k) { return k.id === rw.id; })[0].desc + '. It\'s yours for good.', tag: 'Keeper upgrade', short: 'Keeper upgrade' };
      case 'storm':
        return { art: 'ui-storm', name: 'Storm Tide', line: 'The Long Night again, but the fog is faster and gets tougher toward the end. For keepers who want a real fight.', tag: 'New mode', short: 'Storm Tide' };
    }
    return { art: null, name: '?', line: '', tag: '', short: '?' };
  }
  UI.rewardInfo = rewardInfo;
  function artHtml(info, cls) {
    return info.art ? ic(info.art, cls) : ic('ui-pearl', 'pearl big ' + (cls || ''));
  }
  function tideNote(N) {
    if (!N.tides) return N.n === 12 ? 'Tide turns 4 times' : '';
    var turns = 0; for (var i = 1; i < N.tides.length; i++) if (N.tides.charAt(i) !== N.tides.charAt(i - 1)) turns++;
    return turns ? 'Tide turns ' + (turns === 1 ? 'once' : turns + ' times') : '';
  }

  // ---------- night select ----------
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
  UI.showNights = function (back) {
    var d = LCS.data, next = Camp.next(), html = '', n, N, LAST = Camp.last(), curMap = '';
    var tot = Camp.stars();
    html += '<div class="ns"><div class="ns-top">' + (back ? '<button class="bk-btn" id="ns-back" aria-label="Back">&lsaquo;</button>' : '<span class="moon"></span>') +
      '<div class="tt"><h1>Lantern Coast</h1><small>' + UI.nextGoal() + '</small><small class="boats"><b>' + tot + '</b>/' + (Camp.last() * 3) + '\u2605 \u00B7 ' + Story.tally(d.campaign.won) + '</small></div>' +
      '<div class="pearls sm">' + ic('ui-pearl', 'pearl') + '<span>' + d.pearls + '</span></div></div>';
    html += '<div class="ns-list" id="ns-list"><div class="trail" id="tr"></div><div class="trail lit" id="trl"></div>';
    for (n = 1; n <= LAST; n++) {
      N = LC.NIGHTS[n];
      var won = Camp.won(n), open = Camp.unlocked(n), isNext = open && !won && n === next;
      var rw = rewardInfo(N.reward);
      if ((N.map || 'harbor') !== curMap) { curMap = N.map || 'harbor'; html += '<div class="mh"><span>' + LC.MAPS[curMap].name + '</span><small>Nights ' + n + '\u2013' + (curMap === 'harbor' ? 12 : n + 7) + '</small></div>'; }
      html += '<button class="nc' + (won ? ' won' : '') + (isNext ? ' next' : '') + (!open ? ' lock' : '') + (n === 12 ? ' long' : '') + '" data-n="' + n + '">' +
        '<span class="node"><b>' + n + '</b>' + (open ? '' : LOCK) + '</span>' +
        '<span class="nb"><span class="nn">' + N.name + '</span><span class="nsb' + (isNext ? ' story' : '') + '">' + (isNext ? Story.before(n) : N.sub) + '</span>' +
        (open && won < 3 ? '<span class="chl">\u2605 ' + LC.challengeText(n) + '</span>' : '') + '<span class="nmeta"><i>' + N.total + ' waves</i>' + (tideNote(N) ? '<i class="tdn">' + tideNote(N) + '</i>' : '') + (won ? miniStars(won) : '') + (won >= 3 || (n === 12 && won && Camp.storm()) ? '<i class="stm' + ((LCS.data.stormWon || {})[n] || (n === 12 && LCS.data.stormWins) ? ' on' : '') + '" data-n="' + n + '" title="Win this night on Storm Tide for a medal">Storm medal</i>' : '') + '</span></span>' +
        '<span class="rw' + (won ? ' got' : '') + '">' + (won ? '<span class="rwa">' + artHtml(rw) + '</span><em>' + rw.short + '</em>' : '<span class="rwa q"><b>?</b></span><em>Win to reveal</em>') + '</span>' +
        (isNext ? '<span class="go">Play</span>' : '') + '</button>';
    }
    html += '</div>';
    var lg = Camp.logCount();
    html += '<div class="ns-foot"><div id="ns-msg"></div>' + dailyCal() + '<div class="modes">' +
      modeBtn('m-storm', 'ui-storm', 'Storm Tide', Camp.storm() ? 'best ' + (d.stormStars || 0) + '/3' : 'Win Night 12', Camp.storm()) +
      modeBtn('m-daily', 'ui-daily', 'Daily Tide', Camp.daily() ? (UI.dailyDone(0) ? 'played today' : 'new today') : 'Win Night 3', Camp.daily()) +
      modeBtn('m-weekly', 'ui-weekly', 'Weekly Tide', Camp.daily() ? (d.dailyBest['w' + LC.weekStart(Date.now())] ? 'best ' + d.dailyBest['w' + LC.weekStart(Date.now())] : 'new this week') : 'Win Night 3', Camp.daily()) +
      modeBtn('m-endless', 'ui-endless', 'Endless', Camp.won(8) ? 'best ' + (d.endlessBest || 0) + ' waves' : 'Win Night 8', Camp.won(8) >= 1) +
      '</div><div class="row2"><button class="btn alt sm" id="ns-vil">' + ic('decor-house') + 'Village</button><button class="btn alt sm" id="ns-log">' + ic('ui-book', 'bk') + 'Keeper\'s Log<small>' + lg.have + '/' + lg.all + '</small></button></div></div></div>';
    UI.overlay(html, 'full');
    var list = $('ns-list');
    Array.prototype.forEach.call(list.querySelectorAll('.stm'), function (chip) {
      chip.addEventListener('click', function (ev) { ev.stopPropagation(); ev.preventDefault(); UI.startRun('storm', +chip.getAttribute('data-n')); });
    });
    var cards = list.querySelectorAll('.nc'), firstC = cards[0], lastC = cards[cards.length - 1], curC = list.querySelector('.nc[data-n="' + next + '"]');
    var mid = function (c) { return c.offsetTop + c.offsetHeight / 2; };
    $('tr').style.top = mid(firstC) + 'px'; $('tr').style.height = (mid(lastC) - mid(firstC)) + 'px';
    $('trl').style.top = mid(firstC) + 'px'; $('trl').style.height = Math.max(0, mid(curC || lastC) - mid(firstC)) + 'px';
    var card = list.querySelector('.nc[data-n="' + next + '"]');
    if (card) list.scrollTop = Math.max(0, card.offsetTop - list.clientHeight / 2 + card.offsetHeight / 2);
    var msgT = 0;
    function msg(t) { var m = $('ns-msg'); m.textContent = t; m.classList.add('show'); clearTimeout(msgT); msgT = setTimeout(function () { m.classList.remove('show'); }, 2200); }
    Array.prototype.forEach.call(list.querySelectorAll('.nc'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var k = +b.getAttribute('data-n'); LCA.unlock(); LCA.play('tap');
        if (!Camp.unlocked(k)) { msg('Win Night ' + (k - 1) + ' first'); return; }
        UI.startRun('night', k);
      });
    });
    UI.on('#m-storm', function () { if (Camp.storm()) UI.startRun('storm', 12); else msg('Win The Long Night to unlock Storm Tide'); });
    UI.on('#m-daily', function () { if (Camp.daily()) UI.startRun('daily'); else msg('Win Night 3 to unlock the Daily Tide'); });
    UI.on('#m-weekly', function () { if (Camp.daily()) UI.startRun('weekly'); else msg('Win Night 3 to unlock the Weekly Tide'); });
    UI.on('#m-endless', function () { if (Camp.won(8) >= 1) UI.startRun('endless'); else msg('Win Night 8 to unlock Endless'); });
    UI.on('#ns-vil', function () { UI.showVillage(function () { UI.showNights(back); }); });
    UI.on('#ns-log', function () { UI.showLog(function () { UI.showNights(back); }); });
    UI.on('#ns-back', function () { if (back) back(); });
  };
  function modeBtn(id, art, name, sub, ok) {
    return '<button class="mode' + (ok ? '' : ' lock') + '" id="' + id + '">' + ic(art) + '<b>' + name + '</b><small>' + sub + '</small></button>';
  }

  // ---------- unlock reveal ----------
  UI.showReveal = function (G, r) {
    var n = G.night, N = LC.NIGHTS[n], rw = N.reward, info = rewardInfo(rw), d = LCS.data;
    var spark = '', vg = Story.VILLAGERS[n];
    for (var i = 0; i < 10; i++) spark += '<i style="--a:' + (i * 36) + 'deg;--d:' + (0.35 + (i % 4) * 0.12).toFixed(2) + 's;--r:' + (84 + (i % 3) * 14) + 'px"></i>';
    var quote = vg ? '<div class="rv-quote">' + (vg.art ? ic(vg.art, 'face') : '') + '<div><p>\u201C' + vg.quote + '\u201D</p><b>' + vg.name + '</b></div></div>' : '';
    var html = '<div class="reveal"><div class="rv-head"><div class="rv-won"><span>Night ' + n + ' cleared</span><div class="stars sm">' + UI.starsHtml(r.stars) + '</div></div>' +
      '<small>' + N.name + ' \u00B7 +' + r.pearls + (G.bonusPearls ? ' +' + G.bonusPearls + ' bonus' : '') + ' pearls \u00B7 ' + r.lives + (r.lives === 1 ? ' life' : ' lives') + ' left</small></div>' +
      '<div class="rv-body"><div class="rv-art"><div class="rays"></div><div class="halo"></div><div class="sparks">' + spark + '</div>' + artHtml(info, 'art') + '</div>' +
      '<div class="rv-text"><div class="rv-tag">' + info.tag + '</div><h2>' + info.name + '</h2><p class="what">' + info.line + '</p>' + quote + '</div></div>';
    var primary, act, second = '';
    if (rw.kind === 'tower' || rw.kind === 'lens') { primary = 'Play Night ' + (n + 1); act = function () { UI.startRun('night', n + 1); }; }
    else if (rw.kind === 'mode' && rw.id === 'daily') { primary = 'Play Night ' + (n + 1); act = function () { UI.startRun('night', n + 1); }; second = '<button class="btn alt" id="rv-daily">Try the Daily Tide</button>'; }
    else if (rw.kind === 'storm') { var more = n < Camp.last(); primary = more ? 'Play Night ' + (n + 1) : 'Try Storm Tide'; act = function () { if (more) UI.startRun('night', n + 1); else UI.startRun('storm', 12); }; if (more) second = '<button class="btn alt" id="rv-storm">Try Storm Tide</button>'; }
    else { var lastN = Camp.last(); primary = n < lastN ? 'Play Night ' + (n + 1) : 'All nights'; act = function () { if (n < lastN) UI.startRun('night', n + 1); else UI.showNights(); }; }
    html += UI.dailyNote(n) + UI.homeTipHtml() + '<div class="rv-foot"><button class="btn alt" id="rv-nights">All nights</button><button class="btn alt" id="rv-share">Share</button>' + second + '<button class="btn glow" id="rv-go">' + primary + '</button></div></div>';
    UI.overlay(html, 'reveal-bg');
    UI.track('unlock_seen', { night: n, kind: rw.kind, id: rw.id || rw.type || '', stars: r.stars });
    LCA.play('reveal');
    UI.on('#rv-go', act);
    if (second) { UI.on('#rv-daily', function () { UI.startRun('daily'); }); UI.on('#rv-storm', function () { UI.startRun('storm', 12); }); }
    UI.on('#rv-nights', function () { UI.showNights(); });
    UI.on('#rv-share', function () { UI.share(G, r, $('rv-share')); });
  };

  // ---------- save code (export / import) ----------
  UI.showSaveCode = function (back) {
    var html = '<div class="modal sc"><h2>Save code</h2><p class="sub">This code holds all your progress. Keep a copy as a backup, or paste it on another phone or browser to pick up where you left off.</p>' +
      '<div class="sccols"><div class="scc"><p class="sub">Your code</p><textarea class="share" id="sc-out" readonly rows="3"></textarea><button class="btn alt" id="sc-copy">Copy my code</button></div>' +
      '<div class="scc"><p class="sub">Restore from a code</p><textarea class="share" id="sc-in" rows="3" placeholder="Paste a code that starts with LC1."></textarea>' +
      '<button class="btn alt" id="sc-go">Restore</button></div></div><div class="scmsg" id="sc-msg"></div><button class="btn dim" id="sc-back">Back</button></div>';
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
      if (!armed) { armed = true; $('sc-go').textContent = 'Tap again to replace this save'; say('This will replace your progress on this device.'); return; }
      var res = LCS.importCode(v);
      if (!res.ok) { armed = false; $('sc-go').textContent = 'Restore'; say(res.error, true); return; }
      say('Got it. Loading your save...');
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
        out.push({ kind: 'tower', id: t, art: 'tower-' + t, ok: ok, name: def.name, desc: def.blurb + '.', tip: def.tip, hint: un ? 'Win Night ' + un + ' to unlock it.' : '' });
      });
      Camp.logFog().forEach(function (t) {
        var def = LC.ENEMY_DEFS[t], ok = Camp.enemy(t);
        out.push({ kind: 'enemy', id: t, art: 'enemy-' + t, ok: ok, name: def.name, desc: def.desc, tip: def.tip, note: Story.NOTES[t], hint: t === 'oldfog' ? 'You\'ll meet it on Night 12.' : 'You haven\'t met this one yet.' });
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
      if (!sel) h += '<p class="empty">Tap a picture to read about it.</p>';
      else if (!sel.ok) h += '<div class="ld-head"><div class="ld-art"><span class="la unk">' + ic(sel.art, 'sil') + '<b>?</b></span></div><div class="ld-tx"><div class="tn">Undiscovered</div><div class="td">' + sel.hint + '</div></div></div>';
      else h += '<div class="ld-head"><div class="ld-art">' + ic(sel.art) + '</div><div class="ld-tx"><div class="tn">' + sel.name + '</div><div class="td">' + sel.desc + '</div></div></div>' + (sel.note ? '<div class="nan">' + ic('who-nan', 'face') + '<div><b>Nan\'s note</b>' + sel.note + '</div></div>' : '') + '<div class="tip"><b>Tip</b> ' + sel.tip + '</div>';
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
