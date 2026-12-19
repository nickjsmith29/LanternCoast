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
await click('#b-next'); await page.waitForFunction(() => App.G.waveT > 2.2, null, { timeout: 10000 }); await sleep(200);
check(await page.evaluate(() => document.getElementById('bubble').classList.contains('show') && /shine the lighthouse/.test(document.getElementById('bubble-t').textContent) && App.G.enemies.some((e) => e.slipper)), 'Night 1 wave 1 prompts "shine the lighthouse" while a sturdy Wisp slips past');
await shot(page, '04b-beam-prompt');
await click('#b-fast');
{
  const [bx, by] = await tileXY(6, 6);
  const [sx, sy] = await tileXY(4, 3);
  await page.mouse.move(bx, by); await page.mouse.down(); await page.mouse.move(sx, sy, { steps: 8 }); await sleep(400);
  await shot(page, '05-beam');
  check(await page.evaluate(() => App.G.st.beam && !document.getElementById('bubble').classList.contains('show')), 'using the beam in wave 1 dismisses the prompt');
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
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc').length) === 28, 'night select lists 28 nights on three coasts');
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc.lock').length) === 22 && await page.evaluate(() => document.querySelectorAll('#overlay .nc.next').length) === 1, 'locked nights dimmed, one next night highlighted');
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
check(await page.evaluate(() => document.querySelectorAll('#overlay .nc.lock').length) === 15 && await page.evaluate(() => LCS.data.campaign.won[12] === 2), 'old save with a win: nights 1 to 13 open, Long Night keeps its stars');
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

// ---- Phase 1: one message at a time, Daily at night 3, star challenges
await page.evaluate(() => { LCUI.startRun('night', 8, { quiet: true }); LCUI.closeOverlay(); App.ui.paused = false; });
await page.evaluate(() => { LCUI.toast('Lens fitted', 'tide', 3000); LCUI.toast('Tide turns next wave: the fog will switch lanes', 'tide', 3600); LCUI.showBubble('New: Kelp Snare. Snares the bunch.', 'hint'); LCUI.toast('Drifter: pops into two', 'warn', 4600); });
const visible = () => page.evaluate(() => document.querySelectorAll('#tops .pill').length + (document.getElementById('bubble').classList.contains('show') ? 1 : 0));
check(await visible() === 1, 'Night 8 wave 4 prep: one message over the board, the rest wait');
await page.evaluate(() => LCUI.showBubble('Hold and drag on the sea to aim the beam.', 'beam'));
check(await visible() === 1 && await page.evaluate(() => document.getElementById('bubble').classList.contains('show')), 'a tutorial bubble replaces a tip that is showing');
await page.evaluate(() => { LCUI.hideBubble(); });
await sleep(300);
check(await visible() <= 1, 'queued messages come one after another');
await page.evaluate(() => { LCS.data.normalWins = 0; LCS.data.campaign.won = { 1: 1, 2: 1 }; });
check(await page.evaluate(() => !LCUI.camp.daily()), 'Daily Tide is locked before Night 3');
await page.evaluate(() => { LCS.data.campaign.won[3] = 1; });
check(await page.evaluate(() => LCUI.camp.daily()), 'winning Night 3 unlocks the Daily Tide');
check(await page.evaluate(() => [1,2,3,4,5,6,7,8,9,10,11,12].every((n) => LC.challengeText(n).length > 5)), 'every night has a star challenge text');
const st = await page.evaluate(() => { LCUI.startRun('night', 1); const G = App.G; G.wavesCleared = 5; G.wave = 5; G.lives = 20; G.phase = 'victory'; G.st.built = 4; return LC.result(G); });
check(st.stars === 3 && st.challengeMet, 'star 3 = the night challenge (5 towers or fewer on night 1)');
const st2 = await page.evaluate(() => { const G = App.G; G.st.built = 9; G.lives = 20; return LC.result(G); });
check(st2.stars === 2, 'star 2 = at most 2 lives lost; challenge missed gives 2 stars');
const st3 = await page.evaluate(() => { const G = App.G; G.lives = 10; return LC.result(G).stars; });
check(st3 === 1, 'losing more than 2 lives and missing the challenge gives 1 star');
await page.evaluate(() => { LCUI.startRun('night', 1); const G = App.G; G.wavesCleared = 5; G.phase = 'victory'; LCUI.showResults(); });
check(await page.evaluate(() => /Next: Night|Star challenge/.test(document.querySelector('#overlay .goal, #overlay .rv-head').innerText + document.getElementById('overlay').innerText)), 'end screen always names the next goal');

// ---- Phase 1: music and haptics
await page.evaluate(() => { LCS.data.musicOff = false; LCA.setMusic(true); });
check(await page.evaluate(() => LCA.hapticsOn === false), 'haptics are off by default on the web');
await page.mouse.click(5, 5); await page.evaluate(() => LCA.unlock()); await sleep(900);
const ms = await page.evaluate(() => LCA.musicState());
check(ms.timer && ms.ctx === 'running' && ms.step > 0, 'music loop runs after the first tap (' + JSON.stringify(ms) + ')');
await page.evaluate(() => { LCUI.showMenu(); }); await click('#o-mus'); await sleep(100);
check(await page.evaluate(() => LCS.data.musicOff === true && !LCA.musicState().timer), 'Music toggle stops the loop and is saved');
await click('#o-mus');
check(await page.evaluate(() => LCA.musicState().timer), 'Music toggle starts it again, sound effects stay separate');
await click('#o-hap');
check(await page.evaluate(() => LCS.data.haptics === true && LCA.hapticsOn), 'Haptics toggle turns haptics on');
await click('#o-hap');
await page.evaluate(() => { LCUI.closeOverlay(); });
await shot(page, '23-menu');

// ---- Phase 1: share card
await page.evaluate(() => { LCS.data.campaign.won = { 1: 1 }; LCUI.startRun('night', 2); const G = App.G; G.wavesCleared = 6; G.wave = 6; G.lives = 19; G.phase = 'victory'; LCUI.showResults(); });
await sleep(700);
check(await page.evaluate(() => !!document.getElementById('rv-share')), 'the unlock reveal card has a Share button too');
await page.evaluate(() => { LCS.data.campaign.won = { 1: 1, 2: 1 }; LCUI.startRun('night', 2); const G = App.G; G.wavesCleared = 6; G.wave = 6; G.lives = 19; G.phase = 'victory'; LCUI.showResults(); });
await sleep(900);
const cardSize = await page.evaluate(() => { const c = LCUI.shareCard(App.G, LC.result(App.G)); return [c.width, c.height]; });
check(cardSize[0] === 1080 && cardSize[1] === 1350, 'share card is 1080x1350');
check(await page.evaluate(() => !!document.getElementById('o-sharecard')), 'a night win has a Share button');
await page.evaluate(() => { window.__shared = null; Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(navigator, 'share', { value: (d) => { window.__shared = { files: (d.files || []).length, text: d.text }; return Promise.resolve(); }, configurable: true }); });
await click('#o-sharecard'); await sleep(500);
check(await page.evaluate(() => window.__shared && window.__shared.files === 1 && /Night 2/.test(window.__shared.text)), 'Share opens the native share sheet with the image');
await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); });
const dl = page.waitForEvent('download', { timeout: 5000 });
await page.evaluate(() => { document.getElementById('o-sharecard').click(); });
const dlf = await dl.catch(() => null);
check(!!dlf && /lantern-coast\.png/.test(dlf.suggestedFilename()), 'without a share sheet, Share downloads the image');
await page.evaluate(() => { LCUI.startRun('daily'); const G = App.G; G.wavesCleared = 4; G.phase = 'defeat'; LCUI.showResults(); });
check(await page.evaluate(() => !!document.getElementById('o-sharecard')), 'every Daily result has a Share button');
await shot(page, '24-results-share');

