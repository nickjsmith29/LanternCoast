// Uncharted Coast lab: personas x card strategies over many coasts, in parallel.
//   node tools/playtest/uncharted.mjs [--seeds 60] [--out DIR] [--dt 0.0167] [--personas newcomer,casual,skilled]
//        [--strategies random,combiner,nets,blast,tide,light,shells] [--worst 10] [--hp '{"a":0.1}'] [--quick]
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { cfg } from './common.mjs';
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
const require = createRequire(import.meta.url);
const UN = require('../../src/uncharted.js');

export const coastSeed = (i) => ((i + 7) * 2654435761) >>> 2;

// ---- how each strategy takes a find ----
const famOf = (id) => UN.CARDS[id].fam;
const rank = { rare: 3, combo: 2, start: 1 };
// which finds feed each other: the game's own list of combinations
const PAIRS = UN.COMBOS;
// how strong each find has proved on its own (1 weak to 4 strong), as a player who has seen them all would rank them
const WORTH = { rising: 4, wreck: 4, richc: 4, sunfire: 4, haul: 4, cluster: 4, knots: 3.5, tar: 3.5, allsnag: 3.5, gift: 3.5, lonely: 3.5, twofor: 3, cold: 3, twin: 3, crossfire: 2.5, glue: 2.5, chain: 1.5, kegs: 2.5, tips: 2.5, biglens: 2.5,
  keen: 2, crew: 2, breakers: 2, bigger: 2, drag: 2, catch: 2, sealegs: 2, saltpay: 1.5, refund: 1.5, bulk: 1.5, elbow: 1.5, purse: 1.5, spear: 2, deepw: 1.5, fusep: 1.5, holdfast: 1.5, network: 1, undertow: 1, stilts: 1, warm: 1 };
function score(G, id) { // what a player who plans would value: it works with what they hold and with the towers they have
  const c = UN.CARDS[id], held = G.un.list.filter((q) => famOf(q) === c.fam).length;
  let s = WORTH[id] + held * 0.3;
  for (const [a, b] of PAIRS) if ((a === id && G.un.cards[b]) || (b === id && G.un.cards[a])) s += 1.4;
  if (c.need) { const n = G.towers.filter((t) => t.type === c.need).length; s += n ? Math.min(1.2, n * 0.3) - 0.3 : -1.5; }
  return s;
}
function picker(strategy, log) {
  return (G, rng) => {
    if (strategy.startsWith('only')) { G.offer = null; return; } // card strength probe: nothing beyond the cards given at the start
    const ids = G.offer.cards.map((c) => c.id);
    let want = -1;
    if (strategy === 'random') want = Math.floor(rng() * ids.length);
    else if (strategy === 'combiner') {
      const sc = ids.map((id) => score(G, id) + rng() * 0.3);
      want = sc.indexOf(Math.max(...sc));
      if (sc[want] < 3 && UN.redeal(G)) return;
    } else {
      const mine = ids.map((id, i) => [famOf(id) === strategy ? rank[UN.CARDS[id].kind] : 0, i]).sort((a, b) => b[0] - a[0]);
      if (!mine[0][0]) { if (UN.redeal(G)) return; want = Math.floor(rng() * ids.length); } else want = mine[0][1];
    }
    log.push({ offered: ids, took: ids[want], at: G.wave });
    UN.pickCard(G, want);
  };
}
// a player who reads their finds leans the build toward them
function tilt(G, c) {
  const list = G.un.list, out = Object.assign({}, c), extra = [];
  for (const id of list) { const d = UN.CARDS[id]; if (d.need && (d.need !== 'lamppost' || (G.towers.length >= 7 && G.towers.filter((t) => t.type === 'lamppost').length < 2))) extra.push(d.need); } // a lamp is only worth it once there are towers to light
  if (extra.length) { const base = c.campOrder || c.order || ['harpoon', 'net', 'harpoon', 'mortar', 'bell', 'harpoon', 'lamppost', 'net', 'mortar']; const o = []; base.forEach((t, i) => { o.push(t); if (i % 3 === 2) o.push(extra[((i / 3) | 0) % extra.length]); }); if (c.campOrder || !c.order) out.campOrder = o; else out.order = o; }
  if (G.un.cards.elbow || G.un.cards.lonely) out.solo = true;
  if (G.un.cards.sealegs || G.un.cards.stilts) out.tideAware = false;
  return out;
}

