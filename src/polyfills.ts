// Drawing calls that older phone browsers lack. Android phones whose system WebView predates
// Chrome 99 have no roundRect on canvas, and the game draws almost everything with it, so
// this adds one wherever it's missing. Phones that have their own keep it.

type Radius = number | DOMPointInit;
type RoundRectTarget = {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  closePath(): void;
};

function roundRect(this: RoundRectTarget, x: number, y: number, w: number, h: number, radii: Radius | Radius[] = 0) {
  const list = (Array.isArray(radii) ? radii : [radii]).map((r) => Math.max(0, typeof r === 'number' ? r : (r.x ?? 0)));
  let tl: number, tr: number, br: number, bl: number;
  // one to four radii, in the same order CSS border-radius takes them
  if (list.length === 1) tl = tr = br = bl = list[0];
  else if (list.length === 2) [tl, tr, br, bl] = [list[0], list[1], list[0], list[1]];
  else if (list.length === 3) [tl, tr, br, bl] = [list[0], list[1], list[2], list[1]];
  else [tl, tr, br, bl] = list;
  // a negative width or height flips the box, and its corners with it
  if (w < 0) {
    x += w;
    w = -w;
    [tl, tr, br, bl] = [tr, tl, bl, br];
  }
  if (h < 0) {
    y += h;
    h = -h;
    [tl, tr, br, bl] = [bl, br, tr, tl];
  }
  // corners too big for the box shrink together until they fit
  const fit = (side: number, a: number, b: number) => (a + b > side ? side / (a + b) : 1);
  const k = Math.min(fit(w, tl, tr), fit(w, bl, br), fit(h, tl, bl), fit(h, tr, br));
  tl *= k;
  tr *= k;
  br *= k;
  bl *= k;
  const q = Math.PI / 2;
  this.moveTo(x + tl, y);
  this.lineTo(x + w - tr, y);
  if (tr) this.arc(x + w - tr, y + tr, tr, -q, 0);
  this.lineTo(x + w, y + h - br);
  if (br) this.arc(x + w - br, y + h - br, br, 0, q);
  this.lineTo(x + bl, y + h);
  if (bl) this.arc(x + bl, y + h - bl, bl, q, 2 * q);
  this.lineTo(x, y + tl);
  if (tl) this.arc(x + tl, y + tl, tl, 2 * q, 3 * q);
  this.closePath();
  this.moveTo(x, y);
}

for (const proto of [CanvasRenderingContext2D.prototype, typeof Path2D === 'undefined' ? null : Path2D.prototype]) {
  if (proto && typeof (proto as { roundRect?: unknown }).roundRect !== 'function') {
    Object.defineProperty(proto, 'roundRect', { value: roundRect, configurable: true, writable: true });
  }
}
