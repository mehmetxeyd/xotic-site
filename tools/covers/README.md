# Game covers

The covers of five games, as Blender scenes written in Python. They use the
games' own models, sprites and lettering. This folder isn't published.

| Script | What it needs first |
| --- | --- |
| `canal.py` | `node tools/covers/export-canal.mjs ../canal-escape` (that repo, after `npm install`) |
| `cosmic.py` | only the fonts |
| `silver.py` | `node tools/covers/export-silver.js` while `npx wrangler dev` runs (needs Playwright) |
| `hayu.py` | `python3 tools/covers/export-hayu.py` |
| `puddle.py` | only the fonts |

The export scripts write to `tools/covers/data`, which stays out of git.

```bash
pip install bpy numpy pillow fonttools brotli unitypy
python3 tools/covers/export-fonts.py

# width, height, samples, where to (without .png). A quick look takes seconds, the last one minutes.
python3 tools/covers/canal.py 640 360 12 /tmp/look
CROP=.5,.4,1,1 python3 tools/covers/canal.py 1920 1080 16 /tmp/look      # only a part: left, top, right, bottom
python3 tools/covers/canal.py 1920 1080 96 /tmp/canal

# all sizes for the site and the picture for shared links
python3 tools/photo.py /tmp/canal.png canal-escape/art --share
```

Pictures are cached for a week, so a new version needs a new name (`art2`, for
example) in the pages that show it. `og.jpg` can keep its name.
