// The Command Center: the Supply Depot rebuilt once signals from other colonies come in. This
// holds its reveal, its screen (a tab bar over four views: the radar of rivals, Defence, Orders
// and Supplies; Supplies is the depot's own menu, in stations.ts), the raids it flies (the
// duel itself is duel.ts) and the talk with the account server about colonies and raids. Rules
// and numbers live in COMMAND, SHIELD, RAID and DUEL (balance.ts).
import type { CratePrize, FleetLook, Game, RaidNote } from './game';
import type { ColonyScene } from './colonyScene';
import type { Duel, DuelResult } from './duel';
import { keepLinesFit } from './fitLine';
import { rudeName } from './names';
import { CLASS_NAMES, COMMAND, DREAD, DRONE_SKINS, DUEL, HIDDEN_SKINS, MEDALS, Medal, ORDERS, PILOTS, RAID, RARITY, Rarity, SHIELD, SHIP_SKINS, ShieldTrack, TACTICS, TACTIC_IDS, Tactic, isTactic, isBounty, classBonus, raidClass, raidCondition, tidyPrice } from './balance';
import { fmt, money, sayMoney } from './format';
import { call } from './leaderboard';
import { closePopup } from './popups';
import { warp } from './warp';
import { isOnline } from './net';
import { makePilotPortrait } from './pilotPortrait';
import { makeDrone, makeShip } from './art';
import { drawPart } from './partArt';
import { drawCropIcon } from './cropArt';
import { RAID_CRATE_ART } from './crateShow';
import { mountSky } from './modSky';
import { MOD_LOGO, dreadLogo } from './modArt';
import type { ToastPart } from './toastPart';

// true in the builds for Google Play and the App Store (vite --mode store), which have no
// Practice Fight
declare const __STORE__: boolean;

// The screen's views, one per tab. The radar is home.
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
export interface Outpost { id: string; name: string; owner: string; fort: number; stage: number; power: number; fleet: FleetLook | null; haul: number | null; tactic?: string }
interface OutpostList { outposts: Outpost[]; left: number; limit: number; nextAt: number; changeAt: number }
// The weekly dreadnought as the account server reports it for this player. `max` and `hull` are
// the shared hull and what is left of it, `mine` the Hull Damage this player has scored this
// week; times are in seconds. `bounty` is set while a felled dreadnought's bounty waits.
interface DreadState { name: string; max: number; hull: number; mine: number; strikes: number; struckToday: boolean; nextAt: number; endsAt: number; felled: number; crew: number; bounty: boolean; bountyName: string; claimed?: string[] }
const isDread = (d: unknown): d is DreadState => {
  const v = d as DreadState;
  return !!v && typeof v.name === 'string' && Number.isFinite(v.max) && v.max > 0 && Number.isFinite(v.hull) && Number.isFinite(v.mine);
};

export interface CommandDeps {
  game: Game;
  scene: () => ColonyScene;
  speak: (t: string) => void;
  toast: (t: ToastPart | ToastPart[]) => void;
  // runs once the player is looking at orbit with nothing open over it
  inOrbit: (show: () => void) => void;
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
// A wait of two days or more, in days and hours; anything shorter as `hours` has it.
const span = (ms: number) => {
  if (ms < 48 * 3600e3) return hours(ms);
  const h = Math.ceil(ms / 3600e3);
  const d = Math.floor(h / 24);
  const hh = h % 24;
  return { short: hh ? `${d}d ${hh}h` : `${d}d`, spoken: `${d} days${hh ? ` ${hh} hour${hh === 1 ? '' : 's'}` : ''}` };
};
const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
const stageName = (n: number) => COMMAND.stages[Math.max(1, Math.min(COMMAND.stages.length, n)) - 1].name;

export function initCommand(o: CommandDeps) {
  const { game } = o;
  const pop = document.getElementById('cc-pop') as HTMLDialogElement;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let tab: CommandTab = 'radar';
  // the rival whose preview is open, or was last
  let picked = '';
  // the preview over the radar: one rival's fleet, or the weekly dreadnought
  const view = document.getElementById('cc-view') as HTMLDialogElement;
  let viewing: 'rival' | 'dread' | null = null;
  let raiding = false;
  // the outposts as the server last gave them, and how the asking went
  let list: OutpostList | null = null;
  let listState: 'idle' | 'loading' | 'failed' | 'signed-out' = 'idle';
  let listAt = 0;
  let dread: DreadState | null = null;
  let dreadLoad: 'idle' | 'loading' | 'failed' = 'idle';
  let dreadAt = 0;
  let claiming = false;
  let nameNote = '';
  // a raid is waiting for the colony's first name: saving it goes back to the rival picked
  let raidWaits = false;
  // what is typed in the colony name box, kept while the menu redraws; null until it is touched
  let nameDraft: string | null = null;
  // whether the list of every class is dropped open under the status strip
  let classOpen = false;
  // the new name waiting for its confirming second tap, and when that runs out
  let renameArmed: { name: string; until: number } | null = null;
  let kit: MenuKit | null = null;
  let revealAsked = false;
  // how much stronger than the player's own fleet the practice fleet is, in Fleet Power
  let practiceEdge = 0;
  let synced = '';

  const token = () => game.s.board.token;
  // an unnamed colony goes by its owner: "<player>'s Colony" where that fits a name's length
  const colonyName = () => {
    const owner = game.s.board.name;
    return game.s.cc.name || (!owner ? 'Your Colony' : `${owner}'s Colony`.length <= COMMAND.nameMax ? `${owner}'s Colony` : owner);
  };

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
      power: game.fleetPower(), fleet: game.fleetLook(), rate: game.incomePerSecond(false) * game.perks().offline, tactic: c.tactic,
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

  // Online fights are flown by a whole fleet: the ship with both drones beside it, each armed.
  const fleetReady = () => game.fleetLook().drones >= RAID.drones;
  // What is missing from a fleet that is not ready, in a sentence.
  const fleetNeeds = () => (game.s.drones < RAID.drones
    ? `Unlock ${game.droneName(game.s.drones + 1)} in the Hangar to open the radar.`
    : 'Give each drone a weapon in the Hangar to open the radar.');
  // Says why a fight can't start when the fleet is not ready; true when it was.
  function fleetOk(): boolean {
    if (fleetReady()) return true;
    const msg = `Raids need your ship and both drones. ${fleetNeeds()}`;
    o.sound.no();
    o.speak(msg);
    o.toast(msg);
    return false;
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
      { label: 'Raid Back', primary: true, go: () => void startRaid(raidBackFoe(last), !isPlayer(last.id)) },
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
    } catch {
      listState = 'failed';
    }
    kit?.rerender();
  }

  // The dreadnought is asked after at most once a minute, whether or not the last try worked.
  // Server calls about a raid or a strike, given up after RAID.netWait seconds.
  const ask = (action: string, init?: Parameters<typeof call>[1]) => call(action, init, false, RAID.netWait * 1000);

  // Pays any dreadnought bounty the server has marked as claimed and this save has not been
  // paid yet. Says whether anything was paid.
  function settle(d: DreadState): boolean {
    const due = (Array.isArray(d.claimed) ? d.claimed : []).filter((w) => typeof w === 'string' && !game.s.cc.bounties.includes(w));
    for (const week of due) {
      const loot = game.dreadBounty(week);
      o.log('dread-bounty', { coins: loot.coins, crystals: loot.crystals, parts: loot.parts });
      o.toast([{ coin: `+${money(loot.coins)}` }, ...(loot.crystals ? [`+${loot.crystals} Eon Crystals`] : []), `+${loot.parts} ${RARITY[loot.part].name} Parts`]);
      o.speak(`Bounty collected: ${sayMoney(loot.coins)} coins${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${loot.parts} ${RARITY[loot.part].name} Parts.`);
    }
    if (!due.length) return false;
    o.sound.claim();
    o.save();
    o.changed();
    return true;
  }

  async function loadDread(force = false) {
    if (!token() || dreadLoad === 'loading' || (!force && Date.now() - dreadAt < 60_000)) return;
    dreadLoad = 'loading';
    try {
      const r = await call('dread', { query: { token: token() } });
      if (r.status !== 200 || !isDread(r.data)) throw new Error(String(r.status));
      dread = r.data;
      dreadLoad = 'idle';
      settle(dread);
    } catch {
      dreadLoad = 'failed';
    }
    dreadAt = Date.now();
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
    const n = RAID.drones;
    return { skin: ship.id, pilot: PILOTS[Math.floor(seedOf(id, 4) * PILOTS.length)].id, drone: drone.id, drones: n, methods: [ship.method, ...Array(n).fill(drone.method)] };
  }

// a real player's colony, as the server names it ("p" and the player's number)
  const isPlayer = (id: string) => /^p\d+$/.test(id);
  const lookOf = (t: Outpost) => t.fleet ?? driftLook(t.id);
  // how a rival's fleet fights: what its colony chose, or one picked from its id
  const tacticOf = (t: Outpost): Tactic => (isTactic(t.tactic) ? t.tactic : TACTIC_IDS[Math.floor(seedOf(t.id, 6) * TACTIC_IDS.length)]);
  // what a win over `t` brings home from its rovers, at the fight's pay rate
  // what launching a raid costs today, spoken
  const launchText = () => { const n = game.raidCost(); return n ? `Launching costs ${n} Eon Crystals.` : 'Launching is free today.'; };
  const haulOf = (t: Outpost, server?: number) => tidyPrice(game.haulFor(server ?? (t.owner ? t.haul ?? 0 : null), seedOf(t.id, 5) * 100) * game.raidOdds(t).rate);
  // a pay rate as the card shows it: "1.9x"
  const rateText = (rate: number) => `${Math.round(rate * 10) / 10}x`;
  // How a fight with a rival should go, in plain words (Game.raidOdds weighs it).
  function verdict(t: Outpost): { text: string; tag: string; cls: 'easy' | 'even' | 'hard' } {
    const kind = game.raidOdds(t).kind;
    if (kind === 'easy') return { text: 'You are stronger', tag: 'You\'re Stronger', cls: 'easy' };
    if (kind === 'hard') return { text: 'They are stronger', tag: 'They\'re Stronger', cls: 'hard' };
    return { text: 'Even fight', tag: 'Even Fight', cls: 'even' };
  }

