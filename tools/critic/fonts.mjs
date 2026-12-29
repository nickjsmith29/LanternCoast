// The game's two typefaces ship inside the page, so the download looks right with no internet and nobody's browser is
// asked to fetch anything from another company. Checked with every outside request blocked: both faces load and are
// really the ones drawn, and the page asked for nothing but itself (the play counter, if the build has one, aside).
//   node tools/critic/fonts.mjs URL_OF_A_BUILD        (demo-check runs it on the free and the paid build it is given)
import { createRequire } from 'module';

export async function fontProblems(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' });
  const origin = new URL(url).origin, asked = [];
  await ctx.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith(origin + '/') || /^(data|blob):/.test(u)) return route.continue(); asked.push(u); return route.abort(); });
  const page = await ctx.newPage(), out = [];
  page.on('request', (r) => { if (/\.(woff2?|ttf|otf)(\?|$)/.test(r.url())) out.push('fetched a font file: ' + r.url()); });
  await page.goto(url);
  await page.waitForFunction(() => window.App && window.App.G, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const got = await page.evaluate(async () => {
    await document.fonts.ready;
    const g = document.createElement('canvas').getContext('2d'), say = 'Lantern Coast 1234 \u2605\u2606';
    const wide = (f) => { g.font = f; return g.measureText(say).width; };
    const faces = [];
    for (const [weight, name] of [['500', 'Fredoka'], ['700', 'Fredoka'], ['600', 'Nunito'], ['800', 'Nunito']]) {
      const f = weight + ' 40px ' + name;
      await document.fonts.load(f);
      // check() is also true for a family the page never declared, so the widths must differ from two stand-ins too
      faces.push({ f, ok: document.fonts.check(f), drawn: wide(f + ', monospace') !== wide(weight + ' 40px monospace') && wide(f + ', serif') !== wide(weight + ' 40px serif'),
        declared: [...document.fonts].some((x) => x.family.replace(/["']/g, '') === name && x.status === 'loaded') });
    }
    return { faces, counter: (window.LC_CONFIG && window.LC_CONFIG.analyticsUrl) || '' };
  });
  for (const x of got.faces) if (!x.ok || !x.drawn || !x.declared) out.push(x.f + ' is not the font on screen with outside requests blocked (' + JSON.stringify(x) + ')');
  for (const u of asked) if (!got.counter || !u.startsWith(got.counter)) out.push('asked for something outside the page: ' + u.slice(0, 120));
  await ctx.close();
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('fonts.mjs')) {
  const require = createRequire(import.meta.url);
  let playwright;
  try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
  if (!process.argv[2]) { console.log('usage: node tools/critic/fonts.mjs URL'); process.exit(2); }
  const browser = await playwright.chromium.launch();
  const bad = await fontProblems(browser, process.argv[2]);
  await browser.close();
  bad.forEach((b) => console.log('FAIL ' + b));
  console.log(bad.length ? bad.length + ' font problems' : 'fonts: clean');
  process.exit(bad.length ? 1 : 0);
}
