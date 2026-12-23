# Art for the night map (assets/map-*.svg): the village's buildings before and after rebuilding, plain cottages,
# the villagers as small whole figures, and the pearl teaser. Run: python3 tools/art/gen_map.py
import os
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','assets','')
INK='#0A1226'
def svg(body,vb='0 0 96 96',w=96,h=96):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{w}" height="{h}">{body}</svg>\n'
def put(n,body,**kw): open(D+n+'.svg','w').write(svg(body,**kw))
def P(d,fill='none',stroke=INK,sw=3.4,extra=''):
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round" {extra}/>'
def R(x,y,w,h,fill,stroke=INK,sw=3,rx=2,extra=''):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'
def C(x,y,r,fill,stroke=INK,sw=2.6,extra=''):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'
def beam(d,col,w=3.2): return P(d,'none',INK,w+3)+P(d,'none',col,w)
def lit(x,y,w,h):
    return R(x,y,w,h,'#FFD36E',INK,2.8,2.5)+R(x+2,y+2,w*0.42,h*0.42,'#FFF6D6','none',0,1)+P(f'M{x+w/2} {y} V{y+h} M{x} {y+h/2} H{x+w}',stroke='#A8691E',sw=1.8)
def dark(x,y,w,h,board=True):
    s=R(x,y,w,h,'#141A30',INK,2.8,2)
    if board: s+=beam(f'M{x-2.5} {y+h*0.2} L{x+w+2.5} {y+h*0.72}','#8d7a62',3)+beam(f'M{x-2.5} {y+h*0.82} L{x+w+2.5} {y+h*0.42}','#7b6a55',3)
    return s
def door(x,y,w,h,col):
    return P(f'M{x} {y+h} V{y+6} Q{x+w/2} {y-3} {x+w} {y+6} V{y+h}Z',col,INK,3)+C(x+w*0.75,y+h*0.6,1.6,'#FFD98A','none',0)
def flag(x,y,col='#FF7A59',h=16):
    return beam(f'M{x} {y} V{y-h}','#FFE7A3',2)+P(f'M{x+1.5} {y-h} Q{x+9} {y-h-2} {x+17} {y-h+4} Q{x+9} {y-h+6} {x+1.5} {y-h+10}Z',col,INK,2.6)
def hole(d,ribs):  # a hole in a roof, with the rafters showing
    return P(d,'#161b31',INK,2.4)+''.join(P(r,stroke='#8d7a62',sw=2.4) for r in ribs)
def lean(b,a=-4): return f'<g transform="rotate({a} 48 88)">{b}</g>'
def fit(b,s,ax): # shrink towards (ax, 94) so tall flags and wide roofs stay inside the box
    return f'<g transform="translate({ax} 94) scale({s}) translate({-ax} -94)">{b}</g>'
def weeds(*xs):
    return ''.join(P(f'M{x} 90 q-1 -8 -5 -10 M{x} 90 q1 -10 3 -13 M{x} 90 q3 -6 7 -7',stroke='#1d3b2c',sw=4.4)+P(f'M{x} 90 q-1 -8 -5 -10 M{x} 90 q1 -10 3 -13 M{x} 90 q3 -6 7 -7',stroke='#6f9a62',sw=2) for x in xs)

# ---- chapel: nave and bell tower
def chapel(on):
    wall='#FFF1D2' if on else '#9a9a98'; wall2='#E3CDA2' if on else '#85868a'
    roof='#4E9FE0' if on else '#56617c'; hi='#A8D8F5' if on else '#77819b'
    b=R(56,40,24,48,wall)+R(70,42,8,45,wall2,'none',0)
    b+=R(12,56,46,32,wall)+P('M14 79 H56',stroke=wall2,sw=4)
    b+=P('M6 60 L35 30 L62 58 L58 61 L12 61Z',roof)+P('M16 54 L34 36',stroke=hi,sw=3)
    b+=P('M52 42 L68 9 L84 42Z',roof)+P('M59 36 L66 20',stroke=hi,sw=3)
    b+=P('M61 57 V48 Q68 39 75 48 V57Z','#2A2248',INK,2.6)
    if on:
        b+=C(68,51,5,'#FFC548',INK,2)+P('M62 55.5 H74',stroke=INK,sw=2)
        b+=beam('M68 10 V1 M63 4.5 H73','#FFD25A',2.6)
        b+=lit(15,66,11,13)+C(35,50,6,'#FFD36E',INK,2.6)+P('M35 45 V55 M30 50 H40',stroke='#A8691E',sw=1.6)+door(31,68,15,20,'#B0472F')
        b+=flag(24,44,'#FF7A59',17)
        return b
    b+=beam('M68 10 L73 3 M68 5 L75 8','#8a8577',2.2)
    b+=hole('M17 58 L28 46 L33 52 L40 50 L36 60Z',['M22 58 L31 49','M29 59 L37 52'])
    b+=dark(15,66,11,13)+C(35,50,5,'#141A30',INK,2.6)+door(31,68,15,20,'#4d4038')+beam('M29 76 L48 84','#8d7a62',3)
    b+=P('M50 60 l-4 8 4 5 -3 7',stroke='#5b5a62',sw=2)+P('M60 62 l5 5 -3 6',stroke='#5b5a62',sw=2)
    return lean(b,-4)+weeds(10,60,82)
