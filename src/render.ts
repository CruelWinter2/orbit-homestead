import { BALANCE } from './balance';
import { fmt } from './format';
import type { Game } from './game';
import {
  ASTEROID_PALETTES, AsteroidSprite, INK, RUSTBUCKET, ShipSprite, blob, makeAsteroid, makeBackdrop, makeShip, sparkle,
} from './sprites';

interface Twinkle { x: number; y: number; s: number; p: number }
interface Bolt { x: number; y: number; tx: number; ty: number; t: number; dur: number; tap: boolean; damage: number }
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
  private backdrop: HTMLCanvasElement | null = null;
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
  private spawnT = 1;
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
    this.backdrop = makeBackdrop(this.w, this.h, this.dpr);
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

  private target() {
    const a = this.area();
    const span = a.bottom - a.top;
    const base = Math.min(this.w * 0.24, span * 0.2);
    return { x: this.w / 2, y: a.top + span * 0.32, r: base };
  }

  private shipPos() {
    const a = this.area();
    return { x: this.w / 2, y: a.bottom - 70 * this.shipScale() };
  }

  private addDrifter(anywhere: boolean) {
    const type = Math.floor(Math.random() * 3);
    const R = 10 + Math.random() * 14;
    this.drifters.push({
      sprite: makeAsteroid(type, Math.floor(Math.random() * 1e9), R, false, this.dpr),
      x: anywhere ? Math.random() * this.w : -40,
      y: Math.random() * this.h * 0.7,
      vx: 6 + Math.random() * 10,
      vy: (Math.random() - 0.5) * 4,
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
    this.bolts.push({ x: s.x, y: noseY, tx: t.x + Math.cos(ang) * d, ty: t.y + Math.sin(ang) * d, t: 0, dur: 0.14, tap, damage });
    this.recoil = 1;
  }

  broke(reward: number, boss: boolean, type: number) {
    const t = this.target();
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
    this.bursts.push({ x: t.x, y: t.y, life: 0.35, size: t.r * (boss ? 2.4 : 1.6), color: '#fff6c9' });
    this.floaters.push({ x: t.x, y: t.y - t.r * 0.2, vy: -70, text: '+' + fmt(reward), life: 1.3, kind: boss ? 'boss' : 'cash' });
    if (!this.reduceMotion) this.shake = boss ? 16 : 7;
    this.sprite = null;
    this.spriteKey = '';
  }

  spawned() {
    this.spawnT = 0;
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
    if (this.backdrop) c.drawImage(this.backdrop, 0, 0, this.w, this.h);
    this.drawTwinkles();
    this.drawDrifters(dt);
    this.drawBossRing();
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

  private drawTwinkles() {
    for (const t of this.twinkles) {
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
    this.drifters = this.drifters.filter((d) => d.x < this.w + 60);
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
    this.spawnT = Math.min(1, this.spawnT + dt * 2.5);
    const e = 1 - Math.pow(1 - this.spawnT, 3);
    const enterY = this.reduceMotion ? 0 : (1 - e) * -this.h * 0.5;
    const bob = this.reduceMotion ? 0 : Math.sin(this.time * 1.1) * 5;
    const squash = 1 + this.wobble * 0.06;
    this.wobble = Math.max(0, this.wobble - dt * 8);

    const c = this.c;
    c.save();
    c.translate(t.x, t.y + bob + enterY);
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
    const bx = t.x - bw / 2;
    // Crystal spikes stick out above the rock, so their bar sits higher.
    const by = t.y + enterY - R * (a.type % 6 === 3 ? 1.42 : 1) - (a.boss ? 34 : 26);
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
    const s = this.shipPos();
    const sh = this.ship;
    const scale = this.shipScale();
    const bob = this.reduceMotion ? 0 : Math.sin(this.time * 2.2) * 3;
    this.recoil = Math.max(0, this.recoil - dt * 10);
    const y = s.y + bob + this.recoil * 5;

    // engine flames
    for (const [ex, ey] of sh.engines) {
      const big = ex === 0 ? 1 : 0.8;
      const fl = (16 + Math.sin(this.time * 30 + ex) * 4 + Math.random() * 4) * scale * big;
      const fx = s.x + ex;
      const fy = y + ey;
      c.beginPath();
      c.moveTo(fx - 7 * scale * big, fy);
      c.quadraticCurveTo(fx, fy + fl * 2.2, fx + 7 * scale * big, fy);
      c.closePath();
      c.fillStyle = INK;
      c.fill();
      c.beginPath();
      c.moveTo(fx - 5 * scale * big, fy);
      c.quadraticCurveTo(fx, fy + fl * 1.9, fx + 5 * scale * big, fy);
      c.closePath();
      c.fillStyle = '#ff9f43';
      c.fill();
      c.beginPath();
      c.moveTo(fx - 2.5 * scale * big, fy);
      c.quadraticCurveTo(fx, fy + fl * 1.1, fx + 2.5 * scale * big, fy);
      c.closePath();
      c.fillStyle = '#fff1a8';
      c.fill();
    }

    c.drawImage(sh.canvas, s.x - sh.w / 2, y - sh.h * 0.55, sh.w, sh.h);

    // blinking wing lights
    const on = Math.sin(this.time * 4) > 0;
    for (const side of [-1, 1]) {
      c.fillStyle = on ? (side < 0 ? '#ff5a5a' : '#6ee86e') : '#55606d';
      c.beginPath();
      c.arc(s.x + side * 56 * scale, y + 29 * scale, 2.6 * scale + 0.5, 0, Math.PI * 2);
      c.fill();
    }

    // muzzle flash
    if (this.recoil > 0.6) {
      c.globalAlpha = (this.recoil - 0.6) * 2.5;
      sparkle(c, s.x, y + sh.noseY - 4, 7, '#fff6c9');
      c.globalAlpha = 1;
    }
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

  private drawBossRing() {
    if (!this.game.inBoss()) return;
    const c = this.c;
    const t = this.target();
    const frac = Math.max(0, this.game.bossLeft) / BALANCE.bossSeconds;
    const R = t.r * BOSS_SCALE * 1.3;
    c.lineCap = 'round';
    c.strokeStyle = INK;
    c.lineWidth = 12;
    c.beginPath();
    c.arc(t.x, t.y, R, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#3a2f5c';
    c.lineWidth = 6;
    c.stroke();
    c.strokeStyle = frac < 0.34 ? '#ff5a5a' : '#ffb43c';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(t.x, t.y, R, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    c.stroke();
  }
}
