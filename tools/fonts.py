#!/usr/bin/env python3
"""Makes the font files in /fonts. Only needed when a font or an arrow changes.

    pip install fonttools brotli
    python3 tools/fonts.py path/to/folder-with-the-full-fonts

1. Trims the full fonts to the weights the site uses. Letters keep their exact shape,
   only weights nobody sees are left out:
       Newsreader            400-700      Newsreader Italic   400
       Archivo               400-900, normal to expanded width
       Big Shoulders Display 800-900
   The full files are the "latin" ones from Fontsource (@fontsource-variable/newsreader,
   archivo and big-shoulders-display), all under the SIL Open Font License.
2. Draws symbols.woff2: the arrows, play signs, cross, tick, dot and star that those fonts
   don't have. Without it every device picks its own, and iPhones may show little emoji.
"""
import math
import os
import sys

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'fonts')

TRIM = {
    'newsreader-latin-opsz-normal.woff2': ('newsreader-v2.woff2', {'wght': (400, 700)}),
    'newsreader-latin-opsz-italic.woff2': ('newsreader-italic-v2.woff2', {'wght': 400, 'opsz': (18, 72)}),
    'archivo-latin-wdth-normal.woff2': ('archivo-v2.woff2', {'wght': (400, 900), 'wdth': (100, 125)}),
    'big-shoulders-display-latin-wght-normal.woff2': ('big-shoulders-v2.woff2', {'wght': (800, 900)}),
}


def trim(folder):
    for src, (dst, limits) in TRIM.items():
        path = os.path.join(folder, src)
        font = instancer.instantiateVariableFont(TTFont(path), limits, optimize=True)
        font.flavor = 'woff2'
        out = os.path.join(OUT, dst)
        font.save(out)
        print(f'{dst}: {os.path.getsize(path) // 1024} KB -> {os.path.getsize(out) // 1024} KB')


# ---- the symbols, drawn on Archivo's grid (1000 units, capitals 686 high) ----
MID = 343          # middle of the capitals
T = 118            # line thickness, close to Archivo SemiBold expanded
R2 = math.sqrt(2)


def right_arrow():
    x0, xt, reach, h = 60, 930, 290, T / 2
    return [(x0, MID + h), (xt - T * R2 - h, MID + h), (xt - reach - T / R2, MID + reach - T / R2),
            (xt - reach, MID + reach), (xt, MID), (xt - reach, MID - reach),
            (xt - reach - T / R2, MID - reach + T / R2), (xt - T * R2 - h, MID - h), (x0, MID - h)], 990


def up_right_arrow():
    xr, yt, arm, d, e = 700, 632, 420, 545, T / (2 * R2)
    return [(xr - arm, yt), (xr, yt), (xr, yt - arm), (xr - T, yt - arm), (xr - T, yt - T - T / R2),
            (xr - d + e, yt - d - e), (xr - d - e, yt - d + e), (xr - T - T / R2, yt - T), (xr - arm, yt - T)], 800


def mirror(shape):
    pts, adv = shape
    return [(adv - x, y) for x, y in reversed(pts)], adv


def cross():
    r, h, c = 385, T / 2, 370
    plus = [(h, r), (h, h), (r, h), (r, -h), (h, -h), (h, -r), (-h, -r), (-h, -h), (-r, -h), (-r, h), (-h, h), (-h, r)]
    return [(c + (x + y) / R2, MID + (y - x) / R2) for x, y in plus], 740


def tick():
    # centre line: down to the corner, then up; both legs at 45 degrees
    h = T / R2
    a, b, c = (95, 330), (325, 100), (805, 580)
    e = T / (2 * R2)
    return [(a[0] + e, a[1] + e), (b[0], b[1] + h), (c[0] - e, c[1] + e), (c[0] + e, c[1] - e),
            (b[0], b[1] - h), (a[0] - e, a[1] - e)], 900


def star():
    cx, cy, ro, ri = 450, MID + 5, 400, 160
    pts = []
    for i in range(10):
        a = math.pi / 2 - i * math.pi / 5
        r = ro if i % 2 == 0 else ri
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts, 900


POLYGONS = {
    0x2192: ('arrowright', right_arrow()),
    0x2190: ('arrowleft', mirror(right_arrow())),
    0x2197: ('arrowupright', up_right_arrow()),
    0x25B6: ('play', ([(90, 686), (700, MID), (90, 0)], 760)),
    0x25B8: ('playsmall', ([(80, 588), (505, MID), (80, 98)], 560)),
    0x25C2: ('backsmall', mirror(([(80, 588), (505, MID), (80, 98)], 560))),
    0x25B2: ('up', ([(60, 40), (400, 640), (740, 40)], 800)),
    0x25BC: ('down', ([(60, 646), (740, 646), (400, 46)], 800)),
    0x2715: ('cross', cross()),
    0x2713: ('tick', tick()),
    0x2605: ('star', star()),
}


def poly(points):
    area = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1]))
    if area > 0:                       # TrueType outlines run clockwise
        points = points[::-1]
    pen = TTGlyphPen(None)
    pts = [(round(x), round(y)) for x, y in points]
    pen.moveTo(pts[0])
    for p in pts[1:]:
        pen.lineTo(p)
    pen.closePath()
    return pen.glyph()


def dot(cx, cy, r):
    pen = TTGlyphPen(None)
    k = math.tan(math.pi / 8) * r      # an octagon of quadratic curves is round enough
    on = [(cx + r * math.cos(-i * math.pi / 4), cy + r * math.sin(-i * math.pi / 4)) for i in range(8)]
    rc = math.hypot(r, k)
    off = [(cx + rc * math.cos(-(i + .5) * math.pi / 4), cy + rc * math.sin(-(i + .5) * math.pi / 4)) for i in range(8)]
    rnd = lambda p: (round(p[0]), round(p[1]))
    pen.moveTo(rnd(on[0]))
    for i in range(8):
        pen.qCurveTo(rnd(off[i]), rnd(on[(i + 1) % 8]))
    pen.closePath()
    return pen.glyph()


def symbols():
    glyphs = {'.notdef': TTGlyphPen(None).glyph()}
    widths = {'.notdef': 500}
    cmap = {}
    for code, (name, (pts, adv)) in POLYGONS.items():
        glyphs[name], widths[name], cmap[code] = poly(pts), adv, name
    glyphs['dot'], widths['dot'], cmap[0x25CF] = dot(400, MID, 330), 800, 'dot'
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    glyf = fb.font['glyf']
    fb.setupHorizontalMetrics({n: (widths[n], getattr(glyf[n], 'xMin', 0) or 0) for n in glyphs})
    fb.setupHorizontalHeader(ascent=878, descent=-210)          # same line box as Archivo
    fb.setupNameTable({'familyName': 'XOTIC Symbols', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=878, sTypoDescender=-210, usWinAscent=1100, usWinDescent=410, sCapHeight=686)
    fb.setupPost(keepGlyphNames=False)
    fb.font.flavor = 'woff2'
    out = os.path.join(OUT, 'symbols.woff2')
    fb.save(out)
    print('symbols.woff2:', os.path.getsize(out), 'bytes,', ' '.join(chr(c) for c in cmap))


if __name__ == '__main__':
    symbols()
    if len(sys.argv) > 1:
        trim(sys.argv[1])
