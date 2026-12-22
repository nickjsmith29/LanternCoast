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
def eye(x, y, w, h, iris, lid, out=1, look=2, smile=.5):
    """storybook eye: big soft iris tucked under the lid, no iris spokes, lower lid lifted by the smile. out = side of the outer corner"""
    c = uid('c'); xi, xo = x - out * w, x + out * w; top, bot = y - h * 1.42, y + h * (1.28 - .62 * smile)
    d = f'M{xi} {y+h*.3} C{x-out*w*.72} {top} {x+out*w*.62} {top} {xo} {y+h*.12} C{x+out*w*.6} {bot} {x-out*w*.6} {bot} {xi} {y+h*.3}Z'
    D.append(f'<clipPath id="{c}"><path d="{d}"/></clipPath>'); r = h * .86; ix, iy = x + look - out * w * .1, y - h * .08
    s = line(d, lid, 2.2, .45) + path(d, '#fffaf2') + f'<g clip-path="url(#{c})">' + ell(ix, iy, r, r, grad([(0, mix(iris, '#1a0a06', .72)), (.5, iris), (1, mix(iris, '#ffc27a', .5))])) + ell(ix, iy, r * .5, r * .54, '#1d0f0c') + ell(x, y - h * 1.02, w * 1.1, h * .5, '#5a3340', .42, 2) + '</g>'
    s += ell(ix - r * .34, iy - r * .36, r * .3, r * .33, '#fff') + ell(ix + r * .38, iy + r * .42, r * .13, r * .13, '#fff', .8)
    s += path(f'M{xi} {y+h*.34} C{x-out*w*.72} {top-1} {x+out*w*.62} {top-1} {xo} {y+h*.12} L{xo+out*4.5} {y-h*.16} C{x+out*w*.66} {top-6} {x-out*w*.7} {top-4} {xi} {y+h*.34}Z', lid)
    return s + line(f'M{x-out*w*.5} {y+h*(1.02-.46*smile)} Q{x} {y+h*(1.2-.46*smile)} {x+out*w*.7} {y+h*(.82-.42*smile)}', lid, 1.5, .4)
def brow(x0, y0, mx, my, x1, y1, w, c):
    """one smooth tapered brow with a rounded inner end"""
    n = 14; P = [((1-t)**2*x0 + 2*t*(1-t)*mx + t*t*x1, (1-t)**2*y0 + 2*t*(1-t)*my + t*t*y1, w * (.5 - .36 * t ** 1.4) * min(1, .35 + t * 4)) for t in (k / n for k in range(n + 1))]
    return path('M' + ' L'.join(f'{x:.1f} {y-h:.1f}' for x, y, h in P) + ' L' + ' L'.join(f'{x:.1f} {y+h:.1f}' for x, y, h in reversed(P)) + 'Z', c, 1, 0, f'stroke="{c}" stroke-width="2.4" {J}')
