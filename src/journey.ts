// The Journey panel (not shown while JOURNEY.on is false): Journey Stars, finishes, and the New Journey
// button (pressed twice to start, so a stray tap can't wipe a run).
import { BALANCE, JOURNEY } from './balance';
import type { Game } from './game';
import { fmt, say } from './format';
import { facts } from './facts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

// damage and credits multiplier for a number of stars, shown and spoken
const mult = (stars: number) => Math.pow(JOURNEY.perStar, Math.min(stars, JOURNEY.maxStars));
// "x100K" while small, then "x1e30"
const multText = (stars: number) => {
  const m = mult(stars);
  return 'x' + (m < 1e6 ? fmt(m) : m.toExponential(0).replace('+', ''));
};

export function journeyBox(game: Game, o: { done: () => void; speak: (t: string) => void }) {
  const s = game.s;
  const box = el('section', 'journey');
  box.setAttribute('aria-labelledby', 'journey-title');
  const h = el('h3', 'journey-title', 'Journey');
  h.id = 'journey-title';
  box.append(h);

  const lines: string[] = [];
  if (s.stars > 0) lines.push(`Journey Stars: ${s.stars}. Damage and coins ${multText(s.stars)}.`);
  if (s.finishes > 0) lines.push(s.finishes === 1 ? `Captain of the Edge: you broke the final giant once.` : `Captain of the Edge: you broke the final giant ${s.finishes} times.`);
  for (const t of lines) box.append(el('p', 'journey-line', t));

  const now = game.journeyStarsNow();
  if (now <= 0) {
    box.append(el('p', 'hint', `Reach sector ${JOURNEY.minSector} to start a New Journey (furthest so far: ${s.bestSector}). Each Journey Star multiplies damage and coins by ${JOURNEY.perStar}.`));
    return box;
  }
  const after = s.stars + now;
  box.append(
    el('p', 'journey-line big', `A New Journey now earns ${now} Journey Star${now === 1 ? '' : 's'}: damage and coins ${multText(after)} in all.`),
    el('p', 'hint', `1 star per ${JOURNEY.starSectors} sectors reached${s.finished ? `, +${JOURNEY.finishStars} for the final giant` : `, +${JOURNEY.finishStars} for the sector ${BALANCE.finalSector} giant`}.`),
    facts([
      { icon: 'i-coin', tone: 'red', title: 'Starts Over', text: 'Coins, upgrades, sectors, crate prices' },
      { icon: 'i-crystal', tone: 'green', title: 'You Keep', text: 'Crystals, weapons, parts, drones, skins, pilots, regions, songs, colony' },
    ], { label: 'What a New Journey resets' }),
    el('p', 'hint', 'Landmark giants pay out again.'),
  );
  const btn = el('button', 'primary journey-go', 'Start a New Journey');
  btn.type = 'button';
  let armed = false;
  btn.onclick = () => {
    if (!armed) {
      armed = true;
      btn.textContent = 'Tap again to start';
      btn.classList.add('confirming');
      o.speak(`Start a New Journey for ${now} Journey Stars? Press again to confirm.`);
      return;
    }
    if (game.newJourney()) o.done();
  };
  btn.setAttribute('aria-label', `Start a New Journey for ${now} Journey Stars, damage and coins times ${say(mult(after))} in all.`);
  box.append(btn);
  return box;
}
