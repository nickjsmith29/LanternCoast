import os, sys, re, math
OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","assets")
L='stroke-linejoin="round" stroke-linecap="round"'
def ln(c,w=2.5): return f'stroke="{c}" stroke-width="{w}" {L}'
def lg(id_,stops,x1=0,y1=0,x2=1,y2=1):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"'+(f' stop-opacity="{a[0]}"' if a else '')+'/>' for o,c,*a in stops)
    return f'<linearGradient id="{id_}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{s}</linearGradient>'
def rg(id_,stops,cx=.5,cy=.5,r=.5,fx=None,fy=None):
    s=''.join(f'<stop offset="{o}" stop-color="{c}"'+(f' stop-opacity="{a[0]}"' if a else '')+'/>' for o,c,*a in stops)
    f=f' fx="{fx}" fy="{fy}"' if fx is not None else ''
    return f'<radialGradient id="{id_}" cx="{cx}" cy="{cy}" r="{r}"{f}>{s}</radialGradient>'
G={}
def reg(s):
    for m in re.finditer(r'<(linearGradient|radialGradient|filter|clipPath) id="([^"]+)".*?</\1>',s): G[m.group(2)]=m.group(0)
reg('<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>')
reg(lg('brass',[(0,'#FFE7A3'),(.45,'#F2B648'),(1,'#A8691E')]))
reg(lg('cream',[(0,'#FFF9E0'),(.45,'#FFD66E'),(1,'#D98F28')]))
reg(lg('coral',[(0,'#FFD0BC'),(.45,'#FF7A59'),(1,'#C2452F')]))
reg(lg('coralD',[(0,'#FF9C80'),(1,'#9E2E1C')]))
reg(lg('heart',[(0,'#FF9C80'),(.5,'#E8553A'),(1,'#9E2E1C')]))
reg(rg('lampG',[(0,'#FFF6D6'),(.4,'#FFD98A'),(1,'#FFB547')]))
reg(rg('halo',[(0,'#FFD98A',.75),(1,'#FFD98A',0)]))
reg(rg('moonG',[(0,'#FFFFFF'),(.5,'#E4F3FF'),(1,'#8fdcff')]))
reg(rg('haloC',[(0,'#BDEBFF',.7),(1,'#BDEBFF',0)]))
reg(lg('sea',[(0,'#BDEBFF'),(.5,'#5FB8E8'),(1,'#2A6FB0')]))
reg(lg('seaV',[(0,'#8FD3F0'),(1,'#2A6FB0')],0,0,0,1))
reg(lg('teal',[(0,'#9FF0DF'),(.5,'#5FD6C2'),(1,'#2A8F86')]))
reg(lg('sandT',[(0,'#F8E6B4'),(1,'#D8B072')]))
reg(lg('wood',[(0,'#D79B62'),(.5,'#B57843'),(1,'#7E4D2A')]))
reg(lg('woodV',[(0,'#C88A55'),(1,'#8A5530')],0,0,0,1))
reg(lg('stone',[(0,'#C6CCE2'),(.5,'#9AA2C2'),(1,'#5A6284')]))
reg(lg('iron',[(0,'#8592BC'),(.5,'#4A5680'),(1,'#2E3858')]))
reg(lg('leather',[(0,'#B2683C'),(.5,'#85461F'),(1,'#4C2610')]))
reg(lg('paper',[(0,'#FFFDF2'),(1,'#E8D6AA')]))
reg(lg('cloud',[(0,'#C9D0EC'),(.5,'#8A93B8'),(1,'#4E5880')]))
reg(lg('bolt',[(0,'#FFFBD0'),(.5,'#FFD94A'),(1,'#F29A1E')]))
reg(lg('sky',[(0,'#FFD9C2'),(1,'#FFF0C8')],0,0,0,1))
reg(lg('night',[(0,'#6E5BC7'),(1,'#FFB199')],0,0,0,1))
reg(rg('pRim',[(.78,'#FFC8E8',0),(1,'#D9C2FF',.75)]))
reg(rg('pearl',[(0,'#FFFFFF'),(.45,'#EAF4FF'),(.8,'#BFE2FF'),(1,'#6FA8D8')],.5,.5,.55,.35,.3))
reg(lg('cone',[(0,'#FFF6D6',.95),(.5,'#FFD98A',.5),(1,'#FFD98A',0)],0,0,1,0))
reg(lg('coneC',[(0,'#F4FBFF',.95),(.5,'#BDEBFF',.5),(1,'#BDEBFF',0)],0,0,1,0))
reg(lg('glassC',[(0,'#FFFFFF'),(.5,'#CFEFFF'),(1,'#7EC3EE')]))
def svg(body):
    ids=[]
    for m in re.finditer(r'url\(#([^)]+)\)',body):
        if m.group(1) not in ids: ids.append(m.group(1))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><defs>{"".join(G[i] for i in ids)}</defs>{body}</svg>\n'