  // Flies a raid on `t`: the server opens it, the fleets duel in orbit, and the result comes
  // back here. A practice fight asks nobody and pays nothing.
  async function startRaid(t: Outpost, practice = false) {
    if (raiding || o.duel.on() || !fleetOk()) return;
    raiding = true;
    let id = 0;
    let target = t;
    let paid = 0;
    if (!practice && !game.s.cc.name) {
      const msg = 'Name your colony before your first raid.';
      o.sound.no();
      o.speak(msg);
      o.toast(msg);
      raiding = false;
      dropView();
      raidWaits = true;
      tab = 'defence';
      o.openMenu();
      window.setTimeout(() => {
        const input = document.getElementById('cc-name-input');
        input?.scrollIntoView({ block: 'center' });
        input?.focus();
      }, 400);
      return;
    }
    if (!practice) {
      const cost = game.raidCost();
      if (cost > game.s.crystals) {
        const msg = `Launching a raid costs ${cost} Eon Crystals. You have ${fmt(game.s.crystals)}.`;
        o.sound.no();
        o.speak(msg);
        o.toast(msg);
        raiding = false;
        return;
      }
      try {
        // the server checks the fleet it has on record, so it hears of any change first
        await sync();
        const r = await ask('raid_start', { body: { token: token(), target: t.id } });
        if (r.status !== 200) {
          const why: Record<string, string> = {
            no_raids_left: 'You have no raids left for now.',
            raided_today: 'You already raided that colony today.',
            protected: 'That colony was just raided and is being left alone for now.',
            gone: 'That outpost has drifted out of range.',
            fleet_short: 'Raids need your ship and both drones, each with a weapon.',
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
        // the raid and its launch cost are spent as soon as it starts, whatever the fight does
        if (list) list.left = Math.max(0, list.left - 1);
        if (game.payRaid()) paid = cost;
        o.save();
        o.changed();
      } catch {
        o.sound.no();
        o.speak('Couldn\'t reach the other colonies. Check your connection and try again.');
        o.toast('Couldn\'t reach the other colonies');
        raiding = false;
        return;
      }
    }
    const home = o.inColony();
    o.log('raid-start', { target: target.id, power: target.power, practice });
    // the starfield covers the jump out to the fight, and opens on the two fleets
    const go = () => {
      dropView();
      o.closeMenu();
      if (home) o.leaveColony();
      o.duel.start({ name: target.name, owner: target.owner, power: target.power, fort: target.fort, stage: target.stage, look: lookOf(target), tactic: tacticOf(target) },
        (r) => void endRaid(target, id, practice, r, home, paid));
    };
    if (!warp(null, practice ? 'Practice Fight' : `Raiding ${target.name}`, 'i-bolt', o.calm(), go)) go();
  }

  // ---------------------------------------------------------------- the raid report
  // Shown over the battlefield once a fight ends: a badge and the result, what the win paid as
  // big tiles, the fight in three figures and one line of advice. Closing it warps back to
  // wherever the raid was started from.
  const rep = document.getElementById('raid-report') as HTMLDialogElement;
  let repGo: () => void = () => {};
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.append(...kids);
    return n;
  };
  const ico = (html: string) => {
    const i = node('span', 'rr-ico');
    i.setAttribute('aria-hidden', 'true');
    i.innerHTML = html;
    return i;
  };
  const useArt = (id: string) => ico(`<svg><use href="#${id}"/></svg>`);
  // a crafting part of one rarity, drawn as the Hangar draws it
  function partArt(rarity: Rarity) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const c = document.createElement('canvas');
    c.width = c.height = 34 * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawPart(g, rarity, 17, 17, 14);
    const i = node('span', 'rr-ico', c);
    i.setAttribute('aria-hidden', 'true');
    return i;
  }
  // one prize: its picture, the amount and what it is
  // `count` is the amount and how to write a part of it while it counts up
  type Prize = { icon: HTMLElement; value: string; spoken?: string; label: string; count: { to: number; show: (n: number) => string } };
  // `medals` are the ones this win earned, `crates` the three sealed crates to pick from.
  // `figures` and `result` stand in for the raid's own three figures and its won or lost look.
  type Report = { title: string; sub: string; badge: [art: string, tone: string]; tag: [text: string, tone: string]; prizes: Prize[]; note: string; button: string; medals?: Medal[]; crates?: CratePrize[]; figures?: [string, string][]; result?: 'won' | 'lost' };
  // The report's show. Everything comes in one after another; a win also gets turning rays
  // behind the trophy, two bursts of sparks, twinkling stars and prizes that count up. With
  // reduced motion (`calm`) it all stands still, complete.
  const SPARKS = { n: 16, hues: ['#ffd166', '#7df2d5', '#fff', '#ff9a8a', '#b9a6ff'], stars: 7, countMs: 900 };
  let counting = 0;
  function celebrate(won: boolean, prizes: Prize[]) {
    const fx = rep.querySelector('.rr-fx') as HTMLElement;
    const calm = o.calm();
    rep.classList.toggle('calm', calm);
    fx.replaceChildren();
    cancelAnimationFrame(counting);
    if (calm) return;
    if (won) {
      fx.append(node('i', 'rr-rays'));
      for (let burst = 0; burst < 2; burst++) {
        for (let i = 0; i < SPARKS.n; i++) {
          const s = node('i', 'rr-spark');
          s.style.setProperty('--a', `${(360 / SPARKS.n) * (i + burst / 2) + Math.random() * 14}deg`);
          s.style.setProperty('--d', `${70 + Math.random() * 90 + burst * 30}px`);
          s.style.setProperty('--w', `${4 + Math.random() * 5}px`);
          s.style.setProperty('--at', `${250 + burst * 380 + Math.random() * 120}ms`);
          s.style.background = SPARKS.hues[(i + burst) % SPARKS.hues.length];
          fx.append(s);
        }
      }
      for (let i = 0; i < SPARKS.stars; i++) {
        const s = node('i', 'rr-star');
        s.style.left = `${8 + Math.random() * 84}%`;
        s.style.top = `${4 + Math.random() * 150}px`;
        s.style.setProperty('--at', `${600 + Math.random() * 1800}ms`);
        s.style.setProperty('--w', `${8 + Math.random() * 8}px`);
        fx.append(s);
      }
    }
    // each prize counts up from nothing once its tile has landed
    const tiles = [...rep.querySelectorAll<HTMLElement>('.rr-loot .cc-tile')];
    tiles.forEach((tile, i) => tile.style.setProperty('--at', `${450 + i * 140}ms`));
    const shown = tiles.map((tile) => (tile.querySelector('dd span[aria-hidden]') ?? tile.querySelector('dd')) as HTMLElement);
    const ends = prizes.map((z) => z.count);
    const t0 = performance.now();
    const step = (now: number) => {
      let busy = false;
      ends.forEach((end, i) => {
        const k = Math.max(0, Math.min(1, (now - t0 - 520 - i * 140) / SPARKS.countMs));
        if (k < 1) busy = true;
        const eased = 1 - (1 - k) ** 3;
        const text = k >= 1 ? prizes[i].value : end.show(end.to * eased);
        if (shown[i].textContent !== text) shown[i].textContent = text;
      });
      if (busy && rep.open) counting = requestAnimationFrame(step);
    };
    counting = requestAnimationFrame(step);
  }

  function report(r: DuelResult, v: Report, go: () => void) {
    const st = r.stats;
    const good = v.result ? v.result === 'won' : r.won;
    const figures: [string, string][] = v.figures ?? [
      ['Fight Time', `${Math.round(st.time)}s`],
      r.won ? ['Health Left', `${Math.ceil(st.health * 100)}%`] : ['Enemies Destroyed', `${st.killed} of ${st.foes}`],
      ['Units Lost', `${st.lost} of ${st.units}`],
    ];
    rep.dataset.result = good ? 'won' : 'lost';
    // three tiles need a wide screen and normal text
    rep.classList.toggle('compact', window.innerWidth <= 380 || document.documentElement.classList.contains('ts-big'));
    const b = rep.querySelector('.rr-badge') as HTMLElement;
    b.className = `rr-badge cc-badge big ${v.badge[1]}`;
    b.innerHTML = v.badge[0].startsWith('<') ? v.badge[0] : `<svg><use href="#${v.badge[0]}"/></svg>`;
    (rep.querySelector('h2') as HTMLElement).textContent = v.title;
    (rep.querySelector('.rr-sub') as HTMLElement).textContent = v.sub;
    const tag = rep.querySelector('.rr-tag') as HTMLElement;
    tag.className = `rr-tag cc-pill ${v.tag[1]}`;
    tag.textContent = v.tag[0];
    const medals = rep.querySelector('.rr-medals') as HTMLElement;
    medals.replaceChildren(...(v.medals ?? []).map((m) => {
      const li = node('li', 'rr-medal', ico(MEDAL_ART), node('span', '', node('b', '', MEDALS[m].name), node('small', '', MEDALS[m].line)));
      return li;
    }));
    if (v.medals?.length) medals.append(node('li', 'rr-medal-pay', `+${Math.round(RAID.medalPays * v.medals.length * 100)}% Coins`));
    medals.hidden = !v.medals?.length;
    rep.classList.remove('picking');
    (rep.querySelector('.rr-crates') as HTMLElement).hidden = true;
    (rep.querySelector('.rr-go') as HTMLButtonElement).disabled = false;
    crates = v.crates ?? null;
    const loot = rep.querySelector('.rr-loot') as HTMLElement;
    loot.replaceChildren(...v.prizes.map((z) => {
      const dd = node('dd', '');
      // the amount as seen counts up; the full amount is there for a screen reader from the start
      const seen = node('span', '', z.value);
      seen.setAttribute('aria-hidden', 'true');
      dd.append(seen, node('span', 'sr-only', z.spoken ?? z.value));
      return node('div', 'cc-tile', z.icon, dd, node('dt', '', z.label));
    }));
    loot.hidden = !v.prizes.length;
    celebrate(good, v.prizes);
    (rep.querySelector('.rr-stats') as HTMLElement).replaceChildren(...figures.map(([k, n]) => node('div', '', node('dd', '', n), node('dt', '', k))));
    (rep.querySelector('.rr-note') as HTMLElement).textContent = v.note;
    (rep.querySelector('.rr-go') as HTMLButtonElement).textContent = v.button;
    repGo = go;
    rep.showModal();
  }
  // The three sealed crates still to pick from after a win, or null.
  let crates: CratePrize[] | null = null;
  const cratePrize = (z: CratePrize): { icon: HTMLElement; text: string; said: string } => {
    if (z.kind === 'coins') return { icon: useArt('i-coin'), text: money(z.n), said: `${sayMoney(z.n)} coins` };
    if (z.kind === 'crystals') return { icon: useArt('i-crystal'), text: `${z.n} Eon Crystals`, said: `${z.n} Eon Crystals` };
    if (z.kind === 'parts') return { icon: partArt(z.part!), text: `${z.n} ${RARITY[z.part!].name} Parts`, said: `${z.n} ${RARITY[z.part!].name} Parts` };
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const c = document.createElement('canvas');
    c.width = c.height = 34 * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawCropIcon(g, z.crop!, 17, 17, 14);
    const i = node('span', 'rr-ico', c);
    i.setAttribute('aria-hidden', 'true');
    return { icon: i, text: `${z.n} ${z.name}`, said: `${z.n} ${z.name}` };
  };

  // After a win's prizes: the card turns to three sealed crates. The one picked opens and is
  // kept; the other two then show what they held.
  function pickCrates(list: CratePrize[]) {
    crates = null;
    rep.classList.add('picking');
    (rep.querySelector('h2') as HTMLElement).textContent = 'Pick a Crate';
    (rep.querySelector('.rr-sub') as HTMLElement).textContent = 'One more prize. Choose one of the three.';
    const go = rep.querySelector('.rr-go') as HTMLButtonElement;
    go.textContent = 'Claim Reward';
    go.disabled = true;
    const note = rep.querySelector('.rr-crate-note') as HTMLElement;
    note.textContent = '';
    const row = rep.querySelector('.rr-crate-row') as HTMLElement;
    const calm = o.calm();
    const buttons = list.map((_, i) => {
      const b = node('button', 'rr-crate');
      b.type = 'button';
      const art = node('span', 'rr-crate-art');
      art.setAttribute('aria-hidden', 'true');
      art.innerHTML = RAID_CRATE_ART;
      b.append(art, node('span', 'rr-crate-what', `Crate ${i + 1}`));
      b.setAttribute('aria-label', `Sealed crate ${i + 1} of ${list.length}`);
      b.onclick = () => {
        if (row.classList.contains('done')) return;
        row.classList.add('done');
        game.takeCrate(list[i]);
        o.sound.crate();
        o.save();
        o.changed();
        o.log('raid-crate', { kind: list[i].kind, n: list[i].n });
        buttons.forEach((x, j) => {
          const z = cratePrize(list[j]);
          x.classList.add('open');
          x.classList.toggle('mine', j === i);
          x.disabled = true;
          x.querySelector('.rr-crate-what')!.replaceChildren(z.icon, node('span', '', z.text));
          x.setAttribute('aria-label', `Crate ${j + 1}: ${z.said}${j === i ? ', yours' : ', not picked'}`);
        });
        const got = cratePrize(list[i]);
        note.replaceChildren('You got ', ...(list[i].kind === 'coins' ? [node('span', 'rr-inline', useArt('i-coin'), got.text)] : [got.text]), '.');
        note.setAttribute('aria-label', `You got ${got.said}.`);
        o.speak(`Crate ${i + 1}: ${got.said}. The others held ${list.filter((_, j) => j !== i).map((z) => cratePrize(z).said).join(' and ')}.`);
        setTimeout(() => o.sound.claim(), calm ? 0 : 450);
        go.disabled = false;
        go.focus({ preventScroll: true });
      };
      return b;
    });
    row.classList.remove('done');
    row.replaceChildren(...buttons);
    (rep.querySelector('.rr-crates') as HTMLElement).hidden = false;
    o.speak('Pick a crate. One more prize: choose one of the three sealed crates.');
    buttons[0].focus({ preventScroll: true });
  }