# ---- net loft: tall timber shed, hoist and drying net
def netloft(on):
    wood='#C07C44' if on else '#7c6f66'; line='#8A5530' if on else '#574d4a'
    roof='#4E9FE0' if on else '#55627a'; hi='#A8D8F5' if on else '#76809a'
    b=R(16,32,44,56,wood)+''.join(P(f'M{x} 36 V86',stroke=line,sw=2) for x in (26,38,50))+P('M17 60 H59',stroke=line,sw=3.4)
    b+=P('M9 36 L38 7 L68 36 L64 39 L13 39Z',roof)+P('M18 32 L36 14',stroke=hi,sw=3)
    b+=beam('M38 17 H66','#E8B27C' if on else '#8d7a62',2.6)
    b+=beam('M58 46 H92 M91 46 V88','#E8B27C' if on else '#8d7a62',2.6)
    if on:
        b+=lit(28,40,20,17)+door(27,68,17,20,'#2F6FA8')
        b+=P('M63 47 H89 V74 Q85 81 81 74 Q77 82 73 74 Q69 82 66 74 L63 74Z','#BFE3D6','#1c4a4a',2.6)
        b+=''.join(P(f'M{x} 48 L{x+4} 77',stroke='#2c6a66',sw=1.4) for x in (66,73,80))+P('M64 57 H88 M64 66 H88',stroke='#2c6a66',sw=1.4)
        b+=''.join(C(x,46,4,'#FF7A59',INK,2) for x in (66,75,84))
        b+=P('M66 17 V26',stroke='#E4D8B0',sw=2.4)+C(66,29,3.4,'#F2B648',INK,2)
        b+=flag(38,8,'#FFD25A',9)
        return b
    b+=P('M66 17 V34',stroke='#8d8a7a',sw=2)
    b+=P('M63 47 L78 47 L76 56 L84 58 L74 66 L71 62 L66 72 L63 68Z','#66767a','#26363c',2.4)+P('M67 48 L72 66 M74 48 L73 60',stroke='#26363c',sw=1.4)+C(66,46,3.6,'#8a5f57',INK,2)
    b+=hole('M38 14 L50 25 L43 26 L47 35 L31 34 L34 24Z',['M34 32 L46 20','M41 34 L49 27'])
    b+=dark(28,40,20,17)+P('M27 88 V72 Q35 65 44 72 V88Z','#1b2036',INK,3)+beam('M25 72 L47 84','#8d7a62',3)+P('M50 62 V84',stroke='#232a40',sw=5)
    return lean(b,-4)+weeds(12,56,86)
