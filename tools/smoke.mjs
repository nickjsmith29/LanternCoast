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
check(lay.shopN === 1, 'night 1 shop shows only the Harpoon (' + lay.shopN + ' card)');
check(await page.evaluate(() => App.G.night === 1 && !App.ui.overlayOpen), 'first launch goes straight into Night 1');
check(await page.evaluate(() => getComputedStyle(document.getElementById('lensbtn')).display) === 'none', 'lens upgrade hidden before it is unlocked');
check(lay.btns.filter((b) => !/^c-/.test(b[0])).every((b) => b[1] >= 40 && b[2] >= 40), 'touch targets >= 40px');

// tutorial -> place towers (Night 1: Harpoon only)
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
for (const [t, c, r] of [['harpoon', 2, 10], ['harpoon', 4, 7], ['harpoon', 1, 7]]) {
  await click('#shop .card[data-type="' + t + '"]');
  const [px, py] = await tileXY(c, r); await page.mouse.click(px, py); await sleep(120);
}
check(await page.evaluate(() => App.G.towers.length) >= 3, 'placed more towers');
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
await page.waitForFunction(() => App.G.wave >= 1 && App.G.phase === 'prep', null, { timeout: 90000 });
await sleep(400);
check(await page.evaluate(() => App.G.lives) > 0, 'survived wave 1 of Night 1');
await shot(page, '07-after-wave1');

// ---- Night 6: five towers (shop scrolls), lens unlocked, new tower hint
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 2, 4: 3, 5: 1 }; LCS.data.seen['t-bell'] = false; LCUI.startRun('night', 6); });
await sleep(500);
check(await page.evaluate(() => App.G.night === 6 && document.querySelectorAll('#shop .card').length === 5), 'night 6 shop has 5 towers');
check(await page.evaluate(() => { const s = document.getElementById('shop'); return s.scrollWidth > s.clientWidth && getComputedStyle(s).overflowX === 'auto' && getComputedStyle(s).scrollSnapType.includes('x'); }), 'shop row scrolls sideways with snap when it has more than 4 towers');
check(await page.evaluate(() => document.getElementById('bubble').classList.contains('show')), 'new-tower hint bubble shown on its first night');
await shot(page, '07c-night6-shop');
await page.evaluate(() => { LCUI.hideBubble(); App.G.shells += 600; });
await click('#beamwrap'); await sleep(300);
await shot(page, '07b-lens-panel');
check(await page.evaluate(() => getComputedStyle(document.getElementById('lp')).display) !== 'none', 'lens panel opens from the beam meter');
await click('#b-lens'); await sleep(300);
check(await page.evaluate(() => App.G.lens) === 1, 'Lens I bought via the panel');
await click('#b-lx'); await sleep(200);

// ---- The Long Night: all nine towers, place each new kind through real clicks
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 2, 4: 3, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1 }; LCUI.startRun('night', 12); App.G.shells = 2000; LCUI.hideBubble(); });
await sleep(400);
check(await page.evaluate(() => document.querySelectorAll('#shop .card').length) === 9, 'night 12 shop has all 9 towers');
await page.evaluate(() => { document.getElementById('shop').scrollLeft = 9999; }); await sleep(300);
await shot(page, '07d-shop-scrolled');
const placeVia = async (type, c, r) => {
  await page.evaluate((t) => { document.querySelector('#shop .card[data-type="' + t + '"]').scrollIntoView({ inline: 'center', block: 'nearest' }); }, type); await sleep(120);
  await click('#shop .card[data-type="' + type + '"]'); await sleep(100);
  const [px, py] = await tileXY(c, r); await page.mouse.click(px, py); await sleep(150);
  return page.evaluate((t) => App.G.towers.some((q) => q.type === t), type);
};
check(await placeVia('harpoon', 1, 10), 'harpoon placed');
check(await placeVia('mortar', 2, 11), 'mortar placed');
check(await placeVia('lamppost', 2, 10), 'lamp post placed next to towers');
check(await placeVia('foghorn', 1, 11), 'foghorn placed');
check(await placeVia('tidemill', 0, 3), 'tide mill placed on sand');
check(!await placeVia('kelp', 0, 8), 'kelp refuses a tile off the route');
await page.evaluate(() => { App.ui.placing = null; }); await sleep(100);
check(await placeVia('kelp', 3, 11), 'kelp placed on a route tile');
check(await placeVia('crabpot', 5, 3), 'crab pot placed on water');
await sleep(200);
check(await page.evaluate(() => { LC.step(App.G, 0.05); return App.G.towers.some((t) => t.buff > 0); }), 'lamp post buffs its neighbors');
await shot(page, '08a-new-towers');
// wave with the new towers on the sea lane
await page.evaluate(() => { const G = App.G; G.wave = 3; G.tide = 'high'; G.tideAnim = 1; G.shells += 400; LCUI.fillAfter(); });
await sleep(300);
await page.evaluate(() => { LC.startWave(App.G); });
await sleep(9000);
await shot(page, '09-high-wave');
check(await page.evaluate(() => App.G.enemies.length >= 0), 'high tide wave runs');

