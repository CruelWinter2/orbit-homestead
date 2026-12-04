// The Journey panel at the top of the Ranks screen: Journey Stars, finishes, and the New Journey
// button (pressed twice to start, so a stray tap can't wipe a run).
import { BALANCE, JOURNEY } from './balance';
import type { Game } from './game';
import { fmt, say } from './format';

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
  if (s.stars > 0) lines.push(`Journey Stars: ${s.stars}. Damage and credits ${multText(s.stars)}.`);
  if (s.finishes > 0) lines.push(s.finishes === 1 ? `Captain of the Edge: you broke the final giant once.` : `Captain of the Edge: you broke the final giant ${s.finishes} times.`);
  for (const t of lines) box.append(el('p', 'journey-line', t));

  const now = game.journeyStarsNow();
  if (now <= 0) {
    box.append(el('p', 'hint', `Reach sector ${JOURNEY.minSector} to start a New Journey: back to sector 1 with Journey Stars that multiply your damage and credits by ${JOURNEY.perStar} each. This journey's furthest: sector ${s.bestSector}.`));
    return box;
  }
  const after = s.stars + now;
  box.append(
    el('p', 'journey-line big', `A New Journey now earns ${now} Journey Star${now === 1 ? '' : 's'}: damage and credits ${multText(after)} in all.`),
    el('p', 'hint', `One star for every ${JOURNEY.starSectors} sectors of this journey's furthest (sector ${s.bestSector})${s.finished ? `, plus ${JOURNEY.finishStars} for breaking the final giant` : `, plus ${JOURNEY.finishStars} more for breaking the giant in sector ${BALANCE.finalSector}`}.`),
    el('p', 'hint', 'Starts over: credits, Laser Power, Fire Rate and Cargo levels, sectors and crate prices. Stays: Eon Crystals, weapons, parts, drones, skins, pilots, regions, songs and the colony. Landmark giants pay out again.'),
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
  btn.setAttribute('aria-label', `Start a New Journey for ${now} Journey Stars, damage and credits times ${say(mult(after))} in all.`);
  box.append(btn);
  return box;
}
