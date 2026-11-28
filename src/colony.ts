// The Colony: its own screen, away from the action. Switching to it hides the asteroid field
// entirely (the fleet keeps mining in the background); "Back to the Belt" returns.
import { COLONY } from './balance';
import { ColonyScene, DISTRICTS } from './colonyScene';
import { say, money } from './format';
import type { Game } from './game';

export interface ColonyDeps {
  game: Game;
  speak: (text: string) => void;
  toast: (text: string) => void;
  sound: { claim: () => void; no: () => void; open: () => void };
  save: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
  onEnter: () => void;
  onLeave: () => void;
}

function wait(ms: number) {
  const m = Math.ceil(ms / 60000);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return {
    short: h ? `${h}h ${String(mm).padStart(2, '0')}m` : `${mm}m`,
    spoken: h ? `${h} hour${h === 1 ? '' : 's'} and ${mm} minute${mm === 1 ? '' : 's'}` : `${mm} minute${mm === 1 ? '' : 's'}`,
  };
}

export function initColony(d: ColonyDeps) {
  const screen = document.getElementById('colony-screen') as HTMLElement;
  const canvas = screen.querySelector('canvas') as HTMLCanvasElement;
  const bubble = document.getElementById('ondra-bubble') as HTMLElement;
  const feed = document.getElementById('colony-feed') as HTMLElement;
  const ondraBtn = document.getElementById('colony-ondra') as HTMLButtonElement;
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

  function ondraLine(ready: boolean) {
    return ready
      ? `"Supply run just docked. Here, your share: ${COLONY.rationCrystals} Eon Crystals. Spend them well, pilot."`
      : '"Ration’s handed out for now. Come back when the next supply run docks."';
  }

  function renderBubble() {
    const g = d.game;
    const left = g.rationReadyIn();
    bubble.replaceChildren();
    const h = document.createElement('h3');
    h.textContent = 'Ondra, quartermaster';
    const p = document.createElement('p');
    p.textContent = ondraLine(left === 0);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mini' + (left > 0 ? '' : ' buy');
    if (left > 0) {
      const w = wait(left);
      btn.textContent = `Next ration in ${w.short}`;
      btn.setAttribute('aria-disabled', 'true');
      btn.setAttribute('aria-label', `Ondra's next crystal ration is ready in ${w.spoken}.`);
    } else {
      btn.innerHTML = `<svg aria-hidden="true"><use href="#i-crystal"/></svg>Claim ${COLONY.rationCrystals}`;
      btn.setAttribute('aria-label', `Claim ${COLONY.rationCrystals} Eon Crystals. She has more every ${COLONY.rationHours} hours.`);
    }
    btn.onclick = () => {
      if (!g.claimRation()) {
        d.sound.no();
        d.speak(`Not yet. The next ration is ready in ${wait(g.rationReadyIn()).spoken}.`);
        return;
      }
      d.sound.claim();
      d.log('ration', { crystals: COLONY.rationCrystals });
      d.save();
      d.speak(`Claimed ${COLONY.rationCrystals} Eon Crystals. The next ration is in ${COLONY.rationHours} hours.`);
      d.toast(`+${COLONY.rationCrystals} Eon Crystals!`);
      scene.onFeed(`Ondra handed you ${COLONY.rationCrystals} Eon Crystals.`);
      renderBubble();
      (bubble.querySelector('button.mini') as HTMLElement)?.focus();
    };
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'bubble-close';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close');
    close.onclick = () => {
      bubble.hidden = true;
      ondraBtn.focus();
    };
    const note = document.createElement('small');
    note.textContent = `A new ration every ${COLONY.rationHours} hours.`;
    bubble.append(close, h, p, btn, note);
  }

  function openOndra() {
    renderBubble();
    // Ondra lives in the Town Centre; bring the camera there first.
    if (scene.district() !== 1) scene.jumpTo(1);
    bubble.hidden = false;
    const at = scene.ondraScreen();
    const x = Math.max(12, Math.min(screen.clientWidth - bubble.offsetWidth - 12, at.x - bubble.offsetWidth / 2));
    bubble.style.left = `${x}px`;
    bubble.style.top = `${Math.max(70, at.y - 120 - bubble.offsetHeight)}px`;
    (bubble.querySelector('button.mini') as HTMLElement)?.focus();
  }

  // Taps in the scene (a drag pans instead).
  scene.onTap = (hit) => {
    if (hit === 'ondra') openOndra();
    else if (hit === 'greenhouse') {
      bubble.hidden = true;
      d.toast('The garden opens soon');
      d.speak('The greenhouse garden opens soon.');
    } else if (hit === 'docks') {
      bubble.hidden = true;
      d.toast('The docks open later');
      d.speak('The docks open later.');
    } else bubble.hidden = true;
  };
  scene.onPan = () => {
    if (!bubble.hidden) bubble.hidden = true;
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
  ondraBtn.addEventListener('click', openOndra);
  document.getElementById('colony-back')!.addEventListener('click', () => leave());

  function refresh() {
    const g = d.game;
    const ready = g.rationReadyIn() === 0;
    scene.rationReady = ready;
    scene.setResidents(g.s.owned.pilot);
    (document.getElementById('colony-credits') as HTMLElement).textContent = money(g.s.credits);
    (document.getElementById('colony-crystals') as HTMLElement).textContent = money(g.s.crystals);
    (document.getElementById('colony-income') as HTMLElement).textContent = `+${money(g.incomePerSecond())}/s`;
    ondraBtn.textContent = ready ? 'Ondra, quartermaster: a crystal ration is ready' : `Ondra, quartermaster: next ration in ${wait(g.rationReadyIn()).spoken}`;
    if (!bubble.hidden) {
      const btn = bubble.querySelector('button.mini') as HTMLElement | null;
      const showsReady = btn?.classList.contains('buy');
      if (showsReady !== ready) renderBubble();
    }
  }

  function enter() {
    active = true;
    screen.hidden = false;
    bubble.hidden = true;
    d.onEnter();
    scene.resize();
    refresh();
    d.sound.open();
    d.log('open-colony');
    d.speak(`You're home at the colony. Your fleet keeps mining while you're here.${d.game.rationReadyIn() === 0 ? ' Ondra has a crystal ration for you.' : ''}`);
    (screen.querySelector('h2') as HTMLElement).focus();
  }

  function leave() {
    if (!active) return;
    active = false;
    screen.hidden = true;
    bubble.hidden = true;
    d.onLeave();
    d.speak('Back to the Belt.');
  }

  return {
    setReduceMotion: (on: boolean) => (scene.reduceMotion = on),
    enter,
    leave,
    isActive: () => active,
    draw: (dt: number) => scene.draw(dt),
    refresh,
    sayIncome: () => say(d.game.incomePerSecond()),
  };
}