def shadow(cx,cy,rx,ry,o=.45): return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#0B1530" opacity="{o}" filter="url(#blur)"/>'
def hl(d,w=2.5,o=.8,c='#fff'): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o}" {L}/>'
BR='#5B3A14'
A={}
# ---- shared: scallop shell (hinge at local (0,22), fan up)
def scallop(cx,cy,s=1,rot=0,fill='coral',edge='#6E2416'):
    R=34; H=(0,22); n=5; a0=-155; a1=-25
    pts=[(H[0]+R*math.cos(math.radians(a0+(a1-a0)*i/n)),H[1]+R*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+1)]
    d=f'M0 22 L{pts[0][0]:.1f} {pts[0][1]:.1f}'
    for i in range(n):
        am=math.radians(a0+(a1-a0)*(i+.5)/n)
        c=(H[0]+(R+11)*math.cos(am),H[1]+(R+11)*math.sin(am))
        d+=f' Q{c[0]:.1f} {c[1]:.1f} {pts[i+1][0]:.1f} {pts[i+1][1]:.1f}'
    d+='Z'
    rid=''
    for i in range(1,n):
        a=math.radians(a0+(a1-a0)*i/n)
        rid+=f'M{H[0]+7*math.cos(a):.1f} {H[1]+7*math.sin(a):.1f} L{H[0]+(R-1)*math.cos(a):.1f} {H[1]+(R-1)*math.sin(a):.1f} '
    hi=f'M{pts[0][0]+4:.1f} {pts[0][1]-1:.1f} Q{pts[1][0]-2:.1f} {pts[1][1]-10:.1f} {pts[2][0]-4:.1f} {pts[2][1]-8:.1f}'
    return (f'<g transform="translate({cx} {cy}) rotate({rot}) scale({s})">'
     f'<path d="{d}" fill="url(#{fill})" stroke="{edge}" stroke-width="{2.6/s:.2f}" {L}/>'
     f'<path d="{rid}" stroke="{edge}" stroke-width="{2/s:.2f}" opacity=".45" fill="none" {L}/>'
     f'<path d="{hi}" fill="none" stroke="#fff" stroke-width="{3/s:.2f}" opacity=".7" {L}/>'
     f'<path d="M-10 23 L-6 14 H6 L10 23 Q0 29 -10 23Z" fill="url(#coralD)" stroke="{edge}" stroke-width="{2.4/s:.2f}" {L}/></g>')
# ---- shared: lighthouse lamp head (local coords: glass center at 0,0; ~ 26 wide)
def lamp(x,y,s=1,glass='lampG',halo='halo',capc='brass'):
    return (f'<g transform="translate({x} {y}) scale({s})">'
     f'<circle r="26" fill="url(#{halo})"/>'
     f'<rect x="-13" y="-10" width="26" height="22" rx="5" fill="url(#{glass})" {ln(BR,2.6/s)}/>'
     f'<path d="M-3 -10 V12 M3 -10 V12" stroke="#A8691E" stroke-width="{2/s:.2f}" opacity=".0"/>'
     f'<path d="M-16 -9 L0 -21 L16 -9Z" fill="url(#{capc})" {ln(BR,2.6/s)}/>'
     f'<circle cx="0" cy="-23" r="2.4" fill="url(#brass)" {ln(BR,1.6/s)}/>'
     f'<rect x="-16" y="11" width="32" height="6" rx="2.5" fill="url(#brass)" {ln(BR,2.6/s)}/>'
     f'<rect x="-9" y="-6" width="4" height="14" rx="2" fill="#fff" opacity=".85"/></g>')
