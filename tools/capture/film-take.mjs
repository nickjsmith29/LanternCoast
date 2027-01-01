#!/usr/bin/env node
// Films ad-take (one unbroken take, moving camera) in every format from one page, so all show the same moments, and
// writes what happened beside each. Run `capture.mjs bake --only ad` first. See README.md.
//   node tools/capture/film-take.mjs [--build index.html] [--out DIR] [--format 9x16,1x1,16x9] [--stills 0,2,4.5]
//        [--crf 18] [--no-quick-tide]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readBuild } from './packed.mjs';
import { FORMATS } from './shots.mjs';
import { camAt } from './camera.mjs';
import { serve, served, loadPreset, open, encoder, chromium, ARGS } from './record.mjs';

const o = { format: '9x16,1x1,16x9', out: '/tmp/capture', crf: '18' };
let quickTide = true;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].replace(/^--/, '');
  if (k === 'no-quick-tide') quickTide = false;
  else if (['format', 'build', 'out', 'stills', 'crf'].includes(k) && argv[i + 1] !== undefined) o[k] = argv[++i];
  else { console.error(`unknown option ${argv[i]}`); process.exit(2); }
}
const out = path.resolve(o.out), formats = o.format.split(','), build = readBuild(o.build);
for (const f of formats) if (!FORMATS[f]) { console.error(`no format "${f}"`); process.exit(2); }
const stills = o.stills?.split(',').map((t) => Math.round(+t * 60));
const preset = loadPreset(out, 'ad-take', build), plan = preset.plan;
const dir = path.join(out, 'take');
for (const f of formats) fs.mkdirSync(path.join(dir, 'stills', f), { recursive: true });
const server = await serve(served(build, { film: true }));
const browser = await chromium.launch({ args: ARGS });
const encoders = stills ? null : formats.map((f) => encoder(path.join(dir, `ad-take-${f}.mp4`), { crf: +o.crf }));
const beats = [];
let tracks, hurried, painted, errors;

// what the game state says after a frame
const read = (page) => page.evaluate(() => {
  const { LC, App, LCR } = window, G = App.G;
  const a = G.enemies.filter((e) => !e.dead);
  const water = a.filter((e) => { if (!(e.x > 0 && e.x < LC.COLS && e.y > 0 && e.y < LC.ROWS)) return false; const k = Math.floor(e.y) * LC.COLS + Math.floor(e.x); return !!LC.ROUTE.high.cells[k] && !LC.ROUTE.low.cells[k]; });
  return { wave: G.wave, phase: G.phase, tide: G.tide, lives: G.lives, kills: G.kills, charges: G.ab.charges, burstHits: G.st.burstHits || 0, sweeping: LCR.sweeping(),
    fog: a.length, types: [...new Set(a.map((e) => e.type))], water: water.map((e) => [+e.x.toFixed(2), +e.y.toFixed(2)]) };
});

try {
  const s = await open({ browser, server, preset, formats, quickTide });
  tracks = s.tracks; hurried = s.hurried;
  const end = stills ? Math.max(...stills) + 1 : s.shot.to;
  while (s.frame < s.shot.to) {
    await s.step();
    const f = s.frame - 1;
    beats.push(await read(s.page));
    if (f < end && (!stills || stills.includes(f))) {
      const pictures = await s.pngs();
      for (let i = 0; i < formats.length; i++) {
        if (encoders) await encoders[i].write(pictures[i]);
        else fs.writeFileSync(path.join(dir, 'stills', formats[i], `t${(f / 60).toFixed(2).padStart(5, '0')}.png`), pictures[i]);
      }
    }
  }
  painted = await s.painted();
  errors = [...s.errors, ...s.external];
  for (const e of encoders || []) await e.finish();
} catch (e) { for (const x of encoders || []) x.abort(); throw e; } finally { await browser.close(); await server.close(); }
if (errors.length) throw new Error(errors.join(' | '));

