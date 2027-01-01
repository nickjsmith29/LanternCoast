// The tide turning in the middle of a wave (newGame option midTide): what it does to the bots, and whether the fog paths
// stay sound. Every step of every run is checked (no jump, nothing stuck, nothing off the road, nothing leaks twice, every
// wave ends); the process exits 1 if any check fails.
//   node tools/playtest/midtide.mjs [--nights 5,7,10,17,24] [--bots newcomer,casual,skilled] [--modes off,trunk,all]
//                                   [--runs 200] [--json out.json] [--stress]
// --stress (pathing only, the tables mean nothing): fog five times as tough and 9999 lives, so plenty of it gets past the
// fork and walks back, with Drifter splits and Foghorn shoves on those roads.
// A mode is off | trunk | all, with optional @0.25 (turn once that share of the wave is in; default 0.5) and +movewarn
// (an experiment: the free Move is held back through prep and used when the warning comes). Run i has seed 1000 + i.
import fs from 'fs';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { fileURLToPath } from 'url';
import { LC } from './common.mjs';
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';

const SHOOTERS = ['harpoon', 'net', 'mortar', 'bell', 'foghorn', 'crabpot'], PUSH = 3.6; // 3.6: the longest Foghorn shove
function reach(G, x, y) { // how many shooting towers have this spot in range
  let n = 0;
  for (const t of G.towers) {
    if (!SHOOTERS.includes(t.type)) continue;
    const d2 = (t.x - x) ** 2 + (t.y - y) ** 2, r = LC.towerRange(G, t), m = LC.lvl(t).minRange || 0;
    if (d2 <= r * r && d2 >= m * m) n++;
  }
  return n;
}
function roadUnderFire(G, R, s) { // what is left of a road from s: tiles within reach of any tower, and tower-tiles
  let tiles = 0, tt = 0; const p = {};
  for (let d = s + 0.125; d < R.len; d += 0.25) { LC.pointAt(R, d, p); const n = reach(G, p.x, p.y); if (n) tiles += 0.25; tt += n * 0.25; }
  return { tiles, tt };
}
// the bots' haulStep, for a move made during the warning instead of in prep
function moveNow(G) {
  const lane = LC.ROUTE[LC.tideFor(G, G.wave) === 'high' ? 'high' : 'low'];
  const cov = (x, y, rg) => { let n = 0; for (const k in lane.cells) if ((k % LC.COLS + 0.5 - x) ** 2 + (((k / LC.COLS) | 0) + 0.5 - y) ** 2 <= rg * rg) n++; return n; };
  let worst = null, ws = 1e9;
  for (const t of G.towers) { if (['lamppost', 'tidemill', 'kelp', 'crabpot'].includes(t.type)) continue; const s = cov(t.x, t.y, LC.towerRange(G, t)); if (s < ws) { ws = s; worst = t; } }
  if (!worst) return;
  const rg = LC.towerRange(G, worst), cand = [];
  for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) cand.push({ c, r, s: cov(c + 0.5, r + 0.5, rg) });
  cand.sort((a, b) => b.s - a.s);
  for (const k of cand) { if (k.s < ws + 3) break; if (LC.haul(G, worst, k.c, k.r)) return; }
}

