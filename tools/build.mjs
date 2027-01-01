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
//   LC_EDITION=demo                 Nights 1-4 free, the rest behind an unlock code (default 'full': everything open)
//   LC_FREE_NIGHTS=4                how many nights the demo includes
//   LC_BUY_URL=https://x.itch.io/lantern-coast   where the unlock screen sends people to buy
//   LC_PRICE='$4.99'                price shown on the unlock screen
//   LC_CODE_SALT=secret             salt that unlock codes are checked against (make codes with tools/make-codes.mjs, same salt)
//   LC_UNCHARTED_FREE=0             make Uncharted Coast part of the unlock too (default: free in the demo)
//   LC_HOME_URL=https://...         the address of the game on its own page (offered to iPhone players on itch, who can't go full screen)
//   LC_TARGET=itch                  no service worker and no home screen tips (itch.io plays the game in a frame)
//   LC_BUILD=LC-cg0.3               a portal build's name, kept in the file's version and so in the play log
//   LC_MIDTIDE=1                    adds src/midtide.js for private test pages: ?midtide=1 turns the tide mid-wave (tools/mt-pack.mjs)
//   LC_PLAYLOG=1                    adds the on-device play log for private playtests (src/playlog.js, see tools/poki-pack.mjs)
const EDITION = process.env.LC_EDITION === 'demo' ? 'demo' : 'full';
const TARGET = process.env.LC_TARGET || 'web';
if (EDITION === 'demo' && !process.env.LC_CODE_SALT) throw new Error('A demo build needs LC_CODE_SALT, or no unlock code could ever match.');

let html = rd('index.html').replace(/%SITE%/g, SITE);
// CrazyGames: the descriptions are whole sentences of the store text, copied exactly, and no tag points at an address or a share
// picture that edition has not got
if (TARGET === 'crazygames') {
  const TAGLINE = 'Hold the lighthouse as the tide floods the road and the fog changes course.';
  const ABOUT = "Lantern Coast is a tower defense game set at night. Fog creatures are rolling in from the sea, and it's your job to keep the lighthouse lit and bring the lost fleet home. Build and upgrade towers along the coast to stop each wave.";
  let said = 0;
  html = html.replace(/<meta (?:property="og:(?:url|image[\w:]*)"|name="twitter:image[\w:]*")[^>]*>\n/g, '')
    .replace(/(<meta (?:name|property)="(claude:search|description|og:description|twitter:description)" content=")[^"]*"/g, (m, head, name) => { said++; return head + (/^(og|twitter):/.test(name) ? TAGLINE : ABOUT) + '"'; });
  if (said !== 4) throw new Error('CrazyGames edition: expected four description tags, found ' + said);
}
// the fonts travel inside the page, and their licences with them
const fontDir = path.join(root, 'assets', 'fonts');
let css = rd('src/style.css').replace(/url\('\.\.\/assets\/fonts\/([\w-]+\.woff2)'\)/g, (m, f) => "url('data:font/woff2;base64," + fs.readFileSync(path.join(fontDir, f)).toString('base64') + "')");
const licences = fs.readdirSync(fontDir).filter((f) => /^LICENSE/.test(f)).sort().map((f) => f.replace(/^LICENSE-|\.txt$/g, '') + '\n\n' + fs.readFileSync(path.join(fontDir, f), 'utf8')).join('\n\n').replace(/--+>/g, '--');
// CrazyGames wants every text at least 11 px at 800x450: in that edition the few smaller sizes are raised to 11
if (TARGET === 'crazygames') css = css.replace(/(font-size:\s*|font:\s*\d+\s+)(9|9\.5|10|10\.5)px/g, '$111px');
if (TARGET === 'crazygames') css += '\n#tp #tinfo .ts,#tp #tinfo .tu{line-height:1.36}\n'; // the raised text needs its own height, or the tower panel's lines touch
html = html.replace(/<!--STYLE-->[\s\S]*?<!--\/STYLE-->/, () => '<!-- Fonts inside this file and their licences.\n\n' + licences + '\n-->\n<style>\n' + css + '\n</style>');

const scriptSrcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1])
  .filter((s) => TARGET !== 'crazygames' || !/\/(fullscreen|gate)\.js$/.test(s)); // CrazyGames bans our own full screen button and any call to buy: neither travels in that file
if (process.env.LC_MIDTIDE === '1') scriptSrcs.splice(scriptSrcs.indexOf('src/store.js'), 0, 'src/midtide.js'); // before the save is read
if (process.env.LC_PLAYLOG === '1') scriptSrcs.splice(scriptSrcs.indexOf('src/analytics.js') + 1, 0, 'src/playlog.js'); // it wraps LCAn.track, so it follows it
const buildId = crypto.createHash('sha1').update(html).update(JSON.stringify(assets)).update(scriptSrcs.map(rd).join('')).update(css).digest('hex').slice(0, 10);
let inline = '<script>window.LC_CONFIG=' + JSON.stringify({ analyticsUrl: ANALYTICS, siteUrl: SITE, version: process.env.LC_BUILD ? process.env.LC_BUILD + '-' + buildId : buildId, sw: TARGET !== 'itch' && TARGET !== 'crazygames', edition: EDITION, target: TARGET, freeNights: Number(process.env.LC_FREE_NIGHTS || 4), price: process.env.LC_PRICE || '$4.99', buyUrl: process.env.LC_BUY_URL || '', salt: EDITION === 'demo' ? process.env.LC_CODE_SALT : '', unchartedFree: process.env.LC_UNCHARTED_FREE !== '0', homeUrl: process.env.LC_HOME_URL || '' }) + ';</script>\n';
inline += '<script>window.LC_ASSETS=' + JSON.stringify(assets) + ';</script>\n';
// CrazyGames: the share card's line about price and ads does not travel in that file
function src(s) {
  if (TARGET !== 'crazygames' || s !== 'src/ui.js') return rd(s);
  const line = "'Free to start \\u00B7 no ads'", code = rd(s);
  if (!code.includes(line)) throw new Error('CrazyGames edition: the share card line has moved (tools/build.mjs)');
  return code.replace(line, "''");
}
for (const s of scriptSrcs) inline += '<script>\n' + src(s).replace(/<\/script/gi, '<\\/script') + '\n</script>\n';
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
