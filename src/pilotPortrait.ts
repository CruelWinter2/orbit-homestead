// Pilot portraits for the Hangar and the store: the pilot's head in a round sky-blue frame.
// Each pilot has its own framing, so one can be nudged without moving the others.
import { INK, offscreen } from './sprites';
import { drawPilot } from './pilots';

// x and y place the head's centre and size scales it, all as fractions of the portrait.
interface Fit { x: number; y: number; size: number }
const DEFAULT_FIT: Fit = { x: 0.5, y: 0.6, size: 0.24 };
export const PORTRAIT_FIT: Record<string, Partial<Fit>> = {
  zib: { y: 0.62 },
  pip: { y: 0.6 },
  quill: { y: 0.56 },
  lumi: { y: 0.55 },
};

export function makePilotPortrait(id: string, size: number, dpr: number): HTMLCanvasElement {
  const fit = { ...DEFAULT_FIT, ...PORTRAIT_FIT[id] };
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
  drawPilot(g, id, size * fit.x, size * fit.y, size * fit.size);
  return c;
}