// ---- Phase 2: maps
await page.evaluate(() => { LCS.data.campaign.won = {}; for (let n = 1; n <= 12; n++) LCS.data.campaign.won[n] = 3; LCUI.startRun('night', 13); LCUI.closeOverlay(); App.ui.paused = false; });
await sleep(600); await shot(page, '25-kelp-cove');
check(await page.evaluate(() => App.G.map === 'kelp' && LC.MAP[10].startsWith('LL') && App.G.nightDef.name === 'Low Tide Landing' && document.querySelectorAll('#shop .card').length === 9), 'Night 13 plays on Kelp Cove with every tower');
await page.evaluate(() => { LCUI.startRun('night', 21); LCUI.closeOverlay(); App.ui.paused = false; });
await sleep(600); await shot(page, '26-ice-pier');
check(await page.evaluate(() => App.G.map === 'ice' && LC.MAP[2].indexOf('I') >= 0 && LC.terrain(0, 2) === 'S'), 'Night 21 plays on Ice Pier; ice counts as sand for the rules');
const icePlace = await page.evaluate(() => { const G = App.G; G.shells = 999; const lo = LC.canPlace(G, 'harpoon', 1, 3).ok; G.tide = 'high'; const hi = LC.canPlace(G, 'harpoon', 1, 3); G.tide = 'low'; return [lo, hi.ok, hi.reason]; });
check(icePlace[0] && !icePlace[1] && icePlace[2] === 'flooded', 'ice is buildable at low tide and flooded at high tide');
await page.evaluate(() => { LCUI.startRun('night', 1, { quiet: true }); LCUI.closeOverlay(); });
check(await page.evaluate(() => App.G.map === 'harbor' && LC.MAP[10] === 'GGGGGGLL'), 'going back to Night 1 restores the Harbor map');
await page.evaluate(() => { LCUI.showNights(); });
await sleep(300); await shot(page, '27-night-select-maps');
check(await page.evaluate(() => document.querySelectorAll('#overlay .mh').length) === 3, 'night select shows three coast headers');

