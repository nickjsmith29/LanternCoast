import os, sys
OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","assets")
def svg(w,h,defs,body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><defs>{defs}</defs>{body}</svg>\n'
def lg(id_,stops,x1=0,y1=0,x2=0,y2=1):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o,c in stops)
    return f'<linearGradient id="{id_}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{s}</linearGradient>'
def rg(id_,stops,cx=.5,cy=.5,r=.5,fx=None,fy=None):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o,c in stops)
    f=f' fx="{fx}" fy="{fy}"' if fx is not None else ''
    return f'<radialGradient id="{id_}" cx="{cx}" cy="{cy}" r="{r}"{f}>{s}</radialGradient>'
L='stroke-linejoin="round" stroke-linecap="round"'
def ln(c,w=2): return f'stroke="{c}" stroke-width="{w}" {L}'
BRASS=lg('brass',[(0,'#FFE7A3'),(.45,'#F2B648'),(1,'#A8691E')],0,0,1,1)
RIM=lg('rim',[(0,'#A8691E'),(.5,'#F2B648'),(1,'#FFE7A3')],0,0,1,1)
STEEL=lg('steel',[(0,'#FFFFFF'),(.5,'#C9D3E6'),(1,'#7D8AA8')],0,0,1,1)
WOOD=lg('wood',[(0,'#D79B62'),(.5,'#B57843'),(1,'#7E4D2A')],0,0,1,1)
CORAL=lg('coral',[(0,'#FFB199'),(.5,'#FF7A59'),(1,'#C2452F')],0,0,1,1)
RED=lg('red',[(0,'#FF9C80'),(.5,'#E8553A'),(1,'#9E2E1C')],0,0,1,1)
SEA=lg('sea',[(0,'#BDEBFF'),(.5,'#5FB8E8'),(1,'#2A6FB0')],0,0,1,1)
TEAL=lg('teal',[(0,'#9FF0DF'),(.5,'#5FD6C2'),(1,'#2A8F86')],0,0,1,1)
GRN=lg('grn',[(0,'#9BE08A'),(.5,'#4FAE5E'),(1,'#25703F')],0,0,1,1)
IRON=lg('iron',[(0,'#5A6488'),(.5,'#3A4466'),(1,'#222B48')],0,0,1,1)
FLAME=rg('flame',[(0,'#FFF6D6'),(.4,'#FFD98A'),(1,'#FFB547')])
SHADE=lg('shade',[(0,'#FFFFFF'),(1,'#000000')],0,0,0,1)
FIELDS={ # center, edge
 'harpoon':('#7C8FB0','#33415F'),'net':('#3FB3A6','#15504F'),'mortar':('#E8745A','#6A2418'),
 'bell':('#D4503A','#5A1810'),'lamppost':('#F0B84A','#6A4410'),'foghorn':('#5C8FCB','#1E3A6A'),
 'tidemill':('#4BA0C8','#1A4468'),'kelp':('#4FA85C','#15401F'),'crabpot':('#B8402E','#3E100C')}
def frame(t):
    c,e=FIELDS[t]
    return (f'<circle cx="32" cy="33.5" r="29" fill="#0B1530" opacity=".4"/>'
     f'<circle cx="32" cy="32" r="30" fill="url(#brass)" {ln("#5B3A14",2)}/>'
     f'<circle cx="32" cy="32" r="25.5" fill="url(#rim)" {ln("#5B3A14",1.2)}/>'
     f'<circle cx="32" cy="32" r="23.5" fill="url(#fld)" {ln("#2A1A0A",1.5)}/>'
     f'<path d="M12 22 A22 22 0 0 1 24 11" fill="none" stroke="#FFF4D0" stroke-width="2.5" opacity=".8" {L}/>'
     +''.join(f'<circle cx="{32+27.7*__import__("math").cos(a*3.14159/4)}" cy="{32+27.7*__import__("math").sin(a*3.14159/4)}" r="1.1" fill="#5B3A14" opacity=".7"/>' for a in range(8)))
def fld(t):
    c,e=FIELDS[t]
    return rg('fld',[(0,c),(1,e)],.4,.35,.75)
