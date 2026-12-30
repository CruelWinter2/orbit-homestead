// While a menu that spends or shows money is open, the coin and crystal counters stay lit above
// the dimmed screen, in the same spot, and the menu reaches up to just below them.
// The lit copy is a popover inside the open menu: popovers sit above a menu's backdrop, and
// being inside the menu keeps it readable to screen readers.

import { liveCrystals } from './eonIcon';

const MENUS = ['shop', 'ranks', 'hangar', 'greenhouse', 'depot', 'cantina', 'docks'];
// room left between the lowest counter and the top of the menu (px)
const GAP = 8;

export function initLitWallet() {
  const box = document.createElement('div');
  if (!('showPopover' in box)) return;
  box.id = 'lit-wallet';
  box.setAttribute('popover', 'manual');
  box.innerHTML = `
    <p class="pill"><svg aria-hidden="true"><use href="#i-coin"/></svg><span class="num" aria-hidden="true"></span><span class="sr-only"></span></p>
    <p class="pill"><svg aria-hidden="true"><use href="#i-crystal"/></svg><span class="num" aria-hidden="true"></span><span class="sr-only"></span></p>`;
  liveCrystals(box);
  const [coinNum, coinSr, crysNum, crysSr] = [...box.querySelectorAll<HTMLElement>('.num, .sr-only')];
  const colony = document.getElementById('colony-screen')!;
  const copies = [...box.querySelectorAll<HTMLElement>('.pill')];
  let menu: HTMLDialogElement | null = null;

  // the counters the player was looking at when the menu opened: the colony's or the orbit's
  const source = () => {
    const inColony = !colony.hidden;
    const wallet = document.querySelector<HTMLElement>(inColony ? '.colony-hud .wallet' : '.hud .wallet')!;
    const coins = document.getElementById(inColony ? 'colony-credits' : 'credits')!;
    const crystals = document.getElementById(inColony ? 'colony-crystals' : 'crystals')!;
    return { wallet, coins, crystals, spoken: inColony ? null : document.getElementById('credits-sr') };
  };

  const copy = () => {
    const s = source();
    const set = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
    set(coinNum, s.coins.textContent ?? '');
    set(crysNum, s.crystals.textContent ?? '');
    set(coinSr, s.spoken?.textContent || `${s.coins.textContent} coins`);
    set(crysSr, `${s.crystals.textContent} Eon Crystals`);
  };

  const place = () => {
    if (!menu) return;
    const pills = [...source().wallet.querySelectorAll<HTMLElement>('.pill')];
    if (!pills.length || !pills[0].getClientRects().length) return;
    // each lit counter lies exactly on its real one, right edges lined up: it is put in the corner,
    // measured there, and moved by the difference, so the page's zoom and scroll bars don't matter
    copies.forEach((c, i) => {
      const r = pills[i].getBoundingClientRect();
      c.style.left = c.style.top = '0px';
      const at = c.getBoundingClientRect();
      c.style.left = `${r.right - at.right}px`;
      c.style.top = `${r.top - at.top}px`;
    });
    const last = pills[pills.length - 1].getBoundingClientRect();
    // the counters' drop shadow hangs 3px below them
    menu.style.setProperty('--lit-top', `${Math.ceil(last.bottom + 3 + GAP)}px`);
  };

  // the copy follows every change to the real counters while it shows
  const watch = new MutationObserver(() => {
    if (!menu) return;
    copy();
    place();
  });
  for (const id of ['credits', 'crystals', 'credits-sr', 'colony-credits', 'colony-crystals']) {
    const el = document.getElementById(id);
    if (el) watch.observe(el, { childList: true, characterData: true, subtree: true });
  }

  const show = (dlg: HTMLDialogElement) => {
    menu = dlg;
    dlg.classList.add('lit');
    dlg.querySelector('.sheet-head')!.after(box);
    copy();
    box.showPopover();
    place();
    // the real counters give way to the lit ones, so there is only ever one of each to see
    document.documentElement.classList.add('wallet-lit');
  };
  const hide = (dlg: HTMLDialogElement) => {
    if (menu !== dlg) return;
    if (box.matches(':popover-open')) box.hidePopover();
    dlg.classList.remove('lit');
    document.documentElement.classList.remove('wallet-lit');
    menu = null;
  };

  for (const id of MENUS) {
    const dlg = document.getElementById(id) as HTMLDialogElement | null;
    if (!dlg) continue;
    new MutationObserver(() => (dlg.open ? show(dlg) : hide(dlg))).observe(dlg, { attributes: true, attributeFilter: ['open'] });
  }
  window.addEventListener('resize', place);
}
