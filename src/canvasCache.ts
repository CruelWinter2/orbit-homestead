// Menus rebuild their pictures each time they open. Painting a portrait, a weapon or a region
// is slow, copying one is fast, so each picture is painted once and copied after that.

const store = new Map<string, HTMLCanvasElement>();

export function cachedCanvas(key: string, paint: () => HTMLCanvasElement): HTMLCanvasElement {
  let src = store.get(key);
  if (!src) {
    src = paint();
    store.set(key, src);
  }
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