def hl(d,w=2): return f'<path d="{d}" fill="none" stroke="#fff" stroke-width="{w}" opacity=".75" {L}/>'
def glow(x,y,r,o=.6): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="#FFD98A" opacity="{o}"/>'
def bolt(x,y,s=1,rot=0,g='steel'):
    # harpoon bolt pointing up, centred x,y
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({s})">'
     f'<path d="M-2.2 -6 L0 -17 L2.2 -6 V14 H-2.2Z" fill="url(#{g})" {ln("#2A3150",1.6)}/>'
     f'<path d="M0 -17 L-6 -8 L0 -11 L6 -8Z" fill="url(#steel)" {ln("#2A3150",1.6)}/>'
     f'<path d="M-2 14 L-5 19 L0 16 L5 19 L2 14Z" fill="url(#coral)" {ln("#6E2416",1.2)}/></g>')
def shell(x,y,s=1,g='iron'):
    return (f'<g transform="translate({x} {y}) scale({s})"><circle r="9" fill="url(#{g})" {ln("#141A30",2)}/>'
     f'<rect x="-2" y="-14" width="4" height="6" rx="1.5" fill="url(#brass)" {ln("#5B3A14",1.2)}/>'
     f'<path d="M-5 -4 A6 6 0 0 1 0 -6" fill="none" stroke="#fff" stroke-width="2" opacity=".7" {L}/></g>')
def bell(x,y,s=1):
    return (f'<g transform="translate({x} {y}) scale({s})"><path d="M-12 8 Q-11 -14 0 -14 Q11 -14 12 8Z" fill="url(#brass)" {ln("#5B3A14",2)}/>'
     f'<path d="M-14 8 H14 V12 H-14Z" fill="url(#brass)" {ln("#5B3A14",2)}/><circle cy="15" r="3" fill="#5B3A14"/>'
     f'<circle cy="-16" r="3" fill="url(#brass)" {ln("#5B3A14",1.5)}/>'
     f'<path d="M-7 4 Q-7 -8 -3 -10" fill="none" stroke="#FFF4D0" stroke-width="2.4" opacity=".9" {L}/></g>')
def horn(x,y,s=1,rot=0):
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({s})"><path d="M-14 -4 H-4 L12 -12 V12 L-4 4 H-14Z" fill="url(#brass)" {ln("#5B3A14",2)}/>'
     f'<ellipse cx="12" cy="0" rx="3.5" ry="12" fill="#7A4A18" {ln("#5B3A14",2)}/>'
     f'<path d="M-4 -3 L8 -9" stroke="#FFF4D0" stroke-width="2.2" opacity=".85" {L}/></g>')
def wheel(x,y,r=14):
    sp=''.join(f'<path d="M{x} {y} L{x+r*__import__("math").cos(a*3.14159/3):.1f} {y+r*__import__("math").sin(a*3.14159/3):.1f}" {ln("#5B3A14",3.5)}/>' for a in range(6))
    return (f'<circle cx="{x}" cy="{y}" r="{r}" fill="#1E4468" {ln("#2A1A0A",2)}/>'+sp+
     f'<circle cx="{x}" cy="{y}" r="{r}" fill="none" stroke="url(#wood)" stroke-width="4"/>'
     f'<circle cx="{x}" cy="{y}" r="{r+2}" fill="none" {ln("#4A2A12",1.4)}/><circle cx="{x}" cy="{y}" r="4" fill="url(#brass)" {ln("#5B3A14",1.5)}/>')
def kelp(x,y,h,w=4,sway=5,g='grn'):
    return (f'<path d="M{x} {y} Q{x+sway} {y-h*.35} {x-sway*.4} {y-h*.6} T{x+sway*.5} {y-h}" fill="none" stroke="#143A1C" stroke-width="{w+2.4}" {L}/>'
     f'<path d="M{x} {y} Q{x+sway} {y-h*.35} {x-sway*.4} {y-h*.6} T{x+sway*.5} {y-h}" fill="none" stroke="#7FD878" stroke-width="{w}" {L}/>'
     f'<path d="M{x-w*.25} {y-3} Q{x+sway-w*.3} {y-h*.35} {x-sway*.4-w*.3} {y-h*.6}" fill="none" stroke="#D5FFC8" stroke-width="1.2" opacity=".7" {L}/>')
