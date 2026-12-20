import os, sys, math
OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","assets")
A={}
import re
def svg(defs,body):
    parts=re.findall(r'<(?:linearGradient|radialGradient|filter) id="[^"]+".*?</(?:linearGradient|radialGradient|filter)>',defs)
    defs=''.join(p for p in parts if f'url(#{re.search(r"id=.([^\"]+)",p).group(1)})' in body)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96"><defs>{defs}</defs>{body}</svg>\n'
def lg(id_,stops,x1=0,y1=0,x2=0,y2=1):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a is not None else '') + '/>' for o,c,*r in stops for a in [r[0] if r else None])
    return f'<linearGradient id="{id_}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{s}</linearGradient>'
def rg(id_,stops,cx=.5,cy=.5,r=.5,fx=None,fy=None):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a is not None else '') + '/>' for o,c,*r_ in stops for a in [r_[0] if r_ else None])
    f=f' fx="{fx}" fy="{fy}"' if fx is not None else ''
    return f'<radialGradient id="{id_}" cx="{cx}" cy="{cy}" r="{r}"{f}>{s}</radialGradient>'
BLUR='<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter><filter id="blur1" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.2"/></filter>'
def shadow(cx,cy,rx,ry,o=.45): return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#0B1530" opacity="{o}" filter="url(#blur)"/>'
L='stroke-linejoin="round" stroke-linecap="round"'
def ln(c,w=2.5): return f'stroke="{c}" stroke-width="{w}" {L}'
def P(d,fill,c,w=2.5,extra=''): return f'<path d="{d}" fill="{fill}" {ln(c,w)} {extra}/>'
def S(d,c,w=2,o=1): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o}" {L}/>'
def C(x,y,r,fill,c=None,w=2,o=1):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"'+(f' {ln(c,w)}' if c else '')+(f' opacity="{o}"' if o!=1 else '')+'/>'
def E(x,y,rx,ry,fill,c=None,w=2,extra=''):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{fill}"'+(f' {ln(c,w)}' if c else '')+f' {extra}/>'
def R(x,y,w,h,fill,c=None,sw=2,rx=2,extra=''):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"'+(f' {ln(c,sw)}' if c else '')+f' {extra}/>'
STONE = lg('stoneF',[(0,'#B5BCD6'),(.55,'#8991B2'),(1,'#5A6284')],0,0,1,1) + lg('stoneT',[(0,'#D6DBEC'),(1,'#9AA2C2')],0,0,1,1)
WOOD = lg('wood',[(0,'#D79B62'),(.5,'#B57843'),(1,'#7E4D2A')],0,0,1,1) + lg('woodV',[(0,'#C88A55'),(1,'#8A5530')],0,0,0,1)+lg('woodL',[(0,'#E8B27C'),(1,'#C08550')],0,0,1,1)
BRASS = lg('brass',[(0,'#FFE7A3'),(.45,'#F2B648'),(1,'#A8691E')],0,0,1,1)
STEEL = lg('steel',[(0,'#FFFFFF'),(.5,'#C9D3E6'),(1,'#7D8AA8')],0,0,1,1)
IRON = lg('iron',[(0,'#5A6488'),(.5,'#3A4466'),(1,'#222B48')],0,0,1,0)
LAMP = rg('lampG',[(0,'#FFF6D6'),(.4,'#FFD98A'),(1,'#FFB547')]) + rg('halo',[(0,'#FFD98A',.75),(1,'#FFD98A',0)])
CORAL = lg('coral',[(0,'#FFB199'),(.45,'#FF7A59'),(1,'#C2452F')],0,0,1,1)
SEA = lg('sea',[(0,'#BDEBFF'),(.5,'#5FB8E8'),(1,'#2A6FB0')],0,0,1,1)
WALL = lg('wall',[(0,'#FFF4DC'),(1,'#D9C29A')],0,0,1,0)
BLUER = lg('rfB',[(0,'#5FA8DC'),(1,'#245C8C')],0,0,1,1)
RED = lg('redR',[(0,'#FF9C80'),(.5,'#E8553A'),(1,'#9E2E1C')],0,0,1,1)
KELP = lg('kelp',[(0,'#9BE08A'),(.5,'#4FAE5E'),(1,'#25703F')],0,0,1,1)
FOG = lg('fog',[(0,'#D9D6E8'),(.55,'#9B97B8'),(1,'#5E5A80')],0,0,1,1)
COM = BLUR+STONE+WOOD+BRASS+STEEL+IRON+LAMP+CORAL+SEA+WALL+BLUER+RED+KELP+FOG
def hl(d,w=2.5,o=.7,c='#fff'): return S(d,c,w,o)
def star4(x,y,r,fill='#fff'):
    k=r*.28
    return f'<path d="M{x} {y-r} Q{x+k} {y-k} {x+r} {y} Q{x+k} {y+k} {x} {y+r} Q{x-k} {y+k} {x-r} {y} Q{x-k} {y-k} {x} {y-r}Z" fill="{fill}"/>'
def star5(x,y,r,fill='url(#brass)',c='#5B3A14'):
    pts=[]
    for i in range(10):
        a=-math.pi/2+i*math.pi/5; rr=r if i%2==0 else r*.45
        pts.append(f'{x+rr*math.cos(a):.1f} {y+rr*math.sin(a):.1f}')
    return f'<path d="M{" L".join(pts)}Z" fill="{fill}" {ln(c,1.6)}/>'
def shell(x,y,s=1,rot=0):
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({s})">'
     f'<path d="M0 7 Q-10 3 -9 -3 Q-5 -10 0 -9 Q5 -10 9 -3 Q10 3 0 7Z" fill="url(#coral)" {ln("#7A2A1C",2)}/>'
     f'<path d="M0 6 L-6 -5 M0 6 L0 -7 M0 6 L6 -5" stroke="#FFD9CB" stroke-width="1.3" opacity=".85" {L}/>'
     f'<path d="M-3 7.5 h6 l-1 3 h-4z" fill="url(#brass)" {ln("#5B3A14",1.2)}/></g>')