def clump(d, c0, c1, edge, strands=(), hi='#fff', w=2.4):
    """a big readable lock of hair with a few soft strands"""
    return form(d, grad([(0, c0), (1, c1)]), ''.join(line(q, hi, sw, o, 1) for q, sw, o in strands), edge, w)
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
    # ---- head, drawn upright then tipped a little so it isn't a stiff mask
    body, f = f, ''
    HE = '#7a2f10'
    f += clump('M118 150 C98 176 98 214 108 238 C116 236 120 230 122 224 C124 236 130 244 138 246 L262 246 C272 242 276 234 278 224 C282 232 286 236 292 236 C302 212 300 176 282 150Z', '#a8481a', '#c9601f', HE)
    for x, sx in ((120, 1), (281, -1)):
        f += form(f'M{x+10*sx} 192 C{x-4*sx} 182 {x-18*sx} 190 {x-16*sx} 210 C{x-14*sx} 226 {x-2*sx} 236 {x+10*sx} 230Z', '#f6b98f', ell(x - 1 * sx, 212, 8, 13, '#d47a55', .7, 3), E, 2.6)
    face = 'M124 182 C120 216 124 248 146 271 C163 288 184 295 201 295 C218 295 239 288 256 271 C278 248 282 216 277 182 C268 106 132 106 124 182Z'
    s = ell(118, 250, 30, 70, '#d07a54', .5, 14) + ell(200, 146, 90, 22, '#b8623f', .55, 8) + ell(276, 226, 14, 50, '#fff0c4', .7, 8) + ell(200, 300, 56, 12, '#cf7d56', .55, 8)
    s += ell(150, 246, 20, 14, '#f47c62', .5, 8) + ell(253, 246, 20, 14, '#f47c62', .5, 8)
    f += form(face, rad([(0, '#ffe2c2'), (.6, '#fbcaa0'), (1, '#efaa7e')], 196, 206, 104), s, E, 3)
    for sx in (-1, 1):
        for dx, dy, r in ((36, 0, 1.9), (45, 4, 2.2), (54, -1, 1.8), (41, 9, 1.7), (50, 11, 1.8)): f += ell(201 + sx * dx, 236 + dy + (sx > 0), r, r * .9, '#c8703f', .6)
    # small button nose: a soft shadow and a highlight, no hard nostrils
    f += ell(203, 239, 10, 6, '#e08a62', .6, 2) + line('M194 238 Q201 245 209 238', '#a9502e', 2.8, .85) + ell(200, 230, 5, 3.6, '#fff3dd', .75, 1)
    f += eye(166, 212, 22, 19.5, '#7a4420', '#4a2015', -1, 2, 0 if worried else .55) + eye(236, 212, 22, 19.5, '#7a4420', '#4a2015', 1, 2, 0 if worried else .55)
    if worried:
        f += brow(182, 174, 166, 174, 146, 186, 8, '#a3431a') + brow(220, 174, 236, 174, 256, 186, 8, '#a3431a')
        f += line('M185 267 Q194 258 203 261 Q212 264 219 260', '#7a2a1c', 3.6) + line('M194 275 Q202 273 210 275', '#c8704c', 2.4, .6, 1)
    else:
        f += brow(180, 180, 165, 170, 144, 182, 8, '#a3431a') + brow(222, 179, 237, 167, 258, 180, 8, '#a3431a')
        m = 'M172 254 C188 261 216 261 232 252 C231 272 218 283 202 283 C186 283 174 273 172 254Z'
        t = path('M170 250 C188 259 216 259 234 249 L230 262 C216 270 188 270 175 263Z', '#fffdf6') + path('M205 255 L214 255 Q214 270 209.500 270 Q205 270 205 255Z', '#7a1f22') + ell(202, 285, 17, 9, '#ef7d72')
        f += form(m, '#7a1f22', t, '#6e2418', 2.6) + line('M167 251 Q169 256 174 256 M237 249 Q236 254 231 255', '#8e3a22', 2.6, .8)
    f += line('M140 254 L156 262 M146 247 L162 255', '#ffffff', 4.5, .75, 1)
    # hair: sideburns and a swept fringe in a few big locks
    hs = lambda *a: [(q, 2.6, .55) for q in a]; H0, H1, HH = '#c9601f', '#f08c36', '#ffc47c'
    f += clump('M116 146 C112 176 116 196 126 214 C132 200 134 186 142 168 L146 146Z', H0, H1, HE, hs('M124 160 Q122 182 127 200'), HH) + clump('M285 146 C290 176 286 196 276 214 C270 200 268 186 260 168 L256 146Z', H0, H1, HE, hs('M277 160 Q280 182 275 200'), HH)
    for d, q in (('M236 130 C252 142 262 152 268 172 C252 172 236 162 222 146Z', 'M240 142 Q254 152 261 166'), ('M134 130 C130 148 134 162 144 174 C154 166 164 154 170 136Z', 'M146 144 Q142 156 146 166'), ('M156 130 C154 148 160 164 174 172 C184 162 192 150 194 132Z', 'M168 142 Q166 154 174 164'), ('M184 128 C184 146 194 162 212 168 C222 158 226 146 226 130Z', 'M198 140 Q200 152 211 161'), ('M212 128 C216 144 228 156 246 160 C250 150 250 140 246 128Z', 'M226 138 Q232 148 243 154')): f += clump(d, H0, H1, HE, hs(q), HH)
    f += ell(202, 136, 88, 10, '#4a1a0a', .5, 6)
    hat_, f = f, ''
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
    f = body + f'<g transform="rotate(-4 200 290)">{hat_}<g transform="translate(202 32) scale(1.02 .86) translate(-204 -20)">{f}</g></g>'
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
    # ---- head: loose wavy hair in big shapes, a warm grown-up face
    body, f = f, ''
    HE = '#24110c'; H0, H1, HH = '#4a2618', '#7a4830', '#b98258'; G = '#c9bfc0'
    hs = lambda c, *a: [(q, 3, .6) if c == HH else (q, 4.5, .8) for q in a]
    f += clump('M124 140 C98 156 88 180 96 200 C80 214 82 240 96 250 C86 268 98 294 120 292 C130 304 150 300 154 286 L160 150Z', H0, H1, HE, hs(HH, 'M112 164 C98 184 116 200 104 220 C96 238 112 250 106 270', 'M126 176 C116 196 130 214 118 236 C112 254 126 266 122 284'), HH, 3)
    f += clump('M276 140 C304 156 312 180 304 200 C320 214 318 240 304 250 C314 268 302 294 280 292 C270 304 250 300 246 286 L240 150Z', H0, H1, HE, hs(HH, 'M290 168 C304 186 286 202 298 222 C304 240 290 250 296 272', 'M276 200 C286 214 274 232 284 250'), HH, 3)
    f += line('M118 168 C106 188 122 206 111 228 C104 246 119 258 114 278', G, 4, .75, 1)
    face = 'M127 184 C123 220 128 250 149 274 C165 291 185 299 201 299 C217 299 237 291 253 274 C273 250 280 220 275 184 C266 104 136 104 127 184Z'
    s = ell(280, 244, 28, 74, '#8a4428', .5, 14) + ell(200, 146, 88, 20, '#7a3a20', .55, 8) + ell(128, 222, 13, 46, '#ffdcae', .5, 8) + ell(200, 303, 56, 12, '#8e4a2c', .55, 8)
    s += ell(151, 248, 20, 13, '#dc6648', .42, 8) + ell(251, 248, 20, 13, '#d85f42', .42, 8)
    f += form(face, rad([(0, '#e9b083'), (.6, '#d69362'), (1, '#b9713f')], 192, 208, 106), s, E, 3)
    # a few soft laugh lines, nothing carved
    f += line('M176 246 Q167 252 164 260 M228 246 Q238 251 241 258', '#a35c38', 2.6, .5, 1) + line('M141 219 L134 215 M141 225 L133 226 M260 218 L267 214 M260 224 L268 225', '#8e4a2c', 2, .6)
    f += ell(204, 243, 13, 6, '#a9623c', .55, 2) + line('M190 239 Q193 245 201 245 Q210 245 213 238', '#7a3a20', 2.8, .85) + ell(200, 231, 5.5, 4.5, '#ffe3c0', .65, 2)
    f += eye(166, 213, 21, 17, '#6e4526', '#33150d', -1, 2, .95) + eye(236, 212, 21, 17.5, '#6e4526', '#33150d', 1, 2, .9)
    f += brow(183, 187, 166, 178, 144, 189, 8, '#3a1d14') + brow(219, 183, 237, 167, 259, 182, 8, '#3a1d14')
    # one-sided smile
    f += path('M178 265 C190 270 212 271 229 260 C222 277 192 280 178 265Z', '#c4614c') + ell(204, 271, 10, 2.4, '#eb9a80', .7, 1) + line('M171 262 C186 269 214 269 235 256', '#6b2318', 3.2) + line('M234 251 Q239 255 237 260', '#8e4a2c', 2.6, .8)
    # hair swept back from a side parting under the scarf
    f += clump('M178 118 C166 146 146 154 136 172 C130 184 128 194 124 206 C114 188 114 160 124 136Z', H0, H1, HE, hs(HH, 'M164 134 C152 150 134 156 127 180'), HH) + line('M156 134 C146 146 130 154 123 172', G, 4, .7, 1)
    f += clump('M172 118 C196 146 232 146 256 162 C268 172 274 186 278 204 C290 184 288 156 276 134Z', H0, H1, HE, hs(HH, 'M196 132 C224 144 256 146 274 176', 'M216 130 C240 138 264 142 278 164'), HH)
    f += ell(200, 134, 84, 9, '#1a0906', .5, 6)
    # hoop
    f += ''.join(f'<circle cx="112" cy="{y}" r="13" fill="none" stroke="{c}" stroke-width="{w}"/>' for y, c, w in ((272, '#3c230c', 8), (272, '#e2a640', 5))) + line('M101 268 A12 12 0 0 1 110 260', '#fffbe0', 2.4)
    # netting needle, wound with twine, tucked behind the ear
    nd = form('M-9 -62 Q0 -84 9 -62 L9 50 L0 40 L-9 50Z', grad([(0, '#e8b67c'), (.5, '#b67a42'), (1, '#6e4222')], 0, 0, 1, 0), line('M-3 -60 V44', '#7a4c26', 1.2, .6) + line('M4 -50 V40', '#f6d3a0', 1.6, .7) + path('M-3 -58 Q0 -64 3 -58 V-24 H-3Z', '#3a2010'), '#3a2010', 3)
    nd += ''.join(line(f'M-10 {y} L10 {y+4}', c, 3.2) for y, c in ((-8, '#5fd0be'), (-3, '#8fe0d0'), (2, '#4fb8a8'), (7, '#8fe0d0'), (12, '#5fd0be')))
    f += f'<g transform="translate(300 156) rotate(26)">{nd}</g>'
    head_, f = f, ''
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
    f = body + f'<g transform="rotate(3 200 290)">{head_}<g transform="translate(200 28) scale(1.03 .9) translate(-200 -20)">{f}</g></g>'
    return wrap(back, f'<g transform="translate(16 6) scale(.92)">{f}</g>')
A = {'who-pip': pip, 'who-pip-worried': lambda: pip(True), 'who-marnie': marnie}
if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for k, fn in A.items(): open(os.path.join(out, k + '.svg'), 'w').write(fn()); print(k)
