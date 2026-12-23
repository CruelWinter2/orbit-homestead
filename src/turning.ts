// Turning a flat picture round: a head or torso painted from the front (and, where drawn, from
// the back and the right side) is wrapped onto a ball and turned about its upright axis. Each
// row of pixels wraps round its own width, so a round head stays round and a hat brim turns
// like a disc. As the ball turns, the near side slides across and narrows, the far side goes
// round out of sight and the next picture comes into view, so a turn shows every angle in
// between instead of swapping pictures.

import { INK } from './sprites';

type C = CanvasRenderingContext2D;
type Img = HTMLCanvasElement;

// The pictures of one head or torso, all the same size and centred the same way. `side`
// faces right.
export interface Views { front: Img; back?: Img; side?: Img }

// A picture's pixels and, for each row, how far its paint reaches from the centre line.
interface Wrap { px: Uint8ClampedArray; w: number; h: number; reach: Float32Array }
const wraps = new WeakMap<Img, Wrap>();
function wrapOf(img: Img): Wrap {
  let wr = wraps.get(img);
  if (!wr) {
    const w = img.width;
    const h = img.height;
    const px = img.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
    const reach = new Float32Array(h);
    const cx = w / 2;
    for (let y = 0; y < h; y++) {
      let r = 0;
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3] > 6) r = Math.max(r, Math.abs(x + 0.5 - cx) + 0.5);
      }
      reach[y] = r;
    }
    wr = { px, w, h, reach };
    wraps.set(img, wr);
  }
  return wr;
}

// One picture turned by `d` radians, written into `out` (same size). Each row is a slice of the
// ball: the bulge is a parabola rather than a circle, so paint near a picture's edge never
// stretches more than about twice over as it comes round. `deep` is the ball's depth over its
// width. Only paint facing you is written. `trail` (0 to 1) fades out the band of paint along
// the edge that is coming round into view, where the drawing's own outline would otherwise
// show inside the head; the neighbouring picture underneath covers that band.
// With `smear` the band keeps its cover but takes its colour from just inside it instead, for
// pictures with no neighbour to lie underneath.
// `mask`, if given, receives the outline of the turned picture with no fading, as alpha alone.
function turn(wr: Wrap, d: number, deep: number, out: ImageData, trail: number, smear: boolean, mask?: ImageData) {
  const { px, w, h, reach } = wr;
  const o = out.data;
  o.fill(0);
  const m = mask?.data;
  m?.fill(0);
  const cx = w / 2;
  const cs = Math.cos(d);
  const sn = Math.sin(d);
  const xs = new Float32Array(w + 1);
  const ks = new Float32Array(w + 1);
  const src = new Int32Array(w + 1);
  const lead = Math.sign(d);
  for (let y = 0; y < h; y++) {
    const r = reach[y];
    if (r < 0.5) continue;
    const i0 = Math.max(0, Math.floor(cx - r));
    const i1 = Math.min(w - 1, Math.ceil(cx + r) - 1);
    for (let i = i0; i <= i1; i++) {
      const u = Math.max(-1, Math.min(1, (i + 0.5 - cx) / r));
      xs[i] = cx + r * (u * cs + deep * (1 - u * u) * sn);
      const e = Math.max(0, Math.min(1, (-u * lead - 0.72) / 0.28));
      ks[i] = smear ? 1 : 1 - trail * e * e * (3 - 2 * e);
      src[i] = smear && e > 0 && trail > 0 ? Math.round(cx - lead * 0.72 * r - 0.5) : i;
    }
    const row = y * w * 4;
    for (let i = i0; i < i1; i++) {
      const xa = xs[i];
      const xb = xs[i + 1];
      if (xb <= xa) continue;
      const ia = row + src[i] * 4;
      const ib = row + src[i + 1] * 4;
      const ra = px[ia + 3];
      const rb = px[ib + 3];
      if (ra === 0 && rb === 0) continue;
      const aa = ra * ks[i];
      const ab = rb * ks[i + 1];
      const p0 = Math.max(0, Math.ceil(xa - 0.5));
      const p1 = Math.min(w - 1, Math.ceil(xb - 0.5) - 1);
      for (let p = p0; p <= p1; p++) {
        const t = (p + 0.5 - xa) / (xb - xa);
        const q = row + p * 4;
        if (m) m[q + 3] = ra + (rb - ra) * t;
        const a = aa + (ab - aa) * t;
        if (a <= 0) continue;
        const ka = (aa * (1 - t)) / a;
        const kb = (ab * t) / a;
        o[q] = px[ia] * ka + px[ib] * kb;
        o[q + 1] = px[ia + 1] * ka + px[ib + 1] * kb;
        o[q + 2] = px[ia + 2] * ka + px[ib + 2] * kb;
        o[q + 3] = a;
      }
    }
  }
}

