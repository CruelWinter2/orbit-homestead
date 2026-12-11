// Crop art for the greenhouse and the stations: each crop's harvested icon, and its plant
// growing in a pot from seedling to ripe. Drawn in the colony's inked cartoon style. Each crop
// grows the way its kind does: Starbloom on leafy stems tipped with little stars, Ember Fern in
// fronds that uncurl from the soil, Moonmelon on a low vine, Glowcap straight out of the soil,
// and Void Orchid from glossy leaves on an arching stem. Void Orchid's coloured arcs move with `t`
// (seconds); everything else is still.
import { INK } from './sprites';

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
const TAU = Math.PI * 2;

// the context being drawn on, and how thick fixed-width lines are (1 at a pot 210 across)
let g: Ctx;
let L = 1;

function ink(w: number) {
  g.strokeStyle = INK;
  g.lineWidth = w;
  g.stroke();
}
function halo(x: number, y: number, r: number, rgb: string, a: number) {
  const gl = g.createRadialGradient(x, y, 0, x, y, r);
  gl.addColorStop(0, `rgba(${rgb},${a})`);
  gl.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gl;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
function lin(x0: number, y0: number, x1: number, y1: number, stops: string[]) {
  const l = g.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((c, i) => l.addColorStop(i / (stops.length - 1), c));
  return l;
}
function rad(x: number, y: number, r: number, stops: string[]) {
  const l = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.05, x, y, r);
  stops.forEach((c, i) => l.addColorStop(i / (stops.length - 1), c));
  return l;
}
function sparkle(x: number, y: number, r: number, col = '#fff') {
  g.fillStyle = col;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rr = i % 2 ? r * 0.25 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}
function dot(x: number, y: number, r: number, col: string) {
  g.fillStyle = col;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
// a stem along a quadratic curve: ink under, colour over (`w` at a pot 210 across)
function stem(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w: number, col = '#3f8f5a') {
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo(cx, cy, x1, y1);
  g.strokeStyle = INK;
  g.lineWidth = (w + 2.6) * L;
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w * L;
  g.stroke();
}
// a pointed leaf from (x, y) at angle a, with a vein
function leaf(x: number, y: number, len: number, wid: number, a: number, light: string, dark: string, lw = 1.6) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.25, -wid * 1.2, len * 0.7, -wid, len, 0);
  g.bezierCurveTo(len * 0.65, wid * 0.9, len * 0.22, wid * 1.05, 0, 0);
  g.fillStyle = lin(0, -wid, 0, wid, [light, dark]);
  g.fill();
  ink(lw);
  g.strokeStyle = 'rgba(20,40,30,0.35)';
  g.lineWidth = lw * 0.6;
  g.beginPath();
  g.moveTo(len * 0.05, 0);
  g.lineTo(len * 0.85, 0);
  g.stroke();
  g.restore();
}
// a five-pointed star with softly rounded points, centred on the origin
function softStar(r: number, inner: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? inner : r;
    const c = -Math.PI / 2 + ((i - 0.5) * Math.PI) / 5;
    const cr = (i % 2 ? r : inner) * 0.62 + rr * 0.38;
    if (i) g.quadraticCurveTo(Math.cos(c) * cr, Math.sin(c) * cr, Math.cos(a) * rr, Math.sin(a) * rr);
    else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
}
function plainStar(r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.5 : r;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
}

