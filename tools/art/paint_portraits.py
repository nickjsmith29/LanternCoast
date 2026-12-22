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
# ---------------------------------------------------------------- shared parts for the rest of the village
LIGHT = ('#ffdcbc', '#f3bd93', '#dd9468', '#a85a38', '#f07c62'); TAN = ('#f6cda0', '#e6ae7c', '#c98853', '#8e5430', '#e8755a'); DEEP = ('#b87a52', '#9a5f3c', '#744227', '#4a2616', '#c85a40')
def skull(d, sk, E):
    """face with one soft light from the left, cheeks and a shaded brow and chin"""
    s = ell(280, 240, 26, 74, sk[3], .4, 14) + ell(200, 142, 90, 20, sk[3], .45, 8) + ell(128, 224, 13, 48, mix(sk[0], '#ffffff', .35), .5, 8) + ell(200, 304, 58, 12, sk[3], .5, 8) + ell(150, 247, 20, 13, sk[4], .45, 8) + ell(252, 247, 20, 13, sk[4], .45, 8)
    return form(d, rad([(0, sk[0]), (.6, sk[1]), (1, sk[2])], 194, 206, 108), s, E, 3)
def ears(sk, E, dx=0, y=0):
    return ''.join(form(f'M{x+10*k} {190+y} C{x-6*k} {178+y} {x-20*k} {188+y} {x-18*k} {210+y} C{x-15*k} {228+y} {x-2*k} {238+y} {x+10*k} {231+y}Z', sk[1], ell(x - 2 * k, 211 + y, 8, 14, sk[3], .5, 3), E, 2.6) for x, k in ((120 - dx, 1), (281 + dx, -1)))
def nose(sk, w=11, h=0, y=239):
    """rounded nose tip: soft shadow, one curved line, one highlight. h lifts a bridge highlight for longer noses"""
    f = ell(203, y + 2, w + 2, 6, sk[3], .4, 2) + (ell(198, y - 16, 4, h, sk[0], .6, 3) if h else '')
    return f + line(f'M{200-w} {y-2} Q{200-w+2} {y+5} {200-w*.3:.1f} {y+4} Q201 {y+7} {200+w*.45:.1f} {y+4} Q{200+w} {y+5} {201+w} {y-3}', mix(sk[3], '#000000', .15), 2.8, .85) + ell(199, y - 9, w * .5, w * .36, '#fff3dd', .7, 1)
def torso(d, c0, c1, inner, E): return form(d, grad([(0, c0), (1, c1)]), ell(70, 400, 70, 80, mix(c1, '#000000', .4), .5, 14) + ell(200, 322, 96, 24, mix(c1, '#000000', .5), .6, 8) + ell(318, 350, 40, 40, mix(c0, '#ffffff', .4), .35, 14) + inner, E, 4)
def button(x, y, r=7): return ell(x + 1, y + 2, r + 1, r + 1, '#2a180a', .6, 1) + ell(x, y, r, r, '#d9983a') + ell(x, y, r * .68, r * .68, '#9a5e1c') + ell(x - r * .35, y - r * .4, r * .32, r * .25, '#fff6cf')
def neck(sk, E): return form('M154 262 H248 V326 H154Z', sk[2], ell(200, 288, 60, 22, sk[3], .8, 6), E, 3)
def compose(back, body, head, tilt, glow=''): return wrap(back, f'<g transform="translate(16 6) scale(.92)">{body}<g transform="rotate({tilt} 200 290)">{head}</g></g>', glow)
BODY = 'M34 420 C40 346 80 318 144 304 L256 304 C320 318 360 346 366 420Z'
def hs(*a, w=2.8, o=.55): return [(q, w, o) for q in a]

