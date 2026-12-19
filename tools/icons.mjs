// Renders the PWA icons, favicon and share image into pwa/ from the game art. Run: node tools/icons.mjs
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'pwa');
fs.mkdirSync(out, { recursive: true });
const svg = (n) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(root, 'assets', n + '.svg')).toString('base64');
const light = svg('tower-lighthouse');
const BG = 'radial-gradient(circle at 50% 78%, #1d3a6b 0%, #0f1d3d 55%, #0A1226 100%)';

// icon: lighthouse on a night-sea square. `pad` leaves the maskable safe zone (centre 80%).
const iconHtml = (size, pad, round) => `<body style="margin:0;width:${size}px;height:${size}px;background:${BG};${round ? 'border-radius:' + size * 0.22 + 'px;' : ''}overflow:hidden;position:relative">
<div style="position:absolute;left:50%;top:44%;width:${size * 0.9}px;height:${size * 0.9}px;transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(255,217,138,.55) 0%,rgba(255,217,138,0) 62%)"></div>
<img src="${light}" style="position:absolute;left:${pad}px;top:${pad}px;width:${size - 2 * pad}px;height:${size - 2 * pad}px;object-fit:contain"></body>`;
const ogHtml = `<body style="margin:0;width:1200px;height:630px;background:${BG};position:relative;overflow:hidden;font-family:'Fredoka','Nunito','DejaVu Sans',Arial,sans-serif">
<div style="position:absolute;left:760px;top:120px;width:560px;height:560px;background:radial-gradient(circle,rgba(255,217,138,.5) 0%,rgba(255,217,138,0) 65%)"></div>
<img src="${light}" style="position:absolute;left:780px;top:40px;width:420px;height:560px;object-fit:contain">
<div style="position:absolute;left:70px;top:150px;color:#ffd98a;font-weight:700;font-size:110px;line-height:1;text-shadow:0 5px 0 #0A1226">Lantern<br>Coast</div>
<div style="position:absolute;left:74px;top:400px;color:#dbe6ff;font-weight:700;font-size:38px;line-height:1.3;width:640px">Steer the lighthouse beam.<br>Keep the harbor lit.</div>
<div style="position:absolute;left:74px;top:520px;color:#9fb3e6;font-weight:700;font-size:28px">A cozy tower defense game</div></body>`;

const jobs = [
  ['icon-192.png', 192, iconHtml(192, 24, false)],
  ['icon-512.png', 512, iconHtml(512, 64, false)],
  ['icon-maskable-512.png', 512, iconHtml(512, 100, false)], // art inside the 80% safe zone, full-bleed background
  ['apple-touch-icon.png', 180, iconHtml(180, 22, false)], // iOS rounds it itself
  ['favicon-32.png', 32, iconHtml(32, 2, false)],
  ['favicon-64.png', 64, iconHtml(64, 5, false)],
];
const browser = await playwright.chromium.launch();
for (const [name, size, html] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(html); await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(out, name), omitBackground: false });
  await page.close();
}
const pg = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await pg.setContent(ogHtml); await pg.waitForTimeout(200);
await pg.screenshot({ path: path.join(out, 'share.png') });
await browser.close();
console.log('wrote', fs.readdirSync(out).join(', '));