// ---------------------------------------------------------------- Starbloom
function smallStar(x: number, y: number, r: number, rot: number, lw: number) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  plainStar(r);
  g.fillStyle = rad(0, 0, r, ['#ffe8f4', '#ff9ad4', '#c93c8a']);
  g.fill();
  ink(lw);
  dot(0, 0, r * 0.25, '#ffd166');
  g.restore();
}
// a big star flower with two small ones beside it and a few glints
function starbloomIcon(x: number, y: number, r: number, lw: number) {
  halo(x, y, r * 1.35, '255,170,220', 0.3);
  smallStar(x - r * 0.62, y + r * 0.35, r * 0.42, -0.3, lw * 0.8);
  smallStar(x + r * 0.66, y + r * 0.4, r * 0.36, 0.25, lw * 0.8);
  g.save();
  g.translate(x, y - r * 0.1);
  softStar(r * 0.8, r * 0.45);
  g.fillStyle = rad(0, 0, r * 0.8, ['#fff0f8', '#ff7ac6', '#b8307c']);
  g.fill();
  ink(lw);
  g.beginPath();
  g.arc(0, 0, r * 0.22, 0, TAU);
  g.fillStyle = rad(0, 0, r * 0.22, ['#fff6c8', '#ffd166', '#e0a020']);
  g.fill();
  ink(lw * 0.8);
  g.restore();
  sparkle(x + r * 0.55, y - r * 0.7, r * 0.18);
  sparkle(x - r * 0.75, y - r * 0.45, r * 0.12);
  sparkle(x + r * 0.9, y - r * 0.1, r * 0.1, '#ffe08a');
}
function tinyStar(x: number, y: number, r: number, rot: number) {
  halo(x, y, r * 2, '255,170,220', 0.35);
  smallStar(x, y, r, rot, 1.2 * L);
}
function bud(x: number, y: number, r: number, tip: string) {
  g.beginPath();
  g.ellipse(x, y, r * 0.7, r, 0, 0, TAU);
  g.fillStyle = lin(x, y + r, x, y - r, ['#5fae5f', tip]);
  g.fill();
  ink(1.2 * L);
}
// a curving stem with leaf stems that each end in a tiny star, two curling side stems and the
// cluster on top; younger plants have buds where the stars will be
function starbloomPlant(x: number, b: number, s: number, ripe: boolean, budding: boolean) {
  stem(x, b, x - s * 0.02, b - s * 0.3, x, b - s * 0.5, 3);
  for (const [sy, sd, len] of [[0.12, -1, 0.17], [0.2, 1, 0.16], [0.32, -1, 0.13]]) {
    const y0 = b - s * sy;
    const ex = x + sd * s * len * 0.95;
    const ey = y0 - s * 0.07;
    stem(x, y0, x + sd * s * len * 0.5, y0 + s * 0.01, ex, ey, 1.8);
    leaf(x + sd * s * len * 0.35, y0, s * 0.11, s * 0.035, sd > 0 ? 0.35 : Math.PI - 0.35, '#9be08a', '#3f9a52', 1.3 * L);
    if (ripe) tinyStar(ex, ey, s * 0.03, sd * 0.3);
    else if (budding) bud(ex, ey, s * 0.018, '#ff9ad4');
  }
  stem(x, b - s * 0.38, x - s * 0.16, b - s * 0.4, x - s * 0.19, b - s * 0.49, 2);
  stem(x, b - s * 0.42, x + s * 0.15, b - s * 0.44, x + s * 0.18, b - s * 0.53, 2);
  if (ripe) {
    tinyStar(x - s * 0.19, b - s * 0.5, s * 0.045, -0.3);
    tinyStar(x + s * 0.18, b - s * 0.54, s * 0.04, 0.25);
    starbloomIcon(x, b - s * 0.58, s * 0.15, 1.8 * L);
  } else if (budding) bud(x, b - s * 0.53, s * 0.035, '#ff9ad4');
}

// ---------------------------------------------------------------- Ember Fern
function leaflet(x: number, y: number, len: number, wid: number, a: number, light: string, dark: string, lw: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.45, -wid * 1.3, len, 0);
  g.quadraticCurveTo(len * 0.45, wid * 1.3, 0, 0);
  g.fillStyle = lin(0, 0, len, 0, [dark, light]);
  g.fill();
  ink(lw);
  g.restore();
}
// a frond: a curving stalk with pairs of leaflets, smaller towards the tip, the first `bare`
// stretches without; returns the tip and its heading
function frond(x: number, y: number, len: number, a: number, curl: number, lw: number, n: number, wid: number, bare: number): [number, number, number] {
  const pts: [number, number, number][] = [];
  let px = x;
  let py = y;
  let ang = a;
  for (let i = 0; i <= n; i++) {
    pts.push([px, py, ang]);
    px += Math.cos(ang) * (len / n);
    py += Math.sin(ang) * (len / n);
    ang += curl / n;
  }
  for (let i = bare; i < n; i++) {
    const [lx, ly, la] = pts[i];
    const k = 1 - i / n;
    const l = len * wid * (0.45 + k * 0.7);
    for (const sd of [-1, 1]) leaflet(lx, ly, l, l * 0.38, la + sd * 1.0 - 0.15 * sd * k, '#ffe08a', '#e0461a', lw * 0.7);
  }
  g.beginPath();
  g.moveTo(x, y);
  for (const [qx, qy] of pts) g.lineTo(qx, qy);
  g.strokeStyle = INK;
  g.lineWidth = lw * 1.8;
  g.stroke();
  g.strokeStyle = '#8a3a1a';
  g.lineWidth = lw * 0.9;
  g.stroke();
  return pts[n];
}
// the tight spiral at a young frond's tip
function fiddle(tip: [number, number, number], r: number, lw: number) {
  g.beginPath();
  for (let t = 0; t < 9; t += 0.25) {
    const rr = r * (1 - t / 10);
    const a = tip[2] + t * 0.9;
    g.lineTo(tip[0] + Math.cos(a + 1.6) * rr, tip[1] + Math.sin(a + 1.6) * rr);
  }
  g.strokeStyle = INK;
  g.lineWidth = lw * 1.6;
  g.stroke();
  g.strokeStyle = '#ffb347';
  g.lineWidth = lw * 0.8;
  g.stroke();
}
function ember(x: number, y: number, r: number) {
  halo(x, y, r * 4, '255,180,60', 0.7);
  dot(x, y, r, '#ffe9a8');
}
// a curved frond ending in a curl, embers drifting up
// (small sizes get fewer, fuller leaflets and a bolder stalk so it still reads)
function emberfernIcon(x: number, y: number, r: number, lw: number) {
  halo(x, y, r * 1.2, '255,150,60', r < 24 ? 0.35 : 0.22);
  const small = r < 24;
  const tip = frond(x - r * 0.15, y + r * 0.95, r * 1.6, -1.35, 1.4, small ? lw * 1.4 : lw, small ? 7 : 10, small ? 0.3 : 0.22, 1);
  fiddle(tip, r * 0.16, lw);
  for (const [dx, dy, s] of [[0.55, -0.7, 0.05], [0.7, -0.2, 0.035], [-0.6, -0.5, 0.04], [0.35, -1.0, 0.03]]) ember(x + dx * r, y + dy * r, s * r);
}
// four fronds rising and arching outward, well apart, with a young coil in the middle
function emberfernPlant(x: number, b: number, s: number, ripe: boolean) {
  if (ripe) halo(x, b - s * 0.3, s * 0.32, '255,150,60', 0.22);
  for (const [a, c, l] of [[-2.35, -0.75, 0.34], [-0.79, 0.75, 0.34], [-1.95, -0.8, 0.5], [-1.19, 0.8, 0.5]]) {
    fiddle(frond(x, b, s * l, a, c, 1.4 * L, 8, 0.15, 3), s * 0.03, 1.4 * L);
  }
  stem(x, b, x + s * 0.02, b - s * 0.2, x, b - s * 0.34, 2.6, '#8a3a1a');
  fiddle([x, b - s * 0.34, -Math.PI / 2], s * 0.06, 2 * L);
  if (ripe) for (const [dx, dy, r] of [[0.16, -0.5, 0.012], [-0.18, -0.58, 0.01], [0.04, -0.42, 0.009]]) ember(x + dx * s, b + dy * s, r * s);
}

