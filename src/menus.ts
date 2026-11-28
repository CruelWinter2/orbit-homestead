// The Hangar (weapons, crates, merging, drones) and the Skins menu (ship, drone and pilot looks).
import {
  DRONE_SKINS, FIRE_METHODS, RARITY, Rarity, MARKS_PER_FAMILY, MAX_WEAPON_TIER, PILOTS, Price, SHIP_SKINS, WEAPON_FAMILIES,
  weaponDamage, weaponName, weaponRarity,
} from './balance';
import { makeDrone, makePilotPortrait, makeShip } from './art';
import { fmt, say } from './format';
import type { Game, SkinKind } from './game';

export interface MenuDeps {
  game: Game;
  speak: (text: string) => void;
  toast: (text: string) => void;
  sound: { ok: () => void; no: () => void; crate: () => void; merge: () => void };
  save: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
}

const SLOT_NAMES = ['Ship', 'Drone 1', 'Drone 2'];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  for (const k of kids) e.append(k);
  return e;
}

function priceText(p: Price, spoken = false): string {
  if (p.crystals) return spoken ? `${say(p.crystals)} Eon Crystals` : `${fmt(p.crystals)}`;
  if (p.credits) return spoken ? `${say(p.credits)} credits` : `${fmt(p.credits)}`;
  return 'Free';
}

function priceIcon(p: Price): string {
  return p.crystals ? '#i-crystal' : '#i-coin';
}

function rarityTag(r: Rarity) {
  const t = el('span', { cls: 'rarity' }, RARITY[r].name);
  t.style.background = RARITY[r].deep;
  return t;
}

// Weapon badges are coloured by rarity and show the mark number.
function weaponChip(tier: number) {
  const chip = el('span', { cls: 'w-chip' });
  chip.style.setProperty('--w', RARITY[weaponRarity(tier)].color);
  chip.setAttribute('aria-hidden', 'true');
  chip.textContent = String((tier % MARKS_PER_FAMILY) + 1);
  return chip;
}

