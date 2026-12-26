// Plays one full game for a persona and records per-wave metrics.
import { LC, cfg, COUNTDOWN, makeAct, richness, driveWave } from './common.mjs';
import { beamTick, build, flotsamPick } from './bots.mjs';

// opts.night: play one campaign night instead of the classic full run; opts.ban: towers the bot may not use (ablations)
export function runGame(persona, runIdx, opts = {}) {
  const seed = 1000 + runIdx;
  const rng = LC.mulberry((LC.hashStr(persona.id + (opts.night ? 'n' + opts.night : '')) ^ Math.imul(seed, 2654435761)) >>> 0);
  let towers = persona.towers;
  if (opts.night) { towers = LC.NIGHTS[opts.night].towers; if (opts.ban) towers = towers.filter(t => !opts.ban.includes(t)); }
  // Star side goal (Nights 2 to 4 and on): a player who reads it honours it. Chance by skill: newcomer 30%, casual 60%, skilled 100%. opts.goal = 0/1 forces it.
  const ch = opts.night && LC.NIGHTS[opts.night].challenge;
  const honour = ch && (opts.goal !== undefined ? !!opts.goal : rng() < ({ newcomer: 0.3, casual: 0.6 }[persona.id] || 1));
  let goalCap = Infinity;
  if (honour && ch.kind === 'noTower') towers = towers.filter(t => t !== ch.type);
  if (honour && ch.kind === 'maxTowers') goalCap = ch.n;
  // six-tower loadout from Night 7: the night's new tower stays, then the bot keeps what it values most (or opts.loadout)
  if (opts.night >= 7 && towers.length > 6 && !opts.noLoadout) {
    const lock = opts.night < 12 ? LC.NIGHTS[opts.night].newTower : null;
    const keep = opts.loadout || ['harpoon', 'net', 'mortar', 'bell', 'kelp', 'crabpot', 'tidemill', 'lamppost', 'foghorn'];
    const pick = []; if (lock && towers.includes(lock)) pick.push(lock);
    for (const t of keep) if (pick.length < 6 && towers.includes(t) && !pick.includes(t)) pick.push(t);
    towers = pick;
  }
  const G = opts.make ? opts.make(towers) : LC.newGame({ seed, meta: persona.meta, storm: !!persona.storm, noEvents: true, night: opts.night || 0, towers: opts.endless ? undefined : towers, keeper: !!opts.keeper, endless: !!opts.endless });
  if (opts.hp) G.hpMul *= opts.hp;
  if (opts.bell) G.ab.bellOK = true;
  const st = { idx: 0, upg: 0, run: runIdx, safe: false, lastMid: 0, beamSt: {} };
  if (opts.make) towers = G.towerSet;
  const act = makeAct(G);
  const cfgFor = () => { let c = opts.noLens ? Object.assign({}, persona.cfg(st), { lens: 'none' }) : persona.cfg(st); if (opts.tilt) c = opts.tilt(G, c); // Nights 1-4: once a life is lost the third star is gone (the game says so), so nobody holds to the tower cap any more
    return goalCap < Infinity && !(opts.night <= 4 && (G.lives < G.st.lives0 || G.rewound)) ? Object.assign({}, c, { maxTowers: Math.min(c.maxTowers, goalCap) }) : c; };
  const prep = persona.prep || ((g, s, a, r) => build(g, s, a, r, cfgFor()));

  const run = { persona: persona.id, run: runIdx, waves: [], rewind: null };
  let maxStarted = 0, prepSec = 0, preps = 0, guard = 0;

  while (G.phase === 'prep' && guard++ < (opts.maxWaves ? opts.maxWaves + 20 : 100)) {
    if (opts.maxWaves && G.wave >= opts.maxWaves) break;
    if (opts.shop) opts.shop(G); // Uncharted Coast, past the fifteenth wave: spare shells buy finds
    const w = G.wave + 1;
    const entry = { w, replay: w <= maxStarted, tide: G.tide, lives0: G.lives };
    entry.tideChanged = w > 1 && LC.tideFor(G, w) !== LC.tideFor(G, w - 1);

    if (G.offer && opts.pick) { while (G.offer) opts.pick(G, rng); }
    else if (G.offer) { entry.offer = G.offer.cards.map(c => c.id); flotsamPick(G, rng, persona.id === 'newcomer' ? 'newcomer' : 'skilled'); entry.pick = G.fSeen && Object.keys(G.fSeen).pop(); }
    // ---- prep phase: snapshot options, then let the bot build
    entry.shells0 = G.shells;
    entry.rich = richness(G);
    act.reset();
    prep(G, st, act, rng);
    entry.unspent = G.shells;           // shells left after building = hoard / nothing to buy
    entry.prepSpent = act.spent; entry.refund = act.refund;
    entry.placed = act.placed; entry.upgraded = act.upgraded; entry.sold = act.sold;
    entry.towers = G.towers.length;
    entry.towerLevels = G.towers.reduce((a, t) => a + t.level, 0);
    entry.wet = G.towers.filter(t => LC.isWaterlogged(G, t)).length; // waterlogged sand towers (high tide)
    entry.lens = G.lens; entry.lensBought = act.lensBought;

    // ---- start: an early call banks the countdown left; otherwise the auto timer runs out (no bonus)
    const early = persona.callEarly && w > 1 && st.safe;
    if (w === 1) { G.countdown = 0; prepSec += persona.buildSec * 1.5; }
    else if (early) { G.countdown = Math.max(0, COUNTDOWN - persona.buildSec); prepSec += persona.buildSec; }
    else { G.countdown = 0; prepSec += COUNTDOWN; }
    entry.early = early;
    preps++;
    const before = G.shells;
    LC.startWave(G);
    entry.earlyBonus = G.shells - before;
    maxStarted = Math.max(maxStarted, w);

    // ---- wave
    act.reset();
    let tension = 0, dead = 0, beamOn = 0, overheats = 0, wasOver = G.beam.over;
    const past = new Set(), kills0 = G.kills;
    st.lastMid = G.t; st.beamSt = {};
    const tick = () => {
      if (!opts.noCast) beamTick(G, st.beamSt, rng, persona.beam);
      if ((opts.rush || persona.rush) && LC.canCallEarly(G) && G.lives > 4) LC.startWave(G);
      if (persona.midBuild && G.t - st.lastMid >= 3 && G.shells >= 50) {
        st.lastMid = G.t;
        build(G, st, act, rng, Object.assign({}, cfgFor(), { maxActions: 3 }));
      }
    };
    let firstShot = null;
    driveWave(G, tick, persona.tickEvery, g => {
      if (firstShot === null && (g.projs.length || g.kills > kills0)) firstShot = g.waveT;
      let any = false;
      for (const e of g.enemies) {
        if (e.dead) continue;
        any = true;
        const p = e.s / e.R.len;
        if (p > tension) tension = p;
        if (p > 0.75) past.add(e.id);
      }
      if (!any) dead += cfg.dt;
      if (g.beam.on) beamOn += cfg.dt;
      return false;
    });

    entry.livesLost = entry.lives0 - G.lives;
    entry.defeated = G.phase === 'defeat';
    entry.tension = entry.livesLost > 0 ? 1 : tension;   // a leak means it reached 100%
    entry.past75 = past.size;
    entry.dur = G.waveT; entry.firstShot = firstShot;
    entry.deadFrac = G.waveT ? dead / G.waveT : 0;
    entry.beamOn = beamOn; entry.overheats = overheats;
    entry.kills = G.kills - kills0;
    entry.midSpent = act.spent;
    entry.earned = G.shells - entry.unspent + act.spent - act.refund; // kills + clear bonus + early bonus
    entry.spent = entry.prepSpent + entry.midSpent;
    entry.lensEnd = G.lens;
    run.waves.push(entry);

    st.safe = entry.livesLost === 0 && entry.tension < 0.85 && G.lives >= 8;

    if (G.phase === 'victory' && opts.carryOn) opts.carryOn(G);

    // ---- defeat: players use Second Tide when available and carry on
    if (G.phase === 'defeat') {
      if (LC.canRewind(G)) {
        run.rewind = { fromWave: G.wave, toWave: LC.rewindTarget(G) };
        LC.rewind(G);
        st.safe = false;
        continue;
      }
      break;
    }
  }

  const res = LC.result(G);
  run.won = res.won; run.cleared = G.wavesCleared; run.lives = G.lives; run.stars = res.stars; run.score = res.score;
  run.reached = maxStarted;
  run.rewindUsed = !!run.rewind;
  if (run.rewind) run.rewind.won = res.won;
  run.simSec = G.t; run.prepSec = prepSec; run.preps = preps;
  run.sessionMin = (G.t + prepSec) / 60;
  run.finalTowers = G.towers.length;
  run.finalLevels = G.towers.reduce((a, t) => a + t.level, 0);
  run.finalShells = G.shells; run.lens = G.lens;
  run.mix = G.towers.reduce((m, t) => (m[t.type] = (m[t.type] || 0) + 1, m), {});
  run.byType = Object.assign({}, act.byType); run.millIncome = G.millIncome; run.night = opts.night || 0; run.total = G.total;
  run.abShare = G.dmgT ? G.dmgAb / G.dmgT : 0; run.casts = G.st.casts; run.bells = G.st.bells; run.earlyCalls = (run.waves || []).filter(w => w.early && !w.replay).length;
  // waves the bot called early (its build time uses up the countdown, so it banks no bonus)
  run.lost = G.st.lives0 - G.lives;
  run.leaks = G.leaks; run.kills = G.kills; run.rewound = !!run.rewind;
  if (st.optLog) run.optPlans = st.optLog;
  if (opts.keep) run.G = G; // diagnostics: the final game state
  return run;
}
