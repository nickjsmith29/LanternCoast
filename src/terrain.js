/* Lantern Coast - painted coastline terrain. Renders the static board (water, shorelines, grass, roads, decor) once per
   map/size/tide into offscreen canvases; each frame only blits them and adds a small animated pass (waves, breathing foam). */
(function (root) {
  'use strict';
  var T_ = {};
  var cache = null;

  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash3(a, b, c) {
    var h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 2147483647;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  var made = null; // while a layer is painted in pieces: the canvases it made, so each piece can be flushed on its own
  function mkc(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); if (made) made.push(c); return c; }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mix(a, b, t) { return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)]; }

  var PAL = {
    harbor: { deep: [24, 74, 128], shallow: [50, 138, 186], land: [228, 198, 142], landHi: [250, 230, 178], landLo: [204, 172, 114], wet: [170, 136, 86],
      grass: [66, 138, 90], grassHi: [109, 186, 126], grassLo: [42, 100, 68], wetG: [22, 60, 44], sunk: [196, 176, 120],
      earth: [130, 98, 56], mortar: [50, 54, 84], stones: [[122, 128, 160], [138, 140, 170], [106, 110, 146], [152, 146, 164], [130, 118, 134]],
      trail: [184, 142, 92], trailLo: [138, 98, 54], trailHi: [252, 228, 180], pebbles: [[190, 176, 158], [150, 136, 120]] },
    kelp: { deep: [19, 74, 85], shallow: [45, 140, 126], land: [228, 198, 142], landHi: [250, 230, 178], landLo: [204, 172, 114], wet: [170, 136, 86],
      grass: [42, 110, 78], grassHi: [90, 168, 112], grassLo: [31, 90, 66], wetG: [16, 52, 40], sunk: [196, 176, 120],
      earth: [104, 92, 56], mortar: [34, 56, 70], stones: [[100, 132, 146], [116, 146, 154], [84, 114, 132], [128, 146, 142]],
      trail: [184, 142, 92], trailLo: [138, 98, 54], trailHi: [252, 228, 180], pebbles: [[190, 176, 158], [150, 136, 120]] },
    ice: { deep: [24, 74, 128], shallow: [50, 138, 186], land: [140, 190, 222], landHi: [200, 230, 248], landLo: [104, 158, 202], wet: [62, 112, 168],
      grass: [66, 138, 90], grassHi: [109, 186, 126], grassLo: [42, 100, 68], wetG: [22, 60, 44], sunk: [170, 214, 236],
      earth: [118, 100, 70], mortar: [50, 54, 84], stones: [[122, 128, 160], [138, 140, 170], [106, 110, 146], [152, 146, 164], [130, 118, 134]],
      trail: [104, 138, 184], trailLo: [44, 70, 118], trailHi: [236, 248, 255], pebbles: [[210, 230, 244], [150, 180, 210]] }
  };

  // ---------- organic outlines of a set of cells ----------
  // slow two-wave drift on top of the per-edge jitter, so long straight borders bend like a painted shoreline
  function wobble(loops, T, salt, X, Y) {
    var a = (salt % 7) * 0.9, b = (salt % 11) * 0.7;
    return loops.map(function (pts) {
      return pts.map(function (q) {
        var x = q[0] / T - X, y = q[1] / T - Y;
        return [q[0] + T * (0.2 * Math.sin(y * 2.6 + a) + 0.08 * Math.sin(y * 5.3 + b)), q[1] + T * (0.2 * Math.sin(x * 2.3 + b) + 0.08 * Math.sin(x * 5.1 + a))];
      });
    });
  }
  function outlines(env, isIn, jit, rounds, salt) {
    var COLS = env.COLS, ROWS = env.ROWS, T = env.L.T, X = env.X, Y = env.Y, edges = [], starts = {}, c, r, i, isIn0 = isIn;
    isIn = function (c, r) { return c < -1 || r < -1 || c > COLS || r > ROWS ? false : isIn0(c, r); };
    function add(x0, y0, x1, y1) { var e = { x0: x0, y0: y0, x1: x1, y1: y1, used: false }, k = (x0 + 3) * 64 + (y0 + 3); edges.push(e); (starts[k] = starts[k] || []).push(e); }
    for (r = -1; r <= ROWS; r++) for (c = -1; c <= COLS; c++) {
      if (!isIn(c, r)) continue;
      if (!isIn(c, r - 1)) add(c, r, c + 1, r);
      if (!isIn(c + 1, r)) add(c + 1, r, c + 1, r + 1);
      if (!isIn(c, r + 1)) add(c + 1, r + 1, c, r + 1);
      if (!isIn(c - 1, r)) add(c, r + 1, c, r);
    }
    var loops = [];
    for (i = 0; i < edges.length; i++) {
      if (edges[i].used) continue;
      var e = edges[i], pts = [], guard = 0;
      while (e && !e.used && guard++ < 2000) {
        e.used = true;
        var dx = e.x1 - e.x0, dy = e.y1 - e.y0;
        for (var s = 0; s < 3; s++) {
          var px = e.x0 + dx * s / 3, py = e.y0 + dy * s / 3, jx, jy;
          if (s === 0) {
            jx = (hash3(salt, (px - X) * 3 + 50, (py - Y) * 3 + 50) - 0.5) * jit * 0.7; jy = (hash3(salt + 1, (px - X) * 3 + 50, (py - Y) * 3 + 50) - 0.5) * jit * 0.7;
          } else {
            var n = (hash3(salt + 2, Math.round((px - X) * 3) + 50, Math.round((py - Y) * 3) + 50) - 0.5) * 2 * jit;
            jx = dy * n; jy = -dx * n;
          }
          pts.push([(px + jx) * T, (py + jy) * T]);
        }
        var nx = starts[(e.x1 + 3) * 64 + (e.y1 + 3)], ne = null;
        if (nx) for (var q = 0; q < nx.length; q++) if (!nx[q].used) { ne = nx[q]; break; }
        e = ne;
      }
      for (var k = 0; k < rounds; k++) {
        var np = [];
        for (var j = 0; j < pts.length; j++) {
          var a = pts[j], b = pts[(j + 1) % pts.length];
          np.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
        }
        pts = np;
      }
      if (pts.length > 2) loops.push(pts);
    }
    return loops;
  }
  function toPath(loops) {
    var p = new Path2D();
    loops.forEach(function (pts) {
      p.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
      p.closePath();
    });
    return p;
  }

  // a soft-edged stroke: the line itself is drawn far off the canvas and only its blurred shadow lands, so there are no steps
  function softStroke(g, path, width, blur, color, BW, dpr) {
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = width; g.strokeStyle = '#000';
    g.shadowColor = color; g.shadowBlur = blur * dpr; g.shadowOffsetX = 3 * BW * dpr; g.translate(-3 * BW, 0); g.stroke(path); g.restore();
  }

  // rock sprite with its grass backdrop and baked shadow keyed out (the terrain paints its own ground under it)
  function keyRock(src) {
    var c = mkc(src.width, src.height), x = c.getContext('2d');
    x.drawImage(src, 0, 0);
    try {
      var im = x.getImageData(0, 0, c.width, c.height), d = im.data;
      for (var i = 0; i < d.length; i += 4) {
        var gr = d[i + 1] - d[i];
        if (gr > 34) d[i + 3] = 0;
        else if (gr > 10) { d[i + 3] = Math.round(d[i + 3] * (1 - (gr - 10) / 24)); }
      }
      x.putImageData(im, 0, 0);
    } catch (e) { /* tainted canvas: keep the raw sprite */ }
    return c;
  }

  function build(env) {
    var L = env.L, T = L.T, dpr = L.dpr, LC = env.LC, COLS = env.COLS, ROWS = env.ROWS, spr = env.spr;
    var mapId = LC.curMap(), mdef = root.LC && root.LC.MAPS[mapId], look = mdef && mdef.look || mapId, kelp = look === 'kelp', ice = look === 'ice'; // made coasts name their look
    var pal = env.pal || PAL[look] || PAL.harbor, seed = hashStr(mapId);
    var low = LC.ROUTE.low.cells, high = LC.ROUTE.high.cells;
    var BW = env.BW, BH = env.BH;
    var X = env.X, Y = env.Y, Y0 = Y * T, H0 = env.H0 * T, W0 = env.W0, area = (COLS * ROWS) / (W0 * env.H0); // the board sits at cell (X, Y) of the painted area
    function offBoard(c, r) { return env.wild || c < X || r < Y || c >= X + W0 || r >= Y + env.H0; }
    var rockSpr = keyRock(spr['tile-rock'] || mkc(8, 8));
    var out = { key: env.key, waves: [], glints: [], rockSpr: rockSpr, bw: BW, bh: BH };

    var RS = { low: routeSamples(LC.ROUTE.low.pts, T), high: routeSamples(LC.ROUTE.high.pts, T) };

    function classify(tide) {
      var kind = [], dock = [], rock = [], c, r, i;
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        i = r * COLS + c; var ch = LC.MAP[r].charAt(c), k;
        if (ch === 'D') k = 'D'; else if (ch === 'W') k = 'W';
        else if (ch === 'K') { k = 'W'; dock[i] = true; }
        else if (ch === 'S') k = tide === 'high' ? 'W' : 'S';
        else if (ch === 'I') k = tide === 'high' ? 'W' : 'I';
        else if (ch === 'R') { k = null; rock[i] = true; }
        else k = 'G';
        kind[i] = k;
      }
      function at(c, r) { c = c < 0 ? 0 : c >= COLS ? COLS - 1 : c; r = r < 0 ? 0 : r >= ROWS ? ROWS - 1 : r; return kind[r * COLS + c]; }
      function land(k) { return k === 'S' || k === 'I' || k === 'G'; }
      for (i = 0; i < kind.length; i++) if (rock[i]) {
        c = i % COLS; r = (i / COLS) | 0;
        var ns = [at(c, r - 1), at(c, r + 1), at(c - 1, r), at(c + 1, r)], n = 0, first = null;
        ns.forEach(function (k) { if (land(k)) { n++; if (!first) first = k; } });
        kind[i] = n >= 2 ? first : 'W';
      }
      return { kind: kind, dock: dock, rock: rock, at: at, land: function (c, r) { return land(at(c, r)); } };
    }
    var Kl = classify('low'), Kh = classify('high');

    // per-cell stable decoration kind: what ground lies there at low tide (grass cells stay grass)
    function baseKind(c, r) { return Kl.at(c, r); }

    // water wave seeds (same for both tides so the crossfade stays steady); each layer keeps the ones on its water
    (function () {
      var rg = mulberry(seed ^ 0x9e37), c, r;
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        var wh = Kh.kind[r * COLS + c] === 'W' || Kh.kind[r * COLS + c] === 'D';
        if (!wh) continue;
        for (var k = 0; k < 3; k++) {
          if (rg() < 0.1) continue;
          out.waves.push({ c: c, r: r, x: (c + 0.15 + rg() * 0.7) * T, y: (r + 0.15 + rg() * 0.7) * T, len: T * (0.28 + rg() * 0.3), amp: T * (0.03 + rg() * 0.04), s: (rg() * 2) | 0 });
        }
        if (rg() < 0.3) out.glints.push({ c: c, r: r, x: (c + 0.1 + rg() * 0.8) * T, y: (r + 0.1 + rg() * 0.8) * T, ph: rg() * 6.28, sp: 0.8 + rg() * 1.2 });
      }
    })();

    // a layer is painted in stages, so a still painting can be spread over several idle moments
    function buildLayer(tide) {
      var stages = [], result = null;
      var HW, gEdge, sEdge, gPoly, sPoly, allPoly, cline, sline, tone, deck = null;
      var K = tide === 'high' ? Kh : Kl, kind = K.kind;
      var base = mkc(BW * dpr, BH * dpr), g = base.getContext('2d');
      g.scale(dpr, dpr);
      var rg = mulberry(seed ^ 0x51ed), c, r, i;
      var overgrown = kelp && tide === 'low'; // its stub from off screen to the water would read as a second way in
      var live = tide === 'high' ? high : low, idle = tide === 'high' ? 'low' : 'high'; // only the way the fog takes at this tide is built as a lane
      function kd(c, r) { return K.at(c, r); }
      function isLand(c, r) { return K.land(c, r); }
      function isGrass(c, r) {
        var k = kd(c, r); if (k === 'G') return true;
        if (k === 'S' || k === 'I') return false;
        return kd(c, r - 1) === 'G' || kd(c, r + 1) === 'G' || kd(c - 1, r) === 'G' || kd(c + 1, r) === 'G';
      }
      function laneCell(c, r) {
        var k = r * COLS + c, kk = kd(c, r);
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS) { c = c < 0 ? 0 : c >= COLS ? COLS - 1 : c; r = r < 0 ? 0 : r >= ROWS ? ROWS - 1 : r; k = r * COLS + c; kk = kd(c, r); }
        if (kk === 'G') return !!live[k];
        if (kk === 'S' || kk === 'I') return !!low[k];
        return false;
      }
      var landLoops = wobble(outlines(env, isLand, 0.22, 3, seed + 11), T, seed, X, Y), landPath = toPath(landLoops);
      var grassLoops = wobble(outlines(env, isGrass, 0.3, 3, seed + 23), T, seed, X, Y), grassPath = toPath(grassLoops);
      var roadLoops = outlines(env, laneCell, 0.022, 2, seed + 37), roadPath = toPath(roadLoops);
      var waterPath = new Path2D(); waterPath.rect(-60, -60, BW + 120, BH + 120); waterPath.addPath(landPath);

      stages.push(function () {
      // ----- water: depth field upscaled smoothly -----
      var dm = mkc(COLS, ROWS), dg = dm.getContext('2d'), id = dg.createImageData(COLS, ROWS);
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        var k = kind[r * COLS + c], col = k === 'D' ? pal.deep : pal.shallow;
        if (k === 'D' && kd(c, r + 1) === 'D') col = pal.deep;
        var o = (r * COLS + c) * 4; id.data[o] = col[0]; id.data[o + 1] = col[1]; id.data[o + 2] = col[2]; id.data[o + 3] = 255;
      }
      dg.putImageData(id, 0, 0);
      g.imageSmoothingEnabled = true; try { g.imageSmoothingQuality = 'high'; } catch (e) { }
      // pad by half a cell so bilinear centres line up with cell centres
      g.drawImage(dm, 0, 0, BW, BH);
      var vg = g.createLinearGradient(0, Y0, 0, Y0 + H0);
      vg.addColorStop(0, rgba(pal.deep, 0.35)); vg.addColorStop(0.18, rgba(pal.deep, 0)); g.fillStyle = vg; g.fillRect(0, 0, BW, BH);
      // soft tonal blobs
      for (r = -1; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        if (isLand(c, r) && isLand(c, r + 1) && isLand(c, r - 1)) continue;
        for (i = 0; i < 2; i++) {
          var bx = (c + rg()) * T, by = (r + rg()) * T, br = T * (0.7 + rg() * 0.7), lt = rg() < 0.5;
          var bgr = g.createRadialGradient(bx, by, 0, bx, by, br);
          var bc = lt ? [150, 215, 240] : [8, 30, 70], ba = lt ? 0.06 + rg() * 0.05 : 0.10 + rg() * 0.08;
          bgr.addColorStop(0, rgba(bc, ba)); bgr.addColorStop(1, rgba(bc, 0));
          g.fillStyle = bgr; g.fillRect(bx - br, by - br, br * 2, br * 2);
        }
      }
      // sunken sand under flooded cells
      if (tide === 'high') {
        for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
          var ch = LC.MAP[r].charAt(c); if (ch !== 'S' && ch !== 'I') continue;
          var cx = (c + 0.5) * T, cy = (r + 0.5) * T, sgr = g.createRadialGradient(cx, cy, 0, cx, cy, T * 0.85);
          sgr.addColorStop(0, rgba(pal.sunk, ice ? 0.2 : 0.3)); sgr.addColorStop(1, rgba(pal.sunk, 0));
          g.fillStyle = sgr; g.fillRect(cx - T, cy - T, T * 2, T * 2);
        }
      }
      // kelp beds
      if (kelp) {
        for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
          var kk2 = kind[r * COLS + c];
          if (kk2 !== 'W' || LC.MAP[r].charAt(c) !== 'W') continue;
          var bedF = !(low[r * COLS + c] || high[r * COLS + c]) && (offBoard(c, r) ? hash3(seed + 41, c - X, r - Y) < 0.22 : ((c - X) * 7 + (r - Y) * 13) % 3 === 0);
          var cnt = bedF ? 4 : (hash3(seed, c - X, r - Y) < 0.3 ? 1 : 0);
          for (i = 0; i < cnt; i++) {
            var kx = (c + 0.15 + rg() * 0.7) * T, ky = (r + 0.2 + rg() * 0.7) * T, kh = T * (0.3 + rg() * 0.35);
            var kgr = g.createRadialGradient(kx, ky, 0, kx, ky, T * 0.5);
            kgr.addColorStop(0, 'rgba(14,70,50,0.34)'); kgr.addColorStop(1, 'rgba(14,70,50,0)');
            g.fillStyle = kgr; g.fillRect(kx - T * 0.5, ky - T * 0.5, T, T);
            g.lineCap = 'round';
            for (var s = 0; s < 3; s++) {
              var sx = kx + (s - 1) * T * 0.07, sw = (rg() - 0.5) * T * 0.14;
              g.strokeStyle = s === 1 ? 'rgba(130,220,140,0.34)' : 'rgba(30,110,60,0.5)'; g.lineWidth = Math.max(1.2, T * 0.04);
              g.beginPath(); g.moveTo(sx, ky + kh * 0.4); g.quadraticCurveTo(sx + sw, ky, sx - sw * 0.5, ky - kh * 0.5); g.stroke();
            }
          }
        }
      }
      return base;
      });
      stages.push(function () {
      // shallow shelf glow + contact shadow on the water side
      g.save(); g.clip(waterPath, 'evenodd'); g.lineJoin = 'round';
      [[1.1, 0.07], [0.7, 0.09], [0.4, 0.1]].forEach(function (w) { g.strokeStyle = 'rgba(150,230,225,' + w[1] + ')'; g.lineWidth = T * w[0]; g.stroke(landPath); });
      g.restore();
      return base;
      });
      stages.push(function () {
      g.save(); g.clip(waterPath, 'evenodd');
      g.shadowColor = 'rgba(4,10,34,0.6)'; g.shadowBlur = T * 0.34 * dpr; g.shadowOffsetY = T * 0.05 * dpr;
      g.fillStyle = '#04102a'; g.fill(landPath);
      g.restore();

      return base;
      });
      stages.push(function () {
      // ----- land -----
      g.save(); g.clip(landPath);
      var lgr = g.createLinearGradient(0, Y0, 0, Y0 + H0 * 0.5);
      lgr.addColorStop(0, rgba(pal.landHi, 1)); lgr.addColorStop(1, rgba(pal.land, 1));
      g.fillStyle = rgba(pal.land, 1); g.fillRect(-10, -10, BW + 20, BH + 20);
      g.globalAlpha = 0.5; g.fillStyle = lgr; g.fillRect(-10, -10, BW + 20, Y0 + H0 * 0.5 + 10); g.globalAlpha = 1;
      tone = function (pred, cols, nb, from, to) {
        for (var rr = from || 0; rr < (to || ROWS); rr++) for (var cc = 0; cc < COLS; cc++) {
          if (!pred(cc, rr)) continue;
          for (var q = 0; q < nb; q++) {
            var bx = (cc + rg()) * T, by = (rr + rg()) * T, br = T * (0.6 + rg() * 0.8), col = cols[(rg() * cols.length) | 0], a = 0.07 + rg() * 0.08;
            var gg = g.createRadialGradient(bx, by, 0, bx, by, br);
            gg.addColorStop(0, rgba(col, a)); gg.addColorStop(1, rgba(col, 0));
            g.fillStyle = gg; g.fillRect(bx - br, by - br, br * 2, br * 2);
          }
        }
      };
      var sandy = function (c, r) { var k = kd(c, r); return k === 'S' || k === 'I'; };
      tone(sandy, [pal.landHi, pal.landLo, pal.landLo, pal.landHi], 3);
      // sand ripples / specks
      g.lineCap = 'round';
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        if (!sandy(c, r)) continue;
        var cr = mulberry(hash3(seed, c - X, r - Y) * 4294967296 | 0);
        if (!ice) {
          g.strokeStyle = rgba(pal.landLo, 0.22); g.lineWidth = Math.max(1, T * 0.025);
          for (i = 0; i < 2; i++) {
            var rx = (c + 0.1 + cr() * 0.5) * T, ry = (r + 0.2 + cr() * 0.6) * T, rl = T * (0.2 + cr() * 0.25);
            g.beginPath(); g.moveTo(rx, ry); g.quadraticCurveTo(rx + rl * 0.5, ry - T * 0.04, rx + rl, ry); g.stroke();
          }
        }
      }
      g.restore();
      return base;
      });
      stages.push(function () {
      g.save(); g.clip(landPath);
      // wet band hugging the shore (land side)
      g.lineJoin = 'round';
      softStroke(g, landPath, T * 0.4, T * 0.34, rgba(pal.wet, 0.3), BW, dpr);
      softStroke(g, landPath, T * 0.1, T * 0.12, rgba(pal.wet, 0.28), BW, dpr);
      g.restore();
      return base;
      });
      stages.push(function () {
      g.save(); g.clip(landPath);
      if (ice) {
        // glassy ice sheet: cool gradient, long soft reflections, frozen cracks, snow drifts along the shore
        var ig = g.createLinearGradient(0, Y0 + H0 * 0.1, BW, Y0 + H0 * 0.55);
        ig.addColorStop(0, 'rgba(226,246,255,0.42)'); ig.addColorStop(0.5, 'rgba(150,205,240,0.25)'); ig.addColorStop(1, 'rgba(120,180,230,0.4)');
        g.fillStyle = ig; g.fillRect(-10, -10, BW + 20, BH + 20);
        var ir = mulberry(seed ^ 0x1ce);
        for (i = 0; i < Math.round(7 * area); i++) {
          var sx0 = ir() * BW, sy0 = ir() * (BH - T) + T, sw0 = T * (0.25 + ir() * 0.35), sl = T * (2 + ir() * 2);
          g.save(); g.translate(sx0, sy0); g.rotate(-0.6); var rg2 = g.createLinearGradient(-sw0, 0, sw0, 0);
          rg2.addColorStop(0, 'rgba(255,255,255,0)'); rg2.addColorStop(0.5, 'rgba(255,255,255,' + (0.16 + ir() * 0.12) + ')'); rg2.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = rg2; g.fillRect(-sw0, -sl / 2, sw0 * 2, sl); g.restore();
        }
        g.lineCap = 'round'; g.lineJoin = 'round';
        for (i = 0; i < Math.round(9 * area); i++) {
          var cx0 = ir() * BW, cy0 = T * 1.6 + ir() * (BH - T * 3), ang = ir() * 6.28, cp = [[cx0, cy0]], br = [];
          for (var q2 = 0; q2 < 5; q2++) {
            ang += (ir() - 0.5) * 1.3; var prev = cp[cp.length - 1];
            cp.push([prev[0] + Math.cos(ang) * T * (0.25 + ir() * 0.3), prev[1] + Math.sin(ang) * T * (0.25 + ir() * 0.3)]);
            if (q2 === 1 || q2 === 3) br.push([cp[cp.length - 1], ang + (ir() < 0.5 ? 1 : -1) * (0.7 + ir() * 0.5)]);
          }
          var paint = function (col, w, dy) {
            g.strokeStyle = col; g.lineWidth = w; g.beginPath();
            cp.forEach(function (pt, ix) { if (ix) g.lineTo(pt[0], pt[1] + dy); else g.moveTo(pt[0], pt[1] + dy); });
            br.forEach(function (b) { g.moveTo(b[0][0], b[0][1] + dy); g.lineTo(b[0][0] + Math.cos(b[1]) * T * 0.3, b[0][1] + dy + Math.sin(b[1]) * T * 0.3); });
            g.stroke();
          };
          paint('rgba(58,110,170,0.5)', Math.max(1.4, T * 0.03), 0); paint('rgba(255,255,255,0.8)', Math.max(0.8, T * 0.014), -T * 0.014);
        }
        // snow drifts piled along the shore
        g.lineJoin = 'round';
        [[0.5, 0.2], [0.3, 0.3], [0.14, 0.5]].forEach(function (w) { g.strokeStyle = 'rgba(244,251,255,' + w[1] + ')'; g.lineWidth = T * w[0]; g.stroke(landPath); });
        landLoops.forEach(function (pts) {
          for (var j = 0; j < pts.length; j += 2) {
            var p0 = pts[j], pr = pts[(j + 1) % pts.length], pn = pts[(j + 3) % pts.length], rr0 = T * (0.09 + hash3(seed, j, pts.length) * 0.11);
            var px0 = (p0[0] + pr[0]) / 2, py0 = (p0[1] + pr[1]) / 2;
            if (px0 < 1 || py0 < 1 || px0 > BW - 1 || py0 > BH - 1) continue;
            var dxn = pn[0] - p0[0], dyn = pn[1] - p0[1], dln = Math.hypot(dxn, dyn) || 1, ox = dyn / dln, oy = -dxn / dln;
            for (var side = -1; side <= 1; side += 2) {
              var bx3 = px0 + ox * side * rr0 * 0.7, by3 = py0 + oy * side * rr0 * 0.7;
              if (!isLand(Math.floor(bx3 / T), Math.floor(by3 / T))) continue;
              var sg = g.createRadialGradient(bx3 - rr0 * 0.2, by3 - rr0 * 0.3, 0, bx3, by3, rr0 * 1.2);
              sg.addColorStop(0, 'rgba(255,255,255,0.95)'); sg.addColorStop(0.7, 'rgba(226,240,252,0.8)'); sg.addColorStop(1, 'rgba(190,218,240,0)');
              g.fillStyle = sg; g.beginPath(); g.ellipse(bx3, by3, rr0 * 1.3, rr0, 0, 0, 6.283); g.fill();
            }
          }
        });
      }
      g.restore();

      return base;
      });
      stages.push(function () {
      // ----- grass region -----
      g.save(); g.clip(landPath);
      // soft shadow cast on the sand by the grass lip
      g.save(); g.shadowColor = 'rgba(30,24,10,0.45)'; g.shadowBlur = T * 0.2 * dpr; g.shadowOffsetY = T * 0.04 * dpr; g.fillStyle = rgba(pal.grassLo, 1); g.fill(grassPath); g.restore();
      g.restore();
      return base;
      });
      stages.push(function () {
      g.save(); g.clip(landPath);
      g.save(); g.clip(grassPath);
      var ggr = g.createLinearGradient(0, Y0, 0, Y0 + H0);
      ggr.addColorStop(0, rgba(pal.grass, 1)); ggr.addColorStop(1, rgba(mix(pal.grass, pal.grassLo, 0.45), 1));
      g.fillStyle = ggr; g.fillRect(-10, -10, BW + 20, BH + 20);
      g.restore(); g.restore();
      return base;
      });
      stages.push(function () {
      g.save(); g.clip(landPath); g.save(); g.clip(grassPath);
      tone(isGrass, [pal.grassHi, pal.grassLo, pal.grassLo, pal.grassHi, pal.grass], 4, 0, ROWS >> 1);
      g.restore(); g.restore();
      return base;
      });
      stages.push(function () {
      g.save(); g.clip(landPath); g.save(); g.clip(grassPath);
      tone(isGrass, [pal.grassHi, pal.grassLo, pal.grassLo, pal.grassHi, pal.grass], 4, ROWS >> 1, ROWS);
      g.restore(); g.restore();
      return base;
      });
      stages.push(function () {
      g.save(); g.clip(landPath); g.save(); g.clip(grassPath);
      var gr2 = mulberry(seed ^ 0x77aa);
      for (i = 0; i < Math.round(26 * area); i++) {
        var px1 = gr2() * BW, py1 = Y0 + H0 * 0.35 + gr2() * (BH - Y0 - H0 * 0.35), pr1 = T * (1.1 + gr2() * 1.5), light = gr2() < 0.5, ec = light ? pal.grassHi : pal.grassLo;
        var pg = g.createRadialGradient(px1, py1, 0, px1, py1, pr1);
        pg.addColorStop(0, rgba(ec, light ? 0.14 : 0.2)); pg.addColorStop(0.6, rgba(ec, light ? 0.07 : 0.1)); pg.addColorStop(1, rgba(ec, 0));
        g.save(); g.translate(px1, py1); g.scale(1, 0.7 + gr2() * 0.5); g.translate(-px1, -py1);
        g.fillStyle = pg; g.fillRect(px1 - pr1, py1 - pr1 * 1.6, pr1 * 2, pr1 * 3.2); g.restore();
      }
      // rim light along the sand edge
      g.strokeStyle = rgba(pal.grassHi, 0.28); g.lineWidth = T * 0.1; g.stroke(grassPath);
      g.strokeStyle = rgba(pal.grassLo, 0.35); g.lineWidth = T * 0.3; g.globalAlpha = 0.5; g.stroke(grassPath); g.globalAlpha = 1;
      g.restore();
      g.restore();

      return base;
      });
      stages.push(function () {
      // grass tufts sprouting over the sand edge
      g.save(); g.clip(landPath);
      grassLoops.forEach(function (pts) {
        for (var j = 0; j < pts.length; j += 2) {
          if (rg() < 0.35) continue;
          var p = pts[j], q = pts[(j + 1) % pts.length], dx = q[0] - p[0], dy = q[1] - p[1], dl = Math.hypot(dx, dy) || 1;
          var px = p[0], py = p[1];
          if (px < 2 || py < 2 || px > BW - 2 || py > BH - 2) continue;
          var cc = (px / T) | 0, rr = (py / T) | 0;
          if (isLand(cc, rr) === false) continue;
          tuft(g, px - dy / dl * T * 0.03, py + dx / dl * T * 0.03, T * (0.07 + rg() * 0.05), rg, pal, 0.8);
        }
      });
      g.restore();

      // grass shoreline wet edge (grass meeting water)
      g.save(); g.clip(grassPath); g.clip(landPath);
      [[0.5, 0.12], [0.26, 0.2], [0.1, 0.28]].forEach(function (w) { g.strokeStyle = rgba(pal.wetG, w[1]); g.lineWidth = T * w[0]; g.stroke(landPath); });
      g.restore();

      return base;
      });
      stages.push(function () {
      // ----- decorations (low contrast) -----
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        var ck = kd(c, r), bk = baseKind(c, r), sunk = (ck === 'W') && (LC.MAP[r].charAt(c) === 'S' || LC.MAP[r].charAt(c) === 'I');
        var cr2 = mulberry((hash3(seed + 5, c - X, r - Y) * 4294967296) | 0);
        var items = [];
        for (i = 0; i < 14; i++) items.push([cr2(), cr2(), cr2(), cr2()]);
        if (!isLand(c, r) && !sunk) continue;
        var ox = c * T, oy = r * T, fade = sunk ? 0.35 : 1;
        if (ck === 'G') {
          var nt = 2 + ((items[0][0] * 3) | 0);
          for (i = 0; i < nt; i++) tuft(g, ox + (0.1 + items[i][1] * 0.8) * T, oy + (0.2 + items[i][2] * 0.75) * T, T * (0.08 + items[i][3] * 0.07), mulberry((items[i][0] * 4294967296) | 0), pal, 0.7);
          if (!kelp && items[6][0] < 0.22) flower(g, ox + (0.1 + items[6][1] * 0.8) * T, oy + (0.1 + items[6][2] * 0.8) * T, T, items[6][3], items[7][0]);
          if (!kelp && items[8][0] < 0.12) flower(g, ox + (0.1 + items[8][1] * 0.8) * T, oy + (0.1 + items[8][2] * 0.8) * T, T, items[8][3], items[9][0]);
          if (kelp && items[6][0] < 0.18) glowDot(g, ox + (0.1 + items[6][1] * 0.8) * T, oy + (0.1 + items[6][2] * 0.8) * T, T);
        } else if (ck === 'S' || sunk && !ice && bk !== 'I') {
          var np = (items[0][0] * 4) | 0;
          for (i = 0; i < np; i++) pebble(g, ox + (0.1 + items[i][1] * 0.8) * T, oy + (0.1 + items[i][2] * 0.8) * T, T * (0.025 + items[i][3] * 0.03), fade);
          if (items[5][0] < 0.14) shell(g, ox + (0.15 + items[5][1] * 0.7) * T, oy + (0.15 + items[5][2] * 0.7) * T, T, items[5][3], fade);
          if (items[6][0] < 0.07 && !sunk) wood(g, ox + (0.2 + items[6][1] * 0.6) * T, oy + (0.2 + items[6][2] * 0.6) * T, T, items[6][3]);
        } else if (ck === 'I' || sunk) {
          if (items[0][0] < 0.5 && !sunk) crack(g, ox + (0.15 + items[0][1] * 0.7) * T, oy + (0.15 + items[0][2] * 0.7) * T, T, items[0][3]);
          if (items[1][0] < 0.28 && !sunk) glint(g, ox + (0.15 + items[1][1] * 0.7) * T, oy + (0.15 + items[1][2] * 0.7) * T, T * 0.05, 0.55);
          if (items[2][0] < 0.35) pebble(g, ox + (0.1 + items[2][1] * 0.8) * T, oy + (0.1 + items[2][2] * 0.8) * T, T * 0.025, fade * 0.7);
        }
      }

      // bushes, shrubs and reeds, kept off the path
      var bq = mulberry(seed ^ 0xb05e), allS = overgrown ? RS.low : RS.low.concat(RS.high);
      function nearRoad(x, y, d) { for (var q = 0; q < allS.length; q += 2) if (Math.abs(allS[q].x - x) < d && Math.abs(allS[q].y - y) < d && Math.hypot(allS[q].x - x, allS[q].y - y) < d) return true; return false; }
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        if (kd(c, r) !== 'G') continue;
        var chh = LC.MAP[r].charAt(c); if (chh === 'H' || chh === 'L') continue;
        if (offBoard(c, r)) trees(g, c, r, isLand, nearRoad, X, Y, env.H0, T, pal, seed, kelp, env.vis);
        var water = !isLand(c, r - 1) || !isLand(c - 1, r) || !isLand(c + 1, r);
        if (water && kd(c, r - 1) !== 'G' && (r - 1 < 0 || !isLand(c, r - 1)) && bq() < 0.7) {
          var rx2 = (c + 0.15 + bq() * 0.7) * T, ry2 = r * T + T * 0.12;
          if (!nearRoad(rx2, ry2, T * 0.5)) reeds(g, rx2, ry2, T * (0.28 + bq() * 0.12), pal, bq, kelp);
        }
        if (bq() < 0.2) {
          var bx4 = (c + (bq() < 0.5 ? 0.14 : 0.86)) * T, by4 = (r + 0.2 + bq() * 0.65) * T;
          if (!nearRoad(bx4, by4, T * 0.62) && !(offBoard(c, r) && cut(env.vis, T, bx4 / T - 0.3, by4 / T - 0.3, bx4 / T + 0.3, by4 / T + 0.25))) bush(g, bx4, by4, T * (0.1 + bq() * 0.06), pal, bq, kelp);
        }
      }

      if (overgrown) { // grass, tufts and the odd shrub where the high-tide way runs
        var og = mulberry(seed ^ 0x0fe7);
        for (i = 0; i < RS.high.length; i += 3) {
          var oq = RS.high[i], oc = Math.floor(oq.x / T), orr = Math.floor(oq.y / T);
          if (kd(oc, orr) !== 'G' || low[orr * COLS + oc]) continue;
          var ox2 = oq.x + (og() - 0.5) * T * 0.8, oy2 = oq.y + (og() - 0.5) * T * 0.8;
          if (!isLand(Math.floor(ox2 / T), Math.floor(oy2 / T)) || nearRoad(ox2, oy2, T * 0.55)) continue;
          if (og() < 0.3) bush(g, ox2, oy2, T * (0.11 + og() * 0.08), pal, og, kelp); else tuft(g, ox2, oy2, T * (0.12 + og() * 0.1), og, pal, 0.9);
        }
      }

      return base;
      });
      stages.push(function () {
      // ----- lanes: a winding cobbled storybook path along the route centrelines -----
      HW = T * 0.36; gEdge = new Path2D(); sEdge = new Path2D(); gPoly = new Path2D(); sPoly = new Path2D(); allPoly = new Path2D(); cline = new Path2D(); sline = new Path2D();
      ['low', 'high'].forEach(function (rn, ri) {
        var sm = RS[rn], ty = [], i, j;
        if (rn === idle) return;
        for (i = 0; i < sm.length; i++) {
          var qc = Math.floor(sm[i].x / T), qr = Math.floor(sm[i].y / T), kq = kd(qc, qr);
          ty[i] = kq === 'G' ? 1 : (kq === 'S' || kq === 'I') ? 2 : 0;
        }
        cline.addPath(polyPath(sm, 0));
        for (i = 0; i < sm.length;) {
          if (!ty[i]) { i++; continue; }
          j = i; while (j + 1 < sm.length && ty[j + 1] === ty[i]) j++;
          var pp = new Path2D(), ee = new Path2D(); ribbon(pp, sm, i - 2, j + 2, HW, T, seed % 97 + ri * 13, ee);
          (ty[i] === 1 ? gPoly : sPoly).addPath(pp); (ty[i] === 1 ? gEdge : sEdge).addPath(ee); allPoly.addPath(pp);
          if (ty[i] === 2) sline.addPath(polyPath(sm.slice(Math.max(0, i - 1), j + 2), 0));
          i = j + 1;
        }
      });
      // the other tide's way: only a faint washed-out trace on the grass, so it never looks like a road that is in use
      g.save(); g.clip(landPath); g.clip(grassPath);
      g.lineCap = 'round'; g.lineJoin = 'round';
      (function () {
        var sm = RS[idle], p = new Path2D(), pen = false;
        for (var q = 0; q < sm.length; q++) {
          var qc = Math.floor(sm[q].x / T), qr = Math.floor(sm[q].y / T);
          if (kd(qc, qr) === 'G' && !live[qr * COLS + qc]) { if (pen) p.lineTo(sm[q].x, sm[q].y); else p.moveTo(sm[q].x, sm[q].y); pen = true; } else pen = false;
        }
        g.strokeStyle = rgba(pal.earth, 0.16); g.lineWidth = T * 0.5; g.stroke(p);
        g.setLineDash([T * 0.06, T * 0.3]); g.strokeStyle = rgba(pal.earth, 0.3); g.lineWidth = T * 0.16; g.stroke(p); g.setLineDash([]);
      })();
      g.restore();
      // worn earth / damp ground hugging the path
      g.save(); g.clip(landPath);
      softStroke(g, cline, T * 1.0, T * 0.6, rgba(pal.earth, 0.3), BW, dpr);
      g.restore();
      return base;
      });
      stages.push(function () {
      // shadow under the path
      g.save(); g.clip(landPath);
      g.shadowColor = 'rgba(4,8,24,0.55)'; g.shadowBlur = T * 0.16 * dpr; g.shadowOffsetY = T * 0.05 * dpr;
      g.fillStyle = '#2c3052'; g.fill(allPoly);
      g.restore();
      return base;
      });
      stages.push(function () {
      // cobbles on grass
      g.save(); g.clip(landPath); g.clip(gPoly);
      g.fillStyle = rgba(pal.mortar, 1); g.fillRect(-10, -10, BW + 20, BH + 20);
      g.restore();
      return base;
      });
      var PARTS = 8; // the stones a few cells at a time: much the slowest of the painting
      Array.apply(null, Array(PARTS)).forEach(function (_, part) {
      stages.push(function () {
      var lane = [], n;
      for (r = -1; r <= ROWS; r++) for (c = -1; c <= COLS; c++) if (laneCell(c, r)) lane.push([c, r]);
      g.save(); g.clip(landPath); g.clip(gPoly);
      for (n = Math.round(lane.length * part / PARTS); n < Math.round(lane.length * (part + 1) / PARTS); n++) {
        c = lane[n][0]; r = lane[n][1];
        var sr = mulberry((hash3(seed + 77, c - X, r - Y) * 4294967296) | 0), sz = T / 3.9, ix, iy;
        for (iy = -1; iy < 6; iy++) for (ix = -1; ix < 6; ix++) {
          var sx = c * T + (ix + 0.5 + (sr() - 0.5) * 0.7) * sz, sy = r * T + (iy + 0.5 + (sr() - 0.5) * 0.7) * sz;
          var big = sr() < 0.18 ? 1.3 : 1, rr3 = sz * (0.5 + sr() * 0.22) * big;
          stone(g, sx, sy, rr3, sr, pal.stones);
        }
      }
      g.restore();
      return base;
      });
      });
      stages.push(function () {
      g.save(); g.clip(landPath); g.clip(gPoly);
      // patchy tone across the stones
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        if (!laneCell(c, r)) continue;
        var cr3 = hash3(seed + 9, c - X, r - Y), bx2 = (c + 0.5) * T, by2 = (r + 0.5) * T, rr2 = T * 0.8;
        var rgr = g.createRadialGradient(bx2, by2, 0, bx2, by2, rr2), tc = cr3 < 0.5 ? [20, 24, 56] : [220, 215, 235];
        rgr.addColorStop(0, rgba(tc, 0.08 + cr3 * 0.06)); rgr.addColorStop(1, rgba(tc, 0));
        g.fillStyle = rgr; g.fillRect(bx2 - rr2, by2 - rr2, rr2 * 2, rr2 * 2);
      }
      g.restore();
      return base;
      });
      stages.push(function () {
      // packed sand / snow trail where the low lane crosses the beach
      g.save(); g.clip(landPath); g.lineJoin = 'round'; // soft shadow spilling onto the dry sand around the trail
      [[0.8, 0.05], [0.66, 0.06], [0.52, 0.07], [0.4, 0.08], [0.28, 0.09], [0.18, 0.1]].forEach(function (w) { g.strokeStyle = rgba(pal.trailLo, w[1]); g.lineWidth = T * w[0]; g.stroke(sEdge); });
      g.restore();
      g.save(); g.clip(landPath); g.clip(sPoly);
      g.fillStyle = rgba(pal.trail, 1); g.fillRect(-10, -10, BW + 20, BH + 20);
      var tg = g.createLinearGradient(0, Y0, 0, Y0 + H0); tg.addColorStop(0, 'rgba(255,240,200,0.14)'); tg.addColorStop(1, 'rgba(60,30,10,0.1)');
      g.fillStyle = tg; g.fillRect(-10, -10, BW + 20, BH + 20);
      g.lineCap = 'round'; g.lineJoin = 'round';
      [-0.17, 0.17].forEach(function (o) {
        g.strokeStyle = rgba(pal.trailLo, 0.6); g.lineWidth = T * 0.075; g.stroke(sPolyOff(o));
        g.save(); g.translate(0, T * 0.04); g.strokeStyle = rgba(pal.trailHi, 0.22); g.lineWidth = T * 0.04; g.stroke(sPolyOff(o)); g.restore();
      });
      // footprints: alternating left/right pairs along the lane
      (function () {
        var lo = RS[tide], st = 0, side = 1;
        for (var q = 1; q < lo.length - 1; q++) {
          if (Math.hypot(lo[q].x - (lo[q - 1].x), lo[q].y - lo[q - 1].y) < 0.001) continue;
          st += Math.hypot(lo[q].x - lo[q - 1].x, lo[q].y - lo[q - 1].y);
          if (st < T * 0.34) continue; st = 0; side = -side;
          var ang = Math.atan2(lo[q + 1].y - lo[q - 1].y, lo[q + 1].x - lo[q - 1].x);
          var fx = lo[q].x + lo[q].nx * side * T * 0.09, fy = lo[q].y + lo[q].ny * side * T * 0.09;
          g.fillStyle = rgba(pal.trailLo, 0.55); g.beginPath(); g.ellipse(fx, fy, T * 0.065, T * 0.035, ang, 0, 6.283); g.fill();
          g.fillStyle = rgba(pal.trailHi, 0.3); g.beginPath(); g.ellipse(fx - Math.cos(ang) * T * 0.01, fy - T * 0.02, T * 0.05, T * 0.02, ang, 0, 6.283); g.fill();
        }
      })();
      function sPolyOff(o) {
        var pth = new Path2D();
        [tide].forEach(function (rn) { RS[rn].forEach(function (q, i) { var x = q.x + q.nx * o * T, y = q.y + q.ny * o * T; if (i) pth.lineTo(x, y); else pth.moveTo(x, y); }); });
        return pth;
      }
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        if (!laneCell(c, r) || kd(c, r) === 'G') continue;
        var pr = mulberry((hash3(seed + 31, c - X, r - Y) * 4294967296) | 0);
        for (i = 0; i < 26; i++) {
          var dx3 = (c + pr()) * T, dy3 = (r + pr()) * T, dr = T * (0.008 + pr() * 0.014);
          g.fillStyle = pr() < 0.5 ? rgba(pal.trailLo, 0.55) : rgba(pal.trailHi, 0.5); g.beginPath(); g.arc(dx3, dy3, dr, 0, 6.283); g.fill();
        }
        for (i = 0; i < 4; i++) stone(g, (c + 0.1 + pr() * 0.8) * T, (r + 0.1 + pr() * 0.8) * T, T * (0.03 + pr() * 0.03), pr, pal.pebbles);
      }
      g.restore();
      return base;
      });
      stages.push(function () {
      // worn rim: inner shade, lighter curb, and ground creeping over the edge
      g.save(); g.clip(landPath); g.clip(allPoly); g.lineJoin = 'round';
      g.save(); g.clip(gPoly);
      g.strokeStyle = 'rgba(24,26,56,0.38)'; g.lineWidth = T * 0.17; g.stroke(gEdge);
      g.strokeStyle = 'rgba(24,26,56,0.7)'; g.lineWidth = T * 0.05; g.stroke(gEdge);
      g.save(); g.translate(-T * 0.02, -T * 0.035); g.strokeStyle = 'rgba(225,225,250,0.2)'; g.lineWidth = T * 0.04; g.stroke(gEdge); g.restore();
      g.restore();
      g.save(); g.clip(sPoly);
      g.strokeStyle = rgba(pal.trailLo, 0.4); g.lineWidth = T * 0.2; g.stroke(sEdge);
      g.strokeStyle = rgba(pal.trailLo, 0.75); g.lineWidth = T * 0.06; g.stroke(sEdge);
      g.save(); g.translate(0, -T * 0.03); g.strokeStyle = rgba(pal.trailHi, 0.7); g.lineWidth = T * 0.05; g.stroke(sEdge); g.restore();
      g.restore();
      g.setLineDash([T * 0.12, T * 0.3, T * 0.05, T * 0.22]); g.lineCap = 'round';
      g.save(); g.clip(gPoly);
      g.strokeStyle = rgba(pal.grass, 0.55); g.lineWidth = T * 0.14; g.stroke(gEdge);
      g.lineDashOffset = T * 0.4; g.strokeStyle = rgba(pal.grassLo, 0.5); g.lineWidth = T * 0.09; g.stroke(gEdge); g.restore();
      g.lineDashOffset = 0;
      g.save(); g.clip(sPoly); g.strokeStyle = rgba(pal.landHi, 0.6); g.lineWidth = T * 0.1; g.stroke(sEdge); g.restore();
      g.setLineDash([]);
      g.restore();
      return base;
      });
      stages.push(function () {
      // where the sand track meets the cobbles: sand dust drifts over the first stones, stones and mortar creep onto the sand
      g.save(); g.clip(landPath); g.clip(allPoly);
      [tide].forEach(function (rn) {
        var sm = RS[rn], tyAt = function (q) { var kq = kd(Math.floor(q.x / T), Math.floor(q.y / T)); return kq === 'G' ? 1 : (kq === 'S' || kq === 'I') ? 2 : 0; };
        for (var i = 2; i < sm.length - 2; i++) {
          var a = tyAt(sm[i - 1]), b = tyAt(sm[i]);
          if (!a || !b || a === b) continue;
          var tx = sm[i + 1].x - sm[i - 1].x, ty2 = sm[i + 1].y - sm[i - 1].y, tl = Math.hypot(tx, ty2) || 1; tx /= tl; ty2 /= tl;
          var cob = b === 1 ? 1 : -1, sd = mulberry((seed + i * 131) | 0);
          for (var k = 0; k < 2; k++) { // soft tinted wash on each side of the seam
            var side = k ? 1 : -1, wx = sm[i].x + tx * cob * side * T * 0.55, wy = sm[i].y + ty2 * cob * side * T * 0.55;
            var wg = g.createRadialGradient(wx, wy, 0, wx, wy, T * 1.0);
            wg.addColorStop(0, side > 0 ? rgba(pal.trail, 0.5) : rgba(pal.mortar, 0.4)); wg.addColorStop(1, rgba(side > 0 ? pal.trail : pal.mortar, 0));
            g.fillStyle = wg; g.fillRect(wx - T, wy - T, T * 2, T * 2);
          }
          for (var n = 0; n < 46; n++) {
            var along = (sd() - 0.5) * 2.8 * T, across = (sd() - 0.5) * 2 * HW * 0.95;
            var fade = 1 - Math.abs(along) / (1.4 * T);
            if (sd() > fade * 0.9) continue;
            var px = sm[i].x + tx * along + sm[i].nx * across, py = sm[i].y + ty2 * along + sm[i].ny * across, onCob = along * cob > 0;
            if (onCob) { g.fillStyle = sd() < 0.5 ? rgba(pal.trailHi, 0.45) : rgba(pal.trail, 0.55); g.beginPath(); g.arc(px, py, T * (0.015 + sd() * 0.03), 0, 6.283); g.fill(); }
            else stone(g, px, py, T * (0.05 + sd() * 0.07), sd, pal.stones);
          }
        }
      });
      g.restore();
      // tufts and pebbles spilling over the rim
      [tide].forEach(function (rn) {
        var sm = RS[rn];
        for (var j = 0; j < sm.length; j += 2) {
          var q = sm[j], side = rg() < 0.5 ? 1 : -1, off = HW * (0.95 + rg() * 0.3) * side;
          if (rg() < 0.2) continue;
          var px = q.x + q.nx * off, py = q.y + q.ny * off;
          if (px < 1 || py < 1 || px > BW - 1 || py > BH - 1) continue;
          var k3 = kd(Math.floor(px / T), Math.floor(py / T));
          if (k3 === 'G') tuft(g, px, py + T * 0.02, T * (0.07 + rg() * 0.05), rg, pal, 0.8);
          else if (k3 === 'S' || k3 === 'I') stone(g, px, py, T * (0.028 + rg() * 0.025), rg, pal.pebbles);
        }
      });

      // crisp thin foam line in the static layer too (water side), under the docks
      g.save(); g.clip(waterPath, 'evenodd'); g.lineJoin = 'round';
      g.strokeStyle = 'rgba(235,250,255,0.28)'; g.lineWidth = T * 0.12; g.stroke(landPath);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = T * 0.04; g.stroke(landPath);
      g.restore();

      return base;
      });
      stages.push(function () {
      // ----- the sea lane: a lit channel through the water, marked out with little buoys -----
      if (tide !== 'high') return base;
      var sm = RS.high, runs = [], run = null, q, i, wet = function (p) { var k = kd(Math.floor(p.x / T), Math.floor(p.y / T)); return k === 'W' || k === 'D'; };
      for (i = 0; i < sm.length; i++) { if (wet(sm[i])) { if (!run) runs.push(run = []); run.push(sm[i]); } else run = null; }
      var mid = new Path2D(), left = new Path2D(), right = new Path2D();
      runs.forEach(function (a) { mid.addPath(polyPath(a, 0)); left.addPath(polyPath(a, T * 0.4)); right.addPath(polyPath(a, -T * 0.4)); });
      g.save(); g.clip(waterPath, 'evenodd'); g.lineCap = 'round'; g.lineJoin = 'round';
      [[1.12, 'rgba(3,14,40,0.45)'], [0.86, 'rgba(120,225,240,0.20)'], [0.62, 'rgba(140,235,245,0.20)'], [0.3, 'rgba(205,250,255,0.16)']].forEach(function (w) { g.strokeStyle = w[1]; g.lineWidth = T * w[0]; g.stroke(mid); });
      g.setLineDash([T * 0.16, T * 0.18]); g.strokeStyle = 'rgba(226,252,255,0.62)'; g.lineWidth = Math.max(1.2, T * 0.05); g.stroke(left); g.stroke(right); g.setLineDash([]);
      var next = 0.5, side = 1;
      for (i = 0; i < sm.length; i++) {
        q = sm[i]; if (q.s < next) continue; next = q.s + 1.7; if (!wet(q)) continue;
        side = -side;
        var bx = q.x + q.nx * side * T * 0.44, by = q.y + q.ny * side * T * 0.44;
        if (!wet({ x: bx, y: by })) continue;
        var gl = g.createRadialGradient(bx, by - T * 0.1, 0, bx, by - T * 0.1, T * 0.34);
        gl.addColorStop(0, 'rgba(255,214,120,0.6)'); gl.addColorStop(1, 'rgba(255,214,120,0)');
        g.fillStyle = gl; g.fillRect(bx - T * 0.34, by - T * 0.44, T * 0.68, T * 0.68);
        g.fillStyle = 'rgba(3,10,30,0.5)'; g.beginPath(); g.ellipse(bx, by + T * 0.09, T * 0.13, T * 0.05, 0, 0, 6.283); g.fill();
        g.strokeStyle = '#0A1226'; g.lineWidth = Math.max(1, T * 0.028);
        g.fillStyle = '#D75A46'; g.beginPath(); g.ellipse(bx, by, T * 0.1, T * 0.085, 0, 0, 6.283); g.fill(); g.stroke();
        g.fillStyle = '#FFF4DC'; g.fillRect(bx - T * 0.09, by - T * 0.012, T * 0.18, T * 0.03);
        g.strokeStyle = '#3b2414'; g.lineWidth = Math.max(1, T * 0.025); g.beginPath(); g.moveTo(bx, by - T * 0.08); g.lineTo(bx, by - T * 0.14); g.stroke();
        g.strokeStyle = '#0A1226'; g.fillStyle = '#FFE39A'; g.beginPath(); g.arc(bx, by - T * 0.16, T * 0.045, 0, 6.283); g.fill(); g.stroke();
      }
      g.restore();
      return base;
      });
      stages.push(function () {
      // ----- rocks and docks on top, with contact shadows -----
      var dockCells = [];
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        var ii = r * COLS + c, cx2 = (c + 0.5) * T, cy2 = (r + 0.5) * T;
        if (K.rock[ii]) {
          var ag = g.createRadialGradient(cx2, cy2 + T * 0.12, 0, cx2, cy2 + T * 0.12, T * 0.8);
          ag.addColorStop(0, 'rgba(4,10,30,0.5)'); ag.addColorStop(1, 'rgba(4,10,30,0)');
          g.fillStyle = ag; g.fillRect(cx2 - T, cy2 - T * 0.8, T * 2, T * 2);
          if (offBoard(c, r)) {
            var sk = hash3(seed + 43, c - X, r - Y);
            g.drawImage(rockSpr, c * T + T * 0.06, r * T + T * 0.22, T * 0.64, T * 0.64);
            g.drawImage(rockSpr, c * T + T * (0.5 + sk * 0.12), r * T + T * (0.5 + sk * 0.1), T * 0.4, T * 0.4);
            if (sk > 0.5) g.drawImage(rockSpr, c * T + T * 0.56, r * T + T * 0.14, T * 0.28, T * 0.28);
          } else g.drawImage(rockSpr, c * T, r * T, T, T);
        } else if (K.dock[ii]) dockCells.push([c, r]);
      }
      // on their own layer, so they stand above the breathing foam
      deck = null;
      if (dockCells.length) {
        var xs = dockCells.map(function (q) { return q[0]; }), ys = dockCells.map(function (q) { return q[1]; });
        var dx0 = (Math.min.apply(null, xs) - 1) * T, dy0 = (Math.min.apply(null, ys) - 1) * T, dw = (Math.max.apply(null, xs) + 2) * T - dx0, dh = (Math.max.apply(null, ys) + 2) * T - dy0;
        deck = { cv: mkc(dw * dpr, dh * dpr), x: dx0, y: dy0, w: dw, h: dh };
        var dg2 = deck.cv.getContext('2d'); dg2.scale(dpr, dpr); dg2.translate(-dx0, -dy0);
        drawBoardwalk(dg2, dockCells, K, T, dpr, COLS, ROWS, isLand, seed, kelp, X, Y, waterPath);
      }

      return base;
      });
      stages.push(function () {
      // ----- foam layers (full resolution, cropped to the rows that touch water, drawn with breathing alpha) -----
      var maxWR = 0;
      for (i = 0; i < kind.length; i++) if (kind[i] === 'W' || kind[i] === 'D') maxWR = Math.max(maxWR, (i / COLS) | 0);
      var FH = Math.min(BH, (maxWR + 2) * T); out.foamH = Math.max(out.foamH || 0, FH);
      function foamCanvas(ring) {
        var fc = mkc(BW * dpr, FH * dpr), f = fc.getContext('2d');
        f.scale(dpr, dpr); f.lineJoin = 'round'; f.lineCap = 'round';
        f.strokeStyle = '#EAF8FF';
        if (!ring) {
          [[0.5, 0.16], [0.3, 0.22], [0.15, 0.34], [0.06, 0.5]].forEach(function (w) { f.globalAlpha = w[1]; f.lineWidth = T * w[0] * 2; f.stroke(landPath); });
        } else {
          f.globalAlpha = 0.36; f.lineWidth = T * 0.7; f.stroke(landPath);
          f.globalCompositeOperation = 'destination-out'; f.globalAlpha = 1; f.lineWidth = T * 0.5; f.stroke(landPath);
          f.globalCompositeOperation = 'source-over'; f.globalAlpha = 0.5; f.lineWidth = T * 0.5; f.strokeStyle = 'rgba(0,0,0,0)';
        }
        // rocks in water get a foam collar
        f.strokeStyle = '#EAF8FF';
        for (var rr = 0; rr < ROWS; rr++) for (var cc = 0; cc < COLS; cc++) {
          if (K.rock[rr * COLS + cc] && kind[rr * COLS + cc] === 'W') {
            f.globalAlpha = ring ? 0.22 : 0.3; f.lineWidth = T * (ring ? 0.09 : 0.14);
            f.beginPath(); f.ellipse((cc + 0.5) * T, (rr + 0.62) * T, T * (ring ? 0.58 : 0.46), T * (ring ? 0.3 : 0.24), 0, 0, 6.283); f.stroke();
          }
        }
        // keep foam on the water side only (and under docks)
        f.globalAlpha = 1; f.globalCompositeOperation = 'destination-out';
        f.fill(landPath);
        f.globalCompositeOperation = 'source-over';
        return fc;
      }
      function waveCanvas(set) {
        var wc = mkc(BW * dpr, FH * dpr), f = wc.getContext('2d');
        f.scale(dpr, dpr); f.lineCap = 'round'; f.lineWidth = Math.max(1, T * 0.035); f.strokeStyle = '#DDF4FF'; f.globalAlpha = 0.24; f.beginPath();
        out.waves.forEach(function (w) {
          var k = kind[w.r * COLS + w.c]; if (w.s !== set || (k !== 'W' && k !== 'D')) return;
          f.moveTo(w.x - w.len / 2, w.y); f.quadraticCurveTo(w.x, w.y - w.amp * 2, w.x + w.len / 2, w.y);
        });
        f.stroke();
        f.globalCompositeOperation = 'destination-out'; f.globalAlpha = 1; f.strokeStyle = '#000'; f.lineJoin = 'round'; f.lineWidth = T * 0.32; // room for the overlay's drift
        f.fill(landPath); f.stroke(landPath);
        return wc;
      }
      var layer = { base: base, ovA: foamCanvas(false), ovB: foamCanvas(true), fh: FH, kind: kind, land: landPath, deck: deck };
      layer.ovA.getContext('2d').drawImage(waveCanvas(0), 0, 0); layer.ovB.getContext('2d').drawImage(waveCanvas(1), 0, 0);
      result = layer;
      return layer.ovB;
      });
      return { stages: stages, layer: function () { return result; } };
    }
    function paintNow(tide) { var b = buildLayer(tide); b.stages.forEach(function (f) { f(); }); return b.layer(); }
    if (env.staged) { out.low = buildLayer('low'); return out; }
    out.low = paintNow('low');
    out.glints.forEach(function (q) { q.low = water(out.low, q.x, q.y); q.high = false; });
    // the high-tide painting waits for a quiet moment (or the tide), so the board comes up sooner
    var hb = null, hi = 0, hcv = [];
    function flushAll() { hcv.forEach(function (c) { try { c.getContext('2d').getImageData(0, 0, 1, 1); } catch (e) { /* optional */ } }); } // drawing is queued by the browser: reading a pixel makes it happen now, inside this piece
    function finishHigh() { out.high = hb.layer(); hb = null; out.glints.forEach(function (q) { q.high = water(out.high, q.x, q.y); }); }
    // painted in pieces, a few milliseconds a frame, so no single frame stalls; returns true once it is all there
    out.stepHigh = function (ms) {
      if (out.high) return true;
      var t0 = performance.now();
      if (!hb) { made = hcv = []; hb = buildLayer('high'); made = null; hi = 0; flushAll(); if (performance.now() - t0 > ms) return false; }
      while (hi < hb.stages.length) { made = hcv; hb.stages[hi++](); made = null; flushAll(); if (performance.now() - t0 > ms) break; }
      if (hi >= hb.stages.length) { finishHigh(); return true; }
      return false;
    };
    // all at once (the tide is turning and the picture is needed now)
    out.addHigh = function () { if (out.high) return; if (!hb) { made = hcv = []; hb = buildLayer('high'); made = null; hi = 0; } while (hi < hb.stages.length) hb.stages[hi++](); finishHigh(); };
    return out;
  }

  // ---------- the coast around the board ----------
  // The screen is wider (or taller) than the 16x8 board: the same coast carries on to its edges. Margin cells repeat the
  // board's edge cells, drifted a row or column further out so headlands and bays form, with lanes running straight off.
  var DRIFT = [[0, 0, 1, 1, 0, -1, -1, 0, 1], [0, 0, -1, -1, 0, 1, 1, 0, -1]];
  function extend(env, pad) {
    var LC = env.LC, W = env.COLS, H = env.ROWS, X = pad.l, Y = pad.t, COLS = W + pad.l + pad.r, ROWS = H + pad.t + pad.b;
    var seed = hashStr(LC.curMap() + 'coast'), routes = {}, keep = {};
    function clamp(v, n) { return v < 0 ? 0 : v >= n ? n - 1 : v; }
    ['low', 'high'].forEach(function (name) {
      var src = LC.ROUTE[name].pts, pts = src.map(function (p) { return { x: p.x + X, y: p.y + Y }; }), cells = {}, i, k;
      // carry the first and last leg on until it is past the edge of the painted area
      function stretch(end, next) {
        var a = pts[end], b = pts[next], dx = a.x - b.x, dy = a.y - b.y, d = Math.abs(dx) + Math.abs(dy) || 1;
        dx /= d; dy /= d;
        var far = dx > 0.5 ? COLS + 1 - a.x : dx < -0.5 ? a.x + 1 : dy > 0.5 ? ROWS + 1 - a.y : a.y + 1;
        if (far > 0) pts[end] = { x: a.x + dx * far, y: a.y + dy * far };
      }
      stretch(0, 1); stretch(pts.length - 1, pts.length - 2);
      for (i = 1; i < pts.length; i++) {
        var p = pts[i - 1], q = pts[i], n = Math.round(Math.abs(q.x - p.x) + Math.abs(q.y - p.y));
        for (k = 0; k <= n; k++) {
          var c = Math.floor(p.x + (q.x - p.x) * k / (n || 1)), r = Math.floor(p.y + (q.y - p.y) * k / (n || 1));
          if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
          cells[r * COLS + c] = true;
          keep[r * COLS + c] = keep[r * COLS + c - 1] = keep[r * COLS + c + 1] = keep[(r - 1) * COLS + c] = keep[(r + 1) * COLS + c] = true;
        }
      }
      routes[name] = { pts: pts, cells: cells };
    });
    var rows = [], L = env.L, T = L.T;
    var vis = { x0: X - L.ox / T, y0: Y - (L.oy - L.cy) / T }; vis.x1 = vis.x0 + L.sw / T; vis.y1 = vis.y0 + L.sh / T; // the screen, in cells
    for (var r = 0; r < ROWS; r++) {
      var line = '';
      for (var c = 0; c < COLS; c++) {
        var bc = c - X, br = r - Y, dx = bc < 0 ? -bc : bc >= W ? bc - W + 1 : 0, dy = br < 0 ? -br : br >= H ? br - H + 1 : 0;
        if (!dx && !dy) { line += LC.MAP[br].charAt(bc); continue; }
        var free = !keep[r * COLS + c], sc = clamp(bc, W), sr = clamp(br, H);
        if (free && dx && !dy) sr = clamp(br + DRIFT[bc < 0 ? 0 : 1][Math.min(8, dx)], H);
        if (free && dy && !dx) sc = clamp(bc + DRIFT[br < 0 ? 0 : 1][Math.min(8, dy)], W);
        var ch = LC.MAP[sr].charAt(sc);
        if (ch === 'R') ch = LC.MAP[sr].charAt(sc ? sc - 1 : 1);
        if (ch === 'H' || ch === 'L') ch = 'G';
        if (ch === 'K') ch = 'W';
        if (free) {
          var h = hash3(seed, bc, br), patch = hash3(seed + 1, bc >> 1, br >> 1), far = Math.max(dx, dy);
          if (ch === 'W' || ch === 'D') {
            if (ch === 'W' && far >= 3 && patch > 0.7) ch = 'D';
            if ((far >= 2 ? h < 0.07 : h < 0.04) && !cut(vis, T, c, r + 0.1, c + 1, r + 0.95)) ch = 'R';
          } else if ((ch === 'S' || ch === 'I') && patch < 0.24 && h < 0.8) ch = 'G';
        }
        line += ch;
      }
      rows.push(line);
    }
    var lc = { MAP: rows, ROUTE: routes, curMap: LC.curMap };
    return { L: env.L, LC: lc, COLS: COLS, ROWS: ROWS, W0: W, H0: H, X: X, Y: Y, BW: COLS * env.L.T, BH: ROWS * env.L.T, spr: env.spr, vis: vis };
  }
  // would the screen's edge slice through this box (in cells)? wholly on or wholly off the screen is fine
  function cut(v, T, x0, y0, x1, y1) {
    if (!v || x1 <= v.x0 || x0 >= v.x1 || y1 <= v.y0 || y0 >= v.y1) return false;
    return x0 < v.x0 || x1 > v.x1 || y0 < v.y0 || y1 > v.y1;
  }
  // stands of pine and leafy trees on the grass beyond the board
  function trees(g, c, r, isLand, nearRoad, X, Y, H, T, pal, seed, kelp, vis) {
    var rnd = mulberry((hash3(seed + 51, c - X, r - Y) * 4294967296) | 0);
    if (!isLand(c, r - 1) || !isLand(c - 1, r) || !isLand(c + 1, r) || rnd() > 0.5) return;
    var list = [], n = 1 + ((rnd() * 3) | 0), i;
    for (i = 0; i < n; i++) list.push({ x: (c + 0.2 + rnd() * 0.6) * T, y: (r + 0.35 + rnd() * 0.6) * T, h: T * (0.5 + rnd() * 0.3), pine: rnd() < 0.7 });
    list.sort(function (a, b) { return a.y - b.y; });
    list.forEach(function (q) {
      if (nearRoad(q.x, q.y, T * 0.75) || (r >= Y + H && q.y - q.h < (Y + H) * T - T * 0.1 && c >= X - 1 && c <= X + 16)) return;
      if (cut(vis, T, (q.x - q.h * 0.55) / T, (q.y - q.h) / T, (q.x + q.h * 0.55) / T, (q.y + q.h * 0.14) / T)) return;
      if (!q.pine) { bush(g, q.x, q.y - q.h * 0.2, q.h * 0.36, pal, rnd, kelp); return; }
      var w = q.h * 0.34, dark = mix(pal.grassLo, [8, 24, 34], 0.45), lite = mix(pal.grassLo, pal.grass, 0.55);
      g.fillStyle = 'rgba(6,18,22,0.34)'; g.beginPath(); g.ellipse(q.x + w * 0.35, q.y, w * 1.1, w * 0.34, 0, 0, 6.283); g.fill();
      for (var k = 0; k < 3; k++) {
        var by = q.y - q.h * (0.08 + k * 0.24), ww = w * (1 - k * 0.2), top = by - q.h * 0.44;
        g.fillStyle = rgba(dark, 1); g.beginPath(); g.moveTo(q.x, top); g.quadraticCurveTo(q.x + ww * 0.45, by - q.h * 0.16, q.x + ww, by); g.quadraticCurveTo(q.x, by + q.h * 0.07, q.x - ww, by); g.quadraticCurveTo(q.x - ww * 0.45, by - q.h * 0.16, q.x, top); g.fill();
        g.fillStyle = rgba(lite, 0.75); g.beginPath(); g.moveTo(q.x, top); g.quadraticCurveTo(q.x - ww * 0.45, by - q.h * 0.16, q.x - ww, by); g.quadraticCurveTo(q.x - ww * 0.4, by - q.h * 0.02, q.x - ww * 0.1, by - q.h * 0.04); g.fill();
      }
      if (pal === PAL.ice || pal.snow) { g.fillStyle = 'rgba(232,246,255,0.8)'; g.beginPath(); g.moveTo(q.x, q.y - q.h); g.lineTo(q.x + w * 0.25, q.y - q.h * 0.82); g.lineTo(q.x - w * 0.3, q.y - q.h * 0.8); g.fill(); }
    });
  }

  // ---------- winding road geometry ----------
  // centreline of a route in pixels: straight runs joined by circular arcs (radius up to half a cell), sampled densely
  function routeSamples(pts, T) {
    var P = pts.map(function (p) { return [p.x * T, p.y * T]; }), out = [], step = T / 10, n = P.length, start = P[0], i, k;
    if (pts.smooth) for (i = 1; i < n - 1; i++) { line(start, P[i]); start = P[i]; }
    function line(a, b) { var d = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(d / step)); for (var j = 0; j < m; j++) out.push({ x: a[0] + (b[0] - a[0]) * j / m, y: a[1] + (b[1] - a[1]) * j / m }); }
    for (i = 1; i < (pts.smooth ? 0 : n - 1); i++) { // pts.smooth: already a dense curve, only resample it
      var A = P[i - 1], C0 = P[i], B = P[i + 1];
      var l1 = Math.hypot(C0[0] - A[0], C0[1] - A[1]), l2 = Math.hypot(B[0] - C0[0], B[1] - C0[1]);
      var d1 = [(C0[0] - A[0]) / l1, (C0[1] - A[1]) / l1], d2 = [(B[0] - C0[0]) / l2, (B[1] - C0[1]) / l2];
      if (Math.abs(d1[0] * d2[1] - d1[1] * d2[0]) < 1e-6) continue;
      var rad = Math.min(T * 0.5, l1 / 2, l2 / 2);
      var S = [C0[0] - d1[0] * rad, C0[1] - d1[1] * rad], E = [C0[0] + d2[0] * rad, C0[1] + d2[1] * rad];
      var cc = [S[0] + d2[0] * rad, S[1] + d2[1] * rad];
      line(start, S);
      for (k = 0; k < 12; k++) {
        var th = k / 12 * Math.PI / 2, cs = Math.cos(th), sn = Math.sin(th);
        out.push({ x: cc[0] + (S[0] - cc[0]) * cs + (E[0] - cc[0]) * sn, y: cc[1] + (S[1] - cc[1]) * cs + (E[1] - cc[1]) * sn });
      }
      start = E;
    }
    line(start, P[n - 1]); out.push({ x: P[n - 1][0], y: P[n - 1][1] });
    var s = 0;
    for (i = 0; i < out.length; i++) {
      var a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], tx = b.x - a.x, ty = b.y - a.y, tl = Math.hypot(tx, ty) || 1;
      if (i) s += Math.hypot(out[i].x - out[i - 1].x, out[i].y - out[i - 1].y);
      out[i].nx = -ty / tl; out[i].ny = tx / tl; out[i].s = s / T;
    }
    return out;
  }
  function wob(u, ph) { return 0.5 * Math.sin(u * 2.3 + ph) + 0.3 * Math.sin(u * 5.1 + ph * 1.7) + 0.2 * Math.sin(u * 9.7 + ph * 2.9); }
  // closed wobbly ribbon polygon around samples a..b, half-width hw
  function ribbon(path, sm, a, b, hw, T, ph, edge) {
    var i, L = [], R = [];
    a = Math.max(0, a); b = Math.min(sm.length - 1, b);
    for (i = a; i <= b; i++) {
      var q = sm[i], u = q.s, c = wob(u, ph + 9) * T * 0.025;
      var lw = hw * (1 + 0.11 * wob(u, ph)) + c, rw = hw * (1 + 0.11 * wob(u, ph + 4)) - c;
      L.push([q.x + q.nx * lw, q.y + q.ny * lw]); R.push([q.x - q.nx * rw, q.y - q.ny * rw]);
    }
    path.moveTo(L[0][0], L[0][1]);
    for (i = 1; i < L.length; i++) path.lineTo(L[i][0], L[i][1]);
    for (i = R.length - 1; i >= 0; i--) path.lineTo(R[i][0], R[i][1]);
    path.closePath();
    if (edge) {
      edge.moveTo(L[0][0], L[0][1]); for (i = 1; i < L.length; i++) edge.lineTo(L[i][0], L[i][1]);
      edge.moveTo(R[0][0], R[0][1]); for (i = 1; i < R.length; i++) edge.lineTo(R[i][0], R[i][1]);
    }
  }
  function polyPath(sm, off) {
    var p = new Path2D();
    sm.forEach(function (q, i) { var x = q.x + q.nx * (off || 0), y = q.y + q.ny * (off || 0); if (i) p.lineTo(x, y); else p.moveTo(x, y); });
    return p;
  }
  function blobPath(g, x, y, rx, ry, rot, rnd) {
    var n = 9, i, pts = [];
    for (i = 0; i < n; i++) { var a = i / n * 6.283, k = 0.86 + rnd() * 0.28; pts.push([Math.cos(a) * rx * k, Math.sin(a) * ry * k]); }
    g.save(); g.translate(x, y); g.rotate(rot); g.beginPath();
    var mx = (pts[0][0] + pts[n - 1][0]) / 2, my = (pts[0][1] + pts[n - 1][1]) / 2; g.moveTo(mx, my);
    for (i = 0; i < n; i++) { var p = pts[i], q = pts[(i + 1) % n]; g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
    g.closePath(); g.restore();
  }
  function stone(g, x, y, r, rnd, cols) {
    var rot = rnd() * 3.14, asp = 0.68 + rnd() * 0.3, rx = r, ry = r * asp;
    var base = mix(cols[(rnd() * cols.length) | 0], cols[(rnd() * cols.length) | 0], rnd()), sh = rnd() * 0.14 - 0.05;
    var col = [Math.round(base[0] * (1 + sh)), Math.round(base[1] * (1 + sh)), Math.round(base[2] * (1 + sh))];
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(18,20,44,0.5)'; blobPath(g, r * 0.12, r * 0.2, rx * 1.04, ry * 1.04, rot, mulberry((rnd() * 1e9) | 0)); g.fill();
    var sd = (rnd() * 1e9) | 0;
    g.fillStyle = rgba(col, 1); blobPath(g, 0, 0, rx, ry, rot, mulberry(sd)); g.fill();
    g.save(); g.clip();
    var lg = g.createLinearGradient(-rx * 0.6, -ry * 0.8, rx * 0.5, ry * 0.9);
    lg.addColorStop(0, 'rgba(235,240,255,0.30)'); lg.addColorStop(0.55, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(14,16,40,0.28)');
    g.fillStyle = lg; g.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3);
    g.restore();
    g.restore();
  }
  function bush(g, x, y, r, pal, rnd, kelp) {
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(8,24,18,0.3)'; g.beginPath(); g.ellipse(r * 0.1, r * 0.6, r * 1.15, r * 0.4, 0, 0, 6.283); g.fill();
    var cols = [mix(pal.grassLo, pal.grass, 0.4), mix(pal.grassLo, pal.grass, 0.15), mix(pal.grass, pal.grassHi, 0.2)];
    for (var i = 0; i < 4; i++) {
      var a = i * 1.57 + rnd() * 1.2, d = i ? r * 0.55 : 0, rr = r * (i ? 0.55 + rnd() * 0.2 : 0.8);
      g.fillStyle = rgba(cols[i % 3], 0.95); g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d * 0.7 - r * 0.2, rr, 0, 6.283); g.fill();
    }
    g.fillStyle = rgba(pal.grassHi, 0.35); g.beginPath(); g.arc(-r * 0.25, -r * 0.55, r * 0.35, 0, 6.283); g.fill();
    if (kelp && rnd() < 0.6) glowDot(g, r * 0.2, -r * 0.3, r * 3);
    g.restore();
  }
  function reeds(g, x, y, h, pal, rnd, kelp) {
    g.lineCap = 'round';
    for (var i = 0; i < 5; i++) {
      var dx = (i - 2) * h * 0.16 + (rnd() - 0.5) * h * 0.1, hh = h * (0.7 + rnd() * 0.5), lean = (rnd() - 0.5) * h * 0.5;
      g.strokeStyle = rgba(mix(pal.grassLo, pal.grass, rnd() * 0.5), 0.85); g.lineWidth = Math.max(1, h * 0.07);
      g.beginPath(); g.moveTo(x + dx, y); g.quadraticCurveTo(x + dx + lean * 0.3, y - hh * 0.5, x + dx + lean, y - hh); g.stroke();
      if (i === 1 || i === 3) { g.strokeStyle = kelp ? 'rgba(120,230,200,0.8)' : 'rgba(120,84,52,0.85)'; g.lineWidth = Math.max(1.4, h * 0.13); g.beginPath(); g.moveTo(x + dx + lean * 0.8, y - hh * 0.8); g.lineTo(x + dx + lean, y - hh * 1.08); g.stroke(); }
    }
  }
  // ---------- boardwalks ----------
  function rrPath(p, x0, y0, x1, y1, tl, tr, br, bl) {
    p.moveTo(x0 + tl, y0); p.lineTo(x1 - tr, y0); if (tr) p.arcTo(x1, y0, x1, y0 + tr, tr);
    p.lineTo(x1, y1 - br); if (br) p.arcTo(x1, y1, x1 - br, y1, br);
    p.lineTo(x0 + bl, y1); if (bl) p.arcTo(x0, y1, x0, y1 - bl, bl);
    p.lineTo(x0, y0 + tl); if (tl) p.arcTo(x0, y0, x0 + tl, y0, tl); p.closePath();
  }
  // a dock cell on its own, or at the end of a pier: a small moored jetty platform on round piles. [left, right, up, down] = sides joined to more deck.
  function jetty(g, c, r, joins, T, dpr, tones, rnd, water) {
    var x = c * T, y = r * T, i, k;
    var x0 = x + T * (joins[0] ? -0.03 : 0.07 + rnd() * 0.03), x1 = x + T * (joins[1] ? 1.03 : 0.93 - rnd() * 0.03);
    var y0 = y + T * (joins[2] ? -0.03 : 0.17 + rnd() * 0.03), y1 = y + T * (joins[3] ? 1.03 : 0.77 + rnd() * 0.03);
    var vert = joins[2] || joins[3] || (!joins[0] && !joins[1] && rnd() < 0.5), tilt = (joins[0] || joins[1] || joins[2] || joins[3]) ? 0 : (rnd() - 0.5) * 0.12;
    var pr = T * 0.085, piles = [];
    if (!joins[0]) { if (!joins[2]) piles.push([x0 + pr * 0.6, y0 + pr * 0.5]); if (!joins[3]) piles.push([x0 + pr * 0.6, y1 - pr * 0.6]); }
    if (!joins[1]) { if (!joins[2]) piles.push([x1 - pr * 0.6, y0 + pr * 0.5]); if (!joins[3]) piles.push([x1 - pr * 0.6, y1 - pr * 0.6]); }
    function turn() { g.translate(x + T / 2, y + T / 2); g.rotate(tilt); g.translate(-x - T / 2, -y - T / 2); }
    g.save(); g.clip(water, 'evenodd'); turn(); // what stands under the deck only shows over water
    // soft shadow and broken reflection on the water
    var sg = g.createRadialGradient(x + T / 2, y1 + T * 0.04, T * 0.1, x + T / 2, y1 + T * 0.04, T * 0.56);
    sg.addColorStop(0, 'rgba(3,8,26,0.62)'); sg.addColorStop(1, 'rgba(3,8,26,0)');
    g.fillStyle = sg; g.fillRect(x - T * 0.1, y1 - T * 0.5, T * 1.2, T * 0.9);
    g.fillStyle = 'rgba(190,140,90,0.2)';
    for (i = 0; i < 3; i++) g.fillRect(x0 + T * (0.06 + rnd() * 0.12), y1 + T * (0.15 + i * 0.055), (x1 - x0) * (0.4 + rnd() * 0.3), Math.max(1, T * 0.022));
    var front = piles.filter(function (p) { return p[1] > y + T / 2; });
    front.forEach(function (p) { // timber standing in the water, a foam collar where it breaks the surface
      var bot = y1 + T * 0.17;
      g.fillStyle = '#4a2e19'; g.fillRect(p[0] - pr, p[1], pr * 2, bot - p[1]);
      g.beginPath(); g.ellipse(p[0], bot, pr, pr * 0.45, 0, 0, 6.283); g.fill();
      g.fillStyle = '#8a5f38'; g.fillRect(p[0] - pr * 0.7, p[1], pr * 0.8, bot - p[1]);
      g.strokeStyle = 'rgba(232,248,255,0.7)'; g.lineWidth = Math.max(1, T * 0.03); g.beginPath(); g.ellipse(p[0], bot, pr * 1.35, pr * 0.6, 0, -0.5, 3.64); g.stroke();
      g.strokeStyle = 'rgba(210,240,255,0.22)'; g.lineWidth = Math.max(1, T * 0.022); g.beginPath(); g.ellipse(p[0], bot + T * 0.015, pr * 2.1, pr * 0.9, 0, 0, 3.14); g.stroke();
    });
    if (front.length > 1) { g.strokeStyle = '#3b2414'; g.lineWidth = Math.max(1.4, T * 0.04); g.beginPath(); g.moveTo(front[0][0], y1 + T * 0.03); g.lineTo(front[1][0], y1 + T * 0.13); g.stroke(); }
    g.restore();
    g.save(); turn();
    // side face of the deck, then the planks with ragged ends
    g.fillStyle = '#3a220f'; g.fillRect(x0 + T * 0.02, y1 - T * 0.06, x1 - x0 - T * 0.04, T * 0.13);
    g.fillStyle = 'rgba(150,100,56,0.55)'; g.fillRect(x0 + T * 0.03, y1, x1 - x0 - T * 0.06, T * 0.025);
    var len = vert ? y1 - y0 : x1 - x0, pos = 0, gap = Math.max(1, T * 0.018);
    g.fillStyle = '#4a2c16'; g.fillRect(x0 + T * 0.03, y0 + T * 0.02, x1 - x0 - T * 0.06, y1 - y0 - T * 0.04); // the bed under the planks
    while (pos < len - T * 0.04) {
      var w = Math.min(len - pos, T * (0.14 + rnd() * 0.07)); if (len - pos - w < T * 0.09) w = len - pos;
      var e0 = (vert ? joins[0] : joins[2]) ? 0 : (rnd() - 0.5) * T * 0.07, e1 = (vert ? joins[1] : joins[3]) ? 0 : (rnd() - 0.5) * T * 0.07;
      var px = vert ? x0 + e0 : x0 + pos, py = vert ? y0 + pos : y0 + e0, pw = vert ? x1 - x0 - e0 + e1 : w - gap, ph = vert ? w - gap : y1 - y0 - e0 + e1;
      var col = tones[(rnd() * tones.length) | 0], sh = 0.86 + rnd() * 0.26, rad = T * 0.035;
      var p2 = new Path2D(); rrPath(p2, px, py, px + pw, py + ph, rad, rad, rad, rad);
      g.fillStyle = rgba([Math.round(col[0] * sh), Math.round(col[1] * sh), Math.round(col[2] * sh)], 1); g.fill(p2);
      g.fillStyle = 'rgba(255,230,180,0.2)'; if (vert) g.fillRect(px + rad, py, pw - rad * 2, ph * 0.26); else g.fillRect(px, py + rad, pw * 0.26, ph - rad * 2);
      g.fillStyle = 'rgba(40,20,6,0.25)'; if (vert) g.fillRect(px + rad, py + ph * 0.8, pw - rad * 2, ph * 0.2); else g.fillRect(px + pw * 0.8, py + rad, pw * 0.2, ph - rad * 2);
      g.fillStyle = 'rgba(30,18,8,0.55)'; g.beginPath();
      var nr = Math.max(0.8, T * 0.015), ins = T * 0.07;
      g.arc(vert ? px + ins : px + pw / 2, vert ? py + ph / 2 : py + ins, nr, 0, 6.283); g.arc(vert ? px + pw - ins : px + pw / 2, vert ? py + ph / 2 : py + ph - ins, nr, 0, 6.283); g.fill();
      pos += w;
    }
    // pile heads standing proud of the deck
    piles.forEach(function (p) {
      var hy = p[1] - T * 0.09;
      g.fillStyle = 'rgba(20,10,4,0.45)'; g.beginPath(); g.ellipse(p[0] + pr * 0.5, p[1] + pr * 0.4, pr * 1.2, pr * 0.6, 0, 0, 6.283); g.fill();
      g.fillStyle = '#3c2413'; g.fillRect(p[0] - pr, hy, pr * 2, p[1] - hy); g.beginPath(); g.ellipse(p[0], p[1], pr, pr * 0.55, 0, 0, 6.283); g.fill();
      g.fillStyle = '#7a5230'; g.fillRect(p[0] - pr * 0.65, hy, pr * 0.7, p[1] - hy);
      g.fillStyle = '#b98a54'; g.beginPath(); g.ellipse(p[0], hy, pr, pr * 0.62, 0, 0, 6.283); g.fill();
      g.strokeStyle = 'rgba(60,34,14,0.6)'; g.lineWidth = Math.max(0.8, T * 0.012); g.beginPath(); g.ellipse(p[0], hy, pr * 0.5, pr * 0.3, 0, 0, 6.283); g.stroke();
    });
    // some carry a mooring rope or an iron ring
    var kind = rnd();
    g.lineCap = 'round';
    if (kind < 0.4 && piles.length) {
      var p = piles[(rnd() * piles.length) | 0], dir = p[0] < x + T / 2 ? -1 : 1;
      g.strokeStyle = '#d9c08c'; g.lineWidth = Math.max(1, T * 0.03);
      for (k = 0; k < 2; k++) { g.beginPath(); g.ellipse(p[0], p[1] - T * (0.035 + k * 0.03), pr * 1.15, pr * 0.55, 0, 0, 6.283); g.stroke(); }
      g.beginPath(); g.moveTo(p[0] + dir * pr, p[1] - T * 0.03); g.quadraticCurveTo(p[0] + dir * T * 0.16, p[1] + T * 0.06, p[0] + dir * T * 0.12, p[1] + T * 0.22); g.stroke();
    } else if (kind < 0.7) {
      var rx = rnd() < 0.5 ? x0 + T * 0.19 : x1 - T * 0.19, ry = y1 - T * 0.09;
      g.strokeStyle = '#2b2f48'; g.lineWidth = Math.max(1.2, T * 0.028); g.beginPath(); g.ellipse(rx, ry, T * 0.055, T * 0.035, 0, 0, 6.283); g.stroke();
      g.strokeStyle = 'rgba(205,218,245,0.7)'; g.lineWidth = Math.max(0.8, T * 0.012); g.beginPath(); g.ellipse(rx, ry - T * 0.006, T * 0.055, T * 0.035, 0, 3.4, 5.6); g.stroke();
    }
    g.restore();
  }
  function drawBoardwalk(g, cells, K, T, dpr, COLS, ROWS, isLand, seed, kelp, X, Y, water) {
    var set = {}; cells.forEach(function (q) { set[q[1] * COLS + q[0]] = true; });
    function isd(c, r) { return c < 0 || r < 0 || c >= COLS || r >= ROWS || !!set[r * COLS + c]; }
    function conn(c, r) { return isd(c, r) || isLand(c, r); }
    var tones = kelp ? [[120, 96, 66], [138, 108, 72], [104, 84, 62], [150, 120, 82]] : [[190, 138, 82], [208, 156, 96], [170, 120, 72], [198, 148, 90], [222, 174, 112]];
    var ends = [];
    cells = cells.filter(function (q) {
      var c = q[0], r = q[1], joins = [conn(c - 1, r), conn(c + 1, r), conn(c, r - 1), conn(c, r + 1)];
      var moored = set[r * COLS + c - 1] || set[r * COLS + c + 1] || set[(r - 1) * COLS + c] || set[(r + 1) * COLS + c]; // part of a longer pier
      if (moored && joins[0] + joins[1] + joins[2] + joins[3] > 1) return true;
      ends.push([c, r, joins]); return false;
    });
    var body = new Path2D(), items = [];
    cells.forEach(function (q) {
      var c = q[0], r = q[1], vert = isd(c, r - 1) || isd(c, r + 1);
      if (!vert && !(isd(c - 1, r) || isd(c + 1, r))) vert = !(isLand(c - 1, r) || isLand(c + 1, r));
      var inset = T * 0.11, x0 = c * T, y0 = r * T, x1 = x0 + T, y1 = y0 + T, ov = T * 0.03, rad = T * 0.3;
      if (vert) {
        var u = conn(c, r - 1), d = conn(c, r + 1);
        rrPath(body, x0 + inset, y0 - (u ? ov : 0), x1 - inset, y1 + (d ? ov : 0), u ? 0 : rad, u ? 0 : rad, d ? 0 : rad, d ? 0 : rad);
      } else {
        var lf = conn(c - 1, r), rt = conn(c + 1, r);
        rrPath(body, x0 - (lf ? ov : 0), y0 + inset, x1 + (rt ? ov : 0), y1 - inset, lf ? 0 : rad, rt ? 0 : rad, rt ? 0 : rad, lf ? 0 : rad);
      }
      items.push({ c: c, r: r, vert: vert, inset: inset });
    });
    function platforms() { ends.forEach(function (q) { jetty(g, q[0], q[1], q[2], T, dpr, tones, mulberry((hash3(seed + 61, q[0] - X, q[1] - Y) * 4294967296) | 0), water); }); }
    // shadow on the water
    g.save(); g.clip(water, 'evenodd'); g.shadowColor = 'rgba(3,8,26,0.7)'; g.shadowBlur = T * 0.26 * dpr; g.shadowOffsetY = T * 0.09 * dpr; g.fillStyle = '#2a170c'; g.fill(body); g.restore();
    g.fillStyle = '#3a2010'; g.fill(body);
    g.save(); g.clip(body);
    items.forEach(function (it) {
      var x0 = it.c * T, y0 = it.r * T, pw = T / 5.2, n = 8, k, rnd = mulberry((hash3(seed + 3, it.c - X, it.r - Y) * 4294967296) | 0);
      for (k = -1; k < n; k++) {
        var gk = it.vert ? Math.floor((y0 - Y * T + k * pw) / pw + 0.0) : Math.floor((x0 - X * T + k * pw) / pw);
        var h = hash3(seed + 8, gk, it.vert ? it.c - X : it.r - Y), col = mix(tones[(h * tones.length) | 0], tones[((h * 7.3) % 1 * tones.length) | 0], 0.5);
        var a = (it.vert ? y0 : x0) + k * pw, sh = 0.88 + hash3(seed + 4, gk, 1) * 0.24, cc2 = [Math.round(col[0] * sh), Math.round(col[1] * sh), Math.round(col[2] * sh)];
        var gap = Math.max(1.2, T * 0.03);
        g.fillStyle = rgba(cc2, 1);
        var px = it.vert ? x0 + it.inset - 2 : a + gap / 2, py = it.vert ? a + gap / 2 : y0 + it.inset - 2, pwid = it.vert ? T - it.inset * 2 + 4 : pw - gap, phei = it.vert ? pw - gap : T - it.inset * 2 + 4;
        g.fillRect(px, py, pwid, phei);
        // top light + grain
        g.fillStyle = 'rgba(255,230,180,0.16)'; if (it.vert) g.fillRect(px, py, pwid, phei * 0.3); else g.fillRect(px, py, pwid * 0.3, phei);
        g.fillStyle = 'rgba(40,20,6,0.28)'; if (it.vert) g.fillRect(px, py + phei * 0.82, pwid, phei * 0.18); else g.fillRect(px + pwid * 0.82, py, pwid * 0.18, phei);
        g.strokeStyle = 'rgba(60,34,12,0.22)'; g.lineWidth = Math.max(0.8, T * 0.01); g.beginPath();
        if (it.vert) { var gy = py + phei * (0.4 + rnd() * 0.3); g.moveTo(px + pwid * 0.15, gy); g.lineTo(px + pwid * (0.4 + rnd() * 0.5), gy); }
        else { var gx = px + pwid * (0.4 + rnd() * 0.3); g.moveTo(gx, py + phei * 0.15); g.lineTo(gx, py + phei * (0.4 + rnd() * 0.5)); }
        g.stroke();
        // nails
        g.fillStyle = 'rgba(30,18,8,0.5)';
        var nr = Math.max(0.8, T * 0.014);
        if (it.vert) { g.beginPath(); g.arc(px + T * 0.06, py + phei / 2, nr, 0, 6.283); g.arc(px + pwid - T * 0.06, py + phei / 2, nr, 0, 6.283); g.fill(); }
        else { g.beginPath(); g.arc(px + pwid / 2, py + T * 0.06, nr, 0, 6.283); g.arc(px + pwid / 2, py + phei - T * 0.06, nr, 0, 6.283); g.fill(); }
      }
    });
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(36,18,6,0.5)'; g.lineWidth = T * 0.04; g.stroke(body);
    g.strokeStyle = 'rgba(255,225,170,0.22)'; g.lineWidth = T * 0.025; g.save(); g.translate(0, -T * 0.015); g.stroke(body); g.restore();
    g.restore();
    // posts and rope on the water-facing sides
    items.forEach(function (it) {
      var x0 = it.c * T, y0 = it.r * T, i, sd;
      for (sd = 0; sd < 2; sd++) {
        var nbW = it.vert ? (sd ? isd(it.c + 1, it.r) || isLand(it.c + 1, it.r) : isd(it.c - 1, it.r) || isLand(it.c - 1, it.r)) : (sd ? isd(it.c, it.r + 1) || isLand(it.c, it.r + 1) : isd(it.c, it.r - 1) || isLand(it.c, it.r - 1));
        if (nbW) continue;
        var pts = [];
        for (i = 0; i < 2; i++) {
          var t = i ? 0.82 : 0.18;
          if (it.vert) pts.push([sd ? x0 + T - it.inset + T * 0.01 : x0 + it.inset - T * 0.01, y0 + t * T]);
          else pts.push([x0 + t * T, sd ? y0 + T - it.inset + T * 0.01 : y0 + it.inset - T * 0.01]);
        }
        g.strokeStyle = 'rgba(214,190,140,0.85)'; g.lineWidth = Math.max(1, T * 0.022); g.lineCap = 'round';
        g.beginPath(); g.moveTo(pts[0][0], pts[0][1] - T * 0.07);
        g.quadraticCurveTo((pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2 + T * 0.03, pts[1][0], pts[1][1] - T * 0.07); g.stroke();
        pts.forEach(function (p) {
          g.fillStyle = 'rgba(4,10,30,0.4)'; g.beginPath(); g.ellipse(p[0] + T * 0.015, p[1] + T * 0.03, T * 0.06, T * 0.03, 0, 0, 6.283); g.fill();
          g.fillStyle = '#5a3a1c'; g.beginPath(); g.arc(p[0], p[1], T * 0.052, 0, 6.283); g.fill();
          g.fillStyle = '#a97a46'; g.beginPath(); g.arc(p[0] - T * 0.012, p[1] - T * 0.014, T * 0.03, 0, 6.283); g.fill();
        });
      }
    });
    platforms();
  }

  // ---------- small decorations ----------
  function tuft(g, x, y, h, rnd, pal, a) {
    g.lineCap = 'round'; g.lineWidth = Math.max(1, h * 0.22);
    var n = 3 + ((rnd() * 2) | 0);
    g.strokeStyle = rgba(pal.grassLo, 0.55 * a); g.beginPath();
    for (var i = 0; i < n; i++) { var dx = (i - (n - 1) / 2) * h * 0.32, lean = dx * 0.9 + (rnd() - 0.5) * h * 0.3; g.moveTo(x + dx * 0.4, y); g.quadraticCurveTo(x + dx * 0.8, y - h * 0.5, x + lean, y - h * (0.8 + rnd() * 0.3)); }
    g.stroke();
    g.strokeStyle = rgba(pal.grassHi, 0.4 * a); g.beginPath();
    g.moveTo(x - h * 0.06, y); g.quadraticCurveTo(x, y - h * 0.4, x + h * 0.12, y - h * 0.8); g.stroke();
  }
  function flower(g, x, y, T, r1, r2) {
    var cols = ['#FFF0CC', '#FFB199', '#FFE7A3', '#E6DDFF'], col = cols[(r1 * cols.length) | 0], r = T * 0.022;
    g.fillStyle = col; g.globalAlpha = 0.75;
    for (var i = 0; i < 4; i++) { var a = i * 1.571 + r2 * 3; g.beginPath(); g.arc(x + Math.cos(a) * r * 1.1, y + Math.sin(a) * r * 1.1, r, 0, 6.283); g.fill(); }
    g.fillStyle = '#FFD98A'; g.beginPath(); g.arc(x, y, r * 0.8, 0, 6.283); g.fill(); g.globalAlpha = 1;
  }
  function glowDot(g, x, y, T) {
    var gr = g.createRadialGradient(x, y, 0, x, y, T * 0.07);
    gr.addColorStop(0, 'rgba(190,255,230,0.7)'); gr.addColorStop(1, 'rgba(190,255,230,0)');
    g.fillStyle = gr; g.fillRect(x - T * 0.07, y - T * 0.07, T * 0.14, T * 0.14);
  }
  function pebble(g, x, y, r, a) {
    g.globalAlpha = 0.55 * a; g.fillStyle = 'rgba(40,28,14,0.5)'; g.beginPath(); g.ellipse(x + r * 0.2, y + r * 0.45, r * 1.1, r * 0.6, 0, 0, 6.283); g.fill();
    g.globalAlpha = 0.6 * a; g.fillStyle = '#9C8666'; g.beginPath(); g.ellipse(x, y, r * 1.1, r * 0.75, 0, 0, 6.283); g.fill();
    g.globalAlpha = 0.5 * a; g.fillStyle = '#E8D8B8'; g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.25, r * 0.4, r * 0.25, 0, 0, 6.283); g.fill();
    g.globalAlpha = 1;
  }
  function shell(g, x, y, T, rot, a) {
    var r = T * 0.035; g.save(); g.translate(x, y); g.rotate(rot * 6.28); g.globalAlpha = 0.7 * a;
    g.fillStyle = '#FFE9D6'; g.beginPath(); g.moveTo(0, r * 0.9); g.quadraticCurveTo(-r * 1.3, -r * 0.2, -r * 0.4, -r); g.quadraticCurveTo(0, -r * 1.3, r * 0.4, -r); g.quadraticCurveTo(r * 1.3, -r * 0.2, 0, r * 0.9); g.fill();
    g.strokeStyle = 'rgba(220,130,110,0.55)'; g.lineWidth = Math.max(0.8, T * 0.01); g.beginPath();
    g.moveTo(0, r * 0.8); g.lineTo(0, -r * 0.9); g.moveTo(0, r * 0.7); g.lineTo(-r * 0.7, -r * 0.5); g.moveTo(0, r * 0.7); g.lineTo(r * 0.7, -r * 0.5); g.stroke();
    g.restore();
  }
  function wood(g, x, y, T, rot) {
    g.save(); g.translate(x, y); g.rotate((rot - 0.5) * 1.2); g.globalAlpha = 0.65;
    g.fillStyle = 'rgba(40,24,10,0.35)'; g.fillRect(-T * 0.11, T * 0.015, T * 0.22, T * 0.04);
    g.fillStyle = '#8B6338'; var w = T * 0.22, h = T * 0.04, r = h / 2;
    g.beginPath(); g.moveTo(-w / 2 + r, -h / 2); g.lineTo(w / 2 - r, -h / 2); g.arc(w / 2 - r, 0, r, -1.571, 1.571); g.lineTo(-w / 2 + r, h / 2); g.arc(-w / 2 + r, 0, r, 1.571, 4.712); g.fill();
    g.fillStyle = '#C79A64'; g.fillRect(-w * 0.3, -h * 0.4, w * 0.4, h * 0.3);
    g.restore();
  }
  function crack(g, x, y, T, rot) {
    g.save(); g.translate(x, y); g.rotate(rot * 6.28); g.lineCap = 'round'; g.lineJoin = 'round';
    var pts = [[0, 0], [T * 0.1, -T * 0.04], [T * 0.17, T * 0.03], [T * 0.27, -T * 0.02]], br = [[T * 0.1, -T * 0.04], [T * 0.14, -T * 0.13]];
    g.strokeStyle = 'rgba(70,120,170,0.35)'; g.lineWidth = Math.max(1.2, T * 0.025);
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.moveTo(br[0][0], br[0][1]); g.lineTo(br[1][0], br[1][1]); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = Math.max(0.8, T * 0.012); g.translate(0, -T * 0.012);
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.stroke();
    g.restore();
  }
  function glint(g, x, y, r, a) {
    g.fillStyle = 'rgba(255,255,255,' + a + ')'; g.beginPath();
    g.moveTo(x, y - r * 2); g.quadraticCurveTo(x, y, x + r * 2, y); g.quadraticCurveTo(x, y, x, y + r * 2); g.quadraticCurveTo(x, y, x - r * 2, y); g.quadraticCurveTo(x, y, x, y - r * 2); g.fill();
  }

  var probe = null; // is this spot (css px of the painted area) water in this layer, by the painted shoreline?
  function water(layer, x, y) { probe = probe || mkc(1, 1).getContext('2d'); return !probe.isPointInPath(layer.land, x, y); }

  // ---------- public API ----------
  T_.invalidate = function () { cache = null; };
  // the same in board tiles, for the current tide (or the one asked for, while the water is on the move)
  T_.wet = function (x, y, tide) {
    var v = cache && cache.view; if (!v) return false;
    var layer = (tide || root.App && root.App.G && root.App.G.tide) === 'high' && cache.high || cache.low;
    var seen = layer.wet || (layer.wet = {}), i = Math.round(x * 8), j = Math.round(y * 8), k = i + ',' + j; // asked every frame: remember it by eighths of a tile
    return k in seen ? seen[k] : (seen[k] = water(layer, (i / 8 + v.X) * v.T, (j / 8 + v.Y) * v.T));
  };

  function later(C) { setTimeout(function () { if (cache !== C) return; if (root.requestIdleCallback) root.requestIdleCallback(function () { if (cache === C) C.addHigh(); }, { timeout: 2000 }); else C.addHigh(); }, 1500); }
  // the painted area in cells: the board plus `pad` cells on each side; null before the first build
  T_.view = function () { return cache && cache.view; };
  // The high-tide picture in two parts for the sweep: `sand` is the beach as it will be under water (the waterline uncovers
  // it), `rest` is everything else (it just fades over, so no straight cut ever shows in open water). Made once and kept (building
  // them again at a tide turn costs a visible hitch), one part a call so it can be done in quiet frames. True once both are there.
  function stepParts(C, T, dpr) {
    var P = C.parts || (C.parts = {}), k = 0.25, w = C.bw * k, h = C.bh * k;
    if (P.rest) return true;
    var beach = mkc(w, h), m = beach.getContext('2d'), mask = beach, how = 'destination-out';
    m.scale(k, k); m.fill(C.low.land); m.globalCompositeOperation = 'destination-out'; m.fill(C.high.land);
    if (!P.sand) { // the beach a little wider, so the two parts overlap
      var n = (mask = mkc(w, h)).getContext('2d'), o = T * 0.18 * k; how = 'destination-in';
      [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].forEach(function (d) { n.drawImage(beach, d[0] * o, d[1] * o); });
    }
    var c = mkc(C.bw * dpr, C.bh * dpr), g = c.getContext('2d');
    g.drawImage(C.high.base, 0, 0); g.globalCompositeOperation = how; g.drawImage(mask, 0, 0, c.width, c.height);
    try { g.getImageData(0, 0, 1, 1); } catch (e) { /* optional */ } // painted now, inside this frame
    P[P.sand ? 'rest' : 'sand'] = c;
    return !!P.rest;
  }
  T_.draw = function (ctx, G, now, env) {
    var L = env.L, anim = G.tideAnim || 0, pad = L.pad;
    var key = env.LC.curMap() + '|' + L.T + '|' + L.dpr + '|' + (env.spr['tile-path'] ? 1 : 0) + (env.spr['tile-rock'] ? 1 : 0) + '|' + pad.l + ',' + pad.r + ',' + pad.t + ',' + pad.b;
    if (!cache || cache.key !== key) { var ext = extend(env, pad); ext.key = key; cache = build(ext); cache.view = { MAP: ext.LC.MAP, X: ext.X, Y: ext.Y, cols: ext.COLS, T: L.T }; cache.age = 0;
      cache.view.lanes = {}; ['low', 'high'].forEach(function (n) { // each tide's road as it is drawn, round corners and all, carried off the board: in board pixels
        cache.view.lanes[n] = routeSamples(ext.LC.ROUTE[n].pts, L.T).map(function (q) { return { x: q.x - ext.X * L.T, y: q.y - ext.Y * L.T, s: q.s }; });
      }); }
    var sw0 = env.sweep; // the tide is sweeping across: render.js gives the waterline
    if (!cache.high) { if (anim > 0 || G.tide === 'high' || sw0) cache.addHigh(); else if (++cache.age > 24) cache.stepHigh(1); } // the high-tide painting comes in pieces once the board has been up a while
    // while the tide sweeps across: `flood` follows the waterline, `sea` is how much of the high-tide picture is in elsewhere
    var flood = sw0 ? (sw0.to === 'high' ? sw0.p : 1 - sw0.p) : Math.max(0, Math.min(1, anim)), sea = sw0 ? sw0.sea : flood;
    var C = cache, T = L.T, ox = -pad.l * T, oy = -pad.t * T, bw = C.bw, bh = C.bh, rm = !!(root.App && root.App.ui && root.App.ui.reduceMotion);
    if (sw0) while (!stepParts(C, T, L.dpr));
    else if (C.high && !(C.parts && C.parts.rest) && ++C.age > 40 && (G.tide === 'high' || env.LC.tideTurnsIn(G) !== null)) stepParts(C, T, L.dpr); // on a night with a tide to come
    ctx.save(); ctx.translate(ox, oy);
    if (sw0 || anim < 0.999) ctx.drawImage(C.low.base, 0, 0, bw, bh);
    if (sea > 0.001) { ctx.globalAlpha = sea; ctx.drawImage(sw0 ? C.parts.rest : C.high.base, 0, 0, bw, bh); ctx.globalAlpha = 1; }
    // breathing foam + drifting wave highlights: two pre-drawn overlays per tide that cross-fade and drift in opposite directions
    var t = rm ? 0 : now, br = 0.5 + 0.5 * Math.sin(t * 0.9), aA = 0.55 + 0.45 * br, aB = 0.35 + 0.65 * (1 - br);
    var wl = 1 - flood, wh = flood, sw = Math.sin(t * 0.45), dx = Math.round(sw * T * 0.07 * L.dpr) / L.dpr, dy = Math.round(sw * T * 0.02 * L.dpr) / L.dpr;
    function foam(layer, k) { if (k <= 0.01) return; ctx.globalAlpha = aA * k; ctx.drawImage(layer.ovA, dx, 0, bw, layer.fh); ctx.globalAlpha = aB * k; ctx.drawImage(layer.ovB, -dx, dy, bw, layer.fh); ctx.globalAlpha = 1; }
    function deck(k, a) { if (k && a > 0.001) { ctx.globalAlpha = a; ctx.drawImage(k.cv, k.x, k.y, k.w, k.h); ctx.globalAlpha = 1; } }
    foam(C.low, wl);
    if (!sw0 && C.high) foam(C.high, wh);
    deck(C.low.deck, sea < 0.999 ? 1 : 0); if (C.high) deck(C.high.deck, sea);
    if (sw0) { // the flooded beach, cut off at the waterline
      var wdt = 0.25, n = Math.ceil((bw / T) / wdt), ys = [];
      for (var si = 0; si <= n; si++) ys.push(Math.max(0, Math.min(bh, (sw0.front(si * wdt - pad.l + (ctx.rectClipOnly ? wdt / 2 : 0)) + pad.t) * T)));
      var flooded = function () { ctx.drawImage(C.parts.sand, 0, 0, bw, bh); foam(C.high, sea); };
      if (!ctx.rectClipOnly) { // one clip along the whole waterline and one draw: no seams, and cheap
        ctx.save(); ctx.beginPath(); ctx.moveTo(0, 0); for (si = 0; si <= n; si++) ctx.lineTo(si * wdt * T, ys[si]); ctx.lineTo(n * wdt * T, 0); ctx.closePath(); ctx.clip(); flooded(); ctx.restore();
      } else { // WebGL only cuts rectangles: upright strips, neighbours of one height joined (all of them, once the water is past the bottom)
        for (var from = 0, k = 1; k <= n; k++) {
          if (k < n && ys[k] === ys[from]) continue;
          if (ys[from] > 0) { ctx.save(); ctx.beginPath(); ctx.rect(from * wdt * T, 0, (k - from) * wdt * T, ys[from]); ctx.clip(); flooded(); ctx.restore(); }
          from = k;
        }
      }
    }
    // sparkles
    ctx.fillStyle = '#FFFFFF';
    var gl = C.glints, s = Math.max(1.2, T * 0.04), i;
    for (i = 0; i < gl.length; i++) {
      var q = gl[i], tw = 0.5 + 0.5 * Math.sin(t * q.sp + q.ph); if (tw < 0.6) continue;
      var dry = sw0 && !q.low && (q.y / T - pad.t) > sw0.front(q.x / T - pad.l); // the water has not got there yet
      var a = (tw - 0.6) * 1.1 * ((q.low ? wl : 0) + (q.high && !dry ? wh : 0));
      if (a <= 0) continue;
      ctx.globalAlpha = Math.min(1, a);
      ctx.fillRect(q.x - s / 2, q.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1; ctx.restore();
  };

  // the Ice Pier under snow, for its painting (the battle board keeps its own greens)
  var FROST = {};
  Object.keys(PAL.ice).forEach(function (k) { FROST[k] = PAL.ice[k]; });
  FROST.grass = [150, 184, 206]; FROST.grassHi = [222, 238, 250]; FROST.grassLo = [70, 108, 140]; FROST.wetG = [52, 90, 128]; FROST.snow = true;

  // ---------- still paintings (the coast maps on the night select) ----------
  // A one-off painting of any map in the battle board's own style, without touching the board's cache. `rows` is a grid of the
  // same letters as LC.MAPS (covering at least w x h css px at tile size T), `route` is a dense curve of {x, y} in tiles that
  // the road follows. Road over water becomes a curved plank walk. Returns a canvas of w x h at `dpr`.
  T_.paint = function (o) {
    var P = T_.paintSteps(o);
    P.jobs.forEach(function (f) { f(); });
    return P.canvas;
  };
  // The same painting as a row of jobs: run them all, in order, and `canvas` is done. With `staged` each job also forces its
  // drawing out to pixels, so none of the cost piles up for later.
  T_.paintSteps = function (o) {
    var T = o.T, dpr = o.dpr, rows = o.rows, COLS = rows[0].length, ROWS = rows.length, cells = {}, pts = o.route.slice();
    pts.smooth = true;
    pts.forEach(function (p) { // every cell the road's width touches is paved
      [-0.45, 0, 0.45].forEach(function (dx) {
        [-0.45, 0, 0.45].forEach(function (dy) { var c = Math.floor(p.x + dx), r = Math.floor(p.y + dy); if (c >= 0 && r >= 0 && c < COLS && r < ROWS) cells[r * COLS + c] = true; });
      });
    });
    var lc = { MAP: rows, curMap: function () { return o.map; }, ROUTE: { low: { pts: pts, cells: cells }, high: { pts: [{ x: -9, y: -9 }, { x: -8, y: -9 }], cells: {} } } };
    var art = build({ L: { T: T, dpr: dpr }, LC: lc, COLS: COLS, ROWS: ROWS, W0: COLS, H0: ROWS, X: 0, Y: 0, BW: COLS * T, BH: ROWS * T, spr: (root.LCArt && root.LCArt.spr) || {}, wild: true, still: true, staged: true, key: 'paint', pal: o.map === 'ice' ? FROST : null });
    var c = mkc(o.w * dpr, o.h * dpr), probe1 = null;
    function flush(cv) { // drawing is put off until the pixels are wanted: want one, by way of a scrap canvas
      if (!probe1) probe1 = mkc(1, 1).getContext('2d', { willReadFrequently: true });
      probe1.drawImage(cv, 0, 0, 1, 1, 0, 0, 1, 1); probe1.getImageData(0, 0, 1, 1);
    }
    var jobs = art.low.stages.map(function (f) { return function () { var cv = f(); if (o.staged && cv) flush(cv); }; });
    jobs.push(function () {
    var g = c.getContext('2d'), L = art.low.layer();
    g.scale(dpr, dpr);
    g.drawImage(L.base, 0, 0, art.bw, art.bh);
    g.globalAlpha = 0.75; g.drawImage(L.ovA, 0, 0, art.bw, L.fh); g.globalAlpha = 0.5; g.drawImage(L.ovB, 0, 0, art.bw, L.fh); g.globalAlpha = 1;
    if (L.deck) g.drawImage(L.deck.cv, L.deck.x, L.deck.y, L.deck.w, L.deck.h);
    footbridges(g, routeSamples(pts, T), T, function (x, y) { return water(L, x, y); });
    if (o.staged) flush(c);
    });
    return { jobs: jobs, canvas: c };
  };
  // the road where it crosses water: a low plank footbridge along the curve, as wide as the road, its ends narrowing and fading
  // into the road on each bank. Stretches of water with only a spit between them share one bridge.
  function footbridges(g, sm, T, wet) {
    var runs = [], i, j, TAPER = 0.55;
    for (i = 0; i < sm.length; i++) {
      if (!wet(sm[i].x, sm[i].y)) continue;
      for (j = i; j + 1 < sm.length && wet(sm[j + 1].x, sm[j + 1].y); j++);
      var last = runs[runs.length - 1];
      if (last && sm[i].s - sm[last[1]].s < 1.1) last[1] = j; else runs.push([i, j]);
      i = j;
    }
    runs.forEach(function (run) {
      if (sm[run[1]].s - sm[run[0]].s < 0.15) return;
      var s0 = sm[run[0]].s - TAPER, s1 = sm[run[1]].s + TAPER, a = run[0], b = run[1], k, q;
      while (a > 0 && sm[a].s > s0) a--;
      while (b < sm.length - 1 && sm[b].s < s1) b++;
      function ease(u) { return Math.max(0, Math.min(1, Math.min(u - s0, s1 - u) / (TAPER * 1.4))); } // 0 at the tips, 1 on the span
      function half(u) { return T * (0.2 + 0.09 * ease(u)); }
      function edge(side, grow, dy) { for (var n = 0; n <= b - a; n++) { var k2 = side > 0 ? a + n : b - n, p = sm[k2], h = (half(p.s) + grow) * side, x = p.x + p.nx * h, y = p.y + p.ny * h + dy; if (n || side < 0) g.lineTo(x, y); else g.moveTo(x, y); } }
      g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
      g.fillStyle = 'rgba(3,8,26,0.28)'; g.beginPath(); edge(1, 0, T * 0.11); edge(-1, 0, T * 0.11); g.fill();
      // the deck in short slices that fade out toward both tips, with fine seams between the planks
      function at(p, side) { return [p.x + p.nx * half(p.s) * side, p.y + p.ny * half(p.s) * side]; }
      var next = s0, n = 0;
      for (k = a; k < b; k++) {
        q = sm[k];
        var r = sm[k + 1], p0 = at(q, 1), p1 = at(r, 1), p2 = at(r, -1), p3 = at(q, -1), al = Math.min(1, 0.15 + ease(q.s + 0.05));
        if (q.s < s0 || q.s > s1) continue;
        if (q.s >= next) { next = q.s + 0.24; n++; }
        g.globalAlpha = al; g.fillStyle = ['#ad8a63', '#a48058', '#b5936b'][(hash3(9, n, 3) * 3) | 0]; g.strokeStyle = g.fillStyle; g.lineWidth = 0.6;
        g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.lineTo(p3[0], p3[1]); g.closePath(); g.fill(); g.stroke();
        if (next === q.s + 0.24) { g.strokeStyle = 'rgba(62,40,22,0.5)'; g.lineWidth = Math.max(1, T * 0.025); g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p3[0], p3[1]); g.stroke(); }
      }
      g.globalAlpha = 1;
      [-1, 1].forEach(function (side) { // a low kerb beam with a few short posts, only out over the water
        var on = false;
        g.strokeStyle = '#6a5038'; g.lineWidth = Math.max(1.2, T * 0.05); g.beginPath();
        for (k = a; k <= b; k++) {
          q = sm[k]; if (ease(q.s) < 0.6) continue;
          var x = q.x + q.nx * half(q.s) * side, y = q.y + q.ny * half(q.s) * side;
          if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true;
        }
        g.stroke();
        var at = s0 + TAPER;
        for (k = a; k <= b; k++) {
          q = sm[k]; if (q.s < at || q.s > s1 - TAPER) continue; at = q.s + 0.8;
          g.fillStyle = '#d3ae7e'; g.beginPath(); g.arc(q.x + q.nx * half(q.s) * side, q.y + q.ny * half(q.s) * side - T * 0.02, T * 0.04, 0, 6.283); g.fill();
        }
      });
      g.restore();
    });
  }

  root.LCTerrain = T_;
})(window);
