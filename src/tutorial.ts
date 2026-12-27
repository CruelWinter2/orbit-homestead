// The first-time tutorial: short speech bubbles that point at the real thing and wait for the
// player to do it. Welcome, tap to fire, buy an upgrade, steer under the weak spot, open the
// menu and the Hangar, then a four-bubble Hangar tour (ship, weapon, parts, drones) and a send-off. The tour
// also runs the first time any save opens the Hangar without having had it. Later, the first
// giant gets a bubble of its own, and so does the first one that gets away. Every step shows once
// per save (its id goes in SaveData.seen); Skip Tutorial ends the opening steps at once. A save
// whose seen list holds "intro" has had its welcome and skips the opening run.

// a point, or (with w and h) a box whose top edge is centred on x, y
// a point, or a box with its corner radii (top-left, top-right, bottom-right, bottom-left)
type Pt = { x: number; y: number; w?: number; h?: number; r?: number[] };
export type TutorialEvent = 'tap' | 'buy' | 'menu' | 'hangar' | 'hangarClose' | 'bossStart' | 'bossFail';

interface Hooks {
  seen: () => string[];
  markSeen: (id: string) => void;
  // spoken straight away, ahead of anything waiting
  say: (text: string) => void;
  // something else has the screen (a dialog, the colony): bubbles wait
  busy: () => boolean;
  // the Hangar is open with nothing over it (the tour's bubbles show only then)
  hangarFree: () => boolean;
  // fires an extra shot, as a tap on the scene does
  fire: () => void;
  // the opening run has finished or been skipped
  done: () => void;
  // can the cheapest upgrade be bought right now (one level)
  canBuy: () => boolean;
  // sets the cards to buy one level at a time
  buyOne: () => void;
  // slides the upgrade cards back up if they're tucked away, for tips that point at them
  showCards: () => void;
  // slides the side menu away
  tuckMenu: () => void;
  // shows or hides the dotted path from the ship to the spot under the weak spot
  path: (on: boolean) => void;
  aligned: () => boolean;
  points: () => { ship: Pt; rock: { x: number; y: number; r: number } | null; target: Pt | null };
}

interface Step {
  id: string;
  text: string;
  // spoken instead of `text` when they differ (screen readers use buttons, not gestures)
  spoken?: string;
  // shown only once this holds
  ready?: () => boolean;
  // where the bubble points, and which side of it the bubble sits (by default below a point in
  // the top 40% of the screen, above anything lower)
  at: () => Pt | null;
  side?: 'above' | 'below';
  // event that finishes it
  doneOn?: TutorialEvent;
  // count of that event needed
  times?: number;
  // checked every frame with the seconds since the last, finishes it when true
  doneWhen?: (dt: number) => boolean;
  // a button that finishes it
  button?: string;
  // finishes on its own after this many seconds
  lasts?: number;
  // the step outlines an upgrade card's body: the outline runs behind the cards' round icons
  underIcons?: boolean;
  // part of the opening run (gets Skip Tutorial)
  opening?: boolean;
  // shown inside the Hangar
  inHangar?: boolean;
  // sits over the upgrade cards, clear of the scene, whatever it points at; on the "tap to fire"
  // step a tap on it counts as a tap on the scene
  low?: boolean;
  // a faint dotted path leads from the ship to the ring
  path?: boolean;
  // runs as the bubble appears
  onShow?: () => void;
  // a wide bubble along the bottom of the play screen, over the upgrade cards, with its tail up
  // to what it points at; when it is too tall to sit under that, it narrows to fit between the
  // two edge tabs instead
  overCards?: boolean;
  // the tip shown straight after this one
  then?: Step;
}

