// Makes many Uncharted Coasts and asserts every rule of the coast maker, plus speed and variety.
//   node tools/uncharted-check.mjs [count]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const UN = require('../src/uncharted.js');
const N = +(process.argv[2] || 500);
const times = [], tries = [], looks = {}, shapes = new Set(), entries = {}, exits = {}, lens = [], bad = [];
for (let i = 0; i < N; i++) {
  const seed = (i * 2654435761) >>> 2;
  const t0 = performance.now();
  let m;
  try { m = UN.makeCoast(seed); } catch (e) { bad.push(`${UN.codeOf(seed)}: ${e.message}`); continue; }
  times.push(performance.now() - t0); tries.push(m.tries);
  const broken = UN.checkCoast(m);
  if (broken.length) bad.push(`${m.code}: ${broken.join(', ')}`);
  for (const w of [m.routes.low, m.routes.high]) { // the Burst sits off the board beside the two bottom rows on the left, Start on the right
    const z = w[w.length - 1];
    if ((z[0] < 0 || z[0] > 15) && z[1] > 5) bad.push(`${m.code}: a lane ends under the Burst or Start button (${z})`);
  }
  if (UN.seedOf(m.code) !== m.seed) bad.push(`${m.code}: the code does not give back its seed`);
  if (i < 25) { // the same seed always gives the same coast
    const again = JSON.stringify(m);
    delete require.cache[require.resolve('../src/uncharted.js')];
    const fresh = require('../src/uncharted.js').makeCoast(seed);
    if (JSON.stringify(fresh) !== again) bad.push(`${m.code}: not repeatable`);
  }
  looks[m.look] = (looks[m.look] || 0) + 1;
  shapes.add(JSON.stringify(m.routes));
  const a = m.routes.low[0]; entries[a[1] < 0 ? 'top' : 'right'] = (entries[a[1] < 0 ? 'top' : 'right'] || 0) + 1;
  for (const w of [m.routes.low, m.routes.high]) { const z = w[w.length - 1], s = z[0] < 0 ? 'left' : z[0] > 15 ? 'right' : 'bottom'; exits[s] = (exits[s] || 0) + 1; lens.push(UN.cellsOf(w).length); }
}
times.sort((a, b) => a - b); tries.sort((a, b) => a - b);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`${N} coasts: ${mean(times).toFixed(1)} ms each on average, median ${times[times.length >> 1].toFixed(1)}, 95th ${times[(times.length * 0.95) | 0].toFixed(1)}, worst ${times[times.length - 1].toFixed(1)} ms; tries median ${tries[tries.length >> 1]}, worst ${tries[tries.length - 1]}`);
console.log(`variety: ${shapes.size} different lane layouts; looks ${JSON.stringify(looks)}; entries ${JSON.stringify(entries)}; exits ${JSON.stringify(exits)}; lane length ${Math.min(...lens)}-${Math.max(...lens)}, mean ${mean(lens).toFixed(1)}`);
if (mean(times) > 50) bad.push(`too slow: ${mean(times).toFixed(1)} ms a coast`);
if (shapes.size < N * 0.95) bad.push('not enough variety');
// every find keeps its effect through Second Tide, and nothing it had built up is counted twice
{
  const LC = require('../src/sim.js'), U = require('../src/uncharted.js');
  for (const id of U.CARD_ORDER) {
    const G = U.newRun({ seed: 1234, towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'], noEvents: true });
    G.shells = 2000;
    for (let r = 0; r < 8 && G.towers.length < 4; r++) for (let c = 0; c < 16 && G.towers.length < 4; c++) if (LC.cellAllows(G, 'harpoon', c, r)) LC.place(G, 'harpoon', c, r);
    G.offer = { un: true, cards: [{ id }] }; U.pickCard(G, 0);
    const look = () => JSON.stringify([G.un.list, G.un.cards, G.un.rise, G.un.turns, G.towers.map((t) => [t.c, t.r, t.level, LC.sellValue(t)]), LC.towerCost(G, 'harpoon'), U.wetRate(G), U.burstR(G), U.recharge(G)]);
    LC.startWave(G);
    const before = look();
    G.phase = 'defeat';
    if (!LC.rewind(G)) { bad.push(id + ': could not rewind'); continue; }
    if (look() !== before) bad.push(id + ': changed by a rewind ' + before + ' -> ' + look());
  }
}
// Warm lamps and the Burst's light survive the lamps' own update, and primed fog popped by a blast goes off with all it has
{
  const LC = require('../src/sim.js'), U = require('../src/uncharted.js');
  const run = (finds, level) => {
    const G = U.newRun({ seed: 1234, towers: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'], noEvents: true });
    for (const id of finds) { G.offer = { un: true, cards: [{ id }] }; U.pickCard(G, 0); }
    G.shells = 5000;
    let t = null;
    for (let r = 2; r < 8 && !t; r++) for (let c = 2; c < 14 && !t; c++) if (LC.cellAllows(G, 'lamppost', c, r)) t = LC.place(G, 'lamppost', c, r) && G.grid[r][c];
    while (t.level < level) LC.upgrade(G, t);
    LC.startWave(G);
    while (!G.enemies.length) LC.step(G, 1 / 60);
    const e = G.enemies[0];
    e.x = t.x + 0.5; e.y = t.y; e.hp = e.maxhp = 1e6;
    return { G, t, e };
  };
  const at = (w) => { w.e.s = 0; LC.pointAt(w.e.R, 0, w.e); w.t.x = w.e.x; w.t.y = w.e.y; }; // the lamp stands right over the fog
  for (const [name, finds, level, want] of [['Warm lamps', ['warm'], 0, 0.3], ['Warm lamps at level 2', ['warm'], 1, 0.3]]) {
    const w = run(finds, level); at(w); LC.step(w.G, 1 / 60);
    if (!(w.e.litUntil > w.G.t && w.e.litMul >= want)) bad.push(`${name}: lit fog by a lamp takes ${w.e.litMul} more, not ${want}`);
  }
  for (const level of [0, 1, 2]) {
    const w = run([], level); at(w); w.e.litUntil = w.G.t + 4; w.e.litMul = 0.3; LC.step(w.G, 1 / 60);
    if (!(w.e.litMul >= 0.3 && w.e.litUntil > w.G.t + 3)) bad.push(`Burst-lit fog by a level ${level + 1} lamp loses its light (${w.e.litMul}, ${(w.e.litUntil - w.G.t).toFixed(1)} s)`);
  }
  for (const [finds, primed, share] of [[['fusep', 'kegs', 'chain'], true, 1], [['fusep'], true, 1], [['kegs', 'chain'], false, 0.12], [['kegs'], false, 0]]) {
    const { G, e } = run(finds, 0);
    G.un.queue.length = 0; G.un.depth = 1; e.primed = primed;
    U.killed(G, e);
    const got = G.un.queue.length ? G.un.queue[0].dmg / e.maxhp : 0;
    if (Math.abs(got - share) > 1e-9) bad.push(`${finds.join('+')}: ${primed ? 'primed' : 'plain'} fog popped by a blast explodes with ${got} of its health, not ${share}`);
  }
}
if (bad.length) { console.log('FAIL\n' + bad.slice(0, 30).join('\n')); process.exit(1); }
console.log('all rules hold');
