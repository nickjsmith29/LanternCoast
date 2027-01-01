#!/usr/bin/env node
// One clip from two shots with one hard cut: Night 10's tide turning (n10-turn), then wave 7 on the water lane (n10-lane).
// The game's own rules; see README.md. Run `capture.mjs bake --only n10` first.
//   node tools/capture/film-cut.mjs --format 16x9|9x16 [--build index.html] [--out DIR] [--stills 0,1,3.5] [--crf 20]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readBuild } from './packed.mjs';
import { serve, served, loadPreset, open, encoder, chromium, ARGS } from './record.mjs';

const o = { format: '16x9', out: '/tmp/capture', crf: '20' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const k = argv[i].replace(/^--/, '');
  if (!['format', 'build', 'out', 'stills', 'crf'].includes(k) || argv[i + 1] === undefined) { console.error(`unknown option ${argv[i]}`); process.exit(2); }
  o[k] = argv[i + 1];
}
const SHOTS_IN_ORDER = ['n10-turn', 'n10-lane'], LIMIT = 5 * 1024 * 1024;
const out = path.resolve(o.out), format = o.format, build = readBuild(o.build);
const stills = o.stills?.split(',').map((t) => Math.round(+t * 60));
const server = await serve(served(build, { film: true }));
const dir = path.join(out, 'cut'); fs.mkdirSync(path.join(dir, 'stills', format), { recursive: true });
const name = `n10-tide-turn-${format}`, master = path.join(dir, `${name}-best.mp4`), file = path.join(dir, `${name}.mp4`);
const enc = stills ? null : encoder(master, { crf: 14, preset: 'slow' });

// what the game state says, read after every frame (times are on the finished clip's clock)
const read = (page) => page.evaluate(() => {
  const { LC, App } = window, G = App.G;
  const a = G.enemies.filter((e) => !e.dead);
  const water = a.filter((e) => { if (!(e.x > 0 && e.x < LC.COLS && e.y > 0 && e.y < LC.ROWS)) return false; const k = Math.floor(e.y) * LC.COLS + Math.floor(e.x); return !!LC.ROUTE.high.cells[k] && !LC.ROUTE.low.cells[k]; });
  return { wave: G.wave, phase: G.phase, tide: G.tide, lives: G.lives, kills: G.kills, charges: G.ab.charges, burstHits: G.st.burstHits || 0, shots: G.projs.length, fog: a.length, water: water.length,
    at: a.map((e) => [e.id, +e.x.toFixed(3), +e.y.toFixed(3)]), towers: G.towers.map((t) => `${t.type}@${t.c},${t.r}:${t.level}`).sort().join(' ') };
});

const beats = [], presets = [], made = [];
let clip = 0, problems = [];
try {
  for (const shotName of SHOTS_IN_ORDER) {
    const preset = loadPreset(out, shotName, build); presets.push(preset);
    const browser = await chromium.launch({ args: ARGS });
    try {
      const s = await open({ browser, server, preset, format });
      let prev = await read(s.page);
      while (s.frame < s.shot.to) {
        await s.step();
        const f = s.frame - 1, now = await read(s.page);
        if (f >= s.shot.from) {
          beats.push({ clip, shot: shotName, t: +(clip / 60).toFixed(3), ...now, moved: now.at.filter(([id, x, y]) => prev.at.some((q) => q[0] === id && (q[1] !== x || q[2] !== y))).length });
          const png = !stills || stills.includes(clip) ? await s.png() : null;
          if (enc) await enc.write(png);
          else if (png) { const p = path.join(dir, 'stills', format, `t${(clip / 60).toFixed(2).padStart(5, '0')}.png`); fs.writeFileSync(p, png); made.push(p); }
          clip++;
        }
        prev = now;
      }
      problems.push(...s.errors, ...s.external);
    } finally { await browser.close(); }
  }
  await enc?.finish();
} catch (e) { enc?.abort(); throw e; } finally { await server.close(); }
if (problems.length) throw new Error(problems.join(' | '));

