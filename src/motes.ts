// Small moving details over each region's sky: snow in Frostveil, embers in Ember Reach, spores
// in Verdant Drift, gold dust in Solaris Supercluster, sparks falling into the black hole in Void Rift and
// crystal glints in Eon Core. Each region picks its kind in regionArt.ts (`motes`).
import { offscreen } from './sprites';

export type MoteKind = 'snow' | 'ember' | 'spore' | 'dust' | 'infall' | 'glint';

// how many of each kind are on screen (Eco mode keeps half)
const COUNT: Record<MoteKind, number> = { snow: 64, ember: 28, spore: 20, dust: 40, infall: 44, glint: 22 };

interface Mote { x: number; y: number; r: number; v: number; ph: number; flake: boolean; a: number; d: number }

type Ctx = CanvasRenderingContext2D;

export class Motes {
  private list: Mote[] = [];
  private kind: MoteKind | null = null;
  private w = 0;
  private h = 0;
  // Void Rift: the hole's centre and radius in pixels
  private hole = { x: 0, y: 0, r: 0 };
  private dots = new Map<string, HTMLCanvasElement>();

  reset(kind: MoteKind | undefined, w: number, h: number, hole?: [number, number, number], eco = false) {
    this.kind = kind ?? null;
    this.w = w;
    this.h = h;
    this.list = [];
    if (!kind) return;
    if (hole) this.hole = { x: hole[0] * w, y: hole[1] * h, r: hole[2] * w };
    const n = Math.round(COUNT[kind] * (eco ? 0.5 : 1));
    for (let i = 0; i < n; i++) this.list.push(this.spawn(true));
  }

  // The same details at a new screen size: each stays where it was on screen. Going sparse drops
  // the extra ones; going back to full lets new ones drift in from the edge.
  resize(w: number, h: number, hole?: [number, number, number], eco = false) {
    const sx = this.w > 0 ? w / this.w : 1, sy = this.h > 0 ? h / this.h : 1;
    this.w = w;
    this.h = h;
    if (!this.kind) return;
    if (hole) this.hole = { x: hole[0] * w, y: hole[1] * h, r: hole[2] * w };
    for (const m of this.list) {
      m.x *= sx;
      m.y *= sy;
    }
    const n = Math.round(COUNT[this.kind] * (eco ? 0.5 : 1));
    if (this.list.length > n) this.list.length = n;
    while (this.list.length < n) this.list.push(this.spawn(false));
  }

  private spawn(anywhere: boolean): Mote {
    const R = Math.random;
    const m: Mote = { x: R() * this.w, y: anywhere ? R() * this.h : -8, r: 1, v: 20, ph: R() * 6.3, flake: false, a: 0, d: 0 };
    switch (this.kind) {
      case 'snow':
        m.flake = R() < 0.35;
        m.r = m.flake ? 3.5 + R() * 3 : 1.2 + R() * 2.2;
        m.v = 16 + R() * 30 + m.r * 4;
        break;
      case 'ember':
        if (!anywhere) m.y = this.h + 8;
        m.r = 1.2 + R() * 2;
        m.v = 14 + R() * 26;
        break;
      case 'spore':
        m.r = 1.4 + R() * 1.8;
        m.v = 4 + R() * 8;
        m.a = R() * 6.3;
        break;
      case 'dust':
        m.r = 0.6 + R() * 1.3;
        m.v = 8 + R() * 18;
        break;
      case 'glint':
        m.r = 2 + R() * 2.5;
        m.v = 6 + R() * 10;
        break;
      case 'infall': {
        // an orbit around the hole, flattened into the disc's plane, slowly shrinking
        m.d = this.hole.r * (anywhere ? 1.2 + R() * 2.6 : 3.4 + R() * 0.6);
        m.a = R() * Math.PI * 2;
        m.r = 0.8 + R() * 1.2;
        break;
      }
    }
    return m;
  }

