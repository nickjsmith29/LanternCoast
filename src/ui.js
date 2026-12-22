/* Lantern Coast - HUD, panels, overlays, input, tutorial. */
(function (root) {
  'use strict';
  var LC = root.LC, LCS = root.LCS, LCA = root.LCA, LCR = root.LCR, LCArt = root.LCArt, Story = root.LCStory;
  function $(id) { return document.getElementById(id); }
  var App = root.App = {
    G: null, mode: 'night', night: 1, daily: null,
    ui: { placing: null, selected: null, hover: null, hint: null, paused: false, speed: 1, reduceMotion: false, lensOpen: false }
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
  // One message at a time over the board. Priority: tutorial bubble (3) > tide / night banner (2) > tips (1).
  // A higher message replaces a lower one that is showing; the rest wait their turn (stale ones are dropped).
  // Short replies to a tap ("Not enough shells") show at once and are not queued.
  var msgQ = [], pillEl = null, pillT = 0;
  function bubbleOn() { return $('bubble').classList.contains('show'); }
  function msgBusy() { return !!pillEl || bubbleOn(); }
  function clearPill() { clearTimeout(pillT); if (pillEl && pillEl.parentNode) pillEl.parentNode.removeChild(pillEl); pillEl = null; }
  function pump() {
    var now = Date.now();
    msgQ = msgQ.filter(function (m) { return m.keep || now - m.t < 9000; });
    if (msgBusy() || !msgQ.length || (App.ui && App.ui.overlayOpen)) return;
    msgQ.sort(function (a, b) { return b.pri - a.pri || a.t - b.t; });
    var m = msgQ.shift();
    if (m.key === 'build' && App.G && App.G.towers.length) { m.text = 'Ready? Press play to start the wave.'; m.key = 'play'; } // built while the opening story line was up
    if (m.bubble) showBubbleNow(m.text, m.key); else showPill(m.text, m.cls, m.ms);
  }
  function showPill(text, cls, ms) {
    clearPill();
    var el = document.createElement('div');
    el.className = 'pill ' + (cls || ''); el.textContent = text;
    $('tops').insertBefore(el, $('tops').firstChild);
    pillEl = el;
    pillT = setTimeout(function () { if (pillEl === el) { clearPill(); pump(); } }, ms || 2200);
  }
  UI.toast = function (text, cls, ms) {
    ms = ms || 2200;
    if (ms <= 1600) { showPill(text, cls, ms); return; }
    var pri = cls === 'tide' ? 2 : 1;
    if (pillEl && pri > 1 && pillEl.className.indexOf('tide') < 0) clearPill();
    msgQ.push({ text: text, cls: cls, ms: ms, pri: pri, t: Date.now() });
    msgQ = msgQ.slice(-4);
    pump();
  };
  UI.messagesReset = function () { msgQ.length = 0; clearPill(); };
  UI.pumpMessages = pump;
  UI.big = function (text) {
    var b = $('big'); b.textContent = text; b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  };

  // ---------- build ring ----------
  // Tapping an empty tile that can take a tower opens a ring of round buttons around it: one per tower in tonight's loadout.
  function ringTypes(G) {
    var out = [];
    LC.TOWER_ORDER.forEach(function (type) { if (LC.hasTower(G, type)) out.push(type); });
    return out;
  }
  // the towers that can go on this tile right now (ones you just can't afford stay in, dimmed)
  function ringFits(G, c, r) {
    if (c < 0 || r < 0 || c >= LC.COLS || r >= LC.ROWS || G.grid[r][c]) return [];
    return ringTypes(G).filter(function (t) { return LC.cellAllows(G, t, c, r); });
  }
  // Centres of the ring buttons. Each button carries a name and price tag, so it takes a box RBW wide from RBU px above its centre
  // to RBD px below it. A full circle around the tile when that fits on the board; near an edge, a tidy block of rows beside it.
  var RBW = 70, RBU = 24, RBD = 48;
  function ringLayout(n, cx, cy, W, H, T) {
    var R = Math.max(1.5 * T, 74, n > 1 ? 37 / Math.sin(Math.PI / n) : 0), out = [], i;
    for (i = 0; i < n; i++) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; out.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) }); }
    if (out.every(function (p) { return p.x >= RBW / 2 && p.x <= W - RBW / 2 && p.y >= RBU && p.y <= H - RBD; })) return { R: R, pts: out, full: true };
    var best = null, rh = RBU + RBD + 2, half = T / 2 + 3;
    for (var cols = 1; cols <= n; cols++) {
      var rows = Math.ceil(n / cols), bw = cols * RBW, bh = rows * rh;
      if (bw > W || bh > H) continue;
      var mx = Math.max(0, Math.min(W - bw, cx - bw / 2)), my = Math.max(0, Math.min(H - bh, cy - bh / 2));
      [[mx, cy - half - bh], [mx, cy + half], [cx - half - bw, my], [cx + half, my]].forEach(function (q) {
        if (q[0] < 0 || q[1] < 0 || q[0] + bw > W || q[1] + bh > H) return;
        var sc = Math.hypot(q[0] + bw / 2 - cx, q[1] + bh / 2 - cy) + (rows > 1 && n % cols ? 6 : 0);
        if (!best || sc < best.sc) best = { sc: sc, x: q[0], y: q[1], cols: cols };
      });
    }
    best = best || { x: 0, y: 0, cols: Math.ceil(n / 2) };
    out = [];
    for (i = 0; i < n; i++) {
      var row = Math.floor(i / best.cols), inRow = Math.min(best.cols, n - row * best.cols);
      out.push({ x: best.x + (best.cols - inRow) * RBW / 2 + (i % best.cols + 0.5) * RBW, y: best.y + row * rh + RBU });
    }
    return { R: R, pts: out, full: false };
  }
  function ringBuildable(G, c, r) { return ringFits(G, c, r).length > 0; }
  function ringClasses(on, hi) { document.body.classList.toggle('ring', on); document.body.classList.toggle('ringhi', !!hi); }
  UI.closeRing = function () {
    var ui = App.ui; ringClasses(false); if (!ui.ring && !cache.ringOn) return;
    ui.ring = null; cache.ringOn = false; cache.ringKey = null;
    var el = $('ring'); el.className = ''; el.innerHTML = '';
  };
  UI.openRing = function (c, r, again) {
    var G = App.G, ui = App.ui, types = ringFits(G, c, r), T = LCR.L.T, cv = $('cv');
    if (!types.length) { UI.closeRing(); return; }
    ui.selected = null; ui.placing = null; ui.lensOpen = false; ui.hauling = null; ui.burstArmed = false;
    var nt = G.nightDef && G.nightDef.newTower, firstTime = G.night && !Camp.won(G.night); // NEW only until the night has been won once
    var W = cv.clientWidth, H = cv.clientHeight, cx = (c + 0.5) * T, cy = (r + 0.5) * T - (LCR.L.cy || 0);
    var lay = ringLayout(types.length, cx, cy, W, H, T);
    var html = lay.full ? '<i class="rg" style="left:' + (cx - lay.R) + 'px;top:' + (cy - lay.R) + 'px;width:' + 2 * lay.R + 'px;height:' + 2 * lay.R + 'px"></i>' : '';
    types.forEach(function (type, i) {
      var def = LC.TOWER_DEFS[type], isNew = firstTime && nt === type && type !== 'harpoon', p = lay.pts[i];
      html += '<button class="rb' + (isNew ? ' fresh' : '') + (again ? ' still' : '') + '" data-type="' + type + '" style="left:' + (p.x - 22) + 'px;top:' + (p.y - 22) + 'px;animation-delay:' + (i * 0.025).toFixed(3) + 's">' +
        ic('tower-' + type, 'ti') + '<span class="rt"><em class="rn">' + def.name + '</em><span class="rp">' + ic('ui-shell') + '<b></b></span></span>' + (isNew ? '<i class="nw">NEW</i>' : '') + '</button>';
    });
    var el = $('ring'); el.innerHTML = html; el.className = 'on';
    ui.ring = { c: c, r: r, pv: null, types: types.join() }; cache.ringOn = true; cache.ringKey = null;
    ringClasses(true, cy < H / 2);
    if (!again) LCA.play('tap');
    updateRing(G);
  };
  function updateRing(G) {
    var ui = App.ui, rg = ui.ring;
    if (!rg) { if (cache.ringOn) UI.closeRing(); return; }
    if (G.grid[rg.r][rg.c] || G.phase === 'victory' || G.phase === 'defeat' || ui.overlayOpen) { UI.closeRing(); return; }
    var bs = $('ring').children, key = G.shells + ':' + G.tide + ':' + G.towers.length;
    if (cache.ringKey === key) return; cache.ringKey = key;
    if (ringFits(G, rg.c, rg.r).join() !== rg.types) { UI.openRing(rg.c, rg.r, true); return; } // the tide moved under an open ring
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i], type = b.getAttribute('data-type'); if (!type) continue;
      var res = LC.canPlace(G, type, rg.c, rg.r), cost = LC.towerCost(G, type);
      b.classList.toggle('no', !res.ok);
      b.querySelector('.rp b').textContent = cost || 'Free';
      b.setAttribute('aria-label', 'Build ' + LC.TOWER_DEFS[type].name + ', ' + (cost ? cost + ' shells' : 'free') + (res.ok ? '' : ', not enough shells yet'));
    }
  }
  function ringPick(type) {
    var G = App.G, ui = App.ui, rg = ui.ring; if (!rg) return;
    ui.placing = type; UI.tryPlace(rg.c, rg.r);
    if (!ui.hauling) ui.placing = null;
    if (G.grid[rg.r][rg.c]) UI.closeRing();
  }
  function ringPreview(type) { if (App.ui.ring) App.ui.ring.pv = type; }

  function num(x) { return String(+(+x).toFixed(1)); }
  function tiles(x) { return num(x) + (num(x) === '1' ? ' tile' : ' tiles'); }
  function secs(x) { return num(x) + (num(x) === '1' ? ' second' : ' seconds'); }
  function pct(x) { return Math.round(x * 100) + '%'; }
  // what a tower does, in words; also used for the two cards of the last upgrade
  function tstats(G, t) {
    var L = LC.lvl(t), reach = 'reaches ' + tiles(LC.towerRange(G, t));
    switch (t.type) {
      case 'harpoon': return L.dmg + ' damage, ' + num(L.rate) + ' shots a second, ' + reach + (L.pierce ? ', goes through armor' : '');
      case 'net': return 'Slows fog by ' + pct(L.slow) + ', ' + L.dmg + ' damage, ' + reach;
      case 'mortar': return L.dmg + ' damage in a ' + num(L.splash) + '-tile blast, ' + reach;
      case 'bell': return 'Rings for ' + L.dmg + ' damage every ' + secs(L.pulse) + ', ' + reach + (L.stun ? ', stuns' : '');
      case 'lamppost': return 'Towers nearby fire ' + pct(L.buff) + ' faster and see hidden fog' + (L.lit ? '. Lit fog takes ' + pct(L.lit) + ' more damage' : '');
      case 'foghorn': return (L.push ? 'Pushes fog back ' + tiles(L.push) : 'Slows fog by ' + pct(L.slow)) + ' every ' + secs(L.period) + ', ' + L.dmg + ' damage';
      case 'tidemill': return 'Earns ' + L.income + ' shells after each wave' + (t.wet ? ', only ' + Math.round(L.income * 0.6) + ' while it\'s flooded' : L.sluice ? ' and slows fog at high tide' : '');
      case 'kelp': return 'Holds a bunch still for ' + secs(L.snare) + ', resets in ' + secs(L.recharge) + (L.sting ? ', stings for ' + L.sting + ' a second' : '');
      case 'crabpot': return 'Crushes one fog from the sea lane for ' + L.dmg + ' damage every ' + secs(L.period);
    }
    return '';
  }
  function nextDesc(t) {
    var def = LC.TOWER_DEFS[t.type];
    if (t.level >= 2) return LC.lvl(t).name ? 'It\'s now a ' + LC.lvl(t).name + ', fully upgraded' : 'It\'s fully upgraded';
    if (t.level === 1 && def.alt) return 'Next, pick ' + def.levels[2].name + ' or ' + def.alt.name;
    var n = def.levels[t.level + 1], p = def.levels[t.level], bits = [];
    if (n.dmg !== p.dmg) bits.push(n.dmg + ' damage');
    if (n.rate !== p.rate) bits.push(num(n.rate) + ' shots a second');
    if (n.range !== p.range && n.range > 1.4) bits.push('reaches ' + tiles(n.range));
    if (n.slow !== p.slow) bits.push('slows by ' + pct(n.slow));
    if (n.splash !== p.splash) bits.push('a bigger blast');
    if (n.buff !== p.buff) bits.push('towers nearby fire ' + pct(n.buff) + ' faster');
    if (n.income !== p.income) bits.push('earns ' + n.income + ' shells a wave');
    if (n.snare !== p.snare) bits.push('holds for ' + secs(n.snare));
    if (n.recharge !== p.recharge) bits.push('resets in ' + secs(n.recharge));
    if (n.period !== p.period && n.period) bits.push('every ' + secs(n.period));
    if (n.push !== p.push) bits.push('pushes ' + tiles(n.push));
    return 'Next level: ' + bits.slice(0, 3).join(', ');
  }

  // pick the board corner for a floating panel: fewest lane cells under it, never over the selected tower, the lighthouse or where the fog comes in
  function placePanel(el, t) {
    var T = LCR.L.T, W = LC.COLS, H = LC.ROWS, pw = Math.min(W - 2, 480 / T), ph = 70 / T, best = null;
    var ents = [LC.ROUTE.low.pts[0], LC.ROUTE.high.pts[0]], lamp = LC.LAMP_POS;
    ['top', 'bot'].forEach(function (v) { ['lft', 'rgt'].forEach(function (h) {
      var x0 = h === 'lft' ? 0 : W - pw, y0 = v === 'top' ? 0 : H - ph, x1 = x0 + pw, y1 = y0 + ph, sc = 0, c, r;
      for (r = Math.floor(y0); r < Math.ceil(y1); r++) for (c = Math.floor(x0); c < Math.ceil(x1); c++) {
        var k = r * W + c; if (LC.ROUTE.low.cells[k]) sc += 1; if (LC.ROUTE.high.cells[k]) sc += 1;
      }
      function near(x, y, m) { return x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m; }
      if (near(t.x, t.y, 0.9)) sc += 100;
      if (near(lamp.x, lamp.y, 1.6)) sc += 60;
      ents.forEach(function (e) { if (e && near(e.x, e.y, 1.8)) sc += 50; });
      if (!best || sc < best.sc) best = { sc: sc, v: v, h: h };
    }); });
    el.classList.remove('top', 'bot', 'lft', 'rgt'); el.classList.add(best.v, best.h);
  }
  function updatePanel(G) {
    var ui = App.ui, t = ui.selected;
    if (t && G.towers.indexOf(t) < 0) { ui.selected = t = null; }
    var showT = !!t, showL = !showT && !!ui.lensOpen;
    var mode = showT ? 't' : showL ? 'l' : 's';
    if (cache.panelMode !== mode) {
      cache.panelMode = mode;
      cache.panelRow = null;
      $('tp').style.display = mode === 't' ? 'flex' : 'none';
      $('lp').style.display = mode === 'l' ? 'flex' : 'none';
      cache.lkey = null;
    }
    document.body.classList.toggle('tpo', mode !== 's'); // a tower or lens panel is open: the star-goal pill steps aside
    if (t && cache.panelRow !== t.id) { // landscape: the tower panel floats over the board in the corner that hides the least (not the tower, the lighthouse, the fog entrances or lane)
      cache.panelRow = t.id; placePanel($('tp'), t);
    }
    if (showL) { updateLens(G); return; }
    if (!showT) { updateRing(G); return; }
    var key = t.id + ':' + t.level + ':' + (t.wet ? 1 : 0) + ':' + Math.round((t.buff || 0) * 100);
    if (cache.tkey !== key) {
      cache.tkey = key;
      var def = LC.TOWER_DEFS[t.type];
      $('tp-ic').src = LCArt.src('tower-' + t.type);
      var capEl = $('tp-cap'); capEl.hidden = t.level < 2; if (t.level >= 2) capEl.src = LCArt.src('cap-' + t.type + '-' + (t.branch === 1 ? 1 : 0));
      $('tp-n').innerHTML = def.name + '<em>Level ' + (t.level + 1) + '</em>';
      $('tp-s').textContent = t.wet && t.type !== 'tidemill' ? 'It\'s waterlogged, so it fires 40% slower until the tide goes out' : tstats(G, t) + (t.buff ? ', ' + pct(t.buff) + ' quicker by lamplight' : '');
      $('tp-u').textContent = nextDesc(t);
      $('sell-c').textContent = '+' + LC.sellValue(t);
      var uc = LC.upgradeCost(G, t);
      $('up-c').textContent = uc === null ? '' : uc;
      $('up-l').textContent = uc === null ? 'Maxed' : t.level === 1 && def.alt ? 'Choose' : 'Upgrade';
      $('b-up').querySelector('.co').style.display = uc === null ? 'none' : 'flex';
    }
    var hr = LC.haulReady(G) && G.tideTurns > 0; // Haul stays hidden until the first tide turn
    setCls($('b-haul'), 'hide', !hr, 'haulh');
    var uc2 = LC.upgradeCost(G, t);
    var dis = uc2 === null || G.shells < uc2;
    if (cache.upDis !== dis) { cache.upDis = dis; $('b-up').disabled = dis; }
    setCls($('b-up'), 'pulse', tut.on && tut.key === 'upgrade' && !dis, 'upPulse');
  }

  // ---------- lighthouse lens ----------
  var ROMAN = ['', ' I', ' II', ' III'];
  function lensNowText(G) {
    var bs = LC.beamStats(G);
    return 'The beam does ' + bs.dps + ' damage a second' + (bs.auto ? ' and can aim itself' : '');
  }
  function updateLens(G) {
    var cost = LC.lensCost(G), n = G.lens, key = n + ':' + (cost === null ? 'x' : cost);
    if (cache.lkey !== key) {
      cache.lkey = key;
      var nx = cost === null ? null : LC.LENS[n];
      $('lp-n').innerHTML = 'Lighthouse Lens<em>' + (n ? 'Tier ' + n + ' of 3' : 'Plain glass') + '</em>';
      $('lp-s').textContent = lensNowText(G);
      $('lp-u').textContent = nx ? 'Next is ' + nx.name + '. ' + nx.desc : 'It\'s fully upgraded, and the beam aims itself when you let go';
      $('lp-c').textContent = cost === null ? '' : cost;
      $('lp-l').textContent = cost === null ? 'Maxed' : 'Buy';
      $('b-lens').querySelector('.co').style.display = cost === null ? 'none' : 'flex';
    }
    var dis = cost === null || G.shells < cost;
    if (cache.lDis !== dis) { cache.lDis = dis; $('b-lens').disabled = dis; }
  }
  function openLens(open) {
    var ui = App.ui;
    if (open && !App.G.lensOK) return;
    ui.lensOpen = open;
    if (open) { ui.selected = null; ui.placing = null; }
    LCA.play('tap');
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
    setText($('v-shells'), sh, 'shells'); cache.shells = sh; setCls($('c-shells'), 'long', sh > 999, 'shlong');
    var nw = G.phase === 'wave' ? G.wave : Math.min(G.total, G.wave + 1);
    setHtml($('v-wave'), nw + (G.endless ? '' : '<span>/' + G.total + '</span>'), 'wave');
    var high = G.tide === 'high';
    setText($('v-tide'), high ? 'High' : 'Low', 'tide');
    if (cache.tideIc !== high) { cache.tideIc = high; $('i-tide').src = LCArt.src(high ? 'ui-tide-high' : 'ui-tide-low'); }
    var turns = LC.tideTurnsIn(G);
    setText($('v-turns'), turns === null ? '\u2013' : String(turns), 'turns');
    if (cache.tideLbl !== (high ? 'H' : 'L') + turns) { cache.tideLbl = (high ? 'H' : 'L') + turns; $('c-tide').setAttribute('aria-label', 'Tide ' + (high ? 'high' : 'low') + (turns === null ? ', steady' : ', flips in ' + turns + (turns === 1 ? ' wave' : ' waves'))); }
    setCls($('c-tide'), 'soon', turns === 1, 'soon');
    setCls($('b-fast'), 'on', ui.speed === 2, 'fastOn');
    setText($('v-fast'), ui.speed + 'x', 'fast');
    if (cache.pz !== ui.paused) { cache.pz = ui.paused; $('i-pause').src = LCArt.src(ui.paused ? 'ui-play' : 'ui-pause'); $('paused').classList.toggle('show', ui.paused); document.body.classList.toggle('pz', ui.paused); }
    // beam
    var b = G.beam;
    // abilities: Beam Flash charges (tap the sea) and the Storm Bell button
    var ab = G.ab, ch = ab.charges, mx = ab.max || 2, rc = (G.fl && G.fl.recharge) || LC.FLASH.recharge;
    var frac = Math.max(0, Math.min(1, (ch + (ch < mx ? 1 - ab.rech / rc : 0)) / mx));
    var bd = Math.round(frac * 1508) / 10; // circle r=24: circumference 150.8
    if (cache.bring !== bd) { cache.bring = bd; $('burstring').setAttribute('stroke-dasharray', bd + ' 151'); }
    var pips = '';
    for (var pi = 0; pi < mx; pi++) pips += '<i' + (pi < ch ? ' class="on"' : '') + '></i>';
    setHtml($('pips'), pips, 'pips');
    setCls($('beamwrap'), 'hot', b.on, 'bhot');
    setCls($('beamwrap'), 'armed', !!ui.burstArmed, 'barm');
    setText($('beamtxt'), b.on ? 'Burst' : 'Burst ' + new Array(ch + 1).join('\u25CF') + new Array(mx - ch + 1).join('\u25CB'), 'btxt');
    setCls($('beamauto'), 'show', !!ab.keeper, 'bauto');
    setCls($('beamauto'), 'live', !!ab.keeper && b.on, 'bautol');
    setCls($('lensbtn'), 'hide', true, 'lbh');
    var bellRdy = LC.bellReady(G);
    setCls($('b-bell'), 'hide', !ab.bellOK, 'bellh');
    setCls($('b-bell'), 'rdy', bellRdy, 'bellr');
    var bf = bellRdy ? 1 : Math.max(0, Math.min(1, 1 - ab.bell / (ab.bellCd || LC.BELL.cooldown))), bq = Math.round(bf * 1257) / 10; // circle r=20: circumference 125.7
    if (cache.bellq !== bq) { cache.bellq = bq; $('bellring').setAttribute('stroke-dasharray', bq + ' 126'); }
    setText($('bellt'), bellRdy ? 'Bell' : Math.ceil(ab.bell) + 's', 'bellt');
    updatePreview(G); updateProgress(G); updateHeld(G);
    updateGoal(G);
    if (G.wave > 0 && !$('rules').hidden) hideRules();
    // next wave button
    var nb = $('b-next'), can = G.phase === 'prep' || LC.canCallEarly(G), t1, t2 = '', short, bonus = 0;
    if (G.phase === 'prep') {
      t1 = G.wave === 0 ? 'Start wave 1' : 'Call wave ' + (G.wave + 1); short = G.wave === 0 ? 'START' : 'WAVE ' + (G.wave + 1);
      if (G.countdownOn) bonus = Math.min(LC.EARLY.maxPrep, Math.floor(G.countdown * LC.EARLY.perSec));
      if (G.countdownOn && G.turnHold) t2 = 'tap when ready \u00B7 +' + bonus + ' shells';
      else if (G.countdownOn) t2 = 'in ' + Math.max(0, Math.ceil(G.countdown)) + 's \u00B7 +' + bonus + ' shells';
      else t2 = 'tap when ready';
    } else if (G.phase === 'wave') {
      if (LC.canCallEarly(G)) { t1 = 'Call wave ' + (G.wave + 1); short = 'WAVE ' + (G.wave + 1); bonus = Math.min(LC.EARLY.waveMax, LC.EARLY.waveBase + G.enemies.length); t2 = '+' + bonus + ' shells, now'; }
      else if (!G.queue.length && G.wave < G.total && LC.tideFor(G, G.wave + 1) !== G.tide) { t1 = 'Tide turning'; short = 'TIDE'; t2 = 'finish this wave'; }
      else { t1 = 'Wave ' + G.wave; short = 'WAVE ' + G.wave; t2 = 'fog rolling in'; }
    }
    else { t1 = G.phase === 'victory' ? 'Victory' : 'Fog won'; short = G.phase === 'victory' ? 'WON' : 'END'; }
    setText($('t-next'), short, 't1'); setText($('t-next2'), t2, 't2');
    if (cache.nbl !== t1 + t2) { cache.nbl = t1 + t2; nb.setAttribute('aria-label', t1 + (t2 ? ', ' + t2 : '')); }
    setText($('v-bonus'), bonus > 0 ? '+' + bonus : '', 'bonus'); setCls($('bonus'), 'none', !(bonus > 0), 'bonusn');
    if (cache.nd !== !can) { cache.nd = !can; nb.disabled = !can; }
    setCls(nb, 'pulse', tut.on && tut.key === 'play' && can, 'nbp');
    updatePanel(G);
  };

  // The third-star goal: the whole sentence before wave 1 (in the emptiest corner of the board), then a star beside the wave dots.
  function hasGoal(G) { return !!(G.night && !G.daily && !G.storm && !G.endless); }
  function updateGoal(G) {
    var over = G.phase === 'victory' || G.phase === 'defeat', alive = LC.goalAlive(G), has = hasGoal(G) && !over;
    var full = has && alive && G.wave === 0 && G.phase === 'prep', star = has && !full;
    setCls($('pvg'), 'on', full, 'pvgon');
    var st = $('pvstar');
    if (cache.star !== star) { cache.star = star; st.hidden = !star; }
    setCls(st, 'lost', star && !alive, 'pvlost');
    if (full) placeClear($('pvg'), G, 'goal');
    else if (!$('rules').hidden) placeClear($('rules'), G, 'rules');
  }
  // put a floating card where it hides the least: not the lane, not the build spots, not the wave preview
  function placeClear(el, G, key) {
    var T = LCR.L.T, cv = $('cv'), W = cv.clientWidth, H = cv.clientHeight, cy = LCR.L.cy || 0, w = el.offsetWidth, h = el.offsetHeight;
    var k = [G.seed, G.night, G.tide, G.towers.length, W, H, w, h].join();
    if (!w || cache['at' + key] === k) return; cache['at' + key] = k;
    var cost = [], r, c, other = G.tide === 'high' ? 'low' : 'high';
    for (r = 0; r < LC.ROWS; r++) for (c = 0; c < LC.COLS; c++) {
      var id = r * LC.COLS + c, v = LC.ROUTE[G.tide].cells[id] ? 40 : LC.ROUTE[other].cells[id] ? 2 : 0;
      if (G.grid[r][c]) v += 12; else if (!v && ringFits(G, c, r).length) v = 3;
      if (Math.hypot(c + 0.5 - LC.LAMP_POS.x, r + 0.5 - LC.LAMP_POS.y) < 1.2) v += 20;
      if (v) cost.push({ x: c * T, y: r * T - cy, v: v });
    }
    var pv = $('pv'), pw = pv.offsetParent ? pv.offsetWidth + 12 : 0, ph = pv.offsetHeight + 10, best = null;
    function score(x, y, bias) {
      var s = bias;
      cost.forEach(function (q) { var ox = Math.min(x + w, q.x + T) - Math.max(x, q.x), oy = Math.min(y + h, q.y + T) - Math.max(y, q.y); if (ox > 0 && oy > 0) s += q.v * ox * oy / (T * T); });
      if (x < pw && y < ph) s += 1000;
      if (!best || s < best.s) best = { s: s, x: x, y: y };
    }
    var span = Math.max(0, W - w - 12);
    for (var i = 0; i <= 12; i++) { var x = 6 + span * i / 12; score(x, 6, (12 - i) * 0.05); score(x, H - h - 6, 4 + (12 - i) * 0.05); }
    el.style.left = Math.round(best.x) + 'px'; el.style.top = Math.round(best.y) + 'px';
  }
  function tapStar() {
    var G = App.G; if (!G || !hasGoal(G)) return;
    LCA.unlock(); LCA.play('tap');
    showPill(LC.goalAlive(G) ? 'For your third star: ' + LC.challengeText(G.night).replace(/^Win/, 'win') + '.' : 'You\'ve missed the third star tonight. You can try again any time.', 'gold', 4200);
  }
  // Daily, Weekly and Storm: tonight's rules on a small card until it is tapped or the first wave is called
  function ruleDef(id) { return LC.DAILY_RULES.filter(function (q) { return q.id === id; })[0]; }
  function showRules(title, rows, note) {
    var el = $('rules');
    el.innerHTML = '<b class="rh">' + title + '</b>' + rows.map(function (x) { return '<span class="rr1"><b>' + x[0] + '</b> ' + x[1] + '</span>'; }).join('') + (note ? '<i>' + note + '</i>' : '') + '<small>Tap to close</small>';
    el.hidden = false; cache.atrules = null;
  }
  function hideRules() { $('rules').hidden = true; }

  // wave preview: next wave's fog as icons with counts, plus a dot per wave coloured by tide
  var killT = [], combo = null, comboQuiet = 0;
  // one "x8 pop!" for a whole cluster of kills, so the numbers never stack up
  function sayCombo(G) {
    var c = combo; combo = null; if (!c || App.G !== G) return;
    comboQuiet = performance.now() + 1100;
    var y = Math.max((LCR.L.crop || 0) + 0.9, c.y - 1.1), x = Math.max(1.2, Math.min(LC.COLS - 1.2, c.x));
    LCR.addText(x, y, c.n >= 6 ? 'x' + c.n + ' pop!' : 'x' + c.n, '#FFE9A8', 22); LCA.play('combo'); LCA.haptic('upgrade'); if (c.n >= 6) G.shake = Math.max(G.shake, 0.35);
  }
  function onKill(e, G) {
    var now = performance.now();
    killT.push(now); while (killT.length && now - killT[0] > 600) killT.shift();
    LCA.streak = (now - (LCA.lastKill || 0) > 1500) ? 1 : (LCA.streak | 0) + 1; LCA.lastKill = now;
    LCA.play('kill');
    var sc = $('c-shells'); sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump');
    if (combo) { combo.n++; combo.x = e.x; combo.y = e.y; }
    else if (killT.length >= 3 && now > comboQuiet) { combo = { n: killT.length, x: e.x, y: e.y }; setTimeout(function () { sayCombo(G); }, 420); }
    // the last fog of the final wave: a beat of slow motion
    if (G.wave === G.total && !G.queue.length && G.enemies.filter(function (q) { return !q.dead; }).length <= 1) App.ui.slowUntil = now + 1500;
  }
  function updateProgress(G) {
    var f = G.waveN ? Math.min(1, (G.kills - G.waveK0) / G.waveN) : 0;
    $('wpf').style.width = (G.phase === 'wave' ? Math.round(f * 100) : 0) + '%';
    var boss = null, i, alive = 0;
    for (i = 0; i < G.enemies.length; i++) { var q = G.enemies[i]; if (q.dead) continue; alive++; if (q.d.boss) boss = q; }
    $('bossbar').classList.toggle('on', !!boss);
    if (boss) setText($('bbn'), boss.d.name, 'bbn');
    if (boss) $('bbf').style.width = Math.max(0, Math.round(100 * boss.hp / boss.maxhp)) + '%';
    if (G.phase === 'wave' && !G.queue.length && alive === 1 && !boss && !G._last && G.wave < G.total + 1 && G.waveN > 3) { G._last = G.wave; UI.big('Last one'); }
    if (G._last && G._last !== G.wave) G._last = 0;
  }
  // small chips for the Flotsam cards still working this night
  function updateHeld(G) {
    var h = LC.heldCards(G), key = h.map(function (x) { return x.id; }).join(',');
    if (cache.heldKey === key) return; cache.heldKey = key;
    $('held').innerHTML = h.map(function (x) { var d = LC.FLOTSAM[x.id]; return '<i title="' + d.name + ': ' + d.desc + '">' + ic('flot-' + x.id) + '</i>'; }).join('');
  }
  function updatePreview(G) {
    var box = $('pv'), nx = G.wave + 1, over = G.phase === 'victory' || G.phase === 'defeat' || (nx > G.total && !hasGoal(G)) || (G.tutorial && G.night === 1 && G.wave === 0);
    var key = G.seed + 'n' + G.night + ':' + nx + ':' + G.phase + ':' + (over ? 1 : 0) + ':' + G.tide;
    if (cache.pvk === key) return; cache.pvk = key;
    box.style.display = over ? 'none' : 'flex';
    if (over) return;
    var groups = G.waves[nx] || [], html = '', seenB = {};
    groups.forEach(function (g) {
      var t = g[0], fresh = !LCS.data.seen['pv-' + t];
      for (var w = 1; w < nx; w++) (G.waves[w] || []).forEach(function (q) { if (q[0] === t) fresh = false; });
      html += '<span class="pvi' + (fresh ? ' nw' : '') + '" data-e="' + t + '">' + ic('enemy-' + t) + g[1] + '</span>';
    });
    $('pvc').innerHTML = html;
    var dots = '';
    for (var w2 = 1; w2 <= G.total; w2++) {
      var boss = (G.waves[w2] || []).some(function (q) { return LC.ENEMY_DEFS[q[0]].boss; });
      dots += '<i class="' + (LC.tideFor(G, w2) === 'high' ? 'h ' : '') + (boss ? 'b ' : '') + (w2 < nx ? 'c ' : '') + (w2 === nx ? 'n' : '') + '"></i>';
    }
    $('pvd').innerHTML = dots;
  }
  function bindPreview() {
    $('pvc').addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target.closest('.pvi') : null; if (!el) return;
      var t = el.getAttribute('data-e'), ed = LC.ENEMY_DEFS[t];
      LCS.data.seen['pv-' + t] = true; LCS.save(); cache.pvk = null;
      UI.toast(ed.name + ': ' + ed.tip, 'warn', 4600);
    });
  }

  // ---------- actions ----------
  UI.callWave = function () {
    var G = App.G;
    if (!G || (G.phase !== 'prep' && !LC.canCallEarly(G)) || App.ui.paused) return;
    if (G.phase === 'prep' && G.wave === 0 && !G.towers.length) { UI.toast('Build a tower first. Tap one of the little lights on the coast.', 'warn', 2200); return; }
    if (LC.startWave(G)) {
      G._wl = G.lives; (G.waves[G.wave] || []).forEach(function (g) { LCS.data.seen['pv-' + g[0]] = true; }); cache.pvk = null;
      track('wave_start', { mode: runMode(G), night: G.night || 0, wave: G.wave, lives: G.lives, shells: G.shells, tide: G.tide });
      LCA.play('wave');
      msgQ = msgQ.filter(function (m) { return !(m.bubble && (m.key === 'build' || m.key === 'play')); });
      if (pillEl && / hold/.test(pillEl.className)) clearPill();
      UI.hideBubble();
      if (tut.key === 'build' || tut.key === 'play') tut.key = null;
      App.ui.hint = null;
      UI.big('Wave ' + G.wave);
      App.ui.selected = null; App.ui.placing = null; UI.closeRing(); App.ui.burstArmed = false;
    }
  };
  function reasonMsg(res, type) {
    switch (res.reason) {
      case 'shells': var short = LC.towerCost(App.G, type) - App.G.shells; return 'You need ' + short + ' more ' + (short === 1 ? 'shell' : 'shells') + ' for the ' + LC.TOWER_DEFS[type].name + '.';
      case 'flooded': return 'That spot is underwater right now';
      case 'route': return 'You can\'t block the fog\'s path';
      case 'needwater': return 'This one goes in shallow water';
      case 'locked': return 'You haven\'t unlocked that one yet';
      case 'cap': return 'You can only build two Tide Mills a night';
      case 'needpath': return 'Kelp goes on the fog\'s path';
      case 'needsand': return 'Tide Mills go on dry sand';
      case 'decor': return 'There\'s a street lamp here';
      default: return 'You can\'t build there';
    }
  }
  UI.tryPlace = function (c, r) {
    var G = App.G, ui = App.ui;
    if (!ui.placing) return;
    if (ui.hauling) {
      var ht = ui.hauling;
      if (LC.haul(G, ht, c, r)) { ui.hauling = null; ui.placing = null; ui.selected = ht; LCA.play('place'); LCA.haptic('build'); }
      else if (c >= 0 && r >= 0 && c < LC.COLS && r < LC.ROWS && G.grid[r][c] === ht) { ui.hauling = null; ui.placing = null; ui.selected = ht; }
      else { UI.toast('You can\'t move it there', 'warn', 1200); }
      return;
    }
    var type = ui.placing, res = LC.canPlace(G, type, c, r);
    if (res.ok) {
      LC.place(G, type, c, r);
      if (!LCS.data.seen.firstTower) { LCS.data.seen.firstTower = true; LCS.save(); track('first_tower', { type: type, night: G.night || 0 }); }
      LCA.play('place'); LCA.haptic('build');
      ui.placing = null;
      if (tut.on && tut.key === 'build') { UI.showBubble('Ready? Press play to start the wave.', 'play'); }
    } else if (res.reason === 'occupied') {
      ui.placing = null; ui.selected = G.grid[r][c]; LCA.play('tap');
    } else if (res.reason !== 'off') {
      UI.toast(reasonMsg(res, type), 'warn', 1400); LCA.play('tap');
    }
  };
  // ---------- campaign progress ----------
  var Camp = UI.camp = {
    c: function () { return LCS.data.campaign; },
    won: function (n) { return LCS.data.campaign.won[n] || 0; },
    unlocked: function (n) { return n === 1 || !!LCS.data.campaign.won[n - 1]; },
    last: function () { return LC.NIGHTS.length - 1; },
    next: function () { for (var n = 1; n <= Camp.last(); n++) if (!Camp.won(n)) return n; return Camp.last(); },
    started: function () { var d = LCS.data; return (d.runs || 0) > 0 || Object.keys(d.campaign.won).length > 0; },
    stars: function () { var t = 0; for (var n = 1; n <= Camp.last(); n++) t += Camp.won(n); return t; },
    storm: function () { var d = LCS.data; return !!d.campaign.won[12] || (d.normalWins || 0) > 0; },
    daily: function () { var d = LCS.data; return !!d.campaign.won[3] || !!d.campaign.won[10] || (d.normalWins || 0) > 0; }, // Daily Tide opens after Night 3
    // towers a player has unlocked so far (the base Harpoon plus every tower reward from a night they won)
    towers: function () {
      var out = ['harpoon'];
      for (var n = 1; n <= Camp.last(); n++) { var rw = LC.NIGHTS[n].reward; if (Camp.won(n) && rw.kind === 'tower') out.push(rw.id); }
      return out;
    },
    tower: function (type) { return Camp.towers().indexOf(type) >= 0 || (type === 'lamppost' && Camp.won(4) >= 1); }, // the Lamp Post opens with Night 5
    enemy: function (type) { return !!LCS.data.campaign.log.enemies[type] || (type === 'oldfog' && Camp.won(12) >= 1); },
    // the fog the Keeper's Log lists: the Old Fog is added here only (ENEMY_ORDER drives the sim and the bots)
    logFog: function () { return LC.ENEMY_ORDER.concat('oldfog'); },
    logCount: function () {
      var have = 0, all = LC.TOWER_ORDER.length + Camp.logFog().length;
      LC.TOWER_ORDER.forEach(function (t) { if (Camp.tower(t)) have++; });
      Camp.logFog().forEach(function (t) { if (Camp.enemy(t)) have++; });
      return { have: have, all: all };
    },
    unlockNight: function (type) { for (var n = 1; n <= Camp.last(); n++) { var rw = LC.NIGHTS[n].reward; if (rw.kind === 'tower' && rw.id === type) return n; } return 0; }
  };

  // ---------- tutorial ----------
  var TUT = {
    1: ['Tap one of the little lights on the coast to build a tower.', 'build'],
    2: ['Tap your tower to upgrade it.', 'upgrade'],
    3: ['Tap the fog to hit it with a Lantern Burst. It lights up hidden fog too. You have two, and they recharge.', 'beam'],
    4: ['High tide! The fog comes in by sea now, and towers on the sand fire slower.', 'tide'],
    6: ['Snuffers hide in the dark. Use a Burst or ring the bell to light them up.', 'snuffer']
  };
  UI.showBubble = function (text, key) {
    var pri = key === 'tide' || key === 'hint' ? 2 : 3;
    // a 'hold' toast (Night 1's story line) is read out in full first; the bubble follows it
    if (pillEl && / hold/.test(pillEl.className)) { msgQ.push({ bubble: true, text: text, key: key, pri: pri, t: Date.now(), keep: true }); return; }
    if (pri >= 2) { clearPill(); if (bubbleOn() && pri < 3) { msgQ.push({ bubble: true, text: text, key: key, pri: pri, t: Date.now() }); return; } }
    else if (msgBusy()) { msgQ.push({ bubble: true, text: text, key: key, pri: pri, t: Date.now() }); return; }
    showBubbleNow(text, key);
  };
  function showBubbleNow(text, key) {
    var b = $('bubble'); $('bubble-t').textContent = text; b.classList.add('show'); tut.key = key; document.body.classList.add('bub');
    b.classList.toggle('low', key === 'build' || key === 'play' || key === 'upgrade'); // keep the top rows free while building
    App.ui.hint = key === 'upgrade' ? 'tower' : key === 'beam' ? 'beam' : key === 'build' ? 'build' : null;
    if (App.G) App.G.countdownHold = true;
  }
  UI.hideBubble = function () {
    $('bubble').classList.remove('show'); document.body.classList.remove('bub');
    if (App.G) App.G.countdownHold = false;
    App.ui.hint = null;
    if (tut.key !== 'play' && tut.key !== 'build') tut.key = null;
    pump();
  };
  function tutorialFor(n) {
    var G = App.G;
    if (!G.tutorial) return;
    if (G.night && n > 3) return; // campaign tutorial: build, upgrade, beam (night 1 has no tide and no snuffers)
    var d = TUT[n]; if (!d) return;
    if (n !== 1 && LCS.data.seen[n]) return;
    if (n === 1 && G.towers.length) return;
    LCS.data.seen[n] = true; LCS.save();
    UI.showBubble(d[0], d[1]);
  }
  UI.tutorialNext = function (n) { tutorialFor(n); };

  // first night with a new tower or the Lens: say what it is, once per save
  function startHints(G) {
    var d = G.nightDef, seen = LCS.data.seen;
    if (!d || G.daily) return;
    if (G.tutorial && d.n === 1) UI.toast(Story.before(1), 'tide hold', 4500);
    else UI.toast('Night ' + d.n + ' \u00B7 ' + d.name, 'tide', 3200);
    if (G.tutorial) return;
    if (d.newTower && d.newTower !== 'harpoon' && !seen['t-' + d.newTower]) {
      seen['t-' + d.newTower] = true; LCS.save();
      var def = LC.TOWER_DEFS[d.newTower];
      UI.showBubble('Meet the ' + def.name + '. ' + def.blurb + '.', 'hint');
    }
    if (d.newFeature === 'lens' && !seen.bellHint) {
      seen.bellHint = true; LCS.save();
      var bt = 'This is your Storm Bell. Tap it to stun all the fog, reveal what\'s hiding and relight dark towers. It takes a while to recharge.';
      UI.showBubble(bt, 'hint');
    }
  }

  // ---------- events ----------
  UI.onEvent = function (e) {
    var G = App.G;
    switch (e.k) {
      case 'clear':
        track('wave_end', { mode: runMode(G), night: G.night || 0, wave: e.w, lives_lost: Math.max(0, (G._wl == null ? G.lives : G._wl) - G.lives), lives: G.lives, shells: G.shells });
        LCA.play('clear');
        if (G.phase === 'prep') {
          UI.tutorialNext(e.w + 1);
          if (LC.tideTurnsIn(G) === 1) UI.toast('The tide turns next wave, and the fog will change its path', 'tide', 3600);
        }
        break;
      case 'tide':
        LCA.play('tide');
        UI.toast(e.tide === 'high' ? 'High tide! The fog is coming in by sea' : 'Low tide! The fog is back on the beach', 'tide', 3000);
        if (e.tide === 'high' && G.night && !G.tutorial && !LCS.data.seen.tidehint) { LCS.data.seen.tidehint = true; LCS.save(); UI.showBubble('Towers on the sand are waterlogged and fire slower. Tap one, then tap Move to take it somewhere dry.', 'tide'); }
        break;
      case 'first':
        var ed = LC.ENEMY_DEFS[e.type], lg = LCS.data.campaign.log.enemies;
        if (!lg[e.type]) {
          lg[e.type] = true; LCS.save();
          if (!ed.boss) UI.toast(ed.name + ': ' + ed.tip, 'warn', 4600);
        }
        break;
      case 'wave': if (e.bank) { UI.big('A fog bank rolls in'); LCA.play('boss'); } break;
      case 'offer': // Flotsam waits until a tip bubble (the first-flood tip) has been read
        (function wait(n) { setTimeout(function () { if (!(App.G && App.G.offer && !App.ui.overlayOpen)) return; var bb = $('bubble'); if (bb && bb.classList.contains('show') && n < 40) return wait(n + 1); UI.showOffer(); }, n ? 400 : 450); })(0); break;
      case 'picked': LCA.play('upgrade'); break;
      case 'flash': LCA.play('tap'); break;
      case 'lburst': LCA.play('lburst'); if (e.n >= 4) LCA.haptic('upgrade'); break;
      case 'stormbell': LCA.play('boss'); LCA.haptic('life'); break;
      case 'charge': LCA.play('tap'); break;
      case 'boss': LCA.play('boss'); UI.toast('Here comes a Fog Whale!', 'warn', 3000); break;
      case 'defeat': LCA.play('lose'); document.body.classList.add('dusk'); queueEnd(1000); break;
      case 'victory': LCA.play('win'); LCA.haptic('win'); document.body.classList.add('dawn'); queueEnd(1900); break;
      case 'kill': onKill(e, G); break;
      case 'leak': var lf = $('leakfx'); lf.classList.add('on'); setTimeout(function () { lf.classList.remove('on'); }, 120); LCA.play('leak'); LCA.haptic('life'); break;
      case 'douse': UI.toast('A Snuffer put out a tower! Use a Burst or ring the bell to relight it', 'warn', 2600); LCA.play('douse'); break;
      case 'sound': LCA.play('boss'); UI.toast('The Fog Whale breathed out a fog bank! Clear it with a Burst', 'warn', 3200); break;
      case 'charge': LCA.play('ready'); break;
      case 'bellready': LCA.play('ready'); break;
      case 'shoot': LCA.play(e.type); break;
      case 'burst': LCA.play('burst'); break;
      case 'bell': LCA.play('bell'); break;
      case 'horn': LCA.play('horn'); break;
      case 'crab': LCA.play('crab'); break;
      case 'snare': LCA.play('snare'); break;
      case 'mill': LCA.play('mill'); break;
      case 'crack': LCA.play('crack'); break;
      case 'upgrade': LCA.play('upgrade'); LCA.haptic('upgrade'); if (tut.key === 'upgrade') UI.hideBubble(); break;
      case 'sell': LCA.play('sell'); break;
      case 'rewind': LCA.play('rewind'); break;
    }
    if (G && G.tutorial && !G.night && (G.wave === 5 || G.wave === 6) && G.phase === 'wave') LCS.data.tutorialDone = true;
  };
  function queueEnd(ms) {
    var G = App.G; clearTimeout(endTimer);
    endTimer = setTimeout(function () {
      if (App.G !== G) return;
      if (G.phase === 'defeat' && LC.canRewind(G)) showRewind(); else showResults();
    }, ms);
  }

  // ---------- overlays ----------
  function overlay(html, cls) {
    var o = $('overlay'); UI.closeRing(); App.ui.burstArmed = false; o.innerHTML = html; o.classList.add('show'); o.className = 'show' + (cls ? ' ' + cls : '');
    App.ui.overlayOpen = true; document.body.classList.add('ovl'); // the hint bubble waits behind overlays
  }
  UI.closeOverlay = function () {
    var o = $('overlay'); o.classList.remove('show'); o.className = ''; o.innerHTML = ''; App.ui.overlayOpen = false; document.body.classList.remove('ovl');
  };
  function on(sel, fn) { var el = $('overlay').querySelector(sel); if (el) el.addEventListener('click', function (ev) { ev.stopPropagation(); LCA.play('tap'); fn(ev); }); }
  UI.overlay = overlay; UI.on = on; UI.ic = ic;

  // ---------- analytics helpers (events are defined in src/analytics.js) ----------
  function track(name, props) { if (root.LCAn) root.LCAn.track(name, props); }
  UI.track = track;
  function runMode(G) { return G.daily ? 'daily' : G.storm ? 'storm' : 'night'; }
  function towerCounts(G) { var o = {}; G.towers.forEach(function (t) { o[t.type] = (o[t.type] || 0) + 1; }); return o; }
  // a run that was started and then left before it finished
  function trackQuit(G, why) {
    if (!G || G._quit || G.paid || G.phase === 'victory' || G.phase === 'defeat' || !G.wave) return;
    G._quit = true;
    track('quit_mid_night', { mode: runMode(G), night: G.night || 0, wave: G.wave, lives: G.lives, towers: G.towers.length, why: why });
  }
  UI.trackQuit = trackQuit;
  // One-time "Add to Home Screen" tip for iPhone/iPad Safari: Safari clears a site's saved data after 7 days away unless it is installed.
  // ---------- daily streak, next goal ----------
  function dateStr(dt) { var p = function (x) { return (x < 10 ? '0' : '') + x; }; return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate()); }
  function dayOffset(k) { var n = new Date(); n.setDate(n.getDate() + k); return dateStr(n); }
  UI.bumpStreak = function () {
    var d = LCS.data, s = d.dailyStreak || (d.dailyStreak = { last: '', n: 0, best: 0 }), t = dayOffset(0);
    if (s.last === t) return;
    s.n = s.last === dayOffset(-1) ? s.n + 1 : 1; s.last = t; s.best = Math.max(s.best || 0, s.n);
  };
  // streak as shown: it only counts if you played today or yesterday
  UI.streak = function () { var s = LCS.data.dailyStreak; return s && (s.last === dayOffset(0) || s.last === dayOffset(-1)) ? s.n : 0; };
  UI.dailyDone = function (k) { return LCS.data.dailyBest[dayOffset(k)] !== undefined; };
  function hoursLeft() { var n = new Date(), m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1); var mins = Math.max(1, Math.round((m - n) / 60000)); return mins >= 90 ? Math.round(mins / 60) + ' hours' : mins + (mins === 1 ? ' minute' : ' minutes'); }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // a tide's stored key ('2026-12-22', or 'w2026-12-21' for the week) as a person would say it
  function tideName(daily) {
    var p = daily.date.replace(/^w/, '').split('-'), day = MONTHS[p[1] - 1] + ' ' + (+p[2]);
    return daily.weekly ? 'Weekly Tide, week of ' + day : 'Daily Tide, ' + day;
  }
  UI.hoursLeft = hoursLeft;
  // the one thing to do next, shown on the night select and the end screens
  UI.nextGoal = function () {
    var n, N;
    for (n = 1; n <= Camp.last(); n++) if (!Camp.won(n)) { N = LC.NIGHTS[n]; return 'Next: Night ' + n + ' \u00B7 ' + N.name; }
    for (n = 1; n <= Camp.last(); n++) if (Camp.won(n) < 3) return 'For 3 stars on Night ' + n + ': ' + LC.challengeText(n).replace(/^Win/, 'win');
    if (Camp.daily() && !UI.dailyDone(0)) return 'Today\'s Daily Tide is ready to play';
    return Camp.daily() ? 'Next Daily Tide in ' + hoursLeft() : 'Replay any night you like';
  };

  // ---------- share card: a 1080x1350 picture of the board with the result, via the share sheet where there is one ----------
  function gameLink() {
    var c = root.LC_CONFIG && root.LC_CONFIG.siteUrl;
    if (c) return c;
    try { if (/^https?:$/.test(location.protocol)) return location.origin + location.pathname.replace(/[^/]*$/, ''); } catch (e) { /* ignore */ }
    return '';
  }
  UI.shareCard = function (G, r) {
    var W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#16264e'); g.addColorStop(1, '#0A1226'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    var cv = LCR.boardImage(), bw = 900, bh = Math.round(bw * cv.height / cv.width), maxH = 830;
    if (bh > maxH) { bh = maxH; bw = Math.round(bh * cv.width / cv.height); }
    var bx = Math.round((W - bw) / 2), by = 275;
    x.fillStyle = '#0A1226'; x.fillRect(bx - 10, by - 10, bw + 20, bh + 20);
    try { x.drawImage(cv, bx, by, bw, bh); } catch (e) { /* tainted or empty: leave the frame */ }
    x.textAlign = 'center'; x.fillStyle = '#FFD98A'; x.font = '700 84px Fredoka, Nunito, sans-serif'; x.fillText('Lantern Coast', W / 2, 110);
    x.fillStyle = '#dbe6ff'; x.font = '700 42px Nunito, sans-serif';
    x.fillText(G.daily ? tideName(G.daily) : G.storm ? 'Storm Tide' : 'Night ' + G.night + ' \u00B7 ' + G.nightDef.name, W / 2, 175);
    x.fillStyle = r.won ? '#FFD25A' : '#9fb3e6'; x.font = '700 56px Fredoka, Nunito, sans-serif';
    var line = G.daily ? (r.won ? 'Harbor saved' : 'Cleared ' + r.waves + ' of ' + G.total + ' waves') : '\u2605'.repeat(r.stars) + '\u2606'.repeat(3 - r.stars);
    x.fillText(line, W / 2, 232);
    var ty = by + bh + 80;
    x.fillStyle = '#ffffff'; x.font = '700 48px Nunito, sans-serif';
    x.fillText(r.lives + ' lives left \u00B7 ' + r.waves + '/' + G.total + ' waves', W / 2, ty);
    x.fillStyle = '#9fb3e6'; x.font = '700 34px Nunito, sans-serif';
    var link = gameLink().replace(/^https?:\/\//, '').replace(/\/$/, '');
    x.fillText(link || 'Free to start \u00B7 no ads', W / 2, ty + 70);
    return c;
  };
  UI.share = function (G, r, btn) {
    var canvas = UI.shareCard(G, r), link = gameLink();
    var text = G.daily ? LC.shareText(G) : 'Lantern Coast \u00B7 Night ' + (G.night || 12) + ' ' + '\u2605'.repeat(r.stars) + '\u2606'.repeat(3 - r.stars);
    function done(m, how) { track('share', { kind: G.daily ? 'daily' : 'night', method: how }); if (btn) btn.textContent = m; }
    function fallback() {
      try {
        var a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'lantern-coast.png';
        document.body.appendChild(a); a.click(); a.parentNode.removeChild(a);
      } catch (e) { /* ignore */ }
      var t = text + (link ? '\n' + link : '');
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
      done('Image saved, link copied', 'download');
    }
    canvas.toBlob(function (blob) {
      if (!blob) { fallback(); return; }
      var file = null;
      try { file = new File([blob], 'lantern-coast.png', { type: 'image/png' }); } catch (e) { file = null; }
      var data = { title: 'Lantern Coast', text: text, url: link || undefined };
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) data.files = [file];
      if (navigator.share && (data.files || link || text)) {
        navigator.share(data).then(function () { done('Shared', 'sheet'); }, function (e) { if (!e || e.name !== 'AbortError') fallback(); });
      } else fallback();
    }, 'image/png');
  };

  UI.dailyNote = function (n) {
    return '';
  };
  UI.homeTipHtml = function () {
    var d = LCS.data;
    if (d.seen.homeTip || !root.LCAn || root.LCAn.platform() !== 'ios' || root.LCAn.standalone()) return '';
    d.seen.homeTip = true; LCS.save();
    return '<div class="addhome"><b>Keep your progress</b> Tap Share, then Add to Home Screen. Otherwise Safari may clear your save if you\'re away for 7 days. You can also back it up from the menu with a save code.</div>';
  };

  function showRewind() {
    var G = App.G, w = LC.rewindTarget(G);
    LCA.play('lose');
    overlay('<div class="modal"><h2 class="bad">The fog reached the village</h2><p class="sub">Wave ' + G.wave + ' got the better of you. Once a night, you can turn back the tide and try again from wave ' + w + '.</p>' +
      '<button class="btn" id="o-rw">' + ic('ui-rewind') + 'Rewind to wave ' + w + '</button><button class="btn alt" id="o-end">Give up</button></div>');
    on('#o-rw', function () {
      if (LC.rewind(G)) { UI.closeOverlay(); App.ui.selected = null; App.ui.placing = null; LCR.clearFx(); UI.toast('The tide turns back. Wave '  + (G.wave + 1) + ' again', 'tide', 2800); UI.fillAfter(); }
    });
    on('#o-end', showResults);
  }
  UI.fillAfter = function () { cache = {}; };

  function starSvg(on) {
    return '<svg viewBox="0 0 24 24" class="' + (on ? 'on' : '') + '"><path d="M12 2.5l2.9 6 6.6.8-4.8 4.6 1.2 6.5L12 17.2 6.1 20.4l1.2-6.5L2.5 9.3l6.6-.8z" fill="' + (on ? '#FFD25A' : '#27345a') + '" stroke="#0A1226" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }
  UI.starSvg = starSvg;
  UI.starsHtml = function (n) { return starSvg(n >= 1) + starSvg(n >= 2) + starSvg(n >= 3); };

  function stormUnlocked() { return Camp.storm(); }
  function stormBtn() {
    var u = stormUnlocked(), d = LCS.data;
    return '<button class="btn alt storm" id="o-storm"' + (u ? '' : ' disabled') + '><span>Storm Tide<small>' + (u ? 'The Long Night, but tougher \u00B7 best ' + (d.stormStars || 0) + '/3 stars' : 'Win The Long Night to unlock') + '</small></span></button>';
  }
  function title(G) {
    if (G.endless) return 'Endless Long Night';
    if (G.daily) return tideName(G.daily);
    if (G.night) return 'Night ' + G.night + ' \u00B7 ' + (G.storm ? 'Storm Tide' : G.nightDef.name);
    return 'Lantern Coast';
  }

  function pay(G, r) {
    var d = LCS.data, c = d.campaign;
    G.paid = true;
    if (G.daily) track('daily_end', { date: G.daily.date, won: r.won, score: r.score, waves: r.waves, lives: r.lives, secs: Math.round(G.t) });
    else track('night_end', { mode: runMode(G), night: G.night || 12, won: r.won, stars: r.stars, waves: r.waves, lives: r.lives, secs: Math.round(G.t), rewound: !!r.rewound, towers: towerCounts(G) });
    d.pearls += r.pearls; d.runs = (d.runs || 0) + 1; d.tutorialDone = true;
    if (G.daily) {
      var best = d.dailyBest[G.daily.date] || 0;
      G.newBest = r.score > best;
      if (r.score > best) d.dailyBest[G.daily.date] = r.score;
      if (r.score > (d.dailyOverall || 0)) d.dailyOverall = r.score;
      if (!G.daily.weekly) UI.bumpStreak();
    } else if (G.endless) { G.newBest = r.waves > (d.endlessBest || 0); if (G.newBest) d.endlessBest = r.waves;
    } else if (G.storm) { if (r.stars > (d.stormStars || 0)) d.stormStars = r.stars; if (r.won) { d.stormWins = (d.stormWins || 0) + 1; d.stormWon = d.stormWon || {}; d.stormWon[G.night || 12] = 1; } }
    else {
      var n = G.night || 12, prev = c.won[n] || 0;
      if (r.won) {
        G.firstWin = !prev;
        if (r.stars > prev) c.won[n] = r.stars;
        if (n === 12) { if (r.stars > (d.stars || 0)) d.stars = r.stars; d.normalWins = (d.normalWins || 0) + 1; }
        var rw = LC.NIGHTS[n].reward;
        if (G.firstWin && rw.kind === 'pearls') { d.pearls += rw.n; G.bonusPearls = rw.n; }
        if (G.firstWin && rw.kind === 'node') { d.tree = d.tree || {}; d.treeFree = d.treeFree || {}; if (!d.tree[rw.id]) { d.tree[rw.id] = 1; d.treeFree[rw.id] = 1; } }
      }
    }
    LCS.save();
  }

  function resultGoal(G, r) {
    if (G.endless) return '';
    if (G.daily) return (G.daily.weekly ? 'A new Weekly Tide arrives on Monday.' : 'The next Daily Tide is ' + hoursLeft() + ' away.') + (UI.streak() ? ' You\'re on a ' + UI.streak() + '-day streak.' : '');
    if (G.storm) return 'Your best Storm Tide so far is ' + (LCS.data.stormStars || 0) + ' of 3 stars.';
    var n = G.night || 12;
    if (!r.won) return 'Win Night ' + n + ' to ' + (n === 12 ? 'unlock Storm Tide' : n < Camp.last() ? 'unlock Night ' + (n + 1) : 'finish the coast');
    var parts = [];
    if (n >= Camp.last()) parts.push(UI.nextGoal()); // earlier nights already tease the next one below
    return parts.join('<br>');
  }
  UI.resultGoal = resultGoal;
  function showResults() {
    var G = App.G, r = LC.result(G), d = LCS.data;
    if (!G.paid) pay(G, r);
    var html = '<div class="modal res"><div class="rl"><h2 class="' + (r.won ? '' : 'bad') + '">' + (r.won ? 'Victory!' : 'The fog won this time') + '</h2>';
    html += '<div class="ntag">' + title(G) + '</div>';
    if (G.storm) html += '<div><span class="rule storm">Storm Tide</span></div>';
    // the lost fleet: campaign nights only. A first win brings that night's boat home; replays keep the plain lines.
    var sn = !G.daily && !G.storm && !G.endless ? G.night : 0, tale = ''; // the story (or the plain line) heads the button column
    if (sn && r.won && G.firstWin) {
      tale = '<div class="tale"><div class="teller">' + ic(sn === Story.FLEET ? 'who-nan' : 'who-pip', 'face') + '<div><p class="sub story">' + Story.after(sn) + '</p><div class="boats">' + Story.tally(d.campaign.won) + '</div></div></div>' +
        (sn === Story.FLEET ? '<p class="sub ending">' + Story.ENDING + '</p>' : '') + '</div>';
    } else if (sn && !r.won && !Camp.won(sn)) tale = '<div class="teller loss">' + ic('who-pip-worried', 'face') + '<p class="sub story">' + Story.LOSS + '</p></div>';
    else {
      var line = r.won ? (r.lost >= 10 ? 'The lanterns burn, but the harbor took a hit.' : 'The lanterns burn bright. The harbor is safe.') : G.endless ? (r.waves ? 'You held out for ' + r.waves + (r.waves === 1 ? ' wave.' : ' waves.') + (G.newBest ? ' That\'s your best run yet!' : '') : 'The fog got in before you could clear a wave. Have another go!') : 'The village is still standing. Try again.';
      tale = '<div class="teller plain">' + ic(r.won ? 'who-pip' : 'who-pip-worried', 'face') + '<p class="sub story">' + line + '</p></div>';
    }
    if (G.endless) html = html.replace('The fog won this time', 'The fog got through at last');
    if (!G.daily && !G.endless) html += '<div class="stars">' + UI.starsHtml(r.stars) + '</div>';
    html += '<div class="stats">' + (G.endless ? '<span>Waves survived</span><b>' + r.waves + '</b><span>Best run</span><b>' + (d.endlessBest || 0) + (G.newBest ? ' <em>new best!</em>' : '') + '</b>' : '<span>Waves cleared</span><b>' + r.waves + ' / ' + G.total + '</b><span>Lives left</span><b>' + r.lives + '</b>');
    if (G.daily) html += '<span>Score</span><b>' + r.score + '</b><span>Best ' + (G.daily.weekly ? 'this week' : 'today') + '</span><b>' + (d.dailyBest[G.daily.date] || 0) + (G.newBest ? ' <em>new best!</em>' : '') + '</b>';
    else if (!G.endless) html += G.storm ? '<span>Best Storm stars</span><b>' + (d.stormStars || 0) + ' / 3</b>' : '<span>Best stars</span><b>' + Camp.won(G.night || 12) + ' / 3</b>';
    html += '<span class="pe">Pearls earned</span><b style="color:#bfeaff">+' + r.pearls + '</b></div>';
    if (!G.daily && r.won && r.challenge) html += '<div class="dly star-list">' + [[true, 'Win the night'], [r.lost <= 5, 'Lose no more than 5 lives (you lost ' + r.lost + ')'], [r.challengeMet, LC.challengeText(G.night)]].map(function (s) { return '<span class="' + (s[0] ? 'ok' : '') + '">' + (s[0] ? '\u2605 ' : '\u2606 ') + s[1] + '</span>'; }).join('') + '</div>';
    else if (!G.daily && r.won) html += '<div class="dly">One star for winning, two if you lose no more than 5 lives, three if you lose none and never rewind</div>';
    if (!r.won && !G.daily) {
      var worst = null, lk = G.leakBy || {};
      Object.keys(lk).forEach(function (k) { if (!worst || lk[k] > lk[worst]) worst = k; });
      if (worst) {
        var wd = LC.ENEMY_DEFS[worst], who = wd.boss ? (worst === 'oldfog' ? wd.name : 'The ' + wd.name) : wd.name + 's';
        html += '<div class="dly"><b>' + who + '</b> did the most damage and cost you ' + lk[worst] + (lk[worst] === 1 ? ' life. ' : ' lives. ') + wd.tip + '</div>';
      }
    }
    var goal = resultGoal(G, r);
    if (goal) html += '<div class="goal">' + goal + '</div>';
    if (G.daily) {
      html += '<div>' + G.daily.rules.map(function (x) { return '<span class="rule">' + LC.ruleName(x) + '</span>'; }).join('') + '</div>';
    }
    if (r.won && !G.daily) html += UI.homeTipHtml();
    var nxt = (G.night && !G.daily && !G.storm && r.won && G.night < Camp.last()) ? G.night + 1 : 0;
    if (nxt) {
      var nn = LC.NIGHTS[nxt], ne = nn.newEnemy && LC.ENEMY_DEFS[nn.newEnemy];
      html += '<div class="dly tmrw">Tomorrow night: ' + (ne ? 'something new. <span class="sil">' + ic('enemy-' + nn.newEnemy) + '</span> ' + ne.desc.split('.')[0] + '.' : nn.sub + '.') + '</div>';
    }
    // one gold button on top, then the others in rows
    var share = r.won || G.daily ? '<button class="btn alt" id="o-sharecard">Share</button>' : '';
    html += '</div><div class="rr">' + tale;
    if (nxt) html += '<button class="btn" id="o-next">Next night<small>Night ' + nxt + ' \u00B7 ' + LC.NIGHTS[nxt].name + '</small></button><div class="row2"><button class="btn alt" id="o-again">Replay this night</button>' + share + '</div>';
    else html += '<button class="btn" id="o-again">' + (r.won ? 'Play again' : 'Try again') + '</button>';
    if (G.night === 12 && !G.daily && !G.storm && r.won) html += stormBtn();
    if (G.daily) html += '<div class="row2"><button class="btn alt" id="o-copy">Copy result</button>' + share + '</div><textarea class="share" id="o-share" readonly style="display:none"></textarea>';
    html += '<div class="row2"><button class="btn alt" id="o-nights">All nights</button><button class="btn alt" id="o-vil">Village</button>' + (nxt || G.daily ? '' : share) + '</div></div></div>';
    overlay(html);
    on('#o-sharecard', function () { UI.share(G, r, $('o-sharecard')); });
    on('#o-again', function () { UI.startRun(G.endless ? 'endless' : G.daily ? (G.daily.weekly ? 'weekly' : 'daily') : G.storm ? 'storm' : 'night', G.night || 12); });
    on('#o-next', function () { if (G.firstWin && !G.revealShown && UI.showReveal) { G.revealShown = true; UI.showReveal(G, r); return; } UI.startRun('night', nxt); });
    on('#o-storm', function () { if (stormUnlocked()) UI.startRun('storm', 12); });
    on('#o-nights', function () { UI.showNights(); });
    on('#o-vil', function () { showVillage(showResults); });
    on('#o-copy', function () {
      track('share', { kind: 'daily', method: 'copy' });
      var txt = LC.shareText(G), btn = $('o-copy'), ta = $('o-share'), done = false;
      function fallback() { ta.style.display = 'block'; ta.value = txt; ta.focus(); ta.select(); try { ta.setSelectionRange(0, 9999); } catch (e) { /* ignore */ } btn.textContent = 'Copy the text below'; }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () { btn.textContent = 'Copied'; }, fallback); done = true;
        }
      } catch (e) { done = false; }
      if (!done) fallback();
    });
  }
  UI.showResults = showResults;

  // everything the sim needs from the save: rebuilt buildings with their chosen perk, plus the Keeper tree
  UI.meta = function (d) {
    var m = {}, ks = d.tree || {};
    Object.keys(LC.UPGRADES).forEach(function (id) {
      if (!d.upgrades[id]) return;
      var p = (d.perks || {})[id] === 'b' ? 'b' : 'a';
      m[id === 'lamp' ? (p === 'a' ? 'lampA' : 'lampB') : (p === 'a' ? id : id + 'B')] = 1;
    });
    LC.KEEPER_TREE.forEach(function (n) { if (ks[n.id]) m[n.id] = 1; });
    return m;
  };
  function showVillage(back) {
    var d = LCS.data; d.perks = d.perks || {}; d.tree = d.tree || {};
    var html = '<div class="modal vil"><div class="vh"><button class="bk-btn" id="o-back" aria-label="' + (back ? 'Back' : 'Close') + '">' + (back ? '&lsaquo;' : '&times;') + '</button><h2>Lantern Village</h2><div class="pearls">' + ic('ui-pearl', 'pearl') + '<span id="pc">' + d.pearls + '</span> pearls</div></div><div class="vcols"><div class="vl"><h3 class="kt">Rebuild the village</h3>';
    var order = ['chapel', 'netloft', 'lamp', 'seawall', 'shipwright'], next = null, pick = ['seawall', 'netloft', 'shipwright', 'lamp', 'chapel'];
    pick.forEach(function (id) { if (!d.upgrades[id] && !next) next = id; });
    order.forEach(function (id) {
      var u = LC.UPGRADES[id], own = !!d.upgrades[id], can = d.pearls >= u.cost, pk = d.perks[id] === 'b' ? 'b' : 'a';
      var who = '';
      Object.keys(Story.VILLAGERS).forEach(function (vn) { var v = Story.VILLAGERS[vn]; if (v.building === id && Camp.won(+vn)) who = '<div class="home">' + (v.art ? ic(v.art, 'face') : '') + '<span>' + v.name + ' is home</span></div>'; });
      html += '<div class="bld ' + (own ? 'own' : 'off') + '"><div class="hi">' + ic('bld-' + id) + (own ? '<div class="owned">Rebuilt</div>' : '') + '</div><div class="tx"><div class="th"><div class="tn">' + u.name + '</div>' + who + '</div>';
      if (own) html += '<div class="perks"><button data-p="' + id + ':a" class="' + (pk === 'a' ? 'on' : '') + '">' + u.a + '</button><button data-p="' + id + ':b" class="' + (pk === 'b' ? 'on' : '') + '">' + u.b + '</button></div></div>';
      else html += '<div class="td">' + u.a + ', or ' + (/^(Storm|Lamp)/.test(u.b) ? u.b : u.b.charAt(0).toLowerCase() + u.b.slice(1)) + '</div></div><button data-b="' + id + '"' + (can ? '' : ' disabled') + '>' + ic('ui-pearl', 'pearl') + u.cost + '</button>';
      html += '</div>';
    });
    if (next) {
      var nu = LC.UPGRADES[next], need = nu.cost - d.pearls;
      html += '<div class="hint">Next up is the ' + nu.name + '.' + (need > 0 ? ' You need ' + need + ' more ' + (need === 1 ? 'pearl' : 'pearls') + ', and you earn them by clearing waves.' : '') + '</div>';
    } else html += '<div class="hint">The whole village is rebuilt! Choose one perk for each building. You can switch between nights.</div>';
    html += '</div><div class="vr"><h3 class="kt">Your lighthouse</h3><div class="ktree">';
    LC.KEEPER_TREE.forEach(function (n) {
      var own = !!d.tree[n.id];
      html += '<button class="kn ' + (own ? 'own' : '') + '" data-k="' + n.id + '"' + (!own && d.pearls < n.cost ? ' disabled' : '') + '>' + ic('lens-' + n.id.replace(/^k_/, ''), 'kni') + '<span class="kx"><b>' + n.name + '</b><span>' + n.desc + '</span></span><i>' + (own ? 'Owned' : ic('ui-pearl', 'pearl') + n.cost) + '</i></button>';
    });
    html += '</div><button class="btn dim" id="o-respec">Reset the lighthouse and get your pearls back</button>';
    html += '<div class="dly">Changes start on your next night.</div></div></div></div>';
    overlay(html);
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-b]'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var id = b.getAttribute('data-b'), u = LC.UPGRADES[id];
        if (d.pearls >= u.cost && !d.upgrades[id]) { d.pearls -= u.cost; d.upgrades[id] = 1; LCS.save(); LCA.play('upgrade'); showVillage(back); }
      });
    });
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-p]'), function (b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); var p = b.getAttribute('data-p').split(':'); d.perks[p[0]] = p[1]; LCS.save(); LCA.play('tap'); showVillage(back); });
    });
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-k]'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var id = b.getAttribute('data-k'), n = LC.KEEPER_TREE.filter(function (q) { return q.id === id; })[0];
        if (!d.tree[id] && d.pearls >= n.cost) { d.pearls -= n.cost; d.tree[id] = 1; LCS.save(); LCA.play('upgrade'); showVillage(back); }
      });
    });
    on('#o-respec', function () {
      d.treeFree = d.treeFree || {};
      LC.KEEPER_TREE.forEach(function (n) { if (d.tree[n.id] && !d.treeFree[n.id]) { d.pearls += n.cost; } });
      d.tree = {}; for (var fk in d.treeFree) d.tree[fk] = 1; LCS.save(); showVillage(back);
    });
    on('#o-back', function () { if (back) back(); else UI.closeOverlay(); });
  }
  UI.showVillage = showVillage;

  function showMenu() {
    var ui = App.ui; ui.paused = true;
    var G = App.G, html = '<div class="modal mn"><h2>Lantern Coast</h2>';
    if (G.daily) html += '<p class="sub">You\'ve paused the ' + tideName(G.daily) + '.<br>' + G.daily.rules.map(function (x) { return '<span class="rule">' + LC.ruleName(x) + '</span>'; }).join('') + '</p>';
    else html += '<p class="sub">You\'ve paused ' + (G.endless ? 'the ' : '') + title(G).replace(' \u00B7 ', ', ') + '.</p>';
    html += '<button class="btn" id="o-res">Resume</button><button class="btn alt" id="o-rst">Restart</button>' +
      '<button class="btn alt" id="o-nights">All nights</button>' +
      '<div class="row2"><button class="btn alt" id="o-vil">Village</button><button class="btn alt" id="o-log">Keeper\'s Log</button></div>' +
      '<div class="row2"><button class="btn dim" id="o-snd">Sound: ' + (LCA.muted ? 'off' : 'on') + '</button><button class="btn dim" id="o-mus">Music: ' + (LCS.data.musicOff ? 'off' : 'on') + '</button></div>' +
      '<div class="row2"><button class="btn dim" id="o-hap">Vibration: ' + (LCA.hapticsOn ? 'on' : 'off') + '</button><button class="btn dim" id="o-an">Analytics: ' + (LCS.data.analyticsOff ? 'off' : 'on') + '</button></div>' +
      (Camp.won(5) >= 1 ? '<div class="row2"><button class="btn dim" id="o-keep">Auto-Burst: ' + (LCS.data.keeper ? 'on' : 'off') + '</button></div>' : '') +
      '<button class="btn dim' + (Camp.won(5) >= 1 ? '' : ' wide') + '" id="o-save">Save code<small>Back up your progress or move it to another phone</small></button></div>';
    overlay(html);
    var armed = false;
    on('#o-res', function () { ui.paused = false; UI.closeOverlay(); });
    on('#o-rst', function () {
      if (!armed) { armed = true; $('o-rst').textContent = 'Tap again to restart'; return; }
      UI.startRun(App.mode, App.night);
    });
    on('#o-nights', function () { UI.showNights(showMenu); });
    on('#o-vil', function () { showVillage(showMenu); });
    on('#o-log', function () { UI.showLog(showMenu); });
    on('#o-an', function () { LCS.data.analyticsOff = !LCS.data.analyticsOff; LCS.save(); $('o-an').textContent = 'Analytics: ' + (LCS.data.analyticsOff ? 'off' : 'on'); });
    on('#o-save', function () { UI.showSaveCode(showMenu); });
    on('#o-mus', function () { LCS.data.musicOff = !LCS.data.musicOff; LCA.setMusic(!LCS.data.musicOff); LCS.save(); $('o-mus').textContent = 'Music: ' + (LCS.data.musicOff ? 'off' : 'on'); });
    on('#o-keep', function () { LCS.data.keeper = !LCS.data.keeper; LCS.save(); $('o-keep').textContent = 'Auto-Burst: ' + (LCS.data.keeper ? 'on' : 'off'); });
    on('#o-hap', function () { LCA.hapticsOn = !LCA.hapticsOn; LCS.data.haptics = LCA.hapticsOn; LCS.save(); $('o-hap').textContent = 'Vibration: ' + (LCA.hapticsOn ? 'on' : 'off'); LCA.haptic('build'); });
    on('#o-snd', function () { LCA.setMuted(!LCA.muted); LCS.data.muted = LCA.muted; LCS.save(); $('o-snd').textContent = 'Sound: ' + (LCA.muted ? 'off' : 'on'); });
  }
  UI.showMenu = showMenu;

  // ---------- run lifecycle ----------
  function todayStr() {
    var n = new Date(), p = function (x) { return (x < 10 ? '0' : '') + x; };
    return n.getFullYear() + '-' + p(n.getMonth() + 1) + '-' + p(n.getDate());
  }
  // mode: 'night' (with night 1-12), 'storm' (The Long Night, harder) or 'daily'. 'normal' is the old name for The Long Night.
  UI.startRun = function (mode, night, opts) {
    opts = opts || {};
    clearTimeout(endTimer);
    trackQuit(App.G, 'left');
    var d = LCS.data, ui = App.ui;
    if (mode === 'normal') { mode = 'night'; night = 12; }
    if (mode === 'storm') night = night >= 1 && night <= Camp.last() ? night : 12;
    if (!opts.quiet && !opts.loadout && mode !== 'endless') {
      var pool = null, lock = null, nd = LC.NIGHTS[night];
      if (mode === 'daily' || mode === 'weekly') pool = LC.TOWER_ORDER.filter(function (t) { return Camp.tower(t) || t === 'bell'; });
      else if (nd && night >= 7) { pool = nd.towers.slice(); lock = night < 12 ? nd.newTower : null; }
      if (pool && pool.length > LOADOUT) { UI.showLoadout(pool, lock, nd && mode === 'night' ? nd.tides : null, function (pick) { var o2 = {}; for (var k in opts) o2[k] = opts[k]; o2.loadout = pick; UI.startRun(mode, night, o2); }, nd && mode === 'night' ? night : 0); return; }
    }
    var daily = mode === 'daily' ? LC.dailyInfo(todayStr()) : mode === 'weekly' ? LC.weeklyInfo(LC.weekStart(Date.now())) : null, endless = mode === 'endless';
    night = daily || endless ? 0 : Math.max(1, Math.min(Camp.last(), night || 1));
    App.mode = mode; App.night = night || App.night;
    var seed = daily ? daily.seed : ((Date.now() / 1000) | 0);
    var tutorial = !daily && night === 1 && !d.tutorialDone && !opts.quiet;
    var storm = mode === 'storm' && !daily;
    var towers = opts.loadout || (daily ? LC.TOWER_ORDER.filter(function (t) { return Camp.tower(t) || t === 'bell'; }) : null);
    var G = LC.newGame({ seed: seed, noBargains: (daily || endless) && Camp.won(6) < 1, meta: daily ? {} : UI.meta(d), daily: daily, tutorial: tutorial, storm: storm, night: night, towers: towers || undefined, endless: endless, keeper: !!d.keeper && Camp.won(5) >= 1 });
    document.body.classList.remove('dawn', 'dusk'); ui.slowUntil = 0;
    G.lit = d.upgrades;
    App.G = G;
    ui.hauling = null; ui.placing = null; ui.selected = null; ui.hover = null; ui.hint = null; ui.paused = false; ui.lensOpen = false; down = null;
    LCR.clearFx();
    LCR.beamRGB = Camp.won(10) ? '190,224,255' : null; // Night 10 reward: moonlight lamp
    UI.closeOverlay(); UI.messagesReset(); UI.hideBubble(); $('tops').querySelectorAll('.pill').forEach(function (n) { n.remove(); });
    cache = {}; tut.on = tutorial; tut.key = null;
    UI.closeRing(); ui.burstArmed = false;
    $('pvg').textContent = hasGoal(G) ? '\u2605 ' + LC.challengeText(G.night) : ''; // the third-star goal
    hideRules();
    if (opts.quiet) return;
    if (endless) UI.toast('The waves never stop. How long can you last?\n' + Story.MODES.endless, 'tide two', 4800);
    if (daily) track('daily_start', { date: daily.date }); else track('night_start', { mode: mode, night: night, tutorial: !!tutorial });
    if (daily) showRules(daily.weekly ? 'This week\'s twists' : 'Today\'s twists', daily.rules.map(function (x) { return [LC.ruleName(x), ruleDef(x).desc + '.']; }));
    else if (storm) {
      var sr = LC.stormRule(night), sd = sr && ruleDef(sr);
      showRules('Storm Tide rules', [['Rough sea', 'The fog is faster and gets tougher as the night goes on.'], ['Short rope', 'You only have 15 lives.']].concat(sd ? [[sd.name, sd.desc + '.']] : []), Story.MODES.storm);
    }
    else startHints(G);
    if (tutorial) tutorialFor(1);
  };
  // after a fresh page load: the very first launch goes straight into Night 1, everyone else lands on the night select
  UI.boot = function () {
    var first = !Camp.started(), pe = root.LCAn ? root.LCAn.platform() : '';
    var logged = false;
    function appOpen(persisted) {
      if (logged) return; logged = true;
      track('app_open', { first: first, platform: pe, standalone: root.LCAn ? root.LCAn.standalone() : false, persisted: !!persisted, night: Camp.next(), runs: LCS.data.runs || 0 });
    }
    LCS.requestPersist().then(appOpen); setTimeout(appOpen, 700);
    if (!Camp.started()) { UI.startRun('night', 1); return; }
    var n = Camp.next();
    UI.startRun('night', n, { quiet: true });
    UI.showNights();
  };

  // ---------- input ----------
  var cv;
  function ptr(ev) {
    var r = cv.getBoundingClientRect(), T = LCR.L.T;
    var x = ev.clientX - r.left, y = ev.clientY - r.top + (LCR.L.cy || 0); // the canvas is a cropped view: add the cropped-off top rows back
    return { x: x, y: y, c: Math.floor(x / T), r: Math.floor(y / T), tx: x / T, ty: y / T };
  }
  function beamAngle(p) {
    var lp = LC.LAMP_POS, dx = p.tx - lp.x, dy = p.ty - lp.y;
    if (dx * dx + dy * dy < 0.09) return App.G.beam.angle;
    return Math.atan2(dy, dx);
  }
  function flashAt(p) {
    if (LC.castSpot(App.G, p.tx, p.ty) && tut.key === 'beam') UI.hideBubble();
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
      if (!tw) ui.aim = { tx: p.tx, ty: p.ty };
    });
    cv.addEventListener('pointermove', function (ev) {
      var G = App.G, ui = App.ui, p = ptr(ev);
      if (ui.placing) ui.hover = { c: p.c, r: p.r };
      if (!down || down.id !== ev.pointerId) return;
      if (ui.aim) ui.aim = { tx: p.tx, ty: p.ty };
      if (ui.placing) return;
    });
    function up(ev, cancel) {
      if (!down || down.id !== ev.pointerId) return;
      var G = App.G, ui = App.ui, p = ptr(ev), d = down; down = null; ui.aim = null;
      if (cancel) return;
      if (ui.placing) { UI.tryPlace(p.c, p.r); return; }
      // a tap on a doused tower mid-wave is a Flash over it (that is how it relights), not a tower panel
      if (d.tower && G.towers.indexOf(d.tower) >= 0 && d.tower.doused > G.t && G.phase === 'wave' && G.ab.charges >= 1) { ui.selected = null; flashAt({ tx: d.tower.x, ty: d.tower.y }); return; }
      if (d.tower && G.towers.indexOf(d.tower) >= 0) {
        UI.closeRing(); ui.burstArmed = false;
        ui.selected = d.tower; ui.placing = null; ui.lensOpen = false; LCA.play('tap');
        if (tut.key === 'upgrade') { /* keep bubble until upgrade */ }
      } else {
        // a tap that only closes a panel or the build ring never fires; a tap on an empty buildable tile opens the ring,
        // unless the Burst is armed
        var closing = !!ui.selected || ui.lensOpen || !!ui.ring; ui.selected = null;
        if (ui.ring) { UI.closeRing(); LCA.play('tap'); return; }
        if (ui.burstArmed) { ui.burstArmed = false; flashAt(p); return; }
        if (!d.tower && !closing) {
          if (ringBuildable(G, p.c, p.r)) UI.openRing(p.c, p.r); // a tap on a build spot always opens the ring; Burst only fires from the sea or when armed
          else if (G.enemies.length) flashAt(p);
        }
      }
    }
    cv.addEventListener('pointerup', function (ev) { up(ev, false); });
    cv.addEventListener('pointercancel', function (ev) { up(ev, true); });
    cv.addEventListener('pointerleave', function (ev) { if (App.ui.placing) App.ui.hover = null; });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  // called every frame: long-press -> beam on tower tiles
  // final upgrade: pick one of two capstones (the sim's upgrade(G, t, branch))
  var LOADOUT = 6;
  // Loadout: from Night 7 pick six towers before the night, with the tide forecast in view. The night's new tower is locked in.
  var FOG_COUNTER = { puff: ['net', 'mortar'], crawler: ['mortar', 'net'], snuffer: ['bell', 'lamppost'], drifter: ['net', 'bell'], shellback: ['mortar', 'crabpot', 'kelp'], fogwhale: ['net', 'foghorn'], oldfog: ['net', 'foghorn'] };
  UI.showLoadout = function (pool, lock, tides, go, nightN) {
    var d = LCS.data, saved = (d.loadout || []).filter(function (t) { return pool.indexOf(t) >= 0 && t !== lock; });
    var pick = lock ? [lock] : [];
    saved.forEach(function (t) { if (pick.length < LOADOUT) pick.push(t); });
    pool.forEach(function (t) { if (pick.length < LOADOUT && pick.indexOf(t) < 0) pick.push(t); });
    var html = '<div class="modal br lo"><h2>Pick six towers</h2><p class="sub">' + (lock ? LC.TOWER_DEFS[lock].name + ' is new, so it\'s coming along. ' : '') + 'You can pick again before every night.</p>';
    var fresh = {}, ndn = nightN && LC.NIGHTS[nightN], wv = function (o) { return o && (o.waves || (o.n >= 8 ? LC.WAVES : null)); };
    if (ndn && wv(ndn)) {
      var seenBefore = {}, tonight = [];
      for (var q = 1; q < nightN; q++) { var o = LC.NIGHTS[q]; if (wv(o)) wv(o).forEach(function (gs) { (gs || []).forEach(function (g) { seenBefore[g[0]] = 1; }); }); }
      wv(ndn).forEach(function (gs) { (gs || []).forEach(function (g) { if (tonight.indexOf(g[0]) < 0) tonight.push(g[0]); }); });
      html += '<div class="lofog">';
      tonight.forEach(function (t) { var isNew = !seenBefore[t]; if (isNew) (FOG_COUNTER[t] || []).forEach(function (x) { fresh[x] = t; }); html += '<span class="pvi' + (isNew ? ' nw' : '') + '" title="' + LC.ENEMY_DEFS[t].name + '">' + ic('enemy-' + t) + '<em>' + LC.ENEMY_DEFS[t].name + '</em></span>'; });
      var td = ndn.tides || 'LLLHHHLLLHHHLLL', turns = 0; for (var i2 = 1; i2 < td.length; i2++) if (td.charAt(i2) !== td.charAt(i2 - 1)) turns++;
      html += '<small>' + (turns ? 'Tide turns ' + (turns === 1 ? 'once' : turns + ' times') : 'No tide tonight') + '</small></div>';
    }
html += '<div class="brs" id="lo">';
    pool.forEach(function (t) { var D = LC.TOWER_DEFS[t]; html += '<button class="brb" data-t="' + t + '">' + ic('tower-' + t, 'ti') + '<b>' + D.name + '</b><span>' + (D.bd || D.desc || '') + '</span>' + (fresh[t] ? '<small class="cnt">Good against ' + LC.ENEMY_DEFS[fresh[t]].name + '</small>' : '') + '</button>'; });
    html += '</div><button class="btn" id="lo-go">Start</button></div>';
    overlay(html);
    function paint() {
      Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-t]'), function (b) {
        var t = b.getAttribute('data-t'), on_ = pick.indexOf(t) >= 0;
        b.style.opacity = on_ ? 1 : 0.45; b.style.outline = on_ ? '2px solid #f4c15d' : 'none';
      });
      var go_ = $('lo-go'); go_.disabled = pick.length !== LOADOUT; go_.textContent = pick.length === LOADOUT ? 'Start the night' : 'Pick ' + (LOADOUT - pick.length) + ' more';
    }
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-t]'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var t = b.getAttribute('data-t'); if (t === lock) return;
        var i = pick.indexOf(t); if (i >= 0) pick.splice(i, 1); else if (pick.length < LOADOUT) pick.push(t);
        paint();
      });
    });
    on('#lo-go', function () { if (pick.length !== LOADOUT) return; d.loadout = pick.slice(); LCS.save(); UI.closeOverlay(); go(pick.slice()); });
    paint();
  };
  UI.showBranch = function (t) {
    var G = App.G, def = LC.TOWER_DEFS[t.type], cost = LC.upgradeCost(G, t), opts = [def.levels[2], def.alt];
    var html = '<div class="modal br"><h2>Choose the last upgrade</h2><p class="sub">Your ' + def.name + ' can go one of two ways. ' + (cost ? 'Either one costs ' + cost + ' shells.' : 'This one\'s free.') + '</p><div class="brs">';
    opts.forEach(function (o, i) {
      var what = tstats(G, { type: t.type, level: 2, branch: i, c: t.c, r: t.r });
      html += '<button class="brb pick" data-i="' + i + '"' + (G.shells < cost ? ' disabled' : '') + '>' + '<span class="tw">' + ic('tower-' + t.type, 'ti') + ic('cap-' + t.type + '-' + i, 'cap') + '</span><b>' + o.name + '</b><span>' + o.bd + '</span><small>' + what + '</small></button>';
    });
    html += '</div><button class="btn dim" id="br-x">Not now</button></div>';
    overlay(html);
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-i]'), function (b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); if (LC.upgrade(G, t, +b.getAttribute('data-i'))) { cache.tkey = null; } UI.closeOverlay(); LCA.play('upgrade'); });
    });
    on('#br-x', function () { UI.closeOverlay(); });
  };
  // Flotsam: three cards washed up at each tide turn, keep one
  UI.showOffer = function () {
    var G = App.G, o = G.offer; if (!o) return;
    var html = '<div class="modal br"><h2>Something washed ashore</h2><p class="sub">Choose one to keep, then the tide turns.</p><div class="brs">';
    o.cards.forEach(function (c, i) {
      var d = LC.FLOTSAM[c.id], desc = c.id === 'driftwood' && c.type ? 'A free ' + LC.TOWER_DEFS[c.type].name + ', whenever you want it' : d.desc;
      html += '<button class="brb pick ' + d.kind + '" data-i="' + i + '">' + ic(c.type ? 'tower-' + c.type : 'flot-' + c.id, 'ti') + '<b>' + d.name + '</b><span>' + desc + '</span><small>' + (d.kind === 'gift' ? 'Gift' : d.kind === 'boost' ? 'All night' : 'Bargain') + '</small></button>';
    });
    html += '</div></div>';
    overlay(html);
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-i]'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var c = o.cards[+b.getAttribute('data-i')];
        if (LC.pickFlotsam(G, +b.getAttribute('data-i'))) { track('flotsam', { id: c.id, night: G.night || 0 }); UI.toast(LC.FLOTSAM[c.id].name + ': ' + LC.FLOTSAM[c.id].desc, 'tide', 2600); }
        UI.closeOverlay();
      });
    });
  };
  UI.tick = function () {
    // Night 1: show the signature verb in wave 1, as soon as the sturdy Wisp is on the board
    var G0 = App.G;
    if (G0 && G0.tutorial && G0.night === 1 && G0.wave === 1 && G0.phase === 'wave' && G0.waveT > 2 && !LCS.data.seen.beam1 && !App.ui.overlayOpen) {
      LCS.data.seen.beam1 = true; LCS.save();
      UI.showBubble('Tap where the fog bunches up to hit it with a burst of light. The more you catch, the harder it hits.', 'beam');
    }
    if (msgQ.length) pump();
  };

  UI.init = function () {
    UI.fillIcons();
    bindInput();
    LCA.setMuted(!!LCS.data.muted);
    LCA.setMusic(!LCS.data.musicOff);
    LCA.hapticsOn = LCS.data.haptics === undefined ? LCA.inApp() : !!LCS.data.haptics;
    var rg = $('ring');
    rg.addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target.closest('.rb') : null;
      if (el) ringPick(el.getAttribute('data-type'));
    });
    ['pointerover', 'pointerdown'].forEach(function (n) { rg.addEventListener(n, function (ev) { var el = ev.target.closest ? ev.target.closest('.rb') : null; if (el) ringPreview(el.getAttribute('data-type')); }); });
    ['pointerout', 'pointerup', 'pointercancel'].forEach(function (n) { rg.addEventListener(n, function () { ringPreview(null); }); });
    rg.addEventListener('pointerdown', function (ev) { LCA.unlock(); ev.stopPropagation(); });
    $('beamwrap').addEventListener('click', function () {
      var G = App.G, ui = App.ui; LCA.unlock();
      if (G.phase !== 'wave' && G.phase !== 'prep') return;
      if (G.ab.charges < 1) { UI.toast('Your Burst is still recharging', 'warn', 1200); return; }
      UI.closeRing(); ui.selected = null; ui.burstArmed = !ui.burstArmed; LCA.play('tap');
      if (ui.burstArmed) UI.toast('Now tap the fog', null, 1400);
    });
    $('b-next').addEventListener('click', function () { LCA.unlock(); UI.callWave(); });
    $('b-up').addEventListener('click', function () {
      var G = App.G, t = App.ui.selected;
      if (t && t.level === 1 && LC.TOWER_DEFS[t.type].alt) { UI.showBranch(t); return; } // the last upgrade is a choice of two
      if (t && LC.upgrade(G, t)) { cache.tkey = null; }
    });
    $('b-haul').addEventListener('click', function () {
      var t = App.ui.selected; if (!t || !LC.haulReady(App.G)) return;
      App.ui.hauling = t; App.ui.placing = t.type; App.ui.selected = null; App.ui.hover = null;
      UI.toast('Tap a free spot to move this tower. It\'s free, once per tide', 'tide', 2400);
    });
    $('b-sell').addEventListener('click', function () {
      var G = App.G, t = App.ui.selected;
      if (t) { LC.sell(G, t); App.ui.selected = null; }
    });
    bindPreview();
    $('pvstar').addEventListener('click', tapStar);
    $('rules').addEventListener('click', function () { LCA.unlock(); LCA.play('tap'); hideRules(); });
    $('b-bell').addEventListener('click', function () { LCA.unlock(); LC.castBell(App.G); });
    $('b-lens').addEventListener('click', function () { if (LC.buyLens(App.G)) cache.lkey = null; });
    $('b-lx').addEventListener('click', function () { openLens(false); });
    $('b-x').addEventListener('click', function () { App.ui.selected = null; LCA.play('tap'); });
    $('b-pause').addEventListener('click', function () { LCA.unlock(); LCA.play('tap'); showMenu(); });
    $('b-fast').addEventListener('click', function () { LCA.unlock(); App.ui.speed = App.ui.speed === 1 ? 2 : 1; LCA.play('tap'); });
    $('bubble').addEventListener('click', function () {
      if (tut.key === 'play') return;
      UI.hideBubble();
    });
    $('bubble').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    $('overlay').addEventListener('pointerdown', function (e) { LCA.unlock(); });
  };

})(window);
