# Lantern Coast v2 effects + street lamp + Old Fog boss. stdlib only.
# usage: python3 gen_fx.py [outdir]   (default ../../assets)
import os, sys, math
OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","assets")
A={}
def svg(w,h,defs,body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><defs>{defs}</defs>{body}</svg>\n'
def lg(id_,stops,x1=0,y1=0,x2=0,y2=1,units=''):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a is not None else '') + '/>' for o,c,*r in stops for a in [r[0] if r else None])
    return f'<linearGradient id="{id_}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"{units}>{s}</linearGradient>'
def rg(id_,stops,cx=.5,cy=.5,r=.5,fx=None,fy=None,units=''):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a is not None else '') + '/>' for o,c,*r_ in stops for a in [r_[0] if r_ else None])
    f=f' fx="{fx}" fy="{fy}"' if fx is not None else ''
    return f'<radialGradient id="{id_}" cx="{cx}" cy="{cy}" r="{r}"{f}{units}>{s}</radialGradient>'
def blur(id_,sd): return f'<filter id="{id_}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="{sd}"/></filter>'
BLUR=blur('blur',3)+blur('blur1',1.2)
def shadow(cx,cy,rx,ry,o=.45): return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#0B1530" opacity="{o}" filter="url(#blur)"/>'
L='stroke-linejoin="round" stroke-linecap="round"'
def ln(c,w=3): return f'stroke="{c}" stroke-width="{w}" {L}'
BRASS = lg('brass',[(0,'#FFE7A3'),(.45,'#F2B648'),(1,'#A8691E')],0,0,1,1)
STEEL = lg('steel',[(0,'#FFFFFF'),(.5,'#C9D3E6'),(1,'#7D8AA8')],0,0,1,0)
WOOD = lg('wood',[(0,'#D79B62'),(.5,'#B57843'),(1,'#7E4D2A')],0,0,1,0)
LAMP = rg('lampG',[(0,'#FFF6D6'),(.4,'#FFD98A'),(1,'#FFB547')]) + rg('halo',[(0,'#FFD98A',.75),(1,'#FFD98A',0)])
IRON = lg('iron',[(0,'#5A6488'),(.5,'#3A4466'),(1,'#222B48')],0,0,1,0)
def P(a,b): return f'{a:.1f} {b:.1f}'

# ---------------- harpoon bolt (points up) 32x80 ----------------
A['fx-harpoon']=svg(32,80, BLUR+STEEL+WOOD+BRASS+lg('tipS',[(0,'#FFFFFF'),(.5,'#D6DEEF'),(1,'#8592B0')],0,0,1,0),
 # shaft
 f'<rect x="12.5" y="26" width="7" height="44" rx="3" fill="url(#wood)" {ln("#4A2A12",2.5)}/>'
 f'<path d="M14.8 30 V66" stroke="#F0C08A" stroke-width="1.8" opacity=".8" {L}/>'
 # iron collar + binding
 f'<rect x="11" y="24" width="10" height="6" rx="2" fill="url(#brass)" {ln("#5B3A14",2)}/>'
 # barbed head: leaf blade with two swept barbs
 f'<path d="M16 2 L22 14 L29 20 L21 22 L21 28 L11 28 L11 22 L3 20 L10 14Z" fill="url(#tipS)" {ln("#2A3150",2.5)}/>'
 f'<path d="M16 6 L16 24" stroke="#7D8AA8" stroke-width="1.6" opacity=".7" {L}/>'
 f'<path d="M12 14 L15 6" stroke="#fff" stroke-width="2.4" opacity=".9" {L}/>'
 # rope tail with knot and feather flights
 f'<path d="M16 70 Q8 74 12 78 M16 70 Q24 74 20 78" fill="none" stroke="#3A2010" stroke-width="4.5" {L}/>'
 f'<path d="M16 70 Q8 74 12 78 M16 70 Q24 74 20 78" fill="none" stroke="#F4E8CC" stroke-width="2" {L}/>'
 f'<path d="M12.5 54 L5 62 L6 70 L12.5 66Z M19.5 54 L27 62 L26 70 L19.5 66Z" fill="#FFB199" {ln("#9E2E1C",2)}/>'
 f'<circle cx="16" cy="70" r="3" fill="#F4E8CC" {ln("#3A2010",1.8)}/>')

