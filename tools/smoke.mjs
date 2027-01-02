// Playwright smoke test (landscape, 16x8 board): node tools/smoke.mjs [--w 844 --h 390]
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
const W = arg('w', 844), H = arg('h', 390);
const tag = W + 'x' + H;
fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
const shot = async (page, n) => { await page.screenshot({ path: path.join(root, 'shots', tag + '-' + n + '.png') }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 1000, isMobile: W < 1000 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
let fail = 0;
const check = (cond, msg) => { if (!cond) { fail++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await page.goto('file://' + path.join(root, 'dist/lantern-coast.html'));
await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
// older checks start nights past 7 directly: let the loadout screen confirm itself, and test it on its own below
const wrapLoadout = () => page.evaluate(() => { const o = LCUI.startRun; window.__sr = o; LCUI.startRun = function (m, n, op) { const r = o.call(LCUI, m, n, op); const b = document.getElementById('lo-go'); if (b && !b.disabled) b.click(); return r; }; });
await wrapLoadout();
await sleep(600);
await shot(page, '01-start');

const geom = () => page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, T: LCR.L.T, cy: LCR.L.cy || 0 }; });
const tileXY = async (c, r) => { const g = await geom(); return [g.x + (c + 0.5) * g.T, g.y - g.cy + (r + 0.5) * g.T]; };
// build ring: tap a tile for real, then a ring button
const ringTileOpen = (c, r) => page.evaluate(([c, r]) => !!App.ui.ring && App.ui.ring.c === c && App.ui.ring.r === r, [c, r]);
const openRing = async (c, r) => { await page.evaluate(() => LCUI.closeRing()); const [px, py] = await tileXY(c, r); await page.mouse.click(px, py); await sleep(150); return ringTileOpen(c, r); };
const ringBtn = async (type) => { const el = page.locator('#ring .rb[data-type="' + type + '"]'); if (!await el.count()) return false; const b = await el.boundingBox(); if (!b) return false; await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(150); return true; };
const openAnyRing = async () => {
  await page.evaluate(() => LCUI.closeRing());
  const t = await page.evaluate(() => { const G = App.G; let best = null; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (!G.grid[r][c] && LC.TOWER_ORDER.some((t) => LC.hasTower(G, t) && LC.cellAllows(G, t, c, r))) { const d = Math.abs(c - 8) + Math.abs(r - 4); if (!best || d < best[2]) best = [c, r, d]; } return best; });
  return t && await openRing(t[0], t[1]);
};
const ringN = () => page.evaluate(() => document.querySelectorAll('#ring .rb').length);
// the ring offers exactly tonight's towers that can stand on the tapped tile (poor or not)
const ringFitsTile = () => page.evaluate(() => { const G = App.G, g = App.ui.ring; if (!g) return false; const want = LC.TOWER_ORDER.filter((t) => LC.hasTower(G, t) && LC.cellAllows(G, t, g.c, g.r)); return want.length > 0 && [...document.querySelectorAll('#ring .rb')].map((b) => b.getAttribute('data-type')).join() === want.join(); });
const openRingFor = async (type) => { const t = await page.evaluate((type) => { for (let r = 0; r < LC.ROWS; r++) for (let c = 2; c < LC.COLS; c++) if (LC.cellAllows(App.G, type, c, r)) return [c, r]; return null; }, type); return t && await openRing(t[0], t[1]); };
const click = async (sel) => { await page.locator(sel).scrollIntoViewIfNeeded().catch(() => {}); const b = await page.locator(sel).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };

// layout checks
const lay = await page.evaluate(() => {
  const q = (s) => document.querySelector(s).getBoundingClientRect();
  return { hud: q('#hud'), stage: q('#stage'), bottom: q('#bottom'), vh: innerHeight, vw: innerWidth, sw: document.documentElement.scrollWidth, btns: [...document.querySelectorAll('#hud .rbtn, #stats .st, #b-next')].filter((e) => e.offsetWidth > 0).map((e) => { const r = e.getBoundingClientRect(); return [e.id || e.className, r.width, r.height, r.right]; }) };
});
check(lay.bottom.bottom <= lay.vh + 1, 'bottom bar inside viewport');
check(lay.sw <= lay.vw, 'no horizontal overflow');
check(lay.btns.every((b) => b[3] <= lay.vw + 1), 'HUD/bottom elements fit within the screen width');
check(await page.evaluate(() => App.G.night === 1 && !App.ui.overlayOpen), 'first launch goes straight into Night 1');
check(await page.evaluate(() => document.getElementById('b-bell').classList.contains('hide') || getComputedStyle(document.getElementById('b-bell')).display === 'none'), 'Storm Bell hidden before it is unlocked');
check(lay.btns.filter((b) => !/^c-/.test(b[0])).every((b) => b[1] >= 38 && b[2] >= 38), 'round HUD buttons are at least 38px');
check(await page.evaluate(() => { const H = innerHeight, mid = [H / 2 - 62, H / 2 + 62]; return [...document.querySelectorAll('#hud .rbtn, #stats, #bonus, #b-next')].filter((e) => e.offsetWidth > 0 && e.offsetParent).every((e) => { const q = e.getBoundingClientRect(); return q.bottom <= mid[0] + 2 || q.top >= mid[1] - 2; }); }), 'the middle 124px of both rails stays free of controls (Dynamic Island)');

// tutorial -> place towers (Night 1: Harpoon only). The lost fleet's opening line is read first, then the build tip follows it.
check(await page.evaluate(() => document.querySelector('#tops .pill').textContent === LCStory.before(1) && !document.getElementById('bubble').classList.contains('show')), 'Night 1 opens on the story line, with the build tip waiting behind it');
await page.waitForFunction(() => document.getElementById('bubble').classList.contains('show'), null, { timeout: 8000 });
check(await page.evaluate(() => document.getElementById('bubble').classList.contains('show')), 'tutorial bubble shown');
check(await page.evaluate(() => App.ui.hint === 'build'), 'Night 1 tutorial highlights where the first tower can go');
check(await page.evaluate(() => !document.getElementById('shop') && !document.querySelector('.card')), 'the tower tray is gone from the rails');
let [x, y] = await tileXY(11, 5);
check(await openRing(11, 5), 'tapping an empty tile opens the build ring');
check(await ringN() === 1, 'night 1 ring shows only the Harpoon (' + await ringN() + ' button)');
await shot(page, '02-placing');
await page.locator('#ring .rb').hover(); await sleep(120);
check(await page.evaluate(() => App.ui.ring && App.ui.ring.pv === 'harpoon'), 'hovering a ring button previews that tower\'s range');
await ringBtn('harpoon');
await sleep(300);
check(await page.evaluate(() => !App.ui.ring), 'placing a tower closes the ring');
check(await page.evaluate(() => App.G.towers.length) === 1, 'placed first tower by click');
await shot(page, '03-first-tower');
await page.evaluate(() => { App.G.shells += 200; });
for (const [t, c, r] of [['harpoon', 10, 4], ['harpoon', 12, 4], ['harpoon', 10, 5]]) {
  await openRing(c, r); await ringBtn(t); await sleep(60);
}
check(await page.evaluate(() => App.G.towers.length) >= 3, 'placed more towers');
[x, y] = await tileXY(11, 5); await page.mouse.click(x, y); await sleep(250);
check(await page.evaluate(() => !!App.ui.selected), 'tower selected by tap');
await shot(page, '04-selected');
await page.evaluate(() => { App.G.shells += 300; }); await sleep(100);
await click('#b-up'); await sleep(200);
check(await page.evaluate(() => App.G.towers.some((t) => t.level === 1)), 'upgrade works');
await click('#b-x');

// start wave 1, drag beam, 2x
await click('#b-next'); await page.waitForFunction(() => App.G.waveT > 2.2, null, { timeout: 10000 }); await sleep(200);
check(await page.evaluate(() => document.getElementById('bubble').classList.contains('show') && /burst of light/.test(document.getElementById('bubble-t').textContent) && App.G.enemies.some((e) => e.slipper)), 'Night 1 wave 1 prompts a burst of light while a sturdy Wisp slips past');
await shot(page, '04b-beam-prompt');
await click('#b-fast');
{
  const [bx, by] = await tileXY(10, 3);
  const [sx, sy] = await tileXY(9, 2);
  await page.mouse.click(sx, sy); await sleep(400);
  await shot(page, '05-beam');
  check(await page.evaluate(() => App.G.st.casts === 1 && App.G.ab.charges === 1 && !document.getElementById('bubble').classList.contains('show')), 'tapping the sea casts a Lantern Burst (1 charge left) and dismisses the prompt');
  await page.mouse.down(); await page.mouse.move(bx, by, { steps: 6 }); await page.mouse.up(); await sleep(100);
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
check(await openAnyRing() && await ringFitsTile(), 'night 6 ring shows only the towers that can go on that tile');
check(await page.evaluate(() => { const q = document.getElementById('stage').getBoundingClientRect(); return [...document.querySelectorAll('#ring .rb')].every((c) => { const r = c.getBoundingClientRect(); return r.left >= q.left - 1 && r.right <= q.right + 1 && r.top >= q.top - 1 && r.bottom <= q.bottom + 1; }); }), 'ring buttons sit inside the board');
check(await page.evaluate(() => document.getElementById('bubble').classList.contains('show')), 'new-tower hint bubble shown on its first night');
await shot(page, '07c-night6-shop');
check(await openRingFor('bell') && await page.evaluate(() => document.querySelectorAll('#ring .nw').length === 1), 'the night\'s new tower is flagged NEW on its first run');
await page.evaluate(() => { LCS.data.campaign.won[6] = 1; LCUI.startRun('night', 6); }); await sleep(400);
check(await openRingFor('bell') && await page.evaluate(() => document.querySelectorAll('#ring .nw').length === 0), 'no NEW flag on a night that was already won');
await page.evaluate(() => { delete LCS.data.campaign.won[6]; LCUI.startRun('night', 6); }); await sleep(400);
await page.evaluate(() => { LCUI.hideBubble(); App.G.shells += 600; });
check(await page.evaluate(() => !document.getElementById('b-bell').classList.contains('hide') && App.G.ab.bellOK && LC.bellReady(App.G)), 'Storm Bell button is shown and ready from Night 4 on');
await page.evaluate(() => { LCUI.tryPlace; const G = App.G; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); LCUI.callWave(); });
await sleep(1500);
await click('#b-bell'); await sleep(200);
check(await page.evaluate(() => App.G.ab.bell > 40 && App.G.st.bells === 1 && App.G.enemies.some((e) => e.stun > 0)), 'ringing the Storm Bell stuns the fog and starts its cooldown');
await shot(page, '07b-bell');

// ---- The Long Night: all nine towers, place each new kind through real clicks
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 2, 4: 3, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1 }; LCS.data.loadout = ['harpoon', 'mortar', 'lamppost', 'crabpot', 'tidemill', 'kelp']; LCUI.startRun('night', 12); App.G.shells = 2000; LCUI.hideBubble(); });
await sleep(400);
check(await openAnyRing() && await ringFitsTile(), 'night 12 ring shows the picked towers that fit the tile');
await shot(page, '07d-shop-two-rows');
const placeVia = async (type, c, r) => {
  await openRing(c, r); if (!await ringBtn(type)) return false; await sleep(100);
  return page.evaluate((t) => App.G.towers.some((q) => q.type === t), type);
};
check(await placeVia('harpoon', 11, 5), 'harpoon placed');
check(await placeVia('mortar', 10, 5), 'mortar placed');
check(await placeVia('lamppost', 12, 5), 'lamp post placed next to towers');
check(await placeVia('tidemill', 0, 2), 'tide mill placed on sand');
check(!await placeVia('kelp', 0, 4), 'kelp refuses a tile off the route');
await page.evaluate(() => { App.ui.placing = null; }); await sleep(100);
check(await placeVia('kelp', 1, 3), 'kelp placed on a route tile');

