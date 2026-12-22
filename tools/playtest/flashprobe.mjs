#!/usr/bin/env node
// Flash probe: skilled vs mindless caster. Usage: node tools/playtest/flashprobe.mjs [runs] [nights...]
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
const runs = +(process.argv[2] || 8), nights = process.argv.slice(3).map(Number); if (!nights.length) nights.push(7, 8, 9, 10, 11);
const P = personas();
let gap = 0;
for (const n of nights) {
  const row = {};
  for (const id of ['skilled', 'mindless']) {
    const p = P.find(x => x.id === id), rs = [];
    for (let i = 0; i < runs; i++) rs.push(runGame(p, i, { night: n }));
    const mins = rs.map(r => (r.simSec || 60) / 60);
    row[id] = { win: rs.filter(r => r.won).length, lost: rs.reduce((a, r) => a + (r.lost || 0), 0) / runs, cpm: rs.reduce((a, r, i) => a + (r.casts || 0) / (mins[i] || 1), 0) / runs, ab: rs.reduce((a, r) => a + (r.abShare || 0), 0) / runs };
  }
  gap += row.mindless.lost - row.skilled.lost;
  console.log('night', String(n).padStart(2), 'skilled lost', row.skilled.lost.toFixed(1), 'casts/min', row.skilled.cpm.toFixed(1), 'ab%', (100 * row.skilled.ab).toFixed(0), '| mindless lost', row.mindless.lost.toFixed(1), 'casts/min', row.mindless.cpm.toFixed(1), 'ab%', (100 * row.mindless.ab).toFixed(0), '| wins', row.skilled.win + '/' + runs, row.mindless.win + '/' + runs);
}
console.log('average lives the mindless caster loses beyond skilled:', (gap / nights.length).toFixed(1));
