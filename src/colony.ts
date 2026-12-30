// The Colony: its own screen, away from the action. Switching to it hides the asteroid field
// entirely (the fleet keeps mining in the background); "Back to Orbit" returns.
import { ColonyScene, DISTRICTS } from './colonyScene';
import { say, money } from './format';
import { COLONY } from './balance';
import { residentIds } from './homestead';
import type { Game } from './game';
import type { Station } from './stations';
import { warp } from './warp';
import { setListener } from './music';

export interface ColonyDeps {
  game: Game;
  speak: (text: string) => void;
  toast: (text: string) => void;
  sound: { claim: () => void; no: () => void; open: () => void; hello: () => void };
  buzz: (ms: number) => void;
  save: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
  onEnter: () => void;
  onLeave: () => void;
  openStation: (which: Station, section?: 'rewards') => void;
}

function wait(ms: number) {
  const m = Math.ceil(ms / 60000);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h ? `${h} hour${h === 1 ? '' : 's'} and ${mm} minute${mm === 1 ? '' : 's'}` : `${mm} minute${mm === 1 ? '' : 's'}`;
}

export function initColony(d: ColonyDeps) {
  const screen = document.getElementById('colony-screen') as HTMLElement;
  const canvas = screen.querySelector('canvas') as HTMLCanvasElement;
  const feed = document.getElementById('colony-feed') as HTMLElement;
  const depotBtn = document.getElementById('colony-depot') as HTMLButtonElement;
  const scene = new ColonyScene(canvas, () => {
    const top = (screen.querySelector('.colony-hud') as HTMLElement).getBoundingClientRect();
    const bottom = (screen.querySelector('.colony-bottom') as HTMLElement).getBoundingClientRect();
    const s = screen.getBoundingClientRect();
    return { top: top.bottom - s.top, bottom: bottom.top - s.top };
  });
  let active = false;
  const feedLines: string[] = [];

  scene.onFeed = (line) => {
    feedLines.unshift(line);
    feedLines.length = Math.min(feedLines.length, 6);
    feed.replaceChildren(...feedLines.map((l) => Object.assign(document.createElement('li'), { textContent: l })));
  };

  // Taps in the scene (a drag pans instead): each station opens its own screen.
  // Ondra's shipment: tap the shuttle on the dock pad to collect the crystal ration.
  const shuttleBtn = document.getElementById('colony-shuttle') as HTMLButtonElement;
  function collectShipment() {
    const g = d.game;
    if (!g.claimRation()) {
      d.sound.no();
      d.speak(`The next shipment docks in ${wait(g.rationReadyIn())}.`);
      return;
    }
    d.sound.claim();
    d.log('ration', { crystals: COLONY.rationCrystals, from: 'shuttle' });
    d.save();
    d.speak(`Collected Ondra's shipment: ${COLONY.rationCrystals} Eon Crystals. The next one docks in ${COLONY.rationHours} hours.`);
    d.toast(`+${COLONY.rationCrystals} Eon Crystals!`);
    scene.onFeed(`You collected ${COLONY.rationCrystals} Eon Crystals from the supply shuttle.`);
    const hadFocus = document.activeElement === shuttleBtn;
    refresh();
    // the shuttle button hides once collected, so focus moves to the colony's heading
    if (hadFocus) (screen.querySelector('h2') as HTMLElement).focus();
  }
  shuttleBtn.addEventListener('click', collectShipment);

  // Touching a resident: they hop, turn to you and say something. Ondra hops, then opens her rewards.
  const ONDRA_OPENS_MS = 380;
  function hello(id: string) {
    const said = scene.greet(id);
    if (!said) return;
    d.sound.hello();
    d.buzz(12);
    if (said.line) d.speak(`${said.name}: ${said.line}`);
  }
  // the same without touching the scene: greets everyone in view in turn
  let greeted = '';
  document.getElementById('colony-hello')!.addEventListener('click', () => {
    const here = scene.inView();
    if (!here.length) return d.speak('Nobody is around here right now.');
    greeted = here[(here.findIndex((r) => r.id === greeted) + 1) % here.length].id;
    hello(greeted);
  });

  scene.onTap = (hit) => {
    if (hit === 'shuttle') collectShipment();
    else if (hit && typeof hit === 'object') hello(hit.resident);
    else if (hit === 'ondra') {
      hello('ondra');
      setTimeout(() => active && d.openStation('depot', 'rewards'), ONDRA_OPENS_MS);
    }
    else if (hit === 'greenhouse' || hit === 'depot' || hit === 'cantina') d.openStation(hit);
  };

  // District arrows, dots and name.
  const left = document.getElementById('colony-left') as HTMLButtonElement;
  const right = document.getElementById('colony-right') as HTMLButtonElement;
  const dots = document.getElementById('colony-dots') as HTMLElement;
  const label = document.getElementById('colony-district') as HTMLElement;
  dots.replaceChildren(...DISTRICTS.map((dd, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dot';
    b.setAttribute('aria-label', `Go to the ${dd.name}`);
    b.onclick = () => scene.goTo(i);
    return b;
  }));
  left.onclick = () => scene.goTo(scene.district() - 1);
  right.onclick = () => scene.goTo(scene.district() + 1);
  scene.onDistrict = (i) => {
    const dd = DISTRICTS[i];
    label.textContent = dd.name;
    label.classList.remove('show');
    void label.offsetWidth;
    label.classList.add('show');
    [...dots.children].forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
    left.hidden = i === 0;
    right.hidden = i === DISTRICTS.length - 1;
    if (i > 0) left.setAttribute('aria-label', `Go left to the ${DISTRICTS[i - 1].name}`);
    if (i < DISTRICTS.length - 1) right.setAttribute('aria-label', `Go right to the ${DISTRICTS[i + 1].name}`);
    if (active) d.speak(`${dd.name}. ${dd.about}`);
  };
  document.getElementById('colony-greenhouse')!.addEventListener('click', () => d.openStation('greenhouse'));
  depotBtn.addEventListener('click', () => d.openStation('depot'));
  document.getElementById('colony-cantina')!.addEventListener('click', () => d.openStation('cantina'));
  const backBtn = document.getElementById('colony-back') as HTMLButtonElement;
  backBtn.addEventListener('click', () => warp(backBtn, 'Back to Orbit', 'i-hangar', scene.reduceMotion, leave));

  function refresh() {
    const g = d.game;
    const ready = g.rationReadyIn() === 0;
    scene.rationReady = ready;
    // the depot, or the Command Center at its stage; its forcefield shows faint while it is down
    if (!scene.building()) scene.setStage(g.s.cc.stage);
    scene.shield = g.shieldDown() ? 0.3 : 1;
    if (shuttleBtn.hidden === ready) shuttleBtn.hidden = !ready;
    // the villagers, and every owned pilot but the one away flying the ship
    scene.setResidents(residentIds(g));
    const put = (id: string, text: string) => {
      const el = document.getElementById(id) as HTMLElement;
      if (el.textContent !== text) el.textContent = text;
    };
    put('colony-credits', money(g.s.credits));
    put('colony-crystals', money(g.s.crystals));
    put('colony-income', `+${money(g.incomePerSecond())}/s`);
    const place = g.s.cc.stage ? 'Command Center: radar, raids, defence, orders and supplies' : 'Supply Depot: trading post and rewards';
    const depotText = ready ? `${place}. Ondra has a crystal ration ready` : `${place}. Next crystal ration in ${wait(g.rationReadyIn())}`;
    if (depotBtn.textContent !== depotText) depotBtn.textContent = depotText;
  }

  function enter() {
    active = true;
    screen.hidden = false;
    d.onEnter();
    refresh();
    scene.resize();
    d.sound.open();
    d.log('open-colony');
    d.speak(`You're home at the colony. Your fleet keeps mining while you're here.${d.game.rationReadyIn() === 0 ? ' Ondra has a crystal ration for you.' : ''}`);
    (screen.querySelector('h2') as HTMLElement).focus();
  }

  function leave() {
    if (!active) return;
    active = false;
    screen.hidden = true;
    d.onLeave();
    d.speak('Back in orbit.');
  }

  return {
    scene,
    setReduceMotion: (on: boolean) => (scene.reduceMotion = on),
    setEco: (on: boolean) => {
      if (scene.eco === on) return;
      scene.eco = on;
      if (active) scene.resize();
    },
    // the lag sweeper's load level and its sweep (see sweeper.ts)
    setLoad: (level: number) => {
      scene.setLoad(level);
    },
    sweep: () => scene.sweep(),
    enter,
    // The steps that paint the colony out of sight ahead of a visit, so going home doesn't
    // pause (run them with whenIdle). The screen is shown invisibly just to measure it.
    prewarm() {
      if (active) return [];
      screen.style.visibility = 'hidden';
      screen.hidden = false;
      try {
        refresh();
        return scene.paintSteps();
      } finally {
        screen.hidden = true;
        screen.style.visibility = '';
      }
    },
    leave,
    isActive: () => active,
    draw: (dt: number) => {
      scene.draw(dt);
      setListener(scene.listenX());
    },
    refresh,
    sayIncome: () => say(d.game.incomePerSecond()),
  };
}
