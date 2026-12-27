// Procedural art. Every sprite is painted once to an offscreen canvas and reused.

export const INK = '#1d1433';

export function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];

// Gives a canvas's memory back at once. Phones cap the memory all canvases may use together and
// reclaim dropped ones slowly, so every asteroid image is freed as soon as nothing draws it.
export function freeCanvas(c: HTMLCanvasElement | null | undefined) {
  if (!c) return;
  c.width = 0;
  c.height = 0;
}

export function freeSprite(sp: AsteroidSprite | null | undefined) {
  if (!sp) return;
  freeCanvas(sp.canvas);
  freeCanvas(sp.body);
  freeCanvas(sp.front);
}

export function offscreen(w: number, h: number, scale: number) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * scale);
  c.height = Math.ceil(h * scale);
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  return { c, g };
}

// Smooth closed curve through points (midpoint quadratic).
export function blob(g: Ctx, pts: Pt[]) {
  const n = pts.length;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  g.beginPath();
  const start = mid(pts[n - 1], pts[0]);
  g.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % n]);
    g.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  g.closePath();
}

export function lumpy(r: () => number, radius: number, n: number, rough: number): Pt[] {
  const pts: Pt[] = [];
  const phase = r() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wobble = 1 - rough + r() * rough + Math.sin(a * 3 + phase) * rough * 0.25;
    pts.push([Math.cos(a) * radius * wobble, Math.sin(a) * radius * wobble]);
  }
  return pts;
}

export function speckle(g: Ctx, r: () => number, R: number, count: number, light: string, dark: string) {
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * R;
    g.fillStyle = r() < 0.5 ? light : dark;
    const s = 0.8 + r() * 2.2;
    g.beginPath();
    g.arc(Math.cos(a) * d, Math.sin(a) * d, s, 0, Math.PI * 2);
    g.fill();
  }
}