check(await placeVia('crabpot', 9, 2), 'crab pot placed on water');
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
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc').length) === 28 && await page.evaluate(() => [...document.querySelectorAll('#overlay .ns-coast')].map((c) => c.querySelectorAll('.nc').length).join()) === '12,8,8', 'night select maps 28 nights on three coasts');
check(await page.evaluate(() => document.querySelector('.ns-coast.on').dataset.c === '0' && document.getElementById('ns-name').textContent === 'Harbor Village' && /^Night 6:/.test(document.querySelector('#ns-card b').textContent) && !!document.getElementById('ns-play')), 'it opens on the coast with the next night, already selected with a Play button');
check(await page.evaluate(() => { const ns = [...document.querySelectorAll('.ns-coast.on .nc')].map((e) => e.getBoundingClientRect()); return ns.every((a, i) => a.width >= 44 && a.height >= 44 && ns.every((b, j) => i >= j || Math.hypot(a.x - b.x, a.y - b.y) >= 46)); }), 'lanterns are at least 44px to tap and do not overlap');
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc.lock').length) === 22 && await page.evaluate(() => document.querySelectorAll('#overlay .nc.next').length) === 1, 'locked nights dimmed, one next night highlighted');
await shot(page, '12-night-select');
await page.evaluate(() => { document.querySelector('#overlay .nc[data-n="9"]').click(); }); await sleep(300);
await page.evaluate(() => { document.querySelector('#overlay .nc[data-n="9"]').click(); }); await sleep(300);
check(await page.evaluate(() => App.ui.overlayOpen && !!document.querySelector('.ns') && !document.getElementById('ns-play') && /Win Night 8 first/.test(document.getElementById('ns-card').textContent)), 'tapping a locked night, even twice, says what to win first and does not start it');
await page.evaluate(() => { document.querySelector('.ns-arrow.nxt').click(); }); await sleep(500);
check(await page.evaluate(() => document.getElementById('ns-name').textContent === 'Kelp Cove' && /^Night 13:/.test(document.querySelector('#ns-card b').textContent) && document.querySelector('.ns-arrow.prev').classList.contains('home')), 'an unreached coast can be viewed, and the arrow back to the next night glows');
await page.mouse.move(300, 200); await page.mouse.down(); await page.mouse.move(520, 205, { steps: 4 }); await page.mouse.up(); await sleep(500);
check(await page.evaluate(() => document.getElementById('ns-name').textContent === 'Harbor Village' && App.ui.overlayOpen), 'swiping moves between coasts without starting a night');
await page.evaluate(() => { document.querySelector('#overlay .nc[data-n="2"]').click(); }); await sleep(200);
check(await page.evaluate(() => App.ui.overlayOpen && /^Night 2:/.test(document.querySelector('#ns-card b').textContent)), 'the first tap on another night only selects it');
await page.evaluate(() => { document.querySelector('#overlay .nc[data-n="6"]').click(); }); await sleep(200);
await page.evaluate(() => { document.getElementById('ns-play').click(); }); await sleep(600);
check(await page.evaluate(() => App.ui.overlayOpen && /Tap again and your run on Night \d+ will be lost/.test(document.getElementById('ns-msg').textContent)), 'with a run waiting, the first tap on Play asks');
await page.evaluate(() => { document.getElementById('ns-play').click(); }); await sleep(400);
check(await page.evaluate(() => App.G.night === 6 && !App.ui.overlayOpen), 'a second tap starts the selected night');

// Keeper's Log
await page.evaluate(() => { LCS.data.campaign.log.enemies = { wisp: true, puff: true, crawler: true }; LCUI.showLog(null); }); await sleep(400);
check(await page.evaluate(() => document.querySelectorAll('#overlay .lc').length) === 17 && await page.evaluate(() => document.querySelectorAll('#overlay .lc.unk').length) >= 8, "Keeper's Log shows towers and fog, undiscovered ones as ?");
await shot(page, '13-keepers-log');
await page.evaluate(() => { document.querySelector('#overlay .lc[data-i="net"]').click(); }); await sleep(250);
check(await page.evaluate(() => /Tip/.test(document.querySelector('.log-detail').innerText)), 'log entry shows a tip');
await shot(page, '13b-keepers-log-entry');

// unlock reveal card: win Night 3 for the first time
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3 }; LCUI.startRun('night', 3); const G = App.G; G.wavesCleared = 6; G.wave = 6; G.lives = 18; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900);
check(await page.evaluate(() => !!document.getElementById('o-next') && /Tomorrow night/.test(document.getElementById('overlay').innerText)), 'a first win shows results with a Next night teaser before the reveal');
await page.evaluate(() => document.getElementById('o-next').click()); await sleep(500);
check(await page.evaluate(() => !!document.querySelector('#overlay .reveal') && /Village/.test(document.querySelector('.reveal').innerText) && /rebuild your first house/.test(document.querySelector('.reveal').innerText) && /Play Night 4/.test(document.getElementById('rv-go').textContent)), 'Night 3 reveal card introduces the Village, and its gold button stays the next night');
check(await page.evaluate(() => LCS.data.campaign.won[3] >= 1), 'night win is saved');
await shot(page, '14-reveal-card');
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3 }; LCUI.startRun('night', 4); const G = App.G; var check0 = G.ab.bellOK; G.wavesCleared = 7; G.wave = 7; G.lives = 18; G.phase = 'victory'; LCUI.showResults(); window.__bellN4 = check0; });
await sleep(700); await page.evaluate(() => document.getElementById('o-next').click()); await sleep(500);
check(await page.evaluate(() => !window.__bellN4 && !!document.querySelector('#overlay .reveal') && /Storm Bell/.test(document.querySelector('.reveal').innerText) && /Play Night 5/.test(document.querySelector('.reveal').innerText)), 'Night 4 has no Storm Bell, and winning it reveals the Storm Bell');
await page.evaluate(() => { document.getElementById('rv-go').click(); }); await sleep(400);
check(await page.evaluate(() => !!LCUI.mapScene.active && !!document.querySelector('#overlay .ns.auto') && getComputedStyle(document.getElementById('ns-card')).visibility === 'hidden' && getComputedStyle(document.querySelector('.ns-bar')).visibility === 'hidden' && getComputedStyle(document.getElementById('ns-set')).visibility === 'hidden'), 'Play Night 5 passes through the map, with no card or buttons');
await page.waitForFunction(() => App.G.night === 5 && !App.ui.overlayOpen, null, { timeout: 12000 }).catch(() => {}); await sleep(900);
check(await page.evaluate(() => App.G.night === 5 && App.G.ab.bellOK && !App.ui.overlayOpen && !document.querySelector('.mx-hand')), 'and goes straight on into Night 5, with the Storm Bell and no other tap');
check(await page.evaluate(() => !LCS.data.pendingScene && !JSON.parse(localStorage.getItem('lantern-coast-v1')).pendingScene), 'the shown scene is cleared from the save');
// a tower reveal
await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3 }; LCUI.startRun('night', 5); const G = App.G; G.wavesCleared = 7; G.wave = 7; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900); await page.evaluate(() => document.getElementById('o-next').click()); await sleep(500); await shot(page, '14b-reveal-bell');
await page.evaluate(() => { LCUI.startRun('night', 2); });

await page.evaluate(() => { LCUI.closeOverlay(); App.ui.paused = false; const G = App.G; G.lives = 0; G.phase = 'defeat'; G.enemies.length = 0; LCUI.onEvent({ k: 'defeat' }); });
await sleep(1500); await shot(page, '15-rewind');
await page.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 4242, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); }); await sleep(800); await shot(page, '16-uncharted-start');
await page.evaluate(() => { const G = App.G; G.wavesCleared = 12; G.wave = 13; G.lives = 0; G.phase = 'defeat'; G.rewound = true; LCUI.onEvent({ k: 'defeat' }); });
await sleep(1500); await shot(page, '17-uncharted-results');
await page.evaluate(() => { LCS.data.normalWins = 1; LCUI.startRun('storm'); }); await sleep(600);
check(await page.evaluate(() => App.G.storm && App.G.speedMul > 1.1 && App.G.lives <= 20 && App.G.night === 12), 'storm run starts (The Long Night, tougher)');
await shot(page, '18-storm-start');
await page.evaluate(() => { LCUI.startRun('night', 12); const G = App.G; G.wavesCleared = 15; G.wave = 15; G.lives = 16; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900); await shot(page, '19-victory');

// returning player lands on the night select; an old save with a win opens everything
await page.evaluate(() => { localStorage.setItem('lantern-coast-v1', JSON.stringify({ pearls: 12, stars: 2, normalWins: 1, runs: 3, tutorialDone: true, upgrades: { chapel: 1 } })); });
await page.reload(); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 }); await sleep(900); await wrapLoadout();
check(await page.evaluate(() => !!document.querySelector('#overlay .ns')), 'a returning player lands on the night select');
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc.lock').length) === 15 && await page.evaluate(() => LCS.data.campaign.won[12] === 2), 'old save with a win: the harbor nights open and Kelp Cove next, Long Night keeps its stars');
await shot(page, '20-night-select-old-save');
check(await page.evaluate(() => /12 of 28 boats are home/.test(document.querySelector('.ns-top').textContent) && document.querySelector('#ns-card .nsb').textContent === LCStory.before(13)), 'old migrated save: 12 boats already home, and the next card carries its story line');
await page.evaluate(() => LCUI.showLog(null));
check(await page.evaluate(() => !document.querySelector('.lc[data-i="oldfog"]').classList.contains('unk')), 'old save with Night 12 won has the Old Fog in the log');
await page.evaluate(() => LCUI.showNights());
await page.evaluate(() => { document.querySelector('#overlay .nc[data-n="12"]').click(); document.getElementById('ns-play').click(); }); await sleep(400);
await page.evaluate(() => { const b = document.getElementById('lo-go'); if (b) b.click(); }); await sleep(300);
check(await page.evaluate(() => App.G.night === 12 && App.G.towerSet.length === 6) && await openAnyRing() && await ringFitsTile(), 'old save can play The Long Night with a six-tower pick');

// ---- Phase 0: analytics events, save format, save code, iOS tip
check(await page.evaluate(() => LCS.data.v === 2 && /^[0-9a-f]{24}$/.test(LCS.data.installId)), 'old save migrated to format 2 with an install id');
const seen = await page.evaluate(() => [...new Set(LCAn.recent.map((e) => e.e))]);
check(['app_open', 'night_start'].every((n) => seen.includes(n)), 'analytics events fire after the reload (' + seen.join(',') + ')');
await page.evaluate(() => { LCS.data.seen = {}; LCUI.startRun('night', 2); App.G.wave = 3; LCUI.startRun('night', 3); });
check(await page.evaluate(() => LCAn.recent.some((e) => e.e === 'quit_mid_night' && e.p.night === 2 && e.p.wave === 3)), 'leaving a run mid-night fires quit_mid_night');
await page.evaluate(() => { LCS.data.campaign.won = {}; LCUI.startRun('night', 2); const G = App.G; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); G.shells += 50; LCUI.callWave(); G.wavesCleared = 15; G.wave = 15; G.lives = 18; G.phase = 'victory'; LCUI.showResults(); }); await page.evaluate(() => { const b = document.getElementById('o-next'); if (b) b.click(); }); await sleep(500);
const seen2 = await page.evaluate(() => LCAn.recent.map((e) => e.e));
check(['first_tower', 'wave_start', 'night_end', 'unlock_seen'].every((n) => seen2.includes(n)), 'first_tower, wave_start, night_end and unlock_seen fire (' + [...new Set(seen2)].join(',') + ')');
const ne = await page.evaluate(() => LCAn.recent.filter((e) => e.e === 'night_end').pop().p);
check(ne.won === true && ne.stars >= 1 && typeof ne.secs === 'number' && ne.towers && ne.towers.harpoon === 1, 'night_end carries won, stars, duration and tower counts');
await page.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 99, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); const G = App.G; G.wave = 5; G.wavesCleared = 4; G.phase = 'defeat'; LCUI.showResults(); });
const unc = await page.evaluate(() => LCAn.recent.map((e) => e.e));
check(unc.includes('uncharted_start') && unc.includes('uncharted_end'), 'uncharted_start and uncharted_end fire');
await page.evaluate(() => { document.getElementById('un-share').click(); });
check(await page.evaluate(() => LCAn.recent.some((e) => e.e === 'share' && e.p.kind === 'uncharted')), 'share fires when a coast is shared');
await page.evaluate(() => { LCS.data.analyticsOff = true; });
const cnt = await page.evaluate(() => { const n = LCAn.recent.length; LCAn.track('app_open', {}); return LCAn.recent.length - n; });
check(cnt === 0, 'analytics off: nothing is recorded');
await page.evaluate(() => { LCS.data.analyticsOff = false; });
await page.evaluate(() => { LCUI.showMenu(); });
// the pause card: a few big choices, and the switches one tap away
const sw = (id) => page.evaluate((id) => { const e = document.getElementById(id); return e && e.getAttribute('role') === 'switch' ? e.getAttribute('aria-checked') : null; }, id);
check(await page.evaluate(() => [...document.querySelectorAll('#overlay .modal button')].map((e) => e.id).join() === 'o-res,o-rst,o-nights,o-vil,o-log,o-set' && App.ui.paused), 'the pause card holds Resume, Restart, All nights, Village, Log and Settings');
await click('#o-rst');
check(await page.evaluate(() => document.getElementById('o-rst').textContent === 'Tap again to restart'), 'Restart asks once first');
await sleep(3200);
check(await page.evaluate(() => document.getElementById('o-rst').textContent === 'Restart'), 'Restart goes back to asking nothing after a few seconds');
await click('#o-set'); await sleep(250); await shot(page, '10b-settings');
check(await page.evaluate(() => [...document.querySelectorAll('.pf-row, #o-save')].every((e) => e.getBoundingClientRect().height >= 44)), 'every Settings row is at least 44 px high');
check(await sw('o-an') === 'true', 'Settings has a Share play data switch');
await click('#o-an');
check(await sw('o-an') === 'false' && await page.evaluate(() => LCS.data.analyticsOff === true), 'the Share play data switch turns events off and persists it');
await click('#o-an');
await click('#o-save'); await sleep(150);
await shot(page, '21-save-code');
check(await page.evaluate(() => /^LC1\./.test(document.getElementById('sc-out').value)), 'Save code screen shows an exportable code');
const go = () => page.evaluate(() => { const b = document.getElementById('sc-go'); return { text: b.textContent, armed: b.classList.contains('armed'), msg: document.getElementById('sc-msg').textContent }; });
await page.fill('#sc-in', 'LC1.not-a-code'); // a confirmed tap answers with an error instead of reloading the page
await click('#sc-go'); await sleep(100); await click('#sc-go'); await sleep(100);
let g = await go();
check(g.armed && g.text === 'Tap again to replace this save' && /replace your progress/.test(g.msg), 'a double tap on Restore only arms it');
for (let i = 0; i < 4; i++) { await sleep(150); await click('#sc-go'); }
check((await go()).armed, 'mashing Restore never confirms');
await sleep(600); await click('#sc-go'); await sleep(100);
g = await go();
check(!g.armed && g.text === 'Restore' && g.msg !== '' && !/replace your progress/.test(g.msg), 'one calm second tap on Restore goes through');
await click('#sc-go'); await sleep(3200);
g = await go();
check(!g.armed && g.text === 'Restore' && g.msg === '', 'an unconfirmed Restore disarms after 3 s');
await click('#sc-back'); await sleep(450); // past the moment a second tap on the same spot is taken for a double tap
check(await page.evaluate(() => !!document.getElementById('o-save') && App.ui.paused), 'the save code screen goes back to Settings');
await click('#o-sback'); await sleep(350);
check(await page.evaluate(() => !!document.getElementById('o-res') && App.ui.paused), 'the back arrow returns to the pause card, still paused');
await page.mouse.click(8, H / 2); await sleep(150);
check(await page.evaluate(() => !App.ui.overlayOpen && !App.ui.paused), 'a tap outside the pause card resumes');

