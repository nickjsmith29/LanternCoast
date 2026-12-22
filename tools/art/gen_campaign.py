import os, sys
OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","assets")
A={}
def svg(w,h,defs,body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><defs>{defs}</defs>{body}</svg>\n'
def lg(id_,stops,x1=0,y1=0,x2=0,y2=1):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a is not None else '') + '/>' for o,c,*r in stops for a in [r[0] if r else None])
    return f'<linearGradient id="{id_}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{s}</linearGradient>'
def rg(id_,stops,cx=.5,cy=.5,r=.5,fx=None,fy=None):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a is not None else '') + '/>' for o,c,*r_ in stops for a in [r_[0] if r_ else None])
    f=f' fx="{fx}" fy="{fy}"' if fx is not None else ''
    return f'<radialGradient id="{id_}" cx="{cx}" cy="{cy}" r="{r}"{f}>{s}</radialGradient>'
BLUR='<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter><filter id="blur1" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.2"/></filter>'
def shadow(cx,cy,rx,ry,o=.45): return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#0B1530" opacity="{o}" filter="url(#blur)"/>'
L='stroke-linejoin="round" stroke-linecap="round"'
def ln(c,w=3): return f'stroke="{c}" stroke-width="{w}" {L}'
# ======== stone cylinder base shared by towers (128 canvas) ========
def stone_base(cy=92, rx=40, h=18):
    top=cy-h
    return (shadow(64,cy+12,rx+6,11) +
     f'<path d="M{64-rx} {top} V{cy} A{rx} {rx*0.35} 0 0 0 {64+rx} {cy} V{top}Z" fill="url(#stoneF)" {ln("#2A3150")}/>' +
     ''.join(f'<path d="M{64-rx+6+i*16} {top+4+(i%2)*2} v{h-6}" stroke="#4A5274" stroke-width="2" opacity=".7"/>' for i in range(5)) +
     f'<path d="M{64-rx+2} {top+h/2+3} Q64 {top+h/2+3+rx*0.35} {64+rx-2} {top+h/2+3}" fill="none" stroke="#4A5274" stroke-width="2" opacity=".7"/>' +
     f'<ellipse cx="64" cy="{top}" rx="{rx}" ry="{rx*0.35}" fill="url(#stoneT)" {ln("#2A3150")}/>' +
     f'<path d="M{64-rx+8} {top-3} A{rx-8} {rx*0.35-4} 0 0 1 {64+rx-14} {top-8}" fill="none" stroke="#E3E8F5" stroke-width="2.5" opacity=".55"/>')
STONE = lg('stoneF',[(0,'#9AA2C2'),(.55,'#767E9F'),(1,'#5A6284')],0,0,1,0) + lg('stoneT',[(0,'#C6CCE2'),(1,'#9AA2C2')],0,0,1,1)
WOOD = lg('wood',[(0,'#D79B62'),(.5,'#B57843'),(1,'#7E4D2A')],0,0,1,1) + lg('woodV',[(0,'#C88A55'),(1,'#8A5530')],0,0,0,1)
BRASS = lg('brass',[(0,'#FFE7A3'),(.45,'#F2B648'),(1,'#A8691E')],0,0,1,1)
STEEL = lg('steel',[(0,'#FFFFFF'),(.5,'#C9D3E6'),(1,'#7D8AA8')],0,0,1,0)
LAMP = rg('lampG',[(0,'#FFF6D6'),(.4,'#FFD98A'),(1,'#FFB547')]) + rg('halo',[(0,'#FFD98A',.75),(1,'#FFD98A',0)])
def lantern(x,y,s=1):
    return (f'<circle cx="{x}" cy="{y}" r="{16*s}" fill="url(#halo)"/>'
     f'<rect x="{x-6*s}" y="{y-7*s}" width="{12*s}" height="{14*s}" rx="{3*s}" fill="url(#lampG)" {ln("#5B3A14",2)}/>'
     f'<path d="M{x-8*s} {y-7*s} L{x} {y-13*s} L{x+8*s} {y-7*s}Z" fill="url(#brass)" {ln("#5B3A14",2)}/>'
     f'<rect x="{x-7*s}" y="{y+6*s}" width="{14*s}" height="{3*s}" rx="1" fill="url(#brass)" {ln("#5B3A14",1.5)}/>'
     f'<rect x="{x-3*s}" y="{y-4*s}" width="{2.5*s}" height="{7*s}" rx="1" fill="#fff" opacity=".8"/>')
