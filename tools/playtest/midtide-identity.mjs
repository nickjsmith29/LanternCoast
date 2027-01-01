// Proves that midTide off leaves the game step for step as it was: the same bot games are played on the old tree and on this one,
// and every step's state and events go into a hash.
//   git archive <old commit> src tools/playtest | tar x -C /tmp/old
//   node tools/playtest/midtide-identity.mjs /tmp/old [seeds per night and bot, default 3]
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
const require = createRequire(import.meta.url);
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

if (!isMainThread) {
  const { root, job, pass } = workerData;
  const imp = (f) => import(pathToFileURL(path.join(root, 'tools/playtest', f)));
  const { LC } = await imp('common.mjs');
  const { personas } = await imp('bots.mjs');
  const { runGame } = await imp('runner.mjs');
  const UN = require(path.join(root, 'src/uncharted.js'));
  const out = [];
  for (const j of job) {
    const h = crypto.createHash('sha1'), p = personas().find((q) => q.id === j.bot);
    let G = null, steps = 0;
    const step = LC.step;
    LC.step = (g, dt) => {
      step(g, dt); steps++;
      h.update(JSON.stringify([g.t, g.phase, g.wave, g.tide, g.tideAnim, g.lives, g.shells, g.haul, g.tideTurns, g.queue.length, g.offer,
        g.enemies.map((e) => [e.id, e.type, e.s, e.x, e.y, e.hp, e.shell, e.route, e.R.len, e.stun, e.snare, e.slowT, e.dead]),
        g.towers.map((t) => [t.type, t.c, t.r, t.level, t.cd, t.doused]), g.projs.length, g.ev]));
      g.ev.length = 0;
    };
    const extra = pass === 'off' ? { midTide: 'off' } : {};
    const o = { night: j.night || 0, endless: j.kind === 'endless' };
    o.make = (towers) => {
      const seed = 1000 + j.i;
      if (j.kind === 'uncharted') G = UN.newRun({ seed: ((j.i + 7) * 2654435761) >>> 2 });
      else G = LC.newGame(Object.assign({ seed, meta: p.meta, storm: j.kind === 'storm', night: j.night || 0, towers: j.kind === 'endless' ? undefined : towers, endless: j.kind === 'endless' }, extra));
      return G;
    };
    if (j.kind === 'uncharted') { o.pick = (g, rng) => UN.pickCard(g, Math.floor(rng() * g.offer.cards.length)); o.maxWaves = 15; }
    if (j.kind === 'endless') o.maxWaves = 18;
    const run = runGame(p, j.i, o);
    LC.step = step;
    h.update(JSON.stringify([run.waves, run.won, run.lives]));
    out.push({ key: `${j.kind} n${j.night || 0} ${j.bot} #${j.i}`, hash: h.digest('hex'), steps, keys: Object.keys(G).sort().join(), won: run.won, lives: run.lives });
  }
  parentPort.postMessage(out);
} else {
  const old = path.resolve(process.argv[2]), seeds = +(process.argv[3] || 3), jobs = [];
  for (const bot of ['newcomer', 'casual', 'skilled']) for (let i = 0; i < seeds; i++) {
    for (let n = 1; n <= 28; n++) jobs.push({ kind: 'night', night: n, bot, i });
    for (const n of [5, 7, 10, 17, 24]) jobs.push({ kind: 'storm', night: n, bot, i });
    jobs.push({ kind: 'endless', bot, i }, { kind: 'uncharted', bot, i });
  }
  const play = async (root, pass) => (await Promise.all([0, 1, 2, 3].map((k) => new Promise((res, rej) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { root, pass, job: jobs.filter((_, i) => i % 4 === k) } });
    w.on('message', res); w.on('error', rej);
  })))).flat().sort((a, b) => a.key.localeCompare(b.key));
  const base = await play(old, 'unset'), unset = await play(HERE, 'unset'), off = await play(HERE, 'off');
  let bad = 0;
  base.forEach((b, i) => { for (const o of [unset[i], off[i]]) if (o.hash !== b.hash || o.keys !== b.keys) { bad++; console.log('DIFFERS', b.key); } });
  console.log(`${base.length} games, ${base.reduce((a, r) => a + r.steps, 0)} steps hashed per tree; option unset and 'off' against the old tree: ${bad ? bad + ' DIFFER' : 'all identical'} (game object keys too); bots won ${base.filter((r) => r.won).length}`);
  process.exit(bad ? 1 : 0);
}
