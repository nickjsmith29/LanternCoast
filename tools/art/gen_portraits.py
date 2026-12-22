"""Villager portraits (who-*.svg). Bust in a brass porthole, authored at 192x192 and shown at 44 to 96 px.
Usage: python3 tools/art/gen_portraits.py [out dir]   (default: assets/)
The head may rise above the ring; shoulders are cut by it."""
import os, re, sys, math
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets')
J = 'stroke-linejoin="round" stroke-linecap="round"'
def lg(i, stops, x1=0, y1=0, x2=1, y2=1):
    return f'<linearGradient id="{i}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a[0]}"' if a else '') + '/>' for o, c, *a in stops) + '</linearGradient>'
def rg(i, stops, cx=.5, cy=.5, r=.5):
    return f'<radialGradient id="{i}" cx="{cx}" cy="{cy}" r="{r}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a[0]}"' if a else '') + '/>' for o, c, *a in stops) + '</radialGradient>'
def P(d, fill, c=None, w=4, x=''): return f'<path d="{d}" fill="{fill}"' + (f' stroke="{c}" stroke-width="{w}" {J}' if c else '') + f' {x}/>'
def S(d, c, w=3, o=1): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o}" {J}/>'
def C(x, y, r, fill, c=None, w=3, o=1): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"' + (f' stroke="{c}" stroke-width="{w}"' if c else '') + (f' opacity="{o}"' if o != 1 else '') + '/>'
def E(x, y, rx, ry, fill, c=None, w=3, o=1, rot=0): return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{fill}"' + (f' stroke="{c}" stroke-width="{w}"' if c else '') + (f' opacity="{o}"' if o != 1 else '') + (f' transform="rotate({rot} {x} {y})"' if rot else '') + '/>'
def G(x, a=''): return f'<g {a}>{x}</g>'

COM = (lg('brass', [(0, '#FFE7A3'), (.45, '#F2B648'), (1, '#A8691E')]) + rg('lampG', [(0, '#FFF6D6'), (.4, '#FFD98A'), (1, '#FFB547')]) + rg('halo', [(0, '#FFCB6B', .95), (.5, '#F59A3C', .5), (1, '#E07A2C', 0)])
  + rg('sky', [(0, '#4C74B8'), (.6, '#2B4788'), (1, '#1A2A5C')], .5, .42, .62) + lg('coral', [(0, '#FFB199'), (.45, '#FF7A59'), (1, '#C2452F')]) + lg('wood', [(0, '#E8B27C'), (.5, '#B57843'), (1, '#7E4D2A')])
  + lg('cap', [(0, '#86A8F0'), (.5, '#4A69BE'), (1, '#283C82')]) + lg('oil', [(0, '#FFE992'), (.5, '#F6BC3E'), (1, '#BE7A1E')]) + lg('ging', [(0, '#FFB25E'), (.55, '#E07A2C'), (1, '#A84A18')])
  + lg('skA', [(0, '#FFE6CC'), (.55, '#F9C79C'), (1, '#DB8E64')]) + lg('skB', [(0, '#F3C49A'), (.55, '#D99A6A'), (1, '#A8643C')])
  + lg('teal', [(0, '#9FF0DF'), (.5, '#4FC4B2'), (1, '#24786F')]) + lg('knit', [(0, '#FFF7E4'), (.55, '#EAD9B6'), (1, '#B99E70')]) + lg('hairB', [(0, '#8A5A3E'), (.5, '#5E3827'), (1, '#3A2018')])
  + '<filter id="b3" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>'
  + '<linearGradient id="ring" gradientUnits="userSpaceOnUse" x1="30" y1="30" x2="165" y2="175"><stop offset="0" stop-color="#FFE7A3"/><stop offset=".45" stop-color="#F2B648"/><stop offset="1" stop-color="#A8691E"/></linearGradient><clipPath id="port"><circle cx="96" cy="104" r="74"/></clipPath>'
  + '<clipPath id="bust"><path d="M0 0H192V104H180A84 84 0 0 1 12 104H0Z"/></clipPath>')
def svg(body):
    parts = re.findall(r'<(?:linearGradient|radialGradient|filter|clipPath) id="[^"]+".*?</(?:linearGradient|radialGradient|filter|clipPath)>', COM + DEFS)
    used = ''.join(p for p in parts if f'url(#{re.search(chr(34) + "([^" + chr(34) + "]+)", p).group(1)})' in body)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192"><defs>{used}</defs>{body}</svg>\n'
