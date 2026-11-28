import { BALANCE } from './balance';
import { fmt } from './format';
import type { Game } from './game';
import {
  ASTEROID_PALETTES, AsteroidSprite, INK, RUSTBUCKET, ShipSprite, blob, makeAsteroid, makeCloud, makePlanet, makeShip, makeSky, sparkle,
} from './sprites';

interface Twinkle { x: number; y: number; s: number; p: number }
interface Bolt { x: number; y: number; ox: number; oy: number; tx: number; ty: number; t: number; dur: number; tap: boolean; damage: number }
interface Star { x: number; y: number; size: number; speed: number; alpha: number }
interface Cloud { img: HTMLCanvasElement; x: number; y: number; size: number; speed: number }
interface Planet { img: HTMLCanvasElement; x: number; y: number; size: number; speed: number; spin: number }
interface Streak { x: number; y: number; len: number; speed: number; life: number }
interface Chip { x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number; max: number; color: string; size: number }
interface Puff { x: number; y: number; r: number; vr: number; life: number; max: number; color: string }
interface Burst { x: number; y: number; life: number; size: number; color: string }
interface Floater { x: number; y: number; vy: number; text: string; life: number; kind: 'dmg' | 'tap' | 'cash' | 'boss' }
interface Shard { a0: number; a1: number; x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number }
interface Drifter { sprite: AsteroidSprite; x: number; y: number; vx: number; vy: number; rot: number; vr: number; scale: number }

const BOSS_SCALE = 1.2;

export interface PlayArea { top: number; bottom: number }

