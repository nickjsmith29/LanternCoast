/* Lantern Coast - the scene on the map after a first win: the lantern lights, the boat sails home, the glow runs on and Pip
   walks to the next night. Nights 12 and 20 clear the fog off the next coast; night 28 brings everyone home.
   The map underneath is already the finished one. The scene lays the old picture and its own canvases over it, holds the
   lanterns, header and card back with classes and transforms, and undoes all of it at the end. Every frame is drawn from
   one time value, so UI.mapScene.seek(ms) can show any moment.

   From the unlock card's "Play Night N" (ctx.go) the same scene plays by itself: no card or buttons, the night's name once
   Pip is there, a soft veil, and ctx.go starts the battle under it. A tap goes straight there. */
(function (root) {
  'use strict';
  var performance = root.LCHold.clock, setTimeout = root.LCHold.after, clearTimeout = root.LCHold.clear; // stands still while the game can't be seen (hold.js)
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
  // ---------- sprites, painted once ----------
  var scrap = null;
  function flush(cv) { // have the drawing done now, not on the frame that first shows it
    if (!scrap) scrap = mk(1, 1).getContext('2d', { willReadFrequently: true });
    scrap.drawImage(cv, 0, 0, 1, 1, 0, 0, 1, 1); scrap.getImageData(0, 0, 1, 1);
    return cv;
  }
  function boatSprite(kit, sp, dpr) {
    var s = sp.size, cv = mk(s * 2.2 * dpr, s * 1.8 * dpr), c = cv.getContext('2d');
    c.scale(dpr, dpr); kit.boat(c, s * 1.1, s * 1.35, s, 1, sp.k); // bow to the right; mirrored as it turns
    c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(5,10,36,0.14)'; c.fillRect(0, 0, s * 2.2, s * 1.8); // the dusk the painted boats sit under
    return { cv: cv, w: s * 2.2, h: s * 1.8, ox: s * 1.1, oy: s * 1.35 };
  }

  // The lighthouse beam: a warm gold cone born at the lamp, soft at its sides, with a bright heart, dying away into a rounded
  // end. Two canvases: a gold wash laid over the picture, and the light itself, added on top with `screen`.
  var beams = {};
  function beamJobs(len) {
    len = Math.round(len);
    var tan = Math.tan(12 * Math.PI / 180), h = Math.ceil(2 * (5 + len * tan)), wash, core, a, b, A, B, jobs = [], N = 6;
    function open() {
      if (beams[len]) return false;
      if (!wash) { wash = mk(len, h); core = mk(len, h); a = wash.getContext('2d'); b = core.getContext('2d'); A = a.createImageData(len, h); B = b.createImageData(len, h); }
      return true;
    }
    function slice(x, x1) {
      var y;
      if (!open()) return;
      for (; x < x1; x++) {
        var half = 5 + (x + 0.5) * tan;
        for (y = 0; y < h; y++) {
          var dy = y + 0.5 - h / 2, q = Math.abs(dy) / half;
          if (q >= 1) continue;
          var r = Math.sqrt((x + 0.5) * (x + 0.5) + dy * dy) / len;
          if (r >= 1) continue;
          var far = Math.pow(1 - r * r, 1.3), soft = Math.pow(1 - q * q, 1.5), heart = Math.exp(-q * q / 0.07), i = (y * len + x) * 4;
          // gold laid on (so it stays gold over pale fog), deeper at the sides, pale at the heart
          A.data[i] = 255; A.data[i + 1] = 200 + 40 * heart; A.data[i + 2] = 80 + 94 * heart; A.data[i + 3] = 255 * Math.min(0.92, (0.62 * soft + 0.34 * heart) * far);
          B.data[i] = 255; B.data[i + 1] = 190 + 46 * heart; B.data[i + 2] = 70 + 90 * heart; B.data[i + 3] = 255 * (0.1 * soft + 0.34 * heart) * Math.pow(far, 0.7);
        }
      }
    }
    for (var k = 0; k < N; k++) (function (k) { jobs.push(function () { slice(Math.round(len * k / N), Math.round(len * (k + 1) / N)); }); })(k);
    jobs.push(function () {
      if (!open()) return;
      a.putImageData(A, 0, 0); b.putImageData(B, 0, 0); flush(wash); flush(core);
      [wash, core].forEach(function (cv, i) { cv.className = 'mx-beam' + (i ? ' core' : ''); cv.style.width = len + 'px'; cv.style.height = h + 'px'; });
      beams = {};
      beams[len] = { els: [wash, core], h: h, len: len };
    });
    return jobs;
  }
  function beamSprite(len) {
    len = Math.round(len);
    if (!beams[len]) beamJobs(len).forEach(function (f) { f(); });
    return beams[len];
  }

  // ---------- the fog: storybook cloud banks ----------
  // Scalloped billows with a navy ink line, two or three flat tones and a moonlit rim on the crowns. Three depths.
  var TONES = [
    { ink: '#162047', shade: '#3a447c', body: '#4c5895', light: '#6270ae', rim: '#8d9cd4' },
    { ink: '#111a3a', shade: '#545f9f', body: '#6e7cb9', light: '#8f9dd6', rim: '#c0cdfa' },
    { ink: '#0A1226', shade: '#737db9', body: '#95a0d6', light: '#bac4ee', rim: '#eef3ff' }];
  // billows as [x, y, radius] in units of the bank's width: a long low bank, a heaped one, two humps, a small round puff
  var SHAPES = [
    [[0.13, 0.30, 0.12], [0.27, 0.24, 0.17], [0.46, 0.19, 0.22], [0.66, 0.24, 0.17], [0.82, 0.285, 0.135], [0.91, 0.335, 0.085], [0.24, 0.345, 0.13], [0.42, 0.355, 0.15], [0.60, 0.35, 0.14], [0.76, 0.35, 0.12]],
    [[0.18, 0.40, 0.15], [0.34, 0.285, 0.20], [0.57, 0.225, 0.23], [0.76, 0.335, 0.17], [0.87, 0.43, 0.11], [0.30, 0.445, 0.17], [0.50, 0.46, 0.19], [0.69, 0.45, 0.16]],
    [[0.14, 0.355, 0.12], [0.30, 0.24, 0.21], [0.48, 0.31, 0.15], [0.68, 0.235, 0.20], [0.86, 0.345, 0.13], [0.27, 0.38, 0.15], [0.46, 0.395, 0.14], [0.64, 0.385, 0.16], [0.79, 0.395, 0.11]],
    [[0.24, 0.41, 0.20], [0.47, 0.28, 0.25], [0.72, 0.37, 0.20], [0.38, 0.45, 0.20], [0.60, 0.45, 0.21]]];
  function union(c, l, dx, dy) {
    c.beginPath();
    l.forEach(function (q) { c.moveTo(q.x + (dx || 0) + q.r, q.y + (dy || 0)); c.arc(q.x + (dx || 0), q.y + (dy || 0), q.r, 0, 6.2832); });
  }
  // the part of the bank that is left when a copy of it shifted by (dx, dy) is taken away: a crescent along one side
  function crescent(W, H, dpr, l, col, dx, dy) {
    var t = mk(W * dpr, H * dpr), g = t.getContext('2d');
    g.scale(dpr, dpr); g.fillStyle = col; union(g, l); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; union(g, l, dx, dy); g.fill();
    return t;
  }
  function billows(seed, w, kind) {
    var l = SHAPES[kind].map(function (q, i) { return { x: (q[0] + (rnd(seed * 13 + i) - 0.5) * 0.04) * w, y: (q[1] + (rnd(seed * 13 + i + 30) - 0.5) * 0.025) * w, r: q[2] * w * (0.9 + rnd(seed * 13 + i + 60) * 0.2) }; });
    if (rnd(seed + 5) < 0.5) l.forEach(function (q) { q.x = w - q.x; }); // some face the other way
    var pad = 6, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    l.forEach(function (q) { x0 = Math.min(x0, q.x - q.r); y0 = Math.min(y0, q.y - q.r); x1 = Math.max(x1, q.x + q.r); y1 = Math.max(y1, q.y + q.r); });
    l.forEach(function (q) { q.x += pad - x0; q.y += pad - y0; });
    return { l: l, w: Math.ceil(x1 - x0 + pad * 2), h: Math.ceil(y1 - y0 + pad * 2) };
  }
  function bankSprite(seed, w, kind, tone, dpr) {
    var T = TONES[tone], S = billows(seed, w, kind), l = S.l, W = S.w, H = S.h, u = Math.min(w, 260), lw = 2.3;
    var cv = mk(W * dpr, H * dpr), c = cv.getContext('2d');
    c.scale(dpr, dpr); c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = T.ink; c.lineWidth = lw * 2; union(c, l); c.stroke(); // the fill covers the inner half: one clean outline
    c.fillStyle = T.shade; union(c, l); c.fill();
    c.save(); union(c, l); c.clip();
    c.fillStyle = T.body; union(c, l, -u * 0.016, -u * 0.06); c.fill();
    // billows stacked from the back to the front, each with a lit crown and a crease over it
    l.slice().sort(function (a, b) { return (a.y - a.r * 0.3) - (b.y - b.r * 0.3); }).forEach(function (q, k) {
      var r = q.r * 0.98;
      c.save(); c.beginPath(); c.arc(q.x, q.y, r, 0, 6.2832); c.clip();
      c.fillStyle = T.light; c.fillRect(q.x - r, q.y - r, r * 2, r * 2);
      var g = c.createLinearGradient(0, q.y - r * 0.6, 0, q.y + r);
      g.addColorStop(0, T.body); g.addColorStop(1, T.body);
      c.fillStyle = g; c.beginPath(); c.arc(q.x + r * 0.11, q.y + r * 0.25, r, 0, 6.2832); c.fill();
      c.restore();
      var a0 = 1.1 + rnd(seed + k) * 0.18, a1 = 1.74 + rnd(seed + k + 9) * 0.2;
      c.strokeStyle = T.shade; c.lineWidth = lw * 0.85; c.beginPath(); c.arc(q.x, q.y, r, Math.PI * a0, Math.PI * a1); c.stroke();
    });
    // a curl drawn into one of the big billows, as a storybook cloud has
    var big = l.slice().sort(function (a, b) { return b.r - a.r; })[rnd(seed + 2) < 0.5 ? 1 : 0];
    if (w > 130 && seed % 3 === 1) {
      var turn = rnd(seed + 3) < 0.5 ? 1 : -1, i;
      c.strokeStyle = T.shade; c.lineWidth = lw; c.beginPath();
      for (i = 0; i <= 40; i++) {
        var f = i / 40, an = Math.PI * (0.5 + turn * 2.5 * f), rr = big.r * 0.36 * (1 - 0.82 * f), px = big.x + Math.cos(an) * rr, py = big.y + big.r * 0.12 + Math.sin(an) * rr * 0.85;
        if (i) c.lineTo(px, py); else c.moveTo(px, py);
      }
      c.stroke();
    }
    var v = c.createLinearGradient(0, 0, 0, H); v.addColorStop(0, 'rgba(255,255,255,0.08)'); v.addColorStop(0.55, 'rgba(255,255,255,0)'); v.addColorStop(1, 'rgba(14,20,58,0.22)');
    c.fillStyle = v; c.fillRect(0, 0, W, H);
    c.drawImage(crescent(W, H, dpr, l, T.shade, -u * 0.012, -u * 0.056), 0, 0, W, H);
    c.restore();
    // the moonlit rim, on the crowns that stand on the outside of the bank
    c.strokeStyle = T.rim;
    l.forEach(function (q) {
      var mx = q.x + Math.cos(Math.PI * 1.4) * (q.r + 2), my = q.y + Math.sin(Math.PI * 1.4) * (q.r + 2);
      if (l.some(function (o) { return o !== q && Math.hypot(o.x - mx, o.y - my) < o.r; })) return;
      c.lineWidth = lw * 1.2; c.beginPath(); c.arc(q.x, q.y, q.r - lw * 2, Math.PI * 1.18, Math.PI * 1.6); c.stroke();
      c.beginPath(); c.arc(q.x, q.y, q.r - lw * 2, Math.PI * 1.69, Math.PI * 1.695); c.stroke();
    });
    return { cv: cv, w: W, h: H, l: l };
  }
  // the same bank's edge catching the lamp: along its foot for one above the beam (side -1), along its crown for one below
  function warmSprite(S, w, side, dpr) {
    var W = S.w, H = S.h, l = S.l, u = Math.min(w, 260), cv = mk(W * dpr, H * dpr), c = cv.getContext('2d');
    c.scale(dpr, dpr);
    c.save(); union(c, l); c.clip();
    var g = c.createLinearGradient(0, side < 0 ? H : 0, W * 0.5, H * 0.5);
    g.addColorStop(0, 'rgba(255,190,110,0.75)'); g.addColorStop(1, 'rgba(255,190,110,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalAlpha = 0.55; c.drawImage(crescent(W, H, dpr, l, '#FFC66E', u * 0.05, side * u * 0.085), 0, 0, W, H);
    c.globalAlpha = 1; c.drawImage(crescent(W, H, dpr, l, '#FFE09A', u * 0.022, side * u * 0.036), 0, 0, W, H);
    c.globalAlpha = 0.9; c.drawImage(crescent(W, H, dpr, l, '#FFF6D8', u * 0.008, side * u * 0.013), 0, 0, W, H);
    c.restore();
    return cv;
  }
  // a little curl of fog left spinning where a bank was
  function curlSprite(size, dpr) {
    var cv = mk(size * dpr, size * dpr), c = cv.getContext('2d'), i, pass;
    c.scale(dpr, dpr); c.lineCap = c.lineJoin = 'round';
    function spiral(from, to) {
      c.beginPath();
      for (i = from; i <= to; i++) { var f = i / 48, a = Math.PI * 2.7 * f, r = size * 0.4 * (1 - 0.8 * f), x = size / 2 + Math.cos(a) * r, y = size / 2 + Math.sin(a) * r; if (i > from) c.lineTo(x, y); else c.moveTo(x, y); }
      c.stroke();
    }
    var tiers = [[0, 16, 0.15], [15, 32, 0.115], [31, 48, 0.08]];
    for (pass = 0; pass < 2; pass++) tiers.forEach(function (q) { c.strokeStyle = pass ? '#a9b4e6' : '#111a3a'; c.lineWidth = size * q[2] + (pass ? 0 : 4); spiral(q[0], q[1]); });
    c.strokeStyle = '#eef3ff'; c.lineWidth = size * 0.035; spiral(2, 14);
    cv.className = 'mx-puff'; cv.style.width = cv.style.height = size + 'px';
    return { el: cv, w: size };
  }
  // where the banks lie over the new coast: [across, down, width] as shares of the screen, shape, depth. Set by hand, so there are no rows.
  var BANKS = [
    [0.03, 0.10, 0.31, 0, 0], [0.31, 0.03, 0.27, 2, 0], [0.60, 0.15, 0.33, 1, 0], [0.91, 0.06, 0.29, 0, 0], [0.13, 0.47, 0.33, 1, 0], [0.47, 0.55, 0.27, 3, 0],
    [0.79, 0.46, 0.33, 2, 0], [0.07, 0.87, 0.33, 2, 0], [0.37, 0.90, 0.34, 0, 0], [0.67, 0.83, 0.31, 1, 0], [0.97, 0.82, 0.30, 0, 0],
    [0.16, 0.24, 0.24, 2, 1], [0.45, 0.27, 0.22, 3, 1], [0.76, 0.24, 0.26, 0, 1], [0.99, 0.36, 0.22, 1, 1], [0.28, 0.69, 0.28, 0, 1], [0.57, 0.70, 0.20, 3, 1],
    [0.87, 0.66, 0.25, 2, 1], [0.03, 0.66, 0.21, 3, 1],
    [0.34, 0.45, 0.22, 0, 2], [0.19, 0.97, 0.26, 1, 2], [0.56, 0.99, 0.23, 2, 2], [0.90, 0.99, 0.22, 1, 2], [0.55, 0.00, 0.19, 0, 2], [0.95, 0.19, 0.16, 3, 2], [0.70, 0.55, 0.15, 3, 2], [0.04, 0.33, 0.17, 2, 2]];
  var PAR = [0.86, 1, 1.18]; // how fast each depth comes past
  var fogKept = { key: '', banks: [] };
  function bankAt(g, i) {
    if (fogKept.key !== g.key) fogKept = { key: g.key, banks: [] };
    if (fogKept.banks[i]) return fogKept.banks[i];
    var q = BANKS[i], w = q[2] * Math.max(g.w, g.h * 1.9), side = q[1] < 0.5 ? -1 : 1, S = bankSprite(i + 3, w, q[3], q[4], g.dpr);
    var box = document.createElement('div'), warm = warmSprite(S, w, -side, g.dpr); // lit on the side that faces the beam
    box.className = 'mx-bank'; box.style.width = S.w + 'px'; box.style.height = S.h + 'px';
    [S.cv, warm].forEach(function (cv) { cv.style.width = S.w + 'px'; cv.style.height = S.h + 'px'; box.appendChild(cv); });
    flush(S.cv); flush(warm);
    return (fogKept.banks[i] = { el: box, warm: warm, w: S.w, h: S.h, u: q[0], v: q[1], tone: q[4], side: side, seed: i });
  }
  // the water a firework may show over: the sky and the sea, never the land or a lantern
  function waterMask(sc) {
    var g = sc.g, T = g.T, rows = sc.L.rows, s = 6, m = mk(g.w / s, g.h / s), c = m.getContext('2d'), x, y;
    // one dot per map square, then stretched smoothly, so the light fades out over the shore with no square edges
    var cells = mk(rows[0].length, rows.length), cc = cells.getContext('2d');
    for (y = 0; y < rows.length; y++) for (x = 0; x < rows[0].length; x++) {
      var ch = rows[y].charAt(x);
      if (ch === 'W' || ch === 'D' || (y + 0.5) * T < g.y0 * 0.7) cc.fillRect(x, y, 1, 1);
    }
    c.imageSmoothingEnabled = true; c.drawImage(cells, 0, 0, rows[0].length * T / s, rows.length * T / s);
    c.globalCompositeOperation = 'destination-out';
    sc.F.nodes.forEach(function (p) { kitGlow(c, p.x / s, p.y / s, 34 * g.k / s); });
    sc.kit.layout(sc.ci, g).folk.forEach(function (p) { kitGlow(c, p.x / s, (p.y - p.h / 2) / s, p.h / s); });
    return m;
    function kitGlow(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill(); }
  }

  // ---------- what the scene needs: the same list for painting ahead and for playing ----------
  // o: {g, night, next, last, from, to, won, built}
  function kindOf(o) { return o.night === o.last ? 'finale' : o.to !== o.from ? 'cross' : 'night'; }
  function views(o) {
    var n = o.night, kind = kindOf(o), before = function (k) { return k !== n && o.won(k); };
    var v = { old: [o.from, { won: before, next: n, built: o.built, reached: true, awayBoat: n }],
      mid: [o.from, { won: o.won, next: o.next, built: o.built, reached: true, awayBoat: n, noNan: kind === 'finale', dark: kind === 'finale' }] };
    if (kind === 'cross') v.dim = [o.to, { won: o.won, next: o.next, built: o.built, reached: false }];
    return v;
  }
  // the pictures the scene lays over the map (as [coast, state]) and the jobs for its sprites
  function warm(o) {
    var g = o.g, kind = kindOf(o), v = views(o);
    v.sprites = kind === 'night' || reduced() ? [] : beamJobs(beamLen(g));
    if (kind === 'cross' && !reduced()) BANKS.forEach(function (_, i) { v.sprites.push(function () { bankAt(g, i); }); });
    return v;
  }
  function beamLen(g) { return Math.max(g.w * 1.25, 860); }

  // ---------- building a scene ----------
  // ctx comes from UI.showNights: el, g, night, next, from and to (coast numbers), state, pip offsets
  function prepare(ctx) {
    var kit = UI.mapKit, n = ctx.night, g = ctx.g, ci = ctx.from, C = kit.coasts[ci];
    var sc = { ctx: ctx, n: n, g: g, kit: kit, C: C, ci: ci, kind: kindOf(ctx), t: 0, playing: false, done: false };
    sc.dur = ctx.go ? HAND.end : sc.kind === 'night' ? 3200 : sc.kind === 'cross' ? 7450 : 6450;
    if (reduced()) return { start: function () { ctx.el.classList.add('mx-fade'); setTimeout(function () { ctx.el.classList.remove('mx-fade'); }, 450); } };
    // only what the first frame shows has to be ready now: the coast as it stood before the win
    ctx.q.until(1);
    var v = views(ctx);
    sc.old = kit.picture(v.old[0], g, v.old[1]);
    sc.views = v;
    sc.defer = true;
    // the timeline waits, if it must, just before it would show something not yet painted: [time, queue level]
    sc.holds = sc.kind === 'night' ? [[2300, 3]] : sc.kind === 'cross' ? [[1450, 2], [1900, 3]] : [[1950, 3]];
    sc.start = function () { start(sc); };
    return sc;
  }
  // take in whatever the queue has finished. The last part is laid in two steps, a frame each, and not on the very first
  // frames; `all` does the lot at once
  function take(sc, all) {
    var q = sc.ctx.q, g = sc.g, kit = sc.kit, v = sc.views;
    if (q.level >= 2 && !sc.midEl) {
      sc.mid = kit.picture(v.mid[0], g, v.mid[1]);
      sc.midEl = art(sc.mid, sc.under, sc.oldEl);
    }
    while (q.level >= 3 && !sc.ready && (all || sc.t > 150)) {
      if (!sc.painted) { // the finished map under the scene
        sc.painted = true;
        sc.ctx.paint(sc.ci); if (sc.ctx.to !== sc.ci) sc.ctx.paint(sc.ctx.to);
      } else {
        if (sc.kind !== 'night') sc.beam = beamSprite(beamLen(g));
        if (sc.kind === 'cross') crossLate(sc, v);
        if (sc.kind === 'finale') sc.beam.els.forEach(function (b) { sc.over.appendChild(b); });
        sc.ready = true;
      }
      if (!all) break;
    }
  }
  function art(cv, parent, before) { cv.className = 'mx-art'; cv.removeAttribute('style'); parent.insertBefore(cv, before || null); return cv; }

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
    // ---- layers over the pictures: under the lanterns, and (for the fog) over them
    var under = add(el, div('mx-layer'), top);
    sc.oldEl = art(sc.old, under);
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
    sc.boatsY = boats.getBoundingClientRect().top;
    sc.boatsNew = boats.textContent;
    var home = ctx.homeBoats - 1;
    sc.boatsOld = home + ' of ' + Story.FLEET + ' boats ' + (home === 1 ? 'is' : 'are') + ' home';
    var sb = sc.starB = el.querySelector('.ns-chips .chip b'); keepHtml(sb); keep(sb.parentNode);
    sc.starsNew = +sb.textContent; sc.starsOld = sc.starsNew - ctx.won(n);

    // ---- card and buttons wait below the screen
    sc.card = keep(el.querySelector('#ns-card')); sc.bar = keep(el.querySelector('.ns-bar'));
    sc.cardY = sc.card.offsetHeight * k + g.b + 24; sc.barY = sc.bar.offsetHeight * k + g.b + 40;
    sc.arrows = Array.prototype.map.call(el.querySelectorAll('.ns-arrow'), keep);

    // ---- the boat, in off the sea and round whatever is in the way
    var sp = kit.spots(ci, g).filter(function (q) { return q.k === n; })[0];
    if (sp) {
      var fogs = [kit.oldFogAt(ci, g, n, true), sc.kind === 'night' ? kit.oldFogAt(ci, g, ctx.next) : null];
      sc.spot = sp; sc.boatSp = boatSprite(kit, sp, g.dpr); sc.sea = track(kit.approach(ci, g, n, fogs));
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

    if (nx && sc.pip && !cross) sc.walk = pipPath(sc);

    // ---- the lighthouse
    var lp = F.pt(C.light); sc.lamp = { x: lp.x, y: lp.y - g.T * 2.1 * 0.42 };

    if (cross) crossSetup(sc, keep, keepHtml, add, panes);
    if (finale) finaleSetup(sc, keep);
    if (finale) sc.lanterns = F.nodes.map(function (p, j) { var b = el.querySelector('.nc[data-n="' + (C.first + j) + '"]'), nd = b.querySelector('.node'); return { p: p, node: nd === node ? node : keep(nd) }; });

    // nothing under the scene can be pressed or reached while it plays
    var still = sc.still = Array.prototype.slice.call(el.querySelectorAll('.ns-coasts, .ns-top, .ns-bar, #ns-card, .ns-arrow'));
    still.forEach(function (q) { q.setAttribute('inert', ''); });

    // ---- one tap anywhere goes straight to the finished map; the tap stops here
    var shield = sc.shield = div('mx-catch'); el.appendChild(shield);
    if (ctx.go) { // the night's name and the veil live outside the map, so they stay while the battle opens underneath
      sc.pick = UI.picksTonight(ctx.next); // a card follows, not the board
      var N = root.LC.NIGHTS[ctx.next], hand = sc.hand = div('mx-hand');
      hand.innerHTML = '<div class="mx-veil"></div><div class="mx-name"><small>Night ' + ctx.next + '</small><b>' + N.name + '</b>' + (Story.before(ctx.next) ? '<span>' + Story.before(ctx.next) + '</span>' : '') + (N.counter ? '<em class="mx-tip">' + N.counter + '</em>' : '') + '</div>';
      // it stands where the Play card would: the one part of the screen the coast already keeps clear of lanterns
      var spot = el.querySelector('#ns-card').getBoundingClientRect();
      hand.style.setProperty('--x', Math.round((spot.left + spot.right) / 2) + 'px'); hand.style.setProperty('--b', g.b + 'px'); hand.style.setProperty('--k', k);
      document.body.appendChild(hand);
      // if the frames ever stop coming, the night starts all the same
      var guard = function () { sc.guard = setTimeout(function () { if (sc.done) return; if (document.hidden) guard(); else handOver(sc, true); }, 9000); };
      guard();
    }
    ['pointerdown', 'pointerup', 'pointermove', 'pointercancel'].forEach(function (t) { shield.addEventListener(t, function (ev) { ev.stopPropagation(); }); });
    // the second tap of a double tap on the button that opened the map doesn't count, nor one made while the map was opening
    var painted = 1e15;
    root.requestAnimationFrame(function () { root.requestAnimationFrame(function () { painted = performance.now(); }); });
    shield.addEventListener('click', function (ev) {
      ev.stopPropagation(); ev.preventDefault();
      if (sc.done || root.LCHold.at(ev.timeStamp) < painted + (ctx.go ? TAP_AFTER : TAP_SKIP)) return;
      if (ctx.go) { handOver(sc, true); return; }
      if (ctx.q.level >= 3) finish(sc); else sc.skipping = true; // the finished map as soon as it is painted
    });
    sc.onResize = function () { if (!root.LCHold.held() && kit.geom().key !== g.key) { if (ctx.go) handOver(sc, true); else finish(sc, true); } }; // only a real change of size ends it
    root.addEventListener('resize', sc.onResize);

    api.active = true; api.duration = sc.dur; api.kind = sc.kind;
    take(sc);
    render(sc, 0);
    var prev = null, holds = root.LCHold.count;
    function frame(ts) {
      if (cur !== sc || sc.done || !sc.playing) return;
      if (!el.isConnected) { finish(sc, true); return; }
      if (root.LCHold.held()) { prev = null; sc.raf = root.requestAnimationFrame(frame); return; }
      if (holds !== root.LCHold.count) { // back again: a night's name that was up gets its whole time
        holds = root.LCHold.count; prev = null;
        if (ctx.go && sc.t > HAND.name + 260 && sc.t < HAND.veil) sc.t = HAND.name + 260;
      }
      var dt = prev === null ? 0 : Math.min(250, ts - prev); prev = ts; // the clock's time: a slow phone drops frames, it doesn't slow down
      var t = sc.t + dt, holding = false;
      sc.holds.forEach(function (h) { if ((h[1] > 2 ? !sc.ready : ctx.q.level < h[1]) && t > h[0]) { t = h[0]; holding = true; } });
      if (sc.skipping) { ctx.q.run(60); if (ctx.q.level >= 3) finish(sc); else sc.raf = root.requestAnimationFrame(frame); return; }
      take(sc);
      sounds(sc, sc.t, t);
      if (t >= sc.dur) { if (ctx.go) { render(sc, sc.dur); handOver(sc); } else finish(sc); return; }
      var still_ = holding && t === sc.t; // held: the picture stays as it is, and all the time goes to painting
      if (!still_) render(sc, t);
      if (!sc.ready) ctx.q.run(still_ ? 120 : 8); // else a little more painting after each frame
      sc.raf = root.requestAnimationFrame(frame);
    }
    sc.run = function () { root.cancelAnimationFrame(sc.raf); sc.playing = true; prev = null; sc.raf = root.requestAnimationFrame(frame); };
    sc.run();
  }
  var TAP_AFTER = 700, TAP_SKIP = 350; // on the map a tap only skips to the Play button, so only a double tap's second half is ignored
  // from the unlock card: the name comes in as Pip arrives, then the veil closes and the battle starts beneath it
  var HAND = { name: 2450, veil: 5400, end: 5650, read: 4200 }; // the plate stays long enough to read the night's line; a tap moves on

  function handOver(sc, quick) {
    if (sc.going || sc.done) return;
    sc.going = true; sc.playing = false; root.cancelAnimationFrame(sc.raf);
    var hand = sc.hand, veil = hand.firstChild;
    hand.classList.add('full'); // no tap reaches the board until it shows
    function arrive() {
      sc.hand = null;
      if (sc.pick) hand.lastChild.style.visibility = 'hidden';
      try { if (sc.ctx.el.isConnected) { sc.ctx.go(sc.t >= HAND.read); UI.settle(); } } // else something else has taken the screen
      finally {
        finish(sc, true);
        // the battle (or the tower pick) has drawn before the veil lifts; without frames it lifts all the same
        var lifted = false, lift = function () {
          if (lifted) return;
          lifted = true; hand.classList.add('gone');
          // a late skip tap still lands on the veil; after that the board shows through and takes taps while it lifts
          setTimeout(function () { hand.classList.remove('full'); }, 120);
          setTimeout(function () { if (hand.parentNode) hand.parentNode.removeChild(hand); }, 380);
        };
        root.requestAnimationFrame(function () { root.requestAnimationFrame(lift); });
        setTimeout(lift, 600);
      }
    }
    if (quick) {
      veil.style.transition = 'opacity .14s'; veil.style.opacity = '1';
      if (sc.pick) { hand.lastChild.style.transition = 'opacity .12s'; hand.lastChild.style.opacity = '0'; }
      setTimeout(arrive, 150);
    }
    else arrive();
  }

  // put the map back exactly as showNights built it
  function finish(sc, now) {
    if (sc.done) return;
    if (!sc.ready && sc.ctx.el.isConnected && sc.kit.geom().key === sc.g.key) { sc.ctx.q.until(3); take(sc, true); }
    sc.done = true; sc.playing = false; root.cancelAnimationFrame(sc.raf); clearTimeout(sc.guard);
    if (sc.hand && sc.hand.parentNode) sc.hand.parentNode.removeChild(sc.hand);
    root.removeEventListener('resize', sc.onResize);
    sc.extra.forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
    sc.undo.reverse().forEach(function (f) { f(); });
    sc.still.forEach(function (q) { q.removeAttribute('inert'); });
    var el = sc.ctx.el;
    void el.offsetWidth; // apply the finished look before transitions come back
    el.classList.remove('mx'); if (!el.getAttribute('class')) el.removeAttribute('class');
    var shield = sc.shield, drop = function () { if (shield && shield.parentNode) shield.parentNode.removeChild(shield); };
    if (now) drop(); else setTimeout(drop, 420); // a quick second tap still lands on nothing
    if (cur === sc) { cur = null; api.active = false; }
    free(sc);
  }
  // the scene's pictures, banks and sprites are big: none of them is kept once it's over
  function free(sc) {
    [sc.old, sc.mid, sc.dimSrc].forEach(function (cv) { if (cv) sc.kit.drop(cv); });
    [sc.dim, sc.fx, sc.fwEl, sc.mask, sc.topEl, sc.stamp, sc.tower && sc.tower.el, sc.boatSp && sc.boatSp.cv].concat((sc.curls || []).map(function (c) { return c.el; })).forEach(shrink);
    sc.ctx.q.jobs.length = 0; sc.ctx.q.key = ''; // used up
    drop();
  }
  function shrink(cv) { if (cv) cv.width = cv.height = 0; }
  function drop() {
    Object.keys(beams).forEach(function (k) { beams[k].els.forEach(shrink); }); beams = {};
    fogKept.banks.forEach(function (b) { Array.prototype.forEach.call(b.el.children, shrink); }); fogKept = { key: '', banks: [] };
  }

  // ---------- sound: only while really playing ----------
  var CUES = {
    night: [[110, 'mx-light'], [330, 'mx-star', 0], [470, 'mx-star', 1], [610, 'mx-star', 2], [500, 'mx-sail'], [1850, 'mx-home'], [950, 'mx-road'], [2430, 'mx-wake'], [2720, 'mx-card']],
    cross: [[110, 'mx-light'], [330, 'mx-star', 0], [470, 'mx-star', 1], [610, 'mx-star', 2], [400, 'mx-sail'], [1650, 'mx-home'], [1700, 'mx-sigh'], [2150, 'mx-lamp'], [2400, 'mx-slide'], [3200, 'mx-clear'], [5250, 'mx-coast'], [6500, 'mx-wake']],
    finale: [[110, 'mx-light'], [330, 'mx-star', 0], [470, 'mx-star', 1], [610, 'mx-star', 2], [400, 'mx-sail'], [2000, 'mx-home'], [2150, 'mx-turn'], [2250, 'win'], [4300, 'mx-lamp'], [5450, 'mx-sigh'], [5900, 'mx-card']]
  };
  function sounds(sc, a, b) {
    CUES[sc.kind].forEach(function (q) {
      var at = sc.hand && q[1] === 'mx-card' ? HAND.name : q[0]; // the name comes where the card would
      if (at < a || at >= b) return;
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
    if (up) burst(sc, sc.g.l + 62, sc.boatsY + 8, ph(t, moor, moor + 700), 9, 58, 40);
    if (!sc.spot || t < a) return;
    var sp = sc.spot, T = sc.g.T, u = ph(t, a, b), e = 1 - Math.pow(1 - u, 2), p = sc.sea.at(e), al = 1; // it sails in from off the screen
    // which way she's heading just here (the bow leads): through a turn the hull narrows and comes out the other way
    var here = e * sc.sea.total, lean = sc.sea.at((here + 16) / sc.sea.total).x - sc.sea.at((here - 16) / sc.sea.total).x;
    var turn_ = here > sc.sea.total - 24 ? 1 : Math.max(-1, Math.min(1, (lean * sp.flip + 12) / 6)); // coming straight down she keeps her mooring's way
    if (Math.abs(turn_) < 0.3) turn_ = turn_ < 0 ? -0.3 : 0.3;
    var head_ = sp.flip * turn_;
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
    var lx = p.x - head_ * sp.size * 0.42, ly = p.y - sp.size * 0.31 + bob;
    glowAt(sc, p.x, p.y + sp.size * 0.14, sp.size * (grand ? 1.5 : 0.8), '255,176,84', (grand ? 0.45 : 0.28) * al);
    var sprite = sc.boatSp;
    c.save(); c.globalAlpha = al; c.translate(p.x, p.y + bob); c.rotate(tilt * (1 - ph(t, b + 500, b + 1000))); c.scale(head_, 1); c.drawImage(sprite.cv, -sprite.ox, -sprite.oy, sprite.w, sprite.h); c.restore();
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
  // Pip's way from beside one lantern to beside the next: one easy curve, level or dipping just below, never over the
  // number of a lantern, never turning back and never looping high over the sea
  function pipPath(sc) {
    var k = sc.g.k, A = sc.pipA, B = sc.pipB, keep = [[sc.me, 30 * k], [sc.nxAt, 30 * k]], best = null, high = Math.min(A.y, B.y) - 14 * k;
    [0, 18, 36, 54, 72, 92, -10, -22, -32, -44].forEach(function (dip) {
      var pts = [], bad = 0, len = 0, top = 1e9, i;
      for (i = 0; i <= 40; i++) {
        var u = i / 40, v = 1 - u, c = 3 * u * v;
        var p = { x: A.x + (B.x - A.x) * u, y: v * v * v * A.y + c * v * (A.y + dip * k) + c * u * (B.y + dip * k) + u * u * u * B.y };
        if (i) len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
        if (i > 3 && i < 37) keep.forEach(function (q) { bad += Math.max(0, q[1] - Math.hypot(p.x - q[0].x, p.y - q[0].y)); });
        pts.push(p); top = Math.min(top, p.y);
      }
      var score = bad * 3 + len + (dip < 0 ? 10 : 0) + Math.max(0, high - top) * 12;
      if (!best || score < best.score) best = { score: score, pts: pts };
    });
    return track(best.pts);
  }
  function walk(sc, t, a, b) {
    if (!sc.pip) return;
    var u = ph(t, a, b), k = sc.g.k, x = sc.pipA.x, y = sc.pipA.y, sx = 1, sy = 1;
    if (u > 0) {
      var p = sc.walk.at(u * u * (2 - u) * 0.5 + smooth(u) * 0.5); // eases off, strolls, eases in
      x = p.x; y = p.y;
      var hops = Math.max(3, Math.round(sc.walk.total / (34 * k))), h = (u * hops) % 1, air = u < 1 ? Math.sin(h * Math.PI) : 0, land = u < 1 ? Math.max(0, 1 - Math.min(h, 1 - h) * 7) : 0;
      y -= air * 8 * k; sx = 1 + 0.12 * land - 0.05 * air; sy = 1 - 0.14 * land + 0.08 * air;
    }
    var down = bump(ph(t, b, b + 260)), hop = bump(ph(t, b + 330, b + 640)); // lands, then a small cheer
    sx += 0.18 * down; sy -= 0.2 * down; y += 3 * down * k - 9 * hop * k;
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

  function beamAt(sc, x, y, ang, a, reach) {
    reach = reach || 1;
    sc.beam.els.forEach(function (b) {
      fade(b, a);
      b.style.transform = 'translate(' + x.toFixed(1) + 'px,' + (y - sc.beam.h / 2).toFixed(1) + 'px) rotate(' + ang.toFixed(2) + 'deg) scale(' + reach.toFixed(3) + ',' + (0.55 + 0.45 * Math.min(1, reach)).toFixed(3) + ')';
    });
  }

  // ---------- the crossing ----------
  function crossSetup(sc, keep, keepHtml, add, panes) {
    var g = sc.g, el = sc.ctx.el, kit = sc.kit, to = sc.ctx.to;
    sc.paneA = keep(panes[sc.ci]); sc.paneB = keep(panes[to]);
    sc.dots = Array.prototype.map.call(el.querySelectorAll('.ns-dots i'), keep);
    var h1 = sc.h1 = keepHtml(el.querySelector('#ns-name')); keep(h1);
    sc.nameB = h1.textContent; sc.nameA = root.LC.MAPS[sc.C.map].name;
    var chips = el.querySelector('.ns-chips').getBoundingClientRect(); sc.chips = { x: chips.left, y: chips.bottom };
    // the Old Fog at its old post, borrowing the map's own if there is one
    var at = kit.oldFogAt(sc.ci, g, sc.n) || { x: sc.me.x + 20, y: sc.me.y - 40, scale: 1, alpha: 1 };
    var own = el.querySelector('.ns-oldfog'), fog;
    if (own) { fog = own.cloneNode(true); fog.removeAttribute('id'); } else { fog = document.createElement('div'); fog.className = 'ns-oldfog mx-standin'; fog.innerHTML = UI.ic('enemy-oldfog'); fog.style.left = at.x + 'px'; fog.style.top = at.y + 'px'; }
    fog.style.zIndex = '1';
    add(sc.paneA, fog);
    var r = fog.getBoundingClientRect(), box = sc.paneA.getBoundingClientRect();
    // (the pane is still waiting off to one side; measuring both against it cancels that out)
    sc.oldFog = fog; sc.fogBase = { dx: at.x - (r.left + r.width / 2 - box.left), dy: at.y - (r.top + r.height / 2 - box.top), x: at.x, y: at.y, alpha: at.alpha === undefined ? 1 : at.alpha, size: own && r.width ? g.T * 3.6 * (at.scale || 1) / r.width : 1, w: g.T * 3.6 * (at.scale || 1) };
    sc.banks = []; sc.curls = [];
  }
  // the rest of the crossing, once it is painted: the dim coast, the fog, the beam and the lighthouse above it
  function crossLate(sc, v) {
    var g = sc.g, kit = sc.kit, over = sc.over;
    sc.dimSrc = kit.picture(v.dim[0], g, v.dim[1]);
    sc.dim = copy(sc.dimSrc); sc.dimEl = art(sc.dim, sc.under, sc.fx); // a copy, to rub the fog's dusk out of
    // the cloud banks over the new coast, the far ones first
    var i;
    sc.banks = [];
    for (i = 0; i < BANKS.length; i++) sc.banks.push(bankAt(g, i));
    sc.banks.slice().sort(function (a, b) { return a.tone - b.tone || a.v - b.v; }).forEach(function (p) { p.el.removeAttribute('style'); p.el.style.width = p.w + 'px'; p.el.style.height = p.h + 'px'; over.appendChild(p.el); });
    sc.curls = [];
    for (i = 0; i < 9; i++) { var cl = curlSprite(34 + 26 * rnd(i + 2), g.dpr); over.appendChild(cl.el); fade(cl.el, 0); sc.curls.push(cl); }
    // the beam shines into the fog, from a lighthouse that stands above it
    sc.beam.els.forEach(function (b) { over.appendChild(b); });
    var ls = g.T * 2.1, lh = mk(ls * 1.3 * g.dpr, ls * 1.3 * g.dpr), c = lh.getContext('2d');
    c.scale(g.dpr, g.dpr);
    function blob(x, y, rx, ry, col) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.283); c.fill(); }
    var cx = ls * 0.65, cy = ls * 0.65, T = g.T;
    blob(cx, cy + ls * 0.33, T * 0.95, T * 0.34, '#3f4a70'); blob(cx - T * 0.12, cy + ls * 0.3, T * 0.7, T * 0.22, '#6a759c');
    if (root.LCArt.img['tower-lighthouse']) c.drawImage(root.LCArt.img['tower-lighthouse'], cx - ls / 2, cy - ls / 2 - T * 0.15, ls, ls);
    lh.style.width = lh.style.height = ls * 1.3 + 'px'; over.appendChild(lh);
    sc.tower = { el: lh, half: cx, x: sc.lamp.x, y: sc.lamp.y + T * 2.1 * 0.42 };
    // sparkles and the lamp's bloom go on top of everything
    var top = mk(g.w * g.dpr, g.h * g.dpr); top.className = 'mx-art mx-glow'; over.appendChild(top);
    sc.topC = top.getContext('2d'); sc.topC.scale(g.dpr, g.dpr); sc.topEl = top;
    // soft holes that eat the dim picture away behind the light
    var R = 74, st = sc.stamp = mk(R * 2, R * 2), s = st.getContext('2d'), gr = s.createRadialGradient(R, R, 0, R, R, R);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = gr; s.fillRect(0, 0, R * 2, R * 2);
    sc.holes = [];
    for (var y = 0; y < g.h + 40; y += 52) for (var x = 0; x < g.w + 40; x += 48) {
      var hx = x + (rnd(x + y * 3) - 0.5) * 22, hy = y + (rnd(x * 3 + y) - 0.5) * 22;
      sc.holes.push({ x: hx, y: hy, at: hx + Math.abs(hy - g.h * 0.5) * 0.5 + rnd(x + y) * 36, r: R });
    }
    sc.holes.sort(function (a, b) { return a.at - b.at; });
    sc.cut = 0;
  }

  function erase(sc, front) {
    var c = sc.dim.getContext('2d'), d = sc.g.dpr, H = sc.holes;
    if (sc.cut && H[sc.cut - 1].at > front) { c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, sc.dim.width, sc.dim.height); c.drawImage(sc.dimSrc, 0, 0); sc.cut = 0; } // stepped backwards
    c.globalCompositeOperation = 'destination-out';
    while (sc.cut < H.length && H[sc.cut].at <= front) { var q = H[sc.cut++]; c.drawImage(sc.stamp, (q.x - q.r) * d, (q.y - q.r) * d, q.r * 2 * d, q.r * 2 * d); }
  }

  // the camera crosses to the new coast in two easy moves: first until the lamp stands at the left edge, then, as the fog
  // parts, the rest of the way
  function pan(sc, t) {
    var W = sc.g.w, first = Math.max(W * 0.5, Math.min(W * 0.85, sc.lamp.x - sc.g.l - 58));
    return first * inOut(ph(t, 2300, 3250)) + (W - first) * inOut(ph(t, 3750, 5000));
  }

  var PART = 3250, FLY = 950; // when the banks start to part, and how long each takes to tumble away
  function lightAndFog(sc, t, ax, bx, going, there) {
    var g = sc.g, W = g.w, H = g.h, k = g.k;
    // the lighthouse stands above the fog, and its lamp swells
    var lx = sc.lamp.x + ax * (W - 110) / W, ly = sc.lamp.y;
    var tw = sc.tower;
    fade(tw.el, going && !there ? 1 : 0);
    tw.el.style.transform = 'translate(' + (lx - tw.half).toFixed(1) + 'px,' + (tw.y - tw.half).toFixed(1) + 'px)';
    var swell = smooth(ph(t, 1900, 2600)), on = swell * (1 - ph(t, 4900, 5350));

    // the beam comes round from the sea, settles on the fog and pushes its way east, rocking as it goes
    var sweep = inOut(ph(t, 2550, 3300)), aimY = H * 0.54 + H * 0.12 * Math.sin((t - 3300) / 260) * ph(t, 3300, 3600);
    var aim = Math.atan2(aimY - ly, W * 0.6) * 180 / Math.PI;
    var reach = mix(0.3, 0.55, sweep) + 0.65 * inOut(ph(t, 3150, 4300)) + 0.012 * Math.sin(t / 90);
    var shine = ph(t, 2450, 2750) * (1 - ph(t, 4700, 5200));
    beamAt(sc, lx, ly, mix(118, aim, sweep), shine, reach);

    // the banks: they ride in with the new coast, the near ones fastest; the light catches them, they squash, and tumble away
    var curl = 0, i;
    sc.banks.forEach(function (p) {
      var tb = PART + Math.max(0, Math.min(1, p.u)) * 850 + Math.abs(p.v - 0.5) * 260 + rnd(p.seed + 4) * 110;
      var m = ph(t, tb, tb + FLY), push = bump(ph(t, tb - 200, tb + 80)), e = m * m * (2.1 - 1.1 * m), side = p.side;
      var px = p.u * W + bx * PAR[p.tone] + Math.sin(t / 900 + p.seed) * (3 + p.tone * 3);
      var py = p.v * H + Math.sin(t / 700 + p.seed * 2) * (2 + p.tone);
      var run = side < 0 ? py + p.h * 0.7 : H - py + p.h * 0.7;
      var x = px + e * W * (0.1 + 0.08 * p.tone) + 16 * push, y = py + side * run * e + side * 9 * push - Math.sin(m * Math.PI) * 26 * side * (p.u < 0.5 ? -0.4 : 0.6);
      var scale = (1 + 0.07 * push) * (1 - 0.34 * e), al = going && m < 1 ? 1 - ph(m, 0.66, 1) : 0;
      fade(p.el, al);
      if (al > 0) p.el.style.transform = 'translate(' + (x - p.w / 2).toFixed(1) + 'px,' + (y - p.h / 2).toFixed(1) + 'px) rotate(' + (side * (p.seed % 3 === 0 ? -1 : 1) * (30 + 34 * rnd(p.seed + 9)) * e).toFixed(1) + 'deg) scale(' + (scale * (1 - 0.05 * push)).toFixed(3) + ',' + (scale * (1 + 0.04 * push)).toFixed(3) + ')';
      p.warm.style.opacity = (al > 0 ? smooth(ph(t, tb - 450, tb + 60)) * shine + smooth(ph(t, tb - 200, tb + 100)) * (1 - shine) : 0).toFixed(3);
      // a curl of it spins off where the bank was
      if (p.tone && curl < sc.curls.length && p.seed % 2) {
        var cl = sc.curls[curl++], cu = ph(t, tb + 140, tb + 1150);
        fade(cl.el, cu > 0 && cu < 1 && going ? 1 - ph(cu, 0.55, 1) : 0);
        if (cu > 0 && cu < 1) cl.el.style.transform = 'translate(' + (px + W * 0.1 * out3(cu) - cl.w / 2).toFixed(1) + 'px,' + (py + side * 70 * out3(cu) - cl.w / 2).toFixed(1) + 'px) rotate(' + (side * 420 * cu).toFixed(0) + 'deg) scale(' + (side < 0 ? '1,' : '-1,') + '1) scale(' + (back(Math.min(1, cu * 3), 2) * (1 - 0.5 * cu)).toFixed(3) + ')';
      }
    });

    // on top: the lamp's bloom, and sparkles where the light is cutting through
    var under_ = sc.c, c = sc.topC;
    c.clearRect(0, 0, W, H);
    var saved = sc.next; sc.c = c;
    if (on > 0.01) {
      glowAt(sc, lx, ly, g.T * (1.4 + 2.6 * swell) * (1 + 0.05 * Math.sin(t / 90)), '255,196,80', 0.75 * on);
      glowAt(sc, lx, ly, g.T * (0.45 + 0.35 * swell), '255,250,228', on);
      var flare = g.T * (0.6 + 0.4 * bump(ph(t, 2500, 3300)) + 0.08 * Math.sin(t / 70)) * on;
      twinkle(sc, lx, ly, flare, 0.95 * on, '#fffbe8');
    }
    var cut = bump(ph(t, 3150, 5150));
    if (cut > 0) for (i = 0; i < 34; i++) {
      var born = 3250 + rnd(i) * 1300, a = ph(t, born, born + 620);
      if (a <= 0 || a >= 1) continue;
      var xx = bx + W * (0.04 + 0.9 * (born - 3250) / 1300) + (rnd(i + 3) - 0.5) * 90, yy = H * (0.12 + rnd(i + 5) * 0.78) - 22 * a;
      glowAt(sc, xx, yy, 9 * bump(a), '255,220,140', 0.8 * bump(a));
      twinkle(sc, xx, yy, (5 + 6 * rnd(i + 2)) * k * bump(a), 1, '#fff4c2');
    }
    sc.c = under_; sc.next = saved;
  }
  function crossing(sc, t) {
    var g = sc.g, W = g.w, H = g.h, k = g.k, i;
    // the Old Fog lets go: a happy little bounce, a last look, and off over the edge, fading before he reaches the chips
    var f = sc.oldFog, b = sc.fogBase, hop = ph(t, 1400, 1900), go = ph(t, 1850, 2650), e = go * go * (1.6 - 0.6 * go);
    var tx = b.x > W / 2 ? W + 90 : -90, ty = Math.max(g.t + 96, b.y + 10);
    var x = mix(b.x, tx, e) + Math.sin(t / 120) * 7 * bump(go), y = mix(b.y, ty, e) - 18 * bump(hop) - 24 * bump(go) + Math.sin(t / 260) * 2.5;
    var s = b.size * (1 - 0.55 * e), sx = s * (1 + 0.14 * bump(ph(t, 1750, 2000)) - 0.08 * bump(hop)), sy = s * (1 - 0.12 * bump(ph(t, 1750, 2000)) + 0.12 * bump(hop));
    f.style.translate = (b.dx + x - b.x).toFixed(1) + 'px ' + (b.dy + y - b.y).toFixed(1) + 'px';
    f.style.rotate = (Math.sin(t / 200) * 6 * go).toFixed(1) + 'deg'; f.style.scale = sx.toFixed(3) + ' ' + sy.toFixed(3);
    var half = b.w * (1 - 0.55 * e) / 2, under = y - half * 0.66 < sc.chips.y + 6 ? clamp((sc.chips.x - (x + half)) / 36) : 1;
    fade(f, b.alpha * (1 - ph(go, 0.6, 0.95)) * (go > 0 ? under : 1));
    if (hop > 0 && go < 0.5) for (var h = 0; h < 3; h++) { var u = ph(t, 1500 + h * 130, 2200 + h * 130); if (u > 0 && u < 1) twinkle(sc, b.x - 26 + h * 26, b.y - 22 - 26 * u, 6 * bump(u), bump(u), '#dbe8ff'); }

    // the camera, the two panes, and the dim coast melting into the old one along the seam
    var move = pan(sc, t), ax = -move, bx = W - move, going = move > 0.5, there = move > W - 0.5;
    var shift = function (x) { return Math.abs(x) < 0.5 ? 'none' : 'translateX(' + x.toFixed(1) + 'px)'; };
    var seam = !there && going ? 'linear-gradient(90deg,transparent 0,#000 110px)' : 'none';
    sc.paneA.style.cssText = 'opacity:1;visibility:' + (there ? 'hidden' : 'visible') + ';transform:' + shift(ax * (W - 110) / W) + ';transition:none';
    sc.paneB.style.cssText = 'opacity:1;visibility:' + (going ? 'visible' : 'hidden') + ';transform:' + shift(bx * (W - 110) / W) + ';transition:none;-webkit-mask-image:' + seam + ';mask-image:' + seam;
    sc.oldEl.style.transform = 'translateX(' + ax.toFixed(1) + 'px)';
    if (sc.midEl) { sc.midEl.style.transform = sc.oldEl.style.transform; fade(sc.midEl, !going ? 1 - ph(t, 2150, 2290) : 0); }
    var dimX = bx * (W - 110) / W;
    if (sc.dimEl) {
      sc.dimEl.style.transform = 'translateX(' + dimX.toFixed(1) + 'px)';
      sc.dimEl.style.webkitMaskImage = sc.dimEl.style.maskImage = seam;
      fade(sc.dimEl, going ? 1 - ph(t, 4800, 5150) : 0);
      erase(sc, mix(-90, W * 1.3, inOut(ph(t, 3300, 4900))));
    }

    if (sc.ready) lightAndFog(sc, t, ax, bx, going, there);

    // header: the old name leaves, and after a beat in full colour the new one writes itself in
    var h1 = sc.h1;
    if (t < 3400) { if (h1.textContent !== sc.nameA || h1.firstElementChild) h1.textContent = sc.nameA; h1.style.opacity = (1 - ph(t, 2150, 2450)).toFixed(3); }
    else {
      h1.style.opacity = '1';
      if (!h1.firstElementChild) h1.innerHTML = sc.nameB.split('').map(function (ch) { return '<span class="mx-ch">' + (ch === ' ' ? '&nbsp;' : ch) + '</span>'; }).join('');
      Array.prototype.forEach.call(h1.children, function (ch, i) {
        var u = ph(t, 5850 + i * 55, 6150 + i * 55);
        ch.style.opacity = u.toFixed(3); ch.style.transform = 'translateY(' + (10 * (1 - back(u, 2.4))).toFixed(1) + 'px) scale(' + (1 + 0.45 * bump(u)).toFixed(3) + ')';
        ch.style.color = u > 0 && u < 1 ? '#fff8dc' : '';
      });
      twinkle(sc, g.l + 8 + 190 * ph(t, 5850, 6700), g.t + 12, 11 * bump(ph(t, 5850, 6700)), bump(ph(t, 5850, 6700)));
    }
    sc.dots.forEach(function (d, i) { d.className = i === (move < W / 2 ? sc.ci : sc.ctx.to) ? 'on' : ''; });
    // Pip comes over to the new coast
    if (sc.pip) {
      var a = ph(t, 6100, 6750), fromX = -40, fromY = sc.pipB.y + 26;
      var v = out3(a), hops = 4, air = a < 1 ? Math.abs(Math.sin(a * hops * Math.PI)) : 0, down = bump(ph(t, 6750, 7000));
      pipPlace(sc, mix(fromX, sc.pipB.x, v), mix(fromY, sc.pipB.y, v) - air * 13 * k + 3 * down, 1 + 0.18 * down - 0.04 * air, 1 - 0.2 * down + 0.06 * air, a > 0 ? 1 : 0);
    }
  }

  // ---------- the last night ----------
  var SHELLS = [['255,205,100', '#fff1b8'], ['255,130,120', '#ffd0c4'], ['120,230,210', '#d4fff5'], ['190,160,255', '#eadfff']];
  function firework(sc, x, y, u, reach, seed) {
    var col = SHELLS[seed % 4], c = sc.c, i, fadeOut = 1 - u * u * u, N = 30;
    glowAt(sc, x, y, reach * (0.7 + 0.8 * out3(u)), col[0], 0.55 * (1 - u));
    if (u < 0.18) glowAt(sc, x, y, reach * 0.6, '255,250,230', 1 - u / 0.18);
    for (i = 0; i < N; i++) {
      var a = i * 6.283 / N + rnd(seed + i) * 0.2, ring_ = i % 3 === 2 ? 0.55 : i % 3 ? 0.84 : 1;
      var r = reach * ring_ * out3(u), tail = reach * ring_ * out3(Math.max(0, u - 0.2)), fall = 34 * u * u;
      var px = x + Math.cos(a) * r, py = y + Math.sin(a) * r + fall;
      c.strokeStyle = 'rgba(' + col[0] + ',' + (0.95 * fadeOut).toFixed(3) + ')'; c.lineWidth = 3.2 * (1 - u) + 0.8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x + Math.cos(a) * tail, y + Math.sin(a) * tail + fall * 0.6); c.lineTo(px, py); c.stroke();
      twinkle(sc, px, py, 7 * (1 - u * 0.7), fadeOut, col[1]);
    }
  }
  function finaleSetup(sc, keep) {
    var g = sc.g, kit = sc.kit, ci = sc.ci, o = kit.layout(ci, g), W = g.w, H = g.h, T = g.T, el = sc.ctx.el, i;
    // the Old Fog waits where he loomed all night, and drifts to Nan's lamp once it's lit
    var om = el.querySelector('.ns-coast[data-c="' + ci + '"] .ns-oldfog');
    var was = kit.oldFogAt(ci, g, sc.n, true), is = kit.oldFogAt(ci, g, sc.ctx.next > sc.n ? sc.ctx.next : sc.n + 1);
    if (om && was && is) { sc.drift = keep(om); sc.from = was; sc.is = is; om.style.zIndex = '1'; }
    sc.pier = o.pier;
    var nan = o.folk.filter(function (p) { return p.name === 'nan'; })[0];
    if (nan) { // one small step up onto the plank step by her lighthouse, from its outer end
      sc.nan = nan; sc.nanFrom = { x: nan.x + (nan.x < o.light.x ? -1 : 1) * T * 0.3, y: nan.y + T * 0.16 };
    }
    // fireworks have their own sheet, cut to the sea and the sky
    var fw = mk(W * g.dpr, H * g.dpr); art(fw, sc.under); sc.fwEl = fw; sc.fwC = fw.getContext('2d'); sc.fwC.scale(g.dpr, g.dpr);
    sc.mask = waterMask(sc);
    var rows = sc.L.rows, pool = [], x, y;
    function wet(px, py) { var ch = (rows[Math.floor(py / T)] || '').charAt(Math.floor(px / T)); return py < g.y0 * 0.55 || ch === 'W' || ch === 'D'; }
    for (y = g.t + 46; y < g.y1; y += 18) for (x = g.l + 40; x < W - g.r - 40; x += 22) {
      var n = 0;
      for (i = 0; i < 12; i++) if (wet(x + Math.cos(i * 0.524) * 44, y + Math.sin(i * 0.524) * 38)) n++;
      if (n >= 8) pool.push({ x: x, y: y, wet: n });
    }
    var picks = [];
    for (i = 0; i < 14 && pool.length; i++) { // spread across the water: each new one as far from the others as can be
      var best = null, bv = -1e9;
      pool.forEach(function (p) {
        var near = 1e9; picks.forEach(function (q) { near = Math.min(near, Math.hypot(p.x - q.x, (p.y - q.y) * 1.6)); });
        var v = Math.min(near, 260) + p.wet * 7 + rnd(p.x + p.y + i) * 30;
        if (v > bv) { bv = v; best = p; }
      });
      picks.push(best);
    }
    sc.shells = picks;
  }
  function finaleShow(sc, t) {
    var g = sc.g, W = g.w, k = g.k, H = g.h, T = g.T, c = sc.c, i;
    // every lantern on the coast answers in turn
    sc.lanterns.forEach(function (q, i) {
      var at = 2150 + i * 150, u = ph(t, at, at + 560), big = bump(ph(t, 3550, 4100));
      var s = 1 + 0.34 * bump(u) + 0.14 * big;
      if (t >= at - 20) q.node.style.transform = s > 1.001 ? 'scale(' + s.toFixed(3) + ')' : '';
      else if (q.node !== sc.wonNode) q.node.style.transform = '';
      glowAt(sc, q.p.x, q.p.y, (30 + 30 * bump(u)) * k, '255,196,96', Math.max(0.8 * bump(u), 0.6 * big));
      if (u > 0 && u < 1) ring(sc, q.p.x, q.p.y, (18 + 34 * out3(u)) * k, 4 * (1 - u) * k, 1 - u);
    });
    // the lighthouse turns once
    var turn = inOut(ph(t, 2900, 4150)), on = ph(t, 2750, 3000) * (1 - ph(t, 4000, 4300)); // once Nan is ashore
    glowAt(sc, sc.lamp.x, sc.lamp.y, T * 3.6 * on, '255,214,130', 0.85 * on);
    glowAt(sc, sc.lamp.x, sc.lamp.y, T * 1.1 * on, '255,250,225', on);
    if (sc.beam) beamAt(sc, sc.lamp.x, sc.lamp.y, 180 - 360 * turn, 0.72 * on, 0.7);
    // fireworks over the water
    var f = sc.fwC, live = t > 2000 && t < 4600;
    f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, W, H);
    if (live) {
      var under = sc.c, kept = sc.next; sc.c = f;
      sc.shells.forEach(function (q, i) {
        var at = 2250 + i * 128 + (i % 3) * 40, rise = ph(t, at - 320, at);
        if (rise > 0 && rise < 1) { var yy = mix(q.y + 90, q.y, out3(rise)); glowAt(sc, q.x, yy, 10, '255,214,130', 0.9); twinkle(sc, q.x, yy, 7, 1); twinkle(sc, q.x, yy + 14, 4, 0.6); }
        var u = ph(t, at, at + 1000);
        if (u > 0 && u < 1) {
          firework(sc, q.x, q.y, u, (76 + 20 * (i % 3)) * k, i);
          glowAt(sc, q.x, q.y + 62, 34, SHELLS[i % 4][0], 0.3 * bump(u)); // its shine on the water
        }
      });
      f.globalCompositeOperation = 'destination-in'; f.drawImage(sc.mask, 0, 0, sc.mask.width * 6, sc.mask.height * 6); f.globalCompositeOperation = 'source-over';
      sc.c = under; sc.next = kept;
      f.globalCompositeOperation = 'destination-over'; f.fillStyle = 'rgba(6,10,38,' + (0.42 * ph(t, 2000, 2400) * (1 - ph(t, 4000, 4500))).toFixed(3) + ')'; f.fillRect(0, 0, W, H); // night falls a little, so they shine
      f.globalCompositeOperation = 'source-over';
    }
    // Nan steps up beside her lighthouse
    var nan = sc.nan, img = nan && root.LCArt.img['map-who-nan'];
    if (nan && img && t >= 2150 && t < 4600) {
      var u = ph(t, 2350, 2800), air = bump(u), land = bump(ph(t, 2800, 3050));
      var nx = mix(sc.nanFrom.x, nan.x, u), ny = mix(sc.nanFrom.y, nan.y, u) - air * 7 * k, hh = nan.h * 1.08, ww = hh * 0.75, pop = back(ph(t, 2150, 2350), 2.4);
      glowAt(sc, nx, ny - nan.h * 0.45, nan.h * 0.95, '255,214,140', 0.55);
      c.fillStyle = 'rgba(4,10,30,0.5)'; c.beginPath(); c.ellipse(mix(sc.nanFrom.x, nan.x, u), mix(sc.nanFrom.y, nan.y, u), ww * 0.42, ww * 0.13, 0, 0, 6.283); c.fill();
      var bw = ww * pop * (1 + 0.14 * land), bh = hh * pop * (1 - 0.12 * land);
      c.drawImage(img, nx - bw / 2, ny - bh * 0.95, bw, bh);
      mark(sc, nx, ny - hh / 2, hh);
      burst(sc, nan.x, nan.y - nan.h * 0.5, ph(t, 2780, 3500), 8, 34 * k, 77);
    }
    // the beat of its own: Nan's lamp lights at the pier end, and the Old Fog drifts over to sit by it, small and content
    var pier = sc.pier;
    if (pier) {
      var lx = pier.x, ly = pier.y - T * 0.55, lit = ph(t, 4300, 4520);
      glowAt(sc, lx, ly, T * (0.5 + 1.6 * out3(lit)) * (1 + 0.04 * Math.sin(t / 90)), '255,206,110', lit > 0 ? 0.95 * (1 - 0.6 * ph(t, 5000, 5900)) : 0);
      glowAt(sc, lx, ly, T * 0.45, '255,250,228', bump(ph(t, 4300, 5000)));
      var r = ph(t, 4320, 5000);
      if (r > 0 && r < 1) ring(sc, lx, ly, (10 + 56 * out3(r)) * k, 5 * (1 - r) * k, 1 - r);
      burst(sc, lx, ly, ph(t, 4320, 5050), 10, 46 * k, 90);
    }
    if (sc.drift) {
      var w = sc.from, z = sc.is, m = inOut(ph(t, 4500, 5450)), glad = ph(t, 5450, 5950), size = mix((w.scale || 1) / (z.scale || 1), 1, m);
      var sq = 0.1 * bump(glad * 2 % 1) * (glad > 0 && glad < 1 ? 1 : 0);
      sc.drift.style.translate = ((w.x - z.x) * (1 - m)).toFixed(1) + 'px ' + ((w.y - z.y) * (1 - m) + Math.sin(t / 320) * 3 - 8 * bump(m) - 6 * bump(glad * 2 % 1)).toFixed(1) + 'px';
      sc.drift.style.scale = (size * (1 + sq)).toFixed(3) + ' ' + (size * (1 - sq)).toFixed(3);
      sc.drift.style.rotate = (Math.sin(t / 260) * 5 * bump(m)).toFixed(1) + 'deg';
      sc.drift.style.opacity = mix(w.alpha === undefined ? 1 : w.alpha, z.alpha === undefined ? 1 : z.alpha, m).toFixed(2);
      for (i = 0; i < 3; i++) { var hu = ph(t, 5420 + i * 140, 6200 + i * 140); if (hu > 0 && hu < 1) heart(sc, z.x - 16 + i * 17 + Math.sin(hu * 6 + i) * 4, z.y - 20 - 30 * hu, 5.5 * k * back(Math.min(1, hu * 3), 2), 1 - hu * hu); }
    }
    if (sc.pip) {
      var y0 = sc.pipA.y, hop = 0;
      [2000, 2350, 2700, 3700].forEach(function (a) { hop += bump(ph(t, a, a + 320)); });
      pipPlace(sc, sc.pipA.x, y0 - 14 * hop * k, 1 - 0.05 * hop, 1 + 0.08 * hop, 1 - ph(t, 5700, 6000));
    }
  }
  function heart(sc, x, y, r, a) {
    var c = sc.c; if (a <= 0.01) return;
    c.globalAlpha = a; c.fillStyle = '#ffb0c4'; c.strokeStyle = '#0A1226'; c.lineWidth = 1.6; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x, y + r); c.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.8, y - r * 1.35, x, y - r * 0.4); c.bezierCurveTo(x + r * 0.8, y - r * 1.35, x + r * 1.7, y - r * 0.2, x, y + r); c.stroke(); c.fill();
    c.globalAlpha = 1; mark(sc, x, y, r * 2);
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
      if (sc.midEl) fade(sc.midEl, 1 - ph(t, 2950, 3150));
      roadRun(sc, t, 900, 2350, ph(t, 2500, 2900));
      sailIn(sc, t, 300, 1900);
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
      fade(sc.oldEl, 1 - smooth(ph(t, 1500, 2150)));
      crossing(sc, t);
      if (t < 2500) roadRun(sc, t, 1100, 2000, ph(t, 2100, 2290));
      if (t < 2290) sailIn(sc, t, 250, 1700); else { sc.boats.textContent = sc.boatsNew; sc.boats.style.transform = sc.boats.style.color = ''; }
      wake(sc, t, 6500);
      if (sc.nx) sc.nx.style.zIndex = t > 6000 ? '2' : ''; // still under the fog until it has cleared
      cardIn(sc, t, 6850);
    } else {
      fade(sc.oldEl, 1 - smooth(ph(t, 2000, 3100)));
      if (sc.midEl) fade(sc.midEl, 1 - ph(t, 4300, 4520)); // the finished picture underneath has her lamp lit
      sailIn(sc, t, 300, 2150, true);
      finaleShow(sc, t);
      cardIn(sc, t, 5900);
    }
    sc.dirty = sc.next;
    if (sc.hand) {
      var u2 = ph(t, HAND.name, HAND.name + 420), name = sc.hand.lastChild;
      // before the tower pick the plate leaves as the veil closes, so it never lies over the card
      fade(name, ph(t, HAND.name, HAND.name + 260) * (sc.pick ? 1 - smooth(ph(t, HAND.veil, HAND.end - 60)) : 1));
      name.style.transform = 'translate(-50%,' + (18 * (1 - back(u2, 1.6))).toFixed(1) + 'px) scale(var(--k))';
      sc.hand.firstChild.style.opacity = smooth(ph(t, HAND.veil, HAND.end)).toFixed(3);
    }
  }

  var api = UI.mapScene = {
    active: false, t: 0, duration: 0, kind: '',
    prepare: prepare,
    warm: warm, // the jobs that paint a scene ahead of time
    // hold the scene at one moment (for filming and tests)
    seek: function (ms) { if (!cur) return false; cur.playing = false; cur.ctx.q.until(3); take(cur, true); render(cur, Math.max(0, Math.min(cur.dur, ms))); return true; },
    play: function () { if (cur) cur.run(); },
    skip: function () { if (cur) { if (cur.ctx.go) handOver(cur, true); else finish(cur); } },
    drop: drop // the kept sprites, given back when a battle starts
  };
})(window);