DEFS = ''
RIM = '#5B3A14'
def porthole(inner, glow=''):
    bg = C(96, 104, 84, 'url(#sky)') + C(40, 66, 1.8, '#fff', o=.8) + C(156, 58, 1.6, '#fff', o=.7) + C(30, 100, 1.4, '#fff', o=.6)
    ring = f'<circle cx="96" cy="104" r="80" fill="none" stroke="{RIM}" stroke-width="15"/><circle cx="96" cy="104" r="80" fill="none" stroke="url(#ring)" stroke-width="9"/>' + S('M26 82 A73 73 0 0 1 52 46', '#FFF6D6', 3, .9)
    front = f'<path d="M16 104 A80 80 0 0 0 176 104" fill="none" stroke="{RIM}" stroke-width="15"/><path d="M16 103 A80 80 0 0 0 176 103" fill="none" stroke="url(#ring)" stroke-width="9"/>'
    rv = ''.join(C(96 + 80 * math.cos(a), 104 + 80 * math.sin(a), 3.4, '#FFF0BF', RIM, 2) for a in (math.radians(d) for d in (25, 58, 90, 122, 155)))
    return bg + G(glow, 'clip-path="url(#port)"') + ring + G(G(inner, 'transform="translate(9.6 2) scale(.9)"'), 'clip-path="url(#bust)"') + front + rv
def eye(x, y, rx=7.5, ry=10, c='#3A2018'):
    return E(x, y, rx, ry, c) + E(x + .6, y + ry * .42, rx * .62, ry * .4, '#8A5230', o=.75) + C(x - rx * .3, y - ry * .38, rx * .38, '#fff') + C(x + rx * .4, y + ry * .35, rx * .17, '#fff', o=.9)
A = {}

# ---- Pip: lamplighter's apprentice, cap too big, gap in the teeth, chalk on one cheek ----
SK = '#7E3F22'
def lantern(x, y, s):
    return (S(f'M{x-7*s} {y-13*s} Q{x} {y-27*s} {x+7*s} {y-13*s}', RIM, 3) + f'<rect x="{x-9*s}" y="{y-9*s}" width="{18*s}" height="{20*s}" rx="{4*s}" fill="url(#lampG)" stroke="{RIM}" stroke-width="3.4"/>'
      + P(f'M{x-12*s} {y-8*s} L{x} {y-17*s} L{x+12*s} {y-8*s}Z', 'url(#brass)', RIM, 3.4) + f'<rect x="{x-11*s}" y="{y+10*s}" width="{22*s}" height="{5*s}" rx="2" fill="url(#brass)" stroke="{RIM}" stroke-width="3"/>' + E(x, y + 2 * s, 3.2 * s, 5 * s, '#fff', o=.95))
