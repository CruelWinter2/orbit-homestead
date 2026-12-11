import { cachedCanvas } from './canvasCache';
// The look of each region of space (REGIONS in balance.ts, same order): the sky's colours,
// the nebula clouds that drift down it, the planets that pass, the colour of the twinkling stars
// and one landmark painted into the sky itself.
import type { MoteKind } from './motes';
import { freeCanvas, makePlanet, offscreen, rng } from './sprites';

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
  // `t` stops in Eco Mode; `spin` keeps going there, for slow turns that should never stop
  live?: (g: Ctx, w: number, h: number, t: number, spin: number) => void;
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

// Bands of light drawn live so they ripple and carry light: where each runs (shares of the sky:
// height, ripple size, thickness), its colour, and its bend (set from the region's random numbers
// when the sky is painted). A flow sets how fast they ripple (radians a second), how far they sway
// (share of the ripple size) and how fast the light travels along them (skies a second).
type LiveRibbon = { y: number; amp: number; width: number; col: string; k: number[] };
type RibbonFlow = { ripple: number; sway: number; light: number };
// the Eon Core's three filaments
const EON_RIBBONS: LiveRibbon[] = [
  { y: 0.12, amp: 0.05, width: 0.12, col: '#8ef0ff', k: [0, 0] },
  { y: 0.55, amp: 0.08, width: 0.16, col: '#c49bff', k: [0, 0] },
  { y: 0.78, amp: 0.06, width: 0.1, col: '#ffd27a', k: [0, 0] },
];
const RIBBON_FLOW: RibbonFlow = { ripple: 0.3, sway: 0.45, light: 0.035 };
// Verdant Drift's auroras: they sway further and quicker than the Eon Core's filaments
const VERDANT_RIBBONS: LiveRibbon[] = [
  { y: 0.12, amp: 0.06, width: 0.12, col: '#6dffb0', k: [0, 0] },
  { y: 0.22, amp: 0.05, width: 0.08, col: '#4fd8ff', k: [0, 0] },
  { y: 0.3, amp: 0.04, width: 0.05, col: '#b6ff7a', k: [0, 0] },
];
const AURORA_FLOW: RibbonFlow = { ripple: 0.55, sway: 0.7, light: 0.05 };

function flowingRibbon(g: Ctx, w: number, h: number, rb: LiveRibbon, i: number, t: number, flow: RibbonFlow) {
  const y = h * rb.y, amp = h * rb.amp, ph = i * 2.1;
  const sway = (f: number, o: number) => amp * flow.sway * Math.sin(t * flow.ripple * f + ph + o);
  // a soft band of brighter light sweeping along it, left to right
  const at = (((t * flow.light + i * 0.45) % 1.6) + 1.6) % 1.6 - 0.3;
  const lg = g.createLinearGradient(-w * 0.1, 0, w * 1.1, 0);
  lg.addColorStop(0, 'rgba(255,255,255,0)');
  for (const [o, a] of [[-0.18, 0], [0, 1], [0.18, 0]] as [number, number][]) {
    const pos = at + o;
    if (pos > 0 && pos < 1) lg.addColorStop(pos, `rgba(255,255,255,${a})`);
  }
  lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (const [pass, lw, a] of [[0, w * rb.width, 0.12], [1, w * rb.width * 0.4, 0.2]] as [number, number, number][]) {
    const k = rb.k[pass];
    g.beginPath();
    g.moveTo(-w * 0.1, y + sway(0.7, 0));
    g.bezierCurveTo(w * 0.3, y - amp * (1 + k * 0.3) + sway(1, 1), w * 0.6, y + amp + sway(1.3, 2.4), w * 1.1, y - amp * 0.4 + sway(0.8, 4));
    g.strokeStyle = rb.col;
    g.globalAlpha = a;
    g.lineWidth = lw;
    g.stroke();
    // the travelling light rides the brighter inner line
    if (pass === 1) {
      g.strokeStyle = lg;
      g.globalAlpha = 0.16;
      g.stroke();
    }
  }
  g.restore();
}

// The Eon Core's bright stars with crossed spikes, gleaming live: each swells and fades on its own
// beat (FLARE.beat seconds, give or take), its spikes stretching as it brightens. Placed from the
// region's random numbers when the sky is painted.
const EON_FLARES: { x: number; y: number; s: number; col: string }[] = [];
const FLARE = { beat: 4.5 };

