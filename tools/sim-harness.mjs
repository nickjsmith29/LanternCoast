// Headless balance harness: node tools/sim-harness.mjs [runs]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const LC = require('../src/sim.js');

const DT = 1 / 30;

// route coverage score for a cell/range (samples both routes)
function coverage(c, r, range, tides) {
  let s = 0;
  const x = c + 0.5, y = r + 0.5;
  for (const tide of tides) {
    const R = LC.ROUTE[tide];
    for (let d = 0; d < R.len; d += 0.25) {
      const p = LC.pointAt(R, d, {});
      if ((p.x - x) ** 2 + (p.y - y) ** 2 <= range * range) s += 0.25;
    }
  }
  return s;
}
function bestCells(G, type, n) {
  const def = LC.TOWER_DEFS[type];
  const range = def.levels[0].range;
  const out = [];
  for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) {
    if (!LC.cellAllows(G, type, c, r)) continue;
    const ch = LC.terrain(c, r);
    const tides = ch === 'S' ? ['low'] : ['low', 'high'];
    const upcomingHigh = G.wave >= 2 && (G.tide === 'high' || LC.tideTurnsIn(G) !== null);
    let s = coverage(c, r, range, tides);
    if (ch === 'S') s *= 0.5;
    if (ch === 'S' && upcomingHigh) s *= 0.3;
    out.push({ c, r, s });
  }
  out.sort((a, b) => b.s - a.s);
  return out.slice(0, n);
}
function nearestEnemyAngle(G) {
  // aim at the lead enemy
  let best = null;
  for (const e of G.enemies) if (!best || e.s > best.s) best = e;
  if (!best) return null;
  return Math.atan2(best.y - LC.LAMP_POS.y, best.x - LC.LAMP_POS.x);
}

// ---- strategies: called every prep tick and every ~0.5s during a wave
const strategies = {
  solo(G, st) { // one harpoon, nothing else
    if (!st.done && G.towers.length === 0) { const b = bestCells(G, 'harpoon', 1)[0]; LC.place(G, 'harpoon', b.c, b.r); st.done = true; }
  },
  sensible(G, st, opts) {
    const useBeam = opts.beam !== false;
    // spend: maintain a mix
    const order = ['harpoon', 'net', 'harpoon', 'mortar', 'harpoon', 'mortar', 'net', 'harpoon', 'mortar', 'harpoon'];
    if (opts.bell) order.splice(4, 0, 'bell');
    let guard = 0;
    while (guard++ < 20) {
      // abandon quiet sand towers: sell if tide high and many exist
      if (G.tide === 'high') {
        const q = G.towers.find(t => LC.isQuiet(G, t));
        if (q && G.phase === 'prep') { LC.sell(G, q); continue; }
      }
      const type = order[st.idx % order.length];
      // upgrade policy: after 4 towers prefer upgrading the best
      if (G.towers.length >= Math.min(14, 4 + Math.floor(st.upg / 2))) {
        const cands = G.towers.filter(t => t.level < 2 && !LC.isQuiet(G, t) && LC.upgradeCost(G, t) <= G.shells);
        cands.sort((a, b) => (a.level - b.level) || (a.type === 'harpoon' ? -1 : 1));
        if (cands.length) { LC.upgrade(G, cands[0]); st.upg++; continue; }
      }
      const cost = LC.towerCost(G, type);
      if (G.shells < cost || G.towers.length >= 14) break;
      const cells = bestCells(G, type, 1);
      if (!cells.length) { st.idx++; if (st.idx > 40) break; continue; }
      if (LC.place(G, type, cells[0].c, cells[0].r)) st.idx++;
      else break;
    }
    if (useBeam && G.phase === 'wave') {
      const a = nearestEnemyAngle(G);
      // human-ish: beam in bursts (about 55% duty), aimed at the lead enemy
      const phase = (G.t % 4.5) / 4.5;
      const rng = st.brng || (st.brng = LC.mulberry(5));
      if (a !== null && !G.beam.over && phase < (+process.env.DUTY || 0.4)) LC.setBeam(G, true, a + (rng() - 0.5) * 0.3);
      else LC.setBeam(G, false);
    } else LC.setBeam(G, false);
  },
  casual(G, st) { // first-timer: random good-ish cells, slow upgrades, short beam bursts, leaves quiet sand towers
    const rng = st.rng || (st.rng = LC.mulberry(11));
    const order = ['harpoon', 'harpoon', 'net', 'harpoon', 'mortar', 'net', 'harpoon', 'mortar'];
    let guard = 0;
    while (guard++ < 8) {
      if (G.towers.length >= 5 && G.towers.length >= 5 + Math.floor(st.upg / 1.5)) {
        const c = G.towers.filter(t => t.level < 2 && !LC.isQuiet(G, t) && LC.upgradeCost(G, t) <= G.shells);
        if (c.length) { LC.upgrade(G, c[Math.floor(rng() * c.length)]); st.upg++; continue; }
      }
      const type = order[st.idx % order.length];
      if (G.shells < LC.towerCost(G, type) + 10 || G.towers.length >= 12) break;
      const cells = bestCells(G, type, 12);
      if (!cells.length) break;
      const pick = cells[Math.floor(rng() * Math.min(cells.length, 12))];
      if (LC.place(G, type, pick.c, pick.r)) st.idx++; else break;
    }
    if (G.phase === 'wave') {
      const a = nearestEnemyAngle(G);
      const phase = (G.t % 5) / 5;
      if (a !== null && !G.beam.over && phase < 0.3) LC.setBeam(G, true, a + (rng() - 0.5) * 0.25); else LC.setBeam(G, false);
    }
  },
  sloppy(G, st) { // places random buildable harpoons/nets, never upgrades, no beam
    const rng = st.rng || (st.rng = LC.mulberry(7));
    for (let i = 0; i < 6; i++) {
      const type = rng() < 0.6 ? 'harpoon' : 'net';
      if (G.shells < LC.towerCost(G, type) || G.towers.length >= 7) break;
      for (let k = 0; k < 30; k++) {
        const c = Math.floor(rng() * 8), r = 2 + Math.floor(rng() * 11);
        if (LC.place(G, type, c, r)) break;
      }
    }
  }
};

