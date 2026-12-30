// The colony: a wide panorama under a glass dome that the player swipes along. It is three
// districts wide (leisure, greenhouse, trade). The world is painted once; the sky
// scrolls slower than the ground for depth; residents, lights, steam and water animate on top.
import { drawPilot } from './art';
import { LOOSE_HATS, drawPilotView, hasPilotView } from './pilots';
import { drawResidentAt, hasOutfit, idleBody, idlePhase, strideOf } from './residents';
import { type Views } from './turning';
import { INK, freeCanvas, offscreen, rng, sparkle } from './sprites';
import { SHUTTLE_SIZE, paintShuttle, paintShuttleFlames, paintShuttleLights } from './shuttleArt';

type Ctx = CanvasRenderingContext2D;

export interface District { id: string; name: string; about: string }

// Left to right. You arrive in the middle, at the greenhouse.
export const DISTRICTS: District[] = [
  { id: 'leisure', name: 'Leisure District', about: 'The Cantina, residents’ homes and the plaza fountain.' },
  { id: 'garden', name: 'Greenhouse District', about: 'The greenhouse dome, a gardening shed and the pond.' },
  { id: 'trade', name: 'Trade District', about: "Ondra's Supply Depot, the notice board and, at the far edge, the docks." },
];

export type Hit = 'ondra' | 'greenhouse' | 'depot' | 'cantina' | 'shuttle' | { resident: string } | null;

interface Resident {
  id: string; name: string; suit: string; x: number; dir: number; speed: number;
  pause: number; wave: number; minX: number; maxX: number; lane: number; say: string; sayFor: number;
  // seconds until they may wave again; whether they are out walking (the rest are indoors) and
  // the scene time they last went out or in
  waveWait: number; out: boolean; since: number;
  // seconds left of the hop they do when touched
  hop: number;
  // walk cycle (radians, advanced by distance walked) and how far into a stride they are
  walk: number; turn: number;
  // the way they face (0 towards you, PI/2 right, -PI/2 left, PI away) and the way they are
  // turning to; a turn round at the end of a walk goes by the front or the back at random
  yaw: number; aim: number;
  // walking speed right now (points a second, negative to the left): eases towards the walking
  // pace and back to 0, so starts and stops glide
  vel: number;
}
// The room round a figure's feet that a picture of it covers, in screen points at size 1.35.
interface PoseBox { side: number; up: number; down: number }
interface Lantern { x: number; y: number; phase: number; speed: number; hue: string }
interface Puff { x: number; y: number; r: number; life: number; max: number; vy: number; vx: number; color: string }

const LINES: Record<string, string[]> = {
  ela: ['The glowcaps are thriving!', 'Mind the seedlings!', 'Dirt under my nails, joy in my heart.'],
  wallace: ['Hand me that spanner?', 'They don\'t build them like this anymore.', 'Heh, she\'ll hold.'],
  nim: ['Trades! Lovely trades!', 'From very far away, I am.', 'Everything has a price. Mostly crops.'],
  zib: ['What a view!', 'Hi pilot!', 'Have you seen my space slippers?'],
  pip: ['Beep. Systems nominal.', 'That dock needs oiling.', 'Calibrating... done!'],
  mason: ['Back in my day...', 'Fly safe out there.', 'Good haul today.'],
  quill: ['Stars are aligned.', 'I charted a new route!', 'Mm, ink tea.'],
  grizz: ['Honey rations?', 'Grr... in a friendly way.', 'Nice goggles, right?'],
  fenn: ['One ship\'s scrap...', 'I can fix that. Probably.', 'Mind the sparks!'],
  lumi: ['Everything sparkles here.', 'Shine on!', 'I feel glowy.'],
  vex: ['Fastest ship in the belt.', 'Race you later!', 'Too easy.'],
  navigator: ['The void remembers.', 'Patience, pilot.', 'All paths return home.'],
};
const NAMES: Record<string, string> = {
  ela: 'Ela', wallace: 'Wallace', nim: 'Nim', zib: 'Zib', pip: 'Pip-9', mason: 'Mason', quill: 'Quill', grizz: 'Barry', fenn: 'Fenn', lumi: 'Lumi', vex: 'Vex', navigator: 'The Navigator',
};
// Where the Cantina stands (in screen widths from the colony's left edge) and how wide it is.
// drop: how far below the ground line the building's footing sits, so it settles into a dip.
const CANTINA = { x: 0.4, w: 0.4, drop: 4 };
const DEPOT = { x: 2.385, w: 0.4, drop: 8 };
// The Command Center's construction, as fractions of its length: tarps start rolling down at
// `tarp`, the building is swapped at `cover`, work runs from `work` until the tarps drop at
// `drop` (each bay's own tarp comes off at its time in `drops`, the last of them at `drop`),
// and the scaffolding comes down from `down`. Hammer blows land every `blowEvery`
// seconds and the hoist makes a lift every `liftEvery` seconds, both until the first tarp drops.
// The construction tarps' foil: a diagonal sheen for each colour, and the quilting's stitch and shine.
const FOIL = {
  gold: [[0, '#ffe39a'], [0.35, '#e0a93c'], [0.6, '#ffd77a'], [1, '#b97a22']],
  silver: [[0, '#f2f5fb'], [0.4, '#aab3c6'], [0.65, '#e6ebf4'], [1, '#8a93a8']],
  cell: 19,
  stitch: { gold: 'rgba(120,70,10,0.45)', silver: 'rgba(60,70,95,0.4)' },
} as const;
const BUILD = { tarp: 0.13, cover: 0.27, work: 0.29, drops: [0.77, 0.71, 0.8, 0.74], drop: 0.8, down: 0.89, blowEvery: 0.55, liftEvery: 2.1 };
// Street lamps stand this far above the path line. The lantern string between two of them is
// tied to the sides of the lamp roofs and sags ROPE_SAG in the middle.
const LAMP_LIFT = 26;
const ROPE_SAG = 11;
const ROPE_TIE = 7;
function ropeY(py: number, t: number) {
  return py - LAMP_LIFT - 76.5 + ROPE_SAG * 4 * t * (1 - t);
}
function ropeX(x0: number, x1: number, t: number) {
  return x0 + ROPE_TIE + (x1 - x0 - ROPE_TIE * 2) * t;
}

// Per-face head sizing on a resident's body, for any face drawn at an unusual size.
const HEAD_FIT: Record<string, { size: number; dy: number }> = {};

// A small fanned, inked clump of grass rooted at (x, y), built like the pond reeds. `spread`
// widens the base.
function clump(g: Ctx, x: number, y: number, size: number, seed: number, spread = 1) {
  const r = rng(seed);
  const n = 4 + Math.floor(r() * 2);
  const skew = (r() - 0.5) * 0.6;
  g.fillStyle = 'rgba(30,70,40,0.2)';
  g.beginPath();
  g.ellipse(x, y + 0.5, size * 0.6 * spread, size * 0.16, 0, 0, Math.PI * 2);
  g.fill();
  for (const pass of [0, 1]) {
    const rr = rng(seed + 1);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5;
      const len = size * (0.6 + (1 - Math.abs(u) * 1.6) * 0.45 + rr() * 0.15);
      const lean = u * 0.9 * spread + skew + (rr() - 0.5) * 0.2;
      const bx = x + u * size * 0.45 * spread;
      g.strokeStyle = pass ? (i % 2 ? '#6cbf5c' : '#4f9e4a') : INK;
      g.lineWidth = pass ? 1.3 : 2.6;
      g.beginPath();
      g.moveTo(bx, y + 1);
      g.quadraticCurveTo(bx + lean * len * 0.3, y - len * 0.6, bx + lean * len, y - len);
      g.stroke();
    }
  }
}

const SUITS = ['#ff9f43', '#4ecdc4', '#c49bff', '#ff7ac6', '#ffd166', '#7fd6ff', '#8ee07a', '#ff6b6b'];

// The dock mast's centre, in from the pad's middle as a share of the screen width, and how far
// below its first spot it stands (the sign and beacon move with it). It stands just off the
// pad's left edge so a landed shuttle never covers it.
const MAST_IN = 0.125;
// Ondra's cargo lander on the pad, as a share of its drawn size (see shuttleArt.ts)
const LANDER_SCALE = 0.414;
const MAST_DROP = 8;

export class ColonyScene {
  private c: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private world: HTMLCanvasElement | null = null;
  private shieldTex: HTMLCanvasElement | null = null;
  private shimmer: HTMLCanvasElement | null = null;
  // Forcefield strength: 1 is a healthy shield; a colony broken in a raid shows it faint.
  shield = 1;
  // The Command Center's stage: 0 while the Supply Depot still stands, then 1 to 3 (setStage).
  stage = 0;
  // Seconds into the Command Center going up, or -1 when nothing is being built (startBuild).
  private buildT = -1;
  private buildTo = 1;
  private buildDone: () => void = () => {};
  private sky: HTMLCanvasElement | null = null;
  private time = 0;
  private residents: Resident[] = [];
  private lanterns: Lantern[] = [];
  private puffs: Puff[] = [];
  private windows: [number, number][] = [];
  reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The porter droid roams its patch of grass by the depot bench: it rolls to a spot, waits,
  // looks around, and rolls on. x and y are offsets from its home spot.
  private droid = { homeX: 0, homeY: 0, x: 0, y: 0, tx: 0, ty: 0, wait: 1.5, face: 1, lean: 0, look: 0 };
  // Eco mode draws the colony at a slightly lower resolution.
  eco = false;

  // Camera (left edge of the view, in world px) and its motion.
  cam = 0;
  private vel = 0;
  private target: number | null = null;
  private drag: { x: number; cam: number; t: number; moved: boolean } | null = null;

  // World positions of things the page needs to know about.
  private spots = { ondra: { x: 0, y: 0 }, greenhouse: { x: 0, y: 0, r: 0 }, docks: { x: 0, y: 0 }, fountain: { x: 0, y: 0 }, steam: { x: 0, y: 0 }, pond: { x: 0, y: 0, rx: 0, ry: 0 } };
  // The pond's water outline, for clipping ripples, and the ripples on it.
  private pondWater: Path2D | null = null;
  private pondPads: Path2D[] = [];
  private ripples: { x: number; y: number; t: number }[] = [];
  // Street lamps along the path; strings of lanterns hang between them.
  private posts: number[] = [];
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

  // Where the middle of the screen is, in screen widths from the colony's left edge.
  listenX(): number {
    return (this.cam + this.w / 2) / (this.w || 1);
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

  // The painted scenery depends only on the screen's size, pixel density and ground band, so
  // coming back to an unchanged screen reuses it instead of painting it all again.
  private paintedFor = '';
  // bumped by every new paint, so steps left over from an older one do nothing
  private paintGen = 0;
  resize() {
    const steps = this.paintSteps();
    // a step can hand back the steps that follow it (the world is painted in parts)
    while (steps.length) {
      const more = steps.shift()!();
      if (more) steps.unshift(...more);
    }
  }

  // The work of a resize as small steps, so it can also be spread over quiet moments (whenIdle)
  // without one long pause. Empty when the painted scene still fits the screen.
  paintSteps(): (() => (() => void)[] | void)[] {
    const dpr = Math.min(window.devicePixelRatio || 1, this.eco ? 1.5 : ColonyScene.maxDpr);
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return [];
    const band = this.ground();
    const key = `${r.width}x${r.height}@${dpr}|${band.top},${band.bottom}`;
    this.shuttle.seen = false;
    if (key === this.paintedFor && this.world) {
      for (const res of this.residents) this.spread(res, this.residents.indexOf(res));
      return [];
    }
    const gen = ++this.paintGen;
    const live = <T>(f: () => T) => () => (gen === this.paintGen ? f() : undefined);
    let world: { cv: HTMLCanvasElement; steps: (() => void)[] } | null = null;
    return [
      live(() => {
        this.paintedFor = '';
        // pictures painted for the last size are freed now rather than whenever the phone gets round to it
        freeCanvas(this.world);
        freeCanvas(this.sky);
        freeCanvas(this.shieldTex);
        freeCanvas(this.shimmer);
        this.shieldTex = null;
        this.shimmer = null;
        this.world = null;
        this.dpr = dpr;
        this.quilts = {};
        this.band = band;
        for (const p of this.parts.values()) freeCanvas(p);
        for (const p of this.poses.values()) freeCanvas(p);
        for (const p of this.live.values()) freeCanvas(p.img);
        for (const l of this.layers.values()) freeCanvas(l.img);
        this.live.clear();
        this.layers.clear();
        this.poses.clear();
        this.parts.clear();
        const district = this.w ? this.district() : 1;
        this.w = r.width;
        this.h = r.height;
        this.canvas.width = Math.round(r.width * dpr);
        this.canvas.height = Math.round(r.height * dpr);
        this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.cam = district * this.w;
        this.layout();
        this.sky = this.paintSky();
      }),
      live(() => {
        world = this.worldSteps();
        return world.steps.map((st) => live(st));
      }),
      live(() => {
        this.shieldTex = this.paintShield();
        this.world = world!.cv;
        for (const res of this.residents) this.spread(res, this.residents.indexOf(res));
        this.paintedFor = key;
      }),
    ];
  }

  // The ground band, read from the page on resize (the scene is painted to match it then).
  private band: { top: number; bottom: number } | null = null;
  private groundBand() {
    return (this.band ??= this.ground());
  }

  private groundY() {
    const g = this.groundBand();
    return g.top + (g.bottom - g.top) * 0.5;
  }

  private pathY() {
    const g = this.groundBand();
    return g.top + (g.bottom - g.top) * 0.8;
  }

  private layout() {
    const w = this.w;
    const gy = this.groundY();
    this.spots.greenhouse = { x: w * 1.42, y: gy, r: w * 0.3 };
    this.spots.ondra = { x: w * 2.265, y: gy + 40 };
    this.spots.fountain = { x: w * 0.7, y: this.pathY() + 70 };
    this.spots.docks = { x: w * 2.86, y: gy };
    const prx = w * 0.16;
    this.spots.pond = { x: w * 1.24, y: this.pathY() + 72, rx: prx, ry: prx * 0.34 };
    this.pondWater = null;
    // the Cantina's chimney top (see paintLeisure)
    const cw = w * CANTINA.w;
    this.spots.steam = { x: w * CANTINA.x + cw * 0.26, y: gy + 4 + CANTINA.drop - cw * 0.62 - 36 };
    const py = this.pathY();
    this.posts = Array.from({ length: 9 }, (_, i) => w * (0.12 + i * 0.33));
    this.lanterns = [];
    for (let i = 0; i + 1 < this.posts.length; i++) {
      for (const t of [0.25, 0.5, 0.75]) {
        const n = this.lanterns.length;
        this.lanterns.push({
          x: ropeX(this.posts[i], this.posts[i + 1], t), y: ropeY(py, t),
          phase: n * 1.3, speed: 0.6 + (n % 3) * 0.2, hue: LANTERN_HUES[Math.min(2, Math.max(0, Math.floor(ropeX(this.posts[i], this.posts[i + 1], t) / w)))][n % 3],
        });
      }
    }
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

  // Whoever is touched: the one nearest the viewer whose figure the touch lands on.
  private residentAt(x: number, y: number): Resident | undefined {
    const T = ColonyScene.TOUCH;
    return this.residents.filter((r) => {
      const feet = this.pathY() + 8 + r.lane;
      return r.out && Math.abs(x - r.x) < T.side && y > feet - T.up && y < feet + T.down;
    }).sort((a, b) => b.lane - a.lane || Math.abs(x - a.x) - Math.abs(x - b.x))[0];
  }

  private hit(x: number, y: number): Hit {
    const o = this.spots.ondra;
    if (Math.abs(x - o.x) < 42 && y > o.y - 110 * ColonyScene.PERSON_SIZE && y < o.y + 20) return 'ondra';
    // people walk in front of the buildings, so they are touched first
    const who = this.residentAt(x, y);
    if (who) return { resident: who.id };
    const g = this.spots.greenhouse;
    if (Math.abs(x - g.x) < g.r && y > g.y - g.r * 1.1 && y < g.y + 20) return 'greenhouse';
    // a building: its walls, roof and the ground just in front
    const gy = this.groundY();
    for (const [id, b] of [['depot', DEPOT], ['cantina', CANTINA]] as const) {
      const bw = this.w * b.w;
      if (Math.abs(x - this.w * b.x) < bw / 2 + 6 && y > gy + 4 + b.drop - bw * 0.62 - 30 && y < gy + 30 + b.drop) return id;
    }
    const dk = this.spots.docks;
    // while Ondra's shipment waits, the shuttle on the pad collects it
    if (this.rationReady && this.shuttle.state !== 'away' && Math.abs(x - dk.x) < this.w * 0.13 && y > dk.y - 80 && y < dk.y + 45) return 'shuttle';
    return null;
  }

  // ------------------------------------------------------------ residents
  // Residents are the villagers and the pilots the player owns, except the one flying the ship;
  // they wander the whole colony.
  setResidents(ids: string[]) {
    const have = new Set(this.residents.map((r) => r.id));
    const want = new Set(ids);
    this.residents = this.residents.filter((r) => want.has(r.id));
    ids.forEach((id, i) => {
      if (have.has(id)) return;
      const r: Resident = {
        id, name: NAMES[id] ?? id, suit: SUITS[i % SUITS.length], x: 0, dir: Math.random() < 0.5 ? -1 : 1,
        speed: 18 + Math.random() * 14, pause: Math.random() * 3, wave: 0, minX: 0, maxX: 0,
        lane: (i % 3) * 10, say: '', sayFor: 0, walk: 0, turn: 0, yaw: 0, aim: 0, vel: 0,
        waveWait: 0, out: false, since: this.time, hop: 0,
      };
      this.spread(r, i);
      this.residents.push(r);
    });
    // at most OUT_MAX out walking: the first in the list, until they take turns
    let out = this.residents.filter((r) => r.out).length;
    for (const r of this.residents) if (!r.out && out < ColonyScene.OUT_MAX) { r.out = true; out++; }
  }

  // A touched resident stops, turns to face you, hops twice (the second smaller) with a little
  // squash as they land, and says something. HOP is the hop's length in seconds, its height in
  // screen points and how far they squash; they stand and talk for `talk` seconds.
  private static readonly HOP = { secs: 0.62, high: 15, squash: 0.13, talk: 2.6 };
  // the room round a resident's feet that counts as touching them, in screen points
  private static readonly TOUCH = { side: 26, up: 92, down: 14 };
  private ondraHop = 0;

  // Has a resident (or Ondra) react to a touch. Returns their name and what they say.
  greet(id: string): { name: string; line: string } | null {
    if (id === 'ondra') {
      this.ondraHop = ColonyScene.HOP.secs;
      return { name: 'Ondra', line: '' };
    }
    const r = this.residents.find((o) => o.id === id && o.out);
    if (!r) return null;
    const lines = LINES[r.id] ?? ['Hello!'];
    // something else than last time, when they have more than one thing to say
    const other = lines.filter((l) => l !== r.say);
    r.say = (other.length ? other : lines)[Math.floor(Math.random() * (other.length || lines.length))];
    // one speaker at a time nearby
    for (const o of this.residents) if (o !== r && Math.abs(o.x - r.x) < ColonyScene.TALK_ROOM) o.sayFor = 0;
    r.sayFor = ColonyScene.HOP.talk;
    r.pause = Math.max(r.pause, ColonyScene.HOP.talk);
    r.wave = 1.2;
    r.waveWait = ColonyScene.WAVE_GAP;
    r.hop = ColonyScene.HOP.secs;
    this.onFeed(`${r.name}: "${r.say}"`);
    return { name: r.name, line: r.say };
  }

  // The residents on screen now, left to right.
  inView(): { id: string; name: string }[] {
    return this.residents.filter((r) => r.out && this.visible(r.x, 0)).sort((a, b) => a.x - b.x).map(({ id, name }) => ({ id, name }));
  }

  // How far off the ground someone is, `left` seconds before their hop ends.
  private hopRise(left: number) {
    const H = ColonyScene.HOP;
    const p = 1 - left / H.secs;
    return this.reduceMotion || left <= 0 ? 0 : Math.abs(Math.sin(p * Math.PI * 2)) * H.high * (1 - p);
  }

  // Draws someone part-way through a hop: lifted, and stretched or squashed from the feet up. With
  // reduced motion they only swell a little.
  private hopping(left: number, x: number, y: number, draw: () => void) {
    if (left <= 0) {
      draw();
      return;
    }
    const H = ColonyScene.HOP;
    const p = 1 - left / H.secs;
    const fade = 1 - p;
    const up = this.hopRise(left);
    // tallest at the top of a hop, shortest as the feet meet the ground
    const tall = this.reduceMotion ? 1 + 0.04 * Math.sin(p * Math.PI) : 1 - H.squash * fade * Math.cos(p * Math.PI * 4);
    const c = this.c;
    c.save();
    c.translate(x, y - up);
    c.scale(1 / Math.sqrt(tall), tall);
    c.translate(-x, -y);
    draw();
    c.restore();
  }

  // Only OUT_MAX residents walk the colony at once; the rest are indoors. Every SWAP_EVERY seconds
  // the one out longest goes in and the one in longest comes out, both out of sight, so nobody
  // appears or vanishes on screen. A resident waves at most once every WAVE_GAP seconds.
  private static readonly OUT_MAX = 5;
  private static readonly SWAP_EVERY = 40;
  private static readonly WAVE_GAP = 10;
  private swapIn = ColonyScene.SWAP_EVERY;
  private takeTurns(dt: number) {
    if ((this.swapIn -= dt) > 0) return;
    this.swapIn = ColonyScene.SWAP_EVERY;
    const coming = this.residents.filter((r) => !r.out).sort((a, b) => a.since - b.since)[0];
    const going = this.residents.filter((r) => r.out && r.sayFor <= 0 && !this.visible(r.x)).sort((a, b) => a.since - b.since)[0];
    if (!coming || !going) {
      // try again soon if everyone out is in view
      if (coming) this.swapIn = 5;
      return;
    }
    let x = NaN;
    for (let k = 0; k < 8 && Number.isNaN(x); k++) {
      const at = coming.minX + Math.random() * (coming.maxX - coming.minX);
      if (!this.visible(at)) x = at;
    }
    if (Number.isNaN(x)) {
      this.swapIn = 5;
      return;
    }
    going.out = false;
    going.since = this.time;
    going.sayFor = going.wave = going.hop = 0;
    coming.out = true;
    coming.since = this.time;
    coming.x = x;
    coming.pause = Math.random() * 2;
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
    // drifting nebula wisps
    for (let i = 0; i < 9; i++) {
      const x = r() * w;
      const y = r() * gy * 0.6;
      const rad = 60 + r() * 120;
      const ng = g.createRadialGradient(x, y, 0, x, y, rad);
      ng.addColorStop(0, ['rgba(255,122,198,0.16)', 'rgba(127,214,255,0.14)', 'rgba(196,155,255,0.16)'][i % 3]);
      ng.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = ng;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 12; i++) sparkle(g, r() * w, r() * gy * 0.55, 1.4 + r() * 1.6, '#fff8e0');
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

  // The colony's scenery on one wide canvas, painted in parts: the ground and path, each
  // district, then the lamps and lantern strings.
  private worldSteps(): { cv: HTMLCanvasElement; steps: (() => void)[] } {
    const w = this.worldW;
    const sw = this.w;
    const h = this.h;
    const gy = this.groundY();
    const py = this.pathY();
    const { c: cv, g } = offscreen(w, h, this.dpr);
    const r = rng(7);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const steps: (() => void)[] = [];
    steps.push(() => {

      // rolling meadow
      const gg = g.createLinearGradient(0, gy, 0, h);
      gg.addColorStop(0, '#7ec97a');
      gg.addColorStop(0.5, '#5aa86a');
      gg.addColorStop(1, '#3f7f5a');
      const meadow = () => {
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
      };
      g.fillStyle = gg;
      meadow();
      g.fill();
      g.save();
      g.clip();
      // soft light and dark patches, then a carpet of short blades
      for (let i = 0; i < w / 40; i++) {
        const x = r() * w;
        const y = gy + r() * (h - gy);
        const rad = 30 + r() * 70;
        const pg = g.createRadialGradient(x, y, 0, x, y, rad);
        pg.addColorStop(0, i % 2 ? 'rgba(190,240,150,0.18)' : 'rgba(30,80,50,0.16)');
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = pg;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      g.lineWidth = 1;
      const blades = ['rgba(40,100,55,0.45)', 'rgba(150,215,120,0.5)', 'rgba(70,140,80,0.5)'];
      for (let i = 0; i < w * 3; i++) {
        const x = r() * w;
        const y = gy + 6 + r() * (h - gy);
        const len = 3 + r() * 4;
        g.strokeStyle = blades[i % 3];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 3, y - len);
        g.stroke();
      }
      g.restore();
      g.strokeStyle = INK;
      g.lineWidth = 3;
      meadow();
      g.stroke();

      // the winding path that runs the whole colony
      g.fillStyle = '#e8d3a8';
      const trail = () => {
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
      };
      trail();
      g.fill();
      g.save();
      g.clip();
      const pathTop = py - 26;
      speckle(g, 0, pathTop, w, 54, w * 1.2, ['rgba(140,105,70,0.35)', 'rgba(255,250,235,0.6)', 'rgba(170,140,100,0.4)'], r, 1.8);
      g.restore();
      g.strokeStyle = 'rgba(29,20,51,0.45)';
      g.lineWidth = 2;
      trail();
      g.stroke();
      // loose stones by the path
      // (their shapes and tints come from a second generator, so the scenery after them stays put)
      const er = rng(31);
      const pebble = (x: number, y: number, rx: number, ry: number, tone: number, rot: number) => {
        g.fillStyle = 'rgba(29,20,51,0.18)';
        g.beginPath();
        g.ellipse(x + 0.6, y + ry * 0.7, rx, ry * 0.5, 0, 0, Math.PI * 2);
        g.fill();
        const eg = g.createLinearGradient(0, y - ry, 0, y + ry);
        eg.addColorStop(0, `rgb(${236 + tone},${230 + tone},${218 + tone})`);
        eg.addColorStop(1, `rgb(${150 + tone},${144 + tone},${132 + tone})`);
        g.fillStyle = eg;
        g.beginPath();
        g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(29,20,51,0.5)';
        g.lineWidth = 1;
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.beginPath();
        g.ellipse(x - rx * 0.3, y - ry * 0.35, rx * 0.35, ry * 0.25, rot, 0, Math.PI * 2);
        g.fill();
      };
      // keep the main generator's sequence for the scenery drawn after the stones
      for (let x = 6; x < w; x += 14 + r() * 10) r();
      // a few loose stones scattered along the lower verge, some with a smaller one beside them
      const loose = 6;
      for (let i = 0; i < loose; i++) {
        const cx = (i + 0.1 + er() * 0.8) * (w / loose);
        const t = (cx / w) * DISTRICTS.length * 2;
        const k = t - Math.floor(t);
        const bump = (Math.floor(t) % 2 ? -12 : 12) * 4 * k * (1 - k) * 0.5;
        const ey = py + 17 + bump + er() * 8;
        const rx = 3 + er() * 3;
        const tone = Math.round((er() - 0.5) * 24);
        pebble(cx, ey, rx, rx * (0.5 + er() * 0.2), tone, (er() - 0.5) * 0.8);
        if (er() < 0.45) {
          const side = er() < 0.5 ? -1 : 1;
          pebble(cx + side * (rx + 2 + er() * 3), ey + 1 + er() * 3, 1.6 + er() * 1.2, 1.2 + er() * 0.5, tone - 10, (er() - 0.5) * 0.8);
        }
      }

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

    });
    steps.push(() => {
      windows = [];
      this.paintGarden(g, sw, gy, r);
    });
    steps.push(() => this.paintCentre(g, sw, gy));
    steps.push(() => this.paintLeisure(g, sw, gy));
    steps.push(() => {
      for (const x of this.posts) lampPost(g, x, py - LAMP_LIFT);
      // lantern strings between the lamps
      g.strokeStyle = 'rgba(29,20,51,0.7)';
      g.lineWidth = 1.3;
      for (let i = 0; i + 1 < this.posts.length; i++) {
        const x0 = this.posts[i];
        const x1 = this.posts[i + 1];
        g.beginPath();
        g.moveTo(ropeX(x0, x1, 0), ropeY(py, 0));
        g.quadraticCurveTo((x0 + x1) / 2, ropeY(py, 0) + ROPE_SAG * 2, ropeX(x0, x1, 1), ropeY(py, 1));
        g.stroke();
      }
      this.windows = windows.slice();
    });
    return { cv, steps };
  }

  private paintGarden(g: Ctx, sw: number, gy: number, r: () => number) {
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
    // misty glass interior, then rows of leafy plants
    const mist = g.createLinearGradient(0, gy - gh.r, 0, gy);
    mist.addColorStop(0, 'rgba(255,255,255,0)');
    mist.addColorStop(1, 'rgba(220,255,240,0.35)');
    g.fillStyle = mist;
    g.fillRect(gh.x - gh.r, gy - gh.r, gh.r * 2, gh.r);
    for (let i = 0; i < 14; i++) {
      const lx = gh.x - gh.r * 0.85 + (i / 13) * gh.r * 1.7;
      const tall = 18 + (i % 4) * 10;
      const col = ['#3f8f5a', '#5aa86a', '#2f7a4a'][i % 3];
      g.strokeStyle = shade(col, -30);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(lx, gy - 8);
      g.quadraticCurveTo(lx + (i % 2 ? 3 : -3), gy - 8 - tall * 0.6, lx, gy - 10 - tall);
      g.stroke();
      for (let k = 0; k < 5; k++) {
        const ly = gy - 10 - tall * (0.25 + k * 0.17);
        const sd = k % 2 ? 1 : -1;
        leaf(g, lx, ly, 9 + (4 - k) * 1.6, 3.6, sd > 0 ? -0.5 - r() * 0.4 : Math.PI + 0.5 + r() * 0.4, col);
      }
      if (i % 3 === 0) {
        const fc = ['#ff7ac6', '#ffd166', '#c49bff'][(i / 3) % 3];
        for (let p2 = 0; p2 < 5; p2++) {
          const a = (p2 / 5) * Math.PI * 2;
          g.fillStyle = fc;
          g.beginPath();
          g.ellipse(lx + Math.cos(a) * 3.5, gy - 12 - tall + Math.sin(a) * 3.5, 3, 2, a, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#fff3b0';
        g.beginPath();
        g.arc(lx, gy - 12 - tall, 1.8, 0, Math.PI * 2);
        g.fill();
      }
    }
    // reflections on the glass panes
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 3;
    for (const k of [-0.6, -0.2, 0.25, 0.6]) {
      g.beginPath();
      g.moveTo(gh.x + gh.r * k - 6, gy - gh.r * 0.2);
      g.lineTo(gh.x + gh.r * k + 8, gy - gh.r * 0.55);
      g.stroke();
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
    // metal frame struts with rivets
    for (const k of [-0.75, -0.4, 0, 0.4, 0.75]) {
      g.save();
      g.beginPath();
      g.ellipse(gh.x, gy - 8, gh.r * Math.abs(k || 0.01), gh.r * 0.95, 0, Math.PI, Math.PI * 2);
      g.strokeStyle = '#c3cbd8';
      g.lineWidth = 3;
      g.stroke();
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.stroke();
      g.restore();
    }
    rivets(g, [gh.x - gh.r * 0.8, gh.x - gh.r * 0.4, gh.x, gh.x + gh.r * 0.4, gh.x + gh.r * 0.8], gy - 2, '#5f6878');
    // planter boxes along the front
    for (const k of [-0.6, 0.6]) plantBed(g, gh.x + gh.r * k, gy - 1, 44, 11, k < 0 ? 3 : 7);
    // glazed double door in a metal frame, a crossbar, handles and a stone step; it stands on
    // the ground and cuts through the dome's footing
    g.save();
    g.translate(0, 14);
    g.fillStyle = '#c3cbd8';
    g.beginPath();
    g.roundRect(gh.x - 16, gy - 47, 32, 39, [15, 15, 0, 0]);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
    const dgl = g.createLinearGradient(0, gy - 44, 0, gy - 8);
    dgl.addColorStop(0, '#6fa79a');
    dgl.addColorStop(1, '#2f5058');
    g.fillStyle = dgl;
    g.beginPath();
    g.roundRect(gh.x - 12, gy - 43, 24, 35, [11, 11, 0, 0]);
    g.fill();
    g.lineWidth = 1.6;
    g.stroke();
    g.save();
    g.clip();
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.beginPath();
    g.moveTo(gh.x - 10, gy - 20);
    g.lineTo(gh.x - 2, gy - 40);
    g.lineTo(gh.x + 3, gy - 40);
    g.lineTo(gh.x - 5, gy - 20);
    g.closePath();
    g.fill();
    g.restore();
    inkLine(g, 1.6, '#c3cbd8', () => {
      g.moveTo(gh.x, gy - 43);
      g.lineTo(gh.x, gy - 8);
      g.moveTo(gh.x - 12, gy - 27);
      g.lineTo(gh.x + 12, gy - 27);
    });
    g.fillStyle = '#ffd166';
    for (const hx of [gh.x - 3, gh.x + 3]) {
      g.beginPath();
      g.roundRect(hx - 0.9, gy - 23, 1.8, 6, 0.9);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 0.8;
      g.stroke();
    }
    g.fillStyle = '#b5bccb';
    g.beginPath();
    g.roundRect(gh.x - 17, gy - 9, 34, 4, 1.5);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    g.stroke();
    g.restore();
    sign(g, gh.x, gy - gh.r * 0.95 - 6, 'GREENHOUSE', '#8dff8a');

    // gardening shed
    house(g, sw * 1.84, gy + 2, sw * 0.13, '#c98a4a', '#e0c09a', false, (x) => meadowY(x, sw * DISTRICTS.length, gy));
    ({ water: this.pondWater, pads: this.pondPads } = paintPond(g, this.spots.pond));
    // raised flower beds
    plantBed(g, sw * 1.575, this.pathY() + 48, 48, 14, 5);
    plantBed(g, sw * 1.725, this.pathY() + 48, 48, 14, 9);
  }

  private paintCentre(g: Ctx, sw: number, gy: number) {
    // Ondra's Supply Depot
    const dx = sw * DEPOT.x;
    const dw = sw * DEPOT.w;
    const db = gy + 4 + DEPOT.drop;
    const ccv = this.stage;
    if (ccv) commandCenter(g, dx, db, dw, ccv);
    else building(g, dx, db, dw, '#f2e3c6', '#4ecdc4', 'SUPPLY DEPOT', '#9ff0ff');
    // crates stacked on the ground beside the depot: a small one sitting on the big one, a little
    // left of centre, and another beside them on the ground
    const kx = dx + dw / 2 + 16;
    if (ccv) propGen(g, kx + 18, db, dx + dw / 2);
    else {
      shadow(g, kx + 11, db, 32, 5);
      crate(g, kx, db - 1, 20, false);
      crate(g, kx - 1.5, db - 21, 14, true);
      crate(g, kx + 20, db - 1, 15, true);
      // grass tucked against the foot of the stack
      clump(g, kx - 10, db + 1.5, 8, 71);
      clump(g, kx + 27.5, db + 1, 5, 74);
    }
    // the notice board, or the Command Center's signal tower in its place
    if (ccv) {
      propTower(g, sw * 2.02 + 16, gy + 9, ccv !== 2);
      // stage 2 mounts the box in the middle of the left side armour block
      if (ccv === 2) ccBox(g, dx - dw / 2 - 10, db - dw * 0.62 * 0.25, 3);
    } else noticeBoard(g, sw * 2.02 + 30, gy + 12);
    // plaza with fountain
    const f = this.spots.fountain;
    g.fillStyle = '#d9cdb8';
    g.beginPath();
    g.ellipse(f.x, f.y + 4, sw * 0.2, 26, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.4)';
    g.lineWidth = 2;
    g.stroke();
    // lower basin: carved stone rim with blocks, water with ripples
    const basin = (cx: number, cy: number, rx: number, ry: number, depth: number) => {
      const sg = g.createLinearGradient(0, cy - ry, 0, cy + ry + depth);
      sg.addColorStop(0, '#d9dee8');
      sg.addColorStop(1, '#8d97a8');
      g.fillStyle = sg;
      g.beginPath();
      g.ellipse(cx, cy + depth, rx, ry, 0, 0, Math.PI);
      g.lineTo(cx - rx, cy);
      g.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
      g.closePath();
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2.5;
      g.stroke();
      g.strokeStyle = 'rgba(29,20,51,0.3)';
      g.lineWidth = 1;
      for (let k = -2; k <= 2; k++) {
        g.beginPath();
        g.moveTo(cx + k * rx * 0.38, cy + ry * 0.7);
        g.lineTo(cx + k * rx * 0.38, cy + ry * 0.7 + depth);
        g.stroke();
      }
      g.fillStyle = '#b5c0cc';
      g.beginPath();
      g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2.5;
      g.stroke();
      const wg = g.createRadialGradient(cx - rx * 0.3, cy - ry * 0.3, 1, cx, cy, rx);
      wg.addColorStop(0, '#bfeaff');
      wg.addColorStop(1, '#3a8fe0');
      g.fillStyle = wg;
      g.beginPath();
      g.ellipse(cx, cy, rx * 0.84, ry * 0.7, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 1;
      for (const k of [0.35, 0.6]) {
        g.beginPath();
        g.ellipse(cx, cy, rx * k, ry * k * 0.8, 0, 0, Math.PI * 2);
        g.stroke();
      }
    };
    basin(f.x, f.y, 48, 15, 10);
    g.fillStyle = '#b5c0cc';
    g.beginPath();
    g.roundRect(f.x - 6, f.y - 30, 12, 30, 4);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
    basin(f.x, f.y - 30, 20, 6, 6);
    // the spout ball sits in the middle of the top bowl's water
    g.fillStyle = '#d9dee8';
    g.beginPath();
    g.arc(f.x, f.y - 33, 4, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // benches and the depot's porter droid
    bench(g, sw * 0.24, this.pathY() + 62);
    // the porter droid is drawn live (see drawDroid); this is where it roams from
    this.droid.homeX = sw * 2.3;
    this.droid.homeY = this.pathY() + 70;
  }

  private paintLeisure(g: Ctx, sw: number, gy: number) {
    // Cantina, with a striped awning over each window and tables out front
    const cx = sw * CANTINA.x;
    const cw = sw * CANTINA.w;
    const base = gy + 4 + CANTINA.drop;
    const hgt = cw * 0.62;
    building(g, cx, base, cw, '#ffe1b0', '#ff7a5a', 'CANTINA', '#ffd166');
    for (const wx of [cx - cw * 0.3, cx + cw * 0.3]) awning(g, wx, base - hgt * 0.55 - 12, 32);
    for (const tx of [cx - cw * 0.36, cx + cw * 0.38]) cafeTable(g, tx, gy + 26);
    // residents' homes: round pods with porthole windows
    house(g, sw * 0.725, gy + 5, sw * 0.125, '#c49bff', '#f0e0ff', true);
    house(g, sw * 0.88, gy + 5, sw * 0.125, '#7fd6ff', '#e0f6ff', true);
    // the docks at the far edge: a landing pad, a beacon mast and the sign
    const dk = this.spots.docks;
    const pg = g.createRadialGradient(dk.x - 10, gy + 16, 2, dk.x, gy + 20, sw * 0.09);
    pg.addColorStop(0, '#8d97a8');
    pg.addColorStop(1, '#4f5868');
    g.fillStyle = pg;
    g.beginPath();
    g.ellipse(dk.x, gy + 20, sw * 0.09, 11, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.strokeStyle = '#ffd166';
    g.lineWidth = 2;
    g.setLineDash([6, 4]);
    g.beginPath();
    g.ellipse(dk.x, gy + 20, sw * 0.055, 6.5, 0, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    const mast = dk.x - sw * MAST_IN - 3;
    // a tall mast beside the pad's left edge: the dock sign hangs on it, the beacon sits on top
    g.fillStyle = '#5f6878';
    g.fillRect(mast, gy - 78 + MAST_DROP, 6, 96);
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.strokeRect(mast, gy - 78 + MAST_DROP, 6, 96);
    g.beginPath();
    g.ellipse(mast + 3, gy + 18 + MAST_DROP, 7, 2.6, 0, 0, Math.PI * 2);
    g.fillStyle = '#5f6878';
    g.fill();
    g.stroke();
    handcart(g, sw * HANDCART_AT.x, this.pathY() + HANDCART_AT.drop);
    mine(g, sw * MINE_AT.x, this.pathY() + MINE_AT.drop, MINE_SCALE * Math.min(1, sw / 402));
  }

  // ------------------------------------------------------------ frame
  draw(dt: number) {
    if (!this.world) this.resize();
    if (!this.world || !this.sky) return;
    this.time += dt;
    this.layerPainted = false;
    this.paints = 0;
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
    this.drawShield();
    this.drawSlice(this.world, this.h);
    this.drawWindows();
    this.drawCcGlobe();
    this.drawFountain(dt);
    this.drawPond(dt);
    this.drawLanterns();
    this.drawBeacon();
    this.drawDock(dt);
    this.drawMine();
    this.drawOndra();
    this.drawResidents(dt);
    this.drawDroid(dt);
    this.drawPuffs(dt);
    this.drawBuild(dt);
    c.restore();
  }

  // The mine's cart and miner droids, placed where mine() painted the rest of it, with the
// handcart's place for the haul.
  private drawMine() {
    const mx = this.w * MINE_AT.x;
    if (!this.visible(mx, 170)) return;
    const k = MINE_SCALE * Math.min(1, this.w / 402);
    const hc = { x: (this.w * HANDCART_AT.x - mx) / k, y: (HANDCART_AT.drop - MINE_AT.drop) / k };
    const my = this.pathY() + MINE_AT.drop;
    const B = MINE_BOX;
    if (!this.reduceMotion) this.drawMineGlow(mx, my, k, hc);
    this.layer('mine', mx + B.left * k, my + B.top * k, (B.right - B.left) * k, (B.bottom - B.top) * k,
      () => mineLive(this.c, mx, my, k, this.time, this.reduceMotion, hc, 1 / k));
  }

  // The crystals on the mine's mound and in the handcart glow, swelling and fading each at its own pace.
  private drawMineGlow(mx: number, my: number, k: number, hc: { x: number; y: number }) {
    const c = this.c;
    const img = this.glow('rgba(127,227,255,1)', 'rgba(127,227,255,0)');
    c.save();
    c.globalCompositeOperation = 'lighter';
    const one = (x: number, y: number, h: number, lean: number, i: number) => {
      const r = h * 0.95;
      c.globalAlpha = 0.1 + 0.28 * (0.5 + 0.5 * Math.sin(this.time * 1.7 + i * 1.9));
      c.drawImage(img, x + Math.sin(lean) * h * 0.5 - r, y - Math.cos(lean) * h * 0.5 - r, r * 2, r * 2);
    };
    MINE_SHARDS.forEach(([x, y, h, lean], i) => one(mx + x * k, my + y * k, h * k, lean, i));
    HANDCART_SHARDS.forEach(([x, y, h, lean], i) => one(mx + hc.x * k + x, my + hc.y * k + y, h, lean, MINE_SHARDS.length + i));
    c.restore();
  }

  private drawDroid(dt: number) {
    const d = this.droid;
    if (!d.homeX || !this.visible(d.homeX)) return;
    const moving = Math.hypot(d.tx - d.x, d.ty - d.y) > 0.6;
    if (moving) {
      // rolls at a steady pace, easing in over the last few pixels
      const dx = d.tx - d.x;
      const dy = d.ty - d.y;
      const len = Math.hypot(dx, dy);
      const step = Math.min(len, 22 * dt * Math.min(1, len / 6 + 0.3));
      d.x += (dx / len) * step;
      d.y += (dy / len) * step;
      if (Math.abs(dx) > 1) d.face = dx > 0 ? 1 : -1;
      d.lean += ((dx > 0 ? 1 : -1) * Math.min(1, Math.abs(dx) / 8) * 0.07 - d.lean) * Math.min(1, dt * 5);
    } else {
      d.lean += (0 - d.lean) * Math.min(1, dt * 6);
      d.wait -= dt;
      if (d.wait <= 0) {
        // somewhere new in the patch, below the path
        d.tx = -55 + Math.random() * 75;
        d.ty = -4 + Math.random() * 14;
        d.wait = 1.8 + Math.random() * 3;
      }
    }
    // while parked it glances one way, then the other
    d.look = moving ? 0 : Math.sin(this.time * 0.9) > 0.55 ? 1 : Math.sin(this.time * 0.9) < -0.55 ? -1 : 0;
    const x = d.homeX + d.x;
    const y = d.homeY + d.y;
    const c = this.c;
    // shadow stays on the ground
    c.save();
    shadow(c, x, y + 10, 26, 4.5);
    c.restore();
    const img = this.part('droid', 72, 96, (g) => porterDroid(g, 0, 34, false));
    const bob = this.reduceMotion ? 0 : moving ? Math.sin(this.time * 18) * 0.7 : Math.sin(this.time * 2.2) * 0.5;
    // everything pivots on the tracks, 10px below its spot; the sprite's spot sits 82px down
    c.save();
    c.translate(x, y + 10);
    c.rotate(d.lean);
    c.scale(d.face, 1);
    c.drawImage(img, -36, -92 + bob, 72, 96);
    // antenna light blinks
    const blink = this.reduceMotion ? 1 : Math.sin(this.time * 4) > 0.2 ? 1 : 0.35;
    c.globalAlpha = blink;
    c.fillStyle = '#ff6b6b';
    c.beginPath();
    c.arc(-7, -78.6 + bob, 1.6, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
    if (d.look) {
      // parked, it glances to one side: the eye's shine slides that way
      c.fillStyle = '#1d1433';
      c.beginPath();
      c.arc(1, -61 + bob, 2.9, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.ellipse(1 + d.look * d.face * 1.2, -62 + bob, 1.2, 1, -0.4, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // The colony's forcefield: a honeycomb energy canopy, tinted blue, with a glowing rim at
  // the horizon. Strength is drawn here; the shimmer and sparks are animated in drawShield.
  private paintShield(): HTMLCanvasElement {
    const w = this.worldW;
    const gy = this.groundY();
    const { c: cv, g } = offscreen(w, gy + 12, Math.min(this.dpr, 1.5));
    const tint = g.createLinearGradient(0, 0, 0, gy);
    tint.addColorStop(0, 'rgba(80,190,255,0.30)');
    tint.addColorStop(0.7, 'rgba(90,224,255,0.16)');
    tint.addColorStop(1, 'rgba(140,240,255,0.42)');
    g.fillStyle = tint;
    g.fillRect(0, 0, w, gy + 12);
    // honeycomb, its lines at `HONEYCOMB_ALPHA` of full strength
    const HONEYCOMB_ALPHA = 0.7;
    const r = 18;
    const hx = r * Math.sqrt(3);
    g.lineWidth = 1.4;
    for (let row = 0, y = 0; y < gy + r; row++, y += r * 1.5) {
      for (let x = (row % 2) * (hx / 2); x < w + hx; x += hx) {
        const fade = (0.18 + 0.32 * (y / gy)) * HONEYCOMB_ALPHA;
        g.strokeStyle = `rgba(170,240,255,${fade})`;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 6 + (k * Math.PI) / 3;
          const px = x + Math.cos(a) * r;
          const py = y + Math.sin(a) * r;
          if (k) g.lineTo(px, py);
          else g.moveTo(px, py);
        }
        g.closePath();
        g.stroke();
      }
    }
    // soft beams of light rising from where the field is projected: each is a wide faint band
    // with brighter, narrower ones inside it (width, colour)
    const passes: [number, string][] = [[46, 'rgba(200,250,255,0.035)'], [26, 'rgba(200,250,255,0.05)'], [10, 'rgba(220,252,255,0.07)']];
    for (const [lw, col] of passes) {
      g.strokeStyle = col;
      g.lineWidth = lw;
      for (let k = 0; k <= 6; k++) {
        const x = (k / 6) * w;
        g.beginPath();
        g.moveTo(x, gy);
        g.quadraticCurveTo(x + this.w * 0.12, gy * 0.4, x + this.w * 0.3, 0);
        g.stroke();
      }
    }
    // bright rim along the horizon
    const rim = g.createLinearGradient(0, gy - 26, 0, gy + 6);
    rim.addColorStop(0, 'rgba(120,230,255,0)');
    rim.addColorStop(1, 'rgba(180,250,255,0.85)');
    g.fillStyle = rim;
    g.fillRect(0, gy - 26, w, 32);
    return cv;
  }

  // The band of light that sweeps across the forcefield, leaning to the right as it rises.
  private paintShimmer(gy: number): HTMLCanvasElement {
    const { c: cv, g } = offscreen(120, gy, this.dpr);
    const band = g.createLinearGradient(0, 0, 120, 0);
    band.addColorStop(0, 'rgba(200,250,255,0)');
    band.addColorStop(0.5, 'rgba(220,252,255,0.28)');
    band.addColorStop(1, 'rgba(200,250,255,0)');
    g.fillStyle = band;
    g.beginPath();
    g.moveTo(0, gy);
    g.lineTo(120, gy);
    g.lineTo(120 + gy * 0.5, 0);
    g.lineTo(gy * 0.5, 0);
    g.closePath();
    g.fill();
    return cv;
  }

  private drawShield() {
    if (!this.shieldTex) return;
    const c = this.c;
    const gy = this.groundY();
    const s = Math.max(0.15, Math.min(1, this.shield));
    c.save();
    c.globalAlpha = s;
    this.drawSlice(this.shieldTex, gy + 12);
    // a slow shimmer sweeping across the field
    if (!this.reduceMotion) {
      const span = this.worldW + this.w;
      const sx = ((this.time * 90) % span) - this.w * 0.5;
      // skipped while the shimmer is off screen
      const onScreen = sx + 60 + gy * 0.5 > this.cam && sx - 60 < this.cam + this.w;
      if (onScreen) {
        this.shimmer ??= this.paintShimmer(gy);
        c.globalAlpha = s * s;
        c.globalCompositeOperation = 'lighter';
        c.drawImage(this.shimmer, sx - 60, 0, 120, gy);
        c.globalCompositeOperation = 'source-over';
      }
      // sparks crawling along the rim
      for (let i = 0; i < 6; i++) {
        const px = this.cam + ((this.time * 40 + i * 97) % (this.w + 40)) - 20;
        const flick = 0.5 + 0.5 * Math.sin(this.time * 9 + i * 3);
        c.globalAlpha = s * flick;
        this.stampSparkle(px, gy - 4, 2.4, '#e0fbff');
      }
    }
    c.restore();
  }

  // Draws only the on-screen part of a world-wide picture (the scene is several screens wide).
  private drawSlice(img: HTMLCanvasElement, height: number) {
    const k = img.width / this.worldW;
    const x0 = Math.max(0, this.cam - 2);
    const x1 = Math.min(this.worldW, this.cam + this.w + 2);
    if (x1 <= x0) return;
    this.c.drawImage(img, x0 * k, 0, (x1 - x0) * k, img.height, x0, 0, x1 - x0, height);
  }

  private visible(x: number, pad = 80) {
    return x > this.cam - pad && x < this.cam + this.w + pad;
  }

  private drawTwinkle() {
    const gy = this.groundY();
    for (let i = 0; i < 8; i++) {
      const a = 0.3 + 0.7 * Math.abs(Math.sin(this.time * 1.1 + i * 2.1));
      this.c.globalAlpha = this.reduceMotion ? 0.7 : a;
      this.stampSparkle((((i * 97) % 100) / 100) * this.w, (((i * 53) % 60) / 100) * gy * 0.7 + 10, 2.2, '#fff8e0');
    }
    this.c.globalAlpha = 1;
  }

  // Moving scenery made of many small shapes (the mine, the Command Center's machinery, the pond,
  // the star map) is painted onto a small picture of its own LAYER_FPS times a second and stamped
  // every frame in between. Their repaints are spread out, so two seldom fall on the same frame.
  private static readonly LAYER_FPS = { mine: 30, command: 20, pond: 20, map: 10 };
  private layers = new Map<string, { img: HTMLCanvasElement; at: number }>();
  private layerPainted = false;
  // `x`, `y`, `w`, `h` is the part of the world the layer covers; `paint` draws with this.c.
  private layer(key: keyof typeof ColonyScene.LAYER_FPS, x: number, y: number, w: number, h: number, paint: () => void) {
    x = Math.floor(x);
    y = Math.floor(y);
    w = Math.ceil(w);
    h = Math.ceil(h);
    let l = this.layers.get(key);
    if (!l) this.layers.set(key, (l = { img: offscreen(w, h, this.dpr).c, at: -1 }));
    const every = 1 / ColonyScene.LAYER_FPS[key];
    const late = this.time - l.at - every;
    // a hair early counts as due, so a repaint isn't put off a whole frame by rounding
    if (l.at < 0 || late > every / 2 || (late > -0.004 && !this.layerPainted)) {
      l.at = this.time;
      this.layerPainted = true;
      const g = l.img.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, l.img.width, l.img.height);
      g.setTransform(this.dpr, 0, 0, this.dpr, -x * this.dpr, -y * this.dpr);
      const real = this.c;
      this.c = g;
      g.save();
      try {
        paint();
      } finally {
        g.restore();
        this.c = real;
      }
    }
    this.c.drawImage(l.img, x, y, l.img.width / this.dpr, l.img.height / this.dpr);
  }

  // A small shape drawn once and stamped: a four-pointed sparkle, or a plain dot of radius 1
  // stretched to the size asked for.
  private stampSparkle(x: number, y: number, size: number, color: string) {
    const img = this.part(`sparkle:${size}:${color}`, size * 5, size * 5, (g) => sparkle(g, 0, 0, size, color));
    this.c.drawImage(img, x - size * 2.5, y - size * 2.5, size * 5, size * 5);
  }
  private stampDot(x: number, y: number, r: number, color: string) {
    const img = this.part('dot:' + color, 18, 18, (g) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(0, 0, 8, 0, Math.PI * 2);
      g.fill();
    });
    const k = (r / 8) * 9;
    this.c.drawImage(img, x - k, y - k, k * 2, k * 2);
  }

  // Soft round glows (window light, lanterns, the beacon, Ondra's marker), each drawn once as
  // a small image and stamped every frame instead of building a gradient per frame.
  private glows = new Map<string, HTMLCanvasElement>();
  private glow(from: string, to: string, inner = 0) {
    const key = `${from}|${to}|${inner}`;
    let img = this.glows.get(key);
    if (!img) {
      img = document.createElement('canvas');
      img.width = img.height = 96;
      const g = img.getContext('2d')!;
      const gr = g.createRadialGradient(48, 48, 48 * inner, 48, 48, 48);
      gr.addColorStop(0, from);
      gr.addColorStop(1, to);
      g.fillStyle = gr;
      g.fillRect(0, 0, 96, 96);
      this.glows.set(key, img);
    }
    return img;
  }

  private drawWindows() {
    const c = this.c;
    for (const [wx, wy] of this.windows) {
      if (!this.visible(wx)) continue;
      const flick = this.reduceMotion ? 1 : 0.85 + 0.15 * Math.sin(this.time * 3 + wx);
      c.drawImage(this.glow('rgba(255,215,120,0.3)', 'rgba(255,215,120,0)'), wx - 30, wy - 30, 60, 60);
      c.globalAlpha = (1 - flick) * 1.2;
      this.stampDot(wx, wy, 6, 'rgb(255,200,90)');
      c.globalAlpha = 1;
    }
    // cantina chimney steam
    const sx = this.spots.steam.x;
    const sy = this.spots.steam.y;
    if (this.visible(sx) && !this.reduceMotion && Math.random() < 1 / 25) {
      this.puffs.push({ x: sx, y: sy, r: 4, life: 2.4, max: 2.4, vy: -16, vx: 3, color: '#ffffff' });
    }
  }

  private drawFountain(dt: number) {
    const f = this.spots.fountain;
    if (!this.visible(f.x)) return;
    if (!this.reduceMotion && Math.random() < dt * 30) {
      const a = (Math.random() - 0.5) * 1.6;
      this.puffs.push({ x: f.x, y: f.y - 36, r: 2.2, life: 0.9, max: 0.9, vy: -60 + Math.random() * 20, vx: Math.sin(a) * 30, color: '#bfeaff' });
    }
  }

  // Rings that spread and fade on the pond now and then, and glints that shimmer, all kept off the lily pads.
  private drawPond(dt: number) {
    const pd = this.spots.pond;
    if (!this.pondWater || !this.visible(pd.x, pd.rx + 40)) return;
    if (!this.reduceMotion) {
      if (this.ripples.length < 3 && Math.random() < dt * 0.7) {
        const a = Math.random() * Math.PI * 2;
        const k = Math.random() * 0.6;
        this.ripples.push({ x: pd.x + Math.cos(a) * pd.rx * k, y: pd.y + pd.ry * 0.12 + Math.sin(a) * pd.ry * k, t: 0 });
      }
      for (const rp of this.ripples) rp.t += dt;
      this.ripples = this.ripples.filter((rp) => rp.t < 2.2);
    }
    this.layer('pond', pd.x - pd.rx * 1.25, pd.y - pd.ry * 1.5, pd.rx * 2.5, pd.ry * 3, () => this.paintRipples(this.pondWater!));
  }
  private paintRipples(water: Path2D) {
    const pd = this.spots.pond;
    const c = this.c;
    c.save();
    c.clip(water);
    // ripples and glints stay on open water: each lily pad is cut out of the clip
    const around = new Path2D();
    around.rect(pd.x - pd.rx * 2, pd.y - pd.ry * 4, pd.rx * 4, pd.ry * 8);
    for (const pad of this.pondPads) {
      const cut = new Path2D(around);
      cut.addPath(pad);
      c.clip(cut, 'evenodd');
    }
    if (!this.reduceMotion) {
      for (const rp of this.ripples) {
        for (const lag of [0, 0.35]) {
          const t = (rp.t - lag) / 1.8;
          if (t <= 0 || t >= 1) continue;
          c.strokeStyle = `rgba(225,248,255,${(0.55 * (1 - t)).toFixed(3)})`;
          c.lineWidth = 1.2;
          c.beginPath();
          c.ellipse(rp.x, rp.y, 2 + t * 16, (2 + t * 16) * 0.34, 0, 0, Math.PI * 2);
          c.stroke();
        }
      }
    }
    c.lineCap = 'round';
    const glints = [[-0.55, 0.42, 9, 0], [0.18, 0.62, 6, 2.1], [0.62, 0.3, 7, 4.2]];
    for (const [gx, gy, len, ph] of glints) {
      const a = this.reduceMotion ? 0.5 : 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * 1.6 + ph));
      const x = pd.x + gx * pd.rx;
      const y = pd.y + gy * pd.ry;
      c.strokeStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(x - len / 2, y);
      c.quadraticCurveTo(x, y - 1.2, x + len / 2, y);
      c.stroke();
    }
    c.restore();
  }

  // One lantern with its glow, hanging from the middle of the picture.
  private lanternImg(hue: string) {
    return this.part('lantern:' + hue, 44, 72, (g) => {
      g.globalAlpha = 0.45;
      g.drawImage(this.glow(hue, 'rgba(0,0,0,0)'), -20, -6, 40, 40);
      g.globalAlpha = 1;
      g.lineCap = 'butt';
      g.strokeStyle = INK;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, 7);
      g.stroke();
      g.fillStyle = hue;
      g.beginPath();
      g.roundRect(-5, 7, 10, 13, 4);
      g.fill();
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(-3, 9, 2, 8);
    });
  }

  private drawLanterns() {
    const c = this.c;
    for (const l of this.lanterns) {
      if (!this.visible(l.x)) continue;
      const sway = this.reduceMotion ? 0 : Math.sin(this.time * l.speed + l.phase) * 0.14;
      c.save();
      c.translate(l.x, l.y);
      c.rotate(sway);
      c.drawImage(this.lanternImg(l.hue), -22, -36, 44, 72);
      c.restore();
    }
  }

  // Ondra's supply shuttle: it lands on the dock pad when a crystal ration is ready, sits there
  // until it's collected (tap it), then lifts off. The dock sign says which.
  private shuttle: { state: 'away' | 'landing' | 'parked' | 'leaving'; y: number; seen: boolean } = { state: 'away', y: 0, seen: false };
  private drawDock(dt: number) {
    const dk = this.spots.docks;
    const sh = this.shuttle;
    const c = this.c;
    const gy = this.groundY();
    // the middle of the landing pad (painted with the world at gy + 20)
    const padY = gy + 20;
    // first frame after opening the colony: a waiting shipment is already on the pad
    if (!sh.seen) {
      sh.seen = true;
      if (this.rationReady) Object.assign(sh, { state: 'parked', y: 0 });
    }
    if (this.rationReady && (sh.state === 'away' || sh.state === 'leaving')) Object.assign(sh, { state: 'landing', y: sh.state === 'away' ? -340 : sh.y });
    if (!this.rationReady && (sh.state === 'parked' || sh.state === 'landing')) sh.state = 'leaving';
    if (sh.state === 'landing') {
      sh.y = this.reduceMotion ? 0 : Math.min(0, sh.y + Math.max(30, -sh.y * 2.2) * dt);
      if (sh.y >= 0) Object.assign(sh, { state: 'parked', y: 0 });
    } else if (sh.state === 'leaving') {
      sh.y = this.reduceMotion ? -400 : sh.y - Math.max(40, -sh.y * 2.5) * dt;
      if (sh.y < -380) Object.assign(sh, { state: 'away', y: 0 });
    }
    const arrived = this.rationReady && (sh.state === 'parked' || sh.state === 'landing');
    if (this.visible(dk.x, 120)) {
      const label = arrived ? this.signImg('ARRIVED!', '#8dff8a') : this.signImg('DOCKS', '#ffd166');
      const mastX = dk.x - this.w * MAST_IN;
      // the sign hangs centred on the mast
      c.drawImage(label, mastX - 66 * SIGN_SCALE, gy - 57 + MAST_DROP - 13 * SIGN_SCALE, 132 * SIGN_SCALE, 26 * SIGN_SCALE);
    }
    if (sh.state === 'away' || !this.visible(dk.x, 120)) return;
    const x = dk.x;
    const w = SHUTTLE_SIZE.w * LANDER_SCALE, h = SHUTTLE_SIZE.h * LANDER_SCALE;
    // its footpads (the bottom of its box) stand on the middle of the pad once down
    const cy = padY + 2 - h / 2 + sh.y;
    // engines: full power lifting off, easing down as it nears the pad on the way in, off parked
    const power = sh.state === 'leaving' ? 1 : sh.state === 'landing' ? Math.min(1, 0.35 + -sh.y / 120) : 0;
    // soft shadow on the pad grows as it lands
    const near = Math.max(0, 1 + sh.y / 200);
    c.globalAlpha = 0.35 * near;
    c.fillStyle = '#1d1433';
    c.beginPath();
    c.ellipse(x, padY, 36 * near + 4, 5 * near + 1, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
    c.save();
    c.translate(x, cy);
    c.scale(LANDER_SCALE, LANDER_SCALE);
    paintShuttleFlames(c, power, this.time, this.reduceMotion);
    c.restore();
    c.drawImage(this.shuttleImg(), x - w / 2, cy - h / 2, w, h);
    // nav lights: steady while flying, blinking while it waits on the pad
    c.save();
    c.translate(x, cy);
    c.scale(LANDER_SCALE, LANDER_SCALE);
    paintShuttleLights(c, sh.state !== 'parked' || this.reduceMotion || Math.sin(this.time * 5) > 0);
    c.restore();
  }

  private shuttleImg() {
    return this.part('shuttle', SHUTTLE_SIZE.w, SHUTTLE_SIZE.h, paintShuttle);
  }

  private signImg(text: string, color: string) {
    return this.part('sign:' + text, 160 * SIGN_SCALE, 32 * SIGN_SCALE, (g) => sign(g, 0, 0, text, color));
  }

  // Shows the depot (0) or a Command Center stage, repainting the colony if it changed.
  setStage(n: number) {
    if (n === this.stage) return;
    this.stage = n;
    this.paintedFor = '';
    this.resize();
  }

  building(): boolean {
    return this.buildT >= 0;
  }

  // Plays the Command Center going up to stage `to` over `seconds`, then calls `done`; `hit` is
  // called on every hammer blow. Scaffolding goes up around the site, tarps roll down over it,
  // the building is swapped behind them while a hoist lifts girders in, welders throw sparks
  // and dust rolls out, then the tarps drop and the scaffolding comes down. With reduced motion
  // the covered scaffolding fades in and out over the swap and nothing on it moves.
  startBuild(to: number, seconds: number, done: () => void, hit: () => void = () => {}) {
    this.buildT = 0;
    this.buildTo = to;
    this.buildSeconds = seconds;
    this.buildDone = done;
    this.buildHit = hit;
    this.buildHits = -1;
  }

  private buildSeconds = 10;
  private buildHit: () => void = () => {};
  private buildHits = -1;

  // One tile of quilted foil, made once per colour: dashed diagonal stitching and a soft puff of
  // shine in each diamond. Tiles meet seamlessly, so it repeats as a pattern.
  private quilts: Partial<Record<'gold' | 'silver', CanvasPattern>> = {};
  private quilt(gold: boolean): CanvasPattern | string {
    const key = gold ? 'gold' : 'silver';
    const have = this.quilts[key];
    if (have) return have;
    const n = FOIL.cell, d = this.dpr;
    const { c: cv, g } = offscreen(n, n, d);
    for (const [px, py] of [[n / 2, 0], [0, n / 2], [n, n / 2], [n / 2, n]]) {
      const rg = g.createRadialGradient(px - 2, py - 2, 0, px, py, n * 0.45);
      rg.addColorStop(0, 'rgba(255,255,255,0.45)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, n, n);
    }
    g.strokeStyle = FOIL.stitch[key];
    g.lineWidth = 1.1;
    // six dashes to a diagonal, so the stitching lines up across tiles
    const run = n * Math.SQRT2 / 6;
    g.setLineDash([run * 0.55, run * 0.45]);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(n, n);
    g.moveTo(n, 0);
    g.lineTo(0, n);
    g.stroke();
    const pat = this.c.createPattern(cv, 'repeat');
    if (!pat) return 'rgba(0,0,0,0)';
    pat.setTransform(new DOMMatrix().scale(1 / d));
    return (this.quilts[key] = pat);
  }

  private drawBuild(dt: number) {
    if (this.buildT < 0) return;
    this.buildT += dt;
    const T = this.buildSeconds;
    const t = this.buildT;
    const k = t / T;
    const B = BUILD;
    // the swap happens once the tarps hide the site
    if (k >= B.cover && this.stage !== this.buildTo) this.setStage(this.buildTo);
    if (k >= 1) {
      this.buildT = -1;
      this.buildDone();
      return;
    }
    const c = this.c;
    const sw = this.w;
    const dx = sw * DEPOT.x;
    const dw = sw * DEPOT.w;
    // the site: from the notice board to the crates, and from the lawn in front of Ondra's
    // counter up past the tallest stage's roof
    const base = this.groundY() + 50;
    const x0 = sw * 2.02 - 18;
    const x1 = dx + dw / 2 + 62;
    const top = this.groundY() + 4 + DEPOT.drop - dw * 0.62 - (this.buildTo >= 3 ? 112 : 62);
    const W = x1 - x0;
    const H = base - top;
    const still = this.reduceMotion;
    const span = (a: number, b: number) => Math.max(0, Math.min(1, (k - a) / (b - a)));
    const ease = (v: number) => v * v * (3 - 2 * v);
    const hash = (n: number) => {
      const v = Math.sin(n * 127.1 + 3.7) * 43758.5453;
      return v - Math.floor(v);
    };
    const alpha = still ? Math.min(span(0, B.cover), 1 - span(B.drop, 1)) : 1;
    // the scaffolding sinks back into the ground at the end
    const sink = still ? 0 : ease(span(B.down, 1));
    const lift = (y: number) => base - (base - y) * (1 - sink);
    const bays = 4;
    const bw = W / bays;
    const working = !still && k >= B.work && k < B.drop;
    // crews work until the first tarp comes off; the dust keeps rolling until the last
    const busy = working && k < Math.min(...B.drops);
    const wt = t - B.work * T;

    // hammer blows: each jolts the tarps, throws a star, chips and dust
    const blow = busy ? Math.floor(wt / B.blowEvery) : -1;
    const blowAge = busy ? wt - blow * B.blowEvery : 9;
    if (blow > this.buildHits) {
      this.buildHits = blow;
      this.buildHit();
    }
    const jolt = blowAge < 0.25 ? Math.sin(blowAge * 70) * 2.2 * (1 - blowAge / 0.25) : 0;
    const blowX = x0 + (0.12 + hash(blow * 3 + 1) * 0.76) * W;
    const blowY = top + (0.25 + hash(blow * 3 + 2) * 0.55) * H;

    const tube = (ax: number, ay: number, bx: number, by: number, w: number, col: string) => {
      c.lineCap = 'round';
      c.strokeStyle = INK;
      c.lineWidth = w + 2.4;
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(bx, by);
      c.stroke();
      c.strokeStyle = col;
      c.lineWidth = w;
      c.stroke();
    };
    const puff = (px: number, py: number, r: number, a: number) => {
      if (a <= 0) return;
      c.globalAlpha = alpha * a;
      c.fillStyle = '#f1e3c8';
      c.beginPath();
      c.arc(px - r * 0.55, py + r * 0.15, r * 0.62, 0, Math.PI * 2);
      c.arc(px + r * 0.5, py + r * 0.2, r * 0.58, 0, Math.PI * 2);
      c.arc(px, py - r * 0.2, r * 0.8, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = alpha;
    };

    c.save();
    c.globalAlpha = alpha;
    c.lineJoin = 'round';

    // how far up each pole stands, the right-hand one last
    const poleUp = (i: number) => (still ? 1 : ease(span(i * 0.015, 0.07 + i * 0.015)));
    const mastUp = poleUp(bays);
    const mastX = x1;
    const jibY = lift(base - (H + 34) * mastUp);

    // the hoist on the right-hand pole: a jib over the site with a trolley, hook and girder
    const jibOut = still ? 1 : ease(span(0.1, 0.19));
    if (mastUp >= 1 && jibOut > 0 && sink < 0.6) {
      const jl = mastX - (W * 0.62) * jibOut;
      const jr = mastX + 22 * jibOut;
      tube(mastX, jibY - 16, jl + 6, jibY - 2, 1.2, '#3b3160');
      tube(mastX, jibY - 16, jr - 3, jibY - 2, 1.2, '#3b3160');
      tube(jl, jibY, jr, jibY, 4.5, '#ffc94d');
      c.strokeStyle = INK;
      c.lineWidth = 1.2;
      c.beginPath();
      for (let zx = jl + 4; zx < jr - 6; zx += 12) {
        c.moveTo(zx, jibY + 2);
        c.lineTo(zx + 6, jibY - 2);
        c.lineTo(zx + 12, jibY + 2);
      }
      c.stroke();
      tube(mastX, jibY, mastX, jibY - 16, 3.5, '#ffc94d');
      // the lift cycle: a girder comes up from behind the tarps on the left, crosses over and
      // goes down behind them on the right, and the hook travels back for the next
      const fromX = x0 + W * 0.46;
      const toX = x0 + W * 0.84;
      const high = jibY + 20;
      const low = top + 46;
      let tx = fromX;
      let hy = high;
      let load = false;
      if (busy && jibOut >= 1) {
        const cy = (wt / B.liftEvery) % 1;
        const seg = (a: number, b: number) => ease(Math.max(0, Math.min(1, (cy - a) / (b - a))));
        if (cy < 0.25) {
          hy = low + (high - low) * seg(0, 0.25);
          load = true;
        } else if (cy < 0.45) {
          tx = fromX + (toX - fromX) * seg(0.25, 0.45);
          load = true;
        } else if (cy < 0.65) {
          tx = toX;
          hy = high + (low - high) * seg(0.45, 0.65);
          load = true;
        } else if (cy < 0.75) {
          tx = toX;
          hy = low + (high - low) * seg(0.65, 0.75);
        } else if (cy < 0.9) tx = toX + (fromX - toX) * seg(0.75, 0.9);
        else hy = high + (low - high) * seg(0.9, 1);
      }
      // the load swings a little as the trolley moves
      const swing = busy ? Math.sin(t * 5) * 1.5 : 0;
      c.save();
      // whatever hangs below the top rail is behind the tarps
      c.beginPath();
      c.rect(x0 - 40, top - 200, W + 120, 200);
      c.clip();
      c.strokeStyle = INK;
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(tx, jibY + 4);
      c.lineTo(tx + swing, hy);
      c.stroke();
      if (load) {
        c.beginPath();
        c.moveTo(tx + swing, hy);
        c.lineTo(tx + swing - 13, hy + 9);
        c.moveTo(tx + swing, hy);
        c.lineTo(tx + swing + 13, hy + 9);
        c.stroke();
        c.fillStyle = '#b9c6da';
        c.strokeStyle = INK;
        c.lineWidth = 1.6;
        c.beginPath();
        c.rect(tx + swing - 17, hy + 9, 34, 7);
        c.fill();
        c.stroke();
        c.fillStyle = '#8492ad';
        c.fillRect(tx + swing - 16, hy + 13, 32, 2);
      } else {
        c.strokeStyle = INK;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(tx + swing, hy + 3, 3, -0.4, Math.PI * 1.1);
        c.stroke();
      }
      c.restore();
      c.fillStyle = '#e8573f';
      c.strokeStyle = INK;
      c.lineWidth = 1.5;
      c.beginPath();
      c.rect(tx - 5, jibY + 1, 10, 5);
      c.fill();
      c.stroke();
      // the counterweight on the short end
      c.fillStyle = '#8492ad';
      c.beginPath();
      c.rect(jr - 11, jibY + 2, 10, 8);
      c.fill();
      c.stroke();
    }

    // the tarps, one a bay: they roll down from the top rail and drop off at the end
    for (let b = 0; b < bays; b++) {
      const roll = still ? 1 : ease(span(B.tarp + b * 0.02, B.tarp + 0.07 + b * 0.02));
      const fall = still ? 0 : Math.pow(span(B.drops[b], B.drops[b] + 0.07), 2);
      if (roll <= 0 || fall >= 1 || sink > 0) continue;
      const l = x0 + b * bw + (b ? 0 : 1) + jolt * (b % 2 ? 1 : -1) * 0.5;
      const r = x0 + (b + 1) * bw;
      const ty = top + fall * H;
      const by = top + roll * (H - 4) - (roll < 1 ? 4 : 0);
      const sway = still ? 0 : Math.sin(t * 2.6 + b * 1.7) * 1.6 + jolt;
      // thermal blankets, gold and silver by turns: foil sheen, quilting, a bound top edge
      const gold = b % 2 === 0;
      const foil = c.createLinearGradient(l, ty, r, ty + H * 0.8);
      for (const [at, col] of FOIL[gold ? 'gold' : 'silver']) foil.addColorStop(at, col);
      c.fillStyle = foil;
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(l, ty);
      c.lineTo(r, ty);
      c.lineTo(r, by);
      const third = (r - l) / 3;
      for (let q = 0; q < 3; q++) c.quadraticCurveTo(r - third * (q + 0.5) + sway, by + (roll < 1 ? 0 : 4), r - third * (q + 1), by);
      c.closePath();
      c.fill();
      c.save();
      c.clip();
      c.translate(l, ty);
      c.fillStyle = this.quilt(gold);
      c.fillRect(0, 0, r - l, by - ty + 6);
      c.restore();
      c.stroke();
      if (fall <= 0) {
        c.fillStyle = gold ? '#8a5a1a' : '#5d6578';
        c.lineWidth = 1.5;
        c.beginPath();
        c.rect(l, ty, r - l, Math.min(4, by - ty));
        c.fill();
        c.stroke();
        c.fillStyle = '#4a5266';
        for (const cx of [l + 10, (l + r) / 2, r - 10]) {
          c.beginPath();
          c.rect(cx - 2.5, ty - 4, 5, 8);
          c.fill();
          c.stroke();
        }
      }
      // a warning triangle hangs on every other tarp
      if (b % 2 && roll >= 1 && fall <= 0) {
        const sx = (l + r) / 2 + sway * 0.3;
        const sy = ty + H * 0.2;
        c.fillStyle = '#ffd166';
        c.strokeStyle = INK;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(sx, sy - 11);
        c.lineTo(sx + 12, sy + 9);
        c.lineTo(sx - 12, sy + 9);
        c.closePath();
        c.fill();
        c.stroke();
        c.fillStyle = INK;
        c.fillRect(sx - 1.3, sy - 4, 2.6, 7);
        c.fillRect(sx - 1.3, sy + 4.5, 2.6, 2.6);
      }
      if (roll < 1) {
        c.fillStyle = gold ? '#c9962f' : '#8a93a8';
        c.strokeStyle = INK;
        c.lineWidth = 2;
        c.beginPath();
        c.rect(l - 1, by - 4, r - l + 2, 8);
        c.fill();
        c.stroke();
      }
    }

    // welding: blue-white light flickering through the tarps
    if (busy) {
      for (let w = 0; w < 2; w++) {
        const slot = Math.floor(wt * 1.1 + w * 0.5);
        if (hash(slot * 5 + w * 11) < 0.4) continue;
        const wx = x0 + (0.15 + hash(slot * 7 + w) * 0.7) * W;
        const wy = top + (0.2 + hash(slot * 9 + w) * 0.6) * H;
        const fl = 0.35 + 0.65 * hash(Math.floor(t * 28) + w * 31);
        c.globalAlpha = alpha * fl;
        c.drawImage(this.glow('rgba(235,250,255,0.95)', 'rgba(140,210,255,0)', 0.05), wx - 34, wy - 34, 68, 68);
      }
      c.globalAlpha = alpha;
    }

    // the scaffolding in front: poles, rails, plank decks and braces
    const levels = 3;
    const railY = (j: number) => lift(base - (H * (j + 1)) / levels);
    for (let j = 0; j < levels; j++) {
      const on = still ? 1 : ease(span(0.07 + j * 0.03, 0.13 + j * 0.03));
      if (on <= 0) continue;
      const y = railY(j);
      const xr = x0 + W * on;
      c.fillStyle = '#b98a55';
      c.strokeStyle = INK;
      c.lineWidth = 1.6;
      c.beginPath();
      c.rect(x0 - 3, y + 2, xr - x0 + 6, 4.5);
      c.fill();
      c.stroke();
      tube(x0 - 4, y, xr + 4, y, 3, '#c5cedd');
      if (on >= 1 && sink <= 0) {
        // a brace in every other bay, leaning the other way on the next level
        for (let b = j % 2; b < bays; b += 2) {
          const yb = j ? railY(j - 1) : base - 10;
          const lean = j % 2 ? 1 : 0;
          tube(x0 + (b + lean) * bw, y, x0 + (b + 1 - lean) * bw, yb, 1.8, '#9aa6bb');
        }
      }
    }
    for (let i = 0; i <= bays; i++) {
      const up = poleUp(i);
      if (up <= 0) continue;
      const px = x0 + i * bw;
      const extra = i === bays ? 34 : 7;
      tube(px, base, px, lift(base - (H + extra) * up), 3.6, '#c5cedd');
      // a base plate under every pole
      c.fillStyle = '#8492ad';
      c.strokeStyle = INK;
      c.lineWidth = 1.5;
      c.beginPath();
      c.rect(px - 5, base - 2, 10, 4);
      c.fill();
      c.stroke();
      // the pole landing kicks up dust
      if (!still && up < 1 && up > 0.5) puff(px, base - 3, 7 + up * 6, (1 - up) * 1.4);
    }

    // the striped barrier board along the foot
    const board = still ? 1 : span(0.1, 0.15) * (1 - span(B.down, B.down + 0.04));
    if (board > 0) {
      c.save();
      c.globalAlpha = alpha * board;
      c.beginPath();
      c.rect(x0 + 3, base - 13, W - 6, 8);
      c.fillStyle = '#ffd166';
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = '#1d1433';
      for (let hx = x0 - 12; hx < x1; hx += 16) {
        c.beginPath();
        c.moveTo(hx, base - 5);
        c.lineTo(hx + 8, base - 13);
        c.lineTo(hx + 16, base - 13);
        c.lineTo(hx + 8, base - 5);
        c.closePath();
        c.fill();
      }
      c.restore();
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    }

    // an amber warning lamp on top of the hoist's mast
    if (mastUp >= 1 && jibOut >= 1 && sink <= 0) {
      const ly = jibY - 18;
      const lit = still ? 1 : Math.sin(t * 7) > 0 ? 1 : 0.25;
      c.globalAlpha = alpha * lit * 0.8;
      c.drawImage(this.glow('rgba(255,190,70,0.9)', 'rgba(255,190,70,0)', 0.1), mastX - 16, ly - 18, 32, 32);
      c.globalAlpha = alpha;
      c.fillStyle = lit > 0.5 ? '#ffb52e' : '#b9741c';
      c.strokeStyle = INK;
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(mastX, ly, 4.5, Math.PI, 0);
      c.closePath();
      c.fill();
      c.stroke();
    }

    if (working) {
      // a welder on the top deck throws sparks down the front
      for (let w = 0; busy && w < 2; w++) {
        const slot = Math.floor(wt * 0.8 + w * 0.5);
        if (hash(slot * 13 + w * 5) < 0.35) continue;
        const sx = x0 + (0.14 + hash(slot * 17 + w) * 0.72) * W;
        for (let i = 0; i < 9; i++) {
          const ph = (t * (1.5 + hash(i + w * 20) * 1.2) + hash(i * 3 + w)) % 1;
          const vx = (hash(i * 7 + w * 3) - 0.5) * 46;
          c.globalAlpha = alpha * (1 - ph);
          c.fillStyle = i % 3 ? '#ffd166' : '#ffffff';
          c.beginPath();
          c.arc(sx + vx * ph, top + 2 - 10 * ph + 90 * ph * ph, 1.7 - ph * 0.7, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = alpha * (0.5 + 0.5 * hash(Math.floor(t * 30) + w));
        sparkle(c, sx, top + 1, 3.2, '#eaffff');
      }
      c.globalAlpha = alpha;
      // dust rolling out along the foot
      for (let i = 0; i < 7; i++) {
        const run = wt * 0.55 + i * 0.143;
        const ph = run % 1;
        puff(x0 + hash(Math.floor(run) * 7 + i) * W, base - 4 - ph * 16, 7 + ph * 13, (1 - ph) * 0.75 * Math.min(1, ph * 6));
      }
      // the blow itself: chips, a burst of dust and a star
      if (blowAge < 0.7) {
        c.fillStyle = '#c9a26b';
        for (let i = 0; i < 6; i++) {
          const an = -Math.PI * (0.15 + hash(blow * 11 + i) * 0.7);
          const sp = 60 + hash(blow * 13 + i) * 70;
          const cxp = blowX + Math.cos(an) * sp * blowAge;
          const cyp = blowY + Math.sin(an) * sp * blowAge + 260 * blowAge * blowAge;
          c.globalAlpha = alpha * (1 - blowAge / 0.7);
          c.save();
          c.translate(cxp, cyp);
          c.rotate(blowAge * 9 + i);
          c.fillRect(-2.2, -1.4, 4.4, 2.8);
          c.restore();
        }
        c.globalAlpha = alpha;
        puff(blowX, blowY, 8 + blowAge * 26, (1 - blowAge / 0.7) * 0.8);
      }
      if (blowAge < 0.16) {
        const sr = 7 + blowAge * 70;
        c.fillStyle = '#fff6c9';
        c.strokeStyle = INK;
        c.lineWidth = 1.6;
        c.beginPath();
        for (let i = 0; i < 16; i++) {
          const an = (i / 16) * Math.PI * 2 + blow;
          const rr = i % 2 ? sr * 0.45 : sr;
          c.lineTo(blowX + Math.cos(an) * rr, blowY + Math.sin(an) * rr);
        }
        c.closePath();
        c.fill();
        c.stroke();
      }
    }

    if (!still) {
      // the tarps landing throw a wall of dust that thins as the scaffolding comes down
      const land = span(B.drop + 0.04, 1);
      if (land > 0 && land < 1) for (let i = 0; i < 9; i++) puff(x0 + ((i + 0.5) / 9) * W + Math.sin(i * 2.3) * 6, base - 6 - land * (14 + hash(i) * 26), 12 + land * 22, (1 - land) * 0.85);
      // the finished building catches the light
      const shine = span(B.down, 1);
      if (shine > 0) for (let i = 0; i < 6; i++) {
        const ph = Math.max(0, Math.min(1, shine * 1.6 - i * 0.1));
        if (ph <= 0 || ph >= 1) continue;
        c.globalAlpha = Math.sin(ph * Math.PI);
        sparkle(c, dx + (hash(i * 5 + 2) - 0.5) * dw * 0.9, top + H * (0.3 + hash(i * 5 + 3) * 0.45), 2.5 + Math.sin(ph * Math.PI) * 3, '#ffffff');
      }
    }
    c.restore();
  }

  private drawCcGlobe() {
    const v = this.stage;
    const dx = this.w * DEPOT.x;
    if (!v || !this.visible(dx)) return;
    const dw = this.w * DEPOT.w;
    const dy = this.groundY() + 4 + DEPOT.drop - dw * 0.62 - 12;
    const { gr, gy } = ccGlobeSpot(dy, dw * CC_DOME[v - 1][1]);
    const coreY = dy - dw * CC_DOME[2][1] - 37;
    const radarX = this.w * 2.02 + 16;
    const sparkX = dx + dw / 2 + 34;
    const M = CC_ROOM;
    const top = coreY - M.crystal;
    this.layer('command', radarX - M.radar, top, sparkX + M.spark - radarX + M.radar, this.groundY() + 4 + DEPOT.drop - top, () => {
      ccGlobe(this.c, dx, gy, gr, this.reduceMotion ? 0 : this.time);
      ccGlass(this.c, dx, dy, dw * CC_DOME[v - 1][0], dw * CC_DOME[v - 1][1]);
      ccSpark(this.c, sparkX, this.groundY() + 4 + DEPOT.drop - 17.5, this.time, this.reduceMotion);
      if (v === 3) ccCrystal(this.c, dx, coreY, this.time, this.reduceMotion);
      ccRadar(this.c, radarX, this.groundY() + 9 - 58, this.time, this.reduceMotion);
    });
  }

  private drawBeacon() {
    const dk = this.spots.docks;
    const x = dk.x - this.w * MAST_IN;
    if (!this.visible(x)) return;
    const on = this.reduceMotion || Math.sin(this.time * 4) > 0;
    const c = this.c;
    c.fillStyle = on ? '#ff5a5a' : '#6b2a2a';
    c.beginPath();
    c.arc(x, this.groundY() - 84 + MAST_DROP, 6, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.stroke();
    if (on) {
      c.drawImage(this.glow('rgba(255,90,90,0.5)', 'rgba(255,90,90,0)'), x - 24, this.groundY() - 108 + MAST_DROP, 48, 48);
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
      this.stampDot(p.x, p.y, p.r, p.color);
    }
    c.globalAlpha = 1;
    let n = 0;
    for (const p of this.puffs) if (p.life > 0) this.puffs[n++] = p;
    this.puffs.length = n;
  }

  // Static parts of a resident (face, torso) drawn once at high resolution and reused, so the
  // detail costs nothing per frame. Drawn in person space: 1 unit = 1 px at scale 1.
  private parts = new Map<string, HTMLCanvasElement>();
  private part(key: string, w: number, h: number, draw: (g: Ctx) => void) {
    let img = this.parts.get(key);
    if (!img) {
      const k = this.dpr * 1.5;
      img = document.createElement('canvas');
      img.width = Math.ceil(w * k);
      img.height = Math.ceil(h * k);
      const g = img.getContext('2d')!;
      g.scale(k, k);
      g.translate(w / 2, h / 2);
      g.lineJoin = 'round';
      g.lineCap = 'round';
      draw(g);
      this.parts.set(key, img);
    }
    return img;
  }

  // A limb: an inked tube in the suit's shade, ending in a glove or a boot.
  private limb(x0: number, y0: number, x1: number, y1: number, width: number, color: string) {
    const c = this.c;
    c.lineCap = 'round';
    c.strokeStyle = INK;
    c.lineWidth = width + 2.5;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  private glove(x: number, y: number) {
    const c = this.c;
    c.fillStyle = '#f4f1ea';
    c.strokeStyle = INK;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(x, y, 2.7, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }

  private boot(x: number, y: number) {
    const c = this.c;
    c.fillStyle = '#4a3328';
    c.strokeStyle = INK;
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(x + 1.2, y - 1.8, 4.4, 2.8, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath();
    c.ellipse(x + 0.2, y - 3, 2, 0.8, 0, 0, Math.PI * 2);
    c.fill();
  }

  // Suit torso: broad rounded shoulders tapering to the hips, shaded fabric, a collar ring,
  // zip, belt with buckle and a colony badge. Drawn once per suit colour.
  private torso(suit: string) {
    return this.part('torso2:' + suit, 30, 34, (g) => {
      const body = () => {
        g.beginPath();
        g.moveTo(-6, -13);
        g.lineTo(6, -13);
        g.quadraticCurveTo(10.5, -13, 10.5, -8);
        g.lineTo(8.5, 9);
        g.quadraticCurveTo(8.5, 11.5, 6, 11.5);
        g.lineTo(-6, 11.5);
        g.quadraticCurveTo(-8.5, 11.5, -8.5, 9);
        g.lineTo(-10.5, -8);
        g.quadraticCurveTo(-10.5, -13, -6, -13);
        g.closePath();
      };
      body();
      const sg = g.createLinearGradient(-10, 0, 10, 0);
      sg.addColorStop(0, shade(suit, 35));
      sg.addColorStop(0.45, suit);
      sg.addColorStop(1, shade(suit, -45));
      g.fillStyle = sg;
      g.fill();
      g.save();
      g.clip();
      // chest panel, fabric folds and a shadow under the collar
      g.fillStyle = 'rgba(255,255,255,0.14)';
      g.beginPath();
      g.roundRect(-7, -9, 14, 10, 4);
      g.fill();
      g.strokeStyle = shade(suit, -40);
      g.globalAlpha = 0.55;
      g.lineWidth = 0.8;
      for (const fx of [-6, 5.5]) {
        g.beginPath();
        g.moveTo(fx, -4);
        g.quadraticCurveTo(fx + 1, 2, fx - 0.5, 6);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(29,20,51,0.25)';
      g.beginPath();
      g.ellipse(0, -12, 7, 3, 0, 0, Math.PI * 2);
      g.fill();
      // belt and buckle
      g.fillStyle = '#3a2f48';
      g.fillRect(-10, 6, 20, 3.4);
      g.fillStyle = '#ffd166';
      g.fillRect(-2, 5.6, 4, 4.2);
      g.strokeStyle = INK;
      g.lineWidth = 0.7;
      g.strokeRect(-2, 5.6, 4, 4.2);
      // zip
      g.strokeStyle = 'rgba(255,255,255,0.6)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(0, -10);
      g.lineTo(0, 5.5);
      g.stroke();
      g.restore();
      // badge
      g.fillStyle = '#ffd166';
      g.strokeStyle = INK;
      g.beginPath();
      g.arc(-5, -5, 1.9, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 0.8;
      g.stroke();
      body();
      g.lineWidth = 2.4;
      g.stroke();
      // collar ring the head sits in
      g.beginPath();
      g.ellipse(0, -13, 5.5, 2.2, 0, 0, Math.PI * 2);
      g.fillStyle = '#f4f1ea';
      g.fill();
      g.lineWidth = 1.3;
      g.stroke();
    });
  }

  // Ondra's counter: a moulded station service counter in the depot's cream and teal. In its
  // front, a receipt printer, a roller hatch with a parcel coming through and a keypad; on its
  // white worktop, a scanner on a stand and a supply canister on a scale.
  private stall() {
    return this.part('stall', 80, 44, (g) => {
      g.translate(0, 18);
      const body = g.createLinearGradient(0, -20, 0, 4);
      body.addColorStop(0, '#fbf1dc');
      body.addColorStop(1, '#d6c39e');
      g.fillStyle = body;
      g.beginPath();
      g.roundRect(-34, -20, 68, 24, 6);
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#4ecdc4';
      g.fillRect(-34, -20, 68, 3.4);
      g.fillStyle = '#6f7789';
      g.fillRect(-34, 0.5, 68, 3.5);
      g.restore();
      g.strokeStyle = INK;
      const parcel = (px: number, py: number, w: number, h: number) => {
        g.fillStyle = '#c99a62';
        g.beginPath();
        g.roundRect(px, py, w, h, 1.2);
        g.fill();
        g.lineWidth = 1.1;
        g.stroke();
        g.fillStyle = '#f2e3c6';
        g.fillRect(px + w / 2 - 1.2, py + 0.6, 2.4, h - 1.2);
      };
      // receipt printer with a slip coming out
      g.lineWidth = 1.3;
      g.fillStyle = '#4a4f6b';
      g.beginPath();
      g.roundRect(-31, -14.4, 15, 4, 1.5);
      g.fill();
      g.stroke();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.rect(-28, -12.6, 9, 7.6);
      g.fill();
      g.lineWidth = 0.9;
      g.stroke();
      g.strokeStyle = 'rgba(29,20,51,0.45)';
      g.lineWidth = 0.7;
      for (const ly of [-10.4, -8.6, -6.8]) {
        g.beginPath();
        g.moveTo(-26.4, ly);
        g.lineTo(-20.6, ly);
        g.stroke();
      }
      g.strokeStyle = INK;
      g.fillStyle = '#4ecdc4';
      g.beginPath();
      g.roundRect(-26, -3.6, 5, 2, 1);
      g.fill();
      // roller hatch
      g.lineWidth = 1.5;
      g.fillStyle = '#263055';
      g.beginPath();
      g.roundRect(-12, -14.4, 24, 13.6, 3);
      g.fill();
      g.stroke();
      parcel(-6, -10.4, 12, 6.6);
      g.fillStyle = '#9aa4b9';
      for (const rx of [-8.4, -4.2, 0, 4.2, 8.4]) {
        g.beginPath();
        g.arc(rx, -2.6, 1.3, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#8be36b';
      g.beginPath();
      g.arc(0, -18.3, 1.1, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 0.7;
      g.stroke();
      // keypad with a little screen
      g.lineWidth = 1.3;
      g.fillStyle = '#4a4f6b';
      g.beginPath();
      g.roundRect(16, -14.4, 15, 13, 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#9ff0ff';
      g.beginPath();
      g.roundRect(18, -12.6, 11, 3.8, 1);
      g.fill();
      for (let r = 0; r < 2; r++) {
        for (let k = 0; k < 3; k++) {
          g.fillStyle = r === 1 && k === 2 ? '#ffd166' : '#d9dee8';
          g.beginPath();
          g.roundRect(18.3 + k * 3.8, -7.2 + r * 2.8, 2.8, 1.8, 0.5);
          g.fill();
        }
      }
      g.lineWidth = 2.5;
      g.beginPath();
      g.roundRect(-34, -20, 68, 24, 6);
      g.stroke();
      // worktop with a teal edge
      g.fillStyle = '#fffaf0';
      g.beginPath();
      g.roundRect(-38, -25, 76, 7, 3.5);
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#4ecdc4';
      g.fillRect(-38, -20.4, 76, 2.4);
      g.restore();
      g.beginPath();
      g.roundRect(-38, -25, 76, 7, 3.5);
      g.stroke();
      // scanner on a stand
      g.lineWidth = 1.6;
      g.fillStyle = '#6f7789';
      g.beginPath();
      g.roundRect(-32, -27.6, 11, 2.8, 1.2);
      g.fill();
      g.stroke();
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(-26.5, -27.6);
      g.lineTo(-26.5, -33);
      g.stroke();
      g.lineWidth = 1.5;
      g.fillStyle = '#4a4f6b';
      g.beginPath();
      g.roundRect(-32, -37.6, 11, 5.4, 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#ff6b6b';
      g.beginPath();
      g.roundRect(-30.4, -33.6, 7.8, 1.3, 0.6);
      g.fill();
      // scale: a base with a lit readout, a steel pan and a sealed supply canister on it
      g.lineWidth = 1.4;
      g.fillStyle = '#4a4f6b';
      g.beginPath();
      g.roundRect(16.5, -29, 15, 4, 1.4);
      g.fill();
      g.stroke();
      g.fillStyle = '#9ff0ff';
      g.fillRect(19, -27.9, 6, 1.7);
      g.fillStyle = '#8be36b';
      g.beginPath();
      g.arc(28.4, -27, 0.9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#c3cad8';
      g.beginPath();
      g.roundRect(17.5, -31.4, 13, 2.2, 1);
      g.fill();
      g.stroke();
      g.fillStyle = '#eef1f6';
      g.beginPath();
      g.roundRect(20.2, -40, 7.6, 8.6, 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#4ecdc4';
      g.fillRect(20.9, -37, 6.2, 2.2);
      g.fillStyle = '#4a4f6b';
      g.beginPath();
      g.roundRect(21.4, -42, 5.2, 2.4, 0.9);
      g.fill();
      g.stroke();
    });
  }

  // Ondra's command console: the same counter in steel, with a lit deck, a small screen and
  // a star map projector pad. Kept as low as the counter so she shows above it.
  private console() {
    return this.part('console', 80, 60, (g) => {
      g.translate(0, 26);
      const ink = '#1d1433';
      const front = g.createLinearGradient(0, -20, 0, 4);
      front.addColorStop(0, '#c3cbdb');
      front.addColorStop(1, '#7d8799');
      g.fillStyle = front;
      g.beginPath(); g.roundRect(-34, -20, 68, 24, 4); g.fill();
      g.save(); g.clip();
      // kick strip and panel seams
      g.fillStyle = '#4a4f6b'; g.fillRect(-34, -1, 68, 5);
      for (const px of [-14, 14]) {
        g.strokeStyle = 'rgba(29,20,51,0.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(px, -18); g.lineTo(px, -1); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(px + 1.2, -18); g.lineTo(px + 1.2, -1); g.stroke();
      }
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(-34, -18, 68, 1.6);
      g.restore();
      // vents on the side panels
      g.strokeStyle = 'rgba(29,20,51,0.55)'; g.lineWidth = 1.4;
      for (const sx of [-24, 24]) for (const vy of [-12, -9, -6]) { g.beginPath(); g.moveTo(sx - 5, vy); g.lineTo(sx + 5, vy); g.stroke(); }
      // lit emblem panel in the middle
      g.fillStyle = '#263055'; g.beginPath(); g.roundRect(-9, -14, 18, 9, 2); g.fill();
      g.strokeStyle = ink; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = '#7df2d5'; g.beginPath(); g.roundRect(-6, -10.6, 12, 2.2, 1.1); g.fill();
      g.fillStyle = 'rgba(125,242,213,0.25)'; g.beginPath(); g.roundRect(-8, -12.6, 16, 6.2, 2); g.fill();
      rivets(g, [-30, 30], -15, '#4a5266');
      g.strokeStyle = ink; g.lineWidth = 2.5;
      g.beginPath(); g.roundRect(-34, -20, 68, 24, 4); g.stroke();
      // console deck overhanging the front, with a light strip along its edge
      g.fillStyle = '#3d4260';
      g.beginPath(); g.roundRect(-38, -26, 76, 8, 3); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-35, -24.6, 70, 1.3);
      g.fillStyle = '#7df2d5'; g.beginPath(); g.roundRect(-34, -21.6, 68, 1.8, 0.9); g.fill();
      // small slanted screen at her right hand
      g.fillStyle = '#4a4f6b'; g.beginPath(); g.moveTo(-34, -26); g.lineTo(-18, -26); g.lineTo(-16.5, -36); g.lineTo(-32.5, -36); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke();
      const sg = g.createLinearGradient(0, -34.5, 0, -27.5);
      sg.addColorStop(0, '#bff6ff'); sg.addColorStop(1, '#4fa9c4');
      g.fillStyle = sg; g.beginPath(); g.moveTo(-31.6, -27.6); g.lineTo(-20.2, -27.6); g.lineTo(-19, -34.4); g.lineTo(-30.4, -34.4); g.closePath(); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); g.moveTo(-29, -29.5); g.lineTo(-26.5, -32); g.lineTo(-24, -30.3); g.lineTo(-21.5, -32.6); g.stroke();
      // star map projector pad at her left hand, lighting the map drawn live above it
      const mx = 24, my = -27;
      const lg = g.createLinearGradient(0, my, 0, my - 24);
      lg.addColorStop(0, 'rgba(120,220,255,0.55)'); lg.addColorStop(1, 'rgba(120,220,255,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(mx - 6, my); g.lineTo(mx + 6, my); g.lineTo(mx + 13, my - 24); g.lineTo(mx - 13, my - 24); g.closePath(); g.fill();
      g.strokeStyle = ink; g.lineWidth = 1.5;
      g.fillStyle = '#5f6878'; g.beginPath(); g.ellipse(mx, my + 0.8, 9, 2.6, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#263055'; g.beginPath(); g.ellipse(mx, my - 0.6, 9, 2.6, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#7df2d5'; g.lineWidth = 1; g.beginPath(); g.ellipse(mx, my - 0.6, 6.5, 1.6, 0, 0, Math.PI * 2); g.stroke();
      // key lights on the deck
      for (const [kx, col] of [[-10, '#ffd166'], [-5, '#7df2d5'], [0, '#ff6b6b'], [5, '#7df2d5'], [10, '#bff6ff']] as [number, string][]) {
        g.fillStyle = col; g.beginPath(); g.roundRect(kx - 1.5, -24.4, 3, 1.8, 0.6); g.fill();
      }
    });
  }

  private head(faceId: string) {
    return this.part('face:' + faceId, 72, 72, (g) => drawPilot(g, faceId, 0, 0, 11));
  }

  // A resident's head from the front and, where drawn, from behind and from the side.
  private headViews(faceId: string): Views {
    const bare = LOOSE_HATS.has(faceId);
    const v: Views = { front: bare ? this.part('bare:' + faceId, 72, 72, (g) => drawPilot(g, faceId, 0, 0, 11, true)) : this.head(faceId) };
    if (hasPilotView(faceId, 'back')) v.back = this.part('back:' + faceId, 72, 72, (g) => drawPilotView(g, faceId, 'back'));
    if (hasPilotView(faceId, 'side')) v.side = this.part('side:' + faceId, 72, 72, (g) => drawPilotView(g, faceId, 'side'));
    return v;
  }

  // A resident, feet at (x, y), facing you: boots, legs from the hips, a tapered torso, an
  // arm at each side swinging opposite the other as they walk, and the head on the collar.
  // The Navigator wears a starry robe instead of a suit (see robe()).
  private body(x: number, y: number, suit: string, step: number, wave: number, faceId: string, moving: boolean) {
    const c = this.c;
    const pant = shade(suit, -55);
    const swing = moving ? Math.sin(step) : 0;
    const breathe = moving ? 0 : Math.sin(this.time * 2.2 + x) * 0.02;
    const hip = y - 15;
    const shoulder = y - 35;
    // contact shadow
    c.fillStyle = 'rgba(20,40,30,0.25)';
    c.beginPath();
    c.ellipse(x, y + 0.5, 12, 3.2, 0, 0, Math.PI * 2);
    c.fill();
    const robed = faceId === 'navigator';
    if (robed) this.robe(x, y, swing, wave);
    else {
      // legs and boots
      for (const side of [-1, 1]) {
        const fx = x + side * 4.3 + side * swing * 1.5;
        const lift = moving ? Math.max(0, Math.sin(step + (side > 0 ? Math.PI : 0))) * 2.2 : 0;
        this.limb(x + side * 4.3, hip, fx, y - 4 - lift, 6, pant);
        this.boot(fx, y - lift);
      }
      // torso (hips anchored, breathing lifts the shoulders)
      c.save();
      c.translate(x, hip);
      c.scale(1, 1 + breathe);
      c.drawImage(this.torso(suit), -15, -28.5, 30, 34);
      c.restore();
      // arms at both sides: as one swings forward (up a little) the other swings back
      for (const side of [-1, 1]) {
        const waving = side > 0 && wave > 0;
        const hx = waving ? x + 18 : x + side * 12.5;
        const hy = waving ? y - 54 - Math.sin(this.time * 12) * 3 : y - 19 + side * swing * 2.5;
        // each sleeve takes the shade of the chest edge beside it, so arm and body read as one
        const arm = shade(suit, side < 0 ? 18 : -24);
        // a hanging arm starts a little in and below the shoulder point, so the shoulder slopes into it
        const ax = x + side * 9.5;
        const ay = shoulder + (waving ? 0 : 1.2);
        this.limb(ax, ay, hx, hy, 5.2, arm);
        this.glove(hx, hy);
        // shoulder: the torso's top line slopes down from the neck into the arm's outer edge,
        // with no line between sleeve and chest
        const fill = c.createLinearGradient(ax - side * 6, 0, ax - side * 4.1, 0);
        fill.addColorStop(0, arm.replace('rgb(', 'rgba(').replace(')', ',0)'));
        fill.addColorStop(1, arm);
        c.fillStyle = fill;
        if (waving) {
          // a raised arm only loses its outline where it lies over the body
          c.fillRect(ax - 6.6, ay - 2, 6.6, 4);
          continue;
        }
        const top = shoulder - 4.4;
        const ex = ax + side * 1.45;
        const ey = ay - 2.8;
        c.beginPath();
        c.moveTo(ax - side * 6, top);
        c.lineTo(ax - side * 5, top);
        c.quadraticCurveTo(ax - side * 0.5, top + 0.3, ex, ey);
        c.lineTo(ax + side * 1.3, ay + 0.3);
        c.lineTo(ax - side * 6, ay + 0.3);
        c.closePath();
        c.fill();
        c.strokeStyle = INK;
        c.lineWidth = 1.25;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(ax - side * 5, top);
        c.quadraticCurveTo(ax - side * 0.5, top + 0.3, ex, ey);
        c.stroke();
      }
    }
    const fit = HEAD_FIT[faceId] ?? { size: 1, dy: 0 };
    const hs = 72 * fit.size;
    c.drawImage(this.head(faceId), x - hs / 2, y - 50 + fit.dy - hs / 2 - breathe * 30, hs, hs);
    if (robed) this.mantle(x, y);
  }

  // The Navigator's robe: dark starry cloth with rounded shoulders as wide as the hood,
  // flaring to the hem, gold trim, wide sleeves.
  private robe(x: number, y: number, swing: number, wave: number) {
    const c = this.c;
    for (const side of [-1, 1]) this.boot(x + side * 5 + side * swing * 1.5, y);
    const shape = (g: CanvasRenderingContext2D) => {
      g.beginPath();
      g.moveTo(-11, -19);
      g.quadraticCurveTo(0, -21, 11, -19);
      g.quadraticCurveTo(15.5, -18, 15.5, -12);
      g.quadraticCurveTo(16, 2, 17, 15);
      g.quadraticCurveTo(0, 19, -17, 15);
      g.quadraticCurveTo(-16, 2, -15.5, -12);
      g.quadraticCurveTo(-15.5, -18, -11, -19);
      g.closePath();
    };
    c.drawImage(this.part('robe', 40, 48, (g) => {
      g.translate(0, 4);
      shape(g);
      const rg = g.createLinearGradient(-17, 0, 17, 0);
      rg.addColorStop(0, '#4a4690');
      rg.addColorStop(0.45, '#2a2750');
      rg.addColorStop(1, '#16142e');
      g.fillStyle = rg;
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = 'rgba(220,230,255,0.85)';
      for (const [sx, sy, sr] of [[-6, -4, 0.6], [5, -1, 0.5], [-3, 8, 0.6], [8, 9, 0.5], [11, -8, 0.45], [-10, 4, 0.45]]) {
        g.beginPath();
        g.arc(sx, sy, sr, 0, Math.PI * 2);
        g.fill();
      }
      // soft folds falling from the shoulders
      g.strokeStyle = 'rgba(10,8,30,0.45)';
      g.lineWidth = 0.9;
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(sd * 9, -6);
        g.quadraticCurveTo(sd * 10.5, 4, sd * 12, 15);
        g.stroke();
      }
      // gold hem and the seam down the front
      g.strokeStyle = '#ffd166';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-17, 14.5);
      g.quadraticCurveTo(0, 18.5, 17, 14.5);
      g.stroke();
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(0, -12);
      g.lineTo(0, 17);
      g.stroke();
      g.restore();
      g.strokeStyle = INK;
      g.lineWidth = 2.2;
      shape(g);
      g.stroke();
    }), x - 20, y - 46, 40, 48);
    // wide sleeves with glowing hands
    for (const side of [-1, 1]) {
      const waving = side > 0 && wave > 0;
      const hx = waving ? x + 19 : x + side * 15;
      const hy = waving ? y - 54 - Math.sin(this.time * 12) * 3 : y - 20 + side * swing * 2.5;
      this.limb(x + side * 11.5, y - 33, hx, hy, 7, side < 0 ? '#3a3672' : '#221f45');
      c.fillStyle = '#c9faff';
      c.strokeStyle = INK;
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(hx, hy, 2.8, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }

  // A short drape where the hood meets the shoulders: as wide as the hood, in the hood's own
  // dark shades, outlined only at the sides and the hem so the hood's outline runs on into it.
  private mantle(x: number, y: number) {
    this.c.drawImage(this.part('mantle', 40, 26, (g) => {
      const edge = (g: CanvasRenderingContext2D) => {
        g.moveTo(-15, -3);
        g.quadraticCurveTo(-17.5, 1.5, -15.5, 6);
        g.quadraticCurveTo(-8, 5.5, 0, 8.5);
        g.quadraticCurveTo(8, 5.5, 15.5, 6);
        g.quadraticCurveTo(17.5, 1.5, 15, -3);
      };
      g.beginPath();
      edge(g);
      g.closePath();
      const mg = g.createLinearGradient(-15, -3, 15, 6);
      mg.addColorStop(0, '#3a3672');
      mg.addColorStop(0.5, '#2a2750');
      mg.addColorStop(1, '#16142e');
      g.fillStyle = mg;
      g.fill();
      // two gentle folds
      g.strokeStyle = 'rgba(120,112,200,0.35)';
      g.lineWidth = 0.8;
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(sd * 6, -1);
        g.quadraticCurveTo(sd * 7.5, 3, sd * 9, 5.5);
        g.stroke();
      }
      g.strokeStyle = INK;
      g.lineWidth = 1.7;
      g.beginPath();
      edge(g);
      g.stroke();
      g.fillStyle = '#ffd166';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, 6.5, 1.8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }), x - 20, y - 48, 40, 26);
  }

  // Everyone in the colony (Ondra and the residents) is drawn at this share of their set size,
  // standing on the same spot. The marker, speech bubbles and Ondra's tap area above them shrink with it.
  // The sharpest the scene is painted (pixels per CSS pixel). The launch-screen renderer
  // (scripts/render-splash.mjs) raises it for a high-resolution picture.
  static maxDpr = 2;
  private static readonly PERSON_SIZE = 0.9;

  // How big an outfitted resident is drawn relative to `size`: the fuller body stands a little taller.
  private static readonly OUTFIT_SIZE = 0.9;

  // Poses are painted into small pictures and stamped. Someone walking along or standing still
  // uses kept poses; turning, waving, setting off and stopping are painted live (LIVE_FPS, below).
  // Kept poses are rounded to POSE_STEPS so the same ones come round again (`yaw` is steps per
  // half turn); the least recently used go past the level's cap (POSE_CAPS). A standing figure's breath and sway aren't painted in: the
  // pose is stretched and leaned as it is stamped (BREATH_SPAN, SWAY_SHARE).
  private poses = new Map<string, HTMLCanvasElement>();
  private static readonly POSE_STEPS = { walk: 48, ease: 8, idle: 16, turn: 10, wave: 10, hand: 8, yaw: 16 };
  // coarser steps for turning and setting off while live painting is off, few enough to come round again
  private static readonly ROUGH_STEPS = { ...ColonyScene.POSE_STEPS, ease: 6, turn: 2, yaw: 8 };
  // a breath's lift spread over this many body units up from the feet, and the share of the upper
  // body's sway the whole stamped figure leans by
  private static readonly BREATH_SPAN = 70;
  private static readonly SWAY_SHARE = 0.6;
  // Kept poses at most, by the lag sweeper's load level. A walk is 48 poses each way and standing
  // 16, so even the lowest cap holds everyone in view; under that, poses would be thrown away and
  // painted again on every step.
  private static readonly POSE_CAPS = [560, 480, 420, 360];
  private poseCap = 560;
  // Figures painted in one frame at most, live or new kept poses; anyone past it keeps the picture
  // they had and is painted on a later frame.
  private static readonly PAINTS = 2;
  private paints = 0;
  private lastPose = new Map<string, { key: string; box: PoseBox }>();
  // room around the feet a pose picture covers, in screen points at size 1.35
  private static readonly POSE_BOX: PoseBox = { side: 44, up: 104, down: 12 };
  // the same for someone walking, whose arms stay close
  private static readonly WALK_BOX: PoseBox = { side: 34, up: 92, down: 6 };
  // Live painting: how many times a second each resident who is turning, waving, setting off or
  // stopping is painted with every joint exactly where it is, by the lag sweeper's load level.
  // They still move at the full frame rate in between. At 0 they use kept poses for it too.
  private static readonly LIVE_FPS = [30, 30, 0, 0];
  // how near a full stride (or standing) counts as there, so kept poses take over
  private static readonly SETTLED = 0.1;
  // The lag sweeper's load level (see sweeper.ts). The scene's sharpness never changes with it.
  load = 0;
  setLoad(level: number) {
    this.load = level;
    this.poseCap = ColonyScene.POSE_CAPS[level];
  }
  // One sweep: the pictures of residents who have gone indoors go, then kept poses over the
  // level's cap, oldest first. Returns how many went.
  sweep() {
    let n = 0;
    const out = new Set(this.residents.filter((r) => r.out).map((r) => r.id));
    for (const [k, img] of this.poses) {
      const id = k.slice(0, k.indexOf('|'));
      if (id === 'ondra' || out.has(id)) continue;
      this.poses.delete(k);
      freeCanvas(img);
      n++;
    }
    while (this.poses.size > this.poseCap) {
      const [k, img] = this.poses.entries().next().value!;
      this.poses.delete(k);
      freeCanvas(img);
      n++;
    }
    for (const [id, l] of this.live) {
      if (out.has(id)) continue;
      freeCanvas(l.img);
      this.live.delete(id);
      n++;
    }
    return n;
  }
  // each resident's live picture and the scene time it was painted
  private live = new Map<string, { img: HTMLCanvasElement; at: number }>();
  private person(x: number, y: number, suit: string, step: number, wave: number, faceId: string, size: number, flip = false, turn = 0, yaw = 0) {
    const N = ColonyScene.LIVE_FPS[this.load] ? ColonyScene.POSE_STEPS : ColonyScene.ROUGH_STEPS;
    const loop = (v: number, n: number) => (Math.round((v - Math.floor(v)) * n) % n) / n;
    const outfit = hasOutfit(faceId);
    const moving = step !== 0;
    let key: string;
    let paint: (g: Ctx) => void;
    let fresh: ((g: Ctx) => void) | null = null;
    let lift = { rise: 0, lean: 0 };
    let box = ColonyScene.POSE_BOX;
    if (outfit) {
      const near = ColonyScene.SETTLED;
      const raw = turn < near ? 0 : turn > 1 - near ? 1 : turn;
      const t = raw === 0 || raw === 1 ? raw : Math.round(raw * N.turn) / N.turn;
      const w = Math.round(wave * N.wave) / N.wave;
      // standing (t 0), the stride has no say in the pose, so wherever it stopped is the same pose;
      // easing into or out of a walk it moves in coarser steps
      const ph = t > 0 ? loop(step / (Math.PI * 2), t >= 1 ? N.walk : N.ease) * Math.PI * 2 : 0;
      const idle = idlePhase(this.reduceMotion ? 0 : this.time + x * 0.013);
      lift = raw === 1 ? lift : idleBody(idle, 1 - raw);
      const a = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      const yq = Math.round((a / Math.PI) * N.yaw) / N.yaw;
      // the head's idle tilt only while standing still facing you, so turns and waves reuse their poses
      const look = t > 0 || w > 0 || yq !== 0 ? 0 : loop(idle.look, N.idle);
      const q = { breath: 0, sway: 0, look };
      key = `${faceId}|${size}|${ph.toFixed(3)}|${t}|${w}|${look}|${yq}`;
      // which box goes with a kept pose follows from its key, so one key is always one size
      const keptBox = t === 1 && Math.abs(yq) === 0.5 && !w ? ColonyScene.WALK_BOX : ColonyScene.POSE_BOX;
      const k = size * ColonyScene.PERSON_SIZE * ColonyScene.OUTFIT_SIZE;
      paint = (g) => {
        g.scale(k, k);
        drawResidentAt(g, faceId, this.headViews(faceId), ph, t, w, q, yq * Math.PI);
      };
      // side-on at a full stride, or standing facing you, the kept poses do; anything between is live
      const settled = !wave && (raw === 1 ? Math.abs(Math.abs(a) - Math.PI / 2) < 0.02 : raw === 0 && a === 0);
      if (!ColonyScene.LIVE_FPS[this.load] || settled) box = keptBox;
      else {
        const exact = { breath: 0, sway: 0, look: 0 };
        fresh = (g) => {
          g.scale(k, k);
          drawResidentAt(g, faceId, this.headViews(faceId), raw > 0 ? step : 0, raw, wave, exact, a);
        };
      }
    } else {
      // the plain suit reads the scene clock for its breathing and waving hand
      const ph = moving ? loop(step / (Math.PI * 2), N.walk) * Math.PI * 2 : 0;
      const w = Math.round(wave * N.wave) / N.wave;
      const clock = w > 0 ? (loop((this.time * 12) / (Math.PI * 2), N.hand) * Math.PI * 2) / 12
        : moving ? 0 : (loop((this.time * 2.2) / (Math.PI * 2), N.idle) * Math.PI * 2) / 2.2;
      key = `${faceId}|${size}|${suit}|${ph.toFixed(3)}|${w}|${clock.toFixed(3)}|${moving}`;
      const k = size * ColonyScene.PERSON_SIZE;
      paint = (g) => {
        g.scale(k, k);
        const keep = this.time;
        this.time = clock;
        try {
          this.body(0, 0, suit, moving ? ph || 1e-6 : 0, w, faceId, moving);
        } finally {
          this.time = keep;
        }
      };
    }
    let img: HTMLCanvasElement;
    if (fresh) {
      let l = this.live.get(faceId);
      if (!l) this.live.set(faceId, (l = { img: document.createElement('canvas'), at: -1 }));
      const age = this.time - l.at;
      const every = 1 / ColonyScene.LIVE_FPS[this.load];
      // a picture left from an earlier turn is never shown again: it is painted over first
      if (l.at < 0 || age > every * 4 || (age > every - 0.004 && this.paints < ColonyScene.PAINTS)) {
        this.paintPose(l.img, size, box, fresh);
        this.paints++;
        l.at = this.time;
      }
      img = l.img;
    } else {
      const last = this.lastPose.get(faceId);
      if (!this.poses.has(key) && this.paints >= ColonyScene.PAINTS && last && this.poses.has(last.key)) {
        box = last.box;
        img = this.pose(last.key, size, box, paint);
      } else {
        if (!this.poses.has(key)) this.paints++;
        img = this.pose(key, size, box, paint);
        this.lastPose.set(faceId, { key, box });
      }
    }
    const sz = size / 1.35;
    const c = this.c;
    c.save();
    c.translate(x, y);
    if (flip) c.scale(-1, 1);
    if (lift.rise || lift.lean) {
      c.rotate(lift.lean * ColonyScene.SWAY_SHARE);
      c.scale(1, 1 + lift.rise / ColonyScene.BREATH_SPAN);
    }
    c.drawImage(img, -box.side * sz, -box.up * sz, box.side * 2 * sz, (box.up + box.down) * sz);
    c.restore();
  }

  private pose(key: string, size: number, box: PoseBox, paint: (g: Ctx) => void): HTMLCanvasElement {
    let img = this.poses.get(key);
    if (img) {
      // most recently used goes to the back, so the front is always the stalest
      this.poses.delete(key);
      this.poses.set(key, img);
      return img;
    }
    const [w, h] = this.poseSize(size, box);
    if (this.poses.size >= this.poseCap) {
      const [oldKey, old] = this.poses.entries().next().value!;
      this.poses.delete(oldKey);
      // reused when it's the same size, which is nearly always
      if (old.width === w && old.height === h) img = old;
      else freeCanvas(old);
    }
    img = this.paintPose(img ?? document.createElement('canvas'), size, box, paint);
    this.poses.set(key, img);
    return img;
  }

  // a pose picture's size in pixels
  private poseSize(size: number, B: PoseBox) {
    const sz = size / 1.35;
    return [Math.ceil(B.side * 2 * sz * this.dpr), Math.ceil((B.up + B.down) * sz * this.dpr)];
  }

  // Paints one pose into `img`, sized to fit, feet at the box's anchor.
  private paintPose(img: HTMLCanvasElement, size: number, box: PoseBox, paint: (g: Ctx) => void) {
    const sz = size / 1.35;
    const [w, h] = this.poseSize(size, box);
    if (img.width !== w || img.height !== h) {
      img.width = w;
      img.height = h;
    }
    const g = img.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(this.dpr, 0, 0, this.dpr, box.side * sz * this.dpr, box.up * sz * this.dpr);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const real = this.c;
    this.c = g;
    try {
      paint(g);
    } finally {
      this.c = real;
    }
    return img;
  }


  private drawOndra() {
    let { x } = this.spots.ondra;
    const { y } = this.spots.ondra;
    if (!this.visible(x)) return;
    const c = this.c;
    this.hopping(this.ondraHop, x, y, () => this.person(x, y, '#2a9d8f', 0, 0, 'ondra', 1.3));
    // the counter's shadow on the grass, so it stands on the ground
    c.fillStyle = 'rgba(20,40,30,0.28)';
    c.beginPath();
    c.ellipse(x + 2, y + 4, 40, 5, 0, 0, Math.PI * 2);
    c.fill();
    if (this.stage) {
      c.drawImage(this.console(), x - 40, y - 56, 80, 60);
      const R = CC_MAP_ROOM;
      this.layer('map', x + 24 - R.side, y - 27 - R.up, R.side * 2, R.up + R.down, () => ccStarMap(this.c, x + 24, y - 27, this.reduceMotion ? 0 : this.time));
    }
    else c.drawImage(this.stall(), x - 40, y - 40, 80, 44);
    if (this.rationReady) {
      const bob = this.reduceMotion ? 0 : Math.sin(this.time * 4) * 3;
      // over the Command Center the marker sits beside her head, clear of the building's sign
      const by = (this.stage ? y - 71 : y - 104 * ColonyScene.PERSON_SIZE) + bob;
      x += this.stage ? -38 : 0;
      c.drawImage(this.glow('rgba(90,224,255,0.7)', 'rgba(90,224,255,0)', 8 / 24), x - 24, by - 24, 48, 48);
      c.fillStyle = '#5ae0ff';
      c.beginPath();
      c.arc(x, by, 11, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, by, 11, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = INK;
      c.font = "15px 'Orbit Display', sans-serif";
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('!', x, by + 1);
    }
  }

  private drawResidents(dt: number) {
    const py = this.pathY();
    // drawn far lane first, so whoever walks nearer the viewer passes in front
    this.takeTurns(dt);
    this.ondraHop = Math.max(0, this.ondraHop - dt);
    const byDepth = this.residents.filter((r) => r.out).sort((a, b) => a.lane - b.lane);
    const said: { x: number; y: number; text: string }[] = [];
    for (const r of byDepth) {
      const outfit = hasOutfit(r.id);
      // outfitted residents turn before walking off, setting out as the turn finishes
      const facing = !outfit || Math.abs(r.yaw - r.aim) < ColonyScene.SET_OFF;
      r.waveWait = Math.max(0, r.waveWait - dt);
      r.hop = Math.max(0, r.hop - dt);
      let want = 0;
      if (r.pause > 0) {
        r.pause -= dt;
        r.wave = Math.max(0, r.wave - dt);
        r.sayFor = Math.max(0, r.sayFor - dt);
      } else if (facing && this.blocked(r)) {
        // someone close ahead on the same path: slow to a stop, then turn back
        r.dir *= -1;
        r.pause = 0.5 + Math.random() * 0.8;
      } else if (facing) {
        want = r.dir * r.speed;
        // turn back near the end of the path, early enough that the slowing down ends at its edge
        const brake = Math.abs(r.vel) / ColonyScene.EASE;
        if (r.dir > 0 ? r.x + brake >= r.maxX : r.x - brake <= r.minX) {
          r.dir *= -1;
          r.pause = 0.15 + Math.random() * 0.35;
          want = 0;
        }
        // a rest stop only where nobody else stands, so no two stand one over the other
        if (want && Math.random() < dt * 0.25 && !this.residents.some((o) => o !== r && o.out && Math.abs(o.x - r.x) < ColonyScene.SPACE)) {
          r.pause = 2 + Math.random() * 3;
          want = 0;
          // one speaker at a time nearby, so speech bubbles never pile up
          const talking = this.residents.some((o) => o !== r && o.out && o.sayFor > 0 && Math.abs(o.x - r.x) < ColonyScene.TALK_ROOM);
          if ((talking || Math.random() < 0.5) && r.waveWait <= 0) {
            r.wave = 1.2;
            r.waveWait = ColonyScene.WAVE_GAP;
          } else if (!talking) {
            const lines = LINES[r.id] ?? ['Hello!'];
            r.say = lines[Math.floor(Math.random() * lines.length)];
            r.sayFor = 2.6;
            // only what's on screen goes into the "What's happening" feed
            if (this.visible(r.x, 0)) this.onFeed(`${r.name}: "${r.say}"`);
          }
        }
      }
      // speed eases to the pace wanted, so setting off and stopping glide instead of jolting
      r.vel += (want - r.vel) * Math.min(1, dt * ColonyScene.EASE);
      if (Math.abs(r.vel) < 0.05 && !want) r.vel = 0;
      r.x = Math.max(r.minX, Math.min(r.maxX, r.x + r.vel * dt));
      // one step (half a cycle) per stride walked, so planted feet stay put on the ground
      const k = 1.35 * ColonyScene.PERSON_SIZE * ColonyScene.OUTFIT_SIZE;
      r.walk += (Math.PI * Math.abs(r.vel) * dt) / (strideOf(r.id) * k);
      if (outfit) this.turnResident(r, dt);
      if (!this.visible(r.x)) continue;
      const yy = py + 8 + r.lane;
      if (outfit) this.hopping(r.hop, r.x, yy, () => this.person(r.x, yy, r.suit, r.walk, r.wave, r.id, 1.35, false, r.turn, r.yaw));
      else {
        // turn to walk, and back to face you when stopping
        r.turn += ((r.vel ? 1 : 0) - r.turn) * Math.min(1, dt * 7);
        const step = r.vel ? this.time * 9 : 0;
        this.hopping(r.hop, r.x, yy, () => this.person(r.x, yy - (r.vel ? Math.abs(Math.sin(step)) * 2 * Math.min(1, Math.abs(r.vel) / r.speed) : 0), r.suit, step, r.wave, r.id, 1.35, r.dir < 0));
      }
      if (r.sayFor > 0) said.push({ x: r.x, y: yy - 100 * ColonyScene.PERSON_SIZE - this.hopRise(r.hop), text: r.say });
    }
    // bubbles go over everyone, each moved up clear of any it would overlap
    const placed: { l: number; r: number; y: number }[] = [];
    this.c.font = "12px 'Fredoka', sans-serif";
    for (const b of said.sort((p, q) => q.y - p.y)) {
      const w = this.c.measureText(b.text).width + 16;
      const l = Math.max(this.cam + 6, Math.min(this.cam + this.w - w - 6, b.x - w / 2));
      let y = b.y;
      for (let k = 0; k < placed.length; k++) {
        const o = placed[k];
        if (l < o.r + 4 && l + w > o.l - 4 && y > o.y - 26 && y < o.y + 26) {
          y = o.y - 26;
          k = -1;
        }
      }
      placed.push({ l, r: l + w, y });
      this.bubble(b.x, y, b.text, b.y);
    }
  }

  // Residents keep this much room (screen points) between them on the same path, and only one
  // talks at a time within TALK_ROOM.
  private static readonly SPACE = 26;
  private static readonly TALK_ROOM = 170;
  private blocked(r: Resident) {
    return this.residents.some((o) => o !== r && o.out && Math.abs(o.lane - r.lane) < 15
      && (o.x - r.x) * r.dir > 0 && Math.abs(o.x - r.x) < ColonyScene.SPACE);
  }

  // Residents face you while stopped and side-on while walking. They turn at TURN_RATE
  // (radians a second), easing in and out, and set off once the turn is nearly done (SET_OFF);
  // a half turn at the end of a walk goes by the front or the back at random.
  private static readonly TURN_RATE = 6.5;
  // how near (radians) a turn must be to finished before a resident sets off, and how quickly
  // walking speed eases in and out (per second)
  private static readonly SET_OFF = 0.45;
  private static readonly EASE = 5;
  private turnResident(r: Resident, dt: number) {
    const want = r.pause > 0 ? 0 : (r.dir * Math.PI) / 2;
    const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
    if (Math.abs(wrap(r.aim - want)) > 1e-3) {
      let d = wrap(want - r.yaw);
      // a half turn: pick the way round, by the front or the back
      if (Math.abs(Math.abs(d) - Math.PI) < 0.3) {
        const viaBack = !this.reduceMotion && Math.random() < 0.5;
        d = Math.sign(r.yaw || r.dir) * (viaBack ? Math.PI : -Math.PI);
      }
      r.aim = r.yaw + d;
    }
    const left = r.aim - r.yaw;
    const step = ColonyScene.TURN_RATE * dt * Math.min(1, 0.25 + Math.abs(left) * 1.5);
    r.yaw = Math.abs(left) <= step ? r.aim : r.yaw + Math.sign(left) * step;
    if (r.yaw === r.aim) {
      r.yaw = wrap(r.yaw);
      r.aim = r.yaw;
    }
    // the stride follows how fast they are actually going, so the legs slow with the body
    r.turn += (Math.min(1, Math.abs(r.vel) / r.speed) - r.turn) * Math.min(1, dt * 9);
  }

  // A speech bubble whose bottom edge is at y, its tail pointing down to the speaker at
  // (x, to); a bubble moved up out of another's way has a longer tail.
  private bubble(x: number, y: number, text: string, to = y) {
    const c = this.c;
    c.font = "12px 'Fredoka', sans-serif";
    const tw = c.measureText(text).width + 16;
    const bx = Math.max(this.cam + 6, Math.min(this.cam + this.w - tw - 6, x - tw / 2));
    if (to > y) {
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x, to + 6);
      c.stroke();
    }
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

// Window positions painted this pass; the scene lights them up each frame.
let windows: [number, number][] = [];

// A garden pond seen from the front: an uneven shoreline, an earth bank showing at the back,
// water that darkens with depth, lily pads, reeds and loose stones. Returns the water's
// outline and the lily pads' so the animated ripples can be clipped to the open water.
function paintPond(g: Ctx, pd: { x: number; y: number; rx: number; ry: number }): { water: Path2D; pads: Path2D[] } {
  const { x, y, rx, ry } = pd;
  const r = rng(23);
  const wobble = (a: number) => 1 + 0.07 * Math.sin(2 * a + 0.6) + 0.05 * Math.sin(3 * a + 2.1) + 0.025 * Math.sin(5 * a + 1);
  const shore = (k: number, dy = 0) => {
    const path = new Path2D();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const m = wobble(a) * k;
      const px = x + Math.cos(a) * rx * m;
      const py = y + dy + Math.sin(a) * ry * m;
      if (i === 0) path.moveTo(px, py);
      else path.lineTo(px, py);
    }
    path.closePath();
    return path;
  };
  const edge = (a: number, k = 1) => ({ x: x + Math.cos(a) * rx * wobble(a) * k, y: y + Math.sin(a) * ry * wobble(a) * k });

  // damp, darker grass around the water
  g.fillStyle = 'rgba(38,92,58,0.22)';
  g.fill(shore(1.22, 2));
  g.fillStyle = 'rgba(38,92,58,0.25)';
  g.fill(shore(1.1, 1));

  // the bank: earth shows where the far side drops to the water
  const bank = shore(1);
  const bg = g.createLinearGradient(0, y - ry, 0, y + ry);
  bg.addColorStop(0, '#5c4330');
  bg.addColorStop(1, '#8a6a4c');
  g.fillStyle = bg;
  g.fill(bank);

  // water sits a little lower than the rim, so the back bank stays visible
  const water = shore(0.93, ry * 0.12);
  g.save();
  g.clip(water);
  const wg = g.createLinearGradient(0, y - ry, 0, y + ry);
  wg.addColorStop(0, '#1d4f78');
  wg.addColorStop(0.45, '#2f7fae');
  wg.addColorStop(1, '#6cc8e6');
  g.fillStyle = wg;
  g.fill(water);
  // deeper middle
  const deep = g.createRadialGradient(x, y + ry * 0.1, 0, x, y + ry * 0.1, rx * 0.7);
  deep.addColorStop(0, 'rgba(14,40,80,0.35)');
  deep.addColorStop(1, 'rgba(14,40,80,0)');
  g.fillStyle = deep;
  g.fillRect(x - rx, y - ry, rx * 2, ry * 2.4);
  // the bank's shadow across the back of the water
  const sh = g.createLinearGradient(0, y - ry, 0, y);
  sh.addColorStop(0, 'rgba(10,24,44,0.55)');
  sh.addColorStop(1, 'rgba(10,24,44,0)');
  g.fillStyle = sh;
  g.fillRect(x - rx * 1.2, y - ry * 1.2, rx * 2.4, ry * 1.2);
  // a soft band of reflected sky
  g.fillStyle = 'rgba(214,200,255,0.18)';
  g.beginPath();
  g.ellipse(x - rx * 0.15, y + ry * 0.45, rx * 0.55, ry * 0.18, -0.04, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // a pale line where the water meets the front edge
  g.save();
  g.clip(bank);
  g.strokeStyle = 'rgba(190,236,250,0.55)';
  g.lineWidth = 1.2;
  g.beginPath();
  for (let i = 0; i <= 20; i++) {
    const a = 0.35 + (i / 20) * (Math.PI - 0.7);
    const p = edge(a, 0.93);
    if (i === 0) g.moveTo(p.x, p.y + ry * 0.12 - 1.5);
    else g.lineTo(p.x, p.y + ry * 0.12 - 1.5);
  }
  g.stroke();
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke(bank);

  // lily pads with a notch, a shadow beneath each, one in flower; their outlines (shadow and
  // flower included) keep the ripples off them
  const padShapes: Path2D[] = [];
  const pads: [number, number, number, number][] = [
    [-0.5, 0.02, 1.05, 0.4], [-0.22, 0.34, 0.7, 2.2], [0.28, -0.12, 0.85, 4.1], [0.5, 0.26, 1.15, 1.2], [0.05, 0.14, 0.55, 5.3],
  ];
  pads.forEach(([fx, fy, s, rot], i) => {
    const lx = x + fx * rx;
    const ly = y - ry * 0.1 + fy * ry;
    const w = 8 * s;
    const h = 4 * s;
    const keep = new Path2D();
    keep.ellipse(lx + 0.3, ly + 0.7, w + 1.5, h + 2, 0, 0, Math.PI * 2);
    if (i === 3) keep.arc(lx - w * 0.15, ly - 3, 5, 0, Math.PI * 2);
    padShapes.push(keep);
    g.fillStyle = 'rgba(8,30,50,0.35)';
    g.beginPath();
    g.ellipse(lx + 0.5, ly + 1.4, w, h, 0, 0, Math.PI * 2);
    g.fill();
    const lg = g.createLinearGradient(lx, ly - h, lx, ly + h);
    lg.addColorStop(0, '#9fe07c');
    lg.addColorStop(1, '#3d8a55');
    g.fillStyle = lg;
    g.beginPath();
    g.ellipse(lx, ly, w, h, 0, rot + 0.32, rot + Math.PI * 2 - 0.02);
    g.lineTo(lx, ly);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.7)';
    g.lineWidth = 1.1;
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 0.6;
    for (let v = 0; v < 5; v++) {
      const a = rot + 0.9 + v * 1.1;
      g.beginPath();
      g.moveTo(lx, ly);
      g.lineTo(lx + Math.cos(a) * w * 0.8, ly + Math.sin(a) * h * 0.8);
      g.stroke();
    }
    if (i === 3) {
      const fx2 = lx - w * 0.15;
      const fy2 = ly - 2;
      for (const [count, len, col] of [[7, 4.6, '#ff9fcf'], [5, 3.2, '#ffe1f0']] as [number, number, string][]) {
        for (let k = 0; k < count; k++) {
          const a = (k / count) * Math.PI * 2 + (count === 5 ? 0.3 : 0);
          g.fillStyle = col;
          g.beginPath();
          g.ellipse(fx2 + Math.cos(a) * len * 0.55, fy2 + Math.sin(a) * len * 0.3 - 1, len * 0.5, len * 0.28, a, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = 'rgba(150,40,100,0.45)';
          g.lineWidth = 0.6;
          g.stroke();
        }
      }
      g.fillStyle = '#ffd166';
      g.beginPath();
      g.arc(fx2, fy2 - 1.5, 1.6, 0, Math.PI * 2);
      g.fill();
    }
  });

  // reeds and cattails at the back right, tufts of grass at the back left
  const reedBase = edge(-0.72, 1.16);
  // the grass line behind the back shore at x, so every stem stands clear of the bank
  const backY = (bx: number, k = 1.18) => {
    let best = edge(-Math.PI / 2, k);
    for (let a = -Math.PI; a <= 0; a += 0.01) {
      const p = edge(a, k);
      if (Math.abs(p.x - bx) < Math.abs(best.x - bx)) best = p;
    }
    return best.y;
  };
  const blades = [[-7, 16, -0.25], [-3, 21, -0.08], [1, 24, 0.05], [5, 18, 0.22], [8, 14, 0.38], [-10, 11, -0.42]];
  for (const pass of [0, 1]) {
    for (const [ox, len, lean] of blades) {
      const bx = reedBase.x + ox;
      const by = backY(bx);
      g.strokeStyle = pass ? (ox % 2 ? '#6cbf5c' : '#4f9e4a') : INK;
      g.lineWidth = pass ? 2 : 4;
      g.beginPath();
      g.moveTo(bx, by);
      g.quadraticCurveTo(bx + lean * len * 0.3, by - len * 0.6, bx + lean * len, by - len);
      g.stroke();
    }
  }
  for (const [ox, len] of [[-1, 27], [4, 22]]) {
    const bx = reedBase.x + ox;
    const foot = backY(bx);
    const top = foot - len;
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(bx, foot);
    g.lineTo(bx, top - 4);
    g.stroke();
    g.strokeStyle = '#7aa85a';
    g.lineWidth = 1.4;
    g.stroke();
    g.fillStyle = '#7a4a2a';
    g.beginPath();
    g.roundRect(bx - 2.2, top, 4.4, 9, 2.2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.2;
    g.stroke();
    g.fillStyle = 'rgba(255,220,190,0.35)';
    g.fillRect(bx - 1.2, top + 1.5, 1, 5);
  }
  // a smaller clump at the back left, each blade rooted on the shore curve and fanning out;
  // each is inked and filled in turn, back to front, so overlapping blades keep their outlines
  // TUFT_SPACING bunches the blades along the shore (1 = their listed offsets)
  const TUFT_SPACING = 0.75;
  const tuft = [[-9, 10, -0.45], [-5, 15, -0.26], [-1, 18, -0.08], [3, 14, 0.16], [6, 10, 0.34]]
    .map(([ox, len, lean]) => ({ p: edge(Math.PI + 0.5 + (ox * TUFT_SPACING) / (0.48 * rx), 1.2), ox, len, lean }))
    .sort((a, b) => a.p.y - b.p.y);
  for (const { p, ox, len, lean } of tuft) {
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? (ox % 2 ? '#6cbf5c' : '#4f9e4a') : INK;
      g.lineWidth = pass ? 1.8 : 3.6;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.quadraticCurveTo(p.x + lean * len * 0.3, p.y - len * 0.6, p.x + lean * len, p.y - len);
      g.stroke();
    }
  }

  // loose stones of mixed sizes, bunched at the sides and front with gaps between
  const stones: { x: number; y: number; s: number }[] = [];
  const spans: [number, number, number][] = [[2.6, 3.5, 4], [-0.2, 0.5, 3], [0.7, 2.35, 7]];
  for (const [a0, a1, n] of spans) {
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + 0.2 + r() * 0.6) / n) * (a1 - a0);
      const p = edge(a, 1 + r() * 0.06);
      stones.push({ x: p.x, y: p.y, s: 3.6 + r() * 3.6 });
    }
  }
  stones.sort((a, b) => a.y - b.y);
  for (const st of stones) {
    // corners smoothed by curving through the midpoints of an uneven heptagon
    const pts = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      const k = 0.8 + r() * 0.3;
      return { x: st.x + Math.cos(a) * st.s * 1.25 * k, y: st.y + Math.sin(a) * st.s * 0.75 * k };
    });
    const mid = (i: number) => {
      const p = pts[i % 7];
      const q = pts[(i + 1) % 7];
      return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    };
    const path = new Path2D();
    const m0 = mid(6);
    path.moveTo(m0.x, m0.y);
    for (let i = 0; i < 7; i++) {
      const m = mid(i);
      path.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
    }
    path.closePath();
    g.fillStyle = 'rgba(29,20,51,0.25)';
    g.beginPath();
    g.ellipse(st.x + 1, st.y + st.s * 0.6, st.s * 1.2, st.s * 0.35, 0, 0, Math.PI * 2);
    g.fill();
    const sg = g.createLinearGradient(0, st.y - st.s, 0, st.y + st.s);
    sg.addColorStop(0, '#d9dce6');
    sg.addColorStop(1, '#868b9e');
    g.fillStyle = sg;
    g.fill(path);
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.stroke(path);
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.ellipse(st.x - st.s * 0.35, st.y - st.s * 0.3, st.s * 0.35, st.s * 0.16, -0.2, 0, Math.PI * 2);
    g.fill();
  }
  return { water, pads: padShapes };
}

// How big the glowing name signs are (1 = 12 pixel lettering).
const SIGN_SCALE = 1.1;

function sign(g: Ctx, x: number, y: number, text: string, color: string) {
  g.save();
  g.translate(x, y);
  g.scale(SIGN_SCALE, SIGN_SCALE);
  signBoard(g, 0, 0, text, color);
  g.restore();
}

function signBoard(g: Ctx, x: number, y: number, text: string, color: string) {
  g.font = "12px 'Orbit Display', sans-serif";
  const tw = g.measureText(text).width + 18;
  // backing board with bolts and a soft glow from the lettering
  g.beginPath();
  g.roundRect(x - tw / 2, y - 11, tw, 22, 6);
  const bg = g.createLinearGradient(0, y - 11, 0, y + 11);
  bg.addColorStop(0, '#2e2650');
  bg.addColorStop(1, '#16102e');
  g.fillStyle = bg;
  g.fill();
  g.strokeStyle = '#5f5690';
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = '#9aa1b5';
  for (const bx of [x - tw / 2 + 4, x + tw / 2 - 4]) {
    g.beginPath();
    g.arc(bx, y, 1.4, 0, Math.PI * 2);
    g.fill();
  }
  g.save();
  g.shadowColor = color;
  g.shadowBlur = 6;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y + 1);
  g.restore();
}

function shadow(g: Ctx, x: number, y: number, rx: number, ry: number) {
  const sh = g.createRadialGradient(x, y, 0, x, y, rx);
  sh.addColorStop(0, 'rgba(20,40,30,0.35)');
  sh.addColorStop(1, 'rgba(20,40,30,0)');
  g.fillStyle = sh;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

function rivets(g: Ctx, xs: number[], y: number, color = '#7d8a99') {
  for (const x of xs) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, 1.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.beginPath();
    g.arc(x - 0.4, y - 0.4, 0.5, 0, Math.PI * 2);
    g.fill();
  }
}

// A framed window with a cross mullion, sill and a little flower box; lit later.
function windowFrame(g: Ctx, x: number, y: number, w: number, h: number, box = true) {
  g.fillStyle = '#3a3150';
  g.beginPath();
  g.roundRect(x - w / 2 - 3, y - h / 2 - 3, w + 6, h + 6, 5);
  g.fill();
  const glass = g.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  glass.addColorStop(0, '#fff3c4');
  glass.addColorStop(1, '#ffc96a');
  g.fillStyle = glass;
  g.beginPath();
  g.roundRect(x - w / 2, y - h / 2, w, h, 3);
  g.fill();
  // curtains tied back at the sides
  g.fillStyle = 'rgba(200,90,110,0.75)';
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(x + sd * w / 2, y - h / 2);
    g.quadraticCurveTo(x + sd * w * 0.18, y - h * 0.05, x + sd * w / 2, y + h / 2);
    g.closePath();
    g.fill();
  }
  // a diagonal glint
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.moveTo(x - w * 0.3, y - h / 2);
  g.lineTo(x - w * 0.05, y - h / 2);
  g.lineTo(x - w * 0.35, y + h / 2);
  g.lineTo(x - w * 0.5, y + h / 2);
  g.lineTo(x - w * 0.5, y + h * 0.2);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(x - w / 2 - 3, y - h / 2 - 3, w + 6, h + 6, 5);
  g.stroke();
  g.strokeStyle = '#3a3150';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x, y - h / 2);
  g.lineTo(x, y + h / 2);
  g.moveTo(x - w / 2, y);
  g.lineTo(x + w / 2, y);
  g.stroke();
  g.fillStyle = '#d9cdb8';
  g.fillRect(x - w / 2 - 5, y + h / 2 + 2, w + 10, 3);
  g.strokeRect(x - w / 2 - 5, y + h / 2 + 2, w + 10, 3);
  if (box) {
    g.fillStyle = '#8a5a3a';
    g.fillRect(x - w / 2 - 2, y + h / 2 + 5, w + 4, 5);
    g.strokeRect(x - w / 2 - 2, y + h / 2 + 5, w + 4, 5);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = ['#ff7ac6', '#ffd166', '#8ee07a', '#c49bff'][i];
      g.beginPath();
      g.arc(x - w / 2 + 2 + i * (w / 3.2), y + h / 2 + 4, 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  windows.push([x, y]);
  // mullions are drawn over the light each frame by the scene; store size via a second entry
}

// A chunky prefab building: stone footing, riveted wall panels, tiled roof with a chimney,
// framed windows, a proper door and a sign.
function building(g: Ctx, cx: number, base: number, w: number, wall: string, roof: string, label: string, labelColor: string) {
  const hgt = w * 0.62;
  const x = cx - w / 2;
  shadow(g, cx, base + 4, w * 0.62, 10);
  // chimney with bricks
  const chx = cx + w * 0.26;
  g.fillStyle = '#b0645a';
  g.beginPath();
  g.roundRect(chx - 8, base - hgt - 34, 16, 30, 3);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
  g.strokeStyle = 'rgba(60,20,20,0.5)';
  g.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.moveTo(chx - 8, base - hgt - 28 + k * 7);
    g.lineTo(chx + 8, base - hgt - 28 + k * 7);
    g.stroke();
  }
  // wall
  const wg = g.createLinearGradient(x, 0, x + w, 0);
  wg.addColorStop(0, shade(wall, 18));
  wg.addColorStop(0.6, wall);
  wg.addColorStop(1, shade(wall, -22));
  g.fillStyle = wg;
  g.beginPath();
  g.roundRect(x, base - hgt, w, hgt, 12);
  g.fill();
  g.save();
  g.clip();
  const rr = rng(Math.round(cx * 7));
  // plaster: faint horizontal courses, flecks and wear
  g.strokeStyle = 'rgba(29,20,51,0.07)';
  g.lineWidth = 1;
  for (let yy = base - hgt + 8; yy < base; yy += 9) {
    g.beginPath();
    g.moveTo(x, yy + rr() * 2);
    g.lineTo(x + w, yy + rr() * 2);
    g.stroke();
  }
  speckle(g, x, base - hgt, w, hgt, Math.round(w * hgt / 40), ['rgba(29,20,51,0.12)', 'rgba(255,255,255,0.35)', 'rgba(120,80,50,0.12)'], rr);
  weather(g, x, base - hgt, w, base);
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(x, base - hgt, w, hgt, 12);
  g.stroke();
  // panels with rivets
  g.strokeStyle = 'rgba(29,20,51,0.2)';
  g.lineWidth = 1.5;
  for (let k = 1; k < 4; k++) {
    g.beginPath();
    g.moveTo(x + (w * k) / 4, base - hgt + 24);
    g.lineTo(x + (w * k) / 4, base - 12);
    g.stroke();
    rivets(g, [x + (w * k) / 4 - 4, x + (w * k) / 4 + 4], base - hgt + 30);
  }
  // stone footing: separate cut stones, each lit from above
  g.fillStyle = '#6f7789';
  g.beginPath();
  g.roundRect(x - 3, base - 12, w + 6, 12, 4);
  g.fill();
  const sr = rng(Math.round(cx * 13));
  for (let sx = x - 2; sx < x + w + 2; ) {
    const sw2 = Math.min(x + w + 2 - sx, 11 + sr() * 9);
    const stg = g.createLinearGradient(0, base - 11, 0, base - 1);
    const tone = 150 + Math.floor(sr() * 30);
    stg.addColorStop(0, `rgb(${tone + 25},${tone + 30},${tone + 45})`);
    stg.addColorStop(1, `rgb(${tone - 30},${tone - 25},${tone - 10})`);
    g.fillStyle = stg;
    g.beginPath();
    g.roundRect(sx + 0.8, base - 11, sw2 - 1.6, 10, 2.5);
    g.fill();
    sx += sw2;
  }
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.roundRect(x - 3, base - 12, w + 6, 12, 4);
  g.stroke();
  // roof with scalloped tiles
  const ry = base - hgt - 16;
  g.fillStyle = roof;
  g.beginPath();
  g.roundRect(x - 10, ry, w + 20, 22, 10);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  g.save();
  g.beginPath();
  g.roundRect(x - 10, ry, w + 20, 22, 10);
  g.clip();
  // scalloped tiles in whole numbers per row, kept clear of the rounded ends; each row
  // overlaps the one above and alternate rows are offset by half a tile
  const left = x - 4;
  const span = w + 8;
  const n = Math.max(4, Math.round(span / 14));
  const tw = span / n;
  // ridge cap along the top
  g.fillStyle = shade(roof, 25);
  g.fillRect(x - 10, ry, w + 20, 4);
  for (let row = 0; row < 3; row++) {
    const top = ry + 3 + row * 5;
    const odd = row % 2 === 1;
    const count = odd ? n - 1 : n;
    for (let i = 0; i < count; i++) {
      const tx = left + (odd ? tw / 2 : 0) + i * tw;
      const tg = g.createLinearGradient(0, top, 0, top + 7);
      tg.addColorStop(0, shade(roof, 8));
      tg.addColorStop(1, shade(roof, -22));
      g.fillStyle = tg;
      g.beginPath();
      g.moveTo(tx, top);
      g.lineTo(tx + tw, top);
      g.lineTo(tx + tw, top + 1.5);
      g.ellipse(tx + tw / 2, top + 1.5, tw / 2, 5, 0, 0, Math.PI);
      g.closePath();
      g.fill();
      g.strokeStyle = shade(roof, -50);
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(tx + tw / 2, top + 1.5, tw / 2, 5, 0, 0, Math.PI);
      g.stroke();
      g.strokeStyle = shade(roof, 45);
      g.lineWidth = 0.9;
      g.beginPath();
      g.ellipse(tx + tw / 2, top + 1.5, tw / 2 - 2.2, 3.2, 0, Math.PI * 0.2, Math.PI * 0.6);
      g.stroke();
    }
  }
  // eave strip under the last row
  g.fillStyle = shade(roof, -40);
  g.fillRect(x - 10, ry + 19, w + 20, 3);
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.fillRect(x - 10, ry + 1, w + 20, 1.5);
  g.restore();
  // antenna dish on the roof
  const ax = cx - w * 0.3;
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(ax, ry);
  g.lineTo(ax, ry - 14);
  g.stroke();
  g.fillStyle = '#d9d4ec';
  g.beginPath();
  g.ellipse(ax, ry - 16, 9, 4, -0.4, 0, Math.PI);
  g.closePath();
  g.fill();
  g.stroke();
  // windows
  windowFrame(g, cx - w * 0.3, base - hgt * 0.55, 20, 18);
  windowFrame(g, cx + w * 0.3, base - hgt * 0.55, 20, 18);
  if (label.includes('DEPOT')) depotDoor(g, cx, base);
  else {
    // door with frame, small round window and a mat
    g.fillStyle = shade(wall, -40);
    g.beginPath();
    g.roundRect(cx - 17, base - 46, 34, 46, [14, 14, 0, 0]);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.stroke();
    const dg = g.createLinearGradient(cx - 13, 0, cx + 13, 0);
    dg.addColorStop(0, '#4a3f6b');
    dg.addColorStop(1, '#2a2148');
    g.fillStyle = dg;
    g.beginPath();
    g.roundRect(cx - 13, base - 42, 26, 42, [11, 11, 0, 0]);
    g.fill();
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 1;
    for (const px of [cx - 6.5, cx, cx + 6.5]) {
      g.beginPath();
      g.moveTo(px, base - 38);
      g.lineTo(px, base - 1);
      g.stroke();
    }
    g.fillStyle = '#8d97a8';
    for (const hy of [base - 34, base - 10]) g.fillRect(cx - 13, hy, 5, 2.5);
    g.fillStyle = '#ffe3a0';
    g.beginPath();
    g.arc(cx, base - 30, 5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    windows.push([cx, base - 30]);
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.arc(cx + 8, base - 16, 2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#c96a4a';
    g.beginPath();
    g.roundRect(cx - 16, base + 1, 32, 5, 2);
    g.fill();
  }
  // potted plants by the door
  for (const px of [cx - 26, cx + 26]) pot(g, px, base);
  sign(g, cx, base - hgt + 14, label, labelColor);
}

// The depot's entrance: a glazed double door in a metal frame with a crossbar, handles, a
// kick plate, a warning stripe on the threshold and a small status light above.
function depotDoor(g: Ctx, cx: number, base: number) {
  g.fillStyle = '#c3cbd8';
  g.beginPath();
  g.roundRect(cx - 18, base - 47, 36, 47, [8, 8, 0, 0]);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
  const dgl = g.createLinearGradient(0, base - 44, 0, base);
  dgl.addColorStop(0, '#6f97a7');
  dgl.addColorStop(1, '#2f4658');
  g.fillStyle = dgl;
  g.beginPath();
  g.roundRect(cx - 14, base - 43, 28, 43, [5, 5, 0, 0]);
  g.fill();
  g.lineWidth = 1.6;
  g.stroke();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.2)';
  g.beginPath();
  g.moveTo(cx - 12, base - 18);
  g.lineTo(cx - 3, base - 42);
  g.lineTo(cx + 2, base - 42);
  g.lineTo(cx - 7, base - 18);
  g.closePath();
  g.fill();
  // kick plate
  g.fillStyle = '#8d97a8';
  g.fillRect(cx - 14, base - 9, 28, 9);
  g.fillStyle = 'rgba(29,20,51,0.35)';
  g.fillRect(cx - 14, base - 9.8, 28, 1.2);
  g.restore();
  inkLine(g, 1.6, '#c3cbd8', () => {
    g.moveTo(cx, base - 43);
    g.lineTo(cx, base);
    g.moveTo(cx - 14, base - 26);
    g.lineTo(cx + 14, base - 26);
  });
  rivets(g, [cx - 10, cx - 4, cx + 4, cx + 10], base - 4.5, '#5f6878');
  g.fillStyle = '#ffd166';
  for (const hx of [cx - 3.2, cx + 3.2]) {
    g.beginPath();
    g.roundRect(hx - 0.9, base - 22, 1.8, 7, 0.9);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 0.8;
    g.stroke();
  }
  // threshold with a hazard stripe
  g.beginPath();
  g.roundRect(cx - 19, base, 38, 5, 1.5);
  g.fillStyle = '#ffc93c';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#2a2148';
  for (let x = cx - 22; x < cx + 22; x += 7) {
    g.beginPath();
    g.moveTo(x, base + 5);
    g.lineTo(x + 3, base);
    g.lineTo(x + 6, base);
    g.lineTo(x + 3, base + 5);
    g.closePath();
    g.fill();
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 1.4;
  g.stroke();
  // status light over the frame
  g.beginPath();
  g.roundRect(cx - 4, base - 53, 8, 4.5, 2);
  g.fillStyle = '#8dff8a';
  g.fill();
  g.lineWidth = 1.2;
  g.stroke();
}

function pot(g: Ctx, x: number, base: number) {
  const leaves = [[-4, -16, 5], [3, -18, 5.5], [0, -22, 4.5]];
  // every clump is inked first and filled after, so only the bush's outer edge keeps a thin line
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  for (const [dx, dy, rr] of leaves) {
    g.beginPath();
    g.arc(x + dx, base + dy, rr, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = '#5aa86a';
  for (const [dx, dy, rr] of leaves) {
    g.beginPath();
    g.arc(x + dx, base + dy, rr, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath();
  g.arc(x - 2, base - 21, 2.2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c96a4a';
  g.beginPath();
  g.moveTo(x - 7, base - 12);
  g.lineTo(x + 7, base - 12);
  g.lineTo(x + 5, base);
  g.lineTo(x - 5, base);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
}

// A home: either a round pod with a porthole and a solar panel, or a cottage with a gabled roof.
function house(g: Ctx, cx: number, base: number, w: number, roof: string, wall: string, pod: boolean, ground = (_x: number) => base) {
  if (pod) {
    podHome(g, cx, base, w, roof, wall);
    return;
  }
  const hgt = w * 0.8;
  shadow(g, cx, base + 3, w * 0.62, 8);
  {
    // cottage: plank walls and a gabled shingle roof
    const x = cx - w / 2;
    const wgr = g.createLinearGradient(x, 0, x + w, 0);
    wgr.addColorStop(0, shade(wall, 15));
    wgr.addColorStop(1, shade(wall, -20));
    g.fillStyle = wgr;
    g.beginPath();
    g.roundRect(x, base - hgt, w, hgt, 6);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.strokeStyle = 'rgba(100,60,30,0.35)';
    g.lineWidth = 1;
    for (let yy = base - hgt + 8; yy < base - 2; yy += 7) {
      g.beginPath();
      g.moveTo(x + 2, yy);
      g.lineTo(x + w - 2, yy);
      g.stroke();
    }
    g.fillStyle = roof;
    g.beginPath();
    g.moveTo(x - 8, base - hgt + 4);
    g.lineTo(cx, base - hgt - w * 0.36);
    g.lineTo(x + w + 8, base - hgt + 4);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.save();
    g.clip();
    g.strokeStyle = shade(roof, -35);
    g.lineWidth = 1.2;
    for (let yy = base - hgt - w * 0.3; yy < base - hgt + 4; yy += 6) {
      g.beginPath();
      g.moveTo(x - 8, yy);
      g.lineTo(x + w + 8, yy);
      g.stroke();
    }
    g.restore();
    windowFrame(g, cx + w * 0.26, base - hgt * 0.55, 11, 10, false);
    // a shovel and a rake leaning on the wall, a watering can at their feet
    gardenTools(g, x + w, base - hgt, base, ground);
  }
  // the door, set to one side so the window stays clear
  const dx = cx - w * 0.14;
  g.fillStyle = shade('#c98a4a', -25);
  g.beginPath();
  g.roundRect(dx - 9, base - 24, 18, 24, [8, 8, 0, 0]);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  const dg = g.createLinearGradient(dx - 7, 0, dx + 7, 0);
  dg.addColorStop(0, '#4a3f6b');
  dg.addColorStop(1, '#2a2148');
  g.fillStyle = dg;
  g.beginPath();
  g.roundRect(dx - 6.5, base - 21, 13, 21, [6, 6, 0, 0]);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(dx, base - 19);
  g.lineTo(dx, base - 1);
  g.stroke();
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.arc(dx + 3.8, base - 10, 1.4, 0, Math.PI * 2);
  g.fill();
}

// The meadow's top edge at x, for a world w wide with its ground line at gy (matches the
// curve worldSteps draws).
function meadowY(x: number, w: number, gy: number) {
  const segs = DISTRICTS.length * 2;
  const seg = w / segs;
  const i = Math.max(0, Math.min(segs - 1, Math.floor(x / seg)));
  const t = x / seg - i;
  const c = gy - 10 - (i % 2) * 8;
  return (1 - t) * (1 - t) * (gy + 6) + 2 * t * (1 - t) * c + t * t * (gy + 6);
}

// Garden tools by a shed whose right wall is at x (wall top `top`, floor `base`): a rake and a
// spade leaning on the wall's corner (their tops touch it, their feet are out in the grass, a
// small shadow where each rests), and a watering can in front.
function gardenTools(g: Ctx, x: number, top: number, base: number, ground: (x: number) => number) {
  const handle = (x0: number, y0: number, x1: number, y1: number) => {
    for (const [lw, col] of [[4, INK], [2.2, '#b07a4a']] as [number, string][]) {
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
  };
  // where a tool's top rests on the corner: a soft shadow on the wall just beside it
  const rest = (ty: number) => {
    g.fillStyle = 'rgba(29,20,51,0.22)';
    g.beginPath();
    g.ellipse(x - 2.5, ty + 3, 2.5, 4.5, 0, 0, Math.PI * 2);
    g.fill();
  };
  // rake, behind: toothed head up against the corner
  const rfx = x + 5;
  const rfy = ground(rfx) + 4;
  const rtx = x + 2;
  // tools stand about half as tall as the wall
  const rty = base - (base - top) * 0.5;
  rest(rty);
  handle(rfx, rfy, rtx, rty);
  g.save();
  g.translate(rtx, rty);
  g.rotate(Math.atan2(rtx - rfx, rfy - rty));
  g.fillStyle = '#8d97a8';
  g.strokeStyle = INK;
  g.lineWidth = 1.3;
  g.beginPath();
  g.roundRect(-4.5, -2, 9, 2.6, 1);
  g.fill();
  g.stroke();
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(-3.6 + i * 2.4, -2);
    g.lineTo(-3.6 + i * 2.4, -4.8);
    g.stroke();
  }
  g.restore();
  // spade, in front: short T grip at the top, blade resting in the grass
  const sfx = x + 7;
  const sfy = ground(sfx) + 5;
  const stx = x + 2.5;
  const sty = base - (base - top) * 0.62;
  rest(sty + 3);
  const ang = Math.atan2(stx - sfx, sfy - sty);
  const len = Math.hypot(stx - sfx, sfy - sty);
  g.save();
  g.translate(sfx, sfy);
  g.rotate(ang);
  handle(0, -9, 0, -len);
  handle(-2.2, -len - 0.6, 2.2, -len - 0.6);
  g.strokeStyle = INK;
  const bl = g.createLinearGradient(-4, 0, 4, 0);
  bl.addColorStop(0, '#e6ebf2');
  bl.addColorStop(1, '#8d97a8');
  g.fillStyle = bl;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(-4, -10);
  g.lineTo(4, -10);
  g.lineTo(4, -4);
  g.quadraticCurveTo(3.6, 0, 0, 0.5);
  g.quadraticCurveTo(-3.6, 0, -4, -4);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#6b7484';
  g.beginPath();
  g.roundRect(-1.6, -12.5, 3.2, 3, 0.8);
  g.fill();
  g.stroke();
  g.restore();
  // watering can on the grass in front of the corner; the spout is drawn first so the body
  // covers its root
  const cx = x - 6;
  const cy = Math.max(base, ground(cx)) + 9;
  shadow(g, cx + 1, cy, 9, 2.5);
  g.strokeStyle = INK;
  g.lineCap = 'round';
  for (const [lw, col] of [[3.4, INK], [1.6, '#3fb8af']] as [number, string][]) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(cx + 3, cy - 3);
    g.lineTo(cx + 10, cy - 10);
    g.stroke();
  }
  g.save();
  g.translate(cx + 10.5, cy - 10.5);
  g.rotate(-Math.PI / 4);
  g.fillStyle = '#4ecdc4';
  g.strokeStyle = INK;
  g.lineWidth = 1.2;
  g.beginPath();
  g.roundRect(-0.5, -2.4, 2.5, 4.8, 1);
  g.fill();
  g.stroke();
  g.restore();
  const cg = g.createLinearGradient(cx - 5, 0, cx + 5, 0);
  cg.addColorStop(0, '#6fe0d8');
  cg.addColorStop(1, '#36aaa2');
  g.fillStyle = cg;
  g.strokeStyle = INK;
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(cx - 4.2, cy - 9);
  g.lineTo(cx + 4.2, cy - 9);
  g.lineTo(cx + 5, cy);
  g.lineTo(cx - 5, cy);
  g.closePath();
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(cx - 0.6, cy - 9, 3.4, Math.PI, 0);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.fillRect(cx - 3.3, cy - 7.5, 1.5, 5.5);
}

// An ornate street lamp: footed base, fluted post and a glass lantern.
function lampPost(g: Ctx, x: number, y: number) {
  shadow(g, x, y + 3, 14, 4);
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.fillStyle = '#4a5265';
  g.beginPath();
  g.roundRect(x - 7, y - 5, 14, 7, 3);
  g.fill();
  g.stroke();
  const pg = g.createLinearGradient(x - 3, 0, x + 3, 0);
  pg.addColorStop(0, '#8d97a8');
  pg.addColorStop(1, '#4a5265');
  g.fillStyle = pg;
  g.beginPath();
  g.roundRect(x - 3, y - 58, 6, 54, 3);
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgba(29,20,51,0.4)';
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(x, y - 56);
  g.lineTo(x, y - 6);
  g.stroke();
  const glow = g.createRadialGradient(x, y - 66, 0, x, y - 66, 38);
  glow.addColorStop(0, 'rgba(255,241,168,0.5)');
  glow.addColorStop(1, 'rgba(255,241,168,0)');
  g.fillStyle = glow;
  g.fillRect(x - 38, y - 104, 76, 76);
  g.fillStyle = '#3a3150';
  g.beginPath();
  g.moveTo(x - 9, y - 74);
  g.lineTo(x + 9, y - 74);
  g.lineTo(x + 5, y - 79);
  g.lineTo(x - 5, y - 79);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#fff1a8';
  g.beginPath();
  g.roundRect(x - 7, y - 74, 14, 15, 3);
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgba(29,20,51,0.6)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x, y - 74);
  g.lineTo(x, y - 59);
  g.stroke();
  g.fillStyle = '#3a3150';
  g.fillRect(x - 8, y - 60, 16, 3);
}

// A scalloped red-and-cream striped awning over a window.
function awning(g: Ctx, x: number, y: number, w: number) {
  const n = 4;
  const sw = w / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? '#fff1d6' : '#ff7a5a';
    g.beginPath();
    g.moveTo(x - w / 2 + i * sw, y);
    g.lineTo(x - w / 2 + (i + 1) * sw, y);
    g.lineTo(x - w / 2 + (i + 1) * sw, y + 7);
    g.quadraticCurveTo(x - w / 2 + (i + 0.5) * sw, y + 12, x - w / 2 + i * sw, y + 7);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.lineTo(x + w / 2, y);
  g.lineTo(x + w / 2, y + 7);
  for (let i = n - 1; i >= 0; i--) g.quadraticCurveTo(x - w / 2 + (i + 0.5) * sw, y + 12, x - w / 2 + i * sw, y + 7);
  g.closePath();
  g.stroke();
}


// A plank of wood: shaded top to bottom, inked, with a light top edge, grain and a nail at each end.
function woodPlank(g: Ctx, x: number, y: number, w: number, h: number, light = '#e7b273', dark = '#a8683a', nails = true) {
  const pg = g.createLinearGradient(0, y, 0, y + h);
  pg.addColorStop(0, light);
  pg.addColorStop(1, dark);
  g.fillStyle = pg;
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(2, h / 3));
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.7;
  g.stroke();
  g.lineWidth = 0.8;
  g.strokeStyle = 'rgba(255,240,210,0.4)';
  g.beginPath();
  g.moveTo(x + 2.5, y + 1.3);
  g.lineTo(x + w - 2.5, y + 1.3);
  g.stroke();
  if (h > 4) {
    g.strokeStyle = 'rgba(80,40,15,0.35)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(x + w * 0.12, y + h * 0.6);
    g.quadraticCurveTo(x + w * 0.35, y + h * 0.45, x + w * 0.55, y + h * 0.62);
    g.moveTo(x + w * 0.66, y + h * 0.4);
    g.lineTo(x + w * 0.85, y + h * 0.42);
    g.stroke();
  }
  if (nails) {
    g.fillStyle = 'rgba(40,30,50,0.75)';
    for (const nx of [x + 3.5, x + w - 3.5]) {
      g.beginPath();
      g.arc(nx, y + h / 2, 0.9, 0, Math.PI * 2);
      g.fill();
    }
  }
}

// An inked line drawn twice, dark then a lighter core, for iron and stems.
function inkLine(g: Ctx, width: number, core: string, path: () => void) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [lw, col] of [[width + 2, INK], [width, core]] as [number, string][]) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    path();
    g.stroke();
  }
}

// The string lights' colours in each district (Leisure, Greenhouse, Trade): party colours,
// flower colours, and warm work lights.
const LANTERN_HUES = [
  ['#ffd166', '#ff9f6b', '#9ff0ff'],
  ['#b8ff8a', '#ff9fd0', '#fff2a8'],
  ['#ffd166', '#fff4d6', '#ffb347'],
];

// A porter's handcart, bottom centre at (x, y): a plank bed on two spoked wheels, a pull
// handle on the left and a tub heaped with ore fresh off the asteroids, Eon Crystals in it.
function handcart(g: Ctx, x: number, y: number) {
  shadow(g, x, y + 2, 40, 5);
  // handle and its crossbar
  inkLine(g, 2.2, '#7e4a24', () => {
    g.moveTo(x - 30, y - 12);
    g.lineTo(x - 46, y - 30);
  });
  inkLine(g, 2.2, '#7e4a24', () => {
    g.moveTo(x - 50, y - 33);
    g.lineTo(x - 42, y - 27);
  });
  // the load: a heap of ore rocks, back ones first, with crystal shards poking out of it
  const rock = (rx: number, ry: number, r: number, tone: string, seed: number) => {
    g.fillStyle = tone;
    g.beginPath();
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const rr = r * (0.82 + 0.18 * Math.sin(seed + k * 2.3));
      const px = rx + Math.cos(a) * rr;
      const py = ry + Math.sin(a) * rr * 0.85;
      if (k) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.lineJoin = 'round';
    g.stroke();
    // a lit top edge and a couple of pits
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.beginPath();
    g.ellipse(rx - r * 0.25, ry - r * 0.35, r * 0.4, r * 0.18, -0.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(30,25,45,0.35)';
    g.beginPath();
    g.arc(rx + r * 0.3, ry + r * 0.1, r * 0.14, 0, Math.PI * 2);
    g.arc(rx - r * 0.2, ry + r * 0.35, r * 0.1, 0, Math.PI * 2);
    g.fill();
  };
  const shard = (sx: number, sy: number, h: number, lean: number) => {
    g.save();
    g.translate(sx, sy);
    g.rotate(lean);
    g.fillStyle = '#7fe3ff';
    g.beginPath();
    g.moveTo(0, -h);
    g.lineTo(h * 0.28, -h * 0.55);
    g.lineTo(h * 0.2, 0);
    g.lineTo(-h * 0.2, 0);
    g.lineTo(-h * 0.28, -h * 0.55);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.3;
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.moveTo(-h * 0.06, -h * 0.85);
    g.lineTo(-h * 0.16, -h * 0.5);
    g.lineTo(-h * 0.08, -h * 0.15);
    g.closePath();
    g.fill();
    g.restore();
  };
  const sh = (i: number) => shard(x + HANDCART_SHARDS[i][0], y + HANDCART_SHARDS[i][1], HANDCART_SHARDS[i][2], HANDCART_SHARDS[i][3]);
  rock(x - 12, y - 32, 9, '#8a7f8f', 1);
  rock(x + 11, y - 33, 9.5, '#7a7088', 4);
  sh(0);
  sh(1);
  rock(x - 2, y - 39, 8, '#978c9c', 7);
  sh(2);
  rock(x - 19, y - 27, 7.5, '#857b8c', 2);
  rock(x + 4, y - 28, 9, '#8f8496', 5);
  sh(3);
  rock(x + 21, y - 26, 7, '#7d7389', 9);
  // the tub: a low bin with sloped sides and a rim, sitting on the bed
  g.fillStyle = '#5f6878';
  g.beginPath();
  g.moveTo(x - 29, y - 25);
  g.lineTo(x + 29, y - 25);
  g.lineTo(x + 26, y - 16);
  g.lineTo(x - 26, y - 16);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = '#8d97a8';
  g.beginPath();
  g.roundRect(x - 31, y - 27.5, 62, 4, 2);
  g.fill();
  g.lineWidth = 1.6;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(x - 27, y - 22, 52, 1.5);
  for (const rx of [x - 20, x, x + 20]) {
    g.fillStyle = 'rgba(29,20,51,0.55)';
    g.beginPath();
    g.arc(rx, y - 20.5, 1, 0, Math.PI * 2);
    g.fill();
  }
  // bed
  woodPlank(g, x - 32, y - 17, 64, 6);
  // wheels
  for (const wx of [x - 20, x + 20]) {
    g.fillStyle = '#5f6878';
    g.beginPath();
    g.arc(wx, y - 6, 8, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.stroke();
    g.strokeStyle = '#c8ced8';
    g.lineWidth = 1.2;
    g.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 4;
      g.moveTo(wx - Math.cos(a) * 6, y - 6 - Math.sin(a) * 6);
      g.lineTo(wx + Math.cos(a) * 6, y - 6 + Math.sin(a) * 6);
    }
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(wx, y - 6, 2, 0, Math.PI * 2);
    g.fill();
  }
}

// How much bigger than its drawing the Eon Mine is painted on a 402 px wide screen; narrower
// screens shrink it in step so it keeps its place beside the cart.
const MINE_SCALE = 1.45;
// Where the mine stands: its centre as a share of the screen width into the world (the Trade
// District spans 2 to 3), and how far below the path its foot sits.
const MINE_AT = { x: 2.79, drop: 92 };
// The working miner's loop in seconds: it drills for `drill`, then rests the bit for the rest.
const MINER_WORK = { loop: 5.4, drill: 2.6 };
// The resting miner stays awake and looks about for a random `awake` span (seconds, picked when
// its last nap ends), then nods off over `sink` seconds and jerks awake again.
const MINER_NAP = { awake: [30, 60] as const, sink: 5 };
// The ore cart's trips, in seconds: it stays down the mine for a random `away` span (picked as it
// goes), comes up out of the dark loaded over `dark`, rolls down to the buffer over `roll` and waits
// while the resting miner empties it, then rolls back up and sinks into the dark. `stop` is where
// it halts against the buffer and `mouth` where it meets the dark, as shares of the rails.
const MINE_CART = { away: [60, 1200] as const, dark: 1.2, roll: 3, stop: 0.63, mouth: 0.1 };
// The resting miner's haul once the cart is in, step by step in seconds: a moment after the cart
// stops (`react`) it wakes, takes up its pickaxe and rolls to the buffer. For each piece of the
// load it reaches over the buffer and taps the piece loose (`taps` light taps), hooks the pickaxe
// on its side, rolls up to the cart, lifts the piece out and over its head, carries it back and up
// to the handcart, turns, tosses it onto the heap (where it settles over `settle`), comes back
// down and takes the pickaxe up again. After the last piece it leans the pickaxe on its side and naps.
const MINE_HAUL = { react: 0.3, wake: 0.6, take: 0.8, toTap: 1, raise: 0.35, tap: 0.5, taps: 3, hook: 0.45, toCart: 0.7, reach: 0.35, lift: 0.6, slide: 0.5, along: 1.6, up: 3, turn: 0.4, toss: 0.6, settle: 0.4, down: 3, unhook: 0.5, fetch: 0.8 };
// Where the resting miner works, in the mine's units: its resting spot (where it also turns on the
// way to the handcart), where it taps the load from, and where it stands to lift a piece out.
const MINE_SPOTS = { rest: { x: -56, y: 9 }, tap: { x: -47, y: 10 }, cart: { x: -40, y: 10 } };
// The resting miner's pickaxe: its size against the drawing's full size, and the angle it leans
// at against the droid's right side.
const PICK = 0.65;
const PICK_REST = Math.atan2(-18, -5);
// The area the mine's moving parts keep to, in its own units from its foot: from the handcart to
// the sparks at the boulder, and up to a piece held overhead.
const MINE_BOX = { left: -112, right: 72, top: -76, bottom: 34 };
// The handcart beside the mine: its place as a share of the screen width into the world and how
// far below the path its wheels stand, and where on its heap a tossed piece lands (from its base).
const HANDCART_AT = { x: 2.53, drop: 64, land: { x: 12, y: -39 } };
// The boulder the working miner drills, centre and size in the mine's own units.
const MINE_ROCK = { x: 42.2, y: 0, rx: 10, ry: 9 };
// The crystals growing out of the mound: foot, height and lean, in the mine's own units.
const MINE_SHARDS: [number, number, number, number][] = [[-24, -37, 12, -0.1], [-18, -39, 8, 0.08], [30, -31, 11, 0.12], [40, -17, 7, 0.22]];
// The crystals in the handcart's heap, the same way in screen pixels from its base.
const HANDCART_SHARDS: [number, number, number, number][] = [[1, -34, 16, 0.1], [-21, -28, 12, -0.5], [21, -29, 12, 0.5], [-8, -27, 10, -0.15]];
// The ore cart's load, front to back: three rocks and an Eon Crystal (`r` is a rock's radius or the
// crystal's height). `at[n]` is where a piece sits in the tub (cart units) once n pieces in front
// of it are gone: as the front piece is lifted out the rest slide down the tilted tub.
type LoadPiece = { crystal: boolean; r: number; tone: string; seed: number; at: [number, number][] };
const MINE_LOAD: LoadPiece[] = [
  { crystal: false, r: 4, tone: '#857b8c', seed: 1, at: [[-6, -15.2]] },
  { crystal: true, r: 8.5, tone: '#7fe3ff', seed: 0, at: [[1.5, -15], [-4.5, -14]] },
  { crystal: false, r: 4.6, tone: '#8f8496', seed: 4, at: [[0, -16.6], [-6, -15.2], [-6, -15.2]] },
  { crystal: false, r: 4.4, tone: '#7d7389', seed: 7, at: [[5.5, -15.4], [0, -16.6], [0, -16.6], [-6, -15.2]] },
];

// A small Eon Crystal mine, bottom centre at (x, y), drawn k times its base size: a rocky
// mound with crystals growing out of it, a timber-framed tunnel mouth with a lantern, and rails
// running out of the dark tunnel. The buffer stop, lantern, ore cart, boulder and the two miner
// droids are drawn by mineLive, so the cart can sit behind the buffer and things move.
function mine(g: Ctx, x0: number, y0: number, k: number) {
  g.save();
  g.translate(x0, y0);
  g.scale(k, k);
  const x = 0;
  const y = 0;
  shadow(g, x, y + 1, 50, 6);
  // the mound
  const pts: [number, number][] = [[-48, 0], [-44, -16], [-34, -30], [-20, -40], [-4, -45], [12, -43], [26, -37], [38, -26], [46, -12], [49, 0]];
  const rg = g.createLinearGradient(x, y - 45, x, y);
  rg.addColorStop(0, '#9a90a8');
  rg.addColorStop(1, '#6b6278');
  g.fillStyle = rg;
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(x + px, y + py) : g.moveTo(x + px, y + py)));
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.lineJoin = 'round';
  g.stroke();
  // cracks and a lit ridge
  g.strokeStyle = 'rgba(29,20,51,0.45)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x - 36, y - 20);
  g.lineTo(x - 30, y - 14);
  g.lineTo(x - 33, y - 8);
  g.moveTo(x + 30, y - 30);
  g.lineTo(x + 34, y - 22);
  g.moveTo(x + 22, y - 12);
  g.lineTo(x + 28, y - 8);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.3)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(x - 30, y - 33);
  g.quadraticCurveTo(x - 14, y - 43, x + 4, y - 42);
  g.stroke();
  // crystals growing out of the rock
  const shard = mineShard(g);
  for (const [sx, sy, h, lean] of MINE_SHARDS) shard(x + sx, y + sy, h, lean);
  // tunnel mouth: dark inside with lantern light on the floor
  const mx = x - 2;
  g.fillStyle = '#1d1433';
  g.beginPath();
  g.moveTo(mx - 14, y);
  g.lineTo(mx - 14, y - 22);
  g.quadraticCurveTo(mx, y - 34, mx + 14, y - 22);
  g.lineTo(mx + 14, y);
  g.closePath();
  g.fill();
  const lg = g.createRadialGradient(mx, y - 3, 1, mx, y - 3, 14);
  lg.addColorStop(0, 'rgba(255,190,90,0.45)');
  lg.addColorStop(1, 'rgba(255,190,90,0)');
  g.fillStyle = lg;
  g.fillRect(mx - 14, y - 20, 28, 20);
  // timber frame: two posts and a lintel
  woodPlank(g, mx - 18, y - 27, 5, 27, '#9a6538', '#6b3e20', false);
  woodPlank(g, mx + 13, y - 27, 5, 27, '#9a6538', '#6b3e20', false);
  woodPlank(g, mx - 21, y - 31, 42, 6, '#b77b46', '#8a5530');
  // rails out of the tunnel, angled down to the left towards the path, ending at a buffer stop
  const rail = mineRail;
  g.strokeStyle = '#6b3e20';
  g.lineWidth = 2;
  for (let k = 0; k <= 4; k++) {
    const p = rail(k / 4);
    g.beginPath();
    g.moveTo(p.x - 9, p.y);
    g.lineTo(p.x + 9, p.y);
    g.stroke();
  }
  for (const off of [-6, 6]) {
    inkLine(g, 1.6, '#c8ced8', () => {
      const a = rail(-0.08);
      const b = rail(1.02);
      g.moveTo(a.x + off, a.y - 1);
      g.lineTo(b.x + off, b.y - 1);
    });
  }
  g.restore();
}

// A soft cyan glow brightening a crystal (foot at (x, y), `h` tall, leaning by `lean`), `p` from
// 0 (faint) to 1 (full).
function crystalGlow(g: Ctx, x: number, y: number, h: number, lean: number, p: number) {
  const cx = x + Math.sin(lean) * h * 0.5;
  const cy = y - Math.cos(lean) * h * 0.5;
  const gl = g.createRadialGradient(cx, cy, 0, cx, cy, h * 0.95);
  gl.addColorStop(0, `rgba(127,227,255,${(0.1 + 0.28 * p).toFixed(3)})`);
  gl.addColorStop(1, 'rgba(127,227,255,0)');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = gl;
  g.beginPath();
  g.arc(cx, cy, h * 0.95, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// A glowing crystal growing out of the mine's rock (or riding in its cart), drawn on g.
const mineShard = (g: Ctx) => (sx: number, sy: number, h: number, lean: number) => {
  g.save();
  g.translate(sx, sy);
  g.rotate(lean);
  g.fillStyle = 'rgba(127,227,255,0.3)';
  g.beginPath();
  g.ellipse(0, -h * 0.5, h * 0.55, h * 0.75, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7fe3ff';
  g.beginPath();
  g.moveTo(0, -h);
  g.lineTo(h * 0.3, -h * 0.55);
  g.lineTo(h * 0.22, 0);
  g.lineTo(-h * 0.22, 0);
  g.lineTo(-h * 0.3, -h * 0.55);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.3;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.beginPath();
  g.moveTo(-h * 0.06, -h * 0.85);
  g.lineTo(-h * 0.17, -h * 0.5);
  g.lineTo(-h * 0.08, -h * 0.15);
  g.closePath();
  g.fill();
  g.restore();
};

// The mine's rails, from the tunnel mouth (0) to the buffer stop (1), in the mine's own units.
const mineRail = (t: number) => ({ x: -2 - t * 34, y: t * 9 });

const mineEase = (u: number) => {
  const v = Math.min(1, Math.max(0, u));
  return v * v * (3 - 2 * v);
};
// The cart's tilt on the rails (they fall to the left).
const CART_ANG = Math.atan2(mineRail(1).y - mineRail(0).y, mineRail(1).x - mineRail(0).x) + Math.PI;

// The mine's moving parts at `t` seconds, placed like mine(): the lantern and glinting crystals,
// the ore cart's trips, a droid drilling the boulder, and the resting droid that naps until the cart
// comes in and then hauls its load to the handcart. `hc` is the handcart's base in the mine's units
// and `px` one screen pixel in them.
function mineLive(g: Ctx, x0: number, y0: number, k: number, t: number, calm: boolean, hc: { x: number; y: number }, px: number) {
  g.save();
  g.translate(x0, y0);
  g.scale(k, k);
  const y = 0;
  const mx = -2;
  // the lantern's flicker and swing
  const flick = calm ? 0.85 : 0.82 + 0.1 * Math.sin(t * 7.3) * Math.sin(t * 2.9) + 0.05 * Math.sin(t * 23);
  const swing = calm ? 0 : Math.sin(t * 1.7) * 0.12;
  const floor = g.createRadialGradient(mx, y - 3, 1, mx, y - 3, 15);
  floor.addColorStop(0, `rgba(255,190,90,${(0.32 * flick).toFixed(3)})`);
  floor.addColorStop(1, 'rgba(255,190,90,0)');
  g.fillStyle = floor;
  g.fillRect(mx - 14, y - 20, 28, 20);
  // the mound's crystals catch the light one after another
  if (!calm) {
    MINE_SHARDS.forEach(([sx, sy, h, lean], i) => {
      const u = ((t / 3.1 + i * 0.37) % 1 + 1) % 1;
      if (u > 0.16) return;
      g.globalAlpha = Math.sin((u / 0.16) * Math.PI);
      sparkle(g, sx + Math.sin(lean) * h, sy - Math.cos(lean) * h, 2.6, '#ffffff');
    });
    g.globalAlpha = 1;
  }
  const h = haulAt(t, calm, hc, px);
  const cart = cartAt(t, calm);
  if (cart && cart.depth > 0) cartInDark(g, cart.pos, cart.depth, h, mx);
  else if (cart) oreCart(g, cart.pos, cart.jig ? t : 0, cart.jig, h);
  // the lantern under the lintel, swinging a little on its hook
  g.save();
  g.translate(mx + 9, y - 25);
  g.rotate(swing);
  inkLine(g, 1, '#5f6878', () => {
    g.moveTo(0, 0);
    g.lineTo(0, 4);
  });
  const glow = g.createRadialGradient(0, 7, 0.5, 0, 7, 10);
  glow.addColorStop(0, `rgba(255,214,120,${(0.85 * flick).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(255,214,120,0)');
  g.fillStyle = glow;
  g.beginPath();
  g.arc(0, 7, 10, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.roundRect(-2, 4, 4, 5, 1);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.stroke();
  g.restore();
  // the buffer stop at the rail ends, in front of the cart: two short posts and a low beam with a red plate
  const end = mineRail(1);
  woodPlank(g, end.x - 7, end.y - 7, 3.5, 8, '#9a6538', '#6b3e20', false);
  woodPlank(g, end.x + 3.5, end.y - 7, 3.5, 8, '#9a6538', '#6b3e20', false);
  woodPlank(g, end.x - 9, end.y - 9, 18, 5, '#b77b46', '#8a5530');
  g.fillStyle = '#e84a5f';
  g.beginPath();
  g.roundRect(end.x - 3, end.y - 8.5, 6, 3, 1);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.stroke();
  // droid on watch: yellow body with hazard stripes, a headlamp, tracks and a drill arm
  minerDroid(g, 15, y + 6, 1, false, t, calm);
  // the boulder it drills, drawn over the bit so the tip sinks in
  mineRock(g, t, calm);
  minerDroid(g, h.x, h.y, 1, true, t, calm, h);
  // a chip and a spark where the pickaxe taps the load
  if (h.tap) {
    const { x, y: ty, u } = h.tap;
    g.globalAlpha = 1 - u;
    sparkle(g, x, ty, 1.1 * (1 - u * 0.5), '#ffffff');
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i === 1 ? '#7fe3ff' : '#b3aabf';
      g.beginPath();
      g.arc(x - u * (2.5 + i * 1.6), ty - u * (3.2 - i * 0.6) + u * u * 4, 0.55, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  // a tossed piece flying onto the handcart's heap, then settling in with a puff of dust
  if (h.flying) {
    const f = h.flying;
    if (f.puff > 0) {
      g.fillStyle = '#e4dcec';
      for (const sd of [-1, 1]) {
        g.globalAlpha = 0.5 * (1 - f.puff);
        g.beginPath();
        g.arc(f.x + sd * (2 + f.puff * 4), f.y + 1.5 - f.puff * 2, 1 + f.puff * 1.8, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = f.a;
    loadPiece(g, f.k, f.x, f.y, 0);
    g.globalAlpha = 1;
  }
  g.restore();
}

// The ore cart on its trips (see MINE_CART): where it is on the rails, how far into the dark of the
// tunnel (0 out in the light, 1 gone), and how hard it jostles while rolling. Null while it's away.
function cartAt(t: number, calm: boolean) {
  const C = MINE_CART;
  if (calm) return { pos: C.stop, depth: 0, jig: 0 };
  const cy = mineCycle(t);
  const a = t - cy.out;
  if (a < 0) return null;
  if (a < C.dark) return { pos: C.mouth, depth: 1 - a / C.dark, jig: 0 };
  if (a < C.dark + C.roll) {
    const u = (a - C.dark) / C.roll;
    return { pos: C.mouth + mineEase(u) * (C.stop - C.mouth), depth: 0, jig: Math.sin(u * Math.PI) };
  }
  const b = t - cy.leave;
  if (b < 0) return { pos: C.stop, depth: 0, jig: 0 };
  if (b < C.roll) return { pos: C.stop - mineEase(b / C.roll) * (C.stop - C.mouth), depth: 0, jig: Math.sin((b / C.roll) * Math.PI) };
  if (b < C.roll + C.dark) return { pos: C.mouth, depth: (b - C.roll) / C.dark, jig: 0 };
  return null;
}

// The haul, step by step (see MINE_HAUL), with when each step starts after the hauler wakes.
type HaulStep = { kind: string; k: number; at: number; d: number };
const HAUL_STEPS: HaulStep[] = (() => {
  const H = MINE_HAUL;
  const s: HaulStep[] = [];
  let at = 0;
  const add = (kind: string, d: number, k = -1) => {
    s.push({ kind, k, at, d });
    at += d;
  };
  add('wake', H.wake);
  add('take', H.take);
  add('toTap', H.toTap);
  MINE_LOAD.forEach((_, k) => {
    add('taps', H.raise + H.tap * H.taps, k);
    add('hook', H.hook, k);
    add('toCart', H.toCart, k);
    add('reach', H.reach, k);
    add('lift', H.lift, k);
    add('along', H.along, k);
    add('up', H.up, k);
    add('turn', H.turn, k);
    add('toss', H.toss, k);
    add('down', H.down, k);
    if (k < MINE_LOAD.length - 1) {
      add('unhook', H.unhook, k);
      add('toTap', H.toTap, k);
    }
  });
  add('fetch', H.fetch);
  return s;
})();
const HAUL_LEN = HAUL_STEPS[HAUL_STEPS.length - 1].at + HAUL_STEPS[HAUL_STEPS.length - 1].d;
// the cart leaves once the last piece is lifted out
const HAUL_LEAVE = (() => {
  const s = HAUL_STEPS.filter((p) => p.kind === 'lift').pop()!;
  return s.at + s.d;
})();

// The mine's rounds, worked out in order from fixed seeds as the clock reaches them: each the cart's
// time away (picked as it goes), its return, the haul and the cart leaving again. The hauler naps
// from the end of one haul (`nap0`) until the next cart comes in, each nap round's awake span
// picked as the last one ends.
type MineCycle = { out: number; wake: number; leave: number; home: number; nap0: number; naps: { start: number; awake: number }[]; rand: () => number };
const mineCycles: MineCycle[] = [];
const mineAway = rng(11);
const calmNaps: MineCycle = { out: Infinity, wake: Infinity, leave: Infinity, home: Infinity, nap0: 0, naps: [], rand: rng(7) };

// The first round that isn't over at `t`.
function mineCycle(t: number) {
  const C = MINE_CART;
  while (!mineCycles.length || mineCycles[mineCycles.length - 1].home <= t) {
    const prev = mineCycles[mineCycles.length - 1];
    const gone = prev ? prev.leave + C.roll + C.dark : 0;
    const out = gone + C.away[0] + mineAway() * (C.away[1] - C.away[0]);
    const wake = out + C.dark + C.roll + MINE_HAUL.react;
    mineCycles.push({ out, wake, leave: wake + HAUL_LEAVE, home: wake + HAUL_LEN, nap0: prev ? prev.home : 0, naps: [], rand: rng(7 + mineCycles.length * 977) });
  }
  let lo = 0;
  let hi = mineCycles.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (mineCycles[m].home > t) hi = m;
    else lo = m + 1;
  }
  return mineCycles[lo];
}

// The napping hauler at `t`: looks one way then the other while awake, then its head sinks as it
// nods off with its eye shut, and it jerks awake to start the next round.
function napPose(cy: MineCycle, t: number, calm: boolean) {
  const N = MINER_NAP;
  const len = (r: { awake: number }) => r.awake + N.sink + 0.18;
  const pick = () => N.awake[0] + cy.rand() * (N.awake[1] - N.awake[0]);
  if (!cy.naps.length) cy.naps.push({ start: cy.nap0, awake: pick() });
  let last = cy.naps[cy.naps.length - 1];
  while (t >= last.start + len(last)) {
    last = { start: last.start + len(last), awake: pick() };
    cy.naps.push(last);
  }
  let i = cy.naps.length - 1;
  while (i > 0 && cy.naps[i].start > t) i--;
  const r = cy.naps[i];
  const at = Math.max(0, t - r.start);
  let nod = 0;
  let look = 0;
  let dozing = false;
  if (at < r.awake) look = Math.sin((at / 8) * Math.PI * 2) * 1.6;
  else if (at < r.awake + N.sink) {
    nod = (calm ? 0.6 : 1.6) * mineEase((at - r.awake) / N.sink);
    dozing = at - r.awake > N.sink * 0.35;
  } else nod = calm ? 0 : -0.8 * Math.sin(((at - r.awake - N.sink) / 0.18) * Math.PI);
  return { nod, look, dozing };
}

// A pickaxe pose: the hand's grip in the mine's units, the handle's angle (base to head) and how
// far up the handle the grip is.
type PickPose = { x: number; y: number; a: number; gp: number };
// Where everything about the hauler is at one moment; points are in the mine's units.
type HaulPose = {
  x: number;
  y: number;
  face: number; // 0 facing out of the screen, PI/2 right, -PI/2 left, PI away
  nod: number;
  look: number;
  dozing: boolean;
  restW: number; // how much of its resting breath shows
  lamp: boolean;
  pick: PickPose | null; // null: leaning on its side as it rests
  arm: { x: number; y: number; ext: number } | null; // one arm reaching out in front
  arms: { lx: number; ly: number; rx: number; ry: number; ext: number } | null; // both arms, behind
  item: { k: number; x: number; y: number; rot: number } | null; // a piece it holds
  inCart: { k: number; x: number; y: number; rot: number } | null; // a piece being lifted, still in the tub
  flying: { k: number; x: number; y: number; a: number; puff: number } | null;
  gone: number; // pieces taken out of the cart
  slide: number; // how far the rest have slid down after the last one went
  jig: { k: number; dy: number } | null; // the tapped piece nudged
  tap: { x: number; y: number; u: number } | null; // a tap's chips, u from 0 at the hit to 1
};

// A point in the cart's frame (parked at the buffer) in the mine's units.
function cartPoint(x: number, y: number): [number, number] {
  const p = mineRail(MINE_CART.stop);
  const c = Math.cos(CART_ANG);
  const s = Math.sin(CART_ANG);
  return [p.x + 6 + x * c - y * s, p.y - 1 + x * s + y * c];
}

// Where a carried piece sits over the hauler's head, and where its hands hold it, from its base.
function overhead(k: number) {
  const P = MINE_LOAD[k];
  return P.crystal ? { y: -30, hx: 2.6, hy: -33 } : { y: -30 - P.r, hx: P.r + 1.2, hy: -30 - P.r };
}

// The hauler at `t` (see MINE_HAUL and MINE_SPOTS); `hc` is the handcart's base and `px` a screen
// pixel, in the mine's units.
function haulAt(t: number, calm: boolean, hc: { x: number; y: number }, px: number): HaulPose {
  const S = MINE_SPOTS;
  const H = MINE_HAUL;
  const pose: HaulPose = { x: S.rest.x, y: S.rest.y, face: 0, nod: 0, look: 0, dozing: false, restW: 1, lamp: false, pick: null, arm: null, arms: null, item: null, inCart: null, flying: null, gone: 0, slide: 1, jig: null, tap: null };
  if (calm) return Object.assign(pose, napPose(calmNaps, t, true));
  const cy = mineCycle(t);
  if (t < cy.wake) {
    Object.assign(pose, napPose(cy, t, false));
    pose.restW = Math.min(1, (t - cy.nap0) / 1);
    return pose;
  }
  const tau = t - cy.wake;
  pose.restW = 0;
  pose.lamp = true;
  // pieces lifted out so far, and how far the rest have slid down since
  for (const s of HAUL_STEPS) {
    if (s.kind !== 'lift' || tau < s.at) continue;
    pose.gone = s.k + 1;
    pose.slide = tau < s.at + s.d ? 0 : Math.min(1, (tau - s.at - s.d) / H.slide);
  }
  if (tau >= HAUL_LEAVE) pose.gone = MINE_LOAD.length;
  // a tossed piece settling into the heap
  const land = { x: hc.x + HANDCART_AT.land.x * px, y: hc.y + HANDCART_AT.land.y * px };
  for (const s of HAUL_STEPS) {
    if (s.kind !== 'toss') continue;
    const e = (tau - s.at - s.d) / H.settle;
    if (e >= 0 && e < 1) pose.flying = { k: s.k, x: land.x, y: land.y + 1.5 * mineEase(e), a: 1 - mineEase(e), puff: e };
  }
  const step = HAUL_STEPS.find((s) => tau < s.at + s.d) ?? HAUL_STEPS[HAUL_STEPS.length - 1];
  const u = Math.min(1, (tau - step.at) / step.d);
  const k = step.k;
  const rest = S.rest;
  const at = S.cart;
  const drop = { x: Math.min(hc.x + 26 * px, -55), y: hc.y + 3 * px };
  const work = 1.1;
  const lerp = (a: number, b: number, v: number) => a + (b - a) * v;
  const move = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const v = mineEase(u);
    pose.x = lerp(a.x, b.x, v);
    pose.y = lerp(a.y, b.y, v);
  };
  // turns from one facing to another over the first `span` seconds of the step
  const turn = (a: number, b: number, span: number) => (pose.face = lerp(a, b, mineEase((u * step.d) / span)));
  const blend = (a: PickPose, b: PickPose, v: number, arc = 0): PickPose => ({ x: lerp(a.x, b.x, v), y: lerp(a.y, b.y, v) - arc * Math.sin(v * Math.PI), a: lerp(a.a, b.a, v), gp: lerp(a.gp, b.gp, v) });
  const grip = (bx: number, by: number, a: number, gp: number): PickPose => ({ x: bx + gp * Math.cos(a), y: by + gp * Math.sin(a), a, gp });
  // the pickaxe leaning on the droid's right side as it rests, hooked on that side while it
  // carries, and in its right hand
  const onSide = (gp: number, hooked: boolean) => grip(pose.x + (hooked ? 9.5 : 10), pose.y + (hooked ? -2.5 : 0), hooked ? -1.8 : PICK_REST, gp);
  const hold = (): PickPose => ({ x: pose.x + 9, y: pose.y - 12, a: -1.15, gp: 3 });
  // the front piece of the load (where piece k sits once the ones before it are gone)
  const front = (n: number) => cartPoint(...MINE_LOAD[n].at[n]);
  // the pickaxe tapping piece n, held near the foot of the handle: raised by `off` radians from
  // the hit, which lands its point on the piece's upper front (the point is `TIP` along the
  // handle from the grip and `ACROSS` to the side)
  const TIP = (18.68 - 3.7 + 1.34) * PICK;
  const ACROSS = 4.82 * PICK;
  const tapPose = (n: number, off: number): PickPose => {
    const P = MINE_LOAD[n];
    const [fx, fy] = MINE_LOAD[n].at[n];
    const [tx, ty] = P.crystal ? cartPoint(fx - 1.6, fy - 3.5) : cartPoint(fx - P.r * 0.6, fy - P.r * 0.8);
    const a = -0.25;
    const hx = tx - TIP * Math.cos(a) + ACROSS * Math.sin(a);
    const hy = ty - TIP * Math.sin(a) - ACROSS * Math.cos(a);
    return { x: hx + (0.6 * off) / 0.7, y: hy + (1.2 * off) / 0.7, a: a + off, gp: 3.7 * PICK };
  };
  const tapTip = (n: number) => {
    const p = tapPose(n, 0);
    return { x: p.x + TIP * Math.cos(p.a) - ACROSS * Math.sin(p.a), y: p.y + TIP * Math.sin(p.a) + ACROSS * Math.cos(p.a) };
  };
  const carry = (n: number) => {
    const o = overhead(n);
    pose.item = { k: n, x: pose.x, y: pose.y + o.y, rot: 0 };
    pose.arms = { lx: pose.x - o.hx, ly: pose.y + o.hy, rx: pose.x + o.hx, ry: pose.y + o.hy, ext: 1 };
  };
  const armTo = (p: PickPose | { x: number; y: number }, ext = 1) => (pose.arm = { x: p.x, y: p.y, ext });
  const place = (p: { x: number; y: number }) => {
    pose.x = p.x;
    pose.y = p.y;
  };
  // the steps where the pickaxe stays hooked on its side
  let hooked = false;
  switch (step.kind) {
    case 'wake': {
      // jerks awake if dozing, stops looking about and its breathing settles
      const n = napPose(cy, cy.wake, false);
      const e = mineEase(u);
      pose.nod = n.nod * (1 - e) - (n.dozing ? 0.8 * Math.sin(Math.PI * Math.min(1, u / 0.4)) : 0);
      pose.look = n.look * (1 - e);
      pose.dozing = n.dozing && u < 0.1;
      pose.restW = 1 - e;
      pose.lamp = u > 0.5;
      break;
    }
    case 'take':
      // takes the pickaxe up from its side, turning towards the cart
      if (u < 0.35) {
        pose.pick = onSide(5 * PICK, false);
        armTo(pose.pick, mineEase(u / 0.35));
      } else {
        const v = (u - 0.35) / 0.65;
        pose.face = work * mineEase(v);
        pose.pick = blend(onSide(5 * PICK, false), hold(), mineEase(v), 1.5);
        armTo(pose.pick);
      }
      break;
    case 'toTap':
      move(rest, S.tap);
      if (k < 0) turn(work, work, 1);
      else pose.face = work;
      pose.pick = hold();
      armTo(pose.pick);
      break;
    case 'taps': {
      place(S.tap);
      pose.face = work;
      const q = u * step.d;
      if (q < H.raise) pose.pick = blend(hold(), tapPose(k, -0.7), mineEase(q / H.raise));
      else {
        const i = Math.min(H.taps - 1, Math.floor((q - H.raise) / H.tap));
        const w = (q - H.raise - i * H.tap) / H.tap;
        // swings down faster and faster, rests on the hit, then lifts again
        const off = w < 0.3 ? -0.7 * (1 - (w / 0.3) ** 2) : w < 0.4 ? 0 : -0.7 * mineEase((w - 0.4) / 0.6);
        pose.pick = tapPose(k, off);
        if (w >= 0.3 && w < 0.75) pose.tap = { ...tapTip(k), u: (w - 0.3) / 0.45 };
        // each tap nudges the piece; the last one knocks it loose with a little hop
        if (w >= 0.3 && w < 0.4) pose.jig = { k, dy: 0.35 };
        if (i === H.taps - 1 && w >= 0.4 && w < 0.8) pose.jig = { k, dy: -0.9 * Math.sin(((w - 0.4) / 0.4) * Math.PI) };
      }
      armTo(pose.pick);
      break;
    }
    case 'hook':
      // hooks the pickaxe on its side and lets go
      place(S.tap);
      pose.face = work;
      if (u < 0.65) {
        pose.pick = blend(tapPose(k, -0.7), onSide(4 * PICK, true), mineEase(u / 0.65), 1.5);
        armTo(pose.pick);
      } else {
        pose.pick = onSide(4 * PICK, true);
        armTo(pose.pick, 1 - mineEase((u - 0.65) / 0.35));
      }
      break;
    case 'toCart':
      move(S.tap, at);
      pose.face = work;
      hooked = true;
      break;
    case 'reach': {
      place(at);
      pose.face = work;
      hooked = true;
      const [fx, fy] = front(k);
      const o = overhead(k);
      const dy = MINE_LOAD[k].crystal ? -3 : 0;
      pose.arms = { lx: fx - o.hx, ly: fy + dy, rx: fx + o.hx, ry: fy + dy, ext: mineEase(u) };
      break;
    }
    case 'lift': {
      // lifts the piece straight up out of the tub, then over its head
      place(at);
      pose.face = work;
      hooked = true;
      const [fx, fy] = front(k);
      const o = overhead(k);
      const tx = pose.x;
      const ty = pose.y + o.y;
      const v = mineEase(u);
      const ix = (1 - v) ** 2 * fx + 2 * (1 - v) * v * fx + v * v * tx;
      const iy = (1 - v) ** 2 * fy + 2 * (1 - v) * v * ty + v * v * ty;
      const rot = (1 - v) * CART_ANG;
      const P = MINE_LOAD[k];
      const piece = { k, x: ix, y: iy, rot: P.crystal ? (1 - v) * (0.15 + CART_ANG) : rot };
      if (fy - iy < (P.crystal ? 2.5 : P.r + 1)) pose.inCart = piece;
      else pose.item = piece;
      const dy = P.crystal ? -3 : 0;
      pose.arms = { lx: ix - o.hx, ly: iy + dy, rx: ix + o.hx, ry: iy + dy, ext: 1 };
      break;
    }
    case 'along':
      move(at, rest);
      turn(work, -1.45, 0.7);
      hooked = true;
      carry(k);
      break;
    case 'up':
      move(rest, drop);
      turn(-1.45, -Math.PI, 0.6);
      hooked = true;
      carry(k);
      break;
    case 'turn':
      place(drop);
      turn(-Math.PI, -Math.PI / 2, step.d);
      hooked = true;
      carry(k);
      break;
    case 'toss': {
      // heaves the piece up and over onto the handcart's heap
      place(drop);
      pose.face = -Math.PI / 2;
      hooked = true;
      const o = overhead(k);
      const sx = pose.x;
      const sy = pose.y + o.y;
      const cx = (sx + land.x) / 2;
      const cyy = Math.min(sy, land.y) - 7;
      const at2 = (v: number) => ({ x: (1 - v) ** 2 * sx + 2 * (1 - v) * v * cx + v * v * land.x, y: (1 - v) ** 2 * sy + 2 * (1 - v) * v * cyy + v * v * land.y });
      const p = at2(u);
      pose.flying = { k, x: p.x, y: p.y, a: 1, puff: 0 };
      const r = at2(Math.min(u, 0.3));
      const dy = MINE_LOAD[k].crystal ? -3 : 0;
      pose.arms = { lx: r.x - o.hx, ly: r.y + dy, rx: r.x + o.hx, ry: r.y + dy, ext: u < 0.3 ? 1 : 1 - mineEase((u - 0.3) / 0.5) };
      break;
    }
    case 'down':
      move(drop, rest);
      turn(-Math.PI / 2, 0, 0.6);
      hooked = true;
      break;
    case 'unhook':
      // turns back towards the cart and takes the pickaxe off its side
      turn(0, work, 0.5);
      if (u < 0.35) {
        pose.pick = onSide(4 * PICK, true);
        armTo(pose.pick, mineEase(u / 0.35));
      } else {
        pose.pick = blend(onSide(4 * PICK, true), hold(), mineEase((u - 0.35) / 0.65), 1.5);
        armTo(pose.pick);
      }
      break;
    case 'fetch':
      // unhooks the pickaxe, leans it on its side and settles down
      if (u < 0.3) {
        pose.pick = onSide(4 * PICK, true);
        armTo(pose.pick, mineEase(u / 0.3));
      } else if (u < 0.75) {
        pose.pick = blend(onSide(4 * PICK, true), onSide(5 * PICK, false), mineEase((u - 0.3) / 0.45));
        armTo(pose.pick);
      } else {
        pose.pick = onSide(5 * PICK, false);
        armTo(pose.pick, 1 - mineEase((u - 0.75) / 0.25));
      }
      pose.lamp = u < 0.8;
      break;
  }
  if (hooked) pose.pick = onSide(4 * PICK, true);
  return pose;
}

// The working miner's loop at `t`: how far the drill reaches, whether the bit is biting and its
// gaze (it stays put; `roll` and `lean` are always 0). Shared by the droid and the boulder it drills.
function minerWork(t: number) {
  const W = MINER_WORK;
  const wt = ((t % W.loop) + W.loop) % W.loop;
  if (wt < W.drill) {
    const d = wt / W.drill;
    // three pushes into the rock, easing in at the start and out at the end
    const reach = (1.4 + 1.8 * Math.abs(Math.sin(d * Math.PI * 3))) * Math.min(1, d * 8, (1 - d) * 8);
    return { roll: 0, reach, bite: reach > 1.6, lean: 0, look: 0, drill: d };
  }
  // glances back towards the cart, then ahead again
  const u = (wt - W.drill) / (W.loop - W.drill);
  return { roll: 0, reach: 0, bite: false, lean: 0, look: -1.6 * Math.sin(u * Math.PI), drill: -1 };
}

// The boulder at the rock face: mottled stone with a lit top, a shaded side, a rusty seam, cracks,
// pits and flecks of gold and copper ore, a glowing pocket where Eon Crystal shows through and a
// thin crystal vein low on its shaded side. While the bit bites it shudders, dust puffs off its
// face and a crystal chip or two skips away; a scuffed hollow marks where it's drilled.
function mineRock(g: Ctx, t: number, calm: boolean) {
  const R = MINE_ROCK;
  const w = calm ? null : minerWork(t);
  const shake = w?.bite ? Math.sin(t * 61) * 0.35 : 0;
  g.save();
  g.translate(R.x + shake, R.y);
  shadow(g, 0, R.ry - 1, R.rx + 2, 2.4);
  const body: [number, number][] = [[-R.rx, 2], [-R.rx + 0.5, -2.5], [-7, -6.5], [-4.5, -R.ry], [1, -R.ry - 1], [5.5, -7.5], [R.rx - 0.5, -3.5], [R.rx, 2.5], [R.rx - 2.5, R.ry - 1], [-R.rx + 2.5, R.ry - 1]];
  const outline = new Path2D();
  body.forEach(([px, py], i) => (i ? outline.lineTo(px, py) : outline.moveTo(px, py)));
  outline.closePath();
  const rg = g.createLinearGradient(-4, -R.ry, 4, R.ry);
  rg.addColorStop(0, '#9d92ac');
  rg.addColorStop(1, '#5c546e');
  g.fillStyle = rg;
  g.fill(outline);
  g.save();
  g.clip(outline);
  // mottled stone, a rusty seam of iron ore, a shaded right side and a lit top
  for (const [mx, my, rx, ry, col] of [[-4.5, 3.5, 3.6, 2.4, 'rgba(60,50,80,0.22)'], [4, -4.5, 2.8, 1.8, 'rgba(255,255,255,0.08)'], [6.2, 4, 3, 2.2, 'rgba(60,50,80,0.2)'], [-6.5, -1.5, 2.4, 1.6, 'rgba(170,160,185,0.22)'], [0.5, 6.5, 3.4, 1.6, 'rgba(60,50,80,0.18)']] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(mx, my, rx, ry, 0.3, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(176,98,58,0.3)';
  g.beginPath();
  g.moveTo(-R.rx, 4.5);
  g.quadraticCurveTo(-3, 2.2, 3, 5.4);
  g.quadraticCurveTo(6.5, 7, R.rx, 5);
  g.lineTo(R.rx, 7.4);
  g.quadraticCurveTo(5, 9, 0, 7.6);
  g.quadraticCurveTo(-5, 6.2, -R.rx, 7);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(29,20,51,0.22)';
  g.beginPath();
  g.moveTo(1, -R.ry - 1);
  g.lineTo(5.5, -7.5);
  g.lineTo(R.rx, -3.5);
  g.lineTo(R.rx, R.ry);
  g.lineTo(2.5, R.ry);
  g.lineTo(4.2, 1.5);
  g.lineTo(2.6, -3.4);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.15)';
  g.beginPath();
  g.moveTo(-R.rx + 0.5, -2.5);
  g.lineTo(-7, -6.5);
  g.lineTo(-4.5, -R.ry);
  g.lineTo(1, -R.ry - 1);
  g.lineTo(2.6, -3.4);
  g.lineTo(-1, -6.6);
  g.lineTo(-6.6, -5.6);
  g.closePath();
  g.fill();
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 1.6;
  g.lineJoin = 'round';
  g.stroke(outline);
  // the ridge between its faces, cracks and pits
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 0.7;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-7, -6.5);
  g.lineTo(-4.5, -R.ry + 0.6);
  g.lineTo(1, -R.ry - 0.4);
  g.stroke();
  g.strokeStyle = 'rgba(29,20,51,0.5)';
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(1, -R.ry - 1);
  g.lineTo(2.6, -3.4);
  g.lineTo(4.2, 1.5);
  g.moveTo(6.6, -1.6);
  g.lineTo(8.4, 1.4);
  g.moveTo(-5.4, 4.6);
  g.lineTo(-3, 6.6);
  g.lineTo(-1.6, 6.2);
  g.stroke();
  g.fillStyle = 'rgba(29,20,51,0.35)';
  for (const [px, py, r] of [[1.5, 3.6, 0.7], [-1.2, 1.4, 0.5], [7.4, -2.6, 0.55], [-7.4, 5.4, 0.5], [5.4, 6.6, 0.45]] as const) {
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.fill();
  }
  // flecks of gold and copper ore, each with a glint of light, one catching the light now and then
  const flecks: [number, number, number, string][] = [[-6.6, 1.6, 0.75, '#f3c24f'], [3.6, -5.2, 0.6, '#f3c24f'], [7.2, 1.2, 0.7, '#f3c24f'], [-1.8, 5, 0.55, '#f3c24f'], [0.8, -1.4, 0.5, '#d9824a'], [5.2, 4.4, 0.6, '#d9824a'], [-3.6, -7, 0.5, '#d9824a'], [8, -1.2, 0.45, '#f3c24f']];
  for (const [fx, fy, r, col] of flecks) {
    g.fillStyle = 'rgba(29,20,51,0.55)';
    g.beginPath();
    g.arc(fx + 0.2, fy + 0.25, r + 0.25, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(fx, fy - r);
    g.lineTo(fx + r, fy);
    g.lineTo(fx, fy + r);
    g.lineTo(fx - r, fy);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillRect(fx - r * 0.45, fy - r * 0.45, r * 0.4, r * 0.4);
  }
  // the crystal pocket: a soft glow that swells and fades, a dark hollow and three small crystals
  const pulse = calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.7 + 4);
  const cg = g.createRadialGradient(-3.2, -3.6, 0.5, -3.2, -3.6, 6.5);
  cg.addColorStop(0, `rgba(127,227,255,${(0.3 + 0.25 * pulse).toFixed(3)})`);
  cg.addColorStop(1, 'rgba(127,227,255,0)');
  g.fillStyle = cg;
  g.beginPath();
  g.arc(-3.2, -3.6, 6.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2a1f45';
  g.beginPath();
  g.moveTo(-6.4, -4.8);
  g.lineTo(-3.6, -6.6);
  g.lineTo(-0.7, -5.6);
  g.lineTo(-0.2, -2.7);
  g.lineTo(-2.6, -1);
  g.lineTo(-5.7, -1.7);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 0.9;
  g.stroke();
  const bit = (cx: number, cy: number, s: number, ang: number) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(ang);
    g.fillStyle = '#7fe3ff';
    g.beginPath();
    g.moveTo(0, -s * 1.6);
    g.lineTo(s * 0.8, -s * 0.5);
    g.lineTo(s * 0.55, s * 0.6);
    g.lineTo(-s * 0.55, s * 0.6);
    g.lineTo(-s * 0.8, -s * 0.5);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 0.55;
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath();
    g.moveTo(0, -s * 1.6);
    g.lineTo(-s * 0.8, -s * 0.5);
    g.lineTo(-s * 0.2, -s * 0.2);
    g.closePath();
    g.fill();
    g.restore();
  };
  bit(-4.4, -3.2, 1.4, -0.45);
  bit(-2.1, -3.6, 1.2, 0.2);
  bit(-1.5, -2, 0.85, 0.75);
  // a thin vein of crystal low on its shaded side
  inkLine(g, 0.6, '#9ff0ff', () => {
    g.moveTo(3, 3.4);
    g.lineTo(4.6, 2.6);
    g.lineTo(5.8, 3.6);
    g.lineTo(7.6, 2.9);
    g.moveTo(4.6, 2.6);
    g.lineTo(5.1, 1.2);
  });
  if (!calm) {
    const u = (t / 4.3) % 1;
    if (u < 0.14) {
      g.globalAlpha = Math.sin((u / 0.14) * Math.PI);
      sparkle(g, -4.4, -5, 1.3, '#ffffff');
      g.globalAlpha = 1;
    }
    const v = ((t + 1.6) / 3.3) % 1;
    if (v < 0.12) {
      const [fx, fy] = flecks[(Math.floor((t + 1.6) / 3.3) * 3) % flecks.length];
      g.globalAlpha = Math.sin((v / 0.12) * Math.PI);
      sparkle(g, fx, fy, 1, '#fff6d0');
      g.globalAlpha = 1;
    }
  }
  // the drilled hollow on its left face, deeper in shade while being drilled
  g.fillStyle = `rgba(29,20,51,${w && w.drill >= 0 ? 0.55 : 0.4})`;
  g.beginPath();
  g.ellipse(-R.rx + 2.2, -4, 1.8, 2.4, 0, 0, Math.PI * 2);
  g.fill();
  // two crystals breaking out of the top
  if (!calm) {
    crystalGlow(g, 1, -R.ry - 0.5, 6, 0.08, 0.5 + 0.5 * Math.sin(t * 1.7 + 2.3));
    crystalGlow(g, -3.5, -R.ry + 0.5, 4, -0.1, 0.5 + 0.5 * Math.sin(t * 1.7 + 5.1));
  }
  const shard = mineShard(g);
  shard(1, -R.ry - 0.5, 6, 0.08);
  shard(-3.5, -R.ry + 0.5, 4, -0.1);
  g.restore();
  if (!w?.bite) return;
  // dust puffing off the face and crystal chips skipping back to the ground
  for (let i = 0; i < 3; i++) {
    const u = (t * 1.6 + i / 3) % 1;
    g.globalAlpha = 0.45 * (1 - u);
    g.fillStyle = '#d9d2e3';
    g.beginPath();
    g.arc(R.x - R.rx + 1 - u * 6, R.y - 4 - u * 5 - i, 1.2 + u * 2.4, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 2; i++) {
    const u = (t * 1.3 + i * 0.5) % 1;
    g.globalAlpha = Math.min(1, (1 - u) * 2);
    g.fillStyle = '#7fe3ff';
    const cx = R.x - R.rx - u * (7 + i * 3);
    const cy = R.y - 4 - Math.sin(u * Math.PI) * 5 + u * 9;
    g.beginPath();
    g.moveTo(cx, cy - 1.3);
    g.lineTo(cx + 0.9, cy);
    g.lineTo(cx, cy + 1.3);
    g.lineTo(cx - 0.9, cy);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = 1;
}

// A lump of ore centred at (x, y), `r` across, turned by `rot`: an uneven rock with a lit top
// edge and a couple of pits.
function loadRock(g: Ctx, x: number, y: number, r: number, tone: string, seed: number, rot: number) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = tone;
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
    const rr = r * (0.9 + 0.1 * Math.sin(seed + i * 2.3));
    if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.92);
    else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.92);
  }
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.1;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath();
  g.ellipse(-r * 0.25, -r * 0.4, r * 0.42, r * 0.17, -0.3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(30,25,45,0.35)';
  g.beginPath();
  g.arc(r * 0.3, -r * 0.05, r * 0.14, 0, Math.PI * 2);
  g.arc(-r * 0.35, r * 0.1, r * 0.1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// Piece k of the cart's load at (x, y) (a rock's centre or the crystal's foot), turned by `rot`.
function loadPiece(g: Ctx, k: number, x: number, y: number, rot: number) {
  const P = MINE_LOAD[k];
  if (P.crystal) mineShard(g)(x, y, P.r, rot);
  else loadRock(g, x, y, P.r, P.tone, P.seed, rot);
}

// The ore cart's wheel turn at `pos` on the rails.
const cartSpin = (pos: number) => (pos * 34) / 2.4;

// The ore cart seen from the side, its middle `pos` of the way down the rails (see mineRail),
// tilted to their slope, on two wheels on the near rail. `t` (0 when parked) jostles the load,
// by `jig` (0 to 1, how fast it's rolling).
function oreCart(g: Ctx, pos: number, t: number, jig: number, h: HaulPose) {
  const p = mineRail(pos);
  g.save();
  // the near rail runs 6 to the right of the track's centre line
  g.translate(p.x + 6, p.y - 1);
  g.rotate(CART_ANG);
  cartBody(g, cartSpin(pos), t ? Math.sin(t * 19) * 0.3 * jig : 0, h, p.x + 6, p.y - 1);
  g.restore();
}

// The cart in its own frame (rail contact at the origin, tilted with the rails): a riveted steel
// tub, wider at the rim, holding what's left of its load (`h.gone`, `h.slide`, `h.jig`) and a piece
// being lifted out of it (`h.inCart`, in the mine's units with the cart's contact at (ox, oy)),
// with the far wheels peeking out behind.
function cartBody(g: Ctx, spin: number, jog: number, h: HaulPose, ox: number, oy: number) {
  // shadow on the ties
  g.fillStyle = 'rgba(20,14,40,0.28)';
  g.beginPath();
  g.ellipse(0, 1.5, 12, 2, 0, 0, Math.PI * 2);
  g.fill();
  const wheel = (wx: number, wy: number, far: boolean) => {
    g.fillStyle = far ? '#2a2340' : '#3a3550';
    g.beginPath();
    g.arc(wx, wy, 2.8, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.1;
    g.stroke();
    if (far) return;
    inkLine(g, 0.7, '#8d97a8', () => {
      g.moveTo(wx - Math.cos(spin) * 1.9, wy - Math.sin(spin) * 1.9);
      g.lineTo(wx + Math.cos(spin) * 1.9, wy + Math.sin(spin) * 1.9);
    });
    g.fillStyle = '#c8ced8';
    g.beginPath();
    g.arc(wx, wy, 0.7, 0, Math.PI * 2);
    g.fill();
  };
  // far wheels, up the slope a little and mostly hidden
  wheel(-6.5, -4.2, true);
  wheel(7.5, -4.2, true);
  g.translate(0, jog);
  // the load heaped above the rim, front to back, sliding down as pieces are lifted out
  const e = mineEase(h.slide);
  for (const i of [0, 3, 2, 1]) {
    if (i < h.gone) continue;
    const at = MINE_LOAD[i].at;
    const to = at[h.gone];
    const from = h.gone > 0 ? at[h.gone - 1] : to;
    const dy = h.jig?.k === i ? h.jig.dy : 0;
    loadPiece(g, i, from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e + dy, MINE_LOAD[i].crystal ? 0.15 : 0);
  }
  if (h.inCart) {
    // back from the mine's units into the cart's frame
    const dx = h.inCart.x - ox;
    const dy = h.inCart.y - oy;
    const c = Math.cos(-CART_ANG);
    const s = Math.sin(-CART_ANG);
    loadPiece(g, h.inCart.k, dx * c - dy * s, dx * s + dy * c - jog, h.inCart.rot - CART_ANG);
  }
  // the tub: a trapezoid, its far rim showing as a dark lip
  g.fillStyle = '#2a2340';
  g.beginPath();
  g.roundRect(-12, -14.5, 24, 3, 1.2);
  g.fill();
  const tub = new Path2D();
  tub.moveTo(-12, -13);
  tub.lineTo(12, -13);
  tub.lineTo(9.5, -2.5);
  tub.lineTo(-9.5, -2.5);
  tub.closePath();
  const tg = g.createLinearGradient(0, -13, 0, -2.5);
  tg.addColorStop(0, '#a3acbb');
  tg.addColorStop(1, '#78829a');
  g.fillStyle = tg;
  g.fill(tub);
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.lineJoin = 'round';
  g.stroke(tub);
  // a riveted band and two ribs down the side
  g.strokeStyle = 'rgba(29,20,51,0.4)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(-11.5, -10.5);
  g.lineTo(11.5, -10.5);
  g.moveTo(-4, -10.5);
  g.lineTo(-3.4, -2.8);
  g.moveTo(4, -10.5);
  g.lineTo(3.4, -2.8);
  g.stroke();
  g.fillStyle = '#e6ebf2';
  for (const rx of [-8, 0, 8]) {
    g.beginPath();
    g.arc(rx, -11.8, 0.6, 0, Math.PI * 2);
    g.fill();
  }
  g.translate(0, -jog);
  // near wheels on the rail
  wheel(-6.5, -2.4, false);
  wheel(6.5, -2.4, false);
}

// The cart going into or coming out of the tunnel's dark, `depth` from 0 (at the mouth) to 1
// (gone): it draws back into the tunnel, smaller and darker, until it fades into the dark. It's
// painted on a small canvas first so it can be darkened as one shape, and kept inside the mouth.
let cartBuf: { c: HTMLCanvasElement; g: Ctx; s: number } | null = null;
function cartInDark(g: Ctx, pos: number, depth: number, h: HaulPose, mx: number) {
  const m = g.getTransform();
  const s = Math.hypot(m.a, m.b);
  // the box it's painted in, around the rail contact, in the mine's units
  const W = 40;
  const H = 34;
  const ox = 20;
  const oy = 26;
  if (!cartBuf || cartBuf.s !== s) {
    freeCanvas(cartBuf?.c);
    const o = offscreen(W, H, s);
    cartBuf = { c: o.c, g: o.g, s };
  }
  const b = cartBuf.g;
  b.setTransform(1, 0, 0, 1, 0, 0);
  b.clearRect(0, 0, cartBuf.c.width, cartBuf.c.height);
  b.setTransform(s, 0, 0, s, ox * s, oy * s);
  b.rotate(CART_ANG);
  cartBody(b, cartSpin(pos), 0, h, 0, 0);
  b.setTransform(1, 0, 0, 1, 0, 0);
  const e = mineEase(depth);
  b.globalCompositeOperation = 'source-atop';
  b.fillStyle = `rgba(29,20,51,${e.toFixed(3)})`;
  b.fillRect(0, 0, cartBuf.c.width, cartBuf.c.height);
  b.globalCompositeOperation = 'source-over';
  const p = mineRail(pos);
  const ax = p.x + 6;
  const ay = p.y - 1;
  g.save();
  // the tunnel mouth between the posts; wider at first so nothing is cut as it starts in
  const wid = 13 + 8 * (1 - Math.min(1, depth / 0.3));
  g.beginPath();
  g.moveTo(mx - wid, 8);
  g.lineTo(mx - wid, -22);
  g.quadraticCurveTo(mx, -34, mx + wid, -22);
  g.lineTo(mx + wid, 8);
  g.closePath();
  g.clip();
  g.globalAlpha = 1 - mineEase((depth - 0.5) / 0.5);
  g.translate(ax + (mx + 1 - ax) * 0.6 * e, ay + (-4 - ay) * 0.6 * e);
  g.scale(1 - 0.5 * e, 1 - 0.5 * e);
  g.drawImage(cartBuf.c, -ox, -oy, W, H);
  g.restore();
}

// The resting miner's pickaxe (`PICK` times its drawing's size) from the foot of its handle at
// (x, y) up to its head, the handle at angle `a`.
function pickaxe(g: Ctx, x: number, y: number, a: number) {
  const ux = Math.cos(a) * PICK;
  const uy = Math.sin(a) * PICK;
  const ex = x + 18.68 * ux;
  const ey = y + 18.68 * uy;
  // across the handle, towards its point
  const at = (along: number, across: number): [number, number] => [ex + along * ux - across * uy, ey + along * uy + across * ux];
  inkLine(g, 1.2, '#7e4a24', () => {
    g.moveTo(x, y);
    g.lineTo(ex, ey);
  });
  inkLine(g, 1.3, '#8d97a8', () => {
    g.moveTo(...at(-0.37, -5.09));
    g.quadraticCurveTo(...at(3.85, -1.07), ...at(1.34, 4.82));
  });
}

// A small miner droid on tracks, base at (x, y), facing `dir` (1 right, -1 left), at `t`
// seconds. At work it runs a loop (`MINER_WORK`): rolls up to the rock, leans in and drills
// in bursts with the body juddering and sparks flying only while the bit bites, backs off, and
// glances back at the cart before going again. Resting, it hauls the cart's load as `h` says
// (see haulAt): it breathes and slowly nods off with a "z" drifting up, its lamp off and a
// pickaxe leaning on it, and turns to face where it goes, showing its back with a vent panel
// and a plate on its head when it rolls away. `calm` (reduced motion) keeps it to slow, small moves.
function minerDroid(g: Ctx, x: number, y: number, dir: number, resting: boolean, t = 0, calm = false, h: HaulPose | null = null) {
  g.save();
  // work loop: where it sits, how far the drill reaches, whether the bit is biting, and its gaze
  let roll = 0;
  let reach = 0.8;
  let bite = false;
  let look = 0;
  let lean = 0;
  if (!resting && !calm) ({ roll, reach, bite, lean, look } = minerWork(t));
  let nod = 0;
  let dozing = false;
  let face = 0;
  let restW = 1;
  let lampOn = !resting;
  if (h) ({ nod, look, dozing, face, restW, lamp: lampOn } = h);
  g.translate(x + roll, y);
  g.scale(dir, 1);
  g.lineJoin = 'round';
  shadow(g, 0, 1, 10, 2.5);
  // tracks
  g.fillStyle = '#3a3550';
  g.beginPath();
  g.roundRect(-8, -5, 16, 6, 3);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.stroke();
  // track wheels, with a notch that turns as it rolls
  const spun = h ? (h.x - h.y - MINE_SPOTS.rest.x + MINE_SPOTS.rest.y) / 1.3 : roll / 1.3;
  for (const wx of [-4.5, 0, 4.5]) {
    g.fillStyle = '#8d97a8';
    g.beginPath();
    g.arc(wx, -2, 1.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3a3550';
    g.beginPath();
    g.arc(wx + Math.cos(spun) * 0.8, -2 + Math.sin(spun) * 0.8, 0.45, 0, Math.PI * 2);
    g.fill();
  }
  // resting: a slow breath; drilling: a hard judder while the bit bites, a light hum otherwise
  const lift = resting ? (Math.sin(t * 1.6) - 1) * 0.5 * restW : calm ? 0 : Math.sin(t * 43) * (bite ? 0.5 : 0.12);
  g.translate(0, lift);
  // the haul's points, from the mine's units into the droid's own
  const lx = (wx: number) => wx - x;
  const ly = (wy: number) => wy - y - lift;
  const arm = (sx: number, sy: number, wx: number, wy: number, ext: number, bend: number) => {
    const ex = sx + (lx(wx) - sx) * ext;
    const ey = sy + (ly(wy) - sy) * ext;
    inkLine(g, 1.5, '#8d97a8', () => {
      g.moveTo(sx, sy);
      g.quadraticCurveTo((sx + ex) / 2 + bend * ext, (sy + ey) / 2, ex, ey);
    });
    return [ex, ey] as const;
  };
  const hand = (hx: number, hy: number) => {
    g.fillStyle = '#c8ced8';
    g.beginPath();
    g.arc(hx, hy, 1.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.stroke();
  };
  // both arms reach from behind its sides (to lift and carry), drawn before the body
  // turning: body and head narrow as it comes side-on and widen again as its back comes round
  const sq = 0.78 + 0.22 * Math.abs(Math.cos(face));
  let hands: (readonly [number, number])[] = [];
  if (h?.arms && h.arms.ext > 0.04) {
    const A = h.arms;
    hands = [arm(-7 * sq, -13, A.lx, A.ly, A.ext, -2.5), arm(7 * sq, -13, A.rx, A.ry, A.ext, 2.5)];
  }
  // leaning into the drill, pivoting on the front of the tracks
  g.translate(7, -5);
  g.rotate(lean);
  g.translate(-7, 5);
  g.save();
  g.scale(sq, 1);
  const by = -5;
  // how far round it has turned: features on its front slide off one side as its back comes round
  const back = (w: number) => -Math.sign(face) * (Math.PI - Math.abs(face)) * w;
  const turned = Math.abs(face) > 0.75;
  // body with hazard stripes
  const bodyPath = new Path2D();
  bodyPath.roundRect(-7, by - 12, 14, 12, 3);
  g.fillStyle = '#ffc93c';
  g.fill(bodyPath);
  g.save();
  g.beginPath();
  g.roundRect(-7, by - 5, 14, 4, 1);
  g.clip();
  g.fillStyle = '#2a2340';
  for (let k = -3; k < 4; k++) {
    g.beginPath();
    g.moveTo(-7 + k * 4, by - 1);
    g.lineTo(-5 + k * 4, by - 5);
    g.lineTo(-3 + k * 4, by - 5);
    g.lineTo(-5 + k * 4, by - 1);
    g.closePath();
    g.fill();
  }
  g.restore();
  if (turned) {
    // a vent panel on its back
    const px = back(5.5);
    g.save();
    g.clip(bodyPath);
    g.fillStyle = '#e0a92e';
    g.beginPath();
    g.roundRect(px - 3.5, by - 11, 7, 5, 1);
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.7)';
    g.lineWidth = 0.8;
    g.stroke();
    g.beginPath();
    for (const vy of [by - 9.6, by - 8.5, by - 7.4]) {
      g.moveTo(px - 2.2, vy);
      g.lineTo(px + 2.2, vy);
    }
    g.stroke();
    g.restore();
  }
  g.strokeStyle = INK;
  g.lineWidth = 1.6;
  g.stroke(bodyPath);
  // head: a dome with a headlamp and a visor (it sinks when the resting droid nods off)
  const hy = by - 16 + nod;
  const dome = new Path2D();
  dome.arc(0, hy, 5.5, Math.PI, 0);
  dome.lineTo(5.5, hy + 3);
  dome.lineTo(-5.5, hy + 3);
  dome.closePath();
  g.fillStyle = '#e6ebf2';
  g.fill(dome);
  g.save();
  g.clip(dome);
  // the visor's eye: it blinks now and then, and shuts to a line while dozing
  const vx = -3 + look + 3.342 * face;
  g.fillStyle = '#2a2340';
  g.beginPath();
  g.roundRect(vx, hy - 1.5, 6, 3, 1.5);
  g.fill();
  const ex = vx + 3.8 + 0.25 * look;
  const blink = (t % 3.7) < 0.14;
  if (dozing) {
    inkLine(g, 0.8, '#7fe3ff', () => {
      g.moveTo(ex - 1.2, hy + 0.3);
      g.lineTo(ex + 1.2, hy + 0.3);
    });
  } else if (!blink) {
    g.fillStyle = '#7fe3ff';
    g.beginPath();
    g.arc(ex, hy, 1, 0, Math.PI * 2);
    g.fill();
  }
  if (turned) {
    // the plate on the back of its head
    const bx = back(4.2);
    g.fillStyle = '#b9c1cf';
    g.beginPath();
    g.roundRect(bx - 2.5, hy - 2, 5, 3.4, 1);
    g.fill();
    g.strokeStyle = 'rgba(29,20,51,0.6)';
    g.lineWidth = 0.7;
    g.stroke();
    g.beginPath();
    g.moveTo(bx - 1.4, hy - 0.8);
    g.lineTo(bx + 1.4, hy - 0.8);
    g.moveTo(bx - 1.4, hy + 0.3);
    g.lineTo(bx + 1.4, hy + 0.3);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 1.6;
  g.stroke(dome);
  // headlamp on top. At work its beam flickers and flares while the bit bites, a shimmer runs
  // down it, and the lens gleams now and then.
  if (!resting) {
    const fl = calm ? 0 : 0.08 * Math.sin(t * 17) * Math.sin(t * 5.3) + (bite ? 0.08 : 0);
    const beam = g.createLinearGradient(2, hy - 5, 18, hy - 5);
    beam.addColorStop(0, `rgba(255,240,170,${(0.42 + fl).toFixed(3)})`);
    beam.addColorStop(1, 'rgba(255,240,170,0)');
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(2, hy - 6.5);
    g.lineTo(18, hy - 11);
    g.lineTo(18, hy + 1);
    g.lineTo(2, hy - 4.5);
    g.closePath();
    g.fill();
    if (!calm) {
      const s = (t * 0.8) % 1;
      const top = (bx: number) => hy - 6.5 - (bx - 2) * 0.281;
      const bot = (bx: number) => hy - 4.5 + (bx - 2) * 0.344;
      const a = 2 + s * 14;
      const b = a + 2.2;
      g.fillStyle = `rgba(255,252,225,${(0.4 * Math.sin(s * Math.PI)).toFixed(3)})`;
      g.beginPath();
      g.moveTo(a, top(a));
      g.lineTo(b, top(b));
      g.lineTo(b, bot(b));
      g.lineTo(a, bot(a));
      g.closePath();
      g.fill();
    }
  }
  g.fillStyle = lampOn ? '#ffe58a' : '#8d8670';
  g.beginPath();
  g.roundRect(-1, hy - 8, 4, 3, 1);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.stroke();
  if (!resting && !calm) {
    const u = (t / 2.7) % 1;
    if (u < 0.15) {
      g.globalAlpha = Math.sin((u / 0.15) * Math.PI);
      sparkle(g, 2.4, hy - 6.6, 1.2, '#ffffff');
      g.globalAlpha = 1;
    }
  }
  g.restore();
  if (!resting) {
    // drill arm, pushed forward by the work loop
    g.save();
    g.translate(reach, 0);
    inkLine(g, 2, '#8d97a8', () => {
      g.moveTo(6 - reach, by - 7);
      g.lineTo(10, by - 6);
    });
    g.fillStyle = '#c8ced8';
    g.beginPath();
    g.moveTo(10, by - 8.5);
    g.lineTo(17, by - 6);
    g.lineTo(10, by - 3.5);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.2;
    g.stroke();
    // the drill bit's grooves slide along as it spins
    g.save();
    g.beginPath();
    g.moveTo(10, by - 8.5);
    g.lineTo(17, by - 6);
    g.lineTo(10, by - 3.5);
    g.closePath();
    g.clip();
    g.strokeStyle = 'rgba(29,20,51,0.5)';
    g.lineWidth = 0.7;
    // fast while biting, idling slowly otherwise
    const turn = ((calm ? t * 3 : t * (bite ? 16 : 3)) % 2.4 + 2.4) % 2.4;
    g.beginPath();
    for (let gx = 9 + turn; gx < 18; gx += 2.4) {
      g.moveTo(gx, by - 8.5);
      g.lineTo(gx + 0.8, by - 3.5);
    }
    g.stroke();
    g.restore();
    // sparks and crystal chips flying back off the rock while the bit bites
    if (bite) {
      for (let i = 0; i < 4; i++) {
        const u = (t * 2.2 + i / 4) % 1;
        const a = -2.2 - i * 0.5;
        const d = 2 + u * 9;
        g.globalAlpha = 1 - u;
        g.fillStyle = i % 2 ? '#7fe3ff' : '#ffe58a';
        g.beginPath();
        g.arc(17 + Math.cos(a) * d, by - 6 + Math.sin(a) * d + u * u * 6, 0.9, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    g.restore();
  } else {
    // the pickaxe: leaning against its side, or in its hand
    if (!h?.pick) pickaxe(g, 10, by + 5, PICK_REST);
    else {
      const p = h.pick;
      pickaxe(g, lx(p.x - p.gp * Math.cos(p.a)), ly(p.y - p.gp * Math.sin(p.a)), p.a);
    }
    // one arm reaching out in front, for the pickaxe
    if (h?.arm && h.arm.ext > 0.04) {
      const [hx, hy2] = arm(7 * sq, -13, h.arm.x, h.arm.y, h.arm.ext, 0);
      hand(hx, hy2);
    }
    // the piece it carries, held up in both hands
    if (h?.item) loadPiece(g, h.item.k, lx(h.item.x), ly(h.item.y), h.item.rot);
    for (const [hx, hy2] of hands) hand(hx, hy2);
    // a little "z" drifting up from its head and fading while it dozes
    const u = (t % 1.6) / 1.6;
    if (dozing && u < 0.85) {
      const z = u / 0.85;
      g.globalAlpha = Math.sin(z * Math.PI);
      g.fillStyle = '#ffffff';
      g.strokeStyle = INK;
      g.lineWidth = 1.6;
      g.font = `bold ${4 + z * 2}px sans-serif`;
      g.strokeText('z', 4 + z * 4, by - 23 - z * 9);
      g.fillText('z', 4 + z * 4, by - 23 - z * 9);
      g.globalAlpha = 1;
    }
  }
  g.restore();
}

// A park bench seen from the front: two backrest slats, a seat with its front edge showing,
// cast-iron sides with scrolled armrests and feet, and the back legs behind.
function bench(g: Ctx, x: number, y: number) {
  shadow(g, x, y + 12, 36, 5);
  inkLine(g, 1.6, '#4c5068', () => {
    for (const sd of [-1, 1]) {
      g.moveTo(x + sd * 22, y - 2);
      g.lineTo(x + sd * 22, y + 7);
    }
  });
  woodPlank(g, x - 27, y - 26, 54, 6);
  woodPlank(g, x - 27, y - 18, 54, 6);
  // seat: planks seen from above, then the darker front edge
  const st = g.createLinearGradient(0, y - 9, 0, y - 1);
  st.addColorStop(0, '#c98a52');
  st.addColorStop(1, '#eab57a');
  g.fillStyle = st;
  g.beginPath();
  g.moveTo(x - 27, y - 9);
  g.lineTo(x + 27, y - 9);
  g.lineTo(x + 30, y - 1);
  g.lineTo(x - 30, y - 1);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.7;
  g.stroke();
  g.strokeStyle = 'rgba(80,40,15,0.45)';
  g.lineWidth = 0.9;
  for (const k of [1 / 3, 2 / 3]) {
    const yy = y - 9 + 8 * k;
    const ex = 27 + 3 * k;
    g.beginPath();
    g.moveTo(x - ex + 1, yy);
    g.lineTo(x + ex - 1, yy);
    g.stroke();
  }
  woodPlank(g, x - 30, y - 1, 60, 4, '#b5763f', '#7e4a24', false);
  // iron sides: post up to the backrest, an armrest that curls forward, a leg with a scrolled foot
  inkLine(g, 1.8, '#4c5068', () => {
    for (const sd of [-1, 1]) {
      const sx = x + sd * 29;
      g.moveTo(sx - sd * 1.5, y - 28);
      g.lineTo(sx, y + 1);
      g.quadraticCurveTo(sx + sd * 1, y + 7, sx + sd * 0.5, y + 11);
      g.quadraticCurveTo(sx + sd * 0.5, y + 14, sx + sd * 4.5, y + 13);
      g.moveTo(sx - sd * 1, y - 13);
      g.quadraticCurveTo(sx + sd * 7, y - 14.5, sx + sd * 6.5, y - 8.5);
      g.arc(sx + sd * 4.6, y - 8.5, 1.9, 0, Math.PI * 2 * (sd > 0 ? 1 : -1), sd < 0);
    }
  });
  g.fillStyle = 'rgba(255,255,255,0.35)';
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.arc(x + sd * 29 - 0.6, y - 24, 0.9, 0, Math.PI * 2);
    g.fill();
  }
}

// An outdoor table for two: a round wooden top with its thickness showing, one pedestal, a
// candle jar, and a bistro chair at each side with a curved back.
function cafeTable(g: Ctx, x: number, y: number) {
  shadow(g, x, y + 14, 30, 5);
  for (const sd of [-1, 1]) {
    const sx = x + sd * 22;
    inkLine(g, 1.4, '#d8624a', () => {
      g.moveTo(sx - sd * 4, y + 5);
      g.lineTo(sx - sd * 5, y + 14);
      g.moveTo(sx + sd * 4, y + 5);
      g.lineTo(sx + sd * 5.5, y + 14);
      // straight back post, leaning out from the rear of the seat
      g.moveTo(sx + sd * 6, y + 4);
      g.lineTo(sx + sd * 9.5, y - 10);
    });
    // backrest slat across the top of the post
    g.save();
    g.translate(sx + sd * 8.6, y - 6.5);
    g.rotate(sd * 0.24);
    g.fillStyle = '#ff9a7a';
    g.beginPath();
    g.roundRect(-1.8, -4, 3.6, 8, 1.4);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.3;
    g.stroke();
    g.restore();
    const cs = g.createLinearGradient(0, y + 1, 0, y + 7);
    cs.addColorStop(0, '#ff9a7a');
    cs.addColorStop(1, '#d8624a');
    g.fillStyle = cs;
    g.beginPath();
    g.ellipse(sx, y + 4, 7.5, 3, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.stroke();
  }
  // pedestal and foot
  g.fillStyle = '#4c5068';
  g.beginPath();
  g.ellipse(x, y + 14, 8, 2.6, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.stroke();
  inkLine(g, 2.4, '#5d627c', () => {
    g.moveTo(x, y + 2);
    g.lineTo(x, y + 13);
  });
  // tabletop: the edge, then the top with plank seams
  g.fillStyle = '#8a5530';
  g.beginPath();
  g.ellipse(x, y + 2, 16, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  const tg = g.createLinearGradient(0, y - 5, 0, y + 4);
  tg.addColorStop(0, '#eab57a');
  tg.addColorStop(1, '#b5763f');
  g.fillStyle = tg;
  g.beginPath();
  g.ellipse(x, y, 16, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(80,40,15,0.35)';
  g.lineWidth = 0.8;
  for (const k of [-6, 0, 6]) {
    g.beginPath();
    g.moveTo(x + k - 2, y - 6);
    g.lineTo(x + k + 2, y + 6);
    g.stroke();
  }
  g.restore();
  // candle in a jar
  g.fillStyle = 'rgba(255,241,168,0.85)';
  g.beginPath();
  g.roundRect(x - 3, y - 9, 6, 8, 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.2;
  g.stroke();
  g.fillStyle = '#ff9f43';
  g.beginPath();
  g.ellipse(x, y - 6.5, 1.1, 2, 0, 0, Math.PI * 2);
  g.fill();
}

// A raised timber flower bed: soil over the back rim, a row of mixed flowers (daisies, tulips,
// round clusters and open blossoms) on short stems in a fan of leaves, corner posts and two front boards.
function plantBed(g: Ctx, x: number, y: number, w: number, h: number, seed: number) {
  const r = rng(seed * 101);
  const s = w / 56;
  shadow(g, x, y + h + 1, w * 0.62, 5);
  g.fillStyle = '#4a3020';
  g.beginPath();
  g.roundRect(x - w / 2 + 2, y - 5, w - 4, 8, 3);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = 'rgba(160,110,70,0.6)';
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    g.arc(x - w / 2 + 5 + r() * (w - 10), y - 3 + r() * 3, 0.8, 0, Math.PI * 2);
    g.fill();
  }
  const colors = ['#ff7ac6', '#ffd166', '#c49bff', '#ffffff', '#ff9f43', '#ff6b6b'];
  const n = Math.round(w / 9);
  const leaf = (lx: number, ly: number, a: number, len: number) => {
    g.save();
    g.translate(lx, ly);
    g.rotate(a);
    g.fillStyle = '#5fae55';
    g.beginPath();
    g.ellipse(len / 2, 0, len / 2, len / 5, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.stroke();
    g.strokeStyle = 'rgba(220,255,200,0.5)';
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(1, 0);
    g.lineTo(len - 2, 0);
    g.stroke();
    g.restore();
  };
  // one flower head, turned by `tilt`
  const head = (fx: number, fy: number, tilt: number, col: string, kind: number) => {
    g.save();
    g.translate(fx, fy);
    g.rotate(tilt);
    g.strokeStyle = INK;
    g.lineWidth = 1;
    if (kind === 0) {
      // daisy
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(Math.cos(a) * 2.6 * s, Math.sin(a) * 2.6 * s, 2.2 * s, 1.2 * s, a, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.fillStyle = col === '#ffd166' ? '#ff9f43' : '#ffd166';
      g.beginPath();
      g.arc(0, 0, 1.6 * s, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    } else if (kind === 1) {
      // tulip: a cup of three petals, a green base where it meets the stem
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(-3.2 * s, -3.5 * s);
      g.lineTo(-1.6 * s, -1.5 * s);
      g.lineTo(0, -4 * s);
      g.lineTo(1.6 * s, -1.5 * s);
      g.lineTo(3.2 * s, -3.5 * s);
      g.quadraticCurveTo(3.4 * s, 2 * s, 0, 2 * s);
      g.quadraticCurveTo(-3.4 * s, 2 * s, -3.2 * s, -3.5 * s);
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.4)';
      g.beginPath();
      g.ellipse(-1.2 * s, -0.5 * s, 0.7 * s, 1.6 * s, 0.2, 0, Math.PI * 2);
      g.fill();
    } else if (kind === 2) {
      // a round cluster of tiny blooms
      for (const [ox, oy] of [[-1.8, 0.6], [1.8, 0.6], [0, -1.4], [0, 1.4], [0, 0]]) {
        g.fillStyle = col;
        g.beginPath();
        g.arc(ox * s, oy * s, 1.7 * s, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath();
      g.arc(-0.6 * s, -0.6 * s, 0.7 * s, 0, Math.PI * 2);
      g.fill();
    } else {
      // open blossom: five round petals around a dark centre
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        g.fillStyle = col;
        g.beginPath();
        g.arc(Math.cos(a) * 2.2 * s, Math.sin(a) * 2.2 * s, 1.9 * s, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.fillStyle = '#7a4a2a';
      g.beginPath();
      g.arc(0, 0, 1.3 * s, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.restore();
  };
  // short stems, mostly hidden by a fan of three leaves at the base; the middle ones a little taller
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) : 0.5;
    const px = x - w / 2 + 6 * s + u * (w - 12 * s) + (r() - 0.5) * 2.5;
    const base = y - 1;
    const tall = (5 + 3 * Math.sin(Math.PI * (i + 0.5) / n) + r() * 2) * s;
    // the stem rises straight up, its top off by a fraction of a pixel either way
    const lean = (r() - 0.5) * 0.5;
    const bend = (r() - 0.5) * 0.4;
    const side = r() < 0.5 ? -1 : 1;
    const fx = px + lean;
    const fy = base - tall;
    const cx = px + lean * 0.5 + bend;
    const cy = base - tall * 0.5;
    inkLine(g, 1.6, '#3f8f4a', () => {
      g.moveTo(px, base);
      g.quadraticCurveTo(cx, cy, fx, fy);
    });
    const ll = 7.5 * s;
    leaf(px, base, -Math.PI / 2 - side * (0.95 + r() * 0.25), ll);
    leaf(px, base, -Math.PI / 2 + side * (0.85 + r() * 0.25), ll * 0.9);
    leaf(px, base, -Math.PI / 2 + side * (0.25 + r() * 0.2), ll * 0.75);
    // the head faces the way the stem's tip points
    head(fx, fy, Math.atan2(fx - cx, cy - fy), colors[(i + seed) % colors.length], (i + seed) % 4);
  }
  // leaves spilling over the front
  leaf(x - w * 0.3, y + 1, 2.6, 7 * s);
  leaf(x + w * 0.22, y + 1, 0.5, 6 * s);
  // front boards and corner posts with caps
  const bh = h / 2;
  woodPlank(g, x - w / 2, y + 1, w, bh, '#b77b46', '#8a5530');
  woodPlank(g, x - w / 2, y + 1 + bh, w, bh - 1, '#a46c3c', '#764525');
  for (const cx of [x - w / 2 - 1, x + w / 2 + 1]) {
    woodPlank(g, cx - 3, y - 3, 6, h + 4, '#9a6538', '#6b3e20', false);
    g.fillStyle = '#d29a62';
    g.beginPath();
    g.roundRect(cx - 3.8, y - 4.5, 7.6, 3, 1.5);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    g.stroke();
  }
}

// A wooden shipping crate seen straight on, like the rest of the colony, its bottom centre at
// (x, y): planks shaded top to bottom, a framed edge with a lit lid board along the top, a
// diagonal brace, nails and, on some, a stencilled arrow.
function crate(g: Ctx, x: number, y: number, s: number, stencil: boolean) {
  const x0 = x - s / 2;
  const y0 = y - s;
  const bg = g.createLinearGradient(x0, y0, x0 + s, y);
  bg.addColorStop(0, '#d9a066');
  bg.addColorStop(1, '#a8683a');
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(x0, y0, s, s, 1.5);
  g.fill();
  g.strokeStyle = 'rgba(80,40,15,0.35)';
  g.lineWidth = 0.7;
  for (const k of [0.33, 0.66]) {
    g.beginPath();
    g.moveTo(x0 + 2, y0 + s * k);
    g.lineTo(x0 + s - 2, y0 + s * k);
    g.stroke();
  }
  const f = Math.max(2.5, s * 0.16);
  g.fillStyle = '#8a5530';
  g.fillRect(x0, y0, s, f);
  g.fillRect(x0, y - f, s, f);
  g.fillRect(x0, y0, f, s);
  g.fillRect(x0 + s - f, y0, f, s);
  // the lid board catches the light
  g.fillStyle = '#c98a52';
  g.fillRect(x0 + 1, y0 + 1, s - 2, f * 0.45);
  g.save();
  g.beginPath();
  g.rect(x0 + f, y0 + f, s - f * 2, s - f * 2);
  g.clip();
  g.strokeStyle = INK;
  g.lineWidth = f + 1.4;
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x0 + s, y0);
  g.stroke();
  g.strokeStyle = '#9a6538';
  g.lineWidth = f;
  g.stroke();
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.strokeRect(x0 + f, y0 + f, s - f * 2, s - f * 2);
  g.lineWidth = 1.8;
  g.beginPath();
  g.roundRect(x0, y0, s, s, 1.5);
  g.stroke();
  g.fillStyle = 'rgba(40,30,50,0.7)';
  for (const [nx, ny] of [[x0 + f / 2, y0 + f / 2], [x0 + s - f / 2, y0 + f / 2], [x0 + f / 2, y - f / 2], [x0 + s - f / 2, y - f / 2]]) {
    g.beginPath();
    g.arc(nx, ny, 0.8, 0, Math.PI * 2);
    g.fill();
  }
  if (stencil) {
    g.fillStyle = 'rgba(40,30,50,0.45)';
    const cx = x0 + s * 0.3;
    const cy = y0 + s * 0.36;
    g.beginPath();
    g.moveTo(cx, cy - 2.2);
    g.lineTo(cx + 2, cy);
    g.lineTo(cx + 0.7, cy);
    g.lineTo(cx + 0.7, cy + 2);
    g.lineTo(cx - 0.7, cy + 2);
    g.lineTo(cx - 0.7, cy);
    g.lineTo(cx - 2, cy);
    g.closePath();
    g.fill();
  }
}

// The colony notice board, centred on x with its posts standing in the grass at y: a small
// shingled roof, a framed cork board and pinned-up notes, a poster and a sticky note.
function noticeBoard(g: Ctx, x: number, y: number) {
  shadow(g, x, y + 2, 34, 5);
  // posts
  for (const px of [x - 22, x + 22]) woodPlank(g, px - 3, y - 58, 6, 60, '#9a6538', '#6b3e20', false);
  // roof
  g.fillStyle = '#ff7a5a';
  g.beginPath();
  g.moveTo(x - 34, y - 62);
  g.lineTo(x, y - 76);
  g.lineTo(x + 34, y - 62);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
  g.save();
  g.clip();
  g.strokeStyle = shade('#ff7a5a', -45);
  g.lineWidth = 1;
  for (let yy = y - 72; yy < y - 62; yy += 4) {
    g.beginPath();
    g.moveTo(x - 40, yy);
    g.lineTo(x + 40, yy);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.beginPath();
  g.moveTo(x - 30, y - 63);
  g.lineTo(x, y - 74);
  g.lineTo(x - 2, y - 70);
  g.closePath();
  g.fill();
  g.restore();
  // frame and cork
  woodPlank(g, x - 30, y - 60, 60, 38, '#c98a52', '#8a5530', false);
  const cg = g.createLinearGradient(0, y - 56, 0, y - 26);
  cg.addColorStop(0, '#d9a86c');
  cg.addColorStop(1, '#b8844c');
  g.fillStyle = cg;
  g.beginPath();
  g.roundRect(x - 26, y - 56, 52, 30, 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.3;
  g.stroke();
  const r = rng(77);
  g.fillStyle = 'rgba(110,70,35,0.35)';
  for (let i = 0; i < 40; i++) {
    g.beginPath();
    g.arc(x - 25 + r() * 50, y - 55 + r() * 28, 0.6, 0, Math.PI * 2);
    g.fill();
  }
  const note = (nx: number, ny: number, w: number, h: number, a: number, paper: string, draw: () => void, pin: string) => {
    g.save();
    g.translate(nx, ny);
    g.rotate(a);
    g.fillStyle = 'rgba(40,25,10,0.25)';
    g.fillRect(-w / 2 + 1, -h / 2 + 1.2, w, h);
    g.fillStyle = paper;
    g.fillRect(-w / 2, -h / 2, w, h);
    g.strokeStyle = 'rgba(29,20,51,0.55)';
    g.lineWidth = 0.8;
    g.strokeRect(-w / 2, -h / 2, w, h);
    draw();
    g.fillStyle = pin;
    g.beginPath();
    g.arc(0, -h / 2 + 2, 1.6, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 0.7;
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.arc(-0.5, -h / 2 + 1.5, 0.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  const lines = (w: number, h: number, n: number) => {
    g.strokeStyle = 'rgba(60,60,90,0.55)';
    g.lineWidth = 0.7;
    for (let i = 0; i < n; i++) {
      const yy = -h / 2 + 5 + i * 2.6;
      g.beginPath();
      g.moveTo(-w / 2 + 2, yy);
      g.lineTo(w / 2 - 2 - (i % 2) * 3, yy);
      g.stroke();
    }
  };
  // a written notice with a curled corner
  note(x - 15, y - 41, 14, 20, -0.07, '#fbf7ee', () => {
    g.fillStyle = '#ff7a5a';
    g.fillRect(-5, -6.5, 10, 2);
    lines(14, 20, 5);
    g.fillStyle = '#e3dccb';
    g.beginPath();
    g.moveTo(7, 10);
    g.lineTo(3, 10);
    g.lineTo(7, 6);
    g.closePath();
    g.fill();
  }, '#ff5a5a');
  // a poster of the planet with its ring
  note(x + 2, y - 42, 15, 19, 0.04, '#9ff0ff', () => {
    g.fillStyle = '#e8a07a';
    g.beginPath();
    g.arc(0, -1, 4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fff1c8';
    g.lineWidth = 0.9;
    g.beginPath();
    g.ellipse(0, -1, 6.5, 1.8, -0.3, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(29,20,51,0.5)';
    g.fillRect(-5, 5.5, 10, 1.2);
  }, '#4e7bff');
  // a sticky note
  note(x + 17, y - 38, 11, 11, 0.12, '#ffd166', () => lines(11, 11, 2), '#8dff8a');
  // a small clump of grass at the foot of each post
  // grass at the foot of each post, a little off centre
  clump(g, x - 23, y + 3, 6, 87, 1.3);
  clump(g, x + 22.8, y + 3, 4.8, 89, 1.1);
}

// A resident's dome home on a stone footing: a tinted cap, panel seams with rivets, a framed
// porthole, an arched door with a step, a solar panel on a bracket, an antenna and a pot plant.
function podHome(g: Ctx, cx: number, base: number, w: number, roof: string, wall: string) {
  const rx = w / 2;
  const foot = 7;
  const fy = base - foot;
  const ry = w * 0.95 - foot;
  const top = fy - ry;
  const surf = (x: number) => fy - ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
  shadow(g, cx, base + 3, w * 0.7, 8);
  const dome = new Path2D();
  dome.ellipse(cx, fy, rx, ry, 0, Math.PI, Math.PI * 2);
  dome.closePath();
  const pg = g.createRadialGradient(cx - rx * 0.35, top + ry * 0.35, 2, cx, fy, w * 0.75);
  pg.addColorStop(0, '#ffffff');
  pg.addColorStop(0.45, wall);
  pg.addColorStop(1, shade(wall, -45));
  g.fillStyle = pg;
  g.fill(dome);
  g.save();
  g.clip(dome);
  // tinted cap, its lower edge following the curve of the dome
  const capY = top + ry * 0.36;
  const cg = g.createLinearGradient(0, top, 0, capY);
  cg.addColorStop(0, shade(roof, 30));
  cg.addColorStop(1, shade(roof, -25));
  g.fillStyle = cg;
  g.beginPath();
  g.moveTo(cx + rx + 2, capY);
  g.ellipse(cx, capY, rx + 2, ry * 0.12, 0, 0, Math.PI);
  g.lineTo(cx - rx - 2, top - 4);
  g.lineTo(cx + rx + 2, top - 4);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.6;
  g.beginPath();
  g.ellipse(cx, capY, rx + 2, ry * 0.12, 0, 0, Math.PI);
  g.stroke();
  // panel seams: meridians and a ring at mid height
  g.strokeStyle = 'rgba(29,20,51,0.2)';
  g.lineWidth = 1.2;
  for (const k of [0.45, 0.85]) {
    g.beginPath();
    g.ellipse(cx, fy, rx * k, ry, 0, Math.PI, Math.PI * 2);
    g.stroke();
  }
  const ringY = fy - ry * 0.42;
  g.beginPath();
  g.ellipse(cx, ringY, rx, ry * 0.1, 0, 0, Math.PI);
  g.stroke();
  // shade where the dome meets the footing, and a bright rim on the lit side
  const ao = g.createLinearGradient(0, fy - 10, 0, fy);
  ao.addColorStop(0, 'rgba(29,20,51,0)');
  ao.addColorStop(1, 'rgba(29,20,51,0.25)');
  g.fillStyle = ao;
  g.fillRect(cx - rx, fy - 10, w, 10);
  g.strokeStyle = 'rgba(255,255,255,0.65)';
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(cx, fy, rx - 3, ry - 3, 0, Math.PI * 1.1, Math.PI * 1.38);
  g.stroke();
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke(dome);
  rivets(g, [cx - rx * 0.78, cx + rx * 0.62, cx + rx * 0.88], ringY + ry * 0.08);
  // antenna with a red tip
  const ax = cx - rx * 0.42;
  inkLine(g, 1, '#9aa1b5', () => {
    g.moveTo(ax, surf(ax) + 2);
    g.lineTo(ax - 2, surf(ax) - 11);
  });
  g.fillStyle = '#ff6b6b';
  g.beginPath();
  g.arc(ax - 2, surf(ax) - 12, 1.9, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.stroke();
  // solar panel tilted on a bracket
  const sx = cx + rx * 0.36;
  inkLine(g, 1.4, '#9aa1b5', () => {
    g.moveTo(sx, surf(sx) + 2);
    g.lineTo(sx + 1, surf(sx) - 5);
  });
  g.save();
  g.translate(sx + 1, surf(sx) - 6);
  g.rotate(-0.32);
  const sp = g.createLinearGradient(0, -5, 0, 5);
  sp.addColorStop(0, '#3a64b8');
  sp.addColorStop(1, '#1d3570');
  g.fillStyle = '#c3cbd8';
  g.beginPath();
  g.roundRect(-12, -5.5, 24, 11, 1.5);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.8;
  g.stroke();
  g.fillStyle = sp;
  g.fillRect(-10.5, -4, 21, 8);
  g.strokeStyle = 'rgba(160,210,255,0.6)';
  g.lineWidth = 0.6;
  g.beginPath();
  for (const lx of [-5.25, 0, 5.25]) {
    g.moveTo(lx, -4);
    g.lineTo(lx, 4);
  }
  g.moveTo(-10.5, 0);
  g.lineTo(10.5, 0);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.beginPath();
  g.moveTo(-6, -4);
  g.lineTo(-2, -4);
  g.lineTo(-6, 4);
  g.lineTo(-10, 4);
  g.closePath();
  g.fill();
  g.restore();
  // stone footing
  g.fillStyle = '#6f7789';
  g.beginPath();
  g.roundRect(cx - rx - 3, fy - 1, w + 6, foot + 1, 3);
  g.fill();
  const sr = rng(Math.round(cx * 7));
  for (let x = cx - rx - 2; x < cx + rx + 2; ) {
    const sw = Math.min(cx + rx + 2 - x, 8 + sr() * 6);
    const tone = 150 + Math.floor(sr() * 30);
    const stg = g.createLinearGradient(0, fy, 0, base);
    stg.addColorStop(0, `rgb(${tone + 25},${tone + 30},${tone + 45})`);
    stg.addColorStop(1, `rgb(${tone - 30},${tone - 25},${tone - 10})`);
    g.fillStyle = stg;
    g.beginPath();
    g.roundRect(x + 0.7, fy, sw - 1.4, foot - 1, 2);
    g.fill();
    x += sw;
  }
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.beginPath();
  g.roundRect(cx - rx - 3, fy - 1, w + 6, foot + 1, 3);
  g.stroke();
  // porthole with a riveted frame
  const px = cx + rx * 0.44;
  const py = fy - ry * 0.58;
  const fg = g.createLinearGradient(0, py - 8, 0, py + 8);
  fg.addColorStop(0, '#d9dee8');
  fg.addColorStop(1, '#7d8a99');
  g.fillStyle = fg;
  g.beginPath();
  g.arc(px, py, 7.5, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = '#ffe3a0';
  g.beginPath();
  g.arc(px, py, 4.8, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 1.2;
  g.stroke();
  g.fillStyle = '#5f6878';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    g.beginPath();
    g.arc(px + Math.cos(a) * 6.2, py + Math.sin(a) * 6.2, 0.7, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.beginPath();
  g.ellipse(px - 1.6, py - 1.8, 1.6, 1, -0.6, 0, Math.PI * 2);
  g.fill();
  windows.push([px, py]);
  // arched door in a metal frame, a small round window and a step
  const dx = cx - rx * 0.28;
  // the door stands on the footing, its step just below
  const dy = fy - 3;
  g.fillStyle = '#9aa1b5';
  g.beginPath();
  g.roundRect(dx - 9, dy - 23, 18, 23, [9, 9, 0, 0]);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  const dg = g.createLinearGradient(dx - 7, 0, dx + 7, 0);
  dg.addColorStop(0, shade(roof, -40));
  dg.addColorStop(1, shade(roof, -95));
  g.fillStyle = dg;
  g.beginPath();
  g.roundRect(dx - 6.5, dy - 20.5, 13, 20.5, [6.5, 6.5, 0, 0]);
  g.fill();
  g.lineWidth = 1.3;
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.roundRect(dx - 4, dy - 9, 8, 7, 1.5);
  g.stroke();
  g.fillStyle = '#ffe3a0';
  g.beginPath();
  g.arc(dx, dy - 14, 2.3, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.arc(dx + 4, dy - 8, 1.1, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#b5bccb';
  g.beginPath();
  g.roundRect(dx - 9, dy - 0.5, 18, 3.5, 1.5);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.4;
  g.stroke();
  // a pot plant beside the door
  const ox = dx - 15;
  g.fillStyle = '#c96a48';
  g.beginPath();
  g.moveTo(ox - 4, base - 8);
  g.lineTo(ox + 4, base - 8);
  g.lineTo(ox + 3, base);
  g.lineTo(ox - 3, base);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.3;
  g.stroke();
  for (const [a, len] of [[-2.2, 7], [-1.6, 9], [-1.0, 7]]) {
    g.save();
    g.translate(ox, base - 8);
    g.rotate(a);
    g.fillStyle = '#5fae55';
    g.beginPath();
    g.ellipse(len / 2, 0, len / 2, 1.8, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 0.9;
    g.stroke();
    g.restore();
  }
}

// The depot's porter droid, waiting by the bench: a slim tracked base, a barrel body with a chest
// panel, a domed head with one big lens and an antenna, and two arms carrying a parts crate.
function porterDroid(g: Ctx, x: number, y: number, ground = true) {
  if (ground) shadow(g, x, y + 10, 26, 4.5);
  const ink = (w: number) => { g.strokeStyle = INK; g.lineWidth = w; g.stroke(); };
  // tracks
  g.beginPath();
  g.roundRect(x - 17, y, 34, 10, 5);
  g.fillStyle = '#2a2148';
  g.fill();
  ink(2.6);
  g.strokeStyle = 'rgba(255,255,255,0.16)';
  g.lineWidth = 1.2;
  g.lineWidth = 0.9;
  for (let k = -14; k <= 14; k += 3.5) {
    g.beginPath();
    g.moveTo(x + k, y + 0.8);
    g.lineTo(x + k - 1, y + 9.2);
    g.stroke();
  }
  for (const wx of [x - 10.5, x, x + 10.5]) {
    g.beginPath();
    g.arc(wx, y + 5, 2.9, 0, Math.PI * 2);
    g.fillStyle = '#8d98a7';
    g.fill();
    ink(1.6);
    g.beginPath();
    g.arc(wx, y + 5, 0.9, 0, Math.PI * 2);
    g.fillStyle = '#3a3150';
    g.fill();
  }
  // waist joint
  g.beginPath();
  g.roundRect(x - 6, y - 10, 12, 11, 2);
  g.fillStyle = '#5f6878';
  g.fill();
  ink(2);
  // barrel body
  const body = () => {
    g.beginPath();
    g.moveTo(x - 15, y - 12);
    g.quadraticCurveTo(x - 18, y - 26, x - 13, y - 36);
    g.quadraticCurveTo(x, y - 40, x + 13, y - 36);
    g.quadraticCurveTo(x + 18, y - 26, x + 15, y - 12);
    g.quadraticCurveTo(x, y - 8, x - 15, y - 12);
    g.closePath();
  };
  body();
  const bg = g.createLinearGradient(x - 17, 0, x + 17, 0);
  bg.addColorStop(0, '#fff3d0');
  bg.addColorStop(0.45, '#ffd98a');
  bg.addColorStop(1, '#c98a2c');
  g.fillStyle = bg;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#2a9d8f';
  g.fillRect(x - 20, y - 20, 40, 4.5);
  g.fillStyle = 'rgba(29,20,51,0.25)';
  g.fillRect(x - 20, y - 15.5, 40, 1.2);
  g.fillStyle = 'rgba(255,255,255,0.4)';
  g.beginPath();
  g.ellipse(x - 10.5, y - 26, 2, 9, 0.12, 0, Math.PI * 2);
  g.fill();
  g.restore();
  body();
  ink(2.8);
  // chest panel: a dark plate with three status lights and a vent
  g.beginPath();
  g.roundRect(x - 7, y - 33, 14, 10, 2.5);
  g.fillStyle = '#2b2540';
  g.fill();
  ink(1.5);
  [['#8dff8a', -3.6], ['#ffd166', 0], ['#ff6b6b', 3.6]].forEach(([col, dx]) => {
    g.beginPath();
    g.arc(x + (dx as number), y - 30, 1.2, 0, Math.PI * 2);
    g.fillStyle = col as string;
    g.fill();
  });
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 0.9;
  for (const yy of [y - 27, y - 25.2]) {
    g.beginPath();
    g.moveTo(x - 4.5, yy);
    g.lineTo(x + 4.5, yy);
    g.stroke();
  }
  // neck and domed head
  g.beginPath();
  g.roundRect(x - 4, y - 42, 8, 5, 1.5);
  g.fillStyle = '#5f6878';
  g.fill();
  ink(1.8);
  const head = () => {
    g.beginPath();
    g.moveTo(x - 13, y - 42);
    g.quadraticCurveTo(x - 14, y - 58, x, y - 59);
    g.quadraticCurveTo(x + 14, y - 58, x + 13, y - 42);
    g.closePath();
  };
  head();
  const hg = g.createLinearGradient(x - 13, 0, x + 13, 0);
  hg.addColorStop(0, '#f4f7fa');
  hg.addColorStop(0.5, '#c3cbd6');
  hg.addColorStop(1, '#7d8a99');
  g.fillStyle = hg;
  g.fill();
  ink(2.6);
  g.strokeStyle = 'rgba(29,20,51,0.4)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x - 12.4, y - 45.5);
  g.lineTo(x + 12.4, y - 45.5);
  g.stroke();
  // the eye: a metal rim around a glossy dark eye with a big shine, the same friendly look
  // as the pilots' eyes
  g.beginPath();
  g.arc(x + 1, y - 51, 4.2, 0, Math.PI * 2);
  g.fillStyle = '#8d98a7';
  g.fill();
  ink(1.6);
  const eye = g.createRadialGradient(x, y - 52.2, 0.2, x + 1, y - 51, 3.2);
  eye.addColorStop(0, '#4a3f6b');
  eye.addColorStop(1, '#1d1433');
  g.beginPath();
  g.arc(x + 1, y - 51, 3, 0, Math.PI * 2);
  g.fillStyle = eye;
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(x - 0.1, y - 52.2, 1.2, 1, -0.4, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + 2.1, y - 49.9, 0.45, 0, Math.PI * 2);
  g.fill();
  // ear bolts and an antenna with a light
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.roundRect(x + sx * 13 - 1.8, y - 53, 3.6, 7, 1.4);
    g.fillStyle = '#ff9f43';
    g.fill();
    ink(1.4);
  }
  inkLine(g, 1.4, '#8d98a7', () => {
    g.moveTo(x - 6, y - 58);
    g.quadraticCurveTo(x - 9, y - 64, x - 7, y - 68);
  });
  g.beginPath();
  g.arc(x - 7, y - 68.6, 2, 0, Math.PI * 2);
  g.fillStyle = '#ff6b6b';
  g.fill();
  ink(1.2);
  // arms: jointed tubes from the shoulders down to a crate held in front
  for (const sx of [-1, 1]) {
    inkLine(g, 3.2, '#b5c0cc', () => {
      g.moveTo(x + sx * 15, y - 31);
      g.quadraticCurveTo(x + sx * 22, y - 26, x + sx * 17, y - 19);
    });
    g.beginPath();
    g.arc(x + sx * 15.5, y - 31, 3, 0, Math.PI * 2);
    g.fillStyle = '#5f6878';
    g.fill();
    ink(1.5);
  }
  // the crate it carries
  g.beginPath();
  g.roundRect(x - 13, y - 22, 26, 13, 2);
  const cg = g.createLinearGradient(0, y - 22, 0, y - 9);
  cg.addColorStop(0, '#c98a52');
  cg.addColorStop(1, '#8a5630');
  g.fillStyle = cg;
  g.fill();
  ink(2.2);
  g.strokeStyle = 'rgba(29,20,51,0.55)';
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(x - 13, y - 17.6);
  g.lineTo(x + 13, y - 17.6);
  g.moveTo(x - 4.5, y - 22);
  g.lineTo(x - 4.5, y - 9);
  g.moveTo(x + 4.5, y - 22);
  g.lineTo(x + 4.5, y - 9);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.fillRect(x - 11.5, y - 21, 23, 1.4);
  // grippers over the crate's ends
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.roundRect(x + sx * 15 - 3, y - 21.5, 6, 7, 2);
    g.fillStyle = '#5f6878';
    g.fill();
    ink(1.5);
  }
}

// Tiny dots of grit or fleck scattered over a rectangle (clip first to keep them inside a shape).
function speckle(g: Ctx, x: number, y: number, w: number, h: number, n: number, colors: string[], r: () => number, big = 1.4) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[Math.floor(r() * colors.length)];
    const sz = 0.4 + r() * big;
    g.beginPath();
    g.ellipse(x + r() * w, y + r() * h, sz, sz * (0.6 + r() * 0.4), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

// Weathering: darker towards the ground, a shadow band under the roof line.
function weather(g: Ctx, x: number, top: number, w: number, bottom: number) {
  const gr = g.createLinearGradient(0, top, 0, bottom);
  gr.addColorStop(0, 'rgba(29,20,51,0.28)');
  gr.addColorStop(0.12, 'rgba(29,20,51,0)');
  gr.addColorStop(0.75, 'rgba(60,40,30,0)');
  gr.addColorStop(1, 'rgba(60,40,30,0.22)');
  g.fillStyle = gr;
  g.fillRect(x, top, w, bottom - top);
}

// A leaf: a pointed bezier blade with a light-to-dark fill and a midrib.
function leaf(g: Ctx, x: number, y: number, len: number, wid: number, ang: number, col: string) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  const lg = g.createLinearGradient(0, -wid, 0, wid);
  lg.addColorStop(0, shade(col, 35));
  lg.addColorStop(1, shade(col, -30));
  g.fillStyle = lg;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.45, -wid, len, 0);
  g.quadraticCurveTo(len * 0.45, wid, 0, 0);
  g.fill();
  g.strokeStyle = 'rgba(29,20,51,0.55)';
  g.lineWidth = 0.9;
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 0.6;
  g.beginPath();
  g.moveTo(len * 0.1, 0);
  g.lineTo(len * 0.85, 0);
  g.stroke();
  g.restore();
}

// Lightens (+) or darkens (-) a colour by an amount. Takes #rrggbb or an rgb(...) colour, so a shaded colour can be shaded again.
function shade(color: string, amt: number) {
  let r: number, g: number, b: number;
  if (color.startsWith('#')) {
    const n = parseInt(color.slice(1), 16);
    [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  } else [r, g, b] = (color.match(/\d+/g) ?? ['0', '0', '0']).map(Number);
  const f = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

// ---- the Command Center: the depot rebuilt in three stages (Command Post, Fortified Command, Shield Citadel)
function glow(g: Ctx, x: number, y: number, r: number, color: string, a = 0.55) {
  const rg = g.createRadialGradient(x, y, 0, x, y, r);
  rg.addColorStop(0, color.replace('A', String(a)));
  rg.addColorStop(1, color.replace('A', '0'));
  g.fillStyle = rg;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
const INK_CC = '#1d1433';
function blastDoor(g: Ctx, cx: number, base: number, w: number, h: number) {
  g.fillStyle = '#5f6878';
  g.beginPath();
  g.roundRect(cx - w / 2 - 4, base - h - 4, w + 8, h + 4, [8, 8, 0, 0]);
  g.fill();
  g.strokeStyle = INK_CC;
  g.lineWidth = 2.5;
  g.stroke();
  const dg = g.createLinearGradient(0, base - h, 0, base);
  dg.addColorStop(0, '#c3cbd8');
  dg.addColorStop(1, '#8d97a8');
  g.fillStyle = dg;
  g.beginPath();
  g.roundRect(cx - w / 2, base - h, w, h, [5, 5, 0, 0]);
  g.fill();
  g.lineWidth = 1.8;
  g.stroke();
  // hazard chevrons along the bottom
  g.save();
  g.beginPath();
  g.rect(cx - w / 2, base - 9, w, 9);
  g.clip();
  g.fillStyle = '#ffd166';
  g.fillRect(cx - w / 2, base - 9, w, 9);
  g.fillStyle = INK_CC;
  for (let k = -2; k < w / 7 + 2; k++) {
    const sx = cx - w / 2 + k * 7;
    g.beginPath(); g.moveTo(sx, base); g.lineTo(sx + 3.5, base); g.lineTo(sx + 8.5, base - 9); g.lineTo(sx + 5, base - 9); g.closePath(); g.fill();
  }
  g.restore();
  // split line and a lit panel
  g.strokeStyle = INK_CC;
  g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(cx, base - h); g.lineTo(cx, base - 9); g.stroke();
  rivets(g, [cx - w / 2 + 5, cx - 5, cx + 5, cx + w / 2 - 5], base - h + 6, '#5f6878');
  g.fillStyle = '#4ecdc4';
  g.beginPath(); g.roundRect(cx + w / 2 + 6, base - h * 0.6, 6, 9, 2); g.fill(); g.lineWidth = 1.2; g.stroke();
  glow(g, cx + w / 2 + 9, base - h * 0.6 + 4.5, 10, 'rgba(78,205,196,A)', 0.5);
}
function footing(g: Ctx, x: number, w: number, base: number) {
  g.fillStyle = '#6f7789';
  g.beginPath(); g.roundRect(x - 3, base - 10, w + 6, 10, 3); g.fill();
  g.strokeStyle = INK_CC; g.lineWidth = 2.5; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x - 1, base - 9, w + 2, 2);
}
function beacon(g: Ctx, x: number, y: number) {
  glow(g, x, y, 16, 'rgba(255,90,90,A)', 0.55);
  g.fillStyle = '#ff6b6b'; g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = INK_CC; g.lineWidth = 1.5; g.stroke();
}
// Armour plating over a rectangle: big panels with bevelled seams and a rivet in each top corner.
function ccPlates(g: Ctx, x: number, y: number, w: number, h: number, cols: number, rows: number, rivet: string) {
  const pw = w / cols, ph = h / rows;
  const seam = (x1: number, y1: number, x2: number, y2: number, ox: number, oy: number) => {
    g.strokeStyle = 'rgba(29,20,51,0.3)'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x1 + ox, y1 + oy); g.lineTo(x2 + ox, y2 + oy); g.stroke();
  };
  for (let r = 0; r < rows; r++) {
    const yy = y + r * ph;
    if (r) seam(x, yy, x + w, yy, 0, 1.3);
    for (let c = 0; c < cols; c++) {
      const xx = x + c * pw;
      if (c) seam(xx, yy + (r ? 1 : 0), xx, yy + ph, 1.3, 0);
      rivets(g, [xx + 6, xx + pw - 6], yy + 7, rivet);
    }
  }
}
// The hall itself. `inset` slopes the side walls in toward the roof.
function ccBody(g: Ctx, x: number, base: number, w: number, h: number, inset: number, col: string, cols: number) {
  const path = () => {
    g.beginPath();
    if (inset) { g.moveTo(x, base); g.lineTo(x + inset, base - h); g.lineTo(x + w - inset, base - h); g.lineTo(x + w, base); g.closePath(); }
    else g.roundRect(x, base - h, w, h, [8, 8, 0, 0]);
  };
  const wg = g.createLinearGradient(x, 0, x + w, 0);
  wg.addColorStop(0, shade(col, 18)); wg.addColorStop(0.55, col); wg.addColorStop(1, shade(col, -30));
  g.save();
  path(); g.fillStyle = wg; g.fill(); g.clip();
  ccPlates(g, x, base - h, w, h, cols, 3, shade(col, -55));
  g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x, base - h, w, 3);
  g.restore();
  g.strokeStyle = INK_CC; g.lineWidth = 3; g.lineJoin = 'round';
  path(); g.stroke();
}
// Roof deck with a lit trim line along its front edge.
function ccRoof(g: Ctx, x: number, y: number, w: number, col: string, trim: string) {
  g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, 12, 5); g.fill();
  g.strokeStyle = INK_CC; g.lineWidth = 3; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x + 4, y + 2, w - 8, 1.6);
  g.fillStyle = trim; g.beginPath(); g.roundRect(x + 7, y + 6.2, w - 14, 2.6, 1.3); g.fill();
}
// Where the holo-globe sits inside a dome: centred in the glass above the collar.
function ccGlobeSpot(dy: number, ry: number) {
  return { gr: ry * 0.27, gy: dy - 4 - (ry - 4) * 0.5 };
}
// Dome size for each stage, as fractions of the building width.
const CC_DOME = [[0.2, 0.13], [0.25, 0.2], [0.29, 0.2]] as const;
// Room (screen points) the Command Center's moving parts need: above the crystal's middle for its
// glow, left of the radar for its waves, and right of the generator's spark.
const CC_ROOM = { crystal: 56, radar: 56, spark: 10 };
// Turns per second about the upright axis and the two diagonals.
const CC_SPIN = [1 / 4, 1 / 12, 1 / 6] as const;
// The hollow wire globe, tumbling: it spins about the upright axis while that axis leans
// round both diagonals. Wires on the far side are drawn faint so it reads as a ball.
function ccGlobe(g: Ctx, cx: number, cy: number, r: number, time: number) {
  const k = Math.SQRT1_2;
  const axes = [[0, 1, 0], [k, k, 0], [-k, k, 0]] as const;
  // rotate a point about a unit axis (Rodrigues)
  const turn = (p: number[], ax: readonly number[], ang: number) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    const dot = p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2];
    return [
      p[0] * c + (ax[1] * p[2] - ax[2] * p[1]) * s + ax[0] * dot * (1 - c),
      p[1] * c + (ax[2] * p[0] - ax[0] * p[2]) * s + ax[1] * dot * (1 - c),
      p[2] * c + (ax[0] * p[1] - ax[1] * p[0]) * s + ax[2] * dot * (1 - c),
    ];
  };
  const place = (p: number[]) => {
    let q = turn(p, axes[0], time * CC_SPIN[0] * Math.PI * 2);
    q = turn(q, axes[1], 0.5 + time * CC_SPIN[1] * Math.PI * 2);
    return turn(q, axes[2], 0.35 + time * CC_SPIN[2] * Math.PI * 2);
  };
  // wires: two rings through the poles, the equator, and a ring toward each pole on the bigger globes
  const N = 28;
  const rings: number[][][] = [];
  for (const lon of [0, Math.PI / 2]) rings.push(Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * Math.PI * 2; return [Math.sin(a) * Math.cos(lon), Math.cos(a), Math.sin(a) * Math.sin(lon)]; }));
  for (const lat of r > 7.5 ? [0, 0.72, -0.72] : [0]) rings.push(Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * Math.PI * 2; return [Math.cos(a) * Math.cos(lat), Math.sin(lat), Math.sin(a) * Math.cos(lat)]; }));
  const placed = rings.map((ring) => ring.map(place));
  g.fillStyle = 'rgba(225,255,250,0.5)';
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const front of [false, true]) {
    g.strokeStyle = front ? '#263055' : 'rgba(38,48,85,0.28)';
    g.lineWidth = front ? 1.25 : 0.9;
    g.beginPath();
    for (const ring of placed) {
      for (let i = 0; i < N; i++) {
        const a = ring[i], b = ring[i + 1];
        if ((a[2] + b[2] >= 0) !== front) continue;
        g.moveTo(cx + a[0] * r, cy - a[1] * r);
        g.lineTo(cx + b[0] * r, cy - b[1] * r);
      }
    }
    g.stroke();
  }
  g.lineCap = 'butt';
  g.strokeStyle = '#263055'; g.lineWidth = 1.7;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
}
// The star map hanging over the console's projector: the home colony in the middle and its
// neighbours turning slowly round it. Far stars are drawn smaller and dimmer.
const CC_MAP_TURN = 1 / 12;
// room (screen points) the turning map needs round the projector
const CC_MAP_ROOM = { side: 18, up: 32, down: 4 };
const CC_MAP_STARS = [[0, -12.5, 0], [-8, -17, 3], [6, -20, -5], [9.5, -10.5, 2], [-4.5, -7.5, -7], [-6, -11.5, 8], [2, -23.5, 5]] as const;
function ccStarMap(g: Ctx, mx: number, my: number, time: number) {
  const ang = time * CC_MAP_TURN * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
  const pts = CC_MAP_STARS.map(([x, y, z], i) => ({ x: mx + x * ca + z * sa, y: my + y, z: z * ca - x * sa, home: i === 0 }));
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(225,252,255,0.9)'; g.lineWidth = 0.8;
  g.beginPath();
  for (const [a, b] of [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [2, 6]] as const) { g.moveTo(pts[a].x, pts[a].y); g.lineTo(pts[b].x, pts[b].y); }
  g.stroke();
  for (const p of [...pts].sort((a, b) => a.z - b.z)) {
    const near = 0.5 + 0.5 * Math.max(-1, Math.min(1, p.z / 9));
    const r = p.home ? 2 : 0.95 + 0.5 * near;
    g.globalAlpha = p.home ? 1 : 0.6 + 0.4 * near;
    g.fillStyle = p.home ? 'rgba(255,209,102,0.45)' : 'rgba(120,220,255,0.4)'; g.beginPath(); g.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2); g.fill();
    g.fillStyle = p.home ? '#ffd166' : '#f2fdff'; g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1d1433'; g.lineWidth = 0.7; g.stroke();
  }
  g.globalAlpha = 1;
}
// The front of the dome's glass, drawn over the globe so it sits inside: a cool tint, the ribs,
// a slanted sheen crossing in front of it and the bright streak near the crown.
function ccGlass(g: Ctx, cx: number, dy: number, rx: number, ry: number) {
  g.save();
  g.beginPath(); g.ellipse(cx, dy - 4, rx - 2.5, ry - 5.5, 0, Math.PI, 0); g.closePath(); g.clip();
  const tg = g.createLinearGradient(0, dy - ry, 0, dy);
  tg.addColorStop(0, 'rgba(160,225,245,0.1)'); tg.addColorStop(1, 'rgba(40,110,165,0.14)');
  g.fillStyle = tg; g.fillRect(cx - rx, dy - ry, rx * 2, ry);
  g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 1.2;
  for (const k of [0.4, 0.78]) { g.beginPath(); g.ellipse(cx, dy, rx * k, ry, 0, Math.PI, 0); g.stroke(); }
  g.beginPath(); g.ellipse(cx, dy, rx, ry * 0.5, 0, Math.PI, 0); g.stroke();
  for (const [off, wd, al] of [[-0.12, 0.2, 0.2], [0.2, 0.08, 0.14]] as const) {
    g.fillStyle = `rgba(255,255,255,${al})`;
    g.beginPath(); g.moveTo(cx + rx * (off - 0.22), dy); g.lineTo(cx + rx * (off - 0.22 + wd), dy); g.lineTo(cx + rx * (off + 0.22 + wd), dy - ry); g.lineTo(cx + rx * (off + 0.22), dy - ry); g.closePath(); g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = Math.min(3, ry * 0.1); g.lineCap = 'round';
  g.beginPath(); g.ellipse(cx, dy, rx * 0.8, ry * 0.8, 0, Math.PI * 1.12, Math.PI * 1.34); g.stroke();
  g.restore();
}
// Glass dome on a metal collar, ribbed, with the hollow wire globe of the holo-map inside.
function ccDome(g: Ctx, cx: number, dy: number, rx: number, ry: number) {
  const arc = () => { g.beginPath(); g.ellipse(cx, dy, rx, ry, 0, Math.PI, 0); g.closePath(); };
  g.save();
  arc();
  // deep glass: pale at the crown, dark inside toward the floor, so what's inside stands out
  const dg = g.createLinearGradient(0, dy - ry, 0, dy);
  dg.addColorStop(0, '#bfeefb'); dg.addColorStop(0.45, '#4f9fc4'); dg.addColorStop(1, '#1f4f7a');
  g.fillStyle = dg; g.fill(); g.clip();
  const { gr, gy } = ccGlobeSpot(dy, ry);
  // projector on the floor and its light
  const pg = g.createLinearGradient(0, gy, 0, dy);
  pg.addColorStop(0, 'rgba(190,255,245,0)'); pg.addColorStop(1, 'rgba(190,255,245,0.6)');
  g.fillStyle = pg;
  g.beginPath(); g.moveTo(cx - gr * 0.9, gy); g.lineTo(cx + gr * 0.9, gy); g.lineTo(cx + 4, dy - 3); g.lineTo(cx - 4, dy - 3); g.closePath(); g.fill();
  // pool of light the wire globe turns in (the globe itself is drawn live)
  glow(g, cx, gy, gr * 2.3, 'rgba(200,255,245,A)', 0.95);
  g.restore();
  g.strokeStyle = INK_CC; g.lineWidth = 3;
  arc(); g.stroke();
  g.fillStyle = '#5f6878'; g.beginPath(); g.roundRect(cx - rx - 5, dy - 4, rx * 2 + 10, 8, 3); g.fill();
  g.lineWidth = 2.5; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(cx - rx - 2, dy - 2.6, rx * 2 + 4, 1.5);
}
// Shield emitter pylon: a tapered post on a foot, with a glowing orb in a cup on top.
function ccPylon(g: Ctx, px: number, base: number, top: number) {
  g.strokeStyle = INK_CC; g.lineWidth = 2.5; g.lineJoin = 'round';
  const sg = g.createLinearGradient(px - 6, 0, px + 6, 0);
  sg.addColorStop(0, '#b4bdcf'); sg.addColorStop(1, '#6f798e');
  g.fillStyle = sg;
  g.beginPath(); g.moveTo(px - 5.5, base - 7); g.lineTo(px - 3.5, top + 8); g.lineTo(px + 3.5, top + 8); g.lineTo(px + 5.5, base - 7); g.closePath(); g.fill(); g.stroke();
  for (const f of [0.28, 0.6]) {
    const yy = top + 8 + (base - 15 - top) * f;
    g.fillStyle = '#4ecdc4'; g.beginPath(); g.rect(px - 5, yy, 10, 3.2); g.fill(); g.lineWidth = 1.4; g.stroke();
  }
  g.lineWidth = 2.5;
  g.fillStyle = '#5f6878'; g.beginPath(); g.roundRect(px - 8, base - 8, 16, 8, 2); g.fill(); g.stroke();
  g.fillStyle = '#4a4f6b'; g.beginPath(); g.moveTo(px - 7, top + 2); g.lineTo(px + 7, top + 2); g.lineTo(px + 4.5, top + 9); g.lineTo(px - 4.5, top + 9); g.closePath(); g.fill(); g.stroke();
  glow(g, px, top - 3, 17, 'rgba(120,220,255,A)', 0.6);
  g.fillStyle = '#bff6ff'; g.beginPath(); g.arc(px, top - 3, 5.5, 0, Math.PI * 2); g.fill(); g.lineWidth = 2; g.stroke();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px - 1.8, top - 4.8, 1.6, 0, Math.PI * 2); g.fill();
}
function ccMast(g: Ctx, mx: number, y: number, hgt: number) {
  g.strokeStyle = INK_CC; g.lineCap = 'round';
  g.fillStyle = '#5f6878'; g.beginPath(); g.roundRect(mx - 5, y - 4, 10, 5, 2); g.fill(); g.lineWidth = 2; g.stroke();
  g.lineWidth = 2.5; g.beginPath(); g.moveTo(mx, y - 4); g.lineTo(mx, y - hgt); g.stroke();
  g.lineWidth = 1.8;
  for (const k of [0, 1, 2]) { const yy = y - hgt * 0.38 - k * hgt * 0.2; g.beginPath(); g.moveTo(mx - 6 + k * 1.5, yy); g.lineTo(mx + 6 - k * 1.5, yy); g.stroke(); }
  g.lineCap = 'butt';
  beacon(g, mx, y - hgt - 2);
}
function ccDish(g: Ctx, rx: number, y: number, dir = 1) {
  g.strokeStyle = INK_CC; g.lineWidth = 2.5; g.lineJoin = 'round';
  g.fillStyle = '#5f6878'; g.beginPath(); g.roundRect(rx - 5, y - 4, 10, 5, 2); g.fill(); g.lineWidth = 2; g.stroke();
  g.lineWidth = 2.5; g.beginPath(); g.moveTo(rx, y - 4); g.lineTo(rx, y - 15); g.stroke();
  g.save(); g.translate(rx, y - 19); g.scale(dir, 1); g.rotate(-0.55);
  const bg = g.createLinearGradient(0, 0, 0, 9); bg.addColorStop(0, '#eef0fa'); bg.addColorStop(1, '#a9b1c9');
  g.fillStyle = bg; g.beginPath(); g.ellipse(0, 0, 15, 8, 0, 0, Math.PI); g.closePath(); g.fill(); g.stroke();
  g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -11); g.stroke();
  g.fillStyle = '#ff6b6b'; g.beginPath(); g.arc(0, -12, 2.6, 0, Math.PI * 2); g.fill(); g.stroke();
  g.restore();
}
// Window band with operations screens lit behind the glass.
function ccScreens(g: Ctx, x: number, y: number, w: number, h: number, n: number) {
  g.fillStyle = '#243a5e'; g.beginPath(); g.roundRect(x, y, w, h, 4); g.fill();
  g.save(); g.clip();
  const pw = w / n;
  for (let k = 0; k < n; k++) {
    const px = x + k * pw;
    const sg = g.createLinearGradient(0, y, 0, y + h);
    sg.addColorStop(0, k % 3 === 1 ? '#7df2d5' : '#8fe6ff'); sg.addColorStop(1, k % 3 === 1 ? '#2f9f95' : '#3f93c4');
    g.fillStyle = sg; g.fillRect(px + 1.5, y + 1.5, pw - 3, h - 3);
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = k === 3 ? 2.2 : 1.2; g.lineJoin = 'round';
    g.beginPath();
    const mx = px + pw / 2, my = y + h / 2;
    if (k === 0) { g.moveTo(mx - 7, my + 2.5); g.lineTo(mx - 2.5, my - 2); g.lineTo(mx + 1.5, my + 1.5); g.lineTo(mx + 7, my - 3); }
    else if (k === 1) { g.arc(mx, my, 3.4, 0, Math.PI * 2); g.moveTo(mx, my - 3.4); g.lineTo(mx, my + 3.4); }
    else if (k === 2) { for (const [f, half] of [[-3, 6], [0, 4], [3, 6]] as const) { g.moveTo(mx - half, my + f); g.lineTo(mx + half, my + f); } }
    else if (k === 3) { for (const [bx, bh] of [[-5, 3], [0, 6.5], [5, 4.5]] as const) { g.moveTo(mx + bx, my + 3.5); g.lineTo(mx + bx, my + 3.5 - bh); } }
    else if (k === 4) { g.moveTo(mx, my - 3.8); g.lineTo(mx + 3.2, my); g.lineTo(mx, my + 3.8); g.lineTo(mx - 3.2, my); g.closePath(); }
    else { g.moveTo(mx, my - 3.6); g.lineTo(mx + 4.4, my + 3.2); g.lineTo(mx - 4.4, my + 3.2); g.closePath(); }
    g.stroke();
  }
  g.restore();
  g.strokeStyle = INK_CC; g.lineWidth = 2;
  g.beginPath(); g.roundRect(x, y, w, h, 4); g.stroke();
  g.lineWidth = 1.6;
  for (let k = 1; k < n; k++) { g.beginPath(); g.moveTo(x + k * pw, y); g.lineTo(x + k * pw, y + h); g.stroke(); }
}
function ccSlit(g: Ctx, wx: number, wy: number) {
  glow(g, wx, wy, 20, 'rgba(120,220,255,A)', 0.35);
  g.fillStyle = '#3b4258'; g.beginPath(); g.roundRect(wx - 16, wy - 6.5, 32, 13, 3); g.fill(); g.strokeStyle = INK_CC; g.lineWidth = 2; g.stroke();
  const sg = g.createLinearGradient(0, wy - 4, 0, wy + 4); sg.addColorStop(0, '#d9f9ff'); sg.addColorStop(1, '#6fd0ea');
  g.fillStyle = sg; g.beginPath(); g.roundRect(wx - 12.5, wy - 3.2, 25, 6.4, 2); g.fill(); g.lineWidth = 1.4; g.stroke();
}
// The orbiting shards: solid six-sided gems, pointed at both ends. tall and wide are half their
// length and their band's radius at size 1 (screen points); near is how much bigger one gets at
// the front of its orbit (and smaller at the back); light is the direction light comes from;
// line is the outline's width, thin so the facets still show at this size.
const SHARD = { sides: 6, tall: 5.4, wide: 2.1, near: 0.18, light: [-0.6, -0.45, 0.66] as const, line: 0.6 };
// The shield crystal: a six-sided cut gem hanging in the air inside two tilted energy rings.
// It turns slowly about its upright axis and bobs, its glow breathes, sparks of light run round
// the rings, and four small solid shards orbit it, each tumbling on its own tilted axis and
// passing in front of and behind it.
function ccCrystal(g: Ctx, cx: number, coreY: number, time: number, still: boolean) {
  const t = still ? 0.6 : time;
  const cy = coreY + Math.sin(t * 1.6) * 2.2;
  const spin = t * 0.7;
  const ring = (rot: number, from: number, to: number) => {
    for (const [col, lw] of [['rgba(120,220,255,0.3)', 6], ['rgba(190,246,255,0.95)', 2.2], ['#ffffff', 0.9]] as const) {
      g.strokeStyle = col; g.lineWidth = lw;
      g.beginPath(); g.ellipse(cx, cy + 1, 24, 7.5, rot, from, to); g.stroke();
    }
  };
  // a spark running round a ring, drawn only on the half (back or front) being painted
  const spark = (rot: number, speed: number, off: number, front: boolean) => {
    if (still) return;
    const a = ((t * speed + off) % 1) * Math.PI * 2;
    if ((Math.sin(a) > 0) !== front) return;
    const ex = 24 * Math.cos(a), ey = 7.5 * Math.sin(a);
    const px = cx + ex * Math.cos(rot) - ey * Math.sin(rot), py = cy + 1 + ex * Math.sin(rot) + ey * Math.cos(rot);
    glow(g, px, py, 6, 'rgba(190,246,255,A)', 0.9);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px, py, 1.5, 0, Math.PI * 2); g.fill();
  };
  // shards: orbit angle, size, height above the middle, how fast each tumbles and the tilt of
  // the axis it tumbles about
  const shards = [[0, 1, -6, 1.3, 0.35], [Math.PI * 0.5, 0.82, 4, -1.7, -0.45], [Math.PI, 0.72, -2, 1.1, 0.55], [Math.PI * 1.5, 0.64, 7, -2.1, -0.3]] as const;
  const shard = (k: number, front: boolean) => {
    const [o, hs, hy, tum, tilt] = shards[k];
    const a = o + t * 0.55;
    const depth = Math.sin(a);
    if ((depth > 0) !== front) return;
    const px = cx + Math.cos(a) * 28.5, py = coreY + hy + depth * 6 + Math.sin(t * 2 + k) * 1.5;
    // nearer the viewer a little bigger, behind the gem a little smaller and dimmer
    const sz = hs * (1 + depth * SHARD.near);
    // spun about the long axis, which rocks gently sideways and towards the viewer
    const spinA = t * tum * 1.6 + k * 1.7, wob = 0.18 + Math.sin(t * 0.9 + k) * 0.14;
    const lean = tilt + Math.sin(t * 0.7 + k * 2.1) * 0.3;
    const cs = Math.cos(spinA), sn = Math.sin(spinA), ct = Math.cos(lean), st = Math.sin(lean), cw = Math.cos(wob), sw = Math.sin(wob);
    // a point in the shard's own space (y down the long axis), turned about that axis, leaned
    // back towards the viewer (wob) and tipped sideways (tilt); z comes out of the screen
    const turnPt = (x: number, y: number, z: number): [number, number, number] => {
      const x1 = x * cs + z * sn, z1 = -x * sn + z * cs;
      const y2 = y * cw - z1 * sw, z2 = y * sw + z1 * cw;
      return [x1 * ct - y2 * st, x1 * st + y2 * ct, z2];
    };
    const N = SHARD.sides, H = SHARD.tall * sz, Rr = SHARD.wide * sz;
    const top = turnPt(0, -H, 0), bot = turnPt(0, H * 0.8, 0);
    const band = Array.from({ length: N }, (_, i) => turnPt(Math.cos((i / N) * Math.PI * 2) * Rr, -H * 0.12, Math.sin((i / N) * Math.PI * 2) * Rr));
    const faces: [number, number, number][][] = [];
    for (let i = 0; i < N; i++) {
      const p0 = band[i], p1 = band[(i + 1) % N];
      faces.push([top, p0, p1], [bot, p1, p0]);
    }
    g.save();
    g.globalAlpha = front ? 1 : 0.72;
    g.lineJoin = 'round';
    const scr = (q: [number, number, number]): [number, number] => [px + q[0], py + q[1]];
    for (const f of faces) {
      const [p0, p1, p2] = f;
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      // point the normal outwards, away from the shard's middle
      const mx = p0[0] + p1[0] + p2[0], my = p0[1] + p1[1] + p2[1], mz = p0[2] + p1[2] + p2[2];
      if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const nl = Math.hypot(nx, ny, nz) || 1;
      if (nz / nl <= 0.02) continue;
      // lit from the upper left and in front, with a bright glint on facets facing the light
      const L = SHARD.light;
      const d = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / nl);
      const lum = 0.08 + Math.pow(d, 1.6) * 0.92 + Math.pow(d, 14) * 0.4;
      const c0 = [18, 84, 134], c1 = [240, 253, 255];
      const mixc = (i: number) => Math.round(Math.min(255, c0[i] + (c1[i] - c0[i]) * lum));
      g.fillStyle = `rgb(${mixc(0)},${mixc(1)},${mixc(2)})`;
      g.beginPath(); f.forEach((q, i) => { const [sx, sy] = scr(q); if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); }); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 0.4; g.stroke();
    }
    const outline = hull2([top, bot, ...band].map(scr));
    g.strokeStyle = INK_CC; g.lineWidth = SHARD.line;
    g.beginPath(); outline.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.stroke();
    g.restore();
  };
  g.save();
  glow(g, cx, cy, 50, 'rgba(120,220,255,A)', still ? 0.6 : 0.5 + 0.15 * Math.sin(t * 2.4));
  for (let k = 0; k < 4; k++) shard(k, false);
  ring(0.32, Math.PI, Math.PI * 2);
  ring(-0.32, Math.PI, Math.PI * 2);
  spark(0.32, 0.45, 0, false); spark(-0.32, -0.38, 0.5, false);
  // the gem: a point top and bottom and a six-sided band between, turned by spin
  const R = 11, yU = -7, yL = 6, side = Math.PI / 3;
  const P = (ang: number, y: number): [number, number] => [cx + Math.sin(ang) * R, cy + y];
  const T: [number, number] = [cx, cy - 21], B: [number, number] = [cx, cy + 21];
  const facet = (pts: [number, number][], col: string) => {
    g.fillStyle = col; g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 0.8; g.stroke();
  };
  // lit from the upper left: pale on the left-facing sides, deep on the right
  const tone = (ang: number, lift: number) => {
    const l = Math.max(0, Math.min(1, 0.5 - Math.sin(ang) * 0.55 + lift));
    const c0 = [47, 143, 179], c1 = [246, 254, 255];
    return `rgb(${c0.map((v, i) => Math.round(v + (c1[i] - v) * l)).join(',')})`;
  };
  const sil: [number, number][] = [T, B];
  for (let k = 0; k < 6; k++) {
    const a0 = spin + k * side, a1 = a0 + side, mid = a0 + side / 2;
    sil.push(P(a0, yU), P(a0, yL));
    if (Math.cos(mid) <= 0) continue;
    facet([T, P(a0, yU), P(a1, yU)], tone(mid, 0.25));
    facet([P(a0, yU), P(a1, yU), P(a1, yL), P(a0, yL)], tone(mid, 0.05));
    facet([B, P(a0, yL), P(a1, yL)], tone(mid, -0.25));
  }
  g.strokeStyle = INK_CC; g.lineWidth = 2.2; g.lineJoin = 'round';
  const outline = hull2(sil);
  g.beginPath(); outline.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.stroke();
  ring(0.32, 0, Math.PI);
  ring(-0.32, 0, Math.PI);
  spark(0.32, 0.45, 0, true); spark(-0.32, -0.38, 0.5, true);
  for (let k = 0; k < 4; k++) shard(k, true);
  // glint that twinkles
  const gl = still ? 1 : 0.55 + 0.45 * Math.max(0, Math.sin(t * 3.1));
  g.fillStyle = '#ffffff';
  const sx = cx - 6, sy = cy - 11;
  g.save(); g.translate(sx, sy); g.scale(gl, gl);
  g.beginPath(); g.moveTo(0, -5); g.lineTo(1.3, -1.3); g.lineTo(5, 0); g.lineTo(1.3, 1.3); g.lineTo(0, 5); g.lineTo(-1.3, 1.3); g.lineTo(-5, 0); g.lineTo(-1.3, -1.3); g.closePath(); g.fill();
  g.restore();
  g.restore();
}
// One side's crystal arm: a tapered post at the foot of the wall with a jointed boom that
// reaches in level with the middle of the crystal and feeds it a beam.
function ccArm(g: Ctx, cx: number, s: number, half: number, base: number, top: number, coreY: number) {
  const px = cx + s * (half + 9);
  const ey = top - 26;
  const tx = cx + s * 41, ty = coreY;
  g.lineJoin = 'round';
  // beam into the crystal
  for (const [col, lw] of [['rgba(120,220,255,0.35)', 6], ['rgba(215,250,255,0.95)', 1.8]] as const) {
    g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(tx, ty); g.lineTo(cx + s * 10, ty); g.stroke();
  }
  // brace back to the wall
  const by = base - (base - top) * 0.62;
  g.strokeStyle = INK_CC; g.lineWidth = 6.5; g.beginPath(); g.moveTo(px, by); g.lineTo(px - s * 16, by); g.stroke();
  g.strokeStyle = '#6f798e'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(px, by); g.lineTo(px - s * 16, by); g.stroke();
  const steel = g.createLinearGradient(px - 6, 0, px + 6, 0);
  steel.addColorStop(0, '#b4bdcf'); steel.addColorStop(1, '#6f798e');
  // boom
  const dxb = tx - px, dyb = ty - ey, len = Math.hypot(dxb, dyb), nx = -dyb / len, ny = dxb / len;
  g.fillStyle = '#97a1b6'; g.strokeStyle = INK_CC; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(px + nx * 4.4, ey + ny * 4.4); g.lineTo(tx + nx * 2.8, ty + ny * 2.8); g.lineTo(tx - nx * 2.8, ty - ny * 2.8); g.lineTo(px - nx * 4.4, ey - ny * 4.4); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(px + dxb * 0.15, ey + dyb * 0.15 - 1.6); g.lineTo(px + dxb * 0.85, ey + dyb * 0.85 - 1.2); g.stroke();
  // post
  g.fillStyle = steel; g.strokeStyle = INK_CC; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(px - 6, base - 7); g.lineTo(px - 4.4, ey); g.lineTo(px + 4.4, ey); g.lineTo(px + 6, base - 7); g.closePath(); g.fill(); g.stroke();
  for (const f of [0.3, 0.82]) {
    const yy = base - (base - top) * f;
    g.fillStyle = '#4ecdc4'; g.beginPath(); g.rect(px - 5.2, yy, 10.4, 3.2); g.fill(); g.lineWidth = 1.4; g.stroke();
  }
  g.lineWidth = 2.5;
  g.fillStyle = '#5f6878'; g.beginPath(); g.roundRect(px - 8, base - 8, 16, 8, 2); g.fill(); g.stroke();
  // elbow joint
  g.fillStyle = '#4a4f6b'; g.beginPath(); g.arc(px, ey, 6.5, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#7df2d5'; g.beginPath(); g.arc(px, ey, 2.2, 0, Math.PI * 2); g.fill();
  // emitter head
  g.save(); g.translate(tx, ty); g.rotate(s > 0 ? Math.PI : 0);
  g.fillStyle = '#4a4f6b'; g.beginPath(); g.moveTo(-6, -6.5); g.lineTo(2, -4.5); g.lineTo(2, 4.5); g.lineTo(-6, 6.5); g.closePath(); g.fill(); g.lineWidth = 2.2; g.stroke();
  g.restore();
  const ox = tx - s * 5;
  glow(g, ox, ty, 14, 'rgba(120,220,255,A)', 0.75);
  g.fillStyle = '#bff6ff'; g.beginPath(); g.arc(ox, ty, 4.6, 0, Math.PI * 2); g.fill(); g.lineWidth = 2; g.stroke();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(ox - 1.4, ty - 1.5, 1.3, 0, Math.PI * 2); g.fill();
}
function commandCenter(g: Ctx, cx: number, base: number, w: number, v: number) {
  const x = cx - w / 2;
  const h = w * 0.62;
  const top = base - h - 9;
  shadow(g, cx, base + 4, w * 0.66, 10);
  const front = (bandX: number, bandW: number, foot: number) => {
    ccScreens(g, bandX, base - h + 38.5, bandW, 12, 6);
    blastDoor(g, cx, base - foot, 36, 27);
    sign(g, cx, base - h + 19, 'COMMAND CENTER', '#9ff0ff');
  };
  if (v === 1) {
    // Stage 1, Command Post: armoured hall, a band of operations screens, a small glass dome with the holo-map
    // the emitter posts pass behind the roof's lip, their cups and bulbs standing clear above it
    for (const px of [x - 8, x + w + 8]) ccPylon(g, px, base, base - h - 21);
    ccBody(g, x, base, w, h, 0, '#b9c3d6', 4);
    ccMast(g, x + w * 0.86, top, 38);
    ccDome(g, cx, top - 3, w * CC_DOME[0][0], w * CC_DOME[0][1]);
    ccRoof(g, x - 6, top, w + 12, '#4a4f6b', '#7df2d5');
    footing(g, x, w, base);
    front(x + 12, w - 24, 10);
  } else if (v === 2) {
    // Stage 2, Fortified: everything from stage 1, plus side armour, taller emitters, a bigger dome and a radar dish
    for (const s of [-1, 1]) {
      const ex = cx + s * (w / 2);
      const by = base - h * 0.5;
      ccPylon(g, ex + s * 9, by + 6, base - h - 30);
      // side armour block the emitter stands on
      const bg = g.createLinearGradient(ex, 0, ex + s * 26, 0); bg.addColorStop(0, '#9aa4b9'); bg.addColorStop(1, '#69728a');
      g.fillStyle = bg; g.strokeStyle = INK_CC; g.lineWidth = 3; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(ex - s * 4, base); g.lineTo(ex - s * 4, by); g.lineTo(ex + s * 17, by); g.lineTo(ex + s * 27, base); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(29,20,51,0.3)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(ex + s * 2, by + h * 0.22); g.lineTo(ex + s * 21, by + h * 0.22); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(ex + s * 2, by + 2); g.lineTo(ex + s * 16, by + 2); g.stroke();
      rivets(g, [ex + s * 6, ex + s * 14], by + 8, '#4a5266');
      rivets(g, [ex + s * 6, ex + s * 19], by + h * 0.22 + 8, '#4a5266');
    }
    ccBody(g, x, base, w, h, 0, '#aab5ca', 4);
    ccMast(g, x + w * 0.86, top, 38);
    ccDome(g, cx, top - 3, w * CC_DOME[1][0], w * CC_DOME[1][1]);
    ccDish(g, x + w * 0.11, top, -1);
    ccRoof(g, x - 6, top, w + 12, '#3d4260', '#7df2d5');
    for (const wx of [x + w * 0.19, x + w * 0.81]) ccSlit(g, wx, base - h * 0.3);
    footing(g, x, w, base);
    front(x + 12, w - 24, 10);
  } else {
    // Stage 3, Shield Citadel: everything from stage 2 with full sloped armour, the biggest dome,
    // and the emitters grown into arms that hold the shield crystal in the air above it
    const inset = 12;
    const rx = w * CC_DOME[2][0], ry = w * CC_DOME[2][1], dTop = top - 3 - ry;
    const coreY = dTop - 37;
    for (const s of [-1, 1]) ccArm(g, cx, s, w / 2, base, top, coreY);
    ccBody(g, x, base, w, h, inset, '#8d97ad', 4);
    // light rising from the dome to the crystal
    const lg = g.createLinearGradient(0, dTop + 4, 0, coreY + 10);
    lg.addColorStop(0, 'rgba(190,246,255,0.7)'); lg.addColorStop(1, 'rgba(190,246,255,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(cx - 12, dTop + 4); g.lineTo(cx + 12, dTop + 4); g.lineTo(cx + 4, coreY + 10); g.lineTo(cx - 4, coreY + 10); g.closePath(); g.fill();
    ccMast(g, cx + w * 0.4, top, 30);
    ccDome(g, cx, top - 3, rx, ry);
    ccDish(g, cx - w * 0.4, top, -1);
    ccRoof(g, x + inset - 6, top, w - inset * 2 + 12, '#3d4260', '#7df2d5');
    // the crystal and its shards move, so they are drawn live (see ccCrystal)
    for (const wx of [x + w * 0.19, x + w * 0.81]) ccSlit(g, wx, base - h * 0.3);
    footing(g, x, w, base);
    front(x + 18, w - 36, 10);
  }
}
// The arc inside the shield generator's core window. It never settles: every few moments it
// snaps to a new shape (jagged, a smooth wave, hard square steps, or nearly flat and buzzing),
// sometimes holds a shape and shivers, sometimes cuts out for an instant.
function ccSpark(g: Ctx, x: number, cy: number, time: number, still: boolean) {
  // repeatable random number from a whole-number seed
  const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const tick = Math.floor(time * 16);
  // how long the current shape is held: 1, 1, 2 or 5 ticks, chosen per stretch of 5 ticks
  const hold = [1, 1, 2, 5][Math.floor(rnd(Math.floor(tick / 5) + 900) * 4)];
  const seed = still ? 7 : tick - (tick % hold);
  const mode = Math.floor(rnd(seed) * 4);
  if (!still && rnd(seed + 50) < 0.09) return;
  const amp = 1.6 + rnd(seed + 1) * 3;
  const N = 12, pts: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    let yy: number;
    if (mode === 0) yy = i % 2 ? (rnd(seed + i * 3) - 0.5) * 2 * amp : (rnd(seed + i * 7) - 0.5) * amp;
    else if (mode === 1) yy = Math.sin(u * Math.PI * 2 * (1 + Math.floor(rnd(seed + 2) * 3)) + (still ? 0 : time * 22)) * amp;
    else if (mode === 2) yy = (Math.floor(rnd(seed + Math.floor(u * 4.999) * 11) * 3) - 1) * amp * 0.9;
    else yy = (rnd(seed + i * 5 + (still ? 0 : tick)) - 0.5) * 1.6;
    // a shiver on top of whatever shape is held
    if (!still) yy += (rnd(tick * 13 + i) - 0.5) * 0.9;
    pts.push([x - 5.4 + u * 10.8, cy + Math.max(-4.4, Math.min(4.4, yy))]);
  }
  // the arc and its glow stay inside the window's glass
  g.save();
  g.beginPath(); g.roundRect(x - 7, cy - 5.5, 14, 11, 3); g.clip();
  g.lineJoin = mode === 1 ? 'round' : 'miter'; g.lineCap = 'round';
  const bright = still ? 1 : 0.7 + rnd(tick + 400) * 0.3;
  for (const [col, lw] of [[`rgba(120,220,255,${0.45 * bright})`, 3.2], [`rgba(255,255,255,${bright})`, 1.15]] as const) {
    g.strokeStyle = col; g.lineWidth = lw;
    g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.stroke();
  }
  g.restore();
  g.lineJoin = 'round';
}
// ---- beside the Command Center: a signal tower on its left and a shield generator on its right
function propTower(g: Ctx, x: number, base: number, ownBox: boolean) {
  shadow(g, x, base + 1, 26, 5);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const topY = base - 58;
  // tapered steel column
  const sg = g.createLinearGradient(x - 8, 0, x + 8, 0);
  sg.addColorStop(0, '#c3cbdb'); sg.addColorStop(0.5, '#9aa4b9'); sg.addColorStop(1, '#69728a');
  g.fillStyle = sg; g.strokeStyle = INK_CC; g.lineWidth = 2.8;
  g.beginPath(); g.moveTo(x - 8, base - 8); g.lineTo(x - 4.5, topY + 4); g.lineTo(x + 4.5, topY + 4); g.lineTo(x + 8, base - 8); g.closePath(); g.fill(); g.stroke();
  // collars with a lit band, and a seam down the middle section
  for (const f of [0.3, 0.66]) {
    const yy = base - 8 - (base - 12 - topY) * f, hw = 8 - 3.5 * f + 1.6;
    g.fillStyle = '#4a4f6b'; g.beginPath(); g.roundRect(x - hw, yy - 3, hw * 2, 6, 2); g.fill(); g.lineWidth = 2; g.stroke();
    g.fillStyle = '#7df2d5'; g.beginPath(); g.roundRect(x - hw + 2.4, yy - 0.9, hw * 2 - 4.8, 1.8, 0.9); g.fill();
  }
  rivets(g, [x - 3, x + 3], base - 14, '#4a5266');
  rivets(g, [x - 2.4, x + 2.4], topY + 9, '#4a5266');
  // foot
  g.fillStyle = '#5f6878'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(x - 15, base); g.lineTo(x - 11, base - 9); g.lineTo(x + 11, base - 9); g.lineTo(x + 15, base); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x - 9.5, base - 7.6, 19, 1.4);
  // head platform
  g.fillStyle = '#4a4f6b'; g.beginPath(); g.roundRect(x - 10, topY - 1, 20, 6, 2.5); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x - 8, topY + 0.2, 16, 1.3);
  // the yoke the radar dish turns on (the dish itself is drawn live, see ccRadar)
  g.strokeStyle = INK_CC; g.lineWidth = 3; g.beginPath(); g.moveTo(x, topY - 1); g.lineTo(x, topY - RADAR_LIFT + 3); g.stroke();
  // with nowhere on the building to mount it, the control box sits on the tower's own base section
  if (ownBox) ccBox(g, x, base - 14.5, 2);
}
// The signal tower's radar dish, hung by its back on the yoke RADAR_LIFT above the tower's head
// at (x, topY). The bowl is a real 3D paraboloid, turned about the yoke once every RADAR_TURN
// seconds and tilted up, then flattened onto the screen, so it turns smoothly through edge-on.
// Radio waves leave the feed and fade as they travel. Held still it aims up and to the left,
// turned a little towards the viewer.
const RADAR_LIFT = 13;
const RADAR_TURN = 6;
type V3 = [number, number, number];
function hull2(pts: [number, number][]) {
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const p of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function ccRadar(g: Ctx, x: number, topY: number, time: number, still: boolean) {
  const az = still ? Math.PI - 0.55 : (time / RADAR_TURN) * Math.PI * 2;
  const el = 0.62;
  const R = 13, D = 7.5, HUB = 2.5;
  // n: the way the bowl faces (x across, y down the screen, z towards the viewer); a and b span the rim
  const n: V3 = [Math.cos(el) * Math.cos(az), -Math.sin(el), Math.cos(el) * Math.sin(az)];
  const ah = Math.hypot(n[0], n[2]);
  const a: V3 = [-n[2] / ah, 0, n[0] / ah];
  const b: V3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  // the hub sits on the yoke's tip; the rim's centre is out along n from it
  const hx = x, hy = topY - RADAR_LIFT + 3;
  const cx = hx + n[0] * (D + HUB), cy = hy + n[1] * (D + HUB);
  // a point on the bowl: s is the share of the radius out from the middle, t the angle round the rim
  const at = (s: number, t: number): [number, number] => {
    const u = Math.cos(t) * R * s, v = Math.sin(t) * R * s, d = -D * (1 - s * s);
    return [cx + a[0] * u + b[0] * v + n[0] * d, cy + a[1] * u + b[1] * v + n[1] * d];
  };
  const ring = (s: number) => { const r: [number, number][] = []; for (let k = 0; k < 40; k++) r.push(at(s, (k / 40) * Math.PI * 2)); return r; };
  const poly = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); };
  const facing = n[2] >= 0;
  const m = Math.hypot(n[0], n[1]), ux = n[0] / m, uy = n[1] / m, rot = Math.atan2(uy, ux);
  const thin = Math.abs(n[2]);
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  const waves = () => {
    for (let i = 0; i < 3; i++) {
      const ph = still ? [0.3, 0.55, 0.8][i] : (time * 0.7 + i / 3) % 1;
      const d = 13 + ph * 24, rr = 6 + ph * 11;
      const al = Math.min(1, ph * 5) * (1 - ph);
      g.save(); g.translate(cx + n[0] * d, cy + n[1] * d); g.rotate(rot);
      for (const [col, lw] of [[`rgba(120,220,255,${al * 0.4})`, 5], [`rgba(220,251,255,${Math.min(1, al * 1.6)})`, 1.9]] as const) {
        g.strokeStyle = col; g.lineWidth = lw;
        g.beginPath(); g.ellipse(0, 0, rr * Math.max(thin, 0.3), rr, 0, -1.25, 1.25); g.stroke();
      }
      g.restore();
    }
  };
  // three struts from the rim hold the feed out in front of the bowl
  const fx = cx + n[0] * 10, fy = cy + n[1] * 10;
  const feed = () => {
    g.strokeStyle = INK_CC; g.lineWidth = 1.6;
    for (const t of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) {
      const [px, py] = at(0.96, t);
      g.beginPath(); g.moveTo(px, py); g.lineTo(fx, fy); g.stroke();
    }
    glow(g, fx, fy, 9, 'rgba(120,220,255,A)', 0.85);
    g.fillStyle = '#bff6ff'; g.strokeStyle = INK_CC; g.lineWidth = 1.5;
    g.beginPath(); g.arc(fx, fy, 2.8, 0, Math.PI * 2); g.fill(); g.stroke();
  };
  // the stub joining the bowl's back to the yoke
  const hub = () => {
    const [px, py] = at(0, 0);
    g.strokeStyle = INK_CC; g.lineWidth = 6.5; g.beginPath(); g.moveTo(px, py); g.lineTo(hx, hy); g.stroke();
    g.strokeStyle = '#5f6878'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(px, py); g.lineTo(hx, hy); g.stroke();
    g.fillStyle = '#5f6878'; g.strokeStyle = INK_CC; g.lineWidth = 1.6;
    g.beginPath(); g.arc(hx, hy, 2.6, 0, Math.PI * 2); g.fill(); g.stroke();
  };
  const outline: [number, number][] = [];
  for (const s of [0, 0.35, 0.6, 0.8, 0.92, 1]) outline.push(...ring(s));
  const shell = hull2(outline);
  const back = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  back.addColorStop(0, '#dfe3f0'); back.addColorStop(1, '#7f89a2');
  if (!facing) { waves(); feed(); }
  else hub();
  // the outside of the bowl
  g.fillStyle = back; g.strokeStyle = INK_CC; g.lineWidth = 2.5;
  poly(shell); g.fill(); g.stroke();
  if (facing) {
    // the inside of the bowl through the rim, darker towards the middle
    const rim = ring(1);
    g.fillStyle = '#f4f6fd'; g.lineWidth = 2.2; poly(rim); g.fill(); g.stroke();
    g.fillStyle = 'rgba(29,20,51,0.13)'; poly(ring(0.72)); g.fill();
    g.fillStyle = 'rgba(29,20,51,0.1)'; poly(ring(0.4)); g.fill();
    feed();
    waves();
  } else hub();
  g.restore();
}
// The signal tower's control box: a small panel of status lights, centred on (cx, cy).
function ccBox(g: Ctx, cx: number, cy: number, lights: number) {
  const h = 3 + lights * 3.5;
  g.fillStyle = '#8d97ad'; g.strokeStyle = INK_CC; g.lineWidth = 2;
  g.beginPath(); g.roundRect(cx - 6, cy - h / 2, 12, h, 2); g.fill(); g.stroke();
  for (let k = 0; k < lights; k++) {
    g.fillStyle = k % 2 ? '#ffd166' : '#7df2d5';
    g.beginPath(); g.roundRect(cx - 3, cy - h / 2 + 2.3 + k * 3.5, 6, 1.8, 0.9); g.fill();
  }
}
function propGen(g: Ctx, x: number, base: number, wallX: number) {
  shadow(g, x, base + 1, 26, 5);
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.lineCap = 'butt';
  const w = 34, h = 36;
  const bg = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); bg.addColorStop(0, '#c3cbdb'); bg.addColorStop(0.55, '#9aa4b9'); bg.addColorStop(1, '#69728a');
  g.fillStyle = bg; g.strokeStyle = INK_CC; g.lineWidth = 2.8;
  g.beginPath(); g.roundRect(x - w / 2, base - h, w, h, 5); g.fill(); g.stroke();
  // bands top and bottom
  for (const by of [base - h + 3, base - 9]) { g.fillStyle = '#4a4f6b'; g.beginPath(); g.roundRect(x - w / 2 - 2, by, w + 4, 6, 2); g.fill(); g.lineWidth = 2.2; g.stroke(); }
  rivets(g, [x - 13, x - 4.5, x + 4.5, x + 13], base - h + 6, '#8d97ad');
  rivets(g, [x - 13, x - 4.5, x + 4.5, x + 13], base - 6, '#8d97ad');
  // core window
  glow(g, x, base - h / 2, 24, 'rgba(120,220,255,A)', 0.6);
  g.fillStyle = '#16284a'; g.beginPath(); g.roundRect(x - 9, base - h + 11, 18, 15, 4); g.fill(); g.lineWidth = 1.65; g.stroke();
  const cg = g.createRadialGradient(x, base - h + 18.5, 1, x, base - h + 18.5, 9);
  cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.45, '#9ff0ff'); cg.addColorStop(1, 'rgba(58,167,201,0.2)');
  g.fillStyle = cg; g.beginPath(); g.roundRect(x - 7, base - h + 13, 14, 11, 3); g.fill();
  // emitter cap
  g.strokeStyle = INK_CC; g.lineWidth = 2.5;
  g.fillStyle = '#5f6878'; g.beginPath(); g.ellipse(x, base - h, 11, 6, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
  glow(g, x, base - h - 8, 11, 'rgba(120,220,255,A)', 0.8);
  g.fillStyle = '#bff6ff'; g.beginPath(); g.arc(x, base - h - 8, 3.6, 0, Math.PI * 2); g.fill(); g.lineWidth = 1.8; g.stroke();
  // power feed: a port low on the drum, a socket on the wall footing, and two cables that run
  // square between them (out, down, along the ground, up), side by side round every bend
  const px = x - w / 2, sx = wallX - 9, gap = 3.6;
  g.fillStyle = '#3d4260'; g.strokeStyle = INK_CC; g.lineWidth = 1.8;
  g.beginPath(); g.roundRect(px - 3.5, base - 15.5, 5, 9, 1.5); g.fill(); g.stroke();
  g.beginPath(); g.roundRect(sx - 4.5, base - 15, 9, 9.5, 2); g.fill(); g.stroke();
  g.fillStyle = '#7df2d5'; g.beginPath(); g.arc(sx, base - 12.6, 1.1, 0, Math.PI * 2); g.fill();
  g.lineCap = 'round';
  const run = (k: number) => {
    const y0 = base - 13.3 + k * gap, xv = px - 7 - (1 - k) * gap, yg = base + 0.4 + k * gap, xs = sx + gap / 2 - k * gap;
    g.beginPath(); g.moveTo(px - 3, y0);
    g.arcTo(xv, y0, xv, yg, 2.6);
    g.arcTo(xv, yg, xs, yg, 2.6);
    g.arcTo(xs, yg, xs, base - 6, 2.6);
    g.lineTo(xs, base - 6);
  };
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(20,40,30,0.22)'; g.lineWidth = 4.4;
  g.beginPath(); g.moveTo(px - 9, base + 6); g.lineTo(sx - 2, base + 6); g.stroke();
  for (const k of [0, 1]) {
    g.strokeStyle = INK_CC; g.lineWidth = 3.4; run(k); g.stroke();
    g.strokeStyle = k ? '#494f66' : '#5a6078'; g.lineWidth = 1.6; run(k); g.stroke();
  }
  // clamps pinning the pair to the ground
  for (const f of [0.3, 0.72]) {
    const cxm = sx + (px - 11 - sx) * f;
    g.fillStyle = '#8d97ad'; g.strokeStyle = INK_CC; g.lineWidth = 1.4;
    g.beginPath(); g.roundRect(cxm - 2, base - 1.6, 4, gap + 4.2, 1.2); g.fill(); g.stroke();
  }
  g.lineCap = 'butt';
}
