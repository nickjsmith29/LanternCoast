// Aggregation, heuristic flags and markdown rendering for the playtest lab.
import { LC, COUNTDOWN, stats, mean, fmt } from './common.mjs';

const W = LC.TOTAL_WAVES;
const PW_KEYS = ['livesLost', 'tension', 'past75', 'shells0', 'unspent', 'dur', 'deadFrac', 'beamOn', 'overheats', 'wet', 'lens',
  'sold', 'kills', 'earned', 'spent', 'towers', 'towerLevels', 'earlyBonus'];

// ---- aggregation -----------------------------------------------------------------------
export function aggregate(personas, runsBy) {
  const out = {};
  for (const p of personas) {
    const runs = runsBy[p.id];
    const n = runs.length;
    const won = runs.filter(r => r.won);
    const rw = runs.filter(r => r.rewindUsed);
    const a = {
      id: p.id, label: p.label, group: p.group, n,
      winRate: won.length / n,
      cleared: stats(runs.map(r => r.cleared)),
      lives: stats(runs.map(r => r.lives)),
      sessionMin: stats(runs.map(r => r.sessionMin)),
      sessionMinWin: stats(won.map(r => r.sessionMin)),
      simMin: stats(runs.map(r => r.simSec / 60)),
      rewindUsed: rw.length / n,
      rewindN: rw.length, rewindWon: rw.filter(r => r.won).length,
      rewindFrom: rw.map(r => r.rewind.fromWave),
      finalTowers: stats(runs.map(r => r.finalTowers)), finalLevels: stats(runs.map(r => r.finalLevels)),
      finalShells: stats(runs.map(r => r.finalShells)),
      finalLens: stats(runs.map(r => r.lens || 0)),
      // mean wave at which lens tier k was first owned (at the start of a wave), over runs that got there
      lensWave: [1, 2, 3].map(k => stats(runs.map(r => { const e = r.waves.find(x => (x.lensEnd || 0) >= k); return e ? e.w : null; }))),
      perWave: []
    };
    for (let w = 1; w <= W; w++) {
      const es = runs.flatMap(r => r.waves.filter(e => e.w === w && !e.replay));
      const o = { w, n: es.length };
      for (const k of PW_KEYS) o[k] = es.length ? mean(es.map(e => e[k])) : null;
      o.richActions = es.length ? mean(es.map(e => e.rich.actions)) : null;
      o.richCells = es.length ? mean(es.map(e => e.rich.cells)) : null;
      o.defeatRate = es.length ? es.filter(e => e.defeated).length / es.length : null;
      o.tideChanged = es.length ? es.some(e => e.tideChanged) : false;
      o.earlyRate = es.length ? es.filter(e => e.early).length / es.length : null;
      a.perWave.push(o);
    }
    const avg = (from, to, key) => mean(a.perWave.filter(x => x.w >= from && x.w <= to && x.n).map(x => x[key]));
    a.econ = {
      earned: avg(1, W, 'earned'), spent: avg(1, W, 'spent'),
      unspent: [avg(1, 5, 'unspent'), avg(6, 10, 'unspent'), avg(11, 15, 'unspent')],
      lateUnspent: avg(11, 15, 'unspent'), lateShells0: avg(11, 15, 'shells0')
    };
    out[p.id] = a;
  }
  return out;
}

// ---- sim integrity probe -------------------------------------------------------------------
// Beam damage should be exactly 8 hp/s (no lens) whatever the step size. (An old bug clamped every hit to
// >= 1 so the real dps was 1/dt.) Measured here from outside the sim on a stationary target.
export function beamProbe(dt) {
  const G = LC.newGame({ seed: 1, noEvents: true });
  const R = LC.ROUTE.low;
  const e = { id: 999, type: 'puff', d: LC.ENEMY_DEFS.puff, hp: 1e6, maxhp: 1e6, s: R.len - 3, route: 'low', R, x: 0, y: 0, dx: 0, dy: 1,
    slowF: 1, slowT: 0, stun: 1e9, beamSlow: false, revealUntil: 0, flash: 0, hidden: false, ph: 0, dead: false, speedMul: 1 };
  LC.pointAt(R, e.s, e);
  G.enemies.push(e);
  LC.setBeam(G, true, Math.atan2(e.y - LC.LAMP_POS.y, e.x - LC.LAMP_POS.x));
  const secs = 2, steps = Math.round(secs / dt);
  for (let i = 0; i < steps; i++) LC.step(G, dt);
  return (1e6 - e.hp) / secs;
}

