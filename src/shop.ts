// The Shop, top to bottom: a one-time Starter Pack, Multipliers (bought with Eon Crystals),
// crafting parts, the permanent perks (longer offline storage and No Ads), then Eon Crystal
// packs. Everything but the multipliers is bought with real money through billing.ts. A purchase
// takes a second tap to confirm. Restore Purchases at the bottom brings back one-time purchases
// after a reinstall or on a new phone.
import { MULTIPLIERS, MULTIPLIER_MAX_HOURS, PACK_BONUS, RARITY, SHOP_CRYSTALS, type BoostKind, SHOP_NO_ADS, SHOP_PARTS, SHOP_STARTER, SHOP_STORAGE, storageOffer, WEAPON_TYPES, rarityStart, wCode, type ShopItem } from './balance';
import { onPage } from './canvasCache';
import { LIVE, buy, restore } from './billing';
import { isOnline, netNote } from './net';
import { makeWeaponIcon } from './weaponArt';
import { drawPart, partName } from './partArt';
import { grouped, money } from './format';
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
  // No Ads has just been bought or restored: the game takes the banner away and restarts
  adsGone: () => void;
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
  return d ? (h ? `${d}d ${h}h` : `${d}d`) : h ? (min ? `${h}h ${min}m` : `${h}h`) : `${min}m`;
}

