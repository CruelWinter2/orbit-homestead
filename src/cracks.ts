// Asteroid cracks. Each rock has its own set of fine jagged cracks, each starting near the
// middle and wandering outward with a splinter and a forked tip, opening one after another as
// damage grows. Hot or icy rocks show their
// core through the cracks (a glowing seam with a bright line down the middle, brighter as the
// rock weakens, light seeping round the rim near the end); plain rock shows dark splits with a
// lit lower lip instead. Every crack starts thin, swells, then narrows to a soft point (the
// growing end of one still spreading too), and none runs past the rock's edge.
//
// The network is worked out once per rock; the picture is painted again only when the damage
// moves up a step (STEPS of them), so a frame just draws one finished picture.
import { rng, type Palette } from './sprites';

type Pt = [number, number];

// the colours showing through: brightest middle, seam, outer glow
export type CrackGlow = [string, string, string];
export const CRACK_GLOW: Record<number, CrackGlow | null> = {
  0: null, // rocky: plain splits
  1: ['#ffffff', '#bff6ff', '#4fd2ff'], // icy
  2: ['#fffbe8', '#ffe08a', '#ff9a3c'], // metal, white hot
  3: ['#fff3ff', '#e2b6ff', '#b36bff'], // crystal
  4: ['#ffd9c2', '#ff7a3a', '#ff2a14'], // molten, red hot
  5: ['#f0ffff', '#8ef0ff', '#7b6cff'], // void
};
const INK = '#1d1430';
const STEPS = 12;
// cracks are drawn for a rock of this radius and scaled with it
const BASE_R = 90;
// bends in each stretch of a crack
const ZIGS = 2;

// `joined`: a splinter or tip fork, which starts at its parent crack's width instead of a point
interface Vein { pts: Pt[]; when: number; w: number; joined?: boolean }

export interface CrackSet { veins: Vein[]; radius: number }

function inside(shape: Pt[], k: number, x: number, y: number) {
  let hit = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [xi, yi] = [shape[i][0] * k, shape[i][1] * k];
    const [xj, yj] = [shape[j][0] * k, shape[j][1] * k];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// The cracks for one rock: its own crack lines (`lines`, from the rock's sprite: each starts
// near the middle and wanders outward), each stretch broken by a couple of uneven bends,
// with a short splinter off the side and a little fork at the tip, all stopped well inside
// the outline. They open one at a time as damage grows, the first at the first hit.
export function makeCracks(shape: Pt[], radius: number, seed: number, lines: Pt[][]): CrackSet {
  const r = rng(seed * 7 + 13);
  const s = radius / BASE_R;
  const veins: Vein[] = [];
  const onRock = (p: Pt) => inside(shape, 0.88, p[0], p[1]);
  lines.forEach((line, i) => {
    const pts: Pt[] = [line[0]];
    for (let k = 1; k < line.length; k++) {
      const [ax, ay] = line[k - 1], [bx, by] = line[k];
      const d = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / d, ny = (bx - ax) / d;
      // uneven bends, not a regular sawtooth: random spacing, side and depth, some barely there
      let t = 0;
      for (let j = 0; j < ZIGS; j++) {
        t += (1 - t) * (0.25 + r() * 0.35);
        const o = (r() < 0.5 ? -1 : 1) * (r() < 0.35 ? 0.4 : 1) * (0.8 + r() * 1.8) * s;
        pts.push([ax + (bx - ax) * t + nx * o, ay + (by - ay) * t + ny * o]);
      }
      pts.push([bx, by]);
    }
    let n = pts.length;
    for (let k = 1; k < pts.length; k++) if (!onRock(pts[k])) { n = k; break; }
    if (n < 3) return;
    const main = pts.slice(0, n);
    // too short to read as a crack once it narrows at both ends
    let len = 0;
    for (let k = 1; k < n; k++) len += Math.hypot(main[k][0] - main[k - 1][0], main[k][1] - main[k - 1][1]);
    if (len < radius * 0.3) return;
    const when = i / lines.length;
    const w = (2.1 + r() * 0.6) * s;
    veins.push({ pts: main, when, w });
    // a splinter leaving the crack at one of its kinks
    const at = 2 + Math.floor(r() * Math.max(1, n - 4));
    if (at < n - 1) {
      const p = main[at], q = main[at + 1];
      const a = Math.atan2(q[1] - p[1], q[0] - p[0]) + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.5);
      const L = radius * (0.14 + r() * 0.12);
      const sp: Pt[] = [p];
      for (let j = 1; j <= 3; j++) {
        const o = (r() - 0.5) * 3 * s;
        sp.push([p[0] + (Math.cos(a) * L * j) / 3 - Math.sin(a) * o, p[1] + (Math.sin(a) * L * j) / 3 + Math.cos(a) * o]);
      }
      if (sp.every(onRock)) veins.push({ pts: sp, when: when + 0.06, w: w * 0.6, joined: true });
    }
    // a little fork at the tip
    const e = main[n - 1], f = main[n - 2];
    const a = Math.atan2(e[1] - f[1], e[0] - f[0]);
    for (const side of [-1, 1]) {
      const b = a + side * 0.45;
      const tip: Pt = [e[0] + Math.cos(b) * radius * 0.12, e[1] + Math.sin(b) * radius * 0.12];
      if (onRock(tip)) veins.push({ pts: [f, e, tip], when: when + 0.08, w: w * 0.55, joined: true });
    }
  });
  return { veins, radius };
}

