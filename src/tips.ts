import { closePopup } from './popups';
// One-time pop-ups: the intro, the first visit to each menu and colony building, and unlocks.
// Each shows once per save; the ids shown are kept in SaveData.seen.

export type TipId =
  | 'intro' | 'hangar' | 'shop'
  | 'colony-open' | 'colony' | 'greenhouse' | 'depot' | 'cantina' | 'docks'
  | 'region-open';

export interface Tip { title: string; icon: string; lines: string[] }

export const TIPS: Record<TipId, Tip> = {
  intro: {
    title: 'Welcome, Commander!',
    icon: 'i-coin',
    lines: [
      'Your fleet mines asteroids for credits, even while you’re away.',
      'Tap to fire. Steer under the weak spot for extra damage.',
      'Buy upgrades below to mine faster.',
      'The tab on the left opens the Hangar, Ranks and Shop.',
    ],
  },
  hangar: {
    title: 'The Hangar',
    icon: 'i-hangar',
    lines: [
      'Tap your weapon to open your weapons. Upgrade them with credits, up to Mk X.',
      'Open supply crates for parts, and craft weapons from them.',
    ],
  },
  shop: {
    title: 'The Shop',
    icon: 'i-shop',
    lines: ['Eon Crystals, parts and longer offline storage. All optional.'],
  },
  'colony-open': {
    title: 'The Colony Is Open!',
    icon: 'i-colony',
    lines: ['Open the menu tab on the left and tap Colony to visit your new home.'],
  },
  colony: {
    title: 'Welcome Home',
    icon: 'i-colony',
    lines: [
      'Swipe to explore. Tap a building to go inside.',
      'A blue dot on the Colony button means something new is waiting.',
    ],
  },
  greenhouse: {
    title: 'The Greenhouse',
    icon: 'i-leaf',
    lines: ['Plant seeds, water them and harvest crops. They grow even while you’re away.'],
  },
  depot: {
    title: 'The Supply Depot',
    icon: 'i-coin',
    lines: ['Free rewards are at the top. Below them, sell crops for credits and catch special offers.'],
  },
  cantina: {
    title: 'The Cantina',
    icon: 'i-bolt',
    lines: ['Bring residents the crops they ask for. Cook meals to boost your fleet.'],
  },
  docks: {
    title: 'The Docks',
    icon: 'i-colony',
    lines: ['Reaching certain sectors opens new regions of space. Travel to them here for more credits and parts luck.'],
  },
  'region-open': {
    title: 'New Region Open',
    icon: 'i-crystal',
    lines: ['Travel to it from the Docks in the colony.', 'Each region further out gives more credits and parts luck.'],
  },
};

// Shows tips one at a time in a dialog. A tip waits while one of `busy` is open (the
// welcome-back box, daily supplies), but shows over a menu, since it explains that menu.
export function initTips(o: {
  dlg: HTMLDialogElement;
  seen: () => string[];
  markSeen: (id: TipId) => void;
  busy: () => boolean;
  closed: () => void;
}) {
  const queue: TipId[] = [];
  const title = o.dlg.querySelector<HTMLElement>('.tip-title')!;
  const list = o.dlg.querySelector<HTMLElement>('.tip-lines')!;
  const icon = o.dlg.querySelector<SVGUseElement>('.tip-icon use')!;
  const ok = o.dlg.querySelector<HTMLButtonElement>('.tip-ok')!;

  function pump() {
    if (o.dlg.open || !queue.length || o.busy()) return;
    const id = queue.shift()!;
    const t = TIPS[id];
    title.textContent = t.title;
    icon.setAttribute('href', `#${t.icon}`);
    list.replaceChildren(...t.lines.map((l) => Object.assign(document.createElement('li'), { textContent: l })));
    o.markSeen(id);
    o.dlg.showModal();
    ok.focus();
  }
  ok.addEventListener('click', () => closePopup(o.dlg));
  o.dlg.addEventListener('close', () => {
    o.closed();
    setTimeout(pump, 300);
  });

  return {
    show(id: TipId) {
      if (o.seen().includes(id) || queue.includes(id)) return;
      queue.push(id);
      pump();
    },
    pump,
    isOpen: () => o.dlg.open,
  };
}
