// Does every sound play, and can it be heard on a phone? Each sound in src/audio.js is rendered offline in Chromium, as it is
// and through a 450 Hz two-stage high-pass (a rough stand-in for a phone's speaker), with the noise seeded so runs agree.
//   node tools/critic/sound-check.mjs [--wav DIR]     --wav also writes DIR/levels.txt and the six low sounds as two .wav files
// Fails when a sound is silent, clips alone or in the worst mixes, is lost on a phone speaker, when warnings, shots and taps
// come out of the phone in the wrong order, when repeated leaks pile up, or when the names the game plays and the names
// audio.js knows differ. It reads the source, so it needs no build and no server. It cannot say whether a sound is pleasant.
// Exit 0 clean, 1 findings, 2 could not run.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wi = process.argv.indexOf('--wav'), WAV = wi > 0 ? process.argv[wi + 1] : null;
let fails = 0;
const fail = (where, what) => { fails++; console.log('FAIL [' + where + '] ' + what); };

const src = fs.readFileSync(path.join(root, 'src/audio.js'), 'utf8');
const body = src.slice(src.indexOf('A.play = function'));
const names = [...body.matchAll(/case '([\w-]+)':/g)].map((m) => m[1]);

// ---------- the names the game plays ----------
// Literal names are read from every LCA.play(...). Calls that build the name are listed here with where their names come
// from, so a new kind of call fails until this check is taught it.
const UNPLAYED = ['flash', 'overheat', 'stormbell']; // in audio.js and nothing plays them today; take one off when it is used or removed
const used = new Map(), add = (n, f) => used.set(n, f);
const DYNAMIC = {
  'ui.js|e.type': () => [...read('sim.js').matchAll(/k: 'shoot', type: '([\w-]+)'/g)].map((m) => m[1]),
  'mapscene.js|q[1], q[2]': () => [...read('mapscene.js').matchAll(/\[\d+, '([\w-]+)'(?:, \d+)?\]/g)].map((m) => m[1]),
  'village.js|CUES[a.cue][1]': () => [...(/var CUES = \[(.*)\];/.exec(read('village.js')) || ['', ''])[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1])
};
function read(f) { return fs.readFileSync(path.join(root, 'src', f), 'utf8'); }
for (const f of fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.js') && f !== 'audio.js')) {
  const s = read(f);
  for (let i = s.indexOf('LCA.play('); i >= 0; i = s.indexOf('LCA.play(', i + 1)) {
    let j = i + 9, depth = 1; while (j < s.length && depth) { if (s[j] === '(') depth++; if (s[j] === ')') depth--; j++; }
    const arg = s.slice(i + 9, j - 1), lit = /^'([\w-]+)'$/.exec(arg), either = /\? '([\w-]+)' : '([\w-]+)'$/.exec(arg), known = DYNAMIC[f + '|' + arg];
    if (lit) add(lit[1], f); else if (either) { add(either[1], f); add(either[2], f); }
    else if (known) { const got = known(); if (!got.length) fail('names', 'no sound names found for LCA.play(' + arg + ') in ' + f); got.forEach((n) => add(n, f)); }
    else fail('names', f + ' plays a sound this check cannot name: LCA.play(' + arg + ')');
  }
}
for (const [n, f] of used) if (!names.includes(n)) fail('names', f + ' plays "' + n + '", which audio.js does not have');
for (const n of names) if (!used.has(n) && !UNPLAYED.includes(n)) fail('names', 'audio.js has "' + n + '", which nothing plays');
for (const n of UNPLAYED) if (used.has(n) || !names.includes(n)) fail('names', '"' + n + '" is listed as unplayed and no longer is: take it off UNPLAYED');

// ---------- the sounds ----------
const SHOTS = ['harpoon', 'net', 'mortar', 'burst', 'kill', 'crab', 'crack', 'snare', 'mill', 'horn']; // the busy battle's ordinary ones
const WARN = ['leak', 'boss', 'deep'];
const MIXES = {
  'busy battle': ['harpoon', 'net', 'mortar', 'burst', 'bell', 'kill', 'horn', 'crab', 'crack', 'snare', 'mill', 'leak', 'lburst'],
  'bad moment': ['kill', 'burst', 'boss', 'leak', 'douse', 'deep', 'stormbell', 'harpoon', 'mortar', 'bell'],
  'night won': ['win', 'reveal', 'clear', 'combo']
};
const SHOW = ['leak', 'mortar', 'boss', 'deep', 'burst', 'douse'];
let browser, got;
try {
  browser = await playwright.chromium.launch();
  const page = await browser.newPage();
  got = await page.evaluate(async ([src, names, mixes, show, wav]) => {
    const RATE = 44100, SECS = 5;
    let cur = null;
    window.AudioContext = window.webkitAudioContext = function () { return cur; };
    const offline = () => { const c = new OfflineAudioContext(1, RATE * SECS, RATE); Object.defineProperty(c, 'state', { get: () => 'running' }); c.resume = () => Promise.resolve(); return c; };
    const render = async (plays, music) => {
      let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      cur = offline(); delete window.LCA; (0, eval)(src);
      LCA.musicOn = !!music;
      LCA.unlock(); plays.forEach((n) => LCA.play(n));
      const buf = await cur.startRendering(); LCA.setMusic(false);
      return buf;
    };
    const phone = async (raw) => {
      const c = new OfflineAudioContext(1, RATE * SECS, RATE), s = c.createBufferSource(); s.buffer = raw;
      let node = s;
      for (let i = 0; i < 2; i++) { const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 450; node.connect(h); node = h; }
      node.connect(c.destination); s.start(); return c.startRendering();
    };
    const level = (buf) => { // peak, and the loudest 50 ms in dB
      const d = buf.getChannelData(0), w = RATE / 20; let pk = 0, mx = 0;
      for (let i = 0; i < d.length; i += w) { let s = 0; for (let j = i; j < i + w && j < d.length; j++) { s += d[j] * d[j]; pk = Math.max(pk, Math.abs(d[j])); } mx = Math.max(mx, Math.sqrt(s / w)); }
      return { peak: pk, db: 20 * Math.log10(mx || 1e-9) };
    };
    const both = async (plays, music) => { const raw = await render(plays, music), ph = await phone(raw); return { full: level(raw), phone: level(ph), raw, ph }; };
    const out = { one: {}, mix: {}, wav: {} };
    const strip = (r) => ({ full: r.full, phone: r.phone });
    const kept = {};
    for (const n of names) { const r = await both([n]); out.one[n] = strip(r); kept[n] = r; }
    out.music = strip(await both([], true));
    for (const k in mixes) out.mix[k] = strip(await both(mixes[k], false));
    for (const k in mixes) out.mix[k + ', with music'] = strip(await both(mixes[k], true));
    out.pile = strip(await both(['leak', 'leak', 'leak', 'leak', 'leak'], false));
    if (wav) for (const which of ['raw', 'ph']) { // one after another, a second apart
      const all = [];
      for (const n of show) { const d = kept[n][which].getChannelData(0); let end = d.length; while (end > 0 && Math.abs(d[end - 1]) < 5e-4) end--; for (let i = 0; i < end; i++) all.push(Math.max(-32767, Math.min(32767, Math.round(d[i] * 32767)))); for (let i = 0; i < RATE; i++) all.push(0); }
      out.wav[which] = all;
    }
    return out;
  }, [src, names, MIXES, SHOW, !!WAV]);
} catch (e) { console.log('could not run: ' + e.message.split('\n')[0]); process.exit(2); }
await browser.close();