A['who-pip'] = porthole(
  # lamplighter's crook and its lantern, behind the shoulder
  S('M172 204 V98 Q172 82 160 82 Q150 82 150 94', '#1B2A5E', 9) + S('M172 204 V98 Q172 82 160 82 Q150 82 150 94', '#7D8AA8', 4) + lantern(151, 122, 1.15)
  # coat and collar
  + P('M22 196 Q26 150 66 142 L122 142 Q160 150 166 196Z', 'url(#oil)', '#6B3F12', 4.5) + S('M94 160 V192', '#A8691E', 3) + C(104, 172, 4, 'url(#brass)', '#6B3F12', 2.4) + S('M36 178 Q40 160 56 153', '#FFF9D0', 4, .75)
  # scarf
  + P('M58 136 Q94 158 128 136 Q136 146 128 154 Q94 172 60 154 Q50 146 58 136Z', 'url(#coral)', '#7A2A1C', 4) + S('M70 146 L67 157 M86 151 L85 163 M103 151 L105 163 M118 145 L122 156', '#FFD9CB', 4, .85)
  # hair behind, ears
  + P('M50 72 Q38 96 48 118 L58 112 L56 124 L72 118 L118 118 L132 124 L130 112 L140 118 Q150 96 138 72Z', 'url(#ging)', '#7A3410', 4)
  + E(50, 101, 9, 11, 'url(#skA)', SK, 3.6) + E(137, 101, 9, 11, 'url(#skA)', SK, 3.6) + S('M48 98 Q53 101 49 106 M139 98 Q134 101 138 106', '#C9744A', 2.4)
  # face
  + P('M54 80 C48 112 62 142 94 142 C126 142 139 112 133 80 C126 58 62 58 54 80Z', 'url(#skA)', SK, 4)
  + P('M133 84 C137 112 125 139 98 140 C118 128 126 108 125 82Z', '#FFD07A', x='opacity=".5"')
  + E(66, 118, 9, 6, '#FF8E6E', o=.55) + E(121, 118, 9, 6, '#FF8E6E', o=.6)
  # fringe
  + P('M56 88 Q56 74 66 68 L122 68 Q132 74 132 86 Q126 82 121 74 Q118 84 108 88 Q110 80 106 74 Q98 88 84 91 Q88 82 85 75 Q78 86 66 88 Q70 82 69 76 Q62 80 56 88Z', 'url(#ging)', '#7A3410', 3.6)
  # eyes, brows, nose, freckles
  + eye(77, 105) + eye(111, 105) + S('M67 91 Q76 85 85 90 M103 90 Q112 85 121 91', '#A84A18', 4.4)
  + P('M89 113 Q94 107 99 113 Q100 119 94 119 Q88 119 89 113Z', '#F2A477', '#B9643C', 2.6) + ''.join(C(x, y, 1.7, '#C9744A') for x, y in ((62, 111), (69, 113), (65, 106), (119, 113), (126, 111), (123, 106)))
  # grin with a gap
  + P('M77 122 Q94 128 111 122 Q110 137 94 137 Q78 137 77 122Z', '#7A1F24', SK, 3.4) + P('M81 124.5 Q86 126.2 91 126.6 V131 Q84 131 81 124.5Z M96.5 126.6 Q102 126.2 107 124.5 Q104 131 96.5 131Z', '#FFFDF4') + E(94, 135, 8, 3, '#F0776A')
  # chalk
  + S('M62 122 L70 128 M66 118 L75 125', '#fff', 3.4, .9)
  # cap
  + P('M40 72 C28 30 66 8 100 12 C136 14 160 42 146 74 C122 58 70 56 40 72Z', 'url(#cap)', '#1B2A5E', 4.5)
  + S('M96 13 Q92 34 96 58 M64 24 Q58 42 60 62 M128 26 Q134 42 131 62', '#22346F', 2.8, .6) + S('M48 50 Q54 28 78 21', '#DCE8FF', 5, .75)
  + P('M38 74 C64 54 124 54 148 74 C156 84 148 90 138 85 C112 72 74 72 50 85 C38 90 32 82 38 74Z', 'url(#cap)', '#1B2A5E', 4.5) + S('M50 74 Q70 64 96 64', '#DCE8FF', 3, .6)
  + C(98, 9, 5.5, 'url(#cap)', '#1B2A5E', 3.6) + C(95, 43, 10, 'url(#brass)', RIM, 3.2) + P('M95 36 Q101 43 98 47 Q95 50 92 47 Q89 43 95 36Z', '#FF7A59', '#A8461E', 1.8),
  glow=C(146, 112, 66, 'url(#halo)', o=.9))

# the same Pip after a lost night: brows up, small brave mouth
def swap(b, old_start, old_end, new):
    i = b.index(old_start); j = b.index(old_end, i); return b[:i] + new + b[j:]
_p = A['who-pip'].replace(S('M67 91 Q76 85 85 90 M103 90 Q112 85 121 91', '#A84A18', 4.4), S('M66 94 Q74 90 84 86 M104 86 Q114 90 122 94', '#A84A18', 4.4))
A['who-pip-worried'] = swap(_p, '<path d="M77 122 Q94 128', S('M62 122 L70 128 M66 118 L75 125', '#fff', 3.4, .9), S('M83 130 Q89 124 95 128 Q101 131 106 127', SK, 4.4) + S('M90 136 Q95 134 100 136', '#C9744A', 2.4, .8))

