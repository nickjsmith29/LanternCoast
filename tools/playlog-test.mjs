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
async function open(init, size) {
  const ctx = await browser.newContext({ viewport: size || { width: 844, height: 390 }, hasTouch: true, isMobile: true });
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
const booted = (page) => page.waitForFunction(() => !document.getElementById('boot') && window.App && window.App.G, null, { timeout: 20000 });
const tapTile = async (page) => {
  const [x, y] = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T; return [r.left + 11.5 * T, r.top - (LCR.L.cy || 0) + 5.5 * T]; });
  await page.touchscreen.tap(x, y);
};
async function buildTower(page) {
  await tapTile(page);
  await page.waitForSelector('#ring .rb[data-type="harpoon"]');
  await page.waitForTimeout(400);
  await tapOn(page, '#ring .rb[data-type="harpoon"]');
  await page.waitForFunction(() => App.G.towers.length === 1, null, { timeout: 5000 });
}
async function startWave(page) {
  await page.waitForTimeout(600);
  const n = await page.evaluate(() => App.G.wave);
  await tapOn(page, '#b-next');
  await page.waitForFunction((n) => App.G.wave === n + 1 && App.G.phase === 'wave', n, { timeout: 5000 });
}
// one life and no towers: the wave that is on its way ends the night
async function lose(page) {
  await page.evaluate(() => { const G = App.G; G.towers.forEach((t) => { G.grid[t.r][t.c] = null; }); G.towers = []; G.lives = 1; });
  await tapOn(page, '#b-fast');
  await page.waitForFunction(() => App.G.phase === 'defeat', null, { timeout: 120000 });
}

const { ctx, page } = await open();
await page.waitForFunction(() => !document.getElementById('boot') && document.getElementById('bubble').classList.contains('show'), null, { timeout: 20000 });
let s = await sum(page);
check(s.input === null && !s.p60 && s.started === 1, 'before any tap: no first input, Night 1 started');
check(!s.played && !s.resumed && s.defeats === 0, 'started, but not yet played');
const before = await page.evaluate(() => performance.now() / 1000);
await buildTower(page);
check(true, 'a tower is built by tapping');
await page.waitForTimeout(1200);
check((await sum(page)).played && ofType('wave_start').length === 0, 'a tower built is play');
await startWave(page);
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
const sample = log.slice();

await page.reload();
await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
await page.waitForTimeout(1000);
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('studio.log')));
check(Array.isArray(stored) && stored.length === 2 && stored[0].s === firstId && stored[1].s !== firstId, 'studio.log holds two loads');
check(stored[0] && stored[0].p180 && stored[0].retries === 1 && stored[0].input > 0 && stored[0].hid !== '', 'the first load\'s entry kept its latest summary');
const kept = await page.evaluate(() => { const a = []; for (let i = 0; i < 60; i++) a.push({ s: 'old' + i }); localStorage.setItem('studio.log', JSON.stringify(a)); window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('studio.log')); });
check(kept.length === 50 && kept[49].s === stored[1].s, 'studio.log is capped at 50 loads');
await ctx.close();

const keepSample = () => sample.push(...log.filter((l) => /"e":"(night_resumed|defeat|rewind|rotate_shown|wave_end)"/.test(l)));
// a night left mid-wave comes back after a reload, and restarting it then is a retry
{
  const { ctx, page } = await open();
  await booted(page);
  await buildTower(page); await startWave(page);
  keepSample(); log.length = 0;
  await page.reload(); await booted(page); await page.waitForTimeout(1500);
  let s = await sum(page);
  check(ofType('night_resumed').length === 1 && ofType('night_start').length === 0 && s.resumed && s.far.night === 1 && s.started === 0 && !s.played, 'a resumed night is logged once, and is not play by itself');
  await tapOn(page, '#b-pause'); await page.waitForSelector('#o-rst'); await page.waitForTimeout(700);
  await tapOn(page, '#o-rst'); await page.waitForTimeout(700); await tapOn(page, '#o-rst'); await page.waitForTimeout(700);
  s = await sum(page);
  check(s.started === 1 && s.retries === 1, 'restarting a night that was left in an earlier load counts as a retry');
  await ctx.close();
}

