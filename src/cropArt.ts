// Crop art for the greenhouse and the stations: each crop's harvested icon, and its plant
// growing in a pot from seedling to ripe. Drawn in the colony's inked cartoon style. Each crop
// grows the way its kind does: Starbloom on leafy stems tipped with little stars, Ember Fern in
// fronds that uncurl from the soil, Moonmelon on a low vine, Glowcap straight out of the soil,
// and Void Orchid from glossy leaves on an arching stem. With `t` (seconds) the Void Orchid's arcs
// and sparkles, the Ember Fern's embers and the Glowcap's spores move; everything else is still.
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

// ---------------------------------------------------------------- Starbloom
// one big star flower with small leaves sprouting from the notches between its points, and a few
// glints that twinkle with time `t`, each on its own beat
function starbloomIcon(x: number, y: number, r: number, lw: number, t = 0) {
  halo(x, y, r * 1.35, '255,170,220', 0.3);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + ((i + 0.5) * TAU) / 5;
    leaf(x + Math.cos(a) * r * 0.25, y - r * 0.1 + Math.sin(a) * r * 0.25, r * 0.47, r * 0.13, a, '#9be08a', '#3f9a52', lw * 0.8);
  }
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
  const tw = (ph: number, speed: number) => 0.35 + 0.65 * Math.abs(Math.sin(t * speed + ph));
  sparkle(x + r * 0.55, y - r * 0.7, r * 0.18 * tw(1.2, 1.7));
  sparkle(x - r * 0.75, y - r * 0.45, r * 0.12 * tw(0.3, 2.3));
  sparkle(x + r * 0.9, y - r * 0.1, r * 0.1 * tw(2.1, 1.3), '#ffe08a');
}
// A closed star bud on the end of a stem at (x, y), pointing along `a` (0 is straight up): a
// plump pointed bud with folded seams, held in three little green sepals. Pink once the plant is
// budding, green and smaller before that.
function starBud(x: number, y: number, r: number, a: number, pink: boolean) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const cy = -r * 1.15;
  const pt = (k: number, rad: number): [number, number] => {
    const ang = -Math.PI / 2 + (k * Math.PI) / 5;
    return [Math.cos(ang) * rad * 0.85, cy + Math.sin(ang) * rad * 1.45];
  };
  // the two lower points are tucked in so the sepals cover them
  const rad = (k: number) => (k % 2 ? r * 0.64 : k % 10 === 4 || k % 10 === 6 ? r * 0.72 : r * 1.0);
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const [px, py] = pt(k, rad(k));
    const [nx, ny] = pt(k + 1, rad(k + 1));
    if (k === 0) g.moveTo(px, py);
    // each side bows outward, so the points stay soft and the bud looks plump and closed
    const [mx, my] = pt(k + 0.5, r * 0.8);
    g.quadraticCurveTo(mx, my, nx, ny);
  }
  g.closePath();
  g.fillStyle = lin(0, 0, 0, cy - r, pink ? ['#c93c8a', '#ff7ac6', '#ffd6ec'] : ['#3f9a52', '#7fd08a', '#c8f0b8']);
  g.fill();
  ink(1.1 * L);
  g.strokeStyle = pink ? 'rgba(140,20,80,0.4)' : 'rgba(20,70,30,0.35)';
  g.lineWidth = 0.8 * L;
  for (let k = 0; k < 10; k += 2) {
    const [px, py] = pt(k, r * 0.8);
    g.beginPath();
    g.moveTo(0, cy);
    g.lineTo(px, py);
    g.stroke();
  }
  // five sepals cupping the base: two low wide ones on the outside, three upright ones in front
  for (const [k, sl] of [[-1.25, 0.8], [1.25, 0.8], [-0.6, 0.85], [0.6, 0.85], [0, 0.75]]) {
    g.save();
    g.rotate(k);
    g.beginPath();
    g.moveTo(-r * 0.2, 0);
    g.quadraticCurveTo(-r * 0.27, -r * sl * 0.6, 0, -r * sl);
    g.quadraticCurveTo(r * 0.27, -r * sl * 0.6, r * 0.2, 0);
    g.closePath();
    g.fillStyle = '#4fa860';
    g.fill();
    ink(0.9 * L);
    g.restore();
  }
  g.restore();
}
// a curving stem with leaf stems and two curling side stems that each end in a closed star bud
// (green while growing, pink from budding on), with the star cluster on top once ripe. Stem and
// branches are one piece: every outline goes down first and every green fill over it, so the
// branches flow out of the stem without a seam.
function starbloomPlant(x: number, b: number, s: number, ripe: boolean, budding: boolean, t = 0) {
  type Q = [number, number, number, number, number, number, number];
  const main: Q = [x, b, x - s * 0.02, b - s * 0.3, x, b - s * 0.5, 3.4];
  // the main stem's centre at height y (it leans slightly left)
  const cx = (y: number) => {
    let t = 0.5;
    for (let i = 0; i < 20; i++) {
      const yt = b - s * (0.6 * t * (1 - t) + 0.5 * t * t);
      t += (yt - y) / (s * (0.6 - 0.2 * t));
    }
    return x - s * 0.04 * t * (1 - t);
  };
  // a branch leaves the stem a little below its listed height, heading up and out, then bends
  // outward to its tip
  const branch = (y0: number, ex: number, ey: number, w: number): Q => {
    const sx = cx(y0 + s * 0.025);
    return [sx, y0 + s * 0.025, sx + (ex - sx) * 0.6, y0 + s * 0.005, ex, ey, w];
  };
  const sides = [[0.12, -1, 0.17], [0.2, 1, 0.16], [0.32, -1, 0.13]].map(([sy, sd, len]) => {
    const y0 = b - s * sy;
    return { sd, len, q: branch(y0, x + sd * s * len * 0.95, y0 - s * 0.07, 1.3) };
  });
  const tops = [branch(b - s * 0.38, x - s * 0.19, b - s * 0.49, 1.5), branch(b - s * 0.42, x + s * 0.18, b - s * 0.53, 1.5)];
  const all = [...sides.map((v) => v.q), ...tops, main];
  for (const pass of [0, 1]) {
    for (const [x0, y0, qx, qy, x1, y1, w] of all) {
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(qx, qy, x1, y1);
      g.lineCap = 'round';
      g.strokeStyle = pass ? '#3f8f5a' : INK;
      g.lineWidth = (pass ? w : w + 1.6 + w * 0.3) * L;
      g.stroke();
    }
  }
  g.lineCap = 'butt';
  const on = ([x0, y0, qx, qy, x1, y1]: Q, t: number): Pt => [
    (1 - t) * (1 - t) * x0 + 2 * t * (1 - t) * qx + t * t * x1,
    (1 - t) * (1 - t) * y0 + 2 * t * (1 - t) * qy + t * t * y1,
  ];
  const tipSize = ripe || budding ? 1 : 0.76;
  for (const { sd, q } of sides) {
    const [lx, ly] = on(q, 0.45);
    leaf(lx, ly, s * 0.11, s * 0.035, sd > 0 ? 0.55 : Math.PI - 0.55, '#9be08a', '#3f9a52', 1.3 * L);
    starBud(q[4], q[5], s * 0.034 * tipSize, sd * 1.0, ripe || budding);
  }
  starBud(tops[0][4], tops[0][5], s * 0.036 * tipSize, -0.4, ripe || budding);
  starBud(tops[1][4], tops[1][5], s * 0.034 * tipSize, 0.4, ripe || budding);
  if (ripe) starbloomIcon(x, b - s * 0.58, s * 0.15, 1.8 * L, t);
  else starBud(x, b - s * 0.5, s * 0.06 * tipSize, 0, budding);
}