export function initMenus(d: MenuDeps) {
  const { game } = d;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  // ------------------------------------------------------------ Hangar
  const hangar = document.getElementById('hangar') as HTMLDialogElement;
  const body = hangar.querySelector('.sheet-body') as HTMLElement;
  let selected = 0;

  function renderHangar() {
    const s = game.s;
    body.replaceChildren();

    // slots
    const slots = el('div', { cls: 'slots', role: 'group' });
    slots.setAttribute('aria-label', 'Weapon slots. Pick a slot, then equip a weapon from storage.');
    for (let i = 0; i < 3; i++) {
      const locked = i > s.drones;
      const tier = s.slots[i];
      const b = el('button', { type: 'button', cls: 'slot' + (selected === i && !locked ? ' on' : '') + (locked ? ' locked' : '') });
      if (locked) {
        const cost = i === s.drones + 1 ? game.nextDroneCost() : null;
        b.append(el('span', { cls: 's-name' }, SLOT_NAMES[i]), el('span', { cls: 's-lock' }, cost ? 'Unlock' : 'Locked'));
        if (cost) {
          const pr = el('span', { cls: 'price' });
          pr.innerHTML = `<svg aria-hidden="true"><use href="#i-crystal"/></svg>${fmt(cost)}`;
          b.append(pr);
          b.setAttribute('aria-label', `${SLOT_NAMES[i]}, locked. Unlock for ${say(cost)} Eon Crystals.${s.crystals < cost ? ' Not enough Eon Crystals.' : ''}`);
          b.onclick = () => {
            if (game.unlockDrone()) {
              d.log('drone-unlocked', { drones: s.drones });
              d.sound.ok();
              d.speak(`${SLOT_NAMES[i]} unlocked. It flies beside your ship.`);
              d.toast(`${SLOT_NAMES[i]} joined the fleet!`);
              d.save();
            } else {
              d.sound.no();
              d.speak(`You need ${say(cost - s.crystals)} more Eon Crystals.`);
            }
            renderHangar();
          };
        } else {
          b.setAttribute('aria-label', `${SLOT_NAMES[i]}, locked. Unlock ${SLOT_NAMES[i - 1]} first.`);
          b.setAttribute('aria-disabled', 'true');
        }
      } else {
        b.append(el('span', { cls: 's-name' }, SLOT_NAMES[i]));
        if (tier !== null) {
          b.append(weaponChip(tier), el('span', { cls: 's-weapon' }, weaponName(tier)), el('span', { cls: 's-dmg' }, `${fmt(weaponDamage(tier))} dmg`));
        } else b.append(el('span', { cls: 's-weapon' }, 'Empty'));
        b.setAttribute('aria-pressed', String(selected === i));
        b.setAttribute('aria-label', `${SLOT_NAMES[i]}: ${tier !== null ? `${weaponName(tier)}, ${RARITY[weaponRarity(tier)].name}, ${say(weaponDamage(tier))} base damage` : 'empty'}.`);
        b.onclick = () => {
          selected = i;
          d.speak(`${SLOT_NAMES[i]} selected. Equip buttons now go to the ${SLOT_NAMES[i].toLowerCase()}.`);
          renderHangar();
          (body.querySelectorAll('.slot')[i] as HTMLElement)?.focus();
        };
      }
      slots.append(b);
    }
    body.append(slots);

    // switches
    const sw = el('div', { cls: 'switches' });
    for (const [key, label] of [['autoMerge', 'Auto-merge'], ['autoEquip', 'Auto-equip best']] as const) {
      const input = el('input', { type: 'checkbox', checked: s.settings[key] });
      input.onchange = () => {
        s.settings[key] = input.checked;
        if (input.checked) game.tidy();
        d.save();
        renderHangar();
      };
      sw.append(el('label', { cls: 'switch' }, input, label));
    }
    body.append(sw);

    // crate
    const price = game.cratePrice();
    const crate = el('button', { type: 'button', cls: 'crate' });
    crate.innerHTML = `<span class="crate-box" aria-hidden="true"></span><span class="crate-text"><b>Supply Crate</b><small>${weaponName(game.crateBaseTier())} or better</small></span><span class="price"><svg aria-hidden="true"><use href="#i-coin"/></svg>${fmt(price)}</span>`;
    crate.setAttribute('aria-label', `Buy a supply crate for ${say(price)} credits. Holds ${weaponName(game.crateBaseTier())} or better.${s.credits < price ? ' Not enough credits.' : ''}`);
    if (s.credits < price) crate.setAttribute('aria-disabled', 'true');
    crate.onclick = () => {
      const t = game.buyCrate();
      if (t === null) {
        d.sound.no();
        d.speak(`You need ${say(price - s.credits)} more credits.`);
        return;
      }
      d.sound.crate();
      d.log('crate', { tier: t, price });
      d.speak(`The crate held a ${weaponName(t)}.`);
      d.toast(weaponName(t) + '!');
      d.save();
      renderHangar();
      (body.querySelector('.crate') as HTMLElement)?.focus();
    };
    body.append(crate);

    // storage
    const head = el('div', { cls: 'store-head' }, el('h3', {}, `Storage (${game.storageCount()})`));
    const canMerge = Object.entries(s.weapons).some(([t, n]) => n >= 2 && Number(t) < MAX_WEAPON_TIER);
    const all = el('button', { type: 'button', cls: 'mini' }, 'Merge all');
    if (!canMerge) all.setAttribute('aria-disabled', 'true');
    all.onclick = () => {
      const n = game.mergeAll();
      if (n) {
        d.sound.merge();
        d.speak(`Made ${n} merge${n === 1 ? '' : 's'}.`);
        d.save();
      } else {
        d.sound.no();
        d.speak('Nothing to merge. You need two of the same weapon.');
      }
      renderHangar();
    };
    head.append(all);
    body.append(head);

    const list = el('ul', { cls: 'storage' });
    const tiers = Object.keys(s.weapons).map(Number).sort((a, b) => b - a);
    if (!tiers.length) list.append(el('li', { cls: 'empty' }, 'No spare weapons. Buy a crate, or break asteroids for the odd drop.'));
    for (const t of tiers) {
      const n = s.weapons[t];
      const li = el('li', { cls: 'w-row' });
      li.append(weaponChip(t), el('span', { cls: 'w-info' }, el('b', {}, `${weaponName(t)}  x${n}`), el('small', {}, `${RARITY[weaponRarity(t)].name} · ${fmt(weaponDamage(t))} base damage`)));
      li.style.borderColor = RARITY[weaponRarity(t)].deep;
      const eq = el('button', { type: 'button', cls: 'mini' }, 'Equip');
      eq.setAttribute('aria-label', `Equip ${weaponName(t)} on the ${SLOT_NAMES[selected].toLowerCase()}`);
      eq.onclick = () => {
        game.equip(selected, t);
        d.sound.ok();
        d.speak(`${weaponName(t)} equipped on the ${SLOT_NAMES[selected].toLowerCase()}.`);
        d.save();
        renderHangar();
      };
      li.append(eq);
      if (n >= 2 && t < MAX_WEAPON_TIER) {
        const mg = el('button', { type: 'button', cls: 'mini hot' }, 'Merge');
        mg.setAttribute('aria-label', `Merge two ${weaponName(t)} into one ${weaponName(t + 1)}`);
        mg.onclick = () => {
          game.merge(t);
          d.sound.merge();
          d.speak(`Merged into ${weaponName(t + 1)}.`);
          d.save();
          renderHangar();
        };
        li.append(mg);
      }
      li.setAttribute('aria-label', `${weaponName(t)}, ${RARITY[weaponRarity(t)].name}, ${n} in storage, ${say(weaponDamage(t))} base damage`);
      list.append(li);
    }
    body.append(list);
    body.append(el('p', { cls: 'hint' }, `Each step up the ladder doubles damage. ${WEAPON_FAMILIES.length} weapons with ${MARKS_PER_FAMILY} marks each.`));
  }

  // ------------------------------------------------------------ Skins
  const skins = document.getElementById('skins') as HTMLDialogElement;
  const sBody = skins.querySelector('.sheet-body') as HTMLElement;
  let tab: SkinKind = 'ship';
  let droneSlot = 0;
  const previews = new Map<string, HTMLCanvasElement>();

  function preview(kind: SkinKind, id: string): HTMLCanvasElement {
    const key = `${kind}:${id}:${kind === 'ship' ? game.s.pilot : ''}`;
    let c = previews.get(key);
    if (!c) {
      if (kind === 'ship') c = makeShip(id, game.s.pilot, 0.62, dpr).canvas;
      else if (kind === 'drone') c = makeDrone(id, 1.1, dpr).canvas;
      else c = makePilotPortrait(id, 92, dpr);
      previews.set(key, c);
    }
    const copy = document.createElement('canvas');
    copy.width = c.width;
    copy.height = c.height;
    copy.getContext('2d')!.drawImage(c, 0, 0);
    copy.setAttribute('aria-hidden', 'true');
    return copy;
  }

  function renderSkins() {
    const s = game.s;
    sBody.replaceChildren();
    const tabs = el('div', { cls: 'tabs', role: 'tablist' });
    for (const [k, label] of [['ship', 'Ship'], ['drone', 'Drones'], ['pilot', 'Pilots']] as [SkinKind, string][]) {
      const t = el('button', { type: 'button', cls: 'tab', role: 'tab' }, label);
      t.setAttribute('aria-selected', String(tab === k));
      t.onclick = () => {
        tab = k;
        renderSkins();
        (sBody.querySelector('.tab[aria-selected="true"]') as HTMLElement)?.focus();
      };
      tabs.append(t);
    }
    sBody.append(tabs);

    const about = {
      ship: 'Ship skins boost damage and fire rate. The best ones change how your ship fires.',
      drone: 'Each drone wears its own skin, boosting that drone.',
      pilot: 'Your pilot sits in the cockpit and boosts the credits you earn.',
    }[tab];
    sBody.append(el('p', { cls: 'hint' }, about));

    if (tab === 'drone') {
      if (s.drones === 0) {
        sBody.append(el('p', { cls: 'empty' }, 'Unlock a drone in the Hangar first.'));
        return;
      }
      const pick = el('div', { cls: 'tabs small', role: 'radiogroup' });
      pick.setAttribute('aria-label', 'Which drone');
      for (let i = 0; i < s.drones; i++) {
        const b = el('button', { type: 'button', cls: 'tab', role: 'radio' }, SLOT_NAMES[i + 1]);
        b.setAttribute('aria-checked', String(droneSlot === i));
        b.onclick = () => {
          droneSlot = i;
          renderSkins();
        };
        pick.append(b);
      }
      sBody.append(pick);
    }

    const grid = el('div', { cls: 'skin-grid' });
    const rows: { id: string; name: string; rarity: Rarity; price: Price; buff: string; spoken: string; extra?: string; extraColor?: string }[] =
      tab === 'ship'
        ? SHIP_SKINS.map((k) => ({
          id: k.id, name: k.name, rarity: k.rarity, price: k.price,
          buff: [k.damage && `+${k.damage}% dmg`, k.rate && `+${k.rate}% rate`].filter(Boolean).join(' · ') || 'No bonus',
          spoken: [k.damage && `plus ${k.damage} percent damage`, k.rate && `plus ${k.rate} percent fire rate`].filter(Boolean).join(', ') || 'no bonus',
          extra: k.method !== 'single' ? `${FIRE_METHODS[k.method].name} · x${FIRE_METHODS[k.method].total}` : undefined,
          extraColor: RARITY[FIRE_METHODS[k.method].rarity].deep,
        }))
        : tab === 'drone'
          ? DRONE_SKINS.map((k) => ({
            id: k.id, name: k.name, rarity: k.rarity, price: k.price,
            buff: [k.damage && `+${k.damage}% dmg`, k.rate && `+${k.rate}% rate`].filter(Boolean).join(' · ') || 'No bonus',
            spoken: [k.damage && `plus ${k.damage} percent damage`, k.rate && `plus ${k.rate} percent fire rate`].filter(Boolean).join(', ') || 'no bonus',
            extra: k.method !== 'single' ? `${FIRE_METHODS[k.method].name} · x${FIRE_METHODS[k.method].total}` : undefined,
          extraColor: RARITY[FIRE_METHODS[k.method].rarity].deep,
          }))
          : PILOTS.map((p) => ({
            id: p.id, name: p.name, rarity: p.rarity, price: p.price,
            buff: p.credits ? `+${p.credits}% credits` : 'No bonus',
            spoken: (p.credits ? `plus ${p.credits} percent credits` : 'no bonus') + `. ${p.about}`,
          }));

    const current = tab === 'ship' ? s.shipSkin : tab === 'pilot' ? s.pilot : s.droneSkins[droneSlot];
    for (const r of rows) {
      const owned = s.owned[tab].includes(r.id);
      const on = current === r.id;
      const card = el('div', { cls: 'skin' + (on ? ' on' : '') });
      card.style.setProperty('--rar', RARITY[r.rarity].color);
      card.style.setProperty('--rar-deep', RARITY[r.rarity].deep);
      card.append(rarityTag(r.rarity), preview(tab, r.id), el('b', {}, r.name), el('span', { cls: 'buff' }, r.buff));
      if (r.extra) {
        const m = el('span', { cls: 'method' }, r.extra);
        if (r.extraColor) m.style.background = r.extraColor;
        card.append(m);
      }
      const btn = el('button', { type: 'button', cls: 'mini' + (owned ? '' : ' buy') });
      if (on) {
        btn.textContent = 'Equipped';
        btn.setAttribute('aria-disabled', 'true');
      } else if (owned) btn.textContent = 'Equip';
      else btn.innerHTML = `<svg aria-hidden="true"><use href="${priceIcon(r.price)}"/></svg>${priceText(r.price)}`;
      const who = tab === 'drone' ? ` for ${SLOT_NAMES[droneSlot + 1]}` : '';
      btn.setAttribute('aria-label', `${r.name}${who}, ${RARITY[r.rarity].name}: ${r.spoken}${r.extra ? `, ${r.extra.replace(' · x', ', ').replace(/$/, ' times damage')}` : ''}. ${on ? 'Equipped.' : owned ? 'Owned. Equip.' : `Buy for ${priceText(r.price, true)}.${game.canAfford(r.price) ? '' : ' Not enough.'}`}`);
      btn.onclick = () => {
        if (on) return;
        if (!owned) {
          if (!game.buySkin(tab, r.id, r.price)) {
            d.sound.no();
            d.speak(`Not enough for ${r.name}.`);
            return;
          }
          d.speak(`${r.name} bought and equipped.`);
          d.log('skin-bought', { kind: tab, id: r.id });
        } else d.speak(`${r.name} equipped.`);
        game.equipSkin(tab, r.id, droneSlot);
        d.sound.ok();
        d.save();
        previews.clear();
        renderSkins();
      };
      card.append(btn);
      grid.append(card);
    }
    sBody.append(grid);
  }

  // ------------------------------------------------------------ open / close
  function open(dlg: HTMLDialogElement, render: () => void) {
    render();
    dlg.showModal();
  }
  hangar.querySelector('.sheet-close')!.addEventListener('click', () => hangar.close());
  skins.querySelector('.sheet-close')!.addEventListener('click', () => skins.close());

  return {
    openHangar: () => open(hangar, renderHangar),
    openSkins: () => open(skins, renderSkins),
    refresh: () => {
      if (hangar.open) renderHangar();
    },
  };
}
