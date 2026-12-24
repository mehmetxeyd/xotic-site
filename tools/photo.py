#!/usr/bin/env python3
"""Makes every file the site needs from one picture, with all metadata removed.

    pip install pillow
    python3 tools/photo.py ~/Pictures/IMG_1234.jpg 14
    python3 tools/photo.py original.jpg 14 --blur 772,1652,940,1702     (hide a licence plate)
    python3 tools/photo.py cover.png canal-escape/cover                 (any other picture)

A number makes the files for a photo, in /images:
    photo14.jpg         full size, 1600 px on the long side (browsers without AVIF)
    photo14-sm.jpg      small version of it
    photo14-480.avif    in the gallery on an ordinary screen
    photo14-900.avif    in the gallery on a phone or a sharp laptop screen
    photo14-1600.avif   in the full-screen viewer

A name makes the same set for a game cover or a project picture, without the -sm.jpg.

The colours are converted to sRGB and the picture is copied into a fresh file, so the place,
the date and the camera data of the original never reach the site.
--blur takes left,top,right,bottom in pixels of the original (after rotation) and can be repeated.
--avif-only leaves the JPEGs alone.
"""
import argparse
import io
import os

from PIL import Image, ImageCms, ImageFilter, ImageOps

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'images')
LONG = 1600


def load(path, blurs):
    im = Image.open(path)
    icc = im.info.get('icc_profile')
    im = ImageOps.exif_transpose(im).convert('RGB')
    if icc:
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)),
                                       ImageCms.createProfile('sRGB'), outputMode='RGB')
    for box in blurs:
        part = im.crop(box)
        im.paste(part.filter(ImageFilter.GaussianBlur(max(part.size) / 6)), box)
    clean = Image.new('RGB', im.size)      # a fresh picture: no EXIF, no GPS, no thumbnail
    clean.paste(im)
    return clean


def fit(im, width=None, long_side=None):
    k = width / im.width if width else long_side / max(im.size)
    return im if k >= 1 else im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('picture')
    a.add_argument('name', help='a number for a photo, or a path inside /images')
    a.add_argument('--blur', action='append', default=[], metavar='L,T,R,B')
    a.add_argument('--avif-only', action='store_true')
    o = a.parse_args()
    im = load(o.picture, [tuple(int(v) for v in b.split(',')) for b in o.blur])
    photo = o.name.isdigit()
    short = f'photo{o.name}' if photo else o.name
    name = os.path.join(OUT, short)
    os.makedirs(os.path.dirname(name), exist_ok=True)
    full = fit(im, long_side=LONG)
    small = fit(im, width=900 if im.width > im.height else 600)
    made = []

    def save(picture, ending, **options):
        picture.save(name + ending, **options)
        made.append(ending)

    if not o.avif_only:
        save(full, '.jpg', quality=84, progressive=True, optimize=True)
        if photo:
            save(small, '-sm.jpg', quality=76, progressive=True, optimize=True)
    save(fit(im, width=480), '-480.avif', quality=62, speed=3)
    save(fit(im, width=900), '-900.avif', quality=54 if photo else 60, speed=3)
    save(full, '-1600.avif', quality=60, speed=3)
    for ending in made:
        print(f'images/{short}{ending}: {os.path.getsize(name + ending) // 1024} KB')
    if photo:
        print(f'\nIn the page:  width="{small.width}" height="{small.height}"  and for the viewer  '
              f'data-w="{full.width}" data-h="{full.height}"')
    else:
        print(f'\nIn the page:  width="{full.width}" height="{full.height}"')


if __name__ == '__main__':
    main()
