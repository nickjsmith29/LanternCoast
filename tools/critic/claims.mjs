// The claims register: every player-facing promise, mapped to a behavioural test. Used by claims-check.mjs.
//
// REGISTER (bottom of this file) holds the EXACT text each test was written for. New or reworded text has no
// entry and fails as "unverified claim": write or extend a test, then add the new text with its test name.
// A test gets report(kind, where, says, really); kind is 'mismatch' or 'misleading'. Expected values come from
// running the sim (place towers, send fog, measure), never from the constant the sentence was written from.
// Entries starting 'flavour:' or 'unchecked:' carry the reason no sim test applies.

import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const SRC = process.env.LC_SRC ? path.resolve(process.env.LC_SRC) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');

export function makeTests(env) {
  const { LC, Story, ui, LCE, srcText } = env;
  const DT = 1 / 30;
  const ALL = LC.ALL_TOWERS;
  const NIGHT = (n) => LC.NIGHTS[n];
  const f1 = (x) => +(+x).toFixed(2);
  const pc = (x) => Math.round(x * 100) + '%';
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

  // ---------- harness ----------
  function mk(o = {}) {
    const G = LC.newGame(Object.assign({ seed: 7, towers: ALL, noEvents: true }, o));
    G.shells = 100000; G.noOffers = true;
    return G;
  }
  // a fog that stands still at (x, y), with as much health as we like
  function foe(G, type = 'drifter', x = 8, y = 4, hp = 1e7) {
    G.phase = 'wave'; if (!G.wave) G.wave = 1;
    G.queue = [{ t: -1, type }];
    LC.step(G, 1e-6);
    const e = G.enemies[G.enemies.length - 1];
    e.R = { pts: [{ x, y }, { x: x + 1e-7, y }], cum: [0, 100], len: 100, d0: { dx: 1, dy: 0 }, d1: { dx: 1, dy: 0 }, cells: {} };
    e.s = 50; e.x = x; e.y = y; e.speedMul = 1e-9;
    if (hp) { e.hp = e.maxhp = hp; }
    G.queue = [{ t: 1e12, type: 'wisp' }];
    return e;
  }
  const still = (e, x, y) => { e.R.pts = [{ x, y }, { x: x + 1e-7, y }]; e.x = x; e.y = y; };
  function run(G, secs, each, dt = DT) { for (let i = 0, n = Math.round(secs / dt); i < n; i++) { LC.step(G, dt); if (each) each(i * dt); } }
  function cells(G, type, pred) {
    const out = [];
    for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.canPlace(G, type, c, r).ok && (!pred || pred(c, r))) out.push([c, r]);
    return out;
  }
  // place a tower on a cell that has room to the east for a test fog at distance d
  function put(G, type, level = 0, branch = 0, pred) {
    const list = cells(G, type, pred);
    if (!list.length) return null;
    const [c, r] = list.find((q) => q[0] >= 4 && q[0] <= 10 && q[1] >= 2 && q[1] <= 5) || list[0];
    const t = LC.place(G, type, c, r);
    while (t.level < level) if (!LC.upgrade(G, t, branch)) break;
    return t;
  }
  // hits on one stationary fog over `secs`: damage per hit and hits per second
  function measureHits(G, e, secs = 40) {
    let last = e.hp, n = 0, sum = 0, first = null, lastT = 0, max = 0;
    run(G, secs, (t) => { const d = last - e.hp; last = e.hp; if (d > 0.01) { n++; sum += d; max = Math.max(max, d); if (first === null) first = t; lastT = t; } }, 1 / 240); // fine steps, so a fire rate is not rounded to whole frames
    return { n, dmg: n ? sum / n : 0, max, rate: n > 1 ? (n - 1) / (lastT - first) : 0, total: sum };
  }
  const KINDS = [['harpoon', [0, 1, 2], 1], ['net', [0, 1, 2], 1], ['mortar', [0, 1, 2], 1], ['bell', [0, 1, 2], 1], ['lamppost', [0, 1, 2], 1], ['foghorn', [0, 1, 2], 1], ['tidemill', [0, 1, 2], 1], ['kelp', [0, 1, 2], 1], ['crabpot', [0, 1, 2], 1]];
  const variants = (type) => [[0, 0], [1, 0], [2, 0], [2, 1]];
  function placeKind(G, type, level, branch) {
    if (type === 'crabpot') G.tide = 'high';
    return put(G, type, level, branch);
  }
  // shots per second of a harpoon `dist` tiles to the side of whatever sits at its side
  function fireRate(G, t, dist = 1.5) {
    const e = foe(G, 'drifter', t.x + dist, t.y);
    const m = measureHits(G, e, 60);
    e.dead = true;
    return m.rate;
  }
  // play a whole night, killing every fog the moment it shows: rewards, clear bonuses and tide turns are the sim's own
  // the night keep.js puts away and lays over a new one is the night that was left: same wave next, nothing counting down
  function keptGame(G) {
    const box = { LCS: { nightRead: () => null, nightWrite() {}, nightDrop() {} } };
    vm.runInNewContext(fs.readFileSync(path.join(SRC, 'keep.js'), 'utf8'), { window: box });
    G._keep = { mode: 'night', night: G.night };
    const k = JSON.parse(JSON.stringify(box.LCKeep.pack(G)));
    box.LCKeep.fits(LC, k);
    const H = LC.newGame({ seed: 1, night: G.night, noEvents: true });
    box.LCKeep.apply(H, k);
    return H;
  }
  function playNight(G, onPrep) {
    let guard = 0;
    while (G.phase === 'prep' && guard++ < 40 && G.wave < Math.min(G.total, 30)) {
      if (!LC.startWave(G)) break;
      let k = 0;
      while (G.phase === 'wave' && k++ < 4000) { LC.step(G, 0.25); for (const e of G.enemies) LC.hit(G, e, 1e12); }
      if (G.phase === 'prep' && onPrep) onPrep(G);
      if (G.offer) G.offer = null;
    }
    return G;
  }
  function card(G, id) { G.offer = { cards: [{ id, type: null }] }; return LC.pickFlotsam(G, 0); }
  function bellCooldown(meta, withCard) {
    const G = mk({ meta, night: 13 });
    if (withCard) card(G, 'bellmetal');
    LC.castBell(G);
    let t = 0; while (!LC.bellReady(G) && t < 200) { LC.step(G, 0.1); t += 0.1; }
    return Math.round(t);
  }
  const wavesOf = (n) => {
    const G = LC.newGame({ seed: 1, night: n, noEvents: true });
    return G.waves.slice(1);
  };
  const counts = (n) => { const o = {}; for (const w of wavesOf(n)) for (const [t, c] of w) o[t] = (o[t] || 0) + c; return o; };
  const tideString = (n) => { const G = LC.newGame({ seed: 1, night: n, noEvents: true }); return range(1, G.total).map((w) => (LC.tideFor(G, w) === 'high' ? 'H' : 'L')).join(''); };
  const turnsIn = (s) => range(1, s.length - 1).filter((i) => s[i] !== s[i - 1]).length;
  const has = (n, type) => (counts(n)[type] || 0) > 0;

  const T = {};

  // ---------- towers ----------
  T.harpoon = (R) => {
    const G = mk(); const t = put(G, 'harpoon');
    const a = foe(G, 'drifter', t.x + 1.5, t.y), b = foe(G, 'drifter', t.x + 1.5, t.y + 0.2);
    a.s = 60; run(G, 10);
    const hit = [a, b].filter((e) => e.hp < e.maxhp).length;
    if (hit !== 1) R('mismatch', 'tower: Harpoon', 'one target at a time', hit + ' of 2 fog were hit');
    const rate = {}; for (const k of ['harpoon', 'mortar']) { const g = mk(); const q = put(g, k); rate[k] = measureHits(g, foe(g, 'drifter', q.x + 2, q.y), 30).rate; }
    if (!(rate.harpoon > rate.mortar * 2)) R('mismatch', 'tower: Harpoon', 'fires quickly', f1(rate.harpoon) + ' shots/s against the Mortar ' + f1(rate.mortar));
  };
  const hitOn = (kind, level, branch, type, netted) => {
    const G = mk({ night: 13 }); const t = put(G, kind, level, branch);
    const e = foe(G, type, t.x + 2, t.y);
    if (netted) { e.slowT = 1e9; e.slowF = 0.5; }
    return measureHits(G, e, 12).dmg;
  };
  T.puffFluff = (R) => {
    const plain = hitOn('harpoon', 0, 0, 'drifter'), puff = hitOn('harpoon', 0, 0, 'puff'), netted = hitOn('harpoon', 0, 0, 'puff', true);
    if (!(puff < plain)) R('mismatch', 'Puff / Harpoon tips', 'Puffs shrug off some Harpoon damage', 'Puff takes ' + f1(puff) + ', others ' + f1(plain));
    if (Math.abs(netted - plain) > 0.01) R('mismatch', 'Harpoon tip / Net tip', 'a netted Puff takes full damage', 'netted Puff takes ' + f1(netted) + ' of ' + f1(plain));
    if (puff > plain * 0.5 && /barely/.test(NIGHT(2).counter + srcText.ui.split('\n').filter((l) => /Harpoons barely/.test(l)).join(''))) R('misleading', 'Night 2 card, Puff advice', 'Harpoons barely scratch/hurt Puffs', 'an unslowed Puff takes ' + pc(puff / plain) + ' of a Harpoon shot (' + f1(puff) + ' of ' + f1(plain) + ')');
  };
  T.lance = (R) => {
    const lancePuff = hitOn('harpoon', 2, 0, 'puff'), lance = hitOn('harpoon', 2, 0, 'drifter'), lanceCr = hitOn('harpoon', 2, 0, 'crawler');
    if (lanceCr < lance - 0.01) R('mismatch', 'Harpoon Lance', 'pierces armor', 'Crawler takes ' + f1(lanceCr) + ' of ' + f1(lance));
    if (lancePuff < lance - 0.01) R('mismatch', 'Harpoon Lance', 'goes through', 'Puff takes ' + f1(lancePuff) + ' of ' + f1(lance));
    const reel = hitOn('harpoon', 2, 1, 'drifter'), reelCr = hitOn('harpoon', 2, 1, 'crawler');
    if (!(reelCr < reel)) R('mismatch', 'Harpoon Rapid Reel', 'can\'t pierce armor', 'Crawler takes full ' + f1(reelCr));
    const rate = (b, l) => { const G = mk(); const t = put(G, 'harpoon', l, b); return measureHits(G, foe(G, 'drifter', t.x + 2, t.y), 30).rate; };
    if (!(rate(1, 2) > rate(0, 1) * 1.2)) R('mismatch', 'Harpoon Rapid Reel', 'fires faster', f1(rate(1, 2)) + ' against level 2 ' + f1(rate(0, 1)));
  };
  // speed of a fog under a net, as a share of its free speed
  function nettedSpeed(level, branch, tar) {
    const G = mk({ night: 13 }); if (tar) card(G, 'tar');
    const t = put(G, 'net', level, branch); const e = foe(G, 'drifter', t.x + 1.5, t.y);
    run(G, 4); return e.slowT > 0 ? e.slowF : 1;
  }
  T.net = (R) => {
    const G = mk(); const t = put(G, 'net');
    const a = foe(G, 'drifter', t.x + 1.5, t.y), b = foe(G, 'drifter', t.x + 1.5, t.y + 0.4); run(G, 4);
    if (!(a.slowT > 0 && b.slowT > 0)) R('mismatch', 'tower: Net', 'slows down a whole group at once', 'only ' + [a, b].filter((e) => e.slowT > 0).length + ' of 2 slowed');
    const w = nettedSpeed(2, 0), bar = nettedSpeed(2, 1), l2 = nettedSpeed(1, 0);
    if (w > 0.35) R('mismatch', 'Weighted Net', 'drags fog almost to a stop', 'netted fog still moves at ' + pc(w));
    if (!(bar > w)) R('mismatch', 'Barbed Net', 'slows a bit less', 'netted speed ' + pc(bar) + ' against ' + pc(w));
    if (!(hitOn('net', 2, 1, 'drifter') > hitOn('net', 2, 0, 'drifter') * 1.5)) R('mismatch', 'Barbed Net', 'hurts much more', 'no clear damage gain');
    const bd = LC.TOWER_DEFS.net.alt.bd;
    if (bar > l2 && /a bit less/.test(bd)) R('misleading', 'Barbed Net card', bd, 'slows less than the level 2 net the player has now (' + pc(bar) + ' speed against ' + pc(l2) + ')');
    if (/less than your net does now/.test(bd) && !(bar > l2)) R('mismatch', 'Barbed Net card', bd, 'netted speed ' + pc(bar) + ' against ' + pc(l2) + ' now');
  };
  T.cardTar = (R) => {
    const said = /A (\d+)% slow becomes (\d+)%/.exec(LC.FLOTSAM.tar.desc), now = 1 - nettedSpeed(0, 0), with_ = 1 - nettedSpeed(0, 0, true);
    if (!said || Math.round(now * 100) !== +said[1] || Math.round(with_ * 100) !== +said[2]) R('mismatch', 'Flotsam card Tarred nets', LC.FLOTSAM.tar.desc, pc(now) + ' -> ' + pc(with_));
    for (const [l, b] of variants('net')) {
      const free = nettedSpeed(l, b), tar = nettedSpeed(l, b, true), gain = free - tar;
      if (gain < 0.145) R('mismatch', 'Flotsam card Tarred nets', LC.FLOTSAM.tar.desc, 'net level ' + (l + 1) + (l === 2 ? (b ? ' (Barbed)' : ' (Weighted)') : '') + ': netted speed ' + pc(free) + ' -> ' + pc(tar) + ', only ' + Math.round(gain * 100) + ' points more slow');
    }
  };
  function blastHits(level, branch, dist, fuse, type = 'drifter') {
    const G = mk({ night: 13 }); if (fuse) card(G, 'fuse');
    const t = put(G, 'mortar', level, branch);
    const a = foe(G, 'drifter', t.x + 2, t.y), b = foe(G, type, t.x + 2 + dist, t.y); a.s = 60;
    run(G, 6); return b.maxhp - b.hp;
  }
  const blastReach = (l, b, fuse) => { let d = 0.6; while (d < 3 && blastHits(l, b, d + 0.1, fuse) > 0) d += 0.1; return d; };
  T.mortar = (R) => {
    const slow = measureHits(...(() => { const G = mk(); const t = put(G, 'mortar'); return [G, foe(G, 'drifter', t.x + 2, t.y), 30]; })()).rate;
    if (slow > 0.6) R('mismatch', 'tower: Mortar', 'slow to fire', f1(slow) + ' shots a second');
    if (!(blastHits(0, 0, 0.5) > 0)) R('mismatch', 'tower: Mortar', 'blasts hit everything nearby', 'a fog 0.5 tiles away was missed');
    const w = hitOn('mortar', 0, 0, 'wisp'), d = hitOn('mortar', 0, 0, 'drifter');
    if (Math.abs(w / d - 0.5) > 0.05) R('mismatch', 'Mortar tip', 'Wisps take only half damage', pc(w / d));
    const G = mk(); const t = put(G, 'mortar'); const c = foe(G, 'crawler', t.x + 2, t.y); run(G, 6);
    if (!c.cracked) R('mismatch', 'Mortar tip', 'blasts split Crawler armor for good', 'armor not split');
    if (!(blastReach(2, 0) > blastReach(1, 0) + 0.3)) R('mismatch', 'Mortar Big Shell', 'a much wider blast', f1(blastReach(2, 0)) + ' tiles against ' + f1(blastReach(1, 0)));
    const rate = (l, b) => { const g = mk(); const q = put(g, 'mortar', l, b); return measureHits(g, foe(g, 'drifter', q.x + 2, q.y), 40).rate; };
    if (!(rate(2, 1) > rate(1, 0) * 2)) R('mismatch', 'Mortar Cluster Shells', 'fires much more often', f1(rate(2, 1)) + ' against ' + f1(rate(1, 0)));
    const sh = (crack) => { const g = mk(); const q = put(g, 'mortar'); const e = foe(g, 'shellback', q.x + 2, q.y); e.shell = e.maxshell = 1e6; run(g, 2.2); return 1e6 - e.shell; };
    const dr = hitOn('mortar', 0, 0, 'drifter'), s = sh();
    if (Math.abs(s / dr - 2) > 0.1) R('mismatch', 'Mortar / Shellback tips', 'double damage to shells', f1(s / dr) + ' times');
  };
  T.cardFuse = (R) => {
    const G = mk(); card(G, 'fuse'); const add = G.boost.fuse, desc = LC.FLOTSAM.fuse.desc;
    const part = { third: 1 / 3, fifth: 1 / 5 }, said = /about a (third|fifth) wider, and Big Shell's about a (third|fifth)/.exec(desc);
    for (const [l, b] of variants('mortar')) {
      const r = LC.lvl({ type: 'mortar', level: l, branch: b }).splash, a = blastReach(l, b), c = blastReach(l, b, true), want = said && part[said[l === 2 && b === 0 ? 2 : 1]];
      if (!(said && Math.abs(add / r - want) <= 0.04 && Math.abs(c - a - add) <= 0.11)) R('mismatch', 'Flotsam card Long fuses', desc, 'level ' + (l + 1) + ': a ' + r + ' blast gets ' + add + ' wider; fog is hit from ' + f1(a) + ' -> ' + f1(c));
    }
  };
  T.bell = (R) => {
    const G = mk(); const t = put(G, 'bell');
    const a = foe(G, 'drifter', t.x + 1.2, t.y), b = foe(G, 'snuffer', t.x - 1.5, t.y); run(G, 4);
    if (!(a.hp < a.maxhp && b.hp < b.maxhp)) R('mismatch', 'tower: Bell Buoy', 'hits all fog nearby and finds Snuffers', 'drifter hit: ' + (a.hp < a.maxhp) + ', snuffer hit: ' + (b.hp < b.maxhp));
    const g2 = mk(); if (cells(g2, 'bell').some(([c, r]) => LC.terrain(c, r) !== 'W')) R('mismatch', 'Bell Buoy tip', 'floats on the water', 'can be built off the water');
    const g3 = mk(); const q = put(g3, 'bell', 2, 0); const s = foe(g3, 'drifter', q.x + 1, q.y); run(g3, 1.5);
    if (!(s.stun > 0)) R('mismatch', 'Thunder Bell', 'stuns fog for a moment', 'no stun');
    const lit = (l, b2) => { const g = mk(); const u = put(g, 'bell', l, b2); const e = foe(g, 'snuffer', u.x + 1.5, u.y); run(g, 2); g.towers.length = 0; let k = 0; while (LC.isTargetable(g, e) && k < 5) { LC.step(g, 0.05); k += 0.05; } return k; };
    const rings = (l, b2) => { const g = mk(); const u = put(g, 'bell', l, b2); return measureHits(g, foe(g, 'drifter', u.x + 1, u.y), 30).rate; };
    if (!(rings(2, 1) > rings(2, 0))) R('mismatch', 'Tolling Bell', 'rings more often', 'no faster');
    const reaches = (l, b2) => { const g = mk(); const u = put(g, 'bell', l, b2); const e = foe(g, 'drifter', u.x + 2.1, u.y); run(g, 3); return e.hp < e.maxhp; };
    if (/reaches farther/.test(LC.TOWER_DEFS.bell.alt.bd) && !(reaches(2, 1) && !reaches(1, 0))) R('mismatch', 'Tolling Bell', LC.TOWER_DEFS.bell.alt.bd, 'no farther than the level before');
    if (/lit/.test(LC.TOWER_DEFS.bell.alt.bd) && lit(2, 1) <= lit(0, 0) + 0.05) R('misleading', 'Tolling Bell upgrade card', 'keeps Snuffers lit up', 'Snuffers stay lit ' + f1(lit(2, 1)) + ' s after leaving it, the same as every Bell Buoy (' + f1(lit(0, 0)) + ' s)');
  };
  T.bellDouse = (R) => {
    for (const map of Object.keys(LC.MAPS)) {
      const G = mk({ map }); G.tide = 'high';
      const lane = LC.ROUTE.high;
      const dist = ([c, r]) => { let d = 9; for (let s = 1.6; s < lane.len; s += 0.2) { const p = LC.pointAt(lane, s, {}); d = Math.min(d, Math.hypot(p.x - c - 0.5, p.y - r - 0.5)); } return d; };
      const spots = cells(G, 'bell').sort((a, b) => dist(a) - dist(b));
      let out = 0;
      for (const [c, r] of spots) {
        const g = mk({ map }); g.tide = 'high'; const t = LC.place(g, 'bell', c, r);
        const e = foe(g, 'snuffer', 1, 1); e.R = LC.ROUTE.high; e.s = 1.6; e.speedMul = 1;
        let dark = false; for (let k = 0; k < 900 && !e.dead && !dark; k++) { LC.step(g, 0.05); dark = t.doused > g.t; }
        if (dark) out++;
      }
      if (/Lamp Post helps/.test(LC.TOWER_DEFS.bell.tip)) { // the warning has to be true, and the advice has to work
        let safe = 0;
        for (const [c, r] of spots) {
          const g = mk({ map }); g.tide = 'high'; const t = LC.place(g, 'bell', c, r);
          const lamp = cells(g, 'lamppost', (c2, r2) => (c2 - c) * (c2 - c) + (r2 - r) * (r2 - r) <= 4)[0]; if (!lamp) continue; LC.place(g, 'lamppost', lamp[0], lamp[1]);
          const e = foe(g, 'snuffer', 1, 1); e.R = LC.ROUTE.high; e.s = 1.6; e.speedMul = 1;
          let dark = false; for (let k = 0; k < 900 && !e.dead && !dark; k++) { LC.step(g, 0.05); dark = t.doused > g.t; }
          if (!dark) safe++;
        }
        if (!out || !safe) R('mismatch', 'Bell Buoy tip, map ' + map, LC.TOWER_DEFS.bell.tip, out + ' tiles get put out, ' + safe + ' stay lit with a Lamp Post');
      } else if (spots.length && out > spots.length / 4) R('misleading', 'Bell Buoy tip (beside the sea lane, it catches Snuffers), map ' + map, 'finds Snuffers', 'on ' + out + ' of ' + spots.length + ' water tiles a passing Snuffer puts the Bell Buoy out, and a dark bell finds nothing for 5 s');
    }
  };
  // water cells from which a tower of this range reaches the stretch of a lane that is its own
  function laneCover(map, type, tide, rng) {
    const G = mk({ map }); G.tide = tide;
    const lane = LC.ROUTE[tide], other = LC.ROUTE[tide === 'low' ? 'high' : 'low'];
    return cells(G, type).filter(([c, r]) => {
      for (let s = 0; s < lane.len; s += 0.2) { const p = LC.pointAt(lane, s, {}), o = LC.pointAt(other, s, {}); if (Math.hypot(p.x - o.x, p.y - o.y) < 0.01) continue; if (Math.hypot(p.x - c - 0.5, p.y - r - 0.5) <= rng) return true; }
      return false;
    }).length;
  }
  T.bellLane = (R) => {
    for (const map of Object.keys(LC.MAPS)) if (!laneCover(map, 'bell', 'high', 1.8)) R('mismatch', 'Bell Buoy tip, map ' + map, 'place it in shallow water beside the sea lane', 'no water tile reaches the high-tide lane');
  };
  // does a tower of `lampL/B` at distance d speed up a harpoon / light a snuffer
  function lampSetup(level, branch, meta, boost) {
    const G = mk({ meta: meta || {}, night: 13 }); if (boost) card(G, 'lamps');
    return { G, lamp: put(G, 'lamppost', level, branch) };
  }
  function harpoonNear(G, lamp, dist) {
    const spots = cells(G, 'harpoon', (c, r) => Math.abs(Math.hypot(c - lamp.c, r - lamp.r) - dist) < 0.25);
    return spots.length ? LC.place(G, 'harpoon', spots[0][0], spots[0][1]) : null;
  }
  function lampBoostMeasured(level, branch, meta) {
    const a = mk({ night: 13 }); const t0 = put(a, 'harpoon'); const base = fireRate(a, t0);
    const G = mk({ meta: meta || {}, night: 13 }); const h = LC.place(G, 'harpoon', t0.c, t0.r);
    const near = cells(G, 'lamppost', (c, r) => Math.hypot(c - h.c, r - h.r) <= 1.5);
    const l = LC.place(G, 'lamppost', near[0][0], near[0][1]); while (l.level < level) LC.upgrade(G, l, branch);
    return fireRate(G, h) / base - 1;
  }
  T.lamp = (R) => {
    const g = [0, 1, 2].map((l) => lampBoostMeasured(l, 0));
    if (Math.abs(g[0] - 0.2) > 0.03) R('mismatch', 'tower: Lamp Post', 'towers near it fire 20% faster', 'measured ' + pc(g[0]));
    const alt = lampBoostMeasured(2, 1);
    if (!(g[1] > g[0] && g[2] > g[1] && alt > g[1])) R('mismatch', 'Lamp Post tip', 'each upgrade makes them fire even faster', g.map(pc).join(', ') + ', Searchlight ' + pc(alt));
    const { G, lamp } = lampSetup(0, 0); const e = foe(G, 'drifter', lamp.x + 0.8, lamp.y); run(G, 5);
    if (e.hp < e.maxhp) R('mismatch', 'tower: Lamp Post', 'it doesn\'t attack', 'it did damage');
    // Snuffers against a tower the lamp is speeding up
    const s = lampSetup(0, 0); const h = harpoonNear(s.G, s.lamp, 2);
    if (h) {
      const dx = h.x - s.lamp.x, dy = h.y - s.lamp.y, k = 1 + 0.8 / Math.hypot(dx, dy);
      const sn = foe(s.G, 'snuffer', s.lamp.x + dx * k, s.lamp.y + dy * k); run(s.G, 3);
      if (/can\'t hide/.test(LC.TOWER_DEFS.lamppost.desc + LC.TOWER_DEFS.lamppost.blurb) && h.buff > 0 && sn.hp === sn.maxhp) R('mismatch', 'Lamp Post description (ring, Keeper\'s Log, new-tower card)', 'Snuffers can\'t hide from towers near it', 'a Harpoon ' + f1(Math.hypot(dx, dy)) + ' tiles from the lamp is sped up but cannot shoot a Snuffer 0.8 tiles past it: the light reaches only 1.5 tiles, the speed-up 2');
      if (h.doused > s.G.t) R('mismatch', 'Lamp Post description', 'Snuffers can\'t put them out', 'sped-up tower was put out');
    }
    const c = lampSetup(0, 0), close = foe(c.G, 'snuffer', c.lamp.x + 1, c.lamp.y); run(c.G, 0.1);
    if (!LC.isTargetable(c.G, close)) R('mismatch', 'Lamp Post description', 'it shows Snuffers close by', 'a Snuffer 1 tile away stays hidden');
  };
  T.searchlight = (R) => {
    const dmg = (lampOn) => { const { G, lamp } = lampOn ? lampSetup(2, 1) : { G: mk({ night: 13 }), lamp: null }; const e = foe(G, 'drifter', lamp ? lamp.x + 1 : 8, lamp ? lamp.y : 4); run(G, 0.2); const h = e.hp; LC.hit(G, e, 100); return h - e.hp; };
    const lit = dmg(true);
    if (Math.abs(lit - 120) > 0.5) R('mismatch', 'Searchlight', 'fog in its light takes 20% more damage', 'a 100 hit did ' + f1(lit));
    const s = lampSetup(2, 1); const e = foe(s.G, 'drifter', s.lamp.x + 1, s.lamp.y); run(s.G, 0.2); const h = e.hp; e.snare = 2; e.sting = 100; run(s.G, 1);
    if (h - e.hp < 110 && /light takes/.test(LC.TOWER_DEFS.lamppost.alt.bd + srcText.ui)) R('misleading', 'Searchlight panel', 'fog in its light takes 20% more damage', 'Stinging Kelp (and the Burst) do no extra: 100/s sting did ' + Math.round(h - e.hp) + ' in 1 s');
  };
  T.cardLamps = (R) => {
    const reach = (boost) => { let best = 0; for (const d of [1, 1.4, 2, 2.2, 2.8, 3]) { const s = lampSetup(0, 0, {}, boost); const h = harpoonNear(s.G, s.lamp, d); if (h) { run(s.G, 0.1); if (h.buff > 0) best = Math.max(best, Math.hypot(h.c - s.lamp.c, h.r - s.lamp.r)); } } return best; };
    const light = (boost) => { let d = 0.5; while (d < 4) { const s = lampSetup(0, 0, {}, boost); const e = foe(s.G, 'snuffer', s.lamp.x + d + 0.1, s.lamp.y); run(s.G, 0.1); if (!LC.isTargetable(s.G, e)) break; d += 0.1; } return d; };
    const ring = (boost) => { const s = lampSetup(0, 0, {}, boost); return LC.towerRange(s.G, s.lamp); };
    const [a, b] = [reach(false), reach(true)];
    if (!/half again as far/.test(LC.FLOTSAM.lamps.desc) || Math.abs(Math.round(b) / Math.round(a) - 1.5) > 0.01) R('mismatch', 'Flotsam card Bright lamps', LC.FLOTSAM.lamps.desc, 'speed-up reach ' + f1(a) + ' -> ' + f1(b));
    if (!(b > a)) R('mismatch', 'Flotsam card Bright lamps', 'Lamp Posts reach farther', 'speed-up reach ' + f1(a) + ' -> ' + f1(b));
    if (!/speed up towers/.test(LC.FLOTSAM.lamps.desc) && (light(true) <= light(false) + 0.05 || ring(true) <= ring(false))) R('misleading', 'Flotsam card Bright lamps', 'Lamp Posts reach farther tonight', 'only the speed-up reaches farther (' + f1(a) + ' -> ' + f1(b) + ' tiles); the circle drawn on the board (' + f1(ring(true)) + ') and the light that reveals Snuffers (' + f1(light(true)) + ') do not change');
  };
  T.foghorn = (R) => {
    const G = mk(); const t = put(G, 'foghorn'); const t2 = cells(G, 'foghorn', (c, r) => Math.hypot(c - t.c, r - t.r) <= 1.5)[0];
    const e = foe(G, 'drifter', t.x + 1, t.y); let pushes = 0, last = e.s; const count = () => { if (e.s < last - 0.5) pushes++; if (e.s < 49) e.s = 50; last = e.s; };
    run(G, 1, count); if (t2) LC.place(G, 'foghorn', t2[0], t2[1]); run(G, 40, count);
    if (pushes !== 3) R('mismatch', 'Foghorn tip', 'push the same enemy up to 3 times', pushes + ' pushes with two horns');
    for (const br of [0, 1]) {
      const g = mk(); const q = put(g, 'foghorn', br ? 2 : 0, br); const w = foe(g, 'fogwhale', q.x + 1, q.y); let back = 0, l = w.s; run(g, 8, () => { if (w.s < l - 0.3) back++; l = w.s; });
      if (back) R('mismatch', 'Foghorn', 'giants only slow down', 'a giant was pushed');
      if (!(w.slowT > 0)) R('mismatch', br ? 'Siren' : 'Foghorn tip', br ? 'slows even giants' : 'giants only slow down', 'no slow on a giant');
      if (br && Math.abs(w.slowF - 0.5) > 0.01) R('mismatch', 'Siren', 'slows fog by 50%, even giants', 'giant speed ' + pc(w.slowF));
    }
    const far = (l) => { const g = mk(); const q = put(g, 'foghorn', l); const e2 = foe(g, 'drifter', q.x + 1, q.y); const h = e2.s; run(g, 0.5); return h - e2.s; };
    if (!(far(2) > far(1))) R('mismatch', 'Gale Horn', 'pushes fog back even farther', f1(far(2)) + ' against ' + f1(far(1)));
  };
  function millPay(level, branch, high, meta) {
    const G = mk({ meta: meta || {} }); const t = put(G, 'tidemill', level, branch); if (high) G.tide = 'high';
    G.phase = 'wave'; G.wave = 1; G.queue = []; const s = G.shells, m = G.millIncome; LC.step(G, DT); return G.millIncome - m;
  }
  T.tidemill = (R) => {
    for (const [l, b] of variants('tidemill')) { const d = millPay(l, b), w = millPay(l, b, true); if (!(d > 0 && w < d)) R('mismatch', 'Tide Mill', 'earns after every wave, less while flooded', 'level ' + (l + 1) + ': dry ' + d + ', flooded ' + w); }
    const G = mk(); let n = 0; for (const [c, r] of cells(G, 'tidemill')) if (LC.place(G, 'tidemill', c, r)) n++;
    if (n !== 2) R('mismatch', 'Tide Mill tip', 'you can have two a night', n + ' built');
    if (!(millPay(2, 0) > millPay(2, 1) && millPay(2, 0) > millPay(1, 0))) R('mismatch', 'Grand Mill', 'earns you the most shells', 'it does not');
  };
  T.sluice = (R) => {
    if (!(millPay(2, 1) < millPay(2, 0))) R('mismatch', 'Sluice', 'earns less', 'it does not');
    for (const map of Object.keys(LC.MAPS)) {
      const G = mk({ map }); const lane = LC.ROUTE.high; let useful = 0;
      for (const [c, r] of cells(G, 'tidemill')) { const g = mk({ map }); const t = LC.place(g, 'tidemill', c, r); LC.upgrade(g, t); LC.upgrade(g, t, 1); g.tide = 'high'; for (let s = 0; s < lane.len; s += 0.5) { const p = LC.pointAt(lane, s, {}); if (Math.hypot(p.x - t.x, p.y - t.y) <= 2) { const e = foe(g, 'drifter', p.x, p.y); run(g, 0.2); if (e.slowT > 0) useful++; break; } } }
      if (!useful) R('mismatch', 'Sluice upgrade card, map ' + map, 'it helps you fight at high tide', 'no sand tile on this map puts the Sluice within reach of the high-tide lane');
    }
  };
  T.kelp = (R) => {
    const G = mk(); const t = put(G, 'kelp');
    const a = foe(G, 'drifter', t.x, t.y), b = foe(G, 'drifter', t.x + 0.9, t.y); run(G, 0.3);
    if (!(a.snare > 0 && b.snare > 0)) R('mismatch', 'Kelp Snare description', 'grabs the whole bunch', [a, b].filter((e) => e.snare > 0).length + ' of 2 held');
    const h = a.hp; LC.hit(G, a, 100);
    if (Math.abs(h - a.hp - 125) > 1) R('mismatch', 'Kelp Snare tip', 'snared fog takes 25% more damage', f1(h - a.hp));
    const h2 = a.hp; LC.burn(G, a, 100);
    if (h2 - a.hp < 120 && /Snared fog takes/.test(LC.TOWER_DEFS.kelp.tip)) R('misleading', 'Kelp Snare tip', 'snared fog takes 25% more damage', 'the Lantern Burst does no extra to snared fog (100 -> ' + Math.round(h2 - a.hp) + ')');
    const g = mk(); const k = put(g, 'kelp'); const w = foe(g, 'fogwhale', k.x, k.y); run(g, 0.5);
    if (w.snare > 0 || !(w.slowT > 0)) R('mismatch', 'Kelp Snare tip', 'giants only slow down', 'giant snare ' + f1(w.snare));
    const hold = (l, br) => { const g2 = mk(); const q = put(g2, 'kelp', l, br); const e = foe(g2, 'drifter', q.x, q.y); run(g2, 0.4); return [e.snare, e]; };
    if (!(hold(2, 0)[0] > hold(1, 0)[0])) R('mismatch', 'Deep Kelp', 'holds longer', 'it does not');
    if (!(hold(2, 1)[1].hp < 1e7)) R('mismatch', 'Stinging Kelp', 'hurts whatever it holds', 'no damage');
  };
  // does a Crab Pot take any fog at low tide: walk fog down the whole low-tide lane past a pot on every water tile
  T.crabTide = (R) => {
    const onlyHigh = /only works at high tide/.test(LC.TOWER_DEFS.crabpot.blurb);
    for (const map of Object.keys(LC.MAPS)) {
      let high = 0;
      for (const [c, r] of cells(mk({ map }), 'crabpot')) {
        const G = mk({ map }); G.tide = 'high'; LC.place(G, 'crabpot', c, r);
        const e = foe(G, 'drifter', 1, 1); e.R = LC.ROUTE.high; e.s = 1.6; e.speedMul = 1;
        for (let k = 0; k < 900 && !e.dead && e.hp === e.maxhp; k++) LC.step(G, 0.05);
        if (e.hp < e.maxhp) high++;
      }
      let got = null, tiles = 0;
      for (const [c, r] of cells(mk({ map }), 'crabpot')) {
        const G = mk({ map }); LC.place(G, 'crabpot', c, r);
        const e = foe(G, 'drifter', 1, 1); e.R = LC.ROUTE.low; e.s = 1.6; e.speedMul = 1;
        for (let k = 0; k < 900 && !e.dead && e.hp === e.maxhp; k++) LC.step(G, 0.05);
        if (G.tide === 'low' && e.hp < e.maxhp) { tiles++; if (!got) got = [c, r]; }
      }
      if (!onlyHigh && !(high > tiles)) R('mismatch', 'Crab Pot description, map ' + map, LC.TOWER_DEFS.crabpot.blurb, 'it reaches fog from ' + tiles + ' tiles at low tide and ' + high + ' at high');
      if (onlyHigh && got) R('mismatch', 'Crab Pot description (ring, Keeper\'s Log, new-tower card), map ' + map, 'it only works at high tide', 'at low tide it grabs fog from ' + tiles + ' water tiles (e.g. tile ' + got + ')');
    }
  };
  T.crab = (R) => {
    for (const map of Object.keys(LC.MAPS)) if (!laneCover(map, 'crabpot', 'high', 1.6)) R('mismatch', 'Crab Pot tip, map ' + map, 'build it beside the sea lane', 'no water tile reaches the high-tide lane');
    const pot = (l, br, type = 'drifter') => { const G = mk(); G.tide = 'high'; const t = put(G, 'crabpot', l, br); const spot = cells(G, 'bell', (c, r) => Math.hypot(c - t.c, r - t.r) <= 1.5)[0]; const e = foe(G, type, spot[0] + 0.5, spot[1] + 0.5); if (type === 'shellback') { e.shell = e.maxshell = 1e6; } return { G, e }; };
    const sh = pot(0, 0, 'shellback'); run(sh.G, 1); const pl = pot(0, 0); run(pl.G, 1);
    const a = 1e6 - sh.e.shell, b = 1e7 - pl.e.hp;
    if (Math.abs(a / b - 2) > 0.05) R('mismatch', 'Crab Pot tip', 'double damage to Shellback shells', f1(a / b) + ' times');
    const grab = (l, br) => { const q = pot(l, br); return measureHits(q.G, q.e, 30); };
    if (!(grab(2, 1).rate >= grab(1, 0).rate * 1.9 && grab(2, 1).dmg < grab(1, 0).dmg)) R('mismatch', 'Twin Pots', 'grabs twice as often with a smaller crush', 'rate ' + f1(grab(2, 1).rate) + ' v ' + f1(grab(1, 0).rate));
  };

  // ---------- fog ----------
  T.lives = (R) => {
    const lost = (type) => { const G = mk(); const l = G.lives; const e = foe(G, type, 8, 4); e.s = 100.1; LC.step(G, DT); return l - G.lives; };
    for (const [type, n, where] of [['puff', 2, 'Puff description / teaser'], ['fogwhale', 10, 'Fog Whale description / teaser']]) if (lost(type) !== n) R('mismatch', where, 'costs ' + n + ' lives', 'costs ' + lost(type));
  };
  T.wisp = (R) => {
    const G = mk(); const w = foe(G, 'wisp', 8, 4, 0), p = foe(G, 'puff', 8, 4, 0);
    const spd = (e) => { e.R = LC.ROUTE.low; e.s = 2; e.speedMul = 1; const h = e.s; LC.step(G, 0.5); return e.s - h; };
    if (!(w.maxhp < p.maxhp / 2 && spd(w) > spd(p) * 1.5)) R('mismatch', 'Wisp description', 'small, quick and fragile', 'not against a Puff');
    if (!has(1, 'wisp')) R('mismatch', 'Night 1', 'Wisps drift in', 'none on Night 1');
  };
  T.crawlerArmor = (R) => {
    const h = hitOn('harpoon', 0, 0, 'crawler'), d = hitOn('harpoon', 0, 0, 'drifter');
    if (h > d * 0.7) R('mismatch', 'Crawler description / counter', 'small hits barely scratch it', 'a Harpoon shot does ' + pc(h / d));
    const n = hitOn('net', 0, 0, 'crawler'), n0 = hitOn('net', 0, 0, 'drifter');
    if (n < n0) R('mismatch', 'Crawler tip', 'Nets get through the armor', f1(n) + ' of ' + f1(n0));
    const ttk = (kind) => { const G = mk(); const t = put(G, kind); const e = foe(G, 'crawler', t.x + 1.5, t.y, 0); const hp = e.hp; e.hp = e.maxhp = 1e6; return measureHits(G, e, 30).total / 30; };
    const netDps = ttk('net'), harpDps = ttk('harpoon');
    if (netDps < harpDps && /Nets[^.]*get through|\['net', 'Nets'\]\]\)\.concat\('a Burst'\)/.test(LC.ENEMY_DEFS.crawler.tip + srcText.ui)) R('misleading', 'Crawler advice (first-meeting message, defeat card)', 'their armor shrugs off small hits, so try ... Nets', 'a Net does ' + f1(netDps) + ' damage a second to a Crawler, a Harpoon (the "small hits") ' + f1(harpDps));
  };
  T.snuffer = (R) => {
    const G = mk(); const t = put(G, 'harpoon'); const e = foe(G, 'snuffer', t.x + 1, t.y); run(G, 0.1);
    if (!(t.doused > G.t)) R('mismatch', 'Snuffer description', 'snuffs out lamps so towers stop firing', 'tower not put out');
    const h = e.hp; run(G, 3); if (e.hp < h) R('mismatch', 'Snuffer description', 'towers can\'t see it', 'it was shot in the dark');
    const burst = mk(); const t1 = put(burst, 'harpoon'); const s1 = foe(burst, 'snuffer', t1.x + 1, t1.y); run(burst, 0.1); LC.castSpot(burst, s1.x, s1.y); run(burst, 0.6);
    if (!LC.isTargetable(burst, s1)) R('mismatch', 'Snuffer tip', 'light it with a Burst', 'still hidden');
    if (t1.doused > burst.t) R('mismatch', 'Snuffer message', 'use a Burst to relight it', 'still dark');
    const bell = mk({ night: 13 }); const t2 = put(bell, 'harpoon'); const s2 = foe(bell, 'snuffer', t2.x + 1, t2.y); run(bell, 0.1); LC.castBell(bell);
    if (!LC.isTargetable(bell, s2) || t2.doused > bell.t) R('mismatch', 'Snuffer message / tutorial', 'the bell lights them up and relights towers', 'it did not');
    for (const kind of ['bell', 'lamppost']) { const g = mk(); const u = put(g, kind); const s = foe(g, 'snuffer', u.x + (kind === 'bell' ? 1.5 : 1.2), u.y); run(g, 0.3); if (!LC.isTargetable(g, s)) R('mismatch', 'Snuffer tip', 'light it with a ' + LC.TOWER_DEFS[kind].name, 'still hidden'); }
  };
  T.drifter = (R) => {
    const G = mk(); const e = foe(G, 'drifter', 8, 4); e.R = LC.ROUTE.low; e.s = 4; LC.hit(G, e, 1e12); LC.step(G, DT);
    const k = G.enemies.filter((q) => q.type === 'wisp').length;
    if (k !== 2) R('mismatch', 'Drifter description', 'pop one and two Wisps come out', k + ' came out');
  };
  T.onlyOne = (R) => {
    const G = mk(); const e = foe(G, 'drifter', 8, 4); e.R = LC.ROUTE.low; e.s = 4; LC.hit(G, e, 1e12); LC.step(G, DT);
    // the game's own condition for the banner, asked about a lone Drifter, a lone Wisp and a Wisp with more on the way
    const lastOne = new Function(/  function lastOne\(G\) \{[\s\S]*?\n  \}/.exec(srcText.ui)[0] + '; return lastOne;')();
    const D = mk(); foe(D, 'drifter', 8, 4); if (lastOne(D)) R('misleading', 'big banner during a wave', 'Only one fog left!', 'it shows when the last fog alive is a Drifter, which then pops into ' + G.enemies.length + ' Wisps');
    const W = mk(); foe(W, 'wisp', 8, 4); W.queue = []; if (!lastOne(W)) R('mismatch', 'big banner during a wave', 'Only one fog left!', 'it does not show for a last Wisp');
    W.queue = [{ t: 1e12, type: 'wisp' }]; if (lastOne(W)) R('mismatch', 'big banner during a wave', 'Only one fog left!', 'it shows while fog is still to come');
  };
  T.shellPool = (R) => {
    let lo = 1e9, hi = 0, at = '', atLo = '', off = 0, total = 0;
    for (const storm of [false, true]) for (const n of range(1, 28)) {
      const w = wavesOf(n);
      w.forEach((wave, i) => {
        if (!wave.some((g) => g[0] === 'shellback')) return;
        const G = mk({ night: n, storm }); G.wave = i + 1; const e = foe(G, 'shellback', 8, 4, 0);
        total++; if (Math.abs(e.maxshell - 60) > 3) off++;
        const where = (storm ? 'Storm ' : '') + 'Night ' + n + ' wave ' + (i + 1);
        if (e.maxshell < lo) { lo = e.maxshell; atLo = where; } if (e.maxshell > hi) { hi = e.maxshell; at = where; }
      });
    }
    const S = mk(), q = foe(S, 'shellback', 8, 4); q.shell = q.maxshell = 100; LC.hit(S, q, 10);
    if (!(q.shell < 100 && q.hp === q.maxhp)) R('mismatch', 'Shellback description', LC.ENEMY_DEFS.shellback.desc, 'the shell does not soak up the hit first');
    if (off && /first 60/.test(LC.ENEMY_DEFS.shellback.desc)) R('mismatch', 'Shellback description (Keeper\'s Log, fog card)', 'its shell takes the first 60 damage', 'the shell is ' + Math.round(lo) + ' (' + atLo + ') to ' + Math.round(hi) + ' (' + at + '); 60 is wrong on ' + off + ' of ' + total + ' waves that have Shellbacks');
  };
  T.shellSlow = (R) => {
    const G = mk(); const t = put(G, 'net'); const e = foe(G, 'shellback', t.x + 1.5, t.y); e.shell = e.maxshell = 1e6; run(G, 4);
    if (e.slowT > 0) R('mismatch', 'Shellback description', 'you can\'t slow it until the shell breaks', 'a net slowed it');
    const g = mk(); const k = put(g, 'kelp'); const s = foe(g, 'shellback', k.x, k.y); s.shell = s.maxshell = 1e6; run(g, 0.3);
    if (!(s.snare > 0)) R('mismatch', 'Shellback tip', 'a Kelp Snare can still hold it', 'not held');
  };
  T.whale = (R) => {
    for (const kind of ['net', 'foghorn', 'kelp']) { const G = mk(); const t = put(G, kind); const e = foe(G, 'fogwhale', kind === 'kelp' ? t.x : t.x + 1.4, t.y); run(G, 4); if (!(e.slowT > 0)) R('mismatch', 'Fog Whale tip', LC.TOWER_DEFS[kind].name + ' slows it down', 'no slow'); }
    const G = mk(); const e = foe(G, 'fogwhale', 8, 4); e.hp = e.maxhp * 0.6; run(G, 0.1);
    if (!G.banks.length) R('mismatch', 'fog bank message', 'the Fog Whale breathed out a fog bank', 'no bank');
    run(G, 0.3); LC.castSpot(G, 8, 4); run(G, 0.6);
    if (G.banks.length) R('mismatch', 'fog bank message', 'clear it with a Burst', 'bank still there');
  };
  T.oldFog = (R) => {
    const G = mk({ night: 12 }); G.noOffers = true;
    const lastWave = G.waves.findIndex((w) => w && w.some((g) => g[0] === 'oldfog'));
    G.wave = G.total; const e = foe(G, 'oldfog', 8, 4, 0); const tide = G.tide; e.hp = e.maxhp * 0.49; run(G, 3.2);
    if (G.tide === tide) R('mismatch', 'The Old Fog tip', 'the tide turns at half health', 'it did not');
    const can = LC.haulReady(G);
    LC.hit(G, e, 1e12); for (const q of G.enemies) LC.hit(G, q, 1e12); G.queue = []; run(G, 0.5);
    if (/move a tower/.test(LC.ENEMY_DEFS.oldfog.tip + srcText.ui.split('\n').filter((l) => /fog banks with a Burst/.test(l)).join('')) && !can && lastWave === G.total && G.phase === 'victory') R('mismatch', 'The Old Fog tip and first-meeting advice', 'be ready to move a tower when the tide turns', 'towers can only be moved between waves; he comes on the last wave (' + lastWave + ' of ' + G.total + '), so the night ends without a chance to move one');
  };

  // ---------- perks ----------
  T.chapelCost = (R) => {
    for (const o of [{}, { night: 2, storm: true }]) {
      const base = mk(o), p = mk(Object.assign({ meta: { chapel: 1 } }, o));
      const a = put(base, 'bell'), b = put(p, 'bell');
      const r = [b.spent / a.spent, LC.upgradeCost(p, b) / LC.upgradeCost(base, a)];
      if (r.some((x) => Math.abs(x - 0.8) > 0.02)) R('mismatch', 'Chapel perk A', 'Bell Buoys cost 20% less', 'ratios ' + r.map(f1).join(', '));
    }
  };
  T.chapelBell = (R) => {
    for (const k of [0, 1]) { const a = bellCooldown({ k_bell: k }), b = bellCooldown({ k_bell: k, chapelB: 1 }); if (a - b !== 8) R('mismatch', 'Chapel perk B' + (k ? ' with Light clapper' : ''), 'Storm Bell recharges 8 seconds faster', a + ' s -> ' + b + ' s'); }
  };
  T.bellMetal = (R) => {
    for (const k of [0, 1]) for (const ch of [0, 1]) {
      const m = { k_bell: k, chapelB: ch }, a = bellCooldown(m), b = bellCooldown(m, true);
      const G = mk({ meta: m, night: 13 }); let offered = false; for (let i = 0; i < 60 && !offered; i++) { G.offers = i; G.fSeen = {}; offered = LC.makeOffer(G).some((c) => c.id === 'bellmetal'); }
      if (offered && a - b < 15) R('mismatch', 'Flotsam card Bell metal' + (k ? ', owning Light clapper (given free by winning Night 11)' : '') + (ch ? ', Chapel perk B' : ''), 'Storm Bell recharges 15 seconds faster tonight', 'recharge ' + a + ' s -> ' + b + ' s (' + (b > a ? 'SLOWER by ' + (b - a) : a === b ? 'no change' : 'only ' + (a - b) + ' faster') + ')');
    }
  };
  T.netShells = (R) => {
    for (const storm of [false, true]) {
      const bad = [];
      for (const n of range(1, 28)) { const a = LC.newGame({ night: n, storm, meta: {}, noEvents: true }), b = LC.newGame({ night: n, storm, meta: { netloft: 1 }, noEvents: true }); const lean = storm && LC.stormRule(n) === 'lean' && /most nights/.test(LC.UPGRADES.netloft.a); if (lean ? !(b.shells - a.shells > 0) : b.shells - a.shells !== 30) bad.push([n, b.shells - a.shells]); }
      if (bad.length) R('mismatch', 'Net Loft perk A (Village), ' + (storm ? 'Storm Tide' : 'campaign'), 'start with 30 extra shells', 'only ' + bad[0][1] + ' extra on Lean Harvest nights ' + bad.map((q) => q[0]).join(','));
    }
  };
  T.moveTwo = (R) => {
    const fails = [];
    for (const o of range(1, 28).map((n) => ({ night: n })).concat(range(1, 11).map((n) => ({ night: n, storm: true })), [{ endless: true }])) {
      const G = mk(Object.assign({ meta: { netloftB: 1 } }, o));
      let tide = G.tide; const t = put(G, 'harpoon', 0, 0, (c, r) => LC.terrain(c, r) === 'G');
      playNight(G, (g) => { if (g.tide !== tide) { tide = g.tide; let n = 0; for (const [c, r] of cells(g, 'harpoon', (c2, r2) => LC.terrain(c2, r2) === 'G')) { if (n < 3 && LC.haul(g, t, c, r)) n++; } if (n !== 2) fails.push((o.storm ? 'Storm ' : o.endless ? 'Endless ' : '') + 'Night ' + (o.night || '') + ' wave ' + g.wave + ': ' + n); } });
    }
    if (fails.length) R('mismatch', 'Net Loft perk B (Village)', 'move two towers each tide', fails.slice(0, 4).join('; '));
    const G = mk({ night: 12, meta: { netloftB: 1 } }); G.wave = G.total - 1; G.haul = 2; const e = foe(G, 'oldfog', 8, 4, 0); G.wave = G.total; e.hp = e.maxhp * 0.49; run(G, 0.1);
    if (G.haul !== 2) R('mismatch', 'Net Loft perk B, Night 12 Old Fog tide turn', 'move two towers each tide', 'the mid-fight turn leaves ' + G.haul + ' move (and moving is not possible mid-wave)');
  };
  T.lampA = (R) => {
    for (const k of [0, 1]) { const t = (m) => { const G = mk({ meta: m }); LC.castSpot(G, 8, 4); let s = 0; while (G.ab.charges < G.ab.max && s < 60) { LC.step(G, 0.1); s += 0.1; } return s; }; const a = t({ k_recharge: k }), b = t({ k_recharge: k, lampA: 1 }); if (Math.abs(a - b - 1) > 0.15) R('mismatch', 'Lamplighters perk A', 'Burst recharges 1 second faster', f1(a) + ' -> ' + f1(b)); }
  };
  T.lampB = (R) => {
    for (const [l, b] of variants('lamppost')) { const a = lampBoostMeasured(l, b), c = lampBoostMeasured(l, b, { lampB: 1 }); if (Math.abs(c / a - 1.1) > 0.06) R('mismatch', 'Lamplighters perk B', 'Lamp Posts speed towers up a little more', 'level ' + (l + 1) + ': ' + pc(a) + ' -> ' + pc(c)); if (l === 0 && (Math.round(a * 100) !== 20 || Math.round(c * 100) !== 22)) R('mismatch', 'Lamplighters perk B', '22%, not 20%', pc(c) + ', not ' + pc(a)); }
  };
  T.seawallLives = (R) => {
    for (const o of [{ night: 5 }, { night: 5, storm: true }, { endless: true }, { night: 20 }]) { const a = mk(o), b = mk(Object.assign({ meta: { seawall: 1 } }, o)); if (b.lives - a.lives !== 5) R('mismatch', 'Sea Wall perk A', 'start with 5 extra lives', (b.lives - a.lives) + ' extra'); }
  };
  function rewindShells(o) {
    const G = mk(o); G.shells = 500; LC.startWave(G); G.phase = 'defeat'; LC.rewind(G); return G.shells - 500;
  }
  T.seawallRewind = (R) => {
    for (const storm of [false, true]) {
      const a = rewindShells({ night: 5, storm }), b = rewindShells({ night: 5, storm, meta: { seawallB: 1 } });
      const said = /outside Storm Tide/.test(LC.UPGRADES.seawall.b);
      if (storm && said ? b < a : (b !== 100 || a !== 50)) R('mismatch', 'Sea Wall perk B (Village)' + (storm ? ', Storm Tide' : ''), 'rewinding a wave gives 100 shells, not 50', 'without the perk ' + a + ', with it ' + b);
    }
  };
  T.shipReach = (R) => {
    for (const kind of ['harpoon', 'net', 'mortar', 'foghorn', 'lamppost']) {
      if (kind === 'lamppost' && / shoot /.test(LC.UPGRADES.shipwright.a)) continue; // it shoots nothing, and the card now says so
      const acts = (meta, c, r, d, type) => {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const G = mk({ meta, map: acts.map }); const t = LC.place(G, kind, c, r); if (!t) return false;
          const e = foe(G, type, t.x + dx * d, t.y + dy * d); run(G, kind === 'lamppost' ? 0.2 : 3);
          if (kind === 'lamppost' ? LC.isTargetable(G, e) : e.hp < e.maxhp) return true;
        }
        return false;
      };
      for (const map of Object.keys(LC.MAPS)) {
        acts.map = map;
        const spot = cells(mk({ map }), kind, (c, r) => 'KR'.includes(LC.terrain(c, r)))[0];
        if (!spot) continue;
        const base = LC.TOWER_DEFS[kind].levels[0].range, d = base * 1.1, type = kind === 'lamppost' ? 'snuffer' : 'drifter';
        if (!acts({ shipwright: 1 }, spot[0], spot[1], d, type)) { R('mismatch', 'Shipwright perk A (Village), ' + LC.TOWER_DEFS[kind].name + ' on a dock or rock', 'towers on docks and rocks reach 15% farther', 'reach unchanged ' + (kind === 'lamppost' ? '(only the drawn circle grows: its light and speed-up use fixed distances)' : '')); }
        break;
      }
    }
  };
  T.shipSell = (R) => {
    const G = mk({ meta: { shipwrightB: 1 } }); const t = put(G, 'harpoon', 2, 0); const s = G.shells, spent = 50 + 60 + 110; const v = LC.sell(G, t);
    if (Math.abs(v / spent - 0.8) > 0.01) R('mismatch', 'Shipwright perk B', 'sell towers for 80% of their cost', pc(v / spent));
  };
  T.applyLive = (R) => {
    const G = mk({ night: 5 }); G.haul = 1;
    ui.applyPerksLive(G, { upgrades: { netloft: 1, chapel: 1 }, perks: { netloft: 'b', chapel: 'b' }, tree: {} });
    if (G.haul !== 2 || G.meta.chapel) R('mismatch', 'Village, opened during a night', 'except Move two towers', 'moves ' + G.haul + ', Chapel ' + (G.meta.chapel ? 'applied' : 'not applied'));
    // a used move stays used however often the perk is switched off and on
    const flip = (on) => ui.applyPerksLive(G, { upgrades: on ? { netloft: 1 } : {}, perks: { netloft: 'b' }, tree: {} });
    G.haul = 1; flip(false); flip(true); if (G.haul !== 1) R('mismatch', 'Net Loft perk switched off and on', 'a used move stays used', 'moves ' + G.haul);
    G.haul = 0; flip(false); flip(true); flip(false); flip(true); if (G.haul !== 0) R('mismatch', 'Net Loft perk switched off and on', 'both moves used stay used', 'moves ' + G.haul);
  };

  // ---------- Keeper tree ----------
  T.kFlash3 = (R) => { const G = mk({ meta: { k_flash3: 1 } }); let n = 0; while (n < 6 && LC.castSpot(G, 8, 4)) { n++; run(G, 0.5); } if (n !== 3) R('mismatch', 'Keeper: Third charge', 'hold 3 Bursts instead of 2', n + ' casts'); };
  T.kRecharge = (R) => { for (const a of [0, 1]) { const t = (m) => { const G = mk({ meta: m }); LC.castSpot(G, 8, 4); let s = 0; while (G.ab.charges < G.ab.max && s < 60) { LC.step(G, 0.1); s += 0.1; } return s; }; const d = t({ lampA: a }) - t({ lampA: a, k_recharge: 1 }); if (Math.abs(d - 3) > 0.15) R('mismatch', 'Keeper: Quick lamp', 'recharges 3 seconds faster', f1(d)); } };
  function burstOn(meta, dx = 0, o = {}) { const G = mk(Object.assign({ meta }, o)); const e = foe(G, 'drifter', 8 + dx, 4); LC.castSpot(G, 8, 4); run(G, 0.5); return { G, e, dmg: e.maxhp - e.hp }; }
  T.kCone = (R) => { if (!(burstOn({}, 1.75).dmg === 0 && burstOn({ k_cone: 1 }, 1.75).dmg > 0)) R('mismatch', 'Keeper: Wide lens', 'covers a wider area', 'no wider at 1.75 tiles'); };
  T.kBurn = (R) => { const G = mk({ meta: { k_burn: 1 } }); const e = foe(G, 'snuffer', 8, 4); LC.castSpot(G, 8, 4); run(G, 0.4); let s = 0; while (LC.isTargetable(G, e) && s < 20) { LC.step(G, 0.1); s += 0.1; } if (Math.abs(s - 6) > 0.4) R('mismatch', 'Keeper: Long glow', 'hidden fog stays lit for 6 seconds', f1(s) + ' s'); };
  T.kLens = (R) => { const a = burstOn({}).dmg, b = burstOn({ k_lens: 1 }).dmg; if (Math.abs(b / a - 1.3) > 0.01) R('mismatch', 'Keeper: Hot lens', 'hits 30% harder', f1(b / a)); };
  T.kBell = (R) => { for (const ch of [0, 1]) { const a = bellCooldown({ chapelB: ch }), b = bellCooldown({ k_bell: 1, chapelB: ch }); if (a - b !== 15) R('mismatch', 'Keeper: Light clapper' + (ch ? ' with Chapel perk B' : ''), 'recharges 15 seconds faster', a + ' s -> ' + b + ' s'); } };
  T.kStun = (R) => { const G = mk({ meta: { k_stun: 1 }, night: 13 }); const e = foe(G, 'drifter', 8, 4); LC.castBell(G); let s = 0; while (e.stun > 0 && s < 10) { LC.step(G, 0.05); s += 0.05; } if (Math.abs(s - 3.5) > 0.2) R('mismatch', 'Keeper: Heavy bell', 'stuns for 3.5 seconds', f1(s)); };
  T.kKeeper = (R) => {
    const d = (m) => { const G = mk({ meta: m, keeper: true }); const e = foe(G, 'drifter', 8, 4); run(G, 0.6); return e.maxhp - e.hp; };
    const full = burstOn({}).dmg, a = d({}) / full, b = d({ k_keeper: 1 }) / full;
    if (Math.abs(a - 0.4) > 0.02 || Math.abs(b - 0.6) > 0.02) R('mismatch', 'Keeper: Steady hand', 'Auto-Burst hits at 60% instead of 40%', pc(a) + ' and ' + pc(b));
  };
  T.respec = (R) => {
    const d = ui.respec({ pearls: 0, tree: { k_bell: 1, k_cone: 1 }, treeFree: { k_bell: 1 } });
    if (!d.tree.k_bell) R('mismatch', 'Night 11 reward card', 'yours for good', 'Reset takes the free upgrade away');
  };

  // ---------- Flotsam ----------
  T.cardSalvage = (R) => { for (const o of [{ night: 13 }, { night: 3, storm: true }]) { const G = mk(o); const s = G.shells; card(G, 'salvage'); if (G.shells - s !== 90) R('mismatch', 'Flotsam card Salvage', 'you get 90 shells', (G.shells - s)); } };
  T.cardDriftwood = (R) => { for (const k of LC.TOWER_ORDER) { const G = mk({ night: 13 }); card(G, 'driftwood'); if (k === 'crabpot') G.tide = 'high'; const s = G.shells; put(G, k); if (G.shells !== s) R('mismatch', 'Flotsam card Free tower', 'your next tower costs nothing, whichever one', LC.TOWER_DEFS[k].name + ' cost ' + (s - G.shells)); } };
  T.cardWhetstone = (R) => { for (const k of LC.TOWER_ORDER) for (const [l, b] of [[0, 0], [1, 0], [1, 1]]) { const G = mk({ night: 13 }); const t = placeKind(G, k, l, 0); card(G, 'whetstone'); const s = G.shells; LC.upgrade(G, t, b); if (G.shells !== s || t.level !== l + 1) R('mismatch', 'Flotsam card Whetstone', 'your next upgrade is free', k + ' level ' + (l + 2) + ' cost ' + (s - G.shells)); } };
  T.cardLampOil = (R) => { const G = mk({ night: 13 }); card(G, 'lampoil'); let n = 0; while (n < 6 && LC.castSpot(G, 8, 4)) { n++; run(G, 0.5); } if (n !== 3) R('mismatch', 'Flotsam card Lamp oil', 'one extra Burst charge tonight', n + ' casts'); };
  T.cardSlack = (R) => {
    const never = [], wrong = [];
    let shown = 0;
    for (const n of range(3, 28)) {
      const offers = []; const P = mk({ night: n }); P.noOffers = false;
      let prev = 0; const G0 = P; playNight(G0, (g) => { if (g.offer) offers.push(g.wave); });
      for (const w of offers) {
        const next = (slack) => { const G = mk({ night: n }); G.wave = w; G.tide = LC.tideFor(G, w + 1); if (LC.tideTurnsIn(G) === null) return undefined; if (slack) card(G, 'slack'); for (let k = w + 2; k <= G.total; k++) if (LC.tideFor(G, k) !== G.tide) return k; return null; };
        const a = next(false); if (a === undefined) continue;
        const O = mk({ night: n }); O.noOffers = false; O.wave = w; O.tide = LC.tideFor(O, w + 1); let could = false; for (let i = 0; i < 60 && !could; i++) { O.offers = i; O.fSeen = {}; could = LC.makeOffer(O).some((c) => c.id === 'slack'); }
        if (!could) continue; shown++;
        const b = next(true);
        if (b === null) never.push('Night ' + n + ' wave ' + w); else if (a !== null && b - a !== 2) wrong.push('Night ' + n + ' wave ' + w + ': ' + a + ' -> ' + b);
      }
    }
    if (!shown) R('mismatch', 'Flotsam card Slack water', 'the tide turns 2 waves later', 'never offered at all');
    if (wrong.length) R('mismatch', 'Flotsam card Slack water', 'the tide turns 2 waves later', wrong.slice(0, 4).join('; '));
    if (never.length) R('misleading', 'Flotsam card Slack water', 'the tide turns 2 waves later', 'it never turns again (' + never.length + ' offers, e.g. ' + never.slice(0, 3).join(', ') + ')');
    const E = mk({ endless: true }); E.noOffers = false; let offered = false;
    for (let i = 0; i < 80 && !offered; i++) { E.offers = i; E.fSeen = {}; offered = LC.makeOffer(E).some((c) => c.id === 'slack'); }
    const next = (slack) => { const G = mk({ endless: true }); G.wave = 3; if (slack) card(G, 'slack'); for (let k = 5; k < 30; k++) if (LC.tideFor(G, k) !== LC.tideFor(G, 4)) return k; };
    if (offered && next(true) === next(false)) R('mismatch', 'Flotsam card Slack water, Endless', 'the tide turns 2 waves later', 'offered in Endless but does nothing: the tide turns before wave ' + next(true) + ' either way');
  };
  T.cardThick = (R) => {
    const wave = (thick, n) => { const G = mk({ night: 8 }); G.wave = n - 1; const s = G.shells; if (thick) card(G, 'thick'); const got = G.shells - s; LC.startWave(G); const q = G.queue.length; LC.step(G, 0.5); return { got, q, hp: G.enemies[0].maxhp, G }; };
    const a = wave(false, 3), b = wave(true, 3);
    if (b.got !== 100) R('mismatch', 'Flotsam card Thick fog', '100 shells now', b.got);
    if (/tougher/.test(LC.FLOTSAM.thick.desc) && Math.abs(b.hp / a.hp - 1.3) > 0.01) R('mismatch', 'Flotsam card Thick fog', LC.FLOTSAM.thick.desc, pc(b.hp / a.hp - 1) + ' more health');
    if (/more fog/.test(LC.FLOTSAM.thick.desc) && b.q <= a.q) R('mismatch', 'Flotsam card Thick fog', '30% more fog for 2 waves', 'the same ' + b.q + ' fog come; each just has ' + pc(b.hp / a.hp - 1) + ' more health');
    const G = mk({ night: 8 }); G.wave = 2; card(G, 'thick'); const hp = [];
    for (const w of [3, 4, 5]) { G.wave = w; const H = mk({ night: 8 }); H.wave = w; hp.push(foe(G, 'drifter', 8, 4, 0).maxhp / foe(H, 'drifter', 8, 4, 0).maxhp); G.phase = 'prep'; G.enemies.length = 0; }
    if (!(hp[0] > 1.2 && hp[1] > 1.2 && hp[2] < 1.05)) R('mismatch', 'Flotsam card Thick fog', 'for 2 waves', 'waves 3-5: ' + hp.map(f1).join(', '));
  };
  function nightIncome(o, pick) {
    const G = mk(o); G.shells = 0; if (pick) card(G, pick);
    playNight(G); return G.shells;
  }
  T.cardSwift = (R) => {
    const spd = (s) => { const G = mk({ night: 13 }); if (s) card(G, 'swift'); const e = foe(G, 'drifter', 8, 4); e.R = LC.ROUTE.low; e.s = 3; e.speedMul = 1; LC.step(G, 1); return e.s - 3; };
    const r = spd(true) / spd(false); if (Math.abs(r - 1.15) > 0.01) R('mismatch', 'Flotsam card Swift fog', 'fog moves 15% faster', pc(r - 1));
    const kill = (type, wave, s) => { const G = mk({ night: 13 }); if (s) card(G, 'swift'); G.wave = wave; const e = foe(G, type, 8, 4, 0); const h = G.shells; LC.hit(G, e, 1e12); return G.shells - h; };
    const a = nightIncome({ night: 8 }), b = nightIncome({ night: 8 }, 'swift');
    if (!(b > a)) R('mismatch', 'Flotsam card Swift fog', LC.FLOTSAM.swift.desc, 'Night 8 earns ' + a + ' -> ' + b);
    // a quarter more for popping: every fog of every night that can draw the card, at the pay its wave really gives
    const paid = {}, pop = (type, wave, s) => paid[type + wave + s] || (paid[type + wave + s] = kill(type, wave, s));
    for (const n of range(6, 28)) { const G = mk({ night: n }); let was = 0, now = 0; for (let w = 1; w <= G.total; w++) for (const g of G.waves[w]) { was += g[1] * pop(g[0], w >= 8 ? 8 : 1, false); now += g[1] * pop(g[0], w >= 8 ? 8 : 1, true); }
      if (/about a quarter more/.test(LC.FLOTSAM.swift.desc) && !(now / was > 1.2 && now / was < 1.3)) R('mismatch', 'Flotsam card Swift fog', LC.FLOTSAM.swift.desc, 'Night ' + n + ' pops pay ' + pc(now / was - 1) + ' more'); }
  };
  // what a card says it costs on top: asked of the game's own words and the sim's own stars
  T.starCost = (R) => {
    const stars = (G, lost) => { const H = Object.assign({}, G, { lives: G.lives - lost, wave: G.total, phase: 'victory' }); return LC.result(H); };
    for (const o of [{ night: 8 }, { night: 12 }, { night: 8, storm: true }, { night: 5, storm: true, meta: { seawall: 1 } }]) for (let lost = 0; lost <= 8; lost++) {
      const G = mk(o); G.lives -= lost; if (G.lives <= 12 && o.storm) continue;
      const a = stars(G, 0), b = stars(G, 3), said = ui.starCost(G, 'wrecker');
      const third = !!a.challengeMet && !b.challengeMet, second = b.stars < a.stars - (third ? 1 : 0);
      const want = third ? 'third' : second ? 'second' : '';
      if ((/(second|third) star/.exec(said) || [, ''])[1] !== want) R('mismatch', 'Wrecker\'s lantern on Night ' + o.night + (o.storm ? ' Storm Tide' : ''), said || '(nothing about stars)', 'with ' + lost + ' lives already lost it ends the ' + (want || 'no') + ' star');
    }
    for (const n of range(3, 12)) { const c = NIGHT(n).challenge; if (!c || c.kind !== 'maxTowers') continue;
      for (const built of [c.n - 1, c.n]) { const G = mk({ night: n }); G.st.built = built; const said = !!ui.starCost(G, 'driftwood'); G.st.built = built + 1; const ends = !LC.goalAlive(G);
        if (said !== ends) R('mismatch', 'Free tower card on Night ' + n, 'Any tower you build now ends your third star tonight.', built + ' built of ' + c.n + ', one more ends it: ' + ends); } }
  };
  T.stormRewind = (R) => { const G = mk({ night: 8, storm: true }); G.wave = G.total; G.phase = 'victory'; const a = LC.result(G).stars; G.rewound = true; if (LC.result(G).stars !== a - 1) R('mismatch', 'Storm Tide rewind card', 'Rewinding gives up your third star.', a + ' -> ' + LC.result(G).stars + ' stars'); };
  T.stormHalf = (R) => {
    for (const [won, pearls] of [[true, 11], [false, 7]]) { const d = { pearls: 0, campaign: { won: {} }, tree: {} }; ui.pay({ night: 5, storm: true }, { won, stars: won ? 1 : 0, pearls }, d); if (d.pearls !== Math.ceil(pearls / 2)) R('mismatch', 'Storm Tide rules card', 'Storm Tide pays half pearls.', 'paid ' + d.pearls + ' of ' + pearls); }
  };
  // what a tap on a road says, asked of the game's own nopeTap on every road cell at both tides; and the other road
  // ("the fog's low-tide road" at high tide, "At high tide, the fog comes this way" at low): no wave of this tide walks it
  T.roads = (R) => {
    const otherSays = { low: 'That\'s the fog\'s low-tide road.', high: 'At high tide, the fog comes this way.' };
    for (const n of range(1, 28)) { const G = mk({ night: n });
      for (const tide of ['low', 'high']) { G.tide = tide; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { if (LC.canPlace(G, 'harpoon', c, r).reason !== 'route') continue;
        const k = r * LC.COLS + c, low = !!LC.ROUTE.low.cells[k], high = !!LC.ROUTE.high.cells[k], said = ui.nopeSays(G, c, r);
        const want = (tide === 'low' ? low : high) ? 'That\'s the fog\'s road.' : otherSays[tide === 'low' ? 'high' : 'low'];
        if (!said.startsWith(want + ' ')) R('mismatch', 'tap on a road, Night ' + n, said, 'cell ' + c + ',' + r + ' at ' + tide + ' tide is ' + (low ? 'on' : 'off') + ' the low road and ' + (high ? 'on' : 'off') + ' the high road'); } }
      for (let w = 1; w <= G.total; w++) { G.phase = 'prep'; G.wave = w - 1; G.tide = LC.tideFor(G, w); G.queue = []; LC.startWave(G);
      const off = G.queue.filter((q) => q.route && q.route !== G.tide); if (off.length) R('mismatch', 'tap on the other road, Night ' + n, otherSays[off[0].route], off.length + ' fog of wave ' + w + ' walk it at ' + G.tide + ' tide'); } }
  };
  // the final-upgrade cards: the numbers on them are the ones the upgraded tower really has
  T.choice = (R) => {
    for (const k of LC.TOWER_ORDER) for (const br of [0, 1]) {
      const G = mk({ night: 13 }); const t = placeKind(G, k, 1, 0), said = ui.choiceText(G, t, br), was = LC.towerRange(G, t); LC.upgrade(G, t, br); const L = LC.lvl(t), now = LC.towerRange(G, t);
      const num = (re) => { const m = re.exec(said); return m ? +m[1] : null; }, is = (re, v, what) => { const x = num(re); if (x !== null && Math.abs(x - v) > 0.006) R('mismatch', 'final upgrade card: ' + LC.TOWER_DEFS[k].name, said, what + ' is ' + v); };
      is(/stuns it for ([\d.]+)/, L.stun, 'the stun');
      is(/reaches (\d+)% farther/, was ? Math.round((now / was - 1) * 100) : 0, 'the percent the range grows');
      if (/pushes the fog back/.test(said)) { // one push of the level it is, against one push of the choice, as the game does them
        const shove = (level, b) => { const g = mk(); const u = put(g, k, level, b); const e = foe(g, 'drifter', u.x + 1, u.y); let last = e.s, most = 0; run(g, 0.5, () => { most = Math.max(most, last - e.s); last = e.s; }); return most; };
        const x = num(/back (\d+)% farther/), grew = (shove(2, br) / shove(1, 0) - 1) * 100;
        if (x === null || Math.abs(x - grew) > 2) R('mismatch', 'final upgrade card: ' + LC.TOWER_DEFS[k].name, said, 'a push goes ' + f1(grew) + '% farther');
      }
      if (k === 'mortar') { const g = mk(); const u = put(g, k, 2, br); const hz = measureHits(g, foe(g, 'drifter', u.x + 2, u.y), 60).rate; const x = num(/fires ([\d.]+) times/); if (x === null || Math.abs(x - hz) > 0.05) R('mismatch', 'final upgrade card: Mortar', said, 'it fires ' + f1(hz) + ' times a second'); }
      if (was && now !== was && !/reaches \d+% farther/.test(said)) R('misleading', 'final upgrade card: ' + LC.TOWER_DEFS[k].name, said, 'the range changes from ' + was + ' to ' + now + ' and the card leaves it out');
    }
  };
  T.perkSwap = (R) => {
    const line = /getAttribute\('data-p'\)\) \{[^\n]*/.exec(srcText.village);
    if (!line || /pearls/.test(line[0])) R('mismatch', 'Village perk choice', 'Switching is free.', 'switching a perk ' + (line ? 'touches pearls' : 'is no longer where this looks'));
  };
  T.cardWrecker = (R) => {
    const G = mk({ night: 8 }); const l = G.lives, s = G.shells; card(G, 'wrecker');
    if (G.lives !== l - 3 || G.shells !== s + 150) R('mismatch', 'Flotsam card Wrecker\'s lantern', '150 shells, lose 3 lives', (G.shells - s) + ' shells, ' + (l - G.lives) + ' lives');
  };

  // ---------- Storm Tide rules ----------
  T.ruleSwift = (R) => {
    const sp = (n) => LC.newGame({ night: n, storm: true, noEvents: true }).speedMul;
    const r = sp(1) / sp(3); // Night 1 carries Swift Fog, Night 3 Lean Harvest: same map
    if (Math.abs(r - 1.2) > 0.01) R('mismatch', 'Storm rule Swift Fog', 'the fog moves 20% faster', pc(r - 1));
  };
  T.ruleLean = (R) => { const a = LC.newGame({ night: 3, noEvents: true }).shells, b = LC.newGame({ night: 3, storm: true, noEvents: true }).shells; if (Math.abs(1 - b / a - 0.25) > 0.02) R('mismatch', 'Storm rule Lean Harvest', '25% fewer shells', a + ' -> ' + b); };
  T.ruleBounty = (R) => {
    const r = LC.towerCost(mk({ night: 2, storm: true }), 'mortar') / LC.towerCost(mk({ night: 2 }), 'mortar');
    if (Math.abs(r - 1.2) > 0.01) R('mismatch', 'Storm rule Bountiful Sea', 'towers cost 20% more', pc(r - 1));
    const a = nightIncome({ night: 2 }), b = nightIncome({ night: 2, storm: true });
    if (!(b > a)) R('mismatch', 'Storm rule Bountiful Sea', LC.RULES[2].desc, 'Night 2 earns ' + a + ' -> ' + b);
    if (/earn 30% more/.test(LC.RULES[2].desc) && Math.abs(b / a - 1.3) > 0.05) R('mismatch', 'Storm rule Bountiful Sea (rules card)', 'you earn 30% more', 'only kill pay is raised: Night 2 earns ' + a + ' -> ' + b + ' shells (' + pc(b / a - 1) + ' more)');
  };
  T.stormRules = (R) => {
    for (const meta of [{}, { seawall: 1 }]) { const s = LC.newGame({ night: 5, storm: true, meta, noEvents: true }), n = LC.newGame({ night: 5, meta, noEvents: true }); if (n.lives - s.lives !== 5) R('mismatch', 'Storm Tide rules card', 'you start with ' + s.lives + ' lives instead of ' + (s.lives + 5), 'normally ' + n.lives); }
    const s = LC.newGame({ night: 5, storm: true, noEvents: true }), n = LC.newGame({ night: 5, noEvents: true });
    if (!(s.speedMul > n.speedMul)) R('mismatch', 'Storm Tide rules card', 'the fog is faster', 'it is not');
  };

  // ---------- stars ----------
  function finish(o, lost, rewound) {
    const G = mk(o); G.lives -= lost; G.rewound = !!rewound; G.wave = G.total; G.phase = 'wave'; G.queue = []; LC.step(G, DT); return LC.result(G);
  }
  T.starsStorm = (R) => {
    const bad = [];
    for (const meta of [{}, { seawall: 1 }]) for (const lost of [0, 1, 5, 6, 8]) for (const rew of [false, true]) {
      const r = finish({ night: 5, storm: true, meta }, lost, rew), said = 1 + (r.lives >= 15 ? 1 : 0) + (rew ? 0 : 1);
      if (r.stars !== said && !r.challenge) bad.push('lose ' + lost + (rew ? ' + rewind' : '') + (meta.seawall ? ' (Sea Wall)' : '') + ': ' + r.stars + ' stars, text says ' + said);
    }
    if (bad.length) R('mismatch', 'Storm Tide victory card', 'one for keeping 15 lives or more, one if you never rewind', bad.length + ' cases differ, e.g. ' + bad.slice(0, 3).join('; '));
  };
  T.starsNight = (R) => {
    for (const n of [1, 5, 12, 20]) for (const lost of [0, 1, 5, 6]) for (const rew of [false, true]) {
      const r = finish({ night: n }, lost, rew), said = 1 + (lost <= 5 ? 1 : 0) + (lost === 0 && !rew ? 1 : 0);
      if (r.stars !== said) R('mismatch', 'victory card stars, Night ' + n, 'lose ' + lost + (rew ? ' with rewind' : ''), r.stars + ' stars, list says ' + said);
    }
  };
  T.goals = (R) => {
    for (const n of range(1, 28)) {
      const text = LC.challengeText(n), say = 'Night ' + n + ' card';
      const fresh = () => mk({ night: n, towers: ALL });
      const builds = (G, k, types = ['harpoon']) => { let done = 0; for (const t of types) for (const [c, r] of cells(G, t, (c2, r2) => LC.terrain(c2, r2) === 'G')) { if (done >= k) break; if (LC.place(G, t, c, r)) done++; } return done; };
      const met = (G) => { G.phase = 'wave'; G.wave = G.total; G.queue = []; G.enemies = []; LC.step(G, DT); return LC.result(G).challengeMet; };
      let G = fresh(); if (!met(G)) R('mismatch', say, text, 'a clean win does not count');
      G = fresh(); G.lives--; if (met(G)) R('mismatch', say, text, 'a lost life still counts');
      G = fresh(); G.rewound = true; if (met(G)) R('mismatch', say, text, 'a rewound night still counts');
      const m = /build (\d+) towers or fewer/.exec(text), nt = /don't build a (.+)$/.exec(text);
      if (m) { G = fresh(); builds(G, +m[1]); if (!met(G)) R('mismatch', say, text, m[1] + ' towers does not count'); G = fresh(); builds(G, +m[1] + 1); if (met(G)) R('mismatch', say, text, (+m[1] + 1) + ' towers still counts'); }
      if (nt) { const k = LC.TOWER_ORDER.find((q) => LC.TOWER_DEFS[q].name === nt[1]); G = fresh(); builds(G, 1, [k]); if (met(G)) R('mismatch', say, text, 'building one still counts'); }
      if (/Storm Bell/.test(text)) { G = fresh(); if (!G.ab.bellOK) continue; LC.castBell(G); if (met(G)) R('mismatch', say, text, 'ringing still counts'); }
    }
  };

  // ---------- night cards and story ----------
  const sub = (n, ok, really) => (R) => { if (!ok()) R('mismatch', 'Night ' + n + ' card / teaser', NIGHT(n).sub + ' | ' + Story.before(n), really()); };
  const list = (n) => Object.entries(counts(n)).map(([t, c]) => t + ' ' + c).join(', ');
  const fogNight = (n, type) => sub(n, () => has(n, type), () => 'waves hold ' + list(n));
  T.n1 = fogNight(1, 'wisp'); T.n2 = fogNight(2, 'puff'); T.n3 = fogNight(3, 'crawler'); T.n5 = fogNight(5, 'snuffer'); T.n6 = fogNight(6, 'drifter');
  T.n8 = fogNight(8, 'fogwhale'); T.n9 = fogNight(9, 'shellback'); T.n17 = fogNight(17, 'shellback'); T.n20 = fogNight(20, 'fogwhale'); T.n23 = fogNight(23, 'shellback'); T.n28 = fogNight(28, 'fogwhale');
  T.n4 = sub(4, () => turnsIn(tideString(4)) > 0 && tideString(4).includes('H'), () => 'tides ' + tideString(4));
  T.n7 = sub(7, () => ['wisp', 'puff', 'crawler', 'snuffer', 'drifter'].every((t) => has(7, t)), () => list(7));
  const every = (n) => (R) => { const miss = LC.ENEMY_ORDER.filter((t) => !has(n, t)); if (miss.length) R('mismatch', 'Night ' + n + ' card / story / teaser', 'every kind of fog / all the fog there is', 'no ' + miss.map((t) => LC.ENEMY_DEFS[t].name).join(', no ') + ' tonight'); };
  const said = (n) => NIGHT(n).sub + ' ' + Story.before(n) + ' ' + Story.tomorrow(n);
  const kinds = (n) => Object.keys(counts(n)).length;
  T.n11 = every(11); T.n27 = (R) => { if (/every kind|all the fog there is/i.test(said(27))) every(27)(R); else if (/five kinds/i.test(said(27)) && kinds(27) !== 5) R('mismatch', 'Night 27 card', said(27), list(27)); };
  const twos = (n) => sub(n, () => tideString(n).match(/H+|L+/g).slice(0, -1).every((s) => s.length === 2), () => 'tides ' + tideString(n));
  T.n10 = twos(10); T.n14tide = twos(14);
  T.twoWays = (R) => {
    const m = LC.MAPS.kelp.routes;
    const ends = (w) => String(w[w.length - 1]);
    if (ends(m.low) === ends(m.high)) R('mismatch', 'Night 14 story (Kelp Cove)', said(14), 'there is only one path');
    if (/two ways in/.test(said(14)) && String(m.low[0]) === String(m.high[0])) R('misleading', 'Night 14 name/story/teaser (Kelp Cove)', 'the fog has two ways in', 'both tides enter at the same tile ' + m.low[0] + '; the paths only split later and leave at different places');
  };
  T.n12 = (R) => { const G = LC.newGame({ night: 12, noEvents: true }); if (G.total !== 15) R('mismatch', 'Night 12 card', 'fifteen waves', G.total); };
  T.loadout12 = (R) => { if (/bring (your )?(six|best six)|six best/.test(said(12)) && ui.LOADOUT !== 6) R('mismatch', 'Night 12 card and teaser', said(12), 'you may bring ' + ui.LOADOUT);
    if (/everything you\'ve built/.test(said(12) + srcText.ui.split('\n').filter((l) => /Long Night/.test(l)).join('')) && ui.picksTonight(12) && NIGHT(12).towers.length > ui.LOADOUT) R('mismatch', 'Night 12 card and teaser', 'everything you\'ve built', 'you may bring only ' + ui.LOADOUT + ' of your ' + NIGHT(12).towers.length + ' towers'); };
  T.n13 = sub(13, () => NIGHT(13).map === 'kelp' && LC.MAPS.kelp.lighthouse + '' !== LC.MAPS.harbor.lighthouse + '', () => 'same coast');
  T.n15 = sub(15, () => /^L{0,2}H+$/.test(tideString(15)), () => 'tides ' + tideString(15));
  T.n16 = (R) => { for (const n of [16, 24]) { const w = wavesOf(n), k = w.filter((q) => q.some((g) => g[0] === 'snuffer')).length; const c = counts(n), all = Object.values(c).reduce((a, b) => a + b, 0); if (/half/.test(said(n)) ? Math.abs(k / w.length - 0.5) > 0.1 : /^Some/.test(NIGHT(n).sub) ? !(k > 0 && k < w.length) : k / w.length < 0.6) R('mismatch', 'Night ' + n + ' card', 'Snuffers everywhere / in the blizzard', 'only ' + k + ' of ' + w.length + ' waves have any, ' + c.snuffer + ' of ' + all + ' fog'); } };
  T.n18 = (R) => { const c = counts(18), all = Object.values(c).reduce((a, b) => a + b, 0), share = (c.drifter || 0) / all; const dw = wavesOf(18).filter((q) => q.some((g) => g[0] === 'drifter')).length / wavesOf(18).length;
    if (/keep coming/.test(NIGHT(18).sub) && dw < 0.5) R('mismatch', 'Night 18 card', NIGHT(18).sub, 'Drifters are in ' + pc(dw) + ' of the waves');
    if (/everything splits/i.test(said(18)) && share < 0.5) R('mismatch', 'Night 18 card / teaser', 'everything splits tonight', 'only Drifters split: ' + c.drifter + ' of ' + all + ' fog (' + pc(share) + ')'); };
  T.n19 = sub(19, () => ['puff', 'crawler', 'snuffer', 'shellback', 'drifter'].every((t) => has(19, t)) && (!/five kinds/i.test(NIGHT(19).sub) || Object.keys(counts(19)).length === 5), () => list(19));
  T.n21 = sub(21, () => cells(mk({ night: 21 }), 'harpoon', (c, r) => LC.MAPS.ice.rows[r][c] === 'I').length > 0, () => 'nothing can be built on ice');
  T.n22 = (R) => { const G = mk({ night: 22 }); const ice = []; LC.MAPS.ice.rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'I') ice.push([c, r]); })); G.tide = 'high'; if (ice.some(([c, r]) => LC.canPlace(G, 'harpoon', c, r).ok) || !tideString(22).includes('H')) R('mismatch', 'Night 22 card', 'high tide melts the pier', 'ice still takes towers'); };
  T.n25 = sub(25, () => wavesOf(25).every((w) => w.every((g) => g[1] >= 2)), () => list(25));
  T.n26 = sub(26, () => /^L{4,}H+$/.test(tideString(26)), () => 'tides ' + tideString(26));
  T.tideLate = sub(15, () => tideString(15).endsWith('HHHH'), () => tideString(15));
  T.haul4 = (R) => { const G = mk({ night: 4 }); let tide = G.tide, ok = false; playNight(G, (g) => { if (g.tide !== tide) { tide = g.tide; if (g.haul > 0) ok = true; } }); if (!ok) R('mismatch', 'Night 3 teaser', 'you can move a tower out of the water', 'no move on Night 4'); };
  T.boatCounts = (R) => {
    if (Story.FLEET !== LC.NIGHTS.length - 1) R('mismatch', 'story', Story.FLEET + ' boats', (LC.NIGHTS.length - 1) + ' nights');
    for (const [n, re, left] of [[25, /That's 25/, 3], [27, /One boat left/, 1]]) if (!re.test(Story.after(n))) R('mismatch', 'story after Night ' + n, Story.after(n), (Story.FLEET - n) + ' boats left');
  };
  const reward = (n, ok) => (R) => { if (!ok(NIGHT(n).reward)) R('mismatch', 'story after Night ' + n, Story.after(n), 'the reward is ' + JSON.stringify(NIGHT(n).reward)); };
  [['net', 1], ['mortar', 2], ['bell', 5], ['foghorn', 6], ['tidemill', 7], ['kelp', 8], ['crabpot', 9]].forEach(([id, n]) => { T['rw' + n] = reward(n, (r) => r.kind === 'tower' && r.id === id); });
  T.rw3 = reward(3, (r) => r.kind === 'village'); T.rw4 = reward(4, (r) => r.kind === 'lens'); T.rw10 = reward(10, (r) => r.kind === 'lamp'); T.rw11 = reward(11, (r) => r.id === 'k_bell');
  // the reveal card's own words, asked for with the pearls a player really has by then, and with none
  T.village30 = (R) => {
    let pearls = 0; for (const n of [1, 2, 3]) { const G = mk({ night: n }); playNight(G); pearls += LC.result(G).pearls; }
    const cheap = Math.min(...Object.values(LC.UPGRADES).map((u) => u.cost)), gift = NIGHT(3).reward.n;
    const info = new Function('LC', 'LCS', /  function rewardInfo\(rw\) \{[\s\S]*?\n  \}/.exec(srcText.screens)[0] + '; return rewardInfo;');
    const line = (have) => info(LC, { data: { pearls: have } })(NIGHT(3).reward).line;
    for (const have of [gift, cheap - 1, cheap, pearls + gift]) { const t = line(have), enough = /enough to rebuild/.test(t); if (enough !== have >= cheap) R('mismatch', 'Night 3 reward card', t, have + ' pearls, cheapest house ' + cheap); if (!t.includes(gift + ' pearls')) R('mismatch', 'Night 3 reward card', t, 'the gift is ' + gift); }
  };
  T.tideLines = (R) => {
    for (const n of range(2, 28)) {
      const said = ui.tideLine(NIGHT(n)), turns = turnsIn(tideString(n)), words = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times', 'seven times'];
      const want = turns ? 'The tide turns ' + words[turns] + '.' : null;
      if (want && said !== want) R('mismatch', 'Night ' + n + ' card', said, 'it turns ' + turns + ' times');
      if (!want && !/stays/.test(said)) R('mismatch', 'Night ' + n + ' card', said, 'the tide never turns');
    }
  };
  T.tideWarn = (R) => {
    const bad = [];
    for (const n of range(1, 28)) { const G = mk({ night: n }); let warned = false, tide = G.tide; playNight(G, (g) => { if (warned !== false && g.wave === warned + 1 && g.tide === tide) bad.push('Night ' + n + ' wave ' + g.wave); warned = LC.tideTurnsIn(g) === 1 ? g.wave : false; tide = g.tide; }); }
    if (bad.length) R('mismatch', 'tide warning', 'the tide turns after the next wave', bad.slice(0, 4).join('; '));
  };
  T.tideWords = (R) => {
    for (const map of Object.keys(LC.MAPS)) {
      mk({ map });
      const share = (lane, other, test) => { let n = 0, k = 0; for (let s = 0; s < lane.len; s += 0.25) { const p = LC.pointAt(lane, s, {}), o = LC.pointAt(other, s, {}); if (Math.hypot(p.x - o.x, p.y - o.y) < 0.01) continue; const c = Math.floor(p.x), r = Math.floor(p.y); if (c < 0 || r < 0 || c >= LC.COLS || r >= LC.ROWS) continue; n++; if (test(LC.terrain(c, r))) k++; } return k / n; };
      const sea = share(LC.ROUTE.high, LC.ROUTE.low, (ch) => ch === 'W' || ch === 'D'), beach = share(LC.ROUTE.low, LC.ROUTE.high, (ch) => ch === 'S');
      if (sea < 0.34) R('misleading', 'high tide banner, map ' + map, 'the fog is coming in by sea', 'only ' + pc(sea) + ' of the high-tide lane\'s own stretch is on water');
      if (beach < 0.34 && /on the beach/.test(ui.banner(mk({ map }), 'low'))) R('misleading', 'low tide banner, map ' + map, 'the fog is back on the beach', 'only ' + pc(beach) + ' of the low-tide lane\'s own stretch is on sand or ice');
    }
  };
  T.night1Gift = (R) => { const G = mk({ night: 1 }); G.shells = 0; let gift = false; playNight(G, (g) => { if (g.tide === 'high' && !gift) gift = g.shells; }); if (!(gift > NIGHT(1).tideGift)) R('mismatch', 'Night 1 tide tip', 'the tide washed in shells', 'no gift'); };

  // ---------- numbers on the tower panel ----------
  const PANEL_META = [{}, { lampB: 1, shipwright: 1 }];
  T.panel = (R) => {
    const bad = new Map();
    for (const meta of PANEL_META) for (const [l, b] of variants('x')) {
      const tag = (k) => LC.TOWER_DEFS[k].name + ' L' + (l + 1) + (l === 2 ? (b ? 'b' : 'a') : '');
      const stats = (G, t) => ui.tstats(G, t);
      for (const k of ['harpoon', 'net', 'mortar', 'bell', 'crabpot', 'foghorn']) {
        const G = mk({ meta, night: 13 }); const t = placeKind(G, k, l, b);
        let spot = [t.x + 1.5, t.y]; if (k === 'crabpot') { const q = cells(G, 'bell', (c, r) => Math.hypot(c - t.c, r - t.r) <= 1.5)[0]; spot = [q[0] + 0.5, q[1] + 0.5]; }
        const e = foe(G, 'drifter', spot[0], spot[1]); if (k === 'foghorn') e.pushes = 3;
        const m = measureHits(G, e, 40), s = stats(G, t);
        const dmg = /(\d+) damage/.exec(s), every = /Every ([\d.]+) second/.exec(s), per = /fires ([\d.]+) times a second/.exec(s);
        if (dmg && Math.abs(+dmg[1] - m.dmg) > 0.5) bad.set(tag(k) + ' damage', s + ' | each hit measured ' + f1(m.dmg) + (k === 'crabpot' ? ' (it holds the fog first, and held fog takes 25% more)' : ''));
        if (every && Math.abs(1 / m.rate - +every[1]) > 0.12) bad.set(tag(k) + ' period', s + ' | measured every ' + f1(1 / m.rate) + ' s');
        if (per && Math.abs(m.rate - +per[1]) > 0.15) bad.set(tag(k) + ' rate', s + ' | measured ' + f1(m.rate) + '/s');
        const slow = /slows (?:the )?fog by (\d+)%/.exec(s); if (slow && Math.abs(1 - e.slowF - slow[1] / 100) > 0.02) bad.set(tag(k) + ' slow', s + ' | measured ' + pc(1 - e.slowF));
      }
      const up = /fire (\d+)% faster/.exec(stats(mk({ meta, night: 13 }), { type: 'lamppost', level: l, branch: b, c: 5, r: 5 }));
      const real = lampBoostMeasured(l, b, meta);
      if (up && Math.abs(real - up[1] / 100) > 0.015) bad.set(tag('lamppost') + (meta.lampB ? ' with Lamplighters B' : ''), '"fire ' + up[1] + '% faster" | measured ' + pc(real));
      for (const br of [0]) { const d = millPay(l, b, false, meta), s = ui.tstats(mk(), { type: 'tidemill', level: l, branch: b }); const x = /earns you (\d+)/.exec(s); if (x && +x[1] !== d) bad.set(tag('tidemill'), s + ' | paid ' + d); const w = millPay(l, b, true, meta), s2 = ui.tstats(mk(), { type: 'tidemill', level: l, branch: b, wet: true }); const y = /only earns (\d+)/.exec(s2); if (y && +y[1] !== w) bad.set(tag('tidemill') + ' flooded', s2 + ' | paid ' + w); }
    }
    for (const [k, v] of bad) R('mismatch', 'tower panel, ' + k, v.split(' | ')[0], v.split(' | ')[1]);
    // with tonight's card
    const G = mk({ night: 13 }); card(G, 'tar'); const t = put(G, 'net'); const e = foe(G, 'drifter', t.x + 1.5, t.y); run(G, 3);
    const s = ui.tstats(G, t), x = /by (\d+)%/.exec(s);
    if (x && Math.abs(1 - e.slowF - x[1] / 100) > 0.02) R('mismatch', 'Net tower panel with Tarred nets', s, 'it slows by ' + pc(1 - e.slowF));
  };
  T.panelNext = (R) => {
    for (const meta of PANEL_META.slice(1)) for (const l of [0]) {
      const s = ui.nextDesc({ type: 'lamppost', level: l }, mk({ meta, night: 13 })), x = /by (\d+)%/.exec(s), real = lampBoostMeasured(l + 1, 0, meta);
      if (x && Math.abs(real - x[1] / 100) > 0.015) R('mismatch', 'Lamp Post upgrade line with Lamplighters B', s, 'it will be ' + pc(real));
    }
    for (const k of ['harpoon', 'net', 'mortar', 'bell', 'foghorn', 'crabpot']) {
      const s = ui.nextDesc({ type: k, level: 0 }, mk({ night: 13 })), dmg = /does (\d+) damage/.exec(s);
      if (dmg) { const v = hitOn(k === 'crabpot' || k === 'foghorn' || k === 'bell' ? 'harpoon' : k, 1, 0, 'drifter'); if (['harpoon', 'net', 'mortar'].includes(k) && Math.abs(v - dmg[1]) > 0.5) R('mismatch', k + ' upgrade line', s, 'does ' + f1(v)); }
    }
  };
  T.branchCost = (R) => { for (const k of LC.TOWER_ORDER) { const d = LC.TOWER_DEFS[k]; const cost = (br) => { const G = mk({ night: 13 }); const t = placeKind(G, k, 1, 0); const s = G.shells; LC.upgrade(G, t, br); return s - G.shells; }; if (cost(0) !== cost(1)) R('mismatch', 'final upgrade card, ' + d.name, 'either one costs the same', cost(0) + ' and ' + cost(1)); } };
  T.waterlog = (R) => {
    for (const k of ['harpoon', 'net', 'mortar', 'foghorn', 'lamppost']) {
      const sand = (c, r) => LC.terrain(c, r) === 'S';
      const G = mk(); const t = put(G, k, 0, 0, sand); if (!t) continue; G.tide = 'high'; run(G, 0.1);
      const text = ui.panelText(G, t);
      if (/fires (\d+)% slower/.test(text)) {
        const rate = (wet) => { const g = mk(); const u = LC.place(g, k, t.c, t.r); if (wet) g.tide = 'high'; const e = foe(g, 'drifter', u.x + (u.c > 8 ? -1.5 : 1.5), u.y); if (k === 'foghorn') e.pushes = 3; return measureHits(g, e, 60).rate; };
        const dry = rate(false), wet = rate(true), said = +/fires (\d+)% slower/.exec(text)[1] / 100;
        if (!dry) R('mismatch', 'panel of a flooded ' + LC.TOWER_DEFS[k].name, text, 'it never fires; its speed-up to other towers is unchanged, and this line replaces its real description');
        else if (Math.abs(1 - wet / dry - said) > 0.04) R('mismatch', 'panel of a flooded ' + LC.TOWER_DEFS[k].name, text, 'measured ' + pc(1 - wet / dry) + ' slower');
      }
    }
    const G = mk(); const m = put(G, 'tidemill'); G.tide = 'high';
    const banner = ui.banner(G, 'high');
    if (/fires? slower/.test(banner)) R('mismatch', 'high tide banner with one Tide Mill (or Lamp Post) on the sand', banner, 'a Tide Mill never fires; it earns less');
    const gr = mk(); gr.tide = 'high'; const g = put(gr, 'harpoon', 0, 0, (c, r) => LC.terrain(c, r) === 'G'); if (g && LC.isWaterlogged(gr, g)) R('mismatch', 'tide tip', 'grass stays dry', 'grass floods');
  };
  T.bannerGrammar = (R) => {
    const G = mk(); put(G, 'harpoon', 0, 0, (c, r) => LC.terrain(c, r) === 'S'); G.tide = 'high';
    const b = ui.banner(G, 'high');
    if (/tower on wet sand[^.]* fire /.test(b)) R('mismatch', 'high tide banner with one tower on the sand', b, 'grammar: "is waterlogged and fire" should be "fires"');
  };
  T.crawlerAdvice = (R) => {
    const G = mk({ night: 13 }), t = ui.fogAdvice('crawler', G);
    if (/\bNets\b/.test(t)) R('mismatch', 'Crawler advice', t, 'Nets do less to a Crawler than the Harpoon does');
    const part = (k) => hitOn(k, 0, 0, 'crawler') / hitOn(k, 0, 0, 'drifter');
    if (!(part('mortar') > part('harpoon') + 0.2)) R('mismatch', 'Crawler advice', t, 'a Mortar keeps ' + pc(part('mortar')) + ' of its hit, a Harpoon ' + pc(part('harpoon')));
    const B = mk(); const e = foe(B, 'crawler', 8, 4); LC.castSpot(B, 8, 4); run(B, 1); if (!(e.hp < e.maxhp)) R('mismatch', 'Crawler advice', t, 'a Burst does nothing');
  };
  T.searchPanel = (R) => {
    const t = hitOn('harpoon', 0, 0, 'drifter');
    const G = mk({ night: 13 }); const l = put(G, 'lamppost', 2, 1); const near = cells(G, 'harpoon', (c, r) => Math.hypot(c - l.c, r - l.r) <= 1.5)[0];
    const h = LC.place(G, 'harpoon', near[0], near[1]); const e = foe(G, 'drifter', l.x + 1, l.y); const got = measureHits(G, e, 12).dmg;
    if (Math.abs(got / t - 1.2) > 0.03) R('mismatch', 'Searchlight panel', 'your towers hit fog in its light 20% harder', 'a Harpoon does ' + f1(got) + ' against ' + f1(t) + ' (' + (h ? 'tower placed' : 'no tower') + ')');
    const s = foe(G, 'snuffer', l.x + 1.2, l.y); run(G, 0.3);
    if (!LC.isTargetable(G, s)) R('mismatch', 'Searchlight panel', 'nearby towers can see hidden fog', 'a Snuffer by the lamp stays hidden');
  };
  T.sluiceWet = (R) => {
    const G = mk({ night: 13 }); const t = put(G, 'tidemill', 2, 1, (c, r) => LC.terrain(c, r) === 'S'); if (!t) return;
    G.tide = 'high'; const e = foe(G, 'drifter', t.x + 1, t.y); run(G, 1);
    if (!(LC.isWaterlogged(G, t) && e.slowT > 0)) R('mismatch', 'flooded Sluice mill panel', 'it still slows fog', 'no slow');
  };
  const kelpCycle = (level, wet) => {
    const G = mk(); const k = put(G, 'kelp', level, 0, wet ? (c, r) => LC.terrain(c, r) === 'S' : undefined); if (!k) return null; if (wet) G.tide = 'high';
    const one = foe(G, 'drifter', k.x, k.y); let g = 0; while (!(one.snare > 0) && g++ < 240) LC.step(G, 1 / 120); if (!(one.snare > 0)) return null;
    let at = 0; run(G, 0.8); const two = foe(G, 'drifter', k.x, k.y);
    let t = 1; while (!at && t < 12) { LC.step(G, 1 / 120); t += 1 / 120; if (two.snare > 0) at = t; }
    return at;
  };
  T.kelpAgain = (R) => { for (const l of [0, 1, 2]) { const t = kelpCycle(l), said = LC.TOWER_DEFS.kelp.levels[l].recharge; const s = ui.tstats(mk(), { type: 'kelp', level: l }), x = /after ([\d.]+)/.exec(s); if (!x || Math.abs(+x[1] - t) > 0.25) R('mismatch', 'Kelp Snare panel', s, 'it grabs again after ' + f1(t) + ' s (' + said + ')'); } if (!(kelpCycle(2) < kelpCycle(1))) R('mismatch', 'Kelp upgrade line', 'grabs more often', 'it does not'); };
  T.kelpWet = (R) => { const wet = kelpCycle(0, true), dry = kelpCycle(0); if (wet !== null && !(wet > dry + 0.5)) R('mismatch', 'flooded Kelp Snare panel', 'it takes longer to grab again', f1(dry) + ' s dry, ' + f1(wet) + ' s flooded'); };
  T.seaLegs = (R) => {
    const rate = (wet) => { const G = mk(); G.un = null; const sand = (c, r) => LC.terrain(c, r) === 'S'; const t = put(G, 'harpoon', 0, 0, sand); if (wet) G.tide = 'high'; return fireRate(G, t); };
    const src = fs.readFileSync(path.join(SRC, 'uncharted.js'), 'utf8'); const x = /return has\(G, 'sealegs'\) \? ([\d.]+) : 0\.6;/.exec(src);
    if (!x || +x[1] !== 2 || !(rate(true) < rate(false))) R('mismatch', 'panel of a flooded tower with Sea legs', 'it fires twice as fast', x ? 'waterlogged rate is ' + x[1] : 'the Sea legs rule has moved');
  };
  T.crabMostly = (R) => {
    const G = mk(); let low = 0, high = 0;
    for (const tide of ['low', 'high']) { const g = mk(); g.tide = tide; const lane = LC.ROUTE[tide]; for (let q = 0; q < lane.len; q += 0.25) { const p = LC.pointAt(lane, q, {}), c = Math.floor(p.x), r = Math.floor(p.y); if (c < 0 || r < 0 || c >= LC.COLS || r >= LC.ROWS) continue; const ch = LC.terrain(c, r); if (ch === 'W' || ch === 'D') { if (tide === 'low') low++; else high++; } } }
    if (!(high > low * 2) || !G) R('mismatch', 'new Crab Pot tip', 'mostly at high tide', 'water on the lane: ' + low + ' low, ' + high + ' high');
  };
  T.oldFogTurn = (R) => {
    const G = mk({ night: 12 }); G.wave = G.total; const tide = G.tide; const e = foe(G, 'oldfog', 8, 4, 0); e.hp = e.maxhp * 0.6; run(G, 0.1); const early = G.tide !== tide; e.hp = e.maxhp * 0.49; run(G, 3.2);
    if (early || G.tide === tide) R('mismatch', 'Old Fog advice', 'the tide turns at half health', early ? 'it turned early' : 'it did not turn');
  };
  // "pulling the tide in ... in a moment": said at half health, the sea has not moved yet, and it has a few seconds later
  T.oldFogWarn = (R) => {
    const G = mk({ night: 12 }); G.wave = G.total; const tide = G.tide; const e = foe(G, 'oldfog', 8, 4, 0); e.hp = e.maxhp * 0.49; run(G, 0.5); const now = G.tide !== tide; run(G, 3); const later = G.tide !== tide;
    if (now || !later) R('mismatch', 'Old Fog warning', 'the sand floods in a moment', now ? 'it had already turned' : 'it never turned');
    const H = mk({ night: 12 }); H.wave = H.total; const t2 = H.tide; const f = foe(H, 'oldfog', 8, 4, 0); f.hp = f.maxhp * 0.49; run(H, 0.5); LC.hit(H, f, 1e12); run(H, 4);
    if (H.tide !== t2) R('mismatch', 'Old Fog warning', 'no turn once the Old Fog is gone', 'it turned');
  };
  // "Wave N cleared! +S shells" quotes what was really added: the event's bonus times the night's share
  T.clearPaid = (R) => {
    for (const n of range(1, 28)) { const G = mk({ night: n }); G.noEvents = false; G.ev.length = 0; G.wave = 1; G.phase = 'wave'; const had = G.shells; run(G, 0.05); const e = G.ev.filter((q) => q.k === 'clear')[0]; const said = e && Math.round(e.bonus * G.nightDef.bonus); if (!e || G.shells - had !== said) R('mismatch', 'wave cleared, Night ' + n, '+' + said + ' shells', '+' + (G.shells - had)); }
  };
  T.towerCost = (R) => { const G = mk({ night: 8 }); const low = Math.min(...LC.TOWER_ORDER.filter((k) => LC.hasTower(G, k)).map((k) => LC.towerCost(G, k))); G.shells = low - 1; for (const k of LC.TOWER_ORDER) if (cells(G, k).length) R('mismatch', 'a tower costs ' + low + ' shells', 'nothing can be bought with less', k + ' can'); };
  T.upgradeSays = (R) => { const G = mk({ night: 8 }); const t = put(G, 'harpoon'); G.shells = LC.upgradeCost(G, t) - 1; if (LC.upgrade(G, t)) R('mismatch', 'upgrade pill', 'you need more shells', 'bought anyway'); G.shells = 1e5; while (LC.upgrade(G, t, 0)); if (LC.upgradeCost(G, t) !== null) R('mismatch', 'upgrade pill', 'fully upgraded', 'there is more'); };
  T.bellWait = (R) => { const G = mk({ night: 13 }); LC.castBell(G); run(G, 5); const said = Math.ceil(G.ab.bell); run(G, said - 1.5); const before = LC.bellReady(G); run(G, 2); if (before || !LC.bellReady(G)) R('mismatch', 'Storm Bell pill', 'ready again in ' + said + ' seconds', before ? 'ready sooner' : 'not ready then'); };
  T.douseEnds = (R) => { const G = mk(); const t = put(G, 'harpoon'); const s = foe(G, 'snuffer', t.x + 1, t.y); run(G, 0.1); s.dead = true; run(G, 6); if (t.doused > G.t) R('mismatch', 'Snuffer message', 'it lights up again in a few seconds', 'still dark after 6 s'); };
  T.pickSix = (R) => { if (ui.LOADOUT !== 6 || !ui.picksTonight(12)) R('mismatch', 'tower pick screen', 'pick six towers', 'it asks for ' + ui.LOADOUT); };
  T.netMost = (R) => { let ok = 0; for (const n of range(1, 28)) { const a = LC.newGame({ night: n, meta: {}, noEvents: true }), b = LC.newGame({ night: n, meta: { netloft: 1 }, noEvents: true }); if (b.shells - a.shells === 30) ok++; } if (ok < 15) R('mismatch', 'Net Loft pitch', '30 extra shells on most nights', ok + ' of 28 nights'); };
  T.rewindOutside = (R) => { const a = rewindShells({ night: 5 }), b = rewindShells({ night: 5, meta: { seawallB: 1 } }); if (a !== 50 || b !== 100) R('mismatch', 'Sea Wall pitch', 'outside Storm Tide, 100 shells not 50', a + ' and ' + b); };
  T.dockShot = (R) => {
    for (const map of Object.keys(LC.MAPS)) {
      const spot = cells(mk({ map }), 'harpoon', (c, r) => 'KR'.includes(LC.terrain(c, r)))[0]; if (!spot) continue;
      const d = LC.TOWER_DEFS.harpoon.levels[0].range * 1.1;
      const hits = (meta) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const G = mk({ meta, map }); const t = LC.place(G, 'harpoon', spot[0], spot[1]); const e = foe(G, 'drifter', t.x + dx * d, t.y + dy * d); run(G, 3); return e.hp < e.maxhp; });
      if (hits({}) || !hits({ shipwright: 1 })) R('mismatch', 'Shipwright pitch, map ' + map, 'towers on docks and rocks shoot 15% farther', 'no difference');
    }
  };
  T.runLater = (R) => { const G = mk(); G.un = {}; ui.applyPerksLive(G, { upgrades: { netloft: 1 }, perks: { netloft: 'b' }, tree: {} }); if (G.meta.netloftB) R('mismatch', 'Village during an Uncharted run', 'changes start on your next run', 'applied now'); };
  T.haulLeave = (R) => { if (!/G\.grid\[r\]\[c\] === ht\) \{ ui\.hauling = null;/.test(srcText.ui)) R('mismatch', 'move hint', 'tap the tower again to leave it there', 'that tap no longer ends the move (shown-check --only lights taps it for real)'); };
  T.haulFree = (R) => { const G = mk(); const t = put(G, 'harpoon', 0, 0, (c, r) => LC.terrain(c, r) === 'G'); const s = G.shells; const q = cells(G, 'harpoon', (c, r) => LC.terrain(c, r) === 'G')[0]; if (!LC.haul(G, t, q[0], q[1]) || G.shells !== s) R('mismatch', 'move hint', 'moving is free', s - G.shells); };
  T.firstPad = (R) => { const G = mk({ night: 1 }); G.shells = NIGHT(1).shells; const t = LC.place(G, 'harpoon', 8, 6); const more = Math.floor(G.shells / LC.towerCost(G, 'harpoon')); let k = 0; for (const [c, r] of cells(G, 'harpoon')) if (LC.place(G, 'harpoon', c, r)) k++; if (k !== more) R('mismatch', 'Night 1 tip', 'enough for ' + more + ' more', k); };
  T.levelUp = (R) => { const G = mk({ night: 1 }); const t = put(G, 'harpoon'); const need = LC.upgradeCost(G, t); G.shells = need - 1; if (LC.upgrade(G, t)) R('mismatch', 'Night 1 tip', 'an upgrade costs ' + need, 'bought with less'); G.shells = need; if (!LC.upgrade(G, t)) R('mismatch', 'Night 1 tip', 'an upgrade costs ' + need, 'not bought'); };
  T.twoBursts = (R) => { const G = mk({ night: 1 }); let n = 0; while (n < 6 && LC.castSpot(G, 8, 4)) { n++; run(G, 0.5); } run(G, 30); if (n !== 2 || G.ab.charges !== 2) R('mismatch', 'Night 1 tip', 'you have two, and they recharge', n + ' casts, then ' + G.ab.charges); };
  T.reasons = (R) => {
    const want = { route: /fog's path/, needwater: /shallow water/, flooded: /underwater/, decor: /lamp/, cap: /two Tide Mills/, needpath: /fog's path/, needsand: /dry sand/, locked: /unlocked/, shells: /more shell/ };
    const G = mk({ night: 13 });
    for (const [why, re] of Object.entries(want)) { const msg = ui.reasonMsg(G, { reason: why }, why === 'cap' ? 'tidemill' : 'harpoon'); if (why !== 'shells' && !re.test(msg)) R('mismatch', 'can\'t-build message (' + why + ')', msg, why); }
    G.shells = 10; const msg = ui.reasonMsg(G, { reason: 'shells' }, 'harpoon'); if (!msg.includes(String(LC.towerCost(G, 'harpoon') - 10))) R('mismatch', 'can\'t-afford message', msg, 'needs ' + (LC.towerCost(G, 'harpoon') - 10));
    const H = mk(); H.tide = 'high'; if (!['flooded'].includes(LC.canPlace(H, 'tidemill', ...(() => { for (let r = 0; r < 8; r++) for (let c = 0; c < 16; c++) if (LC.terrain(c, r) === 'S' && !LC.isRouteCell(c, r)) return [c, r]; })()).reason)) R('mismatch', 'can\'t-build message', 'underwater', 'other reason');
  };
  T.advice = (R) => {
    const G = mk({ night: 13 });
    for (const [type, kinds] of [['shellback', ['mortar', 'crabpot']]]) for (const k of kinds) {
      const d = (shell) => { const g = mk(); if (k === 'crabpot') g.tide = 'high'; const t = put(g, k); const q = k === 'crabpot' ? cells(g, 'bell', (c, r) => Math.hypot(c - t.c, r - t.r) <= 1.5)[0] : null; const e = foe(g, shell ? 'shellback' : 'drifter', q ? q[0] + 0.5 : t.x + 2, q ? q[1] + 0.5 : t.y); if (shell) e.shell = e.maxshell = 1e6; run(g, 1.2); return shell ? 1e6 - e.shell : 1e7 - e.hp; };
      const r = d(true) / d(false); if (Math.abs(r - 2) > 0.1) R('mismatch', 'Shellback advice', k + ' breaks shells twice as fast', f1(r));
    }
  };
  T.counters = (R) => {
    for (const [type, kinds] of Object.entries(ui.FOG_COUNTER)) for (const k of kinds) {
      const G = mk(); if (k === 'crabpot') G.tide = 'high';
      const t = put(G, k); const q = k === 'crabpot' ? cells(G, 'bell', (c, r) => Math.hypot(c - t.c, r - t.r) <= 1.5)[0] : null;
      const e = foe(G, type, q ? q[0] + 0.5 : k === 'kelp' ? t.x : t.x + 1.3, q ? q[1] + 0.5 : t.y); const s = e.s; run(G, 3);
      if (!(e.hp < e.maxhp || e.shell < e.maxshell || e.slowT > 0 || e.snare > 0 || e.s < s - 0.5 || (e.hidden && LC.isTargetable(G, e)) || G.towers[0].buff > 0 || (k === 'lamppost' && e.revealUntil > G.t))) R('mismatch', 'tower pick screen', LC.TOWER_DEFS[k].name + ': good against ' + LC.ENEMY_DEFS[type].name, 'no effect on it');
    }
  };
  T.stormBell = (R) => { const G = mk({ night: 13 }); const t = put(G, 'harpoon'); t.doused = G.t + 5; const e = foe(G, 'snuffer', 2, 2), w = foe(G, 'drifter', 12, 5); LC.castBell(G); if (!(e.stun > 0 && w.stun > 0 && LC.isTargetable(G, e) && !(t.doused > G.t))) R('mismatch', 'Storm Bell text', 'stun all fog, reveal hidden, relight towers', 'not all three'); if (G.ab.bell <= 0) R('mismatch', 'Storm Bell card', 'takes a while to recharge', 'ready at once'); };
  T.buttons = (R) => {
    const G = mk({ night: 8 }); G.shells = 0; G.wave = 1; G.countdownOn = true; G.countdown = 6.5; const bonus = Math.min(LC.EARLY.maxPrep, Math.floor(G.countdown * LC.EARLY.perSec)); LC.startWave(G);
    if (G.shells !== bonus) R('mismatch', 'wave button', '+' + bonus + ' shells', G.shells);
  };
  T.lastFogRewind = (R) => { const G = mk({ night: 8 }); LC.startWave(G); G.phase = 'prep'; G.wave = 1; LC.startWave(G); G.phase = 'prep'; LC.startWave(G); G.phase = 'defeat'; const w = LC.rewindTarget(G); LC.rewind(G); if (G.wave + 1 !== w) R('mismatch', 'rewind card', 'try again from wave ' + w, 'next wave is ' + (G.wave + 1)); G.phase = 'defeat'; if (LC.rewind(G)) R('mismatch', 'rewind card', 'once a night', 'twice'); };
  // the free version: what it says about the full game. The download itself is opened and played by demo-check.mjs.
  T.gateNights = (R) => {
    const last = LC.NIGHTS.length - 1;
    for (const n of range(1, last)) if (LCE.gated(n) !== n > LCE.freeNights) R('mismatch', 'free version', 'Night ' + n + (n > LCE.freeNights ? ' is part of the full game' : ' is free'), 'gated: ' + LCE.gated(n));
    if (!/\(mode === 'storm' \|\| mode === 'endless'\) && !LCE\.owned\(\)/.test(srcText.ui)) R('mismatch', 'free version', 'Storm Tide and Endless are part of the full game', 'startRun no longer checks');
  };
  T.gateDownload = (R) => {
    const pack = fs.readFileSync(path.join(SRC, '..', 'tools', 'itch-pack.mjs'), 'utf8');
    if (!/build\(b, \{ LC_EDITION: 'full' \}\)/.test(pack) || !pack.includes("path.join(pack, 'Lantern Coast.html')")) R('mismatch', 'full-game card', 'the download is the whole game, to open in a browser', 'itch-pack.mjs no longer packs the full build that way');
  };
  T.gateCarry = (R) => { if (!srcText.ui.includes("id=\"o-save\">Back up your progress") || !srcText.screens.includes('LCS.importCode')) R('mismatch', 'full-game card', 'Settings has Back up your progress and it restores a code', 'gone'); };
  T.gateUncharted = (R) => { if (!LCE.unchartedFree() || /mode === 'uncharted'[^\n]*showGate/.test(srcText.ui)) R('mismatch', 'full-game card', 'Uncharted Coast is free right here', 'it is gated'); };
  // the free edition's Storm Bell reward: no free story night rings it, an Uncharted run does
  T.freeBell = (R) => {
    if ([1, 2, 3, 4].some((n) => mk({ night: n, towers: undefined }).ab.bellOK) || !mk({ night: 5, towers: undefined }).ab.bellOK) R('mismatch', 'Storm Bell reward, free edition', 'the story has it from Night 5', 'the sim says otherwise');
    if (!/G\.ab\.bellOK = true/.test(fs.readFileSync(path.join(SRC, 'uncharted.js'), 'utf8')) || !LCE.unchartedFree()) R('mismatch', 'Storm Bell reward, free edition', 'ring it on Uncharted Coast now', 'an Uncharted run has no Storm Bell, or is not free');
  };
  // the free edition's "helps in the full game" notes: for every upgrade, ask the sim whether Nights 1-4 give it
  // anything to work on, and compare with what the Village is told
  T.freeIdle = (R) => {
    const games = [1, 2, 3, 4].map((n) => mk({ night: n, towers: undefined })); // the night's own towers
    const has = (t) => games.some((G) => LC.hasTower(G, t)), bell = games.some((G) => G.ab.bellOK);
    const dock = [1, 2, 3, 4].some((n) => { mk({ night: n }); for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (/[KR]/.test(LC.terrain(c, r))) return true; return false; });
    const can = { chapel: has('bell'), chapelB: bell, lampB: has('lamppost'), k_bell: bell, k_stun: bell, k_keeper: LC.AUTO_AFTER <= 4, shipwright: dock };
    const keys = [].concat(...Object.keys(LC.UPGRADES).map((id) => (id === 'lamp' ? ['lampA', 'lampB'] : [id, id + 'B'])), LC.KEEPER_TREE.map((n) => n.id));
    for (const k of keys) {
      const really = k in can ? can[k] : true;
      if (LC.perkHelps(k, 4) !== really) R('mismatch', 'Village, free edition', k + (really ? ' only helps in the full game' : ' helps on the free nights'), 'the sim says otherwise');
      if (!LC.perkHelps(k, 28)) R('mismatch', 'Village', k + ' helps in the full game', 'the rules find no use for it');
    }
  };
  T.gateCode = (R) => { const code = LCE.make('salt', () => 0.3); if (code.replace(/^LANT|-/g, '').length !== 12 || !LCE.check('LANT-123', 'salt').why === 'short') R('mismatch', 'unlock card', 'twelve letters and numbers after LANT', code); };
  // the rewind gift, measured by playing into a defeat and rewinding, against the number the card and message quote
  T.rewindGift = (R) => {
    for (const o of [{}, { meta: { seawallB: 1 } }, { storm: true }]) {
      const G = mk(Object.assign({ night: 8 }, o)); LC.startWave(G); const had = G.snaps[1].shells; G.phase = 'defeat'; LC.rewind(G);
      if (G.shells - had !== LC.rewindShells(G)) R('mismatch', 'rewind card', 'with ' + LC.rewindShells(G) + ' extra shells', 'got ' + (G.shells - had));
    }
    if ((srcText.ui.match(/LC\.rewindShells\(G\)/g) || []).length < 2) R('mismatch', 'rewind card and message', 'the number of extra shells', 'they do not both read LC.rewindShells');
  };
  // the defeat card adds up G.leakBy: a rewind must take the lost attempt's leaks out again
  T.rewindLeaks = (R) => {
    const G = mk({ night: 8 }); LC.startWave(G); run(G, 200, () => { if (G.phase === 'prep') LC.startWave(G); });
    if (G.phase !== 'defeat') { R('mismatch', 'defeat card', 'cost you the most', 'the test could not lose'); return; }
    const w = LC.rewindTarget(G), before = JSON.stringify(G.snaps[w].leakBy); LC.rewind(G);
    if (JSON.stringify(G.leakBy) !== before) R('mismatch', 'defeat card', 'cost you the most, N lives', 'leaks from the rewound attempt are still counted: ' + JSON.stringify(G.leakBy) + ', at that wave it was ' + before);
  };
  // Night 11's free upgrade when it was already bought, and the reset button
  T.gaveBack = (R) => {
    const G = { night: 11 }, k = LC.KEEPER_TREE.find((n) => n.id === NIGHT(11).reward.id);
    const d = ui.pay(G, { won: true, stars: 1, pearls: 10 }, { pearls: 0, campaign: { won: {} }, tree: { [k.id]: 1 } });
    if (d.pearls !== 10 + k.cost || G.gaveBack !== k.cost) R('mismatch', 'Night 11 reward card', 'your ' + k.cost + ' pearls are back', 'pearls after the win: ' + d.pearls + ' (10 earned)');
    ui.respec(d);
    if (!d.tree[k.id] || d.pearls !== 10 + k.cost) R('mismatch', 'Night 11 reward card', "it's still yours for good", 'after a reset: owned ' + !!d.tree[k.id] + ', pearls ' + d.pearls);
  };
  T.respecButton = (R) => {
    for (const d of [{ pearls: 0, tree: {} }, { pearls: 0, tree: { k_bell: 1 }, treeFree: { k_bell: 1 } }, { pearls: 0, tree: { k_cone: 1 } }]) {
      const offers = ui.refundable(d), got = ui.respec(JSON.parse(JSON.stringify(d))).pearls;
      if (offers !== got) R('mismatch', 'lighthouse panel', offers ? 'Reset and get your pearls back' : 'Nothing to get back yet', 'the button says ' + offers + ', a reset gives ' + got);
    }
    if (!/back \? '' : ' disabled'/.test(srcText.village)) R('mismatch', 'lighthouse panel', 'Nothing to get back yet', 'the button is not greyed when a reset gives nothing');
  };
  T.wonLines = (R) => {
    for (const n of range(1, 28)) {
      const rw = NIGHT(n).reward, name = { tower: (LC.TOWER_DEFS[rw.id] || {}).name, lens: 'Storm Bell', lamp: 'Moonlight Lamp' }[rw.kind], line = ui.wonLine(rw, name);
      const ok = { tower: 'You won the ' + name, pearls: 'You won ' + rw.n + ' pearls', village: 'You opened the Village', storm: 'You opened Storm Tide', node: 'You won a Keeper upgrade', lens: 'You won the Storm Bell', lamp: 'You won the Moonlight Lamp' }[rw.kind] + ' here.';
      if (line !== ok) R('misleading', 'Night ' + n + ' card', line, 'the reward is ' + rw.kind);
    }
  };
  T.halfPay = (R) => {
    const G = { night: 3 }, d = { pearls: 0, campaign: { won: { 3: 1 } }, tree: {} };
    ui.payWon(G, { won: true, stars: 1, pearls: 11 }, d);
    if (d.pearls !== 6 || !G.halfPay) R('mismatch', 'victory card on a replay', 'replays pay half', 'paid ' + d.pearls + ' of 11');
  };

  T.lensDead = (R) => { const G = mk(); if (LC.buyLens(G) || !/setCls\(\$\('lensbtn'\), 'hide', true/.test(srcText.ui)) R('mismatch', 'lighthouse lens panel', 'registered as unreachable', 'it can now be reached: write its tests'); };

  // "Welcome back. Wave N is waiting whenever you're ready": N is the wave that comes next, as left, and it waits for the player
  T.keptNight = (report) => {
    for (const n of [1, 7, 20]) {
      const G = mk({ night: n });
      put(G, 'harpoon');
      for (let w = 0; w < 3; w++) { G.offer = null; LC.startWave(G); G.queue = []; G.enemies.length = 0; run(G, 1); }
      const H = keptGame(G), next = H.wave + 1;
      run(H, 60);
      if (H.wave + 1 !== next || H.phase !== 'prep') report('mismatch', 'night ' + n, 'Wave ' + next + ' is waiting whenever you\'re ready.', 'it starts by itself (wave ' + H.wave + ', ' + H.phase + ')');
      if (next !== G.wave + 1 || H.shells !== G.shells || H.lives !== G.lives || H.towers.length !== G.towers.length) report('mismatch', 'night ' + n, 'Welcome back', 'not the night that was left: wave ' + next + ' for ' + (G.wave + 1) + ', ' + H.shells + ' shells for ' + G.shells);
      if (!LC.startWave(H) || H.wave !== next) report('mismatch', 'night ' + n, 'Wave ' + next + ' is waiting', 'tapping Start does not start it');
    }
  };

  // Storm Tide is remembered night by night: a win on one night says nothing about another
  T.stormNights = (R) => {
    const d = { pearls: 0, campaign: { won: {} }, tree: {} };
    ui.pay({ night: 7, storm: true }, { won: true, stars: 2, pearls: 4 }, d);
    ui.pay({ night: 12, storm: true }, { won: false, stars: 0, pearls: 1 }, d);
    if (JSON.stringify([d.stormBest, d.stormWon]) !== JSON.stringify([{ 7: 2 }, { 7: 1 }])) R('mismatch', 'Storm Tide cards', 'Your best on this night in Storm Tide', 'after a win on Night 7 and a loss on Night 12: ' + JSON.stringify([d.stormBest, d.stormWon]));
  };
  // the place named on a win card is the coast that night is fought on
  T.safePlace = (R) => {
    for (const n of range(1, 28)) { const G = mk({ night: n }); if (!LC.MAPS[G.map] || G.map !== (NIGHT(n).map || 'harbor')) R('mismatch', 'Night ' + n + ' win card', 'is safe.', 'the night is fought on ' + G.map); }
  };
  // Keeper upgrades count on story nights, Storm Tide and Endless, and not on the Uncharted Coast
  // bought in the lighthouse panel while a night is held: nothing from it reaches the night already being played
  T.keeperLater = (R) => { const G = mk({ night: 5 }), had = G.ab.max; ui.applyPerksLive(G, { upgrades: {}, perks: {}, tree: { k_flash3: 1 } }); if (G.ab.max !== had) R('mismatch', 'lighthouse panel, night held', 'changes start next night', 'Third charge reached tonight'); };
  T.keeperReach = (R) => {
    const meta = { k_flash3: 1 }, UN = createRequire(import.meta.url)(path.join(SRC, 'uncharted.js'));
    for (const o of [{ night: 5 }, { night: 5, storm: true }, { endless: true }]) if (LC.newGame(Object.assign({ seed: 1, meta, noEvents: true }, o)).ab.max !== 3) R('mismatch', 'lighthouse panel', 'it helps on every night and in Endless', 'not in ' + JSON.stringify(o));
    const G = UN.newRun({ seed: 1234, towers: UN.towersFor(LC.TOWER_ORDER), meta });
    if (G.ab.max !== 2) R('mismatch', 'lighthouse panel', 'except on the Uncharted Coast', 'an Uncharted run holds ' + G.ab.max + ' Bursts');
  };
  // the tower locked into the pick is one of that night's towers, won or not
  T.lockedPick = (R) => { for (const n of range(7, 11)) if (NIGHT(n).newTower && NIGHT(n).towers.indexOf(NIGHT(n).newTower) < 0) R('mismatch', 'Night ' + n + ' tower pick', 'always comes along on this night', NIGHT(n).newTower + ' is not offered'); };
  return T;
}

export const KNOWN = [];
export const REGISTER = {
  "sim:TOWER_DEFS.harpoon.desc": {
    "Fires quickly at one target at a time.": "harpoon"
  },
  "sim:TOWER_DEFS.harpoon.blurb": {
    "It fires quick, accurate shots at whatever is in front": "harpoon"
  },
  "sim:TOWER_DEFS.harpoon.tip": {
    "It's a good all-rounder. Puffs shrug off some of the damage, but the level 3 Lance goes straight through armor.": "puffFluff lance"
  },
  "sim:TOWER_DEFS.harpoon.levels.2.bd": {
    "Heavy bolts that pierce armor": "lance"
  },
  "sim:TOWER_DEFS.harpoon.alt.bd": {
    "Fires faster, but can't pierce armor": "lance"
  },
  "sim:TOWER_DEFS.net.desc": {
    "Slows down a whole group at once.": "net"
  },
  "sim:TOWER_DEFS.net.blurb": {
    "It slows a whole group, so your other towers get more time to hit them": "net"
  },
  "sim:TOWER_DEFS.net.tip": {
    "It's great against bunched-up fog. A netted Puff can't puff up, so Harpoons hit it for full damage.": "net puffFluff"
  },
  "sim:TOWER_DEFS.net.levels.2.bd": {
    "A heavy net that drags fog almost to a stop": "net"
  },
  "sim:TOWER_DEFS.net.alt.bd": {
    "It hurts much more, but slows less than your net does now": "net"
  },
  "sim:TOWER_DEFS.mortar.desc": {
    "It's slow to fire, but the blast is big.": "mortar"
  },
  "sim:TOWER_DEFS.mortar.blurb": {
    "Its big blasts hit everything nearby and crack open armor and shells": "mortar"
  },
  "sim:TOWER_DEFS.mortar.tip": {
    "It's best against crowds, and its blasts split Crawler armor for good. Wisps are too quick for it and take only half damage.": "mortar"
  },
  "sim:TOWER_DEFS.mortar.levels.2.bd": {
    "A much wider blast": "mortar"
  },
  "sim:TOWER_DEFS.mortar.alt.bd": {
    "It fires smaller shells much more often": "mortar"
  },
  "sim:TOWER_DEFS.bell.desc": {
    "Hits all the fog nearby and finds Snuffers.": "bell"
  },
  "sim:TOWER_DEFS.bell.blurb": {
    "It floats on the water, hits all the fog around it and reveals hidden Snuffers": "bell"
  },
  "sim:TOWER_DEFS.bell.tip": {
    "Put it by the sea lane. Passing Snuffers can put it out, so a Lamp Post helps.": "bellLane snuffer bellDouse"
  },
  "sim:TOWER_DEFS.bell.levels.2.bd": {
    "It rings hard enough to stun fog for a moment": "bell"
  },
  "sim:TOWER_DEFS.bell.alt.bd": {
    "It rings more often and reaches farther": "bell"
  },
  "sim:TOWER_DEFS.lamppost.desc": {
    "Helps nearby towers fire faster and spot fog.": "lamp snuffer"
  },
  "sim:TOWER_DEFS.lamppost.blurb": {
    "Towers near it fire 20% faster and can't be put out. It shows Snuffers close by. It doesn't attack": "lamp"
  },
  "sim:TOWER_DEFS.lamppost.tip": {
    "Build your best towers around it. Each upgrade makes them fire even faster.": "lamp"
  },
  "sim:TOWER_DEFS.lamppost.levels.2.bd": {
    "Nearby towers fire faster still": "lamp"
  },
  "sim:TOWER_DEFS.lamppost.alt.bd": {
    "Your towers hit fog in its light 20% harder": "searchlight"
  },
  "sim:TOWER_DEFS.foghorn.desc": {
    "Pushes fog back the way it came.": "foghorn"
  },
  "sim:TOWER_DEFS.foghorn.blurb": {
    "It pushes nearby fog back the way it came, so your other towers get more time": "foghorn"
  },
  "sim:TOWER_DEFS.foghorn.tip": {
    "Place it near your strongest towers. It can push the same enemy up to 3 times. Giants only slow down.": "foghorn"
  },
  "sim:TOWER_DEFS.foghorn.levels.2.bd": {
    "Pushes fog back even farther": "foghorn"
  },
  "sim:TOWER_DEFS.foghorn.alt.bd": {
    "Slows fog by 50% instead of pushing it, even giants": "foghorn"
  },
  "sim:TOWER_DEFS.tidemill.desc": {
    "Earns you shells after every wave.": "tidemill"
  },
  "sim:TOWER_DEFS.tidemill.blurb": {
    "It earns you shells after every wave, but less while it's flooded at high tide": "tidemill"
  },
  "sim:TOWER_DEFS.tidemill.tip": {
    "Build it early, on sand away from the fog's path. You can have two a night.": "tidemill"
  },
  "sim:TOWER_DEFS.tidemill.levels.2.bd": {
    "It earns you the most shells": "tidemill"
  },
  "sim:TOWER_DEFS.tidemill.alt.bd": {
    "It earns less, but it helps you fight at high tide": "sluice"
  },
  "sim:TOWER_DEFS.kelp.desc": {
    "Sits on the path and holds fog still.": "kelp"
  },
  "sim:TOWER_DEFS.kelp.blurb": {
    "It goes right on the fog's path. When something steps in, it grabs the whole bunch and holds them still": "kelp"
  },
  "sim:TOWER_DEFS.kelp.tip": {
    "Put it where lots of your towers can reach. They hit snared fog 25% harder. Giants only slow down.": "kelp"
  },
  "sim:TOWER_DEFS.kelp.levels.2.bd": {
    "It holds on to fog for longer": "kelp"
  },
  "sim:TOWER_DEFS.kelp.alt.bd": {
    "It hurts whatever it's holding": "kelp"
  },
  "sim:TOWER_DEFS.crabpot.desc": {
    "Grabs fog from the sea lane and crushes it.": "crabTide crab"
  },
  "sim:TOWER_DEFS.crabpot.blurb": {
    "It grabs fog wading in the water, one at a time, and crushes it. It's busiest at high tide": "crabTide"
  },
  "sim:TOWER_DEFS.crabpot.tip": {
    "Build it beside the sea lane before the tide comes in. It does double damage to Shellback shells.": "crab"
  },
  "sim:TOWER_DEFS.crabpot.levels.2.bd": {
    "One huge crab with one huge crush": "flavour: a title or name, states no rule"
  },
  "sim:TOWER_DEFS.crabpot.alt.bd": {
    "It grabs twice as often with a smaller crush": "crab"
  },
  "sim:ENEMY_DEFS.wisp.desc": {
    "They're small, quick and fragile, and they come in swarms.": "wisp"
  },
  "sim:ENEMY_DEFS.wisp.tip": {
    "Use Harpoons and Nets. Mortars are too slow to hit them well.": "mortar"
  },
  "sim:ENEMY_DEFS.puff.desc": {
    "It's slow, tough and fluffy, and it costs you 2 lives if it gets through.": "lives"
  },
  "sim:ENEMY_DEFS.puff.tip": {
    "Harpoons sink into the fluff unless a Net has it. Mortars and your Burst work too.": "puffFluff"
  },
  "sim:ENEMY_DEFS.crawler.desc": {
    "It wears armor, so small hits barely scratch it.": "crawlerArmor"
  },
  "sim:ENEMY_DEFS.crawler.tip": {
    "A Mortar blast splits the armor. Your Burst and the Harpoon's level 3 Lance get through it too.": "mortar crawlerArmor"
  },
  "sim:ENEMY_DEFS.snuffer.desc": {
    "It hides in the dark, where towers can't see it, and snuffs out their lamps so they stop firing.": "snuffer"
  },
  "sim:ENEMY_DEFS.snuffer.tip": {
    "Light it up with a Burst, a Bell Buoy or a Lamp Post.": "snuffer"
  },
  "sim:ENEMY_DEFS.drifter.desc": {
    "Pop one, and two Wisps come out.": "drifter"
  },
  "sim:ENEMY_DEFS.drifter.tip": {
    "Have Nets or Bell Buoys ready to catch the Wisps.": "drifter bell net"
  },
  "sim:ENEMY_DEFS.shellback.desc": {
    "Its shell soaks up damage first, and you can't slow it until the shell breaks.": "shellPool shellSlow"
  },
  "sim:ENEMY_DEFS.shellback.tip": {
    "Mortars and Crab Pots do double damage to the shell. A Kelp Snare can still hold it.": "mortar crab shellSlow"
  },
  "sim:ENEMY_DEFS.fogwhale.desc": {
    "It's a giant, and it costs you 10 lives if it reaches the village.": "lives"
  },
  "sim:ENEMY_DEFS.fogwhale.tip": {
    "Hit it with every Burst you have. Nets, Foghorns and Kelp Snares slow it down.": "whale"
  },
  "sim:ENEMY_DEFS.oldfog.desc": {
    "The fog that started it all. It changes as it weakens, and the tide turns mid-fight.": "oldFog"
  },
  "sim:ENEMY_DEFS.oldfog.tip": {
    "Burst its fog banks. Towers can't move by then, so build on grass as well as beach.": "oldFog whale"
  },
  "sim:UPGRADES.chapel.a": {
    "Bell Buoys cost 20% less": "chapelCost"
  },
  "sim:UPGRADES.chapel.b": {
    "Storm Bell recharges 8 seconds faster": "chapelBell"
  },
  "sim:UPGRADES.netloft.a": {
    "Start with 30 extra shells on most nights": "netShells"
  },
  "sim:UPGRADES.netloft.b": {
    "Move two towers each tide": "moveTwo"
  },
  "sim:UPGRADES.lamp.a": {
    "Burst recharges 1 second faster": "lampA"
  },
  "sim:UPGRADES.lamp.b": {
    "Lamp Posts speed towers up a little more: 22%, not 20%": "lampB"
  },
  "sim:UPGRADES.seawall.a": {
    "Start with 5 extra lives": "seawallLives"
  },
  "sim:UPGRADES.seawall.b": {
    "Rewinding outside Storm Tide gives 100 shells, not 50": "seawallRewind"
  },
  "sim:UPGRADES.shipwright.a": {
    "Towers on docks and rocks shoot 15% farther": "shipReach"
  },
  "sim:UPGRADES.shipwright.b": {
    "Sell towers for 80% of their cost": "shipSell"
  },
  "sim:KEEPER_TREE.0.desc": {
    "Hold 3 Bursts instead of 2": "kFlash3"
  },
  "sim:KEEPER_TREE.1.desc": {
    "Your Burst recharges 3 seconds faster": "kRecharge"
  },
  "sim:KEEPER_TREE.2.desc": {
    "Your Burst covers a wider area": "kCone"
  },
  "sim:KEEPER_TREE.3.desc": {
    "Hidden fog stays lit for 6 seconds": "kBurn"
  },
  "sim:KEEPER_TREE.4.desc": {
    "Your Burst hits 30% harder": "kLens"
  },
  "sim:KEEPER_TREE.5.desc": {
    "The Storm Bell recharges 15 seconds faster": "kBell"
  },
  "sim:KEEPER_TREE.6.desc": {
    "The Storm Bell stuns for 3.5 seconds": "kStun"
  },
  "sim:KEEPER_TREE.7.desc": {
    "When Auto-Burst is on, it hits at 60% power instead of 40%": "kKeeper"
  },
  "sim:FLOTSAM.salvage.desc": {
    "You get 90 shells to spend however you like.": "cardSalvage"
  },
  "sim:FLOTSAM.driftwood.desc": {
    "Your next tower costs nothing, whichever one you build. It is worth most on your priciest tower.": "cardDriftwood"
  },
  "sim:FLOTSAM.whetstone.desc": {
    "Your next upgrade is free, whatever it is.": "cardWhetstone"
  },
  "sim:FLOTSAM.lampoil.desc": {
    "One extra Burst charge tonight.": "cardLampOil"
  },
  "sim:FLOTSAM.slack.desc": {
    "The tide turns 2 waves later.": "cardSlack"
  },
  "sim:FLOTSAM.tar.desc": {
    "Nets slow fog harder tonight. A 45% slow becomes 60%.": "cardTar",
  },
  "sim:FLOTSAM.fuse.desc": {
    "Tonight Mortar blasts are about a third wider, and Big Shell's about a fifth.": "cardFuse",
  },
  "sim:FLOTSAM.lamps.desc": {
    "Tonight Lamp Posts speed up towers from half again as far away.": "cardLamps",
  },
  "sim:FLOTSAM.bellmetal.desc": {
    "Storm Bell recharges 15 seconds faster tonight.": "bellMetal"
  },
  "sim:FLOTSAM.thick.desc": {
    "100 shells now, but the fog is 30% tougher for 2 waves.": "cardThick"
  },
  "sim:FLOTSAM.swift.desc": {
    "Fog moves 15% faster tonight, but popping it pays about a quarter more.": "cardSwift",
  },
  "sim:FLOTSAM.wrecker.desc": {
    "Get 150 shells, but lose 3 lives.": "cardWrecker"
  },
  "sim:RULES.0.desc": {
    "The fog moves 20% faster": "ruleSwift"
  },
  "sim:RULES.1.desc": {
    "You start with 25% fewer shells": "ruleLean"
  },
  "sim:RULES.2.desc": {
    "Popping fog pays more, but towers cost 20% more": "ruleBounty"
  },
  "sim:LENS.0.desc": {
    "The beam does 12 damage a second and cools 40% faster": "lensDead"
  },
  "sim:LENS.1.desc": {
    "A wider beam that keeps hunting at 60% power when you let go": "lensDead"
  },
  "sim:LENS.2.desc": {
    "An even wider, stronger beam that hunts at 80% power": "lensDead"
  },
  "sim:NIGHTS.1.name": {
    "First Light": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.1.sub": {
    "Wisps drift in from the sea": "n1"
  },
  "sim:NIGHTS.2.name": {
    "Puffs Drift In": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.2.sub": {
    "Puffs are slow, fluffy and hard to pop": "n2"
  },
  "sim:NIGHTS.2.counter": {
    "Puffs shrug off part of a Harpoon hit. Net one first and your Harpoons hit it with full force.": "puffFluff"
  },
  "sim:NIGHTS.3.name": {
    "Armored Crawlers": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.3.sub": {
    "Crawlers wear armor that shrugs off hits": "n3"
  },
  "sim:NIGHTS.3.counter": {
    "Crawler armor shrugs off most hits. Mortar blasts crack it open.": "mortar"
  },
  "sim:NIGHTS.4.name": {
    "High Water": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.4.sub": {
    "Keep your towers out of the wet as the tide comes and goes": "n4"
  },
  "sim:NIGHTS.4.counter": {
    "At high tide, towers on wet sand fire slower. Towers on grass stay dry.": "waterlog"
  },
  "sim:NIGHTS.5.name": {
    "Snuffers in the Dark": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.5.sub": {
    "Some of this fog hides where you can't see it": "n5"
  },
  "sim:NIGHTS.6.name": {
    "Drifters": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.6.sub": {
    "Pop a Drifter and you get two Wisps": "n6"
  },
  "sim:NIGHTS.7.name": {
    "Busy Harbor": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.7.sub": {
    "The harbor is busy with a bit of everything": "n7"
  },
  "sim:NIGHTS.8.name": {
    "The Fog Whale": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.8.sub": {
    "A giant rises from the sea": "n8"
  },
  "sim:NIGHTS.9.name": {
    "Shellbacks": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.9.sub": {
    "You can't slow a Shellback until its shell breaks": "n9"
  },
  "sim:NIGHTS.10.name": {
    "Spring Tide": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.10.sub": {
    "The tide turns every two waves": "n10"
  },
  "sim:NIGHTS.11.name": {
    "Everything at Once": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.11.sub": {
    "Every kind of fog comes in one night": "n11"
  },
  "sim:NIGHTS.12.name": {
    "The Long Night": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.12.sub": {
    "You get fifteen waves, so bring your six best towers": "n12 loadout12"
  },
  "sim:NIGHTS.13.name": {
    "Low Tide Landing": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.13.sub": {
    "Welcome to Kelp Cove, with a new lighthouse to guard": "n13"
  },
  "sim:NIGHTS.14.name": {
    "Two Doors": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.14.sub": {
    "The fog switches sides every two waves": "n14tide"
  },
  "sim:NIGHTS.15.name": {
    "Deep Shallows": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.15.sub": {
    "High tide stays in, so use the water": "n15"
  },
  "sim:NIGHTS.16.name": {
    "Lights Out": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.16.sub": {
    "Snuffers slip into half of tonight's waves": "n16"
  },
  "sim:NIGHTS.17.name": {
    "Shell Garden": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.17.sub": {
    "Shellbacks are hiding in the kelp": "n17"
  },
  "sim:NIGHTS.18.name": {
    "Drift and Pop": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.18.sub": {
    "Drifters keep coming, and they split when popped": "n18"
  },
  "sim:NIGHTS.19.name": {
    "Fog Bank": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.19.sub": {
    "Five kinds of fog come tonight, and plenty of each": "n19"
  },
  "sim:NIGHTS.20.name": {
    "The Cove Whale": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.20.sub": {
    "The giant is coming up the cove": "n20"
  },
  "sim:NIGHTS.21.name": {
    "First Frost": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.21.sub": {
    "At Ice Pier you can build on the ice until it thaws": "n21"
  },
  "sim:NIGHTS.22.name": {
    "The Thaw": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.22.sub": {
    "High tide melts the pier": "n22"
  },
  "sim:NIGHTS.23.name": {
    "Cracking Pier": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.23.sub": {
    "Waves of shells are crossing the thin ice": "n23"
  },
  "sim:NIGHTS.24.name": {
    "White Out": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.24.sub": {
    "Some waves bring Snuffers through the snow": "n16"
  },
  "sim:NIGHTS.25.name": {
    "Floes": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.25.sub": {
    "The fog slides in by the bunch": "n25"
  },
  "sim:NIGHTS.26.name": {
    "Deep Freeze": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.26.sub": {
    "Long low tides end in sudden floods": "n26"
  },
  "sim:NIGHTS.27.name": {
    "Midnight Pier": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.27.sub": {
    "Five kinds of fog are out on the ice": "n27"
  },
  "sim:NIGHTS.28.name": {
    "The Frozen Whale": "flavour: a title or name, states no rule"
  },
  "sim:NIGHTS.28.sub": {
    "The last giant of the coast is here": "n28"
  },
  "sim:challenge.1": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.2": {
    "Win without losing a life or rewinding, and build 4 towers or fewer": "goals"
  },
  "sim:challenge.3": {
    "Win without losing a life or rewinding, and build 6 towers or fewer": "goals"
  },
  "sim:challenge.4": {
    "Win without losing a life or rewinding, and don't build a Mortar": "goals"
  },
  "sim:challenge.5": {
    "Win without losing a life or rewinding, and build 7 towers or fewer": "goals"
  },
  "sim:challenge.6": {
    "Win without losing a life or rewinding, and don't build a Net": "goals"
  },
  "sim:challenge.7": {
    "Win without losing a life or rewinding, and build 8 towers or fewer": "goals"
  },
  "sim:challenge.8": {
    "Win without losing a life or rewinding, and don't build a Foghorn": "goals"
  },
  "sim:challenge.9": {
    "Win without losing a life or rewinding, and don't ring the Storm Bell": "goals"
  },
  "sim:challenge.10": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.11": {
    "Win without losing a life or rewinding, and build 10 towers or fewer": "goals"
  },
  "sim:challenge.12": {
    "Win without losing a life or rewinding, and don't ring the Storm Bell": "goals"
  },
  "sim:challenge.13": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.14": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.15": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.16": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.17": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.18": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.19": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.20": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.21": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.22": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.23": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.24": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.25": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.26": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.27": {
    "Win without losing a life or rewinding": "goals"
  },
  "sim:challenge.28": {
    "Win without losing a life or rewinding": "goals"
  },
  "ui": {
    "(pointer: fine)": "flavour: code string (CSS class or media query), never shown",
    " and the nights after it are part of the full game.": "gateNights",
    " and the rest of the coast are part of the full game.": "gateNights",
    "See the full game": "gateNights",
    " is part of it": "gateNights",
    "Get the full game": "gateNights",
    "your Endless run": "unchecked: what a second tap does is page behaviour, measured by state-check --only held",
    "your Storm Tide run on Night ": "unchecked: what a second tap does is page behaviour, measured by state-check --only held",
    "your run on Night ": "unchecked: what a second tap does is page behaviour, measured by state-check --only held",
    "Tap again to leave your coast. This wave will start over when you go back.": "unchecked: what a second tap does is page behaviour, measured by state-check --only held",
    "Tap again and ": "unchecked: what a second tap does is page behaviour, measured by state-check --only held",
    " will be lost.": "unchecked: what a second tap does is page behaviour, measured by state-check --only held",
    " Your best is saved.": "unchecked: saved as each wave is cleared, measured in the page by state-check --only records",
    "You've won it before.": "stormNights",
    "Your best on this night in Storm Tide is ": "stormNights",
    "You've won this night on Storm Tide before.": "stormNights",
    "You haven't earned a Storm Tide star on this night yet.": "stormNights",
    "The lanterns burn, but ": "safePlace",
    " took a hit.": "safePlace",
    "The lanterns burn bright. ": "safePlace",
    " is safe.": "safePlace",
    " always comes along on this night. ": "lockedPick",
    " always comes along on this night.": "lockedPick",
    "There's no fog to hit yet, so save your Burst for the wave.": "unchecked: a tap on the Burst button before a wave, measured in the page by state-check --only records",
    "(prefers-reduced-motion: reduce)": "flavour: code string (CSS class or media query), never shown",
    "Ready? Tap Start and the fog will come.": "flavour: button label, heading or unit word, states no rule",
    ", not enough shells yet": "reasons",
    "Each bolt does ": "panel",
    " damage through armor, and it fires ": "panel",
    " times a second.": "panel",
    "Each shot does ": "panel",
    " damage, and it fires ": "panel",
    "Each net does ": "panel",
    " damage and slows the fog by ": "panel",
    "Each blast does ": "panel",
    " damage to everything close by.": "panel",
    " it does ": "panel",
    " damage to all the fog around it": "panel",
    " and stuns it.": "panel",
    "Nearby towers fire ": "panel searchPanel",
    " faster and can see hidden fog.": "panel searchPanel",
    " damage and ": "panel",
    "pushes the fog back.": "panel",
    "slows the fog by ": "panel",
    "It's flooded, so it only earns ": "panel",
    "It earns you ": "panel",
    " shells after every wave": "panel",
    " and slows fog at high tide.": "panel",
    "It holds fog for ": "panel",
    " and stings it for ": "panel",
    " damage a second.": "panel",
    "It holds a bunch of fog still for ": "panel",
    " now, so it's fully upgraded.": "flavour: button label, heading or unit word, states no rule",
    "It's fully upgraded.": "flavour: button label, heading or unit word, states no rule",
    "Next, choose ": "branchCost",
    "Next, you can choose ": "branchCost",
    "hits harder": "panelNext",
    " times a second": "panelNext",
    "fires faster": "panelNext",
    "slows fog by ": "panelNext",
    "slows more": "panelNext",
    "speeds towers up by ": "panelNext",
    "speeds towers up more": "panelNext",
    " shells a wave": "panelNext",
    "earns more": "panelNext",
    "holds fog for ": "panelNext",
    "holds longer": "panelNext",
    "reaches farther": "panelNext",
    "has a bigger blast": "panelNext",
    "works every ": "panelNext",
    "works more often": "panelNext",
    "pushes fog ": "panelNext",
    "pushes farther": "panelNext",
    "Upgraded, it ": "panelNext",
    "They're quick, so ": "advice",
    " work best.": "advice",
    "catch them with a Burst.": "advice",
    "Harpoons are weak on them, so ": "puffFluff",
    "They're tough, so ": "advice",
    "Small hits bounce off, so try ": "crawlerAdvice",
    "Bell Buoy": "snuffer",
    "Lamp Post": "snuffer",
    " lights them up.": "snuffer",
    "Bell Buoys": "drifter",
    "They split into Wisps, so have ": "drifter",
    "Crab Pots": "advice shellSlow",
    " break their shells twice as fast.": "advice shellSlow",
    "No slowing them till the shell breaks, so keep hitting.": "advice shellSlow",
    "Kelp Snares": "whale",
    "Burst it all you can.": "whale",
    " slow it.": "whale",
    "This is the Old Fog. ": "flavour: button label, heading or unit word, states no rule",
    "This is the ": "flavour: button label, heading or unit word, states no rule",
    "These are ": "flavour: button label, heading or unit word, states no rule",
    " It fires ": "lamp",
    " faster near a lamp.": "lamp",
    "The beam does ": "lensDead",
    " damage a second": "lensDead",
    " and can aim itself": "lensDead",
    "Lighthouse Lens": "lensDead",
    " of 3": "lensDead",
    "Plain glass": "lensDead",
    "Next is ": "lensDead",
    "It's fully upgraded, and the beam aims itself when you let go": "lensDead",
    ", flips in ": "lensDead",
    "Start wave 1": "flavour: button label, heading or unit word, states no rule",
    "Call wave ": "flavour: button label, heading or unit word, states no rule",
    "tap when ready · +": "buttons",
    "tap when ready": "buttons",
    " bonus shells": "buttons",
    "tide mv": "flavour: code string (CSS class or media query), never shown",
    "For 3 stars": "flavour: code string used to leave that line out, never shown",
    " extra shells.": "rewindGift",
    "The tide turned back and you got ": "rewindGift lastFogRewind",
    " extra shells. Wave ": "rewindGift",
    " waits for you.": "lastFogRewind",
    "Pearls (Storm Tide pays half)": "halfPay",
    "Pearls (replays pay half)": "halfPay",
    "Bonus pearls": "flavour: button label, heading or unit word, states no rule",
    "Tide turning": "flavour: button label, heading or unit word, states no rule",
    "finish this wave": "flavour: button label, heading or unit word, states no rule",
    "fog rolling in": "flavour: button label, heading or unit word, states no rule",
    "Fog won": "flavour: button label, heading or unit word, states no rule",
    "For your third star: ": "goals",
    "You've missed the third star tonight. You can try again any time.": "goals",
    "Tap to close": "flavour: button label, heading or unit word, states no rule",
    "Only one fog left!": "onlyOne",
    ", and it fires ": "choice",
    "stuns it.": "choice",
    "stuns it for ": "choice",
    "pushes the fog back ": "choice",
    " It reaches ": "choice",
    " Rewinding gives up your third star.": "stormRewind",
    "Storm Tide pays half pearls.": "stormHalf",
    "That also ends your second star tonight.": "starCost",
    "That also ends your third star tonight.": "starCost",
    "Any tower you build now ends your third star tonight.": "starCost",
    "Build a tower first. Tap an open spot on the coast.": "flavour: button label, heading or unit word, states no rule",
    "You need ": "reasons",
    " for the ": "reasons",
    "That spot is underwater right now": "reasons",
    "You can't block the fog's path": "reasons",
    "This one goes in shallow water": "reasons",
    "You haven't unlocked that one yet": "reasons",
    "You can only build two Tide Mills a night": "reasons",
    "Kelp goes on the fog's path": "reasons",
    "Tide Mills go on dry sand": "reasons",
    "There's a street lamp here": "reasons",
    "You can't build there": "reasons",
    "You can't move it there": "flavour: button label, heading or unit word, states no rule",
    "Nice! Your ": "firstPad",
    " shells left are enough for ": "firstPad",
    "one more Harpoon": "firstPad",
    ", then tap Start.": "firstPad",
    "Fog is coming for your lighthouse. Tap the ring under the arrow to build a Harpoon.": "flavour: button label, heading or unit word, states no rule",
    "Tap your tower to upgrade it.": "levelUp",
    "Tap the fog to hit it with a Lantern Burst. You have two, and they recharge.": "twoBursts",
    "High tide! Fog comes by sea, and towers on the sand fire slower.": "waterlog tideWords",
    "Snuffers hide in the dark. A Burst or the bell lights them up.": "snuffer",
    "It slows a group, and helps Harpoons bite on Puffs.": "puffFluff",
    "Big blasts hit crowds and split armor for good.": "mortar",
    "It floats, hits fog nearby and finds Snuffers.": "bell",
    "It boosts towers nearby and reveals Snuffers.": "lamp",
    "It pushes fog back, so your towers get more time.": "foghorn",
    "It earns shells each wave, less when flooded.": "tidemill",
    "Put it on the path to hold fog in place.": "kelp",
    "An upgrade costs ": "levelUp",
    " shells. You'll have enough soon.": "levelUp",
    "tide hold": "flavour: code string (CSS class or media query), never shown",
    "Your new ": "flavour: button label, heading or unit word, states no rule",
    " is ready to build. ": "flavour: button label, heading or unit word, states no rule",
    "Your Storm Bell is ready. Tap it to stun the fog and relight dark towers.": "stormBell snuffer",
    "The tide is coming in!": "flavour: button label, heading or unit word, states no rule",
    "High tide! ": "waterlog",
    "High tide! The fog is coming in by sea.": "tideWords",
    "Low tide! The fog is back on the beach.": "tideWords",
    "Tap a tower, then Move, to shift it free. You get ": "moveTwo haulFree",
    " each time the tide turns.": "moveTwo haulFree",
    "Towers on wet sand fire slower until the water goes out. Grass stays dry.": "waterlog",
    "The tide comes in after the next wave. Blue arrows show the fog's new way.": "tideWarn",
    "s are coming": "flavour: the names are the game's own, and the advice after them is checked line by line as the fog advice",
    "warn fogtip": "flavour: code string (CSS class or media query), never shown",
    " shells for wave ": "clearPaid",
    "The Old Fog is pulling the tide in! The sand floods in a moment.": "oldFogWarn",
    "The Old Fog is pushing the tide out! The sand dries in a moment.": "oldFogWarn",
    ", and your finds paid ": "clearPaid",
    "A fog bank rolls in": "flavour: button label, heading or unit word, states no rule",
    "Here comes the Old Fog!": "flavour: button label, heading or unit word, states no rule",
    "Here comes a Fog Whale!": "flavour: button label, heading or unit word, states no rule",
    "A Snuffer put out a tower! Use a Burst or ring the bell to relight it": "snuffer",
    "warn must": "flavour: code string (CSS class or media query), never shown",
    "The Old Fog": "flavour: button label, heading or unit word, states no rule",
    "The Fog Whale": "flavour: button label, heading or unit word, states no rule",
    " breathed out a fog bank! Clear it with a Burst": "whale",
    "Tap to skip": "flavour: button label, heading or unit word, states no rule",
    "That was the Old Fog, and it has the boats' lost lamps.": "flavour: story colour, no rule or number a player would plan around",
    "It could have come closer. Why did it only look?": "flavour: story colour, no rule or number a player would plan around",
    "Go on": "flavour: button label, heading or unit word, states no rule",
    "Next: Night ": "flavour: button label, heading or unit word, states no rule",
    "For 3 stars on Night ": "flavour: button label, heading or unit word, states no rule",
    "Every night is yours. There are always uncharted coasts to sail.": "unchecked: advice or invitation, not a rule the sim can decide",
    "Replay any night you like": "unchecked: advice or invitation, not a rule the sim can decide",
    "Lantern Coast": "flavour: button label, heading or unit word, states no rule",
    "Storm Tide": "flavour: button label, heading or unit word, states no rule",
    " lives left · ": "flavour: button label, heading or unit word, states no rule",
    "Free to start · no ads": "unchecked: advice or invitation, not a rule the sim can decide",
    "Lantern Coast · Night ": "flavour: button label, heading or unit word, states no rule",
    "Image saved, link copied": "unchecked: needs a browser (share, install and save screens)",
    "Keep your progress": "unchecked: needs a browser (share, install and save screens)",
    " Tap Share, then Add to Home Screen. Otherwise Safari may clear your save if you're away for 7 days. You can also back it up with a save code, in Settings (the gear on the map).": "unchecked: needs a browser (share, install and save screens)",
    "The fog reached the village": "flavour: button label, heading or unit word, states no rule",
    " got the better of you. Once a ": "lastFogRewind",
    ", you can turn back the tide and try again from wave ": "lastFogRewind",
    "Give up": "lastFogRewind",
    "Rewind to wave ": "lastFogRewind",
    " is waiting whenever you're ready.": "keptNight",
    "Welcome back. Wave ": "keptNight",

    "tide rw": "flavour: code string (CSS class or media query), never shown",
    "The Long Night, but tougher. ": "flavour: button label, heading or unit word, states no rule",
    "/3 stars": "flavour: button label, heading or unit word, states no rule",
    "You haven't earned a star here yet.": "flavour: button label, heading or unit word, states no rule",
    "Win Night 12 to unlock": "flavour: button label, heading or unit word, states no rule",
    "Uncharted Coast ": "flavour: button label, heading or unit word, states no rule",
    "Endless Long Night": "flavour: button label, heading or unit word, states no rule",
    " of 3 stars.": "flavour: button label, heading or unit word, states no rule",
    "Win Night ": "flavour: button label, heading or unit word, states no rule",
    "unlock Storm Tide.": "flavour: button label, heading or unit word, states no rule",
    "unlock Night ": "flavour: button label, heading or unit word, states no rule",
    "finish the coast.": "flavour: button label, heading or unit word, states no rule",
    "The fog won this time": "flavour: button label, heading or unit word, states no rule",
    "You held out for ": "flavour: button label, heading or unit word, states no rule",
    " That's your best run yet!": "flavour: button label, heading or unit word, states no rule",
    "The fog got in before you could clear a wave. Have another go!": "flavour: story colour, no rule or number a player would plan around",
    "The village is still standing. Try again.": "flavour: story colour, no rule or number a player would plan around",
    "The fog got through at last": "flavour: button label, heading or unit word, states no rule",
    "Waves survived": "flavour: button label, heading or unit word, states no rule",
    "Best run": "flavour: button label, heading or unit word, states no rule",
    "new best!": "flavour: button label, heading or unit word, states no rule",
    "Waves cleared": "flavour: button label, heading or unit word, states no rule",
    "Lives left": "flavour: button label, heading or unit word, states no rule",
    "Best Storm stars": "flavour: button label, heading or unit word, states no rule",
    "Best stars": "flavour: button label, heading or unit word, states no rule",
    "Pearls earned": "flavour: button label, heading or unit word, states no rule",
    "Win the night.": "flavour: button label, heading or unit word, states no rule",
    "Lose no more than 5 lives (you lost ": "starsNight",
    " cost you the most, ": "rewindLeaks",
    "See the coast": "flavour: button label, heading or unit word, states no rule",
    "Every boat is home": "flavour: button label, heading or unit word, states no rule",
    "Play again": "flavour: button label, heading or unit word, states no rule",
    "See what you won": "flavour: button label, heading or unit word, states no rule",
    "Next night": "flavour: button label, heading or unit word, states no rule",
    "Replay this night": "flavour: button label, heading or unit word, states no rule",
    "Try again": "flavour: button label, heading or unit word, states no rule",
    "All nights": "flavour: button label, heading or unit word, states no rule",
    "Tap again to restart": "flavour: button label, heading or unit word, states no rule",
    "Smooth drawing": "unchecked: needs a browser (share, install and save screens)",
    "Glow and mist": "unchecked: needs a browser (share, install and save screens)",
    "Show frame rate": "unchecked: needs a browser (share, install and save screens)",
    "Share play data": "unchecked: needs a browser (share, install and save screens)",
    "Back up your progress": "unchecked: needs a browser (share, install and save screens)",
    "The full game is unlocked. Thank you for playing.": "unchecked: needs a browser (share, install and save screens)",
    "Full screen": "unchecked: needs a browser (share, install and save screens)",
    "Play without the browser bars": "unchecked: needs a browser (share, install and save screens)",
    "The waves never stop. How long can you last?\n": "flavour: button label, heading or unit word, states no rule",
    "tide two": "flavour: code string (CSS class or media query), never shown",
    "Storm Tide rules for Night ": "flavour: heading, states no rule",
    "Rough sea": "flavour: button label, heading or unit word, states no rule",
    "The fog is faster and gets tougher as the night goes on.": "stormRules",
    "Fewer lives": "flavour: button label, heading or unit word, states no rule",
    "You start with ": "stormRules",
    " lives instead of ": "stormRules",
    "Pick six towers": "pickSix",
    " is new, so it's coming along. ": "pickSix",
    "You can pick again ": "pickSix",
    "before every run.": "pickSix",
    "before every night.": "pickSix",
    // what the two notes say is tried with real taps in state-check.mjs (buttons: tower pick)
    " is new tonight, so it stays in.": "pickSix",
    "Six is the most you can take. Take one out first.": "pickSix",
    "The tide turns ": "tideLines",
    "The tide doesn't turn tonight.": "tideLines",
    "Good against ": "counters",
    "Set sail": "flavour: button label, heading or unit word, states no rule",
    "Start the night": "flavour: button label, heading or unit word, states no rule",
    "Choose your final upgrade": "flavour: button label, heading or unit word, states no rule",
    " can go one of two ways. ": "flavour: button label, heading or unit word, states no rule",
    "Either one costs ": "branchCost cardWhetstone",
    "Either one is free.": "branchCost cardWhetstone",
    "Not now": "flavour: button label, heading or unit word, states no rule",
    "Something washed ashore": "flavour: button label, heading or unit word, states no rule",
    "The rising tide carried these in.": "tideWarn",
    "The going tide left these on the sand.": "tideWarn",
    " Choose one to keep.": "flavour: button label, heading or unit word, states no rule",
    "All night": "cardFuse",
    "Your next tower is free, whichever one you build.": "cardDriftwood",
    "Tap the fog to hit it with a burst of light.": "twoBursts",
    "Your Burst is still recharging": "flavour: button label, heading or unit word, states no rule",
    "Tap right on the fog to fire your Burst.": "flavour: where to tap, held against the real board by clarity-check's burst section",
    "The water dropped. Tap the marked tower, then Move, to bring it back free.": "haulFree",
    "Now tap the fog you want to hit.": "flavour: button label, heading or unit word, states no rule",
    "Tap a free spot to move this tower free, or tap the tower again to leave it there.": "haulFree haulLeave",
    " faster and can see hidden fog, and they hit fog in its light ": "panel searchPanel",
    " shells a wave for now": "panel",
    ", but it still slows fog.": "sluiceWet",
    ", and can grab again after ": "kelpAgain",
    " it crushes one fog in the water for ": "panel",
    " It's waterlogged, but with Sea legs it fires twice as fast.": "seaLegs",
    " It's waterlogged, so for now it takes longer to grab again.": "kelpWet",
    " It's waterlogged, so for now it fires ": "waterlog",
    " slower than that.": "waterlog",
    "can grab again after ": "kelpAgain",
    "grabs more often": "kelpAgain",
    "Burst its fog banks. It turns the tide, so build on grass.": "oldFogTurn whale",
    "It crushes fog in water, mostly at high tide.": "crabMostly",
    "Low tide! The fog is back on its low-tide path.": "tideWords",
    "Your tower on wet sand fires slower": "waterlog bannerGrammar",
    " towers on wet sand fire slower": "waterlog bannerGrammar",
    " until the water goes out.": "waterlog",
    "Your Tide Mill is flooded and earns less": "waterlog",
    "Your Tide Mills are flooded and earn less": "waterlog",
    "tide bywave": "flavour: a style name, not shown",
    "tide bywave arrows": "flavour: a style name, not shown",
    "The tide washed in shells! The fog comes a new way now": "night1Gift",
    ", so build by the lights.": "night1Gift towerCost",
    "The tide goes out after the next wave. Gold arrows show the fog's new way.": "tideWarn",
    "A Snuffer put out a tower! Use a Burst to relight it": "snuffer",
    "A Snuffer put out a tower! Ring the bell to relight it": "snuffer",
    "A Snuffer put out a tower! It'll light up again in a few seconds": "douseEnds",
    "One star for winning, one for keeping 15 lives or more, and one if you never rewind": "starsStorm",
    " A tower costs ": "towerCost",
    "That's the fog's road.": "reasons roads",
    "That's the fog's low-tide road.": "reasons roads",
    "At high tide, the fog comes this way.": "roads",
    " Tap one of the glowing lights to build.": "towerCost",
    "That spot is taken by a lamp post.": "reasons",
    "That's a lamp post. Tap the ring under the arrow.": "reasons",
    "The sea covers that spot right now.": "reasons",
    "Towers can't stand there.": "reasons",
    "You can't build there.": "reasons",
    " Tap one of the glowing lights.": "towerCost",
    "This tower is already fully upgraded.": "upgradeSays",
    " to upgrade it.": "upgradeSays",
    "Your Storm Bell is ready again in ": "bellWait"
  },
  "screens": {
    "Ring it on Uncharted Coast now. The story has it from Night 5, in the full game.": "freeBell",
    "It rings from Night 5 on, in the full game.": "freeBell",
    " and a ": "flavour: button label, heading or unit word, states no rule",
    " pearl gift": "flavour: button label, heading or unit word, states no rule",
    "This night is part of the full game.": "gateNights",
    "In the full game": "gateNights",
    "Full game": "gateNights",
    "Storm Tide is part of the full game.": "gateNights",
    "Endless is part of the full game.": "gateNights",
    "Back to the map": "flavour: button label",
    "It comes with Night ": "gateNights",
    ", which is part of the full game.": "gateNights",
    "You'll meet it up close on Night 12, which is part of the full game.": "gateNights",
    "Tap again": "unchecked: the armed label on a map button, measured by state-check --only held",
    "Full screen": "unchecked: needs a browser (share, install and save screens)",
    " pearls here.": "wonLines",
    "You opened the Village here.": "wonLines",
    "You opened Storm Tide here.": "wonLines",
    "You won a Keeper upgrade here.": "wonLines",
    "You won the ": "wonLines",
    "You'd already bought this one, so your ": "gaveBack",
    " pearls are back. It's still yours for good.": "gaveBack",
    "New tower": "flavour: button label, heading or unit word, states no rule",
    "Storm Bell": "flavour: button label, heading or unit word, states no rule",
    "Ring it to stun all the fog, reveal what's hiding and relight any towers that went dark. It takes a while to recharge.": "stormBell",
    "New ability": "flavour: button label, heading or unit word, states no rule",
    "The Village": "flavour: button label, heading or unit word, states no rule",
    "The mail boat brought the villagers' savings, ": "village30",
    "Your village": "flavour: button label, heading or unit word, states no rule",
    "Pearls have washed ashore. Spend them in the village on upgrades you keep.": "unchecked: advice or invitation, not a rule the sim can decide",
    "Moonlight Lamp": "flavour: button label, heading or unit word, states no rule",
    "Your lighthouse now shines silver-blue. It's just for looks, and it's yours to keep.": "unchecked: needs a browser (share, install and save screens)",
    "New look": "flavour: button label, heading or unit word, states no rule",
    "Moonlight lamp": "flavour: button label, heading or unit word, states no rule",
    "Here's a free upgrade. ": "respec",
    "Your Storm Bell now recharges 15 seconds faster, for good.": "kBell",
    ", and it's yours for good.": "respec",
    "Keeper upgrade": "flavour: button label, heading or unit word, states no rule",
    "Storm Tide": "flavour: button label, heading or unit word, states no rule",
    "The Long Night again, but the fog is faster and gets tougher toward the end. For keepers who want a real fight.": "stormRules",
    "New mode": "flavour: button label, heading or unit word, states no rule",
    "pearl big ": "flavour: code string (CSS class or media query), never shown",
    "three times": "tideLines",
    "four times": "tideLines",
    "five times": "tideLines",
    "six times": "tideLines",
    "seven times": "tideLines",
    "The tide turns four times.": "tideLines",
    "The tide turns ": "tideLines",
    "The tide stays high.": "tideLines",
    "The tide stays low.": "tideLines",
    "Win this night to bring home a new tower.": "flavour: button label, heading or unit word, states no rule",
    "Win this night to bring the villagers' savings home.": "flavour: button label, heading or unit word, states no rule",
    "Win this night to bring home a new power.": "flavour: button label, heading or unit word, states no rule",
    "Win this night to open up new challenges.": "flavour: button label, heading or unit word, states no rule",
    "Win this night and pearls will wash ashore.": "flavour: button label, heading or unit word, states no rule",
    "Win this night to give your lighthouse a new look.": "flavour: button label, heading or unit word, states no rule",
    "Win this night to teach your lighthouse a new trick.": "flavour: button label, heading or unit word, states no rule",
    "Win this night and a braver challenge will be waiting for you.": "flavour: button label, heading or unit word, states no rule",
    "Win this night to send the Old Fog packing. Pearls will wash ashore.": "flavour: story colour, no rule or number a player would plan around",
    "The Old Fog is close now. Win this night and pearls will wash ashore.": "flavour: story colour, no rule or number a player would plan around",
    "Win this night to light a boat home, and pearls will wash ashore.": "flavour: story colour, no rule or number a player would plan around",
    "You've earned all three stars here.": "flavour: button label, heading or unit word, states no rule",
    "You won ": "flavour: button label, heading or unit word, states no rule",
    "Win Night ": "flavour: button label, heading or unit word, states no rule",
    "Start over": "flavour: button label, heading or unit word, states no rule",
    "Play this night on Storm Tide for a medal": "flavour: button label, heading or unit word, states no rule",
    "(prefers-reduced-motion: reduce)": "flavour: code string (CSS class or media query), never shown",
    "Previous coast": "flavour: button label, heading or unit word, states no rule",
    "Next coast": "flavour: button label, heading or unit word, states no rule",
    "full nights": "flavour: code string (CSS class or media query), never shown",
    "One boat is home, and ": "boatCounts",
    " are still out there.": "boatCounts",
    "New: Uncharted Coast, a different coast every time you sail.": "unchecked: advice or invitation, not a rule the sim can decide",
    "Win Night 4 to sail to uncharted coasts.": "unchecked: advice or invitation, not a rule the sim can decide",
    "Win Night 12 to unlock Storm Tide.": "unchecked: advice or invitation, not a rule the sim can decide",
    "Win Night 8 to unlock Endless.": "unchecked: advice or invitation, not a rule the sim can decide",
    "Uncharted Coast is open on the map now.": "unchecked: advice or invitation, not a rule the sim can decide",
    "All nights": "flavour: button label, heading or unit word, states no rule",
    "On to Night ": "flavour: button label, heading or unit word, states no rule",
    "Play Night ": "flavour: button label, heading or unit word, states no rule",
    "Visit the Village": "flavour: button label, heading or unit word, states no rule",
    "Try Storm Tide": "flavour: button label, heading or unit word, states no rule",
    "Back up your progress": "unchecked: needs a browser (share, install and save screens)",
    "This code holds all your progress. Keep a copy as a backup, or paste it on another phone or browser to pick up where you left off.": "unchecked: needs a browser (share, install and save screens)",
    "Your code": "unchecked: needs a browser (share, install and save screens)",
    "Copy my code": "unchecked: needs a browser (share, install and save screens)",
    "Paste a code that starts with LC1.": "unchecked: needs a browser (share, install and save screens)",
    "Restore from a code": "unchecked: needs a browser (share, install and save screens)",
    "Select the text above and copy it.": "unchecked: needs a browser (share, install and save screens)",
    "Paste a save code first.": "unchecked: needs a browser (share, install and save screens)",
    "Tap again to replace this save": "unchecked: needs a browser (share, install and save screens)",
    "This will replace your progress on this device.": "unchecked: needs a browser (share, install and save screens)",
    "Got it. Loading your save...": "unchecked: needs a browser (share, install and save screens)",
    " to unlock it.": "flavour: button label, heading or unit word, states no rule",
    "You've seen it far out at sea. You'll meet it on Night 12.": "oldFogTurn",
    "You'll meet it on Night 12.": "oldFogTurn",
    "You haven't met this one yet.": "flavour: button label, heading or unit word, states no rule",
    "tip hint": "flavour: code string (CSS class or media query), never shown",
    " pages filled in": "flavour: button label, heading or unit word, states no rule",
    "Previous page": "flavour: button label, heading or unit word, states no rule",
    "Next page": "flavour: button label, heading or unit word, states no rule",
    "full desk": "flavour: code string (CSS class or media query), never shown",
    "lg-sheet log-leaf ": "flavour: code string (CSS class or media query), never shown",
    "With yours, that's enough to rebuild your first house.": "village30",
    "That's a start on your first house.": "village30"
  },
  "village": {
    "Switching is free.": "perkSwap",
    "Both of these only help in the full game.": "freeIdle",
    " one only helps in the full game.": "freeIdle",
    "Helps in the full game.": "freeIdle",
    "· for full game": "freeIdle",
    " is already yours. It helps in the full game.": "freeIdle",
    " is yours. It helps in the full game.": "freeIdle",
    "These make your Lantern Burst and Storm Bell stronger": "keeperReach",
    ", except on the Uncharted Coast.": "keeperReach",
    " is already yours, and it helps on every night and in Endless.": "keeperReach",
    "These upgrades don't reach the Uncharted Coast.": "keeperReach",
    "Rebuild it and pick one (you can switch for free): your Bell Buoys cost 20% less, or your Storm Bell recharges 8 seconds faster.": "chapelCost chapelBell perkSwap",
    "Rebuild it and pick one (you can switch for free): your Burst recharges 1 second faster, or your Lamp Posts speed towers up a little more: 22%, not 20%.": "lampA lampB perkSwap",
    "All five buildings are rebuilt": "flavour: button label, heading or unit word, states no rule",
    " of 5 buildings ": "flavour: button label, heading or unit word, states no rule",
    "(prefers-reduced-motion: reduce)": "flavour: code string (CSS class or media query), never shown",
    "Your lighthouse": "flavour: button label, heading or unit word, states no rule",
    " is home.": "flavour: button label, heading or unit word, states no rule",
    "You own every upgrade, and your light has never been stronger.": "flavour: story colour, no rule or number a player would plan around",
    "Upgrades you buy here make your Lantern Burst and Storm Bell stronger. ": "kLens kBell",
    "You own ": "flavour: button label, heading or unit word, states no rule",
    "You don't own any yet.": "flavour: button label, heading or unit word, states no rule",
    "See the upgrades": "flavour: button label, heading or unit word, states no rule",
    "The hammers are out!": "flavour: button label, heading or unit word, states no rule",
    "Pick one perk. You can switch any time.": "applyLive",
    "You need ": "flavour: button label, heading or unit word, states no rule",
    "Clear waves to earn them.": "flavour: button label, heading or unit word, states no rule",
    "Rebuild for": "flavour: button label, heading or unit word, states no rule",
    "Reset and get your pearls back": "respec respecButton",
    "Nothing to get back yet": "respecButton",
    "Every lamp in the village is lit! Nan won't believe her eyes.": "flavour: story colour, no rule or number a player would plan around",
    "Every lamp in the village is lit! Nan says it has never looked better.": "flavour: story colour, no rule or number a player would plan around",
    " for the ": "flavour: button label, heading or unit word, states no rule",
    " is yours.": "flavour: button label, heading or unit word, states no rule",
    "Your pearls are back. Pick again whenever you like.": "flavour: button label, heading or unit word, states no rule",
    "Lantern Village": "flavour: button label, heading or unit word, states no rule",
    "full village": "flavour: code string (CSS class or media query), never shown",
    "Rebuild it and pick one (you can switch for free): you start with 30 extra shells on most nights, or you can move two towers each tide.": "netMost moveTwo perkSwap",
    "Rebuild it and pick one (you can switch for free): you start each night with 5 extra lives, or rewinding outside Storm Tide gives you 100 shells, not 50.": "seawallLives rewindOutside perkSwap",
    "Rebuild it and pick one (you can switch for free): your towers on docks and rocks shoot 15% farther, or you sell towers for 80% of their cost.": "dockShot shipSell perkSwap",
    "Changes start next night, except Move two towers.": "applyLive",
    "Changes start next night.": "keeperLater"
  },
  "gate": {
    "The full game is a download with all ": "gateDownload",
    " nights. It plays in a browser on your computer, even without the internet.": "gateDownload",
    "It costs ": "unchecked: the price is the store page's",
    " once, with no ads and nothing else to buy.": "gateDownload",
    "To bring your progress along, copy your code under Back up your progress in Settings, then paste it into the download.": "gateCarry",
    "Play Uncharted Coast": "gateUncharted",
    "Free, right here": "gateUncharted",
    "Play the free nights": "gateNights",
    "Nights 1 to ": "gateNights",
    "Type your unlock code to open every night in this version.": "gateCode",
    " on your computer.": "gateDownload",
    "Type your unlock code first.": "flavour: button label",
    "That isn't a code this game knows. Check each letter and number, then try again.": "gateCode",
    " is part of the full game": "gateNights",
    "Play with nothing around it": "flavour: a title or name, states no rule",
    "iPhone browsers can't hide their bars, but a game saved to your Home Screen can. Open ": "unchecked: describes how iOS Safari behaves; checked by hand on a phone",
    " in Safari, tap Share, then Add to Home Screen.": "unchecked: describes how iOS Safari behaves; checked by hand on a phone",
    "Your progress there starts fresh. To bring it over, back it up here in Settings first, then paste the code there.": "unchecked: describes the save code screens, needs a browser",
    "Get the full game": "unchecked: browser, store or save feature the sim cannot show",
    " on itch.io": "unchecked: browser, store or save feature the sim cannot show",
    "I have an unlock code": "unchecked: browser, store or save feature the sim cannot show",
    "Unlock code": "unchecked: browser, store or save feature the sim cannot show",
    "The store page is not set up yet.": "unchecked: browser, store or save feature the sim cannot show",
    "Opening the store page. If nothing opens, go to ": "unchecked: browser, store or save feature the sim cannot show",
    "Thank you! The whole coast is open now.": "unchecked: browser, store or save feature the sim cannot show",
    "That code looks too short. It has twelve letters and numbers after LANT.": "gateCode",
  },
  "story": {
    "The fog just keeps coming tonight. Keep the light on.": "flavour: story colour, no rule or number a player would plan around",
    "The fleet is lost in the fog. Keep the light on.": "flavour: story colour, no rule or number a player would plan around",
    "The Second Helping is home! Marnie Tuck lost the fish but kept her nets.": "rw1",
    "One boat is home. Now the fog is sending something fluffier.": "n2",
    "Bram Stone rows in on the Stubborn Goat with a quarry mortar. Nobody asks.": "rw2",
    "The fog has found some armor.": "n3",
    "The mail boat Late Again is home with the village savings and an old sea chart. Its edges are still blank.": "rw3",
    "The water is coming up high tonight. Watch your boots.": "n4",
    "Brother Tam brings the chapel bell home, and news: he saw Nan's lamp, far out, still lit.": "rw4",
    "It has the boats' lamps already. Now something sneaky is coming for yours.": "n5",
    "Cobb came home in the dark, steering by the sound of a buoy. Pip pretends not to cry.": "rw5",
    "Pop one and you get two. Pip calls that cheating.": "n6",
    "Odette Keel is back on the Loose Plank. She turned its funnel into a foghorn.": "rw6",
    "The fog has told its friends about us.": "flavour: story colour, no rule or number a player would plan around",
    "The miller's boat, Daily Bread, is home. The Tide Mill turns again.": "rw7",
    "Something huge is coming, with a boat on its back.": "n8",
    "The whale let go of the Salad Days. Its crew lived on kelp for a week and brought you some.": "rw8",
    "The fog is wearing shells. The crabbers will be furious.": "n9",
    "The crab boat Pinch is home. The crabs are on our side now. Mostly.": "rw9",
    "The tide can't make up its mind tonight.": "n10",
    "Nan found the Moonbeam first. She sent it home with her spare lamp and a note: \"Don't wait up.\"": "rw10",
    "Every kind of fog is coming at once. Pip hid the biscuits.": "n11",
    "The bell-founder's twins are home on the Ding Dong. They fixed your bell without being asked.": "rw11",
    "The Old Fog is coming to see the light for itself.": "flavour: story colour, no rule or number a player would plan around",
    "The Old Fog slipped off down the coast, and the Long Story slipped home.": "flavour: story colour, no rule or number a player would plan around",
    "This is a new coast with an old lighthouse. Mind the spiders.": "n13",
    "The Soggy Biscuit saw a light in the cove for the first time in years.": "flavour: story colour, no rule or number a player would plan around",
    "The fog has found a second way to the village.": "twoWays",
    "The Both Ways came in backwards. Her captain says that was the plan.": "flavour: story colour, no rule or number a player would plan around",
    "The tide is staying in late tonight. Use it.": "tideLate",
    "The oyster boat Deep End is home. That's where the pearls come from.": "flavour: story colour, no rule or number a player would plan around",
    "Snuffers are about tonight. Where do they take all those lamps?": "n16",
    "The Hush crept home without a lamp. She saw hundreds of them, glowing inside the fog.": "flavour: story colour, no rule or number a player would plan around",
    "There are Shellbacks in the kelp. Don't step on the salad.": "n17",
    "The Hard Bargain is home, and would like a receipt.": "flavour: story colour, no rule or number a player would plan around",
    "Drifters again. Pop one and you get two.": "n18",
    "The Twice Shy followed Nan's lamp halfway home, and yours the rest of the way.": "flavour: story colour, no rule or number a player would plan around",
    "Five kinds of fog tonight, and a lot of each.": "n19",
    "The Full House is home: nine crew, one goat, no explanation.": "flavour: story colour, no rule or number a player would plan around",
    "The giant has a boat, and it won't share.": "n20",
    "The whale gave up the Big Regret. Nan's boat went north, to the ice.": "flavour: story colour, no rule or number a player would plan around",
    "You can build on the ice. Until you can't.": "n21",
    "The Cold Feet is home. All ten toes accounted for.": "flavour: story colour, no rule or number a player would plan around",
    "High tide melts the pier. Plan for wet boots.": "n22",
    "The Thin Excuse floated free when the ice went.": "flavour: story colour, no rule or number a player would plan around",
    "Those are heavy shells for such thin ice.": "n23",
    "The Crackerjack is home. Bram has opinions about the pier.": "flavour: story colour, no rule or number a player would plan around",
    "Snuffers are out in the snow. Keep something lit.": "n16",
    "The Blank Page found us by your light alone.": "flavour: story colour, no rule or number a player would plan around",
    "The fog is sliding in by the bunch.": "n25",
    "The Loose Change is home. That's 25, and Pip is out of chalk.": "boatCounts",
    "The water is quiet now, but not for long.": "n26",
    "The Hot Soup is home. She left Nan a pot. Nan is close.": "flavour: story colour, no rule or number a player would plan around",
    "The fog has come out in force, with one lamp behind it.": "n27",
    "The Nearly There is home. One boat left.": "boatCounts",
    "The last giant has the last boat. Bring Nan home.": "n28",
    "Nan's boat, the Patience, is home. \"You kept it lit,\" she says. \"Budge over.\"": "flavour: story colour, no rule or number a player would plan around",
    "Marnie Tuck": "flavour: story colour, no rule or number a player would plan around",
    "Lost the fish, kept the nets. Priorities.": "flavour: story colour, no rule or number a player would plan around",
    "Bram Stone": "flavour: story colour, no rule or number a player would plan around",
    "I brought the loud thing.": "flavour: story colour, no rule or number a player would plan around",
    "Brother Tam": "flavour: story colour, no rule or number a player would plan around",
    "I rang all night. Did nobody hear? Well. Now you will.": "flavour: story colour, no rule or number a player would plan around",
    "Something blew out my lamp. Rude.": "flavour: story colour, no rule or number a player would plan around",
    "Odette Keel": "flavour: story colour, no rule or number a player would plan around",
    "It only leaks when it's in the water.": "flavour: story colour, no rule or number a player would plan around",
    "Harmless alone. Never alone.": "flavour: story colour, no rule or number a player would plan around",
    "Looks like a pillow. Is not a pillow.": "flavour: story colour, no rule or number a player would plan around",
    "All that armor, and still scared of a net.": "flavour: story colour, no rule or number a player would plan around",
    "It doesn't eat the lamps. It carries them off. Why?": "flavour: story colour, no rule or number a player would plan around",
    "Pop one and you have two new problems.": "flavour: story colour, no rule or number a player would plan around",
    "Stubborn. Reminds me of Bram.": "flavour: story colour, no rule or number a player would plan around",
    "Not hunting. Fetching.": "flavour: story colour, no rule or number a player would plan around",
    "It stopped by my lamp a whole hour once. Just looking.": "flavour: story colour, no rule or number a player would plan around",
    "Nan hung a lamp at the end of the pier for the Old Fog. It was only ever afraid of the dark. It still visits.": "flavour: story colour, no rule or number a player would plan around",
    "Nan is home and every boat is in. Play any night again whenever you like.": "flavour: story colour, no rule or number a player would plan around",
    "The boat is still out there, and your light is still on. Try again.": "flavour: story colour, no rule or number a player would plan around",
    "Cobb tells the story of that night. It gets worse every time he tells it.": "flavour: story colour, no rule or number a player would plan around",
    "Tomorrow night you'll meet the Puff. It's slow and tough, and it costs 2 lives if it gets through.": "n2 lives",
    "Tomorrow night you'll meet the Crawler. It wears armor, so small hits barely scratch it.": "n3 crawlerArmor",
    "Tomorrow night the water comes up high, and you can move a tower out of its way.": "n4 haul4",
    "Tomorrow night you'll meet the Snuffer. It hides in the dark and puts out your towers' lamps.": "n5 snuffer",
    "Tomorrow night you'll meet the Drifter. Pop one, and two Wisps come out.": "n6 drifter",
    "Tomorrow night brings a bit of everything.": "n7",
    "Tomorrow night you'll meet the Fog Whale. It's a giant, and it costs 10 lives if it reaches the village.": "n8 lives",
    "Tomorrow night you'll meet the Shellback. You can't slow it until its shell breaks.": "n9 shellSlow",
    "Tomorrow night the tide turns every two waves.": "n10",
    "Tomorrow night every kind of fog comes at once.": "n11",
    "Tomorrow night is the Long Night: fifteen waves, so bring your best six towers.": "n12 loadout12",
    "Tomorrow night you move on to Kelp Cove, with a new lighthouse to guard.": "n13",
    "Tomorrow night the fog keeps switching between two paths.": "n14tide twoWays",
    "Tomorrow night the tide stays in late, so make good use of the water.": "n15",
    "Tomorrow night Snuffers slip into half of the waves.": "n16",
    "Tomorrow night the Shellbacks come crawling through the kelp.": "n17",
    "Tomorrow night the Drifters come back in numbers.": "n18",
    "Tomorrow night five kinds of fog come, and plenty of each.": "n19",
    "Tomorrow night a giant comes up the cove.": "n20",
    "Tomorrow night you move on to Ice Pier, where you can build on the ice until it thaws.": "n21",
    "Tomorrow night the high tide melts the pier.": "n22",
    "Tomorrow night the Shellbacks cross some very thin ice.": "n23",
    "Tomorrow night some Snuffers ride in on a blizzard.": "n16",
    "Tomorrow night the fog slides in by the bunch.": "n25",
    "Tomorrow night the tide stays out for a long while, then floods all at once.": "n26",
    "Tomorrow night five kinds of fog are out on the ice.": "n27",
    "Tomorrow night you face the last giant of the coast.": "n28",
    " boats home": "boatCounts"
  },
};