# ---------------------------------------------------------------- Bram Stone, quarryman
def bram():
    D.clear(); R = random.Random(21); E = '#4a2114'; back = scene(R, 90)
    # pickaxe over the far shoulder
    back += f'<g transform="translate(318 178) rotate(17) scale(.86)">{form("M-7 -70 H7 V200 H-7Z", grad([(0, "#d8a066"), (1, "#7a4c26")], 0, 0, 1, 0), line("M-2 -60 V190", "#f6d3a0", 2, .6), "#3a2010", 3)}{form("M-74 -34 C-40 -76 40 -76 74 -34 C40 -54 -40 -54 -74 -34Z", grad([(0, "#e4ebf5"), (1, "#66718a")]), line("M-60 -44 C-30 -66 20 -68 50 -54", "#ffffff", 3, .8, 1), "#1e2536", 3.4)}</g>'
    b = torso('M14 420 C18 338 70 308 138 298 L262 298 C330 308 382 338 386 420Z', '#5f7fa8', '#2f4468', ''.join(line(d, '#22334f', 7, .5, 3) for d in ('M86 340 C104 366 100 396 92 420', 'M314 340 C298 366 302 396 310 420')) + line('M200 330 V420', '#22334f', 3, .8) + ell(200, 372, 5, 5, '#e9dcc0'), '#16203a')
    for x0, x1 in ((112, 128), (288, 272)): b += line(f'M{x0} 312 Q{x1} 360 {x1} 420', '#3a2010', 21) + line(f'M{x0} 312 Q{x1} 360 {x1} 420', '#9a6234', 16) + line(f'M{x0-5} 314 Q{x1-5} 360 {x1-5} 420', '#dba468', 1.6, .8, 0, 'stroke-dasharray="5 4"')
    b += neck(LIGHT, E); sk = LIGHT
    f = ears(sk, E, 5) + skull('M118 184 C113 224 118 256 144 280 C164 294 184 299 201 299 C218 299 238 294 258 280 C284 256 289 224 283 184 C272 104 130 104 118 184Z', sk, E)
    f += eye(165, 209, 19, 16, '#4f7396', '#3a1d14', -1, 2, .8) + eye(237, 209, 19, 16, '#4f7396', '#3a1d14', 1, 2, .8)
    f += brow(184, 189, 166, 177, 139, 190, 14, '#4a2c1e') + brow(218, 187, 237, 173, 263, 186, 14, '#4a2c1e')
    BE = '#2a1710'; B0, B1, BH = '#6a4430', '#472a1c', '#b0825c'
    f += clump('M113 196 C104 244 106 296 134 326 C146 332 150 326 154 334 C168 352 184 346 194 354 C204 360 212 350 222 350 C240 350 246 334 256 332 C292 304 298 244 288 196 C284 224 274 240 254 244 C236 240 218 246 201 250 C184 246 166 240 148 244 C128 240 118 224 113 196Z', B0, B1, BE, hs('M122 238 C124 270 134 296 150 314', 'M142 256 C144 284 156 310 172 330', 'M168 288 C172 308 182 326 192 338', 'M232 290 C230 310 224 326 214 338', 'M260 256 C258 284 248 308 232 328', 'M279 238 C278 268 268 294 254 312', w=3.4), BH, 3)
    f += line('M160 262 C160 288 172 312 184 326 M246 268 C244 292 236 308 226 320', '#cfc6bd', 3, .55, 1)
    f += path('M182 268 C192 276 212 276 222 267 C218 284 188 285 182 268Z', '#4a1c14') + path('M186 275 C194 281 210 281 218 274 C212 286 192 287 186 275Z', '#b8705a')
    for k in (1, -1):
        X = lambda v: 201 + k * v
        f += clump(f'M{X(0)} 244 C{X(14)} 236 {X(34)} 240 {X(46)} 252 C{X(52)} 260 {X(60)} 262 {X(66)} 258 C{X(60)} 276 {X(40)} 280 {X(24)} 274 C{X(12)} 270 {X(2)} 264 {X(0)} 256Z', '#7a5038', '#54321f', BE, hs(f'M{X(8)} 250 C{X(22)} 248 {X(36)} 258 {X(50)} 268', f'M{X(8)} 258 C{X(20)} 260 {X(30)} 268 {X(42)} 272'), BH, 2.6)
    f += nose(sk, 15, 9, 238)
    f += line('M136 236 L148 240 M262 226 L270 232', '#8f97a8', 5, .45, 2)
    # knit beanie with a ribbed cuff
    K = '#1e2230'; dome = 'M112 160 C100 80 146 38 202 38 C258 38 302 80 290 160Z'
    ds = ell(130, 110, 34, 60, '#10131e', .5, 14) + ell(170, 66, 44, 20, '#dfe6f4', .45, 8)
    for q in range(9):
        x = 124 + q * 19; ds += line(f'M{x} 150 Q{x+(200-x)*.25:.0f} 84 {x+(202-x)*.8:.0f} 42', '#2c3346', 3.4, .6) + line(f'M{x+4} 150 Q{x+4+(200-x)*.25:.0f} 84 {x+3+(202-x)*.8:.0f} 42', '#b8c2d8', 1.5, .45)
    f += form(dome, grad([(0, '#8b97b2'), (1, '#4c566f')]), ds, K, 4, tex='wool')
    cu = ell(200, 176, 100, 9, '#10131e', .6, 6) + ''.join(line(f'M{104+q*9.2:.1f} 128 V178', '#2c3346', 2.6, .6) + line(f'M{107.5+q*9.2:.1f} 128 V178', '#cdd6e8', 1.6, .45) for q in range(22))
    f += form('M104 146 C104 134 112 132 122 131 C172 122 230 122 280 131 C292 132 298 136 298 148 L297 164 C296 174 288 174 278 172 C228 163 174 163 124 172 C112 174 105 172 104 162Z', grad([(0, '#a3aec6'), (1, '#5a657f')]), cu, K, 4)
    return compose(back, b, f, -2)