const realStep = LC.step, realReady = LC.haulReady;
function play(job) {
  const p = personas().find((q) => q.id === job.bot), m = /^(off|trunk|all)(?:@([\d.]+))?(\+movewarn)?$/.exec(job.mode);
  const movewarn = !!m[3], seen = new Map(), turns = [], fails = [], fog = new Map(), turningWaves = new Set(), cover = { born: 0, shoved: 0 };
  const own = (R) => R !== LC.ROUTE.low && R !== LC.ROUTE.high; // a walk-back road
  let G = null, steps = 0, maxStill = 0;
  const fail = (what, e) => { if (fails.length < 5) fails.push({ what, night: job.night, bot: job.bot, mode: job.mode, run: job.i, wave: G.wave, t: +G.t.toFixed(2), fog: e && [e.id, e.type, +e.s.toFixed(3), e.x, e.y] }); else fails.push(0); };
  LC.haulReady = (g) => (movewarn && g.phase === 'prep' && g.midTide && LC.tideFor(g, g.wave + 1) !== g.tide ? false : realReady(g));
  LC.step = (g, dt) => {
    const before = g.enemies.filter((e) => !e.dead).map((e) => ({ e, s: e.s, x: e.x, y: e.y, R: e.R, pushes: e.pushes, held: e.stun > 0 || e.snare > 0, sm: e.speedMul || 1 }));
    const lives0 = g.lives, turn0 = g.midTurn, at0 = turn0 ? turn0.at : null, tide0 = g.tide;
    realStep(g, dt); steps++;
    const now = new Set(g.enemies);
    let leaked = 0;
    for (const b of before) {
      if (own(b.R) && b.e.pushes > b.pushes) cover.shoved++;
      const e = b.e, ds = e.s - b.s, fwd = e.d.speed * g.speedMul * Math.max(b.sm, e.speedMul || 1) * dt + 1e-6, back = (e.pushes - b.pushes) * PUSH;
      const jump = Math.abs(e.x - b.x) + Math.abs(e.y - b.y);
      if (ds > fwd || ds < -back - 1e-6 || jump > Math.max(fwd, back) + 1e-6) fail('jump', e);
      if (ds <= 1e-9 && e.pushes === b.pushes && !b.held && !(e.stun > 0 || e.snare > 0) && !e.dead && g.phase !== 'defeat') {
        const f = fog.get(e.id); if (f) { f.still++; maxStill = Math.max(maxStill, f.still); if (f.still === 60) fail('stuck', e); }
      } else { const f = fog.get(e.id); if (f) f.still = 0; }
      if (!now.has(e) && e.s >= e.R.len && e.hp > 0) { leaked += e.d.lives; const f = fog.get(e.id); if (f) { if (f.leaked) fail('reached the end twice', e); f.leaked = true; } }
    }
    if (lives0 - g.lives !== Math.min(lives0, leaked)) fail('lives lost do not match the fog that got through', null);
    for (const e of g.enemies) { // a Wisp out of a Drifter (or a giant) is born on its parent's road, at its parent's spot
      if (e.dead || fog.has(e.id) || e.type !== 'wisp' || e.s < 2.5) continue;
      if (!before.some((b) => ((b.e.d.splits && b.e.dead) || b.e.d.boss) && b.e.R === e.R && Math.abs(b.e.s - e.s) < 0.9)) fail('a split came out away from its parent', e);
    }
    for (const e of g.enemies) {
      if (e.dead) continue;
      let f = fog.get(e.id);
      if (!f && own(e.R)) cover.born++;
      if (!f) { f = { wave: g.wave, still: 0, uf: 0, tt: 0, dist: 0, life: 0, s: e.s, leaked: false, last: steps }; fog.set(e.id, f); } else if (f.last < steps - 1) fail('came back', e);
      f.last = steps;
      const q = LC.pointAt(e.R, e.s, {});
      if (Math.abs(q.x - e.x) + Math.abs(q.y - e.y) > 1e-9) fail('off its own route', e);
      const c = Math.floor(e.x), r = Math.floor(e.y);
      if (c >= 0 && c < LC.COLS && r >= 0 && r < LC.ROWS && (!LC.isRouteCell(c, r) || !e.R.cells[r * LC.COLS + c] || (g.grid[r][c] && g.grid[r][c].type !== 'kelp'))) fail('left the road', e); // Kelp is the one tower built on the road
      const n = reach(g, e.x, e.y);
      if (n) { f.uf += dt; f.tt += n * dt; f.dist += Math.max(0, e.s - f.s); }
      f.life += dt; f.s = e.s;
      if (f.switched && !f.passed && f.kind === 'trunk' && e.s > f.fork + 0.5) { f.passed = true; f.turn.seenTrunk++; }
    }
    if (g.midTurn && g.midTurn.at !== null && at0 === null && movewarn && job.bot !== 'newcomer') moveNow(g);
    if (turn0 && !g.midTurn && g.tide !== tide0) { // the tide just turned in the middle of a wave
      const fork = LC.sharedLen(LC.ROUTE.low, LC.ROUTE.high), from = LC.ROUTE[tide0];
      const T = { wave: g.wave, alive: 0, trunk: 0, back: 0, stayed: 0, seenTrunk: 0, kinds: { trunk: [], back: [] } };
      turns.push(T);
      for (const b of before) {
        const e = b.e;
        if (e.dead || !now.has(e)) continue;
        T.alive++;
        if (e.R === b.R) { if (e.s > fork) T.stayed++; continue; }
        const kind = e.R === LC.ROUTE[g.tide] ? 'trunk' : 'back';
        T[kind]++;
        const f = fog.get(e.id); f.switched = true; f.kind = kind; f.turn = T; f.fork = fork;
        const o = roadUnderFire(g, b.R, e.s), n = roadUnderFire(g, e.R, e.s), sp = e.d.speed * g.speedMul;
        T.kinds[kind].push({ dist: e.R.len - b.R.len, time: (e.R.len - b.R.len) / sp, fireTiles: n.tiles - o.tiles, fireTime: (n.tiles - o.tiles) / sp, towerTime: (n.tt - o.tt) / sp });
      }
    }
    if (g.phase === 'prep' && g.midTurn) fail('a turn left over into prep', null);
  };
  const o = { night: job.night, make: (towers) => (G = LC.newGame({ seed: 1000 + job.i, meta: p.meta, noEvents: true, night: job.night, towers, midTide: m[1], midTideAt: m[2] && +m[2], midTideMove: movewarn })) };
  if (job.stress) { o.hp = 5; const make = o.make; o.make = (t) => { make(t); G.lives = 9999; return G; }; }
  const run = runGame(p, job.i, o);
  LC.step = realStep; LC.haulReady = realReady;
  if (G.phase !== 'victory' && G.phase !== 'defeat') fail('a wave never ended (or the run stopped early)', null);
  const first = run.waves.filter((w) => !w.replay && w.tideChanged);
  for (const w of first) turningWaves.add(w.w);
  const inTurn = [...fog.values()].filter((f) => turningWaves.has(f.wave));
  const sum = (k) => inTurn.reduce((a, f) => a + f[k], 0);
  return {
    night: job.night, bot: job.bot, mode: job.mode, i: job.i, won: run.won, clean: run.won && !run.rewindUsed, lost: run.lost,
    turnLost: first.reduce((a, w) => a + w.livesLost, 0), turnWaves: first.length, byWave: first.map((w) => [w.w, w.livesLost]),
    fog: inTurn.length, uf: sum('uf'), tt: sum('tt'), dist: sum('dist'), life: sum('life'),
    turns: turns.map((T) => ({ wave: T.wave, alive: T.alive, trunk: T.trunk, back: T.back, stayed: T.stayed, seen: T.back + T.seenTrunk, kinds: T.kinds })),
    steps, maxStill, cover, fails: fails.filter(Boolean), nfails: fails.length
  };
}