  // A soft round dot with a glow, drawn once per colour and size.
  private dot(col: string, glow: string) {
    const key = col + glow;
    let d = this.dots.get(key);
    if (!d) {
      const { c, g } = offscreen(32, 32, 2);
      const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, col);
      gr.addColorStop(0.28, col);
      gr.addColorStop(0.42, glow);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 32, 32);
      d = c;
      this.dots.set(key, d);
    }
    return d;
  }

  // speed: the background's speed (1 = full); calm: reduced motion (no flicker or sway)
  draw(c: Ctx, dt: number, speed: number, time: number, calm: boolean) {
    if (!this.kind || !this.list.length) return;
    const k = dt * speed;
    switch (this.kind) {
      case 'snow': {
        const soft = this.dot('#f4fbff', 'rgba(190,230,255,0.35)');
        c.strokeStyle = '#eaf7ff';
        c.lineCap = 'round';
        for (const m of this.list) {
          m.y += m.v * k;
          m.x += (calm ? 0 : Math.sin(time * 0.8 + m.ph) * 10) * k;
          if (m.y > this.h + 8) Object.assign(m, this.spawn(false));
          if (m.flake) {
            // a six-armed snowflake, turning slowly
            c.lineWidth = 1.4;
            c.beginPath();
            const turn = calm ? m.ph : m.ph + time * 0.4;
            for (let i = 0; i < 6; i++) {
              const a = turn + (i * Math.PI) / 3;
              const ca = Math.cos(a), sa = Math.sin(a);
              c.moveTo(m.x, m.y);
              c.lineTo(m.x + ca * m.r, m.y + sa * m.r);
              // a small V of twigs on each arm
              const bx = m.x + ca * m.r * 0.55, by = m.y + sa * m.r * 0.55, t = m.r * 0.32;
              for (const side of [-0.7, 0.7]) {
                c.moveTo(bx, by);
                c.lineTo(bx + Math.cos(a + side) * t, by + Math.sin(a + side) * t);
              }
            }
            c.stroke();
            const s = m.r * 2.6;
            c.globalAlpha = 0.5;
            c.drawImage(soft, m.x - s / 2, m.y - s / 2, s, s);
            c.globalAlpha = 1;
          } else {
            const s = m.r * 5;
            c.drawImage(soft, m.x - s / 2, m.y - s / 2, s, s);
          }
        }
        break;
      }
      case 'ember': {
        const hot = this.dot('#fff1c0', 'rgba(255,120,40,0.55)');
        for (const m of this.list) {
          m.y -= m.v * k;
          m.x += (calm ? 0 : Math.sin(time * 1.6 + m.ph) * 14) * k;
          if (m.y < -8) Object.assign(m, this.spawn(false));
          c.globalAlpha = calm ? 0.85 : 0.45 + 0.55 * Math.abs(Math.sin(time * 3 + m.ph * 3));
          const s = m.r * 6;
          c.drawImage(hot, m.x - s / 2, m.y - s / 2, s, s);
        }
        c.globalAlpha = 1;
        break;
      }
      case 'spore': {
        const green = this.dot('#e6ffd8', 'rgba(110,255,150,0.5)');
        for (const m of this.list) {
          m.a += (calm ? 0 : 0.3) * dt;
          m.x += Math.cos(m.a + m.ph) * m.v * k;
          m.y += (Math.sin(m.a) * 0.6 * m.v + m.v * 0.8) * k;
          if (m.y > this.h + 8) Object.assign(m, this.spawn(false));
          if (m.x < -8) m.x += this.w + 16;
          if (m.x > this.w + 8) m.x -= this.w + 16;
          c.globalAlpha = calm ? 0.8 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 1.2 + m.ph));
          const s = m.r * 7;
          c.drawImage(green, m.x - s / 2, m.y - s / 2, s, s);
        }
        c.globalAlpha = 1;
        break;
      }
      case 'dust': {
        const gold = this.dot('#fff6c8', 'rgba(255,200,80,0.45)');
        for (const m of this.list) {
          m.y += m.v * k;
          m.x += (calm ? 0 : Math.sin(time * 0.6 + m.ph) * 8) * k;
          if (m.y > this.h + 8) Object.assign(m, this.spawn(false));
          c.globalAlpha = calm ? 0.8 : 0.4 + 0.6 * Math.abs(Math.sin(time * 2.2 + m.ph * 2));
          const s = m.r * 6;
          c.drawImage(gold, m.x - s / 2, m.y - s / 2, s, s);
        }
        c.globalAlpha = 1;
        break;
      }
      case 'glint': {
        for (const m of this.list) {
          m.y += m.v * k;
          if (m.y > this.h + 8) Object.assign(m, this.spawn(false));
          const tw = calm ? 0.7 : Math.max(0, Math.sin(time * 1.4 + m.ph));
          if (tw < 0.05) continue;
          // a four-point crystal glint, cyan or gold
          const s = m.r * (0.6 + tw * 0.6);
          c.globalAlpha = 0.3 + tw * 0.7;
          c.fillStyle = m.ph > 3.1 ? '#bff6ff' : '#ffe39a';
          c.beginPath();
          c.moveTo(m.x, m.y - s * 1.6);
          c.quadraticCurveTo(m.x, m.y, m.x + s, m.y);
          c.quadraticCurveTo(m.x, m.y, m.x, m.y + s * 1.6);
          c.quadraticCurveTo(m.x, m.y, m.x - s, m.y);
          c.quadraticCurveTo(m.x, m.y, m.x, m.y - s * 1.6);
          c.fill();
        }
        c.globalAlpha = 1;
        break;
      }
      case 'infall': {
        const { x: hx, y: hy, r: hr } = this.hole;
        const warm = this.dot('#fff2dc', 'rgba(255,150,90,0.5)');
        const cool = this.dot('#efe4ff', 'rgba(160,110,255,0.5)');
        const tilt = -0.12, ct = Math.cos(tilt), st = Math.sin(tilt);
        for (const m of this.list) {
          // closer in, faster round and faster down
          const q = hr / m.d;
          m.a += dt * (calm ? 0.25 : 0.9) * q * Math.sqrt(q) * 3;
          m.d -= dt * (calm ? 2 : 6) * (0.4 + q * 2);
          if (m.d < hr * 1.08) Object.assign(m, this.spawn(false));
          const ex = Math.cos(m.a) * m.d, ey = Math.sin(m.a) * m.d * 0.22;
          const x = hx + ex * ct - ey * st, y = hy + ex * st + ey * ct;
          // nothing shows inside the shadow
          if (Math.hypot(x - hx, y - hy) < hr * 1.02) continue;
          c.globalAlpha = 0.35 + 0.65 * Math.min(1, q * 1.3);
          const s = m.r * 6 * (0.7 + q * 0.6);
          c.drawImage(q > 0.5 ? warm : cool, x - s / 2, y - s / 2, s, s);
        }
        c.globalAlpha = 1;
        break;
      }
    }
  }
}
