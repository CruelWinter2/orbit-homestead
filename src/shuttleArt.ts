// Ondra's cargo lander: a sealed cargo capsule (scorched from re-entry, a door with a bolted
// porthole showing crystals inside) on a gold-foil descent stage with four shock-absorbing legs,
// a main engine and two angled retro thrusters.
// paintShuttle draws the body once into a cached picture; paintShuttleFlames draws the engine
// flames every frame, behind the body, so they can flicker and power up and down. Both draw
// centred on (0, 0) in a SHUTTLE_SIZE box, the footpads resting on its bottom edge.
import { INK } from './sprites';

type Ctx = CanvasRenderingContext2D;

export const SHUTTLE_SIZE = { w: 160, h: 140 };
// how far the lander's own drawing is shifted down so its feet sit on the box's bottom edge
const DROP = 17;
// where each engine's mouth is and which way it points (radians from straight down), and the
// width and length of its flame at full power
const ENGINES = [
  { x: 0, y: 36, a: 0, w: 24, len: 26 },
  { x: -32.3, y: 24.7, a: 0.25, w: 12, len: 14 },
  { x: 32.3, y: 24.7, a: -0.25, w: 12, len: 14 },
];

const lin = (g: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
  const l = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, col] of stops) l.addColorStop(o, col);
  return l;
};
const vgrad = (g: Ctx, y0: number, y1: number, a: string, b: string, m?: string) =>
  lin(g, 0, y0, 0, y1, m ? [[0, a], [0.45, m], [1, b]] : [[0, a], [1, b]]);

function shape(g: Ctx, fill: string | CanvasGradient | null, lw: number, path: () => void) {
  g.beginPath();
  path();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (lw) {
    g.strokeStyle = INK;
    g.lineWidth = lw;
    g.stroke();
  }
}
const rr = (g: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, lw = 2.2) =>
  shape(g, fill, lw, () => g.roundRect(x, y, w, h, r));
const circ = (g: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient, lw = 1.8) =>
  shape(g, fill, lw, () => g.arc(x, y, r, 0, Math.PI * 2));
function line(g: Ctx, pts: [number, number][], w: number, col = INK) {
  g.beginPath();
  g.moveTo(...pts[0]);
  for (const p of pts.slice(1)) g.lineTo(...p);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}
// an outlined bar: ink underneath, colour on top
function strut(g: Ctx, pts: [number, number][], w: number, col: string) {
  line(g, pts, w + 2.6);
  line(g, pts, w, col);
}
function glowAt(g: Ctx, x: number, y: number, r: number, col: string) {
  const rg = g.createRadialGradient(x, y, 0, x, y, r);
  rg.addColorStop(0, col);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
function gem(g: Ctx, x: number, y: number, s: number, col: string) {
  shape(g, col, 1.1, () => {
    g.moveTo(x, y - s);
    g.lineTo(x + s * 0.6, y);
    g.lineTo(x, y + s * 0.8);
    g.lineTo(x - s * 0.6, y);
    g.closePath();
  });
}
// an engine bell from (x, y) pointing along angle a (0 = down), mouth width w, length l
function bell(g: Ctx, x: number, y: number, a: number, w: number, l: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  shape(g, vgrad(g, 0, l, '#9aa3b4', '#4b5263'), 2, () => {
    g.moveTo(-w * 0.22, 0);
    g.quadraticCurveTo(-w * 0.26, l * 0.6, -w / 2, l);
    g.lineTo(w / 2, l);
    g.quadraticCurveTo(w * 0.26, l * 0.6, w * 0.22, 0);
    g.closePath();
  });
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(-w * 0.12, 2);
  g.quadraticCurveTo(-w * 0.16, l * 0.6, -w * 0.32, l - 1);
  g.stroke();
  g.restore();
}
// a small steering thruster block with nozzles facing the given directions
function rcs(g: Ctx, x: number, y: number, dirs: number[]) {
  rr(g, x - 3, y - 3, 6, 6, 1.5, '#5f6878', 1.2);
  for (const d of dirs) {
    g.save();
    g.translate(x, y);
    g.rotate(d);
    rr(g, -1.3, 2.5, 2.6, 3.5, 0.8, '#3a3150', 0.9);
    g.restore();
  }
}
// crinkled gold foil: a gradient with soft wrinkle highlights and shadows
function foil(g: Ctx, x: number, y: number, w: number, h: number) {
  rr(g, x, y, w, h, 3, lin(g, x, y, x + w, y + h, [[0, '#ffe08a'], [0.35, '#d9a23a'], [0.6, '#f5c45a'], [1, '#a8741c']]));
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 3);
  g.clip();
  g.strokeStyle = 'rgba(255,250,210,0.55)';
  g.lineWidth = 1.2;
  for (let k = 0; k < 7; k++) {
    const xx = x + 4 + ((k * 37) % w);
    g.beginPath();
    g.moveTo(xx, y + 2);
    g.quadraticCurveTo(xx + 5, y + h * 0.5, xx - 2, y + h - 2);
    g.stroke();
  }
  g.strokeStyle = 'rgba(120,70,10,0.35)';
  for (let k = 0; k < 6; k++) {
    const xx = x + 10 + ((k * 29) % w);
    g.beginPath();
    g.moveTo(xx, y + h - 3);
    g.quadraticCurveTo(xx - 4, y + h * 0.4, xx + 3, y + 3);
    g.stroke();
  }
  g.restore();
}

