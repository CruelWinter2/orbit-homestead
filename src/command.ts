// The Command Center: the Supply Depot rebuilt once signals from other colonies come in. This
// holds its reveal, its screen (the radar of rivals, with Defence, Orders and Supplies behind
// three buttons; Supplies is the depot's own menu, in stations.ts), the raids it flies (the
// duel itself is duel.ts) and the talk with the account server about colonies and raids. Rules
// and numbers live in COMMAND, SHIELD, RAID and DUEL (balance.ts).
import type { FleetLook, Game, RaidNote } from './game';
import type { ColonyScene } from './colonyScene';
import type { Duel, DuelResult } from './duel';
import { COMMAND, DRONE_SKINS, DUEL, HIDDEN_SKINS, ORDERS, PILOTS, RAID, RARITY, SHIELD, SHIP_SKINS, ShieldTrack, raidClass } from './balance';
import { fmt, money, sayMoney } from './format';
import { call } from './leaderboard';
import { closePopup } from './popups';
import { isOnline } from './net';
import { makePilotPortrait } from './pilotPortrait';
import type { ToastPart } from './toastPart';

// The screen's views: the radar is home, the others open from its three buttons.
export type CommandTab = 'radar' | 'defence' | 'orders' | 'supplies';

// What the menu's builders in stations.ts lend this module.
export interface MenuKit {
  el: <K extends keyof HTMLElementTagNameMap>(tag: K, props?: Partial<HTMLElementTagNameMap[K]> & { cls?: string }, ...kids: (Node | string)[]) => HTMLElementTagNameMap[K];
  button: (key: string, text: string | (Node | string)[], label: string, enabled: boolean, onClick: () => void, cls?: string) => HTMLButtonElement;
  after: (msg: string, toast?: ToastPart | ToastPart[]) => void;
  coins: (amount: string) => Node[];
  rerender: () => void;
}

// A rival as the server lists it. A drifting outpost has no owner, no fleet of its own (one is
// made up for it from its id) and no haul figure.
export interface Outpost { id: string; name: string; owner: string; fort: number; stage: number; power: number; fleet: FleetLook | null; haul: number | null }
interface OutpostList { outposts: Outpost[]; left: number; limit: number; nextAt: number; changeAt: number }

export interface CommandDeps {
  game: Game;
  scene: () => ColonyScene;
  speak: (t: string) => void;
  toast: (t: ToastPart | ToastPart[]) => void;
  sound: { ok: () => void; no: () => void; claim: () => void; crate: () => void; hammer: () => void };
  duel: Duel;
  save: () => void;
  changed: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
  calm: () => boolean;
  // true while something else has the screen (a pop-up, the tutorial, a menu)
  busy: () => boolean;
  inColony: () => boolean;
  enterColony: () => void;
  leaveColony: () => void;
  openMenu: () => void;
  closeMenu: () => void;
  openProfile: () => void;
}

const hours = (ms: number) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return {
    short: h ? (mm ? `${h}h ${String(mm).padStart(2, '0')}m` : `${h}h`) : `${mm}m`,
    spoken: h ? `${h} hour${h === 1 ? '' : 's'}${mm ? ` ${mm} minute${mm === 1 ? '' : 's'}` : ''}` : `${mm} minute${mm === 1 ? '' : 's'}`,
  };
};
const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
const stageName = (n: number) => COMMAND.stages[Math.max(1, Math.min(COMMAND.stages.length, n)) - 1].name;

