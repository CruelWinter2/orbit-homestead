// The look of each region of space (REGIONS in balance.ts, same order): the sky's colours,
// the nebula clouds that drift down it, the planets that pass, the colour of the twinkling stars
// and one landmark painted into the sky itself.
import type { MoteKind } from './motes';
import { makePlanet, offscreen, rng } from './sprites';

type Ctx = CanvasRenderingContext2D;
// base, shadow side, lit side, rings, ring colour
export type PlanetStyle = [string, string, string, boolean, string?];

export interface RegionArt {
  sky: [string, string, string];
  clouds: string[];
  planets: PlanetStyle[];
  twinkle: string;
  // paints the region's landmark onto the sky, w by h, with a seeded random source
  // a dark spot in the landmark (centre x and y as shares of the sky, radius as a share of its
  // width) where no twinkling stars are drawn
  hole?: [number, number, number];
  // small moving details drifting over the sky (see motes.ts)
  motes?: MoteKind;
  landmark?: (g: Ctx, w: number, h: number, r: () => number) => void;
  // the moving part of the landmark, drawn over the sky every frame at `t` seconds (or once,
  // at t = 0, into still pictures of the sky)
  live?: (g: Ctx, w: number, h: number, t: number) => void;
}

// The sun's rays in the Solaris Supercluster start inside the sun's face and reach out past it.
// They are spaced, sized and started unevenly, the whole crown turns slowly, each ray sways a
// little to and fro, and each grows and shrinks on its own slow beat, so the star radiates.
// alpha: brightness at the base (fading to nothing at the tip); from: where the rays start, as a
// share of the sun's radius [min, max]; swell: how far each ray's length swings (share of it);
// period: seconds for one beat [min, max]; width: half the angle of a ray at its base [min, max];
// turn: radians a second the crown turns; sway: how far (radians) each ray rocks.
const SUN_RAYS = {
  count: 15, alpha: 0.5, from: [0.3, 0.65] as [number, number], swell: 0.3, period: [2.5, 5.5] as [number, number],
  width: [0.035, 0.085] as [number, number], turn: 0.14, sway: 0.025,
};
const sunRays = (() => {
  const r = rng(4242);
  const between = (m: [number, number]) => m[0] + r() * (m[1] - m[0]);
  return Array.from({ length: SUN_RAYS.count }, (_, i) => ({
    a: (i / SUN_RAYS.count) * Math.PI * 2 + (r() - 0.5) * 0.32,
    len: 3.2 + r() * 4.3,
    from: between(SUN_RAYS.from),
    width: between(SUN_RAYS.width),
    speed: (Math.PI * 2) / between(SUN_RAYS.period),
    sway: (Math.PI * 2) / between([6, 13]),
    phase: r() * Math.PI * 2,
  }));
})();

function glow(g: Ctx, x: number, y: number, r: number, stops: [number, string][]) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

function specks(g: Ctx, w: number, h: number, r: () => number, n: number, col: string, size: number) {
  g.fillStyle = col;
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.arc(r() * w, r() * h, size * (0.4 + r()), 0, Math.PI * 2);
    g.fill();
  }
}

// A soft band of light across the sky, for auroras, nebula filaments and light streaks.
function ribbon(g: Ctx, w: number, y: number, amp: number, width: number, col: string, r: () => number) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = col;
  g.lineCap = 'round';
  for (const [lw, a] of [[width, 0.12], [width * 0.4, 0.2]] as [number, number][]) {
    g.globalAlpha = a;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(-w * 0.1, y);
    const k = r() * 2;
    g.bezierCurveTo(w * 0.3, y - amp * (1 + k * 0.3), w * 0.6, y + amp, w * 1.1, y - amp * 0.4);
    g.stroke();
  }
  g.restore();
}