export function crater(g: Ctx, x: number, y: number, s: number, dark: string, light: string) {
  g.fillStyle = dark;
  g.beginPath();
  g.ellipse(x, y, s, s * 0.8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.ellipse(x - s * 0.15, y - s * 0.15, s * 0.75, s * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = light;
  g.lineWidth = Math.max(1.5, s * 0.18);
  g.beginPath();
  g.ellipse(x, y, s, s * 0.8, 0, 0.1 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  g.strokeStyle = 'rgba(29,20,51,0.55)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.ellipse(x, y, s, s * 0.8, 0, 0, Math.PI * 2);
  g.stroke();
}

export interface AsteroidSprite {
  canvas: HTMLCanvasElement; // the whole asteroid
  body: HTMLCanvasElement; // everything but the crystals in front of the rock
  front: HTMLCanvasElement | null; // those front crystals, drawn over hit flashes and cracks
  size: number; // drawn size in CSS px (square)
  radius: number;
  shape: Pt[];
  cracks: Pt[][];
  // a crystal rock's colours, and where each of its crystals sits (angle, base distance from the
  // middle, length, width), so the pieces it breaks into carry the crystals it really had
  crystalPal: Palette | null;
  crystals: { a: number; from: number; len: number; w: number }[];
}

export interface Palette { base: string; light: string; dark: string; deep: string; accent: string; glow?: string }

export const ASTEROID_PALETTES: Palette[] = [
  { base: '#a07a5c', light: '#d2a982', dark: '#6b4c38', deep: '#3e2a1f', accent: '#c9b08a' }, // rocky
  { base: '#9fdcf2', light: '#e8fbff', dark: '#5aa6c9', deep: '#2c6a8c', accent: '#ffffff' }, // icy
  { base: '#9aa4ae', light: '#e3e9ee', dark: '#5f6871', deep: '#343b42', accent: '#c4793b' }, // metallic
  { base: '#5b4880', light: '#8d77b8', dark: '#3a2c57', deep: '#221838', accent: '#d39bff', glow: '#c77dff' }, // crystal
  { base: '#4a3530', light: '#7a5a4c', dark: '#2c1d1a', deep: '#170e0c', accent: '#ffb33b', glow: '#ff7a1a' }, // molten
  { base: '#2e2b57', light: '#5753a3', dark: '#1a1838', deep: '#0d0c20', accent: '#8ef0ff', glow: '#7b6cff' }, // void
];

export function makeAsteroid(type: number, seed: number, radius: number, boss: boolean, dpr: number, tier = 0): AsteroidSprite {
  const r = rng(seed);
  const p = ASTEROID_PALETTES[type % ASTEROID_PALETTES.length];
  const R = radius;
  // room for the longest crystal tips (up to 1.65 radii out) and their outline
  const size = R * 3.8;
  const { c, g } = offscreen(size, size, dpr);
  g.translate(size / 2, size / 2);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  const shape = lumpy(r, R, 12 + Math.floor(r() * 5), type === 2 ? 0.12 : 0.26);

  // Crystal clusters sit partly behind the rock.
  const prisms: { a: number; len: number; w: number }[] = [];
  if (type === 3) {
    const n = 4 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) prisms.push({ a: -Math.PI * 0.95 + r() * Math.PI * 1.1, len: R * (0.5 + r() * 0.45), w: R * (0.13 + r() * 0.08) });
    for (const pr of prisms.slice(0, Math.ceil(n / 2))) drawPrism(g, pr.a, R * 0.7, pr.len, pr.w, p);
  }

  // Thick outer outline first (sits under the body so the body edge stays clean).
  blob(g, shape);
  g.lineWidth = boss ? 9 : 7;
  g.strokeStyle = INK;
  g.stroke();

  g.save();
  blob(g, shape);
  g.clip();

  const body = g.createRadialGradient(-R * 0.35, -R * 0.4, R * 0.1, 0, 0, R * 1.1);
  body.addColorStop(0, p.light);
  body.addColorStop(0.45, p.base);
  body.addColorStop(1, p.dark);
  g.fillStyle = body;
  g.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);

  switch (type % 6) {
    case 0: paintRocky(g, r, R, p); break;
    case 1: paintIcy(g, r, R, p); break;
    case 2: paintMetal(g, r, R, p); break;
    case 3: paintCrystalRock(g, r, R, p); break;
    case 4: paintMolten(g, r, R, p); break;
    default: paintVoid(g, r, R, p); break;
  }

  if (tier > 0) paintTier(g, rng(seed + 99), R, tier);

  // Shadow side and rim light give every type the same round, chunky volume.
  const shade = g.createRadialGradient(R * 0.55, R * 0.6, R * 0.2, R * 0.2, R * 0.25, R * 1.35);
  shade.addColorStop(0, 'rgba(20,10,40,0.45)');
  shade.addColorStop(0.55, 'rgba(20,10,40,0.18)');
  shade.addColorStop(1, 'rgba(20,10,40,0)');
  g.fillStyle = shade;
  g.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);

  g.save();
  g.translate(R * 0.08, R * 0.1);
  blob(g, shape);
  g.restore();
  g.lineWidth = R * 0.14;
  g.strokeStyle = 'rgba(20,10,40,0.28)';
  g.stroke();

  g.save();
  g.translate(-R * 0.05, -R * 0.06);
  g.beginPath();
  g.ellipse(-R * 0.35, -R * 0.42, R * 0.32, R * 0.14, -0.6, 0, Math.PI * 2);
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.fill();
  g.restore();

  blob(g, shape);
  g.lineWidth = boss ? 5 : 4;
  g.strokeStyle = INK;
  g.stroke();

  let front: HTMLCanvasElement | null = null;
  let whole = c;
  if (type === 3) {
    const f = offscreen(size, size, dpr);
    f.g.translate(size / 2, size / 2);
    f.g.lineJoin = 'round';
    f.g.lineCap = 'round';
    for (const pr of prisms.slice(Math.ceil(prisms.length / 2))) drawPrism(f.g, pr.a, R * 0.62, pr.len * 0.85, pr.w, p);
    front = f.c;
    whole = document.createElement('canvas');
    whole.width = c.width;
    whole.height = c.height;
    const w = whole.getContext('2d')!;
    w.drawImage(c, 0, 0);
    w.drawImage(front, 0, 0);
  }

  // Precomputed crack paths, revealed as the asteroid takes damage.
  const cracks: Pt[][] = [];
  for (let i = 0; i < 8; i++) {
    const path: Pt[] = [];
    const a0 = r() * Math.PI * 2;
    let x = Math.cos(a0) * R * 0.15;
    let y = Math.sin(a0) * R * 0.15;
    path.push([x, y]);
    let dir = a0;
    for (let k = 0; k < 5; k++) {
      dir += (r() - 0.5) * 1.1;
      const step = R * (0.12 + r() * 0.08);
      x += Math.cos(dir) * step;
      y += Math.sin(dir) * step;
      path.push([x, y]);
    }
    cracks.push(path);
  }

  const half = Math.ceil(prisms.length / 2);
  const crystals = prisms.map((pr, i) => (i < half ? { a: pr.a, from: R * 0.7, len: pr.len, w: pr.w } : { a: pr.a, from: R * 0.62, len: pr.len * 0.85, w: pr.w }));
  return { canvas: whole, body: c, front, size, radius: R, shape, cracks, crystalPal: type === 3 ? p : null, crystals };
}

