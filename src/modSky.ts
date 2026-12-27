// The living skies of CONDITIONS, one scene each: behind the Radar's Modifier card (mountSky) and
// filling the battlefield of a raid (raidSky). Nothing in
// them is a recorded loop. Every rock, bolt, cloud, flare and meteor is made with its own random
// size, speed, colour and timing as it appears, and slow drifts add together waves whose lengths
// never line up, so a scene runs for ever without repeating.
// For the card, one canvas is kept for the whole game and handed to whichever card is on screen, so a redraw of
// the menu never restarts the scene. It only runs while its card is on the page.
const INK = '#1d1433';
type Ctx = CanvasRenderingContext2D;

// Frames a second, and in Eco Mode. The words' side is dimmed by `dim` at the left edge, fading
// out by `clear` of the way across. `warm` seconds are played unseen first, so a scene opens
// already busy.
const SKY = { fps: 40, ecoFps: 15, dim: 0.72, clear: 0.86, warm: 6 };

// Per scene: the ground's two colours, the card's edge, and how busy it is.
const FLARE = { ground: ['#2b0f24', '#5a1d1c'], edge: 'rgba(255,160,70,.75)', arcEvery: [0.25, 1.1], arcLife: [1.6, 4.2], burstEvery: [1.6, 5], emberEvery: [0.03, 0.2] };
const DEBRIS = { ground: ['#1c1d2b', '#38323c'], edge: 'rgba(200,180,158,.7)', rocks: 26, speed: [8, 36], size: [2, 14], dustEvery: [0.05, 0.3] };
const ION = { ground: ['#081634', '#123a6b'], edge: 'rgba(120,215,255,.8)', strikeEvery: [0.45, 2], again: 0.35, clouds: 11, arcEvery: [0.12, 0.8] };
const MIST = { ground: ['#1c1346', '#3a1c63'], edge: 'rgba(255,150,225,.65)', clouds: 10, motes: 11, pulseEvery: [7, 16] };
const METEOR = { ground: ['#0d1230', '#341733'], edge: 'rgba(255,130,100,.7)', every: [0.06, 0.5], shower: 0.1, showerSize: [4, 9], angle: [0.36, 0.7], speed: [45, 150], blow: 0.2 };

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const span = (r: number[]) => rnd(r[0], r[1]);
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
// more small ones than big ones
const mostlyLow = (r: number[]) => r[0] + Math.pow(Math.random(), 2.2) * (r[1] - r[0]);

// A slow wander between -1 and 1: three waves of unrelated lengths, each started at random.
function wander(pace: number) {
  const w = [1, 0.618, 0.367].map((k) => ({ f: pace * k * rnd(0.8, 1.25), p: rnd(0, TAU) }));
  return (t: number) => (Math.sin(t * w[0].f + w[0].p) + Math.sin(t * w[1].f + w[1].p) * 0.8 + Math.sin(t * w[2].f + w[2].p) * 0.6) / 2.4;
}
// Counts down to its next go, a fresh random wait each time.
function clock(every: number[]) {
  let left = rnd(0, every[1]);
  return (dt: number) => {
    left -= dt;
    if (left > 0) return false;
    left = span(every);
    return true;
  };
}

// How a scene is laid out: `many` times the card's rocks, stars and clouds; `field` for a battlefield.
interface Lay { many: number; field: boolean }
const CARD: Lay = { many: 1, field: false };
interface Scene { ground: string[]; edge: string; draw(g: Ctx, w: number, h: number, dt: number, t: number): void }

// A soft round glow, drawn once for each colour and stretched.
const glows = new Map<string, HTMLCanvasElement>();
function glow(g: Ctx, col: string, x: number, y: number, rx: number, ry: number, a: number) {
  let img = glows.get(col);
  if (!img) {
    img = document.createElement('canvas');
    img.width = img.height = 64;
    const c = img.getContext('2d')!;
    const r = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, `rgba(${col},1)`);
    r.addColorStop(0.4, `rgba(${col},.5)`);
    r.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = r;
    c.fillRect(0, 0, 64, 64);
    glows.set(col, img);
  }
  if (a <= 0) return;
  g.globalAlpha = Math.min(1, a);
  g.drawImage(img, x - rx, y - ry, rx * 2, ry * 2);
  g.globalAlpha = 1;
}

