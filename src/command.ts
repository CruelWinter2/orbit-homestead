// The Command Center: the Supply Depot rebuilt once signals from other colonies come in. This
// holds its reveal, its menu's Shield, Raids, Colony and Rankings sections (Supplies is the
// depot's own, in stations.ts), the raid itself, and the talk with the account server about
// colonies and raids. Rules and numbers live in COMMAND, SHIELD and RAID (balance.ts).
import type { Game, RaidNote } from './game';
import type { ColonyScene } from './colonyScene';
import { COMMAND, ORDERS, RAID, RARITY, SHIELD, ShieldTrack } from './balance';
import { fmt, money, say, sayMoney } from './format';
import { call } from './leaderboard';
import { closePopup } from './popups';
import { isOnline } from './net';
import { makePilotPortrait } from './pilotPortrait';
import { makeShip } from './art';
import type { ToastPart } from './toastPart';

export type CommandTab = 'orders' | 'supplies' | 'shield' | 'raids' | 'colony' | 'rankings';
export const COMMAND_TABS: { id: CommandTab; name: string; about: string }[] = [
  { id: 'orders', name: 'Orders', about: 'Today\'s three orders and their rewards' },
  { id: 'supplies', name: 'Supplies', about: 'Trading post and rewards' },
  { id: 'shield', name: 'Shield', about: 'Forcefield upgrades and repairs' },
  { id: 'raids', name: 'Raids', about: 'Outposts to raid, and who raided you' },
  { id: 'colony', name: 'Colony', about: 'Your colony name and the Command Center itself' },
  { id: 'rankings', name: 'Rankings', about: 'This week\'s top raiders' },
];

// What the menu's builders in stations.ts lend this module.
export interface MenuKit {
  el: <K extends keyof HTMLElementTagNameMap>(tag: K, props?: Partial<HTMLElementTagNameMap[K]> & { cls?: string }, ...kids: (Node | string)[]) => HTMLElementTagNameMap[K];
  button: (key: string, text: string | (Node | string)[], label: string, enabled: boolean, onClick: () => void, cls?: string) => HTMLButtonElement;
  after: (msg: string, toast?: ToastPart | ToastPart[]) => void;
  coins: (amount: string) => Node[];
  rerender: () => void;
}

export interface Outpost { id: string; name: string; owner: string; fort: number; stage: number; sector: number }
interface OutpostList { outposts: Outpost[]; left: number; limit: number; nextAt: number; changeAt: number }
interface TopRow { rank: number | null; name: string; value: number; colony?: string }

