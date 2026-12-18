// Playwright smoke test: node tools/smoke.mjs [--w 390 --h 844]
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const { chromium } = playwright;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? +process.argv[i + 1] : d; };
const W = arg('w', 390), H = arg('h', 844);
const tag = W + 'x' + H;
fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
const shot = async (page, n) => { await page.screenshot({ path: path.join(root, 'shots', tag + '-' + n + '.png') }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 600, isMobile: W < 600 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
let fail = 0;
const check = (cond, msg) => { if (!cond) { fail++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await page.goto('file://' + path.join(root, 'dist/lantern-coast.html'));
await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
await sleep(600);
await shot(page, '01-start');

const geom = () => page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, T: LCR.L.T }; });
const tileXY = async (c, r) => { const g = await geom(); return [g.x + (c + 0.5) * g.T, g.y + (r + 0.5) * g.T]; };
const click = async (sel) => { const b = await page.locator(sel).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };

// layout checks
const lay = await page.evaluate(() => {
  const q = (s) => document.querySelector(s).getBoundingClientRect();
  return { hud: q('#hud'), stage: q('#stage'), bottom: q('#bottom'), vh: innerHeight, vw: innerWidth, sw: document.documentElement.scrollWidth, shopN: document.querySelectorAll('#shop .card').length, btns: [...document.querySelectorAll('#hud .ib, #hud .chip, #b-next, #shop .card')].map((e) => { const r = e.getBoundingClientRect(); return [e.id || e.className, r.width, r.height, r.right]; }) };
});
check(lay.bottom.bottom <= lay.vh + 1, 'bottom bar inside viewport');
check(lay.sw <= lay.vw, 'no horizontal overflow');
check(lay.btns.every((b) => b[3] <= lay.vw + 1), 'HUD/bottom elements fit within the screen width');
check(lay.btns.filter((b) => !/^c-/.test(b[0])).every((b) => b[1] >= 40 && b[2] >= 40), 'touch targets >= 40px');

// tutorial -> place towers
check(await page.evaluate(() => document.getElementById('bubble').classList.contains('show')), 'tutorial bubble shown');
await click('#shop .card[data-type="harpoon"]');
await sleep(150);
let [x, y] = await tileXY(4, 9); await page.mouse.move(x, y); await sleep(100);
await shot(page, '02-placing');
await page.mouse.click(x, y);
await sleep(300);
check(await page.evaluate(() => App.G.towers.length) === 1, 'placed first tower by click');
await shot(page, '03-first-tower');
await page.evaluate(() => { App.G.shells += 200; });
for (const [t, c, r] of [['harpoon', 2, 9], ['net', 4, 7], ['harpoon', 1, 7]]) {
  await click('#shop .card[data-type="' + t + '"]');
  const [px, py] = await tileXY(c, r); await page.mouse.click(px, py); await sleep(120);
}
check(await page.evaluate(() => App.G.towers.length) >= 3, 'placed more towers');
// select tower and view panel
[x, y] = await tileXY(4, 9); await page.mouse.click(x, y); await sleep(250);
check(await page.evaluate(() => !!App.ui.selected), 'tower selected by tap');
await shot(page, '04-selected');
await page.evaluate(() => { App.G.shells += 300; }); await sleep(100);
await click('#b-up'); await sleep(200);
check(await page.evaluate(() => App.G.towers.some((t) => t.level === 1)), 'upgrade works');
await click('#b-x');

// start wave 1, drag beam, 2x
await click('#b-next'); await sleep(1500);
await click('#b-fast');
{
  const [bx, by] = await tileXY(6, 6);
  const [sx, sy] = await tileXY(4, 3);
  await page.mouse.move(bx, by); await page.mouse.down(); await page.mouse.move(sx, sy, { steps: 8 }); await sleep(400);
  await shot(page, '05-beam');
  await page.mouse.up();
}
await sleep(3500);
await shot(page, '06-wave');
check(await page.evaluate(() => App.G.phase) !== undefined, 'game running');
// run wave 1 to completion at 2x
await page.waitForFunction(() => App.G.wave >= 1 && App.G.phase === 'prep', null, { timeout: 90000 });
await sleep(400);
await shot(page, '07-after-wave1');
check(await page.evaluate(() => App.G.lives) > 0, 'survived wave 1');

// lens panel: tap the beam meter, buy Lens I through the UI
await page.evaluate(() => { App.G.shells += 300; });
await click('#beamwrap'); await sleep(300);
await shot(page, '07b-lens-panel');
check(await page.evaluate(() => getComputedStyle(document.getElementById('lp')).display) !== 'none', 'lens panel opens from the beam meter');
await click('#b-lens'); await sleep(300);
check(await page.evaluate(() => App.G.lens) === 1, 'Lens I bought via the panel');
await click('#b-lx'); await sleep(200);

// jump to wave 3 -> high tide, show flooded map, snuffers, bell
await page.evaluate(() => { const G = App.G; G.wave = 3; G.tide = 'high'; G.shells += 400; LCUI.fillAfter(); LCUI.tutorialNext(4); });
await sleep(2300);
await shot(page, '08-high-tide');
await page.evaluate(() => { const G = App.G; LC.startWave(G); });
await sleep(9000);
await shot(page, '09-high-wave');
// tide-turn banner scenario
await page.evaluate(() => { LCUI.hideBubble(); });
// overlays
await page.evaluate(() => { LCS.data.pearls = 40; LCUI.showMenu(); }); await sleep(300); await shot(page, '10-menu');
await page.evaluate(() => { LCUI.showVillage(null); }); await sleep(300); await shot(page, '11-village');
await page.evaluate(() => { LCUI.closeOverlay(); App.ui.paused = false; const G = App.G; G.lives = 0; G.phase = 'defeat'; G.enemies.length = 0; LCUI.onEvent({ k: 'defeat' }); });
await sleep(1500); await shot(page, '12-rewind');
await page.evaluate(() => { LCUI.startRun('daily'); }); await sleep(800); await shot(page, '13-daily-start');
await page.evaluate(() => { const G = App.G; G.wavesCleared = 12; G.lives = 7; G.phase = 'defeat'; G.rewound = true; LCUI.onEvent({ k: 'defeat' }); });
await sleep(1500); await shot(page, '14-daily-results');
await page.evaluate(() => { LCS.data.normalWins = 1; LCUI.startRun('storm'); }); await sleep(600);
check(await page.evaluate(() => App.G.storm && App.G.speedMul > 1.1 && App.G.lives <= 20), 'storm run starts');
await shot(page, '14b-storm-start');
await page.evaluate(() => { LCUI.startRun('normal'); const G = App.G; G.wavesCleared = 15; G.wave = 15; G.lives = 16; G.phase = 'victory'; LCUI.showResults(); });
await sleep(500); await shot(page, '15-victory');

check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fail ? 'SMOKE FAILED (' + fail + ')' : 'SMOKE PASSED', tag);
process.exit(fail ? 1 : 0);
