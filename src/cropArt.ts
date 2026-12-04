// Crop art for the greenhouse and the stations: each crop's harvested icon, and its plant
// growing in a pot from seedling to ripe. Drawn in the colony's inked cartoon style.
import { INK } from './sprites';

type Ctx = CanvasRenderingContext2D;

function radial(g: Ctx, x: number, y: number, r: number, light: string, mid: string, dark: string) {
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  gr.addColorStop(0, light);
  gr.addColorStop(0.55, mid);
  gr.addColorStop(1, dark);
  return gr;
}

function ink(g: Ctx, w = 2) {
  g.strokeStyle = INK;
  g.lineWidth = w;
  g.stroke();
}

function shine(g: Ctx, x: number, y: number, rx: number, ry: number) {
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.beginPath();
  g.ellipse(x, y, rx, ry, -0.5, 0, Math.PI * 2);
  g.fill();
}

// A leaf from (x, y) at angle ang: widest a third of the way out, with a curved vein. `droop`
// bends the tip towards the leaf's underside (flip mirrors which side that is).
function leafShape(g: Ctx, x: number, y: number, len: number, wid: number, ang: number, col: string, dark: string, droop = 0, flip = false) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  if (flip) g.scale(1, -1);
  const tipY = droop * len * 0.35;
  const lg = g.createLinearGradient(0, -wid, 0, wid);
  lg.addColorStop(0, col);
  lg.addColorStop(1, dark);
  g.fillStyle = lg;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.2, -wid * 1.25, len * 0.65, -wid * 1.05 + tipY * 0.5, len, tipY);
  g.bezierCurveTo(len * 0.62, wid * 0.95 + tipY * 0.6, len * 0.22, wid * 1.05, 0, 0);
  g.fill();
  ink(g, 1.4);
  g.strokeStyle = 'rgba(30,80,45,0.45)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(len * 0.06, 0);
  g.quadraticCurveTo(len * 0.55, tipY * 0.2, len * 0.85, tipY * 0.8);
  g.stroke();
  g.restore();
}

function star(g: Ctx, x: number, y: number, r: number, points = 5, inner = 0.5, rot = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i * Math.PI) / points;
    const rr = i % 2 ? r * inner : r;
    if (i) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

