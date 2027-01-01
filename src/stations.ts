// The station screens in the colony: Greenhouse, Supply Depot (trading post and rewards),
// Cantina (residents and kitchen) and Regions (regions of space, opened from the side menu). Each is a sheet like the Hangar. Screens
// rebuild only when something changes state; countdowns tick in place so a screen reader's
// focus is never thrown around.
import type { ToastPart } from './toastPart';
import { onPage } from './canvasCache';
import { BOOSTS, VILLAGERS, COLONY, CROPS, DAILY, GREENHOUSE, HOMESTEAD, MEALS, PARTS, PILOTS, RARITY, REGIONS, regionCredits, regionHasComets, regionLuck, regionUnlockSector, type BoostKind, type DailyReward, type Rarity } from './balance';
import { effectLine } from './effectText';
import { drawPart, partName } from './partArt';
import { drawCropIcon, drawPlot, MOVING_CROPS } from './cropArt';
import { money, sayMoney } from './format';
import type { Game } from './game';
import { Homestead, crop } from './homestead';
import { makePilotPortrait } from './art';
import { closePopup } from './popups';
import { facts } from './facts';
import { regionPreview } from './regionArt';

// A chunky five-pointed star for the friendship rows.
import { pressedIn, whenReleased } from './press';
import type { Command } from './command';
const STAR_PATH = 'M12 1.8l3.1 6.4 7 1-5.1 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7L1.9 9.2l7-1z';

export type Station = 'greenhouse' | 'depot' | 'cantina' | 'docks';

export interface StationDeps {
  game: Game;
  home: Homestead;
  speak: (text: string) => void;
  toast: (text: ToastPart | ToastPart[]) => void;
  // True when the player has asked for reduced motion; moving crop art then holds still.
  calm: () => boolean;
  sound: { ok: () => void; no: () => void; claim: () => void; crate: () => void };
  save: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
  // Called after anything that changes credits, crystals or the colony.
  changed: () => void;
  // Called after the player picks a new region in Regions.
  travelled: (region: number) => void;
  // The Command Center, once it stands where the depot was: its menu sections join the depot's.
  command: () => Command | null;
}

// What each boost is drawn as: the coin, fire rate and damage symbols used across the game.
const BOOST_ICON: Record<BoostKind, string> = { credits: 'i-coin', rate: 'i-rate', damage: 'i-bolt' };

// A daily supplies reward's icon, `size` pixels across: a coin, a crystal, a part, a crop, or its
// boost's symbol. A coin boost's coin carries an "x2" tag, which tells it from a gift of coins.
export function dayIcon(game: Game, r: DailyReward, size = 26): HTMLSpanElement {
  const v = game.dailyValue(r);
  const ic = document.createElement('span');
  ic.className = 'day-icon';
  ic.setAttribute('aria-hidden', 'true');
  if (v.part || v.crop) {
    const c = onPage(document.createElement('canvas'));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = c.height = size * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    if (v.part) drawPart(g, v.part, size / 2, size / 2, size * 0.385);
    else drawCropIcon(g, v.crop!, size / 2, size / 2 + size / 26, size * 0.385);
    ic.append(c);
  } else ic.innerHTML = `<svg><use href="#${v.crystals ? 'i-crystal' : v.credits ? 'i-coin' : r.kind === 'boost' ? BOOST_ICON[r.boost] : 'i-bolt'}"/></svg>`;
  if (r.kind === 'boost' && r.boost === 'credits') ic.classList.add('x2');
  return ic;
}

// One day of the daily supplies calendar: its number, an icon and what it gives.
export function dayCell(game: Game, r: DailyReward, k: number, cls: string): HTMLLIElement {
  const t = dailyText(game, r);
  const v = game.dailyValue(r);
  const li = document.createElement('li');
  li.className = `day ${cls} k-${r.kind}`;
  const b = document.createElement('b');
  b.textContent = `Day ${k + 1}`;
  const what = document.createElement('span');
  what.className = 'day-what';
  if (t.coin) what.append(...withCoin(t.short));
  else what.textContent = v.credits || v.crystals ? t.short : v.part ? `${v.n} ${partName(v.part, v.n)}` : v.crop ? `${v.n} ${plural(v.crop, v.n!)}` : t.short;
  li.append(b, dayIcon(game, r), what);
  li.setAttribute('aria-label', `Day ${k + 1}, ${t.spoken}${cls === 'done' ? ', claimed' : cls === 'today' ? ', today' : ''}`);
  return li;
}

// One day on the Daily Supplies box's track: a round dot over the day's number. The dot holds
// the reward's icon, or a tick once claimed, and a part's dot is filled in its rarity's colour.
export function dayDot(game: Game, r: DailyReward, k: number, cls: string): HTMLLIElement {
  const t = dailyText(game, r);
  const v = game.dailyValue(r);
  const li = document.createElement('li');
  li.className = `dot-day ${cls} k-${r.kind}`;
  li.style.setProperty('--i', String(k));
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.setAttribute('aria-hidden', 'true');
  if (cls === 'done') dot.innerHTML = '<svg class="dot-tick" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  else {
    if (v.part) dot.style.setProperty('--rar', RARITY[v.part].color);
    dot.append(dayIcon(game, r, 22));
  }
  const n = document.createElement('small');
  n.setAttribute('aria-hidden', 'true');
  n.textContent = cls === 'today' ? 'Today' : String(k + 1);
  li.append(dot, n);
  li.setAttribute('aria-label', `Day ${k + 1}, ${t.spoken}${cls === 'done' ? ', claimed' : cls === 'today' ? ', today' : ''}`);
  return li;
}

// What a daily supplies reward gives, for the screen and for screen readers. A credit amount
// is shown as the number with a coin after it (`coin` is set and `short` is just the number).
export function dailyText(game: Game, r: DailyReward): { short: string; spoken: string; coin?: boolean } {
  const v = game.dailyValue(r);
  if (v.credits) return { short: money(v.credits), spoken: `${sayMoney(v.credits)} coins`, coin: true };
  if (v.crystals) return { short: `${v.crystals} Eon Crystals`, spoken: `${v.crystals} Eon Crystals` };
  if (v.part) return { short: `${v.n} ${partName(v.part, v.n)}`, spoken: `${v.n} ${partName(v.part, v.n)}` };
  if (v.crop) return { short: `${v.n} ${plural(v.crop, v.n!)}`, spoken: `${v.n} ${plural(v.crop, v.n!)}` };
  if (r.kind === 'boost') return { short: `${r.boost === 'credits' ? '2x Coins' : `+${Math.round(BOOSTS[r.boost].bonus * 100)}% ${BOOSTS[r.boost].name}`} (${r.minutes}m)`, spoken: `${BOOSTS[r.boost].label} for ${r.minutes} minutes` };
  return { short: '', spoken: '' };
}