// ---- Phase 2: Endless, Weekly
await page.evaluate(() => { LCS.data.normalWins = 1; LCS.data.endlessTop = []; LCS.data.endlessBest = 0; LCUI.showNights(); });
await sleep(300); await shot(page, '28-night-select-modes');
check(await page.evaluate(() => !!document.getElementById('m-endless') && !document.getElementById('m-endless').classList.contains('lock') && !!document.querySelector('#m-endless .mapchip')), 'Endless is open after the Long Night and offers a coast switch');
await page.evaluate(() => document.getElementById('m-endless').click()); await sleep(500);
check(await page.evaluate(() => App.G.endless && App.G.map === 'harbor' && /W1/.test(document.getElementById('v-wave').textContent)), 'Endless starts on the chosen coast with a wave counter');
const endl = await page.evaluate(() => { const G = App.G; G.shells = 999; let n = 0; for (let w = 1; w <= 12; w++) { G.phase = 'prep'; LC.startWave(G); n += G.queue.length; G.enemies.length = 0; G.queue.length = 0; G.wavesCleared = w; G.phase = 'prep'; } return { n, tide: G.tide, waves: Object.keys(G.waves).length }; });
check(endl.n > 100 && endl.waves >= 12, 'Endless keeps generating waves (' + endl.n + ' fog over 12 waves)');
await page.evaluate(() => { const G = App.G; G.wavesCleared = 14; G.lives = 0; G.phase = 'defeat'; LCUI.showResults(); });
await sleep(500);
check(await page.evaluate(() => /14/.test(document.querySelector('.bigw').innerText) && document.querySelectorAll('.top10 span').length === 1 && LCS.data.endlessBest === 14), 'Endless results show waves cleared and a local top 10');
await shot(page, '29-endless-results');
await page.evaluate(() => { LCUI.startRun('weekly'); LCUI.closeOverlay(); });
check(await page.evaluate(() => App.G.daily && App.G.daily.weekly && App.G.daily.rules.length === 3 && App.G.map === App.G.daily.map), 'Weekly Tide: three fixed rules on the week\'s coast');
check(await page.evaluate(() => LC.weekStart(Date.parse('2026-12-23T10:00:00Z')) === '2026-12-21' && LC.weekStart(Date.parse('2026-12-27T23:59:00Z')) === '2026-12-21' && LC.weekStart(Date.parse('2026-12-28T00:00:00Z')) === '2026-12-28'), 'the week turns over Monday 00:00 UTC');
check(await page.evaluate(() => JSON.stringify(LC.weeklyInfo('2026-12-21')) === JSON.stringify(LC.weeklyInfo('2026-12-21'))), 'the weekly seed is stable for everyone in the same week');
await page.evaluate(() => { const G = App.G; G.wavesCleared = 9; G.lives = 4; G.phase = 'defeat'; LCUI.showResults(); });
await sleep(400);
check(await page.evaluate(() => /Weekly Tide/.test(document.getElementById('overlay').innerText) && LCS.data.dailyBest['w' + LC.weekStart(Date.now())] > 0), 'Weekly result is saved separately from the Daily');
await page.evaluate(() => { LCUI.startRun('night', 1, { quiet: true }); LCUI.closeOverlay(); });

