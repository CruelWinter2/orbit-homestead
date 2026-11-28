// The colony scene: a homestead under a glass dome on a small world. Static parts are painted
// once; residents, lights, steam and lanterns animate on top.
import { drawPilot } from './art';
import { INK, offscreen, rng, sparkle } from './sprites';

type Ctx = CanvasRenderingContext2D;

interface Place { id: string; name: string; x: number; y: number; w: number; locked?: boolean }
interface Resident {
  id: string; name: string; suit: string; x: number; y: number; dir: number; speed: number;
  pause: number; wave: number; minX: number; maxX: number; phase: number; say: string; sayFor: number;
}
interface Lantern { x: number; y: number; phase: number; speed: number; hue: string }
interface Steam { x: number; y: number; r: number; life: number }

const LINES: Record<string, string[]> = {
  zib: ['What a view!', 'Hi pilot!', 'Have you seen my space slippers?'],
  pip: ['Beep. Systems nominal.', 'That dock needs oiling.', 'Calibrating... done!'],
  mora: ['Back in my day...', 'Fly safe out there.', 'Good haul today.'],
  quill: ['Stars are aligned.', 'I charted a new route!', 'Mm, ink tea.'],
  grizz: ['Honey rations?', 'Grr... in a friendly way.', 'Nice goggles, right?'],
  lumi: ['Everything sparkles here.', 'Shine on!', 'I feel glowy.'],
  vex: ['Fastest ship in the belt.', 'Race you later!', 'Too easy.'],
  navigator: ['The void remembers.', 'Patience, pilot.', 'All paths return home.'],
};
const NAMES: Record<string, string> = {
  zib: 'Zib', pip: 'Pip-9', mora: 'Mora', quill: 'Quill', grizz: 'Grizz', lumi: 'Lumi', vex: 'Vex', navigator: 'The Navigator',
};
const SUITS = ['#ff9f43', '#4ecdc4', '#c49bff', '#ff7ac6', '#ffd166', '#7fd6ff', '#8ee07a', '#ff6b6b'];