// ---- flags -------------------------------------------------------------------------------
const pct = x => Math.round(x * 100) + '%';
export function computeFlags(A, ctx) {
  const flags = [];
  const add = (sev, title, evidence) => flags.push({ sev, title, evidence });
  const get = id => A[id];
  const runs = ctx.runs;

  // sim integrity
  const dpsA = ctx.beamDps30, dpsB = ctx.beamDps60;
  if (Math.abs(dpsA - 8) > 0.4 || Math.abs(dpsB - 8) > 0.4) add('WARN', 'Beam damage is not 8 hp/s (sim bug)',
    `Measured on a stationary target: ${fmt(dpsA, 2)} hp/s at dt=${fmt(ctx.opts.dt, 4)} and ${fmt(dpsB, 2)} hp/s at dt=1/60, expected 8 (no lens). Beam findings are unreliable until this matches.`);
  else add('OK', 'Beam damage is frame-rate independent', `${fmt(dpsA, 2)} hp/s at dt=${fmt(ctx.opts.dt, 4)} and ${fmt(dpsB, 2)} hp/s at dt=1/60 (design 8 hp/s).`);

  // boring stretch
  const coreIds = ['newcomer', 'casual', 'skilled', 'optimizer', 'nobeam'].filter(id => A[id]);
  const boring = [];
  for (let w = 1; w <= W; w++) {
    const t = coreIds.map(id => A[id].perWave[w - 1].tension).filter(x => x !== null);
    if (t.length && Math.max(...t) < 0.5) boring.push({ w, max: Math.max(...t) });
  }
  if (boring.length) add('WARN', 'Boring stretch: no core persona is ever under pressure',
    `Waves ${boring.map(b => b.w).join(', ')} have mean tension < 0.5 for ALL of ${coreIds.join('/')} (max ${boring.map(b => b.w + ':' + fmt(b.max, 2)).join(', ')}). Nothing gets even halfway down the route.`);
  else add('OK', 'No wave is a pushover for every core persona', `At least one of ${coreIds.join('/')} reaches tension >= 0.5 on every wave.`);
  for (const id of ['skilled', 'optimizer']) {
    if (!A[id]) continue;
    const easy = A[id].perWave.filter(x => x.n && x.tension < 0.5).map(x => x.w);
    if (easy.length >= 5) add('INFO', `${A[id].label} is rarely tested`, `Tension < 0.5 on ${easy.length}/${W} waves (${easy.join(', ')}).`);
  }

  // spikes
  for (const id of ['newcomer', 'casual']) {
    if (!A[id]) continue;
    const pw = A[id].perWave;
    const spikes = [];
    for (let w = 2; w <= W; w++) {
      const a = pw[w - 2].livesLost, b = pw[w - 1].livesLost;
      if (a !== null && b !== null && b >= 3 && b - a >= 3) spikes.push(`w${w}: ${fmt(a, 1)} -> ${fmt(b, 1)}`);
    }
    if (spikes.length) add('WARN', `Difficulty spike for ${A[id].label}`, `Mean lives lost jumps by >= 3: ${spikes.join('; ')}. Per-wave lives lost: ${pw.map(x => fmt(x.livesLost, 1)).join(' ')}.`);
  }
  // wall wave: where each persona dies
  for (const id of ['newcomer', 'casual', 'nobeam']) {
    if (!A[id]) continue;
    const dies = runs[id].filter(r => !r.won).map(r => r.reached);
    if (dies.length >= runs[id].length / 2) add('INFO', `${A[id].label} hits a wall`, `${dies.length}/${runs[id].length} runs lost; first defeat at wave ${dies.join(', ')} (rewind used in ${pct(A[id].rewindUsed)}).`);
  }

  // monocultures
  const monos = ['mono-harpoon', 'mono-net', 'mono-mortar', 'mono-bell', 'no-upgrades', 'max-upgrades'].filter(id => A[id]);
  const ref = A.skilled ? A.skilled.lives.mean : 20;
  // a mono build that wins half its runs is only degenerate if it also keeps most of the lives a mixed skilled build keeps
  const winners = monos.filter(id => A[id].winRate >= 0.5 && A[id].lives.mean >= 0.6 * ref);
  const softWin = monos.filter(id => A[id].winRate >= 0.5 && !winners.includes(id));
  if (softWin.length) add('INFO', 'Monocultures that win but clearly worse than mixed', softWin.map(id => `${A[id].label}: wins ${pct(A[id].winRate)}, lives ${fmt(A[id].lives.mean, 1)} vs skilled mixed ${fmt(ref, 1)}`).join('; ') + '.');
  if (winners.length) add('WARN', 'Dominant / degenerate strategies exist',
    winners.map(id => `${A[id].label}: wins ${pct(A[id].winRate)}, lives ${fmt(A[id].lives.mean, 1)}, towers ${fmt(A[id].finalTowers.mean, 1)}`).join('; ') +
    '. These probes use the skilled beam policy, so check the beam integrity flag; a single-type army that wins means tower variety is optional.');
  const weakMono = monos.filter(id => A[id].winRate < 0.5);
  if (weakMono.length) add('INFO', 'Monocultures that fail (variety matters there)', weakMono.map(id => `${A[id].label}: wins ${pct(A[id].winRate)}, cleared ${fmt(A[id].cleared.mean, 1)}`).join('; ') + '.');

  // too easy / too hard
  for (const id of Object.keys(A)) {
    const a = A[id];
    if (a.group === 'probe' || a.group === 'ablation') continue;
    if (a.winRate === 1 && a.lives.mean >= 18) add(a.group === 'storm' ? 'WARN' : 'INFO', `Too easy for ${a.label}`, `Win rate 100% with ${fmt(a.lives.mean, 1)} lives left on average (min ${a.lives.min}). ${a.group === 'storm' ? 'Zero stakes for this skill level.' : 'Normal is intentionally the gentle mode; Storm Tide is the challenge.'}`);
  }
  if (A.newcomer) {
    const a = A.newcomer;
    if (a.winRate < 0.3) add('WARN', 'Too hard for first-timers', `Newcomer win rate ${pct(a.winRate)} (${Math.round(a.winRate * a.n)}/${a.n}), cleared ${fmt(a.cleared.mean, 1)} waves on average (range ${a.cleared.min}-${a.cleared.max}). Rewind used in ${pct(a.rewindUsed)} of runs and rescued ${a.rewindWon}/${a.rewindN}.`);
    else add('OK', 'Newcomer can win', `Win rate ${pct(a.winRate)}, cleared ${fmt(a.cleared.mean, 1)}.`);
  }

  // economy
  for (const id of ['skilled', 'casual', 'newcomer', 'optimizer']) {
    const a = A[id]; if (!a) continue;
    const late = a.econ.lateUnspent, mid = a.econ.unspent[1];
    if (late !== null && late > 150) add('WARN', `Economy too rich for ${a.label}`, `Unspent shells after building: waves 1-5 ${fmt(a.econ.unspent[0], 0)}, 6-10 ${fmt(mid, 0)}, 11-15 ${fmt(late, 0)} (a Harpoon costs 50). Final tower count ${fmt(a.finalTowers.mean, 1)}, bank at end ${fmt(a.finalShells.mean, 0)}. Nothing meaningful left to buy (note: the bot caps itself at ${id === 'casual' ? 12 : id === 'newcomer' ? 12 : 14} towers and rarely/fully upgrades them; real players can place more, so this measures the sink ceiling, not what a human does).`);
  }
  if (A.skilled && A.skilled.econ.lateUnspent <= 150) add('OK', 'No runaway bank for the skilled bot', `Unspent after building: ${A.skilled.econ.unspent.map(x => fmt(x, 0)).join(' / ')} (waves 1-5 / 6-10 / 11-15). Earned ${fmt(A.skilled.econ.earned, 0)} vs spent ${fmt(A.skilled.econ.spent, 0)} per wave.`);
  // boss cliff: a leaked Fog Whale costs 10 lives at once
  const bossWaves = [10, 15];
  const cliff = [];
  for (const id of Object.keys(A)) {
    if (A[id].group === 'ablation') continue;
    const n = runs[id].filter(r => r.waves.some(e => !e.replay && bossWaves.includes(e.w) && e.livesLost >= 10)).length;
    if (n) cliff.push(`${id} ${n}/${runs[id].length}`);
  }
  if (cliff.length) add('INFO', 'Fog Whale waves are a cliff', `A leaked Fog Whale costs 10 lives (half the lives). Runs losing >= 10 lives on wave 10 or 15 in a single wave: ${cliff.join(', ')}. Lives mostly stay at full until a boss leaks, so lives barely read as a gradual pressure meter.`);
  // decision richness
  if (A.skilled) {
    const lowRich = A.skilled.perWave.filter(x => x.n && x.richActions < 2).map(x => x.w);
    const avgRich = mean(A.skilled.perWave.filter(x => x.n).map(x => x.richActions));
    if (lowRich.length >= 5) add('WARN', 'Few meaningful choices at prep', `Skilled sees < 2 distinct affordable actions on ${lowRich.length} waves (${lowRich.join(', ')}); mean ${fmt(avgRich, 1)} actions per prep.`);
    else add('INFO', 'Decision richness', `Skilled sees on average ${fmt(avgRich, 1)} distinct affordable actions per prep (tower types + upgradable towers).`);
  }
  // dead time
  for (const id of ['skilled', 'casual']) {
    const a = A[id]; if (!a) continue;
    const dead = a.perWave.filter(x => x.n && x.deadFrac > 0.3).map(x => `w${x.w}:${pct(x.deadFrac)}`);
    if (dead.length >= 3) add('INFO', `Dead air for ${a.label}`, `${dead.length} waves spend > 30% of their time with no enemy on the board: ${dead.join(', ')}.`);
  }

  // beam
  // lens as a shell sink
  const lensRows = ['newcomer', 'casual', 'skilled', 'optimizer', 'beamonly'].filter(id => A[id]);
  if (lensRows.length) add('INFO', 'Lighthouse Lens uptake', lensRows.map(id => {
    const a = A[id], lw = a.lensWave.map((x, i) => x.n ? `L${i + 1}@w${fmt(x.mean, 1)}` : null).filter(Boolean).join(' ') || 'never';
    return `${id}: end tier ${fmt(a.finalLens.mean, 1)} (${lw})`;
  }).join('; ') + '.');
  if (A.skilled && A.skilled.finalLens.mean < 1) add('WARN', 'Skilled never gets a lens', `Mean end tier ${fmt(A.skilled.finalLens.mean, 2)}: the lens is not reachable as a sink for a strong player, or the bot policy is too conservative.`);
  if (A.newcomer && A.newcomer.finalLens.mean > 0.5) add('INFO', 'Newcomers buy lenses', `Newcomer mean end tier ${fmt(A.newcomer.finalLens.mean, 2)} (policy: Lens I only when very rich).`);
  // storm vs normal
  for (const [sid, nid] of [['storm-casual', 'casual'], ['storm-skilled', 'skilled']]) {
    if (!A[sid] || !A[nid]) continue;
    add('INFO', `Storm Tide vs normal (${nid})`, `Normal: wins ${pct(A[nid].winRate)}, cleared ${fmt(A[nid].cleared.mean, 1)}, lives ${fmt(A[nid].lives.mean, 1)}. Storm: wins ${pct(A[sid].winRate)}, cleared ${fmt(A[sid].cleared.mean, 1)}, lives ${fmt(A[sid].lives.mean, 1)}.`);
    if (A[sid].winRate >= 0.9 && A[sid].lives.mean >= 12) add('WARN', `Storm Tide is not a challenge for ${nid}-level play`, `Wins ${pct(A[sid].winRate)} with ${fmt(A[sid].lives.mean, 1)} lives left.`);
  }
  // waterlogged sand
  if (A.skilled) {
    const wet = A.skilled.perWave.filter(x => x.n && x.wet > 0);
    if (wet.length) add('INFO', 'Waterlogged towers', `Skilled has on average ${fmt(mean(wet.map(x => x.wet)), 1)} waterlogged sand towers at the start of high-tide waves (they fire 40% slower, no selling needed).`);
  }
  if (A.beamonly) {
    const a = A.beamonly;
    if (a.winRate > 0) add('WARN', 'Beam alone can win (beam too strong)', `Beam-only wins ${pct(a.winRate)} of runs, cleared ${fmt(a.cleared.mean, 1)} waves with ${fmt(a.finalTowers.mean, 1)} towers and ${fmt(a.finalShells.mean, 0)} shells hoarded.`);
    else if (a.cleared.mean > 10) add('WARN', 'Beam alone carries deep (beam strong)', `Beam-only (0-1 harpoon) cleared ${fmt(a.cleared.mean, 1)}/${W} waves on average; it lost lives on waves ${a.perWave.filter(x => x.n && x.livesLost > 0).map(x => x.w).join(', ') || 'none'}. It also hoards ${fmt(a.econ.lateUnspent, 0)} shells late with nothing built.`);
    else add('OK', 'Beam alone is not enough', `Beam-only cleared ${fmt(a.cleared.mean, 1)} waves, wins ${pct(a.winRate)}.`);
  }
  if (A.nobeam) {
    const a = A.nobeam, b = A['nobeam-bell'];
    let msg = `No-beam builder (no Bell) wins ${pct(a.winRate)}, cleared ${fmt(a.cleared.mean, 1)}, lives ${fmt(a.lives.mean, 1)}.`;
    if (b) msg += ` With Bell unlocked: wins ${pct(b.winRate)}, cleared ${fmt(b.cleared.mean, 1)}, lives ${fmt(b.lives.mean, 1)}.`;
    if (a.winRate === 0) add('INFO', 'Beam (or Bell) is mandatory', msg + ' docs/decisions.md says snuffers are meant to force this; check that new players are taught it before wave 6 (first snuffers).');
    else add('INFO', 'Beam is not mandatory', msg + ' decisions.md expects a no-beam run to die around wave 8-9.');
  }
  if (A.skilled && A.nobeam) {
    const d = A.skilled.lives.mean - A.nobeam.lives.mean;
    add('INFO', 'Beam value for the skilled builder', `Skilled with beam: wins ${pct(A.skilled.winRate)}, cleared ${fmt(A.skilled.cleared.mean, 1)}; without: wins ${pct(A.nobeam.winRate)}, cleared ${fmt(A.nobeam.cleared.mean, 1)} (delta lives ${fmt(d, 1)}).`);
  }

  // skill gap + ordering
  if (A.optimizer && A.newcomer) {
    const gap = A.optimizer.cleared.mean - A.newcomer.cleared.mean;
    const lg = A.optimizer.lives.mean - A.newcomer.lives.mean;
    if (gap < 2 && A.optimizer.winRate - A.newcomer.winRate < 0.2) add('WARN', 'Skill barely matters', `Optimizer cleared ${fmt(A.optimizer.cleared.mean, 1)} vs newcomer ${fmt(A.newcomer.cleared.mean, 1)} (lives ${fmt(A.optimizer.lives.mean, 1)} vs ${fmt(A.newcomer.lives.mean, 1)}).`);
    else add('INFO', 'Skill gap', `Optimizer wins ${pct(A.optimizer.winRate)} (cleared ${fmt(A.optimizer.cleared.mean, 1)}, lives ${fmt(A.optimizer.lives.mean, 1)}) vs newcomer ${pct(A.newcomer.winRate)} (cleared ${fmt(A.newcomer.cleared.mean, 1)}, lives ${fmt(A.newcomer.lives.mean, 1)}): ${fmt(gap, 1)} waves / ${fmt(lg, 1)} lives apart.`);
  }
  const order = ['optimizer', 'skilled', 'casual', 'newcomer'].filter(id => A[id]);
  const sc = id => A[id].cleared.mean + A[id].lives.mean / 20;
  const ok = order.every((id, i) => i === 0 || sc(order[i - 1]) >= sc(id) - 0.05);
  add(ok ? 'OK' : 'WARN', 'Sanity: persona ordering', `score = cleared + lives/20: ${order.map(id => id + ' ' + fmt(sc(id), 2)).join(' >= ')}${ok ? '' : ' (NOT monotone; bots may need tuning)'}.`);

  // session length
  for (const id of ['newcomer', 'casual', 'skilled']) {
    const a = A[id]; if (!a) continue;
    const m = a.sessionMinWin.n ? a.sessionMinWin.mean : a.sessionMin.mean;
    const label = a.sessionMinWin.n ? 'winning runs' : 'all runs (no wins)';
    if (m < 8 || m > 12.5) add('WARN', `Session length off target for ${a.label}`, `${fmt(m, 1)} min at 1x (${label}; range ${fmt(a.sessionMin.min, 1)}-${fmt(a.sessionMin.max, 1)}), target 8-12.5 min. Sim time ${fmt(a.simMin.mean, 1)} min plus assumed prep time.`);
    else add('OK', `Session length on target for ${a.label}`, `${fmt(m, 1)} min at 1x (${label}).`);
  }

  // rewind
  const rw = Object.values(A).filter(a => a.group !== 'ablation');
  const used = rw.reduce((s, a) => s + a.rewindN, 0), won = rw.reduce((s, a) => s + a.rewindWon, 0);
  if (used) {
    const rate = won / used;
    const by = rw.filter(a => a.rewindN).map(a => `${a.id} ${a.rewindWon}/${a.rewindN}`).join(', ');
    if (rate >= 0.7) add('WARN', 'Rewind rescues too often', `${won}/${used} rewound runs went on to win (${pct(rate)}). ${by}.`);
    else if (rate <= 0.2) add('INFO', 'Rewind rarely rescues a run', `${won}/${used} rewound runs went on to win (${pct(rate)}). It restarts from wave N-1 with >= 8 lives but the same build, so a doomed build stays doomed. ${by}.`);
    else add('INFO', 'Rewind rescue rate', `${won}/${used} (${pct(rate)}). ${by}.`);
  } else add('INFO', 'Rewind never used', 'No persona lost a run.');

  // tide
  const tr = ctx.tideSummary;
  if (tr && tr.delta !== null) {
    if (tr.delta >= 1 || tr.dTension >= 0.1) add('WARN', 'Tide change is a stress point', `First wave after a tide change: ${fmt(tr.lost, 2)} lives lost vs ${fmt(tr.neigh, 2)} on neighbouring waves (tension ${fmt(tr.tension, 2)} vs ${fmt(tr.tensionNeigh, 2)}), pooled over non-probe personas. Confounded by wave scaling, see Tide section.`);
    else add('INFO', 'Tide change is not a spike', `First wave after a tide change: ${fmt(tr.lost, 2)} lives lost vs ${fmt(tr.neigh, 2)} on neighbouring waves (tension ${fmt(tr.tension, 2)} vs ${fmt(tr.tensionNeigh, 2)}).`);
  }
  return flags;
}