  function leaveReport() {
    if (!rep.open) return;
    // a win's crates come before going home, and one has to be picked
    if (crates) return pickCrates(crates);
    if ((rep.querySelector('.rr-go') as HTMLButtonElement).disabled) return;
    closePopup(rep);
    const go = repGo;
    repGo = () => {};
    setTimeout(go, 280);
  }
  (rep.querySelector('.rr-go') as HTMLButtonElement).addEventListener('click', leaveReport);
  rep.addEventListener('cancel', (e) => {
    e.preventDefault();
    leaveReport();
  });
  // A crate still sealed (the report was closed some other way, or the game was) is opened: the
  // first of the three.
  function openLeftCrate() {
    const z = game.s.cc.crates[0];
    if (!z) return;
    game.takeCrate(z);
    o.save();
    o.changed();
    o.log('raid-crate', { kind: z.kind, n: z.n, left: true });
    const got = cratePrize(z);
    o.toast(z.kind === 'coins' ? ['Raid crate opened:', { coin: `+${got.text}` }] : `Raid crate opened: ${got.text}`);
    o.speak(`Your raid crate was opened: ${got.said}.`);
  }
  // closed by anything but its own button: the fleet still heads home
  rep.addEventListener('close', () => {
    crates = null;
    openLeftCrate();
    const go = repGo;
    repGo = () => {};
    go();
  });
  setTimeout(() => { if (!rep.open) openLeftCrate(); }, 4000);

  // Which enemy to aim at next time, after a loss that left their flagship flying with a drone or
  // two beside it: the drones of a fleet that is hard to hurt, the flagship of one that hits hard.
  // Nothing when neither stands out.
  function aimTip(t: Outpost, r: DuelResult): string {
    if (!r.stats.flagship || !r.stats.escorts) return '';
    const tactic = tacticOf(t);
    const tough = t.fort - game.s.cc.tracks.fort > 0 || tactic === 'defender' || tactic === 'medic';
    const fierce = t.power - game.fleetPower() > 0 || tactic === 'aggressor';
    if (tough) return 'Their drones guard their flagship. Consider taking the drones out first to lower its defence.';
    if (fierce) return 'Their fleet hits hard. Consider aiming straight at the flagship, since the fight is won when it falls.';
    return '';
  }

  // What would most help after a lost raid: whichever of Fleet Power, Fortitude or the
  // fight's abilities let the fleet down, then which enemy to aim at.
  function lossTip(t: Outpost, r: DuelResult): string {
    const aim = aimTip(t, r);
    return aim ? `${mainTip(t, r)} ${aim}` : mainTip(t, r);
  }

  function mainTip(t: Outpost, r: DuelResult): string {
    const gap = t.power - game.fleetPower();
    const fort = t.fort - game.s.cc.tracks.fort;
    if (gap >= 45) return `Their Fleet Power was ${fmt(gap)} higher. Better weapons, Laser and Fire Rate upgrades, drones and skins all raise yours.`;
    if (fort >= 5) return `Their Fortitude was ${fort} levels higher, so their fleet had more health. Raise yours under Defence.`;
    const { barrages, blocked, wasted, repairs } = r.stats;
    if (barrages - blocked >= 2) return `${barrages - blocked} of their ${barrages} barrages hit you with no Shield up. When their flagship glows red you have ${DUEL.barrage.warn} seconds to raise it.`;
    if (!repairs) return `You never used Repair. It gives back ${DUEL.repair.heal * 100}% of your fleet’s health, so use it once you drop below ${DUEL.repairAt * 100}%.`;
    if (wasted >= 2) return 'A lot of your Overdrive hit their shield, which soaks up most of it. Hold Fire when their shield is down.';
    if (r.stats.sudden) return 'It went to sudden death, where every hit lands double. Use Overdrive while their shield is down to win before the clock runs out.';
    return 'Raise your Shield only for barrages, since your fleet hits softer behind it. Use Overdrive right after one passes, while their shield is down.';
  }

  // The colony's one strike of the day on the weekly dreadnought: a fight with one section of
  // its hull, which uses no raid and pays for the Hull Damage scored.
  async function startStrike() {
    const d = dread;
    if (raiding || o.duel.on() || !d || !fleetOk()) return;
    raiding = true;
    let id = 0;
    const fail = (msg: string) => {
      o.sound.no();
      o.speak(msg);
      o.toast(msg);
      raiding = false;
    };
    try {
      await sync();
      const r = await ask('dread_start', { body: { token: token() } });
      if (r.status !== 200) {
        const why: Record<string, string> = {
          struck_today: 'You have already struck the dreadnought today.',
          felled: 'The dreadnought has already been destroyed.',
          no_colony: 'Found your colony first, then come back.',
          fleet_short: 'Strikes need your ship and both drones, each with a weapon.',
        };
        fail(why[String(r.data.error)] ?? 'Couldn\'t start the strike. Try again in a moment.');
        void loadDread(true);
        return;
      }
      id = Number(r.data.strike);
      // the strike is spent as soon as it starts, whatever the fight does
      dread = { ...d, struckToday: true, strikes: d.strikes + 1 };
    } catch {
      fail('Couldn\'t reach the dreadnought. Check your connection and try again.');
      return;
    }
    const home = o.inColony();
    o.log('dread-start', { hull: Math.round(d.hull) });
    const go = () => {
      dropView();
      o.closeMenu();
      if (home) o.leaveColony();
      o.duel.start({ name: d.name, owner: '', power: game.fleetPower(), fort: 0, stage: 1, boss: true,
        look: { skin: DREAD.skin, pilot: DREAD.pilot, drone: 'tincan', drones: 0, methods: ['single'] } },
      (r) => void endStrike(d, id, r, home));
    };
    if (!warp(null, `Striking ${d.name}`, 'i-bolt', o.calm(), go)) go();
  }

  async function endStrike(d: DreadState, id: number, r: DuelResult, home: boolean) {
    raiding = false;
    const st = r.stats;
    const damage = Math.max(0, Math.round(st.damage));
    o.log('dread-end', { damage, retreated: r.retreated, time: Math.round(st.time) });
    let after: DreadState | null = null;
    try {
      const res = await ask('dread_end', { body: { token: token(), strike: id, damage } });
      if (res.status === 200 && isDread(res.data)) after = res.data;
    } catch {
      // offline at the finish: the strike still pays, though the hull may not have heard of it
    }
    if (after) {
      dread = after;
      dreadAt = Date.now();
    }
    const pay = damage > 0 ? game.dreadPay(damage) : 0;
    if (pay) {
      o.sound.claim();
      o.save();
      o.changed();
      o.toast([{ coin: `+${money(pay)}` }]);
    } else o.sound.no();
    const wait = after ? span(Math.max(0, after.nextAt * 1000 - Date.now())).short : '';
    report(r, {
      title: r.won ? 'Section Destroyed!' : r.retreated ? 'Retreated' : 'Strike Over', sub: `Strike on ${d.name}`,
      badge: pay ? ['i-trophy', 'gold'] : [SHIELD_ART(true), 'red'], result: pay ? 'won' : 'lost',
      tag: [`Hull Damage: ${fmt(damage)}`, damage ? 'gold' : ''],
      prizes: pay ? [{ icon: useArt('i-coin'), value: money(pay), spoken: sayMoney(pay), label: 'Coins', count: { to: pay, show: money } }] : [],
      figures: [
        ['Fight Time', `${Math.round(st.time)}s`],
        ['Hull Left', after ? `${Math.ceil((after.hull / after.max) * 100)}%` : 'Unknown'],
        ['Units Lost', `${st.lost} of ${st.units}`],
      ],
      note: !after ? 'Couldn\'t reach the dreadnought, so this strike may not have counted against its hull.'
        : after.felled ? (after.bounty ? 'The hull has fallen! Your bounty is waiting at the Command Center.' : 'The hull has fallen!')
          : `Every colony is wearing down the same hull. Your next strike is in ${wait}.`,
      button: pay ? 'Collect' : 'OK',
    }, () => homeward(home));
  }

  // Collects the bounty for a felled dreadnought this colony struck.
  async function claimBounty() {
    if (claiming) return;
    claiming = true;
    let msg = '';
    try {
      const r = await ask('dread_claim', { body: { token: token() } });
      if (r.status === 200 && isDread(r.data)) {
        // the server marks it claimed, and the game pays what it has not paid before
        dread = r.data;
        dreadAt = Date.now();
        if (!settle(dread)) msg = 'That bounty has already been collected.';
      } else {
        msg = r.data.error === 'nothing_owed' ? 'That bounty has already been collected.' : 'Couldn\'t collect the bounty. Try again in a moment.';
        void loadDread(true);
      }
    } catch {
      msg = 'Couldn\'t reach the dreadnought. Check your connection and try again.';
    }
    if (msg) {
      o.sound.no();
      o.speak(msg);
      o.toast(msg);
    }
    claiming = false;
    kit?.rerender();
  }

  // Back to the Command Center (or orbit) once a fight's report has been read.
  function homeward(home: boolean) {
    tab = 'radar';
    const go = () => {
      o.duel.close();
      if (home && !o.inColony()) o.enterColony();
      if (home) o.openMenu();
    };
    if (!warp(null, home ? 'Heading Home' : 'Back to Orbit', home ? 'i-colony' : 'i-hangar', o.calm(), go)) go();
  }

  // `paid` is the launch cost this raid was started with.
  async function endRaid(t: Outpost, id: number, practice: boolean, r: DuelResult, home: boolean, paid = 0) {
    raiding = false;
    const st = r.stats;
    const medals: Medal[] = r.won ? [...(st.lost === 0 ? ['flawless'] : []), ...(st.time < RAID.blitz ? ['blitz'] : []), ...(st.repairs === 0 ? ['steady'] : [])] as Medal[] : [];
    o.log(practice ? 'raid-practice-end' : 'raid-end', { target: t.id, won: r.won, left: Math.round(r.left), retreated: r.retreated, time: Math.round(st.time), ...Object.fromEntries(medals.map((m) => [m, true])) });
    const back = () => homeward(home);
    const outcome = r.won ? 'Victory!' : r.retreated ? 'Retreated' : 'Defeat';
    const lostBadge: [string, string] = [SHIELD_ART(true), 'red'];
    if (practice) {
      report(r, {
        title: outcome, sub: `Practice Fight: ${t.name}`, badge: r.won ? ['i-trophy', 'teal'] : lostBadge,
        tag: ['Practice: No Raid Used', ''], prizes: [],
        note: r.won ? 'Practice fights pay nothing.' : lossTip(t, r), button: 'OK',
      }, back);
      return;
    }
    let haul = r.won ? haulOf(t) : 0;
    try {
      const res = await ask('raid_end', { body: { token: token(), raid: id, won: r.won } });
      if (r.won && res.status === 200 && t.owner) haul = haulOf(t, Number(res.data.haul) || 0);
    } catch {
      // offline at the finish: the win still pays, by the haul first shown
    }
    const sub = `Raid on ${t.name}`;
    if (!r.won) {
      void loadOutposts(true);
      o.sound.no();
      report(r, {
        title: outcome, sub, badge: lostBadge, tag: [paid ? `${paid} Eon Crystals Spent` : 'No Coins Lost', paid ? 'bad' : ''], prizes: [],
        note: lossTip(t, r), button: 'OK',
      }, back);
      return;
    }
    void loadOutposts(true);
    const odds = game.raidOdds(t);
    const loot = game.raidWon(haul, odds, medals);
    o.sound.claim();
    o.save();
    o.changed();
    const coins = loot.coins + loot.haul + loot.bonus;
    o.toast([{ coin: `+${money(coins)}` }, ...(loot.crystals ? [`+${loot.crystals} Eon Crystals`] : [])]);
    const whole = (n: number) => String(Math.round(n));
    report(r, {
      title: outcome, sub, badge: ['i-trophy', 'gold'],
      tag: [`${odds.kind === 'easy' ? 'Easy Win' : odds.kind === 'hard' ? 'Stronger Rival' : 'Even Fight'}: ${rateText(odds.rate)} Pay`, odds.kind === 'easy' ? '' : odds.kind === 'hard' ? 'good' : 'gold'],
      prizes: [
        { icon: useArt('i-coin'), value: money(coins), spoken: sayMoney(coins), label: 'Coins', count: { to: coins, show: money } },
        ...(loot.crystals ? [{ icon: useArt('i-crystal'), value: String(loot.crystals), label: loot.crystals === 1 ? 'Eon Crystal' : 'Eon Crystals', count: { to: loot.crystals, show: whole } }] : []),
        { icon: partArt(loot.part), value: String(loot.parts), label: `${RARITY[loot.part].name} ${loot.parts === 1 ? 'Part' : 'Parts'}`, count: { to: loot.parts, show: whole } },
      ],
      note: odds.kind === 'easy' ? 'Easy wins pay little and stay off Raids Won. Stronger rivals pay far more.'
        : odds.kind === 'hard' ? 'Beating a stronger fleet pays the most.' : 'Stronger rivals pay more.',
      button: 'Collect', medals, crates: game.raidCrates(odds),
    }, back);
  }

