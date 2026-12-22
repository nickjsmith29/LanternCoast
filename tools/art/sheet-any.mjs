import { createRequire } from 'module'; const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); import fs from 'fs';
const [out, size, ...files] = process.argv.slice(2);
const html = '<body style="margin:0;background:#16224a;display:flex;flex-wrap:wrap;gap:8px;padding:8px;width:1000px;font:11px sans-serif;color:#cde">' + files.map(f => `<div style="text-align:center"><img src="data:image/svg+xml;base64,${fs.readFileSync(f).toString('base64')}" style="height:${size}px;background:#2a3a6a"><br>${f.split('/').pop().replace('.svg','')}</div>`).join('') + '</body>';
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1016, height: 200 } });
await p.setContent(html); await p.screenshot({ path: out, fullPage: true }); await b.close();
