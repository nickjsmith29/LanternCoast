// Packs the Poki private test: node tools/poki-pack.mjs -> dist-poki/lantern-coast-poki-test.zip (the CrazyGames edition plus the on-device play log)
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'dist-poki'), tmp = path.join(out, 'pack');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
execFileSync('node', [path.join(root, 'tools/build.mjs')], { env: { ...process.env, LC_TARGET: 'crazygames', LC_EDITION: 'full', LC_OUT: tmp, LC_ANALYTICS_URL: '', SITE_URL: '', LC_PLAYLOG: '1', LC_BUILD: 'LC-pk0.2' }, stdio: 'inherit' });
for (const f of fs.readdirSync(tmp)) if (f !== 'index.html') fs.rmSync(path.join(tmp, f)); // the portal needs no icons, manifest or service worker
const file = path.join(tmp, 'index.html');
// the manifest and icons are not packed, so their tags would only give 404s; an empty icon stops the browser asking for /favicon.ico
const page = fs.readFileSync(file, 'utf8')
  .replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n/g, '')
  .replace('<meta name="viewport"', '<link rel="icon" href="data:,">\n<meta name="viewport"');
fs.writeFileSync(file, page);
for (const [bad, why] of [['equestFullscreen', 'a full screen button'], ['UI.showGate = function', 'the full-game offer'], ['"edition":"demo"', 'the free edition'], ['"analyticsUrl":"http', 'play data sent to our own counter']]) if (page.includes(bad)) throw new Error('Poki test: ' + why + ' is in the file (' + bad + ')');
if (!page.includes('root.LCPlayLog =')) throw new Error('Poki test: the play log is not in the file');
const outside = page.match(/<[a-z][^<>]*\s(?:src|href)\s*=\s*["']?\s*https?:[^<>]*>/i);
if (outside) throw new Error('Poki test: an element loads from outside the file: ' + outside[0].slice(0, 200));
const zip = path.join(out, 'lantern-coast-poki-test.zip');
execFileSync('zip', ['-q', '-j', zip, file]);
console.log('dist-poki/lantern-coast-poki-test.zip', (fs.statSync(zip).size / 1024).toFixed(0) + ' KB');