// A picture flipped left to right, made once.
const flips = new WeakMap<Img, Img>();
function flipped(img: Img) {
  let f = flips.get(img);
  if (!f) {
    f = document.createElement('canvas');
    f.width = img.width;
    f.height = img.height;
    const g = f.getContext('2d')!;
    g.translate(img.width, 0);
    g.scale(-1, 1);
    g.drawImage(img, 0, 0);
    flips.set(img, f);
  }
  return f;
}

// The views for drawing inside a figure that is itself flipped to face left: the front and back
// are flipped back so they read the right way round, and the side stays mirrored as the left side.
export function forLeft(v: Views): Views {
  return { front: flipped(v.front), back: v.back && flipped(v.back), side: v.side };
}

// Scratch canvases: one turned picture, the turned set, and its outline.
const pads: HTMLCanvasElement[] = [];
function pad(k: number, w: number, h: number) {
  let cv = pads[k];
  if (!cv) cv = pads[k] = document.createElement('canvas');
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  // the turned set is read back to draw its rim
  const g = cv.getContext('2d', { willReadFrequently: k === 1 })!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, w, h);
  return [cv, g] as const;
}

// Outline thickness in picture widths: the edge that comes round as the ball turns has no line
// of its own, so a turned picture gets a thin ink rim all round.
const RIM = 0.007;

// Turned pictures are kept and reused, the least recently used going past TURNED_CAP: a resident
// walking side-on uses the same turned torso for every step.
const TURNED_CAP = 96;
const TURN_STEP = Math.PI / 64;
const turned = new Map<string, Img>();
const ids = new WeakMap<Img, number>();
let nextId = 1;
const idOf = (img: Img | undefined) => {
  if (!img) return 0;
  let n = ids.get(img);
  if (!n) ids.set(img, (n = nextId++));
  return n;
};

// Draws the views into (x, y, w, h) turned by `yaw`: 0 faces you, PI/2 faces right, PI shows
// the back. Negative yaws mirror the right side. Without a side picture the front and back
// share the ball half each.
export function drawTurned(c: C, v: Views, yaw: number, x: number, y: number, w: number, h: number, deep = 0.9) {
  const a = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  if (Math.abs(a) < 1e-4) {
    c.drawImage(v.front, x, y, w, h);
    return;
  }
  // turned pictures are made in steps of TURN_STEP, so a resident painted fresh every frame
  // reuses them through a turn
  const q = Math.round(a / TURN_STEP) * TURN_STEP;
  const key = `${idOf(v.front)},${idOf(v.back)},${idOf(v.side)}|${q.toFixed(4)}|${deep}`;
  let pic = turned.get(key);
  if (pic) turned.delete(key);
  else {
    pic = paintTurned(v, q, deep);
    if (turned.size >= TURNED_CAP) turned.delete(turned.keys().next().value!);
  }
  turned.set(key, pic);
  c.drawImage(pic, x, y, w, h);
}

