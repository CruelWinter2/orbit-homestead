// The look of each region of space (REGIONS in balance.ts, same order): the sky's colours,
// the nebula clouds that drift down it, the planets that pass, which kinds of rock drift by,
// the colour of the twinkling stars, and one landmark painted into the sky itself.
import { makePlanet, offscreen, rng } from './sprites';

type Ctx = CanvasRenderingContext2D;
// base, shadow side, lit side, rings, ring colour
export type PlanetStyle = [string, string, string, boolean, string?];

export interface RegionArt {
  sky: [string, string, string];
  clouds: string[];
  planets: PlanetStyle[];
  // asteroid kinds for the small drifting rocks (0 rocky, 1 icy, 2 metal, 3 crystal, 4 molten, 5 void)
  rocks: number[];
  twinkle: string;
  // paints the region's landmark onto the sky, w by h, with a seeded random source
  landmark?: (g: Ctx, w: number, h: number, r: () => number) => void;
}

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
    rocks: [0, 1, 2],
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
    rocks: [4, 0, 4],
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
    rocks: [1, 1, 2],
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
    rocks: [0, 0, 3],
    twinkle: '#d8ffe0',
    landmark: (g, w, h, r) => {
      ribbon(g, w, h * 0.12, h * 0.06, w * 0.12, '#6dffb0', r);
      ribbon(g, w, h * 0.22, h * 0.05, w * 0.08, '#4fd8ff', r);
      ribbon(g, w, h * 0.3, h * 0.04, w * 0.05, '#b6ff7a', r);
    },
  },
  // Coral Nebula: pink filaments and drifting bubbles
  {
    sky: ['#3a0f3a', '#5b1f5c', '#7a3a6e'],
    clouds: ['rgba(255,130,200,0.24)', 'rgba(255,190,210,0.18)', 'rgba(220,120,255,0.18)', 'rgba(255,160,120,0.14)'],
    planets: [
      ['#ffb3d1', '#c25b8a', '#fff0f6', true, '#ffd6ea'],
      ['#ff8fa3', '#a83a5a', '#ffe0e6', false],
      ['#e0a6ff', '#8a4ac2', '#f8e8ff', true, '#ffc6f0'],
      ['#ffc6a8', '#c27a5a', '#fff2e8', false],
    ],
    rocks: [3, 3, 1],
    twinkle: '#ffe0f0',
    landmark: (g, w, h, r) => {
      ribbon(g, w, h * 0.35, h * 0.12, w * 0.18, '#ff7ac6', r);
      ribbon(g, w, h * 0.7, h * 0.1, w * 0.12, '#ffb36b', r);
      g.strokeStyle = 'rgba(255,220,240,0.45)';
      g.lineWidth = 1.5;
      for (let i = 0; i < 18; i++) {
        const bx = r() * w, by = r() * h, br = 3 + r() * 9;
        g.beginPath();
        g.arc(bx, by, br, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.arc(bx - br * 0.35, by - br * 0.35, br * 0.25, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fill();
      }
    },
  },
  // Sunforge: a blazing star with rays, gold dust in the air
  {
    sky: ['#3a2406', '#5a3a10', '#2a3a6a'],
    clouds: ['rgba(255,210,90,0.22)', 'rgba(255,170,60,0.18)', 'rgba(255,240,170,0.14)', 'rgba(255,140,90,0.14)'],
    planets: [
      ['#ffd166', '#c28a1a', '#fff3c4', true, '#fff0b0'],
      ['#c9a26a', '#6e5228', '#f2dcb0', false],
      ['#e0b84a', '#8a6414', '#fff0b0', false],
      ['#b8865a', '#5e3a1a', '#f0caa0', true, '#ffd98a'],
    ],
    rocks: [2, 2, 0],
    twinkle: '#fff0a0',
    landmark: (g, w, h, r) => {
      const x = w * 0.15, y = h * 0.08, R = w * 0.16;
      glow(g, x, y, R * 6, [[0, 'rgba(255,240,180,0.55)'], [0.25, 'rgba(255,200,90,0.25)'], [1, 'rgba(255,150,40,0)']]);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgba(255,220,130,0.12)';
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + r() * 0.1;
        const len = R * (4 + r() * 3);
        g.beginPath();
        g.moveTo(x + Math.cos(a - 0.05) * R, y + Math.sin(a - 0.05) * R);
        g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        g.lineTo(x + Math.cos(a + 0.05) * R, y + Math.sin(a + 0.05) * R);
        g.fill();
      }
      g.restore();
      glow(g, x, y, R, [[0, 'rgba(255,255,240,1)'], [0.7, 'rgba(255,230,150,0.95)'], [1, 'rgba(255,200,90,0)']]);
      specks(g, w, h, r, 70, 'rgba(255,215,120,0.6)', 1.1);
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
    rocks: [5, 5, 3],
    twinkle: '#c9b8ff',
    landmark: (g, w, h) => {
      const x = w * 0.7, y = h * 0.28, R = w * 0.13;
      glow(g, x, y, R * 4, [[0.2, 'rgba(150,90,255,0.35)'], [0.6, 'rgba(90,40,180,0.15)'], [1, 'rgba(40,10,80,0)']]);
      for (const [lw, col] of [[R * 0.55, 'rgba(255,140,80,0.35)'], [R * 0.3, 'rgba(255,200,140,0.7)'], [R * 0.1, 'rgba(255,245,220,0.95)']] as [number, string][]) {
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.beginPath();
        g.ellipse(x, y, R * 2.1, R * 0.55, -0.25, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = '#000000';
      g.beginPath();
      g.arc(x, y, R, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,220,180,0.8)';
      g.lineWidth = 2;
      g.stroke();
      // the near side of the disc passes in front of the hole
      for (const [lw, col] of [[R * 0.3, 'rgba(255,200,140,0.7)'], [R * 0.1, 'rgba(255,245,220,0.95)']] as [number, string][]) {
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.beginPath();
        g.ellipse(x, y, R * 2.1, R * 0.55, -0.25, 0.05, Math.PI - 0.05);
        g.stroke();
      }
    },
  },
  // Prism Shoals: rainbow light falls across the sky between crystal spires
  {
    sky: ['#14183a', '#22305e', '#2a2050'],
    clouds: ['rgba(255,120,120,0.14)', 'rgba(120,255,160,0.14)', 'rgba(120,160,255,0.16)', 'rgba(255,230,120,0.14)'],
    planets: [
      ['#a8f0ff', '#5a8ad6', '#ffffff', true, '#ffb3f0'],
      ['#ffd0f6', '#b06ac2', '#ffffff', false],
      ['#c6ffd8', '#4aa880', '#ffffff', true, '#a8d8ff'],
      ['#fff0a8', '#c2a24a', '#ffffff', false],
    ],
    rocks: [3, 1, 3],
    twinkle: '#ffffff',
    landmark: (g, w, h, r) => {
      const cols = ['#ff5a5a', '#ffa83a', '#ffe84a', '#5aff7a', '#4ad8ff', '#6a7aff', '#c46aff'];
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.13;
      cols.forEach((c, i) => {
        g.strokeStyle = c;
        g.lineWidth = w * 0.05;
        g.beginPath();
        g.moveTo(-w * 0.2 + i * w * 0.05, -h * 0.05);
        g.lineTo(w * 0.7 + i * w * 0.05, h * 1.05);
        g.stroke();
      });
      g.restore();
      // crystal spires on the far horizon of a drifting shoal
      for (let i = 0; i < 7; i++) {
        const sx = r() * w, sy = h * (0.15 + r() * 0.7), sh = 14 + r() * 26, sw = sh * 0.3;
        g.fillStyle = `rgba(${150 + r() * 100},${170 + r() * 80},255,0.35)`;
        g.beginPath();
        g.moveTo(sx, sy - sh);
        g.lineTo(sx + sw, sy);
        g.lineTo(sx, sy + sh * 0.25);
        g.lineTo(sx - sw, sy);
        g.closePath();
        g.fill();
      }
    },
  },
  // Storm Halo: distant lightning between dark storm banks
  {
    sky: ['#0e1030', '#1c1f4e', '#2b1a4a'],
    clouds: ['rgba(110,120,255,0.2)', 'rgba(70,60,140,0.26)', 'rgba(180,140,255,0.14)', 'rgba(90,200,255,0.12)'],
    planets: [
      ['#7f8cff', '#3a3f9a', '#d0d6ff', true, '#b8c0ff'],
      ['#5e6a8a', '#2a3048', '#b0c0e0', false],
      ['#9a7aff', '#4a2a9a', '#e0d0ff', false],
      ['#4aa8d6', '#1a4a6a', '#c0ecff', true, '#9ad8ff'],
    ],
    rocks: [2, 1, 5],
    twinkle: '#cfe0ff',
    landmark: (g, w, h, r) => {
      for (let i = 0; i < 5; i++) glow(g, r() * w, r() * h * 0.8, w * (0.25 + r() * 0.2), [[0, 'rgba(30,28,70,0.6)'], [1, 'rgba(30,28,70,0)']]);
      for (let i = 0; i < 4; i++) {
        let x = w * (0.1 + r() * 0.8), y = h * (0.05 + r() * 0.3);
        const pts: [number, number][] = [[x, y]];
        for (let k = 0; k < 6; k++) {
          x += (r() - 0.5) * w * 0.08;
          y += h * (0.03 + r() * 0.04);
          pts.push([x, y]);
        }
        glow(g, pts[0][0], pts[0][1], w * 0.12, [[0, 'rgba(160,180,255,0.35)'], [1, 'rgba(160,180,255,0)']]);
        for (const [lw, col] of [[5, 'rgba(140,160,255,0.25)'], [1.6, 'rgba(235,240,255,0.85)']] as [number, string][]) {
          g.strokeStyle = col;
          g.lineWidth = lw;
          g.lineJoin = 'round';
          g.beginPath();
          pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
          g.stroke();
        }
      }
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
    rocks: [3, 5, 2],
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
export function paintRegionSky(g: Ctx, w: number, h: number, i: number) {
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
}

// A small picture of a region for the Docks: its sky and landmark, a couple of its nebula
// clouds, twinkling stars, a few far-off rocks and one of its planets.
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
  // far-off rocks
  for (let k = 0; k < 3; k++) {
    const x = w * (0.1 + r() * 0.5), y = h * (0.45 + r() * 0.45), s = 1.6 + r() * 2;
    g.beginPath();
    g.ellipse(x, y, s * 1.2, s, r() * 3, 0, Math.PI * 2);
    g.fillStyle = 'rgba(150,135,160,0.75)';
    g.fill();
    g.strokeStyle = 'rgba(30,20,50,0.8)';
    g.lineWidth = 1;
    g.stroke();
  }
  const p = makePlanet(h * 0.2, regionArt(i).planets[0], dpr);
  g.drawImage(p.canvas, w * 0.78 - p.size / 2, h * 0.62 - p.size / 2, p.size, p.size);
  return c;
}
