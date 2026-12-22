#!/usr/bin/env node
// Boss-night shape: on which waves do the bots lose lives? Usage: node tools/playtest/bossnights.mjs [runs] [nights...]
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
const runs = +(process.argv[2] || 12), nights = process.argv.slice(3).map(Number); if (!nights.length) nights.push(20, 28);
const P = personas();
for (const n of nights) for (const id of ['casual', 'skilled']) {
  const rs = []; for (let i = 0; i < runs; i++) rs.push(runGame(P.find(x => x.id === id), i, { night: n }));
  const per = {}, wavesHit = []; let total = 0, last = 0;
  for (const r of rs) { const hit = new Set(); const tw = Math.max(...r.waves.map(w => w.w)); for (const w of r.waves) if (!w.replay && w.livesLost > 0) { per[w.w] = (per[w.w] || 0) + w.livesLost; total += w.livesLost; hit.add(w.w); if (w.w === tw) last += w.livesLost; } wavesHit.push(hit.size); }
  console.log('night', n, id.padEnd(7), 'wins', rs.filter(r => r.won).length + '/' + runs, 'lost', (total / runs).toFixed(1), 'waves with a loss (avg)', (wavesHit.reduce((a, b) => a + b, 0) / runs).toFixed(1), 'last-wave share', total ? Math.round(100 * last / total) + '%' : '-', JSON.stringify(Object.fromEntries(Object.entries(per).map(([k, v]) => [k, +(v / runs).toFixed(1)]))));
}