# ---- lamp maker: coral roofed workshop with a great lantern sign
def lamp(on):
    wall='#FFF1D2' if on else '#98968f'; wall2='#E3CDA2' if on else '#808087'
    roof='#FF7A59' if on else '#80605f'; hi='#FFD9CB' if on else '#9d8583'
    b=R(58,24,10,24,'#8991B2' if on else '#666d86')
    b+=R(12,55,54,33,wall)+P('M14 79 H64',stroke=wall2,sw=4)
    b+=P('M5 59 L39 26 L73 59 L68 62 L10 62Z',roof)+P('M17 54 L37 34',stroke=hi,sw=3)
    if on:
        b+=lit(18,65,17,15)+door(43,66,16,22,'#2F6FA8')+C(39,48,6.5,'#FFD36E',INK,2.6)
        b+=beam('M64 46 H86 M82 46 V52','#8D9AC0',2.4)
        b+=C(82,66,17,'#FFD98A','none',0,'opacity=".3"')
        b+=P('M72 58 L82 50 L92 58Z','#F2B648',INK,2.8)+R(74,58,16,20,'#FFD36E',INK,3,3)+R(77,61,4,9,'#FFF6D6','none',0,1)+P('M82 58 V78',stroke='#A8691E',sw=2)+R(72,77,20,5,'#F2B648',INK,2.6,2)
        return b
    b+=beam('M64 46 H80 L84 52','#66708c',2.4)+P('M82 52 L86 62',stroke='#66708c',sw=2)
    b+=f'<g transform="rotate(34 84 72)">'+P('M75 66 L84 59 L93 66Z','#6d6050',INK,2.8)+R(77,66,14,17,'#1b2036',INK,3,3)+P('M79 68 L88 81 M84 67 V74',stroke='#8991B2',sw=1.6)+R(75,82,18,4,'#6d6050',INK,2.4,2)+'</g>'
    b+=hole('M42 31 L55 44 L47 46 L52 56 L33 53 L37 42Z',['M36 50 L50 37','M45 55 L55 47'])
    b+=dark(18,65,17,15)+door(43,66,16,22,'#4d4038')+C(27,49,5,'#141A30',INK,2.4)+P('M60 62 l-3 7 4 4',stroke='#55545e',sw=2)
    return lean(b,4)+weeds(8,66)
# ---- sea wall: curved stone rampart with its little watch lamp
def seawall(on):
    stone='#A9B2D4' if on else '#6b7190'; top='#E3E8F5' if on else '#8b91ab'; line='#4A5274'
    b=''
    if on:
        b+=R(14,30,20,32,'#FFF1D2')+P('M9 33 L24 17 L39 33Z','#FF7A59')+lit(19,39,10,11)+flag(24,19,'#4E9FE0',13)
        b+=P('M4 60 Q48 38 92 58 V86 Q48 66 4 86Z',stone)+P('M5 72 Q48 52 91 72',stroke=line,sw=2.2)
        b+=''.join(P(f'M{x} {y} v9',stroke=line,sw=2.2) for x,y in ((18,57),(38,51),(58,51),(77,56),(28,67),(49,63),(68,67)))
        b+=P('M2 55 Q48 32 94 53 V62 Q48 42 2 64Z',top)
        b+=beam('M72 49 V30','#8D9AC0',2.4)+C(72,24,12,'#FFD98A','none',0,'opacity=".35"')+P('M65 21 L72 15 L79 21Z','#F2B648',INK,2.6)+R(67,21,10,10,'#FFD36E',INK,2.6,2)
        b+=P('M60 88 Q70 82 76 72 Q82 62 92 66 Q88 68 88 72 Q92 80 95 88Z','#8FD8F5','#1F5A94',3)+P('M78 70 Q84 63 92 66',stroke='#fff',sw=3)
        return b
    b+=R(14,36,20,28,'#8c8c8c')+P('M9 40 L22 24 L27 30 L31 27 L39 38Z','#56617c')+dark(19,42,10,11)
    b+=P('M4 60 Q24 50 40 49 L45 62 L40 68 L47 76 L38 78 Q20 79 4 86Z',stone)+P('M57 49 Q76 50 92 58 V86 Q76 79 58 76 L62 68 L54 62Z',stone)
    b+=P('M5 72 Q22 62 40 60 M58 60 Q76 62 91 72',stroke=line,sw=2.2)
    b+=P('M2 55 Q20 45 38 43 L41 50 Q20 52 2 64Z',top)+P('M60 43 Q78 44 94 53 V62 Q78 53 61 51Z',top)
    b+=P('M41 84 l5 -8 8 1 3 7 -6 4Z',stone,INK,2.8)+P('M57 88 l2 -6 8 -1 3 7Z',top,INK,2.8)+P('M31 88 l3 -5 6 1 1 4Z',stone,INK,2.8)
    b+=f'<g transform="rotate(28 76 46)">'+beam('M76 46 V26','#66708c',2.4)+R(71,17,10,10,'#1b2036',INK,2.6,2)+'</g>'
    return b+weeds(12,84)