// Picture sizes in the colony's buildings: faces on the Depot and Cantina cards, region pictures
// in Regions. main.ts paints them ahead of time at these sizes.
export const PIC = { face: 56, region: { w: 96, h: 60 } };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  for (const k of kids) e.append(k);
  return e;
}

function wait(ms: number) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return {
    short: h ? (mm ? `${h}h ${String(mm).padStart(2, '0')}m` : `${h}h`) : `${mm}m`,
    spoken: h ? `${h} hour${h === 1 ? '' : 's'}${mm ? ` ${mm} minute${mm === 1 ? '' : 's'}` : ''}` : `${mm} minute${mm === 1 ? '' : 's'}`,
  };
}

const plural = (id: string, n: number) => (n === 1 ? crop(id).name : crop(id).plural);
const coin = () => el('span', { cls: 'icon-coin', innerHTML: '<svg aria-hidden="true"><use href="#i-coin"/></svg>' });

// A small coin sized to the text around it.
export function coinMark(): HTMLSpanElement {
  const c = document.createElement('span');
  c.className = 'coin-mark';
  c.innerHTML = '<svg aria-hidden="true"><use href="#i-coin"/></svg>';
  return c;
}

// An amount of credits: the number followed by a coin, kept together on one line.
export function withCoin(amount: string): Node[] {
  const w = document.createElement('span');
  w.className = 'with-coin';
  w.append(amount, coinMark());
  return [w];
}
const gem = () => el('span', { cls: 'icon-coin', innerHTML: '<svg aria-hidden="true"><use href="#i-crystal"/></svg>' });
const clock = () => el('span', { cls: 'icon-coin', innerHTML: '<svg aria-hidden="true"><use href="#i-clock"/></svg>' });

