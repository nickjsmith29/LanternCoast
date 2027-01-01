// The test page for the tide that turns mid-wave: node tools/mt-pack.mjs [out.html]
// The CrazyGames edition, one file, build LC-mt0.1, with src/midtide.js in it. Open with ?midtide=1 (add &night=5..28 to go
// straight to a night on a save kept in memory). Without ?midtide=1 it plays as the ordinary build does. Not for publishing.
import fs from 'fs'; import os from 'os'; import path from 'path'; import crypto from 'crypto'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'lantern-coast-midtide-LC-mt0.1.html'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-mt-'));
execFileSync('node', [path.join(root, 'tools/build.mjs')], { env: { ...process.env, LC_TARGET: 'crazygames', LC_EDITION: 'full', LC_OUT: tmp, LC_ANALYTICS_URL: '', SITE_URL: '', LC_BUILD: 'LC-mt0.1', LC_MIDTIDE: '1', LC_PLAYLOG: '' }, stdio: 'inherit' });
const page = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8') // the same tidying as tools/cg-pack.mjs: no tags for files that don't travel
  .replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n/g, '')
  .replace('<meta name="viewport"', '<link rel="icon" href="data:,">\n<meta name="viewport"');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(out, (Buffer.byteLength(page) / 1024).toFixed(0) + ' KB, sha256 ' + crypto.createHash('sha256').update(page).digest('hex'));
