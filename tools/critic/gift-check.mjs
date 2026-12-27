// Uses every Flotsam card the game offers and measures what it really gives, on every campaign night, without and with each
// Village perk and lighthouse upgrade. Nothing is assumed about a card's value: it is picked, then the thing is done.
//   node tools/critic/gift-check.mjs
//   LC_SRC=/some/copy/of/src node tools/critic/gift-check.mjs   run against a scratch copy (to prove a check can fail)
// Fails when: a gift or boost leaves something worse than not taking it (a perk can turn a gift into a loss), a card does not
// deliver its good side at all, or a gift that saves shells saves plainly fewer than Salvage pays.
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const LC = require(path.join(process.env.LC_SRC ? path.resolve(process.env.LC_SRC) : path.join(here, '..', '..', 'src'), 'sim.js'));

const PERKS = ['chapel', 'chapelB', 'netloft', 'netloftB', 'lampA', 'lampB', 'seawall', 'seawallB', 'shipwright', 'shipwrightB'];
const TREE = LC.KEEPER_TREE.map((n) => n.id);
const all = (keys) => Object.fromEntries(keys.map((k) => [k, 1]));
const METAS = [['no perks', {}], ...PERKS.concat(TREE).map((k) => [k, { [k]: 1 }]),
  ['every first perk and upgrade', all(['chapel', 'netloft', 'lampA', 'seawall', 'shipwright', ...TREE])],
  ['every second perk and upgrade', all(['chapelB', 'netloftB', 'lampB', 'seawallB', 'shipwrightB', ...TREE])]];

const cells = () => { const l = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) l.push([c, r]); return l; };
const build = (G, type) => { for (const [c, r] of cells()) { if (LC.cellAllows(G, type, c, r)) { const t = LC.place(G, type, c, r); if (t) return t; } } return null; };
const STATES = [['two Harpoons up', ['harpoon', 'harpoon']], ['one of each tower up', null]];
function game(night, meta, state, card) {
  const G = LC.newGame({ seed: night, meta, night, towers: LC.NIGHTS[night].towers, noEvents: true });
  G.shells = 1e5;
  for (const type of state || G.towerSet) if (LC.hasTower(G, type)) build(G, type);
  G.shells = 500;
  if (card) { G.offer = { cards: [{ id: card }] }; if (!LC.pickFlotsam(G, 0)) throw new Error('could not pick ' + card); }
  return G;
}
// one fog standing still at (x, y), with health to spare
function fog(G, x, y) {
  const n = G.enemies.length, towers = G.towers;
  G.towers = []; G.phase = 'wave'; if (!G.wave) G.wave = 1; G.queue = [{ t: 0, type: 'drifter' }]; G.waveT = 0; LC.step(G, 1e-9); G.towers = towers; G.queue = [];
  const e = G.enemies[n]; e.R = { pts: [{ x: x - 50, y }, { x: x + 50, y }], cum: [0, 100], len: 100, d0: { dx: 1, dy: 0 }, d1: { dx: 1, dy: 0 }, cells: {} }; e.s = 50; e.x = x; e.y = y; e.stun = 1e9; e.hidden = false; e.hp = e.maxhp = 1e9; return e;
}
const steps = (G, secs) => { for (let i = 0; i < secs * 30; i++) LC.step(G, 1 / 30); };