// ---------------------------------------------------------------- Moonmelon
function crater(x: number, y: number, s: number, lw: number) {
  g.beginPath();
  g.ellipse(x, y, s, s * 0.8, 0, 0, TAU);
  g.fillStyle = 'rgba(70,110,140,0.35)';
  g.fill();
  g.beginPath();
  g.ellipse(x + s * 0.15, y + s * 0.15, s * 0.8, s * 0.62, 0, 0, TAU);
  g.fillStyle = 'rgba(230,246,255,0.55)';
  g.fill();
  g.beginPath();
  g.ellipse(x, y, s, s * 0.8, 0, Math.PI * 0.9, Math.PI * 1.9);
  g.strokeStyle = 'rgba(50,90,120,0.5)';
  g.lineWidth = lw * 0.5;
  g.stroke();
}
// a pale blue melon: curved stripes, a few soft craters, a crescent-moon highlight and a glow.
// `unripe` draws a small green one.
function moonmelonIcon(x: number, y: number, r: number, lw: number, unripe = false) {
  const rx = r * 0.95;
  const ry = r * 0.82;
  if (!unripe) halo(x, y, r * 1.4, '190,228,255', 0.35);
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fillStyle = rad(x, y, rx, unripe ? ['#e8f6d8', '#a8d890', '#5f9a50'] : ['#f6fcff', '#b4dcf0', '#5689ab']);
  g.fill();
  g.save();
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.clip();
  for (const k of [-0.75, -0.38, 0, 0.38, 0.75]) {
    g.beginPath();
    g.moveTo(x + k * rx * 0.15, y - ry);
    g.bezierCurveTo(x + k * rx * 1.3, y - ry * 0.4, x + k * rx * 1.3, y + ry * 0.4, x + k * rx * 0.15, y + ry);
    g.strokeStyle = 'rgba(60,110,150,0.26)';
    g.lineWidth = r * 0.09;
    g.stroke();
    g.strokeStyle = 'rgba(235,250,255,0.5)';
    g.lineWidth = r * 0.022;
    g.stroke();
  }
  if (!unripe) for (const [dx, dy, s] of [[0.42, 0.28, 0.15], [-0.3, 0.5, 0.1], [0.12, -0.12, 0.08], [0.6, -0.25, 0.07]]) crater(x + dx * rx, y + dy * ry, s * r, lw);
  g.beginPath();
  g.ellipse(x + rx * 0.35, y + ry * 0.3, rx, ry, 0, 0, TAU);
  g.fillStyle = 'rgba(40,70,110,0.15)';
  g.fill();
  g.restore();
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  ink(lw);
  g.beginPath();
  g.arc(x - rx * 0.4, y - ry * 0.35, r * 0.22, 0, TAU);
  g.arc(x - rx * 0.32, y - ry * 0.42, r * 0.185, 0, TAU, true);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill('evenodd');
  const top = y - ry;
  g.beginPath();
  g.moveTo(x + r * 0.02, top + r * 0.04);
  g.quadraticCurveTo(x - r * 0.01, top - r * 0.18, x + r * 0.14, top - r * 0.26);
  g.strokeStyle = INK;
  g.lineWidth = r * 0.16;
  g.stroke();
  g.strokeStyle = '#6b8f3a';
  g.lineWidth = r * 0.08;
  g.stroke();
  leaf(x + r * 0.06, top - r * 0.12, r * 0.45, r * 0.15, Math.PI + 0.35, '#9be08a', '#3f9a52', lw * 0.6);
}
// a vine creeping out to one side, ending in a curly tendril
function vine(x: number, b: number, s: number, side: number) {
  stem(x, b, x + side * s * 0.25, b - s * 0.2, x + side * s * 0.3, b - s * 0.05, 2.4);
  const tx = x + side * s * 0.3;
  const ty = b - s * 0.05;
  g.beginPath();
  g.moveTo(tx, ty);
  for (let t = 0; t < 7; t += 0.3) {
    const rr = s * 0.04 * (1 - t / 8);
    g.lineTo(tx + side * s * 0.03 + Math.cos(t * 1.6) * rr, ty - s * 0.03 + Math.sin(t * 1.6) * rr);
  }
  g.strokeStyle = '#3f8f5a';
  g.lineWidth = 1.6 * L;
  g.stroke();
}
// a broad lobed melon leaf
function broadLeaf(x: number, y: number, r: number, a: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-r * 0.6, -r * 0.1, -r * 0.9, -r * 0.7, -r * 0.45, -r * 0.85);
  g.quadraticCurveTo(-r * 0.3, -r * 1.15, 0, -r * 1.05);
  g.quadraticCurveTo(r * 0.3, -r * 1.15, r * 0.45, -r * 0.85);
  g.bezierCurveTo(r * 0.9, -r * 0.7, r * 0.6, -r * 0.1, 0, 0);
  g.fillStyle = lin(0, 0, 0, -r, ['#3f9a52', '#9be08a']);
  g.fill();
  ink(1.5 * L);
  g.strokeStyle = 'rgba(20,60,30,0.4)';
  g.lineWidth = L;
  for (const k of [-0.5, 0, 0.5]) {
    g.beginPath();
    g.moveTo(0, -r * 0.05);
    g.lineTo(k * r * 0.55, -r * 0.8);
    g.stroke();
  }
  g.restore();
}
// a low vine with broad leaves and curly tendrils, the melon resting on top
function moonmelonPlant(x: number, b: number, s: number, ripe: boolean, budding: boolean) {
  vine(x, b, s, -1);
  vine(x, b, s, 1);
  broadLeaf(x - s * 0.06, b - s * 0.02, s * 0.2, -0.7);
  broadLeaf(x + s * 0.07, b - s * 0.02, s * 0.19, 0.75);
  broadLeaf(x, b - s * 0.06, s * 0.15, 0.05);
  if (ripe) moonmelonIcon(x + s * 0.02, b - s * 0.3, s * 0.17, 1.8 * L);
  else if (budding) moonmelonIcon(x + s * 0.02, b - s * 0.24, s * 0.08, 1.4 * L, true);
}