# ======== Campaign additions (helpers above copied from tools/gen_v2.py) ========
def eyes(x1,x2,y,r=6,pupil='#1A1240'):
    return ''.join(f'<ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r*1.15}" fill="#fff" {ln("#2A1E5C",2)}/><ellipse cx="{x+1}" cy="{y+1.5}" rx="{r*.62}" ry="{r*.75}" fill="{pupil}"/><circle cx="{x-1.5}" cy="{y-2}" r="{r*.3}" fill="#fff"/>' for x in (x1,x2))
IRON = lg('iron',[(0,'#5A6488'),(.5,'#3A4466'),(1,'#222B48')],0,0,1,0)
SAND = lg('sandT',[(0,'#F4DDA6'),(1,'#D8B072')],0,0,1,1) + lg('sandF',[(0,'#D8B072'),(1,'#A8834A')],0,0,1,0)
GREEN = lg('kelp',[(0,'#9BE08A'),(.5,'#4FAE5E'),(1,'#25703F')],0,0,1,1)
BUOYS = lg('buoyR',[(0,'#FF9C80'),(.5,'#E8553A'),(1,'#9E2E1C')],0,0,1,0)+lg('buoyW',[(0,'#FFFFFF'),(.5,'#F3E6CC'),(1,'#BFA982')],0,0,1,0)
RIPPLE = rg('ripple',[(0,'#BDEBFF',0),(.75,'#BDEBFF',.35),(1,'#BDEBFF',0)])
def buoy(x,y,s=1):
    return (f'<ellipse cx="{x}" cy="{y}" rx="{9*s}" ry="{10*s}" fill="url(#buoyR)" {ln("#5A160C",2)}/>'
     f'<path d="M{x-8.5*s} {y} Q{x} {y+5*s} {x+8.5*s} {y} L{x+8*s} {y+3*s} Q{x} {y+9*s} {x-8*s} {y+3*s}Z" fill="url(#buoyW)"/>'
     f'<path d="M{x-5*s} {y-6*s} Q{x-6*s} {y-2*s} {x-5*s} {y}" stroke="#FFC9B8" stroke-width="2" fill="none" opacity=".85" {L}/>'
     f'<circle cx="{x}" cy="{y-10*s}" r="{2.5*s}" fill="url(#brass)" {ln("#5B3A14",1.5)}/>')
# ---- Lamp Post: tall iron post + bracket, big lantern, glow ring on ground
A['tower-lamppost']=svg(128,128, BLUR+STONE+BRASS+IRON+LAMP+rg('ring',[(0,'#FFD98A',0),(.8,'#FFD98A',.22),(1,'#FFD98A',0)]),
 f'<ellipse cx="64" cy="94" rx="60" ry="22" fill="url(#ring)"/>'
 f'<ellipse cx="64" cy="94" rx="52" ry="16" fill="none" stroke="#FFD98A" stroke-width="1.8" stroke-dasharray="3 5" opacity=".55"/>'+
 stone_base(94,32,14) +
 f'<path d="M50 80 Q56 78 56 66 H72 Q72 78 78 80 Q64 86 50 80Z" fill="url(#iron)" {ln("#141A30")}/>'
 f'<rect x="58" y="34" width="12" height="38" rx="3" fill="url(#iron)" {ln("#141A30")}/>'
 f'<path d="M61 38 V70" stroke="#8D9AC0" stroke-width="2" opacity=".8" {L}/>'
 f'<rect x="55" y="60" width="18" height="6" rx="2" fill="url(#brass)" {ln("#5B3A14",2)}/>'
 f'<rect x="55" y="44" width="18" height="5" rx="2" fill="url(#brass)" {ln("#5B3A14",2)}/>'
 # scroll brackets and side crossbar
 f'<path d="M58 56 Q42 56 40 42 Q40 36 46 38" fill="none" stroke="#141A30" stroke-width="5" {L}/><path d="M58 56 Q42 56 40 42 Q40 36 46 38" fill="none" stroke="#6C7AA6" stroke-width="2" {L}/>'
 f'<path d="M70 56 Q86 56 88 42 Q88 36 82 38" fill="none" stroke="#141A30" stroke-width="5" {L}/><path d="M70 56 Q86 56 88 42 Q88 36 82 38" fill="none" stroke="#6C7AA6" stroke-width="2" {L}/>'
 # big lantern cage
 f'<circle cx="64" cy="26" r="30" fill="url(#halo)"/>'
 f'<path d="M44 20 L64 2 L84 20Z" fill="url(#iron)" {ln("#141A30",2.5)}/>'
 f'<path d="M52 16 L62 7" stroke="#8D9AC0" stroke-width="2.5" opacity=".8" {L}/>'
 f'<rect x="47" y="19" width="34" height="32" rx="6" fill="url(#lampG)" {ln("#5B3A14",2.5)}/>'
 f'<path d="M58.5 19 V51 M69.5 19 V51" stroke="#A8691E" stroke-width="2.2"/>'
 f'<rect x="44" y="49" width="40" height="6" rx="2" fill="url(#brass)" {ln("#5B3A14",2.5)}/>'
 f'<rect x="52" y="24" width="4" height="14" rx="2" fill="#fff" opacity=".85"/>'
 f'<circle cx="64" cy="3" r="3" fill="url(#brass)" {ln("#5B3A14",1.5)}/>')