def pot(x,y,s=1,rot=0):
    i=f'p{int(x)}'
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({s})"><clipPath id="{i}"><path d="M-12 12 Q-13 -13 0 -13 Q13 -13 12 12Z"/></clipPath>'
     f'<path d="M-12 12 Q-13 -13 0 -13 Q13 -13 12 12Z" fill="url(#wood)"/>'
     f'<g clip-path="url(#{i})" stroke="#5A3418" stroke-width="1.6" fill="none" opacity=".8"><path d="M-14 -6 L14 22 M-14 2 L14 30 M-14 -14 L14 14 M14 -6 L-14 22 M14 2 L-14 30 M14 -14 L-14 14"/></g>'
     f'<path d="M-12 12 Q-13 -13 0 -13 Q13 -13 12 12Z" fill="none" {ln("#4A2A12",2.2)}/>'
     f'<path d="M-13 12 H13" {ln("#4A2A12",3.4)}/><path d="M-13 12 H13" stroke="#E7C58F" stroke-width="1.4" {L}/>'
     f'<path d="M-5 12 Q-5 3 0 3 Q5 3 5 12Z" fill="#1E120A" {ln("#4A2A12",1.4)}/>'
     f'<path d="M-8 -5 Q-8 -9 -4 -10" fill="none" stroke="#fff" stroke-width="1.8" opacity=".7" {L}/></g>')
def claw(x,y,s=1,rot=0):
    o=ln("#5A1409",2.2)
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({s})">'
     f'<path d="M-7 22 Q-9 14 -8 9 H8 Q9 14 7 22Z" fill="url(#coral)" {o}/>'
     f'<path d="M-13 6 Q-21 -8 -6 -21 Q-8 -12 -2 -5 Q-1 2 -4 8Z" fill="url(#coral)" {o}/>'
     f'<path d="M13 6 Q21 -8 7 -22 Q9 -12 3 -5 Q2 2 5 8Z" fill="url(#coral)" {o}/>'
     f'<path d="M-13 6 Q-14 12 -6 13 H6 Q14 12 13 6 Q8 2 0 3 Q-8 2 -13 6Z" fill="url(#coral)" {o}/>'
     f'<path d="M-8 -9 L-4 -8 M-5 -14 L-1 -11 M8 -10 L4 -8" stroke="#FFF2EA" stroke-width="1.6" {L}/>'
     f'<path d="M-16 -3 Q-17 -12 -9 -18" fill="none" stroke="#FFF2EA" stroke-width="2.6" opacity=".9" {L}/>'
     f'<path d="M-10 8 Q-6 10 -2 9" fill="none" stroke="#FFD2C0" stroke-width="2" opacity=".8" {L}/></g>')
def crown(x,y,s=1):
    return (f'<g transform="translate({x} {y}) scale({s})"><path d="M-9 4 L-10 -7 L-4 -2 L0 -9 L4 -2 L10 -7 L9 4Z" fill="url(#brass)" {ln("#5B3A14",1.8)}/>'
     f'<circle cx="0" cy="0" r="1.6" fill="#E8553A"/><circle cx="-10" cy="-8" r="1.6" fill="#FFF4D0"/><circle cx="10" cy="-8" r="1.6" fill="#FFF4D0"/><circle cy="-10" r="1.6" fill="#FFF4D0"/></g>')
def sparks(pts,c='#FFF4B0'):
    return ''.join(f'<path d="M{x} {y-s} L{x+s*.3} {y-s*.3} L{x+s} {y} L{x+s*.3} {y+s*.3} L{x} {y+s} L{x-s*.3} {y+s*.3} L{x-s} {y} L{x-s*.3} {y-s*.3}Z" fill="{c}" {ln("#7A4A18",.8)}/>' for x,y,s in pts)
def arcs(x,y,rs,a0=-50,a1=50,c='#fff',w=2.4,o=.9):
    import math
    out=''
    for r in rs:
        p0=(x+r*math.cos(math.radians(a0)),y+r*math.sin(math.radians(a0))); p1=(x+r*math.cos(math.radians(a1)),y+r*math.sin(math.radians(a1)))
        out+=f'<path d="M{p0[0]:.1f} {p0[1]:.1f} A{r} {r} 0 0 1 {p1[0]:.1f} {p1[1]:.1f}" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o}" {L}/>'
    return out