# ---------------------------------------------------------------- Brother Tam, bell ringer
def tam():
    D.clear(); R = random.Random(33); E = '#371a10'; back = scene(R, 300); sk = DEEP
    # the chapel bell behind the shoulder
    be = line('M0 -120 V-34', '#d9b27a', 5) + line('M0 -120 V-34', '#8a5e2c', 5, .8, 0, 'stroke-dasharray="2 5"') + ell(0, 34, 9, 9, '#5a3410') + form('M-9 -34 C-9 -44 9 -44 9 -34 C30 -28 28 6 38 24 C40 30 -40 30 -38 24 C-28 6 -30 -28 -9 -34Z', grad([(0, '#8a5218'), (.3, '#ffe9a8'), (.6, '#d9983a'), (1, '#6e3f12')], 0, 0, 1, 0), line('M-34 16 Q0 24 34 16 M-26 -10 Q0 -4 26 -10', '#7a4614', 2.6, .8), '#3c230c', 3.4)
    back += ell(78, 176, 60, 60, '#ffc25e', .35, 14) + f'<g transform="translate(84 176) rotate(9) scale(1.1)">{be}</g>'
    b = torso(BODY, '#a06c42', '#5a3520', ''.join(line(d, '#3a2010', 8, .45, 3) for d in ('M100 344 C116 370 112 396 104 420', 'M300 344 C286 370 290 396 296 420', 'M160 346 C166 376 164 400 160 420', 'M244 346 C238 376 240 400 244 420')), '#2a160c')
    b += neck(sk, E)
    # hood folded round the neck
    b += form('M118 286 C100 300 96 328 116 340 C150 358 180 372 200 392 C220 372 252 358 286 340 C306 328 302 300 284 286 C276 306 236 330 201 336 C166 330 126 306 118 286Z', grad([(0, '#b98050'), (1, '#6e4226')]), ell(200, 326, 80, 14, '#2a160c', .55, 6) + line('M112 306 C130 334 176 346 200 366 C226 346 272 334 290 306', '#3a2010', 5, .5, 2) + line('M108 318 C130 342 172 356 198 378', '#e6b684', 3, .6, 1), '#2a160c', 3.6, tex='wool')
    W0, W1, WE = '#ffffff', '#c3c8d6', '#59607a'
    f = clump('M136 150 C112 146 98 164 102 182 C88 194 88 214 98 224 C92 240 104 256 122 252 C136 244 140 190 136 150Z', W0, W1, WE, hs('M122 162 C108 178 112 190 106 206 C102 222 108 232 112 242', w=3), '#8f97ae', 2.8) + clump('M265 150 C289 146 303 164 299 182 C313 194 313 214 303 224 C309 240 297 256 279 252 C265 244 261 190 265 150Z', W0, W1, WE, hs('M279 162 C293 178 289 190 295 206 C299 222 293 232 289 242', w=3), '#8f97ae', 2.8)
    f += ears(sk, E, -1, 4)
    f += skull('M122 186 C116 224 122 254 146 276 C164 293 184 300 201 300 C218 300 238 293 256 276 C280 254 286 224 280 186 C276 72 126 72 122 186Z', sk, E)
    f += ell(172, 118, 30, 15, '#ffe3c4', .55, 8) + ell(164, 112, 11, 5, '#fff6e6', .7, 2, -24) + line('M168 156 Q200 148 234 155', '#4a2616', 2.4, .35, 1)
    # eyes shut in a smile
    for x in (165, 237): f += line(f'M{x-19} 216 Q{x} 194 {x+19} 215', '#24100a', 5) + line(f'M{x-14} 224 Q{x} 229 {x+14} 223', '#4a2616', 2, .45)
    f += line('M141 210 L133 206 M141 217 L132 218 M261 209 L269 205 M261 216 L270 217', '#4a2616', 2.2, .6)
    f += clump('M186 186 C180 172 152 168 138 184 C134 190 138 196 144 193 C158 188 172 190 182 194 C188 194 188 190 186 186Z', W0, W1, WE, hs('M150 184 Q164 178 178 187', w=2), '#8f97ae', 2.4) + clump('M216 185 C222 171 250 167 264 182 C268 188 264 195 258 192 C244 187 230 189 220 193 C214 193 214 189 216 185Z', W0, W1, WE, hs('M224 186 Q238 177 252 182', w=2), '#8f97ae', 2.4)
    f += line('M176 246 Q166 252 164 262 M228 246 Q238 252 240 261', '#4a2616', 2.6, .5, 1) + nose(sk, 14, 0, 238)
    m = 'M172 258 C188 264 216 264 232 257 C230 274 217 283 202 283 C187 283 174 275 172 258Z'
    f += form(m, '#5a1418', path('M168 254 C188 263 216 263 236 253 L230 266 C216 272 188 272 176 267Z', '#fffaf0') + ell(202, 285, 16, 8, '#d9665c'), '#371008', 2.6) + line('M167 255 Q169 260 174 260 M237 253 Q236 258 231 259', '#4a2616', 2.6, .8)
    return compose(back, b, f, -4)

