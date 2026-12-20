/* Lantern Coast - canvas rendering. Sprites are rasterized once per size from SVG. */
(function (root) {
  'use strict';
  var LC = root.LC;
  var COLS = LC.COLS, ROWS = LC.ROWS;

  var ASSETS = ['tile-kelp-deep', 'tile-kelp-water', 'tile-kelp-bed', 'tile-kelp-shore', 'tile-ice', 'tile-deep-water', 'tile-shallow-water', 'tile-sand', 'tile-sand-flooded', 'tile-path', 'tile-grass', 'tile-rock', 'tile-dock',
    'decor-house', 'decor-lamp', 'tower-harpoon', 'tower-net', 'tower-mortar', 'tower-bell', 'tower-lighthouse',
    'tower-lamppost', 'tower-foghorn', 'tower-tidemill', 'tower-kelp', 'tower-crabpot',
    'enemy-wisp', 'enemy-puff', 'enemy-crawler', 'enemy-snuffer', 'enemy-fogwhale', 'enemy-oldfog', 'enemy-drifter', 'enemy-shellback',
    'fx-harpoon', 'fx-net', 'fx-burst', 'fx-bell-ring', 'fx-flare', 'fx-beam',
    'ui-beam', 'ui-daily', 'ui-fast', 'ui-lives', 'ui-pause', 'ui-play', 'ui-rewind', 'ui-sell', 'ui-shell', 'ui-tide-high', 'ui-tide-low', 'ui-upgrade', 'ui-wave',
    'ui-pearl', 'ui-stormbell', 'ui-haul', 'ui-storm', 'ui-weekly', 'ui-endless', 'ui-book', 'ui-moonlamp',
    'flot-salvage', 'flot-driftwood', 'flot-whetstone', 'flot-lampoil', 'flot-slack', 'flot-tar', 'flot-fuse', 'flot-lamps',
    'flot-bellmetal', 'flot-thick', 'flot-swift', 'flot-wrecker', 'bld-chapel', 'bld-netloft', 'bld-lamp', 'bld-seawall',
    'bld-shipwright', 'lens-flash3', 'lens-recharge', 'lens-cone', 'lens-burn', 'lens-lens', 'lens-bell', 'lens-stun',
    'lens-keeper', 'cap-harpoon-0', 'cap-harpoon-1', 'cap-net-0', 'cap-net-1', 'cap-mortar-0', 'cap-mortar-1', 'cap-bell-0',
    'cap-bell-1', 'cap-lamppost-0', 'cap-lamppost-1', 'cap-foghorn-0', 'cap-foghorn-1', 'cap-tidemill-0', 'cap-tidemill-1', 'cap-kelp-0',
    'cap-kelp-1', 'cap-crabpot-0', 'cap-crabpot-1'];

  var Art = { img: {}, spr: {}, T: 0, dpr: 1, missing: {} };
  // Art that has not been drawn yet falls back to a simple colored circle with the first letter, so nothing ever breaks.
  function placeholder(n) {
    var kind = n.split('-')[0], letter = (n.slice(kind.length + 1) || '?').charAt(0).toUpperCase();
    var fill = kind === 'enemy' ? '#8fdcff' : kind === 'tower' ? '#FFB547' : '#5FD6C2';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="50" r="33" fill="' + fill + '" stroke="#0A1226" stroke-width="5"/>' +
      '<circle cx="38" cy="38" r="9" fill="#fff" opacity="0.35"/><text x="48" y="62" text-anchor="middle" font-family="Fredoka,Nunito,sans-serif" font-weight="700" font-size="38" fill="#0A1226">' + letter + '</text></svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }
  Art.src = function (n) { return Art.missing[n] ? placeholder(n) : (root.LC_ASSETS && root.LC_ASSETS[n]) || 'assets/' + n + '.svg'; };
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

  var L = { T: 32, dpr: 1, bw: 0, bh: 0, w: 0, h: 0 };
  var cv, ctx, night, nctx;
  var parts = [], fxs = [], texts = [];
  var lightS, warmS, coolS;
  var flood = []; // per-frame scratch

  function buildSprites(T, dpr) {
    var P = T * dpr, s = Art.spr = {};
    ['tile-kelp-deep', 'tile-kelp-water', 'tile-kelp-bed', 'tile-kelp-shore', 'tile-ice', 'tile-deep-water', 'tile-shallow-water', 'tile-sand', 'tile-sand-flooded', 'tile-path', 'tile-grass', 'tile-rock', 'tile-dock'].forEach(function (n) {
      s[n] = raster(n, P, P);
    });
    ['tower-harpoon', 'tower-net', 'tower-mortar', 'tower-bell', 'tower-lamppost', 'tower-foghorn', 'tower-tidemill', 'tower-kelp', 'tower-crabpot'].forEach(function (n) { s[n] = raster(n, P, P); s[n + '-wet'] = wetted(s[n]); });
    s['decor-house'] = raster('decor-house', P, P); s['decor-house-dim'] = dimmed(s['decor-house']);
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

  var R = { L: L, Art: Art, ASSETS: ASSETS };

  R.init = function (canvas) { cv = canvas; ctx = cv.getContext('2d'); night = document.createElement('canvas'); nctx = night.getContext('2d'); };

  // Choose tile size for given available box. Returns {T, bw, bh}
  R.fit = function (availW, availH) {
    var T = Math.max(20, Math.min(Math.floor(availW / COLS), Math.floor(availH / ROWS)));
    return { T: T, bw: T * COLS, bh: T * ROWS };
  };
  R.resize = function (T, dpr) {
    dpr = Math.min(2, dpr || 1);
    L.T = T; L.dpr = dpr; L.bw = T * COLS; L.bh = T * ROWS;
    cv.width = L.bw * dpr; cv.height = L.bh * dpr;
    cv.style.width = L.bw + 'px'; cv.style.height = L.bh + 'px';
    night.width = cv.width; night.height = cv.height;
    if (Art.T !== T || Art.dpr !== dpr) buildSprites(T, dpr);
  };

  // pointer (css px relative to canvas) -> tile coordinates
  R.toTile = function (px, py) { return { x: px / L.T, y: py / L.T }; };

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
    texts.push({ x: x, y: y, txt: txt, color: color, t: 0, max: 1.0, size: size || 15 });
  };
  R.addFx = function (kind, x, y, r, dur, extra) { if (fxs.length > 60) fxs.shift(); var f = { kind: kind, x: x, y: y, r: r, t: 0, dur: dur || 0.4 }; if (extra) for (var k in extra) f[k] = extra[k]; fxs.push(f); };
  R.clearFx = function () { parts.length = 0; fxs.length = 0; texts.length = 0; };

  R.onEvent = function (e, G) {
    var i, a;
    switch (e.k) {
      case 'kill':
        for (i = 0; i < (e.boss ? 40 : 9); i++) {
          a = Math.random() * 6.283; var sp = rnd(0.6, e.boss ? 4 : 2.2);
          R.addPart(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.35, 0.7), rnd(0.05, 0.12), e.boss ? '#CDB8FF' : '#BFF3FF', true);
        }
        R.addText(e.x, e.y - 0.3, '+' + e.reward, '#FFC1A8', e.boss ? 20 : 14);
        break;
      case 'hit': for (i = 0; i < 4; i++) R.addPart(e.x, e.y, rnd(-1.5, 1.5), rnd(-1.5, 1.5), 0.25, 0.05, '#FFF4DC', false); break;
      case 'burst': R.addFx('burst', e.x, e.y, e.r, 0.45); break;
      case 'flash': R.addFx('spotwarn', e.x, e.y, e.r || 1.3, 0.3); break;
      case 'lburst':
        R.addFx('spotland', e.x, e.y, e.r, 0.55);
        for (i = 0; i < 10; i++) R.addPart(e.x, e.y, rnd(-2.2, 2.2), rnd(-2.2, 2.2), 0.5, 0.07, '#FFF0B8', true);
        if (e.n >= 4) R.addText(e.x, e.y - 0.8, 'x' + e.n, '#FFE9A0', 24);
        break;
      case 'net': R.addFx('net', e.x, e.y, e.r, 0.5); break;
      case 'bell': R.addFx('ring', e.t.x, e.t.y, e.range, 0.7); break;
      case 'stormbell': R.addFx('ring', LC.LAMP_POS.x, LC.LAMP_POS.y, 9, 1.0); R.addFx('ring', LC.LAMP_POS.x, LC.LAMP_POS.y, 6, 0.7); break;
      case 'place':
        R.addFx('ring', e.t.x, e.t.y, 0.7, 0.4);
        for (i = 0; i < 8; i++) { a = i / 8 * 6.283; R.addPart(e.t.x, e.t.y + 0.2, Math.cos(a) * 1.2, Math.sin(a) * 0.6, 0.4, 0.06, '#FFE9B0', true); }
        break;
      case 'upgrade':
        for (i = 0; i < 12; i++) R.addPart(e.t.x + rnd(-0.3, 0.3), e.t.y + rnd(-0.1, 0.3), rnd(-0.2, 0.2), rnd(-1.8, -0.6), 0.7, 0.06, '#FFD98A', true);
        R.addFx('ring', e.t.x, e.t.y, 0.9, 0.5);
        break;
      case 'sell': R.addText(e.t.x, e.t.y - 0.3, '+' + e.v, '#FFC1A8', 15); break;
      case 'horn': R.addFx('horn', e.t.x, e.t.y, e.range, 0.8); break;
      case 'crab': R.addFx('crab', e.x, e.y, 0.6, 0.55, { sx: e.t.x, sy: e.t.y }); for (i = 0; i < 6; i++) R.addPart(e.x, e.y, rnd(-1.4, 1.4), rnd(-1.8, -0.2), 0.5, 0.05, '#BFF3FF', true); break;
      case 'snare': R.addFx('snare', e.x, e.y, 0.6, 0.6); break;
      case 'mill':
        R.addText(e.t.x, e.t.y - 0.45, '+' + e.v, '#FFC1A8', 15);
        for (i = 0; i < 6; i++) R.addPart(e.t.x + rnd(-0.3, 0.3), e.t.y, rnd(-0.4, 0.4), rnd(-1.5, -0.5), 0.6, 0.05, '#FFD98A', true);
        break;
      case 'crack': for (i = 0; i < 8; i++) { a = Math.random() * 6.283; R.addPart(e.x, e.y, Math.cos(a) * 2, Math.sin(a) * 2, 0.45, 0.07, '#D8E6FF', false); } break;
      case 'split': for (i = 0; i < 8; i++) { a = i / 8 * 6.283; R.addPart(e.x, e.y, Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0.4, 0.06, '#BFF3FF', true); } R.addFx('ring', e.x, e.y, 0.7, 0.4); break;
      case 'leak': R.addText(L.T ? e.x : 0, Math.min(12.4, e.y) - 0.5, '-' + e.n, '#FF6B6B', 20); break;
      case 'clear': R.addText(4, 6.5, 'Wave ' + e.w + ' cleared!  +' + e.bonus, '#FFE9B0', 18); break;
      case 'snuff': break;
    }
  };

  // ---------- main draw ----------
  var tileShade = [];
  function drawTerrain(G, now) {
    var T = L.T, anim = G.tideAnim, r, c, ch, x, y, rc;
    var lowCells = LC.ROUTE.low.cells, highCells = LC.ROUTE.high.cells, kelpMap = LC.curMap() === 'kelp';
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        ch = LC.MAP[r].charAt(c); x = c * T; y = r * T; rc = r * COLS + c;
        switch (ch) {
          case 'D': spr(kelpMap ? 'tile-kelp-deep' : 'tile-deep-water', x, y, T, T); break;
          case 'W':
            // Kelp Cove: tinted water, with kelp beds on the shallows the lanes do not cross
            spr(kelpMap ? ((lowCells[rc] || highCells[rc] || ((c * 7 + r * 13) % 3)) ? 'tile-kelp-water' : 'tile-kelp-bed') : 'tile-shallow-water', x, y, T, T); break;
          case 'S':
            spr('tile-sand', x, y, T, T);
            if (lowCells[rc] && anim < 1) { ctx.globalAlpha = 1 - anim; spr('tile-path', x, y, T, T); ctx.globalAlpha = 1; }
            if (anim > 0) { ctx.globalAlpha = anim; spr('tile-sand-flooded', x, y, T, T); ctx.globalAlpha = 1; }
            break;
          case 'I':
            spr('tile-ice', x, y, T, T);
            if (lowCells[rc] && anim < 1) { ctx.globalAlpha = 1 - anim; spr('tile-path', x, y, T, T); ctx.globalAlpha = 1; }
            if (anim > 0) { ctx.globalAlpha = anim; spr('tile-shallow-water', x, y, T, T); ctx.globalAlpha = 1; }
            break;
          case 'R': spr('tile-rock', x, y, T, T); break;
          case 'K': spr('tile-dock', x, y, T, T); break;
          default:
            spr(kelpMap ? 'tile-kelp-shore' : 'tile-grass', x, y, T, T);
            if (lowCells[rc] || highCells[rc]) spr('tile-path', x, y, T, T);
        }
        if (ch === 'D' || ch === 'W' || ((ch === 'S' || ch === 'I') && anim > 0)) {
          // shimmer
          var a = (ch === 'S' || ch === 'I' ? anim : 1) * 0.16;
          ctx.strokeStyle = 'rgba(220,245,255,' + a.toFixed(3) + ')'; ctx.lineWidth = Math.max(1, T / 24);
          ctx.beginPath();
          var ph = now * 0.6 + c * 1.7 + r * 2.3;
          for (var k = 0; k < 2; k++) {
            var sx = x + T * (0.15 + 0.4 * ((Math.sin(ph + k * 2.1) + 1) / 2)), sy = y + T * (0.3 + 0.4 * k);
            ctx.moveTo(sx, sy); ctx.lineTo(sx + T * 0.28, sy);
          }
          ctx.stroke();
        }
      }
    }
  }

  function routeAlpha(G, which) {
    var a = which === 'high' ? G.tideAnim : 1 - G.tideAnim;
    return a;
  }

  function drawRoutes(G, now) {
    var T = L.T, which, R2, A, s, p = {}, ghost, i;
    var turns = LC.tideTurnsIn(G);
    var cur = G.tide;
    ['low', 'high'].forEach(function (name) {
      A = routeAlpha(G, name);
      ghost = (name !== cur) && turns === 1 && G.tideAnim === (cur === 'high' ? 1 : 0);
      if (A < 0.02 && !ghost) return;
      R2 = LC.ROUTE[name];
      // water flow shimmer on water route cells
      if (A > 0.02) {
        var cells = R2.cells;
        for (var k in cells) {
          var c = k % COLS, r = (k / COLS) | 0, ch = LC.MAP[r].charAt(c);
          if (ch !== 'W' && ch !== 'D') continue;
          ctx.save(); ctx.beginPath(); ctx.rect(c * T, r * T, T, T); ctx.clip();
          ctx.fillStyle = 'rgba(255,255,255,' + (0.1 * A).toFixed(3) + ')';
          for (i = 0; i < 3; i++) {
            var oy = ((now * 0.9 + i / 3) % 1) * T * 1.4 - T * 0.2;
            ctx.fillRect(c * T + T * (0.22 + i * 0.26), r * T + oy, Math.max(2, T * 0.06), T * 0.32);
          }
          ctx.restore();
        }
      }
      var alpha = ghost ? 0.3 + 0.12 * Math.sin(now * 3) : A * 0.75;
      var gap = 0.55, off = (now * 0.9) % gap;
      for (s = off; s < R2.len; s += gap) {
        LC.pointAt(R2, s, p);
        if (p.y < 0.2 || p.y > ROWS - 0.2) continue;
        var near = Math.min(1, Math.min(s, R2.len - s) / 0.8);
        var x = p.x * T, y = p.y * T;
        ctx.fillStyle = 'rgba(255,245,214,' + (alpha * 0.9 * near).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x, y, T * 0.045, 0, 6.283); ctx.fill();
      }
      // arrows every ~2.2 tiles
      var ar = (now * 0.9) % 2.2;
      for (s = ar; s < R2.len; s += 2.2) {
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

  function drawTowerSprite(G, t, now, alpha, x, y) {
    var T = L.T, name = 'tower-' + t.type, wet = t.wet;
    var bob = Math.sin(now * 2 + t.id) * 0.012;
    var sc = 1 + bob;
    var rec = t.fireT && now ? Math.max(0, 1 - (G.t - t.fireT) * 6) : 0;
    sc += rec * 0.06 + t.flash * 0.1;
    ctx.save();
    ctx.globalAlpha = t.doused > G.t ? alpha * 0.45 : alpha;
    ctx.translate(x + T / 2, y + T);
    ctx.scale(sc, sc * (1 + (t.type === 'bell' ? Math.sin(now * 2.4 + t.id) * 0.012 : 0)));
    ctx.drawImage(Art.spr[wet ? name + '-wet' : name], -T / 2, -T, T, T);
    ctx.restore();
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
    var lit = G.meta;
    for (i = 0; i < LC.HOUSES.length; i++) {
      var h = LC.HOUSES[i], on = !!(G.lit || G.meta)[LC.HOUSE_BUILDINGS[i]];
      spr(on ? 'decor-house' : 'decor-house-dim', h[0] * T, h[1] * T, T, T);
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
      var pop = Math.min(1, (G.t - t.born) / 0.25);
      var yoff = (1 - pop) * -T * 0.5;
      drawTowerSprite(G, t, now, 0.35 + 0.65 * pop, t.c * T, t.r * T + yoff);
      if (t.wet) {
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

  function drawNight(G, now) {
    var T = L.T, i, dpr = L.dpr;
    nctx.setTransform(1, 0, 0, 1, 0, 0);
    nctx.globalCompositeOperation = 'source-over'; nctx.globalAlpha = 1;
    nctx.clearRect(0, 0, night.width, night.height);
    nctx.fillStyle = 'rgba(4,9,30,0.6)'; nctx.fillRect(0, 0, night.width, night.height);
    nctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    nctx.globalCompositeOperation = 'destination-out';
    var fl = 1 + 0.03 * Math.sin(now * 3.1);
    var lp = LC.LAMP_POS;
    lightAt(lp.x * T, lp.y * T, T * 3.8 * fl, 1);
    for (i = 0; i < LC.HOUSES.length; i++) if ((G.lit || G.meta)[LC.HOUSE_BUILDINGS[i]]) lightAt((LC.HOUSES[i][0] + 0.5) * T, (LC.HOUSES[i][1] + 0.55) * T, T * 1.7, 0.85);
    for (i = 0; i < LC.LAMPS.length; i++) if (G.lampLit[i]) lightAt((LC.LAMPS[i][0] + 0.5) * T, (LC.LAMPS[i][1] + 0.3) * T, T * 2.0 * fl, 0.9);
    for (i = 0; i < G.towers.length; i++) { var t = G.towers[i]; if (t.type === 'lamppost') lightAt(t.x * T, (t.y - 0.1) * T, T * 2.1, 0.92); else lightAt(t.x * T, (t.y - 0.1) * T, T * 1.05, 0.5); }
    nctx.globalAlpha = 1;
    if (G.beam.on) {
      drawBeamShape(nctx, G, beamGradient(nctx, G, 0.95, 0.5, '255,255,255'), 14);
    }
    nctx.globalAlpha = 1;
    nctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(night, 0, 0, L.bw, L.bh);
  }

  function drawGlowAdds(G, now) {
    var T = L.T, i, lp = LC.LAMP_POS;
    ctx.globalCompositeOperation = 'lighter';
    var hot = G.beam.on ? 1 : 0.6;
    ctx.globalAlpha = 0.9 * hot; ctx.drawImage(warmS, lp.x * T - T * 3.2, lp.y * T - T * 3.2, T * 6.4, T * 6.4);
    ctx.globalAlpha = 0.55;
    for (i = 0; i < LC.HOUSES.length; i++) if ((G.lit || G.meta)[LC.HOUSE_BUILDINGS[i]]) ctx.drawImage(warmS, (LC.HOUSES[i][0] - 0.4) * T, (LC.HOUSES[i][1] - 0.3) * T, T * 1.8, T * 1.8);
    for (i = 0; i < LC.LAMPS.length; i++) if (G.lampLit[i]) ctx.drawImage(warmS, (LC.LAMPS[i][0] - 0.7) * T, (LC.LAMPS[i][1] - 0.9) * T, T * 2.4, T * 2.4);
    ctx.globalAlpha = 0.5;
    for (i = 0; i < G.towers.length; i++) if (G.towers[i].type === 'lamppost') ctx.drawImage(warmS, (G.towers[i].x - 1.2) * T, (G.towers[i].y - 1.3) * T, T * 2.4, T * 2.4);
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

  function enemyAlpha(G, e) {
    if (!e.hidden) return 1;
    return e.revealUntil > G.t ? 1 : 0.5;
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

  function drawEnemies(G, now) {
    var T = L.T, i, e, es = G.enemies.slice().sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < es.length; i++) {
      e = es[i];
      var name = 'enemy-' + e.type, s = Art.spr[name];
      if (!s) continue;
      var w = s.width / L.dpr, h = s.height / L.dpr;
      var bob = Math.sin(now * 5 + e.ph) * T * 0.035, wob = Math.sin(now * 4 + e.ph) * 0.07;
      var al = enemyAlpha(G, e), x = e.x * T, y = e.y * T;
      var big = e.d.boss;
      // glow
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = al * (big ? 0.7 : 0.55);
      var gr = (big ? 2.4 : 1.0) * T;
      ctx.drawImage(coolS, x - gr, y - gr + bob, gr * 2, gr * 2);
      ctx.globalCompositeOperation = 'source-over';
      // shadow
      ctx.globalAlpha = al * 0.25; ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(x, y + h * 0.42, w * 0.3, h * 0.08, 0, 0, 6.283); ctx.fill();
      ctx.globalAlpha = al;
      ctx.save(); ctx.translate(x, y + bob); ctx.rotate(wob * (big ? 0.4 : 1));
      var sq = 1 + Math.sin(now * 5 + e.ph) * 0.025;
      ctx.scale(2 - sq, sq);
      ctx.drawImage(s, -w / 2, -h / 2, w, h);
      if (e.flash > 0.01) {
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * e.flash * 0.7;
        ctx.drawImage(s, -w / 2, -h / 2, w, h);
      }
      if (e.slowT > 0 || e.beamSlow) {
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * 0.25;
        ctx.drawImage(s, -w / 2, -h / 2, w, h);
      }
      ctx.restore();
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
      f = fxs[i]; f.t += dt; k = f.t / f.dur;
      if (k >= 1) { fxs.splice(i, 1); continue; }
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
      } else if (f.kind === 'spotwarn') {
        // the delay before the burst lands: the real circle, drawn at its true radius, with a shrinking inner pulse
        ctx.globalAlpha = 0.9; ctx.strokeStyle = '#FFE9A0'; ctx.lineWidth = Math.max(2, T * 0.06); ctx.setLineDash([T * 0.18, T * 0.12]);
        ctx.beginPath(); ctx.arc(x, y, f.r * T, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
        ctx.globalAlpha = 0.5; ctx.lineWidth = Math.max(2, T * 0.04);
        ctx.beginPath(); ctx.arc(x, y, f.r * T * (1 - k), 0, 6.283); ctx.stroke();
      } else if (f.kind === 'spotland') {
        // the landing: a light-filled disc exactly as wide as the burst, fading out
        var gr = ctx.createRadialGradient(x, y, 0, x, y, f.r * T);
        gr.addColorStop(0, 'rgba(255,250,215,' + (0.85 * (1 - k)).toFixed(3) + ')'); gr.addColorStop(0.7, 'rgba(255,225,140,' + (0.5 * (1 - k)).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,200,100,' + (0.3 * (1 - k)).toFixed(3) + ')');
        ctx.globalAlpha = 1; ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, f.r * T, 0, 6.283); ctx.fill();
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#FFF0B8'; ctx.lineWidth = Math.max(2, T * 0.07);
        ctx.beginPath(); ctx.arc(x, y, f.r * T, 0, 6.283); ctx.stroke();
      } else if (f.kind === 'ring') {
        var rs = f.r * 2.0 * T * (0.25 + 0.75 * k);
        ctx.globalAlpha = (1 - k) * 0.85; ctx.drawImage(Art.spr['fx-bell-ring'], x - rs / 2, y - rs / 2, rs, rs);
      }
      ctx.globalAlpha = 1;
    }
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
    for (i = texts.length - 1; i >= 0; i--) {
      var tx = texts[i]; tx.t += dt;
      if (tx.t > tx.max) { texts.splice(i, 1); continue; }
      var kk = tx.t / tx.max;
      ctx.globalAlpha = Math.min(1, (1 - kk) * 2);
      ctx.font = '700 ' + tx.size + 'px Fredoka, Nunito, sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = '#0A1226'; ctx.lineJoin = 'round';
      var ty = (tx.y - kk * 0.8) * T;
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

  function drawPlacing(G, ui, now) {
    var T = L.T, type = ui.placing, def = LC.TOWER_DEFS[type];
    var pulse = 0.5 + 0.5 * Math.sin(now * 4);
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      var ok = LC.cellAllows(G, type, c, r);
      if (ok) {
        ctx.fillStyle = 'rgba(255,233,150,' + (0.18 + 0.2 * pulse).toFixed(3) + ')';
        ctx.fillRect(c * T + 2, r * T + 2, T - 4, T - 4);
        ctx.strokeStyle = 'rgba(255,240,180,' + (0.5 + 0.3 * pulse).toFixed(3) + ')'; ctx.lineWidth = 2;
        ctx.strokeRect(c * T + 3, r * T + 3, T - 6, T - 6);
      }
    }
    if (type === 'kelp') { // kelp: gold ring where both tides' routes cross, red dot where sand floods at high tide
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        if (!LC.cellAllows(G, 'kelp', c, r)) continue;
        var both = LC.ROUTE.low.cells[r * COLS + c] && LC.ROUTE.high.cells[r * COLS + c];
        if (both) { ctx.strokeStyle = 'rgba(255,214,90,0.95)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(c * T + T / 2, r * T + T / 2, T * 0.3, 0, 6.283); ctx.stroke(); }
        else if (LC.terrain(c, r) === 'S') { ctx.fillStyle = 'rgba(255,90,90,0.9)'; ctx.beginPath(); ctx.arc(c * T + T * 0.8, r * T + T * 0.2, T * 0.09, 0, 6.283); ctx.fill(); }
      }
    }
    var h = ui.hover;
    if (h && h.c >= 0 && h.c < COLS && h.r >= 0 && h.r < ROWS) {
      var res = LC.canPlace(G, type, h.c, h.r), ok2 = res.ok;
      if (ok2) {
        ctx.globalAlpha = 0.7; spr('tower-' + type, h.c * T, h.r * T, T, T); ctx.globalAlpha = 1;
        var rr = def.levels[0].range;
        if (G.meta.shipwright) { var ch = LC.terrain(h.c, h.r); if (ch === 'K' || ch === 'R') rr *= 1.15; }
        if (rr > 0.8) rangeCircle(h.c + 0.5, h.r + 0.5, rr);
      } else {
        ctx.fillStyle = 'rgba(255,70,70,0.35)'; ctx.fillRect(h.c * T, h.r * T, T, T);
        ctx.strokeStyle = 'rgba(255,110,110,0.8)'; ctx.lineWidth = 2; ctx.strokeRect(h.c * T + 1, h.r * T + 1, T - 2, T - 2);
      }
    }
  }

  function drawHints(G, ui, now) {
    var T = L.T, pulse = 0.5 + 0.5 * Math.sin(now * 5);
    if (ui.hint === 'tower') {
      for (var i = 0; i < G.towers.length; i++) {
        var t = G.towers[i];
        ctx.strokeStyle = 'rgba(255,225,120,' + (0.5 + 0.5 * pulse).toFixed(2) + ')'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(t.x * T, (t.y - 0.05) * T, T * (0.55 + 0.08 * pulse), 0, 6.283); ctx.stroke();
      }
    }
    if (ui.aim && G.phase === 'wave' && G.ab.charges >= 1) { // a finger held on the sea: the circle the burst will cover
      ctx.strokeStyle = 'rgba(255,240,180,0.85)'; ctx.lineWidth = 2.5; ctx.setLineDash([T * 0.18, T * 0.12]);
      ctx.beginPath(); ctx.arc(ui.aim.tx * T, ui.aim.ty * T, (G.fl ? G.fl.r : 1.3) * T, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,240,180,0.12)'; ctx.fill();
    }
    if (ui.hint === 'beam') {
      // the marker sits on the clump of fog the tutorial sends (the lead six), at the burst's true size
      var lead = G.enemies.slice().sort(function (a, b) { return b.s - a.s; }).slice(0, 6), mx = 5.6, my = 5;
      if (lead.length >= 3) { mx = 0; my = 0; lead.forEach(function (q) { mx += q.x / lead.length; my += q.y / lead.length; }); }
      var cx = mx * T, cy = my * T, k = (now * 0.8) % 1;
      ctx.strokeStyle = 'rgba(255,240,180,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([T * 0.18, T * 0.12]);
      ctx.beginPath(); ctx.arc(cx, cy, (G.fl ? G.fl.r : 1.3) * T, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,240,180,' + (1 - k).toFixed(2) + ')'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, T * (0.3 + k * 0.7), 0, 6.283); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,180,0.9)'; ctx.beginPath(); ctx.arc(cx, cy, T * 0.16, 0, 6.283); ctx.fill();
      // dotted guide to the lamp
      var lp = LC.LAMP_POS;
      ctx.setLineDash([3, 8]); ctx.strokeStyle = 'rgba(255,240,180,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(lp.x * T, lp.y * T); ctx.lineTo(cx, cy); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  var lastNow = 0;
  R.draw = function (G, ui, now) {
    var dt = Math.min(0.05, Math.max(0, now - lastNow)); lastNow = now;
    var dpr = L.dpr, T = L.T;
    var sx = 0, sy = 0;
    if (G.shake > 0 && !ui.reduceMotion) { var m = Math.min(1, G.shake) * T * 0.14; sx = (Math.random() - 0.5) * m; sy = (Math.random() - 0.5) * m; }
    ctx.setTransform(dpr, 0, 0, dpr, sx * dpr, sy * dpr);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#081024'; ctx.fillRect(-20, -20, L.bw + 40, L.bh + 40);
    drawTerrain(G, now);
    drawRoutes(G, now);
    drawScene(G, ui, now);
    drawNight(G, now);
    drawGlowAdds(G, now);
    if (ui.placing) drawPlacing(G, ui, now);
    drawBeam(G, now);
    drawEnemies(G, now);
    drawBanks(G, now);
    drawProjs(G, now);
    drawFx(ui.paused ? 0 : dt);
    if (ui.selected) {
      var s = ui.selected;
      if (LC.towerRange(G, s) > 0.8) rangeCircle(s.x, s.y, LC.towerRange(G, s));
      var pl = 0.5 + 0.5 * Math.sin(now * 5);
      ctx.strokeStyle = 'rgba(255,225,120,' + (0.6 + 0.4 * pl).toFixed(2) + ')'; ctx.lineWidth = 3;
      ctx.strokeRect(s.c * T + 2, s.r * T + 2, T - 4, T - 4);
    }
    if (ui.hint) drawHints(G, ui, now);
    // vignette
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var vg = ctx.createRadialGradient(L.bw / 2, L.bh / 2, L.bh * 0.35, L.bw / 2, L.bh / 2, L.bh * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,5,18,0.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, L.bw, L.bh);
    if (G.shake > 0.25 && G.phase === 'defeat') { ctx.fillStyle = 'rgba(160,20,30,0.15)'; ctx.fillRect(0, 0, L.bw, L.bh); }
  };

  root.LCArt = Art; root.LCR = R;
})(window);