export interface CommandDeps {
  game: Game;
  scene: () => ColonyScene;
  speak: (t: string) => void;
  toast: (t: ToastPart | ToastPart[]) => void;
  sound: { ok: () => void; no: () => void; claim: () => void; crate: () => void; hit: () => void; hammer: () => void };
  save: () => void;
  changed: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
  calm: () => boolean;
  // true while something else has the screen (a pop-up, the tutorial, a menu)
  busy: () => boolean;
  inColony: () => boolean;
  enterColony: () => void;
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
  const raidDlg = document.getElementById('raid') as HTMLDialogElement;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let tab: CommandTab = 'orders';
  // the outposts as the server last gave them, and how the asking went
  let list: OutpostList | null = null;
  let listState: 'idle' | 'loading' | 'failed' | 'signed-out' = 'idle';
  let listAt = 0;
  let top: { rows: TopRow[]; me: TopRow | null } | null = null;
  let topState: 'idle' | 'loading' | 'failed' = 'idle';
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
          '"Your forcefield has three tracks now: Greenhouse, Civilization and Fortitude. Raise Fortitude and raiders will have a hard time breaking in."',
          '"And when you feel like it, we can raid their outposts too. A broken forcefield pays well."',
        ], [{ label: 'Open Command Center', primary: true, go: () => { tab = 'shield'; o.openMenu(); } }, { label: 'Later' }], ondra());
      } else {
        const st = COMMAND.stages[stage - 1];
        show(`${st.name} Complete`, [`Forcefield strength in raids: ${pct(st.shield - 1)} more. Raids a day: ${RAID.perDay + st.raids}.${st.loot > 1 ? ` Raid pay: ${pct(st.loot - 1)} more.` : ''}`], [{ label: 'OK', primary: true }]);
      }
    }, o.sound.hammer);
  }

  // ---------------------------------------------------------------- the server
  // Tells the server how the colony stands, whenever that has changed.
  async function sync(force = false) {
    const c = game.s.cc;
    if (!token() || c.stage < 1) return;
    // a save changed with the Developer Panel is kept out of other colonies' sight
    const snap = { name: c.name, fort: c.tracks.fort, green: c.tracks.green, civ: c.tracks.civ, stage: c.stage, sector: game.s.maxSector, hidden: game.s.devUsed };
    const key = JSON.stringify(snap);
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
      for (const n of raids) game.raided({ by: String(n.by), colony: String(n.colony), at: Number(n.at) * 1000, id: String(n.id) });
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
    const who = n > 1 ? `${n} raiders broke your forcefield. The last was ${last.by} of ${last.colony}.` : `${last.by} of ${last.colony} broke your forcefield.`;
    const tell = () => show('Your Colony Was Raided', [
      who,
      `Your Greenhouse and Civilization buffs are down ${pct(game.shieldDent())} until the forcefield heals. Nothing else was taken, and raiders leave you alone for ${RAID.protectHours} hours.`,
    ], [
      { label: 'Raid Back', primary: true, go: () => { tab = 'raids'; if (!o.inColony()) o.enterColony(); o.openMenu(); } },
      { label: 'OK' },
    ]);
    // told as soon as nothing else has the screen
    const wait = () => {
      if (pop.open || raid.on || o.busy()) setTimeout(wait, 1500);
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

  async function loadTop() {
    if (topState === 'loading') return;
    topState = 'loading';
    try {
      const r = await call('top', { query: { board: 'raids', week: '1', ...(token() ? { token: token() } : {}) } });
      if (r.status !== 200 || !Array.isArray(r.data.rows)) throw new Error(String(r.status));
      top = { rows: r.data.rows, me: r.data.me };
      topState = 'idle';
    } catch {
      topState = 'failed';
    }
    kit?.rerender();
  }

  // ---------------------------------------------------------------- the raid
  interface Bolt { x: number; y: number; tx: number; ty: number; t: number }
  interface Shard { x: number; y: number; vx: number; vy: number; r: number; spin: number }
  const raid = {
    on: false, id: 0, target: null as Outpost | null, hp: 0, max: 0, left: 0, last: 0, practice: false,
    bolts: [] as Bolt[], flashes: [] as { x: number; y: number; t: number }[], shards: [] as Shard[],
    lastTap: 0, said: 1, saidTime: RAID.seconds, over: 0, ship: null as ReturnType<typeof makeShip> | null, autoBolt: 0,
  };
  const canvas = document.getElementById('raid-canvas') as HTMLCanvasElement;
  const hpBar = document.getElementById('raid-hp') as HTMLElement;
  const timeEl = document.getElementById('raid-time') as HTMLElement;
  const fireBtn = document.getElementById('raid-fire') as HTMLButtonElement;

  async function startRaid(t: Outpost, practice = false) {
    if (raid.on) return;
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
          void loadOutposts(true);
          return;
        }
        id = Number(r.data.raid);
        target = r.data.target as Outpost;
      } catch {
        o.sound.no();
        o.speak('Couldn\'t reach the outposts. Check your connection and try again.');
        o.toast('Couldn\'t reach the outposts');
        return;
      }
    }
    const max = game.raidHp(target.fort, target.stage);
    Object.assign(raid, {
      on: true, id, target, hp: max, max, left: RAID.seconds, last: performance.now(), practice, bolts: [], flashes: [], shards: [],
      said: 1, saidTime: RAID.seconds, over: 0, autoBolt: 0,
      ship: makeShip(game.s.shipSkin, game.s.pilot, 0.5, dpr),
    });
    (document.getElementById('raid-target') as HTMLElement).textContent = `${target.name}${target.owner ? `, ${target.owner}'s colony` : ', a drifting outpost'} · Fortitude ${target.fort}`;
    fireBtn.hidden = false;
    raidDlg.showModal();
    sizeCanvas();
    paintBars();
    o.log('raid-start', { target: target.id, fort: target.fort, practice });
    o.speak(`Raiding ${target.name}. Break its forcefield in ${RAID.seconds} seconds. Your fleet fires by itself; press Fire to add your own shots.`);
    requestAnimationFrame(raidFrame);
  }

  function sizeCanvas() {
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
  }

  // where the forcefield sits in the picture
  function dome() {
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    return { w, h, cx: w / 2, base: h * 0.5, rx: Math.min(w * 0.4, 150), ry: Math.min(h * 0.34, 120) };
  }

  function hit(dmg: number, visible: boolean) {
    if (!raid.on || raid.over) return;
    raid.hp = Math.max(0, raid.hp - dmg);
    if (visible) {
      const d = dome();
      const a = Math.PI * (0.2 + Math.random() * 0.6);
      const tx = d.cx - Math.cos(a) * d.rx * 0.92;
      const ty = d.base - Math.sin(a) * d.ry * 0.92;
      raid.bolts.push({ x: d.cx + (Math.random() - 0.5) * 14, y: d.h - 78, tx, ty, t: 0 });
    }
  }

  function fire() {
    const now = performance.now();
    if (!raid.on || raid.over || now - raid.lastTap < 110) return;
    raid.lastTap = now;
    hit(game.shipVolley(), true);
    o.sound.hit();
  }
  fireBtn.addEventListener('click', fire);
  canvas.addEventListener('pointerdown', fire);

  function paintBars() {
    const k = raid.max ? raid.hp / raid.max : 0;
    (hpBar.querySelector('span') as HTMLElement).style.width = `${k * 100}%`;
    (hpBar.querySelector('b') as HTMLElement).textContent = `${Math.ceil(k * 100)}%`;
    hpBar.setAttribute('aria-valuenow', String(Math.ceil(k * 100)));
    hpBar.setAttribute('aria-valuetext', `${Math.ceil(k * 100)} percent of the forcefield left`);
    const t = `${Math.ceil(raid.left)}s`;
    if (timeEl.textContent !== t) timeEl.textContent = t;
  }

  function raidFrame(now: number) {
    if (!raid.on) return;
    const dt = Math.min(0.1, (now - raid.last) / 1000);
    raid.last = now;
    if (!raid.over) {
      raid.left = Math.max(0, raid.left - dt);
      hit(game.dps({}, true, false) * dt, false);
      raid.autoBolt -= dt;
      if (raid.autoBolt <= 0) {
        raid.autoBolt = 0.16;
        hit(0, true);
      }
      const k = raid.hp / raid.max;
      for (const mark of [0.75, 0.5, 0.25]) {
        if (k <= mark && raid.said > mark) {
          raid.said = mark;
          o.speak(`Forcefield at ${Math.round(mark * 100)} percent.`);
        }
      }
      for (const mark of [30, 10]) {
        if (raid.left <= mark && raid.saidTime > mark) {
          raid.saidTime = mark;
          o.speak(`${mark} seconds left.`);
        }
      }
      if (raid.hp <= 0) endRaid(true);
      else if (raid.left <= 0) endRaid(false);
    } else if (now - raid.over > 1600) {
      raid.on = false;
      return;
    }
    paintBars();
    drawRaid(dt, now / 1000);
    requestAnimationFrame(raidFrame);
  }

  function endRaid(won: boolean) {
    if (raid.over) return;
    raid.over = performance.now();
    fireBtn.hidden = true;
    const t = raid.target!;
    const d = dome();
    if (won && !o.calm()) {
      for (let i = 0; i < 42; i++) {
        const a = Math.PI * Math.random();
        raid.shards.push({ x: d.cx - Math.cos(a) * d.rx * Math.random(), y: d.base - Math.sin(a) * d.ry * Math.random(), vx: -Math.cos(a) * (60 + Math.random() * 140), vy: -Math.sin(a) * (60 + Math.random() * 140), r: 3 + Math.random() * 5, spin: Math.random() * 6 });
      }
    }
    const loot = won ? game.raidWon(t.fort) : null;
    if (won) o.sound.claim();
    else o.sound.no();
    o.log('raid-end', { target: t.id, won, practice: raid.practice, left: Math.round(raid.left) });
    if (!raid.practice) {
      call('raid_end', { body: { token: token(), raid: raid.id, won } }).then(() => loadOutposts(true), () => {});
    }
    o.save();
    o.changed();
    setTimeout(() => {
      if (raidDlg.open) raidDlg.close();
      if (loot) {
        o.toast([{ coin: `+${money(loot.coins)}` }, ...(loot.crystals ? [`+${loot.crystals} Eon Crystals`] : [])]);
        show('Forcefield Broken!', [
          `You broke through ${t.name}'s forcefield with ${Math.ceil(raid.left)} seconds to spare.`,
          `Your haul: ${money(loot.coins)} coins${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${RAID.parts} ${RARITY[loot.part].name} Parts for the Hangar.`,
        ], [{ label: 'Collect', primary: true }]);
      } else {
        show('The Forcefield Held', [
          `${t.name}'s forcefield was still at ${Math.ceil((raid.hp / raid.max) * 100)}% when time ran out.`,
          'A stronger fleet breaks through faster: upgrade your weapons and try another outpost.',
        ], [{ label: 'OK', primary: true }]);
      }
      kit?.rerender();
    }, 1700);
  }

  // Leaving a raid part-way gives it up.
  function retreat() {
    if (raid.on && !raid.over) {
      raid.hp = Math.max(1, raid.hp);
      endRaid(false);
    }
  }
  raidDlg.querySelector('.sheet-close')!.addEventListener('click', retreat);
  raidDlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    retreat();
  });

  function drawRaid(dt: number, time: number) {
    const g = canvas.getContext('2d')!;
    const d = dome();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, d.h);
    sky.addColorStop(0, '#101838');
    sky.addColorStop(1, '#2a2460');
    g.fillStyle = sky;
    g.fillRect(0, 0, d.w, d.h);
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 46; i++) {
      const sx = (i * 137.5) % d.w;
      const sy = (i * 71.3) % d.h;
      const tw = o.calm() ? 1 : 0.6 + 0.4 * Math.sin(time * 2 + i);
      g.globalAlpha = 0.25 + 0.55 * tw * ((i % 3) / 3 + 0.3);
      g.fillRect(sx, sy, i % 5 === 0 ? 2 : 1.2, i % 5 === 0 ? 2 : 1.2);
    }
    g.globalAlpha = 1;
    // the other colony's ground and buildings
    const ink = '#1d1433';
    g.lineJoin = 'round';
    g.strokeStyle = ink;
    g.lineWidth = 2.5;
    g.fillStyle = '#5a8f5c';
    g.beginPath();
    g.ellipse(d.cx, d.base + 14, d.rx * 1.12, 22, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    const hut = (x: number, w: number, h: number, body: string, roof: string) => {
      g.fillStyle = body;
      g.beginPath();
      g.roundRect(x - w / 2, d.base + 8 - h, w, h, 3);
      g.fill();
      g.stroke();
      g.fillStyle = roof;
      g.beginPath();
      g.moveTo(x - w / 2 - 4, d.base + 8 - h);
      g.lineTo(x, d.base - h - 8);
      g.lineTo(x + w / 2 + 4, d.base + 8 - h);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = '#ffd166';
      g.fillRect(x - 3, d.base + 8 - h * 0.62, 6, 6);
    };
    hut(d.cx - d.rx * 0.5, 30, 26, '#f2e3c6', '#e76f51');
    hut(d.cx + d.rx * 0.48, 34, 30, '#d9dee8', '#4ecdc4');
    g.fillStyle = '#9aa4b9';
    g.beginPath();
    g.roundRect(d.cx - 26, d.base - 34, 52, 42, 4);
    g.fill();
    g.stroke();
    g.fillStyle = '#263055';
    g.beginPath();
    g.ellipse(d.cx, d.base - 34, 18, 12, 0, Math.PI, 0);
    g.fill();
    g.stroke();
    g.fillStyle = '#7df2d5';
    g.fillRect(d.cx - 18, d.base - 20, 36, 4);
    // the forcefield: a honeycomb dome whose cells go dark as it weakens
    const k = raid.max ? raid.hp / raid.max : 0;
    if (k > 0) {
      g.save();
      g.beginPath();
      g.ellipse(d.cx, d.base + 10, d.rx, d.ry + 10, 0, Math.PI, 0);
      g.closePath();
      g.clip();
      const glow = g.createRadialGradient(d.cx, d.base, d.ry * 0.2, d.cx, d.base, d.rx);
      glow.addColorStop(0, 'rgba(120,200,255,0.05)');
      glow.addColorStop(1, `rgba(120,200,255,${0.12 + 0.2 * k})`);
      g.fillStyle = glow;
      g.fillRect(d.cx - d.rx, d.base - d.ry - 10, d.rx * 2, d.ry + 24);
      const R = 13;
      let n = 0;
      for (let row = 0, y = d.base + 10; y > d.base - d.ry - R; y -= R * 1.5, row++) {
        for (let x = d.cx - d.rx - R + (row % 2 ? R * 0.87 : 0); x < d.cx + d.rx + R; x += R * 1.74) {
          n++;
          // each cell fails at its own point on the way down
          const gone = ((n * 0.618) % 1) > k;
          g.beginPath();
          for (let s = 0; s < 6; s++) {
            const a = Math.PI / 6 + (s * Math.PI) / 3;
            g.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R);
          }
          g.closePath();
          if (!gone) {
            g.fillStyle = `rgba(140,215,255,${0.1 + 0.08 * Math.sin(time * 1.5 + n)})`;
            g.fill();
          }
          g.strokeStyle = gone ? 'rgba(255,120,120,0.28)' : 'rgba(190,240,255,0.75)';
          g.lineWidth = gone ? 1 : 1.6;
          g.stroke();
        }
      }
      g.restore();
      g.strokeStyle = `rgba(220,250,255,${0.5 + 0.4 * k})`;
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(d.cx, d.base + 10, d.rx, d.ry + 10, 0, Math.PI, 0);
      g.stroke();
    }
    // the fleet's shots and where they land
    for (const b of raid.bolts) {
      b.t += dt * 4.5;
      const x = b.x + (b.tx - b.x) * b.t;
      const y = b.y + (b.ty - b.y) * b.t;
      g.strokeStyle = '#ffb347';
      g.lineWidth = 3.5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - (b.tx - b.x) * 0.08, y - (b.ty - b.y) * 0.08);
      g.stroke();
      if (b.t >= 1) raid.flashes.push({ x: b.tx, y: b.ty, t: 0 });
    }
    raid.bolts = raid.bolts.filter((b) => b.t < 1);
    for (const f of raid.flashes) {
      f.t += dt * 4;
      const fg = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, 16);
      fg.addColorStop(0, `rgba(255,255,255,${0.85 * (1 - f.t)})`);
      fg.addColorStop(1, 'rgba(160,230,255,0)');
      g.fillStyle = fg;
      g.beginPath();
      g.arc(f.x, f.y, 16, 0, Math.PI * 2);
      g.fill();
    }
    raid.flashes = raid.flashes.filter((f) => f.t < 1);
    for (const s of raid.shards) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 160 * dt;
      s.spin += dt * 5;
      g.save();
      g.translate(s.x, s.y);
      g.rotate(s.spin);
      g.fillStyle = 'rgba(190,240,255,0.8)';
      g.beginPath();
      g.moveTo(0, -s.r);
      g.lineTo(s.r * 0.8, s.r * 0.5);
      g.lineTo(-s.r * 0.8, s.r * 0.5);
      g.closePath();
      g.fill();
      g.restore();
    }
    // the player's ship
    const sp = raid.ship!;
    const bob = o.calm() ? 0 : Math.sin(time * 2.2) * 3;
    g.drawImage(sp.canvas, d.cx - sp.w / 2, d.h - sp.h - 6 + bob, sp.w, sp.h);
    if (raid.over) {
      const won = raid.hp <= 0;
      g.font = '700 26px Fredoka, sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 6;
      g.strokeStyle = ink;
      g.fillStyle = won ? '#8dff8a' : '#ffd166';
      const msg = won ? 'FORCEFIELD DOWN!' : 'IT HELD';
      g.strokeText(msg, d.cx, d.h * 0.2);
      g.fillText(msg, d.cx, d.h * 0.2);
    }
  }

  // ---------------------------------------------------------------- the menu
  function head(k: MenuKit, text: string) {
    return k.el('h3', {}, text);
  }

  function ordersTab(body: HTMLElement, k: MenuKit) {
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
    body.append(head(k, 'Forcefield'));
    const status = k.el('div', { cls: 'reward cc-status' + (down ? ' down' : '') });
    const lastAt = game.s.cc.log[0]?.at ?? 0;
    const line = down
      ? `Down after a raid. Raiders leave you alone for ${hours(lastAt + RAID.protectHours * 3600e3 - now).short}.`
      : 'Holding. Raiders can try their luck.';
    const dentLine = dent > 0 ? `Greenhouse and Civilization buffs are down ${pct(dent)} while it heals.` : 'All buffs at full strength.';
    status.append(k.el('span', { cls: 'seed-text' }, k.el('b', {}, down ? 'Forcefield Down' : 'Forcefield Holding'), k.el('small', {}, line), k.el('small', {}, dentLine)));
    const fix = game.repairPrice(now);
    if (fix !== null) {
      status.append(k.button('repair', ['Repair ', ...k.coins(money(fix))], `Repair the forcefield for ${sayMoney(fix)} coins. The buffs come back to full straight away.`, game.s.credits >= fix, () => {
        game.repairShield();
        o.log('shield-repair');
        k.after('Forcefield repaired. All buffs are back to full.', 'Forcefield repaired');
      }));
    }
    body.append(status);
    body.append(head(k, 'Shield Tracks'));
    body.append(k.el('p', { cls: 'hint' }, `Each level adds ${pct(SHIELD.perLevel)}. Greenhouse and Civilization help the colony only, never the fleet. Fortitude only matters in raids.`));
    const cards = k.el('div', { cls: 'seed-list' });
    for (const id of ['green', 'civ', 'fort'] as ShieldTrack[]) {
      const t = SHIELD.tracks[id];
      const lv = game.s.cc.tracks[id];
      const price = game.trackPrice(id);
      const nowBuff = id === 'fort' ? SHIELD.fortPerLevel * lv : game.trackBuff(id, now) - 1;
      const step = id === 'fort' ? SHIELD.fortPerLevel : SHIELD.perLevel;
      const row = k.el('div', { cls: 'seed cc-track' });
      row.append(k.el('span', { cls: 'seed-text' },
        k.el('b', {}, `${t.name} · Level ${lv}`),
        k.el('small', {}, `+${pct(nowBuff)} ${t.gives}`),
        k.el('small', {}, price === null ? 'Fully upgraded' : `Next level: +${pct(step)} more`)));
      row.append(k.button(`track-${id}`, price === null ? 'Max' : ['Upgrade ', ...k.coins(money(price))],
        price === null ? `${t.name} is fully upgraded.` : `Upgrade ${t.name} to level ${lv + 1} for ${sayMoney(price)} coins. Now plus ${pct(nowBuff)} ${t.gives}.`,
        price !== null && game.s.credits >= price, () => {
          game.buyTrack(id);
          o.log('shield-track', { id, level: lv + 1 });
          void sync();
          k.after(`${t.name} is now level ${lv + 1}.`, `${t.name} level ${lv + 1}`);
        }));
      cards.append(row);
    }
    body.append(cards);
  }

  function outpostRow(k: MenuKit, t: Outpost, back = false) {
    const loot = game.raidLoot(t.fort);
    const row = k.el('div', { cls: 'seed cc-outpost' });
    const left = list?.left ?? 0;
    row.append(k.el('span', { cls: 'seed-text' },
      k.el('b', {}, t.name),
      k.el('small', {}, `${t.owner ? `${t.owner} · ` : 'Drifting outpost · '}Sector ${fmt(t.sector)}`),
      k.el('small', {}, `Fortitude ${t.fort} · ${stageName(t.stage)}`),
      k.el('small', {}, 'Pays ', ...k.coins(money(loot.coins)), `${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${RAID.parts} ${RARITY[loot.part].name} Parts`)));
    row.append(k.button(`raid-${t.id}`, back ? 'Raid Back' : 'Raid',
      left > 0 ? `Raid ${t.name}${t.owner ? `, ${t.owner}'s colony` : ', a drifting outpost'}. Fortitude ${t.fort}, ${stageName(t.stage)}. A win pays ${sayMoney(loot.coins)} coins${loot.crystals ? `, ${loot.crystals} Eon Crystals` : ''} and ${RAID.parts} ${RARITY[loot.part].name} Parts.` : 'You have no raids left for now.',
      left > 0, () => void startRaid(t), 'mini hot'));
    return row;
  }

  function raidsTab(body: HTMLElement, k: MenuKit) {
    body.append(head(k, 'Outposts'));
    if (!token()) {
      body.append(k.el('p', { cls: 'hint' }, 'Raids happen between real colonies, so you need an account. Sign in or make one on your Profile.'));
      body.append(k.button('raid-profile', 'Open Profile', 'Open your Profile to sign in', true, () => { o.closeMenu(); o.openProfile(); }, 'mini'));
      return;
    }
    if (game.s.devUsed) body.append(k.el('p', { cls: 'hint' }, 'This save was changed with the Developer Panel, so it only meets drifting outposts and stays off the boards.'));
    if (!list && listState !== 'failed') {
      body.append(k.el('p', { cls: 'hint' }, 'Scanning for outposts…'));
      void loadOutposts();
      return;
    }
    if (!list) {
      body.append(k.el('p', { cls: 'lb-error' }, 'Couldn’t reach the outposts. Check your connection and try again.'));
      body.append(k.button('raid-retry', 'Try Again', 'Scan for outposts again', true, () => void loadOutposts(true), 'mini'));
      return;
    }
    void loadOutposts();
    const now = Date.now();
    const leftLine = list.left > 0
      ? `Raids left: ${list.left} of ${list.limit}. You have ${RAID.seconds} seconds to break a forcefield.`
      : `No raids left. The next one is ready in ${hours(Math.max(0, list.nextAt * 1000 - now)).short}.`;
    body.append(k.el('p', { cls: 'hint' }, leftLine));
    const rows = k.el('div', { cls: 'seed-list' });
    for (const t of list.outposts) rows.append(outpostRow(k, t));
    if (!list.outposts.length) rows.append(k.el('p', { cls: 'hint' }, 'No outposts in range right now.'));
    body.append(rows);
    body.append(k.el('p', { cls: 'hint' }, `New outposts drift into range in ${hours(Math.max(0, list.changeAt * 1000 - now)).short}.`));
    body.append(head(k, 'Raided You'));
    const log = game.s.cc.log;
    if (!log.length) {
      body.append(k.el('p', { cls: 'hint' }, 'Nobody has broken your forcefield. Keep Fortitude high and it stays that way.'));
      return;
    }
    const ul = k.el('div', { cls: 'seed-list' });
    for (const n of log) {
      const row = k.el('div', { cls: 'seed cc-outpost' });
      row.append(k.el('span', { cls: 'seed-text' }, k.el('b', {}, n.colony), k.el('small', {}, `${n.by} · ${hours(now - n.at).short} ago`)));
      if (n.id.startsWith('p')) {
        row.append(k.button(`back-${n.id}-${n.at}`, 'Raid Back', (list?.left ?? 0) > 0 ? `Raid ${n.colony} back` : 'You have no raids left for now.', (list?.left ?? 0) > 0,
          () => void startRaid({ id: n.id, name: n.colony, owner: n.by, fort: 0, stage: 1, sector: game.s.maxSector }), 'mini hot'));
      }
      ul.append(row);
    }
    body.append(ul);
  }

  function colonyTab(body: HTMLElement, k: MenuKit) {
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
          const r = await call('colony', { body: { token: token(), name, fort: c.tracks.fort, green: c.tracks.green, civ: c.tracks.civ, stage: c.stage, sector: game.s.maxSector, hidden: game.s.devUsed } });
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

    body.append(head(k, 'Command Center'));
    const st = COMMAND.stages[c.stage - 1];
    const card = k.el('div', { cls: 'reward cc-stage' });
    card.append(k.el('span', { cls: 'seed-text' },
      k.el('b', {}, `Stage ${c.stage} of ${COMMAND.stages.length}: ${st.name}`),
      k.el('small', {}, `Forcefield strength in raids: +${pct(st.shield - 1)}`),
      k.el('small', {}, `Raids a day: ${RAID.perDay + st.raids}`),
      k.el('small', {}, `Raid pay: +${pct(st.loot - 1)}`)));
    body.append(card);
    const next = COMMAND.stages[c.stage];
    const price = game.stagePrice();
    if (next && price !== null) {
      const up = k.el('div', { cls: 'reward cc-stage next' });
      up.append(k.el('span', { cls: 'seed-text' },
        k.el('b', {}, `Next: ${next.name}`),
        k.el('small', {}, `Forcefield strength in raids: +${pct(next.shield - 1)}`),
        k.el('small', {}, `Raids a day: ${RAID.perDay + next.raids}`),
        k.el('small', {}, `Raid pay: +${pct(next.loot - 1)}`)));
      up.append(k.button('cc-build', ['Build ', ...k.coins(money(price))], `Build ${next.name} for ${sayMoney(price)} coins. Forcefield strength in raids plus ${pct(next.shield - 1)}, ${RAID.perDay + next.raids} raids a day${next.loot > 1 ? `, raid pay plus ${pct(next.loot - 1)}` : ''}.`,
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
    body.append(head(k, 'Your Record'));
    const dl = k.el('dl', { cls: 'p-stats cc-record' });
    for (const [a, b] of [['Raids Won', fmt(c.won)], ['Times Raided', fmt(c.log.length)], ['Fortitude', `Level ${c.tracks.fort}`]]) {
      dl.append(k.el('div', { cls: 'p-stat' }, k.el('dt', {}, a), k.el('dd', {}, b)));
    }
    body.append(dl);
  }

  function rankingsTab(body: HTMLElement, k: MenuKit) {
    body.append(head(k, 'Top Raiders This Week'));
    if (!top && topState !== 'failed') {
      body.append(k.el('p', { cls: 'hint' }, 'Loading…'));
      void loadTop();
    } else if (!top) {
      body.append(k.el('p', { cls: 'lb-error' }, 'Couldn’t load the rankings. Check your connection and try again.'));
      body.append(k.button('top-retry', 'Try Again', 'Load the rankings again', true, () => void loadTop(), 'mini'));
    } else if (!top.rows.length) body.append(k.el('p', { cls: 'hint' }, 'Nobody has won a raid this week. Be the first!'));
    else {
      const ol = k.el('ol', { cls: 'lb-list' });
      for (const r of top.rows.slice(0, 10)) {
        const li = k.el('li', { cls: 'lb-row' + (top.me && r.name === top.me.name ? ' me' : '') });
        li.append(k.el('span', { cls: 'lb-rank' }, `#${r.rank}`), k.el('span', { cls: 'lb-name' }, r.name, k.el('small', {}, r.colony || `${r.name}'s Colony`)), k.el('span', { cls: 'lb-val' }, `${fmt(r.value)} won`));
        li.setAttribute('aria-label', `Rank ${r.rank}, ${r.name}, ${r.colony || `${r.name}'s Colony`}, ${say(r.value)} raids won this week`);
        ol.append(li);
      }
      body.append(ol);
    }
    body.append(k.el('p', { cls: 'hint' }, 'Every board, all-time and weekly, is on your Profile.'));
    body.append(k.button('open-boards', 'Open Leaderboards', 'Open your Profile and its leaderboards', true, () => { o.closeMenu(); o.openProfile(); }, 'mini'));
  }

  // the first look for raids, then every few minutes while the game is on screen
  setTimeout(() => void inbox(), 6000);
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      void inbox();
      void sync();
    }
  }, 5 * 60_000);

  return {
    active: () => game.s.cc.stage >= 1,
    tab: () => tab,
    setTab(t: CommandTab) {
      tab = t;
      if (t === 'raids') void loadOutposts();
      if (t === 'rankings') {
        top = null;
        topState = 'idle';
      }
    },
    // what the open section shows, in brief: the menu is rebuilt when this changes
    signature(): string {
      const c = game.s.cc;
      const now = Date.now();
      return [tab, JSON.stringify(c.orders), c.stage, c.name, JSON.stringify(c.tracks), c.hits.length, c.log.length, c.won, game.shieldDown(now), Math.round(game.shieldDent(now) * 200),
        (['green', 'civ', 'fort'] as ShieldTrack[]).map((id) => { const p = game.trackPrice(id); return p === null ? 'max' : game.s.credits >= p; }).join(','),
        game.stagePrice() !== null && game.s.credits >= game.stagePrice()!, listState, listAt, topState, nameNote, !!token(), Math.floor(now / 60000)].join('|');
    },
    // builds a section other than Supplies
    render(body: HTMLElement, k: MenuKit) {
      kit = k;
      if (tab === 'orders') ordersTab(body, k);
      else if (tab === 'shield') shieldTab(body, k);
      else if (tab === 'raids') raidsTab(body, k);
      else if (tab === 'colony') colonyTab(body, k);
      else rankingsTab(body, k);
    },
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
    practiceRaid: (fort = 3) => void startRaid({ id: 'practice', name: 'Practice Outpost', owner: '', fort, stage: 1, sector: game.s.maxSector }, true),
    fakeRaided() {
      const note = { by: 'Test Raider', colony: 'Testing Grounds', at: Date.now(), id: 'practice' };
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