export class Renderer {
  private c: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private sky: HTMLCanvasElement | null = null;
  private stars: Star[] = [];
  private clouds: Cloud[] = [];
  private planets: Planet[] = [];
  private streaks: Streak[] = [];
  private planetIn = 20;
  private planetStyle = 0;
  // Where the current asteroid is drawn this frame.
  private ax = 0;
  private ay = 0;
  private ar = 0;
  private swayPhase = Math.random() * 10;
  private shipX = -1;
  private shipY = -1;
  private aimX = -1;
  private aimY = -1;
  private aim = 0;
  private dragFrom: { x: number; y: number; sx: number; sy: number } | null = null;
  private twinkles: Twinkle[] = [];
  private bolts: Bolt[] = [];
  private chips: Chip[] = [];
  private puffs: Puff[] = [];
  private bursts: Burst[] = [];
  private floaters: Floater[] = [];
  private shards: Shard[] = [];
  private drifters: Drifter[] = [];
  private shardSprite: AsteroidSprite | null = null;
  private sprite: AsteroidSprite | null = null;
  private spriteKey = '';
  private ship: ShipSprite | null = null;
  private shake = 0;
  private hitFlash = 0;
  private wobble = 0;
  private recoil = 0;
  private time = 0;
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private canvas: HTMLCanvasElement, private game: Game, private area: () => PlayArea) {
    this.c = canvas.getContext('2d')!;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  private resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.sky = makeSky(this.w, this.h, this.dpr);
    this.stars = [];
    const layers: [number, number, number, number][] = [[70, 14, 0.8, 0.35], [45, 38, 1.4, 0.6], [18, 90, 2.1, 0.9]];
    for (const [n, speed, size, alpha] of layers) {
      for (let i = 0; i < n; i++) this.stars.push({ x: Math.random() * this.w, y: Math.random() * this.h, size: size * (0.7 + Math.random() * 0.6), speed: speed * (0.8 + Math.random() * 0.4), alpha });
    }
    const cloudColors = ['rgba(255,120,200,0.2)', 'rgba(120,220,255,0.18)', 'rgba(160,120,255,0.2)', 'rgba(255,190,120,0.15)'];
    this.clouds = cloudColors.map((col, i) => {
      const size = this.w * (0.9 + Math.random() * 0.5);
      return { img: makeCloud(size, col, this.dpr), x: Math.random() * this.w - size / 2, y: (i / cloudColors.length) * (this.h + size) - size, size, speed: 6 + Math.random() * 6 };
    });
    this.planets = [];
    this.addPlanet(this.h * 0.45);
    if (this.shipX < 0) {
      this.shipX = this.w / 2;
      this.shipY = this.homeY();
    }
    this.aimX = this.shipX;
    this.aimY = this.shipY;
    this.clampShip();
    this.ship = makeShip(RUSTBUCKET, this.shipScale(), this.dpr);
    this.sprite = null;
    this.spriteKey = '';
    this.twinkles = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random() * 0.8, s: 1.5 + Math.random() * 2.5, p: Math.random() * 6 }));
    this.drifters = [];
    for (let i = 0; i < 4; i++) this.addDrifter(true);
  }

  private shipScale() {
    return Math.max(0.55, Math.min(0.85, this.w / 520));
  }

  private homeY() {
    return this.area().bottom - 70 * this.shipScale();
  }

  private clampShip() {
    const s = this.shipScale();
    const a = this.area();
    // Keep clear of the menu buttons on the left.
    this.aimX = Math.max(90 + 40 * s, Math.min(this.w - 40 * s, this.aimX));
    this.aimY = Math.max(a.top + (a.bottom - a.top) * 0.6, Math.min(this.homeY() + 10, this.aimY));
  }

  // ---- player steering (optional; the fleet aims on its own)
  dragStart(x: number, y: number) {
    this.dragFrom = { x, y, sx: this.aimX, sy: this.aimY };
  }

  dragMove(x: number, y: number) {
    if (!this.dragFrom) return;
    this.aimX = this.dragFrom.sx + (x - this.dragFrom.x);
    this.aimY = this.dragFrom.sy + (y - this.dragFrom.y);
    this.clampShip();
  }

  dragEnd() {
    this.dragFrom = null;
  }

  nudge(dx: number, dy: number) {
    this.aimX += dx;
    this.aimY += dy;
    this.clampShip();
  }

  private addPlanet(y?: number) {
    const R = Math.min(this.w, this.h) * (0.08 + Math.random() * 0.14);
    const p = makePlanet(R, this.planetStyle++, this.dpr);
    const left = Math.random() < 0.5;
    this.planets.push({
      img: p.canvas, size: p.size, speed: 8 + R * 0.06,
      x: left ? this.w * (0.02 + Math.random() * 0.15) : this.w * (0.83 + Math.random() * 0.15),
      y: y ?? -p.size / 2, spin: (Math.random() - 0.5) * 0.3,
    });
  }

  private target() {
    const a = this.area();
    const span = a.bottom - a.top;
    const base = Math.min(this.w * 0.24, span * 0.2);
    return { x: this.w / 2, y: a.top + span * 0.32, r: base };
  }

  private shipPos() {
    return { x: this.shipX, y: this.shipY };
  }

  // Asteroids drift in from above, settle where they used to sit, then sway with the fleet.
  private placeAsteroid() {
    const a = this.game.asteroid;
    const t = this.target();
    if (!a) return;
    const R = t.r * (a.boss ? BOSS_SCALE : 1);
    const k = 1 - Math.max(0, this.game.arriveLeft) / BALANCE.arriveSeconds;
    const e = 1 - (1 - k) * (1 - k);
    const minX = 90 + R;
    const maxX = this.w - 12 - R;
    const home = Math.max(minX, Math.min(maxX, t.x));
    const range = Math.max(0, Math.min(home - minX, maxX - home, this.w * 0.2));
    const sway = this.reduceMotion ? 0 : (Math.sin(this.time * 0.45 + this.swayPhase) + 0.4 * Math.sin(this.time * 0.21 + this.swayPhase * 2)) / 1.4;
    const bob = this.reduceMotion ? 0 : Math.sin(this.time * 0.9 + this.swayPhase) * 8;
    const startY = -R * 1.6;
    this.ax = home + sway * range * e;
    this.ay = startY + (t.y + bob - startY) * e;
    this.ar = R;
  }

  private addDrifter(anywhere: boolean) {
    const type = Math.floor(Math.random() * 3);
    const R = 10 + Math.random() * 14;
    this.drifters.push({
      sprite: makeAsteroid(type, Math.floor(Math.random() * 1e9), R, false, this.dpr),
      x: Math.random() * this.w,
      y: anywhere ? Math.random() * this.h : -40,
      vx: (Math.random() - 0.5) * 10,
      vy: 45 + Math.random() * 40,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.4,
      scale: 1,
    });
  }

  // ---- events from the game
  shot(tap: boolean, damage: number) {
    const t = this.target();
    const s = this.shipPos();
    const noseY = s.y + (this.ship?.noseY ?? -40);
    const ang = Math.random() * Math.PI * 2;
    const d = Math.random() * t.r * 0.45;
    const reach = noseY - s.y;
    const nx = s.x - Math.sin(this.aim) * reach;
    const ny = s.y + Math.cos(this.aim) * reach;
    this.bolts.push({ x: nx, y: ny, ox: Math.cos(ang) * d, oy: Math.sin(ang) * d, tx: 0, ty: 0, t: 0, dur: 0.16, tap, damage });
    this.recoil = 1;
  }

  broke(reward: number, boss: boolean, type: number) {
    const t = { x: this.ax, y: this.ay, r: this.ar / (boss ? BOSS_SCALE : 1) };
    const pal = ASTEROID_PALETTES[type % ASTEROID_PALETTES.length];
    if (this.sprite) {
      this.shardSprite = this.sprite;
      const n = boss ? 9 : 6;
      const off = Math.random();
      for (let i = 0; i < n; i++) {
        const a0 = ((i + off) / n) * Math.PI * 2;
        const a1 = ((i + 1 + off) / n) * Math.PI * 2;
        const mid = (a0 + a1) / 2;
        const sp = (boss ? 220 : 160) * (0.7 + Math.random() * 0.6);
        this.shards.push({ a0, a1, x: t.x, y: t.y, vx: Math.cos(mid) * sp, vy: Math.sin(mid) * sp - 40, rot: 0, vr: (Math.random() - 0.5) * 6, life: 0.9 });
      }
    }
    for (let i = 0; i < (boss ? 40 : 18); i++) this.chip(t.x, t.y, [pal.base, pal.light, pal.dark][i % 3], boss ? 320 : 230);
    for (let i = 0; i < (boss ? 10 : 6); i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * t.r * 0.6;
      this.puffs.push({ x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d, r: t.r * 0.2, vr: t.r * (0.6 + Math.random()), life: 0.7, max: 0.7, color: pal.light });
    }
    this.bursts.push({ x: t.x, y: t.y, life: 0.25, size: t.r * (boss ? 1.4 : 0.9), color: '#fff6c9' });
    this.floaters.push({ x: t.x, y: t.y - t.r * 0.2, vy: -70, text: '+' + fmt(reward), life: 1.3, kind: boss ? 'boss' : 'cash' });
    if (!this.reduceMotion) this.shake = boss ? 16 : 7;
    this.sprite = null;
    this.spriteKey = '';
  }

  spawned() {
    this.swayPhase = Math.random() * 10;
  }

  private chip(x: number, y: number, color: string, speed: number) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.3 + Math.random() * 0.7);
    this.chips.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, life: 0.8, max: 0.8, color, size: 3 + Math.random() * 5 });
  }

  // ---- frame
  draw(dt: number) {
    this.time += dt;
    const c = this.c;
    c.save();
    if (this.shake > 0) {
      c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake = Math.max(0, this.shake - dt * 45);
    }
    this.drawSpace(dt);
    this.drawTwinkles();
    this.drawDrifters(dt);
    this.placeAsteroid();
    this.drawAsteroid(dt);
    this.drawShards(dt);
    this.drawBolts(dt);
    this.drawShip(dt);
    this.drawPuffs(dt);
    this.drawChips(dt);
    this.drawBursts(dt);
    this.drawFloaters(dt);
    c.restore();
  }

  // The fleet is always flying forward, so every background layer scrolls down at its own speed.
  private drawSpace(dt: number) {
    const c = this.c;
    const m = this.reduceMotion ? 0 : dt;
    if (this.sky) c.drawImage(this.sky, 0, 0, this.w, this.h);
    for (const cl of this.clouds) {
      cl.y += cl.speed * m;
      if (cl.y > this.h) {
        cl.y = -cl.size;
        cl.x = Math.random() * this.w - cl.size / 2;
      }
      c.drawImage(cl.img, cl.x, cl.y, cl.size, cl.size);
    }
    this.planetIn -= m;
    if (this.planetIn <= 0 && this.planets.length < 2) {
      this.addPlanet();
      this.planetIn = 30 + Math.random() * 25;
    }
    for (const p of this.planets) {
      p.y += p.speed * m;
      c.drawImage(p.img, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    this.planets = this.planets.filter((p) => p.y - p.size / 2 < this.h);
    for (const st of this.stars) {
      st.y += st.speed * m;
      if (st.y > this.h) {
        st.y -= this.h + 4;
        st.x = Math.random() * this.w;
      }
      c.fillStyle = `rgba(235,240,255,${st.alpha})`;
      const tail = st.speed > 60 ? st.size * 3 : st.size;
      c.fillRect(st.x, st.y, st.size, tail);
    }
    if (!this.reduceMotion && Math.random() < dt * 1.2) {
      this.streaks.push({ x: Math.random() * this.w, y: -60, len: 40 + Math.random() * 50, speed: 500 + Math.random() * 300, life: 2 });
    }
    c.strokeStyle = 'rgba(200,230,255,0.35)';
    c.lineWidth = 1.5;
    c.lineCap = 'round';
    for (const sk of this.streaks) {
      sk.y += sk.speed * dt;
      sk.life -= dt;
      c.beginPath();
      c.moveTo(sk.x, sk.y);
      c.lineTo(sk.x, sk.y + sk.len);
      c.stroke();
    }
    this.streaks = this.streaks.filter((sk) => sk.y < this.h && sk.life > 0);
  }

  private drawTwinkles() {
    const m = this.reduceMotion ? 0 : 1 / 60;
    for (const t of this.twinkles) {
      t.y += 0.0004 * m * 60;
      if (t.y > 1) t.y -= 1;
      const a = 0.35 + 0.65 * Math.abs(Math.sin(this.time * 1.3 + t.p));
      this.c.globalAlpha = this.reduceMotion ? 0.8 : a;
      sparkle(this.c, t.x * this.w, t.y * this.h, t.s, '#fff8e0');
    }
    this.c.globalAlpha = 1;
  }

  private drawDrifters(dt: number) {
    const c = this.c;
    const m = this.reduceMotion ? 0 : dt;
    for (const d of this.drifters) {
      d.x += d.vx * m;
      d.y += d.vy * m;
      d.rot += d.vr * m;
      c.save();
      c.globalAlpha = 0.7;
      c.translate(d.x, d.y);
      c.rotate(d.rot);
      const s = d.sprite.size;
      c.drawImage(d.sprite.canvas, -s / 2, -s / 2, s, s);
      c.restore();
    }
    const before = this.drifters.length;
    this.drifters = this.drifters.filter((d) => d.y < this.h + 60);
    for (let i = this.drifters.length; i < before; i++) this.addDrifter(false);
  }

  private drawAsteroid(dt: number) {
    const a = this.game.asteroid;
    if (!a) return;
    const t = this.target();
    const R = t.r * (a.boss ? BOSS_SCALE : 1);
    const key = `${a.seed}:${Math.round(R)}`;
    if (key !== this.spriteKey) {
      this.sprite = makeAsteroid(a.type, a.seed, R, a.boss, this.dpr);
      this.spriteKey = key;
    }
    const sp = this.sprite!;
    const squash = 1 + this.wobble * 0.06;
    this.wobble = Math.max(0, this.wobble - dt * 8);

    const c = this.c;
    c.save();
    c.translate(this.ax, this.ay);
    c.rotate(this.reduceMotion ? 0 : Math.sin(this.time * 0.4) * 0.12);
    c.scale(squash, 2 - squash);
    c.drawImage(sp.canvas, -sp.size / 2, -sp.size / 2, sp.size, sp.size);

    // cracks grow with damage
    const dmg = 1 - Math.max(0, a.hp) / a.maxHp;
    const show = Math.floor(dmg * sp.cracks.length * 1.05);
    c.save();
    blob(c, sp.shape);
    c.clip();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (let i = 0; i < Math.min(show, sp.cracks.length); i++) {
      const path = sp.cracks[i];
      c.beginPath();
      path.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.strokeStyle = INK;
      c.lineWidth = 4.5;
      c.stroke();
      c.strokeStyle = a.type === 4 ? '#ffdf7a' : a.type === 5 ? '#8ef0ff' : 'rgba(255,255,255,0.35)';
      c.lineWidth = 1.5;
      c.stroke();
    }
    if (this.hitFlash > 0) {
      c.globalAlpha = this.hitFlash * 0.45;
      c.fillStyle = '#ffffff';
      c.fillRect(-sp.size, -sp.size, sp.size * 2, sp.size * 2);
      c.globalAlpha = 1;
    }
    c.restore();
    c.restore();
    this.hitFlash = Math.max(0, this.hitFlash - dt * 8);

    // health bar
    const bw = Math.max(110, R * 1.3);
    const bh = a.boss ? 16 : 13;
    const bx = this.ax - bw / 2;
    // Crystal spikes stick out above the rock, so their bar sits higher.
    const by = this.ay - R * (a.type % 6 === 3 ? 1.42 : 1) - (a.boss ? 34 : 26);
    const frac = Math.max(0, a.hp) / a.maxHp;
    c.fillStyle = INK;
    c.beginPath();
    c.roundRect(bx - 3, by - 3, bw + 6, bh + 6, 8);
    c.fill();
    c.fillStyle = '#3a2f5c';
    c.beginPath();
    c.roundRect(bx, by, bw, bh, 5);
    c.fill();
    c.fillStyle = frac > 0.5 ? '#6ee86e' : frac > 0.25 ? '#ffd23c' : '#ff5a5a';
    if (frac > 0) {
      c.beginPath();
      c.roundRect(bx, by, Math.max(bh, bw * frac), bh, 5);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.beginPath();
      c.roundRect(bx + 3, by + 2, Math.max(0, bw * frac - 6), bh * 0.3, 3);
      c.fill();
    }
  }

  private drawShards(dt: number) {
    if (!this.shardSprite || !this.shards.length) return;
    const sp = this.shardSprite;
    const c = this.c;
    for (const s of this.shards) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 260 * dt;
      s.rot += s.vr * dt;
      s.life -= dt;
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, s.life * 2));
      c.translate(s.x, s.y);
      c.rotate(s.rot);
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, sp.size, s.a0, s.a1);
      c.closePath();
      c.save();
      c.clip();
      c.drawImage(sp.canvas, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
      c.restore();
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(Math.cos(s.a0) * sp.radius, Math.sin(s.a0) * sp.radius);
      c.lineTo(0, 0);
      c.lineTo(Math.cos(s.a1) * sp.radius, Math.sin(s.a1) * sp.radius);
      c.stroke();
      c.restore();
    }
    this.shards = this.shards.filter((s) => s.life > 0);
  }

  private drawBolts(dt: number) {
    const c = this.c;
    const keep: Bolt[] = [];
    for (const b of this.bolts) {
      b.t += dt;
      // Bolts home in on the asteroid as it sways.
      if (this.game.asteroid || b.t <= dt) {
        b.tx = this.ax + b.ox;
        b.ty = this.ay + b.oy;
      }
      const k = Math.min(1, b.t / b.dur);
      const x = b.x + (b.tx - b.x) * k;
      const y = b.y + (b.ty - b.y) * k;
      const ang = Math.atan2(b.ty - b.y, b.tx - b.x);
      const len = b.tap ? 34 : 26;
      const wid = b.tap ? 9 : 7;
      c.save();
      c.translate(x, y);
      c.rotate(ang);
      c.shadowColor = b.tap ? '#ffb43c' : '#4be3ff';
      c.shadowBlur = 16;
      c.fillStyle = INK;
      c.beginPath();
      c.roundRect(-len / 2 - 2.5, -wid / 2 - 2.5, len + 5, wid + 5, wid);
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = b.tap ? '#ffb43c' : '#4be3ff';
      c.beginPath();
      c.roundRect(-len / 2, -wid / 2, len, wid, wid / 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(-len / 2 + 4, -wid / 4, len - 8, wid / 2, wid / 4);
      c.fill();
      c.restore();
      if (k >= 1) this.impact(b);
      else keep.push(b);
    }
    this.bolts = keep;
  }

  private impact(b: Bolt) {
    this.hitFlash = Math.max(this.hitFlash, b.tap ? 1 : 0.5);
    this.wobble = Math.max(this.wobble, b.tap ? 1 : 0.5);
    if (!this.reduceMotion) this.shake = Math.max(this.shake, b.tap ? 4 : 2);
    this.bursts.push({ x: b.tx, y: b.ty, life: 0.18, size: b.tap ? 30 : 22, color: b.tap ? '#ffe08a' : '#c9f6ff' });
    const a = this.game.asteroid;
    const pal = ASTEROID_PALETTES[(a?.type ?? 0) % ASTEROID_PALETTES.length];
    for (let i = 0; i < (b.tap ? 5 : 3); i++) this.chip(b.tx, b.ty, i % 2 ? pal.light : pal.base, 140);
    if (this.floaters.length < 40) {
      this.floaters.push({
        x: b.tx + (Math.random() - 0.5) * 30, y: b.ty - 10, vy: -55 - Math.random() * 30,
        text: fmt(b.damage), life: 0.8, kind: b.tap ? 'tap' : 'dmg',
      });
    }
  }

  private drawShip(dt: number) {
    if (!this.ship) return;
    const c = this.c;
    const sh = this.ship;
    const scale = this.shipScale();
    const follow = Math.min(1, dt * 8);
    const vx = (this.aimX - this.shipX) * follow;
    this.shipX += vx;
    this.shipY += (this.aimY - this.shipY) * follow;

    // Always turn to face the asteroid; bank a little when moving sideways.
    const tx = this.game.asteroid ? this.ax : this.w / 2;
    const ty = this.game.asteroid ? this.ay : this.area().top;
    const want = Math.max(-0.6, Math.min(0.6, Math.atan2(tx - this.shipX, this.shipY - ty)));
    this.aim += (want - this.aim) * Math.min(1, dt * 10);
    const bank = Math.max(-0.25, Math.min(0.25, vx * 0.04));

    const bob = this.reduceMotion ? 0 : Math.sin(this.time * 2.2) * 3;
    this.recoil = Math.max(0, this.recoil - dt * 10);

    c.save();
    c.translate(this.shipX, this.shipY + bob);
    c.rotate(this.aim);
    c.translate(0, this.recoil * 5);

    // engine flames, long because the fleet is always cruising forward
    for (const [ex, ey] of sh.engines) {
      const big = ex === 0 ? 1 : 0.8;
      const fl = (22 + Math.sin(this.time * 30 + ex) * 5 + Math.random() * 5) * scale * big;
      c.beginPath();
      c.moveTo(ex - 7 * scale * big, ey);
      c.quadraticCurveTo(ex, ey + fl * 2.2, ex + 7 * scale * big, ey);
      c.closePath();
      c.fillStyle = INK;
      c.fill();
      c.beginPath();
      c.moveTo(ex - 5 * scale * big, ey);
      c.quadraticCurveTo(ex, ey + fl * 1.9, ex + 5 * scale * big, ey);
      c.closePath();
      c.fillStyle = '#ff9f43';
      c.fill();
      c.beginPath();
      c.moveTo(ex - 2.5 * scale * big, ey);
      c.quadraticCurveTo(ex, ey + fl * 1.1, ex + 2.5 * scale * big, ey);
      c.closePath();
      c.fillStyle = '#fff1a8';
      c.fill();
    }

    c.save();
    c.scale(1 - Math.abs(bank) * 0.5, 1);
    c.drawImage(sh.canvas, -sh.w / 2, -sh.h * 0.55, sh.w, sh.h);
    const on = Math.sin(this.time * 4) > 0;
    for (const side of [-1, 1]) {
      c.fillStyle = on ? (side < 0 ? '#ff5a5a' : '#6ee86e') : '#55606d';
      c.beginPath();
      c.arc(side * 56 * scale, 29 * scale, 2.6 * scale + 0.5, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    if (this.recoil > 0.6) {
      c.globalAlpha = (this.recoil - 0.6) * 2.5;
      sparkle(c, 0, sh.noseY - 4, 7, '#fff6c9');
      c.globalAlpha = 1;
    }
    c.restore();
  }

  private drawPuffs(dt: number) {
    const c = this.c;
    for (const p of this.puffs) {
      p.r += p.vr * dt;
      p.vr *= 0.92;
      p.life -= dt;
      const a = Math.max(0, p.life / p.max);
      c.globalAlpha = a * 0.9;
      c.fillStyle = p.color;
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.globalAlpha = 1;
    this.puffs = this.puffs.filter((p) => p.life > 0);
  }

  private drawChips(dt: number) {
    const c = this.c;
    for (const p of this.chips) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
      p.vx *= 0.98;
      p.rot += p.vr * dt;
      p.life -= dt;
      c.save();
      c.globalAlpha = Math.max(0, p.life / p.max);
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(-p.size, -p.size * 0.4);
      c.lineTo(p.size * 0.3, -p.size);
      c.lineTo(p.size, p.size * 0.5);
      c.lineTo(-p.size * 0.4, p.size * 0.8);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
    this.chips = this.chips.filter((p) => p.life > 0);
  }

  private drawBursts(dt: number) {
    const c = this.c;
    for (const b of this.bursts) {
      b.life -= dt;
      const k = Math.max(0, b.life);
      c.globalAlpha = Math.min(1, k * 5);
      const s = b.size * (1.2 - k);
      c.fillStyle = INK;
      this.star(b.x, b.y, s + 4, 8);
      c.fillStyle = b.color;
      this.star(b.x, b.y, s, 8);
    }
    c.globalAlpha = 1;
    this.bursts = this.bursts.filter((b) => b.life > 0);
  }

  private star(x: number, y: number, r: number, points: number) {
    const c = this.c;
    c.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 ? r * 0.45 : r;
      const a = (i / (points * 2)) * Math.PI * 2;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.closePath();
    c.fill();
  }

  private drawFloaters(dt: number) {
    const c = this.c;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (const f of this.floaters) {
      f.y += f.vy * dt;
      f.vy *= 0.97;
      f.life -= dt;
      const age = (f.kind === 'cash' || f.kind === 'boss' ? 1.3 : 0.8) - f.life;
      const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : Math.max(1, 1.2 - (age - 0.12) * 2);
      const size = { dmg: 20, tap: 26, cash: 28, boss: 40 }[f.kind] * pop;
      c.globalAlpha = Math.max(0, Math.min(1, f.life * 3));
      c.font = `${size}px 'Lilita One', 'Arial Rounded MT Bold', sans-serif`;
      let x = f.x;
      if (f.kind === 'cash' || f.kind === 'boss') {
        const tw = c.measureText(f.text).width;
        const cr = size * 0.42;
        x = f.x + cr;
        this.coin(f.x - tw / 2 - cr * 0.2, f.y, cr);
      }
      c.strokeStyle = INK;
      c.lineWidth = Math.max(4, size * 0.22);
      c.strokeText(f.text, x, f.y);
      c.fillStyle = { dmg: '#ffffff', tap: '#ffd23c', cash: '#8dff8a', boss: '#ffd23c' }[f.kind];
      c.fillText(f.text, x, f.y);
    }
    c.globalAlpha = 1;
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  private coin(x: number, y: number, r: number) {
    const c = this.c;
    c.fillStyle = INK;
    c.beginPath();
    c.arc(x, y + 1, r + 2.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffc93c';
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#e8a21a';
    c.lineWidth = r * 0.25;
    c.beginPath();
    c.arc(x, y, r * 0.6, 0, Math.PI * 2);
    c.stroke();
  }

}
