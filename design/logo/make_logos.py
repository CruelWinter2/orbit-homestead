# Draws the app icon concepts from the Hauler art (render ship-big.png from art.ts first).
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import random, math, sys

S = 1024
ship = Image.open(sys.argv[1]).convert('RGBA')
ship = ship.crop(ship.getbbox())


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def radial(c_in, c_out, cx=0.5, cy=0.45, r=0.8):
    im = Image.new('RGB', (S // 2, S // 2))
    px = im.load()
    for y in range(S // 2):
        for x in range(S // 2):
            d = min(1, math.hypot(2 * x / S - cx, 2 * y / S - cy) / r)
            px[x, y] = lerp(c_in, c_out, d ** 1.2)
    return im.resize((S, S), Image.BILINEAR).convert('RGBA')


def vertical(top, bot):
    im = Image.new('RGBA', (S, S))
    d = ImageDraw.Draw(im)
    for y in range(S):
        d.line((0, y, S, y), fill=lerp(top, bot, y / S) + (255,))
    return im


def blobs(im, cols, n, seed, blur=90, alpha=110):
    r = random.Random(seed)
    lay = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    for i in range(n):
        x, y = r.random() * S, r.random() * S
        rad = r.uniform(140, 320)
        d.ellipse((x - rad, y - rad * 0.7, x + rad, y + rad * 0.7), fill=cols[i % len(cols)] + (alpha,))
    im.alpha_composite(lay.filter(ImageFilter.GaussianBlur(blur)))


def stars(im, n, seed):
    r = random.Random(seed)
    d = ImageDraw.Draw(im)
    for _ in range(n):
        x, y = r.random() * S, r.random() * S
        s = r.choice([1.5, 2, 2, 3, 4])
        d.ellipse((x - s, y - s, x + s, y + s), fill=(255, 255, 255, r.randint(110, 240)))
    for _ in range(5):
        x, y = r.random() * S, r.random() * S
        L = r.uniform(14, 24)
        d.polygon([(x, y - L), (x + L * .2, y - L * .2), (x + L, y), (x + L * .2, y + L * .2), (x, y + L),
                   (x - L * .2, y + L * .2), (x - L, y), (x - L * .2, y - L * .2)], fill=(255, 255, 255, 220))


def glow(im, x, y, rad, col, a=150):
    lay = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(lay).ellipse((x - rad, y - rad, x + rad, y + rad), fill=col + (a,))
    im.alpha_composite(lay.filter(ImageFilter.GaussianBlur(rad * 0.45)))


def flame(lay, cx, top, w, h):
    d = ImageDraw.Draw(lay)
    for col, sc in [((255, 120, 40), 1), ((255, 190, 70), 0.7), ((255, 245, 200), 0.4)]:
        ww, hh = w * sc, h * sc
        d.polygon([(cx - ww / 2, top), (cx + ww / 2, top), (cx, top + hh)], fill=col + (255,))
        d.ellipse((cx - ww / 2, top - ww / 2, cx + ww / 2, top + ww / 2), fill=col + (255,))


def place_ship(im, height, cx, cy, angle=0):
    k = height / ship.height
    sh = ship.resize((int(ship.width * k), int(ship.height * k)), Image.LANCZOS)
    lay = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    by = cy + sh.height * 0.40
    for dx, w, h in [(-0.235, 0.07, 0.16), (0.235, 0.07, 0.16), (0, 0.08, 0.2)]:
        flame(lay, cx + dx * sh.width, by, w * sh.width, h * sh.height)
    lay = lay.filter(ImageFilter.GaussianBlur(3))
    lay.alpha_composite(sh, (int(cx - sh.width / 2), int(cy - sh.height / 2)))
    if angle:
        lay = lay.rotate(angle, center=(cx, cy), resample=Image.BICUBIC)
    im.alpha_composite(lay)


def rounded(im):
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, S - 1, S - 1), radius=int(S * 0.22), fill=255)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    out.paste(im, (0, 0), m)
    return out


def nebula():
    im = radial((130, 95, 240), (42, 32, 120))
    blobs(im, [(80, 130, 255), (190, 90, 240), (70, 180, 255), (140, 70, 220)], 8, 2, alpha=120)
    stars(im, 150, 5)
    glow(im, S / 2, S * 0.46, 300, (170, 140, 255), 120)
    place_ship(im, S * 0.58, S / 2, S * 0.46)
    return im


def ringed_planet():
    im = vertical((52, 92, 215), (96, 44, 168))
    blobs(im, [(100, 150, 255), (170, 90, 230)], 5, 9, blur=110, alpha=90)
    stars(im, 140, 11)
    pl = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(pl)
    px, py, pr = S * 0.22, S * 0.9, S * 0.32
    ring = (px - pr * 1.8, py - pr * 0.4, px + pr * 1.8, py + pr * 0.4)
    d.arc(ring, 180, 360, fill=(255, 201, 60, 255), width=int(S * 0.03))
    d.ellipse((px - pr, py - pr, px + pr, py + pr), fill=(160, 120, 235, 255))
    for i in range(4):
        y = py - pr * 0.55 + i * pr * 0.32
        d.line((px - pr, y, px + pr, y), fill=(190, 160, 250, 255), width=int(pr * 0.09))
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).ellipse((px - pr, py - pr, px + pr, py + pr), fill=255)
    planet = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    planet.paste(pl, (0, 0), mask)
    back = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(back).arc(ring, 180, 360, fill=(255, 201, 60, 255), width=int(S * 0.03))
    front = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(front).arc(ring, 0, 180, fill=(255, 201, 60, 255), width=int(S * 0.03))
    for layer in (back, planet, front):
        im.alpha_composite(layer.rotate(-14, center=(px, py), resample=Image.BICUBIC))
    glow(im, S * 0.6, S * 0.4, 240, (130, 180, 255), 110)
    place_ship(im, S * 0.56, S * 0.6, S * 0.42, angle=-22)
    return im


def orbit_ring():
    im = radial((110, 80, 225), (38, 28, 112), cy=0.5)
    blobs(im, [(130, 70, 230), (60, 130, 250)], 6, 21, alpha=100)
    stars(im, 130, 23)
    ring = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(ring)
    for w, col in [(46, (90, 160, 255, 80)), (20, (120, 200, 255, 210)), (7, (225, 242, 255, 255))]:
        d.ellipse((S * 0.08, S * 0.33, S * 0.92, S * 0.69), outline=col, width=w)
    ring = ring.rotate(-16, center=(S / 2, S / 2), resample=Image.BICUBIC)
    back = ring.copy()
    ImageDraw.Draw(back).rectangle((0, S * 0.5, S, S), fill=(0, 0, 0, 0))
    front = ring.copy()
    ImageDraw.Draw(front).rectangle((0, 0, S, S * 0.5), fill=(0, 0, 0, 0))
    im.alpha_composite(back)
    glow(im, S / 2, S * 0.48, 250, (190, 130, 255), 120)
    place_ship(im, S * 0.56, S / 2, S * 0.46)
    im.alpha_composite(front)
    glow(im, S * 0.85, S * 0.6, 26, (255, 230, 140), 255)
    return im


if __name__ == '__main__':
    for name, fn in [('A', nebula), ('B', ringed_planet), ('C', orbit_ring)]:
        rounded(fn()).save(f'logo-{name}.png')
    sheet = Image.new('RGB', (3 * 340 + 40, 400), (255, 246, 224))
    dd = ImageDraw.Draw(sheet)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 26)
    for i, (n, t) in enumerate([('A', 'Nebula'), ('B', 'Ringed Planet'), ('C', 'Orbit Ring')]):
        im = Image.open(f'logo-{n}.png').resize((320, 320), Image.LANCZOS)
        sheet.paste(im, (20 + i * 340, 20), im)
        dd.text((20 + i * 340 + 160, 368), f'{n}: {t}', fill=(30, 20, 60), font=f, anchor='mm')
    sheet.save('logo-concepts.png')


def nebula_layers():
    """Concept A split for Android adaptive icons: background (nebula) and foreground (Hauler)."""
    bg = radial((130, 95, 240), (42, 32, 120))
    blobs(bg, [(80, 130, 255), (190, 90, 240), (70, 180, 255), (140, 70, 220)], 8, 2, alpha=120)
    stars(bg, 150, 5)
    glow(bg, S / 2, S * 0.46, 300, (170, 140, 255), 120)
    fg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    # adaptive icons crop to the middle 66 of 108: keep the ship inside that
    place_ship(fg, S * 0.42, S / 2, S * 0.47)
    return bg, fg