# ---------------- net from above 96x96 ----------------
def net():
    cx=cy=48; R=38
    mesh=''
    for i in range(-3,4):
        d=i*18
        mesh+=f'M{cx-60} {cy+d-60} L{cx+60} {cy+d+60} M{cx-60} {cy-d+60} L{cx+60} {cy-d-60} '
    knots=''
    for i in range(-4,5):
        for j in range(-4,5):
            x=cx+(i+j)*6.5; y=cy+(i-j)*6.5
            if (i+j)%2==0 and math.hypot(x-cx,y-cy)<R-3 and False: pass
    # lattice intersections of the two diagonal families
    for i in range(-3,4):
        for j in range(-3,4):
            x=cx+(i*18 - j*18)/2 + 0; y=cy+(i*18 + j*18)/2
            if math.hypot(x-cx,y-cy)<R-2:
                knots+=f'<circle cx="{x:.0f}" cy="{y:.0f}" r="3" fill="#FFF4D8" stroke="#2A5E5A" stroke-width="1.2"/>'
    corks=''
    for k in range(12):
        a=k*math.pi/6+.2; x=cx+(R+1)*math.cos(a); y=cy+(R+1)*math.sin(a)
        corks+=(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="6.2" ry="4.4" transform="rotate({math.degrees(a)+90:.0f} {x:.1f} {y:.1f})" fill="url(#cork)" {ln("#6B3E1C",1.8)}/>'
                f'<ellipse cx="{x-1.2*math.cos(a)-1:.1f}" cy="{y-1.2*math.sin(a)-1.2:.1f}" rx="2" ry="1.1" transform="rotate({math.degrees(a)+90:.0f} {x:.1f} {y:.1f})" fill="#FFE2B8" opacity=".8"/>')
    return (BLUR+rg('netF',[(0,'#E9FFF6',.55),(.8,'#9FF0DF',.4),(1,'#5FD6C2',.35)])+lg('cork',[(0,'#F3C48A'),(1,'#B97A3C')],0,0,1,1)+
     f'<clipPath id="cl"><circle cx="{cx}" cy="{cy}" r="{R}"/></clipPath>',
     f'<circle cx="{cx}" cy="{cy}" r="{R+4}" fill="#0B1530" opacity=".25" filter="url(#blur)"/>'
     f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="url(#netF)"/>'
     f'<g clip-path="url(#cl)"><path d="{mesh}" stroke="#2A5E5A" stroke-width="4" fill="none" opacity=".8"/><path d="{mesh}" stroke="#F4EBD8" stroke-width="2" fill="none"/></g>'
     f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="none" stroke="#2A5E5A" stroke-width="5"/><circle cx="{cx}" cy="{cy}" r="{R}" fill="none" stroke="#FFF4D8" stroke-width="2.4"/>'
     + knots + corks +
     f'<path d="M22 30 A32 32 0 0 1 40 17" fill="none" stroke="#fff" stroke-width="3" opacity=".7" {L}/>')
d,b=net(); A['fx-net']=svg(96,96,d,b)