def lantern(x,y,s=1,halo=True):
    return ((f'<circle cx="{x}" cy="{y}" r="{16*s}" fill="url(#halo)"/>' if halo else '')+
     f'<rect x="{x-6*s}" y="{y-7*s}" width="{12*s}" height="{14*s}" rx="{3*s}" fill="url(#lampG)" {ln("#5B3A14",2)}/>'
     f'<path d="M{x-8*s} {y-7*s} L{x} {y-13*s} L{x+8*s} {y-7*s}Z" fill="url(#brass)" {ln("#5B3A14",2)}/>'
     f'<rect x="{x-7*s}" y="{y+6*s}" width="{14*s}" height="{3*s}" rx="1" fill="url(#brass)" {ln("#5B3A14",1.5)}/>'
     f'<rect x="{x-3*s}" y="{y-4*s}" width="{2.5*s}" height="{7*s}" rx="1" fill="#fff" opacity=".8"/>')
def eyes(x1,x2,y,r=5,pupil='#1A1240',lid=None,lidc=None):
    o=''
    for x in (x1,x2):
        o+=f'<ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r*1.1}" fill="#fff" {ln("#2A1E5C",1.8)}/><ellipse cx="{x+.8}" cy="{y+1.3}" rx="{r*.6}" ry="{r*.72}" fill="{pupil}"/><circle cx="{x-1}" cy="{y-1.2}" r="{r*.26}" fill="#fff"/>'
    return o
# ================= FLOTSAM =================
A['flot-salvage']=svg(COM,
 shadow(48,86,38,6)+
 # spilled shells on ground
 shell(70,82,.9,20)+shell(80,76,.8,-30)+shell(58,84,.75,-10)+shell(84,86,.7,40)+
 # crate body
 P('M16 48 L58 46 L60 80 L18 82Z','url(#woodV)','#4A2A12',2.5)+
 S('M17 60 L59 58 M17 71 L59 70','#6E4427',2)+
 P('M12 44 L26 41 L30 47 L22 52 L18 46 L12 50Z','url(#woodL)','#4A2A12',2)+
 P('M34 47 L40 41 L46 47 L50 42 L58 46Z','url(#woodL)','#4A2A12',2)+
 # loose plank, broken
 P('M20 56 L16 88 L8 84 L12 56Z','url(#wood)','#4A2A12',2)+
 hl('M20 52 L24 80',2.2,.35,'#FFE7C2')+
 C(24,50,1.6,'#FFE7A3')+C(53,50,1.6,'#FFE7A3')+
 # shell pile
 shell(30,42,1.15,-14)+shell(46,40,1.2,10)+shell(38,33,1.05,-4)+shell(54,34,1,22)+shell(24,34,.9,-26)+shell(40,48,1,0)+
 shell(62,66,1.1,34)+shell(68,56,.9,-12)+
 star4(80,52,5,'#FFF3CF')+star4(18,28,4,'#FFF3CF'))
A['flot-driftwood']=svg(COM,
 shadow(48,80,40,6)+
 '<g transform="rotate(-14 48 54)">'+
 P('M6 44 L14 40 L22 44 L38 41 L58 44 L78 41 L90 45 L86 52 L90 60 L80 66 L60 63 L40 66 L22 63 L10 67 L6 60 L10 52Z','url(#wood)','#4A2A12',3)+
 S('M14 48 Q34 44 56 48 T84 47','#E8B27C',2.4,.7)+
 S('M16 56 Q36 53 54 57 T80 56','#6E4427',2,.7)+
 S('M30 50 q4 5 0 9 M62 49 q-4 5 0 10','#6E4427',1.6,.7)+
 E(70,53,3.2,2.6,'#5A3418')+
 '</g>'+
 # nail
 f'<g transform="rotate(-14 48 54)">'+P('M26 49 L26 36','none','#5A6488',3)+S('M26 49 L26 36','#C9D3E6',1.4,.9)+C(26,35,3.6,'url(#steel)','#3A4466',1.8)+'</g>'+
 # seaweed
 S('M17 40 Q8 50 16 60 Q22 70 14 80','#14452A',5.5)+S('M17 40 Q8 50 16 60 Q22 70 14 80','url(#kelp)',3)+
 S('M20 42 Q28 54 22 64 Q18 72 26 80','#14452A',4.8)+S('M20 42 Q28 54 22 64 Q18 72 26 80','#7FD07A',2.4)+
 C(11,56,2.6,'#C8F07A','#14452A',1.4)+C(24,68,2.4,'#C8F07A','#14452A',1.4)+
 star4(76,30,5,'#FFF3CF')+star4(86,40,3,'#FFE7A3'))
A['flot-whetstone']=svg(COM,
 shadow(48,84,38,6)+
 P('M10 66 L26 52 L82 52 L88 66 L88 76 Q48 86 10 76Z','url(#stoneF)','#2A3150',3)+
 P('M10 66 L26 52 L82 52 L88 66 Q48 74 10 66Z','url(#stoneT)','#2A3150',3)+
 S('M24 60 Q48 56 78 59','#fff',2.6,.6)+S('M16 74 Q48 82 84 74','#4A5274',2,.6)+
 # harpoon tip lying on stone, angled up
 '<g transform="rotate(-38 44 52)">'+
 P('M22 46 L58 46 L82 56 L58 66 L22 62Z','url(#steel)','#3A4466',2.8)+
 P('M22 46 L58 46 L82 56 L58 56Z','#fff','none',0,'opacity=".55"')+
 S('M26 52 L74 55','#7D8AA8',1.8,.8)+
 P('M60 46 L52 36 L66 44Z','url(#steel)','#3A4466',2)+P('M60 66 L52 76 L66 68Z','url(#steel)','#3A4466',2)+
 R(8,47,16,14,'url(#brass)','#5B3A14',2.4,3)+S('M12 47 V61 M18 47 V61','#A8691E',1.8)+
 '</g>'+
 f'<circle cx="74" cy="28" r="18" fill="url(#halo)"/>'+star4(74,28,13,'#FFF8E0')+star4(74,28,7,'#FFD98A')+
 star4(56,20,4,'#FFF3CF')+star4(88,44,3.4,'#FFF3CF')+star4(90,16,2.6,'#FFE7A3'))
