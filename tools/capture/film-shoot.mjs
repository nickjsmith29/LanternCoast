#!/usr/bin/env node
// Films the filming page under the recorder's virtual clock (inject.js), with the recorder's encoder.
//   node film-shoot.mjs <film.html> [--mode flood|real] [--format 16x9,9x16] [--seconds 10] [--flood 3] [--burst 6.5]
//                       [--stills 2,3.5,5] [--query "&lane=normal"] [--crf 21] [--out /tmp/capture/film]
import fs from 'node:fs';
import path from 'node:path';
import { serve, chromium, ARGS, encoder } from './record.mjs';
import { HERE } from './packed.mjs';

const argv = process.argv.slice(2), o = { mode: 'flood', format: '16x9,9x16', seconds: '10', flood: '3', burst: '6.5', query: '', crf: '21', out: '/tmp/capture/film' };
const file = argv.shift();
for (let i = 0; i < argv.length; i += 2) {
  const k = argv[i].replace(/^--/, '');
  if (!(k in o) && k !== 'stills') { console.error(`unknown option ${argv[i]}`); process.exit(2); }
  o[k] = argv[i + 1];
}
if (!file || !fs.existsSync(file)) { console.error('usage: film-shoot.mjs <film page.html> [options]; see the top of this file'); process.exit(2); }
const SIZES = { '16x9': [1920, 1080], '9x16': [1080, 1920], '720p': [1280, 720] };
const FRAME = 16.6667, stills = o.stills ? o.stills.split(',').map((s) => Math.round(+s * 60)) : null;
const frames = stills ? Math.max(...stills) + 1 : Math.round(+o.seconds * 60);
const server = await serve(fs.readFileSync(file, 'utf8'));
fs.mkdirSync(o.out, { recursive: true });
try {
  for (const format of o.format.split(',')) {
    const [width, height] = SIZES[format];
    const browser = await chromium.launch({ args: ARGS });
    let enc = null;
    try {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
      await context.addInitScript('window.__lccapBoot = { seed: 1 };');
      await context.addInitScript({ path: path.join(HERE, 'inject.js') });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${server.url}?capture=${o.mode}${o.mode === 'flood' ? `&auto=${o.flood}` : ''}${o.query}`, { waitUntil: 'load' });
      const advance = () => page.evaluate((ms) => window.__lccap.advance(ms), FRAME);
      for (let i = 0; !(await page.evaluate(() => window.__film.ready)); i++) {
        if (i > 900) throw new Error(`the scene did not start: ${errors.join(' | ')}`);
        await advance(); await new Promise((ok) => setTimeout(ok, 5));
      }
      const name = path.join(o.out, `${o.mode}-${format}`);
      if (!stills) enc = encoder(`${name}.mp4`, { crf: +o.crf, preset: 'slow' });
      const t0 = Date.now();
      for (let f = 0; f < frames; f++) {
        if (f === Math.round(+o.burst * 60)) await page.keyboard.press('b');
        await advance();
        if (stills && !stills.includes(f)) continue;
        const png = await page.screenshot({ animations: 'allow', caret: 'initial' });
        if (stills) { const s = `${name}-${(f / 60).toFixed(1)}s.png`; fs.writeFileSync(s, png); const st = await page.evaluate(() => window.__film.state()); console.log(`${s}  fog ${st.fog.total} (low ${st.fog.low}, high ${st.fog.high}), turned ${st.turned}, tide ${st.tide}, wave ${st.wave}`); }
        else await enc.write(png);
      }
      await enc?.finish(); enc = null;
      if (!stills) console.log(`${name}.mp4: ${frames} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
    } finally { enc?.abort(); await browser.close(); }
  }
} finally { await server.close(); }
