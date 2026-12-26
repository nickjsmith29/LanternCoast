// Compares the shell value of every Flotsam offer: a gift that is worth plainly less than Salvage's 90 shells is not a real choice.
//   node tools/critic/gift-check.mjs
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const LC = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'sim.js'));
let bad = 0, checked = 0;
for (let n = 3; n <= 28; n++) {
  const G = LC.newGame({ seed: n, meta: {}, night: n, towers: LC.NIGHTS[n].towers, noEvents: true });
  // a typical mid-night state: two cheap towers and a little progress
  LC.place(G, 'harpoon', 8, 6); LC.place(G, 'harpoon', 8, 5);
  const dearest = Math.max(...G.towerSet.map((t) => LC.towerCost(G, t)));
  const dearestUp = Math.max(0, ...G.towers.map((t) => LC.upgradeCost(G, t) || 0));
  const value = { salvage: 90, driftwood: dearest, whetstone: dearestUp };
  for (let k = 0; k < 40; k++) {
    G.offers = k; G.fSeen = {}; G.fDeclined = {};
    for (const c of LC.makeOffer(G)) {
      if (value[c.id] === undefined) continue;
      checked++;
      if (value[c.id] < 90 * 0.95) { bad++; console.log('Night ' + n + ': ' + c.id + ' is worth about ' + value[c.id] + ' shells next to Salvage at 90'); break; }
    }
  }
}
console.log(bad ? bad + ' offers where one side is plainly worth less than Salvage' : 'gift check: every shell-valued gift offered is worth at least Salvage (' + checked + ' offers looked at)');
process.exit(bad ? 1 : 0);