def net(x,y,r=15,barbs=False):
    import math
    s=f'<circle cx="{x}" cy="{y}" r="{r}" fill="#E8FFF8" fill-opacity=".18"/>'
    for i in range(-2,3):
        d=i*r/2.6
        h=math.sqrt(max(r*r-d*d,0))
        s+=f'<path d="M{x+d:.1f} {y-h:.1f} V{y+h:.1f} M{x-h:.1f} {y+d:.1f} H{x+h:.1f}" stroke="#0E3A3A" stroke-width="4" {L}/>'
    for i in range(-2,3):
        d=i*r/2.6; h=math.sqrt(max(r*r-d*d,0))
        s+=f'<path d="M{x+d:.1f} {y-h:.1f} V{y+h:.1f} M{x-h:.1f} {y+d:.1f} H{x+h:.1f}" stroke="#E8FFF8" stroke-width="2" {L}/>'
    s+=f'<circle cx="{x}" cy="{y}" r="{r}" fill="none" {ln("#0E3A3A",4)}/><circle cx="{x}" cy="{y}" r="{r}" fill="none" stroke="#BFEFE4" stroke-width="2"/>'
    return s
def spike(x,y,rot):
    return f'<g transform="translate({x} {y}) rotate({rot})"><path d="M-3 0 L0 -8 L3 0Z" fill="url(#steel)" {ln("#2A3150",1.3)}/></g>'