const f1 = (x) => x.toFixed(1).padStart(6);
const table = ['sound        peak   full dB  phone dB', ...[...names].sort((a, b) => got.one[b].phone.db - got.one[a].phone.db).map((n) => n.padEnd(12) + got.one[n].full.peak.toFixed(2) + '   ' + f1(got.one[n].full.db) + '   ' + f1(got.one[n].phone.db)),
  'calm music  ' + got.music.full.peak.toFixed(2) + '   ' + f1(got.music.full.db) + '   ' + f1(got.music.phone.db),
  ...Object.entries(got.mix).map(([k, m]) => 'mix: ' + k + '  peak ' + m.full.peak.toFixed(2))];
console.log(table.join('\n'));
if (WAV) {
  fs.mkdirSync(WAV, { recursive: true });
  fs.writeFileSync(path.join(WAV, 'levels.txt'), table.join('\n') + '\n');
  for (const [which, file] of [['raw', 'after.wav'], ['ph', 'after-phone.wav']]) {
    const d = got.wav[which], b = Buffer.alloc(44 + d.length * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + d.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(d.length * 2, 40);
    d.forEach((v, i) => b.writeInt16LE(v, 44 + i * 2));
    fs.writeFileSync(path.join(WAV, file), b);
  }
}

// ---------- what must hold ----------
const ph = (n) => got.one[n] ? got.one[n].phone.db : -999;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
const db = (x) => x.toFixed(1) + ' dB';
for (const n of names) {
  const o = got.one[n];
  if (o.full.db < -55) fail(n, 'is silent (' + db(o.full.db) + ')');
  else if (o.phone.db < -48) fail(n, 'cannot be heard on a phone speaker (' + db(o.phone.db) + ' through the phone filter)');
  if (o.full.peak >= 0.8) fail(n, 'clips or nearly: peak ' + o.full.peak.toFixed(2));
  if (o.full.db > -19) fail(n, 'is louder than any sound here should be (' + db(o.full.db) + ')');
}
for (const [k, m] of Object.entries(got.mix)) if (m.full.peak >= 0.8) fail('mix: ' + k, 'peak ' + m.full.peak.toFixed(2) + ', over 0.8');
const shots = SHOTS.filter((n) => got.one[n]), music = got.music.phone.db;
const loudShot = Math.max(...shots.map(ph));
const atLeast = (n, min, why) => { if (ph(n) < min) fail(n, 'is lost on a phone speaker: ' + db(ph(n)) + ' through the phone filter, ' + why + ' (' + db(min) + ')'); };
atLeast('leak', Math.max(-28, loudShot + 3), 'a life lost must stand clearly above the ordinary shots');
for (const n of ['boss', 'deep']) atLeast(n, music + 2.5, 'must be noticed over the calm music');
for (const n of ['mortar', 'burst']) atLeast(n, -38, 'must sit with the other towers');
atLeast('douse', -34, 'a tower going dark must be noticed');
for (const n of ['mx-sail', 'mx-slide']) atLeast(n, -39, 'the map should be heard moving');
const mShot = median(shots.map(ph)), loWarn = Math.min(...WARN.map(ph));
if (loWarn < mShot + 3) fail('order', 'on a phone a warning (' + db(loWarn) + ') is not above the usual shot (' + db(mShot) + ')');
if (mShot < ph('tap') + 1) fail('order', 'on a phone the usual shot (' + db(mShot) + ') is not above a button tap (' + db(ph('tap')) + ')');
if (got.pile.full.peak > got.one.leak.full.peak * 1.1) fail('leak', 'five leaks at once pile up: peak ' + got.pile.full.peak.toFixed(2) + ' against ' + got.one.leak.full.peak.toFixed(2) + ' for one');

console.log((fails ? fails + ' sound problems' : 'sound check: clean') + ' (' + names.length + ' sounds)');
process.exit(fails ? 1 : 0);
