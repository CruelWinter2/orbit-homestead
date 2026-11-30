// The three station screens in the colony: Greenhouse, Supply Depot (trading post and
// rewards) and Cantina (residents and kitchen). Each is a sheet like the Hangar. Screens
// rebuild only when something changes state; countdowns tick in place so a screen reader's
// focus is never thrown around.
import { BOOSTS, COLONY, CROPS, HOMESTEAD, MEALS, PARTS, PILOTS, RARITY, type BoostKind, type Rarity } from './balance';
import { drawPart, partName } from './partArt';
import { drawCropIcon, drawPlot } from './cropArt';
import { money, sayMoney } from './format';
import type { Game } from './game';
import { Homestead, crop } from './homestead';
import { makePilotPortrait } from './art';

export type Station = 'greenhouse' | 'depot' | 'cantina';

export interface StationDeps {
  game: Game;
  home: Homestead;
  speak: (text: string) => void;
  toast: (text: string) => void;
  sound: { ok: () => void; no: () => void; claim: () => void; crate: () => void };
  save: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
  // Called after anything that changes credits, crystals or the colony.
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

function wait(ms: number) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return {
    short: h ? `${h}h ${String(mm).padStart(2, '0')}m` : `${mm}m`,
    spoken: h ? `${h} hour${h === 1 ? '' : 's'} ${mm} minute${mm === 1 ? '' : 's'}` : `${mm} minute${mm === 1 ? '' : 's'}`,
  };
}

const plural = (id: string, n: number) => (n === 1 ? crop(id).name : crop(id).plural);
const coin = () => el('span', { cls: 'icon-coin', innerHTML: '<svg aria-hidden="true"><use href="#i-coin"/></svg>' });
const gem = () => el('span', { cls: 'icon-coin', innerHTML: '<svg aria-hidden="true"><use href="#i-crystal"/></svg>' });

