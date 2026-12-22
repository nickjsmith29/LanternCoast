#!/usr/bin/env node
// Flotsam acceptance probe: how often each card is picked when shown (target: none above 50% or below 8%).
import { cfg } from './common.mjs';
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
cfg.dt = 1 / 30;
const shown = {}, picked = {}; let offers = 0;
for (const id of ['skilled', 'casual']) for (let n = 4; n <= 12; n++) for (let i = 0; i < 8; i++) {
  const r = runGame(personas().find(p => p.id === id), i, { night: n });
  for (const w of r.waves) if (w.offer) { offers++; w.offer.forEach(c => { shown[c] = (shown[c] || 0) + 1; }); if (w.pick) picked[w.pick] = (picked[w.pick] || 0) + 1; }
}
console.log('offers', offers);
for (const c of Object.keys(shown).sort()) console.log(c.padEnd(10), 'shown', String(shown[c]).padStart(4), 'picked', String(picked[c] || 0).padStart(4), ((100 * (picked[c] || 0)) / shown[c]).toFixed(0) + '%');
