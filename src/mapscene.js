/* Lantern Coast - the scene on the map after a first win: the lantern lights, the boat sails home, the glow runs on and Pip
   walks to the next night. Nights 12 and 20 clear the fog off the next coast; night 28 brings everyone home.
   The map underneath is already the finished one. The scene lays the old picture and its own canvases over it, holds the
   lanterns, header and card back with classes and transforms, and undoes all of it at the end. Every frame is drawn from
   one time value, so UI.mapScene.seek(ms) can show any moment. */
(function (root) {
  'use strict';
  var UI = root.LCUI, LCA = root.LCA, Story = root.LCStory;
  var LOCK = '<svg class="lk mx-lk" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" fill="#FFD98A" stroke="#0A1226" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#FFD98A" stroke-width="2.5"/></svg>';
  var cur = null; // the scene on screen

  // ---------- time and easing ----------
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ph(t, a, b) { return clamp((t - a) / (b - a)); } // how far t is through a..b
  function smooth(u) { return u * u * (3 - 2 * u); }
  function out3(u) { return 1 - Math.pow(1 - u, 3); }
  function inOut(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
  function back(u, k) { k = k || 1.7; var v = u - 1; return 1 + (k + 1) * v * v * v + k * v * v; } // overshoots, then settles
  function bump(u) { return u <= 0 || u >= 1 ? 0 : Math.sin(u * Math.PI); }
  function mix(a, b, u) { return a + (b - a) * u; }
  function rnd(i) { var s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); } // as screens.js, so boat sizes match
  function reduced() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  // ---------- small helpers ----------
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function copy(cv) { var c = mk(cv.width, cv.height); c.getContext('2d').drawImage(cv, 0, 0); return c; }
  // a path as points with their running length, so anything can travel along it at an even pace
  function track(pts) {
    var len = [0], i;
    for (i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    var total = len[len.length - 1] || 1;
    return { pts: pts, total: total, at: function (u) {
      var d = clamp(u) * total, k = 1;
      while (k < pts.length - 1 && len[k] < d) k++;
      var a = pts[k - 1], b = pts[k] || a, f = len[k] > len[k - 1] ? clamp((d - len[k - 1]) / (len[k] - len[k - 1])) : 0;
      return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), dx: b.x - a.x, dy: b.y - a.y, d: d };
    } };
  }
  // the way in from the open sea: a short walk over water tiles from the mooring to the top of the map, rounded off
  function seaPath(L, g, spot) {
    var T = g.T, rows = L.rows, H = rows.length, W = rows[0].length, c0 = Math.floor(spot.x / T), r0 = Math.max(0, Math.min(H - 1, Math.floor(spot.y / T)));
    function wet(c, r) { var ch = rows[r] && rows[r].charAt(c); return ch === 'W' || ch === 'D'; }
    var dist = {}, from = {}, open = [[c0, r0]], best = null, bs = -1e9;
    dist[c0 + ',' + r0] = 0;
    while (open.length) {
      var bi = 0, i;
      for (i = 1; i < open.length; i++) if (dist[open[i][0] + ',' + open[i][1]] < dist[open[bi][0] + ',' + open[bi][1]]) bi = i;
      var q = open.splice(bi, 1)[0], qk = q[0] + ',' + q[1], d = dist[qk];
      var far = Math.hypot((q[0] + 0.5) * T - spot.x, (q[1] + 0.5) * T - spot.y);
      var score = Math.min(far, g.w * 0.42) - (q[1] * T) * 0.8 - d * 2; // far off, high up and not too roundabout
      if (score > bs) { bs = score; best = q; }
      [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]].forEach(function (s) {
        var c = q[0] + s[0], r = q[1] + s[1], key = c + ',' + r;
        if (c < 0 || c >= W || r < 0 || r >= H || !wet(c, r)) return;
        var near = 0; if (!wet(c + 1, r)) near++; if (!wet(c - 1, r)) near++; if (!wet(c, r + 1)) near++; if (r > 0 && !wet(c, r - 1)) near++;
        var nd = d + Math.hypot(s[0], s[1]) * (1 + near * 0.8);
        if (dist[key] === undefined || nd < dist[key]) { if (dist[key] === undefined) open.push([c, r]); dist[key] = nd; from[key] = q; }
      });
    }
    var path = [], p = best;
    while (p && !(p[0] === c0 && p[1] === r0)) { path.push({ x: (p[0] + 0.5) * T, y: (p[1] + 0.5) * T }); p = from[p[0] + ',' + p[1]]; }
    path.push({ x: spot.x, y: spot.y });
    var away = Math.hypot(path[0].x - spot.x, path[0].y - spot.y);
    if (away < T * 4) { // hardly any open water: come in from the side the mooring faces
      var sx = spot.x > g.w / 2 ? 1 : -1;
      path = [{ x: spot.x + sx * T * 5, y: spot.y - T * 2.2 }, { x: spot.x + sx * T * 2.2, y: spot.y - T * 0.5 }, { x: spot.x, y: spot.y }];
    }
    var tr = track(path), dense = [], n = 40, k, pass;
    for (k = 0; k <= n; k++) { var a = tr.at(k / n); dense.push({ x: a.x, y: a.y }); }
    for (pass = 0; pass < 14; pass++) for (k = 1; k < n; k++) dense[k] = { x: (dense[k - 1].x + 2 * dense[k].x + dense[k + 1].x) / 4, y: (dense[k - 1].y + 2 * dense[k].y + dense[k + 1].y) / 4 };
    return track(dense);
  }

  // ---------- sprites, painted once ----------
  function boatSprite(kit, sp, dpr) {
    var s = sp.size, cv = mk(s * 2.2 * dpr, s * 1.8 * dpr), c = cv.getContext('2d');
    c.scale(dpr, dpr); kit.boat(c, s * 1.1, s * 1.35, s, sp.flip, sp.k);
    c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(5,10,36,0.14)'; c.fillRect(0, 0, s * 2.2, s * 1.8); // the dusk the painted boats sit under
    return { cv: cv, w: s * 2.2, h: s * 1.8, ox: s * 1.1, oy: s * 1.35 };
  }
  // the lighthouse beam: a soft wedge built from many faint ones, small because it is all blur anyway
  function beamSprite(len) {
    var res = 0.3, h = len * 0.34, cv = mk(len * res, h * res), c = cv.getContext('2d'), i;
    c.scale(res, res);
    var gr = c.createLinearGradient(0, 0, len, 0);
    gr.addColorStop(0, 'rgba(255,244,205,1)'); gr.addColorStop(0.45, 'rgba(255,226,150,0.6)'); gr.addColorStop(1, 'rgba(255,214,130,0)');
    c.fillStyle = gr;
    for (i = 0; i < 12; i++) {
      var half = h * 0.5 * (1 - i / 13);
      c.globalAlpha = 0.075 + i * 0.004;
      c.beginPath(); c.moveTo(0, h / 2 - 3); c.lineTo(len, h / 2 - half); c.lineTo(len, h / 2 + half); c.lineTo(0, h / 2 + 3); c.closePath(); c.fill();
    }
    cv.className = 'mx-beam'; cv.style.width = len + 'px'; cv.style.height = h + 'px';
    return { cv: cv, h: h };
  }
  // one bank of fog: a soft cloud shape, then shaded as a whole (lit on top, deep blue below) so banks read as banks, not beads
  function fogSprite(kit, seed) {
    var w = 228, h = 154, cv = mk(w, h), c = cv.getContext('2d'), i;
    function blob(x, y, r, a, solid) {
      var gr = c.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(120,136,190,' + a + ')'); gr.addColorStop(solid, 'rgba(120,136,190,' + a + ')'); gr.addColorStop(1, 'rgba(120,136,190,0)');
      c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (i = 0; i < 12; i++) blob(w * (0.2 + 0.6 * (i + rnd(seed + i)) / 12), h * (0.56 + (rnd(seed + i + 40) - 0.5) * 0.2), h * (0.2 + rnd(seed + i + 80) * 0.11), 0.97, 0.66);
    for (i = 0; i < 5; i++) blob(w * (0.28 + 0.44 * rnd(seed + i + 7)), h * (0.34 + rnd(seed + i + 8) * 0.12), h * (0.17 + rnd(seed + i + 9) * 0.1), 0.92, 0.6); // billows on top
    for (i = 0; i < 14; i++) blob(w * (0.12 + 0.76 * rnd(seed + i + 20)), h * (0.3 + rnd(seed + i + 21) * 0.5), h * 0.2, 0.3, 0.1); // ragged wisps
    c.globalCompositeOperation = 'source-atop';
    var v = c.createLinearGradient(0, h * 0.18, 0, h * 0.82);
    v.addColorStop(0, '#7f91c6'); v.addColorStop(0.45, '#57679e'); v.addColorStop(1, '#374474');
    c.fillStyle = v; c.fillRect(0, 0, w, h);
    for (i = 0; i < 9; i++) kit.glow(c, w * (0.22 + 0.56 * rnd(seed + i + 30)), h * (0.26 + rnd(seed + i + 31) * 0.22), h * (0.12 + rnd(seed + i) * 0.1), '170,186,232', 0.6);
    for (i = 0; i < 6; i++) kit.glow(c, w * (0.2 + 0.6 * rnd(seed + i + 60)), h * (0.55 + rnd(seed + i + 61) * 0.25), h * 0.2, '40,52,98', 0.6);
    return cv;
  }

  // ---------- building a scene ----------
  // ctx comes from UI.showNights: el, g, night, next, from and to (coast numbers), state, pip offsets
  function prepare(ctx) {
    var kit = UI.mapKit, n = ctx.night, g = ctx.g, ci = ctx.from, C = kit.coasts[ci], last = n === ctx.last, cross = !last && ctx.to !== ci;
    var sc = { ctx: ctx, n: n, g: g, kit: kit, C: C, ci: ci, kind: last ? 'finale' : cross ? 'cross' : 'night', t: 0, playing: false, done: false };
    sc.dur = sc.kind === 'night' ? 3200 : sc.kind === 'cross' ? 6300 : 5200;
    if (reduced()) return { start: function () { ctx.el.classList.add('mx-fade'); setTimeout(function () { ctx.el.classList.remove('mx-fade'); }, 450); } };
    var built = ctx.built, before = function (k) { return k !== n && ctx.won(k); };
    // the pictures first, so the finished one is what the map's own cache ends up holding
    sc.old = copy(kit.picture(ci, g, { won: before, next: n, built: built, reached: true, awayBoat: n }));
    sc.mid = copy(kit.picture(ci, g, { won: ctx.won, next: ctx.next, built: built, reached: true, awayBoat: n }));
    if (cross) sc.dim = copy(kit.picture(ctx.to, g, { won: ctx.won, next: ctx.next, built: built, reached: false }));
    sc.start = function () { start(sc); };
    return sc;
  }

  function start(sc) {
    var ctx = sc.ctx, el = ctx.el, g = sc.g, kit = sc.kit, n = sc.n, C = sc.C, ci = sc.ci, k = g.k, cross = sc.kind === 'cross', finale = sc.kind === 'finale';
    if (cur) finish(cur, true);
    cur = sc;
    var undo = sc.undo = [], extra = sc.extra = [];
    function keep(node) { // remember how an element looks now, to put it back
      if (!node || node._mx) return node;
      node._mx = 1;
      var cls = node.getAttribute('class'), sty = node.getAttribute('style');
      undo.push(function () {
        node._mx = 0;
        if (cls === null) node.removeAttribute('class'); else node.setAttribute('class', cls);
        node.getAttribute('style'); // Chrome writes a changed style back late: ask first, or removing it leaves style=""
        if (sty === null) node.removeAttribute('style'); else node.setAttribute('style', sty);
      });
      return node;
    }
    function keepHtml(node) { var h = node.innerHTML; undo.push(function () { node.innerHTML = h; }); return node; }
    function add(parent, node, before) { parent.insertBefore(node, before || null); extra.push(node); return node; }
    function div(cls) { var d = document.createElement('div'); d.className = cls; return d; }
    el.classList.add('mx');
    var panes = el.querySelectorAll('.ns-coast'), coasts = el.querySelector('.ns-coasts'), top = el.querySelector('.ns-top');
    var F = sc.F = kit.frameOf(C, g), L = sc.L = kit.land(ci, g), idx = n - C.first, me = F.nodes[idx];
    if (cross) ctx.paint(ci); // the coast being left has to be on screen first

    // ---- layers over the pictures: under the lanterns, and (for the fog) over them
    var under = add(el, div('mx-layer'), top);
    function art(cv, parent) { cv.className = 'mx-art'; parent.appendChild(cv); return cv; }
    sc.midEl = art(sc.mid, under); sc.oldEl = art(sc.old, under);
    if (cross) sc.dimEl = art(sc.dim, under);
    var fx = sc.fx = mk(g.w * g.dpr, g.h * g.dpr); art(fx, under); sc.c = fx.getContext('2d'); sc.c.scale(g.dpr, g.dpr); sc.dirty = null;
    var over = add(el, div('mx-layer over'), top);
    sc.under = under; sc.over = over;

    // ---- the night just won
    var won = el.querySelector('.nc[data-n="' + n + '"]'), node = won.querySelector('.node');
    keep(won); keep(node);
    sc.won = won; sc.wonNode = node; sc.wonCls = won.getAttribute('class');
    sc.wonOld = sc.wonCls.replace(/\bwon\b|\bsel\b|\bnext\b/g, '') + ' next sel mx-unlit';
    sc.flash = add(node, document.createElement('i')); sc.flash.className = 'mx-flash';
    sc.stars = Array.prototype.map.call(won.querySelectorAll('.ms svg'), keep);
    sc.me = me;

    // ---- the header: the boat count and star count from before the win
    var boats = sc.boats = keepHtml(el.querySelector('.ns-top .boats')); keep(boats);
    sc.boatsNew = boats.textContent;
    var home = ctx.homeBoats - 1;
    sc.boatsOld = home + ' of ' + Story.FLEET + ' boats ' + (home === 1 ? 'is' : 'are') + ' home';
    var sb = sc.starB = el.querySelector('.ns-chips .chip b'); keepHtml(sb); keep(sb.parentNode);
    sc.starsNew = +sb.textContent; sc.starsOld = sc.starsNew - ctx.won(n);

    // ---- card and buttons wait below the screen
    sc.card = keep(el.querySelector('#ns-card')); sc.bar = keep(el.querySelector('.ns-bar'));
    sc.cardY = sc.card.offsetHeight * k + g.b + 24; sc.barY = sc.bar.offsetHeight * k + g.b + 40;
    sc.arrows = Array.prototype.map.call(el.querySelectorAll('.ns-arrow'), keep);

    // ---- the boat
    var sp = kit.spots(ci, g).filter(function (q) { return q.k === n; })[0];
    if (sp) {
      sc.spot = sp; sc.boatSp = boatSprite(kit, sp, g.dpr); sc.sea = seaPath(L, g, sp);
    }

    // ---- the road from this lantern to the next, and the stones that light on it
    var seg = L.lead + idx, pts = L.road.filter(function (q) { return q.seg === seg; });
    var after = L.road.filter(function (q) { return q.seg === seg + 1; })[0]; if (after) pts.push(after);
    sc.road = pts.length > 1 ? track(pts) : null;
    sc.stones = [];
    var run = 0, lastAt = -1e9, i;
    for (i = 1; i < L.road.length; i++) { // the same spacing the picture uses, so the lights land on their own places
      var q = L.road[i]; run += Math.hypot(q.x - L.road[i - 1].x, q.y - L.road[i - 1].y);
      if (q.seg > seg || run - lastAt < 15) continue;
      lastAt = run; if (q.seg === seg && q.x < g.w + 20) sc.stones.push({ x: q.x, y: q.y });
    }

    // ---- the next night, still locked, and Pip
    var nx = !finale && el.querySelector('.nc[data-n="' + ctx.next + '"]');
    if (nx) {
      keep(nx); sc.nx = nx; sc.nxNode = keep(nx.querySelector('.node')); sc.nxCls = nx.getAttribute('class');
      sc.nxOld = sc.nxCls.replace(/\bsel\b|\bnext\b/g, '') + ' lock';
      sc.lock = add(sc.nxNode, (function () { var s = document.createElement('span'); s.innerHTML = LOCK; return s.firstChild; })());
      var TF = kit.frameOf(kit.coasts[ctx.to], g); sc.nxAt = TF.nodes[ctx.next - kit.coasts[ctx.to].first];
      sc.pip = keep(nx.querySelector('.pip'));
      if (sc.pip) {
        var a = ctx.pipFrom, b = ctx.pipTo;
        sc.pipA = { x: me.x + a.x * k, y: me.y + a.y * k }; sc.pipB = { x: sc.nxAt.x + b.x * k, y: sc.nxAt.y + b.y * k };
      }
    }
    if (finale) { // Pip is there to welcome Nan, then slips away to leave the finished map
      var pipEl = document.createElement('span'); pipEl.className = 'pip'; pipEl.innerHTML = UI.ic('who-pip');
      pipEl.style.left = (23 + ctx.pipFrom.x - 19) + 'px'; pipEl.style.top = (23 + ctx.pipFrom.y - 19) + 'px';
      sc.pip = add(won, pipEl);
      sc.pipA = { x: me.x + ctx.pipFrom.x * k, y: me.y + ctx.pipFrom.y * k };
    }

    // ---- the Old Fog, if this coast has it hovering: from where it was before the win to where it is now
    var om = !cross && !finale && el.querySelector('.ns-coast[data-c="' + ci + '"] .ns-oldfog');
    if (om) {
      var was = kit.oldFogAt(ci, g, n), is = kit.oldFogAt(ci, g, ctx.next);
      if (was && is) { sc.drift = keep(om); sc.from = was; sc.is = is; om.style.zIndex = '1'; }
    }

    // ---- the lighthouse
    var lp = F.pt(C.light); sc.lamp = { x: lp.x, y: lp.y - g.T * 2.1 * 0.42 };
    if (cross || finale) { sc.beam = beamSprite(Math.max(g.w * 1.7, 900)); over.appendChild(sc.beam.cv); sc.beam.cv.style.left = '0'; sc.beam.cv.style.top = '0'; }

    if (cross) crossSetup(sc, keep, keepHtml, add, panes);
    if (finale) sc.lanterns = F.nodes.map(function (p, j) { var b = el.querySelector('.nc[data-n="' + (C.first + j) + '"]'), nd = b.querySelector('.node'); return { p: p, node: nd === node ? node : keep(nd) }; });

    // ---- one tap anywhere goes straight to the finished map; the tap stops here
    var shield = sc.shield = div('mx-catch'); el.appendChild(shield);
    ['pointerdown', 'pointerup', 'pointermove', 'pointercancel'].forEach(function (t) { shield.addEventListener(t, function (ev) { ev.stopPropagation(); }); });
    shield.addEventListener('click', function (ev) { ev.stopPropagation(); ev.preventDefault(); if (!sc.done) finish(sc); });
    sc.onResize = function () { finish(sc, true); };
    root.addEventListener('resize', sc.onResize);

    api.active = true; api.duration = sc.dur; api.kind = sc.kind;
    render(sc, 0);
    var prev = null;
    function frame(ts) {
      if (cur !== sc || sc.done || !sc.playing) return;
      if (!el.isConnected) { finish(sc, true); return; }
      var dt = prev === null ? 0 : Math.min(50, ts - prev); prev = ts;
      var t = sc.t + dt;
      sounds(sc, sc.t, t);
      if (t >= sc.dur) { finish(sc); return; }
      render(sc, t);
      sc.raf = root.requestAnimationFrame(frame);
    }
    sc.run = function () { root.cancelAnimationFrame(sc.raf); sc.playing = true; prev = null; sc.raf = root.requestAnimationFrame(frame); };
    sc.run();
  }

  // put the map back exactly as showNights built it
  function finish(sc, now) {
    if (sc.done) return;
    sc.done = true; sc.playing = false; root.cancelAnimationFrame(sc.raf);
    root.removeEventListener('resize', sc.onResize);
    sc.extra.forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
    sc.undo.reverse().forEach(function (f) { f(); });
    var el = sc.ctx.el;
    void el.offsetWidth; // apply the finished look before transitions come back
    el.classList.remove('mx'); if (!el.getAttribute('class')) el.removeAttribute('class');
    var shield = sc.shield, drop = function () { if (shield && shield.parentNode) shield.parentNode.removeChild(shield); };
    if (now) drop(); else setTimeout(drop, 300); // a quick second tap still lands on nothing
    if (cur === sc) { cur = null; api.active = false; }
  }

  // ---------- sound: only while really playing ----------
  var CUES = {
    night: [[110, 'mx-light'], [330, 'mx-star', 0], [470, 'mx-star', 1], [610, 'mx-star', 2], [500, 'mx-sail'], [1850, 'mx-home'], [950, 'mx-road'], [2430, 'mx-wake'], [2720, 'mx-card']],
    cross: [[110, 'mx-light'], [330, 'mx-star', 0], [470, 'mx-star', 1], [610, 'mx-star', 2], [400, 'mx-sail'], [1600, 'mx-home'], [1650, 'mx-sigh'], [2150, 'mx-lamp'], [3150, 'mx-slide'], [3600, 'mx-clear'], [5100, 'mx-coast'], [5650, 'mx-wake']],
    finale: [[110, 'mx-light'], [330, 'mx-star', 0], [470, 'mx-star', 1], [610, 'mx-star', 2], [400, 'mx-sail'], [2000, 'mx-home'], [2150, 'mx-turn'], [2250, 'win'], [4500, 'mx-card']]
  };
  function sounds(sc, a, b) {
    CUES[sc.kind].forEach(function (q) {
      if (q[0] < a || q[0] >= b) return;
      if (q[1] === 'mx-star' && q[2] >= sc.stars.length) return;
      LCA.play(q[1], q[2]);
    });
  }

  // ---------- drawing ----------
  // the effects canvas is cleared only where the last frame drew
  function mark(sc, x, y, r) {
    var d = sc.next;
    if (!d) sc.next = [x - r, y - r, x + r, y + r];
    else { d[0] = Math.min(d[0], x - r); d[1] = Math.min(d[1], y - r); d[2] = Math.max(d[2], x + r); d[3] = Math.max(d[3], y + r); }
  }
  function glowAt(sc, x, y, r, rgb, a) { if (a <= 0.01 || r <= 0.5) return; sc.kit.glow(sc.c, x, y, r, rgb, Math.min(1, a)); mark(sc, x, y, r); }
  function ring(sc, x, y, r, w, a, col) {
    if (a <= 0.01) return;
    var c = sc.c; c.globalAlpha = Math.min(1, a); c.strokeStyle = col || '#ffe6a6'; c.lineWidth = Math.max(0.5, w);
    c.beginPath(); c.arc(x, y, r, 0, 6.283); c.stroke(); c.globalAlpha = 1; mark(sc, x, y, r + w);
  }
  function twinkle(sc, x, y, r, a, col) {
    if (a <= 0.01 || r <= 0.3) return;
    var c = sc.c; c.globalAlpha = Math.min(1, a); c.fillStyle = col || '#fff6c8';
    c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill();
    c.globalAlpha = 1; mark(sc, x, y, r);
  }
  function burst(sc, x, y, u, count, reach, seed) { // sparks flying out, slowing and falling a little
    if (u <= 0 || u >= 1) return;
    for (var i = 0; i < count; i++) {
      var a = i * 6.283 / count + rnd(seed + i) * 0.5, d = reach * (0.55 + rnd(seed + i + 9) * 0.45) * out3(u);
      var px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.85 + 22 * u * u;
      glowAt(sc, px, py, 6 * (1 - u) + 2, '255,205,110', 0.7 * (1 - u));
      twinkle(sc, px, py, 8.5 * (1 - u * 0.75), 1 - u * u * u);
    }
  }
  function show(node, on) { node.style.visibility = on ? '' : 'hidden'; }
  function fade(node, a) { node.style.opacity = a >= 1 ? '1' : a.toFixed(3); node.style.visibility = a <= 0.001 ? 'hidden' : ''; }

  // the lantern just won: gathers, flares, turns gold and throws off stars
  function lightLantern(sc, t) {
    var k = sc.g.k, p = sc.me, lit = t >= 150;
    var cls = lit ? sc.wonCls : sc.wonOld; if (sc.won.getAttribute('class') !== cls) sc.won.setAttribute('class', cls);
    var big = 44 / (/\blong\b/.test(sc.wonCls) ? 44 : 34), sq = 1 - 0.14 * bump(ph(t, 0, 170));
    var scale = lit ? mix(big * 1.12, 1, back(ph(t, 150, 620), 2.6)) : sq;
    sc.wonNode.style.transform = t < 700 ? 'scale(' + scale.toFixed(3) + ')' : '';
    var f = ph(t, 90, 620), fa = t < 160 ? ph(t, 60, 160) : 1 - smooth(ph(t, 180, 620));
    sc.flash.style.opacity = fa.toFixed(3); sc.flash.style.transform = 'scale(' + (0.5 + 1.25 * out3(f)).toFixed(3) + ')';
    // light around it
    glowAt(sc, p.x, p.y, (30 + 62 * out3(ph(t, 100, 500))) * k, '255,196,96', t < 150 ? 0.5 * ph(t, 0, 150) : 0.9 * (1 - smooth(ph(t, 300, 1500))));
    var r1 = ph(t, 140, 760), r2 = ph(t, 260, 950);
    if (r1 > 0 && r1 < 1) ring(sc, p.x, p.y, (20 + 66 * out3(r1)) * k, 10 * (1 - r1) * k, 1 - r1 * r1, '#fff0bd');
    if (r2 > 0 && r2 < 1) ring(sc, p.x, p.y, (18 + 44 * out3(r2)) * k, 5 * (1 - r2) * k, 1 - r2, '#ffc562');
    burst(sc, p.x, p.y, ph(t, 140, 1000), 14, 66 * k, 3);
    sc.stars.forEach(function (s, i) {
      var u = ph(t, 300 + i * 140, 680 + i * 140), y = i === 1 ? 3 : 0;
      s.style.opacity = u > 0 ? '1' : '0';
      s.style.transform = u >= 1 ? '' : 'translateY(' + (y - 8 * bump(u)) + 'px) scale(' + (u > 0 ? back(u, 3.2) : 0).toFixed(3) + ') rotate(' + Math.round(-60 * (1 - out3(u))) + 'deg)';
    });
    var got = 0; for (var i = 0; i < sc.stars.length; i++) if (t >= 480 + i * 140 && sc.stars[i]) got++;
    var total = got >= sc.stars.length && t >= 500 ? sc.starsNew : sc.starsOld + Math.min(got, sc.starsNew - sc.starsOld);
    sc.starB.textContent = total;
    var pulse = 0; for (i = 0; i < sc.stars.length; i++) pulse = Math.max(pulse, bump(ph(t, 480 + i * 140, 660 + i * 140)));
    sc.starB.parentNode.style.transform = pulse > 0 ? 'scale(' + (1 + 0.1 * pulse).toFixed(3) + ')' : '';
  }

  // the boat comes in off the sea with a wake, settles at its mooring and the count ticks up
  function sailIn(sc, t, a, b, grand) {
    var moor = b - 60, up = t >= moor;
    sc.boats.textContent = up ? sc.boatsNew : sc.boatsOld;
    var bu = ph(t, moor, moor + 560);
    sc.boats.style.transformOrigin = 'left top';
    sc.boats.style.transform = bu > 0 && bu < 1 ? 'translateY(' + (3 * bump(bu * 1.6)).toFixed(1) + 'px) scale(' + (1 + (grand ? 0.28 : 0.16) * bump(Math.min(1, bu * 1.5))).toFixed(3) + ')' : '';
    sc.boats.style.color = up && bu < 1 ? '#ffd25a' : '';
    if (up) burst(sc, sc.g.l + 62, sc.boats.getBoundingClientRect().top + 8, ph(t, moor, moor + 700), 9, 58, 40);
    if (!sc.spot || t < a) return;
    var sp = sc.spot, T = sc.g.T, u = ph(t, a, b), e = 1 - Math.pow(1 - u, 2.2), p = sc.sea.at(e), al = ph(t, a, a + 260);
    var bob = Math.sin(t / 150) * (1.3 + 2.4 * (1 - smooth(ph(t, b, b + 900)))) * (0.4 + 0.6 * al), tilt = Math.sin(t / 190 + 1) * 0.05 + bump(ph(t, b - 200, b + 260)) * -0.1;
    var c = sc.c, i;
    // the wake: two trails of foam spreading astern, with a little churn between them
    var head = p.d, speed = 1 - ph(t, b - 350, b + 300), N = 14, step = T * 0.17, side, pts, j;
    if (speed > 0.02 && head > step) {
      pts = [];
      for (i = 0; i <= N; i++) {
        var d = Math.max(0, head - i * step), q = sc.sea.at(d / sc.sea.total), len = Math.hypot(q.dx, q.dy) || 1;
        pts.push({ x: q.x, y: q.y + sp.size * 0.11, nx: -q.dy / len, ny: q.dx / len * 0.6, w: sp.size * (0.2 + i * 0.045) });
        if (d <= 0) break;
      }
      c.lineCap = 'round';
      for (side = -1; side <= 1; side += 2) for (j = 1; j < pts.length; j++) {
        var m = pts[j - 1], o = pts[j], wa = 0.7 * (1 - j / (N + 1)) * speed * al;
        c.strokeStyle = 'rgba(214,240,255,' + wa.toFixed(3) + ')'; c.lineWidth = Math.max(1, sp.size * 0.1 * (1 - j / (N + 3)));
        c.beginPath(); c.moveTo(m.x + m.nx * m.w * side, m.y + m.ny * m.w * side); c.lineTo(o.x + o.nx * o.w * side, o.y + o.ny * o.w * side); c.stroke();
        mark(sc, o.x, o.y, o.w + 8);
      }
      for (j = 1; j < pts.length && j < 9; j++) {
        var f = rnd(j * 7 + Math.floor(t / 90)) - 0.5;
        glowAt(sc, pts[j].x + pts[j].nx * f * pts[j].w, pts[j].y + pts[j].ny * f * pts[j].w, sp.size * (0.2 - j * 0.014), '214,240,255', 0.6 * (1 - j / 10) * speed * al);
      }
    }
    var rip = ph(t, b - 120, b + 620);
    if (rip > 0 && rip < 1) { c.save(); c.translate(p.x, p.y + sp.size * 0.1); c.scale(1, 0.36); ring(sc, 0, 0, sp.size * (0.45 + 0.75 * out3(rip)), 5 * (1 - rip), 0.8 * (1 - rip), '#d6f0ff'); c.restore(); mark(sc, p.x, p.y, sp.size * 1.4); }
    var lx = p.x - sp.flip * sp.size * 0.42, ly = p.y - sp.size * 0.31 + bob;
    glowAt(sc, p.x, p.y + sp.size * 0.14, sp.size * (grand ? 1.5 : 0.8), '255,176,84', (grand ? 0.45 : 0.28) * al);
    var sprite = sc.boatSp;
    c.save(); c.globalAlpha = al; c.translate(p.x, p.y + bob); c.rotate(tilt * (1 - ph(t, b + 500, b + 1000))); c.drawImage(sprite.cv, -sprite.ox, -sprite.oy, sprite.w, sprite.h); c.restore();
    mark(sc, p.x, p.y, sp.size * 1.4);
    glowAt(sc, lx, ly, sp.size * (grand ? 1.1 : 0.62) * (1 + 0.25 * bump(ph(t, moor, moor + 500))), '255,214,130', (grand ? 0.95 : 0.8) * al);
  }

  // the light runs along the road from the lantern just won, waking each stone
  function roadRun(sc, t, a, b, gone) {
    if (!sc.road) return;
    var u = inOut(ph(t, a, b)), rest = 1 - gone;
    if (t < a || rest <= 0) return;
    var reach = u * sc.road.total, k = sc.g.k;
    sc.stones.forEach(function (s, i) {
      var d = (i + 0.5) / sc.stones.length * sc.road.total;
      if (d > reach) return;
      var fresh = 1 - clamp((reach - d) / (sc.road.total * 0.28) + ph(t, b, b + 300));
      glowAt(sc, s.x, s.y, (7 + 7 * fresh) * k, '255,214,130', (0.85 + 0.15 * fresh) * rest);
      twinkle(sc, s.x, s.y, (2.6 + 4 * fresh) * k, (0.5 + 0.5 * fresh) * rest, '#fff3c4');
    });
    var head = 1 - ph(t, b, b + 250);
    if (head > 0) {
      var p = sc.road.at(u);
      glowAt(sc, p.x, p.y, 30 * k, '255,190,90', 0.75 * head); glowAt(sc, p.x, p.y, 11 * k, '255,248,214', head);
      for (var i = 1; i < 6; i++) { var q = sc.road.at(Math.max(0, u - i * 0.035)); twinkle(sc, q.x + (rnd(i + Math.floor(t / 70)) - 0.5) * 16, q.y - rnd(i * 3 + Math.floor(t / 70)) * 12, (5 - i * 0.6) * k, head * (1 - i / 6)); }
    }
  }

  // Pip hops along the road beside the light
  function pipPlace(sc, x, y, sx, sy, a) {
    var el = sc.pip, k = sc.g.k, home = sc.kind === 'finale' ? sc.pipA : sc.pipB;
    el.style.animation = 'none';
    el.style.transform = 'translate(' + ((x - home.x) / k).toFixed(1) + 'px,' + ((y - home.y) / k).toFixed(1) + 'px) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';
    if (a !== undefined) fade(el, a);
  }
  function walk(sc, t, a, b) {
    if (!sc.pip) return;
    var u = ph(t, a, b), k = sc.g.k, from = sc.pipA, to = sc.pipB, x = from.x, y = from.y, sx = 1, sy = 1;
    if (u > 0) {
      var v = smooth(u), p = sc.road ? sc.road.at(v) : { x: mix(from.x, to.x, v), y: mix(from.y, to.y, v) };
      var join = smooth(ph(u, 0, 0.28)), part = smooth(ph(u, 0.66, 1));
      x = mix(mix(from.x, p.x, join), to.x, part); y = mix(mix(from.y, p.y - 24 * k, join), to.y, part);
      var hops = 5, h = (u * hops) % 1, air = u < 1 ? Math.sin(h * Math.PI) : 0, land = u < 1 ? Math.max(0, 1 - Math.min(h, 1 - h) * 7) : 0;
      y -= air * 11 * k; sx = 1 + 0.12 * land - 0.05 * air; sy = 1 - 0.14 * land + 0.08 * air;
    }
    var down = bump(ph(t, b, b + 260)), hop = bump(ph(t, b + 330, b + 640)); // lands, then a small cheer
    sx += 0.18 * down; sy -= 0.2 * down; y += 3 * down * k - 10 * hop * k;
    pipPlace(sc, x, y, sx, sy);
  }

  // the next lantern wakes: the padlock jumps off and its ring lights
  function wake(sc, t, at) {
    if (!sc.nx) return;
    var awake = t >= at, cls = awake ? sc.nxCls : sc.nxOld;
    if (sc.nx.getAttribute('class') !== cls) sc.nx.setAttribute('class', cls);
    var u = ph(t, at, at + 520), long_ = /\blong\b/.test(sc.nxCls), small = (long_ ? 44 : 34) / (long_ ? 48 : 44);
    sc.nxNode.style.transform = awake && u < 1 ? 'scale(' + mix(small, 1, back(u, 3.4)).toFixed(3) + ')' : !awake && t > at - 130 ? 'scale(' + (1 - 0.1 * ph(t, at - 130, at)).toFixed(3) + ')' : '';
    var fly = ph(t, at - 40, at + 560), lk = sc.lock;
    if (fly > 0) {
      lk.style.transform = 'translate(' + (16 * fly).toFixed(1) + 'px,' + (-46 * fly + 62 * fly * fly).toFixed(1) + 'px) rotate(' + Math.round(150 * fly) + 'deg) scale(' + (1 + 0.6 * bump(fly * 1.4)).toFixed(3) + ')';
      lk.style.opacity = (1 - ph(fly, 0.55, 1)).toFixed(3);
    } else { lk.style.transform = ''; lk.style.opacity = '1'; }
    var p = sc.nxAt, k = sc.g.k, r = ph(t, at, at + 640);
    if (awake) {
      glowAt(sc, p.x, p.y, (34 + 50 * out3(r)) * k, '255,196,96', 0.85 * (1 - smooth(ph(t, at + 200, at + 900))));
      if (r < 1) ring(sc, p.x, p.y, (22 + 46 * out3(r)) * k, 5 * (1 - r) * k, 1 - r);
      burst(sc, p.x, p.y, ph(t, at, at + 700), 10, 52 * k, 21);
    }
  }

  function cardIn(sc, t, a) {
    var u = ph(t, a, a + 480), k = sc.g.k, v = ph(t, a + 80, a + 520);
    sc.card.style.transform = 'translateY(' + (sc.cardY * (1 - back(u, 1.1))).toFixed(1) + 'px) scale(' + k + ')';
    show(sc.card, u > 0);
    sc.bar.style.transform = 'translateY(' + (sc.barY * (1 - back(v, 1.1))).toFixed(1) + 'px) scale(' + k + ')';
    show(sc.bar, v > 0);
    var al = ph(t, a + 200, a + 480);
    sc.arrows.forEach(function (q) { if (!q.hidden) fade(q, al); });
  }

  function beamAt(sc, x, y, ang, a, stretch) {
    var b = sc.beam.cv;
    fade(b, a);
    b.style.transform = 'translate(' + x.toFixed(1) + 'px,' + (y - sc.beam.h / 2).toFixed(1) + 'px) rotate(' + ang.toFixed(2) + 'deg) scale(' + (stretch || 1).toFixed(3) + ',1)';
  }

  // ---------- the crossing ----------
  function crossSetup(sc, keep, keepHtml, add, panes) {
    var g = sc.g, el = sc.ctx.el, kit = sc.kit, to = sc.ctx.to;
    sc.paneA = keep(panes[sc.ci]); sc.paneB = keep(panes[to]);
    sc.dots = Array.prototype.map.call(el.querySelectorAll('.ns-dots i'), keep);
    var h1 = sc.h1 = keepHtml(el.querySelector('#ns-name')); keep(h1);
    sc.nameB = h1.textContent; sc.nameA = root.LC.MAPS[sc.C.map].name;
    // the Old Fog at its old post, borrowing the map's own if there is one
    var at = kit.oldFogAt(sc.ci, g, sc.n) || { x: sc.me.x + 20, y: sc.me.y - 40, scale: 1, alpha: 1 };
    var own = el.querySelector('.ns-oldfog'), fog;
    if (own) { fog = own.cloneNode(true); fog.removeAttribute('id'); } else { fog = document.createElement('div'); fog.className = 'ns-oldfog mx-standin'; fog.innerHTML = UI.ic('enemy-oldfog'); fog.style.left = at.x + 'px'; fog.style.top = at.y + 'px'; }
    fog.style.zIndex = '1';
    add(sc.paneA, fog);
    var r = fog.getBoundingClientRect(), box = sc.paneA.getBoundingClientRect();
    // (the pane is still waiting off to one side; measuring both against it cancels that out)
    sc.oldFog = fog; sc.fogBase = { dx: at.x - (r.left + r.width / 2 - box.left), dy: at.y - (r.top + r.height / 2 - box.top), x: at.x, y: at.y, alpha: at.alpha === undefined ? 1 : at.alpha, size: own && r.width ? g.T * 3.6 * (at.scale || 1) / r.width : 1 };
    // fog banks over the new coast, in rows that overlap until nothing shows through
    var sprites = [fogSprite(kit, 11), fogSprite(kit, 71), fogSprite(kit, 131)], cols = 6, rows = 5, w = g.w / cols * 2.35, h = w * 0.67, i, j;
    sc.puffs = [];
    for (j = 0; j < rows; j++) for (i = 0; i <= cols; i++) {
      var n = j * 10 + i, cv = copy(sprites[n % 3]);
      var p = { el: cv, w: w, h: h, x: (i + (j % 2) * 0.45 - 0.2) * g.w / cols + (rnd(n) - 0.5) * 40, y: (j + 0.25) * g.h / rows + (rnd(n + 7) - 0.5) * 30, s: 0.92 + rnd(n + 3) * 0.35, seed: n };
      cv.className = 'mx-puff'; cv.style.width = w + 'px'; cv.style.height = h + 'px';
      sc.puffs.push(p);
    }
    sc.puffs.sort(function (a, b) { return a.y - b.y; }).forEach(function (p) { sc.over.appendChild(p.el); });
    sc.over.appendChild(sc.beam.cv); // the beam shines into the fog
    var hot = sc.hot = mk(240, 240); kit.glow(hot.getContext('2d'), 120, 120, 120, '255,206,120', 0.95); hot.className = 'mx-hot'; sc.over.appendChild(hot);
    // soft holes that eat the dim picture away behind the light
    var R = 74, st = sc.stamp = mk(R * 2, R * 2), c = st.getContext('2d'), gr = c.createRadialGradient(R, R, 0, R, R, R);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, R * 2, R * 2);
    sc.holes = [];
    for (var y = 0; y < g.h + 40; y += 52) for (var x = 0; x < g.w + 40; x += 48) {
      var hx = x + (rnd(x + y * 3) - 0.5) * 22, hy = y + (rnd(x * 3 + y) - 0.5) * 22;
      sc.holes.push({ x: hx, y: hy, at: hx + Math.abs(hy - g.h * 0.52) * 0.72 + rnd(x + y) * 36, r: R });
    }
    sc.holes.sort(function (a, b) { return a.at - b.at; });
    sc.cut = 0; sc.dimSrc = copy(sc.dim);
  }

  function erase(sc, front) {
    var c = sc.dim.getContext('2d'), d = sc.g.dpr, H = sc.holes;
    if (sc.cut && H[sc.cut - 1].at > front) { c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, sc.dim.width, sc.dim.height); c.drawImage(sc.dimSrc, 0, 0); sc.cut = 0; } // stepped backwards
    c.globalCompositeOperation = 'destination-out';
    while (sc.cut < H.length && H[sc.cut].at <= front) { var q = H[sc.cut++]; c.drawImage(sc.stamp, (q.x - q.r) * d, (q.y - q.r) * d, q.r * 2 * d, q.r * 2 * d); }
  }

  function crossing(sc, t) {
    var g = sc.g, W = g.w, H = g.h, k = g.k;
    // the Old Fog lets go: a happy little bounce, a last look, and off over the edge
    var f = sc.oldFog, b = sc.fogBase, hop = ph(t, 1500, 2050), go = ph(t, 2000, 3050), e = go * go * (1.6 - 0.6 * go);
    var tx = b.x > W / 2 ? W + 90 : -90, ty = Math.max(70, b.y - 24);
    var x = mix(b.x, tx, e) + Math.sin(t / 120) * 7 * bump(go), y = mix(b.y, ty, e) - 18 * bump(hop) - 40 * bump(go) + Math.sin(t / 260) * 2.5;
    var s = b.size * (1 - 0.55 * e), sx = s * (1 + 0.14 * bump(ph(t, 1850, 2150)) - 0.08 * bump(hop)), sy = s * (1 - 0.12 * bump(ph(t, 1850, 2150)) + 0.12 * bump(hop));
    f.style.translate = (b.dx + x - b.x).toFixed(1) + 'px ' + (b.dy + y - b.y).toFixed(1) + 'px';
    f.style.rotate = (Math.sin(t / 200) * 6 * go).toFixed(1) + 'deg'; f.style.scale = sx.toFixed(3) + ' ' + sy.toFixed(3);
    fade(f, b.alpha * (1 - ph(go, 0.7, 1)));
    if (sc.emb) fade(sc.emb, ph(t, 2800, 3000));
    if (hop > 0 && go < 0.5) for (var h = 0; h < 3; h++) { var u = ph(t, 1600 + h * 130, 2350 + h * 130); if (u > 0 && u < 1) twinkle(sc, b.x - 26 + h * 26, b.y - 22 - 26 * u, 6 * bump(u), bump(u), '#dbe8ff'); }
    // the slide east to the next coast
    var sl = inOut(ph(t, 3050, 4000)), ax = -sl * W, bx = (1 - sl) * W;
    var shift = function (x) { return Math.abs(x) < 0.5 ? 'none' : 'translateX(' + x.toFixed(1) + 'px)'; };
    sc.paneA.style.cssText = 'opacity:1;visibility:' + (sl < 1 ? 'visible' : 'hidden') + ';transform:' + shift(ax) + ';transition:none';
    sc.paneB.style.cssText = 'opacity:1;visibility:' + (sl > 0 ? 'visible' : 'hidden') + ';transform:' + shift(bx) + ';transition:none';
    sc.midEl.style.transform = sc.oldEl.style.transform = 'translateX(' + ax.toFixed(1) + 'px)';
    fade(sc.midEl, sl < 1 ? 1 - ph(t, 2900, 3040) : 0);
    // the lamp swells, and its beam comes round across the water
    var lx = sc.lamp.x + ax, ly = sc.lamp.y, swell = smooth(ph(t, 1900, 2600));
    var on = swell * (1 - ph(t, 5250, 5850));
    glowAt(sc, lx, ly, g.T * (1.2 + 3.4 * swell) * (1 + 0.06 * Math.sin(t / 90)), '255,214,130', 0.85 * on);
    glowAt(sc, lx, ly, g.T * (0.5 + 0.8 * swell), '255,250,225', on);
    // how far the light has pushed the fog, left to right
    var fp = smooth(ph(t, 3550, 5400)), front = mix(-60, W * 1.45, fp);
    var sweep = inOut(ph(t, 2150, 3200));
    var aimX = Math.max(W * 0.12, lx + W * 0.22, front), aimY = H * 0.56 + Math.sin(t / 210) * H * 0.1 * bump(ph(t, 3600, 5350));
    var aim = Math.atan2(aimY - ly, aimX - lx) * 180 / Math.PI, follow = smooth(ph(t, 3100, 3650));
    var ang = mix(mix(172, 8, sweep), aim, follow);
    beamAt(sc, lx, ly, ang, ph(t, 2100, 2450) * (1 - ph(t, 5250, 5800)), 1 + 0.08 * Math.sin(t / 130));
    var bite = bump(ph(t, 3600, 5500)) > 0 ? ph(t, 3600, 3950) * (1 - ph(t, 5150, 5450)) : 0;
    fade(sc.hot, bite);
    if (bite > 0) sc.hot.style.transform = 'translate(' + (aimX - 120).toFixed(1) + 'px,' + (aimY - 120).toFixed(1) + 'px) scale(' + (1.25 + 0.12 * Math.sin(t / 80)).toFixed(3) + ')';
    // the dim picture and the banks
    sc.dimEl.style.transform = 'translateX(' + bx.toFixed(1) + 'px)';
    fade(sc.dimEl, sl > 0 ? 1 - ph(t, 5350, 5650) : 0);
    erase(sc, front - 40);
    sc.puffs.forEach(function (p) {
      var side = p.y < H * 0.52 ? -1 : 1, reach = p.x + Math.abs(p.y - H * 0.52) * 0.72, push = Math.max(0, front - reach + 90), u = clamp(push / (W * 0.62));
      var drift = Math.sin(t / 700 + p.seed) * 9;
      var px = p.x + bx + drift + push * 0.5;
      var py = p.y + Math.sin(t / 900 + p.seed * 2) * 4 + side * H * 0.5 * (1 - (1 - u) * (1 - u));
      var sc_ = p.s * (1 + 0.22 * bump(u * 1.3) - 0.3 * u), al = (1 - smooth(ph(u, 0.42, 1))) * (sl > 0 ? 1 : 0);
      fade(p.el, al);
      if (al > 0) p.el.style.transform = 'translate(' + (px - p.w / 2).toFixed(1) + 'px,' + (py - p.h / 2).toFixed(1) + 'px) rotate(' + (side * 38 * u).toFixed(1) + 'deg) scale(' + sc_.toFixed(3) + ')';
    });
    // motes of light where the beam is cutting
    var cut = bump(ph(t, 3550, 5400));
    if (cut > 0) for (var i = 0; i < 22; i++) {
      var yy = H * (0.14 + rnd(i + 5) * 0.72), xx = front - 90 + rnd(i) * 110 - Math.abs(yy - H * 0.52) * 0.34, tw = (t / 320 + rnd(i + 9)) % 1;
      twinkle(sc, xx, yy - tw * 24, (3 + 4 * rnd(i + 2)) * k, cut * bump(tw));
    }
    // header: the old name leaves, the new one writes itself in
    var h1 = sc.h1;
    if (t < 3400) { if (h1.textContent !== sc.nameA || h1.firstElementChild) h1.textContent = sc.nameA; h1.style.opacity = (1 - ph(t, 3100, 3400)).toFixed(3); }
    else {
      h1.style.opacity = '1';
      if (!h1.firstElementChild) h1.innerHTML = sc.nameB.split('').map(function (ch) { return '<span class="mx-ch">' + (ch === ' ' ? '&nbsp;' : ch) + '</span>'; }).join('');
      Array.prototype.forEach.call(h1.children, function (ch, i) {
        var u = ph(t, 4850 + i * 55, 5150 + i * 55);
        ch.style.opacity = u.toFixed(3); ch.style.transform = 'translateY(' + (10 * (1 - back(u, 2.4))).toFixed(1) + 'px) scale(' + (1 + 0.45 * bump(u)).toFixed(3) + ')';
        ch.style.color = u > 0 && u < 1 ? '#fff8dc' : '';
      });
      twinkle(sc, g.l + 8 + 190 * ph(t, 4850, 5700), g.t + 12, 11 * bump(ph(t, 4850, 5700)), bump(ph(t, 4850, 5700)));
    }
    sc.dots.forEach(function (d, i) { d.className = i === (sl < 0.5 ? sc.ci : sc.ctx.to) ? 'on' : ''; });
    // Pip comes over to the new coast
    if (sc.pip) {
      var a = ph(t, 5050, 5750), fromX = -40, fromY = sc.pipB.y + 30;
      var v = out3(a), hops = 4, air = a < 1 ? Math.abs(Math.sin(a * hops * Math.PI)) : 0, down = bump(ph(t, 5750, 6000));
      pipPlace(sc, mix(fromX, sc.pipB.x, v), mix(fromY, sc.pipB.y, v) - air * 16 * k + 3 * down, 1 + 0.18 * down - 0.04 * air, 1 - 0.2 * down + 0.06 * air, a > 0 ? 1 : 0);
    }
  }

  // ---------- the last night ----------
  var SHELLS = [['255,205,100', '#fff1b8'], ['255,140,120', '#ffd0c4'], ['130,230,210', '#d4fff5']];
  function firework(sc, x, y, u, reach, seed) {
    var col = SHELLS[seed % 3], c = sc.c, i, fadeOut = 1 - u * u * u;
    glowAt(sc, x, y, reach * (0.6 + out3(u)), col[0], 0.6 * (1 - u));
    for (i = 0; i < 22; i++) {
      var a = i * 6.283 / 22 + rnd(seed + i) * 0.2, r = reach * (i % 2 ? 1 : 0.68) * out3(u), tail = reach * (i % 2 ? 1 : 0.68) * out3(Math.max(0, u - 0.14));
      var fall = 30 * u * u, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r + fall;
      c.strokeStyle = 'rgba(' + col[0] + ',' + (0.9 * fadeOut).toFixed(3) + ')'; c.lineWidth = 2.6 * (1 - u) + 0.6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x + Math.cos(a) * tail, y + Math.sin(a) * tail + fall * 0.6); c.lineTo(px, py); c.stroke();
      twinkle(sc, px, py, 6 * (1 - u * 0.7), fadeOut, col[1]);
    }
  }
  function finaleShow(sc, t) {
    var g = sc.g, W = g.w, k = g.k, H = g.h;
    // every lantern on the coast answers in turn
    sc.lanterns.forEach(function (q, i) {
      var at = 2150 + i * 160, u = ph(t, at, at + 560), big = bump(ph(t, 3850, 4400));
      var s = 1 + 0.34 * bump(u) + 0.14 * big;
      if (t >= at - 20) q.node.style.transform = s > 1.001 ? 'scale(' + s.toFixed(3) + ')' : '';
      else if (q.node !== sc.wonNode) q.node.style.transform = '';
      glowAt(sc, q.p.x, q.p.y, (30 + 30 * bump(u)) * k, '255,196,96', Math.max(0.8 * bump(u), 0.6 * big));
      if (u > 0 && u < 1) ring(sc, q.p.x, q.p.y, (18 + 34 * out3(u)) * k, 4 * (1 - u) * k, 1 - u);
    });
    // the lighthouse turns once
    var turn = inOut(ph(t, 2300, 4300)), on = ph(t, 1900, 2350) * (1 - ph(t, 4300, 4750));
    glowAt(sc, sc.lamp.x, sc.lamp.y, g.T * 3.6 * on, '255,214,130', 0.85 * on);
    glowAt(sc, sc.lamp.x, sc.lamp.y, g.T * 1.1 * on, '255,250,225', on);
    beamAt(sc, sc.lamp.x, sc.lamp.y, 180 - 360 * turn, on);
    // lanterns of fire over the water
    [[0.2, 0.3, 2500], [0.52, 0.22, 2900], [0.74, 0.4, 3300], [0.36, 0.34, 3650], [0.62, 0.28, 3900], [0.14, 0.5, 4050]].forEach(function (q, i) {
      var rise = ph(t, q[2] - 380, q[2]), x = W * q[0], y = H * q[1];
      if (rise > 0 && rise < 1) { var yy = mix(H * q[1] + 110, y, out3(rise)); glowAt(sc, x, yy, 9, '255,214,130', 0.9); twinkle(sc, x, yy, 6, 1); }
      var u = ph(t, q[2], q[2] + 950);
      if (u > 0 && u < 1) firework(sc, x, y, u, (66 + 18 * (i % 3)) * k, i);
    });
    if (sc.pip) {
      var y0 = sc.pipA.y, hop = 0;
      [2000, 2350, 2700, 4000].forEach(function (a) { hop += bump(ph(t, a, a + 320)); });
      pipPlace(sc, sc.pipA.x, y0 - 14 * hop * k, 1 - 0.05 * hop, 1 + 0.08 * hop, 1 - ph(t, 4700, 5100));
    }
  }

  // ---------- one frame ----------
  function render(sc, t) {
    sc.t = t; api.t = t;
    var c = sc.c, d = sc.dirty;
    if (d) c.clearRect(d[0] - 2, d[1] - 2, d[2] - d[0] + 4, d[3] - d[1] + 4);
    sc.next = null;
    lightLantern(sc, t);
    if (sc.kind === 'night') {
      fade(sc.oldEl, 1 - smooth(ph(t, 2330, 2900)));
      fade(sc.midEl, 1 - ph(t, 2950, 3150));
      roadRun(sc, t, 900, 2350, ph(t, 2500, 2900));
      sailIn(sc, t, 480, 1900);
      wake(sc, t, 2430);
      walk(sc, t, 1000, 2420);
      if (sc.nx) sc.nx.style.zIndex = t < 2900 ? '2' : ''; // Pip passes over the lanterns, not under them
      cardIn(sc, t, 2660);
      if (sc.drift) {
        var u = smooth(ph(t, 1400, 2900)), w = sc.from, z = sc.is;
        sc.drift.style.translate = ((w.x - z.x) * (1 - u)).toFixed(1) + 'px ' + ((w.y - z.y) * (1 - u)).toFixed(1) + 'px';
        sc.drift.style.scale = mix((w.scale || 1) / (z.scale || 1), 1, u).toFixed(3);
        sc.drift.style.opacity = mix(w.alpha === undefined ? 1 : w.alpha, z.alpha === undefined ? 1 : z.alpha, u).toFixed(2);
      }
    } else if (sc.kind === 'cross') {
      fade(sc.oldEl, 1 - smooth(ph(t, 1500, 2300)));
      crossing(sc, t);
      if (t < 3300) roadRun(sc, t, 1200, 2300, ph(t, 2900, 3050));
      if (t < 3050) sailIn(sc, t, 380, 1650); else { sc.boats.textContent = sc.boatsNew; sc.boats.style.transform = sc.boats.style.color = ''; }
      wake(sc, t, 5750);
      if (sc.nx) sc.nx.style.zIndex = t > 5400 ? '2' : ''; // still under the fog until it has cleared
      cardIn(sc, t, 5820);
    } else {
      fade(sc.oldEl, 1 - smooth(ph(t, 2000, 3200)));
      fade(sc.midEl, 1 - ph(t, 4900, 5150));
      sailIn(sc, t, 400, 2050, true);
      finaleShow(sc, t);
      cardIn(sc, t, 4520);
    }
    sc.dirty = sc.next;
  }

  var api = UI.mapScene = {
    active: false, t: 0, duration: 0, kind: '',
    prepare: prepare,
    // hold the scene at one moment (for filming and tests)
    seek: function (ms) { if (!cur) return false; cur.playing = false; render(cur, Math.max(0, Math.min(cur.dur, ms))); return true; },
    play: function () { if (cur) cur.run(); },
    skip: function () { if (cur) finish(cur); }
  };
})(window);