// wave_end; leaving at the rewind card; coming back to it; rewinding; losing for good; the retry after a reload
{
  const { ctx, page } = await open();
  await booted(page);
  await buildTower(page); await startWave(page);
  keepSample(); log.length = 0;
  await page.evaluate(() => { App.G.queue = []; App.G.enemies = []; App.G.spawnQ = []; });
  await page.waitForFunction(() => App.G.phase === 'prep', null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const we = ofType('wave_end')[0];
  check(!!we && we.lives > 0 && !('lives_lost' in we), 'wave_end keeps lives and drops lives_lost');
  await startWave(page);
  await lose(page);
  await page.waitForSelector('#o-rw'); await page.waitForTimeout(1500);
  let s = await sum(page);
  check(ofType('defeat').length === 1 && s.defeats === 1 && s.lost === 0, 'a defeat waiting at the rewind card is logged once, and is not yet a loss');
  await setHidden(page, true);
  keepSample(); log.length = 0;
  await page.reload(); await booted(page);
  await page.waitForSelector('#o-rw'); await page.waitForTimeout(1500);
  s = await sum(page);
  check(ofType('night_resumed').length === 1 && ofType('defeat').length === 0 && s.defeats === 0 && s.resumed, 'back at the card after a reload, the same defeat is not counted again');
  await tapOn(page, '#o-rw'); await page.waitForTimeout(1500);
  check(ofType('rewind').length === 1 && ofType('night_end').length === 0, 'a rewind is logged');
  await startWave(page);
  await lose(page);
  await page.waitForSelector('#o-again'); await page.waitForTimeout(1200);
  s = await sum(page);
  check(s.defeats === 1 && s.lost === 1 && s.played && ofType('defeat').length === 1 && ofType('night_end').length === 1, 'the next defeat is counted, and ends as a loss');
  keepSample(); log.length = 0;
  await page.reload(); await booted(page); await page.waitForSelector('#ns-play'); await page.waitForTimeout(1000);
  check((await sum(page)).started === 0, 'the board behind the night select is neither started nor resumed');
  await tapOn(page, '#ns-play'); await page.waitForFunction(() => !App.ui.overlayOpen); await page.waitForTimeout(1200);
  s = await sum(page);
  check(s.started === 1 && s.retries === 1 && !s.resumed, 'starting a lost night after a reload counts as a retry');
  await ctx.close();
}

// the turn-your-phone screen is not play
{
  keepSample(); log.length = 0;
  const { ctx, page } = await open(null, { width: 390, height: 844 });
  await page.waitForFunction(() => document.getElementById('rotate').classList.contains('show'), null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  await page.touchscreen.tap(200, 400);
  await page.clock.fastForward(100000);
  await page.waitForTimeout(1500);
  let s = await sum(page);
  check(s.input === null && s.rot >= 100 && s.board < 5 && !s.p60 && ofType('summary').length === 0, 'upright: no first input, and no 60 s mark (vis ' + s.vis + ', rot ' + s.rot + ')');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => !document.getElementById('rotate').classList.contains('show'));
  await page.waitForTimeout(1500);
  await page.touchscreen.tap(400, 60);
  const a = await sum(page);
  await page.clock.fastForward(61000 - a.board * 1000);
  await page.waitForTimeout(1500);
  s = await sum(page);
  check(a.input > 100 && s.p60 && Math.abs(s.rot - a.rot) < 0.2 && ofType('summary').length === 1, 'turned: the tap counts, and the 60 s mark is board time');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(500);
  check(ofType('rotate_shown').length === 1, 'rotate_shown is logged once');
  await ctx.close();
}

keepSample(); log.length = 0;
// entries of the earlier shape, and junk, in studio.log
{
  const { ctx, page } = await open();
  await booted(page);
  await page.evaluate(() => { const a = [null, 7, 'x']; for (let i = 0; i < 60; i++) a.push({ s: 'old' + i, started: 1 }); localStorage.setItem('studio.log', JSON.stringify(a)); });
  // (leaving the page saves this load's entry on top, which trims the list)
  await page.reload(); await booted(page); await page.waitForTimeout(800);
  const a = await page.evaluate(() => JSON.parse(localStorage.getItem('studio.log')));
  const s = await sum(page);
  check(a.length === 50 && a[49].s === s.s && a[0].s.startsWith('old') && s.retries === 0, 'old-shape entries are passed over, and 50 loads are kept');
  await ctx.close();
}

const blocked = await open(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
await blocked.page.waitForTimeout(1500);
await blocked.page.touchscreen.tap(400, 200);
await setHidden(blocked.page, true);
check(await blocked.page.evaluate(() => !!App.G && LCPlayLog.summary().started === 1 && LCPlayLog.summary().input > 0), 'the game boots and the log runs when localStorage throws');
await blocked.ctx.close();

check(served.every((u) => u === '/') && requests.every((u) => u === url), 'no request but the page itself (' + served.length + ' page loads)' + (served.some((u) => u !== '/') ? ': ' + served.join(' ') : ''));
check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
console.log('\nSample of the log:\n' + sample.join('\n'));
await browser.close(); server.close();
console.log(fail ? 'PLAYLOG TEST FAILED (' + fail + ')' : 'PLAYLOG TEST PASSED');
process.exit(fail ? 1 : 0);