export function playOne(pid, strategy, i, seed, keep) {
  const persona = personas().find((p) => p.id === pid), finds = [];
  const r = runGame(persona, i, { make: () => {
    const G = UN.newRun({ seed, noEvents: true, towers: LOADOUT });
    if (strategy.startsWith('only:')) for (const id of strategy.slice(5).split('+')) { G.offer = { un: true, cards: [{ id }] }; UN.pickCard(G, 0); }
    return G;
  }, pick: picker(strategy, finds), tilt, keep: true,
    carryOn: keep ? (G) => { UN.keepGoing(G); } : null,
    shop: keep ? (G) => { if (UN.canBuy(G) && G.shells >= UN.price(G) + 100) UN.buyFind(G); while (G.offer) picker(strategy, finds)(G, Math.random); } : null });
  return { pid, strategy, i, seed, code: UN.codeOf(seed), won: r.won, waves: r.cleared, min: r.sessionMin, simMin: r.simSec / 60, lives: r.lives, rewound: r.rewindUsed, finds, list: r.G.un.list, towers: r.mix, booms: r.G.un.booms };
}
// the six a player with everything unlocked would most likely bring
const LOADOUT = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'];

if (!isMainThread && workerData && workerData.dt) { // only this file's own workers: balance-check imports playOne into its own
  if (workerData.hp) Object.assign(UN.HP, workerData.hp);
  cfg.dt = workerData.dt;
  parentPort.on('message', (job) => { if (!job) process.exit(0); parentPort.postMessage(playOne(...job)); });
  parentPort.postMessage(null);
} else if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const seeds = +arg('seeds', 60), out = arg('out', 'playtest-out/uncharted'), dt = +arg('dt', 1 / 60);
  const P = arg('personas', 'newcomer,casual,skilled').split(','), S = arg('strategies', 'random,combiner,nets,blast,tide,light,shells').split(','), worstN = +arg('worst', 10), keepSeeds = +arg('keep', 30);
  const hp = arg('hp', '') ? JSON.parse(arg('hp', '')) : null;
  const t0 = Date.now();
  const n = Math.max(1, os.cpus().length);
  const workers = Array.from({ length: n }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { dt, hp } }));
  const run = (jobs) => new Promise((res, rej) => {
    const results = new Array(jobs.length); let next = 0, done = 0;
    const feed = (w) => { if (next < jobs.length) { const k = next++; w.job = k; w.postMessage(jobs[k]); } };
    workers.forEach((w) => {
      w.removeAllListeners('message'); w.removeAllListeners('error'); w.on('error', rej);
      w.on('message', (m) => { if (m) { results[w.job] = m; if (++done === jobs.length) res(results); } feed(w); });
      if (w.started) feed(w); w.started = true;
    });
  });
  const jobs = [];
  for (const p of P) for (const s of S) for (let i = 0; i < seeds; i++) jobs.push([p, s, i, coastSeed(i)]);
  const all = await run(jobs);
  const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const pct = (a) => a.length ? Math.round(100 * a.filter((r) => r.won).length / a.length) : 0;
  const L = ['# Uncharted Coast lab', '', `${seeds} coasts, ${all.length} runs, step ${dt.toFixed(4)} s, towers: ${LOADOUT.join(', ')}.`, ''];
  L.push('## Win rate by persona and card strategy', '', '| Persona | ' + S.join(' | ') + ' | all |', '|---|' + S.map(() => '---').join('|') + '|---|');
  for (const p of P) { const mine = all.filter((r) => r.pid === p); L.push(`| ${p} | ` + S.map((s) => pct(mine.filter((r) => r.strategy === s)) + '%').join(' | ') + ` | ${pct(mine)}% |`); }
  L.push('', '## Waves, time and spread', '', '| Persona | waves (mean) | sd of waves | minutes at 1x | fighting minutes | Second Tide used |', '|---|---|---|---|---|---|');
  for (const p of P) { const m = all.filter((r) => r.pid === p), w = m.map((r) => r.waves), mu = mean(w); const won = m.filter((r) => r.won); L.push(`| ${p} | ${mu.toFixed(1)} | ${Math.sqrt(mean(w.map((x) => (x - mu) ** 2))).toFixed(1)} | ${mean(won.map((r) => r.min)).toFixed(1)} | ${mean(won.map((r) => r.simMin)).toFixed(1)} | ${Math.round(100 * mean(m.map((r) => r.rewound ? 1 : 0)))}% |`); }
  const bySeed = []; for (let i = 0; i < seeds; i++) { const m = all.filter((r) => r.i === i); bySeed.push({ i, code: m[0].code, seed: m[0].seed, win: pct(m), waves: mean(m.map((r) => r.waves)), skilled: pct(m.filter((r) => r.pid === 'skilled')) }); }
  bySeed.sort((a, b) => a.win - b.win || a.waves - b.waves);
  L.push('', `Spread between coasts (all runs): win rate from ${bySeed[0].win}% to ${bySeed[bySeed.length - 1].win}%, median ${bySeed[seeds >> 1].win}%.`);
  if (worstN && P.includes('skilled')) {
    const worst = bySeed.slice(0, worstN), again = [];
    for (const w of worst) for (let k = 0; k < 10; k++) again.push(['skilled', S.includes('combiner') ? 'combiner' : S[0], 1000 + k * 37 + w.i, w.seed]);
    const res = await run(again);
    L.push('', '## The worst coasts, replayed 10 times each by the skilled bot', '', '| Coast | wins of 10 | mean waves |', '|---|---|---|');
    worst.forEach((w, j) => { const m = res.slice(j * 10, j * 10 + 10); L.push(`| ${w.code} | ${m.filter((r) => r.won).length} | ${mean(m.map((r) => r.waves)).toFixed(1)} |`); });
  }
  if (keepSeeds) {
    // "Keep going": how far a run that has won the fifteenth wave can get
    const kj = []; for (const p of P) for (let i = 0; i < keepSeeds; i++) kj.push([p, 'combiner', i, coastSeed(i), true]);
    const far = (await run(kj)).filter((r) => r.won);
    L.push('', '## Keep going (runs that held 15 waves, combining finds)', '', '| Persona | runs | waves: 10th / median / 90th / best |', '|---|---|---|');
    for (const p of P) { const w = far.filter((r) => r.pid === p).map((r) => r.waves).sort((a, b) => a - b); if (w.length) L.push(`| ${p} | ${w.length} | ${w[Math.floor(w.length * 0.1)]} / ${w[w.length >> 1]} / ${w[Math.floor(w.length * 0.9)]} / ${w[w.length - 1]} |`); }
  }
  L.push('', '## Cards', '', 'Taken = share of times taken when offered. In wins = share of winning runs offered it that took it. Effect = mean waves of runs that took it minus runs that were offered it and passed.', '', '| Card | family | offered (runs) | taken | in wins | effect |', '|---|---|---|---|---|---|');
  for (const id of UN.CARD_ORDER) {
    let off = 0, took = 0; const off_ = all.filter((r) => r.finds.some((f) => f.offered.includes(id)));
    for (const r of all) for (const f of r.finds) if (f.offered.includes(id)) { off++; if (f.took === id) took++; }
    const winsOff = off_.filter((r) => r.won), got = off_.filter((r) => r.list.includes(id)), passed = off_.filter((r) => !r.list.includes(id));
    // by the random pickers only, so it isn't just "good players take it"
    const rg = got.filter((r) => r.strategy === 'random'), rp = passed.filter((r) => r.strategy === 'random');
    L.push(`| ${UN.CARDS[id].name} | ${UN.CARDS[id].fam} | ${off_.length} | ${off ? Math.round(100 * took / off) : 0}% | ${winsOff.length ? Math.round(100 * winsOff.filter((r) => r.list.includes(id)).length / winsOff.length) : 0}% | ${(mean(got.map((r) => r.waves)) - mean(passed.map((r) => r.waves))).toFixed(1)} (random picks: ${rg.length && rp.length ? (mean(rg.map((r) => r.waves)) - mean(rp.map((r) => r.waves))).toFixed(1) : '-'}) |`);
  }
  const fams = S.filter((s) => UN.FAMILIES[s]);
  if (fams.length) L.push('', '## Families (one-family strategy)', '', '| Family | win rate | mean waves |', '|---|---|---|', ...fams.map((f) => { const m = all.filter((r) => r.strategy === f); return `| ${f} | ${pct(m)}% | ${mean(m.map((r) => r.waves)).toFixed(1)} |`; }));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'uncharted.md'), L.join('\n') + '\n');
  fs.writeFileSync(path.join(out, 'uncharted.json'), JSON.stringify(all.map((r) => ({ ...r, finds: undefined }))));
  console.log(L.join('\n'));
  console.error(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  workers.forEach((w) => w.terminate());
}
