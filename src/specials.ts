// Art for the late game's special asteroids. Each one has its own silhouette and surface
// rather than an ordinary rock with something added on top.

import { AsteroidSprite, INK, blob, crater, lumpy, offscreen, rng, sparkle, speckle } from './sprites';

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
type Rand = () => number;

export type SpecialKind = 'golden' | 'ironclad' | 'ironclad-bare' | 'cluster' | 'fragment' | 'comet' | 'landmark';

interface Recipe {
  shape: Pt[];
  // painted before the outline, outside the rock (coronas, spires)
  behind?: (g: Ctx, r: Rand) => void;
  paint: (g: Ctx, r: Rand) => void;
  // painted after the shading, still clipped to the rock (holes, rim light)
  after?: (g: Ctx, r: Rand) => void;
  shade?: number;
}

export function makeSpecial(kind: SpecialKind, seed: number, R: number, boss: boolean, dpr: number, landmark = 0): AsteroidSprite {
  const r = rng(seed * 7 + 13);
  const recipe = kind === 'landmark' ? LANDMARK_ART[landmark % LANDMARK_ART.length](r, R) : ART[kind](r, R);
  const size = R * 3;
  const { c, g } = offscreen(size, size, dpr);
  g.translate(size / 2, size / 2);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const shape = recipe.shape;

  recipe.behind?.(g, r);
  blob(g, shape);
  g.lineWidth = boss ? 9 : 7;
  g.strokeStyle = INK;
  g.stroke();

  g.save();
  blob(g, shape);
  g.clip();
  recipe.paint(g, r);
  const k = recipe.shade ?? 1;
  if (k > 0) {
    const shade = g.createRadialGradient(R * 0.55, R * 0.6, R * 0.2, R * 0.2, R * 0.25, R * 1.35);
    shade.addColorStop(0, `rgba(20,10,40,${0.45 * k})`);
    shade.addColorStop(0.55, `rgba(20,10,40,${0.18 * k})`);
    shade.addColorStop(1, 'rgba(20,10,40,0)');
    g.fillStyle = shade;
    g.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);
  }
  recipe.after?.(g, r);
  g.restore();

  blob(g, shape);
  g.lineWidth = boss ? 5 : 4;
  g.strokeStyle = INK;
  g.stroke();

  return { canvas: c, body: c, front: null, size, radius: R, shape, cracks: cracksFor(r, R) };
}

function cracksFor(r: Rand, R: number): Pt[][] {
  const out: Pt[][] = [];
  for (let i = 0; i < 8; i++) {
    const a0 = r() * Math.PI * 2;
    let x = Math.cos(a0) * R * 0.15;
    let y = Math.sin(a0) * R * 0.15;
    let dir = a0;
    const path: Pt[] = [[x, y]];
    for (let k = 0; k < 5; k++) {
      dir += (r() - 0.5) * 1.1;
      const step = R * (0.12 + r() * 0.08);
      x += Math.cos(dir) * step;
      y += Math.sin(dir) * step;
      path.push([x, y]);
    }
    out.push(path);
  }
  return out;
}

// ---------------------------------------------------------------- shape helpers

// Points round a radius function, for silhouettes that aren't just lumpy.
function around(n: number, rad: (a: number) => number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const d = rad(a);
    pts.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  return pts;
}

// A polygon with extra points along each edge, so the smoothed outline keeps flat faces.
function facets(corners: Pt[], per = 4): Pt[] {
  const pts: Pt[] = [];
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % corners.length];
    for (let k = 0; k < per; k++) pts.push([p[0] + (q[0] - p[0]) * (k / per), p[1] + (q[1] - p[1]) * (k / per)]);
  });
  return pts;
}

// Spikes along the top of a rock: `n` points across the upper arc, each `h` tall.
function crownRad(R: number, n: number, h: number, sharp: number, wob: (a: number) => number) {
  return (a: number) => {
    let d = R * wob(a);
    const t = (a - Math.PI * 1.15) / (Math.PI * 0.7); // 0..1 across the top
    if (t > 0 && t < 1) d += R * h * Math.pow(Math.max(0, Math.cos(t * n * Math.PI * 2 - Math.PI * n) * 0.5 + 0.5), sharp) * Math.sin(t * Math.PI);
    return d;
  };
}