// ---- tables ----
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const se = (a) => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1) / a.length) : 0; };
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-'), f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
const pm = (x, s, d = f1) => `${d(x)}±${d(s)}`;
function table(head, rows) { const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length))); return [head, ...rows].map((r) => r.map((c, i) => (i < 3 ? String(c).padEnd(w[i]) : String(c).padStart(w[i]))).join('  ')).join('\n'); }
export function report(R, nights, bots, modes) {
  const A = [], B = [], C = [], D = [];
  for (const night of nights) for (const bot of bots) {
    const cell = (md) => R.filter((r) => r.night === night && r.bot === bot && r.mode === md), base = cell('off');
    for (const mode of modes) {
      const c = cell(mode); if (!c.length) continue;
      const won = c.map((r) => +r.won * 100), dW = base.length && mode !== 'off' ? c.map((r, i) => (r.won - base[i].won) * 100) : null;
      const dL = base.length && mode !== 'off' ? c.map((r, i) => r.turnLost - base[i].turnLost) : null;
      A.push([night, bot, mode, f1(mean(won)) + '±' + f1(se(won)), dW ? pm(mean(dW), se(dW)) : '', f1(mean(c.map((r) => +r.clean * 100))), pm(mean(c.map((r) => r.turnLost)), se(c.map((r) => r.turnLost)), f2),
        dL ? pm(mean(dL), se(dL), f2) : '', f2(c.reduce((a, r) => a + r.turnLost, 0) / c.reduce((a, r) => a + r.turnWaves, 0)), f2(mean(c.map((r) => r.lost)))]);
      const fg = c.reduce((a, r) => a + r.fog, 0), s = (k) => c.reduce((a, r) => a + r[k], 0) / fg;
      B.push([night, bot, mode, fg, f2(s('life')), f2(s('uf')), f2(s('tt')), f2(s('dist'))]);
      if (mode === 'off') continue;
      const T = c.flatMap((r) => r.turns), n = T.length, avg = (k) => mean(T.map((t) => t[k]));
      C.push([night, bot, mode, n, f1(avg('alive')), f1(avg('trunk')), f1(avg('back')), f1(avg('stayed')), f1(avg('seen')), f1(100 * T.filter((t) => t.seen >= 5).length / n), f1(100 * T.filter((t) => t.seen === 0).length / n)]);
      for (const kind of ['trunk', 'back']) {
        const K = T.flatMap((t) => t.kinds[kind]); if (!K.length) continue;
        D.push([night, bot, mode + ' ' + kind, K.length, f1(mean(K.map((k) => k.dist))), f1(mean(K.map((k) => k.time))), f1(mean(K.map((k) => k.fireTiles))), f1(mean(K.map((k) => k.fireTime))), f1(mean(K.map((k) => k.towerTime))), f1(100 * K.filter((k) => k.fireTime > 0.05).length / K.length), f1(100 * K.filter((k) => k.fireTime < -0.05).length / K.length)]);
      }
    }
  }
  return ['A. Outcome. won% and lives lost in the turning waves, ± standard error; "vs off" is paired by seed. clean = won without Second Tide.',
    table(['night', 'bot', 'mode', 'won%', 'won vs off', 'clean%', 'lost in turning waves', 'vs off', 'per turning wave', 'lost all night'], A),
    '', 'B. Realised, per fog spawned in a turning wave (first attempt and replay): seconds alive, seconds in reach of any tower, tower-seconds, tiles walked in reach.',
    table(['night', 'bot', 'mode', 'fog', 'alive s', 'in reach s', 'tower-s', 'tiles in reach'], B),
    '', 'C. Per mid-wave turn: fog alive, switched on the trunk, turned back, left on the old road, SEEN taking a new road (turned back, or switched and later past the fork).',
    table(['night', 'bot', 'mode', 'turns', 'alive', 'trunk', 'turned back', 'stayed', 'seen', 'seen>=5 %', 'seen 0 %'], C),
    '', 'D. Per switched fog, at the moment of the turn, new road minus old road with the towers then standing: extra tiles and seconds to the end; extra tiles, seconds and tower-seconds in reach; share of fog for which it is more / less time in reach.',
    table(['night', 'bot', 'mode/kind', 'fog', '+tiles', '+s', '+tiles in reach', '+s in reach', '+tower-s', 'more %', 'less %'], D)].join('\n');
}

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(job ? play(job) : process.exit(0)));
else {
  const nights = arg('nights', '5,7,10,17,24').split(',').map(Number), bots = arg('bots', 'newcomer,casual,skilled').split(','), modes = arg('modes', 'off,trunk,all').split(',');
  const N = +arg('runs', 200), jobs = [];
  for (const night of nights) for (const bot of bots) for (const mode of modes) for (let i = 0; i < N; i++) jobs.push({ night, bot, mode, i, stress: process.argv.includes('--stress') });
  const out = new Array(jobs.length); let next = 0, done = 0;
  await new Promise((res, rej) => {
    for (let k = 0; k < 4; k++) {
      const w = new Worker(fileURLToPath(import.meta.url)); let at;
      const feed = () => { if (next < jobs.length) { at = next++; w.postMessage(jobs[at]); } else w.terminate(); };
      w.on('message', (r) => { out[at] = r; if (++done === jobs.length) res(); feed(); }); w.on('error', rej); feed();
    }
  });
  const bad = out.reduce((a, r) => a + r.nfails, 0);
  console.log(`nights ${nights} | ${N} runs per cell, seeds 1000 to ${999 + N}\n`);
  console.log(report(out, nights, bots, modes));
  console.log(`\nPathing: ${out.length} runs, ${out.reduce((a, r) => a + r.steps, 0)} steps checked, ${out.reduce((a, r) => a + r.turns.length, 0)} mid-wave turns; longest unexplained standstill ${Math.max(...out.map((r) => r.maxStill))} steps; ${bad ? bad + ' FAILURES' : 'no failures'}`);
  console.log(`Coverage: ${out.reduce((a, r) => a + r.turns.reduce((x, t) => x + t.trunk, 0), 0)} fog switched on the trunk, ${out.reduce((a, r) => a + r.turns.reduce((x, t) => x + t.back, 0), 0)} turned back, ${out.reduce((a, r) => a + r.cover.born, 0)} born on a walk-back road (splits), ${out.reduce((a, r) => a + r.cover.shoved, 0)} shoves on one`);
  for (const r of out) for (const f of r.fails) console.log('FAIL', JSON.stringify(f));
  if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(out));
  process.exit(bad ? 1 : 0);
}
