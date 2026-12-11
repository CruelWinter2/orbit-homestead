import { cachedCanvas } from './canvasCache';
// Ship weapon art. Each weapon is a gun on the same swivel mount, drawn in its own frame
// (barrel along +x, up is -y) and tilted to aim at the upper right of its tile. The mount's
// accent strip takes the rarity colour. makeWeaponIcon caches nothing; callers keep the canvas.
type G = CanvasRenderingContext2D;
type Pt = number[];
interface Paint { l: string; m: string; d: string }
interface Weapon { draw: (g: G) => void; pivot: [number, number] }

const INK = '#1f1838';
const METAL = { l: '#a9b2c9', m: '#7d87a3', d: '#4f5672', dd: '#353a52' };
// paint schemes for weapon bodies
const PAINT = {
  white: { l: '#ffffff', m: '#e2e6f0', d: '#aab1c6' },
  olive: { l: '#b5c178', m: '#87934d', d: '#5c6535' },
  navy: { l: '#7d93d6', m: '#4d60a6', d: '#323f73' },
  teal: { l: '#7fe0d6', m: '#3fb3a8', d: '#24786f' },
  orange: { l: '#ffc070', m: '#f08c2e', d: '#b0591a' },
  green: { l: '#9fe39a', m: '#5cb85c', d: '#3a7d3e' },
  copper: { l: '#f0b48a', m: '#c97a4a', d: '#8a4b2a' },
  yellow: { l: '#ffe48a', m: '#ffc93c', d: '#c98a12' },
  ice: { l: '#ffffff', m: '#d4ecfa', d: '#94bfdc' },
  violet: { l: '#b79af0', m: '#7d5bc9', d: '#4e358a' },
  black: { l: '#5a5670', m: '#3a3650', d: '#24213a' },
  crimson: { l: '#ff8a7a', m: '#d9473a', d: '#962a22' },
  gold: { l: '#fff0a8', m: '#ffc93c', d: '#d98a12' },
};

function path(g: G, pts: Pt[]) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); }
function inked(g: G, fill: string, w = 3) { g.fillStyle = fill; g.fill(); g.lineWidth = w; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); }

// a box seen from slightly above: front face plus a top face, d = depth of the top
function box(g: G, x: number, y: number, w: number, h: number, d: number, c: Paint) {
  path(g, [[x, y], [x + d * 0.6, y - d], [x + w + d * 0.6, y - d], [x + w, y]]); inked(g, c.l);
  g.beginPath(); g.rect(x, y, w, h); inked(g, c.m);
  // shade band along the bottom, highlight along the top edge
  g.fillStyle = c.d; g.fillRect(x + 1.5, y + h - h * 0.28, w - 3, h * 0.28 - 1.5);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + 3, y + 2.5); g.lineTo(x + w - 3, y + 2.5); g.stroke();
}
// a horizontal cylinder from x0 to x1 centred on y, radius r, with a lit top and dark belly
function tube(g: G, x0: number, x1: number, y: number, r: number, c: Paint) {
  g.beginPath(); g.rect(x0, y - r, x1 - x0, r * 2); inked(g, c.m);
  g.fillStyle = c.l; g.fillRect(x0 + 1.5, y - r + 1.5, x1 - x0 - 3, r * 0.55);
  g.fillStyle = c.d; g.fillRect(x0 + 1.5, y + r * 0.35, x1 - x0 - 3, r * 0.65 - 1.5);
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x0 + 3, y - r * 0.62); g.lineTo(x1 - 3, y - r * 0.62); g.stroke();
}
// the open end of a tube, seen a little from the side
function muzzle(g: G, x: number, y: number, r: number, rim: string, glow?: string) {
  g.beginPath(); g.ellipse(x, y, r * 0.42, r, 0, 0, Math.PI * 2); inked(g, rim);
  g.beginPath(); g.ellipse(x + 0.6, y, r * 0.22, r * 0.62, 0, 0, Math.PI * 2);
  g.fillStyle = glow ?? INK; g.fill();
  if (glow) { g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(x + 0.6, y - r * 0.15, r * 0.08, r * 0.22, 0, 0, Math.PI * 2); g.fill(); }
}
// a band clamped around a tube
function ring(g: G, x: number, y: number, r: number, w: number, fill: string) {
  g.beginPath(); g.roundRect(x - w / 2, y - r - 1.5, w, r * 2 + 3, 1.5); inked(g, fill, 2.4);
  g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(x - w / 2 + 1, y - r, w - 2, 2);
}
function glowDot(g: G, x: number, y: number, r: number, col: string) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r * 3);
  gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.globalAlpha = 0.55; g.beginPath(); g.arc(x, y, r * 3, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
}
function rivet(g: G, x: number, y: number) { g.fillStyle = METAL.dd; g.beginPath(); g.arc(x, y, 1.3, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x - 0.8, y - 1, 0.9, 0.9); }
function slots(g: G, x: number, y: number, n: number, gap: number, len: number, col = METAL.dd) { g.strokeStyle = col; g.lineWidth = 2; g.lineCap = 'round'; for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(x + i * gap, y); g.lineTo(x + i * gap, y + len); g.stroke(); } }
// the hardpoint every weapon sits on: a swivel base with a bracket arm
function mount(g: G, acc: string) {
  // yoke arms that hold the gun's trunnion
  path(g, [[-9, 4], [-6, -4], [6, -4], [9, 4]]); inked(g, METAL.d);
  path(g, [[-15, 13], [-10, 3], [10, 3], [15, 13]]); inked(g, METAL.m);
  g.fillStyle = METAL.l; g.fillRect(-9, 4.5, 18, 2);
  g.beginPath(); g.roundRect(-20, 12, 40, 7, 3); inked(g, METAL.dd);
  g.fillStyle = acc; g.fillRect(-7, 8, 14, 3);
  rivet(g, -14, 15.5); rivet(g, 14, 15.5);
}
// the bolt the gun swivels on
function trunnion(g: G) {
  g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); inked(g, METAL.l, 2.4);
  g.beginPath(); g.arc(0, 0, 2, 0, Math.PI * 2); g.fillStyle = METAL.dd; g.fill();
}

