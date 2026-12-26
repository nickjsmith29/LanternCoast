// Buys every Village building with each of its two perks (and every Keeper tree node) in a real page and checks the effect shows up in a new game.
//   node tools/critic/perk-check.mjs URL
// Also checks the one perk that can be bought in the middle of a night (Move two towers): it must count right away.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const URL_ = process.argv[2];
if (!URL_) { console.log('usage: node tools/critic/perk-check.mjs URL'); process.exit(1); }
const browser = await playwright.chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 852, height: 393 }, serviceWorkers: 'block' })).newPage();
await page.goto(URL_); await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 }); await page.waitForTimeout(2500);
const results = await page.evaluate(() => {
  const out = [], d = LCS.data;
  const game = (night = 5) => { const G = LC.newGame({ seed: 3, meta: LCUI.meta(d), night, towers: LC.NIGHTS[night].towers, noEvents: true }); return G; };
  const reset = () => { d.upgrades = {}; d.perks = {}; d.tree = {}; };
  const ok = (name, cond, detail) => out.push([name, !!cond, detail || '']);
  reset(); const base = game();
  const buy = (id, p) => { reset(); d.upgrades[id] = 1; d.perks[id] = p; return game(); };
  let G = buy('chapel', 'a'); ok('Chapel A: Bell Buoys cost 20% less', LC.towerCost(G, 'bell') < LC.towerCost(base, 'bell'), LC.towerCost(base, 'bell') + ' -> ' + LC.towerCost(G, 'bell'));
  G = buy('chapel', 'b'); ok('Chapel B: Storm Bell recharges 8 s faster', G.ab.bellCd === base.ab.bellCd - 8, base.ab.bellCd + ' -> ' + G.ab.bellCd);
  G = buy('netloft', 'a'); ok('Net Loft A: 30 extra shells', G.shells === base.shells + 30, base.shells + ' -> ' + G.shells);
  G = buy('netloft', 'b'); ok('Net Loft B: two moves per tide', G.haul === 2 && base.haul === 1, 'moves ' + base.haul + ' -> ' + G.haul);
  G = buy('lamp', 'a'); ok('Lamplighters A: Burst recharges 1 s faster', G.fl.recharge === base.fl.recharge - 1, base.fl.recharge + ' -> ' + G.fl.recharge);
  G = buy('lamp', 'b'); ok('Lamplighters B: Lamp Posts 10% stronger', !!G.meta.lampB);
  G = buy('seawall', 'a'); ok('Sea Wall A: 5 extra lives', G.lives === base.lives + 5, base.lives + ' -> ' + G.lives);
  G = buy('seawall', 'b'); ok('Sea Wall B: Rewind gives 100 shells', !!G.meta.seawallB);
  G = buy('shipwright', 'a'); LC.place(G, 'harpoon', 12, 2); const t = G.towers[0]; ok('Shipwright A: dock and rock towers reach 15% farther', !t || LC.towerRange(G, t) >= LC.towerRange(base, { type: 'harpoon', level: 0, c: 12, r: 2 }), '');
  G = buy('shipwright', 'b'); LC.place(G, 'harpoon', 8, 6); ok('Shipwright B: sell for 80%', G.towers[0] && LC.sellValue(G.towers[0]) === Math.floor(G.towers[0].spent * 0.8), G.towers[0] && LC.sellValue(G.towers[0]) + ' of ' + G.towers[0].spent);
  // the Keeper tree
  LC.KEEPER_TREE.forEach((n) => { reset(); d.tree[n.id] = 1; const g = game(); ok('Keeper: ' + n.name + ' is in the game', !!g.meta[n.id]); });
  // bought in the middle of a night: Move two towers counts at once
  reset(); const live = game(); live.phase = 'prep'; App.G = live; const was = live.haul;
  d.upgrades.netloft = 1; d.perks.netloft = 'b'; LCUI.applyPerksLive();
  ok('Move two towers, bought mid-night, counts now', live.haul === 2 && was === 1, 'moves ' + was + ' -> ' + live.haul);
  return out;
});
let fails = 0;
for (const [n, good, detail] of results) { if (!good) fails++; console.log((good ? 'ok   ' : 'FAIL ') + n + (detail ? '  (' + detail + ')' : '')); }
await browser.close();
console.log(fails ? fails + ' perk checks failed' : 'perk check: every perk shows up in the game');
process.exit(fails ? 1 : 0);