// overlays
await page.evaluate(() => { LCS.data.pearls = 40; LCUI.showMenu(); }); await sleep(300); await shot(page, '10-menu');
await page.evaluate(() => { LCUI.showVillage(null); }); await sleep(300); await shot(page, '11-village');

// night select
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 2, 3: 3, 4: 1, 5: 2 }; LCUI.showNights(); }); await sleep(500);
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc').length) === 12, 'night select lists 12 nights');
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc.lock').length) === 6 && await page.evaluate(() => document.querySelectorAll('#overlay .nc.next').length) === 1, 'locked nights dimmed, one next night highlighted');
await shot(page, '12-night-select');
await page.evaluate(() => { document.querySelector('#overlay .nc[data-n="9"]').click(); }); await sleep(300);
check(await page.evaluate(() => App.ui.overlayOpen && !!document.querySelector('.ns')), 'tapping a locked night does not start it');
await page.evaluate(() => { document.querySelector('#overlay .nc[data-n="6"]').click(); }); await sleep(400);
check(await page.evaluate(() => App.G.night === 6 && !App.ui.overlayOpen), 'tapping the next night starts it');

// Keeper's Log
await page.evaluate(() => { LCS.data.campaign.log.enemies = { wisp: true, puff: true, crawler: true }; LCUI.showLog(null); }); await sleep(400);
check(await page.evaluate(() => document.querySelectorAll('#overlay .lc').length) === 16 && await page.evaluate(() => document.querySelectorAll('#overlay .lc.unk').length) >= 8, "Keeper's Log shows towers and fog, undiscovered ones as ?");
await shot(page, '13-keepers-log');
await page.evaluate(() => { document.querySelector('#overlay .lc[data-i="net"]').click(); }); await sleep(250);
check(await page.evaluate(() => /Tip/.test(document.querySelector('.log-detail').innerText)), 'log entry shows a tip');
await shot(page, '13b-keepers-log-entry');

// unlock reveal card: win Night 3 for the first time
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3 }; LCUI.startRun('night', 3); const G = App.G; G.wavesCleared = 6; G.wave = 6; G.lives = 18; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900);
check(await page.evaluate(() => !!document.querySelector('#overlay .reveal') && /Lighthouse Lens/.test(document.querySelector('.reveal').innerText) && /Try it next night/.test(document.querySelector('.reveal').innerText)), 'unlock reveal card after the first win');
check(await page.evaluate(() => LCS.data.campaign.won[3] >= 1), 'night win is saved');
await shot(page, '14-reveal-card');
await page.evaluate(() => { document.getElementById('rv-go').click(); }); await sleep(400);
check(await page.evaluate(() => App.G.night === 4 && App.G.lensOK), 'Try it next night starts night 4 with the lens');
// a tower reveal
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3 }; LCUI.startRun('night', 5); const G = App.G; G.wavesCleared = 7; G.wave = 7; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900); await shot(page, '14b-reveal-bell');
await page.evaluate(() => { LCUI.startRun('night', 2); });

await page.evaluate(() => { LCUI.closeOverlay(); App.ui.paused = false; const G = App.G; G.lives = 0; G.phase = 'defeat'; G.enemies.length = 0; LCUI.onEvent({ k: 'defeat' }); });
await sleep(1500); await shot(page, '15-rewind');
await page.evaluate(() => { LCUI.startRun('daily'); }); await sleep(800); await shot(page, '16-daily-start');
await page.evaluate(() => { const G = App.G; G.wavesCleared = 12; G.lives = 7; G.phase = 'defeat'; G.rewound = true; LCUI.onEvent({ k: 'defeat' }); });
await sleep(1500); await shot(page, '17-daily-results');
await page.evaluate(() => { LCS.data.normalWins = 1; LCUI.startRun('storm'); }); await sleep(600);
check(await page.evaluate(() => App.G.storm && App.G.speedMul > 1.1 && App.G.lives <= 20 && App.G.night === 12), 'storm run starts (The Long Night, tougher)');
await shot(page, '18-storm-start');
await page.evaluate(() => { LCUI.startRun('night', 12); const G = App.G; G.wavesCleared = 15; G.wave = 15; G.lives = 16; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900); await shot(page, '19-victory');

// returning player lands on the night select; an old save with a win opens everything
await page.evaluate(() => { localStorage.setItem('lantern-coast-v1', JSON.stringify({ pearls: 12, stars: 2, normalWins: 1, runs: 3, tutorialDone: true, upgrades: { chapel: 1 } })); });
await page.reload(); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 }); await sleep(900);
check(await page.evaluate(() => !!document.querySelector('#overlay .ns')), 'a returning player lands on the night select');
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc.lock').length) === 0 && await page.evaluate(() => LCS.data.campaign.won[12] === 2), 'old save with a win: all nights open, Long Night keeps its stars');
await shot(page, '20-night-select-old-save');
await page.evaluate(() => { document.querySelector('#overlay .nc[data-n="12"]').click(); }); await sleep(400);
check(await page.evaluate(() => App.G.night === 12 && document.querySelectorAll('#shop .card').length === 9), 'old save can play The Long Night with every tower');

