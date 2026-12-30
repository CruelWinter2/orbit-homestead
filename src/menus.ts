// The Hangar: one screen with Ship, Drones and Pilot tabs. Each tab shows what is equipped,
// its skins or pilots, and (for Ship and Drones) the weapon storage. Everything is tinted in
// its rarity colour so strength reads at a glance.
import {
  BALANCE, DRONE_SKINS, FIRE_METHODS, MARKS, PILOTS, Price, RARITY, type Rarity,
  SHIP_SKINS, HIDDEN_SKINS, WEAPON_TYPES, WEAPON_ORDER, weaponDamage, weaponName, weaponRarity, PARTS, wDef, wTier, wType, markOf, markName, wCode, rarityStart,
  pilotLuck, type Trait, type BoostKind, FINISHER, SURGE, SPARK, NOVA, LOCK, REGIONS, regionCredits,
} from './balance';
import { effectBadge, effectLine, effectWords, numbersFirst, splitEffect } from './effectText';
import { showCrate } from './crateShow';

// A weapon's damage for each shot, with its own damage trait applied (Pulse Laser's -10% and so on).
// a weapon's base damage a shot: the weapon alone, before any perk or drawback
const shotDamage = (t: number) => weaponDamage(t);
import { makeDrone, makePilotPortrait, makeShip, makeTierEmblem } from './art';
import { makeWeaponIcon } from './weaponArt';
import { fmt, say, money, sayMoney } from './format';
import { drawPart, partName, partRarity } from './partArt';
import type { Game, SkinKind } from './game';
import { closePopup } from './popups';
import { onPage } from './canvasCache';
import { facts } from './facts';
import { whenReleased } from './press';

export interface MenuDeps {
  game: Game;
  speak: (text: string) => void;
  toast: (text: string | (string | { text: string; color: string })[]) => void;
  sound: { ok: () => void; no: () => void; crate: () => void; merge: () => void };
  calm: () => boolean; // reduced motion is on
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
  if (p.finish) return spoken ? `reaching sector ${BALANCE.finalSector}` : `Sector ${BALANCE.finalSector}`;
  if (p.crystals) return spoken ? `${sayMoney(p.crystals)} Eon Crystals` : `${money(p.crystals)}`;
  if (p.credits) return spoken ? `${sayMoney(p.credits)} coins` : `${money(p.credits)}`;
  return 'Free';
}

function rarityTag(r: Rarity) {
  const t = el('span', { cls: 'rarity' }, RARITY[r].name);
  t.style.background = RARITY[r].deep;
  return t;
}

// An invisible stand-in that keeps a card's rows lined up with its neighbours.
// A skin card's pill or button in its own box that the card's sizes are measured from (cqi), so
// the card itself can share its rows with the rest of the row. `tall` spans the buy and craft rows.
function cq(node: HTMLElement, extra = '') {
  return el('span', { cls: 'cq' + (extra ? ' ' + extra : '') }, node);
}

function blank(cls: string) {
  const b = el('span', { cls: `${cls} blank` }, '\u00a0');
  b.setAttribute('aria-hidden', 'true');
  return b;
}

// pale backgrounds for weapon tiles, by rarity
const PALE: Record<Rarity, string> = { common: '#eef1f7', rare: '#e3f1ff', epic: '#f2e6ff', legendary: '#fff3d0' };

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

// A weapon's perks and drawbacks, as two short lines; a named perk shows just its name.
// A perk as its card pill says it: a named one by its name alone, and "Rare and better" as "Rare+".
const short = (x: Trait) => x.text.split(':')[0].replace('Rare and better', 'Rare+');
const spoken = (list: Trait[]) => list.map((x) => x.text.replace(/−/g, 'minus ')).join(', ');
// How wide a pill's words are, in ems of the pill's own letter size: the number in the display
// face a touch larger (as .fx-chip .fx-val sets it), the rest in the body face.
let ruler: CanvasRenderingContext2D | null = null;
function pillEms(text: string) {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * 0.55;
  const { lead, rest, named } = splitEffect(text);
  const css = getComputedStyle(document.documentElement);
  const body = `700 100px ${css.getPropertyValue('--body')}`;
  if (!lead || named) {
    ruler.font = body;
    return ruler.measureText(text).width / 100;
  }
  ruler.font = `400 105px ${css.getPropertyValue('--display')}`;
  const a = ruler.measureText(lead).width + lead.length * 1.05;
  ruler.font = body;
  return (a + ruler.measureText(` ${rest}`).width) / 100;
}
// One pill a line. Each carries its words' width (--em) so the styles can size its letters to
// fill the pill without ever running to a second line.
function traits(type: number) {
  const t = WEAPON_TYPES[type];
  const pill = (x: Trait, good: boolean) => {
    const p = effectLine(short(x), good, 'fx-chip');
    p.style.setProperty('--em', pillEms(short(x)).toFixed(2));
    return p;
  };
  return el('span', { cls: 'w-traits' }, ...t.perks.map((x) => pill(x, true)), ...t.drawbacks.map((x) => pill(x, false)));
}
const traitsSaid = (type: number) => {
  const t = WEAPON_TYPES[type];
  return `${t.role}: ${spoken(t.perks)}${t.drawbacks.length ? `, but ${spoken(t.drawbacks)}` : ', with no drawback'}`;
};

