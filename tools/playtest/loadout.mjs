#!/usr/bin/env node
// Loadout probe: how different six-tower picks do on one night. Usage: node tools/playtest/loadout.mjs [night] [runs] [persona]
import { personas } from './bots.mjs';
import { runGame } from './runner.mjs';
const night = +(process.argv[2] || 11), runs = +(process.argv[3] || 6), pid = process.argv[4] || 'skilled';
const p = personas().find(x => x.id === pid);
const SETS = {
  control: ['net', 'kelp', 'harpoon', 'mortar', 'bell', 'crabpot'],
  nolamp: ['harpoon', 'mortar', 'net', 'bell', 'tidemill', 'crabpot'],
  hornless: ['harpoon', 'mortar', 'net', 'bell', 'kelp', 'lamppost'],
  crabby: ['harpoon', 'net', 'bell', 'crabpot', 'kelp', 'tidemill'],
  lamp: ['harpoon', 'mortar', 'net', 'bell', 'lamppost', 'crabpot'],
  horn: ['harpoon', 'mortar', 'net', 'bell', 'foghorn', 'crabpot'],
  nomortar: ['harpoon', 'net', 'bell', 'kelp', 'crabpot', 'tidemill'],
};
for (const [name, loadout] of Object.entries(SETS)) {
  const rs = []; for (let i = 0; i < runs; i++) rs.push(runGame(p, i, { night, loadout }));
  const w = rs.filter(r => r.won).length, lv = rs.reduce((a, r) => a + r.lives, 0) / rs.length;
  console.log(name.padEnd(8), pid, 'night', night, 'wins', w + '/' + runs, 'lives', lv.toFixed(1));
}
