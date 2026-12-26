// node tools/collector/test.mjs : runs the worker against a fake KV and checks the funnel numbers
import worker, { fold, funnel } from './worker.js';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const kv = new Map();
const env = { REPORT_KEY: 's3cret', PLAYS: {
  async get(k) { return kv.has(k) ? JSON.parse(kv.get(k)) : null; },
  async put(k, v) { kv.set(k, v); },
  async list({ prefix }) { return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } } };
const post = (id, ev, ed = 'demo/itch') => worker.fetch(new Request('https://x/collect', { method: 'POST', body: JSON.stringify({ id, s: 'abc', v: 'v', ed, ev }) }), env);
const ns = (n) => ({ e: 'night_start', p: { mode: 'night', night: n } }), ne = (n, won) => ({ e: 'night_end', p: { mode: 'night', night: n, won } });
await post('aaaaaaaaaaaa', [{ e: 'app_open' }, ns(1), ne(1, true), ns(2), ne(2, false)]);
await post('bbbbbbbbbbbb', [ns(1), ne(1, true), ns(2), ne(2, true), ns(3), ne(3, true), ns(4), ne(4, true), { e: 'paywall_seen', p: {} }, { e: 'buy_click' }]);
await post('cccccccccccc', [{ e: 'app_open' }]);
const rep = await (await worker.fetch(new Request('https://x/report?key=s3cret'), env)).json();
ok(rep.all.players === 3, '3 players');
ok(rep.all.startedNight1 === 2, '2 started Night 1');
ok(rep.all.wonNight[4] === 1 && rep.all.wonNight[1] === 2 && rep.all.wonNight[2] === 1, 'wins per night');
ok(rep.all.openedGate === 1 && rep.all.tappedBuy === 1 && rep.all.enteredCode === 0, 'gate and buy taps');
ok((await worker.fetch(new Request('https://x/report?key=wrong'), env)).status === 404, 'report needs the key');
ok((await post('zz', [])).status === 400, 'rejects a short id');
console.log(fail ? fail + ' FAILED' : 'all ok'); process.exit(fail ? 1 : 0);