export function initMenus(d: MenuDeps) {
  const { game } = d;
  // perk explanations left open, so they stay open when the Hangar redraws
  const openInfo = new Set<string>();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const dlg = document.getElementById('hangar') as HTMLDialogElement;
  const body = dlg.querySelector('.sheet-body') as HTMLElement;
  let tab: Tab = 'ship';
  let droneSlot = 1;
  const cache = new Map<string, HTMLCanvasElement>();

  // A rebuild hands the pictures the page was showing straight back out instead of painting new
  // ones; `lent` holds the ones already handed out during this rebuild. Closing the Hangar frees
  // them all.
  const pool = new Map<string, HTMLCanvasElement[]>();
  let lent: Set<HTMLCanvasElement> | null = null;
  function art(key: string, make: () => HTMLCanvasElement, cls = '') {
    let c = cache.get(key);
    if (!c) {
      c = make();
      cache.set(key, c);
    }
    if (!lent) {
      lent = new Set();
      queueMicrotask(() => (lent = null));
    }
    let list = pool.get(key);
    if (!list) pool.set(key, (list = []));
    let copy = list.find((x) => !x.isConnected && !lent!.has(x));
    if (!copy) {
      copy = document.createElement('canvas');
      copy.width = c.width;
      copy.height = c.height;
      copy.getContext('2d')!.drawImage(c, 0, 0);
      copy.setAttribute('aria-hidden', 'true');
      list.push(copy);
    }
    copy.className = cls;
    lent.add(copy);
    return copy;
  }
  // With "Confirm before spending Eon Crystals" on, a crystal purchase takes a second tap
  // within 4 seconds. Returns true when the purchase should go ahead.
  let armed: string | null = null;
  // The weapons (crate, crafting and storage) open under the equipped weapon when it's tapped.
  let weaponsOpen = false;
  // rarities ticked in the weapons list (none ticked shows them all), and the weapon picked there
  const shownRarities = new Set<Rarity>();
  let picked: number | null = null;
  let shipsOpen = false;
  let droneSkinsOpen = false;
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
    d.speak(`Tap again to spend ${sayMoney(crystals)} Eon Crystals on ${what}.`);
    render();
    return false;
  };

  // Each weapon type has its own drawing; its mark shows in the pips beside it.
  const weaponArt = (tier: number, size: number) => {
    const f = wType(tier);
    return art(`wi${f}:${size}`, () => makeWeaponIcon(WEAPON_TYPES[f].name, size, dpr, RARITY[weaponRarity(tier)].color), 'w-art');
  };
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
    // the picture, name and damage figures on top; the perks and drawbacks under them, a line each
    card.append(
      el('div', { cls: 'w-top' },
        el('span', { cls: 'w-frame' }, weaponArt(tier, 84)),
        el('div', { cls: 'w-meta' },
          rarityTag(r),
          el('b', {}, wDef(tier).name),
          el('span', { cls: 'mk' }, markName(tier), pips(tier))),
        dmgStats(tier, slot)),
      traits(wType(tier)),
    );
    const dps = game.weaponDps(tier, slot);
    const dpsBoss = game.weaponDps(tier, slot, true);
    const giants = Math.abs(dpsBoss - dps) > dps * 0.005 ? `, ${say(dpsBoss)} against giants` : '';
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', `Equipped: ${weaponName(tier)}, ${RARITY[r].name}, ${markName(tier)}, ${say(weaponDamage(tier))} base damage a shot, ${say(game.weaponVolley(tier, slot))} in all on this craft, ${say(dps)} damage a second${giants}. ${traitsSaid(wType(tier))}.`);
    return card;
  }

  // A weapon's damage figure: its own base damage a shot in white, and under it in green (red
  // when it is less than the base) brackets what a volley really does on the ship or drone in `slot` (see weaponVolley).
  function baseAndTotal(tier: number, slot: number, label: string) {
    const base = weaponDamage(tier);
    const total = game.weaponVolley(tier, slot);
    // a total under the base (a damage drawback with nothing yet to make up for it) shows in red
    return el('span', { cls: 'w-dmg' },
      el('b', {}, fmt(base)),
      el('span', { cls: 'w-tot' + (total < base ? ' low' : '') }, `(${fmt(total)})`),
      el('small', {}, label));
  }

  // Damage a shot, then DPS on the ship or drone in `slot` (and against giants when that differs).
  function dmgStats(tier: number, slot: number) {
    const dps = game.weaponDps(tier, slot);
    const dpsBoss = game.weaponDps(tier, slot, true);
    const box = el('div', { cls: 'w-stats' },
      baseAndTotal(tier, slot, 'damage'),
      el('span', { cls: 'w-dmg w-dps' }, el('b', {}, fmt(dps)), el('small', {}, 'DPS')));
    if (Math.abs(dpsBoss - dps) > dps * 0.005) box.append(el('small', { cls: 'w-giants' }, `Giants ${fmt(dpsBoss)}`));
    box.setAttribute('aria-hidden', 'true');
    return box;
  }

  // the merged effect lines whose shares are dropped down (kept while the Hangar redraws)
  const fxOpen = new Set<string>();

  // the arrow in a big card's corner: points down to open what's beneath it, up to close it
  function chevron(open: boolean) {
    const c = el('span', { cls: 'w-chev' + (open ? ' up' : '') });
    c.setAttribute('aria-hidden', 'true');
    c.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
    return c;
  }

  // A big card and what it drops open. While open, both sit in one panel.
  function drop(open: boolean, card: HTMLElement, ...inside: (Node | string)[]) {
    if (!open) return card;
    const panel = el('div', { cls: 'drop' }, card, el('div', { cls: 'drop-body' }, ...inside));
    // the panel is the card's own colour
    const colour = (card.firstElementChild as HTMLElement).style.getPropertyValue('--rar');
    if (colour) panel.style.setProperty('--drop', colour);
    return panel;
  }

  // The equipped weapon as a button that opens the weapons beneath it.
  function weaponPanel(slot: number, targetName: string): Node[] {
    const card = slotWeapon(slot);
    const said = card.getAttribute('aria-label') ?? 'No weapon equipped.';
    card.removeAttribute('role');
    card.removeAttribute('aria-label');
    card.setAttribute('aria-hidden', 'true');
    card.append(chevron(weaponsOpen));
    const btn = el('button', { type: 'button', cls: 'wslot-btn' }, card);
    btn.dataset.fk = 'card-weapons';
    btn.setAttribute('aria-expanded', String(weaponsOpen));
    btn.setAttribute('aria-label', `${said} Weapons, crates and crafting.`);
    btn.onclick = () => {
      weaponsOpen = !weaponsOpen;
      render();
      (body.querySelector('.wslot-btn:not(.ship-btn)') as HTMLElement)?.focus();
    };
    return [weaponsOpen ? drop(true, btn, armory(slot, targetName)) : btn];
  }

  // Where one of a ship's weapons is: on it, or in its storage.
  function whereIs(code: number, hull: number): string {
    return game.s.slots[hull] === code ? `On the ${hull === 0 ? 'ship' : game.droneName(hull)}` : 'In storage';
  }

  function armory(target: number, targetName: string) {
    const s = game.s;
    const wrap = el('div', { cls: 'armory' });
    const sw = el('div', { cls: 'switches' });
    const input = el('input', { type: 'checkbox', checked: s.settings.autoEquip });
    input.dataset.fk = 'auto-equip';
    input.onchange = () => {
      s.settings.autoEquip = input.checked;
      if (input.checked) game.tidy();
      d.save();
      render();
    };
    sw.append(el('label', { cls: 'switch' }, input, 'Auto-Equip Best'));
    wrap.append(sw);

    // rarity toggles: tick any to show only those, none (or all) shows every weapon
    const order = Object.keys(RARITY) as Rarity[];
    const filter = el('div', { cls: 'rfilter', role: 'group' });
    filter.setAttribute('aria-label', 'Show rarities');
    for (const r of order) {
      const prog = game.rarityProgress(r);
      const open = game.rarityOpen(r);
      const on = shownRarities.has(r);
      const b = el('button', { type: 'button', cls: 'rbox' + (on ? ' on' : '') + (open ? '' : ' locked') });
      tint(b, r);
      b.style.setProperty('--rar-bg', PALE[r]);
      b.dataset.fk = `rbox-${r}`;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `${RARITY[r].name}, ${open ? `${prog.have} of ${prog.of} built` : 'locked'}`);
      const tick = el('span', { cls: 'rbox-tick' });
      tick.setAttribute('aria-hidden', 'true');
      b.append(tick, art(`e${r}:30`, () => makeTierEmblem(r, 30, dpr), 'rbox-art'),
        el('span', { cls: 'rbox-name' }, RARITY[r].name),
        el('span', { cls: 'rbox-count' }, open ? `${prog.have}/${prog.of}` : 'Locked'));
      b.onclick = () => {
        if (on) shownRarities.delete(r);
        else shownRarities.add(r);
        render();
      };
      filter.append(b);
    }
    wrap.append(filter);
    // the next rarity to unlock, and how far along it is
    const nextLocked = order.find((r) => !game.rarityOpen(r));
    if (nextLocked) {
      const prev = order[order.indexOf(nextLocked) - 1];
      const pp = game.rarityProgress(prev);
      wrap.append(el('p', { cls: 'hint' }, `Build ${pp.need} ${RARITY[prev].name} weapons to unlock ${RARITY[nextLocked].name} (${pp.have} so far).`));
    }

    // one tile per weapon in the rarities shown
    const current = s.slots[target];
    const shown = WEAPON_ORDER.filter((f) => !shownRarities.size || shownRarities.has(WEAPON_TYPES[f].rarity));
    if (picked === null || !shown.includes(picked)) {
      const eqType = current !== null ? shown.find((f) => game.ownedOf(f, target) === current) : undefined;
      picked = eqType ?? shown[0] ?? 0;
    }
    const picks = el('div', { cls: 'picks even-grid' });
    for (const f of shown) {
      const wt = WEAPON_TYPES[f];
      const code = game.ownedOf(f, target);
      const open = game.rarityOpen(wt.rarity);
      const isOn = code !== null && code === current;
      const t = el('button', { type: 'button', cls: `pick r-${wt.rarity}` + (f === picked ? ' sel' : '') + (code === null ? ' unbuilt' : '') + (open ? '' : ' locked') });
      tint(t, wt.rarity);
      t.dataset.fk = `pick-${f}`;
      t.style.setProperty('--rar-bg', PALE[wt.rarity]);
      t.setAttribute('aria-pressed', String(f === picked));
      t.setAttribute('aria-label', `${wt.name}, ${RARITY[wt.rarity].name}, ${!open ? 'locked' : code === null ? `not built, ${game.weaponRecipe(f).n} parts to build` : `${markName(code)}${isOn ? `, on the ${targetName}` : ''}`}`);
      t.append(art(`wi${f}:52`, () => makeWeaponIcon(wt.name, 52, dpr, RARITY[wt.rarity].color), 'pick-art'));
      if (isOn) {
        const star = el('span', { cls: 'pick-on' });
        star.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></svg>';
        t.append(star);
      }
      else if (code !== null) t.append(el('span', { cls: 'pick-mk' }, markName(code)));
      if (!open) t.append(el('span', { cls: 'pick-lock' }));
      else if (code === null) {
        // what it takes to build, gold once you have the parts
        const rec = game.weaponRecipe(f);
        const cost = el('span', { cls: 'pick-cost' + (game.parts(rec.id) >= rec.n ? ' ready' : '') }, partIcon(rec.id, 13), money(rec.n));
        cost.setAttribute('aria-hidden', 'true');
        t.append(cost);
      }
      t.onclick = () => {
        picked = f;
        render();
      };
      picks.append(t);
    }
    wrap.append(picks);
    if (picked !== null) wrap.append(weaponDetail(picked, target, targetName, current));

    return wrap;
  }

  // The Supply Crate and the parts it fills: its own section under the weapons.
  let closeCrate: (() => void) | null = null;
  function openCrate(): boolean {
    const s = game.s;
    const price = game.cratePrice();
    const t = game.buyCrate();
    if (t === null) {
      d.sound.no();
      d.speak(`You need ${sayMoney(price - s.credits)} more coins.`);
      return false;
    }
    d.sound.crate();
    d.log('crate', { parts: t.map((x) => `${x.n} ${x.id}`).join(', '), price });
    d.speak(`The crate held ${t.map((x) => `${x.n} ${partName(x.id, x.n)}`).join(' and ')}.`);
    d.save();
    closeCrate?.();
    const next = game.cratePrice();
    closeCrate = showCrate({
      host: dlg,
      parts: t,
      calm: d.calm(),
      againPrice: money(next),
      againSaid: `Open another crate for ${sayMoney(next)} coins.${s.credits < next ? ' Not enough coins.' : ''}`,
      canAgain: s.credits >= next,
      onAgain: () => { openCrate(); },
      onDone: () => {
        closeCrate = null;
        render();
        (body.querySelector('[data-fk="crate"]') as HTMLElement | null)?.focus({ preventScroll: true });
      },
    });
    return true;
  }

  function supplies(): Node[] {
    const s = game.s;
    const price = game.cratePrice();
    const [plo, phi] = PARTS.perCrate;
    const crate = el('button', { type: 'button', cls: 'crate' });
    crate.dataset.fk = 'crate';
    crate.append(
      el('span', { cls: 'crate-box' }),
      el('span', { cls: 'crate-text' }, el('b', {}, 'Supply Crate'), el('small', {}, `${plo} to ${phi} parts inside`)),
    );
    const pr = el('span', { cls: 'price' });
    pr.innerHTML = `<svg aria-hidden="true"><use href="#i-coin"/></svg>${money(price)}`;
    crate.append(pr);
    crate.setAttribute('aria-label', `Buy a supply crate for ${sayMoney(price)} coins. Holds ${plo} or ${phi} crafting parts.${s.credits < price ? ' Not enough coins.' : ''}`);
    if (s.credits < price) crate.setAttribute('aria-disabled', 'true');
    crate.onclick = () => { openCrate(); };

    const box = el('div', { cls: 'craft' });
    box.append(el('h4', {}, 'Parts'));
    const have = Object.entries(s.parts).filter(([, n]) => n > 0);
    const chips = el('div', { cls: 'chips' });
    if (!have.length) chips.append(el('p', { cls: 'empty' }, 'No parts yet. They come from crates, asteroid drops and the scout at the Supply Depot.'));
    for (const [id, n] of have) {
      const chip = el('span', { cls: 'chip' }, partIcon(id), el('b', {}, `${n}`), el('small', {}, partName(id, n)));
      tint(chip, partRarity(id));
      chips.append(chip);
    }
    box.append(chips);
    return [crate, box];
  }

  // The picked weapon: its stats and what can be done with it (build, equip, upgrade).
  function weaponDetail(f: number, target: number, targetName: string, current: number | null) {
    const s = game.s;
    const wt = WEAPON_TYPES[f];
    const code = game.ownedOf(f, target);
    const open = game.rarityOpen(wt.rarity);
    const card = el('div', { cls: 'wdetail' });
    tint(card, wt.rarity);
    const shown = code ?? wCode(f, rarityStart(wt.rarity));
    const head = el('div', { cls: 'wd-head' });
    const name = el('span', { cls: 'wd-name' }, rarityTag(wt.rarity), el('b', {}, wt.name));
    if (code !== null) name.append(el('span', { cls: 'mk' }, markName(code), pips(code)));
    else name.append(el('small', {}, open ? 'Not built' : 'Locked'));
    head.append(art(`wi${f}:84`, () => makeWeaponIcon(wt.name, 84, dpr, RARITY[wt.rarity].color), 'wd-art'), name,
      baseAndTotal(shown, target, code === null ? 'at Mk I' : 'damage'));
    card.append(head);
    // one line per perk and drawback; one with more to say opens its explanation when tapped
    const lines = (list: Trait[], cls: string, good: boolean, side: string) => {
      const box = el('div', { cls });
      list.forEach((x, i) => {
        // a named ability's line is a block of its own in the weapon's rarity colour
        const words = effectWords(x.text);
        const named = words.classList.contains('fx-named') ? ' named' : '';
        if (!x.info) { box.append(el('div', { cls: 'trait' + named }, effectBadge(x.text, good), words)); return; }
        const key = `${f}-${side}${i}`;
        const shown = openInfo.has(key);
        const info = el('p', { cls: 'trait-info', id: `ti-${key}` }, x.info);
        info.hidden = !shown;
        // a round arrow, pointing down to drop the explanation open and up to fold it away
        const q = el('span', { cls: 'trait-q' });
        q.setAttribute('aria-hidden', 'true');
        q.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
        const b = el('button', { cls: 'trait trait-tip' }, effectBadge(x.text, good), words, q);
        // the line and its explanation share one block
        const both = el('div', { cls: `trait-drop${named}${shown ? ' open' : ''}` }, b, info);
        b.dataset.fk = `trait-${key}`;
        b.setAttribute('aria-expanded', String(shown));
        b.setAttribute('aria-controls', info.id);
        b.onclick = () => {
          const open = info.hidden;
          info.hidden = !open;
          both.classList.toggle('open', open);
          b.setAttribute('aria-expanded', String(open));
          if (open) openInfo.add(key); else openInfo.delete(key);
        };
        box.append(both);
      });
      return box;
    };
    card.append(el('div', { cls: 'wd-traits' + (wt.drawbacks.length ? '' : ' no-drawback') },
      lines(wt.perks, 'perk', true, 'p'), ...(wt.drawbacks.length ? [lines(wt.drawbacks, 'drawback', false, 'd')] : [])));
    const btns = el('div', { cls: 'wd-btns' });
    if (!open) {
      const order = Object.keys(RARITY) as Rarity[];
      const prev = order[order.indexOf(wt.rarity) - 1];
      const pp = game.rarityProgress(prev);
      card.append(el('p', { cls: 'empty' }, game.rarityOpen(prev)
        ? `Build ${pp.need} ${RARITY[prev].name} weapons to unlock (${pp.have} so far).`
        : `Unlock ${RARITY[prev].name} weapons first.`));
      return card;
    }
    if (code === null) {
      const rec = game.weaponRecipe(f);
      const make = game.craftTier(f, target)!;
      const n = game.parts(rec.id);
      const ok = n >= rec.n;
      const b = el('button', { type: 'button', cls: 'mini craft-btn' + (ok ? ' hot' : '') }, 'Build', partIcon(rec.id, 20), `${n}/${rec.n}`);
      b.dataset.fk = 'wd-build';
      b.setAttribute('aria-label', `Build ${wt.name}, ${RARITY[wt.rarity].name}, from ${rec.n} ${partName(rec.id, rec.n)}. You have ${n}. ${traitsSaid(f)}. It starts at Mk I, ${say(shotDamage(make))} damage.`);
      if (!ok) b.setAttribute('aria-disabled', 'true');
      b.onclick = () => {
        const t = game.craftWeapon(f, target);
        if (t === null) {
          d.sound.no();
          d.speak(`You need ${rec.n - n} more ${partName(rec.id, rec.n - n)}.`);
          return;
        }
        d.sound.merge();
        d.log('craft', { weapon: weaponName(t) });
        d.speak(`Built a ${weaponName(t)}.`);
        d.toast(['Built ', { text: weaponName(t), color: RARITY[wt.rarity].color }, '!']);
        d.save();
        render();
      };
      btns.append(b);
      card.append(btns);
      return card;
    }
    const where = whereIs(code, target);
    if (code !== current) {
      const better = current === null || wTier(code) > wTier(current);
      const eq = el('button', { type: 'button', cls: 'mini' + (better ? ' buy' : '') }, better ? 'Equip ▲' : 'Equip');
      eq.dataset.fk = 'wd-equip';
      eq.setAttribute('aria-label', `Equip ${weaponName(code)}, ${say(shotDamage(code))} damage, on the ${targetName}${current !== null ? (wTier(code) > wTier(current) ? ', an upgrade' : ', weaker than what it has') : ''}. ${where}.`);
      eq.onclick = () => {
        if (!game.equip(target, code)) {
          d.sound.no();
          return;
        }
        d.sound.ok();
        d.speak(`${weaponName(code)} equipped on the ${targetName}.`);
        d.save();
        render();
      };
      btns.append(eq);
    } else {
      const on = el('span', { cls: 'mini equipped' }, 'Equipped');
      btns.append(on);
    }
    const price = game.weaponUpgradePrice(code);
    if (price === null) {
      btns.append(el('span', { cls: 'mini maxed-tag' }, 'Mk X'));
    } else {
      const up = el('button', { type: 'button', cls: 'mini wup' + (s.credits >= price ? ' hot' : '') });
      up.dataset.fk = 'wd-up';
      up.innerHTML = `<span>Upgrade</span><svg aria-hidden="true"><use href="#i-coin"/></svg>${money(price)}`;
      up.setAttribute('aria-label', `Upgrade ${wt.name} to ${markName(code + 1)}, ${say(shotDamage(code + 1))} damage, for ${sayMoney(price)} coins.${s.credits < price ? ' Not enough coins.' : ''}`);
      if (s.credits < price) up.setAttribute('aria-disabled', 'true');
      const upgraded = (t: number, paid: Record<string, unknown>) => {
        d.sound.merge();
        d.log('weapon-upgrade', { weapon: weaponName(t), ...paid });
        d.speak(`${weaponName(t)}, ${say(shotDamage(t))} damage.`);
        d.toast(['Upgraded to ', { text: weaponName(t), color: RARITY[wt.rarity].color }, '!']);
        d.save();
        render();
      };
      up.onclick = () => {
        const t = game.upgradeWeapon(code, target);
        if (t === null) {
          d.sound.no();
          d.speak(`You need ${sayMoney(price - s.credits)} more coins.`);
          return;
        }
        upgraded(t, { price });
      };
      btns.append(up);
      // the same upgrade paid in parts of the weapon's rarity
      const cost = game.weaponUpgradeParts(code)!;
      const have = game.parts(cost.id);
      const ok = have >= cost.n;
      const pu = el('button', { type: 'button', cls: 'mini wup craft-btn' + (ok ? ' hot' : '') }, el('span', {}, 'Upgrade'), partIcon(cost.id, 20), `${money(have)}/${money(cost.n)}`);
      pu.dataset.fk = 'wd-up-parts';
      pu.setAttribute('aria-label', `Upgrade ${wt.name} to ${markName(code + 1)}, ${say(shotDamage(code + 1))} damage, for ${say(cost.n)} ${partName(cost.id, cost.n)}. You have ${say(have)}.${ok ? '' : ' Not enough parts.'}`);
      if (!ok) pu.setAttribute('aria-disabled', 'true');
      pu.onclick = () => {
        const t = game.upgradeWeapon(code, target, 'parts');
        if (t === null) {
          d.sound.no();
          d.speak(`You need ${say(cost.n - game.parts(cost.id))} more ${partName(cost.id, cost.n - game.parts(cost.id))}.`);
          return;
        }
        upgraded(t, { parts: cost.n });
      };
      btns.append(pu);
    }
    card.append(btns);
    return card;
  }

  // A part's icon, for chips and buttons.
  function partIcon(id: string, size = 22) {
    const c = onPage(el('canvas', { cls: 'part-icon' }));
    c.width = c.height = size * dpr;
    c.style.width = c.style.height = `${size}px`;
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawPart(g, id, size / 2, size / 2, size * 0.42);
    return c;
  }

  // ------------------------------------------------------------ skin / pilot grid
  function skinGrid(kind: SkinKind) {
    const s = game.s;
    const rows = kind === 'ship'
      ? SHIP_SKINS.filter((k) => !HIDDEN_SKINS.has(k.id)).map((k) => ({ id: k.id, name: k.name, rarity: k.rarity, price: k.price, damage: k.damage, rate: k.rate, method: k.method, credits: 0, about: '' }))
      : kind === 'drone'
        ? DRONE_SKINS.filter((k) => !HIDDEN_SKINS.has(k.id)).map((k) => ({ id: k.id, name: k.name, rarity: k.rarity, price: k.price, damage: k.damage, rate: k.rate, method: k.method, credits: 0, about: '' }))
        : PILOTS.map((p) => ({ id: p.id, name: p.name, rarity: p.rarity, price: p.price, damage: 0, rate: 0, method: 'single' as const, credits: p.credits, about: p.about }));
    const current = kind === 'ship' ? s.shipSkin : kind === 'pilot' ? s.pilot : s.droneSkin;
    const grid = el('div', { cls: kind === 'pilot' ? 'skin-grid pilots' : 'skin-grid' });
    for (const r of rows) {
      const owned = s.owned[kind].includes(r.id);
      const on = current === r.id;
      const card = el('div', { cls: 'skin' + (on ? ' on' : '') });
      tint(card, r.rarity);
      // each bonus on its own line, in a box that sizes it to the card; one with more than a
      // word after its number ("fire rate") is marked long
      const luck = kind === 'pilot' ? pilotLuck(r as { rarity: Rarity; luck?: number }) : 0;
      const perks = kind === 'pilot'
        ? (r.credits || luck ? [r.credits ? `+${r.credits}% coins` : 'No coin bonus', luck ? `+${luck}% luck` : 'No luck bonus'] : [])
        : [r.damage && `+${r.damage}% damage`, r.rate && `+${r.rate}% fire rate`].filter((x): x is string => !!x);
      if (!perks.length) perks.push('No bonus');
      const spoken = kind === 'pilot'
        ? `${r.credits || luck ? `${r.credits ? `plus ${r.credits} percent coins` : 'no coin bonus'}, ${luck ? `plus ${luck} percent luck` : 'no luck bonus'}` : 'no bonus'}. ${r.about}`
        : [r.damage && `plus ${r.damage} percent damage`, r.rate && `plus ${r.rate} percent fire rate`].filter(Boolean).join(', ') || 'no bonus';
      const preview = kind === 'ship' ? shipArt(r.id) : kind === 'drone' ? droneArt(r.id) : pilotArt(r.id);
      card.append(cq(rarityTag(r.rarity)), preview, el('b', {}, r.name), el('span', { cls: 'buff' }, ...perks.map((t) => cq(/^\+/.test(t) ? effectLine(t, true, 'fx-chip') : el('span', {}, t)))));
      let methodText = '';
      if (r.method !== 'single') {
        const fm = FIRE_METHODS[r.method];
        methodText = `${fm.name}, ${fm.total} times damage`;
        const m = el('span', { cls: 'method' }, `${fm.name} · x${fm.total}`);
        m.style.background = RARITY[fm.rarity].deep;
        card.append(cq(m));
      } else card.append(cq(blank('method')));
      // drone skins stay locked until you have a drone to wear them
      const locked = kind === 'drone' && s.drones === 0 && !owned;
      const afford = owned || (!locked && game.canAfford(r.price));
      const btn = el('button', { type: 'button', cls: 'mini' + (owned || !afford ? '' : ' buy') });
      btn.dataset.fk = `skin-${kind}-${r.id}`;
      // a price you can't pay yet is dimmed, like Equipped
      if (!afford) btn.setAttribute('aria-disabled', 'true');
      if (on) {
        btn.textContent = 'Equipped';
        btn.setAttribute('aria-disabled', 'true');
      } else if (owned) btn.textContent = 'Equip';
      else if (armed === `skin:${kind}:${r.id}`) {
        btn.textContent = 'Tap to Confirm';
        btn.classList.add('confirming');
      } else btn.innerHTML = `<svg aria-hidden="true"><use href="${r.price.crystals ? '#i-crystal' : '#i-coin'}"/></svg>${priceText(r.price)}`;
      const who = kind === 'drone' ? ' for all drones' : '';
      btn.setAttribute('aria-label', `${r.name}${who}, ${RARITY[r.rarity].name}: ${spoken}${methodText ? `, ${methodText}` : ''}. ${on ? 'Equipped.' : owned ? 'Owned. Equip.' : armed === `skin:${kind}:${r.id}` ? `Tap again to confirm: buy for ${priceText(r.price, true)}.` : `Buy for ${priceText(r.price, true)}.${game.canAfford(r.price) ? '' : ' Not enough.'}`}`);
      if (locked) {
        btn.innerHTML = `<svg aria-hidden="true"><use href="#i-lock"/></svg>${priceText(r.price)}`;
        btn.setAttribute('aria-label', `${r.name}, ${RARITY[r.rarity].name}. Locked: unlock a drone first.`);
      }
      // given for breaking the final giant, never sold
      const reward = !owned && !!r.price.finish;
      if (reward && !locked) {
        btn.classList.add('reward-lock');
        btn.innerHTML = `<svg aria-hidden="true"><use href="#i-lock"/></svg>${priceText(r.price)}`;
        btn.setAttribute('aria-label', `${r.name}${who}, ${RARITY[r.rarity].name}: ${spoken}${methodText ? `, ${methodText}` : ''}. Locked: a reward for breaking the giant in sector ${BALANCE.finalSector}.`);
      }
      btn.onclick = () => {
        if (on) return;
        if (locked) {
          d.sound.no();
          d.speak('Unlock a drone first. The drone slots are above.');
          return;
        }
        if (reward) {
          d.sound.no();
          d.speak(`${r.name} is a reward for breaking the giant in sector ${BALANCE.finalSector}.`);
          return;
        }
        if (!afford) {
          d.sound.no();
          const short = r.price.crystals ? `${sayMoney(r.price.crystals - s.crystals)} more Eon Crystals` : `${sayMoney((r.price.credits ?? 0) - s.credits)} more coins`;
          d.speak(`You need ${short} for ${r.name}.`);
          d.toast(r.price.crystals ? `Need ${money(r.price.crystals - s.crystals)} More Eon Crystals` : `Need ${money((r.price.credits ?? 0) - s.credits)} More Coins`);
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
      card.append(cq(btn, owned && kind !== 'pilot' ? 'tall' : ''));
      // ships and drones can also be crafted from parts
      if (!owned && kind !== 'pilot' && !reward) {
        const rec = game.skinRecipe(kind, r.rarity);
        const n = game.parts(rec.id);
        const cb = el('button', { type: 'button', cls: 'mini craft-btn' + (n >= rec.n ? ' hot' : '') }, partIcon(rec.id, 20), `${n}/${rec.n}`);
        cb.dataset.fk = `craft-${kind}-${r.id}`;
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
        card.append(cq(cb));
      } else if (kind !== 'pilot' && !owned) card.append(cq(blank('mini')));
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
    box.append(el('span', { cls: 'fleet-label' }, 'Total Damage'), el('b', { cls: 'fleet-total' }, `${fmt(f.total)}/s`), rows);
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', `Total fleet damage: ${say(f.total)} a second. ${f.parts.map((p) => `${name(p.index)} ${say(p.dps)}`).join(', ')}.`);
    return box;
  }

  // Every buff and debuff in force right now, shown in the ship's or drone's own section: first those on ship `i` alone (its skin and its
  // weapon's own effects), then the fleet's, added up across every ship (weapon fleet perks,
  // boosts, journey stars, pilot and region). Built from the same numbers the game uses.
  function effectsPanel(i: number) {
    // text, whether it helps, and for an effect that comes from several places, each one's share
    type Line = [string, boolean, Line[]?];
    const pc = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;
    const signed = (m: number, what: string): Line => [`${m >= 1 ? '+' : '−'}${pc(m - 1)} ${what}`, m >= 1];
    // The same kind of effect from several places (damage from a skin and a weapon, coins from
    // weapons, a pilot and a region) shows as one line with the total, the shares added together,
    // and its shares listed under it. `alone` is the wording when it turns out to be the only one.
    type Pool = Map<string, { m: number; src: string; alone: string }[]>;
    const share = (list: Line[], pool: Pool, kind: string, m: number, src: string, alone = `${kind} (${src})`) => {
      const had = pool.get(kind);
      if (had) had.push({ m, src, alone });
      else {
        pool.set(kind, [{ m, src, alone }]);
        // holds the kind's place in the list until every share is in
        list.push([`\0${kind}`, true]);
      }
    };
    const settle = (list: Line[], pool: Pool): Line[] => list.map((l) => {
      if (!l[0].startsWith('\0')) return l;
      const kind = l[0].slice(1);
      const parts = pool.get(kind)!;
      if (parts.length === 1) return signed(parts[0].m, parts[0].alone);
      const total = parts.reduce((a, q) => a + q.m - 1, 1);
      return [signed(total, kind)[0], total >= 1, parts.map((q) => signed(q.m, `from ${q.src}`))];
    });
    const mine: Line[] = [];
    const minePool: Pool = new Map();
    const fleetPool: Pool = new Map();
    const skin = i === 0 ? game.shipSkinDef() : game.droneSkinDef();
    if (skin.damage) share(mine, minePool, 'damage', 1 + skin.damage / 100, skin.name);
    if (skin.rate) share(mine, minePool, 'fire rate', 1 + skin.rate / 100, skin.name);
    const w = game.s.slots[i];
    if (w !== null) {
      const fx = wDef(w).fx;
      const from = ` (${wDef(w).name})`;
      if (fx.dmg) share(mine, minePool, 'damage', fx.dmg, wDef(w).name);
      if (fx.rate) share(mine, minePool, 'fire rate', fx.rate, wDef(w).name);
      if (fx.boss) mine.push(signed(fx.boss, 'damage to giants' + from));
      if (fx.normal) mine.push(signed(fx.normal, 'damage to other asteroids' + from));
      if (fx.rare) mine.push(signed(fx.rare, 'damage to giants and Rare and better asteroids' + from));
      if (fx.common) mine.push(signed(fx.common, 'damage to Common asteroids' + from));
      if (fx.weak) mine.push([fx.weak >= 1 ? `${fx.weak}x weak-spot bonus${from}` : `Weaker weak-spot bonus${from}`, fx.weak >= 1]);
      if (fx.crit) mine.push([`${pc(fx.crit[0])} chance of ${fx.crit[1]}x damage${from}`, true]);
      if (fx.tap) mine.push(i === 0 ? signed(fx.tap, 'damage on taps' + from) : [`Tap bonus${from}: only works on your ship`, false]);
      if (fx.finisher) mine.push([`Finisher: ${FINISHER.mult}x damage below ${pc(FINISHER.below)} health${from}`, true]);
      if (fx.surge) mine.push([`Singularity Surge: up to +${pc(SURGE.max)} damage against giants${from}`, true]);
      if (fx.spark) mine.push([`Time Spark: a chance of +${SPARK.seconds} seconds against giants${from}`, true]);
    }
    const fleet: Line[] = [];
    const pk = game.perks();
    if (pk.credits !== 1) share(fleet, fleetPool, 'coins', pk.credits, 'weapons', 'coins per break from weapons');
    if (pk.parts !== 1) fleet.push([`${pk.parts}x part drops`, true]);
    if (pk.partUp) fleet.push([`${pc(pk.partUp)} chance a part comes one rarity better`, true]);
    if (pk.bossTime) fleet.push([`+${pk.bossTime} seconds against giants`, true]);
    if (pk.offline !== 1) fleet.push(signed(pk.offline, 'offline earnings'));
    if (pk.overkill) fleet.push([`Soulrock: leftover damage carries over, paying up to +${pc(NOVA.cap * pk.overkill)} coins (Nova Cannon)`, true]);
    if (pk.lode !== 1) fleet.push([`Rare and better asteroids ${pc(pk.lode - 1)} more often`, true]);
    if (pk.comets !== 1) fleet.push([`Crystal comets ${pk.comets}x as often`, true]);
    if (pk.lock) fleet.push([`Giant weak spot holds still ${1 + pk.lock * LOCK.per}x as long`, true]);
    const boosts: [BoostKind, string][] = [['damage', 'damage'], ['rate', 'fire rate'], ['credits', 'coins']];
    for (const [k, what] of boosts) {
      const b = game.boost(k);
      if (b !== 1) fleet.push(signed(b, `${what} (boost)`));
    }
    const stars = game.starMult();
    if (stars !== 1) fleet.push(signed(stars, 'damage and coins (journey stars)'));
    const pilot = game.pilotDef();
    if (pilot.credits) share(fleet, fleetPool, 'coins', 1 + pilot.credits / 100, pilot.name);
    const luck = game.partLuck();
    if (luck) fleet.push([`+${Math.round(luck)}% parts luck (pilot and region)`, true]);
    const region = regionCredits(game.s.region);
    if (region) share(fleet, fleetPool, 'coins', 1 + region, REGIONS[game.s.region]?.name ?? 'the region');

    const list = (title: string, lines: Line[], empty: string) => {
      const ul = el('ul', { cls: 'fx-list' });
      if (!lines.length) ul.append(el('li', { cls: 'fx-none' }, empty));
      for (const [text, good, parts] of numbersFirst(lines, (l) => l[0])) {
        const words = effectWords(text);
        const li = el('li', { cls: (good ? 'fx-up' : 'fx-down') + (words.classList.contains('fx-named') ? ' named' : '') }, effectBadge(text, good));
        if (parts) {
          // one line for the total; its arrow button drops the shares down under it
          const key = `${i}|${title}|${text.replace(/^\S+ /, '')}`;
          const sub = el('ul', { cls: 'fx-parts' }, ...parts.map(([t, g]) => el('li', { cls: g ? 'fx-up' : 'fx-down' }, effectWords(t))));
          const arrow = el('span', { cls: 'fx-chev' });
          arrow.setAttribute('aria-hidden', 'true');
          arrow.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
          const more = el('button', { cls: 'fx-more' }, words, arrow) as HTMLButtonElement;
          more.type = 'button';
          const set = (open: boolean) => {
            sub.hidden = !open;
            more.setAttribute('aria-expanded', String(open));
            more.classList.toggle('open', open);
            li.classList.toggle('open', open);
          };
          set(fxOpen.has(key));
          more.addEventListener('click', () => {
            if (!fxOpen.delete(key)) fxOpen.add(key);
            set(fxOpen.has(key));
          });
          li.append(el('div', { cls: 'fx-col' }, more, sub));
        } else li.append(words);
        // a weapon's effect carries that weapon's rarity colour, for a named ability's tag
        const from = WEAPON_TYPES.find((w) => text.endsWith(`(${w.name})`));
        if (from) tint(li, from.rarity);
        ul.append(li);
      }
      return el('div', { cls: 'fx-group' }, el('h4', {}, title), ul);
    };
    const who = i === 0 ? 'This Ship' : `${game.droneName(i)} Only`;
    return el('div', { cls: 'fx-card' },
      el('h4', { cls: 'fx-title' }, 'Active Effects'),
      el('p', { cls: 'hint' }, 'Everything changing your numbers right now. Fleet effects add up across your ship and drones.'),
      list(who, settle(mine, minePool), w === null ? 'No weapon equipped' : 'No changes'),
      list('Whole Fleet', settle(fleet, fleetPool), 'None running'));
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
      el('dt', {}, 'Fire Rate'), el('dd', {}, `${game.shipRate().toFixed(2).replace(/\.?0+$/, '')}/s`),
      el('dt', {}, 'Fire Mode'), el('dd', {}, fm.name));
    hero.append(shipArt(skin.id, 0.9), el('div', { cls: 'h-hero-text' }, rarityTag(skin.rarity), el('h3', {}, skin.name), stats));
    hero.setAttribute('aria-hidden', 'true');
    // the ship card is a button that drops the other ships down beneath it, like the weapon below
    hero.append(chevron(shipsOpen));
    const btn = el('button', { type: 'button', cls: 'wslot-btn ship-btn' }, hero);
    btn.dataset.fk = 'card-ships';
    btn.setAttribute('aria-expanded', String(shipsOpen));
    btn.setAttribute('aria-label', `Your ship: ${skin.name}. ${say(game.shipVolley())} damage a shot, ${game.shipRate().toFixed(2).replace(/\.?0+$/, '')} shots a second, ${fm.name}. Ships.`);
    btn.onclick = () => {
      shipsOpen = !shipsOpen;
      render();
      (body.querySelector('.ship-btn') as HTMLElement)?.focus();
    };
    const ships = shipsOpen ? [el('p', { cls: 'hint' }, 'Ships boost damage and fire rate. The best ones change how you fire.'), skinGrid('ship')] : [];
    return [
      // what a card drops open sits right under it; the effects come after
      section('Ship', drop(shipsOpen, btn, ...ships), effectsPanel(0)),
      section('Weapon', ...weaponPanel(0, 'ship')),
      section('Supplies', ...supplies()),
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
    const saveBtn = el('button', { type: 'button', cls: 'mini buy' }, 'Save Name');
    saveBtn.dataset.fk = 'save-name';
    const apply = () => {
      const r = game.renameDrone(i, input.value);
      if ('refused' in r) {
        const msg = r.refused === 'rude' ? 'That name isn\'t allowed. Try another.' : 'Use up to 16 letters, digits or spaces.';
        d.sound.no();
        d.speak(msg);
        d.toast(msg);
        return;
      }
      d.sound.ok();
      d.log('drone-renamed', { drone: i });
      d.save();
      d.speak(`Drone ${i} is now called ${r.name}.`);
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
    // The fleet as a scene: the ship in the middle and a spot for each drone either side, empty
    // and faded until bought. Bought drones are buttons that pick which one is shown below.
    const map = el('div', { cls: 'fleet-map' });
    map.setAttribute('role', 'group');
    map.setAttribute('aria-label', 'Your fleet');
    const ship = el('div', { cls: 'fm-ship' }, shipArt(s.shipSkin, 0.9));
    const actions = el('div', { cls: 'fm-actions' });
    map.append(el('p', { cls: 'fm-title' }, s.drones < 2 ? 'Grow Your Fleet' : 'Your Fleet'));
    const spots: HTMLElement[] = [];
    for (let i = 1; i <= 2; i++) {
      const unlocked = i <= s.drones;
      const tag = el('span', { cls: 'fm-tag' }, game.droneName(i));
      if (unlocked) {
        const spot = el('button', { type: 'button', cls: 'fm-spot' + (droneSlot === i ? ' on' : '') }, tag, droneArt(s.droneSkin, 0.8));
        spot.dataset.fk = `dslot-${i}`;
        const w = s.slots[i];
        const mine = game.fleetDamage().parts.find((p) => p.index === i)?.dps ?? 0;
        const info = el('span', { cls: 'fm-info' });
        const wt = el('span', { cls: 'dslot-w' }, w !== null ? weaponName(w) : 'No weapon');
        if (w !== null) wt.style.background = RARITY[weaponRarity(w)].deep;
        info.append(wt, el('span', { cls: 'dslot-dmg' }, w !== null ? `+${fmt(mine)} dmg/s` : 'Equip a weapon'));
        info.setAttribute('aria-hidden', 'true');
        spot.setAttribute('aria-pressed', String(droneSlot === i));
        spot.setAttribute('aria-label', `${game.droneName(i)}: ${w !== null ? `${weaponName(w)}, adds ${say(mine)} damage a second` : 'no weapon, so it deals no damage yet'}. Select to equip weapons on it.`);
        const pick = () => {
          droneSlot = i;
          render();
        };
        spot.onclick = pick;
        info.onclick = pick;
        spots.push(spot);
        actions.append(info);
        continue;
      }
      const next = i === s.drones + 1;
      const art = droneArt(s.droneSkin, 0.8);
      spots.push(el('div', { cls: 'fm-spot empty' + (next ? '' : ' far') }, tag, art));
      const cost = next ? game.nextDroneCost() : null;
      if (cost) {
        const btn = el('button', { type: 'button', cls: 'fm-unlock' + (s.credits < cost ? ' short' : '') });
        btn.dataset.fk = `dslot-${i}`;
        btn.innerHTML = `Unlock <span class="fm-price"><svg aria-hidden="true"><use href="#i-coin"/></svg>${money(cost)}</span>`;
        btn.setAttribute('aria-label', `${game.droneName(i)}, empty. A drone is like another ship flying beside yours, with its own weapons to build, upgrade and equip. Unlock for ${sayMoney(cost)} coins.${s.credits < cost ? ' Not enough coins.' : ''}`);
        btn.onclick = () => {
          if (s.credits < cost) {
            d.sound.no();
            d.speak(`You need ${sayMoney(cost - s.credits)} more coins to unlock ${game.droneName(i)}.`);
            return;
          }
          if (game.unlockDrone()) {
            d.log('drone-unlocked', { drones: s.drones });
            d.sound.ok();
            d.speak(`${game.droneName(i)} unlocked. It flies beside your ship. You can rename it here.`);
            d.toast(`${game.droneName(i)} joined the fleet!`);
            droneSlot = i;
            d.save();
          } else {
            d.sound.no();
            d.speak(`You need ${sayMoney(cost - s.credits)} more coins.`);
          }
          render();
        };
        actions.append(btn);
      } else {
        const lock = el('span', { cls: 'fm-unlock locked' });
        lock.innerHTML = '<svg aria-hidden="true"><use href="#i-lock"/></svg>Locked';
        lock.setAttribute('role', 'note');
        lock.setAttribute('aria-label', `${game.droneName(i)}, locked. Unlock ${game.droneName(i - 1)} first.`);
        actions.append(lock);
      }
    }
    map.append(spots[0], ship, spots[1], actions);
    // the fleet total only means something once a drone is firing beside the ship
    if (game.fleetDamage().parts.length > 1) out.push(fleetPanel());
    // a row for each drone not bought yet, saying what it adds; its button sits in the scene above
    const rows = el('ul', { cls: 'fm-rows' });
    rows.setAttribute('aria-label', 'Drones to unlock');
    for (let i = s.drones + 1; i <= 2; i++) {
      const first = i === s.drones + 1;
      const text = i === 1
        ? 'Another ship that flies and fires beside yours, with its own weapons to build, upgrade and equip.'
        : first ? 'A second wingman, built your way too.' : 'A second wingman, built your way too. Unlock Drone 1 first.';
      rows.append(el('li', { cls: 'fm-row' + (first ? '' : ' far') }, droneArt(s.droneSkin, 0.8), el('div', {}, el('b', {}, game.droneName(i)), el('p', {}, text))));
    }
    const about = s.drones < 2 ? [rows] : [];
    out.push(section('Drones', map, ...about));
    if (s.drones > 0) {
      if (droneSlot > s.drones) droneSlot = 1;
      const skins = droneSkinsOpen ? [el('p', { cls: 'hint' }, 'One skin for all your drones, including any you unlock later.'), skinGrid('drone')] : [];
      out.push(section(game.droneName(droneSlot), drop(droneSkinsOpen, droneHero(droneSlot), ...skins), effectsPanel(droneSlot), renameRow(droneSlot)));
      out.push(section('Weapon', ...weaponPanel(droneSlot, game.droneName(droneSlot))));
      out.push(section('Supplies', ...supplies()));
    }
    return out;
  }

  // The selected drone as a big card, laid out like the ship's: its skin, damage, fire rate and
  // fire method. Tapping it drops the drone skins down beneath it.
  function droneHero(i: number) {
    const s = game.s;
    const skin = DRONE_SKINS.find((k) => k.id === s.droneSkin) ?? DRONE_SKINS[0];
    const sh = game.shooters().find((x) => x.index === i);
    const fm = FIRE_METHODS[skin.method];
    const hero = el('div', { cls: 'h-hero' });
    tint(hero, skin.rarity);
    const rate = sh ? `${sh.rate.toFixed(2).replace(/\.?0+$/, '')}/s` : '';
    const stats = sh
      ? el('dl', { cls: 'h-stats' },
          el('dt', {}, 'Damage'), el('dd', {}, fmt(sh.boltDamage * Math.max(1, sh.bolts))),
          el('dt', {}, 'Fire Rate'), el('dd', {}, rate),
          el('dt', {}, 'Fire Mode'), el('dd', {}, fm.name))
      : el('dl', { cls: 'h-stats' }, el('dt', {}, 'Damage'), el('dd', {}, 'No weapon yet'), el('dt', {}, 'Fire Mode'), el('dd', {}, fm.name));
    hero.append(droneArt(skin.id, 0.9), el('div', { cls: 'h-hero-text' }, rarityTag(skin.rarity), el('h3', {}, skin.name), stats));
    hero.setAttribute('aria-hidden', 'true');
    hero.append(chevron(droneSkinsOpen));
    const btn = el('button', { type: 'button', cls: 'wslot-btn ship-btn' }, hero);
    btn.dataset.fk = 'card-drone-skins';
    btn.setAttribute('aria-expanded', String(droneSkinsOpen));
    btn.setAttribute('aria-label', `${game.droneName(i)}: ${skin.name}. ${sh ? `${say(sh.boltDamage * Math.max(1, sh.bolts))} damage a shot, ${sh.rate.toFixed(2).replace(/\.?0+$/, '')} shots a second` : 'no weapon yet'}, ${fm.name}. Drone skins.`);
    btn.onclick = () => {
      droneSkinsOpen = !droneSkinsOpen;
      render();
      (body.querySelector('.ship-btn') as HTMLElement)?.focus();
    };
    return btn;
  }

  function pilotTab() {
    const s = game.s;
    const p = PILOTS.find((x) => x.id === s.pilot) ?? PILOTS[0];
    const hero = el('div', { cls: 'h-hero' });
    tint(hero, p.rarity);
    hero.append(pilotArt(p.id, 110), el('div', { cls: 'h-hero-text' }, rarityTag(p.rarity), el('h3', {}, p.name),
      ...(p.credits || pilotLuck(p) ? [el('p', {}, p.credits ? effectLine(`+${p.credits}% coins`, true, 'fx-chip') : 'No coin bonus'), el('p', { cls: 'luck' }, pilotLuck(p) ? effectLine(`+${pilotLuck(p)}% luck`, true, 'fx-chip') : 'No luck bonus')] : [el('p', {}, 'No bonus')]), el('small', {}, p.about)));
    hero.setAttribute('role', 'group');
    hero.setAttribute('aria-label', `Your pilot: ${p.name}, ${p.about}. ${p.credits ? `Plus ${p.credits} percent coins.` : 'No coin bonus.'} ${pilotLuck(p) ? `Plus ${pilotLuck(p)} percent luck.` : 'No luck bonus.'}`);
    return [hero, section('Pilots', facts([
      { icon: 'i-coin', tone: 'gold', title: 'Coins', text: 'Earn more from every rock' },
      { icon: 'i-clover', tone: 'green', title: 'Luck', text: 'More parts, and rarer ones' },
      { icon: 'i-colony', tone: 'blue', title: 'Colony', text: 'The rest live there' },
    ], { label: 'What pilots do' }), skinGrid('pilot'))];
  }

  function render() {
    const keepScroll = body.scrollTop;
    // a control that was focused comes back focused after the rebuild
    const fk = (document.activeElement as HTMLElement | null)?.dataset?.fk;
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
    if (fk) (body.querySelector(`[data-fk="${fk}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  dlg.querySelector('.sheet-close')!.addEventListener('click', () => closePopup(dlg));
  dlg.addEventListener('close', () => {
    for (const list of pool.values()) for (const c of list) if (!c.isConnected) c.width = c.height = 0;
    pool.clear();
  });

  return {
    openHangar: (which: Tab = 'ship') => {
      tab = which;
      render();
      body.scrollTop = 0;
      dlg.showModal();
    },
    // a rebuild waits for a press on one of its buttons to end, so the tap still counts
    refresh: () => {
      if (dlg.open) whenReleased(dlg, () => { if (dlg.open) render(); });
    },
  };
}
