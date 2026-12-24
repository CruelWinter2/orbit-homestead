// The Command Center: the Supply Depot rebuilt once signals from other colonies come in. This
// holds its reveal, its screen (a tab bar over four views: the radar of rivals, Defence, Orders
// and Supplies; Supplies is the depot's own menu, in stations.ts), the raids it flies (the
// duel itself is duel.ts) and the talk with the account server about colonies and raids. Rules
// and numbers live in COMMAND, SHIELD, RAID and DUEL (balance.ts).
import type { FleetLook, Game, RaidNote } from './game';
import type { ColonyScene } from './colonyScene';
import type { Duel, DuelResult } from './duel';
import { COMMAND, DRONE_SKINS, DUEL, HIDDEN_SKINS, ORDERS, PILOTS, RAID, RARITY, Rarity, SHIELD, SHIP_SKINS, ShieldTrack, raidClass, tidyPrice } from './balance';
import { fmt, money, sayMoney } from './format';
import { call } from './leaderboard';
import { closePopup } from './popups';
import { warp } from './warp';
import { isOnline } from './net';
import { makePilotPortrait } from './pilotPortrait';
import { makeDrone, makeShip } from './art';
import { drawPart } from './partArt';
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
  // how much stronger than the player's own fleet the practice fleet is, in Fleet Power
  let practiceEdge = 0;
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