function paintRocky(g: Ctx, r: () => number, R: number, p: Palette) {
  // sediment bands
  for (let i = 0; i < 5; i++) {
    const y = -R + (i + 0.5 + r() * 0.4) * (R * 2) / 5;
    g.strokeStyle = i % 2 ? 'rgba(62,42,31,0.25)' : 'rgba(210,169,130,0.25)';
    g.lineWidth = R * (0.06 + r() * 0.06);
    g.beginPath();
    g.moveTo(-R * 1.2, y);
    for (let x = -R * 1.2; x <= R * 1.2; x += R * 0.3) g.quadraticCurveTo(x + R * 0.15, y + (r() - 0.5) * R * 0.2, x + R * 0.3, y + (r() - 0.5) * R * 0.1);
    g.stroke();
  }
  speckle(g, r, R, Math.floor(R * 2.2), 'rgba(255,230,200,0.35)', 'rgba(40,25,15,0.35)');
  for (let i = 0; i < 5; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * R * 0.65;
    crater(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.1 + r() * 0.16), p.dark, p.light);
  }
  // pebbles
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * R * 0.85;
    const s = R * (0.03 + r() * 0.05);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    g.fillStyle = p.accent;
    g.strokeStyle = 'rgba(29,20,51,0.6)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(x, y, s * 1.3, s, r() * 3, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.arc(x - s * 0.4, y - s * 0.4, s * 0.35, 0, Math.PI * 2);
    g.fill();
  }
}

function paintIcy(g: Ctx, r: () => number, R: number, _p: Palette) {
  // facets: random lines through the body, each region tinted
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI;
    const off = (r() - 0.5) * R * 1.4;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(44,106,140,0.13)';
    g.beginPath();
    g.moveTo(nx * off - ny * R * 2, ny * off + nx * R * 2);
    g.lineTo(nx * off + ny * R * 2, ny * off - nx * R * 2);
    g.lineTo(nx * (off + R * 2) + ny * R * 2, ny * (off + R * 2) - nx * R * 2);
    g.lineTo(nx * (off + R * 2) - ny * R * 2, ny * (off + R * 2) + nx * R * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(nx * off - ny * R * 2, ny * off + nx * R * 2);
    g.lineTo(nx * off + ny * R * 2, ny * off - nx * R * 2);
    g.stroke();
  }
  // inner blue depth
  const depth = g.createRadialGradient(R * 0.1, R * 0.15, 0, R * 0.1, R * 0.15, R * 0.7);
  depth.addColorStop(0, 'rgba(70,150,210,0.35)');
  depth.addColorStop(1, 'rgba(70,150,210,0)');
  g.fillStyle = depth;
  g.fillRect(-R, -R, R * 2, R * 2);
  // trapped bubbles
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * R * 0.75;
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(Math.cos(a) * d, Math.sin(a) * d, 1 + r() * 3, 0, Math.PI * 2);
    g.stroke();
  }
  // snow cap
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(-R * 1.2, -R * 0.55);
  for (let x = -R * 1.2; x <= R * 1.2; x += R * 0.2) g.quadraticCurveTo(x + R * 0.1, -R * (0.42 + r() * 0.12), x + R * 0.2, -R * (0.5 + r() * 0.08));
  g.lineTo(R * 1.2, -R * 1.5);
  g.lineTo(-R * 1.2, -R * 1.5);
  g.closePath();
  g.globalAlpha = 0.85;
  g.fill();
  g.globalAlpha = 1;
  // sparkles
  for (let i = 0; i < 6; i++) sparkle(g, (r() - 0.5) * R * 1.3, (r() - 0.5) * R * 1.3, R * (0.05 + r() * 0.05), '#ffffff');
}