function fillBody(g: Ctx, R: number, stops: [number, string][], cx = -0.35, cy = -0.4) {
  const grad = g.createRadialGradient(R * cx, R * cy, R * 0.08, 0, 0, R * 1.25);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(-R * 1.6, -R * 1.6, R * 3.2, R * 3.2);
}

function glowLine(g: Ctx, pts: Pt[], color: string, glow: string, width: number, blur: number) {
  g.save();
  g.shadowColor = glow;
  g.shadowBlur = blur;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  g.restore();
}

// A wandering line from (x, y) heading `dir`.
function wander(r: Rand, x: number, y: number, dir: number, steps: number, step: number, turn: number): Pt[] {
  const pts: Pt[] = [[x, y]];
  for (let k = 0; k < steps; k++) {
    dir += (r() - 0.5) * turn;
    x += Math.cos(dir) * step;
    y += Math.sin(dir) * step;
    pts.push([x, y]);
  }
  return pts;
}

function highlight(g: Ctx, R: number, alpha: number) {
  g.fillStyle = `rgba(255,255,255,${alpha})`;
  g.beginPath();
  g.ellipse(-R * 0.4, -R * 0.48, R * 0.3, R * 0.12, -0.6, 0, Math.PI * 2);
  g.fill();
}

// ---------------------------------------------------------------- modifier and golden art

