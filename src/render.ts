import { ASTEROID_TYPES, BALANCE } from './balance';
import { fmt } from './format';
import type { Game } from './game';

interface Star { x: number; y: number; z: number }
interface Beam { x: number; y: number; life: number; tap: boolean }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number }
interface Floater { x: number; y: number; text: string; life: number; boss: boolean }

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class Renderer {
  private c: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private stars: Star[] = [];
  private beams: Beam[] = [];
  private parts: Particle[] = [];
  private floaters: Floater[] = [];
  private shake = 0;
  private flash = 0;
  private spawnAnim = 1;
  private shape: { seed: number; pts: [number, number][]; craters: [number, number, number][]; cracks: [number, number][][] } | null = null;
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private time = 0;

  constructor(private canvas: HTMLCanvasElement, private game: Game) {
    this.c = canvas.getContext('2d')!;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    for (let i = 0; i < 140; i++) this.stars.push({ x: Math.random(), y: Math.random(), z: Math.random() });
  }

  private resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private center() {
    return { x: this.w / 2, y: this.h * 0.4, r: Math.min(this.w, this.h) * 0.2 };
  }

  private ship() {
    return { x: this.w / 2, y: this.h * 0.86 };
  }

  shot(tap: boolean) {
    const a = this.center();
    const spread = a.r * 0.5;
    this.beams.push({ x: a.x + (Math.random() - 0.5) * spread, y: a.y + (Math.random() - 0.5) * spread, life: 1, tap });
    this.flash = Math.max(this.flash, tap ? 1 : 0.6);
    if (!this.reduceMotion) this.shake = Math.max(this.shake, tap ? 3 : 1.5);
    const t = this.game.asteroid ? ASTEROID_TYPES[this.game.asteroid.type] : ASTEROID_TYPES[0];
    for (let i = 0; i < (tap ? 6 : 3); i++) this.spark(a.x, a.y + a.r * 0.3, t.rim, 0.4, 60);
  }

  broke(reward: number, boss: boolean, type: number) {
    const a = this.center();
    const t = ASTEROID_TYPES[type];
    const n = boss ? 90 : 40;
    for (let i = 0; i < n; i++) {
      const col = [t.body, t.shade, t.rim][i % 3];
      this.spark(a.x, a.y, col, boss ? 1.6 : 1.1, boss ? 260 : 180, boss ? 6 : 4);
    }
    this.floaters.push({ x: a.x, y: a.y, text: '+' + fmt(reward), life: 1, boss });
    if (!this.reduceMotion) this.shake = boss ? 14 : 6;
    this.shape = null;
  }

  spawned() {
    this.spawnAnim = 0;
  }

  private spark(x: number, y: number, color: string, life: number, speed: number, size = 2.5) {
    const ang = Math.random() * Math.PI * 2;
    const sp = speed * (0.3 + Math.random() * 0.7);
    this.parts.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life, max: life, color, size: size * (0.5 + Math.random()) });
  }

  private buildShape(seed: number) {
    const r = rng(seed);
    const n = 14;
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const rad = 0.78 + r() * 0.22;
      pts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
    }
    const craters: [number, number, number][] = [];
    for (let i = 0; i < 6; i++) craters.push([(r() - 0.5) * 1.1, (r() - 0.5) * 1.1, 0.08 + r() * 0.14]);
    const cracks: [number, number][][] = [];
    for (let i = 0; i < 7; i++) {
      const path: [number, number][] = [];
      let x = (r() - 0.5) * 0.3;
      let y = (r() - 0.5) * 0.3;
      const dir = r() * Math.PI * 2;
      path.push([x, y]);
      for (let k = 0; k < 4; k++) {
        const d = dir + (r() - 0.5) * 1.2;
        x += Math.cos(d) * 0.18;
        y += Math.sin(d) * 0.18;
        path.push([x, y]);
      }
      cracks.push(path);
    }
    this.shape = { seed, pts, craters, cracks };
  }

  draw(dt: number) {
    this.time += dt;
    const c = this.c;
    const { w, h } = this;
    c.save();
    if (this.shake > 0) {
      c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake = Math.max(0, this.shake - dt * 40);
    }

    // space
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#05060f');
    g.addColorStop(1, '#0d1030');
    c.fillStyle = g;
    c.fillRect(-20, -20, w + 40, h + 40);
    const neb = c.createRadialGradient(w * 0.2, h * 0.25, 0, w * 0.2, h * 0.25, w * 0.7);
    neb.addColorStop(0, 'rgba(90,60,160,0.18)');
    neb.addColorStop(1, 'rgba(90,60,160,0)');
    c.fillStyle = neb;
    c.fillRect(0, 0, w, h);

    const drift = this.reduceMotion ? 0 : dt;
    for (const s of this.stars) {
      s.y += drift * (0.004 + s.z * 0.02);
      if (s.y > 1) { s.y -= 1; s.x = Math.random(); }
      c.fillStyle = `rgba(220,230,255,${0.25 + s.z * 0.6})`;
      c.fillRect(s.x * w, s.y * h, 1 + s.z * 1.2, 1 + s.z * 1.2);
    }

    this.drawAsteroid(dt);
    this.drawBeams(dt);
    this.drawShip();
    this.drawParticles(dt);
    this.drawFloaters(dt);
    this.drawBossRing();
    c.restore();
  }

  private drawAsteroid(dt: number) {
    const a = this.game.asteroid;
    if (!a) return;
    if (!this.shape || this.shape.seed !== a.seed) this.buildShape(a.seed);
    const sh = this.shape!;
    const t = ASTEROID_TYPES[a.type];
    const ctr = this.center();
    this.spawnAnim = Math.min(1, this.spawnAnim + dt * 4);
    const ease = 1 - Math.pow(1 - this.spawnAnim, 3);
    const r = ctr.r * (a.boss ? 1.35 : 1) * ease;
    const c = this.c;
    c.save();
    c.translate(ctr.x, ctr.y + Math.sin(this.time * 0.8) * 4);
    c.rotate(this.reduceMotion ? 0 : this.time * 0.08);

    c.beginPath();
    sh.pts.forEach(([x, y], i) => (i ? c.lineTo(x * r, y * r) : c.moveTo(x * r, y * r)));
    c.closePath();
    const body = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    body.addColorStop(0, t.rim);
    body.addColorStop(0.35, t.body);
    body.addColorStop(1, t.shade);
    c.fillStyle = body;
    c.fill();
    if (a.boss) {
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(255,90,90,0.8)';
      c.stroke();
    }

    for (const [x, y, s] of sh.craters) {
      c.beginPath();
      c.arc(x * r * 0.75, y * r * 0.75, s * r, 0, Math.PI * 2);
      c.fillStyle = 'rgba(0,0,0,0.18)';
      c.fill();
    }

    const damage = 1 - Math.max(0, a.hp) / a.maxHp;
    const show = Math.floor(damage * sh.cracks.length);
    c.strokeStyle = t.crack;
    c.lineWidth = 2;
    c.lineCap = 'round';
    for (let i = 0; i < show; i++) {
      c.beginPath();
      sh.cracks[i].forEach(([x, y], k) => (k ? c.lineTo(x * r, y * r) : c.moveTo(x * r, y * r)));
      c.stroke();
    }

    if (this.flash > 0) {
      c.globalAlpha = this.flash * 0.25;
      c.fillStyle = '#fff';
      c.beginPath();
      sh.pts.forEach(([x, y], i) => (i ? c.lineTo(x * r, y * r) : c.moveTo(x * r, y * r)));
      c.fill();
      c.globalAlpha = 1;
      this.flash = Math.max(0, this.flash - dt * 6);
    }
    c.restore();
  }

  private drawBeams(dt: number) {
    const c = this.c;
    const s = this.ship();
    for (const b of this.beams) {
      c.strokeStyle = b.tap ? `rgba(255,220,120,${b.life})` : `rgba(110,230,255,${b.life})`;
      c.lineWidth = (b.tap ? 4 : 2.5) * b.life + 0.5;
      c.shadowColor = b.tap ? '#ffcf5a' : '#5ae0ff';
      c.shadowBlur = 12;
      c.beginPath();
      c.moveTo(s.x, s.y - 26);
      c.lineTo(b.x, b.y);
      c.stroke();
      b.life -= dt * 7;
    }
    c.shadowBlur = 0;
    this.beams = this.beams.filter((b) => b.life > 0);
  }

  // The default "Rustbucket" hull. Skins will swap the colours and outline drawn here.
  private drawShip() {
    const c = this.c;
    const s = this.ship();
    const bob = this.reduceMotion ? 0 : Math.sin(this.time * 2) * 2;
    c.save();
    c.translate(s.x, s.y + bob);

    const fl = 10 + Math.random() * 6;
    const flame = c.createLinearGradient(0, 14, 0, 14 + fl * 2);
    flame.addColorStop(0, 'rgba(120,200,255,0.9)');
    flame.addColorStop(1, 'rgba(120,200,255,0)');
    c.fillStyle = flame;
    c.beginPath();
    c.moveTo(-8, 14);
    c.lineTo(0, 14 + fl * 2);
    c.lineTo(8, 14);
    c.fill();

    c.fillStyle = '#5b6470';
    c.beginPath();
    c.moveTo(-30, 14); c.lineTo(-14, -2); c.lineTo(-10, 14);
    c.moveTo(30, 14); c.lineTo(14, -2); c.lineTo(10, 14);
    c.fill();

    c.fillStyle = '#9aa3ad';
    c.beginPath();
    c.moveTo(0, -30);
    c.lineTo(14, 2);
    c.lineTo(12, 16);
    c.lineTo(-12, 16);
    c.lineTo(-14, 2);
    c.closePath();
    c.fill();
    c.strokeStyle = '#c9752e';
    c.lineWidth = 2;
    c.stroke();

    c.fillStyle = '#5ae0ff';
    c.beginPath();
    c.ellipse(0, -6, 5, 8, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  private drawParticles(dt: number) {
    const c = this.c;
    for (const p of this.parts) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.98;
      p.vy *= 0.98;
      p.life -= dt;
      c.globalAlpha = Math.max(0, p.life / p.max);
      c.fillStyle = p.color;
      c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    c.globalAlpha = 1;
    this.parts = this.parts.filter((p) => p.life > 0);
  }

  private drawFloaters(dt: number) {
    const c = this.c;
    c.textAlign = 'center';
    for (const f of this.floaters) {
      f.y -= dt * 50;
      f.life -= dt * 0.8;
      c.globalAlpha = Math.max(0, f.life);
      c.font = `700 ${f.boss ? 30 : 20}px system-ui, sans-serif`;
      c.fillStyle = f.boss ? '#ffd25a' : '#9effa8';
      c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  private drawBossRing() {
    if (!this.game.inBoss()) return;
    const c = this.c;
    const ctr = this.center();
    const frac = Math.max(0, this.game.bossLeft) / BALANCE.bossSeconds;
    c.strokeStyle = frac < 0.34 ? '#ff5a5a' : '#ffb45a';
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(ctr.x, ctr.y, ctr.r * 1.6, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    c.stroke();
  }
}
