/* Lantern Coast - Uncharted Coast screens: the way in, the finds (cards), the chips, and the end of a run. */
(function (root) {
  'use strict';
  var performance = root.LCHold.clock, setTimeout = root.LCHold.after, clearTimeout = root.LCHold.clear; // stands still while the game can't be seen (hold.js)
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
  // the run being dropped for another coast: if its fifteen waves were held, pay it as finished
  UI.unchartedBank = function () {
    var u = save(), G = App.G && App.G.un && !App.G.paid ? App.G : null;
    if (!G && u.run) try { G = UN.unpack(u.run, {}); } catch (e) { return; } // an older save that no longer fits
    if (G && G.wavesCleared >= UN.WAVES) pay(G);
  };
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function plural(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }
  var ARM = 550; // ms before a card or a gold button on a popped-up screen takes a tap, so a tap meant for the fog doesn't pick it
  function armed(sel, fn) {
    var at = performance.now();
    UI.on(sel, function (ev) { if (ev && ev.isTrusted && performance.now() - at < ARM) return; LCA.unlock(); fn(ev); });
  }

  // ---------- towers, links, sharing ----------
  UI.unchartedTowers = function () { return UN.towersFor(LC.TOWER_ORDER.filter(function (t) { return UI.camp.tower(t); })); };
  function link(code) {
    if (root.LC_CONFIG && root.LC_CONFIG.target === 'crazygames') return ''; // no address to send people to
    var base = root.LC_CONFIG && root.LC_CONFIG.siteUrl;
    if (!base && /^https?:$/.test(root.location.protocol)) base = root.location.origin + root.location.pathname;
    return base ? base + '?coast=' + code : '';
  }
  function share(G, btn, ta) {
    var text = UN.shareText(G, link(G.un.code));
    function said(m) { btn.textContent = m; }
    function byHand() { ta.parentNode.classList.add('text'); ta.style.display = 'block'; ta.value = text; ta.focus(); ta.select(); ta.scrollTop = 0; said('Copy the text above'); }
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

  // a second tap on the button that just closed a card isn't meant for the board under it
  function hush(ev) { if (ev && ev.isTrusted) UI.hushBoard(350); }

  // ---------- the sea chart: a coast drawn in ink and wash on parchment ----------
  var chartN = 0; // each drawing needs its own ids
  function rnd(seed) { var n = seed >>> 0 || 1; return function () { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; }; }
  function f1(v) { return Math.round(v * 10) / 10; }
  // the outline of the cells `is` picks out, as soft hand-drawn loops: a slightly wobbled field traced at its half-way line
  function contour(rows, is, seed) {
    var S = 4, W = 16 * S + 5, H = 8 * S + 5, r = rnd(seed), noise = [], v = [], x, y, i;
    for (i = 0; i < 24 * 14; i++) noise.push(r() - 0.5);
    function lerp(a, b, t) { return a + (b - a) * t; }
    function cell(c, q) { return is(rows[Math.max(0, Math.min(7, q))].charAt(Math.max(0, Math.min(15, c)))) ? 1 : 0; }
    function wob(u, w) { var a = u * 1.3 + 2, b = w * 1.3 + 2, c = a | 0, d = b | 0, s = a - c, t = b - d; return lerp(lerp(noise[d * 24 + c], noise[d * 24 + c + 1], s), lerp(noise[(d + 1) * 24 + c], noise[(d + 1) * 24 + c + 1], s), t); }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var u = (x - 2) / S, w = (y - 2) / S, cu = u - 0.5, cw = w - 0.5, c = Math.floor(cu), q = Math.floor(cw), s = cu - c, t = cw - q;
      var val = lerp(lerp(cell(c, q), cell(c + 1, q), s), lerp(cell(c, q + 1), cell(c + 1, q + 1), s), t) + wob(u, w) * 0.34;
      v.push(x && y && x < W - 1 && y < H - 1 ? val - 0.5 || 0.001 : -0.5);
    }
    var seg = {}; // from an edge of the grid to the next, the picked side on the left
    function at(x, y) { return v[y * W + x]; }
    function pt(x0, y0, x1, y1) { var a = at(x0, y0), t = a / (a - at(x1, y1)); return [(x0 + (x1 - x0) * t - 2) / S * 20, (y0 + (y1 - y0) * t - 2) / S * 20]; }
    for (y = 0; y < H - 1; y++) for (x = 0; x < W - 1; x++) {
      var k = (at(x, y) > 0 ? 8 : 0) | (at(x + 1, y) > 0 ? 4 : 0) | (at(x + 1, y + 1) > 0 ? 2 : 0) | (at(x, y + 1) > 0 ? 1 : 0);
      if (!k || k === 15) continue;
      var T = ['h', x, y], R = ['v', x + 1, y], B = ['h', x, y + 1], L = ['v', x, y];
      var pairs = { 1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[R, T]], 5: [[L, T], [R, B]], 6: [[B, T]], 7: [[L, T]], 8: [[T, L]], 9: [[T, B]], 10: [[T, R], [B, L]], 11: [[T, R]], 12: [[R, L]], 13: [[R, B]], 14: [[B, L]] }[k];
      pairs.forEach(function (p) {
        var e = p[0];
        seg[e.join()] = { to: p[1].join(), p: e[0] === 'h' ? pt(e[1], e[2], e[1] + 1, e[2]) : pt(e[1], e[2], e[1], e[2] + 1) };
      });
    }
    var d = '';
    Object.keys(seg).forEach(function (start) {
      var loop = [], key = start;
      while (seg[key]) { var g = seg[key]; loop.push(g.p); delete seg[key]; key = g.to; }
      if (loop.length < 3) return;
      var n = loop.length, mid = function (i) { var a = loop[i % n], b = loop[(i + 1) % n]; return f1((a[0] + b[0]) / 2) + ' ' + f1((a[1] + b[1]) / 2); };
      d += 'M' + mid(n - 1);
      for (var i = 0; i < n; i++) d += 'Q' + f1(loop[i][0]) + ' ' + f1(loop[i][1]) + ' ' + mid(i);
      d += 'Z';
    });
    return d;
  }
  // a lane from its way-points, corners rounded
  function laneD(w) {
    var p = w.map(function (q) { return [(q[0] + 0.5) * 20, (q[1] + 0.5) * 20]; }), d = 'M' + p[0][0] + ' ' + p[0][1];
    for (var i = 1; i < p.length - 1; i++) {
      var a = p[i - 1], b = p[i], c = p[i + 1];
      var toward = function (z) { var dx = z[0] - b[0], dy = z[1] - b[1], l = Math.hypot(dx, dy), k = Math.min(9, l / 2) / l; return f1(b[0] + dx * k) + ' ' + f1(b[1] + dy * k); };
      d += 'L' + toward(a) + 'Q' + b[0] + ' ' + b[1] + ' ' + toward(c);
    }
    return d + 'L' + p[p.length - 1][0] + ' ' + p[p.length - 1][1];
  }
  function paper(id, inner) {
    var r = rnd(77), pts = [], x, y;
    function j() { return f1((r() - 0.5) * 3.2); }
    for (x = -10; x < 330; x += 17) pts.push([x + j(), -10 + j()]);
    for (y = -10; y < 170; y += 15) pts.push([330 + j(), y + j()]);
    for (x = 330; x > -10; x -= 17) pts.push([x + j(), 170 + j()]);
    for (y = 170; y > -10; y -= 15) pts.push([-10 + j(), y + j()]);
    var edge = 'M' + pts.map(function (p) { return f1(p[0]) + ' ' + f1(p[1]); }).join('L') + 'Z';
    return '<svg viewBox="-14 -14 348 188" aria-hidden="true"><defs><linearGradient id="' + id + 'p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F8E8BF"/><stop offset="1" stop-color="#DDBC7C"/></linearGradient>' +
      '<radialGradient id="' + id + 'g"><stop offset="0" stop-color="#FFF6C4"/><stop offset=".35" stop-color="#FFC95C" stop-opacity=".75"/><stop offset="1" stop-color="#FFB547" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="' + id + 'f"><stop offset="0" stop-color="#E4E9FF" stop-opacity=".96"/><stop offset=".55" stop-color="#DCE3FB" stop-opacity=".7"/><stop offset="1" stop-color="#DCE3FB" stop-opacity="0"/></radialGradient>' +
      '<clipPath id="' + id + 'c"><rect width="320" height="160" rx="4"/></clipPath></defs>' +
      '<path d="' + edge + '" fill="url(#' + id + 'p)" stroke="#0A1226" stroke-width="3" stroke-linejoin="round"/>' +
      '<g class="ch-ink" clip-path="url(#' + id + 'c)">' + inner + '</g>' +
      '<rect width="320" height="160" rx="4" fill="none" stroke="#9A6B2C" stroke-width="2.4"/><rect x="-4" y="-4" width="328" height="168" rx="7" fill="none" stroke="#9A6B2C" stroke-width=".8" opacity=".65"/></svg>';
  }
  function image(name, x, y, size, cls) { return '<image' + (cls ? ' class="' + cls + '"' : '') + ' href="' + root.LCArt.src(name) + '" x="' + f1(x) + '" y="' + f1(y) + '" width="' + size + '" height="' + size + '"/>'; }
  // a coast nobody has found yet
  function fogInner(id) {
    var blobs = [[212, 44, 62], [276, 78, 66], [168, 126, 50], [296, 20, 52], [236, 138, 58]].map(function (b) { return '<circle cx="' + b[0] + '" cy="' + b[1] + '" r="' + b[2] + '" fill="url(#' + id + 'f)"/>'; }).join('');
    return '<g fill="none" stroke="#8a6a35" stroke-width="1" opacity=".35" stroke-linecap="round"><path d="M28 34q7-6 14 0t14 0M96 140q7-6 14 0t14 0M118 30q7-6 14 0t14 0M20 68q6-5 12 0t12 0"/></g>' +
      '<path d="M46 112C78 66 112 62 142 90S196 122 226 84S250 56 256 50" fill="none" stroke="#5a3d1c" stroke-width="2.6" stroke-dasharray="6 5" stroke-linecap="round"/>' +
      blobs + '<text x="268" y="64" class="ch-q" text-anchor="middle">?</text>' + image('ui-compass', 18, 90, 52);
  }
  function coastInner(m, id, lit) {
    var rows = m.rows, ice = m.look === 'ice';
    var land = contour(rows, function (c) { return c !== 'W' && c !== 'D' && c !== 'K'; }, m.seed);
    var grass = contour(rows, function (c) { return c === 'G' || c === 'R'; }, m.seed + 7);
    var deep = contour(rows, function (c) { return c === 'D'; }, m.seed + 3);
    var s = '<rect width="320" height="160" fill="#93B8AE" opacity=".72"/><path d="' + deep + '" fill="#5E8F94" opacity=".3"/>';
    // the shallows, washed on in soft bands along the shore
    s += '<g fill="none" stroke-linejoin="round"><path d="' + land + '" stroke="#C9DDC6" stroke-width="15" opacity=".55"/><path d="' + land + '" stroke="#E6E6C4" stroke-width="7" opacity=".8"/></g>';
    s += '<path d="' + land + '" fill="url(#' + id + 'p)" fill-rule="evenodd"/>';
    if (ice) s += '<path d="' + land + '" fill="#E3EEF4" opacity=".65" fill-rule="evenodd"/>';
    s += '<path d="' + grass + '" fill="' + (ice ? '#93A893' : m.look === 'kelp' ? '#7F9C62' : '#99A766') + '" opacity=".52" fill-rule="evenodd"/>';
    s += '<g fill="none" stroke-linejoin="round"><path d="' + grass + '" stroke="#6F8447" stroke-width="5" opacity=".16"/><path d="' + grass + '" stroke="#5F7040" stroke-width=".8" opacity=".55"/><path d="' + land + '" stroke="#5B4020" stroke-width="1.3" opacity=".85"/></g>';
    var r = rnd(m.seed + 11), marks = '';
    rows.forEach(function (row, y) {
      for (var x = 0; x < 16; x++) {
        var c = row.charAt(x), cx = x * 20 + 6 + r() * 8, cy = y * 20 + 7 + r() * 7, pick = r();
        if (c === 'D' && pick < 0.3 || c === 'W' && pick < 0.1) marks += '<path d="M' + f1(cx - 6) + ' ' + f1(cy) + 'q3-3.4 6 0t6 0" stroke="#3F6F75" stroke-width=".9" opacity=".7"/>';
        else if (c === 'G' && pick < 0.16) marks += '<path d="M' + f1(cx - 3) + ' ' + f1(cy) + 'l1.6-4 1.4 4 1.6-5 1.4 5" stroke="#56683A" stroke-width=".9" opacity=".65"/>';
        else if (c === 'R') marks += '<path d="M' + (x * 20 + 4) + ' ' + (y * 20 + 15) + 'l5-8 3 3 2-2 3 7z" stroke="#4A3A28" stroke-width="1.2" fill="#B5A488"/>';
        else if (c === 'K') marks += '<path d="M' + (x * 20) + ' ' + (y * 20 + 9) + 'h20m-20 6h20m-15-8v10m10-10v10" stroke="#6B4A22" stroke-width="1.3" opacity=".85"/>';
      }
    });
    m.houses.forEach(function (h) {
      var x = h[0] * 20 + 4, y = h[1] * 20 + 6;
      marks += '<path d="M' + (x + 1) + ' ' + (y + 5) + 'h10v6h-10z" fill="#F4E3BA" stroke="#4A2F14" stroke-width="1"/><path d="M' + (x - 1) + ' ' + (y + 6) + 'l7-6 7 6z" fill="#B4603F" stroke="#4A2F14" stroke-width="1" stroke-linejoin="round"/>';
    });
    s += '<g fill="none" stroke-linecap="round">' + marks + '</g>';
    // the two ways in: the beach lane inked, the sea lane (high tide) dotted
    var low = laneD(m.routes.low), high = laneD(m.routes.high);
    s += '<mask id="' + id + 'm" maskUnits="userSpaceOnUse" x="-20" y="-20" width="360" height="200"><g fill="none" stroke="#fff" stroke-width="11" stroke-linejoin="round"><path class="ch-pen" pathLength="1" d="' + low + '"/><path class="ch-pen" pathLength="1" d="' + high + '"/></g></mask>';
    s += '<g mask="url(#' + id + 'm)" fill="none" stroke-linejoin="round"><path d="' + high + '" stroke="#2E5A63" stroke-width="2" stroke-dasharray="1 4.5" stroke-linecap="round" opacity=".8"/>' +
      '<path d="' + low + '" stroke="#7A5222" stroke-width="8" opacity=".22"/><path d="' + low + '" stroke="#4A2D12" stroke-width="2.6" stroke-dasharray="5.5 3.2"/></g>';
    var lx = (m.lighthouse[0] + 1) * 20, ly = (m.lighthouse[1] + 1) * 20;
    var sparks = '';
    for (var i = 0; i < 7; i++) sparks += '<path transform="rotate(' + (i * 51 + 12) + ' ' + lx + ' ' + (ly - 17) + ')" d="M' + lx + ' ' + (ly - 33) + 'v-7"/>';
    s += '<ellipse cx="' + lx + '" cy="' + (ly + 9) + '" rx="19" ry="7" fill="#4A2D12" opacity=".2"/>';
    if (lit) s += '<circle class="ch-glow" cx="' + lx + '" cy="' + (ly - 17) + '" r="36" fill="url(#' + id + 'g)"/>';
    s += image('tower-lighthouse', lx - 25, ly - 37, 50, 'ch-lh');
    if (lit === 'draw') s += '<g class="ch-sparks" stroke="#E8912A" stroke-width="2.4" stroke-linecap="round" style="transform-origin:' + lx + 'px ' + (ly - 17) + 'px">' + sparks + '</g>';
    return s;
  }
  // seed null: the fogged chart. lit: '' plain, 'lit' with the lamp burning, 'draw' inking itself in.
  function chartHtml(seed, lit) {
    return '<div class="un-chart' + (lit === 'draw' ? ' ch-draw' : '') + '"' + (seed === null ? '' : ' data-seed="' + seed + '"') + ' data-lit="' + (lit || '') + '"></div>';
  }
  // a coast already made is drawn at once; another is made a slice at a time and fades in on the blank parchment
  function fillCharts() {
    Array.prototype.forEach.call($('overlay').querySelectorAll('.un-chart'), function (el) {
      var id = 'ch' + (++chartN), seed = el.getAttribute('data-seed'), lit = el.getAttribute('data-lit');
      if (seed === null) { el.innerHTML = paper(id, fogInner(id)); return; }
      var m = UN.someCoast(+seed, 8);
      if (m) { el.innerHTML = paper(id, coastInner(m, id, lit)); return; }
      el.innerHTML = paper(id, '');
      setTimeout(function slice() {
        if (!el.isConnected) return;
        var m = UN.someCoast(+seed, 12);
        if (!m) { setTimeout(slice, 8); return; }
        el.classList.add('late'); el.innerHTML = paper(id, coastInner(m, id, lit));
      }, 30);
    });
  }

  // ---------- the way in ----------
  // where a run was left, said the way a person would
  function waiting(wave, lives, finds, keptOn) {
    var held = lives === 1 ? '1 life' : lives + ' lives', got = finds ? ' and ' + plural(finds, 'find') : ' and no finds yet';
    return keptOn ? 'You held all ' + UN.WAVES + ' waves there, with ' + held + ' left. You can still keep going.' : 'You were on wave ' + wave + ', with ' + held + got + '.';
  }
  // from the map's button; `code` comes from a friend's link
  UI.showUncharted = function (code) {
    var u = save(), from = code || u.friend, friend = from && UN.seedOf(from) !== null ? UN.codeOf(UN.seedOf(from)) : '';
    var mid = running(App.G) ? App.G : null, kept = !mid && u.run ? u.run : null;
    var night = UI.heldRun(); if (night && night.un) night = null; // a story night, Storm Tide or Endless run that sailing would end
    var seed = mid ? mid.un.seed : kept ? kept.seed : friend ? UN.seedOf(friend) : null;
    var words = '', wave = 0;
    var best = u.best ? 'Your best so far is ' + plural(u.best, 'wave') + '.' : 'You haven\'t held a wave out here yet.';
    var here = mid ? mid.un.code : kept ? UN.codeOf(kept.seed) : ''; // sailing the waiting coast afresh would only wipe it
    if (friend === here) friend = ''; // so a friend's same coast is reached by "Back to your coast"
    if (mid || kept) {
      var won = kept ? !!kept.won && !kept.un.keep : false;
      wave = mid ? mid.wave + (mid.phase === 'wave' ? 0 : 1) : kept.at + 1;
      words = '<p class="sub">Your coast ' + (mid ? mid.un.code : UN.codeOf(kept.seed)) + ' is waiting. ' + (mid ? waiting(wave, mid.lives, mid.un.list.length) : waiting(wave, kept.now.lives, kept.un.cards.length, won)) + '</p>';
      if (won) wave = 0;
      if (friend) words += '<p class="sub">Your friend\'s coast ' + friend + ' is here too.</p>';
    } else if (friend) words = '<p class="sub">A friend sent you coast ' + friend + '. Hold it for ' + UN.WAVES + ' waves, and see which of you lasts longer.</p>';
    else words = '<p class="sub">Each trip finds a coast that isn\'t on any chart. Hold it for ' + UN.WAVES + ' waves, and pick up finds along the way that build on each other.</p>';
    if (night) words += '<p class="sub un-lose">' + cap(UI.runName(night)) + ' is paused at wave ' + (night.wave + (night.phase === 'wave' ? 0 : 1)) + '. Sailing from here would end it.</p>';
    if (kept && (kept.un.keep || kept.won)) words += '<p class="sub">If you sail somewhere new, that win still counts and you keep its pearls.</p>';
    if (!(night && (mid || kept))) words += '<p class="sub">Your village and lighthouse upgrades stay at home, so every coast is a fair start.</p>'; // with two runs waiting there's no room, and they've sailed before
    words += '<p class="sub un-best">' + best + '</p>';
    var back = mid || kept, small = back || friend;
    var acts = root.LC_CONFIG && root.LC_CONFIG.target === 'crazygames' ? '' : '<button class="btn alt" id="un-type">I have a code</button>'; // no way to get a code there
    if (u.last && u.last !== friend && u.last !== here) acts += '<button class="btn alt" id="un-last">Try ' + u.last + ' again</button>';
    if (back && friend) acts += '<button class="btn alt" id="un-friend">Friend\'s coast<small>' + friend + '</small></button>';
    acts += '<button class="btn' + (small ? ' alt' : ' un-gold') + '" id="un-new">Sail to a new coast</button>';
    if (mid) acts += '<button class="btn un-gold" id="un-res">Back to your coast<small>wave ' + wave + '</small></button>';
    if (kept) acts += '<button class="btn un-gold" id="un-kept">Back to your coast' + (wave ? '<small>wave ' + wave + '</small>' : '') + '</button>';
    if (!back && friend) acts += '<button class="btn un-gold" id="un-friend">Your friend\'s coast<small>' + friend + '</small></button>';
    var html = '<div class="modal un-in"><button class="pf-back un-back" id="un-back" aria-label="Back"><i>\u2039</i></button>' +
      '<div class="un-cols">' + chartHtml(seed, '') + '<div class="un-words"><div class="un-say"><h2>Uncharted Coast</h2>' + words + '</div>' +
      '<div class="un-code"><h2>Sail by code</h2><p class="sub">Type the code of the coast you want.</p><input id="un-in" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="Six letters or numbers" aria-label="Coast code"><p class="sub un-msg" id="un-msg" role="status"></p></div></div></div>' +
      '<div class="un-acts">' + acts + '</div><div class="un-acts un-typing" hidden><button class="btn alt" id="un-cancel">Cancel</button><button class="btn un-gold" id="un-go">Sail there</button></div></div>';
    UI.overlay(html);
    fillCharts();
    var card = $('overlay').querySelector('.un-in'), rowA = card.querySelector('.un-acts'), rowB = card.querySelector('.un-typing'), typedAt = -ARM, cancelledAt = -ARM;
    function calmAll(but) { Array.prototype.forEach.call(card.querySelectorAll('.btn.armed'), function (b) { if (b !== but) UI.calm(b); }); }
    // anything that drops a waiting run asks once more, naming what goes; one question at a time
    function leave(id, sameCoast) {
      var b = $(id), coast = back && !sameCoast; calmAll(b);
      if (!coast && !night) return true;
      return UI.confirmTap(b, coast && night ? 'Tap again to end both runs' : coast ? 'Tap again to leave your coast' : night.endless ? 'Tap again to end Endless' : 'Tap again to end Night ' + night.night);
    }
    function typing(on) { calmAll(); card.classList.toggle('coding', on); rowA.hidden = on; rowB.hidden = !on; }
    function toKept(ev) { UI.go(ev, function () { resume(kept); hush(ev); }, chart(kept.seed)); }
    function toMid(ev) { App.ui.paused = false; UI.closeOverlay(); hush(ev); }
    UI.on('#un-back', function (ev) { UI.go(ev, function () { UI.showNights(UI.heldRun() ? UI.showMenu : undefined); }); });
    UI.on('#un-res', toMid);
    armed('#un-kept', function (ev) { if (leave('un-kept', true)) toKept(ev); });
    // a new coast drops the one that's waiting, so it asks once more
    armed('#un-new', function (ev) { if (leave('un-new')) sail(newSeed(), ev); });
    armed('#un-friend', function (ev) { if (!leave('un-friend')) return; u.friend = ''; LCS.save(); sail(UN.seedOf(friend), ev); });
    armed('#un-last', function (ev) { if (leave('un-last')) sail(UN.seedOf(u.last), ev); });
    UI.on('#un-type', function (ev) { if (ev && ev.isTrusted && performance.now() - cancelledAt < ARM) return; typing(true); typedAt = performance.now(); $('un-msg').textContent = ''; $('un-in').focus({ preventScroll: true }); });
    // Cancel and "I have a code" share a spot: the second half of a double tap on one isn't meant for the other
    $('un-cancel').addEventListener('mousedown', function (ev) { if (performance.now() - typedAt < ARM) ev.preventDefault(); }); // and it mustn't take the keyboard from the box
    UI.on('#un-cancel', function (ev) { if (ev && ev.isTrusted && performance.now() - typedAt < ARM) return; cancelledAt = performance.now(); $('un-in').blur(); typing(false); });
    function go(ev) {
      var sd = UN.seedOf($('un-in').value);
      if (sd === null) { $('un-msg').textContent = 'A coast code is six letters or numbers, never O, I, 0 or 1, like ' + UN.codeOf(123456789) + '.'; return; }
      var same = !!back && UN.codeOf(sd) === here; // the waiting coast's own code goes back to it
      if (same && mid) { $('un-in').blur(); toMid(ev); return; }
      if (!leave('un-go', same)) return;
      if (same) { $('un-in').blur(); toKept(ev); return; }
      $('un-in').blur(); sail(sd, ev);
    }
    UI.on('#un-go', go);
    $('un-in').addEventListener('input', function () { calmAll(); }); // a new code is a new question
    $('un-in').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.repeat) go(ev); // a doubled Enter only asks again (UI.confirmTap)
      if (ev.keyCode !== 27) ev.stopPropagation(); // Esc goes on to the card's Back (ui.js)
    });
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
  function moreChip(G, shown) { return '<button class="un-chip un-more" data-id="" aria-label="All ' + G.un.list.length + ' of your finds">+' + (G.un.list.length - shown) + '</button>'; }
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
      var note = pair ? 'Pairs with your ' + UN.CARDS[pair[0]].name : mine.length ? 'You already have ' + (mine.length === 1 ? 'a ' + f.name + ' find' : mine.length + ' ' + f.name + ' finds') : c.kind === 'rare' ? 'This one is rare, and it changes how you play.' : f.line;
      html += '<button class="brb pick un-card ' + c.kind + '" data-i="' + i + '" style="--fam:' + f.color + '">' + cardArt(c) + '<b>' + c.name + '</b><em>' + f.name + (c.kind === 'rare' ? ' \u00B7 rare' : '') + '</em><span>' + c.desc + '</span><small>' + note + '</small></button>';
    });
    var held = G.un.list.length, few = held > 6; // one row: the latest few pictures, and the rest behind a count
    html += '</div><div class="un-foot">' + (held ? '<div class="un-chips">' + (few ? moreChip(G, 5) + chipsHtml(G, 5) : chipsHtml(G)) + '</div>' : '') +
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
        UI.closeOverlay(); hush(ev);
        if (!UN.comboWith(G.un.cards, id)) UI.toast(UN.CARDS[id].name + ' is yours. ' + UN.CARDS[id].desc, 'tide', 3200);
      });
    });
    readChips($('un-read'));
    var more = $('overlay').querySelector('.un-more'); // all of them, and then back to this choice
    if (more) more.addEventListener('click', function (ev) { ev.stopPropagation(); LCA.play('tap'); showHeld('', showFinds); });
    $('un-read').addEventListener('click', function (ev) { ev.stopPropagation(); this.hidden = true; });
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
    setTimeout(function () { if (el.parentNode) el.remove(); }, 2300, true);
  }
  UI.unchartedFinds = function () { offerAt = findsFrom = 0; LCA.play('reveal'); showFinds(); };
  function readChips(out) {
    Array.prototype.forEach.call($('overlay').querySelectorAll('.un-chip[data-id]:not(.un-more)'), function (b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); var c = UN.CARDS[b.getAttribute('data-id')]; out.hidden = false; out.innerHTML = '<b>' + c.name + '.</b> ' + c.desc; LCA.play('tap'); });
    });
  }
  // everything you're holding, opened from a chip on the board
  function showHeld(sel, then) { // then: the card it was opened from, to go back to
    var G = App.G, was = App.ui.paused; App.ui.paused = true;
    var html = '<div class="modal un-held"><h2>Your finds</h2><div class="un-list">' + G.un.list.map(function (id) {
      var c = UN.CARDS[id], f = UN.FAMILIES[c.fam];
      return '<div class="un-row' + (id === sel ? ' on' : '') + '" style="--fam:' + f.color + '">' + cardArt(c) + '<div><b>' + c.name + '</b><em>' + f.name + '</em><p>' + c.desc + '</p></div></div>';
    }).join('') + '</div><button class="btn" id="un-close">' + (then ? 'Back to your choice' : 'Back to the coast') + '</button></div>';
    UI.overlay(html);
    var row = $('overlay').querySelector('.un-row.on'); if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    UI.on('#un-close', function (ev) { App.ui.paused = was; if (then) { then(); return; } UI.closeOverlay(); hush(ev); });
  }

  // ---------- on the board ----------
  var shown = '', offerAt = 0, findsFrom = 0, savedKey = '', buyShown = null;
  function chips(box, G) {
    box.classList.add('un');
    box.innerHTML = (UN.canBuy(G) ? '<button class="un-buy">Buy a find<small>' + ic('ui-shell') + UN.price(G) + '</small></button>' : '') + (G.un.list.length > 4 ? moreChip(G, 3) + chipsHtml(G, 3) : chipsHtml(G)); // a few pictures, and the rest behind a count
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
    if (UI.fogTipWaiting(G) || $('tops').querySelector('.pill')) return; // what is being said, or about a new fog, comes first
    function tip(key, text) { seen[key] = true; LCS.save(); UI.showBubble(text, 'hint'); }
    var next = G.waves[G.wave + 1] || [], coming = function (t) { return next.some(function (g) { return g[0] === t; }); };
    if (!seen['t-lamppost'] && !UI.camp.tower('lamppost') && G.phase === 'prep' && G.wave >= 2 && G.towers.length >= 3) tip('t-lamppost', 'The Lamp Post is yours to use out here. The towers right beside it fire faster.');
    else if (!seen['t-bell'] && !UI.camp.tower('bell') && G.phase === 'prep' && coming('snuffer')) tip('t-bell', 'The Bell Buoy is yours to use out here. It shows Snuffers near it and relights dark towers.');
    else if (!seen.bellHint && !seen.rung && !G.st.bells && !UI.camp.won(5) && G.ab.bellOK && (G.phase === 'prep' || G.phase === 'wave')) UI.showBubble('Your Storm Bell is on the left. It stuns every fog at once, so save it for a crowd.', 'bellhint');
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
      else if (findsFrom ? performance.now() >= findsFrom : performance.now() - offerAt > 700) { offerAt = findsFrom = 0; LCA.play('reveal'); showFinds(); }
    } else offerAt = 0;
  };
  UI.unchartedClear = function () { shown = ''; offerAt = 0; findsFrom = 0; savedKey = ''; var box = $('held'), el = $('un-combo'); box.classList.remove('un'); box.innerHTML = ''; if (el) el.remove(); };
  UI.unchartedEvent = function (e, G) {
    if (e.k === 'clear') { var u = save(); u.charted[G.un.code] = Math.max(u.charted[G.un.code] || 0, G.wavesCleared); if (G.wavesCleared > u.best) { u.best = G.wavesCleared; G.newBest = true; } LCS.save(); }
    else if (e.k === 'boom') LCA.play('burst');
    else if (e.k === 'combo') celebrate(e);
    else if (e.k === 'spared') UI.toast('The village can\'t lose any more lives to this wave. Get ready for the next one!', 'warn', 2800);
    else if (e.k === 'twist') { UI.big(e.name + '!'); UI.toast(e.line, 'tide two must', 4600); }
    else if (e.k === 'place' || e.k === 'upgrade' || e.k === 'sell') UN.linked(G);
  };
  var LOOK_PHRASE = { harbor: 'a sandy harbor', kelp: 'all kelp shallows', ice: 'a frozen pier' };
  UI.unchartedStart = function (G, resumed) {
    var u = save(); u.last = G.un.code; G.bestBefore = u.best;
    if (!resumed) { u.runs++; delete u.run; u.charted[G.un.code] = u.charted[G.un.code] || 0; }
    LCS.save();
    UI.unchartedClear();
    if (resumed) {
      if (resumed.won) { G.phase = 'victory'; showHeldIt(G, true); return; }
      UI.toast('Welcome back. Wave ' + (G.wave + 1) + ' is next on coast ' + G.un.code + '.', 'tide two', 3600); UI.fillAfter();
      return;
    }
    UI.track('uncharted_start', { code: G.un.code });
    UI.toast('You\'ve reached coast ' + G.un.code + ', ' + LOOK_PHRASE[G.un.look] + '. Hold it for ' + UN.WAVES + ' waves.', 'tide two', 3600);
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
  function showHeldIt(G, settled) {
    var first = !settled && !G.heldShown; G.heldShown = true; // it inks itself in once; after a reload it is shown finished
    var html = '<div class="modal un-won"><div class="un-cols">' + chartHtml(G.un.seed, first ? 'draw' : 'lit') + '<div class="un-words"><h2>You held the coast!</h2>' +
      '<p class="sub">All ' + UN.WAVES + ' waves broke against your lights, and you have ' + (G.lives === 1 ? '1 life' : G.lives + ' lives') + ' to spare.</p>' +
      '<p class="sub">Keep going to see how many waves you can last. The fog gets much tougher, but no wave can take more than ' + UN.WAVE_MOST + ' lives.</p></div></div>' +
      '<div class="un-acts"><button class="btn alt" id="un-fin">Finish here</button><button class="btn un-gold" id="un-keep">Keep going<small>from wave ' + (UN.WAVES + 1) + '</small></button></div></div>';
    UI.overlay(html);
    fillCharts();
    if (first) LCA.play('reveal');
    armed('#un-keep', function () {
      if (!UN.keepGoing(G)) return;
      document.body.classList.remove('dawn'); UI.closeOverlay(); UI.fillAfter();
      UI.messagesReset(); findsFrom = performance.now() + 2500; // read this first: the finds follow 2.5 s after the tap, or as soon as the tide has turned
      UI.toast('Keep going! Spare shells can buy finds, and past wave 15 some finds lose strength.', 'tide two', 4600);
    });
    armed('#un-fin', function () { G.finished = true; UI.unchartedEnd(G); });
  }
  UI.unchartedEnd = function (G) {
    if (G.phase === 'victory' && !G.un.keep && !G.finished) { showHeldIt(G); return; }
    pay(G);
    var u = save(), n = G.wavesCleared, won = n >= UN.WAVES, seed = G.un.seed;
    var cg = !!(root.LC_CONFIG && root.LC_CONFIG.target === 'crazygames'); // that edition has no share buttons
    var head = !won ? 'The fog got through' : G.un.keep ? 'What a night!' : 'This coast is on the chart';
    var html = '<div class="modal un-end"><div class="ue-l"><h2' + (won ? '' : ' class="bad"') + '>' + head + '</h2>' +
      '<div class="ntag">Uncharted Coast ' + G.un.code + ' \u00B7 ' + UN.LOOK_NAMES[G.un.look] + '</div>' +
      '<div class="stats"><span>Waves survived</span><b>' + n + '</b><span>Best</span><b>' + (G.newBest ? '<em>new best!</em> ' : '') + u.best + '</b><span>Lives left</span><b>' + G.lives + '</b><span class="pe">Pearls earned</span><b style="color:#bfeaff">+' + G.pearlsWon + '</b></div>' +
      (G.un.list.length ? '<p class="sub un-mine">What your finds did</p><div class="un-did">' + G.un.list.map(function (id) { var c = UN.CARDS[id]; return '<div style="--fam:' + UN.FAMILIES[c.fam].color + '">' + ic(c.art) + '<p><b>' + c.name + '</b><span>' + UN.did(G, id) + '</span></p></div>'; }).join('') + '</div>' : '<p class="sub un-none">You didn\'t make it to your first find this time. They turn up after every second wave.</p>') +
      '</div><div class="ue-r"><div class="ue-pic">' + chartHtml(seed, won ? 'lit' : '') + '<textarea class="share" id="un-ta" readonly style="display:none" aria-label="Text to send"></textarea></div>' +
      (cg ? '' : '<p class="sub">Send your friend this coast and see who lasts longer.</p><button class="btn alt" id="un-share">Share</button>') + '</div>' +
      '<div class="un-acts"><button class="btn alt" id="un-nights">All nights</button><button class="btn alt" id="un-vil">Village</button><button class="btn alt" id="un-again">Try this coast again</button><button class="btn un-gold" id="un-new">Sail to a new coast</button></div></div>';
    UI.overlay(html);
    fillCharts();
    armed('#un-new', function (ev) { sail(newSeed(), ev); });
    armed('#un-again', function (ev) { sail(seed, ev); });
    if (!cg) armed('#un-share', function () { share(G, $('un-share'), $('un-ta')); }); // all armed: "Finish here" was where "All nights" is now
    armed('#un-nights', function (ev) { UI.go(ev, function () { UI.showNights(); }); });
    armed('#un-vil', function (ev) { UI.go(ev, function () { UI.showVillage(function () { UI.unchartedEnd(G); }); }); });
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
      '<p class="sub">' + (coasts.length ? 'You\'ve charted <b>' + coasts.length + '</b> ' + (coasts.length === 1 ? 'coast' : 'coasts') + (!wins ? '' : coasts.length === 1 ? ', and you held it' : ' and held <b>' + wins + '</b> of them') : 'You haven\'t charted a coast yet') + '.</p>' +
      '<p class="sub">Won with: <b>' + (UN.FAMILY_ORDER.filter(function (f) { return u.fam[f]; }).map(function (f) { return UN.FAMILIES[f].name; }).join(', ') || 'no family yet') + '</b></p></div></div></div>';
    UI.overlay(html, 'full desk');
    readChips($('ul-read'));
    UI.on('#ul-back', function (ev) { UI.go(ev, back); });
  };
})(window);
