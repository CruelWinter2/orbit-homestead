// The weekly dreadnought as it flies in a strike: the armoured blade of its logo (dreadLogo in
// modArt.ts), with two bell engines burning dark red fire and four long guns that kick as they
// fire. Everything here is in ship units, nose up, the hull's middle at 0, 0.
import { INK, offscreen } from './sprites';
import type { ShipSprite } from './art';

type Ctx = CanvasRenderingContext2D;
// `bare` is the ship without its guns, which are stamped on from `gun` so each can recoil by itself.
// `guns` are the barrels' tips, `scale` pixels a unit.
export interface Dreadnought extends ShipSprite { bare: HTMLCanvasElement; gun: HTMLCanvasElement; guns: [number, number][]; scale: number }

// The guns' tips, left to right, how long a gun is, and its picture's size.
const GUNS: [number, number][] = [[-46, -20], [-32, -33], [32, -33], [46, -20]];
const GUN = { long: 42, w: 16, h: 48 };
// The engines' mouths, and how wide each is.
const JETS: [number, number][] = [[-11.5, 53], [11.5, 53]];
const JET_W = 7.2;
// Half the width of a bell's glowing throat, and how far up inside the bell the fire starts.
const THROAT = JET_W - 1.6;
const ROOT = 5;
// The fire: how fast it licks, the embers thrown off, and how much it grows as the guns charge.
const FIRE = { lick: 13, embers: 14, rage: 0.22 };
// How far a gun slides back as it fires.
const KICK = 7;

const HULL = 'M0 -56 L17.6 -23 L24.8 11 L21.5 41 L13 47.5 L0 42.5 L-13 47.5 L-21.5 41 L-24.8 11 L-17.6 -23 Z';
const WING = 'M-18 -9 L-43.5 6 L-57 31 L-60 56 L-50.5 46.5 L-18 38.5 Z';

function linear(g: Ctx, x1: number, y1: number, x2: number, y2: number, ...stops: [number, string][]) {
  const l = g.createLinearGradient(x1, y1, x2, y2);
  for (const [o, c] of stops) l.addColorStop(o, c);
  return l;
}

function paintGun(g: Ctx) {
  // drawn from its tip at 0, 0 down
  const steel = linear(g, -4, 0, 4, 0, [0, '#8b93b8'], [0.35, '#ffffff'], [0.6, '#c3cbe6'], [1, '#6b7299']);
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  g.lineJoin = 'round';
  const part = (x: number, y: number, w: number, h: number, fill: string | CanvasGradient) => {
    g.beginPath();
    g.rect(x, y, w, h);
    g.fillStyle = fill;
    g.fill();
    g.stroke();
  };
  part(-2.8, 5, 5.6, 26, steel);
  part(-4.2, 0, 8.4, 6.5, steel);
  part(-5.2, 25, 10.4, GUN.long - 25, linear(g, -5, 0, 5, 0, [0, '#8f7bd0'], [0.5, '#6a55ab'], [1, '#33255f']));
  g.fillStyle = '#ff5a5f';
  g.fillRect(-2.4, 32, 4.8, 2.6);
}