// taps on the scene that finish the "tap to fire" step
const TAPS_NEEDED = 5;
// seconds lined up on the weak spot that finish the steering step
const ALIGNED_SECONDS = 0.6;
// the letter sizes a bubble at the bottom tries, largest first ('' is the usual size)
const WIDE_SIZES = ['', '0.94rem', '0.87rem', '0.8rem', '0.73rem', '0.66rem'];
// the width an edge tab (the menu's or Challenge Giant's) takes, outline included
const TAB_ROOM = 52;
// the gap kept between an outline (its dark rim included) and the screen's edge
const RING_EDGE = 5;
// corner radius of the outline round a target with square corners
const RING_ROUND = 14;
// the gap between a bubble and the outline's target, and between a bubble and the Hangar's title bar
const BOX_GAP = 18;
const TITLE_GAP = 8;
// the least room round a bubble that sits over the upgrade cards
const LOW_EDGE = 7;
// a step that the player may already have done stays up at least this long, to be read
const MIN_READ_SECONDS = 2.5;

// the whole of an element, for the ring to outline, taking in any part of it that sticks out
// (an upgrade card's round icon sits over its top edge) unless `overhang` is false
const rectBox = (el: Element | null, overhang = true): Pt | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width) return null;
  let { left, top, right, bottom } = r;
  if (overhang) for (const k of el.children) {
    const c = k.getBoundingClientRect();
    if (!c.width) continue;
    left = Math.min(left, c.left);
    top = Math.min(top, c.top);
    right = Math.max(right, c.right);
    bottom = Math.max(bottom, c.bottom);
  }
  const cs = getComputedStyle(el);
  const round = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => parseFloat(v) || 0);
  return { x: (left + right) / 2, y: top, w: right - left, h: bottom - top, r: round };
};

// the Hangar section headed `title`
const hangarSection = (title: string): Element | null =>
  [...document.querySelectorAll('#hangar .h-sec')].find((sec) => sec.querySelector('h3')?.textContent === title) ?? null;

const rectPoint = (el: Element | null, side: 'top' | 'centre' = 'top'): Pt | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width) return null;
  return { x: r.left + r.width / 2, y: side === 'top' ? r.top : r.top + r.height / 2 };
};

