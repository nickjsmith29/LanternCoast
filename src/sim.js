/* Lantern Coast - pure game logic (no DOM). Runs in browser and Node. */
(function (root) {
  'use strict';

  var COLS = 8, ROWS = 13, TOTAL_WAVES = 15, COUNTDOWN = 10;
  // ---- maps ----
  // Every map is an 8x13 grid. Letters: D deep water, W shallow water, S sand (floods at high tide), I ice (acts like sand, thaws at high tide),
  // R rock, K dock, G grass, H house, L lighthouse base. `lamps` are decor lamp posts (no building), `lamp` is the beam origin,
  // `routes.low` / `routes.high` are the fog's waypoints [col,row] at each tide. The active map is switched in place with useMap(),
  // so MAP, HOUSES, LAMPS, LAMP_POS, ROUTES and ROUTE keep their identity for the renderer and the tools.
  var MAPS = {
    harbor: {
      id: 'harbor', name: 'Harbor Village',
      rows: ['DDDDDDDD', 'WWWWWWWW', 'SSSRSWWK', 'SSSSSWWW', 'SSSSSWWK', 'SRSSSKWW', 'SSSSSWWW',
        'GGGGGGGG', 'GGGGGGGG', 'GHGGGGGG', 'GGGGGGLL', 'HGGGHGLL', 'GHGGGHGG'],
      houses: [[1, 9], [0, 11], [4, 11], [1, 12], [5, 12]], // [col,row]
      lamps: [[2, 9], [4, 10], [2, 12], [5, 9]],
      lamp: { x: 7.0, y: 10.4 }, lighthouse: [6, 10],
      routes: {
        low: [[1, -1], [1, 3], [4, 3], [4, 5], [2, 5], [2, 8], [3, 8], [3, 13]],
        high: [[6, -1], [6, 8], [3, 8], [3, 13]]
      }
    },
    // Kelp Cove: the lighthouse sits on the west bluff, the shallows are wide (room for Bell Buoys and Crab Pots) and the two lanes split far apart
    kelp: {
      id: 'kelp', name: 'Kelp Cove',
      rows: ['DDDDDDDD', 'WWWWWWWW', 'SSSWWWWK', 'SSSWWWWW', 'SSSWWWWK', 'SRSWWWWW', 'SSSSWWWW',
        'GGGGGGGG', 'GHGGGGGG', 'GGGGGGHG', 'LLGGGGGG', 'LLGHGGGH', 'GGGGGHGG'],
      houses: [[1, 8], [6, 9], [3, 11], [7, 11], [5, 12]],
      lamps: [[2, 10], [3, 9], [6, 11], [1, 12]],
      lamp: { x: 1.0, y: 10.4 }, lighthouse: [0, 10],
      routes: {
        low: [[1, -1], [1, 4], [2, 4], [2, 8], [4, 8], [4, 13]],
        high: [[5, -1], [5, 8], [4, 8], [4, 13]]
      }
    },
    // Ice Pier: a frozen pier of ice that thaws at high tide (ice builds like sand, then floods)
    ice: {
      id: 'ice', name: 'Ice Pier',
      rows: ['DDDDDDDD', 'WWWWWWWW', 'IIIIWWWK', 'IIIIWWWW', 'IRIIWWWK', 'IIIIIWWW', 'IIIIIWWW',
        'GGGGGGGG', 'GGGGGGGG', 'HGGGGGHG', 'GGGLLGGG', 'GHGLLGHG', 'GGGHGGGG'],
      houses: [[0, 9], [6, 9], [1, 11], [6, 11], [3, 12]],
      lamps: [[1, 10], [5, 10], [0, 12], [6, 12]],
      lamp: { x: 4.0, y: 10.4 }, lighthouse: [3, 10],
      routes: {
        low: [[0, -1], [0, 5], [3, 5], [3, 8], [2, 8], [2, 13]],
        high: [[5, -1], [5, 8], [2, 8], [2, 13]]
      }
    }
  };
  var HOUSE_BUILDINGS = ['chapel', 'netloft', 'lamp', 'seawall', 'shipwright'];
  var MAP = [], HOUSES = [], LAMPS = [], LAMP_POS = { x: 0, y: 0 }, ROUTES = { low: [], high: [] }, ROUTE = { low: null, high: null };
  var CUR_MAP = null;
  function useMap(id) {
    var m = MAPS[id] || MAPS.harbor;
    if (CUR_MAP === m.id) return m;
    CUR_MAP = m.id;
    MAP.length = 0; m.rows.forEach(function (r) { MAP.push(r); });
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
    return { pts: pts, cum: cum, len: cum[cum.length - 1], cells: cells };
  }
  useMap('harbor');

  function pointAt(route, s, out) {
    out = out || {};
    if (s <= 0) { out.x = route.pts[0].x; out.y = route.pts[0].y; out.dx = 0; out.dy = 1; return out; }
    var p = route.pts, c = route.cum;
    if (s >= route.len) { var l = p[p.length - 1]; out.x = l.x; out.y = l.y; out.dx = 0; out.dy = 1; return out; }
    var i = 1;
    while (i < c.length - 1 && c[i] < s) i++;
    var t = (s - c[i - 1]) / (c[i] - c[i - 1]);
    out.x = p[i - 1].x + (p[i].x - p[i - 1].x) * t;
    out.y = p[i - 1].y + (p[i].y - p[i - 1].y) * t;
    var dx = p[i].x - p[i - 1].x, dy = p[i].y - p[i - 1].y, d = Math.abs(dx) + Math.abs(dy) || 1;
    out.dx = dx / d; out.dy = dy / d;
    return out;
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
      desc: 'Fast single target',
      blurb: 'Fast, accurate shots at the lead fog',
      tip: 'Reliable all-rounder. Upgraded Harpoons pierce armor; Puffs shrug off half of each hit.',
      levels: [
        { dmg: 14, rate: 1.4, range: 2.6 },
        { dmg: 24, rate: 1.6, range: 2.6, cost: 60 },
        { dmg: 40, rate: 1.8, range: 3.0, cost: 110, pierce: true, name: 'Whaler', bd: 'Heavy bolts that pierce armor' }
      ],
      alt: { dmg: 22, rate: 3.4, range: 2.8, cost: 110, name: 'Twin Harpoon', bd: 'Rapid fire, best on fast and light fog' }
    },
    net: {
      name: 'Net', cost: 60, water: false,
      desc: 'Slows and splashes',
      blurb: 'Slows a whole group so every other tower gets more time on them',
      tip: 'Great on Puffs and Wisps in a bunch. Net splash ignores armor.',
      levels: [
        { dmg: 4, rate: 0.8, range: 2.2, splash: 0.8, slow: 0.45, slowT: 1.6 },
        { dmg: 4, rate: 0.8, range: 2.2, splash: 1.0, slow: 0.55, slowT: 2.0, cost: 60 },
        { dmg: 10, rate: 0.8, range: 2.6, splash: 1.0, slow: 0.60, slowT: 2.0, cost: 100, name: 'Deep Net', bd: 'Stronger slow and some damage' }
      ],
      alt: { dmg: 4, rate: 1.1, range: 2.4, splash: 1.4, slow: 0.50, slowT: 3.2, cost: 100, name: 'Tangle Net', bd: 'A wider net that holds fog much longer' }
    },
    mortar: {
      name: 'Mortar', cost: 100, water: false,
      desc: 'Slow splash; fast Wisps graze it',
      blurb: 'Heavy blasts that hit every fog in a circle, cracking armor and Shellback shells',
      tip: 'Best against crowds, Crawlers and Shellbacks. Fast Wisps slip out of the blast.',
      levels: [
        { dmg: 35, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.1 },
        { dmg: 60, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.1, cost: 90 },
        { dmg: 95, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.4, cost: 150, name: 'Siege Mortar', bd: 'Huge blasts, great against armor and giants' }
      ],
      alt: { dmg: 55, rate: 0.8, range: 3.6, minRange: 1.0, splash: 1.1, cost: 150, name: 'Cluster Mortar', bd: 'More shells, better against crowds' }
    },
    bell: {
      name: 'Bell Buoy', cost: 85, water: true,
      desc: 'Pulses; reveals hidden',
      blurb: 'A water tower that pulses damage and reveals hidden Snuffers all by itself',
      tip: 'Sits on shallow water beside the sea lane. The answer to Snuffers when the beam is busy.',
      levels: [
        { dmg: 30, pulse: 1.1, range: 1.8 },
        { dmg: 46, pulse: 1.1, range: 2.0, cost: 80 },
        { dmg: 68, pulse: 1.1, range: 2.0, cost: 130, stun: 0.3, name: 'Great Bell', bd: 'Hard pulses that stun' }
      ],
      alt: { dmg: 36, pulse: 0.6, range: 2.4, cost: 130, name: 'Wind Chimes', bd: 'Fast, wide pulses that keep Snuffers lit' }
    },
    lamppost: {
      name: 'Lamp Post', cost: 70, place: 'land', support: true,
      desc: 'No attack. Towers around it fire faster and see hidden fog',
      blurb: 'Does no damage, but the 8 towers around it fire up to 45% faster and hidden fog nearby is lit up',
      tip: 'Pack towers around it. Lit neighbors reveal Snuffers without the beam.',
      levels: [
        { range: 1.5, buff: 0.25 },
        { range: 1.5, buff: 0.35, cost: 60 },
        { range: 1.5, buff: 0.45, cost: 100, name: 'Hearth Lamp', bd: 'A strong boost to the 8 towers around it' }
      ],
      alt: { range: 2.5, buff: 0.30, cost: 100, name: 'Beacon', bd: 'A smaller boost that reaches further' }
    },
    foghorn: {
      name: 'Foghorn', cost: 120, place: 'land',
      desc: 'Blasts fog back along its route',
      blurb: 'Pushes every enemy in range back along the route, so the rest of your towers get more time',
      tip: 'Place it where the route passes your strongest cluster. Giants only slow down; fog can be pushed 3 times at most.',
      levels: [
        { dmg: 12, period: 3, range: 2.4, push: 2.6, bossSlow: 0.35 },
        { dmg: 20, period: 2.6, range: 2.6, push: 2.8, bossSlow: 0.4, cost: 90 },
        { dmg: 32, period: 2.2, range: 3.0, push: 3.2, bossSlow: 0.45, cost: 140, name: 'Gale Horn', bd: 'Pushes fog back further, more often' }
      ],
      alt: { dmg: 70, period: 3.0, range: 3.0, push: 2.0, bossSlow: 0.45, cost: 140, name: 'Storm Horn', bd: 'Less push, heavy damage' }
    },
    tidemill: {
      name: 'Tide Mill', cost: 55, place: 'sand', econ: true,
      desc: 'No attack. Pays shells after every wave',
      blurb: 'Grinds out shells after every wave: towers now, or income later? Waterlogged mills pay 60%',
      tip: 'Build early on sand away from the route. It pays 60% while flooded at high tide.',
      levels: [
        { range: 0, income: 48 },
        { range: 0, income: 68, cost: 55 },
        { range: 0, income: 94, cost: 85, name: 'Tide Mill III', bd: 'The most shells on dry sand' },
      ],
      alt: { range: 0, income: 80, dry: true, cost: 85, name: 'Floodgate Mill', bd: 'Slightly less, but never waterlogged' }
    },
    kelp: {
      name: 'Kelp Snare', cost: 40, place: 'path',
      desc: 'Sits on the route and snares the bunch that steps in',
      blurb: 'The only tower built ON the route: it snares the first fog that steps on it and the bunch around it, holding them in your fire',
      tip: 'Put it where many towers reach, near the end of the route. Snared fog takes 25% more damage. Shared route tiles work at both tides; giants are only slowed.',
      levels: [
        { range: 0.5, snare: 3.5, recharge: 2.5, area: 1.3 },
        { range: 0.5, snare: 4.0, recharge: 2.5, area: 1.3, cost: 45 },
        { range: 0.5, snare: 4.5, recharge: 2.2, area: 1.3, cost: 70, name: 'Strong Kelp', bd: 'Holds the bunch longest' }
      ],
      alt: { range: 0.5, snare: 3.6, recharge: 1.6, area: 2.0, cost: 70, name: 'Kelp Forest', bd: 'A wider snare that recharges fast' }
    },
    crabpot: {
      name: 'Crab Pot', cost: 90, place: 'water', water: true,
      desc: 'Grabs and crushes fog in the sea lane',
      blurb: 'Grabs one fog in the sea lane next to it and crushes it. Only works when the tide opens the lane',
      tip: 'Dead weight at low tide. Build it beside the sea lane before high tide. Cracks Shellback shells at double.',
      levels: [
        { dmg: 180, period: 1.9, range: 1.6 },
        { dmg: 290, period: 1.6, range: 1.6, cost: 80 },
        { dmg: 430, period: 1.3, range: 1.7, cost: 120, name: 'Giant Crab', bd: 'Crushes one fog hard' }
      ],
      alt: { dmg: 250, period: 0.75, range: 1.9, cost: 120, name: 'Crab Trap', bd: 'Faster grabs, wider reach' }
    }
  };
  // shop and unlock order
  var TOWER_ORDER = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'];
  var CLASSIC_TOWERS = ['harpoon', 'net', 'mortar'];
  var ALL_TOWERS = TOWER_ORDER.slice();

  var ENEMY_DEFS = {
    wisp: { name: 'Wisp', hp: 30, speed: 1.6, reward: 4, lives: 1, armor: 0, r: 0.3, size: 48, nimble: true,
      desc: 'Small, quick and fragile. Comes in swarms.', tip: 'Harpoons and Nets handle them. Mortar shells are too slow to hit them well.' },
    puff: { name: 'Puff', hp: 110, speed: 0.75, reward: 9, lives: 2, armor: 0, r: 0.36, size: 48, fluffy: true,
      desc: 'Slow, tough and fluffy. Costs 2 lives if it gets through.', tip: 'Fluffy: plain Harpoon hits only do 65%. Use Nets, Mortars or the beam.' },
    crawler: { name: 'Crawler', hp: 60, speed: 1.1, reward: 7, lives: 1, armor: 6, r: 0.32, size: 48,
      desc: 'Armored. Each hit loses 6 damage.', tip: 'Mortars, Nets, the beam and Lv 3 Harpoons get through the armor.' },
    snuffer: { name: 'Snuffer', hp: 45, speed: 1.3, reward: 8, lives: 1, armor: 0, r: 0.3, size: 48, hidden: true,
      desc: 'Hides in the dark and snuffs out lamps. Towers cannot target it.', tip: 'Light it up: the beam, a Bell Buoy or a Lamp Post reveals it.' },
    drifter: { name: 'Drifter', hp: 80, speed: 1.0, reward: 6, lives: 1, armor: 0, r: 0.34, size: 48, splits: 2,
      desc: 'A medium fog that splits into 2 Wisps when it pops.', tip: 'Finish the Wisps with splash: Nets and Bell Buoys. A Mortar hit on a Drifter just makes more Wisps.' },
    shellback: { name: 'Shellback', hp: 80, speed: 0.85, reward: 10, lives: 2, armor: 0, r: 0.36, size: 48, shell: 60,
      desc: 'A shell soaks the first 60 damage and shrugs off slows while it holds.', tip: 'Mortars and Crab Pots crack shells at double. A Kelp Snare holds it still.' },
    fogwhale: { name: 'Fog Whale', hp: 1500, speed: 0.45, reward: 80, lives: 10, armor: 2, r: 0.8, size: 128, boss: true,
      desc: 'A giant. Costs 10 lives if it reaches the village.', tip: 'Hold the beam on it. Foghorns and Kelp only slow it; Nets help.' }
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
    { n: 1, name: 'First Light', sub: 'Wisps drift in from the sea', towers: ['harpoon'], lens: false, tides: 'LLLLL', shells: 130, hpGrow: 0.10, bonus: 1.0, cmul: 1.5,
      newTower: 'harpoon', newEnemy: 'wisp',
      reward: { kind: 'tower', id: 'net' },
      waves: [null,
        [['wisp', 6, 1.3]],
        [['wisp', 8, 1.2]],
        [['wisp', 10, 1.1]],
        [['wisp', 12, 1.0]],
        [['wisp', 15, 0.9]]] },
    { n: 2, name: 'Puffs Drift In', sub: 'Fluffy, slow and tough', towers: ['harpoon', 'net'], lens: false, tides: 'LLLLLL', shells: 130, hpGrow: 0.12, bonus: 1.0, cmul: 2,
      newTower: 'net', newEnemy: 'puff',
      reward: { kind: 'tower', id: 'mortar' },
      waves: [null,
        [['wisp', 8, 1.1], ['puff', 1, 2]],
        [['wisp', 8, 1.0], ['puff', 2, 2]],
        [['wisp', 10, 0.9], ['puff', 3, 2]],
        [['wisp', 10, 0.9], ['puff', 4, 1.8]],
        [['wisp', 12, 0.8], ['puff', 5, 1.8]],
        [['wisp', 12, 0.8], ['puff', 6, 1.6]]] },
    { n: 3, name: 'Armored Crawlers', sub: 'Shells that shrug off hits', towers: ['harpoon', 'net', 'mortar'], lens: false, tides: 'LLLLLL', shells: 130, hpGrow: 0.13, bonus: 1.0, cmul: 3,
      newTower: 'mortar', newEnemy: 'crawler',
      reward: { kind: 'lens' },
      waves: [null,
        [['wisp', 8, 1.0], ['crawler', 2, 1.6]],
        [['wisp', 8, 1.0], ['crawler', 3, 1.5], ['puff', 2, 2]],
        [['wisp', 10, 0.9], ['crawler', 4, 1.5], ['puff', 3, 2]],
        [['crawler', 5, 1.4], ['puff', 4, 1.9]],
        [['wisp', 12, 0.8], ['crawler', 6, 1.3], ['puff', 4, 1.8]],
        [['crawler', 8, 1.2], ['puff', 4, 1.8], ['wisp', 8, 0.7]]] },
    { n: 4, name: 'First Tide', sub: 'The sea lane opens', towers: ['harpoon', 'net', 'mortar'], lens: true, tides: 'LLLHHHH', shells: 130, hpGrow: 0.14, bonus: 1.0, cmul: 1.3,
      newTower: null, newEnemy: null, newFeature: 'lens',
      reward: { kind: 'tower', id: 'lamppost' },
      waves: [null,
        [['wisp', 10, 1.0], ['crawler', 2, 1.6]],
        [['wisp', 10, 0.9], ['puff', 3, 2]],
        [['wisp', 12, 0.8], ['crawler', 4, 1.4], ['puff', 2, 2]],
        [['wisp', 12, 0.8], ['crawler', 4, 1.4]],
        [['puff', 6, 1.6], ['wisp', 10, 0.7]],
        [['crawler', 8, 1.2], ['puff', 4, 1.8]],
        [['wisp', 14, 0.6], ['puff', 5, 1.7], ['snuffer', 2, 1.6]]] },
    { n: 5, name: 'Snuffers in the Dark', sub: 'Fog you cannot see', towers: ['harpoon', 'net', 'mortar', 'lamppost'], lens: true, tides: 'LLLHHLL', shells: 140, hpGrow: 0, hpGrow2: 0.0936, bonus: 1.0, cmul: 2.0, wm: [1, 1, 0.81, 0.5, 0.45, 1, 1],
      newTower: 'lamppost', newEnemy: 'snuffer',
      reward: { kind: 'tower', id: 'bell' },
      waves: [null,
        [['wisp', 8, 1.0], ['snuffer', 1, 2]],
        [['wisp', 10, 0.9], ['snuffer', 2, 1.6], ['puff', 2, 2]],
        [['crawler', 5, 1.3], ['snuffer', 3, 1.4]],
        [['wisp', 12, 0.8], ['snuffer', 3, 1.4], ['puff', 3, 1.9]],
        [['crawler', 6, 1.2], ['snuffer', 4, 1.3], ['puff', 3, 1.9]],
        [['wisp', 14, 0.6], ['snuffer', 5, 1.2], ['crawler', 4, 1.3]],
        [['puff', 6, 1.5], ['snuffer', 6, 1.1], ['crawler', 6, 1.1]]] },
    { n: 6, name: 'Drifters', sub: 'Pop one, get two', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell'], lens: true, tides: 'LLLHHHLL', shells: 150, hpGrow: 0.09, hpGrow2: 0.0346, bonus: 1.0, cmul: 0.6, wm: [1, 1, 1, 0.45, 0.45, 0.45, 1, 1],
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
    { n: 7, name: 'Busy Harbor', sub: 'A bit of everything', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'], lens: true, tides: 'LLHHHLLL', shells: 160, hpGrow: 0.05, hpGrow2: 0.0717, bonus: 1.0, cmul: 0.9, wm: [1, 1, 0.45, 0.49, 0.45, 0.9, 1, 1],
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
    { n: 9, name: 'Shellbacks', sub: 'Shells that laugh at slows', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp'], lens: true, tides: 'LLHHHLLHH', shells: 170, hpGrow: 0.1, hpGrow2: 0.034, bonus: 1.0, cmul: 0.55, wm: [1, 1, 0.45, 0.76, 0.45, 0.81, 1, 1, 1],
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
    { n: 10, name: 'Spring Tide', sub: 'The tide turns every 2 waves', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'], lens: true, tides: 'LLHHLLHHH', shells: 170, hpGrow: 0.08, hpGrow2: 0.047, bonus: 1.0, cmul: 1.0, wm: [0.45, 0.63, 0.45, 0.45, 0.91, 1, 1, 1, 1],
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
    { n: 11, name: 'Everything at Once', sub: 'Every kind of fog, one night', towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn', 'tidemill', 'kelp', 'crabpot'], lens: true, tides: 'LLHHHLLLHH', shells: 180, hpGrow: 0.08, hpGrow2: 0.0307, bonus: 1.0, cmul: 0.55, wm: [1, 1, 0.45, 0.82, 0.74, 1, 1, 1, 1, 1],
      newTower: null, newEnemy: null,
      reward: { kind: 'pearls', n: 40 },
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
    { n: 12, name: 'The Long Night', sub: 'Fifteen waves. The whole harbor', towers: ALL_TOWERS.slice(), lens: true, tides: null, shells: 130, hpGrow: 0.21, bonus: 1.0,
      newTower: null, newEnemy: null, total: 15, classic: true,
      reward: { kind: 'storm' } }
  ];
  // ---- Nights 13-28: two more coasts (Kelp Cove 13-20, Ice Pier 21-28), eight nights each, every tower and the Lens open from the start.
  // Waves are built from a short table per night: [enemy, base count, gap]; counts ramp up through the night.
  var BASE = { wisp: [12, 0.6], puff: [5, 1.6], crawler: [8, 1.1], snuffer: [6, 1.1], drifter: [6, 1.2], shellback: [4, 1.5] };
  function genWaves(mix, total, boss) {
    var out = [null], i, g, groups, k, t, b, cnt;
    for (i = 1; i <= total; i++) {
      groups = [];
      var ngroups = i <= 2 ? 2 : 3;
      for (g = 0; g < ngroups; g++) {
        t = mix[(i + g * 2 + (i > 4 ? 1 : 0)) % mix.length]; b = BASE[t];
        cnt = Math.max(2, Math.round(b[0] * (0.45 + 0.085 * i) * (g === 0 ? 1 : 0.8)));
        groups.push([t, cnt, Math.max(0.35, +(b[1] * (1.15 - 0.03 * i)).toFixed(2))]);
      }
      if (boss && i === total) groups.unshift(['fogwhale', 1, 1]);
      out.push(groups);
    }
    return out;
  }
  var NEW_NIGHTS = [
    // [n, map, name, sub, tides, mix, boss, cmul, hpGrow, hpGrow2, shells, reward pearls]
    [13, 'kelp', 'Low Tide Landing', 'Kelp Cove: a new coast, a new lighthouse', 'LLLLLLL', ['wisp', 'puff', 'crawler'], false, 0.95, 0.10, 0.02, 160, 30],
    [14, 'kelp', 'Two Doors', 'The lanes swap sides every two waves', 'LLHHLLHH', ['wisp', 'crawler', 'puff', 'drifter'], false, 0.8, 0.10, 0.025, 160, 30],
    [15, 'kelp', 'Deep Shallows', 'Long high tides: use the water', 'LLHHHHHH', ['puff', 'drifter', 'wisp', 'shellback'], false, 0.8, 0.10, 0.025, 165, 30],
    [16, 'kelp', 'Lights Out', 'Snuffers everywhere', 'LHLHLHLH', ['snuffer', 'wisp', 'crawler', 'drifter'], false, 1.0, 0.10, 0.025, 165, 30],
    [17, 'kelp', 'Shell Garden', 'Shellbacks in the kelp', 'LLHHLLHH', ['shellback', 'puff', 'snuffer', 'crawler'], false, 0.95, 0.10, 0.03, 170, 30],
    [18, 'kelp', 'Drift and Pop', 'Everything splits', 'LLLHHHLLHH', ['drifter', 'wisp', 'shellback', 'puff'], false, 0.75, 0.10, 0.03, 170, 30],
    [19, 'kelp', 'Fog Bank', 'A little of everything, a lot of it', 'LHHLLHHLLH', ['crawler', 'snuffer', 'shellback', 'drifter', 'puff'], false, 0.7, 0.10, 0.03, 175, 30],
    [20, 'kelp', 'The Cove Whale', 'The giant comes up the cove', 'LLHHLLHHLL', ['shellback', 'drifter', 'snuffer', 'puff'], true, 0.65, 0.10, 0.03, 180, 40],
    [21, 'ice', 'First Frost', 'Ice Pier: ice you can build on, until it thaws', 'LLLLLLL', ['wisp', 'puff', 'crawler'], false, 0.8, 0.10, 0.02, 160, 30],
    [22, 'ice', 'The Thaw', 'High tide melts the pier', 'LLLHHHLL', ['wisp', 'crawler', 'puff', 'drifter'], false, 0.8, 0.10, 0.025, 160, 30],
    [23, 'ice', 'Cracking Pier', 'Waves of shells on thin ice', 'LHLHLHLH', ['shellback', 'wisp', 'puff', 'crawler'], false, 0.8, 0.10, 0.025, 165, 30],
    [24, 'ice', 'White Out', 'Snuffers in a blizzard', 'LLHHLLHH', ['snuffer', 'drifter', 'wisp', 'crawler'], false, 0.65, 0.10, 0.025, 165, 30],
    [25, 'ice', 'Floes', 'Fog slides in bunches', 'LLHHHLLHH', ['puff', 'drifter', 'shellback', 'wisp'], false, 0.75, 0.10, 0.03, 170, 30],
    [26, 'ice', 'Deep Freeze', 'Long lows, sudden floods', 'LLLLHHHHH', ['crawler', 'shellback', 'snuffer', 'puff'], false, 0.95, 0.10, 0.03, 170, 30],
    [27, 'ice', 'Midnight Pier', 'Every kind of fog on the ice', 'LHHLLHHLLH', ['drifter', 'snuffer', 'shellback', 'crawler', 'wisp'], false, 0.55, 0.10, 0.03, 175, 30],
    [28, 'ice', 'The Frozen Whale', 'The last giant of the coast', 'LLHHLLHHLLHH', ['shellback', 'snuffer', 'drifter', 'crawler', 'puff'], true, 0.65, 0.10, 0.03, 180, 60]
  ];
  NEW_NIGHTS.forEach(function (d) {
    var total = d[4].length;
    NIGHTS[d[0]] = {
      n: d[0], name: d[2], sub: d[3], map: d[1], towers: ALL_TOWERS.slice(), lens: true, tides: d[4], shells: d[10], hpGrow: d[8], hpGrow2: d[9], bonus: 1.0, cmul: d[7],
      newTower: null, newEnemy: null, reward: { kind: 'pearls', n: d[11] }, waves: genWaves(d[5], total, d[6])
    };
  });
  // ---- Endless Long Night: after the campaign, waves keep coming and keep growing. Score = waves cleared. ----
  var ENDLESS = { n: 0, name: 'Endless Long Night', sub: 'How long can the harbor hold?', towers: ALL_TOWERS.slice(), lens: true, cycle: 'LLLHHH', tides: null, shells: 170,
    hpGrow: 0.12, hpGrow2: 0.008, bonus: 1.0, cmul: 1, newTower: null, newEnemy: null, total: 9999, endless: true, waves: [null] };
  function endlessWave(G, w) {
    var rng = mulberry((G.seed ^ Math.imul(w, 7919)) >>> 0), pool = ['wisp', 'puff'], groups = [], i, t, b, cnt, n = w > 12 ? 4 : 3;
    if (w >= 3) pool.push('crawler'); if (w >= 4) pool.push('snuffer'); if (w >= 6) pool.push('drifter'); if (w >= 8) pool.push('shellback');
    for (i = 0; i < n; i++) {
      t = pool[Math.floor(rng() * pool.length)]; b = BASE[t];
      cnt = Math.min(60, Math.max(2, Math.round(b[0] * (0.45 + 0.08 * w) * (i === 0 ? 0.95 : 0.7))));
      groups.push([t, cnt, Math.max(0.3, +(b[1] * (1.1 - 0.015 * Math.min(w, 40))).toFixed(2))]);
    }
    if (w % 10 === 0) groups.unshift(['fogwhale', 1 + Math.floor(w / 25), 1]);
    return groups;
  }

  // Star 3 on each night is a challenge (shown on the night card before play). Star 1 = win, star 2 = lose at most 2 lives.
  // kinds: maxTowers (builds in total), noTower (never build a type), noBeam, noOverheat, flawless (lose no lives)
  var CHALLENGES = [null,
    { kind: 'maxTowers', n: 5 }, { kind: 'maxTowers', n: 6 }, { kind: 'maxTowers', n: 7 }, { kind: 'noTower', type: 'mortar' },
    { kind: 'maxTowers', n: 7 }, { kind: 'noTower', type: 'net' }, { kind: 'maxTowers', n: 8 }, { kind: 'noTower', type: 'mortar' },
    { kind: 'noOverheat' }, { kind: 'flawless' }, { kind: 'maxTowers', n: 9 }, { kind: 'flawless' },
    // Kelp Cove, Ice Pier
    { kind: 'maxTowers', n: 8 }, { kind: 'noTower', type: 'mortar' }, { kind: 'maxTowers', n: 9 }, { kind: 'noOverheat' }, { kind: 'noTower', type: 'net' }, { kind: 'maxTowers', n: 9 }, { kind: 'noTower', type: 'foghorn' }, { kind: 'flawless' },
    { kind: 'maxTowers', n: 8 }, { kind: 'noTower', type: 'net' }, { kind: 'maxTowers', n: 9 }, { kind: 'noOverheat' }, { kind: 'noTower', type: 'mortar' }, { kind: 'maxTowers', n: 10 }, { kind: 'noTower', type: 'tidemill' }, { kind: 'flawless' }];
  NIGHTS.forEach(function (nt, i) { if (nt) nt.challenge = CHALLENGES[i]; });
  function challengeText(n) {
    var c = NIGHTS[n] && NIGHTS[n].challenge; if (!c) return '';
    switch (c.kind) {
      case 'maxTowers': return 'Win with ' + c.n + ' towers built or fewer';
      case 'noTower': return 'Win without building a ' + TOWER_DEFS[c.type].name;
      case 'noBeam': return 'Win without using the beam';
      case 'noOverheat': return 'Win without overheating the beam';
      case 'flawless': return 'Win without losing a life';
    }
    return '';
  }
  function challengeMet(G) {
    var c = G.nightDef && G.nightDef.challenge, st = G.st; if (!c || !st) return false;
    switch (c.kind) {
      case 'maxTowers': return st.built <= c.n;
      case 'noTower': return !st.types[c.type];
      case 'noBeam': return !st.beam;
      case 'noOverheat': return st.over === 0;
      case 'flawless': return G.lives >= st.lives0;
    }
    return false;
  }
  NIGHTS.forEach(function (nt) { if (nt) nt.total = nt.total || (nt.waves.length - 1); });

  var DAILY_RULES = [
    { id: 'spring', name: 'Spring Tide', desc: 'Tide turns every 2 waves' },
    { id: 'thick', name: 'Thick Fog', desc: 'Extra snuffers from wave 3' },
    { id: 'swift', name: 'Swift Fog', desc: 'Enemies 20% faster' },
    { id: 'lean', name: 'Lean Harvest', desc: 'Start with 75% shells' },
    { id: 'bounty', name: 'Bountiful Sea', desc: '+30% rewards, towers cost 20% more' },
    { id: 'bright', name: 'Bright Beam', desc: 'Beam cools twice as fast' },
    { id: 'heavy', name: 'Heavy Fog', desc: 'Enemies have 25% more HP' },
    { id: 'calm', name: 'Calm Night', desc: '+50% wave bonus' }
  ];

  var UPGRADES = {
    chapel: { name: 'Chapel', cost: 25, desc: 'Bell Buoys cost 20% less' },
    netloft: { name: 'Net Loft', cost: 15, desc: '+30 starting shells' },
    lamp: { name: 'Lamplighters', cost: 20, desc: 'Beam cools 35% faster' },
    seawall: { name: 'Sea Wall', cost: 20, desc: '+5 starting lives' },
    shipwright: { name: 'Shipwright', cost: 30, desc: 'Dock and rock towers +15% range' },
    // tier 2 opens once three tier-1 buildings are rebuilt, tier 3 once three tier-2 buildings are
    harbormaster: { tier: 2, name: 'Harbor Master', cost: 40, desc: 'Selling a tower returns 80% (was 70%)' },
    granary: { tier: 2, name: 'Granary', cost: 45, desc: 'Wave-clear bonus +15%' },
    ropewalk: { tier: 2, name: 'Rope Walk', cost: 50, desc: 'Tower upgrades cost 8% less' },
    tideclock: { tier: 2, name: 'Tide Clock', cost: 55, desc: 'Tide Mills pay 20% more' },
    lensmaker: { tier: 2, name: 'Lens Maker', cost: 60, desc: 'Lighthouse Lens costs 10% less' },
    shellmarket: { tier: 3, name: 'Shell Market', cost: 90, desc: 'Towers cost 5% less' },
    keepershall: { tier: 3, name: 'Keeper\'s Hall', cost: 100, desc: '+3 starting lives' },
    annex: { tier: 3, name: 'Lamp Annex', cost: 110, desc: 'The beam heats 10% slower' },
    greathall: { tier: 3, name: 'Great Hall', cost: 120, desc: '+40 starting shells' },
    lookout: { tier: 3, name: 'Lookout Tower', cost: 140, desc: 'All towers +4% range' }
  };
  var VILLAGE_ORDER = ['chapel', 'netloft', 'lamp', 'seawall', 'shipwright', 'harbormaster', 'granary', 'ropewalk', 'tideclock', 'lensmaker', 'shellmarket', 'keepershall', 'annex', 'greathall', 'lookout'];

  // Lighthouse Lens tiers, bought in order with shells (cost x G.costMul)
  var LENS = [
    { name: 'Lens I', cost: 90, dps: 12, half: 13, cool: 1.4, desc: 'Beam 12 hp/s, cools 40% faster' },
    { name: 'Clockwork Keeper', cost: 160, dps: 12, half: 16, cool: 1.4, auto: true, autoPower: 0.6, desc: 'Wider cone (16 deg) and an auto beam when you let go: hunts the lead and hidden fog at 60% power' },
    { name: 'Master Lens', cost: 300, dps: 16, half: 19, cool: 1.4, auto: true, autoPower: 0.8, desc: 'Cone 19 deg, beam 16 hp/s, auto beam at 80% power' }
  ];
  var BEAM_BASE = { dps: 8, half: 13 };
  // Storm Tide: fog HP multiplier starts at base and climbs per wave after STORM.from; fog moves a little faster
  var STORM = { base: 1.0, from: 11, perWave: 0.24, speed: 1.04, lives: 15 };
  var EARLY_BONUS = 10; // extra wave-clear shells on waves 1-5 so a first build can keep up
  var FLUFFY_HARPOON = 0.65, NIMBLE_SPLASH = 0.5; // non-piercing harpoon vs puffs; mortar shell splash vs wisps
  var SPLASH_FALLOFF = 0.4; // mortar blasts hit the edge of the circle at 60% damage
  var FOG_SPEED = 1.1; // all fog moves 10% faster than the ENEMY_DEFS speeds (shorter waves, less dead time)
  var AUTO_STOP = 0.9, AUTO_RESUME = 0.3, HIDDEN_REVEAL = 3;

  function dailyInfo(dateStr) {
    var rng = mulberry(hashStr('lantern-' + dateStr));
    var pool = DAILY_RULES.map(function (r) { return r.id; });
    var picks = [];
    for (var k = 0; k < 2; k++) picks.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return { date: dateStr, seed: hashStr('lc-' + dateStr), rules: picks };
  }
  // Weekly Tide: one seeded run per week (Monday 00:00 UTC), on a map picked by the seed, with three fixed rules.
  function weekStart(ms) { var d = new Date(ms), day = (d.getUTCDay() + 6) % 7; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)); return d.toISOString().slice(0, 10); }
  function weeklyInfo(ws) {
    var rng = mulberry(hashStr('lantern-week-' + ws)), pool = DAILY_RULES.map(function (r) { return r.id; }), picks = [], k;
    for (k = 0; k < 3; k++) picks.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    var ids = ['harbor', 'kelp', 'ice'];
    return { date: ws, seed: hashStr('lc-week-' + ws), rules: picks, map: ids[Math.floor(rng() * ids.length)], weekly: true };
  }
  function ruleName(id) { for (var i = 0; i < DAILY_RULES.length; i++) if (DAILY_RULES[i].id === id) return DAILY_RULES[i].name; return id; }

  function buildWaves(daily, night) {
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
    var rng = daily ? mulberry(daily.seed ^ 0x9e3779b9) : null;
    var thick = daily && daily.rules.indexOf('thick') >= 0;
    var swaps = { wisp: 'crawler', crawler: 'puff', puff: 'wisp' };
    for (i = 1; i <= TOTAL_WAVES; i++) {
      var groups = WAVES[i].map(function (g) { return g.slice(); });
      var gapScale = Math.max(0.45, 1 - 0.05 * (i - 1));
      for (j = 0; j < groups.length; j++) {
        if (groups[j][0] !== 'fogwhale') groups[j][2] = groups[j][2] * gapScale;
        if (groups[j][0] !== 'fogwhale' && i >= 5) groups[j][1] = Math.round(groups[j][1] * (1 + 0.11 * (groups[j][0] === 'snuffer' ? 0.5 : 1) * (i - 4)));
      }
      if (daily) {
        for (j = 0; j < groups.length; j++) {
          if (groups[j][0] === 'fogwhale') continue;
          groups[j][1] = Math.max(1, Math.round(groups[j][1] * (0.8 + rng() * 0.4)));
        }
        if (rng() < 0.3 && groups.length > 1) {
          var gi = Math.floor(rng() * groups.length), gt = groups[gi][0];
          if (swaps[gt]) { groups[gi][0] = swaps[gt]; if (swaps[gt] === 'puff') groups[gi][1] = Math.ceil(groups[gi][1] * 0.6); }
        }
        if (thick && i >= 3) groups.splice(Math.floor(groups.length / 2), 0, ['snuffer', 3 + Math.floor(i / 4), 1.1]);
      }
      out.push(groups);
    }
    return out;
  }

  function tideFor(G, w) {
    if (G.nightDef && G.nightDef.cycle) return G.nightDef.cycle.charAt((w - 1) % G.nightDef.cycle.length) === 'H' ? 'high' : 'low';
    if (G.nightDef && G.nightDef.tides) return G.nightDef.tides.charAt(Math.min(w, G.nightDef.tides.length) - 1) === 'H' ? 'high' : 'low';
    if (G.rules.spring) return (Math.floor((w - 1) / 2) % 2) ? 'high' : 'low';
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

  // ---- game creation ----
  // Per-night difficulty (P2.6): Calm helps players who are stuck (no extra stars), Stormy is for players who want pressure mid-campaign (+25% pearls).
  var DIFF_HP = { calm: 0.8, normal: 1, stormy: 1.25 }, DIFF_SPEED = { calm: 0.92, normal: 1, stormy: 1.07 };
  function newGame(opts) {
    opts = opts || {};
    var meta = opts.meta || {};
    var daily = opts.daily || null;
    var rules = {};
    if (daily) daily.rules.forEach(function (r) { rules[r] = true; });
    var nightDef = opts.endless ? ENDLESS : opts.night ? NIGHTS[opts.night] : null;
    var diff = nightDef && nightDef.n && !daily && !opts.endless && DIFF_HP[opts.diff] ? opts.diff : 'normal';
    var mapDef = useMap(nightDef && nightDef.map || opts.map || (opts.daily && opts.daily.map) || 'harbor');
    var towerSet = opts.towers || (nightDef ? nightDef.towers : CLASSIC_TOWERS.concat(daily ? ['bell'] : []));
    var G = {
      seed: opts.seed || 1, map: mapDef.id, t: 0, rules: rules, daily: daily, meta: meta,
      night: nightDef ? nightDef.n : 0, nightDef: nightDef, endless: !!(nightDef && nightDef.endless), total: nightDef ? nightDef.total : TOTAL_WAVES,
      towerSet: towerSet.slice(), lensOK: nightDef ? !!nightDef.lens : true, hpGrow: nightDef ? nightDef.hpGrow : 0.21, hpGrow2: nightDef && nightDef.hpGrow2 || 0,
      spawnQ: [], millIncome: 0,
      tutorial: !!opts.tutorial,
      phase: 'prep', // prep | wave | victory | defeat
      wave: 0, tide: 'low', tideAnim: 0, // tideAnim 0 = dry, 1 = flooded
      storm: !!opts.storm && !daily, lens: 0,
      lives: (opts.storm && !daily ? STORM.lives : 20) + (meta.seawall ? 5 : 0) + (meta.keepershall ? 3 : 0),
      shells: Math.round(((nightDef ? nightDef.shells : 130) + (meta.netloft ? 30 : 0) + (meta.greathall ? 40 : 0)) * (rules.lean ? 0.75 : 1)),
      costMul: rules.bounty ? 1.2 : 1, rewardMul: rules.bounty ? 1.3 : 1,
      diff: diff, // night difficulty: calm | normal | stormy
      hpMul: (rules.heavy ? 1.25 : 1) * (daily ? 1.15 : 1) * DIFF_HP[diff], speedMul: FOG_SPEED * (rules.swift ? 1.2 : 1) * (opts.storm && !daily ? STORM.speed : 1) * DIFF_SPEED[diff],
      towers: [], grid: [], enemies: [], projs: [], queue: [], ev: [],
      nextId: 1, countdown: 0, countdownOn: false, countdownHold: false,
      beam: { want: false, on: false, auto: false, autoOn: true, angle: -Math.PI / 2, heat: 0, over: false },
      waves: buildWaves(daily, nightDef && nightDef.classic ? null : nightDef), snaps: [], rewound: false, wavesCleared: 0,
      leaks: 0, kills: 0, lampLit: LAMPS.map(function () { return true; }),
      clearedFlags: [], noEvents: !!opts.noEvents, waveT: 0,
      shake: 0, seen: {}
    };
    G.st = { lives0: G.lives, built: 0, types: {}, upgrades: 0, beam: false, over: 0 }; // per-run counters for stars and challenges
    for (var r = 0; r < ROWS; r++) { G.grid.push(new Array(COLS).fill(null)); }
    G.tide = tideFor(G, 1);
    G.tideAnim = G.tide === 'high' ? 1 : 0;
    return G;
  }

  function ev(G, o) { if (!G.noEvents) { if (G.ev.length > 600) G.ev.length = 0; G.ev.push(o); } }

  // ---- queries ----
  function hasTower(G, type) { return G.towerSet.indexOf(type) >= 0; }
  function towerCost(G, type) { return Math.round(TOWER_DEFS[type].cost * G.costMul * (type === 'bell' && G.meta.chapel ? 0.8 : 1) * (G.meta.shellmarket ? 0.95 : 1)); }
  function lvl(t) { var d = TOWER_DEFS[t.type]; return t.level === 2 && t.branch === 1 && d.alt ? d.alt : d.levels[t.level]; }
  function upgradeCost(G, t) {
    if (t.level >= 2) return null;
    return Math.round(TOWER_DEFS[t.type].levels[t.level + 1].cost * G.costMul * (t.type === 'bell' && G.meta.chapel ? 0.8 : 1) * (G.meta.ropewalk ? 0.92 : 1) * (G.meta.shellmarket ? 0.95 : 1));
  }
  function sellValue(t) { return Math.floor(t.spent * (t.sellPct || 0.7)); }
  function towerRange(G, t) {
    var r = lvl(t).range;
    if (G.meta.shipwright) { var ch = terrain(t.c, t.r); if (ch === 'K' || ch === 'R') r *= 1.15; }
    if (G.meta.lookout) r *= 1.04;
    return r;
  }
  // Sand towers are waterlogged at high tide: they still fire, 40% slower.
  function isWaterlogged(G, t) { return G.tide === 'high' && terrain(t.c, t.r) === 'S'; }
  function lensCost(G) { return G.lens >= LENS.length ? null : Math.round(LENS[G.lens].cost * G.costMul * (G.meta.lensmaker ? 0.9 : 1)); }
  function buyLens(G) {
    var c = lensCost(G);
    if (!G.lensOK || c === null || G.shells < c) return false;
    G.shells -= c; G.lens++;
    ev(G, { k: 'lens', n: G.lens });
    return true;
  }
  // current beam numbers: dps (hp/s), half cone (degrees), cooling multiplier, auto flag
  function beamStats(G) {
    var n = G.lens | 0;
    if (!n) return { dps: BEAM_BASE.dps, half: BEAM_BASE.half, cool: 1, auto: false, autoPower: 0 };
    var L = LENS[n - 1];
    return { dps: L.dps, half: L.half, cool: L.cool, auto: !!L.auto, autoPower: L.autoPower || 0.6 };
  }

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
        if (ch === 'S') { if (G.tide === 'high') return { ok: false, reason: 'flooded' }; }
        else if (ch !== 'R' && ch !== 'K' && ch !== 'G') return { ok: false, reason: 'terrain' };
      }
    }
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
    if (G.meta.harbormaster) t.sellPct = 0.8;
    G.towers.push(t); G.grid[r][c] = t;
    G.st.built++; G.st.types[type] = (G.st.types[type] || 0) + 1;
    ev(G, { k: 'place', t: t });
    return t;
  }
  // The last upgrade is a choice of two: branch 0 (the original level 3) or 1 (the alternative in TOWER_DEFS[type].alt)
  function upgrade(G, t, branch) {
    var cost = upgradeCost(G, t);
    if (cost === null || G.shells < cost) return false;
    if (t.level === 1) { t.branch = branch === 1 ? 1 : 0; G.st.branches = G.st.branches || {}; var bk = t.type + t.branch; G.st.branches[bk] = (G.st.branches[bk] || 0) + 1; }
    G.shells -= cost; t.spent += cost; t.level++; t.flash = 1; G.st.upgrades++;
    ev(G, { k: 'upgrade', t: t });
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

  // ---- waves ----
  function snapshot(G, w) {
    return {
      wave: w, shells: G.shells, lives: G.lives, tide: G.tide, wavesCleared: G.wavesCleared, lens: G.lens,
      towers: G.towers.map(function (t) { return { type: t.type, c: t.c, r: t.r, level: t.level, spent: t.spent }; })
    };
  }
  function startWave(G) {
    if (G.phase !== 'prep') return false;
    var w = G.wave + 1;
    if (w > G.total) return false;
    if (G.countdownOn && G.countdown > 0) G.shells += Math.floor(G.countdown);
    G.countdownOn = false; G.countdown = 0;
    G.snaps[w] = snapshot(G, w);
    G.wave = w; G.phase = 'wave'; G.waveT = 0;
    // build spawn queue
    var q = [], tm = 0, groups = G.waves[w] || (G.endless ? (G.waves[w] = endlessWave(G, w)) : null);
    groups.forEach(function (g) {
      for (var i = 0; i < g[1]; i++) { q.push({ t: tm, type: g[0] }); if (i < g[1] - 1) tm += g[2]; }
      tm += (g[0] === 'fogwhale' ? 3 : 1.5);
    });
    G.queue = q;
    ev(G, { k: 'wave', w: w });
    return true;
  }

  function hpScale(G) {
    return (1 + G.hpGrow * (G.wave - 1) + G.hpGrow2 * (G.wave - 1) * (G.wave - 1)) * G.hpMul * (G.storm ? STORM.base + STORM.perWave * Math.max(0, G.wave - STORM.from) : 1);
  }
  function mkEnemy(G, type, route, s0) {
    var d = ENEMY_DEFS[type], sc = hpScale(G), hp;
    if (d.boss && G.hpGrow2) sc = 1 + (sc - 1) * 0.5; // campaign nights: late waves get tough fog, but the giant only half as much
    hp = d.hp * sc;
    var e = {
      id: G.nextId++, type: type, d: d, hp: hp, maxhp: hp, s: s0 || 0, route: route, R: ROUTE[route],
      x: 0, y: 0, dx: 0, dy: 1, slowF: 1, slowT: 0, stun: 0, snare: 0, snareImm: 0, pushes: 0, beamSlow: false, revealUntil: 0,
      flash: 0, hidden: !!d.hidden, ph: (G.nextId * 1.7) % 6.28, dead: false, speedMul: 1,
      shell: d.shell ? d.shell * sc : 0, maxshell: d.shell ? d.shell * sc : 0
    };
    pointAt(e.R, e.s, e);
    G.enemies.push(e);
    return e;
  }
  function spawn(G, type) {
    var d = ENEMY_DEFS[type];
    var e = mkEnemy(G, type, G.tide === 'high' ? 'high' : 'low', 0);
    if (!G.seen[type]) { G.seen[type] = true; ev(G, { k: 'first', type: type }); }
    // Night 1 tutorial: the first Wisp is sturdy and quick enough to slip past the Harpoons, so the player reaches for the beam in wave 1
    if (G.tutorial && G.night === 1 && G.wave === 1 && !G.slipper) { G.slipper = true; e.hp = e.maxhp = e.hp * 5; e.speedMul = 1.25; e.slipper = true; }
    if (d.boss) { G.shake = Math.max(G.shake, 0.6); ev(G, { k: 'boss' }); }
    return e;
  }
  function flushSpawns(G) {
    for (var i = 0; i < G.spawnQ.length; i++) {
      var q = G.spawnQ[i];
      for (var k = 0; k < q.n; k++) {
        var off = (k - (q.n - 1) / 2) * 0.3;
        mkEnemy(G, q.type, q.route, Math.max(0, Math.min(ROUTE[q.route].len - 0.05, q.s + off)));
      }
      ev(G, { k: 'split', x: q.x, y: q.y });
    }
    G.spawnQ.length = 0;
  }

  function isTargetable(G, e) { return !e.hidden || e.revealUntil > G.t; }

  // crack: Mortar blasts and Crab Pots break Shellback shells at double
  function damage(G, e, amt, ignoreArmor, crack) {
    if (e.dead) return;
    var a = ignoreArmor ? 0 : e.d.armor;
    var dmg = Math.max(1, amt - a);
    if (e.snare > 0) dmg *= 1.25; // kelp squeezes: snared fog takes 25% more
    if (e.shell > 0) {
      var m = crack ? 2 : 1, ab = dmg * m;
      e.flash = 1;
      if (ab <= e.shell) { e.shell -= ab; return; }
      dmg = (ab - e.shell) / m; e.shell = 0;
      ev(G, { k: 'crack', x: e.x, y: e.y });
    }
    e.hp -= dmg; e.flash = 1;
    if (e.hp <= 0) killEnemy(G, e);
  }
  // exact damage over time (the beam): no armor, no minimum hit, independent of the step size
  function rawDamage(G, e, amt) {
    if (e.dead) return;
    if (e.shell > 0) {
      if (amt <= e.shell) { e.shell -= amt; return; }
      amt -= e.shell; e.shell = 0; ev(G, { k: 'crack', x: e.x, y: e.y });
    }
    e.hp -= amt;
    if (e.hp <= 0) killEnemy(G, e);
  }
  function killEnemy(G, e) {
    if (e.dead) return;
    e.dead = true;
    var rw = Math.round(e.d.reward * G.rewardMul * (G.wave >= 8 ? 0.45 : 1));
    G.shells += rw; G.kills++;
    if (e.d.splits) G.spawnQ.push({ type: 'wisp', n: e.d.splits, route: e.route, s: e.s, x: e.x, y: e.y });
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

  function beamUpdate(G, dt) {
    var b = G.beam, bs = beamStats(G);
    var cool = 0.4 * (G.meta.lamp ? 1.35 : 1) * (G.rules.bright ? 2 : 1) * bs.cool;
    var live = G.phase !== 'victory' && G.phase !== 'defeat';
    var manual = b.want && !b.over && live, auto = false, power = 1;
    if (!manual && bs.auto && live && !b.over) {
      // never hard-overheats: stop at 0.9 heat, resume at 0.3
      if (b.heat >= AUTO_STOP) b.autoOn = false; else if (b.heat <= AUTO_RESUME) b.autoOn = true;
      var tg = b.want ? null : autoTarget(G);
      if (tg && !b.want) {
        var want = Math.atan2(tg.y - LAMP_POS.y, tg.x - LAMP_POS.x), diff = want - b.angle;
        while (diff > Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;
        var mx = 5 * dt;
        b.angle += Math.abs(diff) <= mx ? diff : (diff > 0 ? mx : -mx);
        auto = b.autoOn; power = bs.autoPower;
      }
    }
    var active = manual || auto;
    if (manual) G.st.beam = true;
    if (active) {
      b.heat += 0.25 * (G.meta.annex ? 0.9 : 1) * dt;
      if (b.heat >= 1) { b.heat = 1; b.over = true; active = false; auto = false; G.st.over++; ev(G, { k: 'overheat' }); }
    } else {
      b.heat = Math.max(0, b.heat - cool * dt);
      if (b.over && b.heat <= 0) { b.over = false; }
    }
    b.on = active; b.auto = active && auto;
    var i, e;
    for (i = 0; i < G.enemies.length; i++) G.enemies[i].beamSlow = false;
    if (!active) return;
    var ca = Math.cos(b.angle), sa = Math.sin(b.angle), half = bs.half * Math.PI / 180;
    for (i = 0; i < G.enemies.length; i++) {
      e = G.enemies[i];
      if (e.dead) continue;
      var dx = e.x - LAMP_POS.x, dy = e.y - LAMP_POS.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d > 14 || d < 0.01) continue;
      var cosA = (dx * ca + dy * sa) / d;
      // widen slightly by enemy radius
      var ang = Math.acos(Math.min(1, cosA));
      var halfW = half + Math.atan2(e.d.r, d);
      if (ang <= halfW) {
        e.beamSlow = true; e.revealUntil = Math.max(e.revealUntil, G.t + HIDDEN_REVEAL);
        rawDamage(G, e, bs.dps * power * dt);
      }
    }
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

  // Lamp Posts: the 8 neighbors fire faster (best lamp wins, no stacking) and hidden fog near a lamp is lit up
  function lampUpdate(G) {
    var i, j, t, u, e, L;
    for (i = 0; i < G.towers.length; i++) G.towers[i].buff = 0;
    for (i = 0; i < G.towers.length; i++) {
      t = G.towers[i];
      if (t.type !== 'lamppost') continue;
      L = lvl(t);
      for (j = 0; j < G.towers.length; j++) {
        u = G.towers[j];
        if (u !== t && u.type !== 'lamppost' && Math.abs(u.c - t.c) <= 1 && Math.abs(u.r - t.r) <= 1 && L.buff > u.buff) u.buff = L.buff;
      }
      for (j = 0; j < G.enemies.length; j++) {
        e = G.enemies[j];
        if (e.hidden && !e.dead && (e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y) <= L.range * L.range) e.revealUntil = Math.max(e.revealUntil, G.t + 0.3);
      }
    }
  }
  function onWater(e) { var ch = terrain(Math.floor(e.x), Math.max(0, Math.min(ROWS - 1, Math.floor(e.y)))); return ch === 'W' || ch === 'D'; }

  function towersUpdate(G, dt) {
    var i, j, t, e, L;
    lampUpdate(G);
    for (i = 0; i < G.towers.length; i++) {
      t = G.towers[i]; L = lvl(t);
      t.flash = Math.max(0, t.flash - dt * 3);
      t.wet = isWaterlogged(G, t);
      var range = towerRange(G, t);
      t.cd -= dt * (t.wet ? 0.6 : 1) * (1 + (t.buff || 0));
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
            if (e.d.boss) applySlow(e, L.bossSlow, 2.0);
            else if (e.pushes < 3) {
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
          kb.snare = L.snare; t.cd = L.recharge; t.fireT = G.t; G.snareN = (G.snareN || 0) + 1; ev(G, { k: 'snare', x: kb.x, y: kb.y, t: t });
          if (L.area) { // the trap closes on the whole bunch standing around the first fog
            for (j = 0; j < G.enemies.length; j++) {
              e = G.enemies[j];
              if (e === kb || e.dead || e.d.boss || e.snare > 0 || e.snareImm > 0) continue;
              if ((e.x - kb.x) * (e.x - kb.x) + (e.y - kb.y) * (e.y - kb.y) <= L.area * L.area) { e.snare = L.snare; G.snareN++; }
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
        ev(G, { k: 'shoot', type: 'harpoon', t: t });
      } else if (t.type === 'net') {
        G.projs.push({ kind: 'net', x: t.x, y: t.y, tid: e.id, tx: e.x, ty: e.y, speed: 9, L: L, ang: t.angle, p: 0 });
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
          splash(G, p.tx, p.ty, p.L.splash, p.L.dmg, 0, 0);
          ev(G, { k: 'burst', x: p.tx, y: p.ty, r: p.L.splash });
          done = true;
        }
      } else {
        for (j = 0; j < G.enemies.length; j++) if (G.enemies[j].id === p.tid) { tgt = G.enemies[j]; break; }
        if (tgt && !tgt.dead) { p.tx = tgt.x; p.ty = tgt.y; }
        var dx = p.tx - p.x, dy = p.ty - p.y, d = Math.sqrt(dx * dx + dy * dy), stp = p.speed * dt;
        p.ang = Math.atan2(dy, dx);
        if (d <= stp + 0.05) {
          if (tgt && !tgt.dead) {
            if (p.kind === 'harpoon') { damage(G, tgt, (!p.pierce && tgt.d.fluffy) ? p.dmg * FLUFFY_HARPOON : p.dmg, p.pierce); ev(G, { k: 'hit', x: tgt.x, y: tgt.y }); }
          }
          if (p.kind === 'net') {
            splash(G, p.tx, p.ty, p.L.splash, p.L.dmg, p.L.slow, p.L.slowT);
            ev(G, { k: 'net', x: p.tx, y: p.ty, r: p.L.splash });
          }
          done = true;
        } else { p.x += dx / d * stp; p.y += dy / d * stp; }
      }
      if (done) { G.projs[i] = G.projs[G.projs.length - 1]; G.projs.pop(); }
    }
  }

  function enemiesUpdate(G, dt) {
    for (var i = G.enemies.length - 1; i >= 0; i--) {
      var e = G.enemies[i];
      if (e.dead) { G.enemies.splice(i, 1); continue; }
      e.flash = Math.max(0, e.flash - dt * 5);
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowF = 1; }
      if (e.snareImm > 0) e.snareImm -= dt;
      if (e.snare > 0) { e.snare -= dt; if (e.snare <= 0) e.snareImm = 1.5; } // freed fog cannot be re-snared at once
      else if (e.stun > 0) { e.stun -= dt; }
      else {
        var sp = e.d.speed * G.speedMul * currentSpeedFactor(e);
        e.s += sp * dt;
      }
      if (e.s >= e.R.len) {
        G.lives -= e.d.lives; G.leaks += e.d.lives; G.shake = Math.max(G.shake, 0.3);
        ev(G, { k: 'leak', x: e.x, y: e.y, n: e.d.lives });
        e.dead = true; G.enemies.splice(i, 1);
        if (G.lives <= 0) { G.lives = 0; G.phase = 'defeat'; ev(G, { k: 'defeat' }); }
        continue;
      }
      pointAt(e.R, e.s, e);
      if (e.type === 'snuffer') {
        for (var k = 0; k < LAMPS.length; k++) {
          var lx = LAMPS[k][0] + 0.5 - e.x, ly = LAMPS[k][1] + 0.5 - e.y;
          if (G.lampLit[k] && lx * lx + ly * ly < 1.2) { G.lampLit[k] = false; ev(G, { k: 'snuff', i: k }); }
        }
      }
    }
  }

  function step(G, dt) {
    if (G.phase === 'victory' || G.phase === 'defeat') return;
    G.t += dt;
    G.shake = Math.max(0, G.shake - dt * 1.5);
    // tide animation
    var target = G.tide === 'high' ? 1 : 0;
    if (G.tideAnim !== target) {
      var dd = dt / 1.5;
      G.tideAnim = target > G.tideAnim ? Math.min(target, G.tideAnim + dd) : Math.max(target, G.tideAnim - dd);
    }
    beamUpdate(G, dt);
    if (G.phase === 'wave') {
      G.waveT += dt;
      while (G.queue.length && G.queue[0].t <= G.waveT) spawn(G, G.queue.shift().type);
    }
    enemiesUpdate(G, dt);
    if (G.phase === 'defeat') return;
    towersUpdate(G, dt);
    projUpdate(G, dt);
    if (G.spawnQ.length) flushSpawns(G);
    // reap dead
    for (var i = G.enemies.length - 1; i >= 0; i--) if (G.enemies[i].dead) G.enemies.splice(i, 1);
    if (G.phase === 'wave' && !G.queue.length && !G.enemies.length) endWave(G);
    else if (G.phase === 'prep' && G.countdownOn && !G.countdownHold) {
      G.countdown -= dt;
      if (G.countdown <= 0) startWave(G);
    }
  }

  function endWave(G) {
    var w = G.wave;
    G.wavesCleared = Math.max(G.wavesCleared, w);
    var bonus = Math.round((20 + w + (w <= 5 ? EARLY_BONUS : w <= 10 ? 6 : 0)) * (G.rules.calm ? 1.5 : 1));
    G.shells += Math.round(bonus * (G.nightDef ? G.nightDef.bonus : 1) * (G.meta.granary ? 1.15 : 1));
    for (var mi = 0; mi < G.towers.length; mi++) {
      var mt = G.towers[mi];
      if (mt.type !== 'tidemill') continue;
      var inc = Math.round(lvl(mt).income * (isWaterlogged(G, mt) && !lvl(mt).dry ? 0.6 : 1) * (G.meta.tideclock ? 1.2 : 1));
      G.shells += inc; G.millIncome += inc;
      ev(G, { k: 'mill', t: mt, v: inc });
    }
    G.projs.length = 0;
    for (var k = 0; k < G.lampLit.length; k++) G.lampLit[k] = true;
    ev(G, { k: 'clear', w: w, bonus: bonus });
    if (w >= G.total) { G.phase = 'victory'; ev(G, { k: 'victory' }); return; }
    G.phase = 'prep';
    var nt = tideFor(G, w + 1);
    if (nt !== G.tide) { G.tide = nt; ev(G, { k: 'tide', tide: nt }); }
    var manual = (w + 1) === 1 || (G.tutorial && w + 1 <= 3);
    G.countdownOn = !manual; G.countdown = COUNTDOWN;
  }

  function setBeam(G, want, angle) {
    G.beam.want = !!want;
    if (angle !== undefined) G.beam.angle = angle;
  }

  // Second Tide: restore the snapshot from the start of wave max(1, N-1)
  function canRewind(G) { return G.phase === 'defeat' && !G.rewound && G.wave >= 1; }
  function rewindTarget(G) { return Math.max(1, G.wave - 1); }
  function rewind(G) {
    if (!canRewind(G)) return false;
    var w = rewindTarget(G), s = G.snaps[w];
    if (!s) return false;
    G.rewound = true;
    for (var r = 0; r < ROWS; r++) G.grid[r].fill(null);
    G.towers = []; G.enemies = []; G.projs = []; G.queue = [];
    s.towers.forEach(function (o) {
      var t = { id: G.nextId++, type: o.type, c: o.c, r: o.r, x: o.c + 0.5, y: o.r + 0.5, level: o.level, spent: o.spent, cd: 0.3, angle: -Math.PI / 2, flash: 0, born: G.t };
      G.towers.push(t); G.grid[o.r][o.c] = t;
    });
    G.shells = s.shells; G.lens = s.lens || 0; G.lives = Math.max(s.lives, 8); G.wave = w - 1; G.wavesCleared = s.wavesCleared;
    G.tide = s.tide; G.tideAnim = s.tide === 'high' ? 1 : 0;
    G.phase = 'prep'; G.countdownOn = false; G.countdown = 0;
    G.beam.heat = 0; G.beam.over = false; G.beam.want = false; G.beam.on = false; G.beam.auto = false; G.beam.autoOn = true;
    for (var k = 0; k < G.lampLit.length; k++) G.lampLit[k] = true;
    ev(G, { k: 'rewind' });
    return true;
  }

  function result(G) {
    var won = G.phase === 'victory';
    var stars = 0;
    var chal = !!(G.night && !G.daily && !G.storm && G.nightDef && G.nightDef.challenge);
    if (won) {
      stars = 1;
      if (chal) { if (G.st.lives0 - G.lives <= 2) stars++; if (challengeMet(G)) stars++; } // nights: lose <= 2 lives, then the night's challenge
      else { if (G.lives >= 15) stars++; if (!G.rewound) stars++; } // Storm Tide keeps the original rule
    }
    if (G.endless) return { won: false, stars: 0, pearls: Math.floor(G.wavesCleared / 2), score: G.wavesCleared, waves: G.wavesCleared, lives: G.lives, rewound: G.rewound, endless: true, challenge: false, lost: G.st.lives0 - G.lives, night: 0, total: 0 };
    var pearls = G.wavesCleared + (won ? (G.night && G.night < 12 ? 5 : 10) : 0) + (G.daily ? 5 : 0);
    var score = 100 * G.wavesCleared + 20 * G.lives + (won ? 500 : 0);
    if (G.diff === 'calm' && stars > 1) stars = 1; // stars only count on Normal or Stormy
    if (G.diff === 'stormy') pearls = Math.round(pearls * 1.25);
    return { diff: G.diff, won: won, stars: stars, pearls: pearls, score: score, waves: G.wavesCleared, lives: G.lives, rewound: G.rewound, challenge: chal, challengeMet: chal && won && challengeMet(G), lost: G.st.lives0 - G.lives, storm: !!G.storm, night: G.night || 0, total: G.total };
  }

  function shareText(G) {
    var r = result(G), d = G.daily, sq = '';
    for (var i = 1; i <= G.total; i++) sq += i <= r.waves ? '\uD83D\uDFE8' : '\u2B1B';
    return 'Lantern Coast \u00B7 ' + (d.weekly ? 'Weekly Tide ' : 'Daily Tide ') + d.date + '\n' + d.rules.map(ruleName).join(' \u00B7 ') +
      '\nWave ' + r.waves + '/' + G.total + ' \u00B7 ' + r.lives + ' lives\n' + sq + '\nScore ' + r.score;
  }

  var LC = {
    DIFFS: ['calm', 'normal', 'stormy'], VILLAGE_ORDER: VILLAGE_ORDER, MAPS: MAPS, useMap: useMap, ENDLESS: ENDLESS,
    COLS: COLS, ROWS: ROWS, COUNTDOWN: COUNTDOWN, TOTAL_WAVES: TOTAL_WAVES, MAP: MAP, HOUSES: HOUSES, HOUSE_BUILDINGS: HOUSE_BUILDINGS,
    LAMPS: LAMPS, LAMP_POS: LAMP_POS, ROUTES: ROUTES, ROUTE: ROUTE, TOWER_DEFS: TOWER_DEFS, TOWER_ORDER: TOWER_ORDER,
    ENEMY_DEFS: ENEMY_DEFS, UPGRADES: UPGRADES, DAILY_RULES: DAILY_RULES, WAVES: WAVES,
    weekStart: weekStart, weeklyInfo: weeklyInfo, mulberry: mulberry, hashStr: hashStr, pointAt: pointAt, isRouteCell: isRouteCell, terrain: terrain,
    newGame: newGame, step: step, place: place, upgrade: upgrade, sell: sell, startWave: startWave,
    setBeam: setBeam, canPlace: canPlace, cellAllows: cellAllows, towerCost: towerCost, upgradeCost: upgradeCost,
    sellValue: sellValue, towerRange: towerRange, tideFor: tideFor, tideTurnsIn: tideTurnsIn, lvl: lvl,
    canRewind: canRewind, rewindTarget: rewindTarget, rewind: rewind, result: result, shareText: shareText, challengeText: challengeText, challengeMet: challengeMet,
    dailyInfo: dailyInfo, ruleName: ruleName, isTargetable: isTargetable, isWaterlogged: isWaterlogged,
    LENS: LENS, lensCost: lensCost, buyLens: buyLens, beamStats: beamStats,
    NIGHTS: NIGHTS, ENEMY_ORDER: ENEMY_ORDER, CLASSIC_TOWERS: CLASSIC_TOWERS, ALL_TOWERS: ALL_TOWERS, hasTower: hasTower
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = LC;
  else root.LC = LC;
})(typeof window !== 'undefined' ? window : globalThis);
