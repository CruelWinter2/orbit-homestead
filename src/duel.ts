// A raid's duel: the player's fleet against another colony's, flown in the orbit view. The
// renderer draws both fleets (render.ts, "duels"); this runs the fight and its on-screen bars
// and buttons. Rules and numbers are DUEL's (balance.ts).
import type { FleetLook, Game } from './game';
import type { Renderer } from './render';
import { MOD_LOGO } from './modArt';
import { DREAD, DUEL, FIRE_METHODS, FireMethod, TACTICS, Tactic, duelEdge, raidCondition } from './balance';

// `tactic` is how the fleet fights (TACTICS). `boss` marks a dreadnought's hull section: one
// huge ship scaled to the raider's own fleet, fought for Hull Damage until the clock runs out.
export interface DuelFoe { name: string; owner: string; power: number; fort: number; stage: number; look: FleetLook; tactic?: Tactic; boss?: boolean }
// What happened in a fight, for the report after it: health stripped each way, units destroyed
// on each side out of how many flew, seconds fought, Fire button volleys, the raider's repairs,
// whether it went to sudden death and, against a dreadnought, the Hull Damage scored.
export interface DuelStats { dealt: number; taken: number; killed: number; foes: number; lost: number; units: number; time: number; volleys: number; health: number; repairs: number; sudden: boolean; damage: number }
export interface DuelResult { won: boolean; left: number; retreated: boolean; stats: DuelStats }

export interface DuelDeps {
  game: Game;
  renderer: Renderer;
  speak: (t: string) => void;
  sound: { shot: (tap: boolean, drone: boolean) => void; boom: () => void; count: () => void; barrage: (secs: number) => void };
  // the colony's name as the bars show it
  myName: () => string;
}

