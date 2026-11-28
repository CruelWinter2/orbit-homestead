// The pilot as seen through the ship's cockpit window. Each pilot has its own placement,
// separate from the Hangar portraits, so the whole face sits inside the glass.
import { drawPilot } from './pilots';

type Ctx = CanvasRenderingContext2D;

// Offsets are in ship units: the window is centred at (0, -24) and is 24 wide by 30 tall.
interface Fit { x: number; y: number; size: number }
const DEFAULT_FIT: Fit = { x: 0, y: -22, size: 7 };
export const COCKPIT_FIT: Record<string, Partial<Fit>> = {
  zib: { y: -21, size: 6.6 },
  quill: { y: -23 },
  navigator: { y: -23 },
};

export function drawCockpitPilot(g: Ctx, id: string) {
  const fit = { ...DEFAULT_FIT, ...COCKPIT_FIT[id] };
  drawPilot(g, id, fit.x, fit.y, fit.size);
}
