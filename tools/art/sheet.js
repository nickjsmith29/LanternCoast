const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const A=path.resolve(__dirname,'../../assets');
const towers=['tower-harpoon','tower-bell','tower-lamppost','tower-foghorn','tower-tidemill','tower-kelp','tower-crabpot'];
const en=['enemy-wisp','enemy-puff','enemy-drifter','enemy-shellback'];
const uri=n=>'data:image/svg+xml;base64,'+fs.readFileSync(`${A}/${n}.svg`).toString('base64');
const row=(l,s,w)=>`<div class=r><b>${l}</b>`+l.split(',').length&&''+``;
let h='<body style="margin:0;background:#1b2440;color:#aab;font:12px sans-serif;padding:10px">';
for(const [sz,tw,ew] of [[1,128,96],[.5,64,48],[.375,48,36]]){
 h+=`<div style="display:flex;gap:8px;align-items:flex-end;margin:6px 0">`;
 for(const n of towers)h+=`<img src="${uri(n)}" width=${tw} height=${tw}>`;
 h+='<span style="width:10px"></span>';
 for(const n of en)h+=`<img src="${uri(n)}" width=${ew} height=${ew}>`;
 h+='</div>';
}
// on tile backgrounds at game size
const tile=n=>uri(n);
h+='<div style="display:flex;gap:0;margin-top:8px">';
for(const [t,n] of [['tile-grass','tower-lamppost'],['tile-grass','tower-foghorn'],['tile-sand','tower-tidemill'],['tile-path','tower-kelp'],['tile-shallow-water','tower-crabpot'],['tile-shallow-water','tower-bell'],['tile-path','enemy-drifter'],['tile-path','enemy-shellback']])
 h+=`<div style="position:relative;width:64px;height:64px"><img src="${uri(t)}" style="position:absolute;left:0;top:0" width=64><img src="${uri(n)}" style="position:absolute;left:${n.startsWith('enemy')?8:0}px;top:${n.startsWith('enemy')?8:0}px" width=${n.startsWith('enemy')?48:64}></div>`;
h+='</div>';
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1400,height:560}});await p.setContent(h);await p.waitForTimeout(300);
await p.screenshot({path:path.join(__dirname,'campaign-sheet.png'),fullPage:true});await b.close()})();