// ---------------------------------------------------------------- harvested crops (centred, radius ~r)
const ICONS: Record<string, (g: Ctx, x: number, y: number, r: number) => void> = {
  starbloom(g, x, y, r) {
    star(g, x, y, r, 5, 0.55);
    g.fillStyle = radial(g, x, y, r, '#ffe0f0', '#ff7ac6', '#c93c8a');
    g.fill();
    ink(g, r * 0.1);
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.arc(x, y, r * 0.28, 0, Math.PI * 2);
    g.fill();
    ink(g, r * 0.07);
    shine(g, x - r * 0.3, y - r * 0.45, r * 0.16, r * 0.08);
  },
  emberfern(g, x, y, r) {
    g.strokeStyle = '#8a3a1a';
    g.lineWidth = r * 0.12;
    g.beginPath();
    g.moveTo(x - r * 0.1, y + r * 0.95);
    g.quadraticCurveTo(x + r * 0.2, y, x - r * 0.15, y - r * 0.9);
    g.stroke();
    for (let i = 0; i < 4; i++) {
      const yy = y + r * 0.55 - i * r * 0.42;
      leafShape(g, x, yy, r * (0.85 - i * 0.12), r * 0.2, -0.55, '#ffb347', '#e0461a');
      leafShape(g, x, yy, r * (0.85 - i * 0.12), r * 0.2, Math.PI + 0.55, '#ffcf6b', '#e0461a');
    }
    g.fillStyle = 'rgba(255,230,120,0.9)';
    g.beginPath();
    g.arc(x - r * 0.15, y - r * 0.9, r * 0.12, 0, Math.PI * 2);
    g.fill();
  },
  // A round pale-blue melon: soft ribs that curve from the stem to the base, faint crater spots,
  // a dimple where the stem sits, and a short stem with a leaf.
  moonmelon(g, x, y, r) {
    const cy = y + r * 0.1;
    const rx = r * 0.95;
    const ry = r * 0.8;
    const top = cy - ry;
    const body = () => {
      g.beginPath();
      g.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
    };
    body();
    g.fillStyle = radial(g, x, y, r, '#f2fbff', '#a9d8f0', '#5f9ab3');
    g.fill();
    g.save();
    body();
    g.clip();
    // ribs: each runs from just under the stem to the base, bowing out with the melon's curve
    for (const k of [-0.62, 0, 0.62]) {
      const lean = k * rx * 1.2;
      g.beginPath();
      g.moveTo(x + k * rx * 0.08, top + ry * 0.12);
      g.bezierCurveTo(x + lean, cy - ry * 0.55, x + lean, cy + ry * 0.55, x + k * rx * 0.12, cy + ry * 0.98);
      g.strokeStyle = 'rgba(70,120,160,0.2)';
      g.lineWidth = r * 0.2;
      g.stroke();
      g.strokeStyle = 'rgba(60,105,145,0.4)';
      g.lineWidth = r * 0.04;
      g.stroke();
    }
    // faint crater spots
    for (const [dx, dy, s] of [[0.42, 0.25, 0.13], [-0.25, 0.48, 0.09], [0.12, -0.18, 0.07], [0.58, -0.22, 0.06]]) {
      g.beginPath();
      g.ellipse(x + dx * rx, cy + dy * ry, s * r, s * r * 0.8, 0, 0, Math.PI * 2);
      g.fillStyle = 'rgba(235,248,255,0.45)';
      g.fill();
      g.strokeStyle = 'rgba(80,130,170,0.35)';
      g.lineWidth = r * 0.025;
      g.stroke();
    }
    // shade under the stem
    g.beginPath();
    g.ellipse(x, top + ry * 0.08, rx * 0.22, ry * 0.1, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(60,105,145,0.35)';
    g.fill();
    g.restore();
    body();
    ink(g, r * 0.1);
    // stem with a small leaf
    const sx = x + r * 0.02;
    const sy = top + ry * 0.06;
    g.beginPath();
    g.moveTo(sx, sy);
    g.quadraticCurveTo(sx - r * 0.02, sy - r * 0.2, sx + r * 0.1, sy - r * 0.3);
    g.strokeStyle = INK;
    g.lineWidth = r * 0.17;
    g.lineCap = 'round';
    g.stroke();
    g.strokeStyle = '#6b8f3a';
    g.lineWidth = r * 0.09;
    g.stroke();
    g.beginPath();
    g.moveTo(sx + r * 0.02, sy - r * 0.12);
    g.quadraticCurveTo(sx - r * 0.25, sy - r * 0.35, sx - r * 0.5, sy - r * 0.18);
    g.quadraticCurveTo(sx - r * 0.25, sy - r * 0.02, sx + r * 0.02, sy - r * 0.12);
    g.fillStyle = '#7ed07a';
    g.fill();
    ink(g, r * 0.06);
    shine(g, x - r * 0.45, y - r * 0.25, r * 0.2, r * 0.11);
  },
  glowcap(g, x, y, r) {
    const glow = g.createRadialGradient(x, y - r * 0.2, 0, x, y - r * 0.2, r * 1.2);
    glow.addColorStop(0, 'rgba(127,227,255,0.45)');
    glow.addColorStop(1, 'rgba(127,227,255,0)');
    g.fillStyle = glow;
    g.fillRect(x - r * 1.2, y - r * 1.4, r * 2.4, r * 2.4);
    g.beginPath();
    g.roundRect(x - r * 0.22, y - r * 0.1, r * 0.44, r * 1, r * 0.18);
    g.fillStyle = '#f4f1ea';
    g.fill();
    ink(g, r * 0.09);
    g.beginPath();
    g.ellipse(x, y - r * 0.15, r * 0.95, r * 0.65, 0, Math.PI, Math.PI * 2);
    g.closePath();
    g.fillStyle = radial(g, x, y - r * 0.4, r, '#d8f8ff', '#5ae0ff', '#2a8fc0');
    g.fill();
    ink(g, r * 0.1);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [dx, dy, rr] of [[-0.45, -0.4, 0.13], [0.15, -0.58, 0.1], [0.5, -0.32, 0.09]]) {
      g.beginPath();
      g.arc(x + dx * r, y + dy * r, rr * r, 0, Math.PI * 2);
      g.fill();
    }
  },
  voidorchid(g, x, y, r) {
    const petal = (ang: number, len: number, w: number, a: string, b: string) => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(-w, -len * 0.3, -w * 0.8, -len, 0, -len);
      g.bezierCurveTo(w * 0.8, -len, w, -len * 0.3, 0, 0);
      const pg = g.createLinearGradient(0, 0, 0, -len);
      pg.addColorStop(0, b);
      pg.addColorStop(1, a);
      g.fillStyle = pg;
      g.fill();
      ink(g, r * 0.08);
      g.restore();
    };
    for (const a of [-2.2, 2.2, Math.PI]) petal(a, r * 0.9, r * 0.45, '#5b2a9e', '#2a1450');
    for (const a of [-0.8, 0.8]) petal(a, r * 0.95, r * 0.5, '#b36bff', '#4a2380');
    petal(0, r * 0.7, r * 0.35, '#e0b8ff', '#7a3fd0');
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.arc(x, y, r * 0.17, 0, Math.PI * 2);
    g.fill();
    ink(g, r * 0.06);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      g.arc(x + Math.cos(i * 1.7) * r * 0.55, y - r * 0.2 + Math.sin(i * 1.7) * r * 0.5, r * 0.04, 0, Math.PI * 2);
      g.fill();
    }
  },
};