function paintMetal(g: Ctx, r: () => number, R: number, p: Palette) {
  // riveted plates
  const cols = 3;
  const rows = 3;
  const cw = (R * 2.2) / cols;
  const ch = (R * 2.2) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = -R * 1.1 + i * cw + (j % 2) * cw * 0.3;
      const y = -R * 1.1 + j * ch;
      const tint = r();
      g.fillStyle = tint < 0.33 ? 'rgba(255,255,255,0.12)' : tint < 0.66 ? 'rgba(0,0,0,0.1)' : 'rgba(120,140,160,0.12)';
      g.fillRect(x + 2, y + 2, cw - 4, ch - 4);
      g.strokeStyle = 'rgba(29,20,51,0.55)';
      g.lineWidth = 2;
      g.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x + 4, y + ch - 4);
      g.lineTo(x + 4, y + 4);
      g.lineTo(x + cw - 4, y + 4);
      g.stroke();
      for (const [rx, ry] of [[x + 8, y + 8], [x + cw - 8, y + 8], [x + 8, y + ch - 8], [x + cw - 8, y + ch - 8]] as Pt[]) {
        g.fillStyle = p.light;
        g.strokeStyle = 'rgba(29,20,51,0.7)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(rx, ry, 2.4, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }
  }
  // scratches
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    const x = (r() - 0.5) * R * 1.6;
    const y = (r() - 0.5) * R * 1.6;
    const a = r() * Math.PI;
    const l = R * (0.08 + r() * 0.2);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  // rust patches
  for (let i = 0; i < 3; i++) {
    const x = (r() - 0.5) * R * 1.2;
    const y = (r() - 0.3) * R * 1.2;
    const s = R * (0.1 + r() * 0.12);
    const rust = g.createRadialGradient(x, y, 0, x, y, s);
    rust.addColorStop(0, 'rgba(196,121,59,0.75)');
    rust.addColorStop(1, 'rgba(196,121,59,0)');
    g.fillStyle = rust;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }
  // specular streak
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = R * 0.1;
  g.beginPath();
  g.moveTo(-R * 0.9, R * 0.1);
  g.lineTo(R * 0.1, -R * 0.9);
  g.stroke();
}

function paintCrystalRock(g: Ctx, r: () => number, R: number, p: Palette) {
  speckle(g, r, R, Math.floor(R * 1.8), 'rgba(211,155,255,0.35)', 'rgba(10,5,25,0.35)');
  for (let i = 0; i < 4; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * R * 0.6;
    crater(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.08 + r() * 0.12), p.dark, p.light);
  }
  // glowing veins
  g.save();
  g.shadowColor = p.glow!;
  g.shadowBlur = 8;
  g.strokeStyle = p.accent;
  g.lineWidth = 2.2;
  for (let i = 0; i < 4; i++) {
    let x = (r() - 0.5) * R;
    let y = (r() - 0.5) * R;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (r() - 0.5) * R * 0.5;
      y += (r() - 0.5) * R * 0.5;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.restore();
  // small embedded gems
  for (let i = 0; i < 5; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * R * 0.7;
    gem(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.06 + r() * 0.05), p);
  }
}