A['flot-lampoil']=svg(COM,
 shadow(46,86,32,6)+
 # handle
 S('M26 54 Q8 54 10 68 Q12 78 28 74','#5B3A14',7)+S('M26 54 Q8 54 10 68 Q12 78 28 74','url(#brass)',3.6)+
 # spout
 P('M54 52 L74 30 Q78 28 80 32 L82 38 L62 62Z','url(#brass)','#5B3A14',2.6)+
 hl('M60 50 L74 34',2.4,.85,'#FFF4D0')+
 # body
 P('M22 58 Q22 46 34 46 H56 Q68 46 68 58 V76 Q68 84 56 84 H34 Q22 84 22 76Z','url(#brass)','#5B3A14',3)+
 S('M24 66 H66 M24 74 H66','#A8691E',2,.8)+
 R(34,36,22,12,'url(#brass)','#5B3A14',2.6,4)+R(40,28,10,10,'url(#brass)','#5B3A14',2.2,3)+
 hl('M29 52 Q29 49 34 49 H44',3,.9,'#FFF4D0')+hl('M27 62 V72',2.6,.5,'#FFF4D0')+
 # glowing drop
 '<circle cx="82" cy="58" r="14" fill="url(#halo)"/>'+
 P('M82 46 Q91 58 88 64 Q86 70 82 70 Q78 70 76 64 Q73 58 82 46Z','url(#lampG)','#B8741A',2.2)+
 hl('M79 58 Q78 63 80 66',2,.9)+star4(90,40,4,'#FFF3CF')+star4(72,70,3,'#FFE7A3'))
A['flot-slack']=svg(COM+rg('pool',[(0,'#DDF6FF'),(.6,'#7FD0E8'),(1,'#2F86B8')],.45,.4,.7),
 shadow(48,80,42,8,.5)+
 # moon above
 '<circle cx="70" cy="22" r="17" fill="url(#halo)"/>'+
 P('M74 12 A12 12 0 1 0 74 34 A9 9 0 1 1 74 12Z','#FFF3CF','#B8943A',2)+hl('M64 18 Q65 14 69 12',2,.8)+
 star4(40,16,3.4,'#E6F8FF')+star4(24,26,2.6,'#E6F8FF')+
 # rim
 E(48,62,42,20,'url(#stoneF)','#2A3150',3)+
 E(48,61,36,15,'url(#pool)','#2A6FB0',2.4)+
 E(48,61,27,10.5,'none','#fff',1.8,'opacity=".7"')+E(48,61,17,6.5,'none','#fff',1.8,'opacity=".6"')+E(48,61,7,2.7,'none','#fff',1.8,'opacity=".8"')+
 # moon reflection
 P('M54 56 A6 6 0 1 0 54 66 A4.6 4.6 0 1 1 54 56Z','#FFF3CF','none',0,'opacity=".9"')+
 S('M18 56 Q28 49 40 48','#fff',2.4,.55)+
 # rim stones + pebbles
 E(10,66,7,5,'url(#stoneT)','#2A3150',2)+E(87,64,8,6,'url(#stoneT)','#2A3150',2)+E(30,79,7,4.4,'url(#stoneT)','#2A3150',2)+E(70,80,8,4.6,'url(#stoneT)','#2A3150',2)+
 S('M13 77 q4 -4 8 0 M76 78 q4 -3 8 0','#7FD07A',2.6,.9))
# tar
TARG=lg('tar',[(0,'#4A4268'),(.5,'#2A2440'),(1,'#120E22')],0,0,1,1)
A['flot-tar']=svg(COM+TARG+lg('tarTop',[(0,'#5A5282'),(1,'#1A1530')],0,0,1,1),
 shadow(48,88,32,6,.5)+
 S('M24 34 Q48 6 72 34','#222B48',5)+S('M24 34 Q48 6 72 34','#8D9AC0',2)+
 # bucket
 P('M20 36 L26 82 Q48 92 70 82 L76 36Z','url(#iron)','#141A30',3)+
 hl('M26 42 L30 76',3,.35,'#B8C4E6')+
 S('M22 50 Q48 60 74 50','#141A30',4)+S('M22 50 Q48 60 74 50','#8D9AC0',1.6,.8)+
 S('M25 70 Q48 80 71 70','#141A30',4)+S('M25 70 Q48 80 71 70','#8D9AC0',1.6,.8)+
 E(48,36,28,10,'url(#tarTop)','#141A30',3)+
 E(48,36,22,6.5,'none','#8E86B8',2,'opacity=".6"')+
 hl('M30 34 Q38 31 48 31',2.4,.7,'#C5BEEA')+
 # dripping tar
 P('M30 42 Q30 54 33 58 Q36 62 38 58 Q40 52 40 42Z','url(#tar)','#0A0716',2)+hl('M33 46 V54',2,.6,'#9B93C8')+
 P('M56 42 Q56 62 59 66 Q63 70 65 64 Q66 52 66 42Z','url(#tar)','#0A0716',2)+hl('M60 48 V60',2,.6,'#9B93C8')+
 P('M74 60 Q72 68 75 70 Q78 70 77 64Z','url(#tar)','#0A0716',1.8)+
 # net corner dipped
 P('M8 20 L32 28 L26 56 L10 62 L6 40Z','#9FB0C8','none',0,'opacity=".18"')+
 S('M4 22 Q18 30 34 32 M6 36 Q20 44 32 46 M8 50 Q18 56 28 58 M10 22 L8 62 M20 26 L18 60 M30 30 L28 52','#E4D8B0',2.6,.95)+
 S('M26 40 Q38 38 42 34 M24 52 Q36 50 40 44','#E4D8B0',2.6,.95)+
 S('M24 52 Q34 56 36 62 M40 40 Q44 50 38 58','#1A1530',3,.9)+C(36,62,3,'url(#tar)','#0A0716',1.6)+
 star4(84,22,4,'#B8AEF0')+star4(12,84,3,'#B8AEF0'))