const ART: Record<Exclude<SpecialKind, 'landmark'>, (r: Rand, R: number) => Recipe> = {
  // Polished gold, folded like a real nugget, with flecks of white quartz.
  golden: (r, R) => ({
    shape: lumpy(r, R, 11, 0.3),
    paint: (g) => {
      fillBody(g, R, [[0, '#fff6c9'], [0.3, '#f4c440'], [0.7, '#c8891c'], [1, '#6e430b']]);
      for (let i = 0; i < 6; i++) {
        const a = r() * Math.PI * 2;
        const d = R * (0.2 + r() * 0.55);
        const len = R * (0.3 + r() * 0.3);
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        g.strokeStyle = 'rgba(110,64,10,0.35)';
        g.lineWidth = R * 0.05;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a + 1.4) * len * 0.6, y + Math.sin(a + 1.4) * len * 0.6, x + Math.cos(a + 1.9) * len, y + Math.sin(a + 1.9) * len);
        g.stroke();
        g.strokeStyle = 'rgba(255,244,190,0.45)';
        g.lineWidth = R * 0.018;
        g.beginPath();
        g.moveTo(x - R * 0.03, y - R * 0.03);
        g.quadraticCurveTo(x + Math.cos(a + 1.4) * len * 0.6 - R * 0.03, y + Math.sin(a + 1.4) * len * 0.6 - R * 0.03, x + Math.cos(a + 1.9) * len - R * 0.03, y + Math.sin(a + 1.9) * len - R * 0.03);
        g.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const a = r() * Math.PI * 2;
        const d = r() * R * 0.65;
        const pts = lumpy(r, R * (0.035 + r() * 0.03), 7, 0.4).map(([x, y]) => [x + Math.cos(a) * d, y + Math.sin(a) * d] as Pt);
        blob(g, pts);
        g.fillStyle = 'rgba(246,242,232,0.9)';
        g.fill();
        g.strokeStyle = 'rgba(110,64,10,0.6)';
        g.lineWidth = 1.2;
        g.stroke();
      }
    },
    after: (g) => {
      highlight(g, R, 0.55);
      for (let i = 0; i < 4; i++) sparkle(g, (r() - 0.5) * R * 1.2, (r() - 0.5) * R * 1.2, R * 0.045, '#ffffff');
    },
  }),

  // An iron shell of overlapping scales, laid like roof tiles.
  ironclad: (r, R) => ({
    shape: lumpy(r, R, 14, 0.07),
    paint: (g) => {
      fillBody(g, R, [[0, '#9aa6b3'], [0.5, '#56606c'], [1, '#262c34']]);
      const h = R * 0.34;
      const w = R * 0.42;
      for (let row = 4; row >= -4; row--) {
        const y = row * h * 0.62 - h * 0.4;
        const off = (row & 1) * w * 0.5;
        for (let x = -R * 1.3 + off; x < R * 1.3; x += w) {
          const top = g.createLinearGradient(0, y, 0, y + h);
          top.addColorStop(0, '#a8b3bf');
          top.addColorStop(0.6, '#6b7682');
          top.addColorStop(1, '#3a424c');
          g.beginPath();
          g.moveTo(x - w / 2, y);
          g.lineTo(x - w / 2, y + h - w / 2);
          g.arc(x, y + h - w / 2, w / 2, Math.PI, 0, true);
          g.lineTo(x + w / 2, y);
          g.fillStyle = top;
          g.fill();
          g.strokeStyle = 'rgba(29,20,51,0.8)';
          g.lineWidth = 2.2;
          g.stroke();
          g.strokeStyle = 'rgba(255,255,255,0.35)';
          g.lineWidth = 1.4;
          g.beginPath();
          g.arc(x, y + h - w / 2, w / 2 - 3, Math.PI * 0.85, Math.PI * 0.15, true);
          g.stroke();
        }
      }
      // scuffs where hits have glanced off
      g.strokeStyle = 'rgba(230,236,242,0.5)';
      g.lineWidth = 1.2;
      for (let i = 0; i < 9; i++) {
        const x = (r() - 0.5) * R * 1.5;
        const y = (r() - 0.5) * R * 1.5;
        const a = r() * Math.PI;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * R * 0.12, y + Math.sin(a) * R * 0.12);
        g.stroke();
      }
    },
    after: (g) => highlight(g, R, 0.3),
  }),

  // The rock under the shell: scorched dark stone, still hot along its seams.
  'ironclad-bare': (r, R) => ({
    shape: lumpy(r, R * 0.94, 14, 0.14),
    paint: (g) => {
      fillBody(g, R, [[0, '#6a5a5c'], [0.5, '#3c3134'], [1, '#1b1416']]);
      speckle(g, r, R, Math.floor(R * 1.6), 'rgba(255,200,170,0.18)', 'rgba(0,0,0,0.35)');
      for (let i = 0; i < 6; i++) {
        const a = r() * Math.PI * 2;
        const pts = wander(r, Math.cos(a) * R * 0.1, Math.sin(a) * R * 0.1, a, 5, R * 0.17, 0.9);
        glowLine(g, pts, INK, 'rgba(0,0,0,0)', 5, 0);
        glowLine(g, pts, '#ff9a3a', '#ff5a1a', 2.4, 10);
      }
      for (let i = 0; i < 3; i++) {
        const a = r() * Math.PI * 2;
        crater(g, Math.cos(a) * R * 0.45, Math.sin(a) * R * 0.45, R * (0.08 + r() * 0.08), '#2a2023', '#6a5a5c');
      }
    },
  }),

  // A clump of separate rocks held together by glowing seams.
  cluster: (r, R) => {
    const lumps: [number, number, number][] = [[R * 0.02, R * 0.04, R * 0.5]];
    const n = 5;
    const turn = r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.5;
      const d = R * (0.5 + r() * 0.1);
      lumps.push([Math.cos(a) * d, Math.sin(a) * d, R * (0.3 + r() * 0.14)]);
    }
    const shape = around(36, (a) => {
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      let best = R * 0.4;
      for (const [cx, cy, rr] of lumps) {
        const dot = dx * cx + dy * cy;
        const disc = rr * rr - (cx * cx + cy * cy - dot * dot);
        if (disc >= 0) best = Math.max(best, dot + Math.sqrt(disc));
      }
      return best * 0.98;
    });
    const tints = ['#8c9ba3', '#7a8992', '#96a29c', '#83908f', '#9198a6', '#7d8a98'];
    return {
      shape,
      paint: (g) => {
        const seam = g.createRadialGradient(0, 0, 0, 0, 0, R);
        seam.addColorStop(0, '#d9fbff');
        seam.addColorStop(0.5, '#6fe0f5');
        seam.addColorStop(1, '#1f7e9e');
        g.fillStyle = seam;
        g.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);
        // outer rocks first, the core rock last so it sits in front
        for (let i = lumps.length - 1; i >= 0; i--) {
          const [cx, cy, rr] = lumps[i];
          const pts = lumpy(r, rr * 0.93, 10, 0.18).map(([x, y]) => [x + cx, y + cy] as Pt);
          const body = g.createRadialGradient(cx - rr * 0.35, cy - rr * 0.4, rr * 0.1, cx, cy, rr * 1.1);
          body.addColorStop(0, '#d5dcde');
          body.addColorStop(0.45, tints[i % tints.length]);
          body.addColorStop(1, '#3f4a52');
          blob(g, pts);
          g.fillStyle = body;
          g.fill();
          g.save();
          g.clip();
          g.translate(cx, cy);
          speckle(g, r, rr, Math.floor(rr * 0.9), 'rgba(255,255,255,0.25)', 'rgba(20,20,40,0.3)');
          crater(g, (r() - 0.5) * rr * 0.6, (r() - 0.5) * rr * 0.6, rr * (0.14 + r() * 0.1), '#4b5760', '#c7d0d4');
          g.restore();
          blob(g, pts);
          g.strokeStyle = 'rgba(29,20,51,0.85)';
          g.lineWidth = 3;
          g.stroke();
        }
      },
      after: (g) => highlight(g, R, 0.22),
    };
  },

  // One rock of a broken cluster: a rough chunk with a fresh, glowing break across one side.
  fragment: (r, R) => {
    const corners: Pt[] = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.5;
      const d = R * (0.82 + r() * 0.2);
      corners.push([Math.cos(a) * d, Math.sin(a) * d]);
    }
    const cut = r() * Math.PI * 2;
    return {
      shape: facets(corners, 3),
      paint: (g) => {
        fillBody(g, R, [[0, '#d5dcde'], [0.45, '#87959c'], [1, '#3a454d']]);
        speckle(g, r, R, Math.floor(R * 1.4), 'rgba(255,255,255,0.25)', 'rgba(20,20,40,0.3)');
        crater(g, -R * 0.25, R * 0.2, R * 0.16, '#4b5760', '#c7d0d4');
        // the broken face
        g.save();
        g.rotate(cut);
        const face = g.createLinearGradient(R * 0.2, 0, R * 1.1, 0);
        face.addColorStop(0, '#2a8fb0');
        face.addColorStop(0.5, '#8cf0ff');
        face.addColorStop(1, '#e8fdff');
        g.beginPath();
        g.moveTo(R * 0.25, -R * 1.2);
        g.lineTo(R * 0.4, -R * 0.2);
        g.lineTo(R * 0.3, R * 0.35);
        g.lineTo(R * 0.42, R * 1.2);
        g.lineTo(R * 1.5, R * 1.2);
        g.lineTo(R * 1.5, -R * 1.2);
        g.closePath();
        g.fillStyle = face;
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.7)';
        g.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) {
          g.beginPath();
          g.moveTo(R * (0.5 + r() * 0.3), (r() - 0.5) * R * 1.4);
          g.lineTo(R * (0.8 + r() * 0.4), (r() - 0.5) * R * 1.4);
          g.stroke();
        }
        g.restore();
      },
    };
  },

  // A comet's nucleus: dark, dusty ice with frost on its sunlit side and venting jets.
  comet: (r, R) => ({
    shape: lumpy(r, R * 0.9, 13, 0.2).map(([x, y]) => [x * 1.08, y * 0.95] as Pt),
    paint: (g) => {
      fillBody(g, R, [[0, '#a9b9cc'], [0.45, '#55647a'], [1, '#1e2534']]);
      speckle(g, r, R, Math.floor(R * 2), 'rgba(230,240,255,0.3)', 'rgba(10,10,25,0.4)');
      for (let i = 0; i < 4; i++) {
        const a = Math.PI * 1.1 + r() * Math.PI * 0.8;
        const d = R * (0.2 + r() * 0.45);
        const pts = lumpy(r, R * (0.1 + r() * 0.08), 9, 0.3).map(([x, y]) => [x * 1.4 + Math.cos(a) * d, y * 0.7 + Math.sin(a) * d] as Pt);
        blob(g, pts);
        g.fillStyle = 'rgba(236,246,255,0.5)';
        g.fill();
      }
      for (let i = 0; i < 4; i++) {
        const a = r() * Math.PI * 2;
        crater(g, Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4, R * (0.07 + r() * 0.07), '#2a3243', '#8a9ab0');
      }
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI * 0.2 + (r() - 0.5) * 1.6;
        const x = Math.cos(a) * R * 0.55;
        const y = Math.sin(a) * R * 0.55;
        const vent = g.createRadialGradient(x, y, 0, x, y, R * 0.16);
        vent.addColorStop(0, 'rgba(230,252,255,0.95)');
        vent.addColorStop(1, 'rgba(140,230,255,0)');
        g.fillStyle = vent;
        g.beginPath();
        g.arc(x, y, R * 0.16, 0, Math.PI * 2);
        g.fill();
      }
    },
    after: (g) => highlight(g, R, 0.25),
  }),
};