function paintShip(g: Ctx) {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = INK;
  const hull = new Path2D(HULL);
  const wing = new Path2D(WING);
  // a dark red light behind it all
  g.save();
  g.shadowColor = '#ff3b4f';
  g.shadowBlur = 20;
  g.globalAlpha = 0.55;
  g.fillStyle = '#c4123a';
  g.fill(hull);
  g.restore();
  // engine bells, tucked up under the stern
  for (const [x, y] of JETS) {
    g.beginPath();
    g.moveTo(x - 4.6, y - 14);
    g.lineTo(x + 4.6, y - 14);
    g.quadraticCurveTo(x + 5.6, y - 5, x + JET_W, y);
    g.lineTo(x - JET_W, y);
    g.quadraticCurveTo(x - 5.6, y - 5, x - 4.6, y - 14);
    g.closePath();
    g.fillStyle = linear(g, x - JET_W, 0, x + JET_W, 0, [0, '#8d95b8'], [0.35, '#e6eaf8'], [0.65, '#7c84a8'], [1, '#3f4566']);
    g.fill();
    g.lineWidth = 3;
    g.stroke();
    // the bell's glowing throat: the fire comes out from behind its rounded edge
    g.beginPath();
    g.ellipse(x, y, THROAT, 2.3, 0, 0, Math.PI * 2);
    const hot = g.createRadialGradient(x, y, 0, x, y, THROAT);
    hot.addColorStop(0, '#fff1c4');
    hot.addColorStop(0.45, '#ff8a2a');
    hot.addColorStop(1, '#e3203f');
    g.fillStyle = hot;
    g.fill();
  }
  for (const side of [1, -1]) {
    g.save();
    g.scale(side, 1);
    g.fillStyle = side > 0 ? linear(g, -52, 4, -26, 50, [0, '#ff9fa6'], [0.35, '#dc4760'], [1, '#6f1734']) : linear(g, -52, 4, -26, 50, [0, '#ee6c80'], [0.35, '#b1304b'], [1, '#54112a']);
    g.fill(wing);
    g.save();
    g.clip(wing);
    // armour plates and a row of lit vents
    g.strokeStyle = 'rgba(29,20,51,0.5)';
    g.lineWidth = 1.6;
    for (const y of [20, 33]) {
      g.beginPath();
      g.moveTo(-62, y + 14);
      g.lineTo(-16, y - 4);
      g.stroke();
    }
    g.strokeStyle = '#ffb36b';
    g.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(-32 - i * 7, 34.5 + i * 2.2);
      g.lineTo(-36 - i * 7, 36 + i * 2.2);
      g.stroke();
    }
    g.strokeStyle = side > 0 ? 'rgba(255,225,226,0.9)' : 'rgba(255,176,182,0.6)';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(-20, -4.5);
    g.lineTo(-41.5, 8.4);
    g.lineTo(-54, 31.5);
    g.stroke();
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 3.4;
    g.stroke(wing);
    g.restore();
  }
  // the hull, folded down its middle: the left face in the light
  g.save();
  g.clip(hull);
  g.fillStyle = linear(g, -24, -40, 0, 44, [0, '#efe8ff'], [0.35, '#c3b2f2'], [1, '#8b76cc']);
  g.fillRect(-30, -60, 30, 112);
  g.fillStyle = linear(g, 0, -40, 24, 44, [0, '#a893e2'], [0.45, '#7c67ba'], [1, '#3f2f70']);
  g.fillRect(0, -60, 30, 112);
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-3.4, -46);
  g.lineTo(-15, -22);
  g.lineTo(-21.6, 11);
  g.lineTo(-18.8, 38);
  g.stroke();
  g.strokeStyle = 'rgba(201,184,245,0.5)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(21, 13);
  g.lineTo(18.4, 38);
  g.stroke();
  // seams, with a rivet at each end
  g.strokeStyle = 'rgba(29,20,51,0.75)';
  g.lineWidth = 2;
  for (const s of [-1, 1]) {
    for (const [x1, y1, x2, y2] of [[17, -23, 9, -19], [24, 5, 12, 0], [23, 31, 12, 35], [12, 35, 12, 48]]) {
      g.beginPath();
      g.moveTo(s * x1, y1);
      g.lineTo(s * x2, y2);
      g.stroke();
    }
  }
  g.fillStyle = 'rgba(29,20,51,0.6)';
  for (const s of [-1, 1]) for (const [x, y] of [[15.5, 13], [15.5, 20], [15.5, 27]]) {
    g.beginPath();
    g.arc(s * x, y, 1.2, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 3.6;
  g.stroke(hull);
  // the red blade light at the nose
  g.strokeStyle = '#ff5a5f';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(0, -42);
  g.lineTo(0, -29);
  g.stroke();
  g.strokeStyle = '#ffd0c6';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(0, -42);
  g.lineTo(0, -37);
  g.stroke();
  // its burning core
  const disc = (r: number, fill: string | CanvasGradient) => {
    g.beginPath();
    g.arc(0, -9, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  disc(13, '#2a1d4e');
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  const core = g.createRadialGradient(0, -9, 0, 0, -9, 9);
  for (const [o, c] of [[0, '#fff6e0'], [0.32, '#ffb39c'], [0.65, '#ff3f4b'], [1, '#8a1330']] as const) core.addColorStop(o, c);
  disc(9, core);
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 1.8;
  g.beginPath();
  g.arc(0, -9, 6.2, Math.PI * 1.08, Math.PI * 1.5);
  g.stroke();
  // the bridge
  g.beginPath();
  g.moveTo(0, 10);
  g.lineTo(9, 17);
  g.lineTo(9, 30);
  g.lineTo(0, 37);
  g.lineTo(-9, 30);
  g.lineTo(-9, 17);
  g.closePath();
  g.fillStyle = linear(g, -9, 10, 9, 37, [0, '#9c88da'], [0.5, '#5f4c9c'], [1, '#2b1f52']);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = '#ffd166';
  g.lineWidth = 3.4;
  g.beginPath();
  g.moveTo(0, 19);
  g.lineTo(0, 28);
  g.stroke();
}

export function makeDreadnought(scale: number, dpr: number): Dreadnought {
  const w = 160 * scale;
  const h = 160 * scale;
  const sheet = () => {
    const s = offscreen(w, h, dpr);
    s.g.translate(w / 2, h * 0.55);
    s.g.scale(scale, scale);
    return s;
  };
  const bare = sheet();
  paintShip(bare.g);
  const gun = offscreen(GUN.w * scale, GUN.h * scale, dpr);
  gun.g.scale(scale, scale);
  gun.g.translate(GUN.w / 2, 2);
  paintGun(gun.g);
  // the whole ship in one picture, for its outline
  const whole = sheet();
  whole.g.save();
  whole.g.setTransform(1, 0, 0, 1, 0, 0);
  whole.g.drawImage(bare.c, 0, 0);
  whole.g.restore();
  for (const [x, y] of GUNS) whole.g.drawImage(gun.c, x - GUN.w / 2, y - 2, GUN.w, GUN.h);
  return { canvas: whole.c, bare: bare.c, gun: gun.c, w, h, noseY: -56 * scale, barrels: [], setback: [], engines: JETS.map(([x, y]) => [x * scale, y * scale]), guns: GUNS.map(([x, y]) => [x * scale, y * scale]), scale };
}

// Where a gun's end is right now, `kick` (0 to 1) of the way through its recoil.
export const gunTip = (d: Dreadnought, gun: number, kick: number): [number, number] => [d.guns[gun][0], d.guns[gun][1] + kick * KICK * d.scale];

// The ship with each gun pushed back by its `kick` (0 to 1).
export function drawDreadnought(c: Ctx, d: Dreadnought, kick: number[]) {
  c.drawImage(d.bare, -d.w / 2, -d.h * 0.55, d.w, d.h);
  d.guns.forEach(([x, y], i) => c.drawImage(d.gun, x - (GUN.w / 2) * d.scale, y + ((kick[i] ?? 0) * KICK - 2) * d.scale, GUN.w * d.scale, GUN.h * d.scale));
}

// One tongue of fire from 0, 0 down: hooked barbs run up both edges and the tip whips about.
// It is born as a rounded bulb `root` back from 0, half as wide as `wide` where it crosses 0
// (the bell's mouth), and swells to its full width just past it.
function tongue(c: Ctx, wide: number, long: number, t: number, seed: number, root: number) {
  const N = 6;
  const at = (k: number) => Math.sin(k * 4.6 - t + seed) * wide * 0.55 * k * k + Math.sin(k * 9 - t * 1.7 + seed * 2) * wide * 0.16 * k;
  const half = (k: number) => wide * Math.pow(1 - k, 0.75) * (0.62 + 0.55 * Math.sin(Math.min(1, k * 3) * Math.PI * 0.5));
  c.beginPath();
  c.moveTo(0, -root);
  c.quadraticCurveTo(-wide * 0.5, -root, -wide * 0.5, 0);
  for (let i = 1; i <= N; i++) {
    const k = i / N, k0 = (i - 0.55) / N;
    // out along the barb, then sharply back in to where the next begins
    c.quadraticCurveTo(at(k0) - half(k0) * 1.25, long * k0, at(k) - half(k) * (i < N ? 1.18 : 0), long * (k + (i < N ? 0.05 : 0)));
    if (i < N) c.lineTo(at(k) - half(k) * 0.72, long * (k - 0.02));
  }
  for (let i = N - 1; i >= 0; i--) {
    const k = i / N, k0 = (i + 0.45) / N;
    if (i > 0) {
      c.quadraticCurveTo(at(k0) + half(k0) * 0.9, long * k0, at(k) + half(k) * 1.18, long * (k + 0.05));
      c.lineTo(at(k) + half(k) * 0.76, long * (k - 0.02));
    } else c.quadraticCurveTo(half(k0) * 1.25, long * k0, wide * 0.5, 0);
  }
  c.quadraticCurveTo(wide * 0.5, -root, 0, -root);
  c.closePath();
}

// The engines' fire, in the ship's own space: black-edged crimson with a molten heart, horns
// licking out either side of each bell, and embers torn off the ends. `rage` (0 to 1) feeds it as
// the guns charge, and at its fiercest it is `reach` pixels long. With reduced motion (`still`) it burns in one pose; `fewer` leaves out the embers.
// Each layer of the fire: its width as a share of the widest, its length and its colour.
const LAYERS: [number, number, string][] = [[1, 1.12, '#16060f'], [0.82, 1, '#7d0b2c'], [0.61, 0.82, '#e3203f'], [0.38, 0.6, '#ff7a2a'], [0.2, 0.36, '#ffe9b0']];
// The widest layer's full width: twice what fits through a bell's throat, so it leaves the bell
// narrow and swells outside it.
const FIRE_W = (THROAT - 0.4) * 2;
export function drawDreadFire(c: Ctx, d: Dreadnought, time: number, reach: number, rage: number, glow: HTMLCanvasElement, still: boolean, fewer: boolean) {
  const t = still ? 1.7 : time * FIRE.lick;
  // the longest the outer tongue can get: fully fed, at the top of its flicker
  const full = reach / d.scale / (LAYERS[0][1] * 1.06 * (1 + FIRE.rage + 0.12));
  c.save();
  c.scale(d.scale, d.scale);
  JETS.forEach(([x, y], j) => {
    const seed = j * 2.6 + 0.4;
    const surge = 1 + rage * FIRE.rage + (still ? 0 : Math.sin(time * 5.3 + seed) * 0.07 + Math.sin(time * 23 + seed) * 0.05);
    const long = full * surge;
    const r = Math.min(30, full * 0.8) * surge;
    c.globalAlpha = 0.6 + rage * 0.3;
    c.drawImage(glow, x - r, y - r * 0.5, r * 2, r * 2.4);
    c.globalAlpha = 1;
    for (const [w, l, col] of LAYERS) {
      c.fillStyle = col;
      // the horns, short and curling away from the main tongue, born inside the same throat
      if (w > 0.6) for (const s of [-1, 1]) {
        c.save();
        c.translate(x + s * THROAT * 0.3, y);
        c.rotate(-s * (0.42 + (still ? 0 : Math.sin(time * 7 + seed + s) * 0.09)));
        tongue(c, FIRE_W * 0.42 * w, long * 0.5 * l, t * 1.2 + s, seed + s * 2, ROOT * 0.6);
        c.fill();
        c.restore();
      }
      c.save();
      c.translate(x, y);
      tongue(c, FIRE_W * w, long * l, t, seed, ROOT);
      c.fill();
      c.restore();
    }
  });
  if (!still && !fewer) {
    for (let i = 0; i < FIRE.embers; i++) {
      const k = (time * (0.8 + (i % 5) * 0.13) + i * 0.377) % 1;
      const x = JETS[i % 2][0] + Math.sin(i * 7.1 + k * 5) * (5 + k * 13);
      const s = (1 - k) * (1.3 + (i % 3) * 0.6);
      c.globalAlpha = 1 - k * k;
      c.fillStyle = i % 3 ? '#ff4a3a' : '#ffc46b';
      c.beginPath();
      c.moveTo(x, 55 + k * full * 1.25 - s * 2);
      c.lineTo(x + s, 55 + k * full * 1.25);
      c.lineTo(x, 55 + k * full * 1.25 + s * 2);
      c.lineTo(x - s, 55 + k * full * 1.25);
      c.fill();
    }
  }
  c.restore();
  c.globalAlpha = 1;
}

// A gun going off, its muzzle at 0, 0 and firing up: a white-hot heart, a long jagged spear of
// flame and two side jets. `k` runs 0 to 1 over its life, `size` in pixels a unit.
export function drawMuzzleFlash(c: Ctx, k: number, size: number, turn: number, glow: HTMLCanvasElement) {
  const fade = 1 - k;
  const grow = 0.75 + 0.5 * Math.sqrt(k);
  c.save();
  c.scale(size * grow, size * grow);
  c.globalAlpha = fade * 0.95;
  c.drawImage(glow, -34, -44, 68, 68);
  const blast = (long: number, wide: number, side: number, col: string) => {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(-wide * 0.45, 2);
    c.lineTo(-wide * 1.05, -long * 0.3);
    c.lineTo(-wide * 0.42, -long * 0.36);
    c.lineTo(-wide * 0.62 + turn, -long * 0.72);
    c.lineTo(-wide * 0.14, -long * 0.6);
    c.lineTo(turn * 1.5, -long);
    c.lineTo(wide * 0.2, -long * 0.58);
    c.lineTo(wide * 0.7 + turn, -long * 0.68);
    c.lineTo(wide * 0.42, -long * 0.34);
    c.lineTo(wide * 1.05, -long * 0.26);
    c.lineTo(wide * 0.45, 2);
    c.closePath();
    c.fill();
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(0, -3.5);
      c.lineTo(s * side, -1 - side * 0.28);
      c.lineTo(s * side * 0.55, 1);
      c.lineTo(0, 3);
      c.fill();
    }
  };
  c.globalAlpha = fade;
  blast(40, 11, 19, '#e3203f');
  blast(31, 8, 14, '#ff8a2a');
  blast(21, 5, 9, '#fff3c4');
  c.beginPath();
  c.arc(0, -2, 4.6 * fade + 1, 0, Math.PI * 2);
  c.fillStyle = '#ffffff';
  c.fill();
  c.restore();
  c.globalAlpha = 1;
}