// A face can't be wrapped round a ball without smearing it, so heads are never warped: they
// show the nearest drawn picture (front, right side or back; the side mirrored for the left),
// crisp, and swap at the angle halfway between. Around each swap the head narrows a little and
// widens again, like a card turning, so the change reads as a turn. FLIP_SPAN is how near the
// swap (radians) the narrowing starts and FLIP_DEPTH how much narrower it gets at the swap.
const FLIP_SPAN = 0.32;
const FLIP_DEPTH = 0.22;
// Where a snapped head is: the angle of the picture it shows (0, PI/2 or PI) and how wide it
// is drawn (1, or narrower near a swap).
export function snapYaw(yaw: number, hasSide = true) {
  const a = Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw)));
  const swaps = hasSide ? [Math.PI / 4, (Math.PI * 3) / 4] : [Math.PI / 2];
  const at = hasSide ? (a < swaps[0] ? 0 : a < swaps[1] ? Math.PI / 2 : Math.PI) : a < swaps[0] ? 0 : Math.PI;
  const near = Math.min(...swaps.map((b) => Math.abs(a - b)));
  const k = Math.max(0, 1 - near / FLIP_SPAN);
  return { at, sx: 1 - FLIP_DEPTH * k * k * (3 - 2 * k) };
}

export function drawSnapped(c: C, v: Views, yaw: number, x: number, y: number, w: number, h: number) {
  const { at, sx } = snapYaw(yaw, !!v.side);
  const pic = at === 0 ? v.front : at === Math.PI ? v.back ?? v.front : v.side!;
  // the side picture faces right; a figure facing left is drawn mirrored by its caller
  c.save();
  c.translate(x + w / 2, 0);
  c.scale(sx, 1);
  c.drawImage(pic, -w / 2, y, w, h);
  c.restore();
}

function paintTurned(v: Views, yaw: number, deep: number): Img {
  const flip = yaw < 0;
  const a = Math.abs(yaw);
  const back = v.back ?? v.front;
  // [picture, the yaw it was drawn at, opacity], farthest first; between two drawn angles the
  // nearer picture lies over the other, solid, and they swap at halfway so two faces never show
  // at once
  let set: [Img, number, number][];
  if (v.side) {
    const [p, q, c0, c1] = a <= Math.PI / 2 ? [v.front, v.side, 0, Math.PI / 2] : [v.side, back, Math.PI / 2, Math.PI];
    const f = (a - c0) / (c1 - c0);
    const e = f < 0.5 ? f : 1 - f;
    // close to a drawn angle that picture covers the head alone; the other comes in underneath
    // from about 17 degrees away, before the top one's edge starts to fade
    const under = Math.max(0, Math.min(1, (e * (c1 - c0) - 0.3) / 0.2));
    set = f < 0.5 ? [[q, c1, under], [p, c0, 1]] : [[p, c0, under], [q, c1, 1]];
  } else set = [[back, Math.PI, 1], [v.front, 0, 1]];
  const W = v.front.width;
  const H = v.front.height;
  const [one, og] = pad(0, W, H);
  const [all, ag] = pad(1, W, H);
  const img = og.createImageData(W, H);
  const mask = og.createImageData(W, H);
  if (flip) {
    ag.translate(W, 0);
    ag.scale(-1, 1);
  }
  set.forEach(([pic, at, op], k) => {
    if (op <= 0) return;
    // edge fading only where a neighbouring picture lies underneath to take over, from about
    // 25 degrees away from the angle this picture was drawn at
    const trail = v.side ? Math.max(0, Math.min(1, (Math.abs(a - at) - 0.44) / 0.26)) : 1;
    const top = v.side && k === set.length - 1;
    turn(wrapOf(pic), a - at, deep, img, trail, !v.side, top ? mask : undefined);
    if (top) {
      // the picture underneath only fills in inside the top one's outline, never past it
      og.putImageData(mask, 0, 0);
      ag.globalAlpha = 1;
      ag.globalCompositeOperation = 'destination-in';
      ag.drawImage(one, 0, 0);
      ag.globalCompositeOperation = 'source-over';
    }
    og.putImageData(img, 0, 0);
    ag.globalAlpha = op;
    ag.drawImage(one, 0, 0);
  });
  if (v.side) {
    // the two pictures' faded edges don't add up to solid paint: inside the top picture's outline the
    // blend is made as solid as that outline, so nothing behind shows through mid-turn
    const d = ag.getImageData(0, 0, W, H);
    const p = d.data;
    const m = mask.data;
    for (let y = 0; y < H; y++) {
      const row = y * W;
      for (let x = 0; x < W; x++) {
        const q = (row + x) * 4 + 3;
        const s = m[(row + (flip ? W - 1 - x : x)) * 4 + 3];
        if (p[q] < s && p[q] > 0) p[q] = s;
      }
    }
    ag.putImageData(d, 0, 0);
  }
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  // the rim fades in over the first few degrees so the untouched front picture eases into it
  drawRimmed(out.getContext('2d')!, all, RIM * W, Math.min(1, a / 0.25));
  return out;
}

