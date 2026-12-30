// A raid's duel: the player's fleet against another colony's, flown in the orbit view. The
// renderer draws both fleets (render.ts, "duels"); this runs the fight and its on-screen bars
// and buttons. Rules and numbers are DUEL's (balance.ts).
import type { FleetLook, Game } from './game';
import type { Renderer } from './render';
import { MOD_LOGO } from './modArt';
import { statusRow } from './statusRow';
import { DREAD, DUEL, METEORS, isBounty, FIRE_METHODS, FireMethod, TACTICS, Tactic, duelEdge, raidCondition } from './balance';

// `tactic` is how the fleet fights (TACTICS). `boss` marks a dreadnought's hull section: one
// huge ship scaled to the raider's own fleet, fought for Hull Damage until the clock runs out.
export interface DuelFoe { name: string; owner: string; power: number; fort: number; stage: number; look: FleetLook; tactic?: Tactic; boss?: boolean }
// What happened in a fight, for the report after it: health stripped each way, units destroyed
// on each side out of how many flew, seconds fought, Fire button volleys, the raider's repairs,
// whether it went to sudden death and, against a dreadnought, the Hull Damage scored. Then what the
// loss tip looks at: enemy barrages fired, those met with a shield up, and seconds of Overdrive spent
// on the enemy's shield.
export interface DuelStats { dealt: number; taken: number; killed: number; foes: number; lost: number; units: number; time: number; volleys: number; health: number; repairs: number; sudden: boolean; damage: number; barrages: number; blocked: number; wasted: number }
export interface DuelResult { won: boolean; left: number; retreated: boolean; stats: DuelStats }

