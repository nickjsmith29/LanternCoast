// Build: node tools/build.mjs -> dist/lantern-coast.html (single self-contained file)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const assets = {};
for (const f of fs.readdirSync(path.join(root, 'assets')).filter((f) => f.endsWith('.svg')).sort()) {
  let svg = rd('assets/' + f)
    .replace(/<metadata[\s\S]*?<\/metadata>/g, '')
    .replace(/\s+xmlns:c2pa="[^"]*"/g, '')
    .trim();
  assets[f.replace(/\.svg$/, '')] = 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
}

let html = rd('index.html');
const css = rd('src/style.css');
html = html.replace(/<!--STYLE-->[\s\S]*?<!--\/STYLE-->/, () => '<style>\n' + css + '\n</style>');

const scriptSrcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
let inline = '<script>window.LC_ASSETS=' + JSON.stringify(assets) + ';</script>\n';
for (const s of scriptSrcs) inline += '<script>\n' + rd(s).replace(/<\/script/gi, '<\\/script') + '\n</script>\n';
html = html.replace(/<!--SCRIPTS-->[\s\S]*?<!--\/SCRIPTS-->/, () => inline);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/lantern-coast.html'), html);
console.log('dist/lantern-coast.html', (Buffer.byteLength(html) / 1024).toFixed(0) + ' KB,', Object.keys(assets).length, 'assets');