// Draws `src` onto `g` (the same size, untransformed) over an ink rim `px` wide round its solid
// paint, the rim at opacity `fade`. Faint paint such as a glow gets no rim, nor with `thin` does
// any part narrower than twice that many pixels, such as a little sparkle.
const SOLID = 220;
let maskCv: HTMLCanvasElement | null = null;
let dist = new Float32Array(0);
export function drawRimmed(g: C, src: HTMLCanvasElement, px: number, fade = 1, thin = 0) {
  const W = src.width;
  const H = src.height;
  const all = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  // only the box round the solid paint, with room for the rim, is worked on
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (all[(y * W + x) * 4 + 3] > SOLID) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const r = px + thin;
  const m = Math.ceil(r) + 2;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (x1 >= 0) {
    x0 = Math.max(0, x0 - m);
    y0 = Math.max(0, y0 - m);
    x1 = Math.min(W - 1, x1 + m);
    y1 = Math.min(H - 1, y1 + m);
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const n = w * h;
    if (dist.length < n) dist = new Float32Array(n);
    const D = dist;
    const far = 1e6;
    // with `thin`, how far each solid pixel is from the nearest empty one, and those within
    // `thin` of an edge are worn away so narrow bits vanish
    const [on, off] = thin > 0 ? [far, 0] : [0, far];
    for (let y = 0; y < h; y++) {
      const row = ((y0 + y) * W + x0) * 4 + 3;
      for (let x = 0; x < w; x++) D[y * w + x] = all[row + x * 4] > SOLID ? on : off;
    }
    if (thin > 0) {
      chamfer(D, w, h);
      for (let i = 0; i < n; i++) D[i] = D[i] > thin ? 0 : far;
    }
    // then how far every pixel is from what is left; the rim is everything close enough
    chamfer(D, w, h);
    if (!maskCv) maskCv = document.createElement('canvas');
    if (maskCv.width < w || maskCv.height < h) {
      maskCv.width = Math.max(maskCv.width, w);
      maskCv.height = Math.max(maskCv.height, h);
    }
    const mg = maskCv.getContext('2d')!;
    const img = mg.createImageData(w, h);
    const d = img.data;
    const ink = parseInt(INK.slice(1), 16);
    for (let i = 0; i < n; i++) {
      const e = r + 0.5 - D[i];
      if (e <= 0) continue;
      const q = i * 4;
      d[q] = ink >> 16;
      d[q + 1] = (ink >> 8) & 255;
      d[q + 2] = ink & 255;
      d[q + 3] = e >= 1 ? 255 : e * 255;
    }
    mg.putImageData(img, 0, 0);
    g.globalAlpha = fade;
    g.drawImage(maskCv, 0, 0, w, h, x0, y0, w, h);
    g.globalAlpha = 1;
  }
  g.drawImage(src, 0, 0);
  g.restore();
}

// Distance to the nearest zero, in place, by two sweeps (straight steps 1, diagonal steps 1.41).
function chamfer(D: Float32Array, w: number, h: number) {
  const s = Math.SQRT2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = D[i];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, D[i - 1] + 1);
      if (y > 0) {
        v = Math.min(v, D[i - w] + 1);
        if (x > 0) v = Math.min(v, D[i - w - 1] + s);
        if (x < w - 1) v = Math.min(v, D[i - w + 1] + s);
      }
      D[i] = v;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = D[i];
      if (v === 0) continue;
      if (x < w - 1) v = Math.min(v, D[i + 1] + 1);
      if (y < h - 1) {
        v = Math.min(v, D[i + w] + 1);
        if (x < w - 1) v = Math.min(v, D[i + w + 1] + s);
        if (x > 0) v = Math.min(v, D[i + w - 1] + s);
      }
      D[i] = v;
    }
  }
}