# ---- Foghorn: brass horn on wood crate on stone, mouth up-right, sound arcs
A['tower-foghorn']=svg(128,128, BLUR+STONE+WOOD+BRASS+LAMP+lg('hornI',[(0,'#7A4A18'),(1,'#1A0E08')],0,0,1,1),
 stone_base(96,40,16) +
 f'<path d="M30 72 H98 V90 Q64 100 30 90Z" fill="url(#woodV)" {ln("#4A2A12")}/>'
 f'<path d="M30 80 Q64 88 98 80 M52 74 V94 M76 74 V94" stroke="#6E4427" stroke-width="2" fill="none"/>'
 f'<path d="M30 72 Q64 62 98 72 Q64 82 30 72Z" fill="#D79B62" {ln("#4A2A12")}/>'
 # sound arcs
 ''.join(f'<path d="M{x} {y} q{dx} {dy} 0 {dy*2}" fill="none" stroke="#E6F8FF" stroke-width="{w}" opacity="{o}" {L}/>' for x,y,dx,dy,w,o in [(104,26,6,7,3,.85),(110,20,8,13,2.5,.6),(116,14,8,19,2,.4)]) +
 # horn: neck from the crate, flaring to a mouth facing up-right
 f'<path d="M50 70 Q46 52 54 44 L70 40 Q74 54 74 70Z" fill="url(#brass)" {ln("#5B3A14")}/>'
 f'<path d="M54 46 L88 12 Q98 30 94 50 Q88 62 74 66 Q72 52 70 40Z" fill="url(#brass)" {ln("#5B3A14")}/>'
 f'<path d="M58 44 L84 18" stroke="#FFF4D0" stroke-width="3.5" opacity=".85" {L}/>'
 f'<ellipse cx="88" cy="26" rx="10" ry="22" transform="rotate(-42 88 26)" fill="url(#brass)" {ln("#5B3A14")}/>'
 f'<ellipse cx="90" cy="25" rx="6" ry="16" transform="rotate(-42 90 25)" fill="url(#hornI)"/>'
 f'<path d="M62 50 L74 62" stroke="#5B3A14" stroke-width="5" {L}/><path d="M62 50 L74 62" stroke="url(#brass)" stroke-width="2.5" {L}/>'
 f'<rect x="46" y="64" width="32" height="8" rx="3" fill="url(#brass)" {ln("#5B3A14",2)}/>'
 f'<circle cx="38" cy="66" r="5" fill="url(#brass)" {ln("#5B3A14",2)}/><path d="M38 66 L52 62" stroke="#5B3A14" stroke-width="2.5" {L}/>' +
 lantern(64,98,.7))