# ---------------------------------------------------------------- Cobb, head lamplighter
def cobb():
    D.clear(); R = random.Random(45); E = '#5b2a1a'; back = scene(R, 90); sk = LIGHT
    # his lamp, blown out, with a curl of smoke
    back += f'<g transform="translate(330 262)">{line("M0 36 V170", "#1c2438", 11)}{line("M0 36 V170", "#66728f", 6)}</g>' + lantern(326, 236, 1.0).replace('#ffcf73', '#33405f').replace('#fff"', '#3b4a6c"')
    back = back.replace('opacity="0.95" filter="url(#b1)"', 'opacity="0" filter="url(#b1)"') + ell(326, 243, 15, 20, '#26304c', .92) + line('M320 226 L324 252', '#8fa3cc', 3, .5, 1) + line('M326 190 C312 174 342 162 328 144 C318 130 336 120 330 106', '#d5def0', 7, .55, 2)
    b = torso(BODY, '#3f7a5c', '#1d4434', ''.join(line(d, '#12301f', 8, .5, 3) for d in ('M96 344 C112 370 108 396 100 420', 'M304 344 C288 370 292 396 300 420')), '#0d2418')
    b += neck(sk, E)
    # lapels and a cream neckerchief
    b += form('M140 304 C116 322 118 352 150 372 L196 420 L200 350Z', grad([(0, '#58997a'), (1, '#24533f')]), line('M136 320 C128 344 158 368 184 398', '#a8dcc0', 2.4, .6, 1), '#0d2418', 3.4) + form('M262 304 C286 322 284 352 252 372 L206 420 L202 350Z', grad([(0, '#4d8c6e'), (1, '#1d4434')]), line('M268 320 C274 342 248 366 222 394', '#a8dcc0', 2.2, .5, 1), '#0d2418', 3.4)
    b += form('M140 290 C156 312 246 312 262 290 C274 300 270 322 254 330 C226 344 174 344 148 330 C132 322 128 300 140 290Z', grad([(0, '#fff3da'), (1, '#d2b88c')]), ell(200, 300, 66, 11, '#7a5a34', .6, 6) + line('M146 312 C172 330 230 330 256 312', '#a88a5c', 3, .6, 1), '#4f3a20', 3.4) + form('M190 332 C176 344 168 362 172 380 C186 376 196 364 202 350 C210 364 220 374 234 376 C236 358 226 342 212 332Z', grad([(0, '#fff3da'), (1, '#c9ad80')]), line('M194 340 C184 352 180 364 178 374 M210 340 C220 350 226 362 230 370', '#a88a5c', 2.6, .7), '#4f3a20', 3.2) + form('M188 330 C190 320 212 320 215 330 C216 344 188 344 188 330Z', '#f2e2c0', ell(198, 328, 6, 3, '#fff', .8, 1), '#4f3a20', 3)
    G0, G1, GE, GH = '#7d8497', '#4c5266', '#262a38', '#c9d0e0'
    f = clump('M130 150 C112 170 110 214 118 244 C128 246 136 238 138 228 L146 150Z', G0, G1, GE, hs('M126 168 C118 192 120 216 126 234'), GH, 2.8) + clump('M271 150 C289 170 291 214 283 244 C273 246 265 238 263 228 L255 150Z', G0, G1, GE, hs('M275 168 C283 192 281 216 275 234'), GH, 2.8)
    f += ears(sk, E, -5, 3)
    f += skull('M132 180 C128 222 132 258 156 284 C172 300 188 306 201 306 C214 306 230 300 246 284 C270 258 274 222 270 180 C262 104 140 104 132 180Z', sk, E)
    f += eye(168, 212, 19, 17, '#6b7a4a', '#3a1d14', -1, 2, .4) + eye(234, 212, 19, 17, '#6b7a4a', '#3a1d14', 1, 2, .4)
    f += brow(184, 189, 168, 183, 146, 190, 10, '#4c5266') + brow(218, 183, 235, 166, 257, 179, 10, '#4c5266')
    f += line('M178 252 Q168 256 164 266 M226 252 Q236 256 239 265', '#a85a38', 2.4, .45, 1) + line('M188 284 Q201 279 214 283', '#8e3a2a', 3.4) + line('M194 291 Q202 289 209 291', '#c8704c', 2.4, .5, 1)
    # handlebar moustache
    for k in (1, -1):
        X = lambda v: 201 + k * v
        f += clump(f'M{X(0)} 254 C{X(12)} 248 {X(28)} 254 {X(42)} 266 C{X(52)} 272 {X(62)} 266 {X(60)} 252 C{X(72)} 264 {X(66)} 284 {X(46)} 283 C{X(28)} 282 {X(12)} 276 {X(0)} 266Z', '#949cb0', '#555c72', GE, hs(f'M{X(8)} 258 C{X(22)} 260 {X(34)} 276 {X(52)} 276', f'M{X(8)} 265 C{X(18)} 268 {X(26)} 274 {X(36)} 278'), '#e6ebf6', 2.6)
    f += nose(sk, 12, 12, 243)
    f += ell(252, 240, 11, 6, '#2c2a36', .38, 2, -20) + ell(147, 168, 8, 5, '#2c2a36', .28, 2, 15)
    # battered stovepipe hat
    P = '#1d1230'; crown = 'M134 142 C136 104 132 62 126 34 C160 18 244 16 280 32 C272 62 268 104 270 140Z'
    cs = ell(142, 90, 20, 60, '#1d1230', .5, 14) + ell(176, 66, 14, 42, '#d3bff0', .5, 8) + ell(262, 90, 14, 50, '#ff9d5c', .25, 8) + ell(202, 31, 72, 8, '#c4aee6', .35, 3) + line('M236 40 C226 58 246 66 236 84', '#1d1230', 5, .35, 3)
    f += form(crown, grad([(0, '#7a5a9c'), (1, '#46306a')]), cs, P, 4, tex='wool') + form('M133 142 C135 128 135 120 134 112 C174 100 232 100 270 111 C269 120 269 130 270 141Z', grad([(0, '#e6b050'), (1, '#9a5e1c')]), line('M138 118 C176 107 230 107 266 117', '#fff0b8', 2.4, .7), P, 3)
    f += form('M94 150 C96 134 128 138 146 136 C180 130 226 130 258 135 C278 138 306 132 308 148 C306 168 272 166 252 161 C218 154 184 154 150 161 C126 167 96 168 94 150Z', grad([(0, '#8a6aae'), (1, '#3c2860')]), ell(200, 164, 100, 8, P, .6, 6) + line('M108 146 C140 142 170 136 204 136 C240 136 270 142 296 142', '#d3bff0', 2.4, .6, 1), P, 4, tex='wool')
    f += form('M185 122 A17 17 0 1 1 219 122 A17 17 0 1 1 185 122Z', grad([(0, '#fff0b8'), (.5, '#d9983a'), (1, '#7a4614')], 0, 0, 1, 1), ell(202, 122, 11, 11, '#8a5218', .6), '#3c230c', 3) + path('M201 111 C209 120 208 130 201 132 C194 130 193 121 201 111Z', '#e8502c') + path('M201 119 C205 123 205 129 201 130 C197 129 197 124 201 119Z', '#ffd36a')
    return compose(back, b, f, 4)