# ---- Marnie Tuck: net maker, headscarf, netting needle behind the ear, one eyebrow always up ----
SM = '#5C2E18'
A['who-marnie'] = porthole(
  # jumper
  P('M18 196 Q24 156 66 148 L126 148 Q168 156 174 196Z', 'url(#knit)', '#6B5230', 4.5) + S('M76 166 Q82 172 76 178 Q70 184 76 190 M116 166 Q122 172 116 178 Q110 184 116 190 M96 170 V192', '#B99E70', 3)
  + P('M64 142 Q96 160 128 142 Q136 152 128 160 Q96 176 64 160 Q56 152 64 142Z', 'url(#knit)', '#6B5230', 4) + S('M74 152 L72 162 M85 156 L84 166 M96 157 V167 M107 156 L108 166 M118 152 L120 162', '#B99E70', 3)
  # net over one shoulder
  + P('M110 158 Q146 142 178 168 L180 204 L112 204 Q120 178 110 158Z', '#2F8E84', '#14524C', 4, 'fill-opacity=".7"') + S('M120 160 L164 202 M136 154 L178 194 M154 155 L179 178 M118 178 L142 202 M140 153 L118 176 M158 157 L116 198 M172 164 L136 202 M179 180 L158 202', '#BFF5E8', 2.8, .95)
  + C(114, 159, 6.5, 'url(#coral)', '#7A2A1C', 3) + C(135, 153, 6.5, 'url(#coral)', '#7A2A1C', 3) + C(156, 155, 6.5, 'url(#coral)', '#7A2A1C', 3) + C(174, 166, 6.5, 'url(#coral)', '#7A2A1C', 3)
  # hair behind
  + P('M52 70 Q36 82 44 98 Q34 108 46 120 Q44 134 60 134 L132 134 Q148 134 146 120 Q158 108 148 98 Q156 82 140 70Z', 'url(#hairB)', '#26130D', 4) + S('M49 92 Q46 104 51 116 M143 92 Q146 104 141 116', '#B9AFBC', 3, .75)
  # face
  + P('M56 78 C50 112 60 150 96 151 C132 150 142 112 136 78 C128 56 64 56 56 78Z', 'url(#skB)', SM, 4)
  + E(68, 122, 10, 6.5, '#E86A4E', o=.42) + E(125, 122, 10, 6.5, '#E86A4E', o=.42)
  # curls at the brow, one grey
  + P('M57 86 Q54 72 68 66 L98 64 Q100 78 88 80 Q84 88 74 84 Q68 94 57 86Z', 'url(#hairB)', '#26130D', 3.4) + S('M66 84 Q76 81 80 69 M72 85 Q80 82 85 72', '#B9AFBC', 3.2, .95) + P('M135 86 Q138 72 126 66 L110 64 Q110 76 120 78 Q124 88 135 86Z', 'url(#hairB)', '#26130D', 3.4)
  # eyes with lids and laugh lines, brows
  + eye(78, 107, 7, 8.6) + eye(114, 107, 7, 8.6) + S('M68 102 Q77 95 88 101 M104 101 Q115 95 124 102', SM, 4) + S('M65 106 L60 104 M66 111 L61 112 M127 106 L132 104 M126 111 L131 112', '#8E4F30', 2.4, .8)
  + S('M68 93 Q77 88 88 92', '#4A2A1C', 5) + S('M103 87 Q113 78 125 86', '#4A2A1C', 5)
  # nose, mouth
  + P('M91 108 Q88 116 87 119 Q87 126 96 126 Q106 126 105 119 Q103 114 101 108', '#D08A5A') + S('M89 114 Q85 119 88 124 Q96 129 104 124 Q107 119 103 114', '#8E4F30', 3) + E(93, 117, 3, 2.2, '#FFE2C2', o=.8)
  + S('M80 134 Q98 142 115 130', SM, 4.4) + S('M115 126 Q119 129 117 134', SM, 3) + S('M89 143 Q97 146 104 142', '#8E4F30', 2.6, .7)
  # earring
  + f'<circle cx="51" cy="124" r="6" fill="none" stroke="{RIM}" stroke-width="5"/><circle cx="51" cy="124" r="6" fill="none" stroke="#FFD25A" stroke-width="2.6"/>'
  # netting needle behind the ear
  + G(P('M-5 -30 Q0 -40 5 -30 L5 24 L0 18 L-5 24Z', 'url(#wood)', '#4A2A12', 3.4) + S('M0 -26 V-6', '#4A2A12', 3), 'transform="translate(148 82) rotate(28)"')
  # headscarf and knot
  + P('M136 60 Q156 54 164 68 Q158 74 146 72 Q160 82 156 96 Q144 92 136 76Z', 'url(#teal)', '#14524C', 4)
  + P('M48 80 C34 32 66 10 98 12 C132 12 158 36 143 80 C124 60 68 60 48 80Z', 'url(#teal)', '#14524C', 4.5) + S('M56 52 Q62 30 84 23', '#EFFFFA', 5, .8)
  + S('M50 72 C70 50 122 50 142 72', '#14524C', 2.8, .55) + ''.join(C(x, y, 3.6, '#FFF6D6', o=.95) for x, y in ((74, 44), (98, 32), (122, 42), (98, 50), (60, 60), (134, 58))) + E(139, 67, 7, 8, 'url(#teal)', '#14524C', 3.6))

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for k, b in A.items():
        s = re.sub(r'(\d+\.\d{2})\d+', r'\1', svg(b)); open(os.path.join(OUT, k + '.svg'), 'w').write(s); print(k, len(s))
