import { cachedCanvas } from './canvasCache';
// Pilot portraits for the Hangar and the store: the pilot's head in a round sky-blue frame.
// Each pilot has its own framing, so one can be nudged without moving the others.
import { INK, offscreen } from './sprites';
import { drawPilot } from './pilots';

// Every pilot is measured and centred in the circle, then scaled so its tallest or widest
// part fills FILL of the frame. PORTRAIT_FIT nudges a pilot after centring (fractions of
// the portrait) or changes its fill.
const FILL = 0.72;
interface Fit { dx: number; dy: number; fill: number }
export const PORTRAIT_FIT: Record<string, Partial<Fit>> = {
  // the wide hood needs more room from the rim
  navigator: { fill: 0.66, dy: -0.04 },
  // Zib's curled antennae and Pip-9's aerial make them tall, so centring by the outline sits the head low
  zib: { fill: 0.7, dy: 0.02 },
  pip: { dy: -0.035 },
  grizz: { dy: 0.02 },
};

// Finds the drawn edges of a pilot by rendering it once on a scratch canvas.
function bounds(id: string) {
  const R = 100;
  const W = R * 6;
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d')!;
  drawPilot(g, id, W / 2, W / 2, R);
  const d = g.getImageData(0, 0, W, W).data;
  let x0 = W, y0 = W, x1 = 0, y1 = 0;
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  // the scratch canvas is freed now; phones otherwise hold its memory long after
  c.width = c.height = 0;
  // centre offset and extent, in units of the pilot's size
  return { cx: ((x0 + x1) / 2 - W / 2) / R, cy: ((y0 + y1) / 2 - W / 2) / R, extent: Math.max(x1 - x0, y1 - y0) / R };
}
const measured = new Map<string, ReturnType<typeof bounds>>();

export function makePilotPortrait(id: string, size: number, dpr: number, warm = false): HTMLCanvasElement {
  return cachedCanvas(`pilot|${id}|${size}|${dpr}`, () => paintPortrait(id, size, dpr), warm);
}

// Measures each face ahead of time, one job per face (see whenIdle).
export const portraitWarmups = (ids: string[]) => ids.map((id) => () => {
  if (!measured.has(id)) measured.set(id, bounds(id));
});

function paintPortrait(id: string, size: number, dpr: number): HTMLCanvasElement {
  const fit = { dx: 0, dy: 0, fill: FILL, ...PORTRAIT_FIT[id] };
  if (!measured.has(id)) measured.set(id, bounds(id));
  const m = measured.get(id)!;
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
  const r = (size * fit.fill) / m.extent;
  drawPilot(g, id, size / 2 - m.cx * r + fit.dx * size, size / 2 - m.cy * r + fit.dy * size, r);
  return c;
}