export function paintShuttle(g: Ctx) {
  g.save();
  g.translate(0, DROP);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  // far legs
  for (const sx of [-1, 1]) {
    strut(g, [[sx * 22, 8], [sx * 48, 44]], 3.5, '#8a93a6');
    rr(g, sx * 48 - 7, 43, 14, 4, 2, '#8a93a6', 1.4);
  }
  // main engine and the two angled retro thrusters
  bell(g, 0, 20, 0, 24, 16);
  bell(g, -30, 16, 0.25, 12, 9);
  bell(g, 30, 16, -0.25, 12, 9);
  // descent stage: gold foil between dark frame bands, two tanks and a vent panel
  foil(g, -46, -10, 92, 28);
  rr(g, -48, -14, 96, 6, 2, '#5f6878', 1.8);
  rr(g, -48, 16, 96, 6, 2, '#5f6878', 1.8);
  for (const x of [-26, 26]) {
    circ(g, x, 4, 9, vgrad(g, -5, 13, '#e8ecf2', '#8e9bb4'), 1.8);
    line(g, [[x - 5, 0], [x - 2, -3]], 1.4, 'rgba(255,255,255,0.8)');
  }
  rr(g, -10, -6, 20, 18, 3, '#3a3150', 1.6);
  for (const y of [-2, 3, 8]) line(g, [[-6, y], [6, y]], 1.2, 'rgba(127,227,255,0.6)');
  // near legs: a shock strut with a piston sleeve, a brace and a footpad
  for (const sx of [-1, 1]) {
    strut(g, [[sx * 40, -6], [sx * 68, 44]], 4.4, '#c9ced8');
    strut(g, [[sx * 52, 15], [sx * 60, 30]], 6, '#8a93a6');
    strut(g, [[sx * 44, 18], [sx * 58, 36]], 2.4, '#a9b3c4');
    rr(g, sx * 68 - 10, 43, 20, 5, 2.5, '#a9b3c4', 1.8);
  }
  rcs(g, -50, 0, [0, Math.PI / 2, Math.PI]);
  rcs(g, 50, 0, [0, -Math.PI / 2, Math.PI]);
  // the sealed cargo capsule, scorched from the bottom up
  const capsule = () => {
    g.moveTo(-40, -14);
    g.lineTo(-24, -58);
    g.quadraticCurveTo(0, -72, 24, -58);
    g.lineTo(40, -14);
    g.closePath();
  };
  shape(g, vgrad(g, -70, -14, '#f4f1ea', '#b9c2d2'), 2.8, capsule);
  g.save();
  g.beginPath();
  capsule();
  g.clip();
  g.fillStyle = lin(g, 0, -14, 0, -46, [[0, 'rgba(40,24,30,0.85)'], [0.45, 'rgba(90,50,40,0.45)'], [1, 'rgba(90,50,40,0)']]);
  g.fillRect(-44, -48, 88, 36);
  g.strokeStyle = 'rgba(40,24,30,0.4)';
  g.lineWidth = 2;
  for (const x of [-30, -18, -6, 8, 20, 32]) {
    g.beginPath();
    g.moveTo(x, -14);
    g.quadraticCurveTo(x + 2, -30, x - 1, -44 + (x % 3) * 2);
    g.stroke();
  }
  g.strokeStyle = 'rgba(29,20,51,0.3)';
  g.lineWidth = 1.2;
  for (const y of [-26, -40, -52]) {
    g.beginPath();
    g.moveTo(-50, y);
    g.lineTo(50, y);
    g.stroke();
  }
  g.restore();
  shape(g, null, 2.8, capsule);
  // heat-shield band where the capsule meets the stage
  rr(g, -44, -18, 88, 6, 2, lin(g, -44, 0, 44, 0, [[0, '#3a2a30'], [0.5, '#5a3a34'], [1, '#3a2a30']]), 2);
  // cargo door: a panel with a curved top, two hinge pins, a bolted porthole and a latch handle
  shape(g, vgrad(g, -56, -20, '#dfe4ec', '#aab3c3'), 2, () => {
    g.moveTo(-15, -20);
    g.lineTo(-15, -44);
    g.quadraticCurveTo(-15, -56, 0, -56);
    g.quadraticCurveTo(15, -56, 15, -44);
    g.lineTo(15, -20);
    g.closePath();
  });
  for (const y of [-46, -26]) rr(g, -18, y - 3, 4, 6, 1.5, '#5f6878', 1);
  circ(g, 0, -40, 10.5, vgrad(g, -50, -30, '#c9ced8', '#6e778a'), 2);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.39;
    circ(g, Math.cos(a) * 8.6, -40 + Math.sin(a) * 8.6, 0.9, '#3a3150', 0.5);
  }
  circ(g, 0, -40, 7, '#1f1a40', 1.6);
  g.save();
  g.beginPath();
  g.arc(0, -40, 7, 0, Math.PI * 2);
  g.clip();
  glowAt(g, 0, -38, 11, 'rgba(90,224,255,0.75)');
  gem(g, -3, -38, 3.4, '#5ae0ff');
  gem(g, 1.5, -41, 4.2, '#b36bff');
  gem(g, 4, -37, 2.8, '#7fe3ff');
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.ellipse(-3, -44, 3, 1.4, -0.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
  rr(g, -5, -27, 10, 3.5, 1.5, '#5f6878', 1.1);
  // hazard band along the base
  g.save();
  g.beginPath();
  capsule();
  g.clip();
  g.fillStyle = '#ffd166';
  g.fillRect(-44, -20, 88, 3);
  g.restore();
  // docking probe on top and a folded antenna dish
  rr(g, -4, -76, 8, 8, 2, '#5f6878', 1.6);
  line(g, [[0, -76], [0, -82]], 2);
  circ(g, 0, -83, 2.2, '#c9ced8', 1);
  line(g, [[-24, -58], [-34, -66]], 1.8);
  shape(g, '#d8dde6', 1.6, () => g.ellipse(-36, -68, 6, 3, -0.6, 0, Math.PI * 2));
  // the nav light housings (their glow is drawn live, see paintShuttleLights)
  circ(g, -40, -16, 2.2, '#ff6b6b', 1);
  circ(g, 40, -16, 2.2, '#8dff8a', 1);
  g.restore();
}

