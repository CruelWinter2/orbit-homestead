// Residents' bodies in the colony: an athletic build with jointed, tapered limbs, a shaped
// torso and hands and feet to suit each pilot, wearing that pilot's outfit, with a walk cycle.
import { INK } from './sprites';
import { drawRimmed, drawSnapped, drawTurned, forLeft, snapYaw, type Views } from './turning';

type C = CanvasRenderingContext2D;
type P = { x: number; y: number };

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function tube(c: C, x0: number, y0: number, x1: number, y1: number, w: number, col: string) {
  c.lineCap = 'round';
  c.strokeStyle = INK;
  c.lineWidth = w + 2.5;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
  c.strokeStyle = col;
  c.lineWidth = w;
  c.stroke();
}
export function dot(c: C, x: number, y: number, r: number, col: string, lw = 1.4) {
  c.fillStyle = col;
  c.strokeStyle = INK;
  c.lineWidth = lw;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}
function fillPath(c: C, path: () => void, fill: string | CanvasGradient, lw = 2.4) {
  c.beginPath();
  path();
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = lw;
  c.stroke();
}
function hgrad(c: C, col: string, x0: number, x1: number) {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, shade(col, 35));
  g.addColorStop(0.45, col);
  g.addColorStop(1, shade(col, -45));
  return g;
}
function clipTo(c: C, path: () => void, inner: () => void) {
  c.save();
  c.beginPath();
  path();
  c.clip();
  inner();
  c.restore();
}
export function star(c: C, x: number, y: number, r: number, col: string) {
  c.fillStyle = col;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
}

// Torso outline in body space (feet at 0,0): shoulders at y -39.5, hips at y -15.
let torsoShape: (c: C, wide: number, low: number) => void = (c, wide, low) => torsoPathBase(c, wide, low);
export function setTorso(f: typeof torsoShape | null) {
  torsoShape = f ?? ((c, wide, low) => torsoPathBase(c, wide, low));
}
function torsoPath(c: C, wide = 0, low = 0) {
  torsoShape(c, wide, low);
}
function torsoPathBase(c: C, wide = 0, low = 0) {
  const sh = 10.5 + wide;
  const hp = 8.5 + wide * 0.6;
  c.moveTo(-6, -39.5);
  c.lineTo(6, -39.5);
  c.quadraticCurveTo(sh, -39.5, sh, -34.5);
  c.lineTo(hp, -17.5 + low);
  c.quadraticCurveTo(hp, -15 + low, hp - 2.5, -15 + low);
  c.lineTo(-hp + 2.5, -15 + low);
  c.quadraticCurveTo(-hp, -15 + low, -hp, -17.5 + low);
  c.lineTo(-sh, -34.5);
  c.quadraticCurveTo(-sh, -39.5, -6, -39.5);
  c.closePath();
}
// Long flaring garment from the shoulders to near the feet.
function gownPath(c: C, hem: number, flare: number) {
  c.moveTo(-10, -40);
  c.quadraticCurveTo(0, -41.5, 10, -40);
  c.quadraticCurveTo(13, -39, 13, -33);
  c.quadraticCurveTo(flare - 2, -18, flare, hem);
  c.quadraticCurveTo(0, hem + 3.5, -flare, hem);
  c.quadraticCurveTo(-flare + 2, -18, -13, -33);
  c.quadraticCurveTo(-13, -39, -10, -40);
  c.closePath();
}

export interface Look {
  legs?: string; boots?: string; sole?: string; hands?: string; sleeve?: string;
  under?: (c: C) => void; // behind the body (capes, hoods, backpacks)
  body: (c: C) => void;
  over?: (c: C) => void; // after the head (mantles over the hood)
  collar?: (c: C) => void; // over the body, under the head
  back?: (c: C) => void; // the body seen from behind, in place of `body` when turned away
  staff?: boolean; // a staff with a glowing orb, held in the right hand
  noLegs?: boolean; armW?: number; shoulderX?: number; handY?: number;
  hat?: (c: C, yaw: number, unit: number, flip: boolean) => void; // a hat drawn in 3D over the head, so it turns properly
}


// ---------------------------------------------------------------- outfits
const belt = (c: C, y: number, col = '#3a2f48', buckle = '#ffd166', w = 10) => {
  c.fillStyle = col;
  c.fillRect(-w, y, w * 2, 3.2);
  c.fillStyle = buckle;
  c.fillRect(-2, y - 0.4, 4, 4);
  c.strokeStyle = INK;
  c.lineWidth = 0.7;
  c.strokeRect(-2, y - 0.4, 4, 4);
};
const scarf = (c: C, col: string, tail = 1) => {
  fillPath(c, () => {
    c.ellipse(0, -39, 8, 3.4, 0, 0, Math.PI * 2);
  }, col, 1.5);
  fillPath(c, () => {
    c.moveTo(tail * 3, -38);
    c.quadraticCurveTo(tail * 9, -32, tail * 7, -24);
    c.lineTo(tail * 3.5, -25);
    c.quadraticCurveTo(tail * 5, -31, tail * 0.5, -37);
    c.closePath();
  }, col, 1.4);
  c.strokeStyle = shade(col, -50);
  c.lineWidth = 0.7;
  for (const yy of [-26.5, -28]) {
    c.beginPath();
    c.moveTo(tail * 3.8, yy);
    c.lineTo(tail * 7.2, yy + 0.6);
    c.stroke();
  }
};

const scarfBack = (c: C, col: string, tail = 1) => {
  fillPath(c, () => {
    c.ellipse(0, -39, 8, 3.4, 0, 0, Math.PI * 2);
  }, col, 1.5);
  fillPath(c, () => {
    c.moveTo(tail * 1.5, -37.5);
    c.quadraticCurveTo(tail * 4.5, -31, tail * 3.4, -25);
    c.lineTo(tail * 0.2, -25.6);
    c.quadraticCurveTo(tail * 1.2, -31, tail * -1.5, -37);
    c.closePath();
  }, col, 1.4);
  c.strokeStyle = shade(col, -50);
  c.lineWidth = 0.7;
  for (const yy of [-27, -28.5]) {
    c.beginPath();
    c.moveTo(tail * 0.6, yy);
    c.lineTo(tail * 3.6, yy + 0.4);
    c.stroke();
  }
};

// ---------------------------------------------------------------- hats in 3D
// A hat is a shape turned round the head's upright axis, so it is drawn from its real shape at
// the angle the resident faces. Points are (x to her left, y up, z forward), in head picture
// units (the 16-wide head of pilots.ts, y down from its centre on screen). The hat tips forward
// by HAT_TIP and the view looks down on it by HAT_VIEW.
type V3 = [number, number, number];
const HAT_TIP = 0.06;
const HAT_VIEW = 0.22;
function hatView(yaw: number) {
  const ct = Math.cos(HAT_TIP), st = Math.sin(HAT_TIP), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const ce = Math.cos(HAT_VIEW), se = Math.sin(HAT_VIEW);
  // to the screen: x right, y down, and d, how near the viewer a point is
  return ([x, y, z]: V3, ox = 0, oy = 0) => {
    const y1 = y * ct - z * st, z1 = y * st + z * ct;
    const X = x * cy + z1 * sy, Z = -x * sy + z1 * cy;
    return { x: ox + X, y: oy - (y1 * ce - Z * se), d: Z * ce + y1 * se };
  };
}
const ring = (r: number, y: number, n = 36): V3[] => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * TAU;
  return [Math.sin(a) * r, y, Math.cos(a) * r];
});
function hull(pts: P[]): P[] {
  const s = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: P, a: P, b: P) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: P[] = [], hi: P[] = [];
  for (const p of s) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (const p of s.reverse()) {
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop();
    hi.push(p);
  }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
const poly = (c: C, pts: P[]) => {
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.closePath();
};

// Ela's straw sun hat: a wide brim, a rounded crown with a green band all round, a leaf sprig
// and a pink flower tucked in at her left, and the band's tied ends hanging down the back.
// `yaw` is how far she has turned from facing you (0 to PI), `u` one head picture unit; `flip`
// is set inside a figure mirrored to face left, where the hat is drawn mirrored so that once
// flipped back her left side is still her left.
function sunHat(c: C, yaw: number, u: number, flip: boolean) {
  const pr = hatView(yaw);
  const at = (v: V3) => {
    const q = pr(flip ? [-v[0], v[1], v[2]] : v, 0, -7);
    return { x: q.x * u, y: q.y * u, d: q.d };
  };
  const straw = (x0: number, y0: number, r: number) => {
    const g = c.createRadialGradient((x0 - r * 0.3) * u, (y0 - r * 0.3) * u, 0, x0 * u, y0 * u, r * u);
    g.addColorStop(0, '#fff0b8');
    g.addColorStop(0.55, '#f0cf72');
    g.addColorStop(1, '#c89a3a');
    return g;
  };
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // the band's tied ends hang over the back of the brim, behind the crown
  const tails = (front: boolean) => {
    for (const k of [-1, 1]) {
      const top = at([k * 0.7, 2.2, -6.6]);
      if ((top.d > -1.5) !== front) continue;
      const mid = at([k * 1.6, -0.4, -9.4]);
      const end = at([k * 2.4, -4.4, -10.6]);
      const w = 1.1 * u;
      c.beginPath();
      c.moveTo(top.x - w, top.y);
      c.quadraticCurveTo(mid.x - w, mid.y, end.x - w * 0.6, end.y);
      c.lineTo(end.x + w * 0.9, end.y + w * 0.4);
      c.quadraticCurveTo(mid.x + w, mid.y, top.x + w, top.y);
      c.closePath();
      c.fillStyle = k > 0 ? '#4fae5a' : '#3f9a4a';
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 0.6 * u;
      c.stroke();
    }
  };
  tails(false);
  // brim: its top face, with a darker underside showing below the near edge
  const brim = ring(13.5, 0, 48).map(at);
  const under = ring(13.3, -0.7, 48).map(at);
  const outline = hull([...brim, ...under]);
  poly(c, outline);
  c.fillStyle = '#b88a34';
  c.fill();
  poly(c, brim);
  c.fillStyle = straw(0, -7, 13);
  c.fill();
  // woven rings round the brim
  c.strokeStyle = 'rgba(160,110,40,0.45)';
  c.lineWidth = 0.4 * u;
  for (const r of [9.5, 11.6]) {
    poly(c, ring(r, 0.02, 40).map(at));
    c.stroke();
  }
  c.strokeStyle = 'rgba(29,20,51,0.5)';
  c.lineWidth = 0.5 * u;
  poly(c, brim);
  c.stroke();
  c.strokeStyle = INK;
  c.lineWidth = 1.4 * u;
  poly(c, outline);
  c.stroke();
  tails(true);
  // crown: the outline of its base, shoulders and top
  const levels: [number, number][] = [[6.8, 0], [6.7, 2.4], [6.4, 4.6], [5.4, 6.8], [3.6, 8.1], [0.01, 8.6]];
  const crown = hull(levels.flatMap(([r, y]) => ring(r, y, 32).map(at)));
  poly(c, crown);
  c.fillStyle = straw(-1.5, -14, 9);
  c.fill();
  c.save();
  poly(c, crown);
  c.clip();
  // the green band round the crown's lower part, and the weave above it
  const near = (r: number, y: number) => ring(r, y, 48).map(at).filter((p) => p.d > -0.2).sort((a, b) => a.x - b.x);
  const lo = near(6.8, 0.3), hi = near(6.7, 2.6);
  if (lo.length && hi.length) {
    c.beginPath();
    hi.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    [...lo].reverse().forEach((p) => c.lineTo(p.x, p.y));
    c.closePath();
    c.fillStyle = '#4fae5a';
    c.fill();
    c.strokeStyle = 'rgba(30,80,40,0.6)';
    c.lineWidth = 0.4 * u;
    c.stroke();
  }
  c.strokeStyle = 'rgba(160,110,40,0.45)';
  for (const y of [4.4, 6.2]) {
    const l = near(levels.find(([, ly]) => ly >= y)![0] - 0.1, y);
    if (l.length < 2) continue;
    c.beginPath();
    l.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.stroke();
  }
  c.restore();
  poly(c, crown);
  c.strokeStyle = INK;
  c.lineWidth = 1.4 * u;
  c.stroke();
  // the sprig and flower on the band at her left, in front, shown while that side faces you
  const a = 0.95;
  const spot = at([Math.sin(a) * 7.1, 1.6, Math.cos(a) * 7.1]);
  if (spot.d > 0.6) {
    const lean = spot.x >= 0 ? 1 : -1;
    const k = Math.min(1, spot.d / 3);
    c.globalAlpha = k;
    for (const [dx, dy, r] of [[-1, 0.4, -0.7 * lean], [0.2, 1, 0.2 * lean]] as [number, number, number][]) {
      c.beginPath();
      c.ellipse(spot.x + dx * u * lean, spot.y + (dy - 0.6) * u, 1.8 * u, 0.8 * u, r, 0, TAU);
      c.fillStyle = '#8ee07a';
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 0.6 * u;
      c.stroke();
    }
    c.beginPath();
    c.arc(spot.x + 0.9 * u * lean, spot.y - 1.4 * u, 0.9 * u, 0, TAU);
    c.fillStyle = '#ff7ac6';
    c.fill();
    c.lineWidth = 0.5 * u;
    c.stroke();
    c.globalAlpha = 1;
  }
  c.restore();
}