A['flot-fuse']=svg(COM+rg('sp',[(0,'#FFFFFF'),(.3,'#FFE08A'),(.7,'#FF8A3C'),(1,'#FF8A3C',0)])+lg('rope',[(0,'#EBD5A0'),(.5,'#C9A468'),(1,'#8A6A3A')],0,0,0,1),
 shadow(44,86,38,6)+
 # coil (stacked rope tori)
 E(44,76,36,13,'url(#rope)','#4A3418',3)+
 E(44,70,36,13,'url(#rope)','#4A3418',3)+
 E(44,62,34,12,'url(#rope)','#4A3418',3)+
 E(44,63,18,6,'#5A4220','#3A2810',2.4)+
 ''.join(S(f'M{x} {y} l5 {-5 if k%2 else 5}','#7A5A2C',1.6,.8) for k,(x,y) in enumerate([(14,70),(22,80),(36,84),(52,86),(66,84),(78,78),(76,66),(66,56),(50,53),(32,54),(20,58)]))+
 hl('M16 64 Q22 54 40 51',2.8,.6,'#FFF4D0')+
 # rope end rising
 S('M70 60 Q84 56 80 42 Q78 34 70 30','#4A3418',7)+S('M70 60 Q84 56 80 42 Q78 34 70 30','url(#rope)',4)+
 S('M82 52 l-5 2 M80 44 l-5 1','#7A5A2C',1.4,.9)+
 '<circle cx="68" cy="26" r="20" fill="url(#halo)"/>'+
 S('M68 30 L66 22','#2A1E10',3.4)+
 '<circle cx="68" cy="22" r="9" fill="url(#sp)"/>'+star4(68,22,12,'#FFF3CF')+star4(68,22,6,'#fff')+
 S('M56 10 l-4 -4 M80 12 l5 -4 M84 26 l6 0 M58 28 l-6 3','#FFD98A',2,.9))
A['flot-lamps']=svg(COM+rg('glass',[(0,'#FFFDF0'),(.5,'#FFE9A8'),(1,'#F5B84A')],.4,.35,.75),
 shadow(48,88,24,5)+
 ''.join(S(f'M{48+31*math.cos(a):.1f} {44+31*math.sin(a):.1f} L{48+40*math.cos(a):.1f} {44+40*math.sin(a):.1f}','#FFD98A',3,.9) for a in [i*math.pi/4+math.pi/8 for i in range(8)])+
 '<circle cx="48" cy="44" r="36" fill="url(#halo)"/>'+
 # stand
 P('M38 82 L42 66 H54 L58 82 Q48 86 38 82Z','url(#brass)','#5B3A14',2.6)+R(34,80,28,6,'url(#brass)','#5B3A14',2.4,3)+
 # lens
 C(48,44,25,'url(#brass)','#5B3A14',3)+C(48,44,20,'url(#glass)','#A8691E',2)+
 C(48,44,14,'none','#fff',1.8,.7)+C(48,44,8,'none','#fff',1.8,.8)+C(48,44,3,'#fff')+
 S('M33 34 Q38 26 47 24','#fff',3.4,.9)+S('M28 46 Q28 42 29 40','#fff',2,.6)+
 star4(80,18,4,'#FFF3CF')+star4(14,22,3.2,'#FFF3CF'))
A['flot-bellmetal']=svg(COM,
 shadow(48,84,38,6)+
 # back ingot
 P('M26 40 L70 38 L78 48 L28 50Z','url(#brass)','#5B3A14',2.6,'opacity=".95"')+
 # main ingot
 P('M12 56 L24 44 L84 44 L90 56 L86 76 Q50 84 14 76Z','url(#brass)','#5B3A14',3)+
 P('M12 56 L24 44 L84 44 L90 56 Q50 62 12 56Z','#FFF0BE','#5B3A14',3)+
 S('M20 52 Q50 48 80 50','#fff',2.6,.8)+hl('M16 62 L18 72',2.6,.5,'#FFF4D0')+
 S('M18 70 Q50 78 84 70','#A8691E',2,.6)+
 # stamped bell
 '<g transform="translate(51 67)">'+P('M-10 8 Q-6 5 -6 -2 Q-6 -10 0 -11 Q6 -10 6 -2 Q6 5 10 8Z','#C27F26','#5B3A14',2)+C(0,10,2,'#5B3A14')+C(0,-12,1.8,'#5B3A14')+hl('M-3 -6 Q-3 -3 -4 0',1.4,.6,'#FFE7A3')+'</g>'+
 # sparkle
 '<circle cx="74" cy="34" r="12" fill="url(#halo)"/>'+star4(74,34,8,'#FFF8E0')+star4(18,34,4,'#FFE7A3')+star4(86,70,3,'#FFF3CF'))
A['flot-thick']=svg(COM,
 shadow(48,88,36,5)+
 shell(24,80,1,-20)+shell(48,84,1.1,8)+shell(72,80,1,24)+shell(60,74,.8,-8)+
 # cloud
 P('M16 70 C4 70 4 50 16 48 C14 30 34 20 44 30 C48 14 74 14 78 32 C94 30 96 52 84 58 C90 68 80 72 68 70 C58 76 30 76 16 70Z','url(#fog)','#3A3860',3)+
 P('M16 48 C14 30 34 20 44 30 C48 14 74 14 78 32 C92 32 94 50 84 56 C70 52 30 54 16 48Z','#D9D6E8','none',0,'opacity=".5"')+
 S('M22 38 Q26 30 34 29 M52 22 Q60 19 66 23','#fff',3,.7)+
 # sullen eyes with heavy lids
 eyes(36,60,52,6,'#3A0F22')+
 P('M28 46 L44 50 L44 40 L28 40Z','url(#fog)','none',0)+P('M52 50 L70 46 L70 40 L52 40Z','url(#fog)','none',0)+
 S('M29.5 47 L43.5 52 M52.5 52 L66.5 47','#2A2848',3.2)+
 S('M38 66 Q48 61 58 67','#2A2848',3.2)+
 C(14,60,2.6,'#DCE5F7','none',0,.5))