// the beat list, and what must be true of the clip
const at = (test) => beats.find((b, i) => test(b, beats[i - 1] || b));
const cut = beats.findIndex((b) => b.shot === SHOTS_IN_ORDER[1]), a = beats.slice(0, cut), b = beats.slice(cut);
const time = (x) => (x ? x.t : null);
const burst = at((x, p) => x.burstHits > p.burstHits), last = a.find((x) => x.fog === 0), turn = at((x, p) => x.tide !== p.tide);
const summary = {
  seconds: +(beats.length / 60).toFixed(3), frames: beats.length, firstMovement: time(at((x) => x.moved > 0)), fogAtStart: a[0].fog,
  lastFogPopped: time(last), tideTurn: time(turn), cut: +(cut / 60).toFixed(3), fogOnWaterLaneAtCut: b[0].water, firstFogOnWaterLane: time(at((x) => x.water > 0)),
  burst: burst && { landed: burst.t, hit: burst.burstHits - beats[burst.clip - 1].burstHits, poppedThatFrame: burst.kills - beats[burst.clip - 1].kills, poppedWithinHalfASecond: beats[Math.min(beats.length - 1, burst.clip + 30)].kills - beats[burst.clip - 1].kills },
  livesLost: a[0].lives - a.at(-1).lives + b[0].lives - b.at(-1).lives, towersSameInBoth: a[0].towers === b[0].towers && a.at(-1).towers === b.at(-1).towers, towers: a[0].towers,
  fogEveryHalfSecond: beats.filter((x) => x.clip % 30 === 0).map((x) => `${x.t}s ${x.shot} wave ${x.wave} ${x.tide} fog ${x.fog} water ${x.water} shots ${x.shots} lives ${x.lives}`),
};
console.log(JSON.stringify(summary, null, 1));

if (stills) {
  const [w, h] = format === '16x9' ? [640, 360] : [360, 640], cols = format === '16x9' ? 2 : 4;
  const graph = `${made.map((_, i) => `[${i}]scale=${w}:${h},setsar=1[s${i}]`).join(';')};${made.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${made.length}:layout=${made.map((_, i) => `${(i % cols) * (w + 8)}_${Math.floor(i / cols) * (h + 8)}`).join('|')}:fill=0xff00ff`;
  const sheet = path.join(out, `contact-cut-${format}.png`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...made.flatMap((f) => ['-i', f]), '-filter_complex', graph, '-frames:v', '1', '-update', '1', sheet]);
  console.log(sheet);
  process.exit(0);
}

// the delivery copy: from the best one, at the first quality that fits in 5 MB
let crf = +o.crf;
for (; ; crf++) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', master, '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-r', '60',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', file]);
  if (fs.statSync(file).size < LIMIT || crf >= 30) break;
}
const info = (f) => ({ file: path.basename(f), bytes: fs.statSync(f).size, sha256: createHash('sha256').update(fs.readFileSync(f)).digest('hex') });
const [pa, pb] = presets;
fs.writeFileSync(file.replace(/mp4$/, 'json'), JSON.stringify({
  what: 'The game\'s own rules, two moments of one bot run joined by one hard cut. Nothing about the fog, lives, shells or damage is changed.',
  build: { sha256: build.sha256, version: build.version }, night: pa.night, waves: [6, 7], seed: pa.seed, persona: pa.how.bot, run: pa.how.run, card: pa.how.card,
  playerActions: ['card washed up by the tide picked at once', `wave 7 called ${pa.how.calledWaveAfterTurn} s after the turn (off screen)`, 'no tower built, upgraded or moved after the prep before wave 6', 'one Lantern Burst'],
  presentation: {
    hidden: ['interface, tips, banners and cursor', 'floating numbers and words', 'health bars', 'tower level dots', '"will be slowed" drops and build lights'],
    changed: ['the coming water lane is drawn thicker and brighter, and stays on screen for the whole clip (through the tide\'s sweep too)', format === '9x16' ? 'tight crop on columns 3 to 10 of 16; the lighthouse is outside it' : 'whole board', 'no sound track'],
  },
  cut: { atSeconds: summary.cut, frame: cut, kind: 'hard cut; shot B is later in the same run' }, shots: presets.map((p) => ({ name: p.name, plan: p.plan })),
  video: { delivery: { ...info(file), crf }, best: { ...info(master), crf: 14 } }, beats: summary,
}, null, 2));
console.log(file, fs.statSync(file).size, 'crf', crf);