export class ColonyScene {
  private c: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private bg: HTMLCanvasElement | null = null;
  private time = 0;
  private residents: Resident[] = [];
  private lanterns: Lantern[] = [];
  private steam: Steam[] = [];
  private places: Place[] = [];
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Ondra stands at her depot counter; the page asks where to draw her bubble.
  ondra = { x: 0, y: 0 };
  rationReady = false;
  onFeed: (line: string) => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private ground: () => { top: number; bottom: number }) {
    this.c = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.layout();
    this.bg = this.paintBackground();
  }

  private groundY() {
    const g = this.ground();
    return g.top + (g.bottom - g.top) * 0.5;
  }

  private pathY() {
    const g = this.ground();
    return g.top + (g.bottom - g.top) * 0.78;
  }

  private layout() {
    const gy = this.groundY();
    const w = this.w;
    this.places = [
      { id: 'greenhouse', name: 'Greenhouse', x: w * 0.15, y: gy, w: w * 0.27, locked: true },
      { id: 'depot', name: 'Supply Depot', x: w * 0.5, y: gy, w: w * 0.34 },
      { id: 'cantina', name: 'Cantina', x: w * 0.85, y: gy, w: w * 0.28 },
    ];
    const depot = this.places[1];
    // Ondra stands at a counter in front of her depot, to the left of the door.
    this.ondra = { x: depot.x - depot.w * 0.28, y: gy + 40 };
    this.lanterns = Array.from({ length: 7 }, (_, i) => ({
      x: w * (0.08 + i * 0.14), y: gy - 60 - (i % 3) * 22, phase: i * 1.3, speed: 0.6 + (i % 3) * 0.2,
      hue: ['#ffd166', '#ff9f6b', '#9ff0ff'][i % 3],
    }));
  }

  // Residents are the pilots the player owns (Zib from the start).
  setResidents(ids: string[]) {
    const have = new Set(this.residents.map((r) => r.id));
    const want = new Set(ids);
    this.residents = this.residents.filter((r) => want.has(r.id));
    ids.forEach((id, i) => {
      if (have.has(id)) return;
      const span = this.w || 390;
      const minX = span * (0.06 + (i % 3) * 0.08);
      const maxX = span * (0.94 - (i % 2) * 0.1);
      this.residents.push({
        id, name: NAMES[id] ?? id, suit: SUITS[i % SUITS.length],
        x: minX + Math.random() * (maxX - minX), y: 0, dir: Math.random() < 0.5 ? -1 : 1,
        speed: 18 + Math.random() * 14, pause: Math.random() * 3, wave: 0, minX, maxX,
        phase: Math.random() * 6, say: '', sayFor: 0,
      });
    });
  }

  // Which resident or place (if any) is at a tapped point.
  hit(x: number, y: number): 'ondra' | null {
    if (Math.abs(x - this.ondra.x) < 40 && y > this.ondra.y - 100 && y < this.ondra.y + 20) return 'ondra';
    return null;
  }

  private paintBackground(): HTMLCanvasElement {
    const { w, h } = this;
    const { c: cv, g } = offscreen(w, h, this.dpr);
    const r = rng(42);
    const gy = this.groundY();

    // sky through the dome: deep blue to a warm dusk glow at the horizon
    const sky = g.createLinearGradient(0, 0, 0, gy);
    sky.addColorStop(0, '#1b1450');
    sky.addColorStop(0.6, '#3a2f7a');
    sky.addColorStop(1, '#ff9f7a');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, gy + 10);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.6})`;
      g.beginPath();
      g.arc(r() * w, r() * gy * 0.8, 0.5 + r() * 1.1, 0, Math.PI * 2);
      g.fill();
    }
    // the asteroid belt far away: a faint band of tiny rocks
    g.save();
    g.globalAlpha = 0.55;
    for (let i = 0; i < 70; i++) {
      const x = r() * w;
      const y = gy * (0.32 + Math.sin(x / w * Math.PI) * -0.08) + (r() - 0.5) * 14;
      g.fillStyle = r() < 0.5 ? '#8a7aa8' : '#6b5c8a';
      g.beginPath();
      g.arc(x, y, 1 + r() * 2.2, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    // a big ringed planet low in the sky
    const px = w * 0.82;
    const py = gy * 0.42;
    const pr = Math.min(w, h) * 0.13;
    g.save();
    g.beginPath();
    g.ellipse(px, py, pr * 1.9, pr * 0.42, -0.25, Math.PI, Math.PI * 2);
    g.strokeStyle = 'rgba(255,217,138,0.7)';
    g.lineWidth = pr * 0.12;
    g.stroke();
    const pg = g.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
    pg.addColorStop(0, '#ffe1c4');
    pg.addColorStop(0.5, '#ff9f6b');
    pg.addColorStop(1, '#c2504a');
    g.fillStyle = pg;
    g.beginPath();
    g.arc(px, py, pr, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.beginPath();
    g.ellipse(px, py, pr * 1.9, pr * 0.42, -0.25, 0, Math.PI);
    g.strokeStyle = 'rgba(255,217,138,0.85)';
    g.lineWidth = pr * 0.12;
    g.stroke();
    g.restore();

    // the dome's glass: a soft arc and highlights
    g.save();
    g.strokeStyle = 'rgba(190,235,255,0.35)';
    g.lineWidth = 6;
    g.beginPath();
    g.ellipse(w / 2, gy + 30, w * 0.75, gy * 1.05, 0, Math.PI, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(190,235,255,0.14)';
    g.lineWidth = 2;
    for (let k = 1; k < 5; k++) {
      g.beginPath();
      g.ellipse(w / 2, gy + 30, w * 0.75 * (k / 5), gy * 1.05, 0, Math.PI, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.beginPath();
    g.ellipse(w * 0.3, gy * 0.35, w * 0.08, gy * 0.22, -0.5, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // ground: terraformed meadow with a winding path
    const gg = g.createLinearGradient(0, gy, 0, h);
    gg.addColorStop(0, '#7ec97a');
    gg.addColorStop(0.5, '#5aa86a');
    gg.addColorStop(1, '#3f7f5a');
    g.fillStyle = gg;
    g.beginPath();
    g.moveTo(0, gy + 6);
    g.quadraticCurveTo(w / 2, gy - 14, w, gy + 6);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, gy + 6);
    g.quadraticCurveTo(w / 2, gy - 14, w, gy + 6);
    g.stroke();
    const py2 = this.pathY();
    g.fillStyle = '#e8d3a8';
    g.beginPath();
    g.moveTo(0, py2 - 14);
    g.bezierCurveTo(w * 0.3, py2 - 26, w * 0.6, py2 + 4, w, py2 - 16);
    g.lineTo(w, py2 + 16);
    g.bezierCurveTo(w * 0.6, py2 + 34, w * 0.3, py2 + 6, 0, py2 + 16);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.45)';
    g.lineWidth = 2;
    g.stroke();
    // grass tufts and little flowers
    for (let i = 0; i < 60; i++) {
      const x = r() * w;
      const y = gy + 16 + r() * (h - gy - 20);
      if (Math.abs(y - py2) < 22) continue;
      g.strokeStyle = 'rgba(40,90,50,0.6)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 2, y - 6);
      g.moveTo(x, y);
      g.lineTo(x + 2, y - 6);
      g.stroke();
      if (r() < 0.3) {
        g.fillStyle = ['#ffd166', '#ff7ac6', '#ffffff', '#c49bff'][Math.floor(r() * 4)];
        g.beginPath();
        g.arc(x, y - 7, 2, 0, Math.PI * 2);
        g.fill();
      }
    }

    for (const p of this.places) this.paintPlace(g, p);
    this.paintProps(g, r);
    return cv;
  }

  private paintPlace(g: Ctx, p: Place) {
    const x = p.x - p.w / 2;
    const base = p.y + 4;
    const hgt = p.w * 0.62;
    g.lineJoin = 'round';
    if (p.id === 'greenhouse') {
      // glass dome on a stone ring, with plants inside, roped off for now
      g.fillStyle = '#9aa1b5';
      g.beginPath();
      g.roundRect(x, base - 12, p.w, 14, 6);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.stroke();
      g.save();
      g.beginPath();
      g.ellipse(p.x, base - 12, p.w / 2, hgt, 0, Math.PI, Math.PI * 2);
      g.closePath();
      g.fillStyle = 'rgba(190,240,255,0.35)';
      g.fill();
      g.clip();
      for (let i = 0; i < 6; i++) {
        const lx = x + p.w * (0.15 + i * 0.14);
        g.fillStyle = i % 2 ? '#5aa86a' : '#3f8f5a';
        g.beginPath();
        g.ellipse(lx, base - 22, 8, 16, (i - 3) * 0.15, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
      g.beginPath();
      g.ellipse(p.x, base - 12, p.w / 2, hgt, 0, Math.PI, Math.PI * 2);
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.stroke();
      for (let k = -1; k <= 1; k++) {
        g.beginPath();
        g.ellipse(p.x, base - 12, (p.w / 2) * Math.abs(k * 0.55 || 0.01), hgt, 0, Math.PI, Math.PI * 2);
        g.strokeStyle = 'rgba(29,20,51,0.35)';
        g.lineWidth = 1.5;
        g.stroke();
      }
      // "soon" sign
      g.fillStyle = '#c98a4a';
      g.fillRect(p.x - 2, base - 6, 4, 22);
      g.beginPath();
      g.roundRect(p.x - 26, base - 2, 52, 18, 5);
      g.fillStyle = '#fff1cf';
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = INK;
      g.font = "12px 'Lilita One', sans-serif";
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('SOON', p.x, base + 7);
      return;
    }
    // a chunky prefab building
    const roof = p.id === 'depot' ? '#4ecdc4' : '#ff7a5a';
    const wall = p.id === 'depot' ? '#f2e3c6' : '#ffe1b0';
    g.fillStyle = wall;
    g.beginPath();
    g.roundRect(x, base - hgt, p.w, hgt, 10);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = roof;
    g.beginPath();
    g.roundRect(x - 6, base - hgt - 12, p.w + 12, 18, 8);
    g.fill();
    g.stroke();
    // windows (lit in the animation layer) and a door
    g.fillStyle = '#3a3150';
    g.beginPath();
    g.roundRect(p.x - 10, base - 30, 20, 30, [8, 8, 0, 0]);
    g.fill();
    g.stroke();
    // sign
    g.beginPath();
    g.roundRect(p.x - p.w * 0.38, base - hgt + 4, p.w * 0.76, 18, 6);
    g.fillStyle = INK;
    g.fill();
    g.fillStyle = p.id === 'depot' ? '#9ff0ff' : '#ffd166';
    g.font = "12px 'Lilita One', sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(p.id === 'depot' ? 'SUPPLY DEPOT' : 'CANTINA', p.x, base - hgt + 13);
    if (p.id === 'depot') {
      // crates and the counter Ondra stands at
      for (const [cx, cy, s] of [[x + p.w * 0.86, base - 12, 14], [x + p.w * 0.96, base - 12, 12], [x + p.w * 0.9, base - 24, 11]] as [number, number, number][]) {
        g.fillStyle = '#c98a4a';
        g.fillRect(cx - s / 2, cy - s / 2, s, s);
        g.strokeStyle = INK;
        g.lineWidth = 2;
        g.strokeRect(cx - s / 2, cy - s / 2, s, s);
        g.beginPath();
        g.moveTo(cx - s / 2, cy - s / 2);
        g.lineTo(cx + s / 2, cy + s / 2);
        g.stroke();
      }
    } else {
      // cantina awning
      g.fillStyle = '#ff7a5a';
      g.beginPath();
      g.moveTo(x - 4, base - hgt * 0.55);
      for (let i = 0; i <= 6; i++) g.quadraticCurveTo(x - 4 + (i + 0.5) * (p.w + 8) / 7, base - hgt * 0.55 + 10, x - 4 + (i + 1) * (p.w + 8) / 7, base - hgt * 0.55);
      g.lineTo(x - 4, base - hgt * 0.55);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
    }
  }

  // Lamp posts along the path, benches and a little parked rover fill the meadow.
  private paintProps(g: Ctx, r: () => number) {
    const w = this.w;
    const py = this.pathY();
    const gy = this.groundY();
    for (const lx of [w * 0.06, w * 0.38, w * 0.7]) {
      const ly = py - 22;
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.fillStyle = '#5f6878';
      g.beginPath();
      g.roundRect(lx - 3, ly - 54, 6, 56, 3);
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(lx, ly - 60, 9, 0, Math.PI * 2);
      g.fillStyle = '#fff1a8';
      g.fill();
      g.stroke();
      const glow = g.createRadialGradient(lx, ly - 60, 0, lx, ly - 60, 34);
      glow.addColorStop(0, 'rgba(255,241,168,0.45)');
      glow.addColorStop(1, 'rgba(255,241,168,0)');
      g.fillStyle = glow;
      g.fillRect(lx - 34, ly - 94, 68, 68);
    }
    // benches
    for (const bx of [w * 0.22, w * 0.86]) {
      const by = py + 54;
      g.fillStyle = '#c98a4a';
      g.strokeStyle = INK;
      g.lineWidth = 2.5;
      g.beginPath();
      g.roundRect(bx - 26, by - 14, 52, 7, 3);
      g.fill();
      g.stroke();
      g.beginPath();
      g.roundRect(bx - 26, by - 4, 52, 7, 3);
      g.fill();
      g.stroke();
      g.fillStyle = '#5f6878';
      g.fillRect(bx - 22, by + 3, 4, 9);
      g.fillRect(bx + 18, by + 3, 4, 9);
    }
    // parked rover
    const rx = w * 0.58;
    const ry = py + 66;
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.roundRect(rx - 30, ry - 22, 60, 22, 8);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#7fe3ff';
    g.beginPath();
    g.roundRect(rx - 14, ry - 34, 28, 14, 6);
    g.fill();
    g.stroke();
    for (const wx of [rx - 18, rx + 18]) {
      g.fillStyle = '#3a3150';
      g.beginPath();
      g.arc(wx, ry + 2, 8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#9aa1b5';
      g.beginPath();
      g.arc(wx, ry + 2, 3, 0, Math.PI * 2);
      g.fill();
    }
    // a few rocks and flower beds near the buildings
    for (let i = 0; i < 8; i++) {
      const x = r() * w;
      const y = gy + 24 + r() * 30;
      g.fillStyle = '#9aa1b5';
      g.beginPath();
      g.ellipse(x, y, 6 + r() * 6, 4 + r() * 3, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(29,20,51,0.6)';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  draw(dt: number) {
    if (!this.bg) this.resize();
    if (!this.bg) return;
    this.time += dt;
    const c = this.c;
    c.drawImage(this.bg, 0, 0, this.w, this.h);
    this.drawWindows();
    this.drawSteam(dt);
    this.drawLanterns();
    this.drawTwinkle();
    this.drawOndra();
    this.drawResidents(dt);
  }

  private drawTwinkle() {
    const gy = this.groundY();
    for (let i = 0; i < 8; i++) {
      const a = 0.3 + 0.7 * Math.abs(Math.sin(this.time * 1.1 + i * 2.1));
      this.c.globalAlpha = this.reduceMotion ? 0.7 : a;
      sparkle(this.c, ((i * 97) % 100) / 100 * this.w, ((i * 53) % 60) / 100 * gy * 0.7 + 10, 2.2, '#fff8e0');
    }
    this.c.globalAlpha = 1;
  }

  private drawWindows() {
    const c = this.c;
    for (const p of this.places) {
      if (p.id === 'greenhouse') continue;
      const hgt = p.w * 0.62;
      const base = p.y + 4;
      for (const side of [-1, 1]) {
        const wx = p.x + side * p.w * 0.3;
        const wy = base - hgt * 0.62;
        const flick = this.reduceMotion ? 1 : 0.85 + 0.15 * Math.sin(this.time * 3 + wx);
        c.fillStyle = `rgba(255,215,120,${flick})`;
        c.beginPath();
        c.roundRect(wx - 9, wy - 8, 18, 16, 4);
        c.fill();
        c.strokeStyle = INK;
        c.lineWidth = 2.5;
        c.stroke();
        const glow = c.createRadialGradient(wx, wy, 0, wx, wy, 26);
        glow.addColorStop(0, 'rgba(255,215,120,0.25)');
        glow.addColorStop(1, 'rgba(255,215,120,0)');
        c.fillStyle = glow;
        c.fillRect(wx - 26, wy - 26, 52, 52);
      }
    }
  }

  private drawSteam(dt: number) {
    const cantina = this.places[2];
    if (!cantina) return;
    if (!this.reduceMotion && Math.random() < dt * 2.5) {
      this.steam.push({ x: cantina.x + cantina.w * 0.3, y: cantina.y - cantina.w * 0.62 - 14, r: 4, life: 2.4 });
    }
    const c = this.c;
    for (const s of this.steam) {
      s.y -= dt * 16;
      s.x += Math.sin(this.time * 2 + s.y) * dt * 6;
      s.r += dt * 4;
      s.life -= dt;
      c.globalAlpha = Math.max(0, s.life / 2.4) * 0.6;
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    this.steam = this.steam.filter((s) => s.life > 0);
  }

  private drawLanterns() {
    const c = this.c;
    for (const l of this.lanterns) {
      const y = l.y + (this.reduceMotion ? 0 : Math.sin(this.time * l.speed + l.phase) * 6);
      const glow = c.createRadialGradient(l.x, y, 0, l.x, y, 20);
      glow.addColorStop(0, l.hue);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = 0.45;
      c.fillStyle = glow;
      c.fillRect(l.x - 20, y - 20, 40, 40);
      c.globalAlpha = 1;
      c.fillStyle = l.hue;
      c.beginPath();
      c.roundRect(l.x - 5, y - 7, 10, 13, 4);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.stroke();
    }
  }

  private body(x: number, y: number, suit: string, step: number, wave: number, faceId: string) {
    const c = this.c;
    // legs
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x - 4, y - 10);
    c.lineTo(x - 4 + Math.sin(step) * 3, y);
    c.moveTo(x + 4, y - 10);
    c.lineTo(x + 4 - Math.sin(step) * 3, y);
    c.stroke();
    // body
    c.fillStyle = suit;
    c.beginPath();
    c.roundRect(x - 9, y - 30, 18, 22, 8);
    c.fill();
    c.lineWidth = 2.5;
    c.stroke();
    // waving arm
    c.lineWidth = 3.5;
    c.beginPath();
    c.moveTo(x + 8, y - 24);
    c.lineTo(x + 15, y - 24 - (wave > 0 ? 10 + Math.sin(this.time * 12) * 3 : -6));
    c.stroke();
    drawPilot(c, faceId, x, y - 40, 11);
  }

  private person(x: number, y: number, suit: string, step: number, wave: number, faceId: string, scale: number) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    this.body(0, 0, suit, step, wave, faceId);
    c.restore();
  }

  private drawOndra() {
    const { x, y } = this.ondra;
    // counter in front of her
    const c = this.c;
    this.person(x, y, '#2a9d8f', 0, 0, 'ondra', 1.3);
    c.fillStyle = '#a3865f';
    c.beginPath();
    c.roundRect(x - 34, y - 24, 68, 24, 5);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    c.stroke();
    if (this.rationReady) {
      const bob = this.reduceMotion ? 0 : Math.sin(this.time * 4) * 3;
      const by = y - 92 + bob;
      c.save();
      c.shadowColor = '#5ae0ff';
      c.shadowBlur = 14;
      c.fillStyle = '#5ae0ff';
      c.beginPath();
      c.arc(x, by, 10, 0, Math.PI * 2);
      c.fill();
      c.restore();
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, by, 10, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = INK;
      c.font = "14px 'Lilita One', sans-serif";
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('!', x, by + 1);
    }
  }

  private drawResidents(dt: number) {
    const py = this.pathY();
    for (const r of this.residents) {
      if (r.pause > 0) {
        r.pause -= dt;
        r.wave = Math.max(0, r.wave - dt);
        r.sayFor = Math.max(0, r.sayFor - dt);
      } else if (!this.reduceMotion) {
        r.x += r.dir * r.speed * dt;
        if (r.x < r.minX || r.x > r.maxX) {
          r.dir *= -1;
          r.x = Math.max(r.minX, Math.min(r.maxX, r.x));
        }
        if (Math.random() < dt * 0.25) {
          r.pause = 2 + Math.random() * 3;
          if (Math.random() < 0.5) r.wave = 1.2;
          else {
            const lines = LINES[r.id] ?? ['Hello!'];
            r.say = lines[Math.floor(Math.random() * lines.length)];
            r.sayFor = 2.6;
            this.onFeed(`${r.name}: "${r.say}"`);
          }
        }
      }
      const yy = py + 8 + Math.sin(r.phase) * 6;
      const step = r.pause > 0 ? 0 : this.time * 9;
      this.c.save();
      if (r.dir < 0) {
        this.c.translate(r.x * 2, 0);
        this.c.scale(-1, 1);
      }
      this.person(r.x, yy - (r.pause > 0 ? 0 : Math.abs(Math.sin(step)) * 2), r.suit, step, r.wave, r.id, 1.35);
      this.c.restore();
      if (r.sayFor > 0) this.bubble(r.x, yy - 82, r.say);
    }
  }

  private bubble(x: number, y: number, text: string) {
    const c = this.c;
    c.font = "12px 'Fredoka', sans-serif";
    const tw = c.measureText(text).width + 16;
    const bx = Math.max(6, Math.min(this.w - tw - 6, x - tw / 2));
    c.fillStyle = '#ffffff';
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(bx, y - 22, tw, 22, 9);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(x - 4, y);
    c.lineTo(x, y + 6);
    c.lineTo(x + 4, y);
    c.fill();
    c.fillStyle = INK;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(text, bx + 8, y - 11);
  }
}
