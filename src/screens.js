/* Lantern Coast - campaign screens: night select (painted coast maps), unlock reveal card, Keeper's Log. */
(function (root) {
  'use strict';
  var setTimeout = root.LCHold.after, clearTimeout = root.LCHold.clear; // stands still while the game can't be seen (hold.js)
  var LC = root.LC, LCS = root.LCS, LCA = root.LCA, UI = root.LCUI, Camp = UI.camp, App = root.App, Story = root.LCStory;
  function $(id) { return document.getElementById(id); }
  var ic = UI.ic;

  // ---- what each night reward is, as the player reads it ----
  function rewardInfo(rw) {
    switch (rw.kind) {
      case 'tower':
        var def = LC.TOWER_DEFS[rw.id];
        return { art: 'tower-' + rw.id, name: def.name, line: def.blurb + '.', tag: 'New tower', short: def.name };
      case 'lens':
        return { art: 'ui-stormbell', name: 'Storm Bell', line: 'Ring it to stun all the fog, reveal what\'s hiding and relight any towers that went dark. It takes a while to recharge.', tag: 'New ability', short: 'Storm Bell' };
      case 'village':
        var cheapest = Math.min.apply(null, Object.keys(LC.UPGRADES).map(function (id) { return LC.UPGRADES[id].cost; }));
        return { art: 'bld-netloft', name: 'The Village', line: 'The mail boat brought the villagers\' savings, ' + rw.n + ' pearls. ' + (LCS.data.pearls >= cheapest ? 'With yours, that\'s enough to rebuild your first house.' : 'That\'s a start on your first house.'), tag: 'Your village', short: 'The Village' };
      case 'pearls':
        return { art: null, name: '+' + rw.n + ' pearls', line: 'Pearls have washed ashore. Spend them in the village on upgrades you keep.', tag: 'Reward', short: '+' + rw.n + ' pearls' };
      case 'lamp':
        return { art: 'ui-moonlamp', name: 'Moonlight Lamp', line: 'Your lighthouse now shines silver-blue. It\'s just for looks, and it\'s yours to keep.', tag: 'New look', short: 'Moonlight lamp' };
      case 'node':
        return { art: 'lens-' + (rw.id === 'k_bell' ? 'bell' : 'lens'), name: LC.KEEPER_TREE.filter(function (k) { return k.id === rw.id; })[0].name, line: 'Here\'s a free upgrade. ' + (rw.id === 'k_bell' ? 'Your Storm Bell now recharges 15 seconds faster, for good.' : LC.KEEPER_TREE.filter(function (k) { return k.id === rw.id; })[0].desc + ', and it\'s yours for good.'), tag: 'Keeper upgrade', short: 'Keeper upgrade' };
      case 'storm':
        return { art: 'ui-storm', name: 'Storm Tide', line: 'The Long Night again, but the fog is faster and gets tougher toward the end. For keepers who want a real fight.', tag: 'New mode', short: 'Storm Tide' };
    }
    return { art: null, name: '?', line: '', tag: '', short: '?' };
  }
  UI.rewardInfo = rewardInfo;
  // what a won night's card says you got there
  function wonLine(rw) {
    if (rw.kind === 'pearls') return 'You won ' + rw.n + ' pearls here.';
    if (rw.kind === 'village') return 'You opened the Village here.';
    if (rw.kind === 'storm') return 'You opened Storm Tide here.';
    if (rw.kind === 'node') return 'You won a Keeper upgrade here.';
    return 'You won the ' + rewardInfo(rw).name + ' here.';
  }
  function artHtml(info, cls) {
    return info.art ? ic(info.art, cls) : ic('ui-pearl', 'pearl big ' + (cls || ''));
  }
  // ---------- night select: three painted coasts, one per screen, with a lantern on the road for every night ----------
  var LOCK = '<svg class="lk" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" fill="#FFD98A" stroke="#0A1226" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#FFD98A" stroke-width="2.5"/></svg>';
  var STAR = 'M12 2.5l2.9 6 6.6.8-4.8 4.6 1.2 6.5L12 17.2 6.1 20.4l1.2-6.5L2.5 9.3l6.6-.8z';
  function miniStars(n) {
    var h = '';
    for (var i = 1; i <= 3; i++) h += '<svg viewBox="0 0 24 24"><path d="' + STAR + '" fill="' + (i <= n ? '#FFD25A' : '#1b2747') + '" stroke="#0A1226" stroke-width="2.6" stroke-linejoin="round"/></svg>';
    return '<span class="ms">' + h + '</span>';
  }
  var STAR1 = '<svg class="st1" viewBox="0 0 24 24"><path d="' + STAR + '" fill="#FFD25A" stroke="#0A1226" stroke-width="2" stroke-linejoin="round"/></svg>';

  // Each coast is a 22x10 map drawn for this screen (D deep, W water, S sand, I ice, R rock, G wooded grass, M open meadow).
  // Everything on it is placed in the map's own columns and rows: `at` are the lanterns, `from` and `to` where the road comes in and leaves,
  // `harbour` the middle of the water the fleet moors in, `fog` where the Old Fog starts out. `houses` are [col, row, building].
  var COASTS = [
    { map: 'harbor', first: 1, rows: [
      'DDDDDDDDDDDDDDDDDDDDDD',
      'WWWWWWWWWWWWWWWWWWWWWW',
      'WSSSSWWWWWWWWWWWWWWSSW',
      'SGGGGSWWWWWWWWWWSSGGGS',
      'GGGMGGSWWWWWWWWSGGGGGG',
      'GGMMGGGSSWWWWSSGGGGMMG',
      'GMMGGMMGGSSSSGMMGGMMGG',
      'GGGGGGGGGGGGGGGGSSSGGG',
      'GGGMMGGGGGMMGGSSWWWSSG',
      'GGGGGGGGGGGGGSWWWWWWWS'],
      from: [[1.0, -0.9], [1.2, 1.2]], at: [[2.6, 2.7], [4.4, 4.3], [2.7, 6.1], [5.3, 6.4], [6.7, 5.2], [8.6, 6.2], [10.4, 5.4], [11.9, 6.4], [13.6, 5.3], [15.3, 6.2], [16.5, 4.5], [18.6, 3.8]], to: [[21, 4.2], [23, 4.0]],
      harbour: [10.5, 2.4], fog: [13.5, 0.9],
      houses: [[5.0, 2.7, 'netloft'], [1.0, 4.6, 'chapel'], [8.4, 4.4, 'lamp'], [15.3, 2.6, 'seawall'], [18.0, 5.4, 'shipwright'], [4.2, 5.4, 'cottage'], [12.6, 4.1, 'cottage']],
      light: [20.0, 2.85] },
    { map: 'kelp', first: 13, rows: [
      'DDDDDDDDDDDDDDDDDDDDDD',
      'WWWWWWWWWWWWWWWWWWWWWW',
      'GGSWWWSWWWWWWWSSSSSSGG',
      'GGGSSWSSWWWWWSGGGGGGGG',
      'GGGGSWSGSWWWWSSGGGMGGS',
      'GGMGSSSGGSSSSSGGGMMGSW',
      'GGGGGGGGGGGGGGGGGMGGSW',
      'GMMGGGGGGGGGGGGGGGGGSS',
      'GGGGGGSSSSGGGGGGGGGGGG',
      'GGGGSSWWWWSSGGGGGGGGGG'],
      from: [[-1, 6.4], [0.8, 6.3]], at: [[2.9, 5.6], [3.7, 3.0], [6.9, 3.9], [8.8, 5.9], [12.0, 6.0], [14.2, 4.2], [16.4, 2.5], [18.4, 4.9]], to: [[21, 5.6], [23, 5.4]],
      harbour: [10.4, 2.3], fog: [12.5, 0.8],
      houses: [[1.4, 3.6, 'netloft'], [5.6, 5.6, 'lamp'], [10.6, 4.9, 'seawall'], [15.6, 5.6, 'chapel'], [17.2, 3.9, 'shipwright'], [5.6, 2.6, 'cottage']],
      light: [20.0, 2.9] },
    { map: 'ice', first: 21, rows: [
      'DDDDDDDDDDDDDDDDDDDDDD',
      'WWWWWWWWWWWWWWWWWWWWWW',
      'IIIIIWWWWWWWWWWWWWWWRW',
      'IIGGIWWWWWWWWWWWIIIWWW',
      'IIGGGIIWWWWWWWWIIIWIII',
      'IIIGIIIIIWWWWIIIWWIIGG',
      'IIIIIWWIIIIIIIIIWIGGGG',
      'GIIIIIIIIIIIIIIIIIGGGG',
      'GGGIIIIGGGIIIIIGGGGGGG',
      'GGGGGGGGGGGGGGGGGGGGGG'],
      from: [[-1, 4.0], [0.9, 3.8]], at: [[2.9, 3.0], [5.7, 3.1], [5.9, 5.6], [8.9, 5.8], [11.4, 4.8], [14.3, 2.9], [15.3, 5.6], [18.0, 4.5]], to: [],
      harbour: [10.5, 2.2], fog: [8.5, 0.8],
      houses: [[2.2, 5.2, 'chapel'], [3.8, 4.4, 'netloft'], [12.8, 3.4, 'lamp'], [17.0, 2.8, 'seawall'], [13.0, 6.4, 'shipwright'], [1.2, 2.2, 'cottage']],
      light: [19.3, 2.7] }
  ];
  var BOSS = { 12: 1, 20: 1, 28: 1 };

  function insets() {
    if (root.__lcInsets) return root.__lcInsets;
    var p = document.createElement('div');
    p.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(p);
    var cs = root.getComputedStyle(p), v = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    document.body.removeChild(p);
    return v;
  }
  // screen geometry: the safe margins, and the box the lanterns live in (clear of the title above and the buttons and card below)
  function geom() {
    var w = root.innerWidth, h = root.innerHeight, ins = insets(), o = { w: w, h: h, dpr: Math.min(2, root.devicePixelRatio || 1) };
    o.l = Math.max(10, ins.l); o.r = Math.max(10, ins.r); o.t = Math.max(8, ins.t); o.b = Math.max(9, Math.round((ins.b || 0) * 0.6));
    o.narrow = w - o.l - o.r < 600;
    var k = o.k = w >= 1700 && h >= 950 ? 1.7 : w >= 1000 && h >= 600 ? 1.35 : 1; // tablets and desktops: bigger lanterns and controls
    o.x0 = o.l + (o.narrow ? 68 : 76) * k; o.x1 = w - o.r - (o.narrow ? 68 : 76) * k;
    o.y0 = o.t + (o.narrow ? 70 : 76) * k;
    // the road may dip lower on the left (only the row of buttons is there) than on the right, where the card stands
    o.y1 = Math.max(o.y0 + 130, h - o.b - 102 * k);
    o.y1r = Math.max(o.y0 + 90, h - o.b - (o.narrow ? 196 : w - o.l - o.r < 760 ? 180 : 164) * k);
    o.cardX = w - o.r - Math.min(430 * k, w - o.l - o.r - (o.narrow ? 280 : 326) * k);
    o.T = Math.round(Math.max(30, Math.min(52, h / 10.2, w / 17)));
    o.key = [w, h, o.dpr, o.l, o.r, o.t, o.b].join(',');
    return o;
  }
  // piecewise-linear stretch between map units and screen px, so the road sits inside the box on any screen
  function stretch(u, px) {
    return function (v, back) {
      var a = back ? px : u, b = back ? u : px, i = 1;
      while (i < a.length - 1 && v > a[i]) i++;
      return b[i - 1] + (v - a[i - 1]) * (b[i] - b[i - 1]) / (a[i] - a[i - 1]);
    };
  }
  function frameOf(C, g) {
    var fx = stretch([-1, 2.7, 18.8, 23], [-1 / 3.7 * g.x0, g.x0, g.x1, g.w + 2 * g.T]);
    if (C.first !== 1) fx = stretch([-1, 2.9, 18.6, 23], [-g.T, g.x0, g.x1, g.w + 2 * g.T]);
    function low(x) { var t = Math.max(0, Math.min(1, (x - g.cardX + 110) / 100)); return g.y1 + (g.y1r - g.y1) * t * t * (3 - 2 * t); }
    function fy(v, x) { return stretch([0, 2.4, 6.4, 10], [0, g.y0, low(x), g.h])(v); }
    function row(y, x) { return stretch([0, 2.4, 6.4, 10], [0, g.y0, low(x), g.h])(y, true); }
    function pt(q) { var x = fx(q[0]); return { x: x, y: fy(q[1], x) }; }
    return { fx: fx, row: row, pt: pt, nodes: C.at.map(pt) };
  }
  // a smooth curve through the lead-in, every lantern and the way out (centripetal Catmull-Rom), sampled about every 5px
  function curve(P) {
    var out = [], i, k;
    function knot(a, b) { return Math.max(1e-3, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y))); }
    for (i = 0; i < P.length - 1; i++) {
      var p1 = P[i], p2 = P[i + 1], p0 = P[i - 1] || { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y }, p3 = P[i + 2] || { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y };
      var t1 = knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3), n = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 5));
      for (k = 0; k < n; k++) {
        var t = t1 + (t2 - t1) * k / n;
        var mix = function (a, b, ta, tb) { var f = (t - ta) / (tb - ta); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; };
        var a1 = mix(p0, p1, 0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
        var q = mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2);
        q.seg = i; out.push(q);
      }
    }
    var last = P[P.length - 1]; out.push({ x: last.x, y: last.y, seg: P.length - 2 });
    return out;
  }

  // ---------- painting ----------
  var lands = {}, shots = {}, grids = {}, layouts = {}, shotSize = ''; // per coast (and progress, for finished pictures), for one screen size
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function rnd(i) { var s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function coastOf(n) { return n >= 21 ? 2 : n >= 13 ? 1 : 0; }
  function fresh(g) { if (g.key !== shotSize) { shotSize = g.key; lands = {}; shots = {}; grids = {}; layouts = {}; } } // big canvases: keep only the current size's
  // the coast's cells on this screen, and the road through them
  function grid(ci, g) {
    fresh(g);
    if (grids[ci]) return grids[ci];
    var C = COASTS[ci], F = frameOf(C, g), T = g.T, cols = Math.ceil(g.w / T), nrows = Math.ceil(g.h / T), rows = [], r, c;
    for (r = 0; r < nrows; r++) {
      var line = '';
      for (c = 0; c < cols; c++) {
        // the map is read through a slow wobble, so its square cells never show up as ruler edges
        var x = (c + 0.5) * T, y = (r + 0.5) * T;
        var u = F.fx(x, true) + 0.45 * Math.sin(r * 1.7 + c * 0.45 + ci), v = F.row(y, x) + 0.3 * Math.sin(c * 1.25 + ci * 2) + 0.18 * Math.sin(c * 0.55 + 1);
        var ch = C.rows[Math.max(0, Math.min(9, Math.floor(v)))].charAt(Math.max(0, Math.min(21, Math.floor(u))));
        if (ch === 'W' && rnd(c * 31 + r * 7 + ci) < 0.02) ch = 'R';
        if (ch === 'M') ch = 'L'; // open ground: no trees or bushes
        line += ch;
      }
      rows.push(line);
    }
    var road = curve(C.from.map(F.pt).concat(F.nodes, C.to.map(F.pt)));
    function wet(x, y) { var row = rows[Math.floor(y / T)]; var ch = row && row.charAt(Math.floor(x / T)); return ch === 'W' || ch === 'D'; }
    return (grids[ci] = { rows: rows, road: road, lead: C.from.length, F: F, wet: wet, sea: seaOf(rows, T) });
  }
  // whether (x, y) is painted as water. Unlike wet(), which keeps boats off every rock, this counts a rock out in the sea
  // as sea: the painter only gives a rock ground under it when at least two of its four neighbours are land.
  function seaOf(rows, T) {
    var cols = rows[0].length, kind = rows.join('').split(''), i;
    function ix(c, r) { return Math.max(0, Math.min(rows.length - 1, r)) * cols + Math.max(0, Math.min(cols - 1, c)); }
    function land(c, r) { return !/[WDR]/.test(kind[ix(c, r)]); }
    for (i = 0; i < kind.length; i++) if (kind[i] === 'R') { // in the painter's order: a rock already given ground counts
      var c = i % cols, r = (i - c) / cols;
      kind[i] = land(c, r - 1) + land(c, r + 1) + land(c - 1, r) + land(c + 1, r) >= 2 ? 'L' : 'W';
    }
    return function (x, y) { var c = Math.floor(x / T), r = Math.floor(y / T); return !land(c, r); };
  }

  // ---------- where everything stands: buildings, villagers, the pier and one mooring per night ----------
  // boxes are [left, top, right, bottom] in screen px
  function hits(a, list) { for (var i = 0; i < list.length; i++) { var b = list[i]; if (a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]) return true; } return false; }
  // the controls and words that float over coast ci
  function hudBoxes(ci, g) {
    var k = g.k, mid = Math.round((g.y0 + g.y1) / 2), inner = g.w - g.l - g.r;
    var cardH = (g.narrow ? 172 : inner < 760 ? 152 : 138) * k;
    var out = [
      [0, 0, g.l + 200 * k, g.t + 47 * k], [0, g.t + 24 * k, g.l + 282 * k, g.t + 45 * k], // the coast's name and the boat count
      [g.w - g.r - (g.narrow ? 198 : 224) * k, 0, g.w, g.t + 38 * k], [g.w / 2 - 24, 0, g.w / 2 + 24, g.t + 25], // chips and coast dots
      [0, g.h - g.b - 68 * k, g.l + (g.narrow ? 268 : 306) * k, g.h], [0, g.h - g.b - 86 * k, g.l + 98 * k, g.h], // buttons and streak
      [g.cardX - 14, g.h - g.b - cardH, g.w, g.h]
    ];
    if (ci > 0) out.push([0, mid - 26 * k, g.l + 48 * k, mid + 26 * k]);
    if (ci < 2) out.push([g.w - g.r - 48 * k, mid - 26 * k, g.w, mid + 26 * k]);
    return out;
  }
  // every lantern with its selection ring, stars and boss badge
  function lanternBoxes(C, F, g) {
    var k = g.k, out = [];
    F.nodes.forEach(function (p, i) {
      var big = BOSS[C.first + i] ? 4 : 0, r = (27 + big) * k;
      out.push([p.x - r, p.y - r - 3 * k, p.x + r, p.y + r], [p.x - 23 * k, p.y + (16 + big) * k, p.x + 23 * k, p.y + (38 + big) * k]);
      if (BOSS[C.first + i]) out.push([p.x + 7 * k, p.y - 36 * k, p.x + 38 * k, p.y - 10 * k]);
    });
    return out;
  }
  // the reward badge that hangs off a lantern while its night is next, on whichever side Pip leaves it
  function badgeBoxes(C, F, g) {
    var k = g.k, out = [];
    F.nodes.forEach(function (p, i) {
      if (LC.NIGHTS[C.first + i].reward.kind === 'tower') out.push([p.x - 37 * k, p.y + 5 * k, p.x - 9 * k, p.y + 33 * k], [p.x + 9 * k, p.y + 5 * k, p.x + 37 * k, p.y + 33 * k]);
    });
    return out;
  }
  // the free place nearest (x, y) for something whose box is box(x, y); null when there is none within reach
  function settle(x, y, reach, box, ok, taken) {
    var best = null, bd = 1e9, i, W = root.innerWidth, H = root.innerHeight;
    function from(v) { return Math.max(-reach, -reach + Math.ceil((reach - v) / 4) * 4); } // no point looking off the screen
    var x0 = from(x), x1 = Math.min(reach, W - x), dys = [], dy;
    for (dy = from(y); dy <= Math.min(reach, H - y); dy += 4) dys.push(dy);
    dys.sort(function (a, b) { return Math.abs(a) - Math.abs(b) || a - b; });
    var lat = -reach + Math.ceil(reach / 4) * 4; // the offset of the 4px lattice nearest zero
    for (i = 0; i < dys.length; i++) {
      dy = dys[i];
      if (Math.abs(dy) * 1.25 > bd) break;
      var lo = lat > 0 ? lat - 4 : lat, hi = lo + 4;
      while (lo >= x0 || hi <= x1) { // outwards from the middle, so the first fit in a row is that row's nearest
        var left = lo >= x0 && (hi > x1 || -lo <= hi), dx = left ? lo : hi;
        if (left) lo -= 4; else hi += 4;
        if (dx < x0 || dx > x1) continue;
        var d = Math.hypot(dx, dy * 1.25);
        if (d > bd) break;
        if (best && d === bd && !(dy < best.dy || (dy === best.dy && dx < best.dx))) continue;
        var b = box(x + dx, y + dy);
        if (b[0] < 1 || b[1] < 1 || b[2] > W || b[3] > H - 6 || hits(b, taken) || !ok(x + dx, y + dy, b)) continue;
        bd = d; best = { x: x + dx, y: y + dy, box: b, dx: dx, dy: dy };
        break;
      }
    }
    return best;
  }
  function layout(ci, g) {
    var L = grid(ci, g);
    if (layouts[ci]) return layouts[ci];
    var C = COASTS[ci], F = L.F, T = g.T, wet = L.wet, sea = L.sea, hud = hudBoxes(ci, g), taken = hud.concat(lanternBoxes(C, F, g)), o = { houses: [], folk: [], solid: [] };
    var sideEdge = [[-99, -99, g.l, g.h + 99], [g.w - g.r, -99, g.w + 99, g.h + 99], [-99, g.h - 6, g.w + 99, g.h + 99]];
    taken = taken.concat(sideEdge);
    function offRoad(b, pad) { return !L.road.some(function (q) { return q.x > b[0] - pad && q.x < b[2] + pad && q.y > b[1] - pad && q.y < b[3] + pad; }); }
    function solid(b) { taken.push(b); o.solid.push(b); }
    // the lighthouse, with Nan right beside it on the last coast
    var lp = F.pt(C.light), ls = T * 2.1, fh = 29 * T / 37, fw = fh * 0.72;
    o.light = { x: lp.x, y: lp.y, s: ls };
    solid([lp.x - ls * 0.42, lp.y - ls * 0.68, lp.x + ls * 0.42, lp.y + ls * 0.45]);
    function person(px, py) { return [px - fw / 2, py - fh, px + fw / 2, py + 2]; }
    function folk(name, night, x, y) { solid(person(x, y)); o.folk.push({ x: x, y: y, h: fh, name: name, night: night }); }
    function footing(x, y) { return !sea(x, y - 2); }
    if (ci === 2) {
      var nan = null;
      [[-1, 0.3], [-1, 0.45], [1, 0.3], [1, 0.45], [-1, 0.1], [-1, 0.7], [1, 0.7]].some(function (q) {
        var x = lp.x + q[0] * (ls * 0.3 + fw * 0.5), y = lp.y + ls * q[1];
        if (hits(person(x, y), hud.concat(lanternBoxes(C, F, g), sideEdge)) || !offRoad(person(x, y), -2)) return false;
        nan = { x: x, y: y }; return true;
      });
      // a small screen crowds the lighthouse: then the nearest free ground to it
      if (!nan) nan = settle(lp.x - ls * 0.3 - fw * 0.5, lp.y + ls * 0.3, Math.round(T * 2), person, function (x, y, b) { return offRoad(b, -2); }, hud.concat(lanternBoxes(C, F, g), sideEdge));
      if (nan) folk('nan', 28, nan.x, nan.y);
    }
    // who lives where (the home coast only: the same five faces on every coast would read as copies)
    var lives = {};
    if (ci === 0) Object.keys(Story.VILLAGERS).forEach(function (n) { var v = Story.VILLAGERS[n]; lives[v.building] = { name: v.art.slice(4), night: +n }; });
    // the seawall first, since it has to stand at the water's edge; then the other buildings, and the plain cottages last
    var order = C.houses.map(function (h, i) { return i; }).sort(function (a, b) { return rank(a) - rank(b) || a - b; });
    function rank(i) { return C.houses[i][2] === 'seawall' ? 0 : C.houses[i][2] === 'cottage' ? 2 : 1; }
    order.forEach(function (at) {
      var h = C.houses[at], named = h[2] !== 'cottage', who = lives[h[2]], p = F.pt(h), spot = null, s = 0;
      function house(x, y) { return [x - s * 0.47, y - s * 0.46, x + s * 0.47, y + s * 0.44]; }
      function dry(x, y) { return !sea(x, y + s * 0.38) && !sea(x - s * 0.33, y + s * 0.38) && !sea(x + s * 0.33, y + s * 0.38) && !sea(x, y + s * 0.1); }
      function shore(x, y) { var r = s * 0.5 + T * 0.45; return wet(x, y - r) || wet(x - r, y) || wet(x + r, y) || wet(x - r * 0.7, y - r * 0.7) || wet(x + r * 0.7, y - r * 0.7) || wet(x, y + r); }
      function apart(x, y, d) { return !o.houses.some(function (q) { return q.id !== 'cottage' && Math.hypot(q.x - x, (q.y - y) * 1.5) < d; }); }
      // first choice has room around it; then smaller, then closer to its neighbours.
      // A cottage stays near its own spot; one with no land there goes to the nearest shore instead.
      (named ? [14] : [1.4, 14]).some(function (far) { [[1.5, 3.6], [1.36, 3.2], [1.36, 2.2], [1.2, 2.2], [1.36, 0], [1.2, 0], [1.06, 0], [0.9, 0]].some(function (q) {
        if (!named && q[0] < 1.3) return true;
        s = T * (named ? q[0] : q[0] * 0.8);
        (who ? [1, -1] : [0]).forEach(function (side) {
          var dx = side * (s * 0.47 + fw * 0.5 - 3), dy = s * 0.44;
          var found = settle(p.x, p.y, Math.round(T * far), function (x, y) {
            var b = house(x, y);
            if (!side) return b;
            var m = person(x + dx, y + dy);
            return [Math.min(b[0], m[0]), Math.min(b[1], m[1]), Math.max(b[2], m[2]), Math.max(b[3], m[3])];
          }, function (x, y) {
            return (!named || apart(x, y, T * q[1])) && dry(x, y) && (h[2] !== 'seawall' || shore(x, y)) && (!side || footing(x + dx, y + dy)) &&
              offRoad(house(x, y), 1) && (!side || offRoad(person(x + dx, y + dy), -2));
          }, !named && far > 2 ? taken.concat(badgeBoxes(C, F, g)) : taken); // one sent off to the shore keeps clear of the badges too
          if (found && (!spot || Math.hypot(found.x - p.x, found.y - p.y) < Math.hypot(spot.x - p.x, spot.y - p.y))) spot = { x: found.x, y: found.y, dx: dx, dy: dy, side: side };
        });
        return !!spot;
      }); return !!spot; });
      if (!spot) return;
      solid(house(spot.x, spot.y));
      o.houses.push({ x: spot.x, y: spot.y, s: s, id: h[2], n: at });
      if (who) folk(who.name, who.night, spot.x + spot.dx, spot.y + spot.dy);
    });
    // the little pier with Nan's lamp for the Old Fog, once the last night is won
    // a short spur off Ice Pier's plank road, out over the water, as near the lighthouse as there's room for
    if (ci === 2) {
      var best = null, bd = 1e9;
      [1.5, 1.15, 0.85].some(function (k) { // a shorter spur where the screen is small
        L.road.forEach(function (q, i) {
          var a = L.road[i - 1], b = L.road[i + 1];
          if (!a || !b) return;
          var ux = b.x - a.x, uy = b.y - a.y, m = Math.hypot(ux, uy) || 1;
          [-1, 1].forEach(function (side) {
            var nx = -uy / m * side, ny = ux / m * side, x0 = q.x + nx * T * 0.3, y0 = q.y + ny * T * 0.3, x = q.x + nx * T * (0.4 + k), y = q.y + ny * T * (0.4 + k);
            var d = Math.hypot(x - lp.x, y - lp.y);
            if (d >= bd || y < g.t + 62 || !wet(x, y) || !wet(x, y + T * 0.25) || !wet(q.x + nx * T * (0.4 + k * 0.6), q.y + ny * T * (0.4 + k * 0.6))) return;
            var lampBox = [x - T * 0.45, y - T * 0.95, x + T * 0.45, y + T * 0.3], deck = [];
            for (var f = 0.45; f <= 1; f += 0.18) { var px = x0 + (x - x0) * f, py = y0 + (y - y0) * f; deck.push([px - T * 0.22, py - T * 0.22, px + T * 0.22, py + T * 0.22]); }
            if ([lampBox].concat(deck).some(function (r) { return r[0] < g.l || r[2] > g.w - g.r || hits(r, taken); }) || !offRoad(lampBox, 2)) return;
            bd = d; best = { x: x, y: y, x0: x0, y0: y0, box: lampBox, deck: deck };
          });
        });
        return !!best;
      });
      if (best) { o.pier = best; solid(best.box); best.deck.forEach(solid); }
      // and the water off its end, where the Old Fog comes to sit
      if (best) { o.visit = fogPlace(ci, g, o, [], best.x + (best.x > best.x0 ? 1 : -1) * T * 1.2, best.y - T * 0.3, 0.66, 0.95); if (o.visit) taken.push(fogBox(o.visit, T)); }
    }
    // where the Old Fog looms on his night: the moorings leave that water to him if they can
    var near = beside(C, F, T);
    o.loom = fogPlace(ci, g, o, [], near.x, near.y, 1.2, 1);
    // Pip waits up and to the left of the boss lantern, so no boat moors there
    var boss = F.nodes[C.at.length - 1], pk = g.k;
    taken.push([boss.x - 56 * pk, boss.y - 68 * pk, boss.x + 16 * pk, boss.y - 6 * pk]);
    o.spots = moor(ci, g, L, taken, offRoad, o.loom && fogBox(o.loom, T));
    faceIn(ci, g, L, o);
    return (layouts[ci] = o);
  }

  // ---------- the way in for each boat: from off the screen over the water, then level and bow first onto its mooring ----------
  // A coarse grid over the water (and a margin beyond the screen), searched outwards from given points. Land, the controls,
  // the lighthouse, the lanterns, moored boats and the Old Fog are all expensive to sail over, so the path goes round them.
  var CELL = 9;
  function seaGrid(ci, g, L, o, avoid) {
    var C = COASTS[ci], T = g.T, s = o.spots.length ? o.spots[0].size : 30, k = g.k, W = g.w, H = g.h;
    var pad = Math.ceil(s * 1.6 / CELL), cols = Math.ceil(W / CELL) + pad * 2, rows = Math.ceil(H / CELL) + pad, cost = new Float32Array(cols * rows), exit = new Uint8Array(cols * rows);
    var hud = [[0, 0, g.l + 200 * k, g.t + 47 * k], [0, g.t + 24 * k, g.l + 282 * k, g.t + 45 * k], [g.w - g.r - 230 * k, 0, g.w, g.t + 38 * k], [g.w / 2 - 30, 0, g.w / 2 + 30, g.t + 28]];
    var hard = o.solid.concat(lanternBoxes(C, L.F, g)), boats = o.spots.map(function (b) { return boatBox(b.x, b.y, b.size); }), r, c;
    function wet(x, y) { return L.wet(Math.max(1, Math.min(W - 2, x)), Math.max(1, y)); }
    for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
      var x = (c - pad + 0.5) * CELL, y = (r - pad + 0.5) * CELL, b = boatBox(x, y, s), i = r * cols + c, v = 1;
      if (!wet(x, y)) v = 90; else if (!wet(x - s * 0.45, y) || !wet(x + s * 0.45, y)) v = 9; else if (!wet(x, y - s * 0.3) || !wet(x, y + s * 0.2)) v = 3;
      if (hits(b, hud)) v += 160; // never behind the words or the chips if there's any way round
      if (hits(b, hard)) v += 30;
      if (hits(b, boats)) v += 4;
      if (avoid && avoid.length && hits(b, avoid)) v += 200; // and never through the Old Fog
      if (x < -s * 0.75 || x > W + s * 0.75) exit[i] = 1; // in from a side of the screen
      else if (y < -s * 0.2) { exit[i] = 1; v += 60; } // from over the top only when there's no other way: the words and chips are there
      cost[i] = v;
    }
    return { cols: cols, rows: rows, pad: pad, cost: cost, exit: exit, s: s,
      at: function (x, y) { return Math.max(0, Math.min(rows - 1, Math.floor(y / CELL) + pad)) * cols + Math.max(0, Math.min(cols - 1, Math.floor(x / CELL) + pad)); },
      pt: function (i) { return { x: (i % cols - pad + 0.5) * CELL, y: (((i / cols) | 0) - pad + 0.5) * CELL }; } };
  }
  // cheapest way from any of the starting cells; stops at the first cell `done` accepts, else fills the whole grid
  function search(G, starts, done) {
    var n = G.cols * G.rows, dist = new Float64Array(n).fill(1e9), from = new Int32Array(n).fill(-1), heap = [], i; // 64-bit, like the sums: rounding made a cell look cheaper than itself, and the repeats piled up until the page froze
    function push(c, d) { var k = heap.length; heap.push(null); while (k > 0) { var p = (k - 1) >> 1; if (heap[p][0] <= d) break; heap[k] = heap[p]; k = p; } heap[k] = [d, c]; }
    function pop() {
      var top = heap[0], last = heap.pop(), k = 0, len = heap.length;
      if (len) { for (;;) { var a = 2 * k + 1; if (a >= len) break; if (a + 1 < len && heap[a + 1][0] < heap[a][0]) a++; if (heap[a][0] >= last[0]) break; heap[k] = heap[a]; k = a; } heap[k] = last; }
      return top;
    }
    starts.forEach(function (c) { dist[c] = 0; push(c, 0); });
    var STEPS = [1, 0, 1, -1, 0, 1, 0, 1, 1, 0, -1, 1, 1, 1, 1.42, -1, 1, 1.42, 1, -1, 1.42, -1, -1, 1.42];
    while (heap.length) {
      var q = pop(), at = q[1];
      if (q[0] > dist[at]) continue;
      if (done && done(at)) return { dist: dist, from: from, end: at };
      var cx = at % G.cols, cy = (at / G.cols) | 0;
      for (i = 0; i < STEPS.length; i += 3) {
        var x = cx + STEPS[i], y = cy + STEPS[i + 1];
        if (x < 0 || y < 0 || x >= G.cols || y >= G.rows) continue;
        var to = y * G.cols + x, d = dist[at] + STEPS[i + 2] * (G.cost[at] + G.cost[to]) / 2 * (STEPS[i + 1] ? 1.15 : 1); // boats like to run level
        if (d < dist[to]) { dist[to] = d; from[to] = at; push(to, d); }
      }
    }
    return { dist: dist, from: from, end: -1 };
  }
  // where a boat heading `flip` lines up before gliding onto its mooring, and what that last stretch costs
  function leadIn(G, sp, flip) {
    var best = null;
    [2.3, 1.7, 1.15].forEach(function (d) {
      var sum = 0, n = 6, i;
      for (i = 1; i <= n; i++) sum += G.cost[G.at(sp.x - flip * sp.size * d * i / n, sp.y)] - 1;
      var v = sum / n * d * sp.size / CELL;
      if (!best || v < best.v - 3) best = { x: sp.x - flip * sp.size * d, y: sp.y, v: v };
    });
    return best;
  }
  // every boat faces the way it comes in (its bow leads): the easier of the two sides to arrive from
  function faceIn(ci, g, L, o) {
    var G = seaGrid(ci, g, L, o, o.loom ? [fogBox(o.loom, g.T)] : []), starts = [], i;
    for (i = 0; i < G.exit.length; i++) if (G.exit[i]) starts.push(i);
    var all = search(G, starts);
    o.spots.forEach(function (sp) {
      var best = null;
      [sp.flip, -sp.flip].forEach(function (f) { var q = leadIn(G, sp, f), v = all.dist[G.at(q.x, q.y)] + q.v; if (!best || v < best.v - 2) best = { v: v, f: f }; });
      sp.flip = best.f;
    });
  }
  // the path night n's boat takes: points from off the screen to its mooring, keeping clear of the given Old Fog places
  function approach(ci, g, n, fogs) {
    var o = layout(ci, g), L = grid(ci, g), sp = o.spots.filter(function (q) { return q.k === n; })[0];
    if (!sp) return null;
    var G = seaGrid(ci, g, L, o, (fogs || []).filter(Boolean).map(function (f) { return fogBox(f, g.T); }));
    var lead = leadIn(G, sp, sp.flip), res = search(G, [G.at(lead.x, lead.y)], function (c) { return G.exit[c]; }), path = [], c = res.end, i, k;
    while (c >= 0) { path.push(G.pt(c)); c = res.from[c]; }
    if (!path.length) path.push({ x: sp.flip > 0 ? -G.s : g.w + G.s, y: sp.y });
    path[path.length - 1] = { x: lead.x, y: lead.y };
    // round off the grid's corners, then add the level glide in
    var dense = [path[0]];
    for (i = 1; i < path.length; i++) for (k = 1; k <= 2; k++) dense.push({ x: path[i - 1].x + (path[i].x - path[i - 1].x) * k / 2, y: path[i - 1].y + (path[i].y - path[i - 1].y) * k / 2 });
    for (k = 1; k <= 8; k++) dense.push({ x: lead.x + (sp.x - lead.x) * k / 8, y: sp.y });
    for (k = 0; k < 24; k++) for (i = 1; i < dense.length - 1; i++) dense[i] = { x: (dense[i - 1].x + 2 * dense[i].x + dense[i + 1].x) / 4, y: (dense[i - 1].y + 2 * dense[i].y + dense[i + 1].y) / 4 };
    return dense;
  }
  function fogBox(at, T) { var w = T * 3.6 * at.scale; return [at.x - w * 0.38, at.y - w * 0.27, at.x + w * 0.38, at.y + w * 0.31]; }
  function boatBox(x, y, s) { return [x - s * 0.57, y - s * 0.8, x + s * 0.61, y + s * 0.15]; }
  // the clear air between two boats' boxes, in px (negative: they overlap)
  function air(a, b) { return Math.max(Math.max(a[0], b[0]) - Math.min(a[2], b[2]), Math.max(a[1], b[1]) - Math.min(a[3], b[3])); }
  // how well apart two moorings sit, in boat lengths; boats in a straight line count as closer, so the fleet lies loosely staggered
  function apartness(p, q, s) {
    var dx = Math.abs(p.x - q.x) / s, dy = Math.abs(p.y - q.y) / s;
    return Math.hypot(dx / 1.3, dy) * (dy < 0.3 && dx < 3 ? 0.8 : dx < 0.3 && dy < 2 ? 0.85 : 1);
  }
  // n moorings from pool spread as widely as they'll go (besides those already in fixed), or null when they can't keep `gap` px of clear air
  function spread(pool, n, fixed, s, gap) {
    var best = null, bv = -1, t, i, j;
    function score(p, set, skip) {
      var v = 1e9;
      for (var k = 0; k < set.length; k++) if (k !== skip) { if (air(p.box, set[k].box) < gap) return -1; v = Math.min(v, apartness(p, set[k], set[k].s || s) - (p.dry ? 0.25 : 0) - (p.high ? 0.2 : 0)); }
      return v;
    }
    for (t = 0; t < 14; t++) {
      // farthest point first, from a different start each time
      var set = fixed.slice(), near = pool.map(function () { return 1e9; }), start = Math.floor(rnd(t * 7 + 1) * pool.length), seen = 0;
      if (!set.length) set.push(pool[start]);
      while (set.length < n + fixed.length) {
        for (; seen < set.length; seen++) for (i = 0; i < pool.length; i++) near[i] = Math.min(near[i], air(pool[i].box, set[seen].box) < gap ? -1 : apartness(pool[i], set[seen], s) - (pool[i].dry ? 0.25 : 0) - (pool[i].high ? 0.2 : 0) + rnd(i * 3 + t * 11) * 0.12);
        var pick = -1;
        for (i = 0; i < pool.length; i++) if (near[i] >= 0 && (pick < 0 || near[i] > near[pick])) pick = i;
        if (pick < 0) break;
        set.push(pool[pick]);
      }
      if (set.length < n + fixed.length) { if (!best && t >= 3) break; continue; }
      // then nudge each one into the most open water left to it
      for (var pass = 0; pass < 2; pass++) for (j = fixed.length; j < set.length; j++) {
        var at = set[j], av = score(at, set, j);
        for (i = 0; i < pool.length; i += 2) { var v = score(pool[i], set, j); if (v > av + 0.02) { av = v; at = pool[i]; } }
        set[j] = at;
      }
      var low = 1e9, sum = 0;
      for (j = fixed.length; j < set.length; j++) { var w = score(set[j], set, j); low = Math.min(low, w); sum += Math.min(w, 2.5); }
      if (low + sum / n * 0.3 > bv) { bv = low + sum / n * 0.3; best = set.slice(fixed.length); }
    }
    return best;
  }
  // one mooring for every night of the coast, well apart, at the biggest size at which they all fit with clear water between
  function moor(ci, g, L, taken, offRoad, room) {
    var C = COASTS[ci], F = L.F, T = g.T, wet = L.wet, N = C.at.length, hb = F.pt(C.harbour), found = null, pride = null, size = 0;
    var top = Math.max(29, Math.min(37, Math.round(T * 0.95))), nan = ci === 2;
    var tries = [], s, i;
    // the shaded strip behind the title and chips is only used when the water below it can't take everyone
    for (s = top; room && s >= 29; s -= 2) tries.push([s, room, 0.22, true]);
    for (s = top; s >= 29; s -= 2) tries.push([s, null, 0.2, true]);
    for (s = top; room && s >= 27; s -= 2) tries.push([s, room, 0.24]);
    for (s = top; s >= 25; s -= 2) tries.push([s, null, 0.22]);
    for (s = 27; s >= 23; s -= 1) tries.push([s, null, 0.14]);
    for (s = 26; s >= 18; s -= 2) tries.push([s, null, 0.02]);
    function pool(s, free, low) {
      var out = [], x, y;
      for (y = g.t + 20; y < g.h - 12; y += 5) for (x = g.l + 4 + (y % 10 ? 2 : 0); x < g.w - g.r - 4; x += 5) {
        if (!wet(x - s * 0.52, y) || !wet(x + s * 0.56, y) || !wet(x, y + s * 0.2) || !wet(x, y) || !wet(x - s * 0.34, y - s * 0.34) || !wet(x + s * 0.34, y - s * 0.34)) continue;
        var b = boatBox(x, y, s);
        if (b[0] < g.l || b[2] > g.w - g.r || b[1] < g.t + (low ? 30 : 5) || hits(b, taken) || (free && hits(b, [free])) || !offRoad(b, 3)) continue;
        out.push({ x: x, y: y, box: b, dry: wet(x, y - s * 0.66) ? 0 : 1, high: y < g.t + 46 });
      }
      return out;
    }
    for (var t = 0; t < tries.length && !found; t++) {
      s = tries[t][0];
      var free = tries[t][1], gap = Math.round(tries[t][2] * s), low = tries[t][3], all = pool(s, free, low), fixed = [];
      if (nan) { // the Patience is bigger and lies in open water near the middle of the harbour
        var big = Math.round(s * 1.3), best = null;
        pool(big, free, low).forEach(function (p) { var low = Math.max(hb.y, g.t + 82), v = Math.hypot(p.x - hb.x, (p.y - low) * 1.5) + Math.max(0, g.t + 70 - p.y) * 8 + p.dry * T * 3; if (!best || v < best.v) { best = p; best.v = v; } });
        if (!best) continue;
        best.s = big; fixed = [best];
      }
      var n = N - fixed.length;
      if (all.length < n) continue;
      found = spread(all, n, fixed, s, gap);
      if (found) { size = s; pride = fixed[0] || null; }
    }
    // the first boats home lie far apart and the later ones fill the water between them
    var left = (found || []).slice(), got = pride ? [pride] : [], order = [], out = [], lamp = F.nodes[0];
    while (left.length) {
      var at = 0, av = -1e9;
      for (i = 0; i < left.length; i++) {
        var v = got.length ? Math.min.apply(null, got.map(function (q) { return apartness(left[i], q, size); })) : -Math.hypot(left[i].x - lamp.x, left[i].y - lamp.y);
        if (v > av) { av = v; at = i; }
      }
      got.push(left[at]); order.push(left[at]); left.splice(at, 1);
    }
    if (pride) order.push(pride);
    order.forEach(function (p, i) {
      var night = C.first + i;
      out.push({ x: p.x, y: p.y, size: p.s || size, flip: p.x > hb.x ? (rnd(night) < 0.75 ? -1 : 1) : (rnd(night) < 0.75 ? 1 : -1), k: night });
    });
    return out;
  }
  // ONE fixed mooring per night of coast ci, whatever has been won: {x, y, size (the boat's length in px), flip, k (the night)}
  function spots(ci, g) { return layout(ci, g).spots; }

  function land(ci, g) {
    var G = grid(ci, g);
    if (lands[ci]) return lands[ci];
    var s = landSteps(ci, g);
    s.jobs.forEach(function (f) { f(); });
    return lands[ci];
  }
  // the ground of a coast as a row of short jobs, so it can be painted ahead without holding up a tap
  function landSteps(ci, g, staged) {
    var G = grid(ci, g);
    if (lands[ci]) return { jobs: [] };
    var C = COASTS[ci], T = g.T, o = layout(ci, g);
    var keep = o.houses.concat([o.light], G.F.nodes, o.folk);
    var rows = G.rows.map(function (line, r) {
      return line.split('').map(function (ch, c) {
        var x = (c + 0.5) * T, y = (r + 0.5) * T;
        return ch === 'G' && keep.some(function (p) { return Math.abs(p.x - x) < T * 1.25 && p.y - y > -T * 1.4 && p.y - y < T * 1.3; }) ? 'L' : ch;
      }).join('');
    });
    var P = window.LCTerrain.paintSteps({ map: C.map, rows: rows, route: G.road.map(function (q) { return { x: q.x / T, y: q.y / T }; }), T: T, dpr: g.dpr, w: g.w, h: g.h, staged: staged }), key = g.key;
    return { jobs: P.jobs.map(function (f, i) {
      return function () {
        if (lands[ci] || key !== shotSize) return; // painted in one go meanwhile, or the screen has changed
        f();
        if (i === P.jobs.length - 1) lands[ci] = { cv: P.canvas, rows: rows, road: G.road, lead: G.lead, F: G.F };
      };
    }) };
  }

  function glow(c, x, y, r, rgb, a) {
    var gr = c.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(0.45, 'rgba(' + rgb + ',' + a * 0.45 + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // a small fishing boat in the game's outlined cartoon style; (x, y) is the middle of its waterline, s its length
  function boat(c, x, y, s, flip, kind) {
    var nan = kind === 28; // the Patience: rose sail to match Nan's scarf, a red pennant and her big lamp at the stern
    var sail = nan ? '#F27C9B' : ['#FFF4DC', '#FFB199', '#9fe0d2', '#FFE09a'][kind % 4];
    c.save(); c.translate(x, y); c.lineJoin = 'round'; c.lineCap = 'round';
    c.fillStyle = 'rgba(3,8,26,0.38)'; c.beginPath(); c.ellipse(0, s * 0.1, s * 0.6, s * 0.13, 0, 0, 6.283); c.fill();
    c.strokeStyle = 'rgba(220,244,255,0.55)'; c.lineWidth = Math.max(1, s * 0.04);
    c.beginPath(); c.moveTo(-s * 0.66, s * 0.08); c.quadraticCurveTo(-s * 0.5, s * 0.16, -s * 0.3, s * 0.13); c.moveTo(s * 0.28, s * 0.15); c.quadraticCurveTo(s * 0.5, s * 0.18, s * 0.68, s * 0.07); c.stroke();
    c.scale(flip, 1);
    var ink = '#0A1226', lw = Math.max(1.4, s * 0.06);
    c.strokeStyle = ink; c.lineWidth = lw * 1.5; c.beginPath(); c.moveTo(0, -s * 0.1); c.lineTo(0, -s * 0.82); c.stroke();
    c.strokeStyle = '#a9713f'; c.lineWidth = lw * 0.6; c.stroke();
    c.strokeStyle = ink; c.lineWidth = lw; c.fillStyle = sail;
    c.beginPath(); c.moveTo(s * 0.05, -s * 0.76); c.quadraticCurveTo(s * 0.46, -s * 0.52, s * 0.4, -s * 0.22); c.quadraticCurveTo(s * 0.22, -s * 0.27, s * 0.05, -s * 0.23); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#c9d3ee'; c.beginPath(); c.moveTo(-s * 0.05, -s * 0.66); c.quadraticCurveTo(-s * 0.3, -s * 0.42, -s * 0.34, -s * 0.24); c.lineTo(-s * 0.05, -s * 0.24); c.closePath(); c.fill(); c.stroke();
    if (nan) {
      c.fillStyle = '#FF5A48'; c.beginPath(); c.moveTo(0, -s * 0.84); c.lineTo(-s * 0.3, -s * 0.76); c.lineTo(0, -s * 0.68); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#FFF4DC'; c.beginPath(); c.moveTo(s * 0.07, -s * 0.55); c.quadraticCurveTo(s * 0.28, -s * 0.51, s * 0.41, -s * 0.42); c.lineTo(s * 0.4, -s * 0.32); c.quadraticCurveTo(s * 0.26, -s * 0.4, s * 0.07, -s * 0.42); c.fill();
    }
    c.fillStyle = nan ? '#3D63A8' : '#b8763c'; c.beginPath(); c.moveTo(-s * 0.54, -s * 0.2); c.quadraticCurveTo(0, -s * 0.07, s * 0.58, -s * 0.24); c.quadraticCurveTo(s * 0.44, s * 0.12, s * 0.18, s * 0.13); c.lineTo(-s * 0.24, s * 0.13); c.quadraticCurveTo(-s * 0.46, s * 0.08, -s * 0.54, -s * 0.2); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#e8b974'; c.lineWidth = lw * 0.7; c.beginPath(); c.moveTo(-s * 0.46, -s * 0.13); c.quadraticCurveTo(0, -s * 0.01, s * 0.5, -s * 0.16); c.stroke();
    c.strokeStyle = nan ? '#24396b' : '#7a4a24'; c.beginPath(); c.moveTo(-s * 0.34, s * 0.03); c.quadraticCurveTo(0, s * 0.07, s * 0.33, s * 0.02); c.stroke();
    c.fillStyle = '#FFE7A3'; c.strokeStyle = ink; c.lineWidth = lw * 0.6; c.beginPath(); c.arc(-s * 0.42, -s * 0.31, s * (nan ? 0.12 : 0.08), 0, 6.283); c.fill(); c.stroke();
    c.restore();
  }
  // state: won(n), next night, built(building), reached (false: a coast still in the fog), awayBoat (a night whose boat is left out)
  function picture(ci, g, st) {
    var s = pictureSteps(ci, g, st);
    s.jobs.forEach(function (f) { f(); });
    return s.cv();
  }
  // the same painting in four short jobs, so it can be done ahead or between a scene's frames; cv() is the finished canvas
  function pictureSteps(ci, g, st, staged) {
    fresh(g);
    var C = COASTS[ci], sig = C.at.map(function (_, i) { return st.won(C.first + i) ? 1 : 0; }).join('') + '|' + st.next + '|' + C.houses.map(function (h) { return st.built(h[2]) ? 1 : 0; }).join('') + '|' + st.reached + '|' + (st.awayBoat || 0) + '|' + (st.noNan ? 1 : 0) + (st.dark ? 1 : 0) + '|' + (ci === 0 ? Object.keys(Story.VILLAGERS).map(function (n) { return st.won(+n) ? 1 : 0; }).join('') : '');
    var kept = shots[ci] || (shots[ci] = []), hit = kept.filter(function (q) { return q.sig === sig; })[0];
    if (hit) return { jobs: [], cv: function () { return hit.cv; } };
    var L = land(ci, g), o = layout(ci, g), F = L.F, T = g.T, W = g.w, H = g.h, cv = mk(W * g.dpr, H * g.dpr), c = cv.getContext('2d'), spr = window.LCArt.img, i;
    var key = g.key;
    c.scale(g.dpr, g.dpr);
    var lp = o.light, ls = lp.s;
    var houses = o.houses.map(function (h) {
      var named = h.id !== 'cottage', whole = named ? !!st.built(h.id) : true;
      return { x: h.x, y: h.y, s: h.s, id: h.id, named: named, whole: whole, lit: whole && !!st.reached, art: named ? 'map-' + h.id + (whole ? '' : '-old') : 'map-cottage-' + ((h.n + ci) % 3) };
    });
    var folk = st.reached ? o.folk.filter(function (p) { return st.won(p.night) && !(st.noNan && p.name === 'nan'); }) : [];
    var ended = !!st.won(28) && ci === 2, boats = [];
    function blob(x, y, rx, ry, col) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.283); c.fill(); }
    function ground() { // the land, the lighthouse on its rock, buildings, boats
    c.drawImage(L.cv, 0, 0, W, H);
    blob(lp.x + T * 0.1, lp.y + ls * 0.36, T * 1.05, T * 0.42, 'rgba(4,10,30,0.45)');
    blob(lp.x, lp.y + ls * 0.33, T * 0.95, T * 0.34, '#3f4a70'); blob(lp.x - T * 0.12, lp.y + ls * 0.3, T * 0.7, T * 0.22, '#6a759c');
    var nan = o.folk.filter(function (p) { return p.name === 'nan'; })[0];
    if (nan) jetty(c, nan, lp, T);
    houses.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (p) {
      // a patch of trodden ground, so a building sits in its own yard rather than on the grass
      if (p.named) blob(p.x, p.y + p.s * 0.37, p.s * 0.56, p.s * 0.16, C.map === 'ice' ? 'rgba(120,135,180,0.45)' : p.whole ? 'rgba(214,180,128,0.55)' : 'rgba(92,86,78,0.55)');
      blob(p.x + p.s * 0.08, p.y + p.s * 0.39, p.s * 0.42, p.s * 0.1, 'rgba(4,10,30,0.4)');
      if (spr[p.art]) c.drawImage(spr[p.art], p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    });
    if (spr['tower-lighthouse']) c.drawImage(spr['tower-lighthouse'], lp.x - ls / 2, lp.y - ls / 2 - T * 0.15, ls, ls);
    if (ended && o.pier) pier(c, o.pier, T, spr);
    if (C.map === 'kelp') { // kelp standing in the shallows, clear of the plank walk and the moorings
      c.lineCap = 'round';
      for (i = 0; i < 260; i++) {
        var kx = rnd(i * 3.7 + 1) * W, ky = 50 + rnd(i * 5.3 + 2) * (H - 60), kr = L.rows[Math.floor(ky / T)];
        if (!kr || !/[W]/.test(kr.charAt(Math.floor(kx / T))) || L.road.some(function (q) { return Math.abs(q.x - kx) < T * 0.6 && Math.abs(q.y - ky) < T * 0.6; })) continue;
        if (hits([kx - 4, ky - T * 0.5, kx + 4, ky], o.spots.map(function (b) { return boatBox(b.x, b.y, b.size); }))) continue;
        for (var s = -1; s <= 1; s++) {
          var sx = kx + s * T * 0.13, sh = T * (0.34 + rnd(i + s) * 0.24);
          c.strokeStyle = s ? '#1c6b4c' : '#53b57a'; c.lineWidth = Math.max(2, T * 0.07);
          c.beginPath(); c.moveTo(sx, ky); c.bezierCurveTo(sx + T * 0.14, ky - sh * 0.35, sx - T * 0.14, ky - sh * 0.65, sx + s * T * 0.06, ky - sh); c.stroke();
        }
      }
    }
    boats = st.reached ? o.spots.filter(function (b) { return st.won(b.k) && b.k !== st.awayBoat; }).sort(function (a, b) { return a.y - b.y; }) : [];
    boats.forEach(function (b) { boat(c, b.x, b.y, b.size, b.flip, b.k); });
    }
    function dusk() { // night: a blue dusk with holes cut where the lamps are
    var night = mk(W / 2, H / 2), n = night.getContext('2d');
    n.scale(0.5, 0.5);
    n.fillStyle = 'rgba(5,10,36,' + ((st.reached ? 0.5 : 0.62) - (C.map === 'ice' ? 0.1 : 0)) + ')'; n.fillRect(0, 0, W, H);
    n.globalCompositeOperation = 'destination-out';
    function hole(x, y, r, a) { glow(n, x, y, r, '255,255,255', a); }
    hole(lp.x, lp.y - T * 0.4, T * 3.6, 0.95);
    if (st.reached) {
      F.nodes.forEach(function (p, k) { var no = C.first + k; if (st.won(no)) hole(p.x, p.y, T * 2.1, 0.8); else if (no === st.next) hole(p.x, p.y, T * 2.8, 1); });
      houses.forEach(function (p) { if (p.lit) hole(p.x, p.y, p.s * (p.named ? 1.15 : 0.95), p.named ? 0.96 : 0.75); else if (p.named) hole(p.x, p.y, p.s * 0.95, 0.66); });
      boats.forEach(function (b) { hole(b.x, b.y - b.size * 0.3, b.size * 1.25, 0.75); });
      folk.forEach(function (p) { hole(p.x, p.y - p.h / 2, p.h * 1.2, 0.85); });
      if (ended && !st.dark && o.pier) hole(o.pier.x, o.pier.y - T * 0.3, T * 1.8, 0.9);
    }
    F.nodes.forEach(function (p) { hole(p.x, p.y, T * 1.4, 0.28); });
    for (i = 0; i < 7; i++) hole(rnd(i + ci * 9) * W, (0.3 + rnd(i + 40) * 0.6) * H, T * 4, 0.16); // moonlight patches
    c.drawImage(night, 0, 0, W, H);
    }
    function lamps() { // warm light added back on top
    c.globalCompositeOperation = 'lighter';
    glow(c, lp.x, lp.y - ls * 0.42, T * 2.3, '255,205,120', 0.5);
    var bg = c.createLinearGradient(lp.x, lp.y - ls * 0.42, lp.x - (lp.x > W / 2 ? 1 : -1) * T * 8, lp.y - ls * 0.42);
    bg.addColorStop(0, 'rgba(255,226,150,0.34)'); bg.addColorStop(1, 'rgba(255,226,150,0)');
    c.fillStyle = bg; c.beginPath(); c.moveTo(lp.x, lp.y - ls * 0.42); c.lineTo(lp.x - (lp.x > W / 2 ? 1 : -1) * T * 8, lp.y - ls * 0.42 - T * 1.5); c.lineTo(lp.x - (lp.x > W / 2 ? 1 : -1) * T * 8, lp.y - ls * 0.42 + T * 0.4); c.fill();
    if (st.reached) {
      houses.forEach(function (p) { if (p.lit) glow(c, p.x, p.y + p.s * 0.18, p.s * (p.named ? 0.9 : 0.75), '255,165,70', p.named ? 0.26 : 0.18); });
      boats.forEach(function (b) { var n = b.k === 28 ? 1.5 : 1; glow(c, b.x - b.flip * b.size * 0.42, b.y - b.size * 0.31, b.size * 0.45 * n, '255,210,120', 0.8); glow(c, b.x, b.y + b.size * 0.14, b.size * 0.55 * n, '255,170,80', 0.2); });
      if (ended && !st.dark && o.pier) glow(c, o.pier.x, o.pier.y - T * 0.55, T * 1.2, '255,200,100', 0.7);
      F.nodes.forEach(function (p, k) { var no = C.first + k; if (st.won(no)) glow(c, p.x, p.y, T * 1.2, '255,170,70', 0.3); else if (no === st.next) glow(c, p.x, p.y, T * 1.9, '255,190,90', 0.45); });
      // the road lantern-lit as far as the keeper has come
      var far = st.next - C.first + L.lead, last = -1e9, run = 0;
      for (i = 1; i < L.road.length; i++) {
        var q = L.road[i]; run += Math.hypot(q.x - L.road[i - 1].x, q.y - L.road[i - 1].y);
        if (q.seg >= far || run - last < 15) continue;
        last = run; glow(c, q.x, q.y, 6.5, '255,214,130', 0.85);
      }
    }
    c.globalCompositeOperation = 'source-over';
    }
    function life() {
    // chimney smoke over the homes that are lived in
    houses.forEach(function (p) {
      if (!p.lit || !(p.id === 'lamp' || p.id === 'cottage')) return;
      var sx = p.x + p.s * (p.id === 'lamp' ? 0.17 : 0.1), sy = p.y - p.s * (p.id === 'lamp' ? 0.28 : 0.3);
      [[0, 0, 0.07], [0.07, -0.12, 0.09], [0.02, -0.26, 0.11]].forEach(function (q, j) { blob(sx + q[0] * p.s, sy + q[1] * p.s, q[2] * p.s, q[2] * p.s * 0.85, 'rgba(214,224,255,' + (0.62 - j * 0.17) + ')'); });
    });
    // whoever is home stands outside, in the light
    folk.forEach(function (p) {
      var im = spr['map-who-' + p.name], h = p.h * 1.08, w = h * 0.75;
      glow(c, p.x, p.y - p.h * 0.45, p.h * 0.85, '255,214,140', 0.4);
      blob(p.x, p.y, w * 0.42, w * 0.13, 'rgba(4,10,30,0.5)');
      if (im) c.drawImage(im, p.x - w / 2, p.y - h * 0.95, w, h);
    });
    // fireflies
    if (st.reached) for (i = 0; i < 22; i++) {
      var fx = rnd(i * 3 + ci) * W, fy = (0.25 + rnd(i * 7 + 2) * 0.7) * H, row = L.rows[Math.floor(fy / T)];
      if (row && /[GL]/.test(row.charAt(Math.floor(fx / T)))) { glow(c, fx, fy, 7, '255,230,140', 0.55); c.fillStyle = '#FFF3B0'; c.fillRect(fx - 1, fy - 1, 2, 2); }
    }
    // shade under the title and the buttons, so they read on any picture
    var tg = c.createLinearGradient(0, 0, 0, 84); tg.addColorStop(0, 'rgba(4,8,26,0.72)'); tg.addColorStop(1, 'rgba(4,8,26,0)'); c.fillStyle = tg; c.fillRect(0, 0, W, 84);
    var bgr = c.createLinearGradient(0, H - 110, 0, H); bgr.addColorStop(0, 'rgba(4,8,26,0)'); bgr.addColorStop(1, 'rgba(4,8,26,0.7)'); c.fillStyle = bgr; c.fillRect(0, H - 110, W, 110);
    var vg = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.68); vg.addColorStop(0, 'rgba(3,6,20,0)'); vg.addColorStop(1, 'rgba(3,6,20,0.45)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
    if (!st.reached) { // still out in the fog
      c.fillStyle = 'rgba(120,138,190,0.2)'; c.fillRect(0, 0, W, H);
      for (i = 0; i < 46; i++) {
        var px = rnd(i * 5 + ci) * W * 1.1 - W * 0.05, py = rnd(i * 11 + 3) * H, rr = T * (1.6 + rnd(i) * 2.6);
        c.save(); c.translate(px, py); c.scale(1.9, 0.7); glow(c, 0, 0, rr, '196,208,240', 0.2); c.restore();
      }
    }
    kept.push({ sig: sig, cv: cv }); if (kept.length > 4) kept.shift();
    }
    return { cv: function () { return cv; }, jobs: [ground, dusk, lamps, life].map(function (f) {
      return function () { if (key !== shotSize) return; f(); if (staged) flush(cv); };
    }) };
  }
  var probe = null;
  function flush(cv) { // have the drawing done now, not on the frame that first shows it
    if (!probe) probe = mk(1, 1).getContext('2d', { willReadFrequently: true });
    probe.drawImage(cv, 0, 0, 1, 1, 0, 0, 1, 1); probe.getImageData(0, 0, 1, 1);
  }
  // a little plank landing from the lighthouse rock out past Nan's feet, so she stands by her lighthouse and not on the water
  function jetty(c, nan, lp, T) {
    var side = nan.x < lp.x ? -1 : 1, x0 = lp.x + side * T * 0.25, x1 = nan.x + side * T * 0.6, y = nan.y - T * 0.08, h = T * 0.2, a = Math.min(x0, x1), w = Math.abs(x1 - x0), i;
    c.save(); c.lineJoin = 'round'; c.strokeStyle = '#0A1226';
    c.fillStyle = 'rgba(4,10,30,0.35)'; c.beginPath(); c.ellipse(a + w / 2, y + h + T * 0.16, w * 0.55, T * 0.1, 0, 0, 6.283); c.fill();
    c.fillStyle = '#6b4b30'; c.lineWidth = 1.5;
    [x1 - side * 4, nan.x - side * T * 0.3].forEach(function (x) { c.beginPath(); c.rect(x - 2, y + h - 1, 4, T * 0.22); c.fill(); c.stroke(); });
    c.fillStyle = '#b98d5c'; c.lineWidth = 1.8; c.beginPath(); c.rect(a, y, w, h); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(62,40,22,0.7)'; c.lineWidth = 1.1;
    for (i = a + 5; i < a + w - 3; i += 5) { c.beginPath(); c.moveTo(i, y + 1); c.lineTo(i, y + h - 1); c.stroke(); }
    c.restore();
  }

  // the spur off Ice Pier where Nan hung a lamp for the Old Fog: planks from the road (x0, y0) out to the lamp (x, y)
  function pier(c, p, T, spr) {
    var len = Math.hypot(p.x - p.x0, p.y - p.y0), w = T * 0.46, i;
    c.save(); c.lineJoin = 'round'; c.strokeStyle = '#0A1226';
    [0.45, 0.98].forEach(function (f) { // piles standing in the water
      [-1, 1].forEach(function (side) {
        var px = p.x0 + (p.x - p.x0) * f - (p.y - p.y0) / len * w * 0.55 * side, py = p.y0 + (p.y - p.y0) * f + (p.x - p.x0) / len * w * 0.55 * side;
        c.fillStyle = '#6b4b30'; c.lineWidth = 1.6; c.beginPath(); c.rect(px - 2.5, py - 3, 5, T * 0.28); c.fill(); c.stroke();
      });
    });
    c.translate(p.x0, p.y0); c.rotate(Math.atan2(p.y - p.y0, p.x - p.x0));
    c.fillStyle = '#b98d5c'; c.lineWidth = 2.2; c.beginPath(); c.rect(0, -w / 2, len + T * 0.2, w); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(62,40,22,0.75)'; c.lineWidth = 1.3;
    for (i = 6; i < len + T * 0.2 - 3; i += 6) { c.beginPath(); c.moveTo(i, -w / 2 + 1.5); c.lineTo(i, w / 2 - 1.5); c.stroke(); }
    c.restore();
    if (spr['decor-lamp']) c.drawImage(spr['decor-lamp'], p.x - T * 0.55, p.y - T * 0.96, T * 1.1, T * 1.1);
  }

  // ---------- the Old Fog: far and faint at a coast's first night, nearer with every win, looming by the boss lantern on his night ----------
  // next: the coast's progress as a night number. {x, y} is his middle, scale his size (1 = T * 3.6 wide), alpha how clear he is.
  // After the last night he visits Nan's pier (pass notYet to ask where he stood before it was won).
  function oldFogAt(ci, g, next, notYet) {
    var C = COASTS[ci], n = C.at.length, boss = C.first + n - 1, o = layout(ci, g), F = grid(ci, g).F, T = g.T, W = T * 3.6;
    var visit = boss === Camp.last() && (next > boss || (next === boss && Camp.won(boss) && !notYet));
    if (next > boss && !visit) return null;
    var boats = o.spots.map(function (b) { return boatBox(b.x, b.y, b.size); });
    function place(x, y, scale, alpha) { return fogPlace(ci, g, o, boats, x, y, scale, alpha); }
    if (visit) return o.visit || place(o.light.x - T * 1.3, o.light.y - T * 0.5, 0.5, 0.95);
    var t = Math.max(0, Math.min(1, (next - C.first) / (n - 1))), far = F.pt(C.fog);
    if (t === 1 && o.loom) return o.loom;
    var near = beside(C, F, T);
    return place(far.x + (near.x - far.x) * t, far.y + (near.y - far.y) * t, 0.46 + 0.74 * Math.pow(t, 1.3), 0.5 + 0.5 * t);
  }
  function beside(C, F, T) { var lamp = F.nodes[C.at.length - 1]; return { x: lamp.x - T * 2.4, y: lamp.y - T * 1.6 }; }
  function shared(b, q) { return Math.max(0, Math.min(b[2], q[2]) - Math.max(b[0], q[0])) * Math.max(0, Math.min(b[3], q[3]) - Math.max(b[1], q[1])); }
  // the free place for the Old Fog nearest (x, y): never on a lantern or words, and off the boats and roofs where it can be
  function fogPlace(ci, g, o, boats, x, y, scale, alpha) {
    var C = COASTS[ci], F = grid(ci, g).F, T = g.T, W = T * 3.6, best = null;
    var keep = hudBoxes(ci, g).concat(lanternBoxes(C, F, g), [[-99, -99, g.l, g.h], [g.w - g.r, -99, g.w + 99, g.h]]);
    for (var sc = scale; sc > 0.2; sc *= 0.92) {
      var w = W * sc, h = w * 0.66, bd = 1e9, px, py;
      best = null;
      for (py = g.t + h / 2 - 6; py < g.h - h / 2; py += 6) for (px = g.l + w / 2; px < g.w - g.r - w / 2; px += 6) {
        var d = Math.hypot(px - x, (py - y) * 1.3);
        if (d >= bd) continue;
        var b = [px - w * 0.42, py - h * 0.45, px + w * 0.42, py + h * 0.45];
        if (hits(b, keep)) continue;
        boats.forEach(function (q) { d += shared(b, q) / 8; });
        o.solid.forEach(function (q) { d += shared(b, q) / 30; });
        if (d < bd) { bd = d; best = { x: px, y: py, scale: sc, alpha: alpha }; }
      }
      // a smaller shape nearby reads better than a big one flung across the map
      if (best && Math.hypot(best.x - x, best.y - y) < T * 4 && bd < T * 6) return best;
    }
    return best;
  }
  function fogHtml(at, g) {
    var w = g.T * 3.6 * at.scale;
    return '<div class="ns-oldfog" style="left:' + (at.x - w / 2).toFixed(1) + 'px;top:' + (at.y - w * 0.33).toFixed(1) + 'px;width:' + w.toFixed(1) + 'px;height:' + (w * 0.66).toFixed(1) + 'px;opacity:' + at.alpha.toFixed(2) + '">' +
      '<div class="of-drift"><i class="of-mist"></i>' + ic('enemy-oldfog') + '<i class="of-mist low"></i></div></div>';
  }
  UI.mapKit = { coasts: COASTS, geom: geom, frameOf: frameOf, land: land, picture: picture, spots: spots, layout: layout, boat: boat, glow: glow, drop: dropPicture, coastOf: coastOf, oldFogAt: oldFogAt, approach: approach };

  // ---------- painting ahead: one job per idle slot, never while a finger is down ----------
  var down = false, touched = -1e9;
  ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) {
    root.addEventListener(t, function () { if (t !== 'pointermove') down = t === 'pointerdown'; touched = performance.now(); }, true);
  });
  function ahead(jobs, alive, gap, quiet) {
    if (!jobs.length) return;
    setTimeout(function () {
      function run() {
        if (!alive()) return;
        if (!down && !(UI.mapScene && UI.mapScene.active) && performance.now() - touched > (quiet === undefined ? 600 : quiet)) jobs.shift()();
        ahead(jobs, alive, gap, quiet);
      }
      if (root.requestIdleCallback && !gap) root.requestIdleCallback(run, { timeout: 1500 }); else run(); // in a hurry: just let taps in between pieces
    }, gap || 350);
  }

  // ---------- what a first win's scene needs, as one queue of short jobs ----------
  // Painted from the moment of victory, while the results or the unlock card are up, and finished between the scene's own
  // frames if the player is quicker than that. level: 1 = the first frame can show, 2 = the win's picture, 3 = everything.
  var queue = null;
  function sceneQueue(n, next, g) {
    fresh(g);
    var built = Object.keys(LCS.data.upgrades).sort().join(), key = [n, next, g.key, built].join('|');
    if (queue && queue.key === key) return queue;
    var from = coastOf(n), to = coastOf(next), st = mapState(next);
    var won = function (k) { return k === n ? Camp.won(k) || 1 : Camp.won(k); }; // at victory the save doesn't have it yet
    var q = queue = { key: key, n: n, level: 0, jobs: [] };
    function then(f) { var more = f(); if (more) q.jobs.unshift.apply(q.jobs, more); }
    function ground(ci) { return [function () { layout(ci, g); }, function () { then(function () { return landSteps(ci, g, true).jobs; }); }]; }
    function paint(ci, s) { return function () { then(function () { return pictureSteps(ci, g, s, true).jobs; }); }; }
    function mark(level) { return function () { q.level = level; }; }
    var scene = UI.mapScene.warm({ g: g, night: n, next: next, last: Camp.last(), from: from, to: to, won: won, built: st.built });
    var full = function (ci) { return paint(ci, { won: won, next: next, built: st.built, reached: ci === from || won(COASTS[ci].first - 1) >= 1 }); };
    q.jobs = ground(from).concat(paint(from, scene.old[1]), mark(1), paint(from, scene.mid[1]), mark(2), full(from),
      to === from ? [] : ground(to).concat(paint(to, scene.dim[1]), full(to)), scene.sprites, mark(3));
    // run(budget): jobs for about that many ms (at least one); until(level): all it takes, now
    q.run = function (ms) { var t = performance.now(); while (q.jobs.length) { q.jobs.shift()(); if (performance.now() - t >= ms) break; } };
    q.until = function (level) { while (q.level < level && q.jobs.length) q.jobs.shift()(); };
    return q;
  }
  // at victory (with the night just won), and again as the results and unlock cards come up
  UI.warmScene = function (night) {
    var n = night || LCS.data.pendingScene;
    if (!n || !UI.mapScene || (!night && !Camp.won(n))) return;
    var next = n, G = App.G;
    if (night) { for (next = 1; next < Camp.last() && (next === n || Camp.won(next)); next++); } else next = Camp.next();
    var q = sceneQueue(n, next, geom());
    if (q.pumping) return;
    q.pumping = true;
    function alive() {
      var yes = queue === q && (LCS.data.pendingScene === n || (App.G === G && G.phase === 'victory')) && !document.querySelector('#overlay .ns');
      if (!yes) q.pumping = false;
      return yes;
    }
    var pump = []; // one of the queue's jobs at a time, for as long as there are any
    pump.push(function () { q.run(50); if (q.jobs.length) pump.push(pump.self); });
    pump.self = pump[0];
    ahead(pump, alive, 8, 200);
  };
  // a battle starts: give back the map's big canvases, keeping only the ground of the coast being played (the slow part)
  UI.dropMap = function (ci) {
    queue = null;
    Object.keys(shots).forEach(function (k) { shots[k].forEach(function (q) { q.cv.width = q.cv.height = 0; }); });
    shots = {};
    Object.keys(lands).forEach(function (k) { if (+k !== ci) { lands[k].cv.width = lands[k].cv.height = 0; delete lands[k]; } });
    if (UI.mapScene) UI.mapScene.drop();
  };
  // a finished picture still sitting in a map that has left the screen holds that whole map (buttons and all): take it out
  UI.looseMap = function () {
    Object.keys(shots).forEach(function (k) { shots[k].forEach(function (q) { if (q.cv.parentNode && !q.cv.isConnected) q.cv.parentNode.removeChild(q.cv); }); });
  };
  // forget one finished picture (a scene's "before")
  function dropPicture(cv) {
    Object.keys(shots).forEach(function (k) { shots[k] = shots[k].filter(function (q) { return q.cv !== cv; }); });
    cv.width = cv.height = 0;
  }
  function mapState(next) {
    var d = LCS.data;
    return { won: function (k) { return Camp.won(k); }, next: next, built: function (b) { return !!d.upgrades[b]; } };
  }

  // ---------- Pip stands beside the next night, on a side where no other lantern or its stars get covered ----------
  var SIDES = [-135, -45, 180, 0, 135, 45, -90, 90, -112, -68, 158, 22, 112, 68, -158, -22], pipAt = { x: -31, y: -32 }; // from the lantern's middle, before --k
  function placePip(F, C, k, next, boxes) {
    var me = F.nodes[next - C.first], best = null;
    // the lantern he walked from (or the road in), so he waits on the near side, beside or just below this one
    var prev = F.nodes[next - C.first - 1] || F.pt(C.from[C.from.length - 1]), side = prev.x < me.x ? -1 : 1;
    var want = Math.atan2(0.3, side) * 180 / Math.PI;
    [43, 50, 58, 66].forEach(function (d) {
      SIDES.forEach(function (deg) {
        var dx = Math.cos(deg * Math.PI / 180) * d, dy = Math.sin(deg * Math.PI / 180) * d, x = me.x + dx * k, y = me.y + dy * k, bad = 0, R = 22 * k;
        boxes.forEach(function (b) { var far = Math.hypot(x - Math.max(b[0], Math.min(b[2], x)), y - Math.max(b[1], Math.min(b[3], y))); if (far < R) bad += R - far + 1; });
        F.nodes.forEach(function (p, i) {
          if (p === me) return;
          var far = Math.hypot(x - p.x, y - p.y) - R - (BOSS[C.first + i] ? 30 : 25) * k; // the lantern, its ring and padlock
          if (far < 0) bad -= far;
        });
        var turn = Math.abs(((deg - want + 540) % 360) - 180), score = turn / 45 + (d - 43) / 16 + (dy < -20 ? 1.5 : 0);
        if (!best || bad < best.bad - 0.5 || (bad < best.bad + 0.5 && score < best.score)) best = { bad: Math.min(bad, best ? best.bad : bad), score: score, x: dx, y: dy };
      });
    });
    pipAt = best;
  }
  // what else on a coast Pip must not sit on: stars under won lanterns, the boss badges and the controls on screen
  function solids(el, F, C, k, next, side) {
    var out = [];
    F.nodes.forEach(function (p, i) {
      var n = C.first + i, big = BOSS[n] ? 4 : 0;
      if (Camp.won(n)) out.push([p.x - 22 * k, p.y + (17 + big) * k, p.x + 22 * k, p.y + (36 + big) * k]);
      if (BOSS[n]) out.push([p.x + 7 * k, p.y - 35 * k, p.x + 37 * k, p.y - 11 * k]);
      if (n === next && LC.NIGHTS[n].reward.kind === 'tower') out.push([p.x + (side < 0 ? -37 : 9) * k, p.y + 5 * k, p.x + (side < 0 ? -9 : 37) * k, p.y + 33 * k]); // its reward badge
    });
    Array.prototype.forEach.call(el.querySelectorAll('#ns-card, .ns-top .tt, .ns-chips, .ns-bar, .ns-arrow:not([hidden])'), function (q) { var r = q.getBoundingClientRect(); var a = q.matches('.tt, .ns-chips, .ns-arrow') ? 6 : 0; out.push([r.left - a, r.top - a, r.right + a, r.bottom + a]); });
    out.push([-99, -99, 0, root.innerHeight + 99], [root.innerWidth, -99, root.innerWidth + 99, root.innerHeight + 99]);
    return out;
  }

  // Pip beside night `at` on coast ci. The next lantern's reward badge hangs lower right; where that leaves Pip no clean
  // spot, the badge changes sides and he gets the one it had. Returns where the badge went (1 right, -1 left).
  function pipBeside(el, g, ci, at, next) {
    var C = COASTS[ci], F = frameOf(C, g), badged = coastOf(next) === ci && LC.NIGHTS[next].reward.kind === 'tower', best = null;
    (badged ? [1, -1] : [1]).forEach(function (side) {
      placePip(F, C, g.k, at, solids(el, F, C, g.k, next, side).concat(standing(ci, g)));
      if (!best || pipAt.bad < best.at.bad - 0.5) best = { at: pipAt, side: side };
    });
    pipAt = best.at;
    return best.side;
  }

  // the boats that are home, the buildings and the people: Pip stands clear of them too
  function standing(ci, g) {
    var o = layout(ci, g);
    return o.spots.filter(function (b) { return Camp.won(b.k); }).map(function (b) { return boatBox(b.x, b.y, b.size); }).concat(o.solid, o.folk.reduce(function (a, p) { var q = [p.x - p.h * 0.36, p.y - p.h, p.x + p.h * 0.36, p.y]; return p.name === 'nan' ? a.concat([q, q, q]) : a; }, []));
  }

  // ---------- what the card says ----------
  var NUM = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times', 'seven times'];
  function tideLine(N) {
    if (N.n === 1 && !Camp.won(1)) return ''; // the first flood is a surprise
    var turns = 0, i;
    if (!N.tides) return N.n === 12 ? 'The tide turns four times.' : '';
    for (i = 1; i < N.tides.length; i++) if (N.tides.charAt(i) !== N.tides.charAt(i - 1)) turns++;
    return turns ? 'The tide turns ' + (NUM[turns] || turns + ' times') + '.' : N.tides.charAt(0) === 'H' ? 'The tide stays high.' : 'The tide stays low.';
  }
  function sentence(t) { return /[.!?]$/.test(t) ? t : t + '.'; }
  function stormMedal(n) { return !!(LCS.data.stormWon || {})[n]; }
  // the run waiting behind the map (opened from the pause menu): night n itself, not finished yet
  function running(G) { return !!G && G.phase !== 'victory' && G.phase !== 'defeat'; }
  // an unwon night's reward as a dark shape with a brass rim: something to wonder about
  function silhouette(info) {
    // pearls have their own drawing: a shape of one colour can't show pearls lying in a shell
    if (!info.art) return '<i class="sil shellful" aria-hidden="true"><img src="' + window.LCArt.src('map-tease-pearls').replace(/"/g, '%22') + '" alt=""></i>';
    var name = info.art, url = window.LCArt.src(name).replace(/"/g, '%22').replace(/'/g, '%27');
    return '<i class="sil" aria-hidden="true"><i style="-webkit-mask-image:url(\'' + url + '\');mask-image:url(\'' + url + '\')"></i></i>';
  }
  var TEASE = {
    tower: 'Win this night to bring home a new tower.',
    village: 'Win this night to bring the villagers\' savings home.',
    lens: 'Win this night to bring home a new power.',
    mode: 'Win this night to open up new challenges.',
    pearls: 'Win this night and pearls will wash ashore.',
    lamp: 'Win this night to give your lighthouse a new look.',
    node: 'Win this night to teach your lighthouse a new trick.',
    storm: 'Win this night and a braver challenge will be waiting for you.'
  };
  // the pearl nights lead with what else is at stake, where that's more than pearls
  function tease(n) {
    var rw = LC.NIGHTS[n].reward;
    if (rw.kind !== 'pearls') return TEASE[rw.kind];
    if (BOSS[n]) return 'Win this night to send the Old Fog packing. Pearls will wash ashore.';
    if (BOSS[n + 1]) return 'The Old Fog is close now. Win this night and pearls will wash ashore.';
    return 'Win this night to light a boat home, and pearls will wash ashore.';
  }
  function cardHtml(n, held) {
    var N = LC.NIGHTS[n], won = Camp.won(n), open = Camp.unlocked(n), rw = rewardInfo(N.reward), next = Camp.next();
    var h = '<div class="cd-t"><div class="cd-h"><b>Night ' + n + ': ' + N.name + '</b><em class="wv">' + N.total + ' waves</em></div>' +
      '<span class="nsb">' + (n === next && !won ? Story.before(n) : sentence(N.sub)) + '</span>' +
      '<span class="chl">' + STAR1 + (won >= 3 ? 'You\'ve earned all three stars here.' : sentence(LC.challengeText(n))) + '</span>' +
      '<span class="ft"><span class="td">' + tideLine(N) + '</span>' +
      '<span class="rw' + (won ? ' got' : '') + '">' + (won ? artHtml(rw) + '<em>' + wonLine(N.reward) + '</em>' : silhouette(rw) + '<em>' + (root.LCE && LCE.gated(n) ? 'This night is part of the full game.' : tease(n)) + '</em>') + '</span></span></div>';
    var paid = !!(root.LCE && LCE.gated(n)); // the free version: a night that comes with the full game
    if (!open) return h + '<div class="cd-go lock">' + LOCK + '<span>' + (paid && LCE.gated(n - 1) ? 'In the full game' : 'Win Night ' + (n - 1) + ' first') + '</span></div>';
    var storm = Camp.storm() && (won >= 3 || (n === 12 && won > 0)) && !(held && held.storm);
    return h + '<div class="cd-go' + (held ? ' held' : '') + '"><button id="ns-play"' + (paid && !held ? ' class="paid"' : '') + '>' + (held ? 'Resume' : paid ? 'Full game' : 'Play') + '</button>' + (held ? '<button class="stm" id="ns-over">Start over</button>' : '') +
      (storm ? '<button class="stm' + (stormMedal(n) ? ' on' : '') + '" data-n="' + n + '" aria-label="Play this night on Storm Tide for a medal">' + ic('ui-storm') + 'Storm</button>' : '') + '</div>';
  }

  function barBtn(id, art, name, ok, extra) {
    return '<button class="mode' + (ok ? '' : ' lock') + '" id="' + id + '"><span class="mi">' + ic(art) + (extra || '') + '</span><b>' + name + '</b></button>';
  }
  var navBack = null, resizing = 0, builtFor = '';
  root.addEventListener('resize', function () {
    clearTimeout(resizing);
    resizing = setTimeout(function () { if (document.querySelector('#overlay .ns') && !$('sheet') && root.innerWidth > root.innerHeight && geom().key !== builtFor) UI.showNights(navBack); }, 250); // phones send resizes that change nothing
  });

  // "Play Night N" on the unlock card: the map plays the win by itself and goes straight on into the night. Where the scene
  // can't run, the night just starts.
  UI.sailTo = function (n) {
    var go = function (read) { UI.startRun('night', n, { sailed: true, told: read === true }); };
    if (!UI.mapScene || LCS.data.pendingScene !== n - 1 || (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches)) return go();
    try { UI.showNights(null, go); } catch (e) { root.console.error(e); go(); }
  };

  // `go` (from sailTo) makes the map a passing scene: no card or buttons, and go() when it's done
  // another tab changed the save (store.js): draw the map again, if it is what is on screen and at rest
  UI.refreshMap = function () {
    if (!document.querySelector('#overlay .ns:not(.auto)') || $('sheet') || UI.mapScene && UI.mapScene.active) return;
    var d = LCS.data, won = d.pendingScene; // a win waiting to be shown is the other tab's to show
    delete d.pendingScene;
    UI.showNights(navBack);
    if (won) d.pendingScene = won;
  };
  UI.showNights = function (back, go) {
    navBack = back;
    var d = LCS.data, next = Camp.next(), LAST = Camp.last(), g = geom(), n;
    fresh(g);
    builtFor = g.key;
    var st = mapState(next);
    var home = coastOf(next), progress = Camp.won(LAST) ? LAST + 1 : next;
    var paused = back && running(App.G) && !App.G.endless ? App.G.night : 0, start = paused ? coastOf(paused) : home; // from the pause menu the map opens on that night
    var held = function (k) { var G = App.G; return back && running(G) && !G.endless && G.night === k ? G : null; };
    var html = '<div class="ns' + (go ? ' auto' : '') + '"><div class="ns-coasts">';
    COASTS.forEach(function (C, ci) {
      var F = frameOf(C, g);
      html += '<section class="ns-coast" data-c="' + ci + '">';
      var fog = oldFogAt(ci, g, progress);
      if (fog) html += fogHtml(fog, g);
      F.nodes.forEach(function (p, k) {
        n = C.first + k;
        var won = Camp.won(n), open = Camp.unlocked(n), isNext = open && !won && n === next;
        html += '<button class="nc' + (won ? ' won' : '') + (isNext ? ' next' : '') + (!open ? ' lock' : '') + (BOSS[n] ? ' long' : '') + '" data-n="' + n + '" style="left:' + p.x.toFixed(1) + 'px;top:' + p.y.toFixed(1) + 'px" aria-label="Night ' + n + ', ' + LC.NIGHTS[n].name + '">' +
          '<span class="node"><b>' + n + '</b>' + (open ? '' : LOCK) + '</span>' + (BOSS[n] ? ic('enemy-oldfog', 'emb') : '') + (won ? miniStars(won) : '') +
          (isNext && LC.NIGHTS[n].reward.kind === 'tower' ? '<span class="tz">' + silhouette(rewardInfo(LC.NIGHTS[n].reward)) + '</span>' : '') +
          (isNext ? '<span class="pip">' + ic('who-pip') + '</span>' : '') + '</button>';
      });
      html += '</section>';
    });
    var waitingEndless = !!(UI.heldRun() && UI.heldRun().endless);
    var tot = Camp.stars(), homeBoats = Story.home(d.campaign.won);
    html += '</div><div class="ns-top">' + (back ? '<button class="bk-btn" id="ns-back" aria-label="Back">&lsaquo;</button>' : '') +
      '<div class="tt"><h1 id="ns-name"></h1><small class="boats">' + homeBoats + ' of ' + Story.FLEET + ' boats ' + (homeBoats === 1 ? 'is' : 'are') + ' home</small></div>' +
      '<div class="ns-chips"><span class="chip"><b>' + tot + '</b> of ' + (LAST * 3) + STAR1 + '</span><span class="chip">' + ic('ui-pearl') + '<b>' + d.pearls + '</b></span>' + (root.LCFS && LCFS.supported() && !LCFS.chromeless() ? '<button class="ns-gear ns-fs' + (LCFS.active() ? ' on' : '') + '" id="ns-fs" aria-label="Full screen"><svg class="fs-in" viewBox="0 0 24 24" fill="none" stroke="#FFD98A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><svg class="fs-out" viewBox="0 0 24 24" fill="none" stroke="#FFD98A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg></button>' : '') + '<button class="ns-gear" id="ns-set" aria-label="Settings">' + UI.GEAR + '</button></div></div>' +
      '<div class="ns-dots"><i></i><i></i><i></i></div>' +
      '<button class="ns-arrow prev" aria-label="Previous coast"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>' +
      '<button class="ns-arrow nxt" aria-label="Next coast"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>' +
      '<div class="ns-bar">' +
      barBtn('ns-vil', 'decor-house', 'Village', true) + barBtn('ns-log', 'ui-book', 'Keeper\'s Log', true) +
      barBtn('m-uncharted', 'ui-compass', 'Uncharted', Camp.won(4) >= 1, UI.unchartedSaved() ? '<i class="dot"></i>' : '') +
      barBtn('m-endless', 'ui-endless', 'Endless', Camp.won(8) >= 1, waitingEndless ? '<em class="eb">Resume</em>' : d.endlessBest ? '<em class="eb">Best ' + d.endlessBest + '</em>' : '') +
      barBtn('m-storm', 'ui-storm', 'Storm', Camp.storm()) +
      '</div>' +
      '<div id="ns-card"></div><div id="ns-msg" role="status"></div></div>';
    UI.overlay(html, 'full nights');

    var el = document.querySelector('#overlay .ns'), panes = el.querySelectorAll('.ns-coast'), arrows = el.querySelectorAll('.ns-arrow'), dots = el.querySelectorAll('.ns-dots i');
    el.style.setProperty('--l', g.l + 'px'); el.style.setProperty('--r', g.r + 'px'); el.style.setProperty('--t', g.t + 'px'); el.style.setProperty('--b', g.b + 'px');
    el.style.setProperty('--k', g.k); el.style.setProperty('--mid', Math.round((g.y0 + g.y1) / 2) + 'px');
    if (g.narrow) el.classList.add('narrow');
    var bar = el.querySelector('.ns-bar'); if (bar.children.length < 6 && g.w - g.l - g.r >= 600) bar.style.minWidth = bar.offsetWidth + bar.lastElementChild.offsetWidth + 'px'; // the map and card keep clear of the village as if the bar had six buttons (a narrow screen needs that width for the card)
    el.style.setProperty('--bar', bar.offsetWidth + 'px');
    // the long form of the boat count, where the header has room for it
    var boats = el.querySelector('.ns-top .boats');
    if (homeBoats === 1) {
      var short_ = boats.textContent; boats.textContent = 'One boat is home, and ' + (Story.FLEET - 1) + ' are still out there.';
      if (boats.getBoundingClientRect().right > el.querySelector('.ns-chips').getBoundingClientRect().left - 8) boats.textContent = short_;
    }
    var cur = -1, sel = 0, scene = null;
    function resume() { App.ui.paused = false; UI.closeOverlay(); UI.dropMap(coastOf(App.G.night || next)); }
    // starting a run while another is waiting takes a second, deliberate tap on the same button
    var armed = null, msgT = 0;
    function disarm() { var b = armed; armed = null; if (b) UI.calm(b); }
    function msg(t) { var m = el.querySelector('#ns-msg'); m.textContent = t; m.classList.add('show'); clearTimeout(msgT); msgT = setTimeout(hush, 2800, true); }
    function hush() { var m = el.querySelector('#ns-msg'); disarm(); clearTimeout(msgT); if (m) m.classList.remove('show'); } // this map's own line: an older map's timer mustn't hide it
    // The button itself turns red and says "Tap again", right under the finger; the line at the top says what would be lost.
    function ask(btn) {
      if (btn.classList.contains('mode')) { // a village button keeps its picture: only its name changes
        var name = btn.querySelector('b'), was = name.textContent;
        if (UI.confirmTap(btn, null, function () { name.textContent = was; })) return true;
        name.textContent = 'Tap again';
      } else if (UI.confirmTap(btn, btn.classList.contains('nc') ? null : 'Tap again')) return true;
      clearTimeout(btn.armT); // it goes back when the line does (hush), not on a clock of its own
      return false;
    }
    function leave(btn, go, ev) {
      var G = UI.heldRun();
      if (G && G.un && G.phase !== 'wave') G = null; // a coast between waves is saved as it stands
      if (G) {
        if (armed !== btn) disarm(); // one question at a time
        if (!ask(btn)) { armed = btn; msg(UI.lossAsk(G)); return; }
        armed = null;
      }
      UI.go(ev, go);
    }
    function play(btn, k, ev) { if (held(k)) UI.go(ev, resume); else leave(btn, function () { UI.startRun('night', k); }, ev); }
    function paint(ci) {
      if (scene && scene.defer && !scene.painted) return; // the scene's "before" covers it until its turn comes
      var pane = panes[ci], cv = picture(ci, g, { won: st.won, next: next, built: st.built, reached: Camp.unlocked(COASTS[ci].first) });
      if (cv.parentNode !== pane) { cv.className = 'ns-art'; pane.insertBefore(cv, pane.firstChild); }
    }
    function select(k) {
      sel = k;
      Array.prototype.forEach.call(el.querySelectorAll('.nc'), function (b) { b.classList.toggle('sel', +b.getAttribute('data-n') === k); });
      var card = $('ns-card'); card.innerHTML = cardHtml(k, held(k));
      if (k === LAST && Camp.won(LAST)) card.querySelector('.nsb').textContent = Story.ALL_HOME; // there is no next night to tell of
      UI.on('#ns-play', function (ev) { LCA.unlock(); play($('ns-play'), k, ev); });
      UI.on('#ns-over', function (ev) { LCA.unlock(); var mode = App.G.storm ? 'storm' : 'night'; leave($('ns-over'), function () { UI.startRun(mode, k); }, ev); });
      UI.on('#ns-card .stm[data-n]', function (ev) { LCA.unlock(); leave(card.querySelector('.stm[data-n]'), function () { UI.startRun('storm', k); }, ev); });
    }
    function show(ci) {
      if (ci === cur || ci < 0 || ci > 2) return;
      paint(ci);
      if (cur >= 0) hush();
      var C = COASTS[ci], k, dir = ci > cur ? 1 : -1;
      if (cur < 0) el.classList.add('still'); // the map opens whole: its picture doesn't fade in behind the card and buttons
      for (k = 0; k < 3; k++) panes[k].className = 'ns-coast' + (k === ci ? ' on' : (k < ci ? ' before' : ' after'));
      if (cur < 0) { void el.offsetWidth; el.classList.remove('still'); }
      if (cur >= 0) panes[ci].classList.add(dir > 0 ? 'fromR' : 'fromL');
      cur = ci;
      $('ns-name').textContent = LC.MAPS[C.map].name;
      arrows[0].hidden = ci === 0; arrows[1].hidden = ci === 2;
      arrows[0].classList.toggle('home', home < ci); arrows[1].classList.toggle('home', home > ci);
      for (k = 0; k < 3; k++) dots[k].className = k === ci ? 'on' : '';
      // the card follows the coast: the next night if it's here, else the furthest night reached, else the first
      var pick = C.first;
      if (paused && coastOf(paused) === ci) pick = paused;
      else if (coastOf(next) === ci) pick = next;
      else for (k = C.first; k < C.first + C.at.length; k++) if (Camp.unlocked(k)) pick = k;
      if (!sel || coastOf(sel) !== ci) select(pick);
    }
    var pip = el.querySelector('.pip');
    if (pip) {
      var HC = COASTS[home];
      $('ns-card').innerHTML = cardHtml(next, held(next)); $('ns-name').textContent = LC.MAPS[HC.map].name;
      el.querySelector('.ns-arrow.prev').hidden = home === 0; el.querySelector('.ns-arrow.nxt').hidden = home === 2;
      var tz = el.querySelector('.tz');
      if (pipBeside(el, g, home, next, next) < 0 && tz) tz.classList.add('l');
      pip.style.left = (23 + pipAt.x - 19).toFixed(1) + 'px'; pip.style.top = (23 + pipAt.y - 19).toFixed(1) + 'px';
    }
    // a first win is waiting to be shown: paint its "before" now, ahead of the finished coast
    var won = d.pendingScene;
    if (!back && d.pendingScene) { delete d.pendingScene; LCS.save(); }
    if (!back && won >= 1 && won <= LAST && UI.mapScene && Camp.won(won) && (won === LAST || next === won + 1)) {
      var WC = COASTS[coastOf(won)], WF = frameOf(WC, g), pipFor = function (ci, k) { // where Pip stands beside night k
        var keep = pipAt; pipBeside(el, g, ci, k, next); var at = pipAt; pipAt = keep; return at;
      };
      scene = UI.mapScene.prepare({ go: go, el: el, g: g, night: won, next: next, last: LAST, from: coastOf(won), to: home, homeBoats: homeBoats, won: st.won, built: st.built, paint: paint, q: sceneQueue(won, next, g),
        pipFrom: pipFor(coastOf(won), won), pipTo: pip ? { x: pipAt.x, y: pipAt.y } : null });
    }
    show(start);
    if (scene) scene.start();
    if (go) { if (!scene) go(); return; } // nothing to press, and nothing to paint ahead for
    // while nothing is happening: first the board behind Play, then the other coasts, so both open at once
    ahead([function () { if (!back) root.LCR.draw(App.G, App.ui, root.LCHold.now() / 1000); }].concat([0, 1, 2].filter(function (ci) { return ci !== start; }).sort(function (a, b) { return Math.abs(a - start) - Math.abs(b - start); }).map(function (ci) { return function () { paint(ci); }; })), function () { return el.isConnected; });
    var swiped = false, from = null;
    el.addEventListener('pointerdown', function (ev) { from = { x: ev.clientX, y: ev.clientY }; swiped = false; });
    el.addEventListener('pointerup', function (ev) {
      if (!from) return;
      var dx = ev.clientX - from.x, dy = ev.clientY - from.y; from = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) { swiped = true; setTimeout(function () { swiped = false; }, 0); show(cur + (dx < 0 ? 1 : -1)); }
    });
    Array.prototype.forEach.call(el.querySelectorAll('.nc'), function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (swiped) return; // the end of a swipe is not a tap
        var k = +b.getAttribute('data-n'); LCA.unlock(); LCA.play('tap');
        var again = k === sel; // only a lantern that was selected before this tap starts
        show(coastOf(k));
        if (again && Camp.unlocked(k)) play(b, k, ev);
        else { hush(); select(k); }
      });
    });
    UI.on('.ns-arrow.prev', function () { show(cur - 1); });
    UI.on('.ns-arrow.nxt', function () { show(cur + 1); });
    function mode(sel, open, args, locked) { UI.on(sel, function (ev) { if (open) leave(el.querySelector(sel), function () { UI.startRun.apply(UI, args); }, ev); else { disarm(); msg(locked); } }); }
    // the first look at the map after Night 4: one short highlight and line, never a card in the way of Night 5
    var unc = $('m-uncharted');
    if (unc && Camp.won(4) >= 1 && !d.seen.uncharted) {
      unc.classList.add('hl');
      if (!d.seen.unchartedLine && !go) {
        setTimeout(function tell() {
          if (!el.isConnected || d.seen.unchartedLine) return;
          if ($('sheet') || UI.mapScene && UI.mapScene.active) { setTimeout(tell, 300); return; }
          d.seen.unchartedLine = true; LCS.save(); msg('New: Uncharted Coast, a different coast every time you sail.'); clearTimeout(msgT); msgT = setTimeout(hush, 4800, true);
        }, 700);
      }
    }
    UI.on('#m-uncharted', function (ev) { d.seen.uncharted = true; LCS.save(); if (Camp.won(4) >= 1) UI.go(ev, function () { UI.showUncharted(); }); else msg('Win Night 4 to sail to uncharted coasts.'); });
    var free = !!(root.LCE && LCE.demo && !LCE.owned());
    mode('#m-storm', Camp.storm(), ['storm', 12], free ? 'Storm Tide is part of the full game.' : 'Win Night 12 to unlock Storm Tide.');
    if (waitingEndless) UI.on('#m-endless', function (ev) { disarm(); UI.go(ev, resume); }); // back into it; the pause menu's Restart starts over
    else mode('#m-endless', Camp.won(8) >= 1, ['endless'], free ? 'Endless is part of the full game.' : 'Win Night 8 to unlock Endless.');
    UI.on('#ns-vil', function () { UI.showVillage(function () { UI.showNights(back); }); });
    UI.on('#ns-log', function () { UI.showLog(function () { UI.showNights(back); }); });
    UI.on('#ns-back', function () { if (back) back(); });
    UI.on('#ns-set', function () { UI.mapSettings(); });
    UI.on('#ns-fs', function () { LCFS.toggle(); });
  };

  // The free edition: the Night 4 reward is the Storm Bell, which no free story night has (the rule the Village's notes
  // go by). Uncharted Coast does ring it, and is free, so say both.
  function bellNote(rw) {
    if (rw.kind !== 'lens' || !root.LCE || !LCE.demo || LCE.owned() || LC.perkHelps('k_bell', LCE.freeNights)) return '';
    return LCE.unchartedFree() ? 'Ring it on Uncharted Coast now. The story has it from Night 5, in the full game.' : 'It rings from Night 5 on, in the full game.';
  }
  // ---------- unlock reveal ----------
  UI.showReveal = function (G, r) {
    var n = G.night, N = LC.NIGHTS[n], rw = N.reward, info = rewardInfo(rw), d = LCS.data;
    var spark = '', vg = Story.VILLAGERS[n];
    if (G.gaveBack) info.line = 'You\'d already bought this one, so your ' + G.gaveBack + ' pearls are back. It\'s still yours for good.';
    for (var i = 0; i < 10; i++) spark += '<i style="--a:' + (i * 36) + 'deg;--d:' + (0.35 + (i % 4) * 0.12).toFixed(2) + 's;--r:' + (84 + (i % 3) * 14) + 'px"></i>';
    var quote = vg ? '<div class="rv-quote">' + (vg.art ? ic(vg.art, 'face') : '') + '<div><p>\u201C' + vg.quote + '\u201D</p><b>' + vg.name + '</b></div></div>' : '';
    var html = '<div class="reveal"><div class="rv-head"><div class="rv-won"><span>Night ' + n + ' cleared</span><div class="stars sm">' + UI.starsHtml(r.stars) + '</div></div>' +
      '<small>' + N.name + ' \u00B7 +' + r.pearls + ' pearls' + (G.bonusPearls ? ' and a ' + G.bonusPearls + ' pearl gift' : '') + ' \u00B7 ' + r.lives + (r.lives === 1 ? ' life' : ' lives') + ' left</small></div>' +
      '<div class="rv-body"><div class="rv-art"><div class="rays"></div><div class="halo"></div><div class="sparks">' + spark + '</div>' + artHtml(info, 'art') + '</div>' +
      '<div class="rv-text"><div class="rv-tag">' + info.tag + '</div><h2>' + info.name + '</h2><p class="what">' + info.line + '</p>' + quote +
      (bellNote(rw) ? '<div class="rv-coast">' + ic('ui-compass') + '<span>' + bellNote(rw) + '</span></div>' :
        n === 4 && G.firstWin && !G.storm ? '<div class="rv-coast">' + ic('ui-compass') + '<span>Uncharted Coast is open on the map now.</span></div>' : '') + '</div></div>';
    // the gold button goes on to the map, which shows the win and has the next night ready to play
    var more = n < Camp.last(), nextUp = Camp.next(), primary = more ? (Camp.won(nextUp) ? 'All nights' : root.LCE && LCE.gated(nextUp) ? 'Back to the map' : 'On to Night ' + nextUp) : 'All nights', second = '';
    var act = function () { UI.showNights(); };
    var goNext = more && !Camp.won(nextUp) && !G.storm && !G.endless && nextUp === n + 1 && [12, 20, 28].indexOf(n) < 0 && !(root.LCE && LCE.gated(nextUp)); // boss nights go to the map, where the fog clears
    if (goNext) { primary = 'Play Night ' + nextUp; act = function () { UI.sailTo(nextUp); }; }
    if (rw.kind === 'village') second = '<button class="btn alt" id="rv-village">Visit the Village</button>';
    else if (rw.kind === 'storm') { if (more) second = '<button class="btn alt" id="rv-storm">Try Storm Tide</button>'; else { primary = 'Try Storm Tide'; act = function () { UI.startRun('storm', 12); }; } }
    html += UI.homeTipHtml() + '<div class="rv-foot">' + (primary === 'Try Storm Tide' ? '<button class="btn alt" id="rv-nights">All nights</button>' : '') + (goNext ? '<button class="btn alt" id="rv-nights">All nights</button>' : '') + '<button class="btn alt" id="rv-share">Share</button>' + second + '<button class="btn glow" id="rv-go">' + primary + '</button></div></div>';
    UI.overlay(html, 'reveal-bg');
    UI.warmScene();
    UI.track('unlock_seen', { night: n, kind: rw.kind, id: rw.id || rw.type || '', stars: r.stars });
    LCA.play('reveal');
    UI.on('#rv-go', act);
    if (second) { UI.on('#rv-village', function (ev) { UI.go(ev, function () { UI.showVillage(function () { UI.showNights(); }); }); }); UI.on('#rv-storm', function () { UI.startRun('storm', 12); }); }
    if ($('rv-nights')) UI.on('#rv-nights', function () { UI.showNights(); });
    UI.on('#rv-share', function () { UI.share(G, r, $('rv-share')); });
  };

  // ---------- save code (export / import) ----------
  UI.showSaveCode = function (back) {
    var html = '<div class="modal sc"><div class="pf-top"><button class="pf-back" id="sc-back" aria-label="Back"><i>\u2039</i></button><h2>Back up your progress</h2></div><p class="sub">This code holds all your progress. Keep a copy as a backup, or paste it on another phone or browser to pick up where you left off.</p>' +
      '<div class="sccols"><div class="scc"><p class="sub">Your code</p><textarea class="share" id="sc-out" readonly rows="3"></textarea><button class="btn alt" id="sc-copy">Copy my code</button></div>' +
      '<div class="scc"><p class="sub">Restore from a code</p><textarea class="share" id="sc-in" rows="3" placeholder="Paste a code that starts with LC1."></textarea>' +
      '<button class="btn alt" id="sc-go">Restore</button></div></div><div class="scmsg" id="sc-msg"></div></div>';
    UI.card(html);
    var out = $('sc-out'), msg = $('sc-msg');
    out.value = LCS.exportCode();
    function say(t, bad) { msg.textContent = t; msg.className = 'scmsg' + (bad ? ' bad' : ''); }
    UI.on('#sc-copy', function () {
      out.focus(); out.select(); try { out.setSelectionRange(0, 99999); } catch (e) { /* ignore */ }
      var ok = false;
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(out.value).then(function () { say('Copied.'); }, function () { say('Select the text above and copy it.'); }); ok = true; } } catch (e) { ok = false; }
      if (!ok) say('Select the text above and copy it.');
    });
    UI.on('#sc-go', function () {
      var v = $('sc-in').value, b = $('sc-go');
      if (!v.trim()) { UI.calm(b); say('Paste a save code first.', true); return; }
      if (!UI.confirmTap(b, 'Tap again to replace this save', function () { say(''); })) { say('This will replace your progress on this device.'); return; }
      var res = LCS.importCode(v);
      if (!res.ok) { say(res.error, true); return; }
      say('Got it. Loading your save...');
      if (!res.saved) { setTimeout(openRestored, 500); return; } // a reload would lose what was just restored
      setTimeout(function () { try { root.location.reload(); } catch (e) { UI.boot(); } }, 500);
    });
    UI.on('#sc-back', function () { if (back) back(); else UI.closeOverlay(); });
  };

  function openRestored() {
    var n = Camp.next();
    if (root.LCE && LCE.gated(n)) n = LCE.freeNights;
    LCA.setMuted(!!LCS.data.muted); LCA.setMusic(!LCS.data.musicOff);
    App.ui.paused = false;
    UI.startRun('night', n, { quiet: true });
    UI.showNights();
  }

  // ---------- Keeper's Log: a logbook lying open on a dark desk ----------
  var LAMP = '<svg class="lg-lamp" viewBox="0 0 48 56" aria-hidden="true"><g stroke="#0A1226" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M17 12C17 1 31 1 31 12" fill="none" stroke="#C48A32"/><path d="M13 19L17 11H31L35 19Z" fill="#C48A32"/><path d="M14 19H34L37 41H11Z" fill="#FFE9A8"/><path d="M24 24C31 31 28 36 24 36C20 36 17 31 24 24Z" fill="#FF9A3D" stroke-width="1.5"/><path d="M19 19L17 41M29 19L31 41" fill="none" stroke-width="2"/><path d="M9 41H39L36 50H12Z" fill="#C48A32"/></g></svg>';
  var PAGES_W = 940, PAGES_H = 480; // the book is designed for a phone; bigger screens get it scaled up whole
  // one listener for every time the log opens: one added each time, and left by any way out but Back, kept that whole log for good
  var logFit = null;
  root.addEventListener('resize', function () { if (logFit) logFit(); });
  UI.showLog = function (back) {
    var all = [], cur = 0, swiped = false;
    LC.TOWER_ORDER.forEach(function (t) {
      var def = LC.TOWER_DEFS[t], ok = Camp.tower(t), un = Camp.unlockNight(t);
      all.push({ kind: 'tower', id: t, art: 'tower-' + t, ok: ok, name: def.name, desc: def.blurb + '.', tip: def.tip, hint: !un ? '' : root.LCE && LCE.gated(un) ? 'It comes with Night ' + un + ', which is part of the full game.' : 'Win Night ' + un + ' to unlock it.' });
    });
    Camp.logFog().forEach(function (t) {
      var def = LC.ENEMY_DEFS[t], ok = Camp.enemy(t);
      all.push({ kind: 'enemy', id: t, art: 'enemy-' + t, ok: ok, name: def.name, desc: def.desc, tip: def.tip, note: Story.NOTES[t], hint: t === 'oldfog' && root.LCE && LCE.gated(12) ? 'You\'ll meet it up close on Night 12, which is part of the full game.' : t === 'oldfog' ? (LCS.data.seen.oldfogPass ? 'You\'ve seen it far out at sea. You\'ll meet it on Night 12.' : 'You\'ll meet it on Night 12.') : 'You haven\'t met this one yet.'  });
    });
    function sketch(e) { return ic(e.art, e.ok ? '' : 'sil') + (e.ok ? '' : '<b>?</b>'); }
    function pinned(cls, html) { return '<div class="' + cls + '"><i class="pin"></i>' + html + '</div>'; }
    function page(e) {
      if (!e.ok) return '<div class="ld-mystery ' + e.kind + '"><div class="ld-art unk">' + sketch(e) + '</div><div class="tn">Undiscovered</div>' + (e.hint ? pinned('tip hint', e.hint) : '') + '</div>';
      return '<div class="ld-head ' + e.kind + '"><div class="ld-art">' + ic(e.art) + '</div><div class="ld-tx"><div class="tn' + (e.name.length > 9 ? ' long' : '') + '">' + e.name + '</div><div class="td">' + e.desc + '</div></div></div>' +
        (e.note ? '<div class="nan">' + ic('who-nan', 'face') + '<div><b>Nan\'s note</b><p>' + e.note + '</p></div></div>' : '') + pinned('tip', '<b>Tip</b> ' + e.tip);
    }
    for (var i = all.length - 1; i >= 0; i--) if (all[i].ok) { cur = i; break; }
    var lg = Camp.logCount(), h = '<div class="log"><div class="log-top"><button class="bk-btn" id="lg-back" aria-label="Back">&lsaquo;</button><div class="tt"><h1>Keeper\'s Log</h1><small>' + lg.have + ' of ' + lg.all + ' pages filled in</small></div>' + (Camp.won(4) >= 1 ? '<button class="lg-finds" id="lg-finds">' + ic('ui-compass') + 'Finds</button>' : '') + LAMP + '</div>' +
      '<div class="log-book"><div class="log-page left">';
    ['tower', 'enemy'].forEach(function (k) {
      h += '<div><h3>' + (k === 'tower' ? 'Defenders' : 'Fog') + '</h3><div class="lg-grid">';
      all.forEach(function (e, n) {
        if (e.kind !== k) return;
        h += '<button class="lc' + (e.ok ? '' : ' unk') + (n === cur ? ' on' : '') + '" data-k="' + e.kind + '" data-i="' + e.id + '" aria-label="' + (e.ok ? e.name : 'Undiscovered') + '"><span class="la">' + sketch(e) + '</span><span class="ln">' + (e.ok ? e.name : '') + '</span></button>';
      });
      h += '</div></div>';
    });
    h += '</div><div class="log-page right"><div class="lg-stack"><div class="lg-sheet log-detail">' + page(all[cur]) + '</div></div>' +
      '<div class="lg-foot"><button class="lg-turn prev" aria-label="Previous page">&lsaquo;</button><span class="lg-num"></span><button class="lg-turn next" aria-label="Next page">&rsaquo;</button></div></div>' +
      '<i class="lg-ribbon"></i><i class="lg-corner tl"></i><i class="lg-corner tr"></i><i class="lg-corner bl"></i><i class="lg-corner br"></i></div></div>';
    UI.overlay(h, 'full desk');
    if ($('lg-finds')) UI.on('#lg-finds', function (ev) { UI.go(ev, function () { UI.showFindsLog(function () { UI.showLog(back); }); }); });
    var root_ = document.querySelector('#overlay .log'), book = root_.querySelector('.log-book'), sheet = root_.querySelector('.log-detail'), stack = sheet.parentNode;
    var lcs = root_.querySelectorAll('.lc'), prev = root_.querySelector('.lg-turn.prev'), next = root_.querySelector('.lg-turn.next');
    function fit() {
      if (!root_.isConnected) { logFit = null; return; }
      var z = Math.max(1, Math.min(2, root.innerWidth / PAGES_W, root.innerHeight / PAGES_H));
      root_.style.width = root_.style.height = (100 / z) + '%'; root_.style.transform = z > 1 ? 'scale(' + z + ')' : '';
    }
    fit(); logFit = fit;
    var numT = 0;
    function number() { root_.querySelector('.lg-num').textContent = 'Page ' + (cur + 1) + ' of ' + all.length; }
    function mark(turning) { // the page number changes as the new page comes into view, not before
      prev.disabled = cur === 0; next.disabled = cur === all.length - 1;
      clearTimeout(numT); if (turning) numT = setTimeout(number, 90, true); else number();
      Array.prototype.forEach.call(lcs, function (b, n) { b.classList.toggle('on', n === cur); });
    }
    function clearLeaf() {
      var old = stack.querySelector('.log-leaf'); if (old) stack.removeChild(old);
      sheet.classList.remove('turn-in');
    }
    // a short page turn: going on, the old leaf lifts away; going back, the earlier page is laid back down over it
    function go(n) {
      if (n === cur || n < 0 || n >= all.length) return;
      var fwd = n > cur, still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      clearLeaf(); LCA.play('tap');
      var leaf = null;
      if (!still) { leaf = document.createElement('div'); leaf.className = 'lg-sheet log-leaf ' + (fwd ? 'turn-out' : 'under'); leaf.setAttribute('aria-hidden', 'true'); leaf.innerHTML = sheet.innerHTML; }
      cur = n; sheet.innerHTML = page(all[cur]); mark(!!leaf);
      if (!leaf) return;
      stack.appendChild(leaf); void leaf.offsetWidth;
      if (!fwd) sheet.classList.add('turn-in');
      setTimeout(function () { if (leaf.parentNode) { stack.removeChild(leaf); sheet.classList.remove('turn-in'); } }, 320);
    }
    mark();
    Array.prototype.forEach.call(lcs, function (b, n) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); if (!swiped) go(n); });
    });
    prev.addEventListener('click', function (ev) { ev.stopPropagation(); if (!swiped) go(cur - 1); });
    next.addEventListener('click', function (ev) { ev.stopPropagation(); if (!swiped) go(cur + 1); });
    var from = null;
    book.addEventListener('pointerdown', function (ev) { from = { x: ev.clientX, y: ev.clientY }; swiped = false; });
    book.addEventListener('pointerup', function (ev) {
      if (!from) return;
      var dx = ev.clientX - from.x, dy = ev.clientY - from.y; from = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) { go(cur + (dx < 0 ? 1 : -1)); swiped = true; setTimeout(function () { swiped = false; }, 60); }
    });
    book.addEventListener('pointercancel', function () { from = null; });
    UI.on('#lg-back', function () { logFit = null; if (back) back(); else UI.closeOverlay(); });
  };

})(window);