export function drawCropIcon(g: Ctx, id: string, x: number, y: number, r: number) {
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  (ICONS[id] ?? ICONS.starbloom)(g, x, y, r);
  g.restore();
}

// A clay pot with soil, used for every plot. (x, y) is the middle of the pot's rim.
function pot(g: Ctx, x: number, y: number, w: number, wet: boolean) {
  const h = w * 0.62;
  g.beginPath();
  g.moveTo(x - w * 0.42, y);
  g.lineTo(x + w * 0.42, y);
  g.lineTo(x + w * 0.32, y + h);
  g.lineTo(x - w * 0.32, y + h);
  g.closePath();
  const pg = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  pg.addColorStop(0, '#e08a5a');
  pg.addColorStop(0.5, '#c96a4a');
  pg.addColorStop(1, '#8a4430');
  g.fillStyle = pg;
  g.fill();
  ink(g, 2.4);
  g.beginPath();
  g.roundRect(x - w * 0.5, y - w * 0.1, w, w * 0.16, 4);
  g.fillStyle = '#d97a52';
  g.fill();
  ink(g, 2.4);
  g.beginPath();
  g.ellipse(x, y - w * 0.04, w * 0.42, w * 0.06, 0, 0, Math.PI * 2);
  g.fillStyle = wet ? '#3a2418' : '#6b4a35';
  g.fill();
  if (wet) {
    g.fillStyle = 'rgba(160,220,255,0.55)';
    for (const dx of [-0.2, 0.15]) {
      g.beginPath();
      g.ellipse(x + dx * w, y - w * 0.04, w * 0.06, w * 0.02, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(x - w * 0.3, y + h * 0.25, w * 0.08, h * 0.55);
}

// A plot: the pot and, if planted, the plant at its growth stage (0 seedling .. 1 ripe).
// Thirsty plants droop a little. (x, y) is the bottom centre; s is the overall size.
export function drawPlot(g: Ctx, id: string | null, stage: number, thirsty: boolean, x: number, y: number, s: number) {
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const rim = y - s * 0.28;
  // the pot goes down first so each stem grows out of the middle of the soil, not from behind the rim
  pot(g, x, rim, s * 0.5, !!id && !thirsty);
  if (id) {
    const base = rim - s * 0.02;
    const k = Math.max(0.15, Math.min(1, stage));
    const droop = thirsty ? 0.35 : 0;
    const tall = s * (0.18 + k * 0.42);
    const stem = '#3f8f5a';
    g.strokeStyle = INK;
    g.lineWidth = 4.5;
    g.beginPath();
    g.moveTo(x, base);
    g.quadraticCurveTo(x + droop * s * 0.15, base - tall * 0.6, x + droop * s * 0.12, base - tall);
    g.stroke();
    g.strokeStyle = stem;
    g.lineWidth = 2.6;
    g.stroke();
    const leaves = 1 + Math.round(k * 3);
    for (let i = 0; i < leaves; i++) {
      const ly = base - tall * (0.22 + i * 0.2);
      const side = i % 2 ? 1 : -1;
      // lower leaves are bigger; tips droop more when the plant is thirsty
      const len = s * (0.15 + k * 0.08) * (1 - i * 0.1);
      leafShape(g, x + droop * s * 0.05, ly, len, s * 0.06, side > 0 ? -0.5 + droop : Math.PI + 0.5 - droop, '#8edc7c', '#3f9a52', 0.35 + droop, side < 0);
    }
    if (stage >= 1) drawCropIcon(g, id, x + droop * s * 0.12, base - tall - s * 0.1, s * 0.15);
    else if (k > 0.55) {
      // a bud in the crop's colour
      g.beginPath();
      g.arc(x + droop * s * 0.12, base - tall - s * 0.02, s * 0.045 * (k + 0.2), 0, Math.PI * 2);
      g.fillStyle = { starbloom: '#ff7ac6', emberfern: '#ffb347', moonmelon: '#a9d8f0', glowcap: '#5ae0ff', voidorchid: '#7a3fd0' }[id] ?? '#ff7ac6';
      g.fill();
      ink(g, 1.4);
    }
  }
  g.restore();
}
