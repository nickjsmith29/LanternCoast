// Renders the iOS app icon (1024, no transparency) and launch-screen logo into ios-app/ from the game art.
// Run: node tools/ios-assets.mjs   (only needed when the icon art changes; results are committed)
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { BG, lighthouse } from './icon-art.mjs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = createRequire('/opt/node-tools/node_modules/')('playwright'); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const xc = path.join(root, 'ios-app/ios/App/App/Assets.xcassets');
const jobs = [
  [`${xc}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, `<body style="margin:0;width:1024px;height:1024px;background:${BG};position:relative;overflow:hidden">${lighthouse(1024, 0.82, 0.03)}</body>`, false],
  [`${xc}/Splash.imageset/splash-logo.png`, 768, `<body style="margin:0;width:768px;height:768px;background:transparent;position:relative;overflow:hidden">${lighthouse(768, 0.74, 0.02)}</body>`, true],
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