function gleamingFlares(g: Ctx, w: number, h: number, t: number) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  EON_FLARES.forEach((f, i) => {
    const x = f.x * w, y = f.y * h, s = f.s * w;
    const period = FLARE.beat * (0.75 + ((i * 0.37) % 0.5));
    const b = 0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + i * 1.9);
    const gleam = b * b; // sharper peaks: mostly calm, then a bright glint
    glow(g, x, y, s * (2 + 1.2 * gleam), [[0, `rgba(${f.col},${(0.35 + 0.5 * gleam).toFixed(3)})`], [1, `rgba(${f.col},0)`]]);
    const len = s * (2.4 + 1.6 * gleam);
    g.strokeStyle = `rgba(${f.col},${(0.4 + 0.5 * gleam).toFixed(3)})`;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x - len, y);
    g.lineTo(x + len, y);
    g.moveTo(x, y - len);
    g.lineTo(x, y + len);
    g.stroke();
  });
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
      mg.addColorStop(0, '#eef6fd');
      mg.addColorStop(1, '#7b9fc2');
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
    // the auroras are drawn live (flowingRibbon); their bends come from here
    landmark: (_g, _w, _h, r) => {
      for (const rb of VERDANT_RIBBONS) rb.k = [r() * 2, r() * 2];
    },
    live: (g, w, h, t) => {
      for (let i = 0; i < VERDANT_RIBBONS.length; i++) flowingRibbon(g, w, h, VERDANT_RIBBONS[i], i, t, AURORA_FLOW);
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
  // Eon Core, the last region: a grand spiral galaxy turning behind everything (its arms and its
  // brighter core at their own speeds, see GALAXY), under prismatic light beams from its heart,
  // layered nebulae, a web of faint filaments, distant galaxies and a dense, many-coloured field
  // of stars.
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
      const { x: gx, y: gy } = galaxyAt(w, h);
      // layered nebula washes: teal high on the left, magenta on the right, gold low down
      glow(g, w * 0.12, h * 0.18, w * 0.75, [[0, 'rgba(60,200,220,0.2)'], [0.6, 'rgba(40,120,180,0.07)'], [1, 'rgba(20,40,90,0)']]);
      glow(g, w * 0.95, h * 0.42, w * 0.7, [[0, 'rgba(220,80,200,0.18)'], [0.6, 'rgba(120,40,160,0.07)'], [1, 'rgba(60,20,90,0)']]);
      glow(g, w * 0.3, h * 0.82, w * 0.8, [[0, 'rgba(255,190,90,0.12)'], [0.6, 'rgba(200,110,60,0.05)'], [1, 'rgba(80,40,40,0)']]);
      glow(g, gx, gy, w * 0.95, [[0, 'rgba(255,240,200,0.32)'], [0.25, 'rgba(180,140,255,0.16)'], [1, 'rgba(80,60,180,0)']]);
      // a web of faint filaments, drawn live (flowingRibbon); their bends come from here
      for (const rb of EON_RIBBONS) rb.k = [r() * 2, r() * 2];
      // prismatic beams of light fanning out from the galaxy's heart
      g.save();
      g.globalCompositeOperation = 'lighter';
      const beams = ['142,240,255', '196,150,255', '255,214,130', '255,140,210'];
      for (let k = 0; k < 9; k++) {
        const a = -Math.PI * 0.05 + (k / 9) * Math.PI * 1.1 + (r() - 0.5) * 0.15;
        const len = h * (0.9 + r() * 0.5);
        const wd = 0.025 + r() * 0.04;
        const col = beams[k % beams.length];
        const lg = g.createLinearGradient(gx, gy, gx + Math.cos(a) * len, gy + Math.sin(a) * len);
        lg.addColorStop(0, `rgba(${col},0.09)`);
        lg.addColorStop(0.4, `rgba(${col},0.03)`);
        lg.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = lg;
        g.beginPath();
        g.moveTo(gx, gy);
        g.lineTo(gx + Math.cos(a - wd) * len, gy + Math.sin(a - wd) * len);
        g.lineTo(gx + Math.cos(a + wd) * len, gy + Math.sin(a + wd) * len);
        g.closePath();
        g.fill();
      }
      g.restore();
      // distant galaxies: small tilted spirals and smudges scattered over the sky
      for (let k = 0; k < 7; k++) {
        const x = w * (0.05 + r() * 0.9), y = h * (0.05 + r() * 0.9);
        if (Math.hypot(x - gx, (y - gy) * 1.6) < w * 0.55) continue;
        miniGalaxy(g, x, y, w * (0.025 + r() * 0.035), r() * Math.PI, 0.3 + r() * 0.5, r);
      }
      // a dense field of stars in many colours, and a few bright ones with diffraction spikes
      const tints = ['255,255,255', '191,246,255', '255,230,180', '220,190,255', '255,190,220'];
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 420; k++) {
        g.fillStyle = `rgba(${tints[Math.floor(r() * tints.length)]},${(0.2 + r() * 0.6).toFixed(2)})`;
        g.beginPath();
        g.arc(r() * w, r() * h, 0.3 + r() * r() * 1.3, 0, Math.PI * 2);
        g.fill();
      }
      // the bright stars with spikes are drawn live (gleamingFlares); they are placed here
      EON_FLARES.length = 0;
      for (let k = 0; k < 9; k++) EON_FLARES.push({ x: r(), y: r(), s: 0.012 + r() * 0.014, col: tints[k % tints.length] });
      g.restore();
    },
    live: (g, w, h, t, spin) => {
      for (let i = 0; i < EON_RIBBONS.length; i++) flowingRibbon(g, w, h, EON_RIBBONS[i], i, t, RIBBON_FLOW);
      gleamingFlares(g, w, h, t);
      drawGalaxy(g, w, h, t, spin);
      drawSupernova(g, w, h, t);
    },
  },
];