// the beats, and what must be true of the take
const sec = (f) => (f < 0 || f === undefined ? null : +(f / 60).toFixed(3));
const first = (test) => beats.findIndex((b, i) => test(b, beats[i - 1] || b, i));
const land = first((b, p) => b.burstHits > p.burstHits), empty = first((b) => b.fog === 0), turn = first((b, p) => b.tide !== p.tide);
const sweepFrom = first((b) => b.sweeping), sweepFrames = beats.filter((b) => b.sweeping).length;
const onWater = first((b) => b.water.length > 0);
const inPicture = (f) => (b, p, i) => { const [W, H] = FORMATS[f], c = camAt(tracks[f], i); return b.water.some(([x, y]) => Math.abs(x - c.cx) * c.t < W / 2 && Math.abs(y - c.cy) * c.t < H / 2); };
const livesLost = beats[0].lives - beats.at(-1).lives;
const problems = [];
if (livesLost) problems.push(`${livesLost} lives lost`);
if (land < 0 || empty < 0 || turn < 0 || turn < land) problems.push('no Burst before the turn');
if (onWater < 0) problems.push('no fog reaches the new water road');
const popped = land < 0 ? 0 : beats[Math.min(beats.length - 1, land + 30)].kills - beats[land - 1].kills;
if (popped < 4) problems.push(`the Burst pops only ${popped}`);
const quickOk = !quickTide || (sweepFrames / 60 >= 0.4 && sweepFrames / 60 <= 0.6);
if (!quickOk) problems.push(`the quick sweep took ${sec(sweepFrames)} s`);

for (const format of formats) {
  const [W] = FORMATS[format], at = (f) => camAt(tracks[format], f);
  const towers = (t) => Object.fromEntries(Object.entries(painted).map(([k, v]) => [k, +(100 * v * t / W).toFixed(1)]));
  const summary = {
    what: 'One unbroken take of the game\'s own rules. Nothing about the fog, lives, shells or damage is written.',
    build: { sha256: build.sha256, version: build.version }, night: preset.night, waves: [plan.wave, plan.wave + 1], seed: preset.seed, persona: preset.how.bot, run: preset.how.run,
    seconds: sec(beats.length), frames: beats.length, fps: 60,
    playerActions: [
      `one Lantern Burst at ${sec(plan.cast.frame)} s, board point ${plan.cast.x}, ${plan.cast.y}`,
      ...(plan.card ? ['the card the tide washes up, picked at once: ' + plan.card] : []),
      ...hurried.map((f) => `a tap off the board at ${sec(f)} s hurries the tide's sweep`),
      `wave ${plan.call.wave} called at ${sec(plan.call.frame)} s (the Next button)`,
    ],
    beats: {
      fogAtStart: { count: beats[0].fog, types: beats[0].types }, burstCast: sec(plan.cast.frame), burstLands: sec(land), hitByBurst: land < 0 ? 0 : beats[land].burstHits - beats[land - 1].burstHits,
      poppedWithinHalfASecond: popped, boardEmpty: sec(empty), tideTurn: sec(turn), sweepStart: sec(sweepFrom), sweepSeconds: sec(sweepFrames), quickTide,
      waveCalled: sec(plan.call.frame), firstFogOnNewRoad: sec(onWater), firstFogOnNewRoadInPicture: sec(first(inPicture(format))), fogOnNewRoadAtEnd: beats.at(-1).water.length, livesLost,
    },
    towerPaintedPercentOfWidth: { closeUp: towers(at(0).t), tideView: towers(at(beats.length - 1).t) },
    camera: tracks[format],
    presentation: ['interface, tips, banners, cursor and floating words hidden', 'no health bars, level dots, drops or build lights', 'the coming-lane overlay is off', 'no sound'],
    problems,
  };
  if (stills) { console.log(format, JSON.stringify({ beats: summary.beats, towers: summary.towerPaintedPercentOfWidth, problems }, null, 1)); }
  else fs.writeFileSync(path.join(dir, `ad-take-${format}.json`), JSON.stringify(summary, null, 2));
  if (stills) {
    const sheet = path.join(out, `contact-take-${format}.png`), w = format === '16x9' ? 480 : 270;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-pattern_type', 'glob', '-i', path.join(dir, 'stills', format, '*.png'), '-vf', `scale=${w}:-2,tile=${Math.min(6, stills.length)}x${Math.ceil(stills.length / 6)}:padding=6:color=0xff00ff`, '-frames:v', '1', '-update', '1', sheet]);
    console.log(sheet);
  } else console.log(path.join(dir, `ad-take-${format}.mp4`), JSON.stringify(summary.beats));
}
if (problems.length) { console.error(`NOT AS PLANNED: ${problems.join('; ')}`); process.exit(1); }
