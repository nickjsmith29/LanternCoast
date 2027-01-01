/* Lantern Coast - HUD, panels, overlays, input, tutorial. */
(function (root) {
  'use strict';
  var performance = root.LCHold.clock, setTimeout = root.LCHold.after, clearTimeout = root.LCHold.clear; // stands still while the game can't be seen (hold.js)
  var Keep = root.LCKeep, LC = root.LC, LCS = root.LCS, LCA = root.LCA, LCR = root.LCR, LCArt = root.LCArt, Story = root.LCStory;
  function $(id) { return document.getElementById(id); }
  var App = root.App = {
    G: null, mode: 'night', night: 1,
    ui: { placing: null, selected: null, hover: null, hint: null, paused: false, speed: 1, reduceMotion: false, lensOpen: false }
  };
  var UI = root.LCUI = {};
  (function () { // the system's "reduce motion" switch, at start and whenever it changes
    var mq = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)'); if (!mq) return;
    function set() { App.ui.reduceMotion = mq.matches; }
    set(); if (mq.addEventListener) mq.addEventListener('change', set); else if (mq.addListener) mq.addListener(set);
  })();
  var cache = {};
  var tut = { on: false, key: null };
  var down = null;
  var endTimer = 0;
  var READY = 'Ready? Tap Start and the fog will come.';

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
  var msgQ = [], pillEl = null, pillT = 0, pillMust = null, pillAt = 0; // a 'must' message on show, and since when
  function bubbleOn() { return $('bubble').classList.contains('show'); }
  function msgBusy() { return !!pillEl || bubbleOn(); }
  function clearPill() { clearTimeout(pillT); if (pillEl && pillEl.parentNode) pillEl.parentNode.removeChild(pillEl); pillEl = pillMust = null; }
  function pump() {
    var now = performance.now();
    msgQ = msgQ.filter(function (m) { return m.keep || now - m.t < 9000; });
    if (msgBusy() || !msgQ.length || (App.ui && App.ui.overlayOpen) || (firstTide && LCR.sweeping())) return;
    msgQ.sort(function (a, b) { return b.pri - a.pri || a.t - b.t; });
    var i = 0; while (i < msgQ.length && msgQ[i].arrows && !LCR.comingTide(App.G)) i++; // the water is still moving: no arrows yet
    if (i === msgQ.length) return;
    var m = msgQ.splice(i, 1)[0];
    if (m.bubble && !stillTrue(m.key)) { pump(); return; } // the thing it asks for can't be done any more
    if (m.key === 'build' && App.G && App.G.towers.length) { m.text = READY; m.key = 'play'; } // built while the opening story line was up
    if (m.bubble) showBubbleNow(m.text, m.key); else { showPill(m.text, m.cls, m.ms); if (m.keep) { pillMust = m; pillAt = performance.now(); } }
  }
  // live: for a message with a number in it, what it should say now, or null once there is nothing true left to say
  function showPill(text, cls, ms, live) {
    clearPill();
    var el = document.createElement('div');
    el.className = 'pill ' + (cls || ''); el.textContent = text; el.live = live;
    $('tops').insertBefore(el, $('tops').firstChild);
    pillEl = el;
    midPlace();
    pillT = setTimeout(function () { if (pillEl === el) { clearPill(); pump(); } }, ms || 2200, true); // true: its whole time again after a hold
  }
  UI.toast = function (text, cls, ms, live) { // live: only for a short reply, which is never queued
    ms = ms || 2200;
    if (ms <= 1600) { showPill(text, cls, ms, live); return; }
    var pri = /^tide( mv)?$/.test(cls) ? 2 : 1;
    if (pillEl && pri > 1 && pillEl.className.indexOf('tide') < 0) clearPill();
    var must = / must\b/.test(cls || ''), arrows = / arrows\b/.test(cls || ''); // said only once, so it waits its turn however long the queue is
    msgQ.push({ text: text, cls: cls, ms: ms, pri: arrows ? 2.5 : pri, t: performance.now(), keep: must || arrows, arrows: arrows }); // goes ahead of a tip
    msgQ = msgQ.filter(function (m, i) { return m.keep || i >= msgQ.length - 4; });
    pump();
  };
  // the answer to a tap is shown at once, tip or no tip; a message that is only said once waits for another turn
  function sayNow(text, cls, ms, live) {
    if (pillMust && performance.now() - pillAt < pillMust.ms * 0.7) msgQ.push(pillMust);
    showPill(text, cls, ms, live);
  }
  // a reply to a tap that keeps being repeated: said twice a night, after that the button just shakes
  function nag(G, key, text, cls, ms, el) {
    var said = G.said || (G.said = {});
    said[key] = (said[key] || 0) + 1;
    if (said[key] <= 2) { sayNow(text, cls, ms); return; }
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  }
  UI.messagesReset = function () { msgQ.length = 0; clearPill(); unclear(); };
  UI.pumpMessages = pump;
  // the arrows come up with the line that names them: not while it is still waiting its turn
  function arrowsQueued() { return msgQ.some(function (m) { return m.arrows; }); }
  UI.holdArrows = function () { return !bubbleOn() && arrowsQueued(); }; // a tip that stays up never hides them for long
  // "Wave 4 cleared!" has its own place, at the foot of the board: under the last row, clear of the messages above and the
  // buttons beside it. It goes away by itself.
  var clearT = 0, clearSaid = '';
  function sayCleared(text) {
    var el = $('cleared'); clearSaid = text; el.textContent = text; el.classList.add('on'); placeCleared(el);
    clearTimeout(clearT); clearT = setTimeout(unclear, 2600, true);
  }
  function unclear() { clearTimeout(clearT); clearSaid = ''; $('cleared').classList.remove('on'); }
  // where the board fills the screen's height the chip lies over the last row: it takes the stretch of it with no tower and no spot
  function placeCleared(el) {
    el.style.transform = '';
    if (App.G.midTide) { midPlace(); return; }
    var G = App.G, st = $('stage').getBoundingClientRect(), r = el.getBoundingClientRect(), T = LCR.L.T, last = LC.ROWS - 1;
    var foot = st.top + last * T - (LCR.L.cy || 0) + T * 0.72; // the lower edge of a mark on the last row
    if (!r.width || r.top >= foot) return;
    var taken = [];
    for (var c = 0; c < LC.COLS; c++) if (G.grid[last][c] || ringFits(G, c, last).length) taken.push([st.left + (c + 0.3) * T, st.left + (c + 0.7) * T]);
    var best = 0, score = 1e9;
    for (var dx = st.left - r.left + 4; dx <= st.right - r.right - 4; dx += 8) {
      var over = 0; taken.forEach(function (q) { over += Math.max(0, Math.min(r.right + dx, q[1]) - Math.max(r.left + dx, q[0])); });
      var sc = over * 100 + Math.abs(dx);
      if (sc < score) { score = sc; best = dx; }
    }
    el.style.transform = 'translateX(' + Math.round(best / uiZ()) + 'px)';
  }

  var bigT = 0;
  UI.big = function (text) {
    var b = $('big'); b.textContent = text; b.classList.remove('go'); b.style.paddingLeft = ''; clearOfChips(b); void b.offsetWidth; b.classList.add('go');
    document.body.classList.add('bigon'); LCR.banner = b; clearTimeout(bigT); bigT = setTimeout(unbig, 1600, true); // toasts step down while it shows: the words and the step end together, so they never lie on each other
  };

  function unbig() { clearTimeout(bigT); $('big').classList.remove('go'); $('big').textContent = ''; document.body.classList.remove('bigon'); LCR.banner = null; } // hidden words must not stay to be read aloud

  // where the fog chips and their dots end, in screen px (0 when they're away)
  function chipsRight() { return Math.max($('pvc').getBoundingClientRect().right, $('pvd').getBoundingClientRect().right, $('pvstar').getBoundingClientRect().right); } // the third-star button too
  function clearOfChips(b) {
    var chips = chipsRight(); if (!chips) return;
    var r = document.createRange(); r.selectNodeContents(b);
    var short = chips + 8 - r.getBoundingClientRect().left;
    if (short > 0) b.style.paddingLeft = (parseFloat(getComputedStyle(b).paddingLeft) || 0) + 2 * short / uiZ() + 'px';
  }
  // behind "turn your phone" (or in another tab) a finger on the board is forgotten at once, so lifting it there does nothing;
  // back again, what was on screen starts over
  root.LCHold.on(function (held) {
    down = null; App.ui.aim = null; App.ui.hover = null;
    if (held) return;
    var t = performance.now(), a = App.ui.ask, b = $('big');
    pillAt = t;
    if (LCR.banner) { b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
    if (a && a.until !== Infinity && a.until > t / 1000) { a.until += t / 1000 - a.at; a.at = t / 1000; }
  });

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
  // on computer-size windows the ring, panels and cards are CSS-zoomed (main.js): their own px are screen px divided by this
  function uiZ() { return App.uiZ || 1; }
  function ringClasses(on, hi) { document.body.classList.toggle('ring', on); document.body.classList.toggle('ringhi', !!hi); }
  UI.closeRing = function () {
    var ui = App.ui; ringClasses(false); if (!ui.ring && !cache.ringOn) return;
    ui.ring = null; cache.ringOn = false; cache.ringKey = null;
    var el = $('ring'); el.className = ''; el.innerHTML = '';
    UI.spend();
  };
  UI.openRing = function (c, r, again) {
    var G = App.G, ui = App.ui, types = ringFits(G, c, r), T = LCR.L.T, cv = $('cv');
    if (!types.length) { UI.closeRing(); return; }
    hideRules();
    ui.selected = null; ui.placing = null; ui.lensOpen = false; ui.hauling = null; ui.burstArmed = false;
    var nt = G.nightDef && G.nightDef.newTower, firstTime = G.night && !Camp.won(G.night); // NEW only until the night has been won once
    var Z = uiZ(), W = cv.clientWidth / Z, H = cv.clientHeight / Z, cx = (c + 0.5) * T / Z, cy = ((r + 0.5) * T - (LCR.L.cy || 0)) / Z;
    T /= Z; // the ring is laid out in its own zoomed px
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

  function num(x) { return String(+(+x).toFixed(2)); } // 0.45 shots a second is not 0.5
  function tiles(x) { return num(x) + (num(x) === '1' ? ' tile' : ' tiles'); }
  function secs(x) { return num(x) + (num(x) === '1' ? ' second' : ' seconds'); }
  function pct(x) { return Math.round(x * 100) + '%'; }
  // what a tower does, in full sentences (how far it reaches is the circle on the board)
  // how much faster a waterlogged tower works (under 1 is slower)
  function wetRate(G) { return G && G.un && LC.UN ? LC.UN.wetRate(G) : 0.6; }
  function lampBoost(G, t) {
    if (LC.lampReach) return LC.lampReach(G, t).boost;
    return LC.lvl(t).buff * (G.meta && G.meta.lampB ? 1.1 : 1) + (G.un && LC.UN ? LC.UN.lampBoost(G, t) : 0);
  }
  function netSlow(G, L) { return L.slow + (G.boost && G.boost.tar || 0); }
  function tstats(G, t) {
    var L = LC.lvl(t);
    switch (t.type) {
      case 'harpoon': return L.pierce ? 'Each bolt does ' + L.dmg + ' damage through armor, and it fires ' + num(L.rate) + ' times a second.' : 'Each shot does ' + L.dmg + ' damage, and it fires ' + num(L.rate) + ' times a second.';
      case 'net': return 'Each net does ' + L.dmg + ' damage and slows the fog by ' + pct(netSlow(G, L)) + '.';
      case 'mortar': return 'Each blast does ' + L.dmg + ' damage to everything close by.';
      case 'bell': return 'Every ' + secs(L.pulse) + ' it does ' + L.dmg + ' damage to all the fog around it' + (L.stun ? ' and stuns it.' : '.');
      case 'lamppost': return L.lit ? 'Nearby towers fire ' + pct(lampBoost(G, t)) + ' faster and can see hidden fog, and they hit fog in its light ' + pct(L.lit) + ' harder.' : 'Nearby towers fire ' + pct(lampBoost(G, t)) + ' faster and can see hidden fog.';
      case 'foghorn': return 'Every ' + secs(L.period) + ' it does ' + L.dmg + ' damage and ' + (L.push ? 'pushes the fog back.' : 'slows the fog by ' + pct(L.slow) + '.');
      case 'tidemill': return t.wet ? 'It\'s flooded, so it only earns ' + Math.round(L.income * 0.6) + ' shells a wave for now' + (L.sluice ? ', but it still slows fog.' : '.') : 'It earns you ' + L.income + ' shells after every wave' + (L.sluice ? ' and slows fog at high tide.' : '.');
      case 'kelp': return L.sting ? 'It holds fog for ' + secs(L.snare) + ' and stings it for ' + L.sting + ' damage a second.' : 'It holds a bunch of fog still for ' + secs(L.snare) + ', and can grab again after ' + num(L.recharge) + '.';
      case 'crabpot': return 'Every ' + secs(L.period) + ' it crushes one fog in the water for ' + Math.round(L.dmg * 1.25) + ' damage.';
    }
    return '';
  }
  // the final upgrade's two cards: the same, and whatever else differs between the two or from the tower as it is
  function choiceText(G, t, branch) {
    var q = { type: t.type, level: 2, branch: branch, c: t.c, r: t.r }, L = LC.lvl(q), s = tstats(G, q);
    var was = LC.towerRange(G, t), now = LC.towerRange(G, q);
    if (t.type === 'mortar') s = s.replace(/\.$/, ', and it fires ' + num(L.rate) + ' times a second.');
    if (L.stun) s = s.replace('stuns it.', 'stuns it for ' + secs(L.stun) + '.');
    if (L.push) s = s.replace('pushes the fog back.', 'pushes the fog back ' + pct(L.push / LC.lvl(t).push - 1) + ' farther.');
    if (L.sting) s = s.replace(/\.$/, ', and can grab again after ' + num(L.recharge) + '.');
    if (was && num(now) !== num(was)) s += ' It reaches ' + pct(now / was - 1) + ' farther.'; // as a comparison: the board shows no tiles
    return s;
  }
  // the tower panel: what it does, then what tonight does to it
  function panelLine(G, t) {
    var s = tstats(G, t), r = wetRate(G);
    if (t.buff) s += ' It fires ' + pct(t.buff) + ' faster near a lamp.';
    if (!t.wet || t.type === 'tidemill' || t.type === 'lamppost') return s;
    if (r > 1) return s + ' It\'s waterlogged, but with Sea legs it fires twice as fast.';
    if (t.type === 'kelp') return s + ' It\'s waterlogged, so for now it takes longer to grab again.';
    return s + ' It\'s waterlogged, so for now it fires ' + pct(1 - r) + ' slower than that.';
  }
  function nextDesc(t, G) {
    var def = LC.TOWER_DEFS[t.type];
    if (t.level >= 2) return LC.lvl(t).name ? 'It\'s a ' + LC.lvl(t).name + ' now, so it\'s fully upgraded.' : 'It\'s fully upgraded.';
    if (t.level === 1 && def.alt) { var two = def.levels[2].name + ' or ' + def.alt.name; return (two.length > 22 ? 'Next, choose ' : 'Next, you can choose ') + two + '.'; }
    var n = def.levels[t.level + 1], p = def.levels[t.level], bits = [];
    var crab = t.type === 'crabpot' ? 1.25 : 1;
    function add(on, exact, short) { if (on) bits.push(bits.length ? short : exact); } // one number, then plain words, so it stays on one line
    add(n.dmg !== p.dmg, 'does ' + Math.round(n.dmg * crab) + ' damage', 'hits harder');
    add(n.rate !== p.rate, 'fires ' + num(n.rate) + ' times a second', 'fires faster');
    add(n.slow !== p.slow, 'slows fog by ' + pct(t.type === 'net' ? netSlow(G, n) : n.slow), 'slows more');
    add(n.buff !== p.buff, t.type === 'lamppost' && 'speeds towers up by ' + pct(lampBoost(G, t) + (n.buff - p.buff) * (G.meta && G.meta.lampB ? 1.1 : 1)), 'speeds towers up more');
    add(n.income !== p.income, 'earns ' + (t.wet ? Math.round(n.income * 0.6) : n.income) + ' shells a wave', 'earns more'); // a flooded mill is talked about as it is now
    add(n.snare !== p.snare, 'holds fog for ' + secs(n.snare), 'holds longer');
    add(n.range !== p.range && n.range > 1.4, 'reaches farther', 'reaches farther');
    add(n.splash !== p.splash, 'has a bigger blast', 'has a bigger blast');
    add(n.recharge !== p.recharge, 'can grab again after ' + secs(n.recharge), 'grabs more often');
    add(n.period !== p.period && n.period, 'works every ' + secs(n.period), 'works more often');
    add(n.push !== p.push, 'pushes fog ' + tiles(n.push), 'pushes farther');
    return 'Upgraded, it ' + bits.slice(0, 2).join(' and ') + '.';
  }

  // ---------- advice about a kind of fog: only ever names towers that can be built tonight ----------
  function listOr(a, and) { return a.length > 1 ? a.slice(0, -1).join(', ') + (and ? ' and ' : ' or ') + a[a.length - 1] : a[0] || ''; }
  function fogAdvice(type, G) {
    function have(list) { return list.filter(function (q) { return LC.hasTower(G, q[0]); }).map(function (q) { return q[1]; }); }
    var h;
    switch (type) {
      case 'wisp': h = have([['harpoon', 'Harpoons'], ['net', 'Nets']]); return 'They\'re quick, so ' + (h.length ? listOr(h, true) + ' work best.' : 'catch them with a Burst.');
      case 'puff': h = have([['net', 'Nets'], ['mortar', 'Mortars']]).concat('a Burst'); return (LC.hasTower(G, 'harpoon') ? 'Harpoons are weak on them, so ' : 'They\'re tough, so ') + 'try ' + listOr(h) + '.';
      case 'crawler': h = have([['mortar', 'Mortars']]).concat('a Burst'); return 'Small hits bounce off, so try ' + listOr(h) + '.';
      case 'snuffer': h = ['Burst'].concat(have([['bell', 'Bell Buoy'], ['lamppost', 'Lamp Post']])); return 'A ' + listOr(h) + ' lights them up.';
      case 'drifter': h = have([['net', 'Nets'], ['bell', 'Bell Buoys']]); return 'They split into Wisps, so have ' + (h.length ? listOr(h) : 'a Burst') + ' ready.';
      case 'shellback': h = have([['mortar', 'Mortars'], ['crabpot', 'Crab Pots']]); return h.length ? listOr(h, true) + ' break their shells twice as fast.' : 'No slowing them till the shell breaks, so keep hitting.';
      case 'fogwhale': h = have([['net', 'Nets'], ['foghorn', 'Foghorns'], ['kelp', 'Kelp Snares']]); return 'Burst it all you can.' + (h.length ? ' ' + listOr(h, true) + ' slow it.' : '');
      case 'oldfog': return 'Burst its fog banks. It turns the tide, so build on grass.';
    }
    return LC.ENEMY_DEFS[type].tip;
  }
  function fogIntro(type, G) {
    var n = LC.ENEMY_DEFS[type].name;
    return (type === 'oldfog' ? 'This is the Old Fog. ' : type === 'fogwhale' ? 'This is the ' + n + '. ' : 'These are ' + n + 's. ') + fogAdvice(type, G);
  }

  // ---------- a kind of fog never met before: told in the prep before its wave ----------
  // A tip is remembered ('tip-' in the save) only once it has really been on screen for a moment. Until then it waits its turn
  // behind whatever else is being said, and if the wave is started first it is said at the call. The Keeper's Log still draws a
  // fog only once it is met, and a save that has met one is not told about it.
  var TIP_SEEN = 1500, HINT_READ = 6000, hintUp = 0, hintLast = 0, fogPill = null; // fogPill: { type, el, up: ms on screen, last }
  function fogDue(G, type) {
    if (LC.ENEMY_DEFS[type].boss || LCS.data.seen['tip-' + type]) return; // the giants announce themselves
    (G._due || (G._due = {}))[type] = 1;
  }
  function fogsComing(G, w) { waveList(G, w).forEach(function (g) { if (!LCS.data.campaign.log.enemies[g[0]]) fogDue(G, g[0]); }); }
  function dueNow(G) {
    if (!G._due || (G.phase !== 'prep' && G.phase !== 'wave')) return null;
    var list = waveList(G, G.phase === 'wave' ? G.wave : G.wave + 1).map(function (g) { return g[0]; });
    if (G.phase === 'wave') G.enemies.forEach(function (e) { list.push(e.type); });
    for (var i = 0; i < list.length; i++) if (G._due[list[i]] && !LCS.data.seen['tip-' + list[i]]) return list[i];
    return null;
  }
  function told(type) { LCS.data.seen['tip-' + type] = true; LCS.save(); }
  function fogTips(G) {
    var ui = App.ui, now = performance.now(), hidden = ui.overlayOpen || ui.paused || !!ui.ring;
    if (G.midTide && pillEl && getComputedStyle(pillEl).visibility === 'hidden') hidden = true; // unread while it waits under a panel
    if (G.phase === 'prep' && G.wave < G.total) fogsComing(G, G.wave + 1);
    if (fogPill && (fogPill.G !== G || pillEl !== fogPill.el)) fogPill = null; // gone, or cut short: still owed unless it was counted
    if (fogPill) {
      if (!hidden) fogPill.up += Math.min(100, now - fogPill.last);
      fogPill.last = now;
      if (fogPill.up >= TIP_SEEN && !LCS.data.seen['tip-' + fogPill.type]) told(fogPill.type);
      return;
    }
    var type = dueNow(G), hint = bubbleOn() && (tut.key === 'hint' || tut.key === 'bellhint');
    if (hint && !hidden && !pillEl && !document.body.classList.contains('tpo')) hintUp += Math.min(100, now - hintLast);
    hintLast = now;
    // after the first flood its own message comes first
    if (!type || hidden || LCR.sweeping() || afterSweep) return;
    // "your new tower" and the like stay up until acted on; the fog tip can't wait for that, or the prep passes without it
    if (hint && !pillEl && hintUp >= HINT_READ) UI.hideBubble();
    if (msgBusy() || msgQ.length) return;
    showPill(LC.ENEMY_DEFS[type].name + 's are coming' + (G.phase === 'prep' ? ' next. ' : '. ') + fogAdvice(type, G), 'warn fogtip', 4600);
    fogPill = { G: G, type: type, el: pillEl, up: 0, last: now };
  }
  // is a new fog still to be told about? other new things wait for it
  UI.fogTipWaiting = function (G) { return !!(fogPill || dueNow(G)); };

  // The tower panel sits as high as the screen allows, between the left buttons and the stats plaque, and slides sideways to
  // hide the least. It only drops to the bottom when there is no room up top that leaves the chosen tower and the lighthouse clear.
  function box(id) { return $(id).getBoundingClientRect(); }
  function placePanel(el, G, t) {
    var app = box('app'), st = box('stage'), T = LCR.L.T, ox = st.left, oy = st.top - (LCR.L.cy || 0);
    var topL = Math.max(box('b-pause').right, box('b-fast').right) + 6, topR = box('stats').left - 6;
    var botL = Math.max(box('beamwrap').right, box('b-bell').right) + 6, botR = box('b-next').left - 6;
    el.style.right = 'auto'; el.style.bottom = 'auto';
    function cellBox(x, y, rx, up, dn) { return { x0: ox + (x - rx) * T, x1: ox + (x + rx) * T, y0: oy + (y - up) * T, y1: oy + (y + dn) * T }; }
    var keep = [cellBox(t.x, t.y, 0.5, 0.5, 0.5), cellBox(LC.LAMP_POS.x, LC.LAMP_POS.y, 1, 1.1, 1)];
    var soft = [], k, c;
    for (k = 0; k < LC.COLS * LC.ROWS; k++) {
      var cc = k % LC.COLS, cr = Math.floor(k / LC.COLS), v = LC.ROUTE.low.cells[k] ? 100 : LC.ROUTE.high.cells[k] ? (G.tide === 'high' ? 60 : 4) : 0;
      if (G.grid[cr][cc]) v += 25; else if (!v && ringFits(G, cc, cr).length) v = 2;
      if (v) { c = cellBox(cc + 0.5, cr + 0.5, 0.5, 0.5, 0.5); c.v = v; soft.push(c); }
    }
    // every width at which the words still fit in two lines; a narrow one can slip in beside a tower or the path
    var Z = uiZ(), room = Math.floor((topR - topL) / Z), sizes = [], w, h, i; // w is in the panel's own px, sizes are on screen
    function size(px) { el.classList.toggle('slim', px < ($('b-haul').classList.contains('hide') ? 420 : 510)); el.style.width = px + 'px'; return el.offsetHeight * Z; }
    for (w = 300; w <= Math.min(room, 500); w += 10) { h = size(w); if (h <= 64 * Z) sizes.push({ w: w * Z, h: h }); }
    if (!sizes.length) sizes.push({ w: room * Z, h: size(room) });
    function search(y, z, l, r, best) {
      var mid = (l + r - z.w) / 2, span = r - l - z.w;
      function area(x, q) { return Math.max(0, Math.min(x + z.w, q.x1) - Math.max(x, q.x0)) * Math.max(0, Math.min(y + z.h, q.y1) - Math.max(y, q.y0)); }
      for (var j = 0, n = Math.ceil(span / 3); span >= 0 && j <= n; j++) {
        var x = l + Math.min(span, j * 3);
        if (keep.some(function (q) { return area(x, q) > 0.5; })) continue;
        var sc = Math.abs(x - mid) / 1000 + Math.abs(z.w / Z - 420) / 500 + (y < app.top + 8 ? 0.2 : 0);
        soft.forEach(function (q) { var a = area(x, q); if (a > 0.5) sc += q.v * (0.5 + a / (T * T)); });
        if (!best || sc < best.sc) best = { sc: sc, x: x, y: y, z: z };
      }
      return best;
    }
    var at = null, low = false;
    for (i = 0; i < sizes.length; i++) at = search(app.top + 2, sizes[i], topL, topR, search(app.top + 8, sizes[i], topL, topR, at));
    if (!at) { for (i = 0; i < sizes.length; i++) at = search(app.bottom - sizes[i].h - 6, sizes[i], botL, botR, at); low = !!at; }
    at = at || { x: topL, y: app.top + 2, z: sizes[sizes.length - 1] };
    w = at.z.w; h = size(Math.round(w / Z));
    el.classList.remove('top', 'bot', 'lft', 'rgt'); el.classList.add(low ? 'bot' : 'top', at.x + w / 2 < app.left + app.width / 2 ? 'lft' : 'rgt');
    el.style.left = Math.round((at.x - app.left) / Z) + 'px'; el.style.top = Math.round((at.y - app.top) / Z) + 'px';
    var under = low ? '' : Math.round(at.y + h + 4 - st.top) + 'px'; // toasts and tips step below it
    $('tops').style.top = under;
  }
  function updatePanel(G) {
    var ui = App.ui, t = ui.selected;
    if (t && G.towers.indexOf(t) < 0) { ui.selected = t = null; }
    var showT = !!t, showL = !showT && !!ui.lensOpen;
    var mode = showT ? 't' : showL ? 'l' : 's';
    if (cache.panelMode !== mode) {
      cache.panelMode = mode;
      cache.panelRow = null;
      $('tops').style.top = '';
      $('tp').style.display = mode === 't' ? 'flex' : 'none';
      $('lp').style.display = mode === 'l' ? 'flex' : 'none';
      cache.lkey = null;
    }
    document.body.classList.toggle('tpo', mode !== 's'); // a tower or lens panel is open: the star-goal pill steps aside
    if (showL) { updateLens(G); return; }
    if (!showT) { updateRing(G); return; }
    // keyed on what the panel shows, not on what it is worked out from: a card or a find can change a price with the tower as it was
    var line = panelLine(G, t), next = nextDesc(t, G), sell = LC.sellValue(t), uc = LC.upgradeCost(G, t);
    var key = [t.id, t.level, t.branch, line, next, sell, uc].join('|');
    if (cache.tkey !== key) {
      cache.tkey = key;
      var def = LC.TOWER_DEFS[t.type];
      $('tp-ic').src = LCArt.src('tower-' + t.type);
      var capEl = $('tp-cap'); capEl.hidden = t.level < 2; if (t.level >= 2) capEl.src = LCArt.src('cap-' + t.type + '-' + (t.branch === 1 ? 1 : 0));
      $('tp-n').innerHTML = def.name + '<em>Level ' + (t.level + 1) + '</em>';
      $('tp-s').textContent = line;
      $('tp-u').textContent = next;
      $('sell-c').textContent = '+' + sell;
      $('up-c').textContent = uc === null ? '' : uc || 'Free';
      $('up-l').textContent = uc === null ? 'Maxed' : t.level === 1 && def.alt ? 'Choose' : 'Upgrade';
      $('b-up').querySelector('.co').style.display = uc === null ? 'none' : 'flex';
    }
    var hr = LC.haulReady(G) && G.tideTurns > 0; // Haul stays hidden until the first tide turn
    setCls($('b-haul'), 'hide', !hr, 'haulh');
    setText($('b-haul').querySelector('span'), G.haul > 1 || (G.haul === 1 && G.meta && G.meta.netloftB) ? 'Move (' + G.haul + ')' : 'Move', 'hault'); // moves left, when there is more than one
    var uc2 = LC.upgradeCost(G, t);
    var dis = uc2 === null || G.shells < uc2;
    if (cache.upDis !== dis) { cache.upDis = dis; $('b-up').disabled = dis; }
    setCls($('b-up'), 'pulse', tut.on && tut.key === 'upgrade' && !dis, 'upPulse');
    var pk = [key, t.id, t.x, t.y, hr, G.tide, G.towers.length, root.innerWidth, root.innerHeight, LCR.L.T].join();
    if (cache.panelRow !== pk) { cache.panelRow = pk; placePanel($('tp'), G, t); }
  }

  // ---------- lighthouse lens ----------
  var ROMAN = ['', ' I', ' II', ' III'];
  function lensNowText(G) {
    var bs = LC.beamStats(G);
    return 'The beam does ' + bs.dps + ' damage a second' + (bs.auto ? ' and can aim itself' : '');
  }
  function updateLens(G) {
    var cost = LC.lensCost(G), n = G.lens, now = lensNowText(G), key = n + ':' + (cost === null ? 'x' : cost) + ':' + now;
    if (cache.lkey !== key) {
      cache.lkey = key;
      var nx = cost === null ? null : LC.LENS[n];
      $('lp-n').innerHTML = 'Lighthouse Lens<em>' + (n ? 'Tier ' + n + ' of 3' : 'Plain glass') + '</em>';
      $('lp-s').textContent = now;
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
    checkTips(G);
    fogTips(G);
    UI.checkUpgradeTip(G);
    placeBubble(); // the chips change under a tip that is up, and so does the screen
    Keep.tick(G);
    var ui = App.ui;
    var lives = G.lives;
    if (cache.lives !== undefined && lives < cache.lives) { var cl = $('c-lives'); cl.classList.remove('bump'); void cl.offsetWidth; cl.classList.add('bump'); }
    setText($('v-lives'), lives, 'lives'); cache.lives = lives;
    setCls($('c-lives'), 'bad', lives <= 5, 'livesbad');
    var sh = G.shells;
    if (cache.shells !== undefined && sh > cache.shells + 0 && G.phase !== 'prep') { /* quiet */ }
    setText($('v-shells'), sh, 'shells'); cache.shells = sh; setCls($('c-shells'), 'long', sh > 999, 'shlong');
    var nw = G.phase === 'prep' ? Math.min(G.total, G.wave + 1) : G.wave; // once the night is over it is the wave it ended on
    setHtml($('v-wave'), nw + (G.endless || (G.un && G.un.keep) ? '' : '<span>/' + G.total + '</span>'), 'wave');
    var high = G.tide === 'high';
    setText($('v-tide'), high ? 'High' : 'Low', 'tide');
    if (cache.tideIc !== high) { cache.tideIc = high; $('i-tide').src = LCArt.src(high ? 'ui-tide-high' : 'ui-tide-low'); }
    var turns = LC.tideShown(G), tkey = G.seed + ':' + G.night + ':' + G.total + ':' + G.wave + ':' + G.tideTurns;
    if (cache.turnsFor !== tkey) { // a night with no tide turns at all has no tide row
      cache.turnsFor = tkey; var t0 = LC.tideFor(G, 1), any = false;
      for (var tw = 2; tw <= Math.min(G.total, 30); tw++) if (LC.tideFor(G, tw) !== t0) any = true;
      $('c-tide').classList.toggle('hide', !any || surprise(G));
    }
    setText($('v-turns'), turns === null ? '' : String(turns), 'turns');
    if (cache.tideLbl !== (high ? 'H' : 'L') + turns) { cache.tideLbl = (high ? 'H' : 'L') + turns; $('c-tide').setAttribute('aria-label', 'Tide ' + (high ? 'high' : 'low') + (turns === null ? ', steady' : LC.turnDue(G) ? ', flips during this wave' : ', flips in ' + turns + (turns === 1 ? ' wave' : ' waves'))); }
    setCls($('c-tide'), 'soon', turns === 1, 'soon');
    setCls($('b-fast'), 'on', ui.speed === 2, 'fastOn');
    setText($('v-fast'), ui.speed + 'x', 'fast');
    if (cache.pz !== ui.paused) { cache.pz = ui.paused; $('i-pause').src = LCArt.src(ui.paused ? 'ui-play' : 'ui-pause'); $('paused').classList.toggle('show', ui.paused); document.body.classList.toggle('pz', ui.paused); }
    // beam
    var b = G.beam;
    // abilities: Beam Flash charges (tap the sea) and the Storm Bell button
    var ab = G.ab, ch = ab.charges, mx = ab.max || 2;
    var rc = LC.burstRecharge ? LC.burstRecharge(G) : G.un && LC.UN ? LC.UN.recharge(G) : (G.fl && G.fl.recharge) || LC.FLASH.recharge;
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
    updatePreview(G); updateProgress(G); updateHeld(G); alignPv();
    updateGoal(G);
    midBanner(G);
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
      if (LC.canCallEarly(G)) { t1 = 'Call wave ' + (G.wave + 1); short = 'WAVE ' + (G.wave + 1); bonus = Math.min(LC.EARLY.waveMax, LC.EARLY.waveBase + G.enemies.length); t2 = '+' + bonus + ' bonus shells'; }
      else if (!G.queue.length && G.wave < G.total && (G.midTurn || LC.tideFor(G, G.wave + 1) !== G.tide) && !surprise(G)) { t1 = G.midTide && !G.midTurn ? 'Tide next wave' : 'Tide turning'; short = 'TIDE'; t2 = 'finish this wave'; }
      else { t1 = 'Wave ' + G.wave; short = 'WAVE ' + G.wave; t2 = 'fog rolling in'; }
    }
    else { t1 = G.phase === 'victory' ? 'Victory' : 'Fog won'; short = G.phase === 'victory' ? 'WON' : 'END'; }
    setText($('t-next'), short, 't1'); setText($('t-next2'), t2, 't2');
    if (cache.nbl !== t1 + t2) { cache.nbl = t1 + t2; nb.setAttribute('aria-label', t1 + (t2 ? ', ' + t2 : '')); }
    setText($('v-bonus'), bonus > 0 ? '+' + bonus : '', 'bonus'); setCls($('bonus'), 'none', !(bonus > 0), 'bonusn');
    if (cache.nd !== !can) { cache.nd = !can; nb.disabled = !can; }
    setCls(nb, 'pulse', tut.on && tut.key === 'play' && can, 'nbp');
    // a ring around the button runs down while the next wave is about to start by itself
    var cdOn = G.phase === 'prep' && G.countdownOn && !G.turnHold && !G.offer && !G.countdownHold, cdp = cdOn ? Math.round(Math.max(0, Math.min(1, G.countdown / LC.COUNTDOWN)) * 100) / 100 : 0;
    setCls(nb, 'cd', cdOn, 'nbcd');
    if (cache.cdp !== cdp) { cache.cdp = cdp; nb.style.setProperty('--cdp', cdp); }
    updatePanel(G);
    midPlace();
  };

  // ---- the tide that turns in the middle of a wave (G.midTide, test pages only) ----
  // One line at the top that stays as long as it is true. It is not a toast, so a new wave or another message can't replace it.
  // It is read from the game every frame, so it is also right after a reload or Second Tide.
  var midAfter = null, midSaid = '';
  function midBanner(G) {
    var el = $('mtb');
    if (!G.midTide) { if (el) { el.remove(); midSaid = ''; document.body.classList.remove('mtb', 'mt'); midUnplace(); } return; }
    document.body.classList.add('mt');
    if (!el) { el = document.createElement('div'); el.id = 'mtb'; el.setAttribute('role', 'status'); $('tops').appendChild(el); midSaid = ''; }
    var due = LC.turnDue(G), warn = !!(G.midTurn && G.midTurn.at !== null), head = '', sub = '', to = due;
    var tide = (due === 'high' ? 'High' : 'Low') + ' tide', arrows = (due === 'high' ? 'Blue' : 'Gold') + ' arrows: the new way.';
    if (warn) { head = tide + ' is coming!'; sub = arrows; }
    else if (due) {
      head = tide + ' comes this wave';
      sub = arrows + (G.phase === 'prep' && G.haul > 0 && G.towers.length ? ' Free move: tap a tower, then Move.' : '');
    } else if (midAfter && midAfter.G === G && G.t >= midAfter.from && G.t < midAfter.from + 3.5 && (G.phase === 'wave' || G.phase === 'prep')) { head = midAfter.head; sub = midAfter.sub; to = midAfter.to; }
    // while a tower is being moved or put down the news steps aside, off the spots it can go to. The warning never does
    if ((App.ui.hauling || App.ui.placing) && G.phase === 'prep' && !warn) head = sub = '';
    var say = head ? [head, sub, to, warn].join('|') : '';
    if (say === midSaid) return;
    midSaid = say;
    el.className = (head ? 'on ' : '') + (to === 'high' ? 'sea' : 'sand') + (warn ? ' warn' : '') + (sub.length > 40 ? ' long' : ''); // long: the news has a line to itself
    el.innerHTML = head ? '<b></b><span></span>' : '';
    if (head) { el.firstChild.textContent = head; el.lastChild.textContent = sub; }
    document.body.classList.toggle('mtb', !!head);
  }

  // ---- midTide: the banner and every message stay off both roads ----
  // Measured, not designed: each one is tried at a few widths all over the screen, and takes a place clear of both roads (half a
  // tile either side, on the board), the counters, the fog chips, the buttons and the other messages. It keeps that place while
  // its words and the screen stay the same. Where there is no clear place it takes the one that hides least, and turns see-through.
  var MID_WIDTHS = [620, 520, 420, 340, 270, 210, 170, 140];
  function midRects() {
    var st = $('stage').getBoundingClientRect(), T = LCR.L.T, cy = LCR.L.cy || 0, hard = [], soft = [];
    function add(list, l, t, r, b, w) { if (r > l && b > t) list.push({ l: l, t: t, r: r, b: b, w: w }); }
    ['low', 'high'].forEach(function (n) {
      var pts = LC.ROUTE[n].pts;
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], c = pts[i], l = st.left + (Math.min(a.x, c.x) - 0.55) * T, r = st.left + (Math.max(a.x, c.x) + 0.55) * T;
        var t = st.top - cy + (Math.min(a.y, c.y) - 0.55) * T, b = st.top - cy + (Math.max(a.y, c.y) + 0.55) * T;
        add(hard, Math.max(l, st.left), Math.max(t, st.top), Math.min(r, st.right), Math.min(b, st.bottom), 10);
        add(soft, l, t, r, b, 8); // where the road runs on past the board
      }
    });
    var els = document.querySelectorAll('#app button, #stats, #pvc, #pvd, #pvg, #held, #bossbar, #rules, #bonus, #tp, #lp');
    for (var i = 0; i < els.length; i++) {
      if ((els[i].closest('#tp') && !App.ui.selected) || (els[i].closest('#lp') && !App.ui.lensOpen)) continue; // a panel on its way out
      var q = els[i].getBoundingClientRect(); if (!q.width || !q.height) continue;
      var cs = getComputedStyle(els[i]); if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
      add(hard, q.left - 2, q.top - 2, q.right + 2, q.bottom + 2, 100);
    }
    App.G.towers.forEach(function (w) { add(soft, st.left + w.c * T, st.top - cy + (w.r - 0.3) * T, st.left + (w.c + 1) * T, st.top - cy + (w.r + 1) * T, 3); });
    add(soft, st.left + (LC.LAMP_POS.x - 0.8) * T, st.top - cy + (LC.LAMP_POS.y - 1.2) * T, st.left + (LC.LAMP_POS.x + 0.8) * T, st.top - cy + (LC.LAMP_POS.y + 0.8) * T, 4);
    var G = App.G, ui = App.ui, spots = [];
    if (ui.hauling || ui.placing) for (var r0 = 0; r0 < LC.ROWS; r0++) for (var c0 = 0; c0 < LC.COLS; c0++) { // where the tower in hand can go: the middle of each
      if (ui.hauling ? LC.canMove(G, ui.hauling, c0, r0) : !G.grid[r0][c0] && LC.cellAllows(G, ui.placing, c0, r0)) add(spots, st.left + (c0 + 0.2) * T, st.top - cy + (r0 + 0.2) * T, st.left + (c0 + 0.8) * T, st.top - cy + (r0 + 0.8) * T, 1);
    }
    return { hard: hard, soft: soft, spots: spots };
  }
  function midOver(list, x, y, w, h) {
    var s = 0, i, q, ox, oy;
    for (i = 0; i < list.length; i++) {
      q = list[i]; ox = Math.min(x + w, q.r) - Math.max(x, q.l); oy = Math.min(y + h, q.b) - Math.max(y, q.t);
      if (ox > 0.5 && oy > 0.5) s += q.w * ox * oy;
    }
    return s;
  }
  function midHides(spots, x, y, w, h) {
    var n = 0, i, q;
    for (i = 0; i < spots.length; i++) { q = spots[i]; if (Math.min(x + w, q.r) - Math.max(x, q.l) > 0.5 && Math.min(y + h, q.b) - Math.max(y, q.t) > 0.5) n++; }
    return n;
  }
  function midPut(el, x, y, z, grow) { el.style.left = (x + grow.x) / z + 'px'; el.style.top = (y + grow.y) / z + 'px'; }
  function midSeat(el, rects) {
    var Z = uiZ(), vw = root.innerWidth, vh = root.innerHeight, L = LCR.L, ins = root.__lcInsets || { l: 0, r: 0 };
    el.classList.add('mtp');
    var key = [el.className.replace(/ (tight|small|away)\b/g, ''), el.textContent, vw, vh, L.T, Math.round(L.ox), Math.round(L.oy), Z, rects.spots.length].join('|'), was = el._mt;
    // the banner's last seat: it goes back there unless something is in the way. Its first is as high as it can be: open sea, mostly
    var banner = el.id === 'mtb', last = banner && midLast && midLast.G === App.G && midLast.vw === vw && midLast.vh === vh ? midLast : null;
    if (was && was.key === key && midOver(rects.hard, was.x, was.y, was.w, was.h) <= was.over && midHides(rects.spots, was.x, was.y, was.w, was.h) <= was.hid && ((!was.over && !was.hid) || was.n === rects.hard.length)) {
      if (banner) midLast = { G: App.G, vw: vw, vh: vh, x: was.x + was.w / 2, y: was.y + was.h / 2 };
      rects.hard.push({ l: was.x, t: was.y, r: was.x + was.w, b: was.y + was.h, w: 50 }); return; }
    var best = null, seen = {}, beats = /\bwarn\b/.test(el.className); // the warning swells: leave it room to
    var left = Math.max(4, (ins.l || 0) * 0.72), right = vw - Math.max(4, (ins.r || 0) * 0.72);
    // pass 1, only when nothing is clear: the smaller lettering (12 px still) and no picture of the keeper
    for (var pass = 0; pass < 2 && !(best && !best.over && !best.hid); pass++) for (var i = 0; i < MID_WIDTHS.length; i++) {
      el.classList.toggle('small', !!pass);
      el.style.maxWidth = Math.min(MID_WIDTHS[i], (right - left) / Z) + 'px';
      var ow = el.offsetWidth * Z, oh = el.offsetHeight * Z; if (!ow) return;
      var grow = { x: beats ? ow * 0.04 : 0, y: beats ? oh * 0.04 : 0 }, w = ow + 2 * grow.x, h = oh + 2 * grow.y, size = pass + ':' + Math.round(w) + 'x' + Math.round(h);
      if (seen[size]) continue; seen[size] = 1;
      var xs = [left, right - w, (vw - w) / 2], ys = [2, vh - h - 2], x, y;
      for (x = left; x <= right - w; x += 8) xs.push(x);
      for (y = 2; y <= vh - h - 2; y += 4) ys.push(y);
      rects.hard.forEach(function (q) { xs.push(q.r, q.l - w); ys.push(q.b, q.t - h); }); // flush against what is in the way
      for (var a = 0; a < xs.length; a++) for (var b = 0; b < ys.length; b++) {
        x = xs[a]; y = ys[b];
        if (x < left - 0.5 || x + w > right + 0.5 || y < 1 || y + h > vh - 1) continue;
        var base = h * 4 + Math.abs(x + w / 2 - vw / 2) * 0.5;
        if (banner) base += last ? Math.hypot(x + w / 2 - last.x, y + h / 2 - last.y) * 4 : y;
        var over = best && !best.over && !best.hid && base >= best.score ? -1 : midOver(rects.hard, x, y, w, h);
        if (over < 0 || (best && over > best.over)) continue;
        var hid = midHides(rects.spots, x, y, w, h); // off the road first, then off the spots, then the nicest place
        if (best && over === best.over && hid > best.hid) continue;
        var score = base + midOver(rects.soft, x, y, w, h) / 60;
        if (!best || over < best.over || hid < best.hid || score < best.score) best = { over: over, hid: hid, score: score, x: x, y: y, w: w, h: h, mw: el.style.maxWidth, small: !!pass, grow: grow };
      }
    }
    if (!best) return;
    el.style.maxWidth = best.mw;
    el.classList.toggle('small', best.small);
    midPut(el, best.x, best.y, Z, best.grow);
    el.classList.toggle('tight', best.over > 0);
    el._mt = { key: key, x: best.x, y: best.y, w: best.w, h: best.h, over: best.over, hid: best.hid, n: rects.hard.length };
    if (banner) midLast = { G: App.G, vw: vw, vh: vh, x: best.x + best.w / 2, y: best.y + best.h / 2 };
    rects.hard.push({ l: best.x, t: best.y, r: best.x + best.w, b: best.y + best.h, w: 50 });
  }
  var midLast = null;
  function midPlace() {
    var G = App.G; if (!G || !G.midTide) return;
    midBanner(G); // first: a move just begun takes the news down before anything is seated
    // a panel opened over the news: it waits there unseen, rather than hopping elsewhere and back. The warning does move
    var mtb = $('mtb'), sheet = App.ui.selected ? $('tp') : App.ui.lensOpen ? $('lp') : null;
    if (mtb) {
      var at = mtb._mt, q = sheet && at && !/\bwarn\b/.test(mtb.className) ? sheet.getBoundingClientRect() : null;
      mtb.classList.toggle('away', !!q && q.width > 0 && Math.min(at.x + at.w, q.right) > Math.max(at.x, q.left) && Math.min(at.y + at.h, q.bottom) > Math.max(at.y, q.top));
    }
    var list = [mtb, pillEl, bubbleOn() ? $('bubble') : null, $('cleared').classList.contains('on') ? $('cleared') : null].filter(function (el) {
      if (!el || !el.getClientRects().length) return false;
      return getComputedStyle(el).visibility !== 'hidden';
    });
    if (!list.length) return;
    var rects = midRects();
    list.forEach(function (el) { midSeat(el, rects); });
  }
  function midUnplace() {
    [].forEach.call(document.querySelectorAll('.mtp'), function (el) { el.classList.remove('mtp', 'tight', 'small'); el.style.left = el.style.top = el.style.maxWidth = ''; el._mt = null; });
    cache.bubAt = null;
  }
  // the tide has just turned, with fog on the road
  function midTurned(to) {
    var G = App.G;
    LCR.tideSweep(G, to, false);
    LCA.play(to === 'high' ? 'tide' : 'ebb');
    if (to === 'high') LCA.haptic('medium');
    var back = G.enemies.some(function (q) { return !q.dead && q.R.back; }), slow = 0;
    if (to === 'high' && wetRate(G) < 1) G.towers.forEach(function (q) { if (LC.terrain(q.c, q.r) === 'S' && q.type !== 'lamppost' && q.type !== 'tidemill') slow++; });
    midAfter = { G: G, from: G.t, to: to, head: to === 'high' ? 'High tide!' : 'Low tide!', sub: (back ? 'Fog turns around to take the new way.' : 'Fog takes the new way.') + (slow ? (slow === 1 ? ' A tower on wet sand fires slower.' : ' ' + slow + ' towers on wet sand fire slower.') : '') };
  }
  // a card whose words are about the next turn, which here is not the one on the way
  function cardDesc(G, id) { return id === 'slack' && G.midTide ? 'The turn after this one comes 2 waves later.' : LC.FLOTSAM[id].desc; }

  // Night 1's first flood is a surprise: nothing on screen gives it away before it happens
  function surprise(G) { return G.night === 1 && G.tideTurns === 0; }

  // The third-star goal: the whole sentence before wave 1 (in the emptiest corner of the board), then a star beside the wave dots.
  // the incoming-fog chips and the star row line up with the pause button on the top row
  function alignPv() {
    var pv = $('pv'), st = box('stage'), pz = box('b-pause'), Z = uiZ(), k = [Math.round(pz.top), Math.round(st.top), Z].join();
    if (cache.pvAt === k || !pz.height) return; cache.pvAt = k;
    pv.style.top = Math.round((pz.top - st.top) / Z) + 6 + 'px'; // the chips' "new" badges poke above them, so the row sits a little below the button's top edge
  }
  function hasGoal(G) { return !!(G.night && !G.storm && !G.endless); }
  function updateGoal(G) {
    var over = G.phase === 'victory' || G.phase === 'defeat', alive = LC.goalAlive(G), has = hasGoal(G) && !over;
    var full = has && alive && G.wave === 0 && G.phase === 'prep', star = has && !full;
    setCls($('pvg'), 'on', full, 'pvgon');
    var st = $('pvstar');
    if (cache.star !== star) { cache.star = star; st.hidden = !star; }
    setCls(st, 'lost', star && !alive, 'pvlost');
    if (full) placeClear($('pvg'), G, 'goal');
    else if (!$('rules').hidden) placeRules($('rules'));
  }
  // tonight's rules sit in the open sea at the top, right of the wave preview and left of the stats
  function placeRules(el) {
    var st = box('stage'), pv = box('pv'), l = Math.max(box('b-pause').right, box('b-fast').right) + 6, r = box('stats').left - 6;
    var Z = uiZ();
    if (pv.width && pv.top < 120 * Z) l = Math.max(l, pv.right + 8);
    var w = Math.min((el.classList.contains('three') ? 520 : 430) * Z, r - l), k = [w, l, r, st.top, st.left, Z].join();
    if (cache.atrules === k) return; cache.atrules = k;
    el.style.width = w / Z + 'px'; el.style.left = Math.round((Math.max(l, Math.min(r - w, (l + r - w) / 2)) - st.left) / Z) + 'px'; el.style.top = Math.round(8 - st.top / Z) + 'px';
  }
  // put a floating card where it hides the least: not the lane, not the build spots, not the wave preview
  function placeClear(el, G, key) {
    var T = LCR.L.T, cv = $('cv'), W = cv.clientWidth, H = cv.clientHeight, cy = LCR.L.cy || 0, Z = uiZ(), w = el.offsetWidth * Z, h = el.offsetHeight * Z; // screen px
    var k = [G.seed, G.night, G.tide, G.towers.length, W, H, w, h].join();
    if (!w || cache['at' + key] === k) return; cache['at' + key] = k;
    var cost = [], r, c, other = G.tide === 'high' ? 'low' : 'high';
    for (r = 0; r < LC.ROWS; r++) for (c = 0; c < LC.COLS; c++) {
      var id = r * LC.COLS + c, v = LC.ROUTE[G.tide].cells[id] ? 40 : LC.ROUTE[other].cells[id] ? 2 : 0;
      if (G.grid[r][c]) v += 12; else if (!v && ringFits(G, c, r).length) v = 3;
      if (Math.hypot(c + 0.5 - LC.LAMP_POS.x, r + 0.5 - LC.LAMP_POS.y) < 1.2) v += 20;
      if (v) cost.push({ x: c * T, y: r * T - cy, v: v });
    }
    var pv = $('pv'), pw = pv.offsetParent ? pv.offsetWidth * Z + 12 : 0, ph = pv.offsetHeight * Z + 10, best = null;
    function score(x, y, bias) {
      var s = bias;
      cost.forEach(function (q) { var ox = Math.min(x + w, q.x + T) - Math.max(x, q.x), oy = Math.min(y + h, q.y + T) - Math.max(y, q.y); if (ox > 0 && oy > 0) s += q.v * ox * oy / (T * T); });
      if (x < pw && y < ph) s += 1000;
      if (!best || s < best.s) best = { s: s, x: x, y: y };
    }
    var span = Math.max(0, W - w - 12);
    for (var i = 0; i <= 12; i++) { var x = 6 + span * i / 12; score(x, 6, (12 - i) * 0.05); score(x, H - h - 6, 4 + (12 - i) * 0.05); }
    el.style.left = Math.round(best.x / Z) + 'px'; el.style.top = Math.round(best.y / Z) + 'px';
  }
  function tapStar() {
    var G = App.G; if (!G || !hasGoal(G)) return;
    LCA.unlock(); LCA.play('tap');
    var text = LC.goalAlive(G) ? 'For your third star: ' + LC.challengeText(G.night).replace(/^Win/, 'win') + '.' : 'You\'ve missed the third star tonight. You can try again any time.';
    if (pillEl && pillEl.textContent === text) return; // a double tap: it's still up to be read
    showPill(text, 'gold', 4200);
  }
  // Storm Tide: tonight's rules on a small card until it is tapped or the first wave is called
  function ruleDef(id) { return LC.RULES.filter(function (q) { return q.id === id; })[0]; }
  function showRules(title, rows, note, pays) {
    var el = $('rules'), three = rows.length > 2;
    if (three) note = '';
    el.classList.toggle('three', three);
    el.innerHTML = '<b class="rh">' + title + '</b><div class="rcols">' + rows.map(function (x) { return '<span class="rr1"><b>' + x[0] + '</b>' + x[1] + '</span>'; }).join('') + '</div>' + (note ? '<i>' + note + '</i>' : '') + (pays ? '<em>' + pays + '</em>' : '') + '<small>Tap to close</small>';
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
    var minY = 0.9 - Math.floor(box('stage').top / LCR.L.T), spots = [], dy, dx; // the open sea above the board counts too
    for (dy = 1.1; dy <= 3.6; dy += 0.5) for (dx = 0; dx <= 2; dx += 1) spots.push([c.x + dx, c.y - dy], [c.x - dx, c.y - dy]);
    spots.some(function (p) {
      if (p[0] < 1.2 || p[0] > LC.COLS - 1.2 || p[1] < minY || G.towers.some(function (t) { return Math.abs(t.x - p[0]) < 1.6 && Math.abs(t.y - 0.15 - p[1]) < 0.95; })) return false;
      x = p[0]; y = p[1]; return true;
    });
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
    if (G.wave === G.total && !G.queue.length && !(G.spawnQ && G.spawnQ.length) && G.enemies.filter(function (q) { return !q.dead && q !== e; }).length === 1) { if (!App.ui.slow) App.ui.slow = { at: now, dur: 1.5 }; }
  }
  var LAST_ONE = 'Only one fog left!';
  // one fog left and nothing more on the way: not a giant, and not one that splits when it pops
  function lastOne(G) {
    var a = G.enemies.filter(function (q) { return !q.dead; });
    return G.phase === 'wave' && !G.queue.length && !(G.spawnQ && G.spawnQ.length) && a.length === 1 && !a[0].d.boss && !a[0].d.splits;
  }
  function updateProgress(G) {
    var f = G.waveN ? Math.min(1, (G.kills - G.waveK0) / G.waveN) : 0;
    $('wpf').style.width = (G.phase === 'wave' ? Math.round(f * 100) : 0) + '%';
    var boss = null, i, alive = 0;
    for (i = 0; i < G.enemies.length; i++) { var q = G.enemies[i]; if (q.dead) continue; alive++; if (q.d.boss) boss = q; }
    $('bossbar').classList.toggle('on', !!boss); document.body.classList.toggle('boss', !!boss);
    if (boss) setText($('bbn'), boss.d.name, 'bbn');
    if (boss) $('bbf').style.width = Math.max(0, Math.round(100 * boss.hp / boss.maxhp)) + '%';
    if (lastOne(G) && !G._last && G.wave < G.total + 1 && G.waveN > 3) { G._last = G.wave; if (!bubbleOn()) UI.big(LAST_ONE); } // never over a tip
    if (G._last && G._last !== G.wave) G._last = 0;
  }
  // small chips for the Flotsam cards still working this night
  function updateHeld(G) {
    if (G.un) { UI.unchartedTick(G); return; }
    var h = LC.heldCards(G), key = h.map(function (x) { return x.id; }).join(',');
    if (cache.heldKey === key) return; cache.heldKey = key;
    $('held').innerHTML = h.map(function (x) { var d = LC.FLOTSAM[x.id]; return '<i title="' + d.name + ': ' + cardDesc(G, x.id) + '">' + ic('flot-' + x.id) + '</i>'; }).join('');
  }
  // what wave w really sends
  function waveList(G, w) { return LC.waveList ? LC.waveList(G, w) : G.waves[w] || []; }
  function updatePreview(G) {
    var box = $('pv'), nx = G.wave + 1, over = G.phase === 'victory' || G.phase === 'defeat' || (nx > G.total && !hasGoal(G)) || (G.tutorial && G.night === 1 && G.wave === 0);
    var key = G.seed + 'n' + G.night + ':' + nx + ':' + G.phase + ':' + (over ? 1 : 0) + ':' + G.tide;
    if (cache.pvk === key) return; cache.pvk = key;
    box.style.display = over ? 'none' : 'flex';
    if (over) return;
    var groups = [], at = {}, html = '';
    waveList(G, nx).forEach(function (g) { // one chip for each kind of fog, in the order they first come
      if (at[g[0]]) at[g[0]][1] += g[1]; else groups.push(at[g[0]] = [g[0], g[1]]);
    });
    groups.forEach(function (g) {
      var t = g[0], fresh = !LCS.data.seen['pv-' + t];
      for (var w = 1; w < nx; w++) waveList(G, w).forEach(function (q) { if (q[0] === t) fresh = false; });
      html += '<span class="pvi' + (fresh ? ' nw' : '') + '" data-e="' + t + '">' + ic('enemy-' + t) + g[1] + '</span>';
    });
    $('pvc').innerHTML = html;
    var dots = '';
    var far = G.endless || (G.un && G.un.keep); // waves without an end: only the stretch around now
    for (var w2 = far ? Math.max(1, nx - 2) : 1; w2 <= (far ? Math.max(1, nx - 2) + 11 : G.total) && nx <= G.total; w2++) {
      var boss = waveList(G, w2).some(function (q) { return LC.ENEMY_DEFS[q[0]].boss; });
      dots += '<i data-w="' + w2 + '" class="' + (LC.tideFor(G, w2) === 'high' && !surprise(G) ? 'h ' : '') + (boss ? 'b ' : '') + (w2 < nx ? 'c ' : '') + (w2 === nx ? 'n' : '') + '"></i>';
    }
    $('pvd').innerHTML = dots;
  }
  function bindPreview() {
    $('pvc').addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target.closest('.pvi') : null; if (!el) return;
      var t = el.getAttribute('data-e'), ed = LC.ENEMY_DEFS[t];
      LCS.data.seen['pv-' + t] = true; LCS.save(); cache.pvk = null;
      sayNow(fogIntro(t, App.G), 'warn', 4600);
      if (!LC.ENEMY_DEFS[t].boss) told(t);
    });
  }

  // ---------- actions ----------
  UI.callWave = function () {
    var G = App.G;
    if (!G || (G.phase !== 'prep' && !LC.canCallEarly(G)) || App.ui.paused) return;
    if (G.offer) { afterSweep = null; UI.showOffer(); return; } // asking for the next wave brings the cards up at once
    if (G.phase === 'prep' && G.wave === 0 && !G.towers.length) {
      // the answer to this tap can't wait behind a tip: it takes the tip's place (the tutorial's build spots stay lit)
      var hint = App.ui.hint;
      showPill('Build a tower first. Tap an open spot on the coast.', 'warn', 2200);
      askLights(2.2);
      if (bubbleOn() && tut.key !== 'build') { UI.hideBubble(); App.ui.hint = hint; } // the first tip keeps its bright spot and arrow
      return;
    }
    if (LC.startWave(G)) {
      G._wl = G.lives; waveList(G, G.wave).forEach(function (g) { LCS.data.seen['pv-' + g[0]] = true; }); cache.pvk = null;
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
      case 'shells': return needMore(LC.towerCost(App.G, type) - App.G.shells, ' for the ' + LC.TOWER_DEFS[type].name + '.');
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
      if (LC.haul(G, ht, c, r)) { if (!LCS.data.seen.moved) { LCS.data.seen.moved = true; LCS.save(); } ui.hauling = null; ui.placing = null; ui.selected = ht; LCA.play('place'); LCA.haptic('build'); }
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
      if ($('bubble').classList.contains('show') && tut.key === 'hint' && G.nightDef && G.nightDef.newTower === type) UI.hideBubble(); // the tip about this tower has done its job
      if (tut.on && (tut.key === 'build' || tut.key === 'play') && G.night === 1) {
        UI.showBubble(playTip(G), 'play');
      }
    } else if (res.reason === 'occupied') {
      ui.placing = null; ui.selected = G.grid[r][c]; LCA.play('tap');
    } else if (res.reason !== 'off') {
      UI.toast(reasonMsg(res, type), 'warn', 1400, res.reason === 'shells' ? function () { return App.G === G ? reasonMsg(res, type) : null; } : null); LCA.play('tap');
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
    unlockNight: function (type) {
      var n, rw;
      for (n = 1; n <= Camp.last(); n++) { rw = LC.NIGHTS[n].reward; if (rw.kind === 'tower' && rw.id === type) return n; }
      for (n = 2; n <= Camp.last(); n++) if ((LC.NIGHTS[n].towers || []).indexOf(type) >= 0) return n - 1; // no night's reward (the Lamp Post): the win before its first night
      return 0;
    }
  };

  // ---------- tutorial ----------
  var TUT = {
    1: ['Fog is coming for your lighthouse. Tap the bright light to build a Harpoon.', 'build'],
    2: ['Tap your tower to upgrade it.', 'upgrade'],
    3: ['Tap the fog to hit it with a Lantern Burst. You have two, and they recharge.', 'beam'],
    4: ['High tide! Fog comes by sea, and towers on the sand fire slower.', 'tide'],
    6: ['Snuffers hide in the dark. A Burst or the bell lights them up.', 'snuffer']
  };
  // what each new tower is for, shown in the tip bubble. Keep it short: with the line before it, two lines on a small phone
  var NEW_TIP = {
    net: 'It slows a group, and helps Harpoons bite on Puffs.',
    mortar: 'Big blasts hit crowds and split armor for good.',
    bell: 'It floats, hits fog nearby and finds Snuffers.',
    lamppost: 'It boosts towers nearby and reveals Snuffers.',
    foghorn: 'It pushes fog back, so your towers get more time.',
    tidemill: 'It earns shells each wave, less when flooded.',
    kelp: 'Put it on the path to hold fog in place.',
    crabpot: 'It crushes fog in water, mostly at high tide.'
  };
  var NEW_TIP_TELLS = { net: 'puff' }; // the new tower's line that already names a fog and its counter: that fog's own tip is not said too
  // Night 1: the one pad that covers most of the lane, so the first tower goes somewhere good
  function firstPad(G) {
    var lo = LC.ROUTE.low, a = {}, range = LC.TOWER_DEFS.harpoon.levels[0].range, best = null, r, c, s, n;
    for (r = 0; r < LC.ROWS; r++) for (c = 0; c < LC.COLS; c++) {
      if (!LC.cellAllows(G, 'harpoon', c, r) || LC.terrain(c, r) === 'S') continue; // grass or rock: sand floods
      n = 0;
      for (s = 0; s < lo.len; s += 0.25) { LC.pointAt(lo, s, a); if (Math.pow(a.x - c - 0.5, 2) + Math.pow(a.y - r - 0.5, 2) <= range * range) n++; }
      if (!best || n > best.n) best = { c: c, r: r, n: n };
    }
    return best;
  }
  // ---- is a tip still asking for something that can be done? ----
  function cheapestTower(G) {
    var best = null; ringTypes(G).forEach(function (t) { var c = LC.towerCost(G, t); if (best === null || c < best) best = c; });
    return best || 0;
  }
  function canPay(G) { return G.shells >= cheapestTower(G); }
  function fogOn(G) { return G.phase === 'wave' && G.enemies.some(function (q) { return !q.dead; }); }
  // a Burst tip is only for someone who has never cast one, with fog on the board and a charge to use
  function burstNews(G) { return fogOn(G) && G.ab.charges >= 1 && !G.st.casts && !LCS.data.seen.cast; }
  function stillTrue(key) {
    var G = App.G; if (!G) return true;
    if (key === 'beam') return burstNews(G);
    if (key === 'bellhint') return !G.st.bells && !LCS.data.seen.rung;
    if (key === 'upgrade') { var n = cheapestUpgrade(G); return n !== null && G.shells >= n && !G.st.upgrades; }
    if (key === 'upwait') return cheapestUpgrade(G) !== null && !G.st.upgrades;
    if (key === 'tidespot') return canPay(G);
    if (key === 'tide') return G.tide === 'high'; // about the water that is in: it goes when the water does
    if (key === 'movetip') return G.phase === 'prep' && G.haul > 0 && G.towers.length > 0 && !LCS.data.seen.moved && !App.ui.hauling && !App.ui.overlayOpen;
    return true;
  }
  function checkTips(G) {
    if (G.st && G.st.casts && !LCS.data.seen.cast) { LCS.data.seen.cast = true; LCS.save(); }
    if (G.st && G.st.bells && !LCS.data.seen.rung) { LCS.data.seen.rung = true; LCS.save(); }
    if (bubbleOn() && tut.key && !stillTrue(tut.key)) UI.hideBubble();
    followNumbers(G);
  }
  // A tip or a reply that counts shells says what the counter says, or goes.
  function playTip(G) {
    var more = Math.floor(G.shells / LC.towerCost(G, 'harpoon'));
    return more > 0 ? 'Nice! Your ' + G.shells + ' shells left are enough for ' + (more === 1 ? 'one more Harpoon' : more + ' more') + '. Build ' + (more === 1 ? 'it' : 'them') + ', then tap Start.' : READY;
  }
  function upwaitTip(need) { return 'An upgrade costs ' + need + ' shells. You\'ll have enough soon.'; }
  function tideTip(G) { return 'The tide washed in shells! The fog comes a new way now' + (canPay(G) ? ', so build by the lights.' : '. A tower costs ' + cheapestTower(G) + ' shells.'); }
  function needMore(short, what) { return short > 0 ? 'You need ' + short + ' more ' + (short === 1 ? 'shell' : 'shells') + what : null; }
  function followNumbers(G) {
    if (pillEl && pillEl.live) {
      var say = pillEl.live();
      if (say === null) { clearPill(); pump(); } else if (say !== pillEl.textContent) pillEl.textContent = say;
    }
    if (!bubbleOn()) return;
    var was = $('bubble-t').textContent, now = was, key = tut.key;
    if (key === 'play' && was !== READY) now = playTip(G);
    else if (key === 'upwait') {
      var need = cheapestUpgrade(G);
      if (need !== null && G.shells >= need) { UI.hideBubble(); return; } // checkUpgradeTip raises the real one
      if (need !== null) now = upwaitTip(need);
    } else if ((key === 'tide' || key === 'tidespot') && /^The tide washed in shells!/.test(was)) { now = tideTip(G); key = canPay(G) ? 'tidespot' : 'tide'; }
    if (now !== was) showBubbleNow(now, key);
  }
  UI.showBubble = function (text, key) {
    var pri = key === 'tide' || key === 'movetip' || key === 'hint' || key === 'bellhint' ? 2 : 3;
    var keep = key === 'bellhint'; // said once in a player's life, so it waits its turn however long that is
    // a 'hold' toast (Night 1's story line) is read out in full first; the bubble follows it
    if (pillEl && / hold/.test(pillEl.className)) { msgQ.push({ bubble: true, text: text, key: key, pri: pri, t: performance.now(), keep: true }); return; }
    if (pri === 2 && arrowsQueued()) { msgQ.push({ bubble: true, text: text, key: key, pri: pri, t: performance.now(), keep: true }); pump(); return; } // the tide warning and its arrows first
    if (pri >= 2) { clearPill(); if (bubbleOn() && pri < 3) { msgQ.push({ bubble: true, text: text, key: key, pri: pri, t: performance.now(), keep: keep }); return; } }
    else if (msgBusy()) { msgQ.push({ bubble: true, text: text, key: key, pri: pri, t: performance.now() }); return; }
    showBubbleNow(text, key);
  };
  // a message asks the player to build: the lights come up with it (render.js). soft: one slow breath
  function askLights(secs, soft, tide) { var t = performance.now() / 1000; App.ui.ask = { G: App.G, at: t, until: t + secs, soft: !!soft, tide: !!tide }; }
  // the lights by the flood's message stay as long as it does, and a few seconds more
  function endTideAsk() { var a = App.ui.ask; if (a && a.tide && a.until === Infinity) a.until = performance.now() / 1000 + 3; }
  // where the fog comes onto the screen: the first tile and a half of this tide's road that can be seen
  function wayIn() {
    var R = LC.ROUTE[App.G.tide], st = $('stage').getBoundingClientRect(), T = LCR.L.T, p = {}, out = [], s, got = 0;
    for (s = 0; s < R.len && got < 1.5; s += 0.25) {
      LC.pointAt(R, s, p); var x = st.left + p.x * T, y = st.top + p.y * T - (LCR.L.cy || 0);
      if (x < 0 || x > root.innerWidth || y < 0 || y > root.innerHeight) continue;
      got += 0.25;
      if (y < 130 * uiZ()) out.push([x - T * 0.45, x + T * 0.45]); // only the top of the screen is the tip's business
    }
    return out;
  }
  // The tip takes the widest clear stretch of the top row: right of the fog chips, left of the stats, off the fog's way in.
  // Where that is narrow the words take more lines; they are never cut.
  function placeBubble(force) {
    if (!bubbleOn() || !App.G) return;
    if (App.G.midTide) { midPlace(); return; } // with the road kept clear (below)
    var key = [cache.pvk, root.innerWidth, root.innerHeight, LCR.L.T, $('bubble-t').textContent].join();
    if (!force && cache.bubAt === key) return;
    var b = $('bubble'), Z = uiZ();
    b.style.width = b.style.maxWidth = b.style.marginRight = '';
    var r = b.getBoundingClientRect(); if (!r.width) return; // hidden behind a card: placed when it shows
    cache.bubAt = key;
    var lo = Math.max(chipsRight(), $('b-fast').getBoundingClientRect().right) + 4, hi = Math.min(r.right, $('stats').getBoundingClientRect().left - 4);
    var free = [], from = lo, best = null;
    wayIn().sort(function (a, c) { return a[0] - c[0]; }).forEach(function (w) {
      if (w[1] <= from || w[0] >= hi) return;
      if (w[0] > from) free.push([from, w[0]]);
      from = w[1];
    });
    if (hi > from) free.push([from, hi]);
    free.forEach(function (f) { if (!best || Math.min(f[1] - f[0], r.width) >= Math.min(best[1] - best[0], r.width)) best = f; }); // the right-hand one, unless it's narrower
    if (!best || (best[0] <= r.left + 0.5 && best[1] >= r.right - 0.5)) return; // fine where it is
    var w = Math.min(r.width, best[1] - best[0]), right = Math.min(best[1], r.right);
    b.style.width = b.style.maxWidth = w / Z + 'px';
    b.style.marginRight = Math.max(0, (b.parentNode.getBoundingClientRect().right - right) / Z) + 'px';
  }
  function showBubbleNow(text, key) {
    endTideAsk();
    if (key === 'bellhint') { LCS.data.seen.bellHint = true; LCS.save(); }
    if (key === 'tidespot') askLights(Infinity, false, true);
    else if (key === 'play' && text !== READY) askLights(3, true); // "build one more"
    var b = $('bubble'); hintUp = 0; $('bubble-t').textContent = text; b.classList.add('show'); tut.key = key; document.body.classList.add('bub');
    // counted the moment it is up, so it holds when Start is pressed at once; a line still waiting its turn has told nothing
    if (key === 'hint') Object.keys(NEW_TIP_TELLS).forEach(function (t) { if (text.indexOf(NEW_TIP[t]) >= 0) told(NEW_TIP_TELLS[t]); });
    b.classList.toggle('low', key === 'upwait' || key === 'build' || key === 'play' || key === 'upgrade' || key === 'tidespot'); // keep the top rows free while building
    App.ui.hint = key === 'upgrade' ? 'tower' : key === 'beam' ? 'beam' : key === 'build' ? 'build' : null;
    App.ui.suggest = key === 'build' && App.G && App.G.night === 1 && !App.G.towers.length ? firstPad(App.G) : null;
    if (App.G) App.G.countdownHold = true;
    placeBubble(true);
  }
  UI.hideBubble = function () {
    $('bubble').classList.remove('show'); document.body.classList.remove('bub');
    if (App.G) App.G.countdownHold = false;
    App.ui.hint = null; App.ui.suggest = null;
    endTideAsk();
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
    if (d[1] === 'beam') return; // said once there is fog to tap (UI.tick)
    if (d[1] === 'upgrade') { // never ask for an upgrade the player can't pay for: say what it costs and wait until they can
      var need = cheapestUpgrade(G);
      if (need === null || G.st.upgrades) return;
      if (G.shells < need) { UI.showBubble(upwaitTip(need), 'upwait'); return; }
    }
    LCS.data.seen[n] = true; LCS.save();
    UI.showBubble(d[0], d[1]);
  }
  function cheapestUpgrade(G) {
    var best = null; G.towers.forEach(function (t) { var c = LC.upgradeCost(G, t); if (c !== null && (best === null || c < best)) best = c; });
    return best;
  }
  // the waiting tip turns into the real one the moment the shells are there
  UI.checkUpgradeTip = function (G) {
    if (!G.tutorial || G.night !== 1 || LCS.data.seen[2] || G.wave < 1 || G.wave > 3 || G.phase !== 'prep' || App.ui.selected) return;
    var need = cheapestUpgrade(G); if (need === null || G.shells < need || G.st.upgrades) return;
    var showing = document.body.classList.contains('bub');
    if (showing && tut.key !== 'upwait') return; // another tip is up: this one waits its turn
    if (showing) UI.hideBubble();
    LCS.data.seen[2] = true; LCS.save(); UI.showBubble(TUT[2][0], TUT[2][1]);
  };
  UI.tutorialNext = function (n) { tutorialFor(n); };

  // first night with a new tower or the Lens: say what it is, once per save
  function startHints(G, sailed, told) { // sailed: the player came straight from "Play Night N"; told: and has read its opening line on the way
    var d = G.nightDef, seen = LCS.data.seen;
    if (!d) return;
    if (G.tutorial && d.n === 1) UI.toast(Story.before(1), 'tide hold', 2400); // short: the first hint follows it
    else {
      if (!sailed) { if (!G.endless) UI.toast('Night ' + d.n + ' \u00B7 ' + d.name, 'tide', 3200); } // Endless has its own line
      else if (!told) UI.toast(Story.before(d.n), 'tide hold', 4000); // the plate was skipped, or there was no map scene
    }
    if (G.tutorial) return;
    if (d.newTower && d.newTower !== 'harpoon' && !seen['t-' + d.newTower]) {
      seen['t-' + d.newTower] = true; LCS.save();
      var def = LC.TOWER_DEFS[d.newTower];
      UI.showBubble('Your new ' + def.name + ' is ready to build. ' + NEW_TIP[d.newTower], 'hint');
    }
    if (d.newFeature === 'lens' && !seen.bellHint && !seen.rung) UI.showBubble('Your Storm Bell is ready. Tap it to stun the fog and relight dark towers.', 'bellhint');
  }

  // ---------- the tide turns ----------
  var afterSweep = null; // what waits for the water to settle: a tip, never anything the player needs
  var offerAt = 0; // when the Flotsam cards may come up
  var firstTide = false; // the first flood is on screen: other messages wait
  // is the low-tide way really along a beach? (the stretch it doesn't share with the high-tide way)
  function onBeach() {
    var lo = LC.ROUTE.low, hi = LC.ROUTE.high, a = {}, b = {}, s, n = 0, k = 0;
    for (s = 0; s < lo.len; s += 0.25) {
      LC.pointAt(lo, s, a); LC.pointAt(hi, s, b);
      var c = Math.floor(a.x), r = Math.floor(a.y);
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 0.01 || c < 0 || r < 0 || c >= LC.COLS || r >= LC.ROWS) continue;
      n++; if (LC.terrain(c, r) === 'S' || LC.terrain(c, r) === 'I') k++;
    }
    return k >= n * 0.34;
  }
  // what the turn does to what you've built
  function tideBanner(G, to) {
    if (to !== 'high') return onBeach() ? 'Low tide! The fog is back on the beach.' : 'Low tide! The fog is back on its low-tide path.';
    var slow = 0, mills = 0;
    G.towers.forEach(function (q) { if (LC.terrain(q.c, q.r) !== 'S') return; if (q.type === 'tidemill') mills++; else if (q.type !== 'lamppost') slow++; });
    if (slow && wetRate(G) < 1) return 'High tide! ' + (slow === 1 ? 'Your tower on wet sand fires slower' : 'Your ' + slow + ' towers on wet sand fire slower') + ' until the water goes out.';
    if (mills) return 'High tide! ' + (mills === 1 ? 'Your Tide Mill is flooded and earns less' : 'Your Tide Mills are flooded and earn less') + ' until the water goes out.';
    return 'High tide! The fog is coming in by sea.';
  }
  function onTide(to) {
    var G = App.G, seen = LCS.data.seen, first = !seen.tideSwept, night1 = G.night === 1;
    seen.tideSwept = true; LCS.save();
    LCR.tideSweep(G, to, first || (night1 && to === 'high'));
    LCA.play(to === 'high' ? 'tide' : 'ebb');
    firstTide = to === 'high' && (first || night1);
    if (firstTide) { UI.messagesReset(); UI.hideBubble(); } // the tide line now, one tip after: nothing else
    if (to === 'high') LCA.haptic('medium');
    if (to === 'high' && (first || night1)) UI.big('The tide is coming in!');
    else {
      var line = tideBanner(G, to);
      UI.toast(line, 'tide bywave', line.length > 50 ? 4200 : 3000);
    }
    if (to === 'high' && night1) {
      afterSweep = function () {
        if (seen.tideSpots) return;
        seen.tideSpots = true; LCS.save();
        UI.showBubble(tideTip(G), canPay(G) ? 'tidespot' : 'tide');
      };
    } else if (G.night) {
      afterSweep = function () {
        if (G.haul > 0 && G.night >= 4) {
          if (!seen.haultip && stillTrue('movetip')) { seen.haultip = true; LCS.save(); UI.showBubble('Tap a tower, then Move, to shift it free. You get ' + (G.haul > 1 ? G.haul + ' moves' : 'a move') + ' each time the tide turns.', 'movetip'); }
        } else if (to === 'high' && !seen.tidehint && wetRate(G) < 1) { seen.tidehint = true; LCS.save(); UI.showBubble('Towers on wet sand fire slower until the water goes out. Grass stays dry.', 'tide'); }
      };
    }
  }

  // ---------- events ----------
  function tideWarning(G) {
    if (G.midTide) return; // the banner says it, in the prep before the wave it happens in
    if (LC.tideTurnsIn(G) === 1 && !surprise(G)) UI.toast(G.tide === 'low' ? 'The tide comes in after the next wave. Blue arrows show the fog\'s new way.' : 'The tide goes out after the next wave. Gold arrows show the fog\'s new way.', 'tide bywave arrows', 4200);
  }
  // the rewind and tide messages are about the wave to come: they go once it starts
  function dropWaiting() {
    msgQ = msgQ.filter(function (m) { return !/\b(rw|bywave|mv)\b/.test(m.cls || ''); });
    if (pillEl && /\b(rw|bywave|mv)\b/.test(pillEl.className)) clearPill();
  }
  // names only what can be used right now
  function douseLine(G) {
    var burst = G.ab.charges >= 1, bell = LC.bellReady(G);
    if (burst && bell) return 'A Snuffer put out a tower! Use a Burst or ring the bell to relight it';
    if (burst) return 'A Snuffer put out a tower! Use a Burst to relight it';
    if (bell) return 'A Snuffer put out a tower! Ring the bell to relight it';
    return 'A Snuffer put out a tower! It\'ll light up again in a few seconds';
  }
  UI.onEvent = function (e) {
    var G = App.G;
    if (G.un) { UI.unchartedEvent(e, G); if (e.k === 'offer') return; }
    switch (e.k) {
      case 'clear':
        if ($('big').textContent === LAST_ONE) unbig(); // it's popped: the words go with the wave
        track('wave_end', { mode: runMode(G), night: G.night || 0, wave: e.w, lives_lost: Math.max(0, (G._wl == null ? G.lives : G._wl) - G.lives), lives: G.lives, shells: G.shells });
        LCA.play('clear');
        var paid = Math.round(e.bonus * (G.nightDef ? G.nightDef.bonus : 1)); // what payClear really added
        sayCleared(e.early ? '+' + paid + ' shells for wave ' + e.w : 'Wave ' + e.w + ' cleared! +' + paid + ' shells'); // called early, its fog is still out
        // the record is kept as the waves fall, so leaving an Endless run never loses it
        if (G.endless && G.wavesCleared > (LCS.data.endlessBest || 0)) { LCS.data.endlessBest = G.wavesCleared; LCS.save(); }
        if (G.phase === 'prep') {
          App.ui.burstArmed = false; // no fog left to aim at: a tap on the sea mustn't spend a charge
          UI.tutorialNext(e.w + 1);
          tideWarning(G);
        }
        break;
      case 'tide': if (e.mid) midTurned(e.tide); else onTide(e.tide); break;
      case 'tidecoming': LCA.play('tap'); break;
      case 'turnwarn': // the Old Fog, at half health: the arrows are up, and the tide turns in a moment
        if (G.midTurn) { LCA.play('deep'); LCA.haptic('medium'); break; } // not the Old Fog: the banner says it
        sayNow(e.tide === 'high' ? 'The Old Fog is pulling the tide in! The sand floods in a moment.' : 'The Old Fog is pushing the tide out! The sand dries in a moment.', 'tide bywave', 3000);
        LCA.play('deep'); break;
      case 'gift': LCA.play('mill'); break;
      case 'finds': if (clearSaid) sayCleared(clearSaid + ', and your finds paid ' + e.v); break;
      case 'place': if (tut.key === 'tidespot') UI.hideBubble(); break;
      case 'first':
        var lg = LCS.data.campaign.log.enemies;
        if (!lg[e.type]) { fogDue(G, e.type); lg[e.type] = true; LCS.save(); } // one that slipped in unannounced is still told
        break;
      case 'wave':
        dropWaiting();
        fogsComing(G, e.w); // before any of them shows up and goes into the Log
        if (App.ui.hauling) App.ui.hauling = App.ui.placing = null; // a move not made before the wave is over with
        if (e.bank) { UI.big('A fog bank rolls in'); LCA.play('boss'); }
        break;
      case 'offer': offerAt = performance.now() + 450; break; // UI.tick shows the cards once the board is free
      case 'picked': LCA.play('upgrade'); break;
      case 'flash': LCA.play('tap'); break;
      case 'lburst': LCA.play('lburst'); LCA.haptic('medium'); break;
      case 'stormbell': LCA.play('stormbell'); LCA.haptic('medium'); break;
      case 'charge': LCA.play('tap'); break;
      case 'boss': LCA.play('boss'); UI.toast(e.type === 'oldfog' ? 'Here comes the Old Fog!' : 'Here comes a Fog Whale!', 'warn', 3000); break;
      case 'defeat': UI.messagesReset(); LCA.play('lose'); LCA.haptic('lose'); document.body.classList.add('dusk'); queueEnd(1000); break;
      case 'victory':
        UI.messagesReset(); // a warning about the fight is over with it
        LCA.play('win'); LCA.haptic('win');
        if (passes(G)) queueEnd(1300); else { dawn(); queueEnd(1900); } // Night 4: the night holds until the Old Fog has gone by
        if (G.night && !G.storm && !G.endless && !Camp.won(G.night) && UI.warmScene) UI.warmScene(G.night); // a first win: start painting the map's scene now
        break;
      case 'kill': onKill(e, G); break;
      case 'leak':
        if (!(G.night === 1 && e.n <= 2)) { var lf = $('leakfx'); lf.classList.add('on'); setTimeout(function () { lf.classList.remove('on'); }, 120); } // Night 1: a small leak gets only the ring where it slipped by
        LCA.play('leak'); LCA.haptic('life'); break;
      case 'douse': // said once a night or run; after that the sound and the dark tower tell it
        if (!G.douseSaid) { G.douseSaid = true; UI.toast(douseLine(G), 'warn must', 2600); }
        LCA.play('douse'); break;
      case 'sound': LCA.play('boss'); UI.toast((e.type === 'oldfog' ? 'The Old Fog' : 'The Fog Whale') + ' breathed out a fog bank! Clear it with a Burst', 'warn', 3200); break;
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
      case 'upgrade': LCA.play('upgrade'); LCA.haptic('build'); if (tut.key === 'upgrade') UI.hideBubble(); break;
      case 'sell': LCA.play('sell'); break;
      case 'rewind': LCA.play('rewind'); break;
    }
    if (G && G.tutorial && !G.night && (G.wave === 5 || G.wave === 6) && G.phase === 'wave') LCS.data.tutorialDone = true;
  };
  function queueEnd(ms) {
    var G = App.G; clearTimeout(endTimer);
    endTimer = setTimeout(function () {
      if (App.G !== G) return;
      if ($('lo-go')) { queueEnd(400); return; } // the tower pick is up, and Back may return to this run
      if (G.phase === 'defeat' && LC.canRewind(G)) showRewind();
      else if (G.phase === 'victory' && passes(G) && !G.passShown) startPass(G);
      else showResults();
    }, ms);
  }

  // ---------- after Night 4's last fog: the Old Fog passes, far out, then (first win) the ending card on the same sea ----------
  var cine = null; // { kind: 'pass' | 'beat', G, at }
  function passes(G) { return G.night === 4 && !G.storm && !G.endless; }
  function wantsBeat(G) { return passes(G) && !Camp.won(4); }
  function dawn() { document.body.classList.add('dawn'); }
  function startPass(G) {
    G.passShown = true; G.beatWanted = wantsBeat(G);
    if (!G.paid) pay(G, LC.result(G)); // the win is safe even if the game is closed while you watch
    UI.messagesReset(); UI.hideBubble(); App.ui.selected = null;
    LCS.data.seen.oldfogPass = true; LCS.save();
    document.body.classList.add('cine');
    LCR.oldFogStart(G.beatWanted); LCA.play('deep');
    cine = { kind: 'pass', G: G, at: performance.now() };
    overlay('<div class="cine-pass"><small>Tap to skip</small></div>', 'cine');
    $('overlay').querySelector('.cine-pass').addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (performance.now() - cine.at > 400) endPass(); // a last Burst tap must not skip it
    });
  }
  function endPass() {
    if (!cine || cine.kind !== 'pass') return;
    var G = cine.G;
    if (G.beatWanted) showBeat(G); else { endCine(); showResults(); }
  }
  function endCine() {
    if (!cine) return;
    cine = null; document.body.classList.remove('cine'); LCR.oldFogClear(); dawn();
  }
  function showBeat(G) {
    G.beatShown = true;
    LCR.oldFogLeave();
    cine = { kind: 'beat', G: G, at: performance.now() };
    overlay('<div class="beat"><div class="beat-text"><p>That was the Old Fog, and it has the boats\' lost lamps.</p>' +
      '<p>It could have come closer. Why did it only look?</p>' +
      '<button class="btn" id="bt-on">Go on</button></div></div>', 'cine');
    var done = false;
    $('overlay').querySelector('.beat').addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (done || performance.now() - cine.at < 700) return;
      done = true; endCine(); showResults();
    });
  }

  // ---------- overlays ----------
  function overlay(html, cls) {
    // a card over a 'must' message that hasn't been read yet: it is said again once the card is gone
    if (pillMust) { if (performance.now() - pillAt < pillMust.ms * 0.7) msgQ.push(pillMust); clearPill(); }
    var o = $('overlay'); clearTimeout(leaveT); UI.closeRing(); App.ui.burstArmed = false; o.innerHTML = html; o.classList.add('show'); o.className = 'show' + (cls ? ' ' + cls : '');
    if (UI.looseMap) UI.looseMap();
    App.ui.overlayOpen = true; App.ui.covered = /\bfull\b/.test(cls || ''); document.body.classList.add('ovl'); // the hint bubble waits behind overlays
    UI.spend();
  }
  var leaveT = 0, LEAVE = 110; // ms a card takes to fade away
  UI.closeOverlay = function () {
    clearTimeout(leaveT);
    var o = $('overlay'); o.classList.remove('show'); o.className = ''; o.innerHTML = ''; App.ui.overlayOpen = App.ui.covered = false; document.body.classList.remove('ovl');
    if (UI.looseMap) UI.looseMap();
    UI.spend();
  };
  // the same, seen: the game and its taps are back at once, while the card and the dimming fade out over the top
  function fadeOverlay() {
    var o = $('overlay'); clearTimeout(leaveT); o.classList.add('leaving');
    App.ui.overlayOpen = App.ui.covered = false; document.body.classList.remove('ovl');
    leaveT = setTimeout(UI.closeOverlay, LEAVE); UI.spend();
  }
  // the screen on show, set aside whole (buttons, state and all); returns how to put it back
  function keepOverlay() {
    var o = $('overlay'); if (!o.classList.contains('show')) return null;
    var cls = o.className.replace(/^show ?/, ''), kids = Array.prototype.slice.call(o.childNodes), size = root.innerWidth + 'x' + root.innerHeight;
    var art = Array.prototype.map.call(o.querySelectorAll('canvas.ns-art'), function (c) { return [c, c.parentNode]; }); // looseMap takes these out meanwhile
    return function () {
      overlay('', cls); kids.forEach(function (k) { o.appendChild(k); });
      art.forEach(function (a) { if (a[0].parentNode !== a[1]) a[1].insertBefore(a[0], a[1].firstChild); });
      menuAt = performance.now();
      if (size !== root.innerWidth + 'x' + root.innerHeight) root.dispatchEvent(new Event('resize')); // the map repaints for the new size
    };
  }
  // a card: in the sheet over the map when one is open, else as the overlay itself
  function card(html) { var s = $('sheet'); if (s) { s.innerHTML = html; UI.spend(); } else overlay(html); }
  // ---------- the change-of-place veil: the old screen dims into soft navy, the new one is painted beneath, then it lifts ----------
  // Only a player's own tap (a trusted event) gets it; tests and tools that call a screen directly, or click() a button, stay synchronous.
  var veil = null, veilBusy = false;
  var VEIL_DOWN = 90, VEIL_HOLD = 250, VEIL_DEAF = 40; // ms: dim, most we wait for a screen still painting, taps swallowed once it starts to lift
  // finish the new screen's own entrances (card pop-in, fades) while it is still covered, so it arrives whole
  UI.settle = function () {
    var o = $('overlay');
    if (!o.getAnimations) return;
    o.getAnimations({ subtree: true }).forEach(function (a) { try { if (a.effect.getTiming().iterations !== Infinity) a.finish(); } catch (e) { /* leave it running */ } });
  };
  // two frames: whatever was just put up has been drawn (without frames, e.g. a hidden tab, carry on all the same)
  function drawn(fn) {
    var done = false, go = function () { if (!done) { done = true; fn(); } };
    root.requestAnimationFrame(function () { root.requestAnimationFrame(go); });
    setTimeout(go, 120);
  }
  UI.go = function (ev, change, prepare) { // prepare(): slow work done behind the veil in slices, true once it is finished
    if (!ev || !ev.isTrusted) return change();
    if (veilBusy) return; // a second tap on the old button never fires twice
    veilBusy = true;
    var tappedAt = performance.now();
    if (veil) veil.remove();
    var v = veil = document.createElement('div');
    v.className = 'vl'; document.body.appendChild(v);
    void v.offsetWidth; v.classList.add('on');
    function free() { if (veil === v) veilBusy = false; v.style.pointerEvents = 'none'; }
    function remove() { clearTimeout(safety); free(); v.remove(); if (veil === v) veil = null; }
    var safety = setTimeout(remove, 2500); // whatever happens, the veil never stays up
    function lift() {
      UI.settle(); v.classList.add('gone'); UI.spend(ev, tappedAt);
      setTimeout(free, VEIL_DEAF); setTimeout(remove, 230);
    }
    setTimeout(function prep() {
      if (prepare && !prepare()) { clearTimeout(safety); safety = setTimeout(remove, 2500); setTimeout(prep, 0); return; }
      UI.holdVeil = null; // a screen that paints in pieces sets this while change() runs
      try { change(); } finally {
        var since = performance.now(), ready = UI.holdVeil;
        (function wait() {
          if (ready && !ready() && performance.now() - since < VEIL_HOLD) { setTimeout(wait, 16); return; }
          UI.settle(); drawn(lift);
        })();
      }
    }, VEIL_DOWN);
  };
  // overlay buttons that lead to another place (the pause menu's buttons are matched here too); Restart only on the tap that restarts
  var PLACES = /^#(lo-back|o-nights|o-vil|o-log|o-again|o-storm|o-see|lg-back|ns-vil|ns-log|ns-back|rv-go|rv-nights|rv-storm)$/;
  // ---------- buttons that ask once more (Restart, Restore) ----------
  var ARM_DEAF = 450, ARM_FOR = 3000; // ms: a tap this soon after the last is the end of a double tap; the question is withdrawn after this
  function calm(el) {
    if (!el.classList.contains('armed')) return;
    clearTimeout(el.armT); el.classList.remove('armed'); if (el.idle !== null) el.innerHTML = el.idle; if (el.onCalm) el.onCalm();
  }
  function wait(el) { el.armedAt = performance.now(); clearTimeout(el.armT); el.armT = setTimeout(function () { calm(el); }, ARM_FOR); }
  // Every "tap again" in the game goes through here, so a double tap never confirms anything.
  // true: this tap confirms. false: it has armed the button, which now reads `ask` in red-orange (no `ask`: the caller says it elsewhere).
  function confirmTap(el, ask, onCalm) {
    if (el.classList.contains('armed')) {
      if (performance.now() - el.armedAt < ARM_DEAF) { wait(el); return false; }
      calm(el); return true;
    }
    el.idle = ask ? el.innerHTML : null; if (ask) el.textContent = ask; el.classList.add('armed'); el.onCalm = onCalm; wait(el);
    return false;
  }
  UI.confirmTap = confirmTap; UI.calm = calm;
  // ---------- the run that starting another one would end (or set aside) ----------
  UI.heldRun = function () { var G = App.G; return G && (G.wave > 0 || G.towers.length > 0) && !G.paid && G.phase !== 'victory' && G.phase !== 'defeat' ? G : null; };
  UI.runName = function (G) { return G.endless ? 'your Endless run' : G.storm ? 'your Storm Tide run on Night ' + G.night : 'your run on Night ' + G.night; };
  // said on the map after the first tap: what that second tap costs
  UI.lossAsk = function (G) {
    if (G.un) return 'Tap again to leave your coast. This wave will start over when you go back.'; // between waves nothing is lost, so nothing is asked
    return 'Tap again and ' + UI.runName(G) + ' will be lost.' + (G.endless ? ' Your best is saved.' : '');
  };
  // ---------- a tap that has just closed something: for `ms`, another on the same spot isn't meant for what was underneath ----------
  var HUSH_R = 40, hushed = null;
  function hushSpot(ev, ms, hit) { // a click from the keyboard or a script has no spot
    if (ev && (ev.clientX || ev.clientY)) hushed = { x: ev.clientX, y: ev.clientY, until: performance.now() + ms, hit: hit };
  }
  document.addEventListener('click', function (ev) {
    if (hushed && performance.now() < hushed.until && Math.hypot(ev.clientX - hushed.x, ev.clientY - hushed.y) <= HUSH_R && hushed.hit(ev.target)) ev.stopPropagation();
  }, true);
  // Whatever a tap closes, builds or opens, the second half of a double tap lands on what is now under the finger. So for a
  // moment a tap on that same spot does nothing at all, on the board or on a button; a tap anywhere else works as ever.
  // UI.spend() marks the player's last tap as used up: call it wherever a tap has just changed what is under it.
  var SPENT = 300, SPENT_R = 16, lastTap = null, spent = null, eat = false;
  // where the finger was: a browser may shift a touch's click by many px, onto the nearest button, so the pointer's own spot is kept
  function tapped(ev) { if (ev.clientX || ev.clientY) lastTap = { x: ev.clientX, y: ev.clientY, at: performance.now() }; }
  // ev, at: for a change made later than its tap (behind the veil). The moment is counted from the tap, with a little after
  // the new screen shows for a finger already on its way down.
  UI.spend = function (ev, at) {
    var now = performance.now(), p = lastTap && now - lastTap.at < (ev ? 2500 : 150) ? lastTap : null;
    if (p) spent = { x: p.x, y: p.y, until: ev ? Math.max(at + SPENT, now + 120) : now + SPENT };
  };
  document.addEventListener('pointerdown', function (ev) {
    // timed by when the finger landed (ev.timeStamp): while a phone is busy painting the next screen, the tap itself arrives late
    // a double tap lands within a few px of itself. Anything farther is meant: the nearest other spot or tower can be 26 px from a ring's button
    eat = !!spent && LCHold.at(ev.timeStamp) < spent.until && Math.hypot(ev.clientX - spent.x, ev.clientY - spent.y) <= SPENT_R &&
      !(ev.target.closest && ev.target.closest('.ns-gear')); // the gear stays quick to tap again
    if (eat) ev.stopPropagation(); else spent = null; // a tap anywhere else ends the wait: what comes next is no double tap
  }, true);
  document.addEventListener('pointerup', tapped, true);
  document.addEventListener('click', function (ev) {
    if (eat && ev.detail > 0) { eat = false; ev.stopPropagation(); ev.preventDefault(); return; }
    if (!lastTap || performance.now() - lastTap.at > 150) tapped(ev);
  }, true);
  function onMap(t) { return !!t.closest('.ns') && !t.closest('.ns-gear'); } // the gear stays quick to tap again
  function besidePause(t) { return t === $('overlay') && !!t.querySelector('.modal.mn'); }
  function on(sel, fn) {
    var el = $('overlay').querySelector(sel);
    if (el) el.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var armed = el.classList.contains('armed'), sure = armed && sel === '#o-rst';
      if (armed && performance.now() - el.armedAt < ARM_DEAF) { wait(el); return; } // each one starts the wait again: mashing never confirms
      LCA.play('tap');
      if (PLACES.test(sel) || sure) UI.go(ev, function () { fn(ev); }); else fn(ev);
    });
  }
  UI.overlay = overlay; UI.on = on; UI.ic = ic; UI.card = card;

  // ---------- analytics helpers (events are defined in src/analytics.js) ----------
  function track(name, props) { if (root.LCAn) root.LCAn.track(name, props); }
  UI.track = track;
  function runMode(G) { return G.un ? 'uncharted' : G.storm ? 'storm' : 'night'; }
  function towerCounts(G) { var o = {}; G.towers.forEach(function (t) { o[t.type] = (o[t.type] || 0) + 1; }); return o; }
  // a run that was started and then left before it finished
  function trackQuit(G, why) {
    if (!G || G._quit || G.paid || G.phase === 'victory' || G.phase === 'defeat' || !G.wave) return;
    G._quit = true;
    track('quit_mid_night', { mode: runMode(G), night: G.night || 0, wave: G.wave, lives: G.lives, towers: G.towers.length, why: why });
  }
  UI.trackQuit = trackQuit;
  // One-time "Add to Home Screen" tip for iPhone/iPad Safari: Safari clears a site's saved data after 7 days away unless it is installed.
  // ---------- next goal ----------
  // the one thing to do next, shown on the night select and the end screens
  UI.nextGoal = function () {
    var n, N;
    for (n = 1; n <= Camp.last(); n++) if (!Camp.won(n)) { N = LC.NIGHTS[n]; return 'Next: Night ' + n + ' \u00B7 ' + N.name; }
    for (n = 1; n <= Camp.last(); n++) if (Camp.won(n) < 3) return 'For 3 stars on Night ' + n + ': ' + LC.challengeText(n).replace(/^Win/, 'win') + '.';
    return Camp.won(4) ? 'Every night is yours. There are always uncharted coasts to sail.' : 'Replay any night you like';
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
    x.fillText(G.storm ? 'Storm Tide' : 'Night ' + G.night + ' \u00B7 ' + G.nightDef.name, W / 2, 175);
    x.fillStyle = r.won ? '#FFD25A' : '#9fb3e6'; x.font = '700 56px Fredoka, Nunito, sans-serif';
    var line = '\u2605'.repeat(r.stars) + '\u2606'.repeat(3 - r.stars);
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
    var text = 'Lantern Coast \u00B7 Night ' + (G.night || 12) + ' ' + '\u2605'.repeat(r.stars) + '\u2606'.repeat(3 - r.stars);
    function done(m, how) { track('share', { kind: 'night', method: how }); if (btn) btn.textContent = m; }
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

  UI.homeTipHtml = function () {
    var d = LCS.data;
    if (root.LC_CONFIG && (root.LC_CONFIG.target === 'itch' || root.LC_CONFIG.target === 'crazygames')) return ''; // the itch.io version points iPhone players to full screen from Settings instead
    if (d.seen.homeTip || !root.LCAn || root.LCAn.platform() !== 'ios' || root.LCAn.standalone()) return '';
    d.seen.homeTip = true; LCS.save();
    return '<div class="addhome"><b>Keep your progress</b> Tap Share, then Add to Home Screen. Otherwise Safari may clear your save if you\'re away for 7 days. You can also back it up with a save code, in Settings (the gear on the map).</div>';
  };

  function showRewind() {
    var G = App.G, w = LC.rewindTarget(G), at = performance.now();
    LCA.play('lose');
    overlay('<div class="modal rw"><div class="rw-top">' + ic('who-pip-worried', 'face') + '<div><h2 class="bad">The fog reached the village</h2><p class="sub">Wave ' + G.wave + ' got the better of you. Once a ' + (G.un ? 'run' : 'night') + ', you can turn back the tide and try again from wave ' + w + ' with ' + LC.rewindShells(G) + ' extra shells.' + (G.storm ? ' Rewinding gives up your third star.' : '') + '</p></div></div>' +
      '<div class="rw-row"><button class="btn dim" id="o-end">Give up</button><button class="btn" id="o-rw">' + ic('ui-rewind') + 'Rewind to wave ' + w + '</button></div></div>');
    // the card can land under a finger that is still tapping the board: it takes no taps for the first moment
    function early() { return performance.now() - at < ARM_DEAF; }
    on('#o-rw', function () {
      if (early()) return;
      if (LC.rewind(G)) { LCR.forgetBreath(); document.body.classList.remove('dusk'); afterSweep = null; UI.closeOverlay(); App.ui.selected = null; App.ui.placing = null; LCR.clearFx();
        UI.messagesReset(); // what was still waiting to be said belongs to the lost wave
        UI.toast('The tide turned back and you got ' + LC.rewindShells(G) + ' extra shells. Wave ' + (G.wave + 1) + ' waits for you.', 'tide rw', 3400); tideWarning(G); UI.fillAfter(); }
    });
    on('#o-end', function () { if (!early()) showResults(); });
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
    return '<button class="btn alt storm" id="o-storm"' + (u ? '' : ' disabled') + '><span>Storm Tide<small>' + (u ? 'The Long Night, but tougher. ' + (stormBest(12) ? 'Best ' + stormBest(12) + '/3 stars' : stormWonAt(12) ? 'You\'ve won it before.' : 'You haven\'t earned a star here yet.') : 'Win Night 12 to unlock') + '</small></span></button>';
  }
  function title(G) {
    if (G.un) return 'Uncharted Coast ' + G.un.code;
    if (G.endless) return 'Endless Long Night';
    if (G.night) return 'Night ' + G.night + ' \u00B7 ' + (G.storm ? 'Storm Tide' : G.nightDef.name);
    return 'Lantern Coast';
  }

  function pay(G, r) {
    var d = LCS.data, c = d.campaign;
    G.paid = true;
    Keep.drop(); // before anything is paid: a finished night can never be played, and paid, again
    track('night_end', { mode: runMode(G), night: G.night || 12, won: r.won, stars: r.stars, waves: r.waves, lives: r.lives, secs: Math.round(G.t), rewound: !!r.rewound, towers: towerCounts(G) });
    // pearls are paid in full the first time a night is won; replaying a night or Storm Tide pays half, so the Village is earned by moving on
    if (!G.endless && (G.storm || (c.won[G.night || 12] || 0) > 0)) { r.pearls = Math.ceil(r.pearls / 2); G.halfPay = true; }
    d.pearls += r.pearls; d.runs = (d.runs || 0) + 1; d.tutorialDone = true;
    if (G.endless) { G.newBest = r.waves > (G.bestBefore === undefined ? d.endlessBest || 0 : G.bestBefore); d.endlessBest = Math.max(d.endlessBest || 0, r.waves);
    } else if (G.storm) {
      var sn = G.night || 12;
      if (r.stars > (d.stormStars || 0)) d.stormStars = r.stars;
      if (r.stars > ((d.stormBest || {})[sn] || 0)) { d.stormBest = d.stormBest || {}; d.stormBest[sn] = r.stars; }
      if (r.won) { d.stormWins = (d.stormWins || 0) + 1; d.stormWon = d.stormWon || {}; d.stormWon[sn] = 1; }
    }
    else {
      var n = G.night || 12, prev = c.won[n] || 0;
      if (r.won) {
        G.firstWin = !prev;
        if (G.firstWin) d.pendingScene = n; // kept in the save until the next visit to the map has shown it
        if (r.stars > prev) c.won[n] = r.stars;
        if (n === 12) { if (r.stars > (d.stars || 0)) d.stars = r.stars; d.normalWins = (d.normalWins || 0) + 1; }
        var rw = LC.NIGHTS[n].reward;
        if (G.firstWin && (rw.kind === 'pearls' || rw.kind === 'village')) { d.pearls += rw.n; G.bonusPearls = rw.n; }
        if (G.firstWin && rw.kind === 'node') {
          d.tree = d.tree || {}; d.treeFree = d.treeFree || {};
          // already bought: the pearls paid for it come back, and it stays through a reset like any gift
          if (d.tree[rw.id] && !d.treeFree[rw.id]) { G.gaveBack = LC.KEEPER_TREE.filter(function (k) { return k.id === rw.id; })[0].cost; d.pearls += G.gaveBack; }
          d.tree[rw.id] = 1; d.treeFree[rw.id] = 1;
        }
      }
    }
    LCS.save();
  }

  // Storm Tide, night by night. An old save may know a night was won without knowing how well.
  function stormBest(n) { return (LCS.data.stormBest || {})[n] || 0; }
  function stormWonAt(n) { return !!(LCS.data.stormWon || {})[n]; }
  function resultGoal(G, r) {
    if (G.endless) return '';
    if (G.storm) {
      var s = stormBest(G.night);
      return s ? 'Your best on this night in Storm Tide is ' + s + ' of 3 stars.' : stormWonAt(G.night) ? 'You\'ve won this night on Storm Tide before.' : 'You haven\'t earned a Storm Tide star on this night yet.';
    }
    var n = G.night || 12;
    if (!r.won && root.LCE && LCE.gated(n + 1)) return Camp.won(n) ? '' : 'Night ' + (n + 1) + ' and the nights after it are part of the full game.';
    if (!r.won) return Camp.won(n) ? '' : 'Win Night ' + n + ' to ' + (n === 12 ? 'unlock Storm Tide.' : n < Camp.last() ? 'unlock Night ' + (n + 1) + '.' : 'finish the coast.');
    var parts = [];
    var next = n >= Camp.last() ? UI.nextGoal() : ''; // earlier nights already tease the next one below
    if (next && next.indexOf('For 3 stars') !== 0) parts.push(next); // the last win doesn't end on an old night's chore
    return parts.join('<br>');
  }
  UI.resultGoal = resultGoal;
  function showResults() {
    var G = App.G;
    if (G.un) { UI.unchartedEnd(G); return; }
    var r = LC.result(G), d = LCS.data;
    if (!G.paid) pay(G, r);
    var html = '<div class="modal res"><div class="rl"><h2 class="' + (r.won ? '' : 'bad') + '">' + (r.won ? 'Victory!' : 'The fog won this time') + '</h2>';
    html += '<div class="ntag">' + title(G) + '</div>';
    if (G.storm) html += '<div><span class="rule storm">Storm Tide</span></div>';
    // the lost fleet: campaign nights only. A first win brings that night's boat home; replays keep the plain lines.
    var sn = !G.storm && !G.endless ? G.night : 0, tale = ''; // the story (or the plain line) heads the button column
    if (sn && r.won && G.firstWin) {
      tale = '<div class="tale"><div class="teller">' + ic(sn === Story.FLEET ? 'who-nan' : 'who-pip', 'face') + '<div><p class="sub story">' + Story.after(sn) + '</p><div class="boats">' + Story.tally(d.campaign.won) + '</div></div></div>' +
        (sn === Story.FLEET ? '<p class="sub ending">' + Story.ENDING + '</p>' : '') + '</div>';
    } else if (sn && !r.won && !Camp.won(sn)) tale = '<div class="teller loss">' + ic('who-pip-worried', 'face') + '<p class="sub story">' + Story.LOSS + '</p></div>';
    else {
      var place = r.won ? LC.MAPS[G.map].name : '';
      var line = r.won ? (r.lost >= 10 ? 'The lanterns burn, but ' + place + ' took a hit.' : 'The lanterns burn bright. ' + place + ' is safe.') : G.endless ? (r.waves ? 'You held out for ' + r.waves + (r.waves === 1 ? ' wave.' : ' waves.') + (G.newBest ? ' That\'s your best run yet!' : '') : 'The fog got in before you could clear a wave. Have another go!') : 'The village is still standing. Try again.';
      tale = '<div class="teller plain">' + ic(r.won ? 'who-pip' : 'who-pip-worried', 'face') + '<p class="sub story">' + line + '</p></div>';
    }
    if (G.endless) html = html.replace('The fog won this time', 'The fog got through at last');
    if (!G.endless) html += '<div class="stars">' + UI.starsHtml(r.stars) + '</div>';
    html += '<div class="stats' + (G.newBest ? ' nb' : '') + '">' + (G.endless ? '<span>Waves survived</span><b>' + r.waves + '</b><span>Best run</span><b>' + (d.endlessBest || 0) + (G.newBest ? ' <em>new best!</em>' : '') + '</b>' : '<span>Waves cleared</span><b>' + r.waves + ' / ' + G.total + '</b><span>Lives left</span><b>' + r.lives + '</b>');
    if (!G.endless && !G.storm) html += '<span>Best stars</span><b>' + Camp.won(G.night || 12) + ' / 3</b>';
    if (G.storm && (stormBest(G.night) || !stormWonAt(G.night))) html += '<span>Best Storm stars</span><b>' + stormBest(G.night) + ' / 3</b>';
    var nxt = (G.night && !G.storm && r.won && G.night < Camp.last()) ? G.night + 1 : 0;
    var paid = G.halfPay ? (G.storm ? 'Pearls (Storm Tide pays half)' : 'Pearls (replays pay half)') : 'Pearls earned';
    // a night with a later one shows the bonus on its reward card; the last has only this one
    html += '<span class="pe">' + paid + '</span><b style="color:#bfeaff">+' + r.pearls + '</b>' + (G.bonusPearls && !nxt ? '<span>Bonus pearls</span><b style="color:#bfeaff">+' + G.bonusPearls + '</b>' : '') + '</div>';
    if (r.won && r.challenge) html += '<div class="dly star-list">' + [[true, 'Win the night.'], [r.lost <= 5, 'Lose no more than 5 lives (you lost ' + r.lost + ').'], [r.challengeMet, LC.challengeText(G.night) + '.']].map(function (s) { return '<span class="' + (s[0] ? 'ok' : '') + '">' + (s[0] ? '\u2605 ' : '\u2606 ') + s[1] + '</span>'; }).join('') + '</div>';
    else if (r.won) html += '<div class="dly">One star for winning, one for keeping 15 lives or more, and one if you never rewind</div>';
    if (!r.won) {
      var worst = null, lk = G.leakBy || {};
      Object.keys(lk).forEach(function (k) { if (!worst || lk[k] > lk[worst]) worst = k; });
      if (worst) {
        var wd = LC.ENEMY_DEFS[worst], who = wd.boss ? (worst === 'oldfog' ? wd.name : 'The ' + wd.name) : wd.name + 's';
        html += '<div class="dly"><b>' + who + '</b> cost you the most, ' + Math.min(lk[worst], G.st ? G.st.lives0 : 20) + (Math.min(lk[worst], G.st ? G.st.lives0 : 20) === 1 ? ' life. ' : ' lives. ') + fogAdvice(worst, G) + '</div>';
      }
    }
    var goal = resultGoal(G, r);
    if (goal) html += '<div class="goal">' + goal + '</div>';
    if (r.won) html += UI.homeTipHtml();
    var paidNext = !!(nxt && root.LCE && LCE.gated(nxt)); // the free version stops here
    if (paidNext && G.firstWin) html += '<div class="dly tmrw"><span>Night ' + nxt + ' and the rest of the coast are part of the full game.</span></div>';
    else if (nxt && G.firstWin) { // a replay has nothing new to promise
      var ne = LC.NIGHTS[nxt].newEnemy;
      html += '<div class="dly tmrw">' + (ne ? ic('enemy-' + ne, 'new-fog') : '') + '<span>' + Story.tomorrow(nxt) + '</span></div>';
    }
    // one gold button on top, then the others in rows
    var share = r.won && !(root.LC_CONFIG && root.LC_CONFIG.target === 'crazygames') ? '<button class="btn alt" id="o-sharecard">Share</button>' : '';
    html += '</div><div class="rr">' + tale;
    var see = r.won && !G.storm && !G.endless && G.night === Camp.last() && d.pendingScene === Camp.last(); // the homecoming is waiting on the map
    if (see) html += '<button class="btn" id="o-see">See the coast<small>Every boat is home</small></button><div class="row2"><button class="btn alt" id="o-again">Play again</button>' + share + '</div>';
    else if (nxt) html += '<button class="btn" id="o-next">' + (G.firstWin && !G.revealShown && UI.showReveal ? 'See what you won' : paidNext ? 'See the full game<small>Night ' + nxt + ' is part of it</small>' : 'Next night<small>Night ' + nxt + ' \u00B7 ' + LC.NIGHTS[nxt].name + '</small>') + '</button><div class="row2"><button class="btn alt" id="o-again">Replay this night</button>' + share + '</div>';
    else html += '<button class="btn" id="o-again">' + (r.won ? 'Play again' : 'Try again') + '</button>';
    if (G.night === 12 && !G.storm && r.won) html += stormBtn();
    html += '<div class="row2">' + (see ? '' : '<button class="btn alt" id="o-nights">All nights</button>') + '<button class="btn alt" id="o-vil">Village</button>' + (nxt || see ? '' : share) + '</div></div></div>';
    overlay(html);
    UI.warmScene();
    on('#o-see', function () { UI.showNights(); });
    on('#o-sharecard', function () { UI.share(G, r, $('o-sharecard')); });
    on('#o-again', function () { UI.startRun(G.endless ? 'endless' : G.storm ? 'storm' : 'night', G.night || 12); });
    on('#o-next', function (ev) { if (G.firstWin && !G.revealShown && UI.showReveal) { G.revealShown = true; UI.showReveal(G, r); return; } UI.go(ev, function () { UI.startRun('night', nxt); }); });
    on('#o-storm', function () { if (stormUnlocked()) UI.startRun('storm', 12); });
    on('#o-nights', function () { UI.showNights(); });
    on('#o-vil', function () { UI.showVillage(showResults); });
  }
  UI.showResults = showResults;

  // a perk bought or switched in the Village while a night is paused: Move counts right away, the rest from the next night
  UI.applyPerksLive = function () {
    var G = App.G; if (!G || !G.meta || G.un || G.phase === 'victory' || G.phase === 'defeat') return;
    var m = UI.meta(LCS.data), had = !!G.meta.netloftB, now = !!m.netloftB;
    if (had === now) return;
    G.meta.netloftB = now ? 1 : 0;
    // moves already used since the tide turned stay used, however often the perk is switched
    var base = G.night >= 1 && G.night <= 3 ? 0 : 1, k = G.moveMemo;
    var used = k && k.turn === G.tideTurns ? k.used + k.left - G.haul : Math.max(0, (had ? 2 : base) - G.haul);
    G.haul = Math.max(0, (now ? 2 : base) - used);
    G.moveMemo = { turn: G.tideTurns, used: used, left: G.haul };
  };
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
  // ---------- pause card, and Settings one tap behind it ----------
  var GEAR = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="#FFD98A" stroke-width="2.2"><circle cx="12" cy="12" r="3.4"/><circle cx="12" cy="12" r="7.4" stroke-dasharray="3.6 2.2" stroke-width="3.4"/></svg>';
  var menuAt = 0, outsideBound = false;
  function resume() { App.ui.paused = false; fadeOverlay(); }
  // Settings from the map: a sheet laid over it, so the map is still there underneath
  var sheetAt = 0, sheetSize = '';
  function openMapSettings() {
    var o = $('overlay');
    Array.prototype.forEach.call(o.querySelectorAll('.sheet'), function (q) { q.remove(); });
    var s = document.createElement('div'), from = null;
    s.className = 'sheet'; s.id = 'sheet'; o.appendChild(s);
    sheetAt = performance.now(); sheetSize = root.innerWidth + 'x' + root.innerHeight;
    s.addEventListener('pointerdown', function (e) { from = e.target; });
    s.addEventListener('click', function (e) {
      if (e.target !== s || from !== s || !s.querySelector('.modal.prefs') || performance.now() - sheetAt < 300) return;
      LCA.play('tap'); closeSheet(e);
    });
    showSettings();
  }
  function closeSheet(ev) {
    var s = $('sheet'); if (!s) return;
    hushSpot(ev, 350, onMap); UI.spend();
    s.id = ''; s.classList.add('leaving');
    setTimeout(function () { s.remove(); }, LEAVE);
    if (sheetSize !== root.innerWidth + 'x' + root.innerHeight) root.dispatchEvent(new Event('resize'));
  }
  UI.mapSettings = openMapSettings;
  // a tap that starts and ends beside the pause card resumes, once the card has been up long enough not to catch a double tap
  function bindOutside() {
    if (outsideBound) return; outsideBound = true;
    var o = $('overlay'), from = null;
    o.addEventListener('pointerdown', function (e) { from = e.target; });
    o.addEventListener('click', function (e) {
      if (e.target !== o || from !== o || !o.querySelector('.modal.mn') || performance.now() - menuAt < 300) return;
      LCA.play('tap'); resume();
    });
  }
  function showMenu() { pauseCard(false); }
  // back: returning from Settings, where the card must not fade in again and show the board for a moment
  function pauseCard(back) {
    var G = App.G; App.ui.paused = true;
    var disc = function (id, face, label) { return '<button class="mn-disc" id="' + id + '"><i>' + face + '</i>' + label + '</button>'; };
    overlay('<div class="modal mn' + (back ? ' still' : '') + '"><h2>Paused</h2><p class="sub">' + title(G).replace(' \u00B7 ', ', ') + '</p>' +
      '<div class="mn-main"><button class="btn" id="o-res">Resume</button><button class="btn alt" id="o-rst">Restart</button><button class="btn alt" id="o-nights">All nights</button></div>' +
      '<div class="mn-more">' + disc('o-vil', ic('decor-house'), 'Village') + disc('o-log', ic('ui-book'), 'Keeper\'s Log') + disc('o-set', GEAR, 'Settings') + '</div></div>');
    menuAt = performance.now(); bindOutside();
    $('o-res').focus({ preventScroll: true }); // the keyboard starts on the card
    on('#o-res', resume);
    on('#o-rst', function () {
      if (confirmTap($('o-rst'), 'Tap again to restart')) UI.startRun(App.mode, App.night); // calm again first: Back from the tower pick returns here
    });
    on('#o-nights', function () { UI.showNights(showMenu); });
    on('#o-vil', function () { UI.showVillage(showMenu); });
    on('#o-log', function () { UI.showLog(showMenu); });
    on('#o-set', function () { showSettings(); });
  }
  function cfgHome() { return (root.LC_CONFIG && root.LC_CONFIG.homeUrl) || ''; }
  function showSettings() {
    var d = LCS.data, list = [];
    var add = function (id, label, get, flip) { list.push({ id: id, label: label, get: get, flip: flip }); };
    add('o-snd', 'Sound', function () { return !LCA.muted; }, function () { LCA.setMuted(!LCA.muted); d.muted = LCA.muted; LCS.save(); });
    add('o-mus', 'Music', function () { return !d.musicOff; }, function () { d.musicOff = !d.musicOff; LCA.setMusic(!d.musicOff); LCS.save(); });
    if (root.LCFS && LCFS.supported() && !LCFS.chromeless()) add('o-fs', 'Full screen', function () { return LCFS.active(); }, function () { LCFS.toggle(); setTimeout(function () { var b = $('o-fs'); if (b) b.setAttribute('aria-checked', String(LCFS.active())); }, 350); });
    // only where the device can buzz: not on a computer, whatever its browser offers
    if (navigator.vibrate && !(root.matchMedia && root.matchMedia('(pointer: fine)').matches)) add('o-hap', 'Vibration', function () { return !!LCA.hapticsOn; }, function () { LCA.hapticsOn = !LCA.hapticsOn; d.haptics = LCA.hapticsOn; LCS.save(); LCA.haptic('build'); });
    if (Camp.won(LC.AUTO_AFTER) >= 1) add('o-keep', 'Auto-Burst', function () { return !!d.keeper; }, function () { d.keeper = !d.keeper; LCS.save(); if (App.G) App.G.ab.keeper = d.keeper; }); // counts at once
    if (!(root.LC_CONFIG && root.LC_CONFIG.target === 'crazygames')) add('o-an', 'Share play data', function () { return !d.analyticsOff; }, function () { d.analyticsOff = !d.analyticsOff; LCS.save(); });
    if (root.LCGL && root.LCGL.available()) {
      add('o-drw', 'Smooth drawing', function () { return LCR.backend() === 'gl'; }, function () { LCR.setBackend(LCR.backend() === 'gl' ? '2d' : 'gl', true); });
      add('o-fx', 'Glow and mist', function () { return LCR.fxOn(); }, function () { LCR.setFx(!LCR.fxOn()); });
      add('o-fps', 'Show frame rate', function () { return LCR.fpsOn(); }, function () { LCR.showFps(!LCR.fpsOn()); });
    }
    // two columns: the backup button takes the last free cell, or a whole row of its own when the switches come out even
    card('<div class="modal prefs"><div class="pf-top"><button class="pf-back" id="o-sback" aria-label="Back"><i>\u2039</i></button><h2>Settings</h2><span class="pf-ver">' + ((root.LC_CONFIG && root.LC_CONFIG.version) || '') + '</span></div><div class="pf-grid">' +
      list.map(function (s) { return '<button class="pf-row" id="' + s.id + '" role="switch" aria-checked="' + s.get() + '"><span>' + s.label + '</span><i></i></button>'; }).join('') +
      '<button class="btn alt' + (list.length % 2 || (root.LCFS && LCFS.iphoneBrowser() && cfgHome()) ? '' : ' wide') + (list.length % 3 ? ' left' + (3 - list.length % 3) : '') + '" id="o-save">Back up your progress</button>' +
      (root.LCFS && LCFS.iphoneBrowser() && cfgHome() ? '<button class="btn alt' + (list.length % 2 ? ' wide' : '') + '" id="o-home">Play without the browser bars</button>' : '') + (root.LCE && LCE.demo ? (LCE.owned() ? '<p class="pf-own">The full game is unlocked. Thank you for playing.</p>' : '<button class="btn alt wide" id="o-full">Get the full game</button>') : '') + '</div></div>');
    list.forEach(function (s) { on('#' + s.id, function () { s.flip(); $(s.id).setAttribute('aria-checked', String(s.get())); }); });
    on('#o-sback', function (ev) { if ($('sheet')) closeSheet(ev); else pauseCard(true); });
    on('#o-save', function () { UI.showSaveCode(showSettings); });
    on('#o-home', function () { UI.showHomeScreenTip(showSettings); });
    on('#o-full', function () { UI.showGate(0, showSettings); });
  }
  UI.showMenu = showMenu; UI.GEAR = GEAR;

  // ---------- run lifecycle ----------
  // mode: 'night' (with night 1-12), 'storm' (The Long Night, harder), 'endless' or 'uncharted'. 'normal' is the old name for The Long Night.
  UI.startRun = function (mode, night, opts) {
    opts = opts || {};
    var d = LCS.data, ui = App.ui, unc = mode === 'uncharted';
    if (unc && opts.seed != null) App.coast = opts.seed; // Uncharted Coast: the pause menu's Restart sails the same one
    if (mode === 'normal') { mode = 'night'; night = 12; }
    if (mode === 'storm') night = night >= 1 && night <= Camp.last() ? night : 12;
    // the free version stops after its last free night
    if (root.LCE && LCE.demo && ((mode === 'night' && LCE.gated(night)) || ((mode === 'storm' || mode === 'endless') && !LCE.owned()))) { UI.showGate(mode === 'night' ? night : 0); return; }
    if (!opts.quiet && !opts.loadout && !opts.resume && !opts.kept && mode !== 'endless') {
      var pool = null, lock = null, nd = LC.NIGHTS[night];
      if (unc) pool = UI.unchartedTowers();
      else if (picksTonight(night)) { pool = nd.towers.slice(); lock = night < 12 ? nd.newTower : null; }
      if (pool && pool.length > LOADOUT) { App.picking = mode; UI.showLoadout(pool, lock, nd && mode === 'night' ? nd.tides : null, function (pick) { var o2 = {}; for (var k in opts) o2[k] = opts[k]; o2.loadout = pick; UI.startRun(mode, night, o2); }, nd && mode === 'night' ? night : 0, opts.sailed); return; }
    }
    clearTimeout(endTimer);
    trackQuit(App.G, 'left');
    if (!opts.quiet && !opts.kept) Keep.drop(); // the night before is left or restarted
    if (unc && !opts.resume) UI.unchartedBank(); // a coast held for 15 waves keeps its win and pearls when another is sailed
    // the campaign has moved on past a win whose map scene was never shown: it won't be
    if (mode === 'night' && !opts.quiet && d.pendingScene && night > d.pendingScene) { delete d.pendingScene; LCS.save(); }
    var endless = mode === 'endless';
    night = endless || unc ? 0 : Math.max(1, Math.min(Camp.last(), night || 1));
    App.mode = mode; App.night = night || App.night;
    var seed = (Date.now() / 1000) | 0;
    var tutorial = !unc && night === 1 && !Camp.won(1) && !opts.quiet; // the first tip and its light stay until Night 1 is won: a lost or restarted try still needs them
    var storm = mode === 'storm';
    var towers = opts.loadout || null;
    var resume = unc && opts.resume;
    if (resume) App.coast = resume.seed;
    var G = resume ? LC.UN.unpack(resume, { keeper: !!d.keeper && Camp.won(LC.AUTO_AFTER) >= 1 }) : unc ? LC.UN.newRun({ seed: App.coast, towers: towers || UI.unchartedTowers(), keeper: !!d.keeper && Camp.won(LC.AUTO_AFTER) >= 1 }) : LC.newGame({ seed: seed, noBargains: endless && Camp.won(6) < 1, meta: UI.meta(d), tutorial: tutorial, storm: storm, night: night, towers: towers || undefined, endless: endless, keeper: !!d.keeper && Camp.won(LC.AUTO_AFTER) >= 1 });
    var kept = opts.kept;
    if (endless) G.bestBefore = d.endlessBest || 0; // what this run has to beat (a kept run brings its own)
    if (kept) { Keep.apply(G, kept); tutorial = G.tutorial; }
    if (root.LCMid) root.LCMid.apply(G, mode);
    else if (G.midTide) { // a night kept with it on, opened without: a turn still waiting for its wave happens now
      delete G.midTide; delete G.midAt;
      if (G.phase === 'prep') G.tide = LC.tideFor(G, G.wave + 1);
    }
    if (!opts.quiet && !unc) Keep.start(G, mode, night, !!(opts.loadout || kept));
    cine = null; firstTide = false; document.body.classList.remove('dawn', 'dusk', 'cine'); ui.slowUntil = 0; ui.slow = null; ui.ask = null; afterSweep = null;
    G.lit = d.upgrades;
    App.G = G;
    ui.hauling = null; ui.placing = null; ui.selected = null; ui.hover = null; ui.hint = null; ui.paused = false; ui.lensOpen = false; down = null;
    LCR.clearFx();
    LCR.beamRGB = Camp.won(10) ? '190,224,255' : null; // Night 10 reward: moonlight lamp
    UI.closeOverlay(); if (UI.dropMap) UI.dropMap(UI.mapKit.coastOf(night || Camp.next())); UI.messagesReset(); UI.hideBubble(); $('tops').querySelectorAll('.pill').forEach(function (n) { n.remove(); });
    cache = {}; tut.on = tutorial; tut.key = null;
    UI.closeRing(); ui.burstArmed = false;
    $('pvg').textContent = hasGoal(G) ? '\u2605 ' + LC.challengeText(G.night) + '.' : ''; // the third-star goal
    hideRules();
    UI.unchartedClear();
    if (opts.quiet) return;
    if (unc) { UI.unchartedStart(G, resume); return; }
    if (kept) { welcomeBack(G, d); return; }
    if (endless) UI.toast('The waves never stop. How long can you last?\n' + Story.MODES.endless, 'tide two', 4800);
    track('night_start', { mode: mode, night: night, tutorial: !!tutorial });
    if (storm) {
      var sr = LC.stormRule(night), sd = sr && ruleDef(sr);
      showRules('Storm Tide rules for Night ' + night, [['Rough sea', 'The fog is faster and gets tougher as the night goes on.'], ['Fewer lives', 'You start with ' + G.lives + ' lives instead of ' + (G.lives + 5) + '.']].concat(sd ? [[sd.name, sd.desc + '.']] : []), Story.MODES.storm, 'Storm Tide pays half pearls.');
    }
    else startHints(G, opts.sailed, opts.told);
    if (tutorial) tutorialFor(1);
  };
  // the night as it was before the page reloaded: one line, and nothing moves until the player says so
  function welcomeBack(G, d) {
    G.ab.keeper = !!d.keeper && Camp.won(LC.AUTO_AFTER) >= 1;
    UI.applyPerksLive();
    if (G.phase !== 'prep') { UI.onEvent({ k: G.phase }); return; } // the last wave was over: its card
    UI.toast('Welcome back. Wave ' + (G.wave + 1) + ' is waiting whenever you\'re ready.', 'tide hold', 3200);
    offerAt = performance.now() + 2400; // the line first, then any cards that washed up
    if (!G.tutorial || G.night !== 1) return;
    if (!G.st.casts && !d.seen.cast) { delete d.seen.beam1; delete d.seen[3]; } // the Burst tips belong to waves still to come
    if (!G.st.upgrades) delete d.seen[2];
    if (!G.wave && G.towers.length) UI.showBubble(READY, 'play'); else tutorialFor(G.wave + 1);
  }
  // after a fresh page load: the very first launch goes straight into Night 1, everyone else lands on the night select
  UI.boot = function () {
    var first = !Camp.started(), pe = root.LCAn ? root.LCAn.platform() : '';
    var logged = false;
    function appOpen(persisted) {
      if (logged) return; logged = true;
      track('app_open', { first: first, platform: pe, standalone: root.LCAn ? root.LCAn.standalone() : false, persisted: !!persisted, night: Camp.next(), runs: LCS.data.runs || 0 });
    }
    LCS.requestPersist().then(appOpen); setTimeout(appOpen, 700);
    if (root.LCMid && root.LCMid.night) { UI.startRun('night', root.LCMid.night, { quiet: true }); UI.startRun('night', root.LCMid.night); return; } // a test page's &night= (a board first: the tower pick needs one behind it)
    var kept = Keep.read(); // a night was under way: straight back into it
    if (kept && !(root.LCE && LCE.demo && (kept.mode === 'night' ? LCE.gated(kept.night) : !LCE.owned()))) {
      try { UI.startRun(kept.mode, kept.night, { kept: kept }); return; } catch (e) { root.console.warn(e); Keep.drop(); }
    }
    if (!Camp.started()) { if (/[?&]coast=/.test(root.location.search || '') && !(root.LC_CONFIG && root.LC_CONFIG.target === 'crazygames')) { UI.startRun('night', 1, { quiet: true }); if (UI.unchartedBoot()) return; } UI.startRun('night', 1); return; }
    var n = Camp.next();
    if (root.LCE && LCE.gated(n)) n = LCE.freeNights; // the free version's board behind the map is its last free night
    UI.startRun('night', n, { quiet: true });
    UI.showNights();
    UI.unchartedBoot();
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
    var cast = LC.castSpot(App.G, p.tx, p.ty);
    if (cast && tut.key === 'beam') UI.hideBubble();
    return cast;
  }
  // a tap that can't build and isn't a Burst: say so, and light up every spot that works
  var lastNope = -1e9;
  function nopeTap(p) {
    var G = App.G;
    if (!G || p.c < 0 || p.r < 0 || p.c >= LC.COLS || p.r >= LC.ROWS || (G.phase !== 'prep' && G.phase !== 'wave')) return;
    LCR.addFx('nope', p.c + 0.5, p.r + 0.5, 1, 0.5);
    App.ui.padFlash = performance.now() / 1000 + 2.2;
    App.ui.padAt = { x: p.tx, y: p.ty }; // the lights answer where the finger was
    var now = performance.now(); if (now - lastNope < 3000) return; lastNope = now;
    var why = LC.canPlace(G, 'harpoon', p.c, p.r).reason, head, lights;
    if (why === 'route') { // at high tide the fog comes another way, and the sand road is only its road when the water is out
      var road = LC.ROUTE[G.tide].cells[p.r * LC.COLS + p.c] ? 'road' : (G.tide === 'high' ? 'low' : 'high') + '-tide road';
      head = 'That\'s the fog\'s ' + road + '.'; lights = ' Tap one of the glowing lights to build.';
    }
    else {
      head = why === 'decor' ? 'That spot is taken by a lamp post.' : why === 'flooded' ? 'The sea covers that spot right now.' : why === 'terrain' ? 'Towers can\'t stand there.' : 'You can\'t build there.';
      lights = ' Tap one of the glowing lights.';
    }
    // what follows the reason is true only while the shells are there (or not): it follows them, and goes with the night
    var say = function () {
      if (App.G !== G || (G.phase !== 'prep' && G.phase !== 'wave')) return null;
      return head + (canPay(G) ? lights : ' A tower costs ' + cheapestTower(G) + ' shells.');
    };
    UI.toast(say(), 'warn', 1600, say); // a short pill: it shows even while a tip is up
  }
  // The mouse's shape over the board says what a click would do there.
  var mouse = null, shape = '';
  function fogNear(p) { return App.G.enemies.some(function (e) { return Math.hypot(e.x - p.tx, e.y - p.ty) < 0.8; }); }
  function boardShape() {
    var G = App.G, ui = App.ui;
    if (!mouse || !G || ui.overlayOpen || ui.paused || (G.phase !== 'prep' && G.phase !== 'wave')) return 'default';
    var p = ptr(mouse), on = p.c >= 0 && p.r >= 0 && p.c < LC.COLS && p.r < LC.ROWS, tw = on ? G.grid[p.r][p.c] : null;
    if (ui.hauling) return on && LC.canMove(G, ui.hauling, p.c, p.r) ? 'pointer' : 'not-allowed';
    if (tw && G.towers.indexOf(tw) >= 0) return 'pointer';
    if (ui.ring || ui.selected || ui.lensOpen) return 'default'; // a click only closes it
    if (ui.burstArmed) return 'crosshair';
    if (on && ringBuildable(G, p.c, p.r)) return 'pointer';
    return G.phase === 'wave' && G.ab.charges >= 1 && !G.spot && fogNear(p) ? 'pointer' : 'default';
  }
  function showShape() { var s = boardShape(); if (s !== shape) cv.style.cursor = shape = s; }
  // Esc presses whatever Back or Close is on top. Nothing that hands out a reward or ends a run is in this list.
  var CLOSERS = ['un-close', 'un-cancel', 'gt-cancel', 'vg-close', 'sc-back', 'o-sback', 'hm-back', 'gt-back', 'un-back', 'ul-back', 'lg-back', 'lo-back', 'br-x', 'o-back', 'ns-back'];
  function onTop(el) {
    var r = el && el.getBoundingClientRect();
    if (!r || !r.width) return false;
    var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  }
  function escape() {
    for (var i = 0; i < CLOSERS.length; i++) if (onTop($(CLOSERS[i]))) { $(CLOSERS[i]).click(); return; }
    var G = App.G, ui = App.ui;
    if (ui.overlayOpen) { if ($('overlay').querySelector('.modal.mn')) { LCA.play('tap'); resume(); } return; }
    if (!G || (G.phase !== 'prep' && G.phase !== 'wave')) return;
    if (ui.ring) UI.closeRing();
    else if (ui.hauling) { ui.hauling = null; ui.placing = null; ui.hover = null; }
    else if (ui.selected) ui.selected = null;
    else if (ui.lensOpen) { openLens(false); return; }
    else if (ui.burstArmed) ui.burstArmed = false;
    else if (!$('rules').hidden) hideRules();
    else { LCA.play('tap'); showMenu(); return; }
    LCA.play('tap');
  }
  // Space or Enter: go on. Only when no button or text box has the focus, which would get the key itself.
  function goOn() {
    var G = App.G, ui = App.ui;
    if ($('paused').classList.contains('show')) { LCA.play('tap'); resume(); }
    else if (cine && cine.kind === 'pass') { if (performance.now() - cine.at > 400) endPass(); }
    else if (UI.mapScene && UI.mapScene.active) UI.mapScene.skip();
    else if (document.querySelector('.vg.building')) UI.village.skip();
    else if (!ui.overlayOpen && G && (G.phase === 'prep' || G.phase === 'wave')) UI.callWave();
  }
  function onKey(ev) {
    var esc = ev.key === 'Escape' || ev.key === 'Esc', on = ev.key === ' ' || ev.key === 'Enter';
    if ((!esc && !on) || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || veilBusy || $('boot') || $('rotate').classList.contains('show')) return;
    LCA.unlock();
    if (esc) { if (!document.querySelector('.mx-hand')) escape(); return; }
    if (document.activeElement && document.activeElement !== document.body) return;
    ev.preventDefault();
    goOn();
  }
  function bindInput() {
    cv = $('cv');
    cv.addEventListener('pointermove', function (ev) { mouse = ev.pointerType === 'mouse' ? { clientX: ev.clientX, clientY: ev.clientY } : null; showShape(); });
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
    var ringTapAt = -1e9;
    function up(ev, cancel) {
      if (!down || down.id !== ev.pointerId) return;
      var G = App.G, ui = App.ui, p = ptr(ev), d = down; down = null; ui.aim = null;
      if (cancel) return;
      if (ui.placing) { UI.tryPlace(p.c, p.r); if (!ui.placing) UI.spend(); return; }
      // a tap on a doused tower mid-wave is a Flash over it (that is how it relights), not a tower panel
      if (d.tower && G.towers.indexOf(d.tower) >= 0 && d.tower.doused > G.t && G.phase === 'wave' && G.ab.charges >= 1) { ui.selected = null; flashAt({ tx: d.tower.x, ty: d.tower.y }); return; }
      if (d.tower && G.towers.indexOf(d.tower) >= 0) {
        UI.closeRing(); ui.burstArmed = false;
        ui.selected = d.tower; ui.placing = null; ui.lensOpen = false; LCA.play('tap');
        // a tip that is up steps aside while the panel is open (style.css) and is back when it closes
      } else {
        // a tap that only closes a panel or the build ring never fires; a tap on an empty buildable tile opens the ring,
        // unless the Burst is armed
        var closing = !!ui.selected || ui.lensOpen || !!ui.ring; ui.selected = null;
        if (ui.ring && p.c === ui.ring.c && p.r === ui.ring.r && performance.now() - ringTapAt < 350) return; // the second half of a double tap on a build spot
        if (closing) UI.spend();
        if (ui.ring) { UI.closeRing(); LCA.play('tap'); return; }
        if (ui.burstArmed) { ui.burstArmed = false; flashAt(p); return; }
        if (!d.tower && !closing) {
          if (ringBuildable(G, p.c, p.r)) { ringTapAt = performance.now(); UI.openRing(p.c, p.r); } // a tap on a build spot always opens the ring; Burst only fires from the sea or when armed
          else if (G.enemies.length && flashAt(p)) { /* the tap was a Burst */ }
          else if (G.enemies.length && G.ab.charges < 1 && fogNear(p)) nag(G, 'recharge', 'Your Burst is still recharging', 'warn', 1200, $('beamwrap'));
          else if (!G.enemies.length || G.ab.charges < 1) nopeTap(p); // nothing to Burst with: the tap was for building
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
  function picksTonight(n) { var nd = LC.NIGHTS[n]; return !!nd && n >= 7 && nd.towers.length > LOADOUT; }
  UI.picksTonight = picksTonight;
  // Loadout: from Night 7 pick six towers before the night, with the tide forecast in view. The night's new tower is locked in.
  var FOG_COUNTER = { puff: ['net', 'mortar'], crawler: ['mortar'], snuffer: ['bell', 'lamppost'], drifter: ['net', 'bell'], shellback: ['mortar', 'crabpot', 'kelp'], fogwhale: ['net', 'foghorn'], oldfog: ['net', 'foghorn'] };
  // fromMap: the pick followed the map's own scene, so Back goes to the map; otherwise it goes to whatever was on show
  UI.showLoadout = function (pool, lock, tides, go, nightN, fromMap) {
    var back = fromMap ? function () { UI.showNights(); } : keepOverlay() || UI.closeOverlay;
    var d = LCS.data, saved = (d.loadout || []).filter(function (t) { return pool.indexOf(t) >= 0 && t !== lock; });
    var pick = lock ? [lock] : [];
    saved.forEach(function (t) { if (pick.length < LOADOUT) pick.push(t); });
    pool.forEach(function (t) { if (pick.length < LOADOUT && pick.indexOf(t) < 0) pick.push(t); });
    var wonIt = !!(nightN && Camp.won(nightN)); // a night already won has nothing new on it
    var html = '<div class="modal br lo"><button class="pf-back lo-back" id="lo-back" aria-label="Back"><i>\u2039</i></button><h2>Pick six towers</h2><p class="sub">' + (lock ? (wonIt ? 'The ' + LC.TOWER_DEFS[lock].name + ' always comes along on this night. ' : LC.TOWER_DEFS[lock].name + ' is new, so it\'s coming along. ') : '') + 'You can pick again ' + (App.picking === 'uncharted' ? 'before every run.' : 'before every night.') + '</p>';
    var fresh = {}, ndn = nightN && LC.NIGHTS[nightN], wv = function (o) { return o && (o.waves || (o.n >= 8 ? LC.WAVES : null)); };
    if (ndn && wv(ndn)) {
      var seenBefore = {}, tonight = [];
      for (var q = 1; q < nightN; q++) { var o = LC.NIGHTS[q]; if (wv(o)) wv(o).forEach(function (gs) { (gs || []).forEach(function (g) { seenBefore[g[0]] = 1; }); }); }
      var lastW = wv(ndn).length - 1; // the Long Night ends with the Old Fog in the Fog Whale's place
      wv(ndn).forEach(function (gs, w) { (gs || []).forEach(function (g) { var f = nightN === 12 && w === lastW && g[0] === 'fogwhale' ? 'oldfog' : g[0]; if (tonight.indexOf(f) < 0) tonight.push(f); }); });
      html += '<div class="lofog">';
      tonight.forEach(function (t) { var isNew = !seenBefore[t]; if (isNew) (FOG_COUNTER[t] || []).forEach(function (x) { fresh[x] = t; }); html += '<span class="pvi' + (isNew && !wonIt ? ' nw' : '') + '" title="' + LC.ENEMY_DEFS[t].name + '">' + ic('enemy-' + t) + '<em>' + LC.ENEMY_DEFS[t].name + '</em></span>'; });
      var td = ndn.tides || 'LLLHHHLLLHHHLLL', turns = 0; for (var i2 = 1; i2 < td.length; i2++) if (td.charAt(i2) !== td.charAt(i2 - 1)) turns++;
      html += '<small>' + (turns ? 'The tide turns ' + (turns === 1 ? 'once' : turns === 2 ? 'twice' : turns + ' times') + ' tonight.' : 'The tide doesn\'t turn tonight.') + '</small></div>';
    }
html += '<div class="brs" id="lo">';
    pool.forEach(function (t) { var D = LC.TOWER_DEFS[t]; html += '<button class="brb" data-t="' + t + '">' + ic('tower-' + t, 'ti') + '<b>' + D.name + '</b><span>' + (D.bd || D.desc || '') + '</span>' + (fresh[t] ? '<small class="cnt">Good against ' + LC.ENEMY_DEFS[fresh[t]].name + '</small>' : '') + '</button>'; });
    html += '</div><button class="btn" id="lo-go">Start</button></div>';
    overlay(html);
    var note = $('overlay').querySelector('.lo .sub'), usual = note.textContent;
    function tell(text) { note.textContent = text || usual; note.classList.toggle('nope', !!text); }
    function paint() {
      Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-t]'), function (b) {
        var t = b.getAttribute('data-t'), on_ = pick.indexOf(t) >= 0;
        b.classList.toggle('on', on_); b.setAttribute('aria-pressed', on_ ? 'true' : 'false');
      });
      var go_ = $('lo-go'); go_.disabled = pick.length !== LOADOUT; go_.textContent = pick.length === LOADOUT ? (App.picking === 'uncharted' ? 'Set sail' : 'Start the night') : 'Pick ' + (LOADOUT - pick.length) + ' more';
    }
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-t]'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var t = b.getAttribute('data-t'), i = pick.indexOf(t);
        if (t === lock) { tell('The ' + LC.TOWER_DEFS[t].name + (wonIt ? ' always comes along on this night.' : ' is new tonight, so it stays in.')); return; }
        if (i < 0 && pick.length >= LOADOUT) { LCA.play('tap'); tell('Six is the most you can take. Take one out first.'); return; }
        if (i >= 0) pick.splice(i, 1); else pick.push(t);
        tell(); paint();
      });
    });
    on('#lo-back', function (ev) { back(); hushSpot(ev, 700, besidePause); });
    on('#lo-go', function (ev) { if (pick.length !== LOADOUT) return; UI.go(ev, function () { d.loadout = pick.slice(); LCS.save(); UI.closeOverlay(); go(pick.slice()); }); });
    paint();
  };
  UI.showBranch = function (t) {
    var G = App.G, def = LC.TOWER_DEFS[t.type], cost = LC.upgradeCost(G, t), opts = [def.levels[2], def.alt];
    var html = '<div class="modal br"><h2>Choose your final upgrade</h2><p class="sub">Your ' + def.name + ' can go one of two ways. ' + (cost ? 'Either one costs ' + cost + ' shells.' : 'Either one is free.') + '</p><div class="brs">';
    opts.forEach(function (o, i) {
      var what = choiceText(G, t, i);
      html += '<button class="brb pick" data-i="' + i + '"' + (G.shells < cost ? ' disabled' : '') + '>' + '<span class="tw">' + ic('tower-' + t.type, 'ti') + ic('cap-' + t.type + '-' + i, 'cap') + '</span><b>' + o.name + '</b><span>' + o.bd + '</span><small>' + what + '</small></button>';
    });
    html += '</div><button class="btn dim" id="br-x">Not now</button></div>';
    overlay(html);
    var upAt = performance.now();
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-i]'), function (b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); if (performance.now() - upAt < 400) return; // the second half of a double tap on Upgrade
        if (LC.upgrade(G, t, +b.getAttribute('data-i'))) { cache.tkey = null; } UI.closeOverlay(); LCA.play('upgrade'); });
    });
    on('#br-x', function () { UI.closeOverlay(); });
  };
  // what a card costs tonight that its own words leave out: a star that can still be won
  function starCost(G, id) {
    if (!G.night || G.endless) return '';
    if (id === 'wrecker') { // three lives
      if (G.storm) return G.lives >= 15 && G.lives - 3 < 15 ? 'That also ends your second star tonight.' : '';
      if (LC.goalAlive(G)) return 'That also ends your third star tonight.';
      var lost = G.st.lives0 - G.lives;
      return lost <= 5 && lost + 3 > 5 ? 'That also ends your second star tonight.' : '';
    }
    var c = !G.storm && G.nightDef.challenge; // a free tower still counts towards "N towers or fewer"
    return id === 'driftwood' && c && c.kind === 'maxTowers' && LC.goalAlive(G) && G.st.built >= c.n ? 'Any tower you build now ends your third star tonight.' : '';
  }
  // Flotsam: three cards washed up at each tide turn, keep one
  UI.showOffer = function () {
    var G = App.G, o = G.offer; if (!o) return;
    if (o.un) { UI.unchartedFinds(); return; } // Uncharted Coast has its own cards
    var html = '<div class="modal br"><h2>Something washed ashore</h2><p class="sub">' + (G.midTide ? 'These washed up before the tide turns.' : G.tide === 'high' ? 'The rising tide carried these in.' : 'The going tide left these on the sand.') + ' Choose one to keep.</p><div class="brs">';
    o.cards.forEach(function (c, i) {
      var d = LC.FLOTSAM[c.id], more = starCost(G, c.id), said = cardDesc(G, c.id), desc = said + (more ? (/\.$/.test(said) ? ' ' : '. ') + more : '');
      html += '<button class="brb pick ' + d.kind + '" data-i="' + i + '">' + ic('flot-' + c.id, 'ti') + '<b>' + d.name + '</b><span>' + desc + '</span><small>' + (d.kind === 'gift' ? 'Gift' : d.kind === 'boost' ? 'All night' : 'Bargain') + '</small></button>';
    });
    html += '</div></div>';
    overlay(html);
    var upAt = performance.now();
    Array.prototype.forEach.call($('overlay').querySelectorAll('button[data-i]'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (performance.now() - upAt < 400) return; // a tap meant for the coast must not pick a card
        var c = o.cards[+b.getAttribute('data-i')];
        if (LC.pickFlotsam(G, +b.getAttribute('data-i'))) { track('flotsam', { id: c.id, night: G.night || 0 }); UI.toast(c.id === 'driftwood' ? 'Your next tower is free, whichever one you build.' : LC.FLOTSAM[c.id].name + ': ' + cardDesc(G, c.id), 'tide', 2600); }
        UI.closeOverlay();
      });
    });
  };
  // cards wait while a tower is picked, moved or placed, the ring is open, a finger is down or a tip is up
  UI.handsBusy = function () { var U = App.ui; return !!(U.selected || U.placing || U.hauling || U.ring || U.lensOpen || U.burstArmed || down || bubbleOn()); };
  UI.tick = function () {
    if (mouse) showShape(); // the fog, the tide and the Burst change under a still mouse
    if (afterSweep && !LCR.sweeping() && !App.ui.overlayOpen) { var f = afterSweep; afterSweep = null; f(); }
    if (cine && cine.kind === 'pass' && (!LCR.oldFog() || LCR.oldFog().t >= 4)) endPass();
    // The Flotsam cards never interrupt: they wait for the sweep, for a tip to be read, and for your hands to be free
    // (no tower picked, being moved or placed, no build ring, no finger on the board). Asking for the next wave brings them up.
    var Go = App.G, t = performance.now(), U = App.ui;
    var busy = UI.handsBusy();
    if (Go && Go.offer && !Go.offer.un && Go.phase === 'prep' && !U.overlayOpen && !afterSweep && !LCR.sweeping() && t >= offerAt && !busy) UI.showOffer();

    // Night 1: show the signature verb in wave 1, as soon as the sturdy Wisp is on the board
    var G0 = App.G;
    if (G0 && G0.tutorial && G0.night === 1 && G0.wave === 1 && G0.phase === 'wave' && G0.waveT > 2 && !LCS.data.seen.beam1 && !App.ui.overlayOpen && !(fogPill && fogPill.up < 2200)) {
      LCS.data.seen.beam1 = true; LCS.save();
      if (burstNews(G0)) UI.showBubble('Tap the fog to hit it with a burst of light.', 'beam');
    }
    // and in wave 3, for someone who still hasn't tried it: that there are two
    if (G0 && G0.tutorial && G0.night === 1 && G0.wave === 3 && G0.waveT > 2 && !LCS.data.seen[3] && !bubbleOn() && !App.ui.overlayOpen && !(fogPill && fogPill.up < 2200) && burstNews(G0) && G0.ab.charges === 2 && G0.ab.max === 2) {
      LCS.data.seen[3] = true; LCS.save();
      UI.showBubble(TUT[3][0], 'beam');
    }
    if (!App.ui.hauling) { // the move's line goes with the move, made or given up
      msgQ = msgQ.filter(function (m) { return !/\bmv\b/.test(m.cls || ''); });
      if (pillEl && /\bmv\b/.test(pillEl.className)) clearPill();
    }
    if (msgQ.length) pump();
  };

  UI.init = function () {
    UI.fillIcons();
    // the tide never makes anyone wait. One that comes mid-wave holds nothing up, and taps are busy fighting, so they leave it be
    document.addEventListener('pointerdown', function () { if (LCR.sweeping() && !(App.G && App.G.midTide && App.G.phase === 'wave')) LCR.hurryTide(); }, true);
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
    root.addEventListener('resize', function () { if (!App.nudge()) UI.closeRing(); }); // the ring is laid out in pixels, and its tile has just moved
    $('beamwrap').addEventListener('click', function () {
      var G = App.G, ui = App.ui; LCA.unlock();
      if (G.phase !== 'wave' && G.phase !== 'prep') return;
      if (G.ab.charges < 1) { nag(G, 'recharge', 'Your Burst is still recharging', 'warn', 1200, $('beamwrap')); return; }
      if (!ui.burstArmed && G.phase !== 'wave' && !G.enemies.length) { LCA.play('tap'); sayNow('There\'s no fog to hit yet, so save your Burst for the wave.', null, 1800); return; }
      UI.closeRing(); ui.selected = null; ui.burstArmed = !ui.burstArmed; LCA.play('tap');
      if (ui.burstArmed) nag(G, 'aim', 'Now tap the fog you want to hit.', null, 1400, $('beamwrap'));
    });
    $('b-next').addEventListener('click', function () { LCA.unlock(); UI.callWave(); UI.spend(); });
    $('paused').addEventListener('click', function () { LCA.unlock(); LCA.play('tap'); resume(); UI.spend(); }); // one tap back after a tab switch
    $('b-up').addEventListener('click', function () {
      var G = App.G, t = App.ui.selected;
      if (t && t.level === 1 && LC.TOWER_DEFS[t.type].alt) { UI.showBranch(t); return; } // the last upgrade is a choice of two
      if (t && LC.upgrade(G, t)) { cache.tkey = null; UI.spend(); }
    });
    // a greyed Upgrade button lets the tap through to the panel (style.css), which says why
    $('tp').addEventListener('click', function (ev) {
      var G = App.G, t = App.ui.selected, b = $('b-up'), q = b.getBoundingClientRect();
      if (!t || !b.disabled || ev.clientX < q.left || ev.clientX > q.right || ev.clientY < q.top || ev.clientY > q.bottom) return;
      var cost = LC.upgradeCost(G, t);
      var say = function () { return App.G === G && G.towers.indexOf(t) >= 0 && LC.upgradeCost(G, t) === cost ? needMore(cost - G.shells, ' to upgrade it.') : null; };
      sayNow(cost === null ? 'This tower is already fully upgraded.' : say(), 'warn', 1400, cost === null ? null : say);
      LCA.play('tap');
    });
    $('b-haul').addEventListener('click', function () {
      var t = App.ui.selected; if (!t || !LC.haulReady(App.G)) return;
      App.ui.hauling = t; App.ui.placing = t.type; App.ui.selected = null; App.ui.hover = null; UI.spend();
      LCS.data.seen.haultip = true; LCS.save(); if (tut.key === 'movetip') UI.hideBubble(); // they've found Move: that tip has nothing left to say
      UI.toast('Tap a free spot to move this tower free, or tap the tower again to leave it there.', 'tide mv', 4500);
    });
    $('b-sell').addEventListener('click', function () {
      var G = App.G, t = App.ui.selected;
      if (t) { LC.sell(G, t); App.ui.selected = null; UI.spend(); }
    });
    document.addEventListener('keydown', onKey);
    // a button pressed with the mouse or a finger lets go of the focus, so a later Space doesn't press it again
    document.addEventListener('click', function (ev) { var el = ev.detail > 0 && ev.target.closest ? ev.target.closest('button') : null; if (el) el.blur(); });
    bindPreview();
    $('pvstar').addEventListener('click', tapStar);
    $('rules').addEventListener('click', function () { LCA.unlock(); LCA.play('tap'); hideRules(); UI.spend(); });
    $('b-bell').addEventListener('click', function () {
      var G = App.G; LCA.unlock();
      if (!G.ab.bellOK || LC.bellReady(G) || (G.phase !== 'wave' && G.phase !== 'prep')) { LC.castBell(G); return; }
      var say = function () { var left = Math.ceil(G.ab.bell); return App.G === G && left > 0 ? 'Your Storm Bell is ready again in ' + left + (left === 1 ? ' second.' : ' seconds.') : null; };
      sayNow(say(), 'warn', 1400, say);
    });
    $('b-lens').addEventListener('click', function () { if (LC.buyLens(App.G)) { cache.lkey = null; UI.spend(); } });
    $('b-lx').addEventListener('click', function () { openLens(false); UI.spend(); });
    $('b-x').addEventListener('click', function () { App.ui.selected = null; LCA.play('tap'); UI.spend(); });
    $('b-pause').addEventListener('click', function () { LCA.unlock(); LCA.play('tap'); showMenu(); });
    $('b-fast').addEventListener('click', function () { LCA.unlock(); App.ui.speed = App.ui.speed === 1 ? 2 : 1; LCA.play('tap'); });
    $('bubble').addEventListener('click', function () {
      if (tut.key === 'play') return;
      UI.hideBubble(); UI.spend();
    });
    $('bubble').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    $('overlay').addEventListener('pointerdown', function (e) { LCA.unlock(); });
  };

})(window);