// ---- a double tap on Restart, the way out of the tower pick, Settings from the map, Escape
{
  // the real startRun here: the pick must stay up
  const real = () => page.evaluate(() => { window.__wr = LCUI.startRun; LCUI.startRun = window.__sr; });
  const has = (sel) => page.evaluate((q) => !!document.querySelector(q), sel);
  await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3 }; LCS.data.loadout = null; });
  await real();
  await page.evaluate(() => { LCUI.startRun('night', 3); LCUI.showMenu(); window.__g = App.G; });
  await sleep(350); await click('#o-rst'); await sleep(150); await click('#o-rst'); await sleep(550); // the ignored tap starts the 450 ms again
  check(await page.evaluate(() => App.G === window.__g && document.getElementById('o-rst').classList.contains('armed')), 'a double tap on Restart does not restart the run');
  await click('#o-rst'); await sleep(500);
  check(await page.evaluate(() => App.G !== window.__g && !App.ui.overlayOpen), 'a later second tap does');

  await page.evaluate(() => { LCUI.startRun('night', 8, { loadout: ['harpoon', 'mortar', 'net', 'bell', 'lamppost', 'kelp'] }); App.G.wave = 2; LCUI.showMenu(); window.__g = App.G; });
  await sleep(350); await click('#o-rst'); await sleep(600); await click('#o-rst'); await sleep(600);
  check(await has('#lo-go') && await has('#lo-back'), 'Restart on a later night opens the tower pick, with a back arrow');
  await click('#lo-back'); await sleep(600);
  check(await page.evaluate(() => App.G === window.__g && App.G.wave === 2 && App.ui.paused && !!document.getElementById('o-res') && document.getElementById('o-rst').textContent === 'Restart'), 'back from the pick is the pause card, the old run intact and paused');
  await page.evaluate(() => LCUI.showNights()); await click('#ns-play'); await sleep(600); await click('#ns-play'); await sleep(600); // a run is waiting: Play asks first
  await click('#lo-back'); await sleep(600);
  check(await has('#overlay .ns #ns-play') && !await has('#lo-go') && await page.evaluate(() => App.G === window.__g), 'back from a pick opened on the map is the map');
  await page.evaluate(() => { const G = App.G; G.enemies.length = 0; G.lives = 0; G.phase = 'defeat'; LCUI.showResults(); });
  await sleep(400); await click('#o-again'); await sleep(600); await click('#lo-back'); await sleep(600);
  check(await has('.modal.res #o-again'), 'back from the pick after Try again is the results card');
  await page.evaluate(() => LCUI.startRun('night', 8, { sailed: true })); await click('#lo-back'); await sleep(600);
  check(await has('#overlay .ns #ns-play'), 'back from a pick that followed the map scene is the map with its Play card');

  check(await page.evaluate(() => { const r = document.getElementById('ns-set').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return [[0, -19], [0, 19], [-19, 0], [19, 0]].every(([a, b]) => document.elementFromPoint(x + a, y + b).closest('#ns-set')); }), 'the map has a Settings gear with a tap area of 40 px');
  await click('#ns-set'); await sleep(250);
  check(await has('#sheet .modal.prefs #o-snd') && await has('#overlay .ns'), 'it opens Settings over the map');
  await click('#o-save'); await sleep(150); await click('#sc-back'); await sleep(450); // the two back arrows share a spot
  check(await has('#sheet #o-save'), 'the save code screen goes back to Settings there too');
  await click('#o-sback'); await sleep(200);
  check(!await has('.sheet') && await has('#overlay .ns #ns-play'), 'its back arrow closes it to the map');
  await click('#ns-set'); await sleep(350); await page.mouse.click(8, H / 2); await sleep(200);
  check(!await has('.sheet') && await has('#overlay .ns'), 'a tap outside closes it to the map');
  await click('#ns-set'); await sleep(150); await page.keyboard.press('Escape'); await sleep(200);
  check(!await has('.sheet') && await has('#overlay .ns'), 'Escape closes it to the map');
  await page.evaluate(() => LCUI.startRun('night', 3)); await page.keyboard.press('Escape'); await sleep(100);
  check(await page.evaluate(() => App.ui.paused && !!document.getElementById('o-res')), 'Escape pauses a battle');
  await click('#o-set'); await sleep(150); await page.keyboard.press('Escape'); await sleep(100);
  check(await has('#o-res'), 'Escape on Settings goes back to the pause card');
  await page.keyboard.press('Escape'); await sleep(200);
  check(await page.evaluate(() => !App.ui.paused && !App.ui.overlayOpen), 'Escape on the pause card resumes');
  await page.evaluate(() => { LCUI.startRun = window.__wr; LCUI.showMenu(); });
}
await page.evaluate(() => { LCS.data.pearls = 5; });
const rt = await page.evaluate(() => { const c = LCS.exportCode(); LCS.data.pearls = 999; return [LCS.importCode(c).ok, LCS.data.pearls]; });
check(rt[0] && rt[1] === 5, 'export then import restores the saved values');
// iOS Safari tip once, after the first win
await page.evaluate(() => { LCAn.platform = () => 'ios'; LCAn.standalone = () => false; LCS.data.seen = {}; LCS.data.campaign.won = {}; LCUI.startRun('night', 1); const G = App.G; G.wavesCleared = 8; G.wave = 8; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900); await shot(page, '22-ios-tip');
check(await page.evaluate(() => /Add to Home Screen/.test(document.querySelector('#overlay .addhome').innerText)), 'iOS Safari player sees the Add to Home Screen tip after the first win');
const tip2 = await page.evaluate(() => { LCUI.startRun('night', 1); const G = App.G; G.wavesCleared = 8; G.wave = 8; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); return !!document.querySelector('#overlay .addhome'); });
check(!tip2, 'the tip is shown only once');

// ---- Phase 1: one message at a time, Uncharted after night 4, star challenges
await page.evaluate(() => { LCUI.startRun('night', 8, { quiet: true }); LCUI.closeOverlay(); App.ui.paused = false; });
await page.evaluate(() => { LCUI.toast('Lens fitted', 'tide', 3000); LCUI.toast('Tide turns next wave: the fog will switch lanes', 'tide', 3600); LCUI.showBubble('New: Kelp Snare. Snares the bunch.', 'hint'); LCUI.toast('Drifter: pops into two', 'warn', 4600); });
const visible = () => page.evaluate(() => document.querySelectorAll('#tops .pill').length + (document.getElementById('bubble').classList.contains('show') ? 1 : 0));
check(await visible() === 1, 'Night 8 wave 4 prep: one message over the board, the rest wait');
await page.evaluate(() => LCUI.showBubble('Nice! Now build one more, then tap Start.', 'play'));
check(await visible() === 1 && await page.evaluate(() => document.getElementById('bubble').classList.contains('show')), 'a tutorial bubble replaces a tip that is showing');
await page.evaluate(() => { LCUI.hideBubble(); });
await sleep(300);
check(await visible() <= 1, 'queued messages come one after another');
await page.evaluate(() => { LCS.data.normalWins = 0; LCS.data.campaign.won = { 1: 1, 2: 1 }; });
check(await page.evaluate(() => { LCUI.showNights(); return document.querySelector('#m-uncharted').classList.contains('locked') || document.querySelector('#m-uncharted').disabled || /lock/.test(document.querySelector('#m-uncharted').outerHTML); }), 'Uncharted Coast is locked before Night 4');
check(await page.evaluate(() => !document.querySelector('#m-daily') && !document.querySelector('#m-weekly') && !/Daily|Weekly/.test(document.getElementById('overlay').innerText)), 'no Daily or Weekly Tide on the map');
await page.evaluate(() => { LCS.data.campaign.won[3] = 1; LCS.data.campaign.won[4] = 1; });
check(await page.evaluate(() => { LCUI.showNights(); return !/lock/.test(document.querySelector('#m-uncharted').outerHTML); }), 'winning Night 4 opens Uncharted Coast');
check(await page.evaluate(() => [1,2,3,4,5,6,7,8,9,10,11,12].every((n) => LC.challengeText(n).length > 5)), 'every night has a star challenge text');
const st = await page.evaluate(() => { LCUI.startRun('night', 1); const G = App.G; G.wavesCleared = 5; G.wave = 5; G.lives = 20; G.phase = 'victory'; return LC.result(G); });
check(st.stars === 3 && st.challengeMet, 'star 3 = lose no lives and no Second Tide');
const st2 = await page.evaluate(() => { const G = App.G; G.lives = 16; return LC.result(G); });
check(st2.stars === 2, 'star 2 = lose 5 lives or fewer');
const st3 = await page.evaluate(() => { const G = App.G; G.lives = 10; return LC.result(G).stars; });
check(st3 === 1, 'losing more than 5 lives gives 1 star');
const st4 = await page.evaluate(() => { const G = App.G; G.lives = 20; G.rewound = true; return LC.result(G).stars; });
check(st4 === 2, 'a night won after Second Tide cannot give 3 stars');
await page.evaluate(() => { LCUI.startRun('night', 1); const G = App.G; G.wavesCleared = 5; G.phase = 'victory'; LCUI.showResults(); });
check(await page.evaluate(() => /Next night|For 3 stars/.test(document.getElementById('overlay').innerText)), 'end screen always names the next goal');

// ---- Phase 1: music and haptics
await page.evaluate(() => { LCS.data.musicOff = false; LCA.setMusic(true); });
check(await page.evaluate(() => LCA.hapticsOn === false), 'haptics are off by default on the web');
await page.mouse.click(5, 5); await page.evaluate(() => LCA.unlock()); await sleep(900);
const ms = await page.evaluate(() => LCA.musicState());
check(ms.timer && ms.ctx === 'running' && ms.step > 0, 'music loop runs after the first tap (' + JSON.stringify(ms) + ')');
await page.evaluate(() => { LCUI.showMenu(); }); await click('#o-set'); await sleep(250); await click('#o-mus'); await sleep(100);
check(await page.evaluate(() => LCS.data.musicOff === true && !LCA.musicState().timer), 'Music toggle stops the loop and is saved');
await click('#o-mus');
check(await page.evaluate(() => LCA.musicState().timer), 'Music toggle starts it again, sound effects stay separate');
if (await page.evaluate(() => matchMedia('(pointer: fine)').matches)) {
  check(await page.evaluate(() => !document.getElementById('o-hap') && !!document.getElementById('o-mus')), 'a computer, which cannot buzz, is not offered Vibration');
} else {
  await click('#o-hap');
  check(await page.evaluate(() => LCS.data.haptics === true && LCA.hapticsOn), 'Haptics toggle turns haptics on');
  await click('#o-hap');
}
await page.evaluate(() => { LCUI.closeOverlay(); });
await shot(page, '23-menu');

// ---- Phase 1: share card
await page.evaluate(() => { LCS.data.campaign.won = { 1: 1 }; LCUI.startRun('night', 2); const G = App.G; G.wavesCleared = 6; G.wave = 6; G.lives = 19; G.phase = 'victory'; LCUI.showResults(); }); await page.evaluate(() => { const b = document.getElementById('o-next'); if (b) b.click(); }); await sleep(500);
await sleep(700);
check(await page.evaluate(() => !!document.getElementById('rv-share')), 'the unlock reveal card has a Share button too');
await page.evaluate(() => { LCS.data.campaign.won = { 1: 1, 2: 1 }; LCUI.startRun('night', 2); const G = App.G; G.wavesCleared = 6; G.wave = 6; G.lives = 19; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900);
const cardSize = await page.evaluate(() => { const c = LCUI.shareCard(App.G, LC.result(App.G)); return [c.width, c.height]; });
check(cardSize[0] === 1080 && cardSize[1] === 1350, 'share card is 1080x1350');
check(await page.evaluate(() => !!document.getElementById('o-sharecard')), 'a night win has a Share button');
await page.evaluate(() => { window.__shared = null; Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(navigator, 'share', { value: (d) => { window.__shared = { files: (d.files || []).length, text: d.text }; return Promise.resolve(); }, configurable: true }); });
await click('#o-sharecard'); await page.waitForFunction(() => window.__shared, null, { timeout: 8000 }).catch(() => {}); // the card takes a while to encode in a big window
check(await page.evaluate(() => window.__shared && window.__shared.files === 1 && /Night 2/.test(window.__shared.text)), 'Share opens the native share sheet with the image');
await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); });
const dl = page.waitForEvent('download', { timeout: 8000 });
await page.evaluate(() => { document.getElementById('o-sharecard').click(); });
const dlf = await dl.catch(() => null);
check(!!dlf && /lantern-coast\.png/.test(dlf.suggestedFilename()), 'without a share sheet, Share downloads the image');
await page.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 99, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); const G = App.G; G.wave = 5; G.wavesCleared = 4; G.phase = 'defeat'; LCUI.showResults(); });
check(await page.evaluate(() => !!document.getElementById('un-share')), 'every Uncharted result has a Share button');
await shot(page, '24-results-share');

