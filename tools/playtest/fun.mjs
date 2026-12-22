#!/usr/bin/env node
// Core-fun acceptance probe: persona x night table of wins, lives lost, ability share of damage, casts per minute and night length.
// Usage: node tools/playtest/fun.mjs [--runs N] [--nights 5-12] [--personas skilled,casual] [--hp 1.3] [--nocast] [--rush] [--keeper]
import { cfg } from './common.mjs';
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const runs = +arg('runs', 8);
const [a, b] = arg('nights', '1-12').split('-').map(Number);
const ids = arg('personas', 'newcomer,casual,skilled').split(',');
const o = { hp: +arg('hp', 1) || 1, noCast: argv.includes('--nocast'), rush: argv.includes('--rush'), keeper: argv.includes('--keeper') };
cfg.dt = 1 / 30;
const mean = x => x.reduce((s, v) => s + v, 0) / (x.length || 1);
console.log('night persona   wins  lost  abil%  casts/min  session(min,1x)  early  firstShot(s)  longest/shortest wave(s)');
for (let n = a; n <= (b || a); n++) for (const id of ids) {
  const p = personas().find(x => x.id === id), rs = [];
  for (let i = 0; i < runs; i++) rs.push(runGame(p, i, Object.assign({ night: n }, o)));
  console.log(String(n).padStart(3), id.padEnd(10), (100 * rs.filter(r => r.won).length / runs).toFixed(0).padStart(4) + '%', mean(rs.map(r => r.lost)).toFixed(1).padStart(5),
    (100 * mean(rs.map(r => r.abShare))).toFixed(0).padStart(5) + '%', (mean(rs.map(r => r.casts / (r.simSec / 60)))).toFixed(1).padStart(8), mean(rs.map(r => r.sessionMin)).toFixed(1).padStart(10), mean(rs.map(r => r.earlyCalls)).toFixed(1).padStart(8),
    mean(rs.flatMap(r => r.waves.filter(w => w.firstShot != null && !w.replay).map(w => w.firstShot))).toFixed(1).padStart(8),
    Math.max(...rs.flatMap(r => r.waves.map(w => w.dur))).toFixed(0) + '/' + Math.min(...rs.flatMap(r => r.waves.map(w => w.dur))).toFixed(0));
}
