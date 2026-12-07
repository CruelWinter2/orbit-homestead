// The first-time tutorial: a few speech bubbles that point at the real thing and wait for the
// player to do it. Welcome, how it works, tap to fire, buy an upgrade, steer under the weak spot, the menu
// tab. Later, the first giant gets a bubble of its own, and so does the first one that gets
// away. Every step shows once per save (its id goes in SaveData.seen); Skip Tutorial ends the
// opening steps at once. A save whose seen list holds "intro" has had its welcome and skips it all.

// a point, or (with w and h) a box whose top edge is centred on x, y
type Pt = { x: number; y: number; w?: number; h?: number };
export type TutorialEvent = 'tap' | 'buy' | 'menu' | 'bossStart' | 'bossFail';

interface Hooks {
  seen: () => string[];
  markSeen: (id: string) => void;
  // spoken straight away, ahead of anything waiting
  say: (text: string) => void;
  // something else has the screen (a dialog, the colony): bubbles wait
  busy: () => boolean;
  // the opening run has finished or been skipped
  done: () => void;
  // can the cheapest upgrade be bought right now
  canBuy: () => boolean;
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
  // part of the opening run (gets Skip Tutorial)
  opening?: boolean;
}

// taps on the scene that finish the "tap to fire" step
const TAPS_NEEDED = 5;
// seconds lined up on the weak spot that finish the steering step
const ALIGNED_SECONDS = 0.6;
// a step that the player may already have done stays up at least this long, to be read
const MIN_READ_SECONDS = 2.5;