// ---------------------------------------------------------------- landmark giants, in LANDMARKS order

const LANDMARK_ART: ((r: Rand, R: number) => Recipe)[] = [
  // Old Titan: weathered ochre stone, worn smooth and pitted by craters inside craters.
  (r, R) => ({
    shape: lumpy(r, R, 18, 0.16),
    paint: (g) => {
      fillBody(g, R, [[0, '#f2d6a2'], [0.45, '#b98a55'], [1, '#5a3c22']]);
      for (let i = 0; i < 7; i++) {
        const y = -R + (i + 0.5) * (R * 2) / 7;
        g.strokeStyle = i % 2 ? 'rgba(90,60,34,0.22)' : 'rgba(255,230,190,0.18)';
        g.lineWidth = R * 0.07;
        g.beginPath();
        g.moveTo(-R * 1.3, y);
        g.bezierCurveTo(-R * 0.4, y + (r() - 0.5) * R * 0.3, R * 0.4, y + (r() - 0.5) * R * 0.3, R * 1.3, y);
        g.stroke();
      }
      speckle(g, r, R, Math.floor(R * 2.4), 'rgba(255,236,200,0.3)', 'rgba(50,30,15,0.35)');
      crater(g, R * 0.12, R * 0.05, R * 0.38, '#8a6238', '#e6c48f');
      crater(g, R * 0.2, R * 0.12, R * 0.13, '#6e4c2b', '#e6c48f');
      for (let i = 0; i < 12; i++) {
        const a = r() * Math.PI * 2;
        const d = R * (0.35 + r() * 0.5);
        crater(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.05 + r() * 0.12), '#8a6238', '#e6c48f');
      }
    },
    after: (g) => highlight(g, R, 0.22),
  }),

  // Ashen Crown: pale ash stone ringed by tall broken spires, embers glowing in its cracks.
  (r, R) => {
    const wob = (a: number) => 0.82 + 0.05 * Math.sin(a * 6 + 2);
    return {
      shape: around(160, crownRad(R, 5, 0.5, 2.5, wob)),
      paint: (g) => {
        fillBody(g, R, [[0, '#f0e6e4'], [0.45, '#a59696'], [1, '#433a3e']]);
        const tops = g.createLinearGradient(0, -R * 1.35, 0, -R * 0.6);
        tops.addColorStop(0, 'rgba(255,200,215,0.55)');
        tops.addColorStop(1, 'rgba(255,200,215,0)');
        g.fillStyle = tops;
        g.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 0.9);
        speckle(g, r, R, Math.floor(R * 2.2), 'rgba(255,255,255,0.3)', 'rgba(40,30,35,0.35)');
        for (let i = 0; i < 7; i++) {
          const a = r() * Math.PI * 2;
          const pts = wander(r, Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2, a, 4, R * 0.15, 1);
          glowLine(g, pts, INK, 'rgba(0,0,0,0)', 4, 0);
          glowLine(g, pts, '#ffb3c8', '#ff6f9a', 2, 9);
        }
      },
      after: (g) => highlight(g, R, 0.25),
    };
  },

  // Starforge: dark indigo rock with a young star burning in its crater; its light shows
  // through the crater and runs out along gold veins.
  (r, R) => ({
    shape: lumpy(r, R, 15, 0.2),
    paint: (g) => {
      fillBody(g, R, [[0, '#6f68a8'], [0.5, '#2f2a5c'], [1, '#110f28']]);
      speckle(g, r, R, Math.floor(R * 1.8), 'rgba(255,230,150,0.3)', 'rgba(5,5,20,0.35)');
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + r() * 0.4;
        const pts = wander(r, Math.cos(a) * R * 0.36, Math.sin(a) * R * 0.36, a, 4, R * 0.15, 0.7);
        glowLine(g, pts, INK, 'rgba(0,0,0,0)', 4.5, 0);
        glowLine(g, pts, '#ffd86a', '#ffc93c', 2, 9);
      }
      for (let i = 0; i < 5; i++) {
        const a = r() * Math.PI * 2;
        crater(g, Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7, R * (0.05 + r() * 0.06), '#221e46', '#6f68a8');
      }
      const pit = lumpy(r, R * 0.36, 11, 0.12);
      blob(g, pit);
      const deep = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.38);
      deep.addColorStop(0, '#fffbe6');
      deep.addColorStop(0.18, '#ffe37a');
      deep.addColorStop(0.5, '#b8741c');
      deep.addColorStop(1, '#2a1a10');
      g.fillStyle = deep;
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 3.5;
      g.stroke();
      g.save();
      blob(g, pit);
      g.clip();
      g.strokeStyle = 'rgba(255,250,220,0.6)';
      g.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI + Math.PI / 8;
        g.beginPath();
        g.moveTo(-Math.cos(a) * R * 0.3, -Math.sin(a) * R * 0.3);
        g.lineTo(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3);
        g.stroke();
      }
      g.restore();
      g.strokeStyle = 'rgba(255,227,122,0.55)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, R * 0.33, Math.PI * 0.15, Math.PI * 0.85);
      g.stroke();
    },
    after: (g) => highlight(g, R, 0.2),
  }),

  // Eclipse: a black disc with a pale corona streaming out behind it and a thin edge of light.
  (r, R) => ({
    shape: around(40, () => R * 0.95),
    shade: 0,
    behind: (g) => {
      const corona = g.createRadialGradient(0, 0, R * 0.9, 0, 0, R * 1.45);
      corona.addColorStop(0, 'rgba(250,235,255,0.95)');
      corona.addColorStop(0.3, 'rgba(233,194,255,0.55)');
      corona.addColorStop(1, 'rgba(233,194,255,0)');
      g.fillStyle = corona;
      g.beginPath();
      g.arc(0, 0, R * 1.45, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(250,235,255,0.5)';
      g.lineCap = 'round';
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + r() * 0.2;
        const len = R * (1.15 + r() * 0.3);
        g.lineWidth = 1 + r() * 2;
        g.beginPath();
        g.moveTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95);
        g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        g.stroke();
      }
    },
    paint: (g) => {
      fillBody(g, R, [[0, '#2a2238'], [0.6, '#0e0a16'], [1, '#050308']], 0.2, 0.2);
    },
    after: (g) => {
      g.save();
      g.shadowColor = '#f3dcff';
      g.shadowBlur = 12;
      g.strokeStyle = '#fbf0ff';
      g.lineWidth = R * 0.06;
      g.beginPath();
      g.arc(0, 0, R * 0.93, Math.PI * 0.55, Math.PI * 1.15);
      g.stroke();
      g.restore();
    },
  }),

  // Eternus Crystal: a six-sided cut stone of white marble, its bevels inlaid with gold and
  // a light burning at its centre.
  (r, R) => {
    const corners: Pt[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      corners.push([Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02]);
    }
    const inner = corners.map(([x, y]) => [x * 0.52, y * 0.52] as Pt);
    return {
      shape: facets(corners, 5),
      shade: 0.6,
      paint: (g) => {
        fillBody(g, R, [[0, '#ffffff'], [0.5, '#e4e5ef'], [1, '#8c92aa']]);
        // bevels, each lit by how much it faces the light
        corners.forEach((p, i) => {
          const q = corners[(i + 1) % 6];
          const ip = inner[i];
          const iq = inner[(i + 1) % 6];
          const mx = (p[0] + q[0]) / 2;
          const my = (p[1] + q[1]) / 2;
          const lit = (-mx * 0.6 - my * 0.8) / R;
          g.beginPath();
          g.moveTo(p[0], p[1]);
          g.lineTo(q[0], q[1]);
          g.lineTo(iq[0], iq[1]);
          g.lineTo(ip[0], ip[1]);
          g.closePath();
          g.fillStyle = lit > 0 ? `rgba(255,255,255,${0.5 * lit})` : `rgba(70,74,110,${-0.35 * lit})`;
          g.fill();
        });
        g.strokeStyle = 'rgba(120,125,150,0.3)';
        g.lineWidth = 1.3;
        for (let i = 0; i < 6; i++) {
          const pts = wander(r, (r() - 0.5) * R * 1.6, (r() - 0.5) * R * 1.6, r() * Math.PI * 2, 6, R * 0.14, 0.8);
          g.beginPath();
          pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.stroke();
        }
        const inlay = (pts: Pt[], close: boolean) => {
          for (const [col, w] of [[INK, 4.5], ['#e9b949', 2.4], ['rgba(255,246,200,0.8)', 0.9]] as [string, number][]) {
            g.strokeStyle = col;
            g.lineWidth = w;
            g.beginPath();
            pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
            if (close) g.closePath();
            g.stroke();
          }
        };
        corners.forEach((p, i) => inlay([p, inner[i]], false));
        inlay(inner, true);
        const core = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.42);
        core.addColorStop(0, 'rgba(255,255,255,1)');
        core.addColorStop(0.25, 'rgba(255,246,206,0.95)');
        core.addColorStop(0.6, 'rgba(255,220,130,0.35)');
        core.addColorStop(1, 'rgba(255,220,130,0)');
        g.fillStyle = core;
        g.beginPath();
        g.arc(0, 0, R * 0.42, 0, Math.PI * 2);
        g.fill();
      },
      after: (g) => highlight(g, R, 0.35),
    };
  },
];