// a real player's colony, as the server names it ("p" and the player's number)
  const isPlayer = (id: string) => /^p\d+$/.test(id);
  const lookOf = (t: Outpost) => t.fleet ?? driftLook(t.id);
  // what a win over `t` brings home from its rovers, at the fight's pay rate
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
        // the raid is spent as soon as it starts, whatever the fight does
        if (list) list.left = Math.max(0, list.left - 1);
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
      o.closeMenu();
      if (home) o.leaveColony();
      o.duel.start({ name: target.name, owner: target.owner, power: target.power, fort: target.fort, stage: target.stage, look: lookOf(target) },
        (r) => void endRaid(target, id, practice, r, home));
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
  type Report = { title: string; sub: string; badge: [art: string, tone: string]; tag: [text: string, tone: string]; prizes: Prize[]; note: string; button: string };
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
    const figures: [string, string][] = [
      ['Fight Time', `${Math.round(st.time)}s`],
      r.won ? ['Health Left', `${Math.ceil(st.health * 100)}%`] : ['Enemies Destroyed', `${st.killed} of ${st.foes}`],
      ['Units Lost', `${st.lost} of ${st.units}`],
    ];
    rep.dataset.result = r.won ? 'won' : 'lost';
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
    celebrate(r.won, v.prizes);
    (rep.querySelector('.rr-stats') as HTMLElement).replaceChildren(...figures.map(([k, n]) => node('div', '', node('dd', '', n), node('dt', '', k))));
    (rep.querySelector('.rr-note') as HTMLElement).textContent = v.note;
    (rep.querySelector('.rr-go') as HTMLButtonElement).textContent = v.button;
    repGo = go;
    rep.showModal();
  }
  function leaveReport() {
    if (!rep.open) return;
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

  // What would most help after a lost raid: whichever of Fleet Power, Fortitude or the
  // fight's abilities let the fleet down.
  function lossTip(t: Outpost, r: DuelResult): string {
    const gap = t.power - game.fleetPower();
    const fort = t.fort - game.s.cc.tracks.fort;
    if (gap >= 60) return `Their Fleet Power was ${fmt(gap)} higher. Better weapons, Laser and Fire Rate upgrades, drones and skins all raise yours.`;
    if (fort >= 5) return `Their Fortitude was ${fort} levels higher, so their fleet had more health. Raise yours under Defence.`;
    if (!r.retreated && r.stats.killed > 0 && r.left <= 0) return 'Time ran out. Hold Fire for Overdrive while their shield is down to finish fights faster.';
    return 'Raise your Shield when their flagship glows red, Repair when you are hurt, and save Overdrive for when their shield is down.';
  }

  async function endRaid(t: Outpost, id: number, practice: boolean, r: DuelResult, home: boolean) {
    raiding = false;
    o.log(practice ? 'raid-practice-end' : 'raid-end', { target: t.id, won: r.won, left: Math.round(r.left), retreated: r.retreated });
    // back to the Command Center (or orbit) once the report has been read
    const back = () => {
      tab = 'radar';
      const go = () => {
        o.duel.close();
        if (home && !o.inColony()) o.enterColony();
        if (home) o.openMenu();
      };
      if (!warp(null, home ? 'Heading Home' : 'Back to Orbit', home ? 'i-colony' : 'i-hangar', o.calm(), go)) go();
    };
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
      const res = await call('raid_end', { body: { token: token(), raid: id, won: r.won } });
      if (r.won && res.status === 200 && t.owner) haul = haulOf(t, Number(res.data.haul) || 0);
    } catch {
      // offline at the finish: the win still pays, by the haul first shown
    }
    const sub = `Raid on ${t.name}`;
    if (!r.won) {
      await loadOutposts(true);
      o.sound.no();
      report(r, {
        title: outcome, sub, badge: lostBadge, tag: ['No Coins Lost', ''], prizes: [],
        note: lossTip(t, r), button: 'OK',
      }, back);
      return;
    }
    void loadOutposts(true);
    const odds = game.raidOdds(t);
    const loot = game.raidWon(haul, odds);
    o.sound.claim();
    o.save();
    o.changed();
    o.toast([{ coin: `+${money(loot.coins + loot.haul)}` }, ...(loot.crystals ? [`+${loot.crystals} Eon Crystals`] : [])]);
    const coins = loot.coins + loot.haul;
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
      button: 'Collect',
    }, back);
  }

  // ---------------------------------------------------------------- the menu
  // ---- pieces shared by the views behind the radar: a round icon badge, pills, dark cards
  const SHIELD_ART = (broken: boolean) => `<svg viewBox="0 0 24 24"><path d="M12 2.2 20 5.2v6c0 5.3-3.4 9.1-8 10.7-4.6-1.6-8-5.4-8-10.7v-6Z" fill="${broken ? '#ff8f7a' : '#7df2d5'}" stroke="#1d1433" stroke-width="2" stroke-linejoin="round"/>`
    + (broken ? '<path d="M12.5 5 10 10.5l3.5 2L11 18" fill="none" stroke="#1d1433" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
      : '<path d="m8.3 12.2 2.6 2.6 4.8-5.2" fill="none" stroke="#1d1433" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>') + '</svg>';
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

  const RADAR_ART = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#1f5c58" stroke="#1d1433" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="none" stroke="#7df2d5" stroke-width="1.4"/><path d="M12 12 19 6.5A9.5 9.5 0 0 1 21.4 12Z" fill="#7df2d5"/><circle cx="15.5" cy="15" r="1.6" fill="#ffc93c"/></svg>';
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
      k.el('p', { cls: 'cc-hero-line' }, down ? 'Down after a raid.' : game.safeUntil() > now ? 'Repaired, and raiders are still held off.' : 'Raiders can try their luck.'),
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
          card.append(k.button(`back-${n.id}-${n.at}`, 'Raid Back', left > 0 ? `Raid ${n.colony} back` : 'You have no raids left for now.', left > 0,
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

  // Where the rivals sit on the radar, as percentages of its width and height.
  const BLIP_AT = [[32, 29], [68, 29], [20, 62], [80, 62], [50, 81]];

  // The Command Center's home: who you are, the radar of rivals and the one picked.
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
    // under the picked rival: practice, when rivals change and notes about this save
    const more = k.el('div', { cls: 'cc-rival cc-more' });
    let raidBtn: HTMLButtonElement | null = null;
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
      const t = rivals.find((x) => x.id === picked) ?? rivals[0];
      if (!t) card.append(k.el('p', {}, 'No rivals in range right now.'));
      else {
        const v = verdict(t);
        const odds = game.raidOdds(t);
        const loot = game.raidLoot(odds, now);
        const haul = haulOf(t);
        const look = lookOf(t);
        const mine = game.fleetPower();
        const head = k.el('div', { cls: 'cc-target' }, badge(k, TARGET_ART, 'gold'),
          k.el('span', { cls: 'cc-target-text' },
            k.el('span', { cls: 'cc-target-name' }, k.el('b', { cls: 'cc-rival-name' }, t.name), pill(k, v.tag, v.cls === 'easy' ? 'good' : v.cls === 'hard' ? 'bad' : 'gold')),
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
        const rateNote = k.el('small', { cls: 'cc-rate-note' }, odds.kind === 'easy' ? 'Easy fights pay little and don\'t count towards Raids Won.'
          : odds.kind === 'hard' ? `Stronger fleets pay the most${loot.part !== game.partRarity() ? ', with rarer parts' : ''}.` : 'Even fights pay the usual rate. Stronger rivals pay more.');
        card.append(head, fleetPic(k, look), vs, prize, rateNote);
        raidBtn = k.button('raid-go', [art(k, 'i-bolt'), k.el('span', { cls: 'cc-act-text' }, 'Raid',
            k.el('small', {}, left > 1 ? `${left} raids left` : left === 1 ? 'Last raid' : `Next in ${hours(Math.max(0, list.nextAt * 1000 - now)).short}`))],
          left > 0 ? `Raid ${t.name}. ${v.text}. ${left > 1 ? `Uses 1 of your ${left} raids left` : 'Your last raid for now'}. ${prizeText}` : 'You have no raids left for now.',
          left > 0, () => void startRaid(t), 'cc-act cc-raid-go');
      }
      practice();
      more.append(k.el('small', { cls: 'cc-later' }, `New rivals come into range in ${hours(Math.max(0, list.changeAt * 1000 - now)).short}.`));
    }
    if (!token() || !list) practice();
    if (game.s.devUsed) more.append(k.el('small', {}, 'This save was changed with the Developer Panel, so it only meets drifting outposts and stays off the boards.'));
    body.append(card);
    // the Raid button stays at the foot of the screen until the card has scrolled into view
    if (raidBtn) body.append(k.el('div', { cls: 'cc-raid-dock' }, raidBtn));
    if (more.childElementCount) body.append(more);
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
    return { id: 'practice', name: level && edge ? `${level[0]} Practice Fleet` : 'Practice Fleet', owner: '', fort: game.s.cc.tracks.fort, stage: Math.max(1, game.s.cc.stage), power: Math.max(1, game.fleetPower() + edge), fleet: game.fleetLook(), haul: null };
  }

  function namePart(body: HTMLElement, k: MenuKit) {
    const c = game.s.cc;
    body.append(sectionHead(k, 'Colony Name'));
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
    body.append(sectionHead(k, 'Your Record'));
    const dl = k.el('dl', { cls: 'cc-tiles' });
    for (const [a, b] of [['Raids Won', fmt(c.won)], ['Times Raided', fmt(c.log.length)], ['Fleet Power', fmt(game.fleetPower())]]) {
      dl.append(k.el('div', { cls: 'cc-tile' }, k.el('dd', {}, b), k.el('dt', {}, a)));
    }
    body.append(dl);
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
      return [tab, picked, practiceEdge, JSON.stringify(c.orders), c.stage, c.name, JSON.stringify(c.tracks), c.hits.length, c.log.length, c.won, game.shieldDown(now), game.safeUntil() > now, Math.round(game.shieldDent(now) * 200),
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