// `fled`: an enemy drone that broke off when its flagship fell
interface Unit { hp: number; max: number; dps: number; cd: number; every: number; bolts: number; laser: boolean; alive: boolean; fled?: boolean }
const FOE_NAMES = ['Flagship', 'Left Drone', 'Right Drone'];
// the shares of a fleet's health that are called out as it falls
const MARKS = [0.5, 0.25];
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
  // barrage and shield clocks (a running warning, then its countdown) and its one repair
  let shieldLeft = 0;
  let shieldCool = 0;
  let repairCool = 0;
  let broadT = 0;
  let warnLeft = 0;
  // a barrage under way: seconds left, waves landed, and the damage of one wave
  let stormLeft = 0;
  let stormWaves = 0;
  let stormHit = 0;
  let foeShieldT = 0;
  let foeShieldLeft = 0;
  let foeRepairs = 0;
  let foeRepairAt = 0;
  // the fight as today's sector condition and the rival's tactic set it: seconds each shield
  // lasts, the barrage's pace and weight, Overdrive's refill, what repairs heal and the clock
  let rules = { shield: DUEL.shield.secs, foeShield: DUEL.foeShield.secs, barrageFirst: DUEL.barrage.first, barrageEvery: DUEL.barrage.every, barrageHit: DUEL.barrage.hit, refill: DUEL.overdrive.refill, heal: 1, clock: DUEL.seconds };
  let boss = false;
  // seconds fought, sudden death once the clock has run out, and the raider's repairs
  let fought = 0;
  // the fight time at which the big word in the middle of the screen goes
  let clearAt = 0.8;
  let sudden = false;
  let repairs = 0;
  // a fleet's plain damage a second, which a dreadnought's Hull Damage is measured against
  let plain = 1;
  let abilityKey = '';
  // seconds left on each cost: Exposed (from Overdrive), Weakened (Shield), Slowed (Repair)
  let exposed = 0;
  let weak = 0;
  let slow = 0;
  let statusKey = '';
  // what each target button last showed, and whether the fight has moved on since the last paint
  let targetKeys: string[] = [];
  let stale = false;
  const foeHp: number[] = [];
  const myHp: number[] = [];
  const status = $('duel-status');
  const brief = $('duel-brief');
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
    boss = !!target.boss;
    const cond = raidCondition();
    const tac = target.tactic ? TACTICS[target.tactic] : null;
    rules = {
      shield: DUEL.shield.secs * (cond.shield ?? 1),
      foeShield: (tac?.foeShield?.secs ?? DUEL.foeShield.secs) * (cond.shield ?? 1),
      barrageFirst: tac?.barrage?.first ?? DUEL.barrage.first,
      barrageEvery: tac?.barrage?.every ?? DUEL.barrage.every,
      barrageHit: DUEL.barrage.hit * (cond.barrage ?? 1),
      refill: DUEL.overdrive.refill * (cond.refill ?? 1),
      heal: cond.repair ?? 1,
      // a strike always runs the full clock: its Hull Damage is measured against it
      clock: boss ? DUEL.seconds : Math.max(20, DUEL.seconds + (cond.clock ?? 0)),
    };
    const myDps = (DUEL.hp / DUEL.kill) * (boss ? 1 : duelEdge(myPower - target.power));
    const theirDps = (DUEL.hp / DUEL.kill) * (boss ? DREAD.fire : duelEdge(target.power - myPower));
    plain = myDps;
    // a dreadnought's hull section takes DREAD.section clocks of the fleet's plain fire
    if (boss) {
      theirBody.hp = myDps * DUEL.seconds * DREAD.section;
      theirBody.resist = 0;
      theirResist = 0;
    }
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
    const drones = boss ? 0 : Math.max(0, Math.min(2, target.look.drones));
    theirs = Array.from({ length: 1 + drones }, (_, i) => {
      const part = split(theirBody.hp, theirDps, drones, i);
      const method = (target.look.methods[i] ?? 'single') as FireMethod;
      const laser = method === 'laser';
      return { hp: part.hp, max: part.hp, dps: part.dps, cd: 0.35 + i * 0.17, every: laser ? 0.14 : i ? 0.5 : 0.4, bolts: laser ? 1 : Math.max(1, FIRE_METHODS[method]?.bolts ?? 1), laser, alive: true };
    });
    focus = 0;
    t = 0;
    left = rules.clock;
    fought = repairs = 0;
    sudden = false;
    clearAt = 0.8;
    root.classList.remove('sudden');
    $('duel-time').setAttribute('aria-label', 'Time left');
    lastFire = -9;
    holding = fieldHeld = toggled = surging = false;
    gauge = DUEL.overdrive.gauge;
    onUntil = idle = 0;
    shieldLeft = shieldCool = repairCool = warnLeft = stormLeft = foeShieldLeft = 0;
    broadT = rules.barrageFirst;
    foeShieldT = DUEL.foeShield.first;
    foeRepairs = boss ? 0 : tac?.repairs ?? 1;
    foeRepairAt = 0;
    abilityKey = statusKey = '';
    exposed = weak = slow = 0;
    disarm();
    won = false;
    retreated = false;
    counted = DUEL.count + 1;
    said = { foe: 1, mine: 1, time: 99 };
    dealt = taken = volleys = 0;
    phase = 'intro';
    renderer.duelBegin({ skin: target.look.skin, pilot: target.look.pilot, drone: target.look.drone, drones }, DUEL.intro, boss ? DREAD.scale : 1, boss && cond.clock ? '' : cond.id);
    app.classList.add('in-duel');
    root.hidden = false;
    name('duel-foe', target.name, target.power, boss ? 'Hull Section' : tac?.name);
    name('duel-me', o.myName(), myPower, boss ? undefined : TACTICS[game.s.cc.tactic].name, true);
    count.textContent = '';
    count.classList.remove('phrase');
    // what is different about this fight, on a card until the countdown ends
    const lines: [string, string, string?][] = [];
    if (boss) lines.push(['Dreadnought Strike', 'Deal all the Hull Damage you can']);
    else if (tac) lines.push([`${tac.name} Rival`, tac.line]);
    // a condition that only moves sudden death changes nothing in a strike, so it is left out there
    const calm = boss && !!cond.clock;
    if (!calm) lines.push([cond.name, cond.line, cond.id]);
    brief.replaceChildren(...lines.map(([a, b, logo]) => {
      const row = document.createElement('p');
      if (logo) {
        const mark = document.createElement('i');
        mark.className = 'duel-logo';
        mark.style.background = MOD_LOGO[logo].ground;
        mark.innerHTML = MOD_LOGO[logo].art;
        row.className = 'with-logo';
        row.append(mark);
      }
      const head = document.createElement('b');
      head.textContent = a;
      const what = document.createElement('span');
      what.textContent = b;
      row.append(head, what);
      return row;
    }));
    brief.hidden = false;
    fireBtn.disabled = shieldBtn.disabled = repairBtn.disabled = true;
    paintTargets(true);
    paint();
    const today = calm ? '' : `Today's sector condition is ${cond.name}: ${cond.line.toLowerCase()}.`;
    o.speak(boss
      ? `Strike on ${target.name}. Deal all the Hull Damage you can before the clock runs out. ${today}`
      : `Raid on ${target.name}${target.owner ? `, ${target.owner}'s colony` : ', a drifting outpost'}. Their Fleet Power is ${target.power}, yours is ${myPower}.${tac ? ` Their tactic is ${tac.name}: ${tac.line.toLowerCase()}.` : ''} ${today} The fleets are closing in.`);
  }

  // One side's name over its Power and tactic tag. The tag sits on the outer side of the
  // Power: before it for the player (`lead`), after it for the rival.
  function name(id: string, who: string, power: number, tag?: string, lead = false) {
    const b = document.createElement('b');
    const p = document.createElement('span');
    b.textContent = who;
    p.className = 'duel-power';
    const pw = document.createElement('span');
    pw.className = 'duel-pw';
    pw.textContent = tag && boss ? tag : `Power ${power}`;
    p.append(pw);
    if (tag && !boss) {
      const chip = document.createElement('span');
      chip.className = 'duel-tactic';
      chip.textContent = tag;
      if (lead) p.prepend(chip);
      else p.append(chip);
    }
    $(id).replaceChildren(b, ' ', p);
  }

  // A fleet's health as a share of its full health. Units that fled count as gone.
  const total = (list: (Unit | null)[]) => {
    let hp = 0;
    let max = 0;
    for (const u of list) {
      if (!u) continue;
      if (!u.fled) hp += Math.max(0, u.hp);
      max += u.max;
    }
    return hp / Math.max(1, max);
  };

  function paintTargets(rebuild = false) {
    if (rebuild) {
      targetKeys = [];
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
      const text = u.alive ? `${pc}%` : u.fled ? 'Fled' : 'Down';
      const note = b.children[1] as HTMLElement;
      if (note.textContent !== text) {
        note.textContent = text;
        ((b.children[2] as HTMLElement).firstElementChild as HTMLElement).style.width = `${pc}%`;
      }
      // the button is only touched when something about it changed
      const key = `${text}:${i === focus}:${phase === 'fight'}`;
      if (targetKeys[i] === key) return;
      targetKeys[i] = key;
      b.disabled = !u.alive || phase !== 'fight';
      b.classList.toggle('on', u.alive && i === focus);
      b.setAttribute('aria-pressed', String(u.alive && i === focus));
      b.setAttribute('aria-label', u.alive ? `Focus fire on the enemy ${FOE_NAMES[i].toLowerCase()}, ${pc} percent health${i === focus ? ', focused now' : ''}` : `Enemy ${FOE_NAMES[i].toLowerCase()} ${u.fled ? 'fled' : 'destroyed'}`);
    });
    targets.hidden = theirs.length < 2;
  }

  function bar(id: string, k: number, label: string) {
    const el = $(id);
    const pc = Math.ceil(Math.max(0, Math.min(1, k)) * 100);
    if (el.getAttribute('aria-valuenow') !== String(pc)) {
      (el.firstElementChild as HTMLElement).style.width = `${pc}%`;
      el.setAttribute('aria-valuenow', String(pc));
      el.setAttribute('aria-valuetext', `${label}: ${pc} percent`);
    }
  }

  function paint(foe = total(theirs), me = total(mine)) {
    stale = false;
    bar('duel-foe-hp', foe, 'Enemy fleet health');
    bar('duel-my-hp', me, 'Your fleet health');
    const s = sudden ? `${DUEL.sudden}x` : `${Math.ceil(left)}s`;
    const time = $('duel-time');
    if (time.textContent !== s) time.textContent = s;
    paintTargets();
    paintCharge();
    paintAbilities();
    paintStatus();
    foeHp.length = theirs.length;
    myHp.length = mine.length;
    for (let i = 0; i < theirs.length; i++) foeHp[i] = Math.max(0, theirs[i].hp) / theirs[i].max;
    for (let i = 0; i < mine.length; i++) myHp[i] = mine[i] ? Math.max(0, mine[i]!.hp) / mine[i]!.max : 0;
    renderer.duelHealth(foeHp, myHp);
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
    const key = `${fight}:${Math.round(sh * 40)}:${Math.round(rp * 40)}:${shieldLeft > 0}:${warnLeft > 0 || stormLeft > 0}`;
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
    shieldBtn.classList.toggle('warn', hints() && (warnLeft > 0 || stormLeft > 0) && shieldLeft <= 0 && shieldCool <= 0);
  }

  // A red pill for each cost running, with its seconds left, either side of Retreat: Weakened
  // (and Exposed above it) over Shield, Slowed over Repair.
  function paintStatus() {
    const list: [string, number, boolean][] = phase === 'fight' ? ([['Weakened', weak, false], ['Exposed', exposed, false], ['Slowed', slow, true]] as [string, number, boolean][]).filter(([, n]) => n > 0) : [];
    const key = list.map(([w, n]) => `${w}${Math.ceil(n)}`).join();
    if (key === statusKey) return;
    statusKey = key;
    const side = (right: boolean) => {
      const box = document.createElement('span');
      box.className = right ? 'duel-flank right' : 'duel-flank';
      for (const [w, n] of list.filter((it) => it[2] === right)) {
        const pill = document.createElement('span');
        pill.className = 'duel-debuff';
        pill.textContent = `${w} ${Math.ceil(n)}s`;
        box.append(pill);
      }
      return box;
    };
    status.replaceChildren(side(false), side(true));
  }

  // Restarts a button's flash for being used.
  const used = (b: HTMLElement) => {
    b.classList.remove('used');
    void b.offsetWidth;
    b.classList.add('used');
  };

  function raiseShield() {
    if (phase !== 'fight' || shieldCool > 0 || !mine.some((u) => u?.alive)) return;
    shieldLeft = rules.shield;
    shieldCool = DUEL.shield.cool;
    weak = rules.shield + DUEL.weakened.after;
    renderer.duelGuard(true, rules.shield);
    used(shieldBtn);
    o.speak(hints() ? 'Shield up. Your fleet hits half as hard while it holds.' : 'Shield up.');
    paintAbilities();
  }

  function repair() {
    if (phase !== 'fight' || repairCool > 0 || !mine.some((u) => u?.alive)) return;
    repairCool = DUEL.repair.cool;
    slow = DUEL.slowed.secs;
    repairs++;
    used(repairBtn);
    mine.forEach((u, i) => {
      if (!u?.alive) return;
      u.hp = Math.min(u.max, u.hp + u.max * DUEL.repair.heal * rules.heal);
      renderer.duelMend('mine', i);
    });
    o.speak(`Repaired. Your fleet is at ${Math.ceil(total(mine) * 100)} percent, and fires slower for ${DUEL.slowed.secs} seconds.`);
    paint();
  }

  // The enemy's moves. Its flagship gives the orders: barrages and shields stop once it is
  // down. Repairs go on without it.
  function foeMoves(dt: number) {
    const b = DUEL.barrage;
    const flag = !!theirs[0]?.alive;
    if (flag) {
      if (warnLeft > 0) {
        warnLeft -= dt;
        if (warnLeft <= 0) {
          warnLeft = 0;
          renderer.duelWarn(false, 0, true);
          stormLeft = b.storm;
          stormWaves = 0;
          stormHit = (theirs.reduce((a, u) => a + (u.alive ? u.dps : 0), 0) * rules.barrageHit) / b.waves;
          renderer.duelStorm(b.storm);
          o.sound.barrage(b.storm);
          // a shield raised in time sees the whole storm out
          if (shieldLeft > 0 && shieldLeft < b.storm) {
            weak += b.storm - shieldLeft;
            shieldLeft = b.storm;
            renderer.duelGuard(true, shieldLeft);
          }
        }
      } else if ((broadT -= dt) <= 0) {
        broadT = rules.barrageEvery;
        warnLeft = b.warn;
        renderer.duelWarn(true, b.warn);
        o.speak(hints() && shieldCool <= 0 ? 'Barrage incoming! Raise your shield.' : 'Barrage incoming!');
      }
    } else if (warnLeft > 0) {
      warnLeft = 0;
      renderer.duelWarn(false);
    }
    if (stormLeft > 0) {
      stormLeft = flag ? Math.max(0, stormLeft - dt) : 0;
      const due = flag ? Math.round((1 - stormLeft / b.storm) * b.waves - 0.499) : stormWaves;
      for (; stormWaves < due; stormWaves++) {
        const living = mine.map((u, i) => (u?.alive ? i : -1)).filter((i) => i >= 0);
        // a barrage is aimed at every unit alike, so drones don't guard the ship from it
        for (const i of living) hurt(true, i, stormHit / living.length, true);
      }
      if (stormLeft <= 0) renderer.duelStorm(0);
    }
    const f = DUEL.foeShield;
    if (foeShieldLeft > 0) {
      foeShieldLeft = flag ? foeShieldLeft - dt : 0;
      if (foeShieldLeft <= 0) {
        foeShieldLeft = 0;
        renderer.duelFoeShield(false);
        o.speak('Enemy shield down.');
      }
    } else if (flag && (foeShieldT -= dt) <= 0) {
      foeShieldT = f.every;
      foeShieldLeft = rules.foeShield;
      renderer.duelFoeShield(true, rules.foeShield);
      o.speak(hints() ? 'Enemy shield up. Save your overdrive.' : 'Enemy shield up.');
    }
    const r = DUEL.foeRepair;
    if (foeRepairs > 0 && t >= foeRepairAt && theirs.some((u) => u.alive && u.hp <= u.max * r.at)) {
      foeRepairs--;
      foeRepairAt = t + r.gap;
      // one pot for the whole fleet, shared out by what each unit still flying is missing
      const pot = theirs.reduce((a, u) => a + u.max, 0) * r.heal * rules.heal;
      const missing = theirs.reduce((a, u) => a + (u.alive ? u.max - u.hp : 0), 0);
      const share = Math.min(1, pot / Math.max(1, missing));
      theirs.forEach((u, i) => {
        if (!u.alive) return;
        u.hp += (u.max - u.hp) * share;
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

  // Damage to an enemy unit, or to one of the player's (`mineSide`). A ship is guarded by its
  // own drones still flying, except from a blast that hits every unit (`all`). In sudden death
  // everything hits harder.
  function hurt(mineSide: boolean, i: number, dmg: number, all = false) {
    const u = mineSide ? mine[i] : theirs[i];
    if (!u || !u.alive) return;
    const side: (Unit | null)[] = mineSide ? mine : theirs;
    const escorts = i === 0 && !all ? side.filter((x, j) => j > 0 && x?.alive).length : 0;
    const guard = (mineSide
      ? (shieldLeft > 0 ? 1 - DUEL.shield.cut : 1) * (exposed > 0 ? 1 + DUEL.exposed.more : 1)
      : (foeShieldLeft > 0 ? 1 - DUEL.foeShield.cut : 1) * (weak > 0 ? 1 - DUEL.weakened.less : 1))
      * (1 - DUEL.guard * escorts) * (sudden ? DUEL.sudden : 1);
    const hit = Math.min(u.hp, dmg * guard * (1 - (mineSide ? myResist : theirResist)));
    if (mineSide) taken += hit;
    else dealt += hit;
    u.hp -= hit;
    if (u.hp > 0.001) return;
    u.hp = 0;
    u.alive = false;
    renderer.duelDown(mineSide ? 'mine' : 'foe', i);
    o.sound.boom();
    // with their flagship gone the enemy's drones break off, and the raid is won
    const flee = !mineSide && i === 0 ? theirs.map((x, j) => (j > 0 && x.alive ? j : -1)).filter((j) => j > 0) : [];
    for (const j of flee) {
      theirs[j].alive = false;
      theirs[j].fled = true;
      renderer.duelFlee(j);
    }
    o.speak(mineSide ? `${MY_NAMES[i]} is down.` : flee.length ? `Enemy flagship destroyed. Their drone${flee.length > 1 ? 's flee' : ' flees'}.` : `Enemy ${FOE_NAMES[i].toLowerCase()} destroyed.`);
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
    if (t - lastFire >= reload()) fire();
  }

  // Seconds between volleys, longer while Slowed.
  const reload = () => DUEL.fireEvery / (slow > 0 ? DUEL.slowed.rate : 1);

  function fire() {
    const ship = mine[0];
    if (phase !== 'fight' || !ship?.alive || focus < 0) return;
    lastFire = t;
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
    stormLeft = 0;
    renderer.duelStorm(0);
    renderer.duelFoeShield(false);
    fireBtn.disabled = shieldBtn.disabled = repairBtn.disabled = true;
    brief.hidden = true;
    count.textContent = boss ? (w ? 'Section Destroyed!' : retreated ? 'Retreat' : 'Strike Over') : w ? 'Victory!' : retreated ? 'Retreat' : 'Defeat';
    count.dataset.tone = w ? 'win' : retreated || boss ? 'calm' : 'loss';
    count.classList.toggle('phrase', boss && !retreated);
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
        count.dataset.tone = `n${n}`;
        o.sound.count();
        o.speak(String(n));
      }
      if (t >= DUEL.count) {
        phase = 'fight';
        t = 0;
        count.textContent = 'Fight!';
        count.dataset.tone = 'go';
        brief.hidden = true;
        fireBtn.disabled = false;
        o.speak(hints() ? `Fight! Your fleet fires by itself. Hold Fire for Overdrive. Raise your Shield when a barrage is coming, and Repair when you're hurt${theirs.length > 1 ? '. Pick which enemy to focus: drones guard their flagship, and the flagship gives the orders' : ''}.` : 'Fight!');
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
            killed: theirs.filter((u) => !u.alive && !u.fled).length, foes: theirs.length,
            lost: mine.filter((u) => u && !u.alive).length, units,
            time: fought, volleys, health: total(mine), repairs, sudden,
            damage: Math.round((dealt / (plain * DUEL.seconds)) * 100),
          },
        });
      }
      return;
    }
    if (t > clearAt && count.textContent) {
      count.textContent = '';
      count.classList.remove('phrase');
    }
    left = Math.max(0, left - dt);
    fought += dt;
    // the clock has run out: a dreadnought pulls away, any other fight goes to sudden death
    if (left <= 0 && !sudden && !boss) {
      sudden = true;
      root.classList.add('sudden');
      count.textContent = 'Sudden Death!';
      count.dataset.tone = 'danger';
      count.classList.add('phrase');
      clearAt = t + 1.4;
      $('duel-time').setAttribute('aria-label', 'Sudden death');
      o.sound.count();
      o.speak(`Sudden death! Both fleets take ${DUEL.sudden === 2 ? 'double' : `${DUEL.sudden} times the`} damage.`);
    }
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
    // each fleet's health is called out at the lowest mark it has just passed, while it still flies
    const foeUp = theirs.some((u) => u.alive);
    const meUp = mine.some((u) => u?.alive);
    const foe = total(theirs);
    const me = total(mine);
    let foeMark = 0;
    let myMark = 0;
    for (const mark of MARKS) {
      if (foe <= mark && said.foe > mark) foeMark = mark;
      if (me <= mark && said.mine > mark) myMark = mark;
    }
    if (foeMark && foeUp) {
      said.foe = foeMark;
      o.speak(`Enemy fleet at ${foeMark * 100} percent.`);
    }
    if (myMark && meUp) {
      said.mine = myMark;
      o.speak(`Your fleet is at ${myMark * 100} percent.`);
    }
    if (left <= 10 && said.time > 10) {
      said.time = 10;
      o.speak(boss ? '10 seconds left.' : '10 seconds to sudden death.');
    }
    if (!foeUp) finish(true);
    else if (!meUp || (boss && left <= 0)) finish(false);
    else stale = true;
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
      if (!laserShip() && t - lastFire >= reload()) fire();
      if (gauge <= 0) {
        toggled = false;
        o.speak(hints() ? 'Overdrive spent. It refills when you let go.' : 'Overdrive spent.');
      }
    } else if (!want) {
      idle += dt;
      if (idle >= od.wait && gauge < od.gauge) {
        gauge = Math.min(od.gauge, gauge + (dt * od.gauge) / rules.refill);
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
    // paints the fight once after a frame's steps
    draw: () => { if (stale && phase !== 'off') paint(); },
    tap,
    retreat,
    close,
    // the Eon Laser hums while one of the player's lasers is firing
    // the finger left the field
    release: () => { fieldHeld = false; },
    laser: () => phase === 'fight' && mine.some((u) => u?.alive && u.laser && u.dps > 0),
    // the fight as it stands, for the Developer Panel and tests
    peek: () => ({
      phase, t, left, fought, sudden, gauge, surging, shieldLeft, shieldCool, repairCool, warnLeft, stormLeft, foeShieldLeft, foeRepairs, focus,
      mine: mine.map((u) => (u ? u.hp / u.max : -1)), theirs: theirs.map((u) => u.hp / u.max), dealt, taken,
    }),
  };
}
export type Duel = ReturnType<typeof initDuel>;