# ---------------------------------------------------------------- Odette Keel, boat builder
def odette():
    D.clear(); R = random.Random(57); E = '#5b2a1a'; back = scene(R, 300); sk = TAN
    # ribs of a half-built boat
    back += ''.join(line(d, '#3a2010', 15) + line(d, '#b67a42', 10) + line(d, '#f0c48c', 2.4, .7, 0, 'transform="translate(-3 -1)"') for d in ('M52 330 C40 270 44 220 66 176', 'M92 330 C78 270 80 214 100 164', 'M352 330 C364 270 360 220 338 176'))
    b = torso(BODY, '#fdf6e6', '#c9b48e', ''.join(line(f'M20 {y} C100 {y-26} 300 {y-26} 380 {y}', '#c9473a', 9, .85) for y in (346, 372, 398, 424)), '#4f3a20')
    b += neck(sk, E) + form('M140 296 C156 318 246 318 262 296 L272 312 C246 340 156 340 130 312Z', grad([(0, '#fffaf0'), (1, '#d8c49c')]), ell(200, 304, 62, 9, '#7a5a34', .5, 6), '#4f3a20', 3.2)
    # dungarees
    for d in ('M106 318 L136 372', 'M296 318 L266 372'): b += line(d, '#16264e', 25) + line(d, '#4a6db4', 19) + line(d, '#c6d6ff', 1.6, .6, 0, 'stroke-dasharray="5 4" transform="translate(-6 2)"')
    b += form('M122 366 C160 358 242 358 280 366 L290 424 H112Z', grad([(0, '#5b80cc'), (1, '#2c4684')]), line('M128 373 C164 366 238 366 274 373', '#c6d6ff', 1.6, .7, 0, 'stroke-dasharray="5 4"') + ell(140, 410, 30, 30, '#16264e', .4, 8), '#16264e', 3.6) + button(136, 374, 9) + button(266, 374, 9)
    H0, H1, HE, HH = '#33304a', '#1c1a2c', '#0d0c18', '#7f86b8'
    f = clump('M200 24 C172 20 158 44 166 66 C172 88 230 88 238 64 C244 42 228 22 200 24Z', H0, H1, HE, hs('M176 56 C178 36 200 30 218 40', 'M182 70 C196 78 218 72 226 56', w=3.4), HH, 3.4)
    f += f'<g transform="translate(216 46) rotate(62)">{form("M-5 -58 H5 V44 L0 56 L-5 44Z", "#f2b23c", line("M-1 -56 V42", "#ffe9a8", 2, .8) + path("M-5 44 H5 L0 56Z", "#f6dcb0") + path("M-5 -58 H5 V-48 H-5Z", "#e2675a"), "#4a2a0c", 2.6)}</g>'
    f += clump('M200 62 C130 60 104 116 110 176 C108 206 112 230 122 244 L140 240 L262 240 L280 244 C290 230 294 206 291 176 C298 116 270 60 200 62Z', H0, H1, HE, hs('M124 130 C134 98 158 80 186 74', w=4), HH, 3.4)
    f += ears(sk, E)
    f += skull('M126 184 C122 218 126 248 148 272 C164 289 184 297 201 297 C218 297 238 289 254 272 C276 248 280 218 275 184 C266 106 136 106 126 184Z', sk, E)
    f += eye(166, 212, 21, 18, '#4a2c1c', '#1c1018', -1, 2, .75) + eye(236, 211, 21, 18, '#4a2c1c', '#1c1018', 1, 2, .7)
    f += brow(183, 186, 166, 176, 144, 187, 8, '#1c1a2c') + brow(219, 182, 237, 166, 259, 180, 8, '#1c1a2c')
    f += nose(sk, 10)
    m = 'M172 257 C190 263 214 261 234 249 C234 269 220 280 204 280 C188 280 176 272 172 257Z'
    f += form(m, '#6a1a1e', path('M168 252 C190 262 214 260 238 245 L233 261 C216 270 190 271 177 266Z', '#fffdf6') + ell(204, 283, 16, 8, '#ef7d72'), '#6e2418', 2.6) + line('M167 254 Q169 259 174 259 M237 245 Q239 251 234 252', '#8e5430', 2.6, .8)
    f += line('M250 234 L264 244', '#f0c48c', 4.5, .9) + line('M250 234 L264 244', '#9a5e34', 1.4, .6, 0, 'transform="translate(1 3)"')
    # side-swept fringe and loose strands
    f += clump('M224 94 C190 112 146 124 134 160 C130 178 130 196 124 212 C108 178 112 118 160 90Z', H0, H1, HE, hs('M200 104 C166 122 136 140 126 178', 'M176 104 C146 120 126 144 121 174', w=3.2), HH, 3) + clump('M214 92 C224 122 256 134 268 160 C274 178 274 196 279 210 C294 176 290 122 246 92Z', H0, H1, HE, hs('M232 106 C246 130 270 142 278 176', w=3.2), HH, 3)
    # goggles pushed up on the hair
    f += line('M112 146 C142 112 260 112 290 146', '#2c1a10', 17) + line('M112 146 C142 112 260 112 290 146', '#8a5a34', 12) + line('M114 142 C144 109 258 109 288 142', '#d8a066', 2, .7)
    for x in (168, 234): f += ell(x + 1, 127, 29, 25, '#0d0c18', .5, 3) + form(f'M{x-27} 122 A27 23 0 1 1 {x+27} 122 A27 23 0 1 1 {x-27} 122Z', grad([(0, '#fff0b8'), (.5, '#d9983a'), (1, '#7a4614')], 0, 0, 1, 1), '', '#3c230c', 3.4) + form(f'M{x-19} 122 A19 16 0 1 1 {x+19} 122 A19 16 0 1 1 {x-19} 122Z', grad([(0, '#d8fbff'), (.5, '#6cc4d8'), (1, '#256a86')], 0, 0, 1, 1), line(f'M{x-10} 128 L{x+2} 112 M{x-2} 131 L{x+9} 116', '#ffffff', 4, .7, 1), '#3c230c', 2.6)
    f += line('M195 121 Q201 115 207 121', '#3c230c', 9) + line('M195 121 Q201 115 207 121', '#d9983a', 5)
    return compose(back, b, f, 4)