// Chip and dust colours (base, light, dark) when one of these is hit or breaks.
const LANDMARK_CHIPS: [string, string, string][] = [
  ['#b98a55', '#f2d6a2', '#5a3c22'], ['#a59696', '#ffb3c8', '#433a3e'], ['#2f2a5c', '#ffd86a', '#110f28'],
  ['#0e0a16', '#f3dcff', '#050308'], ['#e2e4ee', '#ffd45c', '#8c92aa'],
];
const CHIPS: Record<Exclude<SpecialKind, 'landmark'>, [string, string, string]> = {
  golden: ['#f4c440', '#fff6c9', '#c8891c'],
  ironclad: ['#6b7682', '#a8b3bf', '#3a424c'],
  'ironclad-bare': ['#3c3134', '#ff9a3a', '#1b1416'],
  cluster: ['#87959c', '#8cf0ff', '#3f4a52'],
  fragment: ['#87959c', '#8cf0ff', '#3f4a52'],
  comet: ['#55647a', '#eaf8ff', '#1e2534'],
};
export function specialChips(kind: SpecialKind, landmark = 0): { base: string; light: string; dark: string } {
  const [base, light, dark] = kind === 'landmark' ? LANDMARK_CHIPS[landmark % LANDMARK_CHIPS.length] : CHIPS[kind];
  return { base, light, dark };
}