function paintMolten(g: Ctx, r: () => number, R: number, p: Palette) {
  // glowing magma under a cracked crust
  const magma = g.createRadialGradient(0, 0, 0, 0, 0, R);
  magma.addColorStop(0, '#ffdf7a');
  magma.addColorStop(0.5, '#ff8a2a');
  magma.addColorStop(1, '#b8341a');
  g.fillStyle = magma;
  g.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);
  // crust plates as lumpy islands
  const plates = 9;
  for (let i = 0; i < plates; i++) {
    const a = (i / plates) * Math.PI * 2 + r() * 0.4;
    const d = R * (0.25 + r() * 0.6);
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    const pts = lumpy(r, R * (0.28 + r() * 0.15), 8, 0.35).map(([x, y]) => [x + cx, y + cy] as Pt);
    blob(g, pts);
    const crust = g.createLinearGradient(cx - R * 0.3, cy - R * 0.3, cx + R * 0.3, cy + R * 0.3);
    crust.addColorStop(0, p.light);
    crust.addColorStop(1, p.dark);
    g.fillStyle = crust;
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.7)';
    g.lineWidth = 2;
    g.stroke();
  }
  const centre = lumpy(r, R * 0.3, 8, 0.3);
  blob(g, centre);
  g.fillStyle = p.base;
  g.fill();
  g.strokeStyle = 'rgba(29,20,51,0.7)';
  g.lineWidth = 2;
  g.stroke();
  // embers
  for (let i = 0; i < 12; i++) {
    g.fillStyle = r() < 0.5 ? '#ffdf7a' : '#ff9a3a';
    g.beginPath();
    g.arc((r() - 0.5) * R * 1.6, (r() - 0.5) * R * 1.6, 1 + r() * 2, 0, Math.PI * 2);
    g.fill();
  }
}