# 1 lives
A['ui-lives']=svg(
 '<circle cx="32" cy="34" r="30" fill="url(#halo)"/>'
 f'<path d="M32 3 V10" stroke="{BR}" stroke-width="3" {L}/><circle cx="32" cy="5" r="3.6" fill="none" {ln(BR,2.6)}/>'
 f'<path d="M16 19 L32 9 L48 19Z" fill="url(#brass)" {ln(BR)}/>'
 f'<rect x="18" y="19" width="28" height="29" rx="6" fill="url(#lampG)" {ln(BR)}/>'
 f'<path d="M25 24 V44 M39 24 V44" stroke="#A8691E" stroke-width="2" opacity=".5"/>'
 f'<path d="M32 43 C20 35 22 25 28 25 C30 25 32 27 32 29 C32 27 34 25 36 25 C42 25 44 35 32 43Z" fill="url(#heart)" stroke="#7A1F12" stroke-width="2" {L}/>'
 +hl('M26 30 Q27 27 29 28',2.2,.9)+
 f'<rect x="14" y="47" width="36" height="7" rx="3" fill="url(#brass)" {ln(BR)}/>'
 +hl('M20 49.5 H34',2,.8)+hl('M21 22 Q20 30 21 38',2.4,.8))
# 2 shell
A['ui-shell']=svg(shadow(32,57,22,4,.4)+scallop(32,34,.9)+'<circle cx="46" cy="14" r="2" fill="#fff" opacity=".9"/>')
# 3 wave
A['ui-wave']=svg(shadow(32,57,26,3.5,.35)+
 f'<path d="M5 56 V44 C5 26 20 8 40 8 C52 8 59 16 59 25 C59 33 52 37 46 34 C41 31 42 24 48 24 C44 18 34 19 30 27 C26 36 30 46 40 50 C47 53 54 52 59 48 V56Z" fill="url(#sea)" stroke="#14365A" stroke-width="2.6" {L}/>'
 f'<path d="M9 52 Q22 44 34 54 M32 56 Q46 50 59 54" fill="none" stroke="#2A6FB0" stroke-width="2.2" opacity=".6" {L}/>'
 +hl('M9 40 C10 28 20 16 34 13',3,.85)
 +'<path d="M48 24 C44 18 34 19 30 27" fill="none" stroke="#fff" stroke-width="3" opacity=".9" '+L+'/>'
 '<circle cx="58" cy="14" r="2.4" fill="#fff" opacity=".9"/><circle cx="52" cy="6" r="1.6" fill="#fff" opacity=".8"/>')