// Pulse Laser: a compact pod with twin short emitters, cooling fins and a pink power cell
function pulseLaser(g: G) {
  box(g, -30, -12, 34, 20, 7, PAINT.white);
  slots(g, -25, -6, 4, 4.5, 9, PAINT.white.d);
  // accent panel with a stencil chevron
  g.beginPath(); g.rect(-5, -10, 8, 16); inked(g, '#ff5a8a', 2);
  tube(g, 4, 30, -7, 4.2, METAL); tube(g, 4, 30, 4, 4.2, METAL);
  for (const bx of [12, 21]) { ring(g, bx, -7, 4.2, 3, METAL.l); ring(g, bx, 4, 4.2, 3, METAL.l); }
  glowDot(g, 33, -7, 3, '#ff5a8a'); glowDot(g, 33, 4, 3, '#ff5a8a');
  muzzle(g, 31, -7, 5, METAL.d, '#ff7aa2'); muzzle(g, 31, 4, 5, METAL.d, '#ff7aa2');
  // power cell on top: a glass capsule with a glowing core
  g.beginPath(); g.roundRect(-24, -27, 20, 10, 5); inked(g, '#ffd6e4', 2.6);
  g.fillStyle = '#ff5a8a'; g.beginPath(); g.roundRect(-21, -24, 14, 4, 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(-21, -25.5, 6, 1.4);
  g.beginPath(); g.rect(-20, -18, 4, 5); inked(g, METAL.d, 2); g.beginPath(); g.rect(-12, -18, 4, 5); inked(g, METAL.d, 2);
}

// Heavy Blaster: a squat cannon with a hazard-striped breech, an ammo drum and a slotted muzzle brake
function heavyBlaster(g: G) {
  box(g, -34, -14, 30, 26, 8, PAINT.olive);
  // hazard stripes on the breech
  g.save(); g.beginPath(); g.rect(-33, -2, 28, 10); g.clip();
  g.fillStyle = '#ffc93c'; g.fillRect(-33, -2, 28, 10);
  g.fillStyle = INK; for (let i = -40; i < 0; i += 8) { path(g, [[i, 8], [i + 4, 8], [i + 14, -2], [i + 10, -2]]); g.fill(); }
  g.restore(); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(-33, -2, 28, 10);
  // the barrel: thick, with a heat shroud
  tube(g, -4, 26, -2, 9, METAL);
  g.beginPath(); g.rect(2, -11.5, 12, 19); inked(g, PAINT.olive.m, 2.4);
  slots(g, 5, -8, 3, 3.5, 12, INK);
  // muzzle brake
  g.beginPath(); g.roundRect(24, -13, 10, 22, 3); inked(g, METAL.d);
  g.fillStyle = INK; g.fillRect(27, -9, 4, 3); g.fillRect(27, 3, 4, 3);
  glowDot(g, 37, -2, 5, '#ff9f2e');
  muzzle(g, 35, -2, 8, METAL.dd, '#ffb347');
  // coolant line from the breech to the shroud
  g.strokeStyle = INK; g.lineWidth = 4.5; g.beginPath(); g.moveTo(-14, -14); g.quadraticCurveTo(-4, -22, 8, -12); g.stroke();
  g.strokeStyle = '#7ee8c9'; g.lineWidth = 2; g.stroke();
  // sight block
  box(g, -26, -24, 12, 7, 3, PAINT.olive); g.fillStyle = '#7ee8c9'; g.fillRect(-23, -22, 6, 3);
}

// Railgun: two long rails with charge coils, a cyan arc between them, and a capacitor bank
function railgun(g: G) {
  box(g, -38, -12, 26, 22, 7, PAINT.navy);
  // capacitor bank: three glowing cells
  for (let i = 0; i < 3; i++) { g.beginPath(); g.roundRect(-35 + i * 7.5, -7, 5.5, 12, 1.5); inked(g, '#c9f6ff', 2); g.fillStyle = i < 2 ? '#38d6ff' : '#9aa1b5'; g.fillRect(-34 + i * 7.5, -1 - (i < 2 ? 4 : 0), 3.5, 5 + (i < 2 ? 4 : 0)); }
  // the charge between the rails
  g.strokeStyle = '#7ff0ff'; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
  glowDot(g, 10, -2, 6, '#38d6ff'); glowDot(g, 30, -2, 5, '#38d6ff');
  g.beginPath(); g.moveTo(-12, -2); for (let x = -8; x <= 40; x += 4) g.lineTo(x, -2 + ((x / 4) % 2 ? -2.5 : 2.5)); g.stroke();
  // rails
  for (const ry of [-9, 5]) {
    g.beginPath(); g.rect(-12, ry - 2.8, 56, 5.6); inked(g, METAL.m, 2.6);
    g.fillStyle = METAL.l; g.fillRect(-11, ry - 1.6, 54, 1.8);
    path(g, [[44, ry - 2.8], [49, ry], [44, ry + 2.8]]); inked(g, METAL.d, 2.4);
  }
  // charge coils clamped round both rails
  for (const cx of [-4, 8, 20, 32]) {
    g.beginPath(); g.roundRect(cx - 2.5, -14, 5, 24, 2); inked(g, '#38d6ff', 2.4);
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(cx - 1.5, -13, 1.4, 22);
  }
  // sensor on top
  g.beginPath(); g.roundRect(-30, -26, 14, 8, 2); inked(g, PAINT.navy.d, 2.4);
  g.beginPath(); g.arc(-15, -22, 4.5, 0, Math.PI * 2); inked(g, METAL.l, 2.4);
  g.fillStyle = '#ff5a5a'; g.beginPath(); g.arc(-15, -22, 2, 0, Math.PI * 2); g.fill();
  rivet(g, -34, 6); rivet(g, -16, 6);
}


function bolt(g: G, pts: Pt[], col = '#bff6ff', w = 2.2) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = INK; g.lineWidth = w + 2.6; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
  g.strokeStyle = col; g.lineWidth = w; g.stroke();
}
// a hot core of light: soft glow, white centre and long thin flare streaks (no outline: it is light)
function flare(g: G, x: number, y: number, r: number, col: string) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r * 2.6);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, col); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 2.6, 0, Math.PI * 2); g.fill();
  const ray = (ang: number, len: number, wid: number) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    const lg = g.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.95)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(0, -wid, len, 0); g.quadraticCurveTo(0, wid, -len, 0); g.fill();
    g.restore();
  };
  ray(0, r * 3.2, r * 0.32); ray(Math.PI / 2, r * 2.2, r * 0.26); ray(Math.PI / 4, r * 1.3, r * 0.16); ray(-Math.PI / 4, r * 1.3, r * 0.16);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r * 0.42, 0, Math.PI * 2); g.fill();
}
// a ring around a barrel along x: the far half is drawn by ringBack before the barrel, the near
// half by ringFront after it, so the barrel passes through the ring
function ringPath(g: G, x: number, y: number, rx: number, ry: number, tilt: number, a0: number, a1: number) { g.beginPath(); g.ellipse(x, y, rx, ry, tilt, a0, a1); }
function ringBack(g: G, x: number, y: number, rx: number, ry: number, col: string, w = 3.4, tilt = 0) {
  ringPath(g, x, y, rx, ry, tilt, Math.PI / 2, Math.PI * 1.5);
  g.lineCap = 'round'; g.lineWidth = w + 2.6; g.strokeStyle = INK; g.stroke();
  g.lineWidth = w; g.strokeStyle = shade(col); g.stroke();
}
function ringFront(g: G, x: number, y: number, rx: number, ry: number, col: string, w = 3.4, tilt = 0) {
  ringPath(g, x, y, rx, ry, tilt, -Math.PI / 2, Math.PI / 2);
  g.lineCap = 'round'; g.lineWidth = w + 2.6; g.strokeStyle = INK; g.stroke();
  g.lineWidth = w; g.strokeStyle = col; g.stroke();
  ringPath(g, x + 0.6, y, rx, ry, tilt, -Math.PI / 2 + 0.25, -0.2);
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.stroke();
}
// a darker version of a hex colour, for the far side of things
function shade(hex: string, k = 0.68) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${((n >> 16) & 255) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`;
}
function cable(g: G, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, col: string) {
  g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 4.5; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke();
  g.strokeStyle = col; g.lineWidth = 2; g.stroke();
}

// Ion Beam: a teal housing feeding a dish emitter with a swirling violet core
function ionBeam(g: G) {
  box(g, -30, -11, 28, 20, 7, PAINT.teal);
  slots(g, -26, -5, 3, 4.5, 9, PAINT.teal.d);
  tube(g, -2, 14, -1, 5, METAL);
  ring(g, 6, -1, 5, 3.5, METAL.l);
  // dish, its rim and the glowing core
  g.beginPath(); g.ellipse(20, -1, 7, 17, 0, 0, Math.PI * 2); inked(g, METAL.l);
  g.beginPath(); g.ellipse(21.5, -1, 4.6, 13, 0, 0, Math.PI * 2); g.fillStyle = METAL.d; g.fill();
  glowDot(g, 23, -1, 6, '#b36bff');
  g.beginPath(); g.ellipse(22.5, -1, 3, 7, 0, 0, Math.PI * 2); inked(g, '#c9a2ff', 2);
  g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.beginPath(); g.ellipse(22.5, -1, 1.4, 4, 0, 0.4, 4.2); g.stroke();
  // two arms curving from the dish rim to hold the emitter tip
  for (const sy of [-1, 1]) {
    g.beginPath(); g.moveTo(19, -1 + sy * 15); g.quadraticCurveTo(30, -1 + sy * 12, 31, -1 + sy * 3);
    g.lineCap = 'round'; g.lineWidth = 5.4; g.strokeStyle = INK; g.stroke(); g.lineWidth = 2.6; g.strokeStyle = METAL.l; g.stroke();
  }
  g.beginPath(); g.arc(31, -1, 2.6, 0, Math.PI * 2); inked(g, '#e6d4ff', 1.8);
  flare(g, 31.5, -1, 2.8, '#b36bff');
  cable(g, -24, -18, -10, -28, 4, -6, '#b36bff');
  rivet(g, -26, 5); rivet(g, -6, 5);
}

// Mining Drill: an orange gearbox driving a hollow core-drill barrel: spiral ridges, a toothed
// crown at the open end and the mining laser glowing inside, with an exhaust stack
function miningDrill(g: G) {
  box(g, -32, -12, 30, 24, 7, PAINT.orange);
  // big gear on the side
  g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 7.5 : 9.5; g.lineTo(-13 + Math.cos(a) * r, -1 + Math.sin(a) * r); } g.closePath(); inked(g, METAL.l, 2.4);
  g.beginPath(); g.arc(-13, -1, 3.4, 0, Math.PI * 2); inked(g, METAL.d, 2);
  // collar, then the barrel with spiral ridges
  tube(g, -2, 6, 0, 9, METAL);
  tube(g, 6, 32, 0, 8, METAL);
  g.save(); g.beginPath(); g.rect(6, -8, 26, 16); g.clip();
  g.strokeStyle = INK; g.lineWidth = 2;
  for (let x = 8; x < 34; x += 6) { g.beginPath(); g.moveTo(x, -10); g.lineTo(x + 5, 10); g.stroke(); }
  g.restore();
  // cutting teeth round the crown, then the open end with the laser inside
  g.fillStyle = METAL.l;
  for (const y of [-9, 9]) for (const x of [28, 32]) { path(g, [[x, y], [x + 3, y + Math.sign(y) * 3.5], [x + 5, y]]); inked(g, METAL.l, 2); }
  muzzle(g, 33, 0, 9, METAL.l, '#ffb347');
  glowDot(g, 35, 0, 4, '#ffd08a');
  // hazard band on the collar and the exhaust stack with a puff
  g.fillStyle = '#ffc93c'; g.fillRect(-1, -8.5, 3, 17);
  g.beginPath(); g.rect(-28, -27, 6, 10); inked(g, METAL.d, 2.4);
  g.beginPath(); g.rect(-29.5, -29, 9, 3); inked(g, METAL.l, 2);
  g.fillStyle = 'rgba(220,220,230,0.8)'; for (const [x, y, r] of [[-25, -34, 3.5], [-20, -38, 3], [-15, -41, 2.3]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  rivet(g, -29, -8); rivet(g, -29, 0);
}

// Plasma Cutter: a green body holding a curved blade frame with a glowing plasma edge
function plasmaCutter(g: G) {
  box(g, -30, -10, 26, 20, 6, PAINT.green);
  // plasma tanks on top
  for (const tx of [-27, -18]) { g.beginPath(); g.roundRect(tx, -23, 7, 10, 3.5); inked(g, '#d8ffd2', 2.2); g.fillStyle = '#5cff8a'; g.fillRect(tx + 2, -19, 3, 5); }
  tube(g, -4, 8, 0, 4.5, METAL);
  // the blade frame: a curved jaw, open to the front
  g.beginPath(); g.moveTo(6, -4); g.quadraticCurveTo(22, -26, 36, -12); g.lineTo(32, -8); g.quadraticCurveTo(22, -18, 10, 0); g.closePath(); inked(g, METAL.l);
  g.beginPath(); g.moveTo(6, 4); g.quadraticCurveTo(22, 22, 36, 10); g.lineTo(32, 7); g.quadraticCurveTo(22, 14, 10, 1); g.closePath(); inked(g, METAL.m);
  // the plasma edge between the jaws
  glowDot(g, 26, -1, 6, '#5cff8a');
  g.strokeStyle = INK; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(33, -9); g.quadraticCurveTo(26, -1, 33, 8); g.stroke();
  g.strokeStyle = '#7dffa0'; g.lineWidth = 3.4; g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke();
  g.beginPath(); g.arc(8, 0, 3.5, 0, Math.PI * 2); inked(g, '#5cff8a', 2);
  slots(g, -25, -5, 3, 4, 8, PAINT.green.d);
}

// Arc Thrower: a copper coil stack topped with a ball that throws lightning
function arcThrower(g: G) {
  box(g, -32, -11, 26, 22, 7, PAINT.copper);
  // copper coil wound round the barrel, smallest turns at the front
  const turns = [[0, 3, 11], [5, 3, 10.5], [10, 2.8, 9.5], [15, 2.6, 8.5]];
  for (const [x, rx, ry] of turns) ringBack(g, x, 0, rx, ry, PAINT.copper.l, 2.8);
  tube(g, -6, 20, 0, 4.5, METAL);
  for (const [x, rx, ry] of turns) ringFront(g, x, 0, rx, ry, PAINT.copper.l, 2.8);
  // the discharge ball and its arcs
  g.beginPath(); g.arc(25, 0, 6.5, 0, Math.PI * 2); inked(g, '#c9f6ff', 2.6);
  flare(g, 25, 0, 3, '#7ff0ff');
  bolt(g, [[30, -3], [35, -8], [33, -11], [40, -16]]);
  bolt(g, [[31, 1], [37, 0], [36, 4], [43, 5]]);
  bolt(g, [[29, 4], [32, 10], [30, 13], [35, 18]]);
  // a glass capacitor jar on top, copper-banded, with a glowing filament
  g.beginPath(); g.roundRect(-27, -31, 16, 19, [7, 7, 2, 2]); inked(g, 'rgba(200,246,255,0.85)', 2.6);
  g.strokeStyle = '#7ff0ff'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-19, -14); for (let k = 0; k < 4; k++) g.lineTo(-19 + (k % 2 ? 3 : -3), -17 - k * 3); g.stroke();
  flare(g, -19, -27, 2.2, '#7ff0ff');
  g.beginPath(); g.rect(-28, -16, 18, 4); inked(g, PAINT.copper.m, 2);
  g.beginPath(); g.rect(-23, -35, 8, 4); inked(g, PAINT.copper.l, 2);
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(-25, -28, 1.6, 9);
  rivet(g, -28, 7); rivet(g, -10, 7);
}

// Salvage Ray: a hazard-yellow emitter with a three-finger grab claw and a green tractor cone
function salvageRay(g: G) {
  box(g, -32, -11, 26, 22, 7, PAINT.yellow);
  g.save(); g.beginPath(); g.rect(-31, -9, 24, 6); g.clip(); g.fillStyle = INK; for (let i = -40; i < 0; i += 6) { path(g, [[i, -3], [i + 3, -3], [i + 9, -9], [i + 6, -9]]); g.fill(); } g.restore();
  tube(g, -6, 12, 0, 5.5, METAL);
  // tractor cone
  const cone = g.createLinearGradient(14, 0, 44, 0);
  cone.addColorStop(0, 'rgba(92,255,138,0.65)'); cone.addColorStop(1, 'rgba(92,255,138,0)');
  g.fillStyle = cone; path(g, [[14, -3], [44, -16], [44, 16], [14, 3]]); g.fill();
  // pulses travelling up the beam, fading with distance
  g.lineWidth = 1.4;
  for (const x of [24, 32, 40]) {
    g.strokeStyle = `rgba(160,255,190,${0.95 - (x - 24) / 24})`;
    g.beginPath(); g.ellipse(x, 0, 1.6, 3 + (x - 14) * 0.43, 0, 0, Math.PI * 2); g.stroke();
  }
  // claw fingers
  for (const [ang, len] of [[-0.75, 15], [0, 13], [0.75, 15]]) {
    g.save(); g.translate(14, 0); g.rotate(ang);
    path(g, [[0, -2.5], [len * 0.6, -3], [len, 1], [len * 0.6, 2.5], [0, 2.5]]); inked(g, METAL.l, 2.4);
    g.restore();
  }
  g.beginPath(); g.arc(14, 0, 4.5, 0, Math.PI * 2); inked(g, METAL.d, 2.4);
  // warning beacon on top
  g.beginPath(); g.roundRect(-24, -21, 9, 7, [4, 4, 1, 1]); inked(g, '#ff9f2e', 2.2);
  glowDot(g, -19.5, -18, 3, '#ff9f2e');
  rivet(g, -29, 1); rivet(g, -9, 1);
}

// Cryo Lance: a frosty white lance with an ice-blue coolant tank and frozen crystals at the tip
function cryoLance(g: G) {
  box(g, -34, -10, 26, 20, 6, PAINT.ice);
  // coolant tank with a level window and a snowflake decal
  g.beginPath(); g.roundRect(-32, -24, 22, 11, 5.5); inked(g, '#bfe8ff', 2.6);
  g.fillStyle = '#4ab8ff'; g.beginPath(); g.roundRect(-29, -19, 16, 4, 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(-29, -22, 8, 1.4);
  g.strokeStyle = '#4ab8ff'; g.lineWidth = 1.6; for (let a = 0; a < 3; a++) { g.beginPath(); g.moveTo(-28.5 + Math.cos(a * 1.05) * 4, -2 + Math.sin(a * 1.05) * 4); g.lineTo(-28.5 - Math.cos(a * 1.05) * 4, -2 - Math.sin(a * 1.05) * 4); g.stroke(); }
  // the lance: long and slim
  tube(g, -8, 22, 0, 4, PAINT.ice);
  ring(g, 0, 0, 4, 3.5, '#4ab8ff'); ring(g, 10, 0, 4, 3.5, '#4ab8ff');
  // a frosted bell that flares open, the freezing beam glowing inside
  path(g, [[22, -4], [31, -7], [31, 7], [22, 4]]); inked(g, '#bfe8ff', 2.6);
  // ice crystals growing back from the rim
  for (const [x, y, a, l] of [[29, -6, -2.3, 8], [29, 6, 2.3, 8], [25, -5, -1.9, 6], [25, 5, 1.9, 6]]) {
    g.save(); g.translate(x, y); g.rotate(a); path(g, [[0, -2], [l, 0], [0, 2]]); inked(g, '#e8f8ff', 2); g.restore();
  }
  muzzle(g, 31, 0, 7, '#e8f8ff', '#9fe4ff');
  glowDot(g, 33, 0, 4, '#9fe4ff');
  cable(g, -12, -18, -2, -16, 4, -4, '#4ab8ff');
}

// Graviton Lance: a dark barrel threaded through three violet gravity rings, ending in a black orb
function gravitonLance(g: G) {
  box(g, -34, -11, 26, 22, 7, PAINT.black);
  for (let i = 0; i < 3; i++) { g.fillStyle = '#b36bff'; g.fillRect(-30 + i * 7, -5, 4, 10); }
  const rings: [number, number, number, string][] = [[2, 4, 13, '#b36bff'], [12, 3.6, 11, '#c99aff'], [21, 3.2, 9, '#e0c8ff']];
  for (const [x, rx, ry, c] of rings) ringBack(g, x, 0, rx, ry, c);
  tube(g, -8, 26, 0, 4, PAINT.black);
  // field lines through the rings
  g.strokeStyle = 'rgba(200,160,255,0.55)'; g.lineWidth = 1.2; for (const y of [-6, 6]) { g.beginPath(); g.moveTo(-2, y * 1.6); g.quadraticCurveTo(14, y, 30, y * 0.3); g.stroke(); }
  for (const [x, rx, ry, c] of rings) ringFront(g, x, 0, rx, ry, c);
  // the orb, with a halo and a bright rim
  glowDot(g, 33, 0, 8, '#b36bff');
  g.beginPath(); g.arc(33, 0, 7.5, 0, Math.PI * 2); inked(g, '#120c24', 2.8);
  g.strokeStyle = '#d8b8ff'; g.lineWidth = 1.6; g.beginPath(); g.arc(33, 0, 5.5, -2.4, -0.6); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(30.5, -3, 1.2, 0, Math.PI * 2); g.fill();
  // stabiliser fins
  path(g, [[-30, -11], [-26, -24], [-18, -24], [-16, -11]]); inked(g, PAINT.black.l, 2.4);
  g.fillStyle = '#b36bff'; g.fillRect(-24, -21, 5, 3);
}

// Nova Cannon: a crimson cannon with heat fins and a flared bell holding a glowing star core
function novaCannon(g: G) {
  box(g, -34, -13, 28, 26, 8, PAINT.crimson);
  tube(g, -6, 20, 0, 7, METAL);
  // heat fins, each with a glowing edge
  for (const fx of [-2, 5, 12]) {
    g.beginPath(); g.roundRect(fx, -12, 4, 24, 1.5); inked(g, PAINT.crimson.m, 2.2);
    g.fillStyle = PAINT.crimson.l; g.fillRect(fx + 1, -11, 2, 22);
    g.fillStyle = '#ffd08a'; g.fillRect(fx + 1, -11, 2, 2.5);
  }
  // flared bell
  path(g, [[18, -7], [36, -17], [36, 17], [18, 7]]); inked(g, METAL.l);
  g.fillStyle = METAL.d; path(g, [[18, 3], [36, 8], [36, 17], [18, 7]]); g.fill();
  g.beginPath(); g.ellipse(36, 0, 6, 17, 0, 0, Math.PI * 2); inked(g, METAL.d);
  const bell = g.createRadialGradient(37, 0, 0, 37, 0, 13);
  bell.addColorStop(0, '#fff3c0'); bell.addColorStop(0.45, '#ffb347'); bell.addColorStop(1, '#d9473a');
  g.beginPath(); g.ellipse(36.5, 0, 4, 13, 0, 0, Math.PI * 2); g.fillStyle = bell; g.fill();
  flare(g, 38, 0, 5, '#ffb347');
  // core gauge on the breech
  g.beginPath(); g.arc(-25, -4, 6, 0, Math.PI * 2); inked(g, '#fff3c0', 2.4);
  g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(-25, -4); g.lineTo(-21.5, -7.5); g.stroke();
  g.fillStyle = '#ff5a3a'; g.beginPath(); g.arc(-25, -4, 1.5, 0, Math.PI * 2); g.fill();
  rivet(g, -30, 9); rivet(g, -30, -9); rivet(g, -10, -9);
}

// Prism Splitter: a white emitter firing into a faceted crystal held in a cradle, which fans the
// beam out into three coloured rays
function prismSplitter(g: G) {
  box(g, -34, -10, 26, 20, 6, PAINT.white);
  g.fillStyle = '#ff5ad1'; g.fillRect(-31, -2, 22, 4);
  tube(g, -8, 8, 0, 4, METAL);
  ring(g, 2, 0, 4, 3.5, '#ff5ad1');
  // the three rays: soft tapered light, brightest at the crystal
  for (const [ang, col] of [[-0.42, '255,90,170'], [0, '255,215,90'], [0.42, '90,200,255']] as [number, string][]) {
    g.save(); g.translate(30, 0); g.rotate(ang);
    const lg = g.createLinearGradient(0, 0, 26, 0);
    lg.addColorStop(0, `rgba(${col},0.95)`); lg.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = lg; g.beginPath(); g.moveTo(0, -1.6); g.lineTo(26, -4.5); g.lineTo(26, 4.5); g.lineTo(0, 1.6); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(0, -0.5, 12, 1);
    g.restore();
  }
  // the crystal: an elongated gem seen in three-quarter view, three facets
  const T = [[10, 0], [15, -8], [27, -6], [32, 0], [27, 6], [15, 8]];
  g.fillStyle = '#d9b8ff'; path(g, [T[0], T[1], T[2], T[3]]); g.fill();
  g.fillStyle = '#b48aff'; path(g, [T[0], T[3], T[4], T[5]]); g.fill();
  g.fillStyle = '#f2e6ff'; path(g, [[15, -8], [27, -6], [24, -2], [16, -3]]); g.fill();
  const inner = g.createRadialGradient(24, 0, 0, 24, 0, 9);
  inner.addColorStop(0, 'rgba(255,255,255,0.9)'); inner.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = inner; path(g, T); g.fill();
  g.strokeStyle = 'rgba(80,40,140,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(10, 0); g.lineTo(32, 0); g.moveTo(16, -3); g.lineTo(24, -2); g.lineTo(32, 0); g.stroke();
  path(g, T); g.strokeStyle = INK; g.lineWidth = 2.6; g.lineJoin = 'round'; g.stroke();
  flare(g, 31, 0, 2.4, '#ffffff');
  // cradle: two arms reaching from the barrel round the crystal
  for (const sy of [-1, 1]) {
    g.beginPath(); g.moveTo(6, sy * 3.5); g.quadraticCurveTo(10, sy * 13, 20, sy * 10); g.lineWidth = 5.4; g.strokeStyle = INK; g.lineCap = 'round'; g.stroke();
    g.lineWidth = 2.6; g.strokeStyle = METAL.l; g.stroke();
  }
  // targeting sensor on top with a pink lens
  box(g, -29, -21, 14, 8, 3, PAINT.white);
  g.beginPath(); g.arc(-13, -17, 4, 0, Math.PI * 2); inked(g, '#ffd6f4', 2.2);
  g.fillStyle = '#ff5ad1'; g.beginPath(); g.arc(-12.6, -17, 2, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.fillRect(-14.2, -19, 1.3, 1.3);
  rivet(g, -30, 6); rivet(g, -12, 6);
}

// Quasar Driver: a heavy black-and-gold cannon threaded through two glowing accretion rings
function quasarDriver(g: G) {
  box(g, -36, -14, 30, 28, 8, PAINT.black);
  g.fillStyle = PAINT.gold.m; g.fillRect(-35, -13, 28, 3); g.fillRect(-35, 8, 28, 3);
  const rings: [number, number, number, string][] = [[9, 5.5, 17, '#ffe48a'], [19, 5, 14, '#fff6c9']];
  for (const [x, rx, ry, c] of rings) ringBack(g, x, 0, rx, ry, c, 3.8);
  tube(g, -6, 30, 0, 7.5, PAINT.black);
  ring(g, 0, 0, 7.5, 4, PAINT.gold.m); ring(g, 27, 0, 7.5, 4, PAINT.gold.m);
  for (const [x, rx, ry, c] of rings) ringFront(g, x, 0, rx, ry, c, 3.8);
  // sparks riding the rings
  for (const [x, y] of [[12, -15], [21, 11]]) flare(g, x, y, 1.6, '#ffe48a');
  muzzle(g, 31, 0, 8.5, PAINT.gold.m, '#fff3c0');
  flare(g, 33, 0, 4.5, '#ffc93c');
  // core window
  g.beginPath(); g.arc(-21, 0, 7, 0, Math.PI * 2); inked(g, PAINT.gold.m, 2.4);
  g.beginPath(); g.arc(-21, 0, 4.2, 0, Math.PI * 2); g.fillStyle = '#2a2140'; g.fill();
  flare(g, -21, 0, 2.6, '#ffc93c');
  // antenna with a beacon
  g.beginPath(); g.rect(-23, -22, 4, 8); inked(g, PAINT.black.l, 2);
  g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(-21, -22); g.lineTo(-21, -30); g.stroke();
  flare(g, -21, -31, 2, '#ffc93c');
}

// Starbreaker: a huge siege cannon, navy plate with gold trim, an armour crest and a sun burning in the muzzle
function starbreaker(g: G) {
  box(g, -40, -16, 34, 32, 9, PAINT.navy);
  // stepped armour plates on the back, gold-edged
  g.beginPath(); g.roundRect(-46, -12, 7, 26, 2); inked(g, PAINT.navy.d, 2.4);
  g.fillStyle = PAINT.gold.m; g.fillRect(-45, -11, 2, 24);
  rivet(g, -42.5, -6); rivet(g, -42.5, 8);
  g.fillStyle = PAINT.gold.m; g.fillRect(-39, -15, 32, 3); g.fillRect(-39, 11, 32, 3);
  // gold medallion with a set gem
  g.beginPath(); g.arc(-27, -3, 7, 0, Math.PI * 2); inked(g, PAINT.gold.m, 2.4);
  g.beginPath(); g.arc(-27, -3, 4.8, 0, Math.PI * 2); g.strokeStyle = PAINT.gold.d; g.lineWidth = 1.4; g.stroke();
  g.beginPath(); g.moveTo(-27, -6.5); g.lineTo(-24, -3); g.lineTo(-27, 0.5); g.lineTo(-30, -3); g.closePath(); inked(g, '#ff6a5a', 1.6);
  g.fillStyle = '#fff'; g.fillRect(-28, -5, 1.3, 1.3);
  // stepped barrel: a thick armoured section, then the bore, gold bands
  tube(g, -6, 16, 0, 13, PAINT.navy);
  slots(g, 0, -8, 3, 4, 16, PAINT.navy.d);
  tube(g, 16, 38, 0, 9.5, METAL);
  ring(g, -4, 0, 12, 4.5, PAINT.gold.m); ring(g, 16, 0, 12, 6, PAINT.gold.m); ring(g, 27, 0, 9.5, 4, PAINT.gold.m);
  // muzzle collar and the sun inside
  g.beginPath(); g.roundRect(36, -13, 8, 26, 3); inked(g, PAINT.gold.m);
  g.fillStyle = PAINT.gold.d; g.fillRect(37.5, 4, 5, 7);
  muzzle(g, 44, 0, 11, PAINT.gold.d, '#ff9f2e');
  flare(g, 46, 0, 6, '#ffc93c');
  // top sight with a lens
  box(g, -32, -30, 16, 9, 3, PAINT.navy);
  g.beginPath(); g.arc(-14, -26, 4.5, 0, Math.PI * 2); inked(g, '#9fe4ff', 2.2);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(-15.5, -27.5, 1.3, 0, Math.PI * 2); g.fill();
  rivet(g, -37, 7); rivet(g, -9, 7);
}

// Strobe Repeater: a slim copper body, a long barrel with cooling rings, a drum of power cells
// underneath and a cyan glow at the muzzle
function strobeRepeater(g: G) {
  box(g, -30, -9, 26, 16, 6, PAINT.copper);
  slots(g, -26, -5, 3, 4, 7, PAINT.copper.d);
  tube(g, -4, 36, -2, 2.6, METAL);
  for (const bx of [4, 12, 20]) ring(g, bx, -2, 5, 2.6, METAL.l);
  // the drum, with cell ends showing round its face
  g.beginPath(); g.arc(-15, 12, 8, 0, Math.PI * 2); inked(g, METAL.d, 2.6);
  g.fillStyle = '#bff6ff';
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g.beginPath(); g.arc(-15 + Math.cos(a) * 4.6, 12 + Math.sin(a) * 4.6, 1.3, 0, Math.PI * 2); g.fill(); }
  g.beginPath(); g.arc(-15, 12, 2, 0, Math.PI * 2); inked(g, METAL.l, 1.6);
  // feed from the drum into the body
  g.beginPath(); g.rect(-11, 4, 6, 5); inked(g, METAL.d, 2);
  glowDot(g, 38, -2, 3, '#5ae0ff');
  muzzle(g, 37, -2, 3.6, METAL.dd, '#7fe3ff');
  // a small sight rail on top
  g.beginPath(); g.roundRect(-24, -15, 14, 5, 2); inked(g, PAINT.copper.d, 2);
  glowDot(g, -12, -12.5, 2, '#5ae0ff');
  rivet(g, -27, 3); rivet(g, -8, 3);
}

// each gun, and the point on it that sits on the mount's bolt
export const WEAPONS: Record<string, Weapon> = {
  'Pulse Laser': { draw: pulseLaser, pivot: [-12, 4] },
  'Heavy Blaster': { draw: heavyBlaster, pivot: [-18, 2] },
  'Railgun': { draw: railgun, pivot: [-24, 9] },
  'Ion Beam': { draw: ionBeam, pivot: [-16, 3] },
  'Mining Drill': { draw: miningDrill, pivot: [-27, 7] },
  'Plasma Cutter': { draw: plasmaCutter, pivot: [-16, 3] },
  'Arc Thrower': { draw: arcThrower, pivot: [-18, 4] },
  'Salvage Ray': { draw: salvageRay, pivot: [-18, 4] },
  'Cryo Lance': { draw: cryoLance, pivot: [-16, 5] },
  'Graviton Lance': { draw: gravitonLance, pivot: [-20, 4] },
  'Nova Cannon': { draw: novaCannon, pivot: [-13, 8] },
  'Prism Splitter': { draw: prismSplitter, pivot: [-20, 3] },
  'Quasar Driver': { draw: quasarDriver, pivot: [-11, 10] },
  'Starbreaker': { draw: starbreaker, pivot: [-14, 10] },
  'Strobe Repeater': { draw: strobeRepeater, pivot: [-14, 3] },
};
function compose(g: G, w: Weapon, acc: string) {
  g.save(); g.translate(0, 6); mount(g, acc); g.restore();
  g.save(); g.rotate(-0.5);
  g.save(); g.translate(-w.pivot[0], -w.pivot[1]); w.draw(g); g.restore();
  trunnion(g);
  g.restore();
}
// the painted area of a weapon in its own units, measured once
const bounds: Record<string, { x: number; y: number; w: number; h: number }> = {};
function measure(name: string) {
  if (bounds[name]) return bounds[name];
  const S = 2, R = 120;
  const c = document.createElement('canvas'); c.width = c.height = R * 2 * S;
  const g = c.getContext('2d')!; g.translate(R * S, R * S); g.scale(S, S); compose(g, WEAPONS[name], '#888');
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  c.width = c.height = 0;
  return (bounds[name] = { x: x0 / S - R, y: y0 / S - R, w: (x1 - x0) / S, h: (y1 - y0) / S });
}
// draws a weapon filling a size x size tile, with a margin
function drawWeapon(g: G, name: string, size: number, acc: string, margin = 0.1) {
  const b = measure(name);
  const room = size * (1 - margin * 2);
  const k = Math.min(room / b.w, room / b.h);
  g.save();
  g.translate(size / 2 - (b.x + b.w / 2) * k, size / 2 - (b.y + b.h / 2) * k);
  g.scale(k, k); compose(g, WEAPONS[name], acc);
  g.restore();
}

// A size x size icon (in CSS pixels) for the named weapon, at the given pixel density.
export function makeWeaponIcon(name: string, size: number, dpr: number, accent: string): HTMLCanvasElement {
  return cachedCanvas(`weapon|${name}|${size}|${dpr}|${accent}`, () => paintWeaponIcon(name, size, dpr, accent));
}

// Measures every weapon's outline ahead of time, one job per weapon (see whenIdle).
export const weaponWarmups = () => Object.keys(WEAPONS).map((n) => () => void measure(n));

function paintWeaponIcon(name: string, size: number, dpr: number, accent: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(size * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  drawWeapon(g, name, size, accent);
  return c;
}