// The Eon Core's galaxy, seen tilted: where its heart sits (shares of the sky), its radius (share
// of the sky's width), its tilt, and how fast (radians a second) the outer arms and the brighter
// inner core turn; the core turns faster, so the arms seem to wind. The core breathes on a
// `breathe`-second beat and a soft cross of light turns over it. `stars` sets how many stars make
// up the arms (painted once into a picture, then turned every frame).
const GALAXY = { x: 0.5, y: 0.3, r: 0.72, squash: 0.52, lean: -0.4, arms: 0.045, core: 0.09, breathe: 8, stars: 4200 };

const galaxyAt = (w: number, h: number) => ({ x: w * GALAXY.x, y: h * GALAXY.y, R: w * GALAXY.r });

// A small faraway spiral galaxy at (x, y), radius s, turned by a, flattened to `flat`.
function miniGalaxy(g: Ctx, x: number, y: number, s: number, a: number, flat: number, r: () => number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(1, flat);
  g.globalCompositeOperation = 'lighter';
  glow(g, 0, 0, s, [[0, 'rgba(255,240,210,0.45)'], [0.35, 'rgba(180,170,255,0.18)'], [1, 'rgba(120,100,220,0)']]);
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 26; i++) {
      const u = i / 26;
      const an = arm * Math.PI + u * Math.PI * 2.4;
      const d = s * (0.12 + u * 0.85);
      g.fillStyle = `rgba(200,230,255,${(0.5 * (1 - u)).toFixed(2)})`;
      g.beginPath();
      g.arc(Math.cos(an) * d + (r() - 0.5) * s * 0.1, Math.sin(an) * d + (r() - 0.5) * s * 0.1, Math.max(0.4, s * 0.05 * (1 - u)), 0, Math.PI * 2);
      g.fill();
    }
  }
  glow(g, 0, 0, s * 0.18, [[0, 'rgba(255,255,240,0.9)'], [1, 'rgba(255,230,180,0)']]);
  g.restore();
}