# ---- Tide Mill: sand/wood base, cottage with blue roof, water wheel on the left
A['tower-tidemill']=svg(128,128, BLUR+WOOD+BRASS+LAMP+SAND+lg('wall',[(0,'#FFF4DC'),(1,'#D9C29A')],0,0,1,0)+lg('rf',[(0,'#5FA8DC'),(1,'#245C8C')],0,0,1,1)+rg('tide',[(0,'#8FD3F0'),(1,'#3592C2')]),
 shadow(64,106,54,11)+
 f'<path d="M12 90 V98 A52 15 0 0 0 116 98 V90Z" fill="url(#sandF)" {ln("#6E4427")}/>'
 f'<ellipse cx="64" cy="90" rx="52" ry="15" fill="url(#sandT)" {ln("#6E4427")}/>'
 f'<path d="M20 90 q10 -4 20 0 M80 94 q10 -4 18 0" stroke="#C29A5C" stroke-width="2" fill="none" opacity=".7"/>'
 f'<path d="M14 94 q-2 4 4 8 M110 94 q2 4 -4 8" stroke="#FFF0CC" stroke-width="2" fill="none" opacity=".5"/>'
 # sluice channel
 f'<path d="M14 94 Q30 100 44 94 L48 100 Q30 108 12 100Z" fill="url(#tide)" {ln("#2A5E86",2)}/>'
 # mill house
 f'<path d="M50 52 H108 V90 Q80 98 50 90Z" fill="url(#wall)" {ln("#5A4630",3)}/>'
 f'<path d="M50 78 Q80 86 108 78" stroke="#BFA982" stroke-width="2" fill="none"/>'
 f'<path d="M44 56 L79 22 L114 56 Q79 62 44 56Z" fill="url(#rf)" {ln("#14365A",3)}/>'
 f'<path d="M52 52 L78 27" stroke="#A8D8F5" stroke-width="3" opacity=".8" {L}/><path d="M56 54 Q79 58 102 54" stroke="#1D4A75" stroke-width="2" fill="none" opacity=".7"/>'
 f'<rect x="64" y="64" width="14" height="14" rx="3" fill="url(#lampG)" {ln("#5A4630",2.5)}/><path d="M71 64 V78 M64 71 H78" stroke="#A8691E" stroke-width="2"/>'
 f'<path d="M86 90 V72 Q94 66 102 72 V92Z" fill="#8A5530" {ln("#3A2010",2.5)}/>'
 f'<circle cx="79" cy="40" r="6" fill="url(#lampG)" {ln("#5A4630",2)}/><circle cx="79" cy="40" r="15" fill="url(#halo)" opacity=".7"/>'
 # water wheel
 f'<circle cx="32" cy="66" r="25" fill="none" stroke="#3A2010" stroke-width="9"/>'
 f'<circle cx="32" cy="66" r="25" fill="none" stroke="url(#wood)" stroke-width="5.5"/>'
 f'<circle cx="32" cy="66" r="19" fill="#9A6234" opacity=".35"/>' +
 ''.join(f'<path d="M32 66 L{32+22*c:.1f} {66+22*s:.1f}" stroke="#3A2010" stroke-width="5" {L}/><path d="M32 66 L{32+22*c:.1f} {66+22*s:.1f}" stroke="#D79B62" stroke-width="2.2" {L}/>' for c,s in [(1,0),(.707,.707),(0,1),(-.707,.707),(-1,0),(-.707,-.707),(0,-1),(.707,-.707)]) +
 ''.join(f'<rect x="{32+25*c-4:.1f}" y="{66+25*s-4:.1f}" width="8" height="8" rx="2" transform="rotate({a} {32+25*c:.1f} {66+25*s:.1f})" fill="#7E4D2A" {ln("#3A2010",1.5)}/>' for c,s,a in [(.707,.707,45),(-.707,.707,-45),(.707,-.707,-45),(-.707,-.707,45),(0,1,0),(0,-1,0),(1,0,0),(-1,0,0)]) +
 f'<circle cx="32" cy="66" r="7" fill="url(#brass)" {ln("#5B3A14",2)}/>'
 f'<path d="M14 60 Q18 46 30 42" stroke="#F0C08A" stroke-width="2.5" fill="none" opacity=".7" {L}/>'
 # shell coin
 f'<path d="M96 36 q4 -8 10 -2 q4 6 -2 10 q-8 2 -8 -8Z" fill="#FFB199" {ln("#9E2E1C",1.5)}/><path d="M99 38 l4 3 M100 35 l5 1" stroke="#FFF" stroke-width="1" opacity=".8"/>')
