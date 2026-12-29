// Checks the free version (LC_EDITION=demo build): node tools/itch-check.mjs [dist-dir] [--shots dir]
// Plays the way a new player meets the gate: after Night 4, the map, Night 5's card, the unlock card, a wrong code, a right code.
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { execFileSync } from 'child_process';
import http from 'http';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/tmp/demo-dist');
const si = process.argv.indexOf('--shots'); const shots = si > 0 ? path.resolve(process.argv[si + 1]) : '';
const salt = process.env.LC_CODE_SALT || 'test-salt';
if (shots) fs.mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const code = execFileSync('node', [path.join(root, 'tools/make-codes.mjs'), '1'], { env: { ...process.env, LC_CODE_SALT: salt } }).toString().trim();
let fail = 0;
const check = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
// served over http like the real thing (storage behaves differently on file://)
const entry = fs.existsSync(path.join(dist, 'lantern-coast.html')) ? 'lantern-coast.html' : 'index.html';
const server = http.createServer((q, r) => { const f = path.join(dist, q.url === '/' ? entry : decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : f.endsWith('.png') ? 'image/png' : 'application/octet-stream' }); r.end(b); } }); }).listen(0);
const base = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await playwright.chromium.launch();
for (const [W, H] of [[844, 390], [667, 375], [932, 430]]) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const tag = W + 'x' + H, shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, tag + '-' + n + '.png') }); };
  await page.addInitScript(() => {
    if (localStorage.getItem('lantern-coast-v1')) return; // seed a fresh browser only, never a reload
    localStorage.setItem('lantern-coast-v1', JSON.stringify({ pearls: 40, runs: 6, tutorialDone: true, seen: { uncharted: 1, unchartedLine: 1 }, campaign: { won: { 1: 3, 2: 2, 3: 2, 4: 1 }, log: { enemies: {}, towers: {} }, v: 1 }, v: 2, installId: 'abc' }));
  });
  await page.goto(base);
  await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
  await sleep(500);
  check(await page.evaluate(() => LCE.demo && !LCE.owned()), tag + ' demo, not owned');
  // straight into Night 5 from code: the gate catches it
  await page.evaluate(() => LCUI.startRun('night', 5)); await sleep(400);
  check(!!(await page.$('.modal.gate')), tag + ' startRun(5) shows the gate');
  await shot('gate'); 
  await page.evaluate(() => LCUI.showNights()); await sleep(900);
  await shot('map');
  // Night 5 is the selected lantern when the map opens
  const label = await page.$eval('#ns-play', (b) => b.textContent);
  check(/Full game/.test(label), tag + ' Night 5 card says "' + label + '"');
  await shot('night5-card');
  await page.click('#ns-play'); await sleep(900);
  check(!!(await page.$('.modal.gate')), tag + ' card opens the gate');
  await page.click('#gt-have'); await sleep(200);
  await page.fill('#gt-in', 'LANT-AAAA-BBBB-CCCC'); await page.click('#gt-go'); await sleep(200);
  check(/isn.t a code/.test(await page.$eval('#gt-msg', (e) => e.textContent)), tag + ' wrong code is refused');
  await shot('gate-wrong');
  await page.fill('#gt-in', code.toLowerCase().replace(/-/g, ' ')); await page.click('#gt-go'); await sleep(1800);
  check(await page.evaluate(() => LCE.owned()), tag + ' right code unlocks');
  check(!(await page.$('.modal.gate')), tag + ' gate closes after unlocking');
  await page.evaluate(() => LCUI.showNights()); await sleep(700);
  await sleep(300);
  check(/Play/.test(await page.$eval('#ns-play', (b) => b.textContent)), tag + ' Night 5 now says Play');
  await shot('night5-open');
  await page.reload(); await page.waitForFunction(() => window.App && window.App.G); await sleep(400);
  { const o = await page.evaluate(() => [LCE.owned(), LCS.data.fullGame, localStorage.getItem('lantern-coast-v1').includes('fullGame')]); check(o[0], tag + ' stays unlocked after a reload ' + JSON.stringify(o)); }
  // the flow a new player meets: win Night 4 -> results -> what you won -> map -> Night 5 -> unlock card
  await page.evaluate(() => { LCS.data.fullGame = ''; LCS.data.campaign.won = { 1: 3, 2: 2, 3: 2 }; LCS.save(); });
  await page.reload(); await page.waitForFunction(() => window.App && window.App.G); await sleep(500);
  await page.evaluate(() => LCUI.startRun('night', 4)); await sleep(500);
  await page.evaluate(() => { const G = App.G; G.wave = G.total; G.phase = 'victory'; LCUI.showResults(); }); await sleep(600);
  await shot('flow-1-results');
  const nextLabel = await page.$eval('#o-next', (b) => b.textContent);
  check(/See what you won/.test(nextLabel), tag + ' results first offers the reward: ' + nextLabel);
  await page.click('#o-next'); await sleep(900);
  await shot('flow-2-reveal');
  const go = await page.$eval('#rv-go', (b) => b.textContent);
  check(/Back to the map/.test(go), tag + ' reveal button: ' + go);
  await page.click('#rv-go'); await sleep(6000);
  await shot('flow-3-map');
  const pl = await page.$('#ns-play'); check(!!pl && /Full game/.test(await pl.textContent()), tag + ' map offers the full game for Night 5');
  if (pl) { await pl.click(); await sleep(800); check(!!(await page.$('.modal.gate')), tag + ' full-game card opens'); await shot('flow-4-gate'); }
  check(errors.length === 0, tag + ' no page errors ' + errors.join('|'));
  await ctx.close();
}
await browser.close(); server.close();
console.log(fail ? fail + ' FAILED' : 'all ok');
process.exit(fail ? 1 : 0);
