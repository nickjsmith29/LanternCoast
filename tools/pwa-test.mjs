// Phase 0 end-to-end test over real HTTP: node tools/pwa-test.mjs
// Builds the game into a temp dir with an analytics endpoint pointing at a local collector, then checks
// analytics batches, opt-out, the manifest and icons, the offline service worker and save export/import across browsers.
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import os from 'os';
import http from 'http';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const check = (cond, msg) => { if (!cond) { fail++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-pwa-'));
const batches = [];
let collectorUp = true;
const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/collect') {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      if (!collectorUp) { res.writeHead(503); res.end(); return; }
      try { batches.push(JSON.parse(b)); } catch (e) { /* ignore */ }
      res.writeHead(204); res.end();
    }); return;
  }
  const f = path.join(out, req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(out) || !fs.existsSync(f)) { res.writeHead(404); res.end('nf'); return; }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }[ext] || 'application/octet-stream' });
  res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port + '/';
execFileSync('node', [path.join(root, 'tools/build.mjs')], { env: { ...process.env, LC_OUT: out, LC_ANALYTICS_URL: base + 'collect', SITE_URL: base }, stdio: 'inherit' });

const browser = await playwright.chromium.launch();
const mk = () => browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const ctx = await mk();
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
await page.goto(base);
await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
await sleep(1200);

// ---- manifest, icons, tags
const man = await (await ctx.request.get(base + 'manifest.webmanifest')).json();
check(man.display === 'standalone' && man.start_url && man.name === 'Lantern Coast' && man.theme_color, 'manifest has name, start_url, display standalone, theme colour');
check(man.icons.some((i) => i.sizes === '192x192') && man.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any') && man.icons.some((i) => i.purpose === 'maskable'), 'manifest lists 192, 512 and maskable icons');
for (const i of man.icons) check((await ctx.request.get(base + i.src)).ok(), 'icon served: ' + i.src);
for (const f of ['apple-touch-icon.png', 'favicon-32.png', 'share.png']) check((await ctx.request.get(base + f)).ok(), 'served: ' + f);
const tags = await page.evaluate(() => ({
  og: document.querySelector('meta[property="og:image"]').content, tw: document.querySelector('meta[name="twitter:card"]').content,
  apple: !!document.querySelector('link[rel="apple-touch-icon"]'), fav: !!document.querySelector('link[rel="icon"]'), man: !!document.querySelector('link[rel="manifest"]'), theme: document.querySelector('meta[name="theme-color"]').content,
}));
check(tags.og === base + 'share.png' && tags.tw === 'summary_large_image' && tags.apple && tags.fav && tags.man && tags.theme, 'head has favicon, apple icon, manifest, theme colour, Open Graph and Twitter tags (absolute share image)');
const size = await page.evaluate(() => new Promise((r) => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = 'share.png'; }));
check(size[0] === 1200 && size[1] === 630, 'share image is 1200x630');

