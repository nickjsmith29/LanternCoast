// PROTOTYPE (not for shipping as is): three looks for "where can I build", picked with window.__marks = 'A' | 'B' | 'C'.
// A: clean board, the wash on demand. B: a few lantern stakes at good bends, the wash on demand. C: the wash always there on Nights 1-4 prep.
// Everything shown comes from LC.cellAllows / LC.canMove. Each picture is painted once per set of legal cells and then only blitted.
(function (root) {
  'use strict';
  var S = 16, MARGIN = 2; // field samples per tile, tiles of field round the board
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function hs(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  var NT = new Float32Array(65536);
  for (var ni = 0; ni < 65536; ni++) NT[ni] = hs((ni & 255) * 57 + (ni >> 8) * 131);
  function noise(x, y) {
    var i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    var a = i & 255, b = (i + 1) & 255, c = (j & 255) << 8, d = ((j + 1) & 255) << 8;
    return (NT[c | a] * (1 - u) + NT[c | b] * u) * (1 - v) + (NT[d | a] * (1 - u) + NT[d | b] * u) * v;
  }
  function smooth(a, b, x) { var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }

  // ---------- which cells ----------
  // 0 none, 1 ground, 2 ground that is a dock or a rock, 3 water, 4 road (only a snare goes there)
  function legal(G, ui) {
    var LC = root.LC, COLS = LC.COLS, ROWS = LC.ROWS, m = new Uint8Array(COLS * ROWS), types = ui.placing ? [ui.placing] : G.towerSet, r, c, i, ok;
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      ok = false;
      if (ui.placing && ui.hauling) ok = LC.canMove(G, ui.hauling, c, r);
      else for (i = 0; i < types.length && !ok; i++) ok = LC.cellAllows(G, types[i], c, r);
      if (!ok) continue;
      var ch = LC.terrain(c, r);
      m[r * COLS + c] = LC.isRouteCell(c, r) ? 4 : ch === 'K' || ch === 'R' ? 2 : ch === 'W' ? 3 : 1;
    }
    return m;
  }

  // ---------- one organic shape out of the legal cells ----------
  function field(on, wob, seed) {
    var LC = root.LC, COLS = LC.COLS, ROWS = LC.ROWS, W = (COLS + 2 * MARGIN) * S, H = (ROWS + 2 * MARGIN) * S, a = new Float32Array(W * H), b = new Float32Array(W * H), x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var bx = (x + 0.5) / S - MARGIN, by = (y + 0.5) / S - MARGIN; // board tiles
      var c = Math.floor(bx + (noise(bx * 1.7 + seed, by * 1.7) - 0.5) * wob), r = Math.floor(by + (noise(bx * 1.7, by * 1.7 + seed + 9) - 0.5) * wob);
      if (c >= 0 && r >= 0 && c < COLS && r < ROWS && on(c, r)) a[y * W + x] = 1;
    }
    function blur(src, dst, rad, n, step, lines, stride) {
      for (var l = 0; l < lines; l++) {
        var o = l * stride, sum = 0, i;
        for (i = -rad; i <= rad; i++) sum += src[o + Math.max(0, Math.min(n - 1, i)) * step];
        for (i = 0; i < n; i++) { dst[o + i * step] = sum / (2 * rad + 1); sum += src[o + Math.min(n - 1, i + rad + 1) * step] - src[o + Math.max(0, i - rad) * step]; }
      }
    }
    for (var p = 0; p < 3; p++) { blur(a, b, 4, W, 1, H, W); blur(b, a, 4, H, W, W, 1); }
    // signed distance to the edge in tiles (good near the edge, which is all it is used for)
    var d = new Float32Array(W * H);
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var i = y * W + x, gx = (a[y * W + Math.min(W - 1, x + 1)] - a[y * W + Math.max(0, x - 1)]) / 2, gy = (a[Math.min(H - 1, y + 1) * W + x] - a[Math.max(0, y - 1) * W + x]) / 2;
      var g = Math.sqrt(gx * gx + gy * gy), v = a[i] - 0.5;
      d[i] = Math.max(-0.8, Math.min(0.8, v / Math.max(g, 0.03) / S));
    }
    return { d: d, w: W, h: H };
  }
  function sample(f, bx, by) {
    var x = (bx + MARGIN) * S - 0.5, y = (by + MARGIN) * S - 0.5;
    if (x < 0 || y < 0 || x >= f.w - 1 || y >= f.h - 1) return -0.8;
    var i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * f.w + i, d = f.d;
    return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + f.w] * (1 - u) + d[k + f.w + 1] * u) * v;
  }

  // ---------- painting ----------
  function view(env) { // the whole screen in board tiles
    var L = env.L, T = L.T, x0 = -(L.ox + L.spare) / T, y0 = (L.cy - L.oy - L.spare) / T;
    return { x: x0, y: y0, w: (L.sw + 2 * L.spare) / T, h: (L.sh + 2 * L.spare) / T };
  }
  // the houses, lamps and towers are cut out of the light, so they stand on it
  function cutOut(g, P, V, G, env) {
    g.save(); g.globalCompositeOperation = 'destination-out'; g.scale(P, P); g.translate(-V.x, -V.y);
    env.houses.forEach(function (h) { g.drawImage(env.house(h, !!(G.lit || G.meta)[h.b]), h.x, h.y, h.s, h.s); });
    var LC = root.LC;
    LC.LAMPS.forEach(function (l, i) { var s = env.spr[G.lampLit[i] ? 'decor-lamp' : 'decor-lamp-dim']; if (s) g.drawImage(s, l[0] + 0.25, l[1], 0.5, 1); });
    var lh = LC.MAPS[LC.curMap()].lighthouse, t = env.spr['tower-lighthouse']; if (t) g.drawImage(t, lh[0], lh[1], 2, 2);
    G.towers.forEach(function (q) { var s = env.spr['tower-' + q.type]; if (s) { g.drawImage(s, q.c, q.r, 1, 1); g.drawImage(s, q.c, q.r, 1, 1); } });
    g.restore();
  }
  var ROCK = 'M8 50 L14 24 L30 12 L50 18 L58 44 L42 56 L18 56 Z'; // the outline in assets/tile-rock.svg (64 units a tile)
  // docks and rocks: light the thing itself, with a brass edge that follows its own outline
  function objects(g, P, V, m, G, env, st) {
    var LC = root.LC, COLS = LC.COLS, cells = [], r, c;
    for (r = 0; r < LC.ROWS; r++) for (c = 0; c < COLS; c++) if (m[r * COLS + c] === 2) cells.push([c, r]);
    if (!cells.length) return;
    var w = g.canvas.width, h = g.canvas.height, sil = mk(w, h), s = sil.getContext('2d');
    s.scale(P, P); s.translate(-V.x, -V.y);
    s.save(); s.beginPath(); cells.forEach(function (q) { s.rect(q[0] - 0.06, q[1] - 0.14, 1.12, 1.24); }); s.clip();
    var art = root.LCTerrain.marksArt(G), rk = new Path2D(ROCK);
    if (art.deck) s.drawImage(art.deck.cv, art.deck.x / env.L.T - env.L.pad.l, art.deck.y / env.L.T - env.L.pad.t, art.deck.w / env.L.T, art.deck.h / env.L.T);
    cells.forEach(function (q) { if (LC.terrain(q[0], q[1]) !== 'R') return; s.save(); s.translate(q[0], q[1]); s.scale(1 / 64, 1 / 64); s.fillStyle = '#000'; s.fill(rk); s.restore(); });
    s.restore();
    var im = s.getImageData(0, 0, w, h), px = im.data; // planks and stone only: the soft shadow under them is dropped
    for (var i = 3; i < px.length; i += 4) px[i] = px[i] > 235 ? 255 : 0;
    s.setTransform(1, 0, 0, 1, 0, 0); s.putImageData(im, 0, 0);
    function tint(col) { var t = mk(w, h), q = t.getContext('2d'); q.drawImage(sil, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = col; q.fillRect(0, 0, w, h); return t; }
    function grown(img, rad) { var t = mk(w, h), q = t.getContext('2d'); for (var a = 0; a < 16; a++) q.drawImage(img, Math.cos(a / 16 * 6.283) * rad, Math.sin(a / 16 * 6.283) * rad); return t; }
    var dark = grown(tint('#0A1226'), P * 0.085), brass = grown(tint('#FFD584'), P * 0.052), hole = sil;
    [dark, brass].forEach(function (t) { var q = t.getContext('2d'); q.globalCompositeOperation = 'destination-out'; q.drawImage(hole, 0, 0); });
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.shadowColor = 'rgba(255,190,90,0.9)'; g.shadowBlur = P * 0.3; g.globalAlpha = 0.8 * st.rim; g.drawImage(brass, 0, 0); g.shadowColor = 'transparent';
    g.globalAlpha = 0.55 * st.rim; g.drawImage(dark, 0, 0); g.globalAlpha = 0.9 * st.rim; g.drawImage(brass, 0, 0);
    g.globalAlpha = 0.3 * st.fill; g.drawImage(tint('#FFC66A'), 0, 0);
    g.restore();
  }

  // a snare's ground is the road itself: a thin weedy green strand down the middle of the stretches that take one, never amber
  function strand(g, P, V, m, st) {
    if (m.indexOf(4) < 0) return;
    var LC = root.LC, COLS = LC.COLS, t = mk(g.canvas.width, g.canvas.height), q = t.getContext('2d');
    function is(c, r) { return c >= 0 && r >= 0 && c < COLS && r < LC.ROWS && m[r * COLS + c] === 4; }
    function wx(x, y) { return x + (noise(x * 2.3, y * 2.3 + 4) - 0.5) * 0.24; }
    function wy(x, y) { return y + (noise(x * 2.3 + 7, y * 2.3) - 0.5) * 0.24; }
    function seg(x0, y0, x1, y1) { q.moveTo(wx(x0, y0), wy(x0, y0)); for (var i = 1; i <= 8; i++) { var x = x0 + (x1 - x0) * i / 8, y = y0 + (y1 - y0) * i / 8; q.lineTo(wx(x, y), wy(x, y)); } }
    q.scale(P, P); q.translate(-V.x, -V.y); q.lineCap = q.lineJoin = 'round'; q.beginPath();
    for (var r = 0; r < LC.ROWS; r++) for (var c = 0; c < COLS; c++) {
      if (!is(c, r)) continue;
      var x = c + 0.5, y = r + 0.5, any = false;
      if (is(c + 1, r)) seg(x, y, x + 1, y);
      if (is(c, r + 1)) seg(x, y, x, y + 1);
      if (!is(c + 1, r) && !is(c - 1, r) && !is(c, r + 1) && !is(c, r - 1)) seg(x - 0.22, y, x + 0.22, y);
    }
    q.strokeStyle = '#0A1226'; q.lineWidth = 0.15; q.stroke(); q.strokeStyle = '#7FD89A'; q.lineWidth = 0.085; q.stroke();
    g.save(); g.globalAlpha = 0.46 * st.fill; g.drawImage(t, 0, 0); g.restore();
  }

  var STYLE = { // full strength, and the quiet version that lies there in C
    full: { fill: 1, rim: 0.86, dim: 0 },
    quiet: { fill: 0.56, rim: 0.4, dim: 0.27 }
  };
  var stills = { id: '' };
  function ground(ice) { // what never changes on a map: how close the road is, and where the grass and the snow lie
    var LC = root.LC, id = LC.curMap();
    if (stills.id === id) return stills;
    function of(set) { return field(function (c, r) { return set.indexOf(LC.terrain(c, r)) >= 0; }, 0.16, 3); }
    return (stills = { id: id, near: field(function (c, r) { return LC.isRouteCell(c, r); }, 0, 0), grass: of('GHL'), snow: ice ? of('I') : null });
  }
  function paint(G, m, env, quiet) {
    var LC = root.LC, COLS = LC.COLS, T = env.L.T, P = Math.min(44, Math.round(T * env.L.dpr)), V = view(env), st = STYLE[quiet ? 'quiet' : 'full'];
    var w = Math.ceil(V.w * P), h = Math.ceil(V.h * P), ice = LC.curMap().indexOf('ice') >= 0;
    function at(c, r) { return m[r * COLS + c]; }
    var land = field(function (c, r) { var k = at(c, r); if (k === 1) return true; if (k !== 2) return false; // a rock or dock joins the ground only where ground touches it
      return (c > 0 && at(c - 1, r) === 1) || (c < COLS - 1 && at(c + 1, r) === 1) || (r > 0 && at(c, r - 1) === 1) || (r < LC.ROWS - 1 && at(c, r + 1) === 1); }, 0.24, 3);
    var sea = m.indexOf(3) >= 0 ? field(function (c, r) { return at(c, r) === 3; }, 0.36, 11) : null;
    var still = ground(ice), near = still.near, grass = still.grass, snow = still.snow;
    var cv = mk(w, h), g = cv.getContext('2d'), im = g.createImageData(w, h), px = im.data, glow = mk(w, h), gg = glow.getContext('2d'), gm = gg.createImageData(w, h), gp = gm.data;
    var dim = st.dim ? mk(w, h) : null, dm = dim && dim.getContext('2d').createImageData(w, h), dp = dm && dm.data;
    var x, y, i = 0, aa = 1 / P;
    function over(r, g2, b, a) { // source-over into px[i]
      if (a <= 0) return;
      var pa = px[i + 3] / 255, oa = a + pa * (1 - a);
      px[i] = (r * a + px[i] * pa * (1 - a)) / oa; px[i + 1] = (g2 * a + px[i + 1] * pa * (1 - a)) / oa; px[i + 2] = (b * a + px[i + 2] * pa * (1 - a)) / oa; px[i + 3] = oa * 255;
    }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++, i += 4) {
      var bx = V.x + (x + 0.5) / P, by = V.y + (y + 0.5) / P, d = sample(land, bx, by) - 0.035, ds = sea ? sample(sea, bx, by) : -0.8;
      if (d > -0.3) {
        var inside = smooth(-aa, aa, d);
        // outside the edge: a soft dusk line, so the edge reads on pale sand and ice too
        var pale = snow ? smooth(-0.2, 0.2, sample(snow, bx, by)) : 0, green = smooth(-0.25, 0.25, sample(grass, bx, by));
        over(10, 18, 38, (1 - inside) * (1 - smooth(0, 0.16, -d)) * (0.42 + 0.08 * pale) * st.rim);
        if (inside > 0) {
          var rd = smooth(-0.8, 0.5, sample(near, bx, by)), mot = noise(bx * 0.9, by * 0.9) * 0.6 + noise(bx * 2.6 + 5, by * 2.6) * 0.4, lip = 1 - smooth(0.02, 0.34, d);
          var amt = (0.17 + 0.11 * rd + 0.13 * lip + (mot - 0.5) * 0.06) * st.fill;
          // pale snow takes a painted amber; grass takes mostly added warm light, which keeps it from going khaki
          over(245 + 10 * pale, 170 + 26 * rd - 30 * green, 82 + 22 * rd - 18 * green, inside * amt * (0.78 - 0.36 * green + 0.47 * pale));
          gp[i] = 255; gp[i + 1] = 176 - 30 * green; gp[i + 2] = 88 - 24 * green; gp[i + 3] = inside * (0.045 + 0.085 * rd + 0.03 * lip) * (1 + 0.55 * green) * (1 - pale) * st.fill * 255;
          // the brass edge: a fine line just inside, a touch uneven, as if painted by hand
          var rim = smooth(0.0, 0.016, d) * (1 - smooth(0.03, 0.054, d)) * (0.78 + 0.34 * noise(bx * 3.1, by * 3.1));
          over(255 - 41 * pale, 214 - 86 * pale, 134 - 94 * pale, Math.min(1, rim * 0.92) * st.rim);
        }
      }
      if (ds > -0.3 && d < 0.02) { // water a floating tower can take: moonlight on the sea
        ds -= 0.035; var is = smooth(-aa, aa, ds);
        over(120, 222, 214, is * (0.08 + 0.13 * (1 - smooth(0.02, 0.4, ds)) + (noise(bx * 1.4, by * 3.2) - 0.5) * 0.07) * st.fill);
        over(176, 244, 232, smooth(0.0, 0.016, ds) * (1 - smooth(0.03, 0.056, ds)) * 0.6 * st.rim);
      }
      if (dp) { // C: everything you cannot build on sits a shade darker
        var free = smooth(-0.3, 0.04, Math.max(d, ds));
        dp[i] = 4; dp[i + 1] = 10; dp[i + 2] = 34; dp[i + 3] = st.dim * (1 - free) * 255;
      }
    }
    g.putImageData(im, 0, 0); gg.putImageData(gm, 0, 0);
    strand(g, P, V, m, st);
    objects(g, P, V, m, G, env, st);
    cutOut(g, P, V, G, env); cutOut(gg, P, V, G, env);
    if (dm) { // the darker coast goes into the same picture, under the light: one blit fewer
      var dg = dim.getContext('2d'); dg.putImageData(dm, 0, 0); cutOut(dg, P, V, G, env); dg.drawImage(cv, 0, 0); cv = dim;
    }
    return { land: land, sea: sea, tint: cv, glow: ice && !grass ? null : glow, V: V };
  }

  var cache = {}, last = {}, lv = { full: 0, rest: 0 }, at = 0, forG = null;
  function get(G, ui, env, quiet) {
    var m = legal(G, ui), slot = quiet ? 'q' : 'f';
    var key = root.LC.curMap() + '|' + G.tide + '|' + env.L.T + '|' + env.L.dpr + '|' + env.L.sw + 'x' + env.L.sh + '|' + m.join('') + '|' + G.towers.map(function (t) { return t.type + t.c + ',' + t.r; }).join(';') + '|' + G.lampLit.join() + '|' + JSON.stringify(G.lit || G.meta);
    if (!cache[slot] || cache[slot].key !== key) { var t0 = performance.now(); cache[slot] = paint(G, m, env, quiet); cache[slot].key = key; cache[slot].m = m; M.buildMs = performance.now() - t0; M.builds++; }
    return cache[slot];
  }
  function blit(ctx, pic, a, env) {
    var V = pic.V, T = env.L.T, x = V.x * T, y = V.y * T, w = V.w * T, h = V.h * T;
    ctx.globalAlpha = a; ctx.drawImage(pic.tint, x, y, w, h);
    if (pic.glow) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(pic.glow, x, y, w, h); ctx.globalCompositeOperation = 'source-over'; }
    ctx.globalAlpha = 1;
  }

  // ---------- B: a few lantern stakes at the most useful bends ----------
  var good = { id: '' };
  function goodSpots(G) {
    var LC = root.LC, COLS = LC.COLS, ROWS = LC.ROWS, id = LC.curMap() + '|' + G.tide;
    if (good.id === id) return good.list;
    var R = LC.TOWER_DEFS.harpoon.levels ? LC.TOWER_DEFS.harpoon.levels[0].range : 2.4, path = LC.ROUTE[G.tide], cand = [], r, c;
    var free = Object.assign({}, G, { towers: [], grid: G.grid.map(function (row) { return row.map(function () { return null; }); }) });
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      var ch = LC.terrain(c, r);
      if ((ch !== 'G' && ch !== 'S') || !LC.cellAllows(free, 'harpoon', c, r)) continue;
      var reach = 0, p = {};
      for (var s = 0; s < path.len; s += 0.25) { LC.pointAt(path, s, p); if (Math.hypot(p.x - c - 0.5, p.y - r - 0.5) <= R) reach += 0.25; }
      cand.push({ c: c, r: r, v: reach + 0.01 * hs(c * 13 + r) });
    }
    cand.sort(function (a, b) { return b.v - a.v; });
    var out = [];
    cand.forEach(function (q) {
      if (out.length >= 5 || (out.length >= 4 && q.v < cand[0].v * 0.55)) return;
      for (var i = 0; i < out.length; i++) {
        if (Math.hypot(q.c - out[i].c, q.r - out[i].r) < 3 || q.r === out[i].r || q.c === out[i].c) return; // spread, and never two in one row or column
        for (var j = 0; j < i; j++) { var a = out[i], b = out[j]; if (Math.abs((b.c - a.c) * (q.r - a.r) - (b.r - a.r) * (q.c - a.c)) / Math.hypot(b.c - a.c, b.r - a.r) < 0.8) return; }
      }
      out.push(q);
    });
    good = { id: id, list: out };
    return out;
  }
  var stake = null, stakeP = 0;
  function stakeArt(P) { // an unlit iron lantern hung on a driftwood stake, a few beach stones at its foot
    if (stake && stakeP === P) return stake;
    var c = mk(P * 1.2, P * 1.2), g = c.getContext('2d'), INK = '#0A1226';
    g.scale(P / 100, P / 100); g.translate(10, 10); g.lineJoin = g.lineCap = 'round';
    var sh = g.createRadialGradient(0, 0, 0, 0, 0, 1); sh.addColorStop(0, 'rgba(3,8,24,0.62)'); sh.addColorStop(1, 'rgba(3,8,24,0)');
    g.save(); g.translate(52, 80); g.scale(38, 13); g.fillStyle = sh; g.beginPath(); g.arc(0, 0, 1, 0, 6.283); g.fill(); g.restore();
    function stone(x, y, rx, ry, a, col) {
      g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 6.283); g.fillStyle = col; g.fill(); g.lineWidth = 2.6; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.ellipse(x - rx * 0.2, y - ry * 0.35, rx * 0.5, ry * 0.3, a, 0, 6.283); g.fillStyle = 'rgba(232,238,255,0.45)'; g.fill();
    }
    stone(30, 74, 8, 5.5, -0.3, '#8E93AE'); stone(66, 72, 9, 6, 0.25, '#A7A2A8'); stone(79, 80, 6, 4.5, 0.1, '#77809E');
    function bar(path, wide, col, light) { g.strokeStyle = INK; g.lineWidth = wide + 5; g.stroke(path); g.strokeStyle = col; g.lineWidth = wide; g.stroke(path); if (light) { g.strokeStyle = light; g.lineWidth = wide * 0.3; g.save(); g.translate(-wide * 0.2, 0); g.stroke(path); g.restore(); } }
    bar(new Path2D('M38 80 L36 16'), 7.5, '#8A5F38', 'rgba(240,200,140,0.7)');
    bar(new Path2D('M36 20 Q46 12 60 19'), 4, '#4A5070');
    bar(new Path2D('M60 20 L60 27'), 2, '#C9A35C');
    // the lantern
    function shape(d, fill) { var p = new Path2D(d); g.fillStyle = fill; g.fill(p); g.strokeStyle = INK; g.lineWidth = 3.2; g.stroke(p); }
    var glass = g.createLinearGradient(48, 34, 72, 56); glass.addColorStop(0, '#CFE0F2'); glass.addColorStop(0.5, '#7F95BC'); glass.addColorStop(1, '#475680');
    shape('M49 36 L71 36 L68 57 L52 57 Z', glass);
    shape('M45 36 Q60 19 75 36 Z', '#D9AE5E');
    shape('M50 57 L70 57 L68 63 L52 63 Z', '#C08F45');
    g.strokeStyle = '#2B3154'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(60, 37); g.lineTo(60, 56); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(53.5, 40); g.lineTo(55, 50); g.stroke();
    g.strokeStyle = 'rgba(255,240,200,0.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(51, 32.5); g.quadraticCurveTo(55, 28, 59, 27.5); g.stroke();
    stone(24, 82, 7, 5, 0.2, '#9AA0BA'); stone(46, 84, 10, 6, -0.15, '#B3ADB0'); stone(63, 85, 6, 4, 0.3, '#868DA8');
    stake = c; stakeP = P; return c;
  }
  function stakes(ctx, G, ui, env) {
    if (G.phase !== 'prep') return;
    var T = env.L.T, art = stakeArt(Math.round(T * env.L.dpr));
    goodSpots(G).forEach(function (q) {
      if (G.grid[q.r][q.c] || !root.LC.cellAllows(G, 'harpoon', q.c, q.r)) return;
      if (ui.suggest && ui.hint === 'build' && ui.suggest.c === q.c && ui.suggest.r === q.r) return;
      if (ui.ring && ui.ring.c === q.c && ui.ring.r === q.r) return;
      ctx.drawImage(art, (q.c - 0.1) * T, (q.r - 0.16) * T, T * 1.2, T * 1.2);
    });
  }

  // the place the build ring is for: a brass hoop lying on the ground, no box
  function chosen(ctx, c, r, now, env) {
    var T = env.L.T, x = (c + 0.5) * T, y = (r + 0.56) * T, p = 0.5 + 0.5 * Math.sin(now * 3.4), rx = T * (0.47 + 0.02 * p), ry = rx * 0.82;
    var gr = ctx.createRadialGradient(x, y, 0, x, y, rx * 1.25);
    gr.addColorStop(0, 'rgba(255,238,184,0.6)'); gr.addColorStop(0.6, 'rgba(255,208,120,0.34)'); gr.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, rx * 1.25, 0, 6.283); ctx.fill();
    function hoop(w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.283); ctx.stroke(); }
    hoop(T * 0.13, '#0A1226'); hoop(T * 0.075, '#F2C66D'); hoop(T * 0.022, '#FFF3CC');
  }

  var M = {
    builds: 0, buildMs: 0,
    mode: function () { var m = root.__marks; return m === 'A' || m === 'B' || m === 'C' ? m : null; },
    draw: function (ctx, G, ui, now, env) {
      var mode = M.mode(), dt = Math.min(0.05, Math.max(0, now - at)); at = now;
      if (forG !== G) { forG = G; lv.full = lv.rest = 0; cache = {}; last = {}; }
      var active = !!(ui.placing || ui.ring || ui.padFlash > now) && (G.phase === 'prep' || G.phase === 'wave');
      var rest = mode === 'C' && G.phase === 'prep' && G.night >= 1 && G.night <= 4 && !ui.selected && !ui.overlayOpen;
      var k = env.reduced ? 1 : dt / 0.2;
      lv.full = Math.max(0, Math.min(1, lv.full + (active ? k : -k))); lv.rest = Math.max(0, Math.min(1, lv.rest + (rest ? k : -k)));
      var breathe = env.reduced ? 1 : 0.955 + 0.045 * Math.sin(now * 1.5), f = lv.full * lv.full * (3 - 2 * lv.full);
      if (mode === 'B') stakes(ctx, G, ui, env);
      if (active) last.f = get(G, ui, env, false);
      if (rest) last.q = get(G, ui, env, true);
      if (lv.rest > 0 && last.q) blit(ctx, last.q, lv.rest * (1 - f) * breathe, env);
      if (lv.full > 0 && last.f) blit(ctx, last.f, f * breathe, env);
    },
    chosen: chosen, spots: goodSpots, legal: legal,
    check: function () { // every cell centre inside the shape it is drawn by exactly when it is legal
      var p = cache.f || cache.q; if (!p) return 'nothing painted';
      var LC = root.LC, m = p.m, bad = [], n = 0;
      for (var r = 0; r < LC.ROWS; r++) for (var c = 0; c < LC.COLS; c++) {
        var k = m[r * LC.COLS + c], land = sample(p.land, c + 0.5, r + 0.5) - 0.035 > 0, sea = !!p.sea && sample(p.sea, c + 0.5, r + 0.5) - 0.035 > 0;
        n += k ? 1 : 0;
        if ((k === 1 && !land) || (k === 0 && (land || sea)) || (k === 3 && !sea) || (k === 4 && (land || sea))) bad.push(c + ',' + r + ':' + k);
      }
      return { legal: n, bad: bad };
    }
  };
  root.LCMarks = M;
})(window);