# 4 tide pair
def tide(high):
    wy=24 if high else 44
    water=(f'<path d="M3 {wy} Q11 {wy-5} 19 {wy} T35 {wy} T51 {wy} T61 {wy-1} V60 H3Z" fill="url(#seaV)" stroke="#14365A" stroke-width="2.5" {L} opacity=".95"/>'
     +hl(f'M8 {wy+3} Q12 {wy-1} 17 {wy+2}',2.2,.8)+hl(f'M36 {wy+3} Q40 {wy-1} 45 {wy+2}',2.2,.7))
    post=(f'<rect x="15" y="6" width="13" height="52" rx="3" fill="url(#woodV)" {ln("#3A2010")}/>'
     +hl('M19 10 V54',2,.5,'#F0C08A')+f'<rect x="13" y="4" width="17" height="6" rx="2.5" fill="url(#brass)" {ln(BR,2)}/>')
    marks=''.join(f'<path d="M15 {y} h6" stroke="#3A2010" stroke-width="2" opacity=".7"/>' for y in (18,32,46))
    if high:
        arrow=(f'<path d="M47 4 L58 16 H52 V22 H42 V16 H36Z" transform="translate(0 -1)" fill="url(#cream)" {ln(BR,2.4)}/>')
        extra=''
        body=post+marks+water+arrow
    else:
        sand=(f'<path d="M26 60 C32 48 44 44 58 46 L61 60Z" fill="url(#sandT)" {ln("#8A5A2A",2.4)}/>'
              f'<path d="M36 55 q4 -3 8 0 M47 53 q4 -2 8 0" stroke="#C29A5C" stroke-width="2" fill="none" opacity=".8" {L}/>')
        shell=scallop(52,40,.28)
        arrow=(f'<path d="M47 24 L58 12 H52 V6 H42 V12 H36Z" transform="translate(0 0)" fill="url(#cream)" {ln(BR,2.4)}/>')
        arrow=f'<g transform="translate(47 15) scale(1 -1) translate(-47 -15)"><path d="M47 4 L58 16 H52 V22 H42 V16 H36Z" fill="url(#cream)" {ln(BR,2.4)}/></g>'
        body=post+marks+water+sand+shell+arrow
    return svg(body)
A['ui-tide-high']=tide(True); A['ui-tide-low']=tide(False)
# 5 transport
A['ui-pause']=svg(shadow(32,57,20,3,.4)+
 ''.join(f'<rect x="{x}" y="10" width="15" height="44" rx="5" fill="url(#cream)" {ln(BR,3)}/>'+hl(f'M{x+4} 17 V40',3,.85) for x in (11,38)))
A['ui-play']=svg(shadow(32,58,20,3,.4)+
 f'<path d="M16 9 L54 32 L16 55Z" fill="url(#cream)" stroke="{BR}" stroke-width="10" {L}/>'
 f'<path d="M16 9 L54 32 L16 55Z" fill="url(#cream)" stroke="url(#cream)" stroke-width="3" {L}/>'
 +hl('M21 17 V40',3.2,.85))
def chev(x): return f'M{x} 12 L{x+18} 32 L{x} 52'
A['ui-fast']=svg(shadow(32,58,22,3,.4)+
 ''.join(f'<path d="{chev(x)}" fill="none" stroke="{BR}" stroke-width="16" {L}/>' for x in (9,30))+
 ''.join(f'<path d="{chev(x)}" fill="none" stroke="url(#cream)" stroke-width="10" {L}/>'+hl(f'M{x+1} 16 L{x+9} 25',2.6,.9) for x in (9,30)))
# 6 upgrade
A['ui-upgrade']=svg(shadow(32,58,22,3,.4)+
 f'<circle cx="32" cy="31" r="27" fill="url(#brass)" {ln(BR,3)}/>'
 f'<circle cx="32" cy="31" r="19.5" fill="#7A4A18" opacity=".9" {ln("#3A2208",2)}/>'
 +hl('M12 22 A21 21 0 0 1 28 8',3.2,.85)+
 f'<path d="M32 15 L46 30 H38 V46 H26 V30 H18Z" fill="url(#cream)" {ln("#3A2208",2.4)}/>'+hl('M24 29 L32 21',2.4,.9))
# 7 sell
def coin(x,y,r=8):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#brass)" {ln(BR,2.2)}/><circle cx="{x}" cy="{y}" r="{r-3}" fill="none" stroke="#A8691E" stroke-width="1.4" opacity=".8"/>'
A['ui-sell']=svg(shadow(32,59,26,3,.4)+
 scallop(24,29,.66,-8)+scallop(15,52,.3,-10)+scallop(31,54,.3,6)+scallop(47,52,.3,14)+
 '<circle cx="50" cy="15" r="11" fill="url(#heart)" stroke="#7A1F12" stroke-width="2.6"/>'
 '<rect x="44" y="12.8" width="12" height="4.4" rx="2" fill="#fff"/>'
 +hl('M43 12 Q45 7 50 6',2,.7))