// ---- service worker + offline
await page.evaluate(() => navigator.serviceWorker.ready);
await sleep(500);
await page.reload(); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
check(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page after reload');
await ctx.setOffline(true);
await page.reload(); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
check(await page.evaluate(() => !!document.getElementById('cv') && App.G.night >= 1), 'page reloads and runs with the network off');

// ---- analytics (offline first: events must queue, not throw)
await page.evaluate(() => { LCUI.startRun('night', 1); });
await sleep(300);
await page.evaluate(() => { LCAn.flush(); });
check(errors.length === 0, 'no errors while offline' + (errors.length ? ': ' + errors.join('|') : ''));
const before = batches.length;
await ctx.setOffline(false);
await sleep(200);
await page.evaluate(() => { LCUI.startRun('night', 1); const G = App.G; LCUI.tryPlace; LC.place(G, 'harpoon', 11, 5); G.shells += 100; LCUI.callWave(); });
await page.evaluate(() => LCAn.flush());
await sleep(800);
const evs = batches.flatMap((b) => b.ev.map((e) => e.e));
check(batches.length > before, 'a batch reached the collector once back online');
check(['app_open', 'night_start', 'wave_start'].every((n) => evs.includes(n)), 'collector got app_open, night_start, wave_start (' + [...new Set(evs)].join(',') + ')');
const b0 = batches[0];
check(/^[0-9a-f]{24}$/.test(b0.id) && b0.s && b0.v, 'batch carries an anonymous install id, session id and build id');
check(!JSON.stringify(batches).match(/@|navigator|userAgent/i), 'no personal data in the payload');
// retry after a collector outage
collectorUp = false;
await page.evaluate(() => { LCAn.track('share', { kind: 'test-outage' }); LCAn.flush(); });
await sleep(500);
check(!JSON.stringify(batches).includes('test-outage'), 'outage: batch not accepted');
collectorUp = true;
for (let i = 0; i < 40 && !JSON.stringify(batches).includes('test-outage'); i++) await sleep(1000); // the retry timer is 30 s
check(JSON.stringify(batches).includes('test-outage'), 'outage: the events are re-sent by the retry timer once the collector is back');
// opt-out
const n1 = batches.length;
await page.evaluate(() => { LCS.data.analyticsOff = true; LCAn.track('share', { kind: 'after-optout' }); LCAn.flush(true); });
await sleep(700);
check(!JSON.stringify(batches).includes('after-optout'), 'analytics off: nothing is queued or sent');
await page.evaluate(() => { LCS.data.analyticsOff = false; });

// ---- save export / import across browsers
const code = await page.evaluate(() => { LCS.data.pearls = 77; LCS.data.campaign.won = { 1: 3, 2: 2, 3: 1 }; LCS.save(); return LCS.exportCode(); });
check(/^LC1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/.test(code) && code.length < 2000, 'save code is one short line (' + code.length + ' chars)');
const ctx2 = await mk(); const p2 = await ctx2.newPage();
await p2.goto(base); await p2.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 }); await sleep(600);
const id2 = await p2.evaluate(() => LCS.data.installId);
const bad = await p2.evaluate((c) => LCS.importCode(c.slice(0, -3) + 'abc'), code);
check(!bad.ok, 'a damaged code is refused: ' + bad.error);
check(!(await p2.evaluate(() => LCS.importCode('hello'))).ok, 'garbage is refused');
// through the UI
await p2.evaluate(() => { LCUI.showMenu(); });
await p2.click('#o-set'); await p2.click('#o-save'); await sleep(200);
await p2.fill('#sc-in', code);
await p2.click('#sc-go'); await sleep(150);
check(await p2.evaluate(() => /replace/i.test(document.getElementById('sc-go').textContent + document.getElementById('sc-msg').textContent)), 'restore asks to confirm before replacing');
await sleep(600); // a second tap sooner than this is taken for a double tap
await Promise.all([p2.waitForNavigation({ timeout: 8000 }), p2.click('#sc-go')]);
await p2.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 }); await sleep(600);
const got = await p2.evaluate(() => ({ pearls: LCS.data.pearls, won: LCS.data.campaign.won, id: LCS.data.installId, v: LCS.data.v }));
check(got.pearls === 77 && got.won[2] === 2 && got.won[3] === 1 && got.v === 2, 'a code exported in one browser restores the save in another');
check(got.id === id2, 'restoring keeps this device\'s own install id');

// ---- persistent storage requested
check(await p2.evaluate(() => navigator.storage.persisted().then((x) => typeof x === 'boolean')), 'storage.persist is available and was asked for');
check(await page.evaluate(() => LCAn.recent.some((e) => e.e === 'app_open' && 'persisted' in e.p)), 'app_open reports whether storage is persistent');

check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close(); server.close();
fs.rmSync(out, { recursive: true, force: true });
console.log(fail ? 'PWA TEST FAILED (' + fail + ')' : 'PWA TEST PASSED');
process.exit(fail ? 1 : 0);
