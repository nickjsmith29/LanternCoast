// A player who does NOT follow the tips, with real clicks on what is visible, and a watcher that checks every line shown
// against what the game really does.
//   LC_OUT=/tmp/free node tools/build.mjs ; python3 -m http.server 8144 -d /tmp/free &
//   node tools/critic/free-play.mjs http://127.0.0.1:8144/lantern-coast.html /tmp/free-out [--seed N] [--minutes M] [--only name,name]
//   node tools/critic/free-play.mjs URL OUT --selftest     (proves every kind of rule can fail, by injecting a false line or state)
// OUT/transcript.md has every line with the state it was shown in and what the player tapped; OUT/findings.md and f-*.png the mismatches.
// Exit 1 if there is any finding. The clock is virtual (frames are stepped), so runs repeat for the same --seed.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const argv = process.argv.slice(2);
const [URL_, OUT] = argv;
if (!URL_ || !OUT) { console.log('usage: node tools/critic/free-play.mjs URL OUTDIR [--seed N] [--minutes M] [--only a,b] [--selftest]'); process.exit(2); }
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i > 0 ? argv[i + 1] : d; };
const SEED = Number(opt('seed', 1)), MINUTES = Number(opt('minutes', 2)), ONLY = opt('only', '');
fs.mkdirSync(OUT, { recursive: true });

// --translated: what a browser's page translator does to the page, without changing the words: every text goes inside two <font> tags,
// again after each change. Taps then land on a <font>, and a game that holds on to its text nodes stops updating.
function translator() {
  const wrap = (n) => {
    if (n.nodeType === 3) {
      const p = n.parentNode;
      if (!p || !/\S/.test(n.data) || p.nodeName === 'FONT' || (p.closest && p.closest('svg, script, style, textarea'))) return;
      const a = document.createElement('font'), b = document.createElement('font'); a.appendChild(b); b.appendChild(document.createTextNode(n.data)); p.replaceChild(a, n);
    } else if (n.nodeType === 1 && n.nodeName !== 'FONT') [...n.childNodes].forEach(wrap);
  };
  new MutationObserver((l) => l.forEach((m) => { if (m.type === 'characterData') wrap(m.target); else m.addedNodes.forEach(wrap); })).observe(document, { childList: true, subtree: true, characterData: true });
}
// ---------- in the page: virtual clock, seeded random, watcher ----------
function harness(seed) {
  let vt = 1000, tid = 1, timers = [], rafs = [], frames = 0;
  const base = 1.7e12 + seed * 7919000, realST = window.setTimeout.bind(window);
  Object.defineProperty(Event.prototype, 'timeStamp', { get: () => vt }); // taps are on the same clock
  performance.now = () => vt; Date.now = () => base + vt;
  let a = seed >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.setTimeout = (f, ms, ...x) => { timers.push({ id: ++tid, t: vt + (ms || 0), f, x }); return tid; };
  window.setInterval = (f, ms, ...x) => { timers.push({ id: ++tid, t: vt + ms, f, x, every: Math.max(16, ms) }); return tid; };
  window.clearTimeout = window.clearInterval = (id) => { timers = timers.filter((q) => q.id !== id); };
  window.requestAnimationFrame = (f) => { rafs.push({ id: ++tid, f }); return tid; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((q) => q.id !== id); };
  const yieldReal = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  function frame(step) {
    vt += step; frames++;
    for (let guard = 0; guard < 500; guard++) {
      let due = null; for (const q of timers) if (q.t <= vt && (!due || q.t < due.t)) due = q;
      if (!due) break;
      if (due.every) due.t += due.every; else timers.splice(timers.indexOf(due), 1);
      try { typeof due.f === 'function' && due.f(...due.x); } catch (e) { realST(() => { throw e; }); }
    }
    const run = rafs; rafs = [];
    for (const q of run) { try { q.f(vt); } catch (e) { realST(() => { throw e; }); } }
  }
  // advance ms of game-page time; returns early (with what is left) when the watcher has a new finding, so it can be photographed
  window.__adv = async (ms) => {
    const n = Math.max(1, Math.ceil(ms / 66));
    for (let i = 0; i < n; i++) {
      window.__nodraw = !(i === n - 1 || i % 12 === 0 || document.body.classList.contains('cine')); // the Night 4 ending is timed by drawn frames
      frame(66);
      if (window.__watch && (i % 3 === 2 || i === n - 1)) { window.__watch(); if (window.__new.length) { window.__nodraw = false; frame(1); return (n - 1 - i) * 66; } }
      if (i % 8 === 7) await yieldReal();
    }
    await yieldReal();
    return 0;
  };
  window.__wait = () => new Promise((r) => realST(r, 30));
}

