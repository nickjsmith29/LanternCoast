// Bakes the painted portraits to assets/who-*.webp (320 px with transparency).
// Usage: node tools/art/bake_portraits.mjs
import { createRequire } from 'module'; const require = createRequire(import.meta.url);
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '..', '..', 'assets'), SIZE = 320;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'portraits-'));
execFileSync('python3', [path.join(here, 'paint_portraits.py'), tmp]);
const b = await chromium.launch(), p = await b.newPage();
for (const f of fs.readdirSync(tmp).filter((x) => x.endsWith('.svg'))) {
  const url = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(tmp, f)).toString('base64');
  const webp = await p.evaluate(async ([url, S]) => {
    const im = new Image(); im.src = url; await im.decode();
    const big = Object.assign(document.createElement('canvas'), { width: S * 2, height: S * 2 }); big.getContext('2d').drawImage(im, 0, 0, S * 2, S * 2);
    const c = Object.assign(document.createElement('canvas'), { width: S, height: S }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(big, 0, 0, S, S);
    return c.toDataURL('image/webp', 0.88).split(',')[1];
  }, [url, SIZE]);
  const name = f.replace('.svg', '.webp'); fs.writeFileSync(path.join(out, name), Buffer.from(webp, 'base64')); console.log(name, Math.round(webp.length * 0.75 / 1024) + ' KB');
}
await b.close(); fs.rmSync(tmp, { recursive: true });
