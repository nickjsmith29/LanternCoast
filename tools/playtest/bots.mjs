// Persona bot policies: beam policies, a configurable builder and the persona table.
import { LC, COUNTDOWN, gauss, rankCells, makeAct, driveWave } from './common.mjs';

// ======================================================================================
// Beam policies. Called every persona.tickEvery seconds of sim time during a wave.
// ======================================================================================
const lampAngle = (x, y) => Math.atan2(y - LC.LAMP_POS.y, x - LC.LAMP_POS.x);
const liveEnemies = G => G.enemies.filter(e => !e.dead);
const visibleLead = G => { // furthest-along enemy the player can actually see
  let best = null;
  for (const e of G.enemies) if (!e.dead && LC.isTargetable(G, e) && (!best || e.s > best.s)) best = e;
  return best;
};

const anyLead = G => {
  let best = null;
  for (const e of G.enemies) if (!e.dead && (!best || e.s > best.s)) best = e;
  return best;
};

// Ability policy: Beam Flash (tap a bearing, 2 charges, 2.5 s) and Storm Bell (stun and reveal everything, 50 s cooldown).
// Called every persona.tickEvery seconds of sim time during a wave.
const prog = e => e.s / e.R.len;
function aimAt(e, G, lookahead) {
  const sp = e.d.speed * G.speedMul * 0.9;
  return lampAngle(e.x + e.dx * sp * lookahead, e.y + e.dy * sp * lookahead);
}
export function beamTick(G, st, rng, mode) {
  if (mode === 'none') return;
  const live = liveEnemies(G);
  if (!live.length) return;
  const ab = G.ab, flashing = G.t < ab.end, boss = live.find(e => e.d.boss);
  const hiddenSn = live.some(e => e.hidden && e.revealUntil <= G.t);
  const lead = live.reduce((m, e) => (!m || e.s > m.s ? e : m), null);
  const nowLead = anyLead(G);

  // mindless: taps the lead fog the moment a charge is ready, rings the Bell the moment it is ready
  if (mode === 'mindless') {
    if (ab.charges >= 1 && !G.spot) LC.castSpot(G, lead.x, lead.y);
    if (G.ab.bellOK && ab.bell <= 0) LC.castBell(G);
    return;
  }
  // skilled and perfect: wait for the thickest clump (or a fog bank, a boss, a doused tower, a leak risk) and fire where it will be
  if (mode === 'skilled' || mode === 'perfect') {
    if (G.spot) return;
    const S = LC.SPOT, NMIN = +(process.env.SPOT_N || 4);
    if (ab.charges >= 1) {
      if (G.banks.length) { LC.castSpot(G, G.banks[0].x, G.banks[0].y); return; }
      const pts = live.map(e => { const sp = e.d.speed * G.speedMul * 1.1 * S.delay * (e.stun > 0 ? 0 : 1); return { e, x: e.x + (e.dx || 0) * sp, y: e.y + (e.dy || 0) * sp }; });
      let best = null, bs = 0, bn = 0;
      for (const c of pts) {
        let sc = 0, n = 0; const ins = [];
        for (const p of pts) { const rr = G.fl.r + p.e.d.r - 0.15; if ((p.x - c.x) ** 2 + (p.y - c.y) ** 2 > rr * rr) continue; n++; ins.push(p); }
        const ch = Math.min(S.maxm, S.c0 + S.c1 * n);
        for (const p of ins) { const hidden = p.e.hidden && p.e.revealUntil <= G.t; sc += Math.min(p.e.hp + (p.e.shell || 0), G.fl.dmg * ch) / G.fl.dmg * (0.6 + prog(p.e)) + (hidden ? 0.8 : 0) + (p.e.d.boss ? 2 : 0); }
        if (sc > bs) { bs = sc; best = c; bn = n; }
      }
      const danger = prog(lead) > 0.7, full = ab.charges >= ab.max;
      if (best && (bn >= NMIN + (full ? 0 : 1) || (danger && (full || bn >= 2)) || (boss && full))) { LC.castSpot(G, best.x, best.y); return; }
      const dark = G.towers.find(t => t.doused > G.t);
      if (dark && full) { LC.castSpot(G, dark.x, dark.y); return; }
    }
    if (G.ab.bellOK && ab.bell <= 0) {
      const crowd = live.filter(e => prog(e) > 0.55).length;
      if ((boss && prog(boss) > 0.4) || crowd >= 3 || (hiddenSn && prog(lead) > 0.4) || prog(lead) > 0.88) LC.castBell(G);
    }
    return;
  }
  // everyone who plays reacts to a whale's fog bank (and skilled players relight doused towers) with a flash
  const bank = G.banks.length ? G.banks[0] : null;
  if (bank && !flashing && ab.charges >= 1 && (mode === 'skilled' || mode === 'perfect' || rng() < 0.5)) { LC.castFlash(G, lampAngle(bank.x, bank.y) + (mode === 'perfect' ? 0 : (rng() - 0.5) * 0.1)); return; }
  if ((mode === 'skilled' || mode === 'perfect') && !flashing && ab.charges >= 1) {
    const dark = G.towers.find(t => t.doused > G.t);
    if (dark && ab.charges >= 2) { LC.castFlash(G, lampAngle(dark.x, dark.y)); return; }
  }
  if (mode === 'skilled' || mode === 'perfect') {
    // Picks the most dangerous fog (furthest along, snuffers and giants first), leads it a second, re-steers while burning.
    let best = null, bs = -1;
    for (const e of live) {
      const sc = prog(e) + (e.type === 'snuffer' ? 0.35 : 0) + (e.d.boss ? 0.2 : 0);
      if (sc > bs) { bs = sc; best = e; }
    }
    const noise = mode === 'perfect' ? 0 : gauss(rng) * 0.03;
    if (flashing) { LC.setBeam(G, true, aimAt(best, G, 0.6) + noise); }
    else if (ab.charges >= 1 && (prog(best) > 0.2 || best.d.boss || hiddenSn) && (ab.charges >= 2 || prog(best) > 0.45 || best.d.boss || hiddenSn)) {
      LC.castFlash(G, aimAt(best, G, 1.0) + noise);
    }
    if (G.ab.bellOK && ab.bell <= 0) {
      const crowd = live.filter(e => prog(e) > 0.55).length;
      if ((boss && prog(boss) > 0.4) || crowd >= 3 || (hiddenSn && prog(lead) > 0.4) || prog(lead) > 0.88) LC.castBell(G);
    }
    return;
  }

  if (mode === 'casual') {
    // A flash about every 6 s at the lead (it points at the lane even when a snuffer is hidden), mild aim error, no re-steering.
    const bm = st.bm || (st.bm = { next: 0 });
    if (!flashing && ab.charges >= 1 && G.t >= bm.next && nowLead) {
      const tgt = boss || nowLead;
      LC.castSpot(G, tgt.x + gauss(rng) * 0.5, tgt.y + gauss(rng) * 0.5); // a tap near the lead fog, about half a tile off
      bm.next = G.t + 4 + rng() * 4;
    }
    if (G.ab.bellOK && ab.bell <= 0 && prog(lead) > 0.8 && rng() < 0.5 * 0.5) LC.castBell(G);
    return;
  }

  if (mode === 'newcomer') {
    // Taps late (lead past halfway), aims at where the lead was a moment ago with big noise, remembers the bell only in a panic.
    const bm = st.bm || (st.bm = { next: 0, lives: G.lives, prev: null, notice: {} });
    let seen = null;
    for (const e of live) {
      let ok = LC.isTargetable(G, e);
      if (!ok && e.type === 'snuffer') { if (bm.notice[e.id] === undefined) bm.notice[e.id] = rng() < 0.5; ok = bm.notice[e.id]; }
      if (ok && (!seen || e.s > seen.s)) seen = e;
    }
    const panic = G.lives < bm.lives; bm.lives = G.lives;
    const aimPt = bm.prev || seen;
    bm.prev = seen ? { x: seen.x, y: seen.y } : null;
    if (!seen) return;
    if (!flashing && ab.charges >= 1 && G.t >= bm.next && (prog(seen) > 0.5 || panic || seen.d.boss)) {
      LC.castSpot(G, aimPt.x + gauss(rng) * 0.9, aimPt.y + gauss(rng) * 0.9); // taps where the lead was a moment ago, nearly a tile off
      bm.next = G.t + 3 + rng() * 3;
    }
    if (G.ab.bellOK && ab.bell <= 0 && (panic || (boss && prog(boss) > 0.5)) && rng() < 0.5) LC.castBell(G);
  }
}