// Each measure does the thing and returns a number where MORE IS BETTER for the player.
const MEASURES = {
  shells: (G) => G.shells,
  lives: (G) => G.lives,
  'Burst charges': (G) => { let n = 0; G.phase = 'wave'; while (n < 9 && LC.castSpot(G, 5, 4)) { n++; G.spot = null; } return n; },
  'Storm Bell speed (seconds to ready, negated)': (G) => { if (!G.ab.bellOK) return 0; G.phase = 'wave'; G.queue = [{ t: 1e9, type: 'wisp' }]; G.waveT = 0; G.ab.bell = 0; LC.castBell(G); let t = 0; while (!LC.bellReady(G) && t < 200) { LC.step(G, 0.1); t += 0.1; } return -Math.round(t); },
  'how much Nets slow': (G) => { const t = build(G, 'net') || G.towers.find((q) => q.type === 'net'); if (!t) return 0; G.towers = [t]; const e = fog(G, t.x + 1.2, t.y); t.cd = 0; let f = 1; for (let i = 0; i < 90; i++) { LC.step(G, 1 / 30); if (e.slowT > 0) f = Math.min(f, e.slowF); } return Math.round((1 - f) * 100); },
  'how wide a Mortar blast reaches': (G) => { const t = G.towers.find((q) => q.type === 'mortar') || build(G, 'mortar'); if (!t) return 0; G.towers = [t]; const a = fog(G, t.x + 2, t.y); a.s = 60; a.R.pts[0].x -= 10; a.R.pts[1].x -= 10; let best = 0; /* a is further along, so it is the one aimed at */ for (let d = 0.3; d < 4; d += 0.1) { G.enemies.length = 1; G.projs.length = 0; const b = fog(G, a.x, a.y + d); t.cd = 0; steps(G, 1.5); if (b.hp < b.maxhp) best = d; else break; t.cd = 1e9; } return Math.round(best * 10) / 10; },
  'how far off a Lamp Post helps': (G) => { G.towers = []; G.grid.forEach((row) => row.fill(null)); G.shells = 1e5; let far = 0; for (const [c, r] of cells()) { if (!LC.cellAllows(G, 'lamppost', c, r)) continue; const lamp = LC.place(G, 'lamppost', c, r); for (const [x, y] of cells()) { const d = Math.hypot(x - c, y - r); if (d <= far || d > 4 || !LC.cellAllows(G, 'harpoon', x, y)) continue; const t = LC.place(G, 'harpoon', x, y); LC.step(G, 1e-9); if (t.buff > 0) far = d; G.towers.pop(); G.grid[y][x] = null; } G.towers.pop(); G.grid[r][c] = null; if (far >= 3) break; } return Math.round(far * 10) / 10; },
  'the wave the tide turns on': (G) => { for (let w = 2; w <= G.total; w++) if (LC.tideFor(G, w) !== LC.tideFor(G, w - 1)) if (w > G.wave + 1) return w; return 99; },
  'shells for popping fog': (G) => { const e = fog(G, 5, 4); const was = G.shells; LC.hit(G, e, 1e12); return G.shells - was; },
  'shells saved on a tower': (G) => { let low = Infinity; const ch = G.nightDef && G.nightDef.challenge; for (const type of G.towerSet) { if (ch && ch.kind === 'noTower' && ch.type === type) continue; const H = Object.assign({}, G, { towers: G.towers.slice(), grid: G.grid.map((r) => r.slice()), shells: 1e5 }); const t = build(H, type); if (t) low = Math.min(low, -(1e5 - H.shells)); } return low === Infinity ? 0 : low; },
  'shells saved on an upgrade': () => 0
};
// what each card is for; every gift and boost is also held against the plain things it must never lower
const GOOD = { salvage: 'shells', driftwood: 'free tower', whetstone: 'free upgrade', lampoil: 'Burst charges', slack: 'the wave the tide turns on', tar: 'how much Nets slow', fuse: 'how wide a Mortar blast reaches', lamps: 'how far off a Lamp Post helps', bellmetal: 'Storm Bell speed (seconds to ready, negated)', thick: 'shells', swift: 'shells for popping fog', wrecker: 'shells' };
const NEVER_LOWER = ['shells', 'lives', 'Burst charges', 'Storm Bell speed (seconds to ready, negated)'];
// what the dearest thing costs, paid for real: shells saved = paid without the card - paid with it
function paid(G, what) {
  const ch = G.nightDef && G.nightDef.challenge, ban = ch && ch.kind === 'noTower' ? ch.type : null;
  const costs = {};
  if (what === 'free tower') for (const type of G.towerSet) {
    if (type === ban) continue;
    const H = Object.assign({}, G, { towers: G.towers.slice(), grid: G.grid.map((r) => r.slice()), shells: 1e5, st: Object.assign({}, G.st), ev: [] });
    if (build(H, type)) costs[type] = 1e5 - H.shells;
  } else G.towers.forEach((t, i) => {
    const H = Object.assign({}, G, { shells: 1e5, st: Object.assign({}, G.st), ev: [], whet: G.whet }), u = Object.assign({}, t);
    if (LC.upgrade(H, u, 0)) costs[t.type + ' ' + i] = 1e5 - H.shells;
  });
  return costs;
}

