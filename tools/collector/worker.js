// Lantern Coast play counter: a tiny Cloudflare Worker with one KV namespace (bound as PLAYS) and one secret (REPORT_KEY).
// The game POSTs batches of anonymous events here (LC_ANALYTICS_URL=https://<your-worker>/collect).
// Nothing but the first and last time seen and a few counters is stored per anonymous install id; no IP address, no cookies.
// GET /report?key=<REPORT_KEY> returns the funnel as JSON. See docs/itch-release.md for the setup steps.
const MAX_BODY = 20000;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };

// fold one batch into an install's record (pure, so tools/collector/test.mjs can run it)
export function fold(rec, batch, now) {
  rec = rec || { first: now, n: {}, won: {}, started: {} };
  rec.last = now;
  rec.ed = String(batch.ed || '').slice(0, 20) || rec.ed || '';
  rec.sessions = rec.sessions || {};
  if (batch.s) rec.sessions[String(batch.s).slice(0, 16)] = 1;
  for (const ev of Array.isArray(batch.ev) ? batch.ev.slice(0, 100) : []) {
    const e = String(ev && ev.e || '').slice(0, 24), p = (ev && ev.p) || {};
    if (!e) continue;
    rec.n[e] = (rec.n[e] || 0) + 1;
    if (e === 'night_start' && p.mode === 'night') rec.started[p.night] = 1;
    if (e === 'night_end' && p.mode === 'night' && p.won) rec.won[p.night] = 1;
    if (e === 'uncharted_start') rec.uncharted = 1;
    if (e === 'paywall_seen') rec.gate = 1;
    if (e === 'buy_click') rec.buy = 1;
    if (e === 'purchase') rec.bought = 1;
  }
  return rec;
}

export function funnel(recs) {
  const f = { players: recs.length, startedNight1: 0, wonNight: { 1: 0, 2: 0, 3: 0, 4: 0 }, openedGate: 0, tappedBuy: 0, enteredCode: 0, playedUncharted: 0, cameBack: 0 };
  for (const r of recs) {
    if (r.started && r.started[1]) f.startedNight1++;
    for (const n of [1, 2, 3, 4]) if (r.won && r.won[n]) f.wonNight[n]++;
    if (r.gate) f.openedGate++;
    if (r.buy) f.tappedBuy++;
    if (r.bought) f.enteredCode++;
    if (r.uncharted) f.playedUncharted++;
    if (r.last - r.first > 20 * 3600 * 1000) f.cameBack++; // played again more than a day later
  }
  return f;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (url.pathname === '/collect' && req.method === 'POST') {
      const text = (await req.text()).slice(0, MAX_BODY);
      let b; try { b = JSON.parse(text); } catch (e) { return new Response('bad', { status: 400, headers: CORS }); }
      const id = String(b.id || '').replace(/[^0-9a-f]/g, '').slice(0, 32);
      if (id.length < 12) return new Response('bad', { status: 400, headers: CORS });
      const key = 'i:' + id, old = await env.PLAYS.get(key, 'json');
      await env.PLAYS.put(key, JSON.stringify(fold(old, b, Date.now())), { expirationTtl: 60 * 60 * 24 * 120 });
      return new Response('ok', { headers: CORS });
    }
    if (url.pathname === '/report' && env.REPORT_KEY && url.searchParams.get('key') === env.REPORT_KEY) {
      const recs = []; let cursor;
      do {
        const page = await env.PLAYS.list({ prefix: 'i:', cursor });
        for (const k of page.keys) { const r = await env.PLAYS.get(k.name, 'json'); if (r) recs.push(r); }
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor && recs.length < 20000);
      const by = {}; for (const r of recs) (by[r.ed || '?'] = by[r.ed || '?'] || []).push(r);
      const out = { all: funnel(recs), byEdition: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, funnel(v)])) };
      return new Response(JSON.stringify(out, null, 2), { headers: { ...CORS, 'Content-Type': 'application/json' } });
    }
    return new Response('Lantern Coast play counter', { status: 404, headers: CORS });
  }
};