// ======================================================================================
// Builder. One configurable routine; personas differ by cfg.
// cfg: allowed[], order[]|null, reserve, topN, jitter|uniform, tideAware, spread,
//      maxTowers, upgrade: 'skilled'|'casual'|'newcomer'|'first'|'none', maxActions, hold,
//      lens: 'skilled'|'casual'|'newcomer'|'beamonly'|'none'  (when to buy Lighthouse Lens tiers)
// ======================================================================================
const ORDER = ['harpoon', 'net', 'harpoon', 'mortar', 'harpoon', 'mortar', 'net', 'harpoon', 'mortar', 'harpoon'];
const ORDER_BELL = ['harpoon', 'net', 'harpoon', 'mortar', 'bell', 'harpoon', 'mortar', 'bell', 'net', 'harpoon', 'bell'];
// Campaign nights: a skilled player's build order over everything unlocked (build() filters it to the night's towers).
const CAMP_ORDER = ['harpoon', 'net', 'harpoon', 'tidemill', 'mortar', 'harpoon', 'lamppost', 'mortar', 'foghorn', 'net', 'kelp', 'bell', 'crabpot', 'harpoon', 'mortar', 'lamppost', 'tidemill', 'net', 'bell', 'foghorn'];
const ALL = ['harpoon', 'net', 'mortar', 'bell', 'lamppost', 'foghorn', 'tidemill', 'kelp', 'crabpot']; // build() intersects with what the game has unlocked
const UP_PRIO = { harpoon: 0, mortar: 1, lamppost: 1.2, foghorn: 1.5, bell: 2, crabpot: 2, tidemill: 2.5, net: 3, kelp: 1.8 };
const NEW_TYPES = ['lamppost', 'foghorn', 'tidemill', 'kelp', 'crabpot', 'bell'];
const CAPS = { lamppost: 3, foghorn: 2, tidemill: 2, kelp: 2, crabpot: 2, bell: 3 };
const SHOOT = ['harpoon', 'net', 'mortar', 'bell', 'foghorn', 'crabpot'];
const highSoon = G => { // high tide now or on the next wave, and some high tide still to come
  if (G.total - G.wave < 1) return false;
  return G.tide === 'high' || LC.tideFor(G, Math.min(G.total, G.wave + 1)) === 'high';
};