// width along a crack, as a share of its full width: swelling from a fine point where it
// starts, even through the middle, narrowing to a fine point over its last stretch
function taper(t: number) {
  if (t < 0.15) {
    const u = t / 0.15;
    return 0.15 + 0.85 * u * u * (3 - 2 * u);
  }
  if (t < 0.6) return 1;
  const d = (t - 0.6) / 0.4;
  return 1 - 0.85 * d * d * (3 - 2 * d);
}

// A crack's outline with a width at each point.
function ribbon(g: CanvasRenderingContext2D, pts: Pt[], widths: number[], dx = 0, dy = 0) {
  const L: Pt[] = [], R: Pt[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
    const ex = p1[0] - p0[0], ey = p1[1] - p0[1], d = Math.hypot(ex, ey) || 1;
    const h = widths[i] / 2;
    L.push([pts[i][0] - (ey / d) * h + dx, pts[i][1] + (ex / d) * h + dy]);
    R.push([pts[i][0] + (ey / d) * h + dx, pts[i][1] - (ex / d) * h + dy]);
  }
  g.beginPath();
  g.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < n; i++) g.lineTo(L[i][0], L[i][1]);
  // round both fine ends off
  const e = pts[n - 1];
  g.arc(e[0] + dx, e[1] + dy, widths[n - 1] / 2, Math.atan2(L[n - 1][1] - e[1] - dy, L[n - 1][0] - e[0] - dx), Math.atan2(R[n - 1][1] - e[1] - dy, R[n - 1][0] - e[0] - dx), true);
  for (let i = n - 1; i >= 1; i--) g.lineTo(R[i][0], R[i][1]);
  // and the start
  const b = pts[0];
  g.arc(b[0] + dx, b[1] + dy, widths[0] / 2, Math.atan2(R[0][1] - b[1] - dy, R[0][0] - b[0] - dx), Math.atan2(L[0][1] - b[1] - dy, L[0][0] - b[0] - dx), true);
  g.closePath();
}

// How far each crack has spread at `dmg`, with widths along the part showing.
function shown(set: CrackSet, dmg: number) {
  const out: { pts: Pt[]; widths: number[]; peak: number }[] = [];
  const open = 0.8 + dmg * 0.45;
  for (const v of set.veins) {
    const f = Math.min(1, (dmg - v.when) / 0.12);
    if (f <= 0) continue;
    const n = Math.max(2, Math.round(v.pts.length * f));
    // a splinter waits until enough of it shows to read as a line
    if (v.joined && n < 3) continue;
    const pts = v.pts.slice(0, n);
    // the part showing narrows to its own point, so a crack still spreading never ends blunt;
    // a splinter starts at its parent's width where they meet
    const widths = pts.map((_, i) => v.w * open * (v.joined ? Math.max(0.12, 1 - 0.88 * Math.pow(i / (n - 1), 1.4)) : taper(i / (n - 1))));
    out.push({ pts, widths, peak: Math.max(...widths) || 1 });
  }
  return out;
}

export interface CrackLayer { canvas: HTMLCanvasElement; set: CrackSet; step: number; dpr: number }

