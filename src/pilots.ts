// Pilot and colonist faces. Drawn in an 8-unit head space and scaled to any size, from the
// tiny face in the cockpit to the big portraits in the Skins menu.
import { INK } from './sprites';

type Ctx = CanvasRenderingContext2D;

function radial(g: Ctx, light: string, mid: string, dark: string, r = 8, ox = -2.5, oy = -3) {
  const gr = g.createRadialGradient(ox, oy, 0.5, 0, 0, r * 1.15);
  gr.addColorStop(0, light);
  gr.addColorStop(0.55, mid);
  gr.addColorStop(1, dark);
  return gr;
}

function stroke(g: Ctx, w = 1.6, color = INK) {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.stroke();
}

// Friendly cartoon eyes: a glossy dark oval with a big shine and a small one. The second
// colour argument is kept for callers but the eyes stay dark so faces never look uncanny.
function eye(g: Ctx, x: number, y: number, rx: number, ry: number, _iris: string, look = 0) {
  const w = rx * 0.78;
  const h = ry * 0.85;
  g.beginPath();
  g.ellipse(x + look, y, w, h, 0, 0, Math.PI * 2);
  const gr = g.createRadialGradient(x + look - w * 0.3, y - h * 0.3, 0.2, x + look, y, h);
  gr.addColorStop(0, '#4a3f6b');
  gr.addColorStop(1, INK);
  g.fillStyle = gr;
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(x + look - w * 0.3, y - h * 0.35, w * 0.38, h * 0.32, -0.3, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + look + w * 0.3, y + h * 0.35, w * 0.16, 0, Math.PI * 2);
  g.fill();
}

function blush(g: Ctx, x: number, y: number, color = 'rgba(255,110,140,0.45)') {
  g.fillStyle = color;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(x * s, y, 1.6, 1, 0, 0, Math.PI * 2);
    g.fill();
  }
}

function smile(g: Ctx, y: number, w = 2.6, open = false) {
  g.beginPath();
  if (open) {
    g.moveTo(-w, y);
    g.quadraticCurveTo(0, y + w * 1.3, w, y);
    g.closePath();
    g.fillStyle = '#5a1f33';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#ff7a8a';
    g.beginPath();
    g.ellipse(0, y + w * 0.9, w * 0.6, w * 0.4, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.beginPath();
    g.moveTo(-w, y);
    g.quadraticCurveTo(0, y + w * 1.3, w, y);
    g.closePath();
  } else g.arc(0, y - w * 0.6, w, 0.2 * Math.PI, 0.8 * Math.PI);
  stroke(g, 1.1);
}

function shine(g: Ctx, x: number, y: number, rx: number, ry: number, rot = -0.6, a = 0.45) {
  g.fillStyle = `rgba(255,255,255,${a})`;
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  g.fill();
}

type P = [number, number];

// A smooth closed outline through the points, for heads and features that aren't plain ovals.
function shape(g: Ctx, pts: P[], t = 1) {
  const n = pts.length;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    g.bezierCurveTo(
      p1[0] + ((p2[0] - p0[0]) * t) / 6, p1[1] + ((p2[1] - p0[1]) * t) / 6,
      p2[0] - ((p3[0] - p1[0]) * t) / 6, p2[1] - ((p3[1] - p1[1]) * t) / 6,
      p2[0], p2[1],
    );
  }
  g.closePath();
}

// Mirrors a half outline that runs from the top centre down the right side to the bottom centre.
function sym(half: P[]): P[] {
  return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y] as P)];
}

