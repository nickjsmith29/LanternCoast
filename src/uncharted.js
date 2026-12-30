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
  var MIN_LEN = 26, MAX_LEN = 38, NEAR = 2.3, HOME = 7, APART = 10;
  var SIDE_EXIT = 5; // a lane leaving by the left or right edge does so no lower than this row: the Burst and Start buttons sit below
  // tiles (across plus down) from where a lane leaves the board to the middle of the lighthouse
  function apart(a, b) { var x = endsAt([a]), y = endsAt([b]); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]); } // both ways head for the same village
  function endsAt(w) { var z = w[w.length - 1]; return [Math.max(0, Math.min(COLS - 1, z[0])), Math.max(0, Math.min(ROWS - 1, z[1]))]; }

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
    if (i === 0 && y <= SIDE_EXIT) out.push([[-1, y], x, 'left']);
    if (i === L.xs.length - 1 && y <= SIDE_EXIT) out.push([[16, y], 15 - x, 'right']);
    if (j === L.ys.length - 1) out.push([[x, 8], 7 - y, 'bottom']);
    return out;
  }
  // random walk from `from` over unused nodes until it can leave the board with a lane of the wanted length
  function walk(rng, L, used, from, len0, want, budget, mate) { // mate: where the other lane comes out
    var path = [from];
    function go(node, len) {
      if (--budget.n < 0) return null;
      var i = node[0], j = node[1];
      if (len >= MIN_LEN - 6 && path.length > 3) {
        var ex = exitsOf(L, i, j);
        for (var e = 0; e < ex.length; e++) {
          var total = len + ex[e][1];
          if (total >= want - 2 && total <= want + 3 && total >= MIN_LEN && total <= MAX_LEN && !(mate && apart(ex[e][0], mate) > APART)) return { nodes: path.slice(), exit: ex[e] };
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
    var two = walk(rng, L, used, node, len, 27 + Math.floor(rng() * 9), budget, one.exit[0]);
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
      var near = 0;
      [lanes.low, lanes.high].forEach(function (w) { var e = endsAt(w); near = Math.max(near, Math.abs(e[0] - x - 0.5) + Math.abs(e[1] - y - 0.5)); });
      if (near > HOME) continue;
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
    var ends = [endsAt(lanes.low), endsAt(lanes.high)];
    function toEnd(k) { return Math.min.apply(null, ends.map(function (z) { return Math.abs(z[0] - k % COLS) + Math.abs(z[1] - ((k / COLS) | 0)); })); }
    var village = all.slice().sort(function (a, b) { return Math.min(toEnd(a), 4) - Math.min(toEnd(b), 4); });
    village.forEach(function (k) {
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
    [m.routes.low, m.routes.high].forEach(function (w) { var z = endsAt(w); if (Math.abs(z[0] - m.lighthouse[0] - 0.5) + Math.abs(z[1] - m.lighthouse[1] - 0.5) > HOME) bad.push('a lane ends far from the lighthouse'); });
    if (low.length < MIN_LEN || low.length > MAX_LEN || high.length < MIN_LEN || high.length > MAX_LEN) bad.push('length ' + low.length + '/' + high.length);
    low.concat(high).forEach(function (k) { if (((k / COLS) | 0) === 1 && k % COLS < 4) bad.push('lane under the wave preview'); });
    var trunk = 0; while (trunk < low.length && low[trunk] === high[trunk]) trunk++;
    var shared = low.filter(function (k) { return H[k]; }).length;
    if (trunk < 2 || trunk > 12) bad.push('trunk ' + trunk);
    if (shared !== trunk) bad.push('lanes meet again');
    if (bad.length) return bad; // the cheap rules first: the maker only needs to know it failed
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
      if ((z[0] < 0 || z[0] > 15) && z[1] > SIDE_EXIT) bad.push('a lane ends under the Burst or Start button');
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
    var reachL = reach(low, true), reachH = reach(high, false);
    if (reachL < 58 || reachH < 53) bad.push('the good spots cover too little ' + reachL + '/' + reachH);
    // the lane tiles the eight best places can reach, added up
    function reach(lane, sandOk) {
      var sc = [], q, j;
      for (q = 0; q < COLS * ROWS; q++) {
        var ch = ground[q];
        if (L[q] || H[q] || lamp[q] || house[q] || lh[q] || !(ch === 'G' || ch === 'R' || ch === 'K' || (sandOk && (ch === 'S' || ch === 'I')))) continue;
        var n = 0; for (j = 0; j < lane.length; j++) { var dx = lane[j] % COLS - q % COLS, dy = ((lane[j] / COLS) | 0) - ((q / COLS) | 0); if (dx * dx + dy * dy <= NEAR * NEAR) n++; }
        sc.push(n);
      }
      sc.sort(function (a, b) { return b - a; });
      return sc.slice(0, 8).reduce(function (a, b) { return a + b; }, 0);
    }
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

  var cache = {}, cacheN = 0, part = {}; // part: how far the maker has got with a seed it is making in slices
  function makeCoast(seed) { return someCoast(seed); }
  // The coast, or null if it isn't ready after `ms` of work: call again to carry on. A few seeds take thousands of tries,
  // so a screen can make them a slice at a time without freezing. Same seed, same coast, however it is sliced.
  function someCoast(seed, ms) {
    seed = seed & MASK;
    if (cache[seed]) return cache[seed];
    var look = LOOKS[LC.hashStr('look' + seed) % 3], m = null, tries = part[seed] || 0, until = ms === undefined ? 0 : Date.now() + ms;
    while (!m && tries < 40000) { // none may ever come up empty
      var rng = LC.mulberry(LC.hashStr('coast:' + seed + ':' + tries));
      tries++;
      var c = buildCoast(rng, look);
      if (c && !checkCoast(c).length) m = c;
      else if (until && Date.now() >= until) { part[seed] = tries; return null; }
    }
    delete part[seed];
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
  card('tar', 'nets', 'start', 'Tarred twine', 'flot-tar', 'Your towers hit slowed or held fog 30% harder.', { need: 'net' });
  card('cold', 'nets', 'start', 'Cold water', 'fx-harpoon', 'Every Harpoon hit slows the fog by 30% for a second and a half. Counts as a Nets find.', { need: 'harpoon' });
  card('spear', 'nets', 'start', 'Spear and net', 'cap-harpoon-1', 'A Harpoon right beside a Net hits slowed fog 70% harder.', { need: 'net' });
  card('haul', 'nets', 'combo', 'Full haul', 'fx-net', 'Each time one net catches 4 or more fog at once, you get 8 shells.', { need: 'net' });
  card('drag', 'nets', 'combo', 'Snag and drag', 'ui-haul', 'When slowed fog pops, all the fog within two tiles is slowed by half for 3 seconds.', { need: 'net' });
  card('knots', 'nets', 'combo', 'Many knots', 'cap-net-1', 'Your towers hit slowed fog 8% harder for every Net you have, up to 40%.', { need: 'net' });
  card('holdfast', 'nets', 'rare', 'Held fast', 'cap-kelp-0', 'The first time a net catches a fog, it holds that fog still for two and a half seconds. Giants are too big to hold.', { need: 'net' });
  card('allsnag', 'nets', 'rare', 'Everything snags', 'fx-bell-ring', 'Mortar shells, bell rings and your Burst all slow the fog they hit by 40% for 2 seconds.', {});

  card('kegs', 'blast', 'start', 'Powder kegs', 'fx-burst', 'Fog you pop explodes, hurting fog within a tile for a quarter of its health. Giants shrug off most of it, and only Chain reaction spreads it.', {});
  card('crossfire', 'blast', 'start', 'Crossfire', 'tower-mortar', 'A Mortar with a Harpoon right beside it fires 60% faster.', { need: 'mortar' });
  card('tips', 'blast', 'start', 'Powder tips', 'cap-harpoon-0', 'Every fourth shot from each Harpoon explodes, hitting all the fog within a tile.', { need: 'harpoon' });
  card('chain', 'blast', 'combo', 'Chain reaction', 'flot-fuse', 'Fog popped by an explosion explodes too, for an eighth of its own health.', { after: ['kegs', 'fusep'] });
  card('wreck', 'blast', 'combo', 'Salvage the wreck', 'flot-salvage', 'Fog popped by an explosion or a Mortar shell drops double shells.', { need: 'mortar' });
  card('bigger', 'blast', 'combo', 'Bigger bangs', 'cap-mortar-0', 'Explosions and Mortar blasts reach a little farther for every Mortar you have, up to a whole tile.', { need: 'mortar' });
  card('fusep', 'blast', 'rare', 'Lit fuses', 'flot-wrecker', 'Your Burst primes the fog it hits. When that fog pops, it explodes as hard as its own full health.', {});
  card('cluster', 'blast', 'rare', 'Cluster shot', 'cap-mortar-1', 'Every Mortar shell splits, so two more blasts land beside the first for half damage.', { need: 'mortar' });

  card('sealegs', 'tide', 'start', 'Sea legs', 'ui-tide-high', 'Waterlogged towers on flooded sand fire twice as fast instead of 40% slower.', {});
  card('gift', 'tide', 'start', 'Gifts from the tide', 'flot-driftwood', 'Every time the tide turns, two of your towers that are still at level 1 get a free upgrade.', {});
  card('deepw', 'tide', 'start', 'Deep water', 'cap-crabpot-0', 'Your towers hit fog wading through water 70% harder. That matters most at high tide, when the fog comes in across the water.', {});
  card('saltpay', 'tide', 'combo', 'Salt pay', 'ui-shell', 'After every high tide wave, each tower standing on flooded sand pays you 35 shells.', {});
  card('undertow', 'tide', 'combo', 'Undertow', 'flot-slack', 'Waterlogged towers hit 60% harder, and their hits slow the fog by half for 2 seconds.', {});
  card('rising', 'tide', 'combo', 'Rising sea', 'ui-wave', 'Each time the tide turns from now on, all your towers hit 14% harder for the rest of the run.', {});
  card('stilts', 'tide', 'rare', 'Stilts', 'tower-crabpot', 'At high tide you can build on flooded sand, except Tide Mills. Towers standing on it hit twice as hard.', {});
  card('breakers', 'tide', 'rare', 'Breakers', 'ui-storm', 'At high tide the surf crashes every 4 seconds, taking a quarter of the health of all fog on water. Giants lose much less.', {});

  card('twin', 'light', 'start', 'Twin beam', 'ui-twin', 'After your Burst lands, it jumps to a second bunch of fog.', {});
  card('glue', 'light', 'start', 'Sticky light', 'flot-lampoil', 'Lit fog moves half as fast, unless it\'s a Shellback still in its shell.', {});
  card('biglens', 'light', 'start', 'Big lens', 'ui-beam', 'Your Burst covers a much wider pool, and it comes back 3 seconds sooner.', {});
  card('network', 'light', 'combo', 'Lamp network', 'cap-lamppost-0', 'Lamp Posts within 4 tiles of each other share their light. For each partner, towers beside them fire 25% faster.', { need: 'lamppost' });
  card('keen', 'light', 'combo', 'Keen eyes', 'flot-lamps', 'Your towers hit lit fog 35% harder, on top of the usual bonus.', {});
  card('warm', 'light', 'combo', 'Warm lamps', 'cap-lamppost-1', 'Your Lamp Posts shine a tile farther, and fog inside their light counts as lit, so towers hit it 30% harder.', { need: 'lamppost' });
  card('catch', 'light', 'combo', 'Good catch', 'lens-recharge', 'A Burst that catches 4 or more fog gets half of its recharge back at once.', {});
  card('sunfire', 'light', 'rare', 'Lantern fire', 'fx-flare', 'Lit fog catches fire and loses a twentieth of its full health every second. Giants lose far less.', {});

  card('crew', 'shells', 'start', 'Mixed crew', 'bld-shipwright', 'After every wave you earn 7 shells for each different kind of tower you have.', {});
  card('lonely', 'shells', 'start', 'Lonely watch', 'ui-lives', 'After every wave, each tower with no other tower beside it pays you 6 shells.', {});
  card('refund', 'shells', 'start', 'Fair dealing', 'ui-sell', 'Selling a tower gives back every shell you spent on it, and you get 60 shells now.', {});
  card('purse', 'shells', 'combo', 'Heavy purse', 'ui-pearl', 'Your towers hit 1% harder for every 8 shells you are holding, up to 40%.', {});
  card('elbow', 'shells', 'combo', 'Elbow room', 'ui-endless', 'Towers with no other tower beside them hit 60% harder.', {});
  card('bulk', 'shells', 'combo', 'Bulk order', 'ui-daily', 'Each tower costs 15% less for every tower of the same kind you already have, up to half price.', {});
  card('richc', 'shells', 'combo', 'Rich catch', 'bld-netloft', 'Puffs, Crawlers and Shellbacks drop half as many shells again when you pop them.', {});
  card('twofor', 'shells', 'rare', 'Two for one', 'ui-upgrade', 'When you buy an upgrade, another tower of the same kind and level gets it free.', {});
  var CARD_ORDER = Object.keys(CARDS);

  // finds that truly feed each other, and what the pair is called when you complete it
  var COMBOS = [
    ['kegs', 'chain', 'String of firecrackers'], ['fusep', 'chain', 'One big bang'], ['fusep', 'twin', 'Double fuse'],
    ['cluster', 'bigger', 'Rolling thunder'], ['cluster', 'wreck', 'Salvage storm'], ['crossfire', 'cluster', 'Gun deck'],
    ['tar', 'cold', 'Tar and frost'], ['tar', 'allsnag', 'Everything sticks'], ['spear', 'cold', 'Fish in a barrel'], ['spear', 'holdfast', 'Sitting targets'], ['knots', 'cold', 'Tight knots'], ['cold', 'drag', 'One big tangle'], ['haul', 'holdfast', 'Fat nets'],
    ['sealegs', 'stilts', 'Village on stilts'], ['sealegs', 'undertow', 'Rip tide'], ['sealegs', 'saltpay', 'Salt harvest'], ['stilts', 'saltpay', 'Salt farm'], ['gift', 'rising', 'Spring tide'],
    ['sunfire', 'glue', 'Slow roast'], ['sunfire', 'biglens', 'Second sunrise'], ['twin', 'catch', 'Light without end'], ['twin', 'sunfire', 'Twin bonfires'], ['keen', 'sunfire', 'Nowhere to hide'], ['glue', 'tar', 'Stuck fast'],
    ['lonely', 'elbow', 'The lone keepers']
  ];
  // the pair a find makes with one you already hold, as [other find, name of the pair], or null
  function comboWith(cards, id) {
    for (var i = 0; i < COMBOS.length; i++) { var c = COMBOS[i]; if (c[0] === id && cards[c[1]]) return [c[1], c[2]]; if (c[1] === id && cards[c[0]]) return [c[0], c[2]]; }
    return null;
  }

  function held(G, fam) { var n = 0; G.un.list.forEach(function (id) { if (CARDS[id].fam === fam) n++; }); return n; }
  function offerable(G, id) {
    var c = CARDS[id];
    if (G.un.cards[id]) return false;
    if (c.need && G.towerSet.indexOf(c.need) < 0) return false;
    if (c.after && !c.after.some(function (a) { return G.un.cards[a]; })) return false;
    if ((id === 'spear' || id === 'crossfire') && G.towerSet.indexOf('harpoon') < 0) return false;
    if (HIGH_WATER[id] && !tideAhead(G, false)) return false;
    if (TIDE_TURNS[id] && !tideAhead(G, true)) return false;
    return true;
  }
  var HIGH_WATER = { sealegs: 1, saltpay: 1, undertow: 1, stilts: 1, breakers: 1 }, TIDE_TURNS = { gift: 1, rising: 1 };
  // is there still a high tide (or, with `turns`, a turn of the tide) to come? Endless waves count once you've chosen Keep going
  function tideAhead(G, turns) {
    if (G.un.keep) return true;
    for (var w = G.wave + (turns ? 2 : 1); w <= G.total; w++) if (turns ? LC.tideFor(G, w) !== LC.tideFor(G, w - 1) : LC.tideFor(G, w) === 'high') return true;
    return false;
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
    var id = o.cards[idx].id, pair = comboWith(G.un.cards, id);
    G.offer = null; G.un.cards[id] = true; G.un.list.push(id); G.un.offers++; G.un.redeals = 0;
    if (id === 'refund') { G.shells += 60; note(G, id, 60); G.towers.forEach(function (t) { t.sellPct = 1; }); }
    if (pair) ev(G, { k: 'combo', name: pair[1], a: pair[0], b: id });
    ev(G, { k: 'picked', id: id });
    offerOwed(G); // two can be waiting after a wave was called early
    return id;
  }
  function redeal(G) {
    if (!G.offer || !G.offer.un || G.un.rerolls < 1) return false;
    G.un.rerolls--; G.un.redeals = 1;
    G.offer = { un: true, cards: deal(G) };
    return true;
  }

  // past the fifteenth wave, shells can buy another find; each one costs more than the last
  function price(G) { return 250 + 150 * G.un.bought; }
  function canBuy(G) { return !!(G.un.keep && G.phase === 'prep' && !G.offer && G.shells >= price(G) && CARD_ORDER.some(function (id) { return offerable(G, id); })); }
  function buyFind(G) {
    if (!canBuy(G)) return false;
    G.shells -= price(G); G.un.bought++; G.un.offers++; offer(G);
    return true;
  }

  // ---------- what each find has done, for the end screen ----------
  function note(G, id, n) { G.un.stat[id] = (G.un.stat[id] || 0) + (n === undefined ? 1 : n); }
  // counts a fog once for a find, however often the find touches it
  function mark(G, e, id) { if (SLOWERS[id] && e.shell > 0) return; var m = e.aid || (e.aid = {}); if (!m[id]) { m[id] = 1; if (SLOWERS[id] || id === 'warm') note(G, id); } }
  var SLOWERS = { cold: 1, drag: 1, holdfast: 1, allsnag: 1, glue: 1 };
  var SHELLERS = { haul: 1, wreck: 1, saltpay: 1, lonely: 1, crew: 1, richc: 1, refund: 1 };
  function did(G, id) { var t = didSoFar(G, id); return G.phase === 'victory' || G.phase === 'defeat' ? t.replace(/ yet$/, '') : t; }
  function didSoFar(G, id) {
    var n = G.un.stat[id] || 0, f = function (one, many) { return n === 1 ? one : many; };
    if (SHELLERS[id]) return n ? 'Paid you ' + n + ' shells' : 'Hasn\'t paid out yet';
    if (id === 'bulk' || id === 'twofor') return n ? 'Saved you ' + n + ' shells' : 'Hasn\'t saved you any shells yet';
    if (SLOWERS[id]) return n ? 'Slowed ' + n + ' fog' : 'Hasn\'t slowed any fog yet';
    if (id === 'gift') return n ? 'Gave ' + n + f(' free upgrade', ' free upgrades') : 'No free upgrades yet';
    if (id === 'catch') return n ? 'Gave your Burst back early ' + n + f(' time', ' times') : 'Hasn\'t caught a big enough crowd yet';
    if (id === 'twin') return n ? 'Its second beam caught ' + n + ' fog' : 'Hasn\'t made a second beam yet';
    if (id === 'biglens') return n ? 'Caught ' + n + ' fog a smaller pool would miss' : 'No extra fog caught yet';
    if (id === 'network') return n ? 'Linked ' + n + ' Lamp Posts' : 'No Lamp Posts linked yet';
    if (id === 'cluster') return n ? 'Added ' + n + f(' extra blast', ' extra blasts') : 'No extra blasts yet';
    if (id === 'warm') return n ? 'Lit up ' + n + ' fog' : 'Hasn\'t lit any fog yet';
    return n ? 'Helped pop ' + n + ' fog' : 'Hasn\'t helped pop any fog yet';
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
  function beside(G, t, type) {
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var r = t.r + dy, c = t.c + dx;
      if ((dx || dy) && on(c, r) && G.grid[r][c] && G.grid[r][c].type === type) return true;
    }
    return false;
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
  // `wave` shapes it: more pressure from 6 to 9 and 11 to 14, less on the three waves that bring something new and big.
  var HP = { a: 0.12, b: 0.02, base: 1.16, keep: 1.24, wave: [1, 1, 1, 0.85, 0.86, 0.88, 0.76, 0.92, 0.99, 1.04, 0.76, 1.3, 1.68, 2.1, 2.39, 1.17], whale: 0.75, oldfog: 0.5, oldfogLives: 12 };
  function hp(G) {
    var w = G.wave, n = Math.min(w, WAVES) - 1;
    var v = HP.base * (1 + HP.a * n + HP.b * n * n) * G.un.lenMul * HP.wave[Math.min(w, WAVES)];
    if (w > WAVES) v *= Math.pow(HP.keep, w - WAVES) / HP.wave[WAVES];
    return v;
  }
  // "Keep going": every three waves something new joins in, and it stays
  var TWISTS = [
    { id: 'quick', name: 'Quick water', line: 'The fog moves a fifth faster from now on.' },
    { id: 'hides', name: 'Thick hides', line: 'Every fog now shrugs off a little of each hit.' },
    { id: 'dark', name: 'Dark lanterns', line: 'Snuffers slip into every wave. Light them up.' },
    { id: 'whales', name: 'Whale road', line: 'A Fog Whale leads every wave now.' },
    { id: 'night', name: 'The longest night', line: 'The fog is half as tough again, and keeps getting tougher every three waves.' }
  ];
  function twistsAt(w) { return Math.max(0, Math.min(TWISTS.length, Math.floor((w - WAVES - 1) / 3) + 1)); }
  function newTwist(w) { var i = (w - WAVES - 1) / 3; return w > WAVES && i % 1 === 0 && TWISTS[i] || null; }
  function twisted(G, id) { var n = twistsAt(G.wave); for (var i = 0; i < n; i++) if (TWISTS[i].id === id) return true; return false; }
  // "Keep going" fades rather than snaps: however hard a wave hits, it takes no more than WAVE_MOST lives, so a strong
  // run lasts another wave or two after the first bad one. Returns the lives this leak really costs.
  var WAVE_MOST = 6;
  function leak(G, n) {
    var u = G.un;
    if (!u.keep || G.wave <= WAVES) return n;
    if (u.hurtW !== G.wave) { u.hurtW = G.wave; u.hurtN = 0; u.spared = false; }
    var k = Math.min(n, WAVE_MOST - u.hurtN); u.hurtN += k;
    if (k < n && G.lives > k && !u.spared) { u.spared = true; ev(G, { k: 'spared' }); }
    return k;
  }
  // one fog, as this run makes it
  function foe(G, e) {
    var d = e.d, k = 1;
    if (d.boss) k = d === LC.ENEMY_DEFS.oldfog || e.type === 'oldfog' ? HP.oldfog : HP.whale;
    if (G.wave > WAVES) {
      if (twisted(G, 'night')) k *= Math.pow(1.5, 1 + Math.floor((G.wave - (WAVES + 1 + 3 * (TWISTS.length - 1))) / 3)); // and again every three waves, so no run lasts for ever
      var quick = twisted(G, 'quick'), hides = twisted(G, 'hides');
      if (quick || hides) { d = Object.assign({}, d); if (quick) d.speed *= 1.2; if (hides) d.armor += 3; e.d = d; }
    }
    if (e.type === 'oldfog') { e.d = d = Object.assign({}, d); d.lives = HP.oldfogLives; }
    e.hp = e.maxhp = e.hp * k; e.shell *= k; e.maxshell *= k;
  }
  function waveFor(G, w) {
    var list = makeWave(G.un.seed, w), n = twistsAt(w);
    for (var i = 0; i < n; i++) {
      if (TWISTS[i].id === 'dark') list.push(['snuffer', Math.min(30, 6 + Math.floor((w - WAVES) / 2)), 0.6]);
      if (TWISTS[i].id === 'whales' && !list.some(function (g) { return g[0] === 'fogwhale'; })) list.unshift(['fogwhale', 1, 1]);
    }
    return list;
  }

  // extra damage from the cards, for a hit on fog `e` by tower `t` (t is null for the Burst and for explosions)
  function mult(G, e, t) {
    var m = 1;
    function add(id, v) { if (v > 0) { m += v; mark(G, e, id); } }
    if (slowed(e)) {
      if (has(G, 'tar')) add('tar', 0.3);
      if (has(G, 'knots')) add('knots', Math.min(0.4, 0.08 * count(G, 'net')));
    }
    if (has(G, 'deepw') && onWater(G, e)) add('deepw', 0.7);
    if (!t) return m;
    if (has(G, 'spear') && t.type === 'harpoon' && slowed(e) && beside(G, t, 'net')) add('spear', 0.7);
    if (has(G, 'crossfire') && t.type === 'mortar' && beside(G, t, 'harpoon')) mark(G, e, 'crossfire');
    if (has(G, 'sealegs') && t.wet) mark(G, e, 'sealegs');
    if (has(G, 'keen') && lit(G, e)) add('keen', 0.35);
    if (has(G, 'undertow') && t.wet) add('undertow', 0.6);
    if (has(G, 'rising')) add('rising', 0.14 * G.un.rise);
    if (has(G, 'purse')) add('purse', Math.min(0.4, Math.floor(G.shells / 8) * 0.01));
    if (has(G, 'elbow') && alone(G, t)) add('elbow', 0.6);
    if (has(G, 'stilts') && G.tide === 'high' && LC.terrain(t.c, t.r) === 'S') add('stilts', 1);
    return m;
  }
  function hurt(G, e, dmg) { return dmg * mult(G, e, G.un.src); }
  function struck(G, e) { // fog just hit by the current tower
    var t = G.un.src;
    if (t && has(G, 'undertow') && t.wet) slow(e, 0.5, 2);
  }

  // damage that takes a share of a fog's health would never fall behind, so past the fifteenth wave it wears off
  function share_(G) { return G.wave > WAVES ? Math.pow(0.82, G.wave - WAVES) : 1; }
  function boomR(G, r) { return r + (has(G, 'bigger') ? Math.min(1, 0.25 * count(G, 'mortar')) : 0); }
  // an explosion: `depth` counts the links of a chain
  function explode(G, x, y, r, dmg, depth, by) {
    r = boomR(G, r);
    var keep = G.un.src, kd = G.un.depth, kb = G.un.by; G.un.src = null; G.un.depth = depth; G.un.by = by;
    G.un.booms++;
    ev(G, { k: 'boom', x: x, y: y, r: r });
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i]; if (e.dead) continue;
      if ((e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) > r * r + e.d.r * e.d.r * 0.5) continue;
      LC.hit(G, e, dmg * (e.d.boss ? 0.25 : 1));
    }
    G.un.src = keep; G.un.depth = kd; G.un.by = kb;
  }
  function killed(G, e) {
    var u = G.un, extra = 0, byMortar = u.src && u.src.type === 'mortar', id;
    var rw = Math.round(e.d.reward * G.rewardMul * (G.wave >= 8 ? 0.45 : 1));
    if (has(G, 'wreck') && (byMortar || u.depth > 0)) { extra += rw; note(G, 'wreck', rw); }
    if (has(G, 'richc') && (e.type === 'puff' || e.type === 'crawler' || e.type === 'shellback')) { var rc = Math.round(rw * 0.5); extra += rc; note(G, 'richc', rc); }
    G.shells += extra;
    if (e.aid) for (id in e.aid) if (!SLOWERS[id] && id !== 'warm') note(G, id);
    if (u.depth > 0 && u.by) note(G, u.by);
    if (has(G, 'bigger') && (byMortar || u.depth > 0)) note(G, 'bigger');
    if (has(G, 'drag') && e.slowT > 0) for (var i = 0; i < G.enemies.length; i++) { var q = G.enemies[i]; if (!q.dead && q !== e && (q.x - e.x) * (q.x - e.x) + (q.y - e.y) * (q.y - e.y) <= 4) { slow(q, 0.5, 3); mark(G, q, 'drag'); } }
    var share = 0, by = null;
    if (e.primed) { share = 1; by = 'fusep'; }
    else if (has(G, 'kegs')) { share = 0.25; by = 'kegs'; }
    // a blast's own victims only go off with Chain reaction; primed fog always goes off with all it has
    if (u.depth > 0 && !e.primed) { share = has(G, 'chain') ? 0.12 : 0; by = 'chain'; }
    if (share) {
      var depth = u.depth + 1;
      if (depth <= 4) u.queue.push({ x: e.x, y: e.y, r: 1, dmg: e.maxhp * share * share_(G), depth: depth, by: by, at: G.t + 0.09 });
    }
  }

  // ---- what the towers do ----
  function fired(G, t, p) { // a tower just launched p
    t.shots = (t.shots || 0) + 1;
    p.own = t;
    if (p.kind === 'harpoon' && has(G, 'tips') && t.shots % 4 === 0) p.boom = true;
  }
  function fireRate(G, t) { return has(G, 'crossfire') && t.type === 'mortar' && beside(G, t, 'harpoon') ? 1.6 : 1; }
  function netLanded(G, p, L) {
    var n = 0, r2 = L.splash * L.splash;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i]; if (e.dead) continue;
      var dx = e.x - p.tx, dy = e.y - p.ty;
      if (dx * dx + dy * dy > r2 + e.d.r * e.d.r * 0.5) continue;
      n++;
      if (has(G, 'holdfast') && !e.held && !e.d.boss && !(e.shell > 0)) { e.held = true; e.snare = Math.max(e.snare, 2.5); mark(G, e, 'holdfast'); }
    }
    if (n >= 4 && has(G, 'haul')) { note(G, 'haul', 8); G.shells += 8; G.un.hauls++; ev(G, { k: 'pay', x: p.tx, y: p.ty, v: 8 }); }
  }
  function mortarLanded(G, p, L) {
    var r = boomR(G, L.splash + (G.boost.fuse || 0)), dmg = L.dmg;
    G.un.src = p.own;
    LC.splash(G, p.tx, p.ty, r, dmg, 0, 0);
    if (has(G, 'allsnag')) slowArea(G, p.tx, p.ty, r, 0.4, 2);
    ev(G, { k: 'burst', x: p.tx, y: p.ty, r: r });
    if (has(G, 'cluster')) for (var i = 0; i < 2; i++) {
      var a = (p.own.shots * 2.4) + i * 3.14, x = p.tx + Math.cos(a) * 0.9, y = p.ty + Math.sin(a) * 0.9;
      note(G, 'cluster');
      LC.splash(G, x, y, r * 0.75, dmg * 0.5, 0, 0);
      ev(G, { k: 'burst', x: x, y: y, r: r * 0.75 });
    }
  }
  function harpoonLanded(G, p, tgt) {
    if (has(G, 'cold') && tgt && !tgt.dead) { slow(tgt, 0.3, 1.5); mark(G, tgt, 'cold'); }
    if (p.boom) explode(G, p.tx, p.ty, 1, p.dmg, 1, 'tips');
  }
  function slowArea(G, x, y, r, amt, dur) {
    for (var i = 0; i < G.enemies.length; i++) { var e = G.enemies[i]; if (!e.dead && (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) <= r * r + 0.1) { slow(e, amt, dur); mark(G, e, 'allsnag'); } }
  }

  // ---- the Burst ----
  function burst(G, p, hit) {
    var i, e, u = G.un;
    for (i = 0; i < hit.length; i++) {
      e = hit[i];
      if (has(G, 'allsnag') && !e.dead) { slow(e, 0.4, 2); mark(G, e, 'allsnag'); }
      if (has(G, 'biglens') && !p.jump && (e.x - p.x) * (e.x - p.x) + (e.y - p.y) * (e.y - p.y) > Math.pow(G.fl.r + e.d.r, 2)) note(G, 'biglens');
    }
    if (p.jump) {
      note(G, 'twin', hit.length);
      var caught = p.first ? p.first.concat(hit.filter(function (q) { return p.first.indexOf(q) < 0; })).length : 0;
      if (caught >= 4) goodCatch(G);
      return;
    }
    var early = has(G, 'catch') && hit.length >= 4;
    if (early) goodCatch(G);
    var first = has(G, 'catch') && !early ? hit : null; // not enough yet: the second pool may make it up
    if (has(G, 'twin')) {
      var best = null, bn = -1;
      for (i = 0; i < G.enemies.length; i++) {
        e = G.enemies[i]; if (e.dead || hit.indexOf(e) >= 0) continue;
        var n = 0;
        for (var j = 0; j < G.enemies.length; j++) { var q = G.enemies[j]; if (!q.dead && (q.x - e.x) * (q.x - e.x) + (q.y - e.y) * (q.y - e.y) <= G.fl.r * G.fl.r) n++; }
        if (n > bn) { bn = n; best = e; }
      }
      // the jump waits a moment, so you can see it land
      u.queue.push(best ? { jump: true, x: best.x, y: best.y, power: p.power, at: G.t + 0.3, first: first } : { jump: true, x: p.x, y: p.y, power: p.power, at: G.t + 0.7, first: first });
    }
  }

  // half the recharge back; what the charge in progress doesn't need goes on to the next one
  function goodCatch(G) {
    var a = G.ab;
    if (a.charges >= a.max) return;
    var back = G.fl.recharge * 0.5;
    if (back >= a.rech) {
      back -= a.rech; a.charges++; ev(G, { k: 'charge' });
      a.rech = a.charges < a.max ? LC.burstRecharge(G) - back : 0;
    } else a.rech -= back;
    note(G, 'catch');
  }

  // ---- once per step ----
  function tick(G, dt) {
    var u = G.un, i, e;
    for (i = u.queue.length - 1; i >= 0; i--) {
      var q = u.queue[i];
      if (q.at > G.t) continue;
      u.queue.splice(i, 1);
      if (q.jump) LC.landSpot(G, { x: q.x, y: q.y, power: q.power, jump: true, first: q.first });
      else explode(G, q.x, q.y, q.r, q.dmg, q.depth, q.by);
    }
    var glue = has(G, 'glue'), fire = has(G, 'sunfire'), warm = has(G, 'warm');
    if (warm) for (i = 0; i < G.towers.length; i++) {
      var t = G.towers[i]; if (t.type !== 'lamppost') continue;
      var rg = LC.lvl(t).range + 1;
      for (var j = 0; j < G.enemies.length; j++) { e = G.enemies[j]; if (!e.dead && (e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y) <= rg * rg) { e.litUntil = Math.max(e.litUntil || 0, G.t + 0.3); e.litMul = Math.max(e.litMul || 0, 0.3); mark(G, e, 'warm'); e.revealUntil = Math.max(e.revealUntil, G.t + 0.3); } }
    }
    if (glue || fire) for (i = 0; i < G.enemies.length; i++) {
      e = G.enemies[i]; if (e.dead || !lit(G, e)) continue;
      if (glue) { slow(e, 0.5, 0.2); mark(G, e, 'glue'); }
      if (fire) mark(G, e, 'sunfire');
      if (fire) LC.burn(G, e, e.maxhp * (e.d.boss ? 0.008 : 0.05) * share_(G) * dt);
    }
    if (has(G, 'breakers') && G.tide === 'high' && G.phase === 'wave') {
      u.surf += dt;
      if (u.surf >= 4) {
        u.surf = 0;
        for (i = 0; i < G.enemies.length; i++) {
          e = G.enemies[i]; if (e.dead || !onWater(G, e)) continue;
          ev(G, { k: 'surf', x: e.x, y: e.y });
          mark(G, e, 'breakers');
          LC.burn(G, e, e.maxhp * (e.d.boss ? 0.05 : 0.25) * share_(G));
        }
      }
    }
  }

  // ---- after a wave ----
  function payFinds(G) {
    var u = G.un, v = 0, i;
    var kinds = {};
    for (i = 0; i < G.towers.length; i++) {
      var t = G.towers[i]; kinds[t.type] = 1;
      if (has(G, 'lonely') && alone(G, t)) { v += 6; note(G, 'lonely', 6); }
      if (has(G, 'saltpay') && LC.isWaterlogged(G, t)) { v += 35; note(G, 'saltpay', 35); }
    }
    if (has(G, 'crew')) { var c = 7 * Object.keys(kinds).length; v += c; note(G, 'crew', c); }
    if (v) { G.shells += v; u.paid += v; ev(G, { k: 'finds', v: v }); }
  }
  function waveEnd(G) {
    payFinds(G);
    G.un.queue.length = 0; G.un.surf = 0;
  }
  // the next wave was called over wave w: it pays now, and a find it owes waits for the next pause
  function called(G, w) {
    payFinds(G);
    if (G.un.keep) extend(G, w + 3);
    due(G, w);
  }
  function due(G, w) { // finds come after every second wave
    var u = G.un, tw = u.keep && newTwist(w + 1);
    if (tw) ev(G, { k: 'twist', name: tw.name, line: tw.line, w: w + 1 });
    if (w % 2 === 0 && w < G.total && u.dealtAt < w) { u.dealtAt = w; u.owed++; }
  }
  function offerOwed(G) { if (G.un.owed > 0 && !G.offer) { G.un.owed--; offer(G); } }
  function turned(G) {
    var u = G.un; u.turns++;
    if (has(G, 'rising')) u.rise++;
    if (has(G, 'gift')) for (var g = 0; g < 2; g++) {
      var list = G.towers.filter(function (t) { return t.level === 0; });
      if (list.length) {
        var t = list[LC.hashStr(u.seed + ':gift:' + u.turns + ':' + g) % list.length];
        t.level++; t.flash = 1; note(G, 'gift'); ev(G, { k: 'upgrade', t: t });
      }
    }
  }
  function prepped(G, w) { // the next wave is being set up
    due(G, w);
    offerOwed(G);
  }

  // ---- building ----
  function placed(G, t) {
    if (has(G, 'refund')) t.sellPct = 1;
    if (has(G, 'bulk')) { var full = Math.round(LC.TOWER_DEFS[t.type].cost * G.costMul); if (full > t.spent) note(G, 'bulk', full - t.spent); }
    linked(G);
  }
  function linked(G) {
    if (!has(G, 'network')) return;
    var n = 0; G.towers.forEach(function (t) { if (t.type === 'lamppost' && lampBoost(G, t) > 0) n++; });
    G.un.stat.network = Math.max(G.un.stat.network || 0, n);
  }
  function upgraded(G, t) {
    if (!has(G, 'twofor')) return;
    for (var i = 0; i < G.towers.length; i++) {
      var q = G.towers[i];
      if (q !== t && q.type === t.type && q.level === t.level - 1) {
        if (q.level === 1) q.branch = t.branch;
        var saved = LC.upgradeCost(G, q) || 0;
        q.level++; q.flash = 1; note(G, 'twofor', saved); ev(G, { k: 'upgrade', t: q });
        return;
      }
    }
  }
  function cost(G, type, base) { return has(G, 'bulk') ? Math.round(base * (1 - Math.min(0.5, 0.15 * count(G, type)))) : base; }
  function wetRate(G) { return has(G, 'sealegs') ? 2 : 0.6; }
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
    G.un = { seed: m.seed, code: m.code, look: m.look, lenMul: Math.pow(len / 31, 0.6), cards: {}, list: [], stat: {}, bought: 0, rise: 0, by: null, offers: 0, redeals: 0, lastDeal: null, rerolls: 1, dealtAt: 0, owed: 0, turns: 0, queue: [], depth: 0, src: null, booms: 0, hauls: 0, paid: 0, surf: 0, keep: false, hurtW: 0, hurtN: 0, spared: false };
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
    var tw = newTwist(w + 1); // the first twist: prepped() never runs for the wave you carry on from
    if (tw) ev(G, { k: 'twist', name: tw.name, line: tw.line, w: w + 1 });
    offer(G);
    return true;
  }
  function extend(G, to) { for (var w = 1; w <= to; w++) if (!G.waves[w]) G.waves[w] = waveFor(G, w); }

  // ---------- a run that survives a reload: the state between waves (or at the start of the one being fought) ----------
  function runState(G) {
    var u = G.un;
    return { cards: u.list.slice(), stat: JSON.parse(JSON.stringify(u.stat)), bought: u.bought, rise: u.rise, turns: u.turns, offers: u.offers, redeals: u.redeals, rerolls: u.rerolls, dealtAt: u.dealtAt, owed: u.owed, keep: u.keep };
  }
  function pack(G) {
    var w = G.wave, fighting = G.phase === 'wave', now = fighting ? G.snaps[w] : LC.snapshot(G, w + 1);
    if (!now) return null;
    return { v: 1, seed: G.un.seed, towers: G.towerSet.slice(), at: now.wave - 1, now: now, prev: G.snaps[now.wave - 1] || null,
      un: fighting && now.un ? now.un : runState(G), rewound: G.rewound, t: Math.round(G.t), kills: G.kills, offer: !fighting && G.offer && G.offer.un ? G.offer.cards.map(function (c) { return c.id; }) : null };
  }
  function unpack(p, opts) {
    var G = newRun({ seed: p.seed, towers: p.towers, keeper: opts && opts.keeper }), u = G.un, s = p.now;
    if (p.un.keep) { u.keep = true; G.total = 9999; }
    apply(G, p.un);
    G.wave = p.at; G.wavesCleared = s.wavesCleared; G.lives = s.lives; G.shells = s.shells; G.lens = s.lens || 0;
    G.tide = s.tide; G.tideAnim = s.tide === 'high' ? 1 : 0; G.rewound = !!p.rewound; G.t = p.t || 0; G.kills = p.kills || 0;
    LC.restoreTowers(G, s.towers);
    G.snaps[s.wave] = s; if (p.prev) G.snaps[p.prev.wave] = p.prev;
    if (u.keep) extend(G, G.wave + 3);
    G.countdownOn = false; G.countdown = 0;
    if (p.offer) G.offer = { un: true, cards: p.offer.map(function (id) { return { id: id }; }) };
    return G;
  }
  function apply(G, r) {
    var u = G.un;
    u.list = r.cards.filter(function (id) { return CARDS[id]; }); u.cards = {}; u.list.forEach(function (id) { u.cards[id] = true; });
    u.stat = JSON.parse(JSON.stringify(r.stat || {})); u.bought = r.bought || 0; u.rise = r.rise || 0; u.turns = r.turns || 0;
    u.offers = r.offers || 0; u.redeals = r.redeals || 0; u.rerolls = r.rerolls; u.dealtAt = r.dealtAt || 0; u.owed = r.owed || 0;
  }
  // Second Tide rewinds the board; the finds you hold stay, but what they had built up goes back with it
  function rewound(G, snap) {
    var r = snap.un;
    if (r) { G.un.rise = r.rise; G.un.turns = r.turns; G.un.stat = JSON.parse(JSON.stringify(r.stat)); }
    G.un.queue.length = 0; G.un.surf = 0; G.un.hurtW = 0;
    if (has(G, 'refund')) {
      G.towers.forEach(function (t) { t.sellPct = 1; });
      if (r && r.cards.indexOf('refund') < 0) { G.shells += 60; note(G, 'refund', 60); } // the rewind went back to before you got them
    }
  }

  function shareText(G, url) {
    var n = G.wavesCleared, sq = '';
    for (var i = 1; i <= WAVES; i++) sq += i <= n ? '\uD83D\uDFE8' : '\u2B1B';
    return 'Lantern Coast \u00B7 Uncharted Coast ' + G.un.code + '\n' + (n >= WAVES ? 'I held the coast for ' + n + ' waves!' : 'I held out for ' + n + ' of ' + WAVES + ' waves.') +
      (G.un.list.length ? '\nMy finds: ' + G.un.list.map(function (id) { return CARDS[id].name; }).join(', ') : '') + '\n' + sq + '\nCan you beat it?' + (url ? '\n' + url : '');
  }

  var UN = {
    WAVES: WAVES, COLS: COLS, ROWS: ROWS, LOOKS: LOOKS, LOOK_NAMES: LOOK_NAMES, CARDS: CARDS, CARD_ORDER: CARD_ORDER, FAMILIES: FAMILIES, FAMILY_ORDER: FAMILY_ORDER, HP: HP,
    codeOf: codeOf, seedOf: seedOf, makeCoast: makeCoast, someCoast: someCoast, checkCoast: checkCoast, cellsOf: cellsOf, makeWave: makeWave, towersFor: towersFor, newRun: newRun, keepGoing: keepGoing, extend: extend,
    COMBOS: COMBOS, comboWith: comboWith, TWISTS: TWISTS, twistsAt: twistsAt, price: price, canBuy: canBuy, buyFind: buyFind, did: did,
    runState: runState, pack: pack, unpack: unpack, rewound: rewound, foe: foe, leak: leak, WAVE_MOST: WAVE_MOST, fireRate: fireRate, linked: linked,
    pickCard: pickCard, redeal: redeal, deal: deal, offer: offer, offerable: offerable, shareText: shareText,
    hp: hp, hurt: hurt, struck: struck, killed: killed, fired: fired, netLanded: netLanded, mortarLanded: mortarLanded, harpoonLanded: harpoonLanded,
    called: called, burst: burst, burstR: burstR, recharge: recharge, tick: tick, waveEnd: waveEnd, turned: turned, prepped: prepped, placed: placed, upgraded: upgraded, cost: cost, wetRate: wetRate, lampBoost: lampBoost,
    slowArea: slowArea, has: has
  };
  LC.UN = UN;
  if (typeof module !== 'undefined' && module.exports) module.exports = UN;
})(typeof window !== 'undefined' ? window : globalThis);
