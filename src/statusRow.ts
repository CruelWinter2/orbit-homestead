// A side's running effects in a raid, stacked sideways from the left: each a round badge with its
// symbol and a ring that runs down, its name under it and the seconds left in brackets under that.
// A new effect joins on the right; one that ends fades out and the rest close up.
const INK = '#1d1433';

export type Effect = 'Weakened' | 'Exposed' | 'Slowed' | 'Shielded' | 'Charging';
// Each effect's ring colour, the ground behind its symbol, and the symbol.
const LOOK: Record<Effect, { ring: string; ground: string; art: string }> = {
  // a sword pointing down
  Weakened: { ring: '#b99bff', ground: '#3b2a78', art: `<g transform="rotate(180 12 12)" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M12.8 12.6 19.5 3.2 21 4.8 14.8 14.2Z" fill="#eef1fb"/><path d="M10.6 10 5 16.4 8 19.2 12.8 14.4 11 13.2 12.6 11.4Z" fill="#c3cbe6"/><path d="M3.4 13.8 10.4 20.4" stroke-width="4.6"/><path d="M3.4 13.8 10.4 20.4" stroke="#ffd166" stroke-width="1.8"/></g>` },
  // a cracked shield
  Exposed: { ring: '#ff7a6b', ground: '#6b2433', art: `<path d="M12 2.4 20 5.4v6c0 5.3-3.4 8.9-8 10.5-4.6-1.6-8-5.2-8-10.5v-6Z" fill="#ff8f7a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M12.8 4.6 9.6 10.4l4 2.2L10.8 19" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` },
  // an hourglass
  Slowed: { ring: '#6fc3ff', ground: '#1d4a7a', art: `<g stroke="${INK}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M6 2.8H18V6.2L13.6 12 18 17.8V21.2H6V17.8L10.4 12 6 6.2Z" fill="#dff3ff"/><path d="M8 18.8 12 14.6 16 18.8Z" fill="#6fc3ff" stroke-width="1.1"/><path d="M9.2 6.8H14.8L12 10.2Z" fill="#6fc3ff" stroke-width="1.1"/><path d="M4.8 2.8H19.2M4.8 21.2H19.2" stroke-width="3"/></g>` },
  // a whole shield
  Shielded: { ring: '#9fb8ff', ground: '#27407f', art: `<path d="M12 2.4 20 5.4v6c0 5.3-3.4 8.9-8 10.5-4.6-1.6-8-5.2-8-10.5v-6Z" fill="#9fb8ff" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M12 6v12M7.6 11h8.8" stroke="#eef3ff" stroke-width="2.2" stroke-linecap="round"/>` },
  // a glowing ball of fire
  Charging: { ring: '#ff5a4a', ground: '#5a1230', art: `<circle cx="12" cy="12" r="8.6" fill="#e3203f" stroke="${INK}" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="#ff7a2a"/><circle cx="12" cy="12" r="2.4" fill="#fff3c4"/>` },
};
// The ring moves in this many steps, so the page is touched only when it shows.
const STEPS = 60;

export function statusRow(box: HTMLElement) {
  interface Item { el: HTMLElement; ring: HTMLElement; time: HTMLElement; full: number; key: string; on: boolean }
  const items = new Map<Effect, Item>();
  const make = (name: Effect): Item => {
    const look = LOOK[name];
    const el = document.createElement('div');
    el.className = 'duel-fx';
    el.style.setProperty('--ring', look.ring);
    el.style.setProperty('--ground', look.ground);
    el.innerHTML = `<div><i><svg viewBox="0 0 24 24">${look.art}</svg></i><b></b><span></span></div>`;
    el.querySelector('b')!.textContent = name;
    return { el, ring: el.querySelector('i')!, time: el.querySelector('span')!, full: 0, key: '', on: false };
  };
  return {
    // Shows what is running, as seconds left by effect (0 or less: not running).
    paint(now: Partial<Record<Effect, number>>) {
      for (const name of Object.keys(now) as Effect[]) {
        const left = now[name]!;
        let it = items.get(name);
        if (left <= 0) {
          if (it?.on) {
            it.on = false;
            it.el.classList.remove('on');
          }
          continue;
        }
        if (!it) items.set(name, (it = make(name)));
        if (!it.on) {
          it.on = true;
          it.full = left;
          it.key = '';
          // joins at the right-hand end, opening from nothing
          box.append(it.el);
          void it.el.offsetWidth;
          it.el.classList.add('on');
        }
        it.full = Math.max(it.full, left);
        const step = Math.ceil((left / it.full) * STEPS);
        const secs = Math.ceil(left);
        const key = `${step}:${secs}`;
        if (key === it.key) continue;
        it.key = key;
        it.ring.style.setProperty('--turn', `${(step / STEPS) * 360}deg`);
        it.time.textContent = `(${secs}s)`;
      }
    },
    clear() {
      items.clear();
      box.replaceChildren();
    },
  };
}