export const REGION_ART: RegionArt[] = [
  // The Belt
  {
    sky: ['#2a1d5e', '#33307a', '#1f4f7d'],
    clouds: ['rgba(255,120,200,0.2)', 'rgba(120,220,255,0.18)', 'rgba(160,120,255,0.2)', 'rgba(255,190,120,0.15)'],
    planets: [
      ['#ff9f6b', '#d8604a', '#ffd1a8', true],
      ['#c7d3e8', '#8794b0', '#ffffff', false],
      ['#7ee8c9', '#2a9d8f', '#d8fff2', false],
      ['#c49bff', '#7b52c7', '#f0e0ff', true],
      ['#ffd166', '#e09a2a', '#fff3c4', false],
    ],
    twinkle: '#fff8e0',
  },
  // Ember Reach: a dim red giant fills one corner, embers hang in the dark
  {
    sky: ['#2b0e17', '#4a1520', '#5a2410'],
    clouds: ['rgba(255,90,40,0.22)', 'rgba(255,150,60,0.16)', 'rgba(200,40,60,0.2)', 'rgba(255,200,120,0.12)'],
    planets: [
      ['#ff6a3d', '#9c2a14', '#ffc08a', false],
      ['#3a2420', '#1a0f0c', '#ff8a3d', false],
      ['#d9763a', '#7a3418', '#ffd0a0', true, '#ff9a5a'],
      ['#a83a2c', '#4e1410', '#ff9b7a', false],
    ],
    motes: 'ember',
    twinkle: '#ffb070',
    landmark: (g, w, h, r) => {
      const x = w * 0.92, y = h * 0.1, R = w * 0.55;
      glow(g, x, y, R * 1.6, [[0, 'rgba(255,120,60,0.55)'], [0.35, 'rgba(220,60,40,0.28)'], [1, 'rgba(120,20,20,0)']]);
      glow(g, x, y, R * 0.6, [[0, 'rgba(255,190,120,0.65)'], [0.8, 'rgba(255,110,60,0.35)'], [1, 'rgba(255,80,40,0)']]);
      specks(g, w, h, r, 60, 'rgba(255,150,70,0.7)', 1.4);
    },
  },
  // Frostveil Expanse: a huge pale moon rises at the edge, snow glints everywhere
  {
    sky: ['#0d2340', '#1d4a74', '#5c93b8'],
    clouds: ['rgba(200,240,255,0.2)', 'rgba(140,200,255,0.18)', 'rgba(255,255,255,0.12)', 'rgba(170,190,255,0.16)'],
    planets: [
      ['#e8f6ff', '#8fb4d6', '#ffffff', false],
      ['#9fdcf2', '#3d7ea6', '#e8fbff', true, '#e8fbff'],
      ['#c2c8ff', '#6a72c0', '#f2f4ff', false],
      ['#7fc9d9', '#2f6f86', '#d6f6ff', false],
    ],
    motes: 'snow',
    twinkle: '#e8fbff',
    landmark: (g, w, h, r) => {
      const x = -w * 0.08, y = h * 0.62, R = w * 0.42;
      glow(g, x, y, R * 1.7, [[0.5, 'rgba(200,235,255,0.25)'], [1, 'rgba(200,235,255,0)']]);
      const mg = g.createRadialGradient(x + R * 0.35, y - R * 0.3, R * 0.1, x, y, R);
      mg.addColorStop(0, 'rgba(250,253,255,0.75)');
      mg.addColorStop(1, 'rgba(150,190,225,0.6)');
      g.fillStyle = mg;
      g.beginPath();
      g.arc(x, y, R, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(120,160,200,0.35)';
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.arc(x + r() * R * 0.8, y + (r() - 0.5) * R * 1.4, R * (0.05 + r() * 0.1), 0, Math.PI * 2);
        g.fill();
      }
      // snow: tiny four-point glints
      g.strokeStyle = 'rgba(240,250,255,0.75)';
      g.lineWidth = 1;
      for (let i = 0; i < 50; i++) {
        const sx = r() * w, sy = r() * h, s = 1.5 + r() * 2.5;
        g.beginPath();
        g.moveTo(sx - s, sy);
        g.lineTo(sx + s, sy);
        g.moveTo(sx, sy - s);
        g.lineTo(sx, sy + s);
        g.stroke();
      }
    },
  },
  // Verdant Drift: auroras ripple across the top
  {
    sky: ['#06261f', '#0d3b38', '#123a52'],
    clouds: ['rgba(90,255,170,0.18)', 'rgba(40,200,190,0.18)', 'rgba(180,255,120,0.12)', 'rgba(80,160,255,0.14)'],
    planets: [
      ['#6fcf6a', '#2c7a3a', '#d4ffc0', false],
      ['#3fb8a6', '#16615a', '#c6fff4', true, '#b8ffd8'],
      ['#a7d65a', '#5a8a24', '#f0ffc6', false],
      ['#2f9a6a', '#0f4a34', '#a6f5cc', false],
    ],
    motes: 'spore',
    twinkle: '#d8ffe0',
    landmark: (g, w, h, r) => {
      ribbon(g, w, h * 0.12, h * 0.06, w * 0.12, '#6dffb0', r);
      ribbon(g, w, h * 0.22, h * 0.05, w * 0.08, '#4fd8ff', r);
      ribbon(g, w, h * 0.3, h * 0.04, w * 0.05, '#b6ff7a', r);
    },
  },
  // Solaris Supercluster: a blazing star with rays, gold dust in the air
  {
    sky: ['#3a2406', '#5a3a10', '#2a3a6a'],
    clouds: ['rgba(255,210,90,0.22)', 'rgba(255,170,60,0.18)', 'rgba(255,240,170,0.14)', 'rgba(255,140,90,0.14)'],
    planets: [
      ['#ffd166', '#c28a1a', '#fff3c4', true, '#fff0b0'],
      ['#c9a26a', '#6e5228', '#f2dcb0', false],
      ['#e0b84a', '#8a6414', '#fff0b0', false],
      ['#b8865a', '#5e3a1a', '#f0caa0', true, '#ffd98a'],
    ],
    motes: 'dust',
    twinkle: '#fff0a0',
    landmark: (g, w, h, r) => {
      const x = w * 0.15, y = h * 0.08, R = w * 0.16;
      glow(g, x, y, R * 6, [[0, 'rgba(255,240,180,0.55)'], [0.25, 'rgba(255,200,90,0.25)'], [1, 'rgba(255,150,40,0)']]);
      glow(g, x, y, R, [[0, 'rgba(255,255,240,1)'], [0.7, 'rgba(255,230,150,0.95)'], [1, 'rgba(255,200,90,0)']]);
      specks(g, w, h, r, 70, 'rgba(255,215,120,0.6)', 1.1);
    },
    live: (g, w, h, t) => {
      const x = w * 0.15, y = h * 0.08, R = w * 0.16;
      g.save();
      g.globalCompositeOperation = 'lighter';
      // one gradient for every ray: bright at the sun, fading out towards the tips
      const far = R * 7.5;
      const fade = g.createRadialGradient(x, y, R * SUN_RAYS.from[0], x, y, far);
      fade.addColorStop(0, `rgba(255,245,200,${SUN_RAYS.alpha})`);
      fade.addColorStop(0.25, `rgba(255,220,130,${SUN_RAYS.alpha * 0.45})`);
      fade.addColorStop(1, 'rgba(255,190,90,0)');
      g.fillStyle = fade;
      g.beginPath();
      for (const ray of sunRays) {
        const len = R * ray.len * (1 + SUN_RAYS.swell * Math.sin(t * ray.speed + ray.phase));
        const a = ray.a + t * SUN_RAYS.turn + SUN_RAYS.sway * Math.sin(t * ray.sway + ray.phase * 1.7);
        const r0 = R * ray.from;
        g.moveTo(x + Math.cos(a - ray.width) * r0, y + Math.sin(a - ray.width) * r0);
        g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        g.lineTo(x + Math.cos(a + ray.width) * r0, y + Math.sin(a + ray.width) * r0);
        g.closePath();
      }
      g.fill();
      g.restore();
    },
  },
  // Void Rift: a black hole with a glowing accretion disc
  {
    sky: ['#05040f', '#120c26', '#1c0f2e'],
    clouds: ['rgba(140,80,255,0.16)', 'rgba(60,40,140,0.22)', 'rgba(255,120,200,0.1)', 'rgba(80,200,255,0.1)'],
    planets: [
      ['#3a3463', '#15122e', '#8a7cff', false],
      ['#5b4880', '#221838', '#c9a6ff', true, '#9b8cff'],
      ['#2e2b57', '#0d0c20', '#8ef0ff', false],
    ],
    motes: 'infall',
    twinkle: '#c9b8ff',
    hole: [0.7, 0.28, 0.12],
    landmark: (g, w, h) => {
      // An event horizon seen almost edge-on: a black shadow ringed by a thin, blazing photon
      // ring; the far side of the hot disc is bent by gravity into a halo hugging the shadow
      // above and below; the near side crosses in front as a thin bright band. The side
      // turning towards us (left) burns brighter.
      const x = w * 0.7, y = h * 0.28, R = w * 0.12;
      const tilt = -0.12;
      glow(g, x, y, R * 4.2, [[0.18, 'rgba(150,90,255,0.32)'], [0.55, 'rgba(90,40,180,0.14)'], [1, 'rgba(40,10,80,0)']]);
      const hot = (a: number) => {
        const lg = g.createLinearGradient(x - R * 2.6, y, x + R * 2.6, y);
        lg.addColorStop(0, `rgba(255,250,235,${a})`);
        lg.addColorStop(0.45, `rgba(255,200,130,${a * 0.9})`);
        lg.addColorStop(1, `rgba(200,90,60,${a * 0.45})`);
        return lg;
      };
      // the disc's flat band, seen nearly edge-on, from angle a0 to a1
      const band = (a0: number, a1: number) => {
        for (const [ry, lw, a] of [[0.2, R * 0.34, 0.18], [0.14, R * 0.14, 0.55], [0.1, R * 0.05, 1]] as [number, number, number][]) {
          g.strokeStyle = hot(a);
          g.lineWidth = lw;
          g.beginPath();
          g.ellipse(x, y + R * 0.02, R * 2.5, R * ry, tilt, a0, a1);
          g.stroke();
        }
      };
      g.save();
      g.globalCompositeOperation = 'lighter';
      // the lensed far side of the disc: a soft glowing collar around the shadow
      for (const [rr, lw, a] of [[1.55, R * 0.9, 0.12], [1.35, R * 0.5, 0.22], [1.2, R * 0.22, 0.45]] as [number, number, number][]) {
        g.strokeStyle = hot(a);
        g.lineWidth = lw;
        g.beginPath();
        g.ellipse(x, y, R * rr, R * rr * 0.96, tilt, 0, Math.PI * 2);
        g.stroke();
      }
      // the far half of the disc's flat band, behind the shadow
      band(Math.PI, Math.PI * 2);
      g.restore();
      // the shadow
      const sh = g.createRadialGradient(x, y, R * 0.6, x, y, R * 1.04);
      sh.addColorStop(0, '#000000');
      sh.addColorStop(0.85, '#000000');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sh;
      g.beginPath();
      g.arc(x, y, R * 1.04, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.globalCompositeOperation = 'lighter';
      // the photon ring: razor thin, with a soft bloom
      for (const [lw, a] of [[R * 0.16, 0.25], [R * 0.06, 0.7], [Math.max(1.2, R * 0.022), 1]] as [number, number][]) {
        g.strokeStyle = hot(a);
        g.lineWidth = lw;
        g.beginPath();
        g.arc(x, y, R * 1.03, 0, Math.PI * 2);
        g.stroke();
      }
      // the near half of the band, crossing in front of the shadow
      band(0, Math.PI);
      g.restore();
    },
  },
  // Eon Core: a spiral galaxy turns behind everything
  {
    sky: ['#0b0820', '#1a1446', '#0f2a4a'],
    clouds: ['rgba(142,240,255,0.18)', 'rgba(255,201,60,0.14)', 'rgba(180,120,255,0.2)', 'rgba(255,255,255,0.08)'],
    planets: [
      ['#8ef0ff', '#2a8aa6', '#ffffff', true, '#ffd27a'],
      ['#ffc93c', '#b0781a', '#fff3c4', false],
      ['#b36bff', '#5a2aa0', '#f0e0ff', true, '#8ef0ff'],
    ],
    motes: 'glint',
    twinkle: '#bff6ff',
    landmark: (g, w, h, r) => {
      const x = w * 0.5, y = h * 0.3, R = w * 0.55;
      glow(g, x, y, R, [[0, 'rgba(255,240,200,0.5)'], [0.3, 'rgba(180,140,255,0.18)'], [1, 'rgba(80,60,180,0)']]);
      g.save();
      g.translate(x, y);
      g.scale(1, 0.55);
      g.rotate(-0.4);
      for (let arm = 0; arm < 2; arm++) {
        for (let i = 0; i < 160; i++) {
          const t = i / 160;
          const a = arm * Math.PI + t * Math.PI * 3.2;
          const d = R * 0.08 + t * R * 0.9;
          const px = Math.cos(a) * d + (r() - 0.5) * R * 0.08;
          const py = Math.sin(a) * d + (r() - 0.5) * R * 0.08;
          g.fillStyle = t < 0.3 ? 'rgba(255,240,190,0.7)' : r() < 0.5 ? 'rgba(142,240,255,0.55)' : 'rgba(200,170,255,0.5)';
          g.beginPath();
          g.arc(px, py, (1 - t) * 2.4 + 0.6, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.restore();
      glow(g, x, y, R * 0.12, [[0, 'rgba(255,255,240,0.95)'], [1, 'rgba(255,220,150,0)']]);
    },
  },
];

export function regionArt(i: number): RegionArt {
  return REGION_ART[i] ?? REGION_ART[0];
}

// The sky for a region: its gradient and landmark, painted once.
// The region's sky and landmark. `still` adds the landmark's moving part as it is at rest, for
// pictures that never move; the game's sky leaves it out and draws it live (drawLive).
export function paintRegionSky(g: Ctx, w: number, h: number, i: number, still = true) {
  const art = regionArt(i);
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, art.sky[0]);
  sky.addColorStop(0.5, art.sky[1]);
  sky.addColorStop(1, art.sky[2]);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  if (art.landmark) {
    g.save();
    art.landmark(g, w, h, rng(1000 + i * 77));
    g.restore();
  }
  if (still) drawLive(g, w, h, i, 0);
}

// The landmark's moving part at `t` seconds, for regions that have one.
export function drawLive(g: Ctx, w: number, h: number, i: number, t: number) {
  const live = regionArt(i).live;
  if (!live) return;
  g.save();
  live(g, w, h, t);
  g.restore();
}

// A small picture of a region for the Regions list: its sky and landmark, a couple of its nebula
// clouds, twinkling stars and one of its planets.
export function regionPreview(i: number, w: number, h: number, dpr: number): HTMLCanvasElement {
  const { c, g } = offscreen(w, h, dpr);
  const art = regionArt(i);
  // landmarks are laid out for a phone-shaped sky, so paint a tall one and show its top
  const tall = offscreen(w, w * 1.6, dpr);
  paintRegionSky(tall.g, w, w * 1.6, i);
  g.drawImage(tall.c, 0, 0, w, w * 1.6);
  const r = rng(500 + i * 31);
  for (let k = 0; k < 2; k++) {
    const x = w * (0.15 + r() * 0.5), y = h * (0.2 + r() * 0.6), R = h * (0.35 + r() * 0.2);
    const cg = g.createRadialGradient(x, y, 0, x, y, R);
    cg.addColorStop(0, art.clouds[k]);
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = cg;
    g.fillRect(x - R, y - R, R * 2, R * 2);
  }
  g.fillStyle = art.twinkle;
  for (let k = 0; k < 26; k++) {
    g.globalAlpha = 0.35 + r() * 0.6;
    g.beginPath();
    g.arc(r() * w, r() * h, 0.4 + r() * 0.8, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  // two bright four-point stars
  g.strokeStyle = art.twinkle;
  g.lineWidth = 1;
  for (let k = 0; k < 2; k++) {
    const x = w * (0.08 + r() * 0.5), y = h * (0.12 + r() * 0.4), s = 2.5 + r() * 1.5;
    g.beginPath();
    g.moveTo(x - s, y);
    g.lineTo(x + s, y);
    g.moveTo(x, y - s);
    g.lineTo(x, y + s);
    g.stroke();
  }
  const p = makePlanet(h * 0.2, regionArt(i).planets[0], dpr);
  // the planet keeps clear of a black hole on the right
  const px = art.hole ? w * 0.18 : w * 0.78;
  g.drawImage(p.canvas, px - p.size / 2, h * 0.62 - p.size / 2, p.size, p.size);
  return c;
}
