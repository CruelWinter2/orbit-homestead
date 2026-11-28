// Ship skins, drones and pilots. Each skin is a palette plus a few features painted on top
// of a shared hull, so a new skin is a new entry in SHIP_ART rather than new drawing code.
import { INK, offscreen, rng } from './sprites';
import { DRONE_SKINS, FireMethod, SHIP_SKINS } from './balance';
import { drawPilot } from './pilots';

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];

interface ShipArt {
  hull: string; hullLight: string; hullDark: string;
  stripe: string; wing: string; wingDark: string; trim: string; glass: string;
  patch?: number; racing?: string; cargo?: boolean; armor?: boolean; fins?: boolean;
  drill?: boolean; glow?: string; crown?: boolean; stars?: boolean; hazard?: boolean;
}

export const SHIP_ART: Record<string, ShipArt> = {
  rustbucket: { hull: '#f2e3c6', hullLight: '#fff8ea', hullDark: '#c9b28c', stripe: '#ff8a3d', wing: '#4ecdc4', wingDark: '#2a9d8f', trim: '#7d8a99', glass: '#7fe3ff', patch: 1 },
  patchwork: { hull: '#d9c7a5', hullLight: '#f3e6cc', hullDark: '#a8916a', stripe: '#6fb3e0', wing: '#e0a458', wingDark: '#b07a33', trim: '#8a8f99', glass: '#9fe8ff', patch: 3 },
  redline: { hull: '#ff5a5a', hullLight: '#ff9a9a', hullDark: '#c23a3a', stripe: '#ffffff', wing: '#ff7a5a', wingDark: '#c24a2a', trim: '#3a3150', glass: '#c9f6ff', racing: '#ffffff', fins: true },
  prospector: { hull: '#8fa86b', hullLight: '#c3d79e', hullDark: '#5e7343', stripe: '#ffc93c', wing: '#a3865f', wingDark: '#6b5236', trim: '#c9a227', glass: '#bff5d0', drill: true },
  ironclad: { hull: '#7d8a99', hullLight: '#b5c0cc', hullDark: '#4e5865', stripe: '#c23a3a', wing: '#5f6b78', wingDark: '#3a434e', trim: '#3a3150', glass: '#ffb36b', armor: true },
  comet: { hull: '#e8f6ff', hullLight: '#ffffff', hullDark: '#9fc6e0', stripe: '#3aa0ff', wing: '#7fd6ff', wingDark: '#3a8fc9', trim: '#5f7fa0', glass: '#c9f6ff', fins: true, glow: '#7fe3ff' },
  aurora: { hull: '#7ee8c9', hullLight: '#c8fff0', hullDark: '#3aa889', stripe: '#ff7ac6', wing: '#c49bff', wingDark: '#8a5fd6', trim: '#ffffff', glass: '#fff0fa', glow: '#a8ffdf', fins: true },
  nebula: { hull: '#8a5fd6', hullLight: '#c49bff', hullDark: '#5a3a9c', stripe: '#ff7ac6', wing: '#5a3a9c', wingDark: '#33205e', trim: '#ffd1f0', glass: '#ffb3ec', glow: '#ff7ac6', stars: true, fins: true },
  solar: { hull: '#fff3c4', hullLight: '#ffffff', hullDark: '#e0b04a', stripe: '#ff9f43', wing: '#ffc93c', wingDark: '#d98a12', trim: '#c98a12', glass: '#ffe9a8', glow: '#ffb43c', crown: true, fins: true },
  void: { hull: '#2b2850', hullLight: '#4a45a0', hullDark: '#15132e', stripe: '#8ef0ff', wing: '#1f1c40', wingDark: '#0d0c20', trim: '#7b6cff', glass: '#8ef0ff', glow: '#9b8cff', stars: true, crown: true, fins: true },
};

// `barrels` are the x offsets (px) of each gun's muzzle, so multi-shot bolts leave from the real barrels.
export interface ShipSprite { canvas: HTMLCanvasElement; w: number; h: number; noseY: number; barrels: number[]; engines: Pt[] }

const HULL = (g: Ctx) => {
  g.beginPath();
  g.moveTo(0, -58);
  g.bezierCurveTo(20, -44, 24, -6, 20, 30);
  g.quadraticCurveTo(0, 40, -20, 30);
  g.bezierCurveTo(-24, -6, -20, -44, 0, -58);
  g.closePath();
};

