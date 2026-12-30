// Does a price on show stay true when something changes it? Look at a tower, close it, take the offer, look at the same
// tower again, and hold the numbers against what Upgrade really takes and Sell really pays; then the same for the ring's
// build prices. Every washed-up card and every Uncharted find is taken this way. The panel once kept "Upgrade 90" after a
// card had made it free, because it was only written again when the tower changed.
//   node tools/critic/price-check.mjs URL
// Exit 1 on any wrong number.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const URL_ = process.argv[2];
if (!URL_) { console.log('usage: node tools/critic/price-check.mjs URL'); process.exit(2); }

function run() {
  const LC = window.LC, UI = window.LCUI, $ = (id) => document.getElementById(id), bad = [];
  const TOWERS = ['harpoon', 'net', 'mortar', 'lamppost', 'bell', 'foghorn'];
  const offers = [['none', null]].concat(LC.FLOTSAM_ORDER.map((id) => ['card', id]), LC.UN.CARD_ORDER.map((id) => ['find', id]));
  let looks = 0, changed = 0;
  // a run with two towers of the kind side by side (some finds care), looked at once
  function setUp(kind, type, level) {
    if (kind === 'find') UI.startRun('uncharted', 0, { seed: 1234, loadout: TOWERS.slice() });
    else UI.startRun('night', 12, { loadout: TOWERS.slice() });
    UI.closeOverlay(); UI.messagesReset(); UI.hideBubble();
    const G = window.App.G, U = window.App.ui; G.countdown = 999; G.countdownOn = false; G.noOffers = true; G.shells = 100000;
    if (!type) return { G, U };
    const made = [];
    for (let r = 2; r < LC.ROWS && made.length < 2; r++) for (let c = 2; c < LC.COLS && made.length < 2; c++) {
      if (!LC.cellAllows(G, type, c, r) || (made.length && Math.abs(c - made[0].c) + Math.abs(r - made[0].r) !== 1)) continue;
      const t = LC.place(G, type, c, r); if (t) made.push(t);
    }
    if (!made.length) for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (!made.length && LC.cellAllows(G, type, c, r)) made.push(LC.place(G, type, c, r));
    for (let k = 0; k < level; k++) LC.upgrade(G, made[0]);
    return { G, U, t: made[0] };
  }
  const read = () => ({ up: $('up-c').textContent, sell: $('sell-c').textContent });
  function take(G, kind, id) {
    if (kind === 'card') { G.offer = { cards: [{ id }] }; LC.pickFlotsam(G, 0); }
    if (kind === 'find') { G.offer = { un: true, cards: [{ id }] }; LC.UN.pickCard(G, 0); }
  }
  const nameOf = (kind, id) => (kind === 'card' ? 'card ' + LC.FLOTSAM[id].name : kind === 'find' ? 'find ' + LC.UN.CARDS[id].name : 'no offer');
  const show = (G, U, t) => { U.selected = t; UI.updateHud(G); };
  const shut = (G, U) => { U.selected = null; UI.updateHud(G); };
  for (const [kind, id] of offers) for (const type of TOWERS) for (const level of [0, 1]) {
    for (const press of ['b-up', 'b-sell']) {
      const { G, U, t } = setUp(kind, type, level); if (!t) continue;
      show(G, U, t); const was = read(); shut(G, U);
      take(G, kind, id);
      show(G, U, t); const now = read(); looks++; if (was.up !== now.up || was.sell !== now.sell) changed++;
      const before = G.shells;
      const where = nameOf(kind, id) + ', ' + LC.TOWER_DEFS[type].name + ' level ' + (level + 1);
      if (press === 'b-sell') {
        $('b-sell').click();
        const paid = G.shells - before;
        if (now.sell !== '+' + paid) bad.push(where + ': the panel says Sell ' + now.sell + ' and it pays ' + paid);
      } else {
        const choose = level === 1 && !!LC.TOWER_DEFS[type].alt;
        let said = null;
        if (choose) { $('b-up').click(); said = document.querySelector('#overlay .modal.br .sub'); said = said && said.textContent; UI.closeOverlay(); LC.upgrade(G, t, 0); }
        else $('b-up').click();
        const took = before - G.shells, shown = now.up === 'Free' ? 0 : +now.up;
        if (shown !== took) bad.push(where + ': the panel says Upgrade ' + now.up + ' and it takes ' + took);
        if (took === 0 && now.up !== 'Free') bad.push(where + ': a free upgrade reads "' + now.up + '", not "Free"');
        if (choose) { const want = took ? 'Either one costs ' + took + ' shells.' : 'Either one is free.'; if (!said || said.indexOf(want) < 0) bad.push(where + ': the final-upgrade choice says "' + said + '" and it takes ' + took); }
      }
    }
  }
  // the ring's build prices, looked at before and after
  for (const [kind, id] of offers) {
    const { G, U } = setUp(kind);
    const spot = (() => { for (let r = 2; r < LC.ROWS; r++) for (let c = 4; c < LC.COLS; c++) if (LC.cellAllows(G, 'harpoon', c, r)) return [c, r]; })();
    for (let c = 0; c < LC.COLS; c++) { let n = 0; for (let r = 0; r < LC.ROWS && n < 1; r++) if (LC.cellAllows(G, 'harpoon', c, r) && !(c === spot[0] && r === spot[1])) { LC.place(G, 'harpoon', c, r); n++; } if (G.towers.length >= 2) break; }
    UI.openRing(spot[0], spot[1]); UI.updateHud(G); UI.closeRing();
    take(G, kind, id);
    UI.openRing(spot[0], spot[1]); UI.updateHud(G); looks++;
    for (const b of document.querySelectorAll('#ring .rb')) {
      const type = b.dataset.type, said = b.querySelector('.rp b').textContent;
      const s = G.shells, free = G.freeTower, t = LC.place(G, type, spot[0], spot[1]); if (!t) continue;
      const took = s - G.shells; if (said !== (took ? String(took) : 'Free')) bad.push(nameOf(kind, id) + ', build ring: ' + LC.TOWER_DEFS[type].name + ' says ' + said + ' and takes ' + took);
      G.towers.pop(); G.grid[spot[1]][spot[0]] = null; G.shells = s; G.freeTower = free;
    }
    UI.closeRing();
  }
  return { bad, looks, changed };
}

const browser = await playwright.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
const won = {}; for (let i = 1; i <= 27; i++) won[i] = 3;
await ctx.addInitScript((save) => { localStorage.setItem('lantern-coast-v1', JSON.stringify(save)); localStorage.removeItem('lantern-coast-night-v1'); },
  { pearls: 0, tutorialDone: true, seen: { beam1: true, tideSwept: true, tideSpots: true, tidehint: true, haultip: true, bellHint: true, cast: true, 't-lamppost': true, 't-bell': true, 't-stormbell': true }, runs: 27, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, v: 2, analyticsOff: true, muted: true, musicOff: true });
const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push('page error: ' + e.message));
await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 });
await page.waitForFunction(() => { const b = document.getElementById('boot'); return !b || getComputedStyle(b).display === 'none'; }, null, { timeout: 20000 });
const r = await page.evaluate(run);
await browser.close();
for (const b of r.bad.concat(errors)) console.log('FAIL ' + b);
console.log(r.looks + ' looks before and after, ' + r.changed + ' with a price or value changed, ' + (r.bad.length + errors.length) + ' wrong');
if (!r.changed) { console.log('FAIL nothing changed any price: this check is looking at nothing'); process.exit(1); }
process.exit(r.bad.length + errors.length ? 1 : 0);