// the whole of an element, for the ring to outline
const rectBox = (el: Element | null): Pt | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width) return null;
  return { x: r.left + r.width / 2, y: r.top, w: r.width, h: r.height };
};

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
  const OPENING: Step[] = [
    {
      id: 'tut-welcome',
      text: 'Welcome to the belt, Commander! Out here among the drifting rocks and far-off stars, miners like you make a living one asteroid at a time. It’s quiet, honest work, and the view never gets old. We’re glad you’re here.',
      at: () => null,
      button: 'Glad to Be Here',
      opening: true,
    },
    {
      id: 'tut-fleet',
      text: 'Here’s how it works. Your fleet mines asteroids for credits all on its own, even while you’re away. You lend a hand, and spend what you earn to grow.',
      at: () => null,
      button: 'Let’s Go',
      opening: true,
    },
    {
      id: 'tut-tap',
      text: 'Tap anywhere to fire extra shots.',
      spoken: 'Tap the scene, or use the Fire an extra shot button, to fire extra shots.',
      at: () => {
        const r = h.points().rock;
        return r ? { x: r.x, y: r.y + r.r * 0.9 } : null;
      },
      side: 'below',
      doneOn: 'tap',
      times: TAPS_NEEDED,
      opening: true,
    },
    {
      id: 'tut-upgrade',
      text: 'You have credits! Tap Laser to hit harder.',
      spoken: 'You have credits! Buy a Laser upgrade to hit harder.',
      ready: h.canBuy,
      at: () => rectBox(document.querySelector('#upgrade-list .card:not([hidden])')),
      doneOn: 'buy',
      opening: true,
    },
    {
      id: 'tut-steer',
      text: 'Drag your ship under the glowing weak spot. Hits there do 25% more damage.',
      spoken: 'Use the Line up on the weak spot button to steer under the glowing weak spot. Hits there do 25% more damage.',
      ready: () => !!h.points().target,
      at: () => h.points().target,
      doneWhen: (dt) => {
        held = h.aligned() ? held + dt : 0;
        return held >= ALIGNED_SECONDS && shownFor() >= MIN_READ_SECONDS;
      },
      opening: true,
    },
    {
      id: 'tut-menu',
      text: 'Your Hangar, Colony, Ranks and Shop are in this menu.',
      spoken: 'Your Hangar, Colony, Ranks and Shop are in the Menus button.',
      at: () => rectPoint(document.getElementById('side-toggle'), 'centre'),
      doneOn: 'menu',
      button: 'Got It',
      opening: true,
    },
    {
      id: 'tut-done',
      text: 'That’s everything, Commander. The belt is yours now: break asteroids, push to new sectors, and keep that fleet growing. Every upgrade counts. Good luck out there!',
      at: () => null,
      button: 'Let’s Mine',
      lasts: 12,
      opening: true,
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
      text: 'The giant got away. Buy upgrades to hit harder, and it comes back for another try.',
      at: () => rectBox(document.querySelector('#upgrade-list .card:not([hidden])')),
      button: 'Got It',
      lasts: 9,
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
  row.append(skip, go);
  box.append(text, row);
  const ring = document.createElement('div');
  ring.className = 'coach-ring';
  ring.setAttribute('aria-hidden', 'true');
  ring.hidden = true;
  document.getElementById('app')!.append(ring, box);

  let step: Step | null = null;
  let count = 0;
  let shownAt = 0;
  // the opening run is on for a save that has never seen the welcome
  let opening = !h.seen().includes('intro') && !h.seen().includes('tut-done');
  // later bubbles belong to players who came through the tutorial
  const later = () => h.seen().includes('tut-welcome');

  const nextOpening = () => OPENING.find((s) => !h.seen().includes(s.id)) ?? null;

  function finish() {
    if (!step) return;
    h.markSeen(step.id);
    if (step.id === 'tut-done') {
      h.markSeen('intro');
      opening = false;
      h.done();
    }
    step = null;
    hide();
  }

  function hide() {
    box.hidden = true;
    ring.hidden = true;
  }

  function show(s: Step) {
    step = s;
    count = 0;
    held = 0;
    shownAt = performance.now();
    text.textContent = s.text;
    go.hidden = !s.button;
    go.textContent = s.button ?? '';
    skip.hidden = !s.opening || s.id === 'tut-done';
    row.hidden = go.hidden && skip.hidden;
    box.hidden = false;
    box.classList.remove('coach-in');
    void box.offsetWidth;
    box.classList.add('coach-in');
    place();
    h.say(s.spoken ?? s.text);
    if (s.id === 'tut-welcome' || s.id === 'tut-fleet' || s.id === 'tut-done') go.focus({ preventScroll: true });
  }

  // puts the bubble above or below what it points at, kept on screen
  function place() {
    if (!step) return;
    const p = step.at();
    // bubbles stay inside the game's column (the whole window on a phone)
    const app = document.getElementById('app')!.getBoundingClientRect();
    const minX = Math.max(0, app.left);
    const maxX = Math.min(window.innerWidth, app.right);
    const vh = window.innerHeight;
    const bw = box.offsetWidth;
    const bh = box.offsetHeight;
    if (!p) {
      ring.hidden = true;
      box.style.left = `${Math.round((minX + maxX - bw) / 2)}px`;
      box.style.top = `${Math.round(vh * 0.52 - bh / 2)}px`;
      box.dataset.tail = 'none';
      return;
    }
    ring.hidden = false;
    // a box gets an outline around it; a point gets the round ring centred on it
    const isBox = p.w !== undefined && p.h !== undefined;
    const pad = 6;
    ring.classList.toggle('box', isBox);
    ring.style.width = isBox ? `${Math.round(p.w! + pad * 2)}px` : '';
    ring.style.height = isBox ? `${Math.round(p.h! + pad * 2)}px` : '';
    ring.style.left = `${Math.round(isBox ? p.x - p.w! / 2 - pad : p.x - 22)}px`;
    ring.style.top = `${Math.round(isBox ? p.y - pad : p.y - 22)}px`;
    const below = step.side ? step.side === 'below' : p.y < vh * 0.4;
    const gap = isBox ? 18 : 30;
    const top = below ? p.y + (isBox ? p.h! : 0) + gap : p.y - gap - bh;
    const left = Math.max(minX + 10, Math.min(maxX - bw - 10, p.x - bw / 2));
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(Math.max(10, Math.min(vh - bh - 10, top)))}px`;
    box.dataset.tail = below ? 'up' : 'down';
    box.style.setProperty('--tail-x', `${Math.round(Math.max(18, Math.min(bw - 18, p.x - left)))}px`);
  }

  go.addEventListener('click', finish);
  skip.addEventListener('click', () => {
    for (const s of OPENING) if (!h.seen().includes(s.id)) h.markSeen(s.id);
    h.markSeen('intro');
    opening = false;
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
      if (h.busy()) {
        if (!box.hidden) hide();
        return;
      }
      if (step) {
        if (box.hidden) {
          box.hidden = false;
          shownAt = performance.now();
        }
        if (step.doneWhen?.(dt)) finish();
        else if (step.lasts && performance.now() - shownAt > step.lasts * 1000) finish();
        else place();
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
    on(e: TutorialEvent) {
      if (step?.doneOn === e && ++count >= (step.times ?? 1)) {
        finish();
        return;
      }
      if ((e === 'bossStart' || e === 'bossFail') && !opening && later()) {
        const s = LATER[e];
        if (h.seen().includes(s.id)) return;
        if (step) finish();
        show(s);
      }
    },
    // the opening run is still going (the daily supplies wait for it)
    active: () => opening,
    // a different save is now in play (started over, or loaded): its own progress decides
    reset() {
      step = null;
      hide();
      opening = !h.seen().includes('intro') && !h.seen().includes('tut-done');
    },
  };
}
