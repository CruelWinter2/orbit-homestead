// One-time pop-ups: the intro, the first visit to each menu and colony building, and unlocks.
// Each shows once per save; the ids shown are kept in SaveData.seen.

export type TipId =
  | 'intro' | 'hangar' | 'shop'
  | 'colony-open' | 'colony' | 'greenhouse' | 'depot' | 'cantina' | 'docks'
  | 'relocation-open';

export interface Tip { title: string; icon: string; lines: string[] }

export const TIPS: Record<TipId, Tip> = {
  intro: {
    title: 'Welcome, Commander!',
    icon: 'i-coin',
    lines: [
      'Your fleet mines asteroids on its own and earns credits, even while the game is closed.',
      'Tap to fire extra shots. Drag your ship under the glowing weak spot for bonus damage.',
      'Spend credits on the upgrades below to mine faster.',
      'Each sector has 10 asteroids, then a giant one to break in 30 seconds.',
    ],
  },
  hangar: {
    title: 'The Hangar',
    icon: 'i-hangar',
    lines: [
      'Equip weapons on your ship and drones. Two of the same weapon merge into a stronger one.',
      'Supply crates cost credits and hold crafting parts. Craft weapons, ships and drones from parts.',
      'Drones join your fleet for Eon Crystals. Turn on Auto-merge and Auto-equip best to let the Hangar run itself.',
    ],
  },
  shop: {
    title: 'The Shop',
    icon: 'i-shop',
    lines: [
      'Get Eon Crystals, crafting parts and longer offline storage here.',
      'Everything in the Shop is optional. You can earn crystals and parts by playing too.',
    ],
  },
  'colony-open': {
    title: 'The colony is open!',
    icon: 'i-colony',
    lines: [
      'Your home station is ready. Tap the Colony button to visit.',
      'Grow crops, meet residents and collect Eon Crystals there. Your fleet keeps mining while you visit.',
    ],
  },
  colony: {
    title: 'Welcome home',
    icon: 'i-colony',
    lines: [
      'Swipe left and right, or use the arrows, to move between the three districts.',
      'Tap a building to go inside: the Greenhouse, the Supply Depot, the Cantina and the Docks.',
      'Ondra has free Eon Crystals every 12 hours. Her shuttle lands at the Docks when they arrive.',
      'A blue dot on the Colony button means something new is waiting here.',
    ],
  },
  greenhouse: {
    title: 'The Greenhouse',
    icon: 'i-leaf',
    lines: [
      'Plant seeds, water them when thirsty and harvest the crops. Watering makes them grow faster and gives more.',
      'Plants grow in real time, even while the game is closed.',
      'Sell crops at the Supply Depot, or bring them to residents in the Cantina.',
    ],
  },
  depot: {
    title: 'The Supply Depot',
    icon: 'i-coin',
    lines: [
      "Sell crops for credits. Prices change every 4 hours, so watch for good ones.",
      'Special offers trade crops for Eon Crystals or crafting parts.',
      'Under Rewards: daily supplies, Ondra’s crystal ration, and Kip, who finds a crafting part every 8 hours.',
    ],
  },
  cantina: {
    title: 'The Cantina',
    icon: 'i-bolt',
    lines: [
      'Residents ask for crops. Bring them for credits and friendship, and hear their stories.',
      'The kitchen cooks crops into meals that boost your fleet for 30 minutes.',
    ],
  },
  docks: {
    title: 'The Docks',
    icon: 'i-colony',
    lines: [
      'From sector 50 you can relocate the fleet here to earn Star Charts.',
      'Each Star Chart makes all your credits worth 10% more, forever.',
    ],
  },
  'relocation-open': {
    title: 'Relocation unlocked',
    icon: 'i-crystal',
    lines: [
      'You can now relocate the fleet from the Docks in the colony.',
      'The Belt starts over at sector 1, but you earn Star Charts: each one makes all credits worth 10% more, forever.',
      'You keep your weapons, drones, crystals, parts and the whole colony.',
    ],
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
  ok.addEventListener('click', () => o.dlg.close());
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