A['flot-swift']=svg(COM+lg('wisp',[(0,'#F2EEFF'),(.5,'#B9A6FF'),(1,'#6E5BC7')],0,0,1,1),
 shadow(54,88,26,4,.35)+
 S('M4 36 H26 M0 48 H20 M6 60 H24 M12 72 H30','#DCE5F7',3.4,.7)+
 S('M8 42 H20 M10 66 H20','#fff',2.2,.6)+
 # wisp: head right, tail trailing left, wavy
 P('M16 60 Q30 52 36 44 Q40 24 62 24 Q86 26 86 48 Q84 68 62 70 Q50 72 44 66 Q34 74 16 60Z','url(#wisp)','#3E2E8C',3)+
 P('M36 44 Q40 24 62 24 Q80 25 85 40 Q60 38 36 44Z','#fff','none',0,'opacity=".45"')+
 S('M44 32 Q52 26 60 28','#fff',3,.8)+
 # angry fast eyes
 '<g>'+f'<ellipse cx="58" cy="46" rx="5" ry="5.6" fill="#fff" {ln("#2A1E5C",1.8)}/><ellipse cx="60" cy="47" rx="3" ry="3.8" fill="#1A1240"/><circle cx="58.5" cy="44.5" r="1.3" fill="#fff"/>'+
 f'<ellipse cx="74" cy="46" rx="5" ry="5.6" fill="#fff" {ln("#2A1E5C",1.8)}/><ellipse cx="76" cy="47" rx="3" ry="3.8" fill="#1A1240"/><circle cx="74.5" cy="44.5" r="1.3" fill="#fff"/></g>'+
 S('M52 38 L64 42 M80 38 L69 42','#2A1E5C',3.2)+
 S('M60 58 Q68 56 76 58','#2A1E5C',3)+
 star4(84,20,4,'#FFE7A3')+star4(30,26,3,'#DCE5F7'))
A['flot-wrecker']=svg(COM+rg('redH',[(0,'#FF6A4A',.75),(1,'#FF6A4A',0)])+rg('redG',[(0,'#FFE3D0'),(.4,'#FF8A6A'),(1,'#C2321E')]),
 shadow(50,88,40,5,.5)+
 # smashed hull plank
 P('M6 76 L30 68 L34 74 L42 66 L50 74 L60 68 L64 76 L90 70 L92 82 L76 88 L60 84 L44 90 L26 86 L8 88Z','url(#woodV)','#3A2010',3)+
 S('M12 80 L88 76 M14 84 L86 82','#5A3418',2,.8)+hl('M12 74 L28 70',2.2,.35,'#FFC9A0')+
 P('M20 68 L26 56 L30 68Z','url(#wood)','#3A2010',2)+P('M76 70 L84 58 L86 71Z','url(#wood)','#3A2010',2)+
 C(40,80,1.8,'#C9D3E6')+C(70,80,1.8,'#C9D3E6')+
 # pole
 P('M46 76 L47 26 L53 26 L54 76Z','url(#woodV)','#3A2010',2.6)+hl('M48.5 30 V72',1.8,.4,'#FFC9A0')+
 S('M50 26 L50 20','#141A30',3)+
 # hook arm
 S('M52 28 Q66 28 66 38','#141A30',5)+S('M52 28 Q66 28 66 38','#6C7AA6',2)+
 # red lantern
 '<circle cx="66" cy="50" r="28" fill="url(#redH)"/><g transform="translate(66 50) scale(1.25) translate(-66 -50)">'+
 S('M66 38 V42','#141A30',3)+
 P('M57 44 L66 36 L75 44Z','url(#iron)','#141A30',2.4)+
 R(59,43,14,16,'url(#redG)','#141A30',2.4,4)+S('M66 43 V59','#4A1008',1.8,.8)+R(2,2,1,1,'none')+
 R(57,58,18,4,'url(#iron)','#141A30',2,2)+
 R(62,46,2.6,8,'#fff',None,0,1,'opacity=".8"')+'</g>'+
 star4(86,30,3,'#FF9C80')+star4(80,66,2.6,'#FF9C80'))
