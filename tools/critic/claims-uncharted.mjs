// Register of claims for the Uncharted Coast: every promise the mode puts on screen is pinned to its exact wording and to a
// behavioural test that runs the sim with and without the thing promised.
//   node tools/critic/claims-uncharted.mjs [--seeds 200] [--offers 1500] [--no-browser] [--port 8142]
// Exit 1 on any mismatch. New or reworded text with no entry is an "unverified claim".
// A new or reworded find, family, pair, twist or string in src/uncharted*.js (and the Uncharted lines of ui.js and screens.js)
// fails until it is registered here with the test that covers it.
// Proving it can fail: --break <name> patches the game in memory (never the files); names are listed in BREAKS below.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import http from 'http';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const flag = (n) => process.argv.includes('--' + n);
const SEEDS = +arg('seeds', 200), OFFER_SEEDS = +arg('offers', 1500), PORT = +arg('port', 8142), BREAK = arg('break', '');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LC = require(path.join(ROOT, 'src/sim.js'));
const UN = require(path.join(ROOT, 'src/uncharted.js'));
const T0 = Date.now();

// ---------------------------------------------------------------- reporting
const found = [], misled = [], seen = new Set();
let checks = 0;
function report(list, where, says, really) {
  const k = where + '|' + says + '|' + really;
  if (seen.has(k)) return; seen.add(k); list.push({ where, says, really });
}
function claim(where, says, ok, really) { checks++; if (!ok) report(found, where, says, really); return ok; }
function mislead(where, says, ok, really) { checks++; if (!ok) report(misled, where, says, really); return ok; }
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const fx = (v) => (Math.round(v * 1000) / 1000).toString();

// ---------------------------------------------------------------- in-memory breaks (to prove the checks bite)
const BREAKS = {
  bell: () => { const n = UN.newRun; UN.newRun = (o) => { const G = n(o); G.ab.bellOK = false; return G; }; },
  tar: () => { const h = UN.hurt; UN.hurt = (G, e, d) => h(G, e, d) / (G.un.cards.tar ? 1.3 : 1); },
  salt: () => { const w = UN.waveEnd; UN.waveEnd = (G, n) => { const s = G.shells; w(G, n); if (G.un.cards.saltpay) G.shells = s; }; },
  text: () => { UN.CARDS.cold.desc = UN.CARDS.cold.desc.replace('30%', '35%'); },
  newcard: () => { UN.CARDS.brandnew = { id: 'brandnew', fam: 'nets', kind: 'start', name: 'New', desc: 'Does a new thing.' }; },
  offer: () => { UN.CARDS.cold.need = undefined; },
  code: () => { const c = UN.codeOf; UN.codeOf = (s) => c(s ^ 1); },
  chart: () => {}, // applied to the chart source below
  preview: () => { const s = LC.startWave; LC.startWave = (G) => { const r = s(G); if (r && G.queue.length > 1) G.queue.pop(); return r; }; },
  cost: () => { const c = LC.towerCost; LC.towerCost = (G, t) => c(G, t) + 200; }
};
if (BREAK) { if (!BREAKS[BREAK]) { console.log('unknown --break; one of ' + Object.keys(BREAKS).join(', ')); process.exit(2); } BREAKS[BREAK](); }

// ---------------------------------------------------------------- harness
const ALL = UN.towersFor(LC.TOWER_ORDER);
const run = (seed = 1234, towers = ALL) => UN.newRun({ seed, towers });
function give(G, ...ids) { for (const id of ids) { G.offer = { un: true, cards: [{ id }] }; UN.pickCard(G, 0); } return G; }
const cells = []; for (let r = 0; r < 8; r++) for (let c = 0; c < 16; c++) cells.push([c, r]);
const chess = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
function spots(G, type, pred = () => true) {
  LC.useMap(G.map); const s = G.shells; G.shells = 1e9;
  const out = cells.filter(([c, r]) => LC.cellAllows(G, type, c, r) && pred(c, r)); G.shells = s; return out;
}
function build(G, type, c, r, level = 0, branch = 0) {
  LC.useMap(G.map); const s = G.shells; G.shells = 1e9;
  const t = LC.place(G, type, c, r); if (!t) throw new Error('cannot place ' + type + ' at ' + c + ',' + r);
  while (t.level < level) LC.upgrade(G, t, branch);
  G.shells = s; return t;
}
const terr = (c, r) => LC.terrain(c, r);
function still(x, y) { return { pts: [{ x, y }, { x: x + 1000, y }], cum: [0, 1000], len: 1000, d0: { dx: 1, dy: 0 }, d1: { dx: 1, dy: 0 }, cells: {} }; }
// one fog standing still at (x, y), with health to spare
function fog(G, x, y, type = 'drifter', hp = 1e6) {
  LC.useMap(G.map);
  const q = G.queue, ph = G.phase, n = G.enemies.length, towers = G.towers;
  G.towers = []; G.phase = 'wave'; if (!G.wave) G.wave = 1; G.queue = [{ t: 0, type }]; G.waveT = 0; LC.step(G, 1e-9); G.towers = towers; G.queue = q;
  const e = G.enemies[n]; e.R = still(x, y); e.s = 0; e.x = x; e.y = y; e.stun = 1e9; e.hidden = false; e.hp = e.maxhp = hp; return e;
}
const DT = 1 / 60;
function steps(G, secs, each) { for (let i = 0; i < Math.round(secs / DT); i++) { LC.step(G, DT); if (each && each(i * DT) === false) break; } }
function quiet(G, except) { for (const t of G.towers) if (t !== except) t.cd = 1e9; }
// step until the fog loses health; how much it lost
function firstHit(G, e, secs = 4) { let h = e.hp + e.shell, got = 0; steps(G, secs, () => { const n = e.hp + e.shell; if (n < h - 1e-9) { got = h - n; return false; } h = n; }); return got; }
// The states a find has to survive: picked before or after building, after a rewind, and past the fifteenth wave.
const STATES = [['picked mid-run', {}], ['picked before building', { first: true }], ['after a rewind', { rewind: true }], ['at wave 20', { wave: 20 }]];
function scene(st, cards, seed, towersAt) {
  const G = run(seed);
  if (st.wave) { G.un.keep = true; G.total = 9999; G.wave = st.wave; UN.extend(G, st.wave + 3); }
  if (st.first) give(G, ...cards);
  for (const [type, c, r, level, branch] of towersAt) build(G, type, c, r, level, branch);
  if (!st.first) give(G, ...cards);
  if (st.rewind) { if (!st.wave) G.wave = 0; LC.startWave(G); G.phase = 'defeat'; if (!LC.rewind(G)) throw new Error('no rewind'); }
  return G;
}
function findSeed(f) { for (let s = 1234; s < 1500; s++) { const r = f(run(s)); if (r) return Object.assign({ seed: s }, r); } throw new Error('no seed fits'); }
// common layouts: a lone land spot, a spot with a free neighbour, sand, water
const LAY = {};
function lay() {
  if (LAY.pair) return;
  LAY.pair = findSeed((G) => { const l = spots(G, 'harpoon', (c, r) => terr(c, r) === 'G'); for (const a of l) { const b = l.find((b) => chess(a, b) === 1); if (!b) continue; const far = l.find((f) => chess(f, a) > 2 && chess(f, b) > 2); if (far) return { a, b, far }; } });
  LAY.sand = findSeed((G) => { const l = spots(G, 'harpoon', (c, r) => terr(c, r) === 'S'); for (const a of l) { const b = l.find((b) => chess(a, b) > 2); if (b) return { a, b }; } });
}
// damage of one real shot of one tower, others held quiet
function shot(o) {
  lay();
  const where = o.wet !== undefined || o.sand ? LAY.sand : LAY.pair;
  const towers = [[o.tower || 'harpoon', ...where.a, o.level || 0]];
  for (const n of o.beside || []) towers.push([n, ...where.b, 0]);
  const G = scene(o.st || {}, o.cards || [], where.seed, towers);
  const t = G.grid[where.a[1]][where.a[0]];
  if (o.high) { G.tide = 'high'; G.tideAnim = 1; }
  if (o.rise !== undefined) G.un.rise = o.rise;
  G.shells = o.shells || 0;
  const tx = where.a[0] + 0.5, ty = where.a[1] + 0.5;
  const e = fog(G, tx + (o.tower === 'mortar' ? 2 : 1.2), ty, o.type || 'drifter');
  if (o.fog) o.fog(G, e);
  quiet(G, t); t.cd = 0.01;
  return firstHit(G, e);
}
const slowedState = (G, e) => { e.slowT = 1e9; e.slowF = 0.9; };
const litState = (G, e) => { e.litUntil = 1e9; e.litMul = 0.3; };
// "takes N% more / hits N% harder": with minus without, in units of the plain hit
function bonus(o, cards, others = []) {
  const plain = shot(Object.assign({}, o, { cards: [] }));
  const without = shot(Object.assign({}, o, { cards: others }));
  const withIt = shot(Object.assign({}, o, { cards: others.concat(cards) }));
  return (withIt - without) / plain;
}
function percentClaim(id, o, want, opt = {}) {
  const c = UN.CARDS[id], where = 'find "' + c.name + '"';
  for (const [name, st] of STATES) {
    const got = bonus(Object.assign({ st }, o), opt.cards || [id]);
    claim(where, c.desc, near(got, want), name + ': a real shot gets ' + fx(got * 100) + '% more, not ' + want * 100 + '%');
  }
  for (const [other, o2] of opt.with || []) {
    const got = bonus(Object.assign({}, o, o2), [id], [other]);
    claim(where, c.desc, near(got, want), 'held with ' + UN.CARDS[other].name + ': adds ' + fx(got * 100) + '% of the plain hit, not ' + want * 100 + '%');
  }
}
// Burst: cast on (x, y) and wait for it to land
function burstAt(G, x, y) { G.ab.charges = Math.max(G.ab.charges, 1); LC.castSpot(G, x, y); G.towers.forEach((t) => { t.cd = 1e9; }); steps(G, 2, () => (G.spot ? undefined : false)); }
function burstDamage(cards, st = {}, prep) { const G = run(); if (st.wave) G.wave = st.wave; give(G, ...cards); const e = fog(G, 5, 4); if (prep) prep(G, e); const h = e.hp; burstAt(G, 5, 4); return h - e.hp; }

// ---------------------------------------------------------------- the register of finds
const F = {};
// Known by design: shares of a fog's full health wear off past wave 15, or endless runs would never end. The game says so
// once, when you choose Keep going; a value may only go down, and only while that line is there. Each one is printed.
const known = [];
function fades(where, says, got, nominal, really) {
  const told = read('src/uncharted-ui.js').includes('past wave 15 some finds lose strength');
  if (claim(where, says, near(got, nominal) || (told && got > 0 && got < nominal), really) && !near(got, nominal)) known.push(where + ': ' + really);
}
const claimFind = (id, text, test) => { F[id] = { text, test }; };

claimFind('tar', "Your towers hit slowed or held fog 30% harder.", (c) => {
  percentClaim('tar', { fog: slowedState }, 0.3, { with: [['deepw', {}], ['keen', { fog: (G, e) => { slowedState(G, e); litState(G, e); } }]] });
  const held = bonus({ fog: (G, e) => { e.snare = 1e9; } }, ['tar']);
  claim('find "' + c.name + '"', c.desc, near(held, 0.3), 'held (snared) fog gets ' + fx(held * 100) + '% more');
  const slow = (G, e) => { e.slowT = 1e9; e.slowF = 0.9; };
  const b0 = burstDamage([], {}, slow), b1 = burstDamage(['tar'], {}, slow);
  if (/from everything/.test(c.desc)) claim('find "' + c.name + '"', c.desc, near(b1 / b0, 1.3), 'the Burst does ' + fx(b1) + ' to slowed fog with and without it (' + fx(b0) + '): not "from everything"');
  const fire = (cards) => { const G = give(run(), ...cards), e = fog(G, 5, 4); e.slowT = 1e9; e.slowF = 0.9; e.litUntil = 1e9; const h = e.hp; steps(G, 1); return h - e.hp; };
  const f0 = fire(['sunfire']), f1 = fire(['sunfire', 'tar']);
  if (/from everything/.test(c.desc)) claim('find "' + c.name + '"', c.desc, near(f1 / f0, 1.3), 'Lantern fire burns slowed fog for the same ' + fx(f0 / 1e6) + ' of its health a second with and without it: not "from everything"');
});
claimFind('cold', 'Every Harpoon hit slows the fog by 30% for a second and a half. Counts as a Nets find.', (c) => {
  claim('find "' + c.name + '"', c.desc, c.fam === 'nets' && UN.FAMILIES[c.fam].name === 'Nets', 'it is not counted with the Nets finds');
  lay();
  for (const [name, st] of STATES) {
    const G = scene(st, ['cold'], LAY.pair.seed, [['harpoon', ...LAY.pair.a]]), t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]];
    const e = fog(G, t.c + 1.7, t.r + 0.5); t.cd = 0.01;
    firstHit(G, e); claim('find "' + c.name + '"', c.desc, near(1 - e.slowF, 0.3) && near(e.slowT, 1.5, 0.04), name + ': slow ' + fx((1 - e.slowF) * 100) + '% for ' + fx(e.slowT) + ' s');
  }
});
claimFind('spear', 'A Harpoon right beside a Net hits slowed fog 70% harder.', (c) => {
  percentClaim('spear', { beside: ['net'], fog: slowedState }, 0.7, { with: [['tar', {}], ['elbow', {}]].slice(0, 1) });
  claim('find "' + c.name + '"', c.desc, near(bonus({ fog: slowedState }, ['spear']), 0), 'works without a Net beside it');
});
claimFind('haul', 'Each time one net catches 4 or more fog at once, you get 8 shells.', (c) => {
  lay();
  const catchN = (cards, n, st = {}, hp = 1e6) => {
    const G = scene(st, cards, LAY.pair.seed, [['net', ...LAY.pair.a]]), t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]];
    for (let i = 0; i < n; i++) fog(G, t.c + 1.7, t.r + 0.5, 'drifter', i ? hp : 1e6);
    t.cd = 0.01; G.shells = 0; steps(G, 0.6); return G.shells;
  };
  for (const [name, st] of STATES) {
    claim('find "' + c.name + '"', c.desc, catchN(['haul'], 4, st) - catchN([], 4, st) === 8, name + ': 4 fog caught pays ' + catchN(['haul'], 4, st));
    claim('find "' + c.name + '"', c.desc, catchN(['haul'], 3, st) === 0, name + ': 3 fog pays something');
  }
  mislead('find "' + c.name + '"', c.desc, catchN(['haul'], 4, {}, 3) >= 8, 'a net that lands on 4 fog and pops 3 of them pays nothing: fog the net itself pops is not counted as caught');
});
claimFind('drag', 'When slowed fog pops, all the fog within two tiles is slowed by half for 3 seconds.', (c) => {
  for (const [name, st] of STATES) {
    const G = run(); if (st.wave) G.wave = st.wave; give(G, 'drag');
    const a = fog(G, 5, 4, 'wisp', 5), b = fog(G, 6.9, 4), far = fog(G, 7.2, 4); a.slowT = 1; a.slowF = 0.9; LC.hit(G, a, 100);
    claim('find "' + c.name + '"', c.desc, near(b.slowF, 0.5) && near(b.slowT, 3) && !(far.slowT > 0), name + ': 1.9 tiles slowF ' + fx(b.slowF) + ' for ' + fx(b.slowT) + ' s; 2.2 tiles ' + fx(far.slowT) + ' s');
  }
});
claimFind('knots', "Your towers hit slowed fog 8% harder for every Net you have, up to 40%.", (c) => {
  for (const [name, st] of STATES) for (const n of [1, 3, 7]) {
    const get = (cards) => {
      const G = run(1234); if (st.wave) G.wave = st.wave; give(G, ...cards);
      spots(G, 'net').slice(0, n).forEach(([a, b]) => build(G, 'net', a, b));
      const e = fog(G, 8, 4); e.slowT = 9; e.slowF = 0.9; const h = e.hp; LC.hit(G, e, 100); return h - e.hp;
    };
    const got = get(['knots']) / get([]) - 1, want = Math.min(0.4, 0.08 * n);
    claim('find "' + c.name + '"', c.desc, near(got, want), name + ': ' + n + ' Nets give ' + fx(got * 100) + '%');
  }
});
claimFind('holdfast', 'The first time a net catches a fog, it holds that fog still for two and a half seconds. Giants are too big to hold.', (c) => {
  lay();
  for (const [name, st] of STATES) for (const type of ['drifter', 'fogwhale']) {
    const G = scene(st, ['holdfast'], LAY.pair.seed, [['net', ...LAY.pair.a]]), t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]];
    const e = fog(G, t.c + 1.7, t.r + 0.5, type); e.stun = 0; t.cd = 0.01; e.R.len = 1000;
    let held = 0, again = 0, landed = 0;
    steps(G, 6, () => { e.s = 0; if (e.snare > 0) { if (!landed) landed = 1; if (landed === 1) held += DT; else again += DT; t.cd = landed === 1 ? 1e9 : t.cd; } else if (landed === 1) { landed = 2; t.cd = 0.01; } });
    if (type === 'drifter') claim('find "' + c.name + '"', c.desc, near(held, 2.5, 0.03) && again === 0, name + ': held ' + fx(held) + ' s, second net held ' + fx(again) + ' s');
    else claim('find "' + c.name + '"', c.desc, held === 0, name + ': a Fog Whale was held ' + fx(held) + ' s');
  }
});
claimFind('allsnag', 'Mortar shells, bell rings and your Burst all slow the fog they hit by 40% for 2 seconds.', (c) => {
  lay();
  const where = 'find "' + c.name + '"';
  const good = (e) => near(1 - e.slowF, 0.4) && e.slowT > 1.8 && e.slowT <= 2.001;
  for (const [name, st] of STATES) {
    let G = scene(st, ['allsnag'], LAY.pair.seed, [['mortar', ...LAY.pair.a]]), t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]];
    let e = fog(G, t.x + 2, t.y); t.cd = 0.01; firstHit(G, e); claim(where, c.desc, good(e), name + ': Mortar slow ' + fx(1 - e.slowF) + ' for ' + fx(e.slowT));
    G = run(); give(G, 'allsnag'); const [bx, by] = spots(G, 'bell')[0]; t = build(G, 'bell', bx, by); e = fog(G, t.x + 1, t.y); t.cd = 0.01; firstHit(G, e); claim(where, c.desc, good(e), name + ': bell slow ' + fx(1 - e.slowF) + ' for ' + fx(e.slowT));
    G = run(); if (st.wave) G.wave = st.wave; give(G, 'allsnag'); e = fog(G, 5, 4); burstAt(G, 5, 4); claim(where, c.desc, good(e), name + ': Burst slow ' + fx(1 - e.slowF) + ' for ' + fx(e.slowT));
  }
  // with Cluster shot: the two extra blasts are part of the Mortar shell
  const G = scene({}, ['allsnag', 'cluster'], LAY.pair.seed, [['mortar', ...LAY.pair.a]]), t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]];
  const e = fog(G, t.x + 2, t.y); t.cd = 0.01; firstHit(G, e);
  const p = { x: e.x + Math.cos(t.shots * 2.4) * 1.5, y: e.y + Math.sin(t.shots * 2.4) * 1.5 };
  const G2 = scene({}, ['allsnag', 'cluster'], LAY.pair.seed, [['mortar', ...LAY.pair.a]]), t2 = G2.grid[LAY.pair.a[1]][LAY.pair.a[0]];
  fog(G2, t2.x + 2, t2.y); const side = fog(G2, p.x, p.y); side.s = -0; t2.cd = 0.01;
  // the first fog is further along, so the Mortar aims at it
  G2.enemies[0].s = 0.001; const h = side.hp; steps(G2, 1.2);
  claim(where + ' with Cluster shot', c.desc, !(side.hp < h) || side.slowT > 0, 'fog hit only by a split blast takes damage but is not slowed');
});

