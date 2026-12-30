// Ship skins, drones and pilots. Each skin is a palette plus a few features painted on top
// of a shared hull, so a new skin is a new entry in SHIP_ART rather than new drawing code.
import { INK, offscreen, rng } from './sprites';
import { DRONE_SKINS, FireMethod, SHIP_SKINS } from './balance';
import { drawPilot } from './pilots';
import { drawCockpitPilot } from './pilotCockpit';

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];

interface ShipArt {
  hull: string; hullLight: string; hullDark: string;
  stripe: string; wing: string; wingDark: string; trim: string; glass: string;
  patch?: number; racing?: string; cargo?: boolean; armor?: boolean; fins?: boolean;
  glow?: string; crown?: boolean; stars?: boolean; hazard?: boolean;
  // a lightning bolt painted down the hull, and a glowing ring floating behind the ship
  bolt?: string; halo?: string;
}

export const SHIP_ART: Record<string, ShipArt> = {
  rustbucket: { hull: '#f2e3c6', hullLight: '#fff8ea', hullDark: '#c9b28c', stripe: '#ff8a3d', wing: '#4ecdc4', wingDark: '#2a9d8f', trim: '#7d8a99', glass: '#7fe3ff', patch: 1 },
  patchwork: { hull: '#d9c7a5', hullLight: '#f3e6cc', hullDark: '#a8916a', stripe: '#6fb3e0', wing: '#e0a458', wingDark: '#b07a33', trim: '#8a8f99', glass: '#9fe8ff', patch: 3 },
  redline: { hull: '#ff5a5a', hullLight: '#ff9a9a', hullDark: '#c23a3a', stripe: '#ffffff', wing: '#ff7a5a', wingDark: '#c24a2a', trim: '#3a3150', glass: '#c9f6ff', racing: '#ffffff', fins: true },
  prospector: { hull: '#8fa86b', hullLight: '#c3d79e', hullDark: '#5e7343', stripe: '#ffc93c', wing: '#a3865f', wingDark: '#6b5236', trim: '#c9a227', glass: '#bff5d0' },
  ironclad: { hull: '#7d8a99', hullLight: '#b5c0cc', hullDark: '#4e5865', stripe: '#c23a3a', wing: '#5f6b78', wingDark: '#3a434e', trim: '#3a3150', glass: '#ffb36b', armor: true },
  comet: { hull: '#e8f6ff', hullLight: '#ffffff', hullDark: '#9fc6e0', stripe: '#3aa0ff', wing: '#7fd6ff', wingDark: '#3a8fc9', trim: '#5f7fa0', glass: '#c9f6ff', fins: true, glow: '#7fe3ff' },
  aurora: { hull: '#7ee8c9', hullLight: '#c8fff0', hullDark: '#3aa889', stripe: '#ff7ac6', wing: '#c49bff', wingDark: '#8a5fd6', trim: '#ffffff', glass: '#fff0fa', glow: '#a8ffdf', fins: true },
  nebula: { hull: '#8a5fd6', hullLight: '#c49bff', hullDark: '#5a3a9c', stripe: '#ff7ac6', wing: '#5a3a9c', wingDark: '#33205e', trim: '#ffd1f0', glass: '#ffb3ec', glow: '#ff7ac6', stars: true, fins: true },
  solar: { hull: '#fff3c4', hullLight: '#ffffff', hullDark: '#e0b04a', stripe: '#ff9f43', wing: '#ffc93c', wingDark: '#d98a12', trim: '#c98a12', glass: '#ffe9a8', glow: '#ffb43c', crown: true, fins: true },
  tempest: { hull: '#2f5f9e', hullLight: '#6fa8e8', hullDark: '#1b3766', stripe: '#ffe24a', wing: '#4a8fd0', wingDark: '#24508a', trim: '#cfe3ff', glass: '#e0f4ff', glow: '#7fe3ff', fins: true, bolt: '#ffe24a' },
  celestine: { hull: '#fff4f8', hullLight: '#ffffff', hullDark: '#e8b8cc', stripe: '#e0a35a', wing: '#f2c6dc', wingDark: '#c27aa0', trim: '#e0a35a', glass: '#ffe0f2', glow: '#ff9ae0', crown: true, stars: true, fins: true, halo: '#ffd27a' },
  void: { hull: '#2b2850', hullLight: '#4a45a0', hullDark: '#15132e', stripe: '#8ef0ff', wing: '#1f1c40', wingDark: '#0d0c20', trim: '#7b6cff', glass: '#8ef0ff', glow: '#9b8cff', stars: true, crown: true, fins: true },
  horizon: { hull: '#22306a', hullLight: '#4a6ac0', hullDark: '#111a40', stripe: '#ffb35c', wing: '#ff8a5c', wingDark: '#c2502a', trim: '#ffd27a', glass: '#bff6ff', glow: '#ffb35c', crown: true, stars: true, fins: true, halo: '#ffd27a' },
};

// `barrels` are the x offsets (px) of each gun's muzzle, so multi-shot bolts leave from the real barrels.
// `setback` is how far (px) each muzzle sits behind `noseY`, for guns of uneven length.
export interface ShipSprite { canvas: HTMLCanvasElement; w: number; h: number; noseY: number; barrels: number[]; setback: number[]; engines: Pt[] }

// The cockpit window: centre height and radii. Its rim stops as far above the hull seam (y -8)
// as the seam sits above the patch below it. Pilots are drawn for the window at (0, -24) with
// radii 12 by 15 and scaled into this one by COCKPIT.k.
const COCKPIT = { y: -27, rx: 10.5, ry: 12.75, k: 0.86 };

const HULL = (g: Ctx) => {
  g.beginPath();
  g.moveTo(0, -58);
  g.bezierCurveTo(20, -44, 24, -6, 20, 30);
  g.quadraticCurveTo(0, 40, -20, 30);
  g.bezierCurveTo(-24, -6, -20, -44, 0, -58);
  g.closePath();
};

// Celestine's halo: a tilted ring of light with gems riding on it, centred just below the
// ship's middle and circling the hull. Draw the 'back' half before the hull and the 'front'
// half after it. k sizes it, glow brightens the light around it (1 is the resting look).
// time makes the gems wander in small loops around their places on the ring. spin turns the
// ring (radians the gems have travelled round it) and tilt leans it; HALO_TILT is the resting lean.
// ball (-1 to 1) swells and shrinks the soft glow behind the ship; null leaves the glow out
// (the still pictures in menus). Gems near the ring's two
// joints are drawn with the front half, so the front ring never crosses over one.
export const HALO_FRONT_ALPHA = 0.8;
const GEM_FRONT_FROM = -0.35;
export const HALO_TILT = -0.12;
export function drawHalo(g: CanvasRenderingContext2D, color: string, k = 1, glow = 1, half: 'back' | 'front' = 'back', time = 0, spin = 0, tilt = HALO_TILT, ball: number | null = 0) {
  const outline = (lw = 3.5) => { g.strokeStyle = INK; g.lineWidth = lw; g.stroke(); };
  const front = half === 'front';
  g.save();
  const baseAlpha = g.globalAlpha;
  if (front) g.globalAlpha *= HALO_FRONT_ALPHA;
  else if (ball !== null) {
    const bk = k * (1 + 0.07 * ball);
    const soft = g.createRadialGradient(0, 4, 20 * bk, 0, 4, 62 * bk);
    soft.addColorStop(0, 'rgba(0,0,0,0)');
    soft.addColorStop(0.75, hexAlpha(color, Math.min(1, 0.25 * glow * (1 + 0.18 * ball))));
    soft.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = soft;
    g.fillRect(-64 * bk, 4 - 64 * bk, 128 * bk, 128 * bk);
  }
  // the far half runs over the top of the ellipse, the near half along the bottom
  const [from, to] = front ? [0, Math.PI] : [Math.PI, Math.PI * 2];
  for (const [lw, col] of [[7, INK], [4, color], [1.6, '#fffbe8']] as [number, string][]) {
    g.beginPath();
    g.ellipse(0, 4, 54 * k, 17 * k, tilt, from - 0.02, to + 0.02);
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.stroke();
  }
  if (spin) ringShimmer(g, 0, 4, 54 * k, 17 * k, tilt, from, to, spin, '#ffffff');
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  // the gems are solid, so they ignore the front ring's softness
  g.globalAlpha = baseAlpha;
  [0.4, 2.2, 3.6, 5.2].forEach((t0, i) => {
    const t = (((t0 + spin) % TAU) + TAU) % TAU;
    if ((Math.sin(t) > GEM_FRONT_FROM) !== front) return;
    const ex = Math.cos(t) * 54 * k;
    const ey = Math.sin(t) * 17 * k;
    const x = ex * cos - ey * sin + Math.sin(time * (1.3 + i * 0.17) + i * 2.1) * 3 * k;
    const y = 4 + ex * sin + ey * cos + Math.cos(time * (1.7 + i * 0.13) + i * 1.3) * 2.2 * k;
    g.beginPath();
    g.moveTo(x, y - 4);
    g.lineTo(x + 3, y);
    g.lineTo(x, y + 4);
    g.lineTo(x - 3, y);
    g.closePath();
    g.fillStyle = '#fffbe8';
    g.fill();
    outline(1.4);
  });
  g.restore();
}