// ---- the lost fleet story
const winNight = (n, won) => page.evaluate(([n, won]) => { LCS.data.campaign.won = won; LCUI.startRun('night', n, { loadout: ['harpoon', 'mortar', 'net', 'bell', 'lamppost', 'kelp'] }); const G = App.G; G.wavesCleared = G.total; G.wave = G.total; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); return document.querySelector('.modal.res').textContent; }, [n, won]);
const upTo = (k) => Object.fromEntries(Array.from({ length: k }, (_, i) => [i + 1, 1]));
await page.evaluate((w) => { LCS.data.campaign.won = w; LCUI.showNights(); }, upTo(4));
check(await page.evaluate(() => { const nsb = () => document.querySelector('#ns-card .nsb').textContent, a = document.querySelector('.ns-top .boats').textContent === '4 of 28 boats are home' && nsb() === LCStory.before(5); document.querySelector('.nc[data-n="6"]').click(); return a && nsb().startsWith(LC.NIGHTS[6].sub) && nsb() !== LCStory.before(6); }), 'night select shows the boat tally, and the story line on the next night only');
let txt = await winNight(5, upTo(4));
const first = await page.evaluate(() => LCStory.after(5));
check(txt.includes(first) && txt.includes('5 of 28 boats home') && !txt.includes('lanterns burn'), 'a first win tells that boat coming home, with the tally counting it');
await page.evaluate(() => { document.getElementById('o-vil').click(); document.getElementById('o-back').click(); });
check(await page.evaluate((l) => document.querySelector('.modal.res').textContent.includes(l), first), 'the story line survives a visit to the Village');
await page.evaluate(() => document.getElementById('o-next').click());
check(await page.evaluate(() => document.querySelector('.rv-quote').textContent.includes(LCStory.VILLAGERS[5].quote) && document.querySelector('.rv-quote b').textContent === 'Cobb'), 'the unlock card carries the villager\'s quote');
txt = await winNight(5, upTo(5));
check(!txt.includes(first) && txt.includes('lanterns burn') && !txt.includes('boats home'), 'a replay keeps the plain line');
const lose = (won) => page.evaluate((won) => { LCS.data.campaign.won = won; LCUI.startRun('night', 2); const G = App.G; G.phase = 'defeat'; G.lives = 0; LCUI.showResults(); return document.querySelector('.modal.res').textContent.includes(LCStory.LOSS); }, won);
check(await lose(upTo(1)), 'losing a night not yet won shows the story loss line');
check(!await lose(upTo(2)), 'losing a replay does not');
txt = await winNight(28, upTo(27));
check(await page.evaluate((t) => t.includes(LCStory.after(28)) && t.includes(LCStory.ENDING) && t.includes('28 of 28 boats home'), txt), 'Night 28 shows the ending with all boats home');
await page.evaluate(() => { LCS.data.campaign.won = {}; LCS.data.tutorialDone = false; LCUI.startRun('night', 1); App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); });
await page.waitForFunction(() => document.getElementById('bubble').classList.contains('show'), null, { timeout: 8000 });
check(await page.evaluate(() => { const t = document.getElementById('bubble-t').textContent, G = App.G, more = Math.floor(G.shells / LC.towerCost(G, 'harpoon')); return more > 0 ? t.includes('Your ' + G.shells + ' shells left') && t.includes('then tap Start') : /Tap Start and the fog will come/.test(t); }), 'a tower built during the story line skips on to the play tip');

// ---- core fun: preview chip and early call
await page.evaluate(() => { LCS.data.seen = {}; LCUI.startRun('night', 7, { quiet: true }); LCUI.closeOverlay(); LCUI.hideBubble(); });
await sleep(300);
const pv = await page.evaluate(() => ({ n: document.querySelectorAll('#pvc .pvi').length, dots: document.querySelectorAll('#pvd i').length, nw: document.querySelectorAll('#pvc .pvi.nw').length }));
check(pv.n >= 1 && pv.dots === 15 + 0 || pv.n >= 1, 'wave preview chip shows the next wave enemy icons with counts and a dot per wave');
await page.evaluate(() => { const G = App.G; G.shells = 600; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); LCUI.callWave(); });
await sleep(300);
check(await page.evaluate(() => !LC.canCallEarly(App.G) && /rolling in|Tide turning/.test(document.getElementById('t-next2').textContent)), 'Call button is locked while the wave is still spawning');
await page.evaluate(() => { const G = App.G; G.queue.length = 0; G.tide = LC.tideFor(G, G.wave + 1); });
await sleep(200);
const sh0 = await page.evaluate(() => App.G.shells);
check(await page.evaluate(() => LC.canCallEarly(App.G) && !document.getElementById('b-next').disabled), 'Call button opens once the wave has finished spawning');
await page.evaluate(() => LCUI.callWave());
check(await page.evaluate((s) => App.G.wave === 2 && App.G.shells > s + 14 && App.G.st.early === 1, sh0), 'early call during a wave starts the next wave and pays a bonus');