# ---- Kelp Snare: low-profile tangle on the cobbles, buoy marker
KS=lambda x,y,c1,c2,w:(f'<path d="M{x} {y} Q{c1[0]} {c1[1]} {c2[0]} {c2[1]}" fill="none" stroke="#14452A" stroke-width="{w+3}" {L}/><path d="M{x} {y} Q{c1[0]} {c1[1]} {c2[0]} {c2[1]}" fill="none" stroke="url(#kelp)" stroke-width="{w}" {L}/>')
A['tower-kelp']=svg(128,128, BLUR+BRASS+BUOYS+GREEN+rg('wet',[(0,'#1E5A7A',.6),(1,'#1E5A7A',0)]),
 f'<ellipse cx="64" cy="82" rx="52" ry="24" fill="url(#wet)"/>'+shadow(64,90,38,10,.4)+
 # ground tangle
 KS(64,88,(20,84),(22,62),6)+KS(64,88,(104,84),(104,60),6)+KS(60,90,(26,100),(14,92),5)+KS(68,90,(100,102),(114,94),5)+
 KS(62,88,(44,50),(34,70),6)+KS(66,88,(86,48),(96,68),6)+KS(60,88,(48,62),(60,56),5)+KS(68,88,(80,64),(70,54),5)+
 KS(64,90,(54,76),(42,90),5)+KS(64,90,(76,76),(88,90),5)+
 f'<ellipse cx="64" cy="86" rx="22" ry="9" fill="url(#kelp)" {ln("#14452A",3)}/>'
 f'<path d="M48 84 Q56 79 68 80" stroke="#E4FFD0" stroke-width="3" fill="none" opacity=".8" {L}/>'
 f'<path d="M24 66 q4 -2 6 2 M98 62 q5 -2 6 2 M44 74 q3 -2 5 1" stroke="#CFFFB8" stroke-width="2" fill="none" opacity=".7" {L}/>'
 # pods
 ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#C8F07A" {ln("#14452A",1.8)}/>' for x,y,r in [(34,72,3.5),(94,70,3.5),(50,60,3),(78,60,3),(22,64,3)]) +
 # buoy marker on rope
 f'<path d="M64 80 Q74 66 72 52" fill="none" stroke="#3A2010" stroke-width="3.5" {L}/><path d="M64 80 Q74 66 72 52" fill="none" stroke="#F4EBD8" stroke-width="1.6" stroke-dasharray="3 2.5" {L}/>'+
 buoy(72,42,1.15)+
 f'<circle cx="100" cy="46" r="2.5" fill="#BDEBFF" opacity=".7"/><circle cx="106" cy="38" r="1.8" fill="#BDEBFF" opacity=".6"/>')
