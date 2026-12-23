// Opening a supply crate: the crate drops in and wobbles, its lid bursts off in a flash of light,
// then each part pops out one at a time, rarest last, with Open Another and Done underneath.
// About a second and a half; a tap skips to the end. With reduced motion the parts just appear.
import { RARITY } from './balance';
import { drawPart, partName, partRarity } from './partArt';

export interface CrateShowOpts {
  host: HTMLElement; // where the overlay goes (inside the open dialog, so it sits on top)
  parts: { id: string; n: number }[];
  calm: boolean;
  againPrice: string; // the next crate's price, as shown on the button
  againSaid: string; // the button's spoken label
  canAgain: boolean;
  onAgain: () => void; // tries to buy the next crate; on success the caller closes this one
  onDone: () => void;
}

// Timings in ms: when the lid pops, when the first part comes out, the gap between parts.
const T = { lid: 420, first: 560, gap: 280 };

const ORDER = Object.keys(RARITY);

function el(tag: string, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function showCrate(o: CrateShowOpts): () => void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // one card per part, the rarest last so the best comes out at the end
  const each = o.parts.flatMap((p) => Array.from({ length: p.n }, () => p.id))
    .sort((a, b) => ORDER.indexOf(partRarity(a)) - ORDER.indexOf(partRarity(b)));

  const wrap = el('div', 'cs' + (o.calm ? ' calm' : ''));
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Supply crate opened');
  const stage = el('div', 'cs-stage');
  const rays = el('div', 'cs-rays');
  const crate = el('div', 'cs-crate');
  crate.append(el('span', 'cs-lid'), el('span', 'cs-box'));
  rays.setAttribute('aria-hidden', 'true');
  crate.setAttribute('aria-hidden', 'true');
  const row = el('div', 'cs-parts');
  each.forEach((id, i) => {
    const r = partRarity(id);
    const card = el('div', `cs-part ${r}`);
    card.style.setProperty('--rar', RARITY[r].color);
    card.style.setProperty('--rar-deep', RARITY[r].deep);
    card.style.setProperty('--delay', `${T.first + i * T.gap}ms`);
    const c = document.createElement('canvas');
    const size = 64;
    c.width = c.height = size * dpr;
    c.style.width = c.style.height = `${size}px`;
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawPart(g, id, size / 2, size / 2, size * 0.4);
    card.append(el('span', 'cs-glow'), c, el('b', 'cs-name', partName(id, 1)));
    row.append(card);
  });
  stage.append(rays, crate);
  const btns = el('div', 'cs-btns');
  const again = el('button', 'mini buy cs-again') as HTMLButtonElement;
  again.type = 'button';
  again.innerHTML = '<span>Open Another</span><svg aria-hidden="true"><use href="#i-coin"/></svg>';
  again.append(o.againPrice);
  again.setAttribute('aria-label', o.againSaid);
  if (!o.canAgain) again.setAttribute('aria-disabled', 'true');
  const done = el('button', 'mini cs-done', 'Done') as HTMLButtonElement;
  done.type = 'button';
  btns.append(again, done);
  btns.style.setProperty('--delay', `${T.first + each.length * T.gap}ms`);
  wrap.append(el('h3', 'cs-title', 'Supply Crate'), stage, row, btns);
  o.host.append(wrap);

  const timers: number[] = [];
  let finished = o.calm;
  const finish = () => {
    if (finished) return;
    finished = true;
    wrap.classList.add('skip');
    timers.forEach((t) => clearTimeout(t));
    done.focus({ preventScroll: true });
  };
  if (o.calm) requestAnimationFrame(() => done.focus({ preventScroll: true }));
  else timers.push(window.setTimeout(finish, T.first + each.length * T.gap + 400));

  // Escape closes the crate, not the Hangar under it
  const dlg = o.host.closest('dialog');
  const onCancel = (e: Event) => {
    e.preventDefault();
    close();
  };
  dlg?.addEventListener('cancel', onCancel);
  const close = () => {
    timers.forEach((t) => clearTimeout(t));
    dlg?.removeEventListener('cancel', onCancel);
    wrap.remove();
  };
  // a tap anywhere before the end skips to it
  wrap.addEventListener('pointerdown', (e) => {
    if (!finished && !(e.target as HTMLElement).closest('button')) finish();
  });
  again.onclick = () => {
    if (!finished) { finish(); return; }
    o.onAgain();
  };
  done.onclick = () => {
    close();
    o.onDone();
  };
  return close;
}
