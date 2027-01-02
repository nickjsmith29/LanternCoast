// Checks every player-facing promise against what the game rules really do. No browser.
//   node tools/critic/claims-check.mjs            all claims
//   node tools/critic/claims-check.mjs --list     every extracted text and the test (or reason) registered for it
//   LC_SRC=/some/copy/of/src node tools/critic/claims-check.mjs     run against a scratch copy (to prove a check can fail)
// Exit 1 on any mismatch, misleading line, unverified (new or reworded) claim or stale register entry.
// Texts come from the live sim data (every string in the tower, fog, village, Keeper, card, rule, lens and night
// definitions) and from the string literals of ui.js, screens.js, village.js, gate.js and story.js.
// Not covered: the Uncharted Coast's own cards (uncharted.js, uncharted-ui.js), index.html, pictures and drawing.
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { makeTests, REGISTER, KNOWN } from './claims.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.LC_SRC ? path.resolve(process.env.LC_SRC) : path.join(here, '..', '..', 'src');
const require = createRequire(import.meta.url);
const LC = require(path.join(SRC, 'sim.js'));
const Story = require(path.join(SRC, 'story.js'));
const srcText = {};
for (const f of ['ui', 'screens', 'village', 'gate', 'story', 'edition']) srcText[f] = fs.readFileSync(path.join(SRC, f + '.js'), 'utf8');

// ---------- the game's own UI text functions, lifted from the source so the real code is what gets measured ----------
function lift(file, start) {
  const lines = srcText[file].split('\n');
  const i = lines.findIndex((l) => l.startsWith('  ' + start));
  if (i < 0) throw new Error('claims-check: "' + start + '" is gone from ' + file + '.js, update the tool');
  if (/\}\s*(\/\/.*)?$/.test(lines[i])) return lines[i];
  let j = i + 1; while (j < lines.length && !/^ {2}\};?$/.test(lines[j])) j++;
  return lines.slice(i, j + 1).join('\n');
}
const grab = (file, re) => { const m = re.exec(srcText[file]); if (!m) throw new Error('claims-check: ' + re + ' no longer matches ' + file + '.js, update the tool'); return m[1]; };
const box = { LC, track() {}, runMode: () => 'night', towerCounts: () => ({}), rewardInfo: null, App: {}, LCS: { data: {}, save() {}, nightDrop() {} }, LCA: { play() {} }, Camp: { won: () => 1 }, UI: {}, cur: {}, refresh() {} };
vm.createContext(box);
vm.runInContext(fs.readFileSync(path.join(SRC, 'keep.js'), 'utf8'), box); box.Keep = box.LCKeep; // pay() drops the kept night: the real Keep
vm.runInContext([
  ...['function num(', 'function tiles(', 'function secs(', 'function pct(', 'function wetRate(', 'function lampBoost(', 'function netSlow(', 'function tstats(', 'function panelLine(', 'function onBeach(', 'function tideBanner(', 'function nextDesc(', 'function choiceText(', 'function starCost(', 'function listOr(', 'function fogAdvice(', 'function needMore(', 'function reasonMsg(', 'function nopeTap(', 'UI.applyPerksLive = ', 'UI.meta = ', 'var LOADOUT', 'var FOG_COUNTER', 'function picksTonight('].map((s) => lift('ui', s)),
  lift('screens', 'var NUM = '), lift('screens', 'function tideLine('), lift('village', 'function respec('), lift('village', 'function refundable('), lift('ui', 'function pay('), lift('screens', 'function wonLine(')
].join('\n'), box);
const ui = {
  tstats: box.tstats, choiceText: box.choiceText, starCost: box.starCost, nextDesc: box.nextDesc, fogAdvice: box.fogAdvice, tideLine: box.tideLine, panelText: box.panelLine, banner: box.tideBanner,
  // the pill a tap there would raise
  nopeSays: (G, c, r) => { let said = ''; Object.assign(box, { lastNope: -1e9, performance, LCR: { addFx() {} }, canPay: () => true }); box.App.G = G; box.App.ui = {}; box.UI.toast = (t) => { said = t; }; box.nopeTap({ c, r, tx: c + 0.5, ty: r + 0.5 }); return said; },
  picksTonight: box.picksTonight, LOADOUT: box.LOADOUT, FOG_COUNTER: box.FOG_COUNTER,
  reasonMsg: (G, res, type) => { box.App.G = G; return box.reasonMsg(res, type); },
  applyPerksLive: (G, d) => { box.App.G = G; G.meta = Object.assign({}, G.meta); box.LCS.data = d; box.UI.applyPerksLive(); },
  respec: (d) => { box.LCS.data = d; box.respec(); return d; },
  refundable: (d) => box.refundable(d),
  pay: (G, r, d) => { box.LCS.data = d; box.Camp = { won: () => 0 }; box.pay(G, r); return d; },
  payWon: (G, r, d) => { box.LCS.data = d; box.Camp = { won: () => 1 }; box.pay(G, r); return d; },
  wonLine: (rw, name) => { box.rewardInfo = () => ({ name }); return box.wonLine(rw); }
};
const win = { LC_CONFIG: { edition: 'demo' } }; vm.runInNewContext(srcText.edition, { window: win, globalThis: win });
const LCE = win.LCE;

