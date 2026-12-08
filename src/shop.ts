// The Shop: a one-time Starter Pack, Eon Crystal packs, crafting parts, then the permanent perks (longer offline storage and No Ads), bought with
// real money through billing.ts. A purchase takes a second tap to confirm. Restore Purchases at
// the bottom brings back one-time purchases after a reinstall or on a new phone.
import { RARITY, SHOP_CRYSTALS, SHOP_NO_ADS, SHOP_PARTS, SHOP_STARTER, SHOP_STORAGE, WEAPON_TYPES, rarityStart, wCode, type ShopItem } from './balance';
import { LIVE, buy, restore } from './billing';
import { isOnline, netNote } from './net';
import { makeWeaponIcon } from './weaponArt';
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

// time left on an offer: days and hours, or hours and minutes on its last day
function left(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60e3));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), min = m % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${min}m` : `${min}m`;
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
  let tick = 0;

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
    // Try Again after a failure: the purchase was already confirmed, so it goes straight through
    const tryAgain = () => {
      armed = { id: item.id, until: Date.now() + 4000 };
      body.querySelector<HTMLButtonElement>(`[data-key="${item.id}"]`)?.click();
    };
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
      if (!isOnline()) {
        d.sound.no();
        if (await netNote('offline', 'Buying from the Shop')) tryAgain();
        return;
      }
      busy = true;
      const ok = await buy(item.id);
      busy = false;
      if (!ok) {
        d.sound.no();
        render();
        if (await netNote('buy-failed')) tryAgain();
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

    // the Starter Pack, until it's bought or its week runs out: a showcase card of everything inside
    const starterLeft = game.s.firstOpenAt + SHOP_STARTER.days * 864e5 - Date.now();
    if (!game.s.purchases[SHOP_STARTER.id] && starterLeft > 0) {
      const credits = SHOP_STARTER.credits;
      const item = SHOP_STARTER;
      const bought = card(item, el('span'), () => {
        game.s.crystals += SHOP_STARTER.crystals;
        game.s.credits += credits;
        game.addPart(SHOP_STARTER.parts.part, SHOP_STARTER.parts.n, 'shop');
        for (const name of SHOP_STARTER.weapons) {
          const f = WEAPON_TYPES.findIndex((w) => w.name === name);
          game.addWeapon(wCode(f, rarityStart(WEAPON_TYPES[f].rarity)), 'shop');
        }
        return `+${money(SHOP_STARTER.crystals)} Eon Crystals, +${money(credits)} coins, +${SHOP_STARTER.parts.n} ${partName(SHOP_STARTER.parts.part, SHOP_STARTER.parts.n)}, and ${SHOP_STARTER.weapons.join(', ')}`;
      });
      const buyBtn = bought.querySelector('button')!;
      buyBtn.classList.add('starter-buy');

      const timer = el('span', { cls: 'starter-timer' }, `Ends in ${left(starterLeft)}`);
      timer.dataset.ends = String(game.s.firstOpenAt + SHOP_STARTER.days * 864e5);
      const svgTile = (icon: string, big: string, small: string, cls: string) => {
        const t = el('li', { cls: `loot ${cls}` });
        const pic = el('span', { cls: 'loot-pic' });
        pic.innerHTML = `<svg aria-hidden="true"><use href="#${icon}"/></svg>`;
        t.append(pic, el('b', {}, big), el('small', {}, small));
        return t;
      };
      const loot = el('ul', { cls: 'starter-loot' },
        svgTile('i-crystal', money(SHOP_STARTER.crystals), 'Eon Crystals', 'gem'),
        svgTile('i-coin', money(credits), 'Coins', 'coin'));
      const parts = el('li', { cls: 'loot parts' });
      parts.append(partIcon(SHOP_STARTER.parts.part, 52), el('b', {}, String(SHOP_STARTER.parts.n)), el('small', {}, partName(SHOP_STARTER.parts.part, SHOP_STARTER.parts.n)));
      parts.firstElementChild!.classList.add('loot-pic');
      loot.append(parts);
      for (const name of SHOP_STARTER.weapons) {
        const r = WEAPON_TYPES.find((w) => w.name === name)!.rarity;
        const t = el('li', { cls: `loot weapon ${r}` });
        const pic = makeWeaponIcon(name, 52, dpr, RARITY[r].color);
        pic.className = 'loot-pic';
        pic.setAttribute('aria-hidden', 'true');
        t.append(pic, el('b', {}, name), el('small', {}, RARITY[r].name));
        loot.append(t);
      }
      const crystalPack = SHOP_CRYSTALS.find((c) => c.crystals === SHOP_STARTER.crystals);
      const shine = el('span', { cls: 'starter-shine' });
      shine.setAttribute('aria-hidden', 'true');
      body.append(el('section', { cls: 'starter' },
        shine,
        el('span', { cls: 'starter-ribbon' }, 'One-Time Offer'),
        el('div', { cls: 'starter-top' }, el('h3', {}, 'Starter Pack'), timer),
        loot,
        el('div', { cls: 'starter-foot' },
          el('p', { cls: 'starter-value' }, crystalPack ? `Costs less than the ${money(crystalPack.crystals)} crystals alone. Everything else is a bonus.` : 'Everything here for one low price.'),
          buyBtn)));
    }

    body.append(el('h3', {}, 'Eon Crystals'));
    const cr = el('div', { cls: 'shop-list' });
    for (const it of SHOP_CRYSTALS) {
      cr.append(card(it, crystalIcon(36), () => {
        game.s.crystals += it.crystals;
        return `+${money(it.crystals)} Eon Crystals`;
      }, false, RARITY.rare.color));
    }
    body.append(cr);

    body.append(el('h3', {}, 'Crafting Parts'));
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
      el('h3', {}, 'Offline Storage and No Ads'),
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
    if (!isOnline()) {
      d.sound.no();
      if (await netNote('offline', 'Restoring purchases')) restorePurchases();
      return;
    }
    busy = true;
    const have = permanent.filter((id) => (game.s.purchases[id] ?? 0) > 0);
    const ids = await restore(have);
    busy = false;
    if (!ids) {
      d.sound.no();
      if (await netNote('restore-failed')) restorePurchases();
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
      // the Starter Pack's countdown ticks while the Shop is open, and the offer goes when it ends
      window.clearInterval(tick);
      tick = window.setInterval(() => {
        if (!dlg.open) return window.clearInterval(tick);
        const t = body.querySelector<HTMLElement>('.starter-timer');
        if (!t) return;
        const ms = Number(t.dataset.ends) - Date.now();
        if (ms <= 0) render();
        else t.textContent = `Ends in ${left(ms)}`;
      }, 1000);
      dlg.showModal();
      render();
      body.scrollTop = 0;
      d.log('open-shop');
    },
  };
}