let checked = 0;
const found = new Map();
const report = (what, where) => { let l = found.get(what); if (!l) found.set(what, (l = [])); l.push(where); };
const done = new Map(); // the same night, perk, state and card give the same numbers: measure once
for (let night = 3; night <= 28; night++) {
  for (const [metaName, meta] of METAS) for (const [stateName, state] of STATES) {
    const G = game(night, meta, state);
    const offered = new Set();
    for (let k = 0; k < 40; k++) { G.offers = k; G.fSeen = {}; G.fDeclined = {}; for (const c of LC.makeOffer(G)) offered.add(c.id); }
    for (const id of offered) {
      const card = LC.FLOTSAM[id], where = 'Night ' + night + ', ' + metaName + ', ' + stateName;
      // what a card gives depends on the night's towers, the map, the tide plan and the perk: skip repeats of all of those
      const key = [id, metaName, stateName, LC.curMap(), G.towerSet.join(), LC.NIGHTS[night].tides, JSON.stringify(LC.NIGHTS[night].challenge || null)].join('|');
      if (done.has(key)) continue;
      done.set(key, 1);
      const measure = (name, withCard) => { const H = game(night, meta, state, withCard ? id : null); return MEASURES[name](H); };
      const good = GOOD[id];
      if (!good) { report('card "' + card.name + '": there is no measure for it, add one to this check', where); continue; }
      checked++;
      if (good === 'free tower' || good === 'free upgrade') {
        const a = paid(game(night, meta, state), good), b = paid(game(night, meta, state, id), good);
        const saved = Math.max(0, ...Object.keys(a).map((k) => a[k] - (b[k] === undefined ? a[k] : b[k])));
        const lost = Object.keys(a).filter((k) => b[k] > a[k]);
        if (lost.length) report('card "' + card.name + '" makes ' + lost[0] + ' dearer', where);
        if (saved < 90 * 0.95) report('card "' + card.name + '" saves at most ' + Math.round(saved / 10) * 10 + ' shells next to Salvage at 90', where);
      } else {
        const a = measure(good, false), b = measure(good, true);
        if (!(b > a)) report('card "' + card.name + '" ' + (b < a ? 'makes ' + good + ' WORSE' : 'gives nothing: ' + good + ' is unchanged') + ' (' + a + ' without, ' + b + ' with)', where);
        if (id === 'salvage' && b - a < 90 * 0.95) report('card "Salvage" pays ' + (b - a) + ' shells', where);
      }
      if (card.kind !== 'bargain') for (const name of NEVER_LOWER) {
        if (name === good) continue;
        const a = measure(name, false), b = measure(name, true);
        if (b < a) report('card "' + card.name + '" lowers ' + name + ' from ' + a + ' to ' + b, where);
      }
    }
  }
}
for (const [what, where] of found) console.log('FAIL ' + what + '  [' + where[0] + (where.length > 1 ? ', and ' + (where.length - 1) + ' more' : '') + ']');
console.log(found.size ? found.size + ' cards that do not give what a gift should' : 'gift check: every card offered gives its good side, and no gift or boost leaves anything worse (' + checked + ' card uses measured)');
process.exit(found.size ? 1 : 0);
