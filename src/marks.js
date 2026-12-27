/* Lantern Coast - "where can I build": lantern light lying on the ground (render.js draws it).
   window.__marks picks the look: 'A' (the default) is a clean board with the light on demand, 'B' adds a few lantern stakes,
   'C' leaves the light on through Nights 1-4 prep, 'off' is the old separate lights.
   Everything shown comes from LC.cellAllows / LC.canMove. The shape follows the painting (road, shoreline, obstacles) and never
   covers the centre of a cell that isn't legal. Each picture is painted once per set of legal cells, small (it is soft anyway),
   in idle time when possible, into canvases that are used again and again; drawing it is two to four blits. */
(function (root) {
  'use strict';
  var P = 24; // samples per tile
  var DIM = 0.24; // how much darker everything you can't build on gets while the light is up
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

  // ---------- the frame the pictures are painted in: the whole screen, P samples to a tile ----------
  function view(env) {
    var L = env.L, T = L.T, x0 = -(L.ox + L.spare) / T, y0 = (L.cy - L.oy - L.spare) / T;
    var w = Math.ceil((L.sw + 2 * L.spare) / T * P), h = Math.ceil((L.sh + 2 * L.spare) / T * P);
    return { x: x0, y: y0, w: w / P, h: h / P, pw: w, ph: h };
  }
  function blur(a, w, h, rad) { // a box blur, across then down, in place
    var tmp = new Float32Array(Math.max(w, h));
    function line(o, step, n) {
      var sum = 0, i;
      for (i = 0; i < n; i++) tmp[i] = a[o + i * step];
      for (i = -rad; i <= rad; i++) sum += tmp[i < 0 ? 0 : i >= n ? n - 1 : i];
      for (i = 0; i < n; i++) { a[o + i * step] = sum / (2 * rad + 1); var p = i + rad + 1, q = i - rad; sum += tmp[p >= n ? n - 1 : p] - tmp[q < 0 ? 0 : q]; }
    }
    for (var y = 0; y < h; y++) line(y * w, 1, w);
    for (var x = 0; x < w; x++) line(x, w, h);
  }
  // uneven edges, pools of light and ripples, worked out once per size
  var grain = { id: '' };
  function grainFor(V) {
    var id = V.pw + 'x' + V.ph + '@' + V.x.toFixed(3) + ',' + V.y.toFixed(3);
    if (grain.id === id) return grain;
    var n = V.pw * V.ph, g = { id: id, wob: new Float32Array(n), pool: new Float32Array(n), rim: new Float32Array(n) }, x, y, i = 0;
    for (y = 0; y < V.ph; y++) for (x = 0; x < V.pw; x++, i++) {
      var bx = V.x + (x + 0.5) / P, by = V.y + (y + 0.5) / P;
      g.wob[i] = (noise(bx * 1.5 + 3, by * 1.5) - 0.5) * 0.2 + (noise(bx * 3.9, by * 3.9 + 9) - 0.5) * 0.08;
      // the board's own edge is a straight line, so the light frays well short of it, never along it
      var rim = Math.min(bx, root.LC.COLS - bx, root.LC.ROWS - by);
      if (rim < 0.6) { var fray = Math.min(0.6, 0.6 - rim); g.wob[i] += fray * (0.05 + 1.1 * noise(bx * 1.3 + 5, by * 1.3)); g.rim[i] = fray; }
      g.pool[i] = noise(bx * 0.73 + 11, by * 0.91) * 0.65 + noise(bx * 1.9, by * 2.3 + 5) * 0.35;
    }
    return (grain = g);
  }
  // what the painting shows at each sample: land (not sea), road, grass. Read off the terrain's own shapes, once per map and tide.
  var masks = {};
  function maskFor(G, V, env) {
    var art = root.LCTerrain.marksArt(G), LC = root.LC;
    var id = art.key + '|' + V.pw + 'x' + V.ph + '@' + V.x.toFixed(3) + ',' + V.y.toFixed(3), slot = G.tide;
    if (masks[slot] && masks[slot].id === id) return masks[slot];
    var cv = mk(V.pw, V.ph), g = cv.getContext('2d', { willReadFrequently: true }), n = V.pw * V.ph;
    g.fillStyle = '#000'; g.fillRect(0, 0, V.pw, V.ph);
    g.globalCompositeOperation = 'lighter';
    g.save(); g.scale(P, P); g.translate(-V.x - art.padl, -V.y - art.padt); g.scale(1 / art.T, 1 / art.T);
    if (art.land) { g.fillStyle = '#f00'; g.fill(art.land); }
    if (art.road) { g.fillStyle = '#0f0'; g.fill(art.road); }
    if (art.grass) { g.save(); if (art.land) g.clip(art.land); g.fillStyle = '#00f'; g.fill(art.grass); g.restore(); }
    g.restore();
    var px = g.getImageData(0, 0, V.pw, V.ph).data, land = new Float32Array(n), road = new Float32Array(n), grass = new Float32Array(n), i;
    for (i = 0; i < n; i++) { land[i] = px[i * 4] / 255; road[i] = px[i * 4 + 1] / 255; grass[i] = px[i * 4 + 2] / 255; }
    for (var r = 0; r < LC.ROWS; r++) for (var c = 0; c < LC.COLS; c++) { // a dock is dry wood standing in the sea
      if (LC.terrain(c, r) !== 'K') continue;
      for (var y = Math.round((r + 0.08 - V.y) * P); y < Math.round((r + 0.92 - V.y) * P); y++) for (var x = Math.round((c + 0.08 - V.x) * P); x < Math.round((c + 0.92 - V.x) * P); x++) if (x >= 0 && y >= 0 && x < V.pw && y < V.ph) land[y * V.pw + x] = 1;
    }
    blur(land, V.pw, V.ph, 1); blur(road, V.pw, V.ph, 1); blur(grass, V.pw, V.ph, 4);
    var snow = null;
    if (LC.curMap().indexOf('ice') >= 0 || art.ice) {
      snow = new Float32Array(n);
      for (i = 0; i < n; i++) snow[i] = land[i] * (1 - grass[i]);
    }
    return (masks[slot] = { id: id, land: land, road: road, grass: grass, snow: snow, deck: art.deck, view: art });
  }

  // ---------- the shape of the light ----------
  // distance in tiles (below 0 inside) from each sample to a set of cells, neighbours joined, corners rounded
  function distTo(on, V, round) {
    var LC = root.LC, COLS = LC.COLS, ROWS = LC.ROWS, d = new Float32Array(V.pw * V.ph), RC = round ? 0.5 : 0.36, A = 0.5 - RC, any = false, r, c, i;
    for (i = 0; i < d.length; i++) d[i] = 1;
    function box(x0, y0, x1, y1) { // the rectangle of cell centres x0..x1, y0..y1, grown to the rounded cells
      any = true;
      var cx = (x0 + x1) / 2 + 0.5, cy = (y0 + y1) / 2 + 0.5, hx = (x1 - x0) / 2 + A, hy = (y1 - y0) / 2 + A;
      var ax = Math.max(0, Math.floor((cx - hx - 1 - V.x) * P)), bx = Math.min(V.pw, Math.ceil((cx + hx + 1 - V.x) * P));
      var ay = Math.max(0, Math.floor((cy - hy - 1 - V.y) * P)), by = Math.min(V.ph, Math.ceil((cy + hy + 1 - V.y) * P));
      for (var y = ay; y < by; y++) {
        var qy = Math.abs(V.y + (y + 0.5) / P - cy) - hy, o = y * V.pw;
        for (var x = ax; x < bx; x++) {
          var qx = Math.abs(V.x + (x + 0.5) / P - cx) - hx, v;
          if (qx > 0 && qy > 0) v = Math.sqrt(qx * qx + qy * qy) - RC; else v = (qx > qy ? qx : qy) - RC;
          if (v < d[o + x]) d[o + x] = v;
        }
      }
    }
    function is(c, r) { return c >= 0 && r >= 0 && c < COLS && r < ROWS && on(c, r); }
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      if (!is(c, r)) continue;
      var e = is(c + 1, r), s = is(c, r + 1), q = e && s && is(c + 1, r + 1);
      box(c, r, c, r);
      if (e) box(c, r, c + 1, r);
      if (s) box(c, r, c, r + 1);
      if (q) box(c, r, c + 1, r + 1);
    }
    if (!any) return null;
    blur(d, V.pw, V.ph, 3);
    return d;
  }
  // where two lit cells only touch corner to corner, a clean dark slit goes between them
  function part(a, on, V) {
    var LC = root.LC, COLS = LC.COLS, ROWS = LC.ROWS, R = 0.62, r, c;
    function is(c, r) { return c >= 0 && r >= 0 && c < COLS && r < ROWS && on(c, r); }
    for (r = 1; r < ROWS; r++) for (c = 1; c < COLS; c++) {
      var tl = is(c - 1, r - 1), tr = is(c, r - 1), bl = is(c - 1, r), br = is(c, r), s = 0;
      if (tl && br && !tr && !bl) s = 1; else if (tr && bl && !tl && !br) s = -1; else continue;
      var x0 = Math.max(0, Math.floor((c - R - V.x) * P)), x1 = Math.min(V.pw, Math.ceil((c + R - V.x) * P));
      var y0 = Math.max(0, Math.floor((r - R - V.y) * P)), y1 = Math.min(V.ph, Math.ceil((r + R - V.y) * P));
      for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) {
        var dx = V.x + (x + 0.5) / P - c, dy = V.y + (y + 0.5) / P - r, far = smooth(0.34, R, Math.sqrt(dx * dx + dy * dy));
        if (far < 1) a[y * V.pw + x] *= 1 - (1 - smooth(0.04, 0.24, Math.abs(dx + s * dy) * 0.7071)) * (1 - far);
      }
    }
  }
  // how much light: out to `reach` past the cells' own edge, fading softly. Over what is drawn there (`surf`), so it stops at the
  // road, the water or a wall; a small round patch at each lit cell's own centre is lit whatever the painting does there.
  function lightOf(on, V, gr, surf, reach, soft) {
    var d = distTo(on, V, soft); if (!d) return null;
    var LC = root.LC, n = V.pw * V.ph, a = new Float32Array(n), i, r, c;
    var keep = new Float32Array(n);
    for (r = 0; r < LC.ROWS; r++) for (c = 0; c < LC.COLS; c++) {
      if (!on(c, r)) continue;
      var cx = (c + 0.5 - V.x) * P, cy = (r + 0.5 - V.y) * P, R = 0.36 * P;
      for (var y = Math.max(0, Math.floor(cy - R)); y < Math.min(V.ph, Math.ceil(cy + R)); y++) for (var x = Math.max(0, Math.floor(cx - R)); x < Math.min(V.pw, Math.ceil(cx + R)); x++) {
        var v = 1 - smooth(0.2, 0.36, Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / P);
        if (v > keep[y * V.pw + x]) keep[y * V.pw + x] = v;
      }
    }
    for (i = 0; i < n; i++) {
      var q = d[i] + gr.wob[i] - reach; if (q >= 0.17 + (soft ? 0.03 : 0)) continue;
      var s = surf(i); if (keep[i] > s) s = keep[i];
      a[i] = smooth(soft ? 0.2 : 0.17, (soft ? -0.4 : -0.25) - gr.rim[i] * 0.55, q) * s;
    }
    part(a, on, V);
    a.depth = d;
    return a;
  }

  // glints on the water: short curved strokes of lamplight, scattered unevenly, kept only where the pool is (`a`)
  var work = null;
  function ripples(cv, V, a, depth, set, strength) {
    var w = V.pw, h = V.ph;
    if (!work || work.width !== w || work.height !== h) work = mk(w, h);
    var k = work.getContext('2d'), im = k.createImageData(w, h), px = im.data, i;
    for (i = 0; i < w * h; i++) {
      if (a[i] <= 0.004) continue;
      var mid = depth[i] < -0.45 ? 1 : depth[i] > 0 ? 0 : -depth[i] / 0.45;
      px[i * 4 + 3] = a[i] * (0.45 + 0.55 * mid) * strength * 255;
    }
    k.putImageData(im, 0, 0);
    var g = cv.getContext('2d'), STEP = 0.36, x, y, n = 0;
    g.save(); g.scale(P, P); g.translate(-V.x, -V.y); g.lineCap = 'round'; g.strokeStyle = '#FFDE9A';
    for (y = 0; y < root.LC.ROWS / STEP; y++) for (x = 0; x < root.LC.COLS / STEP; x++, n++) {
      var q = n * 3 + set * 7919, cx = (x + hs(q)) * STEP, cy = (y + hs(q + 1)) * STEP;
      if (hs(q + 2) < 0.42) continue;
      var half = 0.05 + 0.11 * hs(q + 3);
      g.lineWidth = 0.034 + 0.03 * hs(q + 4);
      g.beginPath(); g.moveTo(cx - half, cy); g.quadraticCurveTo(cx, cy - 0.05, cx + half, cy); g.stroke();
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(work, 0, 0);
    g.restore();
  }

  // ---------- painting ----------
  // the houses, lamps and towers are cut out of the light, so they stand in it
  function cutOut(g, V, G, env) {
    g.save(); g.globalCompositeOperation = 'destination-out'; g.scale(P, P); g.translate(-V.x, -V.y);
    env.houses.forEach(function (h) { g.drawImage(env.house(h, !!(G.lit || G.meta)[h.b]), h.x, h.y, h.s, h.s); });
    var LC = root.LC;
    LC.LAMPS.forEach(function (l, i) { var s = env.spr[G.lampLit[i] ? 'decor-lamp' : 'decor-lamp-dim']; if (s) g.drawImage(s, l[0] + 0.25, l[1], 0.5, 1); });
    var lh = LC.MAPS[LC.curMap()].lighthouse, t = env.spr['tower-lighthouse']; if (t) g.drawImage(t, lh[0], lh[1], 2, 2);
    G.towers.forEach(function (q) { var s = env.spr['tower-' + q.type]; if (s) { g.drawImage(s, q.c, q.r, 1, 1); g.drawImage(s, q.c, q.r, 1, 1); } });
    g.restore();
  }
  var ROCK = 'M8 50 L14 24 L30 12 L50 18 L58 44 L42 56 L18 56 Z'; // the outline in assets/tile-rock.svg (64 units a tile)
  var silC = null;
  // docks and rocks: the lamplight falls on the thing itself. No outline: warm on its face, a soft spill round its foot.
  function objects(base, glow, V, m, mask, st) {
    var LC = root.LC, COLS = LC.COLS, cells = [], r, c;
    for (r = 0; r < LC.ROWS; r++) for (c = 0; c < COLS; c++) if (m[r * COLS + c] === 2) cells.push([c, r]);
    if (!cells.length) return null;
    var w = V.pw, h = V.ph;
    if (!silC || silC.width !== w || silC.height !== h) silC = mk(w, h);
    var s = silC.getContext('2d', { willReadFrequently: true });
    s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, w, h); s.scale(P, P); s.translate(-V.x, -V.y);
    s.save(); s.beginPath(); cells.forEach(function (q) { s.rect(q[0] - 0.06, q[1] - 0.14, 1.12, 1.24); }); s.clip();
    var art = mask.view, rk = new Path2D(ROCK);
    if (art.deck) s.drawImage(art.deck.cv, art.deck.x / art.T - art.padl, art.deck.y / art.T - art.padt, art.deck.w / art.T, art.deck.h / art.T);
    cells.forEach(function (q) { if (LC.terrain(q[0], q[1]) !== 'R') return; s.save(); s.translate(q[0], q[1]); s.scale(1 / 64, 1 / 64); s.fillStyle = '#000'; s.fill(rk); s.restore(); });
    s.restore();
    var im = s.getImageData(0, 0, w, h), px = im.data, i; // planks and stone only: the soft shadow under them is dropped
    for (i = 0; i < px.length; i += 4) { px[i] = 255; px[i + 1] = 180; px[i + 2] = 76; px[i + 3] = px[i + 3] > 215 ? 255 : 0; }
    s.setTransform(1, 0, 0, 1, 0, 0); s.putImageData(im, 0, 0);
    var g = base.getContext('2d'), gg = glow.getContext('2d');
    g.save(); g.globalCompositeOperation = 'destination-out'; g.drawImage(silC, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.25 * st.fill; g.drawImage(silC, 0, 0); g.restore();
    gg.save(); gg.globalCompositeOperation = 'destination-out'; gg.drawImage(silC, 0, 0); gg.globalCompositeOperation = 'source-over'; // in place of the ground's light, not on top of it
    gg.globalAlpha = 0.035 * st.fill; gg.drawImage(silC, 0, 0);
    // the spill: the silhouette's blurred shadow, thrown back into place from off the picture
    gg.globalAlpha = 0.45 * st.fill; gg.shadowColor = 'rgba(255,180,80,1)'; gg.shadowBlur = P * 0.34; gg.shadowOffsetX = w * 2;
    gg.globalCompositeOperation = 'destination-over'; gg.drawImage(silC, -w * 2, 0);
    gg.restore();
    return px;
  }

  var STYLE = { full: { fill: 1, dim: DIM }, quiet: { fill: 0.6, dim: DIM * 0.6 } }; // quiet is what lies there all the time in C
  function slotCanvas(S, name, V) {
    var cv = S[name];
    if (!cv || cv.width !== V.pw || cv.height !== V.ph) { cv = S[name] = mk(V.pw, V.ph); cv.lcSolo = true; } // its own texture in WebGL, filled again in place
    var g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, V.pw, V.ph);
    return cv;
  }
  function touch(cv) { if (cv && root.LCGL && root.LCGL.touch) root.LCGL.touch(cv); }
  function paint(G, m, env, quiet, S, roadToo) {
    var LC = root.LC, COLS = LC.COLS, ROWS = LC.ROWS, V = view(env), st = STYLE[quiet ? 'quiet' : 'full'];
    var w = V.pw, h = V.ph, n = w * h, gr = grainFor(V), mask = maskFor(G, V, env);
    var land = mask.land, road = mask.road, grass = mask.grass, snow = mask.snow;
    function at(c, r) { return m[r * COLS + c]; }
    function onLand(c, r) { var k = at(c, r); if (k === 1) return true; if (k !== 2) return false; // a rock or dock joins the ground only where ground touches it
      return (c > 0 && at(c - 1, r) === 1) || (c < COLS - 1 && at(c + 1, r) === 1) || (r > 0 && at(c, r - 1) === 1) || (r < ROWS - 1 && at(c, r + 1) === 1); }
    var aL = lightOf(onLand, V, gr, function (i) { return land[i] * (1 - road[i]); }, 0.14);
    var aW = m.indexOf(3) >= 0 ? lightOf(function (c, r) { return at(c, r) === 3; }, V, gr, function (i) { return 1 - land[i]; }, 0.04, true) : null;
    var aR = roadToo && m.indexOf(4) >= 0 ? lightOf(function (c, r) { return at(c, r) === 4; }, V, gr, function (i) { return road[i]; }, 0.1) : null;
    var base = slotCanvas(S, 'base', V), glow = slotCanvas(S, 'glow', V), shA = aW && slotCanvas(S, 'shA', V), shB = aW && slotCanvas(S, 'shB', V);
    var bg = base.getContext('2d'), gg = glow.getContext('2d'), bm = bg.createImageData(w, h), gm = gg.createImageData(w, h), b = bm.data, g = gm.data;
    var cover = new Float32Array(n);
    var i, k = 0;
    for (i = 0; i < n; i++, k += 4) {
      var l = aL ? aL[i] : 0, s = aW ? aW[i] : 0, rd = aR ? aR[i] : 0, pool = gr.pool[i];
      var lit = l > s ? l : s; if (rd > lit) lit = rd; cover[i] = lit;
      var dim = st.dim * (1 - (lit > 0.7 ? 1 : lit / 0.7));
      var R = 6, Gn = 12, B = 34, A = dim, wr, wg, wb, wa;
      if (l > 0.004) {
        var green = grass[i], pale = snow ? snow[i] : 0, deep = aL.depth[i] < -0.3 ? 1 : aL.depth[i] > 0 ? 0 : -aL.depth[i] / 0.3;
        var f = l * (0.7 + 0.6 * pool) * (0.9 + 0.16 * deep) * st.fill;
        // sand: warm gold. Grass: a fresh yellow-green, the colour of a lawn under a lantern. Snow: a soft peach.
        wr = 255 - 28 * green; wg = 198 + 6 * green; wb = 104 - 16 * green; wa = f * (0.3 - 0.08 * green + 0.13 * pale);
        if (pale > 0) { wg -= 28 * pale; wb -= 6 * pale; }
        A = wa + dim * (1 - wa); R = (wr * wa + 6 * dim * (1 - wa)) / A; Gn = (wg * wa + 12 * dim * (1 - wa)) / A; B = (wb * wa + 34 * dim * (1 - wa)) / A;
        g[k] = 255 - 70 * green; g[k + 1] = 178 - 32 * green; g[k + 2] = 80 - 34 * green; g[k + 3] = f * (0.1 + 0.07 * green) * (1 - pale) * 255;
      }
      if (s > 0.004) { // lantern light on the water: a soft sea-glow pool, with glints laid over it below
        var mid = aW.depth[i] < -0.45 ? 1 : aW.depth[i] > 0 ? 0 : -aW.depth[i] / 0.45; // brightest in the middle of each pool
        var fw = s * (0.75 + 0.5 * pool) * (0.66 + 0.5 * mid) * st.fill;
        g[k] = 150; g[k + 1] = 226; g[k + 2] = 198; g[k + 3] = Math.max(g[k + 3], fw * 0.17 * 255);
      }
      if (rd > 0.004) { // a snare's ground: a soft sea-green glow lying on the road
        wa = rd * (0.75 + 0.5 * pool) * 0.3;
        var oa = wa + A * (1 - wa); R = (176 * wa + R * A * (1 - wa)) / oa; Gn = (240 * wa + Gn * A * (1 - wa)) / oa; B = (170 * wa + B * A * (1 - wa)) / oa; A = oa;
        g[k] = 120; g[k + 1] = 220; g[k + 2] = 140; g[k + 3] = Math.max(g[k + 3], rd * 0.13 * 255);
      }
      b[k] = R; b[k + 1] = Gn; b[k + 2] = B; b[k + 3] = A * 255;
    }
    bg.putImageData(bm, 0, 0); gg.putImageData(gm, 0, 0);
    var things = objects(base, glow, V, m, mask, st);
    if (things) for (i = 0; i < n; i++) if (things[i * 4 + 3]) cover[i] = 1;
    cutOut(bg, V, G, env); cutOut(gg, V, G, env);
    if (aW) {
      ripples(shA, V, aW, aW.depth, 0, 0.72 * st.fill); ripples(shB, V, aW, aW.depth, 1, 0.72 * st.fill);
      cutOut(shA.getContext('2d'), V, G, env); cutOut(shB.getContext('2d'), V, G, env);
    }
    touch(base); touch(glow); touch(shA); touch(shB);
    return { base: base, glow: glow, shA: shA || null, shB: shB || null, V: V, cover: cover };
  }

  // ---------- the pictures, kept until what they show changes ----------
  var slots = {}, lv = { full: 0, rest: 0 }, at = 0, forG = null;
  function keyOf(G, ui, env, m, quiet) {
    return root.LC.curMap() + '|' + G.tide + '|' + root.LCTerrain.marksArt(G).key + '|' + env.L.T + '|' + env.L.sw + 'x' + env.L.sh + '|' + env.L.ox + ',' + env.L.oy + ',' + env.L.cy + '|' + (quiet ? 1 : 0) + (ui.placing ? 1 : 0) + '|' + m.join('') + '|' +
      G.towers.map(function (t) { return t.type + t.c + ',' + t.r; }).join(';') + '|' + G.lampLit.join() + '|' + JSON.stringify(G.lit || G.meta);
  }
  function get(G, ui, env, quiet) {
    var t0 = performance.now(), m = legal(G, ui), name = quiet ? 'q' : 'f', key = keyOf(G, ui, env, m, quiet), S = slots[name] || (slots[name] = { key: '' });
    if (S.key !== key) {
      // the road is only a Snare's ground, so it is only lit while a Snare is what is being placed
      S.pic = paint(G, m, env, quiet, S, ui.placing === 'kelp'); S.key = key; S.m = m;
      M.buildMs = performance.now() - t0; M.builds++;
    }
    return S.pic;
  }
  function blit(ctx, pic, a, env, now) {
    var V = pic.V, T = env.L.T, x = V.x * T, y = V.y * T, w = V.w * T, h = V.h * T;
    ctx.globalAlpha = a; ctx.drawImage(pic.base, x, y, w, h);
    ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(pic.glow, x, y, w, h);
    if (pic.shA) { // the two sets of ripples take turns, drifting a little
      var p = env.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(now * 1.7), dx = env.reduced ? 0 : Math.sin(now * 0.8) * T * 0.07;
      ctx.globalAlpha = a * (0.25 + 0.75 * p); ctx.drawImage(pic.shA, x + dx, y, w, h);
      ctx.globalAlpha = a * (1 - 0.75 * p); ctx.drawImage(pic.shB, x - dx, y, w, h);
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }

  // ---------- when it shows by itself (Nights 1-3): once as a prep starts, and again if the player has the shells and waits ----------
  var lastTouch = 0, pulse = { id: '', at: 0 };
  if (root.addEventListener) ['pointerdown', 'keydown'].forEach(function (k) { root.addEventListener(k, function () { lastTouch = performance.now() / 1000; }, true); });
  var PULSE = 2.6, IDLE = 8;
  function canPay(G) { return G.towerSet.some(function (q) { return G.shells >= root.LC.towerCost(G, q); }); }
  function nudge(G, ui, env, t) {
    if (G.un || !(G.night >= 1 && G.night <= 3) || G.phase !== 'prep' || ui.overlayOpen || ui.paused || ui.selected || ui.ring || ui.placing || env.sweeping || !canPay(G)) return 0;
    var id = G.night + '|' + G.wave;
    if (pulse.id !== id || pulse.G !== G) pulse = { id: id, G: G, at: t + 0.4 };
    var u = t - pulse.at;
    if (u >= 0 && u < PULSE) return env.reduced ? 0.9 : 0.9 * smooth(0, 0.7, u) * (1 - smooth(PULSE - 0.8, PULSE, u));
    return t - Math.max(lastTouch, pulse.at + PULSE) > IDLE ? 0.9 : 0;
  }
  // paint ahead of the first tap, while the browser has nothing else to do
  var soon = { at: 0, asked: false };
  function ahead(G, ui, env, t) {
    if (soon.asked || t - soon.at < 0.3 || !(G.phase === 'prep' || G.phase === 'wave') || ui.overlayOpen || env.sweeping) return;
    soon.at = t; soon.asked = true;
    // in a wave only a truly spare moment will do, so a battle frame is never dropped for it (a wrong tap then paints on the spot)
    var calm = G.phase === 'prep', run = function (d) {
      soon.asked = false;
      if (forG === G && root.App && root.App.G === G && (calm || (d && d.timeRemaining() > 30))) get(G, { placing: null }, env, false);
    };
    if (root.requestIdleCallback) root.requestIdleCallback(run, calm ? { timeout: 600 } : undefined); else if (calm) setTimeout(run, 60); else soon.asked = false;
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
    mode: function () { var m = root.__marks; return m === 'off' ? null : m === 'B' || m === 'C' ? m : 'A'; },
    draw: function (ctx, G, ui, now, env) {
      var mode = M.mode(), dt = Math.max(0, Math.min(0.05, now - at)), t = performance.now() / 1000; at = now;
      if (forG !== G) { forG = G; lv.full = lv.rest = 0; }
      if (mode === 'B') stakes(ctx, G, ui, env);
      var playing = G.phase === 'prep' || G.phase === 'wave';
      var active = !!(ui.placing || ui.ring || ui.padFlash > now || (ui.spots && !ui.overlayOpen && canPay(G))) && playing;
      var rest = mode === 'C' && G.phase === 'prep' && G.night >= 1 && G.night <= 4 && !ui.selected && !ui.overlayOpen;
      var want = active ? 1 : mode === 'C' ? 0 : nudge(G, ui, env, t);
      // in quickly, out a little slower; with reduced motion it is simply there or not
      lv.full = env.reduced ? want : want > lv.full ? Math.min(want, lv.full + dt / 0.24) : Math.max(want, lv.full - dt / 0.34);
      lv.rest = env.reduced ? +rest : Math.max(0, Math.min(1, lv.rest + (rest ? dt : -dt) / 0.3));
      var breathe = env.reduced ? 1 : 0.95 + 0.05 * Math.sin(now * 1.5), f = lv.full * lv.full * (3 - 2 * lv.full), shown = slots.f;
      if (want > 0 && playing) get(G, ui, env, false); else if (lv.full === 0) ahead(G, ui, env, t);
      if (rest) get(G, ui, env, true);
      if (lv.rest > 0 && slots.q && slots.q.pic) blit(ctx, slots.q.pic, lv.rest * (1 - f) * breathe, env, now);
      shown = slots.f;
      if (lv.full > 0 && shown && shown.pic) blit(ctx, shown.pic, f * breathe, env, now);
    },
    level: function () { return lv.full; },
    forget: function () { pulse = { id: '', at: 0 }; }, // the checks ask for the breath again
    chosen: chosen, spots: goodSpots, legal: legal,
    check: function () { // every cell centre lit exactly when it is legal (read from what was painted)
      var S = slots.f || slots.q; if (!S || !S.pic) return 'nothing painted';
      var LC = root.LC, m = S.m, p = S.pic, V = p.V, bad = [], n = 0;
      for (var r = 0; r < LC.ROWS; r++) for (var c = 0; c < LC.COLS; c++) {
        var k = m[r * LC.COLS + c], v = p.cover[Math.floor((r + 0.5 - V.y) * P) * V.pw + Math.floor((c + 0.5 - V.x) * P)] || 0;
        n += k ? 1 : 0;
        if ((k === 1 || k === 2 || k === 3) ? v < 0.6 : k === 4 ? false : v > 0.05) bad.push(c + ',' + r + ':' + k + ':' + v.toFixed(2));
      }
      return { legal: n, bad: bad };
    }
  };
  root.LCMarks = M;
})(window);
