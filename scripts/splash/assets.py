#!/usr/bin/env python3
"""Not in use (the game opens with the ship show); kept for the colony picture. Running it
replaces the app's launch images. Makes the launch screens from scripts/splash/launch.png (see render.mjs):
public/launch.webp for the game's own opening picture, the iPhone launch image, and Android's
splash.png in each density (cropped to that shape, keeping the residents at the bottom)."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
src = Image.open(ROOT / 'scripts/splash/launch.png').convert('RGB')

src.save(ROOT / 'public/launch.webp', quality=84, method=6)

ios = ROOT / 'ios/App/App/Assets.xcassets/Splash.imageset'
for name in ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']:
    (ios / name).unlink(missing_ok=True)
src.save(ios / 'splash.png', optimize=True)
(ios / 'Contents.json').write_text('''{
  "images" : [
    {
      "idiom" : "universal",
      "filename" : "splash.png",
      "scale" : "1x"
    },
    {
      "idiom" : "universal",
      "scale" : "2x"
    },
    {
      "idiom" : "universal",
      "scale" : "3x"
    }
  ],
  "info" : {
    "version" : 1,
    "author" : "xcode"
  }
}
''')

def cover(w, h):
    """Scales the picture to fill w x h, trimming the sides or the top (never the residents)."""
    k = max(w / src.width, h / src.height)
    im = src.resize((round(src.width * k), round(src.height * k)), Image.LANCZOS)
    x = (im.width - w) // 2
    return im.crop((x, im.height - h, x + w, im.height))

res = ROOT / 'android/app/src/main/res'
for d in res.glob('drawable*'):
    f = d / 'splash.png'
    if f.exists():
        w, h = Image.open(f).size
        cover(w, h).save(f, optimize=True)
print('launch images written')
