/* Lantern Coast - canvas rendering. Sprites are rasterized once per size from SVG. */
(function (root) {
  'use strict';
  var performance = root.LCHold.clock; // stands still while the game can't be seen (hold.js)
  var LC = root.LC;
  var COLS = LC.COLS, ROWS = LC.ROWS;

  var ASSETS = ['tile-kelp-deep', 'tile-kelp-water', 'tile-kelp-bed', 'tile-kelp-shore', 'tile-ice', 'tile-deep-water', 'tile-shallow-water', 'tile-sand', 'tile-sand-flooded', 'tile-path', 'tile-grass', 'tile-rock', 'tile-dock',
    'house-seawall', 'house-seawall-old', 'decor-lamp', 'tower-harpoon', 'tower-net', 'tower-mortar', 'tower-bell', 'tower-lighthouse',
    'tower-lamppost', 'tower-foghorn', 'tower-tidemill', 'tower-kelp', 'tower-crabpot',
    'enemy-wisp', 'enemy-puff', 'enemy-crawler', 'enemy-snuffer', 'enemy-fogwhale', 'enemy-oldfog', 'enemy-oldfog-far', 'fx-oldfog-lamps', 'enemy-drifter', 'enemy-shellback',
    'fx-harpoon', 'fx-net', 'fx-burst', 'fx-bell-ring', 'fx-flare', 'fx-beam',
    'ui-beam', 'ui-twin', 'ui-daily', 'ui-fast', 'ui-lives', 'ui-pause', 'ui-play', 'ui-rewind', 'ui-sell', 'ui-shell', 'ui-tide-high', 'ui-tide-low', 'ui-upgrade', 'ui-wave',
    'ui-pearl', 'ui-stormbell', 'ui-haul', 'ui-storm', 'ui-weekly', 'ui-endless', 'ui-compass', 'ui-book', 'ui-moonlamp',
    'flot-salvage', 'flot-driftwood', 'flot-whetstone', 'flot-lampoil', 'flot-slack', 'flot-tar', 'flot-fuse', 'flot-lamps',
    'flot-bellmetal', 'flot-thick', 'flot-swift', 'flot-wrecker', 'bld-chapel', 'bld-netloft', 'bld-lamp', 'bld-seawall',
    'bld-shipwright', 'lens-flash3', 'lens-recharge', 'lens-cone', 'lens-burn', 'lens-lens', 'lens-bell', 'lens-stun',
    'lens-keeper', 'cap-harpoon-0', 'cap-harpoon-1', 'cap-net-0', 'cap-net-1', 'cap-mortar-0', 'cap-mortar-1', 'cap-bell-0',
    'cap-bell-1', 'cap-lamppost-0', 'cap-lamppost-1', 'cap-foghorn-0', 'cap-foghorn-1', 'cap-tidemill-0', 'cap-tidemill-1', 'cap-kelp-0',
    'cap-kelp-1', 'cap-crabpot-0', 'cap-crabpot-1',
    'map-chapel', 'map-chapel-old', 'map-netloft', 'map-netloft-old', 'map-lamp', 'map-lamp-old', 'map-seawall', 'map-seawall-old', 'map-shipwright', 'map-shipwright-old',
    'map-cottage-0', 'map-cottage-1', 'map-cottage-2', 'map-who-marnie', 'map-who-bram', 'map-who-tam', 'map-who-cobb', 'map-who-odette', 'map-who-nan', 'map-tease-pearls'];

  var Art = { img: {}, spr: {}, T: 0, dpr: 1, missing: {} };
  // Art that has not been drawn yet falls back to a simple colored circle with the first letter, so nothing ever breaks.
  function placeholder(n) {
    var kind = n.split('-')[0], letter = (n.slice(kind.length + 1) || '?').charAt(0).toUpperCase();
    var fill = kind === 'enemy' ? '#8fdcff' : kind === 'tower' ? '#FFB547' : '#5FD6C2';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="50" r="33" fill="' + fill + '" stroke="#0A1226" stroke-width="5"/>' +
      '<circle cx="38" cy="38" r="9" fill="#fff" opacity="0.35"/><text x="48" y="62" text-anchor="middle" font-family="Fredoka,Nunito,sans-serif" font-weight="700" font-size="38" fill="#0A1226">' + letter + '</text></svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }
  Art.src = function (n) { return Art.missing[n] ? placeholder(n) : (root.LC_ASSETS && root.LC_ASSETS[n]) || 'assets/' + n + (n.indexOf('who-') === 0 ? '.webp' : '.svg'); };
  Art.has = function (n) { return !Art.missing[n]; };
  Art.load = function () {
    return Promise.all(ASSETS.map(function (n) {
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () { Art.img[n] = im; res(); };
        im.onerror = function () {
          Art.missing[n] = true;
          var p = new Image();
          p.onload = function () { Art.img[n] = p; res(); };
          p.onerror = function () { res(); };
          p.src = placeholder(n);
        };
        im.src = Art.src(n);
      });
    }));
  };

  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function raster(name, w, h) {
    var c = mk(w, h), im = Art.img[name];
    if (im) c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c;
  }
  function dimmed(src) {
    var c = mk(src.width, src.height), x = c.getContext('2d');
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(8,14,36,0.55)'; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function wetted(src) {
    var c = mk(src.width, src.height), x = c.getContext('2d');
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(70,150,230,0.30)'; x.fillRect(0, 0, c.width, c.height);
    var g = x.createLinearGradient(0, c.height * 0.55, 0, c.height);
    g.addColorStop(0, 'rgba(90,190,255,0)'); g.addColorStop(1, 'rgba(90,190,255,0.35)');
    x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function radial(size, stops) {
    var c = mk(size, size), x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    x.fillStyle = g; x.fillRect(0, 0, size, size);
    return c;
  }

  // ox, oy: css px from the screen's top left corner to tile (0,0); sw, sh: the screen; spare: painted beyond it for screen shake;
  // pad: how many cells of coast are painted around the board on each side
  var L = { T: 32, dpr: 1, bw: 0, bh: 0, w: 0, h: 0, ox: 0, oy: 0, sw: 0, sh: 0, spare: 0, pad: { l: 0, r: 0, t: 0, b: 0 } };
  var scene;
  var cv, ctx, night, nctx, vigC, nsc = 1;
  var parts = [], fxs = [], texts = [];
  var lastNow = 0;
  var lightS, warmS, coolS;
  var flood = []; // per-frame scratch
  // ---------- juice state (owned by the board-feel pass) ----------
  var blobs = [], lights = [], zones = [], pops = [];
  var soft = {}, softBuilt = false;
  var shakeV = 0;
  var KICK = 0.2;
  var KICK_A = { harpoon: 0.13, net: 0.11, mortar: 0.2, bell: 0.09, foghorn: 0.12, crabpot: 0.12, kelp: 0.1 };
  function reduced() { var a = root.App; return !!(a && a.ui && a.ui.reduceMotion); }
  function cnt(n) { return reduced() ? Math.max(1, Math.round(n * 0.4)) : n; }
  function hs(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function buildSoft() {
    softBuilt = true;
    var defs = { fog: [226, 232, 255], lilac: [205, 188, 255], warm: [255, 214, 140], dust: [200, 164, 116], smoke: [160, 168, 188], water: [190, 238, 255], green: [140, 230, 160], orange: [255, 160, 70], white: [255, 255, 255] };
    for (var k in defs) { var d = defs[k], c = d[0] + ',' + d[1] + ',' + d[2]; soft[k] = radial(48, [[0, 'rgba(' + c + ',1)'], [0.4, 'rgba(' + c + ',0.55)'], [1, 'rgba(' + c + ',0)']]); }
    buildBurst(); buildPops();
  }
  // ---------- pictures for the Lantern Burst and the pops, painted once ----------
  var art = {};
  function paint(w, h, fn) { var c = mk(w, h); fn(c.getContext('2d'), w / 2, h / 2); return c; }
  function spike(x, ang, len, half) { // a tapered ray from the middle
    x.beginPath(); x.moveTo(Math.cos(ang) * len, Math.sin(ang) * len); x.lineTo(Math.cos(ang + 1.5708) * half, Math.sin(ang + 1.5708) * half);
    x.lineTo(Math.cos(ang - 1.5708) * half, Math.sin(ang - 1.5708) * half); x.closePath(); x.fill();
  }
  function glowFill(x, r, stops) { var g = x.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(function (q) { g.addColorStop(q[0], q[1]); }); return g; }
  function buildBurst() {
    // the inside: uneven arms of lamp light that curl out from the middle, with gaps, so the fog shows through. Nothing passes `R`.
    art.swirl = paint(384, 384, function (x, m) {
      var R = m * 0.97, i, a, r0, r1, w, cols = ['255,176,48', '255,232,140', '214,94,22', '255,249,214'];
      x.translate(m, m);
      x.fillStyle = glowFill(x, R, [[0, 'rgba(255,214,100,0.25)'], [0.6, 'rgba(245,140,35,0.06)'], [1, 'rgba(225,105,25,0.38)']]);
      x.beginPath(); x.arc(0, 0, R, 0, 6.283); x.fill();
      for (i = 0; i < 22; i++) { // dark arms first, pale ones over them: the contrast is what reads as swirling light
        var pale = i >= 11; a = (i % 11) / 11 * 6.283 + (pale ? 0.3 : 0) + (hs(i) - 0.5) * 0.25;
        r0 = R * (0.08 + 0.2 * hs(i + 3)); r1 = R * (0.72 + 0.27 * hs(i + 40)); w = (pale ? 0.13 : 0.24) + 0.1 * hs(i + 80);
        x.fillStyle = 'rgba(' + cols[(pale ? 1 : 0) + (i % 2) * 2] + ',' + (pale ? 0.9 : 0.7) + ')';
        x.beginPath(); x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        x.quadraticCurveTo(Math.cos(a + 0.55) * r1 * 0.7, Math.sin(a + 0.55) * r1 * 0.7, Math.cos(a + 1.05) * r1, Math.sin(a + 1.05) * r1);
        x.quadraticCurveTo(Math.cos(a + 0.55 + w * 2) * r1 * 0.62, Math.sin(a + 0.55 + w * 2) * r1 * 0.62, Math.cos(a) * r0, Math.sin(a) * r0); x.fill();
      }
      x.fillStyle = 'rgba(255,246,210,0.85)'; // little four-point sparks of light
      for (i = 0; i < 11; i++) {
        a = i * 2.39996 + 1; r0 = R * (0.3 + 0.6 * hs(i + 21)); w = R * (0.035 + 0.035 * hs(i + 5));
        x.save(); x.translate(Math.cos(a) * r0, Math.sin(a) * r0); for (var q = 0; q < 4; q++) spike(x, q * 1.5708, w, w * 0.2); x.restore();
      }
    });
    // the flash: a lantern star (four long rays, four short) round a small hot heart
    art.star = paint(256, 256, function (x, m) {
      var i; x.translate(m, m);
      x.fillStyle = glowFill(x, m, [[0, 'rgba(255,214,110,0.9)'], [0.3, 'rgba(255,175,60,0.45)'], [0.6, 'rgba(255,150,40,0)']]); x.fillRect(-m, -m, m * 2, m * 2);
      var rays = function (long, wide) { for (i = 0; i < 4; i++) { spike(x, i * 1.5708, m * 0.98 * long, m * 0.13 * wide); spike(x, i * 1.5708 + 0.7854, m * 0.68 * long, m * 0.1 * wide); spike(x, i * 1.5708 + 0.39, m * 0.48 * long, m * 0.06 * wide); } };
      x.fillStyle = 'rgba(190,80,15,0.85)'; rays(1.01, 1.35);
      x.fillStyle = glowFill(x, m, [[0, '#FFF6D0'], [0.4, '#FFD456'], [1, '#FF9E28']]); rays(0.96, 0.95);
      x.fillStyle = glowFill(x, m * 0.26, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,250,220,0.95)'], [1, 'rgba(255,214,110,0)']]); x.beginPath(); x.arc(0, 0, m * 0.26, 0, 6.283); x.fill();
    });
    art.band = radial(256, [[0, 'rgba(255,190,80,0)'], [0.66, 'rgba(255,190,80,0)'], [0.86, 'rgba(255,180,65,0.28)'], [0.975, 'rgba(255,214,120,0.75)'], [1, 'rgba(255,214,120,0)']]);
    art.ember = paint(64, 20, function (x) { // tail to the left, glowing head to the right
      var g = x.createLinearGradient(0, 0, 60, 0); g.addColorStop(0, 'rgba(190,60,10,0)'); g.addColorStop(0.5, 'rgba(205,75,12,0.9)'); g.addColorStop(1, '#A8440C');
      x.fillStyle = g; x.beginPath(); x.moveTo(0, 10); x.lineTo(52, 1); x.arc(52, 10, 9, -1.5708, 1.5708); x.closePath(); x.fill();
      g = x.createLinearGradient(8, 0, 58, 0); g.addColorStop(0, 'rgba(255,190,60,0)'); g.addColorStop(1, '#FFE27A');
      x.fillStyle = g; x.beginPath(); x.moveTo(8, 10); x.lineTo(52, 5); x.arc(52, 10, 5.5, -1.5708, 1.5708); x.closePath(); x.fill();
      x.fillStyle = '#FFFBE6'; x.beginPath(); x.arc(53, 10, 3.5, 0, 6.283); x.fill();
    });
  }
  // how long each kind's pop lasts, and the colour of its puffs: light, body, rim
  var POPS = {
    wisp: [0.48, ['#F6F1FF', '#BFAAFF', '#5E4BAE']], puff: [0.52, ['#FFFFFF', '#DCD0FF', '#7A68B8']], crawler: [0.52, ['#E9FFF8', '#72D8C4', '#1B6560']],
    snuffer: [0.5, ['#E3DCF8', '#9C8FCB', '#3F3470']], drifter: [0.5, ['#F0FBFF', '#A9DCF5', '#356A9C']], shellback: [0.55, ['#EEF1FA', '#A9B4D6', '#444E7C']],
    fogwhale: [0.6, ['#EAF0FF', '#A9BCF5', '#3F4E9A']], oldfog: [0.6, ['#F1E8FF', '#B29BEA', '#48307E']]
  };
  function buildPops() {
    Object.keys(POPS).forEach(function (k) { // one puff lobe per kind: lit from the top left, with an edge, so neighbours never melt into one white mass
      var c = POPS[k][1];
      art[k] = paint(64, 64, function (x) {
        function cloud(grow) { x.beginPath(); [[32, 35, 19], [20, 33, 12], [27, 21, 13], [43, 24, 12], [45, 39, 12], [29, 45, 12]].forEach(function (q) { x.moveTo(q[0] + q[2] + grow, q[1]); x.arc(q[0], q[1], q[2] + grow, 0, 6.283); }); x.fill(); }
        x.fillStyle = c[2]; cloud(3.5);
        var g = x.createRadialGradient(24, 20, 2, 32, 34, 32); g.addColorStop(0, c[0]); g.addColorStop(0.3, c[0]); g.addColorStop(0.75, c[1]); g.addColorStop(1, c[1]);
        x.fillStyle = g; cloud(0);
      });
    });
    art.pow = paint(128, 128, function (x, m) { // the comic burst that marks the pop
      x.translate(m, m); x.beginPath();
      for (var i = 0; i < 18; i++) { var a = i / 18 * 6.283, r = i % 2 ? m * 0.46 : m * (0.72 + 0.23 * hs(i)); x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      x.closePath(); x.fillStyle = glowFill(x, m, [[0, '#FFFFFF'], [0.4, '#FFF3C2'], [1, '#FFC95C']]); x.fill();
      x.strokeStyle = '#8A4A16'; x.lineWidth = 5; x.lineJoin = 'round'; x.stroke();
    });
    art.hoop = paint(128, 128, function (x, m) {
      [['#3B2A6E', 9], ['#FFF6DA', 4.5]].forEach(function (w) { x.strokeStyle = w[0]; x.lineWidth = w[1]; x.beginPath(); x.arc(m, m, m - 6, 0, 6.283); x.stroke(); });
    });
    art.dot = paint(24, 24, function (x, m) { x.fillStyle = '#8A4A16'; x.beginPath(); x.arc(m, m, 11, 0, 6.283); x.fill(); x.fillStyle = '#FFE9A0'; x.beginPath(); x.arc(m, m, 7, 0, 6.283); x.fill(); });
  }
  function out3(a) { a = 1 - Math.max(0, Math.min(1, a)); return 1 - a * a * a; } // fast, then slowing down
  function stamp(img, x, y, r) { ctx.drawImage(img, x - r, y - r, r * 2, r * 2); }
  function spun(img, x, y, r, a) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.drawImage(img, -r, -r, r * 2, r * 2); ctx.restore(); }

  // The Burst landing, never wider than what it really covers (f.r): swirled lamp light inside, a ring that runs out to the edge
  // and stays there, embers, and over it all a short star-shaped flash. drawBurst is the ring and embers; the rest is apart.
  function burstFade(f) { return 1 - ease((f.t - 0.36) / (f.dur - 0.36)); }
  function drawBurstFloor() { // the textured light lies under the fog, so whatever lived through the Burst stays in plain sight
    var T = L.T, calm = reduced();
    fxs.forEach(function (f) {
      if (f.kind !== 'spotland') return;
      var x = f.x * T, y = f.y * T, R0 = f.r * T, t = f.t, u = out3(t / 0.18), fade = burstFade(f), turn = calm ? 0 : t;
      ctx.globalAlpha = (calm ? 0.6 : 0.95) * fade * Math.min(1, 0.4 + t / 0.07);
      spun(art.swirl, x, y, R0 * (0.65 + 0.35 * u), f.seed + turn * 1.5);
      ctx.globalAlpha *= 0.6; spun(art.swirl, x, y, R0 * (0.4 + 0.25 * u), -f.seed - turn * 2.6);
      ctx.globalAlpha = fade * 0.9; stamp(art.band, x, y, R0 * u);
    });
    ctx.globalAlpha = 1;
  }
  function drawBurst(f, x, y) {
    var T = L.T, R0 = f.r * T, t = f.t, calm = reduced(), u = out3(t / 0.18), fade = burstFade(f), i;
    var wide = T * 0.16 * (1 - 0.45 * ease((t - 0.2) / 0.3));
    ctx.globalAlpha = fade;
    ctx.beginPath(); ctx.arc(x, y, Math.max(1, R0 * u), 0, 6.283);
    ctx.strokeStyle = '#B4641C'; ctx.lineWidth = wide; ctx.stroke();
    ctx.strokeStyle = '#FFEDAE'; ctx.lineWidth = wide * 0.5; ctx.stroke();
    var back = 1 - ease((t - 0.24) / 0.22); // a thinner ring follows it out and is gone first
    if (back > 0 && t > 0.06) { ctx.globalAlpha = 0.75 * back; ctx.strokeStyle = '#FFD26A'; ctx.lineWidth = T * 0.05; ctx.beginPath(); ctx.arc(x, y, R0 * 0.84 * out3((t - 0.06) / 0.26), 0, 6.283); ctx.stroke(); }
    var n = cnt(22), thick = T * 0.15;
    for (i = 0; i < n; i++) {
      var h = hs(f.seed * 9 + i), reach = R0 * (0.66 + 0.34 * hs(i + f.seed)), go = function (s) { return reach * (0.14 + 0.86 * out3(s / (0.34 + 0.16 * h))); };
      var head = go(t), len = Math.max(thick * 2.2, (head - go(t - 0.12)) * 1.2), al = 1 - ease((t - 0.3 - 0.14 * h) / 0.24);
      if (al <= 0) continue;
      ctx.globalAlpha = al; ctx.save(); ctx.translate(x, y); ctx.rotate(i / n * 6.283 + (h - 0.5) * 0.35);
      len = Math.min(len, head); var th = thick * (0.7 + 0.6 * h) * (1 - 0.35 * Math.min(1, t / f.dur));
      ctx.drawImage(art.ember, head - len, -th / 2, len + th * 0.3, th); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  function drawFlashes() { // over the ghosts of the fog it just popped
    var T = L.T, calm = reduced();
    fxs.forEach(function (f) {
      var t = f.t; if (f.kind !== 'spotland' || t >= 0.17) return;
      ctx.globalAlpha = (calm ? 0.45 : 1) * (t < 0.08 ? 1 : 1 - (t - 0.08) / 0.09);
      spun(art.star, f.x * T, f.y * T, f.r * T * (calm ? 0.7 : 0.6 + 0.4 * out3(t / 0.06)), 0.25 + (calm ? 0 : t * 1.2));
    });
    ctx.globalAlpha = 1;
  }

  // Fog going pop. The sim has already removed it: this is only a picture. The enemy swells and flattens, then a burst mark and
  // round puffs with an edge push out, shrink and are gone.
  function addPop(e) {
    if (pops.length > 40) pops.shift();
    var twins = 0; pops.forEach(function (q) { if (q.born === lastNow) twins++; }); // many at once go off a blink apart
    var kind = POPS[e.type] ? e.type : 'wisp';
    pops.push({ x: e.x, y: e.y, type: e.type, kind: kind, boss: !!e.boss, hoop: twins < 2 || !!e.boss, born: lastNow, t: -Math.min(0.08, twins * 0.012), dur: POPS[kind][0], seed: Math.random() * 6.283 });
  }
  // Drawn in two goes, over the fog: every puff first, then every ghost and burst mark, so no pop's start is lost in another's puffs.
  function stepPops(dt) { for (var i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t >= pops[i].dur) pops.splice(i, 1); } }
  function drawPops(under) {
    var T = L.T, calm = reduced(), i, j;
    for (i = 0; i < pops.length; i++) {
      var p = pops[i], s = Art.spr['enemy-' + p.type], x = p.x * T, y = p.y * T, t = p.t;
      var w = s ? s.width / L.dpr : T * 0.75, h = s ? s.height / L.dpr : T * 0.75, R0 = w * (p.boss || w > T ? 0.42 : 0.52);
      if (!under && s && t < 0.14) { // the ghost of the enemy: swell and brighten, then flatten away
        var sw = 1 + (calm ? 0.1 : 0.32) * out3(t / 0.09), q = Math.max(0, (t - 0.09) / 0.05);
        ctx.save(); ctx.translate(x, y); ctx.scale(sw + q * 0.25, sw - q * 0.65); ctx.globalAlpha = 1 - q;
        ctx.drawImage(s, -w / 2, -h / 2, w, h);
        if (t > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (calm ? 0.25 : 0.6) * Math.min(1, t / 0.09) * (1 - q); ctx.drawImage(s, -w / 2, -h / 2, w, h); }
        ctx.restore();
      }
      var a = t - 0.085; if (a < 0) continue;
      var v = a / (p.dur - 0.085), push = out3(v), n = calm ? 4 : p.boss ? 9 : 6, lobe = art[p.kind];
      if (!under) { if (a < 0.13) { var z = a / 0.13; ctx.globalAlpha = 1 - z * z; spun(art.pow, x, y, R0 * ((calm ? 0.7 : 0.85) + (calm ? 0.25 : 0.7) * out3(z)), p.seed); } continue; }
      var grow = v < 0.16 ? 0.7 + v * 1.9 : 1 - 0.65 * ease((v - 0.3) / 0.7), al = v < 0.65 ? 1 : 1 - (v - 0.65) / 0.35;
      if (v < 0.55 && p.hoop) { ctx.globalAlpha = 1 - ease((v - 0.15) / 0.4); stamp(art.hoop, x, y, R0 * (0.8 + 1.25 * out3(v / 0.55))); }
      ctx.globalAlpha = al;
      for (j = 0; j < n; j++) {
        var hj = hs(p.seed * 7 + j), ang = p.seed + j / n * 6.283 + (hj - 0.5) * 0.4, d = R0 * (0.25 + (calm ? 0.5 : 0.85 + 0.35 * hj) * push);
        stamp(lobe, x + Math.cos(ang) * d, y + Math.sin(ang) * d * 0.85 - R0 * 0.25 * v, R0 * (0.5 + 0.2 * hj) * grow);
      }
      if (!calm) for (j = 0; j < 5; j++) { // a few specks fly further than the puffs
        var sa = p.seed + 0.5 + j / 5 * 6.283, sd = R0 * (0.6 + (1.3 + 0.5 * hs(j + p.seed)) * push);
        ctx.globalAlpha = al; stamp(art.dot, x + Math.cos(sa) * sd, y + Math.sin(sa) * sd, T * 0.06 * (1 - 0.7 * v));
      }
      ctx.globalAlpha = 1;
    }
    ctx.globalAlpha = 1;
  }
  function addBlob(kind, x, y, vx, vy, life, s0, s1, a, add, delay, sw) {
    if (blobs.length > 110) blobs.shift();
    blobs.push({ kind: kind, x: x, y: y, vx: vx, vy: vy, life: life, max: life, s0: s0, s1: s1, a: a, add: !!add, d: delay || 0, sw: sw || 0 });
  }
  function addLight(x, y, r, dur, a) { if (lights.length > 16) lights.shift(); lights.push({ x: x, y: y, r: r, dur: dur, t: 0, a: a }); }
  function addZone(x, y, r, col) { if (zones.length > 24) zones.shift(); zones.push({ x: x, y: y, r: r, col: col, t: lastNow }); }
  function kick(t) { if (t) t._k0 = lastNow; }
  function muzzle(t) {
    var a = t.angle || 0;
    if (t.type === 'mortar') return { x: t.x, y: t.y - 0.5 };
    return { x: t.x + Math.cos(a) * 0.3, y: t.y - 0.3 + Math.sin(a) * 0.18 };
  }
  var cellCache = { id: '', grass: [], water: [] };
  function cells() {
    var id = LC.curMap();
    if (cellCache.id !== id) {
      cellCache = { id: id, grass: [], water: [] };
      for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
        var ch = LC.MAP[r].charAt(c);
        if (ch === 'W' || ch === 'D') cellCache.water.push([c, r]);
        else if (ch !== 'S' && ch !== 'I' && ch !== 'R' && ch !== 'K') cellCache.grass.push([c, r]);
      }
    }
    return cellCache;
  }

  function buildSprites(T, dpr) {
    var P = T * dpr, s = Art.spr = {};
    ['tile-kelp-deep', 'tile-kelp-water', 'tile-kelp-bed', 'tile-kelp-shore', 'tile-ice', 'tile-deep-water', 'tile-shallow-water', 'tile-sand', 'tile-sand-flooded', 'tile-path', 'tile-grass', 'tile-rock', 'tile-dock'].forEach(function (n) {
      s[n] = raster(n, P, P);
    });
    ['tower-harpoon', 'tower-net', 'tower-mortar', 'tower-bell', 'tower-lamppost', 'tower-foghorn', 'tower-tidemill', 'tower-kelp', 'tower-crabpot'].forEach(function (n) { s[n] = raster(n, P, P); s[n + '-wet'] = wetted(s[n]); });
    s['decor-lamp'] = raster('decor-lamp', P * 0.5, P); s['decor-lamp-dim'] = dimmed(s['decor-lamp']);
    s['tower-lighthouse'] = raster('tower-lighthouse', P * 2, P * 2);
    ['enemy-wisp', 'enemy-puff', 'enemy-crawler', 'enemy-snuffer', 'enemy-drifter', 'enemy-shellback'].forEach(function (n) { s[n] = raster(n, P * 0.75, P * 0.75); });
    s['enemy-fogwhale'] = raster('enemy-fogwhale', P * 2, P * 1.5);
    s['enemy-oldfog'] = raster('enemy-oldfog', P * 2.4, P * 1.8);
    s['fx-harpoon'] = raster('fx-harpoon', P * 0.25, P * 0.625);
    s['fx-net'] = raster('fx-net', P * 0.75, P * 0.75);
    s['fx-burst'] = raster('fx-burst', P * 1.5, P * 1.5);
    s['fx-bell-ring'] = raster('fx-bell-ring', P * 2, P * 2);
    s['fx-flare'] = raster('fx-flare', P * 0.375, P * 0.375);
    lightS = radial(128, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.7)'], [0.7, 'rgba(255,255,255,0.22)'], [1, 'rgba(255,255,255,0)']]);
    warmS = radial(128, [[0, 'rgba(255,214,140,0.55)'], [0.4, 'rgba(255,170,80,0.22)'], [1, 'rgba(255,150,60,0)']]);
    coolS = radial(128, [[0, 'rgba(150,235,255,0.5)'], [0.45, 'rgba(110,200,255,0.2)'], [1, 'rgba(90,170,255,0)']]);
    Art.T = T; Art.dpr = dpr;
  }

  // ---------- the village you defend ----------
  // Each battle house is its building from the Village map: a ruin until you rebuild it, then whole with warm windows. The
  // Sea Wall there is a bridge over water, so inland it is the keeper's cottage behind that wall. In each drawing's 96px box:
  // `box` what is painted (ruin and rebuilt together, so both stand at one size), `win` where the lit windows are.
  var HOUSE_ART = {
    chapel: { art: 'map-chapel', box: [2, 0, 91, 92], win: [[20.5, 72.5], [35, 50], [68, 51]] },
    netloft: { art: 'map-netloft', box: [7, 3, 93, 93], win: [[38.7, 51.7]], maxH: 0.95, foot: 0.99 }, // its flag stays under the level dots of a tower above
    lamp: { art: 'map-lamp', box: [1, 22, 96, 92], win: [[26.5, 72.5], [82, 68]] },
    seawall: { art: 'house-seawall', box: [3, 11, 96, 93], win: [[34.5, 60], [85, 45]] },
    shipwright: { art: 'map-shipwright', box: [0, 24, 96, 93], win: [[71, 50], [71, 74]] }
  };
  var spots = { id: '', list: [] };
  // Where each house stands, in tiles: `s` the drawing's box, `x`, `y` its corner, `cx` the middle of the building. It is a
  // little larger than its tile, drawn in toward the tile where the fog's road or a lamp post is next to it.
  function houseSpots() {
    if (spots.id === LC.curMap()) return spots.list;
    spots.id = LC.curMap();
    spots.list = LC.HOUSES.map(function (h, i) {
      var c = h[0], r = h[1], a = HOUSE_ART[LC.HOUSE_BUILDINGS[i]], b = a.box;
      function road(x, y) { return x >= 0 && x < COLS && y >= 0 && y < ROWS && !!(LC.ROUTE.low.cells[y * COLS + x] || LC.ROUTE.high.cells[y * COLS + x]); }
      function by(x) { return road(x, r) || LC.MAP[r].charAt(x) === 'K'; } // a dock beside it counts as much as the road does
      var west = by(c - 1), east = by(c + 1), above = road(c, r - 1) || LC.LAMPS.some(function (l) { return l[0] === c && l[1] === r - 1; });
      var maxW = west || east ? 1.08 : 1.2, maxH = Math.min(above ? 1.02 : 1.15, a.maxH || 9), foot = a.foot || 0.96;
      var s = Math.min(maxW * 96 / (b[2] - b[0]), maxH * 96 / (b[3] - b[1]));
      var cx = c + 0.5 + (west && !east ? 0.04 : east && !west ? -0.04 : 0);
      return { art: a, b: LC.HOUSE_BUILDINGS[i], s: s, cx: cx, cy: r + 0.55, x: cx - (b[0] + b[2]) / 192 * s, y: r + foot - b[3] / 96 * s };
    });
    return spots.list;
  }
  // rasterised once per size, with its soft shadow; a step quieter than a tower
  function houseSprite(p, whole) {
    var name = p.art.art + (whole ? '' : '-old'), key = name + '@' + p.s.toFixed(3), c = Art.spr[key];
    if (c) return c;
    var P = p.s * Art.T * Art.dpr, b = p.art.box, x;
    c = Art.spr[key] = raster(name, P, P); x = c.getContext('2d');
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = whole ? 'rgba(10,18,50,0.12)' : 'rgba(184,202,250,0.17)'; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-over';
    x.translate((b[0] + b[2]) / 192 * c.width, (b[3] - 3) / 96 * c.height);
    x.scale((b[2] - b[0]) / 192 * c.width, 0.085 * c.height);
    var g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, 'rgba(3,8,24,0.6)'); g.addColorStop(0.65, 'rgba(3,8,24,0.42)'); g.addColorStop(1, 'rgba(3,8,24,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 6.283); x.fill();
    return c;
  }

  var R = { L: L, Art: Art, ASSETS: ASSETS };

  // #cv is the board's box and takes the taps; the picture is painted on #scene, a canvas behind everything that fills the screen
  R.init = function (canvas) {
    cv = canvas; scene2 = document.createElement('canvas'); scene2.id = 'scene'; scene2.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(scene2, document.body.firstChild); scene = scene2; ctx = scene.getContext('2d'); night2 = night = document.createElement('canvas'); nctx2 = nctx = night.getContext('2d');
    // the same picture can be painted with WebGL (Settings > Smooth drawing, or ?gl=1 / ?gl=0); classic canvas drawing stays the default
    var want = R.wantedBackend(); if (want === 'gl') R.setBackend('gl'); };
  var scene2, night2, nctx2, sceneGL = null, backend = '2d', lastDraw = null;
  // the switches in the address (?gl=, ?fx=) are for testing: the CrazyGames edition takes none of them (?fps=1 stays; Settings has the switches)
  function addr(re) { return root.LC_CONFIG && root.LC_CONFIG.target === 'crazygames' ? null : re.exec(root.location.search || ''); }
  R.wantedBackend = function () {
    var q = addr(/[?&]gl=([01])/); if (q) return q[1] === '1' ? 'gl' : '2d';
    try { return root.localStorage.getItem('lc-drawing') === 'gl' ? 'gl' : '2d'; } catch (e) { return '2d'; }
  };
  R.backend = function () { return backend; };
  // a small frame-rate readout for comparing the two drawings (Settings > Show frame rate)
  var fpsEl = null, fpsT = [], fpsOn = false;
  try { fpsOn = root.localStorage.getItem('lc-fps') === '1' || /[?&]fps=1/.test(root.location.search || ''); } catch (e) { /* optional */ }
  R.fpsOn = function () { return fpsOn; };
  R.showFps = function (on) { fpsOn = !!on; try { root.localStorage.setItem('lc-fps', on ? '1' : '0'); } catch (e) { /* optional */ } if (fpsEl) fpsEl.style.display = on && fpsEl.textContent ? '' : 'none'; };
  // the board isn't being painted (a full-screen menu): no reading, and no old one left on show
  R.restFps = function () { fpsT.length = 0; if (fpsEl) { fpsEl.textContent = ''; fpsEl._q = null; fpsEl.style.display = 'none'; } };
  // the glow and mist are extras: on a phone that cannot hold about 30 frames a second with them, they switch themselves off
  var gDt = [], gLast = 0, gDone = !!addr(/[?&]fx=[01]/), gStage = 0;
  function fxWanted() { var q = addr(/[?&]fx=([01])/); if (q) return q[1] === '1'; try { return root.localStorage.getItem('lc-fx') === '1'; } catch (e) { return false; } }
  R.fxOn = function () { return fxWanted(); };
  R.setFx = function (on) { try { root.localStorage.setItem('lc-fx', on ? '1' : '0'); } catch (e) { /* optional */ } gDt.length = 0; gStage = 0; if (backend === 'gl') LCGL.useFx(on); };
  // a phone that cannot hold about 30 frames a second: first the glow and mist go, then the whole Smooth drawing
  function fxGuard(now, ui) {
    var dt = now - gLast; gLast = now;
    if (gDone || ui.paused || ui.overlayOpen || dt <= 0 || dt > 0.25) return;
    gDt.push(dt); if (gDt.length < 120) return;
    gDt.sort(function (a, b) { return a - b; }); var med = gDt[60]; gDt.length = 0;
    if (med <= 0.036) return;
    if (fxWanted()) { R.setFx(false); R.slow = 'fx'; } else { R.setBackend('2d', true); R.slow = 'gl'; gDone = true; }
  }
  function fpsTick(now) {
    if (!fpsOn) return;
    if (!fpsEl) { fpsEl = document.createElement('div'); fpsEl.style.cssText = 'position:fixed;left:50%;bottom:calc(6px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;pointer-events:none;font:700 12px/1 Nunito,system-ui,sans-serif;color:#FFE7A3;background:rgba(8,16,38,.78);border:1px solid rgba(255,200,110,.5);border-radius:10px;padding:5px 9px;white-space:nowrap;display:none'; document.body.appendChild(fpsEl); }
    fpsT.push(now); while (fpsT.length > 1 && now - fpsT[0] > 1) fpsT.shift();
    if (fpsT.length > 2 && ((now * 4) | 0) !== fpsEl._q) { fpsEl._q = (now * 4) | 0; var worst = 0; for (var i = 1; i < fpsT.length; i++) worst = Math.max(worst, fpsT[i] - fpsT[i - 1]);
      fpsEl.textContent = (backend === 'gl' ? 'Smooth' : 'Classic') + ' \u00B7 ' + Math.round((fpsT.length - 1) / (now - fpsT[0])) + ' fps \u00B7 slowest ' + Math.round(worst * 1000) + ' ms'; }
    fpsEl.style.display = fpsEl.textContent ? '' : 'none'; // never an empty pill
  }
  // switch between the classic canvas drawing ('2d') and the WebGL drawing ('gl'); returns the one in use (gl falls back to 2d where WebGL 2 is missing)
  R.setBackend = function (name, remember) {
    if (name === 'gl' && !(root.LCGL && LCGL.available())) name = '2d';
    if (name === 'gl') {
      try {
        if (sceneGL && !LCGL.alive()) { sceneGL.remove(); sceneGL = null; }
        if (!sceneGL) { sceneGL = document.createElement('canvas'); sceneGL.id = 'scene-gl'; sceneGL.setAttribute('aria-hidden', 'true'); document.body.insertBefore(sceneGL, document.body.firstChild); LCGL.create(sceneGL); LCGL.onLost = function () { R.setBackend('2d'); try { root.localStorage.setItem('lc-drawing', '2d'); } catch (e) { /* optional */ } }; }
        LCGL.useFx(fxWanted());
        scene = sceneGL; ctx = LCGL.ctx; nctx = LCGL.nctx; night = LCGL.night; backend = 'gl';
      } catch (e) { root.console.error(e); name = '2d'; }
    }
    if (name !== 'gl') { scene = scene2; ctx = scene2.getContext('2d'); night = night2; nctx = nctx2; backend = '2d'; }
    sizeScene(); vigC = null;
    if (L.sw) root.dispatchEvent(new root.Event('resize')); // the pixel budget differs between the two drawings
    if (remember) { try { root.localStorage.setItem('lc-drawing', backend); } catch (e) { /* optional */ } }
    return backend;
  };
  function sizeScene() {
    if (!L.sw) return;
    var dpr = L.dpr, w = Math.round(L.sw * dpr), h = Math.round(L.sh * dpr), on = backend === 'gl';
    [[scene2, !on], [sceneGL, on]].forEach(function (e) {
      var c = e[0]; if (!c) return;
      if (e[1]) { c.style.display = ''; c.width = w; c.height = h; c.style.width = L.sw + 'px'; c.style.height = L.sh + 'px'; }
      else { c.style.display = 'none'; c.width = 1; c.height = 1; }
    });
    if (on) LCGL.size(w, h);
    night.width = Math.round((L.sw + 2 * L.spare) * nsc); night.height = Math.round((L.sh + 2 * L.spare) * nsc);
  }

  // The board is drawn in full board coordinates (terrain cache, sim, night layer) but the canvas is a cropped view:
  // the top CROP rows (decorative deep water, fog spawns above it at y=-1) are scrolled off. L.cy is the crop in css px.
  var CROP = 0, TUCK = 0; // TUCK: the bottom of the last row slides under the bottom bar (nothing interactive lives there)
  R.CROP = CROP; R.TUCK = TUCK;
  // Choose tile size for the available box: min(width / COLS, height / ROWS). Returns {T, bw, bh}.
  R.fit = function (availW, availH) {
    var T = Math.max(20, Math.floor(Math.min(availW / COLS, availH / ROWS)));
    R.tuck = 0;
    return { T: T, bw: T * COLS, bh: T * ROWS };
  };
  // view: { w, h } the screen in css px and { ox, oy } where the board's top left corner sits on it (default: the board alone)
  R.resize = function (T, dpr, view) {
    dpr = Math.min(2, dpr || 1);
    if (backend === 'gl' && view && view.w * view.h * dpr * dpr > 4.2e6) dpr = Math.max(1, Math.sqrt(4.2e6 / (view.w * view.h))); // a very large window: fewer pixels keep the graphics memory in check
    L.T = T; L.dpr = dpr; L.bw = T * COLS; L.bh = T * ROWS;
    L.cy = Math.round(CROP * T); L.vh = L.bh - L.cy - (R.tuck || 0); L.crop = CROP;
    var v = view || { w: L.bw, h: L.vh, ox: 0, oy: 0 };
    L.sw = v.w; L.sh = v.h; L.ox = Math.round(v.ox * dpr) / dpr; L.oy = Math.round(v.oy * dpr) / dpr; L.spare = Math.ceil(T * 0.25);
    var cells = function (gap) { return Math.max(0, Math.min(8, Math.ceil((gap + L.spare) / T))); };
    L.pad = { l: cells(L.ox), r: cells(L.sw - L.ox - L.bw), t: cells(L.oy), b: cells(L.sh - L.oy - L.vh) };
    nsc = 0.5; sizeScene();
    cv.width = L.bw; cv.height = L.vh;
    cv.style.width = L.bw + 'px'; cv.style.height = L.vh + 'px';
    // the night mask is soft, so it lives at about half resolution; it covers the screen and the spare
    vigC = null;
    if (Art.T !== T || Art.dpr !== dpr) { buildSprites(T, dpr); if (backend === 'gl') LCGL.sweep(); }
    LCTerrain.invalidate();
  };

  // just the board, cut out of the screen-wide picture (for the share card)
  R.boardImage = function () {
    var d = L.dpr, c = mk(L.bw * d, L.vh * d);
    if (backend === 'gl' && lastDraw) R.draw(lastDraw[0], lastDraw[1], lastDraw[2], true); // the picture is only readable in the task that drew it
    c.getContext('2d').drawImage(scene, Math.round(L.ox * d), Math.round(L.oy * d), c.width, c.height, 0, 0, c.width, c.height);
    return c;
  };
  // the whole screen (plus the shake spare), in board px
  function fillScreen(style) { ctx.fillStyle = style; ctx.fillRect(-L.ox - L.spare, -L.oy - L.spare, L.sw + 2 * L.spare, L.sh + 2 * L.spare); }
  function screenLayer(c2) { c2.setTransform(nsc, 0, 0, nsc, (L.ox + L.spare) * nsc, (L.oy - L.cy + L.spare) * nsc); }
  function blitLayer(img) { ctx.drawImage(img, -L.ox - L.spare, L.cy - L.oy - L.spare, L.sw + 2 * L.spare, L.sh + 2 * L.spare); }

  // pointer (css px relative to canvas) -> tile coordinates
  R.toTile = function (px, py) { return { x: px / L.T, y: (py + L.cy) / L.T }; };

  // ---------- helpers ----------
  function spr(name, x, y, w, h) { var s = Art.spr[name]; if (s) ctx.drawImage(s, x, y, w, h); }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // ---------- effects ----------
  R.addPart = function (x, y, vx, vy, life, size, color, glow) {
    if (parts.length > 260) parts.shift();
    parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, glow: glow });
  };
  R.addText = function (x, y, txt, color, size) {
    if (texts.length > 40) texts.shift();
    var t = { x: x, y: y, txt: txt, color: color, t: 0, max: 1.0, size: size || 15, rise: 0.8 };
    texts.push(t);
    if (/^x\d/.test(txt)) texts.forEach(function (q) { if (q.sum != null) duck(q, t); }); // the pop count sits above, the shells below
    return t;
  };
  function textY(t) { return t.y - t.t / t.max * t.rise; }
  function duck(shells, pop) { if (Math.abs(shells.x - pop.x) < 2 && Math.abs(textY(shells) - textY(pop)) < 0.9) shells.y += textY(pop) + 0.9 - textY(shells); }
  // kills that land close together add up in one rising number beside the group
  function reward(e) {
    var i, q;
    for (i = texts.length - 1; i >= 0; i--) {
      q = texts[i];
      if (q.sum != null && lastNow - q.last < 0.4 && lastNow - q.first < 1.2 && Math.hypot(q.x - e.x, q.gy - e.y) < 3) break;
    }
    if (i < 0) {
      q = R.addText(e.x, e.y + 0.1, '', '#FFC1A8', e.boss ? 20 : 14);
      q.sum = 0; q.n = 0; q.first = lastNow; q.gy = e.y; q.rise = 0.55;
    }
    q.n++; q.sum += e.reward; q.last = lastNow; q.txt = '+' + q.sum;
    q.x += (e.x - q.x) / q.n; q.t = Math.min(q.t, 0.12);
    if (q.n > 1) q.size = Math.max(q.size, Math.min(20, 15 + q.n));
    texts.forEach(function (p) { if (/^x\d/.test(p.txt)) duck(q, p); });
  }
  // "-1" where the fog got away: on its road by the screen's edge, inside the safe area, clear of the buttons and the street lamps
  function leakText(e) {
    var a = LC.ROUTE.low, b = LC.ROUTE.high;
    function endOf(R2) { return R2.pts[R2.pts.length - 1]; }
    function off(R2) { return Math.hypot(endOf(R2).x - e.x, endOf(R2).y - e.y); }
    var R2 = off(a) <= off(b) ? a : b, p = endOf(R2), d = R2.d1, T = L.T, app = document.getElementById('app').getBoundingClientRect();
    var k = d.dx > 0.5 ? (app.right - 24 - L.ox) / T - p.x : d.dx < -0.5 ? p.x - (app.left + 24 - L.ox) / T : (Math.min(app.bottom, L.sh) - 18 - L.oy + L.cy) / T - p.y;
    var els = [].slice.call(document.querySelectorAll('#app button, #stats, #bonus')).map(function (el) { return el.getBoundingClientRect(); }).filter(function (r) { return r.width > 0; });
    function clear(x, y) {
      var sx = L.ox + x * T, sy = L.oy - L.cy + y * T;
      return !els.some(function (r) { return sx + 18 > r.left && sx - 18 < r.right && sy + 14 > r.top && sy - 24 < r.bottom; }) &&
        !LC.LAMPS.some(function (l) { return Math.abs(x - l[0] - 0.5) < 0.6 && y > l[1] - 0.3 && y < l[1] + 1.3; });
    }
    var x = p.x + d.dx * k, y = p.y + d.dy * k;
    for (; k > -2 && !clear(x, y); k -= 0.2) { x = p.x + d.dx * k; y = p.y + d.dy * k; }
    var q = texts.filter(function (t) { return t.lost && Math.abs(t.x - x) < 1 && Math.abs(t.y - y) < 1; })[0];
    if (!q) { q = R.addText(x, y, '', '#FF6B6B', 20); q.lost = 0; q.rise = 0.3; q.max = 1.4; }
    q.lost += e.n; q.txt = '-' + q.lost; q.t = 0;
  }
  R.addFx = function (kind, x, y, r, dur, extra) { if (fxs.length > 60) fxs.shift(); var f = { kind: kind, x: x, y: y, r: r, t: 0, dur: dur || 0.4 }; if (extra) for (var k in extra) f[k] = extra[k]; fxs.push(f); };

  R.clearFx = function () { sweep = null; hush = null; far = null; ghosts.length = 0; watched.length = 0; pops.length = 0; parts.length = 0; fxs.length = 0; texts.length = 0; blobs.length = 0; lights.length = 0; zones.length = 0; shakeV = 0; };

  function deathFx(e) {
    var big = e.boss || e.type === 'fogwhale' || e.type === 'oldfog', i, n = cnt(big ? 10 : 2);
    addPop(e);
    for (i = 0; i < n; i++) addBlob('warm', e.x + rnd(-0.25, 0.25) * (big ? 3 : 1), e.y + rnd(-0.1, 0.15), rnd(-0.15, 0.15), -rnd(0.5, 1.1), rnd(0.7, 1.1), 0.18, 0.06, 0.9, true, rnd(0.15, 0.3), rnd(0, 6.28));
    if (big) { addLight(e.x, e.y, 2.6, 0.35, 0.45); R.addFx('ring', e.x, e.y, 1.6, 0.6); if (!reduced()) shakeV = Math.max(shakeV, 0.6); }
  }
  function muzzleFx(type, t) {
    var m = muzzle(t), i, a = t.angle || 0;
    if (type === 'harpoon') {
      R.addFx('streak', m.x, m.y, 0.7, 0.14, { a: a });
      for (i = 0; i < cnt(3); i++) R.addPart(m.x, m.y, Math.cos(a + rnd(-0.5, 0.5)) * rnd(1.5, 3), Math.sin(a + rnd(-0.5, 0.5)) * rnd(1.5, 3), 0.2, 0.035, '#FFFFFF', true);
      addLight(m.x, m.y, 1.1, 0.16, 0.5);
    } else if (type === 'mortar') {
      for (i = 0; i < cnt(3); i++) addBlob('smoke', m.x + rnd(-0.08, 0.08), m.y, rnd(-0.2, 0.2), -rnd(0.4, 0.8), rnd(0.6, 0.9), 0.1, 0.36, 0.5, false);
      addBlob('orange', m.x, m.y, 0, 0, 0.14, 0.7, 0.4, 0.95, true);
      addBlob('white', m.x, m.y, 0, 0, 0.08, 0.35, 0.2, 0.9, true);
      for (i = 0; i < cnt(4); i++) R.addPart(m.x, m.y, rnd(-1.2, 1.2), -rnd(0.8, 2), 0.3, 0.04, '#FFB070', true);
      addLight(m.x, m.y, 1.7, 0.24, 0.8);
    } else if (type === 'net') {
      R.addFx('rope', m.x, m.y, 0.8, 0.22, { a: a });
      addLight(m.x, m.y, 0.8, 0.16, 0.3);
    }
  }

  R.onEvent = function (e, G) {
    var i, a;
    switch (e.k) {
      case 'kill':
        deathFx(e);
        if (e.boss) for (i = 0; i < cnt(14); i++) {
          a = Math.random() * 6.283; var sp = rnd(0.6, 3.5);
          R.addPart(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.3, 0.55), rnd(0.04, 0.09), '#CDB8FF', true);
        }
        reward(e);
        break;
      case 'shoot': kick(e.t); muzzleFx(e.type, e.t); break;
      case 'hit': addZone(e.x, e.y, 0.6, '#FFF6D8'); break;
      case 'burst': R.addFx('burst', e.x, e.y, e.r, 0.45); addZone(e.x, e.y, e.r + 0.3, '#FF9A55'); addLight(e.x, e.y, e.r * 1.8, 0.3, 0.7); break;
      case 'flash': R.addFx('spotwarn', e.x, e.y, G ? burstR(G) : e.r || 1.3, 0.3); break;
      case 'lburst':
        R.addFx('spotland', e.x, e.y, e.r, 0.65, { seed: Math.random() * 6.283 }); addZone(e.x, e.y, e.r + 0.3, '#FFE9A0');
        addLight(e.x, e.y, e.r * 1.4, 0.4, 0.45); // enough to lift the night, not enough to wash the burst out
        if (e.n >= 4) R.addText(e.x, e.y - 0.8, 'x' + e.n, '#FFE9A0', 24);
        break;
      case 'net': R.addFx('net', e.x, e.y, e.r, 0.5); addZone(e.x, e.y, e.r + 0.3, '#7FE6D2'); break;
      case 'bell':
        kick(e.t); R.addFx('ring', e.t.x, e.t.y, e.range, 0.7); R.addFx('ring', e.t.x, e.t.y - 0.25, 0.85, 0.32);
        addZone(e.t.x, e.t.y, e.range, '#FFE08A'); addLight(e.t.x, e.t.y - 0.25, 2, 0.35, 0.7);
        break;
      case 'stormbell': R.addFx('ring', LC.LAMP_POS.x, LC.LAMP_POS.y, 9, 1.0); R.addFx('ring', LC.LAMP_POS.x, LC.LAMP_POS.y, 6, 0.7); break;
      case 'place':
        kick(e.t); e.t._k0 = lastNow + 0.2;
        R.addFx('dust', e.t.x, e.t.y + 0.38, 0.8, 0.45, { delay: 0.16 });
        for (i = 0; i < cnt(5); i++) { a = i / 5 * 6.283 + Math.random(); addBlob('dust', e.t.x + Math.cos(a) * 0.2, e.t.y + 0.4, Math.cos(a) * 0.9, Math.sin(a) * 0.25 - 0.1, 0.5, 0.1, 0.32, 0.55, false, 0.16); }
        break;
      case 'upgrade':
        for (i = 0; i < cnt(14); i++) { a = Math.random() * 6.283; R.addPart(e.t.x + Math.cos(a) * 0.15, e.t.y - 0.1, Math.cos(a) * rnd(0.4, 1.6), Math.sin(a) * rnd(0.4, 1.6) - 0.9, rnd(0.55, 0.9), 0.055, i % 3 ? '#FFD98A' : '#FFFFFF', true); }
        R.addFx('ring', e.t.x, e.t.y, 1.0, 0.5); R.addFx('glow', e.t.x, e.t.y - 0.1, 1.5, 0.6);
        addLight(e.t.x, e.t.y - 0.1, 2.2, 0.6, 0.8);
        break;
      case 'sell': R.addText(e.t.x, e.t.y - 0.3, '+' + e.v, '#FFC1A8', 15); break;
      case 'horn':
        kick(e.t); R.addFx('horn', e.t.x, e.t.y, e.range, 0.8); R.addFx('ring', e.t.x, e.t.y - 0.2, 0.9, 0.3);
        addZone(e.t.x, e.t.y, e.range, '#CFEFFF'); addLight(e.t.x, e.t.y - 0.2, 1.6, 0.3, 0.55);
        break;
      case 'crab':
        kick(e.t); R.addFx('crab', e.x, e.y, 0.6, 0.55, { sx: e.t.x, sy: e.t.y }); addZone(e.x, e.y, 0.6, '#8FE3FF');
        for (i = 0; i < cnt(6); i++) R.addPart(e.x, e.y, rnd(-1.4, 1.4), rnd(-1.8, -0.2), 0.5, 0.05, '#BFF3FF', true);
        for (i = 0; i < cnt(3); i++) { addBlob('water', e.t.x + rnd(-0.15, 0.15), e.t.y - 0.1, rnd(-0.4, 0.4), -rnd(0.5, 1), 0.45, 0.1, 0.25, 0.7, true); addBlob('water', e.x + rnd(-0.15, 0.15), e.y, rnd(-0.5, 0.5), -rnd(0.4, 1), 0.5, 0.12, 0.3, 0.7, true); }
        R.addFx('dust', e.x, e.y + 0.1, 0.6, 0.45, { col: '190,240,255' });
        break;
      case 'snare':
        kick(e.t); R.addFx('snare', e.x, e.y, 0.6, 0.6);
        for (i = 0; i < cnt(7); i++) { a = Math.random() * 6.283; R.addPart(e.t.x, e.t.y + 0.1, Math.cos(a) * rnd(0.5, 1.4), Math.sin(a) * rnd(0.3, 0.9) - 0.7, rnd(0.4, 0.7), 0.045, i % 2 ? '#6FDC8C' : '#46C77E', false); }
        addBlob('green', e.t.x, e.t.y, 0, -0.2, 0.4, 0.2, 0.6, 0.45, true);
        break;
      case 'mill':
        R.addText(e.t.x, e.t.y - 0.45, '+' + e.v, '#FFC1A8', 15);
        for (i = 0; i < cnt(6); i++) R.addPart(e.t.x + rnd(-0.3, 0.3), e.t.y, rnd(-0.4, 0.4), rnd(-1.5, -0.5), 0.6, 0.05, '#FFD98A', true);
        break;
      case 'crack': for (i = 0; i < cnt(8); i++) { a = Math.random() * 6.283; R.addPart(e.x, e.y, Math.cos(a) * 2, Math.sin(a) * 2, 0.45, 0.07, '#D8E6FF', false); } break;
      case 'split': for (i = 0; i < cnt(8); i++) { a = i / 8 * 6.283; R.addPart(e.x, e.y, Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0.4, 0.06, '#BFF3FF', true); } R.addFx('ring', e.x, e.y, 0.7, 0.4); break;
      case 'leak':
        leakText(e);
        var lx = Math.max(0.4, Math.min(COLS - 0.4, e.x)), ly = Math.max(0.4, Math.min(ROWS - 0.4, e.y));
        R.addFx('leakcue', lx, ly, 1.1, 0.8);
        break;
      case 'gift':
        if (sweep && sweep.to === 'high') sweep.gift = e.n; else if (hush) hush.gift = e.n; else washedUp(e.n, ROWS * 0.68); // the sweep tells it as the water gets there
        break;
      // Uncharted Coast finds: explosions, breaking surf and shells they pay
      case 'boom': R.addFx('burst', e.x, e.y, e.r, 0.45); addZone(e.x, e.y, e.r + 0.3, '#FF9A55'); addLight(e.x, e.y, e.r * 1.8, 0.3, 0.7); break;
      case 'surf': R.addFx('ring', e.x, e.y, 0.7, 0.5); for (i = 0; i < cnt(4); i++) addBlob('water', e.x + rnd(-0.2, 0.2), e.y, rnd(-0.4, 0.4), -rnd(0.5, 1), 0.5, 0.12, 0.3, 0.7, true); break;
      case 'pay': R.addText(e.x, e.y - 0.3, '+' + e.v, '#FFC1A8', 16); break;
      case 'snuff': break;
    }
  };

  function washedUp(n, y, at) {
    var x = at || 3.4, t = R.addText(x, y - 0.12, '+' + n + ' shells washed up', '#FFE9B0', 22);
    t.max = 1.9; t.rise = 0;
    for (var i = 0; i < cnt(22); i++) R.addPart(x + rnd(-2.4, 2.4), y + rnd(-0.12, 0.12), rnd(-0.25, 0.25), -rnd(0.2, 0.9), rnd(0.9, 1.7), 0.07, '#FFD98A', true);
    return t;
  }

  // ---------- the tide turns: the water sweeps the sand, about two and a half seconds ----------
  // Drawn from one clock (seconds), so it runs the same at either game speed, stops while paused, and a tap hurries it along.
  var sweep = null, warned = null; // warned: the coming tide the last frame was showing
  R.tideSweep = function (G, to, first) {
    hush = null;
    if (reduced()) { // the plain fade; on a first tide the words still take turns: the tide line, the shells, then the tip
      sweep = null;
      if (first && to === 'high') { hush = { t: 0, dur: 1.8, rate: 1, gift: 0, G: G }; texts = texts.filter(function (q) { return q.txt.indexOf('Wave ') !== 0; }); }
      return;
    }
    var top = ROWS, r;
    for (r = 0; r < ROWS; r++) if (/[SI]/.test(LC.MAP[r])) { top = r; break; }
    var high = to === 'high', lead = high ? (first ? 0.5 : 0.25) : 0.15, travel = high ? (first ? 2.3 : 1.85) : 1.35, settle = high ? (first ? 0.5 : 0.4) : 0.25;
    sweep = { to: to, t: 0, lead: lead, travel: travel, settle: settle, dur: lead + travel + settle, y0: top - 0.7, y1: ROWS + L.pad.b + 0.7, rate: 1, G: G, front: 0, p: 0, sea: 0, warn: warned };
    sweepStep(0);
    if (first) texts = texts.filter(function (q) { return q.txt.indexOf('Wave ') !== 0; }); // nothing else talks over the first tide
  };
  var hush = null; // reduced motion's stand-in for the sweep: nothing moves, but what follows the tide waits its turn
  R.sweeping = function () { return !!(sweep || hush); };
  R.sweepTime = function () { return sweep ? { t: sweep.t, dur: sweep.dur } : null; };
  R.hurryTide = function () { if (sweep) sweep.rate = 5; if (hush) hush.rate = 5; };
  function hushStep(dt) {
    var h = hush; h.t += dt * h.rate;
    if (h.gift && h.t >= h.dur) { var at = clearSpot(h.G); washedUp(h.gift, at.y, at.x); h.gift = 0; h.dur = h.t + 1.9; return; }
    if (h.t >= h.dur) hush = null;
  }
  // a place on the board for a few words, with no tower under them
  function clearSpot(G) {
    var xs = [3.4, 8, 12.6, 5.7, 10.3], ys = [ROWS * 0.68, ROWS * 0.82, ROWS * 0.55, ROWS * 0.42], best = null;
    ys.forEach(function (y) {
      xs.forEach(function (x) {
        var n = 0; G.towers.forEach(function (t) { if (Math.abs(t.x - x) < 3.2 && Math.abs(t.y - y) < 1) n++; });
        if (!best || n < best.n) best = { x: x, y: y, n: n };
      });
    });
    return best;
  }
  function sweepStep(dt) {
    var w = sweep; w.t += dt * w.rate;
    var k = Math.max(0, Math.min(1, (w.t - w.lead) / w.travel)); k = k * k * (3 - 2 * k);
    w.p = k;
    // the open sea changes colour and gets its new lane softly: early on the way in, late on the way out
    w.sea = ease(w.to === 'high' ? w.t / (w.lead + 0.4 * w.travel) : (w.dur - w.t) / (w.settle + 0.4 * w.travel));
    w.front = w.to === 'high' ? w.y0 + (w.y1 - w.y0) * k : w.y1 - (w.y1 - w.y0) * k;
    if (w.gift && w.front >= ROWS * 0.55) { w.note = washedUp(w.gift, w.front); w.gift = 0; }
    if (w.note) w.note.y = Math.min(ROWS - 0.45, w.front - 0.12); // the words ride the wet line
  }
  // the waterline, in board tiles: a gently rolling edge
  function frontAt(x) { var w = sweep, a = w.to === 'high' ? 1 : 0.7; return w.front + a * (0.24 * Math.sin(x * 1.15 + w.t * 2.6) + 0.1 * Math.sin(x * 2.9 - w.t * 4.1)); }
  // is the sand under this tower covered right now, as the eye sees it
  function underWater(t) {
    var ch = LC.terrain(t.c, t.r);
    if (ch !== 'S') return false;
    return sweep ? frontAt(t.c + 0.5) > t.r + 0.72 : LC.isWaterlogged(sweep ? sweep.G : root.App.G, t);
  }
  // foam rides the edge where it crosses sand (and faintly on open water), with a shine of wet sand behind it
  function drawFoam(now) {
    var w = sweep, v = LCTerrain.view(); if (!v) return;
    var T = L.T, x0 = -L.pad.l, x1 = COLS + L.pad.r, step = 0.2, x, dir = w.to === 'high' ? -1 : 1;
    var fade = Math.min(1, w.t / 0.3) * Math.min(1, (w.dur - w.t) / 0.35);
    function kind(x, y) { var r = Math.floor(y) + v.Y, c = Math.floor(x) + v.X; if (r < 0 || r >= v.MAP.length || c < 0 || c >= v.cols) return ''; return v.MAP[r].charAt(c); }
    function line(off, width, col, alpha, onWater) {
      ctx.strokeStyle = col; ctx.lineWidth = width * T; ctx.globalAlpha = alpha * fade; ctx.beginPath();
      var pen = false;
      for (x = x0; x <= x1 + 0.001; x += step) {
        var f = frontAt(x), y = f + off * dir + 0.04 * Math.sin(x * 7 + w.t * 5), k = kind(x, f);
        var on = k === 'S' || k === 'I' || (onWater && (k === 'W' || k === 'D')) || /[SI]/.test(kind(x - 0.35, f) + kind(x + 0.35, f)); // the drawn beach bulges past its squares
        if (on) { if (pen) ctx.lineTo(x * T, y * T); else { ctx.moveTo(x * T, y * T); pen = true; } } else pen = false;
      }
      ctx.stroke();
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    line(0.55, 0.95, '#7FD8F0', 0.16, false);
    line(0.3, 0.34, '#BDEBFF', 0.3, false);
    line(0, 0.34, '#BDEBFF', 0.45, false);
    line(0, 0.17, '#FFFFFF', 0.95, false);
    line(0.34, 0.06, '#FFFFFF', 0.55 * Math.min(1, (w.front - w.y0) / 1.5), true); // not a lone squiggle across the deep sea before it moves
    ctx.fillStyle = '#FFFFFF';
    for (var i = 0; i < 60; i++) {
      x = x0 + hs(i * 1.7) * (x1 - x0);
      var k2 = kind(x, frontAt(x)); if (k2 !== 'S' && k2 !== 'I') continue;
      var ph = (w.t * (1.3 + hs(i)) + hs(i * 3.1)) % 1;
      ctx.globalAlpha = (1 - ph) * 0.9 * fade;
      ctx.beginPath(); ctx.arc(x * T, (frontAt(x) + dir * ph * 0.5 + (hs(i * 5.3) - 0.5) * 0.2) * T, T * (0.025 + 0.035 * hs(i * 9)), 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }

  // ---------- the Old Fog, far out at sea, once the last fog of Night 4 is popped ----------
  // Two parts on one clock: the pass (it comes, stops, and looks at your light) and, behind the ending card, the leaving (it
  // turns away and drifts off small towards the horizon). No fog is left on the sea by then, so it covers nothing in play.
  // Everything here is drawn after the night shading: the haze is baked into its picture and its stolen lamps stay warm.
  var far = null, farS = null;
  var FAR = { pass: 4, come: 2.3, x0: 6.6, x1: 9.6, w: 2.9, x2: 6.9, w2: 2.15, turn: 1.1, gone: 9 };
  R.oldFogStart = function (stays) { far = { t: 0, g: -1, stays: stays }; farPose(); }; // stays: the ending card follows, on the same sea
  R.oldFog = function () { return far; };
  R.oldFogLeave = function () { if (far && far.g < 0) far.g = 0; }; // the ending card is up: it has seen enough
  R.oldFogClear = function () { far = null; };
  function ease(k) { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); }
  function farPose() {
    var f = far, still = reduced();
    f.a = Math.min(1, f.t / 0.7);
    f.look = ease((f.t - 1.6) / 0.8); // the light finds it, and it looks back
    f.x = still ? FAR.x1 : FAR.x0 + (FAR.x1 - FAR.x0) * (1 - Math.pow(1 - Math.min(1, f.t / FAR.come), 2));
    f.w = FAR.w; f.turned = 0; // 0 faces right, towards the lighthouse; 1 faces away
    if (still && !f.stays) f.a *= 1 - ease((f.t - 3.3) / 0.7); // reduced motion: with no ending card to come, it fades out again
    if (f.g < 0) return;
    var away = ease((f.g - FAR.turn - 0.3) / FAR.gone);
    if (still) { f.a *= 1 - ease((f.g - FAR.turn) / 1.6); return; } // reduced motion: it simply fades away, where it is
    f.turned = ease((f.g - FAR.turn) / 0.9);
    f.look *= 1 - ease((f.g - FAR.turn) / 0.6);
    f.x = FAR.x1 + (FAR.x2 - FAR.x1) * away; f.w = FAR.w + (FAR.w2 - FAR.w) * away;
  }
  function farStep(dt) { far.t += dt; if (far.g >= 0) far.g += dt; farPose(); }
  // the body, sunk into the night and the haze
  function farSprite() {
    var key = L.T + ':' + L.dpr;
    if (farS && farS.key === key) return farS;
    var w = FAR.w * L.T * L.dpr, h = w * 0.75, body = raster('enemy-oldfog-far', w, h), x = body.getContext('2d');
    x.globalCompositeOperation = 'source-atop';
    var g = x.createLinearGradient(0, 0, 0, body.height);
    g.addColorStop(0, 'rgba(26,48,98,0.34)'); g.addColorStop(0.55, 'rgba(34,62,112,0.42)'); g.addColorStop(1, 'rgba(46,88,136,0.85)');
    x.fillStyle = g; x.fillRect(0, 0, body.width, body.height);
    var mist = mk(w * 1.5, h * 0.5), m = mist.getContext('2d');
    m.translate(mist.width / 2, mist.height / 2); m.scale(mist.width / 2, mist.height / 2);
    var mg = m.createRadialGradient(0, 0, 0, 0, 0, 1);
    mg.addColorStop(0, 'rgba(120,165,205,0.6)'); mg.addColorStop(0.55, 'rgba(100,145,195,0.3)'); mg.addColorStop(1, 'rgba(90,130,185,0)');
    m.fillStyle = mg; m.fillRect(-1, -1, 2, 2);
    farS = { key: key, body: body, lamps: raster('fx-oldfog-lamps', w, h), mist: mist };
    return farS;
  }
  function farBody(sp, cx, y, w, h, face, share, now) {
    var i, lamps = [[100, 62], [122, 68], [146, 56]], eyes = [[32, 90], [68, 91]], a = far.a * share, still = reduced();
    ctx.save();
    ctx.translate(cx, y); ctx.scale(-face, 1); // the drawing faces left
    ctx.globalAlpha = 0.86 * a;
    ctx.drawImage(sp.body, -w / 2, 0, w, h);
    ctx.globalAlpha = a;
    ctx.drawImage(sp.lamps, -w / 2, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < lamps.length; i++) {
      var lx = (lamps[i][0] - 7) / 192 * w - w / 2, ly = lamps[i][1] / 144 * h, r = w * (0.17 + (still ? 0 : 0.012 * Math.sin(now * 3 + i * 2)));
      ctx.globalAlpha = a; ctx.drawImage(warmS, lx - r, ly - r, r * 2, r * 2);
      ctx.drawImage(warmS, lx - r * 0.5, ly - r * 0.5, r, r);
    }
    for (i = 0; i < eyes.length; i++) {
      var r2 = w * 0.08;
      ctx.globalAlpha = (0.25 + 0.45 * far.look) * a; ctx.drawImage(coolS, (eyes[i][0]) / 192 * w - w / 2 - r2, eyes[i][1] / 144 * h - r2, r2 * 2, r2 * 2);
    }
    ctx.restore();
  }
  function drawFar(now) {
    if (!far) return;
    var T = L.T, sp = farSprite(), w = far.w * T, h = w * 0.75, still = reduced();
    if (far.a <= 0) return;
    // the top of the drawing (0.12 down its box) stays inside the screen, and on a tall screen it sits out beyond the board
    var top = Math.max(-0.55, (L.cy - L.oy) / T) + 0.1, cx = far.x * T, y = top * T - h * 0.12 + (still ? 0 : (Math.sin(now * 0.9) + 1) * T * 0.035);
    // turning round is one picture fading into its mirror image, so it never squashes to a sliver
    var k = far.turned;
    if (k < 1) farBody(sp, cx, y, w, h, 1, 1 - k * k, now);
    if (k > 0) farBody(sp, cx, y, w, h, -1, 1 - (1 - k) * (1 - k), now);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.8 * far.a;
    var drift = still ? 0 : Math.sin(now * 0.35) * T * 0.12;
    ctx.drawImage(sp.mist, cx - w * 0.75 + drift, y + h * 0.7, w * 1.5, h * 0.5);
    ctx.globalAlpha = 1;
  }
  // your lighthouse's own beam, reaching out to find it
  function seaBeam(c2, rgb, alpha, spread) {
    var T = L.T, ox = LC.LAMP_POS.x * T, oy = LC.LAMP_POS.y * T, tx = far.x * T, ty = 1.1 * T; // it stays on the Old Fog as it goes
    if (reduced() && far.g >= 0) alpha *= far.a; // and goes out with it where nothing may glide
    var find = reduced() ? 1 : ease((far.t - 0.2) / 1.8), a = Math.atan2(ty - oy, tx - ox) - 0.55 * (1 - find), len = Math.hypot(tx - ox, ty - oy) + 2.5 * T;
    var g = c2.createLinearGradient(ox, oy, ox + Math.cos(a) * len, oy + Math.sin(a) * len);
    g.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')'); g.addColorStop(0.75, 'rgba(' + rgb + ',' + alpha * 0.45 + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c2.fillStyle = g;
    for (var i = 0; i < 3; i++) { // three wedges, one inside the next, so the edges are soft
      var half = spread * (1 - i * 0.3);
      c2.beginPath(); c2.moveTo(ox, oy); c2.arc(ox, oy, len, a - half, a + half); c2.closePath(); c2.fill();
    }
  }
  function drawSeaBeam() {
    if (!far) return;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, far.t / 0.9);
    seaBeam(ctx, R.beamRGB || '255,226,150', 0.13, 0.11);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }

  // ---------- main draw ----------
  var tileShade = [];
  function drawTerrain(G, now) {
    LCTerrain.draw(ctx, G, now, { L: L, spr: Art.spr, LC: LC, COLS: COLS, ROWS: ROWS, sweep: sweep ? { to: sweep.to, front: frontAt, p: sweep.p, sea: sweep.sea } : null });
  }

  function routeAlpha(G, which) {
    var a = which === 'high' ? G.tideAnim : 1 - G.tideAnim;
    return a;
  }

  function drawRoutes(G, now) {
    var T = L.T, R2, A, s, p = {}, i;
    ['low', 'high'].forEach(function (name) {
      A = routeAlpha(G, name);
      var lit = 1e9; // how far along the route is showing
      if (sweep) {
        if (name === sweep.to) { A = 1; lit = LC.ROUTE[name].len * Math.max(0, Math.min(1, (sweep.p - 0.12) / 0.83)); }
        else A = Math.max(0, 1 - sweep.p * 2.2);
      }
      if (far) A *= Math.max(0, 1 - far.t * 2);
      if (A < 0.02) return;
      R2 = LC.ROUTE[name];
      // water flow shimmer on water route cells; as the tide turns it comes and goes with the water, not with the drawn road
      var wa = sweep ? (name === sweep.to ? sweep.p : 1 - sweep.p) : A;
      if (wa > 0.02) {
        var cells = R2.cells;
        for (var k in cells) {
          var c = k % COLS, r = (k / COLS) | 0, ch = LC.MAP[r].charAt(c);
          if ((ch !== 'W' && ch !== 'D') || !LCTerrain.wet(c + 0.5, r + 0.5, name)) continue;
          ctx.save(); ctx.beginPath(); ctx.rect(c * T, r * T, T, T); ctx.clip();
          ctx.fillStyle = 'rgba(255,255,255,' + (0.1 * wa).toFixed(3) + ')';
          for (i = 0; i < 3; i++) {
            var oy = ((now * 0.9 + i / 3) % 1) * T * 1.4 - T * 0.2;
            var bx = 0.22 + i * 0.26;
            if (LCTerrain.wet(c + bx, r + oy / T, name) && LCTerrain.wet(c + bx, r + oy / T + 0.32, name)) ctx.fillRect(c * T + T * bx, r * T + oy, Math.max(2, T * 0.06), T * 0.32);
          }
          ctx.restore();
        }
      }
      var alpha = A * 0.75;
      var gap = 0.55, off = (now * 0.9) % gap;
      if (sweep && name === sweep.to && lit > 0.05) { // a warm trail runs along the new way, brightest at its head
        ctx.globalCompositeOperation = 'lighter';
        var glow = Math.min(1, (sweep.dur - sweep.t) / 0.5);
        for (s = 0; s < lit; s += 0.4) {
          LC.pointAt(R2, s, p);
          var head = Math.max(0, 1 - (lit - s) / 2.5), rr = T * (0.3 + 0.35 * head);
          ctx.globalAlpha = (0.22 + 0.6 * head) * glow; ctx.drawImage(warmS, p.x * T - rr, p.y * T - rr, rr * 2, rr * 2);
        }
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      }
      for (s = off; s < Math.min(R2.len, lit); s += gap) {
        LC.pointAt(R2, s, p);
        if (p.y < 0.2 || p.y > ROWS - 0.2) continue;
        var near = Math.min(1, Math.min(s, R2.len - s) / 0.8);
        var x = p.x * T, y = p.y * T;
        ctx.fillStyle = 'rgba(255,245,214,' + (alpha * 0.9 * near).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x, y, T * 0.045, 0, 6.283); ctx.fill();
      }
      // arrows every ~2.2 tiles
      var ar = (now * 0.9) % 2.2;
      for (s = ar; s < Math.min(R2.len, lit); s += 2.2) {
        LC.pointAt(R2, s, p);
        if (p.y < 0.4 || p.y > ROWS - 0.4) continue;
        var ang = Math.atan2(p.dy, p.dx);
        ctx.save(); ctx.translate(p.x * T, p.y * T); ctx.rotate(ang);
        ctx.fillStyle = 'rgba(255,240,200,' + (alpha * 0.9).toFixed(3) + ')';
        ctx.shadowColor = 'rgba(255,214,120,0.9)'; ctx.shadowBlur = T * 0.2;
        ctx.beginPath(); ctx.moveTo(T * 0.16, 0); ctx.lineTo(-T * 0.09, -T * 0.13); ctx.lineTo(-T * 0.03, 0); ctx.lineTo(-T * 0.09, T * 0.13); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    });
  }

  // the tide the fog's way is about to change to, when the player should be shown it: in the whole prep before the wave that ends
  // with a turn, during that whole wave, and while the Old Fog is pulling the tide. Night 1's first flood is a surprise.
  function comingTide(G) {
    if (sweep || far || G.tideAnim !== (G.tide === 'high' ? 1 : 0) || (G.phase !== 'prep' && G.phase !== 'wave')) return null;
    if (G.enemies.some(function (e) { return !e.dead && e.turnAt !== undefined; })) return G.tide === 'high' ? 'low' : 'high';
    if (LC.tideTurnsIn(G) !== 1 || (G.night === 1 && G.tideTurns === 0)) return null;
    var after = LC.tideFor(G, (G.phase === 'wave' ? G.wave : G.wave + 1) + 1);
    return after !== G.tide ? after : null;
  }
  R.comingTide = comingTide;
  // the game's own rule for who fires slower at high tide (sim.js towersUpdate): a tower on sand, unless a find makes wet towers
  // faster. Lamp Posts and Tide Mills don't fire at all.
  function willSlow(G, t) {
    return LC.terrain(t.c, t.r) === 'S' && t.type !== 'lamppost' && t.type !== 'tidemill' && (G.un && LC.UN ? LC.UN.wetRate(G) : 0.6) < 1;
  }
  R.willSlow = willSlow;

  // the stretches of the coming road that aren't today's: the same rounded line the road is painted on, run a little way along
  // the shared road at each end, so it visibly leaves today's way and comes back to it
  function comingRuns(v, name) {
    var memo = v.runs || (v.runs = {});
    if (memo[name]) return memo[name];
    var T = v.T, A = v.lanes[name], B = v.lanes[name === 'high' ? 'low' : 'high'], near = {}, own, runs = [], i, j;
    B.forEach(function (q) { near[Math.round(q.x / T * 4) + ',' + Math.round(q.y / T * 4)] = 1; });
    own = A.map(function (q) { var x = Math.round(q.x / T * 4), y = Math.round(q.y / T * 4); for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) if (near[(x + dx) + ',' + (y + dy)]) return false; return true; });
    var lead = 7; // samples of a tenth of a square
    for (i = 0; i < A.length; i++) {
      if (!own[i]) continue;
      for (j = i; j + 1 < A.length && own[j + 1]; j++);
      var a = Math.max(0, i - lead), b = Math.min(A.length - 1, j + lead), last = runs[runs.length - 1];
      if (last && a <= last[1]) last[1] = b; else runs.push([a, b]);
      i = j;
    }
    return (memo[name] = runs.map(function (r) { return A.slice(r[0], r[1] + 1); }));
  }
  // the way the fog will come: a thin line on a soft dark seat along the coming road, small arrowheads every couple of squares and
  // a light running down it. Moonlit blue for the sea coming in, sand gold for it going out. Today's way is marked with dots.
  var SEA = '#55b4ff'; // the sea's blue ("Blue arrows"): the coming way in, and the drop on a tower it will slow
  function drawComing(name, now, fade) {
    var v = LCTerrain.view(); if (!v || !v.lanes) return;
    var T = L.T, runs = comingRuns(v, name), col = name === 'high' ? SEA : '#f2c566', i;
    if (!runs.length) return;
    function lines() { ctx.beginPath(); runs.forEach(function (q) { ctx.moveTo(q[0].x, q[0].y); for (var j = 1; j < q.length; j++) ctx.lineTo(q[j].x, q[j].y); }); }
    var wide = Math.max(2.2, T * 0.075);
    wide *= Math.max(0.01, fade); // on its way out it thins to nothing
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    lines();
    ctx.strokeStyle = 'rgba(5,10,32,0.22)'; ctx.lineWidth = wide * 3.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(5,10,32,0.42)'; ctx.lineWidth = wide * 2.1; ctx.stroke();
    ctx.globalAlpha = 0.92; ctx.strokeStyle = col; ctx.lineWidth = wide; ctx.stroke();
    if (!reduced()) { // the flow: a soft brighter stretch every square and a half, moving the way the fog will
      ctx.setLineDash([T * 0.4, T * 1.1]); ctx.lineDashOffset = -(now * T * 0.7) % (T * 1.5);
      ctx.globalAlpha = 0.75; ctx.strokeStyle = name === 'high' ? '#d4eeff' : '#fffaf0'; ctx.lineWidth = wide * 0.7; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
    var every = 2, at = reduced() ? 1 : (now * 0.7) % every, head = Math.max(4.5, T * 0.15) * fade;
    runs.forEach(function (q) {
      var next = q[0].s + at;
      for (var j = 1; j < q.length - 1; j++) {
        if (q[j].s < next) continue;
        next += every;
        ctx.save(); ctx.translate(q[j].x, q[j].y); ctx.rotate(Math.atan2(q[j + 1].y - q[j - 1].y, q[j + 1].x - q[j - 1].x));
        ctx.beginPath(); ctx.moveTo(-head * 0.55, -head); ctx.lineTo(head * 0.55, 0); ctx.lineTo(-head * 0.55, head);
        ctx.strokeStyle = 'rgba(5,10,32,0.6)'; ctx.lineWidth = wide * 2; ctx.stroke();
        ctx.strokeStyle = col; ctx.lineWidth = wide; ctx.stroke();
        ctx.restore();
      }
    });
    // where it leaves today's way
    var first = runs[0][Math.min(7, runs[0].length - 1)], beat = reduced() ? 0.4 : (now * 0.6) % 1;
    ctx.globalAlpha = (reduced() ? 0.8 : 0.9 * (1 - beat)) * fade;
    ctx.beginPath(); ctx.arc(first.x, first.y, T * (0.14 + 0.32 * beat), 0, 6.283);
    ctx.strokeStyle = col; ctx.lineWidth = wide * 0.7; ctx.stroke();
    ctx.restore();
  }
  // a drop of water on each tower the coming tide will slow
  function drawDrops(G, now) {
    var T = L.T, h = Math.max(15, T * 0.4), w = h * 0.7;
    G.towers.forEach(function (t) {
      if (!willSlow(G, t)) return;
      var x = (t.c + 0.8) * T, y = (t.r + 0.24) * T + (reduced() ? 0 : Math.sin(now * 2.4 + t.c) * h * 0.05);
      ctx.beginPath(); ctx.moveTo(x, y - h * 0.55);
      ctx.bezierCurveTo(x + w * 0.2, y - h * 0.25, x + w * 0.5, y - h * 0.02, x + w * 0.5, y + h * 0.17);
      ctx.arc(x, y + h * 0.17, w * 0.5, 0, Math.PI);
      ctx.bezierCurveTo(x - w * 0.5, y - h * 0.02, x - w * 0.2, y - h * 0.25, x, y - h * 0.55);
      ctx.closePath();
      ctx.strokeStyle = '#06102A'; ctx.lineWidth = Math.max(3, T * 0.08); ctx.lineJoin = 'round'; ctx.stroke();
      ctx.fillStyle = SEA; ctx.fill();
      ctx.beginPath(); ctx.arc(x - w * 0.16, y + h * 0.14, w * 0.14, 0, 6.283); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    });
  }

  function drawTowerSprite(G, t, now, alpha, x, y, landSq) {
    var T = L.T, name = 'tower-' + t.type, wet = t.wet, lift = 0;
    if (sweep && LC.terrain(t.c, t.r) === 'S') {
      wet = underWater(t);
      if (t._wetSeen === undefined) t._wetSeen = sweep.to !== 'high';
      if (wet !== t._wetSeen) { // the edge has just passed: a splash and a bob
        t._wetSeen = wet; t._bob = sweep.t;
        for (var k = 0; k < cnt(9); k++) R.addPart(t.x + rnd(-0.35, 0.35), t.r + 0.85, rnd(-0.7, 0.7), -rnd(0.5, 1.5), rnd(0.35, 0.6), 0.05, '#CFF2FF', true);
        R.addFx('ring', t.x, t.r + 0.8, 0.75, 0.6);
      }
      if (t._bob !== undefined && sweep.t - t._bob < 0.9) { var bk = sweep.t - t._bob; lift = -Math.sin(bk * 10) * (1 - bk / 0.9) * T * 0.13; }
    }
    var br = Math.sin(now * 1.7 + t.id * 1.3) * 0.011;
    var sy = 1 + br, sx = 1 - br * 0.6, ox = 0, oy = 0, rot = 0;
    var ka = t._k0 != null ? (now - t._k0) / KICK : 1;
    if (ka >= 0 && ka < 1) {
      var f = ka < 0.3 ? -ka / 0.3 : -Math.cos((ka - 0.3) / 0.7 * Math.PI * 2.5) * (1 - (ka - 0.3) / 0.7);
      var A = KICK_A[t.type] || 0.12;
      sy += f * A; sx -= f * A * 0.6;
      if (t.type === 'harpoon' || t.type === 'net' || t.type === 'mortar') { var rc = Math.max(0, -f) * T * 0.07; ox = -Math.cos(t.angle) * rc; oy = -Math.sin(t.angle) * rc * 0.5; }
      if (t.type === 'bell') rot = Math.sin(ka * Math.PI * 3) * (1 - ka) * 0.14;
    }
    if (t.type === 'bell') rot += Math.sin(now * 1.6 + t.id) * 0.022;
    if (landSq) { sy *= 1 - landSq; sx *= 1 + landSq * 0.6; }
    sx += t.flash * 0.06; sy += t.flash * 0.06;
    var spr2 = Art.spr[wet ? name + '-wet' : name];
    ctx.save();
    ctx.globalAlpha = t.doused > G.t ? alpha * 0.45 : alpha;
    ctx.translate(x + T / 2 + ox, y + T + oy + lift);
    if (rot) ctx.rotate(rot);
    ctx.scale(sx, sy);
    ctx.drawImage(spr2, -T / 2, -T, T, T);
    if (t.flash > 0.02) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha * t.flash * 0.45; ctx.drawImage(spr2, -T / 2, -T, T, T); }
    ctx.restore();
  }

  // small idle life drawn over a tower: lantern flicker, tide mill wheel glints
  function drawTowerIdle(G, t, now, alpha) {
    var T = L.T, ty = t.type, fx0 = t.c * T, fy0 = t.r * T, fl, k;
    if (t.doused > G.t || alpha < 0.9) return;
    ctx.globalCompositeOperation = 'lighter';
    if (ty === 'tidemill') {
      for (k = 0; k < 4; k++) {
        var a = now * 1.3 + k * 1.5708;
        ctx.globalAlpha = 0.35 + 0.3 * Math.sin(now * 3 + k * 2);
        ctx.fillStyle = '#EAF8FF'; ctx.beginPath(); ctx.arc(fx0 + T * (0.29 + Math.cos(a) * 0.19), fy0 + T * (0.53 + Math.sin(a) * 0.19), T * 0.03, 0, 6.283); ctx.fill();
      }
    } else if (ty === 'harpoon' || ty === 'net' || ty === 'mortar' || ty === 'foghorn') {
      fl = 0.45 + 0.2 * Math.sin(now * 8 + t.id * 2.1) * Math.sin(now * 3.1 + t.id);
      ctx.globalAlpha = fl; ctx.drawImage(warmS, fx0 + T * 0.5 - T * 0.2, fy0 + T * 0.66 - T * 0.2, T * 0.4, T * 0.4);
    } else if (ty === 'lamppost') {
      fl = 0.35 + 0.2 * Math.sin(now * 9 + t.id) * Math.sin(now * 2.7 + t.id * 1.3);
      ctx.globalAlpha = fl; ctx.drawImage(warmS, fx0 + T * 0.5 - T * 0.3, fy0 + T * 0.34 - T * 0.3, T * 0.6, T * 0.6);
    } else if (ty === 'bell') {
      ctx.globalAlpha = 0.3 + 0.15 * Math.sin(now * 2 + t.id); ctx.drawImage(warmS, fx0 + T * 0.5 - T * 0.2, fy0 + T * 0.12 - T * 0.2, T * 0.4, T * 0.4);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function drawPips(t) {
    var T = L.T, n = t.level + 1, x = t.c * T + T / 2, y = (t.r + 1) * T - T * 0.04;
    for (var i = 0; i < n; i++) {
      var px = x + (i - (n - 1) / 2) * T * 0.15;
      ctx.fillStyle = '#0A1226'; ctx.beginPath(); ctx.arc(px, y, T * 0.065, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#FFD25A'; ctx.beginPath(); ctx.arc(px, y, T * 0.045, 0, 6.283); ctx.fill();
    }
  }

  function drawScene(G, ui, now) {
    var T = L.T, i, t;
    // houses & lamps (behind towers if above, simple y order by drawing rows)
    var hs2 = houseSpots();
    for (i = 0; i < hs2.length; i++) {
      var h = hs2[i];
      ctx.drawImage(houseSprite(h, !!(G.lit || G.meta)[h.b]), h.x * T, h.y * T, h.s * T, h.s * T);
    }
    for (i = 0; i < LC.LAMPS.length; i++) {
      var lp = LC.LAMPS[i], lon = G.lampLit[i];
      spr(lon ? 'decor-lamp' : 'decor-lamp-dim', lp[0] * T + T * 0.25, (lp[1] + 1) * T - T, T * 0.5, T);
    }
    var lhp = LC.MAPS[LC.curMap()].lighthouse;
    spr('tower-lighthouse', lhp[0] * T, lhp[1] * T, T * 2, T * 2);
    // towers
    var ts = G.towers.slice().sort(function (a, b) { return a.r - b.r; });
    for (i = 0; i < ts.length; i++) {
      t = ts[i];
      var pop = Math.min(1, (G.t - t.born) / 0.32);
      var yoff = pop < 0.6 ? -T * 0.7 * (1 - (pop / 0.6) * (pop / 0.6)) : 0;
      var landSq = pop >= 0.6 && pop < 1 ? 0.16 * Math.sin((pop - 0.6) / 0.4 * Math.PI) : 0;
      drawTowerSprite(G, t, now, 0.35 + 0.65 * Math.min(1, pop * 2), t.c * T, t.r * T + yoff, landSq);
      if (pop >= 1) drawTowerIdle(G, t, now, 1);
      if (sweep ? underWater(t) : t.wet) {
        var rp = (now * 0.5 + t.id * 0.37) % 1, rq = (rp + 0.5) % 1;
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(170,230,255,' + (0.6 * (1 - rp)).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(t.x * T, (t.r + 0.86) * T, T * (0.2 + 0.3 * rp), T * (0.08 + 0.12 * rp), 0, 0, 6.283); ctx.stroke();
        ctx.strokeStyle = 'rgba(170,230,255,' + (0.45 * (1 - rq)).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(t.x * T, (t.r + 0.86) * T, T * (0.2 + 0.3 * rq), T * (0.08 + 0.12 * rq), 0, 0, 6.283); ctx.stroke();
      }
      if (t.buff > 0 && t.type !== 'lamppost') drawBuff(t, now);
      if (t.type === 'kelp' && t.cd <= 0) {
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(140,255,170,' + (0.55 + 0.3 * Math.sin(now * 5 + t.id)).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(t.x * T, (t.r + 0.82) * T, T * 0.06, 0, 6.283); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
      }
      drawPips(t);
    }
    if (!sweep) for (i = 0; i < ts.length; i++) { ts[i]._wetSeen = undefined; ts[i]._bob = undefined; }
  }
  // Lamp Post neighbor buff: a soft warm glow and a few rising motes
  function drawBuff(t, now) {
    var T = L.T, x = t.x * T, y = t.y * T, k;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55 + 0.15 * Math.sin(now * 3 + t.id);
    ctx.drawImage(warmS, x - T * 0.75, y - T * 0.75, T * 1.5, T * 1.5);
    ctx.globalAlpha = 1;
    for (k = 0; k < 3; k++) {
      var ph = (now * 0.7 + k / 3 + t.id * 0.13) % 1;
      ctx.fillStyle = 'rgba(255,236,170,' + (0.9 * (1 - ph)).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(x + (k - 1) * T * 0.2, y + T * 0.25 - ph * T * 0.6, T * 0.028, 0, 6.283); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function lightAt(x, y, r, a) {
    nctx.globalAlpha = a;
    nctx.drawImage(lightS, x - r, y - r, r * 2, r * 2);
  }

  function drawBeamShape(c2, G, fill, reach) {
    var T = L.T, b = G.beam, ox = LC.LAMP_POS.x * T, oy = LC.LAMP_POS.y * T, half = LC.beamStats(G).half * Math.PI / 180;
    if (b.len) reach = Math.min(reach, b.len + 0.5);
    c2.beginPath(); c2.moveTo(ox, oy); c2.arc(ox, oy, reach * T, b.angle - half, b.angle + half); c2.closePath();
    c2.fillStyle = fill; c2.fill();
  }

  function beamGradient(c2, G, a0, a1, c) {
    var T = L.T, b = G.beam, ox = LC.LAMP_POS.x * T, oy = LC.LAMP_POS.y * T;
    var g = c2.createLinearGradient(ox, oy, ox + Math.cos(b.angle) * 14 * T, oy + Math.sin(b.angle) * 14 * T);
    g.addColorStop(0, 'rgba(' + c + ',' + a0 + ')'); g.addColorStop(1, 'rgba(' + c + ',' + a1 + ')');
    return g;
  }

  function lflick(i, now) { return 0.94 + 0.06 * Math.sin(now * 9 + i * 2.3) * Math.sin(now * 2.3 + i * 1.7); }
  function kickAmt(t, now) { var ka = t._k0 != null ? (now - t._k0) / 0.35 : 1; return ka >= 0 && ka < 1 ? 1 - ka : 0; }

  // the screen's vignette: a mild oval, and the left and right edges sink into shadow so the floating controls stay legible
  function vignette() {
    if (!vigC) {
      var sw = L.sw + 2 * L.spare, sh = L.sh + 2 * L.spare;
      vigC = mk(Math.max(2, Math.round(sw / 4)), Math.max(2, Math.round(sh / 4)));
      var vx = vigC.getContext('2d'), vw = vigC.width, vhh = vigC.height, k = vw / sw;
      vx.save(); vx.translate(vw / 2, vhh / 2); vx.scale(vw / 2, vhh / 2);
      var vg = vx.createRadialGradient(0, 0, 0.7, 0, 0, 1.45);
      vg.addColorStop(0, 'rgba(2,5,18,0)'); vg.addColorStop(1, 'rgba(2,5,18,0.45)');
      vx.fillStyle = vg; vx.fillRect(-1, -1, 2, 2); vx.restore();
      [[0, 1, L.ox], [vw, -1, L.sw - L.ox - L.bw]].forEach(function (e) {
        var reach = (Math.max(60, e[2]) + L.T * 0.6 + L.spare) * k, lg = vx.createLinearGradient(e[0], 0, e[0] + e[1] * reach, 0);
        lg.addColorStop(0, 'rgba(3,7,22,0.55)'); lg.addColorStop(0.45, 'rgba(3,7,22,0.3)'); lg.addColorStop(1, 'rgba(3,7,22,0)');
        vx.fillStyle = lg; vx.fillRect(e[1] > 0 ? 0 : vw - reach, 0, reach, vhh);
      });
    }
    return vigC;
  }
  var moonKey = null, moonPts = [];
  function moonSpots() { // one point per 2x2 block of sand, in board tile units, the coast around the board included
    var v = LCTerrain.view(); if (!v) return moonPts;
    if (v !== moonKey) {
      moonKey = v; moonPts = [];
      for (var r = 0; r < v.MAP.length; r++) for (var c = 0; c < v.cols; c++) {
        var ch = v.MAP[r].charAt(c);
        if ((ch === 'S' || ch === 'I') && (c - v.X) % 2 === 0 && (r - v.Y) % 2 === 0) moonPts.push([c - v.X + 1, r - v.Y + 1]); // wide, overlapping, so the sum is smooth
      }
    }
    return moonPts;
  }
  function drawNight(G, now) {
    var T = L.T, i;
    nctx.setTransform(1, 0, 0, 1, 0, 0);
    nctx.globalCompositeOperation = 'source-over'; nctx.globalAlpha = 1;
    nctx.clearRect(0, 0, night.width, night.height);
    nctx.fillStyle = 'rgba(4,9,30,0.5)'; nctx.fillRect(0, 0, night.width, night.height);
    screenLayer(nctx);
    nctx.globalCompositeOperation = 'destination-out';
    var fl = 1 + 0.03 * Math.sin(now * 3.1);
    var lp = LC.LAMP_POS;
    lightAt(lp.x * T, lp.y * T, T * 3.8 * fl, 1);
    var moon = moonSpots(), moonA = LC.MAP.join('').indexOf('I') >= 0 ? 0.16 : 0.33; // the ice beach is already pale // moonlit beach: lifts the sand out of the dark so the lane across it reads
    for (i = 0; i < moon.length; i++) lightAt(moon[i][0] * T, moon[i][1] * T, T * 3.4, moonA);
    var hs2 = houseSpots();
    for (i = 0; i < hs2.length; i++) {
      var h = hs2[i];
      if ((G.lit || G.meta)[h.b]) lightAt(h.cx * T, h.cy * T, T * 1.7, 0.85 * lflick(i + 11, now));
      else lightAt(h.cx * T, h.cy * T, T * 1.2, 0.6); // a little moonlight, so a ruin reads as a house and not a dark lump
    }
    for (i = 0; i < LC.LAMPS.length; i++) if (G.lampLit[i]) lightAt((LC.LAMPS[i][0] + 0.5) * T, (LC.LAMPS[i][1] + 0.3) * T, T * 2.0 * (0.97 + 0.03 * lflick(i, now)), 0.9 * lflick(i, now));
    for (i = 0; i < G.towers.length; i++) {
      var t = G.towers[i], ka = kickAmt(t, now), tf = lflick(t.id, now);
      if (t.type === 'lamppost') lightAt(t.x * T, (t.y - 0.1) * T, T * 2.1 * (0.97 + 0.03 * tf), 0.92 * tf);
      else lightAt(t.x * T, (t.y - 0.1) * T, T * (1.05 + 0.5 * ka), Math.min(1, 0.5 * tf + 0.4 * ka));
    }
    for (i = 0; i < lights.length; i++) { var lg = lights[i], lk = lg.t / lg.dur; if (lk < 1) lightAt(lg.x * T, lg.y * T, lg.r * T * (0.8 + 0.3 * lk), lg.a * (1 - lk)); }
    var flood = sweep ? (sweep.to === 'high' ? sweep.p : 1 - sweep.p) : G.tideAnim;
    if (flood > 0.01) { var sea = LC.ROUTE.high, q = {}; for (var d = 1; d < sea.len; d += 2) { LC.pointAt(sea, d, q); lightAt(q.x * T, q.y * T, T * 2.1, 0.3 * flood); } }
    nctx.globalAlpha = 1;
    if (far) seaBeam(nctx, '255,255,255', 0.3 * Math.min(1, far.t / 0.9), 0.11);
    if (G.beam.on) {
      drawBeamShape(nctx, G, beamGradient(nctx, G, 0.95, 0.5, '255,255,255'), 14);
    }
    nctx.globalAlpha = 1;
    nctx.globalCompositeOperation = 'source-over';
    nctx.setTransform(1, 0, 0, 1, 0, 0); nctx.drawImage(vignette(), 0, 0, night.width, night.height); // the edge vignette rides in the night layer: one fewer full-screen pass
    blitLayer(night);
  }

  function drawGlowAdds(G, now) {
    var T = L.T, i, lp = LC.LAMP_POS;
    ctx.globalCompositeOperation = 'lighter'; // added straight onto the picture: only the lit patches cost anything, not a screen-wide layer
    var hot = G.beam.on ? 1 : 0.6;
    ctx.globalAlpha = 0.9 * hot; ctx.drawImage(warmS, lp.x * T - T * 3.2, lp.y * T - T * 3.2, T * 6.4, T * 6.4);
    ctx.globalAlpha = 0.55;
    var hs2 = houseSpots();
    for (i = 0; i < hs2.length; i++) if ((G.lit || G.meta)[hs2[i].b]) {
      var h = hs2[i], wf = lflick(i + 11, now);
      ctx.globalAlpha = 0.45 * wf; ctx.drawImage(warmS, (h.cx - 0.9) * T, (h.cy - 0.85) * T, T * 1.8, T * 1.8);
      ctx.globalAlpha = 0.28 + 0.22 * wf * wf;
      for (var w = 0; w < h.art.win.length; w++) ctx.drawImage(warmS, (h.x + h.art.win[w][0] / 96 * h.s - 0.17) * T, (h.y + h.art.win[w][1] / 96 * h.s - 0.17) * T, T * 0.34, T * 0.34);
    }
    for (i = 0; i < LC.LAMPS.length; i++) if (G.lampLit[i]) { ctx.globalAlpha = 0.55 * lflick(i, now); ctx.drawImage(warmS, (LC.LAMPS[i][0] - 0.7) * T, (LC.LAMPS[i][1] - 0.9) * T, T * 2.4, T * 2.4); }
    ctx.globalAlpha = 0.5;
    for (i = 0; i < G.towers.length; i++) {
      var tw = G.towers[i], ka = kickAmt(tw, now);
      if (tw.type === 'lamppost') { ctx.globalAlpha = 0.5 * lflick(tw.id, now); ctx.drawImage(warmS, (tw.x - 1.2) * T, (tw.y - 1.3) * T, T * 2.4, T * 2.4); }
      else if (ka > 0.01) { ctx.globalAlpha = 0.6 * ka; ctx.drawImage(warmS, (tw.x - 0.8) * T, (tw.y - 0.9) * T, T * 1.6, T * 1.6); }
    }
    for (i = 0; i < lights.length; i++) { var lg = lights[i], lk = lg.t / lg.dur; if (lk < 1) { ctx.globalAlpha = 0.8 * lg.a * (1 - lk); var rr = lg.r * T * 0.55; ctx.drawImage(warmS, lg.x * T - rr, lg.y * T - rr, rr * 2, rr * 2); } }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // ambient life: fog wisps and sea sparkles (before night), fireflies (after)
  function drawAmbientLow(G, ui, now) {
    if (reduced()) return;
    var T = L.T, i, c = cells();
    for (i = 0; i < 4; i++) {
      var x = ((now * (0.13 + 0.07 * hs(i)) + hs(i + 5) * 14) % (COLS + L.pad.l + L.pad.r + 4)) - 2 - L.pad.l, y = 0.3 + i * 0.42 + hs(i * 2.7) * 0.2; // drifts along the sea at the top
      ctx.globalAlpha = 0.11 + 0.04 * Math.sin(now * 0.5 + i * 2);
      ctx.drawImage(soft.fog, x * T - T * 1.7, y * T - T * 0.4, T * 3.4, T * 0.8);
    }
    ctx.globalAlpha = 1;
    if (!c.water.length) return;
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#E8FAFF';
    for (i = 0; i < 6; i++) {
      var p = 3.2 + hs(i * 3.3) * 3, tt = now + hs(i) * 9, cyc = Math.floor(tt / p), ph = (tt - cyc * p) / p;
      if (ph > 0.28) continue;
      var k = ph / 0.28, cell = c.water[Math.floor(hs(i * 17 + cyc * 3.1) * c.water.length)];
      var sx = (cell[0] + 0.15 + hs(cyc + i * 9) * 0.7) * T, sy = (cell[1] + 0.2 + hs(cyc * 2 + i) * 0.6) * T, a = Math.sin(k * Math.PI), s = T * (0.05 + 0.09 * a);
      if (!LCTerrain.wet(sx / T, sy / T)) continue;
      ctx.globalAlpha = a * 0.85;
      ctx.fillRect(sx - s, sy - 0.7, s * 2, 1.4); ctx.fillRect(sx - 0.7, sy - s, 1.4, s * 2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function drawFireflies(G, ui, now) {
    var T = L.T, c = cells(), n = reduced() ? 5 : 12, i;
    if (!c.grass.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < n; i++) {
      var bx, by;
      if (i % 3 === 0 && LC.HOUSES.length) { var h = LC.HOUSES[(i / 3 | 0) % LC.HOUSES.length]; bx = h[0] + 0.5 + (hs(i) - 0.5) * 1.4; by = h[1] + 0.2 + hs(i + 3) * 0.6; }
      else { var gc = c.grass[Math.floor(hs(i * 3.3) * c.grass.length)]; bx = gc[0] + 0.5; by = gc[1] + 0.5; }
      var mv = reduced() ? 0 : 1, sp = 0.25 + 0.3 * hs(i + 1);
      bx += Math.sin(now * sp + i * 1.9) * 0.45 * mv; by += Math.cos(now * sp * 0.8 + i * 2.7) * 0.35 * mv;
      var tw = 0.5 + 0.5 * Math.sin(now * (1.2 + hs(i + 8)) + i * 3);
      ctx.globalAlpha = 0.25 + 0.5 * tw; ctx.drawImage(soft.warm, bx * T - T * 0.16, by * T - T * 0.16, T * 0.32, T * 0.32);
      ctx.globalAlpha = 0.5 + 0.5 * tw; ctx.fillStyle = '#FFF3B0'; ctx.fillRect(bx * T - 1, by * T - 1, 2, 2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function drawBeam(G, now) {
    if (!G.beam.on) return;
    var T = L.T;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var flick = 0.85 + 0.15 * Math.sin(now * 25);
    drawBeamShape(ctx, G, beamGradient(ctx, G, 0.42 * flick, 0.08, R.beamRGB || '255,226,150'), 14);
    ctx.restore();
    // motes inside the beam
    var b = G.beam, lp = LC.LAMP_POS;
    for (var i = 0; i < 6; i++) {
      var d = ((now * 3 + i * 2.3) % 14), off = Math.sin(now * 2 + i * 5) * 0.2 * d * Math.tan(LC.beamStats(G).half * Math.PI / 180);
      var x = lp.x + Math.cos(b.angle) * d - Math.sin(b.angle) * off, y = lp.y + Math.sin(b.angle) * d + Math.cos(b.angle) * off;
      ctx.fillStyle = 'rgba(255,244,214,0.6)'; ctx.beginPath(); ctx.arc(x * T, y * T, T * 0.03, 0, 6.283); ctx.fill();
    }
  }

  // Fog that reaches the lighthouse road's end has left as far as the rules go; a picture of it walks on at the same pace until
  // it is off the screen.
  var ghosts = [], watched = [], watchedG = null;
  function carryOn(G, dt) {
    var i, e, g, k, p;
    if (G !== watchedG) { watchedG = G; ghosts.length = 0; watched.length = 0; }
    for (i = 0; i < watched.length; i++) {
      e = watched[i];
      if (!e.dead || e.s < e.R.len || e.hp <= 0) continue;
      g = {}; for (k in e) g[k] = e[k];
      g.stun = g.snare = g.slowT = g.flash = 0; g.beamSlow = false; g.v = e._v || e.d.speed * G.speedMul;
      ghosts.push(g);
    }
    watched = G.enemies.slice();
    for (i = 0; i < watched.length; i++) { // the pace each one is really making
      e = watched[i];
      if (e._gt != null && G.t > e._gt && e.s > e._gs) e._v = (e.s - e._gs) / (G.t - e._gt);
      e._gs = e.s; e._gt = G.t;
    }
    var x0 = -L.ox / L.T - 1.5, x1 = (L.sw - L.ox) / L.T + 1.5, y1 = (L.sh - L.oy + L.cy) / L.T + 1.5;
    for (i = ghosts.length - 1; i >= 0; i--) {
      g = ghosts[i]; g.s += g.v * dt; p = g.R.pts[g.R.pts.length - 1]; k = g.s - g.R.len;
      g.x = p.x + g.R.d1.dx * k; g.y = p.y + g.R.d1.dy * k;
      if (g.x < x0 || g.x > x1 || g.y > y1) ghosts.splice(i, 1);
    }
  }
  // it gathers out of the haze over its first tile of travel
  function enemyAlpha(G, e) {
    var a = !e.hidden || e.revealUntil > G.t ? 1 : 0.5;
    if (e._s0 == null) e._s0 = e.s;
    if (e._s0 < 2) a *= Math.max(0.05, Math.min(1, 0.1 + 0.9 * (e.s - e._s0)));
    return a;
  }
  function drawHaze(G, now) { // a soft bank of sea fog where the lane comes in; as the tide turns it moves over to the new one
    if (!sweep) { haze(G.tide, now, 1); return; }
    haze(sweep.to, now, sweep.p); haze(sweep.to === 'high' ? 'low' : 'high', now, 1 - sweep.p);
  }
  function haze(tide, now, a) {
    var T = L.T, p = LC.ROUTE[tide].pts[0], d = LC.ROUTE[tide].d0, i;
    for (i = 0; i < 5; i++) {
      var t = reduced() ? 0 : now, back = (i % 3) * 0.55 - 0.1, side = Math.sin(t * 0.35 + i * 2.1) * 0.35 + (i - 2) * 0.22, rr = T * (0.9 + 0.2 * (i % 2));
      ctx.globalAlpha = a * (0.14 + 0.05 * Math.sin(t * 0.8 + i));
      ctx.drawImage(soft.fog, (p.x - d.dx * back - d.dy * side) * T - rr, (p.y - d.dy * back + d.dx * side) * T - rr * 0.7, rr * 2, rr * 1.4);
    }
    ctx.globalAlpha = 1;
  }

  // doused towers: a dark ring and a small smoke wisp; fog banks: soft pale puffs
  function drawBanks(G, now) {
    var T = L.T, i, b, k;
    for (i = 0; i < G.towers.length; i++) {
      var t = G.towers[i];
      if (!(t.doused > G.t)) continue;
      ctx.fillStyle = 'rgba(5,8,22,0.55)'; ctx.beginPath(); ctx.arc(t.x * T, (t.y - 0.1) * T, T * 0.46, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(255,235,170,' + (0.4 + 0.3 * Math.sin(now * 6)).toFixed(2) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(t.x * T, (t.y - 0.1) * T, T * 0.5, 0, 6.283 * Math.max(0.05, Math.min(1, (t.doused - G.t) / 5))); ctx.stroke();
    }
    for (i = 0; i < G.banks.length; i++) {
      b = G.banks[i];
      for (k = 0; k < 7; k++) {
        var a = now * 0.6 + k * 0.9, rr = b.r * (0.35 + 0.45 * ((k * 37) % 10) / 10);
        ctx.fillStyle = 'rgba(226,236,255,' + (0.28 + 0.12 * Math.sin(now * 2 + k)).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc((b.x + Math.cos(a) * rr * 0.6) * T, (b.y + Math.sin(a) * rr * 0.6) * T, T * (0.5 + 0.12 * (k % 3)), 0, 6.283); ctx.fill();
      }
    }
  }

  function onHit(e, now) {
    var col = '#FFF4DC', i, z;
    for (i = zones.length - 1; i >= 0; i--) {
      z = zones[i]; if (now - z.t > 0.3) continue;
      if ((e.x - z.x) * (e.x - z.x) + (e.y - z.y) * (e.y - z.y) <= z.r * z.r) { col = z.col; break; }
    }
    e._kn = now;
    for (i = 0; i < cnt(3); i++) R.addPart(e.x, e.y - 0.1, rnd(-1.6, 1.6), rnd(-1.8, -0.3), 0.26, 0.045, col, true);
    if (e.d.boss && !reduced()) shakeV = Math.max(shakeV, 0.22);
  }

  function drawEnemies(G, now) {
    var T = L.T, i, e, es = G.enemies.concat(ghosts).sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < es.length; i++) {
      e = es[i];
      if (e.flash > (e._lf || 0) + 0.4) onHit(e, now);
      e._lf = e.flash;
      var name = 'enemy-' + e.type, s = Art.spr[name];
      if (!s) continue;
      var w = s.width / L.dpr, h = s.height / L.dpr;
      var bob = Math.sin(now * 5 + e.ph) * T * 0.035, wob = Math.sin(now * 4 + e.ph) * 0.07;
      var al = enemyAlpha(G, e), x = e.x * T, y = e.y * T;
      var big = e.d.boss;
      // glow
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = al * (big ? 0.75 : 0.65);
      var gr = (big ? 2.1 : 0.8) * T;
      ctx.drawImage(coolS, x - gr, y - gr + bob, gr * 2, gr * 2);
      ctx.globalCompositeOperation = 'source-over';
      // shadow
      ctx.globalAlpha = al * 0.25; ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(x, y + h * 0.42, w * 0.3, h * 0.08, 0, 0, 6.283); ctx.fill();
      ctx.globalAlpha = al;
      ctx.save(); ctx.translate(x, y + bob); ctx.rotate(wob * (big ? 0.4 : 1));
      var sq = 1 + Math.sin(now * 5 + e.ph) * 0.025;
      ctx.scale(2 - sq, sq);
      var kn = e._kn != null ? (now - e._kn) / 0.18 : 1;
      if (kn >= 0 && kn < 1) { var ks = Math.sin(kn * Math.PI) * (big ? 0.06 : 0.16); ctx.scale(1 + ks, 1 - ks); }
      ctx.drawImage(s, -w / 2, -h / 2, w, h);
      if (e.flash > 0.01) {
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * e.flash * 0.7;
        ctx.drawImage(s, -w / 2, -h / 2, w, h);
      }
      if (e.slowT > 0 || e.beamSlow) {
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * 0.4;
        ctx.drawImage(s, -w / 2, -h / 2, w, h);
      }
      ctx.restore();
      if (e.d.fluffy && e.slowT > 0 && !(e.shell > 0)) { ctx.globalAlpha = al * 0.85; ctx.drawImage(Art.spr['fx-net'], x - w * 0.46, y + bob - h * 0.42, w * 0.92, h * 0.92); ctx.globalAlpha = al; }
      if (!e.d.fluffy && e.slowT > 0 && !(e.shell > 0) && !e.beamSlow) { // slowed by a Net: a teal ring and a scrap of netting at its feet, so the slow can be seen
        var fy = y + bob + h * 0.3; ctx.globalAlpha = al * 0.55; ctx.drawImage(Art.spr['fx-net'], x - w * 0.5, fy - w * 0.36, w, w * 0.72);
        ctx.globalAlpha = al * 0.95; ctx.strokeStyle = '#7FE6D2'; ctx.lineWidth = Math.max(2, T * 0.06); ctx.beginPath(); ctx.ellipse(x, fy, w * 0.46, w * 0.17, 0, 0, 6.283); ctx.stroke(); ctx.globalAlpha = al;
      }
      if (e.cracked) drawCrack(x, y + bob, w, h);
      if (e.snare > 0) drawSnare(x, y + bob, h, now, e);
      if (e.shell > 0) { // intact shell: a pale arc over the sprite
        ctx.globalAlpha = al * (0.45 + 0.4 * e.shell / e.maxshell); ctx.strokeStyle = '#D8E6FF'; ctx.lineWidth = Math.max(2, T * 0.07);
        ctx.beginPath(); ctx.arc(x, y + bob + h * 0.05, w * 0.5, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      // health bar
      if ((e.hp < e.maxhp - 0.01 || e.shell > 0) && al > 0.5) {
        var bw = (big ? 1.3 : 0.55) * T, bh = Math.max(3, T * 0.08), bx = x - bw / 2, by = y - h / 2 - T * 0.05 + bob;
        ctx.fillStyle = '#0A1226'; ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        var f = Math.max(0, e.hp / e.maxhp);
        ctx.fillStyle = f > 0.5 ? '#7BE0A0' : f > 0.25 ? '#FFD25A' : '#FF6B6B';
        ctx.fillRect(bx, by, bw * f, bh);
        if (e.shell > 0) {
          ctx.fillStyle = '#0A1226'; ctx.fillRect(bx - 1, by - bh - 2, bw + 2, bh + 1);
          ctx.fillStyle = '#C9DCFF'; ctx.fillRect(bx, by - bh - 1, bw * Math.min(1, e.shell / e.maxshell), bh - 1);
        }
      }
      if (e.stun > 0) {
        ctx.fillStyle = '#FFE9B0'; ctx.font = 'bold ' + Math.round(T * 0.3) + 'px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('*', x, y - h / 2);
      }
    }
  }

  // armor split by a Mortar: a bright crack across the plate
  function drawCrack(x, y, w, h) {
    var pts = [[-0.04, -0.34], [0.06, -0.2], [-0.05, -0.1], [0.08, 0.04]];
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    [['#0A1226', 4], ['#FFE7A3', 1.8]].forEach(function (st) {
      ctx.strokeStyle = st[0]; ctx.lineWidth = st[1] * L.T / 46; ctx.beginPath();
      pts.forEach(function (q, i) { if (i) ctx.lineTo(x + q[0] * w, y + q[1] * h); else ctx.moveTo(x + q[0] * w, y + q[1] * h); });
      ctx.moveTo(x + 0.06 * w, y - 0.2 * h); ctx.lineTo(x + 0.2 * w, y - 0.24 * h); ctx.stroke();
    });
    ctx.lineCap = 'butt';
  }

  // snared fog: green kelp tendrils wrapped around it
  function drawSnare(x, y, h, now, e) {
    var T = L.T, k;
    ctx.save(); ctx.lineCap = 'round';
    for (k = 0; k < 5; k++) {
      var a = k / 5 * 6.283 + e.ph, sw = Math.sin(now * 6 + k * 1.3) * 0.12;
      var bx = x + Math.cos(a) * T * 0.3, by = y + h * 0.35 + Math.sin(a) * T * 0.08;
      ctx.strokeStyle = k % 2 ? '#2E8F5A' : '#46C77E'; ctx.lineWidth = Math.max(2, T * 0.07);
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + (sw + Math.cos(a) * 0.15) * T, y - h * 0.05, x + Math.cos(a) * T * 0.1, y - h * 0.38);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawProjs(G, now) {
    var T = L.T, i, p;
    for (i = 0; i < G.projs.length; i++) {
      p = G.projs[i];
      if (p.kind === 'harpoon') {
        var s = Art.spr['fx-harpoon'], w = s.width / L.dpr, h = s.height / L.dpr;
        ctx.save(); ctx.translate(p.x * T, p.y * T); ctx.rotate(p.ang + Math.PI / 2);
        ctx.drawImage(s, -w / 2, -h / 2, w, h); ctx.restore();
      } else if (p.kind === 'net') {
        var n = Art.spr['fx-net'], nw = n.width / L.dpr * 0.7;
        ctx.save(); ctx.translate(p.x * T, p.y * T); ctx.rotate(now * 8);
        ctx.drawImage(n, -nw / 2, -nw / 2, nw, nw); ctx.restore();
      } else if (p.kind === 'mortar') {
        var hgt = Math.sin(Math.PI * p.p) * T * 1.3;
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(p.x * T, p.y * T, T * 0.1, T * 0.05, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#0A1226'; ctx.beginPath(); ctx.arc(p.x * T, p.y * T - hgt, T * 0.1, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#FF7A59'; ctx.beginPath(); ctx.arc(p.x * T - 1, p.y * T - hgt - 1, T * 0.06, 0, 6.283); ctx.fill();
      }
    }
  }

  function drawFx(dt) {
    var T = L.T, i, f, k;
    for (i = fxs.length - 1; i >= 0; i--) {
      f = fxs[i]; if (f.delay) { f.t = -f.delay; f.delay = 0; }
      f.t += dt; k = f.t / f.dur;
      if (k >= 1) { fxs.splice(i, 1); continue; }
      if (k < 0) continue;
      var x = f.x * T, y = f.y * T;
      if (f.kind === 'burst') {
        var sz = f.r * 2.4 * T * (0.5 + 0.6 * k);
        ctx.globalAlpha = 1 - k; ctx.drawImage(Art.spr['fx-burst'], x - sz / 2, y - sz / 2, sz, sz);
      } else if (f.kind === 'net') {
        var ns = f.r * 2.2 * T * (0.6 + 0.5 * k);
        ctx.globalAlpha = (1 - k) * 0.9; ctx.drawImage(Art.spr['fx-net'], x - ns / 2, y - ns / 2, ns, ns);
      } else if (f.kind === 'horn') {
        ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = Math.max(2, T * 0.09);
        for (var hk = 0; hk < 3; hk++) {
          var hp = Math.max(0, Math.min(1, k * 1.25 - hk * 0.18));
          if (hp <= 0 || hp >= 1) continue;
          ctx.globalAlpha = (1 - hp) * 0.8; ctx.strokeStyle = hk === 0 ? '#E6F7FF' : '#7FD0FF';
          ctx.beginPath(); ctx.arc(x, y, f.r * T * (0.15 + 0.85 * hp), 0, 6.283); ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
      } else if (f.kind === 'crab') {
        ctx.globalAlpha = 1 - k * 0.5;
        ctx.strokeStyle = 'rgba(190,240,255,' + (0.6 * (1 - k)).toFixed(2) + ')'; ctx.lineWidth = 2; ctx.setLineDash([3, 5]);
        ctx.beginPath(); ctx.moveTo(f.sx * T, f.sy * T); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
        var cr = T * (0.55 - 0.3 * Math.min(1, k * 2.2));
        ctx.lineWidth = Math.max(3, T * 0.1); ctx.lineCap = 'round';
        for (var ci = 0; ci < 2; ci++) {
          var ca = ci ? Math.PI : 0;
          ctx.strokeStyle = '#0A1226'; ctx.beginPath(); ctx.arc(x + Math.cos(ca) * cr * 0.2, y, cr, ca - 1.1, ca + 1.1); ctx.stroke();
          ctx.strokeStyle = '#FF8A5C'; ctx.lineWidth = Math.max(2, T * 0.065); ctx.beginPath(); ctx.arc(x + Math.cos(ca) * cr * 0.2, y, cr, ca - 1.1, ca + 1.1); ctx.stroke();
          ctx.lineWidth = Math.max(3, T * 0.1);
        }
      } else if (f.kind === 'snare') {
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#46C77E'; ctx.lineWidth = Math.max(2, T * 0.07);
        ctx.beginPath(); ctx.arc(x, y + T * 0.2, T * (0.7 - 0.35 * k), 0, 6.283); ctx.stroke();
      } else if (f.kind === 'leakcue') {
        ctx.strokeStyle = '#FF8A70';
        for (var lk2 = 0; lk2 < 2; lk2++) {
          var lp2 = Math.max(0, Math.min(1, k * 1.3 - lk2 * 0.3));
          if (lp2 <= 0 || lp2 >= 1) continue;
          ctx.globalAlpha = 1 - lp2; ctx.lineWidth = Math.max(2, T * 0.1 * (1 - lp2));
          ctx.beginPath(); ctx.arc(x, y, f.r * T * (0.2 + 0.8 * lp2), 0, 6.283); ctx.stroke();
        }
      } else if (f.kind === 'nope') {
        // a tap that can't build: a small red ring that shrinks onto the spot, with a cross
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#FF8A7A'; ctx.lineWidth = Math.max(2, T * 0.07); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(x, y, T * (0.55 - 0.25 * k), 0, 6.283); ctx.stroke();
        var cr = T * 0.14; ctx.beginPath(); ctx.moveTo(x - cr, y - cr); ctx.lineTo(x + cr, y + cr); ctx.moveTo(x + cr, y - cr); ctx.lineTo(x - cr, y + cr); ctx.stroke();
      } else if (f.kind === 'spotwarn') {
        // the delay before the burst lands: the real circle, drawn at its true radius, with a shrinking inner pulse
        ctx.globalAlpha = 0.5 * k; spun(art.swirl, x, y, f.r * T * (1 - 0.35 * k), -k * 1.5); // light gathering
        ctx.globalAlpha = 0.9; ctx.strokeStyle = '#FFE9A0'; ctx.lineWidth = Math.max(2, T * 0.06); ctx.setLineDash([T * 0.18, T * 0.12]);
        ctx.beginPath(); ctx.arc(x, y, f.r * T, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
        ctx.globalAlpha = 0.5; ctx.lineWidth = Math.max(2, T * 0.04);
        ctx.beginPath(); ctx.arc(x, y, f.r * T * (1 - k), 0, 6.283); ctx.stroke();
      } else if (f.kind === 'spotland') {
        drawBurst(f, x, y);
      } else if (f.kind === 'streak') {
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = Math.max(2, T * 0.07); ctx.lineCap = 'round';
        var sa = Math.cos(f.a), sb = Math.sin(f.a), d0 = T * 0.1 + k * T * 0.5, d1 = d0 + T * 0.5 * (1 - k);
        ctx.beginPath(); ctx.moveTo(x + sa * d0, y + sb * d0); ctx.lineTo(x + sa * d1, y + sb * d1); ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      } else if (f.kind === 'rope') {
        var ra = Math.cos(f.a), rb = Math.sin(f.a), rl = T * 0.85 * Math.min(1, k * 3), wg = Math.sin(k * 16) * T * 0.14 * (1 - k);
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#EAD3A0'; ctx.lineWidth = Math.max(2, T * 0.05); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ra * rl * 0.5 - rb * wg, y + rb * rl * 0.5 + ra * wg, x + ra * rl, y + rb * rl); ctx.stroke();
      } else if (f.kind === 'dust') {
        var drx = T * f.r * (0.3 + 0.9 * k);
        ctx.strokeStyle = 'rgba(' + (f.col || '214,180,130') + ',' + (0.6 * (1 - k)).toFixed(3) + ')'; ctx.lineWidth = Math.max(2, T * 0.06);
        ctx.beginPath(); ctx.ellipse(x, y, drx, drx * 0.33, 0, 0, 6.283); ctx.stroke();
      } else if (f.kind === 'glow') {
        var gs = f.r * 2 * T * (0.6 + 0.4 * k);
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (1 - k) * 0.95; ctx.drawImage(warmS, x - gs / 2, y - gs / 2, gs, gs); ctx.globalCompositeOperation = 'source-over';
      } else if (f.kind === 'ring') {
        var rs = f.r * 2.0 * T * (0.25 + 0.75 * k);
        ctx.globalAlpha = (1 - k) * 0.85; ctx.drawImage(Art.spr['fx-bell-ring'], x - rs / 2, y - rs / 2, rs, rs);
      }
      ctx.globalAlpha = 1;
    }
    for (i = lights.length - 1; i >= 0; i--) { lights[i].t += dt; if (lights[i].t >= lights[i].dur) lights.splice(i, 1); }
    for (i = zones.length - 1; i >= 0; i--) if (lastNow - zones[i].t > 0.5) zones.splice(i, 1);
    var b, pass, bk;
    for (i = blobs.length - 1; i >= 0; i--) {
      b = blobs[i];
      if (b.d > 0) { b.d -= dt; continue; }
      b.life -= dt;
      if (b.life <= 0) { blobs.splice(i, 1); continue; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 0.97; b.vy *= 0.98;
      if (b.sw) b.x += Math.sin(b.life * 7 + b.sw) * 0.18 * dt;
    }
    for (pass = 0; pass < 2; pass++) {
      ctx.globalCompositeOperation = pass ? 'lighter' : 'source-over';
      for (i = 0; i < blobs.length; i++) {
        b = blobs[i]; if (b.d > 0 || b.add !== !!pass) continue;
        bk = 1 - b.life / b.max;
        var bsz = (b.s0 + (b.s1 - b.s0) * bk) * T;
        ctx.globalAlpha = b.a * (1 - bk) * (bk < 0.08 ? 0.4 + bk * 7.5 : 1);
        ctx.drawImage(soft[b.kind], b.x * T - bsz, b.y * T - bsz, bsz * 2, bsz * 2);
      }
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    drawPops(true); drawPops(false);
    drawFlashes();
    for (i = parts.length - 1; i >= 0; i--) {
      var p = parts[i]; p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96;
      var a = p.life / p.max;
      ctx.globalAlpha = a; ctx.fillStyle = p.color;
      if (p.glow) ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath(); ctx.arc(p.x * T, p.y * T, p.size * T * (0.5 + a * 0.5), 0, 6.283); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // while a banner shows, floating numbers that would cross it are held just under it
    var ban = texts.length && R.banner, under = 0;
    if (ban) { // measuring the page forces a layout, so it is done a few times a second, not every frame
      if (!underAt || performance.now() - underAt > 250 || underFor !== ban) {
        var pill = document.querySelector('#tops .pill'); // a message steps down under the banner: stay below that too
        underV = (pill ? pill.getBoundingClientRect().bottom : (root.App && root.App.uiZ > 1 ? ban.getBoundingClientRect().bottom : ban.offsetTop + ban.offsetHeight)) - L.oy + L.cy; underAt = performance.now(); underFor = ban;
      }
      under = underV;
    }
    for (i = texts.length - 1; i >= 0; i--) {
      var tx = texts[i]; tx.t += dt;
      if (tx.t > tx.max) { texts.splice(i, 1); continue; }
      var kk = tx.t / tx.max;
      ctx.globalAlpha = Math.min(1, (1 - kk) * 2);
      ctx.font = '700 ' + tx.size + 'px Fredoka, Nunito, sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = '#0A1226'; ctx.lineJoin = 'round';
      var ty = (tx.y - kk * tx.rise) * T;
      if (ban && Math.abs(L.ox + tx.x * T - L.sw / 2) < 200) ty = Math.max(ty, under + tx.size * 0.6);
      ctx.strokeText(tx.txt, tx.x * T, ty); ctx.fillStyle = tx.color; ctx.fillText(tx.txt, tx.x * T, ty);
    }
    ctx.globalAlpha = 1;
  }

  function rangeCircle(x, y, r, col) {
    var T = L.T;
    ctx.beginPath(); ctx.arc(x * T, y * T, r * T, 0, 6.283);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = col || 'rgba(255,240,200,0.7)'; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
  }
  // ---- what the rules say a tower reaches; every circle is drawn from these ----
  function burstR(G) { return LC.burstRadius ? LC.burstRadius(G) : G.un ? LC.UN.burstR(G) : G.fl ? G.fl.r : 1.3; }
  function lampRadii(G, t) { // main: how far it speeds towers up; light: how far it shows hidden fog
    var q = LC.lampReach && LC.lampReach(G, t);
    if (q && q.reach) return { main: q.reach, light: q.light };
    return { main: G.boost.lamp ? 3 : 2, light: LC.lvl(t).range + (G.un && G.un.cards.warm ? 1 : 0) };
  }
  // a tower's circles, at its own level, capstone and ground (t may be one that is not built yet)
  function towerCircles(G, t) {
    var T = L.T, x = t.x, y = t.y;
    if (t.type === 'lamppost') { // one circle for the speed-up, and the lamp's own light inside it
      var q = lampRadii(G, t);
      rangeCircle(x, y, q.main);
      var g = ctx.createRadialGradient(x * T, y * T, 0, x * T, y * T, q.light * T);
      g.addColorStop(0, 'rgba(255,214,120,0.30)'); g.addColorStop(0.75, 'rgba(255,214,120,0.17)'); g.addColorStop(1, 'rgba(255,214,120,0.07)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x * T, y * T, q.light * T, 0, 6.283); ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,214,120,0.45)'; ctx.stroke();
      return;
    }
    var rr = LC.towerRange(G, t), inner = LC.lvl(t).minRange || 0;
    if (rr <= 0.8) return;
    rangeCircle(x, y, rr);
    if (inner) { // the Mortar can't hit anything this close
      ctx.beginPath(); ctx.arc(x * T, y * T, inner * T, 0, 6.283);
      ctx.fillStyle = 'rgba(8,14,34,0.42)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,140,120,0.9)'; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  function newTower(type, c, r) { return { type: type, level: 0, branch: 0, c: c, r: r, x: c + 0.5, y: r + 0.5 }; }

  // ---- build lights. Every spot you can build on has one, centred on the spot. What varies is how loud it is: a spot with a lot of road in
  // reach is a big lit lantern, one with little is a small one (on land never fainter than you can see on a phone; water and road specks stay quiet), and size, warmth and twinkle differ from spot to spot so they never read as a grid.
  var nearMemo = { id: '', m: null };
  function padStrength(c, r) { // 0..1: how much of either tide's road a tower here would reach, against the best spots on this map
    var id = LC.curMap();
    if (nearMemo.id !== id || !nearMemo.m) {
      var n = [], cc, rr, dr, dc, land = [];
      for (rr = 0; rr < ROWS; rr++) for (cc = 0; cc < COLS; cc++) {
        var v = 0;
        for (dr = -2; dr <= 2; dr++) for (dc = -2; dc <= 2; dc++) {
          var x = cc + dc, y = rr + dr, d2 = dr * dr + dc * dc;
          if (x >= 0 && x < COLS && y >= 0 && y < ROWS && d2 <= 6 && (LC.ROUTE.low.cells[y * COLS + x] || LC.ROUTE.high.cells[y * COLS + x])) v += d2 <= 2 ? 2 : 1;
        }
        n[rr * COLS + cc] = v;
        if (!LC.isRouteCell(cc, rr) && LC.terrain(cc, rr) !== 'D' && LC.terrain(cc, rr) !== 'W') land.push(v);
      }
      land.sort(function (a, b) { return a - b; });
      var lo = land[Math.floor(land.length * 0.2)] || 0, hi = land[Math.floor(land.length * 0.88)] || 1;
      nearMemo = { id: id, m: n.map(function (v) { return Math.max(0, Math.min(1, (v - lo) / Math.max(1, hi - lo))); }) };
    }
    return nearMemo.m[r * COLS + c];
  }
  var lightArt = null;
  function buildLightArt() {
    // pooled light: a few soft blobs round the middle, so no two pools have the same outline and none is a disc
    function pool(rgb, seed) {
      var cv = mk(128, 128), g = cv.getContext('2d');
      function blob(x, y, r, a) { var gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      blob(64, 64, 42, 0.8);
      for (var i = 0; i < 6; i++) { var an = hs(seed + i) * 6.283, d = 12 + 20 * hs(seed + i + 9), r = 14 + 16 * hs(seed + i + 17); blob(64 + Math.cos(an) * d, 64 + Math.sin(an) * d * 0.7, Math.min(r, 62 - d), 0.34); }
      for (i = 0; i < 4; i++) { var bx = 30 + 68 * hs(seed + i + 31), by = 42 + 44 * hs(seed + i + 47); blob(bx, by, 4, 0.55); } // grains of sand catching it
      return cv;
    }
    function core(rgb) { return radial(48, [[0, 'rgba(255,253,236,1)'], [0.28, 'rgba(255,238,190,0.95)'], [0.52, 'rgba(' + rgb + ',0.6)'], [1, 'rgba(' + rgb + ',0)']]); }
    var tones = ['255,184,80', '255,210,112', '255,148,78'], i;
    lightArt = { shade: radial(48, [[0, 'rgba(22,12,8,0.66)'], [0.5, 'rgba(22,12,8,0.38)'], [1, 'rgba(22,12,8,0)']]), land: { pool: [], core: [] }, water: { pool: [pool('120,214,220', 3), pool('120,214,220', 41)], core: [core('120,214,220')] }, path: { pool: [pool('176,226,120', 5)], core: [core('172,220,110')] } };
    for (i = 0; i < 6; i++) lightArt.land.pool.push(pool(tones[i % 3], 7 + i * 13));
    for (i = 0; i < 3; i++) lightArt.land.core.push(core(tones[i]));
  }
  // where the pointer or finger is on the board (tiles), so the lights near it wake up
  var touch = null, lastTouch = 0;
  function trackPointer(ev) {
    var cv = document.getElementById('cv'); if (!cv || !L) return;
    var q = cv.getBoundingClientRect();
    touch = { x: (ev.clientX - q.left) / L.T, y: (ev.clientY - q.top + (L.cy || 0)) / L.T };
  }
  if (root.addEventListener) {
    root.addEventListener('pointermove', trackPointer, { passive: true });
    root.addEventListener('pointerdown', trackPointer, { passive: true });
    ['pointerdown', 'keydown'].forEach(function (k) { root.addEventListener(k, function () { lastTouch = performance.now() / 1000; }, true); });
    root.addEventListener('pointerup', function (ev) { if (ev.pointerType !== 'mouse') touch = null; }, { passive: true });
    root.addEventListener('pointercancel', function () { touch = null; }, { passive: true });
    root.addEventListener('pointerout', function (ev) { if (!ev.relatedTarget) touch = null; }, { passive: true });
  }
  // list: {c, r, kind: 'land' | 'water' | 'path', k: 0..1 how loud, asked: the player is placing a tower}. Only small ready-made pictures are drawn, so it costs next to nothing and looks
  // the same on both drawing paths.
  function drawLights(list, now) {
    var A = lightA;
    if (!lightArt) buildLightArt();
    var T = L.T, t = reduced() ? 0 : now, z = (root.App && root.App.uiZ) || 1, i, q, ice = LC.curMap().indexOf('ice') >= 0;
    for (i = 0; i < list.length; i++) {
      q = list[i];
      var n = q.c * 31 + q.r * 57, a = hs(n + 1), b = hs(n + 2), d = hs(n + 3), tw = Math.sin(t * (0.55 + 1.5 * hs(n + 4)) + hs(n + 5) * 6.283) * Math.sin(t * (0.3 + 0.5 * a) + d * 6.283);
      var near = touch ? Math.max(0, Math.min(1, 1 - (Math.hypot(q.c + 0.5 - touch.x, q.r + 0.5 - touch.y) - 0.6) / 1.9)) : 0;
      var k = Math.max(0, Math.min(1, q.k * (0.75 + 0.5 * b) + (b - 0.5) * 0.2)), f = q.f === undefined ? 1 : q.f;
      var land = q.kind === 'land';
      if (q.f !== undefined) { k = land ? f * (0.8 + 0.2 * k) : f * (0.45 + 0.55 * k); tw *= f; } // the answer to a tap: loud beside it, falling away with distance
      // how much of the light is there at all: a land spot is always a lantern you can see; water and road far from the tap, or that nobody can pay to use, are barely a speck
      q.dim = land ? 1 : (0.3 + 0.7 * f) * (q.quiet ? 0.55 : 1);
      q.x = q.c * T + T / 2; q.y = q.r * T + T / 2; q.v = Math.floor(d * 997);
      q.lv = Math.max(0, Math.min(1, (k + 0.75 * near + tw * (0.2 - 0.1 * k)) * (q.quiet ? 0.45 : 1)));
      q.dim = Math.max(q.dim, near * (q.quiet ? 0.6 : 1));
      if (land) { var low = 0.44 + 0.18 * hs(n + 6); q.lv = low + (1 - low) * q.lv; } // the quietest a land light ever gets, a little different on each
      q.big = 0.8 + 0.4 * a;
      q.w = q.kind === 'land' ? Math.pow(q.s, 1.3) : 1; // how much road the spot reaches: what its mark, glow and lantern are sized by
    }
    // a soft dark seat first, so a light reads on pale sand and ice as well as on dark ground
    for (i = 0; i < list.length; i++) { q = list[i]; var sw = Math.max(T * (0.42 + 0.22 * q.lv), 17) * q.big; ctx.globalAlpha = A * ((ice || LC.terrain(q.c, q.r) === 'S' ? 0.72 : 0.45) + 0.25 * q.lv) * q.dim; ctx.drawImage(lightArt.shade, q.x - sw / 2, q.y - sw * 0.4, sw, sw * 0.8); }
    ctx.globalCompositeOperation = ice ? 'source-over' : 'lighter'; // on the pale ice added light only turns white, so it is laid on as amber instead
    for (i = 0; i < list.length; i++) {
      q = list[i];
      if (q.lv < 0.12) continue;
      var set = lightArt[q.kind].pool, pw = T * (0.55 + 0.95 * q.lv) * q.big * (0.46 + 0.64 * q.w);
      ctx.globalAlpha = A * Math.min(1, q.kind === 'land' ? 0.18 + 0.46 * q.lv * q.lv : (0.06 + 0.58 * q.lv * q.lv) * 0.6);
      ctx.drawImage(set[q.v % set.length], q.x - pw / 2, q.y - pw * 0.36, pw, pw * 0.72); // flattened, so it lies on the ground
    }
    ctx.globalCompositeOperation = 'source-over';
    for (i = 0; i < list.length; i++) {
      q = list[i];
      var cores = lightArt[q.kind].core, cw = Math.max(10, T * 0.27) * (0.62 + 0.38 * q.dim) * (0.82 + 0.8 * q.lv) * (0.88 + 0.24 * hs(q.v)) * (q.kind === 'path' && !q.asked ? 0.85 : 1) * (q.kind === 'land' ? 0.98 + 0.42 * hs(q.v + 11) : 1) * (z > 1 ? 1.1 : 1) * (0.54 + 0.46 * q.w);
      ctx.globalAlpha = A * Math.min(1, ((q.kind === 'land' || q.asked ? 0.76 : 0.6 + 0.2 * hs(q.v + 3)) + 0.4 * q.lv) * (0.25 + 0.75 * q.dim));
      ctx.drawImage(cores[q.v % cores.length], q.x - cw / 2, q.y - cw / 2, cw, cw);
    }
    // the mark that says "build here", which no street lamp or firefly has: a thin ring with a small plus in it. Big and clear by
    // the road, small and faint where a tower would reach little of it, so the eye finds the good places and not a field of marks
    ctx.lineCap = 'round';
    for (i = 0; i < list.length; i++) {
      q = list[i];
      var w = q.w, mr = Math.max(5.2, T * 0.135) * (0.6 + 0.52 * w) * (0.94 + 0.12 * hs(q.v + 21)), arm = mr * 0.48;
      ctx.globalAlpha = A * Math.min(1, 0.2 + 0.8 * q.dim) * (0.72 + 0.2 * q.lv) * (0.5 + 0.5 * w);
      ctx.beginPath(); ctx.arc(q.x, q.y, mr, 0, 6.283);
      ctx.moveTo(q.x - arm, q.y); ctx.lineTo(q.x + arm, q.y); ctx.moveTo(q.x, q.y - arm); ctx.lineTo(q.x, q.y + arm);
      ctx.strokeStyle = 'rgba(58,32,8,0.55)'; ctx.lineWidth = 2.2 * z * (0.6 + 0.4 * w); ctx.stroke(); // its own dark edge, so it reads on the bright middle, on sand and on ice
      ctx.strokeStyle = '#FFF1CC'; ctx.lineWidth = 0.9 * z * (0.75 + 0.35 * w); ctx.stroke();
    }
    ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
  }
  // may a tower of this type stand (or be moved to) here
  function legalSpot(G, ui, type, c, r) {
    if (ui.hauling && LC.canMove) return !!LC.canMove(G, ui.hauling, c, r);
    return LC.cellAllows(G, type, c, r);
  }
  function flooded(G, c, r) { return G.tide === 'high' && LC.terrain(c, r) === 'S' && !(G.un && G.un.cards.stilts); }
  function spotKind(G, c, r) { if (LC.isRouteCell(c, r)) return 'path'; return LC.terrain(c, r) === 'W' ? 'water' : 'land'; }
  // the spots that carry a light: every one where a tap opens the build ring (hint), or where the tower in hand can go
  function spotList(G, ui, type, hint, at) {
    var list = [], r, c, i;
    function canPayFor(on) { return G.towerSet.some(function (q) { var d = LC.TOWER_DEFS[q]; return (on === 'path' ? d.place === 'path' : d.water) && G.shells >= LC.towerCost(G, q); }); }
    var loud = at && { land: true, water: canPayFor('water'), path: canPayFor('path') };
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      // the hint lights mark every spot where a tap opens the build ring; placing or moving marks where this tower can go
      var ok = false;
      if (hint) { if (!G.grid[r][c]) for (i = 0; i < G.towerSet.length && !ok; i++) ok = LC.cellAllows(G, G.towerSet[i], c, r); }
      else ok = legalSpot(G, ui, type, c, r);
      if (!ok) continue;
      var kind = spotKind(G, c, r), k = padStrength(c, r);
      if (!hint && type === 'kelp') { // a snare where both tides' routes cross works all night, so those spots are the gold lanterns
        if (LC.ROUTE.low.cells[r * COLS + c] && LC.ROUTE.high.cells[r * COLS + c]) { kind = 'land'; k = 1; } else k = 0.3 + 0.3 * k;
      } else if (!hint) k = 0.5 + 0.5 * k; else if (kind === 'path') k = 0.05; else if (kind === 'water') k *= 0.5;
      var q = { c: c, r: r, kind: kind, k: k, asked: !hint, s: padStrength(c, r) };
      if (at) { // after a wrong tap: strong near the finger, falling away to embers, and water stays quiet unless it can be bought
        var u = Math.max(0, Math.min(1, 1 - (Math.hypot(c + 0.5 - at.x, r + 0.5 - at.y) - 1.2) / 3.8));
        q.f = u * u * (3 - 2 * u); q.quiet = !loud[kind];
      }
      list.push(q);
    }
    return list;
  }
  function drawPlacing(G, ui) {
    var T = L.T, type = ui.placing, h = ui.hover, list = spot.list, r, c, i;
    if (type === 'kelp' && list) { // kelp: red dot where sand floods at high tide
      for (i = 0; i < list.length; i++) {
        c = list[i].c; r = list[i].r;
        if (LC.terrain(c, r) === 'S' && !(LC.ROUTE.low.cells[r * COLS + c] && LC.ROUTE.high.cells[r * COLS + c])) { ctx.fillStyle = 'rgba(255,90,90,0.9)'; ctx.beginPath(); ctx.arc(c * T + T * 0.8, r * T + T * 0.2, T * 0.07, 0, 6.283); ctx.fill(); }
      }
    }
    if (h && h.c >= 0 && h.c < COLS && h.r >= 0 && h.r < ROWS) {
      var x = h.c * T + 3, y = h.r * T + 3, w = T - 6, rad = T * 0.26, good = legalSpot(G, ui, type, h.c, h.r);
      if (good) {
        ctx.globalAlpha = 0.7; spr('tower-' + type, h.c * T, h.r * T, T, T); ctx.globalAlpha = 1;
        var ht = ui.hauling, pt = newTower(type, h.c, h.r);
        if (ht) { pt.level = ht.level; pt.branch = ht.branch; }
        towerCircles(G, pt);
      } else {
        ctx.beginPath(); ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + w, rad); ctx.arcTo(x + w, y + w, x, y + w, rad); ctx.arcTo(x, y + w, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
        ctx.fillStyle = 'rgba(255,70,70,0.35)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,110,110,0.8)'; ctx.lineWidth = 2; ctx.stroke();
      }
    }
  }

  // the build ring is open: mark the chosen tile (the lights lie under it, the board is not dimmed); the tower under the finger of a ring button shows its range
  function drawRing(G, ui, now) {
    var T = L.T, rg = ui.ring;
    var x = rg.c * T + 1, y = rg.r * T + 1, w = T - 2, rad = T * 0.13, pulse = 0.5 + 0.5 * Math.sin(now * 4);
    ctx.save();
    ctx.shadowColor = 'rgba(255,181,71,0.6)'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + w, rad); ctx.arcTo(x + w, y + w, x, y + w, rad);
    ctx.arcTo(x, y + w, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
    ctx.fillStyle = 'rgba(255,217,138,' + (0.2 + 0.06 * pulse).toFixed(3) + ')'; ctx.fill();
    ctx.shadowBlur = 0; ctx.lineWidth = 2; ctx.strokeStyle = '#FFE7A3'; ctx.setLineDash([T * 0.16, T * 0.1]); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
    if (rg.pv) {
      var def = LC.TOWER_DEFS[rg.pv];
      if (def && LC.cellAllows(G, rg.pv, rg.c, rg.r)) {
        ctx.globalAlpha = 0.7; spr('tower-' + rg.pv, rg.c * T, rg.r * T, T, T); ctx.globalAlpha = 1;
        towerCircles(G, newTower(rg.pv, rg.c, rg.r));
      }
    }
  }

  // where a burst would catch the most fog: try each one as the centre, then settle on the middle of those it would catch
  var mark = null;
  function burstSpot(G, now) {
    var rad = burstR(G), es = G.enemies.filter(function (e) { return !e.dead && e.x > 0 && e.x < COLS && e.y > 0 && e.y < ROWS; });
    if (!mark || mark.G !== G) mark = { G: G, x: 5.6, y: 5, t: now, set: false };
    function within(x, y) { return es.filter(function (e) { return Math.hypot(e.x - x, e.y - y) <= rad; }); }
    var best = null, score = 0;
    es.forEach(function (e) {
      var near = within(e.x, e.y), s = near.length - 0.02 * Math.min(20, Math.hypot(e.x - mark.x, e.y - mark.y)); // a tie stays where the marker is
      if (s <= score) return;
      var x = 0, y = 0; near.forEach(function (q) { x += q.x / near.length; y += q.y / near.length; });
      score = s; best = within(x, y).length >= near.length ? { x: x, y: y } : { x: e.x, y: e.y };
    });
    if (best) {
      var k = mark.set ? 1 - Math.exp(-Math.max(0, now - mark.t) * 9) : 1;
      mark.x += (best.x - mark.x) * k; mark.y += (best.y - mark.y) * k; mark.set = true;
    }
    mark.t = now;
    return mark;
  }

  // a finger held on the sea: the circle the Burst will really cover. Not on a build spot, where letting go opens the build ring.
  function drawAim(G, ui) {
    if (!ui.aim || G.phase !== 'wave' || G.ab.charges < 1) return;
    var T = L.T, c = Math.floor(ui.aim.tx), r = Math.floor(ui.aim.ty);
    if (!ui.burstArmed && c >= 0 && r >= 0 && c < COLS && r < ROWS && G.towerSet.some(function (q) { return LC.cellAllows(G, q, c, r); })) return;
    ctx.strokeStyle = 'rgba(255,240,180,0.85)'; ctx.lineWidth = 2.5; ctx.setLineDash([T * 0.18, T * 0.12]);
    ctx.beginPath(); ctx.arc(ui.aim.tx * T, ui.aim.ty * T, burstR(G) * T, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,240,180,0.12)'; ctx.fill();
  }
  // the pulsing gold ring that says "this one", round a tower or the cell one came from
  function goldRing(x, y, pulse) {
    var T = L.T; ctx.strokeStyle = 'rgba(255,225,120,' + (0.5 + 0.5 * pulse).toFixed(2) + ')'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x * T, (y - 0.05) * T, T * (0.55 + 0.08 * pulse), 0, 6.283); ctx.stroke();
  }
  // moving a tower back: the cell it came from, among all the other lit spots. A dark edge under the ring keeps it apart
  function drawHome(q, now) {
    var T = L.T, pulse = 0.5 + 0.5 * Math.sin(now * 5), x = q.c + 0.5, y = q.r + 0.5;
    ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(10,18,38,0.85)'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(x * T, (y - 0.05) * T, T * (0.55 + 0.08 * pulse), 0, 6.283); ctx.stroke();
    goldRing(x, y, 0.6 + 0.4 * pulse);
  }
  function drawHints(G, ui, now) {
    var T = L.T, pulse = 0.5 + 0.5 * Math.sin(now * 5);
    if (ui.hint === 'tower' || ui.hint === 'moveback') {
      var back = ui.hint === 'moveback' ? G.floodMove || {} : null; // only the tower to bring back
      for (var i = 0; i < G.towers.length; i++) {
        var t = G.towers[i];
        if (back && (t.c !== back.c || t.r !== back.r)) continue;
        goldRing(t.x, t.y, pulse);
      }
    }
    if (ui.hint === 'beam') {
      // the marker sits on the thickest clump of fog, at the burst's true size
      var m = burstSpot(G, now), cx = m.x * T, cy = m.y * T, k = (now * 0.8) % 1;
      ctx.strokeStyle = 'rgba(255,240,180,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([T * 0.18, T * 0.12]);
      ctx.beginPath(); ctx.arc(cx, cy, burstR(G) * T, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,240,180,' + (1 - k).toFixed(2) + ')'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, T * (0.3 + k * 0.7), 0, 6.283); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,180,0.9)'; ctx.beginPath(); ctx.arc(cx, cy, T * 0.16, 0, 6.283); ctx.fill();
      // dotted guide to the lamp
      var lp = LC.LAMP_POS;
      ctx.setLineDash([3, 8]); ctx.strokeStyle = 'rgba(255,240,180,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(lp.x * T, lp.y * T); ctx.lineTo(cx, cy); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  // the pad the first tower should take: a bigger pulse, a ring and a bobbing arrow above it
  function drawSuggest(q, now) {
    var z = (root.App && root.App.uiZ) || 1, T = L.T, x = q.c * T + T / 2, y = q.r * T + T / 2, t = reduced() ? 0 : now, ph = 0.5 + 0.5 * Math.sin(t * 3.2), k = (t * 0.8) % 1, bob = reduced() ? 0 : Math.sin(t * 4) * T * 0.07;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.9;
    var r = T * (0.85 + 0.15 * ph); ctx.drawImage(warmS, x - r, y - r, r * 2, r * 2);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,231,163,' + (0.95 * (1 - k)).toFixed(2) + ')'; ctx.lineWidth = 2.5 * z; ctx.beginPath(); ctx.arc(x, y, T * (0.22 + 0.5 * k), 0, 6.283); ctx.stroke();
    ctx.strokeStyle = '#FFE7A3'; ctx.lineWidth = 2 * z; ctx.beginPath(); ctx.arc(x, y, T * 0.3, 0, 6.283); ctx.stroke();
    var ay = y - T * 0.62 + bob; ctx.fillStyle = '#FFE7A3'; ctx.strokeStyle = '#0A1226'; ctx.lineWidth = 2 * z; ctx.lineJoin = 'round';
    var as = Math.max(1, 11 / (T * 0.34)); ctx.beginPath(); ctx.moveTo(x, ay + T * 0.2 * as); ctx.lineTo(x - T * 0.17 * as, ay - T * 0.08 * as); ctx.lineTo(x + T * 0.17 * as, ay - T * 0.08 * as); ctx.closePath(); ctx.stroke(); ctx.fill();
  }

  // ---------- when the lights are up ----------
  // Nothing lies on the board at rest. The lights fade in when they can help: after a tap that can't build (with shells for a tower),
  // with the build ring, while a tower is being moved, while a message asks for a tower (ui.ask), and on Nights 1-3 not yet won as
  // each prep starts, then once more in that prep after a longer quiet. A player on Nights 1-4 with no tower at all gets them again
  // after a few quiet seconds and they stay until something is touched. Until the first tower of a first run only the tip's one
  // bright light shows, apart from the answer to a tap or to Start.
  var BREATH = 4, IDLE = 8, BARE = 4, pulse = { id: '', at: 0, G: null };
  var lit = { a: 0, key: '', list: [] }, was = { a: 0, list: [] }, spot = { list: null }, litAt = 0, litFor = null, lightA = 1, calledAt = 0; // calledAt: last up for a tap, the ring or a message
  function canPayAny(G) { return G.towerSet.some(function (q) { return G.shells >= LC.towerCost(G, q); }); }
  R.forgetBreath = function () { pulse = { id: '', at: 0, G: null }; }; // the checks ask for the breath again
  function firstRun(G) { return G.tutorial && G.night === 1 && G.wave === 0 && !G.towers.length; }
  function wonNight(G) { var d = root.LCS && root.LCS.data; return !!(d && d.campaign && d.campaign.won[G.night]); }
  // one slow rise and fall, `len` seconds long
  function swell(u, len) {
    var soft = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    return u >= 0 && u < len ? (reduced() ? 1 : soft(u / 0.7) * (1 - soft((u - len + 0.8) / 0.8))) : 0;
  }
  function nudge(G, ui, t) {
    var early = G.night >= 1 && G.night <= 3;
    var bare = G.night >= 1 && G.night <= 4 && !G.towers.length; // not a tower to their name: these are the players to show
    // a card that lands on top of the breath doesn't use it up: it comes again once the card is gone
    if (ui.overlayOpen && pulse.G === G && t < pulse.at + BREATH) pulse.id = '';
    if (G.un || !(early || bare) || wonNight(G) || firstRun(G) || G.phase !== 'prep' || ui.overlayOpen || ui.paused || ui.selected || ui.ring || ui.placing || sweep || !canPayAny(G)) return 0;
    var id = G.night + '|' + G.wave;
    if (pulse.id !== id || pulse.G !== G) pulse = { id: id, G: G, at: t + 0.4, again: 0 };
    if (R.holdBreath) return 1; // checks only
    var len = early && !(G.wave === 0 && G.tutorial && G.night === 1) ? BREATH : 0; // a first run's first prep has its own: "build one more"
    if (t < pulse.at + len) return swell(t - pulse.at, len);
    var quiet = t - Math.max(lastTouch, calledAt, pulse.at + len);
    if (bare) return quiet > BARE ? 1 : 0; // and there they stay until something is touched
    // with a tower standing they come back just once in a prep, and go again
    if (!pulse.again) { if (quiet <= IDLE) return 0; pulse.again = t; }
    return lastTouch > pulse.again ? 0 : swell(t - pulse.again, BREATH);
  }
  function drawBuildLights(G, ui, now) {
    var t = performance.now() / 1000, dt = Math.max(0, Math.min(0.05, t - litAt)), snap = reduced() || R.snapLights; litAt = t;
    if (litFor !== G) { litFor = G; lit.a = was.a = 0; }
    var want = 0, key = '', list = null;
    if (R.noLights) { spot.list = null; return; } // test hook: the board with no lights at all, to measure them against
    // early nights: the answer to a tap is every light at full, mid-wave too on Nights 1-3
    var whole = (G.phase === 'prep' ? G.night >= 1 && G.night <= 4 : G.night >= 1 && G.night <= 3) && !ui.selected && !ui.overlayOpen;
    if (ui.placing) { key = 'move'; want = 1; list = spotList(G, ui, ui.placing, false, null); }
    else {
      var money = canPayAny(G), nope = ui.padFlash > now && money; // too few shells: the message says what a tower costs, and no light offers a spot
      var ask = ui.ask && ui.ask.G === G && ui.ask.until > t && money && G.phase === 'prep' && !ui.overlayOpen && !ui.selected ? ui.ask : null;
      var at = !ui.ring && nope && !whole ? ui.padAt : null;
      if (ask || nope || ui.ring) calledAt = t; // 8 quiet seconds are counted from when these have gone
      if ((ui.ring && !firstRun(G)) || nope) want = 1;
      else if (ask) want = ask.soft ? swell(t - ask.at, ask.until - ask.at) : 1;
      else want = nudge(G, ui, t);
      if (want > 0) { key = at ? 'answer' : 'all'; list = spotList(G, ui, 'harpoon', true, at); }
    }
    spot.list = ui.placing ? list : null;
    if (list) {
      if (key !== lit.key && lit.a > 0.01) { was = { a: lit.a, list: lit.list }; lit.a = 0; } // one set of lights gives way to another
      lit.key = key; lit.list = list;
    }
    lit.a = snap ? want : want > lit.a ? Math.min(want, lit.a + dt / 0.2) : Math.max(want, lit.a - dt / 0.4);
    was.a = snap ? 0 : Math.max(0, was.a - dt / (want > 0 ? 0.2 : 0.4));
    var tip = ui.suggest && ui.hint === 'build' ? ui.suggest : null; // the first spot has its own bright light
    [was, lit].forEach(function (s) {
      if (s.a <= 0.005) return;
      lightA = s.a * s.a * (3 - 2 * s.a);
      // a set that is fading out drops a spot the moment it is taken, or the sea has covered it
      drawLights(s.list.filter(function (q) { return !G.grid[q.r][q.c] && !flooded(G, q.c, q.r) && !(tip && tip.c === q.c && tip.r === q.r); }), now);
    });
    lightA = 1;
  }
  R.lightLevel = function () { return lit.a; };

  var underAt = 0, underV = 0, underFor = null;
  var PF = null; // profiling hook: R.prof = {} collects ms per stage
  R.draw = function (G, ui, now, again) {
    lastDraw = [G, ui, now]; if (!again) { fpsTick(now); if (backend === 'gl') fxGuard(now, ui); } if (backend === 'gl') LCGL.begin(now);
    var _t = 0; PF = R.prof ? function (n) { if (R.profSync) ctx.getImageData(0, 0, 1, 1); var t = performance.now(); R.prof[n] = (R.prof[n] || 0) + t - _t; _t = t; } : null; if (PF) _t = performance.now();
    var dt = Math.min(0.05, Math.max(0, now - lastNow)); lastNow = now;
    if (!softBuilt) buildSoft();
    var dpr = L.dpr, T = L.T;
    var sx = 0, sy = 0;
    if (G.shake > 0 && !ui.reduceMotion) { var m = Math.min(1, G.shake) * T * 0.14; sx = (Math.random() - 0.5) * m; sy = (Math.random() - 0.5) * m; }
    if (shakeV > 0) { if (!ui.reduceMotion) { var sm = Math.min(1, shakeV) * T * 0.09; sx += (Math.random() - 0.5) * sm; sy += (Math.random() - 0.5) * sm; } if (!ui.paused) shakeV = Math.max(0, shakeV - dt * 2.5); }
    var still = ui.paused || ui.overlayOpen;
    if (sweep && sweep.G !== G) sweep = null;
    if (hush && hush.G !== G) hush = null;
    if (hush && !ui.paused) hushStep(ui.overlayOpen ? 0 : dt);
    if (sweep && !ui.paused) { sweepStep(ui.overlayOpen ? 0 : dt); if (sweep.t >= sweep.dur) { G.tideAnim = sweep.to === 'high' ? 1 : 0; sweep = null; } }
    if (far) farStep(dt);
    var z = 1; // the camera leans in a touch while the tide turns
    if (sweep) z = 1 + 0.018 * Math.sin(Math.PI * Math.min(1, sweep.t / sweep.dur));
    ctx.setTransform(dpr * z, 0, 0, dpr * z, (L.ox + sx - (z - 1) * L.bw / 2) * dpr, (L.oy + sy - L.cy - (z - 1) * L.vh / 2) * dpr);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    fillScreen('#081024');
    drawTerrain(G, now); if (PF) PF('drawTerrain');
    drawRoutes(G, now); if (PF) PF('drawRoutes');
    if (sweep) drawFoam(now);
    drawScene(G, ui, now); if (PF) PF('drawScene');
    drawAmbientLow(G, ui, now); if (PF) PF('drawAmbientLow');
    drawNight(G, now); if (PF) PF('drawNight');
    drawGlowAdds(G, now); if (PF) PF('drawGlowAdds');
    drawSeaBeam(); drawFar(now);
    drawFireflies(G, ui, now); if (PF) PF('drawFireflies');
    var next = comingTide(G); // drawn over the night's shade, so it is as bright as a warning should be
    var warn = 1;
    if (root.LCUI && root.LCUI.holdArrows && root.LCUI.holdArrows()) next = null;
    if (!sweep) warned = next; else if (!next && sweep.warn) { next = sweep.warn; warn = 1 - sweep.t / 0.4; } // the warning leaves as the water moves, not in one frame
    if (next && warn > 0) { drawComing(next, now, warn); if (next === 'high') { ctx.globalAlpha = warn; drawDrops(G, now); ctx.globalAlpha = 1; } }
    drawBuildLights(G, ui, now);
    if (ui.placing) drawPlacing(G, ui);
    else if (ui.ring) drawRing(G, ui, now);
    if (ui.suggest && ui.hint === 'build' && !ui.ring && !ui.placing && !G.grid[ui.suggest.r][ui.suggest.c]) {
      drawLights([{ c: ui.suggest.c, r: ui.suggest.r, kind: 'land', k: 1, asked: true }], now); // the tip names "the ring under the arrow"
      drawSuggest(ui.suggest, now);
    }
    drawBeam(G, now); if (PF) PF('drawBeam');
    drawHaze(G, now);
    carryOn(G, ui.paused || ui.overlayOpen ? 0 : dt * (ui.speed || 1));
    drawBurstFloor();
    stepPops(ui.paused ? 0 : dt);
    drawEnemies(G, now); if (PF) PF('drawEnemies');
    drawBanks(G, now); if (PF) PF('drawBanks');
    drawProjs(G, now); if (PF) PF('drawProjs');
    drawFx(ui.paused ? 0 : dt); if (PF) PF('drawFx');
    if (ui.selected) {
      var s = ui.selected;
      towerCircles(G, s);
      var pl = 0.5 + 0.5 * Math.sin(now * 5);
      var gx = s.c * T + T / 2, gy = s.r * T + T / 2, gg = ctx.createRadialGradient(gx, gy, T * 0.15, gx, gy, T * 0.7); // soft round glow, no box
      gg.addColorStop(0, 'rgba(255,225,120,' + (0.28 + 0.14 * pl).toFixed(2) + ')'); gg.addColorStop(1, 'rgba(255,225,120,0)');
      ctx.fillStyle = gg; ctx.fillRect(gx - T * 0.75, gy - T * 0.75, T * 1.5, T * 1.5);
      ctx.strokeStyle = 'rgba(255,230,150,' + (0.55 + 0.35 * pl).toFixed(2) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(gx, gy, T * 0.52, 0, 6.283); ctx.stroke();
    }
    drawAim(G, ui);
    if (ui.hint) drawHints(G, ui, now);
    if (ui.backTo) drawHome(ui.backTo, now);
    if (PF) PF('selected+hints');
    ctx.setTransform(dpr, 0, 0, dpr, L.ox * dpr, L.oy * dpr);
    if (G.shake > 0.25 && G.phase === 'defeat') fillScreen('rgba(160,20,30,0.15)');
    if (PF) PF('vignette');
    if (backend === 'gl') LCGL.end(L);
  };

  root.LCArt = Art; root.LCR = R;
})(window);