// ---------------------------------------------------------------- Glowcap
function glowSpot(x: number, y: number, r: number) {
  halo(x, y, r * 2.2, '220,250,255', 0.55);
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.beginPath();
  g.ellipse(x, y, r, r * 0.8, -0.3, 0, TAU);
  g.fill();
}
function capStem(bx: number, by: number, tx: number, ty: number, wb: number, wt: number, lean: number, lw: number) {
  g.beginPath();
  g.moveTo(bx - wb, by);
  g.quadraticCurveTo((bx + tx) / 2 - wt * 1.1 + lean, (by + ty) / 2, tx - wt, ty);
  g.lineTo(tx + wt, ty);
  g.quadraticCurveTo((bx + tx) / 2 + wt * 1.1 + lean, (by + ty) / 2, bx + wb, by);
  g.quadraticCurveTo(bx, by + wb * 0.45, bx - wb, by);
  g.fillStyle = lin(bx - wb, 0, bx + wb, 0, ['#fffaf0', '#cfe4ea']);
  g.fill();
  ink(lw);
}
interface CapLook { scallops: number; edge: string; edge2: string; spots: number[][]; gills?: boolean; dome?: boolean }
// a cap: a soft dome over a scalloped rim, tilted; `gills` draws the underside (a shallow
// crescent under the rim, ruffled where the gills end, with gills fanning out from the middle)
function cap(x: number, y: number, w: number, h: number, tilt: number, lw: number, o: CapLook) {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  if (o.gills) {
    const W = w * 0.94;
    const D = h * 0.3;
    const n = 9;
    const edge = (k: number): Pt => {
      const a = -W + 2 * W * k;
      return [a, h * 0.02 + D * Math.sqrt(Math.max(0, 1 - (a / W) ** 2))];
    };
    g.beginPath();
    g.moveTo(-W, 0);
    for (let i = 0; i < n; i++) {
      const [x0, y0] = edge(i / n);
      const [x1, y1] = edge((i + 1) / n);
      g.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + h * 0.05, x1, y1);
    }
    g.lineTo(W, 0);
    g.closePath();
    const ug = g.createRadialGradient(0, h * 0.1, w * 0.04, 0, h * 0.1, w);
    ug.addColorStop(0, '#173f63');
    ug.addColorStop(0.6, '#2a6f9a');
    ug.addColorStop(1, '#3f8fbf');
    g.fillStyle = ug;
    g.fill();
    ink(lw * 0.6);
    g.lineWidth = lw * 0.4;
    for (let i = 1; i < n * 2; i++) {
      const k = i / (n * 2);
      const [ex, ey] = edge(k);
      g.strokeStyle = `rgba(170,235,255,${0.35 + 0.3 * Math.sin(Math.PI * k)})`;
      g.beginPath();
      g.moveTo(ex * 0.1, h * 0.1);
      g.quadraticCurveTo(ex * 0.55 + (k - 0.5) * w * 0.12, (ey + h * 0.1) * 0.55, ex * 0.97, ey * 0.95);
      g.stroke();
    }
  }
  if (o.dome !== false) {
    const n = o.scallops;
    g.beginPath();
    g.moveTo(-w, 0);
    g.bezierCurveTo(-w * 1.04, -h * 0.75, -w * 0.55, -h * 1.08, w * 0.05, -h * 1.06);
    g.bezierCurveTo(w * 0.62, -h * 1.02, w * 1.06, -h * 0.62, w, 0);
    for (let i = 0; i < n; i++) {
      const x0 = w - (2 * w * i) / n;
      const x1 = w - (2 * w * (i + 1)) / n;
      g.quadraticCurveTo((x0 + x1) / 2, h * 0.16, x1, 0);
    }
    g.closePath();
    const cg = g.createRadialGradient(-w * 0.3, -h * 0.75, w * 0.05, 0, -h * 0.3, w * 1.15);
    cg.addColorStop(0, '#e6fbff');
    cg.addColorStop(0.45, '#5ae0ff');
    cg.addColorStop(0.85, o.edge);
    cg.addColorStop(1, o.edge2);
    g.fillStyle = cg;
    g.fill();
    ink(lw);
    for (const [dx, dy, rr] of o.spots) glowSpot(dx * w, dy * h, rr * w);
  }
  g.restore();
}
const BIG_CAP: CapLook = { scallops: 7, edge: '#4a7fe0', edge2: '#5a46c8', spots: [[-0.55, -0.45, 0.1], [-0.15, -0.78, 0.075], [0.3, -0.62, 0.11], [0.62, -0.3, 0.06], [0.02, -0.36, 0.05], [-0.38, -0.2, 0.045]] };
// one big tilted cap with gills under it, the stem standing in front of them as one piece that
// flares where it meets them, a baby mushroom at its foot and spores drifting up. (x, y) is a
// little above the middle; the foot sits at y + 0.86r.
function glowcapIcon(x: number, y: number, r: number, spores = true) {
  const lw = r * 0.085;
  halo(x, y - r * 0.3, r * 1.45, '150,200,255', 0.5);
  if (spores) {
    for (const [dx, dy, s] of [[-0.7, -1.05, 0.05], [0.55, -1.2, 0.04], [0.15, -1.35, 0.035], [-0.3, -1.25, 0.03], [0.85, -0.85, 0.03]]) {
      halo(x + dx * r, y + dy * r, s * r * 3, '200,245,255', 0.6);
      dot(x + dx * r, y + dy * r, s * r, '#e6fbff');
    }
  }
  capStem(x - r * 0.62, y + r * 0.86, x - r * 0.6, y + r * 0.58, r * 0.08, r * 0.06, -r * 0.03, lw * 0.8);
  cap(x - r * 0.6, y + r * 0.59, r * 0.2, r * 0.17, -0.3, lw * 0.8, { scallops: 3, spots: [[0, -0.6, 0.16]], edge: '#6a5ad8', edge2: '#4b3fb0' });
  cap(x + r * 0.06, y - r * 0.08, r * 0.86, r * 0.66, 0.14, lw, { ...BIG_CAP, gills: true, dome: false });
  const cx = x + r * 0.06;
  const cy = y - r * 0.08;
  const tl = 0.14;
  const at = (lx: number, ly: number): Pt => [cx + Math.cos(tl) * lx - Math.sin(tl) * ly, cy + Math.sin(tl) * lx + Math.cos(tl) * ly];
  const [mx, my] = at(0, r * 0.07);
  const [hx, hy] = at(0, -r * 0.12);
  const bx = x;
  const by = y + r * 0.86;
  const wb = r * 0.2;
  const wt = r * 0.13;
  const fl = r * 0.2;
  g.beginPath();
  g.moveTo(bx - wb, by);
  g.quadraticCurveTo((bx + mx) / 2 - wt * 1.1 + r * 0.12, (by + my) / 2, mx - wt, my + r * 0.08);
  g.quadraticCurveTo(mx - wt, my, mx - fl, my - r * 0.03);
  g.lineTo(hx - fl, hy);
  g.lineTo(hx + fl, hy);
  g.lineTo(mx + fl, my - r * 0.03);
  g.quadraticCurveTo(mx + wt, my, mx + wt, my + r * 0.08);
  g.quadraticCurveTo((bx + mx) / 2 + wt * 1.1 + r * 0.12, (by + my) / 2, bx + wb, by);
  g.quadraticCurveTo(bx, by + wb * 0.45, bx - wb, by);
  g.fillStyle = lin(bx - wb, 0, bx + wb, 0, ['#fffaf0', '#cfe4ea']);
  g.fill();
  ink(lw);
  g.save();
  g.clip();
  g.fillStyle = lin(0, my - r * 0.05, 0, my + r * 0.3, ['rgba(42,111,154,0.5)', 'rgba(42,111,154,0)']);
  g.fillRect(mx - r * 0.3, my - r * 0.2, r * 0.6, r * 0.5);
  g.restore();
  cap(x + r * 0.06, y - r * 0.08, r * 0.86, r * 0.66, 0.14, lw, BIG_CAP);
}
// a young one: a little round button on a short stem
function glowcapButton(x: number, b: number, r: number) {
  const lw = Math.max(1.2 * L, r * 0.12);
  capStem(x, b, x + r * 0.05, b - r * 0.7, r * 0.3, r * 0.22, 0, lw);
  cap(x + r * 0.05, b - r * 0.68, r * 0.55, r * 0.6, 0.05, lw, { scallops: 4, edge: '#4a7fe0', edge2: '#5a46c8', spots: [[-0.3, -0.6, 0.14], [0.3, -0.5, 0.11]] });
}
// grows straight from the soil, no green stem
function glowcapPlant(x: number, b: number, s: number, ripe: boolean, k: number) {
  if (ripe) {
    const r = s * 0.32;
    glowcapIcon(x, b - r * 0.86, r);
  } else glowcapButton(x, b, s * (0.08 + k * 0.14));
}

