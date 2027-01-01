// Night 5, wave 6, the tide turning from high to low in the middle of the wave: where every fog is on every 1/60 s step for 4 s
// from the turn, as the sim has it and as render.js draws it. Bot games, set up as the test page sets them (tools/mt-pack.mjs).
//   node tools/playtest/midtide-trace.mjs [out.csv] [--seeds 3] [--min 4]      seeds per bot with at least min fog at the turn
// Exit 1 if any fog moves further in a step than its speed allows (a Foghorn shove is listed apart).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { LC } from './common.mjs';
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : +argv.splice(i, 2)[1]; };
const SEEDS = flag('seeds', 3), MIN = flag('min', 4), OUT = argv[0] || path.join(os.tmpdir(), 'midtide-trace.csv');
const STEP = 1 / 60, STEPS = 240;

// the drawing's easing, as render.js has it: stop if it has changed, so this trace never describes an old drawing
const render = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/render.js'), 'utf8');
const EASE = +/var TURN_EASE = ([\d.]+);/.exec(render)[1];
if (!['var on = 2 * tn.v * (G.t - tn.t) * (1 - tk) * (1 - tk); // tiles', 'if (tn.cap === undefined) tn.cap = on;', 'on = Math.min(on, tn.cap);'].every((l) => render.includes(l))) throw new Error('render.js eases a turned fog differently now: update this trace');

const realStep = LC.step;
function trace(bot, i) {
  const p = personas().find((q) => q.id === bot);
  let G = null, rec = null, done = false, FORK = 0;
  LC.step = (g, dt) => {
    const turn0 = g.midTurn, tide0 = g.tide;
    const before = g.enemies.filter((e) => !e.dead).map((e) => ({ e, x: e.x, y: e.y, s: e.s, pushes: e.pushes, R: e.R }));
    realStep(g, dt);
    if (!done && !rec && g.wave === 6 && turn0 && !g.midTurn && tide0 === 'high' && g.tide === 'low') {
      FORK = LC.sharedLen(LC.ROUTE.low, LC.ROUTE.high);
      const alive = before.filter((b) => !b.e.dead);
      rec = { bot, i, n: 0, t0: g.t, alive: alive.length, info: new Map(), rows: [] };
      for (const b of alive) {
        rec.info.set(b.e.id, { s0: b.s, past: b.s > FORK, back: !!b.e.R.back, turn: b.e.R.back ? { t: g.t, dx: LC.pointAt(LC.ROUTE.high, b.s, {}).dx, dy: LC.pointAt(LC.ROUTE.high, b.s, {}).dy, v: b.e.d.speed * g.speedMul } : null });
      }
    }
    if (!rec || done) return;
    const prev = new Map(before.map((b) => [b.e.id, b]));
    for (const e of g.enemies) {
      if (e.dead) continue;
      const b = prev.get(e.id), f = rec.info.get(e.id);
      let dx = e.x, dy = e.y; // in tiles
      const tn = f && f.turn, tk = tn ? (g.t - tn.t) / EASE : 1, held = e.stun > 0 || e.snare > 0;
      if (tk >= 0 && tk < 1) {
        let on = 2 * tn.v * (g.t - tn.t) * (1 - tk) * (1 - tk);
        if (held && tn.cap === undefined) tn.cap = on;
        if (tn.cap !== undefined) on = Math.min(on, tn.cap);
        dx += tn.dx * on; dy += tn.dy * on;
      }
      const back = !!e.R.back, road = back ? 'walk-back high to low' : e.R === LC.ROUTE.low ? 'low' : e.R === LC.ROUTE.high ? 'high' : '?';
      // tiles past the fork along the lower road (negative or empty: not on it yet)
      const low = back && f ? e.s - (2 * f.s0 - FORK) : e.R === LC.ROUTE.low ? e.s - FORK : null;
      const pushed = b ? e.pushes - b.pushes : 0;
      rec.rows.push({ step: rec.n, t: g.t - rec.t0, id: e.id, type: e.type, s: e.s, x: e.x, y: e.y, road, back: back ? 1 : 0, low, atTurn: f ? (f.past ? 'past fork' : 'trunk') : 'born later',
        speed: b ? (e.s - b.s) / dt : null, allowed: e.d.speed * g.speedMul * (e.speedMul || 1), disp: b ? Math.abs(e.x - b.x) + Math.abs(e.y - b.y) : null, pushed, dx, dy, held: held ? 1 : 0, eased: tk >= 0 && tk < 1 ? 1 : 0 });
    }
    if (++rec.n >= STEPS || g.phase !== 'wave') done = true;
  };
  const o = { night: 5, make: (towers) => (G = LC.newGame({ seed: 1000 + i, meta: p.meta, noEvents: true, night: 5, towers, midTide: 'all', midTideAt: 0.75 })) };
  runGame(p, i, o);
  LC.step = realStep;
  return rec;
}

const runs = [];
for (const bot of ['newcomer', 'casual', 'skilled']) {
  let got = 0;
  for (let i = 0; i < 400 && got < SEEDS; i++) { const r = trace(bot, i); if (r && r.alive >= MIN) { runs.push(r); got++; } }
  if (got < SEEDS) console.log(bot + ': only ' + got + ' of 400 seeds had ' + MIN + ' or more fog alive at the turn');
}
if (!runs.length) { console.log('no run had ' + MIN + ' fog at the turn'); process.exit(1); }

