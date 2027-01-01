// Packs the CrazyGames edition: node tools/cg-pack.mjs -> dist-cg/lantern-coast-crazygames.zip (one index.html, all 28 nights open, no outside links)
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'dist-cg'), tmp = path.join(out, 'pack');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
execFileSync('node', [path.join(root, 'tools/build.mjs')], { env: { ...process.env, LC_TARGET: 'crazygames', LC_EDITION: 'full', LC_OUT: tmp, LC_ANALYTICS_URL: '', SITE_URL: '', LC_BUILD: 'LC-cg0.5' }, stdio: 'inherit' });
for (const f of fs.readdirSync(tmp)) if (f !== 'index.html') fs.rmSync(path.join(tmp, f)); // the portal needs no icons, manifest or service worker
// the manifest and icons are not packed, so their tags would only give 404s; an empty icon stops the browser asking for /favicon.ico
const page = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8')
  .replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n/g, '')
  .replace('<meta name="viewport"', '<link rel="icon" href="data:,">\n<meta name="viewport"');
fs.writeFileSync(path.join(tmp, 'index.html'), page);
for (const [bad, why] of [['equestFullscreen', 'a full screen button'], ['UI.showGate = function', 'the full-game offer'], ['"edition":"demo"', 'the free edition'], ['"analyticsUrl":"http', 'play data sent to our own counter'], ['LCPlayLog', 'the playtest play log'], [/free\s+to\s+start/i, '"Free to start"'], [/no[\s-]+ads/i, '"no ads"']]) if (bad instanceof RegExp ? bad.test(page.replace(/\\u00B7/gi, ' ')) : page.includes(bad)) throw new Error('CrazyGames edition: ' + why + ' is in the file (' + bad + ')');
execFileSync('zip', ['-q', '-j', path.join(out, 'lantern-coast-crazygames.zip'), path.join(tmp, 'index.html')]);
console.log('dist-cg/lantern-coast-crazygames.zip', (fs.statSync(path.join(out, 'lantern-coast-crazygames.zip')).size / 1024).toFixed(0) + ' KB');
