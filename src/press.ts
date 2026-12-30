// Presses in progress. A screen that rebuilds its buttons asks here first and waits while a
// finger or the mouse is down inside it, so the button under a slow press is still the same
// one when the press ends and the tap counts.

// A press held longer than this stops holding rebuilds back.
const HOLD_MS = 4000;
// After a press ends, its click is handled before the rebuilds that waited for it.
const SETTLE_MS = 60;

const down = new Map<number, { at: number; on: Node | null }>();
const waiting = new Map<Element, () => void>();

function flush() {
  for (const [el, run] of [...waiting]) {
    if (pressedIn(el)) continue;
    waiting.delete(el);
    run();
  }
}

window.addEventListener('pointerdown', (ev) => down.set(ev.pointerId, { at: performance.now(), on: ev.target as Node | null }), true);
for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, (ev) => {
    down.delete((ev as PointerEvent).pointerId);
    if (waiting.size) setTimeout(flush, SETTLE_MS);
  }, true);
}
window.addEventListener('blur', () => {
  down.clear();
  flush();
});

// Whether a press that began inside `el` is still down.
export function pressedIn(el: Element): boolean {
  const now = performance.now();
  for (const [id, p] of down) {
    if (now - p.at > HOLD_MS) down.delete(id);
    else if (p.on && el.contains(p.on)) return true;
  }
  return false;
}

// Runs `rebuild` now, or once the press inside `el` has ended. A newer rebuild for the same
// element takes the place of one still waiting. Returns whether it ran now.
export function whenReleased(el: Element, rebuild: () => void): boolean {
  if (!pressedIn(el)) {
    waiting.delete(el);
    rebuild();
    return true;
  }
  if (!waiting.has(el)) setTimeout(flush, HOLD_MS + SETTLE_MS);
  waiting.set(el, rebuild);
  return false;
}
