#!/usr/bin/env node
// Capture mode for Lantern Coast, injected from outside into a packed build. See README.md.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readBuild, HERE } from './packed.mjs';
import { bake } from './bake.mjs';
import { SHOTS, FORMATS, CAMERAS } from './shots.mjs';
import { serve, served, film, loadPreset, open, chromium, ARGS } from './record.mjs';

const USAGE = `usage: capture.mjs <bake|stills|record|selfcheck> [--build index.html] [--out /tmp/capture]
  bake      [--only NAME]                          reach and save the shots' states
  stills    [--shot NAME,..] [--format 16x9,..]    one still per shot and format, and a contact sheet
  record    --shot NAME --format 16x9|2x3|9x16|9x16-band|1x1 [--seconds N]   film a shot (mp4, 60 fps, no audio)
  selfcheck                                        restore twice, record twice, look for tool names in the game
options: --show-ui (keep the interface)  --no-marks (hide the towers' extra markers)
         --camera tide|close|move|take (shots.mjs)  --quick-tide | --no-quick-tide (tap to hurry the tide's sweep)
bake --only ad makes ad-take's state (seconds, or many minutes if the known runs stop working; not part of a plain bake)`;

const argv = process.argv.slice(2), cmd = argv.shift(), o = {};
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].replace(/^--/, '');
  if (['show-ui', 'no-marks', 'quick-tide', 'no-quick-tide'].includes(k)) o[k] = true;
  else if (['build', 'out', 'only', 'shot', 'format', 'seconds', 'camera'].includes(k) && argv[i + 1] !== undefined) o[k] = argv[++i];
  else { console.error(`unknown option ${argv[i]}\n${USAGE}`); process.exit(2); }
}
const out = path.resolve(o.out || '/tmp/capture');
const look = { hideUI: !o['show-ui'], hideMarks: !!o['no-marks'], camera: o.camera, quickTide: o['quick-tide'] ? true : o['no-quick-tide'] ? false : undefined };
if (o.camera && !CAMERAS[o.camera]) { console.error(`no camera "${o.camera}"; cameras: ${Object.keys(CAMERAS).join(' ')}`); process.exit(2); }
if (o.camera === 'take' && o.shot !== 'ad-take') { console.error('camera "take" belongs to --shot ad-take'); process.exit(2); }
// a camera frames any format; without one a shot has only the framings it lists
const framed = (n, f) => !!(o.camera || SHOTS[n].camera) ? f in FORMATS : !!SHOTS[n].frame[f];
const names = o.shot ? o.shot.split(',') : Object.keys(SHOTS).filter((n) => n !== 'ad-take'); // its state is made on request
const formats = o.format ? o.format.split(',') : Object.keys(FORMATS).filter((f) => f !== '1x1' || o.camera || o.shot === 'ad-take');
for (const n of names) if (!SHOTS[n]) { console.error(`no shot "${n}"; shots: ${Object.keys(SHOTS).join(' ')}`); process.exit(2); }
for (const f of formats) if (!FORMATS[f]) { console.error(`no format "${f}"`); process.exit(2); }

function sheet(files, dest, format) {
  const [w, h] = format === '16x9' ? [640, 360] : format === '2x3' ? [360, 540] : format === '1x1' ? [400, 400] : [324, 576];
  const cols = format === '16x9' ? 3 : 5, rows = Math.ceil(files.length / cols);
  const inputs = files.flatMap((f) => ['-i', f]);
  const scaled = files.map((_, i) => `[${i}]scale=${w}:${h},setsar=1[s${i}]`).join(';');
  const pos = files.map((_, i) => `${(i % cols) * (w + 8)}_${Math.floor(i / cols) * (h + 8)}`).join('|');
  const graph = files.length === 1 ? `[0]scale=${w}:${h}` : `${scaled};${files.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${files.length}:layout=${pos}:fill=0xff00ff`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', graph, '-frames:v', '1', '-update', '1', dest]);
  return rows;
}

