// Opening a supply crate: the crate drops in and wobbles, its lid bursts off and the flaps fall
// open with light pouring out, rays turning behind it for as long as the screen stays up. Then
// each part pops out one at a time, rarest last, with Open Another and Done underneath.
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

// the title keeps TITLE_CLEAR px from the counters and TITLE_EDGE px from the screen's edge
const TITLE_CLEAR = 10;
const TITLE_EDGE = 12;

const ORDER = Object.keys(RARITY);

// A supply crate: the parts in `cs-shut` show while it is sealed, those in `cs-open` once it is open.
// The strongbox a won raid ends with: a steel case with gold corner plates, a gold lock and a
// gold strap over the lid. It uses the same shut and open layers as the supply crate.
export const RAID_CRATE_ART = `<svg viewBox="0 0 160 124"><defs><radialGradient id="rc-in" cx="0.5" cy="1" r="0.9"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.45" stop-color="#ffc94d"/><stop offset="1" stop-color="#7a4a1c"/></radialGradient><radialGradient id="rc-shine" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff6c4" stop-opacity="0.95"/><stop offset="0.5" stop-color="#ffd768" stop-opacity="0.5"/><stop offset="1" stop-color="#ffd768" stop-opacity="0"/></radialGradient><linearGradient id="rc-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe58a"/><stop offset="1" stop-color="#e0a21a"/></linearGradient><linearGradient id="rc-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fa6d6"/><stop offset="1" stop-color="#46578c"/></linearGradient><linearGradient id="rc-lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3d1f0"/><stop offset="1" stop-color="#7f93c4"/></linearGradient><clipPath id="rc-clip"><rect x="30" y="66" width="100" height="50" rx="8"/></clipPath></defs><g stroke="var(--ink)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"><g class="cs-open"><path d="M38 50 L122 50 L128 20 L32 20 Z" fill="#5a6ca0"/><path d="M44 44 L116 44 L120 26 L40 26 Z" fill="#3b4878" stroke="none"/><path d="M30 66 L130 66 L122 50 L38 50 Z" fill="url(#rc-in)"/><ellipse cx="80" cy="50" rx="52" ry="32" fill="url(#rc-shine)" stroke="none"/></g><rect x="30" y="66" width="100" height="50" rx="8" fill="url(#rc-body)"/><path d="M36 74 H124" stroke="#fff" stroke-opacity="0.3" stroke-width="3"/><g clip-path="url(#rc-clip)" stroke-width="3"><rect x="26" y="62" width="20" height="18" rx="4" fill="url(#rc-gold)"/><rect x="114" y="62" width="20" height="18" rx="4" fill="url(#rc-gold)"/><rect x="26" y="102" width="20" height="18" rx="4" fill="url(#rc-gold)"/><rect x="114" y="102" width="20" height="18" rx="4" fill="url(#rc-gold)"/></g><rect x="30" y="66" width="100" height="50" rx="8" fill="none"/><rect x="68" y="80" width="24" height="24" rx="5" fill="url(#rc-gold)"/><circle cx="80" cy="89" r="3.2" fill="var(--ink)" stroke="none"/><path d="M80 90 V98" stroke-width="3.4"/><g class="cs-shut"><rect x="24" y="46" width="112" height="26" rx="8" fill="url(#rc-lid)"/><path d="M30 53 H130" stroke="#fff" stroke-opacity="0.45" stroke-width="3"/><rect x="70" y="46" width="20" height="26" fill="url(#rc-gold)"/></g></g></svg>`;
export const CRATE_ART = `<svg viewBox="0 0 160 124"><defs><linearGradient id="cs-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9a05e"/><stop offset="1" stop-color="#8f5d2c"/></linearGradient><linearGradient id="cs-flap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3c88e"/><stop offset="1" stop-color="#d39a58"/></linearGradient><radialGradient id="cs-in" cx="0.5" cy="1" r="0.9"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.45" stop-color="#ffc94d"/><stop offset="1" stop-color="#7a4a1c"/></radialGradient><radialGradient id="cs-shine" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff6c4" stop-opacity="0.95"/><stop offset="0.5" stop-color="#ffd768" stop-opacity="0.5"/><stop offset="1" stop-color="#ffd768" stop-opacity="0"/></radialGradient></defs><g stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"><g class="cs-open"><path d="M42 50 L118 50 L124 24 L36 24 Z" fill="url(#cs-flap)"/><path d="M73 50 L87 50 L88 24 L72 24 Z" fill="var(--ink)" stroke="none"/><path d="M30 66 L130 66 L118 50 L42 50 Z" fill="url(#cs-in)"/><ellipse cx="80" cy="52" rx="52" ry="34" fill="url(#cs-shine)" stroke="none"/><path d="M30 66 L42 50 L18 36 L5 54 Z" fill="url(#cs-flap)"/><path d="M130 66 L118 50 L142 36 L155 54 Z" fill="url(#cs-flap)"/></g><rect x="30" y="66" width="100" height="50" rx="6" fill="url(#cs-wood)"/><path d="M72 66 H88 V116 H72 Z" fill="var(--ink)" stroke="none"/><path d="M34 72 H126" stroke="#fff" stroke-opacity="0.28" stroke-width="3" stroke-linecap="round"/><g class="cs-open"><path d="M30 66 L130 66 L137 82 L23 82 Z" fill="url(#cs-flap)"/><path d="M72 66 L88 66 L89 82 L71 82 Z" fill="var(--ink)" stroke="none"/></g><g class="cs-shut"><rect x="24" y="50" width="112" height="22" rx="6" fill="url(#cs-flap)"/><path d="M72 50 H88 V72 H72 Z" fill="var(--ink)" stroke="none"/></g></g></svg>`;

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
  // the open box (flaps out, lit from inside) with its closed lid drawn over the top until it pops
  crate.innerHTML = CRATE_ART;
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
  // The coin and crystal counters stay on top of this screen. Where the title would run under
  // them (a small phone, big text) it slides left to clear them, as far as the screen's edge allows.
  const title = wrap.querySelector<HTMLElement>('.cs-title')!;
  const clearWallet = () => {
    title.style.translate = '';
    const t = title.getBoundingClientRect();
    const w = document.querySelector('.wallet')?.getBoundingClientRect();
    const side = wrap.getBoundingClientRect().left + TITLE_EDGE;
    if (!w || !w.width || t.bottom <= w.top || t.top >= w.bottom || t.right <= w.left - TITLE_CLEAR) return;
    const over = t.right - (w.left - TITLE_CLEAR);
    title.style.translate = `${-Math.min(over, Math.max(0, t.left - side))}px 0`;
  };
  clearWallet();
  window.addEventListener('resize', clearWallet);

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
    window.removeEventListener('resize', clearWallet);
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
