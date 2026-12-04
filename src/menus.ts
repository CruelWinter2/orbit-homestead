// The Hangar: one screen with Ship, Drones and Pilot tabs. Each tab shows what is equipped,
// its skins or pilots, and (for Ship and Drones) the weapon storage. Everything is tinted in
// its rarity colour so strength reads at a glance.
import {
  DRONE_SKINS, FIRE_METHODS, MARKS, MAX_WEAPON_TIER, PILOTS, Price, RARITY, type Rarity,
  SHIP_SKINS, WEAPON_TYPES, weaponDamage, weaponName, weaponRarity, PARTS, wDef, wTier, wType, markOf, markName, typesOf,
  PILOT_PART_LUCK,
} from './balance';

// A weapon's damage for each shot, with its own damage trait applied (Pulse Laser's -10% and so on).
const shotDamage = (t: number) => weaponDamage(t) * (wDef(t).fx.dmg ?? 1);
import { makeDrone, makePilotPortrait, makeShip, makeTierEmblem } from './art';
import { fmt, say, money, sayMoney } from './format';
import { drawPart, partName, partRarity } from './partArt';
import type { Game, SkinKind } from './game';
import { closePopup } from './popups';

export interface MenuDeps {
  game: Game;
  speak: (text: string) => void;
  toast: (text: string | (string | { text: string; color: string })[]) => void;
  sound: { ok: () => void; no: () => void; crate: () => void; merge: () => void };
  save: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
}

type Tab = 'ship' | 'drone' | 'pilot';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  for (const k of kids) e.append(k);
  return e;
}

function priceText(p: Price, spoken = false): string {
  if (p.crystals) return spoken ? `${sayMoney(p.crystals)} Eon Crystals` : `${money(p.crystals)}`;
  if (p.credits) return spoken ? `${sayMoney(p.credits)} credits` : `${money(p.credits)}`;
  return 'Free';
}

function rarityTag(r: Rarity) {
  const t = el('span', { cls: 'rarity' }, RARITY[r].name);
  t.style.background = RARITY[r].deep;
  return t;
}

// An invisible stand-in that keeps a card's rows lined up with its neighbours.
function blank(cls: string) {
  const b = el('span', { cls: `${cls} blank` }, '\u00a0');
  b.setAttribute('aria-hidden', 'true');
  return b;
}

function tint(node: HTMLElement, r: Rarity) {
  node.style.setProperty('--rar', RARITY[r].color);
  node.style.setProperty('--rar-deep', RARITY[r].deep);
}

// Ten pips showing a weapon's mark, filled in its rarity colour.
function pips(code: number) {
  const mark = markOf(code);
  const wrap = el('span', { cls: 'pips' });
  wrap.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= MARKS; i++) wrap.append(el('i', { cls: i <= mark ? 'on' : '' }));
  return wrap;
}

// A weapon's perk and drawback, as two short lines.
function traits(type: number) {
  const t = WEAPON_TYPES[type];
  return el('span', { cls: 'w-traits' }, el('span', { cls: 'perk' }, t.perk), el('span', { cls: 'drawback' }, t.drawback));
}
const traitsSaid = (type: number) => `${WEAPON_TYPES[type].role}: ${WEAPON_TYPES[type].perk.replace('−', 'minus ')}, but ${WEAPON_TYPES[type].drawback.replace('−', 'minus ')}`;