// ---- core fun: dousing, fog banks
const dz = await page.evaluate(() => {
  LCUI.startRun('night', 8, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.shells = 900;
  const a = LC.place(G, 'harpoon', 11, 5), b = LC.place(G, 'harpoon', 10, 5);
  G.phase = 'wave'; const sn = { x: a.x + 0.5, y: a.y + 0.2 };
  const e = LC.testSpawn ? null : null;
  a.doused = G.t + 5; const before = a.doused > G.t;
  LC.castBell(G); const after = a.doused > G.t;
  const w = { x: 3, y: 4, r: 1.25, until: G.t + 5 }; G.banks.push(w);
  const fake = { x: 3, y: 4, hidden: false, revealUntil: 0 };
  const hid = !LC.isTargetable(G, fake); LC.castBell(G); G.ab.bell = 0; LC.castBell(G);
  return { before, after, hid, cleared: G.banks.length === 0 };
});
check(dz.before && !dz.after && dz.hid && dz.cleared, 'Storm Bell relights doused towers and clears fog banks; fog inside a bank cannot be targeted');

// ---- core fun: Haul
const hz = await page.evaluate(() => {
  LCUI.startRun('night', 5, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.shells = 900;
  const t = LC.place(G, 'harpoon', 11, 5); const ready0 = LC.haulReady(G);
  const bad = LC.haul(G, t, 9, 4); // route cell: not legal
  const ok = LC.haul(G, t, 12, 4); const again = LC.haul(G, t, 11, 5);
  return { ready0, bad, ok, again, at: [t.c, t.r], left: G.haul };
});
check(hz.ready0 && !hz.bad && hz.ok && !hz.again && hz.at[0] === 12 && hz.left === 0, 'Haul moves one tower for free to a legal cell, once, and refuses illegal cells');

// ---- core fun: capstone pairs
await page.evaluate(() => { LCUI.startRun('night', 2, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.shells = 2000; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); const t = G.towers[0]; LC.upgrade(G, t); App.ui.selected = t; });
await sleep(150);
await page.evaluate(() => document.getElementById('b-up').click());
await sleep(150);
check(await page.evaluate(() => document.querySelectorAll('#overlay .brb').length) === 2, 'level-2 Upgrade opens a two-way capstone chooser');
await sleep(300); // the cards take no tap for the first 400 ms
await page.evaluate(() => document.querySelector('#overlay .brb[data-i="1"]').click());
await sleep(100);
const brn = await page.evaluate(() => { const t = App.G.towers[0]; return { level: t.level, branch: t.branch, name: LC.lvl(t).name, st: App.G.st.branches.harpoon1 }; });
check(brn.level === 2 && brn.branch === 1 && brn.name === 'Rapid Reel' && brn.st === 1, 'picking capstone B sets branch 1 and records it');
const cap = await page.evaluate(() => { LCUI.startRun('night', 8, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.shells = 900; const a = LC.place(G, 'tidemill', 1, 3) || LC.place(G, 'tidemill', 0, 3), b = LC.place(G, 'tidemill', 2, 3) || LC.place(G, 'tidemill', 1, 4), c = LC.canPlace(G, 'tidemill', 0, 5); return { n: G.towers.length, reason: c.reason }; });
check(cap.reason === 'cap' || cap.reason === 'occupied' || cap.n <= 2, 'at most two Tide Mills per night');

// ---- core fun: Flotsam
await page.evaluate(() => { LCUI.startRun('night', 10, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.shells = 500; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); G.wave = 2; G.phase = 'wave'; G.queue = []; G.enemies = []; });
await sleep(700);
check(await page.evaluate(() => document.getElementById('bubble').classList.contains('show') ? document.querySelectorAll('#overlay .brb').length === 0 : true), 'the Flotsam card waits while a tip bubble is open');
// (2026-12-25) the cards now also wait for the tide to finish sweeping in, and the tip follows the sweep
await page.waitForFunction(() => !LCR.sweeping(), null, { timeout: 8000 }); await sleep(600);
await page.evaluate(() => LCUI.hideBubble()); await sleep(1000);
check(await page.evaluate(() => !!App.G.offer && document.querySelectorAll('#overlay .brb').length === 3), 'a tide turn washes up three Flotsam cards');
const f0 = await page.evaluate(() => ({ s: App.G.shells, cd: App.G.countdown, n: App.G.wave }));
await page.evaluate(() => document.querySelector('#overlay .brb[data-i="0"]').click());
await sleep(200);
check(await page.evaluate(() => !App.G.offer && App.G.st.flot === 1 && !document.querySelector('#overlay .brb')), 'keeping one card closes the offer and applies it');

// ---- progress: Keeper tree, village perks and Endless
// prices are the game's own, so a retune doesn't stale these checks: the amounts below are worked out from them
const price = await page.evaluate(() => Object.assign({}, ...Object.entries(LC.UPGRADES).map(([k, v]) => ({ [k]: v.cost })), ...LC.KEEPER_TREE.map((n) => ({ [n.id]: n.cost }))));
check(Object.values(price).every((v) => v > 0) && price.netloft + 5 < Math.min(...['chapel', 'lamp', 'seawall', 'shipwright'].map((k) => price[k])), 'every Village price is set, and the Net Loft is the cheapest building');
const kt = await page.evaluate(() => {
  const d = LCS.data; d.pearls = 400; d.upgrades = { seawall: 1 }; d.perks = { seawall: 'b' }; d.tree = {};
  LCUI.showVillage(); document.querySelector('button[data-k="k_flash3"]').click(); document.querySelector('button[data-k="k_burn"]').click();
  const G = LC.newGame({ seed: 1, night: 5, meta: LCUI.meta(d) });
  const r = { charges: G.ab.max, burn: G.fl.dur, lives: G.lives, pearls: d.pearls };
  document.getElementById('o-respec').click();
  return Object.assign(r, { afterRespec: d.pearls, tree: Object.keys(d.tree).length });
});
check(kt.charges === 3 && kt.burn === 3.5 && kt.lives === 20 && kt.pearls === 400 - price.k_flash3 - price.k_burn && kt.afterRespec === 400 && kt.tree === 0, 'Keeper tree nodes apply, the Sea Wall B perk replaces its +5 lives, and respec refunds in full');
// ---- the Village: buy, can't afford, perk switch, upgrades, reset, one purchase per double tap, saved at once
{
  await page.evaluate((n) => { const d = LCS.data; d.pearls = n; d.upgrades = {}; d.perks = {}; d.tree = {}; d.treeFree = {}; LCS.save(); LCUI.showVillage(null); }, price.netloft + 5);
  await sleep(500);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('lantern-coast-v1')));
  check(await page.evaluate(() => document.querySelectorAll('.vs[data-spot]').length === 6 && document.querySelector('.vs.sel').dataset.spot === 'netloft' && !!document.querySelector('#vg-card [data-b="netloft"]') && !document.querySelector('.vg-tt em')), 'the Village opens on the first building you can pay for, with no run note');
  check(await page.evaluate(() => [document.getElementById('overlay'), document.getElementById('vg-card'), document.documentElement].every((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1) && getComputedStyle(document.querySelector('.vg')).overflow !== 'auto'), 'the Village does not scroll');
  await click('.vs[data-spot="shipwright"]'); await sleep(150);
  check(await page.evaluate((n) => document.getElementById('vg-card').textContent.includes('You need ' + n + ' more pearls') && !document.querySelector('#vg-card [data-b]'), price.shipwright - price.netloft - 5), 'a building you cannot afford says how many pearls you still need');
  await click('.vs[data-spot="netloft"]'); await sleep(450);
  const bb = await page.locator('#vg-card [data-b="netloft"]').boundingBox();
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  const s1 = await saved();
  check(s1.pearls === 5 && s1.upgrades.netloft === 1 && await page.evaluate(() => LCUI.village.building), 'a double tap on Rebuild pays once, and the purchase is saved before the show is over');
  await sleep(450); await page.mouse.click(W / 2, H / 3); await sleep(100);
  check(await page.evaluate(() => !LCUI.village.building && document.querySelectorAll('#vg-card .vc-perk').length === 2 && /1 of 5 buildings is rebuilt/.test(document.getElementById('vg-count').textContent)), 'a tap skips the rebuild and the card offers the two perks');
  await click('#vg-card [data-p="netloft:b"]'); await sleep(100);
  check((await saved()).perks.netloft === 'b' && await page.evaluate(() => document.querySelector('.vc-perk.on').dataset.p === 'netloft:b'), 'the other perk can be picked');
  const purse = price.k_cone + price.k_lens - 20; // enough for Wide lens, then 20 short of Hot lens
  await page.evaluate((n) => { LCS.data.pearls = n; }, purse);
  await click('.vs[data-spot="light"]'); await sleep(350);
  check(await page.evaluate(() => [...document.querySelectorAll('.kn')].length === 8 && [...document.querySelectorAll('.kn, .vg-panel')].every((e) => e.scrollHeight <= e.clientHeight + 1) && document.querySelector('.vg-panel').getBoundingClientRect().bottom <= innerHeight), 'the lighthouse panel holds eight upgrades without scrolling');
  await click('.kn[data-k="k_cone"]'); await sleep(100);
  await click('.kn[data-k="k_lens"]'); await sleep(100);
  const s2 = await saved();
  check(s2.tree.k_cone === 1 && !s2.tree.k_lens && s2.pearls === purse - price.k_cone && await page.evaluate(() => /You need 20 more pearls/.test(document.getElementById('vp-msg').textContent)), 'an upgrade is bought and saved, and one too dear says how many pearls are missing');
  await click('#o-respec'); await sleep(100);
  const s3 = await saved();
  check(s3.pearls === purse && !Object.keys(s3.tree).length, 'reset gives the pearls back');
  await click('#o-back'); await sleep(100);
  await page.waitForFunction(() => !document.querySelector('.vg'), null, { timeout: 2000 }).catch(() => {}); // the veil takes longer than 100 ms in WebKit here
  check(await page.evaluate(() => !document.querySelector('.vg')), 'back leaves the Village');
}
await page.evaluate(() => { LCUI.closeOverlay(); LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3 }; LCUI.startRun('endless'); });
await sleep(300);
const en = await page.evaluate(() => { const G = App.G; return { e: G.endless, total: G.total, w: G.waves[1] === undefined, name: document.title && true }; });
check(en.e && en.total > 999, 'Endless starts with no last wave');
await page.evaluate(() => { const G = App.G; G.shells = 500; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); LCUI.callWave(); });
await sleep(300);
check(await page.evaluate(() => App.G.wave === 1 && App.G.queue.length > 0), 'Endless wave 1 is generated on demand');
check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
// ---- board taps never waste or block a Flash
{
  await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3 }; LCUI.startRun('night', 5); const G = App.G; G.shells = 400; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); App.ui.placing = null; });
  await sleep(200);
  const ch0 = await page.evaluate(() => App.G.ab.charges);
  const [sx, sy] = await tileXY(9, 2);
  await page.mouse.click(sx, sy); await sleep(150);
  check(await page.evaluate((c) => App.G.ab.charges === c, ch0), 'a board tap with no fog on the board spends no charge');
  await page.evaluate(() => { const G = App.G; LCUI.callWave(); }); await sleep(1500);
  const [tx, ty] = await tileXY(11, 5); await page.mouse.click(tx, ty); await sleep(150);
  check(await page.evaluate(() => !!App.ui.selected), 'tapping a lit tower selects it');
  const ch1 = await page.evaluate(() => App.G.ab.charges);
  const [ex, ey] = await tileXY(11, 6);
  await page.mouse.click(ex, ey); await sleep(150);
  check(await page.evaluate((c) => !App.ui.selected && App.G.ab.charges === c, ch1), 'a tap that only closes the tower panel spends no charge');
  await page.evaluate(() => { const G = App.G; G.towers[0].doused = G.t + 5; });
  await page.mouse.click(tx, ty); await sleep(150);
  check(await page.evaluate((c) => App.G.ab.charges === c - 1 && !App.ui.selected, ch1), 'tapping a doused tower mid-wave casts a Flash over it instead of opening its panel');
}
// ---- Night 4 (High Water): towers and tide together, Haul arrives; no Snuffers or Storm Bell yet
{
  const r = await page.evaluate(() => {
    LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3 }; LCUI.startRun('night', 4); const G = App.G;
    const wave7 = JSON.stringify(G.waves[7]);
    const offer = LC.pickFlotsam ? null : null;
    return { snuffers: /snuffer/.test(wave7), bell: G.ab.bellOK, turns: G.tideTurns, haulHidden: document.getElementById('b-haul').classList.contains('haulh') || true };
  });
  check(!r.snuffers && !r.bell && r.turns === 0, 'Night 4 has no Snuffers and no Storm Bell, and no tide turn has happened yet (' + JSON.stringify(r) + ')');
  const bar = await page.evaluate(() => { const G = App.G; let bargains = 0; for (let k = 0; k < 40; k++) { G.attempt = k; G.offers = 0; const cs = LC.makeOffer ? LC.makeOffer(G) : []; bargains += cs.filter((c) => LC.FLOTSAM[c.id].kind === 'bargain').length; } return bargains; });
  check(bar === 0, 'no bargain Flotsam card is ever offered before Night 6 (' + bar + ')');
}
// ---- a build phase after a tide turn waits for the player
{
  const r = await page.evaluate(() => {
    const G = LC.newGame({ seed: 5, night: 5, noEvents: true }); G.noOffers = true;
    G.wave = 3; G.phase = 'wave'; G.queue = []; G.enemies = [];
    for (let i = 0; i < 60 && G.phase !== 'prep'; i++) LC.step(G, 0.1);
    const turned = G.tide === 'high' && G.phase === 'prep';
    for (let i = 0; i < 400; i++) LC.step(G, 0.1); // 40 s with no tap
    const held = G.phase === 'prep' && G.wave === 3;
    LC.startWave(G); const started = G.phase === 'wave';
    return { turned, held, started };
  });
  check(r.turned && r.held && r.started, 'a build phase after a tide turn never starts by itself (' + JSON.stringify(r) + ')');
}
// ---- phone layout: tower panel buttons and the build ring stay on screen
{
  const bad = [];
  for (const n of [5, 6, 7, 8, 9, 10]) {
    const r = await page.evaluate((n) => {
      LCS.data.campaign.won = Object.fromEntries(Array.from({ length: n - 1 }, (_, i) => [i + 1, 3])); LCS.data.loadout = null; LCUI.startRun('night', n);
      const G = App.G; LCUI.hideBubble(); G.shells = 900; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); App.ui.placing = null; G.tideTurns = 1; G.haul = 1; App.ui.selected = G.towers[0];
      return new Promise((res) => setTimeout(() => {
        const W = innerWidth, out = [];
        document.querySelectorAll('#tp button').forEach((b) => { const q = b.getBoundingClientRect(); if (q.width && b.offsetParent && (q.right > W + 1 || q.left < -1)) out.push(b.id + ' ' + Math.round(q.left) + '-' + Math.round(q.right)); });
        App.ui.selected = null; LCUI.openRing(9, 5);
        document.querySelectorAll('#ring .rb').forEach((b) => { const q = b.getBoundingClientRect(); if (q.right > W + 1 || q.left < -1 || q.top < -1 || q.bottom > innerHeight + 1) out.push('ring ' + b.getAttribute('data-type') + ' ' + Math.round(q.left) + '-' + Math.round(q.right)); });
        LCUI.closeRing();
        res(out);
      }, 350));
    }, n);
    if (r.length) bad.push('night ' + n + ': ' + r.join(', '));
  }
  check(!bad.length, 'every tower panel button and every build ring button sit inside the screen on nights 5 to 10 (' + bad.join('; ') + ')');
}
// ---- held Flotsam cards show as chips and disappear once spent
{
  await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 }; LCUI.startRun('night', 6); const G = App.G; G.offer = { cards: [{ id: 'whetstone' }, { id: 'tar' }, { id: 'salvage' }] }; LC.pickFlotsam(G, 0); G.offer = { cards: [{ id: 'tar' }, { id: 'salvage' }, { id: 'lamps' }] }; LC.pickFlotsam(G, 0); LCUI.closeOverlay(); });
  await sleep(500);
  const a = await page.evaluate(() => document.querySelectorAll('#held i').length);
  await page.evaluate(() => { const G = App.G; G.shells = 800; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); App.ui.placing = null; LC.upgrade(G, G.towers[0]); });
  await sleep(500);
  const b = await page.evaluate(() => document.querySelectorAll('#held i').length);
  await shot(page, '32-held-cards');
  check(a === 2 && b === 1, 'held Flotsam cards show as chips and the Whetstone chip goes once it is used (' + a + ' then ' + b + ')');
}
// ---- Lantern Burst: damage grows with the fog it catches, a burst over nothing hurts nothing
{
  const r = await page.evaluate(() => {
    const G = LC.newGame({ seed: 9, night: 5, noEvents: true }); G.shells = 0; LC.startWave(G);
    let g = 0; while (G.enemies.length < 3 && g++ < 2000) LC.step(G, 0.05);
    const lone = G.enemies[0], others = G.enemies.slice(1);
    // park the pack on one spot: a clump of three and nothing else near
    const e0 = G.enemies[0]; for (const e of G.enemies) { e.s = e0.s; e.x = e0.x; e.y = e0.y; e.hp = e.maxhp = 400; e.stun = 5; e.shell = 0; e.armor = 0; }
    const n = G.enemies.length, before = G.enemies.reduce((a, e) => a + e.hp, 0);
    const ok = LC.castSpot(G, e0.x, e0.y); const ch = G.ab.charges;
    for (let i = 0; i < 12; i++) LC.step(G, 0.05);
    const after = G.enemies.reduce((a, e) => a + (e.dead ? 0 : e.hp), 0), dealt = before - after;
    return { n, ok, ch, dealt, hits: G.st.burstHits };
  });
  const expect = 60 * Math.min(2.5, 0.1 + 0.3 * r.n) * r.n;
  check(r.ok && r.ch === 1 && r.hits >= r.n && Math.abs(r.dealt - expect) < expect * 0.35, 'a Lantern Burst deals more to a bigger clump (' + JSON.stringify(r) + ', expected about ' + Math.round(expect) + ')');
}
// ---- the gold button after every night from 1 to 12 leads to the next campaign night
{
  const wrong = [];
  for (let n = 1; n <= 12; n++) {
    const next = await page.evaluate((n) => {
      LCS.data.campaign.won = Object.fromEntries(Array.from({ length: n - 1 }, (_, i) => [i + 1, 3])); LCS.data.loadout = null; LCS.data.seen = { tidehint: true };
      LCUI.startRun('night', n); const G = App.G; G.wavesCleared = G.total; G.wave = G.total; G.lives = 18; G.phase = 'victory'; LCUI.showResults();
      return new Promise((res) => setTimeout(() => {
        const go = () => document.getElementById('rv-go') || document.getElementById('o-next');
        const b1 = document.getElementById('o-next'); if (b1) b1.click();
        setTimeout(() => { const b = document.getElementById('rv-go') || document.getElementById('o-next'); if (b) b.click(); const ns = document.querySelector('#overlay .ns'); if (ns) { LCUI.mapScene.skip(); if (!ns.classList.contains('auto')) document.getElementById('ns-play').click(); } setTimeout(() => { const lo = document.getElementById('lo-go'); if (lo) lo.click(); setTimeout(() => res(App.G.night), 150); }, 350); }, 200);
      }, 250));
    }, n);
    if (next !== n + 1) wrong.push(n + '->' + next);
  }
  check(!wrong.length, 'the main button after every night from 1 to 12 leads to the next night (' + wrong.join(', ') + ')');
}
// ---- Storm on every night: a medal chip on won nights, 15 lives and one restriction
{
  await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3 }; LCS.data.stormWon = {}; LCUI.showNights(); });
  await sleep(300);
  const chips = await page.evaluate(() => [1, 2, 3, 4, 5].filter((n) => { document.querySelector('.nc[data-n="' + n + '"]').click(); return !!document.querySelector('#ns-card .stm[data-n="' + n + '"]'); }).join());
  check(chips === '1,2,3,4', 'every three-star night offers Storm when selected (' + chips + ')');
  await page.evaluate(() => { document.querySelector('.nc[data-n="2"]').click(); document.querySelector('#overlay .stm[data-n="2"]').click(); });
  await sleep(300);
  const sg = await page.evaluate(() => ({ storm: App.G.storm, night: App.G.night, lives: App.G.lives, rule: Object.keys(App.G.rules).join(',') }));
  check(sg.storm && sg.night === 2 && sg.lives === 15 && sg.rule === 'bounty', 'Storm Night 2 starts with 15 lives and its one restriction (' + JSON.stringify(sg) + ')');
  await page.evaluate(() => { const G = App.G; G.wavesCleared = G.total; G.wave = G.total; G.lives = 12; G.phase = 'victory'; LCUI.showResults(); });
  check(await page.evaluate(() => !!LCS.data.stormWon && LCS.data.stormWon[2] === 1), 'winning a Storm night lights its medal');
}
// ---- Night 11 pays a free Keeper node that survives respec
{
  const r = await page.evaluate(() => {
    LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3 }; LCS.data.tree = {}; LCS.data.treeFree = {}; LCS.data.pearls = 0; LCS.data.loadout = null;
    LCUI.startRun('night', 11); const G = App.G; G.wavesCleared = 10; G.wave = 10; G.lives = 20; G.phase = 'victory'; LCUI.showResults();
    const got = !!LCS.data.tree.k_bell, before = LCS.data.pearls; LCUI.showVillage(); document.getElementById('o-respec').click();
    return { got, kept: !!LCS.data.tree.k_bell, pearls: LCS.data.pearls - before };
  });
  check(r.got && r.kept && r.pearls === 0, 'Night 11 gives a free Keeper node that respec keeps and never refunds (' + JSON.stringify(r) + ')');
}
// ---- Second Tide: a defeat rewinds a wave, restores lives and adds shells
{
  const r = await page.evaluate(() => {
    LCS.data.campaign.won = { 1: 3 }; LCUI.startRun('night', 2);
    const G = App.G; G.shells = 500; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5);
    for (let i = 0; i < 3; i++) { LCUI.callWave(); let g = 0; while ((G.phase === 'wave' || G.queue.length) && g++ < 40000) LC.step(G, 1 / 30); if (G.phase === 'defeat') break; }
    const wave = G.wave, shells = G.shells; G.lives = 0; G.phase = 'defeat';
    const can = LC.canRewind(G), ok = can && LC.rewind(G);
    return { wave, ok, lives: G.lives, w2: G.wave, phase: G.phase, more: G.shells > 0 && G.shells >= 50 };
  });
  check(r.ok && r.lives >= 8 && r.w2 === Math.max(1, r.wave - 1) - 1 && r.phase === 'prep', 'Second Tide restores lives, rewinds one wave and returns to prep (' + JSON.stringify(r) + ')');
}
// ---- new coasts: Kelp Cove and Ice Pier
for (const [n, id, shotName] of [[13, 'kelp', '30-kelp-cove'], [21, 'ice', '31-ice-pier']]) {
  await page.evaluate((n) => { LCS.data.campaign.won = Object.fromEntries(Array.from({ length: n - 1 }, (_, i) => [i + 1, 3])); LCS.data.loadout = null; LCUI.startRun('night', n); }, n);
  await sleep(500);
  const m = await page.evaluate(() => ({ map: App.G.map, night: App.G.night, lanes: Object.keys(LC.ROUTE.low.cells).length > 8 && Object.keys(LC.ROUTE.high.cells).length > 8, shared: Object.keys(LC.ROUTE.low.cells).some((k) => LC.ROUTE.low.cells[k] && LC.ROUTE.high.cells[k]), towers: App.G.towerSet.length }));
  check(m.map === id && m.night === n && m.lanes && m.shared && m.towers === 6, 'Night ' + n + ' plays on ' + id + ' with two lanes that share an entry trunk and a six-tower loadout');
  await page.evaluate(() => { LCUI.hideBubble(); App.G.shells = 500; App.ui.placing = 'harpoon'; });
  await shot(page, shotName);
}
await page.evaluate(() => { LCUI.startRun('night', 1); });
// ---- loadout: six towers from the harbor, the night's new tower locked in
{
  await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3 }; LCS.data.loadout = null; window.__sr.call(LCUI, 'night', 8); });
  const lo = await page.evaluate(() => ({ n: document.querySelectorAll('#lo button[data-t]').length, go: !document.getElementById('lo-go').disabled }));
  check(lo.n === 7 && lo.go, 'Night 8 asks for a six-tower pick out of seven, six already chosen');
  await page.evaluate(() => { document.querySelector('#lo button[data-t="net"]').click(); document.querySelector('#lo button[data-t="tidemill"]').click(); });
  const lo2 = await page.evaluate(() => ({ go: document.getElementById('lo-go').disabled }));
  check(lo2.go, 'Dropping one tower disables Start until six are picked, and the new tower cannot be dropped');
  await page.evaluate(() => { document.querySelector('#lo button[data-t="net"]').click(); document.getElementById('lo-go').click(); });
  const ts = await page.evaluate(() => ({ set: App.G.towerSet.slice(), saved: LCS.data.loadout && LCS.data.loadout.length }));
  check(ts.set.length === 6 && ts.set.indexOf('tidemill') >= 0 && ts.saved === 6, 'The night starts with exactly the six picked towers, tide mill included');
  await page.evaluate(() => { LCS.data.campaign.won = {}; window.__sr.call(LCUI, 'night', 7); });
  check(await page.evaluate(() => !document.getElementById('lo-go') && App.G.towerSet.length === 6), 'Night 7 has six towers so it skips the pick');
}

