// Has any night quietly become harder or easier? Fixed-seed computer players (tools/playtest) play all 28 nights and a few
// Uncharted coasts, and the results are held against the recorded ones in balance-baseline.json.
//   node tools/critic/balance-check.mjs                        compare; exit 1 if any night or coast moved
//   node tools/critic/balance-check.mjs --update --reason "why"   record today's results, with the reason kept in the file
// The games are fully seeded, so an unchanged game gives the same numbers every time; the small tolerances only allow for
// harmless differences (the order two equal things happen in). It does not judge whether a night FEELS right: it says that it
// changed, and by how much. About 15 s on 4 cores.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { fileURLToPath } from 'url';
import { runGame } from '../playtest/runner.mjs';
import { personas } from '../playtest/bots.mjs';
import { playOne, coastSeed } from '../playtest/uncharted.mjs';

const BOTS = ['newcomer', 'casual', 'skilled'], SEEDS = 3, NIGHTS = 28, COASTS = 4;
// how far a mean may move before it counts: wins of the games, lives left, waves held, how close the fog came (0..1), seconds
const TOL = { wins: 0, lives: 0.3, waves: 0.15, closest: 0.012, seconds: 0.02 };
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'balance-baseline.json');

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const nums = (r) => ({ won: r.won ? 1 : 0, lives: r.lives, waves: r.waves, closest: r.closest, seconds: r.seconds });
function play(job) {
  if (job.night) {
    const r = runGame(personas().find((p) => p.id === job.bot), job.seed, { night: job.night });
    return nums({ won: r.won, lives: r.lives, waves: r.cleared, closest: mean(r.waves.map((w) => w.tension)), seconds: r.simSec });
  }
  const r = playOne(job.bot, 'combiner', job.coast, coastSeed(job.coast));
  return nums({ won: r.won, lives: r.lives, waves: r.waves, closest: 0, seconds: r.simMin * 60 });
}

if (!isMainThread) {
  parentPort.on('message', (job) => { if (!job) process.exit(0); parentPort.postMessage(play(job)); });
} else {
  const argv = process.argv.slice(2), update = argv.includes('--update');
  const reason = argv.includes('--reason') ? (argv[argv.indexOf('--reason') + 1] || '').trim() : '';
  if (update && reason.length < 8) { console.log('balance-check: --update needs --reason "why the numbers are meant to change"'); process.exit(2); }
  const t0 = Date.now(), jobs = [];
  for (let night = 1; night <= NIGHTS; night++) for (const bot of BOTS) for (let seed = 0; seed < SEEDS; seed++) jobs.push({ key: 'Night ' + night, night, bot, seed });
  for (let coast = 0; coast < COASTS; coast++) for (const bot of BOTS) jobs.push({ key: 'Coast ' + (coast + 1), coast, bot });
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, os.cpus().length)) }, () => new Promise((res, rej) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: {} });
    let k = -1;
    const feed = () => { if (next < jobs.length) { k = next++; w.postMessage(jobs[k]); } else { w.postMessage(null); res(); } };
    w.on('message', (m) => { out[k] = m; feed(); });
    w.on('error', rej);
    feed();
  })));
  const now = {};
  for (const key of new Set(jobs.map((j) => j.key))) {
    const mine = out.filter((_, i) => jobs[i].key === key), of = (f) => +mean(mine.map((r) => r[f])).toFixed(3);
    now[key] = { games: mine.length, wins: mine.filter((r) => r.won).length, lives: of('lives'), waves: of('waves'), closest: of('closest'), seconds: of('seconds') };
  }
  const secs = () => Math.round((Date.now() - t0) / 1000) + ' s';
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (update) {
    const history = (old ? old.history : []).concat({ date: new Date().toISOString().slice(0, 10), reason });
    const rows = Object.entries(now).map(([k, v]) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n');
    fs.writeFileSync(file, '{\n  "history": ' + JSON.stringify(history, null, 2).replace(/\n/g, '\n  ') + ',\n  "results": {\n' + rows + '\n  }\n}\n');
    console.log('balance-check: recorded ' + Object.keys(now).length + ' nights and coasts in ' + secs() + ' (' + reason + ')');
    process.exit(0);
  }
  if (!old) { console.log('balance-check: there is no baseline yet, record one with --update --reason "..."'); process.exit(2); }
  let moved = 0;
  for (const key of new Set([...Object.keys(old.results), ...Object.keys(now)])) {
    const a = old.results[key], b = now[key];
    if (!a || !b) { moved++; console.log('FAIL balance [' + key + '] ' + (a ? 'is in the baseline but was not played' : 'has no baseline')); continue; }
    const diff = [];
    const look = (f, label, tol) => { if (Math.abs(b[f] - a[f]) > tol + 1e-9) diff.push(label + ' ' + a[f] + ' -> ' + b[f]); };
    look('wins', 'wins of ' + b.games, TOL.wins); look('lives', 'lives left', TOL.lives); look('waves', 'waves held', TOL.waves);
    look('closest', 'how close the fog got', TOL.closest); look('seconds', 'fighting seconds', a.seconds * TOL.seconds);
    if (!diff.length) continue;
    moved++;
    const ease = (b.wins - a.wins) * 100 + (b.lives - a.lives) + (a.closest - b.closest) * 100;
    console.log('FAIL balance [' + key + '] ' + (ease < 0 ? 'got harder' : ease > 0 ? 'got easier' : 'plays differently') + ': ' + diff.join(', '));
  }
  console.log(moved ? moved + ' moved. If that is meant, record it: node tools/critic/balance-check.mjs --update --reason "..."  (' + secs() + ')'
    : 'balance-check: ' + Object.keys(now).length + ' nights and coasts play as recorded (' + secs() + ')');
  process.exit(moved ? 1 : 0);
}
