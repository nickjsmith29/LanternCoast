// Campaign lab: plays each night with the core personas using only the towers unlocked by then,
// measures win rate / lives / duration, "unlock impact" (did the new tower get used, did the build change)
// and per-unlock ablations (the featured night with and without the new tower).
import { LC, mean, fmt } from './common.mjs';
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';

export const CORE = ['newcomer', 'casual', 'skilled', 'optimizer'];
const LABEL = { newcomer: 'Newcomer', casual: 'Casual', skilled: 'Skilled', optimizer: 'Optimizer' };
const pct = x => x === null || x === undefined || Number.isNaN(x) ? '-' : Math.round(x * 100) + '%';

// share vector of gross spending by tower type (and lens), averaged over runs
function shareVec(runs) {
  const tot = {}; let sum = 0;
  for (const r of runs) {
    const t = Object.values(r.byType || {}).reduce((a, b) => a + b, 0) || 1;
    for (const [k, v] of Object.entries(r.byType || {})) tot[k] = (tot[k] || 0) + v / t;
    sum++;
  }
  const out = {};
  for (const k of Object.keys(tot)) out[k] = tot[k] / (sum || 1);
  return out;
}
function tvDist(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let d = 0;
  for (const k of keys) d += Math.abs((a[k] || 0) - (b[k] || 0));
  return d / 2;
}
// the thing a night introduces: a tower, or the lens
export function featured(n) {
  const N = LC.NIGHTS[n];
  if (N.newTower && N.newTower !== 'harpoon') return N.newTower;
  if (N.newFeature === 'lens') return 'lens';
  return null;
}

export function runCampaign(opts) {
  const all = personas();
  const pers = CORE.map(id => all.find(p => p.id === id)).filter(p => opts.personas.includes(p.id));
  const nights = opts.nights;
  const cell = {}; // cell[night][persona] = {runs, ...}
  for (const n of nights) {
    cell[n] = {};
    for (const p of pers) {
      const runs = [];
      const nr = p.id === 'optimizer' ? Math.max(2, Math.ceil(opts.runs / 2)) : opts.runs;
      for (let i = 0; i < nr; i++) runs.push(runGame(p, i, { night: n }));
      cell[n][p.id] = summarize(runs);
      process.stderr.write(`night ${String(n).padStart(2)} ${p.id.padEnd(10)} wins ${runs.filter(r => r.won).length}/${runs.length} lives ${fmt(cell[n][p.id].lives)}\n`);
    }
  }
  // unlock impact: night n featured tower T, compared with night n-1
  const impact = [];
  for (const n of nights) {
    const T = featured(n);
    if (!T) continue;
    for (const p of pers) {
      const c = cell[n][p.id];
      const prev = nights.includes(n - 1) ? cell[n - 1][p.id] : null;
      const shares = c.shares;
      const total = Object.values(c.runs.map(r => r.byType[T] > 0 ? 1 : 0)).reduce((a, b) => a + b, 0);
      impact.push({
        night: n, tower: T, persona: p.id,
        share: shares[T] || 0, adopted: total / c.runs.length,
        shift: prev ? tvDist(shares, prev.shares) : null,
        prevShare: prev ? (prev.shares[T] || 0) : null
      });
    }
  }
  // ablation: the featured night with the tower banned (lens: no lens)
  const ablation = [];
  if (opts.ablate) {
    for (const n of nights) {
      const T = featured(n);
      if (!T) continue;
      const N = LC.NIGHTS[n], hg0 = N.hpGrow, h20 = N.hpGrow2 || 0;
      for (const p of pers.filter(q => q.id !== 'optimizer')) {
        const runs = [], sRuns = [], sNo = [];
        for (let i = 0; i < opts.runs; i++) runs.push(runGame(p, i, T === 'lens' ? { night: n, noLens: true } : { night: n, ban: [T] }));
        // stressed night (tougher late fog): shows what the tower is worth once the night bites
        N.hpGrow = hg0 * opts.stress; N.hpGrow2 = h20 * opts.stress;
        for (let i = 0; i < opts.runs; i++) { sRuns.push(runGame(p, i, { night: n })); sNo.push(runGame(p, i, T === 'lens' ? { night: n, noLens: true } : { night: n, ban: [T] })); }
        N.hpGrow = hg0; N.hpGrow2 = h20;
        const without = summarize(runs), withT = cell[n][p.id], sw = summarize(sRuns), sn = summarize(sNo);
        ablation.push({ night: n, tower: T, persona: p.id, withWin: withT.win, withLives: withT.lives, withoutWin: without.win, withoutLives: without.lives, sWithWin: sw.win, sWithLives: sw.lives, sNoWin: sn.win, sNoLives: sn.lives });
        process.stderr.write(`ablate night ${n} ${p.id} no-${T}: wins ${pct(without.win)} (with ${pct(withT.win)}) lives ${fmt(without.lives)} (with ${fmt(withT.lives)})\n`);
      }
    }
  }
  return { nights, personas: pers.map(p => p.id), cell, impact, ablation, opts };
}

