/* Lantern Coast - pure game logic (no DOM). Runs in browser and Node. */
(function (root) {
  'use strict';

  var COLS = 8, ROWS = 13, TOTAL_WAVES = 15, COUNTDOWN = 10;
  var MAP = [
    'DDDDDDDD', 'WWWWWWWW', 'SSSRSWWK', 'SSSSSWWW', 'SSSSSWWK', 'SRSSSKWW', 'SSSSSWWW',
    'GGGGGGGG', 'GGGGGGGG', 'GHGGGGGG', 'GGGGGGLL', 'HGGGHGLL', 'GHGGGHGG'
  ];
  var HOUSES = [[1, 9], [0, 11], [4, 11], [1, 12], [5, 12]]; // [col,row]
  var HOUSE_BUILDINGS = ['chapel', 'netloft', 'lamp', 'seawall', 'shipwright'];
  var LAMPS = [[2, 9], [4, 10], [2, 12], [5, 9]];
  var LAMP_POS = { x: 7.0, y: 10.4 };
  var ROUTES = {
    low: [[1, -1], [1, 3], [4, 3], [4, 5], [2, 5], [2, 8], [3, 8], [3, 13]],
    high: [[6, -1], [6, 8], [3, 8], [3, 13]]
  };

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
  var ROUTE = { low: buildRoute(ROUTES.low), high: buildRoute(ROUTES.high) };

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
  function terrain(c, r) { return MAP[r].charAt(c); }
  function isLampCell(c, r) {
    for (var i = 0; i < LAMPS.length; i++) if (LAMPS[i][0] === c && LAMPS[i][1] === r) return true;
    return false;
  }

  // ---- data ----
  var TOWER_DEFS = {
    harpoon: {
      name: 'Harpoon', cost: 50, water: false,
      desc: 'Fast single target',
      levels: [
        { dmg: 14, rate: 1.4, range: 2.6 },
        { dmg: 24, rate: 1.6, range: 2.6, cost: 60 },
        { dmg: 40, rate: 1.8, range: 3.0, cost: 110, pierce: true }
      ]
    },
    net: {
      name: 'Net', cost: 60, water: false,
      desc: 'Slows and splashes',
      levels: [
        { dmg: 4, rate: 0.8, range: 2.2, splash: 0.8, slow: 0.45, slowT: 1.6 },
        { dmg: 4, rate: 0.8, range: 2.2, splash: 1.0, slow: 0.55, slowT: 2.0, cost: 60 },
        { dmg: 10, rate: 0.8, range: 2.6, splash: 1.0, slow: 0.60, slowT: 2.0, cost: 100 }
      ]
    },
    mortar: {
      name: 'Mortar', cost: 100, water: false,
      desc: 'Slow splash; fast Wisps graze it',
      levels: [
        { dmg: 35, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.1 },
        { dmg: 60, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.1, cost: 90 },
        { dmg: 95, rate: 0.45, range: 3.6, minRange: 1.0, splash: 1.4, cost: 150 }
      ]
    },
    bell: {
      name: 'Bell Buoy', cost: 100, water: true,
      desc: 'Pulses; reveals hidden',
      levels: [
        { dmg: 12, pulse: 1.5, range: 1.7 },
        { dmg: 20, pulse: 1.5, range: 1.9, cost: 80 },
        { dmg: 32, pulse: 1.5, range: 1.9, cost: 130, stun: 0.3 }
      ]
    }
  };
  var TOWER_ORDER = ['harpoon', 'net', 'mortar', 'bell'];

  var ENEMY_DEFS = {
    wisp: { hp: 30, speed: 1.6, reward: 4, lives: 1, armor: 0, r: 0.3, size: 48, nimble: true },
    puff: { hp: 110, speed: 0.75, reward: 9, lives: 2, armor: 0, r: 0.36, size: 48, fluffy: true },
    crawler: { hp: 60, speed: 1.1, reward: 7, lives: 1, armor: 6, r: 0.32, size: 48 },
    snuffer: { hp: 45, speed: 1.3, reward: 8, lives: 1, armor: 0, r: 0.3, size: 48, hidden: true },
    fogwhale: { hp: 1500, speed: 0.45, reward: 80, lives: 10, armor: 2, r: 0.8, size: 128, boss: true }
  };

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
    chapel: { name: 'Chapel', cost: 25, desc: 'Unlocks the Bell Buoy' },
    netloft: { name: 'Net Loft', cost: 15, desc: '+30 starting shells' },
    lamp: { name: 'Lamplighters', cost: 20, desc: 'Beam cools 35% faster' },
    seawall: { name: 'Sea Wall', cost: 20, desc: '+5 starting lives' },
    shipwright: { name: 'Shipwright', cost: 30, desc: 'Dock and rock towers +15% range' }
  };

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
  function ruleName(id) { for (var i = 0; i < DAILY_RULES.length; i++) if (DAILY_RULES[i].id === id) return DAILY_RULES[i].name; return id; }

  function buildWaves(daily) {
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
    if (ref > TOTAL_WAVES) return null;
    var cur = tideFor(G, ref);
    for (var w = ref + 1; w <= TOTAL_WAVES; w++) if (tideFor(G, w) !== cur) return w - ref;
    return null;
  }

  // ---- game creation ----
  function newGame(opts) {
    opts = opts || {};
    var meta = opts.meta || {};
    var daily = opts.daily || null;
    var rules = {};
    if (daily) daily.rules.forEach(function (r) { rules[r] = true; });
    var G = {
      seed: opts.seed || 1, t: 0, rules: rules, daily: daily, meta: meta,
      tutorial: !!opts.tutorial,
      phase: 'prep', // prep | wave | victory | defeat
      wave: 0, tide: 'low', tideAnim: 0, // tideAnim 0 = dry, 1 = flooded
      storm: !!opts.storm && !daily, lens: 0,
      lives: (opts.storm && !daily ? STORM.lives : 20) + (meta.seawall ? 5 : 0),
      shells: Math.round((130 + (meta.netloft ? 30 : 0)) * (rules.lean ? 0.75 : 1)),
      costMul: rules.bounty ? 1.2 : 1, rewardMul: rules.bounty ? 1.3 : 1,
      hpMul: (rules.heavy ? 1.25 : 1) * (daily ? 1.15 : 1), speedMul: FOG_SPEED * (rules.swift ? 1.2 : 1) * (opts.storm && !daily ? STORM.speed : 1),
      towers: [], grid: [], enemies: [], projs: [], queue: [], ev: [],
      nextId: 1, countdown: 0, countdownOn: false, countdownHold: false,
      beam: { want: false, on: false, auto: false, autoOn: true, angle: -Math.PI / 2, heat: 0, over: false },
      waves: buildWaves(daily), snaps: [], rewound: false, wavesCleared: 0,
      leaks: 0, kills: 0, lampLit: LAMPS.map(function () { return true; }),
      clearedFlags: [], noEvents: !!opts.noEvents, waveT: 0, bellOK: !!(meta.chapel || daily),
      shake: 0, seen: {}
    };
    for (var r = 0; r < ROWS; r++) { G.grid.push(new Array(COLS).fill(null)); }
    G.tide = tideFor(G, 1);
    G.tideAnim = G.tide === 'high' ? 1 : 0;
    return G;
  }

  function ev(G, o) { if (!G.noEvents) { if (G.ev.length > 600) G.ev.length = 0; G.ev.push(o); } }

  // ---- queries ----
  function towerCost(G, type) { return Math.round(TOWER_DEFS[type].cost * G.costMul); }
  function lvl(t) { return TOWER_DEFS[t.type].levels[t.level]; }
  function upgradeCost(G, t) {
    if (t.level >= 2) return null;
    return Math.round(TOWER_DEFS[t.type].levels[t.level + 1].cost * G.costMul);
  }
  function sellValue(t) { return Math.floor(t.spent * 0.7); }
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
    if (c === null || G.shells < c) return false;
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
    if (type === 'bell' && !G.bellOK) return { ok: false, reason: 'locked' };
    var ch = terrain(c, r), def = TOWER_DEFS[type];
    if (G.grid[r][c]) return { ok: false, reason: 'occupied' };
    if (isRouteCell(c, r)) return { ok: false, reason: 'route' };
    if (isLampCell(c, r)) return { ok: false, reason: 'decor' };
    if (def.water) { if (ch !== 'W') return { ok: false, reason: 'needwater' }; }
    else {
      if (ch === 'S') { if (G.tide === 'high') return { ok: false, reason: 'flooded' }; }
      else if (ch !== 'R' && ch !== 'K' && ch !== 'G') return { ok: false, reason: 'terrain' };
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
    var t = { id: G.nextId++, type: type, c: c, r: r, x: c + 0.5, y: r + 0.5, level: 0, spent: cost, cd: 0.3, angle: -Math.PI / 2, flash: 0, born: G.t };
    G.towers.push(t); G.grid[r][c] = t;
    ev(G, { k: 'place', t: t });
    return t;
  }
  function upgrade(G, t) {
    var cost = upgradeCost(G, t);
    if (cost === null || G.shells < cost) return false;
    G.shells -= cost; t.spent += cost; t.level++; t.flash = 1;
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
    if (w > TOTAL_WAVES) return false;
    if (G.countdownOn && G.countdown > 0) G.shells += Math.floor(G.countdown);
    G.countdownOn = false; G.countdown = 0;
    G.snaps[w] = snapshot(G, w);
    G.wave = w; G.phase = 'wave'; G.waveT = 0;
    // build spawn queue
    var q = [], tm = 0, groups = G.waves[w];
    groups.forEach(function (g) {
      for (var i = 0; i < g[1]; i++) { q.push({ t: tm, type: g[0] }); if (i < g[1] - 1) tm += g[2]; }
      tm += (g[0] === 'fogwhale' ? 3 : 1.5);
    });
    G.queue = q;
    ev(G, { k: 'wave', w: w });
    return true;
  }

  function spawn(G, type) {
    var d = ENEMY_DEFS[type];
    var hp = d.hp * (1 + 0.21 * (G.wave - 1)) * G.hpMul * (G.storm ? STORM.base + STORM.perWave * Math.max(0, G.wave - STORM.from) : 1);
    var route = G.tide === 'high' ? 'high' : 'low';
    var e = {
      id: G.nextId++, type: type, d: d, hp: hp, maxhp: hp, s: 0, route: route, R: ROUTE[route],
      x: 0, y: 0, dx: 0, dy: 1, slowF: 1, slowT: 0, stun: 0, beamSlow: false, revealUntil: 0,
      flash: 0, hidden: !!d.hidden, ph: (G.nextId * 1.7) % 6.28, dead: false, speedMul: 1
    };
    pointAt(e.R, 0, e);
    G.enemies.push(e);
    if (!G.seen[type]) { G.seen[type] = true; ev(G, { k: 'first', type: type }); }
    if (d.boss) { G.shake = Math.max(G.shake, 0.6); ev(G, { k: 'boss' }); }
    return e;
  }

  function isTargetable(G, e) { return !e.hidden || e.revealUntil > G.t; }

  function damage(G, e, amt, ignoreArmor) {
    if (e.dead) return;
    var a = ignoreArmor ? 0 : e.d.armor;
    var dmg = Math.max(1, amt - a);
    e.hp -= dmg; e.flash = 1;
    if (e.hp <= 0) killEnemy(G, e);
  }
  // exact damage over time (the beam): no armor, no minimum hit, independent of the step size
  function rawDamage(G, e, amt) {
    if (e.dead) return;
    e.hp -= amt;
    if (e.hp <= 0) killEnemy(G, e);
  }
  function killEnemy(G, e) {
    if (e.dead) return;
    e.dead = true;
    var rw = Math.round(e.d.reward * G.rewardMul * (G.wave >= 8 ? 0.45 : 1));
    G.shells += rw; G.kills++;
    ev(G, { k: 'kill', x: e.x, y: e.y, reward: rw, type: e.type, boss: !!e.d.boss });
  }

  function predict(e, tau, sm) {
    var sp = e.d.speed * (sm || 1) * currentSpeedFactor(e);
    return pointAt(e.R, Math.min(e.R.len, e.s + sp * tau), {});
  }
  var _nm = 0;
  function currentSpeedFactor(e) {
    var f = e.slowT > 0 ? e.slowF : 1;
    if (e.beamSlow) f *= 0.6;
    return Math.max(0.25, f);
  }

  function applySlow(e, slow, dur) {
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
    if (active) {
      b.heat += 0.25 * dt;
      if (b.heat >= 1) { b.heat = 1; b.over = true; active = false; auto = false; ev(G, { k: 'overheat' }); }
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

  function towersUpdate(G, dt) {
    var i, j, t, e, L;
    for (i = 0; i < G.towers.length; i++) {
      t = G.towers[i]; L = lvl(t);
      t.flash = Math.max(0, t.flash - dt * 3);
      t.wet = isWaterlogged(G, t);
      var range = towerRange(G, t);
      t.cd -= dt * (t.wet ? 0.6 : 1);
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
        damage(G, e, !slow ? dmg * (e.d.nimble ? NIMBLE_SPLASH : 1) * (1 - SPLASH_FALLOFF * Math.min(1, Math.sqrt(dx * dx + dy * dy) / r)) : dmg, !!slow); // nets are nets: their splash ignores armor; wisps slip out of mortar blasts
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
      if (e.stun > 0) { e.stun -= dt; }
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
    G.shells += bonus;
    G.projs.length = 0;
    for (var k = 0; k < G.lampLit.length; k++) G.lampLit[k] = true;
    ev(G, { k: 'clear', w: w, bonus: bonus });
    if (w >= TOTAL_WAVES) { G.phase = 'victory'; ev(G, { k: 'victory' }); return; }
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
    if (won) { stars = 1; if (G.lives >= 15) stars++; if (!G.rewound) stars++; }
    var pearls = G.wavesCleared + (won ? 10 : 0) + (G.daily ? 5 : 0);
    var score = 100 * G.wavesCleared + 20 * G.lives + (won ? 500 : 0);
    return { won: won, stars: stars, pearls: pearls, score: score, waves: G.wavesCleared, lives: G.lives, rewound: G.rewound, storm: !!G.storm };
  }

  function shareText(G) {
    var r = result(G), d = G.daily, sq = '';
    for (var i = 1; i <= TOTAL_WAVES; i++) sq += i <= r.waves ? '\uD83D\uDFE8' : '\u2B1B';
    return 'Lantern Coast \u00B7 Daily Tide ' + d.date + '\n' + d.rules.map(ruleName).join(' \u00B7 ') +
      '\nWave ' + r.waves + '/' + TOTAL_WAVES + ' \u00B7 ' + r.lives + ' lives\n' + sq + '\nScore ' + r.score;
  }

  var LC = {
    COLS: COLS, ROWS: ROWS, COUNTDOWN: COUNTDOWN, TOTAL_WAVES: TOTAL_WAVES, MAP: MAP, HOUSES: HOUSES, HOUSE_BUILDINGS: HOUSE_BUILDINGS,
    LAMPS: LAMPS, LAMP_POS: LAMP_POS, ROUTES: ROUTES, ROUTE: ROUTE, TOWER_DEFS: TOWER_DEFS, TOWER_ORDER: TOWER_ORDER,
    ENEMY_DEFS: ENEMY_DEFS, UPGRADES: UPGRADES, DAILY_RULES: DAILY_RULES, WAVES: WAVES,
    mulberry: mulberry, hashStr: hashStr, pointAt: pointAt, isRouteCell: isRouteCell, terrain: terrain,
    newGame: newGame, step: step, place: place, upgrade: upgrade, sell: sell, startWave: startWave,
    setBeam: setBeam, canPlace: canPlace, cellAllows: cellAllows, towerCost: towerCost, upgradeCost: upgradeCost,
    sellValue: sellValue, towerRange: towerRange, tideFor: tideFor, tideTurnsIn: tideTurnsIn, lvl: lvl,
    canRewind: canRewind, rewindTarget: rewindTarget, rewind: rewind, result: result, shareText: shareText,
    dailyInfo: dailyInfo, ruleName: ruleName, isTargetable: isTargetable, isWaterlogged: isWaterlogged,
    LENS: LENS, lensCost: lensCost, buyLens: buyLens, beamStats: beamStats
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = LC;
  else root.LC = LC;
})(typeof window !== 'undefined' ? window : globalThis);