function paintVoid(g: Ctx, r: () => number, R: number, p: Palette) {
  // a pocket of deep space inside the rock
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(220,230,255,${0.3 + r() * 0.6})`;
    g.beginPath();
    g.arc((r() - 0.5) * R * 1.8, (r() - 0.5) * R * 1.8, 0.6 + r() * 1.4, 0, Math.PI * 2);
    g.fill();
  }
  g.save();
  g.shadowColor = p.glow!;
  g.shadowBlur = 12;
  for (let k = 0; k < 2; k++) {
    g.strokeStyle = k ? p.accent : p.glow!;
    g.lineWidth = k ? 2 : 4;
    g.beginPath();
    const turns = 2.2;
    const rot = r() * Math.PI * 2;
    for (let t = 0; t <= 1; t += 0.02) {
      const a = rot + t * turns * Math.PI * 2;
      const d = t * R * 0.75;
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d * 0.85;
      t ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  g.restore();
  for (let i = 0; i < 4; i++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.4 + r() * 0.4);
    sparkle(g, Math.cos(a) * d, Math.sin(a) * d, R * 0.06, p.accent);
  }
}

export function drawPrism(g: Ctx, a: number, from: number, len: number, w: number, p: Palette) {
  g.save();
  g.rotate(a + Math.PI / 2);
  g.translate(0, -from);
  const tip = -len;
  g.lineJoin = 'round';
  // left facet
  g.beginPath();
  g.moveTo(-w, 0);
  g.lineTo(-w, tip + w);
  g.lineTo(0, tip);
  g.lineTo(0, w * 0.3);
  g.closePath();
  g.fillStyle = p.accent;
  g.fill();
  // right facet
  g.beginPath();
  g.moveTo(0, w * 0.3);
  g.lineTo(0, tip);
  g.lineTo(w, tip + w);
  g.lineTo(w, 0);
  g.closePath();
  g.fillStyle = p.glow!;
  g.fill();
  // highlight
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-w * 0.55, -w * 0.2);
  g.lineTo(-w * 0.55, tip + w * 1.3);
  g.stroke();
  // outline
  g.beginPath();
  g.moveTo(-w, 0);
  g.lineTo(-w, tip + w);
  g.lineTo(0, tip);
  g.lineTo(w, tip + w);
  g.lineTo(w, 0);
  g.strokeStyle = INK;
  g.lineWidth = 3.5;
  g.stroke();
  g.beginPath();
  g.moveTo(0, tip);
  g.lineTo(0, w * 0.3);
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}

function gem(g: Ctx, x: number, y: number, s: number, p: Palette) {
  g.beginPath();
  g.moveTo(x, y - s);
  g.lineTo(x + s * 0.8, y);
  g.lineTo(x, y + s);
  g.lineTo(x - s * 0.8, y);
  g.closePath();
  g.fillStyle = p.accent;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.beginPath();
  g.moveTo(x, y - s);
  g.lineTo(x - s * 0.8, y);
  g.lineTo(x, y);
  g.closePath();
  g.fill();
}

export function sparkle(g: Ctx, x: number, y: number, s: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - s * 2);
  g.quadraticCurveTo(x, y, x + s * 2, y);
  g.quadraticCurveTo(x, y, x, y + s * 2);
  g.quadraticCurveTo(x, y, x - s * 2, y);
  g.quadraticCurveTo(x, y, x, y - s * 2);
  g.fill();
}

// ---------------------------------------------------------------- background

// Static sky gradient; everything that moves is drawn on top by the renderer.

export function makeCloud(size: number, color: string, dpr: number): HTMLCanvasElement {
  const { c, g } = offscreen(size, size, Math.min(dpr, 1));
  const cg = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  cg.addColorStop(0, color);
  cg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = cg;
  g.fillRect(0, 0, size, size);
  return c;
}

// style: base, shadow side, lit side, rings, ring colour (each region has its own set)
export function makePlanet(R: number, style: [string, string, string, boolean, string?], dpr: number): { canvas: HTMLCanvasElement; size: number } {
  const [base, dark, light, rings, ring] = style;
  const size = R * 4.2;
  const { c, g } = offscreen(size, size, dpr);
  planet(g, size / 2, size / 2, R, base, dark, light, rings, ring ?? '#ffd98a');
  return { canvas: c, size };
}

// how far (radians) the front half of a planet's ring laps over the back half
const RING_LAP = 0.05;

function planet(g: Ctx, x: number, y: number, R: number, base: string, dark: string, light: string, rings: boolean, ring: string) {
  g.save();
  if (rings) {
    g.beginPath();
    g.ellipse(x, y, R * 1.9, R * 0.45, -0.35, Math.PI, Math.PI * 2);
    g.strokeStyle = INK;
    g.lineWidth = R * 0.22;
    g.stroke();
    g.strokeStyle = ring;
    g.lineWidth = R * 0.14;
    g.stroke();
  }
  const pg = g.createRadialGradient(x - R * 0.4, y - R * 0.4, R * 0.1, x, y, R);
  pg.addColorStop(0, light);
  pg.addColorStop(0.5, base);
  pg.addColorStop(1, dark);
  g.beginPath();
  g.arc(x, y, R, 0, Math.PI * 2);
  g.fillStyle = pg;
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = R * 0.12;
  for (let i = -2; i <= 2; i++) {
    g.beginPath();
    g.moveTo(x - R, y + i * R * 0.35);
    g.quadraticCurveTo(x, y + i * R * 0.35 + R * 0.12, x + R, y + i * R * 0.35);
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.arc(x, y, R, 0, Math.PI * 2);
  g.strokeStyle = INK;
  g.lineWidth = Math.max(3, R * 0.04);
  g.stroke();
  if (rings) {
    g.beginPath();
    g.ellipse(x, y, R * 1.9, R * 0.45, -0.35, 0, Math.PI);
    g.strokeStyle = INK;
    g.lineWidth = R * 0.22;
    g.stroke();
    // the colour runs a touch past both ends, over the line where the two halves meet
    g.beginPath();
    g.ellipse(x, y, R * 1.9, R * 0.45, -0.35, -RING_LAP, Math.PI + RING_LAP);
    g.strokeStyle = ring;
    g.lineWidth = R * 0.14;
    g.stroke();
  }
  g.restore();
}

// Rare, epic and legendary asteroids carry visible treasure in their rarity colour.
const TIER_ART = [
  null,
  { vein: '#4aa8ff', glow: '#7fc8ff', gems: ['#4aa8ff', '#9fd8ff'] },
  { vein: '#b36bff', glow: '#d3a6ff', gems: ['#b36bff', '#e0c2ff', '#8a4ae0'] },
  { vein: '#ffc93c', glow: '#ffe08a', gems: ['#ffc93c', '#fff3b0', '#ffb43c'] },
];

function paintTier(g: Ctx, r: () => number, R: number, tier: number) {
  const art = TIER_ART[tier];
  if (!art) return;
  g.save();
  g.shadowColor = art.glow;
  g.shadowBlur = 4 + tier * 4;
  for (let i = 0; i < 3 + tier * 2; i++) {
    let x = (r() - 0.5) * R * 1.2;
    let y = (r() - 0.5) * R * 1.2;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (r() - 0.5) * R * 0.45;
      y += (r() - 0.5) * R * 0.45;
      g.lineTo(x, y);
    }
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.stroke();
    g.strokeStyle = art.vein;
    g.lineWidth = 2.5;
    g.stroke();
  }
  g.restore();
  for (let i = 0; i < 2 + tier * 2; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * R * 0.68;
    if (tier === 3 && i % 2) nugget(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.06 + r() * 0.04));
    else bigGem(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.06 + r() * 0.03 + tier * 0.01), art.gems[i % art.gems.length]);
  }
  if (tier === 3) {
    const sheen = g.createLinearGradient(-R, -R, R, R);
    sheen.addColorStop(0, 'rgba(255,225,120,0.35)');
    sheen.addColorStop(0.5, 'rgba(255,201,60,0.12)');
    sheen.addColorStop(1, 'rgba(255,240,180,0.3)');
    g.fillStyle = sheen;
    g.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);
    // Eon Crystals grown into the rock: the reason legendary asteroids pay out crystals.
    for (let i = 0; i < 4; i++) {
      const a = r() * Math.PI * 2;
      const d = R * (0.2 + r() * 0.45);
      drawEonCrystal(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.14 + r() * 0.06), (r() - 0.5) * 1.2, true);
    }
  }
  for (let i = 0; i < tier * 3; i++) sparkle(g, (r() - 0.5) * R * 1.5, (r() - 0.5) * R * 1.5, R * 0.04, '#ffffff');
}

function nugget(g: Ctx, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x - s, y);
  g.lineTo(x - s * 0.3, y - s * 0.9);
  g.lineTo(x + s * 0.8, y - s * 0.5);
  g.lineTo(x + s, y + s * 0.4);
  g.lineTo(x, y + s * 0.9);
  g.closePath();
  g.fillStyle = '#ffc93c';
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.8;
  g.stroke();
  g.fillStyle = '#fff3b0';
  g.beginPath();
  g.arc(x - s * 0.25, y - s * 0.3, s * 0.3, 0, Math.PI * 2);
  g.fill();
}

function bigGem(g: Ctx, x: number, y: number, s: number, color: string) {
  g.beginPath();
  g.moveTo(x, y - s);
  g.lineTo(x + s * 0.85, y - s * 0.3);
  g.lineTo(x + s * 0.55, y + s);
  g.lineTo(x - s * 0.55, y + s);
  g.lineTo(x - s * 0.85, y - s * 0.3);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.beginPath();
  g.moveTo(x, y - s);
  g.lineTo(x - s * 0.85, y - s * 0.3);
  g.lineTo(x - s * 0.2, y - s * 0.1);
  g.closePath();
  g.fill();
}

// The Eon Crystal on canvas (the same double-pointed star-core crystal as the currency icon).
// (x, y) is its centre, s its half-height.
export function drawEonCrystal(g: Ctx, x: number, y: number, s: number, rot = 0, glow = true) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  if (glow) {
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, s * 1.5);
    halo.addColorStop(0, 'rgba(233,248,255,0.9)');
    halo.addColorStop(0.5, 'rgba(143,216,255,0.4)');
    halo.addColorStop(1, 'rgba(74,168,255,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(0, 0, s * 1.5, 0, Math.PI * 2);
    g.fill();
  }
  const w = s * 0.6;
  const mid = -s * 0.3;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, -s);
  g.lineTo(w, mid);
  g.lineTo(0, s);
  g.lineTo(-w, mid);
  g.closePath();
  const dark = g.createLinearGradient(0, -s, 0, s);
  dark.addColorStop(0, '#bfeaff');
  dark.addColorStop(0.55, '#6fc3ff');
  dark.addColorStop(1, '#3a8fe0');
  g.fillStyle = dark;
  g.fill();
  g.beginPath();
  g.moveTo(0, -s);
  g.lineTo(-w, mid);
  g.lineTo(0, s);
  g.lineTo(-w * 0.35, mid);
  g.closePath();
  const light = g.createLinearGradient(0, -s, 0, s);
  light.addColorStop(0, '#ffffff');
  light.addColorStop(1, '#9fdcff');
  g.fillStyle = light;
  g.fill();
  g.beginPath();
  g.moveTo(0, -s);
  g.lineTo(w, mid);
  g.lineTo(0, s);
  g.lineTo(-w, mid);
  g.closePath();
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1.5, s * 0.14);
  g.stroke();
  const core = g.createRadialGradient(0, mid * 0.6, 0, 0, mid * 0.6, s * 0.35);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, mid * 0.6, s * 0.35, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
