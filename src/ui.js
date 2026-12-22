/* Lantern Coast - HUD, panels, overlays, input, tutorial. */
(function (root) {
  'use strict';
  var LC = root.LC, LCS = root.LCS, LCA = root.LCA, LCR = root.LCR, LCArt = root.LCArt;
  function $(id) { return document.getElementById(id); }
  var App = root.App = {
    G: null, mode: 'normal', daily: null,
    ui: { placing: null, selected: null, hover: null, hint: null, paused: false, speed: 1, reduceMotion: false }
  };
  var UI = root.LCUI = {};
  var cache = {};
  var tut = { on: false, key: null };
  var down = null;
  var endTimer = 0;

  function ic(name, cls) { return '<img ' + (cls ? 'class="' + cls + '" ' : '') + 'src="' + LCArt.src(name) + '" alt="">'; }
  function setText(el, v, key) { if (cache[key] !== v) { cache[key] = v; el.textContent = v; } }
  function setCls(el, cls, on, key) { var k = 'c:' + key; if (cache[k] !== !!on) { cache[k] = !!on; el.classList.toggle(cls, !!on); } }
  function setHtml(el, v, key) { if (cache[key] !== v) { cache[key] = v; el.innerHTML = v; } }

  UI.fillIcons = function () {
    var els = document.querySelectorAll('img[data-a]');
    for (var i = 0; i < els.length; i++) els[i].src = LCArt.src(els[i].getAttribute('data-a'));
  };

  // ---------- toasts ----------
  UI.toast = function (text, cls, ms) {
    var tops = $('tops'), el = document.createElement('div');
    el.className = 'pill ' + (cls || ''); el.textContent = text;
    tops.insertBefore(el, tops.firstChild);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, ms || 2200);
  };
  UI.big = function (text) {
    var b = $('big'); b.textContent = text; b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  };

  // ---------- shop ----------
  function buildShop() {
    var G = App.G, html = '';
    LC.TOWER_ORDER.forEach(function (type) {
      var def = LC.TOWER_DEFS[type], locked = type === 'bell' && !G.bellOK;
      html += '<button class="card' + (locked ? ' lock' : '') + '" data-type="' + type + '">' + ic('tower-' + type, 'ti') +
        '<span class="nm">' + def.name + '</span>';
      if (locked) html += '<svg class="lk" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" fill="#FFD98A" stroke="#0A1226" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#FFD98A" stroke-width="2.5"/></svg><span class="co">Rebuild the Chapel</span>';
      else html += '<span class="co">' + ic('ui-shell') + LC.towerCost(G, type) + '</span>';
      html += '</button>';
    });
    $('shop').innerHTML = html;
    cache.shopKey = null;
  }

  function updateShop(G) {
    var cards = $('shop').children, ui = App.ui;
    for (var i = 0; i < cards.length; i++) {
      var type = cards[i].getAttribute('data-type');
      var can = G.shells >= LC.towerCost(G, type);
      setCls(cards[i], 'no', !can && !cards[i].classList.contains('lock'), 'no' + i);
      setCls(cards[i], 'sel', ui.placing === type, 'sel' + i);
      setCls(cards[i], 'pulse', tut.on && tut.key === 'build' && !ui.placing && !G.towers.length && type === 'harpoon', 'pu' + i);
    }
  }

  function tstats(G, t) {
    var L = LC.lvl(t), range = LC.towerRange(G, t).toFixed(1);
    switch (t.type) {
      case 'harpoon': return 'Dmg ' + L.dmg + ' \u00B7 ' + L.rate + '/s \u00B7 Rng ' + range + (L.pierce ? ' \u00B7 pierces armor' : '');
      case 'net': return 'Slow ' + Math.round(L.slow * 100) + '% \u00B7 Dmg ' + L.dmg + ' \u00B7 Rng ' + range;
      case 'mortar': return 'Dmg ' + L.dmg + ' \u00B7 splash ' + L.splash + ' \u00B7 Rng ' + range;
      case 'bell': return 'Pulse ' + L.dmg + ' dmg \u00B7 Rng ' + range + (L.stun ? ' \u00B7 stuns' : '');
    }
    return '';
  }
  function nextDesc(t) {
    if (t.level >= 2) return 'Max level';
    var n = LC.TOWER_DEFS[t.type].levels[t.level + 1], p = LC.TOWER_DEFS[t.type].levels[t.level], bits = [];
    if (n.dmg !== p.dmg) bits.push('dmg ' + n.dmg);
    if (n.rate !== p.rate) bits.push(n.rate + '/s');
    if (n.range !== p.range) bits.push('range ' + n.range);
    if (n.slow !== p.slow) bits.push('slow ' + Math.round(n.slow * 100) + '%');
    if (n.splash !== p.splash) bits.push('splash ' + n.splash);
    if (n.pierce) bits.push('ignores armor');
    if (n.stun) bits.push('stun');
    return 'Next: ' + bits.join(', ');
  }

  function updatePanel(G) {
    var ui = App.ui, t = ui.selected;
    if (t && G.towers.indexOf(t) < 0) { ui.selected = t = null; }
    var showT = !!t;
    setCls($('shop'), 'hidden', showT, 'shopHidden');
    if (cache.panelMode !== showT) { cache.panelMode = showT; $('shop').style.display = showT ? 'none' : 'flex'; $('tp').style.display = showT ? 'flex' : 'none'; }
    if (!showT) { updateShop(G); return; }
    var key = t.id + ':' + t.level + ':' + (G.tide === 'high' && t.quiet ? 1 : 0);
    if (cache.tkey !== key) {
      cache.tkey = key;
      var def = LC.TOWER_DEFS[t.type];
      $('tp-ic').src = LCArt.src('tower-' + t.type);
      $('tp-n').innerHTML = def.name + '<em>Lv ' + (t.level + 1) + '</em>';
      $('tp-s').textContent = t.quiet ? 'Underwater at high tide: quiet' : tstats(G, t);
      $('tp-u').textContent = nextDesc(t);
      $('sell-c').textContent = '+' + LC.sellValue(t);
      var uc = LC.upgradeCost(G, t);
      $('up-c').textContent = uc === null ? '' : uc;
      $('up-l').textContent = uc === null ? 'Max' : 'Upgrade';
      $('b-up').querySelector('.co').style.display = uc === null ? 'none' : 'flex';
    }
    var uc2 = LC.upgradeCost(G, t);
    var dis = uc2 === null || G.shells < uc2;
    if (cache.upDis !== dis) { cache.upDis = dis; $('b-up').disabled = dis; }
    setCls($('b-up'), 'pulse', tut.on && tut.key === 'upgrade' && !dis, 'upPulse');
  }

  // ---------- HUD ----------
  UI.updateHud = function (G) {
    var ui = App.ui;
    var lives = G.lives;
    if (cache.lives !== undefined && lives < cache.lives) { var cl = $('c-lives'); cl.classList.remove('bump'); void cl.offsetWidth; cl.classList.add('bump'); }
    setText($('v-lives'), lives, 'lives'); cache.lives = lives;
    setCls($('c-lives'), 'bad', lives <= 5, 'livesbad');
    var sh = G.shells;
    if (cache.shells !== undefined && sh > cache.shells + 0 && G.phase !== 'prep') { /* quiet */ }
    setText($('v-shells'), sh, 'shells'); cache.shells = sh;
    var nw = G.phase === 'wave' ? G.wave : Math.min(LC.TOTAL_WAVES, G.wave + 1);
    setText($('v-wave'), nw + '/' + LC.TOTAL_WAVES, 'wave');
    var high = G.tide === 'high';
    setText($('v-tide'), high ? 'High' : 'Low', 'tide');
    if (cache.tideIc !== high) { cache.tideIc = high; $('i-tide').src = LCArt.src(high ? 'ui-tide-high' : 'ui-tide-low'); }
    var turns = LC.tideTurnsIn(G);
    setText($('v-turns'), turns === null ? 'no change' : turns === 1 ? 'next wave' : 'in ' + turns, 'turns');
    setCls($('c-tide'), 'soon', turns === 1, 'soon');
    setCls($('b-fast'), 'on', ui.speed === 2, 'fastOn');
    setText($('v-fast'), ui.speed + 'x', 'fast');
    if (cache.pz !== ui.paused) { cache.pz = ui.paused; $('i-pause').src = LCArt.src(ui.paused ? 'ui-play' : 'ui-pause'); $('paused').classList.toggle('show', ui.paused); }
    // beam
    var b = G.beam;
    $('beamfill').style.width = Math.round(b.heat * 100) + '%';
    setCls($('beambar'), 'over', b.over, 'bover');
    setCls($('beambar'), 'hot', b.heat > 0.7 && !b.over, 'bhot');
    setText($('beamtxt'), b.over ? 'Overheated' : (b.on ? 'Beam' : 'Beam ready'), 'btxt');
    // next wave button
    var nb = $('b-next'), can = G.phase === 'prep', t1, t2 = '';
    if (G.phase === 'prep') {
      t1 = G.wave === 0 ? 'Start wave 1' : 'Call wave ' + (G.wave + 1);
      if (G.countdownOn) t2 = 'in ' + Math.max(0, Math.ceil(G.countdown)) + 's \u00B7 +' + Math.max(0, Math.floor(G.countdown)) + ' shells';
      else t2 = 'tap when ready';
    } else if (G.phase === 'wave') { t1 = 'Wave ' + G.wave; t2 = 'fog rolling in'; }
    else { t1 = G.phase === 'victory' ? 'Victory' : 'Fog won'; }
    setText($('t-next'), t1, 't1'); setText($('t-next2'), t2, 't2');
    if (cache.nd !== !can) { cache.nd = !can; nb.disabled = !can; }
    setCls(nb, 'pulse', tut.on && tut.key === 'play' && can, 'nbp');
    updatePanel(G);
  };

  // ---------- actions ----------
  UI.callWave = function () {
    var G = App.G;
    if (!G || G.phase !== 'prep' || App.ui.paused) return;
    if (LC.startWave(G)) {
      LCA.play('wave');
      UI.hideBubble();
      if (tut.key === 'build' || tut.key === 'play') tut.key = null;
      App.ui.hint = null;
      UI.big('Wave ' + G.wave);
      App.ui.selected = null; App.ui.placing = null;
    }
  };
  function reasonMsg(res) {
    switch (res.reason) {
      case 'shells': return 'Not enough shells';
      case 'flooded': return 'Underwater at high tide';
      case 'route': return 'The fog walks here';
      case 'needwater': return 'Buoys go on shallow water';
      case 'locked': return 'Rebuild the Chapel first';
      case 'decor': return 'A lamp post is here';
      default: return 'Can\'t build there';
    }
  }
  UI.tryPlace = function (c, r) {
    var G = App.G, ui = App.ui;
    if (!ui.placing) return;
    var type = ui.placing, res = LC.canPlace(G, type, c, r);
    if (res.ok) {
      LC.place(G, type, c, r);
      LCA.play('place');
      ui.placing = null;
      if (tut.on && tut.key === 'build') { UI.showBubble('Press play when ready.', 'play'); }
    } else if (res.reason === 'occupied') {
      ui.placing = null; ui.selected = G.grid[r][c]; LCA.play('tap');
    } else if (res.reason !== 'off') {
      UI.toast(reasonMsg(res), 'warn', 1400); LCA.play('tap');
    }
  };
  function chooseCard(type) {
    var G = App.G, ui = App.ui;
    if (type === 'bell' && !G.bellOK) { UI.toast('Rebuild the Chapel in the village to unlock the Bell Buoy', '', 2600); return; }
    ui.selected = null;
    ui.placing = ui.placing === type ? null : type;
    LCA.play('tap');
    if (ui.placing && G.shells < LC.towerCost(G, type)) UI.toast('Not enough shells yet', 'warn', 1400);
  }

  // ---------- tutorial ----------
  var TUT = {
    1: ['Tap a tower, then a glowing tile to build.', 'build'],
    2: ['Tap your tower to upgrade it.', 'upgrade'],
    3: ['Hold and drag on the sea to aim the lighthouse beam. It slows fog and reveals hidden sprites. Don\'t let it overheat.', 'beam'],
    4: ['High tide! The beach floods. Sand towers go quiet and the fog takes the sea lane. Docks, rocks and buoys keep working.', 'tide'],
    6: ['Snuffers hide in the dark. Light them up with the beam.', 'snuffer']
  };
  UI.showBubble = function (text, key) {
    var b = $('bubble'); $('bubble-t').textContent = text; b.classList.add('show'); tut.key = key;
    App.ui.hint = key === 'upgrade' ? 'tower' : key === 'beam' ? 'beam' : null;
    if (App.G) App.G.countdownHold = true;
  };
  UI.hideBubble = function () {
    $('bubble').classList.remove('show');
    if (App.G) App.G.countdownHold = false;
    App.ui.hint = null;
    if (tut.key !== 'play' && tut.key !== 'build') tut.key = null;
  };
  function tutorialFor(n) {
    var G = App.G;
    if (!G.tutorial) return;
    var d = TUT[n]; if (!d) return;
    if (n !== 1 && LCS.data.seen[n]) return;
    if (n === 1 && G.towers.length) return;
    LCS.data.seen[n] = true; LCS.save();
    UI.showBubble(d[0], d[1]);
  }
  UI.tutorialNext = function (n) { tutorialFor(n); };

  // ---------- events ----------
  UI.onEvent = function (e) {
    var G = App.G;
    switch (e.k) {
      case 'wave': if (LC.tideTurnsIn(G) === 1) UI.toast('Tide turns next wave', 'tide', 3200); break;
      case 'clear':
        LCA.play('clear');
        if (G.phase === 'prep') {
          UI.tutorialNext(e.w + 1);
          if (LC.tideTurnsIn(G) === 1) UI.toast('Tide turns next wave', 'tide', 3200);
          if (!G.tutorial || !$('bubble').classList.contains('show')) { /* nothing */ }
        }
        break;
      case 'tide':
        LCA.play('tide');
        UI.toast(e.tide === 'high' ? 'High tide: the fog takes the sea lane' : 'Low tide: the beach lane returns', 'tide', 3000);
        break;
      case 'boss': LCA.play('boss'); UI.toast('A Fog Whale approaches!', 'warn', 3000); break;
      case 'leak': LCA.play('leak'); break;
      case 'overheat': LCA.play('overheat'); break;
      case 'defeat': LCA.play('lose'); queueEnd(1000); break;
      case 'victory': LCA.play('win'); queueEnd(1400); break;
      case 'kill': LCA.play('kill'); break;
      case 'shoot': LCA.play(e.type); break;
      case 'burst': LCA.play('burst'); break;
      case 'bell': LCA.play('bell'); break;
      case 'upgrade': LCA.play('upgrade'); if (tut.key === 'upgrade') UI.hideBubble(); break;
      case 'sell': LCA.play('sell'); break;
      case 'rewind': LCA.play('rewind'); break;
    }
    if (G && G.tutorial && (G.wave === 5 || G.wave === 6) && G.phase === 'wave') LCS.data.tutorialDone = true;
  };
  function queueEnd(ms) {
    var G = App.G; clearTimeout(endTimer);
    endTimer = setTimeout(function () {
      if (App.G !== G) return;
      if (G.phase === 'defeat' && LC.canRewind(G)) showRewind(); else showResults();
    }, ms);
  }

  // ---------- overlays ----------
  function overlay(html) {
    var o = $('overlay'); o.innerHTML = html; o.classList.add('show');
    App.ui.overlayOpen = true;
  }
  UI.closeOverlay = function () {
    $('overlay').classList.remove('show'); $('overlay').innerHTML = ''; App.ui.overlayOpen = false;
  };
  function on(sel, fn) { var el = $('overlay').querySelector(sel); if (el) el.addEventListener('click', function (ev) { ev.stopPropagation(); LCA.play('tap'); fn(ev); }); }

  function showRewind() {
    var G = App.G, w = LC.rewindTarget(G);
    LCA.play('lose');
    overlay('<div class="modal"><h2 class="bad">The fog reached the village</h2><p class="sub">Wave ' + G.wave + ' was too much. Turn back the tide once this run, and try again from wave ' + w + '.</p>' +
      '<button class="btn" id="o-rw">' + ic('ui-rewind') + 'Second Tide: rewind to wave ' + w + '</button><button class="btn alt" id="o-end">End run</button></div>');
    on('#o-rw', function () {
      if (LC.rewind(G)) { UI.closeOverlay(); App.ui.selected = null; App.ui.placing = null; LCR.clearFx(); UI.toast('Second Tide! Back to wave ' + (G.wave + 1), 'tide', 2800); UI.fillAfter(); }
    });
    on('#o-end', showResults);
  }
  UI.fillAfter = function () { cache = {}; };

  function starSvg(on) {
    return '<svg viewBox="0 0 24 24" class="' + (on ? 'on' : '') + '"><path d="M12 2.5l2.9 6 6.6.8-4.8 4.6 1.2 6.5L12 17.2 6.1 20.4l1.2-6.5L2.5 9.3l6.6-.8z" fill="' + (on ? '#FFD25A' : '#27345a') + '" stroke="#0A1226" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }

  function showResults() {
    var G = App.G, r = LC.result(G), d = LCS.data;
    if (!G.paid) {
      G.paid = true; d.pearls += r.pearls; d.runs = (d.runs || 0) + 1; d.tutorialDone = true;
      if (G.daily) {
        var best = d.dailyBest[G.daily.date] || 0;
        G.newBest = r.score > best;
        if (r.score > best) d.dailyBest[G.daily.date] = r.score;
        if (r.score > (d.dailyOverall || 0)) d.dailyOverall = r.score;
      } else if (r.stars > (d.stars || 0)) d.stars = r.stars;
      LCS.save();
    }
    var html = '<div class="modal"><h2 class="' + (r.won ? '' : 'bad') + '">' + (r.won ? 'Victory!' : 'The fog won this time') + '</h2>';
    html += '<p class="sub">' + (r.won ? 'The lanterns burn bright. The harbor is safe.' : 'The village survives to try again.') + '</p>';
    if (!G.daily) html += '<div class="stars">' + starSvg(r.stars >= 1) + starSvg(r.stars >= 2) + starSvg(r.stars >= 3) + '</div>';
    html += '<div class="stats"><span>Waves cleared</span><b>' + r.waves + ' / ' + LC.TOTAL_WAVES + '</b><span>Lives left</span><b>' + r.lives + '</b>';
    if (G.daily) html += '<span>Score</span><b>' + r.score + '</b><span>Best today</span><b>' + (d.dailyBest[G.daily.date] || 0) + (G.newBest ? ' new!' : '') + '</b>';
    else html += '<span>Best stars</span><b>' + (d.stars || 0) + ' / 3</b>';
    html += '<span class="pe">Pearls earned</span><b style="color:#bfeaff">+' + r.pearls + '</b></div>';
    if (!G.daily && r.won) html += '<div class="dly">Stars: win \u00B7 15+ lives left \u00B7 no Second Tide</div>';
    if (G.daily) {
      html += '<div>' + G.daily.rules.map(function (x) { return '<span class="rule">' + LC.ruleName(x) + '</span>'; }).join('') + '</div>';
      html += '<button class="btn alt" id="o-copy">Copy result</button><textarea class="share" id="o-share" readonly style="display:none"></textarea>';
    }
    html += '<button class="btn" id="o-again">Play again</button><div class="row2"><button class="btn alt" id="o-daily">' + ic('ui-daily') + 'Daily Tide</button><button class="btn alt" id="o-vil">Village</button></div></div>';
    overlay(html);
    on('#o-again', function () { UI.startRun('normal'); });
    on('#o-daily', function () { UI.startRun('daily'); });
    on('#o-vil', function () { showVillage(showResults); });
    on('#o-copy', function () {
      var txt = LC.shareText(G), btn = $('o-copy'), ta = $('o-share'), done = false;
      function fallback() { ta.style.display = 'block'; ta.value = txt; ta.focus(); ta.select(); try { ta.setSelectionRange(0, 9999); } catch (e) { /* ignore */ } btn.textContent = 'Select and copy below'; }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () { btn.textContent = 'Copied'; }, fallback); done = true;
        }
      } catch (e) { done = false; }
      if (!done) fallback();
    });
  }
  UI.showResults = showResults;

  function showVillage(back) {
    var d = LCS.data, html = '<div class="modal"><h2>Lantern Village</h2><div class="pearls"><span class="pearl"></span><span id="pc">' + d.pearls + '</span> pearls</div>';
    var order = ['chapel', 'netloft', 'lamp', 'seawall', 'shipwright'], next = null;
    order.forEach(function (id) {
      var u = LC.UPGRADES[id], own = !!d.upgrades[id], can = d.pearls >= u.cost;
      if (!own && !next) next = id;
      html += '<div class="bld ' + (own ? 'own' : 'off') + '"><div class="hi">' + ic('decor-house') + '</div><div class="tx"><div class="tn">' + u.name + '</div><div class="td">' + u.desc + '</div></div>' +
        (own ? '<div class="owned">Rebuilt</div>' : '<button data-b="' + id + '"' + (can ? '' : ' disabled') + '><span class="pearl"></span>' + u.cost + '</button>') + '</div>';
    });
    if (next) {
      var nu = LC.UPGRADES[next], need = nu.cost - d.pearls;
      html += '<div class="hint">Next: rebuild the ' + nu.name + (next === 'chapel' ? ' to unlock the Bell Buoy' : ' (' + nu.desc.toLowerCase() + ')') + '.' + (need > 0 ? ' ' + need + ' more pearls needed; earn them by clearing waves.' : '') + '</div>';
    } else html += '<div class="hint">The whole village is rebuilt. Well done, keeper!</div>';
    html += '<div class="dly">Rebuilt homes light up on the map. Upgrades apply from your next normal run.</div>';
    html += '<button class="btn" id="o-back">' + (back ? 'Back' : 'Close') + '</button></div>';
    overlay(html);
    var bs = $('overlay').querySelectorAll('button[data-b]');
    Array.prototype.forEach.call(bs, function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var id = b.getAttribute('data-b'), u = LC.UPGRADES[id];
        if (d.pearls >= u.cost && !d.upgrades[id]) { d.pearls -= u.cost; d.upgrades[id] = 1; LCS.save(); LCA.play('upgrade'); showVillage(back); }
      });
    });
    on('#o-back', function () { if (back) back(); else UI.closeOverlay(); });
  }
  UI.showVillage = showVillage;

  function showMenu() {
    var ui = App.ui; ui.paused = true;
    var html = '<div class="modal"><h2>Lantern Coast</h2>';
    if (App.G.daily) html += '<p class="sub">Daily Tide ' + App.G.daily.date + '<br>' + App.G.daily.rules.map(function (x) { return '<span class="rule">' + LC.ruleName(x) + '</span>'; }).join('') + '</p>';
    else html += '<p class="sub">Paused</p>';
    html += '<button class="btn" id="o-res">Resume</button><button class="btn alt" id="o-rst">Restart</button><button class="btn alt" id="o-daily">' + ic('ui-daily') + 'Daily Tide</button>' +
      '<button class="btn alt" id="o-vil">Village</button><button class="btn dim" id="o-snd">Sound: ' + (LCA.muted ? 'off' : 'on') + '</button></div>';
    overlay(html);
    var armed = false;
    on('#o-res', function () { ui.paused = false; UI.closeOverlay(); });
    on('#o-rst', function () {
      if (!armed) { armed = true; $('o-rst').textContent = 'Tap again to restart'; return; }
      UI.startRun(App.mode);
    });
    on('#o-daily', function () { UI.startRun('daily'); });
    on('#o-vil', function () { showVillage(showMenu); });
    on('#o-snd', function () { LCA.setMuted(!LCA.muted); LCS.data.muted = LCA.muted; LCS.save(); $('o-snd').textContent = 'Sound: ' + (LCA.muted ? 'off' : 'on'); });
  }
  UI.showMenu = showMenu;

  // ---------- run lifecycle ----------
  function todayStr() {
    var n = new Date(), p = function (x) { return (x < 10 ? '0' : '') + x; };
    return n.getFullYear() + '-' + p(n.getMonth() + 1) + '-' + p(n.getDate());
  }
  UI.startRun = function (mode) {
    clearTimeout(endTimer);
    var d = LCS.data, ui = App.ui;
    var daily = mode === 'daily' ? LC.dailyInfo(todayStr()) : null;
    App.mode = mode;
    var seed = daily ? daily.seed : ((Date.now() / 1000) | 0);
    var tutorial = !daily && !d.tutorialDone;
    var G = LC.newGame({ seed: seed, meta: daily ? {} : d.upgrades, daily: daily, tutorial: tutorial });
    G.lit = d.upgrades;
    App.G = G;
    ui.placing = null; ui.selected = null; ui.hover = null; ui.hint = null; ui.paused = false; down = null;
    LCR.clearFx();
    UI.closeOverlay(); UI.hideBubble(); $('tops').querySelectorAll('.pill').forEach(function (n) { n.remove(); });
    cache = {}; tut.on = tutorial; tut.key = null;
    buildShop();
    if (daily) UI.toast('Daily Tide: ' + daily.rules.map(LC.ruleName).join(' \u00B7 '), 'tide', 4200);
    if (tutorial) tutorialFor(1);
  };

  // ---------- input ----------
  var cv;
  function ptr(ev) {
    var r = cv.getBoundingClientRect(), T = LCR.L.T;
    var x = ev.clientX - r.left, y = ev.clientY - r.top;
    return { x: x, y: y, c: Math.floor(x / T), r: Math.floor(y / T), tx: x / T, ty: y / T };
  }
  function beamAngle(p) {
    var lp = LC.LAMP_POS, dx = p.tx - lp.x, dy = p.ty - lp.y;
    if (dx * dx + dy * dy < 0.09) return App.G.beam.angle;
    return Math.atan2(dy, dx);
  }
  function startBeam(p) {
    down.beaming = true; LC.setBeam(App.G, true, beamAngle(p));
    if (tut.key === 'beam') UI.hideBubble();
  }
  function bindInput() {
    cv = $('cv');
    cv.addEventListener('pointerdown', function (ev) {
      if (App.ui.overlayOpen || App.ui.paused) return;
      LCA.unlock();
      try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      var G = App.G, ui = App.ui, p = ptr(ev);
      if (G.phase === 'victory' || G.phase === 'defeat') return;
      var tw = p.c >= 0 && p.r >= 0 && p.c < LC.COLS && p.r < LC.ROWS ? G.grid[p.r][p.c] : null;
      down = { id: ev.pointerId, x: p.x, y: p.y, t: performance.now(), c: p.c, r: p.r, tower: tw, beaming: false };
      if (ui.placing) { ui.hover = { c: p.c, r: p.r }; return; }
      if (!tw) startBeam(p);
    });
    cv.addEventListener('pointermove', function (ev) {
      var G = App.G, ui = App.ui, p = ptr(ev);
      if (ui.placing) ui.hover = { c: p.c, r: p.r };
      if (!down || down.id !== ev.pointerId) return;
      if (ui.placing) return;
      var dx = p.x - down.x, dy = p.y - down.y;
      if (!down.beaming && down.tower && (dx * dx + dy * dy > 100)) startBeam(p);
      if (down.beaming) LC.setBeam(G, true, beamAngle(p));
    });
    function up(ev, cancel) {
      if (!down || down.id !== ev.pointerId) return;
      var G = App.G, ui = App.ui, p = ptr(ev), d = down; down = null;
      if (d.beaming) { LC.setBeam(G, false); return; }
      if (cancel) return;
      if (ui.placing) { UI.tryPlace(p.c, p.r); return; }
      if (d.tower && G.towers.indexOf(d.tower) >= 0) {
        ui.selected = d.tower; ui.placing = null; LCA.play('tap');
        if (tut.key === 'upgrade') { /* keep bubble until upgrade */ }
      } else { ui.selected = null; }
    }
    cv.addEventListener('pointerup', function (ev) { up(ev, false); });
    cv.addEventListener('pointercancel', function (ev) { up(ev, true); });
    cv.addEventListener('pointerleave', function (ev) { if (App.ui.placing) App.ui.hover = null; });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  // called every frame: long-press -> beam on tower tiles
  UI.tick = function () {
    if (down && !down.beaming && down.tower && !App.ui.placing && performance.now() - down.t > 250) {
      var fake = { tx: down.x / LCR.L.T, ty: down.y / LCR.L.T };
      startBeam(fake);
    }
  };

  UI.init = function () {
    UI.fillIcons();
    bindInput();
    LCA.setMuted(!!LCS.data.muted);
    $('shop').addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target.closest('.card') : null;
      if (el) chooseCard(el.getAttribute('data-type'));
    });
    $('b-next').addEventListener('click', function () { LCA.unlock(); UI.callWave(); });
    $('b-up').addEventListener('click', function () {
      var G = App.G, t = App.ui.selected;
      if (t && LC.upgrade(G, t)) { cache.tkey = null; }
    });
    $('b-sell').addEventListener('click', function () {
      var G = App.G, t = App.ui.selected;
      if (t) { LC.sell(G, t); App.ui.selected = null; }
    });
    $('b-x').addEventListener('click', function () { App.ui.selected = null; LCA.play('tap'); });
    $('b-pause').addEventListener('click', function () { LCA.unlock(); App.ui.paused = !App.ui.paused; LCA.play('tap'); });
    $('b-fast').addEventListener('click', function () { LCA.unlock(); App.ui.speed = App.ui.speed === 1 ? 2 : 1; LCA.play('tap'); });
    $('b-menu').addEventListener('click', function () { LCA.unlock(); showMenu(); });
    $('bubble').addEventListener('click', function () {
      if (tut.key === 'play') return;
      UI.hideBubble();
    });
    $('bubble').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    $('overlay').addEventListener('pointerdown', function (e) { LCA.unlock(); });
  };

  UI.buildShop = buildShop;
})(window);
