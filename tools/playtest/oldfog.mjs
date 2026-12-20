#!/usr/bin/env node
// Old Fog probe: how long the Night 12 boss lives and how far down the path it gets. Usage: node tools/playtest/oldfog.mjs [runs] [persona...]
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
const runs = +(process.argv[2] || 8), ids = process.argv.slice(3); if (!ids.length) ids.push('casual', 'skilled');
const P = personas();
for (const id of ids) {
  const rs = []; for (let i = 0; i < runs; i++) rs.push(runGame(P.find(x => x.id === id), i, { night: 12, keep: true }));
  const life = [], reach = [];
  for (const r of rs) { const G = r.G; if (G && G.bossLog) { life.push(G.bossLog.life == null ? G.t - G.bossLog.t0 : G.bossLog.life); reach.push(G.bossLog.reach); } }
  const m = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
  console.log(id.padEnd(8), 'wins', rs.filter(r => r.won).length + '/' + runs, 'Old Fog lives', m(life).toFixed(0) + ' s', 'furthest along', (100 * m(reach)).toFixed(0) + '%', '(n=' + life.length + ')');
}