# 8 rewind
cx,cy,r=32,34,24
def pt(a,rr=r): return (cx+rr*math.cos(math.radians(a)),cy+rr*math.sin(math.radians(a)))
sa,ea=-45,-215
p0=pt(sa);p1=pt(ea)
arc=f'M{p0[0]:.1f} {p0[1]:.1f} A{r} {r} 0 1 0 {p1[0]:.1f} {p1[1]:.1f}'
tx,ty=math.sin(math.radians(ea)),-math.cos(math.radians(ea))  # tangent for decreasing angle
nx,ny=-ty,tx
tip=(p1[0]+tx*13,p1[1]+ty*13)
head=f'M{tip[0]:.1f} {tip[1]:.1f} L{p1[0]+nx*9:.1f} {p1[1]+ny*9:.1f} L{p1[0]-nx*9:.1f} {p1[1]-ny*9:.1f}Z'
A['ui-rewind']=svg(shadow(32,59,18,3,.35)+
 f'<circle cx="32" cy="34" r="15" fill="url(#sea)" {ln("#14365A",2.6)}/>'
 f'<path d="M20 38 Q24 33 28 38 T36 38 T44 38" fill="none" stroke="#fff" stroke-width="2.4" opacity=".85" {L}/>'
 f'<path d="M32 25 V34 L38 30" fill="none" stroke="#fff" stroke-width="3" {L}/>'
 f'<path d="{arc}" fill="none" stroke="{BR}" stroke-width="9" {L}/>'
 f'<path d="{head}" fill="{BR}" stroke="{BR}" stroke-width="4" {L}/>'
 f'<path d="{arc}" fill="none" stroke="url(#cream)" stroke-width="5" {L}/>'
 f'<path d="{head}" fill="url(#cream)" stroke="url(#cream)" stroke-width="1" {L}/>'
 +hl('M16 20 A24 24 0 0 1 28 11',2.4,.9))
# 9 beam
A['ui-beam']=svg(
 f'<path d="M22 30 L62 6 V54 L22 36Z" fill="url(#cone)"/>'
 f'<path d="M26 32 L62 20 M26 34 L62 34 M26 35 L62 48" stroke="#fff" stroke-width="1.8" opacity=".55" {L}/>'
 +lamp(18,32,.95)+
 '<path d="M54 10 L56 14 L60 16 L56 18 L54 22 L52 18 L48 16 L52 14Z" fill="#fff" opacity=".95"/>')
# 10 daily
def calpage(head):
    return (shadow(32,59,22,3,.4)+
     f'<rect x="8" y="10" width="48" height="46" rx="7" fill="url(#paper)" {ln("#5A4630")}/>'
     f'<path d="M8 25 V17 Q8 10 15 10 H49 Q56 10 56 17 V25Z" fill="url(#{head})" {ln("#5A4630")}/>'
     +''.join(f'<rect x="{x}" y="5" width="6" height="12" rx="3" fill="url(#brass)" {ln(BR,2)}/>' for x in (18,40)))
G['win']='<clipPath id="win"><rect x="14" y="29" width="36" height="22" rx="3"/></clipPath>'
A['ui-daily']=svg(calpage('coral')+
 '<g clip-path="url(#win)"><rect x="14" y="29" width="36" height="24" fill="url(#sky)"/>'
 '<circle cx="32" cy="42" r="9" fill="url(#lampG)"/><circle cx="32" cy="42" r="14" fill="url(#halo)"/>'
 '<rect x="14" y="42" width="36" height="12" fill="url(#seaV)"/>'
 '<path d="M14 46 q4 -3 8 0 t8 0 t8 0 t8 0" stroke="#fff" stroke-width="1.8" fill="none" opacity=".8"/>'
 '<path d="M28 46 h8 M30 49 h4" stroke="#FFD98A" stroke-width="2" opacity=".9"/></g>'
 f'<rect x="14" y="29" width="36" height="22" rx="3" fill="none" stroke="#5A4630" stroke-width="2"/>')