// ---------------------------------------------------------------- Void Orchid
function petal(x: number, y: number, ang: number, len: number, w: number, tip: string, base: string, lw: number, rim: string) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-w, -len * 0.3, -w * 0.8, -len, 0, -len);
  g.bezierCurveTo(w * 0.8, -len, w, -len * 0.3, 0, 0);
  g.fillStyle = lin(0, 0, 0, -len, [base, tip]);
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = rim;
  g.lineWidth = lw * 2.2;
  g.stroke();
  g.restore();
  ink(lw);
  g.restore();
}
// Petals deep indigo at the base blushing to magenta and pink, a little starfield on the back
// ones, a small gold heart in a dark halo, and three faint coloured arcs orbiting behind, each
// drifting in towards the petals and back out on its own beat.
function voidorchidIcon(x: number, y: number, r: number, lw: number, t: number) {
  halo(x, y, r * 1.25, '30,15,60', 0.45);
  g.lineCap = 'round';
  for (const [a0, rr, col, sp, ph] of VOID_ARCS) {
    const a = a0 + t * sp;
    const k = rr * (1 + 0.1 * Math.sin(t * 1.3 + ph));
    g.beginPath();
    g.ellipse(x, y, r * k, r * k * 0.92, 0, a, a + 1.1);
    g.strokeStyle = col;
    g.globalAlpha = 0.28;
    g.lineWidth = Math.max(1, lw * 0.5);
    g.stroke();
    g.globalAlpha = 1;
  }
  for (const a of [-2.2, 2.2, Math.PI]) petal(x, y, a, r * 0.9, r * 0.45, '#c04ab8', '#1a0c3a', lw, 'rgba(200,140,255,0.45)');
  for (const [dx, dy] of [[-0.62, 0.3], [-0.45, 0.55], [0.6, 0.35], [0.4, 0.6], [0.05, 0.75], [-0.12, 0.62], [0.68, 0.52], [-0.7, 0.48]]) dot(x + dx * r, y + dy * r, r * 0.018, '#f0e6ff');
  for (const a of [-0.8, 0.8]) petal(x, y, a, r * 0.95, r * 0.5, '#ff8ad8', '#3a1a78', lw, 'rgba(255,220,245,0.6)');
  petal(x, y, 0, r * 0.7, r * 0.35, '#ffd6f4', '#7a3fd0', lw, 'rgba(255,255,255,0.65)');
  halo(x, y, r * 0.3, '20,8,40', 0.6);
  g.beginPath();
  g.arc(x, y, r * 0.13, 0, TAU);
  g.fillStyle = rad(x, y, r * 0.13, ['#fff3b0', '#ffd166', '#d09020']);
  g.fill();
  ink(lw * 0.6);
  for (let i = 0; i < 3; i++) sparkle(x + Math.cos(i * 2.2 + 0.5) * r * 0.55, y - r * 0.25 + Math.sin(i * 2.2 + 0.5) * r * 0.45, r * 0.06 * (0.75 + 0.25 * Math.sin(t * 3 + i * 2)));
}
// the orbiting arcs: start angle, distance (share of the flower's size), colour, turning speed
// and the phase of its drift in and out
const VOID_ARCS: [number, number, string, number, number][] = [
  [0.4, 1.05, '#9b8cff', 0.7, 0],
  [3.1, 0.98, '#ff9ae0', 0.5, 2.1],
  [4.6, 1.12, '#8ef0ff', 0.9, 4.2],
];
// broad glossy leaves fanning low from the base, each folded along its middle with a shine
function orchidLeaves(x: number, b: number, s: number) {
  for (const [a, l, w] of [[-2.75, 0.34, 0.085], [-0.35, 0.36, 0.09], [-2.35, 0.26, 0.075], [-0.75, 0.28, 0.08]]) {
    g.save();
    g.translate(x, b - s * 0.01);
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(s * l * 0.25, -s * w * 1.3, s * l * 0.8, -s * w * 1.1, s * l, s * w * 0.1);
    g.bezierCurveTo(s * l * 0.75, s * w * 0.9, s * l * 0.25, s * w * 0.9, 0, 0);
    g.fillStyle = lin(0, -s * w, 0, s * w, ['#7fd08a', '#3f8f5a', '#24583a']);
    g.fill();
    ink(1.6 * L);
    g.beginPath();
    g.moveTo(s * l * 0.05, 0);
    g.quadraticCurveTo(s * l * 0.5, -s * w * 0.15, s * l * 0.95, s * w * 0.08);
    g.strokeStyle = 'rgba(20,50,30,0.5)';
    g.lineWidth = 1.1 * L;
    g.stroke();
    g.beginPath();
    g.ellipse(s * l * 0.45, -s * w * 0.5, s * l * 0.2, s * w * 0.18, -0.05, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fill();
    g.restore();
  }
}
const PLUM = '#5a2a6a';
function stalk(x: number, y: number, cx: number, cy: number, ex: number, ey: number) {
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(cx, cy, ex, ey);
  g.strokeStyle = INK;
  g.lineWidth = 3.6 * L;
  g.stroke();
  g.strokeStyle = PLUM;
  g.lineWidth = 2 * L;
  g.stroke();
}
// the glossy leaves, then (once it has budded) a plum stem rising in an S and tapering, a soft
// highlight down one side, a bud and a second bloom on short stalks with small joints where they
// branch, the main bloom nodding at the top and a few motes twinkling round
function voidorchidPlant(x: number, b: number, s: number, ripe: boolean, budding: boolean, t: number) {
  orchidLeaves(x, b, s);
  if (!budding && !ripe) return;
  if (ripe) halo(x + s * 0.12, b - s * 0.58, s * 0.24, '150,90,230', 0.3);
  const p0: Pt = [x + s * 0.01, b - s * 0.03];
  const c1: Pt = [x - s * 0.16, b - s * 0.3];
  const c2: Pt = [x + s * 0.2, b - s * 0.45];
  const p3: Pt = [x + s * 0.1, b - s * 0.62];
  const at = (k: number): Pt => {
    const u = 1 - k;
    return [
      u * u * u * p0[0] + 3 * u * u * k * c1[0] + 3 * u * k * k * c2[0] + k * k * k * p3[0],
      u * u * u * p0[1] + 3 * u * u * k * c1[1] + 3 * u * k * k * c2[1] + k * k * k * p3[1],
    ];
  };
  const n = 24;
  for (const pass of [0, 1, 2]) {
    for (let i = 0; i < n; i++) {
      const w = (4.6 - 1.8 * (i / n)) * L;
      const [ax, ay] = at(i / n);
      const [ex, ey] = at((i + 1) / n);
      g.beginPath();
      if (pass === 2) {
        g.moveTo(ax - w * 0.25, ay);
        g.lineTo(ex - w * 0.25, ey);
        g.strokeStyle = 'rgba(220,170,240,0.45)';
        g.lineWidth = w * 0.3;
      } else {
        g.moveTo(ax, ay);
        g.lineTo(ex, ey);
        g.strokeStyle = pass === 0 ? INK : '#6a3278';
        g.lineWidth = pass === 0 ? w + 2.8 * L : w;
      }
      g.stroke();
    }
  }
  const joint = (k: number) => {
    const [jx, jy] = at(k);
    g.beginPath();
    g.ellipse(jx, jy, 3.4 * L, 1.8 * L, 0.3, 0, TAU);
    g.fillStyle = PLUM;
    g.fill();
    ink(1.1 * L);
  };
  const [bx, by] = at(0.36);
  stalk(bx, by, bx - s * 0.06, by - s * 0.01, bx - s * 0.08, by + s * 0.03);
  g.beginPath();
  g.ellipse(bx - s * 0.08, by + s * 0.055, s * 0.02, s * 0.03, 0.3, 0, TAU);
  g.fillStyle = lin(0, by, 0, by + s * 0.08, ['#ff9ad8', '#3a1a78']);
  g.fill();
  ink(1.2 * L);
  joint(0.36);
  const [fx, fy] = at(0.58);
  stalk(fx, fy, fx + s * 0.08, fy - s * 0.01, fx + s * 0.13, fy + s * 0.04);
  joint(0.58);
  if (ripe) {
    voidorchidIcon(fx + s * 0.15, fy + s * 0.095, s * 0.08, 1.3 * L, t + 1.3);
    voidorchidIcon(p3[0] + s * 0.02, p3[1] + s * 0.02, s * 0.15, 1.8 * L, t);
    for (const [dx, dy, r2, ph] of [[-0.18, -0.55, 0.01, 0], [0.3, -0.7, 0.012, 1], [0.26, -0.42, 0.008, 2], [-0.08, -0.72, 0.009, 3]]) {
      sparkle(x + dx * s, b + dy * s, r2 * s * 2.2 * (0.6 + 0.4 * Math.sin(t * 2 + ph)), '#e6d6ff');
    }
  } else {
    g.beginPath();
    g.ellipse(fx + s * 0.13, fy + s * 0.07, s * 0.025, s * 0.035, 0.3, 0, TAU);
    g.fillStyle = lin(0, fy, 0, fy + s * 0.1, ['#ff9ad8', '#3a1a78']);
    g.fill();
    ink(1.2 * L);
  }
}

// ---------------------------------------------------------------- harvested crops
// Each icon is centred on (x, y) and about r across from the middle; `lw` is its outline.
const ICONS: Record<string, (x: number, y: number, r: number, t: number) => void> = {
  starbloom: (x, y, r) => starbloomIcon(x, y, r, Math.max(1.2, r * 0.056)),
  emberfern: (x, y, r) => emberfernIcon(x, y, r, Math.max(1.3, r * 0.05)),
  moonmelon: (x, y, r) => moonmelonIcon(x, y, r, Math.max(1.2, r * 0.07)),
  glowcap: (x, y, r) => glowcapIcon(x, y - r * 0.05, r * 0.95, r > 20),
  voidorchid: (x, y, r, t) => voidorchidIcon(x, y, r, Math.max(1.2, r * 0.056), t),
};

// Crops that move, and so need redrawing while they're on screen.
export const MOVING_CROPS = new Set(['voidorchid']);

export function drawCropIcon(ctx: Ctx, id: string, x: number, y: number, r: number, t = 0) {
  g = ctx;
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  (ICONS[id] ?? ICONS.starbloom)(x, y, r, t);
  g.restore();
}

// A clay pot with soil, used for every plot. (x, y) is the middle of the pot's rim.
function pot(x: number, y: number, w: number, wet: boolean) {
  const h = w * 0.62;
  g.beginPath();
  g.moveTo(x - w * 0.42, y);
  g.lineTo(x + w * 0.42, y);
  g.lineTo(x + w * 0.32, y + h);
  g.lineTo(x - w * 0.32, y + h);
  g.closePath();
  g.fillStyle = lin(x - w / 2, 0, x + w / 2, 0, ['#e08a5a', '#c96a4a', '#8a4430']);
  g.fill();
  ink(2.4);
  g.beginPath();
  g.roundRect(x - w * 0.5, y - w * 0.1, w, w * 0.16, 4);
  g.fillStyle = '#d97a52';
  g.fill();
  ink(2.4);
  g.beginPath();
  g.ellipse(x, y - w * 0.04, w * 0.42, w * 0.06, 0, 0, TAU);
  g.fillStyle = wet ? '#3a2418' : '#6b4a35';
  g.fill();
  if (wet) {
    g.fillStyle = 'rgba(160,220,255,0.55)';
    for (const dx of [-0.2, 0.15]) {
      g.beginPath();
      g.ellipse(x + dx * w, y - w * 0.04, w * 0.06, w * 0.02, 0, 0, TAU);
      g.fill();
    }
  }
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(x - w * 0.3, y + h * 0.25, w * 0.08, h * 0.55);
}

// A plot: the pot and, if planted, the plant at its growth stage (0 seedling .. 1 ripe). Younger
// plants are smaller, with buds from a little past halfway. Thirsty plants lean over a little.
// (x, y) is the bottom centre; s is the overall size; `t` moves a Void Orchid's arcs.
export function drawPlot(ctx: Ctx, id: string | null, stage: number, thirsty: boolean, x: number, y: number, s: number, t = 0) {
  g = ctx;
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const rim = y - s * 0.28;
  // the pot goes down first so each plant grows out of the middle of the soil, not from behind the rim
  pot(x, rim, s * 0.5, !!id && !thirsty);
  if (id) {
    const base = rim - s * 0.02;
    const k = Math.max(0.15, Math.min(1, stage));
    const ripe = stage >= 1;
    const budding = k > 0.55;
    // lines keep a readable weight at the greenhouse's small size
    L = Math.max(0.6, s / 210);
    const size = s * (0.45 + 0.55 * k);
    g.translate(x, base);
    if (thirsty) g.rotate(0.12);
    switch (id) {
      case 'emberfern': emberfernPlant(0, 0, size, ripe); break;
      case 'moonmelon': moonmelonPlant(0, 0, size, ripe, budding); break;
      case 'glowcap': glowcapPlant(0, 0, size, ripe, k); break;
      case 'voidorchid': voidorchidPlant(0, 0, size, ripe, budding, t); break;
      default: starbloomPlant(0, 0, size, ripe, budding);
    }
  }
  g.restore();
}