function summarize(runs) {
  return {
    runs,
    n: runs.length,
    win: runs.filter(r => r.won).length / runs.length,
    lives: mean(runs.map(r => r.lives)),            // lives left at the end (0 on a loss)
    cleared: mean(runs.map(r => r.cleared)),
    minutes: mean(runs.map(r => r.sessionMin)),
    rewound: runs.filter(r => r.rewindUsed).length / runs.length,
    stars: mean(runs.map(r => r.stars || 0)),
    star3: runs.filter(r => r.stars >= 3).length / runs.length,
    towers: mean(runs.map(r => r.finalTowers)),
    mill: mean(runs.map(r => r.millIncome || 0)),
    shares: shareVec(runs)
  };
}

export function renderCampaign(res) {
  const L = [];
  const { nights, personas: ps, cell } = res;
  L.push('# Lantern Coast campaign lab', '');
  L.push(`Runs per cell: ${res.opts.runs} (optimizer: half). Bots use only the towers unlocked by each night. Step ${res.opts.dt.toFixed(4)} s.`, '');
  L.push('## Per night, per persona', '');
  L.push('| Night | Waves | Persona | Win rate | Lives left (avg) | Waves cleared | Session min (1x) | Second Tide used | Towers built |');
  L.push('|---|---|---|---|---|---|---|---|---|');
  for (const n of nights) for (const id of ps) {
    const c = cell[n][id], N = LC.NIGHTS[n];
    L.push(`| ${n} ${N.name} | ${N.total} | ${LABEL[id]} | ${pct(c.win)} | ${fmt(c.lives)} | ${fmt(c.cleared)} | ${fmt(c.minutes)} | ${pct(c.rewound)} | ${fmt(c.towers)} |`);
  }
  L.push('', '## Unlock impact (the night a new tower or the Lens first appears)', '');
  L.push('Share = gross shells spent on the new tower (placing + upgrading; the Lens counts its tiers) divided by all shells spent. Shift = total variation distance between this night\'s spend mix and the previous night\'s (0 = same build, 1 = totally different). Adopted = runs that bought it at all.', '');
  L.push('| Night | New | Persona | Spend share | Share the night before | Adopted | Build shift vs previous night |');
  L.push('|---|---|---|---|---|---|---|');
  for (const r of res.impact) L.push(`| ${r.night} ${LC.NIGHTS[r.night].name} | ${r.tower === 'lens' ? 'Lens' : LC.TOWER_DEFS[r.tower].name} | ${LABEL[r.persona]} | ${pct(r.share)} | ${r.prevShare === null ? '-' : pct(r.prevShare)} | ${pct(r.adopted)} | ${r.shift === null ? '-' : fmt(r.shift, 2)} |`);
  if (res.ablation.length) {
    L.push('', '## Ablation: the featured night with and without the new tower', '');
    L.push(`Normal = the night as shipped. Stressed = the same night with ${res.opts.stress}x the HP growth per wave (late waves tougher), to show what the tower is worth when the night really bites.`, '');
    L.push('| Night | Removed | Persona | Win with | Win without | Lives with | Lives without | Stressed: win with | without | lives with | without |', '|---|---|---|---|---|---|---|---|---|---|---|');
    for (const r of res.ablation) L.push(`| ${r.night} | ${r.tower === 'lens' ? 'Lens' : LC.TOWER_DEFS[r.tower].name} | ${LABEL[r.persona]} | ${pct(r.withWin)} | ${pct(r.withoutWin)} | ${fmt(r.withLives)} | ${fmt(r.withoutLives)} | ${pct(r.sWithWin)} | ${pct(r.sNoWin)} | ${fmt(r.sWithLives)} | ${fmt(r.sNoLives)} |`);
  }
  L.push('', '## Spend mix per night (casual and skilled, share of shells)', '');
  const types = [...LC.TOWER_ORDER, 'lens'];
  L.push('| Night | Persona | ' + types.join(' | ') + ' |', '|---|---|' + types.map(() => '---').join('|') + '|');
  for (const n of nights) for (const id of ps.filter(x => x === 'casual' || x === 'skilled')) {
    const sh = cell[n][id].shares;
    L.push(`| ${n} | ${LABEL[id]} | ` + types.map(t => sh[t] ? pct(sh[t]) : '').join(' | ') + ' |');
  }
  return L.join('\n') + '\n';
}
