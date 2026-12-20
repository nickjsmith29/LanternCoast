#!/usr/bin/env node
// Early-night stakes probe: lives lost, three-star rate and unspent shells per persona. Usage: node tools/playtest/stakes.mjs [runs] [nights...]
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
const runs = +(process.argv[2] || 16), nights = process.argv.slice(3).map(Number); if (!nights.length) nights.push(1, 2, 3);
const P = personas();
for (const n of nights) for (const id of ['newcomer', 'casual', 'skilled']) {
  const rs = []; for (let i = 0; i < runs; i++) rs.push(runGame(P.find(x => x.id === id), i, { night: n }));
  const f = k => rs.reduce((a, r) => a + (r[k] || 0), 0) / runs;
  console.log('night', n, id.padEnd(8), 'wins', rs.filter(r => r.won).length + '/' + runs, 'lost', f('lost').toFixed(1), 'avg stars', f('stars').toFixed(1), '3-star', Math.round(100 * rs.filter(r => r.stars === 3).length / runs) + '%', 'unspent shells', Math.round(f('finalShells')));
}