async function selfcheck(build, server) {
  let failed = 0;
  const say = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); };
  const preset = loadPreset(out, 'n4-wave4-fire', build);
  const texts = [];
  for (let i = 0; i < 2; i++) {
    const browser = await chromium.launch({ args: ARGS });
    try { const s = await open({ browser, server, preset, format: '16x9' }); texts.push(await s.stateText()); } finally { await browser.close(); }
  }
  const saved = JSON.stringify(preset.state);
  say(texts[0] === texts[1] && texts[0] === saved, `preset restores to the same state twice, equal to the saved one (${saved.length} bytes of state)`);
  const runs = [];
  for (let i = 0; i < 2; i++) runs.push(await film({ server, preset, format: '16x9', from: 60, to: 120 }));
  const [a, b] = runs, diff = a.hashes.findIndex((h, i) => h !== b.hashes[i]);
  say(a.hashes.length === 60 && b.hashes.length === 60 && diff < 0, `two recordings of the same 1 s shot are identical (${a.hashes.length} frames${diff < 0 ? '' : `, first difference at frame ${diff}`}; ${new Set(a.hashes).size} different pictures among them)`);
  say(!a.uneven && !a.errors.length && !a.external.length, `one game step per frame, no page errors, no outside requests (${a.uneven} uneven, ${a.errors.length} errors, ${a.external.length} requests)`);
  const words = [/lccap/i, /tools\/capture/i, ...fs.readdirSync(HERE).filter((f) => /\.(m?js)$/.test(f)).map((f) => new RegExp(`(?<![\\w-])${f.replace('.', '\\.')}(?![\\w])`, 'i'))];
  const found = words.filter((re) => re.test(build.html));
  say(!found.length, `the packed game holds none of the tool's names (${words.length} names checked${found.length ? `, found ${found.join(' ')}` : ''})`);
  process.exitCode = failed ? 1 : 0;
}

async function main() {
  if (!['bake', 'stills', 'record', 'selfcheck'].includes(cmd)) { console.error(USAGE); process.exit(2); }
  const build = readBuild(o.build);
  console.log(`build ${build.version}, sha256 ${build.sha256}`);
  if (cmd === 'bake') { await bake({ build: build.file, out, only: o.only }); return; }
  const server = await serve(served(build, { film: names.some((n) => SHOTS[n].film) }));
  try {
    if (cmd === 'selfcheck') await selfcheck(build, server);
    if (cmd === 'stills') {
      for (const format of formats) {
        const dir = path.join(out, 'stills', format); fs.mkdirSync(dir, { recursive: true });
        const made = [];
        for (const name of names.filter((n) => framed(n, format))) {
          const preset = loadPreset(out, name, build), frame = SHOTS[name].still(preset.plan), file = path.join(dir, `${name}.png`);
          const r = await film({ server, preset, format, from: frame, to: frame + 1, still: { frame, file }, ...look });
          if (r.errors.length || r.external.length) throw new Error(`${name}: ${[...r.errors, ...r.external].join(' | ')}`);
          made.push(file); console.log(`${file}  (frame ${frame}, ${r.seconds.toFixed(1)} s)`);
        }
        if (!made.length) continue;
        const s = path.join(out, `contact-${format}.png`); sheet(made, s, format); console.log(`contact sheet: ${s} (in order: ${made.map((f) => path.basename(f, '.png')).join(', ')})`);
      }
    }
    if (cmd === 'record') {
      if (names.length !== 1 || formats.length !== 1) throw new Error('record takes one --shot and one --format');
      const [name] = names, [format] = formats, preset = loadPreset(out, name, build), shot = SHOTS[name];
      const to = o.seconds ? shot.from + Math.round(+o.seconds * 60) : shot.to;
      const video = path.join(out, `${name}-${format}.mp4`);
      const r = await film({ server, preset, format, video, to, ...look });
      const film_s = r.hashes.length / 60;
      console.log(`${video}: ${r.hashes.length} frames, ${film_s.toFixed(2)} s, rendered in ${r.seconds.toFixed(1)} s (${(r.recordSeconds / film_s).toFixed(1)} s per second of film)`);
      console.log(`uneven steps ${r.uneven}, page errors ${r.errors.length}, outside requests blocked ${r.external.length}`);
      fs.writeFileSync(video.replace(/mp4$/, 'json'), JSON.stringify({ shot: name, format, frames: r.hashes.length, fps: 60, build: preset.build, seed: preset.seed, plan: preset.plan, how: preset.how, uneven: r.uneven, errors: r.errors }, null, 2));
    }
  } finally { await server.close(); }
}
main().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
