// Lints the player-facing strings in src/*.js for glued words, double spaces and repeated words, and for characters
// the two shipped typefaces (the @font-face rules in style.css) don't carry: those would fall back to a system font.
//   node tools/critic/text-check.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
let bad = 0;
const report = (f, line, why, s) => { bad++; console.log(f + ':' + line + '  ' + why + '  ' + JSON.stringify(s.length > 90 ? s.slice(0, 90) + '...' : s)); };
for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.js'))) {
  fs.readFileSync(path.join(root, f), 'utf8').split('\n').forEach((ln, i) => {
    const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g;
    let m;
    while ((m = re.exec(ln))) {
      const s = (m[1] != null ? m[1] : m[2]).replace(/\\'/g, "'");
      if (!/[a-z]{3,} [a-z]{2,}/i.test(s) || /^[#.\w-]+$/.test(s) || /[{};]/.test(s) && !/<b>|<span/.test(s)) continue; // only sentences
      if (/class=|viewBox|data-|aria-|style=|<button|<svg|<radialGradient|<clipPath|<linearGradient|id=/.test(s)) continue; // markup, not sentences
      const text = s.replace(/<[^>]*>/g, ' ');
      if (/\w[.!?,][A-Za-z]{2}/.test(text.replace(/\b\w+\.\w{2,4}\b/g, ''))) report(f, i + 1, 'no space after punctuation', s);
      if (/ {2,}/.test(s.trim())) report(f, i + 1, 'double space', s);
      const rep = s.includes('<') ? null : /\b([A-Za-z]{2,})\s+\1\b/i.exec(text); if (rep && !/^(had|that)$/i.test(rep[1])) report(f, i + 1, 'repeated word "' + rep[1] + '"', s);
      if (/<\/(b|i|em|span)>[A-Za-z]/.test(s) && !/^(<p>)?<b>[^<]+<\/b>/.test(s)) // a speaker name at the start (Pip) is a styled label, not a glued word
         report(f, i + 1, 'word glued to a closing tag (add a space)', s);
      if (/\b[a-z]{3,}[A-Z][a-z]{2,}\b/.test(text) && !/\b(iPhone|iOS|iPad|itch|LC[A-Z]|[a-z]+Tide|[a-z]+Fog|Lantern[a-z]*)\b/.test(text)) report(f, i + 1, 'glued words (lower then Capital)', s);
    }
  });
}
const ranges = [...fs.readFileSync(path.join(root, 'style.css'), 'utf8').matchAll(/unicode-range:([^;}]+)/g)].flatMap((m) => m[1].split(',').map((r) => r.trim().replace(/^U\+/i, '').split('-').map((h) => parseInt(h, 16))));
if (!ranges.length) report('style.css', 0, 'no unicode-range found', '');
const ENTITY = { times: 0xd7, lsaquo: 0x2039, rsaquo: 0x203a, middot: 0xb7, hellip: 0x2026, rarr: 0x2192, larr: 0x2190, minus: 0x2212 };
const carried = (c) => c < 128 || c >= 0x1f000 || c === 0x2b1b || ranges.some(([a, b]) => c >= a && c <= (b || a)); // emoji (the share text) come from the system
for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.js'))) {
  fs.readFileSync(path.join(root, f), 'utf8').split('\n').forEach((ln, i) => {
    for (const m of ln.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) {
      const s = (m[1] != null ? m[1] : m[2]).replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&(\w+);/g, (x, n) => (ENTITY[n] ? String.fromCharCode(ENTITY[n]) : x)).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
      for (const ch of s) if (!carried(ch.codePointAt(0))) report(f, i + 1, 'character U+' + ch.codePointAt(0).toString(16).toUpperCase() + ' is in neither shipped font', s);
    }
  });
}
console.log(bad ? bad + ' possible problems' : 'text check: clean');
process.exit(bad ? 1 : 0);
