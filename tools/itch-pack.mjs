// Packs Lantern Coast for itch.io: node tools/itch-pack.mjs  ->  dist-itch/
//   dist-itch/lantern-coast-free-web.zip   the free page (HTML5, "playable in browser"): Nights 1-4 + Uncharted Coast, unlock code screen
//   dist-itch/lantern-coast-full.zip       the paid page's download: every night open from the start, plays offline from any browser, no code needed
//   dist-itch/codes.txt                    codes you can hand out for the free page's unlock box (keep private; the paid download no longer contains one)
// tools/critic/demo-check.mjs checks the free page's build and the paid download (review.mjs runs it).
// Settings (environment):
//   LC_CODE_SALT   required. A private word. The same salt must be used for every later build and for tools/make-codes.mjs.
//   LC_BUY_URL     the paid itch page, e.g. https://you.itch.io/lantern-coast-full
//   LC_PAGE_URL    the free itch page, used by the Share button
//   LC_ANALYTICS_URL  the play counter (tools/collector), optional
//   LC_PRICE       default $4.99
//   LC_BUILD       a name for the build, such as LC-it0.2, kept in the file's version
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const salt = process.env.LC_CODE_SALT;
if (!salt) { console.error('Set LC_CODE_SALT first (any private word; keep using the same one).'); process.exit(1); }
const out = path.join(root, 'dist-itch'), tmp = path.join(out, '.tmp');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
const build = (dir, extra) => execFileSync('node', [path.join(root, 'tools/build.mjs')], { env: { ...process.env, LC_TARGET: 'itch', SITE_URL: process.env.LC_PAGE_URL || '', LC_OUT: dir, ...extra }, stdio: ['ignore', 'pipe', 'inherit'] });
const codes = execFileSync('node', [path.join(root, 'tools/make-codes.mjs'), '10'], { env: { ...process.env, LC_CODE_SALT: salt } }).toString().trim().split('\n');
fs.writeFileSync(path.join(out, 'codes.txt'), codes.join('\n') + '\n');

// only the html is packed, so the manifest and icon tags would point at files that aren't there; an empty icon stops the browser asking for /favicon.ico
const alone = (file) => fs.readFileSync(file, 'utf8')
  .replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n/g, '')
  .replace('<meta name="viewport"', '<link rel="icon" href="data:,">\n<meta name="viewport"');

// free page
const a = path.join(tmp, 'free'); build(a, { LC_EDITION: 'demo' });
fs.writeFileSync(path.join(a, 'index.html'), alone(path.join(a, 'lantern-coast.html')));
execFileSync('zip', ['-q', '-j', path.join(out, 'lantern-coast-free-web.zip'), path.join(a, 'index.html')]);

// paid page download
const b = path.join(tmp, 'full'); build(b, { LC_EDITION: 'full' });
const pack = path.join(tmp, 'pack'); fs.mkdirSync(pack);
fs.writeFileSync(path.join(pack, 'Lantern Coast.html'), alone(path.join(b, 'lantern-coast.html')));
fs.writeFileSync(path.join(pack, 'READ ME FIRST.txt'), [
  'Thank you for buying Lantern Coast!', '',
  'PLAY: open "Lantern Coast.html" in any up-to-date browser (Chrome, Edge, Firefox, Safari). It works offline.',
  'Tip: the game is made for landscape. On a phone, turn the phone sideways.',
  'Your progress is saved in the browser you play in. Menu > Settings > Back up your progress makes a code you can keep.', '',
  'This is the whole game: all 28 nights, Storm Tide, Endless and Uncharted Coast. There is nothing more to buy and no code to enter.', ''].join('\n'));
execFileSync('zip', ['-q', '-j', path.join(out, 'lantern-coast-full.zip'), path.join(pack, 'Lantern Coast.html'), path.join(pack, 'READ ME FIRST.txt')]);
fs.rmSync(tmp, { recursive: true, force: true });
for (const f of fs.readdirSync(out)) console.log(f, (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + ' KB');
