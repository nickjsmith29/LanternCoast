// Renders the iOS app icon (1024, no transparency) and launch-screen logo into ios-app/ from the game art.
// Run: node tools/ios-assets.mjs   (only needed when the icon art changes; results are committed)
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const xc = path.join(root, 'ios-app/ios/App/App/Assets.xcassets');
const svg = (n) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(root, 'assets', n + '.svg')).toString('base64');
const light = svg('tower-lighthouse');
const BG = 'radial-gradient(circle at 50% 78%, #1d3a6b 0%, #0f1d3d 55%, #0A1226 100%)';
const glow = (s) => `<div style="position:absolute;left:50%;top:44%;width:${s * 0.9}px;height:${s * 0.9}px;transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(255,217,138,.55) 0%,rgba(255,217,138,0) 62%)"></div>`;
const img = (s, pad) => `<img src="${light}" style="position:absolute;left:${pad}px;top:${pad}px;width:${s - 2 * pad}px;height:${s - 2 * pad}px;object-fit:contain">`;
const jobs = [
  [`${xc}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, `<body style="margin:0;width:1024px;height:1024px;background:${BG};position:relative;overflow:hidden">${glow(1024)}${img(1024, 128)}</body>`, false],
  [`${xc}/Splash.imageset/splash-logo.png`, 768, `<body style="margin:0;width:768px;height:768px;background:transparent;position:relative">${glow(768)}${img(768, 60)}</body>`, true],
];
const browser = await playwright.chromium.launch();
for (const [file, size, html, transparent] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(html); await page.waitForTimeout(150);
  await page.screenshot({ path: file, omitBackground: transparent });
  await page.close();
}
await browser.close();
console.log('ios icon + launch logo written');