// ---------- extraction ----------
function literals(src) {
  const out = []; let i = 0, line = 1, prev = ''; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); line += src.slice(i, e + 2).split('\n').length - 1; i = e + 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1, v = '';
      while (src[j] !== c) { if (src[j] === '\\') { const x = src[j + 1]; if (x === 'u') { v += String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16)); j += 6; continue; } v += x === 'n' ? '\n' : x; j += 2; } else v += src[j++]; }
      out.push({ v, line }); i = j + 1; prev = 'a'; continue;
    }
    if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) { let j = i + 1, cls = false; while (j < n) { if (src[j] === '\\') j += 2; else { if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; } } i = j + 1; prev = 'a'; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (/[A-Za-z_$0-9]/.test(c)) { let j = i; while (j < n && /[A-Za-z_$0-9]/.test(src[j])) j++; prev = /^(return|typeof|case)$/.test(src.slice(i, j)) ? '(' : 'a'; i = j; continue; }
    prev = c; i++;
  }
  return out;
}
// the readable pieces of a literal: tags stripped, labels kept, code left out
function texts(v) {
  const out = []; const re = /\b(?:aria-label|title|placeholder|alt)="([^"]*)"/g; let m;
  while ((m = re.exec(v))) out.push(m[1]);
  let t = v.replace(/<(svg|path|circle)\b.*$/s, ' ');
  if (/^[^<]*">/.test(t) || /^[^<>]*"[^<>]*>/.test(t)) t = t.replace(/^[^>]*>/, '');
  t = t.replace(/<[^>]*>/g, '\u0001').replace(/<[a-z!\/][^>]*$/i, '');
  out.push(...t.split('\u0001'));
  return out.filter((s) => /[A-Za-z]{2,}[’'.,:!?]*[ \u00a0\n]+["“(+]?[A-Za-z0-9]{1,}|\d[\d.]*%? [A-Za-z]{2,}|[A-Za-z]{2,} \d/.test(s) && !/rgba?\(|\dpx|sans-serif|translate|^M\d| - \d|=|^\s*[.#\[]|\{|;\s*[a-z-]+:|^[a-z-]+:|^use strict$/.test(s));
}
const found = new Map(); // key -> { key, text, where }
const add = (scope, text, where) => { const k = scope + '\u0000' + text; if (!found.has(k)) found.set(k, { scope, text, where }); };
const walk = (o, p) => {
  if (typeof o === 'string') { const leaf = p.split('.').pop(); if (p.startsWith('NIGHTS') ? ['name', 'sub', 'counter'].includes(leaf) : o.includes(' ') && leaf !== 'name') add('sim:' + p, o, 'sim.js ' + p); return; }
  if (o && typeof o === 'object') for (const k of Object.keys(o)) if (!(p.startsWith('NIGHTS') && (k === 'waves' || k === 'towers'))) walk(o[k], p + '.' + k);
};
for (const d of ['TOWER_DEFS', 'ENEMY_DEFS', 'UPGRADES', 'KEEPER_TREE', 'FLOTSAM', 'RULES', 'LENS', 'NIGHTS']) walk(LC[d], d);
for (let n = 1; n < LC.NIGHTS.length; n++) add('sim:challenge.' + n, LC.challengeText(n), 'sim.js challengeText(' + n + ')');
for (const f of ['ui', 'screens', 'village', 'gate', 'story']) for (const l of literals(srcText[f])) for (const t of texts(l.v)) add(f, t, f + '.js:' + l.line);

// ---------- check ----------
const t0 = Date.now();
const T = makeTests({ LC, Story, ui, LCE, srcText });
let fails = 0;
const q = (s) => JSON.stringify(s);
const used = new Set();
const wanted = new Map(); // test name -> where its texts are
for (const c of found.values()) {
  const reg = (REGISTER[c.scope] || {})[c.text];
  if (reg === undefined) { fails++; console.log('UNVERIFIED claim | ' + c.where + ' | ' + q(c.text) + ' | no test was written for this text'); continue; }
  used.add(c.scope + '\u0000' + c.text);
  if (process.argv.includes('--list')) console.log(c.where + ' | ' + q(c.text) + ' | ' + reg);
  if (/^(flavour|unchecked):/.test(reg)) continue;
  for (const name of reg.split(' ')) { if (!T[name]) { fails++; console.log('BROKEN register | ' + c.where + ' | no test called ' + name); continue; } if (!wanted.has(name)) wanted.set(name, []); wanted.get(name).push(c.where); }
}
for (const scope of Object.keys(REGISTER)) for (const text of Object.keys(REGISTER[scope])) if (!used.has(scope + '\u0000' + text)) { fails++; console.log('STALE register | ' + scope + ' | ' + q(text) + ' | this text is gone or reworded'); }
const seen = new Set(); let known = 0;
for (const name of wanted.keys()) {
  const at = [...new Set(wanted.get(name))];
  const report = (kind, where, says, really) => {
    const line = where + ' | says ' + q(String(says)) + ' | really: ' + really + ' | ' + at.slice(0, 3).join(', ') + (at.length > 3 ? ' +' + (at.length - 3) : '') + ' [' + name + ']';
    if (seen.has(line)) return; seen.add(line);
    const k = KNOWN.find((x) => line.includes(x.match));
    if (k) { known++; console.log('KNOWN (' + k.reason + ') | ' + line); return; }
    fails++; console.log((kind === 'mismatch' ? 'MISMATCH | ' : 'MISLEADING | ') + line);
  };
  try { T[name](report); } catch (e) { fails++; console.log('TEST ERROR | ' + name + ' | ' + e.stack.split('\n').slice(0, 3).join(' ')); }
}
const by = (re) => [...found.values()].filter((c) => re.test((REGISTER[c.scope] || {})[c.text] || '')).length;
console.log(found.size + ' texts, ' + (found.size - by(/^(flavour|unchecked):/)) + ' tied to tests (' + wanted.size + ' tests), ' + by(/^flavour:/) + ' flavour or labels, ' + by(/^unchecked:/) + ' unchecked, ' + known + ' known, ' + fails + ' failures, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
process.exitCode = fails ? 1 : 0; // not process.exit: that cuts off piped output