// The galaxy's two pictures, face-on: the arms (stars, dust lanes, pink star-forming knots,
// blue clusters and crystal sparkles) and the bright barred core. Made once per size.
let galaxyCache: { key: string; arms: HTMLCanvasElement; core: HTMLCanvasElement } | null = null;
function galaxyArt(R: number, scale: number) {
  const key = `${Math.round(R)}|${scale}`;
  if (galaxyCache?.key === key) return galaxyCache;
  const r = rng(9090);
  const S = R * 2;
  // the arms
  const A = offscreen(S, S, scale);
  const g = A.g;
  g.translate(R, R);
  glow(g, 0, 0, R, [[0, 'rgba(255,230,190,0.35)'], [0.3, 'rgba(170,140,255,0.16)'], [0.7, 'rgba(90,120,220,0.06)'], [1, 'rgba(60,60,160,0)']]);
  // a logarithmic spiral: arm k at turn u (0 at the core, 1 at the rim)
  const spiral = (arm: number, u: number, spread: number) => {
    const an = arm + u * Math.PI * 3.4;
    const d = R * (0.1 + u * 0.88);
    const jit = (r() - 0.5) * spread * R * (0.3 + u);
    return [Math.cos(an) * d + Math.cos(an + Math.PI / 2) * jit, Math.sin(an) * d + Math.sin(an + Math.PI / 2) * jit];
  };
  const arms = [0, Math.PI];
  const faint = [Math.PI / 2, Math.PI * 1.5];
  g.globalCompositeOperation = 'lighter';
  // soft arm glow first, then the stars
  for (const arm of arms) {
    for (let i = 0; i < 110; i++) {
      const u = i / 110;
      const [px, py] = spiral(arm, u, 0.05);
      const rad = R * (0.2 - u * 0.1);
      glow(g, px, py, rad, [[0, `rgba(${u < 0.3 ? '255,220,170' : u < 0.65 ? '150,200,255' : '190,160,255'},${(0.3 * (1 - u * 0.5)).toFixed(3)})`], [1, 'rgba(0,0,0,0)']]);
    }
  }
  for (let k = 0; k < GALAXY.stars; k++) {
    const main = r() < 0.78;
    const arm = main ? arms[k % 2] : faint[k % 2];
    const u = Math.pow(r(), 0.8);
    const [px, py] = spiral(arm, u, main ? 0.16 : 0.24);
    const col = u < 0.25 ? '255,236,190' : r() < 0.55 ? '160,225,255' : r() < 0.7 ? '205,175,255' : '255,255,255';
    g.fillStyle = `rgba(${col},${((main ? 0.9 : 0.5) * (1 - u * 0.4) * (0.45 + r() * 0.55)).toFixed(2)})`;
    g.beginPath();
    g.arc(px, py, Math.max(0.45, (1.6 - u * 0.8) * (0.5 + r() * 0.9)), 0, Math.PI * 2);
    g.fill();
  }
  // pink star-forming knots and hot blue clusters strung along the arms
  for (let k = 0; k < 70; k++) {
    const [px, py] = spiral(arms[k % 2], 0.2 + r() * 0.75, 0.1);
    const pink = k % 3 !== 0;
    glow(g, px, py, R * (0.016 + r() * 0.022), [[0, pink ? 'rgba(255,130,200,0.8)' : 'rgba(150,220,255,0.85)'], [1, 'rgba(0,0,0,0)']]);
  }
  // crystal sparkles: tiny four-pointed cyan stars where Eon Crystals form
  g.fillStyle = 'rgba(190,250,255,0.9)';
  for (let k = 0; k < 26; k++) {
    const [px, py] = spiral(arms[k % 2], 0.2 + r() * 0.7, 0.08);
    const s = R * (0.009 + r() * 0.009);
    g.beginPath();
    g.moveTo(px, py - s * 2);
    g.quadraticCurveTo(px, py, px + s * 2, py);
    g.quadraticCurveTo(px, py, px, py + s * 2);
    g.quadraticCurveTo(px, py, px - s * 2, py);
    g.quadraticCurveTo(px, py, px, py - s * 2);
    g.fill();
  }
  // dark dust lanes along the inner edge of each arm
  g.globalCompositeOperation = 'source-over';
  g.lineCap = 'round';
  for (const arm of arms) {
    for (const [lw, a] of [[R * 0.035, 0.22], [R * 0.014, 0.35]] as [number, number][]) {
      g.strokeStyle = `rgba(14,8,34,${a})`;
      g.lineWidth = lw;
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const u = 0.06 + (i / 60) * 0.6;
        const an = arm + u * Math.PI * 3.4 - 0.22;
        const d = R * (0.1 + u * 0.88);
        if (i) g.lineTo(Math.cos(an) * d, Math.sin(an) * d);
        else g.moveTo(Math.cos(an) * d, Math.sin(an) * d);
      }
      g.stroke();
    }
  }
  // the barred core: a golden bar through a bright bulge
  const CS = R * 0.7;
  const C = offscreen(CS, CS, scale);
  const c = C.g;
  c.translate(CS / 2, CS / 2);
  c.globalCompositeOperation = 'lighter';
  c.save();
  c.scale(1, 0.38);
  glow(c, 0, 0, CS * 0.48, [[0, 'rgba(255,225,160,0.6)'], [0.5, 'rgba(255,190,110,0.2)'], [1, 'rgba(255,160,80,0)']]);
  c.restore();
  glow(c, 0, 0, CS * 0.3, [[0, 'rgba(255,250,235,0.95)'], [0.35, 'rgba(255,225,170,0.55)'], [1, 'rgba(255,200,130,0)']]);
  for (let k = 0; k < 160; k++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 1.6) * CS * 0.42;
    c.fillStyle = `rgba(255,240,${190 + Math.floor(r() * 60)},${(0.3 + r() * 0.5).toFixed(2)})`;
    c.beginPath();
    c.arc(Math.cos(a) * d, Math.sin(a) * d * (0.4 + 0.6 * (1 - d / (CS * 0.42))), 0.4 + r() * 0.8, 0, Math.PI * 2);
    c.fill();
  }
  freeCanvas(galaxyCache?.arms);
  freeCanvas(galaxyCache?.core);
  galaxyCache = { key, arms: A.c, core: C.c };
  return galaxyCache;
}