export function initTutorial(h: Hooks) {
  // time lined up on the weak spot during the steering step
  let held = 0;
  let lastTick = performance.now();
  const shownFor = () => (performance.now() - shownAt) / 1000;
  const sideOpen = () => !document.querySelector('.side')?.classList.contains('shut');
  const OPENING: Step[] = [
    {
      id: 'tut-welcome',
      text: 'Welcome to the belt, Commander! Your fleet mines asteroids for coins, even while you’re away.',
      at: () => null,
      button: 'Let’s Go',
      opening: true,
    },
    {
      id: 'tut-tap',
      text: 'Tap anywhere to fire extra shots.',
      spoken: 'Tap the scene, or use the Fire an extra shot button, to fire extra shots.',
      at: () => null,
      low: true,
      doneOn: 'tap',
      times: TAPS_NEEDED,
      opening: true,
    },
    {
      id: 'tut-upgrade',
      text: 'Spend coins on upgrades. Tap the Laser card to hit harder.',
      spoken: 'Spend coins on upgrades. Buy a Laser upgrade to hit harder.',
      ready: h.canBuy,
      // the cards show one level's price, the one the player can afford
      onShow: () => {
        h.showCards();
        h.buyOne();
      },
      at: () => rectBox(document.querySelector('#upgrade-list .card:not([hidden])'), false),
      underIcons: true,
      doneOn: 'buy',
      opening: true,
    },
    {
      id: 'tut-steer',
      text: 'Drag your ship to the ring to hit the weak spot to deal 25% more damage.',
      spoken: 'Use the Line up on the weak spot button to hit the weak spot to deal 25% more damage.',
      ready: () => !!h.points().target,
      low: true,
      path: true,
      onShow: h.showCards,
      at: () => h.points().target,
      doneWhen: (dt) => {
        held = h.aligned() ? held + dt : 0;
        return held >= ALIGNED_SECONDS && shownFor() >= MIN_READ_SECONDS;
      },
      opening: true,
    },
    {
      id: 'tut-menu',
      text: 'This tab opens your menu. Tap it.',
      spoken: 'Open the Menus button to see your menu.',
      low: true,
      onShow: h.showCards,
      at: () => rectBox(document.getElementById('side-toggle')),
      doneWhen: sideOpen,
      opening: true,
    },
    {
      id: 'tut-hangar',
      text: 'Now tap Hangar to gear up your fleet.',
      spoken: 'Now choose Hangar to gear up your fleet.',
      low: true,
      onShow: h.showCards,
      at: () => rectBox(document.getElementById(sideOpen() ? 'open-hangar' : 'side-toggle')),
      doneOn: 'hangar',
      opening: true,
    },
    {
      id: 'tut-done',
      text: 'You’re all set, Commander! Break asteroids, reach new sectors and grow your fleet.',
      // the menu opened for the Hangar goes away, so play carries on with a clear screen
      onShow: () => {
        h.showCards();
        h.tuckMenu();
      },
      low: true,
      at: () => null,
      button: 'Let’s Mine',
      lasts: 12,
      opening: true,
    },
  ];
  // the Hangar tour, one bubble per thing the Hangar holds
  const TOUR: Step[] = [
    {
      id: 'tut-h-ship',
      text: 'This is your ship. Better ships hit harder, and the best ones fire in new ways.',
      at: () => rectBox(document.querySelector('#hangar .ship-btn')),
      button: 'Next',
      inHangar: true,
    },
    {
      id: 'tut-h-weapon',
      text: 'Your weapon sets your damage. Tap it to see every weapon, then build and upgrade them up to Mk X.',
      at: () => rectBox(document.querySelector('#hangar .wslot-btn:not(.ship-btn)')),
      button: 'Next',
      inHangar: true,
    },
    {
      id: 'tut-h-parts',
      text: 'Parts build and upgrade weapons, and each rarity uses its own part. Supply Crates and asteroids give them.',
      at: () => rectBox(hangarSection('Supplies')),
      button: 'Next',
      inHangar: true,
    },
    {
      id: 'tut-h-drones',
      text: 'Drones fly beside your ship, each with its own weapon. Unlock them here with coins.',
      at: () => rectBox(document.querySelectorAll('#hangar .tab')[1] ?? null),
      button: 'Got It',
      inHangar: true,
    },
  ];
  const LATER: Record<'bossStart' | 'bossFail', Step> = {
    bossStart: {
      id: 'tut-giant',
      text: 'A giant! Break it before the timer runs out to reach the next sector.',
      at: () => rectPoint(document.getElementById('boss-timer'), 'centre'),
      button: 'Got It',
      lasts: 8,
    },
    bossFail: {
      id: 'tut-giant-away',
      text: 'The giant got away. Buy upgrades to hit harder before you face it again.',
      onShow: h.showCards,
      at: () => rectBox(document.querySelector('#upgrade-list .card:not([hidden])'), false),
      underIcons: true,
      button: 'Got It',
      lasts: 9,
      then: {
        id: 'tut-giant-retry',
        text: 'This button is the Challenge Giant button. Tap it when you’re ready and the giant comes back.',
        spoken: 'Use the Challenge Giant button when you’re ready and the giant comes back.',
        // the cards come up and the bubble sits over them, clear of the fleet and the asteroid
        onShow: h.showCards,
        overCards: true,
        at: () => rectBox(document.getElementById('challenge')),
        button: 'Got It',
        lasts: 10,
      },
    },
  };

  // the bubble: text, its buttons, and a pointer ring where it points
  const box = document.createElement('section');
  box.className = 'coach';
  box.setAttribute('aria-label', 'Tutorial');
  box.hidden = true;
  const text = document.createElement('p');
  const row = document.createElement('div');
  row.className = 'coach-row';
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'coach-go';
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'coach-skip';
  skip.textContent = 'Skip Tutorial';
  // one pip per tap still to make, filling in as they land
  const pips = document.createElement('span');
  pips.className = 'coach-pips';
  pips.setAttribute('aria-hidden', 'true');
  row.append(skip, pips, go);
  box.append(text, row);
  const ring = document.createElement('div');
  ring.className = 'coach-ring';
  ring.setAttribute('aria-hidden', 'true');
  ring.hidden = true;
  const app = document.getElementById('app')!;
  const hangar = document.getElementById('hangar')!;
  app.append(ring, box);

  let step: Step | null = null;
  let count = 0;
  let shownAt = 0;
  // the opening run is on for a save that has never seen the welcome
  let opening = !h.seen().includes('intro') && !h.seen().includes('tut-done');
  // the Hangar tour is running
  let touring = false;
  // a bubble set aside while the tour runs, shown again after it
  let parked: Step | null = null;
  // later bubbles belong to players who came through the tutorial
  const later = () => h.seen().includes('tut-welcome');

  // the menu step is over for anyone who has been to the Hangar
  const nextOpening = () => OPENING.find((s) => !h.seen().includes(s.id) && !(s.id === 'tut-menu' && h.seen().includes('tut-hangar'))) ?? null;
  const nextTour = () => TOUR.find((s) => !h.seen().includes(s.id)) ?? null;

  function finish() {
    if (!step) return;
    h.markSeen(step.id);
    if (step.id === 'tut-done') {
      h.markSeen('intro');
      opening = false;
      h.done();
    }
    if (step.inHangar && !nextTour()) touring = false;
    const next = step.then;
    step = null;
    hide();
    if (next && !h.seen().includes(next.id)) show(next);
  }

  // where focus was before a bubble took it, given back when the bubble goes
  let before: HTMLElement | null = null;
  function hide() {
    const had = box.contains(document.activeElement);
    box.hidden = true;
    h.path(false);
    ring.hidden = true;
    document.body.classList.remove('coach-card');
    if (had) {
      const back = before?.isConnected && before.offsetParent ? before : document.getElementById('fire');
      back?.focus({ preventScroll: true });
    }
    before = null;
  }

  // ends the tour, counting every bubble of it as seen
  function endTour() {
    for (const s of TOUR) h.markSeen(s.id);
    touring = false;
    if (step?.inHangar) {
      step = null;
      hide();
    }
  }

  function drawPips() {
    const n = step?.times ?? 0;
    pips.hidden = n < 2;
    if (n < 2) return;
    pips.replaceChildren(...Array.from({ length: n }, (_, i) => {
      const d = document.createElement('i');
      if (i < count) d.className = 'on';
      return d;
    }));
  }

  function show(s: Step) {
    step = s;
    count = 0;
    held = 0;
    shownAt = performance.now();
    // the bubble lives in whatever has the screen, so it shows above it
    const home = s.inHangar ? hangar : app;
    if (box.parentElement !== home) home.append(ring, box);
    text.textContent = s.text;
    go.hidden = !s.button;
    go.textContent = s.button ?? '';
    skip.hidden = !(s.opening || (s.inHangar && opening)) || s.id === 'tut-done';
    s.onShow?.();
    h.path(!!s.path);
    drawPips();
    row.hidden = go.hidden && skip.hidden && pips.hidden;
    box.classList.toggle('low', !!s.low);
    box.classList.toggle('wide', !!s.overCards);
    box.style.width = '';
    box.style.fontSize = '';
    box.hidden = false;
    box.classList.remove('coach-in');
    void box.offsetWidth;
    box.classList.add('coach-in');
    scrollToTarget();
    place();
    h.say(s.spoken ?? s.text);
    // a bubble that goes by itself (giant fights) never pulls focus away from the player
    if (s.button && !s.lasts) {
      if (!box.contains(document.activeElement)) before = document.activeElement as HTMLElement | null;
      go.focus({ preventScroll: true });
    }
  }

  // a Hangar bubble brings what it points at into view
  function scrollToTarget() {
    if (!step?.inHangar) return;
    const sel = step.id === 'tut-h-ship' ? '#hangar .ship-btn'
      : step.id === 'tut-h-weapon' ? '#hangar .wslot-btn:not(.ship-btn)'
      : step.id === 'tut-h-drones' ? '#hangar .tabs' : null;
    const target = sel ? document.querySelector(sel) : hangarSection('Supplies');
    const body = hangar.querySelector('.sheet-body');
    if (!target || !body) return;
    // it goes as high as leaves room for the bubble between it and the title bar
    const room = box.offsetHeight + BOX_GAP + 2 * TITLE_GAP;
    const view = body.getBoundingClientRect();
    body.scrollTop += target.getBoundingClientRect().top - view.top - room;
    // too near the top of the page to leave that room: its bubble goes under it, so scroll until
    // that fits, as far as the target's own top edge allows
    const r = target.getBoundingClientRect();
    if (r.top - view.top < box.offsetHeight + BOX_GAP + TITLE_GAP) {
      const over = r.bottom + BOX_GAP + box.offsetHeight + 10 - view.bottom;
      if (over > 0) body.scrollTop += Math.min(over, r.top - view.top - TITLE_GAP);
    }
  }

  // moves an element to a spot on screen, whatever its containing block is
  function putAt(elm: HTMLElement, left: number, top: number, exact = false) {
    // the bubble sits on whole pixels; the outline keeps fractions, to stay centred on its target
    if (exact) {
      const at = elm.getBoundingClientRect();
      elm.style.left = `${parseFloat(elm.style.left || '0') + left - at.left}px`;
      elm.style.top = `${parseFloat(elm.style.top || '0') + top - at.top}px`;
      return;
    }
    elm.style.left = `${Math.round(left)}px`;
    elm.style.top = `${Math.round(top)}px`;
    // measured at rest: a pulse or pop scales round the centre, so take that growth back out
    // (otherwise each placement mid-pulse shifts it by half the growth and pins its top-left)
    const r = elm.getBoundingClientRect();
    const dx = left - (r.left + (r.width - elm.offsetWidth) / 2);
    const dy = top - (r.top + (r.height - elm.offsetHeight) / 2);
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      elm.style.left = `${Math.round(left + dx)}px`;
      elm.style.top = `${Math.round(top + dy)}px`;
    }
  }

  // puts the bubble above or below what it points at, kept on screen
  function place() {
    if (!step) return;
    const p = step.at();
    // bubbles stay inside the game's column (the whole window on a phone), or the Hangar's
    const col = (step.inHangar ? hangar : app).getBoundingClientRect();
    const minX = Math.max(0, col.left);
    const maxX = Math.min(window.innerWidth, col.right);
    // the bottom of the play screen (above the ad banner) or of the Hangar
    const vh = Math.min(window.innerHeight, col.bottom);
    const bw = box.offsetWidth;
    const bh = box.offsetHeight;
    // the highest a bubble may go: under the title bar in the Hangar, so its X stays in reach
    const minY = step.inHangar ? hangar.querySelector('.sheet-head')!.getBoundingClientRect().bottom + TITLE_GAP : 10;
    if (!p || step.low) {
      let top = vh * 0.52 - bh / 2;
      if (step.low) {
        // centred on the upgrade cards, which aren't needed for these steps
        const cards = document.getElementById('upgrade-list')?.getBoundingClientRect();
        top = cards && cards.height ? cards.top + (cards.height - bh) / 2 : vh - bh - 16;
        // on a small phone the letters go down a size at a time until it fits under the x1 row
        const row = document.querySelector('.buy-amount')?.getBoundingClientRect();
        if (row?.height && vh - LOW_EDGE - bh < row.bottom + LOW_EDGE) {
          const next = WIDE_SIZES[WIDE_SIZES.indexOf(box.style.fontSize) + 1];
          if (next) {
            box.style.fontSize = next;
            place();
            return;
          }
        }
        if (row?.height) top = Math.max(top, Math.min(row.bottom + LOW_EDGE, vh - LOW_EDGE - bh));
      }
      putAt(box, (minX + maxX - bw) / 2, Math.max(10, Math.min(vh - bh - (step.low ? LOW_EDGE : 10), top)));
      box.dataset.tail = 'none';
    }
    if (!p) {
      ring.hidden = true;
      document.body.classList.remove('coach-card');
      return;
    }
    ring.hidden = false;
    // on an upgrade card the outline runs behind the card's round icon
    document.body.classList.toggle('coach-card', !!step.underIcons);
    // a box gets an outline around it; a point gets the round ring centred on it
    const isBox = p.w !== undefined && p.h !== undefined;
    // the outline stands the same distance off every side of a box, so it is centred on it:
    // up to 6 px, less when a screen edge is nearer than that (RING_EDGE px stay clear of it)
    const half = isBox ? p.w! / 2 : 0;
    const room = isBox ? Math.min(p.x - half - minX, maxX - (p.x + half), p.y, vh - (p.y + p.h!)) - RING_EDGE : 0;
    const pad = Math.max(0, Math.min(6, Math.floor(room)));
    ring.classList.toggle('box', isBox);
    const rl = isBox ? p.x - half - pad : p.x - 22;
    const rt = isBox ? p.y - pad : p.y - 22;
    const rr = isBox ? p.x + half + pad : 0;
    const rb = isBox ? p.y + p.h! + pad : 0;
    // the outline takes its target's own corners, a little rounder for standing off it; a
    // square-cornered target gets softly rounded ones
    const corners = p.r && p.r.some((v) => v > 0) ? p.r : [RING_ROUND, RING_ROUND, RING_ROUND, RING_ROUND];
    ring.style.borderRadius = isBox ? corners.map((v) => `${Math.min(v + pad, (rb - rt) / 2)}px`).join(' ') : '';
    ring.style.width = isBox ? `${rr - rl}px` : '';
    ring.style.height = isBox ? `${rb - rt}px` : '';
    putAt(ring, rl, rt, true);
    if (step.low) return;
    // below what it points at when that sits high, or when there's no room above it
    const bottom = p.y + (isBox ? p.h! : 0);
    const gap = isBox ? BOX_GAP : 30;
    if (step.overCards) {
      box.style.width = '';
      let w = box.offsetWidth;
      let top = 0;
      let under = false;
      // smaller letters, a step at a time, until it fits under what it points at
      for (const size of WIDE_SIZES) {
        box.style.fontSize = size;
        top = vh - box.offsetHeight - 10;
        under = top >= bottom + 14;
        if (under) break;
      }
      if (!under) {
        box.style.fontSize = '';
        // beside the tabs: as wide as the room between them
        w = maxX - minX - 2 * (TAB_ROOM + 10);
        box.style.width = `${w}px`;
        top = vh - box.offsetHeight - 10;
      }
      const left = (minX + maxX - w) / 2;
      putAt(box, left, Math.max(10, top));
      box.dataset.tail = under ? 'up' : 'none';
      box.style.setProperty('--tail-x', `${Math.round(Math.max(18, Math.min(w - 18, p.x - left)))}px`);
      return;
    }
    let below = step.side ? step.side === 'below' : p.y < vh * 0.4;
    if (step.inHangar) below = p.y - gap - bh < minY;
    else if (!step.side && !below && p.y - gap - bh < 10 && bottom + gap + bh < vh - 10) below = true;
    // the bubble clears the card's icon even though the outline runs behind it
    const over = step.underIcons ? rectBox(document.querySelector('#upgrade-list .card:not([hidden])'))?.y ?? p.y : p.y;
    const top = below ? bottom + gap : over - gap - bh;
    const left = Math.max(minX + 10, Math.min(maxX - bw - 10, p.x - bw / 2));
    putAt(box, left, Math.max(minY, Math.min(vh - bh - 10, top)));
    box.dataset.tail = below ? 'up' : 'down';
    box.style.setProperty('--tail-x', `${Math.round(Math.max(18, Math.min(bw - 18, p.x - left)))}px`);
  }

  go.addEventListener('click', finish);
  // the tap step says "anywhere", so a tap on its bubble fires too
  box.addEventListener('pointerdown', (ev) => {
    if (step?.doneOn !== 'tap' || (ev.target as Element).closest('button')) return;
    ev.preventDefault();
    h.fire();
  });
  skip.addEventListener('click', () => {
    for (const s of [...OPENING, ...TOUR]) if (!h.seen().includes(s.id)) h.markSeen(s.id);
    h.markSeen('intro');
    opening = false;
    touring = false;
    parked = null;
    step = null;
    hide();
    h.say('Tutorial skipped.');
    h.done();
  });

  return {
    // every frame: shows the next bubble when its moment comes, follows what it points at
    tick() {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;
      if (touring && step && !step.inHangar && h.hangarFree()) {
        parked = step;
        step = null;
        hide();
      }
      if (touring && !step && h.hangarFree()) {
        const next = nextTour();
        if (next) show(next);
        else touring = false;
      }
      // a Hangar bubble waits while what it points at is off screen (another tab)
      const free = step?.inHangar ? h.hangarFree() && !!step.at() : !h.busy();
      if (!free) {
        if (!box.hidden) hide();
        return;
      }
      if (step) {
        if (box.hidden) {
          box.hidden = false;
          h.path(!!step.path);
          shownAt = performance.now();
          if (step.inHangar) h.say(step.spoken ?? step.text);
        }
        if (step.doneWhen?.(dt)) finish();
        else if (step.lasts && performance.now() - shownAt > step.lasts * 1000) finish();
        else place();
        return;
      }
      if (parked && !touring) {
        const back = parked;
        parked = null;
        if (!h.seen().includes(back.id)) show(back);
        return;
      }
      if (!opening) return;
      const next = nextOpening();
      if (!next) {
        opening = false;
        return;
      }
      if (next.ready && !next.ready()) return;
      show(next);
    },
    // returns true when the Hangar tour takes the place of the Hangar's pop-up
    on(e: TutorialEvent): boolean {
      if (step?.doneOn === e && ++count >= (step.times ?? 1)) finish();
      else if (step?.doneOn === e) drawPips();
      if (e === 'hangar') {
        // someone who finds the Hangar early isn't sent back to it by the steps that lead there
        if (step?.id === 'tut-menu') finish();
        for (const id of ['tut-menu', 'tut-hangar']) if (opening && !h.seen().includes(id)) h.markSeen(id);
        if (touring) return true;
        if (!nextTour() || h.seen().includes('hangar')) return false;
        h.markSeen('hangar');
        touring = true;
        return true;
      }
      if (e === 'hangarClose') {
        if (touring) endTour();
        return false;
      }
      if ((e === 'bossStart' || e === 'bossFail') && !opening && later()) {
        let s: Step | undefined = LATER[e];
        // a tip already read gives way to the one that follows it, if that one is still unread
        while (s && h.seen().includes(s.id)) s = s.then;
        if (!s) return false;
        if (step) finish();
        show(s);
      }
      return false;
    },
    // the opening run is still going (the daily supplies wait for it)
    active: () => opening || touring,
    // a different save is now in play (started over, or loaded): its own progress decides
    reset() {
      step = null;
      parked = null;
      touring = false;
      hide();
      opening = !h.seen().includes('intro') && !h.seen().includes('tut-done');
    },
  };
}