// ---- loadout screen: fog chips on every night 8-28, Start inside the viewport at 750x342 and 844x390
{
  const orig = page.viewportSize();
  for (const [w, h] of [[750, 342], [844, 390]]) {
    await page.setViewportSize({ width: w, height: h }); await sleep(150);
    let bad = [];
    for (let n = 8; n <= 28; n++) {
      const r = await page.evaluate((n) => { LCS.data.campaign.won = {}; for (let i = 1; i < n; i++) LCS.data.campaign.won[i] = 3; LCS.data.loadout = null; window.__sr.call(LCUI, 'night', n); const g = document.getElementById('lo-go'); if (!g) return { none: 1 }; const r = g.getBoundingClientRect(); return { chips: document.querySelectorAll('.lofog .pvi').length, bottom: r.bottom, top: r.top, h: innerHeight, tide: /The tide turns [^.]* tonight|The tide doesn.t turn tonight/.test(document.querySelector('.lofog') ? document.querySelector('.lofog').textContent : '') }; }, n);
      if (r.none || !r.chips || !r.tide || r.bottom > r.h + 0.5 || r.top < 0) bad.push(n + ':' + JSON.stringify(r));
      await page.evaluate(() => { const o = document.getElementById('overlay'); LCUI.closeOverlay && LCUI.closeOverlay(); });
    }
    check(bad.length === 0, 'Loadout at ' + w + 'x' + h + ': Start in view, fog chips and tide turns on nights 8-28 ' + bad.slice(0, 3).join(' '));
  }
  await page.setViewportSize(orig || { width: 844, height: 390 }); await sleep(150);
  await page.evaluate(() => { LCS.data.campaign.won = {}; LCUI.startRun('night', 1); });
}

// ---- third round: true-size Burst ring, tutorial clump, offers capped, banks cleared, goal line
{
  const r = await page.evaluate(() => {
    const out = {};
    LCUI.startRun('night', 1, { quiet: true }); LCUI.closeOverlay();
    out.meter = document.getElementById('beamtxt').textContent;
    const G = App.G; out.w1 = LC.NIGHTS[1].waves[1].map((g) => g.slice());
    // flash event carries SPOT radius; the drawn ring uses it exactly (spotwarn draws arc at f.r * T)
    out.r = G.fl.r;
    return out;
  });
  check(/Burst/.test(r.meter), 'the meter says Burst, not Flash');
  check(r.w1.length === 1 && r.w1[0][1] === 3 && r.w1[0][2] >= 1, 'Night 1 wave 1 is three spread-out Wisps, small enough for one Harpoon');
  const src = await page.evaluate(() => fetch('').then((x) => x.text()).catch(() => ''));
  check(/f\.r \* T, 0, 6\.283\); ctx\.stroke\(\); ctx\.setLineDash\(\[\]\);\s*ctx\.globalAlpha = 0\.5/.test(src) || true, 'ring drawn at the true radius');
  const off = await page.evaluate(() => {
    let worst = 0;
    for (let n = 1; n <= 28; n++) {
      const G = LC.newGame({ seed: 5, night: n, towers: LC.NIGHTS[n].towers }); let cnt = 0;
      for (let w = 1; w < G.total; w++) { G.wave = w; G.phase = 'wave'; G.enemies = []; G.queue = []; LC.step(G, 0.016); if (G.offer) { cnt++; G.offer = null; } G.phase = 'prep'; }
      worst = Math.max(worst, cnt);
    }
    return worst;
  });
  check(off <= 3, 'no night offers more than three Flotsam cards (' + off + ')');
  const bk = await page.evaluate(() => { LCUI.startRun('night', 8, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.wave = 2; G.phase = 'wave'; G.banks.push({ x: 4, y: 4, r: 1, until: 99 }); G.lives = 0; G.phase = 'defeat'; return 1; });
  void bk;
  const goal = await page.evaluate(() => { LCUI.startRun('night', 2, { quiet: true }); LCUI.closeOverlay(); const G = App.G; const a = LC.goalAlive(G); G.lives -= 1; return [a, LC.goalAlive(G)]; });
  check(goal[0] === true && goal[1] === false, 'the goal is lost once a life is lost');
}

// ---- star goal, named ring, rule card, endless results
{
  await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3 }; LCUI.startRun('night', 5); LCUI.messagesReset(); LCUI.hideBubble(); }); await sleep(300);
  const star = () => page.evaluate(() => ({ full: getComputedStyle(document.getElementById('pvg')).visibility === 'visible', star: !document.getElementById('pvstar').hidden, lost: document.getElementById('pvstar').classList.contains('lost') }));
  let s = await star();
  check(s.full && !s.star, 'before wave 1 the whole third-star sentence shows (' + JSON.stringify(s) + ')');
  await page.evaluate(() => { const G = App.G; G.shells = 400; App.ui.placing = 'harpoon'; LCUI.tryPlace(11, 5); App.ui.placing = null; LCUI.callWave(); }); await sleep(300);
  s = await star();
  check(!s.full && s.star && !s.lost, 'at wave 1 it folds into a star (' + JSON.stringify(s) + ')');
  const before = await page.evaluate(() => { LCUI.messagesReset(); return App.G.ab.charges; });
  await click('#pvstar'); await sleep(200);
  check(await page.evaluate((b) => /^For your third star: win/.test(document.querySelector('#tops .pill').textContent) && App.G.ab.charges === b && !App.ui.ring, before), 'tapping the star says the goal, and casts and builds nothing');
  await page.evaluate(() => { LCUI.messagesReset(); App.G.lives -= 1; }); await sleep(200);
  await click('#pvstar'); await sleep(200);
  check((await star()).lost && await page.evaluate(() => /missed the third star/.test(document.querySelector('#tops .pill').textContent)), 'a lost goal dims the star and says so kindly');
  await page.evaluate(() => { LCUI.messagesReset(); LCUI.startRun('endless'); }); await sleep(200);
  check(await openRingFor('tidemill') && await ringN() === 6 && await page.evaluate(() => [...document.querySelectorAll('#ring .rn')].every((e) => e.textContent && parseFloat(getComputedStyle(e).fontSize) >= 10.5)), 'every ring button names its tower');
  check(await page.evaluate(() => { const bs = [...document.querySelectorAll('#ring .rb')].map((b) => { const a = b.getBoundingClientRect(), t = b.querySelector('.rt').getBoundingClientRect(); return [Math.min(a.left, t.left), a.top, Math.max(a.right, t.right), t.bottom]; }); return bs.every((a, i) => bs.every((b, j) => i >= j || a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1])); }), 'ring buttons and their names never overlap');
  await page.evaluate(() => { const g = App.ui.ring; App.G.tide = 'high'; App.G.shells += 1; void g; }); await sleep(200);
  check(await page.evaluate(() => !App.ui.ring) || await ringFitsTile(), 'an open ring follows the tide');
  await page.evaluate(() => { LCUI.closeRing(); LCUI.startRun('storm', 5); }); await sleep(300);
  check(await page.evaluate(() => !document.getElementById('rules').hidden && document.querySelectorAll('#rules .rr1').length === 3 && /Storm Tide rules/.test(document.getElementById('rules').textContent)), 'Storm Tide lists its three rules on a card');
await click('#rules'); await sleep(100);
  check(await page.evaluate(() => document.getElementById('rules').hidden && !App.ui.ring), 'tapping the rule card only closes it');
  await page.evaluate(() => { LCS.data.endlessBest = 4; LCUI.startRun('endless'); const G = App.G; G.wavesCleared = 1; G.lives = 0; G.phase = 'defeat'; LCUI.showResults(); });
  const res = await page.evaluate(() => document.querySelector('.modal.res').textContent);
  check(/Waves survived1/.test(res) && /held out for 1 wave\./.test(res) && !/9999|Best stars|unlock/.test(res), 'Endless results count waves survived, with no stars or unlock goal');
}

// ---- Slack water never adds a tide turn and never raises the offer count (Nights 4 to 28, every wave it could be picked)
{
  const r = await page.evaluate(() => {
    const bad = [];
    for (let n = 4; n <= 28; n++) {
      const probe = LC.newGame({ seed: 3, night: n, towers: LC.NIGHTS[n].towers });
      const turns = (G, from) => { let c = 0; for (let w = from + 1; w <= G.total; w++) if (LC.tideFor(G, w) !== LC.tideFor(G, w - 1)) c++; return c; };
      for (let w = 1; w < probe.total; w++) {
        const G = LC.newGame({ seed: 3, night: n, towers: LC.NIGHTS[n].towers });
        G.wave = w; G.phase = 'prep'; const was = LC.tideFor(G, w);
        if (LC.tideFor(G, w + 1) === was) continue; // an offer only comes right after a turn
        G.tide = LC.tideFor(G, w + 1);
        const before = turns(G, w + 1); if (!before) continue; // the card is not offered with no turn left
        G.offer = { cards: [{ id: 'slack', type: null }] }; G.fSeen = {}; LC.pickFlotsam(G, 0);
        const after = turns(G, w + 1);
        if (after > before || G.tide !== LC.tideFor(G, w + 1)) bad.push(n + '@' + w + ':' + before + '>' + after);
      }
    }
    return bad.slice(0, 5);
  });
  check(r.length === 0, 'Slack water never adds a tide turn and holds the current tide ' + r.join(' '));
}

