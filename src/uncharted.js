/* Lantern Coast - Uncharted Coast, the replay mode. Pure logic (no DOM), runs in the browser and Node after sim.js.
 * Three parts: the coast maker (a new 16x8 map from a seed), the Finds (cards), and the run rules that hook into sim.js.
 * sim.js calls into LC.UN only when G.un is set, so the campaign and the other modes never touch this file. */
(function (root) {
  'use strict';
  var LC = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.LC;
  var COLS = 16, ROWS = 8, WAVES = 15;

  // ---------- share codes ----------
  var ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MASK = 0x3fffffff; // no 0/O or 1/I, so a friend can't misread it
  function codeOf(seed) { var s = '', n = seed & MASK; for (var i = 0; i < 6; i++) { s = ABC.charAt(n & 31) + s; n >>>= 5; } return s; }
  function seedOf(code) {
    var c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/0/g, 'O').replace(/1/g, 'I'), n = 0;
    if (c.length !== 6) return null;
    for (var i = 0; i < 6; i++) { var k = ABC.indexOf(c.charAt(i)); if (k < 0) return null; n = n * 32 + k; }
    return n;
  }

  // ---------- the coast maker ----------
  var LOOKS = ['harbor', 'kelp', 'ice'];
  var LOOK_NAMES = { harbor: 'Sandy harbor', kelp: 'Kelp shallows', ice: 'Frozen pier' };
  var MIN_LEN = 26, MAX_LEN = 38, NEAR = 2.3;

  function pick(rng, a) { return a[Math.floor(rng() * a.length)]; }
  function shuffle(rng, a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function on(c, r) { return c >= 0 && r >= 0 && c < COLS && r < ROWS; }

  // cells covered by a waypoint list, in walking order, on the board only
  function cellsOf(wps) {
    var out = [];
    for (var i = 1; i < wps.length; i++) {
      var x = wps[i - 1][0], y = wps[i - 1][1], bx = wps[i][0], by = wps[i][1], dx = Math.sign(bx - x), dy = Math.sign(by - y);
      for (;;) {
        if (on(x, y)) { var k = y * COLS + x; if (out[out.length - 1] !== k) out.push(k); }
        if (x === bx && y === by) break;
        x += dx; y += dy;
      }
    }
    return out;
  }
  function turnsOf(wps) { var n = 0; for (var i = 2; i < wps.length; i++) if (Math.sign(wps[i][0] - wps[i - 1][0]) !== Math.sign(wps[i - 1][0] - wps[i - 2][0])) n++; return n; }
  function simplify(pts) { // drop waypoints in the middle of a straight run
    var out = [pts[0]];
    for (var i = 1; i < pts.length - 1; i++) {
      var a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      if (!((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]))) out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  // Lanes walk a loose lattice whose columns and rows are at least two apart, so two stretches of road never touch.
  function lattice(rng) {
    var gaps = [2, 2, 2, 2, 2, 2], extra = 1 + Math.floor(rng() * 2), i;
    for (i = 0; i < extra; i++) { var j; do { j = Math.floor(rng() * 6); } while (gaps[j] > 2); gaps[j] = 3; }
    var sum = gaps.reduce(function (a, b) { return a + b; }, 0), x = Math.max(0, Math.floor(rng() * (16 - sum))), xs = [x];
    if (sum === 14) x = xs[0] = rng() < 0.5 ? 0 : 1;
    for (i = 0; i < 6; i++) xs.push(x += gaps[i]);
    var ys = pick(rng, [[1, 3, 5, 7], [1, 3, 5, 7], [1, 3, 5, 7], [1, 4, 6], [2, 4, 6]]);
    return { xs: xs, ys: ys };
  }
  // exits a node offers: [waypoint off the board, extra cells, side]
  function exitsOf(L, i, j) {
    var x = L.xs[i], y = L.ys[j], out = [];
    if (i === 0) out.push([[-1, y], x, 'left']);
    if (i === L.xs.length - 1) out.push([[16, y], 15 - x, 'right']);
    if (j === L.ys.length - 1) out.push([[x, 8], 7 - y, 'bottom']);
    return out;
  }
  // random walk from `from` over unused nodes until it can leave the board with a lane of the wanted length
  function walk(rng, L, used, from, len0, want, budget) {
    var path = [from];
    function go(node, len) {
      if (--budget.n < 0) return null;
      var i = node[0], j = node[1];
      if (len >= MIN_LEN - 6 && path.length > 3) {
        var ex = exitsOf(L, i, j);
        for (var e = 0; e < ex.length; e++) {
          var total = len + ex[e][1];
          if (total >= want - 2 && total <= want + 3 && total >= MIN_LEN && total <= MAX_LEN) return { nodes: path.slice(), exit: ex[e] };
        }
      }
      var nb = shuffle(rng, [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]);
      for (var q = 0; q < 4; q++) {
        var a = nb[q][0], b = nb[q][1];
        if (a < 0 || b < 0 || a >= L.xs.length || b >= L.ys.length || used[a + ',' + b]) continue;
        var step = Math.abs(L.xs[a] - L.xs[i]) + Math.abs(L.ys[b] - L.ys[j]);
        if (len + step > want + 3) continue;
        used[a + ',' + b] = true; path.push(nb[q]);
        var res = go(nb[q], len + step);
        path.pop(); used[a + ',' + b] = false;
        if (res) { res.nodes.forEach(function (n) { used[n[0] + ',' + n[1]] = true; }); return res; }
        if (budget.n < 0) return null;
      }
      return null;
    }
    return go(from, len0);
  }

  function makeLanes(rng) {
    var L = lattice(rng), used = {}, nx = L.xs.length, ny = L.ys.length, entry, start, len;
    L.ys.forEach(function (y, j) { if (y === 1) L.xs.forEach(function (x, i) { if (x < 4) used[i + ',' + j] = true; }); }); // the wave preview sits over that corner
    var side = rng() < 0.72 ? 'top' : 'right';
    if (side === 'top') { var i = 1 + Math.floor(rng() * (nx - 2)); if (used[i + ',0']) return null; start = [i, 0]; entry = [L.xs[i], -1]; len = L.ys[0] + 1; }
    else { var j = Math.floor(rng() * (ny - 1)); if (used[(nx - 1) + ',' + j]) return null; start = [nx - 1, j]; entry = [16, L.ys[j]]; len = 16 - L.xs[nx - 1]; }
    used[start[0] + ',' + start[1]] = true;
    var trunk = [start], node = start, steps = 1 + Math.floor(rng() * 3);
    for (var s = 0; s < steps; s++) {
      var nb = shuffle(rng, [[node[0] + 1, node[1]], [node[0] - 1, node[1]], [node[0], node[1] + 1], [node[0], node[1] + 1]]), moved = false;
      for (var q = 0; q < nb.length && !moved; q++) {
        var a = nb[q][0], b = nb[q][1];
        if (a < 0 || b < 0 || a >= nx || b >= ny || used[a + ',' + b]) continue;
        len += Math.abs(L.xs[a] - L.xs[node[0]]) + Math.abs(L.ys[b] - L.ys[node[1]]);
        node = nb[q]; used[a + ',' + b] = true; trunk.push(node); moved = true;
      }
      if (!moved) return null;
    }
    var budget = { n: 1500 };
    var one = walk(rng, L, used, node, len, 27 + Math.floor(rng() * 9), budget);
    if (!one) return null;
    budget = { n: 1500 };
    var two = walk(rng, L, used, node, len, 27 + Math.floor(rng() * 9), budget);
    if (!two) return null;
    function wps(br) {
      var pts = [entry].concat(trunk.map(function (n) { return [L.xs[n[0]], L.ys[n[1]]]; }), br.nodes.slice(1).map(function (n) { return [L.xs[n[0]], L.ys[n[1]]]; }));
      pts.push(br.exit[0]);
      return simplify(pts);
    }
    var w1 = wps(one), w2 = wps(two);
    function mean(w) { var c = cellsOf(w), t = 0; c.forEach(function (k) { t += (k / COLS) | 0; }); return t / c.length; }
    var swap = mean(w1) < mean(w2); // the higher branch is the sea lane
    return { low: swap ? w2 : w1, high: swap ? w1 : w2, exits: [(swap ? two : one).exit, (swap ? one : two).exit] };
  }

  function buildCoast(rng, look) {
    var lanes = makeLanes(rng);
    if (!lanes) return null;
    var low = cellsOf(lanes.low), high = cellsOf(lanes.high), isLow = {}, isHigh = {};
    low.forEach(function (k) { isLow[k] = true; }); high.forEach(function (k) { isHigh[k] = true; });
    var g = [], shore = [], x, y, k, i;
    var deep = look === 'kelp' ? 3 : look === 'ice' ? 2 : 2;
    var s = 1 + Math.floor(rng() * deep);
    for (x = 0; x < COLS; x++) {
      if (rng() < 0.4) s += rng() < 0.5 ? -1 : 1;
      s = Math.max(1, Math.min(deep + 1, s));
      var cap = s;
      for (y = 1; y < ROWS; y++) if (isLow[y * COLS + x]) { cap = Math.min(cap, y); break; }
      shore.push(Math.max(1, cap));
    }
    var band = (look === 'ice' ? 2 : 1) + Math.floor(rng() * 2);
    for (y = 0; y < ROWS; y++) for (x = 0; x < COLS; x++) {
      k = y * COLS + x;
      g[k] = y < shore[x] ? (y === 0 ? 'D' : 'W') : y < shore[x] + band ? 'S' : 'G';
    }
    // the sea lane: water where it runs beside the sea, sand (flooding at high tide) further inland
    high.forEach(function (k) {
      if (isLow[k]) return;
      var x = k % COLS, y = (k / COLS) | 0;
      if (y >= 1) g[k] = y <= shore[x] + 1 && look !== 'ice' && rng() < 0.75 ? 'W' : g[k] === 'W' ? 'W' : 'S';
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var a = x + d[0], b = y + d[1], q = b * COLS + a;
        if (!on(a, b) || b < 1 || isLow[q] || isHigh[q] || g[q] === 'W') return;
        var roll = rng();
        if (roll < 0.25) g[q] = 'S';
        else if (roll < 0.36 && y <= shore[x] + 2) g[q] = 'W';
      });
    });
    function free(k) { return !isLow[k] && !isHigh[k]; }
    // the lighthouse: a 2x2 of dry ground near where the fog is heading
    var spots = [];
    for (y = 3; y < ROWS - 1; y++) for (x = 0; x < COLS - 1; x++) {
      var ok = true;
      for (i = 0; i < 4; i++) { k = (y + (i >> 1)) * COLS + x + (i & 1); if (!free(k) || g[k] === 'W' || g[k] === 'D') ok = false; }
      if (!ok) continue;
      var near = 99;
      [lanes.low, lanes.high].forEach(function (w) { var e = w[w.length - 1]; near = Math.min(near, Math.abs(Math.max(0, Math.min(15, e[0])) - x - 0.5) + Math.abs(Math.min(7, e[1]) - y - 0.5)); });
      spots.push({ x: x, y: y, s: near - y * 0.5 + rng() * 2 });
    }
    if (!spots.length) return null;
    spots.sort(function (a, b) { return a.s - b.s; });
    var lh = spots[0], taken = {};
    for (i = 0; i < 4; i++) { k = (lh.y + (i >> 1)) * COLS + lh.x + (i & 1); g[k] = 'G'; taken[k] = 1; }
    function touches(k, set) {
      var x = k % COLS, y = (k / COLS) | 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) if (on(x + dx, y + dy) && set[(y + dy) * COLS + x + dx]) return true;
      return false;
    }
    var all = []; for (k = 0; k < COLS * ROWS; k++) all.push(k);
    shuffle(rng, all);
    var houses = [], isHouse = {};
    all.forEach(function (k) {
      var x = k % COLS, y = (k / COLS) | 0;
      if (houses.length >= 5 || y < 2 || !free(k) || taken[k] || g[k] !== 'G' || touches(k, isHouse) || (x === 0 && y === 7)) return;
      houses.push([x, y]); isHouse[k] = 1; taken[k] = 1;
    });
    if (houses.length < 4) return null;
    var lamps = [], isLamp = {};
    all.forEach(function (k) {
      var x = k % COLS, y = (k / COLS) | 0;
      if (lamps.length >= 2 || y < 2 || !free(k) || taken[k] || g[k] !== 'G' || touches(k, isLamp)) return;
      if (!(isLow[k + COLS] || isLow[k - COLS] || (x > 0 && isLow[k - 1]) || (x < 15 && isLow[k + 1]))) return;
      lamps.push([x, y]); isLamp[k] = 1; taken[k] = 1;
    });
    // rocks and docks
    // no lonely ponds: water that doesn't reach the open sea becomes beach
    var sea = {}, stack = [];
    for (x = 0; x < COLS; x++) if (g[x] === 'D' || g[x] === 'W') { sea[x] = 1; stack.push(x); }
    while (stack.length) {
      k = stack.pop();
      [k - COLS, k + COLS, k % COLS ? k - 1 : -1, k % COLS < COLS - 1 ? k + 1 : -1].forEach(function (q) { if (q >= 0 && q < COLS * ROWS && !sea[q] && (g[q] === 'W' || g[q] === 'D')) { sea[q] = 1; stack.push(q); } });
    }
    for (k = 0; k < COLS * ROWS; k++) if (g[k] === 'W' && !sea[k]) g[k] = 'S';
    var rocks = 2 + Math.floor(rng() * 3), docks = 1 + Math.floor(rng() * 3);
    all.forEach(function (k) {
      var x = k % COLS, y = (k / COLS) | 0;
      if (y < 1 || !free(k) || taken[k]) return;
      // a jetty reaches from the shore out into the sea: land behind it, open water in front
      if (docks > 0 && g[k] === 'W' && y < 7 && x > 0 && x < 15 && (g[k + COLS] === 'G' || g[k + COLS] === 'S') && (g[k - COLS] === 'W' || g[k - COLS] === 'D')) { g[k] = 'K'; docks--; taken[k] = 1;
        var n = k + (x < 8 ? 1 : -1); if (free(n) && !taken[n] && g[n] === 'W' && (g[n + COLS] === 'G' || g[n + COLS] === 'S')) { g[n] = 'K'; taken[n] = 1; } // two planks wide reads as a pier, not a crate
      }
      else if (rocks > 0 && g[k] !== 'K' && g[k] !== 'W' && rng() < 0.4) { g[k] = 'R'; rocks--; taken[k] = 1; }
    });
    var rows = [];
    for (y = 0; y < ROWS; y++) rows.push(g.slice(y * COLS, y * COLS + COLS).join(''));
    if (look === 'ice') rows = rows.map(function (r) { return r.replace(/S/g, 'I'); });
    return { look: look, rows: rows, houses: houses, lamps: lamps, lighthouse: [lh.x, lh.y], lamp: { x: lh.x + 1, y: lh.y + 0.4 }, routes: { low: lanes.low, high: lanes.high } };
  }

  // Every rule a coast must keep; returns the broken ones (also used by tools/uncharted-check.mjs on finished coasts).
  function checkCoast(m) {
    var bad = [], low = cellsOf(m.routes.low), high = cellsOf(m.routes.high), L = {}, H = {}, i, k;
    low.forEach(function (k) { L[k] = true; }); high.forEach(function (k) { H[k] = true; });
    var ground = m.rows.join('').split(''), house = {}, lamp = {};
    m.houses.forEach(function (h) { house[h[1] * COLS + h[0]] = 1; });
    m.lamps.forEach(function (h) { lamp[h[1] * COLS + h[0]] = 1; });
    var lh = {}; for (i = 0; i < 4; i++) lh[(m.lighthouse[1] + (i >> 1)) * COLS + m.lighthouse[0] + (i & 1)] = 1;
    if (low.length < MIN_LEN || low.length > MAX_LEN || high.length < MIN_LEN || high.length > MAX_LEN) bad.push('length ' + low.length + '/' + high.length);
    low.concat(high).forEach(function (k) { if (((k / COLS) | 0) === 1 && k % COLS < 4) bad.push('lane under the wave preview'); });
    var trunk = 0; while (trunk < low.length && low[trunk] === high[trunk]) trunk++;
    var shared = low.filter(function (k) { return H[k]; }).length;
    if (trunk < 2 || trunk > 12) bad.push('trunk ' + trunk);
    if (shared !== trunk) bad.push('lanes meet again');
    if (turnsOf(m.routes.low) < 4 || turnsOf(m.routes.high) < 4) bad.push('not winding');
    // no stretch may touch another: a cell's road neighbours are only the cells just before and after it (or across the fork)
    [low, high].forEach(function (lane, n) {
      var at = {}; lane.forEach(function (k, i) { if (at[k] !== undefined) bad.push('crosses itself'); at[k] = i; });
      lane.forEach(function (k, i) {
        var x = k % COLS, y = (k / COLS) | 0;
        [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(function (d) {
          if (!on(x + d[0], y + d[1])) return;
          var q = (y + d[1]) * COLS + x + d[0];
          if (at[q] !== undefined && Math.abs(at[q] - i) !== 1) bad.push('lane ' + n + ' touches itself');
        });
      });
    });
    low.slice(trunk).forEach(function (k) {
      var x = k % COLS, y = (k / COLS) | 0;
      for (var j = trunk; j < high.length; j++) {
        var q = high[j], d = Math.abs(q % COLS - x) + Math.abs(((q / COLS) | 0) - y);
        if (d === 1 && j > trunk + 1 && low.indexOf(k) > trunk + 1) bad.push('the two lanes touch');
      }
    });
    low.concat(high).forEach(function (k) { if (house[k] || lamp[k] || lh[k] || ground[k] === 'R' || ground[k] === 'K') bad.push('lane runs through something'); });
    low.forEach(function (k) { if ((k / COLS) >= 2 && (ground[k] === 'W' || ground[k] === 'D') && !H[k]) bad.push('beach lane in water'); });
    for (var x = 0; x < COLS - 1; x++) if ((L[x] && L[x + 1]) || (H[x] && H[x + 1])) bad.push('lane along the top edge'); // the top row belongs to the sea and the HUD
    [m.routes.low, m.routes.high].forEach(function (w) {
      var a = w[0], z = w[w.length - 1];
      if (!(a[1] < 0 || a[0] > 15)) bad.push('entry edge');
      if (!(z[0] < 0 || z[0] > 15 || z[1] > 7)) bad.push('exit edge');
    });
    // build spots: dry ground (dry at that lane's tide) within reach of the lane
    var nearL = 0, nearH = 0, both = 0;
    for (k = 0; k < COLS * ROWS; k++) {
      if (L[k] || H[k] || lamp[k] || house[k] || lh[k]) continue;
      var ch = ground[k], dry = ch === 'G' || ch === 'R' || ch === 'K', sand = ch === 'S' || ch === 'I';
      if (!dry && !sand) continue;
      var cx = k % COLS, cy = (k / COLS) | 0;
      var within = function (set) { for (var j = 0; j < set.length; j++) { var dx = set[j] % COLS - cx, dy = ((set[j] / COLS) | 0) - cy; if (dx * dx + dy * dy <= NEAR * NEAR) return true; } return false; };
      var a = within(low), b = within(high);
      if (a) nearL++;
      if (b && dry) nearH++;
      if (a && b && dry) both++;
    }
    if (nearL < 20 || nearH < 20 || both < 8) bad.push('build spots ' + nearL + '/' + nearH + '/' + both);
    var docks = 0, wet = 0, sand = 0;
    ground.forEach(function (ch, k) {
      if (ch === 'K') docks++;
      if (ch === 'S' || ch === 'I') sand++;
      if (ch !== 'W' || L[k] || H[k]) return;
      var x = k % COLS, y = (k / COLS) | 0;
      if (high.some(function (q) { return Math.pow(q % COLS - x, 2) + Math.pow(((q / COLS) | 0) - y, 2) <= 2.6; })) wet++;
    });
    if (docks < 1) bad.push('no dock');
    m.rows.forEach(function (r, y) { if (y) r.split('').forEach(function (ch, x) { if (ch === 'K' && !/[SGIR]/.test(m.rows[y + 1] ? m.rows[y + 1].charAt(x) : 'W')) bad.push('a jetty with no shore'); }); });
    if (wet < 3) bad.push('no water spots by the sea lane');
    if (sand < 8) bad.push('too little beach');
    return bad;
  }

  var cache = {}, cacheN = 0;
  function makeCoast(seed) {
    seed = seed & MASK;
    if (cache[seed]) return cache[seed];
    var look = LOOKS[LC.hashStr('look' + seed) % 3], m = null, tries = 0;
    while (!m && tries < 40000) { // a few seeds take many tries; none may ever come up empty
      var rng = LC.mulberry(LC.hashStr('coast:' + seed + ':' + tries));
      tries++;
      var c = buildCoast(rng, look);
      if (c && !checkCoast(c).length) m = c;
    }
    if (!m) throw new Error('no coast for seed ' + seed);
    var code = codeOf(seed);
    m.id = 'u-' + code; m.name = 'Uncharted Coast'; m.code = code; m.seed = seed; m.tries = tries;
    m.tides = makeTides(seed);
    if (cacheN++ > 60) { cache = {}; cacheN = 1; }
    cache[seed] = m;
    return m;
  }

  // the tide turns about every three waves (runs of two to four), then keeps a steady three for "Keep going"
  function makeTides(seed) {
    var rng = LC.mulberry(LC.hashStr('tide:' + seed)), s = '', high = false;
    while (s.length < WAVES) {
      var n = s.length === 0 ? 3 + (rng() < 0.3 ? 1 : 0) : pick(rng, [2, 3, 3, 3, 4]);
      s += new Array(n + 1).join(high ? 'H' : 'L'); high = !high;
    }
    while (s.length < 400) { s += high ? 'HHH' : 'LLL'; high = !high; }
    return s;
  }

  // ---------- waves ----------
  var BASE = { wisp: [11, 0.7], puff: [5, 1.5], crawler: [6, 1.2], snuffer: [4, 1.4], drifter: [5, 1.3], shellback: [3, 1.6] };
  function makeWave(seed, w) {
    var rng = LC.mulberry(LC.hashStr('wave:' + seed + ':' + w)), pool = ['wisp', 'puff'], groups = [], i;
    if (w >= 3) pool.push('crawler'); if (w >= 5) pool.push('snuffer'); if (w >= 6) pool.push('drifter'); if (w >= 8) pool.push('shellback');
    var n = w <= 2 ? 2 : 3, fresh = w === 3 ? 'crawler' : w === 5 ? 'snuffer' : w === 6 ? 'drifter' : w === 8 ? 'shellback' : null;
    for (i = 0; i < n; i++) {
      var t = i === 0 && fresh ? fresh : pick(rng, pool), b = BASE[t];
      var cnt = Math.min(60, Math.max(2, Math.round(b[0] * (0.5 + 0.09 * Math.min(w, 30)) * (i === 0 ? 1 : 0.75))));
      if (w === 1) cnt = i === 0 ? 4 : 2; // a gentle first wave: two or three Harpoons hold it
      groups.push([t, cnt, Math.max(0.3, +(b[1] * (1.15 - 0.025 * Math.min(w, 24))).toFixed(2))]);
    }
    if (w === 10 || (w > WAVES && w % 5 === 0)) groups.unshift(['fogwhale', 1, 1]);
    if (w === WAVES) groups = [['oldfog', 1, 1]].concat(groups);
    return groups;
  }

  // ---------- Finds (the cards) ----------
  var FAMILIES = {
    nets: { name: 'Nets', color: '#5FD6C2', icon: 'fx-net', line: 'Slow the fog, then make it pay for being slow.' },
    blast: { name: 'Blast', color: '#FF9A5A', icon: 'fx-burst', line: 'Make the fog go off like firecrackers.' },
    tide: { name: 'Tide', color: '#74B8FF', icon: 'ui-tide-high', line: 'Turn the high water to your side.' },
    light: { name: 'Light', color: '#FFD25A', icon: 'ui-beam', line: 'Your Burst and your lamps do far more.' },
    shells: { name: 'Shells', color: '#E9B8FF', icon: 'ui-shell', line: 'Earn more, and build in clever ways.' }
  };
  var FAMILY_ORDER = ['nets', 'blast', 'tide', 'light', 'shells'];
  // kind: start (works on its own), combo (counts or links things), rare (changes how you play).
  // need: a tower you must be able to build; after: a card you must hold first (any one of them).
  var CARDS = {};
  function card(id, fam, kind, name, art, desc, extra) {
    var c = { id: id, fam: fam, kind: kind, name: name, art: art, desc: desc };
    for (var k in extra) c[k] = extra[k];
    CARDS[id] = c;
  }
  card('tar', 'nets', 'start', 'Tarred twine', 'flot-tar', 'Slowed or held fog takes 30% more damage from everything.', { need: 'net' });
  card('cold', 'nets', 'start', 'Cold water', 'fx-harpoon', 'Every Harpoon hit slows the fog by 30% for a second and a half.', { need: 'harpoon' });
  card('wide', 'nets', 'start', 'Wide cast', 'cap-net-0', 'Your Nets spread half a tile wider, and their slow lasts a second longer.', { need: 'net' });
  card('haul', 'nets', 'combo', 'Full haul', 'ui-shell', 'Each time one net catches 4 or more fog at once, you get 8 shells.', { need: 'net' });
  card('drag', 'nets', 'combo', 'Snag and drag', 'ui-haul', 'When slowed fog pops, all the fog within two tiles is slowed by half for 3 seconds.', { need: 'net' });
  card('knots', 'nets', 'combo', 'Many knots', 'cap-net-1', 'Slowed fog takes 8% more damage for every Net you have, up to 40%.', { need: 'net' });
  card('holdfast', 'nets', 'rare', 'Held fast', 'cap-kelp-0', 'The first time a net catches a fog, it holds that fog still for two and a half seconds. Giants are too big to hold.', { need: 'net' });
  card('allsnag', 'nets', 'rare', 'Everything snags', 'fx-bell-ring', 'Mortar shells, bell rings and your Burst all slow the fog they hit by 40% for 2 seconds.', {});

  card('kegs', 'blast', 'start', 'Powder kegs', 'fx-burst', 'Fog you pop explodes, hurting all the fog within a tile for a quarter of its own full health.', {});
  card('third', 'blast', 'start', 'Third shell', 'tower-mortar', 'Every third shell from each Mortar does double damage.', { need: 'mortar' });
  card('tips', 'blast', 'start', 'Powder tips', 'cap-harpoon-0', 'Every fourth shot from each Harpoon explodes, hitting all the fog within a tile.', { need: 'harpoon' });
  card('chain', 'blast', 'combo', 'Chain reaction', 'flot-fuse', 'Fog popped by an explosion explodes too, and each link in the chain hits 40% harder.', { after: ['kegs', 'fusep'] });
  card('wreck', 'blast', 'combo', 'Salvage the wreck', 'flot-salvage', 'Fog popped by an explosion or a Mortar shell drops double shells.', { need: 'mortar' });
  card('bigger', 'blast', 'combo', 'Bigger bangs', 'cap-mortar-0', 'Explosions and Mortar blasts reach a little farther for every Mortar you have, up to a whole tile.', { need: 'mortar' });
  card('fusep', 'blast', 'rare', 'Lit fuses', 'flot-wrecker', 'Fog your Burst hits is primed. When it pops, it explodes with all of its full health.', {});
  card('cluster', 'blast', 'rare', 'Cluster shot', 'cap-mortar-1', 'Every Mortar shell splits, so two more blasts land beside the first for half damage.', { need: 'mortar' });

  card('sealegs', 'tide', 'start', 'Sea legs', 'ui-tide-high', 'Waterlogged towers on flooded sand fire 60% faster instead of 40% slower.', {});
  card('gift', 'tide', 'start', 'Gifts from the tide', 'flot-driftwood', 'Every time the tide turns, one of your towers that is still at level 1 gets a free upgrade.', {});
  card('deepw', 'tide', 'start', 'Deep water', 'fx-bell-ring', 'Fog that is wading through water takes 40% more damage.', {});
  card('saltpay', 'tide', 'combo', 'Salt pay', 'ui-shell', 'After every high tide wave, each tower standing in the water pays you 20 shells.', {});
  card('undertow', 'tide', 'combo', 'Undertow', 'flot-slack', 'Waterlogged towers hit 25% harder, and their hits slow the fog by half for 2 seconds.', {});
  card('rising', 'tide', 'combo', 'Rising sea', 'ui-wave', 'Every time the tide turns, all your towers hit 6% harder for the rest of the run.', {});
  card('stilts', 'tide', 'rare', 'Stilts', 'tower-crabpot', 'You can build on flooded sand at high tide, and every tower standing in the water hits 50% harder.', {});
  card('breakers', 'tide', 'rare', 'Breakers', 'ui-storm', 'At high tide the surf crashes every 4 seconds, taking 15% of the full health of all the fog on water.', {});

  card('twin', 'light', 'start', 'Twin beam', 'fx-beam', 'After your Burst lands, it jumps to a second bunch of fog.', {});
  card('glue', 'light', 'start', 'Sticky light', 'flot-lampoil', 'Lit fog moves half as fast.', {});
  card('biglens', 'light', 'start', 'Big lens', 'ui-beam', 'Your Burst covers a much wider pool, and it comes back 3 seconds sooner.', {});
  card('network', 'light', 'combo', 'Lamp network', 'cap-lamppost-0', 'Lamp Posts within 4 tiles of each other share their light. Each one boosts towers 25% more for every partner.', { need: 'lamppost' });
  card('keen', 'light', 'combo', 'Keen eyes', 'flot-lamps', 'Your towers hit lit fog 35% harder, on top of the usual bonus.', {});
  card('warm', 'light', 'combo', 'Warm lamps', 'cap-lamppost-1', 'Your Lamp Posts shine a tile farther, and fog inside their light counts as lit, so towers hit it 30% harder.', { need: 'lamppost' });
  card('catch', 'light', 'combo', 'Good catch', 'ui-pearl', 'A Burst that catches 4 or more fog gets half of its recharge back at once.', {});
  card('sunfire', 'light', 'rare', 'Lantern fire', 'fx-flare', 'Lit fog catches fire and loses a twentieth of its full health every second. Giants lose far less.', {});

  card('interest', 'shells', 'start', 'Harbor interest', 'ui-shell', 'After every wave you earn 1 shell for every 6 you are holding, up to 50.', {});
  card('lonely', 'shells', 'start', 'Lonely watch', 'ui-lives', 'After every wave, each tower with no other tower beside it pays you 6 shells.', {});
  card('refund', 'shells', 'start', 'Fair dealing', 'ui-sell', 'Selling a tower gives back every shell you spent on it, and you get 60 shells now.', {});
  card('purse', 'shells', 'combo', 'Heavy purse', 'ui-pearl', 'Your towers hit 1% harder for every 8 shells you are holding, up to 40%.', {});
  card('elbow', 'shells', 'combo', 'Elbow room', 'ui-endless', 'Towers with no other tower beside them hit 60% harder.', {});
  card('bulk', 'shells', 'combo', 'Bulk order', 'ui-daily', 'Each tower costs 15% less for every tower of the same kind you already have, up to half price.', {});
  card('richc', 'shells', 'combo', 'Rich catch', 'flot-salvage', 'Puffs, Crawlers and Shellbacks drop half as many shells again when you pop them.', {});
  card('twofor', 'shells', 'rare', 'Two for one', 'ui-upgrade', 'When you buy an upgrade, another tower of the same kind and level gets it free.', {});
  var CARD_ORDER = Object.keys(CARDS);

  function held(G, fam) { var n = 0; G.un.list.forEach(function (id) { if (CARDS[id].fam === fam) n++; }); return n; }
  function offerable(G, id) {
    var c = CARDS[id];
    if (G.un.cards[id]) return false;
    if (c.need && G.towerSet.indexOf(c.need) < 0) return false;
    if (c.after && !c.after.some(function (a) { return G.un.cards[a]; })) return false;
    return true;
  }
  // Three cards. They lean toward families you already hold, and one is always from a family you don't lean on.
  function deal(G) {
    var u = G.un, rng = LC.mulberry(LC.hashStr('finds:' + u.seed + ':' + u.offers + ':' + u.redeals)), pool = CARD_ORDER.filter(function (id) { return offerable(G, id); });
    var top = null; FAMILY_ORDER.forEach(function (f) { if (held(G, f) && (!top || held(G, f) > held(G, top))) top = f; });
    function weight(id) {
      var c = CARDS[id], h = held(G, c.fam), w = 1 + Math.min(3, h) * 0.8;
      if (c.kind === 'rare') w *= u.offers < 2 ? 0.2 : 0.5;
      if (c.kind === 'combo') w *= h ? 1.3 : 0.6;
      return w;
    }
    function draw(list) {
      var sum = 0, i; for (i = 0; i < list.length; i++) sum += weight(list[i]);
      var r = rng() * sum;
      for (i = 0; i < list.length; i++) { r -= weight(list[i]); if (r <= 0) return list[i]; }
      return list[list.length - 1];
    }
    var out = [], skip = u.redeals && u.lastDeal || [];
    function add(list) {
      var l = list.filter(function (id) { return out.indexOf(id) < 0 && skip.indexOf(id) < 0; });
      if (l.length) out.push(draw(l));
    }
    if (top) add(pool.filter(function (id) { return CARDS[id].fam !== top; }));
    else { add(pool.filter(function (id) { return CARDS[id].kind === 'start'; })); }
    while (out.length < 3) {
      var before = out.length;
      add(pool.filter(function (id) { return !out.some(function (q) { return CARDS[q].fam === CARDS[id].fam; }) || (top && CARDS[id].fam === top); }));
      if (out.length === before) add(pool);
      if (out.length === before) break;
    }
    shuffle(rng, out);
    u.lastDeal = out.slice();
    return out.map(function (id) { return { id: id }; });
  }
  function offer(G) { var cards = deal(G); if (cards.length) { G.offer = { un: true, cards: cards }; ev(G, { k: 'offer' }); } }
  function pickCard(G, idx) {
    var o = G.offer; if (!o || !o.un || !o.cards[idx]) return null;
    var id = o.cards[idx].id;
    G.offer = null; G.un.cards[id] = true; G.un.list.push(id); G.un.offers++; G.un.redeals = 0;
    if (id === 'refund') { G.shells += 60; G.towers.forEach(function (t) { t.sellPct = 1; }); }
    ev(G, { k: 'picked', id: id });
    return id;
  }
  function redeal(G) {
    if (!G.offer || !G.offer.un || G.un.rerolls < 1) return false;
    G.un.rerolls--; G.un.redeals = 1;
    G.offer = { un: true, cards: deal(G) };
    return true;
  }

  // ---------- run rules ----------
  function ev(G, o) { if (!G.noEvents) { if (G.ev.length > 600) G.ev.length = 0; G.ev.push(o); } }
  function has(G, id) { return !!G.un.cards[id]; }
  function count(G, type) { var n = 0; for (var i = 0; i < G.towers.length; i++) if (G.towers[i].type === type) n++; return n; }
  function alone(G, t) {
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      var r = t.r + dy, c = t.c + dx;
      if (on(c, r) && G.grid[r][c]) return false;
    }
    return true;
  }
  function watery(x, y) { var c = Math.floor(x), r = Math.max(0, Math.min(ROWS - 1, Math.floor(y))); if (c < 0 || c >= COLS) return false; var ch = LC.terrain(c, r); return ch === 'W' || ch === 'D'; }
  function onWater(G, e) { var c = Math.floor(e.x), r = Math.max(0, Math.min(ROWS - 1, Math.floor(e.y))); if (c < 0 || c >= COLS) return false; return watery(e.x, e.y) || (G.tide === 'high' && LC.terrain(c, r) === 'S'); }
  function slow(e, amt, dur) {
    if (e.shell > 0 || e.dead) return;
    var f = 1 - amt;
    if (e.slowT <= 0 || f < e.slowF) e.slowF = f;
    if (dur > e.slowT) e.slowT = dur;
  }
  function slowed(e) { return (e.slowT > 0 && e.slowF < 1) || e.snare > 0; }
  function lit(G, e) { return e.litUntil > G.t; }

  // The difficulty curve. Longer lanes give your towers more time, so their fog is a bit tougher to match.
  var HP = { a: 0.11, b: 0.0085, base: 1.16, keep: 1.13 };
  function hp(G) {
    var w = G.wave, n = Math.min(w, WAVES) - 1;
    var v = HP.base * (1 + HP.a * n + HP.b * n * n) * G.un.lenMul;
    if (w > WAVES) v *= Math.pow(HP.keep, w - WAVES);
    return v;
  }

  // extra damage from the cards, for a hit on fog `e` by tower `t` (t is null for the Burst and for explosions)
  function mult(G, e, t) {
    var m = 1;
    if (slowed(e)) {
      if (has(G, 'tar')) m += 0.3;
      if (has(G, 'knots')) m += Math.min(0.4, 0.08 * count(G, 'net'));
    }
    if (has(G, 'deepw') && onWater(G, e)) m += 0.4;
    if (!t) return m;
    if (has(G, 'keen') && lit(G, e)) m += 0.35;
    if (has(G, 'undertow') && t.wet) m += 0.25;
    if (has(G, 'rising')) m += 0.06 * G.un.turns;
    if (has(G, 'purse')) m += Math.min(0.4, Math.floor(G.shells / 8) * 0.01);
    if (has(G, 'elbow') && alone(G, t)) m += 0.6;
    if (has(G, 'stilts') && G.tide === 'high' && LC.terrain(t.c, t.r) === 'S') m += 0.5;
    return m;
  }
  function hurt(G, e, dmg) { return dmg * mult(G, e, G.un.src); }
  function struck(G, e) { // fog just hit by the current tower
    var t = G.un.src;
    if (t && has(G, 'undertow') && t.wet) slow(e, 0.5, 2);
  }

  function boomR(G, r) { return r + (has(G, 'bigger') ? Math.min(1, 0.25 * count(G, 'mortar')) : 0); }
  // an explosion: `depth` counts the links of a chain
  function explode(G, x, y, r, dmg, depth) {
    r = boomR(G, r);
    var keep = G.un.src, kd = G.un.depth; G.un.src = null; G.un.depth = depth;
    G.un.booms++;
    ev(G, { k: 'boom', x: x, y: y, r: r });
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i]; if (e.dead) continue;
      if ((e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) > r * r + e.d.r * e.d.r * 0.5) continue;
      LC.hit(G, e, dmg * (e.d.boss ? 0.25 : 1));
    }
    G.un.src = keep; G.un.depth = kd;
  }
  function killed(G, e) {
    var u = G.un, extra = 0, byMortar = u.src && u.src.type === 'mortar';
    var rw = Math.round(e.d.reward * G.rewardMul * (G.wave >= 8 ? 0.45 : 1));
    if (has(G, 'wreck') && (byMortar || u.depth > 0)) extra += rw;
    if (has(G, 'richc') && (e.type === 'puff' || e.type === 'crawler' || e.type === 'shellback')) extra += Math.round(rw * 0.5);
    G.shells += extra;
    if (has(G, 'drag') && e.slowT > 0) for (var i = 0; i < G.enemies.length; i++) { var q = G.enemies[i]; if (!q.dead && q !== e && (q.x - e.x) * (q.x - e.x) + (q.y - e.y) * (q.y - e.y) <= 4) slow(q, 0.5, 3); }
    var share = 0;
    if (e.primed) share = 1;
    else if (has(G, 'kegs')) share = 0.25;
    if (!share && u.depth > 0 && has(G, 'chain')) share = 0.25;
    // a blast's own victims only go off with Chain reaction
    if (share && (u.depth === 0 || has(G, 'chain') || e.primed)) {
      var depth = u.depth + 1;
      if (depth <= 8) u.queue.push({ x: e.x, y: e.y, r: 1, dmg: e.maxhp * share * Math.pow(1.4, depth - 1), depth: depth, at: G.t + 0.09 });
    }
  }

  // ---- what the towers do ----
  function fired(G, t, p) { // a tower just launched p
    t.shots = (t.shots || 0) + 1;
    p.own = t;
    if (p.kind === 'mortar' && has(G, 'third') && t.shots % 3 === 0) p.big = 2;
    if (p.kind === 'harpoon' && has(G, 'tips') && t.shots % 4 === 0) p.boom = true;
  }
  function netSpec(G, L) { return has(G, 'wide') ? { dmg: L.dmg, splash: L.splash + 0.5, slow: L.slow, slowT: L.slowT + 1 } : L; }
  function netLanded(G, p, L) {
    var n = 0, r2 = L.splash * L.splash;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i]; if (e.dead) continue;
      var dx = e.x - p.tx, dy = e.y - p.ty;
      if (dx * dx + dy * dy > r2 + e.d.r * e.d.r * 0.5) continue;
      n++;
      if (has(G, 'holdfast') && !e.held && !e.d.boss && !(e.shell > 0)) { e.held = true; e.snare = Math.max(e.snare, 2.5); }
    }
    if (n >= 4 && has(G, 'haul')) { G.shells += 8; G.un.hauls++; ev(G, { k: 'pay', x: p.tx, y: p.ty, v: 8 }); }
  }
  function mortarLanded(G, p, L) {
    var r = boomR(G, L.splash + (G.boost.fuse || 0)), dmg = L.dmg * (p.big || 1);
    G.un.src = p.own;
    LC.splash(G, p.tx, p.ty, r, dmg, 0, 0);
    if (has(G, 'allsnag')) slowArea(G, p.tx, p.ty, r, 0.4, 2);
    ev(G, { k: 'burst', x: p.tx, y: p.ty, r: r });
    if (has(G, 'cluster')) for (var i = 0; i < 2; i++) {
      var a = (p.own.shots * 2.4) + i * 3.14, x = p.tx + Math.cos(a) * 0.9, y = p.ty + Math.sin(a) * 0.9;
      LC.splash(G, x, y, r * 0.75, dmg * 0.5, 0, 0);
      ev(G, { k: 'burst', x: x, y: y, r: r * 0.75 });
    }
  }
  function harpoonLanded(G, p, tgt) {
    if (has(G, 'cold') && tgt && !tgt.dead) slow(tgt, 0.3, 1.5);
    if (p.boom) explode(G, p.tx, p.ty, 1, p.dmg, 1);
  }
  function slowArea(G, x, y, r, amt, dur) {
    for (var i = 0; i < G.enemies.length; i++) { var e = G.enemies[i]; if (!e.dead && (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) <= r * r + 0.1) slow(e, amt, dur); }
  }

  // ---- the Burst ----
  function burst(G, p, hit) {
    var i, e, u = G.un;
    for (i = 0; i < hit.length; i++) {
      e = hit[i];
      if (has(G, 'fusep')) e.primed = true;
      if (has(G, 'allsnag') && !e.dead) slow(e, 0.4, 2);
    }
    if (p.jump) return;
    if (has(G, 'catch') && hit.length >= 4 && G.ab.charges < G.ab.max) G.ab.rech -= G.fl.recharge * 0.5;
    if (has(G, 'twin')) {
      var best = null, bn = -1;
      for (i = 0; i < G.enemies.length; i++) {
        e = G.enemies[i]; if (e.dead || hit.indexOf(e) >= 0) continue;
        var n = 0;
        for (var j = 0; j < G.enemies.length; j++) { var q = G.enemies[j]; if (!q.dead && (q.x - e.x) * (q.x - e.x) + (q.y - e.y) * (q.y - e.y) <= G.fl.r * G.fl.r) n++; }
        if (n > bn) { bn = n; best = e; }
      }
      // the jump waits a moment, so you can see it land
      u.queue.push(best ? { jump: true, x: best.x, y: best.y, power: p.power, at: G.t + 0.3 } : { jump: true, x: p.x, y: p.y, power: p.power, at: G.t + 0.7 });
    }
  }

  // ---- once per step ----
  function tick(G, dt) {
    var u = G.un, i, e;
    for (i = u.queue.length - 1; i >= 0; i--) {
      var q = u.queue[i];
      if (q.at > G.t) continue;
      u.queue.splice(i, 1);
      if (q.jump) LC.landSpot(G, { x: q.x, y: q.y, power: q.power, jump: true });
      else explode(G, q.x, q.y, q.r, q.dmg, q.depth);
    }
    var glue = has(G, 'glue'), fire = has(G, 'sunfire'), warm = has(G, 'warm');
    if (warm) for (i = 0; i < G.towers.length; i++) {
      var t = G.towers[i]; if (t.type !== 'lamppost') continue;
      var rg = LC.lvl(t).range + 1;
      for (var j = 0; j < G.enemies.length; j++) { e = G.enemies[j]; if (!e.dead && (e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y) <= rg * rg) { e.litUntil = Math.max(e.litUntil || 0, G.t + 0.3); e.litMul = Math.max(e.litMul || 0, 0.3); e.revealUntil = Math.max(e.revealUntil, G.t + 0.3); } }
    }
    if (glue || fire) for (i = 0; i < G.enemies.length; i++) {
      e = G.enemies[i]; if (e.dead || !lit(G, e)) continue;
      if (glue) slow(e, 0.5, 0.2);
      if (fire) LC.burn(G, e, e.maxhp * (e.d.boss ? 0.008 : 0.05) * dt);
    }
    if (has(G, 'breakers') && G.tide === 'high' && G.phase === 'wave') {
      u.surf += dt;
      if (u.surf >= 4) {
        u.surf = 0;
        for (i = 0; i < G.enemies.length; i++) {
          e = G.enemies[i]; if (e.dead || !onWater(G, e)) continue;
          ev(G, { k: 'surf', x: e.x, y: e.y });
          LC.burn(G, e, e.maxhp * (e.d.boss ? 0.03 : 0.15));
        }
      }
    }
  }

  // ---- after a wave ----
  function waveEnd(G, w) {
    var u = G.un, v = 0, i;
    if (has(G, 'interest')) v += Math.min(50, Math.floor(G.shells / 6));
    for (i = 0; i < G.towers.length; i++) {
      var t = G.towers[i];
      if (has(G, 'lonely') && alone(G, t)) v += 6;
      if (has(G, 'saltpay') && LC.isWaterlogged(G, t)) v += 20;
    }
    if (v) { G.shells += v; u.paid += v; ev(G, { k: 'finds', v: v }); }
    u.queue.length = 0; u.surf = 0;
  }
  function turned(G) {
    var u = G.un; u.turns++;
    if (has(G, 'gift')) {
      var list = G.towers.filter(function (t) { return t.level === 0; });
      if (list.length) {
        var t = list[LC.hashStr(u.seed + ':gift:' + u.turns) % list.length];
        t.level++; t.flash = 1; ev(G, { k: 'upgrade', t: t });
      }
    }
  }
  function prepped(G, w) { // the next wave is being set up: finds come after every second wave
    if (w % 2 === 0 && w < G.total && G.un.dealtAt < w) { G.un.dealtAt = w; offer(G); }
  }

  // ---- building ----
  function placed(G, t) { if (has(G, 'refund')) t.sellPct = 1; }
  function upgraded(G, t) {
    if (!has(G, 'twofor')) return;
    for (var i = 0; i < G.towers.length; i++) {
      var q = G.towers[i];
      if (q !== t && q.type === t.type && q.level === t.level - 1) {
        if (q.level === 1) q.branch = t.branch;
        q.level++; q.flash = 1; ev(G, { k: 'upgrade', t: q });
        return;
      }
    }
  }
  function cost(G, type, base) { return has(G, 'bulk') ? Math.round(base * (1 - Math.min(0.5, 0.15 * count(G, type)))) : base; }
  function wetRate(G) { return has(G, 'sealegs') ? 1.6 : 0.6; }
  // extra Lamp Post boost from the network
  function lampBoost(G, t) {
    if (!has(G, 'network')) return 0;
    var n = 0;
    for (var i = 0; i < G.towers.length; i++) { var q = G.towers[i]; if (q !== t && q.type === 'lamppost' && (q.c - t.c) * (q.c - t.c) + (q.r - t.r) * (q.r - t.r) <= 16) n++; }
    return 0.25 * n;
  }
  function burstR(G) { return G.fl.r + (has(G, 'biglens') ? 0.7 : 0); }
  function recharge(G) { return G.fl.recharge - (has(G, 'biglens') ? 3 : 0); }

  // ---------- starting a run ----------
  var LENT = ['harpoon', 'net', 'mortar', 'lamppost', 'bell']; // always on hand here, so every family of finds has something to work with
  function towersFor(unlocked) {
    var u = unlocked || LC.TOWER_ORDER;
    return LC.TOWER_ORDER.filter(function (t) { return LENT.indexOf(t) >= 0 || u.indexOf(t) >= 0; });
  }
  function register(m) { LC.MAPS[m.id] = m; return m; }
  function newRun(opts) {
    var m = register(makeCoast(opts.seed)), waves = [null], w;
    for (w = 1; w <= WAVES; w++) waves.push(makeWave(m.seed, w));
    var def = { n: 0, name: 'Uncharted Coast', sub: '', map: m.id, towers: null, lens: true, tides: m.tides, shells: 170, hpGrow: 0, hpGrow2: 1e-9, bonus: 1, cmul: 1, total: WAVES, newTower: null, newEnemy: null, waves: waves };
    var G = LC.newGame({ seed: m.seed, def: def, towers: opts.towers || towersFor(), noEvents: !!opts.noEvents, keeper: !!opts.keeper });
    var len = (cellsOf(m.routes.low).length + cellsOf(m.routes.high).length) / 2;
    G.un = { seed: m.seed, code: m.code, look: m.look, lenMul: Math.pow(len / 31, 0.6), cards: {}, list: [], offers: 0, redeals: 0, lastDeal: null, rerolls: 1, dealtAt: 0, turns: 0, queue: [], depth: 0, src: null, booms: 0, hauls: 0, paid: 0, surf: 0, keep: false };
    G.ab.bellOK = true;
    G.speedMul = 1.1 * 1.12;
    return G;
  }
  // after winning, carry on: more waves, each tougher than the last
  function keepGoing(G) {
    if (!G.un || G.phase !== 'victory' || G.un.keep) return false;
    G.un.keep = true; G.total = 9999; G.phase = 'prep'; G.countdownOn = false; G.countdown = 0;
    extend(G, G.wave + 3);
    var w = G.wave, nt = LC.tideFor(G, w + 1);
    if (nt !== G.tide) { G.tide = nt; G.haul = 1; G.turnHold = false; turned(G); ev(G, { k: 'tide', tide: nt }); }
    offer(G);
    return true;
  }
  function extend(G, to) { for (var w = 1; w <= to; w++) if (!G.waves[w]) G.waves[w] = makeWave(G.un.seed, w); }

  function shareText(G, url) {
    var n = G.wavesCleared, sq = '';
    for (var i = 1; i <= WAVES; i++) sq += i <= n ? '\uD83D\uDFE8' : '\u2B1B';
    return 'Lantern Coast \u00B7 Uncharted Coast ' + G.un.code + '\n' + (n >= WAVES ? 'I held the coast for ' + n + ' waves!' : 'I held out for ' + n + ' of ' + WAVES + ' waves.') +
      (G.un.list.length ? '\nMy finds: ' + G.un.list.map(function (id) { return CARDS[id].name; }).join(', ') : '') + '\n' + sq + '\nCan you beat it?' + (url ? '\n' + url : '');
  }

  var UN = {
    WAVES: WAVES, COLS: COLS, ROWS: ROWS, LOOKS: LOOKS, LOOK_NAMES: LOOK_NAMES, CARDS: CARDS, CARD_ORDER: CARD_ORDER, FAMILIES: FAMILIES, FAMILY_ORDER: FAMILY_ORDER, HP: HP,
    codeOf: codeOf, seedOf: seedOf, makeCoast: makeCoast, checkCoast: checkCoast, cellsOf: cellsOf, makeWave: makeWave, towersFor: towersFor, newRun: newRun, keepGoing: keepGoing, extend: extend,
    pickCard: pickCard, redeal: redeal, deal: deal, offer: offer, offerable: offerable, shareText: shareText,
    hp: hp, hurt: hurt, struck: struck, killed: killed, fired: fired, netSpec: netSpec, netLanded: netLanded, mortarLanded: mortarLanded, harpoonLanded: harpoonLanded,
    burst: burst, burstR: burstR, recharge: recharge, tick: tick, waveEnd: waveEnd, turned: turned, prepped: prepped, placed: placed, upgraded: upgraded, cost: cost, wetRate: wetRate, lampBoost: lampBoost,
    slowArea: slowArea, has: has
  };
  LC.UN = UN;
  if (typeof module !== 'undefined' && module.exports) module.exports = UN;
})(typeof window !== 'undefined' ? window : globalThis);