'<clipPath id="win"><rect x="14" y="29" width="36" height="22" rx="3"/></clipPath>'
def star(x,y,r,fill='url(#bolt)',sw=2):
    pts=[]
    for i in range(10):
        rr=r if i%2==0 else r*.45; a=math.radians(-90+36*i); pts.append(f'{x+rr*math.cos(a):.1f} {y+rr*math.sin(a):.1f}')
    return f'<path d="M{" L".join(pts)}Z" fill="{fill}" {ln("#7A4A00",sw)}/>'
A['ui-weekly']=svg(calpage('teal')+
 ''.join(f'<circle cx="{x}" cy="{y}" r="3.6" fill="url(#teal)" {ln("#1D5F59",1.8)}/>' for x,y in [(17,32),(27,32),(37,32),(47,32),(17,44),(27,44),(37,44)])+
 star(47,45,7.5))
# 12 pearl
A['ui-pearl']=svg(shadow(32,59,20,3,.4)+
 '<circle cx="32" cy="32" r="30" fill="url(#haloC)" opacity=".7"/>'
 '<circle cx="32" cy="31" r="25" fill="url(#pearl)" stroke="#3E6E9E" stroke-width="3" stroke-linejoin="round"/>'
 '<circle cx="32" cy="31" r="23.6" fill="url(#pRim)"/>'
 '<path d="M45 46 Q36 54 22 49" fill="none" stroke="#FFD0E8" stroke-width="3" opacity=".6" stroke-linecap="round"/>'
 '<ellipse cx="22.5" cy="20.5" rx="8.5" ry="5.6" transform="rotate(-38 22.5 20.5)" fill="#fff"/>'
 '<circle cx="35" cy="14" r="1.8" fill="#fff" opacity=".8"/>'
 '<path d="M52 8 l2 5.2 5.2 2 -5.2 2 -2 5.2 -2 -5.2 -5.2 -2 5.2 -2z" fill="#fff" stroke="#9CC8F0" stroke-width="1" stroke-linejoin="round"/>')
# 13 storm bell
A['ui-stormbell']=svg(shadow(34,60,16,2.5,.3)+
 f'<path d="M3 2 H10 V34 H3Z" fill="url(#iron)" {ln("#141A30",2.2)}/>'
 f'<path d="M7 28 L26 8" fill="none" stroke="#141A30" stroke-width="6" {L}/><path d="M7 28 L26 8" fill="none" stroke="#6C7AA6" stroke-width="2.4" {L}/>'
 f'<rect x="6" y="5" width="34" height="7" rx="3" fill="url(#iron)" {ln("#141A30",2.2)}/>'
 +hl('M9 7.5 H36',1.6,.6,'#8D9AC0')+
 f'<circle cx="7" cy="12" r="0" />'
 '<g transform="translate(-3 1) rotate(-7 34 12) translate(34 12) scale(.88) translate(-34 -12)">'
 f'<path d="M34 12 V17" stroke="{BR}" stroke-width="5" {L}/>'
 f'<path d="M20 28 C20 20 27 15 34 15 C41 15 48 20 48 28 C48 37 52 43 56 48 H12 C16 43 20 37 20 28Z" fill="url(#brass)" {ln(BR,2.8)}/>'
 f'<path d="M10 48 H58 V54 Q34 58 10 54Z" fill="url(#brass)" {ln(BR,2.8)}/>'
 f'<path d="M24 22 Q22 30 20 40" fill="none" stroke="#fff" stroke-width="3.4" opacity=".8" {L}/>'
 f'<circle cx="34" cy="58" r="4.2" fill="url(#brass)" {ln(BR,2)}/></g>'
 f'<path d="M52 28 Q56 35 52 42 M57 23 Q63 35 57 47" fill="none" stroke="#BDEBFF" stroke-width="2.6" {L} opacity=".95"/>'
 f'<path d="M50 3 L43 14 H49 L45 23 L56 10 H50 L54 3Z" fill="url(#bolt)" {ln("#7A4A00",2)}/>')
