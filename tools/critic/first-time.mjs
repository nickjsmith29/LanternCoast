// First-time player pass at the itch embed sizes and iPhone landscape, from a clean save, with real taps.
//   node tools/build.mjs (or LC_EDITION=demo ... LC_OUT=dir) ; serve the build ; node tools/critic/first-time.mjs URL OUTDIR [--sizes 640x360,960x540,852x393]
// Fails (exit 1) when: no lit build spots on Night 1; the suggested pad is missing; a tap on the road/water/lamp post gives no ring and no message;
// a wave starts by itself within 12 s on Nights 1-3; Night 4 has no countdown ring; the tower tip is still up when its panel opens.
// It also saves screenshots of Nights 1-4 prep screens: LOOK at them (spots findable? no grid? nothing covering the lane?).
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const [URL_, OUT] = process.argv.slice(2);
if (!URL_ || !OUT) { console.log('usage: node tools/critic/first-time.mjs URL OUTDIR [--sizes 640x360,960x540,852x393]'); process.exit(1); }
const i = process.argv.indexOf('--sizes');
const SIZES = (i > 0 ? process.argv[i + 1] : '640x360,960x540,852x393').split(',').map((s) => s.split('x').map(Number));
fs.mkdirSync(OUT, { recursive: true });
const browser = await playwright.chromium.launch();
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };

for (const [W, H] of SIZES) {
  const tag = W + 'x' + H;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 });
  await page.waitForTimeout(3500);
  const shot = (n) => page.screenshot({ path: OUT + '/' + tag + '-' + n + '.png' });
  await shot('n1-open');
  const g = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left, y: r.top, T: LCR.L.T, cy: LCR.L.cy || 0, s: App.ui.suggest, hint: App.ui.hint }; });
  check(g.hint === 'build' && !!g.s, tag + ': Night 1 shows build lights and a suggested first pad');
  const tile = (c, r) => [g.x + (c + 0.5) * g.T, g.y - g.cy + (r + 0.5) * g.T];
  // wrong taps: road, water, a lamp post
  const wrong = await page.evaluate(() => { const o = {}; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { const why = LC.canPlace(App.G, 'harpoon', c, r).reason; if (why && !o[why] && ['route', 'decor', 'terrain', 'needwater'].includes(why)) o[why] = [c, r]; } return o; });
  for (const [why, [c, r]] of Object.entries(wrong)) {
    await page.evaluate(() => LCUI.closeRing()); await page.waitForTimeout(3200);
    const [px, py] = tile(c, r); await page.mouse.click(px, py); await page.waitForTimeout(350);
    const seen = await page.evaluate(() => ({ ring: !!App.ui.ring, flash: App.ui.padFlash > performance.now() / 1000, pill: !!document.querySelector('#pill.show, .pill.show, #toast.show') || /glowing lights|That.s a lamp post/.test(document.body.innerText) }));
    check(!seen.ring && seen.flash && seen.pill, tag + ': tapping a "' + why + '" spot explains itself (flash ' + seen.flash + ', message ' + seen.pill + ')');
  }
  // build the suggested pad with real taps
  await page.mouse.click(...tile(g.s.c, g.s.r)); await page.waitForTimeout(400);
  await page.click('#ring .rb[data-type="harpoon"]'); await page.waitForTimeout(500);
  await shot('n1-built');
  const tip = await page.evaluate(() => document.getElementById('bubble-t').textContent);
  check(/shells/.test(tip) && /Start/.test(tip), tag + ': after the first tower the tip says what to do next ("' + tip + '")');
  await page.mouse.click(...tile(g.s.c, g.s.r)); await page.waitForTimeout(500);
  // "on screen" is what can be seen: a tip that waits, hidden, for the panel to close is not on screen
  check(!(await page.evaluate(() => { const b = document.getElementById('bubble'), tp = document.getElementById('tp'); const seen = (e) => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.15 && e.getBoundingClientRect().width > 0; }; return document.body.classList.contains('bub') && seen(b) && seen(tp); })), tag + ': the tower panel and a tip are never on screen together');
  // nights 2-4: prep screens, idle wait
  for (const n of [2, 3, 4]) {
    await ctx.addInitScript(() => {});
    await page.evaluate((n) => { const d = LCS.data; d.tutorialDone = true; for (let k = 1; k < n; k++) LCS.data.campaign.won[k] = 3; LCS.save(); LCUI.startRun('night', n); }, n);
    await page.waitForTimeout(3500); await shot('n' + n + '-prep');
    if (n <= 3) {
      const w0 = await page.evaluate(() => App.G.wave);
      await page.waitForTimeout(12500);
      const st = await page.evaluate(() => ({ wave: App.G.wave, phase: App.G.phase }));
      check(st.wave === w0 && st.phase === 'prep', tag + ': Night ' + n + ' waits for the player (no wave in 12 s)');
    } else { // wave 1 is always a tap; after it clears the next wave counts down with a visible ring
      await page.evaluate(() => { LC.startWave(App.G); App.G.enemies.length = 0; App.G.queue.length = 0; });
      await page.waitForTimeout(2500);
      check(await page.evaluate(() => document.getElementById('b-next').classList.contains('cd')), tag + ': Night 4 shows a running countdown ring before the next wave');
      await shot('n4-ring');
    }
    // nothing built and nothing done: by now the build lights are up; a tower puts them away
    if (n === 4) await page.evaluate(() => { LCUI.startRun('night', 4); });
    await page.waitForTimeout(12000);
    const stuck = await page.evaluate(() => ({ towers: App.G.towers.length, light: LCR.lightLevel() }));
    check(!stuck.towers && stuck.light > 0.99, tag + ': Night ' + n + ' shows a player who builds nothing where to (lights ' + stuck.light.toFixed(2) + ')');
    await shot('n' + n + '-stuck');
    await page.evaluate(() => { for (let r = 3; r < LC.ROWS; r++) for (let c = 5; c < LC.COLS; c++) if (LC.place(App.G, 'harpoon', c, r)) return; });
    await page.keyboard.press('Shift'); // the build was made through the sim: this is the touch that goes with building
    await page.waitForTimeout(900);
    check((await page.evaluate(() => LCR.lightLevel())) < 0.05, tag + ': Night ' + n + ' puts the lights away once a tower is built');
    const lines = await page.evaluate(() => document.getElementById('bubble-t').textContent);
    console.log('     Night ' + n + ' tip on screen: "' + lines + '"');
  }
  check(errs.length === 0, tag + ': no page errors' + (errs.length ? ' (' + errs[0] + ')' : ''));
  await ctx.close();
}
// the retry after a loss is a first time too: until Night 1 is won, every try has the tip and its bright light
for (const [W, H] of SIZES.slice(0, 1)) {
  const tag = W + 'x' + H + ' retry';
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block' });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  const ready = async () => { await page.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 }); await page.waitForTimeout(800); };
  const guided = async (how) => {
    await page.waitForFunction(() => App.ui.suggest && !App.ui.overlayOpen && App.G.phase === 'prep' && App.G.wave === 0, null, { timeout: 9000 }).catch(() => {});
    const got = await page.evaluate(() => ({ night: App.G.night, spot: !!App.ui.suggest && App.ui.hint === 'build' && !App.ui.overlayOpen && App.G.phase === 'prep' && App.G.wave === 0, tip: document.getElementById('bubble').classList.contains('show') ? document.getElementById('bubble-t').textContent : '' }));
    check(got.night === 1 && got.spot && /build a Harpoon/.test(got.tip), tag + ': ' + how + ', Night 1 has its tip and bright light (' + JSON.stringify(got) + ')');
    await page.screenshot({ path: OUT + '/' + tag.replace(' ', '-') + '-' + how.replace(/[^a-z]+/g, '-') + '.png' });
  };
  const lose = async () => { await page.evaluate(() => { const G = App.G; G.enemies.length = 0; G.queue.length = 0; G.offer = null; G.wave = 3; G.lives = 0; G.phase = 'defeat'; G.rewound = true; LCUI.showResults(); }); await page.waitForSelector('#o-again'); await page.waitForTimeout(900); };
  await page.goto(URL_); await ready(); await guided('first try');
  await page.click('#b-pause'); await page.click('#o-rst'); await page.waitForTimeout(600);
  if (await page.$('#o-rst')) await page.click('#o-rst'); // "tap again"
  await guided('after a restart');
  await lose(); await page.click('#o-again'); await guided('after a loss, Try again');
  await lose(); await page.reload(); await ready(); await page.evaluate(() => LCUI.startRun('night', 1)); await guided('after a loss and a reload');
  await page.evaluate(() => { LCS.data.campaign.won[1] = 2; LCS.save(); LCUI.startRun('night', 1); }); await page.waitForTimeout(4000);
  check(!(await page.evaluate(() => App.G.tutorial || !!App.ui.suggest)), tag + ': once Night 1 is won, replaying it has no first tip');
  check(errs.length === 0, tag + ': no page errors' + (errs.length ? ' (' + errs[0] + ')' : ''));
  await ctx.close();
}
// off-script builds: a player who ignores the tip. Whatever the tip asks for, the player must be able to do it.
for (const [W, H] of SIZES.slice(0, 1)) {
  for (const count of [0, 1, 3]) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block' });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 }); await page.waitForTimeout(3500);
    await page.evaluate((count) => { const G = App.G; [[8, 6], [8, 5], [11, 5]].slice(0, count).forEach((q) => LC.place(G, 'harpoon', q[0], q[1])); LC.startWave(G); App.ui.speed = 4; }, count);
    for (let k = 0; k < 60; k++) { await page.waitForTimeout(1000); if ((await page.evaluate(() => App.G.phase)) !== 'wave') break; }
    await page.evaluate(() => { App.ui.speed = 1; }); await page.waitForTimeout(1500);
    const st = await page.evaluate(() => { const G = App.G; let need = null; G.towers.forEach((t) => { const c = LC.upgradeCost(G, t); if (c !== null && (need === null || c < need)) need = c; }); return { tip: document.getElementById('bubble').classList.contains('show') ? document.getElementById('bubble-t').textContent : '', shells: G.shells, need, phase: G.phase }; });
    const asksUpgrade = /Tap your tower to upgrade/.test(st.tip);
    check(!asksUpgrade || (st.need !== null && st.shells >= st.need), 'off-script, ' + count + ' tower(s) before wave 1: the tip never asks for an upgrade the player can\'t afford ("' + st.tip + '", ' + st.shells + ' shells, upgrade costs ' + st.need + ')');
    // and is told about upgrading at all: the wait-for-it line while short, the real tip the moment the shells are there.
    // A tip raised at the wrong moment is taken down at once but counts as said, so the player would never get it.
    if (count && st.phase === 'prep' && st.need !== null) {
      await page.evaluate(() => { const G = App.G; G.shells = 999; }); await page.waitForTimeout(600);
      const later = await page.evaluate(() => (document.getElementById('bubble').classList.contains('show') ? document.getElementById('bubble-t').textContent : ''));
      check(/upgrade/i.test(later), 'off-script, ' + count + ' tower(s): once the shells are there the upgrade tip shows (tip after wave 1 "' + st.tip + '", then "' + later + '")');
    }
    check(errs.length === 0, 'off-script, ' + count + ' tower(s): no page errors');
    await ctx.close();
  }
}
await browser.close();
console.log(fails ? fails + ' checks failed' : 'first-time pass: all checks passed');
process.exit(fails ? 1 : 0);
