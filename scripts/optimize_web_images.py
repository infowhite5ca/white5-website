"""Generate smaller web assets without overwriting original project photos.
Run from the repository root: python scripts/optimize_web_images.py
Requires Pillow 11.3.0. Only public site presentation files are edited.
"""
from pathlib import Path
from PIL import Image, ImageOps
import json
import re

PAGES = ['index.html', 'services.html', 'gallery.html', 'faq.html', 'privacy.html',
         'window-cleaning.html', 'gutter-cleaning.html', 'pressure-washing.html',
         'deck-fence-cleaning.html']
SOURCES = PAGES + ['white5-service-carousel.js', 'white5-light-theme.css',
                   'window-cleaning.css']
PATH = re.compile(r'(?P<q>["\'])(?P<url>/?(?:images/[^"\'?#\s<>]+\.(?:png|jpe?g|webp)|logo\.png|wc-white5\.jpg|water\.png))(?P=q)', re.I)
IMG = re.compile(r'<img\b[^>]*>', re.I)
SRC = re.compile(r'(\bsrc\s*=\s*)(["\'])(.*?)\2', re.I)
OUT = Path('images/optimized')
OUT.mkdir(exist_ok=True)
cache = {}
report = []

def image_variant(source, mode='site'):
    source = source.lstrip('/')
    file = Path(source)
    if not file.is_file() or source.startswith('images/optimized/'):
        return source, None
    key = (source, mode)
    if key in cache:
        return cache[key]
    with Image.open(file) as original:
        image = ImageOps.exif_transpose(original)
        original_size = image.size
        is_logo = source == 'logo.png'
        max_size = 600 if is_logo else (900 if mode == 'thumb' else 1600)
        # Keep small files that do not need conversion; gallery photos can
        # still benefit from smaller dedicated thumbnails.
        needs = is_logo or file.stat().st_size > 200_000 or max(image.size) > max_size
        if not needs:
            result = (source, original_size)
        else:
            image.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
            icc = image.info.get('icc_profile')
            alpha = 'A' in image.getbands() or 'transparency' in image.info
            image = image.convert('RGBA' if alpha else 'RGB')
            dest = OUT / (file.stem + '-' + file.suffix[1:].lower() + ('-thumb' if mode == 'thumb' else '') + '.webp')
            options = {'method': 6, 'lossless': is_logo, 'quality': 85 if mode == 'site' else 82}
            if icc:
                options['icc_profile'] = icc
            image.save(dest, 'WEBP', **options)
            if dest.stat().st_size >= file.stat().st_size and image.size == original_size:
                dest.unlink()
                result = (source, original_size)
            else:
                with Image.open(dest) as check:
                    check.verify()
                result = (dest.as_posix(), image.size)
                report.append({'original': source, 'variant': dest.as_posix(), 'before_bytes': file.stat().st_size, 'after_bytes': dest.stat().st_size, 'width': image.width, 'height': image.height})
    cache[key] = result
    return result

def replace_img(tag, page):
    m = SRC.search(tag)
    if not m:
        return tag
    src = m.group(3)
    if not PATH.fullmatch(m.group(2) + src + m.group(2)):
        return tag
    mode = 'thumb' if page == 'gallery.html' and src.lstrip('/').startswith('images/') and not src.endswith('icon.jpg') else 'site'
    target, size = image_variant(src, mode)
    if not size:
        return tag
    if src.startswith('/'):
        target = '/' + target
    tag = tag[:m.start(3)] + target + tag[m.end(3):]
    # Preserve intentional display dimensions on small UI icons.
    if not src.endswith('icon.jpg'):
        tag = re.sub(r'\s(?:width|height)\s*=\s*["\'][^"\']*["\']', '', tag, flags=re.I)
        tag = tag[:-1] + f' width="{size[0]}" height="{size[1]}">'
    if mode == 'thumb':
        if not re.search(r'\bloading\s*=', tag):
            tag = tag[:-1] + ' loading="lazy">'
        if not re.search(r'\bdecoding\s*=', tag):
            tag = tag[:-1] + ' decoding="async">'
    return tag

def replace_asset(m):
    src = m.group('url')
    target, _ = image_variant(src)
    if src.startswith('/'):
        target = '/' + target
    return m.group('q') + target + m.group('q')

for name in SOURCES:
    path = Path(name)
    content = path.read_text(encoding='utf-8')
    if name in PAGES:
        content = IMG.sub(lambda m: replace_img(m.group(), name), content)
        # Replace CSS backgrounds only, not structured data, links or
        # gallery lightbox originals. Preserve exact CSS positioning/crops.
        content = re.sub(r'url\(\s*(["\'])([^"\']+)\1\s*\)',
                         lambda m: 'url(' + PATH.sub(replace_asset, m.group(1) + m.group(2) + m.group(1)) + ')'
                         if PATH.fullmatch(m.group(1) + m.group(2) + m.group(1)) else m.group(), content)
        # Explicit height:auto keeps existing CSS aspect-ratio crops when
        # intrinsic width and height attributes are introduced.
        if name == 'gallery.html':
            content = content.replace('.gallery-item img{width:100%;aspect-ratio:4/3;', '.gallery-item img{width:100%;height:auto;aspect-ratio:4/3;')
        if name == 'index.html':
            content = content.replace('.light-home .home-gallery img { width:100%; aspect-ratio:4/3;', '.light-home .home-gallery img { width:100%; height:auto; aspect-ratio:4/3;')
    else:
        content = PATH.sub(replace_asset, content)
    path.write_text(content, encoding='utf-8')

# The carousel's container already has an explicit size and aspect ratio.
# All generated image references must exist before committing.
for name in SOURCES:
    content = Path(name).read_text(encoding='utf-8')
    for match in re.finditer(r'images/optimized/[a-zA-Z0-9_.-]+\.webp', content):
        assert Path(match.group()).is_file(), (name, match.group())
Path('scripts/image-optimization-report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'variants': len(report), 'before_bytes': sum(x['before_bytes'] for x in report), 'after_bytes': sum(x['after_bytes'] for x in report)}, indent=2))