function watcher() {
  const $ = (id) => document.getElementById(id);
  window.__log = []; window.__new = []; window.__found = {}; window.__on = new Map(); window.__mem = { tips: {}, pills: {}, pred: null, moveClaim: null, moved: 0, readyWave: null };
  const NAMES = { harpoon: /\bHarpoons?\b/, net: /\bNets?\b/, mortar: /\bMortars?\b/, lamppost: /\bLamp Posts?\b/, bell: /\bBell Buoys?\b/, foghorn: /\bFoghorns?\b/, tidemill: /\bTide Mills?\b/, kelp: /\bKelp Snares?\b/, crabpot: /\bCrab Pots?\b/ };
  const seen = (el) => { if (!el || !el.isConnected) return false; if (!el.getClientRects().length) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && +s.opacity > 0.05; };
  const txt = (el) => (el.innerText || el.textContent || '').replace(/\s*\n\s*/g, ' / ').replace(/\s+/g, ' ').trim();
  window.__state = () => {
    const G = App.G, U = App.ui, o = $('overlay');
    let scene = 'board';
    if (U.overlayOpen) { const m = o.querySelector('.sheet .modal, .modal:not(.leaving), .reveal, .vg, .ns, .desk'); scene = m ? (m.className || 'overlay').toString().split(' ').slice(0, 2).join('.') : 'overlay'; }
    return { scene, night: G.night || 0, mode: App.mode, phase: G.phase, wave: G.wave, total: G.total, tide: G.tide, shells: G.shells, lives: G.lives, haul: G.haul, towers: G.towers.map((t) => t.type[0] + (t.level + 1) + '@' + t.c + ',' + t.r).join(' '), charges: G.ab.charges, fog: G.enemies.length, pearls: LCS.data.pearls };
  };
  const brief = (s) => (s.mode === 'night' ? 'N' + s.night : s.mode + (s.night || '')) + ' w' + s.wave + '/' + (s.total > 100 ? '-' : s.total) + ' ' + s.phase + ' ' + s.tide + ' sh' + s.shells + ' lv' + s.lives + ' mv' + s.haul + ' fog' + s.fog;
  window.__flag = (rule, where, text, truth, kind) => {
    const key = rule + '|' + String(text).replace(/\d+/g, '#');
    const f = window.__found[key];
    if (f) { f.n++; return; }
    const s = __state();
    window.__found[key] = { n: 1 };
    window.__new.push({ key, rule, where, text, truth, kind: kind || 'mismatch', state: brief(s) + ' towers[' + s.towers + '] scene ' + s.scene });
  };
  const flag = window.__flag;
  window.__note = (t) => window.__log.push('    > ' + t);

  function collect() {
    const out = [], add = (where, el, text) => { const t = text !== undefined ? text : txt(el); if (t) out.push({ where, text: t, el }); };
    const over = App.ui.overlayOpen;
    if (over) {
      const o = $('overlay');
      o.querySelectorAll('h1,h2,p,.sub,.goal,.dly,.vc-h b,.vc-need,.vg-tt small,.vp-t small,.ns-msg,#ns-msg.show,#ns-card,.rv-won,.rv-head small,.rv-tag,.un-msg,#un-msg,.brb,button,.lofog small,.ntag,.vc-perk,.kn').forEach((el) => {
        if (el.closest('.leaving') || (el.closest('.ns') && el.closest('.ns-coast:not(.on)')) || !seen(el) || el.classList.contains('nc')) return;
        if (el.tagName !== 'BUTTON' && el.closest('button')) return;
        add((el.tagName === 'BUTTON' ? 'button' : 'card') + (el.disabled ? ' (disabled)' : ''), el);
      });
    } else {
      if ($('bubble').classList.contains('show')) add('tip', $('bubble-t'));
      document.querySelectorAll('.pill').forEach((el) => add('toast', el));
      if (document.body.classList.contains('bigon')) add('banner', $('big'));
      if ($('pvg').classList.contains('on') && seen($('pvg'))) add('goal', $('pvg'));
      if (!$('rules').hidden) add('rules card', $('rules'));
      if ($('ring').classList.contains('on')) $('ring').querySelectorAll('.rb').forEach((el) => add('ring' + (el.classList.contains('no') ? ' (dim)' : ''), el));
      if (seen($('tp'))) { add('tower panel', $('tp-n')); add('tower panel', $('tp-s')); add('tower panel', $('tp-u')); add('button' + ($('b-up').disabled ? ' (disabled)' : ''), $('b-up')); add('button', $('b-sell')); if (seen($('b-haul'))) add('button', $('b-haul')); }
      if (seen($('b-next'))) add('wave button' + ($('b-next').disabled ? ' (disabled)' : ''), $('b-next'), ($('t-next').textContent + ' ' + (seen($('t-next2')) ? $('t-next2').textContent : '')).trim());
    }
    return out;
  }

  // every rule looks at one line on screen and the state right now
  function judge(l, s, isNew) {
    const late = (rule, truth) => flag(isNew ? rule : 'line stays up after the player can no longer do it', l.where, l.text, truth, isNew ? 'mismatch' : 'misleading');
    const G = App.G, t = l.text, board = s.scene === 'board', over = G.phase === 'victory' || G.phase === 'defeat';
    const say = l.where === 'tip' || l.where === 'toast';
    const cheapUp = () => G.towers.reduce((m, q) => { const c = LC.upgradeCost(G, q); return c !== null && (m === null || c < m) ? c : m; }, null);
    const canBuildAny = () => G.towerSet.some((ty) => { for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) if (LC.canPlace(G, ty, c, r).ok) return true; return false; });
    let m;
    if ((m = /\bNaN\b|undefined|\bnull\b|\[object|(^|[\s+])-\d/.exec(t))) flag('bad value on screen', l.where, t, 'contains "' + m[0].trim() + '"');
    if ((m = /(^|[^\d.,])1 (waves|lives|shells|pearls|moves|stars|towers|seconds|tiles|boats|Bursts)\b/.exec(t))) flag('grammar', l.where, t, '"1 ' + m[2] + '"');
    if (/\bNight 0\b/.test(t)) flag('there is no Night 0', l.where, t, 'mode ' + s.mode);
    if (/towers? on the sand (is|are) waterlogged and fires? /.test(t) && /\btower on the sand is\b.*and fire /.test(t)) flag('grammar', l.where, t, '"tower ... is waterlogged and fire" (should be "fires")');
    if (l.where === 'tower panel' && (m = /^Nearby towers fire (\d+)% faster/.exec(t)) && App.ui.selected) {
      const L = App.ui.selected, got = Math.max(0, ...G.towers.filter((u) => u !== L && u.type !== 'lamppost' && (u.c - L.c) ** 2 + (u.r - L.r) ** 2 <= 4).map((u) => u.buff || 0));
      if (got && Math.round(got * 100) !== +m[1]) flag('quoted number is wrong', l.where, t, 'the tower beside it actually fires ' + Math.round(got * 100) + '% faster');
    }
    if (l.where === 'tower panel' && (m = /slows the fog by (\d+)%/.exec(t)) && App.ui.selected && App.ui.selected.type === 'net') {
      const got = Math.round((LC.lvl(App.ui.selected).slow + (G.boost.tar || 0)) * 100); if (got !== +m[1]) flag('quoted number is wrong', l.where, t, 'its nets slow by ' + got + '% tonight (Tarred nets)');
    }
    // lines that have outlived what they were about
    if (say && over && board && !document.body.classList.contains('cine') && /fog bank|third star|Tap a free spot|High tide|Low tide|Snuffer/i.test(t) && G.phase === 'victory') flag('line still up after the night is over', l.where, t, 'phase ' + G.phase, 'misleading');
    if (say && /Tap a free spot to move this tower/.test(t) && !App.ui.hauling) flag('asks to finish a move that is over', l.where, t, 'no move is in hand (phase ' + G.phase + ')');
    if (board && l.where === 'toast' && $('bubble').classList.contains('show') && seen($('bubble')) && seen(l.el)) {
      const a = l.el.getBoundingClientRect(), b = $('bubble').getBoundingClientRect();
      if (a.left < b.right - 8 && b.left < a.right - 8 && a.top < b.bottom - 8 && b.top < a.bottom - 8) flag('a tip and a message lie on each other', l.where, t, 'the tip says ' + $('bubble-t').textContent, 'misleading');
    }
    if (l.where === 'card' && l.el.classList.contains('tmrw') && !G.firstWin) flag('a replay teases tomorrow as if new', l.where, t, 'Night ' + s.night + ' had been won before');
    const res = document.querySelector('#overlay .modal.res');
    if (res && G.bonusPearls && !res.querySelector('#o-next') && !/Bonus pearls/.test(res.innerText)) flag('bonus pearls paid but not shown', l.where, t, G.bonusPearls + ' bonus pearls were paid');
    if (res && G.halfPay && !/half/.test(res.innerText)) flag('half pay not said', l.where, t, 'this win paid half the pearls');
    if (board && over) return;
    if (board) {
      if (say || l.where === 'tower panel') {
        const offers = t.replace(/, except Tide Mills/g, ''); // naming what a find does not cover offers nothing (the Stilts card)
        for (const k in NAMES) if (NAMES[k].test(offers) && G.towerSet.indexOf(k) < 0 && !/lamp post\./i.test(t) && !(k === 'lamppost' && /taken by a lamp post/.test(t))) flag('speaks of a tower not available tonight', l.where, t, k + ' is not in tonight\'s set: ' + G.towerSet.join(', '));
        if (/\b(Storm Bell|the bell|ring)\b/i.test(t) && !G.ab.bellOK && G.towerSet.indexOf('bell') < 0) flag('speaks of the bell before there is one', l.where, t, 'no Storm Bell tonight (night ' + s.night + ') and no Bell Buoy');
      }
      if (/Tap your tower to upgrade/i.test(t)) {
        const c = cheapUp();
        if (c === null || G.shells < c) late('asks for something that cannot be done', 'shells ' + G.shells + ', cheapest upgrade ' + c);
        if (isNew && G.st.upgrades > 0) flag('tells a player what they already did', l.where, t, G.st.upgrades + ' upgrades already bought tonight');
      }
      if (/An upgrade costs (\d+)/.test(t)) {
        const q = +/An upgrade costs (\d+)/.exec(t)[1], c = cheapUp();
        if (c === null) flag('tip about a tower the player no longer has', l.where, t, 'there is no tower that can be upgraded');
        else if (c !== q) flag('quoted number is wrong', l.where, t, 'cheapest upgrade is ' + c);
        else if (G.shells >= c) flag('line out of date', l.where, t, 'the player already has ' + G.shells + ' shells, enough for ' + c);
      }
      if ((m = /Your (\d+) shells left are enough for (one more Harpoon|(\d+) more)/.exec(t))) {
        const n = m[3] ? +m[3] : 1, cost = LC.towerCost(G, 'harpoon'), real = cost ? Math.floor(G.shells / cost) : 99;
        if (+m[1] !== G.shells || n !== real) flag('quoted number is out of date', l.where, t, 'shells are now ' + G.shells + ', enough for ' + real);
        if (G.wave > 0) flag('first-build line shown after the night started', l.where, t, 'wave ' + G.wave);
      }
      if (/build a Harpoon/i.test(t) && say) {
        if (G.shells < LC.towerCost(G, 'harpoon')) flag('asks for something that cannot be done', l.where, t, 'shells ' + G.shells);
        if (isNew && G.towers.length) flag('tells a player what they already did', l.where, t, G.towers.length + ' towers built');
        const p = App.ui.suggest; if (p && !LC.canPlace(G, 'harpoon', p.c, p.r).ok) flag('pointed-at build light cannot be built', l.where, t, 'spot ' + p.c + ',' + p.r + ': ' + LC.canPlace(G, 'harpoon', p.c, p.r).reason);
      }
      if (say && /then tap Start|Build (it|them), then/i.test(t) && G.phase !== 'prep') flag('asks for Start after the wave began', l.where, t, 'phase ' + G.phase);
      if (say && /(glowing lights|by the lights)/i.test(t)) {
        if (!canBuildAny()) late('asks for something that cannot be done', 'nothing can be built with ' + G.shells + ' shells');
      }
      if (say && /Tap the fog to hit it/i.test(t)) {
        if (G.ab.charges < 1) flag('asks for something that cannot be done', l.where, t, 'no Burst charge right now', 'misleading');
        if (G.phase === 'prep' || !G.enemies.length) flag('asks for something that cannot be done', l.where, t, 'no fog on the board (phase ' + G.phase + ')');
        if (/You have two/.test(t) && (G.ab.max !== 2 || (isNew && G.ab.charges !== 2))) flag('quoted number is wrong', l.where, t, 'charges ' + G.ab.charges + ' of ' + G.ab.max, 'misleading');
        if (isNew && G.st.casts > 0) flag('tells a player what they already did', l.where, t, G.st.casts + ' Bursts already cast tonight', 'misleading');
      }
      if (say && /(Storm Bell is ready\. Tap it|ring the bell)/i.test(t) && G.ab.bellOK && !LC.bellReady(G)) flag('bell said to be ready or ringable, but it is recharging', l.where, t, 'recharging, ' + Math.ceil(G.ab.bell) + ' s left');
      if (say && isNew && /(your new .* is ready to build|is yours to use)/i.test(t)) {
        const ty = Object.keys(NAMES).find((k) => NAMES[k].test(t));
        if (ty && G.shells < LC.towerCost(G, ty)) flag('says ready to build, but the player cannot pay', l.where, t, 'shells ' + G.shells + ', cost ' + LC.towerCost(G, ty), 'misleading');
      }
      if (say && /(Tap a tower, then Move|move a tower)/i.test(t)) {
        if (!G.towers.length) flag('asks to move with no tower on the board', l.where, t, 'no towers');
        if (/Tap a tower, then Move/.test(t) && !(G.haul > 0 && G.phase === 'prep')) late('asks for something that cannot be done', 'moving is not possible now (phase ' + G.phase + ', moves ' + G.haul + ')');
        if (isNew && __mem.moved) flag('tells a player what they already did', l.where, t, 'already moved a tower', 'misleading');
        if (/Tap a tower, then Move/.test(t) && App.ui.hauling) flag('tells a player what they already did', l.where, t, 'Move is already tapped and a tower is in hand', 'misleading');
      }
      if ((m = /You get (\d+|a) moves? each time/.exec(t))) __mem.moveClaim = { n: m[1] === 'a' ? 1 : +m[1], text: t, night: s.night, turns: G.tideTurns, perk: !!G.meta.netloftB };
      if ((m = /You need (\d+) more shells? for the (.+?)\./.exec(t))) {
        const ty = Object.keys(LC.TOWER_DEFS).find((k) => LC.TOWER_DEFS[k].name === m[2]), real = LC.towerCost(G, ty) - G.shells;
        if (real !== +m[1]) flag('quoted number is out of date', l.where, t, 'now ' + real + ' short (shells ' + G.shells + ')', real <= 0 ? 'mismatch' : 'misleading');
      }
      if ((m = /(?:Your (\d+) towers|Your tower) on the sand (?:are|is) waterlogged/.exec(t))) {
        const q = m[1] ? +m[1] : 1, real = G.towers.filter((w) => LC.terrain(w.c, w.r) === 'S' && w.type !== 'tidemill' && w.type !== 'lamppost').length; // only these are slowed
        if (q !== real) flag('quoted number is out of date', l.where, t, real + ' towers are on the sand now');
        if (G.tide !== 'high') flag('tide wording is wrong', l.where, t, 'tide is low');
      }
      if (say && /^High tide|tide is coming in|rising tide|carried these in|washed (in )?shells/i.test(t) && G.tide !== 'high') flag('tide wording is wrong', l.where, t, 'the tide is low');
      if (say && /^Low tide|falling tide|left these on the sand/i.test(t) && G.tide !== 'low') flag('tide wording is wrong', l.where, t, 'the tide is high');
      if (say && /(comes in|goes out) after the next wave/i.test(t)) {
        const goingHigh = /comes in/.test(t), ref = G.wave + 1; // "next wave" = the first one not yet started
        const ok = G.phase === 'prep' && ref + 1 <= G.total && LC.tideFor(G, ref) === (goingHigh ? 'low' : 'high') && LC.tideFor(G, ref + 1) === (goingHigh ? 'high' : 'low');
        if (!ok) flag(G.phase === 'wave' ? 'line stays up after it stops being true' : 'tide wording is wrong', l.where, t, 'phase ' + G.phase + ', wave ' + G.wave + ', tide now ' + G.tide + '; it turns after wave ' + (LC.tideTurnsIn(G) === null ? '-' : (G.phase === 'wave' ? G.wave : G.wave + 1) + LC.tideTurnsIn(G) - 1), G.phase === 'wave' ? 'misleading' : 'mismatch');
        if (ok && isNew && !/dotted line/.test(t) === false && App.ui.spots === undefined) { /* the dotted line is drawn on the canvas: judged from screenshots */ }
      }
      if (say && /Only one fog left!/.test(t) && (G.enemies.length !== 1 || G.queue.length)) flag('quoted number is wrong', l.where, t, G.enemies.length + ' on the board, ' + G.queue.length + ' still to come');
      if (l.where === 'banner' && /Only one fog left!/.test(t) && isNew && (G.enemies.filter((e) => !e.dead).length > 1 || G.queue.length)) flag('quoted number is wrong', l.where, t, G.enemies.length + ' on the board, ' + G.queue.length + ' still to come');
      if (l.where.startsWith('wave button')) {
        if ((m = /WAVE (\d+)/.exec(t))) { const want = G.phase === 'prep' || LC.canCallEarly(G) ? G.wave + 1 : G.wave; if (+m[1] !== want) flag('wave number is wrong', l.where, t, 'it is wave ' + want); }
        if (/TIDE/.test(t) && LC.tideFor(G, G.wave + 1) === G.tide) flag('tide wording is wrong', l.where, t, 'the tide does not turn after this wave');
      }
      if (l.where.startsWith('button') && (m = /^(Upgrade|Choose) (\d+|Free)/.exec(t)) && App.ui.selected) { const c = LC.upgradeCost(G, App.ui.selected); if (c !== (m[2] === 'Free' ? 0 : +m[2])) flag('quoted number is wrong', l.where, t, 'upgrade costs ' + c); }
      if (l.where.startsWith('button') && (m = /^Move \((\d+)\)/.exec(t)) && +m[1] !== G.haul) flag('quoted number is wrong', l.where, t, 'moves left ' + G.haul);
      if (l.where === 'tower panel' && /waterlogged/.test(t) && !(App.ui.selected && LC.isWaterlogged(G, App.ui.selected))) flag('line out of date', l.where, t, 'the chosen tower is not waterlogged');
      if (l.where === 'tower panel' && App.ui.selected && /waterlogged/.test(t) === false && LC.isWaterlogged(G, App.ui.selected) && App.ui.selected.type !== 'tidemill' && /does|fires|damage/.test(t)) flag('panel does not say the tower is waterlogged', l.where, t, 'it is waterlogged');
      if (l.where === 'tower panel' && /Upgraded, it/.test(t) && App.ui.selected && App.ui.selected.level >= 2) flag('line out of date', l.where, t, 'the tower is at the top level');
    }
    if (s.scene === 'modal.br' && /rising tide|falling tide/i.test(t) && (/rising/.test(t) ? 'high' : 'low') !== G.tide) flag('tide wording is wrong', l.where, t, 'tide is ' + G.tide);
    if ((m = /You need (\d+) more pearls?/.exec(t))) {
      const card = l.el.closest('.vc-need'), sel = document.querySelector('.vs.sel');
      if (card && sel && LC.UPGRADES[sel.dataset.spot] && LC.UPGRADES[sel.dataset.spot].cost - LCS.data.pearls !== +m[1]) flag('quoted number is wrong', l.where, t, 'short ' + (LC.UPGRADES[sel.dataset.spot].cost - LCS.data.pearls));
    }
    if (/Changes start on your next night/.test(t) && isNew) __mem.saidNextNight = true;
  }

  window.__watch = () => {
    if (!window.App || !App.G || $('boot') && !$('boot').classList.contains('gone')) return;
    const G = App.G, s = __state(), lines = collect(), now = new Map();
    if (s.scene === 'board' || !App.ui.overlayOpen) for (const e of window.__errs || []) flag('page error', 'console', e, e);
    for (const l of lines) {
      const k = l.where + '|' + l.text, isNew = !__on.has(k);
      now.set(k, 1);
      if (isNew) {
        __log.push(brief(s) + (s.scene === 'board' ? '' : ' [' + s.scene + ']') + ' | ' + l.where + ': ' + l.text);
        if (l.where === 'tip') { if (__mem.tips[l.text] && !/An upgrade costs/.test(l.text)) flag('same tip shown again', l.where, l.text, 'shown ' + (__mem.tips[l.text] + 1) + ' times with this save', 'misleading'); __mem.tips[l.text] = (__mem.tips[l.text] || 0) + 1; }
        if (l.where === 'toast') { const q = G.seed + '|' + l.text; __mem.pills[q] = (__mem.pills[q] || 0) + 1; if (__mem.pills[q] > 5) flag('same message over and over', l.where, l.text, __mem.pills[q] + ' times in one night', 'misleading'); }
      }
      judge(l, s, isNew);
    }
    if (!App.ui.overlayOpen && $('bubble').classList.contains('show') && seen($('bubble')) && seen($('tp'))) {
      const a = $('tp').getBoundingClientRect(), b = $('bubble').getBoundingClientRect();
      if (a.left < b.right - 8 && b.left < a.right - 8 && a.top < b.bottom - 8 && b.top < a.bottom - 8) flag('the tower panel covers a tip', 'tip', $('bubble-t').textContent, 'the panel lies over it, so it cannot be read');
    }
    if (App.ui.overlayOpen) for (const k of __on.keys()) if (/^(tip|toast)\|/.test(k)) now.set(k, 1);
    window.__on = now;
    // promises that are checked later
    const mc = __mem.moveClaim;
    if (mc && mc.perk === !!G.meta.netloftB && G.night === mc.night && G.tideTurns > mc.turns && G.phase === 'prep') { if (G.haul !== mc.n && !__mem.movedSinceTurn) flag('promised moves do not arrive', 'tip', mc.text, 'after the next tide turn the player has ' + G.haul); mc.turns = G.tideTurns; }
    // tide countdown under the tide icon, checked against when the tide really turns
    const tv = $('v-turns').textContent, p = __mem.pred;
    if (p && p.seed === G.seed && G.tideTurns > p.turns) { if (G.wave !== p.after && !(G.shifts || []).length && !G.un) flag('tide countdown was wrong', 'tide counter', 'the tide turns after wave ' + p.after, 'it turned after wave ' + G.wave); __mem.pred = null; }
    if (s.scene === 'board' && tv && (G.phase === 'prep' || G.phase === 'wave') && !document.getElementById('c-tide').classList.contains('hide')) __mem.pred = { seed: G.seed, turns: G.tideTurns, after: (G.phase === 'wave' ? G.wave : G.wave + 1) + +tv - 1 };
  };
}