# ================= BUILDINGS =================
def windowv(x,y,w,h,halo=True):
    return ((f'<circle cx="{x+w/2}" cy="{y+h/2}" r="{max(w,h)*1.1}" fill="url(#halo)" opacity=".7"/>' if halo else '')+
      f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2.4" fill="url(#lampG)" {ln("#5A4630",2)}/><path d="M{x+w/2} {y} V{y+h} M{x} {y+h/2} H{x+w}" stroke="#A8691E" stroke-width="1.6"/>')
A['bld-chapel']=svg(COM+lg('slate',[(0,'#8D93C0'),(1,'#454D7E')],0,0,1,1),
 shadow(48,90,40,5)+
 P('M12 56 H58 V88 H12Z','url(#wall)','#5A4630',3)+S('M12 78 H58','#BFA982',1.8)+
 P('M6 60 L35 30 L64 60Z','url(#rfB)','#14365A',3)+S('M16 56 L35 36','#A8D8F5',2.6,.8)+S('M16 56 H54 M24 48 H46','#1D4A75',1.6,.6)+
 # round window
 C(35,52,5.5,'url(#lampG)','#5A4630',2)+'<circle cx="35" cy="52" r="14" fill="url(#halo)" opacity=".6"/>'+S('M35 46.5 V57.5 M29.5 52 H40.5','#A8691E',1.4)+
 windowv(16,66,9,11)+
 # tower
 P('M56 40 H80 V88 H56Z','url(#wall)','#5A4630',3)+S('M56 78 H80','#BFA982',1.8)+
 P('M52 42 L68 8 L84 42Z','url(#rfB)','#14365A',3)+S('M58 38 L67 16','#A8D8F5',2.4,.8)+
 P('M62 44 H74 V56 Q68 49 62 56Z','#2A2248','#5A4630',2)+
 # bell in belfry
 '<g transform="translate(68 50)">'+P('M-5 5 Q-3 3 -3 -1 Q-3 -5 0 -5.5 Q3 -5 3 -1 Q3 3 5 5Z','url(#brass)','#5B3A14',1.6)+'</g>'+
 # cross
 S('M68 8 V0 M64 3.5 H72','#5B3A14',3.4)+S('M68 8 V1 M65 3.5 H71','url(#brass)',1.6)+
 # door (arched)
 P('M30 88 V72 Q38 62 46 72 V88Z','#8A5530','#3A2010',2.6)+S('M38 66 V88','#5A3418',1.6)+C(43,80,1.5,'url(#brass)')+
 '<circle cx="38" cy="80" r="16" fill="url(#halo)" opacity=".35"/>'+
 star4(88,60,3,'#FFF3CF'))
NET=lg('netG',[(0,'#C9D8CF'),(1,'#7E9A94')],0,0,1,1)
A['bld-netloft']=svg(COM+NET,
 shadow(50,90,42,5)+
 P('M18 30 H60 V88 H18Z','url(#woodV)','#4A2A12',3)+
 ''.join(S(f'M{x} 32 V86','#6E4427',1.8,.8) for x in (26,34,42,50))+S('M18 60 H60','#5A3418',2)+
 P('M12 34 L39 8 L66 34Z','url(#rfB)','#14365A',3)+S('M20 30 L38 14','#A8D8F5',2.6,.8)+S('M20 30 H58 M28 22 H50','#1D4A75',1.6,.6)+
 # loft door + hoist beam
 R(30,38,18,16,'url(#lampG)','#4A2A12',2.4,2)+S('M39 38 V54 M30 46 H48','#A8691E',1.6)+'<circle cx="39" cy="46" r="18" fill="url(#halo)" opacity=".6"/>'+
 S('M39 18 H62','#4A2A12',4)+S('M39 18 H62','url(#woodL)',2)+S('M62 18 V26','#E4D8B0',2)+C(62,28,2,'url(#brass)','#5B3A14',1.2)+
 P('M26 88 V70 Q32 64 38 70 V88Z','#8A5530','#3A2010',2.4)+
 # drying pole + hanging net
 S('M58 42 H92','#4A2A12',4)+S('M58 42 H92','url(#woodL)',2)+S('M92 42 V88','#4A2A12',3.6)+
 P('M64 43 H90 V74 Q86 80 82 74 Q78 82 74 74 Q70 82 66 74 Q64 78 64 74Z','url(#netG)','#3A5A58',2.2,'opacity=".92"')+
 ''.join(S(f'M{x} 44 L{x+4} 78','#3A5A58',1.2,.75) for x in (68,74,80,86))+''.join(S(f'M65 {y} H89','#3A5A58',1.2,.75) for y in (52,60,68))+
 ''.join(C(x,42,2.4,'url(#coral)','#7A2A1C',1.2) for x in (66,74,82,90))+
 C(78,84,2.6,'#fff',None,0,.35)+star4(86,24,3,'#FFF3CF'))
A['bld-lamp']=svg(COM,
 shadow(46,90,42,5)+
 P('M22 56 H68 V88 H22Z','url(#wall)','#5A4630',3)+S('M22 78 H68','#BFA982',1.8)+
 P('M16 60 L45 28 L74 60Z','url(#coral)','#6E2416',3)+S('M26 56 L45 34','#FFD9CB',2.6,.8)+S('M26 56 H64 M34 48 H56','#9E2E1C',1.6,.6)+
 P('M58 30 H66 V46 H58Z','url(#stoneF)','#2A3150',2.2)+
 windowv(26,64,12,12)+
 P('M46 88 V70 Q52 63 58 70 V88Z','#8A5530','#3A2010',2.4)+C(55,80,1.4,'url(#brass)')+
 # ladder
 '<g>'+S('M8 88 L18 46','#4A2A12',5)+S('M8 88 L18 46','url(#woodL)',2.4)+S('M16 88 L26 48','#4A2A12',5)+S('M16 88 L26 48','url(#woodL)',2.4)+
 ''.join(S(f'M{8+8*0+(88-y)*(10/42)*0.0+ (88-y)*0.238:.1f} {y} L{16+(88-y)*0.238:.1f} {y}','#4A2A12',3) for y in (80,70,60,52))+'</g>'+
 # bracket + chain + big lantern sign
 S('M68 50 H86','#141A30',4.4)+S('M68 50 H86','#6C7AA6',1.8)+S('M68 58 L78 50','#141A30',3.4)+
 S('M82 50 V58','#8D9AC0',1.8)+
 lantern(82,69,1.15)+
 star4(90,44,3,'#FFF3CF'))
A['bld-seawall']=svg(COM+lg('wave',[(0,'#BDEBFF'),(.5,'#5FB8E8'),(1,'#2A6FB0')],0,0,0,1)+lg('wallT',[(0,'#E3E8F5'),(1,'#A9B2D0')],0,0,1,1),
 shadow(48,90,44,4,.4)+
 # wall face (bowed)
 P('M6 58 Q48 38 90 58 V82 Q48 62 6 82Z','url(#stoneF)','#2A3150',3)+
 S('M6 68 Q48 48 90 68 M6 76 Q48 56 90 76','#4A5274',1.8,.7)+
 ''.join(S(f'M{x} {y1} v{h}','#4A5274',1.8,.7) for x,y1,h in [(22,55,10),(40,50,10),(58,50,10),(76,55,10),(14,70,6),(31,66,6),(49,64,6),(67,66,6),(83,70,6)])+
 # cap
 P('M4 54 Q48 32 92 54 V62 Q48 40 4 62Z','url(#wallT)','#2A3150',3)+S('M10 54 Q40 40 66 42','#fff',2.6,.7)+
 lantern(18,40,.6)+
 # sea + wave
 P('M4 86 Q20 80 40 84 Q56 76 64 60 Q68 44 80 42 Q94 44 92 54 Q88 50 84 54 Q82 60 84 66 Q90 76 92 86 Q48 94 4 86Z','url(#wave)','#1F5A94',3)+
 P('M64 60 Q68 44 80 42 Q94 44 92 54 Q88 50 84 54 Q80 50 74 52 Q68 54 64 60Z','#fff','#8FB8D8',2.4)+
 S('M70 50 Q74 46 80 46','#fff',2.6,.9)+
 S('M10 84 Q24 80 38 84 M44 86 Q56 82 70 86','#fff',2.4,.7)+
 ''.join(C(x,y,r,'#fff',None,0,.9) for x,y,r in [(88,38,2.4),(94,46,1.8),(76,36,2),(66,42,1.6),(92,32,1.4)]))
A['bld-shipwright']=svg(COM,
 shadow(48,90,44,4,.4)+
 # slipway rails
 S('M4 84 L56 76','#4A2A12',5)+S('M4 84 L56 76','url(#woodL)',2.2)+
 S('M8 74 L56 68','#4A2A12',4)+S('M8 74 L56 68','url(#woodL)',1.8)+
 ''.join(S(f'M{x} {80-(x-4)*0.15:.0f} v6','#4A2A12',3.6) for x in (10,24,38,52))+
 # hull (planked bottom, bare ribs above)
 ''.join(S(f'M{x} 64 Q{x-2} 50 {x+(-4 if x<30 else 4)} 38','#4A2A12',4.6)+S(f'M{x} 64 Q{x-2} 50 {x+(-4 if x<30 else 4)} 38','url(#woodL)',2.2) for x in (16,26,36,46))+
 P('M6 56 Q8 70 26 72 L48 70 Q56 66 58 52 L50 60 Q30 66 12 58Z','url(#wood)','#4A2A12',3)+
 S('M10 62 Q30 68 54 60 M14 67 Q32 71 48 66','#6E4427',1.8,.8)+hl('M10 58 Q26 62 46 57',2,.5,'#FFE7C2')+
 S('M6 56 L4 42','#4A2A12',4.6)+S('M6 56 L4 42','url(#woodL)',2.2)+
 # shed
 P('M62 50 H92 V86 H62Z','url(#woodV)','#4A2A12',3)+''.join(S(f'M{x} 52 V84','#6E4427',1.6,.8) for x in (69,76,84))+
 P('M56 52 L77 28 L98 52Z','url(#rfB)','#14365A',3)+S('M64 48 L77 34','#A8D8F5',2.4,.8)+
 P('M68 86 V68 Q77 60 86 68 V86Z','#3A2010','#2A1608',2)+'<circle cx="77" cy="76" r="14" fill="url(#halo)"/>'+
 windowv(70,40,14,9,False)+
 P('M72 86 V72 Q77 66 82 72 V86Z','url(#lampG)','none',0,'opacity=".9"')+
 # mallet
 S('M88 88 L92 78','#4A2A12',3)+R(86,74,10,6,'url(#woodL)','#4A2A12',2,2,'transform="rotate(-20 91 77)"')+
 star4(40,20,3,'#FFF3CF'))
# ================= LENS BADGES =================
def badge(sym,glow=True):
    return (shadow(48,89,30,4,.45)+
      C(48,47,41,'url(#brass)','#5B3A14',3)+
      C(48,47,35,'none','#A8691E',2,.8)+
      C(48,47,33,'url(#lensG)','#3A2A10',2.4)+
      '<circle cx="48" cy="47" r="30" fill="url(#lensGlow)"/>'+
      sym+
      S('M20 38 Q26 24 40 19','#fff',3.4,.65)+S('M14 36 Q16 28 20 24','#FFF4D0',2.4,.8)+
      ''.join(C(48+38*math.cos(a),47+38*math.sin(a),1.5,'#5B3A14',None,0,.8) for a in [i*math.pi/3 for i in range(6)]))
BD=lg('lensG',[(0,'#4E6CB4'),(1,'#1E2F66')],0,0,1,1)+rg('lensGlow',[(0,'#FFD98A',.3),(1,'#FFD98A',0)])
def flame(x,y,s=1,fill='url(#coral)'):
    return (f'<g transform="translate({x} {y}) scale({s})">'+P('M0 -22 Q16 -6 12 8 Q10 18 0 18 Q-10 18 -12 8 Q-13 -2 -5 -8 Q-4 -2 0 -2 Q-2 -12 0 -22Z',fill,'#7A2A1C',2)+
      P('M0 -6 Q8 2 6 10 Q4 15 0 15 Q-5 15 -6 10 Q-6 4 0 -6Z','url(#lampG)','none',0)+'</g>')
def bell(x,y,s=1,fill='url(#brass)',c='#5B3A14'):
    return (f'<g transform="translate({x} {y}) scale({s})">'+C(0,-14,2.6,fill,c,1.6)+
      P('M-14 10 Q-8 6 -8 -3 Q-8 -13 0 -14 Q8 -13 8 -3 Q8 6 14 10Z',fill,c,2.2)+hl('M-4 -8 Q-5 -2 -5 3',2,.8,'#FFF4D0')+
      R(-15,9,30,4,fill,c,1.8,2)+C(0,15,3,fill,c,1.6)+'</g>')
def arrowarc(cx,cy,r,a0,a1,w=3.4,col='#FFE7A3'):
    x0=cx+r*math.cos(a0);y0=cy+r*math.sin(a0);x1=cx+r*math.cos(a1);y1=cy+r*math.sin(a1)
    d=f'M{x0:.1f} {y0:.1f} A{r} {r} 0 {1 if (a1-a0)>math.pi else 0} 1 {x1:.1f} {y1:.1f}'
    ta=a1+math.pi/2
    hx=x1+6*math.cos(ta);hy=y1+6*math.sin(ta)
    b1=(x1+5.5*math.cos(a1),y1+5.5*math.sin(a1)); b2=(x1-5.5*math.cos(a1),y1-5.5*math.sin(a1))
    return S(d,'#3A2A10',w+2.4)+S(d,col,w)+f'<path d="M{hx:.1f} {hy:.1f} L{b1[0]:.1f} {b1[1]:.1f} L{b2[0]:.1f} {b2[1]:.1f}Z" fill="{col}" {ln("#3A2A10",1.6)}/>'
A['lens-flash3']=svg(COM+BD,badge(
 ''.join(f'<circle cx="{x}" cy="{y}" r="17" fill="url(#halo)"/>'+C(x,y,8.5,'url(#lampG)','#5B3A14',2.2)+C(x-2.4,y-2.6,2.4,'#fff',None,0,.9) for x,y in [(48,33),(34,58),(62,58)])+
 S('M48 20 V16 M23 56 L19 58 M73 56 L77 58','#FFE7A3',2.4,.8)))
A['lens-recharge']=svg(COM+BD,badge(
 arrowarc(48,47,26,-2.7,-0.5)+arrowarc(48,47,26,0.45,2.65)+
 lantern(48,47,1.15)))
A['lens-cone']=svg(COM+BD+lg('cone',[(0,'#FFF3CF',.95),(1,'#FFD98A',.12)],0,1,0,0),badge(
 P('M48 66 L16 30 Q48 18 80 30Z','url(#cone)','none',0)+
 P('M48 66 L30 34 Q48 28 66 34Z','#FFF8E0','none',0,'opacity=".6"')+
 S('M16 30 L48 66 L80 30','#FFE7A3',2,.8)+
 R(40,62,16,10,'url(#brass)','#5B3A14',2,3)+C(48,64,3.2,'url(#lampG)')+
 S('M22 26 L16 22 M74 26 L80 22','#FFE7A3',3)+S('M16 22 H22 M80 22 H74','none',0)))
A['lens-burn']=svg(COM+BD,badge(
 '<circle cx="48" cy="47" r="22" fill="url(#halo)"/>'+
 R(32,20,32,5,'url(#brass)','#5B3A14',2,2)+R(32,70,32,5,'url(#brass)','#5B3A14',2,2)+
 P('M36 25 H60 Q60 40 48 46 Q36 40 36 25Z','#BDE4FF','#2A3150',2,'fill-opacity=".45"')+
 P('M36 70 H60 Q60 54 48 48 Q36 54 36 70Z','#BDE4FF','#2A3150',2,'fill-opacity=".35"')+
 flame(48,58,.85)+
 S('M48 30 V46','#FFD98A',2.2,.9)+C(48,30,2.4,'#FFD98A')+
 S('M39 28 Q40 36 45 40','#fff',1.8,.7)))
A['lens-lens']=svg(COM+BD+rg('hot',[(0,'#FFFFFF'),(.3,'#FFE08A'),(.65,'#FF8A3C'),(1,'#D2402A')],.4,.38,.7),badge(
 '<circle cx="48" cy="47" r="30" fill="url(#halo)" opacity=".5"/>'+
 C(48,47,19,'url(#brass)','#5B3A14',2.6)+C(48,47,14.5,'url(#hot)','#7A2A1C',2)+
 C(48,47,9,'none','#fff',1.6,.7)+C(48,47,3,'#fff')+S('M38 40 Q41 35 46 34','#fff',2.6,.9)+
 S('M30 22 q-4 -4 0 -8 q4 -4 0 -8','#FF9C6A',2.6,.85)+S('M48 18 q-4 -4 0 -8','#FFB547',2.6,.8)+S('M66 22 q4 -4 0 -8','#FF9C6A',2.6,.85)+
 S('M26 72 q4 4 8 0 q4 -4 8 0 M54 72 q4 4 8 0 q4 -4 8 0','#FF9C6A',2.4,.8)))
A['lens-bell']=svg(COM+BD,badge(
 arrowarc(48,47,27,0.2,2.4,3.2)+
 bell(46,48,1.5)+C(46,67,0.1,'none')+
 star4(72,26,4,'#FFF3CF')))
A['lens-stun']=svg(COM+BD,badge(
 bell(48,56,1.75,'url(#brass)')+
 '<g>'+star5(30,24,8)+star5(48,16,7)+star5(66,24,8)+'</g>'+
 S('M20 40 Q16 34 20 30 M76 40 Q80 34 76 30','#FFE7A3',2.4,.8)+
 star4(25,48,3,'#FFF3CF')+star4(72,50,3,'#FFF3CF')))
def gear(cx,cy,ro,ri,n=10):
    pts=[]
    for i in range(n):
        a=i*2*math.pi/n; w=math.pi/n*.5
        for aa,rr in [(a-w*1.1,ri),(a-w*.7,ro),(a+w*.7,ro),(a+w*1.1,ri)]:
            pts.append(f'{cx+rr*math.cos(aa):.1f} {cy+rr*math.sin(aa):.1f}')
    return f'<path d="M{" L".join(pts)}Z" fill="url(#brass)" {ln("#5B3A14",2.4)}/>'
A['lens-keeper']=svg(COM+BD,badge(
 gear(48,47,27,21)+C(48,47,15,'#7A4A18','#5B3A14',2)+
 '<circle cx="48" cy="47" r="14" fill="url(#halo)"/>'+C(48,47,10,'url(#lampG)','#5B3A14',2)+
 S('M48 47 V37 M48 47 L56 52','#5B3A14',3)+C(48,47,2.2,'#5B3A14')+
 S('M33 33 Q38 26 46 24','#FFF4D0',2.6,.9)))
os.makedirs(OUT,exist_ok=True)
for k,v in A.items():
    open(os.path.join(OUT,k+'.svg'),'w').write(v)
print(len(A),'files',max(len(v) for v in A.values()))
