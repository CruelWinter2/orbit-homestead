// The Shop: Eon Crystal packs, crafting parts, then the permanent perks (longer offline storage and No Ads), bought with
// real money through billing.ts. A purchase takes a second tap to confirm. Restore Purchases at
// the bottom brings back one-time purchases after a reinstall or on a new phone.
import { RARITY, SHOP_CRYSTALS, SHOP_NO_ADS, SHOP_PARTS, SHOP_STORAGE, type ShopItem } from './balance';
import { LIVE, buy, restore } from './billing';
import { drawPart, partName } from './partArt';
import { money } from './format';
import type { Game } from './game';
import { closePopup } from './popups';

export interface ShopDeps {
  game: Game;
  speak: (text: string) => void;
  toast: (text: string) => void;
  sound: { ok: () => void; no: () => void; claim: () => void };
  save: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
  changed: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  for (const k of kids) e.append(k);
  return e;
}

const days = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hours`);

export function initShop(d: ShopDeps) {
  const { game } = d;
  const dlg = document.getElementById('shop') as HTMLDialogElement;
  const body = dlg.querySelector('.sheet-body') as HTMLElement;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // the product waiting for its confirming second tap, and when that runs out
  let armed: { id: string; until: number } | null = null;
  let busy = false;

  dlg.querySelector('.sheet-close')!.addEventListener('click', () => closePopup(dlg));

  function crystalIcon(size: number) {
    const s = el('span', { cls: 'shop-icon' });
    s.innerHTML = `<svg aria-hidden="true" width="${size}" height="${size}"><use href="#i-crystal"/></svg>`;
    return s;
  }

  function partIcon(id: string, size: number) {
    const c = el('canvas', { cls: 'shop-icon' });
    c.width = c.height = size * dpr;
    c.style.width = c.style.height = `${size}px`;
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawPart(g, id, size / 2, size / 2, size * 0.42);
    return c;
  }

  // One product card. `owned` marks a permanent upgrade already bought (or bettered).
  function card(item: ShopItem, art: Node, grant: () => string, owned = false, tint = '') {
    const c = el('div', { cls: 'shop-card' + (owned ? ' owned' : '') });
    if (tint) c.style.setProperty('--rar', tint);
    const isArmed = armed?.id === item.id && armed.until > Date.now();
    const b = el('button', { type: 'button', cls: 'mini ' + (owned ? '' : isArmed ? 'hot confirming' : 'buy') }, owned ? 'Owned' : isArmed ? 'Tap to confirm' : item.price);
    b.dataset.key = item.id;
    b.setAttribute('aria-label', owned
      ? `${item.name}. Already yours.`
      : isArmed
        ? `Confirm: buy ${item.name} for ${item.price}.${LIVE ? '' : ' Test build, no charge.'}`
        : `${item.name}, ${item.price}. ${item.about}`);
    if (owned) b.setAttribute('aria-disabled', 'true');
    b.onclick = async () => {
      if (owned || busy) return;
      if (!(armed?.id === item.id && armed.until > Date.now())) {
        armed = { id: item.id, until: Date.now() + 4000 };
        d.speak(`Tap again to buy ${item.name} for ${item.price}.`);
        render();
        setTimeout(() => {
          if (armed?.id === item.id && armed.until <= Date.now()) {
            armed = null;
            if (dlg.open) render();
          }
        }, 4100);
        return;
      }
      armed = null;
      busy = true;
      const ok = await buy(item.id);
      busy = false;
      if (!ok) {
        d.sound.no();
        d.speak('The purchase didn’t go through. You weren’t charged.');
        render();
        return;
      }
      const got = grant();
      game.s.purchases[item.id] = (game.s.purchases[item.id] ?? 0) + 1;
      d.log('purchase', { id: item.id, price: item.price, test: !LIVE });
      d.sound.claim();
      d.speak(`Thank you! ${got}`);
      d.toast(got);
      d.save();
      d.changed();
      render();
    };
    c.append(art, el('span', { cls: 'shop-text' }, el('b', {}, item.name), el('small', {}, item.about)), b);
    return c;
  }

  function render() {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
    const scroll = body.scrollTop;
    body.replaceChildren();
    if (!LIVE) body.append(el('p', { cls: 'shop-note' }, 'Test build: purchases here are free and nothing is charged. Real payments come with the store release.'));

    body.append(el('h3', {}, 'Eon Crystals'));
    const cr = el('div', { cls: 'shop-list' });
    for (const it of SHOP_CRYSTALS) {
      cr.append(card(it, crystalIcon(36), () => {
        game.s.crystals += it.crystals;
        return `+${money(it.crystals)} Eon Crystals`;
      }, false, RARITY.rare.color));
    }
    body.append(cr);

    body.append(el('h3', {}, 'Crafting parts'));
    const pt = el('div', { cls: 'shop-list' });
    for (const it of SHOP_PARTS) {
      pt.append(card(it, partIcon(it.part, 36), () => {
        game.addPart(it.part, it.n, 'shop');
        return `+${money(it.n)} ${partName(it.part, it.n)}`;
      }, false, RARITY[it.part].color));
    }
    body.append(pt);

    // the permanent perks: offline storage, then No Ads, under one padded header
    body.append(el('div', { cls: 'shop-perks-head' },
      el('h3', {}, 'Offline storage and No Ads'),
      el('p', {}, `Your fleet keeps earning while the app is closed: ${days(game.offlineHours())} right now (12 hours free). No Ads removes the game's ads. Both are yours for good.`)));
    const st = el('div', { cls: 'shop-list' });
    for (const it of SHOP_STORAGE) {
      const owned = game.s.offlineHours >= it.hours;
      st.append(card(it, el('span', { cls: 'shop-clock', textContent: `${it.hours / 24}d` }), () => {
        game.s.offlineHours = Math.max(game.s.offlineHours, it.hours);
        return `Offline storage is now ${days(game.offlineHours())}.`;
      }, owned, RARITY.legendary.color));
    }
    st.append(card(SHOP_NO_ADS, el('span', { cls: 'shop-clock no-ads', textContent: 'AD' }), () => 'Ads are gone for good.', game.noAds(), RARITY.epic.color));
    body.append(st);

    const rb = el('button', { type: 'button', cls: 'mini restore-btn' }, 'Restore Purchases');
    rb.dataset.key = 'restore';
    rb.onclick = () => void restorePurchases();
    body.append(el('div', { cls: 'shop-restore' }, rb, el('small', {}, 'Bought No Ads or offline storage before? Get them back on this phone.')));
    body.scrollTop = scroll;
    if (focusKey) (body.querySelector(`[data-key="${focusKey}"]`) as HTMLElement | null)?.focus();
  }

  // The one-time products: No Ads and the offline storage upgrades.
  const permanent = [SHOP_NO_ADS.id, ...SHOP_STORAGE.map((s) => s.id)];
  async function restorePurchases() {
    if (busy) return;
    busy = true;
    const have = permanent.filter((id) => (game.s.purchases[id] ?? 0) > 0);
    const ids = await restore(have);
    busy = false;
    if (!ids) {
      d.sound.no();
      d.speak('Couldn’t reach the store to restore purchases. Try again in a moment.');
      d.toast('Couldn’t reach the store');
      return;
    }
    const names: string[] = [];
    for (const id of ids) {
      if (!permanent.includes(id)) continue;
      game.s.purchases[id] = Math.max(1, game.s.purchases[id] ?? 0);
      const st = SHOP_STORAGE.find((s) => s.id === id);
      if (st) game.s.offlineHours = Math.max(game.s.offlineHours, st.hours);
      names.push(id === SHOP_NO_ADS.id ? SHOP_NO_ADS.name : st!.name);
    }
    d.log('restore-purchases', { n: names.length, test: !LIVE });
    const msg = names.length ? `Restored: ${names.join(', ')}.` : 'Nothing to restore. One-time purchases you make show up here.';
    if (names.length) d.sound.claim();
    d.speak(msg);
    d.toast(names.length ? 'Purchases restored' : 'Nothing to restore');
    d.save();
    d.changed();
    render();
  }

  return {
    open() {
      armed = null;
      dlg.showModal();
      render();
      body.scrollTop = 0;
      d.log('open-shop');
    },
  };
}
