// Make unlock codes for the free version (LC_EDITION=demo builds).
//   LC_CODE_SALT=secret node tools/make-codes.mjs 20      -> prints 20 codes
//   LC_CODE_SALT=secret node tools/make-codes.mjs --check LANT-XXXX-XXXX-XXXX
// The salt must be the one the demo was built with. Keep it private: anyone with it can make codes.
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const salt = process.env.LC_CODE_SALT;
if (!salt) { console.error('Set LC_CODE_SALT to the salt the demo was built with.'); process.exit(1); }
const ctx = { LC_CONFIG: { edition: 'demo', salt } }; ctx.window = ctx;
vm.runInNewContext(fs.readFileSync(path.join(root, 'src/edition.js'), 'utf8'), ctx);
const E = ctx.LCE;
const args = process.argv.slice(2);
if (args[0] === '--check') { console.log(JSON.stringify(E.check ? E.check(args[1], salt) : null)); process.exit(0); }
const n = Math.max(1, parseInt(args[0] || '10', 10));
const seen = new Set();
while (seen.size < n) seen.add(E.make(salt));
console.log([...seen].join('\n'));