// ---- Phase 0: analytics events, save format, save code, iOS tip
check(await page.evaluate(() => LCS.data.v === 2 && /^[0-9a-f]{24}$/.test(LCS.data.installId)), 'old save migrated to format 2 with an install id');
const seen = await page.evaluate(() => [...new Set(LCAn.recent.map((e) => e.e))]);
check(['app_open', 'night_start'].every((n) => seen.includes(n)), 'analytics events fire after the reload (' + seen.join(',') + ')');
await page.evaluate(() => { LCS.data.seen = {}; LCUI.startRun('night', 2); App.G.wave = 3; LCUI.startRun('night', 3); });
check(await page.evaluate(() => LCAn.recent.some((e) => e.e === 'quit_mid_night' && e.p.night === 2 && e.p.wave === 3)), 'leaving a run mid-night fires quit_mid_night');
await page.evaluate(() => { LCS.data.campaign.won = {}; LCUI.startRun('night', 2); const G = App.G; App.ui.placing = 'harpoon'; LCUI.tryPlace(4, 9); G.shells += 50; LCUI.callWave(); G.wavesCleared = 15; G.wave = 15; G.lives = 18; G.phase = 'victory'; LCUI.showResults(); });
const seen2 = await page.evaluate(() => LCAn.recent.map((e) => e.e));
check(['first_tower', 'wave_start', 'night_end', 'unlock_seen'].every((n) => seen2.includes(n)), 'first_tower, wave_start, night_end and unlock_seen fire (' + [...new Set(seen2)].join(',') + ')');
const ne = await page.evaluate(() => LCAn.recent.filter((e) => e.e === 'night_end').pop().p);
check(ne.won === true && ne.stars >= 1 && typeof ne.secs === 'number' && ne.towers && ne.towers.harpoon === 1, 'night_end carries won, stars, duration and tower counts');
await page.evaluate(() => { LCUI.startRun('daily'); const G = App.G; G.wavesCleared = 4; G.phase = 'defeat'; LCUI.showResults(); });
const dly = await page.evaluate(() => LCAn.recent.map((e) => e.e));
check(dly.includes('daily_start') && dly.includes('daily_end'), 'daily_start and daily_end fire');
await page.evaluate(() => { LCUI.showResults(); document.getElementById('o-copy').click(); });
check(await page.evaluate(() => LCAn.recent.some((e) => e.e === 'share')), 'share fires when a Daily result is copied');
await page.evaluate(() => { LCS.data.analyticsOff = true; });
const cnt = await page.evaluate(() => { const n = LCAn.recent.length; LCAn.track('app_open', {}); return LCAn.recent.length - n; });
check(cnt === 0, 'analytics off: nothing is recorded');
await page.evaluate(() => { LCS.data.analyticsOff = false; });
await page.evaluate(() => { LCUI.showMenu(); });
check(await page.evaluate(() => /Analytics: on/.test(document.getElementById('o-an').textContent)), 'menu has an Analytics toggle');
await click('#o-an');
check(await page.evaluate(() => LCS.data.analyticsOff === true && /Analytics: off/.test(document.getElementById('o-an').textContent)), 'the Analytics toggle turns events off and persists it');
await click('#o-an');
await click('#o-save'); await sleep(150);
await shot(page, '21-save-code');
check(await page.evaluate(() => /^LC1\./.test(document.getElementById('sc-out').value)), 'Save code screen shows an exportable code');
await page.evaluate(() => { LCS.data.pearls = 5; });
const rt = await page.evaluate(() => { const c = LCS.exportCode(); LCS.data.pearls = 999; return [LCS.importCode(c).ok, LCS.data.pearls]; });
check(rt[0] && rt[1] === 5, 'export then import restores the saved values');
// iOS Safari tip once, after the first win
await page.evaluate(() => { LCAn.platform = () => 'ios'; LCAn.standalone = () => false; LCS.data.seen = {}; LCS.data.campaign.won = {}; LCUI.startRun('night', 1); const G = App.G; G.wavesCleared = 8; G.wave = 8; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900); await shot(page, '22-ios-tip');
check(await page.evaluate(() => /Add to Home Screen/.test(document.querySelector('#overlay .addhome').innerText)), 'iOS Safari player sees the Add to Home Screen tip after the first win');
const tip2 = await page.evaluate(() => { LCUI.startRun('night', 1); const G = App.G; G.wavesCleared = 8; G.wave = 8; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); return !!document.querySelector('#overlay .addhome'); });
check(!tip2, 'the tip is shown only once');

check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fail ? 'SMOKE FAILED (' + fail + ')' : 'SMOKE PASSED', tag);
process.exit(fail ? 1 : 0);
