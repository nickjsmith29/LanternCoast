"""Painted villager portraits: layered SVG with soft form shading, procedural hair, knit and net, 400x400 space.
These are too heavy to ship as SVG, so tools/art/bake_portraits.mjs renders them to assets/who-*.webp.
Usage: python3 tools/art/paint_portraits.py <out dir for the working svgs>"""
import math, os, random, sys
J = 'stroke-linejoin="round" stroke-linecap="round"'
_n = [0]
def uid(p='u'): _n[0] += 1; return f'{p}{_n[0]}'
def grad(stops, x1=0, y1=0, x2=0, y2=1, user=False):
    i = uid('g'); u = ' gradientUnits="userSpaceOnUse"' if user else ''
    D.append(f'<linearGradient id="{i}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"{u}>' + stopsx(stops) + '</linearGradient>'); return f'url(#{i})'
def rad(stops, cx, cy, r):
    i = uid('r'); D.append(f'<radialGradient id="{i}" gradientUnits="userSpaceOnUse" cx="{cx}" cy="{cy}" r="{r}">' + stopsx(stops) + '</radialGradient>'); return f'url(#{i})'
def stopsx(st): return ''.join(f'<stop offset="{o}" stop-color="{c}" stop-opacity="{a[0] if a else 1}"/>' for o, c, *a in st)
D = []
def path(d, fill='none', o=1, blur=0, x=''): return f'<path d="{d}" fill="{fill}" opacity="{o}"' + (f' filter="url(#b{blur})"' if blur else '') + f' {x}/>'
def line(d, c, w=2, o=1, blur=0, x=''): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o}" {J}' + (f' filter="url(#b{blur})"' if blur else '') + f' {x}/>'
def ell(x, y, rx, ry, c, o=1, blur=0, rot=0): return f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{c}" opacity="{o}"' + (f' filter="url(#b{blur})"' if blur else '') + (f' transform="rotate({rot} {x} {y})"' if rot else '') + '/>'
def form(d, fill, inner='', edge='#000', w=3, eo=1, tex=None):
    """a painted form: base fill, then shading clipped to the shape, then a thin coloured edge"""
    c = uid('c'); D.append(f'<clipPath id="{c}"><path d="{d}"/></clipPath>')
    t = f'<g clip-path="url(#{c})"><rect width="400" height="420" filter="url(#{tex})" opacity=".2" style="mix-blend-mode:overlay"/></g>' if tex else ''
    return path(d, fill) + f'<g clip-path="url(#{c})">{inner}</g>' + t + line(d, edge, w, eo)
def lock(x0, y0, x1, y1, bend, w, c, o=1):
    """one tapered lock of hair from root to tip"""
    dx, dy = x1 - x0, y1 - y0; L = math.hypot(dx, dy) or 1; nx, ny = -dy / L, dx / L; mx, my = (x0 + x1) / 2 + nx * bend, (y0 + y1) / 2 + ny * bend
    return f'<path d="M{x0-nx*w/2:.1f} {y0-ny*w/2:.1f} Q{mx-nx*w/2:.1f} {my-ny*w/2:.1f} {x1:.1f} {y1:.1f} Q{mx+nx*w/2:.1f} {my+ny*w/2:.1f} {x0+nx*w/2:.1f} {y0+ny*w/2:.1f}Z" fill="{c}" opacity="{o}"/>'
def mix(a, b, t):
    p = lambda h: [int(h[i:i+2], 16) for i in (1, 3, 5)]; return '#' + ''.join(f'{int(u+(v-u)*t):02x}' for u, v in zip(p(a), p(b)))
CX, CY, RI = 200, 216, 158
def scene(rnd, moonx):
    s = f'<circle cx="{CX}" cy="{CY}" r="{RI+6}" fill="{grad([(0,"#16265c"),(.45,"#2f5596"),(.68,"#6d8fc0"),(.7,"#234a7c"),(1,"#10264e")])}"/>'
    s += ell(moonx, 116, 70, 60, '#bcd6ff', .28, 14)
    for _ in range(26): s += ell(rnd.uniform(46, 354), rnd.uniform(66, 200), *(2 * [rnd.uniform(.7, 1.9)]), '#fff', round(rnd.uniform(.4, .95), 2))
    for x, y, rx, o in ((90, 214, 80, .35), (310, 200, 90, .3), (200, 236, 150, .28)): s += ell(x, y, rx, 13, '#dfe8ff', o, 8)
    for _ in range(26):
        y = rnd.uniform(292, 370); x = rnd.uniform(40, 360); s += line(f'M{x:.0f} {y:.0f} h{rnd.uniform(10,34):.0f}', '#a9cdf2', 1.4, .35)
    return s
def ring():
    b = grad([(0, '#fff0bd'), (.3, '#f0b64a'), (.62, '#a8681d'), (.82, '#d99a3a'), (1, '#7a4614')], 60, 60, 330, 370, True)
    o = f'<circle cx="{CX}" cy="{CY}" r="{RI+13}" fill="none" stroke="#3c230c" stroke-width="35"/><circle cx="{CX}" cy="{CY}" r="{RI+13}" fill="none" stroke="{b}" stroke-width="27"/>'
    o += f'<circle cx="{CX}" cy="{CY}" r="{RI+23}" fill="none" stroke="#fff3c8" stroke-width="2.4" opacity=".55"/><circle cx="{CX}" cy="{CY}" r="{RI+4}" fill="none" stroke="#5a3410" stroke-width="5" opacity=".75"/><circle cx="{CX}" cy="{CY}" r="{RI+8}" fill="none" stroke="#ffe7a0" stroke-width="1.6" opacity=".6"/>'
    a = lambda t, r: (CX + r * math.cos(math.radians(t)), CY + r * math.sin(math.radians(t)))
    x0, y0 = a(196, RI + 14); x1, y1 = a(238, RI + 14); o += line(f'M{x0:.1f} {y0:.1f} A{RI+14} {RI+14} 0 0 1 {x1:.1f} {y1:.1f}', '#fffbe6', 8, .75, 2)
    for t in range(22, 180, 27):
        x, y = a(t, RI + 14); o += ell(x + 1, y + 2, 7.5, 7.5, '#3c230c', .8) + ell(x, y, 6, 6, '#e9b252') + ell(x + 1.4, y + 1.6, 4, 4, '#9a5e1c', .55, 2) + ell(x - 1.8, y - 2, 2.2, 1.8, '#fffbe6')
    return o
def eye(x, y, w, h, iris, lid, look=0, lidw=5, side=1, droop=0):
    c = uid('c'); d = f'M{x-w} {y+2} C{x-w*.55} {y-h*1.15+droop} {x+w*.55} {y-h*1.15+droop} {x+w} {y+1} C{x+w*.55} {y+h*.95} {x-w*.55} {y+h*.95} {x-w} {y+2}Z'
    D.append(f'<clipPath id="{c}"><path d="{d}"/></clipPath>'); r = h * 1.02; ix = x + look
    s = path(d, '#fbf6ee') + f'<g clip-path="url(#{c})">' + ell(ix, y, r, r, mix(iris, '#000000', .55)) + ell(ix, y, r * .88, r * .88, rad([(0, mix(iris, '#000000', .2)), (.55, iris), (1, mix(iris, '#000000', .35))], ix, y + 2, r * .9))
    for k in range(18):
        t = k * math.pi / 9; s += line(f'M{ix+r*.42*math.cos(t):.1f} {y+r*.42*math.sin(t):.1f} L{ix+r*.8*math.cos(t):.1f} {y+r*.8*math.sin(t):.1f}', mix(iris, '#ffffff', .45), .9, .55)
    s += ell(ix, y + r * .45, r * .55, r * .3, mix(iris, '#ffe9b0', .6), .6, 1) + ell(ix, y, r * .52, r * .52, '#140c0a') + ell(x, y - h * .95, w * 1.1, h * .55, '#3a2430', .5, 2) + '</g>'
    s += ell(ix - r * .34, y - r * .4, r * .27, r * .27, '#fff') + ell(ix + r * .4, y + r * .34, r * .12, r * .12, '#fff', .9)
    s += path(f'M{x-w-2} {y+3} C{x-w*.55} {y-h*1.3+droop} {x+w*.55} {y-h*1.3+droop} {x+w+2} {y+2} C{x+w*.55} {y-h*1.0+droop} {x-w*.55} {y-h*1.0+droop} {x-w-2} {y+3}Z', lid) + line(f'M{x-w} {y+2} C{x-w*.55} {y-h*1.17+droop} {x+w*.55} {y-h*1.17+droop} {x+w} {y+1}', lid, lidw * .5)
    s += line(f'M{x-w*.8} {y+h*.55} C{x-w*.4} {y+h*.95} {x+w*.4} {y+h*.95} {x+w*.8} {y+h*.5}', lid, 1.6, .55) + line(f'M{x-w*.85} {y-h*.95+droop} C{x-w*.4} {y-h*1.6+droop} {x+w*.4} {y-h*1.6+droop} {x+w*.9} {y-h*.9+droop}', lid, 2, .4, 1)
    return s
def lantern(x, y, s=1):
    b = grad([(0, '#ffe9a8'), (.5, '#d9983a'), (1, '#6e3f12')], 0, 0, 1, 1); e = '#3c230c'
    g = ell(0, 6, 16, 22, rad([(0, '#ffffff'), (.35, '#fff0b8'), (.75, '#ffbf55'), (1, '#e07f2a')], 0, 8, 24)) + path('M0 -8 C7 2 7 14 0 18 C-7 14 -7 2 0 -8Z', '#fff', .95, 1)
    g = line('M-12 -28 C-14 -50 14 -50 12 -28', e, 5) + line('M-12 -28 C-14 -50 14 -50 12 -28', '#c98e3a', 2) + form('M-18 -18 H18 L21 26 H-21Z', '#ffcf73', g, e, 3) + line('M-7 -18 L-8 26 M7 -18 L8 26', e, 2.4) + line('M-20 5 H20', e, 2, .8)
    g += form('M-26 -16 C-20 -30 -10 -33 0 -34 C10 -33 20 -30 26 -16Z', b, line('M-18 -20 C-12 -28 -4 -30 2 -30', '#fffbe0', 3, .9), e, 3) + form('M-25 26 H25 L22 36 H-22Z', b, line('M-20 29 H6', '#fffbe0', 2.4, .8), e, 3)
    return f'<g transform="translate({x} {y}) scale({s})">{g}</g>'
def wrap(back, figure, glow=''):
    blurs = ''.join(f'<filter id="b{k}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="{k}"/></filter>' for k in (1, 2, 3, 4, 6, 8, 14))
    tex = '<filter id="wool" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".5 .7" numOctaves="3" seed="4"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="2" intercept="-.5"/><feFuncG type="linear" slope="2" intercept="-.5"/><feFuncB type="linear" slope="2" intercept="-.5"/><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer></filter>'
    clips = f'<clipPath id="port"><circle cx="{CX}" cy="{CY}" r="{RI+2}"/></clipPath><clipPath id="bust"><path d="M0 -20H400V{CY}H{CX+RI+2}A{RI+2} {RI+2} 0 0 1 {CX-RI-2} {CY}H0Z"/></clipPath>'
    inner = f'<circle cx="{CX}" cy="{CY}" r="{RI+4}" fill="none" stroke="#06102c" stroke-width="16" opacity=".5" filter="url(#b6)"/>'
    rg = ring()
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 0 410 410" width="410" height="410"><defs>{blurs}{tex}{clips}{"".join(D)}</defs><g clip-path="url(#port)">{back}{inner}</g>{rg}<g clip-path="url(#bust)">{figure}</g><g clip-path="url(#port)">{glow}</g></svg>'

# ---------------------------------------------------------------- Pip
def pip(worried=False):
    D.clear(); R = random.Random(7); E = '#5b2a1a'
    back = scene(R, 90) + ell(330, 236, 115, 115, '#e8772a', .5, 14) + ell(322, 240, 62, 62, '#ffc25e', .6, 14)
    back += line('M352 420 V196 C352 166 316 164 314 190', '#1c2438', 13) + line('M352 420 V196 C352 166 316 164 314 190', '#66728f', 8) + line('M350 400 V196 C350 172 320 170 316 188', '#ffd99a', 2.2, .8) + lantern(314, 240, 1.02)
    f = ''
    # coat
    coat = 'M40 420 C44 344 82 318 146 304 L254 304 C318 318 356 344 360 420Z'
    sh = ell(70, 400, 70, 80, '#8a4a12', .55, 14) + ell(300, 340, 60, 40, '#fff2ad', .6, 14) + ell(200, 330, 90, 24, '#7a3d10', .65, 8)
    sh += ''.join(line(d, '#9a5614', w, .6, 3) for d, w in (('M96 344 C110 366 108 392 100 420', 8), ('M296 340 C284 366 288 392 294 420', 8), ('M140 330 C150 360 150 390 146 420', 5), ('M250 330 C246 356 250 390 254 420', 5)))
    sh += line('M84 352 C96 336 112 328 130 322', '#fffbd8', 6, .8, 2) + line('M318 344 C330 356 338 372 342 392', '#fffbd8', 5, .85, 2) + line('M197 330 V420', '#7a3d10', 4, .9) + line('M203 330 V420', '#ffe68a', 2, .8) + line('M190 332 V420', '#a8621a', 1.6, .8, 0, 'stroke-dasharray="6 5"')
    f += form(coat, grad([(0, '#ffd75e'), (.55, '#f0ac2f'), (1, '#b46a17')]), sh, '#5a330c', 4)
    for y in (358,): f += ell(214, y + 2, 9, 9, '#5a330c', .6, 1) + ell(213, y, 8, 8, '#d9983a') + ell(213, y, 5.5, 5.5, '#8a4f16') + ell(210, y - 3, 2.6, 2, '#fff6cf')
    # neck shadow and scarf with knit ribs
    f += form('M160 262 H240 V320 H160Z', '#c97e54', ell(200, 280, 60, 22, '#6b2a18', .8, 6), E, 3)
    sc = 'M126 288 C150 312 250 312 274 288 C290 296 290 316 278 328 C244 350 156 350 122 328 C110 316 110 296 126 288Z'
    ribs = ell(200, 292, 80, 18, '#6b1714', .75, 6) + ell(140, 335, 50, 20, '#6b1714', .45, 8) + ell(268, 312, 22, 20, '#ffc59a', .7, 8)
    for k in range(31):
        t = k / 30; x = 118 + 164 * t; y = 296 + 24 * math.sin(math.pi * t); lean = (t - .5) * 14
        ribs += line(f'M{x:.1f} {y-14:.1f} Q{x+lean+3:.1f} {y+8:.1f} {x+lean:.1f} {y+34:.1f}', '#8e261c', 1.8, .55) + line(f'M{x+2.4:.1f} {y-12:.1f} Q{x+lean+5.4:.1f} {y+8:.1f} {x+lean+2.4:.1f} {y+32:.1f}', '#ffb49a', 1.4, .55)
    ribs += line('M124 312 C160 334 240 334 276 312', '#fff1df', 7, .85) + line('M124 312 C160 334 240 334 276 312', '#d9c0a8', 1.4, .7, 0, 'stroke-dasharray="2 4"')
    f += '<g transform="translate(0 -15)">' + form(sc, grad([(0, '#f4694a'), (1, '#c23a28')]), ribs, '#5f1712', 3.4) + '</g>'
    # ears
    skin = lambda: grad([(0, '#e9a67c'), (.5, '#f7c49c'), (1, '#ffd9ae')], 0, 0, 1, 0)
    for x, sx in ((121, 1), (279, -1)):
        f += form(f'M{x+10*sx} 176 C{x-6*sx} 164 {x-20*sx} 176 {x-17*sx} 198 C{x-15*sx} 216 {x-2*sx} 228 {x+10*sx} 220Z', skin(), ell(x - 2 * sx, 200, 9, 16, '#b3562f', .6, 3) + (ell(x - 14 * sx, 196, 5, 16, '#fff0c8', .8, 2) if sx < 0 else ''), E, 3)
        f += line(f'M{x+4*sx} 184 C{x-9*sx} 180 {x-12*sx} 194 {x-6*sx} 208', '#a04c2a', 2.4, .7)
    # side hair behind the face
    pal = ['#8f3a12', '#b9521a', '#d97528', '#f09a45', '#ffbf72']
    def tuft(n, xr, yr, tx, ty, w, lo=0): return ''.join(lock(R.uniform(*xr), R.uniform(*yr), R.uniform(*tx), R.uniform(*ty), R.uniform(-9, 9), R.uniform(*w), pal[min(4, lo + int(R.triangular(0, 5, 1.8)))]) for _ in range(n))
    # face
    face = 'M127 172 C117 218 128 264 162 284 C182 296 218 296 238 284 C272 264 283 218 273 172 C266 126 134 126 127 172Z'
    s = ell(130, 230, 34, 74, '#a9503a', .5, 14) + ell(200, 154, 90, 30, '#8a3d2c', .72, 8) + ell(272, 226, 24, 60, '#ffe9ae', .85, 8) + ell(200, 298, 60, 15, '#b05a34', .6, 8)
    s += ell(155, 232, 22, 15, '#f0644a', .5, 8) + ell(246, 232, 22, 15, '#f5704c', .5, 8) + ell(164, 200, 24, 15, '#b86042', .32, 6) + ell(236, 200, 24, 15, '#c46b48', .28, 6)
    s += ell(204, 176, 10, 22, '#ffe6c4', .5, 6) + ell(200, 284, 14, 6, '#ffe0b8', .55, 4)
    f += form(face, skin(), s, E, 3.2)
    for _ in range(34):
        sx = R.choice((-1, 1)); x = 200 + sx * R.triangular(14, 62, 40); y = R.triangular(212, 242, 224); f += ell(x, y, R.uniform(1.1, 2.3), R.uniform(1, 1.9), '#b05a30', round(R.uniform(.35, .75), 2))
    f += ell(200, 217, 2, 1.7, '#b05a30', .5)
    # nose
    f += ell(191, 222, 7, 9, '#b8603e', .5, 3) + path('M187 226 C186 214 194 208 201 209 C210 210 214 218 212 227 C208 234 192 234 187 226Z', '#f7b184', .8, 2) + line('M187 225 C185 231 190 235 195 232 M212 225 C214 231 209 235 205 232', '#9a4526', 2.6, .8) + line('M195 233 Q200 236 205 233', '#9a4526', 2, .5) + ell(203, 216, 4, 3, '#fff0d2', .65, 1)
    # eyes and brows
    f += eye(165, 203, 22, 21, '#8a5226', '#4a2015', 1) + eye(235, 203, 22, 21, '#8a5226', '#4a2015', -1)
    # mouth
    if worried:
        f += ell(200, 266, 22, 7, '#a9503a', .4, 4) + path('M178 262 C186 252 196 253 202 257 C210 261 216 260 222 254 C218 264 208 265 201 262 C193 258 187 257 178 262Z', '#6e2418') + line('M190 272 Q200 268 211 271', '#a04c2a', 2.4, .6, 1) + line('M174 260 Q176 264 180 264 M221 252 Q225 253 225 257', E, 2.4, .7)
    else:
        m = 'M164 248 C182 257 218 257 236 246 C236 268 222 281 201 281 C180 281 165 270 164 248Z'
        t = path('M166 246 C184 256 216 256 235 244 L231 258 C218 266 184 267 170 259Z', '#fffaf0') + line('M181 252 L182 264 M220 252 L219 264', '#e2d3c4', 1.4, .7) + path('M195 252 L206 252 L205 267 L196 267Z', '#5a1418') + ell(202, 280, 21, 10, '#e4675f') + ell(204, 276, 11, 4, '#ff9a8c', .8, 1) + ell(200, 247, 40, 5, '#3a0d10', .45, 2)
        f += form(m, '#5a1418', t, '#6e2418', 3) + line('M159 244 Q162 250 167 250 M241 242 Q238 248 233 248', E, 3, .8) + line('M154 238 Q150 248 156 258 M247 236 Q252 246 246 257', '#a9503a', 3, .28, 2)
    # chalk smudge
    f += line('M138 236 L160 250 M147 230 L168 243', '#fff', 6, .5, 2) + line('M139 236 L158 248 M148 230 L166 242', '#fff', 3.4, .8, 1)
    # hair: temples, then a messy fringe under the brim
    f += tuft(20, (118, 134), (158, 172), (110, 134), (204, 236), (9, 15)) + tuft(18, (268, 282), (158, 172), (268, 292), (202, 232), (9, 15), 1)
    f += ''.join(lock(x, 146, x + R.uniform(-20, 16), 176 + 7 * math.sin(x / 7.5) - (8 if 180 < x < 224 else 0), R.uniform(-9, 9), 21, '#7a2e0e') for x in range(130, 276, 9))
    f += ''.join(lock(x + R.uniform(-4, 4), 146, x + (x - 214) * .1 + 7 * math.cos(x / 7.5), 172 + 8 * math.sin(x / 7.5) - (8 if 180 < x < 224 else 0), R.uniform(-5, 5), R.uniform(5, 9), pal[min(4, int(R.triangular(1, 5, 2.4) + (x > 220)))]) for x in range(128, 276, 4))
    f += ell(200, 156, 78, 9, '#3a1208', .6, 6)
    for sx, cx in ((-1, 165), (1, 235)):
        for k in range(15):
            t = k / 14; x = cx + sx * (-20 + 42 * t)
            y = (170 + 13 * t) if worried else (181 - 12 * math.sin(math.pi * (.25 + .6 * t)))
            f += lock(x - sx * 3, y + 4, x + sx * 10, y - 2 + (4 if worried else 3 * t), 2 * sx, 7 - 3 * t, R.choice(['#7a2e0e', '#8f3a12', '#a84a18']))
    # cap: dome, panels, stitching, brim
    dome = 'M108 146 C84 72 138 26 206 26 C274 28 320 82 292 148 C250 118 152 116 108 146Z'
    ds = ell(118, 110, 40, 80, '#0f1c4c', .6, 14) + ell(262, 72, 50, 40, '#b9ceff', .5, 14) + ell(170, 56, 44, 18, '#e2ecff', .55, 8) + ell(200, 142, 110, 18, '#0a1436', .7, 8) + ell(298, 120, 14, 40, '#ff9d5c', .6, 6)
    for d in ('M203 28 C194 60 194 90 199 126', 'M203 28 C160 44 140 84 142 130', 'M203 28 C246 44 262 84 258 130'): ds += line(d, '#121f52', 4, .75) + line(d, '#c6d6ff', 1.4, .6, 0, 'transform="translate(3 0)" stroke-dasharray="4 4"')
    f += form(dome, grad([(0, '#6d92f2'), (.55, '#3c60c4'), (1, '#213a86')]), ds, '#101b46', 4, tex='wool')
    f += form('M192 27 C192 15 216 15 216 27 C216 35 192 35 192 27Z', '#4a68ba', ell(201, 22, 5, 3, '#dfe9ff', .9, 1), '#101b46', 3)
    brim = 'M100 146 C140 108 262 108 302 148 C318 166 306 178 288 168 C240 144 164 142 116 168 C96 178 84 164 100 146Z'
    bs = ell(200, 122, 90, 10, '#dbe6ff', .6, 6) + ell(200, 166, 110, 12, '#0a1436', .75, 6) + line('M108 158 C146 128 256 126 296 158', '#c6d6ff', 1.5, .55, 0, 'stroke-dasharray="5 4"') + ell(298, 158, 14, 12, '#ff9d5c', .6, 6)
    f += form(brim, grad([(0, '#5f7fd2'), (1, '#263b7a')]), bs, '#101b46', 4, tex='wool')
    # badge
    f += ell(202, 92, 21, 21, '#0a1436', .6, 3) + form('M182 88 A19 19 0 1 1 220 88 A19 19 0 1 1 182 88Z', grad([(0, '#fff0b8'), (.5, '#d9983a'), (1, '#7a4614')], 0, 0, 1, 1), ell(201, 88, 13, 13, '#8a5218', .6) + ell(202, 89, 12, 12, '#e2a640'), '#3c230c', 3) + path('M201 76 C210 86 209 97 201 99 C193 97 192 87 201 76Z', '#e8502c') + path('M201 85 C206 90 205 96 201 97 C197 96 197 90 201 85Z', '#ffd36a') + line('M187 82 C190 75 196 72 202 72', '#fffbe6', 2.4, .9)
    glow = f'<circle cx="314" cy="244" r="120" fill="{rad([(0,"#ffc870",.55),(.5,"#ff9f3a",.16),(1,"#ff9f3a",0)],314,244,120)}" style="mix-blend-mode:screen"/>'
    return wrap(back, f'<g transform="translate(16 6) scale(.92)">{f}</g>', glow)
# ---------------------------------------------------------------- Marnie Tuck
def marnie():
    D.clear(); R = random.Random(11); E = '#4a2114'
    back = scene(R, 310)
    # net loft lines with cork floats, out of focus
    back += line('M30 120 Q120 170 210 110', '#1c2f5a', 5, .7, 2) + ''.join(ell(x, y, 9, 9, '#c9573c', .8, 2) for x, y in ((66, 138), (104, 145), (140, 141))) + ell(60, 250, 70, 70, '#ff9f4a', .3, 14)
    f = ''
    # jumper: base, folds, rows of knit stitches and two cables
    body = 'M30 420 C36 348 76 322 142 306 L258 306 C324 322 364 348 370 420Z'
    k = ell(80, 410, 60, 80, '#7a5a34', .5, 14) + ell(200, 322, 100, 26, '#6b4a2a', .7, 8)
    for row in range(12):
        for col in range(30):
            x = 36 + col * 11.4; y = 312 + row * 10 + abs(x - 200) * .16
            k += line(f'M{x:.1f} {y:.1f} l4.4 6 l4.4 -6', '#a88a5c', 2, .5) + line(f'M{x:.1f} {y-1.6:.1f} l4.4 6 l4.4 -6', '#fffaf0', 1.3, .55)
    for cx in (120, 200):
        for row in range(7):
            y = 318 + row * 17 + abs(cx - 200) * .16
            k += ell(cx, y, 13, 9, '#8f7146', .55, 1) + form(f'M{cx-12} {y-8} C{cx-2} {y-10} {cx+12} {y} {cx+12} {y+8} C{cx+2} {y+9} {cx-12} {y} {cx-12} {y-8}Z', '#f3e6c8', line(f'M{cx-9} {y-5} Q{cx+2} {y-3} {cx+9} {y+5}', '#fffdf4', 3, .9, 1), '#9a7b4e', 1.4)
    f += form(body, grad([(0, '#f5e9cd'), (1, '#c2a676')]), k, '#4f3a20', 4)
    # neck, roll collar
    f += form('M156 270 H246 V322 H156Z', '#b9744a', ell(200, 288, 60, 24, '#4f2012', .85, 6), E, 3)
    col = 'M132 288 C156 308 246 308 268 288 C282 296 282 318 270 328 C242 346 158 346 130 328 C118 318 118 296 132 288Z'
    c = ell(200, 292, 76, 14, '#6b4a2a', .7, 6)
    for n in range(23):
        t = n / 22; x = 124 + 152 * t; y = 296 + 18 * math.sin(math.pi * t); l = (t - .5) * 12
        c += line(f'M{x:.1f} {y-10:.1f} Q{x+l+2:.1f} {y+8:.1f} {x+l:.1f} {y+30:.1f}', '#9a7b4e', 2.4, .6) + line(f'M{x+3:.1f} {y-8:.1f} Q{x+l+5:.1f} {y+8:.1f} {x+l+3:.1f} {y+28:.1f}', '#fffdf4', 2, .7)
    f += form(col, grad([(0, '#f8eed6'), (1, '#cdb385')]), c, '#4f3a20', 3.4)
    # net over the shoulder
    net = 'M236 330 C270 306 330 316 372 356 L376 424 L238 424 C250 392 250 360 236 330Z'
    n = path(net, '#17635c', .5)
    pts = lambda a, b: (232 + a * 17 + b * 3, 318 + b * 15 + 5 * math.sin(a * .9) + abs(a - 3) * 2)
    for a in range(10):
        for b in range(9):
            x, y = pts(a, b); x1, y1 = pts(a + .5, b + .5); x2, y2 = pts(a + 1, b)
            q = f'M{x:.1f} {y:.1f} Q{(x+x1)/2:.1f} {(y+y1)/2+3:.1f} {x1:.1f} {y1:.1f} Q{(x1+x2)/2:.1f} {(y1+y2)/2+3:.1f} {x2:.1f} {y2:.1f} M{x1:.1f} {y1:.1f} L{pts(a,b+1)[0]:.1f} {pts(a,b+1)[1]:.1f} M{x1:.1f} {y1:.1f} L{pts(a+1,b+1)[0]:.1f} {pts(a+1,b+1)[1]:.1f}'
            n += line(q, '#0f403c', 3.4, .6, 0, 'transform="translate(1.5 2.5)"') + line(q, '#8fe0d0', 2) + ell(x1, y1, 2.4, 2.4, '#d8fff4')
    f += form(net, 'none', n, '#0f403c', 0, 0)
    f += line('M234 330 C270 304 332 314 374 356', '#3a2412', 8) + line('M234 330 C270 304 332 314 374 356', '#c79a62', 5) + line('M234 329 C270 303 332 313 374 355', '#7a5228', 5, .7, 0, 'stroke-dasharray="1.5 5"')
    for x, y in ((250, 320), (290, 313), (330, 325)):
        f += ell(x + 2, y + 4, 14, 13, '#22140c', .5, 3) + form(f'M{x-13} {y} A13 12 0 1 1 {x+13} {y} A13 12 0 1 1 {x-13} {y}Z', grad([(0, '#ff9a78'), (.5, '#e2583c'), (1, '#8e261c')], 0, 0, 1, 1), ell(x - 4, y - 5, 5, 3.4, '#ffe9dc', .9, 1), '#5f1712', 3)
    # curls behind the face
    hp = ['#24110c', '#3a1d14', '#54301f', '#754a30', '#9a6a48']; gp = ['#5d5058', '#857a82', '#b3a9ae']
    def curl(x, y, s, grey=False, a0=0):
        p = gp if grey else hp[1:]; o = ell(x, y, s * 1.02, s * 1.02, '#24110c')
        for q in range(4):
            rr = s * (.92 - q * .22); a = a0 + q * 1.1; x0, y0 = x + rr * math.cos(a), y + rr * math.sin(a); x1, y1 = x + rr * math.cos(a + 3.9), y + rr * math.sin(a + 3.9)
            for w, cc, op in ((s * .22, p[min(len(p) - 1, q % len(p))], 1), (s * .07, p[-1], .8)): o += line(f'M{x0:.1f} {y0:.1f} A{rr:.1f} {rr:.1f} 0 1 1 {x1:.1f} {y1:.1f}', cc, round(w, 1), op)
        return o
    side = [(112, 170, 17), (100, 196, 18), (110, 218, 17), (98, 240, 18), (112, 262, 17), (126, 280, 14), (128, 190, 14), (124, 240, 14)]
    for m in (0, 1): f += ell(286 if m else 114, 226, 28, 66, '#24110c', 1, 3)
    for m in (0, 1):
        for q, (x, y, z) in enumerate(side): f += curl(400 - x if m else x, y + (3 if m else 0), z, (q + m) % 4 == 2, R.uniform(0, 6))
    # face
    face = 'M126 170 C118 222 128 268 160 292 C182 308 220 308 242 292 C274 268 283 222 275 170 C268 124 134 124 126 170Z'
    s = ell(276, 236, 30, 84, '#6b2e1c', .6, 14) + ell(200, 156, 88, 26, '#5a2415', .7, 8) + ell(130, 220, 20, 60, '#ffd9a8', .6, 8) + ell(200, 306, 62, 15, '#7a3820', .7, 8)
    s += ell(154, 240, 24, 16, '#d6553a', .42, 8) + ell(246, 240, 24, 16, '#c9482f', .42, 8) + ell(164, 202, 26, 16, '#8a4428', .42, 6) + ell(236, 202, 26, 16, '#7d3a22', .45, 6) + ell(198, 178, 12, 26, '#f6c594', .5, 6) + ell(198, 292, 18, 8, '#f0b482', .6, 4) + ell(150, 224, 18, 7, '#ffd9a8', .45, 4)
    f += form(face, grad([(0, '#e3a271'), (.5, '#cf8a5a'), (1, '#a9643c')], 0, 0, 1, 0), s, E, 3.2)
    # age: soft lines round eyes, mouth and brow
    for d, w, o in (('M168 230 Q158 240 152 254', 3, .4), ('M234 230 Q246 240 250 252', 3, .45), ('M146 221 Q162 229 180 221', 2, .4), ('M220 221 Q238 229 254 220', 2, .4), ('M172 164 Q200 158 226 163', 2, .3)): f += line(d, '#7a3820', w, o, 1)
    for sx, x in ((-1, 139), (1, 261)):
        for dy, l in ((-6, 9), (0, 11), (6, 9)): f += line(f'M{x} {206+dy*.6} q{sx*l*.6:.1f} {dy*.3:.1f} {sx*l} {dy}', '#6b2e1c', 1.8, .55)
    # nose
    f += ell(212, 222, 10, 18, '#7a3820', .5, 4) + path('M180 232 C178 218 190 210 199 211 C210 210 221 218 219 232 C214 242 186 242 180 232Z', '#d98f60', .85, 2) + line('M180 230 C177 238 184 243 190 239 M219 230 C222 238 215 243 209 239', '#5a2415', 3, .8) + line('M190 240 Q200 245 209 240', '#5a2415', 2.2, .6) + ell(197, 221, 5.5, 4, '#ffe6c4', .75, 1)
    # eyes: a little heavier lidded than Pip's; brows, one always up
    f += eye(165, 203, 20, 17, '#5b7f56', '#2e130c', 1, 5, 1, 2) + eye(235, 202, 20, 17, '#5b7f56', '#2e130c', 1, 5, 1, 0)
    for sx, cx, up in ((-1, 165, 0), (1, 235, 6)):
        for q in range(19):
            t = q / 18; x = cx + sx * (-22 + 48 * t); y = 181 - up - (9 + up * .5) * math.sin(math.pi * (.2 + .62 * t))
            f += lock(x - sx * 3, y + 4, x + sx * 10, y - 1 + 4 * t, 2 * sx, 7.4 - 3.4 * t, R.choice(['#24110c', '#3a1d14', '#54301f', '#3a1d14']))
    # wry closed smile
    f += ell(204, 276, 26, 6, '#6b2e1c', .4, 3) + path('M166 258 C182 262 190 259 200 261 C212 258 228 254 240 246 C234 266 216 273 200 273 C186 273 174 268 166 258Z', '#b1503c') + path('M178 267 C190 272 212 272 226 262 C218 274 190 278 178 267Z', '#d9775c', .8, 1)
    f += line('M163 257 C182 264 192 260 200 262 C214 260 230 254 243 244', '#4a160f', 3.4) + line('M240 240 Q247 244 246 252', '#5a2415', 3, .7) + line('M184 284 Q200 289 216 283', '#7a3820', 2.4, .5, 1) + ell(197, 268, 10, 2, '#ffc9ae', .6, 1)
    # hair at the brow
    for x, y, z, g in ((140, 160, 14, 0), (160, 154, 13, 1), (180, 150, 12, 0), (224, 143, 11, 0), (244, 146, 11, 0), (266, 156, 12, 0)): f += curl(x, y, z, g, R.uniform(0, 6))
    f += ell(200, 146, 84, 9, '#1a0906', .55, 6)
    # hoop
    f += ''.join(f'<circle cx="112" cy="{y}" r="13" fill="none" stroke="{c}" stroke-width="{w}"/>' for y, c, w in ((272, '#3c230c', 8), (272, '#e2a640', 5))) + line('M101 268 A12 12 0 0 1 110 260', '#fffbe0', 2.4)
    # netting needle, wound with twine, tucked behind the ear
    nd = form('M-9 -62 Q0 -84 9 -62 L9 50 L0 40 L-9 50Z', grad([(0, '#e8b67c'), (.5, '#b67a42'), (1, '#6e4222')], 0, 0, 1, 0), line('M-3 -60 V44', '#7a4c26', 1.2, .6) + line('M4 -50 V40', '#f6d3a0', 1.6, .7) + path('M-3 -58 Q0 -64 3 -58 V-24 H-3Z', '#3a2010'), '#3a2010', 3)
    nd += ''.join(line(f'M-10 {y} L10 {y+4}', c, 3.2) for y, c in ((-8, '#5fd0be'), (-3, '#8fe0d0'), (2, '#4fb8a8'), (7, '#8fe0d0'), (12, '#5fd0be')))
    f += f'<g transform="translate(300 156) rotate(26)">{nd}</g>'
    # headscarf: tails, dome with folds pulled to the knot, printed dots, stitched hem
    tg = lambda: grad([(0, '#7fe6d2'), (.5, '#36ab9b'), (1, '#17635c')], 0, 0, 1, 1); TE = '#0c3b37'
    f += form('M280 130 C312 108 342 116 350 138 C334 146 314 146 288 142Z', tg(), line('M286 136 Q314 122 344 134', '#0f4a45', 4, .5, 2) + line('M290 128 Q316 112 340 124', '#d8fff4', 3, .6, 1), TE, 3.4) + form('M282 138 C312 146 332 170 326 202 C306 194 288 172 278 146Z', tg(), line('M286 146 Q308 166 318 194', '#0f4a45', 4, .5, 2) + line('M296 146 Q316 164 322 184', '#d8fff4', 2.6, .5, 1), TE, 3.4)
    dome = 'M106 160 C82 78 136 26 202 26 C272 26 314 76 292 158 C254 120 146 120 106 160Z'
    q = ell(286, 100, 34, 70, '#0a3a36', .6, 14) + ell(150, 62, 46, 28, '#e4fff8', .6, 14) + ell(200, 148, 104, 16, '#0a3a36', .65, 8)
    for x, y in ((120, 116), (142, 78), (158, 110), (176, 50), (190, 84), (204, 114), (222, 54), (234, 90), (252, 118), (264, 74), (112, 140), (282, 108), (200, 30)): q += ell(x, y, 7, 6.4, '#fff3d6', .95) + ell(x + 1.4, y + 1.4, 4.6, 4, '#e2c99a', .5, 1)
    for d, w in (('M286 138 C240 96 180 84 118 104', 7), ('M286 134 C256 80 210 56 156 50', 6), ('M288 130 C280 90 262 60 232 38', 6), ('M284 142 C240 116 180 110 116 132', 5)): q += line(d, '#0c4540', w, .4, 3) + line(d, '#c9fff2', w * .5, .4, 2, 'transform="translate(-3 -6)"')
    q += line('M106 150 C148 110 252 110 292 148', '#e4fff8', 1.8, .7, 0, 'stroke-dasharray="5 4"')
    f += form(dome, grad([(0, '#74e2cd'), (.5, '#33a797'), (1, '#1a6f67')], 0, 0, 1, 1), q, TE, 4, tex='wool')
    f += form('M272 128 C276 116 296 116 300 130 C304 146 292 156 282 152 C272 148 268 140 272 128Z', tg(), ell(281, 126, 6, 5, '#e4fff8', .8, 2) + line('M276 142 Q288 146 298 136', '#0c4540', 3, .5, 1), TE, 3.4)
    return wrap(back, f'<g transform="translate(16 6) scale(.92)">{f}</g>')
A = {'who-pip': pip, 'who-pip-worried': lambda: pip(True), 'who-marnie': marnie}
if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for k, fn in A.items(): open(os.path.join(out, k + '.svg'), 'w').write(fn()); print(k)