// Flotsam: value each card in shells, noisy; newcomers pick at random.
export function flotsamPick(G, rng, mode) {
  const o = G.offer; if (!o) return;
  const has = ty => G.towers.some(q => q.type === ty);
  let best = 0, bv = -1e9;
  o.cards.forEach((c, i) => {
    const v = { salvage: 60, driftwood: c.type ? LC.TOWER_DEFS[c.type].cost * 0.7 : 45, whetstone: 55, lampoil: 50, slack: 50,
      tar: has('net') ? 55 : 30, fuse: has('mortar') ? 55 : 30, lamps: has('lamppost') ? 70 : 35, bellmetal: 52,
      thick: G.lives > 14 ? 58 : 20, swift: G.lives > 14 ? 55 : 20, wrecker: G.lives > 14 ? 52 : 5 }[c.id];
    const s = mode === 'newcomer' ? rng() : v * (0.65 + 0.7 * rng());
    if (s > bv) { bv = s; best = i; }
  });
  LC.pickFlotsam(G, best);
}
// Haul: once per tide turn, move the tower that sees the least of the coming wave's lane to the cell that sees the most.
function covCount(cx, cy, range, route) {
  let n = 0;
  for (const k in route.cells) { const c = k % LC.COLS, r = (k / LC.COLS) | 0; if ((c + 0.5 - cx) ** 2 + (r + 0.5 - cy) ** 2 <= range * range) n++; }
  return n;
}
function haulStep(G) {
  if (!LC.haulReady(G) || G.wave < 1) return;
  const lane = LC.ROUTE[LC.tideFor(G, Math.min(G.total, G.wave + 1)) === 'high' ? 'high' : 'low'];
  let worst = null, ws = 1e9;
  for (const t of G.towers) {
    if (t.type === 'lamppost' || t.type === 'tidemill' || t.type === 'kelp' || t.type === 'crabpot') continue;
    const s = covCount(t.x, t.y, LC.towerRange(G, t), lane);
    if (s < ws) { ws = s; worst = t; }
  }
  if (!worst) return;
  const rng2 = LC.towerRange(G, worst), cand = [];
  for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) cand.push({ c, r, s: covCount(c + 0.5, r + 0.5, rng2, lane) });
  cand.sort((x, y) => y.s - x.s);
  for (const k of cand) { if (k.s < ws + 3) break; if (LC.haul(G, worst, k.c, k.r)) return; }
}
export function build(G, st, act, rng, cfg) {
  if (cfg.hold) return;
  if (cfg.upgrade !== 'newcomer' && G.phase === 'prep') haulStep(G);
  const inPrep = G.phase === 'prep';
  const allowed = cfg.allowed.filter(t => LC.hasTower(G, t));
  const camp = !!G.nightDef;
  const baseOrder = camp ? (cfg.campOrder || cfg.order || CAMP_ORDER) : (cfg.order || (LC.hasTower(G, 'bell') ? ORDER_BELL : ORDER));
  let order = baseOrder.filter(t => allowed.includes(t));
  if (!order.length) order = allowed.slice();
  if (!order.length) return;
  let reserve = cfg.reserve || 0;

  let upgLeft = Infinity;
  if (cfg.upgrade === 'newcomer') upgLeft = (G.towers.length >= 4 && rng() < 0.7) ? 2 : 0;

  const wantUpgrade = n => {
    switch (cfg.upgrade) {
      case 'skilled': return n >= Math.min(cfg.maxTowers, 4 + Math.floor(st.upg / 2));
      case 'casual': return n >= Math.min(5, cfg.maxTowers) && n >= Math.min(cfg.maxTowers, 5 + Math.floor(st.upg / 1.5)); // keeps upgrading once the tower cap is reached (a human with spare shells does)
      case 'newcomer': return upgLeft > 0;
      case 'first': return n >= Math.min(3, cfg.maxTowers);
      default: return false;
    }
  };
  const upgradable = () => G.towers.filter(t => {
    return t.level < 2 && LC.upgradeCost(G, t) <= G.shells - (G.nightDef && t.type === G.nightDef.newTower && t.level === 0 ? (cfg.reserve || 0) : reserve); // the new tower's upgrades do not wait for the lens fund
  });

  if (cfg.lens === 'skilled' || cfg.lens === 'casual') buyLenses(G, act, cfg);
  if ((cfg.lens === 'skilled' && st.safe !== false) || cfg.lens === 'casual') reserve = Math.max(reserve, lensSaving(G, cfg)); // saving up for the next lens
  let fails = 0;
  for (let guard = 0; guard < (cfg.maxActions || 40); guard++) {
    const n = G.towers.length;
    let acted = false;
    // a curious player tries the freshly unlocked tower early in the night (a keen one buys a second copy once the defence stands);
    // towers unlocked earlier stay in the build (one copy each, when their moment comes)
    let nt = null, want = 0;
    if (camp && cfg.curious && n < cfg.maxTowers) {
      const cands = [G.nightDef.newTower, ...ESTAB.filter(t => t !== G.nightDef.newTower)];
      for (const c of cands) {
        if (!c || c === 'harpoon' || !allowed.includes(c) || !FEATURE[c]) continue;
        const w = c === G.nightDef.newTower && c !== 'lamppost' ? (cfg.curious === true ? 1 : cfg.curious) : 1;
        if (c !== G.nightDef.newTower) { // old favourites join once the basic defence has depth (and a Mortar for armor and shells)
          const core = G.towers.filter(t => t.type === 'harpoon' || t.type === 'net' || t.type === 'mortar').length;
          if (core < (c === 'lamppost' ? 4 : 5) || (allowed.includes('mortar') && !G.towers.some(t => t.type === 'mortar'))) continue;
        } // old favourites join once the basic defence has depth
        if (featureReady(G, c, cfg, w) && G.shells - (cfg.reserve || 0) >= LC.towerCost(G, c)) { nt = c; want = w; break; }
      }
    }
    const featured = !!nt;
    if (!featured && wantUpgrade(n)) {
      const c = upgradable();
      if (c.length) {
        let t;
        if (cfg.upgrade === 'skilled' || cfg.upgrade === 'first') {
          const pr = t => t.type === 'tidemill' ? (G.total - G.wave >= 5 ? 0.5 : 9) : (G.nightDef && t.type === G.nightDef.newTower ? -1 : UP_PRIO[t.type]); // the shiny new tower gets its upgrades first
          c.sort((a, b) => (a.level - b.level) || (pr(a) - pr(b)));
          t = c[0];
        } else t = c[Math.floor(rng() * c.length)];
        if (act.upgrade(t)) { st.upg++; upgLeft--; acted = true; }
      }
    }
    if (!acted && n < cfg.maxTowers) {
      let type = order[st.idx % order.length], forced = false;
      if (featured) { type = nt; forced = true; }
      if (!forced && !gate(G, type, cfg)) { st.idx++; if (++fails > order.length) break; continue; }
      if (G.shells - (forced ? (cfg.reserve || 0) : reserve) < LC.towerCost(G, type)) break; // saving up for the planned tower
      const cells = rankCells(G, type, cfg).slice(0, cfg.topN || 1);
      if (!cells.length) { if (forced) { st.curiousFail = (st.curiousFail || 0) + 1; if (st.curiousFail > 3) cfg = Object.assign({}, cfg, { curious: false }); } st.idx++; if (++fails > order.length) break; continue; }
      let k = 0;
      if (cfg.uniform) k = Math.floor(rng() * cells.length);
      else if (cells.length > 1 && rng() < (cfg.jitter || 0)) k = 1 + Math.floor(rng() * (cells.length - 1));
      if (act.place(type, cells[k].c, cells[k].r)) { if (!forced) st.idx++; acted = true; } else break;
    }
    if (!acted) break;
  }
  if (cfg.lens !== 'skilled' && cfg.lens !== 'casual') buyLenses(G, act, cfg);
}