# ---------------------------------------------------------------- Nan Wick, the old keeper
def nan():
    D.clear(); R = random.Random(69); E = '#6a3524'; back = scene(R, 300); sk = ('#ffe4cc', '#f6c8a4', '#dfa07a', '#b06a4a', '#f2806a')
    back += ell(76, 236, 110, 110, '#e8772a', .5, 14) + ell(82, 240, 60, 60, '#ffc25e', .6, 14) + line('M84 60 V196', '#1c2438', 9) + line('M84 60 V196', '#66728f', 5) + lantern(84, 240, 1.0)
    b = torso(BODY, '#3d5a9a', '#1b2c5a', line('M200 330 V420', '#0d1736', 4, .9) + ''.join(line(d, '#0d1736', 8, .5, 3) for d in ('M96 350 C112 372 108 398 102 420', 'M304 350 C290 372 294 398 300 420')), '#0d1736') + ''.join(button(x, y, 8) for x in (176, 226) for y in (376, 404))
    b += neck(sk, E)
    # thick knitted shawl collar
    sh = 'M122 288 C96 300 78 326 86 346 C124 352 172 362 200 384 C230 362 278 352 316 346 C324 326 306 300 280 288 C268 310 236 326 201 330 C166 326 134 310 122 288Z'
    k = ell(200, 322, 84, 14, '#5a1a30', .6, 6)
    for q in range(5):
        for x in range(76, 330, 12): y = 304 + q * 15 + 26 * math.exp(-((x - 200) / 70) ** 2); k += line(f'M{x} {y:.1f} l4.6 6 l4.6 -6', '#7a2a44', 2.2, .5) + line(f'M{x} {y-1.6:.1f} l4.6 6 l4.6 -6', '#ffc9d4', 1.4, .5)
    b += form(sh, grad([(0, '#e0708c'), (1, '#a03a5a')]), k, '#4a1428', 3.8)
    W0, W1, WE, WH = '#ffffff', '#ccd0de', '#646b86', '#949cb4'
    f = clump('M130 138 C100 146 88 174 96 192 C80 206 82 232 98 240 C94 260 112 276 130 266 C142 268 150 258 150 246 L156 150Z', W0, W1, WE, hs('M118 160 C100 178 118 192 104 212 C98 228 116 238 116 254', 'M134 170 C120 188 134 204 124 222 C118 236 130 244 134 254', w=3.4), WH, 3) + clump('M271 138 C301 146 313 174 305 192 C321 206 319 232 303 240 C307 260 289 276 271 266 C259 268 251 258 251 246 L245 150Z', W0, W1, WE, hs('M283 160 C301 178 283 192 297 212 C303 228 285 238 285 254', 'M267 170 C281 188 267 204 277 222 C283 236 271 244 267 254', w=3.4), WH, 3)
    f += skull('M126 184 C121 222 126 252 148 275 C164 292 184 299 201 299 C218 299 238 292 254 275 C276 252 281 222 275 184 C266 106 136 106 126 184Z', sk, E)
    f += line('M174 248 Q164 254 162 264 M230 248 Q240 254 242 263 M172 166 Q200 160 230 165', '#b06a4a', 2.4, .45, 1) + line('M134 232 L127 236 M268 232 L275 236', '#b06a4a', 2, .55)
    f += eye(165, 214, 20, 16, '#4d86a8', '#4a2a24', -1, 2, .95) + eye(237, 214, 20, 16, '#4d86a8', '#4a2a24', 1, 2, .95)
    f += brow(183, 180, 166, 169, 143, 180, 9, '#d3d7e4') + brow(219, 179, 237, 167, 260, 178, 9, '#d3d7e4')
    f += nose(sk, 11)
    f += path('M176 262 C190 269 214 269 228 261 C222 279 184 280 176 262Z', '#c65a50') + ell(202, 271, 10, 2.4, '#f4a596', .8, 1) + line('M169 258 C186 268 218 268 235 257', '#7a2a1c', 3.2) + line('M166 254 Q165 259 169 262 M238 253 Q240 258 236 261', '#a85a3c', 2.6, .7)
    # round spectacles
    for x in (165, 237): f += f'<ellipse cx="{x}" cy="214" rx="29" ry="27" fill="#dff2ff" opacity=".13"/><ellipse cx="{x}" cy="214" rx="29" ry="27" fill="none" stroke="#5a3410" stroke-width="6"/><ellipse cx="{x}" cy="214" rx="29" ry="27" fill="none" stroke="#e9b252" stroke-width="3.4"/>' + line(f'M{x-20} 200 Q{x-14} 191 {x-4} 189', '#fff', 3, .8)
    f += line('M194 211 Q201 204 208 211', '#5a3410', 6) + line('M194 211 Q201 204 208 211', '#e9b252', 3.2) + line('M136 209 L122 204 M266 209 L280 204', '#5a3410', 5) + line('M136 209 L122 204 M266 209 L280 204', '#e9b252', 2.4)
    # soft white waves at the brow
    f += clump('M206 122 C184 150 154 150 140 168 C132 180 132 192 126 202 C112 178 116 142 142 122Z', W0, W1, WE, hs('M186 134 C164 150 138 154 128 184', w=3), WH, 2.8) + clump('M196 122 C218 150 248 150 262 168 C270 180 270 192 276 202 C290 178 286 142 260 122Z', W0, W1, WE, hs('M216 134 C238 150 264 154 274 184', w=3), WH, 2.8)
    # the keeper's cap
    N = '#0d1736'
    f += form('M112 128 C84 108 92 62 136 46 C176 32 228 32 266 46 C310 62 318 108 290 128 C240 112 162 112 112 128Z', grad([(0, '#5573bc'), (1, '#22366e')]), ell(152, 64, 44, 16, '#d3e0ff', .5, 8) + ell(290, 100, 20, 40, N, .5, 8) + line('M104 100 C150 76 250 76 298 100', N, 4, .4, 3), N, 4, tex='wool')
    f += form('M112 126 C162 108 240 108 290 126 L292 150 C240 132 162 132 110 150Z', grad([(0, '#2c417e'), (1, '#16244e')]), '', N, 3.4) + line('M114 146 C164 128 238 128 288 146', '#8a5218', 6) + line('M114 145 C164 127 238 127 288 145', '#ffd36a', 3)
    f += form('M118 150 C160 132 242 132 284 150 C290 164 272 170 260 164 C222 152 180 152 142 164 C130 170 112 164 118 150Z', grad([(0, '#4a5878'), (1, '#131b34')]), line('M130 152 C166 140 236 140 272 152', '#c6d6ff', 3.4, .7, 1), '#080e22', 3.6)
    f += form('M181 106 A20 20 0 1 1 221 106 A20 20 0 1 1 181 106Z', grad([(0, '#fff0b8'), (.5, '#d9983a'), (1, '#7a4614')], 0, 0, 1, 1), ell(201, 106, 14, 14, '#8a5218', .6), '#3c230c', 3) + path('M196 118 L198 100 H204 L206 118Z', '#fff6e0') + path('M196 100 H206 L201 92Z', '#e8502c') + line('M209 98 L215 95 M193 98 L187 95', '#ffe9a8', 2.4)
    glow = f'<circle cx="92" cy="244" r="120" fill="{rad([(0,"#ffc870",.5),(.5,"#ff9f3a",.15),(1,"#ff9f3a",0)],92,244,120)}" style="mix-blend-mode:screen"/>'
    return compose(back, b, f, 3, glow)
A = {'who-pip': pip, 'who-pip-worried': lambda: pip(True), 'who-marnie': marnie, 'who-bram': bram, 'who-tam': tam, 'who-cobb': cobb, 'who-odette': odette, 'who-nan': nan}
if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for k, fn in A.items(): open(os.path.join(out, k + '.svg'), 'w').write(fn()); print(k)
