#!/usr/bin/env python3
"""Run this after adding, removing, moving or renaming a photo in photos.html.

    python3 tools/gallery.py

The <figure> blocks in photos.html are the only list of photos. This reads them and updates every
place that repeats something from them:

    photos.html   the running numbers, "6 frames" on each film can, and the list for search
                  engines (the application/ld+json block in the <head>)
    index.html    "All 13 photos"
    sitemap.xml   the pictures under /photos

It stops without changing anything if a picture file is missing, a name is used twice, or the
home page links to a photo that isn't there.
"""
import html
import json
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SITE = 'https://xotic.dev'
ENDINGS = ('.jpg', '-sm.jpg', '-480.avif', '-900.avif', '-1600.avif')


def read(name):
    with open(os.path.join(ROOT, name), encoding='utf-8') as f:
        return f.read()


def write(name, old, new):
    if new != old:
        with open(os.path.join(ROOT, name), 'w', encoding='utf-8') as f:
            f.write(new)
    print(('updated  ' if new != old else 'no change ') + name)


def swap(text, pattern, value, name):
    new, n = re.subn(pattern, lambda m: m[1] + value + m[2], text, flags=re.S)
    if n != 1:
        sys.exit(f'{name}: expected one place matching {pattern!r}, found {n}')
    return new


def part(figure, pattern):
    m = re.search(pattern, figure, re.S)
    return html.unescape(m[1]).strip() if m else ''


page, home, sitemap = read('photos.html'), read('index.html'), read('sitemap.xml')

photos = [{
    'slug': part(f, r'<figure[^>]*\bid="([^"]+)"'),
    'file': part(f, r'data-full="([^"]+)"'),
    'link': part(f, r'href="([^"]+)"'),
    'title': part(f, r'class="shot-title">(.*?)</span>'),
    'alt': part(f, r'<img[^>]*\balt="([^"]*)"'),
} for f in re.findall(r'<figure class="shot\b.*?</figure>', page, re.S)]

wrong = []
for p in photos:
    name = p['slug'] or p['file'] or 'a photo'
    wrong += [f'{name}: no {k}' for k, v in p.items() if not v]
    if p['link'] != f'/photos/{p["slug"]}':
        wrong.append(f'{name}: the link says {p["link"]}, it should be /photos/{p["slug"]}')
    wrong += [f'{name}: {p["file"][1:]}{e} is missing (tools/photo.py makes it)' for e in ENDINGS
              if p['file'] and not os.path.exists(ROOT + p['file'] + e)]
slugs = [p['slug'] for p in photos]
wrong += [f'{s} is used twice' for s in sorted({s for s in slugs if slugs.count(s) > 1})]
wrong += [f'index.html links to /photos/{s}, which is not in photos.html'
          for s in sorted(set(re.findall(r'href="/photos/([^"#?]+)"', home)) - set(slugs))]
if wrong or not photos:
    sys.exit('Nothing changed:\n  ' + '\n  '.join(wrong or ['no photos found in photos.html']))

me = {'@type': 'Person', 'name': 'Mehmet X', 'url': SITE + '/about'}
gallery = {
    '@context': 'https://schema.org',
    '@type': 'ImageGallery',
    'name': 'Photos by Mehmet X',
    'url': SITE + '/photos',
    'author': me,
    'image': [{
        '@type': 'ImageObject',
        'name': p['title'],
        'description': p['alt'],
        'url': f'{SITE}/photos/{p["slug"]}',
        'contentUrl': f'{SITE}{p["file"]}.jpg',
        'creator': me,
        'creditText': 'Mehmet X / XOTIC',
        'copyrightNotice': '© Mehmet X',
        'license': SITE + '/imprint#copyright',
        'acquireLicensePage': SITE + '/contact?about=photos',
    } for p in photos],
}
data = json.dumps(gallery, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')

new = swap(page, r'(<script type="application/ld\+json">).*?(</script>)', data, 'photos.html')
numbers = iter(range(1, len(photos) + 1))
new = re.sub(r'(class="shot-no">)[^<]*', lambda m: f'{m[1]}{next(numbers):02d}', new)
rolls = re.split(r'(?=<div class="roll" )', new)
for i, roll in enumerate(rolls[1:], 1):
    n = len(re.findall(r'<figure class="shot\b', roll))
    rolls[i] = swap(roll, r'(class="roll-meta"><b>)[^<]*(</b>)', f'{n} frame' + 's' * (n != 1), 'photos.html')
write('photos.html', page, ''.join(rolls))

write('index.html', home, swap(home, r'(>All )\d+( photos)', str(len(photos)), 'index.html'))

pictures = ''.join(f'\n    <image:image><image:loc>{SITE}{p["file"]}.jpg</image:loc></image:image>' for p in photos)
write('sitemap.xml', sitemap, swap(sitemap, r'(<loc>https://xotic\.dev/photos</loc><lastmod>[^<]*</lastmod>).*?(\s*</url>)',
                                   pictures, 'sitemap.xml'))
print(f'{len(photos)} photos')
