# Usage: python scripts/patch-display-font.py node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2 src/fonts/orbit-display.woff2
# Needs fontTools and brotli (pip install fonttools brotli).
# Builds the game's display font: Lilita One with the dots of i and j made a little smaller and
# raised, so the gap above the stem survives small sizes and thick outlines. Renamed, as the
# font's licence (SIL OFL 1.1) requires for modified versions.
import sys
from fontTools.ttLib import TTFont
src, out = sys.argv[1], sys.argv[2]
f = TTFont(src)
glyf = f['glyf']
SCALE, LIFT = 0.88, 110  # dot size, and how far it moves up (font units, 1000 to the em)
for ch in 'ij':
    name = f.getBestCmap()[ord(ch)]
    g = glyf[name]
    coords, ends, flags = g.getCoordinates(glyf)
    # the dot is the contour that sits above the x-height
    start = 0
    for e in ends:
        pts = range(start, e + 1)
        if min(coords[k][1] for k in pts) > 500:
            xs = [coords[k][0] for k in pts]; ys = [coords[k][1] for k in pts]
            cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
            for k in pts:
                x, y = coords[k]
                coords[k] = (round(cx + (x - cx) * SCALE), round(cy + (y - cy) * SCALE + LIFT))
        start = e + 1
    g.coordinates = coords
    g.recalcBounds(glyf)
f['head'].checkSumAdjustment = 0
for r in f['name'].names:
    if r.nameID in (1, 4, 16, 18):
        r.string = 'Orbit Display'
    elif r.nameID == 6:
        r.string = 'OrbitDisplay'
    elif r.nameID == 3:
        r.string = 'Orbit Display 1.0'
f.flavor = 'woff2'
f.save(out)
print('saved', out)