const LOOKS: Record<string, Look> = {
  zib: {
    legs: '#4b4f73', boots: '#f4f1ea', sole: '#ff6b6b', sleeve: '#ff9f43', hands: '#f4f1ea',
    under: (c) => {
      fillPath(c, () => {
        c.ellipse(0, -41, 11, 5, 0, 0, Math.PI * 2);
      }, shade('#ff9f43', -30), 2);
    },
    body: (c) => {
      fillPath(c, () => torsoPath(c, 1, 1), hgrad(c, '#ff9f43', -11, 11));
      clipTo(c, () => torsoPath(c, 1, 1), () => {
        // ribbed hem, kangaroo pocket, stars
        c.fillStyle = shade('#ff9f43', -35);
        c.fillRect(-11, -17, 22, 3);
        fillPath(c, () => {
          c.moveTo(-6, -26);
          c.lineTo(6, -26);
          c.lineTo(8, -19);
          c.lineTo(-8, -19);
          c.closePath();
        }, shade('#ff9f43', -12), 1.1);
        star(c, -4, -34, 1.8, '#fff3c4');
        star(c, 5, -31, 1.3, '#fff3c4');
        star(c, -6.5, -29.5, 1, '#fff3c4');
      });
      // drawstrings
      for (const s of [-1, 1]) tube(c, s * 2, -38, s * 2.3, -32, 0.6, '#f4f1ea');
    },
    back: (c) => {
      fillPath(c, () => torsoPath(c, 1, 1), hgrad(c, '#ff9f43', -11, 11));
      clipTo(c, () => torsoPath(c, 1, 1), () => {
        c.fillStyle = shade('#ff9f43', -35);
        c.fillRect(-11, -17, 22, 3);
        // a centre seam and one star on the back
        c.strokeStyle = shade('#ff9f43', -30);
        c.lineWidth = 0.6;
        c.beginPath();
        c.moveTo(0, -32);
        c.lineTo(0, -17);
        c.stroke();
        star(c, 3.5, -24, 1.4, '#fff3c4');
      });
      // the hood lying over the shoulders
      fillPath(c, () => {
        c.moveTo(-8.5, -40);
        c.quadraticCurveTo(-9, -31, 0, -29);
        c.quadraticCurveTo(9, -31, 8.5, -40);
        c.closePath();
      }, shade('#ff9f43', -18), 1.4);
      c.strokeStyle = shade('#ff9f43', -45);
      c.lineWidth = 0.6;
      c.beginPath();
      c.moveTo(-6, -38);
      c.quadraticCurveTo(0, -32.4, 6, -38);
      c.stroke();
    },
  },
  pip: {
    legs: '#8d97a8', boots: '#5a6372', sleeve: '#9aa6b8', hands: '#ffd166', armW: 4.2,
    body: (c) => {
      const box = () => c.roundRect(-11, -40, 22, 25, 4);
      fillPath(c, box, hgrad(c, '#4ecdc4', -11, 11));
      clipTo(c, box, () => {
        c.strokeStyle = shade('#4ecdc4', -50);
        c.lineWidth = 0.8;
        c.beginPath();
        c.moveTo(-11, -22);
        c.lineTo(11, -22);
        c.stroke();
      });
      // chest screen with a heartbeat, rivets
      fillPath(c, () => c.roundRect(-6.5, -36, 13, 8, 2), '#16324a', 1.2);
      c.strokeStyle = '#8dff8a';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(-5, -32);
      c.lineTo(-2, -32);
      c.lineTo(-1, -34.5);
      c.lineTo(0.5, -29.5);
      c.lineTo(1.8, -32);
      c.lineTo(5, -32);
      c.stroke();
      for (const [rx, ry] of [[-9, -38], [9, -38], [-9, -24], [9, -24]]) dot(c, rx, ry, 0.8, '#c7ced8', 0.6);
      // tool belt with a wrench and a screwdriver
      belt(c, -21, '#6b4a2a', '#c7ced8', 11.5);
      fillPath(c, () => c.roundRect(-10, -19, 5, 4.5, 1), '#8a5a3a', 1);
      fillPath(c, () => c.roundRect(5, -19, 5, 4.5, 1), '#8a5a3a', 1);
      tube(c, -7.5, -19, -8, -25, 1.3, '#c7ced8');
      tube(c, 7.5, -19, 7.5, -24, 1.2, '#ff6b6b');
    },
    back: (c) => {
      const box = () => c.roundRect(-11, -40, 22, 25, 4);
      fillPath(c, box, hgrad(c, '#4ecdc4', -11, 11));
      clipTo(c, box, () => {
        c.strokeStyle = shade('#4ecdc4', -50);
        c.lineWidth = 0.8;
        c.beginPath();
        c.moveTo(-11, -22);
        c.lineTo(11, -22);
        c.moveTo(0, -40);
        c.lineTo(0, -22);
        c.stroke();
      });
      // the power pack: a battery hatch with a charge gauge and two vents
      fillPath(c, () => c.roundRect(-5.5, -37, 11, 12, 1.6), shade('#4ecdc4', -25), 1.1);
      for (let i = 0; i < 3; i++) {
        fillPath(c, () => c.roundRect(-3.6, -35.2 + i * 1.6, 7.2, 0.8, 0.4), '#16324a', 0);
      }
      for (let i = 0; i < 3; i++) dot(c, -2 + i * 2, -28.2, 0.65, i < 2 ? '#8dff8a' : '#16324a', 0.5);
      for (const [rx, ry] of [[-9, -38], [9, -38], [-9, -24], [9, -24]]) dot(c, rx, ry, 0.8, '#c7ced8', 0.6);
      // the tool belt going round, its pouches at the sides
      belt(c, -21, '#6b4a2a', '#6b4a2a', 11.5);
      fillPath(c, () => c.roundRect(-10, -19, 5, 4.5, 1), '#8a5a3a', 1);
      fillPath(c, () => c.roundRect(5, -19, 5, 4.5, 1), '#8a5a3a', 1);
      tube(c, -7.5, -19, -7.5, -24, 1.2, '#ff6b6b');
      tube(c, 7.5, -19, 8, -25, 1.3, '#c7ced8');
    },
  },
  mason: {
    legs: '#2a2f45', boots: '#1e1a24', sole: '#000', sleeve: '#2f3f6e', hands: '#f4f1ea',
    body: (c) => {
      const coat = () => {
        c.moveTo(-6, -40);
        c.lineTo(6, -40);
        c.quadraticCurveTo(11, -40, 11, -35);
        c.lineTo(11.5, -8);
        c.lineTo(1, -7);
        c.lineTo(0, -12);
        c.lineTo(-1, -7);
        c.lineTo(-11.5, -8);
        c.lineTo(-11, -35);
        c.quadraticCurveTo(-11, -40, -6, -40);
        c.closePath();
      };
      fillPath(c, coat, hgrad(c, '#2f3f6e', -11, 11));
      // lapels, double row of gold buttons, belt
      fillPath(c, () => {
        c.moveTo(-5, -40);
        c.lineTo(0, -31);
        c.lineTo(5, -40);
        c.lineTo(2.5, -40);
        c.lineTo(0, -35);
        c.lineTo(-2.5, -40);
        c.closePath();
      }, '#f4f1ea', 1);
      for (const yy of [-30, -26, -22]) for (const s of [-1, 1]) dot(c, s * 3.6, yy, 0.95, '#ffd166', 0.7);
      belt(c, -19, '#1e1a24', '#ffd166', 11.2);
    },
    back: (c) => {
      // the coat's back: a centre seam to a vent, two buttons over the belt, the epaulettes and
      // the standing collar
      fillPath(c, () => {
        c.moveTo(-6, -40);
        c.lineTo(6, -40);
        c.quadraticCurveTo(11, -40, 11, -35);
        c.lineTo(11.5, -8);
        c.lineTo(-11.5, -8);
        c.lineTo(-11, -35);
        c.quadraticCurveTo(-11, -40, -6, -40);
        c.closePath();
      }, hgrad(c, '#2f3f6e', -11, 11));
      c.strokeStyle = shade('#2f3f6e', -40);
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(0, -38);
      c.lineTo(0, -8.5);
      c.stroke();
      belt(c, -19, '#1e1a24', '#1e1a24', 11.2);
      for (const s of [-1, 1]) dot(c, s * 3, -21.4, 0.95, '#ffd166', 0.7);
      fillPath(c, () => c.roundRect(-6.5, -41.5, 13, 3.4, 1.2), '#24305a', 1.2);
      for (const s of [-1, 1]) {
        fillPath(c, () => c.ellipse(s * 9.5, -38.5, 4.2, 2, 0, 0, Math.PI * 2), '#ffd166', 1.2);
        c.strokeStyle = '#e0a93a';
        c.lineWidth = 0.7;
        for (let k = -2; k <= 2; k++) {
          c.beginPath();
          c.moveTo(s * 9.5 + k * 1.4, -36.8);
          c.lineTo(s * 9.5 + k * 1.5, -34.8);
          c.stroke();
        }
      }
    },
    collar: (c) => {
      // epaulettes with fringe
      for (const s of [-1, 1]) {
        fillPath(c, () => c.ellipse(s * 9.5, -38.5, 4.2, 2, 0, 0, Math.PI * 2), '#ffd166', 1.2);
        c.strokeStyle = '#e0a93a';
        c.lineWidth = 0.7;
        for (let k = -2; k <= 2; k++) {
          c.beginPath();
          c.moveTo(s * 9.5 + k * 1.4, -36.8);
          c.lineTo(s * 9.5 + k * 1.5, -34.8);
          c.stroke();
        }
      }
    },
  },
  quill: {
    legs: '#b89a6a', boots: '#6b7484', sole: '#3a3f4a', sleeve: '#c8ab78', hands: '#6b7484', armW: 6.2,
    body: (c) => {
      fillPath(c, () => torsoPath(c, 1.5, 0), hgrad(c, '#c8ab78', -12, 12));
      // brass breastplate with bolts and a pressure gauge
      fillPath(c, () => {
        c.moveTo(-10, -39);
        c.quadraticCurveTo(0, -42, 10, -39);
        c.lineTo(8.5, -31);
        c.quadraticCurveTo(0, -28, -8.5, -31);
        c.closePath();
      }, hgrad(c, '#e0a93a', -10, 10), 1.6);
      for (const bx of [-7, -3.5, 0, 3.5, 7]) dot(c, bx, -31.3 + Math.abs(bx) * 0.12, 0.7, '#8a6a2a', 0.5);
      dot(c, 3.5, -23.5, 3, '#f4f1ea', 1.2);
      c.strokeStyle = INK;
      c.lineWidth = 0.7;
      c.beginPath();
      c.moveTo(3.5, -23.5);
      c.lineTo(5, -25);
      c.stroke();
      // air hose
      c.strokeStyle = INK;
      c.lineWidth = 3.6;
      c.beginPath();
      c.moveTo(-6, -24);
      c.quadraticCurveTo(-14, -20, -12, -12);
      c.stroke();
      c.strokeStyle = '#4a4f5c';
      c.lineWidth = 1.8;
      c.stroke();
      belt(c, -18.5, '#6b4a2a', '#c7ced8', 11.4);
    },
    back: (c) => {
      // the diving suit's back: the breastplate's straps, an air tank with brass caps and the
      // hose looping round from its valve
      fillPath(c, () => torsoPath(c, 1.5, 0), hgrad(c, '#c8ab78', -12, 12));
      fillPath(c, () => {
        c.moveTo(-10, -39);
        c.quadraticCurveTo(0, -41.5, 10, -39);
        c.lineTo(9, -35);
        c.quadraticCurveTo(0, -33, -9, -35);
        c.closePath();
      }, hgrad(c, '#e0a93a', -10, 10), 1.4);
      belt(c, -18.5, '#6b4a2a', '#6b4a2a', 11.4);
      fillPath(c, () => c.roundRect(-4, -36, 8, 18, 3.6), hgrad(c, '#b8c2cf', -4, 4), 1.4);
      for (const yy of [-36.4, -19.6]) fillPath(c, () => c.roundRect(-3, yy - 0.6, 6, 1.8, 0.8), '#e0a93a', 0.8);
      c.strokeStyle = 'rgba(255,255,255,0.5)';
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(-2, -33);
      c.lineTo(-2, -22);
      c.stroke();
      c.strokeStyle = INK;
      c.lineWidth = 3.6;
      c.beginPath();
      c.moveTo(0, -37);
      c.quadraticCurveTo(10, -40, 12, -30);
      c.stroke();
      c.strokeStyle = '#4a4f5c';
      c.lineWidth = 1.8;
      c.stroke();
      dot(c, 0, -37.4, 1.2, '#e0a93a', 0.7);
    },
  },
  grizz: {
    legs: '#4a4f73', boots: '#3a2418', sole: '#1e1a24', sleeve: '#7a4a2a', hands: '#3a2418',
    body: (c) => {
      fillPath(c, () => torsoPath(c, 1, 0), hgrad(c, '#8a5530', -11, 11));
      clipTo(c, () => torsoPath(c, 1, 0), () => {
        c.fillStyle = '#5a3a22';
        c.fillRect(-12, -18.5, 24, 3.5);
        c.strokeStyle = 'rgba(255,255,255,0.5)';
        c.lineWidth = 0.9;
        c.beginPath();
        c.moveTo(0, -37);
        c.lineTo(0, -18.5);
        c.stroke();
      });
      // wings patch
      fillPath(c, () => c.ellipse(-5, -29, 3.2, 2.2, 0, 0, Math.PI * 2), '#2f3f6e', 0.9);
      c.strokeStyle = '#ffd166';
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(-7.5, -29.5);
      c.quadraticCurveTo(-5, -27.5, -2.5, -29.5);
      c.stroke();
    },
    collar: (c) => {
      // shearling collar
      fillPath(c, () => {
        c.moveTo(-9, -40.5);
        c.quadraticCurveTo(0, -44, 9, -40.5);
        c.lineTo(5, -34.5);
        c.lineTo(0, -38);
        c.lineTo(-5, -34.5);
        c.closePath();
      }, '#f1e3c8', 1.4);
      scarf(c, '#f4f1ea', 1);
    },
    back: (c) => {
      // the flight jacket's back: a round squadron patch with wings, the waistband, the
      // shearling collar folded down and the scarf's tail hanging behind
      fillPath(c, () => torsoPath(c, 1, 0), hgrad(c, '#8a5530', -11, 11));
      clipTo(c, () => torsoPath(c, 1, 0), () => {
        c.fillStyle = '#5a3a22';
        c.fillRect(-12, -18.5, 24, 3.5);
      });
      for (const s of [-1, 1]) {
        fillPath(c, () => {
          c.moveTo(s * 2.6, -29);
          c.quadraticCurveTo(s * 7, -32, s * 9.4, -30.4);
          c.quadraticCurveTo(s * 7, -28.6, s * 2.6, -26.6);
          c.closePath();
        }, '#ffd166', 0.8);
      }
      dot(c, 0, -28, 3.4, '#2f3f6e', 1);
      star(c, 0, -28, 1.8, '#ffd166');
      fillPath(c, () => {
        c.moveTo(-9.5, -41);
        c.quadraticCurveTo(0, -43.5, 9.5, -41);
        c.quadraticCurveTo(9, -36, 0, -35);
        c.quadraticCurveTo(-9, -36, -9.5, -41);
        c.closePath();
      }, '#f1e3c8', 1.4);
      scarfBack(c, '#f4f1ea', -1);
    },
  },
  fenn: {
    legs: '#5a5f3a', boots: '#3a2418', sole: '#1e1a24', sleeve: '#c9a36a', hands: '#3a2418',
    body: (c) => {
      // patched canvas work shirt under a many-pocketed salvager's vest
      fillPath(c, () => torsoPath(c, 1, 0), hgrad(c, '#d8b47a', -11, 11));
      clipTo(c, () => torsoPath(c, 1, 0), () => {
        for (const s of [-1, 1]) {
          c.fillStyle = '#6b7046';
          c.beginPath();
          c.moveTo(s * 1.8, -39);
          c.lineTo(s * 13, -36);
          c.lineTo(s * 13, -15);
          c.lineTo(s * 2.4, -15);
          c.closePath();
          c.fill();
        }
        c.fillStyle = '#4a4f30';
        for (const [x, y] of [[-8, -30], [-8, -24], [5, -26]]) c.fillRect(x, y, 4, 3.6);
        c.strokeStyle = 'rgba(255,255,255,0.35)';
        c.lineWidth = 0.6;
        for (const [x, y] of [[-8, -30], [-8, -24], [5, -26]]) {
          c.beginPath();
          c.moveTo(x, y + 0.9);
          c.lineTo(x + 4, y + 0.9);
          c.stroke();
        }
        c.fillStyle = '#e07a3a';
        c.fillRect(6, -34, 3, 3);
      });
      belt(c, -18.5, '#5a3a22', '#c7ced8', 11.4);
      // a spanner hanging from the belt
      c.strokeStyle = '#9aa3b0';
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(7.5, -17);
      c.lineTo(9, -11);
      c.stroke();
    },
    back: (c) => {
      // the vest's back panel with a big patched pocket and a coil of wire clipped to it, the
      // belt going round with the spanner on the other side, and the scarf's tail
      fillPath(c, () => torsoPath(c, 1, 0), hgrad(c, '#d8b47a', -11, 11));
      clipTo(c, () => torsoPath(c, 1, 0), () => {
        c.fillStyle = '#6b7046';
        c.beginPath();
        c.moveTo(-13, -36);
        c.quadraticCurveTo(0, -38, 13, -36);
        c.lineTo(13, -15);
        c.lineTo(-13, -15);
        c.closePath();
        c.fill();
        c.fillStyle = '#4a4f30';
        c.fillRect(-6, -30, 12, 8);
        c.strokeStyle = 'rgba(255,255,255,0.35)';
        c.lineWidth = 0.6;
        c.setLineDash([0.8, 0.7]);
        c.strokeRect(-5.2, -29.2, 10.4, 6.4);
        c.setLineDash([]);
        c.fillStyle = '#e07a3a';
        c.fillRect(-8.5, -34, 3, 3);
      });
      c.strokeStyle = '#c87a3a';
      c.lineWidth = 0.9;
      for (const r of [2.2, 1.5]) {
        c.beginPath();
        c.arc(4.5, -26, r, 0, Math.PI * 2);
        c.stroke();
      }
      belt(c, -18.5, '#5a3a22', '#5a3a22', 11.4);
      c.strokeStyle = '#9aa3b0';
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(-7.5, -17);
      c.lineTo(-9, -11);
      c.stroke();
      scarfBack(c, '#2a9d8f', -1);
    },
    collar: (c) => scarf(c, '#2a9d8f', 1),
  },
  lumi: {
    legs: '#f4f1ea', boots: '#ffd166', sleeve: '#f7f2ff', hands: '#fff6c4',
    under: (c) => {
      // comet tail scarf streaming behind
      const g = c.createLinearGradient(-26, -38, 0, -38);
      g.addColorStop(0, 'rgba(127,214,255,0)');
      g.addColorStop(1, '#7fd6ff');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, -41);
      c.quadraticCurveTo(-14, -46, -28, -38);
      c.quadraticCurveTo(-14, -38, 0, -35);
      c.closePath();
      c.fill();
      for (const [sx, sy] of [[-20, -40], [-13, -41], [-24, -38]]) star(c, sx, sy, 1.2, '#ffffff');
    },
    body: (c) => {
      fillPath(c, () => torsoPath(c, 0.5, -2), hgrad(c, '#f7f2ff', -11, 11));
      clipTo(c, () => torsoPath(c, 0.5, -2), () => {
        c.strokeStyle = '#ffd166';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(-10, -18.5);
        c.lineTo(10, -18.5);
        c.stroke();
        c.beginPath();
        c.moveTo(0, -38);
        c.lineTo(0, -17);
        c.stroke();
      });
      dot(c, 0, -30, 2.4, '#7fd6ff', 1.1);
    },
    back: (c) => {
      // the tunic's back with its gold sash and the comet tail scarf streaming out the other way
      fillPath(c, () => torsoPath(c, 0.5, -2), hgrad(c, '#f7f2ff', -11, 11));
      clipTo(c, () => torsoPath(c, 0.5, -2), () => {
        c.strokeStyle = '#ffd166';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(-10, -18.5);
        c.lineTo(10, -18.5);
        c.stroke();
        star(c, 0, -29, 2.4, '#ffd166');
      });
      const g = c.createLinearGradient(26, -38, 0, -38);
      g.addColorStop(0, 'rgba(127,214,255,0)');
      g.addColorStop(1, '#7fd6ff');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, -41);
      c.quadraticCurveTo(14, -46, 28, -38);
      c.quadraticCurveTo(14, -38, 0, -35);
      c.closePath();
      c.fill();
      for (const [sx, sy] of [[13, -40], [8, -40.5]]) star(c, sx, sy, 1.2, '#ffffff');
    },
    over: (c) => {
      for (const [sx, sy] of [[13, -44], [-12, -48], [15, -30]]) star(c, sx, sy, 1.6, '#fff6c4');
    },
  },
  vex: {
    legs: '#3b4a6e', boots: '#1e1a24', sole: '#000', sleeve: '#2a2430', hands: '#e8b48a',
    body: (c) => {
      fillPath(c, () => torsoPath(c, 0.5, 0), hgrad(c, '#2a2430', -11, 11));
      // red lining showing at the open front, silver zips
      fillPath(c, () => {
        c.moveTo(-3, -39);
        c.lineTo(3, -39);
        c.lineTo(2, -15);
        c.lineTo(-2, -15);
        c.closePath();
      }, '#f4f1ea', 1);
      for (const s of [-1, 1]) {
        c.strokeStyle = '#d63a3a';
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(s * 3.3, -38);
        c.lineTo(s * 2.4, -16);
        c.stroke();
      }
      c.strokeStyle = '#c7ced8';
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(-8, -27);
      c.lineTo(-4.5, -25);
      c.moveTo(8, -27);
      c.lineTo(4.5, -25);
      c.stroke();
    },
    collar: (c) => {
      // popped collar and a red aviator scarf
      for (const s of [-1, 1]) {
        fillPath(c, () => {
          c.moveTo(s * 4, -40);
          c.lineTo(s * 10, -44);
          c.lineTo(s * 9.5, -37.5);
          c.closePath();
        }, '#3a3240', 1.2);
      }
      scarf(c, '#d63a3a', -1);
    },
    back: (c) => {
      // the flight jacket's back: a red lightning stripe across the shoulders, the popped
      // collar standing up and the scarf's tail flying behind
      fillPath(c, () => torsoPath(c, 0.5, 0), hgrad(c, '#2a2430', -11, 11));
      clipTo(c, () => torsoPath(c, 0.5, 0), () => {
        c.fillStyle = '#d63a3a';
        c.beginPath();
        c.moveTo(-12, -33);
        c.lineTo(-1, -33);
        c.lineTo(-3, -29.6);
        c.lineTo(12, -31);
        c.lineTo(12, -28.4);
        c.lineTo(1, -27.4);
        c.lineTo(3, -30.8);
        c.lineTo(-12, -30.4);
        c.closePath();
        c.fill();
        c.fillStyle = '#3a3240';
        c.fillRect(-12, -18, 24, 3);
      });
      fillPath(c, () => {
        c.moveTo(-9.5, -38);
        c.quadraticCurveTo(-10, -44, -6, -44.5);
        c.quadraticCurveTo(0, -42.5, 6, -44.5);
        c.quadraticCurveTo(10, -44, 9.5, -38);
        c.quadraticCurveTo(0, -40.5, -9.5, -38);
        c.closePath();
      }, '#3a3240', 1.2);
      scarfBack(c, '#d63a3a', 1);
    },
  },
  // Ela the gardener: green bib overalls over a cream shirt, a trowel in the bib pocket, and her
  // straw sun hat.
  ela: {
    hat: sunHat,
    legs: '#3f8f4e', boots: '#7a4a2a', sole: '#3a2418', sleeve: '#f4ead2', hands: '#f0b892',
    body: (c) => {
      fillPath(c, () => torsoPath(c, 0.5, 0), hgrad(c, '#f4ead2', -11, 11));
      clipTo(c, () => torsoPath(c, 0.5, 0), () => {
        // the bib and its straps
        c.fillStyle = '#4fae5a';
        c.fillRect(-6.5, -32, 13, 18);
        c.fillRect(-14, -21, 28, 7);
        for (const sd of [-1, 1]) {
          c.save();
          c.translate(sd * 5, -36);
          c.rotate(sd * 0.12);
          c.fillRect(-1.4, -4, 2.8, 8);
          c.restore();
        }
        c.strokeStyle = INK;
        c.lineWidth = 1;
        c.strokeRect(-6.5, -32, 13, 12);
        // bib pocket with a trowel poking out
        fillPath(c, () => c.rect(-3.8, -29, 7.6, 5.6), '#3f8f4e', 0.9);
        tube(c, 1.6, -29, 2.6, -33.4, 0.9, '#8a5530');
        fillPath(c, () => {
          c.moveTo(2.4, -33);
          c.lineTo(4.4, -36.6);
          c.lineTo(1.8, -35.8);
          c.closePath();
        }, '#c8ced8', 0.7);
      });
      for (const sd of [-1, 1]) dot(c, sd * 5.2, -31.6, 0.9, '#ffd166', 0.6);
    },
    back: (c) => {
      fillPath(c, () => torsoPath(c, 0.5, 0), hgrad(c, '#f4ead2', -11, 11));
      clipTo(c, () => torsoPath(c, 0.5, 0), () => {
        // the overalls' seat and the straps crossing on her back
        c.fillStyle = '#4fae5a';
        c.fillRect(-14, -22, 28, 8);
        for (const sd of [-1, 1]) {
          c.save();
          c.translate(0, -28);
          c.rotate(sd * 0.55);
          c.fillRect(-1.4, -12, 2.8, 15);
          c.restore();
        }
        c.strokeStyle = INK;
        c.lineWidth = 0.9;
        c.beginPath();
        c.moveTo(-14, -22);
        c.lineTo(14, -22);
        c.stroke();
        fillPath(c, () => c.rect(-1.6, -29.6, 3.2, 3.2), '#3f8f4e', 0.8);
        // a back pocket with a seed packet
        fillPath(c, () => c.rect(2.5, -21, 5.5, 4.6), '#3f8f4e', 0.8);
        fillPath(c, () => c.rect(4, -23, 2.6, 2.8), '#ffd166', 0.6);
      });
    },
    collar: (c) => {
      // the shirt's open collar
      for (const sd of [-1, 1]) {
        fillPath(c, () => {
          c.moveTo(0, -38.6);
          c.lineTo(sd * 4.6, -40.4);
          c.lineTo(sd * 3.2, -35.8);
          c.closePath();
        }, '#fff8e6', 1);
      }
    },
  },
  // Wallace the mechanic: an orange work jumpsuit with a name patch, rolled sleeves and a tool belt.
  wallace: {
    legs: '#e0762e', boots: '#3a3550', sole: '#1e1a24', sleeve: '#e0762e', hands: '#e0a07c',
    body: (c) => {
      fillPath(c, () => torsoPath(c, 1, 1), hgrad(c, '#f08a3e', -11, 11));
      clipTo(c, () => torsoPath(c, 1, 1), () => {
        // the zip down the middle and a grease smudge
        c.strokeStyle = 'rgba(60,30,10,0.55)';
        c.lineWidth = 0.8;
        c.beginPath();
        c.moveTo(0, -39);
        c.lineTo(0, -19);
        c.stroke();
        c.fillStyle = 'rgba(40,30,30,0.3)';
        c.beginPath();
        c.ellipse(6, -24, 2.2, 1.2, 0.4, 0, Math.PI * 2);
        c.fill();
      });
      // name patch on the chest
      fillPath(c, () => c.roundRect(-8.4, -34, 6.4, 3.6, 1), '#f4f1ea', 0.8);
      c.fillStyle = '#e84a5f';
      c.fillRect(-7.4, -32.8, 4.4, 1.2);
      // tool belt with a hammer and a spanner
      belt(c, -19, '#5a3a22', '#c7ced8', 11.6);
      fillPath(c, () => c.rect(-9.6, -16.4, 4.6, 4), '#7a4a2a', 0.9);
      tube(c, 7.2, -16, 7.6, -10, 1, '#8a5530');
      fillPath(c, () => c.rect(5.6, -11.4, 4.4, 2), '#9aa3b0', 0.8);
    },
    back: (c) => {
      // the jumpsuit's back: a yoke seam over the shoulders, a big workshop patch, a grease
      // smudge, the collar, and the tool belt going round with the hammer on the other side
      fillPath(c, () => torsoPath(c, 1, 1), hgrad(c, '#f08a3e', -11, 11));
      clipTo(c, () => torsoPath(c, 1, 1), () => {
        c.strokeStyle = 'rgba(60,30,10,0.5)';
        c.lineWidth = 0.8;
        c.beginPath();
        c.moveTo(-12, -34);
        c.quadraticCurveTo(0, -31.6, 12, -34);
        c.stroke();
        c.fillStyle = 'rgba(40,30,30,0.3)';
        c.beginPath();
        c.ellipse(-5.5, -22.5, 2, 1.1, -0.4, 0, Math.PI * 2);
        c.fill();
      });
      fillPath(c, () => c.roundRect(-5.5, -30.5, 11, 6.4, 1.4), '#f4f1ea', 0.9);
      c.fillStyle = '#e84a5f';
      c.fillRect(-4, -28.8, 8, 1.4);
      c.fillStyle = '#3a3550';
      c.fillRect(-4, -26.6, 5.4, 0.9);
      fillPath(c, () => c.roundRect(-6.4, -41, 12.8, 2.8, 1), '#d0682a', 1);
      belt(c, -19, '#5a3a22', '#5a3a22', 11.6);
      fillPath(c, () => c.rect(5, -16.4, 4.6, 4), '#7a4a2a', 0.9);
      tube(c, -7.2, -16, -7.6, -10, 1, '#8a5530');
      fillPath(c, () => c.rect(-10, -11.4, 4.4, 2), '#9aa3b0', 0.8);
    },
    collar: (c) => {
      for (const sd of [-1, 1]) {
        fillPath(c, () => {
          c.moveTo(sd * 1, -39.4);
          c.lineTo(sd * 6.2, -40.2);
          c.lineTo(sd * 4.2, -36.2);
          c.closePath();
        }, '#d0682a', 1);
      }
    },
  },
  // Nim the trader: a woven teal poncho with a gold zigzag border and a satchel on a strap.
  nim: {
    legs: '#6a4aa0', boots: '#e08a2a', sole: '#7a3e10', sleeve: '#2a9d8f', hands: '#c9a6ff',
    body: (c) => {
      const poncho = () => gownPath(c, -14, 14);
      fillPath(c, poncho, hgrad(c, '#36b5a6', -14, 14));
      clipTo(c, poncho, () => {
        c.fillStyle = '#ffd166';
        c.fillRect(-16, -19.5, 32, 3);
        c.strokeStyle = '#e84a5f';
        c.lineWidth = 0.8;
        c.beginPath();
        for (let k = -16; k <= 16; k += 2) c.lineTo(k, k % 4 ? -19.2 : -17);
        c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.25)';
        for (const [x, y] of [[-6, -32], [4, -28], [-2, -24], [7, -34]]) {
          c.beginPath();
          c.arc(x, y, 0.8, 0, Math.PI * 2);
          c.fill();
        }
      });
      // the satchel strap across the chest and the satchel at the hip
      tube(c, -8, -38, 8, -18, 1.2, '#8a5530');
      fillPath(c, () => c.roundRect(5, -20, 7, 6, 1.5), '#b77b46', 1);
      fillPath(c, () => c.roundRect(5, -20, 7, 2.6, 1), '#8a5530', 0.8);
      dot(c, 8.5, -17.6, 0.7, '#ffd166', 0.5);
    },
    back: (c) => {
      // the poncho's back with a woven diamond, the gold zigzag border, and the satchel strap
      // crossing the other way to the satchel at the other hip
      const poncho = () => gownPath(c, -14, 14);
      fillPath(c, poncho, hgrad(c, '#36b5a6', -14, 14));
      clipTo(c, poncho, () => {
        c.fillStyle = '#ffd166';
        c.fillRect(-16, -19.5, 32, 3);
        c.strokeStyle = '#e84a5f';
        c.lineWidth = 0.8;
        c.beginPath();
        for (let k = -16; k <= 16; k += 2) c.lineTo(k, k % 4 ? -19.2 : -17);
        c.stroke();
        c.fillStyle = '#ffd166';
        c.beginPath();
        c.moveTo(0, -35);
        c.lineTo(5, -29);
        c.lineTo(0, -23);
        c.lineTo(-5, -29);
        c.closePath();
        c.fill();
        c.fillStyle = '#e84a5f';
        c.beginPath();
        c.moveTo(0, -32);
        c.lineTo(2.5, -29);
        c.lineTo(0, -26);
        c.lineTo(-2.5, -29);
        c.closePath();
        c.fill();
      });
      tube(c, 8, -38, -8, -18, 1.2, '#8a5530');
      fillPath(c, () => c.roundRect(-12, -20, 7, 6, 1.5), '#b77b46', 1);
      fillPath(c, () => c.roundRect(-12, -20, 7, 2.6, 1), '#8a5530', 0.8);
    },
  },
  navigator: {
    noLegs: true, boots: '#2a2148', sleeve: '#3a2460', hands: '#c9faff', armW: 7, shoulderX: 11.5,
    staff: true,
    body: (c) => {
      const g = c.createLinearGradient(-16, 0, 16, 0);
      g.addColorStop(0, '#5a3a90');
      g.addColorStop(0.45, '#3a2460');
      g.addColorStop(1, '#1c1036');
      fillPath(c, () => gownPath(c, -1.5, 16), g);
      clipTo(c, () => gownPath(c, -1.5, 16), () => {
        // glowing rune band
        c.fillStyle = 'rgba(127,227,255,0.18)';
        c.fillRect(-18, -12, 36, 5);
        c.strokeStyle = '#7fe3ff';
        c.lineWidth = 0.8;
        for (let k = -12; k <= 12; k += 4) {
          c.beginPath();
          c.moveTo(k - 1, -8);
          c.lineTo(k, -11);
          c.lineTo(k + 1.2, -8);
          c.moveTo(k - 0.6, -9.3);
          c.lineTo(k + 0.8, -9.3);
          c.stroke();
        }
      });
    },
    back: (c) => {
      // the robe's back with the rune band going round, and the mantle over the shoulders
      // falling to a point with its glowing trim
      const g = c.createLinearGradient(-16, 0, 16, 0);
      g.addColorStop(0, '#5a3a90');
      g.addColorStop(0.45, '#3a2460');
      g.addColorStop(1, '#1c1036');
      fillPath(c, () => gownPath(c, -1.5, 16), g);
      clipTo(c, () => gownPath(c, -1.5, 16), () => {
        c.fillStyle = 'rgba(127,227,255,0.18)';
        c.fillRect(-18, -12, 36, 5);
        c.strokeStyle = '#7fe3ff';
        c.lineWidth = 0.8;
        for (let k = -14; k <= 14; k += 4) {
          c.beginPath();
          c.moveTo(k - 1, -8);
          c.lineTo(k, -11);
          c.lineTo(k + 1.2, -8);
          c.moveTo(k - 0.6, -9.3);
          c.lineTo(k + 0.8, -9.3);
          c.stroke();
        }
      });
      fillPath(c, () => {
        c.moveTo(-15, -44);
        c.quadraticCurveTo(-17, -39, -14, -33);
        c.lineTo(0, -22);
        c.lineTo(14, -33);
        c.quadraticCurveTo(17, -39, 15, -44);
        c.closePath();
      }, '#24163f', 1.7);
      c.strokeStyle = '#7fe3ff';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(-13, -34);
      c.lineTo(0, -24);
      c.lineTo(13, -34);
      c.stroke();
      c.save();
      c.shadowColor = '#7fe3ff';
      c.shadowBlur = 3;
      star(c, 0, -33, 2, '#7fe3ff');
      c.restore();
    },
    // the mantle sits on the shoulders, under the hood
    collar: (c) => {
      fillPath(c, () => {
        c.moveTo(-15, -44);
        c.quadraticCurveTo(-17, -39, -14, -35);
        c.lineTo(0, -28);
        c.lineTo(14, -35);
        c.quadraticCurveTo(17, -39, 15, -44);
        c.closePath();
      }, '#24163f', 1.7);
      c.strokeStyle = '#7fe3ff';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(-13, -36);
      c.lineTo(0, -29.5);
      c.lineTo(13, -36);
      c.stroke();
      dot(c, 0, -31, 1.8, '#7fe3ff', 1);
    },
  },
};
function mix(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function hexOf(col: string) {
  if (col.startsWith('#')) return col;
  const m = col.match(/\d+/g);
  if (!m) return '#888888';
  return '#' + m.slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join('');
}

// A tapered capsule from a (width wa) to b (width wb).
function capsule(c: C, a: P, b: P, wa: number, wb: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L;
  const ny = dx / L;
  const ang = Math.atan2(dy, dx);
  c.beginPath();
  c.moveTo(a.x + (nx * wa) / 2, a.y + (ny * wa) / 2);
  c.lineTo(b.x + (nx * wb) / 2, b.y + (ny * wb) / 2);
  c.arc(b.x, b.y, wb / 2, ang + Math.PI / 2, ang - Math.PI / 2, true);
  c.lineTo(a.x - (nx * wa) / 2, a.y - (ny * wa) / 2);
  c.arc(a.x, a.y, wa / 2, ang - Math.PI / 2, ang + Math.PI / 2, true);
  c.closePath();
}

// A limb's centre line, with the bend at each middle joint rounded off: straight runs, then a
// curve that starts JOINT_ROUND of the shorter bone before the joint and ends as far after it.
// Widths follow the distance along the line, so the limb tapers evenly through the bend.
const JOINT_ROUND = 0.42;
function smoothLimb(pts: P[], ws: number[]): { pts: P[]; ws: number[] } {
  if (pts.length < 3) return { pts, ws };
  const op: P[] = [pts[0]];
  const ow: number[] = [ws[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], j = pts[i], b = pts[i + 1];
    const la = Math.hypot(j.x - a.x, j.y - a.y) || 1;
    const lb = Math.hypot(b.x - j.x, b.y - j.y) || 1;
    const r = Math.min(la, lb) * JOINT_ROUND;
    const p0 = { x: j.x + ((a.x - j.x) / la) * r, y: j.y + ((a.y - j.y) / la) * r };
    const p2 = { x: j.x + ((b.x - j.x) / lb) * r, y: j.y + ((b.y - j.y) / lb) * r };
    const w0 = lerp(ws[i - 1], ws[i], 1 - r / la);
    const w2 = lerp(ws[i], ws[i + 1], r / lb);
    const N = 6;
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const u = 1 - t;
      op.push({ x: u * u * p0.x + 2 * u * t * j.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * j.y + t * t * p2.y });
      ow.push(lerp(w0, w2, t) + Math.sin(t * Math.PI) * (ws[i] - (w0 + w2) / 2));
    }
  }
  op.push(pts[pts.length - 1]);
  ow.push(ws[ws.length - 1]);
  return { pts: op, ws: ow };
}