// ---------------------------------------------------------------- Ember Fern
function leaflet(x: number, y: number, len: number, wid: number, a: number, light: string, dark: string, lw: number, depth = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.45, -wid * 1.3, len, 0);
  g.quadraticCurveTo(len * 0.45, wid * 1.3, 0, 0);
  g.fillStyle = lin(0, 0, len, 0, [dark, light]);
  g.fill();
  // shade the lower half and darken towards the stalk, so each leaflet reads as folded
  g.save();
  g.clip();
  g.fillStyle = 'rgba(150,40,8,0.2)';
  g.fillRect(0, 0, len, wid * 1.4);
  g.fillStyle = lin(0, 0, len * 0.6, 0, ['rgba(110,25,5,0.26)', 'rgba(110,25,5,0)']);
  g.fillRect(0, -wid * 1.4, len * 0.6, wid * 2.8);
  if (depth > 0) {
    g.fillStyle = `rgba(110,30,10,${depth})`;
    g.fillRect(0, -wid * 1.4, len, wid * 2.8);
  }
  g.restore();
  g.beginPath();
  g.moveTo(len * 0.08, 0);
  g.quadraticCurveTo(len * 0.5, -wid * 0.12, len * 0.85, 0);
  g.strokeStyle = 'rgba(140,40,10,0.5)';
  g.lineWidth = lw * 0.6;
  g.stroke();
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.45, -wid * 1.3, len, 0);
  g.quadraticCurveTo(len * 0.45, wid * 1.3, 0, 0);
  ink(lw);
  g.restore();
}
// a frond: a curving stalk with pairs of leaflets, smaller towards the tip, the first `bare`
// stretches without; returns the tip and its heading
function frond(x: number, y: number, len: number, a: number, curl: number, lw: number, n: number, wid: number, bare: number, depth = 0): [number, number, number] {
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
    // leaflets nearer the stalk's base sit deeper in the plant and are a little darker
    for (const sd of [-1, 1]) leaflet(lx, ly, l, l * 0.38, la + sd * 1.0 - 0.15 * sd * k, '#ffe08a', '#e0461a', lw * 0.55, depth + 0.12 * k * k);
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
// (turned half a turn so its loose outer tip faces away from the plant)
function fiddle(tip: [number, number, number], r: number, lw: number) {
  g.beginPath();
  for (let t = 0; t < 9; t += 0.25) {
    const rr = r * (1 - t / 10);
    const a = tip[2] + t * 0.9;
    g.lineTo(tip[0] + Math.cos(a + 1.6 + Math.PI) * rr, tip[1] + Math.sin(a + 1.6 + Math.PI) * rr);
  }
  g.strokeStyle = INK;
  g.lineWidth = lw * 1.6;
  g.stroke();
  g.strokeStyle = '#ffb347';
  g.lineWidth = lw * 0.8;
  g.stroke();
}
// a glowing ember; with time `t` (seconds) it drifts up `rise`, swaying and flickering, fades
// out near the top and starts again, each on its own phase `ph`
function ember(x: number, y: number, r: number, t = 0, rise = 0, ph = 0) {
  let a = 1;
  if (t && rise) {
    const k = (t / 3.2 + ph) % 1;
    y -= k * rise;
    x += Math.sin(t * 1.7 + ph * 9) * r * 1.5;
    a = Math.min(1, k * 5, (1 - k) * 3) * (0.8 + 0.2 * Math.sin(t * 11 + ph * 20));
  }
  g.globalAlpha = a;
  halo(x, y, r * 4, '255,180,60', 0.7);
  dot(x, y, r, '#ffe9a8');
  g.globalAlpha = 1;
}
// a lick of flame's outline in the current transform: standing on the origin, pointing up -y
function flamePath(len: number, wid: number) {
  g.moveTo(-wid * 0.6, 0);
  g.bezierCurveTo(-wid * 1.35, -len * 0.35, -wid * 0.55, -len * 0.72, wid * 0.35, -len);
  g.bezierCurveTo(wid * 1.25, -len * 0.62, wid * 1.15, -len * 0.25, wid * 0.6, 0);
  g.closePath();
}
// The crown on the young middle frond: three flame-shaped leaves rising from one small round
// base, drawn as a single shape. One outline runs round the outside, one colour runs from the
// deep red base up to the yellow tips, and the lines between the leaves fade out before the base.
function flameCrown(tx: number, ty: number, s: number, lw: number) {
  const leaves: [number, number, number, number, number][] = [
    [tx - s * 0.01, ty, s * 0.13, s * 0.03, -0.5],
    [tx + s * 0.01, ty, s * 0.13, s * 0.03, 0.5],
    [tx, ty + s * 0.005, s * 0.18, s * 0.038, 0],
  ];
  const part = (k: number) => {
    g.beginPath();
    if (k < 3) {
      const [lx, ly, len, wid, a] = leaves[k];
      g.save();
      g.translate(lx, ly);
      g.rotate(a);
      flamePath(len, wid);
      g.restore();
    } else {
      // its top corners sit just inside the side leaves, so the outline runs on smoothly
      g.moveTo(tx - s * 0.056, ty - s * 0.032);
      g.bezierCurveTo(tx - s * 0.058, ty + s * 0.008, tx - s * 0.036, ty + s * 0.036, tx, ty + s * 0.036);
      g.bezierCurveTo(tx + s * 0.036, ty + s * 0.036, tx + s * 0.058, ty + s * 0.008, tx + s * 0.056, ty - s * 0.032);
      g.closePath();
    }
  };
  // the outline: every part stroked twice as thick, then every part filled over it, so only the
  // outside edge of the whole shape is left
  for (let k = 0; k < 4; k++) {
    part(k);
    ink(lw * 2);
  }
  const fill = lin(0, ty + s * 0.036, 0, ty - s * 0.18, ['#8a200c', '#c22a10', '#ff6a1a', '#ffb347', '#ffe08a']);
  for (let k = 0; k < 4; k++) {
    part(k);
    g.fillStyle = fill;
    g.fill();
  }
  // faint lines where the leaves overlap, fading out towards the base
  const seam = lin(0, ty, 0, ty - s * 0.09, ['rgba(29,20,51,0)', 'rgba(29,20,51,0.5)']);
  for (let k = 0; k < 2; k++) {
    part(k);
    g.save();
    part(2);
    g.clip();
    part(k);
    g.strokeStyle = seam;
    g.lineWidth = lw * 0.8;
    g.stroke();
    g.restore();
  }
  // a soft glowing streak up each leaf, the side ones curving in to meet at the middle of the base
  leaves.forEach(([lx, ly, len, wid, a], k) => {
    const up = (d: number): Pt => [lx + Math.sin(a) * d, ly - Math.cos(a) * d];
    const side: Pt = [Math.cos(a) * wid * 0.32, Math.sin(a) * wid * 0.32];
    const foot: Pt = k < 2 ? [tx + (k ? 1 : -1) * s * 0.004, ty - s * 0.008] : up(len * 0.05);
    const [tipX, tipY] = up(len * 0.56);
    const [mx, my] = up(len * 0.28);
    g.beginPath();
    g.moveTo(foot[0], foot[1]);
    g.quadraticCurveTo(mx - side[0], my - side[1], tipX, tipY);
    g.quadraticCurveTo(mx + side[0], my + side[1], foot[0], foot[1]);
    g.closePath();
    g.fillStyle = lin(foot[0], foot[1], tipX, tipY, ['rgba(255,240,170,0)', 'rgba(255,240,170,0.85)']);
    g.fill();
  });
}

// the icon is the flame bud from the plant's centre on its own, with embers rising from it
function emberfernIcon(x: number, y: number, r: number, lw: number, t = 0) {
  halo(x, y, r * 1.2, '255,150,60', r < 24 ? 0.35 : 0.22);
  const s = r * 7;
  flameCrown(x, y + s * 0.072, s, (r < 24 ? lw * 1.3 : lw) * 0.8);
  [[0.55, -0.7, 0.05], [0.7, -0.2, 0.035], [-0.6, -0.5, 0.04], [0.35, -1.0, 0.03]].forEach(([dx, dy, s], i) => ember(x + dx * r, y + dy * r, s * r, t, r * 0.5, i * 0.27));
}
// four fronds rising and arching outward, well apart and packed with leaflets, and an upright frond
// in the middle crowned with the flame bud
function emberfernPlant(x: number, b: number, s: number, ripe: boolean, t = 0) {
  if (ripe) halo(x, b - s * 0.3, s * 0.32, '255,150,60', 0.22);
  // the low fronds sit behind the tall ones, so they're tinted deeper
  const tips = [[-2.35, -0.75, 0.34, 0.15], [-0.79, 0.75, 0.34, 0.15], [-1.95, -0.8, 0.5, 0.03], [-1.19, 0.8, 0.5, 0.03]].map(([a, c, l, d]) =>
    frond(x, b, s * l, a, c, 1.4 * L, 13, 0.22, 1, d),
  );
  const top = frond(x, b, s * 0.36, -Math.PI / 2, 0, 1.5 * L, 10, 0.22, 2);
  const lw = 1.4 * L;
  const [tx, ty] = top;
  flameCrown(tx, ty, s, lw);
  // the curls go on last so no leaflets cover them
  for (const tip of tips) fiddle(tip, s * 0.03, 1.4 * L);
  if (ripe) [[0.16, -0.5, 0.012], [-0.18, -0.58, 0.01], [0.04, -0.42, 0.009]].forEach(([dx, dy, r], i) => ember(x + dx * s, b + dy * s, r * s, t, s * 0.12, i * 0.37));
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
function moonmelonIcon(x: number, y: number, r: number, lw: number, unripe = false, glow = true) {
  const rx = r * 0.95;
  const ry = r * 0.82;
  if (!unripe && glow) halo(x, y, r * 1.4, '190,228,255', 0.35);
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
// a low vine with broad leaves and curly tendrils; the melon sits heavy on the soil in the middle
// of the pot, in front of the centre leaf, with a soft shadow under it
// `soil` is the soil's half-width and half-depth at (x, b), so the ripe melon can rest low on it
function moonmelonPlant(x: number, b: number, s: number, ripe: boolean, budding: boolean, soil?: Pt) {
  // the ripe melon's glow goes behind the leaves so it doesn't grey the pot's rim
  if (ripe) halo(x, b - s * 0.17, s * 0.24, '190,228,255', 0.35);
  vine(x, b, s, -1);
  vine(x, b, s, 1);
  broadLeaf(x - s * 0.06, b - s * 0.02, s * 0.2, -0.7);
  broadLeaf(x + s * 0.07, b - s * 0.02, s * 0.19, 0.75);
  broadLeaf(x, b - s * 0.06, s * 0.15, 0.05);
  if (!ripe && !budding) return;
  const r = s * (ripe ? 0.17 : 0.08);
  g.beginPath();
  g.ellipse(x, b - r * 0.02, r * 0.85, r * 0.16, 0, 0, TAU);
  g.fillStyle = 'rgba(30,15,10,0.35)';
  g.fill();
  // the ripe melon rests low, its round bottom just behind the soil's front edge
  const rest = ripe && soil ? b + soil[1] * 0.55 - r * 0.82 : b - r * 0.88;
  moonmelonIcon(x, rest, r, (ripe ? 1.8 : 1.4) * L, !ripe, false);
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
// `baby` adds the little mushroom at the big one's foot (the potted plant has it, the icon doesn't)
function glowcapIcon(x: number, y: number, r: number, spores = true, t = 0, baby = true) {
  const lw = r * 0.064;
  halo(x, y - r * 0.3, r * 1.45, '150,200,255', 0.5);
  if (spores) {
    // with time they float up from the cap, swaying, fading in and out, each on its own phase
    [[-0.7, -1.05, 0.05], [0.55, -1.2, 0.04], [0.15, -1.35, 0.035], [-0.3, -1.25, 0.03], [0.85, -0.85, 0.03]].forEach(([dx, dy, s], i) => {
      let px = x + dx * r;
      let py = y + dy * r;
      let a = 1;
      if (t) {
        const k = (t / 5 + i * 0.21) % 1;
        py += (0.25 - k * 0.5) * r;
        px += Math.sin(t * 0.9 + i * 2) * r * 0.08;
        a = Math.min(1, k * 4, (1 - k) * 4);
      }
      g.globalAlpha = a;
      halo(px, py, s * r * 3, '200,245,255', 0.6);
      dot(px, py, s * r, '#e6fbff');
      g.globalAlpha = 1;
    });
  }
  if (baby) capStem(x - r * 0.5, y + r * 0.86, x - r * 0.48, y + r * 0.58, r * 0.08, r * 0.06, -r * 0.03, lw * 0.8);
  if (baby) cap(x - r * 0.48, y + r * 0.59, r * 0.2, r * 0.17, -0.3, lw * 0.8, { scallops: 3, spots: [[0, -0.6, 0.16]], edge: '#6a5ad8', edge2: '#4b3fb0' });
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
// grows straight from the soil, no green stem: a tiny button, a bigger one, a young glowcap, then
// the ripe one
function glowcapPlant(x: number, b: number, s: number, ripe: boolean, k: number, t = 0) {
  if (ripe) {
    const r = s * 0.32;
    // both mushrooms sit a little right of the middle so the baby one stands in the soil
    glowcapIcon(x + r * 0.14, b - r * 0.86, r, true, t);
  } else if (k > 0.55) {
    // budding: a young glowcap, smaller, with no spores yet
    const r = s * 0.22;
    glowcapIcon(x + r * 0.14, b - r * 0.86, r, false, t);
  } else glowcapButton(x, b, s * Math.min(0.18, 0.1 + (k - 0.15) * 0.32));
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
// angle, length, width and sideways start (shares of the plant's size) of the leaves behind the
// stem, and of the two smaller ones in front of it, which cross over the stem's foot to hide it
const ORCHID_BACK: [number, number, number, number][] = [[-2.75, 0.34, 0.085, 0], [-0.35, 0.36, 0.09, 0], [-2.35, 0.26, 0.075, 0], [-0.75, 0.28, 0.08, 0]];
const ORCHID_FRONT: [number, number, number, number][] = [[-2.8, 0.25, 0.07, 0.05], [-0.36, 0.26, 0.072, -0.05]];
function orchidLeaves(x: number, b: number, s: number, set = ORCHID_BACK) {
  for (const [a, l, w, dx] of set) {
    g.save();
    g.translate(x + dx * s, b - s * 0.01);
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
// a side stalk, drawn as its outline (pass 0) or its fill (pass 1) so it can merge with the stem
function stalk(x: number, y: number, cx: number, cy: number, ex: number, ey: number, pass: number) {
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(cx, cy, ex, ey);
  g.lineCap = 'round';
  g.strokeStyle = pass ? '#6a3278' : INK;
  g.lineWidth = (pass ? 1.7 : 4) * L;
  g.stroke();
  g.lineCap = 'butt';
}
// A closed orchid bud on a stalk end at (x, y), pointing along `a` (0 is straight up): plump,
// deep violet at its base paling to pink at its tip, a seam where its petals will open, held in a
// small plum sepal.
function orchidBud(x: number, y: number, len: number, a: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const w = len * 0.36;
  for (const [pa, pl] of [[-2.15, 0.55], [2.15, 0.55], [-1.05, 0.68], [1.05, 0.68]]) {
    g.save();
    g.translate(0, -len * 0.14);
    g.rotate(pa);
    const l = len * pl;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-l * 0.55, -l * 0.3, -l * 0.42, -l * 0.95, 0, -l);
    g.bezierCurveTo(l * 0.42, -l * 0.95, l * 0.55, -l * 0.3, 0, 0);
    g.fillStyle = lin(0, 0, 0, -l, ['#3a1a78', '#b04fd8', '#ff9ad8']);
    g.fill();
    ink(0.9 * L);
    g.beginPath();
    g.arc(0, -l * 0.62, l * 0.07, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fill();
    g.restore();
  }
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-w * 1.5, -len * 0.25, -w * 1.1, -len * 0.85, 0, -len);
  g.bezierCurveTo(w * 1.1, -len * 0.85, w * 1.5, -len * 0.25, 0, 0);
  g.fillStyle = lin(0, 0, 0, -len, ['#3a1a78', '#8a3fd0', '#e6a6f0', '#ffd6f4']);
  g.fill();
  ink(1.2 * L);
  g.beginPath();
  g.moveTo(0, -len * 0.18);
  g.quadraticCurveTo(w * 0.5, -len * 0.55, 0, -len * 0.95);
  g.strokeStyle = 'rgba(40,10,70,0.45)';
  g.lineWidth = 0.9 * L;
  g.stroke();
  g.beginPath();
  g.ellipse(-w * 0.35, -len * 0.55, w * 0.2, len * 0.18, 0.2, 0, TAU);
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.fill();
  g.beginPath();
  g.moveTo(-w * 0.7, -len * 0.08);
  g.quadraticCurveTo(0, len * 0.12, w * 0.7, -len * 0.08);
  g.quadraticCurveTo(0, -len * 0.22, -w * 0.7, -len * 0.08);
  g.fillStyle = PLUM;
  g.fill();
  ink(0.9 * L);
  g.restore();
}
// the glossy leaves, then (once it has budded) a tapering plum stem rising in an S whose top bends
// in to the main bloom over the pot's middle, a soft highlight down one side, two
// smaller blooms on short stalks with small joints where they branch, and a few motes twinkling
function voidorchidPlant(x: number, b: number, s: number, ripe: boolean, budding: boolean, t: number) {
  orchidLeaves(x, b, s);
  if (!budding && !ripe) return;
  if (ripe) halo(x + s * 0.12, b - s * 0.58, s * 0.24, '150,90,230', 0.3);
  // The stem is a gentle backwards S in two curves meeting at `mid`: out to the left low down,
  // then right, then in to the main bloom, entering it exactly in the notch between its bottom
  // and bottom-right petals and heading for its heart.
  const bloom: Pt = [x, b - s * 0.6];
  const notch: Pt = [0.454, 0.891];
  const end: Pt = [bloom[0] + notch[0] * s * 0.05, bloom[1] + notch[1] * s * 0.05];
  const mid: Pt = [x + s * 0.03, b - s * 0.3];
  const lean: Pt = [0.45, -1];
  const segs: [Pt, Pt, Pt, Pt][] = [
    [[x, b - s * 0.03], [x - s * 0.11, b - s * 0.2], [mid[0] - lean[0] * s * 0.09, mid[1] - lean[1] * s * 0.09], mid],
    [mid, [mid[0] + lean[0] * s * 0.12, mid[1] + lean[1] * s * 0.12], [end[0] + notch[0] * s * 0.16, end[1] + notch[1] * s * 0.16], end],
  ];
  const at = (k: number): Pt => {
    const [p0, c1, c2, p3] = segs[k < 0.5 ? 0 : 1];
    const v = k < 0.5 ? k * 2 : (k - 0.5) * 2;
    const u = 1 - v;
    return [
      u * u * u * p0[0] + 3 * u * u * v * c1[0] + 3 * u * v * v * c2[0] + v * v * v * p3[0],
      u * u * u * p0[1] + 3 * u * u * v * c1[1] + 3 * u * v * v * c2[1] + v * v * v * p3[1],
    ];
  };
  // Side stalks and stem are one piece: all their outlines go down before any fill, so each stalk
  // grows out of the stem without a seam. Each stalk rises out of the stem, then arches over.
  const [bx, by] = at(0.3);
  const [fx, fy] = at(0.58);
  // each stalk leaves the stem sideways and curves up, so its flower or bud faces upward
  const lowEnd: Pt = [bx - s * 0.11, by - s * 0.05];
  const sideEnd: Pt = [fx + s * 0.14, fy - s * 0.06];
  const stalks = (pass: number) => {
    stalk(bx, by + s * 0.01, lowEnd[0] + s * 0.03, by + s * 0.01, lowEnd[0], lowEnd[1], pass);
    stalk(fx, fy + s * 0.01, sideEnd[0] - s * 0.04, fy + s * 0.01, sideEnd[0], sideEnd[1], pass);
  };
  stalks(0);
  const n = 24;
  for (const pass of [0, 1, 2]) {
    if (pass === 1) stalks(1);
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
        // round ends so the short pieces join without hairline gaps on the bends
        g.lineCap = 'round';
      }
      g.stroke();
      g.lineCap = 'butt';
    }
  }
  orchidLeaves(x, b, s, ORCHID_FRONT);
  // a small third bloom low on the left
  const lowBloom: Pt = [lowEnd[0] - s * 0.005, lowEnd[1] - s * 0.04];
  if (!ripe) orchidBud(lowEnd[0], lowEnd[1], s * 0.09, -0.35);
  if (ripe) {
    voidorchidIcon(lowBloom[0], lowBloom[1], s * 0.065, 1.2 * L, t + 2.6);
    voidorchidIcon(sideEnd[0] + s * 0.005, sideEnd[1] - s * 0.05, s * 0.08, 1.3 * L, t + 1.3);
    voidorchidIcon(bloom[0], bloom[1], s * 0.15, 1.8 * L, t);
    for (const [dx, dy, r2, ph] of [[-0.18, -0.55, 0.01, 0], [0.3, -0.7, 0.012, 1], [0.26, -0.42, 0.008, 2], [-0.08, -0.72, 0.009, 3]]) {
      sparkle(x + dx * s, b + dy * s, r2 * s * 2.2 * (0.6 + 0.4 * Math.sin(t * 2 + ph)), '#e6d6ff');
    }
  } else {
    // buds where the blooms will open: one hanging from each side stalk, and the biggest at the
    // stem's top, pointing on the way the stem was heading
    orchidBud(sideEnd[0], sideEnd[1], s * 0.1, 0.35);
    orchidBud(end[0], end[1], s * 0.13, Math.atan2(-notch[0], notch[1]));
  }
}

// ---------------------------------------------------------------- harvested crops
// Each icon is centred on (x, y) and about r across from the middle; `lw` is its outline.
const ICONS: Record<string, (x: number, y: number, r: number, t: number) => void> = {
  starbloom: (x, y, r, t) => starbloomIcon(x, y, r, Math.max(1.2, r * 0.056), t),
  emberfern: (x, y, r, t) => emberfernIcon(x, y, r, Math.max(1.3, r * 0.05), t),
  moonmelon: (x, y, r) => moonmelonIcon(x, y, r, Math.max(1.2, r * 0.07)),
  glowcap: (x, y, r, t) => glowcapIcon(x, y - r * 0.05, r * 0.95, r > 20, t, false),
  voidorchid: (x, y, r, t) => voidorchidIcon(x, y, r, Math.max(1.2, r * 0.056), t),
};

// Crops that move, and so need redrawing while they're on screen.
export const MOVING_CROPS = new Set(['starbloom', 'voidorchid', 'emberfern', 'glowcap']);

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
  // watered soil is dark and damp, thirsty soil pale and dry
  g.fillStyle = wet ? '#3a2418' : '#6b4a35';
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(x - w * 0.3, y + h * 0.25, w * 0.08, h * 0.55);
}

// A plot: the pot and, if planted, the plant at its growth stage (0 seedling .. 1 ripe). Younger
// plants are smaller, with buds from a little past halfway. Thirsty plants stand as usual but
// washed out: most of their colour drained and a little faded (THIRSTY), over pale, dry soil.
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
    const main = g;
    const W = main.canvas.width;
    const H = main.canvas.height;
    if (thirsty) {
      // the plant is drawn on its own layer first so only it gets drained, not the pot
      layer.width = W;
      layer.height = H;
      g = layer.getContext('2d')!;
      g.setTransform(main.getTransform());
      g.lineJoin = 'round';
      g.lineCap = 'round';
    }
    switch (id) {
      case 'emberfern': emberfernPlant(0, 0, size, ripe, t); break;
      case 'moonmelon': moonmelonPlant(0, 0, size, ripe, budding, [s * 0.21, s * 0.03]); break;
      case 'glowcap': glowcapPlant(0, 0, size, ripe, k, t); break;
      case 'voidorchid': voidorchidPlant(0, 0, size, ripe, budding, t); break;
      default: starbloomPlant(0, 0, size, ripe, budding, t);
    }
    if (thirsty) {
      const lg = g;
      lg.setTransform(1, 0, 0, 1, 0, 0);
      mask.width = W;
      mask.height = H;
      mask.getContext('2d')!.drawImage(layer, 0, 0);
      lg.globalCompositeOperation = 'saturation';
      lg.globalAlpha = THIRSTY.drain;
      lg.fillStyle = '#808080';
      lg.fillRect(0, 0, W, H);
      lg.globalAlpha = THIRSTY.fade;
      lg.globalCompositeOperation = 'source-atop';
      lg.fillStyle = THIRSTY.tint;
      lg.fillRect(0, 0, W, H);
      lg.globalAlpha = 1;
      lg.globalCompositeOperation = 'destination-in';
      lg.drawImage(mask, 0, 0);
      g = main;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(layer, 0, 0);
      g.restore();
    }
  }
  g.restore();
}
// how a thirsty plant looks: drain is how much colour is taken out (0 none, 1 grey), fade how
// strongly it is washed towards `tint`
const THIRSTY = { drain: 0.7, fade: 0.22, tint: '#efe6d2' };
const layer = document.createElement('canvas');
const mask = document.createElement('canvas');