// Paints the cracks for `dmg` (0 to 1) into `layer` (made on first use), sized like the rock's
// sprite (`size` CSS px at `dpr`). Returns the layer, or null while there's nothing to show.
export function paintCracks(layer: CrackLayer | null, set: CrackSet, size: number, dpr: number, dmg: number, glow: CrackGlow | null, pal: Palette): CrackLayer | null {
  const step = Math.min(STEPS, Math.floor(dmg * STEPS));
  if (step <= 0) return null;
  if (layer && layer.set === set && layer.step === step && layer.dpr === dpr) return layer;
  const canvas = layer?.canvas ?? document.createElement('canvas');
  const px = Math.ceil(size * dpr);
  if (canvas.width !== px) canvas.width = canvas.height = px;
  const g = canvas.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, px, px);
  g.setTransform(dpr, 0, 0, dpr, (px) / 2, px / 2);
  const d = step / STEPS;
  const veins = shown(set, d);
  const s = set.radius / BASE_R;

  if (glow) {
    const [c0, c1, c2] = glow;
    const heat = 0.35 + d * 0.65;
    // light seeping round the rim near the end
    if (d > 0.8) {
      const rg = g.createRadialGradient(0, 0, set.radius * 0.55, 0, 0, set.radius * 1.05);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, c2);
      g.globalAlpha = Math.min(1, (d - 0.8) * 3.5);
      g.fillStyle = rg;
      g.fillRect(-set.radius * 1.5, -set.radius * 1.5, set.radius * 3, set.radius * 3);
      g.globalAlpha = 1;
    }
    // a soft glow round each seam, in two widening layers
    g.globalCompositeOperation = 'lighter';
    for (const [grow, alpha] of [[3, 0.1], [1.8, 0.2]] as const) {
      g.globalAlpha = alpha * heat;
      g.fillStyle = c2;
      for (const v of veins) {
        ribbon(g, v.pts, v.widths.map((w) => w * grow + 2.5 * s * (w / v.peak)));
        g.fill();
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    // ink edge, the seam, and its bright middle line
    g.fillStyle = INK;
    for (const v of veins) {
      ribbon(g, v.pts, v.widths.map((w) => w + (0.9 + (w / v.peak) * 1) * s));
      g.fill();
    }
    for (const v of veins) {
      const a = v.pts[0], b = v.pts[v.pts.length - 1];
      const gr = g.createLinearGradient(a[0], a[1], b[0], b[1]);
      gr.addColorStop(0, c1);
      gr.addColorStop(1, c2);
      g.fillStyle = gr;
      ribbon(g, v.pts, v.widths);
      g.fill();
    }
    g.globalAlpha = heat;
    g.fillStyle = c0;
    for (const v of veins) {
      ribbon(g, v.pts, v.widths.map((w) => w * 0.45));
      g.fill();
    }
    g.globalAlpha = 1;
    // a soft warm patch where each crack is widest, in the seam's own colour and see-through,
    // so it reads as the crack glowing brighter there rather than a ball on top of it
    if (d > 0.5) {
      const k = Math.min(1, (d - 0.5) * 2);
      g.globalCompositeOperation = 'lighter';
      for (const v of veins) {
        if (v.pts.length < 5) continue;
        const i = v.widths.indexOf(v.peak);
        const p = v.pts[i];
        const pr = (7 + d * 5) * s;
        const pg = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], pr);
        pg.addColorStop(0, c1);
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.28 * k;
        g.fillStyle = pg;
        g.beginPath();
        g.arc(p[0], p[1], pr, 0, Math.PI * 2);
        g.fill();
        // and the bright middle line runs a little brighter along that stretch
        const lo = Math.max(0, i - 2), hi = Math.min(v.pts.length, i + 3);
        if (hi - lo >= 2) {
          g.globalAlpha = 0.35 * k;
          g.fillStyle = c0;
          ribbon(g, v.pts.slice(lo, hi), v.widths.slice(lo, hi).map((w, j, all) => w * 0.7 * Math.sin(((j + 0.5) / all.length) * Math.PI)));
          g.fill();
        }
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  } else {
    // plain rock: ink edge, a lit lower lip, then the dark split
    g.fillStyle = INK;
    for (const v of veins) {
      ribbon(g, v.pts, v.widths.map((w) => w + (0.9 + (w / v.peak) * 1) * s));
      g.fill();
    }
    g.globalAlpha = 0.7;
    g.fillStyle = pal.light;
    for (const v of veins) {
      ribbon(g, v.pts, v.widths.map((w) => w * 0.85), 0.6 * s, 0.9 * s);
      g.fill();
    }
    g.globalAlpha = 1;
    const gr = g.createLinearGradient(-set.radius, -set.radius, set.radius, set.radius);
    gr.addColorStop(0, '#05030a');
    gr.addColorStop(1, pal.deep);
    for (const v of veins) {
      g.fillStyle = gr;
      ribbon(g, v.pts, v.widths.map((w) => w * 0.8));
      g.fill();
    }
  }
  const out = layer ?? { canvas, set, step, dpr };
  out.set = set;
  out.step = step;
  out.dpr = dpr;
  return out;
}