# ---- shipwright: a hull on the slipway beside the shed
def shipwright(on):
    wood='#D79B62' if on else '#8b7b6a'; shed='#C07C44' if on else '#746863'; line='#8A5530' if on else '#514847'
    roof='#4E9FE0' if on else '#55627a'
    b=beam('M4 85 L58 79',wood,3.4)+beam('M10 80 V88 M30 78 V86 M50 76 V84',line,2.6)
    ribs=[(14,38,17),(25,36,27),(37,37,37),(47,39,46)]
    for i,(x,y,x2) in enumerate(ribs):
        if not on and i==2: b+=beam(f'M{x2} 66 Q{x+1} 60 {x+3} 55',wood,2.8); continue
        b+=beam(f'M{x2} 66 Q{x} 52 {x} {y}',wood,2.8)
    b+=P('M4 56 Q8 74 26 76 L46 74 Q58 70 60 52 L50 61 Q30 68 11 59Z',wood)+P('M9 65 Q30 72 54 63',stroke=line,sw=2.2)
    b+=R(60,50,32,38,shed)+''.join(P(f'M{x} 54 V86',stroke=line,sw=1.8) for x in (68,76,84))
    b+=P('M53 54 L76 27 L99 54Z',roof)+P('M62 49 L74 35',stroke='#A8D8F5' if on else '#76809a',sw=3)
    if on:
        b+=lit(69,42,13,10)+P('M66 88 V68 Q76 58 86 68 V88Z','#FFD36E',INK,3)+P('M71 88 V70',stroke='#FFF6D6',sw=3)
        b+=P('M16 62 Q30 66 46 62',stroke='#4E9FE0',sw=4)+flag(14,39,'#FF7A59',17)
        return b
    b+=hole('M76 32 L86 45 L79 44 L82 52 L68 51 L71 41Z',['M70 49 L81 38'])
    b+=P('M16 66 l9 2 -2 6 -8 -2Z','#161b31',INK,2)+P('M66 88 V68 Q76 60 86 68 V88Z','#1b2036',INK,3)+beam('M64 68 L89 80 M65 82 L88 66','#8d7a62',3)
    b+=beam('M2 90 L22 84','#8d7a62',3)
    return lean(b,3)+weeds(8,58)
FIT={'netloft':(.93,48),'shipwright':(.94,0)}
for n,f in (('chapel',chapel),('netloft',netloft),('lamp',lamp),('seawall',seawall),('shipwright',shipwright)):
    for suf,on in (('',True),('-old',False)):
        put('map-'+n+suf, fit(f(on),*FIT[n]) if n in FIT else f(on))
# ---- plain cottages, each with its own roof
def cottage(roof,hi,door_c,shape):
    b=R(52,22,10,22,'#8991B2')+R(20,48,56,40,'#FFF1D2')+P('M22 79 H74',stroke='#E3CDA2',sw=4)
    if shape==0: b+=P('M11 52 L48 20 L85 52 L80 55 L16 55Z',roof)+P('M23 47 L45 28',stroke=hi,sw=3.4)
    elif shape==1: b+=P('M12 55 Q20 22 48 22 Q76 22 84 55Z',roof)+P('M22 48 Q28 30 46 28',stroke=hi,sw=3.4)
    else: b+=P('M12 54 L28 28 L68 28 L84 54Z',roof)+P('M24 48 L32 34 L50 34',stroke=hi,sw=3.4)
    return b+lit(27,62,15,14)+door(52,62,15,26,door_c)
put('map-cottage-0',cottage('#E8634A','#FFC0AE','#2F6FA8',0))
put('map-cottage-1',cottage('#3FB39E','#A9EBDD','#8A5530',1))
put('map-cottage-2',cottage('#8C6BC4','#CDB8F0','#B0472F',2))

# ---- villagers: small whole figures, 48 x 64, feet at y=60
def fig(name,body): put('map-who-'+name,body,vb='0 0 48 64',w=96,h=128)
def legs(col='#2b3350'): return R(16,49,7,11,col,INK,2.6,2)+R(25,49,7,11,col,INK,2.6,2)+P('M13 61 H22 M26 61 H35',stroke=INK,sw=4.4)
def coat(col,w=0): return P(f'M{14-w} 36 Q24 30 {34+w} 36 L{37+w} 52 Q24 56 {11-w} 52Z',col,INK,3)
def arms(col,skin,wave=True):
    s=beam('M14 38 L9 47',col,4.6)+C(8.6,48,3,skin,INK,2)
    s+= (beam('M34 38 L40 30',col,4.6)+C(41,28,3.2,skin,INK,2)) if wave else (beam('M34 38 L39 47',col,4.6)+C(39.4,48,3,skin,INK,2))
    return s