// A soft-edged patch of colour (`rgb` as "r,g,b"), for shading, cheeks and glows.
function soft(g: Ctx, x: number, y: number, rx: number, ry: number, rgb: string, a: number) {
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, `rgba(${rgb},${a})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// Shading for a small round part centred at (x, y): lit from the upper left.
function ball(g: Ctx, light: string, mid: string, dark: string, r: number, x: number, y: number) {
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.05, x, y, r);
  gr.addColorStop(0, light);
  gr.addColorStop(0.55, mid);
  gr.addColorStop(1, dark);
  return gr;
}

// A coloured line with an ink edge.
function cord(g: Ctx, w: number, color: string) {
  stroke(g, w + 1.1);
  stroke(g, w, color);
}

// The glossy dark eye with a glow of colour low in the iris, an upper lid, and lashes if wanted.
function orb(g: Ctx, x: number, y: number, rx: number, ry: number, tint: string, lash = false, look = 0) {
  const w = rx * 0.78;
  const h = ry * 0.85;
  eye(g, x, y, rx, ry, tint, look);
  g.save();
  g.beginPath();
  g.ellipse(x + look, y, w, h, 0, 0, Math.PI * 2);
  g.clip();
  g.globalAlpha = 0.5;
  g.fillStyle = tint;
  g.beginPath();
  g.ellipse(x + look, y + h * 1.05, w * 0.8, h * 0.5, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(x + look - w * 0.3, y - h * 0.35, w * 0.38, h * 0.32, -0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.beginPath();
  g.moveTo(x + look - w * 1.15, y - h * 0.25);
  g.quadraticCurveTo(x + look, y - h * 1.5, x + look + w * 1.15, y - h * 0.25);
  stroke(g, 0.55);
  if (lash) {
    const side = x < 0 ? -1 : 1;
    for (const k of [0.75, 1.15]) {
      g.beginPath();
      g.moveTo(x + look + side * w * k, y - h * (1.05 - k * 0.5));
      g.lineTo(x + look + side * w * (k + 0.45), y - h * (1.45 - k * 0.45));
      stroke(g, 0.45);
    }
  }
}

// A four-point sparkle.
function twinkle(g: Ctx, x: number, y: number, r: number, color = '#ffffff') {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
}

// A brass-rimmed goggle lens with a tinted glass and reflections.
function goggle(g: Ctx, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = ball(g, '#ffe9a8', '#d9a233', '#8a5a12', r, x, y);
  g.fill();
  stroke(g, 1);
  g.beginPath();
  g.arc(x, y, r * 0.68, 0, Math.PI * 2);
  const lens = g.createLinearGradient(x, y - r, x, y + r);
  lens.addColorStop(0, '#c9f1ff');
  lens.addColorStop(0.5, '#4aa8e0');
  lens.addColorStop(1, '#1f5f9c');
  g.fillStyle = lens;
  g.fill();
  stroke(g, 0.7);
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.moveTo(x - r, y - r * 0.1);
  g.lineTo(x - r * 0.1, y - r);
  g.lineTo(x + r * 0.3, y - r);
  g.lineTo(x - r, y + r * 0.35);
  g.fill();
  g.restore();
  g.fillStyle = 'rgba(29,20,51,0.55)';
  for (const a of [0.6, 2.2, 3.8, 5.4]) {
    g.beginPath();
    g.arc(x + Math.cos(a) * r * 0.84, y + Math.sin(a) * r * 0.84, r * 0.07, 0, Math.PI * 2);
    g.fill();
  }
}

export function drawPilot(g: Ctx, id: string, x: number, y: number, r: number) {
  g.save();
  g.translate(x, y);
  g.scale(r / 8, r / 8);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  (FACES[id] ?? FACES.zib)(g);
  g.restore();
}

const FACES: Record<string, (g: Ctx) => void> = {
  // Zib: a cheerful green alien (drawn by zibFace below).
  zib(g) {
    zibFace(g);
  },

  // Pip-9: a repair robot. A chamfered head casing with panel seams, ear dials, a bezelled
  // screen showing its face, a chin grille and a sprung antenna with a warning light.
  pip(g) {
    g.beginPath();
    g.moveTo(0, -8.2);
    g.lineTo(0, -11.8);
    cord(g, 0.9, '#9aa4b5');
    g.strokeStyle = INK;
    g.lineWidth = 0.45;
    for (const y of [-9.2, -10, -10.8]) {
      g.beginPath();
      g.moveTo(-0.9, y + 0.25);
      g.lineTo(0.9, y - 0.25);
      g.stroke();
    }
    g.save();
    g.shadowColor = '#ff6b6b';
    g.shadowBlur = 4;
    g.beginPath();
    g.arc(0, -13.2, 1.8, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#ffd0d0', '#ff6b6b', '#c23a3a', 1.8, 0, -13.2);
    g.fill();
    g.restore();
    stroke(g, 0.9);
    shine(g, -0.6, -13.8, 0.6, 0.35, -0.5, 0.9);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.roundRect(s * 9.4 - 1.9, -4.2, 3.8, 7.4, 1.4);
      g.fillStyle = ball(g, '#d5dbe3', '#8d98a7', '#55606d', 4, s * 9.4, -0.5);
      g.fill();
      stroke(g, 1.2);
      g.beginPath();
      g.arc(s * 9.5, -0.5, 1.1, 0, Math.PI * 2);
      g.fillStyle = '#ff9f43';
      g.fill();
      stroke(g, 0.6);
    }
    const casing = () => {
      g.beginPath();
      g.moveTo(-5.6, -8.4);
      g.lineTo(5.6, -8.4);
      g.quadraticCurveTo(8.8, -8.2, 8.8, -5);
      g.lineTo(8.8, 3.8);
      g.quadraticCurveTo(8.6, 7.6, 4.8, 7.8);
      g.lineTo(-4.8, 7.8);
      g.quadraticCurveTo(-8.6, 7.6, -8.8, 3.8);
      g.lineTo(-8.8, -5);
      g.quadraticCurveTo(-8.8, -8.2, -5.6, -8.4);
      g.closePath();
    };
    casing();
    const body = g.createLinearGradient(-8, -8, 8, 8);
    body.addColorStop(0, '#f1f5f9');
    body.addColorStop(0.5, '#b9c4d0');
    body.addColorStop(1, '#75828f');
    g.fillStyle = body;
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = 'rgba(29,20,51,0.14)';
    g.fillRect(-9, -9, 18, 2.6);
    g.fillRect(-9, 5, 18, 4);
    g.strokeStyle = 'rgba(29,20,51,0.4)';
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(-9, -6.4); g.lineTo(9, -6.4);
    g.moveTo(-9, 5); g.lineTo(9, 5);
    g.moveTo(-7.6, -6.4); g.lineTo(-7.6, 5);
    g.moveTo(7.6, -6.4); g.lineTo(7.6, 5);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(-8.3, -6, 0.5, 10.6);
    g.restore();
    casing();
    stroke(g, 1.7);
    // bezel and screen
    g.beginPath();
    g.roundRect(-6.8, -5.5, 13.6, 9.6, 2.8);
    g.fillStyle = '#3a4456';
    g.fill();
    stroke(g, 1.1);
    const screen = () => {
      g.beginPath();
      g.roundRect(-6, -4.7, 12, 8, 2.2);
    };
    screen();
    g.fillStyle = radial(g, '#2c4560', '#182536', '#0c121c', 7, 0, -1);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(90,224,255,0.12)';
    g.lineWidth = 0.4;
    for (let yy = -4.4; yy < 3.4; yy += 0.9) {
      g.beginPath();
      g.moveTo(-6, yy);
      g.lineTo(6, yy);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.1)';
    g.beginPath();
    g.moveTo(-6, -1);
    g.lineTo(-1.5, -4.7);
    g.lineTo(1, -4.7);
    g.lineTo(-6, 1);
    g.fill();
    g.restore();
    g.save();
    g.shadowColor = '#5ae0ff';
    g.shadowBlur = 3;
    for (const s of [-1, 1]) {
      g.fillStyle = '#5ae0ff';
      g.beginPath();
      g.roundRect(s * 2.7 - 1.25, -3.2, 2.5, 3.2, 1.05);
      g.fill();
      g.fillStyle = '#d6f8ff';
      g.beginPath();
      g.roundRect(s * 2.7 - 0.75, -2.8, 0.9, 1.1, 0.4);
      g.fill();
    }
    g.beginPath();
    g.moveTo(-1.9, 1.2);
    g.quadraticCurveTo(0, 2.7, 1.9, 1.2);
    g.strokeStyle = '#5ae0ff';
    g.lineWidth = 0.8;
    g.stroke();
    g.restore();
    g.fillStyle = 'rgba(255,122,176,0.65)';
    for (const s of [-1, 1]) g.fillRect(s * 4.6 - 0.5, 0.4, 1, 0.7);
    // bolts with a slot
    for (const [rx, ry] of [[-7.4, -7.3], [7.4, -7.3], [-7.4, 6.4], [7.4, 6.4]]) {
      g.beginPath();
      g.arc(rx, ry, 0.75, 0, Math.PI * 2);
      g.fillStyle = '#e6ecf2';
      g.fill();
      stroke(g, 0.45);
      g.beginPath();
      g.moveTo(rx - 0.4, ry + 0.3);
      g.lineTo(rx + 0.4, ry - 0.3);
      stroke(g, 0.35);
    }
    // chin grille and a power light
    g.beginPath();
    g.roundRect(-3.2, 5.5, 4.4, 1.7, 0.6);
    g.fillStyle = '#2b3442';
    g.fill();
    stroke(g, 0.5);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 0.3;
    for (const x of [-2.3, -1.4, -0.5, 0.4]) {
      g.beginPath();
      g.moveTo(x, 5.8);
      g.lineTo(x, 6.9);
      g.stroke();
    }
    g.beginPath();
    g.arc(2.6, 6.3, 0.7, 0, Math.PI * 2);
    g.fillStyle = '#ffc93c';
    g.fill();
    stroke(g, 0.45);
    shine(g, -4.6, -7.4, 2.4, 0.5, 0, 0.7);
  },

  // Mason: a grizzled captain. Square jaw, a trimmed grey beard drawn in strands, a full
  // mustache, heavy brows, crow's feet, a stitched cheek scar and a peaked cap with gold
  // braid and a star badge.
  mason(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 8.5, 0.9, 1.6, 2.4, s * 0.1, 0, Math.PI * 2);
      g.fillStyle = '#e8a985';
      g.fill();
      stroke(g, 1.2);
      g.beginPath();
      g.moveTo(s * 8.9, -0.4);
      g.quadraticCurveTo(s * 8, 0.8, s * 8.8, 2);
      stroke(g, 0.45, 'rgba(120,60,40,0.7)');
    }
    const face = () => shape(g, sym([[0, -8], [5.2, -7.4], [8.2, -3.6], [8.4, 1.6], [7.2, 5.8], [4, 8.9], [0, 9.7]]));
    face();
    g.fillStyle = radial(g, '#ffe3c9', '#f2c19a', '#c58a62', 9.5);
    g.fill();
    g.save();
    g.clip();
    soft(g, 8, 2, 3, 7, '150,90,60', 0.35);
    // sideburns and beard hugging the jaw
    g.beginPath();
    g.moveTo(-9.4, -2.6);
    g.lineTo(-7.4, -2.6);
    g.quadraticCurveTo(-7.2, 3.8, -3.9, 6.7);
    g.quadraticCurveTo(0, 8, 3.9, 6.7);
    g.quadraticCurveTo(7.2, 3.8, 7.4, -2.6);
    g.lineTo(9.4, -2.6);
    g.lineTo(9.4, 11);
    g.lineTo(-9.4, 11);
    g.closePath();
    g.fillStyle = radial(g, '#c2b9b2', '#978c85', '#665d58', 9, 0, 4);
    g.fill();
    // beard strands, light and dark
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.06 + (i / 25) * 0.88);
      const r0 = 7.2 + (i % 3) * 0.5;
      const x0 = Math.cos(a) * r0;
      const y0 = 0.6 + Math.sin(a) * (r0 + 0.6);
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 * 1.02, y0 + 0.9, x0 * 0.98 + (i % 2 ? 0.3 : -0.3), y0 + 1.7);
      stroke(g, 0.35, i % 2 ? 'rgba(240,235,230,0.7)' : 'rgba(70,62,60,0.6)');
    }
    g.restore();
    face();
    stroke(g, 1.6);
    g.beginPath();
    g.moveTo(-7.4, -2.6);
    g.quadraticCurveTo(-7.2, 3.8, -3.9, 6.7);
    g.quadraticCurveTo(0, 8, 3.9, 6.7);
    g.quadraticCurveTo(7.2, 3.8, 7.4, -2.6);
    stroke(g, 0.7, 'rgba(70,58,54,0.75)');
    // smile under the mustache
    g.beginPath();
    g.moveTo(-1.9, 5.1);
    g.quadraticCurveTo(0, 6.2, 1.9, 5.1);
    stroke(g, 0.8);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, 3);
      g.quadraticCurveTo(s * 2.4, 2.1, s * 4, 3.9);
      g.quadraticCurveTo(s * 4.3, 4.6, s * 3.6, 4.6);
      g.quadraticCurveTo(s * 1.8, 4.7, 0, 4);
      g.closePath();
      g.fillStyle = '#8f847e';
      g.fill();
      stroke(g, 0.7);
      for (const k of [1.2, 2.2, 3.1]) {
        g.beginPath();
        g.moveTo(s * k, 2.9 + k * 0.12);
        g.lineTo(s * (k + 0.3), 4.3);
        stroke(g, 0.3, 'rgba(240,235,230,0.65)');
      }
    }
    // nose with a shaded side
    g.beginPath();
    g.moveTo(-0.5, -1.4);
    g.quadraticCurveTo(-1.9, 1.2, -1.5, 2);
    g.quadraticCurveTo(0, 3.1, 1.5, 2);
    g.quadraticCurveTo(1.9, 1.2, 0.5, -1.4);
    g.fillStyle = '#eaa580';
    g.fill();
    stroke(g, 0.7);
    soft(g, 0.9, 1.4, 1.1, 1.2, '150,80,60', 0.4);
    shine(g, -0.5, 0.9, 0.4, 0.6, 0, 0.5);
    orb(g, -3.2, -1.2, 1.6, 1.6, '#7fb0e8');
    orb(g, 3.2, -1.2, 1.6, 1.6, '#7fb0e8');
    for (const s of [-1, 1]) {
      // bags and crow's feet
      g.beginPath();
      g.moveTo(s * 2, 0.5);
      g.quadraticCurveTo(s * 3.2, 1.1, s * 4.4, 0.4);
      stroke(g, 0.35, 'rgba(120,70,50,0.6)');
      for (const dy of [-0.5, 0.3]) {
        g.beginPath();
        g.moveTo(s * 5, -1.2 + dy * 0.6);
        g.lineTo(s * 5.9, -1.5 + dy * 1.6);
        stroke(g, 0.3, 'rgba(120,70,50,0.6)');
      }
      // bushy brow
      g.beginPath();
      g.moveTo(s * 1.2, -3.2);
      g.quadraticCurveTo(s * 3, -4.9, s * 5.3, -3.9);
      g.lineTo(s * 5.5, -3.3);
      g.lineTo(s * 4.7, -3.2);
      g.quadraticCurveTo(s * 3, -3.7, s * 1.3, -2.5);
      g.closePath();
      g.fillStyle = '#938f9e';
      g.fill();
      stroke(g, 0.6);
    }
    // scar with stitches
    g.beginPath();
    g.moveTo(5, -0.2);
    g.lineTo(6.3, 2.6);
    stroke(g, 0.6, 'rgba(160,70,60,0.8)');
    for (const k of [0.25, 0.55, 0.85]) {
      g.beginPath();
      g.moveTo(5 + 1.3 * k - 0.45, -0.2 + 2.8 * k + 0.2);
      g.lineTo(5 + 1.3 * k + 0.45, -0.2 + 2.8 * k - 0.2);
      stroke(g, 0.3, 'rgba(120,50,45,0.8)');
    }
    // cap: crown, braided band, glossy peak and a star badge
    g.beginPath();
    g.moveTo(-9.2, -4.2);
    g.bezierCurveTo(-11, -10.4, -5, -11.8, 0, -11.8);
    g.bezierCurveTo(5, -11.8, 11, -10.4, 9.2, -4.2);
    g.closePath();
    g.fillStyle = radial(g, '#5265ad', '#2a3a6b', '#141d44', 11, -3, -10.5);
    g.fill();
    stroke(g, 1.5);
    g.beginPath();
    g.moveTo(-9.4, -8.2);
    g.quadraticCurveTo(0, -10, 9.4, -8.2);
    stroke(g, 0.4, 'rgba(255,255,255,0.22)');
    g.beginPath();
    g.roundRect(-9.3, -6.1, 18.6, 2.5, 1);
    g.fillStyle = '#141d44';
    g.fill();
    stroke(g, 1.1);
    g.fillStyle = '#ffc93c';
    for (let x = -8; x <= 8; x += 1.6) {
      if (Math.abs(x) < 2.4) continue;
      g.beginPath();
      g.ellipse(x, -4.85, 0.55, 0.32, 0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.moveTo(-8.6, -4);
    g.quadraticCurveTo(0, -1.2, 8.6, -4);
    g.quadraticCurveTo(0, -3, -8.6, -4);
    g.fillStyle = '#0d1232';
    g.fill();
    stroke(g, 1);
    g.beginPath();
    g.moveTo(-5.5, -3.3);
    g.quadraticCurveTo(-2, -2.5, 1, -2.5);
    stroke(g, 0.4, 'rgba(255,255,255,0.45)');
    g.beginPath();
    g.arc(0, -8, 2, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#fff6c4', '#ffc93c', '#b97c0e', 2, 0, -8);
    g.fill();
    stroke(g, 0.7);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? 0.55 : 1.3;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      if (i) g.lineTo(Math.cos(a) * rad, -8 + Math.sin(a) * rad);
      else g.moveTo(Math.cos(a) * rad, -8 + Math.sin(a) * rad);
    }
    g.closePath();
    g.fillStyle = '#7a4d05';
    g.fill();
    shine(g, -5, -9.8, 2, 0.6, -0.25, 0.4);
  },

  // Quill: a squid navigator. A tall mantle with side fins and ringed spots, four curling
  // tentacles with suckers, heavy-lidded eyes and a gold monocle on a chain.
  quill(g) {
    for (const [tx, ex, ey, c1, c2] of [[-5.4, -8.6, 12.6, -8, -5], [-2, -3.6, 13.6, -4, 0], [2, 3.6, 13.6, 4, 0], [5.4, 8.6, 12.6, 8, 5]]) {
      g.beginPath();
      g.moveTo(tx, 4.6);
      g.bezierCurveTo(tx + c1 * 0.3, 8.5, ex - c2 * 0.5, 10, ex, ey);
      g.quadraticCurveTo(ex + (tx < 0 ? 1.6 : -1.6), ey + 1.8, ex + (tx < 0 ? 2.2 : -2.2), ey - 0.4);
      stroke(g, 3.5);
      stroke(g, 2.3, '#a77de8');
      stroke(g, 0.7, 'rgba(255,255,255,0.3)');
      g.fillStyle = '#f0e0ff';
      for (const k of [0.3, 0.5, 0.7, 0.88]) {
        const u = 1 - k;
        const bx = u * u * u * tx + 3 * u * u * k * (tx + c1 * 0.3) + 3 * u * k * k * (ex - c2 * 0.5) + k * k * k * ex;
        const by = u * u * u * 4.6 + 3 * u * u * k * 8.5 + 3 * u * k * k * 10 + k * k * k * ey;
        g.beginPath();
        g.arc(bx, by, 0.5, 0, Math.PI * 2);
        g.fill();
      }
    }
    for (const s of [-1, 1]) {
      shape(g, [[s * 7.4, -6.4], [s * 10.8, -7.4], [s * 11, -3.4], [s * 8.2, -2]]);
      g.fillStyle = '#b48cf0';
      g.fill();
      stroke(g, 1.3);
      g.beginPath();
      g.moveTo(s * 8.6, -4.6);
      g.lineTo(s * 10.2, -5.4);
      stroke(g, 0.45, 'rgba(60,30,110,0.6)');
    }
    const mantle = () => shape(g, sym([[0, -12.8], [4.6, -11.5], [7.8, -7], [8.7, -1.4], [7.8, 3.4], [5, 6], [0, 6.9]]));
    mantle();
    g.fillStyle = radial(g, '#ecdcff', '#b993f2', '#7848c4', 11, -3, -7);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 8, 8, 4, '70,30,130', 0.5);
    soft(g, 8.5, -3, 3.5, 9, '80,40,150', 0.35);
    for (const [sx, sy, sr] of [[-3.6, -9.4, 1.2], [1.6, -10.4, 0.9], [4.6, -7.8, 1.1], [-6.2, -5.4, 0.9], [6.6, -3.4, 0.7], [-0.6, -7.2, 0.6], [-6.8, -1, 0.6]]) {
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fillStyle = 'rgba(110,60,190,0.5)';
      g.fill();
      g.beginPath();
      g.arc(sx, sy, sr * 0.5, 0, Math.PI * 2);
      g.fillStyle = 'rgba(245,230,255,0.55)';
      g.fill();
    }
    g.restore();
    mantle();
    stroke(g, 1.7);
    orb(g, -3, -0.6, 2.5, 2.9, '#ffd166', false, 0.15);
    orb(g, 3.2, -0.6, 2.5, 2.9, '#ffd166', false, 0.15);
    // heavy lids
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 3.1 - 2.3, -2);
      g.quadraticCurveTo(s * 3.1, -4.6, s * 3.1 + 2.3, -2);
      g.quadraticCurveTo(s * 3.1, -3.2, s * 3.1 - 2.3, -2);
      g.fillStyle = '#9a6fe0';
      g.fill();
      stroke(g, 0.5);
    }
    blush(g, 5.2, 2.6, 'rgba(255,120,190,0.4)');
    g.beginPath();
    g.moveTo(-1.5, 3.3);
    g.quadraticCurveTo(0, 4.6, 1.5, 3.3);
    stroke(g, 0.9);
    // monocle: gold rim, faint glass, a glint and a chain down to the mantle's edge
    g.beginPath();
    g.arc(3.2, -0.6, 3.3, 0, Math.PI * 2);
    g.fillStyle = 'rgba(200,240,255,0.16)';
    g.fill();
    stroke(g, 1.5);
    stroke(g, 0.8, '#ffc93c');
    g.beginPath();
    g.arc(3.2, -0.6, 2.6, 3.6, 4.6);
    stroke(g, 0.45, 'rgba(255,255,255,0.8)');
    g.beginPath();
    g.moveTo(6.2, 0.8);
    g.bezierCurveTo(8.4, 2.4, 8.6, 5, 6.4, 5.4);
    g.setLineDash([0.5, 0.5]);
    stroke(g, 0.55, '#d9a233');
    g.setLineDash([]);
    shine(g, -3.6, -9.6, 2.4, 1, -0.6, 0.45);
  },

  // Barry: a space bear. A furry outline, layered fur, pink-lined ears, a pale muzzle with a
  // glossy nose, and brass goggles on a strap.
  grizz(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 6.5, -6.6, 3.3, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#b98050', '#7a4a26', '#4a2a14', 3.3, s * 6.5, -6.6);
      g.fill();
      stroke(g, 1.5);
      g.beginPath();
      g.arc(s * 6.5, -6.4, 1.8, 0, Math.PI * 2);
      g.fillStyle = '#e8b08a';
      g.fill();
      stroke(g, 0.5, 'rgba(90,45,30,0.7)');
    }
    // a scalloped outline reads as fur
    const fur: P[] = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2 - Math.PI / 2;
      const cheek = Math.max(0, Math.cos(a)) ** 2 + Math.max(0, -Math.cos(a)) ** 2;
      const rad = (i % 2 ? 8.75 : 8.3) + cheek * 0.5;
      fur.push([Math.cos(a) * rad, 0.3 + Math.sin(a) * rad * 0.95]);
    }
    shape(g, fur, 1);
    g.fillStyle = radial(g, '#c08a54', '#8a5730', '#553018', 9.5);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 8.5, 8, 3.5, '50,25,10', 0.5);
    // fur strokes
    for (let i = 0; i < 46; i++) {
      const a = i * 2.399;
      const rad = 3.4 + ((i * 37) % 50) / 10;
      const fx = Math.cos(a) * rad;
      const fy = Math.sin(a) * rad * 0.95;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + Math.cos(a) * 0.9, fy + Math.sin(a) * 0.9 + 0.3);
      stroke(g, 0.32, i % 2 ? 'rgba(230,180,120,0.5)' : 'rgba(60,30,15,0.45)');
    }
    // goggle strap
    g.fillStyle = '#3a3150';
    g.fillRect(-10, -3.4, 20, 2.6);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(-10, -3.1, 20, 0.5);
    g.restore();
    shape(g, fur, 1);
    stroke(g, 1.6);
    // muzzle
    shape(g, sym([[0, 0.4], [3.2, 1.2], [4.4, 3.8], [2.8, 6.4], [0, 7]]));
    g.fillStyle = radial(g, '#f6dcbb', '#e2bb8e', '#b98a5e', 5, -1, 2.4);
    g.fill();
    stroke(g, 0.8, 'rgba(70,35,20,0.8)');
    g.beginPath();
    g.moveTo(-1.9, 1.5);
    g.quadraticCurveTo(0, 0.9, 1.9, 1.5);
    g.quadraticCurveTo(1.6, 3.2, 0, 3.6);
    g.quadraticCurveTo(-1.6, 3.2, -1.9, 1.5);
    g.fillStyle = ball(g, '#5a4a6b', '#2a2148', INK, 2, 0, 2.2);
    g.fill();
    shine(g, -0.6, 1.8, 0.7, 0.35, -0.2, 0.75);
    g.beginPath();
    g.moveTo(0, 3.6);
    g.lineTo(0, 4.8);
    g.moveTo(-1.9, 4.7);
    g.quadraticCurveTo(-0.8, 5.9, 0, 4.8);
    g.quadraticCurveTo(0.8, 5.9, 1.9, 4.7);
    stroke(g, 0.75);
    g.fillStyle = 'rgba(70,35,20,0.6)';
    for (const [wx, wy] of [[-2.9, 3.4], [-3.3, 4.4], [2.9, 3.4], [3.3, 4.4]]) {
      g.beginPath();
      g.arc(wx, wy, 0.22, 0, Math.PI * 2);
      g.fill();
    }
    goggle(g, -3.5, -2, 3.2);
    goggle(g, 3.5, -2, 3.2);
    g.beginPath();
    g.roundRect(-1, -2.8, 2, 1.6, 0.6);
    g.fillStyle = '#d9a233';
    g.fill();
    stroke(g, 0.6);
    // tuft between the ears
    for (const dx of [-1.2, 0, 1.2]) {
      g.beginPath();
      g.moveTo(dx - 0.6, -7.6);
      g.quadraticCurveTo(dx, -10.2, dx + 0.7, -7.6);
      g.fillStyle = '#9a6436';
      g.fill();
      stroke(g, 0.7);
    }
  },

  // Fenn: a fox salvager. Tall pointed ears with pale inner fluff, a russet head with white
  // cheek ruffs and muzzle, bright eyes, and a welding visor pushed up on the brow.
  fenn(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 2.4, -6.4);
      g.quadraticCurveTo(s * 4.6, -11.6, s * 6.4, -13.2);
      g.quadraticCurveTo(s * 8.6, -9.4, s * 8.2, -3.6);
      g.closePath();
      g.fillStyle = ball(g, '#ffb070', '#e8742c', '#a8441a', 5, s * 5.6, -8);
      g.fill();
      stroke(g, 1.4);
      g.beginPath();
      g.moveTo(s * 3.8, -6.2);
      g.quadraticCurveTo(s * 5.2, -9.8, s * 6.3, -11);
      g.quadraticCurveTo(s * 7.4, -8.2, s * 7.2, -4.6);
      g.closePath();
      g.fillStyle = '#fff1e0';
      g.fill();
      stroke(g, 0.5, 'rgba(120,50,20,0.6)');
      g.fillStyle = '#3a2418';
      g.beginPath();
      g.moveTo(s * 6.4, -13.2);
      g.lineTo(s * 5.6, -11.4);
      g.lineTo(s * 7.1, -11.6);
      g.closePath();
      g.fill();
    }
    const head = sym([[0, -7.4], [4.8, -6.6], [7.7, -3.2], [8.7, 1], [6.6, 4.4], [3.2, 6.9], [0, 7.8]]);
    shape(g, head, 1);
    g.fillStyle = radial(g, '#ffb878', '#e8742c', '#9a3e16', 9.5);
    g.fill();
    g.save();
    g.clip();
    // white cheek ruffs and muzzle
    for (const s of [-1, 1]) {
      shape(g, [[s * 1.2, 1.4], [s * 5, 0.6], [s * 9.6, 1.8], [s * 7.4, 3.2], [s * 8.6, 4.8], [s * 5.6, 5.4], [s * 6.2, 7.4], [s * 1.6, 8.6]], 0.6);
      g.fillStyle = '#fff6ea';
      g.fill();
    }
    shape(g, sym([[0, -0.6], [2.4, 1.4], [3.6, 4.6], [2.2, 7], [0, 8]]));
    g.fillStyle = '#fff6ea';
    g.fill();
    soft(g, 0, 8.2, 7, 2.6, '150,90,60', 0.35);
    // fur flecks on the brow
    for (let i = 0; i < 18; i++) {
      const fx = -5.6 + ((i * 53) % 112) / 10;
      const fy = -6.4 + ((i * 29) % 40) / 10;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + 0.5, fy + 0.8);
      stroke(g, 0.3, i % 2 ? 'rgba(255,210,160,0.55)' : 'rgba(110,40,10,0.4)');
    }
    g.restore();
    shape(g, head, 1);
    stroke(g, 1.6);
    // welding visor up on the brow: a dark glass band on a strap
    g.fillStyle = '#3a3150';
    g.fillRect(-8.4, -5.6, 16.8, 1.6);
    g.beginPath();
    g.roundRect(-5.4, -7.6, 10.8, 3.8, 1.6);
    g.fillStyle = ball(g, '#c7ced8', '#8d97a8', '#4a5262', 6, -1, -6.2);
    g.fill();
    stroke(g, 0.9);
    g.beginPath();
    g.roundRect(-4.4, -7, 8.8, 2.6, 1.1);
    const glass = g.createLinearGradient(0, -7, 0, -4.4);
    glass.addColorStop(0, '#3fd6a0');
    glass.addColorStop(1, '#0f4a4a');
    g.fillStyle = glass;
    g.fill();
    stroke(g, 0.5);
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillRect(-3.6, -6.7, 2.4, 0.6);
    orb(g, -3.3, -0.4, 2.2, 2.6, '#ffb43c', false, 0.2);
    orb(g, 3.3, -0.4, 2.2, 2.6, '#ffb43c', false, 0.2);
    // nose and a sly little grin with one fang
    g.beginPath();
    g.ellipse(0, 3.2, 1.3, 0.9, 0, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#5a4a6b', '#2a2148', INK, 1.3, 0, 3.2);
    g.fill();
    shine(g, -0.4, 2.9, 0.45, 0.25, -0.2, 0.8);
    g.beginPath();
    g.moveTo(0, 4.1);
    g.lineTo(0, 4.9);
    g.moveTo(-2, 4.8);
    g.quadraticCurveTo(-1, 6, 0, 4.9);
    g.quadraticCurveTo(1.1, 6.1, 2.3, 4.6);
    stroke(g, 0.7);
    g.beginPath();
    g.moveTo(1, 5.35);
    g.lineTo(1.3, 6.1);
    g.lineTo(1.6, 5.2);
    g.fillStyle = '#ffffff';
    g.fill();
    stroke(g, 0.35);
    blush(g, -5.4, 2.2);
    blush(g, 5.4, 2.2);
    // a soot smudge and a little brass ear ring
    soft(g, 5.2, -2.2, 1.4, 0.8, '60,40,40', 0.45);
    g.beginPath();
    g.arc(-7.6, -4.4, 0.8, 0, Math.PI * 2);
    stroke(g, 0.9, '#d9a233');
  },

  // Lumi: a star spirit. Soft rounded points, a bright core with facets, happy closed eyes
  // with lashes, rosy cheeks and a drift of sparkles.
  lumi(g) {
    const star = (ro: number, ri: number) => {
      const pts: P[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const rad = i % 2 ? ri : ro;
        pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }
      shape(g, pts, 0.45);
    };
    soft(g, 0, 0, 14, 14, '255,224,138', 0.4);
    g.save();
    g.shadowColor = '#ffe08a';
    g.shadowBlur = 8;
    star(10.2, 5);
    g.fillStyle = radial(g, '#ffffff', '#ffe08a', '#ff9f2e', 10.5, 0, -1);
    g.fill();
    g.restore();
    g.save();
    g.clip();
    // facets from the core out to each point
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a - 0.63) * 5, Math.sin(a - 0.63) * 5);
      g.lineTo(Math.cos(a) * 10.4, Math.sin(a) * 10.4);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fill();
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * 10.4, Math.sin(a) * 10.4);
      stroke(g, 0.3, 'rgba(210,120,20,0.35)');
    }
    soft(g, 0, 0.5, 6.4, 5.6, '255,255,255', 0.85);
    g.restore();
    star(10.2, 5);
    stroke(g, 1.5);
    star(7.6, 3.9);
    stroke(g, 0.35, 'rgba(255,255,255,0.6)');
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 2.5 - 1.2, 0.1);
      g.quadraticCurveTo(s * 2.5, -1.7, s * 2.5 + 1.2, 0.1);
      stroke(g, 1);
      for (const k of [-0.9, 0, 0.9]) {
        g.beginPath();
        g.moveTo(s * 2.5 + k, -0.8 - (k ? 0 : 0.2));
        g.lineTo(s * 2.5 + k * 1.3, -1.7 - (k ? 0 : 0.3));
        stroke(g, 0.35);
      }
    }
    blush(g, 4, 1.9, 'rgba(255,130,90,0.55)');
    smile(g, 2.2, 1.6, true);
    twinkle(g, -9.4, -6.4, 2);
    twinkle(g, 9.8, 2.8, 1.5);
    twinkle(g, -8.2, 7, 1.2);
    twinkle(g, 7.4, -8.6, 1, '#fff3c4');
    g.fillStyle = '#ffffff';
    for (const [sx, sy] of [[-11, 0.5], [10.6, -3.4], [3.5, 10.6], [-4.6, -10.6]]) {
      g.beginPath();
      g.arc(sx, sy, 0.35, 0, Math.PI * 2);
      g.fill();
    }
  },

  // Vex: a hotshot ace in a racing helmet. A shaped shell with a centre stripe, a mirrored
  // visor reflecting a horizon, pivot bolts, cheek flashes and a vented chin bar.
  vex(g) {
    const shell = () => shape(g, sym([[0, -9], [5.2, -8.3], [8.5, -4.6], [9, 0.6], [7.7, 5.2], [4.4, 8], [0, 8.5]]));
    shell();
    g.fillStyle = radial(g, '#ffd9b0', '#ff8f3a', '#b3460f', 9.5);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 9.5, 8, 4, '90,30,5', 0.5);
    g.fillStyle = '#ffffff';
    g.fillRect(-1.7, -10, 3.4, 20);
    g.fillStyle = '#2a2148';
    g.fillRect(-2.4, -10, 0.7, 20);
    g.fillRect(1.7, -10, 0.7, 20);
    // cheek flashes
    for (const s of [-1, 1]) {
      g.fillStyle = '#2a2148';
      g.beginPath();
      g.moveTo(s * 4.4, 4);
      g.lineTo(s * 8.6, 2.4);
      g.lineTo(s * 8.6, 3.6);
      g.lineTo(s * 5, 5.4);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(s * 5.2, 5.9);
      g.lineTo(s * 8.2, 4.5);
      g.lineTo(s * 8, 5.4);
      g.lineTo(s * 5.8, 6.6);
      g.closePath();
      g.fill();
    }
    // brow vent
    g.fillStyle = 'rgba(29,20,51,0.7)';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.roundRect(s * 4.4 - 1.2, -7, 2.4, 0.7, 0.3);
      g.fill();
    }
    g.restore();
    shell();
    stroke(g, 1.7);
    const visor = () => {
      g.beginPath();
      g.moveTo(-7.7, -3.3);
      g.quadraticCurveTo(0, -5.7, 7.7, -3.3);
      g.quadraticCurveTo(8.9, -0.5, 7.3, 2.3);
      g.quadraticCurveTo(0, 4.1, -7.3, 2.3);
      g.quadraticCurveTo(-8.9, -0.5, -7.7, -3.3);
      g.closePath();
    };
    visor();
    stroke(g, 2.4);
    const vg = g.createLinearGradient(0, -5.5, 0, 4);
    vg.addColorStop(0, '#1b2350');
    vg.addColorStop(0.5, '#3b2f7a');
    vg.addColorStop(0.52, '#ff8fb0');
    vg.addColorStop(0.7, '#5a3f96');
    vg.addColorStop(1, '#14183a');
    g.fillStyle = vg;
    g.fill();
    g.save();
    g.clip();
    // the reflected horizon: a low sun, its glow and a few stars
    soft(g, 3, -0.4, 4, 2, '255,210,150', 0.7);
    g.beginPath();
    g.arc(3, -0.5, 1.1, Math.PI, Math.PI * 2);
    g.fillStyle = '#fff3c4';
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [sx, sy] of [[-4.6, -3], [-1.6, -3.8], [5.4, -3.2], [-6.2, -1.4]]) {
      g.beginPath();
      g.arc(sx, sy, 0.22, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.beginPath();
    g.moveTo(-8, -1);
    g.lineTo(-4, -5.5);
    g.lineTo(-2, -5.5);
    g.lineTo(-8, 1.4);
    g.fill();
    g.restore();
    visor();
    stroke(g, 0.5, 'rgba(255,255,255,0.35)');
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 8.3, -0.6, 1.15, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#f1f5f9', '#9aa4b5', '#55606d', 1.15, s * 8.3, -0.6);
      g.fill();
      stroke(g, 0.6);
    }
    // chin bar vent
    g.beginPath();
    g.roundRect(-3, 5.1, 6, 2.2, 1);
    g.fillStyle = '#2a2148';
    g.fill();
    stroke(g, 0.7);
    g.strokeStyle = 'rgba(255,255,255,0.4)';
    g.lineWidth = 0.35;
    for (const x of [-1.8, -0.6, 0.6, 1.8]) {
      g.beginPath();
      g.moveTo(x - 0.25, 5.6);
      g.lineTo(x + 0.25, 6.8);
      g.stroke();
    }
    shine(g, -4.4, -6.8, 2.6, 0.9, -0.55, 0.55);
  },

  // The Navigator: an ancient hooded being. A deep hood with lit folds and a gold-stitched
  // rim, a starfield with drifting nebulae inside, two calm glowing eyes, a star at the peak
  // and a gem clasp on a patterned hem.
  navigator(g) {
    // a hood with smooth sides that round off underneath
    const cloak = () => {
      g.beginPath();
      g.moveTo(0, -12.4);
      g.bezierCurveTo(8.6, -11.6, 10.4, -4, 10.3, 2);
      g.bezierCurveTo(10.3, 7.5, 6, 10.2, 0, 10.2);
      g.bezierCurveTo(-6, 10.2, -10.3, 7.5, -10.3, 2);
      g.bezierCurveTo(-10.4, -4, -8.6, -11.6, 0, -12.4);
      g.closePath();
    };
    cloak();
    g.fillStyle = radial(g, '#6a65bd', '#322e63', '#141230', 13.5, -3, -8);
    g.fill();
    g.save();
    cloak();
    g.clip();
    // folds: a dark crease with a lit edge beside it
    for (const [x0, x1, y0] of [[-7.2, -8.6, 0], [7.2, 8.6, 0], [-4.6, -5.4, 4.4], [4.6, 5.4, 4.4], [-8.6, -9.6, -5], [8.6, 9.6, -5]]) {
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 + (x1 - x0) * 0.3, y0 + 5, x1, 10);
      stroke(g, 0.8, 'rgba(8,6,26,0.65)');
      g.beginPath();
      g.moveTo(x0 + Math.sign(x0) * 0.55, y0 + 0.4);
      g.quadraticCurveTo(x0 + (x1 - x0) * 0.3 + Math.sign(x0) * 0.55, y0 + 5, x1 + Math.sign(x0) * 0.55, 10);
      stroke(g, 0.3, 'rgba(170,160,255,0.4)');
    }
    // a thin trimmed hem all round the edge: a dark band with a gold inner line
    cloak();
    stroke(g, 3.8, '#d9a233');
    cloak();
    stroke(g, 3.1, '#221d4f');
    // small cyan points along the lower hem, pointing inward
    const bez = (t: number, p: number[][]) => {
      const u = 1 - t;
      return [0, 1].map((k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]);
    };
    const low = [[10.3, 2], [10.3, 7.5], [6, 10.2], [0, 10.2]];
    g.fillStyle = '#7fe3ff';
    for (const side of [-1, 1]) {
      for (const t of [0.08, 0.3, 0.52, 0.74]) {
        const [x, y] = bez(t, low);
        const [x2, y2] = bez(t + 0.01, low);
        const len = Math.hypot(x2 - x, y2 - y);
        const tx = (x2 - x) / len;
        const ty = (y2 - y) / len;
        // inward normal (towards the middle of the hood)
        const nx = ty;
        const ny = -tx;
        const cx = x - nx * 0.05;
        const cy = y - ny * 0.05;
        g.beginPath();
        g.moveTo(side * (cx - tx * 0.4 + nx * 0.2), cy - ty * 0.4 + ny * 0.2);
        g.lineTo(side * (cx + nx * 1.3), cy + ny * 1.3);
        g.lineTo(side * (cx + tx * 0.4 + nx * 0.2), cy + ty * 0.4 + ny * 0.2);
        g.closePath();
        g.fill();
      }
    }
    g.restore();
    cloak();
    stroke(g, 1.7);
    const mouth = () => shape(g, sym([[0, -7.2], [4.2, -6], [6.2, -1], [5.2, 4], [0, 6]]));
    mouth();
    g.fillStyle = '#04030d';
    g.fill();
    g.save();
    g.clip();
    soft(g, 2.4, 2.8, 5, 4, '155,140,255', 0.45);
    soft(g, -3, -3.4, 4, 3, '90,220,230', 0.28);
    soft(g, 0, -8, 6, 3, '0,0,0', 0.8);
    for (const [sx, sy, sr] of [[-3.6, -4.2, 0.35], [2.8, -4.8, 0.3], [4.2, 2.6, 0.3], [-4, 2.6, 0.25], [0.6, 4.4, 0.3], [-1, -5.6, 0.22], [1.6, 1.8, 0.18], [-2.2, 4.2, 0.18]]) {
      g.fillStyle = 'rgba(225,235,255,0.95)';
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fill();
    }
    twinkle(g, -3.6, -4.2, 0.9, 'rgba(225,235,255,0.8)');
    g.restore();
    mouth();
    stroke(g, 2.2);
    stroke(g, 1.1, '#8a84d6');
    g.setLineDash([0.45, 0.75]);
    stroke(g, 0.45, '#ffd98a');
    g.setLineDash([]);
    for (const s of [-1, 1]) {
      soft(g, s * 2.2, -0.5, 2.6, 3, '142,240,255', 0.55);
      g.save();
      g.shadowColor = '#8ef0ff';
      g.shadowBlur = 5;
      shape(g, [[s * 2.2, -2.3], [s * 3.3, -0.4], [s * 2.3, 1.3], [s * 1.2, -0.5]]);
      g.fillStyle = '#d8fbff';
      g.fill();
      g.restore();
      g.beginPath();
      g.ellipse(s * 2.2, -0.9, 0.35, 0.7, 0, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
    }
    g.save();
    g.shadowColor = '#ffd166';
    g.shadowBlur = 5;
    twinkle(g, 0, -9.6, 2.1, '#ffd166');
    g.restore();
    twinkle(g, 0, -9.6, 0.9, '#fff6d6');
    // gem clasp
    g.beginPath();
    g.moveTo(0, 6.5);
    g.lineTo(1.3, 8);
    g.lineTo(0, 9.5);
    g.lineTo(-1.3, 8);
    g.closePath();
    g.fillStyle = ball(g, '#e8fbff', '#5ae0ff', '#1f7fa8', 1.5, 0, 8);
    g.fill();
    stroke(g, 0.6);
    stroke(g, 0.25, '#ffd98a');
  },

  // Kip: the Supply Depot's young parts scout. A stitched leather flight cap with buckled
  // ear flaps, brass goggles pushed up, a tuft of orange hair, freckles and a wide grin.
  kip(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 6.6, -4);
      g.quadraticCurveTo(s * 10.4, -3, s * 9.8, 3.6);
      g.quadraticCurveTo(s * 9.4, 6.2, s * 7.6, 5.6);
      g.quadraticCurveTo(s * 6.4, 2, s * 6.6, -4);
      g.closePath();
      g.fillStyle = ball(g, '#a8703f', '#7a4a26', '#4a2a14', 5, s * 8.2, 0.6);
      g.fill();
      stroke(g, 1.3);
      g.beginPath();
      g.moveTo(s * 9.1, -2);
      g.quadraticCurveTo(s * 9.5, 2, s * 8.6, 4.6);
      g.setLineDash([0.5, 0.5]);
      stroke(g, 0.3, 'rgba(255,225,180,0.75)');
      g.setLineDash([]);
      g.beginPath();
      g.roundRect(s * 8.5 - 0.8, 3.2, 1.6, 1.3, 0.3);
      g.fillStyle = '#ffc93c';
      g.fill();
      stroke(g, 0.45);
    }
    const face = () => shape(g, sym([[0, -7], [5.2, -6.4], [7.7, -2.6], [7.7, 2], [6, 5.8], [3.1, 8.1], [0, 8.7]]));
    face();
    g.fillStyle = radial(g, '#fff0e0', '#f9cfa9', '#d79a70', 9);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, -6.4, 8, 3, '150,90,60', 0.4);
    soft(g, 7.6, 2, 2.6, 6, '170,100,70', 0.3);
    g.restore();
    face();
    stroke(g, 1.6);
    // hair tuft under the cap's edge
    for (const [hx, hy, lean] of [[-2.6, -3.2, -0.9], [-0.6, -2.6, -0.2], [1.6, -3, 0.7]]) {
      g.beginPath();
      g.moveTo(hx - 1.1, -5.6);
      g.quadraticCurveTo(hx + lean - 0.6, hy - 0.2, hx + lean, hy);
      g.quadraticCurveTo(hx + lean + 0.4, hy - 1.6, hx + 1.2, -5.6);
      g.closePath();
      g.fillStyle = ball(g, '#ffb866', '#f08a2a', '#b85a10', 2.6, hx, -4.4);
      g.fill();
      stroke(g, 0.7);
    }
    // cap
    g.beginPath();
    g.moveTo(-8.4, -2.2);
    g.bezierCurveTo(-10, -9.8, -4.6, -11.2, 0, -11.2);
    g.bezierCurveTo(4.6, -11.2, 10, -9.8, 8.4, -2.2);
    g.quadraticCurveTo(7, -5.2, 0, -5.6);
    g.quadraticCurveTo(-7, -5.2, -8.4, -2.2);
    g.closePath();
    g.fillStyle = radial(g, '#b98050', '#84522b', '#4f2d15', 11, -3, -10);
    g.fill();
    stroke(g, 1.5);
    g.setLineDash([0.5, 0.55]);
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(0, -5.8);
    g.moveTo(-7.4, -4);
    g.quadraticCurveTo(0, -6.8, 7.4, -4);
    stroke(g, 0.32, 'rgba(255,225,180,0.75)');
    g.setLineDash([]);
    shine(g, -4.6, -9.4, 1.8, 0.6, -0.4, 0.3);
    // goggles pushed up on the cap
    g.beginPath();
    g.moveTo(-8.6, -6.4);
    g.quadraticCurveTo(0, -8.4, 8.6, -6.4);
    stroke(g, 2.3);
    stroke(g, 1.3, '#3a3150');
    goggle(g, -3.1, -7.4, 2.7);
    goggle(g, 3.1, -7.4, 2.7);
    g.beginPath();
    g.roundRect(-0.9, -8, 1.8, 1.3, 0.5);
    g.fillStyle = '#d9a233';
    g.fill();
    stroke(g, 0.5);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 1.6, -2.7);
      g.quadraticCurveTo(s * 3.2, -3.7, s * 4.8, -2.9);
      stroke(g, 0.75, '#c96a1a');
    }
    orb(g, -3, -0.6, 2, 2.3, '#8dff8a', false, 0.1);
    orb(g, 3, -0.6, 2, 2.3, '#8dff8a', false, 0.1);
    // nose and freckles
    g.beginPath();
    g.moveTo(-0.7, 1.6);
    g.quadraticCurveTo(0, 2.5, 0.8, 1.6);
    stroke(g, 0.6, 'rgba(150,80,50,0.85)');
    g.fillStyle = 'rgba(190,100,60,0.65)';
    for (const [fx, fy] of [[-4.6, 1.5], [-3.6, 2.2], [-5.4, 2.4], [-2.6, 1.6], [4.6, 1.5], [3.6, 2.2], [5.4, 2.4], [2.6, 1.6], [0, 0.6]]) {
      g.beginPath();
      g.arc(fx, fy, 0.24, 0, Math.PI * 2);
      g.fill();
    }
    blush(g, 4.9, 3.1);
    // a wide grin with a row of teeth and a tongue
    const grin = () => {
      g.beginPath();
      g.moveTo(-3.2, 3.6);
      g.quadraticCurveTo(0, 4.5, 3.2, 3.6);
      g.quadraticCurveTo(2.2, 7.4, 0, 7.4);
      g.quadraticCurveTo(-2.2, 7.4, -3.2, 3.6);
      g.closePath();
    };
    grin();
    g.fillStyle = '#5a1f33';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#ffffff';
    g.fillRect(-3.4, 3.4, 6.8, 1.5);
    g.fillStyle = '#ff7a8a';
    g.beginPath();
    g.ellipse(0, 7.2, 1.7, 1.1, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.3)';
    g.lineWidth = 0.25;
    for (const x of [-1.5, 0, 1.5]) {
      g.beginPath();
      g.moveTo(x, 3.6);
      g.lineTo(x, 4.9);
      g.stroke();
    }
    g.restore();
    grin();
    stroke(g, 0.9);
  },

  // Ondra: the quartermaster. Warm brown skin, a crown of tight curls with a bun on top, a
  // headset with a padded earcup and a boom mic, a hoop earring, lashes and an easy smile.
  // Ela: the colony's gardener (a villager, not a pilot). A wide straw sun hat with a green
  // ribbon over an auburn braid, freckles, rosy cheeks and a big open smile.
  ela(g) {
    // the braid hanging behind over one shoulder
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.ellipse(7.2 + i * 0.5, 3 + i * 2.4, 1.9 - i * 0.15, 1.5, 0.4, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#d9733a', '#a8481e', '#6e2c10', 2, 7.2 + i * 0.5, 3 + i * 2.4);
      g.fill();
      stroke(g, 0.8);
    }
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 7.6, 1.2, 1.4, 2, s * 0.1, 0, Math.PI * 2);
      g.fillStyle = '#f0b892';
      g.fill();
      stroke(g, 1.1);
    }
    const face = () => shape(g, sym([[0, -6.8], [5, -6.2], [7.4, -2.4], [7.3, 2.4], [5.6, 6], [2.8, 8], [0, 8.5]]));
    face();
    g.fillStyle = radial(g, '#ffe6d2', '#f5c4a0', '#cf8f68', 9);
    g.fill();
    g.save();
    g.clip();
    soft(g, 7, 2, 2.6, 6, '160,90,60', 0.3);
    // fringe of auburn hair under the hat brim
    g.beginPath();
    g.moveTo(-8, -6);
    g.quadraticCurveTo(-4, -2.4, -1, -4.6);
    g.quadraticCurveTo(2, -2.2, 5, -4.4);
    g.quadraticCurveTo(7, -3.4, 8, -6);
    g.lineTo(8, -9);
    g.lineTo(-8, -9);
    g.closePath();
    g.fillStyle = ball(g, '#e08a4e', '#b25424', '#7a3414', 8, 0, -6);
    g.fill();
    g.restore();
    face();
    stroke(g, 1.6);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 1.6, -2.7);
      g.quadraticCurveTo(s * 3.2, -3.6, s * 4.8, -2.6);
      stroke(g, 0.7, '#7a3414');
    }
    orb(g, -3, -0.5, 2, 2.2, '#5aa05a', true, 0.15);
    orb(g, 3, -0.5, 2, 2.2, '#5aa05a', true, 0.15);
    g.beginPath();
    g.moveTo(-0.9, 1.8);
    g.quadraticCurveTo(0, 2.8, 0.9, 1.8);
    stroke(g, 0.6, 'rgba(150,80,50,0.85)');
    // freckles across the nose and cheeks
    g.fillStyle = 'rgba(170,90,50,0.6)';
    for (const [fx, fy] of [[-4.6, 1.8], [-3.6, 2.5], [-2.4, 1.9], [-5.2, 2.8], [4.6, 1.8], [3.6, 2.5], [2.4, 1.9], [5.2, 2.8], [-1.2, 1.2], [1.2, 1.2]]) {
      g.beginPath();
      g.arc(fx, fy, 0.24, 0, Math.PI * 2);
      g.fill();
    }
    blush(g, 4.8, 3.4, 'rgba(240,110,110,0.45)');
    smile(g, 4.4, 2.6, true);
    // the straw sun hat: crown, wide brim, green ribbon with a sprig tucked in
    g.beginPath();
    g.ellipse(0, -7, 13.5, 3.2, 0, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#fff0b8', '#f0cf72', '#c89a3a', 13, 0, -7);
    g.fill();
    stroke(g, 1.4);
    shape(g, sym([[0, -15.5], [4.6, -15], [6.6, -12], [6.8, -8]]));
    g.fillStyle = ball(g, '#fff0b8', '#f0cf72', '#c89a3a', 8, 0, -11);
    g.fill();
    stroke(g, 1.4);
    g.save();
    g.beginPath();
    g.rect(-7, -10.4, 14, 2.4);
    g.clip();
    shape(g, sym([[0, -15.5], [4.6, -15], [6.6, -12], [6.8, -8]]));
    g.fillStyle = '#4fae5a';
    g.fill();
    g.restore();
    g.strokeStyle = 'rgba(160,110,40,0.45)';
    g.lineWidth = 0.4;
    for (const yy of [-13.6, -12, -6.6, -5.6]) {
      g.beginPath();
      g.moveTo(-6, yy);
      g.lineTo(6, yy);
      g.stroke();
    }
    for (const [lx, ly, la] of [[4.6, -11, -0.7], [5.6, -10.4, 0.2]]) {
      g.beginPath();
      g.ellipse(lx, ly, 1.8, 0.8, la, 0, Math.PI * 2);
      g.fillStyle = '#8ee07a';
      g.fill();
      stroke(g, 0.6);
    }
    g.beginPath();
    g.arc(6.4, -11.8, 0.9, 0, Math.PI * 2);
    g.fillStyle = '#ff7ac6';
    g.fill();
    stroke(g, 0.5);
  },

  // Wallace: the colony's elderly mechanic (a villager). A bald crown with grey tufts over the ears,
  // welding goggles pushed up on his forehead, bushy brows and a grand curled grey moustache.
  wallace(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 8.4, 1, 1.6, 2.4, s * 0.1, 0, Math.PI * 2);
      g.fillStyle = '#e0a07c';
      g.fill();
      stroke(g, 1.2);
    }
    const face = () => shape(g, sym([[0, -9], [5.4, -8.4], [8.2, -4], [8.2, 1.8], [6.8, 6], [3.6, 8.6], [0, 9.2]]));
    face();
    g.fillStyle = radial(g, '#ffd9bd', '#e8aa84', '#b5714e', 10);
    g.fill();
    g.save();
    g.clip();
    soft(g, 7.6, 2, 2.6, 7, '140,70,40', 0.32);
    soft(g, -2.4, -6.6, 3, 1.6, '255,255,255', 0.4);
    g.restore();
    face();
    stroke(g, 1.6);
    // grey tufts over the ears
    for (const s of [-1, 1]) {
      for (const [x, y, r] of [[8.6, -3.2, 1.8], [9.2, -1, 1.6], [8, -5, 1.5]]) {
        g.beginPath();
        g.arc(s * x, y, r, 0, Math.PI * 2);
        g.fillStyle = ball(g, '#f4f1ea', '#c9c3bc', '#8f8780', r, s * x, y);
        g.fill();
        stroke(g, 0.8);
      }
    }
    // forehead wrinkles
    for (const yy of [-5.6, -4.4]) {
      g.beginPath();
      g.moveTo(-3, yy);
      g.quadraticCurveTo(0, yy - 0.6, 3, yy);
      stroke(g, 0.4, 'rgba(140,70,40,0.5)');
    }
    // welding goggles up on the forehead
    g.beginPath();
    g.moveTo(-8.4, -6.6);
    g.quadraticCurveTo(0, -9.4, 8.4, -6.6);
    cord(g, 1.6, '#3a3550');
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 3.2, -7.8, 2.6, 0, Math.PI * 2);
      g.fillStyle = '#7e8798';
      g.fill();
      stroke(g, 1);
      g.beginPath();
      g.arc(s * 3.2, -7.8, 1.7, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#8ef0b0', '#2a9d6a', '#14563a', 1.7, s * 3.2, -7.8);
      g.fill();
      stroke(g, 0.5);
    }
    // bushy brows, kind eyes with smile lines
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 3.3, -3.2, 2.4, 0.9, s * -0.15, 0, Math.PI * 2);
      g.fillStyle = '#d8d2cb';
      g.fill();
      stroke(g, 0.7);
      g.beginPath();
      g.moveTo(s * 5.4, -0.2);
      g.lineTo(s * 6.4, 0.4);
      g.moveTo(s * 5.4, 0.6);
      g.lineTo(s * 6.3, 1.4);
      stroke(g, 0.4, 'rgba(140,70,40,0.6)');
    }
    eye(g, -3.1, -0.6, 1.5, 1.6, '#5a7aa0');
    eye(g, 3.1, -0.6, 1.5, 1.6, '#5a7aa0');
    // a round nose
    g.beginPath();
    g.arc(0, 2.2, 1.7, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#ffc9aa', '#e89a78', '#c06a4a', 1.7, 0, 2.2);
    g.fill();
    stroke(g, 0.8);
    blush(g, 5, 2.8, 'rgba(230,100,90,0.4)');
    // a small smile under a grand curled moustache
    g.beginPath();
    g.moveTo(-1.6, 6.4);
    g.quadraticCurveTo(0, 7.4, 1.6, 6.4);
    stroke(g, 0.7);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, 3.6);
      g.quadraticCurveTo(s * 3.6, 3.2, s * 5.6, 4.8);
      g.quadraticCurveTo(s * 7.2, 6, s * 6.6, 3.8);
      g.quadraticCurveTo(s * 7.6, 6.8, s * 5, 6.4);
      g.quadraticCurveTo(s * 2.6, 6, 0, 5.4);
      g.closePath();
      g.fillStyle = ball(g, '#f4f1ea', '#cfc8c0', '#948c85', 4, s * 3, 4.6);
      g.fill();
      stroke(g, 0.9);
    }
  },

  // Nim: a small travelling trader from far out (a villager). A round lilac face, two fluffy
  // feathered antennae, huge glossy eyes, a tiny smile and a tasselled trader's cap.
  nim(g) {
    // feathered antennae
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 2, -7);
      g.quadraticCurveTo(s * 4, -13, s * 7.6, -14.6);
      cord(g, 0.7, '#8a6ac0');
      for (let k = 0; k < 5; k++) {
        const u = 0.35 + k * 0.15;
        const bx = s * (2 + 5.6 * u), by = -7 - 7.6 * u;
        g.beginPath();
        g.ellipse(bx + s * 1.2, by - 0.6, 1.6, 0.6, s * -0.7, 0, Math.PI * 2);
        g.fillStyle = '#f0d8ff';
        g.fill();
        stroke(g, 0.45);
      }
    }
    const face = () => shape(g, sym([[0, -8.4], [5.8, -7.6], [8.8, -3], [8.6, 2.6], [6.4, 6.8], [3, 8.6], [0, 9]]));
    face();
    g.fillStyle = radial(g, '#f6e8ff', '#c9a6ff', '#8a64c8', 10);
    g.fill();
    g.save();
    g.clip();
    soft(g, 7.6, 2.4, 3, 7, '70,40,120', 0.35);
    // soft fuzz along the cheeks
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let k = 0; k < 14; k++) {
      const a = Math.PI * (0.15 + (k / 13) * 0.7);
      g.beginPath();
      g.arc(Math.cos(a) * 8, Math.sin(a) * 8, 0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    face();
    stroke(g, 1.6);
    // huge glossy eyes with a teal glow low in them
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 3.6, 0, 2.8, 3.4, 0, 0, Math.PI * 2);
      const eg = g.createRadialGradient(s * 3.6, 1.6, 0.2, s * 3.6, 0, 3.4);
      eg.addColorStop(0, '#5ae0d0');
      eg.addColorStop(0.45, '#2a3f6b');
      eg.addColorStop(1, INK);
      g.fillStyle = eg;
      g.fill();
      stroke(g, 0.8);
      shine(g, s * 3.6 - 1, -1.4, 1.1, 0.9, -0.5, 0.95);
      g.beginPath();
      g.arc(s * 3.6 + 1, 1.4, 0.45, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
    }
    blush(g, 6, 4, 'rgba(255,120,190,0.5)');
    smile(g, 5.4, 1.4);
    // a tasselled trader's cap
    g.beginPath();
    g.moveTo(-7.4, -5.6);
    g.quadraticCurveTo(0, -14, 7.4, -5.6);
    g.quadraticCurveTo(0, -7.4, -7.4, -5.6);
    g.closePath();
    g.fillStyle = ball(g, '#ffd08a', '#e08a2a', '#a8581a', 8, 0, -9);
    g.fill();
    stroke(g, 1.2);
    g.beginPath();
    g.moveTo(-7.2, -5.9);
    g.quadraticCurveTo(0, -7.8, 7.2, -5.9);
    cord(g, 0.9, '#4ecdc4');
    g.beginPath();
    g.moveTo(0, -10.2);
    g.quadraticCurveTo(2.6, -10.6, 3.4, -8);
    cord(g, 0.5, '#ffd166');
    g.beginPath();
    g.arc(3.5, -7.4, 0.9, 0, Math.PI * 2);
    g.fillStyle = '#ffd166';
    g.fill();
    stroke(g, 0.5);
  },

  ondra(g) {
    const curl = (x: number, y: number, r: number) => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#6a4634', '#35211a', '#1c110d', r, x, y);
      g.fill();
      stroke(g, 0.9);
      g.beginPath();
      g.arc(x, y, r * 0.55, 3.6, 5.2);
      stroke(g, 0.35, 'rgba(190,140,100,0.6)');
    };
    // bun, then the curls behind the face
    for (const [x, y, r] of [[0, -12.4, 2.6], [-2.2, -11.2, 2], [2.2, -11.2, 2], [0, -10.4, 2.2]]) curl(x, y, r);
    for (const [x, y, r] of [[-7.8, -3.4, 2.5], [7.8, -3.4, 2.5], [-8.4, 0.4, 2.1], [8.4, 0.4, 2.1], [-6.4, -6.6, 2.6], [6.4, -6.6, 2.6], [-3.6, -8.4, 2.6], [3.6, -8.4, 2.6], [0, -8.8, 2.6]]) curl(x, y, r);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 7.6, 1.2, 1.4, 2, s * 0.1, 0, Math.PI * 2);
      g.fillStyle = '#a86a42';
      g.fill();
      stroke(g, 1.1);
    }
    const face = () => shape(g, sym([[0, -6.8], [5, -6.2], [7.5, -2.4], [7.5, 2.2], [5.8, 5.9], [3, 8.1], [0, 8.7]]));
    face();
    g.fillStyle = radial(g, '#dba77a', '#b0744a', '#7c482a', 9);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, -7, 8, 3.4, '60,30,15', 0.5);
    soft(g, 7.4, 2, 2.6, 6, '70,35,20', 0.35);
    soft(g, -2.6, 2.6, 2.4, 1.6, '255,200,150', 0.25);
    g.restore();
    face();
    stroke(g, 1.6);
    // curls falling over the hairline
    for (const [x, y, r] of [[-5, -5.6, 1.7], [-2.6, -6.6, 1.8], [0, -6.9, 1.8], [2.6, -6.6, 1.8], [5, -5.6, 1.7]]) curl(x, y, r);
    // hoop earring
    g.beginPath();
    g.arc(7.9, 4.1, 1.2, 0, Math.PI * 2);
    stroke(g, 1.1);
    stroke(g, 0.5, '#ffc93c');
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 1.5, -2.9);
      g.quadraticCurveTo(s * 3.2, -4, s * 5, -2.9);
      stroke(g, 0.8, '#2a1a14');
    }
    orb(g, -3, -0.7, 2, 2.2, '#c98a5e', true, 0.1);
    orb(g, 3, -0.7, 2, 2.2, '#c98a5e', true, 0.1);
    // nose
    g.beginPath();
    g.moveTo(-1, 1.7);
    g.quadraticCurveTo(-0.5, 2.6, 0, 2.3);
    g.quadraticCurveTo(0.5, 2.6, 1, 1.7);
    stroke(g, 0.6, 'rgba(70,35,20,0.85)');
    shine(g, -0.2, 1, 0.35, 0.7, 0, 0.3);
    g.fillStyle = 'rgba(70,35,20,0.5)';
    for (const [fx, fy] of [[-4.4, 1.6], [-3.4, 2.3], [-5.2, 2.5], [4.4, 1.6], [3.4, 2.3], [5.2, 2.5]]) {
      g.beginPath();
      g.arc(fx, fy, 0.22, 0, Math.PI * 2);
      g.fill();
    }
    blush(g, 4.8, 3.2, 'rgba(230,90,80,0.4)');
    // smile with a little lip colour and teeth showing
    g.beginPath();
    g.moveTo(-2.6, 4.2);
    g.quadraticCurveTo(0, 5, 2.6, 4.2);
    g.quadraticCurveTo(1.6, 6.8, 0, 6.8);
    g.quadraticCurveTo(-1.6, 6.8, -2.6, 4.2);
    g.closePath();
    g.fillStyle = '#7a2a34';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#ffffff';
    g.fillRect(-3, 4, 6, 1.3);
    g.restore();
    stroke(g, 0.8);
    g.beginPath();
    g.moveTo(-1.4, 7.2);
    g.quadraticCurveTo(0, 7.7, 1.4, 7.2);
    stroke(g, 0.4, 'rgba(60,25,20,0.5)');
    // headset: band over the curls, a padded earcup and a boom mic
    g.beginPath();
    g.moveTo(-8.8, 0);
    g.bezierCurveTo(-10.4, -12.6, 10.4, -12.6, 8.8, 0);
    stroke(g, 2.2);
    stroke(g, 1.2, '#5f6878');
    g.beginPath();
    g.roundRect(-11, -1.6, 3.6, 6, 1.5);
    g.fillStyle = ball(g, '#7ff0e0', '#2a9d8f', '#17665c', 3.6, -9.2, 1.4);
    g.fill();
    stroke(g, 1.2);
    g.beginPath();
    g.roundRect(-10.2, -0.4, 2, 3.6, 0.9);
    g.fillStyle = '#17665c';
    g.fill();
    g.beginPath();
    g.moveTo(-9.2, 4.2);
    g.quadraticCurveTo(-8.6, 7.6, -4.6, 6.6);
    stroke(g, 1.3);
    stroke(g, 0.6, '#9aa4b5');
    g.beginPath();
    g.ellipse(-4.2, 6.5, 1.1, 0.85, -0.2, 0, Math.PI * 2);
    g.fillStyle = '#2b2540';
    g.fill();
    stroke(g, 0.6);
  },
};

// A big glossy almond eye, its outer corner tilted up by `tilt`, with a coloured glow low in it.
// `side` is 1 for the left eye and -1 for the right, which mirrors it.
function almond(g: Ctx, x: number, y: number, w: number, h: number, tilt: number, tint: string, side: number) {
  const outline = () => {
    g.beginPath();
    g.moveTo(-w, h * 0.15);
    g.bezierCurveTo(-w * 0.85, -h * 1.2, w * 0.7, -h * 1.25, w, -h * 0.2);
    g.bezierCurveTo(w * 0.85, h * 1.15, -w * 0.7, h * 1.2, -w, h * 0.15);
    g.closePath();
  };
  g.save();
  g.translate(x, y);
  g.scale(side, 1);
  g.rotate(tilt);
  outline();
  const gr = g.createRadialGradient(0, -h * 0.3, 0.2, 0, 0, w * 1.1);
  gr.addColorStop(0, '#4a3f6b');
  gr.addColorStop(1, INK);
  g.fillStyle = gr;
  g.fill();
  g.save();
  g.clip();
  g.globalAlpha = 0.55;
  g.fillStyle = tint;
  g.beginPath();
  g.ellipse(0, h * 1.0, w * 0.85, h * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  outline();
  stroke(g, 0.6);
  g.restore();
  // highlights stay upper left on both eyes, as if lit from the same side
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(x - w * 0.3, y - h * 0.38, w * 0.34, h * 0.3, -0.4, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + w * 0.35, y + h * 0.35, w * 0.13, 0, Math.PI * 2);
  g.fill();
}

// Lime skin with a pale light top left, shaded at the chin and right side, and an ink outline.
function zibSkin(g: Ctx, path: () => void, r: number) {
  path();
  g.fillStyle = radial(g, '#e6ffd2', '#97e27f', '#4f9f48', r);
  g.fill();
  g.save();
  g.clip();
  soft(g, 0, r * 1.05, r * 0.9, r * 0.4, '30,90,50', 0.4);
  soft(g, r * 1.05, 0, r * 0.4, r * 0.9, '30,100,60', 0.3);
  g.restore();
  path();
  stroke(g, 1.7);
}

// Zib: a soft round head, big tilted almond eyes, freckles under them, rosy cheeks, a happy
// smile, and two short antennae that curl over at the tips into glowing bulbs.
function zibAntennae(g: Ctx) {
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(sd * 2.6, -7.2);
    g.bezierCurveTo(sd * 3, -11, sd * 7.4, -11.4, sd * 6.6, -9);
    g.quadraticCurveTo(sd * 6, -7.6, sd * 5, -9.2);
    cord(g, 0.95, '#6fc060');
    g.save();
    g.shadowColor = '#ffd23c';
    g.shadowBlur = 3;
    g.beginPath();
    g.arc(sd * 5.2, -10.6, 1.55, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#fff6c4', '#ffc93c', '#c9861a', 1.55, sd * 5.2, -10.6);
    g.fill();
    g.restore();
    stroke(g, 0.8);
    shine(g, sd * 5.2 - 0.5, -11.1, 0.5, 0.3, -0.5, 0.9);
  }
}

const zibHead = (g: Ctx) => () => shape(g, sym([[0, -8], [5.6, -7], [8.6, -2.6], [8.4, 2.6], [5.6, 6.6], [0, 7.8]]));

function zibFace(g: Ctx) {
  zibAntennae(g);
  const head = zibHead(g);
  zibSkin(g, head, 9);
  g.save();
  head();
  g.clip();
  soft(g, 0, 4.4, 4.4, 2.6, '230,255,210', 0.45);
  for (const [x, y, r] of [[-6.2, 1.6, 0.4], [-5.3, 2.4, 0.35], [-6.6, 2.8, 0.3], [6.2, 1.6, 0.4], [5.3, 2.4, 0.35], [6.6, 2.8, 0.3]]) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(50,130,60,0.6)';
    g.fill();
  }
  g.restore();
  almond(g, -3.5, -0.5, 2.6, 2.3, 0.38, '#7fe3ff', 1);
  almond(g, 3.5, -0.5, 2.6, 2.3, 0.38, '#7fe3ff', -1);
  blush(g, 5.4, 3.3, 'rgba(255,140,120,0.35)');
  smile(g, 4.6, 2.3);
  shine(g, -4, -5.4, 2.2, 0.9, -0.45, 0.45);
}

// The backs of residents' heads, drawn in the same space as their faces, light still from the
// upper left. Residents walking round the colony turn through them (see turning.ts).
const BACKS: Record<string, (g: Ctx) => void> = {
  // Zib from behind: the same antennae over a smooth green crown with a few darker freckles.
  zib(g) {
    zibAntennae(g);
    const head = zibHead(g);
    zibSkin(g, head, 9);
    g.save();
    head();
    g.clip();
    g.fillStyle = 'rgba(50,130,60,0.5)';
    for (const [x, y, r] of [[-2.4, -3.4, 0.5], [-1.2, -4.4, 0.35], [-3.4, -2.2, 0.32], [2.6, 1.8, 0.45], [3.6, 2.8, 0.3]]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    shine(g, -4, -5.4, 2.2, 0.9, -0.45, 0.45);
  },

  // Pip-9 from behind: the casing's back plate with a vented grille, a service hatch with four
  // screws, a cable port and the antenna and ear dials as from the front.
  pip(g) {
    g.beginPath();
    g.moveTo(0, -8.2);
    g.lineTo(0, -11.8);
    cord(g, 0.9, '#9aa4b5');
    g.save();
    g.shadowColor = '#ff6b6b';
    g.shadowBlur = 4;
    g.beginPath();
    g.arc(0, -13.2, 1.8, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#ffd0d0', '#ff6b6b', '#c23a3a', 1.8, 0, -13.2);
    g.fill();
    g.restore();
    stroke(g, 0.9);
    shine(g, -0.6, -13.8, 0.6, 0.35, -0.5, 0.9);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.roundRect(s * 9.4 - 1.9, -4.2, 3.8, 7.4, 1.4);
      g.fillStyle = ball(g, '#d5dbe3', '#8d98a7', '#55606d', 4, s * 9.4, -0.5);
      g.fill();
      stroke(g, 1.2);
    }
    const casing = () => {
      g.beginPath();
      g.moveTo(-5.6, -8.4);
      g.lineTo(5.6, -8.4);
      g.quadraticCurveTo(8.8, -8.2, 8.8, -5);
      g.lineTo(8.8, 3.8);
      g.quadraticCurveTo(8.6, 7.6, 4.8, 7.8);
      g.lineTo(-4.8, 7.8);
      g.quadraticCurveTo(-8.6, 7.6, -8.8, 3.8);
      g.lineTo(-8.8, -5);
      g.quadraticCurveTo(-8.8, -8.2, -5.6, -8.4);
      g.closePath();
    };
    casing();
    const body = g.createLinearGradient(-8, -8, 8, 8);
    body.addColorStop(0, '#e6ebf1');
    body.addColorStop(0.5, '#aab6c3');
    body.addColorStop(1, '#6d7a87');
    g.fillStyle = body;
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = 'rgba(29,20,51,0.14)';
    g.fillRect(-9, -9, 18, 2.6);
    g.fillRect(-9, 5, 18, 4);
    g.strokeStyle = 'rgba(29,20,51,0.4)';
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(-9, -6.4); g.lineTo(9, -6.4);
    g.moveTo(-9, 5); g.lineTo(9, 5);
    g.stroke();
    g.restore();
    casing();
    stroke(g, 1.7);
    // service hatch
    g.beginPath();
    g.roundRect(-5.6, -4.8, 11.2, 8.4, 1.6);
    g.fillStyle = '#9ba7b4';
    g.fill();
    stroke(g, 0.9);
    // vent slots across the top of the hatch
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.roundRect(-3.8, -3.6 + i * 1.3, 7.6, 0.6, 0.3);
      g.fillStyle = '#2b3442';
      g.fill();
    }
    // cable port with a lit ring
    g.beginPath();
    g.arc(0, 1.8, 1, 0, Math.PI * 2);
    g.fillStyle = '#2b3442';
    g.fill();
    g.save();
    g.shadowColor = '#5ae0ff';
    g.shadowBlur = 2;
    g.strokeStyle = '#5ae0ff';
    g.lineWidth = 0.4;
    g.stroke();
    g.restore();
    for (const [rx, ry] of [[-4.6, -3.8], [4.6, -3.8], [-4.6, 2.6], [4.6, 2.6]]) {
      g.beginPath();
      g.arc(rx, ry, 0.55, 0, Math.PI * 2);
      g.fillStyle = '#e6ecf2';
      g.fill();
      stroke(g, 0.35);
    }
    shine(g, -4.6, -7.4, 2.4, 0.5, 0, 0.7);
  },

  // Ela from behind: auburn hair gathered into the braid, the tips of her ears, and the back of
  // the straw hat with its ribbon going all the way round.
  ela(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 7.6, 1.2, 1.4, 2, s * 0.1, 0, Math.PI * 2);
      g.fillStyle = '#f0b892';
      g.fill();
      stroke(g, 1.1);
    }
    const head = () => shape(g, sym([[0, -6.8], [5, -6.2], [7.4, -2.4], [7.3, 2.4], [5.6, 6], [2.8, 7.6], [0, 8]]));
    head();
    g.fillStyle = ball(g, '#e08a4e', '#b25424', '#7a3414', 9, -2, -3);
    g.fill();
    g.save();
    g.clip();
    // strands sweeping down and across to the braid
    g.strokeStyle = 'rgba(110,44,16,0.55)';
    g.lineWidth = 0.45;
    for (const x of [-4.5, -2, 0.5, 3, 5.5]) {
      g.beginPath();
      g.moveTo(x, -6);
      g.quadraticCurveTo(x * 0.7, 1, -4.6 + x * 0.12, 6.4);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,190,140,0.35)';
    for (const x of [-3.2, -0.6]) {
      g.beginPath();
      g.moveTo(x, -5.6);
      g.quadraticCurveTo(x * 0.7, -1, -4 + x * 0.1, 2);
      g.stroke();
    }
    g.restore();
    head();
    stroke(g, 1.6);
    // the braid hangs from the nape over her right shoulder, the same one as from the front
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.ellipse(-5.4 - i * 0.6, 5 + i * 2.4, 1.9 - i * 0.15, 1.5, -0.4, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#d9733a', '#a8481e', '#6e2c10', 2, -5.4 - i * 0.6, 5 + i * 2.4);
      g.fill();
      stroke(g, 0.8);
    }
    g.beginPath();
    g.ellipse(-7.6, 14.4, 1.1, 0.8, -0.4, 0, Math.PI * 2);
    g.fillStyle = '#4fae5a';
    g.fill();
    stroke(g, 0.6);
    // the hat: brim, crown and ribbon
    g.beginPath();
    g.ellipse(0, -7, 13.5, 3.2, 0, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#fff0b8', '#f0cf72', '#c89a3a', 13, 0, -7);
    g.fill();
    stroke(g, 1.4);
    shape(g, sym([[0, -15.5], [4.6, -15], [6.6, -12], [6.8, -8]]));
    g.fillStyle = ball(g, '#fff0b8', '#f0cf72', '#c89a3a', 8, 0, -11);
    g.fill();
    stroke(g, 1.4);
    g.save();
    g.beginPath();
    g.rect(-7, -10.4, 14, 2.4);
    g.clip();
    shape(g, sym([[0, -15.5], [4.6, -15], [6.6, -12], [6.8, -8]]));
    g.fillStyle = '#4fae5a';
    g.fill();
    g.restore();
    g.strokeStyle = 'rgba(160,110,40,0.45)';
    g.lineWidth = 0.4;
    for (const yy of [-13.6, -12, -6.6, -5.6]) {
      g.beginPath();
      g.moveTo(-6, yy);
      g.lineTo(6, yy);
      g.stroke();
    }
    // the ribbon's tied ends trailing at the back
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 0.4, -8.4);
      g.quadraticCurveTo(s * 1.6, -6, s * 1.4, -3.6);
      g.lineTo(s * 2.6, -4.2);
      g.quadraticCurveTo(s * 2.4, -6.4, s * 1.2, -8.4);
      g.closePath();
      g.fillStyle = '#4fae5a';
      g.fill();
      stroke(g, 0.6);
    }
  },
  // Captain Mason from behind: close-cropped grey hair under the cap, the beard showing past the
  // jaw, and the cap's braided band going all the way round to a strap at the back.
  mason(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 8.5, 0.9, 1.6, 2.4, -s * 0.1, 0, Math.PI * 2);
      g.fillStyle = '#e8a985';
      g.fill();
      stroke(g, 1.2);
    }
    const head = () => shape(g, sym([[0, -8], [5.2, -7.4], [8.2, -3.6], [8.4, 1.6], [7.2, 5.8], [4, 8.9], [0, 9.7]]));
    head();
    g.fillStyle = radial(g, '#ffe3c9', '#f2c19a', '#c58a62', 9.5);
    g.fill();
    g.save();
    g.clip();
    for (const s of [-1, 1]) {
      shape(g, [[s * 9.6, 1.6], [s * 6.8, 6.4], [s * 4.4, 10.6], [s * 9.6, 10.6]], 0.6);
      g.fillStyle = radial(g, '#c2b9b2', '#978c85', '#665d58', 9, 0, 4);
      g.fill();
    }
    g.beginPath();
    g.moveTo(-9.4, -9);
    g.lineTo(9.4, -9);
    g.lineTo(9.4, 6.6);
    g.quadraticCurveTo(4.6, 7.4, 0, 9);
    g.quadraticCurveTo(-4.6, 7.4, -9.4, 6.6);
    g.closePath();
    g.fillStyle = radial(g, '#c2b9b2', '#978c85', '#665d58', 9, -2, -2);
    g.fill();
    for (let i = 0; i < 70; i++) {
      const a = i * 2.399;
      const r = Math.sqrt((i + 0.5) / 70) * 8.4;
      g.beginPath();
      g.arc(Math.cos(a) * r, -0.4 + Math.sin(a) * r * 0.7, 0.28, 0, Math.PI * 2);
      g.fillStyle = i % 3 ? 'rgba(70,62,60,0.2)' : 'rgba(240,235,230,0.3)';
      g.fill();
    }
    soft(g, -3, -1, 4, 3, '255,255,255', 0.18);
    g.restore();
    head();
    stroke(g, 1.6);
    // the cap from behind
    g.beginPath();
    g.moveTo(-9.2, -4.2);
    g.bezierCurveTo(-11, -10.4, -5, -11.8, 0, -11.8);
    g.bezierCurveTo(5, -11.8, 11, -10.4, 9.2, -4.2);
    g.closePath();
    g.fillStyle = radial(g, '#5265ad', '#2a3a6b', '#141d44', 11, -3, -10.5);
    g.fill();
    stroke(g, 1.5);
    g.beginPath();
    g.moveTo(-9.4, -8.2);
    g.quadraticCurveTo(0, -10, 9.4, -8.2);
    stroke(g, 0.4, 'rgba(255,255,255,0.22)');
    g.beginPath();
    g.moveTo(0, -11.6);
    g.lineTo(0, -6.2);
    stroke(g, 0.45, 'rgba(10,14,40,0.7)');
    g.beginPath();
    g.roundRect(-9.3, -6.1, 18.6, 2.5, 1);
    g.fillStyle = '#141d44';
    g.fill();
    stroke(g, 1.1);
    g.fillStyle = '#ffc93c';
    for (let x = -8; x <= 8; x += 1.6) {
      g.beginPath();
      g.ellipse(x, -4.85, 0.55, 0.32, 0.5, 0, Math.PI * 2);
      g.fill();
    }
    // the adjuster tab at the back of the band
    g.beginPath();
    g.roundRect(-1.5, -6.5, 3, 3.3, 0.6);
    g.fillStyle = '#2a3a6b';
    g.fill();
    stroke(g, 0.7);
    g.beginPath();
    g.arc(0, -4.85, 0.6, 0, Math.PI * 2);
    g.fillStyle = '#ffc93c';
    g.fill();
    stroke(g, 0.4);
    shine(g, -4, -9.8, 2, 0.6, -0.25, 0.4);
  },

  // Quill from behind: the mantle's back with its ringed spots, the fins, and the four tentacles
  // curling down, their suckers out of sight on the inner side.
  quill(g) {
    for (const [tx, ex, ey, c1, c2] of [[-5.4, -8.6, 12.6, -8, -5], [-2, -3.6, 13.6, -4, 0], [2, 3.6, 13.6, 4, 0], [5.4, 8.6, 12.6, 8, 5]]) {
      g.beginPath();
      g.moveTo(tx, 4.6);
      g.bezierCurveTo(tx + c1 * 0.3, 8.5, ex - c2 * 0.5, 10, ex, ey);
      g.quadraticCurveTo(ex + (tx < 0 ? 1.6 : -1.6), ey + 1.8, ex + (tx < 0 ? 2.2 : -2.2), ey - 0.4);
      stroke(g, 3.5);
      stroke(g, 2.3, '#9a70dc');
      stroke(g, 0.7, 'rgba(255,255,255,0.25)');
    }
    for (const s of [-1, 1]) {
      shape(g, [[s * 7.4, -6.4], [s * 10.8, -7.4], [s * 11, -3.4], [s * 8.2, -2]]);
      g.fillStyle = '#a682e6';
      g.fill();
      stroke(g, 1.3);
      g.beginPath();
      g.moveTo(s * 8.6, -4.6);
      g.lineTo(s * 10.2, -5.4);
      stroke(g, 0.45, 'rgba(60,30,110,0.6)');
    }
    const mantle = () => shape(g, sym([[0, -12.8], [4.6, -11.5], [7.8, -7], [8.7, -1.4], [7.8, 3.4], [5, 6], [0, 6.9]]));
    mantle();
    g.fillStyle = radial(g, '#e4d0ff', '#ad86ea', '#6c3eb8', 11, -3, -7);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 8, 8, 4, '70,30,130', 0.5);
    soft(g, 8.5, -3, 3.5, 9, '80,40,150', 0.35);
    for (const [sx, sy, sr] of [[3.6, -9.4, 1.2], [-1.6, -10.4, 0.9], [-4.6, -7.8, 1.1], [6.2, -5.4, 0.9], [-6.6, -3.4, 0.7], [0.6, -6.6, 1], [6.8, -1, 0.6], [-2.4, -2, 0.9], [2.8, 0.6, 0.7], [-4.6, 2.4, 0.6]]) {
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fillStyle = 'rgba(110,60,190,0.5)';
      g.fill();
      g.beginPath();
      g.arc(sx, sy, sr * 0.5, 0, Math.PI * 2);
      g.fillStyle = 'rgba(245,230,255,0.55)';
      g.fill();
    }
    g.restore();
    mantle();
    stroke(g, 1.7);
    shine(g, -3.6, -9.6, 2.4, 1, -0.6, 0.45);
  },

  // Barry from behind: round furry ears, the back of the head in layered fur with a longer
  // ruff at the nape, and the goggle strap with its buckle.
  grizz(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 6.5, -6.6, 3.3, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#b98050', '#7a4a26', '#4a2a14', 3.3, s * 6.5, -6.6);
      g.fill();
      stroke(g, 1.5);
    }
    const fur: P[] = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2 - Math.PI / 2;
      const cheek = Math.max(0, Math.cos(a)) ** 2 + Math.max(0, -Math.cos(a)) ** 2;
      const rad = (i % 2 ? 8.75 : 8.3) + cheek * 0.5;
      fur.push([Math.cos(a) * rad, 0.3 + Math.sin(a) * rad * 0.95]);
    }
    shape(g, fur, 1);
    g.fillStyle = radial(g, '#b88250', '#82522c', '#4e2b15', 9.5);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 8.5, 8, 3.5, '50,25,10', 0.5);
    for (let i = 0; i < 60; i++) {
      const a = i * 2.399;
      const rad = 2 + ((i * 37) % 64) / 10;
      const fx = Math.cos(a) * rad;
      const fy = Math.sin(a) * rad * 0.95;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + Math.cos(a) * 0.5, fy + 1);
      stroke(g, 0.32, i % 2 ? 'rgba(230,180,120,0.5)' : 'rgba(60,30,15,0.45)');
    }
    // the longer fur at the nape
    for (let x = -5; x <= 5; x += 1.25) {
      g.beginPath();
      g.moveTo(x - 0.6, 4.6);
      g.quadraticCurveTo(x, 7.4, x + 0.5, 4.6);
      stroke(g, 0.4, 'rgba(60,30,15,0.5)');
    }
    g.fillStyle = '#3a3150';
    g.fillRect(-10, -3.4, 20, 2.6);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(-10, -3.1, 20, 0.5);
    g.restore();
    shape(g, fur, 1);
    stroke(g, 1.6);
    g.beginPath();
    g.moveTo(-8.8, -3.4);
    g.lineTo(8.8, -3.4);
    g.moveTo(-8.8, -0.8);
    g.lineTo(8.8, -0.8);
    stroke(g, 0.5, 'rgba(20,15,30,0.7)');
    g.beginPath();
    g.roundRect(-1.4, -3.9, 2.8, 3.6, 0.6);
    g.fillStyle = '#d9a233';
    g.fill();
    stroke(g, 0.6);
    g.beginPath();
    g.moveTo(0, -3.2);
    g.lineTo(0, -1);
    stroke(g, 0.5, '#7a4d05');
    for (const dx of [-1.2, 0, 1.2]) {
      g.beginPath();
      g.moveTo(dx - 0.6, -7.6);
      g.quadraticCurveTo(dx, -10.2, dx + 0.7, -7.6);
      g.fillStyle = '#9a6436';
      g.fill();
      stroke(g, 0.7);
    }
  },

  // Fenn from behind: the backs of the tall ears with their dark tips, a russet head with the
  // white ruffs showing at the cheeks, the visor strap, and the brass ring on his right ear.
  fenn(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 2.4, -6.4);
      g.quadraticCurveTo(s * 4.6, -11.6, s * 6.4, -13.2);
      g.quadraticCurveTo(s * 8.6, -9.4, s * 8.2, -3.6);
      g.closePath();
      g.fillStyle = ball(g, '#f0a060', '#d8682a', '#983c16', 5, s * 5.6, -8);
      g.fill();
      stroke(g, 1.4);
      g.fillStyle = '#3a2418';
      g.beginPath();
      g.moveTo(s * 6.4, -13.2);
      g.quadraticCurveTo(s * 5.6, -12, s * 5.3, -11);
      g.quadraticCurveTo(s * 6.6, -11, s * 7.5, -11.4);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(s * 4.4, -7.2);
      g.quadraticCurveTo(s * 5.6, -9.6, s * 6.2, -10.6);
      stroke(g, 0.4, 'rgba(120,50,20,0.5)');
    }
    const head = sym([[0, -7.4], [4.8, -6.6], [7.7, -3.2], [8.7, 1], [6.6, 4.4], [3.2, 6.9], [0, 7.8]]);
    shape(g, head, 1);
    g.fillStyle = radial(g, '#ffb070', '#e06e2a', '#94391a', 9.5);
    g.fill();
    g.save();
    g.clip();
    for (const s of [-1, 1]) {
      shape(g, [[s * 9.6, 1.4], [s * 7.2, 2.6], [s * 8.2, 4.2], [s * 5.8, 5.4], [s * 6.6, 8.6], [s * 9.6, 8.6]], 0.6);
      g.fillStyle = '#fff6ea';
      g.fill();
    }
    soft(g, 0, 8.2, 6, 2.6, '120,50,20', 0.45);
    for (let i = 0; i < 26; i++) {
      const fx = -6.4 + ((i * 53) % 128) / 10;
      const fy = -6.2 + ((i * 29) % 120) / 10;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + 0.2, fy + 0.9);
      stroke(g, 0.3, i % 2 ? 'rgba(255,210,160,0.55)' : 'rgba(110,40,10,0.4)');
    }
    g.fillStyle = '#3a3150';
    g.fillRect(-9, -5.6, 18, 1.6);
    g.restore();
    shape(g, head, 1);
    stroke(g, 1.6);
    g.beginPath();
    g.roundRect(-1.3, -6, 2.6, 2.4, 0.5);
    g.fillStyle = '#9aa3b0';
    g.fill();
    stroke(g, 0.6);
    g.beginPath();
    g.arc(7.6, -4.4, 0.8, 0, Math.PI * 2);
    stroke(g, 0.9, '#d9a233');
  },

  // Lumi from behind: the same glowing star with its facets, the sparkles drifting round it.
  lumi(g) {
    const star = (ro: number, ri: number) => {
      const pts: P[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const rad = i % 2 ? ri : ro;
        pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }
      shape(g, pts, 0.45);
    };
    soft(g, 0, 0, 14, 14, '255,224,138', 0.4);
    g.save();
    g.shadowColor = '#ffe08a';
    g.shadowBlur = 8;
    star(10.2, 5);
    g.fillStyle = radial(g, '#fff8e0', '#ffd77a', '#f0902a', 10.5, 0, -1);
    g.fill();
    g.restore();
    g.save();
    g.clip();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a + 0.63) * 5, Math.sin(a + 0.63) * 5);
      g.lineTo(Math.cos(a) * 10.4, Math.sin(a) * 10.4);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,0.2)';
      g.fill();
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * 10.4, Math.sin(a) * 10.4);
      stroke(g, 0.3, 'rgba(210,120,20,0.35)');
    }
    soft(g, 0, 0.5, 6, 5.2, '255,255,255', 0.6);
    g.restore();
    star(10.2, 5);
    stroke(g, 1.5);
    star(7.6, 3.9);
    stroke(g, 0.35, 'rgba(255,255,255,0.6)');
    twinkle(g, 9.4, -6.4, 2);
    twinkle(g, -9.8, 2.8, 1.5);
    twinkle(g, 8.2, 7, 1.2);
    twinkle(g, -7.4, -8.6, 1, '#fff3c4');
    g.fillStyle = '#ffffff';
    for (const [sx, sy] of [[11, 0.5], [-10.6, -3.4], [-3.5, 10.6], [4.6, -10.6]]) {
      g.beginPath();
      g.arc(sx, sy, 0.35, 0, Math.PI * 2);
      g.fill();
    }
  },

  // Vex from behind: the helmet shell with the centre stripe running over the top, the cheek
  // flashes wrapping round, two rear vents, the pivot bolts and a padded neck roll.
  vex(g) {
    const shell = () => shape(g, sym([[0, -9], [5.2, -8.3], [8.5, -4.6], [9, 0.6], [7.7, 5.2], [4.4, 8], [0, 8.5]]));
    shell();
    g.fillStyle = radial(g, '#ffd9b0', '#ff8f3a', '#b3460f', 9.5);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 9.5, 8, 4, '90,30,5', 0.5);
    g.fillStyle = '#ffffff';
    g.fillRect(-1.7, -10, 3.4, 20);
    g.fillStyle = '#2a2148';
    g.fillRect(-2.4, -10, 0.7, 20);
    g.fillRect(1.7, -10, 0.7, 20);
    for (const s of [-1, 1]) {
      g.fillStyle = '#2a2148';
      g.beginPath();
      g.moveTo(s * 9.4, 2);
      g.lineTo(s * 6, 1.6);
      g.lineTo(s * 6.4, 2.8);
      g.lineTo(s * 9.4, 3.2);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(s * 9.4, 4.2);
      g.lineTo(s * 6.8, 3.8);
      g.lineTo(s * 7, 4.6);
      g.lineTo(s * 9.4, 5);
      g.closePath();
      g.fill();
    }
    g.fillStyle = 'rgba(29,20,51,0.7)';
    for (const s of [-1, 1]) {
      for (const k of [0, 1]) {
        g.beginPath();
        g.roundRect(s * 4.4 - 1.2, -2.6 + k * 1.3, 2.4, 0.7, 0.3);
        g.fill();
      }
    }
    // the padded neck roll
    g.beginPath();
    g.moveTo(-9, 5.4);
    g.quadraticCurveTo(0, 3.8, 9, 5.4);
    g.lineTo(9, 10);
    g.lineTo(-9, 10);
    g.closePath();
    g.fillStyle = '#2a2148';
    g.fill();
    g.beginPath();
    g.moveTo(-7, 5.6);
    g.quadraticCurveTo(0, 4.4, 7, 5.6);
    stroke(g, 0.4, 'rgba(255,255,255,0.3)');
    g.restore();
    shell();
    stroke(g, 1.7);
    g.beginPath();
    g.moveTo(-7.9, 4.9);
    g.quadraticCurveTo(0, 3.4, 7.9, 4.9);
    stroke(g, 0.8);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 8.3, -0.6, 1.15, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#f1f5f9', '#9aa4b5', '#55606d', 1.15, s * 8.3, -0.6);
      g.fill();
      stroke(g, 0.6);
    }
    shine(g, -4.4, -6.8, 2.6, 0.9, -0.55, 0.55);
  },

  // Wallace from behind: a bald crown with a shine, the grey fringe going round the back of his
  // head, and the goggle strap with its buckle.
  wallace(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 8.4, 1, 1.6, 2.4, -s * 0.1, 0, Math.PI * 2);
      g.fillStyle = '#e0a07c';
      g.fill();
      stroke(g, 1.2);
    }
    const head = () => shape(g, sym([[0, -9], [5.4, -8.4], [8.2, -4], [8.2, 1.8], [6.8, 6], [3.6, 8.6], [0, 9.2]]));
    head();
    g.fillStyle = radial(g, '#ffd9bd', '#e8aa84', '#b5714e', 10);
    g.fill();
    // the fringe covers the lower back of the head down to the nape
    g.save();
    head();
    g.clip();
    g.beginPath();
    g.moveTo(-10, -2.2);
    g.quadraticCurveTo(0, 0.6, 10, -2.2);
    g.lineTo(10, 11);
    g.lineTo(-10, 11);
    g.closePath();
    g.fillStyle = radial(g, '#e6e1da', '#bdb6ae', '#857d76', 9, -2, 2);
    g.fill();
    for (let i = 0; i < 40; i++) {
      const x = ((i * 37) % 17) - 8.5;
      const y = 1 + ((i * 23) % 9);
      g.beginPath();
      g.arc(x, y, 0.28, 0, Math.PI * 2);
      g.fillStyle = i % 3 ? 'rgba(90,82,78,0.22)' : 'rgba(255,255,255,0.35)';
      g.fill();
    }
    g.restore();
    head();
    stroke(g, 1.6);
    // its top edge: a row of grey tufts round the back of the head from ear to ear
    for (let k = -4; k <= 4; k++) {
      const x = k * 1.8;
      const y = -1.6 + (1 - (x / 8.6) ** 2) * 1.6 + (k % 2 ? 0.6 : 0);
      const r = 2 + (k % 2 ? 0 : 0.25);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#f4f1ea', '#c9c3bc', '#8f8780', r, x, y);
      g.fill();
      stroke(g, 0.8);
    }
    for (const s of [-1, 1]) {
      for (const [x, y, r] of [[8.6, -3.2, 1.8], [9.2, -1, 1.6], [8, -5, 1.5]]) {
        g.beginPath();
        g.arc(s * x, y, r, 0, Math.PI * 2);
        g.fillStyle = ball(g, '#f4f1ea', '#c9c3bc', '#8f8780', r, s * x, y);
        g.fill();
        stroke(g, 0.8);
      }
    }
    g.beginPath();
    g.moveTo(-8.4, -6.6);
    g.quadraticCurveTo(0, -5.2, 8.4, -6.6);
    cord(g, 1.6, '#3a3550');
    g.beginPath();
    g.roundRect(-1.3, -7.1, 2.6, 2.1, 0.4);
    g.fillStyle = '#9aa3b0';
    g.fill();
    stroke(g, 0.6);
    shine(g, -2.4, -6.4, 2.8, 1.1, -0.3, 0.45);
  },

  // Nim from behind: the feathered antennae, a round lilac head with fuzz at the cheeks, and
  // the trader's cap with its band, the tassel hanging down the other side.
  nim(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 2, -7);
      g.quadraticCurveTo(s * 4, -13, s * 7.6, -14.6);
      cord(g, 0.7, '#8a6ac0');
      for (let k = 0; k < 5; k++) {
        const u = 0.35 + k * 0.15;
        const bx = s * (2 + 5.6 * u), by = -7 - 7.6 * u;
        g.beginPath();
        g.ellipse(bx + s * 1.2, by - 0.6, 1.6, 0.6, s * -0.7, 0, Math.PI * 2);
        g.fillStyle = '#e4c8f8';
        g.fill();
        stroke(g, 0.45);
      }
    }
    const head = () => shape(g, sym([[0, -8.4], [5.8, -7.6], [8.8, -3], [8.6, 2.6], [6.4, 6.8], [3, 8.6], [0, 9]]));
    head();
    g.fillStyle = radial(g, '#eedcff', '#c09cf6', '#8460c0', 10);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 9, 5, 2.4, '70,40,120', 0.35);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let k = 0; k < 24; k++) {
      const a = Math.PI * (0.08 + (k / 23) * 0.84);
      g.beginPath();
      g.arc(Math.cos(a) * 8, Math.sin(a) * 8, 0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    head();
    stroke(g, 1.6);
    g.beginPath();
    g.moveTo(-7.4, -5.6);
    g.quadraticCurveTo(0, -14, 7.4, -5.6);
    g.quadraticCurveTo(0, -4.2, -7.4, -5.6);
    g.closePath();
    g.fillStyle = ball(g, '#ffd08a', '#e08a2a', '#a8581a', 8, 0, -9);
    g.fill();
    stroke(g, 1.2);
    g.beginPath();
    g.moveTo(-7.2, -5.9);
    g.quadraticCurveTo(0, -4.8, 7.2, -5.9);
    cord(g, 0.9, '#4ecdc4');
    g.beginPath();
    g.moveTo(0, -10.2);
    g.quadraticCurveTo(-2.6, -10.6, -3.4, -8);
    cord(g, 0.5, '#ffd166');
    g.beginPath();
    g.arc(-3.5, -7.4, 0.9, 0, Math.PI * 2);
    g.fillStyle = '#ffd166';
    g.fill();
    stroke(g, 0.5);
  },

  // The Navigator from behind: the back of the deep hood, its folds gathering to the peak, the
  // gold-stitched hem along the bottom and a small gold star sewn below the peak.
  navigator(g) {
    const cloak = () => {
      g.beginPath();
      g.moveTo(0, -12.4);
      g.bezierCurveTo(8.6, -11.6, 10.4, -4, 10.3, 2);
      g.bezierCurveTo(10.3, 7.5, 6, 10.2, 0, 10.2);
      g.bezierCurveTo(-6, 10.2, -10.3, 7.5, -10.3, 2);
      g.bezierCurveTo(-10.4, -4, -8.6, -11.6, 0, -12.4);
      g.closePath();
    };
    cloak();
    g.fillStyle = radial(g, '#6a65bd', '#322e63', '#141230', 13.5, -3, -8);
    g.fill();
    g.save();
    cloak();
    g.clip();
    for (const [x0, x1] of [[-1.6, -6.4], [1.6, 6.4], [-4, -9.6], [4, 9.6], [0, 0]]) {
      g.beginPath();
      g.moveTo(x0 * 0.3, -11);
      g.quadraticCurveTo(x0, -2, x1, 10.4);
      stroke(g, 0.8, 'rgba(8,6,26,0.6)');
      g.beginPath();
      g.moveTo(x0 * 0.3 + 0.55, -10.6);
      g.quadraticCurveTo(x0 + 0.55, -2, x1 + 0.55, 10.4);
      stroke(g, 0.3, 'rgba(170,160,255,0.35)');
    }
    g.beginPath();
    g.moveTo(-11, 6.4);
    g.quadraticCurveTo(0, 9.6, 11, 6.4);
    g.lineTo(11, 11);
    g.lineTo(-11, 11);
    g.closePath();
    g.fillStyle = '#221d4f';
    g.fill();
    g.beginPath();
    g.moveTo(-11, 6.4);
    g.quadraticCurveTo(0, 9.6, 11, 6.4);
    stroke(g, 0.7, '#d9a233');
    g.setLineDash([0.45, 0.75]);
    g.beginPath();
    g.moveTo(-11, 7.4);
    g.quadraticCurveTo(0, 10.6, 11, 7.4);
    stroke(g, 0.4, '#ffd98a');
    g.setLineDash([]);
    g.restore();
    cloak();
    stroke(g, 1.7);
    g.save();
    g.shadowColor = '#ffd166';
    g.shadowBlur = 4;
    twinkle(g, 0, -6.4, 1.6, '#ffd166');
    g.restore();
    twinkle(g, 0, -6.4, 0.6, '#fff6d6');
    shine(g, -4.4, -8.6, 2.6, 1, -0.6, 0.3);
  },
};

// Residents' heads from their right side, facing right, in the same space as their faces.
const SIDES: Record<string, (g: Ctx) => void> = {
  // Zib in profile: the far antenna a shade darker behind the near one, the round head with a
  // soft chin, one almond eye near the front, a freckled cheek and the end of the smile.
  zib(g) {
    for (const [ox, dim] of [[-1.3, true], [0, false]] as [number, boolean][]) {
      g.beginPath();
      g.moveTo(ox - 0.4, -7.4);
      g.bezierCurveTo(ox - 0.8, -11, ox + 1.4, -12.6, ox + 2.6, -11);
      g.quadraticCurveTo(ox + 2.9, -10, ox + 2.1, -9.6);
      cord(g, 0.95, dim ? '#5aa64e' : '#6fc060');
      g.save();
      g.shadowColor = '#ffd23c';
      g.shadowBlur = 3;
      g.beginPath();
      g.arc(ox + 1.7, -10.7, 1.55, 0, Math.PI * 2);
      g.fillStyle = dim ? ball(g, '#f2e6a8', '#e0b030', '#a87012', 1.55, ox + 1.7, -10.7) : ball(g, '#fff6c4', '#ffc93c', '#c9861a', 1.55, ox + 1.7, -10.7);
      g.fill();
      g.restore();
      stroke(g, 0.8);
      shine(g, ox + 1.2, -11.2, 0.5, 0.3, -0.5, 0.9);
    }
    const head = () => shape(g, [[0, -8], [5.4, -7], [8.3, -3], [8.7, 1.6], [6.6, 6.2], [2, 7.8], [-3.4, 7.4], [-7.4, 4.4], [-8.6, -1], [-6, -6.4]]);
    zibSkin(g, head, 9);
    g.save();
    head();
    g.clip();
    soft(g, 4, 4.4, 3.2, 2.4, '230,255,210', 0.45);
    for (const [x, y, r] of [[2.6, 1.8, 0.4], [3.5, 2.6, 0.35], [2.2, 2.9, 0.3]]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(50,130,60,0.6)';
      g.fill();
    }
    g.beginPath();
    g.moveTo(-4.2, 6.6);
    g.quadraticCurveTo(-2, 5.6, 0.4, 6.8);
    stroke(g, 0.6, 'rgba(40,110,50,0.6)');
    g.restore();
    g.save();
    g.translate(5.5, -0.5);
    g.scale(0.62, 1);
    almond(g, 0, 0, 2.6, 2.3, 0.38, '#7fe3ff', 1);
    g.restore();
    g.fillStyle = 'rgba(255,140,120,0.35)';
    g.beginPath();
    g.ellipse(5, 3.3, 1.3, 1, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(6.5, 2.5);
    g.quadraticCurveTo(7.5, 3.7, 8.5, 2.3);
    stroke(g, 1.1);
    shine(g, -1.6, -5.6, 2.2, 0.9, -0.3, 0.45);
  },

  // Pip-9 in profile: the casing's narrower side with its seams, the round-cornered ear dial and
  // its light, the edge of the screen bezel glowing at the front, and the antenna on top.
  pip(g) {
    g.beginPath();
    g.moveTo(-0.4, -8.2);
    g.lineTo(-0.4, -11.8);
    cord(g, 0.9, '#9aa4b5');
    g.save();
    g.shadowColor = '#ff6b6b';
    g.shadowBlur = 4;
    g.beginPath();
    g.arc(-0.4, -13.2, 1.8, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#ffd0d0', '#ff6b6b', '#c23a3a', 1.8, -0.4, -13.2);
    g.fill();
    g.restore();
    stroke(g, 0.9);
    shine(g, -1, -13.8, 0.6, 0.35, -0.5, 0.9);
    const casing = () => {
      g.beginPath();
      g.roundRect(-7.4, -8.4, 14.8, 16.2, 3.2);
    };
    casing();
    const body = g.createLinearGradient(-7, -8, 7, 8);
    body.addColorStop(0, '#e9eef4');
    body.addColorStop(0.5, '#b1bcc8');
    body.addColorStop(1, '#707d8a');
    g.fillStyle = body;
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = 'rgba(29,20,51,0.14)';
    g.fillRect(-8, -9, 16, 2.6);
    g.fillRect(-8, 5, 16, 4);
    g.strokeStyle = 'rgba(29,20,51,0.4)';
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(-8, -6.4); g.lineTo(8, -6.4);
    g.moveTo(-8, 5); g.lineTo(8, 5);
    g.stroke();
    // the screen bezel's edge along the front
    g.fillStyle = '#3a4456';
    g.fillRect(5.6, -5.5, 2.2, 9.6);
    g.save();
    g.shadowColor = '#5ae0ff';
    g.shadowBlur = 3;
    g.fillStyle = '#5ae0ff';
    g.fillRect(6.9, -4.4, 0.6, 7.4);
    g.restore();
    g.fillStyle = '#2b3442';
    g.fillRect(5.4, 5.5, 2.4, 1.7);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(-6.9, -6, 0.5, 10.6);
    g.restore();
    casing();
    stroke(g, 1.7);
    g.beginPath();
    g.moveTo(5.6, -5.5);
    g.lineTo(5.6, 4.1);
    stroke(g, 0.8);
    // the ear dial
    g.beginPath();
    g.roundRect(-3.4, -4.2, 5.6, 7.4, 1.8);
    g.fillStyle = ball(g, '#d5dbe3', '#8d98a7', '#55606d', 4.5, -0.6, -0.5);
    g.fill();
    stroke(g, 1.2);
    g.beginPath();
    g.arc(-0.6, -0.5, 1.9, 0, Math.PI * 2);
    g.fillStyle = '#c3ccd6';
    g.fill();
    stroke(g, 0.6);
    g.beginPath();
    g.arc(-0.6, -0.5, 1.1, 0, Math.PI * 2);
    g.fillStyle = '#ff9f43';
    g.fill();
    stroke(g, 0.6);
    for (const [rx, ry] of [[-5.9, -7.3], [4.2, -7.3], [-5.9, 6.4], [4.2, 6.4]]) {
      g.beginPath();
      g.arc(rx, ry, 0.75, 0, Math.PI * 2);
      g.fillStyle = '#e6ecf2';
      g.fill();
      stroke(g, 0.45);
    }
    shine(g, -3.6, -7.4, 2.4, 0.5, 0, 0.7);
  },

  // Ela in profile: the braid hanging behind her neck, auburn hair over the back of the head and
  // round her ear, her face in profile with a small nose and an open smile, one eye with lashes,
  // freckles, and the sun hat with its ribbon ends trailing at the back.
  ela(g) {
    for (let i = 0; i < 4; i++) {
      const bx = -4.4 - i * 0.35;
      const by = 6 + i * 2.4;
      g.beginPath();
      g.ellipse(bx, by, 1.9 - i * 0.15, 1.5, 0.2, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#d9733a', '#a8481e', '#6e2c10', 2, bx, by);
      g.fill();
      stroke(g, 0.8);
    }
    const head = () => shape(g, [[0, -6.8], [4.6, -6.2], [6.6, -3.6], [7, -1.4], [8.3, 0.9], [7.2, 1.9], [7.5, 3.2], [7, 4.2], [6.8, 5.6], [4.6, 7.6], [1, 8.3], [-3.4, 7], [-6.6, 3.6], [-7.2, -1.2], [-5.4, -5.4]], 0.9);
    head();
    g.fillStyle = radial(g, '#ffe6d2', '#f5c4a0', '#cf8f68', 9, 2, -3);
    g.fill();
    g.save();
    g.clip();
    // hair over the crown and the back of the head, and the fringe under the brim
    g.beginPath();
    g.moveTo(8, -8);
    g.lineTo(8, -5.2);
    g.quadraticCurveTo(5.6, -3.8, 3.4, -4.6);
    g.quadraticCurveTo(1.2, -3.4, 0.9, -0.4);
    g.quadraticCurveTo(1.2, 3.8, -1.6, 6.4);
    g.quadraticCurveTo(-3, 8, -4, 9);
    g.lineTo(-9, 9);
    g.lineTo(-9, -8);
    g.closePath();
    g.fillStyle = ball(g, '#e08a4e', '#b25424', '#7a3414', 9, -2, -3);
    g.fill();
    g.strokeStyle = 'rgba(110,44,16,0.55)';
    g.lineWidth = 0.45;
    for (const k of [0, 1, 2]) {
      g.beginPath();
      g.moveTo(1 - k * 2.2, -5.6);
      g.quadraticCurveTo(-1.4 - k * 2, 0, -3.6 - k * 0.6, 6.4);
      g.stroke();
    }
    soft(g, 6.4, 3, 2, 4, '160,90,60', 0.25);
    g.restore();
    head();
    stroke(g, 1.6);
    // the ear, with hair tucked behind it
    g.beginPath();
    g.ellipse(-0.2, 1.2, 1.5, 2.1, 0.15, 0, Math.PI * 2);
    g.fillStyle = '#f0b892';
    g.fill();
    stroke(g, 1.1);
    g.beginPath();
    g.arc(-0.1, 1.3, 0.8, -1.2, 1.6);
    stroke(g, 0.5, 'rgba(160,90,60,0.8)');
    g.beginPath();
    g.moveTo(3.6, -2.9);
    g.quadraticCurveTo(4.9, -3.7, 6.3, -2.9);
    stroke(g, 0.7, '#7a3414');
    orb(g, 5, -0.5, 1.25, 2.2, '#5aa05a', true, 0.25);
    g.fillStyle = 'rgba(170,90,50,0.6)';
    for (const [fx, fy] of [[3.4, 1.9], [4.4, 2.6], [5.4, 1.9], [3, 2.9], [6.6, 1.2]]) {
      g.beginPath();
      g.arc(fx, fy, 0.24, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(240,110,110,0.45)';
    g.beginPath();
    g.ellipse(4.4, 3.4, 1.4, 1, 0, 0, Math.PI * 2);
    g.fill();
    // open smile seen from the side
    g.beginPath();
    g.moveTo(5.8, 3.2);
    g.quadraticCurveTo(6.6, 4.6, 7.5, 3.3);
    g.closePath();
    g.fillStyle = '#5a1f33';
    g.fill();
    stroke(g, 0.8);
    // the hat: brim, crown and ribbon, its tied ends hanging off the back
    for (const k of [0, 1]) {
      g.beginPath();
      g.moveTo(-5.6, -8.4);
      g.quadraticCurveTo(-7.4 - k, -6.4, -7.2 - k * 1.4, -3.4 + k * 0.6);
      g.lineTo(-6.2 - k * 1.4, -3.6 + k * 0.6);
      g.quadraticCurveTo(-6.2 - k, -6.2, -4.8, -8.4);
      g.closePath();
      g.fillStyle = k ? '#3f9a4a' : '#4fae5a';
      g.fill();
      stroke(g, 0.6);
    }
    g.beginPath();
    g.ellipse(0.4, -7, 13.5, 3.2, 0, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#fff0b8', '#f0cf72', '#c89a3a', 13, 0.4, -7);
    g.fill();
    stroke(g, 1.4);
    shape(g, sym([[0, -15.5], [4.6, -15], [6.6, -12], [6.8, -8]]));
    g.fillStyle = ball(g, '#fff0b8', '#f0cf72', '#c89a3a', 8, 0, -11);
    g.fill();
    stroke(g, 1.4);
    g.save();
    g.beginPath();
    g.rect(-7, -10.4, 14, 2.4);
    g.clip();
    shape(g, sym([[0, -15.5], [4.6, -15], [6.6, -12], [6.8, -8]]));
    g.fillStyle = '#4fae5a';
    g.fill();
    g.restore();
    g.strokeStyle = 'rgba(160,110,40,0.45)';
    g.lineWidth = 0.4;
    for (const yy of [-13.6, -12, -6.6, -5.6]) {
      g.beginPath();
      g.moveTo(-6, yy);
      g.lineTo(6, yy);
      g.stroke();
    }
  },
  // Captain Mason in profile: the beard along the jaw, a strong nose over the moustache, one eye
  // under a bushy brow, cropped grey hair behind the ear and the cap with its peak jutting out.
  mason(g) {
    const head = () => shape(g, [[0, -8], [5, -7.4], [7.6, -4], [8.2, -1.6], [9.8, 1.4], [8.4, 2.8], [9, 5], [8.2, 8.2], [4.6, 10], [0.4, 9.4], [-4, 7.6], [-7.4, 4.2], [-8.4, -0.6], [-6.6, -5.4]], 0.9);
    head();
    g.fillStyle = radial(g, '#ffe3c9', '#f2c19a', '#c58a62', 9.5, 3, -2);
    g.fill();
    g.save();
    g.clip();
    // cropped hair behind the ear
    g.beginPath();
    g.moveTo(-2.2, -5);
    g.quadraticCurveTo(-3, 1, -3.6, 5.4);
    g.quadraticCurveTo(-6, 4.8, -10, 6);
    g.lineTo(-10, -5);
    g.closePath();
    g.fillStyle = radial(g, '#c2b9b2', '#978c85', '#665d58', 8, -4, -2);
    g.fill();
    // sideburn and beard down the jaw to the chin
    g.beginPath();
    g.moveTo(-1.8, -4.6);
    g.lineTo(0.8, -4.6);
    g.quadraticCurveTo(1.2, 1.4, 4.4, 3.6);
    g.quadraticCurveTo(6.6, 4.6, 8.6, 4.2);
    g.lineTo(11, 4.2);
    g.lineTo(11, 11);
    g.lineTo(-4, 11);
    g.quadraticCurveTo(-1.8, 4, -1.8, -4.6);
    g.closePath();
    g.fillStyle = radial(g, '#c2b9b2', '#978c85', '#665d58', 9, 3, 4);
    g.fill();
    for (let i = 0; i < 18; i++) {
      const x0 = -0.6 + (i % 9) * 1.1;
      const y0 = 3.6 + Math.floor(i / 9) * 2.6 + (i % 3) * 0.4;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 + 0.2, y0 + 0.9, x0 - 0.1, y0 + 1.7);
      stroke(g, 0.35, i % 2 ? 'rgba(240,235,230,0.7)' : 'rgba(70,62,60,0.6)');
    }
    soft(g, 5.6, 0.6, 1.8, 1.2, '150,80,60', 0.3);
    g.restore();
    head();
    stroke(g, 1.6);
    g.beginPath();
    g.moveTo(0.8, -4.6);
    g.quadraticCurveTo(1.2, 1.4, 4.4, 3.6);
    g.quadraticCurveTo(6.6, 4.6, 8.6, 4.2);
    stroke(g, 0.6, 'rgba(70,58,54,0.7)');
    g.beginPath();
    g.ellipse(-0.6, 0.9, 1.5, 2.3, 0.1, 0, Math.PI * 2);
    g.fillStyle = '#e8a985';
    g.fill();
    stroke(g, 1.1);
    g.beginPath();
    g.arc(-0.4, 1, 0.8, -1.3, 1.5);
    stroke(g, 0.45, 'rgba(120,60,40,0.7)');
    // nostril and the moustache curling back under the nose
    g.beginPath();
    g.arc(8.6, 1.9, 0.55, 0.4, 3.4);
    stroke(g, 0.45, 'rgba(120,60,40,0.8)');
    g.beginPath();
    g.moveTo(9.2, 2.9);
    g.quadraticCurveTo(7.4, 2.4, 5.4, 4);
    g.quadraticCurveTo(5.2, 4.8, 6, 4.6);
    g.quadraticCurveTo(7.6, 4.4, 9.4, 4.2);
    g.closePath();
    g.fillStyle = '#8f847e';
    g.fill();
    stroke(g, 0.7);
    g.beginPath();
    g.moveTo(8.9, 5.3);
    g.quadraticCurveTo(8.2, 5.7, 7.5, 5.4);
    stroke(g, 0.7);
    g.save();
    g.translate(5.6, -1.2);
    g.scale(0.62, 1);
    orb(g, 0, 0, 1.6, 1.6, '#7fb0e8');
    g.restore();
    g.beginPath();
    g.moveTo(4.6, 0.5);
    g.quadraticCurveTo(5.6, 1.1, 6.6, 0.5);
    stroke(g, 0.35, 'rgba(120,70,50,0.6)');
    for (const dy of [-0.5, 0.3]) {
      g.beginPath();
      g.moveTo(4.2, -1.2 + dy * 0.6);
      g.lineTo(3.3, -1.5 + dy * 1.6);
      stroke(g, 0.3, 'rgba(120,70,50,0.6)');
    }
    g.beginPath();
    g.moveTo(3.6, -3.4);
    g.quadraticCurveTo(5.4, -4.9, 7.6, -3.6);
    g.lineTo(7.8, -3);
    g.quadraticCurveTo(5.6, -3.7, 3.8, -2.7);
    g.closePath();
    g.fillStyle = '#938f9e';
    g.fill();
    stroke(g, 0.6);
    // the cap: crown, band, peak and the badge seen edge-on at the front
    g.beginPath();
    g.moveTo(-9.4, -4.2);
    g.bezierCurveTo(-10.8, -10.2, -4.4, -11.8, 0.4, -11.8);
    g.bezierCurveTo(5.4, -11.8, 10.6, -10.2, 8.8, -4.2);
    g.closePath();
    g.fillStyle = radial(g, '#5265ad', '#2a3a6b', '#141d44', 11, -2, -10.5);
    g.fill();
    stroke(g, 1.5);
    g.beginPath();
    g.moveTo(-9.6, -8.2);
    g.quadraticCurveTo(0, -10, 9.4, -8.2);
    stroke(g, 0.4, 'rgba(255,255,255,0.22)');
    g.beginPath();
    g.roundRect(-9.4, -6.1, 18.4, 2.5, 1);
    g.fillStyle = '#141d44';
    g.fill();
    stroke(g, 1.1);
    g.fillStyle = '#ffc93c';
    for (let x = -8; x <= 7.4; x += 1.6) {
      g.beginPath();
      g.ellipse(x, -4.85, 0.55, 0.32, 0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.moveTo(6.2, -4.2);
    g.quadraticCurveTo(10.2, -4.9, 12.6, -2.6);
    g.quadraticCurveTo(9.6, -2.4, 6.2, -3.3);
    g.closePath();
    g.fillStyle = '#0d1232';
    g.fill();
    stroke(g, 1);
    g.beginPath();
    g.moveTo(7.4, -3.9);
    g.quadraticCurveTo(9.6, -4.2, 11.4, -3);
    stroke(g, 0.4, 'rgba(255,255,255,0.45)');
    g.beginPath();
    g.ellipse(8.9, -8, 0.8, 2, 0, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#fff6c4', '#ffc93c', '#b97c0e', 2, 8.9, -8);
    g.fill();
    stroke(g, 0.6);
    shine(g, -3.6, -9.8, 2, 0.6, -0.25, 0.4);
  },

  // Quill in profile: the tall mantle with its spots, one heavy-lidded eye near the front, a
  // cheek blush and the end of the smile, and the tentacles curling below.
  quill(g) {
    const tent = (tx: number, ex: number, ey: number, bend: number, dim: boolean) => {
      g.beginPath();
      g.moveTo(tx, 4.6);
      g.bezierCurveTo(tx + bend, 8.5, ex - bend, 10, ex, ey);
      g.quadraticCurveTo(ex + 1.8, ey + 1.6, ex + 2.2, ey - 0.6);
      stroke(g, 3.5);
      stroke(g, 2.3, dim ? '#9070d0' : '#a77de8');
      stroke(g, 0.7, 'rgba(255,255,255,0.3)');
      if (dim) return;
      g.fillStyle = '#f0e0ff';
      for (const k of [0.35, 0.55, 0.75]) {
        const u = 1 - k;
        const bx = u * u * u * tx + 3 * u * u * k * (tx + bend) + 3 * u * k * k * (ex - bend) + k * k * k * ex;
        const by = u * u * u * 4.6 + 3 * u * u * k * 8.5 + 3 * u * k * k * 10 + k * k * k * ey;
        g.beginPath();
        g.arc(bx + 0.9, by, 0.45, 0, Math.PI * 2);
        g.fill();
      }
    };
    tent(-4.4, -7.4, 12.4, -2, true);
    tent(-1, -2.4, 13.4, -1, true);
    tent(1.6, 2.4, 13.6, 1, false);
    tent(4.6, 7.2, 12.6, 2, false);
    const mantle = () => shape(g, [[0, -12.8], [4.4, -11.4], [7.4, -7], [8.6, -1.4], [7.8, 3.4], [5, 6.2], [0, 6.9], [-4.8, 6], [-7.6, 3.2], [-8.4, -1.6], [-7.2, -7.2], [-4, -11.4]]);
    mantle();
    g.fillStyle = radial(g, '#ecdcff', '#b993f2', '#7848c4', 11, 0, -7);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 8, 8, 4, '70,30,130', 0.5);
    soft(g, -8.5, -3, 3.5, 9, '80,40,150', 0.35);
    for (const [sx, sy, sr] of [[-1.6, -9.4, 1.2], [2.6, -10.2, 0.8], [-5, -6.4, 1], [0.6, -6.4, 0.7], [-6.2, -1.6, 0.7], [-3, -2.6, 0.6]]) {
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fillStyle = 'rgba(110,60,190,0.5)';
      g.fill();
      g.beginPath();
      g.arc(sx, sy, sr * 0.5, 0, Math.PI * 2);
      g.fillStyle = 'rgba(245,230,255,0.55)';
      g.fill();
    }
    g.restore();
    mantle();
    stroke(g, 1.7);
    g.save();
    g.translate(5, -0.6);
    g.scale(0.62, 1);
    orb(g, 0, 0, 2.5, 2.9, '#ffd166', false, 0.4);
    g.beginPath();
    g.moveTo(-2.3, -1.4);
    g.quadraticCurveTo(0, -4, 2.3, -1.4);
    g.quadraticCurveTo(0, -2.6, -2.3, -1.4);
    g.fillStyle = '#9a6fe0';
    g.fill();
    stroke(g, 0.5);
    g.restore();
    g.fillStyle = 'rgba(255,120,190,0.4)';
    g.beginPath();
    g.ellipse(4.6, 2.6, 1.4, 1, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(6.4, 3.2);
    g.quadraticCurveTo(7.4, 4.2, 8.2, 3);
    stroke(g, 0.9);
    shine(g, -1.6, -9.6, 2.4, 1, -0.4, 0.45);
  },

  // Barry in profile: the round furry head with a pale muzzle jutting forward to a glossy nose,
  // the near ear on top with the far one just behind, and a goggle seen side-on on its strap.
  grizz(g) {
    g.beginPath();
    g.arc(1.2, -7, 3, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#9a6a40', '#6a3e20', '#3e2210', 3, 1.2, -7);
    g.fill();
    stroke(g, 1.4);
    const fur: P[] = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2 - Math.PI / 2;
      const rad = (i % 2 ? 8.75 : 8.3) + 0.3;
      fur.push([-0.8 + Math.cos(a) * rad, 0.3 + Math.sin(a) * rad * 0.95]);
    }
    shape(g, fur, 1);
    g.fillStyle = radial(g, '#c08a54', '#8a5730', '#553018', 9.5, 1, -3);
    g.fill();
    g.save();
    g.clip();
    soft(g, -1, 8.5, 8, 3.5, '50,25,10', 0.5);
    for (let i = 0; i < 46; i++) {
      const a = i * 2.399;
      const rad = 3.4 + ((i * 37) % 50) / 10;
      const fx = -0.8 + Math.cos(a) * rad;
      const fy = Math.sin(a) * rad * 0.95;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx - 0.9, fy + 0.4);
      stroke(g, 0.32, i % 2 ? 'rgba(230,180,120,0.5)' : 'rgba(60,30,15,0.45)');
    }
    g.fillStyle = '#3a3150';
    g.fillRect(-10, -3.4, 16, 2.6);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(-10, -3.1, 16, 0.5);
    g.restore();
    shape(g, fur, 1);
    stroke(g, 1.6);
    g.beginPath();
    g.arc(-1.6, -7.2, 3.3, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#b98050', '#7a4a26', '#4a2a14', 3.3, -1.6, -7.2);
    g.fill();
    stroke(g, 1.5);
    g.beginPath();
    g.ellipse(-1.2, -7, 1.3, 1.9, 0, 0, Math.PI * 2);
    g.fillStyle = '#e8b08a';
    g.fill();
    stroke(g, 0.5, 'rgba(90,45,30,0.7)');
    // the muzzle and nose
    shape(g, [[3, 0.2], [7.6, 0.2], [10.8, 1.8], [10.6, 4.6], [8, 6.6], [3.8, 6.8], [2.4, 3.6]], 0.9);
    g.fillStyle = ball(g, '#fbe6c8', '#ecc89c', '#c49668', 6, 6.6, 3);
    g.fill();
    stroke(g, 0.9, 'rgba(70,35,20,0.85)');
    g.beginPath();
    g.ellipse(10.3, 2.2, 1.2, 1.1, 0.2, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#5a4a6b', '#2a2148', INK, 1.3, 10.3, 2.2);
    g.fill();
    shine(g, 10, 1.8, 0.5, 0.3, -0.2, 0.75);
    g.beginPath();
    g.moveTo(10.2, 4.4);
    g.quadraticCurveTo(8.8, 5.8, 7.2, 4.8);
    stroke(g, 0.75);
    g.fillStyle = 'rgba(70,35,20,0.6)';
    for (const [wx, wy] of [[7.4, 3.2], [8.2, 3.9], [6.8, 4]]) {
      g.beginPath();
      g.arc(wx, wy, 0.22, 0, Math.PI * 2);
      g.fill();
    }
    // the goggle seen side-on
    g.beginPath();
    g.ellipse(6.2, -2.1, 1.5, 3.2, 0, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#ffe9a8', '#d9a233', '#8a5a12', 3.2, 6.2, -2.1);
    g.fill();
    stroke(g, 1);
    g.beginPath();
    g.ellipse(6.9, -2.1, 0.7, 2.3, 0, 0, Math.PI * 2);
    g.fillStyle = '#4aa8e0';
    g.fill();
    stroke(g, 0.6);
    shine(g, 6.9, -3.2, 0.3, 0.7, 0, 0.7);
    for (const dx of [0.6, 1.8, 3]) {
      g.beginPath();
      g.moveTo(dx - 0.6, -8.4);
      g.quadraticCurveTo(dx + 0.4, -10.8, dx + 0.9, -8.2);
      g.fillStyle = '#9a6436';
      g.fill();
      stroke(g, 0.7);
    }
  },

  // Fenn in profile: a pointed snout with a black nose, the white ruff from cheek to throat, one
  // bright eye, the near ear standing tall with the far one behind it, the visor up on the brow
  // and the brass ring at the base of his ear.
  fenn(g) {
    const ear = (ox: number, dim: boolean) => {
      g.beginPath();
      g.moveTo(ox - 2.8, -6.2);
      g.quadraticCurveTo(ox - 1.4, -11.6, ox + 0.2, -13.4);
      g.quadraticCurveTo(ox + 2.6, -9.6, ox + 3.2, -5.8);
      g.closePath();
      g.fillStyle = dim ? ball(g, '#e09058', '#c45e24', '#88340e', 5, ox, -8) : ball(g, '#ffb070', '#e8742c', '#a8441a', 5, ox, -8);
      g.fill();
      stroke(g, 1.4);
      if (!dim) {
        g.beginPath();
        g.moveTo(ox - 1.4, -6.4);
        g.quadraticCurveTo(ox - 0.6, -10, ox + 0.2, -11.2);
        g.quadraticCurveTo(ox + 1.6, -8.6, ox + 1.8, -6);
        g.closePath();
        g.fillStyle = '#fff1e0';
        g.fill();
        stroke(g, 0.5, 'rgba(120,50,20,0.6)');
      }
      g.fillStyle = '#3a2418';
      g.beginPath();
      g.moveTo(ox + 0.2, -13.4);
      g.lineTo(ox - 0.8, -11.6);
      g.lineTo(ox + 1, -11.6);
      g.closePath();
      g.fill();
    };
    ear(2.2, true);
    const head = [[0, -7.4], [4.4, -6.8], [7, -4], [8.8, -1.4], [11.6, 1.6], [12.4, 2.9], [11.2, 4.2], [8.4, 4.8], [7.2, 6.6], [3.2, 7.8], [-1.6, 7.6], [-6, 5.4], [-8.6, 1.2], [-7.8, -3.4], [-4.4, -6.6]] as P[];
    shape(g, head, 0.9);
    g.fillStyle = radial(g, '#ffb878', '#e8742c', '#9a3e16', 9.5, 2, -2);
    g.fill();
    g.save();
    g.clip();
    shape(g, [[1.2, 1.8], [5.6, 0.8], [9.4, 2], [13, 3.4], [12, 5.6], [8.2, 5.4], [7, 8.6], [2.6, 9], [-0.8, 7.2], [-2.2, 5], [-5, 5.8], [-2.4, 3]], 0.6);
    g.fillStyle = '#fff6ea';
    g.fill();
    soft(g, -2, 8.2, 6, 2.6, '150,90,60', 0.35);
    for (let i = 0; i < 16; i++) {
      const fx = -5.6 + ((i * 53) % 112) / 10;
      const fy = -6.4 + ((i * 29) % 40) / 10;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx - 0.5, fy + 0.8);
      stroke(g, 0.3, i % 2 ? 'rgba(255,210,160,0.55)' : 'rgba(110,40,10,0.4)');
    }
    g.fillStyle = '#3a3150';
    g.fillRect(-9, -5.6, 13, 1.6);
    g.restore();
    shape(g, head, 0.9);
    stroke(g, 1.6);
    ear(-1, false);
    g.beginPath();
    g.arc(-1.4, -5.2, 0.8, 0, Math.PI * 2);
    stroke(g, 0.9, '#d9a233');
    // the visor up on the brow, side-on
    g.beginPath();
    g.roundRect(3.2, -7.8, 4.6, 3.8, 1.4);
    g.fillStyle = ball(g, '#c7ced8', '#8d97a8', '#4a5262', 4, 4.6, -6.6);
    g.fill();
    stroke(g, 0.9);
    g.beginPath();
    g.roundRect(6.2, -7.2, 1.2, 2.6, 0.5);
    const glass = g.createLinearGradient(0, -7.2, 0, -4.6);
    glass.addColorStop(0, '#3fd6a0');
    glass.addColorStop(1, '#0f4a4a');
    g.fillStyle = glass;
    g.fill();
    stroke(g, 0.45);
    g.save();
    g.translate(5.2, -0.4);
    g.scale(0.62, 1);
    orb(g, 0, 0, 2.2, 2.6, '#ffb43c', false, 0.35);
    g.restore();
    g.beginPath();
    g.ellipse(12.1, 2.9, 0.95, 0.85, 0.2, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#5a4a6b', '#2a2148', INK, 1, 12.1, 2.9);
    g.fill();
    shine(g, 11.8, 2.6, 0.35, 0.2, -0.2, 0.8);
    g.beginPath();
    g.moveTo(11.4, 4.2);
    g.quadraticCurveTo(9.6, 5.4, 8, 4.2);
    stroke(g, 0.7);
    g.beginPath();
    g.moveTo(9.4, 4.7);
    g.lineTo(9.7, 5.5);
    g.lineTo(10.1, 4.6);
    g.fillStyle = '#ffffff';
    g.fill();
    stroke(g, 0.35);
    g.fillStyle = 'rgba(255,110,140,0.45)';
    g.beginPath();
    g.ellipse(4.2, 2.4, 1.5, 0.9, 0, 0, Math.PI * 2);
    g.fill();
  },

  // Lumi from the side: the same soft star, with the happy closed eye, the cheek and the smile
  // turned towards the front.
  lumi(g) {
    const star = (ro: number, ri: number) => {
      const pts: P[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const rad = i % 2 ? ri : ro;
        pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }
      shape(g, pts, 0.45);
    };
    soft(g, 0, 0, 14, 14, '255,224,138', 0.4);
    g.save();
    g.shadowColor = '#ffe08a';
    g.shadowBlur = 8;
    star(10.2, 5);
    g.fillStyle = radial(g, '#ffffff', '#ffe08a', '#ff9f2e', 10.5, 2, -1);
    g.fill();
    g.restore();
    g.save();
    g.clip();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      g.beginPath();
      g.moveTo(1.4, 0);
      g.lineTo(Math.cos(a - 0.63) * 5, Math.sin(a - 0.63) * 5);
      g.lineTo(Math.cos(a) * 10.4, Math.sin(a) * 10.4);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fill();
      g.beginPath();
      g.moveTo(1.4, 0);
      g.lineTo(Math.cos(a) * 10.4, Math.sin(a) * 10.4);
      stroke(g, 0.3, 'rgba(210,120,20,0.35)');
    }
    soft(g, 2, 0.5, 6, 5.6, '255,255,255', 0.85);
    g.restore();
    star(10.2, 5);
    stroke(g, 1.5);
    star(7.6, 3.9);
    stroke(g, 0.35, 'rgba(255,255,255,0.6)');
    g.save();
    g.translate(4.4, 0);
    g.scale(0.62, 1);
    g.beginPath();
    g.moveTo(-1.2, 0.1);
    g.quadraticCurveTo(0, -1.7, 1.2, 0.1);
    stroke(g, 1);
    for (const k of [0, 0.9]) {
      g.beginPath();
      g.moveTo(k, -0.8 - (k ? 0 : 0.2));
      g.lineTo(k * 1.3, -1.7 - (k ? 0 : 0.3));
      stroke(g, 0.35);
    }
    g.restore();
    g.fillStyle = 'rgba(255,130,90,0.55)';
    g.beginPath();
    g.ellipse(3.8, 1.9, 1.2, 1, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(5.4, 2.2);
    g.quadraticCurveTo(6.4, 3.8, 7.2, 2.2);
    g.closePath();
    g.fillStyle = '#5a1f33';
    g.fill();
    stroke(g, 0.9);
    twinkle(g, -9.4, -6.4, 2);
    twinkle(g, 9.8, 2.8, 1.5);
    twinkle(g, -8.2, 7, 1.2);
    twinkle(g, 7.4, -8.6, 1, '#fff3c4');
  },

  // Vex in profile: the helmet's rounded shell with the stripe running front to back, the visor
  // window at the front reflecting the low sun, the chin bar, a cheek flash, the pivot bolt
  // and a padded neck roll.
  vex(g) {
    const shell = () => shape(g, [[0, -9], [5, -8.4], [8.4, -5], [9.4, -0.6], [9.4, 3.6], [8.4, 7.2], [4.4, 8.6], [-1, 8.6], [-5.6, 7.4], [-8.4, 3.6], [-9.2, -1.4], [-7.6, -6], [-4, -8.6]], 0.9);
    shell();
    g.fillStyle = radial(g, '#ffd9b0', '#ff8f3a', '#b3460f', 9.5, 1, -4);
    g.fill();
    g.save();
    g.clip();
    soft(g, 0, 9.5, 9, 4, '90,30,5', 0.5);
    g.beginPath();
    g.moveTo(9.6, -4.4);
    g.quadraticCurveTo(2, -12.6, -9.6, -3.4);
    stroke(g, 4.8, '#2a2148');
    stroke(g, 3.4, '#ffffff');
    g.fillStyle = '#2a2148';
    g.beginPath();
    g.moveTo(0.4, 4.6);
    g.lineTo(7.6, 3);
    g.lineTo(7.6, 4.2);
    g.lineTo(1, 5.8);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(1.6, 6.4);
    g.lineTo(7, 5);
    g.lineTo(6.8, 5.9);
    g.lineTo(2.2, 7.1);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(29,20,51,0.7)';
    for (const k of [0, 1]) {
      g.beginPath();
      g.roundRect(-6.6, -2 + k * 1.3, 2.4, 0.7, 0.3);
      g.fill();
    }
    g.beginPath();
    g.moveTo(-9.6, 5.4);
    g.quadraticCurveTo(-4, 4.4, 1, 7.6);
    g.lineTo(1, 10);
    g.lineTo(-10, 10);
    g.closePath();
    g.fillStyle = '#2a2148';
    g.fill();
    g.restore();
    shell();
    stroke(g, 1.7);
    const visor = () => shape(g, [[3.6, -4.6], [8.4, -4.8], [9.8, -1], [9.2, 2.6], [4.2, 2.6], [3, -1]], 0.7);
    visor();
    stroke(g, 2.4);
    const vg = g.createLinearGradient(0, -5, 0, 3);
    vg.addColorStop(0, '#1b2350');
    vg.addColorStop(0.5, '#3b2f7a');
    vg.addColorStop(0.52, '#ff8fb0');
    vg.addColorStop(0.7, '#5a3f96');
    vg.addColorStop(1, '#14183a');
    g.fillStyle = vg;
    g.fill();
    g.save();
    g.clip();
    soft(g, 7.4, -0.8, 2.4, 1.4, '255,210,150', 0.7);
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.beginPath();
    g.moveTo(3, 0.6);
    g.lineTo(5.4, -5);
    g.lineTo(6.6, -5);
    g.lineTo(3.6, 2.4);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [sx, sy] of [[5.4, -3], [8, -3.4]]) {
      g.beginPath();
      g.arc(sx, sy, 0.22, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    visor();
    stroke(g, 0.5, 'rgba(255,255,255,0.35)');
    g.beginPath();
    g.arc(1.6, -0.8, 1.5, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#f1f5f9', '#9aa4b5', '#55606d', 1.5, 1.6, -0.8);
    g.fill();
    stroke(g, 0.7);
    g.beginPath();
    g.roundRect(6.4, 4.6, 3, 2.4, 1);
    g.fillStyle = '#2a2148';
    g.fill();
    stroke(g, 0.7);
    g.strokeStyle = 'rgba(255,255,255,0.4)';
    g.lineWidth = 0.35;
    for (const x of [7.2, 8.4]) {
      g.beginPath();
      g.moveTo(x - 0.25, 5.1);
      g.lineTo(x + 0.25, 6.5);
      g.stroke();
    }
    shine(g, -2.4, -6.8, 2.6, 0.9, -0.3, 0.55);
  },

  // Wallace in profile: the bald crown, a round nose over the curled moustache, one kind eye
  // under a bushy brow, grey tufts round the ear and the back of the head, and the goggles up
  // on his forehead on their strap.
  wallace(g) {
    const head = () => shape(g, [[0, -9], [5.2, -8.2], [7.8, -4.6], [8.2, -1], [8.6, 2.4], [8.4, 5.4], [7, 8], [3.6, 9.2], [-0.6, 9], [-4.6, 7.2], [-7.6, 3.2], [-8.4, -1.6], [-6.6, -6.4], [-3.4, -8.6]], 0.9);
    head();
    g.fillStyle = radial(g, '#ffd9bd', '#e8aa84', '#b5714e', 10, 1, -3);
    g.fill();
    g.save();
    g.clip();
    soft(g, -6, 3, 3, 6, '140,70,40', 0.3);
    soft(g, 0, -6.6, 3.6, 1.6, '255,255,255', 0.4);
    g.restore();
    head();
    stroke(g, 1.6);
    for (const [x, y, r] of [[-7.2, -2.4, 1.8], [-1.6, -3.4, 2], [-3.6, -2.4, 2.1], [-5.6, -0.8, 2.1], [-6.8, 1.6, 2], [-4.4, 2.6, 1.9], [-2.4, 3.8, 1.7]]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = ball(g, '#f4f1ea', '#c9c3bc', '#8f8780', r, x, y);
      g.fill();
      stroke(g, 0.8);
    }
    g.beginPath();
    g.ellipse(-0.6, 1, 1.6, 2.4, 0.1, 0, Math.PI * 2);
    g.fillStyle = '#e0a07c';
    g.fill();
    stroke(g, 1.2);
    g.beginPath();
    g.arc(-0.4, 1.1, 0.8, -1.3, 1.5);
    stroke(g, 0.45, 'rgba(140,70,40,0.7)');
    for (const yy of [-5.6, -4.4]) {
      g.beginPath();
      g.moveTo(5.2, yy);
      g.quadraticCurveTo(6.6, yy - 0.4, 7.8, yy + 0.2);
      stroke(g, 0.4, 'rgba(140,70,40,0.5)');
    }
    // the goggles on the forehead, side-on, and their strap round the back
    g.beginPath();
    g.moveTo(5.4, -7.8);
    g.quadraticCurveTo(-1, -9.2, -8.2, -5.6);
    cord(g, 1.6, '#3a3550');
    g.beginPath();
    g.ellipse(6.4, -7.8, 1.4, 2.6, 0, 0, Math.PI * 2);
    g.fillStyle = '#7e8798';
    g.fill();
    stroke(g, 1);
    g.beginPath();
    g.ellipse(7, -7.8, 0.7, 1.7, 0, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#8ef0b0', '#2a9d6a', '#14563a', 1.7, 7, -7.8);
    g.fill();
    stroke(g, 0.5);
    g.beginPath();
    g.ellipse(5.4, -3.2, 2.1, 0.9, 0.1, 0, Math.PI * 2);
    g.fillStyle = '#d8d2cb';
    g.fill();
    stroke(g, 0.7);
    g.beginPath();
    g.moveTo(3.6, -0.2);
    g.lineTo(2.6, 0.4);
    g.moveTo(3.6, 0.6);
    g.lineTo(2.7, 1.4);
    stroke(g, 0.4, 'rgba(140,70,40,0.6)');
    eye(g, 5.6, -0.6, 1, 1.6, '#5a7aa0', 0.2);
    g.fillStyle = 'rgba(230,100,90,0.4)';
    g.beginPath();
    g.ellipse(4.6, 2.8, 1.5, 1, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(7.8, 6.5);
    g.quadraticCurveTo(7.2, 7.1, 6.4, 6.8);
    stroke(g, 0.7);
    g.beginPath();
    g.moveTo(9.4, 3.6);
    g.quadraticCurveTo(6.6, 3.2, 4.8, 4.8);
    g.quadraticCurveTo(3.4, 6, 4, 3.8);
    g.quadraticCurveTo(3, 6.8, 5.6, 6.4);
    g.quadraticCurveTo(7.6, 6, 9.4, 5.4);
    g.closePath();
    g.fillStyle = ball(g, '#f4f1ea', '#cfc8c0', '#948c85', 4, 6.6, 4.6);
    g.fill();
    stroke(g, 0.9);
    g.beginPath();
    g.arc(9.2, 2.2, 1.7, 0, Math.PI * 2);
    g.fillStyle = ball(g, '#ffc9aa', '#e89a78', '#c06a4a', 1.7, 9.2, 2.2);
    g.fill();
    stroke(g, 0.8);
  },

  // Nim in profile: both feathered antennae sweeping up and back, the round lilac head, one huge
  // glossy eye at the front, a blush and a small smile, and the trader's cap.
  nim(g) {
    for (const [ox, dim] of [[1.4, true], [0, false]] as [number, boolean][]) {
      g.beginPath();
      g.moveTo(ox - 1, -7);
      g.quadraticCurveTo(ox - 1.6, -13, ox - 5.4, -14.6);
      cord(g, 0.7, dim ? '#7458a8' : '#8a6ac0');
      for (let k = 0; k < 5; k++) {
        const u = 0.35 + k * 0.15;
        const bx = ox - 1 - 4.4 * u, by = -7 - 7.6 * u;
        g.beginPath();
        g.ellipse(bx - 1.2, by - 0.6, 1.6, 0.6, 0.7, 0, Math.PI * 2);
        g.fillStyle = dim ? '#d4bcea' : '#f0d8ff';
        g.fill();
        stroke(g, 0.45);
      }
    }
    const head = () => shape(g, [[0, -8.4], [5.4, -7.6], [8.6, -3.4], [9, 1.6], [7.6, 6], [3.6, 8.8], [-1, 9], [-5.6, 7], [-8.6, 2.4], [-8.8, -2.8], [-6, -7.4]]);
    head();
    g.fillStyle = radial(g, '#f6e8ff', '#c9a6ff', '#8a64c8', 10, 2, -3);
    g.fill();
    g.save();
    g.clip();
    soft(g, -7, 2.4, 3, 7, '70,40,120', 0.35);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let k = 0; k < 14; k++) {
      const a = Math.PI * (0.35 + (k / 13) * 0.6);
      g.beginPath();
      g.arc(Math.cos(a) * 8, Math.sin(a) * 8, 0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    head();
    stroke(g, 1.6);
    g.save();
    g.translate(5.4, 0);
    g.scale(0.62, 1);
    g.beginPath();
    g.ellipse(0, 0, 2.8, 3.4, 0, 0, Math.PI * 2);
    const eg = g.createRadialGradient(0, 1.6, 0.2, 0, 0, 3.4);
    eg.addColorStop(0, '#5ae0d0');
    eg.addColorStop(0.45, '#2a3f6b');
    eg.addColorStop(1, INK);
    g.fillStyle = eg;
    g.fill();
    stroke(g, 0.8);
    shine(g, -0.6, -1.4, 1.1, 0.9, -0.5, 0.95);
    g.beginPath();
    g.arc(1, 1.4, 0.45, 0, Math.PI * 2);
    g.fillStyle = '#ffffff';
    g.fill();
    g.restore();
    g.fillStyle = 'rgba(255,120,190,0.5)';
    g.beginPath();
    g.ellipse(4.4, 4.2, 1.4, 1, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(6.8, 5.2);
    g.quadraticCurveTo(7.6, 6, 8.4, 5);
    stroke(g, 1.1);
    g.beginPath();
    g.moveTo(-7.6, -5.4);
    g.quadraticCurveTo(-0.6, -14.2, 7.6, -5.8);
    g.quadraticCurveTo(0, -6.2, -7.6, -5.4);
    g.closePath();
    g.fillStyle = ball(g, '#ffd08a', '#e08a2a', '#a8581a', 8, 0, -9);
    g.fill();
    stroke(g, 1.2);
    g.beginPath();
    g.moveTo(-7.4, -5.7);
    g.quadraticCurveTo(0, -6.6, 7.4, -6.1);
    cord(g, 0.9, '#4ecdc4');
  },

  // The Navigator in profile: the deep hood's rounded back and folds, its gold-trimmed edge at
  // the front with the starry dark inside, one calm glowing eye, the star at the peak and the
  // gem clasp at the throat.
  navigator(g) {
    const cloak = () => shape(g, [[1, -12.4], [6, -10.6], [8.8, -5], [9.6, 1], [8.6, 6.6], [4.6, 10], [-1, 10.2], [-6.6, 8.6], [-10, 3.6], [-10.6, -2.6], [-8.6, -8.4], [-4.4, -11.8]], 0.9);
    cloak();
    g.fillStyle = radial(g, '#6a65bd', '#322e63', '#141230', 13.5, 0, -8);
    g.fill();
    g.save();
    g.clip();
    for (const [x0, y0, x1] of [[-2, -8, -4.6], [-6, -5, -8.4], [-0.4, -2, -1.4], [-4.4, 1, -5.6]]) {
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 - 1, y0 + 6, x1, 10.4);
      stroke(g, 0.8, 'rgba(8,6,26,0.6)');
      g.beginPath();
      g.moveTo(x0 + 0.55, y0 + 0.4);
      g.quadraticCurveTo(x0 - 0.45, y0 + 6, x1 + 0.55, 10.4);
      stroke(g, 0.3, 'rgba(170,160,255,0.4)');
    }
    // the dark inside of the hood, seen past its front edge
    const open = () => {
      g.beginPath();
      g.moveTo(3, -10.8);
      g.quadraticCurveTo(5, -2, 3.6, 9.6);
      g.lineTo(12, 9.6);
      g.lineTo(12, -12);
      g.closePath();
    };
    open();
    g.fillStyle = '#04030d';
    g.fill();
    g.save();
    open();
    g.clip();
    soft(g, 9, 2.4, 3, 4, '155,140,255', 0.45);
    for (const [sx, sy, sr] of [[6.6, -5.4, 0.3], [8.2, 3.4, 0.25], [6.2, 5.6, 0.22], [8.4, -4, 0.2]]) {
      g.fillStyle = 'rgba(225,235,255,0.95)';
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fill();
    }
    soft(g, 7.6, -0.5, 2.2, 2.8, '142,240,255', 0.6);
    g.save();
    g.shadowColor = '#8ef0ff';
    g.shadowBlur = 5;
    shape(g, [[7.6, -2.3], [8.5, -0.4], [7.7, 1.3], [6.9, -0.5]]);
    g.fillStyle = '#d8fbff';
    g.fill();
    g.restore();
    g.restore();
    g.restore();
    cloak();
    stroke(g, 1.7);
    g.beginPath();
    g.moveTo(3, -10.8);
    g.quadraticCurveTo(5, -2, 3.6, 9.6);
    stroke(g, 2.2);
    stroke(g, 1.1, '#8a84d6');
    g.setLineDash([0.45, 0.75]);
    stroke(g, 0.45, '#ffd98a');
    g.setLineDash([]);
    g.save();
    g.shadowColor = '#ffd166';
    g.shadowBlur = 5;
    twinkle(g, 2.2, -9.8, 2.1, '#ffd166');
    g.restore();
    twinkle(g, 2.2, -9.8, 0.9, '#fff6d6');
    g.beginPath();
    g.moveTo(4.6, 6.5);
    g.lineTo(5.6, 8);
    g.lineTo(4.6, 9.5);
    g.lineTo(3.6, 8);
    g.closePath();
    g.fillStyle = ball(g, '#e8fbff', '#5ae0ff', '#1f7fa8', 1.5, 4.6, 8);
    g.fill();
    stroke(g, 0.6);
  },
};

export function hasPilotView(id: string, view: 'back' | 'side') {
  return id in (view === 'back' ? BACKS : SIDES);
}

// A resident's head from behind (or from the side, where drawn), placed like drawPilot.
export function drawPilotView(g: Ctx, id: string, view: 'back' | 'side', x = 0, y = 0, r = 11) {
  const f = (view === 'back' ? BACKS : SIDES)[id];
  if (!f) return;
  g.save();
  g.translate(x, y);
  g.scale(r / 8, r / 8);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  f(g);
  g.restore();
}
