// The Colony screen. For now it holds Ondra, the quartermaster, who hands out an Eon Crystal
// ration on a real-time timer; the rest of the colony is built around her later.
import { COLONY } from './balance';
import { makePilotPortrait } from './art';
import type { Game } from './game';

export interface ColonyDeps {
  game: Game;
  speak: (text: string) => void;
  toast: (text: string) => void;
  sound: { claim: () => void; no: () => void };
  save: () => void;
  log: (k: string, data?: Record<string, unknown>) => void;
}

function wait(ms: number) {
  const m = Math.ceil(ms / 60000);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return { short: h ? `${h}h ${String(mm).padStart(2, '0')}m` : `${mm}m`, spoken: h ? `${h} hour${h === 1 ? '' : 's'} and ${mm} minute${mm === 1 ? '' : 's'}` : `${mm} minute${mm === 1 ? '' : 's'}` };
}

export function initColony(d: ColonyDeps) {
  const dlg = document.getElementById('colony') as HTMLDialogElement;
  const body = dlg.querySelector('.sheet-body') as HTMLElement;
  const portrait = makePilotPortrait('ondra', 104, Math.min(window.devicePixelRatio || 1, 2));
  portrait.setAttribute('aria-hidden', 'true');
  let timer = 0;

  function render() {
    const g = d.game;
    body.replaceChildren();
    const intro = document.createElement('p');
    intro.className = 'hint';
    intro.textContent = 'Your home station. Its people are still moving in; more of the colony opens soon.';
    body.append(intro);

    const card = document.createElement('section');
    card.className = 'npc';
    const face = document.createElement('div');
    face.className = 'npc-face';
    const pc = document.createElement('canvas');
    pc.width = portrait.width;
    pc.height = portrait.height;
    pc.getContext('2d')!.drawImage(portrait, 0, 0);
    pc.setAttribute('aria-hidden', 'true');
    face.append(pc);
    const text = document.createElement('div');
    text.className = 'npc-text';
    const name = document.createElement('h3');
    name.textContent = 'Ondra, quartermaster';
    const line = document.createElement('p');
    const left = g.rationReadyIn();
    line.textContent = left > 0
      ? '"Ration’s handed out for now. Come back when the next supply run docks."'
      : `"Supply run just docked. Here, your share: ${COLONY.rationCrystals} Eon Crystals. Spend them well, pilot."`;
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
      btn.setAttribute('aria-label', `Claim ${COLONY.rationCrystals} Eon Crystals from Ondra. She has more every ${COLONY.rationHours} hours.`);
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
      render();
      (body.querySelector('.npc button') as HTMLElement)?.focus();
    };
    const note = document.createElement('small');
    note.textContent = `A new ration every ${COLONY.rationHours} hours.`;
    text.append(name, line, btn, note);
    card.append(face, text);
    body.append(card);
  }

  dlg.querySelector('.sheet-close')!.addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => clearInterval(timer));

  return {
    open() {
      render();
      dlg.showModal();
      clearInterval(timer);
      // Refresh the countdown once a minute while the screen is open.
      timer = window.setInterval(() => {
        if (dlg.open) render();
      }, 60000);
    },
  };
}