// Now and then a far-off star goes supernova in the Eon Core sky: once in every `every` seconds,
// at a random moment in that stretch (never in the first `quiet` seconds of it) and a random spot
// clear of the galaxy's heart. It flares over `rise` of its `seconds`, throws off a glowing shell
// and leaves an afterglow that fades away. `size` is its largest reach, as a share of the sky's width.
const SUPERNOVA = { every: 900, quiet: 60, seconds: 9, rise: 0.05, size: 0.14 };
const hash = (n: number) => {
  const v = Math.sin(n * 91.7 + 3.1) * 43758.5453;
  return v - Math.floor(v);
};
function drawSupernova(g: Ctx, w: number, h: number, t: number) {
  const n = Math.floor(t / SUPERNOVA.every);
  const start = n * SUPERNOVA.every + SUPERNOVA.quiet + hash(n) * (SUPERNOVA.every - SUPERNOVA.quiet - SUPERNOVA.seconds);
  const k = (t - start) / SUPERNOVA.seconds;
  if (k < 0 || k >= 1) return;
  // somewhere out in the sky, away from the galaxy's heart
  const { x: gx, y: gy } = galaxyAt(w, h);
  let x = 0, y = 0;
  for (let i = 0; i < 6; i++) {
    x = w * (0.08 + hash(n * 7 + i + 1) * 0.84);
    y = h * (0.05 + hash(n * 13 + i + 2) * 0.4);
    if (Math.hypot(x - gx, y - gy) > w * 0.3) break;
  }
  const S = w * SUPERNOVA.size;
  const flash = k < SUPERNOVA.rise ? k / SUPERNOVA.rise : Math.exp(-(k - SUPERNOVA.rise) * 5);
  g.save();
  g.globalCompositeOperation = 'lighter';
  // the afterglow: a soft cloud that spreads and fades
  glow(g, x, y, S * (0.3 + 0.7 * k), [[0, `rgba(255,150,210,${(0.32 * (1 - k)).toFixed(3)})`], [0.6, `rgba(140,120,255,${(0.1 * (1 - k)).toFixed(3)})`], [1, 'rgba(80,60,200,0)']]);
  // the shell racing outwards, cyan at its edge, fading as it goes
  const ring = S * (0.08 + 0.92 * Math.pow(k, 0.6));
  for (const [lw, a] of [[S * 0.12, 0.18], [S * 0.035, 0.5]] as [number, number][]) {
    g.strokeStyle = `rgba(160,235,255,${(a * (1 - k) * Math.min(1, k * 12)).toFixed(3)})`;
    g.lineWidth = lw * (1 - k * 0.5);
    g.beginPath();
    g.arc(x, y, ring, 0, Math.PI * 2);
    g.stroke();
  }
  // the flare itself: a blinding core with long light spikes
  glow(g, x, y, S * (0.12 + 0.4 * flash), [[0, `rgba(255,255,250,${(0.25 + 0.75 * flash).toFixed(3)})`], [0.3, `rgba(255,230,200,${(0.45 * flash).toFixed(3)})`], [1, 'rgba(255,200,180,0)']]);
  g.translate(x, y);
  for (const [a, len] of [[0, 1.6], [Math.PI / 2, 1.6], [Math.PI / 4, 0.8], [-Math.PI / 4, 0.8]]) {
    const L = S * len * (0.3 + 0.7 * flash);
    g.rotate(a);
    const lg = g.createLinearGradient(-L, 0, L, 0);
    lg.addColorStop(0, 'rgba(255,250,240,0)');
    lg.addColorStop(0.5, `rgba(255,250,240,${(0.15 + 0.6 * flash).toFixed(3)})`);
    lg.addColorStop(1, 'rgba(255,250,240,0)');
    g.fillStyle = lg;
    g.fillRect(-L, -S * 0.012, L * 2, S * 0.024);
    g.rotate(-a);
  }
  g.restore();
}