// ---- tide analysis ---------------------------------------------------------------------------
export function tideAnalysis(A) {
  const rows = []; const pool = { lost: [], neigh: [], tension: [], tensionNeigh: [] };
  for (const a of Object.values(A)) {
    if (a.group === 'probe' || a.group === 'ablation' || a.group === 'storm' || a.id === 'beamonly') continue;
    const ch = a.perWave.filter(x => x.n && x.tideChanged && x.w > 1);
    const isCh = w => a.perWave[w - 1].tideChanged;
    const nb = ws => ws.filter(w => w >= 1 && w <= W && a.perWave[w - 1].n && !isCh(w));
    const L = [], LN = [], T = [], TN = [];
    for (const x of ch) {
      const n = nb([x.w - 1, x.w + 1]);
      if (!n.length) continue;
      L.push(x.livesLost); T.push(x.tension);
      LN.push(mean(n.map(w => a.perWave[w - 1].livesLost))); TN.push(mean(n.map(w => a.perWave[w - 1].tension)));
    }
    if (!L.length) continue;
    rows.push({ id: a.id, waves: ch.map(x => x.w), lost: mean(L), neigh: mean(LN), tension: mean(T), tensionNeigh: mean(TN) });
    pool.lost.push(...L); pool.neigh.push(...LN); pool.tension.push(...T); pool.tensionNeigh.push(...TN);
  }
  const summary = { lost: mean(pool.lost), neigh: mean(pool.neigh), tension: mean(pool.tension), tensionNeigh: mean(pool.tensionNeigh) };
  summary.delta = summary.lost === null ? null : summary.lost - summary.neigh;
  summary.dTension = summary.tension === null ? null : summary.tension - summary.tensionNeigh;
  return { rows, summary };
}

