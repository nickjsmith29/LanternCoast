// Build: node tools/build.mjs -> dist/lantern-coast.html (single self-contained file)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.LC_OUT || path.join(root, 'dist'); // LC_OUT=/some/dir builds somewhere else (used by tools/pwa-test.mjs)
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const assets = {};
for (const f of fs.readdirSync(path.join(root, 'assets')).filter((f) => f.endsWith('.svg')).sort()) {
  let svg = rd('assets/' + f)
    .replace(/<metadata[\s\S]*?<\/metadata>/g, '')
    .replace(/\s+xmlns:c2pa="[^"]*"/g, '')
    .trim();
  assets[f.replace(/\.svg$/, '')] = 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
}
for (const f of fs.readdirSync(path.join(root, 'assets')).filter((f) => f.endsWith('.webp')).sort()) { // painted portraits
  assets[f.replace(/\.webp$/, '')] = 'data:image/webp;base64,' + fs.readFileSync(path.join(root, 'assets', f)).toString('base64');
}

// Build-time settings (all optional):
//   SITE_URL=https://example.com/   absolute URL of the hosted game, used for share-image tags
//   LC_ANALYTICS_URL=https://...    where analytics batches are POSTed; without it nothing leaves the device
const SITE = (process.env.SITE_URL || '').replace(/([^/])$/, '$1/').replace(/^\/$/, '');
const ANALYTICS = process.env.LC_ANALYTICS_URL || '';

let html = rd('index.html').replace(/%SITE%/g, SITE);
const css = rd('src/style.css');
html = html.replace(/<!--STYLE-->[\s\S]*?<!--\/STYLE-->/, () => '<style>\n' + css + '\n</style>');

const scriptSrcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
const buildId = crypto.createHash('sha1').update(html).update(JSON.stringify(assets)).update(scriptSrcs.map(rd).join('')).update(css).digest('hex').slice(0, 10);
let inline = '<script>window.LC_CONFIG=' + JSON.stringify({ analyticsUrl: ANALYTICS, siteUrl: SITE, version: buildId, sw: true }) + ';</script>\n';
inline += '<script>window.LC_ASSETS=' + JSON.stringify(assets) + ';</script>\n';
for (const s of scriptSrcs) inline += '<script>\n' + rd(s).replace(/<\/script/gi, '<\\/script') + '\n</script>\n';
html = html.replace(/<!--SCRIPTS-->[\s\S]*?<!--\/SCRIPTS-->/, () => inline);

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'lantern-coast.html'), html);
fs.writeFileSync(path.join(OUT, 'index.html'), html); // same file under the name a web host serves at /

// installable web app: icons, manifest, offline service worker
const pwaFiles = fs.readdirSync(path.join(root, 'pwa')).filter((f) => f.endsWith('.png'));
for (const f of pwaFiles) fs.copyFileSync(path.join(root, 'pwa', f), path.join(OUT, f));
fs.writeFileSync(path.join(OUT, 'manifest.webmanifest'), JSON.stringify({
  id: './', name: 'Lantern Coast', short_name: 'Lantern Coast',
  description: 'A cozy night-time tower defense game. Tap the fog to hit it with a burst of light from your lighthouse, and keep the harbor lit.',
  start_url: './', scope: './', display: 'standalone', orientation: 'landscape',
  background_color: '#0A1226', theme_color: '#0A1226', categories: ['games'],
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ]
}, null, 2));
const swPrecache = ['./', 'index.html', 'manifest.webmanifest', ...pwaFiles];
fs.writeFileSync(path.join(OUT, 'sw.js'), rd('tools/sw.template.js').replace('__CACHE__', 'lantern-coast-' + buildId).replace('__PRECACHE__', JSON.stringify(swPrecache)));
console.log(path.relative(root, OUT) + '/lantern-coast.html', (Buffer.byteLength(html) / 1024).toFixed(0) + ' KB,', Object.keys(assets).length, 'assets, build ' + buildId);