// ---------- the player ----------
function rng(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const findings = [], transcript = [], errors = [];
let shotN = 0, browser;

class Player {
  constructor(name, temper, seed, save, size) { Object.assign(this, { name, temper, seed, save, size: size || [852, 393] }); this.R = rng(seed); this.acts = 0; this.done = {}; }
  async open() {
    this.ctx = await browser.newContext({ viewport: { width: this.size[0], height: this.size[1] }, serviceWorkers: 'block' });
    await this.ctx.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    await this.ctx.addInitScript(harness, this.seed);
    if (argv.includes('--translated')) await this.ctx.addInitScript(translator);
    if (this.save) await this.ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('lantern-coast-v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, this.save);
    this.page = await this.ctx.newPage();
    this.errs = [];
    this.page.on('pageerror', (e) => this.errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 4).join(' | ').replace(/http:\/\/[^/]+/g, '')));
    await this.page.goto(URL_);
    for (let i = 0; i < 300; i++) { if (await this.page.evaluate(() => !!(window.App && App.G && window.LCR && window.__adv))) break; await this.page.waitForTimeout(100); }
    await this.page.evaluate(() => { const d = LCR.draw; LCR.draw = function () { if (!window.__nodraw) return d.apply(this, arguments); }; });
    if (this.temper !== 'impatient') await this.page.addStyleTag({ content: '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}' });
    await this.page.evaluate(watcher);
    for (let i = 0; i < 40; i++) { await this.adv(300); if (await this.page.evaluate(() => !document.getElementById('boot') || document.getElementById('boot').classList.contains('gone'))) break; await this.page.evaluate(() => __wait()); }
    await this.adv(600);
  }
  async close() {
    await this.drain();
    const log = await this.page.evaluate(() => __log);
    transcript.push('\n## ' + this.name + ' (' + this.temper + ', seed ' + this.seed + ', ' + this.size.join('x') + ')\n```\n' + log.join('\n') + '\n```');
    for (const e of this.errs) errors.push(this.name + ': ' + e);
    await this.ctx.close();
  }
  async drain() {
    const fresh = await this.page.evaluate(() => window.__new.splice(0));
    for (const f of fresh) {
      const old = findings.find((q) => q.key === f.key);
      if (old) { old.also.add(this.name); continue; }
      f.shot = 'f-' + String(++shotN).padStart(2, '0') + '.png'; f.who = this.name; f.also = new Set();
      await this.page.screenshot({ path: OUT + '/' + f.shot });
      findings.push(f);
    }
  }
  async adv(ms) { let left = ms; for (let i = 0; i < 40 && left > 0; i++) { left = await this.page.evaluate((m) => __adv(m), left); await this.drain(); } }
  async flag(rule, where, text, truth, kind) { await this.page.evaluate((a) => __flag(...a), [rule, where, text, truth, kind]); await this.drain(); }
  note(t) { return this.page.evaluate((t) => __note(t), t); }
  state() { return this.page.evaluate(() => __state()); }
  ev(f, a) { return this.page.evaluate(f, a); }
  pick(a) { return a[Math.floor(this.R() * a.length)]; }
  chance(p) { return this.R() < p; }

  // what a change on screen or in the game looks like
  sig() {
    return this.ev(() => { const G = App.G, U = App.ui, o = document.getElementById('overlay'); return JSON.stringify([U.overlayOpen, o.innerText, document.body.className, G.shells, G.towers.length, G.towers.map((t) => t.level + ':' + t.c + ',' + t.r).join(), G.phase, G.wave, G.seed, U.speed, U.paused, !!U.selected, !!U.ring, !!U.hauling, !!U.burstArmed, G.ab.charges, G.ab.bell > 0, G.lives, [...document.querySelectorAll('.pill')].map((p) => p.textContent).join(), document.getElementById('bubble').className, document.getElementById('rules').hidden, o.querySelector('.vg') ? o.querySelector('.vg').className + (o.querySelector('.vs.sel') || {}).dataset?.spot : '', [...o.querySelectorAll('[aria-checked],[aria-pressed],.sel,.on,.show')].map((e) => e.className + e.getAttribute('aria-checked') + e.getAttribute('aria-pressed') + e.style.opacity).join(), [...o.querySelectorAll('button')].map((b) => b.style.opacity + b.disabled).join()]); });
  }
  target(sel) {
    return this.ev((sel) => {
      const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.leaving') && !e.closest('[hidden]'));
      if (!el) return null;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (r.width < 2 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) return null;
      const hit = document.elementFromPoint(x, y);
      return { x, y, covered: !(hit && (el === hit || el.contains(hit) || (el.disabled && getComputedStyle(el).pointerEvents === 'none' && hit.contains(el)))), by: hit ? (hit.id || hit.className || hit.tagName).toString().slice(0, 40) : '', under: !!(window.App && App.ui.overlayOpen && !el.closest('#overlay')), disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true', label: (el.getAttribute('aria-label') || el.innerText || el.id).replace(/\s+/g, ' ').trim().slice(0, 60), id: el.id };
    }, sel);
  }
  // a real tap on a control; checks that an enabled control does something within half a second and a disabled one explains itself
  async tap(sel, o = {}) {
    const t = await this.target(sel);
    if (!t) return false;
    if (t.covered && t.under) return false; // a card has come up over the board since this player chose the button
    if (t.covered) { if (!o.quiet) await this.flag('control is covered', 'button', t.label, 'a tap on its centre lands on "' + t.by + '"'); return false; }
    await this.ev(() => { document.querySelectorAll('.pill').forEach((e) => { e.dataset.old = 1; }); document.querySelectorAll('.shake').forEach((e) => e.classList.remove('shake')); });
    const before = await this.sig(), lines = await this.ev(() => __log.length);
    await this.note('tap ' + t.label + (t.disabled ? ' (disabled)' : ''));
    await this.page.mouse.click(t.x, t.y); this.acts++;
    if (o.double) await this.page.mouse.click(t.x, t.y);
    await this.adv(450);
    const after = await this.sig(), now = await this.ev(() => __log.length), answered = await this.ev(() => !!document.querySelector('.pill:not([data-old]), .shake'));
    const st = await this.ev(() => ({ over: /victory|defeat/.test(App.G.phase), bell: App.G.ab.bell }));
    if (before === after && !answered && !o.nodead && t.id === 'b-bell' && st.bell > 0) await this.flag('a tap on a recharging button gives no answer', 'button', 'Storm Bell', 'recharging, ' + Math.ceil(st.bell) + ' s left, no message', 'misleading');
    else if (before === after && !answered && !o.nodead && st.over) await this.note('known exception: controls are not expected to answer while the night is ending');
    else if (before === after && !answered && !o.nodead) {
      if (t.disabled) { if (/^Pick \d+ more/.test(t.label)) await this.note('known exception: "' + t.label + '" is its own explanation'); else if (now === lines + 1) await this.flag('a tap on a disabled button gives no answer', 'button', t.label, 'nothing changed and no message', 'misleading'); }
      else await this.flag('an enabled-looking control does nothing', 'button', /^\d+$/.test(t.label) ? 'incoming-fog chip "' + t.label + '"' : t.label, 'nothing on screen or in the game changed in 0.45 s' + (await this.ev(() => document.body.classList.contains('bub') ? ' (its message is queued behind the tip that is up)' : '')));
    }
    return true;
  }
  async tile(c, r) {
    const p = await this.ev(([c, r]) => { const b = document.getElementById('cv').getBoundingClientRect(), T = LCR.L.T, x = b.left + (c + 0.5) * T, y = b.top - (LCR.L.cy || 0) + (r + 0.5) * T, h = document.elementFromPoint(x, y); return { x, y, ok: h && h.id === 'cv', by: h ? h.id || h.className : '' }; }, [c, r]);
    if (!p.ok) return p;
    await this.page.mouse.click(p.x, p.y); this.acts++; await this.adv(350);
    return p;
  }
  // build spots for a tower, best coverage of the road first
  spots(type) {
    return this.ev((type) => { const G = App.G, lo = LC.ROUTE[G.tide], range = LC.TOWER_DEFS[type].levels[0].range || 0.6, out = [], a = {};
      for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { if (!LC.cellAllows(G, type, c, r)) continue; let n = 0; for (let s = 0; s < lo.len; s += 0.4) { LC.pointAt(lo, s, a); if ((a.x - c - 0.5) ** 2 + (a.y - r - 0.5) ** 2 <= range * range) n++; } if (LC.terrain(c, r) === 'S') n *= 0.6; out.push([c, r, n]); }
      return out.sort((x, y) => y[2] - x[2]); }, type);
  }
  async closePanels() { if ((await this.state()).scene !== 'board') return; if (await this.ev(() => !!App.ui.ring)) await this.tile(...(await this.anyRoad())); else if (await this.ev(() => !!App.ui.selected)) await this.tap('#b-x'); }
  anyRoad() { return this.ev(() => { for (let r = 3; r < LC.ROWS; r++) for (let c = 2; c < LC.COLS - 2; c++) if (LC.ROUTE.low.cells[r * LC.COLS + c]) return [c, r]; return [0, 0]; }); }
  async build(opts = {}) {
    if ((await this.state()).scene !== 'board') return false;
    await this.closePanels();
    const types = await this.ev(() => { const G = App.G; return G.towerSet.filter((t) => G.shells >= LC.towerCost(G, t)).map((t) => [t, LC.towerCost(G, t)]); });
    let type = opts.type;
    if (!type) {
      if (!types.length) return false;
      types.sort((a, b) => b[1] - a[1]);
      type = opts.dear ? types[0][0] : this.pick(types)[0];
      if (type === 'tidemill' && this.chance(0.6)) type = types[0][0];
    }
    const s = await this.spots(type); if (!s.length) return false;
    const list = opts.bad ? s.slice().reverse() : s;
    for (const [c, r] of list.slice(Math.floor(this.R() * 3), 12)) {
      const before = await this.state();
      const p = await this.tile(c, r); if (!p.ok) continue;
      if (!(await this.ev(() => !!App.ui.ring))) { await this.closePanels(); continue; }
      const price = await this.ev((t) => { const b = document.querySelector('#ring .rb[data-type="' + t + '"] .rp b'); return b ? b.textContent : null; }, type);
      if (!(await this.tap('#ring .rb[data-type="' + type + '"]', { nodead: false }))) { await this.closePanels(); return false; }
      const after = await this.state();
      if (after.towers !== before.towers && price !== null) { const paid = before.shells - after.shells, want = price === 'Free' ? 0 : +price; if (before.phase === 'prep' && paid !== want) await this.flag('price on the button is not the price paid', 'ring', type + ' ' + price, 'paid ' + paid); }
      return true;
    }
    return false;
  }
  async select(i) {
    await this.closePanels();
    const t = await this.ev((i) => { const G = App.G; if (!G.towers.length) return null; const q = G.towers[i % G.towers.length]; return [q.c, q.r]; }, i === undefined ? Math.floor(this.R() * 99) : i);
    if (!t) return false;
    const p = await this.tile(...t);
    if (!p.ok) return false;
    return this.ev(() => !!App.ui.selected);
  }
  async upgrade() {
    if (!(await this.select())) return false;
    const before = await this.state(), c = await this.ev(() => document.getElementById('up-c').textContent);
    if (!(await this.tap('#b-up'))) return false;
    if ((await this.state()).scene === 'modal.br') { if (this.chance(0.2)) await this.tap('#br-x'); else await this.tap('#overlay button[data-i="' + (this.chance(0.5) ? 0 : 1) + '"]', { quiet: true }); }
    else { const after = await this.state(); if (after.towers !== before.towers && before.phase === 'prep' && before.shells - after.shells !== (c === 'Free' ? 0 : +c)) await this.flag('price on the button is not the price paid', 'tower panel', 'Upgrade ' + c, 'paid ' + (before.shells - after.shells)); }
    await this.closePanels();
    return true;
  }
  async sell() {
    if (!(await this.select())) return false;
    const before = await this.state(), c = await this.ev(() => document.getElementById('sell-c').textContent);
    await this.tap('#b-sell');
    const after = await this.state();
    if (before.phase === 'prep' && after.towers !== before.towers && after.shells - before.shells !== +c) await this.flag('sell value on the button is not what is paid back', 'tower panel', 'Sell ' + c, 'got ' + (after.shells - before.shells));
    return true;
  }
  async move() {
    const s = await this.state(); if (s.phase !== 'prep' || !s.haul) return false;
    if (!(await this.select())) return false;
    if (!(await this.target('#b-haul'))) { await this.closePanels(); return false; }
    await this.tap('#b-haul');
    const type = await this.ev(() => App.ui.hauling && App.ui.hauling.type); if (!type) return false;
    const sp = await this.spots(type);
    const q = sp.length ? this.pick(sp) : null;
    if (q) { const p = await this.tile(q[0], q[1]); if (p.ok) { const a = await this.state(); if (a.haul !== s.haul - 1) await this.flag('moving does not work as offered', 'tower panel', 'Move (' + s.haul + ')', 'moves left after moving: ' + a.haul); else await this.ev(() => { __mem.moved++; }); } }
    if (await this.ev(() => !!App.ui.hauling)) { const c = await this.ev(() => [App.ui.hauling.c, App.ui.hauling.r]); await this.tile(...c); }
    await this.closePanels();
    return true;
  }
  async burst() {
    const e = await this.ev(() => { const G = App.G; if (G.ab.charges < 1) return null; const q = G.enemies.filter((x) => !x.dead && x.x > 0.5 && x.x < 15.5 && x.y > 0.5 && x.y < 7.5)[0]; return q ? [Math.floor(q.x), Math.floor(q.y)] : null; });
    if (!e) return false;
    await this.tap('#beamwrap'); if (await this.ev(() => App.ui.burstArmed)) await this.tile(...e);
    return true;
  }
  async wrongTap() {
    await this.closePanels();
    if (!/prep|wave/.test((await this.state()).phase)) return;
    const w = await this.ev(() => { const G = App.G, o = []; for (let r = 0; r < LC.ROWS; r++) for (let c = 0; c < LC.COLS; c++) { if (G.grid[r][c]) continue; if (!G.towerSet.some((t) => LC.cellAllows(G, t, c, r))) o.push([c, r, LC.canPlace(G, 'harpoon', c, r).reason]); } return o; });
    if (!w.length) return;
    const [c, r, why] = this.pick(w);
    await this.adv(3100);
    if (!/prep|wave/.test((await this.state()).phase)) return;
    const fog = await this.ev(() => App.G.enemies.length), before = await this.sig();
    const p = await this.tile(c, r); if (!p.ok) return;
    await this.note('tap a spot where nothing can be built (' + why + ' ' + c + ',' + r + ')');
    const flash = await this.ev(() => App.ui.padFlash > performance.now() / 1000);
    if (!fog && !flash && before === (await this.sig())) await this.flag('a wrong tap gets no answer', 'board', why + ' spot ' + c + ',' + r, 'no message, no ring');
  }
  async startWave(o = {}) {
    const s = await this.state();
    if (s.scene !== 'board') return;
    const label = await this.ev(() => document.getElementById('v-bonus').textContent);
    // the shells paid by the tap itself, read before and after the game's own click handler (no time passes between)
    await this.ev(() => { window.__pay = null; const b = document.getElementById('b-next'); if (!b.__hooked) { b.__hooked = 1; document.addEventListener('click', (e) => { if (b.contains(e.target) && !window.__pay) window.__pay = { s: App.G.shells }; }, true); b.addEventListener('click', () => { if (window.__pay && window.__pay.e === undefined) window.__pay.e = App.G.shells; }); } });
    if (!(await this.tap('#b-next', { double: o.double, nodead: true }))) return;
    const a = await this.state(), pay = await this.ev(() => window.__pay);
    const got = pay ? pay.e - pay.s : NaN; // on the Uncharted Coast a find may pay a little on top, so only a short payment counts there
    if (pay && s.phase === 'prep' && a.phase === 'wave' && label && (s.mode === 'uncharted' ? got < +label.slice(1) : got !== +label.slice(1))) await this.flag('early-call bonus on screen is not what is paid', 'wave button', label + ' shells', 'got ' + (a.shells - s.shells));
    if (o.double && a.wave > s.wave + 1) await this.flag('a double tap calls two waves', 'wave button', 'CALL', 'wave went ' + s.wave + ' -> ' + a.wave);
    if (a.scene === 'board' && a.wave === s.wave && a.phase === 'prep' && s.phase === 'prep') {
      const why = await this.ev(() => document.querySelectorAll('.pill').length || App.G.offer);
      if (!why) await this.flag('start button does not start the wave and says nothing', 'wave button', 'START', 'wave still ' + a.wave);
    }
  }
  // open the pause menu in the middle of things, look around, buy and switch, come back
  async wander() {
    await this.closePanels();
    if (!(await this.tap('#b-pause'))) return;
    const where = this.pick(['#o-vil', '#o-vil', '#o-log', '#o-set', '#o-nights']);
    if (!(await this.tap(where))) { await this.tap('#o-res'); return; }
    await this.adv(1200);
    if (where === '#o-vil') await this.village();
    else if (where === '#o-set') {
      for (const id of ['o-keep', 'o-snd', 'o-fx', 'o-fps']) if (this.chance(id === 'o-keep' ? 0.9 : 0.3)) await this.tap('#' + id);
      await this.tap('#o-sback');
    } else if (where === '#o-log') { if (this.chance(0.5)) await this.tap('#lg-finds', { quiet: true }); await this.tap('#lg-back, #ul-back', { quiet: true }); await this.tap('#lg-back', { quiet: true }); }
    else { if (this.chance(0.5)) await this.tap('.ns-arrow.nxt', { quiet: true }); if (this.chance(0.5)) await this.tap('#ns-set', { quiet: true }), await this.tap('#o-sback', { quiet: true }); if (this.chance(0.4)) { await this.tap('#ns-vil'); await this.adv(800); await this.village(); } await this.tap('#ns-back'); }
    await this.adv(400);
    if ((await this.state()).scene === 'modal.mn') await this.tap('#o-res');
    await this.adv(400);
    const bad = await this.ev(() => { const G = App.G, d = LCS.data; if (G.un || App.ui.overlayOpen) return null; return { keeper: !!G.ab.keeper, set: !!d.keeper }; });
    if (bad && bad.keeper !== bad.set) await this.flag('a switch does not take effect and no line says when it will', 'Settings (from the pause menu)', 'Auto-Burst ' + (bad.set ? 'on' : 'off'), 'tonight\'s game still has it ' + (bad.keeper ? 'on' : 'off') + '; it is only read when a night starts');
  }
  async village() {
    const during = await this.ev(() => !!(window.__during = (document.querySelector('.vg-tt em') || {}).textContent)), moves = await this.ev(() => App.G.haul);
    for (let k = 0; k < 3; k++) {
      const id = this.pick(['netloft', 'netloft', 'chapel', 'lamp', 'seawall', 'shipwright']);
      if (!(await this.tap('.vs[data-spot="' + id + '"]', { quiet: true, nodead: true }))) continue;
      if (await this.tap('.vc-gold[data-b]', { quiet: true })) await this.adv(3600);
      if (this.chance(0.8)) await this.tap('.vc-perk[aria-pressed="false"]', { quiet: true });
    }
    if (this.chance(0.7) && (await this.tap('.vs[data-spot="light"]', { quiet: true, nodead: true }))) {
      for (let k = 0; k < 3; k++) await this.tap('.kn:not(.own)', { quiet: true, nodead: k > 0 });
      if (during) {
        // the panel lies over the header, so it has to say it itself
        const hidden = await this.ev(() => { const em = document.querySelector('.vg-panel .vp-later'); if (!em) return true; const r = em.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(h && (h === em || em.contains(h))); });
        if (hidden) await this.flag('bought mid-night but the line saying when it counts is covered', 'Village lighthouse panel', 'Keeper upgrades', 'the lighthouse panel does not say when a change counts while a night is held', 'misleading');
      }
      await this.tap('#vg-close', { quiet: true });
    }
    const movesNow = await this.ev(() => App.G.haul);
    const said = during ? await this.ev(() => window.__during) : '';
    if (during && movesNow !== moves && !/works right away/.test(said)) await this.flag('screen says next night but it changed tonight', 'Village', 'Changes start on your next night.', 'moves left tonight went ' + moves + ' -> ' + movesNow + ' when the Net Loft was bought or switched', 'misleading');
    await this.tap('#o-back');
    await this.adv(600);
  }
  async poke() {
    const sel = await this.ev((k) => { const all = [...document.querySelectorAll('#hud button, #bottom button, #tops button, #pvstar, #pv .pvi, #held i, #bubble.show')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && e.id !== 'b-pause' && e.id !== 'b-next'); if (!all.length) return null; const e = all[k % all.length]; e.setAttribute('data-poke', k); return '[data-poke="' + k + '"]'; }, Math.floor(this.R() * 1000));
    if (sel) { if (/bubble/.test(await this.ev((s) => document.querySelector(s).id, sel)) && /Start/.test(await this.ev(() => document.getElementById('bubble-t').textContent))) return; await this.tap(sel, { quiet: true }); }
  }

  // a card is up: get through it the way this player would
  async card(s) {
    const t = this.temper;
    // the Night 4 ending: skip it, then answer the ending card
    if (await this.target('.cine-pass')) { await this.adv(900); return this.tap('.cine-pass', { quiet: true, nodead: true }); }
    if (await this.target('#bt-on')) { await this.adv(900); return this.tap('#bt-on'); }
    if (await this.target('.mx-catch')) { await this.page.mouse.click(400, 200); return this.adv(2500); }
    if (await this.target('#o-rw')) { await this.adv(900); return this.tap(t === 'loser' && this.done.rw ? '#o-end' : (this.done.rw = true, '#o-rw')); }
    if (/reveal/.test(s.scene)) { await this.adv(2500); return this.tap('#rv-go'); }
    if (await this.target('.modal.res')) { await this.adv(1500); this.done.results = (this.done.results || 0) + 1; return (await this.tap('#o-next', { quiet: true })) || (await this.tap('#o-again', { quiet: true })) || this.tap('#o-see'); }
    if (await this.target('#lo-go')) { if (this.chance(0.6)) await this.tap('#lo button[data-t]:nth-child(' + (1 + Math.floor(this.R() * 9)) + ')', { quiet: true, nodead: true }); for (let k = 0; k < 9; k++) { if (!(await this.ev(() => document.getElementById('lo-go').disabled))) break; await this.tap('#lo button[data-t]:nth-child(' + (k + 1) + ')', { quiet: true, nodead: true }); } return this.tap('#lo-go'); }
    if (await this.target('#overlay .brb.pick')) { await this.adv(1100); const n = await this.ev(() => document.querySelectorAll('#overlay .brb.pick').length); const before = await this.state(); await this.tap('#overlay button[data-i="' + Math.floor(this.R() * n) + '"]', { quiet: true }); if (before.scene === 'modal.br') await this.pickEffect(); return; }
    for (const id of ['#un-keep', '#un-new', '#un-start', '#o-res', '#br-x', '#o-sback', '#sc-back', '#lg-back', '#ul-back', '#un-close', '#un-back', '#o-back']) if (await this.target(id)) return this.tap(id, { quiet: true });
    if (await this.target('#ns-play')) return this.tap('#ns-play');
    if (await this.target('.nc.next')) return this.tap('.nc.next', { nodead: true });
    await this.adv(1500);
    if ((await this.state()).scene === s.scene && !(await this.target('#overlay button'))) await this.flag('stuck', s.scene, 'card with nothing to press', 'no visible button', 'mismatch');
  }
  async pickEffect() {
    const r = await this.ev(() => { const G = App.G; return { held: (G.held || []).map((h) => h.id), free: G.freeTower, whet: G.whet, max: G.ab.max, bell: G.ab.bellCd }; });
    const last = r.held[r.held.length - 1];
    if (last === 'lampoil' && r.max !== 3) await this.flag('a chosen card does not take effect', 'washed ashore', 'Lamp oil', 'max charges ' + r.max);
  }

  async prep() {
    const t = this.temper, s = await this.state();
    const key = s.night + ':' + s.wave;
    if (this.done.prep === key) return;
    this.done.prep = key;
    if (t === 'spender') { // every shell at once, so the tip can never be afforded
      for (let k = 0; k < 8; k++) if (!(await this.build({ dear: this.chance(0.5) }))) break;
      for (let k = 0; k < 4; k++) { const can = await this.ev(() => App.G.towers.some((q) => { const c = LC.upgradeCost(App.G, q); return c !== null && c <= App.G.shells; })); if (!can) break; await this.upgrade(); }
      if (this.chance(0.3)) await this.move();
    } else if (t === 'hoarder') {
      if (!s.towers || (s.wave >= 2 && this.chance(0.45))) await this.build({ type: s.towers ? undefined : 'harpoon' });
      if (s.wave >= 3 && this.chance(0.4)) await this.upgrade();
      if (this.chance(0.3)) await this.poke();
      if (this.chance(0.3)) { await this.note('waits and does nothing'); await this.adv(11000); }
    } else if (t === 'contrarian') {
      const tip = await this.ev(() => document.getElementById('bubble').classList.contains('show') ? document.getElementById('bubble-t').textContent : '');
      if (s.wave === 0) { await this.startWave(); await this.build({ bad: this.chance(0.5) }); await this.build(); }
      if (/upgrade/i.test(tip)) { await this.sell(); await this.build(); await this.build(); }
      else if (s.wave) { if (this.chance(0.6)) await this.sell(); await this.build(); await this.build(); }
      if (this.chance(0.6)) await this.wrongTap();
      if (s.haul) await this.move();
      if (this.chance(0.5)) await this.upgrade();
      if (this.chance(0.4)) await this.poke();
      await this.build();
    } else if (t === 'wanderer') {
      await this.build(); await this.build({ dear: true });
      if (this.chance(0.4)) await this.upgrade();
      if (this.chance(0.75)) await this.wander();
      if (this.chance(0.5)) await this.move();
      await this.build();
    } else if (t === 'impatient') {
      if (s.wave === 0) await this.startWave();
      await this.build(); await this.build(); if (this.chance(0.5)) await this.upgrade();
      if (this.chance(0.5)) await this.poke();
    } else if (t === 'loser') {
      if (s.wave === 0 && s.night === 1) await this.build({ bad: true });
      else if (s.wave === 0) await this.build({ type: 'harpoon', bad: true });
      if (this.chance(0.4)) await this.wrongTap();
    }
  }
  async wave() {
    const t = this.temper;
    if (t === 'spender') { if (this.chance(0.5)) await this.burst(); if (this.chance(0.3)) await this.build(); }
    else if (t === 'hoarder') { if (this.chance(0.15)) await this.burst(); if (this.chance(0.15)) await this.select().then(() => this.adv(2500)).then(() => this.closePanels()); }
    else if (t === 'contrarian') { if (this.chance(0.2)) await this.wrongTap(); if (this.chance(0.2)) await this.sell(); if (this.chance(0.3)) await this.build(); if (this.chance(0.3)) await this.burst(); if (this.chance(0.2)) await this.poke(); }
    else if (t === 'wanderer') { if (this.chance(0.25)) await this.wander(); if (this.chance(0.3)) await this.burst(); if (this.chance(0.2)) await this.tap('#b-bell', { quiet: true }); }
    else if (t === 'impatient') { if (this.chance(0.7)) await this.startWave({ double: true }); if (this.chance(0.4)) await this.build(); if (this.chance(0.4)) await this.burst(), await this.burst(), await this.tap('#beamwrap'), await this.tap('#beamwrap'); if (this.chance(0.2)) await this.tap('#b-bell', { quiet: true, double: true }); }
    else if (t === 'loser') { if (this.chance(0.15)) await this.wrongTap(); }
  }

  // play: stop after `actions` turns, or when stop() says so
  async play(turns, stop) {
    let stall = 0, last = '';
    for (let k = 0; k < turns; k++) {
      const s = await this.state();
      if (stop && stop(s)) break;
      const sig = [s.scene, s.phase, s.wave, s.night, s.towers, s.lives, s.fog].join();
      stall = sig === last ? stall + 1 : 0; last = sig;
      if (stall === 25) { await this.flag('stuck', s.scene, 'the game stops moving', 'no change over 25 turns (phase ' + s.phase + ', wave ' + s.wave + ')'); break; }
      if (s.scene !== 'board') { await this.card(s); await this.adv(500); continue; }
      if (s.phase === 'prep') {
        await this.prep();
        if ((await this.state()).scene !== 'board') continue;
        const offer = await this.ev(() => !!App.G.offer);
        if (offer && this.chance(0.5)) { await this.closePanels(); await this.adv(2500); if ((await this.state()).scene !== 'board') continue; }
        await this.startWave({ double: this.temper === 'impatient' });
        await this.adv(700);
      } else if (s.phase === 'wave') {
        if (this.temper !== 'impatient' && (await this.ev(() => App.ui.speed)) === 1) await this.tap('#b-fast');
        await this.wave();
        await this.adv(2600);
      } else await this.adv(1500);
    }
  }
}

// a save that has won every night before n
function saveFor(n, extra) {
  const won = {}; for (let k = 1; k < n; k++) won[k] = 2;
  return Object.assign({ pearls: 400, upgrades: {}, perks: {}, tree: {}, tutorialDone: true, runs: 3, seen: {}, campaign: { won, log: { enemies: {}, towers: {} }, v: 1 }, v: 2 }, extra || {});
}
async function session(name, temper, seed, save, turns, start, size) {
  if (ONLY && !ONLY.split(',').includes(name)) return;
  const t0 = Date.now(), p = new Player(name, temper, seed, save, size);
  try {
    await p.open();
    if (start) await start(p);
    await p.play(turns, temper === 'loser' ? (s) => (p.done.results || 0) >= 2 : (s) => !save && s.night === 5);
  } catch (e) { errors.push(name + ': the tool itself failed: ' + e.message.split('\n')[0]); }
  try { await p.close(); } catch (e) { errors.push(name + ': ' + e.message.split('\n')[0]); }
  console.log('  ran ' + name + ' in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s, ' + p.acts + ' taps');
}
const node = (n) => async (p) => {
  await p.adv(800);
  for (let k = 0; k < 2 && (await p.state()).scene !== 'board'; k++) { if (await p.target('#ns-play')) { await p.tap('#ns-play'); break; } await p.tap('.nc[data-n="' + n + '"]', { quiet: true, nodead: true }); await p.adv(600); }
  await p.adv(2000);
};
const mapButton = (id, then) => async (p) => { await p.adv(800); await p.tap(id); await p.adv(1200); if (then) { await p.tap(then); await p.adv(2000); } };

// a sentence that brings up moving a tower, other than to say you can't
function asksForMove(text) { return text.split(/(?<=[.!?])\s+/).some((s) => /\bmov(e|es|ed|ing)\b/i.test(s) && !/\b(can't|cannot|can\u2019t)\b[^,.]{0,20}\bmov/i.test(s)); }

// ---------- self-test: each kind of rule must be able to fail ----------
async function selftest() {
  const p = new Player('selftest', 'hoarder', SEED, null);
  await p.open();
  const cases = [
    ['bad value on screen', `toast('You get NaN shells.')`],
    ['grammar', `toast('Only 1 waves to go.')`],
    ['speaks of a tower not available tonight', `toast('Mortars work best.')`],
    ['speaks of the bell before there is one', `toast('Now ring the bell.')`],
    ['asks for something that cannot be done', `G.shells=0; toast('Tap your tower to upgrade it.')`],
    ['tip about a tower the player no longer has', `G.towers.length=0; toast('An upgrade costs 60 shells.')`],
    ['quoted number is out of date', `toast('Nice! Your 999 shells left are enough for 7 more.')`],
    ['tide wording is wrong', `G.tide='low'; toast('High tide! Fog comes by sea.')`],
    ['line stays up after it stops being true', `G.phase='wave'; toast('The tide comes in after the next wave.')`],
    ['wave number is wrong', `document.getElementById('t-next').textContent='WAVE 9'`],
    ['an enabled-looking control does nothing', null, async () => { await p.ev(() => { const b = document.createElement('button'); b.id = 'fake'; b.textContent = 'Dead'; b.style.cssText = 'position:fixed;left:200px;top:100px;z-index:999;width:80px;height:40px'; document.body.appendChild(b); }); await p.tap('#fake'); await p.ev(() => document.getElementById('fake').remove()); }],
    ['price on the button is not the price paid', null, async () => { await p.ev(() => { const o = LC.towerCost; const pl = LC.place; LC.place = function (G) { const t = pl.apply(this, arguments); if (t) G.shells -= 7; return t; }; }); await p.ev(() => { App.G.phase = 'prep'; App.G.shells = 500; }); await p.build({ type: 'harpoon' }); }],
    ['same tip shown again', null, async () => { for (let k = 0; k < 2; k++) { await p.ev(() => { LCUI.hideBubble(); }); await p.adv(300); await p.ev(() => { document.getElementById('bubble-t').textContent = 'Hello there.'; document.getElementById('bubble').classList.add('show'); }); await p.adv(300); await p.ev(() => document.getElementById('bubble').classList.remove('show')); await p.adv(300); } }],
    ['there is no Night 0', `toast('Night 0 begins.')`],
    ['line stays up after the player can no longer do it', null, async () => { await p.ev(() => { const G = App.G; window.__keep = G.shells; G.shells = 999; G.st.upgrades = 0; const d = document.createElement('div'); d.className = 'pill'; d.textContent = 'Tap one of the glowing lights.'; document.getElementById('tops').appendChild(d); __watch(); G.shells = 0; __watch(); d.remove(); G.shells = __keep; }); }],
    ['a tap on a disabled button gives no answer', null, async () => { await p.ev(() => { const b = document.createElement('button'); b.id = 'fake'; b.textContent = 'Off'; b.disabled = true; b.style.cssText = 'position:fixed;left:200px;top:100px;z-index:999;width:80px;height:40px'; document.body.appendChild(b); }); await p.tap('#fake'); await p.ev(() => document.getElementById('fake').remove()); }],
    ['control is covered', null, async () => { await p.ev(() => { const d = document.createElement('div'); d.id = 'lid'; d.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:998'; document.body.appendChild(d); }); await p.tap('#b-pause'); await p.ev(() => document.getElementById('lid').remove()); }],
    ['a wrong tap gets no answer', null, async () => { await p.ev(() => { window.__lc = LCR.addFx; LCR.addFx = () => {}; window.__ut = LCUI.toast; LCUI.toast = () => {}; App.G.phase = 'prep'; document.getElementById('cv').addEventListener('pointerup', (e) => e.stopImmediatePropagation(), { capture: true, once: true }); }); await p.wrongTap(); await p.ev(() => { LCR.addFx = __lc; LCUI.toast = __ut; }); }],
    ['same message over and over', null, async () => { for (let k = 0; k < 6; k++) await p.ev(() => { const d = document.createElement('div'); d.className = 'pill'; d.textContent = 'Again.'; document.getElementById('tops').appendChild(d); __watch(); d.remove(); __watch(); }); }],
    ['stuck', null, async () => { const k = p.prep, w = p.startWave; p.prep = async () => {}; p.startWave = async () => {}; await p.play(30); p.prep = k; p.startWave = w; }],
    ['tells a player what they already did', `G.st.upgrades=1; G.shells=999; toast('Tap your tower to upgrade it.'); __watch(); G.st.upgrades=0`],
    ['quoted number is wrong', `toast('You get it. Only one fog left!'); G.enemies.push({ dead: false }, { dead: false }); __watch(); G.enemies.length=0`],
    ['says ready to build, but the player cannot pay', `G.shells=0; toast('Your new Harpoon is ready to build.')`],
    ['bell said to be ready or ringable, but it is recharging', `const b = G.ab.bellOK, c = G.ab.bell; G.ab.bellOK = true; G.ab.bell = 30; toast('Use a Burst or ring the bell.'); __watch(); G.ab.bellOK = b; G.ab.bell = c`],
    ['sell value on the button is not what is paid back', null, async () => { await p.ev(() => { App.G.phase = 'prep'; App.G.shells = 500; const sl = LC.sell; LC.sell = function (G) { const v = sl.apply(this, arguments); G.shells -= 3; return v; }; }); await p.build({ type: 'harpoon' }); await p.sell(); }],
    ['early-call bonus on screen is not what is paid', null, async () => { await p.ev(() => { const G = App.G; G.phase = 'prep'; G.wave = 1; G.countdownOn = true; G.countdown = 8; G.countdownHold = true; if (!G.towers.length) LC.place(G, 'harpoon', 8, 6); LCUI.hideBubble(); const sw = LC.startWave; LC.startWave = function (g) { const r = sw.apply(this, arguments); g.shells -= 5; LC.startWave = sw; return r; }; }); await p.adv(300); await p.startWave(); }],
    ['the tower panel covers a tip', null, async () => { await p.ev(() => { App.G.phase = 'prep'; App.G.shells = 500; LCUI.hideBubble(); if (!App.G.towers.length) LC.place(App.G, 'harpoon', 8, 6); }); await p.select(0); await p.ev(() => { document.getElementById('bubble-t').textContent = 'A tip under the panel.'; document.getElementById('bubble').classList.add('show'); const r = document.getElementById('tp').getBoundingClientRect(), b = document.getElementById('bubble'); b.style.cssText = 'position:fixed;visibility:visible;left:' + r.left + 'px;top:' + r.top + 'px'; __watch(); b.style.cssText = ''; b.classList.remove('show'); }); await p.closePanels(); }],
    ['tide countdown was wrong', null, async () => { await p.ev(() => { __watch(); const G = App.G; __mem.pred = { seed: G.seed, turns: G.tideTurns, after: 99 }; G.tideTurns++; }); }],
    ['promised moves do not arrive', null, async () => { await p.ev(() => { const G = App.G; G.phase = 'prep'; G.haul = 0; __mem.moveClaim = { perk: !!G.meta.netloftB, n: 2, text: 'You get 2 moves each time the tide turns.', night: G.night || 0, turns: G.tideTurns - 1 }; }); }]
  ];
  let bad = 0;
  const desc = 'The fog that started it all. It changes as it weakens, and the tide turns mid-fight.';
  for (const [s, want] of [[desc + " Burst its fog banks. Towers can't move by then, so build on grass as well as beach.", false], [desc + ' Be ready to move a tower when the tide turns.', true], [desc + " Towers can't hide, so move them to the grass.", true]]) if (asksForMove(s) !== want) { bad++; console.log('NOT PROVED  Old Fog move rule on: ' + s); }
  for (const [rule, js, fn] of cases) {
    await p.ev(() => { window.__found = {}; window.__new.length = 0; document.querySelectorAll('.pill').forEach((e) => e.remove()); });
    findings.length = 0;
    if (js) await p.ev((js) => { const G = App.G, keep = { shells: G.shells, tide: G.tide, phase: G.phase, towers: G.towers.slice() }; const toast = (t) => { const d = document.createElement('div'); d.className = 'pill'; d.textContent = t; document.getElementById('tops').appendChild(d); }; eval(js); __watch(); document.querySelectorAll('.pill').forEach((e) => e.remove()); G.shells = keep.shells; G.tide = keep.tide; G.phase = keep.phase; G.towers.length = 0; keep.towers.forEach((t) => G.towers.push(t)); }, js);
    else await fn();
    await p.ev(() => __watch()); await p.drain();
    const ok = findings.some((f) => f.rule === rule);
    if (!ok) bad++;
    console.log((ok ? 'FAILS as it should: ' : 'NOT CAUGHT:         ') + rule);
  }
  await p.ctx.close();
  return bad;
}

const t0 = Date.now();
browser = await playwright.chromium.launch();
if (argv.includes('--selftest')) { const bad = await selftest(); await browser.close(); console.log(bad ? bad + ' rules could not be made to fail' : 'self-test: every listed rule can fail'); process.exit(bad ? 1 : 0); }

const k = MINUTES / 2 * 1.8, T = (n) => Math.max(5, Math.round(n * k)), S = SEED * 1000;
// clean saves, Nights 1-4 without jumping
await session('spender-clean', 'spender', S + 1, null, T(34));
await session('contrarian-clean', 'contrarian', S + 2, null, T(30), null, [640, 360]);
await session('impatient-clean', 'impatient', S + 3, null, T(30));
await session('hoarder-clean', 'hoarder', S + 4, null, T(22), null, [960, 540]);
await session('loser-clean', 'loser', S + 5, null, T(30), null, [640, 360]);
// saves unlocked at a few points
await session('wanderer-n2', 'wanderer', S + 6, saveFor(2), T(16), node(2));
await session('wanderer-n6', 'wanderer', S + 7, saveFor(6, { upgrades: { netloft: 1 }, perks: { netloft: 'a' } }), T(16), node(6));
await session('contrarian-n5', 'contrarian', S + 8, saveFor(5), T(12), node(5), [640, 360]);
await session('spender-n8', 'spender', S + 9, saveFor(8), T(14), node(8));
await session('wanderer-n12', 'wanderer', S + 10, saveFor(12), T(12), node(12));
await session('contrarian-n17', 'contrarian', S + 11, saveFor(17), T(10), node(17));
await session('spender-n28', 'spender', S + 12, saveFor(28), T(10), node(28));
await session('impatient-storm', 'impatient', S + 13, saveFor(13), T(10), mapButton('#m-storm'));
await session('hoarder-endless', 'hoarder', S + 14, saveFor(10), T(10), mapButton('#m-endless'));
await session('wanderer-uncharted', 'wanderer', S + 15, saveFor(9), T(14), mapButton('#m-uncharted', '#un-new'), [640, 360]);
// the Old Fog turns the tide in the middle of the last wave: its wave and health are set directly (the only patched state in a
// run), everything after that is the game's own behaviour
await session('probe-oldfog', 'hoarder', S + 16, saveFor(12, { upgrades: { netloft: 1 }, perks: { netloft: 'b' } }), 0, async (p) => {
  await node(12)(p);
  for (let i = 0; i < 4 && (await p.state()).scene !== 'board'; i++) await p.card(await p.state());
  await p.build({ type: 'harpoon' });
  await p.ev(() => { const G = App.G; G.wave = G.total - 1; G.lives = 99; G.offer = null; });
  await p.ev(() => { __mem.pred = null; }); await p.startWave(); await p.ev(() => { __mem.pred = null; LCUI.hideBubble(); });
  for (let i = 0; i < 80; i++) { await p.adv(1000); const boss = await p.ev(() => { const e = App.G.enemies.find((q) => q.type === 'oldfog' && !q.dead); if (!e) return false; if (e.hp > e.maxhp * 0.49) e.hp = e.maxhp * 0.49; return true; }); if (boss) break; }
  await p.adv(3000);
  const r = await p.ev(() => ({ phase: App.G.phase, turns: App.G.tideTurns, can: LC.haulReady(App.G), wave: App.G.wave, total: App.G.total, desc: LC.ENEMY_DEFS.oldfog.desc }));
  await p.select(0);
  if (r.turns > 0 && !r.can && r.wave === r.total) {
    await p.closePanels(); await p.ev(() => LCUI.hideBubble());
    await p.tap('#b-pause'); await p.tap('#o-log'); await p.adv(600); await p.tap('.lc[data-i="oldfog"]', { quiet: true, nodead: true }); await p.adv(600);
    const line = await p.ev(() => [...document.querySelectorAll('.log-detail .td, .log-detail .tip')].map((e) => e.innerText).join(' '));
    // the tide turning mid-fight is true and fine to say; asking for a move then is not, since there is none
    if (!line) await p.flag('asks for something that cannot be done', 'Keeper\'s Log, Old Fog page', r.desc, 'the page could not be read');
    else if (asksForMove(line)) await p.flag('asks for something that cannot be done', 'Keeper\'s Log, Old Fog page', line, 'the tide turns during the last wave, where Move does not exist (only between waves, and there are none left)');
  }
});
// perks and washed-ashore cards, measured. Patched state: the tide-turn count (so Move shows) and which cards are on offer.
await session('probe-perks', 'hoarder', S + 17, saveFor(8, { upgrades: { lamp: 1, chapel: 1, netloft: 1 }, perks: { lamp: 'b', chapel: 'b', netloft: 'b' }, tree: { k_bell: 1 } }), 0, async (p) => {
  await node(8)(p);
  for (let i = 0; i < 4 && (await p.state()).scene !== 'board'; i++) await p.card(await p.state());
  await p.ev(() => { LCUI.hideBubble(); App.G.shells = 400; });
  await p.build({ type: 'harpoon' });
  const h = await p.ev(() => { const t = App.G.towers[0]; for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (LC.canPlace(App.G, 'lamppost', t.c + dc, t.r + dr).ok) return [t.c + dc, t.r + dr]; return null; });
  if (h) { await p.tile(...h); await p.tap('#ring .rb[data-type="lamppost"]'); await p.adv(500); await p.select(1); await p.adv(500); await p.closePanels(); }
  // Move two towers: use one move, switch the perk off and on again in the Village
  await p.ev(() => { App.G.tideTurns = 1; __mem.pred = null; LCUI.hideBubble(); });
  await p.move();
  const used = (await p.state()).haul;
  await p.tap('#b-pause'); await p.tap('#o-vil'); await p.adv(1500);
  await p.tap('.vs[data-spot="netloft"]', { quiet: true, nodead: true });
  await p.tap('.vc-perk[data-p="netloft:a"]'); await p.tap('.vc-perk[data-p="netloft:b"]');
  await p.tap('#o-back'); await p.adv(600); await p.tap('#o-res'); await p.adv(600);
  const now = (await p.state()).haul;
  if (now > used) await p.flag('moves refill by switching the perk off and on', 'Village (from the pause menu)', 'Move two towers each tide.', 'had ' + used + ' move left, switched perk away and back, now ' + now);
  // Bell metal, offered to a player whose bell is already faster than the card makes it
  const before = await p.ev(() => { const G = App.G; G.offer = { cards: [{ id: 'bellmetal', type: null }] }; return G.ab.bellCd; });
  await p.adv(1500);
  if ((await p.state()).scene === 'board') await p.startWave();
  await p.adv(800);
  await p.tap('#overlay button[data-i="0"]'); await p.adv(800);
  await p.tap('#b-bell', { quiet: true });
  const after = await p.ev(() => App.G.ab.bellCd), shown = await p.ev(() => document.getElementById('bellt').textContent);
  if (before - after !== 15) await p.flag('a chosen card does not do what it says', 'washed ashore card', 'Bell metal: Storm Bell recharges 15 seconds faster tonight', 'recharge was ' + before + ' s before the card and ' + after + ' s after (bell button reads ' + shown + '), with Light clapper and the Chapel owned');
});
await browser.close();

fs.writeFileSync(OUT + '/transcript.md', '# free play transcript, seed ' + SEED + '\n' + transcript.join('\n') + '\n');
const said = new Set(findings.filter((f) => !/^line stays up after the player/.test(f.rule)).map((f) => f.text));
const lines = findings.filter((f) => !(/^line stays up after the player/.test(f.rule) && said.has(f.text))).map((f) => (f.kind === 'misleading' ? 'MISLEADING ' : 'MISMATCH ') + '[' + f.rule + '] ' + f.where + ' says "' + f.text + '" | really: ' + f.truth + ' | ' + f.who + (f.also.size ? ' (+' + [...f.also].join(', ') + ')' : '') + ' | ' + f.state + ' | ' + f.shot);
for (const e of errors) lines.push('MISMATCH [page or tool error] ' + e);
fs.writeFileSync(OUT + '/findings.md', lines.join('\n') + '\n');
console.log(lines.join('\n'));
console.log(lines.length + ' findings, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s. Transcript: ' + OUT + '/transcript.md');
process.exit(lines.length ? 1 : 0);