export function initMenus(d: MenuDeps) {
  const { game } = d;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const dlg = document.getElementById('hangar') as HTMLDialogElement;
  const body = dlg.querySelector('.sheet-body') as HTMLElement;
  let tab: Tab = 'ship';
  let droneSlot = 1;
  const cache = new Map<string, HTMLCanvasElement>();

  function art(key: string, make: () => HTMLCanvasElement, cls = '') {
    let c = cache.get(key);
    if (!c) {
      c = make();
      cache.set(key, c);
    }
    const copy = document.createElement('canvas');
    copy.width = c.width;
    copy.height = c.height;
    copy.getContext('2d')!.drawImage(c, 0, 0);
    copy.setAttribute('aria-hidden', 'true');
    if (cls) copy.className = cls;
    return copy;
  }
  // With "Confirm before spending Eon Crystals" on, a crystal purchase takes a second tap
  // within 4 seconds. Returns true when the purchase should go ahead.
  let armed: string | null = null;
  // Weapons whose marks are shown in storage (by weapon), and the Mk X whose rank-up choices are open.
  const openFamilies = new Set<number>();
  let rankUp: number | null = null;
  // The weapons (crate, crafting and storage) open under the equipped weapon when it's tapped.
  let weaponsOpen = false;
  let armTimer = 0;
  const confirmSpend = (key: string, crystals: number, what: string) => {
    if (!crystals || !game.s.settings.confirmCrystals || armed === key) {
      armed = null;
      return true;
    }
    if (game.s.crystals < crystals) return true;
    armed = key;
    clearTimeout(armTimer);
    armTimer = window.setTimeout(() => {
      armed = null;
      render();
    }, 4000);
    d.speak(`Tap again to spend ${say(crystals)} Eon Crystals on ${what}.`);
    render();
    return false;
  };

  // Weapons show their rarity as a star badge (the mark is shown by the pips beside it).
  const weaponArt = (tier: number, size: number) => art(`w${weaponRarity(tier)}:${size}`, () => makeTierEmblem(weaponRarity(tier), size, dpr), 'w-art');
  const shipArt = (id: string, scale = 0.62) => art(`s${id}:${game.s.pilot}:${scale}`, () => makeShip(id, game.s.pilot, scale, dpr).canvas);
  const droneArt = (id: string, scale = 1.1) => art(`d${id}:${scale}`, () => makeDrone(id, scale, dpr).canvas);
  const pilotArt = (id: string, size = 92) => art(`p${id}:${size}`, () => makePilotPortrait(id, size, dpr));

  const section = (title: string, ...kids: Node[]) => el('section', { cls: 'h-sec' }, el('h3', {}, title), ...kids);

  // ------------------------------------------------------------ weapons
  // A big card for the weapon in a slot (ship or drone).
  function slotWeapon(slot: number) {
    const tier = game.s.slots[slot];
    const card = el('div', { cls: 'wslot' });
    if (tier === null) {
      card.append(el('p', { cls: 'empty' }, 'No weapon. Tap to open your weapons and equip one.'));
      return card;
    }
    const r = weaponRarity(tier);
    tint(card, r);
    card.append(
      weaponArt(tier, 56),
      el('div', { cls: 'w-meta' },
        rarityTag(r),
        el('b', {}, wDef(tier).name),
        el('span', { cls: 'mk' }, markName(tier), pips(tier)),
        el('span', { cls: 'w-rank' }, `Rank ${wTier(tier) + 1} of ${MAX_WEAPON_TIER + 1}`),
        traits(wType(tier))),
      el('span', { cls: 'w-dmg' }, el('b', {}, fmt(shotDamage(tier))), el('small', {}, 'damage')),
    );
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', `Equipped: ${weaponName(tier)}, ${RARITY[r].name}, rank ${wTier(tier) + 1} of ${MAX_WEAPON_TIER + 1}, ${say(shotDamage(tier))} damage a shot. ${traitsSaid(wType(tier))}.`);
    return card;
  }

  // The equipped weapon as a button that opens the weapons beneath it.
  function weaponPanel(slot: number, targetName: string): Node[] {
    const card = slotWeapon(slot);
    const said = card.getAttribute('aria-label') ?? 'No weapon equipped.';
    card.removeAttribute('role');
    card.removeAttribute('aria-label');
    card.setAttribute('aria-hidden', 'true');
    const more = el('span', { cls: 'w-open' }, weaponsOpen ? 'Hide weapons ▴' : 'Weapons ▾');
    more.setAttribute('aria-hidden', 'true');
    const btn = el('button', { type: 'button', cls: 'wslot-btn' }, card, more);
    btn.setAttribute('aria-expanded', String(weaponsOpen));
    btn.setAttribute('aria-label', `${said} Weapons, crates and crafting.`);
    btn.onclick = () => {
      weaponsOpen = !weaponsOpen;
      render();
      (body.querySelector('.wslot-btn') as HTMLElement)?.focus();
    };
    return weaponsOpen ? [btn, armory(slot, targetName)] : [btn];
  }

  function armory(target: number, targetName: string) {
    const s = game.s;
    const wrap = el('div', { cls: 'armory' });
    // switches, then the weapons in storage, then the supply crate and crafting
    const sw = el('div', { cls: 'switches' });
    for (const [key, label] of [['autoMerge', 'Auto-merge'], ['autoEquip', 'Auto-equip best']] as const) {
      const input = el('input', { type: 'checkbox', checked: s.settings[key] });
      input.onchange = () => {
        s.settings[key] = input.checked;
        if (input.checked) game.tidy();
        d.save();
        render();
      };
      sw.append(el('label', { cls: 'switch' }, input, label));
    }
    wrap.append(sw);

    // storage, strongest first
    const codes = Object.keys(s.weapons).map(Number).sort((a, b) => wTier(b) - wTier(a) || a - b);
    const head = el('div', { cls: 'store-head' }, el('h4', {}, `Storage (${game.storageCount()})`));
    const canMerge = codes.some((c) => s.weapons[c] >= 2 && (wTier(c) + 1) % MARKS !== 0);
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
        d.speak('Nothing to merge. You need two of the same weapon and mark.');
      }
      render();
    };
    head.append(all);
    wrap.append(head);

    // One row per weapon; tapping it opens the marks you own of that weapon.
    const list = el('div', { cls: 'wfams' });
    if (!codes.length) list.append(el('p', { cls: 'empty' }, 'No spare weapons. Craft one from parts below.'));
    const types = [...new Set(codes.map(wType))];
    const current = s.slots[target];
    for (const f of types) {
      const marks = codes.filter((c) => wType(c) === f);
      const best = marks[0];
      const r = weaponRarity(best);
      const name = WEAPON_TYPES[f].name;
      const total = marks.reduce((sum, c) => sum + s.weapons[c], 0);
      const mergeable = marks.some((c) => s.weapons[c] >= 2 && wTier(c) < MAX_WEAPON_TIER);
      const upgrade = current === null || wTier(best) > wTier(current);
      const isOpen = openFamilies.has(f);
      const fam = el('div', { cls: 'wfam' + (isOpen ? ' open' : '') });
      tint(fam, r);
      const fh = el('button', { type: 'button', cls: 'wfam-head' });
      fh.setAttribute('aria-expanded', String(isOpen));
      const tags = el('span', { cls: 'wfam-tags' }, rarityTag(r));
      if (upgrade) tags.append(el('span', { cls: 'tag up' }, 'Upgrade'));
      if (mergeable) tags.append(el('span', { cls: 'tag merge' }, 'Merge ready'));
      fh.append(
        weaponArt(best, 40),
        el('span', { cls: 'wfam-text' }, el('b', {}, name), tags, el('small', {}, WEAPON_TYPES[f].role), traits(f), el('small', {}, `Best ${fmt(shotDamage(best))} dmg · ${total} owned`)),
        el('span', { cls: 'chev', textContent: isOpen ? '▴' : '▾' }),
      );
      fh.setAttribute('aria-label', `${name}, ${RARITY[r].name}, ${total} owned, best ${say(shotDamage(best))} damage${upgrade ? ', an upgrade for the ' + targetName : ''}${mergeable ? ', merge ready' : ''}. ${traitsSaid(f)}. ${isOpen ? 'Close' : 'Open'} to see each mark.`);
      fh.onclick = () => {
        if (openFamilies.has(f)) openFamilies.delete(f);
        else openFamilies.add(f);
        render();
        (body.querySelector(`[data-fam="${f}"]`) as HTMLElement | null)?.focus();
      };
      fh.dataset.fam = String(f);
      fam.append(fh);
      if (isOpen) {
        const rows = el('div', { cls: 'wmarks' });
        for (const c of marks) {
          const n = s.weapons[c];
          const row = el('div', { cls: 'wmark' });
          row.append(
            el('span', { cls: 'wmark-text' },
              el('span', { cls: 'mk' }, markName(c)),
              el('span', { cls: 'wmark-dmg' }, el('b', {}, fmt(shotDamage(c))), ` dmg · x${n}`)),
          );
          const btns = el('div', { cls: 'w-btns' });
          const better = current === null || wTier(c) > wTier(current);
          const eq = el('button', { type: 'button', cls: 'mini' + (better ? ' buy' : '') }, better ? 'Equip ▲' : 'Equip');
          eq.setAttribute('aria-label', `Equip ${weaponName(c)}, ${say(shotDamage(c))} damage, on the ${targetName}${current !== null ? (wTier(c) > wTier(current) ? ', an upgrade' : wTier(c) < wTier(current) ? ', weaker than what it has' : '') : ''}. ${n} owned.`);
          eq.onclick = () => {
            if (!game.equip(target, c)) {
              d.sound.no();
              return;
            }
            d.sound.ok();
            d.speak(`${weaponName(c)} equipped on the ${targetName}.`);
            d.save();
            render();
          };
          btns.append(eq);
          const top = (wTier(c) + 1) % MARKS === 0;
          if (n >= 2 && wTier(c) < MAX_WEAPON_TIER) {
            const next = game.mergeResult(c);
            const mg = el('button', { type: 'button', cls: 'mini hot' }, top ? 'Rank up' : 'Merge');
            if (top) {
              mg.setAttribute('aria-expanded', String(rankUp === c));
              mg.setAttribute('aria-label', `Rank up: merge two ${weaponName(c)} into a ${RARITY[weaponRarity(c + 1)].name} weapon of your choice. ${rankUp === c ? 'Close the choices.' : 'Shows the choices.'}`);
              mg.onclick = () => {
                rankUp = rankUp === c ? null : c;
                render();
                (body.querySelector(rankUp === null ? `[data-fam="${f}"]` : '.rank-pick button') as HTMLElement | null)?.focus();
              };
            } else {
              mg.setAttribute('aria-label', `Merge two ${weaponName(c)} into one ${weaponName(next!)}, ${say(shotDamage(next!))} damage`);
              mg.onclick = () => {
                game.merge(c);
                d.sound.merge();
                d.speak(`Merged into ${weaponName(next!)}.`);
                d.save();
                render();
              };
            }
            btns.append(mg);
          }
          row.append(btns);
          rows.append(row);
          if (top && rankUp === c && n >= 2) rows.append(rankPicker(c));
        }
        fam.append(rows);
      }
      list.append(fam);
    }
    wrap.append(list);
    wrap.append(el('p', { cls: 'hint' }, `Tap a weapon to see its marks. Two of the same mark merge into the next, 1.6 times the damage. Two at Mk X rank up into the next rarity: you choose which weapon.`));
    const price = game.cratePrice();
    const pr0 = game.partRarity();
    const [plo, phi] = PARTS.perCrate;
    const crate = el('button', { type: 'button', cls: 'crate' });
    tint(crate, pr0);
    crate.append(
      el('span', { cls: 'crate-box' }),
      el('span', { cls: 'crate-text' }, el('b', {}, 'Supply Crate'), el('small', {}, `${plo} to ${phi} parts, mostly ${RARITY[pr0].name}`)),
    );
    const pr = el('span', { cls: 'price' });
    pr.innerHTML = `<svg aria-hidden="true"><use href="#i-coin"/></svg>${money(price)}`;
    crate.append(pr);
    crate.setAttribute('aria-label', `Buy a supply crate for ${say(price)} credits. Holds ${plo} to ${phi} crafting parts, mostly ${RARITY[pr0].name}, sometimes rarer.${s.credits < price ? ' Not enough credits.' : ''}`);
    if (s.credits < price) crate.setAttribute('aria-disabled', 'true');
    crate.onclick = () => {
      const t = game.buyCrate();
      if (t === null) {
        d.sound.no();
        d.speak(`You need ${say(price - s.credits)} more credits.`);
        return;
      }
      d.sound.crate();
      d.log('crate', { parts: t.map((x) => `${x.n} ${x.id}`).join(', '), price });
      const said = t.map((x) => `${x.n} ${partName(x.id, x.n)}`).join(' and ');
      d.speak(`The crate held ${said}.`);
      d.toast(t.flatMap((x, i) => [i ? ' + ' : '', { text: `${x.n} ${partName(x.id, x.n)}`, color: RARITY[partRarity(x.id)].color }]));
      d.save();
      render();
    };
    wrap.append(crate);
    wrap.append(crafting());

    return wrap;
  }

  // The weapons two Mk X can become: every weapon of the next rarity, at Mk I.
  function rankPicker(code: number) {
    const box = el('div', { cls: 'rank-pick' });
    const nr = weaponRarity(code + 1);
    tint(box, nr);
    box.append(el('p', { cls: 'hint' }, `Merge two ${weaponName(code)} into one ${RARITY[nr].name} weapon, ${fmt(shotDamage(code + 1))} damage:`));
    for (const type of typesOf(nr)) {
      const t = WEAPON_TYPES[type];
      const b = el('button', { type: 'button', cls: 'rank-opt' },
        el('span', { cls: 'craft-text' }, el('b', {}, t.name), el('small', {}, t.role)), traits(type));
      b.setAttribute('aria-label', `Become a ${t.name} Mk I. ${traitsSaid(type)}.`);
      b.onclick = () => {
        if (!game.merge(code, type)) {
          d.sound.no();
          return;
        }
        rankUp = null;
        d.sound.merge();
        d.speak(`Ranked up into a ${t.name} Mk I.`);
        d.toast(['Ranked up: ', { text: `${t.name} Mk I`, color: RARITY[nr].color }, '!']);
        d.save();
        render();
      };
      box.append(b);
    }
    return box;
  }

  // A part's icon, for chips and buttons.
  function partIcon(id: string, size = 22) {
    const c = el('canvas', { cls: 'part-icon' });
    c.width = c.height = size * dpr;
    c.style.width = c.style.height = `${size}px`;
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawPart(g, id, size / 2, size / 2, size * 0.42);
    return c;
  }

  // ------------------------------------------------------------ crafting
  // Parts on hand, and every weapon you can craft from them. A crafted weapon comes out at the
  // best mark your progress allows.
  function crafting() {
    const s = game.s;
    const box = el('div', { cls: 'craft' });
    box.append(el('h4', {}, 'Craft a weapon'));
    const have = Object.entries(s.parts).filter(([, n]) => n > 0);
    const chips = el('div', { cls: 'chips' });
    if (!have.length) chips.append(el('p', { cls: 'empty' }, 'No parts yet. They come from crates, asteroid drops and the scout at the Supply Depot.'));
    for (const [id, n] of have) {
      const chip = el('span', { cls: 'chip' }, partIcon(id), el('b', {}, `${n}`), el('small', {}, partName(id, n)));
      tint(chip, partRarity(id));
      chips.append(chip);
    }
    box.append(chips);
    const list = el('div', { cls: 'craft-list' });
    WEAPON_TYPES.forEach((wt, f) => {
      const name = wt.name;
      const r = wt.rarity;
      const rec = game.weaponRecipe(f);
      const code = game.craftTier(f);
      const n = game.parts(rec.id);
      const row = el('div', { cls: 'craft-row' });
      tint(row, r);
      const what = code === null ? 'Out of reach for now: own a stronger weapon or reach a further sector' : `Makes ${markName(code)} · ${fmt(shotDamage(code))} dmg`;
      row.append(el('span', { cls: 'craft-text' }, el('b', {}, name), el('small', {}, wt.role), traits(f), el('small', {}, what)));
      const ok = code !== null && n >= rec.n;
      // the button carries the cost: the part's gear, then how many you have of how many it takes
      const b = el('button', { type: 'button', cls: 'mini craft-btn' + (ok ? ' hot' : '') }, partIcon(rec.id, 20), `${n}/${rec.n}`);
      b.setAttribute('aria-label', `Craft ${name}, ${RARITY[r].name}, from ${rec.n} ${partName(rec.id, rec.n)}. You have ${n}. ${traitsSaid(f)}. ${code === null ? 'Out of reach for now.' : `It would be a ${weaponName(code)}, ${say(shotDamage(code))} damage.`}`);
      if (!ok) b.setAttribute('aria-disabled', 'true');
      b.onclick = () => {
        const t = game.craftWeapon(f);
        if (t === null) {
          d.sound.no();
          d.speak(code === null ? `${name} is out of reach for now.` : `You need ${rec.n - n} more ${partName(rec.id, rec.n - n)}.`);
          return;
        }
        d.sound.merge();
        d.log('craft', { weapon: weaponName(t) });
        d.speak(`Crafted a ${weaponName(t)}.`);
        d.toast(['Crafted ', { text: weaponName(t), color: RARITY[weaponRarity(t)].color }, '!']);
        d.save();
        render();
      };
      row.append(b);
      list.append(row);
    });
    box.append(list);
    return box;
  }

  // ------------------------------------------------------------ skin / pilot grid
  function skinGrid(kind: SkinKind) {
    const s = game.s;
    const rows = kind === 'ship'
      ? SHIP_SKINS.map((k) => ({ id: k.id, name: k.name, rarity: k.rarity, price: k.price, damage: k.damage, rate: k.rate, method: k.method, credits: 0, about: '' }))
      : kind === 'drone'
        ? DRONE_SKINS.map((k) => ({ id: k.id, name: k.name, rarity: k.rarity, price: k.price, damage: k.damage, rate: k.rate, method: k.method, credits: 0, about: '' }))
        : PILOTS.map((p) => ({ id: p.id, name: p.name, rarity: p.rarity, price: p.price, damage: 0, rate: 0, method: 'single' as const, credits: p.credits, about: p.about }));
    const current = kind === 'ship' ? s.shipSkin : kind === 'pilot' ? s.pilot : s.droneSkin;
    const grid = el('div', { cls: kind === 'pilot' ? 'skin-grid pilots' : 'skin-grid' });
    for (const r of rows) {
      const owned = s.owned[kind].includes(r.id);
      const on = current === r.id;
      const card = el('div', { cls: 'skin' + (on ? ' on' : '') });
      tint(card, r.rarity);
      // each bonus on its own line
      const luck = PILOT_PART_LUCK[r.rarity];
      const perks = kind === 'pilot'
        ? [r.credits ? `+${r.credits}% credits` : 'No credit bonus', `+${luck}% parts luck`]
        : [r.damage && `+${r.damage}% dmg`, r.rate && `+${r.rate}% fire rate`].filter((x): x is string => !!x);
      if (!perks.length) perks.push('No bonus');
      const spoken = kind === 'pilot'
        ? `${r.credits ? `plus ${r.credits} percent credits` : 'no credit bonus'}, plus ${luck} percent parts luck. ${r.about}`
        : [r.damage && `plus ${r.damage} percent damage`, r.rate && `plus ${r.rate} percent fire rate`].filter(Boolean).join(', ') || 'no bonus';
      const preview = kind === 'ship' ? shipArt(r.id) : kind === 'drone' ? droneArt(r.id) : pilotArt(r.id);
      card.append(rarityTag(r.rarity), preview, el('b', {}, r.name), el('span', { cls: 'buff' }, ...perks.map((t) => el('span', {}, t))));
      let methodText = '';
      if (r.method !== 'single') {
        const fm = FIRE_METHODS[r.method];
        methodText = `${fm.name}, ${fm.total} times damage`;
        const m = el('span', { cls: 'method' }, `${fm.name} · x${fm.total}`);
        m.style.background = RARITY[fm.rarity].deep;
        card.append(m);
      } else card.append(blank('method'));
      // drone skins stay locked until you have a drone to wear them
      const locked = kind === 'drone' && s.drones === 0 && !owned;
      const afford = owned || (!locked && game.canAfford(r.price));
      const btn = el('button', { type: 'button', cls: 'mini' + (owned || !afford ? '' : ' buy') });
      // a price you can't pay yet is dimmed, like Equipped
      if (!afford) btn.setAttribute('aria-disabled', 'true');
      if (on) {
        btn.textContent = 'Equipped';
        btn.setAttribute('aria-disabled', 'true');
      } else if (owned) btn.textContent = 'Equip';
      else if (armed === `skin:${kind}:${r.id}`) {
        btn.textContent = 'Tap to confirm';
        btn.classList.add('confirming');
      } else btn.innerHTML = `<svg aria-hidden="true"><use href="${r.price.crystals ? '#i-crystal' : '#i-coin'}"/></svg>${priceText(r.price)}`;
      const who = kind === 'drone' ? ' for all drones' : '';
      btn.setAttribute('aria-label', `${r.name}${who}, ${RARITY[r.rarity].name}: ${spoken}${methodText ? `, ${methodText}` : ''}. ${on ? 'Equipped.' : owned ? 'Owned. Equip.' : `Buy for ${priceText(r.price, true)}.${game.canAfford(r.price) ? '' : ' Not enough.'}`}`);
      if (locked) {
        btn.innerHTML = `<svg aria-hidden="true"><use href="#i-lock"/></svg>${priceText(r.price)}`;
        btn.setAttribute('aria-label', `${r.name}, ${RARITY[r.rarity].name}. Locked: unlock a drone first.`);
      }
      btn.onclick = () => {
        if (on) return;
        if (locked) {
          d.sound.no();
          d.speak('Unlock a drone first. The drone slots are above.');
          return;
        }
        if (!afford) {
          d.sound.no();
          const short = r.price.crystals ? `${sayMoney(r.price.crystals - s.crystals)} more Eon Crystals` : `${sayMoney((r.price.credits ?? 0) - s.credits)} more credits`;
          d.speak(`You need ${short} for ${r.name}.`);
          return;
        }
        if (!owned) {
          if (!confirmSpend(`skin:${kind}:${r.id}`, r.price.crystals ?? 0, r.name)) return;
          if (!game.buySkin(kind, r.id, r.price)) {
            d.sound.no();
            d.speak(`Not enough for ${r.name}.`);
            return;
          }
          d.log('skin-bought', { kind, id: r.id });
          d.speak(`${r.name} bought and equipped.`);
        } else d.speak(`${r.name} equipped.`);
        game.equipSkin(kind, r.id);
        d.sound.ok();
        d.save();
        cache.clear();
        render();
      };
      card.append(btn);
      // ships and drones can also be crafted from parts
      if (!owned && kind !== 'pilot') {
        const rec = game.skinRecipe(kind, r.rarity);
        const n = game.parts(rec.id);
        const cb = el('button', { type: 'button', cls: 'mini craft-btn' + (n >= rec.n ? ' hot' : '') }, partIcon(rec.id, 20), `${n}/${rec.n}`);
        cb.setAttribute('aria-label', `Craft ${r.name} from ${rec.n} ${partName(rec.id, rec.n)}. You have ${n}.`);
        if (n < rec.n || locked) cb.setAttribute('aria-disabled', 'true');
        if (locked) cb.setAttribute('aria-label', `Craft ${r.name}: unlock a drone first.`);
        cb.onclick = () => {
          if (locked) {
            d.sound.no();
            d.speak('Unlock a drone first. The drone slots are above.');
            return;
          }
          if (!game.craftSkin(kind, r.id, r.rarity)) {
            d.sound.no();
            d.speak(`You need ${rec.n - n} more ${partName(rec.id, rec.n - n)} for ${r.name}.`);
            return;
          }
          game.equipSkin(kind, r.id);
          d.sound.merge();
          d.log('skin-crafted', { kind, id: r.id });
          d.speak(`${r.name} crafted and equipped.`);
          d.save();
          cache.clear();
          render();
        };
        card.append(cb);
      } else if (kind !== 'pilot') card.append(blank('mini'));
      grid.append(card);
    }
    return grid;
  }

  // The fleet's total damage a second, and each ship's share of it.
  function fleetPanel() {
    const f = game.fleetDamage();
    const name = (i: number) => (i === 0 ? 'Ship' : game.droneName(i));
    const box = el('div', { cls: 'fleet-dmg' });
    const rows = el('div', { cls: 'fleet-rows' });
    for (const p of f.parts) rows.append(el('span', {}, `${name(p.index)} `, el('b', {}, `${fmt(p.dps)}/s`)));
    box.append(el('span', { cls: 'fleet-label' }, 'Total damage'), el('b', { cls: 'fleet-total' }, `${fmt(f.total)}/s`), rows);
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', `Total fleet damage: ${say(f.total)} a second. ${f.parts.map((p) => `${name(p.index)} ${say(p.dps)}`).join(', ')}.`);
    return box;
  }

  // ------------------------------------------------------------ tabs
  function shipTab() {
    const s = game.s;
    const skin = SHIP_SKINS.find((k) => k.id === s.shipSkin) ?? SHIP_SKINS[0];
    const hero = el('div', { cls: 'h-hero' });
    tint(hero, skin.rarity);
    const fm = FIRE_METHODS[skin.method];
    const stats = el('dl', { cls: 'h-stats' },
      el('dt', {}, 'Damage'), el('dd', {}, fmt(game.shipVolley())),
      el('dt', {}, 'Fire rate'), el('dd', {}, `${game.shipRate().toFixed(2).replace(/\.?0+$/, '')}/s`),
      el('dt', {}, 'Fires'), el('dd', {}, fm.name));
    hero.append(shipArt(skin.id, 0.9), el('div', { cls: 'h-hero-text' }, rarityTag(skin.rarity), el('h3', {}, skin.name), stats));
    hero.setAttribute('role', 'group');
    hero.setAttribute('aria-label', `Your ship: ${skin.name}. ${say(game.shipVolley())} damage a shot, ${game.shipRate().toFixed(2)} shots a second, ${fm.name}.`);
    return [
      hero,
      fleetPanel(),
      section('Ship weapon', ...weaponPanel(0, 'ship')),
      section('Ships', el('p', { cls: 'hint' }, 'Ships boost damage and fire rate. The best ones change how you fire.'), skinGrid('ship')),
    ];
  }

  // Renaming the selected drone: a name field with Save, right in the page (no pop-ups).
  function renameRow(i: number) {
    const id = `drone-name-${i}`;
    const input = el('input', { type: 'text', id, value: game.s.droneNames[i - 1] ?? '', maxLength: 16, placeholder: `Drone ${i}`, autocomplete: 'off' });
    input.setAttribute('enterkeyhint', 'done');
    // Leading spaces would eat into the 16-character limit, so they are dropped as you type.
    input.addEventListener('input', () => {
      if (/^\s/.test(input.value)) input.value = input.value.replace(/^\s+/, '');
    });
    const saveBtn = el('button', { type: 'button', cls: 'mini buy' }, 'Save name');
    const apply = () => {
      const name = game.renameDrone(i, input.value);
      d.sound.ok();
      d.log('drone-renamed', { drone: i });
      d.save();
      d.speak(`Drone ${i} is now called ${name}.`);
      render();
    };
    saveBtn.onclick = apply;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        apply();
      }
    });
    return el('div', { cls: 'rename' }, el('label', { htmlFor: id }, `Rename ${game.droneName(i)}`), el('div', { cls: 'rename-row' }, input, saveBtn));
  }

  function droneTab() {
    const s = game.s;
    const out: Node[] = [];
    const slots = el('div', { cls: 'dslots' });
    for (let i = 1; i <= 2; i++) {
      const unlocked = i <= s.drones;
      const card = el('button', { type: 'button', cls: 'dslot' + (unlocked && droneSlot === i ? ' on' : '') + (unlocked ? '' : ' locked') });
      if (unlocked) {
        card.append(droneArt(s.droneSkin, 0.8), el('b', { cls: 'dname' }, game.droneName(i)));
        const w = s.slots[i];
        if (w !== null) {
          const tag = el('span', { cls: 'dslot-w' }, weaponName(w));
          tag.style.background = RARITY[weaponRarity(w)].deep;
          card.append(tag);
        } else card.append(el('span', { cls: 'dslot-w' }, 'No weapon'));
        const mine = game.fleetDamage().parts.find((p) => p.index === i)?.dps ?? 0;
        card.append(el('span', { cls: 'dslot-dmg' }, w !== null ? `+${fmt(mine)} dmg/s` : 'Equip a weapon'));
        card.setAttribute('aria-pressed', String(droneSlot === i));
        card.setAttribute('aria-label', `${game.droneName(i)}: ${w !== null ? `${weaponName(w)}, adds ${say(mine)} damage a second` : 'no weapon, so it deals no damage yet'}. Select to equip weapons on it.`);
        card.onclick = () => {
          droneSlot = i;
          render();
        };
      } else {
        const cost = i === s.drones + 1 ? game.nextDroneCost() : null;
        // a drone is a second gun: with the same weapon it adds as much damage as the ship again
        card.append(el('b', {}, game.droneName(i)), el('span', { cls: 's-lock' }, cost ? 'Unlock' : 'Locked'), el('span', { cls: 'dslot-dmg' }, '+1x damage'));
        if (cost) {
          const pr = el('span', { cls: 'price' });
          if (armed === `drone:${i}`) {
            pr.textContent = 'Tap to confirm';
            pr.classList.add('confirming');
          } else pr.innerHTML = `<svg aria-hidden="true"><use href="#i-crystal"/></svg>${money(cost)}`;
          if (s.crystals < cost) pr.classList.add('short');
          card.append(pr);
          card.setAttribute('aria-label', `${game.droneName(i)}, locked. Adds 1x more damage: it fires beside your ship with its own weapon. Unlock for ${say(cost)} Eon Crystals.${s.crystals < cost ? ' Not enough Eon Crystals.' : ''}`);
          card.onclick = () => {
            if (s.crystals < cost) {
              d.sound.no();
              d.speak(`You need ${say(cost - s.crystals)} more Eon Crystals to unlock ${game.droneName(i)}.`);
              return;
            }
            if (!confirmSpend(`drone:${i}`, cost, game.droneName(i))) return;
            if (game.unlockDrone()) {
              d.log('drone-unlocked', { drones: s.drones });
              d.sound.ok();
              d.speak(`${game.droneName(i)} unlocked. It flies beside your ship. You can rename it here.`);
              d.toast(`${game.droneName(i)} joined the fleet!`);
              droneSlot = i;
              d.save();
            } else {
              d.sound.no();
              d.speak(`You need ${say(cost - s.crystals)} more Eon Crystals.`);
            }
            render();
          };
        } else {
          // where the price would be, what has to happen first
          card.append(el('span', { cls: 'price req' }, `Unlock ${game.droneName(i - 1)} first`));
          card.setAttribute('aria-disabled', 'true');
          card.setAttribute('aria-label', `${game.droneName(i)}, locked. Adds 1x more damage. Unlock ${game.droneName(i - 1)} first.`);
        }
      }
      slots.append(card);
    }
    out.push(fleetPanel());
    out.push(section('Drones', el('p', { cls: 'hint' }, 'Each drone fires beside your ship with its own weapon: about 1x more damage with a weapon as strong as the ship\'s.'), slots));
    if (s.drones > 0) {
      if (droneSlot > s.drones) droneSlot = 1;
      out.push(renameRow(droneSlot));
      out.push(section(`${game.droneName(droneSlot)}'s weapon`, ...weaponPanel(droneSlot, game.droneName(droneSlot))));
    }
    out.push(section('Drone skins', el('p', { cls: 'hint' }, 'One skin for all your drones, including any you unlock later.'), skinGrid('drone')));
    return out;
  }

  function pilotTab() {
    const s = game.s;
    const p = PILOTS.find((x) => x.id === s.pilot) ?? PILOTS[0];
    const hero = el('div', { cls: 'h-hero' });
    tint(hero, p.rarity);
    hero.append(pilotArt(p.id, 110), el('div', { cls: 'h-hero-text' }, rarityTag(p.rarity), el('h3', {}, p.name),
      el('p', {}, p.credits ? `+${p.credits}% credits` : 'No credit bonus yet'), el('p', { cls: 'luck' }, `+${PILOT_PART_LUCK[p.rarity]}% parts luck`), el('small', {}, p.about)));
    hero.setAttribute('role', 'group');
    hero.setAttribute('aria-label', `Your pilot: ${p.name}, ${p.about}. ${p.credits ? `Plus ${p.credits} percent credits.` : 'No credit bonus.'} Plus ${PILOT_PART_LUCK[p.rarity]} percent parts luck.`);
    return [hero, section('Pilots', el('p', { cls: 'hint' }, 'Your pilot sits in the cockpit and boosts the credits you earn. Parts luck, higher on rarer pilots, makes asteroids drop parts more often and gives each part from drops and crates a chance to come one rarity better. Every pilot you own lives in the colony.'), skinGrid('pilot'))];
  }

  function render() {
    const keepScroll = body.scrollTop;
    body.replaceChildren();
    const tabs = el('div', { cls: 'tabs', role: 'tablist' });
    for (const [k, label] of [['ship', 'Ship'], ['drone', 'Drones'], ['pilot', 'Pilot']] as [Tab, string][]) {
      const t = el('button', { type: 'button', cls: 'tab', role: 'tab' }, label);
      t.setAttribute('aria-selected', String(tab === k));
      t.onclick = () => {
        tab = k;
        body.scrollTop = 0;
        render();
        (body.querySelector('.tab[aria-selected="true"]') as HTMLElement)?.focus();
      };
      tabs.append(t);
    }
    body.append(tabs, ...(tab === 'ship' ? shipTab() : tab === 'drone' ? droneTab() : pilotTab()));
    body.scrollTop = keepScroll;
  }

  dlg.querySelector('.sheet-close')!.addEventListener('click', () => closePopup(dlg));

  return {
    openHangar: (which: Tab = 'ship') => {
      tab = which;
      render();
      body.scrollTop = 0;
      dlg.showModal();
    },
    refresh: () => {
      if (dlg.open) render();
    },
  };
}