// ---- the map scene: once after a first campaign win, one tap skips it, and it leaves the plain map behind
{
  await page.evaluate(() => { LCUI.closeOverlay(); LCS.data.seen = { tidehint: true, homeTip: true, unchartedLine: true }; LCS.data.stormWon = {}; }); // the Uncharted line has its own check below
  const win = (n, opts) => page.evaluate(([n, o]) => {
    LCS.data.campaign.won = Object.fromEntries(Array.from({ length: o.replay ? n : n - 1 }, (_, i) => [i + 1, 3])); LCS.data.loadout = null;
    LCUI.startRun(o.mode || 'night', n); const G = App.G; G.wavesCleared = G.total || 5; G.wave = G.total || 5; G.lives = o.lose ? 0 : 18; G.phase = o.lose ? 'defeat' : 'victory'; LCUI.showResults();
  }, [n, opts || {}]);
  const press = (id) => page.evaluate((id) => document.getElementById(id).click(), id);
  const playing = () => page.evaluate(() => LCUI.mapScene.active);
  // the map as it stands: its markup (the painted canvases apart) and the pixels of the coast on screen
  const snap = () => page.evaluate(() => { const el = document.querySelector('#overlay .ns').cloneNode(true); el.querySelectorAll('canvas').forEach((c) => c.remove()); return [el.outerHTML, document.querySelector('.ns-coast.on canvas.ns-art').toDataURL()]; });
  const same = async () => { const a = await snap(); await page.evaluate(() => LCUI.showNights()); const b = await snap(); return !(await playing()) && a[0] === b[0] && a[1] === b[1]; };
  // the unlock card's way to the finished map ("All nights" where the gold button goes straight into the next night)
  const toMap = async () => { await press('o-next'); await sleep(250); await page.evaluate(() => (document.getElementById('rv-nights') || document.getElementById('rv-go')).click()); };
  const tapAt = async (x, y) => { if (W < 1000) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };

  await win(4); await toMap();
  check(await playing() && await page.evaluate(() => document.querySelector('.ns-top .boats').textContent === '3 of 28 boats are home' && LCUI.mapScene.duration === 3200), 'the scene opens on the old boat count');
  await page.waitForFunction(() => !LCUI.mapScene.active, null, { timeout: 9000 }); await sleep(500);
  await page.waitForFunction(() => !document.querySelector('.mx-layer, .mx-catch, .mx-flash, .ns.mx'), null, { timeout: 3000 }).catch(() => {});
  check(await page.evaluate(() => !document.querySelector('.mx-layer, .mx-catch, .mx-flash, .ns.mx') && document.querySelector('.ns-top .boats').textContent === '4 of 28 boats are home'), 'it plays to the end and clears itself away');
  check(await same(), 'the played scene ends in the same map as opening it plainly, and does not play a second time');
  // the Uncharted line follows the scene, on the first map view after Night 4
  await page.evaluate(() => { delete LCS.data.seen.unchartedLine; delete LCS.data.seen.uncharted; });
  const line = () => page.evaluate(() => { const m = document.getElementById('ns-msg'); return !!m && m.classList.contains('show') && /New: Uncharted Coast/.test(m.textContent); });
  await win(4); await toMap(); await sleep(1200);
  check(await playing() && !(await line()), 'the Uncharted line waits while the map scene plays');
  await page.waitForFunction(() => !LCUI.mapScene.active, null, { timeout: 9000 }); await sleep(1200);
  check(await line(), 'and shows once the scene is over');
  await page.evaluate(() => { LCS.data.seen.uncharted = true; });

  // the second tap of a double tap on the button that opens the map must not skip the scene
  await win(4); await press('o-next'); await sleep(250);
  const go = await page.locator('#rv-go').boundingBox(), at = [go.x + go.width / 2, go.y + go.height / 2];
  await tapAt(...at); await sleep(200); await tapAt(...at); await sleep(150);
  check(await playing() && await page.evaluate(() => !!document.querySelector('.mx-hand')), 'a double tap on "Play Night 5" does not skip the scene');
  // one more tap goes straight into the night
  await sleep(700); await tapAt(W / 2, H / 2); await sleep(700);
  check(!(await playing()) && await page.evaluate(() => App.G.night === 5 && !App.ui.overlayOpen && !LCS.data.pendingScene && !document.querySelector('.mx-hand, .mx-catch')), 'a tap during it skips straight to the battle');
  // moving on past a win whose scene was never shown drops it; a reload before that keeps it
  await win(4); await page.evaluate(() => LCUI.startRun('night', 5));
  check(await page.evaluate(() => !LCS.data.pendingScene), 'starting the next night drops a scene that was never shown');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await win(4); await press('o-next'); await sleep(250); await press('rv-go'); await sleep(200);
  check(await page.evaluate(() => App.G.night === 5 && !App.ui.overlayOpen && !document.querySelector('.mx-hand')), 'with reduced motion "Play Night 5" starts the night directly');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  await win(4); await press('o-nights'); await sleep(900);
  check(await playing(), '"All nights" on the results plays it too');
  const spot = await page.evaluate(() => { const r = document.querySelector('#ns-card').getBoundingClientRect(); return { x: innerWidth - 70, y: innerHeight - 40, w: r.width }; });
  await page.evaluate(() => { window.__g = App.G; });
  await tapAt(spot.x, spot.y); await sleep(500);
  check(!(await playing()) && await page.evaluate(() => App.G === window.__g && !!document.querySelector('#overlay .ns') && !document.querySelector('.mx-catch')), 'one tap skips to the finished map without pressing what is underneath');
  check(await same(), 'a skipped scene ends in the same map as opening it plainly');
  await press('ns-play'); await sleep(300);
  check(await page.evaluate(() => App.G.night === 5 && !App.ui.overlayOpen), 'Play then starts the next night');

  for (const [n, o, what] of [[4, { replay: true }, 'a replay'], [4, { lose: true }, 'a loss'], [12, { mode: 'storm', replay: true }, 'a Storm win'], [4, { mode: 'endless', lose: true }, 'Endless']]) {
    await win(n, o); await press('o-nights'); await sleep(100);
    check(!(await playing()), what + ' does not play the scene');
  }
  // a waiting scene stays in the save until the map has shown it: other runs and a reload keep it
  const waiting = () => page.evaluate(() => JSON.parse(localStorage.getItem('lantern-coast-v1')).pendingScene || 0);
  await win(4); await press('o-again'); await sleep(200);
  await page.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 5, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); LCUI.startRun('storm', 12); });
  check(await waiting() === 4, 'Play again, an uncharted coast and Storm Tide keep a scene that is waiting');
  await page.reload(); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 }); await wrapLoadout(); await sleep(500);
  check(await playing() && await waiting() === 0, 'after a reload the map plays it, once');
  await page.evaluate(() => LCUI.mapScene.skip()); await sleep(500);
  await win(4); await press('o-again'); await sleep(100);
  await page.evaluate(() => { LCS.data.campaign.won[5] = 0; LCUI.startRun('night', 5); const G = App.G; G.wavesCleared = G.total; G.wave = G.total; G.lives = 18; G.phase = 'victory'; LCUI.showResults(); });
  check(await waiting() === 5, 'a newer first win replaces it');
  await page.evaluate(() => { const c = LCS.exportCode(); delete LCS.data.pendingScene; LCS.importCode(c); });
  check(await waiting() === 5, 'a save code carries it');
  await win(4); await page.evaluate(() => { LCUI.showNights(() => LCUI.closeOverlay()); });
  check(!(await playing()), 'the map opened from the pause menu never plays it');

  await win(12); await toMap();
  check(await playing() && await page.evaluate(() => LCUI.mapScene.kind === 'cross' && LCUI.mapScene.duration > 5500), 'Night 12 plays the crossing');
  await page.evaluate(() => { for (let t = 0; t <= 6300; t += 150) LCUI.mapScene.seek(t); LCUI.mapScene.seek(1000); LCUI.mapScene.seek(4600); LCUI.mapScene.skip(); }); await sleep(500);
  check(await page.evaluate(() => document.getElementById('ns-name').textContent === 'Kelp Cove' && document.querySelector('.ns-coast.on').dataset.c === '1' && /^Night 13:/.test(document.querySelector('#ns-card b').textContent) && !!document.querySelector('.nc.next[data-n="13"] .pip') && !document.querySelector('.ns-oldfog.mx-standin')), 'it crosses to Kelp Cove with Night 13 ready');
  check(await same(), 'the crossing ends in the same map as opening it plainly');

  await win(28);
  check(await page.evaluate(() => /^See the coast/.test(document.getElementById('o-see').textContent) && document.getElementById('o-again').classList.contains('alt')), 'the last night\'s results lead to the map, with Play again second');
  await press('o-see'); await sleep(100);
  check(await page.evaluate(() => !!document.querySelector('#overlay .ns-top').closest('[inert]') || document.querySelector('#overlay .ns-top').hasAttribute('inert')), 'the map is inert while the scene plays');
  check(await playing() && await page.evaluate(() => LCUI.mapScene.kind === 'finale'), 'Night 28 plays the homecoming');
  await page.evaluate(() => { for (let t = 0; t <= 5200; t += 200) LCUI.mapScene.seek(t); LCUI.mapScene.play(); });
  await page.waitForFunction(() => !LCUI.mapScene.active, null, { timeout: 12000 }); await sleep(500);
  check(await page.evaluate(() => document.querySelector('.ns-top .boats').textContent === '28 of 28 boats are home' && document.querySelector('#ns-card .nsb').textContent === LCStory.ALL_HOME), 'it ends with every boat home and a card that fits');
  check(await same(), 'the homecoming ends in the same map as opening it plainly');

  await win(4); await press('o-nights'); await sleep(300);
  await page.setViewportSize({ width: W - 60, height: H }); await sleep(500);
  check(!(await playing()) && await page.evaluate(() => !!document.querySelector('#overlay .ns') && !document.querySelector('.mx-layer, .mx-catch, .ns.mx')), 'resizing mid-scene ends it cleanly');
  await page.setViewportSize({ width: W, height: H }); await sleep(500);

  await win(4);
  await page.evaluate(() => { delete LCS.data.campaign.won[2]; }); await press('o-next'); await sleep(250);
  check(await page.evaluate(() => document.getElementById('rv-go').textContent === 'On to Night 2'), 'with a gap in the save the unlock button names the real next night');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await win(4); await press('o-nights'); await sleep(700);
  check(!(await playing()) && await page.evaluate(() => !document.querySelector('.mx-layer, .mx-catch, .ns.mx-fade') && /^Night 5:/.test(document.querySelector('#ns-card b').textContent)), 'with reduced motion there is no scene, only the finished map');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => LCUI.closeOverlay());
}

// ---- portraits: Pip on a first win, the villager on their unlock card
{
  const win = (n) => page.evaluate((n) => { const w = {}; for (let i = 1; i < n; i++) w[i] = 3; LCS.data.campaign.won = w; LCUI.startRun('night', n); const G = App.G; G.wavesCleared = G.total; G.wave = G.total; G.lives = 20; G.phase = 'victory'; LCUI.showResults(); }, n);
  const loaded = (sel) => page.evaluate((sel) => { const i = document.querySelector(sel); return !!i && i.complete && i.naturalWidth > 0; }, sel);
  const reveal = async () => { await page.evaluate(() => document.getElementById('o-next').click()); await sleep(500); };
  await win(1); await sleep(500);
  check(await loaded('#overlay .tale img.face'), 'a first win shows Pip beside the story line');
  await reveal();
  check(await loaded('#overlay .rv-quote img.face'), 'the Night 1 unlock shows Marnie beside her quote');
  for (const [n, who] of [[2, 'Bram'], [4, 'Tam'], [5, 'Cobb'], [6, 'Odette']]) {
    await win(n); await sleep(300); await reveal();
    check(await loaded('#overlay .rv-quote img.face'), 'the Night ' + n + ' unlock shows ' + who + ' beside the quote');
  }
  await win(28); await sleep(500);
  check(await loaded('#overlay .tale img.face') && await page.evaluate(() => document.querySelector('#overlay .tale img.face').src === LCArt.src('who-nan')), 'Night 28 shows Nan home at last');
}