export interface DuelDeps {
  game: Game;
  renderer: Renderer;
  speak: (t: string) => void;
  sound: { shot: (tap: boolean, drone: boolean) => void; boom: () => void; count: () => void; barrage: (secs: number) => void; meteors: (secs: number) => void };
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
  const shieldWait = shieldBtn.querySelector('b')!;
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
  // the shield's gauge in seconds of cover, when it went up, and cover a barrage lent it past the gauge
  let shieldGauge = 0;
  let shieldAt = 0;
  let shieldLent = 0;
  // seconds until a shield that has come down can go up again
  let shieldRest = 0;
  let repairCool = 0;
  let broadT = 0;
  let warnLeft = 0;
  // a barrage under way: seconds left, waves landed, and the damage of one wave
  let stormLeft = 0;
  let stormWaves = 0;
  let stormHit = 0;
  // meteors: seconds to the next warning, and to their landing once called
  let meteorT = 0;
  let meteorLeft = 0;
  let foeShieldT = 0;
  let foeShieldLeft = 0;
  let foeRepairs = 0;
  let foeRepairAt = 0;
  // the fight as today's sector condition and the rival's tactic set it: seconds each shield
  // lasts, the barrage's pace and weight, Overdrive's refill, what repairs heal and whether meteors fall
  let rules = { shield: DUEL.shield.secs, foeShield: DUEL.foeShield.secs, barrageFirst: DUEL.barrage.first, barrageEvery: DUEL.barrage.every, barrageHit: DUEL.barrage.hit, refill: DUEL.overdrive.refill, heal: 1, meteors: false };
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
  // what each target button last showed, and whether the fight has moved on since the last paint
  let targetKeys: string[] = [];
  // one for each enemy unit, the flagship's first
  let targetBtns: HTMLButtonElement[] = [];
  let stale = false;
  const foeHp: number[] = [];
  const myHp: number[] = [];
  const myFx = statusRow($('duel-status'));
  const foeFx = statusRow($('duel-foe-status'));
  const brief = $('duel-brief');
  let won = false;
  let retreated = false;
  let counted = 0;
  let said = { foe: 1, mine: 1, time: 99 };
  let dealt = 0;
  let taken = 0;
  let volleys = 0;
  let barrages = 0;
  let blocked = 0;
  let wasted = 0;
  const coach = $('duel-coach');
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
      barrageEvery: boss ? DREAD.barrage.every : tac?.barrage?.every ?? DUEL.barrage.every,
      barrageHit: (boss ? DREAD.barrage.hit : DUEL.barrage.hit) * (cond.barrage ?? 1),
      refill: DUEL.overdrive.refill * (cond.refill ?? 1),
      heal: cond.repair ?? 1,
      meteors: !!cond.meteors,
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
      // a rival flying alone has only part of a fleet's health, so its flagship is as hard to bring
      // down as one guarded by drones
      const part = split(theirBody.hp * (drones || boss ? 1 : DUEL.lone), theirDps, drones, i);
      const method = (target.look.methods[i] ?? 'single') as FireMethod;
      const laser = method === 'laser';
      return { hp: part.hp, max: part.hp, dps: part.dps, cd: 0.35 + i * 0.17, every: laser ? 0.14 : i ? 0.5 : 0.4, bolts: laser ? 1 : Math.max(1, FIRE_METHODS[method]?.bolts ?? 1), laser, alive: true };
    });
    focus = 0;
    t = 0;
    left = DUEL.seconds;
    fought = repairs = 0;
    sudden = false;
    clearAt = 0.8;
    root.classList.remove('sudden');
    $('duel-time').setAttribute('aria-label', 'Time left');
    lastFire = -9;
    holding = fieldHeld = toggled = surging = false;
    gauge = DUEL.overdrive.gauge;
    onUntil = idle = 0;
    shieldGauge = rules.shield;
    shieldAt = shieldLent = shieldRest = 0;
    shieldLeft = repairCool = warnLeft = stormLeft = meteorLeft = foeShieldLeft = 0;
    meteorT = METEORS.first - METEORS.warn;
    broadT = rules.barrageFirst;
    foeShieldT = DUEL.foeShield.first;
    foeRepairs = boss ? 0 : tac?.repairs ?? 1;
    foeRepairAt = 0;
    abilityKey = '';
    myFx.clear();
    foeFx.clear();
    exposed = weak = slow = 0;
    disarm();
    won = false;
    retreated = false;
    counted = DUEL.count + 1;
    said = { foe: 1, mine: 1, time: 99 };
    dealt = taken = volleys = barrages = blocked = wasted = 0;
    coach.textContent = '';
    phase = 'intro';
    renderer.duelBegin({ skin: target.look.skin, pilot: target.look.pilot, drone: target.look.drone, drones }, DUEL.intro, boss ? DREAD.scale : 1, cond.id);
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
    // what a day adds to raids' pay means nothing to a strike
    const quiet = boss && isBounty(cond);
    if (!quiet) lines.push([cond.name, cond.line, cond.id]);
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
    const today = quiet ? '' : `Today's sector condition is ${cond.name}: ${cond.line.toLowerCase()}.`;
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
    fitPower(p);
  }

  // Power and the tactic share one line on every screen: their text shrinks to what the side's
  // width allows.
  function fitPower(p: HTMLElement) {
    p.style.fontSize = '';
    const room = p.clientWidth;
    const need = [...p.children].reduce((w, e) => w + (e as HTMLElement).offsetWidth, 0) + (p.children.length - 1) * 6;
    if (room > 0 && need > room) p.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(p).fontSize) * (room / need) * 20) / 20}px`;
  }
  window.addEventListener('resize', () => {
    if (phase !== 'off') root.querySelectorAll<HTMLElement>('.duel-power').forEach(fitPower);
  });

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
      targetBtns = theirs.map((_, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini duel-target';
        b.onclick = () => setFocus(i, true);
        b.append(document.createElement('span'), document.createElement('span'));
        b.firstElementChild!.textContent = FOE_NAMES[i];
        return b;
      });
      // as they fly: the flagship between its drones
      targets.replaceChildren(...[1, 0, 2].filter((i) => targetBtns[i]).map((i) => targetBtns[i]));
    }
    theirs.forEach((u, i) => {
      const b = targetBtns[i];
      const pc = Math.ceil((Math.max(0, u.hp) / u.max) * 100);
      const text = u.alive ? `${pc}%` : u.fled ? 'Fled' : 'Down';
      // the button is only touched when something about it changed
      const key = `${text}:${i === focus}:${phase === 'fight'}`;
      if (targetKeys[i] === key) return;
      targetKeys[i] = key;
      b.lastElementChild!.textContent = text;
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
    paintCoach(me);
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
    const sh = shieldGauge / rules.shield;
    const rp = 1 - repairCool / DUEL.repair.cool;
    const key = `${fight}:${Math.round(sh * 40)}:${Math.round(rp * 40)}:${shieldLeft > 0}:${shieldReady()}:${Math.ceil(shieldRest)}:${danger()}`;
    if (key === abilityKey) return;
    abilityKey = key;
    const set = (b: HTMLButtonElement, k: number, name: string, busy: string, can = k >= 1) => {
      b.style.setProperty('--charge', String(Math.max(0, Math.min(1, k))));
      const ready = fight && can && !busy;
      b.classList.toggle('ready', ready);
      b.disabled = !fight || !mine.some((u) => u?.alive);
      b.setAttribute('aria-label', `${name}, ${busy || (k >= 1 ? 'ready' : `${Math.round(k * 100)} percent charged${can ? ', ready' : ''}`)}`);
    };
    set(shieldBtn, sh, 'Shield', shieldLeft > 0 ? 'up now. Press to lower it and start it recharging' : shieldRest > 0 ? `can go up again in ${Math.ceil(shieldRest)} second${shieldRest > 1 ? 's' : ''}` : '', shieldReady());
    const word = shieldLeft > 0 ? 'Lower' : 'Shield';
    const label = shieldBtn.querySelector('span')!;
    if (label.textContent !== word) label.textContent = word;
    // lit all the while, with the seconds until it can go up again counting down in its corner
    const wait = fight && shieldRest > 0 ? String(Math.ceil(shieldRest)) : '';
    if (shieldWait.textContent !== wait) shieldWait.textContent = wait;
    set(repairBtn, rp, 'Repair', '');
    shieldBtn.classList.toggle('up', shieldLeft > 0);
    shieldBtn.classList.toggle('warn', hints() && danger() && shieldReady());
  }

  // What is running on each side: the player's costs over the buttons, the enemy's shield and
  // its charging barrage under the top bar.
  function paintStatus() {
    const f = phase === 'fight' ? 1 : 0;
    myFx.paint({ Weakened: weak * f, Exposed: exposed * f, Slowed: slow * f });
    foeFx.paint({ Shielded: foeShieldLeft * f, Charging: warnLeft * f });
  }

  // The one thing worth doing right now, in a few words between the two fleets (Raid Hints on).
  function advice(me: number): string {
    if (phase !== 'fight' || !hints() || !mine.some((u) => u?.alive)) return '';
    if (danger()) return shieldLeft > 0 ? 'Shield up. Hold on!' : shieldReady() ? `${warnLeft > 0 || stormLeft > 0 ? 'Barrage' : 'Meteors'}! Raise your Shield` : '';
    if (shieldLeft > 0) return 'All clear. Lower your Shield';
    if (repairCool <= 0 && me < DUEL.repairAt) return 'You’re hurt. Repair now';
    if (foeShieldLeft > 0) return 'Their shield is up. Save Overdrive';
    if (surging || gauge >= DUEL.overdrive.gauge) return surging ? '' : 'Now! Hold Fire for Overdrive';
    return '';
  }
  function paintCoach(me: number) {
    const text = advice(me);
    if (coach.textContent !== text) coach.textContent = text;
  }

  // Restarts a button's flash for being used.
  const used = (b: HTMLElement) => {
    b.classList.remove('used');
    void b.offsetWidth;
    b.classList.add('used');
  };

  // Down and rested, with enough in its gauge to go up.
  const shieldReady = () => shieldLeft <= 0 && shieldRest <= 0 && shieldGauge >= rules.shield * DUEL.shield.least;

  // The Shield button: up when it is down, and down when it is up.
  function pressShield() {
    if (shieldLeft <= 0) raiseShield();
    else if (phase === 'fight' && t - shieldAt >= DUEL.shield.minOn) {
      dropShield();
      used(shieldBtn);
      o.speak('Shield lowered. Recharging.');
      paintAbilities();
    }
  }

  // The shield comes down, keeping what is left in its gauge, and has to rest before it can go up.
  function dropShield() {
    shieldGauge = Math.max(0, Math.min(rules.shield, shieldLeft - shieldLent));
    shieldLeft = shieldLent = 0;
    shieldRest = DUEL.shield.rest;
    weak = Math.min(weak, DUEL.weakened.after);
    renderer.duelGuard(false);
  }

  function raiseShield() {
    if (phase !== 'fight' || !shieldReady() || !mine.some((u) => u?.alive)) return;
    shieldLeft = shieldGauge;
    shieldAt = t;
    weak = shieldLeft + DUEL.weakened.after;
    renderer.duelGuard(true, shieldLeft);
    used(shieldBtn);
    o.speak(hints() ? `Shield up. Your fleet hits ${Math.round(DUEL.weakened.less * 100)} percent softer while it holds. Press again to lower it.` : 'Shield up.');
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
  // Something a shield would stop is on its way or landing.
  function danger() {
    return warnLeft > 0 || stormLeft > 0 || meteorLeft > 0;
  }

  // Meteor Shower: a fall is called, streaks in from the top right and lands on every unit still
  // flying, on both sides. A shield that is up as it lands blocks all of it.
  function meteorFall(dt: number) {
    if (!rules.meteors) return;
    if (meteorLeft > 0) {
      meteorLeft -= dt;
      if (meteorLeft > 0) return;
      meteorLeft = 0;
      if (foeShieldLeft <= 0) theirs.forEach((u, i) => { if (u.alive) hurt(false, i, u.max * (boss ? METEORS.hull : METEORS.hit), true, true); });
      if (shieldLeft > 0) o.speak('Meteors blocked.');
      else mine.forEach((u, i) => { if (u?.alive) hurt(true, i, u.max * METEORS.hit, true, true); });
    } else if ((meteorT -= dt) <= 0) {
      meteorT += METEORS.every - METEORS.warn;
      meteorLeft = METEORS.warn;
      renderer.duelMeteors(METEORS.warn);
      o.sound.meteors(METEORS.warn);
      o.speak(hints() && shieldReady() ? 'Meteors incoming! Raise your shield.' : 'Meteors incoming!');
    }
  }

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
          barrages++;
          if (shieldLeft > 0) blocked++;
          stormWaves = 0;
          stormHit = (theirs.reduce((a, u) => a + (u.alive ? u.dps : 0), 0) * rules.barrageHit) / b.waves;
          renderer.duelStorm(b.storm);
          o.sound.barrage(b.storm);
          // a shield raised in time sees the whole storm out
          if (shieldLeft > 0 && shieldLeft < b.storm) {
            weak += b.storm - shieldLeft;
            shieldLent += b.storm - shieldLeft;
            shieldLeft = b.storm;
            renderer.duelGuard(true, shieldLeft);
          }
        }
      } else if ((broadT -= dt) <= 0) {
        broadT = rules.barrageEvery;
        warnLeft = b.warn;
        renderer.duelWarn(true, b.warn);
        o.speak(hints() && shieldReady() ? 'Barrage incoming! Raise your shield.' : 'Barrage incoming!');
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
  // `raw` damage lands in full, whatever guards the unit.
  function hurt(mineSide: boolean, i: number, dmg: number, all = false, raw = false) {
    const u = mineSide ? mine[i] : theirs[i];
    if (!u || !u.alive) return;
    const side: (Unit | null)[] = mineSide ? mine : theirs;
    const escorts = i === 0 && !all ? side.filter((x, j) => j > 0 && x?.alive).length : 0;
    const guard = raw ? 1 : (mineSide
      ? (shieldLeft > 0 ? 1 - DUEL.shield.cut : 1) * (exposed > 0 ? 1 + DUEL.exposed.more : 1)
      : (foeShieldLeft > 0 ? 1 - DUEL.foeShield.cut : 1) * (weak > 0 ? 1 - DUEL.weakened.less : 1))
      * (1 - DUEL.guard * escorts) * (sudden ? DUEL.sudden : 1);
    const hit = Math.min(u.hp, dmg * guard * (raw ? 1 : 1 - (mineSide ? myResist : theirResist)));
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
    meteorLeft = 0;
    renderer.duelMeteors(0);
    renderer.duelFoeShield(false);
    fireBtn.disabled = shieldBtn.disabled = repairBtn.disabled = true;
    brief.hidden = true;
    coach.textContent = '';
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
        o.speak(hints() ? `Fight! Your fleet fires by itself. Raise your Shield only when a barrage is coming, hold Fire for Overdrive while their shield is down, and Repair below ${DUEL.repairAt * 100} percent${theirs.length > 1 ? '. Destroying the flagship wins; taking out its drones first makes it hit softer' : ''}.` : 'Fight!');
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
            damage: Math.round((dealt / (plain * DUEL.seconds)) * 100), barrages, blocked, wasted,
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
    if (shieldLeft > 0) {
      shieldLeft -= dt;
      shieldGauge = Math.max(0, Math.min(rules.shield, shieldLeft - shieldLent));
      if (shieldLeft <= 0) {
        dropShield();
        o.speak('Shield down.');
      }
    } else {
      shieldRest = Math.max(0, shieldRest - dt);
    }
    if (shieldLeft <= 0 && shieldGauge < rules.shield) {
      shieldGauge = Math.min(rules.shield, shieldGauge + (dt * rules.shield) / DUEL.shield.refill);
      if (shieldGauge >= rules.shield) o.speak('Shield ready.');
    }
    if (!surging) exposed = Math.max(0, exposed - dt);
    weak = Math.max(0, weak - dt);
    slow = Math.max(0, slow - dt);
    if (repairCool > 0 && (repairCool = Math.max(0, repairCool - dt)) === 0) o.speak('Repair ready.');
    foeMoves(dt);
    meteorFall(dt);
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
      if (foeShieldLeft > 0) wasted += dt;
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
  shieldBtn.addEventListener('click', pressShield);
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
    // the finger left the field
    release: () => { fieldHeld = false; },
    // every finger is taken as lifted, for when the game is put away mid-hold
    letGo: () => { holding = fieldHeld = false; },
    // the Eon Laser hums while one of the player's lasers is firing
    laser: () => phase === 'fight' && mine.some((u) => u?.alive && u.laser && u.dps > 0),
    // the fight as it stands, for the Developer Panel and tests
    peek: () => ({
      phase, t, left, fought, sudden, gauge, surging, shieldLeft, shieldGauge, shieldRest, shieldCool: shieldReady() ? 0 : 1, repairCool, warnLeft, stormLeft, meteorLeft, foeShieldLeft, foeRepairs, focus,
      mine: mine.map((u) => (u ? u.hp / u.max : -1)), theirs: theirs.map((u) => u.hp / u.max), dealt, taken,
    }),
  };
}
export type Duel = ReturnType<typeof initDuel>;
