// A raid's duel: the player's fleet against another colony's, flown in the orbit view. The
// renderer draws both fleets (render.ts, "duels"); this runs the fight and its on-screen bars
// and buttons. Rules and numbers are DUEL's (balance.ts).
import type { FleetLook, Game } from './game';
import type { Renderer } from './render';
import { DUEL, FIRE_METHODS, FireMethod, duelEdge } from './balance';

export interface DuelFoe { name: string; owner: string; power: number; fort: number; stage: number; look: FleetLook }
// What happened in a fight, for the report after it: health stripped each way, units destroyed
// on each side out of how many flew, seconds fought and Fire button volleys.
export interface DuelStats { dealt: number; taken: number; killed: number; foes: number; lost: number; units: number; time: number; volleys: number; health: number }
export interface DuelResult { won: boolean; left: number; retreated: boolean; stats: DuelStats }

export interface DuelDeps {
  game: Game;
  renderer: Renderer;
  speak: (t: string) => void;
  sound: { shot: (tap: boolean, drone: boolean) => void; boom: () => void; count: () => void };
  // the colony's name as the bars show it
  myName: () => string;
}

interface Unit { hp: number; max: number; dps: number; cd: number; every: number; bolts: number; laser: boolean; alive: boolean }
const FOE_NAMES = ['Flagship', 'Left Drone', 'Right Drone'];
const MY_NAMES = ['Your ship', 'Your left drone', 'Your right drone'];