export function makeShip(skinId: string, pilotId: string, scale: number, dpr: number): ShipSprite {
  const a = SHIP_ART[skinId] ?? SHIP_ART.rustbucket;
  const method = SHIP_SKINS.find((k) => k.id === skinId)?.method ?? 'single';
  const w = 160 * scale;
  const h = 160 * scale;
  const { c, g } = offscreen(w, h, dpr);
  g.translate(w / 2, h * 0.55);
  g.scale(scale, scale);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const outline = (lw = 3.5) => { g.strokeStyle = INK; g.lineWidth = lw; g.stroke(); };

  if (a.glow) {
    g.save();
    g.shadowColor = a.glow;
    g.shadowBlur = 22;
    HULL(g);
    g.fillStyle = a.glow;
    g.globalAlpha = 0.5;
    g.fill();
    g.restore();
  }

  // tail fins
  if (a.fins) {
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      g.beginPath();
      g.moveTo(14, 8);
      g.quadraticCurveTo(30, 18, 36, 44);
      g.lineTo(20, 32);
      g.closePath();
      g.fillStyle = a.stripe;
      g.fill();
      outline(3);
      g.restore();
    }
  }

  // wings
  for (const side of [-1, 1]) {
    g.save();
    g.scale(side, 1);
    g.beginPath();
    g.moveTo(12, -6);
    g.lineTo(58, 22);
    g.quadraticCurveTo(64, 30, 56, 34);
    g.lineTo(18, 28);
    g.closePath();
    const wg = g.createLinearGradient(12, -6, 58, 34);
    wg.addColorStop(0, a.wing);
    wg.addColorStop(1, a.wingDark);
    g.fillStyle = wg;
    g.fill();
    if (a.hazard) {
      g.save();
      g.clip();
      g.strokeStyle = '#3a3150';
      g.lineWidth = 5;
      for (let x = 0; x < 80; x += 12) {
        g.beginPath();
        g.moveTo(x, -10);
        g.lineTo(x - 20, 40);
        g.stroke();
      }
      g.restore();
    }
    outline();
    if (!a.hazard) {
      g.beginPath();
      g.moveTo(26, 8);
      g.lineTo(48, 22);
      g.lineTo(44, 26);
      g.lineTo(22, 14);
      g.closePath();
      g.fillStyle = a.stripe;
      g.fill();
      outline(2);
    }
    if (a.glow) {
      g.save();
      g.shadowColor = a.glow;
      g.shadowBlur = 8;
      g.strokeStyle = a.glow;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(18, 26);
      g.lineTo(54, 31);
      g.stroke();
      g.restore();
    }
    if (a.patch && a.patch > 1 && side > 0) patchAt(g, 36, 16, 9, '#c9b28c');
    g.beginPath();
    g.arc(56, 29, 4, 0, Math.PI * 2);
    g.fillStyle = a.trim;
    g.fill();
    outline(2);
    g.restore();
  }

  // side pods: engines, or cargo containers on a cargo skin
  for (const side of [-1, 1]) {
    g.save();
    g.translate(side * 26, 18);
    g.beginPath();
    if (a.cargo) g.roundRect(-12, -20, 24, 36, 4);
    else g.roundRect(-9, -18, 18, 34, 8);
    const pg = g.createLinearGradient(-12, 0, 12, 0);
    pg.addColorStop(0, a.cargo ? '#ff9f43' : a.trim);
    pg.addColorStop(0.4, a.cargo ? '#ffc07a' : '#b5c0cc');
    pg.addColorStop(1, a.cargo ? '#c96a1a' : '#55606d');
    g.fillStyle = pg;
    g.fill();
    outline();
    if (a.cargo) {
      g.strokeStyle = 'rgba(29,20,51,0.6)';
      g.lineWidth = 1.5;
      for (const yy of [-12, -4, 4]) {
        g.beginPath();
        g.moveTo(-10, yy);
        g.lineTo(10, yy);
        g.stroke();
      }
    }
    g.beginPath();
    g.roundRect(-6, 10, 12, 9, 3);
    g.fillStyle = '#3a3150';
    g.fill();
    outline(2);
    g.restore();
  }

  // hull
  HULL(g);
  const hg = g.createLinearGradient(-22, 0, 22, 0);
  hg.addColorStop(0, a.hullLight);
  hg.addColorStop(0.55, a.hull);
  hg.addColorStop(1, a.hullDark);
  g.fillStyle = hg;
  g.fill();
  g.save();
  g.clip();
  if (a.stars) {
    const r = rng(skinId.length * 31);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.6})`;
      g.beginPath();
      g.arc((r() - 0.5) * 40, -55 + r() * 90, 0.6 + r() * 1.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  if (a.hazard) {
    g.fillStyle = '#3a3150';
    for (let x = -40; x < 40; x += 10) {
      g.beginPath();
      g.moveTo(x, 12);
      g.lineTo(x + 5, 12);
      g.lineTo(x + 11, 19);
      g.lineTo(x + 6, 19);
      g.fill();
    }
  }
  g.fillStyle = a.stripe;
  g.fillRect(-30, -70, 60, 24);
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(-30, -46);
  g.lineTo(30, -46);
  g.stroke();
  if (!a.hazard) {
    g.fillStyle = a.stripe;
    g.fillRect(-30, 12, 60, 7);
    g.beginPath();
    g.moveTo(-30, 12); g.lineTo(30, 12);
    g.moveTo(-30, 19); g.lineTo(30, 19);
    g.lineWidth = 2;
    g.stroke();
  }
  if (a.racing) {
    g.fillStyle = a.racing;
    g.fillRect(-7, -46, 4, 80);
    g.fillRect(3, -46, 4, 80);
  }
  if (a.armor) {
    for (const [x, y, pw, ph] of [[-20, -6, 18, 16], [2, -6, 18, 16], [-14, 20, 28, 12]] as [number, number, number, number][]) {
      g.fillStyle = 'rgba(40,46,56,0.45)';
      g.fillRect(x, y, pw, ph);
      g.strokeStyle = INK;
      g.lineWidth = 1.8;
      g.strokeRect(x, y, pw, ph);
      for (const [rx, ry] of [[x + 3, y + 3], [x + pw - 3, y + 3], [x + 3, y + ph - 3], [x + pw - 3, y + ph - 3]]) {
        g.fillStyle = '#c9d3dd';
        g.beginPath();
        g.arc(rx, ry, 1.4, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.strokeStyle = 'rgba(29,20,51,0.35)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(-20, -8); g.lineTo(20, -8);
  g.moveTo(-8, 19); g.lineTo(-8, 34);
  g.moveTo(8, 19); g.lineTo(8, 34);
  g.stroke();
  for (let i = 0; i < (a.patch ?? 0); i++) patchAt(g, [10, -12, 4][i], [2, 22, -30][i], [11, 9, 8][i], '#d8c39b');
  for (let i = -2; i <= 2; i++) {
    g.fillStyle = a.hullDark;
    g.beginPath();
    g.arc(i * 7, 25, 1.4, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(29,20,51,0.12)';
  g.beginPath();
  g.ellipse(14, 0, 10, 50, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  HULL(g);
  outline(4);

  // nose: a cannon, or a drill on the Prospector
  if (a.drill) {
    g.beginPath();
    g.moveTo(-8, -54);
    g.lineTo(0, -80);
    g.lineTo(8, -54);
    g.closePath();
    g.fillStyle = '#c9a227';
    g.fill();
    outline(2.5);
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    for (const y of [-60, -66, -72]) {
      g.beginPath();
      g.moveTo(-((y + 80) / 26) * 8, y);
      g.lineTo(((y + 80) / 26) * 8, y + 3);
      g.stroke();
    }
  } else {
    drawGuns(g, method, a.glow ?? '#3a3150');
  }

  // cockpit with the pilot
  g.save();
  g.beginPath();
  g.ellipse(0, -24, 12, 15, 0, 0, Math.PI * 2);
  g.clip();
  const gl = g.createLinearGradient(0, -40, 0, -8);
  gl.addColorStop(0, '#e8fbff');
  gl.addColorStop(1, a.glass);
  g.fillStyle = gl;
  g.fillRect(-14, -40, 28, 32);
  drawPilot(g, pilotId, 0, -18, 8);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.ellipse(-5, -30, 3, 6, -0.4, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.beginPath();
  g.ellipse(0, -24, 12, 15, 0, 0, Math.PI * 2);
  g.strokeStyle = a.trim;
  g.lineWidth = 5;
  g.stroke();
  outline(2.5);

  if (a.crown) {
    for (const [x, y, ang] of [[-12, -32, -0.6], [0, -40, 0], [12, -32, 0.6]] as [number, number, number][]) {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.beginPath();
      g.moveTo(-4, 0);
      g.lineTo(0, -12);
      g.lineTo(4, 0);
      g.closePath();
      g.fillStyle = a.stripe;
      g.fill();
      outline(2);
      g.restore();
    }
  }

  g.beginPath();
  g.moveTo(-14, 26);
  g.lineTo(-22, 40);
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
  g.beginPath();
  g.arc(-22, 40, 2.5, 0, Math.PI * 2);
  g.fillStyle = a.stripe;
  g.fill();
  outline(1.5);

  const gun = a.drill ? { muzzle: -80, xs: [0] } : GUNS[method];
  return {
    canvas: c, w, h,
    noseY: gun.muzzle * scale,
    barrels: gun.xs.map((x) => x * scale),
    engines: [[-26 * scale, 36 * scale + h * 0.05], [26 * scale, 36 * scale + h * 0.05], [0, 40 * scale + h * 0.05]],
  };
}

// The guns on a ship's nose match its fire method: one cannon, two, three, or the Eon Laser emitter.
const GUNS: Record<FireMethod, { muzzle: number; xs: number[] }> = {
  single: { muzzle: -74, xs: [0] },
  twin: { muzzle: -72, xs: [-10, 10] },
  triple: { muzzle: -76, xs: [-13, 0, 13] },
  laser: { muzzle: -95, xs: [0] },
};

function barrel(g: Ctx, x: number, top: number, len: number, tip: string) {
  g.beginPath();
  g.roundRect(x - 4, top, 8, len, 3);
  const bg = g.createLinearGradient(x - 4, 0, x + 4, 0);
  bg.addColorStop(0, '#8d98a7');
  bg.addColorStop(1, '#55606d');
  g.fillStyle = bg;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
  g.beginPath();
  g.roundRect(x - 5.5, top - 2, 11, 5, 2);
  g.fillStyle = tip;
  g.fill();
  g.lineWidth = 2;
  g.stroke();
}

function drawGuns(g: Ctx, method: FireMethod, tip: string) {
  const gun = GUNS[method];
  if (method === 'laser') {
    // A big, fat emitter: heavy housing, gold bands, glowing coils and a gold lens.
    for (const side of [-1, 1]) {
      g.save();
      g.shadowColor = '#ffc93c';
      g.shadowBlur = 8;
      g.beginPath();
      g.arc(side * 17, -70, 6, 0, Math.PI * 2);
      g.fillStyle = '#ffc93c';
      g.fill();
      g.restore();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(side * 17, -70, 6, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = '#5f6878';
    g.fillRect(-17, -72, 34, 4);
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.strokeRect(-17, -72, 34, 4);
    g.beginPath();
    g.roundRect(-14, -90, 28, 40, 9);
    const hg = g.createLinearGradient(-14, 0, 14, 0);
    hg.addColorStop(0, '#9aa4b5');
    hg.addColorStop(0.5, '#5f6878');
    hg.addColorStop(1, '#3a4150');
    g.fillStyle = hg;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    for (const y of [-81, -66]) {
      g.fillStyle = '#ffc93c';
      g.fillRect(-14, y, 28, 4.5);
      g.strokeStyle = INK;
      g.lineWidth = 1.4;
      g.strokeRect(-14, y, 28, 4.5);
    }
    g.save();
    g.shadowColor = '#ffc93c';
    g.shadowBlur = 14;
    const lens = g.createRadialGradient(0, -91, 0, 0, -91, 12);
    lens.addColorStop(0, '#ffffff');
    lens.addColorStop(0.4, '#ffe08a');
    lens.addColorStop(1, '#d98a12');
    g.fillStyle = lens;
    g.beginPath();
    g.ellipse(0, -91, 12, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.ellipse(0, -91, 12, 6, 0, 0, Math.PI * 2);
    g.stroke();
    return;
  }
  if (gun.xs.length > 1) {
    // a mount bar joins the barrels to the nose
    const span = Math.max(...gun.xs) + 6;
    g.beginPath();
    g.roundRect(-span, -58, span * 2, 8, 4);
    g.fillStyle = '#6b7685';
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
  }
  for (const x of gun.xs) {
    const top = gun.muzzle + 2 + (method === 'triple' && x !== 0 ? 4 : 0);
    barrel(g, x, top, -54 - top, tip);
  }
}

function patchAt(g: Ctx, x: number, y: number, s: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x - s / 2, y - s / 2, s, s * 1.1, 2);
  g.fill();
  g.strokeStyle = 'rgba(29,20,51,0.55)';
  g.lineWidth = 1.5;
  g.stroke();
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.fillStyle = '#8a7a5c';
    g.beginPath();
    g.arc(x + dx * s * 0.32, y + dy * s * 0.36, 1.1, 0, Math.PI * 2);
    g.fill();
  }
}

// ---------------------------------------------------------------- pilots

export { drawPilot };

export function makePilotPortrait(id: string, size: number, dpr: number): HTMLCanvasElement {
  const { c, g } = offscreen(size, size, dpr);
  const bg = g.createRadialGradient(size / 2, size * 0.4, 0, size / 2, size / 2, size / 2);
  bg.addColorStop(0, '#e8fbff');
  bg.addColorStop(1, '#7fe3ff');
  g.fillStyle = bg;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  drawPilot(g, id, size / 2, size * 0.55, size * 0.28);
  return c;
}

// ---------------------------------------------------------------- drones

interface DroneArt { body: string; light: string; dark: string; accent: string; eye: string; style: string }

export const DRONE_ART: Record<string, DroneArt> = {
  scrap: { body: '#a89a84', light: '#d6cbb8', dark: '#6e6352', accent: '#c96a1a', eye: '#ffd166', style: 'scrap' },
  tincan: { body: '#c9d3dd', light: '#f0f5fa', dark: '#7d8a99', accent: '#5ae0ff', eye: '#5ae0ff', style: 'can' },
  buzzer: { body: '#ffd166', light: '#fff0b8', dark: '#c98a12', accent: '#3a3150', eye: '#ff5a5a', style: 'bee' },
  scout: { body: '#4ecdc4', light: '#a6f5ee', dark: '#2a9d8f', accent: '#ffffff', eye: '#ffffff', style: 'sleek' },
  hornet: { body: '#ff9f43', light: '#ffd09a', dark: '#c96a1a', accent: '#3a3150', eye: '#ffe08a', style: 'hornet' },
  starling: { body: '#e8f6ff', light: '#ffffff', dark: '#9fc6e0', accent: '#3aa0ff', eye: '#3aa0ff', style: 'wings' },
  wraith: { body: '#3a3463', light: '#5d5596', dark: '#1d1a38', accent: '#9b8cff', eye: '#8ef0ff', style: 'wraith' },
  seraph: { body: '#fff8e0', light: '#ffffff', dark: '#e0c27a', accent: '#ffc93c', eye: '#ffb43c', style: 'seraph' },
  sentinel: { body: '#2b2850', light: '#5753a3', dark: '#15132e', accent: '#ffc93c', eye: '#ffe08a', style: 'sentinel' },
};

// A tilted gold ring orbiting the Eon Sentinel. Drawn in two halves: the far half before
// the body (so the body hides it) and the near half after, with a bright gem riding on it.
function orbitRing(g: Ctx, half: 'back' | 'front') {
  const tilt = -0.25;
  const [from, to] = half === 'back' ? [Math.PI, Math.PI * 2] : [0, Math.PI];
  for (const [w, col] of [[6.5, INK], [3.6, '#d98a12'], [1.6, '#ffe08a']] as [number, string][]) {
    g.beginPath();
    g.ellipse(0, 3, 28, 10, tilt, from, to);
    g.strokeStyle = col;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.stroke();
  }
  if (half === 'front') {
    const a = Math.PI * 0.32;
    const x = Math.cos(a) * 28 * Math.cos(tilt) - Math.sin(a) * 10 * Math.sin(tilt);
    const y = 3 + Math.cos(a) * 28 * Math.sin(tilt) + Math.sin(a) * 10 * Math.cos(tilt);
    g.save();
    g.shadowColor = '#ffe08a';
    g.shadowBlur = 6;
    g.fillStyle = '#fff3b0';
    g.beginPath();
    g.arc(x, y, 2.6, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 1.3;
    g.beginPath();
    g.arc(x, y, 2.6, 0, Math.PI * 2);
    g.stroke();
  }
}

export interface DroneSprite { canvas: HTMLCanvasElement; w: number; h: number; noseY: number; barrels: number[] }

export function makeDrone(skinId: string, scale: number, dpr: number): DroneSprite {
  const a = DRONE_ART[skinId] ?? DRONE_ART.scrap;
  const w = 90 * scale;
  const h = 90 * scale;
  const { c, g } = offscreen(w, h, dpr);
  g.translate(w / 2, h * 0.5);
  g.scale(scale, scale);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const outline = (lw = 3) => { g.strokeStyle = INK; g.lineWidth = lw; g.stroke(); };

  if (a.style === 'wraith' || a.style === 'seraph' || a.style === 'sentinel') {
    g.save();
    g.shadowColor = a.accent;
    g.shadowBlur = 16;
    g.fillStyle = a.accent;
    g.globalAlpha = 0.45;
    g.beginPath();
    g.arc(0, 0, 18, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // the far half of the Sentinel's orbit ring sits behind the body
  if (a.style === 'sentinel') orbitRing(g, 'back');

  // wings / side parts
  const wings = (count: number, len: number, col: string) => {
    for (const side of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        g.save();
        g.scale(side, 1);
        g.rotate(-0.4 + i * 0.5);
        g.beginPath();
        g.ellipse(14 + len / 2, 0, len / 2, 6, 0, 0, Math.PI * 2);
        g.fillStyle = col;
        g.fill();
        outline(2.5);
        g.restore();
      }
    }
  };
  if (a.style === 'bee') wings(1, 18, 'rgba(220,245,255,0.85)');
  else if (a.style === 'wings') wings(1, 24, a.light);
  else if (a.style === 'seraph') wings(2, 24, a.light);
  else if (a.style === 'hornet') wings(1, 20, 'rgba(255,230,180,0.85)');
  else {
    for (const side of [-1, 1]) {
      g.beginPath();
      g.roundRect(side * 22 - 5, -6, 10, 16, 4);
      g.fillStyle = a.dark;
      g.fill();
      outline(2.5);
    }
  }

  // guns: one, or two for Twin Shot drones
  const dm = DRONE_SKINS.find((k) => k.id === skinId)?.method ?? 'single';
  const gunXs = dm === 'twin' ? [-6, 6] : dm === 'triple' ? [-8, 0, 8] : [0];
  if (dm === 'laser') {
    // a small Eon Laser emitter: dark housing, gold band and a glowing gold lens
    g.beginPath();
    g.roundRect(-6, -36, 12, 22, 5);
    g.fillStyle = '#4a4f66';
    g.fill();
    outline(2.5);
    g.fillStyle = '#ffc93c';
    g.fillRect(-6, -28, 12, 3);
    g.save();
    g.shadowColor = '#ffc93c';
    g.shadowBlur = 8;
    g.fillStyle = '#ffe08a';
    g.beginPath();
    g.ellipse(0, -37, 6, 3, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.beginPath();
    g.ellipse(0, -37, 6, 3, 0, 0, Math.PI * 2);
    outline(2);
  }
  for (const gx of dm === 'laser' ? [] : gunXs) {
    g.beginPath();
    g.roundRect(gx - 3.5, -30, 7, 16, 3);
    g.fillStyle = '#6b7685';
    g.fill();
    outline(2.5);
  }

  // body
  g.beginPath();
  if (a.style === 'can') g.roundRect(-14, -15, 28, 30, 7);
  else if (a.style === 'sleek' || a.style === 'hornet') {
    g.moveTo(0, -20);
    g.quadraticCurveTo(17, -8, 14, 14);
    g.quadraticCurveTo(0, 20, -14, 14);
    g.quadraticCurveTo(-17, -8, 0, -20);
  } else g.arc(0, 0, 16, 0, Math.PI * 2);
  const bg = g.createRadialGradient(-5, -6, 2, 0, 0, 18);
  bg.addColorStop(0, a.light);
  bg.addColorStop(0.6, a.body);
  bg.addColorStop(1, a.dark);
  g.fillStyle = bg;
  g.fill();
  g.save();
  g.clip();
  if (a.style === 'bee' || a.style === 'hornet') {
    g.fillStyle = a.accent;
    for (const y of [2, 10]) g.fillRect(-20, y, 40, 4);
  } else if (a.style === 'scrap') {
    patchAt(g, 7, 6, 7, '#c9b28c');
    g.fillStyle = 'rgba(201,106,26,0.5)';
    g.beginPath();
    g.arc(-7, 8, 4, 0, Math.PI * 2);
    g.fill();
  } else if (a.style === 'wraith') {
    const r = rng(7);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.beginPath();
      g.arc((r() - 0.5) * 28, (r() - 0.5) * 28, 0.6 + r(), 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.fillStyle = a.accent;
    g.fillRect(-20, 8, 40, 3);
  }
  g.restore();
  outline(3);

  // eye / sensor
  g.save();
  g.shadowColor = a.eye;
  g.shadowBlur = 6;
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(0, -3, 7, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = a.eye;
  g.beginPath();
  g.ellipse(0, -3, 4.5, 3, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.beginPath();
  g.arc(-1.5, -4, 1.1, 0, Math.PI * 2);
  g.fill();

  // the near half of the Sentinel's orbit ring passes in front of the body
  if (a.style === 'sentinel') orbitRing(g, 'front');
  if (a.style === 'seraph') {
    g.beginPath();
    g.ellipse(0, -24, 9, 3, 0, 0, Math.PI * 2);
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.stroke();
    g.strokeStyle = a.accent;
    g.lineWidth = 2;
    g.stroke();
  }
  if (a.style === 'hornet') {
    g.beginPath();
    g.moveTo(-3, 18);
    g.lineTo(0, 26);
    g.lineTo(3, 18);
    g.fillStyle = INK;
    g.fill();
  }
  return { canvas: c, w, h, noseY: (dm === 'laser' ? -38 : -30) * scale, barrels: gunXs.map((x) => x * scale) };
}

// A preview of a ship skin, for the Skins menu.
export function makeShipPreview(skinId: string, pilotId: string, size: number, dpr: number): HTMLCanvasElement {
  const s = makeShip(skinId, pilotId, size / 160, dpr);
  return s.canvas;
}

// ---------------------------------------------------------------- weapons
// Each of the eight weapon families has its own silhouette, pointing right. Glowing parts
// take the weapon's rarity colour; higher marks get more glow.
export function drawWeapon(g: Ctx, family: number, x: number, y: number, s: number, glow: string, mark: number) {
  g.save();
  g.translate(x, y);
  g.scale(s / 30, s / 30);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const metal = (x0: number, y0: number, w: number, h: number, r = 3) => {
    const mg = g.createLinearGradient(0, y0, 0, y0 + h);
    mg.addColorStop(0, '#c3cbd8');
    mg.addColorStop(0.5, '#8d97a8');
    mg.addColorStop(1, '#4e5865');
    g.fillStyle = mg;
    g.beginPath();
    g.roundRect(x0, y0, w, h, r);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.stroke();
  };
  const lit = (draw: () => void) => {
    g.save();
    g.shadowColor = glow;
    g.shadowBlur = 4 + mark * 2;
    g.fillStyle = glow;
    draw();
    g.restore();
  };
  // grip shared by most weapons
  const grip = () => {
    g.fillStyle = '#3a3150';
    g.beginPath();
    g.moveTo(-18, 2);
    g.lineTo(-10, 2);
    g.lineTo(-13, 14);
    g.lineTo(-20, 14);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.stroke();
  };
  switch (family) {
    case 0: // Pulse Laser: a compact blaster
      grip();
      metal(-22, -7, 30, 12, 5);
      metal(6, -4, 14, 6, 2);
      lit(() => { g.beginPath(); g.arc(22, -1, 3.5, 0, Math.PI * 2); g.fill(); });
      lit(() => g.fillRect(-14, -3, 12, 3));
      break;
    case 1: // Ion Beam: a barrel wrapped in glowing coils
      grip();
      metal(-22, -7, 24, 12, 5);
      metal(0, -4, 24, 6, 2);
      for (const cx of [4, 10, 16]) lit(() => { g.beginPath(); g.roundRect(cx - 1.8, -7, 3.6, 12, 1.5); g.fill(); });
      lit(() => { g.beginPath(); g.arc(25, -1, 3, 0, Math.PI * 2); g.fill(); });
      break;
    case 2: // Plasma Cutter: a flared nozzle with a plasma flame
      grip();
      metal(-22, -8, 22, 14, 5);
      g.fillStyle = '#6b7685';
      g.beginPath();
      g.moveTo(0, -5);
      g.lineTo(14, -9);
      g.lineTo(14, 7);
      g.lineTo(0, 3);
      g.closePath();
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      lit(() => { g.beginPath(); g.moveTo(14, -6); g.quadraticCurveTo(28, -1, 14, 4); g.closePath(); g.fill(); });
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath();
      g.moveTo(14, -3);
      g.quadraticCurveTo(21, -1, 14, 1);
      g.fill();
      break;
    case 3: // Railgun: long twin rails with energy between them
      grip();
      metal(-22, -7, 18, 12, 4);
      metal(-4, -8, 30, 4, 1.5);
      metal(-4, 2, 30, 4, 1.5);
      lit(() => g.fillRect(-2, -3.2, 27, 4.4));
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillRect(0, -1.6, 24, 1.2);
      break;
    case 4: // Graviton Lance: a long lance tipped with a ringed orb
      grip();
      metal(-22, -6, 16, 10, 4);
      metal(-6, -3, 24, 4, 2);
      lit(() => { g.beginPath(); g.arc(22, -1, 5, 0, Math.PI * 2); g.fill(); });
      g.strokeStyle = INK;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(22, -1, 5, 0, Math.PI * 2);
      g.stroke();
      g.save();
      g.strokeStyle = glow;
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(22, -1, 9, 3, -0.4, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      break;
    case 5: // Nova Cannon: a big barrel with a star at the muzzle
      grip();
      metal(-22, -9, 22, 16, 6);
      metal(0, -7, 18, 12, 5);
      g.fillStyle = INK;
      g.beginPath();
      g.ellipse(18, -1, 3, 6, 0, 0, Math.PI * 2);
      g.fill();
      lit(() => {
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const rr = i % 2 ? 2.5 : 7;
          const a = (i / 8) * Math.PI * 2;
          const px = 24 + Math.cos(a) * rr;
          const py = -1 + Math.sin(a) * rr;
          if (i) g.lineTo(px, py);
          else g.moveTo(px, py);
        }
        g.closePath();
        g.fill();
      });
      break;
    case 6: // Quasar Driver: a body with a spinning energy disc and twin barrels
      grip();
      metal(-22, -7, 22, 12, 5);
      metal(2, -7, 20, 4, 1.5);
      metal(2, 1, 20, 4, 1.5);
      lit(() => { g.beginPath(); g.ellipse(-6, -1, 4, 9, 0, 0, Math.PI * 2); g.fill(); });
      g.strokeStyle = INK;
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(-6, -1, 4, 9, 0, 0, Math.PI * 2);
      g.stroke();
      lit(() => g.fillRect(20, -4, 6, 6));
      break;
    default: { // Singularity Projector: a dark orb in a cradle with an accretion ring
      grip();
      metal(-22, -6, 18, 10, 4);
      g.fillStyle = '#6b7685';
      g.beginPath();
      g.moveTo(-4, -10);
      g.quadraticCurveTo(10, -14, 14, -1);
      g.quadraticCurveTo(10, 12, -4, 8);
      g.closePath();
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      g.save();
      g.shadowColor = glow;
      g.shadowBlur = 10 + mark * 2;
      g.fillStyle = '#0d0c20';
      g.beginPath();
      g.arc(16, -1, 7, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.strokeStyle = glow;
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(16, -1, 12, 3.5, -0.3, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = INK;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(16, -1, 7, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.restore();
}

export function makeWeaponIcon(tier: number, size: number, dpr: number, glow: string): HTMLCanvasElement {
  const { c, g } = offscreen(size * 1.6, size, dpr);
  drawWeapon(g, Math.floor(tier / 5), size * 0.8, size * 0.52, size * 0.95, glow, tier % 5);
  return c;
}
