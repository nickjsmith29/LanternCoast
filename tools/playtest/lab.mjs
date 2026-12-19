#!/usr/bin/env node
// Playtest lab: runs scripted personas against src/sim.js and writes lab.json + lab.md.
// Usage: node tools/playtest/lab.mjs [--runs N] [--out DIR] [--dt S] [--only id1,id2]
//        node tools/playtest/lab.mjs --campaign [--nights 1,4,6 | 13-28] [--personas newcomer,casual] [--no-ablate]  (night campaign lab -> campaign.md)
// A/B a balance change: copy src/sim.js, edit the copy, run with LC_SIM=path/to/copy.js
import fs from 'fs';
import path from 'path';
import { cfg, LC } from './common.mjs';
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
import { aggregate, beamProbe, computeFlags, renderMarkdown, tideAnalysis } from './report.mjs';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const opts = { runs: Math.max(1, +arg('runs', 8) || 8), out: arg('out', 'playtest-out'), dt: +arg('dt', 1 / 60) || 1 / 60 };
cfg.dt = opts.dt;

const t0 = Date.now();
if (argv.includes('--campaign')) {
  const { runCampaign, renderCampaign, CORE } = await import('./campaign.mjs');
  const nightsArg = arg('nights', '');
  const lastNight = LC.NIGHTS.length - 1;
  // accepts 1,4,6 and ranges such as 13-28; default is every night on every map
  const nights = (nightsArg ? nightsArg.split(',').flatMap(t => { const m = t.match(/^(\d+)-(\d+)$/); return m ? Array.from({ length: +m[2] - +m[1] + 1 }, (_, i) => +m[1] + i) : [Number(t)]; }) : Array.from({ length: lastNight }, (_, i) => i + 1)).filter(n => n >= 1 && n <= lastNight);
  const pArg = arg('personas', CORE.join(',')).split(',');
  const res = runCampaign({ runs: opts.runs, dt: opts.dt, nights, personas: pArg, ablate: !argv.includes('--no-ablate'), stress: +arg('stress', 1.3) || 1.3 });
  fs.mkdirSync(opts.out, { recursive: true });
  fs.writeFileSync(path.join(opts.out, 'campaign.md'), renderCampaign(res));
  const slim = { ...res, cell: Object.fromEntries(Object.entries(res.cell).map(([n, o]) => [n, Object.fromEntries(Object.entries(o).map(([id, c]) => [id, { ...c, runs: undefined }]))])) };
  fs.writeFileSync(path.join(opts.out, 'campaign.json'), JSON.stringify(slim));
  process.stderr.write(`campaign done in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${opts.out}/campaign.md\n`);
  process.exit(0);
}
const only = arg('only', '').split(',').filter(Boolean);
const list = personas().filter(p => !only.length || only.includes(p.id));
const runsBy = {};
for (const p of list) {
  runsBy[p.id] = [];
  for (let i = 0; i < opts.runs; i++) runsBy[p.id].push(runGame(p, i));
  const r = runsBy[p.id];
  process.stderr.write(`${p.id.padEnd(16)} wins ${r.filter(x => x.won).length}/${r.length}\n`);
}

const A = aggregate(list, runsBy);
const tide = tideAnalysis(A);
const optChoices = {};
for (const r of runsBy.optimizer || []) for (const n of r.optPlans || []) optChoices[n] = (optChoices[n] || 0) + 1;
const ctx = { A, runs: runsBy, personas: list, tide, opts, optChoices, tideSummary: tide.summary, beamDps30: beamProbe(opts.dt), beamDps60: beamProbe(1 / 60) };
ctx.flags = computeFlags(A, ctx);
ctx.runtimeSec = (Date.now() - t0) / 1000;

fs.mkdirSync(opts.out, { recursive: true });
fs.writeFileSync(path.join(opts.out, 'lab.md'), renderMarkdown(ctx));
fs.writeFileSync(path.join(opts.out, 'lab.json'), JSON.stringify({
  opts, runtimeSec: ctx.runtimeSec, personas: list.map(p => ({ id: p.id, label: p.label, group: p.group, meta: p.meta, daily: p.daily, buildSec: p.buildSec, beam: p.beam })),
  integrity: { beamDpsAt30: ctx.beamDps30, beamDpsAt60: ctx.beamDps60 }, flags: ctx.flags, aggregates: A, tide, optChoices, runs: runsBy
}));
process.stderr.write(`done in ${ctx.runtimeSec.toFixed(1)}s -> ${opts.out}/lab.md, lab.json\n`);
