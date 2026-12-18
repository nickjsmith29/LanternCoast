// Shared helpers for the playtest lab: sim access, RNG helpers, placement scoring,
// action accounting and small stats utilities. Nothing here touches src/.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import path from 'path';
// LC_SIM=path/to/sim.js loads a tuned copy of the sim instead, for A/B tests of balance changes.
export const SIM_PATH = process.env.LC_SIM ? path.resolve(process.env.LC_SIM) : '../../src/sim.js';
export const LC = require(SIM_PATH);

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
  const key = c + ',' + r + ',' + range;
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

// Ranked list of legal cells (shell cost ignored) for a tower type.
export function rankCells(G, type, opts = {}) {
  const range = LC.TOWER_DEFS[type].levels[0].range;
  const same = opts.spread ? G.towers.filter(t => t.type === type) : [];
  const out = [];
  for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) {
    if (!LC.cellAllows(G, type, c, r)) continue;
    const cov = coverageBoth(c, r, range);
    // sand towers are waterlogged (x0.6 fire rate) while the tide is high; a tide-aware player discounts that
    let s = LC.terrain(c, r) === 'S' && opts.tideAware ? cov.low + 0.6 * cov.high : cov.low + cov.high;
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
export function makeAct(G) {
  const a = {
    placed: 0, upgraded: 0, sold: 0, spent: 0, refund: 0, lensBought: 0,
    reset() { a.placed = a.upgraded = a.sold = a.spent = a.refund = a.lensBought = 0; },
    place(type, c, r) { const t = LC.place(G, type, c, r); if (t) { a.placed++; a.spent += t.spent; } return t; },
    upgrade(t) { const cost = LC.upgradeCost(G, t); const ok = LC.upgrade(G, t); if (ok) { a.upgraded++; a.spent += cost; } return ok; },
    sell(t) { const v = LC.sell(G, t); a.sold++; a.refund += v; return v; },
    lens() { const cost = LC.lensCost(G); const ok = LC.buyLens(G); if (ok) { a.lensBought++; a.spent += cost; } return ok; }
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
    if (type === 'bell' && !G.bellOK) continue;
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
