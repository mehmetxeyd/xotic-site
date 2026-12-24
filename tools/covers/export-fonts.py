"""Turns the lettering of the site and the games into plain TTF files, in data/fonts.

pip install fonttools brotli
python3 tools/covers/export-fonts.py
"""

import glob
import os

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(HERE, '..', '..')
OUT = os.path.join(HERE, 'data', 'fonts')
FONTS = {  # name: (file, weight and width of a variable font)
    'press': ('games/cosmic-hide-and-seek/assets/press-start-2p-latin-400-normal-*.woff2', None),
    'lilita': ('games/canal-escape/fonts/lilita-one.woff2', None),
    'archivo-black': ('fonts/archivo-v2.woff2', {'wght': 900, 'wdth': 125}),
    'archivo600': ('fonts/archivo-v2.woff2', {'wght': 600, 'wdth': 115}),
    'shoulders': ('fonts/big-shoulders-v2.woff2', {'wght': 900}),
}

os.makedirs(OUT, exist_ok=True)
for name, (path, axes) in FONTS.items():
    font = TTFont(glob.glob(os.path.join(SITE, path))[0])
    if axes:
        font = instancer.instantiateVariableFont(font, axes)
    font.flavor = None
    font.save(os.path.join(OUT, name + '.ttf'))
print(f'{len(FONTS)} fonts written to data/fonts')