function run(name, seed, opts = {}) {
  const meta = opts.meta || {};
  const G = LC.newGame({ seed, meta, daily: opts.daily || null, noEvents: true });
  const st = { idx: 0, upg: 0 };
  const strat = strategies[name];
  let acc = 0, guard = 0, lastWave = 0;
  while (G.phase !== 'victory' && G.phase !== 'defeat' && guard++ < 300000) {
    if (G.phase === 'prep') {
      strat(G, st, opts);
      (st.log = st.log || []).push(G.lives);
      LC.startWave(G);
    }
    strat(G, st, opts);
    for (let i = 0; i < 15; i++) {
      LC.step(G, DT);
      if (G.phase !== 'wave') break;
    }
    if (G.t > 3000) break;
  }
  const r = LC.result(G);
  if (process.env.VERBOSE) console.log(name, 'lives by wave', st.log && st.log.join(' '));
  if (process.env.VERBOSE) console.log('  end: towers', G.towers.map(t=>t.type[0]+(t.level+1)).join(' '), 'shells', G.shells);
  return { wave: G.wave, won: r.won, lives: G.lives, time: G.t, cleared: G.wavesCleared, towers: G.towers.length };
}

const runs = +process.argv[2] || 5;
const configs = [
  ['casual', {}],
  ['casual (bell unlocked)', { _s: 'casual', meta: { chapel: 1 } }],
  ['solo', {}],
  ['sloppy', {}],
  ['sensible (no beam)', { beam: false, _s: 'sensible' }],
  ['sensible (bell, no beam)', { _s: 'sensible', bell: true, beam: false, meta: { chapel: 1 } }],
  ['sensible (beam)', { _s: 'sensible' }],
  ['sensible (beam, bell)', { _s: 'sensible', bell: true, meta: { chapel: 1 } }],
  ['sensible (daily)', { _s: 'sensible', daily: LC.dailyInfo('2026-12-18') }],
];
for (const [label, o] of configs) {
  const s = o._s || label;
  const res = [];
  for (let i = 0; i < runs; i++) res.push(run(s, 100 + i, o));
  const wins = res.filter(r => r.won).length;
  const avgW = res.reduce((a, r) => a + r.cleared, 0) / runs;
  const avgL = res.reduce((a, r) => a + r.lives, 0) / runs;
  const avgT = res.reduce((a, r) => a + r.time, 0) / runs;
  console.log(label.padEnd(24), 'wins', wins + '/' + runs, ' waves cleared', avgW.toFixed(1), ' lives left', avgL.toFixed(1), ' time', (avgT / 60).toFixed(1) + 'm', ' reached', res.map(r => r.wave).join(','));
}