// ---- markdown ---------------------------------------------------------------------------------
function table(head, rows) {
  const line = r => '| ' + r.join(' | ') + ' |';
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}
const waveHead = ['persona', ...Array.from({ length: W }, (_, i) => 'w' + (i + 1))];
function matrix(A, key, d, ids) {
  return table(waveHead, ids.map(id => [id, ...A[id].perWave.map(x => x.n ? fmt(x[key], d) : '-')]));
}

export function renderMarkdown(ctx) {
  const { A, flags, personas, runs, tide, opts, runtimeSec, optChoices } = ctx;
  const ids = personas.map(p => p.id);
  const L = [];
  L.push('# Lantern Coast playtest lab');
  L.push('');
  L.push(`Generated by tools/playtest/lab.mjs. ${opts.runs} runs per persona (paired seeds 1000+i), ${personas.length} personas, fixed step dt=${fmt(opts.dt, 4)} s, ${W} waves, runtime ${fmt(runtimeSec, 1)} s. Bots act from outside the sim (src/ untouched); the game has no RNG during play, so run-to-run variation comes from bot jitter (placement choice, beam aim/timing).`);
  L.push('');
  L.push('## How to read this');
  L.push('- **tension**: max fraction of the route travelled by any enemy during the wave (1.00 = something leaked). **past75**: enemies that got beyond 75% of the route.');
  L.push('- **unspent**: shells left after the prep phase (hoarding / nothing to buy). **rich**: distinct affordable meaningful actions at prep start = affordable tower types with a good cell + upgradable towers.');
  L.push('- **dead%**: share of wave time with zero enemies on the board. **beam s**: seconds the beam was on. **oh**: overheats.');
  L.push('- Session minutes = sim time at 1x + assumed prep time (wave 1: 1.5x build time, later waves ' + COUNTDOWN + ' s auto countdown, or the build time if the bot calls the wave early; skilled personas bank the remaining countdown as shells). Build time assumed: newcomer 15 s, casual 10 s, skilled 8 s, beam-only 4 s.');
  L.push('- Rewind (Second Tide) is used automatically on the first defeat. Replayed waves are excluded from per-wave stats.');
  L.push('- Ablation = rerun of the skilled bot with one thing banned; it is a marginal-value estimate, not exact damage attribution.');
  L.push('');

  L.push('## Sim integrity checks');
  L.push(`- Beam damage on a stationary target: **${fmt(ctx.beamDps30, 1)} hp/s at dt=${fmt(ctx.opts.dt, 4)} (this run)**, **${fmt(ctx.beamDps60, 1)} hp/s at dt=1/60** (design value: 8 hp/s).`);
  L.push('');

  L.push('## Heuristic flags');
  L.push('');
  for (const f of flags) L.push(`- **[${f.sev}] ${f.title}**: ${f.evidence}`);
  L.push('');

  L.push('## Persona results');
  L.push('');
  L.push(table(['persona', 'group', 'win%', 'cleared mean (min-max)', 'final lives mean (min-max)', 'rewind used', 'rewind rescued', 'session min mean (min-max)', 'towers/levels at end', 'lens end'],
    ids.map(id => { const a = A[id]; return [`${id}: ${a.label}`, a.group, pct(a.winRate), `${fmt(a.cleared.mean, 1)} (${a.cleared.min}-${a.cleared.max})`, `${fmt(a.lives.mean, 1)} (${a.lives.min}-${a.lives.max})`, `${a.rewindN}/${a.n}`, a.rewindN ? `${a.rewindWon}/${a.rewindN}` : '-', `${fmt(a.sessionMin.mean, 1)} (${fmt(a.sessionMin.min, 1)}-${fmt(a.sessionMin.max, 1)})`, `${fmt(a.finalTowers.mean, 1)} / ${fmt(a.finalLevels.mean, 1)}`, fmt(a.finalLens.mean, 1)]; })));
  L.push('');

  L.push('## Lives lost per wave (mean over runs, first attempts only)');
  L.push('');
  L.push(matrix(A, 'livesLost', 1, ids));
  L.push('');
  L.push('## Tension per wave (max route fraction reached)');
  L.push('');
  L.push(matrix(A, 'tension', 2, ids));
  L.push('');
  L.push('## Unspent shells after building, per wave');
  L.push('');
  L.push(matrix(A, 'unspent', 0, ids));
  L.push('');
  L.push('## Decision richness per wave (affordable meaningful actions at prep start)');
  L.push('');
  L.push(matrix(A, 'richActions', 1, ids));
  L.push('');

  L.push('## Per-wave detail');
  for (const id of ['newcomer', 'casual', 'skilled', 'optimizer'].filter(i => A[i])) {
    L.push('');
    L.push(`### ${id}: ${A[id].label}`);
    L.push('');
    L.push(table(['wave', 'tide', 'lives lost', 'tension', 'past75', 'shells start', 'unspent', 'rich', 'cells', 'dur s', 'dead%', 'beam s', 'oh', 'wet', 'lens', 'sold', 'kills', 'earned', 'spent', 'towers', 'early%'],
      A[id].perWave.filter(x => x.n).map(x => [x.w, x.tideChanged ? 'CHANGE' : '', fmt(x.livesLost, 1), fmt(x.tension, 2), fmt(x.past75, 1), fmt(x.shells0, 0), fmt(x.unspent, 0), fmt(x.richActions, 1), fmt(x.richCells, 0), fmt(x.dur, 0), pct(x.deadFrac), fmt(x.beamOn, 1), fmt(x.overheats, 1), fmt(x.wet, 1), fmt(x.lens, 1), fmt(x.sold, 1), fmt(x.kills, 0), fmt(x.earned, 0), fmt(x.spent, 0), fmt(x.towers, 1), pct(x.earlyRate)])));
  }
  L.push('');

  L.push('## Economy');
  L.push('');
  L.push('Earned = kill rewards + wave clear bonus + early-call bonus. Spent = net tower/upgrade purchases (prep + mid-wave). Unspent = shells left after building.');
  L.push('');
  L.push(table(['persona', 'earned/wave', 'spent/wave', 'unspent w1-5', 'w6-10', 'w11-15', 'end bank'],
    ids.map(id => { const e = A[id].econ; return [id, fmt(e.earned, 0), fmt(e.spent, 0), fmt(e.unspent[0], 0), fmt(e.unspent[1], 0), fmt(e.unspent[2], 0), fmt(A[id].finalShells.mean, 0)]; })));
  L.push('');

  L.push('## Tide');
  L.push('');
  L.push('First wave after a tide change vs the neighbouring non-change waves (w-1, w+1), same persona. Waves also scale in difficulty, so a positive delta is only suggestive.');
  L.push('');
  L.push(table(['persona', 'change waves', 'lives lost (change)', 'lives lost (neighbours)', 'tension (change)', 'tension (neighbours)'],
    tide.rows.map(r => [r.id, r.waves.join(','), fmt(r.lost, 2), fmt(r.neigh, 2), fmt(r.tension, 2), fmt(r.tensionNeigh, 2)])));
  L.push('');
  const q = ['newcomer', 'casual', 'skilled'].filter(i => A[i]).map(id => `${id}: ${A[id].perWave.map(x => x.n ? fmt(x.wet, 1) : '-').join(' ')}`);
  L.push('Waterlogged sand towers (high tide, fire x0.6) standing at wave start, per wave:');
  q.forEach(s => L.push('- ' + s));
  L.push('');

  L.push('## Lighthouse Lens');
  L.push('');
  L.push('Lens tier owned at the start of each wave (mean over runs). Tiers: I 90 shells, II 160 (Clockwork Keeper, auto beam), III 300 (Master Lens, stronger auto).');
  L.push('');
  L.push(matrix(A, 'lens', 1, ids));
  L.push('');
  L.push(table(['persona', 'end tier (mean)', 'Lens I at wave', 'Lens II at wave', 'Lens III at wave'],
    ids.map(id => [id, fmt(A[id].finalLens.mean, 2), ...A[id].lensWave.map(x => x.n ? `${fmt(x.mean, 1)} (${x.n}/${A[id].n})` : '-')])));
  L.push('');

  L.push('## Ablation (marginal value of skilled-bot components)');
  L.push('');
  const base = A.skilled;
  const abl = [['skilled (baseline)', 'skilled'], ['no beam', 'nobeam'], ['no Harpoon', 'abl-no-harpoon'], ['no Net', 'abl-no-net'], ['no Mortar', 'abl-no-mortar'], ['no upgrades', 'no-upgrades']].filter(x => A[x[1]]);
  L.push(table(['variant', 'win%', 'cleared', 'final lives', 'lives delta vs baseline', 'cleared delta', 'towers'],
    abl.map(([n, id]) => { const a = A[id]; return [n, pct(a.winRate), fmt(a.cleared.mean, 1), fmt(a.lives.mean, 1), fmt(a.lives.mean - base.lives.mean, 1), fmt(a.cleared.mean - base.cleared.mean, 1), fmt(a.finalTowers.mean, 1)]; })));
  if (A['skilled-bell']) {
    L.push('');
    L.push('With Bell Buoy unlocked (baseline = skilled + Bell):');
    L.push('');
    const b2 = A['skilled-bell'];
    const ab2 = [['skilled + Bell (baseline)', 'skilled-bell'], ['no Bell (= skilled)', 'skilled'], ['no beam + Bell', 'nobeam-bell']].filter(x => A[x[1]]);
    L.push(table(['variant', 'win%', 'cleared', 'final lives', 'lives delta vs baseline'], ab2.map(([n, id]) => { const a = A[id]; return [n, pct(a.winRate), fmt(a.cleared.mean, 1), fmt(a.lives.mean, 1), fmt(a.lives.mean - b2.lives.mean, 1)]; })));
  }
  L.push('');
  L.push('Tower mix reached at the end of the game (mean count per run):');
  L.push('');
  L.push(table(['persona', 'harpoon', 'net', 'mortar', 'bell'], ids.map(id => { const rs = runs[id]; const m = t => fmt(mean(rs.map(r => r.mix[t] || 0)), 1); return [id, m('harpoon'), m('net'), m('mortar'), m('bell')]; })));
  L.push('');

  L.push('## Rewind');
  L.push('');
  const rwRows = ids.filter(id => A[id].rewindN).map(id => [id, `${A[id].rewindN}/${A[id].n}`, A[id].rewindFrom.join(','), `${A[id].rewindWon}/${A[id].rewindN}`]);
  L.push(rwRows.length ? table(['persona', 'runs that rewound', 'defeat wave(s)', 'won after rewind'], rwRows) : 'No persona used rewind.');
  L.push('');

  if (optChoices) {
    L.push('## Optimizer plan choices');
    L.push('');
    L.push(Object.entries(optChoices).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(', '));
    L.push('');
  }
  return L.join('\n');
}
