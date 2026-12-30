// Play log test on the packed Poki build, phone sized with real taps: node tools/playlog-test.mjs (packs it first)
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import fs from 'fs'; import http from 'http'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
execFileSync('node', [path.join(root, 'tools/poki-pack.mjs')], { stdio: 'inherit' });
const html = fs.readFileSync(path.join(root, 'dist-poki/pack/index.html'));

const served = [];
const server = http.createServer((req, res) => {
  served.push(req.url);
  if (req.url !== '/') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await playwright.chromium.launch({ executablePath: '/usr/bin/google-chrome' });

let fail = 0;
const check = (cond, msg) => { if (!cond) { fail++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const errors = [], requests = [], log = [];
async function open(init) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('[LC-PLAY] ')) log.push(t); if (m.type() === 'error') errors.push('console: ' + t); });
  ctx.on('request', (r) => { if (!/^(data|blob):/.test(r.url())) requests.push(r.url()); });
  await page.clock.install(); // time runs as usual, and can be jumped to the 60 s and 180 s marks
  await page.goto(url);
  await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
  return { ctx, page };
}
const parse = () => log.map((l) => JSON.parse(l.slice('[LC-PLAY] '.length)));
const ofType = (e) => parse().filter((o) => o.e === e);
const sum = (page) => page.evaluate(() => LCPlayLog.summary());
const setHidden = (page, h) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
const tapOn = async (page, sel) => { const b = await page.locator(sel).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };

const { ctx, page } = await open();
await page.waitForFunction(() => !document.getElementById('boot') && document.getElementById('bubble').classList.contains('show'), null, { timeout: 20000 });
let s = await sum(page);
check(s.input === null && !s.p60 && s.started === 1, 'before any tap: no first input, Night 1 started');
const before = await page.evaluate(() => performance.now() / 1000);
const [x, y] = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T; return [r.left + 11.5 * T, r.top - (LCR.L.cy || 0) + 5.5 * T]; });
await page.touchscreen.tap(x, y);
await page.waitForSelector('#ring .rb[data-type="harpoon"]');
await page.waitForTimeout(400);
await tapOn(page, '#ring .rb[data-type="harpoon"]');
await page.waitForFunction(() => App.G.towers.length === 1, null, { timeout: 5000 });
check(true, 'a tower is built by tapping');
await page.waitForTimeout(400);
await tapOn(page, '#b-next');
await page.waitForFunction(() => App.G.wave === 1 && App.G.phase === 'wave', null, { timeout: 5000 });
check(true, 'the wave on Night 1 is started by tapping');
s = await sum(page);
check(s.input >= before - 0.1 && s.input < before + 3 && ofType('first_input').length === 1, 'first input is timed once (' + s.input + ' s)');
check(['load', 'first_input', 'night_start', 'first_tower', 'wave_start'].every((e) => ofType(e).length >= 1), 'log lines: ' + [...new Set(parse().map((o) => o.e))].join(', '));
check(s.far.night === 1 && s.far.wave === 1, 'furthest is Night 1, wave 1');
check(!log.some((l) => /platform|Mozilla|installId/.test(l)), 'no platform, user agent or install id in the lines');

await page.clock.fastForward(61000 - s.vis * 1000);
await page.waitForTimeout(1500);
s = await sum(page);
check(s.p60 && !s.p180 && ofType('summary').filter((o) => o.why === 'mark').length === 1, 'summary line at 60 s visible');

const hides = () => ofType('summary').filter((o) => o.why === 'hide').length;
await setHidden(page, true);
await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
await page.waitForTimeout(200);
check(hides() === 1, 'hide and pagehide together give one summary line');
s = await sum(page);
check(s.hid === 'wave', 'last phase when hidden is kept (' + s.hid + ')');
await page.clock.fastForward(300000);
await page.waitForTimeout(1200);
const h = await sum(page);
check(Math.abs(h.vis - s.vis) < 0.5 && !h.p180, 'hidden time is not counted (' + s.vis + ' -> ' + h.vis + ')');
await setHidden(page, false);
await page.clock.fastForward(181000 - h.vis * 1000);
await page.waitForTimeout(1500);
check((await sum(page)).p180 && ofType('summary').filter((o) => o.why === 'mark').length === 2, 'summary line at 180 s visible');

// a lost night started again is a retry (fed straight to LCAn.track, as the game does)
const r = await page.evaluate(() => { LCAn.track('night_end', { mode: 'night', night: 1, won: false, waves: 1 }); LCAn.track('night_start', { mode: 'night', night: 1 }); LCAn.track('night_start', { mode: 'night', night: 2 }); return LCPlayLog.summary(); });
check(r.lost === 1 && r.won === 0 && r.retries === 1 && r.started === 3, 'losses and retries are counted');
check(await page.evaluate(() => LCPlayLog.text().split('\n').every((l) => l.startsWith('[LC-PLAY] '))), 'LCPlayLog.text() returns the lines');
const firstId = r.s;

await page.reload();
await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
await page.waitForTimeout(1000);
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('studio.log')));
check(Array.isArray(stored) && stored.length === 2 && stored[0].s === firstId && stored[1].s !== firstId, 'studio.log holds two loads');
check(stored[0] && stored[0].p180 && stored[0].retries === 1 && stored[0].input > 0 && stored[0].hid !== '', 'the first load\'s entry kept its latest summary');
const kept = await page.evaluate(() => { const a = []; for (let i = 0; i < 60; i++) a.push({ s: 'old' + i }); localStorage.setItem('studio.log', JSON.stringify(a)); window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('studio.log')); });
check(kept.length === 50 && kept[49].s === stored[1].s, 'studio.log is capped at 50 loads');
await ctx.close();

const blocked = await open(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
await blocked.page.waitForTimeout(1500);
await blocked.page.touchscreen.tap(400, 200);
await setHidden(blocked.page, true);
check(await blocked.page.evaluate(() => !!App.G && LCPlayLog.summary().started === 1 && LCPlayLog.summary().input > 0), 'the game boots and the log runs when localStorage throws');
await blocked.ctx.close();

check(served.every((u) => u === '/') && requests.every((u) => u === url), 'no request but the page itself (' + served.length + ' page loads)' + (served.some((u) => u !== '/') ? ': ' + served.join(' ') : ''));
check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
console.log('\nSample of the log:\n' + log.slice(0, 40).join('\n'));
await browser.close(); server.close();
console.log(fail ? 'PLAYLOG TEST FAILED (' + fail + ')' : 'PLAYLOG TEST PASSED');
process.exit(fail ? 1 : 0);
