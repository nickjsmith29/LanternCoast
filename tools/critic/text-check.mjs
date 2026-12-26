// Lints the player-facing strings in src/*.js for glued words, double spaces and repeated words.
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
console.log(bad ? bad + ' possible problems' : 'text check: clean');
process.exit(bad ? 1 : 0);