// The galaxy at `t` seconds: arms and core turning at their own speeds in the tilted disc (by
// `spin`, so the turn carries on in Eco Mode), the heart breathing, and a soft cross of light slowly turning over it.
function drawGalaxy(g: Ctx, w: number, h: number, t: number, spin: number) {
  const { x, y, R } = galaxyAt(w, h);
  const scale = Math.max(1, Math.min(3, g.getTransform().a));
  const art = galaxyArt(R, scale);
  g.save();
  g.translate(x, y);
  g.rotate(GALAXY.lean);
  g.scale(1, GALAXY.squash);
  g.save();
  g.rotate(spin * GALAXY.arms);
  g.drawImage(art.arms, -R, -R, R * 2, R * 2);
  g.restore();
  const CS = R * 0.7;
  g.rotate(spin * GALAXY.core);
  g.drawImage(art.core, -CS / 2, -CS / 2, CS, CS);
  g.restore();
  // the heart breathes, and a soft cross of light turns slowly over it
  const b = 0.5 + 0.5 * Math.sin((t / GALAXY.breathe) * Math.PI * 2);
  g.save();
  g.globalCompositeOperation = 'lighter';
  glow(g, x, y, R * (0.16 + 0.04 * b), [[0, `rgba(255,255,245,${(0.55 + 0.3 * b).toFixed(3)})`], [0.4, 'rgba(255,230,180,0.2)'], [1, 'rgba(255,210,150,0)']]);
  g.translate(x, y);
  g.rotate(t * 0.0375);
  for (let k = 0; k < 4; k++) {
    g.rotate(Math.PI / 4);
    const len = R * (k % 2 ? 0.28 : 0.42) * (0.85 + 0.15 * b);
    const lg = g.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0, 'rgba(255,240,210,0)');
    lg.addColorStop(0.5, `rgba(255,245,225,${(0.28 + 0.18 * b).toFixed(3)})`);
    lg.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = lg;
    g.fillRect(-len, -R * 0.006, len * 2, R * 0.012);
  }
  g.restore();
}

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
export function drawLive(g: Ctx, w: number, h: number, i: number, t: number, spin = t) {
  const live = regionArt(i).live;
  if (!live) return;
  g.save();
  live(g, w, h, t, spin);
  g.restore();
}

// A small picture of a region for the Regions list: its sky and landmark, a couple of its nebula
// clouds, twinkling stars and one of its planets.
export function regionPreview(i: number, w: number, h: number, dpr: number, warm = false): HTMLCanvasElement {
  return cachedCanvas(`region|${i}|${w}|${h}|${dpr}`, () => paintRegionPreview(i, w, h, dpr), warm);
}

function paintRegionPreview(i: number, w: number, h: number, dpr: number): HTMLCanvasElement {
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
  freeCanvas(p.canvas);
  freeCanvas(tall.c);
  return c;
}