// One closed outline around a centre line with a width at each point and round ends, so a
// limb fills, shades and outlines as a single shape with no seams at the joints.
function tubePath(c: C, pts: P[], ws: number[], dx = 0) {
  const n = pts.length;
  const L: P[] = [];
  const R: P[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[Math.max(0, i - 1)];
    const q = pts[Math.min(n - 1, i + 1)];
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const nx = -(q.y - p.y) / len;
    const ny = (q.x - p.x) / len;
    const h = ws[i] / 2;
    L.push({ x: pts[i].x + dx + nx * h, y: pts[i].y + ny * h });
    R.push({ x: pts[i].x + dx - nx * h, y: pts[i].y - ny * h });
  }
  const end = Math.atan2(pts[n - 1].y - pts[n - 2].y, pts[n - 1].x - pts[n - 2].x);
  const start = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
  c.beginPath();
  c.moveTo(L[0].x, L[0].y);
  for (let i = 1; i < n; i++) c.lineTo(L[i].x, L[i].y);
  c.arc(pts[n - 1].x + dx, pts[n - 1].y, ws[n - 1] / 2, end + Math.PI / 2, end - Math.PI / 2, true);
  for (let i = n - 1; i >= 0; i--) c.lineTo(R[i].x, R[i].y);
  c.arc(pts[0].x + dx, pts[0].y, ws[0] / 2, start - Math.PI / 2, start + Math.PI / 2, true);
  c.closePath();
}