# ---- Crab Pot: wooden trap cage with buoy, in water
A['tower-crabpot']=svg(128,128, BLUR+WOOD+BRASS+LAMP+BUOYS+RIPPLE+lg('coral',[(0,'#FFB199'),(.45,'#FF7A59'),(1,'#C2452F')],0,0,1,0),
 f'<ellipse cx="64" cy="102" rx="54" ry="16" fill="url(#ripple)"/>'
 f'<ellipse cx="64" cy="102" rx="40" ry="10" fill="none" stroke="#BDEBFF" stroke-width="2" opacity=".6"/>'
 # cage: dome of slats
 f'<path d="M24 96 Q24 54 64 54 Q104 54 104 96 Q104 110 64 110 Q24 110 24 96Z" fill="#2A1A0C" opacity=".55"/>'
 f'<path d="M24 96 Q24 54 64 54 Q104 54 104 96 Q104 110 64 110 Q24 110 24 96Z" fill="url(#woodV)" opacity=".35" {ln("#4A2A12")}/>'
 ''.join(f'<path d="M{x} 100 Q{x+(x-64)*0.1} 70 64 54" fill="none" stroke="#4A2A12" stroke-width="7" {L}/><path d="M{x} 100 Q{x+(x-64)*0.1} 70 64 54" fill="none" stroke="url(#wood)" stroke-width="4" {L}/>' for x in (28,46,82,100)) +
 f'<path d="M64 108 V56" stroke="#4A2A12" stroke-width="7" {L}/><path d="M64 108 V56" stroke="url(#wood)" stroke-width="4" {L}/>'
 f'<path d="M26 82 Q64 94 102 82 M30 68 Q64 78 98 68" fill="none" stroke="#4A2A12" stroke-width="6" {L}/><path d="M26 82 Q64 94 102 82 M30 68 Q64 78 98 68" fill="none" stroke="url(#wood)" stroke-width="3" {L}/>'
 f'<path d="M26 96 Q64 110 102 96" fill="none" stroke="#4A2A12" stroke-width="7" {L}/><path d="M26 96 Q64 110 102 96" fill="none" stroke="url(#wood)" stroke-width="4" {L}/>'
 f'<path d="M34 68 Q32 62 40 58" stroke="#F0C08A" stroke-width="2.5" fill="none" opacity=".8" {L}/>'
 # entrance funnel + crab
 f'<ellipse cx="64" cy="86" rx="12" ry="9" fill="#14090A"/><ellipse cx="64" cy="89" rx="7" ry="5" fill="url(#coral)" {ln("#6E2416",1.8)}/>'
 f'<circle cx="61" cy="85" r="2.2" fill="#fff" {ln("#6E2416",1)}/><circle cx="67" cy="85" r="2.2" fill="#fff" {ln("#6E2416",1)}/><circle cx="61.4" cy="85.4" r="1" fill="#1A0E08"/><circle cx="67.4" cy="85.4" r="1" fill="#1A0E08"/>'
 f'<path d="M57 90 q-5 -2 -4 -6 M71 90 q5 -2 4 -6" stroke="#C2452F" stroke-width="2.5" fill="none" {L}/>'
 # rope + buoy
 f'<path d="M64 56 Q50 40 40 30" fill="none" stroke="#3A2010" stroke-width="4" {L}/><path d="M64 56 Q50 40 40 30" fill="none" stroke="#F4EBD8" stroke-width="1.8" stroke-dasharray="3 2.5" {L}/>'
 f'<circle cx="40" cy="20" r="26" fill="url(#halo)" opacity=".6"/>'+buoy(40,20,1.5)+
 f'<path d="M94 106 q8 3 14 -1" stroke="#E6F8FF" stroke-width="2" fill="none" opacity=".7" {L}/>')
# ---- Drifter: two wisps stuck together
def wisp(x,y,s,fillid,rot=0,lead='',ex=0):
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({s}) translate(-48 -42)">'
     f'<path d="M48 10 C70 10 76 30 74 46 C72 62 60 72 48 74 C36 72 24 62 22 46 C20 30 26 10 48 10Z" fill="url(#{fillid})" stroke="#5A44B8" stroke-width="{3/s:.2f}" stroke-linejoin="round"/>'
     f'<path d="M30 30 Q34 18 46 16" stroke="#fff" stroke-width="{4/s:.2f}" fill="none" opacity=".9" stroke-linecap="round"/>'
     '</g>')
A['enemy-drifter']=svg(96,96, BLUR+rg('wb',[(0,'#FFFFFF'),(.55,'#E7DEFF'),(1,'#A893F2')],.4,.35,.65)+rg('wc',[(0,'#FFFFFF'),(.55,'#D6EEFF'),(1,'#85B4EE')],.4,.35,.65)+rg('wg',[(0,'#C9B8FF',.8),(1,'#C9B8FF',0)])+lg('tail',[(0,'#D9CCFF'),(1,'#8E74E8',0)]),
 f'<ellipse cx="48" cy="48" rx="48" ry="38" fill="url(#wg)"/>'+shadow(48,88,30,4.5,.35)+
 f'<path d="M34 68 Q26 78 32 86 Q38 78 42 76Z M60 66 Q66 76 62 84 Q56 76 52 72Z" fill="url(#tail)"/>'
 # back wisp (right, blue-tinted, smaller)
 + wisp(65,50,.78,'wc',8) +
 # front wisp (left)
 wisp(34,52,.86,'wb',-6) +
 # seam where they are stuck together
 f'<path d="M52 40 Q56 48 52 58" stroke="#8E74E8" stroke-width="2.5" fill="none" opacity=".7" {L}/>'
 f'<path d="M50 36 Q58 34 62 40 M48 62 Q56 66 60 62" stroke="#fff" stroke-width="3" fill="none" opacity=".6" {L}/>'
 f'<circle cx="52" cy="50" r="3" fill="#B9A0FF" opacity=".55"/>'+
 eyes(25,42,46,4.6)+eyes(60,75,48,4)+
 f'<ellipse cx="20" cy="56" rx="3.5" ry="2.2" fill="#FF9EC0" opacity=".6"/><ellipse cx="46" cy="58" rx="3" ry="2" fill="#FF9EC0" opacity=".5"/><ellipse cx="82" cy="57" rx="3" ry="2" fill="#FF9EC0" opacity=".6"/>'
 f'<path d="M28 55 Q33.5 59 39 55" fill="none" stroke="#2A1E5C" stroke-width="2.2" {L}/><path d="M64 57 Q68 60 72 57" fill="none" stroke="#2A1E5C" stroke-width="2" {L}/>')
