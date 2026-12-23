// Menus rebuild their pictures each time they open. Painting a portrait, a weapon or a region
// is slow, copying one is fast, so each picture is painted once and copied after that.

const store = new Map<string, HTMLCanvasElement>();

// Menu pictures put on the page, with when. A menu rebuilds by dropping its old ones, so any that
// has been off the page for a while is freed (phones otherwise hold its memory long after).
// Only pictures that live on the page go in here, never ones kept to draw from.
const handed: { c: HTMLCanvasElement; at: number }[] = [];
const SWEEP_AFTER_MS = 2000;
// Notes a copy so sweepCopies can free it once it's gone from the page.
export function keepCopy(c: HTMLCanvasElement) {
  handed.push({ c, at: performance.now() });
}
// Marks a picture about to go on the page (and frees ones that have left it).
export function onPage<T extends HTMLCanvasElement>(c: T): T {
  sweepCopies();
  keepCopy(c);
  return c;
}
// Returns how many it freed.
export function sweepCopies() {
  const now = performance.now();
  let n = 0;
  for (const h of handed) {
    if (!h.c.isConnected && now - h.at > SWEEP_AFTER_MS) {
      h.c.width = 0;
      h.c.height = 0;
    } else handed[n++] = h;
  }
  const freed = handed.length - n;
  handed.length = n;
  return freed;
}

// With `warm` set it only paints into the store (for warm-ups) and hands back the stored picture,
// which must not be changed or put on the page.
export function cachedCanvas(key: string, paint: () => HTMLCanvasElement, warm = false): HTMLCanvasElement {
  let src = store.get(key);
  if (!src) {
    src = paint();
    store.set(key, src);
  }
  if (warm) return src;
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  // keep the CSS size the painter gave it, if any
  if (src.style.width) c.style.width = src.style.width;
  if (src.style.height) c.style.height = src.style.height;
  c.getContext('2d')!.drawImage(src, 0, 0);
  return c;
}

// Runs small jobs one at a time while the phone has nothing else to do, so slow first-time
// work (measuring art) is done before a menu needs it.
// A job can hand back more jobs, which run next.
export function whenIdle(jobs: (() => unknown)[]) {
  if (!jobs.length) return;
  const idle = (cb: () => void) =>
    'requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 300 }) : setTimeout(cb, 100);
  const next = () => {
    const job = jobs.shift();
    if (!job) return;
    try {
      const more = job();
      if (Array.isArray(more)) jobs.unshift(...more);
    } catch { /* a failed warm-up just happens again when it's needed */ }
    idle(next);
  };
  idle(next);
}

// Runs jobs back to back, a slice of about SLICE_MS at a time, until they are done or `until`
// (a performance.now() time) passes; whatever is left goes on to whenIdle. Used while the opening
// picture covers the screen, when nothing on show needs the time. Resolves when it stops.
const SLICE_MS = 40;
export function runSoon(jobs: (() => unknown)[], until: number): Promise<void> {
  return new Promise((done) => {
    const slice = () => {
      const end = performance.now() + SLICE_MS;
      while (jobs.length && performance.now() < end) {
        const job = jobs.shift()!;
        try {
          const more = job();
          if (Array.isArray(more)) jobs.unshift(...more);
        } catch { /* a failed warm-up just happens again when it's needed */ }
      }
      if (jobs.length && performance.now() < until) setTimeout(slice, 0);
      else {
        whenIdle(jobs);
        done();
      }
    };
    setTimeout(slice, 0);
  });
}
