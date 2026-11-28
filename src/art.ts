// Ship skins, drones and pilots. Each skin is a palette plus a few features painted on top
// of a shared hull, so a new skin is a new entry in SHIP_ART rather than new drawing code.
import { INK, offscreen, sparkle, rng } from './sprites';
import { DRONE_SKINS, FireMethod, SHIP_SKINS } from './balance';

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
  hauler: { hull: '#ffd166', hullLight: '#fff0b8', hullDark: '#d9a032', stripe: '#3a3150', wing: '#ffd166', wingDark: '#c98a12', trim: '#6b7685', glass: '#7fe3ff', cargo: true, hazard: true },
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

  // side pods: engines, or cargo containers on the Hauler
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

// Draws a pilot's head centred on (x, y) with radius r.
export function drawPilot(g: Ctx, id: string, x: number, y: number, r: number) {
  g.save();
  g.translate(x, y);
  g.scale(r / 8, r / 8);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const head = (fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(0, 0, 8, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.stroke();
  };
  const eyes = (dx = 3, dy = -1, white = true) => {
    for (const ex of [-dx, dx]) {
      if (white) {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.ellipse(ex, dy, 2.4, 2.8, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = INK;
      g.beginPath();
      g.arc(ex, dy + 0.5, 1.3, 0, Math.PI * 2);
      g.fill();
    }
  };
  const smile = (y0 = 3) => {
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(0, y0, 2.5, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  };

  switch (id) {
    case 'ondra': {
      // the colony's quartermaster: curly hair in a bun, a headset and a warm smile
      g.fillStyle = '#3a2418';
      g.beginPath();
      g.arc(0, -9, 4.5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 1.6;
      g.stroke();
      head('#8a5a3c');
      g.fillStyle = '#3a2418';
      g.beginPath();
      g.arc(0, -1, 8, Math.PI * 1.05, Math.PI * 1.95);
      g.fill();
      for (const cx of [-6, -3, 0, 3, 6]) {
        g.beginPath();
        g.arc(cx, -6.5, 1.8, 0, Math.PI * 2);
        g.fill();
      }
      eyes(3, 0, false);
      g.strokeStyle = INK;
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(0, 2.8, 2.8, 0.1 * Math.PI, 0.9 * Math.PI);
      g.stroke();
      g.fillStyle = 'rgba(255,120,120,0.35)';
      g.beginPath();
      g.arc(-4.8, 2.5, 1.4, 0, Math.PI * 2);
      g.arc(4.8, 2.5, 1.4, 0, Math.PI * 2);
      g.fill();
      // headset
      g.strokeStyle = INK;
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(0, 0, 9, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
      g.fillStyle = '#4ecdc4';
      g.beginPath();
      g.roundRect(-10, -2, 3.2, 5, 1.4);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(-8.5, 3);
      g.quadraticCurveTo(-7, 7, -2.5, 6.5);
      g.stroke();
      g.fillStyle = '#ffc93c';
      g.beginPath();
      g.arc(-2.2, 6.5, 1.2, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'pip': {
      g.fillStyle = '#b5c0cc';
      g.beginPath();
      g.roundRect(-8, -8, 16, 15, 4);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = '#3a3150';
      g.beginPath();
      g.roundRect(-6, -4, 12, 6, 3);
      g.fill();
      g.fillStyle = '#5ae0ff';
      for (const ex of [-3, 3]) {
        g.beginPath();
        g.arc(ex, -1, 1.5, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.moveTo(0, -8);
      g.lineTo(0, -12);
      g.stroke();
      g.fillStyle = '#ff6b6b';
      g.beginPath();
      g.arc(0, -13, 1.8, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'mora': {
      head('#f2c9a0');
      g.fillStyle = '#d9d4ec';
      g.beginPath();
      g.moveTo(-7, 1);
      g.quadraticCurveTo(0, 12, 7, 1);
      g.quadraticCurveTo(0, 5, -7, 1);
      g.fill();
      g.stroke();
      eyes(3, -1, false);
      g.fillStyle = '#2a3a6b';
      g.beginPath();
      g.roundRect(-9, -10, 18, 6, 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#ffc93c';
      g.beginPath();
      g.arc(0, -7, 1.6, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'quill': {
      g.fillStyle = '#b07ad6';
      for (const tx of [-5, -2, 2, 5]) {
        g.beginPath();
        g.ellipse(tx, 7, 1.8, 4, tx * 0.05, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 1.2;
        g.stroke();
      }
      g.fillStyle = '#c49bff';
      g.beginPath();
      g.ellipse(0, -2, 8, 9, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      eyes(3, 0);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.arc(-3, -6, 1.5, 0, Math.PI * 2);
      g.arc(2, -8, 1, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'grizz': {
      for (const ex of [-6, 6]) {
        g.fillStyle = '#8a5a3a';
        g.beginPath();
        g.arc(ex, -7, 3, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 1.8;
        g.stroke();
      }
      head('#a8724a');
      g.fillStyle = '#e0c09a';
      g.beginPath();
      g.ellipse(0, 3, 4, 3, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(0, 2, 1.3, 0, Math.PI * 2);
      g.fill();
      for (const ex of [-3.2, 3.2]) {
        g.fillStyle = '#7fe3ff';
        g.beginPath();
        g.arc(ex, -2, 2.6, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#3a3150';
        g.lineWidth = 1.6;
        g.stroke();
      }
      g.beginPath();
      g.moveTo(-8, -2);
      g.lineTo(8, -2);
      g.stroke();
      break;
    }
    case 'lumi': {
      g.save();
      g.shadowColor = '#ffe08a';
      g.shadowBlur = 8;
      g.fillStyle = '#ffe08a';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 ? 4.5 : 9.5;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        i ? g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad) : g.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      g.closePath();
      g.fill();
      g.restore();
      g.strokeStyle = INK;
      g.lineWidth = 1.8;
      g.stroke();
      g.fillStyle = INK;
      for (const ex of [-2.2, 2.2]) {
        g.beginPath();
        g.arc(ex, 0, 1.1, 0, Math.PI * 2);
        g.fill();
      }
      smile(1.5);
      break;
    }
    case 'vex': {
      head('#ff9f43');
      g.fillStyle = '#3a3150';
      g.beginPath();
      g.roundRect(-7, -3, 14, 6, 3);
      g.fill();
      g.fillStyle = 'rgba(127,227,255,0.8)';
      g.fillRect(-5, -2, 4, 2);
      g.fillStyle = '#ffffff';
      g.fillRect(-1, -8, 2, 5);
      g.fillStyle = '#ffd166';
      g.beginPath();
      g.moveTo(5, -7);
      g.lineTo(11, -10);
      g.lineTo(7, -4);
      g.closePath();
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 1.2;
      g.stroke();
      break;
    }
    case 'navigator': {
      g.fillStyle = '#2b2850';
      g.beginPath();
      g.moveTo(0, -11);
      g.quadraticCurveTo(11, -6, 9, 8);
      g.lineTo(-9, 8);
      g.quadraticCurveTo(-11, -6, 0, -11);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = '#0d0c20';
      g.beginPath();
      g.ellipse(0, 0, 5.5, 6, 0, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.shadowColor = '#8ef0ff';
      g.shadowBlur = 6;
      g.fillStyle = '#8ef0ff';
      for (const ex of [-2.2, 2.2]) {
        g.beginPath();
        g.ellipse(ex, -0.5, 1.1, 1.6, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
      sparkle(g, 0, -7, 0.9, '#ffd166');
      break;
    }
    default: {
      // Zib
      head('#8ee07a');
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-3, -7);
      g.lineTo(-6, -14);
      g.moveTo(3, -7);
      g.lineTo(6, -14);
      g.stroke();
      g.fillStyle = '#ff6b9a';
      g.beginPath();
      g.arc(-6, -14, 1.8, 0, Math.PI * 2);
      g.arc(6, -14, 1.8, 0, Math.PI * 2);
      g.fill();
      eyes(3, -1);
      smile(3);
    }
  }
  g.restore();
}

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
};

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

  if (a.style === 'wraith' || a.style === 'seraph') {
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
  for (const gx of gunXs) {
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
  return { canvas: c, w, h, noseY: -30 * scale, barrels: gunXs.map((x) => x * scale) };
}

// A preview of a ship skin, for the Skins menu.
export function makeShipPreview(skinId: string, pilotId: string, size: number, dpr: number): HTMLCanvasElement {
  const s = makeShip(skinId, pilotId, size / 160, dpr);
  return s.canvas;
}