// Stars that drift, each twinkling at its own pace.
function starfield(n: number, drift: number) {
  const s = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), r: rnd(0.4, 1.2), far: rnd(0.3, 1), tw: wander(rnd(1, 3.4)) }));
  return (g: Ctx, w: number, h: number, dt: number, t: number) => {
    g.fillStyle = '#fff';
    for (const p of s) {
      p.x -= (drift * p.far * dt) / w;
      if (p.x < -0.01) Object.assign(p, { x: 1.01, y: Math.random(), r: rnd(0.4, 1.2) });
      g.globalAlpha = Math.max(0.06, 0.42 + p.tw(t) * 0.4);
      g.beginPath();
      g.arc(p.x * w, p.y * h, p.r, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  };
}

// Sparks: short-lived specks that slow and fall away.
interface Spark { x: number; y: number; vx: number; vy: number; t: number; life: number; r: number; col: string }
function sparks(pull = 0) {
  const list: Spark[] = [];
  return {
    add: (s: Omit<Spark, 't'>) => { if (list.length < 120) list.push({ ...s, t: 0 }); },
    draw(g: Ctx, dt: number) {
      let n = 0;
      for (const s of list) {
        s.t += dt;
        if (s.t >= s.life) continue;
        const k = s.t / s.life;
        s.vx *= 1 - dt * 0.8;
        s.vy = s.vy * (1 - dt * 0.8) + pull * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        g.globalAlpha = (1 - k) * 0.95;
        g.fillStyle = s.col;
        g.beginPath();
        g.arc(s.x, s.y, Math.max(0.2, s.r * (1 - k * 0.6)), 0, TAU);
        g.fill();
        list[n++] = s;
      }
      list.length = n;
      g.globalAlpha = 1;
    },
  };
}

// ---- Solar Flare: a boiling sun at the right edge. Loops of fire climb off it and fall back,
// and now and then it throws off a flare.
function flare(lay: Lay): Scene {
  const stars = starfield(20 * lay.many, lay.field ? 14 : 1.2);
  const fire = sparks();
  const breathe = wander(0.9), sway = wander(0.35), heat = wander(0.6);
  const cells = Array.from({ length: 30 }, () => ({ a: Math.PI + rnd(-1.3, 1.3), d: rnd(0.35, 1), r: rnd(0.1, 0.32), sp: rnd(-0.12, 0.12), lit: wander(rnd(0.7, 2.4)), col: pick(['255,246,190', '255,220,110', '190,44,12', '150,30,14']) }));
  const arcs: { a: number; wide: number; tall: number; lean: number; t: number; life: number; lw: number; col: string; wob: (t: number) => number }[] = [];
  const nextArc = clock(FLARE.arcEvery), nextBurst = clock(FLARE.burstEvery), nextEmber = clock(FLARE.emberEvery);
  let burst = 0;
  return {
    ground: FLARE.ground, edge: FLARE.edge,
    draw(g, w, h, dt, t) {
      stars(g, w, h, dt, t);
      // over a battlefield the sun hangs at the top, further off screen
      const R = h * ((lay.field ? 0.8 : 0.74) + breathe(t) * 0.02 + burst * 0.03);
      const x = w + R * (lay.field ? 0.02 : 0.24), y = h * (0.5 + sway(t) * 0.12);
      burst = Math.max(0, burst - dt * 0.9);
      glow(g, '255,130,40', x, y, R * (2.9 + heat(t) * 0.4 + burst), R * (2.3 + heat(t + 9) * 0.3 + burst), 0.6 + burst * 0.4);
      const facing = () => Math.PI + rnd(-0.95, 0.95);
      if (nextArc(dt) && arcs.length < 9) arcs.push({ a: facing(), wide: rnd(0.12, 0.42) * (lay.field ? 0.62 : 1), tall: rnd(0.22, 1.05) * (lay.field ? 0.42 : 1), lean: rnd(-0.3, 0.3), t: 0, life: span(FLARE.arcLife), lw: rnd(1.4, 4.2) * (lay.field ? 1.5 : 1), col: pick(['#ffb13b', '#ff7a2a', '#ffd76a', '#ff5a2a']), wob: wander(rnd(1.5, 4)) });
      if (nextBurst(dt)) {
        burst = rnd(0.5, 1);
        const a = facing();
        for (let i = Math.round(rnd(9, 24)); i > 0; i--) {
          const d = a + rnd(-0.28, 0.28), v = rnd(18, 95);
          fire.add({ x: x + Math.cos(d) * R, y: y + Math.sin(d) * R, vx: Math.cos(d) * v, vy: Math.sin(d) * v, life: rnd(0.7, 2.2), r: rnd(0.7, 2.3), col: pick(['#fff1b8', '#ffb13b', '#ff7a2a']) });
        }
      }
      if (nextEmber(dt)) {
        const d = facing(), v = rnd(6, 26);
        fire.add({ x: x + Math.cos(d) * R, y: y + Math.sin(d) * R, vx: Math.cos(d) * v, vy: Math.sin(d) * v + rnd(-6, 6), life: rnd(1, 3), r: rnd(0.5, 1.5), col: pick(['#ffd76a', '#ff9f43']) });
      }
      g.lineCap = 'round';
      let n = 0;
      for (const p of arcs) {
        p.t += dt;
        if (p.t >= p.life) continue;
        const k = Math.sin((p.t / p.life) * Math.PI);
        const tall = R * (1 + p.tall * k * (1 + p.wob(t) * 0.18)) * 1.12;
        const at = (a: number, r: number) => [x + Math.cos(a) * r, y + Math.sin(a) * r] as const;
        const [x0, y0] = at(p.a - p.wide, R * 0.96), [x1, y1] = at(p.a + p.wide, R * 0.96);
        const mid = p.a + p.lean * k + p.wob(t + 5) * 0.06;
        const [c0, d0] = at(mid - p.wide * 0.9, tall), [c1, d1] = at(mid + p.wide * 0.9, tall);
        for (const [lw, col, a] of [[p.lw + 5, p.col, 0.22], [p.lw, p.col, 0.95], [p.lw * 0.35, '#fff3c4', 0.9]] as [number, string, number][]) {
          g.globalAlpha = a * Math.min(1, k * 2.4);
          g.strokeStyle = col;
          g.lineWidth = lw;
          g.beginPath();
          g.moveTo(x0, y0);
          g.bezierCurveTo(c0, d0, c1, d1, x1, y1);
          g.stroke();
        }
        arcs[n++] = p;
      }
      arcs.length = n;
      g.globalAlpha = 1;
      fire.draw(g, dt);
      g.save();
      g.beginPath();
      g.arc(x, y, R, 0, TAU);
      g.fillStyle = '#f0781f';
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = INK;
      g.stroke();
      g.clip();
      glow(g, '255,225,120', x + R * 0.25, y, R * 1.05, R * 1.05, 0.95);
      for (const c of cells) {
        c.a += c.sp * dt;
        if (Math.abs(c.a - Math.PI) > 1.35) c.sp = -c.sp;
        glow(g, c.col, x + Math.cos(c.a) * R * c.d, y + Math.sin(c.a) * R * c.d, R * c.r, R * c.r * 0.8, 0.6 + c.lit(t) * 0.6);
      }
      if (burst > 0) glow(g, '255,250,220', x - R * 0.5, y, R, R, burst * 0.5);
      g.restore();
    },
  };
}

// ---- Debris Field: rocks tumbling by at different depths, knocking into each other, with dust.
function debris(lay: Lay): Scene {
  const stars = starfield(22 * lay.many, lay.field ? 12 : 2);
  const chips = sparks();
  const gust = wander(0.4);
  type Rock = { x: number; y: number; r: number; vx: number; vy: number; rot: number; spin: number; pts: number[]; col: string; dark: string; pits: number[][]; hit: number };
  const make = (anywhere: boolean, w = 366, h = 68): Rock => {
    const r = mostlyLow(DEBRIS.size) * (lay.field ? 1.15 : 1), near = (r - DEBRIS.size[0]) / (DEBRIS.size[1] - DEBRIS.size[0]);
    const [col, dark] = pick([['#8d7a6a', '#5d5048'], ['#a3917f', '#6d6055'], ['#7a6f6a', '#4e4746'], ['#96806a', '#604f42'], ['#8a8590', '#59555f']]);
    return {
      x: anywhere ? rnd(0, w * (lay.field ? 1.3 : 1)) : w + r + rnd(2, 40), y: rnd(-2, h + 2), r, rot: rnd(0, TAU), spin: rnd(-1.6, 1.6) / (0.6 + near),
      vx: -(DEBRIS.speed[0] + near * (DEBRIS.speed[1] - DEBRIS.speed[0])) * rnd(0.6, 1.35), vy: rnd(-3.2, 3.2),
      pts: Array.from({ length: Math.round(rnd(7, 11)) }, () => rnd(0.72, 1.12)), col, dark,
      pits: Array.from({ length: Math.round(rnd(1, 3)) }, () => [rnd(-0.45, 0.45), rnd(-0.45, 0.45), rnd(0.1, 0.24)]), hit: 0,
    };
  };
  const rocks = Array.from({ length: Math.round(DEBRIS.rocks * lay.many * (lay.field ? 0.7 : 1)) }, () => make(true));
  const nextDust = clock(DEBRIS.dustEvery);
  return {
    ground: DEBRIS.ground, edge: DEBRIS.edge,
    draw(g, w, h, dt, t) {
      stars(g, w, h, dt, t);
      glow(g, '190,160,130', w * (0.8 + gust(t) * 0.1), h * (0.5 + gust(t + 20) * 0.4), w * 0.3, h * 0.9, 0.2);
      if (nextDust(dt)) chips.add({ x: w + 2, y: rnd(0, h), vx: -rnd(14, 60), vy: rnd(-5, 5), life: rnd(2, 6), r: rnd(0.4, 1.1), col: '#c9b7a2' });
      const wind = 1 + gust(t) * 0.45;
      rocks.sort((a, b) => a.r - b.r);
      rocks.forEach((p, i) => {
        p.x += p.vx * wind * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        p.hit = Math.max(0, p.hit - dt);
        if (p.x < -p.r - 4 || p.y < -p.r - 14 || p.y > h + p.r + 14) rocks[i] = make(false, w, h);
      });
      // two rocks of a like size that meet bounce apart in a puff of chips
      for (let i = 0; i < rocks.length; i++) for (let j = i + 1; j < rocks.length; j++) {
        const a = rocks[i], b = rocks[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        if (a.r < 4 || b.r - a.r > 5 || a.hit || b.hit || d > (a.r + b.r) * 0.92 || a.x > w || b.x > w) continue;
        const push = rnd(3, 8);
        a.vy -= (dy / d) * push;
        b.vy += (dy / d) * push;
        a.vx = Math.min(-3, a.vx - (dx / d) * push);
        b.vx = Math.min(-3, b.vx + (dx / d) * push);
        a.spin = rnd(-2.6, 2.6);
        b.spin = rnd(-2.6, 2.6);
        a.hit = b.hit = 1.5;
        const mx = a.x + (dx / d) * a.r, my = a.y + (dy / d) * a.r;
        for (let n = Math.round(rnd(5, 12)); n > 0; n--) {
          const an = rnd(0, TAU), v = rnd(8, 45);
          chips.add({ x: mx, y: my, vx: Math.cos(an) * v - 8, vy: Math.sin(an) * v, life: rnd(0.5, 1.6), r: rnd(0.6, 1.7), col: pick(['#ffe0a8', '#c9b7a2', '#8d7a6a']) });
        }
      }
      for (const p of rocks) {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.beginPath();
        p.pts.forEach((k, i) => {
          const an = (i / p.pts.length) * TAU;
          if (i) g.lineTo(Math.cos(an) * p.r * k, Math.sin(an) * p.r * k);
          else g.moveTo(p.r * k, 0);
        });
        g.closePath();
        g.globalAlpha = 0.55 + 0.45 * Math.min(1, p.r / 7);
        g.fillStyle = p.col;
        g.fill();
        g.lineJoin = 'round';
        g.lineWidth = Math.min(2.2, 0.7 + p.r * 0.15);
        g.strokeStyle = INK;
        g.stroke();
        if (p.r > 3.5) {
          g.fillStyle = p.dark;
          for (const [px, py, pr] of p.pits) {
            g.beginPath();
            g.arc(px * p.r, py * p.r, pr * p.r, 0, TAU);
            g.fill();
          }
        }
        g.restore();
      }
      g.globalAlpha = 1;
      chips.draw(g, dt);
    },
  };
}

// ---- Ion Storm: charged clouds rolling past. Every strike takes a new jagged path with its own
// forks, some flicker twice, and small arcs jump between the clouds.
function ion(lay: Lay): Scene {
  const stars = starfield(12 * lay.many, 1.5);
  const bits = sparks(30);
  const swell = wander(0.5);
  const cloud = (x: number) => ({ x, y: rnd(-0.1, 1.1), rx: rnd(0.12, 0.3) * (lay.field ? 2.2 : 1), ry: rnd(0.3, 0.75) * (lay.field ? 0.2 : 1), sp: rnd(4, 15), col: pick(['60,120,200', '40,80,160', '90,170,235', '70,90,190']), a: rnd(0.35, 0.8), puff: wander(rnd(0.5, 1.6)) });
  const clouds = Array.from({ length: Math.round(ION.clouds * lay.many) }, () => cloud(Math.random() * 1.2));
  interface Bolt { paths: { p: number[][]; lw: number }[]; t: number; life: number; flick: number; x: number; y: number; big: boolean }
  const bolts: Bolt[] = [];
  const nextStrike = clock(ION.strikeEvery), nextArc = clock(ION.arcEvery);
  let echo = 0;
  // a jagged line from one point to another: each stretch is bent at its middle, over and over
  const jag = (x0: number, y0: number, x1: number, y1: number, bend: number): number[][] => {
    let p = [[x0, y0], [x1, y1]];
    for (let b = bend; b > 1.2; b *= 0.52) {
      const q = [p[0]];
      for (let i = 1; i < p.length; i++) {
        const [ax, ay] = p[i - 1], [bx, by] = p[i];
        const len = Math.hypot(bx - ax, by - ay) || 1, off = rnd(-b, b);
        q.push([(ax + bx) / 2 - ((by - ay) / len) * off, (ay + by) / 2 + ((bx - ax) / len) * off], p[i]);
      }
      p = q;
    }
    return p;
  };
  const strike = (w: number, h: number) => {
    const x0 = w * (lay.field ? pick([rnd(0.02, 0.3), rnd(0.7, 0.98)]) : rnd(0.5, 0.99)), x1 = x0 + rnd(-38, 26), down = Math.random() < 0.7 ? h + 4 : h * rnd(0.55, 0.9);
    const main = jag(x0, -3, x1, down, rnd(0.12, 0.25) * h * (lay.field ? 0.5 : 1));
    const paths = [{ p: main, lw: rnd(1.3, 2.5) }];
    for (let n = Math.floor(rnd(0, 4)); n > 0; n--) {
      const from = main[Math.floor(rnd(0.15, 0.8) * main.length)];
      paths.push({ p: jag(from[0], from[1], from[0] + rnd(-44, 44), from[1] + rnd(8, 34), rnd(3, 9)), lw: rnd(0.6, 1.2) });
    }
    bolts.push({ paths, t: 0, life: rnd(0.4, 0.85), flick: rnd(5, 9), x: x1, y: down, big: true });
    if (down < h) for (let i = Math.round(rnd(4, 10)); i > 0; i--) bits.add({ x: x1, y: down, vx: rnd(-45, 45), vy: rnd(-40, 14), life: rnd(0.3, 0.9), r: rnd(0.5, 1.4), col: pick(['#e8fbff', '#7fe3ff']) });
  };
  return {
    ground: ION.ground, edge: ION.edge,
    draw(g, w, h, dt, t) {
      stars(g, w, h, dt, t);
      const lit = bolts.reduce((a, b) => Math.max(a, b.big ? 1 - b.t / b.life : 0), 0);
      clouds.forEach((c, i) => {
        c.x -= (c.sp * (1 + swell(t) * 0.5) * dt) / w;
        if (c.x < -c.rx) clouds[i] = cloud(1 + rnd(0.3, 0.5));
        glow(g, c.col, c.x * w, (c.y + c.puff(t) * 0.1) * h, c.rx * w * (1 + c.puff(t + 7) * 0.16), c.ry * h, c.a * (1 + lit * 0.5));
      });
      if (nextStrike(dt)) {
        strike(w, h);
        if (Math.random() < ION.again) echo = rnd(0.35, 0.42);
      }
      if (echo > 0 && (echo -= dt) <= 0) strike(w, h);
      if (nextArc(dt)) {
        const x = w * rnd(0.45, 0.98), y = h * rnd(0.1, 0.9), a = rnd(0, TAU), l = rnd(9, 26);
        bolts.push({ paths: [{ p: jag(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, rnd(2.5, 6)), lw: rnd(0.6, 1.1) }], t: 0, life: rnd(0.1, 0.28), flick: rnd(16, 34), x, y, big: false });
      }
      g.lineCap = g.lineJoin = 'round';
      let n = 0;
      for (const b of bolts) {
        b.t += dt;
        if (b.t >= b.life) continue;
        const k = 1 - b.t / b.life;
        const on = k * (0.72 + 0.28 * Math.sin(b.t * b.flick * 3));
        if (b.big) glow(g, '110,205,255', b.x, h * 0.4, 72, h * 1.1, k * 0.5);
        for (const { p, lw } of b.paths) for (const [wd, col, a] of [[lw + 4.5, '#59c8ff', 0.32], [lw, '#f1fcff', 1]] as [number, string, number][]) {
          g.globalAlpha = Math.max(0, on * a);
          g.strokeStyle = col;
          g.lineWidth = wd;
          g.beginPath();
          p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.stroke();
        }
        bolts[n++] = b;
      }
      bolts.length = n;
      g.globalAlpha = 1;
      bits.draw(g, dt);
    },
  };
}

// ---- Nebula Mist, the calm one: clouds of gas slowly folding through each other as they drift and change
// colour, a few glittering motes, and once in a while a soft green pulse of healing light.
function mist(lay: Lay): Scene {
  const stars = starfield(26 * lay.many, lay.field ? 5 : 0.5);
  const hues = ['255,122,208', '95,208,255', '176,107,255', '255,150,190', '110,140,255', '120,255,205'];
  const cloud = (x: number) => ({ x, y: rnd(0, 1), rx: rnd(0.1, 0.27), ry: rnd(0.3, 0.8), sp: rnd(-2.6, 1.2), a: rnd(0.22, 0.5), col: pick(hues), next: pick(hues), mix: Math.random(), turn: rnd(0.02, 0.06), dx: wander(rnd(0.07, 0.2)), dy: wander(rnd(0.09, 0.26)), puff: wander(rnd(0.14, 0.4)) });
  const clouds = Array.from({ length: Math.round(MIST.clouds * Math.sqrt(lay.many)) }, () => cloud(rnd(lay.field ? 0 : 0.15, 1.1)));
  const mote = () => ({ x: rnd(0.2, 1), y: rnd(0, 1), vx: rnd(-2, 2), vy: rnd(-2, 0.4), t: 0, life: rnd(3.5, 8), r: rnd(0.8, 2.6), col: pick(['#fff', '#ffd1f0', '#c9f3ff', '#c8ffe6']) });
  const motes = Array.from({ length: Math.round(MIST.motes * lay.many) }, () => ({ ...mote(), t: rnd(0, 3) }));
  const pulses: { x: number; y: number; t: number; life: number; r: number }[] = [];
  const nextPulse = clock(MIST.pulseEvery);
  return {
    ground: MIST.ground, edge: MIST.edge,
    draw(g, w, h, dt, t) {
      stars(g, w, h, dt, t);
      clouds.forEach((c, i) => {
        c.x += (c.sp * dt) / w;
        c.mix += c.turn * dt;
        if (c.mix >= 1) Object.assign(c, { col: c.next, next: pick(hues), mix: 0, turn: rnd(0.02, 0.06) });
        if (c.x < -c.rx) clouds[i] = cloud(1 + rnd(0.25, 0.4));
        else if (c.x > 1.4) clouds[i] = { ...cloud(1.3), sp: rnd(-2.6, -1) };
        const x = (c.x + c.dx(t) * 0.09) * w, y = (c.y + c.dy(t) * 0.35) * h;
        const rx = c.rx * w * (1 + c.puff(t) * 0.25), ry = c.ry * h * (1 + c.puff(t + 11) * 0.25);
        glow(g, c.col, x, y, rx, ry, c.a * (1 - c.mix));
        glow(g, c.next, x, y, rx, ry, c.a * c.mix);
      });
      if (nextPulse(dt)) pulses.push({ x: w * rnd(0.5, 0.98), y: h * rnd(0.1, 0.9), t: 0, life: rnd(3, 5), r: rnd(26, 64) });
      let n = 0;
      for (const p of pulses) {
        p.t += dt;
        if (p.t >= p.life) continue;
        const k = p.t / p.life;
        glow(g, '126,255,190', p.x, p.y, p.r * (0.4 + k), p.r * (0.4 + k), Math.sin(k * Math.PI) * 0.4);
        g.globalAlpha = Math.sin(k * Math.PI) * 0.4;
        g.strokeStyle = '#bfffe0';
        g.lineWidth = 1.4;
        g.beginPath();
        g.arc(p.x, p.y, p.r * k, 0, TAU);
        g.stroke();
        pulses[n++] = p;
      }
      pulses.length = n;
      // four-pointed glints that swell and fade
      motes.forEach((m, i) => {
        m.t += dt;
        if (m.t >= m.life) {
          motes[i] = mote();
          return;
        }
        m.x += (m.vx * dt) / w;
        m.y += (m.vy * dt) / h;
        const k = Math.sin((m.t / m.life) * Math.PI), r = m.r * k, x = m.x * w, y = m.y * h;
        g.globalAlpha = k * 0.95;
        g.fillStyle = m.col;
        g.beginPath();
        g.moveTo(x, y - r * 1.6);
        g.quadraticCurveTo(x, y, x + r * 1.6, y);
        g.quadraticCurveTo(x, y, x, y + r * 1.6);
        g.quadraticCurveTo(x, y, x - r * 1.6, y);
        g.quadraticCurveTo(x, y, x, y - r * 1.6);
        g.fill();
      });
      g.globalAlpha = 1;
    },
  };
}

// ---- Meteor Shower: meteors streak down from the top right, near ones big and quick, far ones
// thin and slow, shedding embers. Some burst before they are across, and showers come in clumps.
function meteors(lay: Lay): Scene {
  const stars = starfield(28 * lay.many, lay.field ? 14 : 1.4);
  const embers = sparks(12);
  const lean = wander(0.12), haze = wander(0.4);
  interface Met { x: number; y: number; vx: number; vy: number; r: number; tail: number; col: string; hot: string; near: number; blow: number; t: number; shed: number }
  const list: Met[] = [];
  const pops: { x: number; y: number; t: number; r: number }[] = [];
  const next = clock(METEOR.every);
  let clump = 0;
  const launch = (w: number, h: number) => {
    const near = Math.pow(Math.random(), 1.35);
    const a = rnd(METEOR.angle[0], METEOR.angle[1]) + lean(performance.now() / 1000) * 0.12;
    const v = (METEOR.speed[0] + near * (METEOR.speed[1] - METEOR.speed[0])) * rnd(0.75, 1.25);
    const top = Math.random() < 0.72;
    const [col, hot] = pick([['255,122,58', '#fff1c9'], ['255,90,74', '#ffd9b0'], ['255,170,70', '#fffbe0'], ['255,110,140', '#ffe3ea'], ['140,200,255', '#f1fbff']]);
    list.push({ x: top ? rnd(w * 0.4, w * 1.25) : w + 8, y: top ? -8 : rnd(-6, h * 0.6), vx: -Math.cos(a) * v, vy: Math.sin(a) * v, r: 0.8 + near * rnd(1.8, 3.9), tail: rnd(0.22, 0.55) * (0.7 + near * 0.6), col, hot, near, blow: Math.random() < METEOR.blow ? rnd(0.12, 0.55) : 99, t: 0, shed: rnd(0, 0.1) });
  };
  return {
    ground: METEOR.ground, edge: METEOR.edge,
    draw(g, w, h, dt, t) {
      stars(g, w, h, dt, t);
      glow(g, '255,100,80', w * (0.95 + haze(t) * 0.06), -h * 0.1, w * 0.4, h * 1.2, 0.3 + haze(t + 4) * 0.12);
      if (next(dt)) {
        launch(w, h);
        if (Math.random() < METEOR.shower) clump = Math.round(span(METEOR.showerSize));
      }
      if (clump > 0 && Math.random() < dt * 9) {
        clump--;
        launch(w, h);
      }
      list.sort((a, b) => a.near - b.near);
      g.lineCap = 'round';
      let n = 0;
      for (const m of list) {
        m.t += dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const tx = m.x - m.vx * m.tail, ty = m.y - m.vy * m.tail;
        if (m.t >= m.blow && m.y > 0 && m.x < w) {
          pops.push({ x: m.x, y: m.y, t: 0, r: m.r * rnd(3, 6) });
          for (let i = Math.round(rnd(6, 15)); i > 0; i--) {
            const a = rnd(0, TAU), v = rnd(8, 60);
            embers.add({ x: m.x, y: m.y, vx: Math.cos(a) * v + m.vx * 0.3, vy: Math.sin(a) * v + m.vy * 0.3, life: rnd(0.3, 1.1), r: rnd(0.5, 1.6), col: pick([m.hot, `rgb(${m.col})`]) });
          }
          continue;
        }
        if (ty > h + 6 || tx < -6) continue;
        const trail = g.createLinearGradient(m.x, m.y, tx, ty);
        trail.addColorStop(0, `rgba(${m.col},${0.55 + m.near * 0.4})`);
        trail.addColorStop(0.35, `rgba(${m.col},${0.25 + m.near * 0.25})`);
        trail.addColorStop(1, `rgba(${m.col},0)`);
        g.strokeStyle = trail;
        g.lineWidth = m.r * 1.9;
        g.beginPath();
        g.moveTo(m.x, m.y);
        g.lineTo(tx, ty);
        g.stroke();
        glow(g, m.col, m.x, m.y, m.r * 4, m.r * 4, 0.35 + m.near * 0.4);
        g.fillStyle = m.hot;
        g.beginPath();
        g.arc(m.x, m.y, m.r, 0, TAU);
        g.fill();
        if (m.near > 0.25 && (m.shed -= dt) <= 0) {
          m.shed = rnd(0.02, 0.12);
          embers.add({ x: m.x, y: m.y, vx: m.vx * rnd(0.1, 0.4), vy: m.vy * rnd(0, 0.4) + rnd(-8, 8), life: rnd(0.3, 1), r: rnd(0.4, 1.2), col: `rgb(${m.col})` });
        }
        list[n++] = m;
      }
      list.length = n;
      n = 0;
      for (const p of pops) {
        p.t += dt;
        const k = p.t / 0.35;
        if (k >= 1) continue;
        glow(g, '255,235,190', p.x, p.y, p.r * (1 + k), p.r * (1 + k), 1 - k);
        pops[n++] = p;
      }
      pops.length = n;
      embers.draw(g, dt);
    },
  };
}

const SCENES: Record<string, (lay: Lay) => Scene> = { flare, debris, ion, mist, meteors };

// A raid's battlefield sky. The scene is drawn `zoom` times the card's size onto a picture of its
// own at `res` pixels a point and `fps` frames a second (`slowFps` when the phone is struggling or
// in Eco Mode), then laid under the fight. All but Ion Storm are turned on their side, so what
// drifts left on the card streams down past the fleets. `veil` of the ground colour is laid over
// it so ships and shots stand out.
const FIELD = { zoom: 2.1, res: 1.25, fps: 30, slowFps: 15, veil: 0.34, many: 2.4, bleed: 14 };
export interface RaidSky { draw(to: Ctx, w: number, h: number, dt: number, still: boolean, slow: boolean): void; free(): void }
export function raidSky(id: string): RaidSky | null {
  const make = SCENES[id];
  if (!make) return null;
  const s = make({ many: FIELD.many, field: true });
  const pic = document.createElement('canvas');
  const g = pic.getContext('2d')!;
  const upright = id === 'ion';
  let wait = 0, owed = 0, t = Math.random() * 1000, done = false;
  const paint = (w: number, h: number, dt: number) => {
    const k = FIELD.res * FIELD.zoom;
    const long = h / FIELD.zoom, wide = w / FIELD.zoom;
    if (upright) g.setTransform(k, 0, 0, k, 0, 0);
    else g.setTransform(0, -k, k, 0, 0, h * FIELD.res);
    const sw = upright ? wide : long, sh = upright ? long : wide;
    const base = g.createLinearGradient(0, 0, upright ? 0 : sw, upright ? sh : 0);
    base.addColorStop(0, s.ground[0]);
    base.addColorStop(1, s.ground[1]);
    g.globalAlpha = 1;
    g.fillStyle = base;
    g.fillRect(0, 0, sw, sh);
    t += dt;
    s.draw(g, sw, sh, dt, t);
    g.globalAlpha = FIELD.veil;
    g.fillStyle = s.ground[0];
    g.fillRect(0, 0, sw, sh);
    g.globalAlpha = 1;
  };
  return {
    draw(to, w, h, dt, still, slow) {
      const pw = Math.round(w * FIELD.res), ph = Math.round(h * FIELD.res);
      const sized = pic.width === pw && pic.height === ph;
      if (!sized) {
        pic.width = pw;
        pic.height = ph;
      }
      if (!done) {
        done = true;
        for (let i = 0; i < SKY.warm * 5; i++) paint(w, h, 0.2);
      }
      owed += dt;
      wait -= dt;
      if (!sized || (!still && wait <= 0)) {
        paint(w, h, still ? 0 : Math.min(0.1, owed));
        owed = 0;
        wait = 1 / (slow ? FIELD.slowFps : FIELD.fps) - 0.004;
      }
      // a little past the edges, so a shaking screen never shows a gap
      const b = FIELD.bleed;
      to.drawImage(pic, -b, -b, w + b * 2, h + b * 2);
    },
    free() {
      pic.width = pic.height = 0;
    },
  };
}

// Puts condition `id`'s sky behind `card`. `still` shows one frame of it and stops there.
let cv: HTMLCanvasElement | null = null;
let scene: Scene | null = null;
let showing = '';
let raf = 0;
let clockT = 0;
export function mountSky(card: HTMLElement, id: string, still: boolean, eco: () => boolean) {
  const make = SCENES[id];
  if (!make) return;
  if (!cv) {
    cv = document.createElement('canvas');
    cv.className = 'cc-sky';
    cv.setAttribute('aria-hidden', 'true');
  }
  const c = cv;
  const g = c.getContext('2d')!;
  const fresh = showing !== id;
  if (fresh) {
    scene = make(CARD);
    showing = id;
    clockT = Math.random() * 1000;
  }
  const s = scene!;
  card.style.setProperty('--sky-ground', `linear-gradient(100deg, ${s.ground[0]}, ${s.ground[1]})`);
  card.style.setProperty('--sky-edge', s.edge);
  card.prepend(c);
  cancelAnimationFrame(raf);
  let W = 0, H = 0;
  const paint = (dt: number) => {
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (W !== w || H !== h) {
      W = w;
      H = h;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const base = g.createLinearGradient(0, 0, w, 0);
    base.addColorStop(0, s.ground[0]);
    base.addColorStop(1, s.ground[1]);
    g.globalAlpha = 1;
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    clockT += dt;
    s.draw(g, w, h, dt, clockT);
    // the words' side is dimmed so they stay easy to read
    const dim = g.createLinearGradient(0, 0, w * SKY.clear, 0);
    dim.addColorStop(0, s.ground[0]);
    dim.addColorStop(1, `${s.ground[0]}00`);
    g.globalAlpha = SKY.dim;
    g.fillStyle = dim;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  };
  let last = 0;
  let warmed = !fresh;
  const frame = (now: number) => {
    // the card has left the page: stop until the next one
    if (!c.isConnected || c.parentElement !== card) return;
    if (!warmed && c.clientWidth) {
      warmed = true;
      for (let i = 0; i < SKY.warm * 10; i++) paint(0.1);
    }
    if (still) {
      if (c.clientWidth) paint(0);
      else raf = requestAnimationFrame(frame);
      return;
    }
    raf = requestAnimationFrame(frame);
    if (now - last < 1000 / (eco() ? SKY.ecoFps : SKY.fps) - 4) return;
    const dt = Math.min(0.1, last ? (now - last) / 1000 : 0);
    last = now;
    if (card.offsetParent !== null) paint(dt);
  };
  raf = requestAnimationFrame(frame);
}