// time left on a multiplier, written and spoken
function runLeft(ms: number) {
  const m = Math.ceil(ms / 60e3), h = Math.floor(m / 60), min = m % 60;
  const spoken = [h ? `${h} hour${h === 1 ? '' : 's'}` : '', min ? `${min} minute${min === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
  return { short: h ? (min ? `${h}h ${min}m` : `${h}h`) : `${min}m`, spoken };
}

// each multiplier's icon: the same pictures as the upgrade it speeds up
const MULT_ICON: Record<BoostKind, string> = { credits: 'i-coin', damage: 'i-bolt', rate: 'i-hangar' };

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
    const c = onPage(el('canvas', { cls: 'shop-icon' }));
    c.width = c.height = size * dpr;
    c.style.width = c.style.height = `${size}px`;
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawPart(g, id, size / 2, size / 2, size * 0.42);
    return c;
  }

  // One product card. `owned` marks a permanent upgrade already bought (or bettered).
  // `ribbon`: a short gold label across the card's top edge, also read out with the price.
  // `off`: a percent taken off the price, worn as a small red badge on the button's corner.
  // `product`: the store product to charge, when it isn't the item's own
  function card(item: ShopItem, art: Node, grant: () => string, owned = false, tint = '', ribbon = '', off = 0, product = item.id) {
    const c = el('div', { cls: 'shop-card' + (owned ? ' owned' : '') + (ribbon ? ' has-ribbon' : '') });
    if (tint) c.style.setProperty('--rar', tint);
    const isArmed = armed?.id === item.id && armed.until > Date.now();
    const b = el('button', { type: 'button', cls: 'mini ' + (owned ? '' : isArmed ? 'hot confirming' : 'buy') }, owned ? 'Owned' : isArmed ? 'Tap to Confirm' : item.price);
    b.dataset.key = item.id;
    if (off && !owned) b.append(el('span', { cls: 'off-badge' }, `-${off}%`));
    b.setAttribute('aria-label', owned
      ? `${item.name}. Already yours.`
      : isArmed
        ? `Confirm: buy ${item.name} for ${item.price}.${LIVE ? '' : ' Test build, no charge.'}`
        : `${item.name}, ${item.price}.${off ? ` ${off}% off.` : ''}${ribbon ? ` ${ribbon}.` : ''} ${item.about}`);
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
      const ok = await buy(product);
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
      if (item.id === SHOP_NO_ADS.id) d.adsGone();
    };
    if (ribbon) c.append(el('span', { cls: 'pack-ribbon' }, ribbon));
    c.append(art, el('span', { cls: 'shop-text' }, el('b', {}, item.name), el('small', {}, item.about)), b);
    return c;
  }

  // One multiplier: what it does, time left while it runs, and a crystal price. Bought on the
  // spot with Eon Crystals, after a confirming second tap like everything else here.
  function multCard(kind: BoostKind) {
    const m = MULTIPLIERS[kind];
    const id = `mult_${kind}`;
    const c = el('div', { cls: `shop-card mult-card mult-${kind}` });
    const badge = el('span', { cls: 'mult-badge' });
    badge.innerHTML = `<svg aria-hidden="true"><use href="#${MULT_ICON[kind]}"/></svg>`;
    const pic = el('span', { cls: 'mult-pic' }, badge, el('b', {}, `${m.mult}x`));
    const runs = game.multLeft(kind);
    const status = el('small', { cls: 'mult-left' + (runs > 0 ? ' on' : '') }, runs > 0 ? `Running: ${runLeft(runs).short} left` : `Adds ${m.minutes} minutes`);
    status.dataset.kind = kind;
    const room = game.multRoom(kind);
    status.dataset.room = room ? '1' : '0';
    const short = game.s.crystals < m.crystals;
    const isArmed = armed?.id === id && armed.until > Date.now();
    const b = el('button', { type: 'button', cls: 'mini mult-buy ' + (!room ? '' : isArmed ? 'hot confirming' : short ? '' : 'buy') });
    b.dataset.key = id;
    if (!room) b.append('Full');
    else if (isArmed) b.append('Tap to Confirm');
    else b.append(crystalIcon(18), money(m.crystals));
    const running = runs > 0 ? ` Running, ${runLeft(runs).spoken} left.` : '';
    b.setAttribute('aria-label', !room
      ? `${m.name}. ${running} Full: up to ${MULTIPLIER_MAX_HOURS} hours can be banked.`
      : isArmed
        ? `Confirm: buy ${m.minutes} minutes of ${m.name} for ${m.crystals} Eon Crystals.`
        : `${m.name}, ${m.minutes} minutes for ${m.crystals} Eon Crystals. ${m.about}${running}${short ? ' Not enough Eon Crystals.' : ''}`);
    if (!room || short) b.setAttribute('aria-disabled', 'true');
    b.onclick = () => {
      if (!room) {
        d.sound.no();
        d.speak(`${m.name} is full. Up to ${MULTIPLIER_MAX_HOURS} hours can be banked.`);
        d.toast(`${m.name} Is Full`);
        return;
      }
      if (game.s.crystals < m.crystals) {
        d.sound.no();
        d.speak(`You need ${money(m.crystals - game.s.crystals)} more Eon Crystals.`);
        d.toast(`Need ${money(m.crystals - game.s.crystals)} More Eon Crystals`);
        return;
      }
      if (!(armed?.id === id && armed.until > Date.now())) {
        armed = { id, until: Date.now() + 4000 };
        d.speak(`Tap again to buy ${m.minutes} minutes of ${m.name} for ${m.crystals} Eon Crystals.`);
        render();
        setTimeout(() => {
          if (armed?.id === id && armed.until <= Date.now()) {
            armed = null;
            if (dlg.open) render();
          }
        }, 4100);
        return;
      }
      armed = null;
      if (!game.buyMultiplier(kind)) {
        d.sound.no();
        render();
        return;
      }
      const t = runLeft(game.multLeft(kind));
      d.sound.claim();
      d.speak(`${m.name} on, ${t.spoken} left.`);
      d.toast(`${m.name}: ${t.short} left`);
      d.save();
      d.changed();
      render();
    };
    c.append(pic, el('span', { cls: 'shop-text' }, el('b', {}, m.name), el('small', {}, m.about), status), b);
    return c;
  }

  function render() {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
    const scroll = body.scrollTop;
    body.replaceChildren();
    if (!LIVE) body.append(el('p', { cls: 'shop-note' }, 'Test build: purchases here are free and nothing is charged. Real payments come with the store release.'));

    // the Starter Pack, until it's bought or its days run out: a showcase card of everything inside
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
        const pic = onPage(makeWeaponIcon(name, 52, dpr, RARITY[r].color));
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
          el('p', { cls: 'starter-value' }, crystalPack ? `Costs less than the ${money(crystalPack.crystals)} Eon Crystals alone. Everything else is a bonus.` : 'Everything here for one low price.'),
          buyBtn)));
    }

    body.append(el('div', { cls: 'shop-perks-head' },
      el('h3', {}, 'Multipliers'),
      el('p', {}, `Bought with Eon Crystals. Each buy adds ${MULTIPLIERS.credits.minutes} minutes, up to ${MULTIPLIER_MAX_HOURS} hours. A meal boost of the same kind doesn't add on top.`)));
    const mu = el('div', { cls: 'shop-list' });
    for (const k of ['credits', 'damage', 'rate'] as BoostKind[]) mu.append(multCard(k));
    body.append(mu);

    body.append(el('h3', {}, 'Parts'));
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
      el('h3', {}, 'Storage and Ads'),
      el('p', {}, `Earn while the app is closed: ${days(game.offlineHours())} now, 12 hours free. Both are yours for good.`)));
    const st = el('div', { cls: 'shop-list' });
    for (const it of SHOP_STORAGE) {
      const owned = game.s.offlineHours >= it.hours;
      // a package already owned comes off the price of the bigger ones
      const offer = storageOffer(it, game.s.offlineHours);
      const cut = !owned && offer.off > 0;
      st.append(card(cut ? { ...it, price: offer.price } : it, el('span', { cls: 'shop-clock', textContent: `${it.hours / 24}d` }), () => {
        game.s.offlineHours = Math.max(game.s.offlineHours, it.hours);
        return `Offline storage is now ${days(game.offlineHours())}.`;
      }, owned, RARITY.legendary.color, '', cut ? offer.off : 0, cut ? offer.product : it.id));
    }
    st.append(card(SHOP_NO_ADS, el('span', { cls: 'shop-clock no-ads', textContent: 'AD' }), () => 'Ads are gone for good.', game.noAds(), RARITY.epic.color));
    body.append(st);

    body.append(el('h3', {}, 'Eon Crystals'));
    const cr = el('div', { cls: 'shop-list' });
    for (const it of SHOP_CRYSTALS) {
      // the bonus pack pays its bonus on the first purchase, ribbon or not
      const bonus = it.id === PACK_BONUS.id && !game.s.purchases[it.id];
      const ribbon = bonus && game.s.packBonusShown ? `+${grouped(PACK_BONUS.crystals)} Bonus` : '';
      cr.append(card(it, crystalIcon(36), () => {
        game.s.crystals += it.crystals;
        if (!bonus) return `+${money(it.crystals)} Eon Crystals`;
        game.s.crystals += ribbon ? PACK_BONUS.crystals : PACK_BONUS.gift;
        return ribbon
          ? `+${grouped(it.crystals + PACK_BONUS.crystals)} Eon Crystals, with the ${grouped(PACK_BONUS.crystals)} bonus`
          : `+${grouped(it.crystals)} Eon Crystals, plus ${grouped(PACK_BONUS.gift)} more as a thank-you gift`;
      }, false, RARITY.rare.color, ribbon));
    }
    body.append(cr);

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
    const hadNoAds = game.noAds();
    const ids = await restore(have);
    busy = false;
    if (!ids) {
      d.sound.no();
      if (await netNote('restore-failed')) restorePurchases();
      return;
    }
    const names: string[] = [];
    for (const bought of ids) {
      // a package bought at its reduced price restores as the package itself
      const id = bought.replace(/_from_\w+$/, '');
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
    if (!hadNoAds && game.noAds()) d.adsGone();
  }

  return {
    open() {
      armed = null;
      // the bonus ribbon starts showing from the first visit after reaching PACK_BONUS.fromSector
      if (game.s.maxSector >= PACK_BONUS.fromSector) game.s.packBonusShown = true;
      // the Starter Pack's countdown ticks while the Shop is open, and the offer goes when it ends
      window.clearInterval(tick);
      tick = window.setInterval(() => {
        if (!dlg.open) return window.clearInterval(tick);
        for (const ml of body.querySelectorAll<HTMLElement>('.mult-left')) {
          const k = ml.dataset.kind as BoostKind;
          // a boost that was full gets room again as its time runs down, and the card swaps Full for the price
          if ((game.multRoom(k) ? '1' : '0') !== ml.dataset.room) return render();
          const ms = game.multLeft(k);
          ml.textContent = ms > 0 ? `Running: ${runLeft(ms).short} left` : `Adds ${MULTIPLIERS[k].minutes} minutes`;
          ml.classList.toggle('on', ms > 0);
        }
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