export function initCommand(o: CommandDeps) {
  const { game } = o;
  const pop = document.getElementById('cc-pop') as HTMLDialogElement;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let tab: CommandTab = 'radar';
  // the rival picked on the radar
  let picked = '';
  let raiding = false;
  // the outposts as the server last gave them, and how the asking went
  let list: OutpostList | null = null;
  let listState: 'idle' | 'loading' | 'failed' | 'signed-out' = 'idle';
  let listAt = 0;
  let nameNote = '';
  let kit: MenuKit | null = null;
  let revealAsked = false;
  let synced = '';

  const token = () => game.s.board.token;
  const colonyName = () => game.s.cc.name || (game.s.board.name ? `${game.s.board.name}'s Colony` : 'Your Colony');

  // ---------------------------------------------------------------- pop-ups
  interface Action { label: string; primary?: boolean; go?: () => void }
  function show(title: string, lines: string[], actions: Action[], art?: HTMLElement) {
    if (pop.open) pop.close();
    (pop.querySelector('.cc-pop-art') as HTMLElement).replaceChildren(...(art ? [art] : []));
    (pop.querySelector('h2') as HTMLElement).textContent = title;
    (pop.querySelector('#cc-pop-text') as HTMLElement).replaceChildren(...lines.map((l) => Object.assign(document.createElement('p'), { textContent: l })));
    const row = pop.querySelector('.row-actions') as HTMLElement;
    row.replaceChildren(...actions.map((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = a.primary ? 'primary' : 'mini';
      b.textContent = a.label;
      b.onclick = () => {
        closePopup(pop);
        // after the pop-up has gone, so whatever opens next isn't closed with it
        setTimeout(() => a.go?.(), 280);
      };
      return b;
    }));
    pop.showModal();
  }

  function ondra(size = 72) {
    const c = makePilotPortrait('ondra', size, dpr);
    c.style.width = c.style.height = `${size}px`;
    return c;
  }

  // ---------------------------------------------------------------- the reveal
  // Signals come in once the fleet has reached COMMAND.fromSector: See It Now goes home and
  // plays the Command Center going up; Later leaves it for the next visit home.
  let wasHome = false;
  function pump() {
    const home = o.inColony();
    const arrived = home && !wasHome;
    wasHome = home;
    if (!game.commandWaiting() || o.scene().building() || pop.open || o.busy()) {
      // an arrival that couldn't be acted on yet still counts as one
      if (arrived) wasHome = false;
      return;
    }
    // put off with Later: it goes up on the next visit home
    if (revealAsked) {
      if (arrived) build(1);
      return;
    }
    revealAsked = true;
    o.log('cc-signal');
    show('Signals Detected', [
      'Your long-range antenna is picking up other colonies out there. Some are friendly. Some are raiders.',
      'Ondra wants to turn the Supply Depot into a Command Center.',
    ], [
      { label: 'See It Now', primary: true, go: () => { if (!o.inColony()) o.enterColony(); wasHome = true; build(1); } },
      { label: 'Later' },
    ]);
  }

  // Plays the Command Center going up to `stage`, then says what's new.
  function build(stage: number) {
    const scene = o.scene();
    if (scene.building()) return;
    revealAsked = true;
    o.closeMenu();
    scene.goTo(2);
    const first = stage === 1;
    o.speak(first ? 'Scaffolding goes up around the Supply Depot. Hammering, welding and dust: the Command Center is being built.' : `Upgrading to ${stageName(stage)}.`);
    o.sound.crate();
    scene.startBuild(stage, COMMAND.buildSeconds, () => {
      if (first) game.s.cc.stage = 1;
      o.sound.claim();
      o.save();
      o.changed();
      void sync();
      o.log('cc-built', { stage });
      if (first) {
        show('Command Center Online', [
          'Ondra: "Welcome to the Command Center. Everything the depot did, we still do, right here under Supplies."',
          '"The radar shows rival fleets in your class. Pick one and your ship and drones go out to fight theirs. Win, and you catch their rovers on the way home with the day\'s coins."',
          '"They can do the same to us. Raise Fortitude under Defence: it gives your fleet more health and makes it harder to hurt."',
        ], [{ label: 'Open Command Center', primary: true, go: () => { tab = 'radar'; o.openMenu(); } }, { label: 'Later' }], ondra());
      } else {
        const st = COMMAND.stages[stage - 1];
        show(`${st.name} Complete`, [`Fleet health in raids: ${pct(st.shield - 1)} more. Raids a day: ${RAID.perDay + st.raids}.${st.loot > 1 ? ` Raid pay: ${pct(st.loot - 1)} more.` : ''}`], [{ label: 'OK', primary: true }]);
      }
    }, o.sound.hammer);
  }

  // ---------------------------------------------------------------- the server
  // The colony as the server keeps it: its name and levels, the fleet other colonies will
  // duel, and what it earns a second while away (for the haul its rovers carry).
  function colonySnap(name = game.s.cc.name) {
    const c = game.s.cc;
    return {
      name, fort: c.tracks.fort, green: c.tracks.green, civ: c.tracks.civ, stage: c.stage, sector: game.s.maxSector, hidden: game.s.devUsed,
      power: game.fleetPower(), fleet: game.fleetLook(), rate: game.incomePerSecond(false) * game.perks().offline,
    };
  }

  // Tells the server how the colony stands, whenever that has changed.
  async function sync(force = false) {
    const c = game.s.cc;
    if (!token() || c.stage < 1) return;
    // a save changed with the Developer Panel is kept out of other colonies' sight
    const snap = colonySnap();
    const key = JSON.stringify({ ...snap, rate: 0 });
    if (!force && key === synced) return;
    try {
      const r = await call('colony', { body: { token: token(), ...snap } });
      if (r.status === 200) synced = key;
    } catch {
      // offline: sent with the next change
    }
  }

  // Raids lost since the game last asked: each dents the buffs and goes in the log.
  async function inbox() {
    if (!token() || game.s.cc.stage < 1 || !isOnline()) return;
    try {
      const r = await call('inbox', { body: { token: token() } });
      const raids = (r.status === 200 && Array.isArray(r.data.raids) ? r.data.raids : []) as RaidNote[];
      if (!raids.length) return;
      for (const n of raids) game.raided({ by: String(n.by), colony: String(n.colony), at: Number(n.at) * 1000, id: String(n.id), took: Math.max(0, Number(n.took) || 0) });
      landed(raids[raids.length - 1], raids.length);
    } catch {
      // offline: asked again later
    }
  }

  // A lost raid has landed: the shield shows it, and the player hears who it was.
  function landed(last: RaidNote, n: number) {
    o.save();
    o.changed();
    kit?.rerender();
    const who = n > 1 ? `${n} raiders beat your fleet. The last was ${last.by} of ${last.colony}.` : `${last.by} of ${last.colony} beat your fleet.`;
    const owed = game.s.cc.stolen;
    const tell = () => show('Your Colony Was Raided', [
      who,
      owed > 0 ? `They ambushed your rovers on the way home: your next offline earnings will be ${money(owed)} coins lighter, and never by more than ${pct(DUEL.stealCap)} of them.` : 'Your rovers got home safely this time.',
      `Your Greenhouse and Civilization bonuses are down ${pct(game.shieldDent())} until the forcefield heals. Raiders leave you alone for ${RAID.protectHours} hours.`,
    ], [
      { label: 'Raid Back', primary: true, go: () => { tab = 'defence'; if (!o.inColony()) o.enterColony(); o.openMenu(); } },
      { label: 'OK' },
    ]);
    // told as soon as nothing else has the screen
    const wait = () => {
      if (pop.open || raiding || o.duel.on() || o.busy()) setTimeout(wait, 1500);
      else tell();
    };
    wait();
  }

  async function loadOutposts(force = false) {
    if (!token()) {
      listState = 'signed-out';
      return;
    }
    if (listState === 'loading' || (!force && list && Date.now() - listAt < 60_000)) return;
    listState = 'loading';
    kit?.rerender();
    try {
      await sync(true);
      const r = await call('outposts', { query: { token: token() } });
      if (r.status !== 200 || !Array.isArray(r.data.outposts)) throw new Error(String(r.status));
      list = r.data as OutpostList;
      listAt = Date.now();
      listState = 'idle';
      if (!list.outposts.some((t) => t.id === picked)) picked = list.outposts[0]?.id ?? '';
    } catch {
      listState = 'failed';
    }
    kit?.rerender();
  }

  // ---------------------------------------------------------------- the raid
  // A repeatable number between 0 and 1 from a rival's id.
  const seedOf = (id: string, salt = 0) => {
    let h = 2166136261 + salt * 7919;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return ((h >>> 0) % 10007) / 10007;
  };

  // A drifting outpost's fleet, made up from its id: always the same for the same outpost.
  function driftLook(id: string): FleetLook {
    const ships = SHIP_SKINS.filter((k) => !HIDDEN_SKINS.has(k.id) && !k.price.finish && k.rarity !== 'legendary');
    const drones = DRONE_SKINS.filter((k) => !k.price.finish && k.rarity !== 'legendary');
    const ship = ships[Math.floor(seedOf(id, 1) * ships.length)];
    const drone = drones[Math.floor(seedOf(id, 2) * drones.length)];
    const n = Math.floor(seedOf(id, 3) * 3);
    return { skin: ship.id, pilot: PILOTS[Math.floor(seedOf(id, 4) * PILOTS.length)].id, drone: drone.id, drones: n, methods: [ship.method, ...Array(n).fill(drone.method)] };
  }

  const lookOf = (t: Outpost) => t.fleet ?? driftLook(t.id);
  const haulOf = (t: Outpost) => game.haulFor(t.owner ? t.haul ?? 0 : null, seedOf(t.id, 5) * 100);
  // How a rival's Fleet Power compares, in plain words.
  function verdict(t: Outpost): { text: string; cls: 'easy' | 'even' | 'hard' } {
    const gap = game.fleetPower() - t.power;
    if (gap >= 60) return { text: 'You are stronger', cls: 'easy' };
    if (gap <= -60) return { text: 'They are stronger', cls: 'hard' };
    return { text: 'Even fight', cls: 'even' };
  }

  // Flies a raid on `t`: the server opens it, the fleets duel in orbit, and the result comes
  // back here. A practice fight asks nobody and pays nothing.
  async function startRaid(t: Outpost, practice = false) {
    if (raiding || o.duel.on()) return;
    raiding = true;
    let id = 0;
    let target = t;
    if (!practice) {
      try {
        const r = await call('raid_start', { body: { token: token(), target: t.id } });
        if (r.status !== 200) {
          const why: Record<string, string> = {
            no_raids_left: 'You have no raids left for now.',
            raided_today: 'You already raided that colony today.',
            protected: 'That colony was just raided and is being left alone for now.',
            gone: 'That outpost has drifted out of range.',
          };
          o.sound.no();
          const msg = why[String(r.data.error)] ?? 'Couldn\'t start the raid. Try again in a moment.';
          o.speak(msg);
          o.toast(msg);
          raiding = false;
          void loadOutposts(true);
          return;
        }
        id = Number(r.data.raid);
        target = { ...t, ...(r.data.target as Outpost) };
      } catch {
        o.sound.no();
        o.speak('Couldn\'t reach the other colonies. Check your connection and try again.');
        o.toast('Couldn\'t reach the other colonies');
        raiding = false;
        return;
      }
    }
    const home = o.inColony();
    o.closeMenu();
    if (home) o.leaveColony();
    o.log('raid-start', { target: target.id, power: target.power, practice });
    // once the orbit view is back on screen
    setTimeout(() => {
      o.duel.start({ name: target.name, owner: target.owner, power: target.power, fort: target.fort, stage: target.stage, look: lookOf(target) },
        (r) => void endRaid(target, id, practice, r, home));
    }, home ? 500 : 50);
  }

  async function endRaid(t: Outpost, id: number, practice: boolean, r: DuelResult, home: boolean) {
    raiding = false;
    o.log(practice ? 'raid-practice-end' : 'raid-end', { target: t.id, won: r.won, left: Math.round(r.left), retreated: r.retreated });
    // back to the Command Center once the result has been read
    const back = () => {
      tab = 'radar';
      if (home && !o.inColony()) o.enterColony();
      if (home) o.openMenu();
    };
    if (practice) {
      show(r.won ? 'Practice Won' : 'Practice Lost', [
        r.won ? `You beat the practice fleet with ${Math.ceil(r.left)} seconds left.` : 'The practice fleet held.',
        'Practice fights pay nothing and use none of your raids.',
      ], [{ label: 'OK', primary: true, go: back }]);
      return;
    }
    let haul = r.won ? haulOf(t) : 0;
    try {
      const res = await call('raid_end', { body: { token: token(), raid: id, won: r.won } });
      if (r.won && res.status === 200 && t.owner) haul = game.haulFor(Number(res.data.haul) || 0);
    } catch {
      // offline at the finish: the win still pays, by the haul first shown
    }
    void loadOutposts(true);
    if (!r.won) {
      o.sound.no();
      show(r.retreated ? 'You Retreated' : 'The Raid Failed', [
        r.retreated ? `You pulled your fleet back from ${t.name}.` : `${t.name}'s fleet held you off.`,
        'More Fleet Power makes your fleet hit harder, and Fortitude gives it more health. Upgrade either and try again.',
      ], [{ label: 'OK', primary: true, go: back }]);
      return;
    }
    const loot = game.raidWon(haul);
    o.sound.claim();
    o.save();
    o.changed();
    o.toast([{ coin: `+${money(loot.coins + loot.haul)}` }, ...(loot.crystals ? [`+${loot.crystals} Eon Crystals`] : [])]);
    show('Raid Won!', [
      `You beat ${t.name}'s fleet with ${Math.ceil(r.left)} seconds left and caught their rovers on the way home.`,
      `From the rovers: ${money(loot.haul)} coins.`,
      `Your pay: ${money(loot.coins)} coins${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${RAID.parts} ${RARITY[loot.part].name} Parts for the Hangar.`,
    ], [{ label: 'Collect', primary: true, go: back }]);
  }

  // ---------------------------------------------------------------- the menu
  function head(k: MenuKit, text: string) {
    return k.el('h3', {}, text);
  }

  // The way back to the radar from one of the three views behind it.
  function backBar(k: MenuKit, title: string) {
    const bar = k.el('div', { cls: 'cc-back' });
    bar.append(k.button('cc-back', '← Radar', 'Back to the Command Center\'s radar', true, () => { tab = 'radar'; k.rerender(); }, 'mini'), k.el('h3', {}, title));
    return bar;
  }

  function ordersTab(body: HTMLElement, k: MenuKit) {
    body.append(backBar(k, 'Orders'));
    const orders = game.orders();
    const pay = game.orderPay();
    body.append(head(k, 'Today\'s Orders'));
    body.append(k.el('p', { cls: 'hint' }, 'Three orders a day: one for the fleet, one for the colony and one for the Command Center. New orders come at midnight.'));
    const rows = k.el('div', { cls: 'seed-list' });
    orders.forEach((od, i) => {
      const full = od.done >= od.def.need;
      const row = k.el('div', { cls: 'seed cc-order' + (od.claimed ? ' done' : '') });
      const bar = k.el('span', { cls: 'cc-bar' }, k.el('span', {}));
      (bar.firstChild as HTMLElement).style.width = `${Math.min(100, (od.done / od.def.need) * 100)}%`;
      bar.setAttribute('aria-hidden', 'true');
      row.append(k.el('span', { cls: 'seed-text' }, k.el('b', {}, od.def.text), bar, k.el('small', {}, od.claimed ? 'Done and paid' : `${od.done} of ${od.def.need}`)));
      row.append(k.button(`order-${i}`, od.claimed ? 'Claimed' : ['Claim ', ...k.coins(money(pay))],
        od.claimed ? `${od.def.text}: done and paid.` : full ? `Claim ${sayMoney(pay)} coins for ${od.def.text}.` : `${od.def.text}: ${od.done} of ${od.def.need} so far. Pays ${sayMoney(pay)} coins.`,
        full && !od.claimed, () => {
          const got = game.claimOrder(i);
          o.log('order-claimed', { id: od.def.id });
          k.after(`Order complete: ${sayMoney(got)} coins.`, { coin: `+${money(got)}` });
        }));
      rows.append(row);
    });
    body.append(rows);
    body.append(head(k, 'All Three Done'));
    const claimedAll = game.s.cc.orders.bonus;
    const part = RARITY[game.partRarity()].name;
    const bonus = k.el('div', { cls: 'reward cc-stage' + (claimedAll ? '' : ' next') });
    const n = orders.filter((od) => od.claimed).length;
    bonus.append(k.el('span', { cls: 'seed-text' }, k.el('b', {}, 'Commendation'), k.el('small', {}, `${ORDERS.bonusCrystals} Eon Crystals and ${ORDERS.bonusParts} ${part} Parts`), k.el('small', {}, claimedAll ? 'Collected. More orders tomorrow.' : `${n} of 3 orders claimed`)));
    bonus.append(k.button('order-bonus', claimedAll ? 'Collected' : 'Collect',
      claimedAll ? 'Commendation collected. More orders tomorrow.' : game.ordersBonusReady() ? `Collect your commendation: ${ORDERS.bonusCrystals} Eon Crystals and ${ORDERS.bonusParts} ${part} Parts.` : `Finish and claim all three orders for ${ORDERS.bonusCrystals} Eon Crystals and ${ORDERS.bonusParts} ${part} Parts. ${n} of 3 claimed.`,
      game.ordersBonusReady(), () => {
        const got = game.claimOrdersBonus()!;
        o.sound.claim();
        o.log('orders-bonus');
        k.after(`Commendation: ${got.crystals ? `${got.crystals} Eon Crystals and ` : ''}${ORDERS.bonusParts} ${RARITY[got.part].name} Parts.`, `Commendation collected!`);
      }, 'mini hot'));
    body.append(bonus);
  }

  function shieldTab(body: HTMLElement, k: MenuKit) {
    const now = Date.now();
    const dent = game.shieldDent(now);
    const down = game.shieldDown(now);
    body.append(backBar(k, 'Defence'));
    body.append(head(k, 'Forcefield'));
    const status = k.el('div', { cls: 'reward cc-status' + (down ? ' down' : '') });
    const lastAt = game.s.cc.log[0]?.at ?? 0;
    const line = down
      ? `Down after a raid. Raiders leave you alone for ${hours(lastAt + RAID.protectHours * 3600e3 - now).short}.`
      : 'Holding. Raiders can try their luck.';
    const dentLine = dent > 0 ? `Greenhouse and Civilization bonuses are down ${pct(dent)} while it heals.` : 'All bonuses at full strength.';
    status.append(k.el('span', { cls: 'seed-text' }, k.el('b', {}, down ? 'Forcefield Down' : 'Forcefield Holding'), k.el('small', {}, line), k.el('small', {}, dentLine)));
    const fix = game.repairPrice(now);
    if (fix !== null) {
      status.append(k.button('repair', ['Repair ', ...k.coins(money(fix))], `Repair the forcefield for ${sayMoney(fix)} coins. The bonuses come back to full straight away.`, game.s.credits >= fix, () => {
        game.repairShield();
        o.log('shield-repair');
        k.after('Forcefield repaired. All bonuses are back to full.', 'Forcefield repaired');
      }));
    }
    body.append(status);
    body.append(head(k, 'Shield Tracks'));
    body.append(k.el('p', { cls: 'hint' }, `Fortitude toughens your fleet in raids, attacking or defending. Greenhouse and Civilization help the colony only, and a lost defence dents them until the forcefield heals.`));
    const cards = k.el('div', { cls: 'seed-list' });
    for (const id of ['fort', 'green', 'civ'] as ShieldTrack[]) {
      const t = SHIELD.tracks[id];
      const lv = game.s.cc.tracks[id];
      const price = game.trackPrice(id);
      const buff = game.trackBuff(id, now) - 1;
      // what the track gives now, in plain numbers
      const gives = id === 'fort'
        ? `Fleet health in raids +${pct(DUEL.fortHp * lv)}. Damage taken in raids ${pct(Math.min(DUEL.resistCap, DUEL.fortResist * lv))} less.`
        : id === 'green' ? `Plants grow ${pct(buff)} faster and harvests are worth ${pct(buff)} more.`
          : `Trades pay ${pct(buff)} more and residents ask again ${pct(buff)} sooner.`;
      const step = id === 'fort' ? `Next level: +${pct(DUEL.fortHp)} health${DUEL.fortResist * lv < DUEL.resistCap ? ` and ${pct(DUEL.fortResist)} less damage` : ''}` : `Next level: +${pct(SHIELD.perLevel)} more`;
      const row = k.el('div', { cls: 'seed cc-track' });
      row.append(k.el('span', { cls: 'seed-text' },
        k.el('b', {}, `${t.name} · Level ${lv}`),
        k.el('small', {}, gives),
        k.el('small', {}, price === null ? 'Fully upgraded' : step)));
      row.append(k.button(`track-${id}`, price === null ? 'Max' : ['Upgrade ', ...k.coins(money(price))],
        price === null ? `${t.name} is fully upgraded. ${gives}` : `Upgrade ${t.name} to level ${lv + 1} for ${sayMoney(price)} coins. ${gives}`,
        price !== null && game.s.credits >= price, () => {
          game.buyTrack(id);
          o.log('shield-track', { id, level: lv + 1 });
          void sync();
          k.after(`${t.name} is now level ${lv + 1}.`, `${t.name} level ${lv + 1}`);
        }));
      cards.append(row);
    }
    body.append(cards);

    body.append(head(k, 'Raided You'));
    const log = game.s.cc.log;
    if (!log.length) body.append(k.el('p', { cls: 'hint' }, 'Nobody has beaten your fleet. Keep Fortitude high and it stays that way.'));
    else {
      const left = list?.left ?? (token() ? 1 : 0);
      const ul = k.el('div', { cls: 'seed-list' });
      for (const n of log) {
        const row = k.el('div', { cls: 'seed cc-outpost' });
        row.append(k.el('span', { cls: 'seed-text' }, k.el('b', {}, n.colony), k.el('small', {}, `${n.by} · ${hours(now - n.at).short} ago`),
          ...(n.took ? [k.el('small', {}, 'Took ', ...k.coins(money(n.took)), ' from your rovers')] : [])));
        if (n.id.startsWith('p')) {
          row.append(k.button(`back-${n.id}-${n.at}`, 'Raid Back', left > 0 ? `Raid ${n.colony} back` : 'You have no raids left for now.', left > 0,
            () => void startRaid({ id: n.id, name: n.colony, owner: n.by, fort: 0, stage: 1, power: game.fleetPower(), fleet: null, haul: null }), 'mini hot'));
        }
        ul.append(row);
      }
      body.append(ul);
    }
    buildingPart(body, k);
    namePart(body, k);
  }

  // Where the rivals sit on the radar, as percentages of its width and height.
  const BLIP_AT = [[32, 29], [68, 29], [20, 62], [80, 62], [50, 81]];

  // The Command Center's home: who you are, the radar of rivals, the one picked, and the
  // buttons to the other three views.
  function radarView(body: HTMLElement, k: MenuKit) {
    const c = game.s.cc;
    const now = Date.now();
    const power = game.fleetPower();
    const cls = raidClass(power);
    const down = game.shieldDown(now);
    const strip = k.el('div', { cls: 'cc-strip' });
    const cell = (a: string, b: string) => k.el('p', {}, k.el('b', {}, a), k.el('small', {}, b));
    strip.append(
      cell(colonyName(), stageName(c.stage)),
      cell(`${cls.name} Class`, `Fleet Power ${fmt(power)}`),
      cell(down ? 'Shield: Down' : 'Shield: Holding', game.shieldDent(now) > 0 ? `Bonuses down ${pct(game.shieldDent(now))}` : 'All bonuses at full'),
      cell(list ? `Raids Left: ${list.left}` : 'Raids', list ? (list.left > 0 ? `Of ${list.limit} a day` : `Next in ${hours(Math.max(0, list.nextAt * 1000 - now)).short}`) : token() ? 'Scanning…' : 'Sign in to raid'),
    );
    body.append(strip);

    const rivals = token() && list ? list.outposts.slice(0, BLIP_AT.length) : [];
    const scope = k.el('div', { cls: 'cc-scope' + (o.calm() ? ' still' : '') });
    scope.append(k.el('i', { cls: 'cc-ring a' }), k.el('i', { cls: 'cc-ring b' }), k.el('i', { cls: 'cc-cross' }), k.el('i', { cls: 'cc-sweep' }), k.el('span', { cls: 'cc-you' }, 'You'));
    scope.setAttribute('role', 'group');
    scope.setAttribute('aria-label', 'Radar: rivals in your class');
    rivals.forEach((t, i) => {
      const v = verdict(t);
      const b = k.button(`blip-${t.id}`, [k.el('u', {}), k.el('span', {}, t.name), k.el('small', {}, fmt(t.power))],
        `${t.name}, ${t.owner ? `${t.owner}'s colony` : 'a drifting outpost'}. Fleet Power ${fmt(t.power)}. ${v.text}.${t.id === picked ? ' Picked.' : ''}`, true, () => {
          picked = t.id;
          o.speak(`${t.name} picked. ${v.text}.`);
          k.rerender();
        }, `cc-blip ${v.cls}${t.id === picked ? ' on' : ''}`);
      b.style.left = `${BLIP_AT[i][0]}%`;
      b.style.top = `${BLIP_AT[i][1]}%`;
      b.setAttribute('aria-pressed', String(t.id === picked));
      scope.append(b);
    });
    body.append(scope);

    const card = k.el('div', { cls: 'cc-rival' });
    if (!token()) {
      card.append(k.el('p', {}, 'Raids are fought between real colonies, so you need an account. Sign in or make one on your Profile.'),
        k.button('raid-profile', 'Open Profile', 'Open your Profile to sign in', true, () => { o.closeMenu(); o.openProfile(); }, 'mini'));
    } else if (!list && listState !== 'failed') {
      card.append(k.el('p', {}, 'Scanning for rival fleets…'));
      void loadOutposts();
    } else if (!list) {
      card.append(k.el('p', { cls: 'cc-warn' }, 'Couldn’t reach the other colonies. Check your connection and try again.'),
        k.button('raid-retry', 'Try Again', 'Scan for rivals again', true, () => void loadOutposts(true), 'mini'));
    } else {
      void loadOutposts();
      const t = rivals.find((x) => x.id === picked) ?? rivals[0];
      if (!t) card.append(k.el('p', {}, 'No rivals in range right now.'));
      else {
        const v = verdict(t);
        const loot = game.raidLoot(now);
        const haul = haulOf(t);
        card.append(
          k.el('b', { cls: 'cc-rival-name' }, t.name),
          k.el('p', {}, `${t.owner ? `${t.owner}'s colony` : 'Drifting outpost'} · Power ${fmt(t.power)} · ${v.text}`),
          k.button('raid-go', `Raid ${t.name}`,
            list.left > 0 ? `Raid ${t.name}. ${v.text}. Their rovers carry ${sayMoney(haul)} coins, and a win also pays ${sayMoney(loot.coins)} coins${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${RAID.parts} ${RARITY[loot.part].name} Parts.` : 'You have no raids left for now.',
            list.left > 0, () => void startRaid(t), 'primary cc-raid-go'),
          k.el('p', {}, `Fortitude ${t.fort} · ${stageName(t.stage)} · ${lookOf(t).drones ? `${lookOf(t).drones} drone${lookOf(t).drones > 1 ? 's' : ''}` : 'no drones'}`),
          k.el('p', {}, 'Rovers carry ', ...k.coins(money(haul)), '. A win also pays ', ...k.coins(money(loot.coins)), `${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${RAID.parts} ${RARITY[loot.part].name} Parts.`));
      }
      card.append(k.el('small', {}, `New rivals come into range in ${hours(Math.max(0, list.changeAt * 1000 - now)).short}.`));
    }
    if (game.s.devUsed) card.append(k.el('small', {}, 'This save was changed with the Developer Panel, so it only meets drifting outposts and stays off the boards.'));
    card.append(k.button('raid-practice', 'Practice Fight', 'Fly a practice fight against a fleet as strong as yours. It pays nothing and uses none of your raids.', true,
      () => void startRaid(practiceFoe(0), true), 'mini'));
    body.append(card);

    const orders = game.orders();
    const claimable = orders.filter((od) => od.done >= od.def.need && !od.claimed).length;
    const dock = k.el('div', { cls: 'cc-dock' });
    const go = (id: CommandTab, name: string, note: string, about: string) => {
      const b = k.button(`cc-go-${id}`, [k.el('span', {}, name), k.el('small', {}, note)], `${name}: ${about}. ${note}.`, true, () => {
        tab = id;
        body.scrollTop = 0;
        k.rerender();
      }, `cc-go ${id}`);
      dock.append(b);
    };
    go('defence', 'Defence', down ? 'Shield Down' : `Fortitude ${c.tracks.fort}`, 'shield tracks, repairs, who raided you and the building');
    go('orders', 'Orders', claimable ? `${claimable} to Claim` : `${orders.filter((od) => od.claimed).length} of 3 Done`, 'today\'s three orders and their rewards');
    go('supplies', 'Supplies', 'Trades and Rewards', 'the trading post, daily supplies and rations');
    body.append(dock);
  }

  // A copy of the player's own fleet to practise on, `edge` Fleet Power above it.
  function practiceFoe(edge: number): Outpost {
    return { id: 'practice', name: 'Practice Fleet', owner: '', fort: game.s.cc.tracks.fort, stage: Math.max(1, game.s.cc.stage), power: game.fleetPower() + edge, fleet: game.fleetLook(), haul: null };
  }

  function namePart(body: HTMLElement, k: MenuKit) {
    const c = game.s.cc;
    body.append(head(k, 'Colony Name'));
    body.append(k.el('p', { cls: 'hint' }, 'Other colonies see this name when you raid them and on the leaderboards.'));
    body.append(k.el('p', { cls: 'hint cc-note' }, colonyName()));
    const form = k.el('form', { cls: 'cc-name' });
    const input = k.el('input', { type: 'text', maxLength: COMMAND.nameMax, value: c.name, autocomplete: 'off' });
    input.id = 'cc-name-input';
    input.dataset.key = 'cc-name';
    input.setAttribute('aria-label', `Colony name, 3 to ${COMMAND.nameMax} letters, digits or spaces`);
    input.placeholder = game.s.board.name ? `${game.s.board.name}'s Colony` : 'Colony name';
    const save = k.el('button', { type: 'submit', cls: 'mini buy' }, 'Save');
    form.append(input, save);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const name = input.value.replace(/\s+/g, ' ').trim();
      if (name && !/^[A-Za-z0-9_' ]{3,20}$/.test(name)) {
        nameNote = `Use 3 to ${COMMAND.nameMax} letters, digits or spaces.`;
      } else if (!token()) {
        c.name = name;
        nameNote = 'Saved on this device. Sign in on your Profile for other colonies to see it.';
      } else {
        try {
          const r = await call('colony', { body: { token: token(), ...colonySnap(name) } });
          if (r.status === 200) {
            c.name = name;
            synced = '';
            nameNote = name ? `Your colony is now ${name}.` : 'Back to the usual name.';
          } else nameNote = r.data.error === 'blocked_name' ? 'That name isn\'t allowed. Try another.' : `Use 3 to ${COMMAND.nameMax} letters, digits or spaces.`;
        } catch {
          nameNote = 'Couldn\'t reach your account. Check your connection and try again.';
        }
      }
      o.save();
      o.speak(nameNote);
      k.rerender();
    };
    body.append(form);
    if (nameNote) body.append(k.el('p', { cls: 'hint cc-note' }, nameNote));
    body.append(head(k, 'Your Record'));
    const dl = k.el('dl', { cls: 'p-stats cc-record' });
    for (const [a, b] of [['Raids Won', fmt(c.won)], ['Times Raided', fmt(c.log.length)], ['Fleet Power', fmt(game.fleetPower())]]) {
      dl.append(k.el('div', { cls: 'p-stat' }, k.el('dt', {}, a), k.el('dd', {}, b)));
    }
    body.append(dl);
    body.append(k.el('p', { cls: 'hint' }, 'The raid and Fortitude leaderboards are on your Profile.'));
    body.append(k.button('open-boards', 'Open Leaderboards', 'Open your Profile and its leaderboards', true, () => { o.closeMenu(); o.openProfile(); }, 'mini'));
  }

  function buildingPart(body: HTMLElement, k: MenuKit) {
    const c = game.s.cc;
    body.append(head(k, 'Command Center'));
    const st = COMMAND.stages[c.stage - 1];
    const card = k.el('div', { cls: 'reward cc-stage' });
    card.append(k.el('span', { cls: 'seed-text' },
      k.el('b', {}, `Stage ${c.stage} of ${COMMAND.stages.length}: ${st.name}`),
      k.el('small', {}, `Fleet health in raids: +${pct(st.shield - 1)}`),
      k.el('small', {}, `Raids a day: ${RAID.perDay + st.raids}`),
      k.el('small', {}, `Raid pay: +${pct(st.loot - 1)}`)));
    body.append(card);
    const next = COMMAND.stages[c.stage];
    const price = game.stagePrice();
    if (next && price !== null) {
      const up = k.el('div', { cls: 'reward cc-stage next' });
      up.append(k.el('span', { cls: 'seed-text' },
        k.el('b', {}, `Next: ${next.name}`),
        k.el('small', {}, `Fleet health in raids: +${pct(next.shield - 1)}`),
        k.el('small', {}, `Raids a day: ${RAID.perDay + next.raids}`),
        k.el('small', {}, `Raid pay: +${pct(next.loot - 1)}`)));
      up.append(k.button('cc-build', ['Build ', ...k.coins(money(price))], `Build ${next.name} for ${sayMoney(price)} coins. Fleet health in raids plus ${pct(next.shield - 1)}, ${RAID.perDay + next.raids} raids a day${next.loot > 1 ? `, raid pay plus ${pct(next.loot - 1)}` : ''}.`,
        game.s.credits >= price, () => {
          const to = c.stage + 1;
          if (!game.buildStage()) return;
          // started before anything redraws, so the scene shows the stage it had until the
          // crews have covered it
          build(to);
          o.save();
        }));
      body.append(up);
    } else body.append(k.el('p', { cls: 'hint' }, 'The Command Center is fully built.'));
  }

  // the first look for raids, then every few minutes while the game is on screen
  setTimeout(() => void inbox(), 6000);
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      void inbox();
      // a fresh report also tells the server the colony is being played
      void sync(true);
    }
  }, 5 * 60_000);

  return {
    active: () => game.s.cc.stage >= 1,
    colonyName,
    tab: () => tab,
    setTab(t: CommandTab) {
      tab = t;
      if (t === 'radar') void loadOutposts();
    },
    // what the open view shows, in brief: the menu is rebuilt when this changes
    signature(): string {
      const c = game.s.cc;
      const now = Date.now();
      return [tab, picked, JSON.stringify(c.orders), c.stage, c.name, JSON.stringify(c.tracks), c.hits.length, c.log.length, c.won, game.shieldDown(now), Math.round(game.shieldDent(now) * 200),
        (['green', 'civ', 'fort'] as ShieldTrack[]).map((id) => { const p = game.trackPrice(id); return p === null ? 'max' : game.s.credits >= p; }).join(','),
        game.stagePrice() !== null && game.s.credits >= game.stagePrice()!, listState, listAt, nameNote, !!token(), game.fleetPower(), Math.floor(now / 60000)].join('|');
    },
    // builds a view other than Supplies
    render(body: HTMLElement, k: MenuKit) {
      kit = k;
      if (tab === 'orders') ordersTab(body, k);
      else if (tab === 'defence') shieldTab(body, k);
      else radarView(body, k);
    },
    // the bar that leads back to the radar, for the Supplies view (stations.ts)
    backBar(k: MenuKit) {
      kit = k;
      return backBar(k, 'Supplies');
    },
    dueling: () => raiding || o.duel.on(),
    pump,
    sync,
    // a game event, counted towards today's orders
    note(key: string, data?: Record<string, unknown>) {
      for (const def of game.orderNote(key, data)) {
        o.toast(`Order done: ${def.text}`);
        o.speak(`Order done: ${def.text}. Claim it at the Command Center.`);
      }
    },
    stageName,
    // the shield over the colony shows faint while it is down
    shieldLook: () => (game.shieldDown() ? 0.3 : 1),
    // Developer Panel: a raid flown against a made-up outpost, and a raid landing on this colony
    practiceRaid: (edge = 0) => void startRaid(practiceFoe(edge), true),
    fakeRaided() {
      const note = { by: 'Test Raider', colony: 'Testing Grounds', at: Date.now(), id: 'practice', took: game.bigPay() * DUEL.haulMin };
      game.raided(note);
      landed(note, 1);
    },
    replayBuild(stage: number) {
      if (!o.inColony()) o.enterColony();
      if (stage === 1) {
        game.s.cc.stage = 0;
        o.scene().setStage(0);
      }
      setTimeout(() => build(stage), 600);
    },
  };
}
export type Command = ReturnType<typeof initCommand>;
