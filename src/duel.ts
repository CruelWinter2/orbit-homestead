// A raid's duel: the player's fleet against another colony's, flown in the orbit view. The
// renderer draws both fleets (render.ts, "duels"); this runs the fight and its on-screen bars
// and buttons. Rules and numbers are DUEL's (balance.ts).
import type { FleetLook, Game } from './game';
import type { Renderer } from './render';
import { DUEL, FIRE_METHODS, FireMethod } from './balance';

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

// How much harder a fleet hits for leading by `gap` Fleet Power.
export function duelEdge(gap: number): number {
  return Math.max(1 / DUEL.maxEdge, Math.min(DUEL.maxEdge, Math.pow(2, gap / DUEL.gapHalf)));
}

export function initDuel(o: DuelDeps) {
  const { game, renderer } = o;
  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  const root = $('duel');
  const count = $('duel-count');
  const targets = $('duel-targets');
  const fireBtn = $('duel-fire') as HTMLButtonElement;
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
  // a press during the reload fires the moment it ends; holding the button keeps firing
  let queued = false;
  let holding = false;
  let pressedAt = 0;
  let charge = -1;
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
    queued = holding = false;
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
    fireBtn.disabled = true;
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
    renderer.duelHealth(theirs.map((u) => Math.max(0, u.hp) / u.max), mine.map((u) => (u ? Math.max(0, u.hp) / u.max : 0)));
  }

  // The Fire button fills as the reload runs and glows once a volley is ready.
  function paintCharge() {
    const k = phase === 'fight' ? Math.min(1, (performance.now() - lastFire) / (DUEL.fireEvery * 1000)) : 0;
    const step = Math.round(k * 50) / 50;
    if (step === charge) return;
    charge = step;
    fireBtn.style.setProperty('--charge', String(step));
    fireBtn.classList.toggle('ready', step >= 1);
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
    const hit = Math.min(u.hp, dmg * (1 - (mineSide ? myResist : theirResist)));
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

  function fire() {
    const ship = mine[0];
    const now = performance.now();
    if (phase !== 'fight' || !ship?.alive || focus < 0) return;
    if (now - lastFire < DUEL.fireEvery * 1000) {
      queued = true;
      return;
    }
    queued = false;
    lastFire = now;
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
    else fire();
  }

  function finish(w: boolean) {
    if (phase === 'over' || phase === 'off') return;
    won = w;
    phase = 'over';
    t = 0;
    queued = holding = false;
    fireBtn.disabled = true;
    count.textContent = w ? 'Victory!' : retreated ? 'Retreat' : 'Defeat';
    paint();
  }

  function retreat() {
    if (phase === 'off' || phase === 'over') return;
    retreated = true;
    finish(false);
  }

  function step(dt: number) {
    if (phase === 'off') return;
    t += dt;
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
        o.speak(`Fight! Your fleet fires by itself. Press Fire for extra volleys, or hold it to keep firing${theirs.length > 1 ? ', and pick which enemy to focus' : ''}.`);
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
    if ((queued || holding) && performance.now() - lastFire >= DUEL.fireEvery * 1000) fire();
    mine.forEach((u, i) => {
      if (!u || !u.alive || u.dps <= 0 || focus < 0) return;
      if (u.laser) {
        renderer.beam(i, u.dps * dt, false);
        hurt(false, focus, u.dps * dt);
        return;
      }
      u.cd -= dt;
      if (u.cd > 0) return;
      u.cd += u.every;
      renderer.shot(i, false, (u.dps * u.every) / u.bolts, u.bolts, false);
      o.sound.shot(false, i > 0);
      hurt(false, focus, u.dps * u.every);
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

  // Takes the fleets off screen once the report has been read.
  function close() {
    if (phase !== 'over') return;
    phase = 'off';
    renderer.duelEnd();
    root.hidden = true;
    app.classList.remove('in-duel');
  }

  // A finger or mouse fires on touch and keeps firing while held; a click with no press before
  // it (a keyboard or screen reader) fires once.
  fireBtn.addEventListener('pointerdown', (ev) => {
    if (ev.button > 0) return;
    pressedAt = performance.now();
    holding = true;
    fire();
  });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) fireBtn.addEventListener(end, () => { holding = false; });
  fireBtn.addEventListener('click', () => {
    if (performance.now() - pressedAt > 600) fire();
  });
  $('duel-retreat').addEventListener('click', retreat);

  return {
    on: () => phase !== 'off',
    start,
    step,
    tap,
    retreat,
    close,
    // the Eon Laser hums while one of the player's lasers is firing
    laser: () => phase === 'fight' && mine.some((u) => u?.alive && u.laser && u.dps > 0),
  };
}
export type Duel = ReturnType<typeof initDuel>;