export function initStations(d: StationDeps) {
  const { game, home } = d;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sheets: Record<Station, HTMLDialogElement> = {
    greenhouse: document.getElementById('greenhouse') as HTMLDialogElement,
    depot: document.getElementById('depot') as HTMLDialogElement,
    cantina: document.getElementById('cantina') as HTMLDialogElement,
  };
  let open: Station | null = null;
  let sig = '';
  // Countdown texts updated every second without a rebuild.
  let timers: { node: HTMLElement; text: () => string; label?: HTMLElement; spoken?: () => string }[] = [];

  // Closing plays the zoom-and-fade backwards first (skipped when motion is reduced).
  function shut(dlg: HTMLDialogElement) {
    if (!dlg.open || dlg.classList.contains('closing')) return;
    dlg.classList.add('closing');
    if (getComputedStyle(dlg).animationName === 'none') {
      dlg.classList.remove('closing');
      dlg.close();
      return;
    }
    setTimeout(() => {
      dlg.classList.remove('closing');
      dlg.close();
    }, 300);
  }

  for (const [k, dlg] of Object.entries(sheets) as [Station, HTMLDialogElement][]) {
    dlg.querySelector('.sheet-close')!.addEventListener('click', () => shut(dlg));
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      shut(dlg);
    });
    dlg.addEventListener('close', () => {
      if (open === k) open = null;
    });
  }

  function icon(id: string, size = 40) {
    const c = el('canvas', { cls: 'crop-icon' });
    c.width = c.height = size * dpr;
    c.style.width = c.style.height = `${size}px`;
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawCropIcon(g, id, size / 2, size / 2, size * 0.36);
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

  function after(msg: string, toast?: string) {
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
    body.append(el('p', { cls: 'hint' }, 'Plant a seed, water it when it’s thirsty (each watering speeds it up and adds a crop), then harvest. Plants keep growing while you’re away.'));
    const thirsty = plots.filter((p) => home.phase(p, now) === 'thirsty').length;
    const ready = plots.filter((p) => home.phase(p, now) === 'ready').length;
    body.append(el('div', { cls: 'row-actions' },
      button('water-all', `Water all (${thirsty})`, thirsty ? `Water all ${thirsty} thirsty plants` : 'No plants are thirsty right now.', thirsty > 0, () => {
        let n = 0;
        plots.forEach((_, i) => { if (home.water(i)) n++; });
        after(`Watered ${n} plant${n === 1 ? '' : 's'}.`);
      }),
      button('harvest-all', `Harvest all (${ready})`, ready ? `Harvest all ${ready} ripe plants` : 'Nothing is ripe yet.', ready > 0, () => {
        const got: string[] = [];
        plots.forEach((_, i) => { const r = home.harvest(i); if (r) got.push(`${r.n} ${plural(r.id, r.n)}`); });
        after(`Harvested ${got.join(', ')}.`, 'Harvested!');
      }, 'mini hot'),
    ));

    const grid = el('div', { cls: 'plots' });
    plots.forEach((p, i) => {
      const ph = home.phase(p, now);
      const card = el('div', { cls: `plot ${ph}` });
      const cv = el('canvas', { cls: 'plot-art' });
      cv.width = 120 * dpr;
      cv.height = 104 * dpr;
      cv.setAttribute('aria-hidden', 'true');
      const g = cv.getContext('2d')!;
      g.scale(dpr, dpr);
      drawPlot(g, p.crop, home.progress(p, now), ph === 'thirsty', 60, 100, 92);
      const name = p.crop ? crop(p.crop).name : 'Empty plot';
      const status = el('span', { cls: 'plot-status' });
      const title = el('b', {}, name);
      card.append(cv, title, status);
      card.setAttribute('role', 'group');
      const spoken = () => {
        const left = wait(home.msLeft(p)).spoken;
        if (ph === 'empty') return `Plot ${i + 1}, empty. Pick a seed below to plant it.`;
        if (ph === 'ready') return `Plot ${i + 1}, ${name}, ripe: ${home.yieldOf(p)} to harvest.`;
        if (ph === 'thirsty') return `Plot ${i + 1}, ${name}, thirsty. ${left} left.`;
        return `Plot ${i + 1}, ${name}, growing, ${left} left, will give ${home.yieldOf(p)}.`;
      };
      card.setAttribute('aria-label', spoken());
      const text = () => {
        if (ph === 'empty') return 'Pick a seed below';
        if (ph === 'ready') return `Ripe! ${home.yieldOf(p)} to pick`;
        return `${ph === 'thirsty' ? 'Thirsty · ' : ''}${wait(home.msLeft(p)).short} left`;
      };
      status.textContent = text();
      timers.push({ node: status, text, label: card, spoken });
      if (ph === 'thirsty') card.append(button(`water-${i}`, 'Water', `Water plot ${i + 1}, ${name}`, true, () => {
        home.water(i);
        after(`Watered the ${name}. It grows faster and will give one more.`);
      }));
      else if (ph === 'ready') card.append(button(`harvest-${i}`, 'Harvest', `Harvest plot ${i + 1}, ${home.yieldOf(p)} ${plural(p.crop!, home.yieldOf(p))}`, true, () => {
        const r = home.harvest(i)!;
        after(`Harvested ${r.n} ${plural(r.id, r.n)}.`, `+${r.n} ${plural(r.id, r.n)}`);
      }, 'mini hot'));
      grid.append(card);
    });
    body.append(grid);

    body.append(el('h3', {}, 'Seeds'));
    const empty = plots.findIndex((p) => !p.crop);
    const list = el('div', { cls: 'seed-list' });
    for (const c of CROPS) {
      const open = game.s.bestSector >= c.fromSector;
      const price = home.seedPrice(c.id);
      const row = el('div', { cls: 'seed' + (open ? '' : ' locked') });
      row.append(icon(c.id), el('span', { cls: 'seed-text' }, el('b', {}, c.name), el('small', {}, open ? `${wait(c.growMinutes * 60e3).short} · ${c.about}` : `Opens at sector ${c.fromSector}`)));
      if (open) {
        const can = empty >= 0 && game.s.credits >= price;
        const why = empty < 0 ? 'Every plot is in use.' : game.s.credits < price ? `You need ${sayMoney(price - game.s.credits)} more credits.` : '';
        row.append(button(`plant-${c.id}`, [coin(), money(price)], `Plant ${c.name} for ${sayMoney(price)} credits, ripe in ${wait(c.growMinutes * 60e3).spoken}. ${why}`, can, () => {
          home.plant(empty, c.id);
          d.log('plant', { crop: c.id });
          after(`Planted ${c.name} in plot ${empty + 1}. It’s thirsty, give it some water.`);
        }));
      }
      list.append(row);
    }
    body.append(list);
    body.append(basket());
  }

  function basket() {
    const wrap = el('section', { cls: 'basket' });
    wrap.append(el('h3', {}, 'Your crops'));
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
    body.append(el('h3', {}, 'Trading post'));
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
      row.append(icon(c.id), el('span', { cls: 'seed-text' }, el('b', {}, `${c.name} · ${n}`), el('small', { cls: sw >= 1.15 ? 'up' : sw <= 0.85 ? 'down' : '' }, `${mood}: ${money(price)} each`)));
      const sell = (count: number) => {
        const got = home.sell(c.id, count);
        d.log('sell', { crop: c.id, count });
        after(`Sold for ${sayMoney(got)} credits.`, `+${money(got)} credits`);
      };
      row.append(el('span', { cls: 'btn-pair' },
        button(`sell1-${c.id}`, 'Sell 1', `Sell one ${c.name} for ${sayMoney(price)} credits. ${mood}. You have ${n}.`, n > 0, () => sell(1)),
        button(`sellall-${c.id}`, 'All', `Sell all ${n} ${plural(c.id, n)} for ${sayMoney(price * n)} credits.`, n > 0, () => sell(n), 'mini hot'),
      ));
      list.append(row);
    }
    body.append(list);

    body.append(el('h3', {}, 'Special offers'));
    const sp = home.specials(now);
    const offers = el('div', { cls: 'offers' });
    const cr = sp.crystal;
    const crHave = home.have(cr.crop);
    const cCard = el('div', { cls: 'offer' + (cr.done ? ' done' : '') });
    cCard.append(icon(cr.crop), el('span', { cls: 'seed-text' }, el('b', {}, `${cr.need} ${plural(cr.crop, cr.need)}`), el('small', {}, `for ${cr.crystals} Eon Crystal${cr.crystals === 1 ? '' : 's'} · you have ${crHave}`)));
    cCard.append(button('trade-crystal', cr.done ? 'Traded' : [gem(), `+${cr.crystals}`],
      cr.done ? 'Already traded. New offers soon.' : `Trade ${cr.need} ${plural(cr.crop, cr.need)} for ${cr.crystals} Eon Crystals. You have ${crHave}.`,
      !cr.done && crHave >= cr.need, () => {
        const got = home.tradeCrystals();
        d.log('trade-crystals', { crystals: got });
        d.sound.claim();
        after(`Traded for ${got} Eon Crystals.`, `+${got} Eon Crystals`);
      }));
    offers.append(cCard);
    if (sp.parts) {
      const w = sp.parts;
      const wHave = home.have(w.crop);
      const wCard = el('div', { cls: 'offer' + (w.done ? ' done' : '') });
      const name = `${w.n} ${partName(w.part, w.n)}`;
      wCard.style.setProperty('--rar', RARITY[w.part].color);
      wCard.append(icon(w.crop), el('span', { cls: 'seed-text' }, el('b', {}, `${w.need} ${plural(w.crop, w.need)}`), el('small', {}, `for ${name} · you have ${wHave}`)));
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
    const ondra = el('div', { cls: 'reward' });
    const portrait = makePilotPortrait('ondra', 56, dpr);
    portrait.setAttribute('aria-hidden', 'true');
    const left = game.rationReadyIn(now);
    const status = el('small', {});
    const statusText = () => (game.rationReadyIn() > 0 ? `Next ration in ${wait(game.rationReadyIn()).short}` : 'A ration is ready for you!');
    status.textContent = statusText();
    timers.push({ node: status, text: statusText });
    ondra.append(portrait, el('span', { cls: 'seed-text' }, el('b', {}, 'Ondra’s crystal ration'), status));
    ondra.append(button('ration', [gem(), `Claim ${COLONY.rationCrystals}`],
      left > 0 ? `Ondra's next crystal ration is ready in ${wait(left).spoken}.` : `Claim ${COLONY.rationCrystals} Eon Crystals from Ondra. She has more every ${COLONY.rationHours} hours.`,
      left === 0, () => {
        game.claimRation();
        d.log('ration', { crystals: COLONY.rationCrystals });
        d.sound.claim();
        after(`Claimed ${COLONY.rationCrystals} Eon Crystals. The next ration is in ${COLONY.rationHours} hours.`, `+${COLONY.rationCrystals} Eon Crystals!`);
      }));
    rewards.append(ondra);
    // Kip the scout finds a crafting part every few hours. Claiming on days in a row makes rarer parts likelier.
    const scout = el('div', { cls: 'reward' });
    const cog = el('canvas', { cls: 'part-icon' });
    cog.width = cog.height = 56 * dpr;
    cog.style.width = cog.style.height = '56px';
    cog.setAttribute('aria-hidden', 'true');
    const cg = cog.getContext('2d')!;
    cg.scale(dpr, dpr);
    drawPart(cg, 'epic', 28, 28, 22);
    const sLeft = game.scoutReadyIn(now);
    const streak = game.nextStreak(now);
    const odds = game.scoutOdds(now);
    const oddsText = (['common', 'rare', 'epic', 'legendary'] as Rarity[]).map((r) => `${RARITY[r].name} ${Math.round(odds[r])}%`).join(' · ');
    const sStatus = el('small', {});
    const sText = () => (game.scoutReadyIn() > 0 ? `Back with a part in ${wait(game.scoutReadyIn()).short}` : 'Kip found a part for you!');
    sStatus.textContent = sText();
    timers.push({ node: sStatus, text: sText });
    const streakLine = `Streak ${streak} day${streak === 1 ? '' : 's'}${streak >= PARTS.streakMaxDays ? ' (best odds)' : ''}`;
    scout.append(cog, el('span', { cls: 'seed-text' }, el('b', {}, 'Kip, the parts scout'), sStatus, el('small', {}, `${streakLine} · ${oddsText}`)));
    scout.append(button('scout', 'Claim', sLeft > 0
      ? `Kip is out scouting. Back with a part in ${wait(sLeft).spoken}. ${streakLine}. Next part odds: ${oddsText}.`
      : `Claim a crafting part from Kip. ${streakLine}, claiming on days in a row makes rarer parts likelier. Odds: ${oddsText}.`,
      sLeft === 0, () => {
        const id = game.claimScout();
        if (!id) return;
        d.log('scout', { part: id, streak: game.s.scout.streak });
        d.sound.claim();
        after(`Kip found ${/^[AEIOU]/.test(partName(id)) ? 'an' : 'a'} ${partName(id)}! Streak ${game.s.scout.streak} day${game.s.scout.streak === 1 ? '' : 's'}.`, `+1 ${partName(id)}`);
      }));
    rewards.append(scout);
    body.append(rewards);
  }

  // ---------------------------------------------------------------- cantina
  function cantina(body: HTMLElement) {
    const now = Date.now();
    body.append(el('h3', {}, 'Residents'));
    body.append(el('p', { cls: 'hint' }, `Bring residents what they ask for. They pay well, and they become friends: at ${HOMESTEAD.friendshipMax} hearts they give you ${HOMESTEAD.friendGiftCrystals} Eon Crystals.`));
    const list = el('div', { cls: 'residents' });
    for (const id of home.residents()) {
      const pd = PILOTS.find((p) => p.id === id)!;
      const q = home.request(id, now);
      const f = home.friendship(id);
      const card = el('div', { cls: 'resident' });
      const portrait = makePilotPortrait(id, 56, dpr);
      portrait.setAttribute('aria-hidden', 'true');
      const hearts = el('span', { cls: 'hearts', textContent: '♥'.repeat(f) + '♡'.repeat(HOMESTEAD.friendshipMax - f) });
      hearts.setAttribute('aria-label', `Friendship ${f} of ${HOMESTEAD.friendshipMax}`);
      hearts.setAttribute('role', 'img');
      const ask = el('small', {});
      const askText = () => (home.request(id).waitMs > 0 ? `Back with a new request in ${wait(home.request(id).waitMs).short}` : `Wants ${q.n} ${plural(q.crop, q.n)} · pays ${money(q.reward)}`);
      ask.textContent = askText();
      if (q.waitMs > 0) timers.push({ node: ask, text: askText });
      card.append(portrait, el('span', { cls: 'seed-text' }, el('b', {}, pd.name), hearts, ask));
      if (q.waitMs === 0) {
        const have = home.have(q.crop);
        card.append(button(`give-${id}`, [icon(q.crop, 22), `Give ${q.n}`],
          `${pd.name} wants ${q.n} ${plural(q.crop, q.n)} and pays ${sayMoney(q.reward)} credits. You have ${have}.`,
          have >= q.n, () => {
            const r = home.fill(id)!;
            d.log('request', { resident: id, level: r.level });
            if (r.gift) d.sound.claim();
            after(`${pd.name} is happy! Plus ${sayMoney(r.credits)} credits. Friendship ${r.level} of ${HOMESTEAD.friendshipMax}.${r.gift ? ` A gift of ${r.gift} Eon Crystals!` : ''}`,
              r.gift ? `${pd.name}: +${r.gift} Eon Crystals!` : `+${money(r.credits)} credits`);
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
      row.append(button(`cook-${m.id}`, 'Cook', `Cook ${m.name}: ${needText}. Gives the fleet ${BOOSTS[m.boost].label} for ${m.minutes} minutes, stacking up to ${HOMESTEAD.boostMaxMinutes / 60} hours.`,
        home.canCook(m), () => {
          home.cook(m);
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
      JSON.stringify(h.crops), home.window(now), h.market.crystalDone, h.market.weaponDone, game.rationReadyIn(now) > 0, game.scoutReadyIn(now) > 0,
      home.residents().map((id) => home.request(id, now).waitMs > 0).join(','),
      (Object.keys(BOOSTS) as BoostKind[]).map((k) => home.boostLeft(k, now) > 0).join(','),
      // what's affordable
      CROPS.map((c) => game.s.credits >= home.seedPrice(c.id)).join(','),
    ].join('|');
  }

  function render(force = false) {
    if (!open) return;
    const s = signature();
    if (!force && s === sig) return;
    sig = s;
    const dlg = sheets[open];
    const body = dlg.querySelector('.sheet-body') as HTMLElement;
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
    const scroll = body.scrollTop;
    timers = [];
    body.replaceChildren();
    if (open === 'greenhouse') greenhouse(body);
    else if (open === 'depot') depot(body);
    else cantina(body);
    body.scrollTop = scroll;
    if (focusKey) (body.querySelector(`[data-key="${focusKey}"]`) as HTMLElement | null)?.focus();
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
  };
}
