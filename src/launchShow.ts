// The opening show on the launch screen (#launch in index.html): the player's ship rises from the
// bottom on full thrust, hovers in the middle while the title pops in above it, then blasts off
// the top as the title's two words part to let it through, and the purple fades into the game.
// The flight and the title move with CSS transforms, so they stay smooth while the game warms up
// behind; only the engine flames are drawn frame by frame. Every time below counts from the
// show's first painted frame, not from when the script ran, so a slow start never eats into it.
import { FLAME, makeShip } from './art';
import { SHIP_SKINS } from './balance';
import { freeCanvas } from './sprites';

// Timings in milliseconds: `rise` from the bottom to the middle, the title popping in `titleAt`
// after the start, then on leaving: the words parting `partAt` in, over `part`, the ship waiting
// `wait` more once they're clear, then `blast` off the top, and the purple fading over `fade`
// once the ship is gone. `hold` is when the leaving starts (the game warms up until then). SHIP_SCALE sizes the ship against its size in play.
const SHOW = { rise: 1000, titleAt: 900, hold: 2300, blast: 750, partAt: 0, part: 420, wait: 500, fade: 450 };
// The clock starts once the phone is drawing smoothly: `frames` frames in a row no more than
// `gapMs` apart, or after `maxWaitMs` whatever happens. Until then only the purple shows.
const SETTLE = { frames: 3, gapMs: 60, maxWaitMs: 1500 };
const SHIP_SCALE = 1.15;
// Exhaust smoke: puffs a second from each engine at full burn (fewer while hovering, a third as
// many with reduced motion), how long each lasts (seconds), its radius growing from `r0` to `r1`
// (px), and how fast it drifts down out of the engine (px a second).
const SMOKE = { perSecond: 26, life: [1.1, 1.8] as [number, number], r0: 5, r1: 30, fall: [40, 110] as [number, number] };
interface Puff { x: number; y: number; vx: number; vy: number; age: number; life: number; r1: number }

export interface LaunchShow {
  // resolves on the first painted frame with the time (performance.now) the ship will leave
  ready: Promise<number>;
  leave(): Promise<void>;
}