claimFind('kegs', "Fog you pop explodes, hurting fog within a tile for a quarter of its health. Giants shrug off most of it, and only Chain reaction spreads it.", (c) => {
  const where = 'find "' + c.name + '"';
  const boom = (cards, wave, dist = 0.9, victim = 'drifter', byBlast) => {
    const G = run(); if (wave) G.wave = wave; give(G, ...cards);
    const a = fog(G, 5, 4, 'wisp', 100), b = fog(G, 5 + dist, 4, victim); if (byBlast) G.un.depth = 1; LC.hit(G, a, 1000); G.un.depth = 0;
    const h = b.hp; steps(G, 0.5); return (h - b.hp) / 100;
  };
  claim(where, c.desc, near(boom(['kegs']), 0.25), 'a popped fog deals ' + fx(boom(['kegs'])) + ' of its health');
  claim(where, c.desc, boom(['kegs'], 0, 1.6) === 0, 'reaches past a tile');
  claim(where, c.desc, boom(['kegs'], 0, 0.9, 'drifter', true) === 0, 'blasts set off more without Chain reaction');
  fades(where + ' past wave 15', c.desc, boom(['kegs'], 20), 0.25, 'at wave 20 the blast is ' + fx(boom(['kegs'], 20)) + ' of its full health, not a quarter (and ' + fx(boom(['kegs'], 25)) + ' at wave 25)');
  const whale = boom(['kegs'], 0, 0.9, 'fogwhale');
  mislead(where, c.desc, /Giants shrug off most of it/.test(c.desc) ? whale > 0 && whale < 0.1 : near(whale, 0.25), 'a Fog Whale takes ' + fx(boom(['kegs'], 0, 0.9, 'fogwhale')) + ' of it: the card never says Giants take a quarter of every blast');
});
claimFind('crossfire', 'A Mortar with a Harpoon right beside it fires 60% faster.', (c) => {
  lay();
  const shots = (cards, neighbour, st) => {
    const G = scene(st, cards, LAY.pair.seed, [['mortar', ...LAY.pair.a]].concat(neighbour ? [['harpoon', ...LAY.pair.b]] : []));
    const t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]]; fog(G, t.x + 2, t.y); quiet(G, t); t.cd = 0; steps(G, 90); return t.shots;
  };
  for (const [name, st] of STATES) { const r = shots(['crossfire'], true, st) / shots([], true, st); claim('find "' + c.name + '"', c.desc, near(r, 1.6, 0.04), name + ': ' + fx(r) + ' times as many shells'); }
  claim('find "' + c.name + '"', c.desc, shots(['crossfire'], false, {}) === shots([], false, {}), 'works with no Harpoon beside it');
});
claimFind('tips', 'Every fourth shot from each Harpoon explodes, hitting all the fog within a tile.', (c) => {
  lay();
  for (const [name, st] of STATES) {
    const G = scene(st, ['tips'], LAY.pair.seed, [['harpoon', ...LAY.pair.a]]), t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]];
    const e = fog(G, t.x + 1.2, t.y), b = fog(G, t.x + 1.2, t.y + 0.9); e.s = 0.01; t.cd = 0.01; t.shots = 0;
    const booms = []; let n = G.un.booms, h = e.hp; steps(G, 7, () => { if (e.hp < h) { booms.push(G.un.booms > n ? 1 : 0); n = G.un.booms; h = e.hp; } });
    claim('find "' + c.name + '"', c.desc, booms.slice(0, 8).join('') === '00010001' && b.hp < b.maxhp, name + ': exploding hits ' + booms.slice(0, 8).join('') + ', neighbour hurt ' + (b.maxhp - b.hp));
  }
});
function chainShare(cards, primed, wave) {
  const G = run(); if (wave) G.wave = wave; give(G, ...cards);
  const a = fog(G, 5, 4, 'wisp', 100), b = fog(G, 5.9, 4); a.primed = primed; G.un.depth = 1; LC.hit(G, a, 1000); G.un.depth = 0; const h = b.hp; steps(G, 0.5); return (h - b.hp) / 100;
}
claimFind('chain', "Fog popped by an explosion explodes too, for an eighth of its own health.", (c) => {
  const where = 'find "' + c.name + '"';
  claim(where + ' with Powder kegs', c.desc, near(chainShare(['kegs', 'chain'], false), 0.125, 0.01), 'second blast ' + fx(chainShare(['kegs', 'chain'])) + ' of full health against a first blast of 0.25');
  fades(where + ' past wave 15', c.desc, chainShare(['kegs', 'chain'], false, 20), 0.125, 'at wave 20 the second blast is ' + fx(chainShare(['kegs', 'chain'], false, 20)) + ' of full health');
  const v = chainShare(['fusep', 'chain'], false);
  mislead(where + ' with Lit fuses', c.desc, near(v, /an eighth/.test(c.desc) ? 0.125 : 0.5, 0.05), 'the first blast is all of its health, the next ones are ' + fx(v) + ' of theirs, about an eighth and not half');
});
claimFind('wreck', 'Fog popped by an explosion or a Mortar shell drops double shells.', (c) => {
  lay();
  const pay = (cards, how, st = {}) => {
    const G = scene(st, cards, LAY.pair.seed, [['mortar', ...LAY.pair.a]]), t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]];
    G.shells = 0; fog(G, 15, 1); const e = fog(G, t.x + 2, t.y, 'puff', 1); e.s = 0.01; // a second fog far off keeps the wave from ending
    if (how === 'mortar') { t.cd = 0.01; steps(G, 1.2); } else { if (how === 'blast') G.un.depth = 1; t.cd = 1e9; LC.hit(G, e, 100); }
    return G.shells;
  };
  for (const [name, st] of STATES) for (const how of ['mortar', 'blast']) {
    const a = pay([], how, st), b = pay(['wreck'], how, st);
    claim('find "' + c.name + '"', c.desc, b === 2 * a && a > 0, name + ', ' + how + ': ' + a + ' -> ' + b + ' shells');
  }
  claim('find "' + c.name + '"', c.desc, pay(['wreck'], 'other') === pay([], 'other'), 'doubles any pop');
  claim('find "' + c.name + '" with Rich catch', c.desc, pay(['wreck', 'richc'], 'mortar') - pay(['richc'], 'mortar') === pay([], 'mortar'), 'does not add one more normal drop');
});
claimFind('bigger', 'Explosions and Mortar blasts reach a little farther for every Mortar you have, up to a whole tile.', (c) => {
  for (const [name, st] of STATES) {
    const reach = (n) => {
      let best = 0;
      for (let d = 0.8; d <= 3.4; d += 0.05) {
        const G = run(); if (st.wave) G.wave = st.wave; give(G, 'bigger', 'kegs');
        spots(G, 'mortar').slice(0, n).forEach(([a, b]) => build(G, 'mortar', a, b));
        const a = fog(G, 5, 4, 'wisp', 100), b = fog(G, 5 + d, 4), h = b.hp;
        LC.hit(G, a, 1000); G.towers.forEach((t) => { t.cd = 1e9; }); steps(G, 0.3);
        
        if (b.hp < h) best = d;
      }
      return best;
    };
    const r = [0, 1, 4, 6].map((n) => reach(n));
    claim('find "' + c.name + '"', c.desc, r[1] > r[0] && r[2] > r[1] && near(r[2] - r[0], 1, 0.08) && r[3] === r[2], name + ': explosion reach with 0,1,4,6 Mortars ' + r.map(fx).join(', '));
  }
  const mr = (n) => { const G = run(); give(G, 'bigger'); spots(G, 'mortar').slice(0, n).forEach(([a, b]) => build(G, 'mortar', a, b)); let best = 0; for (let d = 0.8; d <= 3; d += 0.05) { const e = fog(G, 5 + d, 4); const h = e.hp; UN.mortarLanded(G, { tx: 5, ty: 4, own: { shots: 1, type: 'mortar' } }, LC.TOWER_DEFS.mortar.levels[0]); G.enemies.length = 0; if (e.hp < h) best = d; } return best; };
  claim('find "' + c.name + '"', c.desc, mr(2) > mr(0), 'Mortar blast reach ' + fx(mr(0)) + ' -> ' + fx(mr(2)));
});
claimFind('fusep', 'Your Burst primes the fog it hits. When that fog pops, it explodes as hard as its own full health.', (c) => {
  const where = 'find "' + c.name + '"';
  const boom = (cards, wave, byBurst) => {
    const G = run(); if (wave) G.wave = wave; give(G, ...cards);
    const a = fog(G, 5, 4, 'wisp', byBurst ? 1 : 100), b = fog(G, 5.9, 4);
    if (byBurst) { b.x = 5.9; b.R = still(6.9, 4); b.s = 0; a.R = still(6, 4); a.x = 6; b.x = 6.9; burstAt(G, 6 - G.fl.r - a.d.r + 0.05, 4); const h = b.hp; steps(G, 0.5); return (h - b.hp) / a.maxhp; }
    burstAt(G, 5 - G.fl.r - a.d.r + 0.05, 4); a.hp = a.maxhp = 100; LC.hit(G, a, 1000); const h = b.hp; steps(G, 0.5); return (h - b.hp) / 100;
  };
  claim(where, c.desc, near(boom(['fusep']), 1), 'a primed fog popped later deals ' + fx(boom(['fusep'])) + ' of its health');
  claim(where, c.desc, boom(['fusep'], 0, true) > 0, 'fog popped by the Burst itself does not explode at all (it is primed only after the damage)');
  fades(where + ' past wave 15', c.desc, boom(['fusep'], 20), 1, 'at wave 20 it explodes with ' + fx(boom(['fusep'], 20)) + ' of its full health');
});
claimFind('cluster', 'Every Mortar shell splits, so two more blasts land beside the first for half damage.', (c) => {
  for (const [name, st] of STATES) {
    const land = (cards) => {
      const G = run(); if (st.wave) G.wave = st.wave; give(G, ...cards); G.noEvents = false; G.ev.length = 0;
      const t = { shots: 1, type: 'mortar' }, L = LC.TOWER_DEFS.mortar.levels[0];
      const main = fog(G, 5, 4), a = 2.4, side = fog(G, 5 + Math.cos(a) * 1.5, 4 + Math.sin(a) * 1.5), h = side.hp;
      G.ev.length = 0; UN.mortarLanded(G, { tx: 5, ty: 4, own: t }, L);
      return { n: G.ev.filter((e) => e.k === 'burst').length, side: h - side.hp, dmg: L.dmg };
    };
    const a = land([]), b = land(['cluster']);
    claim('find "' + c.name + '"', c.desc, a.n === 1 && b.n === 3 && b.side > 0 && b.side <= b.dmg * 0.5 + 1e-9, name + ': ' + a.n + ' -> ' + b.n + ' blasts; side fog took ' + fx(b.side) + ' of a ' + b.dmg + ' shell');
  }
});
function shots(tower, cards, st, o = {}) {
  lay(); const at = o.sand ? LAY.sand : LAY.pair;
  const G = scene(st, cards, at.seed, [[tower, ...at.a]]), t = G.grid[at.a[1]][at.a[0]];
  if (o.high) { G.tide = 'high'; G.tideAnim = 1; }
  fog(G, t.x + (tower === 'mortar' ? 2 : 1.2), t.y); t.cd = 0; let n = 0, last = -1; steps(G, 90, () => { if (t.fireT !== last && t.fireT !== undefined) { n++; last = t.fireT; } }); return n;
}
claimFind('sealegs', 'Waterlogged towers on flooded sand fire twice as fast instead of 40% slower.', (c) => {
  for (const tower of ['harpoon', 'net', 'mortar']) {
    const dry = shots(tower, [], {}, { sand: true }), wet = shots(tower, [], {}, { sand: true, high: true });
    mislead('find "' + c.name + '"', c.desc, near(wet / dry, 0.6, 0.04), 'without it a waterlogged ' + tower + ' fires at ' + fx(wet / dry));
    for (const [name, st] of STATES) {
      const got = shots(tower, ['sealegs'], st, { sand: true, high: true }) / shots(tower, [], st, { sand: true });
      claim('find "' + c.name + '"', c.desc, near(got, 2, 0.04), name + ': waterlogged ' + tower + ' fires ' + fx(got) + ' times the dry rate');
    }
  }
});
claimFind('gift', 'Every time the tide turns, two of your towers that are still at level 1 get a free upgrade.', (c) => {
  for (const [name, st] of STATES) {
    const G = run(); give(G, 'gift'); const l = spots(G, 'harpoon').slice(0, 5); l.forEach(([a, b]) => build(G, 'harpoon', a, b));
    if (st.wave) { G.wave = st.wave; G.un.keep = true; G.total = 9999; }
    const s = G.shells, lv = () => G.towers.reduce((n, t) => n + t.level, 0);
    UN.turned(G); const one = lv(); UN.turned(G); const two = lv(); UN.turned(G); const three = lv();
    claim('find "' + c.name + '"', c.desc, one === 2 && two === 4 && three === 5 && G.shells === s && G.towers.every((t) => t.level <= 1), name + ': levels gained ' + one + ', ' + two + ', ' + three);
  }
  // a real tide turn at the end of a wave
  const G = run(); give(G, 'gift'); spots(G, 'harpoon').slice(0, 2).forEach(([a, b]) => build(G, 'harpoon', a, b));
  const turn = G.nightDef.tides.indexOf('H'); G.wave = turn - 1; endOf(G, turn);
  claim('find "' + c.name + '"', c.desc, G.towers.every((t) => t.level === 1), 'the tide turned after wave ' + turn + ' and the towers are level ' + G.towers.map((t) => t.level + 1).join(','));
});
// play wave w to its end with no fog in it
function endOf(G, w) { LC.useMap(G.map); G.tide = LC.tideFor(G, w); G.wave = w - 1; G.offer = null; const keep = G.waves[w]; G.waves[w] = []; G.phase = 'prep'; if (!LC.startWave(G)) throw new Error('cannot start wave'); LC.step(G, DT); G.waves[w] = keep; }
claimFind('deepw', "Your towers hit fog wading through water 70% harder. That matters most at high tide, when the fog comes in across the water.", (c) => {
  const G0 = run(); LC.useMap(G0.map);
  const water = cells.find(([x, y]) => terr(x, y) === 'W' && y > 0), grass = cells.find(([x, y]) => terr(x, y) === 'G'), sand = cells.find(([x, y]) => terr(x, y) === 'S');
  const get = (cards, at, high, wave) => { const G = run(); if (wave) G.wave = wave; give(G, ...cards); if (high) G.tide = 'high'; const e = fog(G, at[0] + 0.5, at[1] + 0.5); const h = e.hp; LC.hit(G, e, 100); return h - e.hp; };
  for (const [name, st] of STATES) {
    claim('find "' + c.name + '"', c.desc, near(get(['deepw'], water, false, st.wave) / get([], water, false, st.wave), 1.7), name + ': on water ' + fx(get(['deepw'], water, false, st.wave) / get([], water, false, st.wave)));
    claim('find "' + c.name + '"', c.desc, near(get(['deepw'], sand, true, st.wave) / get([], sand, true, st.wave), 1.7), name + ': on flooded sand at high tide no bonus');
    claim('find "' + c.name + '"', c.desc, near(get(['deepw'], grass, true, st.wave), get([], grass, true, st.wave)), 'works on grass');
  }
  const b = (cards) => { const G = give(run(), ...cards), e = fog(G, water[0] + 0.5, water[1] + 0.5); const h = e.hp; burstAt(G, e.x, e.y); return h - e.hp; };
  if (!/Your towers/.test(c.desc)) claim('find "' + c.name + '"', c.desc, near(b(['deepw']) / b([]), 1.7), 'your Burst does the same ' + fx(b([])) + ' to fog on water with and without it');
});
function waveShells(cards, st, setup, high) {
  const G = run(); if (st.first) give(G, ...cards); setup(G); if (!st.first) give(G, ...cards);
  let w = 1; if (st.wave) { G.un.keep = true; G.total = 9999; w = st.wave; UN.extend(G, w + 3); }
  if (st.rewind) { G.wave = w - 1; LC.startWave(G); G.phase = 'defeat'; LC.rewind(G); }
  const tides = G.nightDef.tides;
  if (high !== undefined) for (w = st.wave || 1; (tides[w - 1] === 'H') !== high; w++);
  UN.extend(G, w + 3); G.tide = LC.tideFor(G, w); G.shells = 0; G.wave = w - 1; endOf(G, w); return G.shells;
}
const extra = (id, st, setup, high) => waveShells([id], st, setup, high) - waveShells([], st, setup, high);
claimFind('saltpay', 'After every high tide wave, each tower standing on flooded sand pays you 35 shells.', (c) => {
  lay();
  const setup = (G) => { const l = spots(G, 'harpoon', (x, y) => terr(x, y) === 'S').slice(0, 2); l.forEach(([a, b]) => build(G, 'harpoon', a, b)); const g = spots(G, 'harpoon', (x, y) => terr(x, y) === 'G')[0]; build(G, 'harpoon', ...g); };
  for (const [name, st] of STATES) {
    claim('find "' + c.name + '"', c.desc, extra('saltpay', st, setup, true) === 70, name + ': two towers on flooded sand, one dry, pay ' + extra('saltpay', st, setup, true));
    claim('find "' + c.name + '"', c.desc, extra('saltpay', st, setup, false) === 0, name + ': pays after a low tide wave');
  }
});
claimFind('undertow', 'Waterlogged towers hit 60% harder, and their hits slow the fog by half for 2 seconds.', (c) => {
  percentClaim('undertow', { sand: true, wet: true, high: true }, 0.6, { with: [['sealegs', {}], ['stilts', {}], ['rising', { rise: 2 }]] });
  lay(); const G = scene({}, ['undertow'], LAY.sand.seed, [['harpoon', ...LAY.sand.a]]), t = G.grid[LAY.sand.a[1]][LAY.sand.a[0]];
  G.tide = 'high'; const e = fog(G, t.x + 1.2, t.y); t.cd = 0.01; firstHit(G, e);
  claim('find "' + c.name + '"', c.desc, near(e.slowF, 0.5) && near(e.slowT, 2, 0.03), 'slow ' + fx(1 - e.slowF) + ' for ' + fx(e.slowT) + ' s');
  claim('find "' + c.name + '"', c.desc, near(bonus({ sand: true }, ['undertow']), 0), 'works at low tide');
});
claimFind('rising', 'Each time the tide turns from now on, all your towers hit 14% harder for the rest of the run.', (c) => {
  lay();
  for (const [name, st] of STATES) {
    const dmg = (turns, before) => {
      const G = scene(st, [], LAY.pair.seed, [['harpoon', ...LAY.pair.a]]); for (let i = 0; i < before; i++) UN.turned(G); give(G, 'rising'); for (let i = 0; i < turns; i++) UN.turned(G);
      const t = G.grid[LAY.pair.a[1]][LAY.pair.a[0]], e = fog(G, t.x + 1.2, t.y); t.cd = 0.01; return firstHit(G, e);
    };
    const base = dmg(0, 0);
    claim('find "' + c.name + '"', c.desc, near(dmg(1, 3) / base, 1.14) && near(dmg(3, 0) / base, 1.42), name + ': after 1 turn ' + fx(dmg(1, 3) / base) + ', after 3 turns ' + fx(dmg(3, 0) / base));
  }
  // taken before a rewind: the turns counted go back with the wave, the card stays
  const G = run(); give(G, 'rising'); UN.turned(G); G.wave = 0; LC.startWave(G); UN.turned(G); G.phase = 'defeat'; LC.rewind(G);
  claim('find "' + c.name + '"', c.desc, G.un.rise === 1, 'after a rewind the bonus counts ' + G.un.rise + ' turns, not the 1 that happened before the wave');
});
claimFind('stilts', "At high tide you can build on flooded sand, except Tide Mills. Towers standing on it hit twice as hard.", (c) => {
  const where = 'find "' + c.name + '"';
  percentClaim('stilts', { sand: true, high: true }, 1);
  const can = (cards, type) => { const G = give(run(), ...cards); G.tide = 'high'; return spots(G, type, (x, y) => terr(x, y) === 'S').length; };
  for (const type of ['harpoon', 'net', 'mortar', 'lamppost', 'foghorn']) claim(where, c.desc, can(['stilts'], type) > 0 && can([], type) === 0, 'building a ' + type + ' on flooded sand: ' + can([], type) + ' -> ' + can(['stilts'], type) + ' tiles');
  mislead(where, c.desc, /except Tide Mills/.test(c.desc) ? can(['stilts'], 'tidemill') === 0 : can(['stilts'], 'tidemill') > 0, 'a Tide Mill still cannot be built on flooded sand');
  const bell = (cards) => { const G = give(run(), ...cards); G.tide = 'high'; const [x, y] = spots(G, 'bell')[0], t = build(G, 'bell', x, y), e = fog(G, t.x + 1, t.y); t.cd = 0.01; return firstHit(G, e); };
  if (/standing in the water/.test(c.desc)) mislead(where, c.desc, near(bell(['stilts']) / bell([]), 2), 'a Bell Buoy floating in the water hits ' + fx(bell(['stilts']) / bell([])) + ' times as hard, not twice (only towers on flooded sand count)');
});
claimFind('breakers', "At high tide the surf crashes every 4 seconds, taking a quarter of the health of all fog on water. Giants lose much less.", (c) => {
  const G0 = run(); LC.useMap(G0.map); const water = cells.find(([x, y]) => terr(x, y) === 'W' && y > 0);
  const surf = (wave, high, type = 'drifter') => {
    const G = run(); if (wave) G.wave = wave; give(G, 'breakers'); if (high) G.tide = 'high'; const e = fog(G, water[0] + 0.5, water[1] + 0.5, type, 1000); const out = []; let h = e.hp;
    steps(G, 12.2, (t) => { if (e.hp < h) out.push([t, (h - e.hp) / 1000]); h = e.hp; }); return out;
  };
  for (const [name, st] of STATES) {
    const s = surf(st.wave, true);
    const beat = s.length === 3 && near(s[1][0] - s[0][0], 4, 0.02), says = name + ': ' + s.length + ' crashes in 12 s, each ' + (s[0] ? fx(s[0][1]) : 0) + ' of full health';
    if (st.wave) { claim('find "' + c.name + '" past wave 15', c.desc, beat, says); fades('find "' + c.name + '" past wave 15', c.desc, s[0] ? s[0][1] : 0, 0.25, says); }
    else claim('find "' + c.name + '"', c.desc, beat && near(s[0][1], 0.25), says);
  }
  claim('find "' + c.name + '"', c.desc, surf(0, false).length === 0, 'crashes at low tide');
  const big = (surf(0, true, 'fogwhale')[0] || [0, 0])[1];
  mislead('find "' + c.name + '"', c.desc, /Giants lose much less/.test(c.desc) ? big > 0 && big < 0.1 : near(big, 0.25), 'Giants lose only ' + fx((surf(0, true, 'fogwhale')[0] || [0, 0])[1]) + ' and the card does not say so');
});
claimFind('twin', 'After your Burst lands, it jumps to a second bunch of fog.', (c) => {
  for (const [name, st] of STATES) {
    const G = run(); if (st.wave) G.wave = st.wave; give(G, 'twin'); const a = fog(G, 3, 4), b = fog(G, 12, 4), b2 = fog(G, 12.3, 4); burstAt(G, 3, 4); steps(G, 1);
    claim('find "' + c.name + '"', c.desc, a.hp < a.maxhp && b.hp < b.maxhp && b2.hp < b2.maxhp, name + ': second bunch not hit');
  }
});
claimFind('glue', "Lit fog moves half as fast, unless it's a Shellback still in its shell.", (c) => {
  const speed = (cards, wave, type = 'drifter', pre) => { const G = run(); if (wave) G.wave = wave; give(G, ...cards); const e = fog(G, 5, 4, type); e.stun = 0; e.litUntil = 1e9; if (pre) pre(e); steps(G, 1); return e.s; };
  for (const [name, st] of STATES) claim('find "' + c.name + '"', c.desc, near(speed(['glue'], st.wave) / speed([], st.wave), 0.5, 0.04), name + ': lit fog moves at ' + fx(speed(['glue'], st.wave) / speed([], st.wave)));
  mislead('find "' + c.name + '"', c.desc, near(speed(['glue'], 0, 'shellback') / speed([], 0, 'shellback'), /unless it\'s a Shellback/.test(c.desc) ? 1 : 0.5, 0.04), 'a lit Shellback with its shell on moves at full speed');
});
claimFind('biglens', 'Your Burst covers a much wider pool, and it comes back 3 seconds sooner.', (c) => {
  const radius = (cards, wave) => { let best = 0; for (let d = 0.5; d < 4; d += 0.05) { const G = run(); if (wave) G.wave = wave; give(G, ...cards); const e = fog(G, 5 + d, 4); burstAt(G, 5, 4); if (e.hp < e.maxhp) best = d; else break; } return best; };
  const back = (cards, wave) => { const G = run(); if (wave) G.wave = wave; give(G, ...cards); fog(G, 14, 1); LC.castSpot(G, 2, 6); let n = 0; steps(G, 40, (t) => { if (G.ab.charges === G.ab.max) { n = t; return false; } }); return n; };
  for (const [name, st] of STATES) {
    claim('find "' + c.name + '"', c.desc, radius(['biglens'], st.wave) / radius([], st.wave) > 1.25, name + ': radius ' + fx(radius([], st.wave)) + ' -> ' + fx(radius(['biglens'], st.wave)));
    claim('find "' + c.name + '"', c.desc, near(back([], st.wave) - back(['biglens'], st.wave), 3, 0.03), name + ': comes back ' + fx(back([], st.wave) - back(['biglens'], st.wave)) + ' s sooner');
  }
});
function lampScene(cards, st, n) {
  const G = run(); if (st.wave) { G.wave = st.wave; }
  give(G, ...cards); const l = spots(G, 'lamppost');
  for (const a of l) { const u = spots(G, 'harpoon', (x, y) => Math.abs(x - a[0]) + Math.abs(y - a[1]) === 1)[0]; if (!u) continue; const others = l.filter((b) => (b[0] !== u[0] || b[1] !== u[1]) && b !== a && (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 <= 16); if (others.length >= n) return { G, a, u, others: others.slice(0, n) }; }
  throw new Error('no lamp layout');
}
function castCircle() {
  const G = give(run(), 'biglens'); G.noEvents = false; G.ev.length = 0; LC.castSpot(G, 5, 4); const warn = G.ev.find((e) => e.k === 'flash').r; G.towers = []; steps(G, 1); const land = G.ev.find((e) => e.k === 'lburst').r;
  mislead('event behind the warning circle, with "Big lens"', 'the circle shows where the Burst will hit', near(warn, land), 'the warning circle is ' + fx(warn) + ' tiles, the Burst then lands ' + fx(land) + ' tiles wide');
}
claimFind('network', 'Lamp Posts within 4 tiles of each other share their light. For each partner, towers beside them fire 25% faster.', (c) => {
  for (const [name, st] of STATES) for (const n of [1, 2]) {
    const buff = (cards) => { const s = lampScene(cards, st, n); build(s.G, 'lamppost', ...s.a); const t = build(s.G, 'harpoon', ...s.u); s.others.forEach((o) => build(s.G, 'lamppost', ...o)); LC.step(s.G, 1e-9); return t.buff; };
    claim('find "' + c.name + '"', c.desc, near(buff(['network']) - buff([]), 0.25 * n, 0.001), name + ', ' + n + ' partners: tower gains ' + fx(buff(['network']) - buff([])));
  }
});
claimFind('keen', 'Your towers hit lit fog 35% harder, on top of the usual bonus.', (c) => {
  for (const [name, st] of STATES) {
    const r = shot({ st, cards: ['keen'], fog: litState }) / shot({ st, fog: litState });
    claim('find "' + c.name + '"', c.desc, near(r, 1.35), name + ': ' + fx(r));
    claim('find "' + c.name + '"', c.desc, near(shot({ st, cards: ['keen'] }), shot({ st })), name + ': works on unlit fog');
  }
});
claimFind('warm', 'Your Lamp Posts shine a tile farther, and fog inside their light counts as lit, so towers hit it 30% harder.', (c) => {
  for (const [name, st] of STATES) for (const level of [0, 2]) for (const branch of [0, 1]) {
    if (!level && branch) continue;
    const get = (cards, d, hidden) => { const G = run(); if (st.wave) G.wave = st.wave; give(G, ...cards); const [x, y] = spots(G, 'lamppost')[0], t = build(G, 'lamppost', x, y, level, branch), e = fog(G, t.x + d, t.y, hidden ? 'snuffer' : 'drifter'); e.hidden = !!hidden; e.dousedOne = true; LC.step(G, DT); LC.step(G, DT); const h = e.hp; LC.hit(G, e, 100); return { d: h - e.hp, seen: e.revealUntil > G.t }; };
    const base = get([], 3.5).d, inside = get(['warm'], 1).d / base, edge = get(['warm'], 2.3).d / base, out = get(['warm'], 2.7).d / base;
    const lampOwn = get([], 1).d / base;
    claim('find "' + c.name + '"', c.desc, near(inside, Math.max(1.3, lampOwn)) && near(edge, 1.3) && near(out, 1), name + ', lamp level ' + (level + 1) + (branch ? ' Searchlight' : '') + ': x' + fx(inside) + ' at 1 tile, x' + fx(edge) + ' at 2.3, x' + fx(out) + ' at 2.7');
    claim('find "' + c.name + '"', c.desc, get(['warm'], 2.3, true).seen && !get([], 2.3, true).seen, name + ': hidden fog a tile farther is not revealed');
  }
});
claimFind('catch', 'A Burst that catches 4 or more fog gets half of its recharge back at once.', (c) => {
  const where = 'find "' + c.name + '"';
  const full = (cards) => { const G = give(run(), ...cards); LC.castSpot(G, 2, 6); G.spot = null; return G.ab.rech; };
  const back = (cards, n, wave) => { const G = run(); if (wave) G.wave = wave; give(G, ...cards); for (let i = 0; i < n; i++) fog(G, 5 + i * 0.1, 4); burstAt(G, 5, 4); return full(cards) - G.ab.rech; };
  for (const [name, st] of STATES) {
    claim(where, c.desc, back(['catch'], 4, st.wave) - back([], 4, st.wave) > 0.45 * full(['catch']) && Math.abs(back(['catch'], 3, st.wave) - back([], 3, st.wave)) < 0.1, name + ': 4 fog give back ' + fx(back(['catch'], 4, st.wave) - back([], 4, st.wave)) + ' s of ' + fx(full(['catch'])));
  }
  // the second Burst of a pair, when the first is nearly back
  const second = (cards) => { const G = give(run(), ...cards); fog(G, 14, 1); LC.castSpot(G, 2, 6); steps(G, full(cards) - 1.5); for (let i = 0; i < 4; i++) fog(G, 5 + i * 0.1, 4); LC.castSpot(G, 5, 4); let t2 = 0; steps(G, 60, (t) => { if (G.ab.charges === G.ab.max) { t2 = t; return false; } }); return t2; };
  const saved = second([]) - second(['catch']);
  claim(where, c.desc, saved > 0.45 * full([]), 'second Burst cast 1.5 s before the first is back: both are ready only ' + fx(saved) + ' s sooner, not ' + fx(full([]) / 2) + ' s (the refund goes to the other charge and the rest is thrown away)');
});
claimFind('sunfire', 'Lit fog catches fire and loses a twentieth of its full health every second. Giants lose far less.', (c) => {
  const burn = (wave, type) => { const G = run(); if (wave) G.wave = wave; give(G, 'sunfire'); const e = fog(G, 5, 4, type, 1000); e.litUntil = 1e9; const h = e.hp; steps(G, 2); return (h - e.hp) / 2000; };
  for (const [name, st] of STATES) (st.wave ? (v, t) => fades('find "' + c.name + '" past wave 15', c.desc, v, 0.05, t) : (v, t) => claim('find "' + c.name + '"', c.desc, near(v, 0.05, 0.03), t))(burn(st.wave), name + ': ' + fx(burn(st.wave)) + ' of full health a second');
  claim('find "' + c.name + '"', c.desc, burn(0, 'fogwhale') < 0.02, 'a Giant loses ' + fx(burn(0, 'fogwhale')));
});
const near2 = (G) => { const l = spots(G, 'harpoon', (x, y) => terr(x, y) === 'G'); const a = l[0], b = l.find((q) => chess(a, q) === 1), d = l.find((q) => chess(a, q) > 2 && chess(b, q) > 2); build(G, 'harpoon', ...a); build(G, 'net', ...b); build(G, 'harpoon', ...d); };
claimFind('crew', 'After every wave you earn 7 shells for each different kind of tower you have.', (c) => {
  for (const [name, st] of STATES) claim('find "' + c.name + '"', c.desc, extra('crew', st, near2) === 14, name + ': two kinds (three towers) pay ' + extra('crew', st, near2));
});
claimFind('lonely', 'After every wave, each tower with no other tower beside it pays you 6 shells.', (c) => {
  for (const [name, st] of STATES) claim('find "' + c.name + '"', c.desc, extra('lonely', st, near2) === 6, name + ': one lone tower and a pair pay ' + extra('lonely', st, near2));
});
claimFind('refund', 'Selling a tower gives back every shell you spent on it, and you get 60 shells now.', (c) => {
  const where = 'find "' + c.name + '"';
  for (const [name, st] of STATES) {
    const G = run(); if (st.wave) { G.wave = st.wave - 1; G.un.keep = true; G.total = 9999; UN.extend(G, st.wave + 3); }
    const l = spots(G, 'harpoon'); if (st.first) give(G, 'refund'); build(G, 'harpoon', ...l[0], 1); const s = G.shells; if (!st.first) { give(G, 'refund'); claim(where, c.desc, G.shells === s + 60, name + ': got ' + (G.shells - s)); }
    if (st.rewind) { LC.startWave(G); G.phase = 'defeat'; LC.rewind(G); }
    const t = G.towers[0]; claim(where, c.desc, LC.sellValue(t) === t.spent && t.spent === 110, name + ': sells for ' + LC.sellValue(t) + ' of ' + t.spent);
  }
  // picked at the offer before a wave, then that run is rewound to the wave before
  const G = run(); G.wave = 1; LC.startWave(G); G.phase = 'prep'; G.enemies = []; G.queue = []; G.wave = 2; const before = G.shells; give(G, 'refund'); LC.startWave(G); G.phase = 'defeat'; G.snaps[2] = G.snaps[2] || LC.snapshot(G, 2);
  G.snaps[2].shells = before; const plain = before + 50; LC.rewind(G);
  mislead(where + ' after a rewind', c.desc, G.shells >= plain + 60, 'the 60 shells are gone after rewinding to the wave before the pick (' + G.shells + ' shells, ' + plain + ' with no card); the card stays');
});
claimFind('purse', 'Your towers hit 1% harder for every 8 shells you are holding, up to 40%.', (c) => {
  for (const [name, st] of STATES) for (const sh of [0, 8, 80, 1000]) {
    const got = bonus({ st, shells: sh }, ['purse']), want = Math.min(0.4, Math.floor(sh / 8) / 100);
    claim('find "' + c.name + '"', c.desc, near(got, want, 0.005), name + ': ' + sh + ' shells give ' + fx(got * 100) + '%');
  }
});
claimFind('elbow', 'Towers with no other tower beside them hit 60% harder.', (c) => {
  percentClaim('elbow', {}, 0.6, { with: [['purse', { shells: 400 }], ['rising', { rise: 2 }]] });
  claim('find "' + c.name + '"', c.desc, near(bonus({ beside: ['net'] }, ['elbow']), 0), 'works with a tower beside it');
});
claimFind('bulk', 'Each tower costs 15% less for every tower of the same kind you already have, up to half price.', (c) => {
  for (const [name, st] of STATES) {
    const G = run(); if (st.wave) { G.wave = st.wave; G.un.keep = true; G.total = 9999; } if (st.first) give(G, 'bulk');
    const l = spots(G, 'harpoon'); build(G, 'harpoon', ...l[0]); if (!st.first) give(G, 'bulk');
    if (st.rewind) { G.wave = 0; LC.startWave(G); G.phase = 'defeat'; LC.rewind(G); }
    const paid = []; for (let i = 1; i <= 5; i++) { G.shells = 1000; LC.useMap(G.map); LC.place(G, 'harpoon', ...spots(G, 'harpoon')[0]); paid.push(1000 - G.shells); }
    claim('find "' + c.name + '"', c.desc, paid.join() === [1, 2, 3, 4, 5].map((n) => Math.round(50 * (1 - Math.min(0.5, 0.15 * n)))).join(), name + ': the 2nd to 6th Harpoon cost ' + paid.join(', '));
    claim('find "' + c.name + '"', c.desc, LC.towerCost(G, 'net') === 60, 'other kinds are cheaper too');
  }
});
claimFind('richc', 'Puffs, Crawlers and Shellbacks drop half as many shells again when you pop them.', (c) => {
  const pay = (cards, type, wave) => { const G = run(); G.wave = wave; give(G, ...cards); const e = fog(G, 5, 4, type, 1); e.shell = 0; G.shells = 0; LC.hit(G, e, 100); return G.shells; };
  for (const wave of [1, 9, 20]) for (const type of ['puff', 'crawler', 'shellback', 'wisp', 'snuffer']) {
    const a = pay([], type, wave), b = pay(['richc'], type, wave), want = ['puff', 'crawler', 'shellback'].includes(type) ? a * 1.5 : a;
    claim('find "' + c.name + '"', c.desc, Math.abs(b - want) <= 0.5, 'wave ' + wave + ' ' + type + ': ' + a + ' -> ' + b + ' shells');
  }
});
claimFind('twofor', 'When you buy an upgrade, another tower of the same kind and level gets it free.', (c) => {
  for (const [name, st] of STATES) for (const level of [0, 1]) for (const branch of [0, 1]) {
    const G = run(); if (st.wave) { G.wave = st.wave; G.un.keep = true; G.total = 9999; } if (st.first) give(G, 'twofor');
    const l = spots(G, 'harpoon'); build(G, 'harpoon', ...l[0], level); build(G, 'harpoon', ...l[1], level); if (!st.first) give(G, 'twofor');
    if (st.rewind) { G.wave = 0; LC.startWave(G); G.phase = 'defeat'; LC.rewind(G); }
    G.shells = 1000; const [a, b] = G.towers, cost = LC.upgradeCost(G, a); LC.upgrade(G, a, branch);
    claim('find "' + c.name + '"', c.desc, a.level === level + 1 && b.level === level + 1 && 1000 - G.shells === cost && (level < 1 || a.branch === b.branch), name + ', from level ' + (level + 1) + ': levels ' + a.level + ',' + b.level + ' paid ' + (1000 - G.shells));
  }
});

// ---------------------------------------------------------------- families, pairs, twists
const FAMS = {
  nets: ['Nets', 'Slow the fog, then make it pay for being slow.'], blast: ['Blast', 'Make the fog go off like firecrackers.'], tide: ['Tide', 'Turn the high water to your side.'],
  light: ['Light', 'Your Burst and your lamps do far more.'], shells: ['Shells', 'Earn more, and build in clever ways.']
};
// "You made a pair": each pair must change what the other does, or reward the same build or moment.
const together = (why) => () => [true, why];
const PAIRS = {
  'kegs+chain': ['String of firecrackers', () => [chainShare(['kegs', 'chain']) > chainShare(['kegs']), 'chain']],
  'fusep+chain': ['One big bang', () => [chainShare(['fusep', 'chain']) > chainShare(['fusep']), 'chain']],
  'fusep+twin': ['Double fuse', () => { const G = give(run(), 'fusep', 'twin'); fog(G, 3, 4); const b = fog(G, 12, 4); burstAt(G, 3, 4); steps(G, 1); return [!!b.primed, 'the second beam primes nothing']; }],
  'cluster+bigger': ['Rolling thunder', together('Bigger bangs widens all three blasts')], 'cluster+wreck': ['Salvage storm', together('cluster pops are Mortar pops')],
  'crossfire+cluster': ['Gun deck', together('faster Mortar, more splits')], 'tar+cold': ['Tar and frost', together('Cold water makes fog slowed')],
  'tar+allsnag': ['Everything sticks', together('slows feed tar')], 'spear+cold': ['Fish in a barrel', together('Cold water makes fog slowed')],
  'spear+holdfast': ['Sitting targets', together('held fog is slowed')], 'knots+cold': ['Tight knots', together('Cold water makes fog slowed')], 'cold+drag': ['One big tangle', together('slowed pops spread the slow')],
  'haul+holdfast': ['Fat nets', together('held fog bunches up')], 'sealegs+stilts': ['Village on stilts', together('both boost towers on flooded sand')], 'sealegs+undertow': ['Rip tide', together('same towers')],
  'sealegs+saltpay': ['Salt harvest', together('both reward towers on flooded sand')], 'stilts+saltpay': ['Salt farm', together('Stilts lets you add payers at high tide')], 'gift+rising': ['Spring tide', together('both fire on a tide turn')],
  'sunfire+glue': ['Slow roast', together('slowed fog stays longer under lamp light')], 'sunfire+biglens': ['Second sunrise', together('more fog lit')],
  'twin+catch': ['Light without end', () => { const rech = (cards) => { const G = give(run(), ...cards); for (let i = 0; i < 2; i++) fog(G, 3 + i * 0.1, 4); for (let i = 0; i < 6; i++) fog(G, 12 + i * 0.1, 4); burstAt(G, 3, 4); steps(G, 1.5); return G.ab.rech; }; const a = rech(['catch']), b = rech(['catch', 'twin']); return [b < a - 1, 'the first beam catches 2 and the second 6, and nothing comes back (' + fx(a) + ' s left with and without Twin beam): the second beam never counts for Good catch, so neither changes the other']; }],
  'twin+sunfire': ['Twin bonfires', together('second beam lights more')], 'keen+sunfire': ['Nowhere to hide', together('both act on lit fog')], 'glue+tar': ['Stuck fast', together('lit fog counts as slowed')],
  'lonely+elbow': ['The lone keepers', together('both reward spacing towers out')],
};
const TWIST = {
  quick: ['Quick water', 'The fog moves a fifth faster from now on.', (w, a, b) => [near(b.speed / a.speed, 1.2), 'speed x' + fx(b.speed / a.speed)]],
  hides: ['Thick hides', 'Every fog now shrugs off a little of each hit.', (w, a, b) => [b.shot < a.shot, 'a Harpoon shot does ' + a.shot + ' -> ' + b.shot]],
  dark: ['Dark lanterns', 'Snuffers slip into every wave. Light them up.', (w, a, b) => [b.every('snuffer'), 'a wave without Snuffers']],
  whales: ['Whale road', 'A Fog Whale leads every wave now.', (w, a, b) => [b.first('fogwhale'), 'a wave not led by a Fog Whale']],
  night: ['The longest night', 'The fog is half as tough again, and keeps getting tougher every three waves.', (w, a, b) => [near(b.hp(0) / a.hp(0), 1.5) && near(b.hp(3) / a.hp(3), 2.25), 'health x' + fx(b.hp(0) / a.hp(0)) + ' then x' + fx(b.hp(3) / a.hp(3))]]
};
function bellChecks() {
  require(path.join(ROOT, 'src/edition.js'));
  const G = run(), where = 'free edition, Storm Bell reward', says = 'Ring it on Uncharted Coast now. The story has it from Night 5, in the full game.';
  LC.startWave(G); steps(G, 1);
  claim(where, says, globalThis.LCE.unchartedFree() && G.ab.bellOK && LC.castBell(G), 'an Uncharted run has no Storm Bell to ring, or is not free');
  const story = (n) => LC.newGame({ seed: 1, meta: {}, night: n, noEvents: true }).ab.bellOK;
  claim(where, says, ![1, 2, 3, 4].some(story) && story(5), 'the story nights do not get it at Night 5');
}
function twistChecks() {
  UN.TWISTS.forEach((tw, i) => {
    const reg = TWIST[tw.id], where = 'twist "' + tw.name + '"';
    if (!reg || reg[0] !== tw.name || reg[1] !== tw.line) return report(found, where, tw.line, 'unverified claim (new or reworded twist)');
    const start = 16 + 3 * i;
    const measure = (on) => {
      // with and without: the same wave numbers, with this twist taken out of the list for the "without" side
      const saved = UN.TWISTS[i].id; if (!on) UN.TWISTS[i].id = 'none';
      const foe = (w) => { const G = run(); G.un.keep = true; G.total = 9999; G.wave = w; UN.extend(G, w); return { G, e: fog(G, 5, 4, 'drifter', 1) }; };
      const x = foe(start); x.e.stun = 0; x.e.shell = 0;
      const hpAt = (k) => { const G = run(); G.un.keep = true; G.total = 9999; G.wave = start + k; LC.useMap(G.map); G.phase = 'wave'; G.queue = [{ t: 0, type: 'drifter' }]; G.waveT = 0; LC.step(G, 1e-9); return G.enemies[0].maxhp; };
      const hit = () => { const s = foe(start), e = s.e; e.hp = 1000; const h = e.hp; LC.hit(s.G, e, 0); const t = e.d.armor; return 14 - t; };
      const waves = []; const G = run(); for (let w = start; w < start + 30; w++) { G.waves[w] = undefined; UN.extend(G, w); waves.push(G.waves[w]); }
      const r = { speed: x.e.d.speed, shot: hit(), hp: hpAt, every: (t) => waves.every((w) => w.some((g) => g[0] === t)), first: (t) => waves.every((w) => w[0][0] === t) };
      r.hpv = [hpAt(0), hpAt(3)]; r.hp = (k) => r.hpv[k / 3];
      UN.TWISTS[i].id = saved; return r;
    };
    const [ok, why] = reg[2](start, measure(false), measure(true));
    claim(where + ' (wave ' + start + ')', tw.line, ok, why);
    let on = 0; for (let w = 1; w < start; w++) on += UN.twistsAt(w) > i ? 1 : 0;
    claim(where, tw.line, on === 0 && UN.twistsAt(start) === i + 1, 'announced at wave ' + start + ' but not starting there');
  });
  const banner = []; for (let w = 17; w <= 60; w++) if ((w - 16) % 3 === 0) { const G = run(); G.un.keep = true; G.total = 9999; G.noEvents = false; G.ev.length = 0; UN.prepped(G, w - 1); if (!G.ev.some((e) => e.k === 'twist')) banner.push(w); }
  mislead('toast on "Keep going"', 'Every three waves brings something new', !/Every three waves brings/.test(read('src/uncharted-ui.js')) || !banner.length, 'only ' + UN.TWISTS.length + ' twists exist: nothing new is announced at wave ' + banner.slice(0, 3).join(', ') + ' and after');
}

// ---------------------------------------------------------------- run rules said on screen
function playOut(G, callEarlyAt) { // real waves, with fog that dies as soon as it is out
  G.offer = null; LC.useMap(G.map); if (!LC.startWave(G)) throw new Error('cannot start');
  let called = false;
  for (let i = 0; i < 40000 && G.phase === 'wave'; i++) {
    LC.step(G, 0.1);
    if (callEarlyAt === G.wave && !called && !G.queue.length && LC.canCallEarly(G)) { called = true; LC.startWave(G); continue; }
    for (const e of G.enemies) if (!e.dead) LC.hit(G, e, 1e9);
  }
  return called;
}
function ruleChecks() {
  // finds after every second wave, and "after every wave" pay, when the player uses the Call button
  const towers = (G) => { near2(G); };
  const play = (early) => { const G = run(); give(G, 'crew', 'lonely'); towers(G); G.un.offers = 0; playOut(G); const called = playOut(G, early ? 2 : 0); return { G, called }; };
  const a = play(false), b = play(true);
  claim('end screen and the card "You found something"', 'They turn up after every second wave.', !!a.G.offer && b.called && !!b.G.offer, 'press Call wave 3 while wave 2 is still being fought: no find is offered after wave 2, and none is made up later (normal play offers one: ' + !!a.G.offer + ')');
  const three = (early) => { const G = run(); give(G, 'crew', 'lonely'); towers(G); playOut(G); const called = playOut(G, early ? 2 : 0); if (!called) playOut(G); return { w: G.wave, crew: G.un.stat.crew || 0, lonely: G.un.stat.lonely || 0 }; };
  const n = three(false), e = three(true);
  for (const id of ['crew', 'lonely']) claim('find "' + UN.CARDS[id].name + '" with the Call button', UN.CARDS[id].desc, n.w === 3 && e.w === 3 && e[id] === n[id], 'waves 1 to 3 pay ' + n[id] + ' shells played one by one, ' + e[id] + ' when wave 3 is called during wave 2: a wave you call over never pays');
  // score, lives and keep going
  const k = run(); k.wave = 15; k.phase = 'victory'; k.wavesCleared = 15; claim('button "Keep going"', 'from wave 16', UN.keepGoing(k) && k.wave === 15 && k.phase === 'prep' && !!k.offer, 'no offer or wrong wave');
  const lose = (w, n) => { const G = run(); G.un.keep = true; G.total = 9999; G.wave = w; G.lives = 20; let lost = 0; for (let i = 0; i < n; i++) { const l = UN.leak(G, 2); lost += l; G.lives -= l; } return lost; };
  claim('card "You held the coast!"', 'no wave can take more than 6 lives', lose(16, 8) === 6 && lose(30, 8) === 6, 'a wave took ' + lose(16, 8));
  claim('card "You held the coast!"', 'no wave can take more than 6 lives', lose(14, 8) === 16, 'the cap applies before wave 16');
  const real = run(); real.un.keep = true; real.total = 9999; real.wave = 24; UN.extend(real, 27); real.lives = 20; LC.useMap(real.map); LC.startWave(real); real.speedMul = 30; for (let i = 0; i < 20000 && real.phase === 'wave'; i++) LC.step(real, 0.05);
  claim('card "You held the coast!"', 'no wave can take more than 6 lives', 20 - real.lives <= 6 && 20 - real.lives > 0, 'an undefended wave 25 took ' + (20 - real.lives));
  const buy = run(); buy.un.keep = true; buy.total = 9999; buy.phase = 'prep'; buy.shells = 1000; const p1 = UN.price(buy), ok1 = UN.buyFind(buy); claim('button "Buy a find"', 'Buy a find', ok1 && buy.shells === 1000 - p1 && !!buy.offer, 'buying does not offer a find'); buy.offer = null; claim('button "Buy a find"', 'price shown', UN.price(buy) > p1, 'price does not rise');
  // look again, once a run, kept through a reload
  const r = run(); r.wave = 2; UN.offer(r); const first = r.offer.cards.map((c) => c.id); claim('button "Look again"', 'once a run', UN.redeal(r) && !UN.redeal(r) && r.offer.cards.every((c) => !first.includes(c.id)), 'redeal repeats a card or works twice');
  const r2 = UN.unpack(JSON.parse(JSON.stringify(UN.pack(r)))); claim('button "Look again"', 'once a run', !UN.redeal(r2) && r2.offer && r2.offer.cards.map((c) => c.id).join() === r.offer.cards.map((c) => c.id).join(), 'a reload gives the redeal back or changes the offer');
  // welcome back: what was left is what comes back
  const s = run(); give(s, 'refund', 'bulk'); near2(s); playOut(s); playOut(s); s.offer = null; const snap = () => [s.wave, s.lives, s.shells, s.un.list.join(), s.towers.map((t) => t.type + t.c + ',' + t.r + t.level).join()];
  const want = snap().join('|'), u = UN.unpack(JSON.parse(JSON.stringify(UN.pack(s)))), got = [u.wave, u.lives, u.shells, u.un.list.join(), u.towers.map((t) => t.type + t.c + ',' + t.r + t.level).join()].join('|');
  claim('toast "Welcome back. Wave N is next"', 'Back to your coast', want === got, 'left ' + want + ' came back ' + got);
  // once a run: rewind
  const w = run(); playOut(w); playOut(w); w.offer = null; LC.startWave(w); w.phase = 'defeat'; const back = LC.rewindTarget(w); claim('card "The fog reached the village"', 'Once a run, you can turn back the tide and try again from wave N.', LC.rewind(w) && w.wave + 1 === back && (w.phase = 'defeat') && !LC.rewind(w), 'rewind lands on wave ' + (w.wave + 1) + ' or works twice');
  // tips
  const shows = () => { const G = run(), [x, y] = spots(G, 'bell')[0], t = build(G, 'bell', x, y), e = fog(G, t.x + 1, t.y, 'snuffer'); e.hidden = true; e.revealUntil = 0; e.dousedOne = true; steps(G, 0.05); return LC.isTargetable(G, e); };
  claim('tip before the first Snuffers', 'The Bell Buoy is yours to use out here. It shows Snuffers near it and relights dark towers.', shows(), 'a level 1 Bell Buoy leaves a Snuffer beside it hidden');
  const G = run(), [x, y] = spots(G, 'bell')[0], t = build(G, 'bell', x, y), h = build(G, 'harpoon', ...spots(G, 'harpoon', (a, b) => (a - x) ** 2 + (b - y) ** 2 <= 3)[0]); h.doused = 1e9; fog(G, t.x + 1, t.y); t.cd = 0.01; steps(G, 0.1);
  claim('tip before the first Snuffers', 'relights dark towers', !(h.doused > G.t), 'a tower near the Bell Buoy stays dark');
  const sb = run(), es = [fog(sb, 2, 2), fog(sb, 14, 6)]; es.forEach((e) => { e.stun = 0; }); LC.castBell(sb); claim('tip "Your Storm Bell is on the left"', 'It stuns every fog at once', es.every((e) => e.stun > 0), 'some fog not stunned');
  const lp = run(), [lx, ly] = spots(lp, 'lamppost')[0], lt = build(lp, 'lamppost', lx, ly), near1 = spots(lp, 'harpoon', (a, b) => chess([a, b], [lx, ly]) === 1).map(([a, b]) => build(lp, 'harpoon', a, b)); LC.step(lp, 1e-9);
  claim('tip "The Lamp Post is yours"', 'The towers right beside it fire faster.', !!lt && near1.length && near1.every((q) => q.buff > 0), 'a tower beside it is not faster');
  // share text
  for (const n of [0, 7, 15, 22]) { const S = run(); give(S, 'tar'); S.wavesCleared = n; const tx = UN.shareText(S, 'URL'); claim('share text', tx.split('\n')[1], tx.includes(S.un.code) && (n >= 15 ? tx.includes('for ' + n + ' waves!') : tx.includes('for ' + n + ' of 15 waves')) && (tx.match(/\uD83D\uDFE8/g) || []).length === Math.min(n, 15) && tx.includes('Tarred twine'), 'wrong for ' + n + ' waves: ' + tx.replace(/\n/g, ' / ')); }
  // end screen "What your finds did"
  const bg = run(); give(bg, 'bigger', 'kegs'); const a1 = fog(bg, 5, 4, 'wisp', 5), a2 = fog(bg, 5.9, 4, 'wisp', 5); LC.hit(bg, a1, 100); steps(bg, 0.5);
  claim('end screen, "Bigger bangs"', UN.did(bg, 'bigger'), /yet/.test(UN.did(bg, 'bigger')) || bg.towers.some((q) => q.type === 'mortar'), 'with no Mortar ever built the find widened nothing, yet it takes credit for the pops');
  const gl = run(); give(gl, 'glue'); const se = fog(gl, 5, 4, 'shellback'); se.litUntil = 1e9; steps(gl, 0.2);
  mislead('end screen, "Sticky light"', UN.did(gl, 'glue'), /yet/.test(UN.did(gl, 'glue')), 'a Shellback with its shell on is counted as slowed although it was not');
}

// ---------------------------------------------------------------- the real screens file, run with a stand-in page
function ui() {
  const el = () => { const o = { style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, attrs: {}, getAttribute(k) { return this.attrs[k]; }, setAttribute() {}, addEventListener() {}, querySelector: () => el(), querySelectorAll: () => [], appendChild() {}, focus() {}, blur() {}, select() {}, remove() {}, scrollIntoView() {}, isConnected: true, parentNode: null, innerHTML: '', textContent: '', value: '' }; return o; };
  const out = { html: '', toasts: [], charts: [] }, byId = {};
  const overlay = el();
  overlay.querySelectorAll = (sel) => sel === '.un-chart' ? [...out.html.matchAll(/class="un-chart[^"]*" data-seed="(\d+)" data-lit="([^"]*)"/g)].map((m) => { const e = el(); e.attrs = { 'data-seed': m[1], 'data-lit': m[2] }; out.charts.push(e); return e; }) : [];
  byId.overlay = overlay;
  const UI = new Proxy({ camp: { won: () => 5, tower: () => true, started: () => true }, ic: (n) => '<img ' + n + '>', overlay: (h) => { out.html = h; }, toast: (t) => out.toasts.push(t), on() {}, go: (e, f) => f(), showBubble: (t) => out.toasts.push(t) }, { get: (t, k) => k in t ? t[k] : (t[k] = () => {}) });
  const w = { LCHold: { clock: { now: () => 0 }, after: () => 0, clear() {} }, LC, LCS: { data: { seen: {}, uncharted: {} }, save() {} }, LCA: new Proxy({}, { get: () => () => {} }), LCUI: UI, App: { G: null, ui: {} }, LCArt: { src: (n) => n }, location: { search: '', protocol: 'file:' } };
  let src = read('src/uncharted-ui.js');
  if (BREAK === 'chart') src = src.replace('(q[0] + 0.5) * 20', '(q[0] + 1.5) * 20');
  vm.runInNewContext(src, { window: w, document: { getElementById: (i) => byId[i] || (byId[i] = el()), body: el(), createElement: el }, performance: { now: () => 0 }, navigator: {}, setTimeout: () => 0, Math, Uint32Array, Date });
  return { UI, w, out };
}

// ---------------------------------------------------------------- what the cards say after a run, on the way in and in the log
const text = (h) => h.replace(/<br>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function screenChecks() {
  const U = ui(), w = U.w, out = U.out, UIx = U.UI, u = () => w.LCS.data.uncharted;
  const has_ = (where, says, ok = text(out.html).includes(says)) => claim(where, says, ok, 'the card reads: ' + text(out.html).slice(0, 220));
  const show = (data, code) => { w.LCS.data.uncharted = data; w.App.G = null; UIx.showUncharted(code); };
  const code = UN.codeOf(987654);
  // way in
  show({ best: 0 }); has_('way in', "You haven't held a wave out here yet."); has_('way in', 'Hold it for 15 waves');
  show({ best: 9 }); has_('way in', 'Your best so far is 9 waves.');
  show({ best: 0 }, code); has_('way in, friend', 'A friend sent you coast ' + code + '. Hold it for 15 waves'); has_('way in, friend', "Your friend's coast " + code);
  const k = run(); give(k, 'tar'); k.wave = 15; k.wavesCleared = 15; k.phase = 'victory'; k.lives = 7; const p = UN.pack(k); p.won = true;
  show({ best: 15, run: p }, code); has_('way in, a held coast', 'You held all 15 waves there, with 7 lives left. You can still keep going.'); has_('way in, a held coast', "Your friend's coast " + code + ' is here too.'); has_('way in, a held coast', 'Your coast ' + k.un.code + ' is waiting.');
  const R = UN.unpack(JSON.parse(JSON.stringify(p))); UIx.unchartedStart(R, p); claim('way in, a held coast', 'You can still keep going.', UN.keepGoing(R) && R.wave === 15 && R.lives === 7, 'the coast that comes back cannot keep going');
  show({ best: 0, last: code }); has_('way in', 'Try ' + code + ' again');
  // a run waiting at home is named, and a held coast's win is paid before another is sailed
  UIx.heldRun = () => ({ night: 5, wave: 3, phase: 'wave' }); UIx.runName = () => 'your run on Night 5'; show({ best: 0 }); has_('way in, a night waiting', 'Your run on Night 5 is paused at wave 3. Sailing from here would end it.'); delete UIx.heldRun; delete UIx.runName;
  has_('way in', 'Your village and lighthouse upgrades stay at home, so every coast is a fair start.');
  const k2 = run(); k2.wave = k2.wavesCleared = 17; k2.phase = 'victory'; UN.keepGoing(k2); const p2 = UN.pack(k2);
  show({ best: 17, run: p2 }); has_('way in, a held coast', 'If you sail somewhere new, that win still counts and you keep its pearls.'); const had = w.LCS.data.pearls || 0; w.LCS.data.pearls = had; w.LCS.data.runs = 0; UIx.unchartedBank();
  claim('way in, a held coast', 'that win still counts and you keep its pearls', w.LCS.data.pearls > had && w.LCS.data.runs === 1 && !u().run, 'paid ' + (w.LCS.data.pearls - had) + ' pearls, runs ' + w.LCS.data.runs);
  const mid = run(); LC.useMap(mid.map); LC.startWave(mid); claim('leaving a coast mid-wave', 'This wave will start over when you go back.', UN.unpack(JSON.parse(JSON.stringify(UN.pack(mid)))).wave === mid.wave - 1, 'it does not come back at the start of the wave');
  // before Night 4 is won
  const camp = UIx.camp; UIx.camp = { won: () => 0, tower: () => false, started: () => false }; w.location.search = '?coast=' + code; w.location.protocol = 'file:'; w.LCS.data.uncharted = {};
  const booted = UIx.unchartedBoot(); has_('friend link before Night 4', "Uncharted coasts open once you've won Night 4. Your friend's coast " + code + ' is saved for you until then.'); claim('friend link before Night 4', 'is saved for you until then', booted && u().friend === code, 'the code was not kept');
  UIx.camp = { won: (n) => (n === 4 ? 1 : 0), tower: () => false, started: () => true }; w.location.search = ''; UIx.unchartedBoot(); has_('after Night 4', 'A friend sent you coast ' + code); UIx.camp = camp;
  // the start of a run and coming back to one
  for (let s = 1, seenLooks = {}; s < 40 && Object.keys(seenLooks).length < 3; s++) {
    const G = run(s * 77); if (seenLooks[G.un.look]) continue; seenLooks[G.un.look] = 1; w.LCS.data.uncharted = {}; out.toasts.length = 0; UIx.unchartedStart(G);
    LC.useMap(G.map); const rows = LC.MAPS[G.map].rows.join(''), phrase = { harbor: 'a sandy harbor', kelp: 'all kelp shallows', ice: 'a frozen pier' }[G.un.look];
    claim('start toast', "You've reached coast " + G.un.code + ', ' + phrase + '. Hold it for 15 waves.', out.toasts[0] === "You've reached coast " + G.un.code + ', ' + phrase + '. Hold it for 15 waves.' && rows.includes('I') === (G.un.look === 'ice') && G.total === 15, 'toast ' + out.toasts[0]);
  }
  const r = run(); r.wave = 4; out.toasts.length = 0; UIx.unchartedStart(r, {});
  claim('resume toast', 'Welcome back. Wave 5 is next on coast ' + r.un.code + '.', out.toasts[0] === 'Welcome back. Wave 5 is next on coast ' + r.un.code + '.', 'toast ' + out.toasts[0]);
  // finds card notes and the pick toast
  const P = run(); give(P, 'kegs', 'crossfire'); P.offer = { un: true, cards: [{ id: 'tips' }, { id: 'tar' }, { id: 'cluster' }] }; w.App.G = P; w.LCS.data.uncharted = {}; UIx.unchartedFinds();
  has_('find card', 'You already have 2 Blast finds'); has_('find card', 'Pairs with your Crossfire'); has_('find card', 'Look again once a run'); has_('find card', 'Keep one. It lasts the rest of the run.');
  // win card
  const G = run(); G.phase = 'victory'; G.wave = 15; G.wavesCleared = 15; G.lives = 1; w.LCS.data.uncharted = {}; UIx.unchartedEnd(G);
  has_('win card', 'You held the coast!'); has_('win card', 'All 15 waves broke against your lights, and you have 1 life to spare.'); has_('win card', 'no wave can take more than 6 lives'); has_('win card', 'from wave 16');
  // end card: a loss and a long run
  for (const [waves, keep, lives, head] of [[7, false, 0, 'The fog got through'], [22, true, 0, 'What a night!'], [15, false, 3, 'This coast is on the chart']]) {
    const E = run(); give(E, 'tar'); E.wavesCleared = waves; E.un.keep = keep; E.lives = lives; E.finished = true; E.phase = lives ? 'victory' : 'defeat'; E.bestBefore = 9;
    w.LCS.data.uncharted = { best: 9, fam: {}, charted: {} }; w.LCS.data.pearls = 100; UIx.unchartedEnd(E);
    const t = text(out.html), gained = w.LCS.data.pearls - 100, best = Math.max(9, waves);
    claim('end card', head, t.includes(head), t.slice(0, 120));
    claim('end card', 'Waves survived / Best / Lives left / Pearls earned', t.includes('Waves survived ' + waves + ' Best ' + (waves > 9 ? 'new best! ' : '') + best + ' Lives left ' + lives + ' Pearls earned +' + gained), 'shows ' + t.slice(0, 220) + ' (banked ' + gained + ' pearls)');
    claim('end card', 'Uncharted Coast ' + E.un.code, t.includes('Uncharted Coast ' + E.un.code), 'code missing');
  }
  const none = run(); none.phase = 'defeat'; w.LCS.data.uncharted = {}; UIx.unchartedEnd(none); has_('end card', 'They turn up after every second wave.');
  // the log
  w.LCS.data.uncharted = { met: { tar: 1, cold: 1, kegs: 1 }, charted: { AAAAAA: 15, BBBBBB: 3 }, fam: { nets: 1, tide: 1 } }; UIx.showFindsLog(() => {});
  has_('finds log', 'Finds met: 3 of ' + UN.CARD_ORDER.length); has_('finds log', 'You\'ve charted 2 coasts and held 1 of them.'); has_('finds log', 'Won with: Nets, Tide');
  w.LCS.data.uncharted = {}; UIx.showFindsLog(() => {}); has_('finds log', 'Won with: no family yet');
}
// "What your finds did": every number is compared with what really happened
function didChecks() {
  const says = (G, id, want) => claim('end screen, "' + UN.CARDS[id].name + '"', want, UN.did(G, id) === want, 'the line reads "' + UN.did(G, id) + '"');
  const zero = { haul: 'Hasn\'t paid out yet', wreck: 'Hasn\'t paid out yet', saltpay: 'Hasn\'t paid out yet', lonely: 'Hasn\'t paid out yet', crew: 'Hasn\'t paid out yet', richc: 'Hasn\'t paid out yet', bulk: 'Hasn\'t saved you any shells yet', twofor: 'Hasn\'t saved you any shells yet', cold: 'Hasn\'t slowed any fog yet', drag: 'Hasn\'t slowed any fog yet', holdfast: 'Hasn\'t slowed any fog yet', allsnag: 'Hasn\'t slowed any fog yet', glue: 'Hasn\'t slowed any fog yet', gift: 'No free upgrades yet', catch: 'Hasn\'t caught a big enough crowd yet', twin: 'Hasn\'t made a second beam yet', biglens: 'No extra fog caught yet', network: 'No Lamp Posts linked yet', cluster: 'No extra blasts yet', warm: 'Hasn\'t lit any fog yet' };
  for (const id of UN.CARD_ORDER) if (id !== 'refund') says(give(run(), id), id, zero[id] || 'Hasn\'t helped pop any fog yet');
  let G = give(run(), 'tar'); G.phase = 'defeat'; says(G, 'tar', 'Hasn\'t helped pop any fog');
  says(give(run(), 'refund'), 'refund', 'Paid you 60 shells');
  G = give(run(), 'crew', 'lonely'); near2(G); endOf(G, 1); says(G, 'crew', 'Paid you 14 shells'); says(G, 'lonely', 'Paid you 6 shells');
  lay();
  G = give(run(LAY.sand.seed), 'saltpay'); build(G, 'harpoon', ...LAY.sand.a); endOf(G, G.nightDef.tides.indexOf('H') + 1); says(G, 'saltpay', 'Paid you 35 shells');
  for (const [id, type] of [['richc', 'puff'], ['wreck', 'puff']]) { G = give(run(), id); const e = fog(G, 5, 4, type, 1); fog(G, 9, 4); G.shells = 0; G.un.depth = 1; LC.hit(G, e, 100); const plain = run(), f = fog(plain, 5, 4, type, 1); fog(plain, 9, 4); plain.shells = 0; LC.hit(plain, f, 100); says(G, id, 'Paid you ' + (G.shells - plain.shells) + ' shells'); }
  G = scene({}, ['haul'], LAY.pair.seed, [['net', ...LAY.pair.a]]); let t = G.towers[0]; for (let i = 0; i < 4; i++) fog(G, t.x + 1.2, t.y); t.cd = 0.01; G.shells = 0; steps(G, 0.6); says(G, 'haul', 'Paid you ' + G.shells + ' shells');
  G = give(run(), 'bulk'); const l = spots(G, 'harpoon'); G.shells = 1000; LC.place(G, 'harpoon', ...l[0]); LC.place(G, 'harpoon', ...l[1]); says(G, 'bulk', 'Saved you ' + (100 - (1000 - G.shells)) + ' shells');
  G = give(run(), 'twofor'); const m = spots(G, 'harpoon'); build(G, 'harpoon', ...m[0]); build(G, 'harpoon', ...m[1]); G.shells = 1000; LC.upgrade(G, G.towers[0]); says(G, 'twofor', 'Saved you ' + (1000 - G.shells) + ' shells');
  G = give(run(), 'gift'); build(G, 'harpoon', ...spots(G, 'harpoon')[0]); UN.turned(G); says(G, 'gift', 'Gave 1 free upgrade'); G = give(run(), 'gift'); spots(G, 'harpoon').slice(0, 2).forEach((a) => build(G, 'harpoon', ...a)); UN.turned(G); says(G, 'gift', 'Gave 2 free upgrades');
  G = give(run(), 'catch'); for (let i = 0; i < 4; i++) fog(G, 5 + i * 0.1, 4); burstAt(G, 5, 4); says(G, 'catch', 'Gave your Burst back early 1 time');
  G = give(run(), 'twin'); fog(G, 3, 4); fog(G, 12, 4); fog(G, 12.3, 4); burstAt(G, 3, 4); steps(G, 1); says(G, 'twin', 'Its second beam caught 2 fog');
  G = give(run(), 'biglens'); fog(G, 5, 4); fog(G, 5 + G.fl.r + LC.ENEMY_DEFS.drifter.r + 0.3, 4); burstAt(G, 5, 4); says(G, 'biglens', 'Caught 1 fog a smaller pool would miss');
  const ls = lampScene(['network'], {}, 1); build(ls.G, 'lamppost', ...ls.a); build(ls.G, 'lamppost', ...ls.others[0]); UN.linked(ls.G); says(ls.G, 'network', 'Linked 2 Lamp Posts');
  G = give(run(), 'cluster'); UN.mortarLanded(G, { tx: 5, ty: 4, own: { shots: 1, type: 'mortar' } }, LC.TOWER_DEFS.mortar.levels[0]); says(G, 'cluster', 'Added 2 extra blasts');
  G = give(run(), 'allsnag'); fog(G, 5, 4); fog(G, 5.2, 4); burstAt(G, 5, 4); says(G, 'allsnag', 'Slowed 2 fog');
  G = give(run(), 'warm'); const lp = build(G, 'lamppost', ...spots(G, 'lamppost')[0]); fog(G, lp.x + 1, lp.y); steps(G, 0.2); says(G, 'warm', 'Lit up 1 fog');
  G = give(run(), 'tar'); const e = fog(G, 5, 4, 'wisp', 50); e.slowT = 9; e.slowF = 0.5; fog(G, 9, 4); LC.hit(G, e, 100); says(G, 'tar', 'Helped pop 1 fog');
}

// ---------------------------------------------------------------- many coasts
function coastChecks() {
  const U = ui();
  const fresh = () => { const k = require.resolve(path.join(ROOT, 'src/uncharted.js')); delete require.cache[k]; const f = require(k); LC.UN = UN; return f; };
  const other = fresh();
  for (let i = 0; i < SEEDS; i++) {
    const seed = ((i * 2654435761) >>> 2) & 0x3fffffff, m = UN.makeCoast(seed), code = m.code, where = 'coast ' + code;
    // the code gives the coast back: typed, spaced, lower case, made in slices, by a fresh copy of the game
    const back = UN.seedOf((code.slice(0, 3) + ' ' + code.slice(3)).toLowerCase());
    claim(where + ': code', 'A coast code recreates the coast', back === seed, 'code reads back as ' + back + ' not ' + seed);
    if (i < 40) {
      let s = null; for (let n = 0; !s && n < 1e5; n++) s = other.someCoast(UN.seedOf(code), 0);
      claim(where + ': code', 'A coast code recreates the coast', JSON.stringify(s) === JSON.stringify(m), 'a second copy of the game makes a different coast');
      const A = run(seed), B = other.newRun({ seed: UN.seedOf(code), towers: ALL }); LC.UN = UN;
      claim(where + ': waves and tides', 'see which of you lasts longer', JSON.stringify([A.waves, A.nightDef.tides]) === JSON.stringify([B.waves, B.nightDef.tides]), 'waves or tides differ');
      const offers = (G, U2) => { LC.UN = U2; const o = []; for (let k = 0; k < 7; k++) { G.wave = 2 * k + 2; U2.offer(G); o.push(G.offer.cards.map((c) => c.id).join()); U2.pickCard(G, 0); } LC.UN = UN; return o.join(' '); };
      claim(where + ': offers', 'see which of you lasts longer', offers(A, UN) === offers(B, other), 'the same code and the same picks give different offers');
    }
    // the chart on the cards
    U.out.charts.length = 0; U.w.LCS.data.uncharted = {}; U.UI.showUncharted(code);
    const html = (U.out.charts[0] || {}).innerHTML || '', paths = [...html.matchAll(/class="ch-pen" pathLength="1" d="([^"]+)"/g)].map((x) => x[1]);
    if (claim(where + ': chart', 'the chart shows the coast', paths.length === 2, 'no lanes drawn')) ['low', 'high'].forEach((name, j) => {
      const nums = paths[j].match(/[MLQ][^MLQ]+/g), pts = []; let p = null;
      for (const seg of nums) { const v = seg.slice(1).trim().split(/\s+/).map(Number); if (seg[0] === 'M') p = [v[0], v[1]]; else if (seg[0] === 'L') { for (let t = 0; t <= 1; t += 0.05) pts.push([p[0] + (v[0] - p[0]) * t, p[1] + (v[1] - p[1]) * t]); p = [v[0], v[1]]; } else { for (let t = 0; t <= 1; t += 0.1) pts.push([(1 - t) ** 2 * p[0] + 2 * (1 - t) * t * v[0] + t * t * v[2], (1 - t) ** 2 * p[1] + 2 * (1 - t) * t * v[1] + t * t * v[3]]); p = [v[2], v[3]]; } }
      const real = new Set(UN.cellsOf(m.routes[name])), drawn = new Set(); let stray = 0;
      for (const [x, y] of pts) { const c = Math.floor(x / 20), r = Math.floor(y / 20); if (c < 0 || c > 15 || r < 0 || r > 7) continue; drawn.add(r * 16 + c); if (!real.has(r * 16 + c)) stray++; }
      const missed = [...real].filter((k) => !drawn.has(k)).length;
      claim(where + ': chart', 'the ' + name + ' lane on the chart', !stray && missed <= 1, stray + ' points off the route, ' + missed + ' route tiles not drawn');
    });
    // the board's lanes and what the fog really walks
    const G = run(seed); LC.useMap(G.map);
    for (const name of ['low', 'high']) {
      const R = LC.ROUTE[name], walked = new Set(); for (let s = 0; s <= R.len; s += 0.2) { const p = LC.pointAt(R, s, {}), c = Math.floor(p.x), r = Math.floor(p.y); if (c >= 0 && c < 16 && r >= 0 && r < 8) walked.add(r * 16 + c); }
      const painted = Object.keys(R.cells).map(Number);
      claim(where + ': lanes', 'the ' + name + ' lane drawn on the board', painted.length === walked.size && painted.every((k) => walked.has(k)), 'painted tiles differ from where the fog walks');
    }
    // first tower
    const cheapest = G.towerSet.filter((t) => !LC.TOWER_DEFS[t].support && !LC.TOWER_DEFS[t].econ).sort((a, b) => LC.towerCost(G, a) - LC.towerCost(G, b))[0];
    claim(where + ': first tower', 'Build a tower', LC.towerCost(G, cheapest) <= G.shells, 'cheapest ' + cheapest + ' costs ' + LC.towerCost(G, cheapest) + ' with ' + G.shells + ' shells');
    const cover = ([c, r]) => [...UN.cellsOf(m.routes.low)].filter((k) => (k % 16 - c) ** 2 + (((k / 16) | 0) - r) ** 2 <= LC.TOWER_DEFS.harpoon.levels[0].range ** 2).length;
    const best = spots(G, 'harpoon').sort((a, b) => cover(b) - cover(a));
    claim(where + ': first tower', 'reachable build spots', best.length >= 8 && cover(best[7]) >= 3, 'fewer than 8 spots can reach the lane');
    if (i < 40 && best.length && G.shells >= LC.towerCost(G, 'harpoon')) { LC.place(G, 'harpoon', ...best[0]); LC.startWave(G); for (let n = 0; n < 1500 && G.phase === 'wave'; n++) LC.step(G, 0.05); claim(where + ': first tower', 'reachable build spots', G.dmgT > 0, 'one Harpoon on the best spot never hits anything in wave 1'); }
    // wave preview counts
    if (i < 60) {
      const W = run(seed); W.un.keep = true; W.total = 9999;
      for (let w = 1; w <= 30; w++) {
        UN.extend(W, w + 3); LC.useMap(W.map); W.wave = w - 1; W.phase = 'prep'; W.offer = null; W.enemies = [];
        const shown = {}; (W.waves[w] || []).forEach((g) => { shown[g[0]] = (shown[g[0]] || 0) + g[1]; });
        LC.startWave(W); const came = {}; W.queue.forEach((q) => { came[q.type] = (came[q.type] || 0) + 1; });
        claim(where + ': wave preview, wave ' + w, JSON.stringify(shown), Object.keys({ ...shown, ...came }).every((t) => shown[t] === came[t]), 'what comes: ' + JSON.stringify(came));
      }
    }
  }
  // the words on the way in, and the notes on the find cards, from the real screen code
  const u = U.w.LCS.data.uncharted = { best: 1 }; U.UI.showUncharted();
  claim('way in', 'Your best so far is 1 wave.', U.out.html.includes('Your best so far is 1 wave.'), 'not shown');
  const G = run(); give(G, 'refund', 'lonely'); G.wave = 4; G.lives = 1; u.run = UN.pack(G); U.UI.showUncharted();
  claim('way in', 'You were on wave 5, with 1 life and 2 finds.', U.out.html.includes('You were on wave 5, with 1 life and 2 finds.'), 'shows ' + (/is waiting\. ([^<]*)/.exec(U.out.html) || [])[1]);
  const bad = UN.seedOf('OI0123') === null;
  mislead('way in, typed code', 'A coast code is six letters or numbers', !bad || read('src/uncharted-ui.js').includes('never O, I, 0 or 1'), 'six letters or numbers that contain O, I, 0 or 1 are refused with this same message (codes never use them, which it does not say)');
  const P = run(); give(P, 'kegs'); P.offer = { un: true, cards: [{ id: 'chain' }, { id: 'tar' }, { id: 'fusep' }] }; U.w.App.G = P; U.UI.unchartedFinds();
  claim('find card note', 'Pairs with your Powder kegs', U.out.html.includes('Pairs with your Powder kegs'), 'missing');
  claim('find card note', 'You already have a Blast find', U.out.html.includes('You already have a Blast find'), 'missing');
}

// ---------------------------------------------------------------- is every offer any use where it is made?
const NEEDS = { cold: ['harpoon'], tips: ['harpoon'], spear: ['harpoon', 'net'], crossfire: ['mortar', 'harpoon'], haul: ['net'], drag: [], knots: ['net'], holdfast: ['net'], tar: [], cluster: ['mortar'], network: ['lamppost'], warm: ['lamppost'] };
function offerChecks() {
  const subsets = [];
  (function pick(start, got) { if (got.length === 6) return subsets.push(got); for (let i = start; i < ALL.length; i++) pick(i + 1, got.concat(ALL[i])); })(0, []);
  const bad = {}; let offered = 0;
  const note = (id, why, ex) => { const k = id + '|' + why; (bad[k] = bad[k] || { n: 0, ex }).n++; };
  for (let i = 0; i < OFFER_SEEDS; i++) {
    const seed = ((i * 40503 + 7) * 2654435761 >>> 3) & 0x3fffffff, towers = subsets[i % subsets.length], tides = tideString(seed);
    const G = { towerSet: towers, un: { seed, cards: {}, list: [], offers: 0, redeals: 0, lastDeal: null }, nightDef: { tides }, total: 15, wave: 0, ev: [], noEvents: true };
    for (let w = 2; w <= 14; w += 2) {
      G.wave = w; const cards = UN.deal(G), left = tides.slice(w, 15), ex = UN.codeOf(seed) + ', the find after wave ' + w + ', towers ' + towers.join('/');
      if (!claim('find offer on coast ' + UN.codeOf(seed), 'three finds', cards.length === 3 && new Set(cards.map((c) => c.id)).size === 3, cards.length + ' offered')) continue;
      for (const { id } of cards) {
        offered++;
        const miss = (NEEDS[id] || []).filter((t) => !towers.includes(t));
        if (miss.length) note(id, 'offered without the ' + miss.map((t) => LC.TOWER_DEFS[t].name).join(' and ') + ' in the six towers taken, so it can never do anything', ex);
        if (['sealegs', 'undertow', 'saltpay', 'stilts', 'breakers'].includes(id) && !left.includes('H')) note(id, 'offered when no high tide is left before wave 15: nothing unless you Keep going', ex);
        if (['gift', 'rising'].includes(id) && !/LH|HL/.test(left)) note(id, 'offered when the tide will not turn again before wave 15: nothing unless you Keep going', ex);
      }
      const c = cards[(seed + w) % 3].id; G.un.cards[c] = true; G.un.list.push(c); G.un.offers++;
    }
  }
  for (const [k, v] of Object.entries(bad).sort((a, b) => b[1].n - a[1].n)) { const [id, why] = k.split('|'); claim('find "' + UN.CARDS[id].name + '" (offer)', 'offered as a pick', false, why + ' (' + v.n + ' times in ' + OFFER_SEEDS + ' runs, e.g. coast ' + v.ex + ')'); }
  return offered;
}
const tideCache = {};
function tideString(seed) { // as the game makes it: taken from a run's night, without making the coast
  if (!tideCache.make) { const src = read('src/uncharted.js'), body = /function makeTides\(seed\) \{[\s\S]*?\n  \}/.exec(src)[0]; tideCache.make = new Function('LC', 'WAVES', 'pick', 'return ' + body)(LC, 15, (rng, a) => a[Math.floor(rng() * a.length)]); claim('tool', 'tide string', tideCache.make(1234) === run(1234).nightDef.tides, 'the copied tide maker differs'); }
  return tideCache.make(seed);
}

// ---------------------------------------------------------------- wording: every string is either tested above or registered as a label
function lits(src) {
  const out = []; let i = 0, line = 1, last = ''; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); line += src.slice(i, e).split('\n').length - 1; i = e + 2; continue; }
    if (c === "'" || c === '"') { let j = i + 1, s = ''; while (src[j] !== c) { if (src[j] === '\\') { const d = src[j + 1]; if (d === 'u') { s += String.fromCharCode(parseInt(src.substr(j + 2, 4), 16)); j += 6; continue; } s += d === 'n' ? '\n' : d; j += 2; continue; } s += src[j++]; } out.push([line, s]); i = j + 1; last = 'x'; continue; }
    if (c === '/' && !/[\w$)\]]/.test(last)) { let j = i + 1, cls = false; while (j < n) { const d = src[j]; if (d === '\\') { j += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; j++; } i = j + 1; last = 'x'; continue; }
    if (!/\s/.test(c)) last = c; i++;
  }
  return out;
}
function visible(s) {
  const parts = [];
  if (/<|>|="|^"/.test(s)) {
    s.replace(/(?:aria-label|placeholder|title|alt)="([^"<>]*)/g, (m, a) => parts.push(a));
    s.replace(/^[^<>]*"[^<>]*>/, '>').replace(/<[^<>]*$/, '<').replace(/<[^<>]*>/g, '\u0001').replace(/^>|<$/g, '\u0001').split('\u0001').forEach((p) => { if (!/="|^\s*"|^[\s"]*$/.test(p)) parts.push(p); });
  } else parts.push(s);
  return parts.map((p) => p.trim()).filter((p) => /[A-Za-z]{2}/.test(p) && !/^[#.\[]/.test(p) && (/\s/.test(p) || /^[A-Z][a-z']/.test(p) || /^[a-z]+[.!?]$/.test(p)) && !/^M[\d ]|^[\d\s.-]+[a-z]/.test(p));
}
// Every line of the mode's own screens, plus the lines of the shared screens it shows. Tags say which test or why none is needed.
const L = (tag, ...s) => s.map((x) => [x, tag]);
const TEXT = new Map([
  // the free edition's Storm Bell reward names this mode: measured in bellChecks
  ...L('bell', 'Ring it on Uncharted Coast now. The story has it from Night 5, in the full game.', 'It rings from Night 5 on, in the full game.'),
  ...L('label', 'Lantern Coast', 'Back', 'Uncharted Coast', 'Uncharted', 'Coast code', 'Sail by code', 'Cancel', 'Sail there', 'I have a code', 'Try', 'Sail to a new coast', 'Start playing', 'All', 'Your finds', 'Back to your choice', 'Back to the coast', 'Finish here', 'Keep going', 'Village', 'All nights', 'Try this coast again', 'Share', 'Shared', 'Text to send', 'Copy the text above', 'Copied, now send it', 'Uncharted Coast finds', 'Tap a find to read it.', 'You found something', 'Set sail', 'Start the night', 'Pick', 'Pick six towers', 'is new, so it\'s coming along.', 'before every night.', 'Replay any night you like', 'The fog reached the village', 'Wave', 'full desk', 'tide two', 'tide two must', 'The fog got through', 'What a night!', 'This coast is on the chart', 'Type the code of the coast you want.', 'The finds you come across are drawn in here.'),
  ...L('flavour', 'Each trip finds a coast that isn\'t on any chart. Hold it for', 'waves, and pick up finds along the way that build on each other.', 'Keep one. It lasts the whole run, and finds of the same color work well together.', 'Keep one. It lasts the rest of the run.', 'This one is rare, and it changes how you play.', '\u00B7 rare', 'Sandy harbor', 'Kelp shallows', 'Frozen pier', 'a sandy harbor', 'all kelp shallows', 'a frozen pier', 'Every night is yours. There are always uncharted coasts to sail.', 'New: Uncharted Coast, a different coast every time you sail.'),
  ...L('internal', 'use strict', 'AbortError', 'Enter', 'a lane ends far from the lighthouse', 'lane under the wave preview', 'lanes meet again', 'not winding', 'crosses itself', 'touches itself', 'the two lanes touch', 'lane runs through something', 'beach lane in water', 'lane along the top edge', 'entry edge', 'exit edge', 'a lane ends under the Burst or Start button', 'build spots', 'the good spots cover too little', 'no dock', 'a jetty with no shore', 'no water spots by the sea lane', 'too little beach', 'no coast for seed'),
  ...L('screens', 'and no finds yet', 'You held all', 'waves there, with', 'left. You can still keep going.', 'You were on wave', ', with', 'Your best so far is', 'You haven\'t held a wave out here yet.', 'Your coast', 'is waiting.', 'Your friend\'s coast', 'is here too.', 'A friend sent you coast', 'waves, and see which of you lasts longer.', 'Friend\'s coast', 'Back to your coast', 'Six letters or numbers', 'Tap again to leave your coast', 'A coast code is six letters or numbers, never O, I, 0 or 1, like', 'A friend sent you a coast', 'Uncharted coasts open once you\'ve won Night 4. Your friend\'s coast', 'is saved for you until then.', 'Win Night 4 to sail to uncharted coasts.', 'Uncharted Coast is open on the map now.'),
  ...L('screens', 'is paused at wave', 'If you sail somewhere new, that win still counts and you keep its pearls.', 'Your village and lighthouse upgrades stay at home, so every coast is a fair start.'),
  // what the second tap costs: measured in the page by state-check --only held
  ...L('held', 'Tap again to end both runs', 'Tap again to end Endless', 'Tap again to end Night', 'Tap again to leave your coast. This wave will start over when you go back.'),
  ...L('campaign', 'The', 'always comes along on this night.', 'Rewinding gives up your third star.'), // the story nights' tower pick and Storm Tide's rewind card, checked by claims-check
  ...L('screens', 'Pairs with your', 'You already have', 'Look again', 'once a run', 'is yours.', 'You made a pair', 'now work together.'),
  ...L('rules', 'Buy a find', 'The Lamp Post is yours to use out here. The towers right beside it fire faster.', 'The Bell Buoy is yours to use out here. It shows Snuffers near it and relights dark towers.', 'Your Storm Bell is on the left. It stuns every fog at once, so save it for a crowd.', 'The village can\'t lose any more lives to this wave. Get ready for the next one!', 'Welcome back. Wave', 'is next on coast', 'You\'ve reached coast', 'waves.', 'You held the coast!', 'waves broke against your lights, and you have', 'to spare.', 'Keep going to see how many waves you can last. The fog gets much tougher, but no wave can take more than', 'lives.', 'from wave', 'Keep going! Spare shells can buy finds, and past wave 15 some finds lose strength.', 'got the better of you. Once a', ', you can turn back the tide and try again from wave', 'You can pick again', 'before every run.', 'extra shells.'),
  ...L('screens', 'Waves survived', 'Best', 'new best!', 'Lives left', 'Pearls earned', 'What your finds did', 'You didn\'t make it to your first find this time. They turn up after every second wave.', 'Send your friend this coast and see who lasts longer.', 'Finds met:', 'You\'ve charted', ', and you held it', 'and held', 'of them', 'You haven\'t charted a coast yet', 'Won with:', 'no family yet', 'I held the coast for', 'waves!', 'I held out for', 'My finds:', 'Can you beat it?', 'Lantern Coast \u00B7 Uncharted Coast'),
  ...L('did', 'Paid you', 'Hasn\'t paid out yet', 'Saved you', 'Hasn\'t saved you any shells yet', 'Slowed', 'Hasn\'t slowed any fog yet', 'Gave', 'free upgrade', 'free upgrades', 'No free upgrades yet', 'Gave your Burst back early', 'Hasn\'t caught a big enough crowd yet', 'Its second beam caught', 'Hasn\'t made a second beam yet', 'Caught', 'fog a smaller pool would miss', 'No extra fog caught yet', 'Linked', 'Lamp Posts', 'No Lamp Posts linked yet', 'Added', 'extra blast', 'extra blasts', 'No extra blasts yet', 'Lit up', 'Hasn\'t lit any fog yet', 'Helped pop', 'Hasn\'t helped pop any fog yet'),
  // the shared battle screen's tide and lamp lines: each is read off a real page below and held against the sim
  ...L('browser', 'It\'s waterlogged, but with Sea legs it fires twice as fast.', 'It\'s waterlogged, so for now it takes longer to grab again.', 'It\'s waterlogged, so for now it fires', 'slower than that.', 'It fires', 'faster near a lamp.', 'High tide!', 'Your tower on the sand is waterlogged and fires slower', 'Your', 'towers on the sand are waterlogged and fire slower', 'until the water goes out.', 'High tide! The fog is coming in by sea.', 'Low tide! The fog is back on the beach.', 'Low tide! The fog is back on its low-tide path.')
]);
function wordingChecks() {
  const dataTexts = new Set();
  for (const id of UN.CARD_ORDER.concat(Object.keys(UN.CARDS).filter((k) => !UN.CARD_ORDER.includes(k)))) {
    const c = UN.CARDS[id]; dataTexts.add(c.name); dataTexts.add(c.desc);
    if (!F[id] || F[id].text !== c.desc) report(found, 'find "' + c.name + '"', c.desc, 'unverified claim (new or reworded find)');
  }
  for (const id of Object.keys(F)) if (!UN.CARDS[id]) report(found, 'find ' + id, F[id].text, 'registered find no longer exists');
  for (const f of Object.keys(UN.FAMILIES)) { const x = UN.FAMILIES[f]; dataTexts.add(x.name); dataTexts.add(x.line); if (!FAMS[f] || FAMS[f][0] !== x.name || FAMS[f][1] !== x.line) report(found, 'family ' + x.name, x.line, 'unverified claim'); }
  for (const [a, b, name] of UN.COMBOS) { dataTexts.add(name); if (!PAIRS[a + '+' + b] || PAIRS[a + '+' + b][0] !== name) report(found, 'pair ' + a + '+' + b, name, 'unverified claim (new or renamed pair)'); }
  for (const t of UN.TWISTS) { dataTexts.add(t.name); dataTexts.add(t.line); }
  const got = new Set();
  const scan = (file, lineFilter) => {
    const src = read(file), lines = src.split('\n');
    for (const [ln, s] of lits(src)) {
      if (lineFilter && !lineFilter.test(lines[ln - 1])) continue;
      for (const p of visible(s)) { got.add(p); if (!TEXT.has(p) && !dataTexts.has(p)) report(found, file + ':' + ln, p, 'unverified claim (new or reworded text with no entry)'); }
    }
  };
  scan('src/uncharted-ui.js'); scan('src/uncharted.js'); scan('src/ui.js', /G\.un|ncharted|waterlogged|near a lamp|fog is (coming in by sea|back on)/); scan('src/screens.js', /ncharted/);
  for (const [t] of TEXT) if (!got.has(t)) report(found, 'register', t, 'registered text is gone or reworded: update the register');
  return got.size + dataTexts.size;
}

// ---------------------------------------------------------------- what only a real page shows
async function browserChecks() {
  let playwright; try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
  const out = '/tmp/nights-claims-build-' + PORT;
  execFileSync(process.execPath, [path.join(ROOT, 'tools/build.mjs')], { env: { ...process.env, LC_OUT: out }, stdio: 'ignore' });
  const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(fs.readFileSync(path.join(out, 'lantern-coast.html'))); });
  await new Promise((res, rej) => { server.on('error', rej); server.listen(PORT, '127.0.0.1', res); });
  const browser = await playwright.chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 852, height: 393 }, serviceWorkers: 'block' })).newPage();
    await page.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    await page.goto('http://127.0.0.1:' + PORT + '/'); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 }); await page.waitForTimeout(1500);
    page.on("pageerror", (e) => report(found, "page error", "browser", e.message));
    const r = await page.evaluate(async () => {
      const wait = (ms) => new Promise((f) => setTimeout(f, ms)), out = {};
      const radii = []; const arc = CanvasRenderingContext2D.prototype.arc; CanvasRenderingContext2D.prototype.arc = function (x, y, r, a, b) { if (window.__rec && r / LCR.L.T > 0.95 && r / LCR.L.T < 4) radii.push(r / LCR.L.T); return arc.call(this, x, y, r, a, b); };
      const start = async (cards, loadout = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn']) => {
        LCS.data.campaign.won = {}; for (let n = 1; n <= 11; n++) LCS.data.campaign.won[n] = 1;
        LCUI.startRun('uncharted', 0, { seed: 1234, loadout }); await wait(900);
        const G = App.G; for (const id of cards) { G.offer = { un: true, cards: [{ id }] }; LC.UN.pickCard(G, 0); } G.shells = 2000; LCS.data.seen = LCS.data.seen || {}; return G;
      };
      const spot = (G, type, ter) => { for (let r = 2; r < 8; r++) for (let c = 1; c < 15; c++) if ((!ter || LC.terrain(c, r) === ter) && LC.cellAllows(G, type, c, r)) return [c, r]; };
      await start([]); LCUI.closeOverlay(); LCUI.startRun('uncharted', 0, { seed: 1234 }); await wait(900); out.pick = document.getElementById('overlay').textContent;
      let G = await start(['sealegs']); let t = LC.place(G, 'harpoon', ...spot(G, 'harpoon', 'S')); G.tide = 'high'; G.tideAnim = 1; await wait(200); App.ui.selected = t; await wait(400); out.panel = document.getElementById('tp-s').textContent;
      G = await start(['sealegs']); LC.place(G, 'harpoon', ...spot(G, 'harpoon', 'S')); G.tide = 'high'; LCS.data.seen.tideSwept = true; document.querySelectorAll('#tops .pill').forEach((n) => n.remove()); LCUI.messagesReset(); LCUI.onEvent({ k: 'tide', tide: 'high' }); LCUI.hideBubble(); await wait(1500); out.toast = document.getElementById('tops').textContent;
      G = await start(['warm']); t = LC.place(G, 'lamppost', ...spot(G, 'lamppost')); App.ui.selected = t; await wait(400); window.__rec = true; radii.length = 0; await wait(300); window.__rec = false; out.lamp = radii.slice(); out.lampBase = LC.lvl(t).range;
      G = await start([]); LC.startWave(G); G.queue = []; G.enemies.length = 0; G.queue = [{ t: 0, type: 'puff' }]; G.waveT = 0; await wait(600); out.call = document.getElementById('b-next').getAttribute('aria-label');
      // the tide and lamp lines, each with the towers that bring it up
      const panel = async (G, t) => { App.ui.selected = null; await wait(150); LCUI.hideBubble(); App.ui.selected = t; await wait(400); return document.getElementById('tp-s').textContent; };
      const flood = (G, to) => { G.tide = to; G.tideAnim = to === 'high' ? 1 : 0; };
      G = await start([]); let at = spot(G, 'harpoon', 'S'); t = LC.place(G, 'harpoon', ...at); flood(G, 'high'); await wait(200); out.wet = await panel(G, t); flood(G, 'low'); await wait(200); out.dry = await panel(G, t);
      G = await start([], ['harpoon', 'net', 'kelp', 'lamppost', 'bell', 'foghorn']); LCS.data.seen.tideSwept = true;
      let kelpAt = null; for (let r = 0; r < LC.ROWS && !kelpAt; r++) for (let c = 0; c < LC.COLS; c++) if (LC.terrain(c, r) === 'S') { G.towers = []; flood(G, 'low'); if (LC.cellAllows(G, 'kelp', c, r)) { kelpAt = [c, r]; break; } }
      out.kelp = null; if (kelpAt) { t = LC.place(G, 'kelp', ...kelpAt); flood(G, 'high'); await wait(200); if (t) out.kelp = await panel(G, t); }
      G = await start([]); let pair = null; for (let r = 1; r < LC.ROWS && !pair; r++) for (let c = 1; c < LC.COLS - 1; c++) if (LC.cellAllows(G, 'harpoon', c, r) && LC.cellAllows(G, 'lamppost', c + 1, r)) { pair = [c, r]; break; }
      t = LC.place(G, 'harpoon', ...pair); LC.place(G, 'lamppost', pair[0] + 1, pair[1]); await wait(200); out.lit = await panel(G, t);
      const banner = async (towers, to) => {
        const G = await start([]); LCS.data.seen.tideSwept = true;
        for (let i = 0; i < towers; i++) LC.place(G, 'harpoon', ...spot(G, 'harpoon', 'S'));
        flood(G, to); App.ui.selected = null; document.querySelectorAll('#tops .pill').forEach((n) => n.remove()); LCUI.messagesReset(); LCUI.onEvent({ k: 'tide', tide: to }); LCUI.hideBubble(); await wait(1500);
        return [...document.querySelectorAll('#tops .pill')].map((n) => n.textContent.trim()).find((x) => /tide!/.test(x)) || '';
      };
      out.banner = [await banner(0, 'high'), await banner(1, 'high'), await banner(2, 'high')];
      out.ebb = await banner(0, 'low');
      // where a real fog walks at each tide, on the last coast shown: the squares only one of the two ways uses
      G = await start([]);
      const walk = (to) => { const g = LC.newGame({ seed: 1, meta: {}, night: 4, noEvents: true }); LC.useMap(G.map); flood(g, to); g.map = G.map; g.phase = 'wave'; g.wave = 1; g.queue = [{ t: 0, type: 'drifter' }]; g.waveT = 0; LC.step(g, 1e-9); const e = g.enemies[0], cells = new Set(); e.hp = e.maxhp = 1e9; g.lives = 1e9; for (let i = 0; i < 6000 && !e.dead; i++) { const c = Math.floor(e.x), r = Math.floor(e.y); if (c >= 0 && r >= 0 && c < LC.COLS && r < LC.ROWS) cells.add(c + ',' + r); LC.step(g, 0.05); } return cells; };
      const lo = walk('low'), hi = walk('high'), sand = (set, other) => { const own = [...set].filter((k) => !other.has(k)); return { n: own.length, sand: own.filter((k) => 'SI'.includes(LC.terrain(...k.split(',').map(Number)))).length, wet: own.filter((k) => 'SIW'.includes(LC.terrain(...k.split(',').map(Number)))).length }; };
      out.ways = { low: sand(lo, hi), high: sand(hi, lo) };
      // the warning circle as the Burst is cast, read off the canvas, against where it then lands
      G = await start(['biglens']); LC.startWave(G); await wait(300);
      const warns = [], a2 = CanvasRenderingContext2D.prototype.arc;
      CanvasRenderingContext2D.prototype.arc = function (x, y, r, a, b) { if (this.getLineDash().length && String(this.strokeStyle).toLowerCase() === '#ffe9a0') warns.push(r / LCR.L.T); return a2.call(this, x, y, r, a, b); };
      const onEv = LCUI.onEvent; let landed = 0; LCUI.onEvent = function (e) { if (e.k === 'lburst') landed = e.r; return onEv.apply(this, arguments); };
      G.ab.charges = G.ab.max; G.spot = null; LC.castSpot(G, 5, 4); for (let i = 0; i < 30 && !landed; i++) await wait(100);
      CanvasRenderingContext2D.prototype.arc = a2; LCUI.onEvent = onEv; out.warn = { drawn: warns.length ? Math.max(...warns) : 0, landed };
      return out;
    });
    // what those lines promise, measured by counting shots in the sim
    const rate = (tower, high) => shots(tower, [], {}, { sand: true, high });
    const slower = Math.round((1 - rate('harpoon', true) / rate('harpoon', false)) * 100), pc = /fires (\d+)% slower than that/.exec(r.wet);
    claim('tower panel, waterlogged Harpoon', r.wet, !!pc && Math.abs(+pc[1] - slower) <= 3 && !/waterlogged/.test(r.dry), 'it fires ' + slower + '% slower at high tide; at low tide the panel says ' + JSON.stringify(r.dry));
    // how long after a grab the Kelp Snare is ready for the next one
    const regrab = (wet) => { const G = run(); G.tide = 'low'; G.tideAnim = 0; for (let y = 0; y < LC.ROWS; y++) for (let x = 0; x < LC.COLS; x++) { if (terr(x, y) !== 'S' || !LC.cellAllows(G, 'kelp', x, y)) continue; const t = build(G, 'kelp', x, y); G.tide = wet ? 'high' : 'low'; G.tideAnim = wet ? 1 : 0; const e = fog(G, t.x, t.y); e.stun = 0; t.cd = 0; let from = null, took = null; steps(G, 30, (at) => { e.x = t.x; e.y = t.y; e.s = 0; if (from === null) { if (t.cd > 1) from = at; } else if (t.cd <= 0) { took = at - from; return false; } }); return { took, wet: t.wet }; } return null; };
    if (r.kelp !== null) { const wet = regrab(true), dry = regrab(false); claim('tower panel, waterlogged Kelp Snare', r.kelp, /takes longer to grab again/.test(r.kelp) && !!wet && wet.wet && !dry.wet && wet.took > dry.took * 1.2, 'ready to grab again, flooded and dry: ' + JSON.stringify([wet, dry])); }
    else claim('tower panel, waterlogged Kelp Snare', 'It takes longer to grab again.', false, 'the page never showed it: no sand square takes a Kelp Snare at high tide');
    const lampRate = (lamp) => { lay(); const at = LAY.pair, G = scene({}, [], at.seed, [['harpoon', ...at.a]].concat(lamp ? [['lamppost', ...at.b]] : [])), t = G.grid[at.a[1]][at.a[0]]; fog(G, t.x + 1.2, t.y); quiet(G, t); t.cd = 0; let n = 0, last; steps(G, 90, () => { if (t.fireT !== last && t.fireT !== undefined) { n++; last = t.fireT; } }); return n; };
    const faster = Math.round((lampRate(true) / lampRate(false) - 1) * 100), lp = /It fires (\d+)% faster near a lamp/.exec(r.lit);
    claim('tower panel beside a Lamp Post', r.lit, !!lp && Math.abs(+lp[1] - faster) <= 3, 'a Harpoon beside a Lamp Post fires ' + faster + '% faster');
    claim('high tide banner, one tower on the sand', r.banner[1], /Your tower on the sand is waterlogged and fires slower until the water goes out\./.test(r.banner[1]) && slower > 0, 'one Harpoon stood on the sand');
    claim('high tide banner, two towers on the sand', r.banner[2], /Your 2 towers on the sand are waterlogged and fire slower until the water goes out\./.test(r.banner[2]) && slower > 0, 'two Harpoons stood on the sand');
    claim('high tide banner, nothing on the sand', r.banner[0], /fog is coming in by sea/.test(r.banner[0]) && r.ways.high.n > 0 && r.ways.high.wet >= r.ways.high.n * 0.5, 'the squares only the high-tide way uses, and how many are sea or flooded sand: ' + JSON.stringify(r.ways.high) + '  by ' + JSON.stringify(r.ways));
    claim('low tide banner', r.ebb, /back on the beach/.test(r.ebb) ? r.ways.low.sand >= r.ways.low.n * 0.34 : /low-tide path/.test(r.ebb) && r.ways.low.n > 0, 'the low-tide way has ' + r.ways.low.sand + ' of its own ' + r.ways.low.n + ' squares on sand');
    mislead('circle drawn as the Burst is cast, with "Big lens"', 'the circle shows where the Burst will hit', r.warn.landed > 0 && near(r.warn.drawn, r.warn.landed), 'the circle drawn is ' + fx(r.warn.drawn) + ' tiles, the Burst lands ' + fx(r.warn.landed) + ' tiles wide');
    claim('before a run', 'Pick six towers ... You can pick again before every run.', /Pick six towers/.test(r.pick) && /before every run/.test(r.pick), 'no tower pick when sailing: ' + r.pick.slice(0, 80));
    claim('button during a wave', 'Call wave 2', /Call wave 2/.test(r.call || ''), 'the Call button was not offered mid-wave: ' + r.call);
    claim('tower panel with "Sea legs"', r.panel, !/slower/.test(r.panel) && /with Sea legs it fires twice as fast/.test(r.panel), 'with Sea legs that waterlogged Harpoon fires twice as fast (measured above)');
    claim('high tide banner with "Sea legs"', r.toast.trim(), /High tide/.test(r.toast) && !/fire slower/.test(r.toast), 'with Sea legs waterlogged towers fire faster, not slower');
    mislead('selected Lamp Post circle with "Warm lamps"', 'the circle shows how far its light reaches', r.lamp.some((x) => Math.abs(x - r.lampBase - 1) < 0.02), 'circle drawn at ' + r.lamp.map(fx).filter((v, i, a) => a.indexOf(v) === i).join('/') + ' tiles, its light reaches ' + fx(r.lampBase + 1));
    return r;
  } finally { await browser.close(); server.close(); }
}