# 14 haul
A['ui-haul']=svg(
 f'<rect x="2" y="3" width="60" height="8" rx="3" fill="url(#wood)" {ln("#3A2010",2.4)}/>'
 f'<path d="M6 11 L18 11 L6 22Z" fill="url(#iron)" {ln("#141A30",2)}/>'
 f'<path d="M32 11 V16" stroke="#141A30" stroke-width="2.4"/>'
 f'<circle cx="32" cy="19" r="6.5" fill="url(#brass)" {ln(BR,2.4)}/><circle cx="32" cy="19" r="2" fill="#5B3A14"/>'
 f'<path d="M32 25 V34" stroke="#3A2010" stroke-width="5" {L}/><path d="M32 25 V34" stroke="#E9CE94" stroke-width="2.6" stroke-dasharray="2 2" {L}/>'
 f'<path d="M32 32 V40 Q32 49 24 49 Q18 49 18 43" fill="none" stroke="{BR}" stroke-width="8" {L}/>'
 f'<path d="M32 32 V40 Q32 49 24 49 Q18 49 18 43" fill="none" stroke="url(#brass)" stroke-width="4.2" {L}/>'
 +shadow(46,59,10,2.5,.4)+
 '<circle cx="46" cy="44" r="14" fill="url(#halo)"/>'
 f'<path d="M38 36 L46 30 L54 36Z" fill="url(#brass)" {ln(BR,2.2)}/>'
 f'<rect x="39" y="36" width="14" height="16" rx="3.5" fill="url(#lampG)" {ln(BR,2.2)}/>'
 f'<rect x="37" y="51" width="18" height="4.5" rx="2" fill="url(#brass)" {ln(BR,2.2)}/>'
 +'<rect x="42" y="39" width="2.4" height="8" rx="1.2" fill="#fff" opacity=".85"/>'
 +f'<path d="M46 30 Q46 24 40 24 H22 Q18 24 18 30 V36" fill="none" stroke="#3A2010" stroke-width="0"/>')
# 15 storm
A['ui-storm']=svg(
 f'<path d="M3 52 Q11 46 19 52 T35 52 T51 52 T62 50 V62 H3Z" fill="url(#seaV)" {ln("#14365A",2.4)}/>'
 +hl('M8 56 Q12 52 17 55',2,.7)+hl('M40 56 Q44 52 49 55',2,.7)+
 f'<path d="M14 36 C4 36 4 23 14 22 C13 11 29 6 35 15 C42 9 56 14 54 25 C62 27 60 36 51 36Z" fill="url(#cloud)" {ln("#2A3150")}/>'
 +hl('M12 28 Q12 22 18 20',2.8,.7)+hl('M26 14 Q32 10 36 14',2.6,.6)+
 f'<path d="M35 30 L22 45 H30 L25 60 L44 38 H35 L41 30Z" fill="url(#bolt)" {ln("#7A4A00",2.4)}/>'
 +hl('M33 33 L27 41',2,.9)+
 '<path d="M12 42 l-2 5 M50 42 l-2 5" stroke="#BDEBFF" stroke-width="2.4" opacity=".9" '+L+'/>')
# 16 endless
inf='M32 32 C23 18 5 19 5 32 C5 45 23 46 32 32 C41 18 59 19 59 32 C59 45 41 46 32 32Z'
A['ui-endless']=svg(shadow(32,52,24,3,.3)+
 f'<path d="{inf}" fill="none" stroke="#14365A" stroke-width="13" {L}/>'
 f'<path d="{inf}" fill="none" stroke="url(#sea)" stroke-width="8.5" {L}/>'
 f'<path d="{inf}" fill="none" stroke="#14365A" stroke-width="8.5" stroke-dasharray="1.6 4.2" opacity=".35"/>'
 +hl('M8 26 C12 21 20 22 26 28',2.4,.9)+hl('M38 26 C44 21 52 22 56 27',2.4,.9)+
 '<circle cx="32" cy="32" r="3.2" fill="url(#brass)" '+ln(BR,1.8)+'/>')
