"""Prepare homepage WebP files from the home-*.png captures. Requires Pillow.

The PNG masters are large and reproducible, so they stay out of Git. Each
picture keeps the whole window; nothing is cropped or redrawn.
"""
from pathlib import Path
from PIL import Image

demo = Path(__file__).resolve().parents[3] / 'apps/web/public/product/demo'


def write(image, name, width):
    if image.width > width:
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    image.save(demo / f'{name}.webp', quality=86, method=6)


for master in sorted(demo.glob('home-*.png')):
    shot = Image.open(master).convert('RGB')
    write(shot, master.stem, 2400)
    write(shot, f'{master.stem}-sm', 1200)
print('Prepared homepage WebP images.')
