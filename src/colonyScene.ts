// The colony: a wide panorama under a glass dome that the player swipes along. It is three
// districts wide (greenhouse, town centre, leisure). The world is painted once; the sky
// scrolls slower than the ground for depth; residents, lights, steam and water animate on top.
import { drawPilot } from './art';
import { INK, offscreen, rng, sparkle } from './sprites';

type Ctx = CanvasRenderingContext2D;

export interface District { id: string; name: string; about: string }

export const DISTRICTS: District[] = [
  { id: 'garden', name: 'Greenhouse District', about: 'The greenhouse dome, a gardening shed and the pond.' },
  { id: 'centre', name: 'Town Centre', about: "Ondra's Supply Depot, the plaza and its fountain." },
  { id: 'leisure', name: 'Leisure District', about: 'The Cantina, residents’ homes and, at the far edge, the docks.' },
];

export type Hit = 'ondra' | 'greenhouse' | 'docks' | null;

interface Resident {
  id: string; name: string; suit: string; x: number; dir: number; speed: number;
  pause: number; wave: number; minX: number; maxX: number; lane: number; say: string; sayFor: number;
}
interface Lantern { x: number; y: number; phase: number; speed: number; hue: string }
interface Puff { x: number; y: number; r: number; life: number; max: number; vy: number; vx: number; color: string }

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
  private world: HTMLCanvasElement | null = null;
  private sky: HTMLCanvasElement | null = null;
  private time = 0;
  private residents: Resident[] = [];
  private lanterns: Lantern[] = [];
  private puffs: Puff[] = [];
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Camera (left edge of the view, in world px) and its motion.
  cam = 0;
  private vel = 0;
  private target: number | null = null;
  private drag: { x: number; cam: number; t: number; moved: boolean } | null = null;

  // World positions of things the page needs to know about.
  private spots = { ondra: { x: 0, y: 0 }, greenhouse: { x: 0, y: 0, r: 0 }, docks: { x: 0, y: 0 }, fountain: { x: 0, y: 0 } };
  rationReady = false;
  onFeed: (line: string) => void = () => {};
  onDistrict: (i: number) => void = () => {};
  onTap: (hit: Hit, screenX: number, screenY: number) => void = () => {};
  onPan: () => void = () => {};
  private lastDistrict = -1;

  constructor(private canvas: HTMLCanvasElement, private ground: () => { top: number; bottom: number }) {
    this.c = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', () => (this.drag = null));
  }

  get worldW() {
    return this.w * DISTRICTS.length;
  }

  district(): number {
    return Math.max(0, Math.min(DISTRICTS.length - 1, Math.round(this.cam / (this.w || 1))));
  }

  goTo(i: number) {
    this.target = Math.max(0, Math.min(DISTRICTS.length - 1, i)) * this.w;
    this.vel = 0;
  }

  jumpTo(i: number) {
    this.cam = Math.max(0, Math.min(DISTRICTS.length - 1, i)) * this.w;
    this.target = null;
    this.vel = 0;
  }

  // Screen position of Ondra (for her speech bubble).
  ondraScreen() {
    return { x: this.spots.ondra.x - this.cam, y: this.spots.ondra.y };
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const district = this.w ? this.district() : 1;
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.cam = district * this.w;
    this.layout();
    this.sky = this.paintSky();
    this.world = this.paintWorld();
    for (const res of this.residents) this.spread(res, this.residents.indexOf(res));
  }

  private groundY() {
    const g = this.ground();
    return g.top + (g.bottom - g.top) * 0.5;
  }

  private pathY() {
    const g = this.ground();
    return g.top + (g.bottom - g.top) * 0.8;
  }

  private layout() {
    const w = this.w;
    const gy = this.groundY();
    this.spots.greenhouse = { x: w * 0.5, y: gy, r: w * 0.36 };
    this.spots.ondra = { x: w * 1.3, y: gy + 40 };
    this.spots.fountain = { x: w * 1.74, y: this.pathY() + 70 };
    this.spots.docks = { x: w * 2.86, y: gy };
    this.lanterns = Array.from({ length: 18 }, (_, i) => ({
      x: w * (0.06 + i * 0.165), y: gy - 70 - (i % 3) * 24, phase: i * 1.3, speed: 0.6 + (i % 3) * 0.2,
      hue: ['#ffd166', '#ff9f6b', '#9ff0ff'][i % 3],
    }));
  }

  // ------------------------------------------------------------ input
  private down(e: PointerEvent) {
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = { x: e.clientX, cam: this.cam, t: performance.now(), moved: false };
    this.vel = 0;
    this.target = null;
  }

  private move(e: PointerEvent) {
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x;
    if (Math.abs(dx) > 8) this.drag.moved = true;
    if (!this.drag.moved) return;
    const before = this.cam;
    this.cam = this.clamp(this.drag.cam - dx);
    const now = performance.now();
    const dt = Math.max(1, now - this.drag.t) / 1000;
    this.vel = (this.cam - before) / dt;
    this.drag.t = now;
    this.onPan();
  }

  private up(e: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (!d.moved) {
      const r = this.canvas.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      this.onTap(this.hit(sx + this.cam, sy), sx, sy);
      return;
    }
    // A flick carries on; then settle on the nearest district.
    const projected = this.cam + this.vel * 0.25;
    this.goTo(Math.round(projected / this.w));
  }

  private clamp(x: number) {
    return Math.max(0, Math.min(this.worldW - this.w, x));
  }

  private hit(x: number, y: number): Hit {
    const o = this.spots.ondra;
    if (Math.abs(x - o.x) < 42 && y > o.y - 110 && y < o.y + 20) return 'ondra';
    const g = this.spots.greenhouse;
    if (Math.abs(x - g.x) < g.r && y > g.y - g.r * 1.1 && y < g.y + 20) return 'greenhouse';
    const dk = this.spots.docks;
    if (Math.abs(x - dk.x) < this.w * 0.16 && y > dk.y - 60 && y < dk.y + 50) return 'docks';
    return null;
  }

  // ------------------------------------------------------------ residents
  // Residents are the pilots the player owns (Zib from the start); they wander the whole colony.
  setResidents(ids: string[]) {
    const have = new Set(this.residents.map((r) => r.id));
    const want = new Set(ids);
    this.residents = this.residents.filter((r) => want.has(r.id));
    ids.forEach((id, i) => {
      if (have.has(id)) return;
      const r: Resident = {
        id, name: NAMES[id] ?? id, suit: SUITS[i % SUITS.length], x: 0, dir: Math.random() < 0.5 ? -1 : 1,
        speed: 18 + Math.random() * 14, pause: Math.random() * 3, wave: 0, minX: 0, maxX: 0,
        lane: (i % 3) * 10, say: '', sayFor: 0,
      };
      this.spread(r, i);
      this.residents.push(r);
    });
  }

  // Each resident has a home stretch of about one and a half districts, so every district has people.
  private spread(r: Resident, i: number) {
    const span = this.w || 390;
    const homes = [1.1, 1.8, 0.5, 2.4, 1.4, 0.9, 2.1, 1.6];
    const centre = span * homes[i % homes.length];
    r.minX = Math.max(span * 0.05, centre - span * 0.75);
    r.maxX = Math.min(span * DISTRICTS.length - span * 0.05, centre + span * 0.75);
    if (!r.x || r.x < r.minX || r.x > r.maxX) r.x = centre + (Math.random() - 0.5) * span * 0.4;
  }

  // ------------------------------------------------------------ painting (once per resize)
  private paintSky(): HTMLCanvasElement {
    const w = this.w * 1.8;
    const gy = this.groundY();
    const { c: cv, g } = offscreen(w, gy + 20, this.dpr);
    const r = rng(42);
    const sky = g.createLinearGradient(0, 0, 0, gy);
    sky.addColorStop(0, '#1b1450');
    sky.addColorStop(0.6, '#3a2f7a');
    sky.addColorStop(1, '#ff9f7a');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, gy + 20);
    for (let i = 0; i < 200; i++) {
      g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.6})`;
      g.beginPath();
      g.arc(r() * w, r() * gy * 0.8, 0.5 + r() * 1.1, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 0.55;
    for (let i = 0; i < 140; i++) {
      const x = r() * w;
      const y = gy * (0.32 - Math.sin((x / w) * Math.PI) * 0.08) + (r() - 0.5) * 14;
      g.fillStyle = r() < 0.5 ? '#8a7aa8' : '#6b5c8a';
      g.beginPath();
      g.arc(x, y, 1 + r() * 2.2, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    ringedPlanet(g, w * 0.62, gy * 0.42, Math.min(this.w, this.h) * 0.14);
    // a small moon further along
    g.fillStyle = '#c7d3e8';
    g.beginPath();
    g.arc(w * 0.18, gy * 0.22, Math.min(this.w, this.h) * 0.04, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
    return cv;
  }

  private paintWorld(): HTMLCanvasElement {
    const w = this.worldW;
    const sw = this.w;
    const h = this.h;
    const gy = this.groundY();
    const py = this.pathY();
    const { c: cv, g } = offscreen(w, h, this.dpr);
    const r = rng(7);
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // dome ribs (the sky itself is drawn separately)
    g.strokeStyle = 'rgba(190,235,255,0.22)';
    g.lineWidth = 3;
    for (let k = 0; k <= DISTRICTS.length * 2; k++) {
      const x = (k / (DISTRICTS.length * 2)) * w;
      g.beginPath();
      g.moveTo(x, gy);
      g.quadraticCurveTo(x + sw * 0.12, gy * 0.4, x + sw * 0.3, 0);
      g.stroke();
    }
    g.strokeStyle = 'rgba(190,235,255,0.14)';
    g.lineWidth = 2;
    for (const yy of [gy * 0.25, gy * 0.55]) {
      g.beginPath();
      g.moveTo(0, yy);
      g.lineTo(w, yy);
      g.stroke();
    }

    // rolling meadow
    const gg = g.createLinearGradient(0, gy, 0, h);
    gg.addColorStop(0, '#7ec97a');
    gg.addColorStop(0.5, '#5aa86a');
    gg.addColorStop(1, '#3f7f5a');
    g.fillStyle = gg;
    g.beginPath();
    g.moveTo(0, gy + 6);
    for (let i = 0; i < DISTRICTS.length * 2; i++) {
      const x0 = (i / (DISTRICTS.length * 2)) * w;
      const x1 = ((i + 1) / (DISTRICTS.length * 2)) * w;
      g.quadraticCurveTo((x0 + x1) / 2, gy - 10 - (i % 2) * 8, x1, gy + 6);
    }
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();

    // the winding path that runs the whole colony
    g.fillStyle = '#e8d3a8';
    g.beginPath();
    g.moveTo(0, py - 14);
    for (let i = 0; i < DISTRICTS.length * 2; i++) {
      const x0 = (i / (DISTRICTS.length * 2)) * w;
      const x1 = ((i + 1) / (DISTRICTS.length * 2)) * w;
      g.quadraticCurveTo((x0 + x1) / 2, py - 14 + (i % 2 ? 12 : -12), x1, py - 14);
    }
    g.lineTo(w, py + 16);
    for (let i = DISTRICTS.length * 2; i > 0; i--) {
      const x0 = (i / (DISTRICTS.length * 2)) * w;
      const x1 = ((i - 1) / (DISTRICTS.length * 2)) * w;
      g.quadraticCurveTo((x0 + x1) / 2, py + 16 + (i % 2 ? -12 : 12), x1, py + 16);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.45)';
    g.lineWidth = 2;
    g.stroke();

    // grass tufts and flowers
    for (let i = 0; i < 220; i++) {
      const x = r() * w;
      const y = gy + 16 + r() * (h - gy - 20);
      if (Math.abs(y - py) < 24) continue;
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

    this.paintGarden(g, sw, gy, py, r);
    this.paintCentre(g, sw, gy, py);
    this.paintLeisure(g, sw, gy, py);
    for (let i = 0; i < 9; i++) lampPost(g, sw * (0.12 + i * 0.33), py - 22);
    return cv;
  }

  private paintGarden(g: Ctx, sw: number, gy: number, py: number, r: () => number) {
    const gh = this.spots.greenhouse;
    // the greenhouse dome: big glass with plants inside
    g.fillStyle = '#9aa1b5';
    g.beginPath();
    g.roundRect(gh.x - gh.r, gy - 8, gh.r * 2, 16, 7);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.save();
    g.beginPath();
    g.ellipse(gh.x, gy - 8, gh.r, gh.r * 0.95, 0, Math.PI, Math.PI * 2);
    g.closePath();
    const glass = g.createLinearGradient(0, gy - gh.r, 0, gy);
    glass.addColorStop(0, 'rgba(210,250,255,0.55)');
    glass.addColorStop(1, 'rgba(150,230,210,0.35)');
    g.fillStyle = glass;
    g.fill();
    g.clip();
    for (let i = 0; i < 14; i++) {
      const lx = gh.x - gh.r * 0.85 + (i / 13) * gh.r * 1.7;
      const tall = 18 + (i % 4) * 10;
      g.fillStyle = ['#3f8f5a', '#5aa86a', '#2f7a4a'][i % 3];
      g.beginPath();
      g.ellipse(lx, gy - 10 - tall / 2, 9, tall, (i - 7) * 0.06, 0, Math.PI * 2);
      g.fill();
      if (i % 3 === 0) {
        g.fillStyle = ['#ff7ac6', '#ffd166', '#c49bff'][i % 3 === 0 ? (i / 3) % 3 : 0];
        g.beginPath();
        g.arc(lx, gy - 14 - tall, 5, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.fillStyle = 'rgba(255,255,255,0.3)';
    g.beginPath();
    g.ellipse(gh.x - gh.r * 0.45, gy - gh.r * 0.6, gh.r * 0.12, gh.r * 0.3, -0.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 3.5;
    g.beginPath();
    g.ellipse(gh.x, gy - 8, gh.r, gh.r * 0.95, 0, Math.PI, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(29,20,51,0.35)';
    g.lineWidth = 1.8;
    for (const k of [0.35, 0.7]) {
      g.beginPath();
      g.ellipse(gh.x, gy - 8, gh.r * k, gh.r * 0.95, 0, Math.PI, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.ellipse(gh.x, gy - 8, gh.r, gh.r * 0.45, 0, Math.PI, Math.PI * 2);
    g.stroke();
    // door
    g.fillStyle = 'rgba(58,49,80,0.85)';
    g.beginPath();
    g.roundRect(gh.x - 14, gy - 44, 28, 36, [12, 12, 0, 0]);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
    sign(g, gh.x, gy - gh.r * 0.95 - 6, 'GREENHOUSE', '#8dff8a');

    // gardening shed
    const sx = sw * 0.9;
    house(g, sx, gy + 2, sw * 0.16, '#c98a4a', '#e0c09a', false);
    // pond with lily pads
    const px = sw * 0.24;
    const pyy = py + 70;
    g.fillStyle = '#5ab8e0';
    g.beginPath();
    g.ellipse(px, pyy, sw * 0.14, 16, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
    for (let i = 0; i < 4; i++) {
      g.fillStyle = '#5aa86a';
      g.beginPath();
      g.arc(px - sw * 0.08 + i * sw * 0.05, pyy + (i % 2 ? 4 : -4), 5, 0.3, Math.PI * 2);
      g.lineTo(px - sw * 0.08 + i * sw * 0.05, pyy + (i % 2 ? 4 : -4));
      g.fill();
    }
    // flower beds
    for (const fx of [sw * 0.72, sw * 0.58]) {
      g.fillStyle = '#8a5a3a';
      g.beginPath();
      g.roundRect(fx - 26, py + 46, 52, 14, 5);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      for (let i = 0; i < 5; i++) {
        g.fillStyle = ['#ff7ac6', '#ffd166', '#c49bff', '#ffffff', '#ff9f43'][i];
        g.beginPath();
        g.arc(fx - 20 + i * 10, py + 44 - r() * 4, 4, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  private paintCentre(g: Ctx, sw: number, gy: number, py: number) {
    // Ondra's Supply Depot
    const dx = sw * 1.48;
    const dw = sw * 0.5;
    building(g, dx, gy + 4, dw, '#f2e3c6', '#4ecdc4', 'SUPPLY DEPOT', '#9ff0ff');
    for (const [cx, cy, s] of [[dx + dw * 0.4, gy - 8, 18], [dx + dw * 0.52, gy - 8, 15], [dx + dw * 0.46, gy - 24, 14]] as [number, number, number][]) {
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
    // notice board
    const nx = sw * 1.08;
    g.fillStyle = '#8a5a3a';
    g.fillRect(nx - 3, gy - 30, 6, 44);
    g.fillRect(nx + 37, gy - 30, 6, 44);
    g.fillStyle = '#e0c09a';
    g.beginPath();
    g.roundRect(nx - 6, gy - 46, 52, 30, 4);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
    for (const [px, pyy, col] of [[nx + 2, gy - 42, '#fff'], [nx + 18, gy - 40, '#ffd166'], [nx + 30, gy - 43, '#9ff0ff']] as [number, number, string][]) {
      g.fillStyle = col;
      g.fillRect(px, pyy, 12, 16);
      g.strokeStyle = 'rgba(29,20,51,0.5)';
      g.lineWidth = 1;
      g.strokeRect(px, pyy, 12, 16);
    }
    // plaza with fountain
    const f = this.spots.fountain;
    g.fillStyle = '#d9cdb8';
    g.beginPath();
    g.ellipse(f.x, f.y + 4, sw * 0.24, 26, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.4)';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#b5c0cc';
    g.beginPath();
    g.ellipse(f.x, f.y, 44, 14, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#5ab8e0';
    g.beginPath();
    g.ellipse(f.x, f.y - 2, 36, 9, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#b5c0cc';
    g.beginPath();
    g.roundRect(f.x - 5, f.y - 34, 10, 32, 4);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
    // benches and a parked rover
    bench(g, sw * 1.48, py + 62);
    bench(g, sw * 1.98, py + 62);
    rover(g, sw * 1.2, py + 70);
  }

  private paintLeisure(g: Ctx, sw: number, gy: number, py: number) {
    // Cantina
    const cx = sw * 2.3;
    const cw = sw * 0.46;
    building(g, cx, gy + 4, cw, '#ffe1b0', '#ff7a5a', 'CANTINA', '#ffd166');
    g.fillStyle = '#ff7a5a';
    const ay = gy + 4 - cw * 0.62 * 0.55;
    g.beginPath();
    g.moveTo(cx - cw / 2 - 4, ay);
    for (let i = 0; i <= 7; i++) g.quadraticCurveTo(cx - cw / 2 - 4 + (i + 0.5) * (cw + 8) / 8, ay + 12, cx - cw / 2 - 4 + (i + 1) * (cw + 8) / 8, ay);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.stroke();
    // outdoor tables
    for (const tx of [cx - cw * 0.35, cx + cw * 0.38]) {
      g.fillStyle = '#c98a4a';
      g.beginPath();
      g.ellipse(tx, gy + 22, 16, 5, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      g.fillRect(tx - 2, gy + 22, 4, 12);
    }
    // residents' homes: round pods with porthole windows
    house(g, sw * 2.62, gy + 2, sw * 0.17, '#c49bff', '#f0e0ff', true);
    house(g, sw * 2.8, gy + 2, sw * 0.15, '#7fd6ff', '#e0f6ff', true);
    // the docks at the far edge: a landing pad with a beacon
    const dk = this.spots.docks;
    g.fillStyle = '#6b7685';
    g.beginPath();
    g.ellipse(dk.x + sw * 0.05, gy + 20, sw * 0.1, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.strokeStyle = '#ffd166';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(dk.x + sw * 0.05, gy + 20, sw * 0.06, 7, 0, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#5f6878';
    g.fillRect(dk.x - sw * 0.07, gy - 40, 6, 58);
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.strokeRect(dk.x - sw * 0.07, gy - 40, 6, 58);
    sign(g, dk.x + sw * 0.03, gy - 18, 'DOCKS SOON', '#ffd166');
    bench(g, sw * 2.45, py + 62);
  }

  // ------------------------------------------------------------ frame
  draw(dt: number) {
    if (!this.world) this.resize();
    if (!this.world || !this.sky) return;
    this.time += dt;
    // camera easing towards a district, or drifting after a flick
    if (!this.drag) {
      if (this.target !== null) {
        this.cam += (this.target - this.cam) * Math.min(1, dt * (this.reduceMotion ? 30 : 7));
        if (Math.abs(this.target - this.cam) < 0.5) {
          this.cam = this.target;
          this.target = null;
        }
        this.onPan();
      }
    }
    this.cam = this.clamp(this.cam);
    const d = this.district();
    if (d !== this.lastDistrict) {
      this.lastDistrict = d;
      this.onDistrict(d);
    }

    const c = this.c;
    c.drawImage(this.sky, -this.cam * 0.3, 0, this.sky.width / this.dpr, this.sky.height / this.dpr);
    this.drawTwinkle();
    c.save();
    c.translate(-this.cam, 0);
    c.drawImage(this.world, 0, 0, this.worldW, this.h);
    this.drawWindows();
    this.drawFountain(dt);
    this.drawLanterns();
    this.drawBeacon();
    this.drawOndra();
    this.drawResidents(dt);
    this.drawPuffs(dt);
    c.restore();
  }

  private visible(x: number, pad = 80) {
    return x > this.cam - pad && x < this.cam + this.w + pad;
  }

  private drawTwinkle() {
    const gy = this.groundY();
    for (let i = 0; i < 8; i++) {
      const a = 0.3 + 0.7 * Math.abs(Math.sin(this.time * 1.1 + i * 2.1));
      this.c.globalAlpha = this.reduceMotion ? 0.7 : a;
      sparkle(this.c, (((i * 97) % 100) / 100) * this.w, (((i * 53) % 60) / 100) * gy * 0.7 + 10, 2.2, '#fff8e0');
    }
    this.c.globalAlpha = 1;
  }

  private drawWindows() {
    const c = this.c;
    const gy = this.groundY();
    const wins: [number, number][] = [
      [this.w * 1.48 - this.w * 0.15, gy - this.w * 0.5 * 0.38], [this.w * 1.48 + this.w * 0.15, gy - this.w * 0.5 * 0.38],
      [this.w * 2.3 - this.w * 0.14, gy - this.w * 0.46 * 0.38], [this.w * 2.3 + this.w * 0.14, gy - this.w * 0.46 * 0.38],
      [this.w * 2.62, gy - this.w * 0.07], [this.w * 2.8, gy - this.w * 0.06], [this.w * 0.9, gy - this.w * 0.06],
    ];
    for (const [wx, wy] of wins) {
      if (!this.visible(wx)) continue;
      const flick = this.reduceMotion ? 1 : 0.85 + 0.15 * Math.sin(this.time * 3 + wx);
      const glow = c.createRadialGradient(wx, wy, 0, wx, wy, 30);
      glow.addColorStop(0, 'rgba(255,215,120,0.3)');
      glow.addColorStop(1, 'rgba(255,215,120,0)');
      c.fillStyle = glow;
      c.fillRect(wx - 30, wy - 30, 60, 60);
      c.fillStyle = `rgba(255,215,120,${flick})`;
      c.beginPath();
      c.roundRect(wx - 9, wy - 8, 18, 16, 5);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      c.stroke();
    }
    // cantina chimney steam
    const sx = this.w * 2.3 + this.w * 0.12;
    const sy = gy + 4 - this.w * 0.46 * 0.62 - 14;
    if (this.visible(sx) && !this.reduceMotion && Math.random() < 1 / 25) {
      this.puffs.push({ x: sx, y: sy, r: 4, life: 2.4, max: 2.4, vy: -16, vx: 3, color: '#ffffff' });
    }
  }

  private drawFountain(dt: number) {
    const f = this.spots.fountain;
    if (!this.visible(f.x)) return;
    if (!this.reduceMotion && Math.random() < dt * 30) {
      const a = (Math.random() - 0.5) * 1.6;
      this.puffs.push({ x: f.x, y: f.y - 34, r: 2.2, life: 0.9, max: 0.9, vy: -60 + Math.random() * 20, vx: Math.sin(a) * 30, color: '#bfeaff' });
    }
  }

  private drawLanterns() {
    const c = this.c;
    for (const l of this.lanterns) {
      if (!this.visible(l.x)) continue;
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

  private drawBeacon() {
    const dk = this.spots.docks;
    const x = dk.x - this.w * 0.07 + 3;
    if (!this.visible(x)) return;
    const on = this.reduceMotion || Math.sin(this.time * 4) > 0;
    const c = this.c;
    c.fillStyle = on ? '#ff5a5a' : '#6b2a2a';
    c.beginPath();
    c.arc(x, this.groundY() - 44, 6, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.stroke();
    if (on) {
      const glow = c.createRadialGradient(x, this.groundY() - 44, 0, x, this.groundY() - 44, 24);
      glow.addColorStop(0, 'rgba(255,90,90,0.5)');
      glow.addColorStop(1, 'rgba(255,90,90,0)');
      c.fillStyle = glow;
      c.fillRect(x - 24, this.groundY() - 68, 48, 48);
    }
  }

  private drawPuffs(dt: number) {
    const c = this.c;
    for (const p of this.puffs) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.color === '#bfeaff') p.vy += 120 * dt;
      else p.r += dt * 4;
      p.life -= dt;
      c.globalAlpha = Math.max(0, p.life / p.max) * 0.7;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    this.puffs = this.puffs.filter((p) => p.life > 0);
  }

  private body(x: number, y: number, suit: string, step: number, wave: number, faceId: string) {
    const c = this.c;
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x - 4, y - 10);
    c.lineTo(x - 4 + Math.sin(step) * 3, y);
    c.moveTo(x + 4, y - 10);
    c.lineTo(x + 4 - Math.sin(step) * 3, y);
    c.stroke();
    c.fillStyle = suit;
    c.beginPath();
    c.roundRect(x - 9, y - 30, 18, 22, 8);
    c.fill();
    c.lineWidth = 2.5;
    c.stroke();
    c.lineWidth = 3.5;
    c.beginPath();
    c.moveTo(x + 8, y - 24);
    c.lineTo(x + 15, y - 24 - (wave > 0 ? 10 + Math.sin(this.time * 12) * 3 : -6));
    c.stroke();
    drawPilot(c, faceId, x, y - 40, 11);
  }

  private person(x: number, y: number, suit: string, step: number, wave: number, faceId: string, scale: number, flip = false) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    c.scale(flip ? -scale : scale, scale);
    this.body(0, 0, suit, step, wave, faceId);
    c.restore();
  }

  private drawOndra() {
    const { x, y } = this.spots.ondra;
    if (!this.visible(x)) return;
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
      c.arc(x, by, 11, 0, Math.PI * 2);
      c.fill();
      c.restore();
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, by, 11, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = INK;
      c.font = "15px 'Lilita One', sans-serif";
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
            // only what's on screen goes into the "What's happening" feed
            if (this.visible(r.x, 0)) this.onFeed(`${r.name}: "${r.say}"`);
          }
        }
      }
      if (!this.visible(r.x)) continue;
      const yy = py + 8 + r.lane;
      const step = r.pause > 0 ? 0 : this.time * 9;
      this.person(r.x, yy - (r.pause > 0 ? 0 : Math.abs(Math.sin(step)) * 2), r.suit, step, r.wave, r.id, 1.35, r.dir < 0);
      if (r.sayFor > 0) this.bubble(r.x, yy - 82, r.say);
    }
  }

  private bubble(x: number, y: number, text: string) {
    const c = this.c;
    c.font = "12px 'Fredoka', sans-serif";
    const tw = c.measureText(text).width + 16;
    const bx = Math.max(this.cam + 6, Math.min(this.cam + this.w - tw - 6, x - tw / 2));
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

// ---------------------------------------------------------------- painting helpers

function ringedPlanet(g: Ctx, px: number, py: number, pr: number) {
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
}

function sign(g: Ctx, x: number, y: number, text: string, color: string) {
  g.font = "12px 'Lilita One', sans-serif";
  const tw = g.measureText(text).width + 16;
  g.beginPath();
  g.roundRect(x - tw / 2, y - 10, tw, 20, 6);
  g.fillStyle = INK;
  g.fill();
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y + 1);
}

function building(g: Ctx, cx: number, base: number, w: number, wall: string, roof: string, label: string, labelColor: string) {
  const hgt = w * 0.62;
  const x = cx - w / 2;
  g.fillStyle = wall;
  g.beginPath();
  g.roundRect(x, base - hgt, w, hgt, 12);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  // panel seams
  g.strokeStyle = 'rgba(29,20,51,0.18)';
  g.lineWidth = 2;
  for (let k = 1; k < 4; k++) {
    g.beginPath();
    g.moveTo(x + (w * k) / 4, base - hgt + 22);
    g.lineTo(x + (w * k) / 4, base - 4);
    g.stroke();
  }
  g.fillStyle = roof;
  g.beginPath();
  g.roundRect(x - 8, base - hgt - 14, w + 16, 20, 9);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = '#3a3150';
  g.beginPath();
  g.roundRect(cx - 13, base - 38, 26, 38, [11, 11, 0, 0]);
  g.fill();
  g.stroke();
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.arc(cx + 7, base - 18, 2, 0, Math.PI * 2);
  g.fill();
  sign(g, cx, base - hgt + 14, label, labelColor);
}

function house(g: Ctx, cx: number, base: number, w: number, roof: string, wall: string, pod: boolean) {
  const hgt = w * 0.8;
  g.fillStyle = wall;
  g.beginPath();
  if (pod) g.ellipse(cx, base - hgt / 2, w / 2, hgt / 2, 0, 0, Math.PI * 2);
  else g.roundRect(cx - w / 2, base - hgt, w, hgt, 8);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = roof;
  g.beginPath();
  if (pod) g.ellipse(cx, base - hgt * 0.82, w * 0.42, hgt * 0.22, 0, Math.PI, Math.PI * 2);
  else {
    g.moveTo(cx - w / 2 - 6, base - hgt + 2);
    g.lineTo(cx, base - hgt - w * 0.32);
    g.lineTo(cx + w / 2 + 6, base - hgt + 2);
    g.closePath();
  }
  g.fill();
  g.stroke();
  g.fillStyle = '#3a3150';
  g.beginPath();
  g.roundRect(cx - 8, base - 22, 16, 22, [7, 7, 0, 0]);
  g.fill();
  g.stroke();
}

function lampPost(g: Ctx, x: number, y: number) {
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.fillStyle = '#5f6878';
  g.beginPath();
  g.roundRect(x - 3, y - 54, 6, 56, 3);
  g.fill();
  g.stroke();
  const glow = g.createRadialGradient(x, y - 60, 0, x, y - 60, 34);
  glow.addColorStop(0, 'rgba(255,241,168,0.45)');
  glow.addColorStop(1, 'rgba(255,241,168,0)');
  g.fillStyle = glow;
  g.fillRect(x - 34, y - 94, 68, 68);
  g.beginPath();
  g.arc(x, y - 60, 9, 0, Math.PI * 2);
  g.fillStyle = '#fff1a8';
  g.fill();
  g.stroke();
}

function bench(g: Ctx, x: number, y: number) {
  g.fillStyle = '#c98a4a';
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  for (const dy of [-14, -4]) {
    g.beginPath();
    g.roundRect(x - 26, y + dy, 52, 7, 3);
    g.fill();
    g.stroke();
  }
  g.fillStyle = '#5f6878';
  g.fillRect(x - 22, y + 3, 4, 9);
  g.fillRect(x + 18, y + 3, 4, 9);
}

function rover(g: Ctx, x: number, y: number) {
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.roundRect(x - 30, y - 22, 60, 22, 8);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = '#7fe3ff';
  g.beginPath();
  g.roundRect(x - 14, y - 34, 28, 14, 6);
  g.fill();
  g.stroke();
  for (const wx of [x - 18, x + 18]) {
    g.fillStyle = '#3a3150';
    g.beginPath();
    g.arc(wx, y + 2, 8, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#9aa1b5';
    g.beginPath();
    g.arc(wx, y + 2, 3, 0, Math.PI * 2);
    g.fill();
  }
}
