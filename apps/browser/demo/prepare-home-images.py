"""Prepare homepage WebP files from the home-*.png captures. Requires Pillow.

The PNG masters are large and reproducible, so they stay out of Git. Crops keep
every captured pixel inside their bounds; nothing is redrawn.
"""
from pathlib import Path
from PIL import Image

demo = Path(__file__).resolve().parents[3] / 'apps/web/public/product/demo'
WINDOW = 1600  # CSS width of the captured window.
# Crops in window pixels: left, top, right, bottom.
CROPS = {
    'home-trip-1-phone': ('home-trip-1', (264, 0, 1264, 1000)),
    'home-trip-2-phone': ('home-trip-2', (600, 0, 1600, 1000)),
    'home-trip-3-phone': ('home-trip-3', (728, 0, 1600, 872)),
    'home-trip-4-phone': ('home-trip-4', (600, 0, 1600, 1000)),
    'home-accounts-detail': ('home-accounts', (0, 0, 800, 620)),
    'home-switcher-detail': ('home-switcher', (360, 250, 1240, 720)),
    'home-search-detail': ('home-search', (332, 238, 1268, 738)),
    'home-today-detail': ('home-today', (1000, 0, 1600, 420)),
    'home-terminal-phone': ('home-terminal', (1030, 0, 1600, 1000)),
    'home-git-phone': ('home-git', (730, 0, 1600, 1000)),
}


def write(image, name, width):
    if image.width > width:
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    image.save(demo / f'{name}.webp', quality=86, method=6)


for master in sorted(demo.glob('home-*.png')):
    shot = Image.open(master).convert('RGB')
    write(shot, master.stem, 2400)
    write(shot, f'{master.stem}-sm', 1200)
for name, (source, box) in CROPS.items():
    master = demo / f'{source}.png'
    if not master.exists():
        continue
    shot = Image.open(master).convert('RGB')
    scale = shot.width / WINDOW
    write(shot.crop(tuple(round(value * scale) for value in box)), name, 1400)
print('Prepared homepage WebP images.')