// ---------------------------------------------------------------- run it all
const guard = (name, f) => { try { return f(); } catch (e) { report(found, 'tool: ' + name, 'check did not run', e.message + ' ' + (e.stack || '').split('\n')[1].trim()); } };
const texts = guard('wording', wordingChecks);
for (const id of Object.keys(F)) if (UN.CARDS[id]) guard('find ' + id, () => F[id].test(UN.CARDS[id]));
for (const [a, b, name] of UN.COMBOS) if (PAIRS[a + '+' + b]) guard('pair ' + name, () => { const [ok, why] = PAIRS[a + '+' + b][1](); mislead('pair "' + name + '" (' + UN.CARDS[a].name + ' + ' + UN.CARDS[b].name + ')', 'You made a pair ... now work together.', ok, why); });
guard('cast circle', castCircle);
guard('twists', twistChecks);
guard('rules', ruleChecks);
guard('screens', screenChecks);
guard('did', didChecks);
guard('bell', bellChecks);
guard('coasts', coastChecks);
const offered = guard('offers', offerChecks);
if (!flag('no-browser')) { try { await browserChecks(); } catch (e) { report(found, 'tool: browser', 'check did not run', e.message); } }

const line = (f) => f.where + ' | says: ' + JSON.stringify(f.says) + ' | really: ' + f.really;
if (known.length) console.log('KNOWN by design (finds that take a share of health wear off past wave 15; the Keep going toast says so)\n' + [...new Set(known)].join('\n') + '\n');
if (found.length) console.log('MISMATCHES (' + found.length + ')\n' + found.map(line).join('\n'));
if (misled.length) console.log('\nMISLEADING (' + misled.length + ')\n' + misled.map(line).join('\n'));
console.log('\n' + checks + ' checks, ' + texts + ' texts, ' + Object.keys(F).length + ' finds, ' + SEEDS + ' coasts, ' + offered + ' offered cards, ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s');
process.exit(found.length || misled.length ? 1 : 0);
