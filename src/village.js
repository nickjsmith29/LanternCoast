/* Lantern Coast - the Village: a painted harbour at night. The five buildings stand along the lane with the lighthouse at
   the end; tapping one brings it up on the card below, and rebuilding it happens before your eyes. */
(function (root) {
  'use strict';
  var performance = root.LCHold.clock, setTimeout = root.LCHold.after, clearTimeout = root.LCHold.clear; // stands still while the game can't be seen (hold.js)
  var LC = root.LC, LCS = root.LCS, LCA = root.LCA, UI = root.LCUI, Camp = UI.camp, App = root.App, Story = root.LCStory;
  var ic = UI.ic;
  function $(id) { return document.getElementById(id); }
  var ORDER = ['chapel', 'netloft', 'lamp', 'seawall', 'shipwright'];
  var PITCH = {
    chapel: 'Rebuild it and pick one (you can switch for free): your Bell Buoys cost 20% less, or your Storm Bell recharges 8 seconds faster.',
    netloft: 'Rebuild it and pick one (you can switch for free): you start with 30 extra shells on most nights, or you can move two towers each tide.',
    lamp: 'Rebuild it and pick one (you can switch for free): your Burst recharges 1 second faster, or your Lamp Posts speed towers up a little more: 22%, not 20%.',
    seawall: 'Rebuild it and pick one (you can switch for free): you start each night with 5 extra lives, or rewinding outside Storm Tide gives you 100 shells, not 50.',
    shipwright: 'Rebuild it and pick one (you can switch for free): your towers on docks and rocks shoot 15% farther, or you sell towers for 80% of their cost.'
  };
  // where the windows are on each rebuilt drawing (in its 96px box): x, y, width, height, round
  var WINDOWS = {
    chapel: [[15, 66, 11, 13], [29, 44, 12, 12, 1], [63, 46, 10, 10, 1]],
    netloft: [[29.4, 43.8, 18.6, 15.8]],
    lamp: [[18, 65, 17, 15], [32.5, 41.5, 13, 13, 1], [74, 58, 16, 20]],
    seawall: [[19, 39, 10, 11], [67, 21, 10, 10]],
    shipwright: [[64.9, 45.1, 12.2, 9.4], [62, 63.9, 18.8, 24.4]]
  };
  var BUILD_MS = 1800;

  // ---------- small helpers ----------
  function villagerOf(id) {
    var found = null;
    Object.keys(Story.VILLAGERS).forEach(function (n) { var v = Story.VILLAGERS[n]; if (v.building === id && Camp.won(+n)) found = v; });
    return found;
  }
  function owned() { return ORDER.filter(function (id) { return !!LCS.data.upgrades[id]; }).length; }
  function countLine(k) { return k >= 5 ? 'All five buildings are rebuilt' : k + ' of 5 buildings ' + (k === 1 ? 'is' : 'are') + ' rebuilt'; }
  function pearls(n) { return n + (n === 1 ? ' pearl' : ' pearls'); }
  function reduced() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  // The free edition: whether an upgrade does anything before the full game (the sim's rules say, not a list here)
  function freeOnly() { return !!(root.LCE && LCE.demo && !LCE.owned()); }
  function helps(key) { return !freeOnly() || LC.perkHelps(key, LCE.freeNights); }
  function perkKey(id, p) { return id === 'lamp' ? (p === 'a' ? 'lampA' : 'lampB') : (p === 'a' ? id : id + 'B'); }
  function useful(id) { return helps(perkKey(id, 'a')) || helps(perkKey(id, 'b')); }
  // said on a building that is still to be rebuilt, when one or both of its perks are no use yet
  function idleNote(id) {
    var a = helps(perkKey(id, 'a')), b = helps(perkKey(id, 'b'));
    if (a && b) return '';
    return '<span class="vc-full">' + (!a && !b ? 'Both of these only help in the full game.' : 'The ' + (a ? 'second' : 'first') + ' one only helps in the full game.') + '</span>';
  }
  // the first building you can pay for, else the cheapest one left, else the lighthouse; only ones that do something
  function firstPick() {
    var d = LCS.data, left = ORDER.filter(function (id) { return !d.upgrades[id] && useful(id); });
    var can = left.filter(function (id) { return d.pearls >= LC.UPGRADES[id].cost; })[0];
    return can || left.sort(function (a, b) { return LC.UPGRADES[a].cost - LC.UPGRADES[b].cost || ORDER.indexOf(a) - ORDER.indexOf(b); })[0] || 'light';
  }

  // ---------- where everything stands ----------
  // The scene is laid out in its own pixels (W x H) and scaled up as a whole on big screens.
  function layout() {
    var g = UI.mapKit.geom(), k = Math.max(1, Math.min(1.9, g.w / 844, g.h / 390));
    var o = { k: k, w: g.w / k, h: g.h / k, dpr: g.dpr, key: g.key };
    o.l = Math.max(10, g.l / k); o.r = Math.max(10, g.r / k); o.t = Math.max(8, g.t / k); o.b = Math.max(9, g.b / k);
    o.cardH = 112;
    o.cardTop = o.h - o.b - o.cardH;
    var spare = Math.max(0, o.h - 410); // a tall window has room to spare: bigger buildings, standing a little higher
    o.base = Math.round(o.cardTop - 53 - spare * 0.22); // the ground the buildings stand on; their names and prices hang below
    var usable = o.w - o.l - o.r, lw = Math.max(106, Math.min(132, usable * 0.16)), col = (usable - lw) / 5;
    o.s = Math.round(Math.max(90, Math.min(114 + spare * 0.2, col * 0.95, o.base - o.t - 74)));
    var lift = [0, 16, 2, 20, 4];
    o.spots = ORDER.map(function (id, i) { return { id: id, x: Math.round(o.l + col * (i + 0.5) - 3), y: o.base - lift[i] }; });
    var ls = Math.round(Math.max(124, Math.min(176 + spare * 0.3, o.base - o.t - 30, lw * 1.36 + spare * 0.3)));
    o.light = { x: Math.round(o.w - o.r - lw / 2), y: o.base - 2, s: ls };
    o.col = col;
    o.shore = o.base - Math.round(o.s * 0.66);
    return o;
  }

  // ---------- the painting behind it all ----------
  var art = null; // { key, cv } while the village is open
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function rnd(i) { var s = Math.sin(i * 91.7 + 17.3) * 43758.5453; return s - Math.floor(s); }
  function shoreAt(o, x) {
    var y = o.shore + 9 * Math.sin(x / 71 + 0.6) + 5 * Math.sin(x / 29);
    var near = o.spots[3].x, d = Math.abs(x - near) / (o.col * 0.9); // the water comes right up behind the sea wall
    if (d < 1) y += 20 * (1 - d * d);
    return y;
  }
  // the lane: from off the left edge, past every door, to the lighthouse
  function lane(o) {
    var pts = [{ x: -40, y: o.base + 20 }].concat(o.spots.map(function (p) { return { x: p.x, y: p.y + 9 }; }), [{ x: o.light.x - 8, y: o.light.y + 6 }, { x: o.light.x + 4, y: o.light.y - 2 }]);
    var out = [], i, k;
    for (i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1], n = Math.max(2, Math.ceil(Math.abs(b.x - a.x) / 5));
      for (k = 0; k < n; k++) { var t = k / n, e = (1 - Math.cos(t * Math.PI)) / 2; out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * e }); }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  // something to look at in the first frame: flat sea, ground and lane
  function sketch(cv, o) {
    var c = cv.getContext('2d'), x, s = o.dpr * o.k;
    c.setTransform(s, 0, 0, s, 0, 0);
    c.fillStyle = '#163a66'; c.fillRect(0, 0, o.w, o.h);
    c.fillStyle = '#2f5f55'; c.beginPath(); c.moveTo(0, o.h);
    for (x = 0; x <= o.w + 12; x += 12) c.lineTo(x, shoreAt(o, x) + 8);
    c.lineTo(o.w, o.h); c.fill();
    c.strokeStyle = '#8a7256'; c.lineWidth = 22; c.lineCap = c.lineJoin = 'round'; c.beginPath();
    lane(o).forEach(function (p, i) { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); c.stroke();
  }
  function posts(o) { // lamp posts along the lane, in the gaps
    var out = [], i;
    for (i = 0; i < o.spots.length - 1; i++) {
      var a = o.spots[i], b = o.spots[i + 1];
      if (i % 2 === 1) out.push({ x: (a.x + b.x) / 2 + 6, y: (a.y + b.y) / 2 + 34 });
    }
    out.push({ x: 8 + o.l, y: o.base + 34 });
    return out;
  }
  function paintJobs(o, out) {
    var kit = UI.mapKit, s = o.dpr * o.k, T = 34, cols = Math.ceil(o.w / T), nrows = Math.ceil(o.h / T), rows = [], r, c;
    for (r = 0; r < nrows; r++) {
      var line = '';
      for (c = 0; c < cols; c++) {
        var x = (c + 0.5) * T, y = (r + 0.5) * T, sh = shoreAt(o, x), ch;
        if (y < sh - T * 2.6) ch = 'D'; else if (y < sh - 4) ch = 'W'; else if (y < sh + T * 0.55) ch = 'S';
        else {
          var clear = y > o.cardTop - 8 || o.spots.some(function (p) { return Math.abs(p.x - x) < o.s * 0.52 && y < p.y + 40; }) || Math.abs(o.light.x - x) < o.light.s * 0.4;
          ch = clear || rnd(c * 13 + r * 5) < 0.25 ? 'L' : 'G';
        }
        if (ch === 'W' && y < sh - T && rnd(c * 31 + r * 7) < 0.035) ch = 'R';
        line += ch;
      }
      rows.push(line);
    }
    var P = root.LCTerrain.paintSteps({ map: 'harbor', rows: rows, route: lane(o).map(function (p) { return { x: p.x / T, y: p.y / T }; }), T: T, dpr: s, w: o.w, h: o.h, staged: true });
    var jobs = P.jobs.slice();
    jobs.push(function () {
      var cv = out, g = cv.getContext('2d'), spr = root.LCArt.img, i, lp = o.light, W = o.w, H = o.h;
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(P.canvas, 0, 0, cv.width, cv.height);
      P.canvas.width = P.canvas.height = 0;
      g.setTransform(s, 0, 0, s, 0, 0);
      function blob(x, y, rx, ry, col) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.283); g.fill(); }
      // the fleet that is home rides at anchor: the more nights won, the fuller the harbour
      var home = [], n, slots = [], col, row;
      for (n = 1; n <= Camp.last(); n++) if (Camp.won(n)) home.push(n);
      for (row = 0; row < 3; row++) for (col = 0; col < 14; col++) {
        var bx = 26 + col * (W - 52) / 13 + (row % 2) * 26 + (rnd(row * 20 + col) - 0.5) * 18, by = o.t + 66 + row * 27 + (rnd(col * 3 + row) - 0.35) * 24;
        if (by > shoreAt(o, bx) - 14 || bx > lp.x - lp.s * 0.42 || (by < o.t + 62 && bx < o.l + 280)) continue;
        if (o.spots.some(function (p) { return Math.abs(p.x - bx) < o.s * 0.5 + 10 && by > p.y - o.s - 2; })) continue; // never peeping out from behind a roof
        slots.push({ x: bx, y: by, r: rnd(row * 57 + col * 11 + 2) });
      }
      slots.sort(function (a, b) { return a.r - b.r; });
      var fleet = slots.slice(0, Math.min(home.length, 18)).map(function (p, i2) { return { x: p.x, y: p.y, n: home[home.length - 1 - i2] }; });
      // moonlight lying on the water
      var moonX = W * 0.56;
      for (i = 0; i < 16; i++) { var my = o.t + 40 + i * 6.5, mw = 10 + rnd(i) * 26 + i * 1.6; if (my < shoreAt(o, moonX) - 10) blob(moonX + (rnd(i + 9) - 0.5) * 22, my, mw / 2, 1.3, 'rgba(214,232,255,' + (0.34 - i * 0.012) + ')'); }
      fleet.sort(function (a, b) { return a.y - b.y; }).forEach(function (b) { kit.boat(g, b.x, b.y, b.n === 28 ? 34 : 26, b.x < W / 2 ? 1 : -1, b.n); });
      // the lighthouse's rock
      blob(lp.x + 6, lp.y + 5, lp.s * 0.5, lp.s * 0.13, 'rgba(4,10,30,0.45)');
      blob(lp.x, lp.y - 3, lp.s * 0.44, lp.s * 0.12, '#3f4a70'); blob(lp.x - 8, lp.y - 8, lp.s * 0.32, lp.s * 0.08, '#6a759c');
      // blue dusk, with holes where the lamps are
      var night = mk(W / 2, H / 2), m = night.getContext('2d');
      m.scale(0.5, 0.5); m.fillStyle = 'rgba(6,11,40,0.5)'; m.fillRect(0, 0, W, H);
      m.globalCompositeOperation = 'destination-out';
      o.spots.forEach(function (p) { kit.glow(m, p.x, p.y - o.s * 0.3, o.s * 0.95, '255,255,255', 0.7); });
      kit.glow(m, lp.x, lp.y - lp.s * 0.5, lp.s * 1.05, '255,255,255', 0.9);
      posts(o).forEach(function (p) { kit.glow(m, p.x, p.y - 20, 62, '255,255,255', 0.85); });
      fleet.forEach(function (b) { kit.glow(m, b.x, b.y - 8, 30, '255,255,255', 0.65); });
      g.drawImage(night, 0, 0, W, H); night.width = night.height = 0;
      posts(o).forEach(function (p) {
        blob(p.x, p.y, 11, 3.5, 'rgba(4,10,30,0.5)');
        if (spr['decor-lamp']) g.drawImage(spr['decor-lamp'], p.x - 22, p.y - 40, 44, 44);
      });
      g.globalCompositeOperation = 'lighter';
      posts(o).forEach(function (p) { kit.glow(g, p.x, p.y - 28, 30, '255,200,110', 0.45); kit.glow(g, p.x, p.y, 34, '255,170,80', 0.2); });
      fleet.forEach(function (b) { kit.glow(g, b.x - (b.x < W / 2 ? 1 : -1) * 11, b.y - 8, 13, '255,210,120', 0.75); kit.glow(g, b.x, b.y + 5, 15, '255,170,80', 0.22); });
      kit.glow(g, lp.x, lp.y - lp.s * 0.7, lp.s * 0.7, '255,205,120', 0.34);
      g.globalCompositeOperation = 'source-over';
      for (i = 0; i < 46; i++) { var sx = rnd(i * 3 + 5) * W, sy = 6 + rnd(i * 7 + 1) * (o.shore - 40); g.fillStyle = 'rgba(226,240,255,' + (0.25 + rnd(i) * 0.45) + ')'; g.fillRect(sx, sy, 1.4, 1.4); }
      var tg = g.createLinearGradient(0, 0, 0, o.t + 82); tg.addColorStop(0, 'rgba(4,8,26,0.82)'); tg.addColorStop(1, 'rgba(4,8,26,0)'); g.fillStyle = tg; g.fillRect(0, 0, W, o.t + 82);
      var bg = g.createLinearGradient(0, o.cardTop - 20, 0, H); bg.addColorStop(0, 'rgba(4,8,26,0)'); bg.addColorStop(1, 'rgba(4,8,26,0.62)'); g.fillStyle = bg; g.fillRect(0, o.cardTop - 20, W, H - o.cardTop + 20);
      var vg = g.createRadialGradient(W / 2, H * 0.45, H * 0.5, W / 2, H * 0.45, W * 0.66); vg.addColorStop(0, 'rgba(3,6,20,0)'); vg.addColorStop(1, 'rgba(3,6,20,0.5)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    });
    return jobs;
  }
  // show the sketch at once, paint the real thing a piece at a time, then fade it in
  function paint(el, o) {
    var under = el.querySelector('.vg-sketch'), over = el.querySelector('.vg-art'), s = o.dpr * o.k;
    under.width = over.width = Math.round(o.w * s); under.height = over.height = Math.round(o.h * s);
    sketch(under, o);
    var token = art = { key: o.key, cvs: [under, over] };
    var jobs = paintJobs(o, over);
    function step() {
      if (art !== token || !el.parentNode) return;
      var t0 = root.performance.now(); // a painting budget: real time
      do { jobs.shift()(); } while (jobs.length && root.performance.now() - t0 < (document.querySelector('.vl.on:not(.gone)') ? 60 : 12)); // bigger pieces while the veil hides it anyway
      if (jobs.length) setTimeout(step, 0);
      else { over.classList.add('in'); el.setAttribute('data-painted', '1'); }
    }
    setTimeout(step, 0);
  }

  // ---------- the screen ----------
  var cur = null; // the open village: { el, o, back, sel, panel, openedAt, anim }
  function drawing(id, own) { return 'map-' + id + (own ? '' : '-old'); }
  function smokeHtml(id) { return id === 'lamp' ? '<i class="vs-smoke" style="left:66%;top:22%"><b></b><b></b><b></b></i>' : ''; }
  function coversHtml(id) {
    return WINDOWS[id].map(function (w) { return '<i class="vs-win" style="left:' + (w[0] / 0.96) + '%;top:' + (w[1] / 0.96) + '%;width:' + (w[2] / 0.96) + '%;height:' + (w[3] / 0.96) + '%;border-radius:' + (w[4] ? '50%' : w[3] > 24 ? '46% 46% 12% 12%' : '14%') + '"></i>'; }).join('');
  }
  function priceHtml(id) {
    var u = LC.UPGRADES[id];
    return LCS.data.upgrades[id] ? '' : '<span class="vs-price' + (LCS.data.pearls >= u.cost ? ' can' : '') + '">' + ic('ui-pearl', 'pearl') + u.cost + '</span>';
  }
  function spotHtml(p, o) {
    var id = p.id, u = LC.UPGRADES[id], v = villagerOf(id), s = o.s;
    return '<button class="vs' + (LCS.data.upgrades[id] ? ' own' : '') + '" data-spot="' + id + '" aria-label="' + u.name + '" style="left:' + (p.x - s / 2) + 'px;top:' + (p.y - s) + 'px;width:' + s + 'px;height:' + s + 'px;z-index:' + Math.round(p.y) + '">' +
      '<i class="vs-yard"></i><i class="vs-glow"></i><i class="vs-ring"></i>' +
      '<span class="vs-b vs-old">' + ic(drawing(id, false)) + '</span>' +
      '<span class="vs-b vs-new">' + ic(drawing(id, true)) + coversHtml(id) + smokeHtml(id) + '</span>' +
      (v ? '<img class="vs-who" src="' + root.LCArt.src('map-' + v.art) + '" alt="' + v.name + '">' : '') +
      '<span class="vs-tag"><span class="vs-name">' + u.name + '</span>' + priceHtml(id) + '</span></button>';
  }
  function treeCount() { return LC.KEEPER_TREE.filter(function (n) { return LCS.data.tree[n.id]; }).length; }
  function lightHtml(o) {
    var lp = o.light, s = lp.s, w = s * 0.82;
    return '<button class="vs vs-light own" data-spot="light" aria-label="Your lighthouse" style="left:' + (lp.x - w / 2) + 'px;top:' + (lp.y - s * 0.94) + 'px;width:' + w + 'px;height:' + s * 0.94 + 'px;z-index:' + Math.round(o.spots[o.spots.length - 1].y - 1) + '">' + // behind the shipwright, so its rock never covers Odette
      '<i class="vs-beam" style="top:' + (s * 0.2) + 'px"></i><i class="vs-ring"></i>' +
      '<img class="vs-tower" src="' + root.LCArt.src('tower-lighthouse') + '" alt="" style="width:' + s + 'px;height:' + s + 'px;left:' + ((w - s) / 2) + 'px"><i class="vs-lamp" style="top:' + (s * 0.2) + 'px"></i>' +
      (Camp.won(28) ? '<img class="vs-who nan" src="' + root.LCArt.src('map-who-nan') + '" alt="Nan">' : '') +
      '<span class="vs-tag"><span class="vs-name">Your lighthouse</span></span></button>';
  }
  function whoHtml(v) { return v ? '<span class="vc-who">' + ic(v.art) + '<em>' + v.name + ' is home.</em></span>' : ''; }
  function cardHtml() {
    var d = LCS.data, id = cur.sel;
    if (id === 'light') {
      var n = treeCount(), all = LC.KEEPER_TREE.length;
      return '<div class="vc-art">' + ic('tower-lighthouse') + '</div><div class="vc-main"><div class="vc-h"><b>Your lighthouse</b></div><p>' +
        (n === all ? 'You own every upgrade, and your light has never been stronger.' : 'Upgrades you buy here make your Lantern Burst and Storm Bell stronger. ' + (n ? 'You own\u00a0' + n + '\u00a0of\u00a0' + all + '.' : 'You don\'t own any yet.')) +
        '</p></div><div class="vc-side"><button class="vc-gold" id="vg-see">See the upgrades</button></div>';
    }
    var u = LC.UPGRADES[id], own = !!d.upgrades[id], v = villagerOf(id), pk = d.perks[id] === 'b' ? 'b' : 'a';
    var building = cur.anim && cur.anim.id === id;
    var h = '<div class="vc-art' + (own && !building ? ' own' : '') + '">' + ic(drawing(id, own && !building)) + '</div><div class="vc-main"><div class="vc-h"><b>' + u.name + '</b>' + whoHtml(v) + '</div>';
    if (building) return h + '<p>The hammers are out!</p></div>';
    if (own) {
      return h + '<div class="vc-perks" role="group" aria-label="Pick one perk. You can switch any time.">' + ['a', 'b'].map(function (p) {
        return '<button class="vc-perk' + (pk === p ? ' on' : '') + '" data-p="' + id + ':' + p + '" aria-pressed="' + (pk === p) + '"><i></i><span>' + u[p] + '.' + (helps(perkKey(id, p)) ? '' : ' <em class="vc-full">Helps in the full game.</em>') + '</span></button>';
      }).join('') + '</div><small class="vc-swap">Switching is free.</small></div>';
    }
    var need = u.cost - d.pearls;
    return h + '<p>' + PITCH[id] + '</p></div><div class="vc-side' + (idleNote(id) ? ' noted' : '') + '">' + idleNote(id) + (need > 0 ?
      '<div class="vc-need"><b>You need ' + need + ' more ' + (need === 1 ? 'pearl' : 'pearls') + '</b><span>Clear waves to earn them.</span></div>' :
      '<button class="vc-gold" data-b="' + id + '"><span>Rebuild for</span><span class="vc-cost">' + ic('ui-pearl', 'pearl') + pearls(u.cost) + '</span></button>') + '</div>';
  }
  // the pearls a reset would hand back: nothing for gifts, or when you own none
  function refundable(d) { return LC.KEEPER_TREE.reduce(function (s, n) { return s + (d.tree[n.id] && !(d.treeFree || {})[n.id] ? n.cost : 0); }, 0); }
  function panelHtml() {
    var d = LCS.data, back = refundable(d);
    var later = cur.el.querySelector('.vg-tt em'); // a night is held: the header's line is under this panel, so say it here
    return '<div class="vp-h"><span class="vp-lamp">' + ic('tower-lighthouse') + '<i></i></span><div class="vp-t"><b>Your lighthouse</b><small id="vp-msg">' + (later ? '<em class="vp-later">' + (/Uncharted/.test(later.textContent) ? 'These upgrades don\'t reach the Uncharted Coast.' : 'Changes start next night.') + '</em> ' + (cur.msg || '') : cur.msg || 'These make your Lantern Burst and Storm Bell stronger' + (Camp.won(4) >= 1 ? ', except on the Uncharted Coast.' : '.')) + '</small></div>' +
      '<button class="vp-reset" id="o-respec"' + (back ? '' : ' disabled') + '>' + (back ? 'Reset and get your pearls back' : 'Nothing to get back yet') + '</button><button class="vp-x" id="vg-close" aria-label="Close">&times;</button></div><div class="vp-grid">' +
      LC.KEEPER_TREE.map(function (n) {
        var own = !!d.tree[n.id], poor = !own && d.pearls < n.cost;
        return '<button class="kn' + (own ? ' own' : '') + (poor ? ' poor' : '') + '" data-k="' + n.id + '">' + ic('lens-' + n.id.replace(/^k_/, ''), 'kni') + '<b>' + n.name + '</b><span>' + n.desc + '</span>' + '<i>' + (own ? 'Owned' : ic('ui-pearl', 'pearl') + n.cost) + (helps(n.id) ? '' : '<em class="vc-full">· for full game</em>') + '</i></button>';
      }).join('') + '</div>';
  }
  // bring everything that can change up to date, without rebuilding the scene
  function refresh() {
    var el = cur.el, d = LCS.data;
    Array.prototype.forEach.call(el.querySelectorAll('.vs[data-spot]'), function (b) {
      var id = b.getAttribute('data-spot');
      b.classList.toggle('sel', id === cur.sel);
      if (id === 'light') return;
      b.classList.toggle('own', !!d.upgrades[id]);
      var tag = b.querySelector('.vs-tag'), old = tag.querySelector('.vs-price');
      if (old) tag.removeChild(old);
      tag.insertAdjacentHTML('beforeend', priceHtml(id));
    });
    var card = $('vg-card');
    card.innerHTML = cardHtml();
    card.className = 'vg-card' + (cur.sel !== 'light' && d.upgrades[cur.sel] ? ' own' : '');
    $('vg-panel').innerHTML = panelHtml();
    el.classList.toggle('panel', cur.panel);
    if (!cur.anim) { $('pc').textContent = d.pearls; $('vg-count').textContent = countLine(owned()); }
  }
  function select(id) {
    cur.sel = id; cur.panel = id === 'light'; cur.msg = '';
    refresh();
  }

  // ---------- effects: flying pearls, dust and planks, sparks and fireworks, all on one small canvas over the scene ----------
  function stopFx() { if (cur && cur.fx) { root.cancelAnimationFrame(cur.fx); cur.fx = 0; } }
  function fxCanvas() {
    var cv = cur.el.querySelector('.vg-fx'), o = cur.o, s = o.dpr * o.k;
    if (cv.width !== Math.round(o.w * s)) { cv.width = Math.round(o.w * s); cv.height = Math.round(o.h * s); }
    var c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.setTransform(s, 0, 0, s, 0, 0);
    return c;
  }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function back01(t) { var k = 2.4; t -= 1; return 1 + t * t * ((k + 1) * t + k); } // eases out past 1 and settles
  function star(c, x, y, r, col) {
    c.fillStyle = col; c.beginPath();
    for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4, q = i % 2 ? r * 0.34 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    c.closePath(); c.fill();
  }
  function firework(c, x, y, t, rgb, seed) { // t: seconds since it burst
    if (t < 0 || t > 1.3) return;
    var a = clamp01(1.3 - t), R = 66 * (1 - Math.pow(1 - clamp01(t / 0.9), 3));
    c.globalCompositeOperation = 'lighter';
    UI.mapKit.glow(c, x, y, R * 1.1 + 8, rgb, 0.32 * a);
    for (var i = 0; i < 22; i++) {
      var an = i / 22 * 6.283 + seed, q = R * (i % 2 ? 1 : 0.68), px = x + Math.cos(an) * q, py = y + Math.sin(an) * q + t * t * 16;
      c.strokeStyle = 'rgba(' + rgb + ',' + a + ')'; c.lineWidth = 2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(px - Math.cos(an) * q * 0.22, py - Math.sin(an) * q * 0.22); c.lineTo(px, py); c.stroke();
      c.fillStyle = 'rgba(255,250,226,' + a + ')'; c.beginPath(); c.arc(px, py, 1.5, 0, 6.283); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  }
  var WORKS = [[0.13, 0.27, 0, '255,196,90'], [0.84, 0.24, 0.3, '120,220,255'], [0.22, 0.2, 0.7, '255,130,170'], [0.74, 0.34, 1.1, '150,240,170'], [0.36, 0.33, 1.45, '255,226,130']];
  function fireworks() {
    stopFx();
    var me = cur, t0 = performance.now();
    function frame() {
      if (cur !== me) return;
      var t = (performance.now() - t0) / 1000, c = fxCanvas(), o = me.o;
      WORKS.forEach(function (w, i) { firework(c, w[0] * o.w, w[1] * o.h, t - w[2], w[3], i); });
      if (t < 2.9) me.fx = root.requestAnimationFrame(frame); else { fxCanvas(); me.fx = 0; }
    }
    me.fx = root.requestAnimationFrame(frame);
  }
  function pipLine() {
    var el = cur.el, p = el.querySelector('.vg-pip');
    p.innerHTML = ic('who-pip') + '<p><b>Pip</b>Every lamp in the village is lit! Nan won\'t believe her eyes.</p>';
    if (Camp.won(28)) p.querySelector('p').innerHTML = '<b>Pip</b>Every lamp in the village is lit! Nan says it has never looked better.';
    p.classList.add('show');
    var me = cur;
    clearTimeout(me.pipT); me.pipT = setTimeout(function () { p.classList.remove('show'); }, 3500, true);
  }

  // ---------- the rebuild: about 1.8 s, one time value, a tap skips it. The purchase is already saved. ----------
  function setTime(t) {
    var a = cur.anim, el = a.spot, o = cur.o, p = a.at, s = o.s, c = fxCanvas(), i;
    var oldB = el.querySelector('.vs-old'), newB = el.querySelector('.vs-new'), who = el.querySelector('.vs-who');
    // the old one shivers under the hammers, then squashes flat
    var shake = t > 420 && t < 950 ? Math.sin(t / 22) * 2.4 : 0, sq = clamp01((t - 950) / 190);
    oldB.style.visibility = t < 1140 ? 'visible' : 'hidden';
    oldB.style.transform = 'translateX(' + shake + 'px) scale(' + (1 + 0.45 * sq) + ',' + (1 - 0.86 * sq) + ')';
    oldB.style.opacity = 1 - sq * 0.4;
    var pop = clamp01((t - 1110) / 380);
    newB.style.visibility = t < 1110 ? 'hidden' : 'visible';
    var sc = 0.3 + 0.7 * back01(pop); // tall past its height and narrow, then it settles
    newB.style.transform = 'scale(' + Math.min(1.18 - 0.18 * pop, 1 - (sc - 1) * 0.6) + ',' + sc + ')';
    var wins = newB.querySelectorAll('.vs-win');
    for (i = 0; i < wins.length; i++) {
      var on = 1340 + i * 130, k = clamp01((t - on) / 110);
      wins[i].style.opacity = 1 - k; wins[i].classList.toggle('flash', t >= on && t < on + 220);
    }
    el.classList.toggle('lit', t >= 1340);
    if (who) { var hop = clamp01((t - 1450) / 340); who.style.transform = 'translateY(' + (-Math.sin(hop * Math.PI) * 15) + 'px)'; }
    // pearls fly from the chip to the building
    var spr = root.LCArt.img['ui-pearl'], n = Math.min(12, a.cost);
    for (i = 0; i < n; i++) {
      var u = clamp01((t - i * 28) / 420);
      if (u <= 0 || u >= 1) continue;
      var e = u * u * (3 - 2 * u), tx = p.x + (rnd(i) - 0.5) * s * 0.4, ty = p.y - s * 0.45;
      var x = a.from.x + (tx - a.from.x) * e, y = a.from.y + (ty - a.from.y) * e - Math.sin(u * Math.PI) * (26 + rnd(i + 4) * 44);
      UI.mapKit.glow(c, x, y, 13, '180,225,255', 0.6);
      if (spr) c.drawImage(spr, x - 8, y - 8, 16, 16);
    }
    // hammering: puffs of dust and planks thrown about
    if (t > 400 && t < 1500) {
      for (i = 0; i < 16; i++) {
        var born = 400 + (i % 8) * 90 + (i > 7 ? 45 : 0), age = (t - born) / 430;
        if (age < 0 || age > 1) continue;
        var dx = (rnd(i * 3) - 0.5) * s * 0.95, r = 8 + age * 17 + rnd(i) * 5;
        var px = p.x + dx * (1 + age * 0.25), py = p.y - 8 - rnd(i * 5) * s * 0.45 - age * 14;
        var fade = Math.min(1, (1 - age) * 1.7);
        c.fillStyle = 'rgba(232,214,184,' + 0.95 * fade + ')'; c.strokeStyle = 'rgba(10,18,38,' + 0.6 * fade + ')'; c.lineWidth = 2;
        c.beginPath(); c.arc(px, py, r, 0, 6.283); c.arc(px + r * 0.8, py + r * 0.3, r * 0.65, 0, 6.283); c.stroke(); c.fill();
      }
      for (i = 0; i < 9; i++) {
        var q = (t - 520 - i * 70) / 560;
        if (q < 0 || q > 1) continue;
        var vx = (i % 2 ? 1 : -1) * (22 + rnd(i + 2) * 52), lx = p.x + vx * q, ly = p.y - s * 0.4 - Math.sin(q * Math.PI * 0.85) * (34 + rnd(i) * 30) + q * q * 46;
        c.save(); c.translate(lx, ly); c.rotate(q * (i % 2 ? 7 : -7) + i); c.globalAlpha = q > 0.75 ? (1 - q) * 4 : 1;
        c.fillStyle = '#d79b62'; c.strokeStyle = '#0A1226'; c.lineWidth = 2; c.beginPath(); c.rect(-10, -2.6, 20, 5.2); c.fill(); c.stroke(); c.restore();
      }
    }
    // a burst of sparks as the new one lands
    var sp = (t - 1330) / 470;
    if (sp > 0 && sp < 1) {
      c.globalCompositeOperation = 'lighter';
      UI.mapKit.glow(c, p.x, p.y - s * 0.45, s * 0.8, '255,210,120', 0.55 * (1 - sp));
      c.globalCompositeOperation = 'source-over';
      for (i = 0; i < 14; i++) {
        var an = i / 14 * 6.283, rr = s * (0.34 + 0.4 * (1 - Math.pow(1 - sp, 2))) * (i % 2 ? 1 : 0.82);
        star(c, p.x + Math.cos(an) * rr, p.y - s * 0.46 + Math.sin(an) * rr * 0.8, (i % 2 ? 6.5 : 4.5) * (1 - sp * sp), i % 3 ? '#FFF3B0' : '#ffffff');
      }
    }
    // the count ticks up
    var count = $('vg-count');
    count.textContent = countLine(owned() - (t < 1450 ? 1 : 0));
    count.classList.toggle('bump', t >= 1450 && t < 1750);
    $('pc').textContent = Math.round(a.before - a.cost * clamp01(t / 420));
  }
  // sounds along the way, each played once as the time passes it
  var CUES = [[20, 'tap'], [440, 'place'], [650, 'place'], [860, 'place'], [1120, 'upgrade'], [1400, 'clear']];
  function finish() {
    var a = cur && cur.anim; if (!a) return;
    stopFx(); fxCanvas();
    var el = a.spot, parts = el.querySelectorAll('.vs-old,.vs-new,.vs-win,.vs-who'), i;
    for (i = 0; i < parts.length; i++) { parts[i].removeAttribute('style'); parts[i].classList.remove('flash'); }
    el.classList.remove('lit', 'busy');
    cur.el.classList.remove('building');
    $('vg-count').classList.remove('bump');
    cur.anim = null;
    refresh();
    if (owned() === 5) { pipLine(); if (!reduced()) { fireworks(); LCA.play('win'); } }
  }
  function rebuild(id, before, cost) {
    var spot = cur.el.querySelector('.vs[data-spot="' + id + '"]'), at = cur.o.spots[ORDER.indexOf(id)];
    var chip = cur.el.querySelector('.vg-chip img').getBoundingClientRect(), box = cur.el.getBoundingClientRect(), k = cur.o.k;
    if (reduced()) {
      refresh(); spot.classList.add('faded');
      LCA.play('upgrade');
      if (owned() === 5) pipLine();
      return;
    }
    stopFx();
    cur.anim = { id: id, spot: spot, at: at, before: before, cost: cost, start: performance.now(), t: 0, cue: 0, from: { x: (chip.left + chip.width / 2 - box.left) / k, y: (chip.top + chip.height / 2 - box.top) / k } };
    spot.classList.add('busy'); cur.el.classList.add('building');
    refresh();
    setTime(0);
    var me = cur, a = cur.anim;
    function frame() {
      if (cur !== me || me.anim !== a) return;
      if (!a.held) a.t = Math.max(0, performance.now() - a.start);
      while (a.cue < CUES.length && a.t >= CUES[a.cue][0]) { if (!a.held) LCA.play(CUES[a.cue][1]); a.cue++; }
      if (a.t >= BUILD_MS && !a.held) { finish(); return; }
      setTime(a.t);
      me.fx = root.requestAnimationFrame(frame);
    }
    me.fx = root.requestAnimationFrame(frame);
    // if the page stops drawing for a while (a busy or hidden embed), the rebuild still ends and the count still updates
    setTimeout(function () { if (cur === me && me.anim === a && !a.held) finish(); }, BUILD_MS + 1200);
  }

  // ---------- what taps do ----------
  function buy(id) {
    var d = LCS.data, u = LC.UPGRADES[id];
    if (!u || cur.anim || d.upgrades[id] || d.pearls < u.cost) return;
    var before = d.pearls;
    d.pearls -= u.cost; d.upgrades[id] = 1; LCS.save(); // paid and saved first; the show comes after
    if (UI.applyPerksLive) UI.applyPerksLive();
    cur.sel = id;
    rebuild(id, before, u.cost);
  }
  function learn(id) {
    var d = LCS.data, n = LC.KEEPER_TREE.filter(function (q) { return q.id === id; })[0];
    if (!n) return;
    if (d.tree[id]) { LCA.play('tap'); cur.msg = n.name + (helps(id) ? ' is already yours, and it helps on every night and in Endless.' : ' is already yours. It helps in the full game.'); refresh(); return; }
    if (d.pearls < n.cost) {
      LCA.play('tap');
      var need = n.cost - d.pearls;
      cur.msg = 'You need ' + need + ' more ' + (need === 1 ? 'pearl' : 'pearls') + ' for the ' + n.name + '.';
      refresh(); return;
    }
    d.pearls -= n.cost; d.tree[id] = 1; LCS.save();
    LCA.play('upgrade'); LCA.play('mx-lamp');
    cur.msg = n.name + (helps(id) ? ' is yours.' : ' is yours. It helps in the full game.');
    refresh();
    // the lamp flares once
    var el = cur.el;
    el.classList.remove('flare'); void el.offsetWidth; el.classList.add('flare');
    var got = el.querySelector('.kn[data-k="' + id + '"]'); if (got) got.classList.add('got');
  }
  function respec() {
    var d = LCS.data;
    d.treeFree = d.treeFree || {};
    LC.KEEPER_TREE.forEach(function (n) { if (d.tree[n.id] && !d.treeFree[n.id]) d.pearls += n.cost; });
    d.tree = {}; for (var fk in d.treeFree) d.tree[fk] = 1;
    LCS.save(); LCA.play('tap');
    cur.msg = 'Your pearls are back. Pick again whenever you like.';
    refresh();
  }
  function tap(ev) {
    ev.stopPropagation();
    if (!cur) return;
    var b = ev.target.closest ? ev.target.closest('button') : null;
    if (cur.anim) { // anywhere skips, but not the second half of a double tap on the button that started it
      if (performance.now() - cur.anim.start > 350) finish();
      if (!b || b.id !== 'o-back') return;
    }
    if (!b) { if (cur.panel && !ev.target.closest('.vg-panel')) { cur.panel = false; refresh(); } return; }
    var early = ev.isTrusted && performance.now() - cur.openedAt < 350; // a double tap on the button that opened the Village buys nothing
    if (b.id === 'o-back') { LCA.play('tap'); var back = cur.back; UI.go(ev, function () { leave(); if (back) back(); else UI.closeOverlay(); }); return; }
    var id = b.getAttribute('data-spot');
    if (id) { LCA.unlock(); LCA.play('tap'); select(id); return; }
    if (b.id === 'vg-see') { LCA.play('tap'); cur.panel = true; refresh(); return; }
    if (b.id === 'vg-close') { LCA.play('tap'); cur.panel = false; refresh(); return; }
    if (early) return;
    if (LCS.pull && LCS.pull()) return; // another tab has spent or bought: show that first, and let them tap again
    if (b.getAttribute('data-b')) buy(b.getAttribute('data-b'));
    else if (b.getAttribute('data-k')) learn(b.getAttribute('data-k'));
    else if (b.id === 'o-respec') respec();
    else if (b.getAttribute('data-p')) { var p = b.getAttribute('data-p').split(':'); LCS.data.perks[p[0]] = p[1]; LCS.save(); if (UI.applyPerksLive) UI.applyPerksLive(); LCA.play('tap'); refresh(); }
  }

  // give the big canvases back the moment the village leaves the page, however it is left
  function leave() {
    if (!cur) return;
    stopFx(); clearTimeout(cur.pipT);
    var cvs = cur.el.querySelectorAll('canvas');
    for (var i = 0; i < cvs.length; i++) cvs[i].width = cvs[i].height = 0;
    if (cur.watch) cur.watch.disconnect();
    art = null; cur = null;
  }

  // another tab changed the save (store.js)
  UI.refreshVillage = function () {
    if (cur && cur.el.parentNode && !cur.anim) UI.showVillage(cur.back, { sel: cur.sel, panel: cur.panel });
  };
  UI.showVillage = function (back, keep) {
    var d = LCS.data; d.perks = d.perks || {}; d.tree = d.tree || {};
    leave();
    var o = layout(), G = App.G;
    // a run is waiting behind this screen (opened from the pause menu, or from the map opened there)
    var during = !!(App.ui.paused && G && G.phase !== 'victory' && G.phase !== 'defeat');
    var html = '<div class="vg" style="width:' + o.w + 'px;height:' + o.h + 'px;transform:scale(' + o.k + ');--l:' + o.l + 'px;--r:' + o.r + 'px;--t:' + o.t + 'px;--b:' + o.b + 'px;--card:' + o.cardH + 'px">' +
      '<canvas class="vg-sketch"></canvas><canvas class="vg-art"></canvas>';
    var i;
    for (i = 0; i < 9; i++) html += '<i class="vg-fly" style="left:' + (o.l + rnd(i * 5) * (o.w - o.l - o.r)).toFixed(0) + 'px;top:' + (o.shore + 10 + rnd(i * 9) * (o.cardTop - o.shore - 30)).toFixed(0) + 'px;animation-delay:-' + (i * 0.9).toFixed(1) + 's"></i>';
    html += '<div class="vg-spots">' + o.spots.map(function (p) { return spotHtml(p, o); }).join('') + lightHtml(o) + '</div>' +
      '<div class="vg-top"><button class="vg-back" id="o-back" aria-label="' + (back ? 'Back' : 'Close') + '">' + (back ? '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>' : '&times;') + '</button>' +
      '<div class="vg-tt"><h1>Lantern Village</h1><small><span id="vg-count"></span>' + (during ? '<em>' + (G.un ? 'These upgrades don\'t reach the Uncharted Coast.' : 'Changes start next night, but \'Move two towers\' works right away.') + '</em>' : '') + '</small></div>' +
      '<span class="vg-chip">' + ic('ui-pearl', 'pearl') + '<b id="pc"></b> pearls</span></div>' +
      '<div class="vg-card" id="vg-card"></div><div class="vg-panel" id="vg-panel"></div><div class="vg-flare"></div><canvas class="vg-fx"></canvas><div class="vg-pip" role="status"></div></div>';
    UI.overlay(html, 'full village');
    var el = document.querySelector('#overlay .vg');
    cur = { el: el, o: o, back: back, sel: (keep && keep.sel) || firstPick(), panel: !!(keep && keep.panel), msg: '', openedAt: performance.now(), anim: null };
    el.addEventListener('click', tap);
    refresh();
    paint(el, o);
    var me = cur;
    UI.holdVeil = function () { return !!el.getAttribute('data-painted') || !el.isConnected; }; // don't show the flat sketch if the painting is nearly there
    if (root.MutationObserver) { me.watch = new root.MutationObserver(function () { if (cur === me && !el.parentNode) leave(); }); me.watch.observe($('overlay'), { childList: true }); }
  };

  var resizeT = 0;
  root.addEventListener('resize', function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () { if (cur && cur.el.parentNode && root.innerWidth > root.innerHeight && UI.mapKit.geom().key !== cur.o.key) UI.showVillage(cur.back, { sel: cur.sel, panel: cur.panel }); }, 250);
  });

  // for tests and screenshots: hold the rebuild at a moment, or let it finish
  UI.village = {
    seek: function (ms) { var a = cur && cur.anim; if (!a) return false; a.held = true; a.t = ms; setTime(ms); return true; },
    skip: finish,
    get building() { return !!(cur && cur.anim); }
  };
})(window);
