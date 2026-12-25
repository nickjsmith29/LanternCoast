// Shared helpers for the playtest lab: sim access, RNG helpers, placement scoring,
// action accounting and small stats utilities. Nothing here touches src/.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import path from 'path';
// LC_SIM=path/to/sim.js loads a tuned copy of the sim instead, for A/B tests of balance changes.
export const SIM_PATH = process.env.LC_SIM ? path.resolve(process.env.LC_SIM) : '../../src/sim.js';
export const LC = require(SIM_PATH);
// LC_TUNE='{"TOWER_DEFS.tidemill.levels.0.income":35}' patches the loaded sim in place (quick balance probes without editing src/).
if (process.env.LC_TUNE) {
  for (const [k, v] of Object.entries(JSON.parse(process.env.LC_TUNE))) {
    const parts = k.split('.'); let o = LC;
    for (const q of parts.slice(0, -1)) o = o[q];
    o[parts[parts.length - 1]] = v;
  }
}

export const cfg = { dt: 1 / 60 }; // fixed sim step; 1/60 matches the real game's STEP in src/main.js (override with --dt)
export const COUNTDOWN = LC.COUNTDOWN || 12;       // auto-start countdown the real game uses between waves

// ---- small utils -------------------------------------------------------------------
export function gauss(rng) { // standard normal from a uniform rng
  let u = 0; while (!u) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}
export function stats(arr) {
  const a = arr.filter(x => x !== null && x !== undefined && !Number.isNaN(x));
  if (!a.length) return { n: 0, mean: null, min: null, max: null };
  let s = 0, mn = Infinity, mx = -Infinity;
  for (const x of a) { s += x; if (x < mn) mn = x; if (x > mx) mx = x; }
  return { n: a.length, mean: s / a.length, min: mn, max: mx };
}
export const mean = arr => stats(arr).mean;
export function fmt(x, d = 1) { return x === null || x === undefined || Number.isNaN(x) ? '-' : (+x).toFixed(d); }

// ---- placement scoring (idea borrowed from tools/sim-harness.mjs) ---------------------
// Route coverage for a cell/range, split by tide, memoised because it is called a lot.
const covCache = new Map();
export function coverageBoth(c, r, range) {
  const key = LC.curMap() + c + ',' + r + ',' + range;
  let v = covCache.get(key);
  if (v) return v;
  v = { low: 0, high: 0 };
  const x = c + 0.5, y = r + 0.5, r2 = range * range;
  for (const tide of ['low', 'high']) {
    const R = LC.ROUTE[tide];
    for (let d = 0; d < R.len; d += 0.25) {
      const p = LC.pointAt(R, d, {});
      if ((p.x - x) ** 2 + (p.y - y) ** 2 <= r2) v[tide] += 0.25;
    }
  }
  covCache.set(key, v);
  return v;
}

// Late-route coverage (second half of the route) for foghorns; water-lane coverage for crab pots.
const lateCache = new Map();
function lateCoverage(c, r, range) {
  const key = 'L' + LC.curMap() + c + ',' + r + ',' + range;
  let v = lateCache.get(key);
  if (v) return v;
  v = { low: 0, high: 0 };
  const x = c + 0.5, y = r + 0.5, r2 = range * range;
  for (const tide of ['low', 'high']) {
    const R = LC.ROUTE[tide];
    for (let d = R.len * 0.5; d < R.len; d += 0.25) {
      const p = LC.pointAt(R, d, {});
      if ((p.x - x) ** 2 + (p.y - y) ** 2 <= r2) v[tide] += 0.25;
    }
  }
  lateCache.set(key, v);
  return v;
}
const waterCache = new Map();
function waterCoverage(c, r, range) {
  const key = 'W' + LC.curMap() + c + ',' + r + ',' + range;
  let v = waterCache.get(key);
  if (v !== undefined) return v;
  v = 0;
  const x = c + 0.5, y = r + 0.5, R = LC.ROUTE.high;
  for (let d = 0; d < R.len; d += 0.25) {
    const p = LC.pointAt(R, d, {});
    const ch = LC.terrain(Math.floor(p.x), Math.max(0, Math.min(LC.ROWS - 1, Math.floor(p.y))));
    if ((ch === 'W' || ch === 'D') && (p.x - x) ** 2 + (p.y - y) ** 2 <= range * range) v += 0.25;
  }
  waterCache.set(key, v);
  return v;
}
// shooting power (dps) of a tower, for placement scoring
function towerDps(G, t) {
  const L = LC.TOWER_DEFS[t.type].levels[t.level];
  if (t.type === 'bell') return L.dmg / L.pulse * 2;
  if (t.type === 'net') return 6;
  if (!L.dmg || !L.rate) return 0;
  return L.dmg * L.rate * (t.type === 'mortar' ? 1.5 : 1);
}
// Foghorn: total dps of the towers that cover the spot enemies are shoved back to, summed over the stretch of route in horn range
function pushValue(G, c, r, range, push) {
  const sh = G.towers.filter(t => SHOOTERS.includes(t.type));
  if (sh.length < 2) return 0;
  const x = c + 0.5, y = r + 0.5, r2 = range * range;
  let v = 0;
  for (const tide of ['low', 'high']) {
    const R = LC.ROUTE[tide];
    for (let d = 0; d < R.len; d += 0.25) {
      const p = LC.pointAt(R, d, {});
      if ((p.x - x) ** 2 + (p.y - y) ** 2 > r2) continue;
      const b = LC.pointAt(R, Math.max(0, d - push), {});
      for (const t of sh) { const tr = LC.towerRange(G, t); if ((t.x - b.x) ** 2 + (t.y - b.y) ** 2 <= tr * tr) v += towerDps(G, t) * 0.25; }
    }
  }
  return v;
}
const NEIGH_W = { harpoon: 1, mortar: 1, net: 0.7, bell: 1, foghorn: 0.8, crabpot: 0.8, kelp: 0.3 };
const SHOOTERS = ['harpoon', 'net', 'mortar', 'bell', 'foghorn', 'crabpot'];