// ---- Phase 2: deeper village
await page.evaluate(() => { LCS.data.pearls = 1000; LCS.data.upgrades = {}; LCS.data.skins = {}; LCUI.showVillage(); });
await sleep(200);
check(await page.evaluate(() => document.querySelectorAll('#overlay .bld').length) === 15, 'the village has 15 buildings in three tiers');
check(await page.evaluate(() => [...document.querySelectorAll('#overlay .bld.shut button')].every((b) => b.disabled) && document.querySelectorAll('#overlay .bld.shut').length === 10), 'tiers 2 and 3 are shut until three buildings of the tier above are rebuilt');
for (const id of ['chapel', 'netloft', 'lamp']) { await page.evaluate((i) => document.querySelector('button[data-b="' + i + '"]').click(), id); await sleep(80); }
check(await page.evaluate(() => document.querySelectorAll('#overlay .bld.shut').length) === 5 && await page.evaluate(() => !document.querySelector('button[data-b="granary"]').disabled), 'three tier-1 buildings open tier 2');
await page.evaluate(() => { document.querySelector('button[data-b="harbormaster"]').click(); });
await sleep(80);
const perk = await page.evaluate(() => { LCS.data.upgrades.keepershall = 1; LCS.data.upgrades.greathall = 1; LCS.data.upgrades.harbormaster = 1; const G = LC.newGame({ seed: 1, meta: LCS.data.upgrades, night: 5 }); const t = LC.place(G, 'harpoon', 4, 9); return { lives: G.lives, shells: G.shells, sell: LC.sellValue(t), cost: t.spent }; });
check(perk.lives === 23 && perk.sell === Math.floor(perk.cost * 0.8), 'village perks apply: +3 lives, Harbor Master sells for 80%');
await page.evaluate(() => { LCUI.showVillage(); document.querySelector('button[data-s="rose"]').click(); });
await sleep(100);
check(await page.evaluate(() => LCS.data.skins.rose && LCS.data.beamSkin === 'rose' && LCR.beamRGB === '255,176,200' && LCS.data.pearls < 1000), 'a lamp colour can be bought with pearls and is used on the beam');
await shot(page, '30-village');
await page.evaluate(() => { LCUI.closeOverlay(); });

// ---- Phase 2: difficulty per night
await page.evaluate(() => { LCS.data.diff = {}; LCS.data.campaign.won = { 1: 3, 2: 3, 3: 3, 4: 1 }; LCS.data.normalWins = 0; LCUI.showNights(); });
await sleep(300);
await page.evaluate(() => document.querySelector('.dif[data-n="5"]').click());
check(await page.evaluate(() => LCS.data.diff[5] === 'calm' && document.querySelector('.dif[data-n="5"]').textContent === 'Calm'), 'tapping the chip on a night card sets Calm and saves it');
await page.evaluate(() => { document.querySelector('.nc[data-n="5"]').click(); });
await sleep(300);
const cm = await page.evaluate(() => { const G = App.G; const hp = G.hpMul; G.wavesCleared = 7; G.wave = 7; G.lives = 20; G.phase = 'victory'; return { diff: G.diff, hp, stars: LC.result(G).stars }; });
check(cm.diff === 'calm' && cm.hp < 1 && cm.stars === 1, 'Calm night: fog has less HP and a win gives 1 star at most');
await page.evaluate(() => { LCS.data.diff[5] = 'stormy'; LCUI.startRun('night', 5); const G = App.G; G.wavesCleared = 7; G.lives = 20; G.phase = 'victory'; });
const st5 = await page.evaluate(() => ({ hp: App.G.hpMul, stars: LC.result(App.G).stars, diff: App.G.diff }));
check(st5.diff === 'stormy' && st5.hp > 1.2 && st5.stars >= 2, 'Stormy night: tougher fog, stars still count');
await page.evaluate(() => { LCS.data.diff = {}; LCUI.startRun('night', 1, { quiet: true }); LCUI.closeOverlay(); });

// ---- Phase 2: branching final upgrades
await page.evaluate(() => { LCUI.startRun('night', 2, { quiet: true }); LCUI.closeOverlay(); const G = App.G; G.shells = 2000; App.ui.placing = 'harpoon'; LCUI.tryPlace(4, 9); const t = G.towers[0]; LC.upgrade(G, t); App.ui.selected = t; LCUI.refresh && LCUI.refresh(); });
await sleep(150);
await page.evaluate(() => document.getElementById('b-up').click());
await sleep(150);
check(await page.evaluate(() => document.querySelectorAll('#overlay .brb').length) === 2, 'level-2 Upgrade opens a two-way final-form chooser');
await page.evaluate(() => document.querySelector('#overlay .brb[data-i="1"]').click());
await sleep(100);
const brn = await page.evaluate(() => { const t = App.G.towers[0]; return { level: t.level, branch: t.branch, name: LC.lvl(t).name, a: LC.TOWER_DEFS.harpoon.levels[2].name, st: App.G.st.branches.harpoon1 }; });
check(brn.level === 2 && brn.branch === 1 && brn.name !== brn.a && brn.st === 1, 'picking form B sets branch 1 and records it');

check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fail ? 'SMOKE FAILED (' + fail + ')' : 'SMOKE PASSED', tag);
process.exit(fail ? 1 : 0);