export function startLaunchShow(root: HTMLElement, skin: string, pilot: string, calm: boolean): LaunchShow {
  let start = 0;
  let shown!: (leaveAt: number) => void;
  const ready = new Promise<number>((r) => (shown = r));
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const sh = makeShip(skin, pilot, SHIP_SCALE, dpr, false, false);
  const [outer, core] = SHIP_SKINS.find((k) => k.id === skin)?.rarity === 'legendary' ? FLAME.blue : FLAME.warm;
  // the canvas holds the ship and room below it for the flames
  const flameRoom = 90 * SHIP_SCALE;
  const W = sh.w, H = sh.h + flameRoom;
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  cv.className = 'launch-ship';
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  const flight = document.createElement('div');
  flight.className = 'launch-flight';
  flight.append(cv);
  root.append(flight);
  // the smoke hangs in the air behind the ship, so it has its own canvas that doesn't move
  const sm = document.createElement('canvas');
  sm.className = 'launch-smoke';
  root.prepend(sm);
  const sg = sm.getContext('2d')!;
  const fit = () => {
    sm.width = Math.round(root.clientWidth * dpr);
    sm.height = Math.round(root.clientHeight * dpr);
  };
  fit();
  const puffs: Puff[] = [];
  let due = 0;
  let last = 0;
  const words = [...root.querySelectorAll<HTMLElement>('.launch-title span')];
  const g = cv.getContext('2d')!;

  // full burn while flying, a steady hover in between
  let burn = 1.25;
  let leaving = false;
  let raf = 0;
  const smoke = (dt: number) => {
    if (sm.width !== Math.round(root.clientWidth * dpr)) fit();
    // where the engines are on screen right now, wherever the flight has carried the ship
    const box = cv.getBoundingClientRect();
    const ox = box.left + W / 2, oy = box.top + sh.h * 0.55;
    due += dt * SMOKE.perSecond * (burn / 1.25) * (calm ? 0.35 : 1);
    while (due >= 1) {
      due -= 1;
      for (const [ex, ey] of sh.engines) {
        if (calm && ex !== 0) continue;
        const life = SMOKE.life[0] + Math.random() * (SMOKE.life[1] - SMOKE.life[0]);
        puffs.push({
          x: ox + ex + (Math.random() - 0.5) * 6, y: oy + ey + 30 * SHIP_SCALE * burn,
          vx: (Math.random() - 0.5) * 50 + ex * 0.8, vy: SMOKE.fall[0] + Math.random() * (SMOKE.fall[1] - SMOKE.fall[0]),
          age: 0, life, r1: SMOKE.r1 * (0.7 + Math.random() * 0.6),
        });
      }
    }
    sg.setTransform(dpr, 0, 0, dpr, 0, 0);
    sg.clearRect(0, 0, sm.width, sm.height);
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        puffs.splice(i, 1);
        continue;
      }
      const k = p.age / p.life;
      // it slows as it spreads, and billows out
      p.x += p.vx * dt * (1 - k);
      p.y += p.vy * dt * (1 - k);
      const r = SMOKE.r0 + (p.r1 - SMOKE.r0) * Math.sqrt(k);
      const a = 0.5 * (1 - k) * Math.min(1, p.age * 8);
      sg.fillStyle = `rgba(214,204,246,${a.toFixed(3)})`;
      sg.beginPath();
      sg.arc(p.x, p.y, r, 0, Math.PI * 2);
      sg.fill();
      sg.fillStyle = `rgba(255,255,255,${(a * 0.55).toFixed(3)})`;
      sg.beginPath();
      sg.arc(p.x - r * 0.25, p.y - r * 0.3, r * 0.55, 0, Math.PI * 2);
      sg.fill();
    }
  };
  let firstFrame = 0;
  let smooth = 0;
  const draw = (now: number) => {
    if (!start) {
      if (!firstFrame) firstFrame = now;
      smooth = last && now - last <= SETTLE.gapMs ? smooth + 1 : 0;
      last = now;
      if (smooth < SETTLE.frames && now - firstFrame < SETTLE.maxWaitMs) {
        raf = requestAnimationFrame(draw);
        return;
      }
      start = last = now;
      begin();
      shown(start + SHOW.hold);
    }
    const t = (now - start) / 1000;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!leaving) burn = now - start < SHOW.rise ? 1.25 : 0.95;
    smoke(dt);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.translate(W / 2, sh.h * 0.55);
    for (const [ex, ey] of sh.engines) {
      const big = ex === 0 ? 1 : 0.8;
      const flick = calm ? Math.sin(t * 9 + ex) * 2 : Math.sin(t * 30 + ex) * 5 + Math.random() * 5;
      const fl = (22 + flick) * SHIP_SCALE * big * burn;
      for (const [wdt, len, col] of [[7, 2.2, '#1d1433'], [5, 1.9, outer], [2.5, 1.1, core]] as [number, number, string][]) {
        g.beginPath();
        g.moveTo(ex - wdt * SHIP_SCALE * big, ey);
        g.quadraticCurveTo(ex, ey + fl * len, ex + wdt * SHIP_SCALE * big, ey);
        g.closePath();
        g.fillStyle = col;
        g.fill();
      }
    }
    g.drawImage(sh.canvas, -sh.w / 2, -sh.h * 0.55, sh.w, sh.h);
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  const below = `calc(50vh + ${H}px)`;
  // when the rise really ended on screen: a phone busy starting up can hold it back
  let risen: Promise<number> = Promise.resolve(0);
  // the ship starts out of sight until the first frame starts the clock
  if (!calm) flight.style.transform = `translateY(${below})`;
  const begin = () => {
  if (calm) {
    flight.style.transform = 'none';
    flight.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, fill: 'forwards' });
  } else {
    const rise = flight.animate([{ transform: `translateY(${below})` }, { transform: 'translateY(0)' }], { duration: SHOW.rise, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'forwards' });
    risen = rise.finished.then(() => performance.now());
    // a gentle bob while it hovers
    cv.animate([{ transform: 'translateY(-4px)' }, { transform: 'translateY(4px)' }], { duration: 1200, delay: SHOW.rise, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  }
  words.forEach((w, i) => {
    const frames = calm ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(0.5)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.65 }, { opacity: 1, transform: 'scale(1)' }];
    w.animate(frames, { duration: 450, delay: SHOW.titleAt + i * 110, easing: 'ease-out', fill: 'forwards' });
  });
  };

  return {
    ready,
    leave() {
      // the ship always hovers its full time after the rise, however late the rise ran
      return ready.then((leaveAt) => risen.then((up) => Math.max(leaveAt, up + SHOW.hold - SHOW.rise))).then((leaveAt) => new Promise<void>((done) => {
        setTimeout(() => {
          leaving = true;
          let gone: Animation;
          if (calm) {
            burn = 1.5;
            gone = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, fill: 'forwards' });
          } else {
            const up = `calc(-50vh - ${H}px)`;
            // the ship keeps hovering until the words are clear, then throttles up and goes
            const lift = SHOW.partAt + SHOW.part + SHOW.wait;
            setTimeout(() => (burn = 1.5), lift);
            flight.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${up})` }], { duration: SHOW.blast, delay: lift, easing: 'cubic-bezier(0.55, 0, 0.85, 0.35)', fill: 'forwards' });
            // the words slide apart, out of the ship's way
            words.forEach((w, i) => {
              const side = i === 0 ? -1 : 1;
              w.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${side * 75}vw) rotate(${side * 8}deg)` }], { duration: SHOW.part, delay: SHOW.partAt, easing: 'cubic-bezier(0.4, 0, 0.8, 0.6)', fill: 'forwards' });
            });
            gone = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SHOW.fade, delay: lift + SHOW.blast, fill: 'forwards' });
          }
          gone.finished.then(() => {
            cancelAnimationFrame(raf);
            // the show is over: hand its pictures' memory back straight away
            freeCanvas(cv);
            freeCanvas(sm);
            freeCanvas(sh.canvas);
            done();
          });
        }, Math.max(0, leaveAt - performance.now()));
      }));
    },
  };
}