// Ranked list of legal cells (shell cost ignored) for a tower type.
export function rankCells(G, type, opts = {}) {
  const def = LC.TOWER_DEFS[type];
  const range = def.levels[0].range || 1;
  const same = opts.spread ? G.towers.filter(t => t.type === type) : [];
  const lamps = opts.lampAware ? G.towers.filter(t => t.type === 'lamppost') : [];
  const nextTide = LC.tideFor(G, Math.min(G.total, G.wave + 1));
  const out = [];
  for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) {
    if (!LC.cellAllows(G, type, c, r)) continue;
    let s;
    if (type === 'lamppost') {
      s = 0;
      for (const t of G.towers) if (Math.abs(t.c - c) <= 1 && Math.abs(t.r - r) <= 1 && NEIGH_W[t.type]) s += NEIGH_W[t.type] * (1 + 0.25 * t.level);
      if (s < (opts.minCluster || 2)) continue;
      const lampsNear = G.towers.filter(t => t.type === 'lamppost' && (t.c - c) ** 2 + (t.r - r) ** 2 <= 2.5 * 2.5).length;
      s /= 1 + 0.8 * lampsNear;
      s += 0.01 * coverageBoth(c, r, 1.5).low;
    } else if (type === 'tidemill') {
      const cov = coverageBoth(c, r, 2.6);
      s = opts.smartMill === false ? 1 : 5 - Math.min(5, cov.low) + 0.1; // sand away from the route keeps the good cells for towers
    } else if (type === 'foghorn') {
      // a player puts the horn where the fog it shoves back lands in front of the most guns
      const pv = pushValue(G, c, r, range, def.levels[0].push);
      if (pv) { const k = LC.terrain(c, r) === 'S' && opts.tideAware ? 0.8 : 1; s = pv * k; }
      else { const cov = lateCoverage(c, r, range); s = LC.terrain(c, r) === 'S' && opts.tideAware ? cov.low + 0.6 * cov.high : cov.low + cov.high; }
    } else if (type === 'crabpot') {
      s = waterCoverage(c, r, range);
    } else if (type === 'kelp') {
      s = 0;
      for (const t of G.towers) {
        if (!SHOOTERS.includes(t.type)) continue;
        const tr = LC.towerRange(G, t);
        if ((t.x - c - 0.5) ** 2 + (t.y - r - 0.5) ** 2 <= tr * tr) s += (t.level + 1) * (t.type === 'harpoon' || t.type === 'mortar' ? 1 : 0.6);
      }
      const k = r * LC.COLS + c;
      const both = LC.ROUTE.low.cells[k] && LC.ROUTE.high.cells[k];
      if (opts.smartKelp === false) s = 1; else s *= both ? 1.3 : (LC.ROUTE[nextTide].cells[k] ? 1 : 0.2);
    } else {
      const cov = coverageBoth(c, r, range);
      // sand towers are waterlogged (x0.6 fire rate) while the tide is high; a tide-aware player discounts that
      s = LC.terrain(c, r) === 'S' && opts.tideAware ? cov.low + 0.6 * cov.high : cov.low + cov.high;
    }
    if (opts.solo && SHOOTERS.includes(type) && G.towers.some(t => Math.abs(t.c - c) <= 1 && Math.abs(t.r - r) <= 1)) s *= 0.6; // holding a find that pays for elbow room
    if (lamps.length && SHOOTERS.includes(type)) {
      let n = 0;
      for (const t of lamps) if (Math.abs(t.c - c) <= 1 && Math.abs(t.r - r) <= 1) n++;
      if (n) s *= 1 + 0.35 * Math.min(1, n);
    }
    if (same.length) {
      let near = 0;
      for (const t of same) if ((t.c - c) ** 2 + (t.r - r) ** 2 <= 1.5 * 1.5) near++;
      s /= 1 + 0.3 * near;
    }
    if (s > 0) out.push({ c, r, s });
  }
  out.sort((a, b) => b.s - a.s);
  return out;
}