export function initDuel(o: DuelDeps) {
  const { game, renderer } = o;
  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  const root = $('duel');
  const count = $('duel-count');
  const targets = $('duel-targets');
  const fireBtn = $('duel-fire') as HTMLButtonElement;
  const shieldBtn = $('duel-shield') as HTMLButtonElement;
  const repairBtn = $('duel-repair') as HTMLButtonElement;
  const app = $('app');

  let phase: 'off' | 'intro' | 'count' | 'fight' | 'over' = 'off';
  let t = 0;
  let left = 0;
  let mine: (Unit | null)[] = [];
  let theirs: Unit[] = [];
  let myResist = 0;
  let theirResist = 0;
  let focus = 0;
  let lastFire = 0;
  // Overdrive: seconds left in the gauge, whether a finger holds Fire, whether a keyboard or
  // screen reader switched it on, the fight time a tap keeps it on until, and seconds since it ran
  let gauge = 0;
  let holding = false;
  let releasedAt = 0;
  // a finger rests on the field with an Eon Laser ship, which runs Overdrive like holding Fire
  let fieldHeld = false;
  let toggled = false;
  let onUntil = 0;
  let idle = 0;
  let surging = false;
  let pressedAt = 0;
  let charge = '';
  // abilities: seconds the shield has left and until each ability is ready again; the enemy's
  // broadside and shield clocks (a running warning, then its countdown) and its one repair
  let shieldLeft = 0;
  let shieldCool = 0;
  let repairCool = 0;
  let broadT = 0;
  let warnLeft = 0;
  let foeShieldT = 0;
  let foeShieldLeft = 0;
  let foeRepaired = false;
  let abilityKey = '';
  // seconds left on each cost: Exposed (from Overdrive), Weakened (Shield), Slowed (Repair)
  let exposed = 0;
  let weak = 0;
  let slow = 0;
  let statusKey = '';
  const status = $('duel-status');
  let won = false;
  let retreated = false;
  let counted = 0;
  let said = { foe: 1, mine: 1, time: 99 };
  let dealt = 0;
  let taken = 0;
  let volleys = 0;
  let done: (r: DuelResult) => void = () => {};

  // Splits a fleet's health and damage between its ship and the drones flying with it.
  function split(hp: number, dps: number, drones: number, i: number) {
    const share = i === 0 ? (drones ? DUEL.shipShare : 1) : (1 - DUEL.shipShare) / drones;
    return { hp: hp * share, dps: dps * share };
  }

  function start(target: DuelFoe, then: (r: DuelResult) => void) {
    if (phase !== 'off') return;
    done = then;
    const c = game.s.cc;
    const myPower = game.fleetPower();
    const myBody = game.duelBody(c.tracks.fort, Math.max(1, c.stage));
    const theirBody = game.duelBody(target.fort, target.stage);
    myResist = myBody.resist;
    theirResist = theirBody.resist;
    // an even fleet strips a plain fleet's health in DUEL.kill seconds
    const myDps = (DUEL.hp / DUEL.kill) * duelEdge(myPower - target.power);
    const theirDps = (DUEL.hp / DUEL.kill) * duelEdge(target.power - myPower);
    const shooters = game.shooters({}, false);
    const myDrones = shooters.filter((s) => s.index > 0).length;
    mine = [0, 1, 2].map((i) => {
      const s = shooters.find((x) => x.index === i);
      if (!s) return null;
      const part = split(myBody.hp, myDps, myDrones, i);
      const every = 1 / Math.max(1.5, Math.min(6, s.rate));
      return { hp: part.hp, max: part.hp, dps: part.dps, cd: 0.2 + i * 0.13, every, bolts: Math.max(1, s.bolts), laser: s.method === 'laser', alive: true };
    });
    // a fleet with no ship weapon still flies its ship
    if (!mine[0]) mine[0] = { hp: myBody.hp, max: myBody.hp, dps: 0, cd: 1, every: 1, bolts: 1, laser: false, alive: true };
    const drones = Math.max(0, Math.min(2, target.look.drones));
    theirs = Array.from({ length: 1 + drones }, (_, i) => {
      const part = split(theirBody.hp, theirDps, drones, i);
      const method = (target.look.methods[i] ?? 'single') as FireMethod;
      const laser = method === 'laser';
      return { hp: part.hp, max: part.hp, dps: part.dps, cd: 0.35 + i * 0.17, every: laser ? 0.14 : i ? 0.5 : 0.4, bolts: laser ? 1 : Math.max(1, FIRE_METHODS[method]?.bolts ?? 1), laser, alive: true };
    });
    focus = 0;
    t = 0;
    left = DUEL.seconds;
    lastFire = 0;
    holding = fieldHeld = toggled = surging = false;
    gauge = DUEL.overdrive.gauge;
    onUntil = idle = 0;
    shieldLeft = shieldCool = repairCool = warnLeft = foeShieldLeft = 0;
    broadT = DUEL.broadside.first;
    foeShieldT = DUEL.foeShield.first;
    foeRepaired = false;
    abilityKey = statusKey = '';
    exposed = weak = slow = 0;
    disarm();
    won = false;
    retreated = false;
    counted = DUEL.count + 1;
    said = { foe: 1, mine: 1, time: 99 };
    dealt = taken = volleys = 0;
    phase = 'intro';
    renderer.duelBegin({ skin: target.look.skin, pilot: target.look.pilot, drone: target.look.drone, drones }, DUEL.intro);
    app.classList.add('in-duel');
    root.hidden = false;
    name('duel-foe', target.name, target.power);
    name('duel-me', o.myName(), myPower);
    count.textContent = '';
    fireBtn.disabled = shieldBtn.disabled = repairBtn.disabled = true;
    paintTargets(true);
    paint();
    o.speak(`Raid on ${target.name}${target.owner ? `, ${target.owner}'s colony` : ', a drifting outpost'}. Their Fleet Power is ${target.power}, yours is ${myPower}. The fleets are closing in.`);
  }

  function name(id: string, who: string, power: number) {
    const b = document.createElement('b');
    const p = document.createElement('span');
    b.textContent = who;
    p.className = 'duel-power';
    p.textContent = `Power ${power}`;
    $(id).replaceChildren(b, ' ', p);
  }

  const total = (list: (Unit | null)[]) => list.reduce((a, u) => a + (u ? Math.max(0, u.hp) : 0), 0) / Math.max(1, list.reduce((a, u) => a + (u ? u.max : 0), 0));

  function paintTargets(rebuild = false) {
    if (rebuild) {
      targets.replaceChildren(...theirs.map((_, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini duel-target';
        b.onclick = () => setFocus(i, true);
        const hp = document.createElement('i');
        hp.className = 'duel-target-hp';
        hp.append(document.createElement('i'));
        b.append(document.createElement('span'), document.createElement('span'), hp);
        b.firstElementChild!.textContent = FOE_NAMES[i];
        return b;
      }));
    }
    theirs.forEach((u, i) => {
      const b = targets.children[i] as HTMLButtonElement;
      const pc = Math.ceil((Math.max(0, u.hp) / u.max) * 100);
      const text = u.alive ? `${pc}%` : 'Down';
      const note = b.children[1] as HTMLElement;
      if (note.textContent !== text) {
        note.textContent = text;
        ((b.children[2] as HTMLElement).firstElementChild as HTMLElement).style.width = `${pc}%`;
      }
      b.disabled = !u.alive || phase !== 'fight';
      b.classList.toggle('on', u.alive && i === focus);
      b.setAttribute('aria-pressed', String(u.alive && i === focus));
      b.setAttribute('aria-label', u.alive ? `Focus fire on the enemy ${FOE_NAMES[i].toLowerCase()}, ${pc} percent health${i === focus ? ', focused now' : ''}` : `Enemy ${FOE_NAMES[i].toLowerCase()} destroyed`);
    });
    targets.hidden = theirs.length < 2;
  }

  function bar(id: string, k: number, label: string) {
    const el = $(id);
    const pc = Math.ceil(Math.max(0, Math.min(1, k)) * 100);
    (el.firstElementChild as HTMLElement).style.width = `${pc}%`;
    if (el.getAttribute('aria-valuenow') !== String(pc)) {
      el.setAttribute('aria-valuenow', String(pc));
      el.setAttribute('aria-valuetext', `${label}: ${pc} percent`);
    }
  }

  function paint() {
    bar('duel-foe-hp', total(theirs), 'Enemy fleet health');
    bar('duel-my-hp', total(mine), 'Your fleet health');
    const s = `${Math.ceil(left)}s`;
    const time = $('duel-time');
    if (time.textContent !== s) time.textContent = s;
    paintTargets();
    paintCharge();
    paintAbilities();
    paintStatus();
    renderer.duelHealth(theirs.map((u) => Math.max(0, u.hp) / u.max), mine.map((u) => (u ? Math.max(0, u.hp) / u.max : 0)));
  }

  // The Fire button's fill is the Overdrive gauge; it glows while full and burns while running.
  // Raid Hints (a setting): spoken advice and the Shield button's flash. Off, only what happens is told.
  const hints = () => o.game.s.settings.raidHints;
  const laserShip = () => !!mine[0]?.laser;

  function paintCharge() {
    const k = Math.round((gauge / DUEL.overdrive.gauge) * 50) / 50;
    const key = `${k}:${surging}`;
    if (key === charge) return;
    charge = key;
    fireBtn.style.setProperty('--charge', String(k));
    fireBtn.classList.toggle('ready', k >= 1 && !surging);
    fireBtn.classList.toggle('surge', surging);
    fireBtn.classList.toggle('empty', k <= 0);
    const label = fireBtn.lastElementChild as HTMLElement;
    const text = surging ? 'Overdrive!' : 'Fire!';
    if (label.textContent !== text) label.textContent = text;
    fireBtn.setAttribute('aria-label', `Overdrive, ${Math.round(k * 100)} percent${surging ? ', running' : ''}`);
  }

  // Shield and Repair fill as they come back, and say when they're ready.
  function paintAbilities() {
    const fight = phase === 'fight';
    const sh = shieldLeft > 0 ? 1 : 1 - shieldCool / DUEL.shield.cool;
    const rp = 1 - repairCool / DUEL.repair.cool;
    const key = `${fight}:${Math.round(sh * 40)}:${Math.round(rp * 40)}:${shieldLeft > 0}:${warnLeft > 0}`;
    if (key === abilityKey) return;
    abilityKey = key;
    const set = (b: HTMLButtonElement, k: number, name: string, busy: string) => {
      b.style.setProperty('--charge', String(Math.max(0, Math.min(1, k))));
      const ready = fight && k >= 1 && !busy;
      b.classList.toggle('ready', ready);
      b.disabled = !fight || !mine.some((u) => u?.alive);
      b.setAttribute('aria-label', `${name}, ${busy || (k >= 1 ? 'ready' : `${Math.round(k * 100)} percent charged`)}`);
    };
    set(shieldBtn, sh, 'Shield', shieldLeft > 0 ? 'up now' : '');
    set(repairBtn, rp, 'Repair', '');
    shieldBtn.classList.toggle('up', shieldLeft > 0);
    shieldBtn.classList.toggle('warn', hints() && warnLeft > 0 && shieldLeft <= 0 && shieldCool <= 0);
  }

  // Red pills over the player's panel for each cost running, with its seconds left.
  function paintStatus() {
    const list: [string, number][] = phase === 'fight' ? ([['Exposed', exposed], ['Weakened', weak], ['Slowed', slow]] as [string, number][]).filter(([, n]) => n > 0) : [];
    const key = list.map(([w, n]) => `${w}${Math.ceil(n)}`).join();
    if (key === statusKey) return;
    statusKey = key;
    status.replaceChildren(...list.map(([w, n]) => {
      const pill = document.createElement('span');
      pill.className = 'duel-debuff';
      pill.textContent = `${w} ${Math.ceil(n)}s`;
      return pill;
    }));
  }

  function raiseShield() {
    if (phase !== 'fight' || shieldCool > 0 || !mine.some((u) => u?.alive)) return;
    shieldLeft = DUEL.shield.secs;
    shieldCool = DUEL.shield.cool;
    weak = DUEL.shield.secs + DUEL.weakened.after;
    renderer.duelGuard(true);
    o.speak(hints() ? 'Shield up. Your fleet hits half as hard while it holds.' : 'Shield up.');
    paintAbilities();
  }

  function repair() {
    if (phase !== 'fight' || repairCool > 0 || !mine.some((u) => u?.alive)) return;
    repairCool = DUEL.repair.cool;
    slow = DUEL.slowed.secs;
    mine.forEach((u, i) => {
      if (!u?.alive) return;
      u.hp = Math.min(u.max, u.hp + u.max * DUEL.repair.heal);
      renderer.duelMend('mine', i);
    });
    o.speak(`Repaired. Your fleet is at ${Math.ceil(total(mine) * 100)} percent, and fires slower for ${DUEL.slowed.secs} seconds.`);
    paint();
  }

  // The enemy's moves: broadsides from its flagship, its shield and its one repair.
  function foeMoves(dt: number) {
    const b = DUEL.broadside;
    if (theirs[0]?.alive) {
      if (warnLeft > 0) {
        warnLeft -= dt;
        if (warnLeft <= 0) {
          warnLeft = 0;
          renderer.duelWarn(false);
          const living = mine.map((u, i) => (u?.alive ? i : -1)).filter((i) => i >= 0);
          const fleetDps = theirs.reduce((a, u) => a + (u.alive ? u.dps : 0), 0);
          for (const i of living) {
            renderer.duelFoeFire(0, i, 5);
            hurt(true, i, (fleetDps * b.hit) / living.length);
          }
          o.sound.boom();
        }
      } else if ((broadT -= dt) <= 0) {
        broadT = b.every;
        warnLeft = b.warn;
        renderer.duelWarn(true);
        o.speak(hints() && shieldCool <= 0 ? 'Broadside incoming! Raise your shield.' : 'Broadside incoming!');
      }
    } else if (warnLeft > 0) {
      warnLeft = 0;
      renderer.duelWarn(false);
    }
    const f = DUEL.foeShield;
    if (foeShieldLeft > 0) {
      foeShieldLeft -= dt;
      if (foeShieldLeft <= 0) {
        renderer.duelFoeShield(false);
        o.speak('Enemy shield down.');
      }
    } else if ((foeShieldT -= dt) <= 0) {
      foeShieldT = f.every;
      foeShieldLeft = f.secs;
      renderer.duelFoeShield(true);
      o.speak(hints() ? 'Enemy shield up. Save your overdrive.' : 'Enemy shield up.');
    }
    if (!foeRepaired && total(theirs) <= DUEL.foeRepair.at) {
      foeRepaired = true;
      theirs.forEach((u, i) => {
        if (!u.alive) return;
        u.hp = Math.min(u.max, u.hp + u.max * DUEL.foeRepair.heal);
        renderer.duelMend('foe', i);
      });
      o.speak('The enemy repaired their fleet.');
    }
  }

  function setFocus(i: number, tell = false) {
    if (phase !== 'fight' || !theirs[i]?.alive) return;
    focus = i;
    renderer.duelFocus(i);
    if (tell) o.speak(`Focusing the enemy ${FOE_NAMES[i].toLowerCase()}.`);
    paintTargets();
  }

  // Damage to an enemy unit, or to one of the player's (`mineSide`).
  function hurt(mineSide: boolean, i: number, dmg: number) {
    const u = mineSide ? mine[i] : theirs[i];
    if (!u || !u.alive) return;
    const guard = mineSide
      ? (shieldLeft > 0 ? 1 - DUEL.shield.cut : 1) * (exposed > 0 ? 1 + DUEL.exposed.more : 1)
      : (foeShieldLeft > 0 ? 1 - DUEL.foeShield.cut : 1) * (weak > 0 ? 1 - DUEL.weakened.less : 1);
    const hit = Math.min(u.hp, dmg * guard * (1 - (mineSide ? myResist : theirResist)));
    if (mineSide) taken += hit;
    else dealt += hit;
    u.hp -= hit;
    if (u.hp > 0.001) return;
    u.hp = 0;
    u.alive = false;
    renderer.duelDown(mineSide ? 'mine' : 'foe', i);
    o.sound.boom();
    o.speak(mineSide ? `${MY_NAMES[i]} is down.` : `Enemy ${FOE_NAMES[i].toLowerCase()} destroyed.`);
    if (mineSide && i === 0) fireBtn.disabled = true;
    if (!mineSide && focus === i) {
      focus = theirs.findIndex((x) => x.alive);
      if (focus >= 0) renderer.duelFocus(focus);
    }
  }

  // A press starts Overdrive for at least `minOn` seconds; it fires a volley at once if the
  // last one has reloaded. A ship with the Eon Laser has no tap burst: its Overdrive runs only
  // while Fire or the field is held.
  function press() {
    if (phase !== 'fight' || !mine[0]?.alive || gauge <= 0 || laserShip()) return;
    onUntil = Math.max(onUntil, t + DUEL.overdrive.minOn);
    if (performance.now() - lastFire >= reload() * 1000) fire();
  }

  // Seconds between volleys, longer while Slowed.
  const reload = () => DUEL.fireEvery / (slow > 0 ? DUEL.slowed.rate : 1);

  function fire() {
    const ship = mine[0];
    if (phase !== 'fight' || !ship?.alive || focus < 0) return;
    lastFire = performance.now();
    volleys++;
    const dmg = ship.dps * DUEL.fireVolley;
    if (ship.laser) renderer.beam(0, dmg, false, true);
    else renderer.shot(0, true, dmg / ship.bolts, ship.bolts, false);
    o.sound.shot(true, false);
    hurt(false, focus, dmg);
  }

  // A touch on the field: an enemy under the finger becomes the focus, anything else fires.
  function tap(x: number, y: number) {
    const i = renderer.duelPick(x, y);
    if (i >= 0 && i !== focus) setFocus(i, true);
    else {
      // an Eon Laser ship is held, as in orbit; guns fire a burst on each tap
      fieldHeld = laserShip();
      press();
    }
  }

  function finish(w: boolean) {
    if (phase === 'over' || phase === 'off') return;
    won = w;
    phase = 'over';
    t = 0;
    holding = fieldHeld = toggled = surging = false;
    renderer.duelOverdrive(false);
    renderer.duelGuard(false);
    renderer.duelWarn(false);
    renderer.duelFoeShield(false);
    fireBtn.disabled = shieldBtn.disabled = repairBtn.disabled = true;
    count.textContent = w ? 'Victory!' : retreated ? 'Retreat' : 'Defeat';
    paint();
  }

  // Retreat takes two presses, the second within `RETREAT_ARM` seconds, so a stray tap never
  // throws a raid away.
  const retreatBtn = $('duel-retreat') as HTMLButtonElement;
  const RETREAT_ARM = 3;
  let armedAt = 0;
  function disarm() {
    armedAt = 0;
    retreatBtn.classList.remove('armed');
    retreatBtn.textContent = 'Retreat';
    retreatBtn.removeAttribute('aria-label');
  }
  function retreat(now = false) {
    if (phase === 'off' || phase === 'over') return;
    if (!now && (!armedAt || performance.now() - armedAt > RETREAT_ARM * 1000)) {
      armedAt = performance.now();
      retreatBtn.classList.add('armed');
      retreatBtn.textContent = 'Confirm';
      retreatBtn.setAttribute('aria-label', 'Press again to retreat');
      o.speak('Press Retreat again to give up the fight.');
      return;
    }
    disarm();
    retreated = true;
    finish(false);
  }

  function step(dt: number) {
    if (phase === 'off') return;
    t += dt;
    if (armedAt && performance.now() - armedAt > RETREAT_ARM * 1000) disarm();
    if (phase === 'intro') {
      if (t >= DUEL.intro) {
        phase = 'count';
        t = 0;
      }
      return;
    }
    if (phase === 'count') {
      const n = DUEL.count - Math.floor(t);
      if (n !== counted && n > 0) {
        counted = n;
        count.textContent = String(n);
        o.sound.count();
        o.speak(String(n));
      }
      if (t >= DUEL.count) {
        phase = 'fight';
        t = 0;
        count.textContent = 'Fight!';
        fireBtn.disabled = false;
        o.speak(hints() ? `Fight! Your fleet fires by itself. Hold Fire for Overdrive. Raise your Shield when a broadside is coming, and Repair when you're hurt${theirs.length > 1 ? '. Pick which enemy to focus' : ''}.` : 'Fight!');
        paintAbilities();
        paintTargets();
      }
      return;
    }
    if (phase === 'over') {
      // the fleets stay on screen behind the report until close() is called
      if (t >= 2 && count.textContent) {
        count.textContent = '';
        const units = mine.filter(Boolean).length;
        done({
          won, left, retreated,
          stats: {
            dealt, taken,
            killed: theirs.filter((u) => !u.alive).length, foes: theirs.length,
            lost: mine.filter((u) => u && !u.alive).length, units,
            time: DUEL.seconds - left, volleys, health: total(mine),
          },
        });
      }
      return;
    }
    if (t > 0.8 && count.textContent) count.textContent = '';
    left = Math.max(0, left - dt);
    overdrive(dt);
    if (shieldLeft > 0 && (shieldLeft -= dt) <= 0) {
      renderer.duelGuard(false);
      o.speak('Shield down.');
    }
    shieldCool = Math.max(0, shieldCool - dt);
    if (!surging) exposed = Math.max(0, exposed - dt);
    weak = Math.max(0, weak - dt);
    slow = Math.max(0, slow - dt);
    if (repairCool > 0 && (repairCool = Math.max(0, repairCool - dt)) === 0) o.speak('Repair ready.');
    foeMoves(dt);
    const boost = surging ? 1 + DUEL.overdrive.boost : 1;
    // Slowed: guns fire at a fraction of their pace and lasers burn that much weaker
    const pace = slow > 0 ? DUEL.slowed.rate : 1;
    mine.forEach((u, i) => {
      if (!u || !u.alive || u.dps <= 0 || focus < 0) return;
      if (u.laser) {
        // the ship's held Overdrive beam carries what volleys would add, spread evenly, and is drawn thick
        const held = i === 0 && surging;
        const dmg = u.dps * (boost + (held ? DUEL.fireVolley / DUEL.fireEvery : 0)) * pace * dt;
        renderer.beam(i, dmg, false, held);
        hurt(false, focus, dmg);
        return;
      }
      u.cd -= dt * pace;
      if (u.cd > 0) return;
      u.cd += u.every;
      renderer.shot(i, false, (u.dps * boost * u.every) / u.bolts, u.bolts, false);
      o.sound.shot(false, i > 0);
      hurt(false, focus, u.dps * boost * u.every);
    });
    theirs.forEach((u, i) => {
      if (!u.alive) return;
      u.cd -= dt;
      if (u.cd > 0) return;
      u.cd += u.every;
      // their ship goes for the player's ship, each drone for the drone facing it, and anyone
      // whose target is down turns on whoever is still flying
      const want = i > 0 && mine[i]?.alive ? i : 0;
      const to = mine[want]?.alive ? want : mine.findIndex((m) => m?.alive);
      if (to < 0) return;
      renderer.duelFoeFire(i, to, u.bolts);
      hurt(true, to, u.dps * u.every);
    });
    for (const mark of [0.5, 0.25]) {
      if (total(theirs) <= mark && said.foe > mark) {
        said.foe = mark;
        o.speak(`Enemy fleet at ${mark * 100} percent.`);
      }
      if (total(mine) <= mark && said.mine > mark) {
        said.mine = mark;
        o.speak(`Your fleet is at ${mark * 100} percent.`);
      }
    }
    if (left <= 10 && said.time > 10) {
      said.time = 10;
      o.speak('10 seconds left.');
    }
    if (!theirs.some((u) => u.alive)) finish(true);
    else if (!mine.some((u) => u?.alive) || left <= 0) finish(false);
    else paint();
  }

  // Runs the Overdrive gauge: it burns while Fire is held, switched on or inside a tap's burst,
  // with a volley every `fireEvery` seconds, and refills after `wait` seconds at rest.
  function overdrive(dt: number) {
    const od = DUEL.overdrive;
    const want = (holding || fieldHeld || toggled || t < onUntil) && !!mine[0]?.alive;
    const on = want && gauge > 0;
    if (on) {
      gauge = Math.max(0, gauge - dt);
      idle = 0;
      if (exposed <= 0) o.speak('Overdrive. Your fleet is exposed.');
      exposed = DUEL.exposed.after;
      // guns add volleys; the Eon Laser burns its share in steadily (see the fleet's fire)
      if (!laserShip() && performance.now() - lastFire >= reload() * 1000) fire();
      if (gauge <= 0) {
        toggled = false;
        o.speak(hints() ? 'Overdrive spent. It refills when you let go.' : 'Overdrive spent.');
      }
    } else if (!want) {
      idle += dt;
      if (idle >= od.wait && gauge < od.gauge) {
        gauge = Math.min(od.gauge, gauge + (dt * od.gauge) / od.refill);
        if (gauge >= od.gauge) o.speak('Overdrive ready.');
      }
    }
    if (on !== surging) {
      surging = on;
      renderer.duelOverdrive(on);
    }
  }

  // Takes the fleets off screen once the report has been read.
  function close() {
    if (phase !== 'over') return;
    phase = 'off';
    renderer.duelEnd();
    root.hidden = true;
    app.classList.remove('in-duel');
  }

  // A finger or mouse runs Overdrive while held. A click with no press before it (a keyboard or
  // screen reader) switches Overdrive on until the gauge runs dry or Fire is pressed again.
  fireBtn.addEventListener('pointerdown', (ev) => {
    if (ev.button > 0) return;
    pressedAt = performance.now();
    holding = true;
    press();
  });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
    fireBtn.addEventListener(end, () => {
      // a quick tap does nothing for an Eon Laser ship, so say what does
      if (holding && laserShip() && hints() && phase === 'fight' && performance.now() - pressedAt < 250) o.speak('Hold Fire to run Overdrive.');
      if (holding) releasedAt = performance.now();
      holding = false;
    });
  }
  fireBtn.addEventListener('click', () => {
    // the click that follows a finger's press or hold is not a switch
    if (performance.now() - pressedAt <= 600 || performance.now() - releasedAt <= 700) return;
    if (toggled) {
      toggled = false;
      o.speak('Overdrive off.');
    } else if (gauge > 0 && phase === 'fight') {
      toggled = true;
      press();
      o.speak('Overdrive on.');
    }
  });
  retreatBtn.addEventListener('click', () => retreat());
  shieldBtn.addEventListener('click', raiseShield);
  repairBtn.addEventListener('click', repair);

  return {
    on: () => phase !== 'off',
    start,
    step,
    tap,
    retreat,
    close,
    // the Eon Laser hums while one of the player's lasers is firing
    // the finger left the field
    release: () => { fieldHeld = false; },
    laser: () => phase === 'fight' && mine.some((u) => u?.alive && u.laser && u.dps > 0),
  };
}
export type Duel = ReturnType<typeof initDuel>;
