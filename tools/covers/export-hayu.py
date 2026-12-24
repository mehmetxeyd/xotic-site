"""Takes the heart, the swords, the title and the skyline out of Hayu's own data file, into data/hayu.

pip install unitypy pillow
python3 tools/covers/export-hayu.py
"""

import gzip
import os

import UnityPy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'data', 'hayu')
WANTED = {'main heart', 'sword', 'HAYUSGAME', 'sky1_1', 'sky1_2', 'sky1_3'}

os.makedirs(os.path.join(OUT, 'raw'), exist_ok=True)
raw = os.path.join(OUT, 'raw', 'Hayu.data')  # in a folder of its own: UnityPy looks for its neighbours
with gzip.open(os.path.join(HERE, '../../games/hayu/Build/Hayu.data.gz')) as packed, open(raw, 'wb') as f:
    f.write(packed.read())
for o in UnityPy.load(raw).objects:
    if o.type.name == 'Texture2D':
        t = o.read()
        if t.m_Name in WANTED:
            t.image.save(os.path.join(OUT, t.m_Name.replace(' ', '_') + '.png'))
            WANTED.discard(t.m_Name)
os.remove(raw)
print('missing: ' + ', '.join(sorted(WANTED)) if WANTED else 'pictures written to data/hayu')