// A limb through its joints (shoulder, elbow, wrist or hip, knee, ankle): an ink silhouette,
// the cloth, a shadow down the right side, a highlight down the left, a soft crease inside each
// bend and a cuff at the end.
function limb(c: C, pts: P[], ws: number[], col: string, ink: number, cuff?: string) {
  const base = hexOf(col);
  const sm = smoothLimb(pts, ws);
  tubePath(c, sm.pts, sm.ws.map((w) => w + ink));
  c.fillStyle = INK;
  c.fill();
  tubePath(c, sm.pts, sm.ws);
  c.fillStyle = base;
  c.fill();
  c.save();
  c.clip();
  const avg = sm.ws.reduce((t, w) => t + w, 0) / sm.ws.length;
  tubePath(c, sm.pts, sm.ws.map((w) => w * 0.55), avg * 0.34);
  c.fillStyle = mix(base, -45);
  c.globalAlpha = 0.55;
  c.fill();
  c.strokeStyle = mix(base, 70);
  c.globalAlpha = 0.45;
  c.lineWidth = 0.9;
  c.beginPath();
  sm.pts.forEach((p, i) => (i ? c.lineTo : c.moveTo).call(c, p.x - sm.ws[i] * 0.28, p.y));
  c.stroke();
  c.globalAlpha = 1;
  c.restore();
  // a crease on the inside of each bend, only when it actually bends
  c.strokeStyle = mix(base, -40);
  c.lineWidth = 0.6;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], j = pts[i], b = pts[i + 1];
    const bend = Math.abs(Math.atan2((j.x - a.x) * (b.y - j.y) - (j.y - a.y) * (b.x - j.x), (j.x - a.x) * (b.x - j.x) + (j.y - a.y) * (b.y - j.y)));
    if (bend < 0.35) continue;
    const ix = (a.x + b.x) / 2 - j.x, iy = (a.y + b.y) / 2 - j.y;
    const il = Math.hypot(ix, iy) || 1;
    const ox = (ix / il) * ws[i] * 0.3, oy = (iy / il) * ws[i] * 0.3;
    c.globalAlpha = Math.min(0.45, bend * 0.4);
    c.beginPath();
    c.moveTo(j.x + ox - oy * 0.8, j.y + oy + ox * 0.8);
    c.quadraticCurveTo(j.x + ox * 0.4, j.y + oy * 0.4, j.x + ox + oy * 0.8, j.y + oy - ox * 0.8);
    c.stroke();
  }
  c.globalAlpha = 1;
  if (cuff) {
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    const t = 0.78;
    const m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const w = ws[ws.length - 1] + 0.8;
    capsule(c, m, b, w, w);
    c.fillStyle = cuff;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 1;
    c.stroke();
  }
}

