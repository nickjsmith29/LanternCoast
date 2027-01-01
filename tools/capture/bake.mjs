// Reaches every shot's state by legal play (the tools/playtest bots and the game's own actions, stepping LC at 1/60 s)
// and saves it as JSON. No life, damage or shell value is ever written. Searches are deterministic: the same build
// gives the same presets.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readBuild, extractSim } from './packed.mjs';

const require = createRequire(import.meta.url);
const State = require('./state.js');
const FPS = 60, DT = 1 / 60;

export async function bake({ build, out, only }) {
  const info = readBuild(build);
  delete process.env.LC_TUNE;
  process.env.LC_SIM = extractSim(info, path.join(out, 'sim'));
  const { LC } = await import('../playtest/common.mjs');
  const { runGame } = await import('../playtest/runner.mjs');
  const { personas } = await import('../playtest/bots.mjs');
  const step = LC.step; // forward runs use this; the bots' own steps go through the watcher below
  const persona = (id) => personas().find((p) => p.id === id);
  let watch = null;
  LC.step = (G, dt) => { step(G, dt); if (watch) watch(G); G.ev.length = 0; };
  const make = (seed, night) => (towers) => LC.newGame({ seed, night, towers, noEvents: false });

  const load = (data) => { const G = {}; State.apply(LC, G, data); return G; };
  // play on from a saved state with no input except what `at(G, frame)` does, exactly as the recorder will
  function forward(data, frames, at) {
    const G = load(data);
    for (let f = 0; f < frames; f++) { at?.(G, f); step(G, DT); if (at?.after) at.after(G, f); G.ev.length = 0; }
    return G;
  }
  function trace(data, frames, each) { const G = load(data); for (let f = 0; f < frames; f++) { step(G, DT); if (each(G, f) === false) break; G.ev.length = 0; } return G; }
  const alive = (G) => G.enemies.filter((e) => !e.dead);
  const card = (G) => { const i = G.offer.cards.findIndex((c) => c.id === 'salvage'); LC.pickFlotsam(G, i >= 0 ? i : G.offer.cards.findIndex((c) => LC.FLOTSAM[c.id].kind !== 'bargain')); };

  const presets = {};
  const put = (name, night, data, seed, plan, how) => {
    presets[name] = { name, night, seed, build: { sha256: info.sha256, version: info.version, commit: info.commit, srcDirty: info.srcDirty }, how, plan, state: data };
  };

  // ---------------- Night 4: one run feeds S1-S4 and the first five beats ----------------
  function night4(id, i, keep) {
    const base = persona(id), p = { ...base };
    const rec = { id, i, wave3: [], wave7: [], types7: 0 };
    p.prep = (G, st, act, rng) => {
      // the bot's own free move is held back: the one move is the filmed one
      const botBuild = bots.build;
      const haul = G.haul; G.haul = 0;
      let place = null;
      if (G.wave === 3) {
        const real = LC.place;
        LC.place = (g, type, c, r) => { const before = State.pack(LC, g); const t = real(g, type, c, r); if (t) place = { before, type, c, r }; return t; };
        try { botBuild(G, st, act, rng, base.cfg(st)); } finally { LC.place = real; }
      } else botBuild(G, st, act, rng, base.cfg(st));
      G.haul = haul;
      if (G.wave === 3) {
        rec.lives3 = G.lives; rec.full = G.lives === G.st.lives0; rec.place = place;
        rec.move = rec.full && place && G.tide === 'high' ? findMove(G) : null;
        p.beam = 'none'; // wave 4 is played without a Burst, moved or not, so the two runs differ in the move alone
        if (rec.move) {
          // the flood is over before the player acts: 2.5 s of prep, in which only the water moves
          rec.built = State.pack(LC, settle(State.pack(LC, G)));
          LC.haul(G, G.grid[rec.move.from[1]][rec.move.from[0]], rec.move.to[0], rec.move.to[1]);
          rec.moved = State.pack(LC, G);
        }
      } else if (G.wave > 3) p.beam = base.beam;
    };
    let n = 0, was = null;
    watch = (G) => {
      if (G.wave !== was) { was = G.wave; n = 0; }
      if (G.wave === 3 && G.phase === 'prep' && G.offer) { card(G); rec.tide = State.pack(LC, { ...G, ev: [{ k: 'tide', tide: G.tide }] }); }
      if (G.wave === 7 && G.phase === 'wave' && n % 10 === 0) rec.types7 = Math.max(rec.types7, new Set(alive(G).filter((e) => e.x > 0.5 && e.x < 15.5 && e.y > 0.5 && e.y < 7.5).map((e) => e.type)).size);
      if (keep && n % 30 === 0 && G.phase === 'wave' && (G.wave === 3 || G.wave === 7)) rec['wave' + G.wave].push(State.pack(LC, G));
      n++;
    };
    const run = runGame(p, i, { night: 4, make: make(4000 + i, 4) });
    watch = null;
    rec.run = run; rec.seed = 4000 + i;
    return rec;
  }
  // would the night lose a life in wave 4 as built, and which single move from wet sand to dry grass stops that?
  function settle(data) { return forward(data, 150); }
  function waveLoss(data, move) {
    const G = load(data);
    if (move && !LC.haul(G, G.grid[move.from[1]][move.from[0]], move.to[0], move.to[1])) return null;
    const lives = G.lives; LC.startWave(G);
    for (let f = 0; f < 60 * 120 && G.phase === 'wave'; f++) { step(G, DT); G.ev.length = 0; }
    return lives - G.lives;
  }
  function findMove(G) {
    const data = State.pack(LC, G), stay = waveLoss(data);
    if (!stay) return null;
    const moves = [];
    for (const t of G.towers) {
      if (LC.terrain(t.c, t.r) !== 'S' || t.type === 'lamppost' || t.type === 'tidemill') continue;
      for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) {
        if (LC.terrain(c, r) !== 'G' || !LC.canMove(G, t, c, r)) continue;
        // "beside the new route": it must reach road that is only the high tide's
        const R = LC.ROUTE.high, q = {}; let near = 0;
        const range = LC.towerRange(G, t);
        for (let d = 0; d < R.len; d += 0.25) { LC.pointAt(R, d, q); const k = Math.floor(q.y) * LC.COLS + Math.floor(q.x); if (!LC.ROUTE.low.cells[k] && Math.hypot(q.x - c - 0.5, q.y - r - 0.5) <= range) near += 0.25; }
        if (near >= 3) moves.push({ type: t.type, from: [t.c, t.r], to: [c, r], near });
      }
    }
    moves.sort((a, b) => b.near - a.near);
    for (const m of moves) if (waveLoss(data, m) === 0) return { ...m, lostIfNotMoved: stay };
    return null;
  }

  const bots = await import('../playtest/bots.mjs');

  function bakeNight4() {
    let best = null; const tried = { runs: 0, clean: 0, moves: 0 };
    for (let i = 0; i < 80; i++) for (const id of ['casual', 'newcomer']) {
      const r = night4(id, i, false); tried.runs++;
      if (r.full) tried.clean++;
      if (!r.move || !r.run.won) continue;
      tried.moves++;
      const types = new Set(load(r.moved).towers.map((t) => t.type));
      if (!['harpoon', 'net', 'mortar'].every((t) => types.has(t))) continue;
      const score = r.move.lostIfNotMoved * 3 + r.run.lives + load(r.moved).towers.length * 2 + r.move.near + (r.types7 >= 3 ? 20 : 0);
      if (!best || score > best.score) best = { id, i, score };
    }
    if (!best) throw new Error(`Night 4: no run among ${tried.runs} gives an honest "didn't move" loss with these rules (design finding, not staged)`);
    const r = night4(best.id, best.i, true);
    const how = { bot: r.id, run: r.i, move: r.move, searched: tried, result: { won: r.run.won, lives: r.run.lives } };
    const tail = [r.move.from, r.move.to];

    // end of wave 3: the last fog falls a little under four seconds in
    let w3 = null, leftover = null;
    for (const d of r.wave3) {
      const l0 = load(d).lives; let end = null;
      const G = trace(d, 60 * 8, (g, f) => { if (g.phase !== 'wave') { end = f; return false; } });
      if (end !== null && G.lives === l0 && end >= 225) w3 = d, leftover = end;
    }
    if (!w3) throw new Error('Night 4: no end-of-wave-3 moment');
    const skip = leftover - 225;
    put('n4-wave3-preview', 4, State.pack(LC, forward(w3, skip)), r.seed, { waveEndsAt: 225 }, how);
    // the moment of wave 3 with the most fog on the sand, as the run had it (film-page.mjs starts capture=real there)
    const onSand = (d) => alive(load(d)).filter((e) => e.x > 0 && e.x < LC.COLS && e.y > 0 && e.y < LC.ROWS && LC.terrain(Math.floor(e.x), Math.floor(e.y)) === 'S').length;
    const crowd = r.wave3.reduce((best, d) => (onSand(d) > onSand(best) ? d : best));
    let clear = null;
    trace(crowd, 60 * 120, (g, f) => { if (g.phase !== 'wave') { clear = f; return false; } });
    put('n4-wave3-crowd', 4, crowd, r.seed, { fogOnSand: onSand(crowd), waveEndsAt: clear }, how);
    put('n4-tide', 4, r.tide, r.seed, {}, how);
    put('s3-build', 4, State.pack(LC, settle(r.place.before)), r.seed, { build: { type: r.place.type, c: r.place.c, r: r.place.r } }, how);
    put('n4-move', 4, r.built, r.seed, { move: r.move }, how);

    // wave 4 with the moved tower: from just before its first shot
    const started = load(r.moved); LC.startWave(started);
    const w4 = State.pack(LC, started);
    let first = null, cd = 0;
    trace(w4, 60 * 30, (g, f) => { const t = g.grid[tail[1][1]][tail[1][0]]; if (f && t.cd > cd + 0.05) { first = f; return false; } cd = t.cd; });
    if (first === null) throw new Error('Night 4: the moved tower never fires in wave 4');
    put('n4-wave4-fire', 4, State.pack(LC, forward(w4, Math.max(0, first - 90))), r.seed, { firstShot: Math.min(90, first), tower: tail[1] }, how);

    // the same prep with no move: the wave from just before the first life is lost
    const stay = load(r.built); LC.startWave(stay);
    const s4 = State.pack(LC, stay);
    let leak = null; const l0 = stay.lives;
    trace(s4, 60 * 120, (g, f) => { if (g.lives < l0) { leak = f; return false; } });
    put('s4-nomove', 4, State.pack(LC, forward(s4, leak - 200)), r.seed, { leakAt: 200, lost: r.move.lostIfNotMoved }, how);

    // wave 7: all three fog types on screen at the still's moment, the most of them, towers busy
    let w7 = null;
    for (const d of r.wave7) {
      let at = null; const before = load(d).lives;
      const G = trace(d, 60 * 4, (g, f) => {
        if (f < 90 || f > 200 || f % 5) return;
        const a = alive(g).filter((e) => e.x > 0.5 && e.x < 15.5 && e.y > 0.5 && e.y < 7.5);
        const types = new Set(a.map((e) => e.type)).size;
        const score = types * 1000 + a.length * 5 + g.projs.length * 8;
        if (g.projs.length && (!at || score > at.score)) at = { score, types, n: a.length, frame: f + 1 };
      });
      if (G.phase !== 'wave' || G.lives < before - 2 || !at) continue;
      if (!w7 || at.score > w7.at.score) w7 = { d, at };
    }
    if (!w7) throw new Error('Night 4: no wave 7 fight moment');
    put('n4-wave7-fight', 4, w7.d, r.seed, { still: w7.at.frame, fogTypes: w7.at.types, fogOnBoard: w7.at.n }, how);
  }

  // ---------------- Night 7: a Burst, from a charge earned in play, on the thickest group ----------------
  function cluster(G) {
    let best = { n: 0 };
    const a = alive(G).filter((e) => e.x > 0.5 && e.x < 15.5 && e.y > 0.5 && e.y < 7.5), R = LC.burstRadius(G);
    for (const c of a) {
      const ins = a.filter((e) => Math.hypot(e.x - c.x, e.y - c.y) <= R);
      if (ins.length > best.n) {
        // aim a little ahead: the light lands 0.3 s after the tap
        const lead = 0.3, m = ins.reduce((s, e) => [s[0] + (e.x + (e.dx || 0) * e.d.speed * G.speedMul * lead) / ins.length, s[1] + (e.y + (e.dy || 0) * e.d.speed * G.speedMul * lead) / ins.length], [0, 0]);
        best = { n: ins.length, x: Math.round(m[0] * 100) / 100, y: Math.round(m[1] * 100) / 100 };
      }
    }
    return best;
  }
  function bakeNight7() {
    let best = null;
    for (let i = 0; i < 16; i++) {
      const snaps = []; let n = 0;
      watch = (G) => { if (G.phase === 'wave' && G.wave >= 5 && n++ % 30 === 0 && G.ab.charges >= 1 && alive(G).length >= 12) snaps.push(State.pack(LC, G)); };
      runGame(persona('skilled'), i, { night: 7, make: make(7000 + i, 7) });
      watch = null;
      for (const d of snaps) {
        let hit = null;
        trace(d, 110, (g, f) => { if (f >= 75 && f % 5 === 0 && g.ab.charges >= 1 && g.phase === 'wave' && g.projs.length >= 2) { const c = cluster(g); if (!hit || c.n > hit.n) hit = { ...c, frame: f + 1 }; } });
        if (hit && (!best || hit.n > best.hit.n)) best = { d, hit, i };
      }
    }
    if (!best) throw new Error('Night 7: no Burst moment');
    put('n7-burst', 7, best.d, 7000 + best.i, { cast: best.hit }, { bot: 'skilled', run: best.i });
  }

  // ---------------- Night 12: the Old Fog just above half health ----------------
  function bakeNight12() {
    let best = null;
    for (let i = 0; i < 6; i++) {
      let got = null;
      watch = (G) => { if (got || G.wave !== 15 || G.phase !== 'wave') return; const b = G.enemies.find((e) => e.type === 'oldfog' && !e.dead); if (b && b.hp / b.maxhp <= 0.535 && b.hp / b.maxhp > 0.5) got = State.pack(LC, G); };
      runGame(persona('skilled'), i, { night: 12, make: make(12000 + i, 12) });
      watch = null;
      if (!got) continue;
      let warn = null, turn = null, shots = 0; const tide = load(got).tide;
      const end = trace(got, 60 * 7, (g, f) => {
        const b = g.enemies.find((e) => e.type === 'oldfog');
        if (b?.turnAt !== undefined && warn === null) warn = f;
        if (g.tide !== tide && turn === null) turn = f;
        shots += g.projs.length;
      });
      if (warn === null || turn === null || end.phase !== 'wave' || !end.enemies.some((e) => e.type === 'oldfog' && !e.dead)) continue;
      const score = shots / 420 + end.towers.length * 0.2 - warn / 60;
      if (!best || score > best.score) { const b = load(got).enemies.find((e) => e.type === 'oldfog'); best = { score, got, i, warn, turn, health: b.hp / b.maxhp, at: [b.x, b.y] }; }
    }
    if (!best) throw new Error('Night 12: no run reaches the Old Fog at just above half health and stays alive through the turn');
    put('n12-oldfog', 12, best.got, 12000 + best.i, { health: +best.health.toFixed(3), warnAt: best.warn, turnAt: best.turn, boss: best.at.map((v) => +v.toFixed(1)) }, { bot: 'skilled', run: best.i });
  }

  // ---------------- Night 10: the low-to-high turn before wave 7, as two moments of one continuation (film-cut.mjs) ----------------
  // The bot plays up to the last fog of wave 6 and does not build, upgrade or move after wave 5's prep. From that state the
  // only actions are the ones a player has: the washed-up card, calling wave 7, and one Burst. So both shots have the same
  // towers, and the second is reached from the first by playing on.
  const TURN = { lead: 30, kill: 55, call: 150 };                       // frames: run-in before filming, film start to last pop, turn to the call
  const LANE = { lead: 45, casts: [145, 160, 175], length: 380, view: [3.4, 10.6], aim: [5, 9.8] }; // view: what an upright picture shows whole; aim: where the Burst is well inside it
  const highOnly = (e) => { const k = Math.floor(e.y) * LC.COLS + Math.floor(e.x); return e.y > 0 && e.y < LC.ROWS && !!LC.ROUTE.high.cells[k] && !LC.ROUTE.low.cells[k]; };
  const inView = (e) => e.x > LANE.view[0] && e.x < LANE.view[1] && e.y > 0.3 && e.y < 7.7;
  function thickestInView(G) {
    let best = null;
    const a = alive(G).filter(inView), R = LC.burstRadius(G);
    for (const c of a.filter((e) => e.x > LANE.aim[0] && e.x < LANE.aim[1])) {
      const ins = a.filter((e) => Math.hypot(e.x - c.x, e.y - c.y) <= R);
      if (best && ins.length <= best.n) continue;
      const m = ins.reduce((s, e) => { const v = e.d.speed * G.speedMul * e.slowF * 0.3; return [s[0] + (e.x + (e.dx || 0) * v) / ins.length, s[1] + (e.y + (e.dy || 0) * v) / ins.length]; }, [0, 0]);
      best = { n: ins.length, x: Math.round(m[0] * 100) / 100, y: Math.round(m[1] * 100) / 100 };
    }
    return best;
  }
  function turnRun(id, i) {
    const base = persona(id), p = { ...base }, snaps = [];
    p.prep = (G, st, act, rng) => {
      p.midBuild = G.wave < 5 && base.midBuild;
      if (G.wave !== 6) bots.build(G, st, act, rng, base.cfg(st)); // nothing is built or moved between waves 6 and 7
    };
    let n = 0;
    watch = (G) => { if (G.wave === 6 && G.phase === 'wave' && !G.queue.length && n++ % 12 === 0 && alive(G).length <= 9) snaps.push(State.pack(LC, G)); };
    runGame(p, i, { night: 10, make: make(10000 + i, 10), maxWaves: 6, pick: (g) => { const k = g.offer.cards.findIndex((c) => c.id === 'salvage'); LC.pickFlotsam(g, k >= 0 ? k : g.offer.cards.findIndex((c) => c.id !== 'slack' && LC.FLOTSAM[c.id].kind !== 'bargain')); } });
    watch = null;
    return snaps;
  }
  // from a state late in wave 6: the shot of the turn, or null
  function turnShot(d) {
    const need = TURN.lead + TURN.kill;
    let end = null;
    const done = trace(d, 60 * 12, (g, f) => { if (g.phase !== 'wave') { end = f + 1; return false; } });
    if (end === null || end < need || done.phase !== 'prep' || done.tide !== 'high') return null;
    const lives = forward(d, end - need).lives; // a life lost before the shot opens is the run's business; none in it
    if (done.lives !== lives) return null;
    // the recorder takes Salvage if offered, else the first card: only a run where that is a plain gift will do
    let picked = null;
    if (done.offer) {
      const k = Math.max(0, done.offer.cards.findIndex((c) => c.id === 'salvage')), c = done.offer.cards[k].id;
      if (c === 'slack' || LC.FLOTSAM[c].kind === 'bargain') return null;
      picked = { k, id: c };
    }
    const state = State.pack(LC, forward(d, end - need));
    const first = forward(state, TURN.lead), last = alive(first);
    if (!last.length || last.length > 3 || !last.every((e) => e.x > 3.3 && e.x < 10.6 && e.y > 0.3 && e.y < 7.7) || first.lives !== lives) return null;
    let firing = 0;
    trace(state, need, (g, f) => { if (f >= TURN.lead) firing += g.projs.length ? 1 : 0; });
    return { state, picked, last: last.map((e) => ({ type: e.type, x: +e.x.toFixed(2), y: +e.y.toFixed(2) })), firing, tide: first.tide };
  }
  // from the turn: card picked, wave 7 called, and every moment of it that could open the second shot
  function laneShots(turn) {
    const G = load(turn.state);
    for (let f = 0; f < TURN.lead + TURN.kill; f++) { step(G, DT); G.ev.length = 0; }
    if (G.offer) LC.pickFlotsam(G, turn.picked.k);
    for (let f = 0; f < TURN.call; f++) { step(G, DT); G.ev.length = 0; }
    if (!LC.startWave(G)) return [];
    const called = State.pack(LC, G), lives = G.lives, starts = [];
    trace(called, 60 * 60, (g, f) => {
      if (g.lives < lives || g.phase !== 'wave') return false;
      if (f % 12 === 0 && f > 60 * 6 && alive(g).filter((e) => inView(e) && highOnly(e)).length >= 4) starts.push(f);
    });
    const out = [];
    for (const s of starts) {
      const state = State.pack(LC, forward(called, s - LANE.lead));
      for (const cast of LANE.casts) {
        const castAt = LANE.lead + cast, at = forward(state, castAt), aim = thickestInView(at);
        if (!aim || aim.n < 4 || aim.x < LANE.aim[0] || aim.x > LANE.aim[1] || at.ab.charges < 1 || at.lives < lives) continue;
        let hit = 0, popped = 0, before = 0, shots = 0;
        const water = [], view = [], G2 = load(state);
        for (let f = 0; f < LANE.lead + LANE.length; f++) {
          if (f === castAt && !LC.castSpot(G2, aim.x, aim.y)) break;
          before = G2.kills; step(G2, DT);
          for (const ev of G2.ev) if (ev.k === 'lburst') { hit = ev.n; popped = G2.kills - before; }
          G2.ev.length = 0;
          if (f >= LANE.lead) { const a = alive(G2).filter(inView); view.push(a.length); water.push(a.filter(highOnly).length); if (G2.projs.length) shots++; }
        }
        if (G2.lives < lives || G2.phase !== 'wave' || hit < 4) continue;
        const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
        const first = water[0], before3 = mean(water.slice(0, cast)), after = mean(water.slice(cast + 40)), least = Math.min(...view);
        if (first < 4 || least < 3) continue; // never an empty board, and a crowd on the water from the cut
        const score = Math.min(hit, 10) * 4 + Math.min(popped, 8) * 4 + Math.min(before3, 12) * 4 + Math.min(after, 6) * 8 + Math.min(mean(view), 20) * 2 + shots / water.length * 30 - Math.abs(cast - 160) / 10;
        out.push({ score, s, state, cast: { x: aim.x, y: aim.y, frame: castAt, expect: hit, popped }, onWater: { first, beforeBurst: +before3.toFixed(1), afterBurst: +after.toFixed(1), leastFogInView: least }, firing: +(shots / water.length).toFixed(2) });
      }
    }
    return out;
  }
  function bakeNight10() {
    let best = null; const tried = { runs: 0, turns: 0, lanes: 0 };
    for (let i = 0; i < 40; i++) for (const id of ['casual', 'newcomer', 'skilled']) {
      const snaps = turnRun(id, i); tried.runs++;
      // one turn per run is enough: the earliest snapshot that gives a shot is the one with the most life in it
      let turn = null;
      for (const d of snaps) { turn = turnShot(d); if (turn) break; }
      if (!turn) continue;
      tried.turns++;
      for (const lane of laneShots(turn)) {
        tried.lanes++;
        const score = lane.score + turn.firing / 10;
        if (!best || score > best.score) best = { score, id, i, turn, lane };
      }
    }
    if (!best) throw new Error(`Night 10: no run among ${tried.runs} gives the turn and the water lane (not staged)`);
    const { turn, lane } = best, how = { bot: best.id, run: best.i, searched: tried, calledWaveAfterTurn: TURN.call / 60, card: turn.picked?.id || null };
    const seed = 10000 + best.i;
    put('n10-turn', 10, turn.state, seed, { turnAt: TURN.lead + TURN.kill, lastFog: turn.last }, how);
    put('n10-lane', 10, lane.state, seed, { cast: lane.cast, waveSecondsAtStart: +((lane.s) / 60).toFixed(2), onWater: lane.onWater, firing: lane.firing }, how);
  }

  const want = (re) => !only || re.test(only);
  if (want(/^(n4|s3|s4)/)) bakeNight4();
  if (want(/^n7/)) bakeNight7();
  if (want(/^n12/)) bakeNight12();
  if (want(/^n10/)) {
    try { bakeNight10(); } catch (e) { if (only) throw e; console.warn(e.message); } // a newer build may not have this moment
  }

  const dir = path.join(out, 'presets');
  fs.mkdirSync(dir, { recursive: true });
  for (const p of Object.values(presets)) {
    fs.writeFileSync(path.join(dir, `${p.name}.json`), JSON.stringify(p));
    console.log(`preset ${p.name}: seed ${p.seed}, ${p.how.bot} run ${p.how.run}, plan ${JSON.stringify(p.plan)}`);
  }
  return presets;
}