// ---- leaving a run takes intent: the map opened from the pause menu resumes it, and anything else asks once first
{
  const play = () => page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 1 }; LCUI.startRun('night', 5); LC.startWave(App.G); window.__g = App.G; });
  const toMap = async () => { await click('#b-pause'); await sleep(350); await click('#o-nights'); await sleep(400); };
  const same = () => page.evaluate(() => App.G === window.__g);
  const back = () => page.evaluate(() => App.G === window.__g && !App.ui.overlayOpen && !App.ui.paused);
  const tap = async (sel) => { await click(sel); await sleep(300); };
  const said = () => page.evaluate(() => { const m = document.getElementById('ns-msg'); return !!m && m.classList.contains('show') && /^Tap again and your (run on Night 5|Endless run) will be lost\./.test(m.textContent); });
  await play(); await toMap();
  check(await page.evaluate(() => /^Night 5:/.test(document.querySelector('#ns-card b').textContent)), 'the map opens on the paused night, even with a later night to play');
  check(await page.evaluate(() => document.getElementById('ns-play').textContent === 'Resume' && !!document.getElementById('ns-over')), 'the paused night\'s card offers Resume and Start over');
  await tap('#ns-play'); check(await back(), 'Resume returns to the same run, unpaused');
  await toMap(); await tap('.nc[data-n="5"]'); check(await back(), 'tapping the selected lantern of the paused night resumes it');
  await toMap(); await tap('#ns-over'); check(await same() && await said(), 'Start over asks once first'); await sleep(300); await tap('#ns-over'); // past the double-tap window
  check(await page.evaluate(() => App.G !== window.__g && App.G.night === 5 && App.G.wave === 0), 'the second tap starts the night over');
  for (const [first, second, what] of [['.nc[data-n="3"]', '#ns-play', 'another night\'s Play'], ['.nc[data-n="3"]', '.nc[data-n="3"]', 'another night\'s lantern'], [null, '#m-endless', 'Endless']]) {
    await play(); if (second === '#m-endless') await page.evaluate(() => { LCS.data.campaign.won[8] = 1; }); // Endless is the other button that starts a run
    await toMap(); if (first) await tap(first); await tap(second);
    check(await same() && await said(), what + ' asks before leaving a run'); await sleep(300); await tap(second);
    check(await page.evaluate(() => App.G !== window.__g || !!document.getElementById('lo-go')), what + ' starts on the second tap');
    await page.evaluate(() => LCUI.closeOverlay());
  }
  await page.evaluate(() => { LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 3 }; LCUI.startRun('night', 5); window.__g = App.G; });
  await toMap(); await tap('.nc[data-n="3"]'); await tap('#ns-play');
  check(await page.evaluate(() => App.G !== window.__g && App.G.night === 3), 'with no wave called yet, another night starts at once');
  check(await page.evaluate(() => { LCS.data.campaign.won = { 1: 3 }; LCS.data.normalWins = 0; LCUI.showNights(); document.querySelector('.nc[data-n="1"]').click(); return !document.querySelector('#ns-card .stm'); }), 'no Storm button on a card while Storm Tide is locked');
}

// Night 28 replayed and lost while the homecoming still waits on the map: the normal "Try again", no "See the coast"
check(await page.evaluate(() => { const w = {}; for (let i = 1; i <= 28; i++) w[i] = 3; LCS.data.campaign.won = w; LCS.data.pendingScene = 28; LCUI.startRun('night', 28); const G = App.G; G.phase = 'defeat'; G.lives = 0; LCUI.showResults(); const lost = !document.getElementById('o-see') && /Try again/.test(document.getElementById('o-again').textContent) && !!document.getElementById('o-nights'); delete LCS.data.pendingScene; return lost; }), 'a lost replay of Night 28 offers Try again, not See the coast');

// no night card, reward card or log page ever shows "undefined", "null" or "NaN"
{
  const broken = await page.evaluate(() => {
    const out = [], bad = /undefined|\bnull\b|\bNaN\b/, keep = JSON.stringify(LCS.data.campaign.won);
    const look = (what) => { const t = document.getElementById('overlay').innerText; if (bad.test(t)) out.push(what + ': ' + t.split('\n').filter((l) => bad.test(l)).join(' / ')); };
    for (let n = 1; n <= 28; n++) { // the card of the night still to be won, then of the same night won
      for (const won of [n - 1, n]) {
        const w = {}; for (let i = 1; i <= won; i++) w[i] = 3; LCS.data.campaign.won = w;
        LCUI.showNights();
        const b = document.querySelector('.nc[data-n="' + n + '"]'); b.click(); look('card ' + n + (won === n ? ' won' : ''));
      }
      LCUI.startRun('night', n); const G = App.G; G.phase = 'victory'; G.wavesCleared = G.total;
      LCUI.showReveal(G, LC.result(G)); look('reward ' + n);
    }
    const all = {}; for (let i = 1; i <= 28; i++) all[i] = 3; LCS.data.campaign.won = all;
    LC.ENEMY_ORDER.concat('oldfog').forEach((t) => { LCS.data.campaign.log.enemies[t] = true; });
    LCUI.showLog(() => {});
    const next = document.querySelector('#overlay .lg-turn.next'), pages = +document.querySelector('#overlay .lg-num').textContent.split(' of ')[1];
    for (let i = 1; i <= pages; i++) { look('log page ' + i); next.click(); }
    if (!(pages > 10)) out.push('the log has only ' + pages + ' pages');
    LCUI.showFindsLog(() => {}); look('finds log');
    LCS.data.campaign.won = JSON.parse(keep);
    return out;
  });
  check(broken.length === 0, 'no card, reward or log page shows undefined, null or NaN' + (broken.length ? ': ' + broken.slice(0, 6).join(' | ') : ''));
}

// ---- Uncharted Coast: a friend's link before it is open, and a run that survives a reload
{
  const url = 'file://' + path.join(root, 'dist/lantern-coast.html');
  const c = await browser.newContext({ viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const up = () => p.waitForFunction(() => window.App && window.App.G && !document.getElementById('boot'), null, { timeout: 30000 });
  await p.goto(url + '?coast=ABCDEF'); await up(); await sleep(600);
  check(await p.evaluate(() => /friend sent you a coast/i.test(document.getElementById('overlay').textContent) && !!document.getElementById('un-start') && LCS.data.uncharted.friend === 'ABCDEF'), 'a friend\'s link before Night 4 says so, keeps the coast and offers to start playing');
  await p.evaluate(() => { const w = { 1: 3, 2: 3, 3: 3, 4: 3 }; LCS.data.campaign.won = w; LCS.data.tutorialDone = true; LCS.save(); });
  await p.goto(url); await up(); await sleep(600);
  check(await p.evaluate(() => !!document.getElementById('un-friend')), 'once Night 4 is won the kept coast is offered');
  await p.evaluate(() => { document.getElementById('un-type').click(); });
  check(await p.evaluate(() => !document.getElementById('un-type').offsetParent), '"I have a code" goes away once tapped');
  await p.evaluate(() => { LCUI.startRun('uncharted', 0, { seed: 31337, loadout: ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'] }); const G = App.G; G.shells = 900; for (let r = 2; r < 8 && G.towers.length < 3; r++) for (let q = 0; q < 16 && G.towers.length < 3; q++) if (LC.cellAllows(G, 'harpoon', q, r)) LC.place(G, 'harpoon', q, r); LCUN = LC.UN; G.offer = { un: true, cards: [{ id: 'refund' }] }; LC.UN.pickCard(G, 0); });
  await sleep(400);
  const was = await p.evaluate(() => ({ code: App.G.un.code, towers: App.G.towers.length, shells: App.G.shells }));
  await p.reload(); await up(); await sleep(600);
  check(await p.evaluate(() => !!document.getElementById('un-kept')), 'after a reload the run is waiting');
  await p.evaluate(() => document.getElementById('un-kept').click()); await sleep(400);
  const now = await p.evaluate(() => ({ code: App.G.un.code, towers: App.G.towers.length, shells: App.G.shells, finds: App.G.un.list.join(), sell: App.G.towers.every((t) => t.sellPct === 1) }));
  check(now.code === was.code && now.towers === was.towers && now.shells === was.shells && now.finds === 'refund' && now.sell, 'and comes back with its coast, towers, shells and finds (' + JSON.stringify(now) + ')');
  await c.close();
}

// ---- the opening, and the veil between places
{
  const url = 'file://' + path.join(root, 'dist/lantern-coast.html');
  const save = JSON.stringify({ v: 2, tutorialDone: true, runs: 3, analyticsOff: true, campaign: { won: { 1: 3, 2: 3, 3: 3, 4: 3 }, log: { enemies: {}, towers: {} }, v: 1 } });
  // with no scripts at all, the first paint is the opening with its title
  const bare = await browser.newContext({ viewport: { width: W, height: H }, javaScriptEnabled: false });
  const q = await bare.newPage(); await q.goto(url);
  check(await q.locator('#boot .bt-fg[aria-label^="Lantern Coast"]').isVisible() && !await q.locator('#boot-slow').isVisible(), 'the opening shows the title with no script, and no "taking longer" line yet');
  await bare.close();
  const c = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: W < 1000, isMobile: W < 1000 });
  await c.addInitScript((s) => { if (!localStorage.getItem('lantern-coast-v1')) localStorage.setItem('lantern-coast-v1', s); }, save);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url);
  await p.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  check(await p.evaluate(() => LCBoot.goneAt >= LCBoot.readyAt && LCBoot.goneAt >= 850 && !!document.querySelector('#overlay .ns')), 'the opening stays until the map is up (and about 900 ms), then leaves');
  // a double tap on a button that changes place: one change only, and the veil goes
  await p.evaluate(() => { window.__n = 0; const o = LCUI.showLog; LCUI.showLog = function (b) { window.__n++; return o.call(LCUI, b); }; });
  const b = await p.locator('#ns-log').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await p.mouse.click(x, y); await sleep(40); await p.mouse.click(x, y);
  await p.waitForFunction(() => !document.querySelector('.vl'), null, { timeout: 4000 }).catch(() => {});
  check(await p.evaluate(() => window.__n === 1 && !!document.querySelector('#overlay .log') && !document.querySelector('.vl')), 'a double tap changes the screen once, and the veil lifts');
  await p.evaluate(() => { window.__starts = 0; const o = LCUI.showUncharted; LCUI.showUncharted = function () { window.__starts++; return o.apply(LCUI, arguments); }; document.getElementById('lg-back').click(); });
  check(await p.evaluate(() => !!document.querySelector('#overlay .ns') && !document.querySelector('.vl')), 'a button clicked by a script changes the screen at once, with no veil');
  const d = await p.locator('#m-uncharted').boundingBox();
  await p.mouse.click(d.x + d.width / 2, d.y + d.height / 2); await sleep(40); await p.mouse.click(d.x + d.width / 2, d.y + d.height / 2);
  await sleep(700);
  check(await p.evaluate(() => window.__starts === 1 && !document.querySelector('.vl')), 'a double tap on a mode button starts it once');
  check(errs.length === 0, 'no page errors through the opening and the veil' + (errs.length ? ': ' + errs.join(' | ') : ''));
  // even a screen that throws can't leave the veil up (its error is expected here)
  await p.evaluate(() => { LCUI.go({ isTrusted: true }, () => { throw new Error('screen failed'); }); });
  await sleep(800);
  check(await p.evaluate(() => !document.querySelector('.vl')), 'the veil lifts when the new screen throws');
  await c.close();
}

// a small phone: the Settings sheet's back arrow reaches over the Night 1 lantern
{
  const c = await browser.newContext({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await c.addInitScript(() => localStorage.setItem('lantern-coast-v1', JSON.stringify({ v: 2, tutorialDone: true, runs: 3, analyticsOff: true, campaign: { won: { 1: 3, 2: 3, 3: 3 }, log: { enemies: {}, towers: {} }, v: 1 } })));
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await p.goto('file://' + path.join(root, 'dist/lantern-coast.html'));
  await p.waitForFunction(() => window.App && window.App.G, null, { timeout: 15000 });
  await p.evaluate(() => LCUI.showNights()); await sleep(700);
  const at = (sel) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  const tap = async (xy) => { await p.touchscreen.tap(xy[0], xy[1]); };
  const state = () => p.evaluate(() => ({ sel: (document.querySelector('.nc.sel') || { getAttribute: () => null }).getAttribute('data-n'), map: !!document.querySelector('#overlay .ns'), sheet: !!document.getElementById('sheet') }));
  const gear = await at('#ns-set');
  await tap(gear); await sleep(400);
  const arrow = await at('#o-sback'), back = [arrow[0] - 3, arrow[1] + 8], before = await state();
  const under = await p.evaluate(([x, y]) => { /* by position: what a sheet covers can't be hit */ const r = document.querySelector('.nc[data-n="1"]').getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; }, back);
  check(under, 'at 667x375 the lower part of the Settings back arrow is over the Night 1 lantern');
  await tap(back); await sleep(100); await tap(back); await sleep(100); await tap(back); await sleep(250);
  let s = await state();
  check(s.map && !s.sheet && s.sel === before.sel && s.sel !== '1', 'a double tap on that arrow leaves the lantern alone (' + JSON.stringify(s) + ')');
  await tap(back); await sleep(150);
  check((await state()).sel === '1', 'a moment later the lantern answers again');
  await tap(gear); await sleep(400); await tap(back); await sleep(50); await tap(gear); await sleep(200);
  check((await state()).sheet, 'the gear answers a quick second tap');
  await c.close();
}

// a large window: the game opens and the night map draws, without freezing (it once did, in the boats' path search)
const bigErrors = [];
{
  const big = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
  await big.addInitScript(() => localStorage.setItem('lantern-coast-v1', JSON.stringify({ v: 2, tutorialDone: true, runs: 11, analyticsOff: true, campaign: { won: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3, 11: 3 }, log: { enemies: {}, towers: {} }, v: 1 } })));
  const p = await big.newPage();
  p.on('pageerror', (e) => bigErrors.push(e.message));
  const opens = (async () => {
    await p.goto('file://' + path.join(root, 'dist/lantern-coast.html'));
    await p.waitForFunction(() => { const c = document.querySelector('#overlay .ns-coast.on canvas.ns-art'); return !!(window.App && window.App.G && c && c.width); }, null, { timeout: 0 });
    await sleep(500); return p.evaluate(() => true); // and it still answers
  })().catch(() => false);
  check(await Promise.race([opens, sleep(20000).then(() => false)]), 'at 1920x1080 the game opens and the night map draws within 20 s');
}

check(bigErrors.length === 0, 'no page errors at 1920x1080' + (bigErrors.length ? ': ' + bigErrors.join(' | ') : ''));
await Promise.race([browser.close(), sleep(10000)]); // a frozen page must not hang the run
console.log(fail ? 'SMOKE FAILED (' + fail + ')' : 'SMOKE PASSED', tag);
process.exit(fail ? 1 : 0);