// ---------------------------------------------------------------- hands and feet
type HandKind = 'mitten' | 'claw3' | 'paw' | 'clamp' | 'tentacle' | 'glow';
// The thumb always faces the body's middle, so the two hands mirror each other.
function hand(c: C, p: P, dir: number, r: number, kind: HandKind, col: string) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(dir);
  c.scale(Math.sign(p.x * Math.cos(dir)) || 1, 1);
  c.strokeStyle = INK;
  c.lineWidth = 1.4;
  c.fillStyle = col;
  if (kind === 'glow') {
    const g = c.createRadialGradient(0, r * 0.6, 0, 0, r * 0.6, r * 3);
    g.addColorStop(0, 'rgba(255,250,210,0.8)');
    g.addColorStop(1, 'rgba(255,250,210,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, r * 0.6, r * 3, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = col;
  }
  if (kind === 'clamp') {
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(s * 1, 0);
      c.quadraticCurveTo(s * r * 1.3, r * 0.8, s * r * 0.5, r * 1.9);
      c.lineTo(s * r * 0.15, r * 1.5);
      c.quadraticCurveTo(s * r * 0.6, r * 0.8, 0, r * 0.4);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.fillStyle = '#8d97a8';
    c.beginPath();
    c.arc(0, 0, r * 0.75, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (kind === 'tentacle') {
    c.lineCap = 'round';
    for (const [lw, cc] of [[r * 1.2 + 2.4, INK], [r * 1.2, col]] as [number, string][]) {
      c.strokeStyle = cc;
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(r * 0.4, r * 2.2, r * 1.6, r * 1.8);
      c.quadraticCurveTo(r * 2.2, r * 1.2, r * 1.4, r * 1.1);
      c.stroke();
    }
    c.fillStyle = 'rgba(255,255,255,0.6)';
    for (const [sx, sy] of [[0.4, 1.4], [1.1, 1.85]]) {
      c.beginPath();
      c.arc(sx * r, sy * r, 0.45, 0, Math.PI * 2);
      c.fill();
    }
  } else {
    // palm, with a thumb on the inner side
    c.beginPath();
    c.ellipse(0, r * 0.7, r * 0.95, r * 1.05, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    if (kind === 'claw3') {
      for (const fx of [-0.6, 0, 0.6]) {
        c.beginPath();
        c.ellipse(fx * r, r * 1.75, r * 0.32, r * 0.55, fx * 0.4, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
    } else if (kind === 'paw') {
      c.fillStyle = '#3a2418';
      for (const fx of [-0.45, 0, 0.45]) {
        c.beginPath();
        c.arc(fx * r, r * 1.35, r * 0.2, 0, Math.PI * 2);
        c.fill();
      }
      c.beginPath();
      c.ellipse(0, r * 0.75, r * 0.38, r * 0.3, 0, 0, Math.PI * 2);
      c.fill();
    } else {
      c.beginPath();
      c.ellipse(-r * 0.85, r * 0.45, r * 0.35, r * 0.55, -0.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.strokeStyle = 'rgba(29,20,51,0.4)';
      c.lineWidth = 0.6;
      for (const fx of [-0.15, 0.25]) {
        c.beginPath();
        c.moveTo(fx * r, r * 1.2);
        c.lineTo(fx * r, r * 1.65);
        c.stroke();
      }
    }
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath();
    c.ellipse(-r * 0.3, r * 0.4, r * 0.25, r * 0.4, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

type FootKind = 'boot' | 'robot' | 'paw';
function foot(c: C, p: P, side: number, size: number, kind: FootKind, col: string, sole: string, pitch = 0) {
  c.save();
  c.translate(p.x, p.y);
  c.scale(side, 1);
  if (pitch) {
    // tip about the ankle, which sits above the heel
    c.translate(0, -size * 0.6);
    c.rotate(pitch);
    c.translate(0, size * 0.6);
  }
  c.strokeStyle = INK;
  c.lineWidth = 1.5;
  const base = hexOf(col);
  if (kind === 'robot') {
    c.fillStyle = base;
    c.beginPath();
    c.roundRect(-size * 0.7, -size * 0.85, size * 1.9, size * 0.85, [size * 0.3, size * 0.5, 1, 1]);
    c.fill();
    c.stroke();
    c.fillStyle = '#ffd166';
    c.fillRect(size * 0.6, -size * 0.6, size * 0.35, size * 0.25);
  } else {
    // shoe seen three-quarter: heel, rounded toe pointing outward, sole, a lace or seam
    c.fillStyle = base;
    c.beginPath();
    c.moveTo(-size * 0.75, -size * 0.2);
    c.quadraticCurveTo(-size * 0.8, -size * 1.15, 0, -size * 1.1);
    c.quadraticCurveTo(size * 0.5, -size * 1.05, size * 0.75, -size * 0.7);
    c.quadraticCurveTo(size * 1.35, -size * 0.6, size * 1.3, -size * 0.15);
    c.lineTo(-size * 0.75, -size * 0.15);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = sole || mix(base, -50);
    c.beginPath();
    c.roundRect(-size * 0.85, -size * 0.3, size * 2.25, size * 0.38, size * 0.18);
    c.fill();
    c.stroke();
    if (kind === 'paw') {
      c.strokeStyle = 'rgba(29,20,51,0.55)';
      c.lineWidth = 0.7;
      for (const fx of [0.6, 0.95]) {
        c.beginPath();
        c.moveTo(fx * size, -size * 0.75);
        c.lineTo(fx * size, -size * 0.35);
        c.stroke();
      }
    } else {
      c.strokeStyle = mix(base, 70);
      c.globalAlpha = 0.7;
      c.lineWidth = 0.7;
      for (const k of [0, 1]) {
        c.beginPath();
        c.moveTo(-size * 0.05 + k * size * 0.3, -size * 0.95 + k * size * 0.12);
        c.lineTo(size * 0.25 + k * size * 0.3, -size * 0.8 + k * size * 0.12);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath();
    c.ellipse(-size * 0.1, -size * 0.85, size * 0.35, size * 0.12, -0.2, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

// Quill stands on four curling tentacles.
function tentacles(c: C, hipY: number, col: string, spread: number, phase = 0) {
  const base = hexOf(col);
  const legs: [number, number, number][] = [[-1, 1, 0.9], [-0.35, 0.5, 1], [0.35, -0.5, 1], [1, -1, 0.9]];
  c.lineCap = 'round';
  for (const [lw, cc] of [[5.4, INK], [3.2, base]] as [number, string][]) {
    for (const [ox, curl, k] of legs) {
      c.strokeStyle = cc;
      c.lineWidth = lw * k;
      c.beginPath();
      // each tentacle rolls its tip in turn as it steps
      const w = Math.sin(phase + ox * 2.4);
      const up = Math.max(0, w) * 2.2;
      c.moveTo(ox * 4, hipY);
      c.bezierCurveTo(ox * 5, hipY * 0.5, ox * spread, -1 - up, ox * spread + curl * -3, -2.5 - up);
      c.quadraticCurveTo(ox * spread + curl * (-6 - w), -4.5 - up, ox * spread + curl * (-4.5 - w * 0.8), -6 - up * 0.6);
      c.stroke();
    }
  }
  c.fillStyle = 'rgba(255,220,240,0.8)';
  for (const [ox] of legs) {
    for (const t of [0.45, 0.7]) {
      c.beginPath();
      c.arc(ox * (4 + (spread - 4) * t), hipY * (1 - t) - 1, 0.6, 0, Math.PI * 2);
      c.fill();
    }
  }
}

// ---------------------------------------------------------------- species and builds
const SPECIES: Record<string, { hand: HandKind; skin: string | null; feet: FootKind | 'tentacles'; handR?: number; helmet?: boolean }> = {
  zib: { hand: 'claw3', skin: '#8ee07a', feet: 'boot' },
  pip: { hand: 'clamp', skin: '#c7ced8', feet: 'robot' },
  mason: { hand: 'mitten', skin: '#e8b48a', feet: 'boot' },
  quill: { hand: 'tentacle', skin: '#b48be8', feet: 'tentacles' },
  grizz: { hand: 'paw', skin: '#8a5a3a', feet: 'paw', handR: 1.15 },
  fenn: { hand: 'paw', skin: '#e8742c', feet: 'boot' },
  lumi: { hand: 'glow', skin: '#fff6c4', feet: 'boot', helmet: true },
  vex: { hand: 'mitten', skin: null, feet: 'boot' },
  navigator: { hand: 'glow', skin: '#c9faff', feet: 'boot' },
  ela: { hand: 'mitten', skin: '#f0b892', feet: 'boot' },
  wallace: { hand: 'mitten', skin: '#e0a07c', feet: 'boot' },
  nim: { hand: 'claw3', skin: '#c9a6ff', feet: 'boot' },
};

interface Build {
  ink: number;
  top: number; // torso top (y)
  bottom: number; // torso bottom
  half: number; // shoulder half-width
  waist: number; // waist as a share of the shoulders
  hip: number;
  chest: number; // chest fullness, a share of the shoulders
  legs: { hip: P; knee: P; ankle: P; ws: number[] }[];
  arms: { sh: P; el: P; wr: P; ws: number[]; dir: number }[];
  head: number; // head centre y
  footSize: number;
  handR: number;
  legLen: number;
  headSize: number;
}

// Each resident's build, in body units (feet on y = 0). leg: hip to ankle; torso: hips to
// shoulders; half: shoulder half-width; waist, hip and chest are shares of the shoulders
// (a waist over 1 is a belly); limb scales arm and leg thickness; foot and hand scale those.
// head scales the head picture (1 = full size).
interface Shape { leg: number; torso: number; half: number; waist: number; hip: number; chest: number; limb: number; foot?: number; hand?: number; neck?: number; head?: number }
const SHAPES: Record<string, Shape> = {
  zib: { leg: 12, torso: 21, half: 10.5, waist: 1.02, hip: 0.95, chest: 1, limb: 0.95, neck: 10 },
  pip: { leg: 13.5, torso: 23, half: 12.5, waist: 0.95, hip: 0.88, chest: 1, limb: 1 },
  mason: { leg: 15, torso: 27, half: 13.8, waist: 1, hip: 0.9, chest: 1.08, limb: 1.15, foot: 1.1, hand: 1.1 },
  quill: { leg: 13, torso: 23, half: 11, waist: 0.78, hip: 0.85, chest: 1, limb: 0.9 },
  grizz: { leg: 15, torso: 28, half: 15, waist: 1.02, hip: 0.92, chest: 1.1, limb: 1.3, foot: 1.2, hand: 1.15 },
  fenn: { leg: 19, torso: 24, half: 11, waist: 0.66, hip: 0.74, chest: 1.02, limb: 0.85, foot: 0.95 },
  lumi: { leg: 16, torso: 21, half: 9.6, waist: 0.7, hip: 0.84, chest: 1, limb: 0.8, foot: 0.85, hand: 0.9, head: 0.8 },
  vex: { leg: 19, torso: 26, half: 12.3, waist: 0.62, hip: 0.72, chest: 1.07, limb: 1, head: 0.9 },
  navigator: { leg: 19, torso: 27, half: 11.5, waist: 0.75, hip: 0.8, chest: 1, limb: 1 },
  ela: { leg: 16, torso: 23, half: 10.5, waist: 0.8, hip: 0.9, chest: 1, limb: 0.9, foot: 0.95 },
  wallace: { leg: 14, torso: 26, half: 13, waist: 1.08, hip: 0.95, chest: 1.05, limb: 1.1, foot: 1.1, hand: 1.05 },
  nim: { leg: 11, torso: 20, half: 10, waist: 0.9, hip: 0.9, chest: 1, limb: 0.85, foot: 0.85, head: 1.05 },
};

function buildOf(id: string): Build {
  const s = SHAPES[id] ?? SHAPES.vex;
  const ankleY = -2.6;
  const hipY = ankleY - s.leg;
  const bottom = hipY + 0.5;
  const top = bottom - s.torso;
  const hx = s.half * s.hip * 0.42;
  const arm = s.torso * 0.66;
  const lw = [6.6, 5.2, 4.2].map((w) => w * s.limb);
  // arms thicken with a bigger build at half the rate legs do, so a stocky figure keeps
  // sleeves narrower than its body's edge
  const aw = [5.6, 4.6, 3.9].map((w) => w * (1 + (s.limb - 1) * 0.5));
  return {
    ink: 2.2, top, bottom, half: s.half, waist: s.waist, hip: s.hip, chest: s.chest,
    legs: [-1, 1].map((d) => ({ hip: { x: d * hx, y: hipY }, knee: { x: d * (hx + 0.5), y: hipY + s.leg * 0.53 }, ankle: { x: d * (hx + 1.1), y: ankleY }, ws: lw })),
    // hanging arms clear the chest at the elbow and fall back in a little at the wrist, relaxed
    arms: [-1, 1].map((d) => ({ sh: { x: d * (s.half - 0.9), y: top + 4.5 }, el: { x: d * (s.half * Math.max(1, s.chest) + aw[1] * 0.5 + 0.6), y: top + 4.5 + arm * 0.5 }, wr: { x: d * (s.half * Math.max(1, s.chest) + aw[2] * 0.5), y: top + 4.5 + arm }, ws: aw, dir: -d * 0.12 })),
    head: top - (s.neck ?? 11), footSize: 5 * (s.foot ?? 1), handR: 2.7 * (s.hand ?? 1), legLen: s.leg, headSize: 72 * (s.head ?? 1),
  };
}
const builds = new Map<string, Build>();
const build = (id: string) => builds.get(id) ?? builds.set(id, buildOf(id)).get(id)!;

// The walk. stride: a step's length as a share of the leg; lift: how high a foot swings as a
// share of the leg; bob: how far the body rises over each planted foot; armSwing: radians each
// arm swings either way; turn: how much narrower the body gets when turned to walk.
const WALK = { stride: 0.9, lift: 0.28, bob: 1.9, armSwing: 0.6, turn: 0.2, lead: 0.8 };
// Body language. lean: radians the upper body tips into the walk; rock: how far it rocks over
// each step; headTilt: the head's own rock per step. Standing still: breathe is how far the chest
// rises on each breath (body units, one breath every 2.9 seconds); sway, a slow side-to-side lean
// in radians (one every 7 seconds); look, the head's idle tilt.
// The wave: upper is the upper arm's lift above level, lean the forearm's tilt outwards from
// upright and rock how far it swings either way (all radians).
const WAVE = { upper: 0.55, lean: 0.18, rock: 0.32 };
const MOTION = { lean: 0.07, rock: 0.04, headTilt: 0.06, breathe: 0.8, sway: 0.03, look: 0.05 };

// How far one step carries a resident, in body units, so the colony can advance the walk by
// distance walked and planted feet never slide.
export function strideOf(id: string) {
  return build(id).legLen * WALK.stride;
}

// The torso in the outfits' own space (shoulders ±10.5 at y -39.5, hips at y -15):
// sloped shoulders, a fuller chest, a waist (or belly) and hips, all curves.
function organicTorso(b: Build) {
  return (c: C, wide: number, low: number) => {
    const sh = 10.5 + wide;
    const ch = sh * b.chest;
    const wa = sh * b.waist;
    const hp = sh * b.hip + wide * 0.3;
    const bot = -15 + low;
    c.moveTo(-4.5, -39.5);
    c.quadraticCurveTo(0, -40.6, 4.5, -39.5);
    c.bezierCurveTo(7.5, -39.4, sh, -38.6, sh, -35.5);
    c.bezierCurveTo(ch, -32, ch, -30, wa + 0.6, -25.5);
    c.bezierCurveTo(wa - 0.3, -22.5, hp, -19, hp, bot + 1.5);
    c.quadraticCurveTo(hp - 0.4, bot, hp - 2.6, bot);
    c.quadraticCurveTo(0, bot + 0.9, -hp + 2.6, bot);
    c.quadraticCurveTo(-hp + 0.4, bot, -hp, bot + 1.5);
    c.bezierCurveTo(-hp, -19, -wa + 0.3, -22.5, -wa - 0.6, -25.5);
    c.bezierCurveTo(-ch, -30, -ch, -32, -sh, -35.5);
    c.bezierCurveTo(-sh, -38.6, -7.5, -39.4, -4.5, -39.5);
    c.closePath();
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpP = (a: P, b: P, t: number): P => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
const TAU = Math.PI * 2;

// Two-bone reach: the knee (or elbow) for a hip at h and an ankle at a, with bone lengths l1
// and l2, bending towards +x when `bend` is positive. The ankle is pulled in if out of reach.
function reach(h: P, a: P, l1: number, l2: number, bend: number) {
  let dx = a.x - h.x;
  let dy = a.y - h.y;
  let d = Math.hypot(dx, dy) || 0.001;
  const max = (l1 + l2) * 0.999;
  if (d > max) {
    a = { x: h.x + (dx / d) * max, y: h.y + (dy / d) * max };
    dx = a.x - h.x;
    dy = a.y - h.y;
    d = max;
  }
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  const bx = h.x + (dx / d) * k;
  const by = h.y + (dy / d) * k;
  const k1 = { x: bx - (dy / d) * off, y: by + (dx / d) * off };
  const k2 = { x: bx + (dy / d) * off, y: by - (dx / d) * off };
  return { joint: (k1.x - k2.x) * bend >= 0 ? k1 : k2, end: a };
}

interface Leg { hip: P; knee: P; ankle: P; ground: number; pitch: number; toe: number }

// One leg at walk phase u (0 to 2π): planted from 0 to π, sliding back under the body at the
// walking speed; then lifted and swung forward, heel first off the ground, toe up to land.
function legPose(b: Build, i: number, u: number, turn: number, bob: number, shift: number, cy: number, side: number): Leg {
  const L = b.legs[i];
  const out = (i ? 1 : -1) * (cy < 0 ? -1 : 1);
  const S = b.legLen * WALK.stride;
  let fx: number;
  let lift = 0;
  let pitch: number;
  if (u < Math.PI) {
    fx = S / 2 - (S * u) / Math.PI;
    // heel strike flattens out, then the heel rises before push-off
    pitch = -0.25 * Math.max(0, 1 - u / (Math.PI * 0.15)) + 0.4 * Math.max(0, (u - Math.PI * 0.7) / (Math.PI * 0.3));
  } else {
    const s = (u - Math.PI) / Math.PI;
    fx = -S / 2 + S * s * s * (3 - 2 * s);
    lift = Math.sin(s * Math.PI) * b.legLen * WALK.lift;
    pitch = 0.4 * (1 - s) * (1 - s) - 0.25 * s * s;
  }
  // turned, the hips and feet close up towards the middle as one leg comes in front of the other
  const hip0 = { x: L.hip.x * cy, y: L.hip.y };
  const hipW = { x: L.hip.x * cy + shift, y: L.hip.y + bob };
  const hip = lerpP(hip0, hipW, turn);
  const ankleW = { x: hipW.x + fx, y: L.ankle.y - lift };
  const ankle0 = lerpP({ x: L.ankle.x * cy, y: L.ankle.y }, ankleW, turn);
  const l1 = Math.hypot(L.knee.x - L.hip.x, L.knee.y - L.hip.y);
  const l2 = Math.hypot(L.ankle.x - L.knee.x, L.ankle.y - L.knee.y);
  const r = reach(hip, ankle0, l1, l2, side > 0.35 ? 1 : out);
  return { hip, knee: r.joint, ankle: r.end, ground: r.end.y - L.ankle.y, pitch: pitch * turn, toe: side > 0.5 ? 1 : out };
}

// The torso's outfit (whatever goes under it, the body and the collar, with its shading)
// painted flat once per resident from the front and from the back, in outfit space, so it can
// be turned (see turning.ts). TORSO_BOX is the outfit-space area painted, TORSO_PX pixels per unit.
const TORSO_BOX = { x: -18, y: -50, w: 36, h: 54 };
const TORSO_PX = 4;
const torsos = new Map<string, Views>();
function torsoViews(id: string, look: Look, b: Build): Views {
  let v = torsos.get(id);
  if (!v) {
    const gown = !!look.noLegs;
    const paint = (back: boolean) => {
      const cv = document.createElement('canvas');
      cv.width = TORSO_BOX.w * TORSO_PX;
      cv.height = TORSO_BOX.h * TORSO_PX;
      const c = cv.getContext('2d')!;
      c.scale(TORSO_PX, TORSO_PX);
      c.translate(-TORSO_BOX.x, -TORSO_BOX.y);
      c.lineJoin = 'round';
      c.lineCap = 'round';
      if (!back && look.under) look.under(c);
      (back && look.back ? look.back : look.body)(c);
      // shading: a shadow down the right side, light on the left
      c.save();
      c.beginPath();
      gown ? gownShape(c) : organicTorso(b)(c, 0, 0);
      c.clip();
      const sh = c.createLinearGradient(-12, 0, 12, 0);
      sh.addColorStop(0, 'rgba(255,255,255,0.16)');
      sh.addColorStop(0.35, 'rgba(255,255,255,0)');
      sh.addColorStop(0.62, 'rgba(29,20,51,0)');
      sh.addColorStop(1, 'rgba(29,20,51,0.36)');
      c.fillStyle = sh;
      c.fillRect(-20, -45, 40, 50);
      // shade under the chest (or the shoulder blades) and a fold at each side of the waist
      c.strokeStyle = 'rgba(29,20,51,0.25)';
      c.lineWidth = 0.8;
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(s * 7.5, -29);
        c.quadraticCurveTo(s * 5.5, -25.5, s * 6.5, -21.5);
        c.stroke();
      }
      c.restore();
      if (!back && look.collar) look.collar(c);
      return cv;
    };
    setTorso(organicTorso(b));
    v = { front: paint(false), back: paint(true) };
    setTorso(null);
    torsos.set(id, v);
  }
  return v;
}

// How deep a torso is for its width, as it turns side-on.
const TORSO_DEEP = 0.62;

// One resident. `turn` is how far into the walk they are (0 standing, 1 striding); `yaw` is the
// way they face: 0 towards you, PI/2 to the right, -PI/2 to the left, PI away from you.
function figure(out: C, id: string, look: Look, b: Build, head: Views, phase: number, turn: number, wave: number, idle: IdlePhase, yaw = 0) {
  const sp = SPECIES[id];
  const gown = !!look.noLegs;
  const t = Math.max(0, Math.min(1, turn));
  let Y = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  const mirror = Y < 0;
  Y = Math.abs(Y);
  const cy = Math.cos(Y);
  const side = Math.sin(Y);
  out.save();
  if (mirror) out.scale(-1, 1);
  out.fillStyle = 'rgba(20,40,30,0.25)';
  out.beginPath();
  out.ellipse(0, 0.5, b.half + 3, 3.4, 0, 0, Math.PI * 2);
  out.fill();
  // the body is painted on a layer of its own and goes down over a thicker ink rim, to match the
  // head's outline
  const unit = Math.hypot(out.getTransform().a, out.getTransform().b);
  let c = layer(0, out);
  setTorso(organicTorso(b));
  // the body rises over each planted foot and leans its weight a little forward
  const still = 1 - t;
  const breath = (0.5 - 0.5 * Math.cos(idle.breath * TAU)) * MOTION.breathe * still;
  const bob = -Math.abs(Math.sin(phase)) * WALK.bob * t - breath;
  const shift = WALK.lead * t;
  const top = b.top + bob;
  const bottom = b.bottom + bob;
  // outfit space (shoulders ±10.5, y -39.5 to -15) mapped onto this build's torso
  const sx = b.half / 10.5;
  const sy = gown ? (-2 - top) / 37.5 : (bottom - top) / 24.5;
  const inOutfit = (f: () => void) => {
    c.save();
    c.translate(shift, top);
    c.scale(sx * (side > 0.5 ? 0.8 : 1), sy);
    c.translate(0, 39.5);
    f();
    c.restore();
  };
  c.lineJoin = 'round';

  // legs and feet; turned, the far leg (drawn first) is in shadow
  const legs = [0, 1].map((i) => legPose(b, i, (((phase + (i ? 0 : Math.PI)) % TAU) + TAU) % TAU, t, bob, shift, cy, side));
  const order = side > 0.3 ? [1, 0] : [0, 1];
  const footKind = sp.feet === 'robot' ? 'robot' : sp.feet === 'paw' ? 'paw' : 'boot';
  const far = (col: string, i: number) => (i === 1 && side > 0.3 ? mix(hexOf(col), -30 * side) : col);
  if (!gown) {
    if (sp.feet === 'tentacles') tentacles(c, b.legs[0].hip.y + 2 + bob, sp.skin!, b.half * 0.62 * (0.6 + 0.4 * Math.abs(cy)), phase * 2);
    else {
      for (const i of order) {
        const Lg = legs[i];
        limb(c, [Lg.hip, Lg.knee, Lg.ankle], b.legs[i].ws, far(look.legs ?? '#3a3f5c', i), b.ink);
        foot(c, { x: Lg.ankle.x, y: Lg.ground }, Lg.toe, b.footSize, footKind, far(look.boots ?? '#4a3328', i), look.sole ?? '', Lg.pitch);
      }
    }
  } else {
    // only the toes peek out under a gown, taking half-length steps
    for (const i of order) {
      const Lg = legs[i];
      const x = lerp(b.legs[i].ankle.x * 0.8 * cy, shift + (Lg.ankle.x - shift) * 0.5, t);
      foot(c, { x, y: Lg.ground * 0.5 }, Lg.toe, b.footSize * 0.85, 'boot', far(look.boots ?? '#2a2148', i), '', Lg.pitch * 0.5);
    }
  }

  // the upper body leans into the walk and rocks over each step; standing, it sways slowly
  const tilt = (MOTION.lean + Math.sin(phase * 2) * MOTION.rock) * t + Math.sin(idle.sway * TAU) * MOTION.sway * still;
  const pivot = { x: shift, y: b.legs[0].hip.y + bob };
  c.save();
  c.translate(pivot.x, pivot.y);
  c.rotate(tilt);
  c.translate(-pivot.x, -pivot.y);

  // arms: each swings opposite its own leg; turned, the shoulders close in and the far arm
  // goes behind the body
  const hr = b.handR * (sp.handR ?? 1);
  const arms = b.arms.map((A, i) => {
    const u = phase + (i ? 0 : Math.PI);
    const swing = -Math.cos(u) * WALK.armSwing * t;
    const sh = { x: A.sh.x * cy + shift * t, y: A.sh.y + bob };
    const lu = Math.hypot(A.el.x - A.sh.x, A.el.y - A.sh.y);
    const ll = Math.hypot(A.wr.x - A.el.x, A.wr.y - A.el.y);
    const elW = { x: sh.x + Math.sin(swing) * lu, y: sh.y + Math.cos(swing) * lu };
    const fore = swing * 1.2 + 0.5 * t;
    const wrW = { x: elW.x + Math.sin(fore) * ll, y: elW.y + Math.cos(fore) * ll };
    const el0 = { x: sh.x + (A.el.x - A.sh.x) * cy, y: A.el.y + bob };
    const wr0 = { x: sh.x + (A.wr.x - A.sh.x) * cy, y: A.wr.y + bob };
    const dir0 = cy >= 0 ? A.dir : Math.PI - A.dir;
    return { ...A, sh, el: lerpP(el0, elW, t), wr: lerpP(wr0, wrW, t), dir: lerp(dir0, -fore, t) };
  });
  if (wave > 0) {
    // a wave with the arm's own lengths: the upper arm raised out and up (WAVE.upper radians
    // above level), the forearm near upright, rocking side to side from the elbow
    const A0 = b.arms[0];
    const sh = arms[0].sh;
    const lu = Math.hypot(A0.el.x - A0.sh.x, A0.el.y - A0.sh.y);
    const ll = Math.hypot(A0.wr.x - A0.el.x, A0.wr.y - A0.el.y);
    const el = { x: sh.x - Math.cos(WAVE.upper) * lu, y: sh.y - Math.sin(WAVE.upper) * lu };
    const th = WAVE.lean + Math.sin(wave * 9) * WAVE.rock;
    const wr = { x: el.x - Math.sin(th) * ll, y: el.y - Math.cos(th) * ll };
    arms[0] = { ...arms[0], el, wr, dir: Math.PI - th };
  }
  const handCol = sp.hand === 'mitten' && !sp.skin ? look.hands ?? '#f4f1ea' : sp.skin ?? look.hands ?? '#f4f1ea';
  const sleeve = look.sleeve ?? '#888888';
  const behind = side > 0.5 && wave <= 0;
  // seen from behind the hands are in front of the body, out of sight: the forearms angle in and
  // pass behind it
  const backView = cy < -0.3 && wave <= 0;
  const grip = arms.map((A) => A.wr);
  if (backView) {
    const k = Math.min(1, (-cy - 0.3) / 0.4) * 0.85;
    for (const A of arms) A.wr = { x: lerp(A.wr.x, A.sh.x * 0.2, k), y: A.wr.y };
  }
  // each sleeve takes the shade of the chest edge beside it: lit on one side, shaded on the other
  const armCol = (i: number) => {
    const col = far(sleeve, i);
    if (hexOf(sleeve) === '#888888') return col;
    const lit = (arms[i].sh.x < shift * t ? 16 : -22) * Math.abs(cy);
    return mix(hexOf(col), lit);
  };
  // a hanging arm starts a little in and below the shoulder point, so the shoulder slopes into it
  const armTop = (A: (typeof arms)[number]) => {
    const out = Math.sign(A.sh.x - shift * t) || 1;
    return { x: A.sh.x - out * A.ws[0] * 0.12, y: A.sh.y + A.ws[0] * 0.22 };
  };
  const drawArm = (i: number) => {
    const A = arms[i];
    const col = armCol(i);
    limb(c, [i === 0 && wave > 0 ? A.sh : armTop(A), A.el, A.wr], A.ws, col, b.ink, hexOf(sleeve) === '#888888' ? undefined : mix(hexOf(col), -35));
    if (!backView) hand(c, A.wr, A.dir, hr, sp.hand, far(handCol, i));
  };
  // the staff stays in the left hand, which is the near one when the figure is mirrored; while
  // that hand is out of sight (the far side, or from behind) the staff stands behind the body
  // where it was gripped, its shaft and orb showing beside it
  const sArm = mirror && wave <= 0 ? 0 : 1;
  const staffBack = look.staff && (backView || (sArm === 1 && behind));
  const staffIn = () => {
    const A = arms[sArm];
    staff(c, A.wr);
    hand(c, A.wr, A.dir, hr, sp.hand, far(handCol, sArm));
  };
  // side-on, the far arm stays hidden behind the body even as it swings
  const profile = side > 0.85;
  if (behind || backView) {
    if (!profile) drawArm(1);
    if (backView) drawArm(0);
    if (staffBack) staff(c, grip[sArm]);
  }

  // the torso in its outfit, turned to face the same way
  c.save();
  c.translate(shift, top);
  c.scale(sx, sy);
  c.translate(0, 39.5);
  const tv = torsoViews(id, look, b);
  drawTurned(c, mirror ? forLeft(tv) : tv, Y, TORSO_BOX.x, TORSO_BOX.y, TORSO_BOX.w, TORSO_BOX.h, TORSO_DEEP);
  c.restore();

  const front = backView ? [] : behind ? [0] : [0, 1];
  for (const i of front) drawArm(i);
  // shoulders: the torso's top line slopes down from the neck into the arm's outer edge, with no
  // line between sleeve and chest; the sleeve colour fades into the chest
  for (const i of front) {
    const A = arms[i];
    const out = Math.sign(A.sh.x - shift * t) || (i ? 1 : -1);
    const r = A.ws[0] / 2;
    const col = armCol(i);
    const S = i === 0 && wave > 0 ? A.sh : armTop(A);
    const n = parseInt(hexOf(col).slice(1), 16);
    const clear = `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},0)`;
    // turned, the shoulders close in and the join shortens with them
    const face = Math.max(0.35, Math.abs(cy));
    const solid = S.x - out * (r + b.ink / 2 + 0.2);
    const inner = solid - out * r * 0.4 * face;
    const fill = c.createLinearGradient(inner, 0, solid, 0);
    fill.addColorStop(0, clear);
    fill.addColorStop(1, hexOf(col));
    c.fillStyle = fill;
    if (i === 0 && wave > 0) {
      // a raised arm only loses its outline where it lies over the body
      c.fillRect(Math.min(inner, S.x), S.y - r * 0.7, Math.abs(S.x - inner), r * 1.5);
      continue;
    }
    const top = A.sh.y - r - b.ink / 4;
    const from = S.x - out * r * 1.9 * face;
    const kx = S.x - out * r * 0.2;
    const ky = top + r * 0.12;
    const ex = S.x + out * r * 0.55;
    const ey = S.y - r * 0.84 - b.ink / 4;
    c.beginPath();
    c.moveTo(inner, top);
    c.lineTo(from, top);
    c.quadraticCurveTo(kx, ky, ex, ey);
    c.lineTo(S.x + out * r * 0.5, S.y + r * 0.1);
    c.lineTo(inner, S.y + r * 0.1);
    c.closePath();
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = b.ink / 2;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(from, top);
    c.quadraticCurveTo(kx, ky, ex, ey);
    c.stroke();
  }
  // the head turns with the body a little ahead of it, and lags the bob slightly
  const m = c.getTransform();
  c.restore();
  drawRimmed(out, c.canvas, BODY_RIM * unit, 1, THIN * unit);
  c = out;
  c.save();
  c.setTransform(m);
  const hb = -Math.abs(Math.sin(phase - 0.35)) * WALK.bob * t;
  // a smaller head drops a little so its chin still meets the collar
  const hs = b.headSize;
  const hx = shift * 1.6;
  const hy = b.head + hb + (72 - hs) * 0.3;
  const nod = Math.sin(phase - 0.35) * MOTION.headTilt * t + Math.sin(idle.look * TAU) * MOTION.look * still;
  c.save();
  c.translate(hx, hy + hs * 0.3);
  c.rotate(nod);
  // a glass bubble helmet sealed to a collar ring on the shoulders: tinted glass behind the head,
  // then its shine, rim and ring over it
  const hr2 = hs * 0.238;
  const hcy = -hs * 0.37;
  const ring = hcy + hs * 0.192;
  const bubble = () => {
    const a0 = Math.asin((ring - hcy) / hr2);
    c.beginPath();
    c.arc(0, hcy, hr2, a0, Math.PI - a0, true);
    c.closePath();
  };
  if (sp.helmet) {
    c.fillStyle = 'rgba(150,215,255,0.28)';
    bubble();
    c.fill();
  }
  drawSnapped(c, mirror ? forLeft(head) : head, Y, -hs / 2, -hs * 0.8, hs, hs);
  if (look.hat) {
    // the head picture is 72 across with the 16-wide head drawn at 11/8 scale in its middle;
    // a figure flipped to face left gets the hat drawn for that side, then flipped with it
    const u = (hs / 72) * (11 / 8);
    // the hat turns with the head: the same drawn angle, narrowed the same way near a swap
    const hv = snapYaw(Y, !!head.side);
    c.save();
    c.translate(0, -hs * 0.3);
    c.scale(hv.sx, 1);
    look.hat(c, hv.at, u, mirror);
    c.restore();
  }
  if (sp.helmet) {
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.lineWidth = hs * 0.016;
    c.beginPath();
    c.arc(0, hcy, hr2 * 0.82, Math.PI * 1.08, Math.PI * 1.34);
    c.stroke();
    c.beginPath();
    c.arc(0, hcy, hr2 * 0.82, Math.PI * 1.4, Math.PI * 1.45);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.beginPath();
    c.arc(0, hcy, hr2 * 0.84, Math.PI * 0.02, Math.PI * 0.16);
    c.stroke();
    c.strokeStyle = INK;
    c.lineWidth = b.ink;
    bubble();
    c.stroke();
    const half = Math.sqrt(hr2 * hr2 - (ring - hcy) ** 2) + hs * 0.012;
    c.fillStyle = '#ffd166';
    c.lineWidth = b.ink * 0.7;
    c.beginPath();
    c.roundRect(-half, ring - hs * 0.018, half * 2, hs * 0.052, hs * 0.02);
    c.fill();
    c.stroke();
  }
  c.restore();
  // the mantle and, in front, the staff and the hand gripping it go over the head, with their own rim
  const staffFront = look.staff && !staffBack;
  if (look.over || staffFront) {
    c = layer(1, out);
    if (look.over) inOutfit(() => look.over!(c));
    if (staffFront) staffIn();
    drawRimmed(out, c.canvas, BODY_RIM * unit, 1, THIN * unit);
  }
  out.restore();
  setTorso(null);
  out.restore();
}

// Extra ink round a figure's body, in figure units, on top of each part's own line.
const BODY_RIM = 1;
// Parts narrower than twice this, in figure units, get no extra ink: little sparkles and the like.
const THIN = 1.5;
// Two scratch layers the size of the picture being painted, cleared, carrying its current transform.
const layers: HTMLCanvasElement[] = [];
function layer(k: number, on: C): C {
  let cv = layers[k];
  if (!cv) cv = layers[k] = document.createElement('canvas');
  const w = on.canvas.width;
  const h = on.canvas.height;
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.setTransform(on.getTransform());
  return g;
}

// A wooden staff gripped at p, its foot near the ground and a glowing orb above the hand.
function staff(c: C, p: P) {
  const top = { x: p.x + 1.2, y: p.y - 34 };
  tube(c, p.x - 0.4, Math.min(-1.5, p.y + 22), top.x, top.y, 2.2, '#8a5a3a');
  const og = c.createRadialGradient(top.x, top.y - 3, 0, top.x, top.y - 3, 9);
  og.addColorStop(0, 'rgba(201,250,255,0.9)');
  og.addColorStop(1, 'rgba(201,250,255,0)');
  c.fillStyle = og;
  c.beginPath();
  c.arc(top.x, top.y - 3, 9, 0, Math.PI * 2);
  c.fill();
  fillPath(c, () => {
    c.moveTo(top.x - 4, top.y + 0.5);
    c.quadraticCurveTo(top.x, top.y + 3.5, top.x + 4, top.y + 0.5);
    c.lineTo(top.x + 3, top.y + 2.5);
    c.quadraticCurveTo(top.x, top.y + 4.5, top.x - 3, top.y + 2.5);
    c.closePath();
  }, '#ffd166', 1);
  dot(c, top.x, top.y - 3, 3.6, '#9ff0ff', 1.3);
}

function gownShape(c: C) {
  c.moveTo(-10, -40);
  c.quadraticCurveTo(0, -41.5, 10, -40);
  c.quadraticCurveTo(13, -39, 13, -33);
  c.quadraticCurveTo(15, -18, 17, -1.5);
  c.quadraticCurveTo(0, 2, -17, -1.5);
  c.quadraticCurveTo(-15, -18, -13, -33);
  c.quadraticCurveTo(-13, -39, -10, -40);
  c.closePath();
}

// A resident at the origin, feet on y = 0, facing +x when turned. `phase` is the walk (one
// full cycle, a step with each foot, per 2π); `turn` (0 to 1) goes from facing you, standing,
// to turned three-quarters and walking; `wave` (0 to 1.2) raises the left hand.
// hasOutfit is false for anyone without an outfit here.
export function hasOutfit(id: string) {
  return id in LOOKS && id in SPECIES;
}
// `time` (seconds) drives breathing and idle sway; give each resident its own offset so they
// don't move in step.
export function drawResident(c: C, id: string, head: Views, phase: number, turn: number, wave: number, time = 0, yaw = 0) {
  figure(c, id, LOOKS[id], build(id), head, phase, turn, wave, idlePhase(time), yaw);
}

// Where a standing resident is in each idle loop, 0 to 1: one breath every 2.9 seconds, a side
// to side sway every 7 and a head tilt every 5.3.
export interface IdlePhase { breath: number; sway: number; look: number }
const frac = (v: number) => v - Math.floor(v);
export function idlePhase(time: number): IdlePhase {
  return { breath: frac(time / 2.9), sway: frac(time / 7), look: frac(time / 5.3 + 1 / TAU) };
}

// How far a standing figure's breath lifts it (body units) and its sway leans it (radians), with
// `still` 1 when standing and 0 when walking. The colony applies these to a stamped pose.
export function idleBody(idle: IdlePhase, still: number) {
  return { rise: (0.5 - 0.5 * Math.cos(idle.breath * TAU)) * MOTION.breathe * still, lean: Math.sin(idle.sway * TAU) * MOTION.sway * still };
}

// The same figure from idle loop positions instead of a time, so a pose can be painted once and reused.
export function drawResidentAt(c: C, id: string, head: Views, phase: number, turn: number, wave: number, idle: IdlePhase, yaw = 0) {
  figure(c, id, LOOKS[id], build(id), head, phase, turn, wave, idle, yaw);
}
