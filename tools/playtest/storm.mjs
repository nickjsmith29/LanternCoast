#!/usr/bin/env node
// Storm Tide probe: win rate and lives lost for skilled and casual bots on given nights. Usage: node tools/playtest/storm.mjs [runs] [nights...]
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
const runs = +(process.argv[2] || 8), nights = process.argv.slice(3).map(Number); if (!nights.length) nights.push(3, 6, 9, 11, 12);
const P = personas();
for (const n of nights) for (const id of ['casual', 'skilled']) {
  const base = P.find(x => x.id === id), p = { ...base, storm: true };
  const rs = []; for (let i = 0; i < runs; i++) rs.push(runGame(p, i, { night: n }));
  console.log('storm night', String(n).padEnd(2), id.padEnd(7), 'wins', rs.filter(r => r.won).length + '/' + runs, 'lost', (rs.reduce((a, r) => a + (r.lost || 0), 0) / runs).toFixed(1));
}