# 17 book
A['ui-book']=svg(shadow(33,60,24,3,.45)+
 f'<path d="M50 9 H54 V54 H50Z" fill="url(#paper)" {ln("#5A4630",2)}/>'
 f'<rect x="10" y="5" width="43" height="52" rx="5" fill="url(#leather)" {ln("#2A1408",2.8)}/>'
 f'<path d="M20 5 V57" stroke="#2A1408" stroke-width="2.4" opacity=".7"/>'
 +hl('M14 12 V48',2.4,.45,'#F0B888')+
 f'<rect x="10" y="5" width="43" height="52" rx="5" fill="none" stroke="#F2B648" stroke-width="1.6" opacity=".0"/>'
 f'<path d="M45 5 H48 Q53 5 53 10 V13 H45Z" fill="url(#brass)" {ln(BR,1.8)}/>'
 f'<path d="M45 57 H48 Q53 57 53 52 V49 H45Z" fill="url(#brass)" {ln(BR,1.8)}/>'
 f'<circle cx="36" cy="30" r="13" fill="#4C2610" {ln("#F2B648",2.2)}/>'
 f'<circle cx="36" cy="22" r="9" fill="url(#halo)"/>'
 f'<path d="M32 40 L34 28 H38 L40 40Z" fill="url(#cream)" {ln(BR,1.6)}/>'
 f'<path d="M33.2 35 H38.8" stroke="#E8553A" stroke-width="2.2"/>'
 f'<rect x="33" y="22" width="6" height="6" rx="1.4" fill="url(#lampG)" {ln(BR,1.4)}/>'
 f'<path d="M31.5 22.5 L36 18.5 L40.5 22.5Z" fill="url(#brass)" {ln(BR,1.4)}/>'
 f'<path d="M50 24 H56 Q58 24 58 26 V36 Q58 38 56 38 H50Z" fill="url(#brass)" {ln(BR,2.2)}/>'
 f'<circle cx="54" cy="31" r="2" fill="#5B3A14"/>')
# 18 moonlamp
def crescent(x,y,R):
    d=R*.62; r2=R*.82; cx1,cy1=x+d,y-d*.35
    D=math.hypot(cx1-x,cy1-y); a=(R*R-r2*r2+D*D)/(2*D); h=math.sqrt(R*R-a*a)
    ux,uy=(cx1-x)/D,(cy1-y)/D
    mx,my=x+a*ux,y+a*uy
    p1=(mx+h*uy,my-h*ux); p2=(mx-h*uy,my+h*ux)
    return (f'<path d="M{p1[0]:.1f} {p1[1]:.1f} A{R} {R} 0 1 0 {p2[0]:.1f} {p2[1]:.1f} A{r2:.1f} {r2:.1f} 0 1 1 {p1[0]:.1f} {p1[1]:.1f}Z" fill="url(#moonG)" {ln("#4E78A8",2.2)}/>')
A['ui-moonlamp']=svg(
 f'<path d="M24 44 L62 28 V60 L24 50Z" fill="url(#coneC)"/>'
 f'<path d="M28 46 L62 38 M28 48 L62 50" stroke="#fff" stroke-width="1.8" opacity=".55" {L}/>'
 +lamp(15,46,.82,'glassC','haloC','stone')+
 '<circle cx="40" cy="14" r="16" fill="url(#haloC)" opacity=".55"/>'+crescent(38,15,12)+
 '<path d="M56 6 l1.4 3.4 3.4 1.4 -3.4 1.4 -1.4 3.4 -1.4 -3.4 -3.4 -1.4 3.4 -1.4z" fill="#fff"/>'
 '<circle cx="22" cy="10" r="1.6" fill="#fff" opacity=".9"/>')
# ----- write
if __name__=='__main__':
    os.makedirs(OUT,exist_ok=True)
    for k,v in A.items():
        v=v.replace('</defs>','</defs>',1)
        open(os.path.join(OUT,k+'.svg'),'w').write(v)
        print(k,len(v))