// When a night's new tower is due: the n-th copy needs the defence to stand first (towers / shooters) and, where it makes
// sense, the right moment (a mill early, a crab pot just before the tide comes in).
const FEATURE = {
  lamppost: [{ n: 4 }],
  bell: [{ n: 3 }, { n: 5 }],
  foghorn: [{ sh: 5 }, { sh: 6 }],
  tidemill: [{ n: 2, left: 6 }, { n: 5, left: 5 }],
  kelp: [{ sh: 5 }, { sh: 5 }],
  crabpot: [{ sh: 5, high: true }, { sh: 7, high: true }]
};
const ESTAB = ['tidemill', 'lamppost', 'foghorn', 'kelp', 'crabpot', 'bell']; // earlier unlocks a settled build keeps using
const highAhead = G => G.tide === 'high' || LC.tideFor(G, Math.min(G.total, G.wave + 2)) === 'high'; // this wave or the next is a high tide
function featureReady(G, nt, cfg, want) {
  const have = G.towers.filter(t => t.type === nt).length;
  if (have >= want) return false;
  const after = cfg.curiousAfter === undefined ? 2 : cfg.curiousAfter;
  if (cfg.smart === false || !FEATURE[nt]) return G.towers.length >= after && (cfg.smart === false || gate(G, nt, cfg, true)) && have < 1;
  const f = FEATURE[nt][have] || FEATURE[nt][FEATURE[nt].length - 1];
  const sh = G.towers.filter(t => SHOOT.includes(t.type)).length;
  if (f.n !== undefined && G.towers.length < f.n) return false;
  if (f.sh !== undefined && sh < f.sh) return false;
  if (f.left !== undefined && G.total - G.wave < f.left) return false;
  if (f.high && !highAhead(G)) return false;
  return true;
}

