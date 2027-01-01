#!/usr/bin/env node
// Are two packed builds the same game? 1. The rules each page carries, compared as text. 2. The same saved state and
// seed opened in both, played with the same actions (a Burst and a tide turn in ad-take), the whole game state
// compared every 10th frame.
//   node tools/capture/same-game.mjs A.html B.html [--out DIR] [--preset ad-take] [--frames 600]
// The preset is taken on purpose even though it was saved from one of the builds (or neither): the recorder refuses
// that. Without DIR/presets/<name>.json, ad-take is baked from A first. Fields starting with _ (the drawing's own
// timers) and `lit` are not in the state text (state.js), so a change that only draws differently does not show here.
// The game's tables are written into the state as references, so their contents are covered by the text comparison.
import fs from 'node:fs';
import path from 'node:path';
import { readBuild, extractSim } from './packed.mjs';
import { bake } from './bake.mjs';
import { serve, served, open, chromium, ARGS } from './record.mjs';

const o = { out: '/tmp/capture', preset: 'ad-take', frames: '600' }, files = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].replace(/^--/, '');
  if (argv[i].startsWith('--') && k in o && argv[i + 1] !== undefined) o[k] = argv[++i];
  else if (!argv[i].startsWith('--')) files.push(argv[i]);
  else { console.error(`unknown option ${argv[i]}`); process.exit(2); }
}
if (files.length !== 2) { console.error('usage: same-game.mjs A.html B.html [--out DIR] [--preset NAME] [--frames 600]'); process.exit(2); }
const out = path.resolve(o.out), builds = files.map((f) => readBuild(f));
const names = builds.map((b, i) => `${'AB'[i]} ${b.version} ${b.sha256.slice(0, 10)}`);
console.log(names.join('\n'));
let same = true;

const [ta, tb] = builds.map((b) => fs.readFileSync(extractSim(b, path.join(out, 'sim')), 'utf8').split('\n'));
const at = Array.from({ length: Math.max(ta.length, tb.length) }, (_, i) => i).find((i) => ta[i] !== tb[i]);
if (at === undefined) console.log(`rules text: identical (${ta.length} lines)`);
else { same = false; console.log(`rules text: differs, first at line ${at + 1} of the rules\n  A: ${(ta[at] ?? '(end)').trim().slice(0, 160)}\n  B: ${(tb[at] ?? '(end)').trim().slice(0, 160)}`); }

const file = path.join(out, 'presets', `${o.preset}.json`);
if (!fs.existsSync(file)) {
  if (o.preset !== 'ad-take') throw new Error(`no preset ${file} (run: capture.mjs bake)`);
  await bake({ build: builds[0].file, out, only: 'ad' });
}
const preset = JSON.parse(fs.readFileSync(file, 'utf8'));
console.log(`state: ${preset.name}, seed ${preset.seed}, saved from ${preset.build.version} ${preset.build.sha256.slice(0, 10)}`);

// the first place two state texts differ, as a path into the saved game
function firstPath(a, b, where = 'G') {
  if (a === b) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstPath(a[k], b[k], k === 'o' || k === 'a' ? where : k === '$i' ? where : `${where}.${k}`);
      if (d) return d;
    }
    return null;
  }
  return `${where}: A ${JSON.stringify(a)}  B ${JSON.stringify(b)}`;
}

const seen = { tide: new Set(), bursts: 0 };
async function play(build) {
  const server = await serve(served(build));
  const browser = await chromium.launch({ args: ARGS });
  try {
    const s = await open({ browser, server, preset, formats: ['16x9'], camera: false });
    const texts = [await s.stateText()];
    for (let f = 1; f <= +o.frames; f++) {
      await s.step();
      if (f % 10 === 0) {
        texts.push(await s.stateText());
        const g = await s.page.evaluate(() => [window.App.G.tide, window.App.G.st.casts]);
        seen.tide.add(g[0]); seen.bursts = g[1];
      }
    }
    if (s.errors.length) throw new Error(s.errors.join(' | '));
    return texts;
  } finally { await browser.close(); await server.close(); }
}
const a = await play(builds[0]), b = await play(builds[1]);
const i = a.findIndex((t, k) => t !== b[k]);
if (i < 0) console.log(`play: identical at ${a.length} checks over ${o.frames} frames (tide ${[...seen.tide].join(' then ')}, Bursts cast so far in the night ${seen.bursts})`);
else { same = false; console.log(`play: first difference at frame ${i * 10}\n  ${firstPath(JSON.parse(a[i]), JSON.parse(b[i]))}`); }
console.log(same ? 'identical' : 'NOT identical');
process.exit(same ? 0 : 1);