// The engine flames at `power` (0 = off, 1 = full), flickering with time `t` (seconds); `still`
// holds them steady. Drawn behind the body, in the same box.
export function paintShuttleFlames(g: Ctx, power: number, t: number, still = false) {
  if (power <= 0.02) return;
  g.save();
  g.translate(0, DROP);
  ENGINES.forEach((e, k) => {
    const flick = still ? 1 : 1 + 0.14 * Math.sin(t * 31 + k * 2.1) + 0.08 * Math.sin(t * 53 + k);
    const len = e.len * power * flick;
    const w = e.w * (0.75 + 0.25 * power);
    g.save();
    g.translate(e.x, e.y);
    g.rotate(e.a);
    glowAt(g, 0, len * 0.45, len * 1.1 + 6, `rgba(255,170,80,${0.5 * power})`);
    shape(g, '#ffd27a', 1.4, () => {
      g.moveTo(-w * 0.42, -1);
      g.quadraticCurveTo(0, len * 1.5, w * 0.42, -1);
      g.closePath();
    });
    shape(g, '#fff6d0', 0, () => {
      g.moveTo(-w * 0.2, -1);
      g.quadraticCurveTo(0, len * 0.85, w * 0.2, -1);
      g.closePath();
    });
    g.restore();
  });
  g.restore();
}

// The red and green nav lights' glow: on while flying, blinking while parked (`on` decides).
export function paintShuttleLights(g: Ctx, on: boolean) {
  if (!on) return;
  g.save();
  g.translate(0, DROP);
  glowAt(g, -40, -16, 9, 'rgba(255,107,107,0.75)');
  glowAt(g, 40, -16, 9, 'rgba(141,255,138,0.75)');
  g.restore();
}