// When a smart player builds the situational towers (a newcomer just tries them).
function gate(G, type, cfg, isNew) {
  if (!G.nightDef || !NEW_TYPES.includes(type)) return true; // the classic full run keeps its old build rules
  const cnt = G.towers.filter(t => t.type === type).length, cap = (cfg.caps || CAPS)[type] + (isNew || (G.nightDef && G.nightDef.newTower === type) ? 1 : 0);
  if (cap !== undefined && cnt >= cap) return false;
  const smart = cfg.smart !== false, shooters = G.towers.filter(t => SHOOT.includes(t.type)).length;
  switch (type) {
    case 'tidemill': return !smart || G.total - G.wave >= 4;
    case 'lamppost': return G.towers.length >= 3;
    case 'foghorn': return shooters >= 3;
    case 'kelp': return shooters >= 4;
    case 'crabpot': case 'bell': return !smart || highAhead(G);
  }
  return true;
}

// Lens policy. A skilled player treats the lens as part of the build order and saves up for it (skipping a tower or
// two); everybody else buys it with leftovers. Returns the shells that must stay unspent for the next tier, or 0.
function lensPlan(G, mode) {
  const cost = LC.lensCost(G);
  if (cost === null || mode === 'none' || !G.lensOK) return null;
  const tier = G.lens + 1, n = G.towers.length, w = G.wave + 1;
  let want = false, keep = 0;
  if (G.nightDef && !G.nightDef.classic && mode !== 'beamonly') { // short campaign nights: thresholds scale down
    if (mode === 'skilled') { want = tier === 1 ? n >= 4 && w >= 3 : tier === 2 ? n >= 6 && w >= 5 : n >= 8 && w >= 7; keep = tier === 1 ? 15 : tier === 2 ? 20 : 30; }
    else if (mode === 'casual') { want = tier === 1 ? n >= 5 && w >= 3 : tier === 2 ? n >= 7 && w >= 5 : n >= 9 && w >= 7; keep = tier === 1 ? 10 : tier === 2 ? 10 : 40; }
    else if (mode === 'newcomer') { want = tier === 1; keep = 200; }
    return want ? { cost, keep, save: mode === 'skilled' || mode === 'casual' } : null;
  }
  if (mode === 'skilled') {
    // Lens I when the first defence stands and beam fog is near (wave 5), II mid-run (wave 8), Clockwork Keeper late (wave 11)
    want = tier === 1 ? n >= 5 && w >= 5 : tier === 2 ? n >= 7 && w >= 8 : n >= 9 && w >= 11;
    keep = tier === 1 ? 15 : tier === 2 ? 20 : 30;
  } else if (mode === 'casual') {
    // Lens I once snuffers and crawlers have shown up (wave 7), II from wave 10, III only when comfortably rich; never saves up
    want = n >= 8 && (tier === 1 ? w >= 6 : tier === 2 ? w >= 8 : w >= 11);
    keep = tier === 1 ? 10 : tier === 2 ? 10 : 40;
  } else if (mode === 'newcomer') { want = tier === 1; keep = 200; }
  else if (mode === 'beamonly') { want = true; keep = 0; }
  return want ? { cost, keep, save: mode === 'skilled' || mode === 'casual' } : null;
}
function buyLenses(G, act, cfg) {
  for (let guard = 0; guard < 3; guard++) {
    const p = lensPlan(G, cfg.lens || 'none');
    if (!p || G.shells - p.cost < p.keep || !act.lens()) return;
  }
}
function lensSaving(G, cfg) { // shells to hold back this prep while saving for the next lens tier
  const p = lensPlan(G, cfg.lens || 'none');
  return p && p.save && G.shells - p.cost < p.keep ? p.cost + p.keep : 0;
}