// `live` leaves out parts the game animates itself (Celestine's ring), for the ship in flight.
// `glow` false leaves out the coloured light round the hull, for the opening show.
export function makeShip(skinId: string, pilotId: string, scale: number, dpr: number, live = false, glow = true): ShipSprite {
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

  if (a.halo && !live) drawHalo(g, a.halo, 1, 1, 'back', 0, 0, HALO_TILT, null);

  if (a.glow && glow) {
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
      g.moveTo(31, 20);
      g.quadraticCurveTo(42, 28, 45, 46);
      g.lineTo(34, 37);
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
    g.strokeStyle = gloss(0.4);
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(17, -0.5);
    g.lineTo(54, 22);
    g.stroke();
    if (!a.glow) {
      g.strokeStyle = 'rgba(29,20,51,0.4)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(24, 26.2);
      g.lineTo(52, 30.6);
      g.stroke();
    }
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
    if (a.patch && a.patch > 1 && side > 0) patchAt(g, 43, 21, 8, '#c9b28c');
    g.beginPath();
    g.arc(56, 29, 4, 0, Math.PI * 2);
    g.fillStyle = a.trim;
    g.fill();
    outline(2);
    g.restore();
  }

  // side pods: engine nacelles, or cargo containers on a cargo skin
  for (const side of [-1, 1]) {
    g.save();
    g.translate(side * 26, 18);
    if (a.cargo) cargoPod(g);
    else enginePod(g, a);
    g.restore();
  }

  // the main engine's exhaust bell under the tail, where the centre flame comes out
  g.beginPath();
  g.moveTo(-7, 30);
  g.lineTo(7, 30);
  g.lineTo(9.5, 42);
  g.lineTo(-9.5, 42);
  g.closePath();
  const eg = g.createLinearGradient(-9.5, 0, 9.5, 0);
  eg.addColorStop(0, '#3a3150');
  eg.addColorStop(0.35, '#7d8798');
  eg.addColorStop(1, '#2b2540');
  g.fillStyle = eg;
  g.fill();
  outline(2.5);
  g.fillStyle = 'rgba(29,20,51,0.5)';
  g.fillRect(-7.6, 33.6, 15.2, 1.2);
  g.fillRect(-8.4, 37.6, 16.8, 1.4);
  g.fillStyle = 'rgba(255,170,80,0.85)';
  g.fillRect(-7.6, 40, 15.2, 1.2);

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
  if (a.bolt) {
    g.beginPath();
    const pts: Pt[] = [[2.8, -0.2], [-6.2, 15.1], [0.1, 15.1], [-4.4, 32.2], [8.2, 9.7], [1.9, 9.7], [6.4, -0.2]];
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = a.bolt;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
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
  g.fillStyle = gloss(0.3);
  g.beginPath();
  g.ellipse(-13, -4, 2.6, 30, 0.05, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(29,20,51,0.45)';
  // rivets across the nose, either side of the cockpit's rim
  for (const x of [-12, -6, 6, 12]) {
    g.beginPath();
    g.arc(x, -42.6, 0.9, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  HULL(g);
  outline(4);

  // nose guns
  drawGuns(g, method, a.glow ?? a.stripe);

  // cockpit with the pilot
  g.save();
  g.beginPath();
  g.ellipse(0, COCKPIT.y, COCKPIT.rx, COCKPIT.ry, 0, 0, Math.PI * 2);
  g.clip();
  const gl = g.createLinearGradient(0, COCKPIT.y - COCKPIT.ry, 0, COCKPIT.y + COCKPIT.ry);
  gl.addColorStop(0, '#e8fbff');
  gl.addColorStop(1, a.glass);
  g.fillStyle = gl;
  g.fillRect(-COCKPIT.rx - 2, COCKPIT.y - COCKPIT.ry - 1, COCKPIT.rx * 2 + 4, COCKPIT.ry * 2 + 2);
  // the pilot and the glass shine are drawn for the window's original place and size
  g.translate(0, COCKPIT.y);
  g.scale(COCKPIT.k, COCKPIT.k);
  if (pilotId) {
    g.save();
    g.translate(0, 24);
    drawCockpitPilot(g, pilotId);
    g.restore();
  }
  g.translate(0, 24);
  g.fillStyle = gloss(0.55);
  g.beginPath();
  g.ellipse(-5, -30, 3, 6, -0.4, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.beginPath();
  g.ellipse(0, COCKPIT.y, COCKPIT.rx, COCKPIT.ry, 0, 0, Math.PI * 2);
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

  if (a.halo && !live) drawHalo(g, a.halo, 1, 1, 'front');

  const gun = GUNS[method];
  return {
    canvas: c, w, h,
    noseY: gun.muzzle * scale,
    barrels: gun.xs.map((x) => x * scale),
    setback: gun.xs.map((x) => sideDrop(method, x) * scale),
    // flames start just inside each nozzle's mouth
    engines: [[-26 * scale, 38 * scale], [26 * scale, 38 * scale], [0, 41 * scale]],
  };
}

// The guns on a ship's nose match its fire method: one cannon, two, three, or the Eon Laser emitter.
const GUNS: Record<FireMethod, { muzzle: number; xs: number[] }> = {
  single: { muzzle: -80, xs: [0] },
  twin: { muzzle: -77, xs: [-10, 10] },
  triple: { muzzle: -81, xs: [-13, 0, 13] },
  laser: { muzzle: -86, xs: [0] },
};

// Engine flame colours, [outer, core]: orange for most ships and drones, blue for Legendary ones;
// side engine pods burn a yellower orange (blue on a Legendary drone).
export const FLAME = { warm: ['#ff9f43', '#fff1a8'], blue: ['#4fc3ff', '#e6fbff'], pod: ['#ffbf3c', '#fff6cf'] } as const;

// A cargo container slung where an engine pod would be, with its own small nozzle.
function cargoPod(g: Ctx) {
  g.strokeStyle = INK;
  g.beginPath();
  g.roundRect(-12, -20, 24, 36, 4);
  const pg = g.createLinearGradient(-12, 0, 12, 0);
  pg.addColorStop(0, '#ff9f43');
  pg.addColorStop(0.4, '#ffc07a');
  pg.addColorStop(1, '#c96a1a');
  g.fillStyle = pg;
  g.fill();
  g.lineWidth = 3.5;
  g.stroke();
  g.strokeStyle = 'rgba(29,20,51,0.6)';
  g.lineWidth = 1.5;
  for (const yy of [-12, -4, 4]) {
    g.beginPath();
    g.moveTo(-10, yy);
    g.lineTo(10, yy);
    g.stroke();
  }
  g.strokeStyle = INK;
  g.beginPath();
  g.roundRect(-6, 10, 12, 9, 3);
  g.fillStyle = '#3a3150';
  g.fill();
  g.lineWidth = 2;
  g.stroke();
}

// An engine nacelle seen from above: a flared exhaust bell with a hot rim, a capsule body
// with a dark intake, a band in the skin's colour, cooling slits and bolts.
function enginePod(g: Ctx, a: ShipArt) {
  g.strokeStyle = INK;
  // exhaust bell
  g.beginPath();
  g.moveTo(-5, 11);
  g.lineTo(5, 11);
  g.lineTo(7.6, 21);
  g.lineTo(-7.6, 21);
  g.closePath();
  g.fillStyle = metal(g, -7.6, 7.6, '#7d8798', '#2b2540');
  g.fill();
  g.lineWidth = 2.4;
  g.stroke();
  g.fillStyle = 'rgba(29,20,51,0.55)';
  g.fillRect(-6, 15.4, 12, 1.2);
  g.fillStyle = 'rgba(255,170,80,0.85)';
  g.fillRect(-6.2, 18.8, 12.4, 1.2);
  // body
  const body = () => {
    g.beginPath();
    g.moveTo(-9, 8);
    g.lineTo(-9, -10);
    g.quadraticCurveTo(-9, -21, 0, -22);
    g.quadraticCurveTo(9, -21, 9, -10);
    g.lineTo(9, 8);
    g.quadraticCurveTo(9, 13, 5, 13);
    g.lineTo(-5, 13);
    g.quadraticCurveTo(-9, 13, -9, 8);
    g.closePath();
  };
  body();
  const pg = g.createLinearGradient(-9, 0, 9, 0);
  pg.addColorStop(0, a.trim);
  pg.addColorStop(0.35, '#c9d2dd');
  pg.addColorStop(0.6, '#8d98a7');
  pg.addColorStop(1, '#4a5360');
  g.fillStyle = pg;
  g.fill();
  g.save();
  g.clip();
  // colour band
  g.fillStyle = a.stripe;
  g.fillRect(-10, -8.6, 20, 3.6);
  g.strokeStyle = INK;
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(-10, -8.6); g.lineTo(10, -8.6);
  g.moveTo(-10, -5); g.lineTo(10, -5);
  g.stroke();
  // seam and cooling slits
  g.strokeStyle = 'rgba(29,20,51,0.5)';
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(-10, 1.4); g.lineTo(10, 1.4);
  for (const y of [4.4, 6.6, 8.8]) {
    g.moveTo(-3.6, y);
    g.lineTo(3.6, y);
  }
  g.stroke();
  // shine down the lit side
  g.fillStyle = gloss(0.4);
  g.fillRect(-6.4, -17, 1.8, 26);
  g.restore();
  body();
  g.strokeStyle = INK;
  g.lineWidth = 3.2;
  g.stroke();
  // intake
  g.beginPath();
  g.ellipse(0, -15.4, 4.6, 2.6, 0, 0, Math.PI * 2);
  g.fillStyle = '#2b2540';
  g.fill();
  g.lineWidth = 1.6;
  g.stroke();
  // bolts
  g.fillStyle = 'rgba(29,20,51,0.6)';
  for (const x of [-5.6, 5.6]) {
    g.beginPath();
    g.arc(x, -1.6, 0.9, 0, Math.PI * 2);
    g.fill();
  }
}

// A ship's blaster seen from above: a breech block with a band in the skin's colour, a
// ribbed barrel with a collar, and a flared muzzle with a dark bore. `top` is the muzzle's tip.
function shipBlaster(g: Ctx, x: number, top: number, accent: string) {
  g.strokeStyle = INK;
  // barrel
  g.beginPath();
  g.rect(x - 3.1, top + 4, 6.2, -62 - top);
  g.fillStyle = metal(g, x - 3.1, x + 3.1);
  g.fill();
  g.lineWidth = 2.2;
  g.stroke();
  // cooling ribs
  g.strokeStyle = 'rgba(29,20,51,0.55)';
  g.lineWidth = 1;
  for (let y = top + 7.4; y < -65; y += 2.6) {
    g.beginPath();
    g.moveTo(x - 2.6, y);
    g.lineTo(x + 2.6, y);
    g.stroke();
  }
  // breech block
  g.strokeStyle = INK;
  g.beginPath();
  g.roundRect(x - 5.6, -64, 11.2, 12, 2.6);
  g.fillStyle = metal(g, x - 5.6, x + 5.6, '#8b95a5', '#3b4350');
  g.fill();
  g.lineWidth = 2.4;
  g.stroke();
  g.fillStyle = accent;
  g.fillRect(x - 4.5, -60.6, 9, 2.4);
  g.fillStyle = 'rgba(29,20,51,0.6)';
  g.fillRect(x - 4.5, -56.4, 9, 1);
  // collar where the barrel meets the breech
  g.beginPath();
  g.roundRect(x - 4.2, -66.4, 8.4, 3.4, 1.4);
  g.fillStyle = metal(g, x - 4.2, x + 4.2, '#d5dbe3', '#596373');
  g.fill();
  g.lineWidth = 1.8;
  g.stroke();
  // muzzle
  g.beginPath();
  g.moveTo(x - 3.8, top + 5.6);
  g.lineTo(x - 5.6, top + 0.8);
  g.quadraticCurveTo(x, top - 1.2, x + 5.6, top + 0.8);
  g.lineTo(x + 3.8, top + 5.6);
  g.closePath();
  g.fillStyle = metal(g, x - 5.6, x + 5.6, '#e6eaf0', '#5d6776');
  g.fill();
  g.lineWidth = 2.2;
  g.stroke();
  g.fillStyle = 'rgba(29,20,51,0.75)';
  g.fillRect(x - 1.5, top + 0.9, 3, 3.2);
}

// The outer barrels of a triple mount are a little shorter than the middle one.
function sideDrop(method: FireMethod, x: number) {
  return method === 'triple' && x !== 0 ? 4 : 0;
}

function drawGuns(g: Ctx, method: FireMethod, tip: string) {
  const gun = GUNS[method];
  if (method === 'laser') {
    // A big, fat emitter: heavy housing, gold bands, glowing coils and a gold lens. The lens
    // ends just inside the top of the ship's picture.
    for (const side of [-1, 1]) {
      g.save();
      g.shadowColor = '#ffc93c';
      g.shadowBlur = 8;
      g.beginPath();
      g.arc(side * 17, -66, 6, 0, Math.PI * 2);
      g.fillStyle = '#ffc93c';
      g.fill();
      g.restore();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(side * 17, -66, 6, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = '#5f6878';
    g.fillRect(-17, -68, 34, 4);
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.strokeRect(-17, -68, 34, 4);
    g.beginPath();
    g.roundRect(-14, -78, 28, 28, 7);
    const hg = g.createLinearGradient(-14, 0, 14, 0);
    hg.addColorStop(0, '#9aa4b5');
    hg.addColorStop(0.5, '#5f6878');
    hg.addColorStop(1, '#3a4150');
    g.fillStyle = hg;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    for (const y of [-72, -60]) {
      g.fillStyle = '#ffc93c';
      g.fillRect(-14, y, 28, 4.5);
      g.strokeStyle = INK;
      g.lineWidth = 1.4;
      g.strokeRect(-14, y, 28, 4.5);
    }
    g.save();
    g.shadowColor = '#ffc93c';
    g.shadowBlur = 5;
    const lens = g.createRadialGradient(0, -79, 0, 0, -79, 12);
    lens.addColorStop(0, '#ffffff');
    lens.addColorStop(0.4, '#ffe08a');
    lens.addColorStop(1, '#d98a12');
    g.fillStyle = lens;
    g.beginPath();
    g.ellipse(0, -79, 12, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.ellipse(0, -79, 12, 6, 0, 0, Math.PI * 2);
    g.stroke();
    return;
  }
  // the mount: a yoke plate across the nose for several barrels, a collar for one
  const span = gun.xs.length > 1 ? Math.max(...gun.xs) + 7 : 8;
  g.beginPath();
  g.roundRect(-span, -57, span * 2, 9, 3.5);
  g.fillStyle = metal(g, -span, span, '#aab3c0', '#434b59');
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
  g.fillStyle = 'rgba(29,20,51,0.6)';
  for (const x of [-span + 3, span - 3]) {
    g.beginPath();
    g.arc(x, -52.5, 1, 0, Math.PI * 2);
    g.fill();
  }
  for (const x of gun.xs) shipBlaster(g, x, gun.muzzle + sideDrop(method, x), tip);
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

export { makePilotPortrait } from './pilotPortrait';

// ---------------------------------------------------------------- drones

interface DroneArt { body: string; light: string; dark: string; accent: string; eye: string; style: string }

export const DRONE_ART: Record<string, DroneArt> = {
  scrap: { body: '#a89a84', light: '#d6cbb8', dark: '#6e6352', accent: '#c96a1a', eye: '#ffd166', style: 'scrap' },
  tincan: { body: '#c9d3dd', light: '#f0f5fa', dark: '#7d8a99', accent: '#5ae0ff', eye: '#5ae0ff', style: 'can' },
  buzzer: { body: '#ff9a4a', light: '#ffd2a8', dark: '#c45f1a', accent: '#3a3150', eye: '#7fe3ff', style: 'rotor' },
  scout: { body: '#4ecdc4', light: '#a6f5ee', dark: '#2a9d8f', accent: '#ffffff', eye: '#ffffff', style: 'sleek' },
  hornet: { body: '#ff9f43', light: '#ffd09a', dark: '#c96a1a', accent: '#3a3150', eye: '#ffe08a', style: 'hornet' },
  starling: { body: '#e8f6ff', light: '#ffffff', dark: '#9fc6e0', accent: '#3aa0ff', eye: '#3aa0ff', style: 'wings' },
  wraith: { body: '#3a3463', light: '#5d5596', dark: '#1d1a38', accent: '#9b8cff', eye: '#8ef0ff', style: 'wraith' },
  seraph: { body: '#fff8e0', light: '#ffffff', dark: '#e0c27a', accent: '#ffc93c', eye: '#ffb43c', style: 'seraph' },
  sentinel: { body: '#2b2850', light: '#5753a3', dark: '#15132e', accent: '#ffc93c', eye: '#ffe08a', style: 'sentinel' },
  firefly: { body: '#8ee07a', light: '#d8ffc8', dark: '#3f8f3a', accent: '#2f5a2a', eye: '#fff36b', style: 'firefly' },
  valkyrie: { body: '#ff6b8a', light: '#ffc6d3', dark: '#b0304f', accent: '#e8eef8', eye: '#ffe08a', style: 'valkyrie' },
  warden: { body: '#a8ecff', light: '#ffffff', dark: '#6b5ad6', accent: '#8ef0ff', eye: '#ff7ac6', style: 'warden' },
  farlight: { body: '#22306a', light: '#4a6ac0', dark: '#111a40', accent: '#ffb35c', eye: '#bff6ff', style: 'seraph' },
};

const TAU = Math.PI * 2;

// Bright dashes running along part of a ring, so it reads as turning. spin is how far round
// the ring has turned, in radians.
function ringShimmer(g: Ctx, cx: number, cy: number, rx: number, ry: number, tilt: number, from: number, to: number, spin: number, col: string) {
  // dashes are measured along the path, so place them by the ring's angle instead
  const n = 14;
  g.save();
  g.strokeStyle = col;
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = (((i / n) * TAU + spin) % TAU + TAU) % TAU;
    const b = a + 0.16;
    if (a < from || b > to) continue;
    g.globalAlpha = 0.85;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, tilt, a, b);
    g.stroke();
  }
  g.restore();
}

const RING = { y: 5, rx: 33, ry: 13, tilt: 0.12 };

// The Sentinel's tilted gold ring circles the whole drone, thrusters included: wide enough that
// its ends pass outside them, and low enough in front to cross only their nozzles. Drawn in two
// halves, the far one before the body and the near one after. `spin` turns it: a bright gem
// rides round the ring and light runs along it.
export function orbitRing(g: Ctx, half: 'back' | 'front', mirror: boolean, spin = 0) {
  const tilt = mirror ? RING.tilt : -RING.tilt;
  const [from, to] = half === 'back' ? [Math.PI, Math.PI * 2] : [0, Math.PI];
  for (const [w, col] of [[6.5, INK], [3.6, '#d98a12'], [1.6, '#ffe08a']] as [number, string][]) {
    g.beginPath();
    g.ellipse(0, RING.y, RING.rx, RING.ry, tilt, from, to);
    g.strokeStyle = col;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.stroke();
  }
  if (spin) ringShimmer(g, 0, RING.y, RING.rx, RING.ry, tilt, from, to, mirror ? -spin : spin, '#fff6c8');
  // the left drone's ring is a mirror image, so it turns the other way and the pair stays symmetrical
  const a = ((((mirror ? Math.PI * 0.68 - spin : Math.PI * 0.32 + spin)) % TAU) + TAU) % TAU;
  if ((a < Math.PI) === (half === 'front')) {
    const x = Math.cos(a) * RING.rx * Math.cos(tilt) - Math.sin(a) * RING.ry * Math.sin(tilt);
    const y = RING.y + Math.cos(a) * RING.rx * Math.sin(tilt) + Math.sin(a) * RING.ry * Math.cos(tilt);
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

// Where the Seraph's diamonds circle: wide enough to clear the gold coils on its barrel.
const SERAPH_RING = { y: -26, rx: 14.5, ry: 4.2 };

// The Seraph's five gold diamonds circle its barrel: the far ones are drawn before the barrel,
// the near ones after. `spin` turns them, the left drone's the other way.
export function seraphGems(g: Ctx, half: 'back' | 'front', mirror = false, spin = 0) {
  for (let i = 0; i < 5; i++) {
    const t = Math.PI / 2 + (mirror ? -spin : spin) + (i / 5) * TAU;
    if (Math.sin(t) > 0 !== (half === 'front')) continue;
    const x = Math.cos(t) * SERAPH_RING.rx;
    const y = SERAPH_RING.y + Math.sin(t) * SERAPH_RING.ry;
    // the near ones a little larger
    const k = 0.88 + Math.sin(t) * 0.12;
    const gem = () => {
      g.beginPath();
      g.moveTo(x, y - 3.3 * k);
      g.lineTo(x + 2.1 * k, y);
      g.lineTo(x, y + 3.3 * k);
      g.lineTo(x - 2.1 * k, y);
      g.closePath();
    };
    g.save();
    g.shadowColor = '#ffc93c';
    g.shadowBlur = 5;
    gem();
    g.fillStyle = half === 'front' ? '#ffd766' : '#e0a82a';
    g.fill();
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.moveTo(x, y - 3.3 * k);
    g.lineTo(x + 2.1 * k, y);
    g.lineTo(x, y - 0.6 * k);
    g.closePath();
    g.fill();
    gem();
    g.strokeStyle = INK;
    g.lineWidth = 1.3;
    g.stroke();
  }
}

// Brushed metal across a part's width.
function metal(g: Ctx, x0: number, x1: number, light = '#c3cbd6', dark = '#4d5766') {
  const m = g.createLinearGradient(x0, 0, x1, 0);
  m.addColorStop(0, dark);
  m.addColorStop(0.3, light);
  m.addColorStop(0.55, '#8792a1');
  m.addColorStop(1, dark);
  return m;
}

// A drone's blaster seen from above: breech block, ribbed barrel and a flared muzzle with a
// band in the skin's colour. Its tip sits at y = -30.
function droneBlaster(g: Ctx, x: number, accent: string, slim: boolean) {
  const bw = slim ? 2.6 : 3.2;
  g.strokeStyle = INK;
  // breech
  g.beginPath();
  g.roundRect(x - bw - 1.6, -21, (bw + 1.6) * 2, 9, 2);
  g.fillStyle = metal(g, x - bw - 1.6, x + bw + 1.6, '#8b95a5', '#3b4350');
  g.fill();
  g.lineWidth = 2.2;
  g.stroke();
  // barrel
  g.beginPath();
  g.rect(x - bw + 0.6, -28, (bw - 0.6) * 2, 8);
  g.fillStyle = metal(g, x - bw, x + bw);
  g.fill();
  g.lineWidth = 2;
  g.stroke();
  // cooling ribs
  g.strokeStyle = 'rgba(29,20,51,0.55)';
  g.lineWidth = 0.9;
  for (const y of [-25.6, -23.6]) {
    g.beginPath();
    g.moveTo(x - bw + 1, y);
    g.lineTo(x + bw - 1, y);
    g.stroke();
  }
  // colour band on the breech
  g.fillStyle = accent;
  g.fillRect(x - bw - 0.6, -17.4, (bw + 0.6) * 2, 1.8);
  // muzzle
  g.strokeStyle = INK;
  g.beginPath();
  g.roundRect(x - bw - 0.9, -31, (bw + 0.9) * 2, 4.4, 1.6);
  g.fillStyle = metal(g, x - bw - 0.9, x + bw + 0.9, '#e2e7ee', '#5d6776');
  g.fill();
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = 'rgba(29,20,51,0.7)';
  g.fillRect(x - 0.9, -30.2, 1.8, 2.6);
}

// An engine pod on a strut, for drones without wings.
function dronePod(g: Ctx, side: number, a: DroneArt) {
  g.save();
  g.scale(side, 1);
  g.strokeStyle = INK;
  // strut
  g.beginPath();
  g.rect(13, -1, 7, 5);
  g.fillStyle = '#5d6776';
  g.fill();
  g.lineWidth = 2;
  g.stroke();
  // exhaust
  g.beginPath();
  g.moveTo(19.4, 9);
  g.lineTo(24.6, 9);
  g.lineTo(25.6, 13.5);
  g.lineTo(18.4, 13.5);
  g.closePath();
  g.fillStyle = '#3b4350';
  g.fill();
  g.stroke();
  // nacelle
  g.beginPath();
  g.roundRect(17, -9, 10, 19, 4.5);
  const pg = g.createLinearGradient(17, 0, 27, 0);
  pg.addColorStop(0, a.body);
  pg.addColorStop(0.35, a.light);
  pg.addColorStop(1, a.dark);
  g.fillStyle = pg;
  g.fill();
  g.lineWidth = 2.4;
  g.stroke();
  // intake cap and a seam
  g.save();
  g.beginPath();
  g.roundRect(17, -9, 10, 19, 4.5);
  g.clip();
  g.fillStyle = a.accent;
  g.fillRect(16, -10, 12, 4.6);
  g.fillStyle = 'rgba(29,20,51,0.35)';
  g.fillRect(16, 4.4, 12, 1.1);
  g.restore();
  g.fillStyle = gloss(0.55);
  g.beginPath();
  g.roundRect(19, -3.4, 1.6, 6.5, 0.8);
  g.fill();
  g.restore();
}

// One wing of a winged drone, pointing right from the origin.
function droneWing(g: Ctx, len: number, col: string, kind: 'insect' | 'feather', edge: string) {
  const cx = 14 + len / 2;
  g.beginPath();
  if (kind === 'insect') {
    g.moveTo(12, 1.5);
    g.bezierCurveTo(16, -9, 14 + len * 0.8, -9.5, 14 + len, -2);
    g.bezierCurveTo(15 + len, 4, 14 + len * 0.6, 7.5, 12, 1.5);
  } else {
    g.moveTo(12, -4);
    g.quadraticCurveTo(cx, -10, 15 + len, -5);
    g.lineTo(11 + len, -1.5);
    g.lineTo(13 + len, 1.2);
    g.lineTo(8 + len, 3);
    g.lineTo(9 + len, 6);
    g.quadraticCurveTo(cx, 9.5, 12, 4.5);
  }
  g.closePath();
  const wg = g.createLinearGradient(12, -8, 14 + len, 8);
  wg.addColorStop(0, col);
  wg.addColorStop(1, edge);
  g.fillStyle = wg;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.3;
  g.stroke();
  g.strokeStyle = kind === 'insect' ? 'rgba(29,20,51,0.3)' : 'rgba(29,20,51,0.28)';
  g.lineWidth = 0.9;
  g.beginPath();
  if (kind === 'insect') {
    // veins fanning from the root
    g.moveTo(14, 0.5);
    g.quadraticCurveTo(cx, -5, 11 + len, -2.5);
    g.moveTo(14, 1);
    g.quadraticCurveTo(cx, 0.5, 11 + len, 1.5);
    g.moveTo(cx - 2, -4.6);
    g.lineTo(cx, 3.6);
  } else {
    // feather shafts
    for (const [tx, ty] of [[10, -2.4], [7, 1.8], [8, 5]] as [number, number][]) {
      g.moveTo(16, ty * 0.3);
      g.lineTo(tx + len - 2, ty);
    }
  }
  g.stroke();
}

// The Valkyrie's shield on each wing: its centre and radius, in sprite units. It sits midway
// along the wing and hangs a little off its trailing edge.
const VALKYRIE_SHIELD = [27, 3.2, 6.8];

// The Valkyrie's two tail panels on each side. Each: its turn, its length, then the two ends and
// the width of its accent line, in the panel's own turned frame.
const VALKYRIE_TAIL = [
  [0.8, 20, 22, -0.3, 26.5, -0.6, 0.75],
  [0.45, 26, 23.55, 1.62, 30.8, -1.06, 0.6],
];

// The mark on each of the Sentinel's thrusters: a small gold hourglass.
function sentinelMark(g: Ctx, x: number, y: number) {
  g.beginPath();
  g.moveTo(x - 1.9, y - 2.7);
  g.lineTo(x + 1.9, y - 2.7);
  g.lineTo(x + 0.4, y);
  g.lineTo(x + 1.9, y + 2.7);
  g.lineTo(x - 1.9, y + 2.7);
  g.lineTo(x - 0.4, y);
  g.closePath();
  g.fillStyle = '#ffe08a';
  g.fill();
}

// The Hornet's belly: where the dark part starts (just under the sensor), and its lit cells.
const HIVE = { top: 6.4, r: 2.4, cells: [[-7.8, 10.2], [-2.6, 10.2], [2.6, 10.2], [7.8, 10.2], [-5.2, 14.6], [0, 14.6], [5.2, 14.6]] };

// Radius of the Halo Warden's ring of light, in sprite units.
const HALO_R = 27.5;

// Radius of the flat top of the Warden's gem: its outline runs round the sensor, clear of it.
const WARDEN_TOP = 11.8;

// The corners of the Warden's eight-sided gem at radius r.
function wardenGem(r: number): Pt[] {
  return Array.from({ length: 8 }, (_, i): Pt => [Math.cos(Math.PI / 8 + (i / 8) * TAU) * r, Math.sin(Math.PI / 8 + (i / 8) * TAU) * r]);
}

// Traces a closed shape through pts with its corners rounded to `round`.
function roundPoly(path: Path2D | Ctx, pts: Pt[], round: number) {
  const n = pts.length;
  const mid = (i: number): Pt => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  path.moveTo(...mid(n - 1));
  for (let i = 0; i < n; i++) path.arcTo(pts[i][0], pts[i][1], ...mid(i), round);
  path.closePath();
}

// The Halo Warden's light, drawn behind it: the halo, a wide ring of light notched like a dial
// and set with four gems, and a glow in the shape of the Warden's own gem. `spin` turns the
// notches and runs light round the ring, `bob` lifts each gem in turn, and `pulse` (0 to 1)
// swells the glow.
export function wardenHalo(g: Ctx, a: DroneArt, spin = 0, bob = 0, pulse = 0.5) {
  const ring = (w: number, col: string | CanvasGradient, r = HALO_R) => {
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.strokeStyle = col;
    g.lineWidth = w;
    g.stroke();
  };
  const lit = g.createRadialGradient(0, 0, HALO_R - 10, 0, 0, HALO_R + 10);
  lit.addColorStop(0, hexAlpha(a.accent, 0));
  lit.addColorStop(0.5, hexAlpha(a.accent, 0.3 + 0.14 * pulse));
  lit.addColorStop(1, hexAlpha(a.accent, 0));
  g.fillStyle = lit;
  g.fillRect(-45, -45, 90, 90);
  ring(7, INK);
  const band = g.createLinearGradient(-HALO_R, -HALO_R, HALO_R, HALO_R);
  band.addColorStop(0, '#ffffff');
  band.addColorStop(0.5, a.accent);
  band.addColorStop(1, '#b9a8ff');
  ring(4.6, band);
  ring(1.1, 'rgba(255,255,255,0.9)', HALO_R + 1);
  if (spin) ringShimmer(g, 0, 0, HALO_R, HALO_R, 0, 0, TAU, -spin * 1.6, '#ffffff');
  g.strokeStyle = 'rgba(107,90,214,0.8)';
  g.lineWidth = 1;
  for (let i = 0; i < 32; i++) {
    const t = (i / 32) * TAU + spin;
    const r0 = HALO_R - (i % 4 ? 5.4 : 6.8);
    g.beginPath();
    g.moveTo(Math.cos(t) * (HALO_R - 4), Math.sin(t) * (HALO_R - 4));
    g.lineTo(Math.cos(t) * r0, Math.sin(t) * r0);
    g.stroke();
  }
  [0.5, Math.PI - 0.5, Math.PI + 0.9, -0.9].forEach((t, i) => {
    g.save();
    // each gem rides a little out from the ring and back
    const r = HALO_R + (bob ? Math.sin(bob + i * 1.6) * 1.4 : 0);
    g.translate(Math.cos(t) * r, Math.sin(t) * r);
    g.rotate(t);
    const shine = g.createRadialGradient(0, 0, 0, 0, 0, 7);
    shine.addColorStop(0, hexAlpha(a.eye, 0.55));
    shine.addColorStop(1, hexAlpha(a.eye, 0));
    g.fillStyle = shine;
    g.fillRect(-7, -7, 14, 14);
    g.beginPath();
    g.moveTo(-4, 0);
    g.lineTo(0, -3);
    g.lineTo(4, 0);
    g.lineTo(0, 3);
    g.closePath();
    g.fillStyle = a.eye;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.stroke();
    g.restore();
  });
  // the glow: the gem's own outline, larger and fainter with each layer
  for (const [k, alpha] of [[1.5, 0.08], [1.38, 0.13], [1.26, 0.2], [1.14, 0.28]]) {
    g.beginPath();
    roundPoly(g, wardenGem(16.5 * k * (1 + 0.06 * pulse)), 2.4 * k);
    g.fillStyle = hexAlpha(a.accent, alpha * (0.55 + 0.45 * pulse));
    g.fill();
  }
}

// Where the Rotor's fans sit, in sprite units from its centre, and their radius.
const ROTOR_FAN = { x: 24.4, y: -7.5, r: 11.6 };

// A ducted fan seen from above: a guard ring in the skin's colours around a blurred blade disc,
// three blades showing through it, streaks of light and a hub.
function droneFan(g: Ctx, x: number, y: number, r: number, a: DroneArt) {
  const disc = (rad: number) => {
    g.beginPath();
    g.arc(x, y, rad, 0, TAU);
  };
  disc(r);
  const rim = g.createLinearGradient(x - r, y - r, x + r, y + r);
  rim.addColorStop(0, a.light);
  rim.addColorStop(0.5, a.body);
  rim.addColorStop(1, a.dark);
  g.fillStyle = rim;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  g.stroke();
  disc(r - 2.6);
  g.fillStyle = '#231c3a';
  g.fill();
  disc(r - 3);
  const air = g.createRadialGradient(x, y, 1, x, y, r - 2.6);
  air.addColorStop(0, 'rgba(225,242,255,0.85)');
  air.addColorStop(0.7, 'rgba(160,200,235,0.55)');
  air.addColorStop(1, 'rgba(120,160,205,0.35)');
  g.fillStyle = air;
  g.fill();
  g.save();
  g.translate(x, y);
  for (let i = 0; i < 3; i++) {
    g.rotate(TAU / 3);
    // a blade, and the blur trailing it
    g.fillStyle = 'rgba(29,20,51,0.5)';
    g.beginPath();
    g.moveTo(0, -1.4);
    g.lineTo(r - 3.4, -2.8);
    g.lineTo(r - 3.2, 1.4);
    g.lineTo(0, 1.4);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(29,20,51,0.16)';
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, r - 3.2, 0.12, 0.75);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = gloss(0.85);
  g.lineWidth = 1.3;
  for (const [sr, from] of [[(r - 3) * 0.5, 3.6], [(r - 3) * 0.78, 0.5], [(r - 3) * 0.78, 3.9]]) {
    g.beginPath();
    g.arc(0, 0, sr, from, from + 0.9);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = gloss(0.55);
  g.lineWidth = 1.3;
  g.beginPath();
  g.arc(x, y, r - 1.2, Math.PI * 1.1, Math.PI * 1.5);
  g.stroke();
  disc(r * 0.22);
  const hub = g.createRadialGradient(x - 1, y - 1, 0.3, x, y, 3.2);
  hub.addColorStop(0, a.light);
  hub.addColorStop(0.6, a.body);
  hub.addColorStop(1, a.dark);
  g.fillStyle = hub;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.6;
  g.stroke();
}

// A small thruster can beside a drone: a body from x to x + w with two bands or a cap in
// `trim`, and a nozzle under it whose mouth is at y = bottom + 4.
function droneCan(g: Ctx, x: number, top: number, w: number, h: number, light: string, mid: string, dark: string, trim: string, bands: boolean) {
  g.beginPath();
  g.roundRect(x, top, w, h, 2.8);
  const cg = g.createLinearGradient(x, 0, x + w, 0);
  cg.addColorStop(0, mid);
  cg.addColorStop(0.4, light);
  cg.addColorStop(1, dark);
  g.fillStyle = cg;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.stroke();
  g.fillStyle = trim;
  if (bands) {
    g.fillRect(x + 0.5, top + h * 0.24, w - 1, 1.7);
    g.fillRect(x + 0.5, top + h * 0.64, w - 1, 1.7);
  } else g.fillRect(x + 0.6, top + 2.4, w - 1.2, 1.8);
  g.beginPath();
  g.moveTo(x + 1.4, top + h);
  g.lineTo(x + w - 1.4, top + h);
  g.lineTo(x + w - 0.4, top + h + 4);
  g.lineTo(x + 0.4, top + h + 4);
  g.closePath();
  g.fillStyle = '#3b4350';
  g.fill();
  g.lineWidth = 1.8;
  g.stroke();
}

// How far the solid part of a sprite reaches left and right of its centre on each row of px
// from its top (0 on an empty row).
export function solidRows(sp: { canvas: HTMLCanvasElement; w: number; h: number }): { left: number[]; right: number[] } {
  const c = sp.canvas;
  const k = c.width / sp.w;
  const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const rows = Math.ceil(sp.h);
  const left = new Array<number>(rows).fill(0);
  const right = new Array<number>(rows).fill(0);
  for (let y = 0; y < c.height; y++) {
    const row = Math.min(rows - 1, Math.floor(y / k));
    for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3] < 128) continue;
      const off = (x + 0.5) / k - sp.w / 2;
      if (-off > left[row]) left[row] = -off;
      if (off > right[row]) right[row] = off;
    }
  }
  return { left, right };
}

// `exhausts` are the mouths of side engine pods (px from the centre), for drones that have them.
export interface DroneSprite { canvas: HTMLCanvasElement; w: number; h: number; noseY: number; barrels: number[]; exhausts: [number, number][] }

// mirror flips the parts that lean one way (the Sentinel's ring), for the drone on the left.
// `live` leaves out the Sentinel's ring, the Seraph's diamonds and the Warden's halo and glow,
// which the game draws moving.
export function makeDrone(skinId: string, scale: number, dpr: number, mirror = false, live = false): DroneSprite {
  const a = DRONE_ART[skinId] ?? DRONE_ART.scrap;
  const w = 90 * scale;
  const h = 90 * scale;
  const { c, g } = offscreen(w, h, dpr);
  g.translate(w / 2, h * 0.5);
  g.scale(scale, scale);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const outline = (lw = 3) => { g.strokeStyle = INK; g.lineWidth = lw; g.stroke(); };
  const poly = (pts: Pt[]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  };
  // where side engines let their flames out, before scaling
  let mouths: [number, number][] = [];

  if (a.style === 'warden') {
    if (!live) wardenHalo(g, a);
  } else if (a.style === 'wraith' || a.style === 'seraph' || a.style === 'sentinel' || a.style === 'valkyrie') {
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
  if (a.style === 'sentinel' && !live) orbitRing(g, 'back', mirror);

  // wings / side parts
  const wings = (count: number, len: number, col: string, kind: 'insect' | 'feather', edge: string) => {
    for (const side of [-1, 1]) {
      for (let i = count - 1; i >= 0; i--) {
        g.save();
        g.scale(side, 1);
        g.rotate(-0.4 + i * 0.5);
        droneWing(g, len, col, kind, edge);
        g.restore();
      }
    }
  };
  if (a.style === 'rotor') {
    // a ducted fan on a short strut at each shoulder, small and far enough forward to clear a
    // ship's wing tip
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(side * 6, ROTOR_FAN.y - 3);
      g.lineTo(side * 15, ROTOR_FAN.y - 2.4);
      g.lineTo(side * 15, ROTOR_FAN.y + 2.4);
      g.lineTo(side * 6, ROTOR_FAN.y + 3.6);
      g.closePath();
      g.fillStyle = '#5f6878';
      g.fill();
      outline(2);
      droneFan(g, side * ROTOR_FAN.x, ROTOR_FAN.y, ROTOR_FAN.r, a);
    }
  }
  else if (a.style === 'scrap') {
    // one proper pod, and a spare canister strapped on where the other should be
    dronePod(g, -1, a);
    droneCan(g, 15, -4, 8.5, 15, '#c9d6d9', '#8fa3a8', '#56646a', '#3b4350', true);
    mouths = [[-22, 13.5], [19.25, 15]];
  } else if (a.style === 'can') {
    // two little thruster cans high on its sides
    for (const side of [-1, 1]) droneCan(g, side < 0 ? -20.5 : 13, -4, 7.5, 11, a.light, a.body, a.dark, a.accent, false);
    mouths = [[-16.75, 11], [16.75, 11]];
  }
  else if (a.style === 'wings') wings(1, 24, '#ffffff', 'feather', a.dark);
  else if (a.style === 'seraph') {
    // one great wing a side: three tiers of feathers, longest on top, and a short gold-edged
    // covert over their roots
    const tiers: [number, number, string, string][] = [[0.62, 17, '#ffffff', '#ffe6a6'], [0.16, 24, '#ffffff', '#ffe6a6'], [-0.34, 31, '#ffffff', '#ffe6a6'], [-0.1, 14, '#fff6d8', '#ffc93c']];
    for (const side of [-1, 1]) {
      for (const [rot, len, col, edge] of tiers) {
        g.save();
        g.scale(side, 1);
        g.rotate(rot);
        droneWing(g, len, col, 'feather', edge);
        g.restore();
      }
    }
  } else if (a.style === 'hornet') {
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      const amber = g.createLinearGradient(11, -10, 40, 10);
      amber.addColorStop(0, 'rgba(255,236,190,0.95)');
      amber.addColorStop(1, 'rgba(240,160,70,0.9)');
      // a short hind wing under a long fore wing, both stiff amber blades
      poly([[12, 4], [31, 13], [23, 17], [12, 11]]);
      g.fillStyle = amber;
      g.fill();
      outline(2.2);
      poly([[12, -4], [43, -13], [34, 1], [13, 5]]);
      g.fill();
      outline(2.3);
      g.strokeStyle = 'rgba(29,20,51,0.34)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(16, -2);
      g.lineTo(37, -9);
      g.moveTo(20, 2);
      g.lineTo(33, -1);
      g.stroke();
      // an armoured shoulder over the wing roots
      poly([[11, -11], [21, -8], [23, 0], [18, 6], [11, 5]]);
      const plate = g.createLinearGradient(11, -11, 23, 6);
      plate.addColorStop(0, a.light);
      plate.addColorStop(0.5, a.body);
      plate.addColorStop(1, a.dark);
      g.fillStyle = plate;
      g.fill();
      outline(2.4);
      poly([[13, 0.5], [21.4, -1.6], [20.6, 1.6], [13, 3.4]]);
      g.fillStyle = a.accent;
      g.fill();
      g.fillStyle = 'rgba(29,20,51,0.45)';
      for (const [bx, by] of [[14.4, -7.4], [19, -5.6]]) {
        g.beginPath();
        g.arc(bx, by, 0.9, 0, TAU);
        g.fill();
      }
      // a steel sting, inside the thruster
      poly([[1.2, 15], [4.4, 15], [3.8, 25], [2.4, 30]]);
      const sting = g.createLinearGradient(0, 15, 0, 30);
      sting.addColorStop(0, '#6f7890');
      sting.addColorStop(1, '#eef2f8');
      g.fillStyle = sting;
      g.fill();
      outline(1.8);
      g.restore();
    }
  }
  else if (a.style === 'firefly') wings(2, 16, 'rgba(235,255,225,0.88)', 'insect', 'rgba(160,220,150,0.8)');
  else if (a.style === 'valkyrie') {
    // An accent line set into the metal: a sliver in the skin's colour that tapers to a point at
    // both ends, shaded along its lower edge.
    const inlay = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      const d = Math.hypot(x1 - x0, y1 - y0);
      const nx = (-(y1 - y0) / d) * w;
      const ny = ((x1 - x0) / d) * w;
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      const sliver = (k: number, drop: number) => {
        g.beginPath();
        g.moveTo(x0, y0 + drop);
        g.quadraticCurveTo(mx - nx * k, my - ny * k + drop, x1, y1 + drop);
        g.quadraticCurveTo(mx + nx * k, my + ny * k + drop, x0, y0 + drop);
        g.closePath();
      };
      sliver(1.5, 0.4);
      g.fillStyle = hexAlpha(a.dark, 0.55);
      g.fill();
      sliver(1.5, 0);
      g.fillStyle = a.body;
      g.fill();
      sliver(0.5, -0.15);
      g.fillStyle = hexAlpha(a.light, 0.7);
      g.fill();
    };
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      // two steel tail panels fanned out under the wing. Each: its turn, its length, and the two
      // ends and the width of its line of the skin's colour, which lies in the part that shows.
      for (const [rot, len, x0, y0, x1, y1, w] of VALKYRIE_TAIL) {
        g.save();
        g.rotate(rot);
        poly([[10, 0], [14 + len * 0.3, -5], [12 + len, -1], [14 + len * 0.4, 4.2]]);
        const steel = g.createLinearGradient(10, 0, 12 + len, 0);
        steel.addColorStop(0, '#ffffff');
        steel.addColorStop(0.6, '#d3daea');
        steel.addColorStop(1, '#8f9bb8');
        g.fillStyle = steel;
        g.fill();
        outline(2.2);
        inlay(x0, y0, x1, y1, w);
        g.restore();
      }
      // swept blade wing
      g.beginPath();
      g.moveTo(12, -4);
      g.lineTo(42, -18);
      g.lineTo(35, -5);
      g.lineTo(44, 4);
      g.lineTo(14, 10);
      g.closePath();
      const bw = g.createLinearGradient(12, -18, 44, 10);
      bw.addColorStop(0, a.accent);
      bw.addColorStop(1, '#9aa6c0');
      g.fillStyle = bw;
      g.fill();
      outline(2.5);
      // an accent line along the upper blade and a short one by the lower tip, both clear of the
      // shield and of the wing's edges
      inlay(19.5, -4.35, 34.5, -11.35, 0.85);
      inlay(36.6, 1.95, 39.6, 2.45, 0.6);
      // a round shield carried on the wing: steel face, a ring of the skin's colour, a gold boss
      const [sx, sy, sr] = VALKYRIE_SHIELD;
      g.beginPath();
      g.arc(sx, sy, sr, 0, TAU);
      const face = g.createLinearGradient(sx - sr, sy - sr, sx + sr, sy + sr);
      face.addColorStop(0, '#ffffff');
      face.addColorStop(0.6, '#d3daea');
      face.addColorStop(1, '#8f9bb8');
      g.fillStyle = face;
      g.fill();
      outline(2.4);
      g.beginPath();
      g.arc(sx, sy, sr * 0.7, 0, TAU);
      g.strokeStyle = a.body;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = 'rgba(29,20,51,0.5)';
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(sx + Math.cos((i / 4) * TAU) * sr * 0.7, sy + Math.sin((i / 4) * TAU) * sr * 0.7, 0.85, 0, TAU);
        g.fill();
      }
      g.beginPath();
      g.arc(sx, sy, sr * 0.32, 0, TAU);
      const boss = g.createRadialGradient(sx - 1, sy - 1, 0.3, sx, sy, sr * 0.32);
      boss.addColorStop(0, '#fff3c0');
      boss.addColorStop(0.6, '#ffc93c');
      boss.addColorStop(1, '#c98a12');
      g.fillStyle = boss;
      g.fill();
      outline(1.5);
      g.strokeStyle = gloss(0.7);
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(sx, sy, sr - 1.6, Math.PI * 1.1, Math.PI * 1.45);
      g.stroke();
      g.restore();
    }
  } else if (a.style === 'warden') {
    // no side parts: its halo is drawn behind everything
  } else {
    for (const side of [-1, 1]) dronePod(g, side, a);
    mouths = [[-22, 13.5], [22, 13.5]];
    if (a.style === 'sentinel') {
      // a gold band on each pod, and a small gold hourglass in the middle of the plain part above it
      for (const side of [-1, 1]) {
        g.fillStyle = a.accent;
        g.fillRect(side * 22 - 4.4, 2.6, 8.8, 1.3);
        sentinelMark(g, side * 22, -1.3);
      }
    }
  }

  if (a.style === 'firefly') {
    // the glowing tail lantern, tucked behind the nozzles and body
    const lg = g.createRadialGradient(0, 18, 0, 0, 18, 11);
    lg.addColorStop(0, 'rgba(255,243,107,0.7)');
    lg.addColorStop(1, 'rgba(255,243,107,0)');
    g.fillStyle = lg;
    g.fillRect(-11, 7, 22, 22);
    g.beginPath();
    g.ellipse(0, 17.5, 4.4, 4.2, 0, 0, Math.PI * 2);
    const bulb = g.createRadialGradient(-1.4, 16.5, 0, 0, 17.5, 4.4);
    bulb.addColorStop(0, '#ffffff');
    bulb.addColorStop(0.5, '#fff36b');
    bulb.addColorStop(1, '#d9c21a');
    g.fillStyle = bulb;
    g.fill();
    outline(1.8);
  }
  // thruster nozzles under the body, where the flames come out
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(side * 8 - 3.2, 11);
    g.lineTo(side * 8 + 3.2, 11);
    g.lineTo(side * 8 + 3.8, 18);
    g.lineTo(side * 8 - 3.8, 18);
    g.closePath();
    g.fillStyle = metal(g, side * 8 - 4.4, side * 8 + 4.4, '#7e8898', '#2f3541');
    g.fill();
    outline(2);
    g.fillStyle = 'rgba(29,20,51,0.5)';
    g.fillRect(side * 8 - 3.2, 15.4, 6.4, 1);
  }

  // guns: one, or two for Twin Shot drones
  const dm = DRONE_SKINS.find((k) => k.id === skinId)?.method ?? 'single';
  const gunXs = dm === 'twin' ? [-6, 6] : dm === 'triple' ? [-8, 0, 8] : [0];
  if (a.style === 'seraph' && !live) seraphGems(g, 'back', mirror);
  if (dm === 'laser') {
    // a small Eon Laser emitter: ribbed housing, glowing coils, gold bands and a gold lens
    for (const side of [-1, 1]) {
      g.save();
      g.shadowColor = '#ffc93c';
      g.shadowBlur = 5;
      g.beginPath();
      g.roundRect(side * 8.2 - 2, -30, 4, 9, 2);
      g.fillStyle = '#ffd766';
      g.fill();
      g.restore();
      g.beginPath();
      g.roundRect(side * 8.2 - 2, -30, 4, 9, 2);
      outline(1.6);
    }
    g.beginPath();
    g.moveTo(-7, -14);
    g.lineTo(-7, -31);
    g.quadraticCurveTo(-7, -35.5, -5, -36);
    g.lineTo(5, -36);
    g.quadraticCurveTo(7, -35.5, 7, -31);
    g.lineTo(7, -14);
    g.closePath();
    g.fillStyle = metal(g, -7, 7, '#8a90ab', '#30344a');
    g.fill();
    outline(2.4);
    g.fillStyle = '#ffc93c';
    g.fillRect(-6, -29.5, 12, 2.4);
    g.fillRect(-6, -19.5, 12, 1.8);
    g.strokeStyle = 'rgba(29,20,51,0.5)';
    g.lineWidth = 0.9;
    for (const y of [-25, -23, -21.4]) {
      g.beginPath();
      g.moveTo(-5.2, y);
      g.lineTo(5.2, y);
      g.stroke();
    }
    g.save();
    g.shadowColor = '#ffc93c';
    g.shadowBlur = 8;
    g.beginPath();
    g.ellipse(0, -37, 6, 3, 0, 0, Math.PI * 2);
    const lens = g.createRadialGradient(-1.5, -37.8, 0.3, 0, -37, 6);
    lens.addColorStop(0, '#fffbe6');
    lens.addColorStop(0.6, '#ffd766');
    lens.addColorStop(1, '#e29a16');
    g.fillStyle = lens;
    g.fill();
    g.restore();
    g.beginPath();
    g.ellipse(0, -37, 6, 3, 0, 0, Math.PI * 2);
    outline(2);
  } else {
    if (gunXs.length > 1) {
      // a mount plate joins the blasters to the body
      const span = gunXs[gunXs.length - 1] + 5.4;
      g.beginPath();
      g.roundRect(-span, -17.5, span * 2, 7, 2.6);
      g.fillStyle = metal(g, -span, span, '#7e8898', '#3b4350');
      g.fill();
      outline(2.2);
    }
    for (const gx of gunXs) droneBlaster(g, gx, a.accent === '#3a3150' ? a.body : a.accent, gunXs.length > 2);
    if (gunXs.length > 1) {
      g.fillStyle = 'rgba(29,20,51,0.6)';
      for (const side of [-1, 1]) {
        g.beginPath();
        g.arc(side * (gunXs[gunXs.length - 1] + 2.6), -12.6, 0.8, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // body: kept as its own shape so the outline below traces the body, not the last detail drawn
  const body = new Path2D();
  const gem = wardenGem;
  const trace = (path: Path2D, pts: Pt[]) => {
    pts.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
  };
  if (a.style === 'can') body.roundRect(-12.5, -17, 25, 31, 6);
  else if (a.style === 'warden') roundPoly(body, gem(16.5), 2.4);
  else if (a.style === 'scrap') trace(body, [[-12, -16], [9, -17], [15, -10], [14, 10], [9, 13.4], [-11, 13], [-16, 6], [-15, -9]]);
  else if (a.style === 'rotor') body.ellipse(0, 0, 11, 16, 0, 0, TAU);
  else if (a.style === 'hornet') trace(body, [[0, -20], [13, -12], [16, -2], [14, 10], [6, 17], [-6, 17], [-14, 10], [-16, -2], [-13, -12]]);
  else if (a.style === 'sleek' || a.style === 'valkyrie') {
    body.moveTo(0, -20);
    body.quadraticCurveTo(17, -8, 14, 14);
    body.quadraticCurveTo(0, 20, -14, 14);
    body.quadraticCurveTo(-17, -8, 0, -20);
  } else body.arc(0, 0, 16, 0, Math.PI * 2);
  const bg = g.createRadialGradient(-5, -6, 2, 0, 0, 18);
  bg.addColorStop(0, a.light);
  bg.addColorStop(0.6, a.body);
  bg.addColorStop(1, a.dark);
  g.fillStyle = bg;
  g.fill(body);
  g.save();
  g.clip(body);
  if (a.style === 'hornet') {
    // a dark belly below the sensor, set with lit honeycomb cells
    g.fillStyle = a.accent;
    g.fillRect(-20, HIVE.top, 40, 20);
    // seams running in from the shoulders
    g.strokeStyle = 'rgba(29,20,51,0.34)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-13, -12);
    g.lineTo(-8.4, -8);
    g.moveTo(13, -12);
    g.lineTo(8.4, -8);
    g.stroke();
  } else if (a.style === 'sentinel') {
    // armour plates: seams fanning out from the sensor and a seam round it, gold studs where
    // they meet, a gold band, and a paler plate on top
    g.strokeStyle = 'rgba(160,156,230,0.5)';
    g.lineWidth = 1;
    for (const k of [0.25, 0.75, 1.25, 1.75]) {
      const t = k * Math.PI;
      g.beginPath();
      g.moveTo(Math.cos(t) * 9.6, -3 + Math.sin(t) * 7.4);
      g.lineTo(Math.cos(t) * 18, -3 + Math.sin(t) * 18);
      g.stroke();
    }
    g.beginPath();
    g.ellipse(0, -3, 12.4, 10.2, 0, 0, TAU);
    g.stroke();
    g.fillStyle = a.accent;
    g.fillRect(-20, 9.4, 40, 2.4);
    g.fillStyle = gloss(0.35);
    g.fillRect(-20, 9.4, 40, 0.8);
    g.fillStyle = '#ffe08a';
    for (const [bx, by] of [[-8.8, -10.2], [8.8, -10.2], [-8.8, 4.2], [8.8, 4.2]]) {
      g.beginPath();
      g.arc(bx, by, 1.1, 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.1)';
    g.beginPath();
    g.moveTo(0, -3);
    g.arc(0, -3, 18, Math.PI * 1.25, Math.PI * 1.75);
    g.closePath();
    g.fill();
  } else if (a.style === 'scrap') {
    // two plates that came off other machines, welded on, and a spot of rust
    const plate = (col: string, pts: Pt[]) => {
      const pl = new Path2D();
      trace(pl, pts);
      g.fillStyle = col;
      g.fill(pl);
    };
    plate('#7f9aa0', [[2, 3], [20, 1], [20, 20], [5, 20]]);
    plate('#b5633a', [[-20, -20], [-2, -20], [-6, -9], [-20, -5]]);
    g.strokeStyle = 'rgba(29,20,51,0.34)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(20, 1);
    g.lineTo(2, 3);
    g.lineTo(5, 20);
    g.moveTo(-2, -20);
    g.lineTo(-6, -9);
    g.lineTo(-20, -5);
    g.stroke();
    g.fillStyle = 'rgba(29,20,51,0.5)';
    for (const [bx, by] of [[5, 2.2], [9, 1.8], [13, 1.4], [2.8, 7], [3.5, 11], [-5.5, -11], [-9, -9.6], [-13, -8]]) {
      g.beginPath();
      g.arc(bx, by, 0.9, 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(201,106,26,0.55)';
    g.beginPath();
    g.arc(-8, 9, 3.6, 0, TAU);
    g.fill();
  } else if (a.style === 'can') {
    // a printed label, pressed ribs at both ends and a streak of shine down the side
    g.fillStyle = a.accent;
    g.fillRect(-20, -10, 40, 16);
    g.fillStyle = gloss(0.4);
    g.fillRect(-20, -10, 40, 1.4);
    g.fillStyle = '#1d6f86';
    g.fillRect(-20, 4.4, 40, 1.6);
    g.strokeStyle = 'rgba(29,20,51,0.34)';
    g.lineWidth = 1;
    for (const y of [-14.6, -12.4, 8.2, 10.2, 12.2]) {
      g.beginPath();
      g.moveTo(-13, y);
      g.lineTo(13, y);
      g.stroke();
    }
    g.fillStyle = gloss(0.5);
    g.fillRect(-9.6, -17, 2.4, 34);
    g.fillStyle = gloss(0.25);
    g.fillRect(-6.2, -17, 1, 34);
  } else if (a.style === 'rotor') {
    g.fillStyle = a.accent;
    for (const y of [6, 11]) g.fillRect(-20, y, 40, 2.6);
  } else if (a.style === 'firefly') {
    g.fillStyle = a.accent;
    for (const y of [5, 11]) g.fillRect(-20, y, 40, 2.5);
  } else if (a.style === 'valkyrie') {
    g.strokeStyle = a.accent;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-9, 12);
    g.lineTo(0, 5);
    g.lineTo(9, 12);
    g.stroke();
  } else if (a.style === 'warden') {
    // a cut gem: a pale flat top, facets running out to each corner, shade on the lower ones
    const top = new Path2D();
    trace(top, gem(WARDEN_TOP));
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fill(top);
    g.strokeStyle = 'rgba(107,90,214,0.65)';
    g.lineWidth = 1;
    g.stroke(top);
    const inner = gem(WARDEN_TOP);
    gem(16.5).forEach(([x, y], i) => {
      g.beginPath();
      g.moveTo(inner[i][0], inner[i][1]);
      g.lineTo(x, y);
      g.stroke();
    });
    g.fillStyle = 'rgba(107,90,214,0.28)';
    g.fillRect(-20, 5, 40, 14);
  } else if (a.style === 'wraith') {
    const r = rng(7);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.beginPath();
      g.arc((r() - 0.5) * 28, (r() - 0.5) * 28, 0.6 + r(), 0, Math.PI * 2);
      g.fill();
    }
  } else if (a.style === 'seraph') {
    // a band that curves round under the sensor, a little outside the seam there
    for (const [r, w, col] of [[14, 2.6, a.accent], [13.2, 0.8, gloss(0.4)]] as [number, number, string][]) {
      g.beginPath();
      g.arc(0, -3, r, Math.PI * 0.24, Math.PI * 0.76);
      g.strokeStyle = col;
      g.lineWidth = w;
      g.stroke();
    }
  } else {
    g.fillStyle = a.accent;
    g.fillRect(-20, 8, 40, 3);
    g.fillStyle = gloss(0.35);
    g.fillRect(-20, 8, 40, 0.9);
  }
  // hull plating: a seam around the sensor, a vent, bolts, then light from the upper left
  // and shade underneath
  if (!['warden', 'wraith', 'scrap', 'can', 'hornet', 'sentinel'].includes(a.style)) {
    g.strokeStyle = 'rgba(29,20,51,0.3)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(0, -3, 11.2, Math.PI * 0.08, Math.PI * 0.92);
    g.moveTo(-11.1, -1.6);
    g.lineTo(-15.5, -0.6);
    g.moveTo(11.1, -1.6);
    g.lineTo(15.5, -0.6);
    g.stroke();
    g.lineWidth = 1.1;
    // a vent on each shoulder
    for (const side of [-1, 1]) {
      for (const y of [-11.5, -9.4]) {
        g.beginPath();
        g.moveTo(side * 7.2, y);
        g.lineTo(side * (11 - (y + 11.5) * 0.5), y);
        g.stroke();
      }
    }
    g.fillStyle = 'rgba(29,20,51,0.42)';
    for (const [bx, by] of [[-12, 4.6], [12, 4.6], [0, -13.4]] as [number, number][]) {
      g.beginPath();
      g.arc(bx, by, 0.85, 0, Math.PI * 2);
      g.fill();
    }
  }
  const shade = g.createLinearGradient(0, 4, 0, 19);
  shade.addColorStop(0, 'rgba(29,20,51,0)');
  shade.addColorStop(1, 'rgba(29,20,51,0.34)');
  g.fillStyle = shade;
  g.fillRect(-20, 4, 40, 18);
  if (a.style === 'hornet') {
    // the lit cells, over the shade so they stay bright
    for (const [cx, cy] of HIVE.cells) {
      const cell = () => {
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const t = Math.PI / 6 + (i / 6) * TAU;
          const px = cx + Math.cos(t) * HIVE.r;
          const py = cy + Math.sin(t) * HIVE.r;
          if (i) g.lineTo(px, py);
          else g.moveTo(px, py);
        }
        g.closePath();
      };
      g.save();
      g.shadowColor = '#ffc93c';
      g.shadowBlur = 4;
      cell();
      g.fillStyle = '#ffd766';
      g.fill();
      g.restore();
      cell();
      g.strokeStyle = 'rgba(29,20,51,0.7)';
      g.lineWidth = 0.8;
      g.stroke();
    }
  }
  g.strokeStyle = gloss(0.6);
  g.lineWidth = 1.6;
  g.beginPath();
  if (a.style === 'scrap') {
    g.moveTo(-12.6, 3);
    g.lineTo(-11.8, -6.5);
  } else if (a.style === 'hornet') {
    g.moveTo(-10.6, -10.8);
    g.lineTo(-2, -16.2);
  } else if (a.style === 'rotor') g.arc(0, 0, 9.2, Math.PI * 1.08, Math.PI * 1.42);
  else if (a.style !== 'can' && a.style !== 'warden') g.arc(0, 0, 13.2, Math.PI * 1.08, Math.PI * 1.42);
  g.stroke();
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke(body);

  // sensor: a metal bezel, a dark socket and a glowing lens, in the middle of the Warden's gem
  g.save();
  if (a.style === 'warden') g.translate(0, 3);
  g.beginPath();
  g.ellipse(0, -3, 8.6, 6.5, 0, 0, Math.PI * 2);
  const bez = g.createLinearGradient(0, -9.5, 0, 3.5);
  bez.addColorStop(0, '#f1f4f8');
  bez.addColorStop(0.5, '#8a94a4');
  bez.addColorStop(1, '#4d5766');
  g.fillStyle = bez;
  g.fill();
  outline(1.6);
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(0, -3, 6.6, 4.7, 0, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.shadowColor = a.eye;
  g.shadowBlur = 6;
  g.beginPath();
  g.ellipse(0, -3, 4.6, 3.1, 0, 0, Math.PI * 2);
  const iris = g.createRadialGradient(-1, -3.8, 0.3, 0, -3, 4.8);
  iris.addColorStop(0, '#ffffff');
  iris.addColorStop(0.35, a.eye);
  iris.addColorStop(1, a.eye);
  g.fillStyle = iris;
  g.fill();
  g.restore();
  g.fillStyle = 'rgba(29,20,51,0.28)';
  g.beginPath();
  g.ellipse(0.6, -2.2, 2, 1.4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.arc(-1.7, -4.1, 1.1, 0, Math.PI * 2);
  g.arc(1.9, -2, 0.5, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // the near half of the Sentinel's orbit ring passes in front of the body
  if (a.style === 'sentinel' && !live) orbitRing(g, 'front', mirror);
  if (a.style === 'seraph' && !live) seraphGems(g, 'front', mirror);
  const exhausts = mouths.map(([x, y]): [number, number] => [x * scale, y * scale]);
  return { canvas: c, w, h, noseY: (dm === 'laser' ? -38 : -30) * scale, barrels: gunXs.map((x) => x * scale), exhausts };
}


// ---------------------------------------------------------------- weapon rarity stars
// Weapons show their rarity as a star badge: 1 grey star for Common, 2 blue for Rare,
// 3 purple for Epic, and 4 gold for Legendary, arranged like the ship (one big star with
// one above it and one at each lower corner).
function star(g: Ctx, x: number, y: number, r: number, light: string, mid: string, deep: string, glow: string | null) {
  const path = () => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r * 0.45 : r;
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.closePath();
  };
  g.save();
  if (glow) {
    g.shadowColor = glow;
    g.shadowBlur = r * 0.7;
  }
  path();
  const gr = g.createRadialGradient(x - r * 0.25, y - r * 0.35, r * 0.05, x, y, r);
  gr.addColorStop(0, light);
  gr.addColorStop(0.55, mid);
  gr.addColorStop(1, deep);
  g.fillStyle = gr;
  g.fill();
  g.restore();
  path();
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1.5, r * 0.16);
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.ellipse(x - r * 0.22, y - r * 0.3, r * 0.18, r * 0.1, -0.6, 0, Math.PI * 2);
  g.fill();
}

const STAR_COLORS: Record<string, [string, string, string, string | null]> = {
  common: ['#f4f6fa', '#b9c0d0', '#737b92', null],
  rare: ['#d6ecff', '#4aa8ff', '#1f6fc9', null],
  epic: ['#f0dcff', '#b36bff', '#7432c9', '#b36bff'],
  legendary: ['#fff6c9', '#ffc93c', '#d98a12', '#ffc93c'],
};

export function makeTierEmblem(rarity: 'common' | 'rare' | 'epic' | 'legendary', size: number, dpr: number): HTMLCanvasElement {
  const w = size * 1.6;
  const h = size;
  const { c, g } = offscreen(w, h, dpr);
  const [l, m, d, glow] = STAR_COLORS[rarity];
  const cx = w / 2;
  const cy = h / 2;
  const s = size;
  const draw = (x: number, y: number, r: number) => star(g, x, y, r, l, m, d, glow);
  // Spacing between stars follows the Epic badge: a clear gap between neighbouring points.
  if (rarity === 'common') draw(cx, cy + s * 0.02, s * 0.34);
  else if (rarity === 'rare') {
    draw(cx - s * 0.305, cy + s * 0.04, s * 0.28);
    draw(cx + s * 0.305, cy + s * 0.04, s * 0.28);
  } else if (rarity === 'epic') {
    draw(cx - s * 0.46, cy + s * 0.1, s * 0.24);
    draw(cx + s * 0.46, cy + s * 0.1, s * 0.24);
    draw(cx, cy - s * 0.04, s * 0.32);
  } else {
    // like the ship: one above, one at each lower corner, and a big one in the middle
    draw(cx, cy - s * 0.31, s * 0.15);
    draw(cx - s * 0.37, cy + s * 0.29, s * 0.15);
    draw(cx + s * 0.37, cy + s * 0.29, s * 0.15);
    draw(cx, cy + s * 0.12, s * 0.26);
  }
  return c;
}

// How strong the white reflections on ships and drones are: the streak down a hull or a thruster,
// the arcs on a shield and on a fan, the glint on the cockpit glass, the lit edge of a band.
// 1 draws each at its full strength, lower makes them all fainter together.
const GLOSS = 0.65;

// White at strength a, scaled by GLOSS.
function gloss(a: number) {
  return `rgba(255,255,255,${Math.round(a * GLOSS * 1000) / 1000})`;
}

function hexAlpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
