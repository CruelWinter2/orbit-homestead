import { closePopup } from './popups';
// One-time pop-ups: the first visit to each menu and colony building, and unlocks. The
// first start has the tutorial instead (tutorial.ts).
// Each shows once per save; the ids shown are kept in SaveData.seen.

export type TipId =
  | 'hangar' | 'shop'
  | 'colony-open' | 'colony' | 'greenhouse' | 'depot' | 'cantina' | 'docks'
  | 'region-open' | 'coins';

export interface Tip { title: string; icon: string; lines: string[] }

export const TIPS: Record<TipId, Tip> = {
  hangar: {
    title: 'The Hangar',
    icon: 'i-hangar',
    lines: [
      'Better ships hit harder, and the best ones fire in new ways.',
      'Your weapon sets your damage. Build weapons from parts and upgrade them up to Mk X.',
      'Supply Crates and asteroids give parts. Drones add guns of their own.',
    ],
  },
  shop: {
    title: 'The Shop',
    icon: 'i-shop',
    lines: ['Multipliers for your Eon Crystals, plus parts, offline storage and crystal packs. All optional.'],
  },
  'colony-open': {
    title: 'The Colony Is Open!',
    icon: 'i-colony',
    lines: ['Tap the menu tab, then Colony, to visit your new home.'],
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
    lines: ['Free rewards are at the top. Below them, sell crops for coins and catch special offers.'],
  },
  cantina: {
    title: 'The Cantina',
    icon: 'i-bolt',
    lines: ['Bring residents the crops they ask for. Cook meals to boost your fleet.'],
  },
  docks: {
    title: 'Regions',
    icon: 'i-regions',
    lines: ['Reach new sectors to open regions. Further out means more coins and luck.'],
  },
  'region-open': {
    title: 'New Region Open',
    icon: 'i-crystal',
    lines: ['Travel to it from Regions in the menu.', 'Each region further out gives more coins and luck.'],
  },
  // shown when a save's coins have been brought to today's scale (SaveData.coinNote)
  coins: {
    title: 'Smaller Coin Numbers',
    icon: 'i-coin',
    lines: [
      'Coins are counted in smaller numbers now. Your balance went down and prices did too, so your coins buy just as much.',
      'Asteroids are tougher, so you also got free Laser levels to keep your pace.',
    ],
  },
};

// Shows tips one at a time in a dialog. A tip waits while one of `busy` is open (the
// Offline Earnings box, daily supplies), but shows over a menu, since it explains that menu.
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