// ======================================================================================
// Optimizer: before each wave try several build plans on a deep clone of the game, play the
// coming wave with a fixed (noise-free) beam policy, keep the plan that loses fewest lives.
// ======================================================================================
const OPT_TICK = 0.25;
function skilledCfg(over) {
  return Object.assign({
    allowed: ALL, order: null, reserve: 0, topN: 3, jitter: 0.25, tideAware: true, spread: true, lampAware: true, curious: 2, curiousAfter: 4,
    maxTowers: 14, upgrade: 'skilled', lens: 'skilled'
  }, over || {});
}

function optimizerPlans(G) {
  const bell = LC.hasTower(G, 'bell');
  const has = t => LC.hasTower(G, t);
  const pl = [
    { name: 'balanced', cfg: skilledCfg() },
    { name: 'harpoon-net', cfg: skilledCfg({ allowed: ['harpoon', 'net'] }) },
    { name: 'mortar-heavy', cfg: skilledCfg({ order: ['mortar', 'harpoon', 'mortar', 'net', 'mortar', 'harpoon'] }) },
    { name: 'net-heavy', cfg: skilledCfg({ order: ['net', 'harpoon', 'net', 'mortar', 'net', 'harpoon'] }) },
    { name: 'upgrade-first', cfg: skilledCfg({ upgrade: 'first', maxTowers: 8 }) },
    { name: 'harpoon-first', cfg: skilledCfg({ order: ['harpoon', 'harpoon', 'harpoon', 'net', 'mortar'] }) },
    { name: 'upgrades-only', cfg: skilledCfg({ maxTowers: G.towers.length, upgrade: 'first' }) },
    { name: 'jitter-a', cfg: skilledCfg({ topN: 4, jitter: 0.6 }), seed: 11 },
    { name: 'jitter-b', cfg: skilledCfg({ topN: 4, jitter: 0.6 }), seed: 23 },
    { name: 'jitter-c', cfg: skilledCfg({ topN: 5, jitter: 0.8, order: ['harpoon', 'mortar', 'harpoon', 'net'] }), seed: 37 },
    { name: 'hold', cfg: skilledCfg({ hold: true }) }
  ];
  if (bell) pl.splice(2, 0, { name: 'bell-first', cfg: skilledCfg({ order: ['bell', 'harpoon', 'bell', 'net', 'mortar', 'harpoon'] }) });
  if (G.nightDef) { // campaign: plans built around the newer towers
    const extra = [
      has('lamppost') && { name: 'lamp-cluster', cfg: skilledCfg({ order: ['harpoon', 'harpoon', 'net', 'lamppost', 'mortar', 'harpoon', 'lamppost', 'net', 'mortar'] }) },
      has('foghorn') && { name: 'horn-first', cfg: skilledCfg({ order: ['harpoon', 'net', 'harpoon', 'foghorn', 'mortar', 'harpoon', 'foghorn', 'net'] }) },
      has('tidemill') && { name: 'mill-first', cfg: skilledCfg({ order: ['harpoon', 'tidemill', 'harpoon', 'tidemill', 'net', 'mortar', 'harpoon', 'net'] }) },
      has('kelp') && { name: 'kelp-end', cfg: skilledCfg({ order: ['harpoon', 'net', 'mortar', 'harpoon', 'kelp', 'mortar', 'kelp', 'net'] }) },
      has('crabpot') && { name: 'crab-high', cfg: skilledCfg({ order: ['harpoon', 'net', 'crabpot', 'mortar', 'harpoon', 'crabpot', 'net'] }) }
    ].filter(Boolean);
    pl.splice(1, 0, ...extra);
  }
  return pl;
}

