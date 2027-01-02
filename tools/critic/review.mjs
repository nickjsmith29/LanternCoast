// One command for the review: builds, serves, runs the review tools one after another, one summary, one exit code.
//   node tools/critic/review.mjs --preship BASE [--port 8144] [--out DIR]   only what the diff against BASE touches, every new
//                                                                          or changed player-facing line to read aloud, the questions
//   node tools/critic/review.mjs --daily [--port 8144] [--out DIR]         every tool, then the quick fault drill
//   --seed N  free-play's seed. Without it --preship plays seed 1, so that runs compare, and --daily a new one each day.
//   --dry     show what would run          --no-base   skip comparing with BASE (preship reports every finding as it stands)
// Preship also runs the failing tools on a copy of BASE, so the summary separates findings this change ADDED from old ones.
// Exit 0 clean, 1 findings (preship: new findings), 2 a tool could not run.
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn, execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const BASE = opt('preship', null), DAILY = argv.includes('--daily'), PORT = +opt('port', 8144);
if (!!BASE === DAILY) { console.log('usage: node tools/critic/review.mjs --preship BASE | --daily  [--port N] [--out DIR] [--dry]'); process.exit(2); }
const OUT = path.resolve(opt('out', fs.mkdtempSync(path.join(os.tmpdir(), 'lc-review-'))));
fs.mkdirSync(OUT, { recursive: true });
const SALT = 'test-salt';
// free-play's random player: the daily run takes a new seed from today's date, the same all day, so that it meets new paths
const today = new Date(), SEED = +opt('seed', DAILY ? Math.floor(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 864e5) : 1);
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });

// ---------- every tool: [arguments, needs a browser] ----------
const TOOLS = {
  text: () => ['text-check.mjs'], claims: () => ['claims-check.mjs'], 'claims-uncharted': () => ['claims-uncharted.mjs', '--port', String(PORT + 1)], gift: () => ['gift-check.mjs'], sound: () => ['sound-check.mjs'], balance: () => ['balance-check.mjs'],
  perk: (u) => ['perk-check.mjs', u], 'first-time': (u, o) => ['first-time.mjs', u, o], 'free-play': (u, o) => ['free-play.mjs', u, o, '--seed', String(SEED)], shown: (u, o) => ['shown-check.mjs', u, o],
  price: (u) => ['price-check.mjs', u], tips: (u, o) => ['tip-check.mjs', u, o],
  pattern: (u, o) => ['pattern-check.mjs', u, o], entry: (u, o) => ['entry-check.mjs', u, o],
  state: (u, o, only) => ['state-check.mjs', u, ...(only ? ['--only', only] : [])], layout: (u, o) => ['layout-check.mjs', u, o],
  soak: (u) => ['soak-check.mjs', u], // a long session in one page: nothing piles up
  demo: (u, o) => ['demo-check.mjs', u.replace(/[^/]*$/, 'demo/lantern-coast.html'), o, '--full', u.replace(/[^/]*$/, 'paid/lantern-coast.html'), '--salt', SALT], // the free itch.io edition
  tour: (u, o) => ['tour.mjs', '--url', u, '--out', o, '--w', '640', '--h', '360']
};
// the daily run's second engine: a few minutes of the checks above in WebKit, which is what an iPhone's Safari is built on
// (WebKitGTK here, with a mouse: see webkit.mjs for what that leaves out). Exit 2, never a pass, when it is not installed.
const WEBKIT = {
  'webkit-layout': (u, o) => ['webkit.mjs', 'tools/critic/layout-check.mjs', u, o, '--sizes', '640x360,852x393', '--screens', 'battle,battle with a tip and a message,tower panel harpoon,build ring,washed ashore,tower pick,pause menu,settings,map,village,log,victory,defeat'],
  'webkit-entry': (u, o) => ['webkit.mjs', 'tools/critic/entry-check.mjs', u, o],
  'webkit-state': (u) => ['webkit.mjs', 'tools/critic/state-check.mjs', u, '--only', 'keyboard,pause']
};
// only in the daily run: a few of free-play's players with the page translated by the browser (under a minute)
const DAILY_ONLY = {
  'free-play-translated': (u, o) => ['free-play.mjs', u, o, '--seed', String(SEED), '--translated', '--only', 'contrarian-clean,wanderer-n2,wanderer-uncharted']
};
// which tools a changed file calls for; a file not listed here calls for all of them
const STATE_ALL = 'tips,rewards,reload,kept,oldsave,settings,sound,double,buttons,pause,tab,rotate,keyboard,motion,offline,capstone,balance';
const MAP = [
  [/^src\/sim\.js$/, ['claims', 'gift', 'balance', 'perk', 'first-time', 'free-play', 'shown', 'demo', 'price', 'tips'], 'tips,rewards,double,pause,capstone,balance'],
  [/^src\/ui\.js$/, ['text', 'claims', 'first-time', 'free-play', 'shown', 'layout', 'perk', 'entry', 'demo', 'price', 'tips'], STATE_ALL.replace(',balance,', ',')],
  [/^src\/(screens|village|gate)\.js$/, ['text', 'claims', 'perk', 'layout', 'shown', 'free-play', 'demo', 'price', 'tips'], 'rewards,reload,double,buttons,pause,motion'],
  [/^src\/(story|edition)\.js$/, ['text', 'claims', 'layout', 'demo'], ''],
  [/^tools\/itch-pack\.mjs$/, ['claims', 'demo'], ''],
  [/^src\/(render|gl|terrain)\.js$/, ['shown', 'pattern', 'first-time'], 'motion,rotate'],
  [/^src\/mapscene\.js$/, ['layout'], 'motion,buttons'],
  [/^src\/(style\.css)$|^index\.html$/, ['layout', 'first-time', 'entry', 'demo', 'tips'], 'buttons,keyboard,motion,rotate'],
  [/^src\/audio\.js$/, ['sound'], 'sound,settings,tab'],
  [/^src\/(main|hold)\.js$/, ['entry'], 'reload,kept,oldsave,settings,pause,tab,rotate,offline'],
  [/^src\/(store|analytics|keep)\.js$/, [], 'reload,kept,oldsave,settings,pause,tab,rotate,offline'],
  [/^src\/uncharted.*\.js$/, ['text', 'claims-uncharted', 'balance', 'free-play', 'shown', 'price', 'tips'], 'buttons'],
  [/^(tools\/critic\/|docs\/)|\.md$/, [], '']
];

