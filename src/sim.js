/* Lantern Coast - pure game logic (no DOM). Runs in browser and Node. */
(function (root) {
  'use strict';

  var COLS = 16, ROWS = 8, TOTAL_WAVES = 15, COUNTDOWN = 8;
  // ---- maps ----
  // Every map is 16x8 (landscape). Letters: D deep water, W shallow water, S sand (floods at high tide), I ice (plays like sand, thaws at high tide),
  // R rock, K dock, G grass, H house, L lighthouse base. Houses and the lighthouse are stamped onto the grid by useMap.
  // `lamps` are decor lamp posts, `lamp` is where the beam starts, `routes.low` and `routes.high` are the fog's waypoints [col,row].
  // Routes enter from the top or the right edge and leave through the left, right or bottom edge. The two tide routes share an entry trunk (the first waypoints) and then split, so a tile can belong to both. The active map is switched in place by useMap(), so MAP, HOUSES, LAMPS, LAMP_POS,
  // ROUTES and ROUTE keep their identity for the renderer and the tools.
  var MAPS = {
    harbor: {
      id: 'harbor', name: 'Harbor Village',
      rows: ['DDDDDDDDDDDDDDDD',
        'WWWWWWWWWWWWWWWW',
        'SSSSSSSKWWWRWWWW',
        'SSRSSSSWKWWWWKGG',
        'SSSSSSSGGGGGGGGG',
        'SSSSRSGGGGGGGGGG',
        'GSSSSSGGGGGGGGGG',
        'GGSSSGGGGGGGGGGG'],
      houses: [[14, 3], [8, 7], [6, 7], [12, 6]],
      lamps: [[11, 4], [15, 4]],
      lamp: { x: 15.0, y: 6.4 }, lighthouse: [14, 6],
      routes: { low: [[1, -1], [1, 6], [3, 6], [3, 2], [5, 2], [5, 6], [7, 6], [7, 4], [9, 4], [9, 7], [13, 7], [13, 5], [16, 5]],
        high: [[1, -1], [1, 6], [3, 6], [3, 2], [5, 2], [6, 2], [6, 1], [10, 1], [10, 3], [12, 3], [12, 1], [15, 1], [15, 2], [16, 2]] }
    },
    // Kelp Cove: the lighthouse sits on the west bluff and the shallows are wide. Fog enters from the north and the east shore.
    kelp: {
      id: 'kelp', name: 'Kelp Cove',
      rows: ['DDDDDDDDDDDDDDDD',
        'WWWWWWWWWWWWWWDD',
        'GGGKWWKWKWWWWWWD',
        'GGGGWWWKWWWWWKWD',
        'GGSSSSSSSWWSSRWW',
        'GGSSRSSSSSSSSKWW',
        'GGGSSSSGSSSSGGGW',
        'GGGGGGGGGGGGGGGG'],
      houses: [[0, 3], [1, 4], [4, 6], [9, 7], [14, 7]],
      lamps: [[1, 3], [11, 5]],
      lamp: { x: 1.0, y: 6.4 }, lighthouse: [0, 6],
      routes: { low: [[16, 4], [14, 4], [14, 6], [12, 6], [12, 2], [10, 2], [10, 6], [8, 6], [8, 4], [6, 4], [6, 7], [2, 7], [2, 5], [-1, 5]],
        high: [[16, 4], [14, 4], [14, 6], [12, 6], [12, 2], [10, 2], [9, 2], [9, 1], [5, 1], [5, 3], [3, 3], [3, 1], [0, 1], [0, 2], [-1, 2]] }
    },
    // Ice Pier: a frozen pier that builds like sand and thaws at high tide.
    ice: {
      id: 'ice', name: 'Ice Pier',
      rows: ['DDDDDDDDDDDDDDDD',
        'WWWWWWWWWWWWWWWW',
        'IIIIIIGKWWWWKWWW',
        'IIRIIIGKWWWKWRWK',
        'IIIIIIGGGWWWKWWW',
        'IIIIIIGGGGIIGGIK',
        'IIIIIGGGGGGIIIIG',
        'GGGGGGGGGGGGGGGG'],
      houses: [[3, 2], [4, 7], [10, 7], [13, 5], [0, 5]],
      lamps: [[6, 5], [10, 5]],
      lamp: { x: 8.0, y: 6.4 }, lighthouse: [7, 6],
      routes: { low: [[8, -1], [8, 4], [5, 4], [5, 1], [2, 1], [2, 6], [5, 6], [5, 8]],
        high: [[8, -1], [8, 4], [11, 4], [11, 1], [14, 1], [14, 6], [11, 6], [11, 8]] }
    }
  };
  var HOUSE_BUILDINGS = ['chapel', 'netloft', 'lamp', 'seawall', 'shipwright'];
  var MAP = [], HOUSES = [], LAMPS = [], LAMP_POS = { x: 0, y: 0 }, ROUTES = { low: [], high: [] }, ROUTE = { low: null, high: null };
  var CUR_MAP = null;
  function useMap(id) {
    var m = MAPS[id] || MAPS.harbor;
    if (CUR_MAP === m.id) return m;
    CUR_MAP = m.id;
    var rows = m.rows.map(function (r) { return r.split(''); });
    m.houses.forEach(function (h) { rows[h[1]][h[0]] = 'H'; });
    for (var a = 0; a < 2; a++) for (var b = 0; b < 2; b++) rows[m.lighthouse[1] + a][m.lighthouse[0] + b] = 'L';
    MAP.length = 0; rows.forEach(function (r) { MAP.push(r.join('')); });
    HOUSES.length = 0; m.houses.forEach(function (h) { HOUSES.push(h); });
    LAMPS.length = 0; m.lamps.forEach(function (l) { LAMPS.push(l); });
    LAMP_POS.x = m.lamp.x; LAMP_POS.y = m.lamp.y;
    ROUTES.low = m.routes.low; ROUTES.high = m.routes.high;
    ROUTE.low = buildRoute(m.routes.low); ROUTE.high = buildRoute(m.routes.high);
    return m;
  }

  // ---- RNG ----
  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // ---- routes ----
  function buildRoute(wps) {
    var pts = wps.map(function (w) { return { x: w[0] + 0.5, y: w[1] + 0.5 }; });
    var cum = [0];
    for (var i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y));
    }
    var cells = {};
    for (i = 1; i < wps.length; i++) {
      var a = wps[i - 1], b = wps[i];
      var dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]);
      var x = a[0], y = a[1];
      for (;;) {
        if (y >= 0 && y < ROWS && x >= 0 && x < COLS) cells[y * COLS + x] = true;
        if (x === b[0] && y === b[1]) break;
        x += dx; y += dy;
      }
    }
    function dir(a, b) { var dx = b.x - a.x, dy = b.y - a.y, d = Math.abs(dx) + Math.abs(dy) || 1; return { dx: dx / d, dy: dy / d }; }
    var n = pts.length; // heading of the first and last leg (fog may enter from the top or the right, and leave left, right or down)
    return { pts: pts, cum: cum, len: cum[cum.length - 1], cells: cells, d0: dir(pts[0], pts[1]), d1: dir(pts[n - 2], pts[n - 1]) };
  }
  useMap('harbor');

  function pointAt(route, s, out) {
    out = out || {};
    var p = route.pts, c = route.cum;
    if (s <= 0) { out.x = p[0].x; out.y = p[0].y; out.dx = route.d0.dx; out.dy = route.d0.dy; return out; }
    if (s >= route.len) { var l = p[p.length - 1]; out.x = l.x; out.y = l.y; out.dx = route.d1.dx; out.dy = route.d1.dy; return out; }
    var i = 1;
    while (i < c.length - 1 && c[i] < s) i++;
    var t = (s - c[i - 1]) / (c[i] - c[i - 1]);
    out.x = p[i - 1].x + (p[i].x - p[i - 1].x) * t;
    out.y = p[i - 1].y + (p[i].y - p[i - 1].y) * t;
    var dx = p[i].x - p[i - 1].x, dy = p[i].y - p[i - 1].y, d = Math.abs(dx) + Math.abs(dy) || 1;
    out.dx = dx / d; out.dy = dy / d;
    return out;
  }

  // ---- the tide turning in the middle of a wave (prototype, newGame option midTide, off unless asked for) ----
  // how far two routes run together from where they come in: the shared trunk, worked out from the waypoints
  function sharedLen(a, b) {
    var i = 1, j = 1, s = 0, x = a.pts[0].x, y = a.pts[0].y;
    if (x !== b.pts[0].x || y !== b.pts[0].y) return 0;
    while (i < a.pts.length && j < b.pts.length) {
      var p = a.pts[i], q = b.pts[j];
      if (Math.sign(p.x - x) !== Math.sign(q.x - x) || Math.sign(p.y - y) !== Math.sign(q.y - y)) break;
      var da = a.cum[i] - s, db = b.cum[j] - s, d = Math.min(da, db);
      s += d; x = da <= db ? p.x : q.x; y = da <= db ? p.y : q.y;
      if (da <= d) i++;
      if (db <= d) j++;
    }
    return s;
  }
  // The way of a fog at distance s that is past the fork: the old road as far as it got (so a push still shoves it back the way
  // it came), back to the fork, then the new road. s means the same spot before and after, so nothing jumps.
  function detourRoute(from, to, s, fork) {
    var pts = [], at = pointAt(from, s), f = pointAt(from, fork), i;
    function add(p) { var q = pts[pts.length - 1]; if (!q || Math.abs(p.x - q.x) + Math.abs(p.y - q.y) > 1e-9) pts.push({ x: p.x, y: p.y }); }
    for (i = 0; i < from.pts.length && from.cum[i] < s; i++) add(from.pts[i]);
    add(at);
    for (i = from.pts.length - 1; i >= 0; i--) if (from.cum[i] < s && from.cum[i] > fork) add(from.pts[i]);
    add(f);
    for (i = 0; i < to.pts.length; i++) if (to.cum[i] > fork) add(to.pts[i]);
    var cum = [0], cells = {}, k;
    for (i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y));
    for (k in from.cells) cells[k] = true;
    for (k in to.cells) cells[k] = true;
    return { pts: pts, cum: cum, len: cum[cum.length - 1], cells: cells, d0: from.d0, d1: to.d1, back: true }; // back: this fog turned round
  }
  // 'trunk': fog still on the shared trunk takes the new road; 'all': fog past the fork also walks back and takes it
  function reroute(G, oldTide, newTide) {
    var from = ROUTE[oldTide], to = ROUTE[newTide], fork = sharedLen(from, to);
    G.enemies.forEach(function (e) {
      if (e.dead || e.R !== from) return;
      if (e.s <= fork) e.R = to;
      else if (G.midTide === 'all') e.R = detourRoute(from, to, e.s, fork);
      else return;
      e.route = newTide; pointAt(e.R, e.s, e);
    });
  }
  function midTurnNow(G) {
    var was = G.tide, now = was === 'high' ? 'low' : 'high';
    delete G.midTurn; G.tide = now;
    reroute(G, was, now);
    ev(G, { k: 'tide', tide: now, mid: true });
  }

  function isRouteCell(c, r) {
    var k = r * COLS + c;
    return !!(ROUTE.low.cells[k] || ROUTE.high.cells[k]);
  }
  // game logic sees ice as sand (it thaws at high tide); only the renderer tells them apart
  function terrain(c, r) { var ch = MAP[r].charAt(c); return ch === 'I' ? 'S' : ch; }
  function isLampCell(c, r) {
    for (var i = 0; i < LAMPS.length; i++) if (LAMPS[i][0] === c && LAMPS[i][1] === r) return true;
    return false;
  }

  // ---- data ----
  var TOWER_DEFS = {
    harpoon: {
      name: 'Harpoon', cost: 50, water: false,
      desc: 'Fires quickly at one target at a time.',
      blurb: 'It fires quick, accurate shots at whatever is in front',
      tip: 'It\'s a good all-rounder. Puffs shrug off some of the damage, but the level 3 Lance goes straight through armor.',
      levels: [
        { dmg: 14, rate: 1.4, range: 2.6 },
        { dmg: 24, rate: 1.6, range: 2.6, cost: 60 },
        { dmg: 40, rate: 1.8, range: 3.0, cost: 110, pierce: true, name: 'Lance', bd: 'Heavy bolts that pierce armor' }
      ],
      alt: { dmg: 26, rate: 2.6, range: 3.0, cost: 110, name: 'Rapid Reel', bd: 'Fires faster, but can\'t pierce armor' }
    },
    net: {
      name: 'Net', cost: 60, water: false,
      desc: 'Slows down a whole group at once.',
      blurb: 'It slows a whole group, so your other towers get more time to hit them',
      tip: 'It\'s great against bunched-up fog. A netted Puff can\'t puff up, so Harpoons hit it for full damage.',
      levels: [
        { dmg: 4, rate: 0.8, range: 2.2, splash: 0.8, slow: 0.45, slowT: 1.6 },
        { dmg: 4, rate: 0.8, range: 2.2, splash: 1.0, slow: 0.55, slowT: 2.0, cost: 60 },
        { dmg: 10, rate: 0.8, range: 2.6, splash: 1.0, slow: 0.70, slowT: 2.0, cost: 100, name: 'Weighted Net', bd: 'A heavy net that drags fog almost to a stop' }
      ],
      alt: { dmg: 22, rate: 0.8, range: 2.6, splash: 1.0, slow: 0.45, slowT: 2.0, cost: 100, name: 'Barbed Net', bd: 'It hurts much more, but slows less than your net does now' }
    },
    mortar: {
      name: 'Mortar', cost: 100, water: false,
      desc: 'It\'s slow to fire, but the blast is big.',
      blurb: 'Its big blasts hit everything nearby and crack open armor and shells',
      tip: 'It\'s best against crowds, and its blasts split Crawler armor for good. Wisps are too quick for it and take only half damage.',
      levels: [
        { dmg: 35, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.1 },
        { dmg: 60, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.1, cost: 90 },
        { dmg: 95, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.8, cost: 150, name: 'Big Shell', bd: 'A much wider blast' }
      ],
      alt: { dmg: 40, rate: 1.3, range: 3.6, minRange: 1.0, splash: 1.1, cost: 150, name: 'Cluster Shells', bd: 'It fires smaller shells much more often' }
    },
    bell: {
      name: 'Bell Buoy', cost: 85, water: true,
      desc: 'Hits all the fog nearby and finds Snuffers.',
      blurb: 'It floats on the water, hits all the fog around it and reveals hidden Snuffers',
      tip: 'Put it by the sea lane. Passing Snuffers can put it out, so a Lamp Post helps.',
      levels: [
        { dmg: 30, pulse: 1.1, range: 1.8 },
        { dmg: 46, pulse: 1.1, range: 2.0, cost: 80 },
        { dmg: 68, pulse: 1.1, range: 2.0, cost: 130, stun: 0.6, name: 'Thunder Bell', bd: 'It rings hard enough to stun fog for a moment' }
      ],
      alt: { dmg: 38, pulse: 0.7, range: 2.2, cost: 130, name: 'Tolling Bell', bd: 'It rings more often and reaches farther' }
    },
    lamppost: {
      name: 'Lamp Post', cost: 70, place: 'land', support: true,
      desc: 'Helps nearby towers fire faster and spot fog.',
      blurb: 'Towers near it fire 20% faster and can\'t be put out. It shows Snuffers close by. It doesn\'t attack',
      tip: 'Build your best towers around it. Each upgrade makes them fire even faster.',
      levels: [
        { range: 1.5, buff: 0.20 },
        { range: 1.5, buff: 0.28, cost: 60 },
        { range: 1.5, buff: 0.46, cost: 100, name: 'Beacon', bd: 'Nearby towers fire faster still' }
      ],
      alt: { range: 1.5, buff: 0.30, lit: 0.2, cost: 100, name: 'Searchlight', bd: 'Your towers hit fog in its light 20% harder' }
    },
    foghorn: {
      name: 'Foghorn', cost: 120, place: 'land',
      desc: 'Pushes fog back the way it came.',
      blurb: 'It pushes nearby fog back the way it came, so your other towers get more time',
      tip: 'Place it near your strongest towers. It can push the same enemy up to 3 times. Giants only slow down.',
      levels: [
        { dmg: 12, period: 3, range: 2.4, push: 2.6, bossSlow: 0.35 },
        { dmg: 20, period: 2.6, range: 2.6, push: 2.8, bossSlow: 0.4, cost: 90 },
        { dmg: 32, period: 2.2, range: 3.0, push: 3.6, bossSlow: 0.45, cost: 140, name: 'Gale Horn', bd: 'Pushes fog back even farther' }
      ],
      alt: { dmg: 20, period: 2.2, range: 3.0, push: 0, slow: 0.5, bossSlow: 0.5, cost: 140, name: 'Siren', bd: 'Slows fog by 50% instead of pushing it, even giants' }
    },
    tidemill: {
      name: 'Tide Mill', cost: 60, place: 'sand', econ: true, maxPer: 2,
      desc: 'Earns you shells after every wave.',
      blurb: 'It earns you shells after every wave, but less while it\'s flooded at high tide',
      tip: 'Build it early, on sand away from the fog\'s path. You can have two a night.',
      levels: [
        { range: 0, income: 30 },
        { range: 0, income: 45, cost: 55 },
        { range: 0, income: 75, cost: 85, name: 'Grand Mill', bd: 'It earns you the most shells' }
      ],
      alt: { range: 2.0, income: 40, sluice: 0.3, cost: 85, name: 'Sluice', bd: 'It earns less, but it helps you fight at high tide' }
    },
    kelp: {
      name: 'Kelp Snare', cost: 40, place: 'path',
      desc: 'Sits on the path and holds fog still.',
      blurb: 'It goes right on the fog\'s path. When something steps in, it grabs the whole bunch and holds them still',
      tip: 'Put it where lots of your towers can reach. They hit snared fog 25% harder. Giants only slow down.',
      levels: [
        { range: 0.5, snare: 3.5, recharge: 2.5, area: 1.3 },
        { range: 0.5, snare: 4.0, recharge: 2.5, area: 1.3, cost: 45 },
        { range: 0.5, snare: 5.5, recharge: 2.2, area: 1.3, cost: 70, name: 'Deep Kelp', bd: 'It holds on to fog for longer' }
      ],
      alt: { range: 0.5, snare: 4.0, recharge: 2.2, area: 1.3, sting: 30, cost: 70, name: 'Stinging Kelp', bd: 'It hurts whatever it\'s holding' }
    },
    crabpot: {
      name: 'Crab Pot', cost: 90, place: 'water', water: true,
      desc: 'Grabs fog from the sea lane and crushes it.',
      blurb: 'It grabs fog wading in the water, one at a time, and crushes it. It\'s busiest at high tide',
      tip: 'Build it beside the sea lane before the tide comes in. It does double damage to Shellback shells.',
      levels: [
        { dmg: 180, period: 1.9, range: 1.6 },
        { dmg: 290, period: 1.6, range: 1.6, cost: 80 },
        { dmg: 430, period: 1.3, range: 1.7, cost: 120, name: 'King Crab', bd: 'One huge crab with one huge crush' }
      ],
      alt: { dmg: 220, period: 0.65, range: 1.7, cost: 120, name: 'Twin Pots', bd: 'It grabs twice as often with a smaller crush' }
    }
  };
  // shop and unlock order
  var TOWER_ORDER = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'];
  var CLASSIC_TOWERS = ['harpoon', 'net', 'mortar'];
  var ALL_TOWERS = TOWER_ORDER.slice();

  var ENEMY_DEFS = {
    wisp: { name: 'Wisp', hp: 30, speed: 1.6, reward: 4, lives: 1, armor: 0, r: 0.3, size: 48, nimble: true,
      desc: 'They\'re small, quick and fragile, and they come in swarms.', tip: 'Use Harpoons and Nets. Mortars are too slow to hit them well.' },
    puff: { name: 'Puff', hp: 110, speed: 0.75, reward: 9, lives: 2, armor: 0, r: 0.36, size: 48, fluffy: true,
      desc: 'It\'s slow, tough and fluffy, and it costs you 2 lives if it gets through.', tip: 'Harpoons sink into the fluff unless a Net has it. Mortars and your Burst work too.' },
    crawler: { name: 'Crawler', hp: 60, speed: 1.1, reward: 7, lives: 1, armor: 6, r: 0.32, size: 48,
      desc: 'It wears armor, so small hits barely scratch it.', tip: 'A Mortar blast splits the armor. Your Burst and the Harpoon\'s level 3 Lance get through it too.' },
    snuffer: { name: 'Snuffer', hp: 45, speed: 1.3, reward: 8, lives: 1, armor: 0, r: 0.3, size: 48, hidden: true,
      desc: 'It hides in the dark, where towers can\'t see it, and snuffs out their lamps so they stop firing.', tip: 'Light it up with a Burst, a Bell Buoy or a Lamp Post.' },
    drifter: { name: 'Drifter', hp: 80, speed: 1.0, reward: 6, lives: 1, armor: 0, r: 0.34, size: 48, splits: 2,
      desc: 'Pop one, and two Wisps come out.', tip: 'Have Nets or Bell Buoys ready to catch the Wisps.' },
    shellback: { name: 'Shellback', hp: 80, speed: 0.85, reward: 10, lives: 2, armor: 0, r: 0.36, size: 48, shell: 60,
      desc: 'Its shell soaks up damage first, and you can\'t slow it until the shell breaks.', tip: 'Mortars and Crab Pots do double damage to the shell. A Kelp Snare can still hold it.' },
    fogwhale: { name: 'Fog Whale', hp: 1500, speed: 0.45, reward: 80, lives: 10, armor: 2, r: 0.8, size: 128, boss: true,
      desc: 'It\'s a giant, and it costs you 10 lives if it reaches the village.', tip: 'Hit it with every Burst you have. Nets, Foghorns and Kelp Snares slow it down.' }
    ,
    oldfog: { name: 'The Old Fog', hp: 4100, speed: 0.4, reward: 150, lives: 20, armor: 3, r: 0.95, size: 150, boss: true,
      desc: 'The fog that started it all. It changes as it weakens, and the tide turns mid-fight.', tip: 'Burst its fog banks. Towers can\'t move by then, so build on grass as well as beach.' }
  };
  var ENEMY_ORDER = ['wisp', 'puff', 'crawler', 'snuffer', 'drifter', 'shellback', 'fogwhale'];

  // [type, count, gap seconds]
  var WAVES = [null,
    [['wisp', 7, 1.2], ['puff', 1, 2.2]],
    [['wisp', 10, 1.0], ['puff', 3, 2.2]],
    [['wisp', 14, 0.9], ['puff', 3, 2.0]],
    [['wisp', 10, 0.8], ['crawler', 6, 1.6]],
    [['crawler', 6, 1.4], ['puff', 4, 2.0]],
    [['wisp', 14, 0.6], ['snuffer', 3, 1.5], ['puff', 3, 2.0]],
    [['crawler', 10, 1.2], ['snuffer', 6, 1.2]],
    [['wisp', 20, 0.3], ['puff', 8, 1.8]],
    [['puff', 10, 1.6], ['crawler', 10, 1.1], ['snuffer', 5, 1.3]],
    [['fogwhale', 1, 1], ['wisp', 12, 0.7]],
    [['crawler', 14, 1.0], ['snuffer', 8, 1.0]],
    [['puff', 12, 1.3], ['wisp', 12, 0.6]],
    [['crawler', 18, 0.9], ['snuffer', 12, 0.9], ['wisp', 10, 0.5]],
    [['wisp', 14, 0.4], ['puff', 18, 1.1], ['snuffer', 14, 0.9]],
    [['fogwhale', 1, 1], ['puff', 8, 1.5], ['crawler', 10, 1.0], ['snuffer', 8, 1.0], ['fogwhale', 1, 1], ['wisp', 12, 0.5]]
  ];

  // ---- Night campaign ----
  // Each night: short level with a fixed tower set. Winning unlocks `reward`, usable from the next night.
  // tides: one char per wave, L low / H high (null = the classic 15-wave schedule). waves: explicit groups per wave (null = classic table).
  var NIGHTS = [null,
    { n: 1, name: 'First Light', sub: 'Wisps drift in from the sea', towers: ['harpoon'], lens: false, tides: 'LLLHH', tideGift: 60, shells: 150, hpGrow: 0.10, bonus: 1.0, cmul: 1.5,
      newTower: 'harpoon', newEnemy: 'wisp',
      reward: { kind: 'tower', id: 'net' },
      waves: [null,
        [['wisp', 3, 1.4]], // the first wave is small enough that one Harpoon on almost any pad handles it
        [['wisp', 5, 1.0], ['wisp', 3, 0.45]],
        [['wisp', 6, 0.8], ['wisp', 6, 0.35]],
        [['wisp', 12, 1.0]],
        [['wisp', 8, 0.8], ['wisp', 8, 0.35]]] },
    { n: 2, name: 'Puffs Drift In', sub: 'Puffs are slow, fluffy and hard to pop', towers: ['harpoon', 'net'], lens: false, tides: 'LLLHLL', shells: 150, hpGrow: 0.10, bonus: 1.0, cmul: 1.2,
      counter: 'Puffs shrug off part of a Harpoon hit. Net one first and your Harpoons hit it with full force.',
      newTower: 'net', newEnemy: 'puff',
      reward: { kind: 'tower', id: 'mortar' },
      waves: [null,
        // fog comes in tight bunches: that is what the new Net is for
        [['wisp', 4, 1.2], ['puff', 1, 1.0], ['wisp', 4, 1.0]],
        [['wisp', 9, 1.2], ['puff', 3, 0.8], ['wisp', 4, 0.9]],
        [['wisp', 12, 0.8], ['puff', 4, 0.7], ['wisp', 5, 0.8]],
        [['wisp', 7, 1.0], ['puff', 3, 1.0], ['wisp', 4, 0.9]], // first wave of high water: light, while the new lane is learned
        [['wisp', 12, 0.7], ['puff', 4, 0.75], ['wisp', 8, 0.7]],
        [['wisp', 12, 0.5], ['puff', 5, 0.6], ['wisp', 8, 0.45], ['puff', 7, 0.4]]] },
    { n: 3, name: 'Armored Crawlers', sub: 'Crawlers wear armor that shrugs off hits', towers: ['harpoon', 'net', 'mortar'], lens: false, tides: 'LLLHHH', shells: 205, hpGrow: 0.11, bonus: 1.0, cmul: 1.2,
      counter: 'Crawler armor shrugs off most hits. Mortar blasts crack it open.',
      newTower: 'mortar', newEnemy: 'crawler',
      reward: { kind: 'village', n: 30 },
      waves: [null,
        // Crawlers march in tight packs: that is what the new Mortar is for
        [['wisp', 6, 1.2], ['crawler', 2, 1.5]],
        [['wisp', 6, 1.1], ['crawler', 4, 0.6], ['puff', 2, 1.2], ['wisp', 3, 0.8]],
        [['wisp', 7, 0.9], ['crawler', 6, 0.45], ['puff', 3, 1.1], ['wisp', 3, 0.8]],
        [['wisp', 6, 0.8], ['crawler', 7, 0.4], ['puff', 3, 1.0], ['crawler', 4, 0.4]],
        [['wisp', 7, 0.8], ['crawler', 12, 0.35], ['puff', 4, 1.0], ['wisp', 6, 0.7]],
        [['crawler', 11, 0.35], ['puff', 4, 1.0], ['wisp', 7, 0.6], ['crawler', 7, 0.35], ['puff', 8, 0.35]]] },
    { n: 4, name: 'High Water', sub: 'Keep your towers out of the wet as the tide comes and goes', towers: ['harpoon', 'net', 'mortar'], lens: true, tides: 'LLLHHHH', shells: 130, hpGrow: 0.14, bonus: 1.0, cmul: 1.3,
      counter: 'At high tide, towers on wet sand fire slower. Towers on grass stay dry.',
      newTower: null, newEnemy: null,
      reward: { kind: 'lens' },
      waves: [null,
        [['wisp', 10, 1.0], ['crawler', 2, 1.6]],
        [['wisp', 10, 0.9], ['puff', 3, 2]],
        [['wisp', 12, 0.8], ['crawler', 4, 1.4], ['puff', 2, 2]],
        [['wisp', 12, 0.8], ['crawler', 4, 1.4]],
        [['puff', 6, 1.6], ['wisp', 10, 0.7]],
        [['crawler', 8, 1.2], ['puff', 4, 1.8]],
        [['wisp', 14, 0.6], ['puff', 5, 1.7], ['crawler', 3, 1.4]]] },
    { n: 5, name: 'Snuffers in the Dark', sub: 'Some of this fog hides where you can\'t see it', towers: ['harpoon', 'net', 'mortar', 'lamppost'], lens: true, tides: 'LLLHHLL', shells: 140, hpGrow: 0, hpGrow2: 0.0936, bonus: 1.0, cmul: 0.8, wm: [1, 1, 0.81, 0.5, 0.45, 1, 1],
      newTower: 'lamppost', newEnemy: 'snuffer', newFeature: 'lens',
      reward: { kind: 'tower', id: 'bell' },
      waves: [null,
        [['wisp', 8, 1.0], ['snuffer', 1, 2]],
        [['wisp', 10, 0.9], ['snuffer', 2, 1.6], ['puff', 2, 2]],
        [['crawler', 5, 1.3], ['snuffer', 3, 1.4]],
        [['wisp', 12, 0.8], ['snuffer', 3, 1.4], ['puff', 3, 1.9]],
        [['crawler', 6, 1.2], ['snuffer', 4, 1.3], ['puff', 3, 1.9]],
        [['wisp', 14, 0.6], ['snuffer', 5, 1.2], ['crawler', 4, 1.3]],
        [['puff', 6, 1.5], ['snuffer', 6, 1.1], ['crawler', 6, 1.1]]] },
    { n: 6, name: 'Drifters', sub: 'Pop a Drifter and you get two Wisps', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell'], lens: true, tides: 'LLLHHHLL', shells: 150, hpGrow: 0.09, hpGrow2: 0.0346, bonus: 1.0, cmul: 0.7, wm: [1, 1, 1, 0.45, 0.45, 0.45, 1, 1],
      newTower: 'bell', newEnemy: 'drifter',
      reward: { kind: 'tower', id: 'foghorn' },
      waves: [null,
        [['wisp', 8, 1.0], ['drifter', 2, 2]],
        [['drifter', 4, 1.7], ['puff', 2, 2]],
        [['drifter', 4, 1.6], ['wisp', 8, 0.8], ['snuffer', 2, 1.5]],
        [['drifter', 5, 1.4], ['crawler', 4, 1.4]],
        [['drifter', 6, 1.3], ['puff', 4, 1.8], ['snuffer', 3, 1.3]],
        [['drifter', 7, 1.2], ['wisp', 10, 0.6]],
        [['drifter', 8, 1.1], ['crawler', 5, 1.2], ['snuffer', 4, 1.2]],
        [['drifter', 10, 1.0], ['puff', 5, 1.7], ['wisp', 8, 0.6]]] },
    { n: 7, name: 'Busy Harbor', sub: 'The harbor is busy with a bit of everything', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'], lens: true, tides: 'LLHHHLLL', shells: 160, hpGrow: 0.05, hpGrow2: 0.0717, bonus: 1.0, cmul: 0.9, wm: [1, 1, 0.45, 0.49, 0.45, 0.9, 1, 1],
      newTower: 'foghorn', newEnemy: null,
      reward: { kind: 'tower', id: 'tidemill' },
      waves: [null,
        [['wisp', 12, 0.8], ['crawler', 4, 1.4], ['drifter', 2, 1.8]],
        [['puff', 4, 1.8], ['snuffer', 4, 1.3], ['wisp', 8, 0.7]],
        [['drifter', 6, 1.3], ['crawler', 6, 1.2]],
        [['wisp', 14, 0.6], ['snuffer', 5, 1.2], ['puff', 4, 1.7]],
        [['crawler', 8, 1.1], ['drifter', 6, 1.2], ['puff', 3, 1.8]],
        [['wisp', 16, 0.5], ['snuffer', 6, 1.1], ['drifter', 4, 1.3]],
        [['puff', 8, 1.4], ['crawler', 8, 1.0], ['snuffer', 5, 1.1]],
        [['drifter', 10, 1.0], ['crawler', 8, 1.0], ['snuffer', 6, 1.0], ['puff', 5, 1.5]]] },
    { n: 8, name: 'The Fog Whale', sub: 'A giant rises from the sea', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill'], lens: true, tides: 'LLLHHHLL', shells: 160, hpGrow: 0.06, hpGrow2: 0.056, bonus: 1.0, cmul: 0.7, wm: [1, 1, 1, 0.45, 0.83, 0.57, 1, 1],
      newTower: 'tidemill', newEnemy: 'fogwhale',
      reward: { kind: 'tower', id: 'kelp' },
      waves: [null,
        [['wisp', 10, 0.8], ['puff', 3, 1.8]],
        [['crawler', 6, 1.3], ['drifter', 3, 1.6]],
        [['wisp', 14, 0.6], ['snuffer', 4, 1.3]],
        [['puff', 6, 1.5], ['drifter', 5, 1.3], ['crawler', 4, 1.3]],
        [['wisp', 16, 0.5], ['snuffer', 5, 1.2], ['puff', 4, 1.6]],
        [['crawler', 10, 1.0], ['drifter', 6, 1.1]],
        [['puff', 8, 1.3], ['snuffer', 6, 1.0], ['wisp', 10, 0.5]],
        [['fogwhale', 1, 1], ['wisp', 10, 0.7], ['puff', 4, 1.6], ['snuffer', 4, 1.2]]] },
    { n: 9, name: 'Shellbacks', sub: 'You can\'t slow a Shellback until its shell breaks', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp'], lens: true, tides: 'LLHHHLLHH', shells: 170, hpGrow: 0.1, hpGrow2: 0.034, bonus: 1.0, cmul: 0.55, wm: [1, 1, 0.45, 0.76, 0.45, 0.81, 1, 1, 1],
      newTower: 'kelp', newEnemy: 'shellback',
      reward: { kind: 'tower', id: 'crabpot' },
      waves: [null,
        [['wisp', 10, 0.8], ['shellback', 1, 2]],
        [['shellback', 2, 2], ['crawler', 4, 1.3]],
        [['shellback', 3, 1.8], ['drifter', 4, 1.4]],
        [['shellback', 3, 1.7], ['puff', 4, 1.6], ['snuffer', 3, 1.3]],
        [['shellback', 4, 1.5], ['wisp', 14, 0.5], ['crawler', 5, 1.2]],
        [['shellback', 5, 1.4], ['drifter', 5, 1.2], ['snuffer', 4, 1.2]],
        [['shellback', 5, 1.4], ['puff', 6, 1.4], ['crawler', 6, 1.1]],
        [['shellback', 6, 1.3], ['drifter', 6, 1.1], ['snuffer', 5, 1.1]],
        [['shellback', 8, 1.2], ['crawler', 8, 1.0], ['puff', 5, 1.4]]] },
    { n: 10, name: 'Spring Tide', sub: 'The tide turns every two waves', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'], lens: true, tides: 'LLHHLLHHH', shells: 170, hpGrow: 0.08, hpGrow2: 0.047, bonus: 1.0, cmul: 1.0, wm: [0.45, 0.63, 0.45, 0.45, 0.91, 1, 1, 1, 1],
      newTower: 'crabpot', newEnemy: null,
      reward: { kind: 'lamp', id: 'moon' },
      waves: [null,
        [['wisp', 12, 0.7], ['shellback', 2, 1.8], ['drifter', 2, 1.8]],
        [['crawler', 8, 1.1], ['snuffer', 4, 1.2], ['puff', 3, 1.8]],
        [['wisp', 14, 0.6], ['drifter', 6, 1.2], ['puff', 4, 1.6]],
        [['shellback', 4, 1.5], ['snuffer', 5, 1.1], ['crawler', 6, 1.1]],
        [['puff', 8, 1.3], ['wisp', 14, 0.5], ['drifter', 4, 1.2]],
        [['shellback', 5, 1.4], ['crawler', 8, 1.0], ['snuffer', 6, 1.0]],
        [['drifter', 8, 1.0], ['puff', 6, 1.4], ['wisp', 12, 0.5]],
        [['shellback', 6, 1.2], ['snuffer', 6, 1.0], ['crawler', 8, 0.9]],
        [['puff', 8, 1.3], ['drifter', 8, 1.0], ['shellback', 6, 1.2], ['snuffer', 4, 1.0]]] },
    { n: 11, name: 'Everything at Once', sub: 'Every kind of fog comes in one night', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'], lens: true, tides: 'LLHHHLLLHH', shells: 180, hpGrow: 0.08, hpGrow2: 0.0307, bonus: 1.0, cmul: 0.55, wm: [1, 1, 0.45, 0.82, 0.74, 1, 1, 1, 1, 1],
      newTower: null, newEnemy: null,
      reward: { kind: 'node', id: 'k_bell' },
      waves: [null,
        [['wisp', 14, 0.7], ['crawler', 4, 1.3], ['drifter', 3, 1.5]],
        [['puff', 5, 1.7], ['snuffer', 5, 1.2], ['shellback', 2, 1.8]],
        [['drifter', 7, 1.2], ['crawler', 8, 1.0], ['wisp', 10, 0.5]],
        [['shellback', 4, 1.5], ['snuffer', 6, 1.1], ['puff', 5, 1.5]],
        [['wisp', 18, 0.4], ['drifter', 6, 1.1], ['crawler', 6, 1.0]],
        [['shellback', 5, 1.4], ['puff', 8, 1.3], ['snuffer', 6, 1.0]],
        [['drifter', 9, 1.0], ['crawler', 10, 0.9], ['snuffer', 6, 1.0]],
        [['shellback', 6, 1.2], ['puff', 8, 1.3], ['wisp', 14, 0.5]],
        [['crawler', 12, 0.8], ['snuffer', 8, 0.9], ['drifter', 8, 1.0], ['shellback', 4, 1.3]],
        [['fogwhale', 1, 1], ['shellback', 4, 1.4], ['drifter', 8, 1.0], ['snuffer', 6, 1.0], ['puff', 6, 1.4]]] },
    { n: 12, name: 'The Long Night', sub: 'You get fifteen waves, so bring your six best towers', towers: ALL_TOWERS.slice(), lens: true, tides: null, shells: 130, hpGrow: 0.21, bonus: 1.0,
      newTower: null, newEnemy: null, total: 15, classic: true, gapMul: 0.7,
      reward: { kind: 'storm' } }
  ];
  // Star 3 on each night is a challenge (shown on the night card before play). Star 1 = win, star 2 = lose at most 2 lives.
  // kinds: maxTowers (builds in total), noTower (never build a type), noBeam, noOverheat, flawless (lose no lives)
  // The third star is a flawless night plus one side condition (nights 1 to 3 and 10 and 12 are flawless only).
  var CHALLENGES = [null,
    { kind: 'flawless' }, { kind: 'maxTowers', n: 4 }, { kind: 'maxTowers', n: 6 }, { kind: 'noTower', type: 'mortar' },
    { kind: 'maxTowers', n: 7 }, { kind: 'noTower', type: 'net' }, { kind: 'maxTowers', n: 8 }, { kind: 'noTower', type: 'foghorn' },
    { kind: 'noBell' }, { kind: 'flawless' }, { kind: 'maxTowers', n: 10 }, { kind: 'noBell' }];
  NIGHTS.forEach(function (nt, i) { if (nt) nt.challenge = CHALLENGES[i]; });
  function challengeText(n) {
    var c = NIGHTS[n] && NIGHTS[n].challenge, base = 'Win without losing a life or rewinding', and = ', and '; if (!c) return base;
    switch (c.kind) {
      case 'maxTowers': return base + and + 'build ' + c.n + ' towers or fewer';
      case 'noTower': return base + and + 'don\'t build a ' + TOWER_DEFS[c.type].name;
      case 'noBell': return base + and + 'don\'t ring the Storm Bell';
    }
    return base;
  }
  // false once tonight's three-star goal can no longer be met (a life lost, Second Tide used, or the side condition broken)
  function goalAlive(G) {
    if (!G.nightDef || !G.st) return true;
    if (G.st.lives0 - G.lives !== 0 || G.rewound) return false;
    var c = G.nightDef.challenge; if (!c) return true;
    if (c.kind === 'maxTowers') return G.st.built <= c.n;
    if (c.kind === 'noTower') return !G.st.types[c.type];
    if (c.kind === 'noBell') return !G.st.bells;
    return true;
  }
  function challengeMet(G) {
    if (!G.nightDef || !G.st) return false;
    if (G.st.lives0 - G.lives !== 0 || G.rewound) return false; // flawless first
    var c = G.nightDef.challenge, st = G.st;
    if (!c) return true;
    switch (c.kind) {
      case 'maxTowers': return st.built <= c.n;
      case 'noTower': return !st.types[c.type];
      case 'noBell': return !st.bells;
    }
    return true;
  }
  NIGHTS.forEach(function (nt) { if (nt) nt.total = nt.total || (nt.waves.length - 1); });

  // the one restriction each Storm Tide night carries
  var RULES = [
    { id: 'swift', name: 'Swift Fog', desc: 'The fog moves 20% faster' },
    { id: 'lean', name: 'Lean Harvest', desc: 'You start with 25% fewer shells' },
    { id: 'bounty', name: 'Bountiful Sea', desc: 'Popping fog pays more, but towers cost 20% more' }
  ];

  // Village: rebuild a building with pearls, then set one of its two perks (changeable between nights)
  var UPGRADES = {
    chapel: { name: 'Chapel', cost: 170, a: 'Bell Buoys cost 20% less', b: 'Storm Bell recharges 8 seconds faster' },
    netloft: { name: 'Net Loft', cost: 60, a: 'Start with 30 extra shells on most nights', b: 'Move two towers each tide' },
    lamp: { name: 'Lamplighters', cost: 90, a: 'Burst recharges 1 second faster', b: 'Lamp Posts speed towers up a little more: 22%, not 20%' },
    seawall: { name: 'Sea Wall', cost: 130, a: 'Start with 5 extra lives', b: 'Rewinding outside Storm Tide gives 100 shells, not 50' },
    shipwright: { name: 'Shipwright', cost: 230, a: 'Towers on docks and rocks shoot 15% farther', b: 'Sell towers for 80% of their cost' }
  };
  // Whether a Village perk or lighthouse upgrade (by its G.meta key) can do anything on Nights 1 to `last`. The free
  // edition sells the same ones as the full game, so it has to say which of them are no use yet. Reads the night and
  // map tables only: newGame would switch the map under a night that is being played.
  function perkHelps(key, last) {
    var nights = NIGHTS.slice(1, last + 1), tower = function (t) { return nights.some(function (n) { return n.towers.indexOf(t) >= 0; }); };
    if (key === 'chapel') return tower('bell');
    if (key === 'lampB') return tower('lamppost');
    if (key === 'chapelB' || key === 'k_bell' || key === 'k_stun') return last >= BELL_FROM;
    if (key === 'k_keeper') return last >= AUTO_AFTER;
    if (key === 'shipwright') return nights.some(function (n) { return (MAPS[n.map] || MAPS.harbor).rows.some(function (row) { return /[KR]/.test(row); }); });
    return true;
  }
  // Keeper tree: permanent lighthouse upgrades bought with pearls, free respec
  var KEEPER_TREE = [
    { id: 'k_flash3', name: 'Third charge', cost: 60, desc: 'Hold 3 Bursts instead of 2' },
    { id: 'k_recharge', name: 'Quick lamp', cost: 50, desc: 'Your Burst recharges 3 seconds faster' },
    { id: 'k_cone', name: 'Wide lens', cost: 40, desc: 'Your Burst covers a wider area' },
    { id: 'k_burn', name: 'Long glow', cost: 50, desc: 'Hidden fog stays lit for 6 seconds' },
    { id: 'k_lens', name: 'Hot lens', cost: 50, desc: 'Your Burst hits 30% harder' },
    { id: 'k_bell', name: 'Light clapper', cost: 60, desc: 'The Storm Bell recharges 15 seconds faster' },
    { id: 'k_stun', name: 'Heavy bell', cost: 40, desc: 'The Storm Bell stuns for 3.5 seconds' },
    { id: 'k_keeper', name: 'Steady hand', cost: 40, desc: 'When Auto-Burst is on, it hits at 60% power instead of 40%' }
  ];


  // Lighthouse Lens tiers, bought in order with shells (cost x G.costMul)
  var LENS = [
    { name: 'Lens I', cost: 90, dps: 12, half: 13, cool: 1.4, desc: 'The beam does 12 damage a second and cools 40% faster' },
    { name: 'Clockwork Keeper', cost: 160, dps: 12, half: 16, cool: 1.4, auto: true, autoPower: 0.6, desc: 'A wider beam that keeps hunting at 60% power when you let go' },
    { name: 'Master Lens', cost: 300, dps: 16, half: 19, cool: 1.4, auto: true, autoPower: 0.8, desc: 'An even wider, stronger beam that hunts at 80% power' }
  ];
  var BEAM_BASE = { dps: 8, half: 13 };
  // Storm Tide: fog HP multiplier starts at base and climbs per wave after STORM.from; fog moves a little faster
  var STORM = { base: 1.0, from: 11, perWave: 0.17, lead: 6, speed: 1.04, lives: 15 };
  // every won night has a Storm variant: 15 lives, the late fog ramp (last 5 waves) and one restriction. The Long Night itself has none.
  var STORM_RULES = ['lean', 'swift', 'bounty'];
  function stormRule(n) { return n && n !== 12 ? STORM_RULES[n % STORM_RULES.length] : null; }
  var EARLY_BONUS = 10; // extra wave-clear shells on waves 1-5 so a first build can keep up
  var FLUFFY_HARPOON = 0.65, NIMBLE_SPLASH = 0.5; // non-piercing harpoon vs puffs; mortar shell splash vs wisps
  var SPLASH_FALLOFF = 0.4; // mortar blasts hit the edge of the circle at 60% damage
  var MAP_SPEED = { harbor: 1.25, kelp: 1.25, ice: 1 }; // the landscape lanes are about twice as long as the old portrait ones, so fog on Harbor and Kelp walks a bit faster to keep waves about as long
  var FOG_SPEED = 1.1; // all fog moves 10% faster than the ENEMY_DEFS speeds (shorter waves, less dead time)
  var OLDFOG_WARN = 3; // seconds between the Old Fog saying it will turn the tide and the turn
  var DOUSE = 5, BANK_T = 5, HIDDEN_REVEAL = 3, FOGBANK = 1.5; // the last wave of a night is a fog bank: 1.5x the fog
  // Keeper's abilities: Beam Flash (tap) and Storm Bell (button)
  // Lantern Burst: tap a spot, 0.3 s later a pool of light lands there. Damage grows with the fog it catches, so clumps are the target.
  var SPOT = { c0: 0.1, c1: 0.3, maxm: 2.5, r: 1.3, dmg: 60, lit: 4, mul: 0.3, delay: 0.3 };
  var FLASH = { dur: 2.5, half: 13, dps: 34, charges: 2, recharge: 12, reveal: 3 };
  var BELL = { stun: 2.5, reveal: 5, cooldown: 50 };
  var BELL_FROM = 5, AUTO_AFTER = 5; // the first night with the Storm Bell, and the night whose win brings Auto-Burst
  var EARLY = { perSec: 3, maxPrep: 30, waveBase: 15, waveMax: 40, cdCut: 5 };

  // Endless Long Night: never-ending seeded waves that grow every turn; the score is the waves cleared
  var ENDLESS = { n: 0, name: 'Endless Long Night', sub: 'How long can the harbor hold?', towers: null, lens: true, cycle: 'LLLHHH', tides: null, shells: 170,
    hpGrow: 0.12, hpGrow2: 0.008, bonus: 1.0, cmul: 1, newTower: null, newEnemy: null, total: 9999, endless: true, waves: [null] };
  var BASE = { wisp: [10, 0.9], puff: [6, 1.2], crawler: [5, 1.4], snuffer: [4, 1.6], drifter: [5, 1.3], shellback: [4, 1.5] };
  function endlessWave(G, w) {
    var rng = mulberry((G.seed ^ Math.imul(w, 7919)) >>> 0), pool = ['wisp', 'puff'], groups = [], i, ty, b, cnt, n = w > 12 ? 4 : 3;
    if (w >= 3) pool.push('crawler'); if (w >= 4) pool.push('snuffer'); if (w >= 6) pool.push('drifter'); if (w >= 8) pool.push('shellback');
    for (i = 0; i < n; i++) {
      ty = pool[Math.floor(rng() * pool.length)]; b = BASE[ty];
      cnt = Math.min(60, Math.max(2, Math.round(b[0] * (0.45 + 0.08 * w) * (i === 0 ? 0.95 : 0.7))));
      groups.push([ty, cnt, Math.max(0.3, +(b[1] * (1.1 - 0.015 * Math.min(w, 40))).toFixed(2))]);
    }
    if (w % 10 === 0) groups.unshift(['fogwhale', 1 + Math.floor(w / 25), 1]);
    return groups;
  }
  // ---- Nights 13-28: Kelp Cove (13-20) and Ice Pier (21-28). Every tower is open (pick six), every night is a short mix of a few kinds of fog. ----
  var NB = { wisp: [12, 0.6], puff: [5, 1.6], crawler: [8, 1.1], snuffer: [6, 1.1], drifter: [6, 1.2], shellback: [4, 1.5] };
  function genWaves(mix, total, boss) {
    var out = [null], i, g, groups, t, b, cnt;
    for (i = 1; i <= total; i++) {
      groups = [];
      for (g = 0; g < (i <= 2 ? 2 : 3); g++) {
        t = mix[(i + g * 2 + (i > 4 ? 1 : 0)) % mix.length]; b = NB[t];
        cnt = Math.max(2, Math.round(b[0] * (0.45 + 0.085 * i) * (g === 0 ? 1 : 0.8)));
        groups.push([t, cnt, Math.max(0.35, +(b[1] * (1.15 - 0.03 * i)).toFixed(2))]);
      }
      if (boss && i === total) groups.unshift(['fogwhale', 1, 1]);
      out.push(groups);
    }
    return out;
  }
  var NEW_NIGHTS = [
    // [n, map, name, sub, tides, mix, boss, cmul, hpGrow, hpGrow2, shells, pearls]
    [13, 'kelp', 'Low Tide Landing', 'Welcome to Kelp Cove, with a new lighthouse to guard', 'LLLLLLL', ['wisp', 'puff', 'crawler'], false, 0.95, 0.10, 0.02, 160, 30],
    [14, 'kelp', 'Two Doors', 'The fog switches sides every two waves', 'LLHHLLHH', ['wisp', 'crawler', 'puff', 'drifter'], false, 0.8, 0.10, 0.025, 160, 30],
    [15, 'kelp', 'Deep Shallows', 'High tide stays in, so use the water', 'LLHHHHHH', ['puff', 'drifter', 'wisp', 'shellback'], false, 0.8, 0.10, 0.025, 165, 30],
    [16, 'kelp', 'Lights Out', 'Snuffers slip into half of tonight\'s waves', 'LHLHLHLH', ['snuffer', 'wisp', 'crawler', 'drifter'], false, 1.0, 0.10, 0.025, 165, 30],
    [17, 'kelp', 'Shell Garden', 'Shellbacks are hiding in the kelp', 'LLHHLLHH', ['shellback', 'puff', 'snuffer', 'crawler'], false, 0.95, 0.10, 0.03, 170, 30],
    [18, 'kelp', 'Drift and Pop', 'Drifters keep coming, and they split when popped', 'LLLHHHLLHH', ['drifter', 'wisp', 'shellback', 'puff'], false, 0.75, 0.10, 0.03, 170, 30],
    [19, 'kelp', 'Fog Bank', 'Five kinds of fog come tonight, and plenty of each', 'LHHLLHHLLH', ['crawler', 'snuffer', 'shellback', 'drifter', 'puff'], false, 0.7, 0.10, 0.03, 175, 30],
    [20, 'kelp', 'The Cove Whale', 'The giant is coming up the cove', 'LLHHLLHHLL', ['shellback', 'drifter', 'snuffer', 'puff'], true, 0.65, 0.10, 0.03, 180, 40],
    [21, 'ice', 'First Frost', 'At Ice Pier you can build on the ice until it thaws', 'LLLLLLL', ['wisp', 'puff', 'crawler'], false, 0.8, 0.10, 0.02, 160, 30],
    [22, 'ice', 'The Thaw', 'High tide melts the pier', 'LLLHHHLL', ['wisp', 'crawler', 'puff', 'drifter'], false, 0.8, 0.10, 0.025, 160, 30],
    [23, 'ice', 'Cracking Pier', 'Waves of shells are crossing the thin ice', 'LHLHLHLH', ['shellback', 'wisp', 'puff', 'crawler'], false, 0.8, 0.10, 0.025, 165, 30],
    [24, 'ice', 'White Out', 'Some waves bring Snuffers through the snow', 'LLHHLLHH', ['snuffer', 'drifter', 'wisp', 'crawler'], false, 0.65, 0.10, 0.025, 165, 30],
    [25, 'ice', 'Floes', 'The fog slides in by the bunch', 'LLHHHLLHH', ['puff', 'drifter', 'shellback', 'wisp'], false, 0.75, 0.10, 0.03, 170, 30],
    [26, 'ice', 'Deep Freeze', 'Long low tides end in sudden floods', 'LLLLHHHHH', ['crawler', 'shellback', 'snuffer', 'puff'], false, 0.95, 0.10, 0.03, 170, 30],
    [27, 'ice', 'Midnight Pier', 'Five kinds of fog are out on the ice', 'LHHLLHHLLH', ['drifter', 'snuffer', 'shellback', 'crawler', 'wisp'], false, 0.55, 0.10, 0.03, 175, 30],
    [28, 'ice', 'The Frozen Whale', 'The last giant of the coast is here', 'LLHHLLHHLLHH', ['shellback', 'snuffer', 'drifter', 'crawler', 'puff'], true, 0.65, 0.10, 0.03, 180, 60]
  ];
  NEW_NIGHTS.forEach(function (d) {
    NIGHTS[d[0]] = {
      n: d[0], name: d[2], sub: d[3], map: d[1], towers: ALL_TOWERS.slice(), lens: true, tides: d[4], shells: d[10], hpGrow: d[8], hpGrow2: d[9], bonus: 1.0, cmul: d[7],
      newTower: null, newEnemy: null, total: d[4].length, reward: { kind: 'pearls', n: d[11] }, waves: genWaves(d[5], d[4].length, d[6])
    };
  });
  function ruleName(id) { for (var i = 0; i < RULES.length; i++) if (RULES[i].id === id) return RULES[i].name; return id; }

  function buildWaves(night) {
    if (night && night.waves) {
      // cmul scales how many fog come; wm is an optional multiplier per wave on top (low early, high late) so the late waves are
      // the ones that bite: that is where the night's new tower earns its keep
      var cm = night.cmul || 1, wm = night.wm;
      return night.waves.map(function (w, wi) {
        var m = wm && wm[wi - 1] ? wm[wi - 1] : 1, f = cm * Math.sqrt(m), gs = 1 / Math.sqrt(m); // wm raises the density: more fog, closer together
        return w && w.map(function (g) { return [g[0], g[0] === 'fogwhale' ? g[1] : Math.max(1, Math.round(g[1] * f)), g[0] === 'fogwhale' ? g[2] : g[2] * gs]; });
      });
    }
    var out = [null], i, j;
    for (i = 1; i <= TOTAL_WAVES; i++) {
      var groups = WAVES[i].map(function (g) { return g.slice(); });
      var gapScale = Math.max(0.45, 1 - 0.05 * (i - 1)) * (night && night.gapMul || 1);
      for (j = 0; j < groups.length; j++) {
        if (groups[j][0] !== 'fogwhale') groups[j][2] = groups[j][2] * gapScale;
        if (groups[j][0] !== 'fogwhale' && i >= 5) groups[j][1] = Math.round(groups[j][1] * (1 + 0.11 * (groups[j][0] === 'snuffer' ? 0.5 : 1) * (i - 4)));
      }
      out.push(groups);
    }
    return out;
  }

  function tideFor(G, w) {
    if (G.endless) return ENDLESS.cycle.charAt((w - 1) % ENDLESS.cycle.length) === 'H' ? 'high' : 'low';
    if (G.shifts) for (var si = 0; si < G.shifts.length; si++) if (w > G.shifts[si].from) w = Math.max(G.shifts[si].from, w - G.shifts[si].by); // Slack Water
    if (G.nightDef && G.nightDef.tides) return G.nightDef.tides.charAt(Math.min(w, G.nightDef.tides.length) - 1) === 'H' ? 'high' : 'low';
        if (w <= 3) return 'low';
    if (w <= 6) return 'high';
    if (w <= 9) return 'low';
    if (w <= 12) return 'high';
    return 'low';
  }
  // waves until tide changes (relative to current wave number), or null
  function tideTurnsIn(G) {
    var ref = G.phase === 'wave' ? G.wave : G.wave + 1;
    if (ref > G.total) return null;
    var cur = tideFor(G, ref);
    for (var w = ref + 1; w <= G.total; w++) if (tideFor(G, w) !== cur) return w - ref;
    return null;
  }

  // midTide, for the screens: the tide that will come in during the coming wave (or this one), or null
  function turnDue(G) {
    if (!G.midTide) return null;
    if (G.phase === 'wave') return G.midTurn ? (G.tide === 'high' ? 'low' : 'high') : null;
    if (G.phase !== 'prep' || G.wave >= G.total) return null;
    var t = tideFor(G, G.wave + 1);
    return t !== G.tide ? t : null;
  }
  // what the tide counter shows: 1 while the turn is due during this wave, one more than the waves to the next schedule change after that
  function tideShown(G) {
    if (!G.midTide) return tideTurnsIn(G);
    if (turnDue(G)) return 1;
    var t = tideTurnsIn(G);
    return t === null ? null : t + 1;
  }

  // ---- game creation ----
  function newGame(opts) {
    opts = opts || {};
    var meta = opts.meta || {};
    var rules = {};
    if (opts.storm && stormRule(opts.night)) rules[stormRule(opts.night)] = true;
    var nightDef = opts.def ? opts.def : opts.endless ? ENDLESS : opts.night ? NIGHTS[opts.night] : null; // def: an Uncharted Coast run (src/uncharted.js)
    var mapDef = useMap(nightDef && nightDef.map || opts.map || 'harbor');
    var towerSet = opts.towers || (nightDef && nightDef.towers ? nightDef.towers : nightDef && nightDef.endless ? ALL_TOWERS : CLASSIC_TOWERS);
    var G = {
      seed: opts.seed || 1, map: mapDef.id, tideTurns: 0, spot: null, noBargains: !!opts.noBargains, t: 0, rules: rules, meta: meta,
      night: nightDef ? nightDef.n : 0, nightDef: nightDef, endless: !!(nightDef && nightDef.endless), total: nightDef ? nightDef.total : TOTAL_WAVES,
      towerSet: towerSet.slice(), lensOK: false, hpGrow: nightDef ? nightDef.hpGrow : 0.21, hpGrow2: nightDef && nightDef.hpGrow2 || 0,
      spawnQ: [], millIncome: 0,
      tutorial: !!opts.tutorial,
      phase: 'prep', // prep | wave | victory | defeat
      wave: 0, tide: 'low', tideAnim: 0, // tideAnim 0 = dry, 1 = flooded
      storm: !!opts.storm, lens: 0,
      lives: (opts.storm ? STORM.lives : 20) + (meta.seawall ? 5 : 0),
      shells: Math.round(((nightDef ? nightDef.shells : 130) + (meta.netloft ? 30 : 0)) * (rules.lean ? 0.75 : 1)),
      costMul: rules.bounty ? 1.2 : 1, rewardMul: rules.bounty ? 1.3 : 1,
      hpMul: 1, speedMul: FOG_SPEED * (MAP_SPEED[mapDef.id] || 1) * (rules.swift ? 1.2 : 1) * (opts.storm ? STORM.speed : 1),
      towers: [], grid: [], enemies: [], projs: [], queue: [], ev: [],
      nextId: 1, countdown: 0, countdownOn: false, countdownHold: false,
      beam: { want: false, on: false, auto: false, autoOn: true, angle: -Math.PI / 2, heat: 0, over: false },
      ab: { max: FLASH.charges + (meta.k_flash3 ? 1 : 0), bellCd: BELL.cooldown - (meta.k_bell ? 15 : 0) - (meta.chapelB ? 8 : 0), charges: FLASH.charges + (meta.k_flash3 ? 1 : 0), rech: 0, end: 0, power: 1, bell: 0, bellOK: nightDef && !nightDef.endless ? nightDef.n >= BELL_FROM : true, keeper: !!opts.keeper },
      fl: { dur: FLASH.dur + (meta.k_burn ? 1 : 0), half: 4, dps: FLASH.dps * (meta.k_lens ? 1.3 : 1), r: SPOT.r + (meta.k_cone ? 0.3 : 0), lit: SPOT.lit + (meta.k_burn ? 2 : 0), dmg: SPOT.dmg * (meta.k_lens ? 1.3 : 1), recharge: (FLASH.recharge - (meta.k_recharge ? 3 : 0) - (meta.lampA ? 1 : 0)) * (rules.bright ? 0.5 : 1), stun: BELL.stun + (meta.k_stun ? 1 : 0) }, leakBy: {}, shifts: null, offer: null, fSeen: {}, offers: 0, freeTower: null, whet: 0, boost: {}, thickUntil: 0, attempt: opts.attempt || 0, haul: meta.netloftB ? 2 : (nightDef && nightDef.n >= 1 && nightDef.n <= 3 ? 0 : 1), banks: [], rtScale: 1, dmgT: 0, dmgAb: 0, waveN: 0, waveK0: 0,
      waves: buildWaves(nightDef), snaps: [], rewound: false, wavesCleared: 0,
      leaks: 0, kills: 0, lampLit: LAMPS.map(function () { return true; }),
      clearedFlags: [], noEvents: !!opts.noEvents, waveT: 0,
      shake: 0, seen: {}
    };
    G.st = { lives0: G.lives, built: 0, types: {}, upgrades: 0, beam: false, over: 0, casts: 0, bells: 0, early: 0 }; // per-run counters for stars and challenges
    for (var r = 0; r < ROWS; r++) { G.grid.push(new Array(COLS).fill(null)); }
    if (G.night === 12 && !G.storm && G.waves[15]) G.waves[15] = G.waves[15].filter(function (g) { return g[0] !== 'fogwhale'; }).concat([['oldfog', 1, 1]]); // the campaign ends on something new
    // only set when asked for, so a game without it (and its saved form, keep.js) is exactly what it was
    if (opts.midTide && opts.midTide !== 'off' && G.night >= 5) { G.midTide = opts.midTide; G.midAt = opts.midTideAt || 0.5; if (opts.midTideMove) G.midMove = true; }
    G.tide = tideFor(G, 1);
    G.tideAnim = G.tide === 'high' ? 1 : 0;
    return G;
  }

  function ev(G, o) { if (!G.noEvents) { if (G.ev.length > 600) G.ev.length = 0; G.ev.push(o); } }

  // ---- queries ----
  function hasTower(G, type) { return G.towerSet.indexOf(type) >= 0; }
  function towerCost(G, type) { if (G.freeTower === 'any' || G.freeTower === type) return 0; var c = Math.round(TOWER_DEFS[type].cost * G.costMul * (type === 'bell' && G.meta.chapel ? 0.8 : 1)); return G.un ? LC.UN.cost(G, type, c) : c; }
  function lvl(t) { var d = TOWER_DEFS[t.type]; return t.level === 2 && t.branch === 1 && d.alt ? d.alt : d.levels[t.level]; }
  function upgradeCost(G, t) {
    if (t.level >= 2) return null;
    if (G.whet > 0) return 0;
    return Math.round(TOWER_DEFS[t.type].levels[t.level + 1].cost * G.costMul * (t.type === 'bell' && G.meta.chapel ? 0.8 : 1));
  }
  function sellValue(t) { return Math.floor(t.spent * (t.sellPct || 0.7)); }
  function towerRange(G, t) {
    var r = lvl(t).range;
    if (G.meta.shipwright) { var ch = terrain(t.c, t.r); if (ch === 'K' || ch === 'R') r *= 1.15; }
    return r;
  }
  // Sand towers are waterlogged at high tide: they still fire, 40% slower.
  function isWaterlogged(G, t) { return G.tide === 'high' && terrain(t.c, t.r) === 'S'; }
  function lensCost(G) { return G.lens >= LENS.length ? null : Math.round(LENS[G.lens].cost * G.costMul); }
  function buyLens(G) {
    var c = lensCost(G);
    if (!G.lensOK || c === null || G.shells < c) return false;
    G.shells -= c; G.lens++;
    ev(G, { k: 'lens', n: G.lens });
    return true;
  }
  // current beam numbers: dps (hp/s), half cone (degrees), cooling multiplier, auto flag
  function beamStats(G) { return { dps: G.fl.dps, half: G.fl.half, cool: 1, auto: false, autoPower: 0 }; }

  function canPlace(G, type, c, r) {
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return { ok: false, reason: 'off' };
    if (!hasTower(G, type)) return { ok: false, reason: 'locked' };
    var ch = terrain(c, r), def = TOWER_DEFS[type], pl = def.place || (def.water ? 'water' : 'land');
    if (G.grid[r][c]) return { ok: false, reason: 'occupied' };
    if (pl === 'path') {
      if (!isRouteCell(c, r)) return { ok: false, reason: 'needpath' };
      if (ch === 'D') return { ok: false, reason: 'terrain' };
      if (ch === 'S' && G.tide === 'high') return { ok: false, reason: 'flooded' };
    } else {
      if (isRouteCell(c, r)) return { ok: false, reason: 'route' };
      if (isLampCell(c, r)) return { ok: false, reason: 'decor' };
      if (pl === 'water') { if (ch !== 'W') return { ok: false, reason: 'needwater' }; }
      else if (pl === 'sand') {
        if (ch !== 'S') return { ok: false, reason: 'needsand' };
        if (G.tide === 'high') return { ok: false, reason: 'flooded' };
      } else {
        if (ch === 'S') { if (G.tide === 'high' && !(G.un && G.un.cards.stilts)) return { ok: false, reason: 'flooded' }; }
        else if (ch !== 'R' && ch !== 'K' && ch !== 'G') return { ok: false, reason: 'terrain' };
      }
    }
    if (def.maxPer && G.towers.filter(function (q) { return q.type === type; }).length >= def.maxPer) return { ok: false, reason: 'cap' };
    if (G.shells < towerCost(G, type)) return { ok: false, reason: 'shells' };
    return { ok: true };
  }
  // geometry-only (ignores shells) for highlighting
  function cellAllows(G, type, c, r) {
    var res = canPlace(G, type, c, r);
    return res.ok || res.reason === 'shells';
  }

  function place(G, type, c, r) {
    var v = canPlace(G, type, c, r);
    if (!v.ok) return null;
    var cost = towerCost(G, type);
    G.shells -= cost;
    var t = { id: G.nextId++, type: type, c: c, r: r, x: c + 0.5, y: r + 0.5, level: 0, spent: cost, cd: 0.3, angle: -Math.PI / 2, flash: 0, born: G.t, buff: 0 };
    if (G.meta.shipwrightB) t.sellPct = 0.8;
    if (G.freeTower === 'any' || G.freeTower === type) G.freeTower = null;
    G.towers.push(t); G.grid[r][c] = t;
    if (G.un) LC.UN.placed(G, t);
    G.st.built++; G.st.types[type] = (G.st.types[type] || 0) + 1;
    ev(G, { k: 'place', t: t });
    return t;
  }
  // The last upgrade is a choice of two capstones: branch 0 (levels[2]) or 1 (TOWER_DEFS[type].alt)
  function upgrade(G, t, branch) {
    var cost = upgradeCost(G, t);
    if (cost === null || G.shells < cost) return false;
    if (t.level === 1) { t.branch = branch === 1 ? 1 : 0; G.st.branches = G.st.branches || {}; var bk = t.type + t.branch; G.st.branches[bk] = (G.st.branches[bk] || 0) + 1; }
    if (G.whet > 0) G.whet--;
    G.shells -= cost; t.spent += cost; t.level++; t.flash = 1; G.st.upgrades++;
    ev(G, { k: 'upgrade', t: t });
    if (G.un) LC.UN.upgraded(G, t);
    return true;
  }
  // Haul: once per tide turn (and once at the start), move one tower to any legal cell for free, in the build phase
  function haulReady(G) { return G.haul > 0 && (G.phase === 'prep' || !!(G.midMove && G.midTurn && G.midTurn.at !== null)); } // midMove: an experiment
  // may tower t be moved to this cell? (the screen that lights up the spots should ask this, not cellAllows)
  function canMove(G, t, c, r) {
    var sh = G.shells, at = G.towers.indexOf(t);
    if (at < 0 || (c === t.c && r === t.r)) return false;
    G.shells = 1e9; G.towers.splice(at, 1);
    var ok = canPlace(G, t.type, c, r).ok;
    G.towers.splice(at, 0, t); G.shells = sh;
    return ok;
  }
  function haul(G, t, c, r) {
    if (!haulReady(G) || G.towers.indexOf(t) < 0 || (c === t.c && r === t.r)) return false;
    var oc = t.c, orr = t.r;
    if (!canMove(G, t, c, r)) return false;
    G.grid[orr][oc] = null;
    G.grid[r][c] = t; t.c = c; t.r = r; t.x = c + 0.5; t.y = r + 0.5; t.flash = 1; t.doused = 0; G.haul--;
    ev(G, { k: 'haul', t: t });
    return true;
  }
  function sell(G, t) {
    var v = sellValue(t);
    G.shells += v;
    G.towers.splice(G.towers.indexOf(t), 1);
    G.grid[t.r][t.c] = null;
    ev(G, { k: 'sell', t: t, v: v });
    return v;
  }

  // ---- Flotsam: at every tide turn from Night 3 the sea washes up three cards and the player keeps one ----
  var FLOTSAM = {
    salvage: { name: 'Salvage', kind: 'gift', desc: 'You get 90 shells to spend however you like.' },
    driftwood: { name: 'Free tower', kind: 'gift', desc: 'Your next tower costs nothing, whichever one you build. It is worth most on your priciest tower.' },
    whetstone: { name: 'Whetstone', kind: 'gift', desc: 'Your next upgrade is free, whatever it is.' },
    lampoil: { name: 'Lamp oil', kind: 'gift', desc: 'One extra Burst charge tonight.' },
    slack: { name: 'Slack water', kind: 'gift', desc: 'The tide turns 2 waves later.' },
    tar: { name: 'Tarred nets', kind: 'boost', desc: 'Nets slow fog harder tonight. A 45% slow becomes 60%.' },
    fuse: { name: 'Long fuses', kind: 'boost', desc: 'Tonight Mortar blasts are about a third wider, and Big Shell\'s about a fifth.' },
    lamps: { name: 'Bright lamps', kind: 'boost', desc: 'Tonight Lamp Posts speed up towers from half again as far away.' },
    bellmetal: { name: 'Bell metal', kind: 'boost', desc: 'Storm Bell recharges 15 seconds faster tonight.' },
    thick: { name: 'Thick fog', kind: 'bargain', desc: '100 shells now, but the fog is 30% tougher for 2 waves.' },
    swift: { name: 'Swift fog', kind: 'bargain', desc: 'Fog moves 15% faster tonight, but popping it pays about a quarter more.' },
    wrecker: { name: 'Wrecker\'s lantern', kind: 'bargain', desc: 'Get 150 shells, but lose 3 lives.' }
  };
  var EASY_GIFTS = ['salvage', 'driftwood', 'whetstone', 'lampoil'];
  var FLOTSAM_ORDER = ['salvage', 'driftwood', 'whetstone', 'lampoil', 'slack', 'tar', 'fuse', 'lamps', 'bellmetal', 'thick', 'swift', 'wrecker'];
  var SALVAGE = 90;
  function dearestTower(G) { // the dearest tower the player can actually build tonight (not one a star goal rules out)
    var ch = G.nightDef && G.nightDef.challenge, ban = ch && ch.kind === 'noTower' ? ch.type : null, m = 0;
    G.towerSet.forEach(function (q) { if (q !== ban) m = Math.max(m, towerCost(G, q)); });
    return m;
  }
  function dearestUpgrade(G) { var m = 0; G.towers.forEach(function (t) { var c = upgradeCost(G, t); if (c !== null) m = Math.max(m, c); }); return m; }
  function flotsamOK(G, id) {
    if (G.fSeen[id] || (G.fDeclined && G.fDeclined[id])) return false;
    var ch = G.nightDef && G.nightDef.challenge, ban = ch && ch.kind === 'noTower' ? ch.type : null;
    if (ban && ((id === 'tar' && ban === 'net') || (id === 'fuse' && ban === 'mortar') || (id === 'lamps' && ban === 'lamppost'))) return false; // not a card for a tower tonight's goal forbids
    if (ch && ch.kind === 'noBell' && id === 'bellmetal') return false;
    // a gift has to be a real choice against Salvage's 90 shells: the free tower or free upgrade must be able to save at least that much
    if (id === 'driftwood') return dearestTower(G) >= SALVAGE;
    if (id === 'whetstone') return G.towers.some(function (q) { return q.level < 2; }) && dearestUpgrade(G) >= SALVAGE;
    if (id === 'tar') return hasTower(G, 'net');
    if (id === 'fuse') return hasTower(G, 'mortar');
    if (id === 'lamps') return hasTower(G, 'lamppost');
    if (id === 'slack') return slackHelps(G);
    if (id === 'wrecker') return G.lives > 8;
    if (id === 'bellmetal') return G.ab.bellOK;
    if (id === 'lampoil') return G.ab.max < 3;
    return true;
  }
  // Slack water is only worth offering if the tide still turns after it has been put off (Endless keeps its own cycle)
  function slackHelps(G) {
    var t = tideTurnsIn(G);
    if (G.endless || t === null) return false;
    var keep = G.shifts;
    G.shifts = (keep || []).concat({ from: G.wave + t, by: 2 });
    var later = tideTurnsIn(G);
    G.shifts = keep;
    return later !== null;
  }
  function makeOffer(G) {
    var key = 'n' + G.night + 'a' + G.attempt;
    var rng = mulberry(hashStr(key + ':' + G.offers));
    var pool = FLOTSAM_ORDER.filter(function (id) { return flotsamOK(G, id); }), cards = [], bargain = false, guard = 0;
    // newcomers and anyone short on lives only see gifts: a bargain is a trap before Night 6 or at 12 lives or fewer
    if ((G.night && G.night < 6) || G.noBargains || G.lives <= 12) pool = pool.filter(function (id) { return FLOTSAM[id].kind !== 'bargain'; });
    if (G.night === 3) pool = pool.filter(function (id) { return EASY_GIFTS.indexOf(id) >= 0; }); // the first time: only gifts that need no thought
    while (cards.length < 3 && pool.length && guard++ < 50) {
      var i = Math.floor(rng() * pool.length), id = pool[i];
      if (FLOTSAM[id].kind === 'bargain' && bargain) { pool.splice(i, 1); continue; }
      if (FLOTSAM[id].kind === 'bargain') bargain = true;
      cards.push({ id: id, type: null });
      pool.splice(i, 1);
    }
    G.offers++;
    return cards;
  }
  function pickFlotsam(G, idx) {
    var o = G.offer; if (!o || !o.cards[idx]) return false;
    var c = o.cards[idx], id = c.id;
    G.fSeen[id] = true; G.offer = null; G.st.flot = (G.st.flot || 0) + 1;
    o.cards.forEach(function (q, qi) { if (qi !== idx) (G.fDeclined = G.fDeclined || {})[q.id] = true; }); // a card turned down is not offered again tonight
    if (id !== 'salvage') (G.held = G.held || []).push({ id: id, type: c.type || null });
    switch (id) {
      case 'salvage': G.shells += SALVAGE; break;
      case 'driftwood': G.freeTower = 'any'; break;
      case 'whetstone': G.whet = 1; break;
      case 'lampoil': G.ab.max = 3; G.ab.charges = Math.min(3, G.ab.charges + 1); break;
      case 'slack': if (tideTurnsIn(G) !== null) (G.shifts = G.shifts || []).push({ from: G.wave + tideTurnsIn(G), by: 2 }); break; // hold the current tide for two more waves: the shift starts at the last wave of this tide run
      case 'tar': G.boost.tar = 0.15; break;
      case 'fuse': G.boost.fuse = 0.4; break;
      case 'lamps': G.boost.lamp = 1; break;
      case 'bellmetal': G.ab.bellCd = Math.min(G.ab.bellCd, Math.max(10, G.ab.bellCd - 15)); G.ab.bell = Math.min(G.ab.bell, G.ab.bellCd); break;
      case 'thick': G.shells += 100; G.thickUntil = G.wave + 2; G.st.bargains = (G.st.bargains || 0) + 1; break;
      case 'swift': G.speedMul *= 1.15; G.rewardMul *= 1.25; G.st.bargains = (G.st.bargains || 0) + 1; break;
      case 'wrecker': G.lives = Math.max(1, G.lives - 3); G.shells += 150; G.st.bargains = (G.st.bargains || 0) + 1; break;
    }
    if (!G.midTide) G.tide = tideFor(G, G.wave + 1); // slack water may have moved the turn
    ev(G, { k: 'picked', id: id });
    return true;
  }

  // cards picked this night whose effect is still going, for the chips on screen
  function heldCards(G) {
    return (G.held || []).filter(function (h) {
      if (h.id === 'driftwood') return !!G.freeTower;
      if (h.id === 'whetstone') return G.whet > 0;
      if (h.id === 'thick') return G.thickUntil >= G.wave + 1;
      return true;
    });
  }

  // ---- waves ----
  function snapshot(G, w) {
    return {
      wave: w, shells: G.shells, lives: G.lives, tide: G.tide, wavesCleared: G.wavesCleared, lens: G.lens, leakBy: JSON.parse(JSON.stringify(G.leakBy)),
      towers: G.towers.map(function (t) { return { type: t.type, c: t.c, r: t.r, level: t.level, branch: t.branch || 0, spent: t.spent, sellPct: t.sellPct }; }),
      un: G.un ? LC.UN.runState(G) : undefined
    };
  }
  function liveCount(G) { var n = 0; for (var i = 0; i < G.enemies.length; i++) if (!G.enemies[i].dead) n++; return n; }
  // the Call button works on top of a wave once it has finished spawning, unless the tide turns before the next one
  function canCallEarly(G) {
    return G.phase === 'wave' && !G.midTurn && !G.queue.length && !G.spawnQ.length && G.wave < G.total && tideFor(G, G.wave + 1) === G.tide;
  }
  // ---- what the rules really use, for the screens and drawings to read instead of copying ----
  function burstRadius(G) { return G.un ? LC.UN.burstR(G) : G.fl.r; }
  function burstRecharge(G) { return G.un ? LC.UN.recharge(G) : G.fl.recharge; }
  // a Lamp Post (or one about to be built, when t is left out): boost = how much faster its towers fire,
  // reach = how far that goes (tiles, centre to centre), light = how far it shows hidden fog
  function lampReach(G, t) {
    t = t || { type: 'lamppost', level: 0 };
    var L = lvl(t), placed = G.towers.indexOf(t) >= 0;
    return {
      boost: L.buff * (G.meta.lampB ? 1.1 : 1) + (G.un && placed ? LC.UN.lampBoost(G, t) : 0),
      reach: G.boost.lamp ? 3 : 2,
      light: L.range + (G.un && G.un.cards.warm ? 1 : 0)
    };
  }
  // exactly what wave w sends: [type, count, gap seconds] per group, with the last wave's fog bank counted
  function waveList(G, w) {
    if (!G.waves[w] && G.un && w >= 1) LC.UN.extend(G, w);
    var groups = G.waves[w] || (G.endless && w >= 1 ? endlessWave(G, w) : []), bank = G.night > 0 && w === G.total && w > 1;
    return groups.map(function (g) {
      return [g[0], bank && !ENEMY_DEFS[g[0]].boss ? Math.ceil(g[1] * FOGBANK) : g[1], g[2] * (G.night === 12 && !G.storm ? 0.4 : 1)];
    });
  }
  function startWave(G) {
    var live = G.phase === 'wave';
    if (G.offer) return false;
    if (G.phase !== 'prep' && !(live && canCallEarly(G))) return false;
    var w = G.wave + 1;
    if (w > G.total) return false;
    if (live) {
      payClear(G, G.wave, true);
      if (G.un) LC.UN.called(G, G.wave);
      G.shells += Math.min(EARLY.waveMax, EARLY.waveBase + liveCount(G)); G.st.early++;
      G.ab.rech = Math.max(0, G.ab.rech - EARLY.cdCut); G.ab.bell = Math.max(0, G.ab.bell - EARLY.cdCut);
    } else if (G.countdownOn && G.countdown > 0) { G.shells += Math.min(EARLY.maxPrep, Math.floor(G.countdown * EARLY.perSec)); G.st.early++; G.ab.rech = Math.max(0, G.ab.rech - EARLY.cdCut); G.ab.bell = Math.max(0, G.ab.bell - EARLY.cdCut); }
    G.countdownOn = false; G.countdown = 0; G.turnHold = false;
    G.snaps[w] = snapshot(G, w);
    G.idle = undefined; if (!live && G.onStart) G.onStart(G); // the board is clear: keep.js puts the night away
    G.wave = w; G.phase = 'wave'; G.waveT = 0;
    // build spawn queue
    var q = [], tm = 0, bank = G.night > 0 && w === G.total && w > 1;
    if (G.endless && !G.waves[w]) G.waves[w] = endlessWave(G, w);
    waveList(G, w).forEach(function (g) {
      var cnt = g[1];
      for (var i = 0; i < cnt; i++) { q.push({ t: tm, type: g[0] }); if (i < cnt - 1) tm += g[2]; }
      tm += (g[0] === 'fogwhale' ? 3 : 1.5);
    });
    G.queue = q; G.waveN = q.length + liveCount(G); G.waveK0 = G.kills;
    // midTide: this wave starts under the old tide and turns once this much of it has come in
    if (G.midTide && tideFor(G, w) !== G.tide) G.midTurn = { left: q.length - Math.ceil(q.length * G.midAt), at: null };
    ev(G, { k: 'wave', w: w, bank: bank });
    return true;
  }

  // per-night fog HP multiplier on top of hpGrow (core-fun retune: abilities made the old numbers too soft)
  var HPM = { 1: 1.0, 2: 0.95, 3: 0.98, 4: 1.16, 5: 0.72, 6: 0.9, 7: 0.61, 8: 0.68, 9: 0.69, 10: 0.67, 11: 0.49, 12: 0.55, 13: 1.22, 14: 0.9, 15: 0.85, 16: 1.25, 17: 0.9, 18: 1.07, 19: 1.2, 20: 0.64, 21: 1.39, 22: 1.23, 23: 0.96, 24: 0.94, 25: 0.68, 26: 0.416, 27: 0.95, 28: 0.765 };
  if (typeof process !== 'undefined' && process.env && process.env.LC_HPM) { try { Object.assign(HPM, JSON.parse(process.env.LC_HPM)); } catch (e) { /* tuning only */ } }
  function hpScale(G) {
    if (G.un) return LC.UN.hp(G); // Uncharted Coast
    return (G.thickUntil >= G.wave && G.thickUntil ? 1.3 : 1) * (G.night && HPM[G.night] || 1) * (1 + G.hpGrow * (G.wave - 1) + G.hpGrow2 * (G.wave - 1) * (G.wave - 1)) * G.hpMul * (G.storm ? STORM.base + STORM.perWave * Math.max(0, G.wave - (G.night === 12 ? STORM.from : Math.max(3, G.total - STORM.lead))) : 1);
  }
  // Boss nights: the danger was almost all on the last wave. Middle waves get tougher fog and the whale a little less health.
  var BOSS_SPREAD = { 20: { mid: 1.2, boss: 0.78 }, 26: { last: 0.6 }, 28: { mid: 1.2, boss: 0.78 } };
  function mkEnemy(G, type, route, s0, R) {
    var d = ENEMY_DEFS[type], sc = hpScale(G), hp, bs = G.night && BOSS_SPREAD[G.night];
    if (bs) sc *= d.boss ? (bs.boss || 1) : (G.wave === G.total && bs.last ? bs.last : (bs.mid && G.wave >= 3 && G.wave < G.total ? bs.mid : 1));
    if (d.boss && G.hpGrow2) sc = 1 + (sc - 1) * 0.5; // campaign nights: late waves get tough fog, but the giant only half as much
    hp = d.hp * sc;
    var e = {
      id: G.nextId++, type: type, d: d, hp: hp, maxhp: hp, s: s0 || 0, route: route, R: R || ROUTE[route],
      x: 0, y: 0, dx: 0, dy: 1, slowF: 1, slowT: 0, stun: 0, snare: 0, snareImm: 0, pushes: 0, beamSlow: false, revealUntil: 0,
      flash: 0, hidden: !!d.hidden, ph: (G.nextId * 1.7) % 6.28, dead: false, speedMul: 1,
      shell: d.shell ? d.shell * sc : 0, maxshell: d.shell ? d.shell * sc : 0
    };
    if (G.un) LC.UN.foe(G, e);
    pointAt(e.R, e.s, e);
    G.enemies.push(e);
    return e;
  }
  function spawn(G, type) {
    var d = ENEMY_DEFS[type];
    var e = mkEnemy(G, type, G.tide === 'high' ? 'high' : 'low', G.night || G.un ? 1.6 : 0); // campaign fog starts 1.6 tiles in: the first shot lands sooner
    if (!G.seen[type]) { G.seen[type] = true; ev(G, { k: 'first', type: type }); }
    // Night 1 tutorial: the first Wisp is sturdy and quick enough to slip past the Harpoons, so the player reaches for the beam in wave 1
    if (G.tutorial && G.night === 1 && G.wave === 1 && !G.slipper) { G.slipper = true; e.hp = e.maxhp = e.hp * 5; e.slipper = true; }
    if (d.boss) { G.shake = Math.max(G.shake, 0.6); ev(G, { k: 'boss', type: type }); }
    return e;
  }
  function flushSpawns(G) {
    for (var i = 0; i < G.spawnQ.length; i++) {
      var q = G.spawnQ[i];
      for (var k = 0; k < q.n; k++) {
        var off = (k - (q.n - 1) / 2) * 0.3;
        mkEnemy(G, q.type, q.route, Math.max(0, Math.min((q.R || ROUTE[q.route]).len - 0.05, q.s + off)), q.R); // on the parent's road
      }
      ev(G, { k: 'split', x: q.x, y: q.y });
    }
    G.spawnQ.length = 0;
  }

  function isTargetable(G, e) { return (!e.hidden || e.revealUntil > G.t) && !(G.banks.length && inBank(G, e)); }

  // crack: Mortar blasts and Crab Pots break Shellback shells at double
  function damage(G, e, amt, ignoreArmor, crack) {
    if (e.dead) return;
    var a = ignoreArmor || e.cracked ? 0 : e.d.armor;
    var dmg = Math.max(1, amt - a);
    if (G.un) { dmg = LC.UN.hurt(G, e, dmg); LC.UN.struck(G, e); }
    if (e.snare > 0) dmg *= 1.25; // kelp squeezes: snared fog takes 25% more
    if (e.litUntil > G.t) dmg *= 1 + (e.litMul || 0); // Searchlight: lit fog takes more
    if (e.shell > 0) {
      var m = crack ? 2 : 1, ab = dmg * m;
      e.flash = 1;
      if (ab <= e.shell) { e.shell -= ab; return; }
      dmg = (ab - e.shell) / m; e.shell = 0;
      ev(G, { k: 'crack', x: e.x, y: e.y });
    }
    e.hp -= dmg; e.flash = 1; G.dmgT += dmg;
    if (e.hp <= 0) killEnemy(G, e);
  }
  // exact damage over time (the beam): no armor, no minimum hit, independent of the step size
  function rawDamage(G, e, amt) {
    if (e.dead) return;
    if (e.shell > 0) {
      if (amt <= e.shell) { e.shell -= amt; return; }
      amt -= e.shell; e.shell = 0; ev(G, { k: 'crack', x: e.x, y: e.y });
    }
    e.hp -= amt; G.dmgT += amt; G.dmgAb += amt;
    if (e.hp <= 0) killEnemy(G, e);
  }
  function killEnemy(G, e) {
    if (e.dead) return;
    e.dead = true;
    if (G.un) LC.UN.killed(G, e);
    if (e.type === 'oldfog' && G.bossLog) G.bossLog.life = G.t - G.bossLog.t0;
    var rw = Math.round(e.d.reward * G.rewardMul * (G.wave >= 8 ? 0.45 : 1));
    G.shells += rw; G.kills++;
    if (e.d.splits) G.spawnQ.push({ type: 'wisp', n: e.d.splits, route: e.route, R: e.R, s: e.s, x: e.x, y: e.y });
    ev(G, { k: 'kill', x: e.x, y: e.y, reward: rw, type: e.type, boss: !!e.d.boss });
  }

  function predict(e, tau, sm) {
    var sp = e.d.speed * (sm || 1) * currentSpeedFactor(e);
    return pointAt(e.R, Math.min(e.R.len, e.s + sp * tau), {});
  }
  var _nm = 0;
  function currentSpeedFactor(e) {
    var m = e.speedMul || 1;
    if (e.shell > 0) return m; // an intact shell shrugs off every slow
    var f = e.slowT > 0 ? e.slowF : 1;
    if (e.beamSlow) f *= 0.6;
    return Math.max(0.25, f) * m;
  }

  function applySlow(e, slow, dur) {
    if (e.shell > 0) return;
    var f = 1 - slow;
    if (e.slowT <= 0 || f < e.slowF) { e.slowF = f; }
    if (dur > e.slowT) e.slowT = dur;
  }

  // Auto aim (Clockwork Keeper): hidden fog nobody has revealed first, else the most advanced enemy.
  function autoTarget(G) {
    var best = null, bh = false, bs = -1;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i];
      if (e.dead) continue;
      var h = !!e.hidden && e.revealUntil <= G.t;
      if (h && !bh) { best = e; bh = true; bs = e.s; }
      else if (h === bh && e.s > bs) { best = e; bs = e.s; }
    }
    return best;
  }

  // Beam Flash is now the Lantern Burst: castSpot(G, x, y). castFlash(G, angle) fires at the fog nearest that bearing (kept for old callers).
  function castSpot(G, x, y, power) {
    var a = G.ab;
    if (G.phase === 'victory' || G.phase === 'defeat' || a.charges < 1 || G.spot) return false;
    a.charges--; if (a.charges === a.max - 1) a.rech = burstRecharge(G);
    a.end = G.t + SPOT.delay + 0.15; a.power = power || 1;
    G.spot = { x: x, y: y, at: G.t + SPOT.delay, power: a.power };
    G.beam.angle = Math.atan2(y - LAMP_POS.y, x - LAMP_POS.x); G.beam.len = Math.sqrt((x - LAMP_POS.x) * (x - LAMP_POS.x) + (y - LAMP_POS.y) * (y - LAMP_POS.y));
    if (!(power && power < 1)) G.st.casts++;
    G.st.beam = true;
    ev(G, { k: 'flash', a: G.beam.angle, x: x, y: y, r: burstRadius(G) });
    return true;
  }
  function castFlash(G, angle, power) {
    var best = null, bd = 99, i, e;
    for (i = 0; i < G.enemies.length; i++) {
      e = G.enemies[i]; if (e.dead) continue;
      var d = Math.abs(Math.atan2(e.y - LAMP_POS.y, e.x - LAMP_POS.x) - angle); if (d > Math.PI) d = 2 * Math.PI - d;
      if (d < bd) { bd = d; best = e; }
    }
    return best ? castSpot(G, best.x, best.y, power) : false;
  }
  function spotLand(G) { var p = G.spot; G.spot = null; landSpot(G, p); }
  function landSpot(G, p) {
    var i, e, k, q, o, hit = [], pw = p.power || 1, R = burstRadius(G);
    for (i = 0; i < G.enemies.length; i++) { e = G.enemies[i]; if (e.dead) continue; var dx0 = e.x - p.x, dy0 = e.y - p.y, rr0 = R + e.d.r; if (dx0 * dx0 + dy0 * dy0 <= rr0 * rr0) hit.push(e); }
    var chain = Math.min(SPOT.maxm, SPOT.c0 + SPOT.c1 * hit.length);
    for (i = 0; i < hit.length; i++) {
      e = hit[i]; if (e.dead) continue;
      e.revealUntil = Math.max(e.revealUntil, G.t + G.fl.lit);
      e.litUntil = Math.max(e.litUntil || 0, G.t + G.fl.lit); e.litMul = Math.max(e.litMul || 0, SPOT.mul);
      if (G.un && G.un.cards.fusep) e.primed = true; // before the hit, so fog popped by the Burst goes off too
      rawDamage(G, e, G.fl.dmg * pw * (e.d.boss ? Math.max(1, chain) : chain));
    }
    for (k = G.banks.length - 1; k >= 0; k--) { q = G.banks[k]; if (Math.pow(q.x - p.x, 2) + Math.pow(q.y - p.y, 2) <= Math.pow(R + q.r, 2)) G.banks.splice(k, 1); }
    for (k = 0; k < G.towers.length; k++) { o = G.towers[k]; if (o.doused > G.t && Math.pow(o.x - p.x, 2) + Math.pow(o.y - p.y, 2) <= Math.pow(R + 0.5, 2)) relight(G, o); }
    G.st.burstHits = (G.st.burstHits || 0) + hit.length;
    ev(G, { k: 'lburst', x: p.x, y: p.y, n: hit.length, r: R });
    if (G.un) LC.UN.burst(G, p, hit);
  }
  function steerFlash(G, angle) { /* the burst does not steer */ }
  function bellReady(G) { return G.ab.bellOK && G.ab.bell <= 0 && G.phase !== 'victory' && G.phase !== 'defeat'; }
  function castBell(G) {
    if (!bellReady(G)) return false;
    G.ab.bell = G.ab.bellCd; G.st.bells++;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i]; if (e.dead) continue;
      e.stun = Math.max(e.stun || 0, G.fl.stun);
      e.revealUntil = Math.max(e.revealUntil, G.t + BELL.reveal);
    }
    G.banks.length = 0;
    for (var ti = 0; ti < G.towers.length; ti++) relight(G, G.towers[ti]);
    ev(G, { k: 'stormbell' });
    return true;
  }
  function abilityUpdate(G, dt) {
    var a = G.ab, b = G.beam, i, e, rt = dt;
    if (G.idle !== undefined && G.phase === 'prep') { rt = Math.min(dt, G.idle); G.idle -= rt; } // after a reload, waiting recharges no longer than it would have
    if (a.charges < a.max) { a.rech -= rt; if (a.rech <= 0) { a.charges++; ev(G, { k: 'charge' }); a.rech = a.charges < a.max ? burstRecharge(G) : 0; } }
    if (a.bell > 0) { a.bell = Math.max(0, a.bell - rt); if (a.bell === 0 && a.bellOK) ev(G, { k: 'bellready' }); }
    var live = G.phase !== 'victory' && G.phase !== 'defeat';
    // Clockwork Keeper (optional): with both charges full, one weak Flash at the lead fog
    if (a.keeper && live && a.charges >= a.max && G.t >= a.end) {
      var tg = autoTarget(G);
      if (tg && tg.s / tg.R.len > 0.4) castSpot(G, tg.x, tg.y, G.meta.k_keeper ? 0.6 : 0.4);
    }
    if (G.spot && G.t >= G.spot.at) spotLand(G);
    b.on = live && G.t < a.end; b.heat = 0; b.over = false;
    for (i = 0; i < G.enemies.length; i++) G.enemies[i].beamSlow = false;
  }
  function inCone(x, y, ca, sa, half, r) {
    var dx = x - LAMP_POS.x, dy = y - LAMP_POS.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.01) return true;
    return Math.acos(Math.min(1, (dx * ca + dy * sa) / d)) <= half + Math.atan2(r, d);
  }

  function findTarget(G, t, range, minRange) {
    var best = null, bs = -1, r2 = range * range, m2 = (minRange || 0) * (minRange || 0);
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i];
      if (e.dead || !isTargetable(G, e)) continue;
      var dx = e.x - t.x, dy = e.y - t.y, d2 = dx * dx + dy * dy;
      if (d2 > r2 || d2 < m2) continue;
      if (e.s > bs) { bs = e.s; best = e; }
    }
    return best;
  }

  // Lamp Posts: towers within 2 tiles fire faster (best lamp wins, no stacking) and hidden fog near a lamp is lit up
  function lampUpdate(G) {
    var i, j, t, u, e, L;
    for (i = 0; i < G.towers.length; i++) G.towers[i].buff = 0;
    for (i = 0; i < G.towers.length; i++) {
      t = G.towers[i];
      if (t.type !== 'lamppost') continue;
      L = lvl(t);
      var lr = lampReach(G, t), lb = lr.boost;
      for (j = 0; j < G.towers.length; j++) {
        u = G.towers[j];
        if (u !== t && u.type !== 'lamppost' && (u.c - t.c) * (u.c - t.c) + (u.r - t.r) * (u.r - t.r) <= lr.reach * lr.reach && lb > u.buff) u.buff = lb;
      }
      for (j = 0; j < G.enemies.length; j++) {
        e = G.enemies[j];
        if (e.dead || (e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y) > L.range * L.range) continue;
        if (e.hidden) e.revealUntil = Math.max(e.revealUntil, G.t + 0.3);
        if (L.lit) { // only ever raises what the Burst or another light has given; a light that has run out counts for nothing
          e.litMul = e.litUntil > G.t ? Math.max(e.litMul || 0, L.lit) : L.lit;
          e.litUntil = Math.max(e.litUntil || 0, G.t + 0.3);
        }
      }
    }
  }
  function onWater(e) { var ch = terrain(Math.floor(e.x), Math.max(0, Math.min(ROWS - 1, Math.floor(e.y)))); return ch === 'W' || ch === 'D'; }

  function towersUpdate(G, dt) {
    var i, j, t, e, L;
    lampUpdate(G);
    for (i = 0; i < G.towers.length; i++) {
      t = G.towers[i]; L = lvl(t);
      if (G.un) G.un.src = t;
      t.flash = Math.max(0, t.flash - dt * 3);
      t.wet = isWaterlogged(G, t);
      var range = towerRange(G, t);
      t.cd -= dt * (t.wet ? (G.un ? LC.UN.wetRate(G) : 0.6) : 1) * (1 + (t.buff || 0)) * (G.un ? LC.UN.fireRate(G, t) : 1);
      if (t.doused > G.t) { if (t.cd < 0.3) t.cd = 0.3; continue; } // doused: dark until it relights
      if (t.type === 'tidemill' && L.sluice && G.tide === 'high') { // Sluice: slows fog near the mill at high tide
        for (j = 0; j < G.enemies.length; j++) { e = G.enemies[j]; if (!e.dead && (e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y) <= 4) applySlow(e, L.sluice, 0.5); }
      }
      if (t.type === 'lamppost' || t.type === 'tidemill') { if (t.cd < 0) t.cd = 0; continue; }
      if (t.type === 'foghorn') {
        var r2h = range * range, anyH = false;
        for (j = 0; j < G.enemies.length && !anyH; j++) {
          e = G.enemies[j]; if (e.dead) continue;
          if ((e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y) <= r2h) anyH = true;
        }
        if (t.cd <= 0 && anyH) {
          t.cd = L.period; t.fireT = G.t;
          for (j = 0; j < G.enemies.length; j++) {
            e = G.enemies[j]; if (e.dead) continue;
            if ((e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y) > r2h) continue;
            if (L.slow) applySlow(e, L.slow, 2.0);
            if (e.d.boss) applySlow(e, L.bossSlow, 2.0);
            else if (L.push && e.pushes < 3) {
              e.s = Math.max(0, e.s - L.push * (1 - 0.25 * e.pushes)); e.pushes++; G.pushN = (G.pushN || 0) + 1;
              pointAt(e.R, e.s, e);
            }
            damage(G, e, L.dmg, false);
          }
          ev(G, { k: 'horn', t: t, range: range });
        } else if (t.cd < 0) t.cd = 0;
        continue;
      }
      if (t.type === 'kelp') {
        if (t.cd < 0) t.cd = 0;
        var kb = null;
        for (j = 0; j < G.enemies.length; j++) {
          e = G.enemies[j];
          if (e.dead || Math.floor(e.x) !== t.c || Math.floor(e.y) !== t.r) continue;
          if (e.d.boss) { applySlow(e, 0.5, 0.3); continue; }
          if (t.cd <= 0 && e.snare <= 0 && !(e.snareImm > 0) && (!kb || e.s > kb.s)) kb = e;
        }
        if (kb) {
          kb.snare = L.snare; kb.sting = L.sting || 0; t.cd = L.recharge; t.fireT = G.t; G.snareN = (G.snareN || 0) + 1; ev(G, { k: 'snare', x: kb.x, y: kb.y, t: t });
          if (L.area) { // the trap closes on the whole bunch standing around the first fog
            for (j = 0; j < G.enemies.length; j++) {
              e = G.enemies[j];
              if (e === kb || e.dead || e.d.boss || e.snare > 0 || e.snareImm > 0) continue;
              if ((e.x - kb.x) * (e.x - kb.x) + (e.y - kb.y) * (e.y - kb.y) <= L.area * L.area) { e.snare = L.snare; e.sting = L.sting || 0; G.snareN++; }
            }
          }
        }
        continue;
      }
      if (t.type === 'crabpot') {
        if (t.cd > 0) continue;
        var cb = null, cr2 = range * range;
        for (j = 0; j < G.enemies.length; j++) {
          e = G.enemies[j];
          if (e.dead || !isTargetable(G, e) || !onWater(e)) continue;
          if ((e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y) > cr2) continue;
          if (!cb || e.s > cb.s) cb = e;
        }
        if (!cb) { t.cd = 0; continue; }
        t.cd = L.period; t.fireT = G.t; G.crabN = (G.crabN || 0) + 1;
        if (!cb.d.boss) cb.snare = Math.max(cb.snare, 0.7);
        damage(G, cb, L.dmg, true, true);
        ev(G, { k: 'crab', t: t, x: cb.x, y: cb.y });
        continue;
      }
      if (t.type === 'bell') {
        var r2 = range * range, any = false;
        for (j = 0; j < G.enemies.length; j++) {
          e = G.enemies[j];
          var dx = e.x - t.x, dy = e.y - t.y;
          if (dx * dx + dy * dy <= r2) { any = true; if (e.hidden) e.revealUntil = Math.max(e.revealUntil, G.t + 0.2); }
        }
        if (t.cd <= 0 && any) {
          t.cd = L.pulse; t.pulseT = G.t;
          for (j = 0; j < G.enemies.length; j++) {
            e = G.enemies[j];
            if (e.dead) continue;
            dx = e.x - t.x; dy = e.y - t.y;
            if (dx * dx + dy * dy <= r2) { damage(G, e, L.dmg, false); if (L.stun) e.stun = Math.max(e.stun, L.stun); }
          }
          if (G.un && G.un.cards.allsnag) LC.UN.slowArea(G, t.x, t.y, range, 0.4, 2);
          for (j = 0; j < G.towers.length; j++) { var tw2 = G.towers[j]; if (tw2.doused > G.t && (tw2.x - t.x) * (tw2.x - t.x) + (tw2.y - t.y) * (tw2.y - t.y) <= r2) relight(G, tw2); }
          ev(G, { k: 'bell', t: t, range: range });
        } else if (t.cd < 0) t.cd = 0;
        continue;
      }
      if (t.cd > 0) continue;
      e = findTarget(G, t, range, L.minRange);
      if (!e) { t.cd = 0; continue; }
      t.cd = 1 / L.rate; t.fireT = G.t;
      t.angle = Math.atan2(e.y - t.y, e.x - t.x);
      if (t.type === 'harpoon') {
        G.projs.push({ kind: 'harpoon', x: t.x, y: t.y, tid: e.id, tx: e.x, ty: e.y, speed: 13, dmg: L.dmg, pierce: !!L.pierce, ang: t.angle, p: 0 });
        if (G.un) LC.UN.fired(G, t, G.projs[G.projs.length - 1]);
        ev(G, { k: 'shoot', type: 'harpoon', t: t });
      } else if (t.type === 'net') {
        G.projs.push({ kind: 'net', x: t.x, y: t.y, tid: e.id, tx: e.x, ty: e.y, speed: 9, L: L, ang: t.angle, p: 0 });
        if (G.un) LC.UN.fired(G, t, G.projs[G.projs.length - 1]);
        ev(G, { k: 'shoot', type: 'net', t: t });
      } else if (t.type === 'mortar') {
        var dist = Math.sqrt((e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y));
        var fl = Math.max(0.35, dist / 5.5);
        var pp = predict(e, fl, G.speedMul);
        var tdx = pp.x - t.x, tdy = pp.y - t.y, td = Math.sqrt(tdx * tdx + tdy * tdy);
        if (td > range) { var k = range / td; pp.x = t.x + tdx * k; pp.y = t.y + tdy * k; td = range; }
        if (td < (L.minRange || 0)) { pp.x = t.x + tdx / (td || 1) * L.minRange; pp.y = t.y + tdy / (td || 1) * L.minRange; td = L.minRange; }
        fl = Math.max(0.35, td / 5.5);
        G.projs.push({ kind: 'mortar', x: t.x, y: t.y, sx: t.x, sy: t.y, tx: pp.x, ty: pp.y, dur: fl, age: 0, L: L, p: 0 });
        if (G.un) LC.UN.fired(G, t, G.projs[G.projs.length - 1]);
        ev(G, { k: 'shoot', type: 'mortar', t: t });
      }
    }
  }

  function splash(G, x, y, r, dmg, slow, slowT) {
    var r2 = r * r;
    for (var j = 0; j < G.enemies.length; j++) {
      var e = G.enemies[j];
      if (e.dead) continue;
      var dx = e.x - x, dy = e.y - y;
      if (dx * dx + dy * dy <= r2 + e.d.r * e.d.r * 0.5) {
        damage(G, e, !slow ? dmg * (e.d.nimble ? NIMBLE_SPLASH : 1) * (1 - SPLASH_FALLOFF * Math.min(1, Math.sqrt(dx * dx + dy * dy) / r)) : dmg, !!slow, !slow); // nets are nets: their splash ignores armor; wisps slip out of mortar blasts
        if (slow) applySlow(e, slow, slowT);
        else if (e.d.armor && !e.dead && !e.cracked) { e.cracked = true; ev(G, { k: 'crack', x: e.x, y: e.y }); } // a Mortar blast splits armor for good
      }
    }
  }

  function projUpdate(G, dt) {
    for (var i = G.projs.length - 1; i >= 0; i--) {
      var p = G.projs[i], done = false, tgt = null, j;
      if (p.kind === 'mortar') {
        p.age += dt; p.p = Math.min(1, p.age / p.dur);
        p.x = p.sx + (p.tx - p.sx) * p.p; p.y = p.sy + (p.ty - p.sy) * p.p;
        if (p.age >= p.dur) {
          if (G.un) LC.UN.mortarLanded(G, p, p.L);
          else {
            splash(G, p.tx, p.ty, p.L.splash + (G.boost.fuse || 0), p.L.dmg, 0, 0);
            ev(G, { k: 'burst', x: p.tx, y: p.ty, r: p.L.splash + (G.boost.fuse || 0) });
          }
          done = true;
        }
      } else {
        for (j = 0; j < G.enemies.length; j++) if (G.enemies[j].id === p.tid) { tgt = G.enemies[j]; break; }
        if (tgt && !tgt.dead) { p.tx = tgt.x; p.ty = tgt.y; }
        var dx = p.tx - p.x, dy = p.ty - p.y, d = Math.sqrt(dx * dx + dy * dy), stp = p.speed * dt;
        p.ang = Math.atan2(dy, dx);
        if (d <= stp + 0.05) {
          if (G.un) G.un.src = p.own || null;
          if (tgt && !tgt.dead) {
            if (p.kind === 'harpoon') { damage(G, tgt, (!p.pierce && tgt.d.fluffy && !(tgt.slowT > 0)) ? p.dmg * FLUFFY_HARPOON : p.dmg, p.pierce); ev(G, { k: 'hit', x: tgt.x, y: tgt.y }); }  // a netted Puff can't puff up
            if (G.un && p.kind === 'harpoon') LC.UN.harpoonLanded(G, p, tgt);
          }
          if (p.kind === 'net') {
            splash(G, p.tx, p.ty, p.L.splash, p.L.dmg, p.L.slow + (G.boost.tar || 0), p.L.slowT);
            if (G.un) LC.UN.netLanded(G, p, p.L);
            ev(G, { k: 'net', x: p.tx, y: p.ty, r: p.L.splash });
          }
          done = true;
        } else { p.x += dx / d * stp; p.y += dy / d * stp; }
      }
      if (done) { G.projs[i] = G.projs[G.projs.length - 1]; G.projs.pop(); }
    }
  }

  // Snuffers put out the nearest tower within 1.2 tiles, once; towers under a Lamp Post are safe
  function douse(G, e) {
    var best = null, bd = 1.44, i, t, d2;
    for (i = 0; i < G.towers.length; i++) {
      t = G.towers[i];
      if (t.doused > G.t || t.buff > 0) continue;
      d2 = (t.x - e.x) * (t.x - e.x) + (t.y - e.y) * (t.y - e.y);
      if (d2 < bd) { bd = d2; best = t; }
    }
    if (best) { best.doused = G.t + DOUSE; e.dousedOne = true; G.st.doused = (G.st.doused || 0) + 1; ev(G, { k: 'douse', t: best }); }
  }
  function relight(G, t) { if (t.doused > G.t) { t.doused = 0; ev(G, { k: 'relight', t: t }); } }
  // Fog Whale: at 66% and 33% health it breathes a fog bank (untargetable inside) and releases wisps; faster below 20%
  function whaleUpdate(G, e) {
    var f = e.hp / e.maxhp;
    if (f <= 0.66 && !(e.sounds >= 1) || f <= 0.33 && !(e.sounds >= 2)) {
      e.sounds = (e.sounds || 0) + 1;
      G.banks.push({ follow: e, x: e.x, y: e.y, r: 1.25, until: G.t + BANK_T });
      G.spawnQ.push({ type: 'wisp', n: 6, route: e.route, R: e.R, s: e.s, x: e.x, y: e.y });
      ev(G, { k: 'sound', type: e.type, x: e.x, y: e.y });
    }
    if (f < 0.2) e.speedMul = 1.3;
    if (e.type === 'oldfog' && f <= 0.5 && !e.turned) { // the tide turns mid-fight, a few seconds after it says so
      e.turned = true; e.turnAt = G.t + OLDFOG_WARN; ev(G, { k: 'turnwarn', tide: G.tide === 'high' ? 'low' : 'high' });
    }
    if (e.turnAt !== undefined && G.t >= e.turnAt) { // only reached while the Old Fog is still out there
      e.turnAt = undefined; G.tideTurns++; G.tide = G.tide === 'high' ? 'low' : 'high'; G.haul = G.meta.netloftB ? 2 : 1; if (G.un) LC.UN.turned(G); ev(G, { k: 'tide', tide: G.tide });
    }
  }
  function inBank(G, e) {
    for (var i = 0; i < G.banks.length; i++) { var b = G.banks[i]; if ((e.x - b.x) * (e.x - b.x) + (e.y - b.y) * (e.y - b.y) <= b.r * b.r) return true; }
    return false;
  }
  function banksUpdate(G) {
    for (var i = G.banks.length - 1; i >= 0; i--) {
      var b = G.banks[i];
      if (G.t >= b.until || (b.follow && b.follow.dead)) { G.banks.splice(i, 1); continue; }
      if (b.follow) { b.x = b.follow.x; b.y = b.follow.y; }
    }
  }
  function enemiesUpdate(G, dt) {
    for (var i = G.enemies.length - 1; i >= 0; i--) {
      var e = G.enemies[i];
      if (e.dead) { G.enemies.splice(i, 1); continue; }
      e.flash = Math.max(0, e.flash - dt * 5);
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowF = 1; }
      if (e.snareImm > 0) e.snareImm -= dt;
      if (e.snare > 0) { e.snare -= dt; if (e.sting) rawDamage(G, e, e.sting * dt); if (e.snare <= 0) e.snareImm = 1.5; } // freed fog cannot be re-snared at once
      else if (e.stun > 0) { e.stun -= dt; }
      else {
        var sp = e.d.speed * G.speedMul * currentSpeedFactor(e);
        e.s += sp * dt;
        if (e.type === 'oldfog') { var bl = G.bossLog || (G.bossLog = { t0: G.t, reach: 0, life: null }); bl.reach = Math.max(bl.reach, e.s / e.R.len); }
      }
      if (e.s >= e.R.len) {
        var lost = G.un ? LC.UN.leak(G, e.d.lives) : e.d.lives;
        if (lost) {
          G.lives -= lost; G.leaks += lost; G.leakBy[e.type] = (G.leakBy[e.type] || 0) + lost; G.shake = Math.max(G.shake, 0.3);
          ev(G, { k: 'leak', x: e.x, y: e.y, n: lost });
        }
        e.dead = true; G.enemies.splice(i, 1);
        if (G.lives <= 0) { G.lives = 0; G.phase = 'defeat'; ev(G, { k: 'defeat' }); }
        continue;
      }
      pointAt(e.R, e.s, e);
      if (e.type === 'snuffer' && !e.dousedOne) douse(G, e);
      if (e.type === 'fogwhale' || e.type === 'oldfog') whaleUpdate(G, e);
      if (e.type === 'snuffer') {
        for (var k = 0; k < LAMPS.length; k++) {
          var lx = LAMPS[k][0] + 0.5 - e.x, ly = LAMPS[k][1] + 0.5 - e.y;
          if (G.lampLit[k] && lx * lx + ly * ly < 1.2) { G.lampLit[k] = false; ev(G, { k: 'snuff', i: k }); }
        }
      }
    }
  }

  function step(G, dt) {
    if (G.phase === 'victory' || G.phase === 'defeat') { G.beam.on = false; return; }
    G.t += dt;
    G.shake = Math.max(0, G.shake - dt * 1.5);
    if (G.midTurn && G.midTurn.at !== null && G.t >= G.midTurn.at) midTurnNow(G);
    // tide animation
    var target = G.tide === 'high' ? 1 : 0;
    if (G.tideAnim !== target) {
      var dd = dt / 1.5;
      G.tideAnim = target > G.tideAnim ? Math.min(target, G.tideAnim + dd) : Math.max(target, G.tideAnim - dd);
    }
    abilityUpdate(G, dt); banksUpdate(G);
    if (G.phase === 'wave') {
      G.waveT += dt;
      while (G.queue.length && G.queue[0].t <= G.waveT) spawn(G, G.queue.shift().type);
      if (G.midTurn && G.midTurn.at === null && G.queue.length <= G.midTurn.left) { G.midTurn.at = G.t + OLDFOG_WARN; ev(G, { k: 'turnwarn', tide: G.tide === 'high' ? 'low' : 'high' }); }
    }
    enemiesUpdate(G, dt);
    if (G.phase === 'defeat') return;
    towersUpdate(G, dt);
    projUpdate(G, dt);
    if (G.un) { G.un.src = null; LC.UN.tick(G, dt); }
    if (G.spawnQ.length) flushSpawns(G);
    // reap dead
    for (var i = G.enemies.length - 1; i >= 0; i--) if (G.enemies[i].dead) G.enemies.splice(i, 1);
    if (G.phase === 'wave' && !G.queue.length && !G.enemies.length && !(G.un && G.spawnQ.length)) endWave(G);
    else if (G.phase === 'prep' && G.countdownOn && !G.countdownHold && !G.turnHold && !G.offer) {
      G.countdown -= dt * (G.rtScale || 1);
      if (G.countdown <= 0) startWave(G);
    }
  }

  function payClear(G, w, early) {
    G.wavesCleared = Math.max(G.wavesCleared, w);
    var bonus = Math.round((20 + w + (w <= 5 ? EARLY_BONUS : w <= 10 ? 6 : 0)) * 1);
    G.shells += Math.round(bonus * (G.nightDef ? G.nightDef.bonus : 1));
    for (var mi = 0; mi < G.towers.length; mi++) {
      var mt = G.towers[mi];
      if (mt.type !== 'tidemill') continue;
      var inc = Math.round(lvl(mt).income * (isWaterlogged(G, mt) ? 0.6 : 1));
      G.shells += inc; G.millIncome += inc;
      ev(G, { k: 'mill', t: mt, v: inc });
    }
    if (!early) {
      G.projs.length = 0;
      for (var k = 0; k < G.lampLit.length; k++) G.lampLit[k] = true;
    }
    ev(G, { k: 'clear', w: w, bonus: bonus, early: !!early });
  }
  // At most three Flotsam offers a night, on the first, middle and last tide turns (only campaign nights have a fixed number of turns)
  function offerTurn(G) {
    var td = G.nightDef && (G.nightDef.tides || 'LLLHHHLLLHHHLLL'); if (!td || G.endless) return true;
    var n = 0, i; for (i = 1; i < td.length; i++) if (td.charAt(i) !== td.charAt(i - 1)) n++;
    return G.tideTurns === 1 || G.tideTurns === Math.ceil(n / 2) || G.tideTurns >= n;
  }
  function endWave(G) {
    var w = G.wave;
    if (G.midTurn) midTurnNow(G); // the wave was popped during the warning
    payClear(G, w, false);
    if (G.un) LC.UN.waveEnd(G, w);
    if (w >= G.total) { G.phase = 'victory'; ev(G, { k: 'victory' }); return; }
    G.phase = 'prep';
    var nt = tideFor(G, w + 1);
    if (nt !== G.tide) {
      if (!G.midTide) G.tide = nt; // midTide: the turn is counted and prepared for now, but comes during the next wave
      G.tideTurns++; G.haul = G.meta.netloftB ? 2 : (G.night >= 1 && G.night <= 3 ? 0 : 1); G.turnHold = true; ev(G, { k: G.midTide ? 'tidecoming' : 'tide', tide: nt });
      if (G.un) LC.UN.turned(G);
      if (nt === 'high' && G.nightDef && G.nightDef.tideGift) { G.shells += G.nightDef.tideGift; ev(G, { k: 'gift', n: G.nightDef.tideGift }); } // the first tide leaves shells behind
      if ((G.night >= 3 || G.endless) && !G.noOffers && offerTurn(G)) { var cards = makeOffer(G); if (cards.length) { G.offer = { cards: cards }; ev(G, { k: 'offer' }); } }
    }
    if (G.un) { if (G.un.keep) LC.UN.extend(G, w + 3); LC.UN.prepped(G, w); }
    var manual = (w + 1) === 1 || (G.tutorial && w + 1 <= 3) || (G.night >= 1 && G.night <= 3); // Nights 1 to 3 wait for the player: the next wave starts when they tap
    G.countdownOn = !manual; G.countdown = COUNTDOWN;
    if (manual) G.turnHold = false;
  }

  function setBeam(G, want, angle) { if (want && angle !== undefined) steerFlash(G, angle); }

  function restoreTowers(G, list) {
    list.forEach(function (o) {
      var t = { id: G.nextId++, type: o.type, c: o.c, r: o.r, x: o.c + 0.5, y: o.r + 0.5, level: o.level, branch: o.branch || 0, spent: o.spent, cd: 0.3, angle: -Math.PI / 2, flash: 0, born: G.t };
      if (o.sellPct) t.sellPct = o.sellPct;
      G.towers.push(t); G.grid[o.r][o.c] = t;
    });
  }
  // Second Tide: restore the snapshot from the start of wave max(1, N-1)
  function canRewind(G) { return G.phase === 'defeat' && !G.rewound && G.wave >= 1; }
  function rewindTarget(G) { return Math.max(1, G.wave - 1); }
  // Second Tide adds 50 shells (100 on Storm Tide or with the Sea Wall B perk) so the retry can change something
  function rewindShells(G) { return G.meta.seawallB || G.storm ? 100 : 50; }
  function rewind(G) {
    if (!canRewind(G)) return false;
    var w = rewindTarget(G), s = G.snaps[w];
    if (!s) return false;
    G.rewound = true;
    for (var r = 0; r < ROWS; r++) G.grid[r].fill(null);
    G.towers = []; G.enemies = []; G.projs = []; G.queue = []; G.spot = null; delete G.midTurn;
    restoreTowers(G, s.towers);
    G.leakBy = JSON.parse(JSON.stringify(s.leakBy || {})); // the lost attempt's leaks go with it
    G.shells = s.shells + rewindShells(G); G.lens = s.lens || 0;
    G.lives = Math.max(s.lives, 8); G.wave = w - 1; G.wavesCleared = s.wavesCleared;
    G.tide = s.tide; G.tideAnim = s.tide === 'high' ? 1 : 0;
    G.phase = 'prep'; G.countdownOn = false; G.countdown = 0;
    G.beam.heat = 0; G.beam.over = false; G.beam.want = false; G.beam.on = false; G.beam.auto = false; G.beam.autoOn = true;
    for (var k = 0; k < G.lampLit.length; k++) G.lampLit[k] = true;
    G.banks.length = 0; // a fog bank from the lost wave does not carry over
    if (G.un) LC.UN.rewound(G, s);
    ev(G, { k: 'rewind' });
    return true;
  }

  function result(G) {
    if (G.un) return { won: G.wavesCleared >= TOTAL_WAVES, stars: 0, pearls: Math.min(8, Math.floor(G.wavesCleared / 4)), score: G.wavesCleared, waves: G.wavesCleared, lives: G.lives, rewound: G.rewound, challenge: false, challengeMet: false, lost: G.st.lives0 - G.lives };
    if (G.endless) return { won: false, stars: 0, pearls: Math.min(8, Math.floor(G.wavesCleared / 4)), score: G.wavesCleared, waves: G.wavesCleared, lives: G.lives, rewound: G.rewound, challenge: false, challengeMet: false, lost: G.st.lives0 - G.lives };
    var won = G.phase === 'victory';
    var stars = 0;
    var chal = !!(G.night && !G.storm && G.nightDef); // every campaign night has star rules
    if (won) {
      stars = 1;
      if (chal) { if (G.st.lives0 - G.lives <= 5) stars++; if (challengeMet(G)) stars++; } // nights: lose 5 lives or fewer, then no lives lost without Second Tide
      else { if (G.lives >= 15) stars++; if (!G.rewound) stars++; } // Storm Tide keeps the original rule
    }
    var pearls = G.wavesCleared + (won ? (G.night && G.night < 12 ? 5 : 10) : 0);
    if (G.halfPay) pearls = Math.ceil(pearls / 2); // replays and Storm Tide pay half (flag set when the run is paid)
    var score = 100 * G.wavesCleared + 20 * G.lives + (won ? 500 : 0) + 60 * (G.st.bargains || 0) + 15 * (G.st.early || 0);
    return { won: won, stars: stars, pearls: pearls, score: score, waves: G.wavesCleared, lives: G.lives, rewound: G.rewound, challenge: chal, challengeMet: chal && won && challengeMet(G), lost: G.st.lives0 - G.lives, storm: !!G.storm, night: G.night || 0, total: G.total };
  }

  var LC = {
    COLS: COLS, ROWS: ROWS, COUNTDOWN: COUNTDOWN, TOTAL_WAVES: TOTAL_WAVES, MAP: MAP, HOUSES: HOUSES, HOUSE_BUILDINGS: HOUSE_BUILDINGS,
    LAMPS: LAMPS, LAMP_POS: LAMP_POS, ROUTES: ROUTES, ROUTE: ROUTE, sharedLen: sharedLen, TOWER_DEFS: TOWER_DEFS, TOWER_ORDER: TOWER_ORDER,
    ENEMY_DEFS: ENEMY_DEFS, UPGRADES: UPGRADES, KEEPER_TREE: KEEPER_TREE, RULES: RULES, WAVES: WAVES,
    mulberry: mulberry, hashStr: hashStr, pointAt: pointAt, isRouteCell: isRouteCell, terrain: terrain,
    newGame: newGame, step: step, place: place, upgrade: upgrade, sell: sell, startWave: startWave, pickFlotsam: pickFlotsam, goalAlive: goalAlive, heldCards: heldCards, goalAlive: goalAlive, makeOffer: makeOffer, FLOTSAM: FLOTSAM, FLOTSAM_ORDER: FLOTSAM_ORDER, haul: haul, haulReady: haulReady, canMove: canMove, castFlash: castFlash, castSpot: castSpot, SPOT: SPOT, castBell: castBell, bellReady: bellReady, canCallEarly: canCallEarly, FLASH: FLASH, BELL: BELL, EARLY: EARLY,
    setBeam: setBeam, canPlace: canPlace, cellAllows: cellAllows, towerCost: towerCost, upgradeCost: upgradeCost,
    sellValue: sellValue, towerRange: towerRange, tideFor: tideFor, tideTurnsIn: tideTurnsIn, turnDue: turnDue, tideShown: tideShown, lvl: lvl,
    canRewind: canRewind, rewindTarget: rewindTarget, rewindShells: rewindShells, rewind: rewind, result: result, challengeText: challengeText, challengeMet: challengeMet,
    burstRadius: burstRadius, burstRecharge: burstRecharge, lampReach: lampReach, waveList: waveList,
    ENDLESS: ENDLESS, ruleName: ruleName, isTargetable: isTargetable, isWaterlogged: isWaterlogged,
    LENS: LENS, lensCost: lensCost, buyLens: buyLens, beamStats: beamStats,
    UN: null, snapshot: snapshot, restoreTowers: restoreTowers, hit: function (G, e, amt) { damage(G, e, amt, true); }, burn: rawDamage, splash: splash, landSpot: landSpot, // used by src/uncharted.js
    perkHelps: perkHelps, AUTO_AFTER: AUTO_AFTER, curMap: function () { return CUR_MAP; }, MAPS: MAPS, useMap: useMap, stormRule: stormRule, NIGHTS: NIGHTS, ENEMY_ORDER: ENEMY_ORDER, CLASSIC_TOWERS: CLASSIC_TOWERS, ALL_TOWERS: ALL_TOWERS, hasTower: hasTower
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = LC;
  else root.LC = LC;
})(typeof window !== 'undefined' ? window : globalThis);