  // ---------------------------------------------------------------- the menu
  // ---- pieces shared by the views behind the radar: a round icon badge, pills, dark cards
  const SHIELD_ART = (broken: boolean) => `<svg viewBox="0 0 24 24"><path d="M12 2.2 20 5.2v6c0 5.3-3.4 9.1-8 10.7-4.6-1.6-8-5.4-8-10.7v-6Z" fill="${broken ? '#ff8f7a' : '#7df2d5'}" stroke="#1d1433" stroke-width="2" stroke-linejoin="round"/>`
    + (broken ? '<path d="M12.5 5 10 10.5l3.5 2L11 18" fill="none" stroke="#1d1433" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
      : '<path d="m8.3 12.2 2.6 2.6 4.8-5.2" fill="none" stroke="#1d1433" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>') + '</svg>';
  const MEDAL_ART = '<svg viewBox="0 0 24 24"><path d="M6.5 2h4.3l1.9 6.4H8.6Z" fill="#ff8f7a" stroke="#1d1433" stroke-width="1.8" stroke-linejoin="round"/><path d="M17.5 2h-4.3l-1.9 6.4h4.1Z" fill="#7df2d5" stroke="#1d1433" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="15" r="6.6" fill="#ffc93c" stroke="#1d1433" stroke-width="2"/><path d="m12 11.2 1.2 2.4 2.6.3-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.3Z" fill="#fff7d6" stroke="#1d1433" stroke-width="1" stroke-linejoin="round"/></svg>';
  const LIST_ART = '<svg viewBox="0 0 24 24"><rect x="4.5" y="3.5" width="15" height="18" rx="2.5" fill="#fff7dc" stroke="#1d1433" stroke-width="2"/><rect x="8.5" y="2" width="7" height="4" rx="1.5" fill="#ffc93c" stroke="#1d1433" stroke-width="1.8"/><path d="m7.8 11 1.5 1.5 2.6-2.8M7.8 16.4l1.5 1.5 2.6-2.8M14 11h3M14 16.5h3" fill="none" stroke="#1d1433" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function badge(k: MenuKit, art: string, tone: string, big = false) {
    const b = k.el('span', { cls: `cc-badge ${tone}${big ? ' big' : ''}` });
    b.setAttribute('aria-hidden', 'true');
    b.innerHTML = art.startsWith('<') ? art : `<svg><use href="#${art}"/></svg>`;
    return b;
  }
  function pill(k: MenuKit, text: string | (Node | string)[], tone = '', icon = '') {
    const p = k.el('span', { cls: `cc-pill${tone ? ` ${tone}` : ''}` });
    if (icon) {
      const i = k.el('span', { cls: 'cc-pill-icon' });
      i.setAttribute('aria-hidden', 'true');
      i.innerHTML = `<svg><use href="#${icon}"/></svg>`;
      p.append(i);
    }
    p.append(...(typeof text === 'string' ? [text] : text));
    return p;
  }
  const pills = (k: MenuKit, ...list: HTMLElement[]) => k.el('div', { cls: 'cc-pills' }, ...list);
  // a card's top line: badge, name with a note under it, and an optional figure at the right
  function cardTop(k: MenuKit, b: HTMLElement, name: string, note: string | (Node | string)[], figure?: HTMLElement) {
    const text = k.el('span', { cls: 'cc-card-text' }, k.el('b', {}, name));
    if (note.length) text.append(k.el('small', {}, ...(typeof note === 'string' ? [note] : note)));
    return k.el('div', { cls: 'cc-card-top' }, b, text, ...(figure ? [figure] : []));
  }
  function sectionHead(k: MenuKit, text: string) {
    return k.el('h3', { cls: 'cc-h' }, text);
  }

  // one picture per tactic: a fist seen head on (four fingers side by side, the thumb tucked
  // under them), a fortress tower, a repair cross
  const TACTIC_ART: Record<Tactic, string> = {
    aggressor: '<svg viewBox="0 0 24 24"><g transform="rotate(8 7.4 16.4)"><rect x="2.2" y="12.6" width="10.4" height="7.6" rx="3.5" fill="#f58671" stroke="#1d1433" stroke-width="1.5"/><rect x="8.6" y="16.6" width="2.9" height="2.3" rx="0.95" fill="#ffd9cf" stroke="#b9514b" stroke-width="0.5"/></g><rect x="3.0" y="6.0" width="4.6" height="9.0" rx="2.30" transform="rotate(-3 5.30 10.50)" fill="#1d1433" stroke="#1d1433" stroke-width="3" stroke-linejoin="round"/><rect x="8.3" y="4.8" width="4.5" height="10.4" rx="2.25" transform="rotate(-1 10.55 10.00)" fill="#1d1433" stroke="#1d1433" stroke-width="3" stroke-linejoin="round"/><rect x="13.5" y="5.6" width="4.2" height="9.4" rx="2.10" transform="rotate(2 15.60 10.30)" fill="#1d1433" stroke="#1d1433" stroke-width="3" stroke-linejoin="round"/><rect x="18.3" y="7.0" width="3.5" height="7.2" rx="1.75" transform="rotate(7 20.05 10.60)" fill="#1d1433" stroke="#1d1433" stroke-width="3" stroke-linejoin="round"/><rect x="3.0" y="6.0" width="4.6" height="9.0" rx="2.30" transform="rotate(-3 5.30 10.50)" fill="#ff8f7a"/><rect x="8.3" y="4.8" width="4.5" height="10.4" rx="2.25" transform="rotate(-1 10.55 10.00)" fill="#ff8f7a"/><rect x="13.5" y="5.6" width="4.2" height="9.4" rx="2.10" transform="rotate(2 15.60 10.30)" fill="#ff8f7a"/><rect x="18.3" y="7.0" width="3.5" height="7.2" rx="1.75" transform="rotate(7 20.05 10.60)" fill="#ff8f7a"/><ellipse cx="5.30" cy="8.10" rx="1.38" ry="1.05" transform="rotate(-3 5.30 10.50)" fill="#ffbfae"/><ellipse cx="10.55" cy="6.90" rx="1.35" ry="1.05" transform="rotate(-1 10.55 10.00)" fill="#ffbfae"/><ellipse cx="15.60" cy="7.70" rx="1.26" ry="1.05" transform="rotate(2 15.60 10.30)" fill="#ffbfae"/><ellipse cx="20.05" cy="9.10" rx="1.05" ry="1.05" transform="rotate(7 20.05 10.60)" fill="#ffbfae"/><path d="M3.90 12.30q1.40 .8 2.80 0" transform="rotate(-3 5.30 10.50)" fill="none" stroke="#c4574d" stroke-width="0.8" stroke-linecap="round"/><path d="M9.20 12.08q1.35 .8 2.70 0" transform="rotate(-1 10.55 10.00)" fill="none" stroke="#c4574d" stroke-width="0.8" stroke-linecap="round"/><path d="M14.40 12.18q1.20 .8 2.40 0" transform="rotate(2 15.60 10.30)" fill="none" stroke="#c4574d" stroke-width="0.8" stroke-linecap="round"/><path d="M19.20 12.04q0.85 .8 1.70 0" transform="rotate(7 20.05 10.60)" fill="none" stroke="#c4574d" stroke-width="0.8" stroke-linecap="round"/></svg>',
    defender: '<svg viewBox="0 0 24 24"><g stroke="#1d1433" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M4.4 3.6h3.4v2.6h2.5V3.6h3.4v2.6h2.5V3.6h3.4v6.2H4.4Z" fill="#c9d6ff"/><path d="M6 9.8h12l1.4 10.8H4.6Z" fill="#9fb8ff"/><path d="M10 20.6v-4a2 2 0 0 1 4 0v4Z" fill="#2a3770"/><path d="M5.6 13h12.8M9 9.8V13M15 9.8V13M7.2 16.6h2.2M14.6 16.6h2.2" fill="none" stroke-width="1.3"/></g></svg>',
    medic: '<svg viewBox="0 0 24 24"><path d="M9 3.5h6V9h5.5v6H15v5.5H9V15H3.5V9H9Z" fill="#7ee8a0" stroke="#1d1433" stroke-width="2" stroke-linejoin="round"/></svg>',
  };
  const RADAR_ART = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#1f5c58" stroke="#1d1433" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="none" stroke="#7df2d5" stroke-width="1.4"/><path d="M12 12 19 6.5A9.5 9.5 0 0 1 21.4 12Z" fill="#7df2d5"/><circle cx="15.5" cy="15" r="1.6" fill="#ffc93c"/></svg>';
  const CHEVRON_ART = '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const TARGET_ART = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="#7df2d5" stroke="#1d1433" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="#1f5c58" stroke="#1d1433" stroke-width="1.8"/><circle cx="12" cy="12" r="1.6" fill="#fff"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="#1d1433" stroke-width="2" stroke-linecap="round"/></svg>';
  const art = (k: MenuKit, svg: string) => {
    const s = k.el('span', { cls: 'cc-art' });
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = svg.startsWith('<') ? svg : `<svg><use href="#${svg}"/></svg>`;
    return s;
  };

  // The tab bar under the title: one tab per view, each with a dot when something there wants
  // you (a red "!" while the shield is down, a count of orders or supplies ready to claim).
  function tabBar(nav: HTMLElement, k: MenuKit, supplies: number) {
    const down = game.shieldDown(Date.now());
    const claim = game.orders().filter((od) => od.done >= od.def.need && !od.claimed).length;
    const list: [CommandTab, string, string, string, string][] = [
      ['radar', 'Radar', RADAR_ART, '', 'rivals and raids'],
      ['defence', 'Defence', SHIELD_ART(down), down ? '!' : '', down ? 'shield down' : 'shield and fleet upgrades'],
      ['orders', 'Orders', LIST_ART, claim ? String(claim) : '', claim ? `${claim} to claim` : 'today\'s orders'],
      ['supplies', 'Supplies', 'i-shop', supplies ? String(supplies) : '', supplies ? `${supplies} ready to claim` : 'rewards and trades'],
    ];
    nav.replaceChildren(...list.map(([id, name, svg, dot, about]) => {
      const b = k.button(`cc-tab-${id}`, [art(k, svg), k.el('span', {}, name)], `${name}, ${about}`, true, () => {
        if (tab === id) return;
        tab = id;
        raidWaits = false;
        if (id === 'radar') void loadOutposts();
        k.rerender();
      }, `cc-tab ${id}${tab === id ? ' on' : ''}`);
      if (tab === id) b.setAttribute('aria-current', 'page');
      if (dot) {
        const d = k.el('span', { cls: `cc-tab-dot${dot === '!' ? ' bad' : ''}` }, dot);
        d.setAttribute('aria-hidden', 'true');
        b.append(d);
      }
      return b;
    }));
  }

  // The head of a view behind the radar: its badge, its name and what it is for.
  const VIEWS: Record<Exclude<CommandTab, 'radar'>, { title: string; line: string; art: string; tone: string }> = {
    defence: { title: 'Defence', line: 'Keep the forcefield up and the fleet tough.', art: SHIELD_ART(false), tone: 'teal' },
    orders: { title: 'Orders', line: 'Three jobs a day, paid in coins, with a bonus for all three.', art: LIST_ART, tone: 'gold' },
    supplies: { title: 'Supplies', line: 'Daily rewards, rations and the Trading Post.', art: 'i-shop', tone: 'green' },
  };
  function banner(k: MenuKit, id: Exclude<CommandTab, 'radar'>) {
    const v = VIEWS[id];
    return k.el('div', { cls: 'cc-banner' }, badge(k, v.art, v.tone, true), k.el('h3', {}, v.title), k.el('p', {}, v.line));
  }

  function ordersTab(body: HTMLElement, k: MenuKit) {
    body.append(banner(k, 'orders'));
    const orders = game.orders();
    const pay = game.orderPay();
    body.append(sectionHead(k, 'Today\'s Orders'));
    body.append(k.el('p', { cls: 'hint' }, 'One for the fleet, one for the colony and one for the Command Center. New orders come at midnight.'));
    const look = [['i-hangar', 'violet'], ['i-colony', 'green'], [SHIELD_ART(false), 'teal']];
    orders.forEach((od, i) => {
      const full = od.done >= od.def.need;
      const card = k.el('div', { cls: 'cc-card cc-order' + (od.claimed ? ' done' : full ? ' ready' : '') });
      const count = pill(k, od.claimed ? 'Done' : `${Math.min(od.done, od.def.need)} of ${od.def.need}`, od.claimed || full ? 'good' : '');
      card.append(cardTop(k, badge(k, look[i % 3][0], look[i % 3][1]), od.def.text, ['Pays ', ...k.coins(money(pay))], count));
      const bar = k.el('span', { cls: 'cc-bar' }, k.el('span', {}));
      (bar.firstChild as HTMLElement).style.width = `${Math.min(100, (od.done / od.def.need) * 100)}%`;
      bar.setAttribute('aria-hidden', 'true');
      card.append(bar);
      card.append(k.button(`order-${i}`, od.claimed ? 'Claimed' : ['Claim ', ...k.coins(money(pay))],
        od.claimed ? `${od.def.text}: done and paid.` : full ? `Claim ${sayMoney(pay)} coins for ${od.def.text}.` : `${od.def.text}: ${od.done} of ${od.def.need} so far. Pays ${sayMoney(pay)} coins.`,
        full && !od.claimed, () => {
          const got = game.claimOrder(i);
          o.log('order-claimed', { id: od.def.id });
          k.after(`Order complete: ${sayMoney(got)} coins.`, { coin: `+${money(got)}` });
        }));
      body.append(card);
    });
    body.append(sectionHead(k, 'All Three Done'));
    const claimedAll = game.s.cc.orders.bonus;
    const part = RARITY[game.partRarity()].name;
    const n = orders.filter((od) => od.claimed).length;
    const bonus = k.el('div', { cls: 'cc-card cc-prize' + (claimedAll ? ' done' : '') });
    const pips = k.el('span', { cls: 'cc-pips' }, ...[0, 1, 2].map((j) => k.el('i', { cls: j < n ? 'on' : '' })));
    pips.setAttribute('aria-hidden', 'true');
    bonus.append(cardTop(k, badge(k, 'i-trophy', 'gold'), 'Commendation', claimedAll ? 'Collected. More orders tomorrow.' : `${n} of 3 orders claimed`, pips));
    bonus.append(pills(k, pill(k, `${ORDERS.bonusCrystals} Eon Crystals`, 'violet', 'i-crystal'), pill(k, `${ORDERS.bonusParts} ${part} Parts`, 'gold', 'i-gear')));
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

  // the time left of the protection after a lost defence, to the second
  const countdown = (ms: number) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const two = (n: number) => String(n).padStart(2, '0');
    return `${Math.floor(s / 3600)}h ${two(Math.floor(s / 60) % 60)}m ${two(s % 60)}s`;
  };
  let safeClock: HTMLElement | null = null;
  setInterval(() => {
    if (!safeClock?.isConnected) return;
    const v = countdown(game.safeUntil() - Date.now());
    if (safeClock.textContent !== v) safeClock.textContent = v;
  }, 1000);

  function shieldTab(body: HTMLElement, k: MenuKit) {
    const now = Date.now();
    const dent = game.shieldDent(now);
    const down = game.shieldDown(now);
    body.append(banner(k, 'defence'));
    // the forcefield's state, big, with what it means as pills
    const hero = k.el('div', { cls: 'cc-card cc-hero' + (down ? ' bad' : ' good') });
    hero.append(badge(k, SHIELD_ART(down), down ? 'red' : 'teal', true),
      k.el('p', { cls: 'cc-hero-k' }, 'Forcefield'),
      k.el('b', { cls: 'cc-big' }, down ? 'Down' : 'Holding'),
      k.el('p', { cls: 'cc-hero-line' }, down ? 'Down after a raid.' : game.safeUntil() > now ? 'Repaired, and raiders are still held off.' : fleetReady() ? 'Raiders can try their luck.' : 'Raiders pass you by until both your drones fly.'),
      pills(k, dent > 0 ? pill(k, `Greenhouse and Civilization ${pct(dent)} down`, 'bad') : pill(k, 'All bonuses at full', 'good')));
    // after a lost defence nobody can raid for a while: said outright, with the time left counting down
    safeClock = null;
    if (game.safeUntil() > now) {
      const clock = k.el('b', { cls: 'cc-safe-time' }, countdown(game.safeUntil() - now));
      const art = k.el('span', { cls: 'cc-pill-icon' });
      art.setAttribute('aria-hidden', 'true');
      art.innerHTML = '<svg><use href="#i-clock"/></svg>';
      hero.append(k.el('div', { cls: 'cc-safe' }, k.el('span', { cls: 'cc-safe-k' }, art, 'Safe From Raids'), clock, k.el('small', {}, `Nobody can raid your colony for ${RAID.protectHours} hours after a lost defence.`)));
      safeClock = clock;
    }
    const fix = game.repairPrice(now);
    if (fix !== null) {
      hero.append(k.button('repair', ['Repair ', ...k.coins(money(fix))], `Repair the forcefield for ${sayMoney(fix)} coins. The bonuses come back to full straight away.`, game.s.credits >= fix, () => {
        game.repairShield();
        o.log('shield-repair');
        k.after('Forcefield repaired. All bonuses are back to full.', 'Forcefield repaired');
      }));
    }
    body.append(hero);
    body.append(sectionHead(k, 'Shield Tracks'));
    body.append(k.el('p', { cls: 'hint' }, 'Fortitude toughens your fleet in raids, attacking or defending. Greenhouse and Civilization help the colony only, and a lost defence dents them until the forcefield heals.'));
    const look: Record<ShieldTrack, [string, string]> = { fort: ['i-bolt', 'red'], green: ['i-leaf', 'green'], civ: ['i-colony', 'gold'] };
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
      const now3 = id === 'fort'
        ? [`+${pct(DUEL.fortHp * lv)} raid health`, `${pct(Math.min(DUEL.resistCap, DUEL.fortResist * lv))} less damage`]
        : id === 'green' ? [`${pct(buff)} faster growth`, `${pct(buff)} bigger harvests`]
          : [`${pct(buff)} better trades`, `${pct(buff)} sooner asks`];
      const step = id === 'fort' ? `Next level: +${pct(DUEL.fortHp)} health${DUEL.fortResist * lv < DUEL.resistCap ? ` and ${pct(DUEL.fortResist)} less damage` : ''}` : `Next level: +${pct(SHIELD.perLevel)} more`;
      const card = k.el('div', { cls: 'cc-card cc-track' });
      const lvEl = k.el('span', { cls: 'cc-lv' }, k.el('small', {}, 'Level'), k.el('b', {}, String(lv)));
      card.append(cardTop(k, badge(k, look[id][0], look[id][1]), t.name, price === null ? 'Fully upgraded' : step, lvEl));
      card.append(pills(k, ...now3.map((x) => pill(k, x, lv > 0 ? 'good' : ''))));
      card.append(k.button(`track-${id}`, price === null ? 'Max' : ['Upgrade ', ...k.coins(money(price))],
        price === null ? `${t.name} is fully upgraded. ${gives}` : `Upgrade ${t.name} to level ${lv + 1} for ${sayMoney(price)} coins. ${gives}`,
        price !== null && game.s.credits >= price, () => {
          game.buyTrack(id);
          o.log('shield-track', { id, level: lv + 1 });
          void sync();
          k.after(`${t.name} is now level ${lv + 1}.`, `${t.name} level ${lv + 1}`);
        }));
      body.append(card);
    }

    body.append(sectionHead(k, 'Fleet Tactic'));
    body.append(k.el('p', { cls: 'hint' }, 'How your fleet fights when another colony raids you. Raiders see it on their radar. A Practice Fight is flown against your own tactic.'));
    const tactics = k.el('div', { cls: 'cc-tactics' });
    tactics.setAttribute('role', 'group');
    tactics.setAttribute('aria-label', 'Fleet tactic');
    for (const id of TACTIC_IDS) {
      const td = TACTICS[id];
      const on = game.s.cc.tactic === id;
      const b = k.button(`tactic-${id}`, [badge(k, TACTIC_ART[id], on ? 'gold' : 'red'), k.el('span', { cls: 'cc-card-text' }, k.el('b', {}, td.name), k.el('small', {}, td.line)), pill(k, on ? 'In Use' : 'Use', on ? 'good' : '')],
        `${td.name}: ${td.line}.${on ? ' In use.' : ''}`, true, () => {
          if (game.s.cc.tactic === id) return;
          game.s.cc.tactic = id;
          o.sound.ok();
          o.log('tactic', { id });
          void sync();
          k.after(`Your fleet now defends as ${td.name}: ${td.line.toLowerCase()}.`, `Tactic: ${td.name}`);
        }, `cc-card cc-tactic${on ? ' on' : ''}`);
      b.setAttribute('aria-pressed', String(on));
      tactics.append(b);
    }
    body.append(tactics);

    body.append(sectionHead(k, 'Raided You'));
    const log = game.s.cc.log;
    if (!log.length) body.append(k.el('p', { cls: 'hint' }, 'Nobody has beaten your fleet. Keep Fortitude high and it stays that way.'));
    else {
      const left = list?.left ?? (token() ? 1 : 0);
      for (const n of log) {
        const card = k.el('div', { cls: 'cc-card cc-raider' });
        card.append(cardTop(k, badge(k, 'i-bolt', 'red'), n.colony, `${n.by} · ${hours(now - n.at).short} ago`));
        if (n.took) card.append(pills(k, pill(k, ['Took ', ...k.coins(money(n.took)), ' from your rovers'], 'bad')));
        if (isPlayer(n.id)) {
          card.append(k.button(`back-${n.id}-${n.at}`, 'Raid Back', left > 0 ? `Raid ${n.colony} back. ${launchText()}` : 'You have no raids left for now.', left > 0,
            () => void startRaid(raidBackFoe(n)), 'mini hot'));
        }
        body.append(card);
      }
    }
    buildingPart(body, k);
    namePart(body, k);
  }

  // A rival's fleet: the ship between its drones. Pictures are
  // drawn once per skin and kept.
  const pics = new Map<string, HTMLCanvasElement>();
  function pic(key: string, make: () => HTMLCanvasElement) {
    let c = pics.get(key);
    if (!c) pics.set(key, (c = make()));
    return c;
  }
  function fleetPic(k: MenuKit, look: FleetLook) {
    const ship = SHIP_SKINS.find((x) => x.id === look.skin);
    const drone = DRONE_SKINS.find((x) => x.id === look.drone);
    const n = Math.max(0, Math.min(2, look.drones));
    const drones = Array.from({ length: n }, (_, i) => pic(`d${look.drone}:${i}`, () => {
      const d = makeDrone(look.drone, 0.62, dpr, i === 0);
      d.canvas.style.width = `${d.w}px`;
      return d.canvas;
    }));
    const s = pic(`s${look.skin}:${look.pilot}`, () => {
      const sh = makeShip(look.skin, look.pilot, 0.5, dpr);
      sh.canvas.style.width = `${sh.w}px`;
      return sh.canvas;
    });
    const row = k.el('div', { cls: 'cc-fleet' }, ...(n ? [drones[0]] : []), s, ...(n > 1 ? [drones[1]] : []));
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', `Their fleet: the ${ship?.name ?? 'Hauler'} ship${n ? ` with ${n} ${drone?.name ?? 'drone'} drone${n > 1 ? 's' : ''}` : ''}.`);
    return row;
  }

  // How long a finished order's card stays up, in milliseconds.
  const ORDER_POP_MS = 4200;

  // A finished order drops in as a card near the top of the screen and leaves by itself. It takes
  // no touches. Cards for orders finished together stack. It shows over orbit, waiting there while a
  // menu, the colony or a raid is open.
  function orderPop(text: string) {
    const host = document.getElementById('app')!;
    let stack = host.querySelector<HTMLElement>(':scope > .order-pops');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'order-pops';
      stack.setAttribute('aria-hidden', 'true');
      host.append(stack);
    }
    const card = document.createElement('div');
    card.className = 'order-pop';
    card.style.setProperty('--stay', `${ORDER_POP_MS}ms`);
    const badge = document.createElement('span');
    badge.className = 'order-pop-badge';
    const words = document.createElement('div');
    const head = document.createElement('b');
    head.textContent = 'Order Done';
    const what = document.createElement('span');
    what.textContent = text;
    const where = document.createElement('small');
    where.textContent = 'Claim it at the Command Center';
    words.append(head, what, where);
    card.append(badge, words);
    stack.append(card);
    const holder = stack;
    setTimeout(() => {
      card.remove();
      if (!holder.childElementCount) holder.remove();
    }, ORDER_POP_MS);
  }

  // How to Win a Raid: what each move is for, when to use it and what it costs. Open until the
  // first win, then as the player left it.
  let howOpen: boolean | null = null;
  function howTo(k: MenuKit) {
    const D = DUEL;
    const pc = (n: number) => `${Math.round(n * 100)}%`;
    const open = howOpen ?? game.s.cc.won === 0;
    const btn = k.el('button', { type: 'button', cls: 'cc-how-head' }, k.el('span', {}, 'How to Win a Raid'), k.el('i', {}));
    btn.dataset.key = 'cc-how';
    btn.setAttribute('aria-expanded', String(open));
    btn.onclick = () => {
      howOpen = !open;
      k.rerender();
    };
    const box = k.el('section', { cls: `cc-how${open ? ' open' : ''}` }, btn);
    if (!open) return box;
    const row = (icon: string, cls: string, name: string, when: string, cost: string) => k.el('li', {}, k.el('span', { cls: `cc-how-ico ${cls}` }, art(k, icon)), k.el('span', {}, k.el('b', {}, name), k.el('span', {}, when), k.el('small', {}, cost)));
    box.append(k.el('p', {}, 'Your fleet fires by itself. Destroy their flagship to win. The rest is timing:'),
      k.el('ol', {},
        row('i-guard', 'shield', 'Shield: only for barrages', `Their flagship glows red for ${D.barrage.warn} seconds, then fires a barrage. Raise your Shield as it glows, and lower it when the barrage ends.`, `Cost: you hit ${pc(D.weakened.less)} softer behind it, so never leave it up.`),
        row('i-bolt', 'fire', 'Overdrive: right after', `Hold Fire once the barrage is over and their shield is down. A double tap on open space, holding the second, does the same.`, `Cost: you take ${pc(D.exposed.more)} more damage until ${D.exposed.after} seconds after it ends.`),
        row('i-mend', 'repair', `Repair: below ${pc(D.repairAt)} health`, `It gives back ${pc(D.repair.heal)}, once every ${D.repair.cool} seconds. Don’t save it for the end.`, `Cost: you fire ${pc(1 - D.slowed.rate)} slower for ${D.slowed.secs} seconds.`),
        row(TARGET_ART, 'aim', 'Aim: pick your target', 'Tap an enemy to aim at it. A fleet that hits hard: go straight for the flagship, since the fight is won when it falls.', 'A fleet that is hard to hurt: drones first. They guard the flagship, so it has less defence without them.')));
    return box;
  }

  // Where the rivals sit on the radar, as percentages of its width and height.
  const BLIP_AT = [[32, 29], [68, 29], [20, 62], [80, 62], [50, 81]];

  // a whole number with thousands separators, never shortened
  const commas = (n: number) => Math.round(n).toLocaleString('en-US');

  // A wait until the name can change again: whole days while it is two days or more away.
  const renameIn = (ms: number) => (ms >= 2 * 864e5 ? `${Math.ceil(ms / 864e5)} Days` : hours(ms).short);

  // Every class in the player's run through the names: its Fleet Power, what it adds to a
  // win, and which one the player is in.
  function classList(k: MenuKit, mine: number) {
    const lap = Math.floor(mine / CLASS_NAMES.length);
    const box = k.el('div', { cls: 'cc-classes' });
    box.append(k.el('b', { cls: 'cc-classes-h' }, 'Classes'));
    box.append(k.el('small', {}, `Every ${DUEL.classWidth} Fleet Power is a class, and rivals come from your own. Each class adds ${Math.round(RAID.classPays * 100)}% to a win's coins.`));
    const ul = k.el('ul', {});
    for (let i = 0; i < CLASS_NAMES.length; i++) {
      const n = lap * CLASS_NAMES.length + i;
      const c = raidClass(n * DUEL.classWidth);
      const plus = classBonus(n);
      const gives = [plus.coins ? `+${Math.round(plus.coins * 100)}% Coins` : 'No bonus', ...(plus.parts ? [`+${plus.parts} Part${plus.parts === 1 ? '' : 's'}`] : [])];
      const li = k.el('li', { cls: n === mine ? 'mine' : '' },
        k.el('span', { cls: 'cc-class-name' }, k.el('b', {}, c.name), k.el('small', {}, `${commas(c.from)} to ${commas(c.to - 1)}`)),
        k.el('span', { cls: 'cc-class-gives' }, ...gives.map((g) => k.el('i', {}, g))));
      li.setAttribute('aria-label', `${c.name}: Fleet Power ${commas(c.from)} to ${commas(c.to - 1)}. ${gives.join(', ')}.${n === mine ? ' Your class.' : ''}`);
      ul.append(li);
    }
    box.append(ul);
    box.append(k.el('small', {}, `After ${CLASS_NAMES[CLASS_NAMES.length - 1]} the names start again with a number, and each time round adds ${RAID.rankParts} crafting part to every win.`));
    return box;
  }

  // The Command Center's home: who you are, the dreadnought, today's modifier and the radar of rivals.
  function radarView(body: HTMLElement, k: MenuKit) {
    const c = game.s.cc;
    const now = Date.now();
    const power = game.fleetPower();
    const cls = raidClass(power);
    const strip = k.el('div', { cls: 'cc-strip' });
    const cell = (a: string, b: string) => k.el('p', {}, k.el('b', {}, a), k.el('small', {}, b));
    // the class, with a round "i" that drops every class open under the strip
    const info = k.el('button', { type: 'button', cls: 'cc-info' }, 'i');
    info.dataset.key = 'cc-classes';
    info.setAttribute('aria-expanded', String(classOpen));
    info.setAttribute('aria-label', 'All classes, their Fleet Power and what they add to a win');
    info.onclick = () => {
      classOpen = !classOpen;
      k.rerender();
    };
    const classCell = k.el('div', { cls: 'cc-cell' }, k.el('b', {}, k.el('span', {}, `${cls.name} Class`), info), k.el('small', {}, `Fleet Power ${fmt(power)}`));
    const untilReset = 864e5 - (now % 864e5);
    // how far the fleet is through its class, and what the next one adds
    const next = raidClass(cls.to);
    const gain = classBonus(next.n);
    const bar = k.el('span', { cls: 'cc-next-bar' }, k.el('i', {}));
    (bar.firstElementChild as HTMLElement).style.width = `${Math.round(((power - cls.from) / (cls.to - cls.from)) * 100)}%`;
    const nextCell = k.el('p', {}, k.el('b', {}, `${commas(cls.to - power)} to ${next.name}`), bar, k.el('small', {}, `Next class: +${Math.round(gain.coins * 100)}% Coins`));
    nextCell.setAttribute('aria-label', `${commas(cls.to - power)} more Fleet Power reaches ${next.name}, which adds ${Math.round(gain.coins * 100)}% to a win's coins.`);
    strip.append(
      cell(colonyName(), stageName(c.stage)),
      classCell,
      cell(list ? `Raids Left: ${list.left}/${list.limit}` : 'Raids Left', list ? (list.left > 0 ? (list.left < list.limit ? `Full again in ${hours(untilReset).short}` : 'Fresh every day') : `Next in ${hours(Math.max(0, list.nextAt * 1000 - now)).short}`) : token() ? 'Scanning…' : 'Sign in to raid'),
      nextCell,
    );
    // every line of the strip stays on one line, shrinking to fit its cell
    keepLinesFit(strip, 'b, small');
    // open, the strip and the classes share one panel
    body.append(classOpen ? k.el('div', { cls: 'cc-drop' }, strip, classList(k, cls.n)) : strip);
    // a fleet short of a drone sees what it needs in place of the radar
    if (!fleetReady()) {
      const lock = k.el('div', { cls: 'cc-card cc-hero bad' },
        k.el('p', { cls: 'cc-hero-k' }, 'Radar Locked'),
        k.el('b', { cls: 'cc-big' }, 'Both Drones Needed'),
        k.el('p', { cls: 'cc-hero-line' }, 'Raids, practice fights and dreadnought strikes are flown by your ship with a drone on each side.'),
        k.el('p', { cls: 'cc-hero-line' }, fleetNeeds()));
      lock.dataset.key = 'cc-fleet-lock';
      body.append(lock);
      return;
    }
    dreadBar(body, k);
    const cond = raidCondition(now);
    const logo = badge(k, MOD_LOGO[cond.id].art, 'mod');
    logo.style.background = MOD_LOGO[cond.id].ground;
    logo.style.setProperty('--glow', MOD_LOGO[cond.id].glow);
    const condCard = k.el('p', { cls: 'cc-fact cond' }, logo, k.el('span', {}, k.el('b', {}, 'Modifier: ', k.el('span', { cls: cond.good ? 'cc-cond-good' : 'cc-cond-bad' }, cond.name), ' ', k.el('span', { cls: 'cc-cond-left' }, `(${hours(untilReset).short})`)), k.el('small', {}, isBounty(cond) || cond.meteors ? `${cond.line}.` : `${cond.line} in every fight.`)));
    mountSky(condCard, cond.id, o.calm(), () => game.s.settings.eco);
    body.append(condCard);

    const rivals = token() && list ? list.outposts.slice(0, BLIP_AT.length) : [];
    const scope = k.el('div', { cls: 'cc-scope' + (o.calm() ? ' still' : '') });
    scope.append(k.el('i', { cls: 'cc-ring a' }), k.el('i', { cls: 'cc-ring b' }), k.el('i', { cls: 'cc-cross' }), k.el('i', { cls: 'cc-sweep' }), k.el('span', { cls: 'cc-you' }, 'You'));
    scope.setAttribute('role', 'group');
    scope.setAttribute('aria-label', 'Radar: rivals in your class');
    rivals.forEach((t, i) => {
      const v = verdict(t);
      const b = k.button(`blip-${t.id}`, [k.el('u', {}), k.el('span', {}, t.name), k.el('small', {}, fmt(t.power))],
        `${t.name}, ${t.owner ? `${t.owner}'s colony` : 'a drifting outpost'}. Fleet Power ${fmt(t.power)}. ${v.text}. Tactic: ${TACTICS[tacticOf(t)].name}.`, true, () => {
          picked = t.id;
          openView('rival', k);
        }, `cc-blip ${v.cls}${viewing === 'rival' && t.id === picked ? ' on' : ''}`);
      b.style.left = `${BLIP_AT[i][0]}%`;
      b.style.top = `${BLIP_AT[i][1]}%`;
      b.setAttribute('aria-haspopup', 'dialog');
      scope.append(b);
    });
    body.append(scope);

    // what stands in for the rivals: signed out, still scanning, or no answer
    const card = k.el('div', { cls: 'cc-rival' });
    // under the radar: practice, when rivals change and notes about this save
    const more = k.el('div', { cls: 'cc-rival cc-more' });
    const practice = () => {
      if (__STORE__) return;
      const level = PRACTICE.find(([, e]) => e === practiceEdge) ?? PRACTICE[1];
      const seg = k.el('div', { cls: 'cc-seg' }, k.el('span', { cls: 'cc-seg-k' }, 'Practice Fleet'));
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', 'Practice fleet');
      for (const [name, edge, about] of PRACTICE) {
        const b = k.button(`practice-${edge}`, name, `${name}: ${about}`, true, () => {
          practiceEdge = edge;
          k.rerender();
        }, `cc-seg-b${edge === practiceEdge ? ' on' : ''}`);
        b.setAttribute('aria-pressed', String(edge === practiceEdge));
        seg.append(b);
      }
      more.append(seg, k.button('raid-practice', [art(k, TARGET_ART), k.el('span', { cls: 'cc-act-text' }, 'Practice Fight', k.el('small', {}, `${level[0]} fleet, free, uses no raids`))],
        `Practice Fight against a ${level[0].toLowerCase()} fleet: ${level[2]}. It pays nothing and uses none of your raids.`, true,
        () => void startRaid(practiceFoe(practiceEdge), true), 'cc-act cc-practice'));
    };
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
      if (rivals.length) body.append(k.el('p', { cls: 'cc-scope-tip' }, 'Tap a dot to size up that fleet.'));
      else card.append(k.el('p', {}, 'No rivals in range right now.'));
      practice();
      more.append(k.el('small', { cls: 'cc-later' }, `New rivals come into range in ${hours(Math.max(0, list.changeAt * 1000 - now)).short}.`));
    }
    if (!token() || !list) practice();
    if (game.s.devUsed) more.append(k.el('small', {}, 'This save was changed with the Developer Panel, so it only meets drifting outposts and stays off the boards.'));
    if (card.childElementCount) body.append(card);
    body.append(howTo(k));
    if (more.childElementCount) body.append(more);
    paintView(k);
  }

  // ---- the preview: a pop-up over the radar that fades in when a dot or the dreadnought's bar is tapped
  view.querySelector('.sheet-close')!.addEventListener('click', () => closePopup(view));
  view.addEventListener('close', () => {
    if (!viewing) return;
    const from = viewing === 'rival' ? `blip-${picked}` : 'dread-open';
    viewing = null;
    kit?.rerender();
    // the dot was redrawn while the preview was up, so focus is handed back by hand
    (document.querySelector(`dialog[open] [data-key="${from}"]`) as HTMLElement | null)?.focus();
  });
  function openView(what: 'rival' | 'dread', k: MenuKit) {
    viewing = what;
    k.rerender();
    (view.querySelector('.cc-view-body') as HTMLElement).scrollTop = 0;
    if (!view.open) view.showModal();
  }
  // Takes the preview down at once, for a fight about to start or a view being left.
  function dropView() {
    viewing = null;
    if (view.open) view.close();
  }
  // Fills the preview with what is known now, keeping its place and the focused button.
  function paintView(k: MenuKit) {
    if (!viewing) return;
    const title = view.querySelector('h2') as HTMLElement;
    const body = view.querySelector('.cc-view-body') as HTMLElement;
    const foot = view.querySelector('.cc-view-foot') as HTMLElement;
    const key = view.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    const at = body.scrollTop;
    body.replaceChildren();
    foot.replaceChildren();
    view.classList.toggle('dread', viewing === 'dread');
    if (viewing === 'dread') dreadView(title, body, foot, k);
    else {
      const t = list?.outposts.find((x) => x.id === picked);
      if (t) rivalView(title, body, foot, t, k);
      else body.append(k.el('p', {}, 'That outpost has drifted out of range.'));
    }
    body.scrollTop = at;
    if (key) (view.querySelector(`[data-key="${key}"]`) as HTMLElement | null)?.focus();
  }

  // One rival up close: how it compares, its fleet and tactic, what a win pays, and Raid.
  function rivalView(title: HTMLElement, body: HTMLElement, foot: HTMLElement, t: Outpost, k: MenuKit) {
    if (!list) return;
    const now = Date.now();
    title.textContent = t.name;
    const v = verdict(t);
    const odds = game.raidOdds(t);
    const loot = game.raidLoot(odds, now);
    const haul = haulOf(t);
    const look = lookOf(t);
    const mine = game.fleetPower();
    const head = k.el('div', { cls: 'cc-target' }, badge(k, TARGET_ART, 'gold'),
      k.el('span', { cls: 'cc-target-text' },
        k.el('span', { cls: 'cc-target-name' }, pill(k, v.tag, v.cls === 'easy' ? 'good' : v.cls === 'hard' ? 'bad' : 'gold')),
        k.el('small', {}, `${t.owner ? `${t.owner}'s colony` : 'Drifting outpost'} · Fortitude ${t.fort} · ${look.drones ? `${look.drones} drone${look.drones > 1 ? 's' : ''}` : 'no drones'}`)));
    const vs = k.el('div', { cls: 'cc-vs' },
      k.el('span', { cls: 'cc-vs-lbl' }, k.el('span', {}, `You ${fmt(mine)}`), k.el('span', {}, `Them ${fmt(t.power)}`)),
      k.el('span', { cls: 'cc-vs-bar' }, k.el('i', {}), k.el('i', {})));
    vs.setAttribute('role', 'img');
    vs.setAttribute('aria-label', `Fleet Power: you ${fmt(mine)}, them ${fmt(t.power)}. ${v.text}.`);
    const [a, b] = vs.querySelectorAll('i');
    a.style.flexGrow = String(Math.max(1, mine));
    b.style.flexGrow = String(Math.max(1, t.power));
    const rate = rateText(odds.rate);
    const prize = pills(k,
      pill(k, `${rate} Pay Rate`, odds.kind === 'easy' ? 'bad' : odds.kind === 'hard' ? 'good' : 'gold', 'i-bolt'),
      pill(k, `${money(haul)} Haul`, '', 'i-coin'),
      pill(k, `${money(loot.coins)} Pay`, '', 'i-coin'),
      ...(loot.crystals ? [pill(k, String(loot.crystals), '', 'i-crystal')] : []),
      pill(k, `${loot.parts} ${RARITY[loot.part].name} Parts`, '', 'i-gear'));
    const prizeText = `${rate} pay rate. Their rovers carry ${sayMoney(haul)} coins, and a win also pays ${sayMoney(loot.coins)} coins${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${loot.parts} ${RARITY[loot.part].name} Parts.`;
    prize.setAttribute('aria-label', prizeText);
    prize.setAttribute('role', 'group');
    const left = list.left;
    const rateNote = k.el('small', { cls: 'cc-rate-note' }, odds.kind === 'easy' ? `Easy fights pay little${loot.crystals ? '' : ', give no Eon Crystals back'} and don't count towards Raids Won.`
      : odds.kind === 'hard' ? `Stronger fleets pay the most${loot.part !== game.partRarity() ? ', with rarer parts' : ''}.` : 'Even fights pay the usual rate. Stronger rivals pay more.');
    const tac = TACTICS[tacticOf(t)];
    const cost = game.raidCost();
    const short = cost > game.s.crystals;
    const tactic = k.el('p', { cls: 'cc-fact tactic' }, badge(k, TACTIC_ART[tacticOf(t)], 'red'), k.el('span', {}, k.el('b', {}, `Tactic: ${tac.name}`), k.el('small', {}, tac.tip)));
    body.append(head, fleetPic(k, look), vs, tactic, prize, rateNote);
    // under the word: what launching costs and the raids left of the day's, as two small pills
    const fact = (...kids: (Node | string)[]) => k.el('span', { cls: 'cc-raid-fact' }, ...kids);
    const facts = k.el('span', { cls: 'cc-raid-facts' }, ...(left < 1 ? [fact(`Next in ${hours(Math.max(0, list.nextAt * 1000 - now)).short}`)]
      : [fact(art(k, 'i-crystal'), short ? `Need ${cost}` : cost ? String(cost) : 'Free'), fact(`${left}/${list.limit}`)]));
    foot.append(k.button('raid-go', [k.el('span', { cls: 'cc-raid-word' }, art(k, 'i-bolt'), 'Raid'), facts],
      left < 1 ? 'You have no raids left for now.' : short ? `Launching a raid costs ${cost} Eon Crystals. You have ${fmt(game.s.crystals)}.`
        : `Raid ${t.name}. ${v.text}. Tactic: ${tac.name}. ${tac.tip} ${cost ? `Launching costs ${cost} Eon Crystals, spent whether you win, lose or retreat.` : launchText()} ${left > 1 ? `Uses 1 of your ${left} raids left` : 'Your last raid for now'}. ${prizeText}`,
      left > 0 && !short, () => void startRaid(t), 'cc-act cc-raid-go stack'));
  }

  // The weekly dreadnought's bar over the modifier: its hull at a glance and whether a strike or
  // a bounty is waiting. A tap opens the whole of it in the preview.
  function dreadBar(body: HTMLElement, k: MenuKit) {
    if (!token()) return;
    void loadDread();
    const now = Date.now();
    const d = dread;
    const leftPct = !d || d.felled ? 0 : Math.max(1, Math.ceil((d.hull / d.max) * 100));
    const wait = d ? span(Math.max(0, d.nextAt * 1000 - now)) : null;
    const leaves = d ? span(Math.max(0, d.endsAt * 1000 - now)) : null;
    const ready = !!d && (d.bounty || (!d.felled && !d.struckToday));
    const [note, said] = !d ? (dreadLoad === 'failed' ? ['Couldn’t reach it. Tap to try again.', 'Couldn’t reach it. Opens a way to try again.'] : ['Scanning…', 'Scanning.'])
      : d.bounty ? ['Bounty ready to collect', 'A bounty is ready to collect.']
        : d.felled ? [`Next one in ${leaves!.short}`, `The next one arrives in ${leaves!.spoken}.`]
          : d.struckToday ? [`Next strike in ${wait!.short}`, `Your next strike is in ${wait!.spoken}.`] : ['Strike ready', 'Your strike is ready.'];
    const text = k.el('span', { cls: 'cc-target-text' },
      k.el('span', { cls: 'cc-target-name' }, k.el('b', {}, 'Weekly Dreadnought'), ...(d ? [pill(k, d.felled ? 'Destroyed' : `Hull ${leftPct}%`, d.felled ? 'good' : 'bad')] : [])),
      ...(d ? [k.el('span', { cls: 'cc-hull-bar' }, k.el('i', {}))] : []),
      k.el('small', { cls: ready ? 'ready' : '' }, note));
    const fill = text.querySelector<HTMLElement>('.cc-hull-bar i');
    if (fill) fill.style.width = `${leftPct && Math.max(2, leftPct)}%`;
    const b = k.button('dread-open', [badge(k, dreadLogo(), 'red ship'), text, art(k, CHEVRON_ART)],
      `Weekly Dreadnought${d ? `: ${d.name}, ${d.felled ? 'destroyed' : `hull ${leftPct}%`}` : ''}. ${said}`, true, () => openView('dread', k), 'cc-dread-bar');
    b.setAttribute('aria-haspopup', 'dialog');
    body.append(b);
  }

  // The weekly dreadnought up close: the shared hull, this colony's part in wearing it down, the
  // day's strike and, once it has fallen, the bounty.
  function dreadView(title: HTMLElement, card: HTMLElement, foot: HTMLElement, k: MenuKit) {
    const now = Date.now();
    const d = dread;
    title.textContent = d?.name ?? 'Weekly Dreadnought';
    if (!d) {
      if (dreadLoad === 'failed') {
        card.append(k.el('p', { cls: 'cc-warn' }, 'Couldn’t reach the dreadnought. Check your connection and try again.'),
          k.button('dread-retry', 'Try Again', 'Look for the dreadnought again', true, () => void loadDread(true), 'mini'));
      } else {
        card.append(k.el('p', {}, 'Scanning for the dreadnought…'));
        void loadDread();
      }
      return;
    }
    void loadDread();
    const left = d.hull / d.max;
    const leftPct = d.felled ? 0 : Math.max(1, Math.ceil(left * 100));
    const loot = game.dreadLoot(now);
    const lootText = `${sayMoney(loot.coins)} coins${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${loot.parts} ${RARITY[loot.part].name} Parts`;
    const leaves = span(Math.max(0, d.endsAt * 1000 - now));
    card.append(k.el('div', { cls: 'cc-target' }, badge(k, dreadLogo(), 'red ship'),
      k.el('span', { cls: 'cc-target-text' },
        k.el('span', { cls: 'cc-target-name' }, pill(k, d.felled ? 'Destroyed' : `Hull ${leftPct}%`, d.felled ? 'good' : 'bad')),
        k.el('small', {}, d.felled ? `A new dreadnought arrives in ${leaves.short}` : `Pirate dreadnought · leaves in ${leaves.short}`))));
    const hull = k.el('div', { cls: 'cc-hull' },
      k.el('span', { cls: 'cc-hull-lbl' }, k.el('span', {}, 'Shared Hull'), k.el('span', {}, `${fmt(Math.ceil(d.hull))} of ${fmt(d.max)}`)),
      k.el('span', { cls: 'cc-hull-bar' }, k.el('i', {})));
    hull.setAttribute('role', 'img');
    hull.setAttribute('aria-label', d.felled ? 'Shared hull: destroyed' : `Shared hull: ${leftPct}% left, ${fmt(Math.ceil(d.hull))} of ${fmt(d.max)}`);
    (hull.querySelector('i') as HTMLElement).style.width = `${d.felled ? 0 : Math.max(2, left * 100)}%`;
    card.append(hull);
    const facts = pills(k,
      pill(k, `Your Hull Damage: ${fmt(Math.round(d.mine))}`, d.mine > 0 ? 'gold' : ''),
      pill(k, d.crew === 1 ? '1 Colony Fighting' : `${fmt(d.crew)} Colonies Fighting`));
    facts.setAttribute('role', 'group');
    facts.setAttribute('aria-label', `Your Hull Damage this week: ${fmt(Math.round(d.mine))}. ${d.crew === 1 ? '1 colony has' : `${fmt(d.crew)} colonies have`} struck it.`);
    card.append(facts);
    const prize = pills(k, pill(k, `${money(loot.coins)} Bounty`, '', 'i-coin'), ...(loot.crystals ? [pill(k, String(loot.crystals), '', 'i-crystal')] : []), pill(k, `${loot.parts} ${RARITY[loot.part].name} Parts`, '', 'i-gear'));
    prize.setAttribute('role', 'group');
    prize.setAttribute('aria-label', `Bounty for every colony that struck it, once it falls: ${lootText}.`);
    const claim = () => k.button('dread-claim', [art(k, 'i-crystal'), k.el('span', { cls: 'cc-act-text' }, 'Collect Bounty', k.el('small', {}, d.bountyName))],
      `Collect your bounty for ${d.bountyName}: ${lootText}.`, !claiming, () => void claimBounty(), 'cc-act cc-raid-go cc-dread-go');
    if (d.felled) {
      if (d.bounty) {
        card.append(k.el('p', {}, 'The hull has fallen! Every colony that struck it shares the bounty.'), prize);
        foot.append(claim());
      } else card.append(k.el('p', {}, d.mine > 0 ? 'The hull has fallen and your bounty is collected.' : 'The hull fell before your colony struck it, so there is no bounty this time.'));
      return;
    }
    card.append(prize, k.el('small', { cls: 'cc-rate-note' }, 'Every colony wears down the same hull. One free strike a day pays coins for the Hull Damage you score; when the hull falls, every colony that struck it shares the bounty.'));
    // last week's bounty, still waiting
    if (d.bounty) foot.append(claim());
    const wait = span(Math.max(0, d.nextAt * 1000 - now));
    foot.append(k.button('dread-strike', [art(k, 'i-bolt'), k.el('span', { cls: 'cc-act-text' }, 'Strike', k.el('small', {}, d.struckToday ? `Next strike in ${wait.short}` : 'Free, once a day'))],
      d.struckToday ? `You have struck ${d.name} today. Your next strike is in ${wait.spoken}.`
        : `Strike ${d.name}. Fight one section of its hull and score all the Hull Damage you can. Free once a day, and it uses none of your raids. The bounty when it falls: ${lootText}.`,
      !d.struckToday, () => void startStrike(), 'cc-act cc-raid-go cc-dread-go'));
    if (game.s.devUsed) card.append(k.el('small', {}, 'This save was changed with the Developer Panel, so its strikes pay coins but leave the shared hull as it is.'));
  }

  // The colony that raided you, as a rival to raid back: the server fills in its fleet when the
  // raid starts. The Developer Panel's made-up raider is fought as a practice fight.
  function raidBackFoe(n: RaidNote): Outpost {
    return { id: n.id, name: n.colony, owner: n.by, fort: 0, stage: 1, power: game.fleetPower(), fleet: isPlayer(n.id) ? null : game.fleetLook(), haul: null };
  }

  // The practice fleets to pick from: a name, its Fleet Power against yours, and what that means.
  const PRACTICE: [string, number, string][] = [
    ['Weaker', -DUEL.practiceEdge, `${DUEL.practiceEdge} Fleet Power below yours`],
    ['Even', 0, 'as strong as yours'],
    ['Stronger', DUEL.practiceEdge, `${DUEL.practiceEdge} Fleet Power above yours`],
  ];

  // A copy of the player's own fleet to practise on, `edge` Fleet Power above it.
  function practiceFoe(edge: number): Outpost {
    const level = PRACTICE.find(([, e]) => e === edge);
    return { id: 'practice', name: level && edge ? `${level[0]} Practice Fleet` : 'Practice Fleet', owner: '', fort: game.s.cc.tracks.fort, stage: Math.max(1, game.s.cc.stage), power: Math.max(1, game.fleetPower() + edge), fleet: game.fleetLook(), haul: null, tactic: game.s.cc.tactic };
  }

  function namePart(body: HTMLElement, k: MenuKit) {
    const c = game.s.cc;
    body.append(sectionHead(k, 'Colony Name'));
    const R = COMMAND.rename;
    const named = !!c.name;
    const wait = named ? game.renameWait() : 0;
    body.append(k.el('p', { cls: 'hint' }, named
      ? `Other colonies see this name when you raid them and on the leaderboards. Changing it costs ${R.crystals} Eon Crystals, once every ${R.days} days.`
      : `Name your colony to start raiding. Other colonies see it when you raid them and on the leaderboards. The first name is free; changing it later costs ${R.crystals} Eon Crystals, once every ${R.days} days.`));
    body.append(k.el('p', { cls: 'hint cc-note' }, colonyName()));
    const form = k.el('form', { cls: 'cc-name' });
    const input = k.el('input', { type: 'text', maxLength: COMMAND.nameMax, value: nameDraft ?? c.name, autocomplete: 'off' });
    input.oninput = () => {
      nameDraft = input.value;
    };
    input.id = 'cc-name-input';
    input.dataset.key = 'cc-name';
    input.setAttribute('aria-label', `Colony name, 3 to ${COMMAND.nameMax} letters, digits or spaces`);
    input.placeholder = 'Colony name';
    const isArmed = !!renameArmed && renameArmed.until > Date.now();
    const short = named && game.s.crystals < R.crystals;
    const save = k.el('button', { type: 'submit', cls: 'mini ' + (wait > 0 || short ? '' : isArmed ? 'hot confirming' : 'buy') });
    save.dataset.key = 'cc-name-save';
    if (!named) save.append('Save');
    else if (wait > 0) save.append(`In ${renameIn(wait)}`);
    else if (isArmed) save.append('Tap to Confirm');
    else save.append('Rename ', useArt('i-crystal'), String(R.crystals));
    save.setAttribute('aria-label', !named ? 'Save the colony name. The first name is free.'
      : wait > 0 ? `The name can be changed again in ${renameIn(wait)}.`
        : isArmed ? `Confirm: rename the colony for ${R.crystals} Eon Crystals.`
          : `Rename the colony for ${R.crystals} Eon Crystals.${short ? ' Not enough Eon Crystals.' : ''}`);
    if (wait > 0 || short) save.setAttribute('aria-disabled', 'true');
    form.append(input, save);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const name = input.value.replace(/\s+/g, ' ').trim();
      const say = (t: string, bad = true) => {
        nameNote = t;
        if (bad) o.sound.no();
        o.save();
        o.speak(nameNote);
        k.rerender();
      };
      if (named && name === c.name) return say('That is already your colony\'s name.');
      if (!new RegExp(`^[A-Za-z0-9_' ]{3,${COMMAND.nameMax}}$`).test(name)) return say(`Use 3 to ${COMMAND.nameMax} letters, digits or spaces.`);
      if (rudeName(name)) return say('That name isn\'t allowed. Try another.');
      if (named && wait > 0) return say(`You can change the name again in ${renameIn(game.renameWait())}.`);
      if (named && game.s.crystals < R.crystals) return say(`Renaming costs ${R.crystals} Eon Crystals. You need ${fmt(R.crystals - game.s.crystals)} more.`);
      if (named && !(renameArmed && renameArmed.name === name && renameArmed.until > Date.now())) {
        renameArmed = { name, until: Date.now() + 4000 };
        window.setTimeout(() => {
          if (renameArmed && renameArmed.until <= Date.now()) {
            renameArmed = null;
            k.rerender();
          }
        }, 4100);
        return say(`Tap again to rename the colony to ${name} for ${R.crystals} Eon Crystals.`, false);
      }
      renameArmed = null;
      if (token()) {
        try {
          const r = await call('colony', { body: { token: token(), ...colonySnap(name) } });
          if (r.status !== 200) {
            return say(r.data.error === 'blocked_name' ? 'That name isn\'t allowed. Try another.'
              : r.data.error === 'rename_wait' ? `You can change the name again in ${renameIn(Number(r.data.wait) * 1000)}.`
                : `Use 3 to ${COMMAND.nameMax} letters, digits or spaces.`);
          }
          synced = '';
        } catch {
          return say('Couldn\'t reach your account. Check your connection and try again.');
        }
      }
      if (named) {
        game.s.crystals -= R.crystals;
        c.renamedAt = Date.now();
        o.log('colony-renamed');
      }
      c.name = name;
      nameDraft = null;
      o.sound.claim();
      if (raidWaits) {
        raidWaits = false;
        const msg = `Your colony is now ${name}. Ready to raid!`;
        nameNote = '';
        tab = 'radar';
        o.save();
        o.speak(msg);
        o.toast(msg);
        openView('rival', k);
        return;
      }
      say(token() ? `Your colony is now ${name}.` : `Your colony is now ${name}, on this device. Sign in on your Profile for other colonies to see it.`, false);
    };
    body.append(form);
    if (nameNote) body.append(k.el('p', { cls: 'hint cc-note' }, nameNote));
    body.append(sectionHead(k, 'Your Record'));
    const dl = k.el('dl', { cls: 'cc-tiles' });
    for (const [a, b] of [['Raids Won', fmt(c.won)], ['Times Raided', fmt(c.log.length)], ['Fleet Power', fmt(game.fleetPower())]]) {
      dl.append(k.el('div', { cls: 'cc-tile' }, k.el('dd', {}, b), k.el('dt', {}, a)));
    }
    body.append(dl);
    const won = (Object.keys(MEDALS) as Medal[]).map((m) => {
      const p = pill(k, `${MEDALS[m].name}: ${fmt(c.medals[m])}`, c.medals[m] ? 'gold' : '');
      p.prepend(art(k, MEDAL_ART));
      return p;
    });
    const row = pills(k, ...won);
    row.classList.add('cc-medals');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Raid medals earned');
    body.append(row);
    body.append(k.el('p', { cls: 'hint' }, 'The raid and Fortitude leaderboards are on your Profile.'));
    body.append(k.button('open-boards', 'Open Leaderboards', 'Open your Profile and its leaderboards', true, () => { o.closeMenu(); o.openProfile(); }, 'mini'));
  }

  function buildingPart(body: HTMLElement, k: MenuKit) {
    const c = game.s.cc;
    body.append(sectionHead(k, 'Command Center'));
    const st = COMMAND.stages[c.stage - 1];
    const stagePills = (x: typeof st) => pills(k,
      pill(k, `+${pct(x.shield - 1)} raid health`, x.shield > 1 ? 'good' : ''),
      pill(k, `${RAID.perDay + x.raids} raids a day`),
      pill(k, `+${pct(x.loot - 1)} raid pay`, x.loot > 1 ? 'good' : ''));
    const pips = k.el('span', { cls: 'cc-pips' }, ...COMMAND.stages.map((_, j) => k.el('i', { cls: j < c.stage ? 'on' : '' })));
    pips.setAttribute('aria-hidden', 'true');
    const card = k.el('div', { cls: 'cc-card cc-stage' });
    card.append(cardTop(k, badge(k, 'i-colony', 'teal'), st.name, `Stage ${c.stage} of ${COMMAND.stages.length}`, pips), stagePills(st));
    body.append(card);
    const next = COMMAND.stages[c.stage];
    const price = game.stagePrice();
    if (next && price !== null) {
      const up = k.el('div', { cls: 'cc-card cc-stage next' });
      up.append(cardTop(k, badge(k, 'i-star', 'gold'), `Next: ${next.name}`, `Stage ${c.stage + 1} of ${COMMAND.stages.length}`), stagePills(next));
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
      return [tab, picked, practiceEdge, c.tactic, JSON.stringify(c.orders), c.stage, c.name, JSON.stringify(c.tracks), c.hits.length, c.log.length, c.won, game.shieldDown(now), game.safeUntil() > now, Math.round(game.shieldDent(now) * 200),
        (['green', 'civ', 'fort'] as ShieldTrack[]).map((id) => { const p = game.trackPrice(id); return p === null ? 'max' : game.s.credits >= p; }).join(','),
        game.stagePrice() !== null && game.s.credits >= game.stagePrice()!, listState, listAt, dreadLoad, dreadAt, nameNote, !!token(), game.fleetPower(), Math.floor(now / 60000)].join('|');
    },
    // builds a view other than Supplies
    render(body: HTMLElement, k: MenuKit) {
      kit = k;
      if (tab !== 'radar') dropView();
      if (tab === 'orders') ordersTab(body, k);
      else if (tab === 'defence') shieldTab(body, k);
      else radarView(body, k);
    },
    // the head of the Supplies view (stations.ts)
    banner(k: MenuKit) {
      kit = k;
      return banner(k, 'supplies');
    },
    // the tab bar under the title, with `supplies` rewards ready to claim
    tabs(nav: HTMLElement, k: MenuKit, supplies: number) {
      kit = k;
      tabBar(nav, k, supplies);
    },
    dueling: () => raiding || o.duel.on(),
    pump,
    sync,
    // a game event, counted towards today's orders
    note(key: string, data?: Record<string, unknown>) {
      for (const def of game.orderNote(key, data)) {
        o.inOrbit(() => orderPop(def.text));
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