def head(skin): return C(24,23,12.5,skin,INK,2.8)
def eyes(y=23,closed=False):
    if closed: return P(f'M17 {y} q2.5 -3 5 0 M26 {y} q2.5 -3 5 0',stroke=INK,sw=1.9)
    return C(19.6,y,2,INK,'none',0)+C(28.4,y,2,INK,'none',0)
def cheeks(): return C(16.5,27.5,2.3,'#F2806A','none',0,'opacity=".7"')+C(31.5,27.5,2.3,'#F2806A','none',0,'opacity=".7"')
def smile(y=29): return P(f'M20 {y} q4 3.6 8 0',stroke='#6b2a1c',sw=2)
# Marnie: teal dotted scarf over brown curls, cream jumper, red beads, a bit of net
m=legs('#3d5a78')+C(12,27,6,'#6b3a22',INK,2.4)+C(36,27,6,'#6b3a22',INK,2.4)+C(13,34,4.5,'#6b3a22',INK,2.4)+C(35,34,4.5,'#6b3a22',INK,2.4)
m+=coat('#F0E0BC')+P('M26 42 L38 40 L39 53 L27 54Z','#5FC4AE',INK,2.2)+P('M29 42 L35 53 M36 41 L30 53',stroke='#1c5a52',sw=1.2)
m+=arms('#F0E0BC','#C98A5E')+head('#C98A5E')+P('M10.5 21 Q11 7 24 7 Q37 7 37.5 21 Q30 14 24 14.5 Q18 14 10.5 21Z','#2FB7A3',INK,2.6)+P('M36 14 L44 12 L40 20Z','#2FB7A3',INK,2.2)
m+=C(18,11.5,1.4,'#E8FFF8','none',0)+C(26,10,1.4,'#E8FFF8','none',0)+C(31,13.5,1.4,'#E8FFF8','none',0)+eyes()+cheeks()+smile()
m+=''.join(C(x,y,2.1,'#E0503A',INK,1.3) for x,y in ((18,37),(21.5,39.5),(26,39.5),(30,37)))
fig('marnie',m)
# Bram: grey knit cap, great brown beard, navy coat with tan straps
m=legs('#262c44')+coat('#3F5C8E',3)+P('M17 36 L16 53 M31 36 L32 53',stroke='#C89A5A',sw=3)+arms('#3F5C8E','#E8B48C',False)+head('#E8B48C')
m+=P('M12 25 Q12 44 24 45 Q36 44 36 25 Q31 31 24 29 Q17 31 12 25Z','#6B3F27',INK,2.6)+P('M18 30 q6 3 12 0',stroke='#3d2014',sw=2.6)
m+=P('M11.5 19 Q11 5 24 5 Q37 5 36.5 19 Q24 14 11.5 19Z','#8D97AE',INK,2.6)+P('M12 17.5 Q24 13 36 17.5',stroke='#C3CBE0',sw=3)+C(24,5,3,'#C3CBE0',INK,2)+eyes(22)+cheeks()
fig('bram',m)
# Tam: bald, white tufts and brows, brown hooded habit, holding his bell
m=legs('#4a3424')+P('M13 36 Q24 31 35 36 L39 57 Q24 61 9 57Z','#8A5A38',INK,3)+P('M14 36 Q24 47 34 36 Q24 32 14 36Z','#B07C52',INK,2.4)+P('M13 49 H35',stroke='#E4C08A',sw=2.4)
m+=beam('M14 40 L9 46','#8A5A38',4.6)+beam('M34 40 L39 46','#8A5A38',4.6)
m+=C(11.5,24,4.6,'#F2F2F6',INK,2.2)+C(36.5,24,4.6,'#F2F2F6',INK,2.2)+head('#8E5A3C')+P('M19 14 q3 -3 7 -2',stroke='#d9a27c',sw=2.4)+P('M16 20.5 q3.5 -3 7 -.5 M25 20 q3.5 -2.5 7 .5',stroke='#fff',sw=2.6)+eyes(24,True)+cheeks()+P('M19 29 q5 6 10 0Z','#fff',INK,1.8)
m+=P('M35 52 Q37 50 37 46 Q37 40 41 40 Q45 40 45 46 Q45 50 47 52Z','#F2B648',INK,2.4)+C(41,54,2,'#F2B648',INK,1.6)
fig('tam',m)
# Cobb: tall plum top hat, grey moustache, green coat, cream cravat, his lamp
m=legs('#22303a')+coat('#2F7A5C')+P('M20 35 L24 46 L28 35Z','#F6E8C6',INK,2)+arms('#2F7A5C','#F0C09A',False)+head('#F0C09A')
m+=eyes(22.5)+cheeks()+P('M24 27.5 Q19 25 13 30 Q19 33 24 29.5 Q29 33 35 30 Q29 25 24 27.5Z','#B9BDC9',INK,2)
m+=P('M15 15 L14 1.5 Q24 -1 34 1.5 L33 15Z','#8C6BC4',INK,2.6)+P('M15 11 Q24 13.5 33 11',stroke='#F2B648',sw=3)+P('M7 16 Q24 11.5 41 16 Q24 19.5 7 16Z','#7255A8',INK,2.6)
m+=beam('M39 48 V52','#8D9AC0',1.6)+R(35,52,9,10,'#FFD36E',INK,2.4,2)
fig('cobb',m)
# Odette: dark hair up with a pencil, goggles, red striped shirt, blue overalls
m=legs('#2F5FA8')+coat('#F6E8D0')+P('M13 40 H35 M12 45 H36',stroke='#E0503A',sw=2.6)+P('M17 44 H31 L33 53 Q24 55 15 53Z','#3B74C4',INK,2.6)+P('M18 44 L15 35 M30 44 L33 35',stroke='#3B74C4',sw=3)
m+=arms('#F6E8D0','#D89A6E')+beam('M28 6 L40 1','#F2B648',1.8)+C(24,8,7,'#2a2140',INK,2.4)+head('#D89A6E')+P('M11.5 23 Q10 9 24 10 Q38 9 36.5 23 Q33 15 25 17 Q16 14 11.5 23Z','#2a2140',INK,2.4)
m+=P('M13 15.5 H35',stroke='#7a4a24',sw=3)+C(19,14.5,4,'#9BE4F0','#C48A32',2.6)+C(29,14.5,4,'#9BE4F0','#C48A32',2.6)+eyes(24)+cheeks()+smile()
fig('odette',m)
# Nan: navy captain's cap, white hair, round gold glasses, rose scarf, her lamp
m=legs('#26304e')+coat('#2D4478',1)+P('M15 34 Q24 42 33 34 L35 39 Q24 47 13 39Z','#D9577A',INK,2.4)+P('M29 40 L32 50 L26 49Z','#D9577A',INK,2)+arms('#2D4478','#F0C8A8')
m+=C(12.5,25,5.5,'#F4F4FA',INK,2.2)+C(35.5,25,5.5,'#F4F4FA',INK,2.2)+C(14,32,4,'#F4F4FA',INK,2.2)+C(34,32,4,'#F4F4FA',INK,2.2)+head('#F0C8A8')
m+=P('M12 16 Q11 4 24 4 Q37 4 36 16Z','#2D4478',INK,2.6)+P('M12 15 Q24 11.5 36 15 L37 18 Q24 15 11 18Z','#1a2548',INK,2.2)+C(24,10,2.6,'#F2B648',INK,1.4)
m+=eyes(23)+C(19.4,23,4.3,'none','#C48A32',1.7)+C(28.6,23,4.3,'none','#C48A32',1.7)+P('M23.5 23 h1',stroke='#C48A32',sw=1.6)+cheeks()+smile(29)
m+=beam('M9 50 V53','#8D9AC0',1.6)+R(4.5,52,9,10,'#FFD36E',INK,2.4,2)
fig('nan',m)

# the teaser for a pearl reward: a clam ajar on one pearl
put('map-tease-pearls',P('M48 8 C20 8 6 30 8 50 Q20 42 28 52 Q38 42 48 52 Q58 42 68 52 Q76 42 88 50 C90 30 76 8 48 8Z','#7a8ac0',INK,4)+C(48,65,14,'#eef3ff',INK,4)+P('M6 66 Q14 62 28 70 Q34 80 48 82 Q62 80 68 70 Q82 62 90 66 C86 82 70 92 48 92 C26 92 10 82 6 66Z','#7a8ac0',INK,4))
