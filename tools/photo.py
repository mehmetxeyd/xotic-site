#!/usr/bin/env python3
"""Makes every file the site needs from one picture, with all metadata removed.

    pip install pillow
    python3 tools/photo.py ~/Pictures/IMG_1234.jpg 14
    python3 tools/photo.py original.jpg 14 --blur 772,1652,940,1702     (hide a licence plate)
    python3 tools/photo.py cover.png canal-escape/art --share           (any other picture)

A number makes the files for a photo, in /images:
    photo14.jpg         full size, 1600 px on the long side (browsers without AVIF)
    photo14-sm.jpg      small version of it
    photo14-480.avif    in the gallery on an ordinary screen
    photo14-900.avif    in the gallery on a phone or a sharp laptop screen
    photo14-1600.avif   in the full-screen viewer

A name makes the same set for a game cover or a project picture, without the -sm.jpg.
--share also makes og.jpg next to it, 1200 x 630: the picture people see when a link is shared.

The colours are converted to sRGB and the picture is copied into a fresh file, so the place,
the date and the camera data of the original never reach the site.
--blur takes left,top,right,bottom in pixels of the original (after rotation). For a plate at an
angle, give the x,y of every corner instead: --blur 168,812,352,836,333,918,157,884. It can be
repeated.
--avif-only leaves the JPEGs alone.
"""
import argparse
import io
import os

from PIL import Image, ImageCms, ImageDraw, ImageFilter, ImageOps, ImageStat

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'images')
LONG = 1600


def hide(im, points):
    """Makes a licence plate look empty: nothing on it can be read, and it stays as bright as it was."""
    if len(points) == 4:
        left, top, right, bottom = points
        points = (left, top, right, top, right, bottom, left, bottom)
    xs, ys = points[::2], points[1::2]
    long_side = max(max(xs) - min(xs), max(ys) - min(ys))
    box = (max(0, min(xs) - 20), max(0, min(ys) - 20), min(im.width, max(xs) + 20), min(im.height, max(ys) + 20))
    part = im.crop(box)
    mask = Image.new('L', (part.width * 4, part.height * 4))      # four times the size: smooth edges
    ImageDraw.Draw(mask).polygon([((x - box[0]) * 4, (y - box[1]) * 4) for x, y in zip(xs, ys)], fill=255)
    mask = mask.resize(part.size, Image.LANCZOS)
    plate = Image.composite(part, Image.new('RGB', part.size), mask)
    k = long_side // 8 | 1      # wider than a letter, so the light around the dark letters fills them
    plate = plate.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k))
    flat = Image.new('RGB', part.size, tuple(round(v) for v in ImageStat.Stat(plate, mask).mean))
    flat.paste(plate, (0, 0), mask)
    im.paste(flat.filter(ImageFilter.GaussianBlur(long_side / 8)), box[:2], mask.filter(ImageFilter.GaussianBlur(1.2)))


def load(path, blurs):
    im = Image.open(path)
    icc = im.info.get('icc_profile')
    im = ImageOps.exif_transpose(im).convert('RGB')
    if icc:
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)),
                                       ImageCms.createProfile('sRGB'), outputMode='RGB')
    for points in blurs:
        hide(im, points)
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
    a.add_argument('--blur', action='append', default=[], metavar='L,T,R,B or X,Y,X,Y,...')
    a.add_argument('--avif-only', action='store_true')
    a.add_argument('--share', action='store_true')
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
    if o.share:
        cut = round(im.width * 630 / 1200)
        top = max(0, (im.height - cut) // 2)
        og = os.path.join(os.path.dirname(name), 'og.jpg')
        im.crop((0, top, im.width, top + cut)).resize((1200, 630), Image.LANCZOS).save(
            og, quality=84, progressive=True, optimize=True)
        print(f'{os.path.relpath(og, os.path.join(OUT, ".."))}: {os.path.getsize(og) // 1024} KB')
    if photo:
        print(f'\nIn the page:  width="{small.width}" height="{small.height}"  and for the viewer  '
              f'data-w="{full.width}" data-h="{full.height}"')
    else:
        print(f'\nIn the page:  width="{full.width}" height="{full.height}"')


if __name__ == '__main__':
    main()