# ---- Shellback: wisp carrying a big spiral shell armor
A['enemy-shellback']=svg(96,96, BLUR+rg('wb',[(0,'#FFFFFF'),(.55,'#E7DEFF'),(1,'#A893F2')],.4,.35,.65)+rg('wg',[(0,'#C9B8FF',.8),(1,'#C9B8FF',0)])+
 rg('sh',[(0,'#FFE9DC'),(.5,'#FFB199'),(1,'#D4604A')],.35,.3,.8)+lg('shR',[(0,'#FFF4EC'),(1,'#F0A088')],0,0,1,1)+BRASS,
 f'<circle cx="52" cy="46" r="44" fill="url(#wg)"/>'+shadow(48,90,30,4.5,.4)+
 # little body behind, peeking out below/left
 f'<path d="M14 62 C10 46 20 34 32 36 L52 70 C46 82 20 84 14 62Z" fill="url(#wb)" {ln("#5A44B8",3)}/>'
 # shell: spiral cone on the back
 f'<path d="M30 40 C28 14 54 4 72 14 C90 24 92 52 82 66 C72 80 46 82 34 66 C30 58 30 48 30 40Z" fill="url(#sh)" {ln("#7A2A1C",3.2)}/>'
 f'<path d="M36 68 Q58 82 80 68 L82 64 Q58 76 34 62Z" fill="#B8402C" opacity=".7"/>'
 f'<path d="M62 44 C70 40 74 48 70 54 C66 60 56 58 54 50 C52 40 62 30 72 34 C84 40 82 58 70 64 C56 68 44 58 44 46 C44 28 62 18 76 26" fill="none" stroke="#7A2A1C" stroke-width="3.2" {L}/>'
 f'<path d="M62 44 C70 40 74 48 70 54 C66 60 56 58 54 50 C52 40 62 30 72 34 C84 40 82 58 70 64 C56 68 44 58 44 46 C44 28 62 18 76 26" fill="none" stroke="#FFE9DC" stroke-width="1.2" opacity=".7" transform="translate(-1 -1.5)" {L}/>'
 f'<path d="M38 36 Q42 22 56 14" stroke="#fff" stroke-width="4" fill="none" opacity=".85" {L}/>'
 f'<circle cx="64" cy="46" r="3" fill="url(#brass)" {ln("#5B3A14",1.2)}/>'
 # face peeking out front-left
 f'<path d="M12 60 C8 44 18 32 32 34 C44 36 46 52 42 66 C36 78 16 78 12 60Z" fill="url(#wb)" {ln("#5A44B8",3)}/>'
 f'<path d="M16 46 Q19 38 27 36" stroke="#fff" stroke-width="3.5" fill="none" opacity=".9" {L}/>'+
 eyes(21,35,53,5.2)+
 f'<ellipse cx="14" cy="64" rx="3.8" ry="2.4" fill="#FF9EC0" opacity=".6"/><ellipse cx="40" cy="64" rx="3.5" ry="2.4" fill="#FF9EC0" opacity=".6"/>'
 f'<path d="M24 66 Q28 70 32 66" fill="none" stroke="#2A1E5C" stroke-width="2.4" {L}/>')
for k in ['tower-lamppost','tower-foghorn','tower-tidemill','tower-kelp','tower-crabpot','enemy-drifter','enemy-shellback']:
    open(os.path.join(OUT,k+'.svg'),'w').write(A[k])
print('wrote 7 campaign files')