function applyPlan(G, st, plan, act) {
  const stc = { idx: st.idx, upg: st.upg };
  build(G, stc, act || makeAct(G), LC.mulberry(plan.seed || 5), plan.cfg);
  return stc;
}

function rollout(G, bestLoss) {
  G.countdownOn = false; G.countdown = 0;
  LC.startWave(G);
  const lives0 = G.lives, bst = {}, past = new Set();
  const rng = () => 0.5;
  driveWave(G, () => beamTick(G, bst, rng, 'perfect'), OPT_TICK, g => {
    for (const e of g.enemies) if (e.s / e.R.len > 0.75) past.add(e.id);
    return lives0 - g.lives > bestLoss; // already worse than the best plan
  });
  return { lost: lives0 - G.lives, past: past.size, shells: G.shells };
}

function optimizerPrep(G, st, act, rng) {
  const plans = optimizerPlans(G);
  let best = null;
  for (const plan of plans) {
    const Gc = structuredClone(G);
    applyPlan(Gc, st, plan);
    const res = rollout(Gc, best ? best.res.lost : Infinity);
    // fewest lives lost, then fewest near-misses (>75% along the route), then the strongest defence, then most shells left
    // Ties keep the list order (balanced skilled build first). Preferring "most shells left" made it hoard on easy waves and meet the whale with 7 towers.
    const score = res.lost * 1e6 + Math.min(res.past, 20) * 1e3 + plans.indexOf(plan);
    if (!best || score < best.score) best = { plan, score, res };
  }
  // replay the chosen plan on the real game (deterministic, so it matches the clone)
  const stc = applyPlan(G, st, best.plan, act);
  st.idx = stc.idx; st.upg = stc.upg;
  st.optPlan = best.plan.name;
  (st.optLog = st.optLog || []).push(best.plan.name);
}

// ======================================================================================
// Persona table
// ======================================================================================
const mk = (o) => Object.assign({
  group: 'core', meta: {}, daily: null, buildSec: 8, tickEvery: 0.25, beam: 'skilled',
  callEarly: false, midBuild: false, cfg: () => skilledCfg()
}, o);

export const DAILY_DATES = ['2026-12-18', '2027-01-07', '2027-02-14'];