# ---------------- mortar burst 192x192 ----------------
def star(cx,cy,n,r1,r2,rot=0,wob=0):
    pts=[]
    for i in range(n*2):
        r=r1 if i%2==0 else r2
        if i%2==0 and wob: r*=1+wob*((i//2)%3-1)*.5
        a=rot+i*math.pi/n
        pts.append(P(cx+r*math.cos(a),cy+r*math.sin(a)))
    return 'M'+' L'.join(pts)+'Z'
def burst():
    c=96; body=''
    # smoke puffs
    for x,y,r in [(34,136,17),(156,130,15),(48,52,13),(150,58,14),(100,168,12)]:
        body+=f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#smoke)" {ln("#5A5878",2)} opacity=".8"/>'
    body+=f'<circle cx="{c}" cy="{c}" r="90" fill="url(#bhalo)"/>'
    body+=f'<path d="{star(c,c,10,86,50,.1,.18)}" fill="url(#bC)" {ln("#8E2E1C",3.5)}/>'
    body+=f'<path d="{star(c,c,10,70,40,.1+math.pi/10)}" fill="url(#bG)" {ln("#B2661A",3)}/>'
    body+=f'<path d="{star(c,c,10,48,32,.1)}" fill="url(#bW)"/>'
    body+=f'<circle cx="{c}" cy="{c}" r="24" fill="#fff" opacity=".95"/>'
    body+=f'<path d="M72 78 A28 28 0 0 1 90 68" stroke="#fff" stroke-width="4" fill="none" opacity=".9" {L}/>'
    for k in range(9):
        a=k*2*math.pi/9+.3; r1=92; r2=92+0
        x=c+r1*math.cos(a)*.99; y=c+r1*math.sin(a)*.99
        x0=c+70*math.cos(a); y0=c+70*math.sin(a)
        body+=f'<path d="M{P(x0,y0)} L{P(x,y)}" stroke="#FFD98A" stroke-width="3.5" opacity=".9" {L}/><circle cx="{x:.1f}" cy="{y:.1f}" r="3.6" fill="#FFF6D6" {ln("#C2452F",1.5)}/>'
    return (BLUR+rg('smoke',[(0,'#E6E0F5'),(1,'#9A94BF')],.4,.35,.7)+rg('bhalo',[(0,'#FFB547',.55),(1,'#FF7A59',0)])+
      rg('bC',[(0,'#FFC2A8'),(.6,'#FF7A59'),(1,'#C2452F')])+rg('bG',[(0,'#FFF6D6'),(.5,'#FFD98A'),(1,'#F2A53E')])+rg('bW',[(0,'#FFFFFF'),(1,'#FFF2C8')]),body)
d,b=burst(); A['fx-burst']=svg(192,192,d,b)

# ---------------- bell ring 256x256 ----------------
def bellring():
    c=128; body=''
    body+=f'<circle cx="{c}" cy="{c}" r="98" fill="none" stroke="#FFB547" stroke-width="26" opacity=".5" filter="url(#blur)"/>'
    body+=f'<circle cx="{c}" cy="{c}" r="98" fill="none" stroke="#FFD98A" stroke-width="12" opacity=".9"/>'
    body+=f'<circle cx="{c}" cy="{c}" r="98" fill="none" stroke="#FFF6D6" stroke-width="4.5"/>'
    body+=f'<circle cx="{c}" cy="{c}" r="98" fill="none" stroke="#C98A2A" stroke-width="1.8" opacity=".6" transform="rotate(0)" stroke-dasharray="1 0" />'.replace('stroke="#C98A2A" stroke-width="1.8"','stroke="#C98A2A" stroke-width="0"')
    body+=f'<circle cx="{c}" cy="{c}" r="76" fill="none" stroke="#FFD98A" stroke-width="7" opacity=".4"/>'
    body+=f'<circle cx="{c}" cy="{c}" r="76" fill="none" stroke="#FFF6D6" stroke-width="2.5" opacity=".6"/>'
    body+=f'<circle cx="{c}" cy="{c}" r="52" fill="none" stroke="#FFD98A" stroke-width="3" opacity=".22"/>'
    for k in range(8):
        a=k*math.pi/4+math.pi/8
        for off,w,o in [(0,6,.95),(0,6,0)]:
            pass
        r=118; sp=.17
        x1=c+r*math.cos(a-sp); y1=c+r*math.sin(a-sp); x2=c+r*math.cos(a+sp); y2=c+r*math.sin(a+sp)
        body+=f'<path d="M{P(x1,y1)} A{r} {r} 0 0 1 {P(x2,y2)}" fill="none" stroke="#FFD98A" stroke-width="7" opacity=".95" {L}/>'
        r=125; sp=.12
        x1=c+r*math.cos(a-sp); y1=c+r*math.sin(a-sp); x2=c+r*math.cos(a+sp); y2=c+r*math.sin(a+sp)
        body+=f'<path d="M{P(x1,y1)} A{r} {r} 0 0 1 {P(x2,y2)}" fill="none" stroke="#FFE7A3" stroke-width="5" opacity=".6" {L}/>'
    return (blur('blur',6),body)
d,b=bellring(); A['fx-bell-ring']=svg(256,256,d,b)

# ---------------- flare shell 48x48 ----------------
A['fx-flare']=svg(48,48, BLUR+rg('fh',[(0,'#FFB547',.8),(.5,'#FF7A59',.35),(1,'#FF7A59',0)])+rg('fb',[(0,'#FFFFFF'),(.35,'#FFE7A3'),(.75,'#FF9C5A'),(1,'#E8553A')],.4,.38,.62)+lg('tr',[(0,'#FFD98A',0),(1,'#FFE7A3',.95)],0,1,1,0),
 f'<circle cx="26" cy="22" r="22" fill="url(#fh)"/>'
 f'<path d="M4 44 Q14 34 24 24 L30 30 Q18 34 4 44Z" fill="url(#tr)"/>'
 f'<path d="M8 38 Q16 30 22 26" stroke="#fff" stroke-width="2" opacity=".8" fill="none" {L}/>'
 f'<circle cx="8" cy="30" r="1.8" fill="#FFD98A"/><circle cx="14" cy="44" r="1.6" fill="#FFB199"/>'
 f'<circle cx="27" cy="21" r="11" fill="url(#fb)" {ln("#C2452F",1.8)}/>'
 f'<circle cx="23.5" cy="17.5" r="3.4" fill="#fff" opacity=".95"/>')

# ---------------- beam 512x256 ----------------
A['fx-beam']=svg(512,256, blur('blur',8)+lg('bm',[(0,'#FFF1C4',.9),(.35,'#FFD98A',.5),(1,'#FFD98A',0)],0,0,1,0)+lg('bm2',[(0,'#FFFFFF',.95),(.5,'#FFE7A3',.35),(1,'#FFE7A3',0)],0,0,1,0),
 f'<path d="M0 128 L512 8 Q526 128 512 248Z" fill="url(#bm)" filter="url(#blur)"/>'
 f'<path d="M0 128 L512 8 Q526 128 512 248Z" fill="url(#bm)" opacity=".7"/>'
 f'<path d="M0 128 L420 52 Q436 128 420 204Z" fill="url(#bm2)" opacity=".7" filter="url(#blur)"/>'
 f'<path d="M0 128 L300 96 L300 160Z" fill="url(#bm2)" opacity=".85"/>'
 f'<circle cx="6" cy="128" r="14" fill="#FFF6D6" opacity=".9" filter="url(#blur)"/>')

# ---------------- street lamp 64x128 ----------------
A['decor-lamp']=svg(64,128, BLUR+BRASS+LAMP+IRON+lg('lpost',[(0,'#6E7BA3'),(.45,'#3E4870'),(1,'#1E2640')],0,0,1,0)+lg('stoneF',[(0,'#C6CCE2'),(.5,'#9AA2C2'),(1,'#5A6284')],0,0,1,1),
 shadow(32,120,22,5,.55)+
 f'<circle cx="32" cy="30" r="30" fill="url(#halo)"/>'
 # footing
 f'<path d="M14 118 L18 106 H46 L50 118 Q32 124 14 118Z" fill="url(#stoneF)" {ln("#2A3150",2.5)}/>'
 f'<path d="M20 110 H34" stroke="#E3E8F5" stroke-width="2.2" opacity=".6" {L}/>'
 # post
 f'<path d="M28 106 Q29 80 29 58 H35 Q35 80 36 106Z" fill="url(#lpost)" {ln("#141A30",2.5)}/>'
 f'<path d="M30.5 100 V62" stroke="#9AA8D0" stroke-width="1.8" opacity=".8" {L}/>'
 f'<rect x="23" y="94" width="18" height="8" rx="3" fill="url(#lpost)" {ln("#141A30",2.5)}/>'
 f'<rect x="26" y="66" width="12" height="6" rx="2.5" fill="url(#brass)" {ln("#5B3A14",2)}/>'
 # side scroll bracket
 f'<path d="M35 80 Q50 80 50 66 Q50 60 45 61" fill="none" stroke="#141A30" stroke-width="5" {L}/><path d="M35 80 Q50 80 50 66 Q50 60 45 61" fill="none" stroke="#6C7AA6" stroke-width="2" {L}/>'
 # lantern head
 f'<rect x="26" y="54" width="12" height="6" rx="2" fill="url(#brass)" {ln("#5B3A14",2)}/>'
 f'<path d="M16 22 L32 4 L48 22Z" fill="url(#brass)" {ln("#5B3A14",3)}/>'
 f'<path d="M23 19 L31 10" stroke="#FFF4D0" stroke-width="2.5" opacity=".85" {L}/>'
 f'<circle cx="32" cy="4" r="3.4" fill="url(#brass)" {ln("#5B3A14",2)}/>'
 f'<path d="M19 22 H45 L42 52 H22Z" fill="url(#lampG)" {ln("#5B3A14",3)}/>'
 f'<path d="M32 22 V52" stroke="#A8691E" stroke-width="2.4"/>'
 f'<rect x="24" y="26" width="5" height="16" rx="2.5" fill="#fff" opacity=".85"/>'
 f'<rect x="17" y="50" width="30" height="6" rx="2.5" fill="url(#brass)" {ln("#5B3A14",2.5)}/>')

# ---------------- The Old Fog 192x144 ----------------
def oldfog():
    defs=(BLUR+
      '<radialGradient id="og" cx="60" cy="30" r="150" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#F0FAFA"/><stop offset=".3" stop-color="#AFC6D6"/><stop offset=".65" stop-color="#7A7EB0"/><stop offset="1" stop-color="#46447C"/></radialGradient>'+
      rg('olobe',[(0,'#FFFFFF',.8),(1,'#DDEBF2',0)])+
      rg('oglow',[(0,'#5FD6C2',.3),(1,'#5FD6C2',0)])+
      rg('oeye',[(0,'#FFFFFF'),(.45,'#BFFFF6'),(1,'#5FD6C2')])+rg('oeyeg',[(0,'#9FF0DF',.9),(1,'#9FF0DF',0)])+rg('oeyeG',[(0,'#FFF6D6'),(.5,'#FFD98A'),(1,'#F2A53E')])+rg('oeyegG',[(0,'#FFD98A',.9),(1,'#FFD98A',0)])+
      lg('oiron',[(0,'#9AA9BE'),(1,'#3A455C')],0,0,1,1)+lg('obrass',[(0,'#CDB878'),(.5,'#8A7842'),(1,'#4A3E22')],0,0,1,1)+
      lg('otail',[(0,'#C4D6E6',.95),(1,'#9AAAE0',0)],0,0,1,0)+lg('obelly',[(0,'#7C86B8'),(1,'#2E2C58')],0,0,0,1))
    lobes=[(48,90,34),(68,114,24),(92,88,38),(118,58,38),(142,86,32),(92,50,24),(152,56,22),(130,108,26),(160,102,20)]
    b=f'<ellipse cx="94" cy="74" rx="94" ry="64" fill="url(#oglow)"/>'
    b+='<ellipse cx="92" cy="134" rx="72" ry="7" fill="#0B1530" opacity=".45" filter="url(#blur)"/>'
    for d_,w in [('M168 52 C180 48 188 40 186 24',10),('M178 82 C186 78 190 70 188 58',9),('M172 108 C182 108 190 102 190 92',8),('M150 124 C166 128 182 122 188 112',7)]:
        b+=f'<path d="{d_}" fill="none" stroke="#2C2A5C" stroke-width="{w+5}" {L}/><path d="{d_}" fill="none" stroke="url(#otail)" stroke-width="{w}" {L}/>'
    for x,y,r in lobes: b+=f'<circle cx="{x}" cy="{y}" r="{r}" fill="#2C2A5C" stroke="#2C2A5C" stroke-width="7"/>'
    for x,y,r in lobes: b+=f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#og)"/>'
    b+='<path d="M40 112 Q96 136 150 116 Q140 128 96 130 Q50 130 40 112Z" fill="url(#obelly)" opacity=".5"/>'
    for x,y,r in [lobes[2],lobes[3],lobes[4],lobes[7]]: b+=f'<circle cx="{x-r*.2:.0f}" cy="{y-r*.3:.0f}" r="{r*.55:.0f}" fill="url(#olobe)"/>'
    b+='<path d="M20 78 Q26 56 52 50" fill="none" stroke="#fff" stroke-width="4.5" opacity=".85" '+L+'/>'
    b+='<path d="M106 28 Q122 22 138 32" fill="none" stroke="#fff" stroke-width="4" opacity=".7" '+L+'/>'
    b+='<path d="M104 96 Q124 88 138 98 M150 66 Q160 70 162 80" fill="none" stroke="#46447C" stroke-width="3" opacity=".45" '+L+'/>'
    # brow, mouth, teeth
    b+='<path d="M20 74 Q36 62 58 72 L58 80 Q40 72 22 84Z M64 78 Q80 66 98 78 L96 86 Q80 78 66 88Z" fill="#2C2A5C" opacity=".9"/>'
    b+='<path d="M22 108 Q40 118 62 110 Q76 106 88 112" fill="none" stroke="#1A1840" stroke-width="4" '+L+'/>'
    for x in (34,48,62): b+=f'<path d="M{x} 113 l3 8 l3 -8Z" fill="#F4F0FF" {ln("#1A1840",1.5)}/>'
    for x,y,r in [(38,90,10),(74,92,8.5)]:
        b+=(f'<circle cx="{x}" cy="{y}" r="{r*2.2:.0f}" fill="url(#oeyeg)"/><ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r*1.1:.1f}" fill="url(#oeye)" {ln("#14284A",2.4)}/>'
            f'<ellipse cx="{x+1}" cy="{y+1}" rx="{r*.32:.1f}" ry="{r*.8:.1f}" fill="#10264A"/><circle cx="{x-r*.35:.1f}" cy="{y-r*.4:.1f}" r="{r*.25:.1f}" fill="#fff"/>')
    for x,y,r in [(44,62,4.6),(60,56,5.4),(76,62,4.6)]:
        b+=(f'<circle cx="{x}" cy="{y}" r="{r*2.4:.0f}" fill="url(#oeyegG)"/><ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r*1.1:.1f}" fill="url(#oeyeG)" {ln("#5B3A14",1.6)}/><ellipse cx="{x}" cy="{y}" rx="{r*.28:.1f}" ry="{r*.8:.1f}" fill="#3A2810"/>')
    # crown chain draped over the hump with drowned lanterns
    chain='M86 38 Q120 68 160 40'
    b+=f'<path d="{chain}" fill="none" stroke="#141A30" stroke-width="7" {L}/><path d="{chain}" fill="none" stroke="url(#oiron)" stroke-width="4" stroke-dasharray="6 3" {L}/>'
    def dead(x,y,s):
        return (f'<path d="M{x} {y-12*s:.1f} V{y-8*s:.1f}" stroke="#141A30" stroke-width="3" {L}/>'
          f'<path d="M{x-8*s:.1f} {y-7*s:.1f} L{x} {y-14*s:.1f} L{x+8*s:.1f} {y-7*s:.1f}Z" fill="url(#obrass)" {ln("#1E1A0C",2)}/>'
          f'<rect x="{x-6*s:.1f}" y="{y-7*s:.1f}" width="{12*s:.1f}" height="{14*s:.1f}" rx="{3*s:.1f}" fill="#2D3C52" {ln("#1E1A0C",2)}/>'
          f'<path d="M{x-3*s:.1f} {y-5*s:.1f} V{y+4*s:.1f}" stroke="#8FB0C8" stroke-width="{2*s:.1f}" opacity=".7" {L}/>'
          f'<circle cx="{x+1.5*s:.1f}" cy="{y+1*s:.1f}" r="{1.8*s:.1f}" fill="#9FF0DF" opacity=".85"/>'
          f'<rect x="{x-7*s:.1f}" y="{y+6*s:.1f}" width="{14*s:.1f}" height="{3*s:.1f}" rx="1.5" fill="url(#obrass)" {ln("#1E1A0C",1.5)}/>'
          f'<circle cx="{x+6*s:.1f}" cy="{y+10*s:.1f}" r="{2.2*s:.1f}" fill="#8FB89A"/>')
    b+=dead(100,62,1.5)+dead(122,68,1.6)+dead(146,56,1.5)
    ax,ay=96,126
    an=f'M{ax} {ay-10} V{ay+10} M{ax-9} {ay-3} H{ax+9} M{ax-11} {ay+3} Q{ax} {ay+18} {ax+11} {ay+3}'
    b+=(f'<path d="{an}" fill="none" stroke="#141A30" stroke-width="6.5" {L}/><path d="{an}" fill="none" stroke="#9AA9BE" stroke-width="3" {L}/>'
        f'<circle cx="{ax}" cy="{ay-12}" r="3.4" fill="none" stroke="#141A30" stroke-width="3"/><circle cx="{ax+6}" cy="{ay+7}" r="2.2" fill="#8FB89A"/><circle cx="{ax-7}" cy="{ay+1}" r="1.8" fill="#D6E6D6"/>')
    return defs,'<g transform="translate(-7 0)">'+b+'</g>'
d,b=oldfog(); A['enemy-oldfog']=svg(192,144,d,b)

for k,v in A.items():
    open(os.path.join(OUT,k+'.svg'),'w').write(v)
    print(k,len(v))