def sym(t,k):
    import math
    if t=='harpoon':
        if k==0: return bolt(32,33,1.25,0)
        return bolt(21,35,.8,-12)+bolt(32,32,.8,0)+bolt(43,35,.8,12)+arcs(32,32,[22],-160,-20,'#fff',1.6,.5)
    if t=='net':
        if k==0:
            return (net(32,24,13)+f'<path d="M32 36 V40" {ln("#141A30",2.5)}/><path d="M24 42 Q24 38 32 38 Q40 38 40 42 L44 52 H20Z" fill="url(#iron)" {ln("#141A30",2)}/>'
              f'<path d="M25 43 Q26 40 30 40" fill="none" stroke="#8D9AC0" stroke-width="2" {L}/><path d="M28 46 H36" stroke="#8D9AC0" stroke-width="2" opacity=".6" {L}/>')
        return net(32,32,13)+''.join(spike(32+16.5*math.cos(math.radians(a)),32+16.5*math.sin(math.radians(a)),a+90) for a in (-135,-45,45,135,0,180,-90,90))
    if t=='mortar':
        if k==0: return f'<circle cx="32" cy="36" r="18" fill="#FFD98A" opacity=".5"/>'+shell(32,38,1.75)+sparks([(14,20,3.5),(50,20,3.5)])
        return shell(32,22,.95)+shell(20,40,.95)+shell(44,40,.95)
    if t=='bell':
        if k==0:
            return bell(25,36,.95)+f'<path d="M48 12 L40 28 H46 L40 44 L54 25 H47Z" fill="#FFF07A" {ln("#7A4A18",1.8)}/>'
        return bell(32,35,.9)+arcs(32,34,[17,21],-35,35,'#fff',2.4,.95)+arcs(32,34,[17,21],145,215,'#fff',2.4,.95)
    if t=='lamppost':
        if k==0:
            return (glow(32,30,22,.5)+f'<path d="M32 8 Q48 22 44 36 Q41 48 32 48 Q23 48 20 36 Q18 28 25 20 Q25 28 29 30 Q28 18 32 8Z" fill="url(#flame)" {ln("#A8541E",2)}/>'
              f'<path d="M32 28 Q40 36 37 42 Q35 46 32 46 Q28 46 27 41 Q27 35 32 28Z" fill="#FFF6D6"/>'
              f'<rect x="22" y="48" width="20" height="6" rx="2" fill="url(#brass)" {ln("#5B3A14",1.8)}/>')
        return (f'<path d="M12 40 L52 14 V50 Z" fill="#FFF6D6" opacity=".5"/><path d="M12 38 L52 20 V44Z" fill="#FFE9A8" opacity=".6"/>'
          f'<rect x="10" y="32" width="14" height="14" rx="3" fill="url(#brass)" {ln("#5B3A14",2)}/><circle cx="17" cy="39" r="4.5" fill="url(#flame)" {ln("#A8541E",1.2)}/>'
          f'<path d="M24 36 L52 20 M24 42 L52 46" stroke="#FFF" stroke-width="2.2" opacity=".85" {L}/>'+sparks([(48,33,4.5)]))
    if t=='foghorn':
        if k==0:
            return horn(26,34,1.0,-10)+''.join(f'<path d="M{42+i*5} {18+i*-1} q{4+i*2} 8 0 20" fill="none" stroke="#E6F8FF" stroke-width="2.6" opacity="{.95-i*.2}" {L}/>' for i in range(3))+f'<path d="M12 50 H34 M16 56 H28 M44 48 H54" stroke="#E6F8FF" stroke-width="2.4" opacity=".8" {L}/>'
        return horn(24,32,.95,-10)+''.join(f'<circle cx="38" cy="30" r="{r}" fill="none" stroke="{c}" stroke-width="2.6" opacity="{o}"/>' for r,c,o in [(8,'#FFF',.95),(13,'#E6F8FF',.75),(18,'#CFE9FF',.5)])+f'<path d="M48 44 q3 -6 6 0 q3 6 6 0" fill="none" stroke="#FFF" stroke-width="2.2" {L}/>'
    if t=='tidemill':
        if k==0: return wheel(28,32,15)+shell(48,46,.62,'brass')+shell(52,34,.5,'brass')+f'<path d="M10 54 Q20 50 30 54 T52 54" fill="none" stroke="#BDEBFF" stroke-width="2.4" {L}/>'
        return (f'<path d="M16 13 V50 M48 13 V50" {ln("#2A1A0A",8)}/><path d="M16 13 V50 M48 13 V50" stroke="url(#wood)" stroke-width="5" {L}/>'
          f'<rect x="18" y="15" width="28" height="17" fill="url(#wood)" {ln("#4A2A12",2)}/><path d="M18 21 H46 M18 26 H46" stroke="#4A2A12" stroke-width="1.4"/>'
          f'<path d="M20 32 Q20 40 16 44 H48 Q44 40 44 32Z" fill="#8FDCFF" {ln("#1A4468",1.8)}/>'
          f'<path d="M12 50 Q22 46 32 50 T52 50" fill="none" stroke="#fff" stroke-width="2.6" {L}/><path d="M22 36 V44 M32 36 V46 M42 36 V44" stroke="#fff" stroke-width="2" opacity=".8" {L}/>')
    if t=='kelp':
        if k==0: return kelp(21,50,34,7,5)+kelp(33,50,38,8,-4)+kelp(45,50,30,6,4)+f'<path d="M13 50 H52" {ln("#143A1C",3)}/>'
        return kelp(24,50,32,5,5)+kelp(40,50,30,5,-4)+sparks([(17,22,4.5),(45,16,5),(32,14,3.5),(49,34,3.8)],'#FFF07A')+f'<path d="M15 50 H50" {ln("#143A1C",3)}/>'
    if t=='crabpot':
        if k==0: return claw(32,43,.92,0)+crown(32,17,.7)
        return pot(21,37,.72,-5)+pot(43,37,.72,5)+f'<path d="M30 40 Q32 34 35 40" fill="none" {ln("#4A2A12",2)}/>'+f'<path d="M10 50 H54" {ln("#143A1C",1)}/>'
def build(t,k):
    return svg(64,64,BRASS+RIM+STEEL+WOOD+CORAL+RED+SEA+TEAL+GRN+IRON+FLAME+fld(t)+'<clipPath id="clp"><circle cx="32" cy="32" r="23"/></clipPath>', frame(t)+'<g clip-path="url(#clp)">'+sym(t,k)+'</g>')
if __name__=='__main__':
    os.makedirs(OUT,exist_ok=True)
    for t in FIELDS:
        for k in (0,1):
            open(os.path.join(OUT,f'cap-{t}-{k}.svg'),'w').write(build(t,k))