// ---- action accounting -----------------------------------------------------------------
// All bots act through this so the lab can count shells spent / refunded per phase.
// Final-form choice for the bots (LC_BRANCH=a|b forces one branch for balance probes). Armor-heavy upcoming waves favour the heavy form;
// everything else is a stable coin flip per tower.
const BR = process.env.LC_BRANCH;
export function pickBranch(G, t) {
  if (!LC.TOWER_DEFS[t.type].alt) return 0;
  if (BR === 'a') return 0;
  if (BR === 'b') return 1;
  let heavy = 0, light = 0;
  for (let w = G.wave + 1; w <= Math.min(G.total, G.wave + 3); w++) for (const g of (G.waves[w] || [])) {
    const n = g[1]; if (['crawler', 'shellback', 'fogwhale', 'oldfog'].includes(g[0])) heavy += n * (g[0] === 'fogwhale' ? 10 : 1); else light += n;
  }
  const armored = heavy / Math.max(1, heavy + light);
  if (t.type === 'harpoon') return armored > 0.3 ? 0 : 1;
  if (t.type === 'mortar') return armored > 0.4 ? 0 : 1;
  return (t.id * 2654435761 + G.seed) % 2 === 0 ? 0 : 1;
}
export function makeAct(G) {
  const a = {
    placed: 0, upgraded: 0, sold: 0, spent: 0, refund: 0, lensBought: 0,
    reset() { a.placed = a.upgraded = a.sold = a.spent = a.refund = a.lensBought = 0; },
    byType: {}, // gross shells spent over the whole run: towers placed + upgrades, per type, plus 'lens'
    place(type, c, r) { const t = LC.place(G, type, c, r); if (t) { a.placed++; a.spent += t.spent; a.byType[type] = (a.byType[type] || 0) + t.spent; } return t; },
    upgrade(t) { const cost = LC.upgradeCost(G, t); const ok = LC.upgrade(G, t, t.level === 1 ? pickBranch(G, t) : 0); if (ok) { a.upgraded++; a.spent += cost; a.byType[t.type] = (a.byType[t.type] || 0) + cost; } return ok; },
    sell(t) { const v = LC.sell(G, t); a.sold++; a.refund += v; return v; },
    lens() { const cost = LC.lensCost(G); const ok = LC.buyLens(G); if (ok) { a.lensBought++; a.spent += cost; a.byType.lens = (a.byType.lens || 0) + cost; } return ok; }
  };
  return a;
}

// ---- decision richness proxy ---------------------------------------------------------------
// Distinct affordable, meaningful actions available at the start of a prep phase:
//  * one per tower type that is unlocked, affordable and has at least one "meaningful" cell
//    (coverage within 60% of the best cell for that type)
//  * one per tower that can be upgraded right now
//  * one if the next Lighthouse Lens tier is affordable
export function richness(G) {
  let types = 0, cells = 0, upgrades = 0;
  for (const type of LC.TOWER_ORDER) {
    if (!LC.hasTower(G, type)) continue;
    const list = rankCells(G, type, { tideAware: true });
    if (!list.length) continue;
    const meaningful = list.filter(x => x.s >= 0.6 * list[0].s).length;
    if (G.shells >= LC.towerCost(G, type)) { types++; cells += meaningful; }
  }
  for (const t of G.towers) if (t.level < 2 && LC.upgradeCost(G, t) <= G.shells) upgrades++;
  const lens = (LC.lensCost(G) !== null && LC.lensCost(G) <= G.shells) ? 1 : 0;
  return { types, cells, upgrades, lens, actions: types + upgrades + lens };
}

// ---- wave driver shared by the real runner and the optimizer's rollouts ------------------------
// Steps the sim until the wave ends. tickFn is the bot's periodic policy call; onStep may
// return true to abort early (used by rollouts that are already worse than the best plan).
export function driveWave(G, tickFn, tickEvery, onStep, maxSteps = 60000) {
  let since = 0;
  tickFn();
  for (let i = 0; i < maxSteps && G.phase === 'wave'; i++) {
    LC.step(G, cfg.dt);
    since += cfg.dt;
    if (onStep && onStep(G)) return false;
    if (G.phase === 'wave' && since >= tickEvery - 1e-9) { since = 0; tickFn(); }
  }
  return true;
}