export function personas() {
  const list = [];
  const newcomerCfg = () => ({
    allowed: ALL, order: ['harpoon', 'harpoon', 'net', 'harpoon', 'mortar', 'net', 'harpoon', 'mortar'],
    campOrder: ['harpoon', 'harpoon', 'net', 'harpoon', 'mortar', 'net', 'harpoon', 'bell', 'mortar', 'lamppost', 'foghorn', 'tidemill', 'kelp', 'crabpot'],
    reserve: 20, topN: 6, uniform: true, tideAware: false, spread: false, lens: 'newcomer', curious: true, curiousAfter: 4, smart: false, minCluster: 1,
    maxTowers: 12, upgrade: 'newcomer', maxActions: 6
  });
  const casualCfg = () => ({
    allowed: ALL, order: ['harpoon', 'harpoon', 'net', 'harpoon', 'mortar', 'net', 'harpoon', 'mortar'],
    campOrder: ['harpoon', 'harpoon', 'net', 'harpoon', 'mortar', 'net', 'lamppost', 'bell', 'harpoon', 'mortar', 'foghorn', 'tidemill', 'kelp', 'crabpot', 'mortar', 'lamppost'],
    reserve: 10, topN: 5, uniform: true, tideAware: true, spread: true, lampAware: true, curious: 2, curiousAfter: 4,
    lens: 'casual', maxTowers: 14, upgrade: 'casual', maxActions: 8
  });

  list.push(mk({ id: 'newcomer', label: 'Newcomer', buildSec: 15, tickEvery: 0.5, beam: 'newcomer', cfg: newcomerCfg }));
  list.push(mk({ id: 'casual', label: 'Casual', buildSec: 10, tickEvery: 0.5, beam: 'casual', midBuild: true, cfg: casualCfg }));
  list.push(mk({ id: 'skilled', label: 'Skilled', callEarly: true, midBuild: true }));
  // no-beam never holds the beam and buys no lenses (Lens II's auto beam would quietly turn it into a beam player)
  list.push(mk({ id: 'mindless', label: 'Mindless caster', beam: 'mindless', callEarly: true, midBuild: true }));
  list.push(mk({ id: 'nobeam', label: 'No-beam builder', beam: 'none', callEarly: true, midBuild: true, cfg: () => skilledCfg({ lens: 'none' }) }));
  list.push(mk({
    id: 'beamonly', label: 'Beam-only (0 or 1 harpoon)', buildSec: 4, midBuild: false,
    cfg: st => skilledCfg({ allowed: ['harpoon'], maxTowers: (st.run % 2) ? 1 : 0, upgrade: 'none', lens: 'beamonly' })
  }));
  list.push(mk({ id: 'optimizer', label: 'Optimizer (plan search)', callEarly: true, beam: 'perfect', prep: optimizerPrep }));

  // Variants: unlocked Bell, Daily Tide dates
  list.push(mk({ id: 'casual-bell', label: 'Casual + Bell', group: 'variant', towers: [...LC.CLASSIC_TOWERS, 'bell'], buildSec: 10, tickEvery: 0.5, beam: 'casual', midBuild: true, cfg: casualCfg }));
  list.push(mk({ id: 'skilled-bell', label: 'Skilled + Bell', group: 'variant', towers: [...LC.CLASSIC_TOWERS, 'bell'], callEarly: true, midBuild: true }));
  list.push(mk({ id: 'nobeam-bell', label: 'No-beam + Bell', group: 'variant', towers: [...LC.CLASSIC_TOWERS, 'bell'], beam: 'none', callEarly: true, midBuild: true, cfg: () => skilledCfg({ lens: 'none' }) }));
  DAILY_DATES.forEach((d, i) => {
    const info = LC.dailyInfo(d);
    list.push(mk({ id: 'daily-' + (i + 1), label: 'Skilled, Daily ' + d + ' (' + info.rules.map(LC.ruleName).join(' + ') + ')', group: 'daily', daily: d, callEarly: true, midBuild: true }));
  });

  // Storm Tide (enemy HP x1.35, 15 lives)
  list.push(mk({ id: 'storm-casual', label: 'Casual, Storm Tide', group: 'storm', storm: true, buildSec: 10, tickEvery: 0.5, beam: 'casual', midBuild: true, cfg: casualCfg }));
  list.push(mk({ id: 'storm-skilled', label: 'Skilled, Storm Tide', group: 'storm', storm: true, callEarly: true, midBuild: true }));
  list.push(mk({ id: 'storm-optimizer', label: 'Optimizer, Storm Tide', group: 'storm', storm: true, callEarly: true, beam: 'perfect', prep: optimizerPrep }));
  list.push(mk({ id: 'storm-mono-harpoon', label: 'Harpoon-only, Storm Tide', group: 'storm', storm: true, callEarly: true, midBuild: true, cfg: () => skilledCfg({ allowed: ['harpoon'] }) }));
  list.push(mk({ id: 'storm-mono-mortar', label: 'Mortar-only, Storm Tide', group: 'storm', storm: true, callEarly: true, midBuild: true, cfg: () => skilledCfg({ allowed: ['mortar'] }) }));

  // Monoculture probes (skilled policy, restricted)
  const probe = (id, label, over, extra) => list.push(mk(Object.assign({ id, label, group: 'probe', callEarly: true, midBuild: true, cfg: () => skilledCfg(over) }, extra || {})));
  probe('mono-harpoon', 'Harpoon-only', { allowed: ['harpoon'] });
  probe('mono-net', 'Net-only', { allowed: ['net'] });
  probe('mono-mortar', 'Mortar-only', { allowed: ['mortar'] });
  probe('mono-bell', 'Bell-only (Bell unlocked)', { allowed: ['bell'] }, { towers: [...LC.CLASSIC_TOWERS, 'bell'] });
  probe('no-upgrades', 'No upgrades', { upgrade: 'none' });
  probe('max-upgrades', 'Max upgrades (few towers)', { upgrade: 'first', maxTowers: 5 });

  // Ablations of the skilled bot (compared against 'skilled' / 'nobeam' / 'skilled-bell')
  const abl = (id, label, over) => list.push(mk({ id, label, group: 'ablation', callEarly: true, midBuild: true, cfg: () => skilledCfg(over) }));
  abl('abl-no-harpoon', 'Skilled, Harpoon banned', { allowed: ['net', 'mortar', 'bell'] });
  abl('abl-no-net', 'Skilled, Net banned', { allowed: ['harpoon', 'mortar', 'bell'] });
  abl('abl-no-mortar', 'Skilled, Mortar banned', { allowed: ['harpoon', 'net', 'bell'] });
  return list;
}