let changed = [], names = [], stateOnly = null;
if (BASE) {
  changed = [...new Set([...git('diff', '--name-only', BASE, '--').split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')])].filter(Boolean);
  const set = new Set(), sec = new Set();
  for (const f of changed) {
    const m = MAP.find(([re]) => re.test(f));
    if (!m) { if (/^(src|assets|pwa|tools\/(build|sw))/.test(f)) { Object.keys(TOOLS).forEach((t) => set.add(t)); STATE_ALL.split(',').forEach((s) => sec.add(s)); } continue; }
    m[1].forEach((t) => set.add(t)); m[2].split(',').filter(Boolean).forEach((s) => sec.add(s));
  }
  if (changed.some((f) => /^src\//.test(f))) set.add('text');
  if (sec.size) { set.add('state'); stateOnly = [...sec].join(','); }
  names = Object.keys(TOOLS).filter((t) => set.has(t) && t !== 'tour');
} else names = [...Object.keys(TOOLS), ...Object.keys(DAILY_ONLY), ...Object.keys(WEBKIT)];

// ---------- what a person has to read and answer ----------
function readAloud() {
  const diff = git('diff', '-U0', BASE, '--', 'src', 'index.html');
  const lines = []; let file = '', n = 0;
  for (const l of diff.split('\n')) {
    let m;
    if ((m = /^\+\+\+ b\/(.*)/.exec(l))) { file = m[1]; continue; }
    if ((m = /^@@ [^+]*\+(\d+)/.exec(l))) { n = +m[1]; continue; }
    if (l[0] !== '+') continue;
    const at = file + ':' + n++;
    if (/\.css$/.test(file) || /^\+\s*(\/\/|\*|\/\*)/.test(l)) continue;
    const re = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
    const said = [];
    while ((m = re.exec(l.slice(1).replace(/\/\/ .*$/, '')))) {
      const s = (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'").replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      if (/[A-Za-z]{2,}[.,!?:']* [A-Za-z0-9]/.test(s) && !/rgba?\(|\dpx|=|\{|^[.#]/.test(s)) said.push(s);
    }
    if (file === 'index.html' && !said.length) { const t = l.slice(1).replace(/<[^>]*>/g, ' ').trim(); if (/^[A-Z][a-z]+ [a-z]/.test(t)) said.push(t); }
    for (const s of said) lines.push(at + '  "' + s + '"');
  }
  return lines;
}
const QUESTIONS = [
  'What does each new line SAY, and did you watch the game DO it (every night, mode and perk it can show in)?',
  'Who cannot use it: smallest screen, notch, muted, reduced motion, keyboard, a first-timer who skipped the tip?',
  'What if it is done twice, late, never, or in the other order? After a reload? With the app in the background?',
  'What does it look like on the last night, with every perk, the longest name and the biggest number?',
  'Is anything now worth less than the thing next to it (price, reward, upgrade)?',
  'What could be wrong here that no check would see? Write it down and make it a check or a planted fault.'
];

console.log(BASE ? 'PRE-SHIP against ' + BASE + ': ' + changed.length + ' changed files' : 'DAILY REVIEW');
if (BASE) {
  console.log('  ' + changed.slice(0, 20).join(', ') + (changed.length > 20 ? ' ...' : ''));
  const said = readAloud();
  console.log('\nREAD ALOUD, each against what the game really does (' + said.length + ' new or changed lines):\n' + (said.length ? said.map((s) => '  ' + s).join('\n') : '  none'));
}
console.log('\nTools: ' + (names.join(', ') || 'none') + (stateOnly ? ' (state: ' + stateOnly + ')' : '') + (DAILY ? ', then fault drill --quick' : ''));
if (names.includes('free-play')) console.log('free-play seed ' + SEED + (opt('seed') ? '' : DAILY ? " (today's; --seed " + SEED + ' plays it again)' : ' (fixed, so that runs compare)'));
if (argv.includes('--dry')) process.exit(0);

// ---------- run ----------
const sh = (cmd, args, cwd, env, limit = 900000) => new Promise((res) => {
  const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env } }); let out = '';
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
  let hard = 0;
  const t = setTimeout(() => { out += '\nTIMEOUT'; p.kill('SIGTERM'); hard = setTimeout(() => p.kill('SIGKILL'), 5000); }, limit); // SIGTERM first: webkit.mjs ends the browsers it started
  p.on('close', (code) => { clearTimeout(t); clearTimeout(hard); res({ code, out }); });
});
async function server(dir, port) {
  const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' };
  const s = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; fs.readFile(path.join(dir, path.normalize(p)), (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise((res, rej) => { s.once('error', rej); s.listen(port, '127.0.0.1', res); });
  return s;
}
const build = async (dir) => {
  const to = OUT + '/build-' + (dir === root ? 'new' : 'base'), demo = names.includes('demo');
  // for demo-check: the free edition and the paid download, as itch-pack.mjs builds them, beside the web build
  const all = [[to, {}], ...(demo ? [[to + '/demo', { LC_EDITION: 'demo', LC_TARGET: 'itch', LC_CODE_SALT: SALT, LC_BUY_URL: 'https://example.itch.io/full' }], [to + '/paid', { LC_EDITION: 'full', LC_TARGET: 'itch' }]] : [])];
  for (const [out, env] of all) { const r = await sh(process.execPath, ['tools/build.mjs'], dir, { LC_EDITION: '', ...env, LC_OUT: out }); if (r.code) { console.log('BUILD FAILED\n' + r.out); process.exit(2); } }
};
const FINDING = /^(FAIL|MISLEADING|MISMATCH|UNVERIFIED|STALE|BROKEN|TEST ERROR|Night \d+:|[\w-]+\.js:\d+ )|\| says:/;
const norm = (l) => l.replace(/\s*\{[^}]*\.png\}/g, '').replace(/ \(\d+ s\)/g, '').replace(/(\.js):\d+/g, '$1');
async function run(dir, url, name, tag) {
  const args = (TOOLS[name] || DAILY_ONLY[name] || WEBKIT[name])(url + 'lantern-coast.html', OUT + '/' + tag + '-' + name, stateOnly);
  args[0] = 'tools/critic/' + args[0];
  const s = Date.now(), r = await sh(process.execPath, args, dir, name === 'webkit-entry' ? { LC_WK_JOBS: '1' } : {}, name === 'state' ? 2400000 : undefined); // its timed checks need the machine to themselves
  fs.writeFileSync(OUT + '/' + tag + '-' + name + '.log', r.out);
  const lines = r.out.split('\n').filter((l) => FINDING.test(l));
  const broke = /\nTIMEOUT/.test(r.out) || (r.code !== 0 && r.code !== 1) || (r.code === 1 && !lines.length);
  return { code: r.code, lines, broke, secs: Math.round((Date.now() - s) / 1000) };
}

const t0 = Date.now(), results = {};
// the fault drill's snippets must still fit the source: seconds to check, and a change that moves one is how it breaks
const fit = await sh(process.execPath, ['tools/critic/fault-drill.mjs', '--check'], root);
console.log('\n== fault drill snippets: ' + fit.out.trim());
await build(root);
let srv = await server(OUT + '/build-new', PORT);
const url = 'http://127.0.0.1:' + PORT + '/';
for (const n of names) {
  const r = (results[n] = await run(root, url, n, 'new'));
  console.log('\n== ' + n + ': ' + (r.broke ? 'DID NOT RUN' : r.lines.length ? r.lines.length + ' findings' : 'clean') + ' (' + r.secs + ' s)');
}
srv.closeAllConnections(); srv.close();

// which of them are new with this change: run the same tools on BASE
const failing = names.filter((n) => results[n].lines.length && !results[n].broke && n !== 'tour');
if (BASE && failing.length && !argv.includes('--no-base')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-base-'));
  execFileSync('sh', ['-c', 'git archive ' + JSON.stringify(BASE) + ' | tar -x -C ' + JSON.stringify(dir)], { cwd: root });
  for (const d of ['tools/critic', 'tools/playtest']) { fs.rmSync(dir + '/' + d, { recursive: true, force: true }); fs.cpSync(root + '/' + d, dir + '/' + d, { recursive: true }); } // today's checks, yesterday's game
  await build(dir);
  srv = await server(OUT + '/build-base', PORT);
  for (const n of failing) { const b = await run(dir, url, n, 'base'); if (b.broke) { console.log('(' + n + ' does not run on ' + BASE + ': all its findings are counted as new)'); continue; } const old = new Set(b.lines.map(norm)); results[n].fresh = results[n].lines.filter((l) => !old.has(norm(l))); }
  srv.closeAllConnections(); srv.close();
  fs.rmSync(dir, { recursive: true, force: true });
}

let drill = null;
if (DAILY) {
  console.log('\n== fault drill (quick)');
  drill = await sh(process.execPath, ['tools/critic/fault-drill.mjs', '--quick'], root);
  fs.writeFileSync(OUT + '/drill.log', drill.out); console.log(drill.out.trim());
}

console.log('\n================ SUMMARY ================');
let findings = 0, broken = 0;
if (fit.code) { broken++; console.log('BROKEN  fault drill snippets: fix them in tools/critic/fault-drill.mjs before shipping\n' + fit.out.trim()); }
for (const n of names) {
  const r = results[n], shown = r.fresh || r.lines;
  if (r.broke) { broken++; console.log('BROKEN  ' + n + '  (see ' + OUT + '/new-' + n + '.log)'); continue; }
  findings += shown.length;
  console.log((shown.length ? 'FAIL    ' : 'ok      ') + n + (r.fresh ? '  ' + shown.length + ' new, ' + (r.lines.length - shown.length) + ' already on ' + BASE : shown.length ? '  ' + shown.length : ''));
  for (const l of shown.slice(0, 15)) console.log('          ' + l.slice(0, 220));
  if (shown.length > 15) console.log('          ... ' + (shown.length - 15) + ' more in ' + OUT + '/new-' + n + '.log');
}
if (drill) { if (drill.code === 2) broken++; else if (drill.code === 1) findings++; console.log((drill.code === 0 ? 'ok      ' : drill.code === 1 ? 'HOLE    ' : 'BROKEN  ') + 'fault drill' + (drill.code === 1 ? ': fix the review before anything else' : '')); }
if (BASE) console.log('\nNow look and play (docs/review-playbook.md), and answer:\n' + QUESTIONS.map((q) => '  - ' + q).join('\n'));
else console.log('\nPictures to LOOK at: ' + OUT + '/new-tour, ' + OUT + '/new-first-time\nBefore you finish: what could be wrong that no check here would see? Make one answer a check or a planted fault today.');
console.log('\nLogs: ' + OUT + '   ' + Math.round((Date.now() - t0) / 60000) + ' min');
process.exit(broken ? 2 : findings ? 1 : 0);