export function initStations(d: StationDeps) {
  // Canvases showing a crop that moves (MOVING_CROPS), redrawn each frame while they're on
  // screen. The loop stops once none are left in the page.
  const moving = new Map<HTMLCanvasElement, (t: number) => void>();
  let ticking = false;
  const frame = (ms: number) => {
    for (const [c, draw] of moving) {
      if (!c.isConnected) moving.delete(c);
      else if (c.offsetParent) draw(ms / 1000);
    }
    ticking = moving.size > 0 && !d.calm();
    if (ticking) requestAnimationFrame(frame);
  };
  function animate(c: HTMLCanvasElement, draw: (t: number) => void) {
    draw(0);
    if (d.calm()) return;
    moving.set(c, draw);
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(frame);
    }
  }
  const { game, home } = d;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sheets: Record<Station, HTMLDialogElement> = {
    greenhouse: document.getElementById('greenhouse') as HTMLDialogElement,
    depot: document.getElementById('depot') as HTMLDialogElement,
    cantina: document.getElementById('cantina') as HTMLDialogElement,
    docks: document.getElementById('docks') as HTMLDialogElement,
  };
  // A purchase waiting for its confirming second tap (see confirmSpend).
  let armed: string | null = null;
  let armTimer = 0;
  // Crystal spends take a second tap when "Confirm before spending Eon Crystals" is on.
  // Returns true when the action should go ahead.
  function confirmSpend(key: string, crystals: number, what: string): boolean {
    if (!crystals || !game.s.settings.confirmCrystals || game.s.crystals < crystals || armed === key) {
      armed = null;
      return true;
    }
    armed = key;
    clearTimeout(armTimer);
    armTimer = window.setTimeout(() => {
      armed = null;
      render(true);
    }, 4000);
    d.speak(`Tap again to spend ${sayMoney(crystals)} Eon Crystals on ${what}.`);
    render(true);
    return false;
  }
  let open: Station | null = null;
  let sig = '';
  // Countdown texts updated every second without a rebuild.
  let timers: { node: HTMLElement; text: () => string; label?: HTMLElement; spoken?: () => string }[] = [];

  const shut = closePopup;

  for (const [k, dlg] of Object.entries(sheets) as [Station, HTMLDialogElement][]) {
    dlg.querySelector('.sheet-close')!.addEventListener('click', () => shut(dlg));
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      shut(dlg);
    });
    dlg.addEventListener('close', () => {
      // a menu closed and opened again in one go hears of the closing once it is already back up
      if (open === k && !dlg.open) open = null;
    });
  }

  function icon(id: string, size = 40) {
    const c = onPage(el('canvas', { cls: 'crop-icon' }));
    c.width = c.height = size * dpr;
    c.style.width = c.style.height = `${size}px`;
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    const draw = (t: number) => {
      g.clearRect(0, 0, size, size);
      drawCropIcon(g, id, size / 2, size / 2, size * 0.36, t);
    };
    if (MOVING_CROPS.has(id)) animate(c, draw);
    else draw(0);
    return c;
  }

  function button(key: string, text: string | (Node | string)[], label: string, enabled: boolean, onClick: () => void, cls = 'mini buy') {
    const b = el('button', { type: 'button', cls });
    b.dataset.key = key;
    if (typeof text === 'string') b.textContent = text;
    else b.append(...text);
    b.setAttribute('aria-label', label);
    if (!enabled) b.setAttribute('aria-disabled', 'true');
    b.onclick = () => {
      if (b.getAttribute('aria-disabled') === 'true') {
        d.sound.no();
        d.speak(label);
        return;
      }
      onClick();
    };
    return b;
  }

  function after(msg: string, toast?: ToastPart | ToastPart[]) {
    d.sound.ok();
    d.speak(msg);
    if (toast) d.toast(toast);
    d.save();
    d.changed();
    render(true);
  }

  // ---------------------------------------------------------------- greenhouse
  function greenhouse(body: HTMLElement) {
    const now = Date.now();
    const plots = game.s.home.plots;
    body.append(facts([
      { icon: 'i-leaf', tone: 'green', title: 'Plant', text: 'Pick a seed' },
      { icon: 'i-drop', tone: 'blue', title: 'Water', text: 'Grows faster, gives more' },
      { icon: 'i-coin', tone: 'gold', title: 'Harvest', text: 'Sell, cook or trade them' },
    ], { steps: true, label: 'How to grow' }));
    const thirsty = plots.filter((p) => home.phase(p, now) === 'thirsty').length;
    const ready = plots.filter((p) => home.phase(p, now) === 'ready').length;
    body.append(el('div', { cls: 'row-actions bulk-actions' },
      button('water-all', `Water All (${thirsty})`, thirsty ? `Water all ${thirsty} thirsty plants` : 'No plants are thirsty right now.', thirsty > 0, () => {
        let n = 0;
        plots.forEach((_, i) => { if (home.water(i)) n++; });
        after(`Watered ${n} plant${n === 1 ? '' : 's'}.`);
      }),
      button('harvest-all', `Harvest All (${ready})`, ready ? `Harvest all ${ready} ripe plants` : 'Nothing is ripe yet.', ready > 0, () => {
        const got: string[] = [];
        const stamps: string[] = [];
        plots.forEach((_, i) => {
          const r = home.harvest(i);
          if (!r) return;
          got.push(`${r.n} ${plural(r.id, r.n)}`);
          for (const st of r.stamps) stamps.push(stampText(r.id, st));
        });
        if (stamps.length) d.sound.claim();
        after(`Harvested ${got.join(', ')}.${stamps.length ? ' ' + stamps.join(' ') : ''}`, stamps.length ? 'New stamp in your collection book!' : 'Harvested!');
      }, 'mini hot'),
    ));

    const grid = el('div', { cls: 'plots' });
    plots.forEach((p, i) => {
      const ph = home.phase(p, now);
      const card = el('div', { cls: `plot ${ph}` });
      const cv = onPage(el('canvas', { cls: 'plot-art' }));
      cv.width = 88 * dpr;
      cv.height = 84 * dpr;
      cv.setAttribute('aria-hidden', 'true');
      const g = cv.getContext('2d')!;
      g.scale(dpr, dpr);
      const stage = home.progress(p, now);
      const draw = (t: number) => {
        g.clearRect(0, 0, 88, 84);
        drawPlot(g, p.crop, stage, ph === 'thirsty', 44, 78, 64, t);
      };
      if (p.crop && MOVING_CROPS.has(p.crop) && stage >= 1) animate(cv, draw);
      else draw(0);
      const name = p.crop ? crop(p.crop).name : 'Empty Pot';
      const status = el('span', { cls: 'plot-status' });
      const title = el('b', {}, name);
      card.append(cv, title, status);
      card.setAttribute('role', 'group');
      const spoken = () => {
        const left = wait(home.msLeft(p)).spoken;
        if (ph === 'empty') return `Pot ${i + 1}, empty. Pick a seed below to plant it.`;
        if (ph === 'ready') return `Pot ${i + 1}, ${name}, ripe: ${home.yieldOf(p)} to harvest.`;
        if (ph === 'thirsty') return `Pot ${i + 1}, ${name}, thirsty. ${left} left.`;
        return `Pot ${i + 1}, ${name}, growing, ${left} left, will give ${home.yieldOf(p)}.`;
      };
      card.setAttribute('aria-label', spoken());
      const text = () => {
        if (ph === 'empty') return 'Pick a Seed';
        if (ph === 'ready') return `Ripe! ${home.yieldOf(p)} to pick`;
        return `${ph === 'thirsty' ? 'Thirsty · ' : ''}${wait(home.msLeft(p)).short} left`;
      };
      status.textContent = text();
      timers.push({ node: status, text, label: card, spoken });
      if (ph === 'thirsty') card.append(button(`water-${i}`, 'Water', `Water pot ${i + 1}, ${name}`, true, () => {
        home.water(i);
        after(`Watered the ${name}. It grows faster and will give one more.`);
      }));
      else if (ph === 'ready') card.append(button(`harvest-${i}`, 'Harvest', `Harvest pot ${i + 1}, ${home.yieldOf(p)} ${plural(p.crop!, home.yieldOf(p))}`, true, () => {
        const r = home.harvest(i)!;
        if (r.stamps.length) d.sound.claim();
        after(`Harvested ${r.n} ${plural(r.id, r.n)}.${r.stamps.map((st) => ' ' + stampText(r.id, st)).join('')}`,
          r.stamps.length ? 'New stamp in your collection book!' : `+${r.n} ${plural(r.id, r.n)}`);
      }, 'mini hot'));
      grid.append(card);
    });
    body.append(grid);

    body.append(el('h3', {}, 'Seeds'));
    const empty = plots.findIndex((p) => !p.crop);
    const list = el('div', { cls: 'seed-list' });
    for (const c of CROPS) {
      const open = game.s.maxSector >= c.fromSector;
      const price = home.seedPrice(c.id);
      const row = el('div', { cls: 'seed' + (open ? '' : ' locked') });
      row.append(icon(c.id), el('span', { cls: 'seed-text' }, el('b', {}, c.name), el('small', {}, open ? `${wait(c.growMinutes * 60e3).short} · ${c.about}` : `Opens at sector ${c.fromSector}`)));
      if (open) {
        const can = empty >= 0 && game.s.credits >= price;
        const why = empty < 0 ? 'Every pot is in use.' : game.s.credits < price ? `You need ${sayMoney(price - game.s.credits)} more coins.` : '';
        const short = empty < 0 ? 'All Pots Full' : game.s.credits < price ? `Need ${money(price - game.s.credits)} More` : '';
        if (short) row.querySelector('.seed-text')!.append(el('small', { cls: 'down' }, short));
        row.append(button(`plant-${c.id}`, [coin(), money(price)], `Plant ${c.name} for ${sayMoney(price)} coins, ripe in ${wait(c.growMinutes * 60e3).spoken}. ${why}`, can, () => {
          home.plant(empty, c.id);
          d.log('plant', { crop: c.id });
          after(`Planted ${c.name} in pot ${empty + 1}. It’s thirsty, give it some water.`);
        }));
      }
      list.append(row);
    }
    body.append(list);
    body.append(basket());
    body.append(upgrades());
    body.append(book());
  }

  function stampText(id: string, st: { name: string; crystals: number }) {
    return `${st.name} stamp for ${crop(id).plural} in your collection book: plus ${st.crystals} Eon Crystals!`;
  }

  // Greenhouse upgrades, in the order shown: more pots, rich soil, sprinklers. Each row is its
  // name and one line (`now`); `next`, what buying gives, is only spoken with the button. A
  // finished row carries one tag (`done`) in place of its button.
  function upgrades() {
    const wrap = el('section', { cls: 'gh-ups' });
    wrap.append(el('h3', {}, 'Upgrades'));
    const u = game.s.home.upgrades;
    const list = el('div', { cls: 'seed-list' });
    const maxPlots = HOMESTEAD.plots + GREENHOUSE.plotSets.length * GREENHOUSE.plotStep;
    const soilMax = GREENHOUSE.soilPays.length;
    const soilGives = `+${u.soil} crop${u.soil === 1 ? '' : 's'} a harvest`;
    const rows: { kind: 'plot' | 'soil' | 'sprinkler'; name: string; now: string; next: string; done: string }[] = [
      { kind: 'plot', name: 'More Pots', now: `${game.s.home.plots.length} of ${maxPlots} pots`, next: `${GREENHOUSE.plotStep} more pots to grow in.`, done: 'Maxed' },
      { kind: 'soil', name: 'Rich Soil', now: !u.soil ? '+1 crop a harvest each level' : u.soil < soilMax ? `Level ${u.soil} of ${soilMax} · ${soilGives}` : soilGives, next: u.soil ? 'Each level: one more crop from every harvest.' : '', done: 'Maxed' },
      { kind: 'sprinkler', name: 'Sprinklers', now: u.sprinkler ? 'Plants water themselves' : 'Waters your plants for you', next: '', done: 'Installed' },
    ];
    for (const r of rows) {
      const price = home.upgradePrice(r.kind);
      const row = el('div', { cls: 'seed up-row' });
      row.append(el('span', { cls: 'seed-text' }, el('b', {}, r.name), el('small', {}, r.now)));
      if (!price) {
        row.append(el('span', { cls: 'maxed-tag' }, r.done));
      } else {
        const key = `up-${r.kind}`;
        const can = game.canAfford(price);
        const cost = price.crystals ? `${price.crystals} Eon Crystals` : `${sayMoney(price.credits!)} coins`;
        const short = armed === key ? ['Tap to Confirm'] : [price.crystals ? gem() : coin(), price.crystals ? String(price.crystals) : money(price.credits!)];
        const b = button(key, short, `${armed === key ? 'Tap again to confirm: buy' : 'Buy'} ${r.name} for ${cost}. ${r.now}.${r.next ? ` ${r.next}` : ''}${can ? '' : ' Not enough.'}`, can, () => {
          if (!confirmSpend(key, price.crystals ?? 0, r.name)) return;
          if (!home.buyUpgrade(r.kind)) return;
          d.log('greenhouse-upgrade', { kind: r.kind });
          after(`${r.name} bought. ${upgradeNews(r.kind)}`, `${r.name}!`);
        }, armed === key ? 'mini hot confirming' : 'mini buy');
        row.append(b);
      }
      list.append(row);
    }
    wrap.append(list);
    return wrap;
  }

  function upgradeNews(kind: 'plot' | 'soil' | 'sprinkler') {
    const u = game.s.home.upgrades;
    if (kind === 'plot') return `You have ${game.s.home.plots.length} pots now.`;
    if (kind === 'soil') return `Every harvest gives ${u.soil} more.`;
    return 'Every plant is watered for you from now on.';
  }

  // The collection book: every crop grown, with stamps for growing lots of each.
  function book() {
    const wrap = el('section', { cls: 'book' });
    wrap.append(el('h3', {}, 'Collection Book'));
    const tones = ['bronze', 'silver', 'gold'] as const;
    wrap.append(facts(GREENHOUSE.stamps.map((st, i) => ({ icon: 'i-trophy', tone: tones[i] ?? 'gold', title: st.name, text: `${st.grown} grown: +${st.crystals} crystals` })), { label: 'Stamps for each crop' }));
    const list = el('div', { cls: 'book-list' });
    for (const c of CROPS) {
      const grown = game.s.home.grown[c.id] ?? 0;
      const n = home.stamps(c.id);
      const seen = grown > 0;
      const row = el('div', { cls: 'book-row' + (seen ? '' : ' unseen') });
      const stamps = el('span', { cls: 'stamps' });
      GREENHOUSE.stamps.forEach((st, k) => stamps.append(el('span', { cls: `stamp s${k}` + (k < n ? ' got' : '') }, st.name[0])));
      stamps.setAttribute('aria-hidden', 'true');
      const next = GREENHOUSE.stamps[n];
      const status = next ? `${grown} grown · next stamp at ${next.grown}` : `${grown} grown · every stamp earned`;
      const unlocked = game.s.maxSector >= c.fromSector;
      const hint = unlocked ? 'Not Grown Yet · Plant One Above' : `Unlocks at Sector ${c.fromSector}`;
      row.append(seen ? icon(c.id, 34) : el('span', { cls: 'book-q' }, '?'), el('span', { cls: 'seed-text' }, el('b', {}, seen || unlocked ? c.name : 'Unknown Crop'), el('small', {}, seen ? status : hint)), stamps);
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', seen
        ? `${c.name}: ${grown} grown. ${n ? `Stamps: ${GREENHOUSE.stamps.slice(0, n).map((st) => st.name).join(', ')}.` : 'No stamps yet.'} ${next ? `Next stamp at ${next.grown}.` : 'Every stamp earned.'}`
        : unlocked ? `${c.name}: not grown yet.` : `Unknown crop, unlocks at sector ${c.fromSector}.`);
      list.append(row);
    }
    wrap.append(list);
    return wrap;
  }

  function basket() {
    const wrap = el('section', { cls: 'basket' });
    wrap.append(el('h3', {}, 'Your Crops'));
    const have = CROPS.filter((c) => home.have(c.id) > 0);
    if (!have.length) wrap.append(el('p', { cls: 'empty' }, 'No crops yet. Grow some in the greenhouse.'));
    const row = el('div', { cls: 'chips' });
    for (const c of have) {
      const chip = el('span', { cls: 'chip' }, icon(c.id, 28), el('b', {}, String(home.have(c.id))));
      chip.setAttribute('aria-label', `${home.have(c.id)} ${plural(c.id, home.have(c.id))}`);
      chip.setAttribute('role', 'img');
      row.append(chip);
    }
    wrap.append(row);
    return wrap;
  }

  // ---------------------------------------------------------------- depot
  function depot(body: HTMLElement) {
    const now = Date.now();
    body.append(el('h3', {}, 'Trading Post'));
    const next = el('p', { cls: 'hint' });
    const nextText = () => `Traders change their prices and offers in ${wait(home.nextWindowIn()).short}.`;
    next.textContent = nextText();
    timers.push({ node: next, text: nextText });
    body.append(next);
    const list = el('div', { cls: 'seed-list' });
    for (const c of home.unlocked()) {
      const price = home.sellPrice(c.id, now);
      const n = home.have(c.id);
      const sw = home.swing(c.id, now);
      const mood = sw >= 1.15 ? 'Good price' : sw <= 0.85 ? 'Low price' : 'Usual price';
      const row = el('div', { cls: 'seed' });
      row.append(icon(c.id), el('span', { cls: 'seed-text' }, el('b', {}, `${c.name} · ${n}`), el('small', { cls: sw >= 1.15 ? 'up' : sw <= 0.85 ? 'down' : '' }, `${mood}: `, el('span', { cls: 'with-coin' }, money(price), coinMark(), ' each'))));
      const sell = (count: number) => {
        const got = home.sell(c.id, count);
        d.log('sell', { crop: c.id, count });
        after(`Sold for ${sayMoney(got)} coins.`, `+${money(got)} coins`);
      };
      row.append(el('span', { cls: 'btn-pair' },
        button(`sell1-${c.id}`, 'Sell 1', `Sell one ${c.name} for ${sayMoney(price)} coins. ${mood}. You have ${n}.`, n > 0, () => sell(1)),
        button(`sellall-${c.id}`, 'All', `Sell all ${n} ${plural(c.id, n)} for ${sayMoney(price * n)} coins.`, n > 0, () => sell(n), 'mini hot'),
      ));
      list.append(row);
    }
    body.append(list);

    const sp = home.specials(now);
    const offers = el('div', { cls: 'offers' });
    if (sp.parts) body.append(el('h3', {}, 'Special Offer'));
    if (sp.parts) {
      const w = sp.parts;
      const wHave = home.have(w.crop);
      const wCard = el('div', { cls: 'offer' + (w.done ? ' done' : '') });
      const name = `${w.n} ${partName(w.part, w.n)}`;
      wCard.style.setProperty('--rar', RARITY[w.part].color);
      wCard.append(icon(w.crop), el('span', { cls: 'seed-text' }, el('b', {}, `${w.need} ${plural(w.crop, w.need)}`), el('small', {}, `For ${name}`), el('small', {}, `You have ${wHave}`)));
      wCard.append(button('trade-parts', w.done ? 'Traded' : 'Trade',
        w.done ? 'Already traded. New offers soon.' : `Trade ${w.need} ${plural(w.crop, w.need)} for ${name}, for crafting. You have ${wHave}.`,
        !w.done && wHave >= w.need, () => {
          const t = home.tradeParts()!;
          d.log('trade-parts', { part: t.id, n: t.n });
          d.sound.crate();
          after(`Traded for ${t.n} ${partName(t.id, t.n)}. Craft with them in the Hangar.`, `+${t.n} ${partName(t.id, t.n)}`);
        }));
      offers.append(wCard);
    }
    body.append(offers);
    body.append(basket());

    // Rewards: Ondra's ration, and a spot saved for the parts scout.
    const rewards = el('section', { cls: 'rewards' });
    rewards.id = 'depot-rewards';
    rewards.append(el('h3', {}, 'Rewards'));
    rewards.append(dailyCard());
    const ondra = el('div', { cls: 'reward' });
    const portrait = onPage(makePilotPortrait('ondra', PIC.face, dpr));
    portrait.setAttribute('aria-hidden', 'true');
    const left = game.rationReadyIn(now);
    const status = el('small', {});
    const statusText = () => (game.rationReadyIn() > 0 ? `Next ration in ${wait(game.rationReadyIn()).short}` : 'A ration is ready for you!');
    status.textContent = statusText();
    ondra.append(portrait, el('span', { cls: 'seed-text' }, el('b', {}, 'Ondra, The Quartermaster'), status));
    const rationBtn = ondra.appendChild(button('ration', [gem(), 'Claim'],
      left > 0 ? `Ondra's next crystal ration is ready in ${wait(left).spoken}.` : `Claim ${COLONY.rationCrystals} Eon Crystals from Ondra. She has more every ${COLONY.rationHours} hours.`,
      left === 0, () => {
        game.claimRation();
        d.log('ration', { crystals: COLONY.rationCrystals });
        d.sound.claim();
        after(`Claimed ${COLONY.rationCrystals} Eon Crystals. The next ration is in ${COLONY.rationHours} hours.`, `+${COLONY.rationCrystals} Eon Crystals!`);
      }));
    // the spoken wait counts down with the shown one
    timers.push(left > 0
      ? { node: status, text: statusText, label: rationBtn, spoken: () => `Ondra's next crystal ration is ready in ${wait(game.rationReadyIn()).spoken}.` }
      : { node: status, text: statusText });
    rewards.append(ondra);
    // Kip the scout finds a crafting part every few hours. Claiming on days in a row makes rarer
    // parts likelier. The card reads top to bottom: who and when, the streak, then the odds.
    const scout = el('div', { cls: 'reward scout-card' });
    const cog = onPage(makePilotPortrait('kip', PIC.face, dpr));
    cog.setAttribute('aria-hidden', 'true');
    const sLeft = game.scoutReadyIn(now);
    const streak = game.nextStreak(now);
    const odds = game.scoutOdds(now);
    const rarities = ['common', 'rare', 'epic', 'legendary'] as Rarity[];
    const oddsText = rarities.map((r) => `${RARITY[r].name} ${Math.round(odds[r])}%`).join(', ');
    // what Kip found stands out on a light-blue tag
    const sStatus = el('small', { cls: sLeft > 0 ? '' : 'found' });
    const sText = () => (game.scoutReadyIn() > 0 ? `Back with a part in ${wait(game.scoutReadyIn()).short}` : `Kip found ${/^[AEIOU]/.test(partName(game.scoutFind() ?? 'common')) ? 'an' : 'a'} ${partName(game.scoutFind() ?? 'common')}!`);
    sStatus.textContent = sText();
    const best = streak >= PARTS.streakMaxDays;
    const streakLine = `Streak ${Math.min(streak, PARTS.streakMaxDays)} of ${PARTS.streakMaxDays} days${best ? ', best odds' : ''}`;
    scout.append(cog, el('span', { cls: 'seed-text' }, el('b', {}, 'Kip, The Parts Scout'), sStatus));
    // the button carries the part Kip found, in its rarity's colours; a clock while he's out
    const found = sLeft > 0 ? null : game.scoutFind(now);
    if (found) d.save();
    let mark: Node = clock();
    if (found) {
      const c = onPage(document.createElement('canvas'));
      c.className = 'part-mark';
      c.width = c.height = 26 * dpr;
      c.setAttribute('aria-hidden', 'true');
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      drawPart(g, found, 13, 13, 10.5);
      mark = c;
    }
    const scoutBtn = scout.appendChild(button('scout', [mark, 'Claim'], sLeft > 0
      ? `Kip is out scouting. Back with a part in ${wait(sLeft).spoken}. ${streakLine}. Next part odds: ${oddsText}.`
      : `Claim the ${partName(found ?? 'common')} Kip found. ${streakLine}. Claiming on days in a row makes rarer parts likelier. Odds: ${oddsText}.`,
      sLeft === 0, () => {
        const id = game.claimScout();
        if (!id) return;
        d.log('scout', { part: id, streak: game.s.scout.streak });
        d.sound.claim();
        after(`Kip found ${/^[AEIOU]/.test(partName(id)) ? 'an' : 'a'} ${partName(id)}! Streak ${game.s.scout.streak} day${game.s.scout.streak === 1 ? '' : 's'}.`, `+1 ${partName(id)}`);
      }));
    timers.push(sLeft > 0
      ? { node: sStatus, text: sText, label: scoutBtn, spoken: () => `Kip is out scouting. Back with a part in ${wait(game.scoutReadyIn()).spoken}. ${streakLine}. Next part odds: ${oddsText}.` }
      : { node: sStatus, text: sText });
    // streak: one pip per day, lit up to today's count
    const streakRow = el('div', { cls: 'scout-streak' });
    streakRow.setAttribute('aria-hidden', 'true');
    const pips = el('span', { cls: 'pips' });
    for (let i = 0; i < PARTS.streakMaxDays; i++) pips.append(el('i', { cls: i < streak ? 'on' : '' }));
    streakRow.append(el('span', { cls: 'scout-label' }, best ? 'Streak: best odds!' : `Streak: day ${streak} of ${PARTS.streakMaxDays}`), pips);
    const hint = el('small', { cls: 'scout-hint' }, 'Claim every day to raise the odds of rarer parts.');
    hint.setAttribute('aria-hidden', 'true');
    // odds: one chip per rarity with its part icon
    const oddsRow = el('div', { cls: 'scout-odds' });
    oddsRow.setAttribute('aria-hidden', 'true');
    for (const r of rarities) {
      const chip = el('span', { cls: 'odd' });
      chip.style.setProperty('--rar', RARITY[r].color);
      const c = onPage(document.createElement('canvas'));
      c.width = c.height = 22 * dpr;
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      drawPart(g, r, 11, 11, 8.5);
      chip.append(c, el('span', { cls: 'odd-name' }, RARITY[r].name), el('b', {}, `${Math.round(odds[r])}%`));
      oddsRow.append(chip);
    }
    scout.append(streakRow, hint, oddsRow);
    rewards.append(scout);
    // rewards lead the depot, above the trading post and special offers
    body.prepend(rewards);
  }

  // Daily supplies: a seven-day calendar, one claim a day.
  function dailyCard() {
    const card = el('div', { cls: 'reward daily-card' });
    const idx = game.dailyIndex();
    const ready = game.dailyReady();
    const cal = el('ol', { cls: 'cal' });
    // right after day 7 is claimed the calendar shows complete until tomorrow
    const full = !ready && idx === 0 && game.s.daily.claimed > 0;
    DAILY.forEach((r, k) => {
      const cls = k < idx || full ? 'done' : k === idx && ready ? 'today' : '';
      cal.append(dayCell(game, r, k, cls));
    });
    cal.setAttribute('aria-hidden', 'true');
    const today = dailyText(game, DAILY[idx]);
    const status = el('small', {});
    const statusLine = el('span', {});
    const statusText = () => (game.dailyReady() ? `Day ${idx + 1}: ${today.short}` : 'Claimed today. More tomorrow!');
    statusLine.textContent = statusText();
    timers.push({ node: statusLine, text: statusText });
    status.append(statusLine);
    if (ready && today.coin) status.append(coinMark());
    card.append(el('span', { cls: 'seed-text' }, el('b', {}, 'Daily Supplies'), status), cal);
    card.append(button('daily', ready ? 'Claim' : 'Claimed', ready
      ? `Claim daily supplies, day ${idx + 1} of ${DAILY.length}: ${today.spoken}.`
      : `Today's supplies are claimed. Tomorrow is day ${idx + 1}: ${today.spoken}.`, ready, () => claimDaily()));
    return card;
  }

  function claimDaily() {
    const day = game.dailyIndex() + 1;
    const r = DAILY[game.dailyIndex()];
    const t = dailyText(game, r);
    if (!game.claimDaily()) return;
    d.log('daily', { day, kind: r.kind });
    d.sound.claim();
    after(`Day ${day} supplies: ${t.spoken}! Come back tomorrow for day ${(day % DAILY.length) + 1}.`, t.coin ? { coin: `+${t.short}` } : `+${t.short}`);
  }

  // ---------------------------------------------------------------- docks: regions
  // Every open region of space, with its look, its bonuses and a Travel button. Locked
  // regions say how far to go.
  function docks(body: HTMLElement) {
    const here = game.s.region;
    body.append(facts([
      { icon: 'i-lock', tone: 'purple', title: 'Unlock', text: 'Reach the sector shown' },
      { icon: 'i-coin', tone: 'gold', title: 'Further Out', text: 'More coins and luck' },
      { icon: 'i-regions', tone: 'blue', title: 'Any Time', text: 'Your sector stays the same' },
    ], { label: 'How regions work' }));
    const list = el('div', { cls: 'regions' });
    REGIONS.forEach((r, i) => {
      const open = game.regionOpen(i);
      const card = el('div', { cls: `region${i === here ? ' here' : ''}${open ? '' : ' locked'}` });
      const pic = onPage(regionPreview(i, PIC.region.w, PIC.region.h, Math.min(window.devicePixelRatio || 1, 2)));
      pic.className = 'region-pic';
      pic.setAttribute('aria-hidden', 'true');
      const perkEls: Node[] = i ? [`+${Math.round(regionCredits(i) * 100)}% coins`, `+${regionLuck(i)}% luck`].map((t) => effectLine(t, true, 'fx-chip')) : [document.createTextNode('No bonus')];
      if (regionHasComets(i)) perkEls.push(effectLine('Crystal comets', true, 'fx-chip'));
      const text = el('div', { cls: 'region-text' }, el('b', {}, r.name), el('small', {}, r.about), el('span', { cls: 'region-perks' }, ...perkEls));
      card.append(pic, text);
      const perksSpoken = (i ? `Plus ${Math.round(regionCredits(i) * 100)} percent coins and ${regionLuck(i)} percent luck.` : 'No bonus.') + (regionHasComets(i) ? ' Crystal comets with Eon Crystals fly past.' : '');
      if (i === here) {
        card.append(el('span', { cls: 'region-state here-badge' }, 'You Are Here'));
        card.setAttribute('aria-label', `${r.name}, you are here. ${r.about} ${perksSpoken}`);
        card.setAttribute('role', 'group');
        list.append(card);
        return;
      }
      if (!open) {
        const need = regionUnlockSector(i);
        card.append(el('span', { cls: 'region-state' }, `Unlocks at Sector ${need}`));
        card.setAttribute('role', 'group');
        card.setAttribute('aria-label', `${r.name}, locked. Unlocks at sector ${need}; your furthest is sector ${game.s.maxSector}. ${perksSpoken}`);
        list.append(card);
        return;
      }
      card.append(button(`region:${i}`, 'Travel', `Travel to ${r.name}. ${r.about} ${perksSpoken}`, true, () => {
        if (!game.travelTo(i)) return;
        d.log('travel', { region: r.id });
        d.save();
        shut(sheets.docks);
        d.travelled(i);
      }, 'mini buy primary'));
      list.append(card);
    });
    body.append(list);
  }

  // ---------------------------------------------------------------- cantina
  function cantina(body: HTMLElement) {
    const now = Date.now();
    body.append(el('h3', {}, 'Residents'));
    body.append(facts([
      { icon: 'i-leaf', tone: 'green', title: 'Bring Crops', text: 'What each one asks for' },
      { icon: 'i-hangar', tone: 'gold', title: 'Get Gifts', text: 'Crafting parts and stories' },
      { icon: 'i-star', tone: 'pink', title: 'Make Friends', text: `${HOMESTEAD.friendshipMax} stars: +${HOMESTEAD.friendGiftCrystals} crystals` },
    ], { label: 'How the Cantina works' }));
    const list = el('div', { cls: 'residents' });
    for (const id of home.residents()) {
      const pd = PILOTS.find((p) => p.id === id) ?? VILLAGERS.find((v) => v.id === id)!;
      const q = home.request(id, now);
      const f = home.friendship(id);
      const card = el('div', { cls: 'resident' });
      const portrait = onPage(makePilotPortrait(id, PIC.face, dpr));
      portrait.setAttribute('aria-hidden', 'true');
      const stars = el('span', { cls: 'friend-stars' });
      // gold for each friendship star earned, pale for the rest
      stars.innerHTML = Array.from({ length: HOMESTEAD.friendshipMax }, (_, k) => `<svg viewBox="0 0 24 23" class="${k < f ? 'on' : ''}"><path d="${STAR_PATH}"/><path class="shine" d="M8.6 9.6l1.2-2.4"/></svg>`).join('');
      stars.setAttribute('aria-label', `Friendship ${f} of ${HOMESTEAD.friendshipMax} stars`);
      stars.setAttribute('role', 'img');
      const ask = el('small', { cls: 'ask' });
      const askText = () => (home.request(id).waitMs > 0 ? `Back with a new request in ${wait(home.request(id).waitMs).short}` : `Wants ${q.n} ${plural(q.crop, q.n)}\nGives ${q.parts} ${partName(q.part, q.parts)}`);
      // the request and the reward are lines of their own, each wrapping evenly
      if (q.waitMs > 0) {
        ask.textContent = askText();
        timers.push({ node: ask, text: askText });
      } else ask.replaceChildren(...askText().split('\n').map((line) => el('span', { cls: 'ask-line' }, line)));
      card.append(portrait, el('span', { cls: 'seed-text' }, el('b', {}, pd.name), stars, ask));
      const told = home.storiesTold(id);
      if (told.length) {
        const unread = home.unread(id);
        const det = el('details', { cls: 'story' });
        const sum = el('summary', {}, `Stories (${told.length} of 5)${unread ? ' · New!' : ''}`);
        sum.dataset.key = `story-${id}`;
        det.append(sum, ...told.map((c, k) => el('div', { cls: 'chapter' }, el('b', {}, `${k + 1}. ${c.title}`), el('p', {}, c.text))));
        det.addEventListener('toggle', () => {
          if (det.open && home.unread(id)) {
            home.markRead(id);
            sum.textContent = `Stories (${told.length} of 5)`;
            d.save();
          }
        });
        card.append(det);
      }
      if (q.waitMs === 0) {
        const have = home.have(q.crop);
        card.append(button(`give-${id}`, [icon(q.crop, 22), `Give ${q.n}`],
          `${pd.name} wants ${q.n} ${plural(q.crop, q.n)} and gives ${q.parts} ${partName(q.part, q.parts)} in thanks. You have ${have}.`,
          have >= q.n, () => {
            const r = home.fill(id)!;
            d.log('request', { resident: id, level: r.level });
            if (r.gift) d.sound.claim();
            const story = r.story ? ` ${pd.name} has a new story for you: ${r.story.title}. Open Stories to read it.` : '';
            const gave = `${r.parts} ${partName(r.part, r.parts)}`;
            after(`${pd.name} is happy and gives you ${gave}. Friendship ${r.level} of ${HOMESTEAD.friendshipMax}.${r.gift ? ` A gift of ${r.gift} Eon Crystals!` : ''}${story}`,
              r.gift ? `${pd.name}: +${r.gift} Eon Crystals!` : r.story ? `${pd.name} has a new story!` : `+${gave}`);
          }));
      }
      list.append(card);
    }
    body.append(list);

    body.append(el('h3', {}, 'Kitchen'));
    const active = (Object.keys(BOOSTS) as BoostKind[]).filter((k) => home.boostLeft(k) > 0);
    if (active.length) {
      const run = el('p', { cls: 'hint boosts-on' });
      const runText = () => (Object.keys(BOOSTS) as BoostKind[]).filter((k) => home.boostLeft(k) > 0).map((k) => `${BOOSTS[k].label} for ${wait(home.boostLeft(k)).short}`).join(' · ') || 'No meals running.';
      run.textContent = runText();
      timers.push({ node: run, text: runText });
      body.append(run);
    }
    const meals = el('div', { cls: 'seed-list' });
    for (const m of MEALS) {
      const row = el('div', { cls: 'seed meal' });
      const needs = el('span', { cls: 'needs' });
      for (const [id, n] of Object.entries(m.needs)) {
        const ok = home.have(id) >= n;
        const chip = el('span', { cls: 'need' + (ok ? '' : ' short') }, icon(id, 22), `${home.have(id)}/${n}`);
        needs.append(chip);
      }
      const needText = Object.entries(m.needs).map(([id, n]) => `${n} ${plural(id, n)}`).join(' and ');
      row.append(el('span', { cls: 'seed-text' }, el('b', {}, m.name), el('small', {}, `${BOOSTS[m.boost].label} for ${m.minutes} minutes. ${m.about}`), needs));
      const full = home.boostFull(m.boost);
      row.append(button(`cook-${m.id}`, full ? 'Full' : 'Cook', full
        ? `${m.name}: ${BOOSTS[m.boost].label} is already at its ${HOMESTEAD.boostMaxMinutes / 60} hour limit. Cook again when it runs lower.`
        : `Cook ${m.name}: ${needText}. Gives the fleet ${BOOSTS[m.boost].label} for ${m.minutes} minutes, stacking up to ${HOMESTEAD.boostMaxMinutes / 60} hours.`,
        home.canCook(m) && !full, () => {
          if (!home.cook(m)) return;
          d.log('cook', { meal: m.id });
          after(`${m.name} served! ${BOOSTS[m.boost].label} for ${wait(home.boostLeft(m.boost)).spoken}.`, `${m.name}: ${BOOSTS[m.boost].label}`);
        }, 'mini hot'));
      meals.append(row);
    }
    body.append(meals);
    body.append(basket());
  }

  // ---------------------------------------------------------------- shell
  // What the open screen shows, in brief: when this changes, the screen is rebuilt.
  function signature(): string {
    const now = Date.now();
    const h = game.s.home;
    return [
      open,
      h.plots.map((p) => `${p.crop}:${home.phase(p, now)}:${Math.floor(home.progress(p, now) * 8)}`).join(','),
      JSON.stringify(h.crops), home.window(now), h.market.weaponDone, game.rationReadyIn(now) > 0, game.scoutReadyIn(now) > 0,
      home.residents().map((id) => home.request(id, now).waitMs > 0).join(','),
      (Object.keys(BOOSTS) as BoostKind[]).map((k) => `${home.boostLeft(k, now) > 0}:${home.boostFull(k, now)}`).join(','),
      // what's affordable
      CROPS.map((c) => game.s.credits >= home.seedPrice(c.id)).join(','),
      JSON.stringify(h.upgrades), (['plot', 'soil', 'sprinkler'] as const).map((k) => { const p = home.upgradePrice(k); return p ? game.canAfford(p) : 'max'; }).join(','),
      game.dailyReady(now), game.s.daily.claimed, game.s.region, game.s.maxSector,
      open === 'depot' ? d.command()?.signature() ?? '' : '',
    ].join('|');
  }

  // a rebuild asked for while a press was down
  let owed = false;
  function render(force = false) {
    if (!open) return;
    const dlg = sheets[open];
    // a button under a finger stays put until the finger lifts
    if (pressedIn(dlg)) {
      owed ||= force;
      whenReleased(dlg, () => render());
      return;
    }
    force ||= owed;
    owed = false;
    const s = signature();
    if (!force && s === sig) return;
    sig = s;
    const body = dlg.querySelector('.sheet-body') as HTMLElement;
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
    const scroll = body.scrollTop;
    // keep open story drawers open across rebuilds
    const openStories = [...body.querySelectorAll('details.story[open] summary')].map((n) => (n as HTMLElement).dataset.key);
    timers = [];
    body.replaceChildren();
    const cmd = open === 'depot' ? d.command() : null;
    const built = !!cmd?.active();
    if (open === 'depot') {
      // the depot's menu becomes the Command Center's screen, with the depot as its Supplies view
      const title = dlg.querySelector('h2') as HTMLElement;
      const name = built ? 'Command Center' : 'Supply Depot';
      if (title.textContent !== name) title.textContent = name;
      dlg.classList.toggle('st-command', built);
      dlg.dataset.view = built ? cmd!.tab() : '';
    }
    const kit = { el, button, after, coins: withCoin, rerender: () => render(true) };
    // the Command Center's tab bar sits under the title, outside the part that scrolls
    const nav = dlg.querySelector('.cc-tabs') as HTMLElement | null;
    if (nav) {
      nav.hidden = !built;
      if (built) {
        const now = Date.now();
        const ready = Number(game.dailyReady(now)) + Number(game.rationReadyIn(now) <= 0) + Number(game.scoutReadyIn(now) <= 0);
        // a new tab opens at its top
        cmd!.tabs(nav, { ...kit, rerender: () => { render(true); body.scrollTop = 0; } }, ready);
      } else nav.replaceChildren();
    }
    if (open === 'greenhouse') greenhouse(body);
    else if (cmd && built && cmd.tab() !== 'supplies') cmd.render(body, kit);
    else if (open === 'depot') {
      depot(body);
      // Supplies is the depot's own menu under the view's banner
      if (cmd && built) body.prepend(cmd.banner(kit));
    }
    else if (open === 'docks') docks(body);
    else cantina(body);
    for (const k of openStories) (body.querySelector(`summary[data-key="${k}"]`)?.parentElement as HTMLDetailsElement | null)?.setAttribute('open', '');
    body.scrollTop = scroll;
    if (focusKey) (dlg.querySelector(`[data-key="${focusKey}"]`) as HTMLElement | null)?.focus();
  }

  function tick() {
    if (!open) return;
    render();
    for (const t of timers) {
      const v = t.text();
      if (t.node.textContent !== v) t.node.textContent = v;
      if (t.label && t.spoken) t.label.setAttribute('aria-label', t.spoken());
    }
  }
  setInterval(tick, 1000);

  return {
    open(which: Station, section?: 'rewards') {
      for (const dl of Object.values(sheets)) if (dl.open) dl.close();
      open = which;
      sig = '';
      sheets[which].showModal();
      render(true);
      const body = sheets[which].querySelector('.sheet-body') as HTMLElement;
      if (section) body.querySelector('#depot-rewards')?.scrollIntoView({ block: 'start' });
      else body.scrollTop = 0;
      d.log('station', { which });
    },
    isOpen: () => open !== null,
    claimDaily,
  };
}