const f3 = (v) => (v === null || v === undefined ? '' : (+v).toFixed(3));
const csv = ['bot,seed,step,seconds_from_turn,id,type,s,x,y,road,turned_back,at_turn,tiles_past_fork_on_low,speed,allowed_speed,step_displacement,pushes,drawn_x,drawn_y,held,eased'];
let worst = null, worstRatio = 0, jumps = 0, shoves = 0, maxLow = null, stopped = 0;
const drawn = { 1: null, 2: null };
for (const r of runs) {
  const by = new Map();
  for (const q of r.rows) {
    csv.push([r.bot, 1000 + r.i, q.step, q.t.toFixed(4), q.id, q.type, f3(q.s), f3(q.x), f3(q.y), q.road, q.back, q.atTurn, f3(q.low), f3(q.speed), f3(q.allowed), f3(q.disp), q.pushed, f3(q.dx), f3(q.dy), q.held, q.eased].join(','));
    if (q.pushed) shoves++;
    else if (q.disp !== null) {
      const ratio = q.disp / (q.allowed * STEP);
      if (ratio > worstRatio) { worstRatio = ratio; worst = { r, q }; }
      if (q.disp > q.allowed * STEP + 1e-6) jumps++;
    }
    if (q.atTurn !== 'born later' && q.t <= 2.0001 && q.low !== null && q.low > 0 && (!maxLow || q.low > maxLow.q.low)) maxLow = { r, q };
    if (!by.has(q.id)) by.set(q.id, []);
    by.get(q.id).push(q);
  }
  for (const rows of by.values()) {
    for (const k of [1, 2]) for (let a = 0; a + k < rows.length; a++) { // a frame is one step at 1x, two at 2x (either phase)
      const p = rows[a], q = rows[a + k];
      let pushed = 0; for (let j = a + 1; j <= a + k; j++) pushed += rows[j].pushed;
      if (pushed) continue;
      const move = Math.hypot(q.dx - p.dx, q.dy - p.dy), allow = Math.max(p.allowed, q.allowed) * STEP * k, ratio = move / allow;
      if (!drawn[k] || ratio > drawn[k].ratio) drawn[k] = { ratio, move, allow, bot: r.bot, seed: 1000 + r.i, id: q.id, type: q.type, t: q.t };
    }
    for (let a = 1; a < rows.length; a++) if (rows[a - 1].eased && !rows[a - 1].held && rows[a].eased && rows[a].held) stopped++;
  }
}
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
fs.writeFileSync(OUT, csv.join('\n') + '\n');

console.log('Night 5, wave 6, high to low:');
for (const r of runs) {
  const at0 = r.rows.filter((q) => q.step === 0 && q.atTurn !== 'born later');
  const low2 = r.rows.filter((q) => q.step === 119 && q.atTurn !== 'born later' && q.low > 0).map((q) => q.type + ' ' + q.low.toFixed(2));
  console.log(`  ${r.bot} seed ${1000 + r.i}: ${r.alive} alive at the turn (${at0.filter((q) => q.atTurn === 'past fork').length} past the fork, ${at0.filter((q) => q.atTurn === 'trunk').length} on the trunk), ${r.n} steps. Past the fork on the low road at 2 s: ${low2.join(', ') || 'none'}`);
}
const speeds = {}; for (const r of runs) for (const q of r.rows) speeds[q.type] = Math.max(speeds[q.type] || 0, q.allowed);
console.log('fog speeds as played, tiles/s: ' + Object.entries(speeds).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', '));
const top = Math.max(...Object.values(speeds)); // the drawing's offset is biggest a third of the way through the easing
// no bot happened to stop a fog early in its easing, so do it on purpose, at every frame of the easing, for the fastest fog
let forced = 0;
for (let at = 0; at < EASE; at += STEP) {
  let cap, was = 0;
  for (let n = 1; n * STEP < EASE + STEP; n++) {
    const tau = n * STEP, k = tau / EASE, held = tau > at;
    let on = k < 1 ? 2 * top * tau * (1 - k) * (1 - k) : 0;
    if (held && cap === undefined) cap = on;
    if (cap !== undefined) on = Math.min(on, cap);
    const drawnAt = -top * Math.min(tau, at) + on; // along the old heading: the fog walks back until it is stopped
    forced = Math.max(forced, Math.abs(drawnAt - was)); was = drawnAt;
  }
}
console.log(`a stun or net put on at any frame of the easing: largest drawn move in a frame ${forced.toFixed(4)} tiles at ${top.toFixed(2)} tiles/s`);
console.log(`largest step against what the speed allows: ${worst.q.disp.toFixed(4)} tiles of ${(worst.q.allowed * STEP).toFixed(4)} (x${worstRatio.toFixed(3)}; ${worst.r.bot} seed ${1000 + worst.r.i}, ${worst.q.type} #${worst.q.id}, ${worst.q.t.toFixed(2)} s)`);
console.log(`jumps (a step further than speed allows, shoves apart): ${jumps}; steps with a Foghorn shove: ${shoves}`);
console.log(maxLow ? `furthest along the low road past the fork within 2 s: ${maxLow.q.low.toFixed(2)} tiles (${maxLow.q.type} #${maxLow.q.id}, ${maxLow.q.atTurn} at the turn, ${maxLow.r.bot} seed ${1000 + maxLow.r.i}, ${maxLow.q.t.toFixed(2)} s; speed x 2 s = ${(maxLow.q.allowed * 2).toFixed(2)})` : 'no fog got past the fork on the low road within 2 s');
for (const k of [1, 2]) { const d = drawn[k]; console.log(`drawn, ${k}x: largest move in a frame ${d.move.toFixed(4)} tiles, x${d.ratio.toFixed(2)} of true speed (${d.bot} seed ${d.seed}, ${d.type} #${d.id}, ${d.t.toFixed(2)} s)`); }
console.log(`fog stopped by a stun or a net while easing, in these runs: ${stopped}`);
console.log(OUT + ' (' + (csv.length - 1) + ' rows)');
process.exit(jumps ? 1 : 0);
