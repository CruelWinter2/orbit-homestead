import { DREAD, BALANCE, DRONE_SKINS, LANDMARKS, RARITY, SHIP_SKINS, TIERS, WEAK_SPOT } from './balance';
import { SHUTTLE_SIZE, paintShuttle, paintShuttleFlames, paintShuttleLights } from './shuttleArt';
import { DRONE_ART, DroneSprite, FLAME, ShipSprite, HALO_FRONT_ALPHA, HALO_TILT, drawHalo, makeDrone, makeShip, orbitRing, seraphGems, solidRows, wardenHalo } from './art';
import { fmt, money } from './format';
import type { Game } from './game';
import {
  ASTEROID_PALETTES, AsteroidSprite, INK, blob, drawEonCrystal, drawPrism, makeAsteroid, makeCloud, makePlanet, offscreen, sparkle, freeSprite, freeCanvas,
} from './sprites';
import { RaidSky, raidSky } from './modSky';
import { drawLive, paintRegionSky, regionArt } from './regionArt';
import { Motes } from './motes';
import { CRACK_GLOW, makeCracks, paintCracks, type CrackLayer, type CrackSet } from './cracks';
import { SpecialKind, makeSpecial, specialChips } from './specials';
import { Dreadnought, drawDreadFire, drawDreadnought, drawMuzzleFlash, gunTip, makeDreadnought } from './dreadnought';

interface Twinkle { x: number; y: number; s: number; p: number }
// `tint` recolours a Prism Splitter's split bolts; a `quiet` bolt shows no damage number; a `spent`
// one was fired at an asteroid that is gone, and finishes its flight to where that one was
interface Bolt { x: number; y: number; ox: number; oy: number; tx: number; ty: number; t: number; dur: number; tap: boolean; damage: number; weak: boolean; drone: boolean; tint?: string; quiet?: boolean; spent?: boolean }
interface FlyingCrystal { x: number; y: number; vx: number; vy: number; t: number; fly: number; sx: number; sy: number; spin: number }
// `fat` is the beam's current thickness, easing towards 1.8 while held and back to 1 after.
// `from` is when the beam last switched on: it shoots out of the barrel and reaches the rock over BEAM_REACH seconds.
// ox, oy: where the beam lands, relative to the asteroid's centre (eased towards its target)
interface Beam { until: number; acc: number; accT: number; weak: boolean; burstUntil: number; fat: number; from: number; ox: number; oy: number; on: boolean }
const BEAM_REACH = 0.07;
// A beam stays on this long after the rock it was cutting breaks, so even an instant kill shows
// the shot. The next asteroid appearing cuts it short.
const BEAM_LINGER = 0.2;
// The asteroid's drawn edge as a share of its radius, and the gap (px at normal ship size)
// the ship and drones always keep from it.
const ROCK_EDGE = 1;
const ROCK_GAP = 10;
// A legendary asteroid's sparks: the chance each frame of a burst (one to four sparks), the
// share that flies in front of the rock, and where the rest start, as a share of the rock's
// radius, so they come out from behind its edge instead of hiding under it.
// Each spark is a little four-pointed star with a soft glow that twinkles as it drifts off
// (`size` its largest radius in px, `twinkle` how fast it flickers).
const SPARKS = { chance: 0.315, front: 0.12, behindFrom: 0.92, behindSpread: 0.68, size: [2.5, 6] as [number, number], twinkle: [7, 16] as [number, number] };
// Epic asteroids: a band of light sweeps across the rock every `every` seconds, taking `sweep`: a purple glow
// `width` of the rock across at `glow` strength, with a white streak at `core` strength down its middle.
const EPIC_SHEEN = { every: 3.2, sweep: 0.75, glow: 0.55, core: 0.85, width: 0.32, tint: '214,170,255' };
// Legendary asteroids get the Epic sweep in gold and a gentler gold gleam, taking turns: the
// gleam runs `shift` seconds after the sweep, half a cycle apart. Sparks come on top.
const LEGEND_SWEEP = { ...EPIC_SHEEN, every: 4.2, tint: '255,214,130', shift: 0 };
const LEGEND_SHEEN = { every: 4.2, sweep: 0.9, glow: 0.33, core: 0.5, width: 0.28, tint: '255,214,130', shift: 2.1 };
type Sheen = typeof EPIC_SHEEN & { shift?: number };
// Rare, Epic and Legendary asteroids: a four-pointed glint that pops up somewhere new on the
// rock's upper half, spinning open to a flare and closing again over `flash` seconds. Its glow
// takes the rarity's colour (`glow` the halo, `edge` the outer points). GLINT_EVERY sets the
// seconds between glints for each rarity; Legendary also gets a smaller one (`second` its size)
// half a cycle later. With reduced motion the glints don't spin.
const GLINT = { flash: 0.9, size: 0.13, second: 0.6 };
const GLINT_EVERY: Record<number, { period: number; second: boolean }> = {
  1: { period: 3, second: false },
  2: { period: 1.5, second: false },
  3: { period: 1.9, second: true },
};
const GLINT_TINTS: Record<number, { glow: string; edge: string }> = {
  1: { glow: '190,240,255', edge: 'rgba(127,227,255,0.75)' },
  2: { glow: '232,205,255', edge: 'rgba(196,140,255,0.75)' },
  3: { glow: '255,238,175', edge: 'rgba(255,201,60,0.75)' },
};
// On the weak spot, drone beams land this far (radians around the rock) either side of the
// ship's, still inside the glowing spot.
const BEAM_SPREAD = 0.12;
interface Wing { x: number; y: number; aim: number; recoil: number }
interface Star { x: number; y: number; size: number; speed: number; alpha: number }
interface Cloud { img: HTMLCanvasElement; x: number; y: number; size: number; speed: number }
interface Planet { img: HTMLCanvasElement; x: number; y: number; size: number; speed: number; spin: number }
interface Streak { x: number; y: number; len: number; speed: number; life: number }
interface Chip { x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number; max: number; color: string; size: number }
// `soft` puffs (engine smoke) have no outline and fade lighter.
interface Puff { x: number; y: number; r: number; vr: number; life: number; max: number; color: string; vx?: number; vy?: number; soft?: boolean }
interface Burst { x: number; y: number; life: number; size: number; color: string }
// Damage numbers: the ship's are yellow-orange (auto and tapped alike), drones' are white,
// and weak-spot hits (from anyone) are light red and a size bigger. Clean counters (see TALLY)
// keep the ship's and drones' colours.
const STAR_ALPHAS = [0.35, 0.6, 0.9];

// A Clean-style damage counter: the latest hit's number and how many hits this asteroid has taken
// from that shooter. `pop` counts up from 0 at each hit; `fade` runs out once the asteroid is gone.
interface Tally { text: string; n: number; pop: number; fade: number }
interface Floater { x: number; y: number; vy: number; text: string; life: number; kind: 'ship' | 'tap' | 'drone' | 'cash' | 'boss' | 'crystal' | 'cue'; weak?: boolean }
// A broken-off chunk of rock: a rough, roundish outline (pts, around its own centre) cut from the
// rock at (cx, cy) from the rock's centre.
// golden and landmark rocks crack plainly, in dark ink with a pale lip
const SPECIAL_CRACK = { base: '#000', light: '#fff4d6', dark: '#000', deep: '#2a1a0e', accent: '#000' };

// the size the floating coin is painted at, and half the picture holding it (room for the ink ring)
const COIN_R = 24;
const COIN_BOX = 28;

interface Shard { cx: number; cy: number; pts: [number, number][]; prisms: { a: number; from: number; len: number; w: number }[]; x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number; img?: HTMLCanvasElement; ext?: number }

// A chunk's outline: 9 to 11 corners all the way round, each a little in or out, so it reads as
// a lumpy round stone with blunt angles rather than a wedge.
function chunkOutline(r: number): [number, number][] {
  const n = 9 + Math.floor(Math.random() * 3);
  const turn = Math.random() * Math.PI * 2;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = turn + ((i + (Math.random() - 0.5) * 0.5) / n) * Math.PI * 2;
    const d = r * (0.8 + Math.random() * 0.26) * (1 + (Math.random() - 0.5) * 0.18);
    pts.push([Math.cos(a) * d * 1.08, Math.sin(a) * d * 0.94]);
  }
  return pts;
}

const BOSS_SCALE = 1.2;
const sizeOf = (a: { boss: boolean }) => (a.boss ? BOSS_SCALE : 1);
// Room left between a giant's health bar and the rock for the countdown.
const TIMER_ROOM = 40;
// How much closer to a giant's centre its bar and countdown sit (0.15 = 15%).
const GIANT_BAR_PULL = 0.15;
// Rock chip sheets: spin angles per sheet, the chip sizes drawn, and each cell's size (px).
const CHIP_SPINS = 32;
const CHIP_SIZES = [4, 6, 8];
const CHIP_CELL = 22;
// How fast the background (stars, clouds, planets and streaks) scrolls past.
const BG_SPEED = 0.85;
// Share of that speed the background keeps with reduced motion on, and in Eco mode (Eco wins
// when both are on). The fast white streaks only show at full speed.
const SKY_PACE = { reduced: 0.45, eco: 0.08 };
// Eco mode draws fewer pixels.
const ECO = { maxDpr: 1.5 };
// The lag sweeper's load levels (see sweeper.ts): the share of chips and dust puffs left out at
// each level, and how many of each passing effect may be on screen at once at level 0 (scaled
// down by LOAD_CAP_SCALE at the higher levels). The scene's sharpness is the same at every level.
const LOAD = { skipFx: [0, 0.35, 0.65, 0.65] };
const LOAD_CAPS = { chips: 140, puffs: 90, sparks: 140, bursts: 70, shards: 60, aura: 60, floaters: 50, streaks: 12 };
const LOAD_CAP_SCALE = [1, 0.7, 0.5, 0.35];
// Weak-spot damage numbers.
const WEAK_TEXT = '#ff5c4d';
// Number sizes (px) and colours by kind.
// A Prism Splitter crit: three bolts in these colours, landing this far apart.
const PRISM = ['#ff6a8a', '#7dffb0', '#7fb8ff'];
const PRISM_SPREAD = 16;
// how long the weak spot and its lock ring take to pop in
const POP_SECONDS = 0.22;
// the lock ring: how fast its arcs turn (radians a second) and how long each arc is (radians)
const LOCK_SPIN = 2.2;
const LOCK_ARC = 0.8;
// the lock ring's colours on a giant: fresh spot, getting old, about to move. It turns amber at
// LOCK_WARN of the spot's time or health share, red at LOCK_LATE and flashes past LOCK_FLASH;
// each change is a quick fade over LOCK_FADE so no in-between colour lingers
const LOCK_COLS = ['#5ae0ff', '#ffc83c', '#ff4d4d'] as const;
const LOCK_WARN = 0.6;
const LOCK_LATE = 0.85;
const LOCK_FLASH = 0.85;
const LOCK_FADE = 0.04;
// seconds the weak spot takes to ease between its plain and lined-up looks, either way
const LOCK_FADE_S = 0.3;
function mixHex(a: string, b: string, t: number) {
  const k = Math.max(0, Math.min(1, t));
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const v = [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * k).toString(16).padStart(2, '0'));
  return `#${v.join('')}`;
}
// Clean counters: how long a hit's pop lasts (s), how much bigger it gets at its peak, the hit
// count's size next to the number, the gap between the ship's and drones' lines (px), and how far
// above the rock's centre the lines sit (share of its radius). Lines keep the ship's and drones'
// colours, weak-spot hits included, so the two never look alike.
// The fight's ability effects. Times are seconds; sizes are shares of a hull's shell.
// shield: `rise` to pop up, `drop` to burst, pulsing for its last `blink`, a glint `glint`
// radians long running round its rim at `sweep` (radians a second), honeycomb cells `cell`
// across their half width. A shell stands `pad` clear of what it holds, and the two sides'
// shields stay `apart` from each other.
// mend: `secs` in all, a ring drawn in over `pull`, then `plus` signs rising `rise` radii.
// warn: the ring closes from `from` to `to` radii over the warning, with `motes` streaming in;
// `flash` is the burst as the barrage fires, `fade` its fade in (and out, if called off).
// storm: a barrage's shots: `rate` a second (`calm` of that with fewer effects), each `fly` seconds
// in the air and `size` times a bolt; `wide` of them go wide of the fleet by up to `drift` of the
// field, the rest land within `spread` of a unit's half length. `muzzle` is a gun flash's life, and `again` the
// soonest a dreadnought's gun flashes anew. Those are a dreadnought's storm; `fleet` is how much of
// each an ordinary fleet's gets: its bolts a second, their size, its gun flashes' size, the bursts
// where bolts land, the kick of its guns and the screen shake.
// rocks: meteors take `fly` seconds from the top right, `slant` across for each px down, landing
// up to `stagger` apart; `loose` more only pass by. A ring closes on each target from `ring` times its size.
// od: the glow comes up over `rise` and dies over `fall`; `arcs` arcs spin at `spin` and
// `embers` sparks fly off the hull.
const FX = {
  shield: { rise: 0.28, drop: 0.3, blink: 0.8, sweep: 2.4, glint: 0.8, cell: 11, pad: 5, apart: 3, round: 0.92, room: 1.24 },
  mend: { secs: 1.25, pull: 0.32, plus: 6, rise: 1.15 },
  warn: { from: 1.6, to: 1.02, motes: 7, flash: 0.35, fade: 0.2 },
  od: { rise: 0.22, fall: 0.35, arcs: 3, spin: 5, embers: 8 },
  storm: { rate: 95, calm: 0.5, fly: [0.24, 0.38], wide: 0.3, spread: 0.75, drift: 0.55, size: [1, 1.45], muzzle: 0.09, again: 0.07, shake: 5, fleet: { rate: 0.4, size: 0.72, flash: 0.65, burst: 0.75, recoil: 0.5, shake: 0.4 } },
  rocks: { fly: 0.8, stagger: 0.12, slant: 0.62, size: { ship: 1.3, drone: 0.95, loose: [0.4, 0.7] }, loose: 5, looseCalm: 2, ring: 2.1, shake: 9 },
};
// The health bars under the player's units in a fight: how far under a ship and a drone they
// sit and how wide they are (times the ship scale).
const MY_BARS = { ship: { under: 64, w: 82 }, drone: { under: 34, w: 56 } };
// Every ship's health bar: its height and rim (px), the colours down it for each side, and how the
// pale trail of health just lost waits (`hold`) and then runs down (`fall`, shares of a bar a
// second). Under `low` of its health a bar throbs.
const HP_BAR = { h: 8, rim: 2.5, hold: 0.25, fall: 0.7, low: 0.3, mine: ['#d3fff0', '#6fe6cd', '#2fae9f'], foe: ['#ffc9bd', '#ff6f6a', '#c92c44'] };
// A shield bubble's state: seconds since it came up, seconds it has left, seconds since it dropped.
interface Bubble { on: boolean; t: number; left: number; gone: number }
// The shell a shield makes: an oval, or an egg whose reach towards the nose (`up`) and the
// tail (`down`) differ. Centre (an egg's is on its seam), half width, the two reaches, and turn.
interface Shell { x: number; y: number; rx: number; up: number; down: number; rot: number }
const bubble = (): Bubble => ({ on: false, t: 0, left: 0, gone: 9 });
// How far up a bubble is, 0 to 1.
const shown = (b: Bubble) => (b.on ? Math.min(1, b.t / FX.shield.rise) : Math.max(0, 1 - b.gone / FX.shield.drop));
const rgba = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
const TALLY = { pop: 0.14, grow: 0.22, countScale: 0.62, gap: 4, lift: 0.12, near: 4, out: 8, clear: 6, tight: 0.6 };
const FLOAT_SIZE = { ship: 21, tap: 26, drone: 18, cash: 28, boss: 40, crystal: 28, cue: 30 };
const FLOAT_COLOR = { ship: '#ffd23c', tap: '#ffd23c', drone: '#ffffff', cash: '#8dff8a', boss: '#ffd23c', crystal: '#7fe3ff', cue: '#c9f6ff' };
// Bolt colours by shooter.
const BOLT_COLORS = { ship: '#ff9f2e', drone: '#4bb8ff' };
// Spacing (px) between multi-shot bolts at the ship and at the target.
const MULTI_SHOT = { startGap: 22, endGap: 18 };

// how long (seconds) the layout is measured every frame after the cards are toggled, a little
// longer than their slide takes
const SLIDE_WATCH = 0.35;
// top and bottom bound the asteroid's field; floor is how low the fleet may go (lower than
// bottom while the upgrade cards are tucked away); slide is the floor part-way through a slide
export interface PlayArea { top: number; bottom: number; floor: number; slide?: number }
// A fleet to duel: its ship, pilot and how many drones of which kind fly with it.
export interface DuelFoe { skin: string; pilot: string; drone: string; drones: number; name: string }
interface FoeUnit { ship: ShipSprite | null; dread?: Dreadnought;  drone: DroneSprite | null; x: number; y: number; r: number; hp: number; dead: boolean; recoil: number; flash: number; flee?: number; rot?: number; bob?: number }
// One shot of a barrage: where it left and is headed, whether it hits a unit (its index, or -1 for
// one that goes wide), its colour (an index into STORM_COLORS) and size.
interface StormShot { x: number; y: number; tx: number; ty: number; to: number; t: number; dur: number; col: number; size: number }
// A meteor in a fight: the unit it is falling on (`side` and index, or none for one that only
// passes by), where that is relative to the unit's middle, its size, look and flight.
interface FallingRock { side: 'foe' | 'mine' | null; to: number; ox: number; oy: number; tx: number; ty: number; size: number; art: number; t: number; dur: number; mark: number }
interface FoeShot { x: number; y: number; to: number; t: number; dur: number; drone: boolean; size?: number }
// A dreadnought's gun going off: which gun, how big, and the lean of its flame.
interface GunBlast { gun: number; t: number; life: number; size: number; turn: number }
// A fight on a short field: the least room kept over the enemy flagship and between the two
// fleets (both times the ship scale), and the smallest both fleets may be drawn.
// Where a drone flies beside the ship, in ship units: at least `out` to the side and `drop`
// lower, further out when its art or the ship's is wide, so the two stay `gap` apart. `sway` is
// how far the two may slide past each other up or down, and `edge` the space a drone keeps
// between its art and the side of the screen.
const DRONE_SPOT = { out: 92, drop: 26, gap: 3, sway: 4, edge: 2 };
// seconds the Seraph's diamonds take to circle its barrel once
const SERAPH_TURN = 5;
// The Seraph's soft light: how strong its glow is at rest and how much it breathes, and the
// spots round it (sprite units from its centre) where sparkles come and go, one every
// `every` seconds at each spot.
const SERAPH_SHINE = { glow: 0.2, breathe: 0.1, every: 2.6, rise: 5, spots: [[-31, -15], [33, -21], [-37, 7], [38, 2], [-19, 25], [21, 23], [-12, -36], [14, -38]] };
// The Sentinel's dark air: a haze behind it, wisps of smoke trailing back from it and motes of
// light drawn in on a spiral, each wisp and mote on a loop of its own (`wispLoop`, `moteLoop` seconds).
const SENTINEL_DARK = { haze: 0.7, wisps: 3, wispLoop: 2.8, motes: 5, moteLoop: 2.4, from: 40, to: 13 };
// The Halo Warden's halo: radians a second its notches turn, how fast its gems bob and its glow
// pulses (radians a second).
const WARDEN_HALO = { turn: 0.35, bob: 2.2, pulse: 1.9 };
// The words on an enemy's health bar in a fight: the rival's name over the flagship's bar and each
// unit's health in percent under its own. Sizes are px at ship scale 1 and never smaller than
// `least`; `gap` is the space between the bar and each line, `nameMax` the widest a name may run
// before it is cut short, `ink` the outline's width. The percent is set in `face` at `weight`.
const HP_TEXT = { name: 12, pc: 10.5, least: 9, gap: 4, nameMax: 150, face: "'Orbitron', 'Orbit Display', sans-serif", weight: 800, ink: 3, nameCol: '#ffe6df', pcCol: '#ffc9bd' };
// The room both lines take above an enemy flagship, at ship scale 1.
const HP_TEXT_ROOM = HP_TEXT.name + HP_TEXT.pc + HP_TEXT.gap * 2;
const DUEL_LEAD_MIN = 58 + HP_TEXT_ROOM;
const DUEL_GAP_MIN = 56;
const DUEL_FIT_MIN = 0.7;
// Enemy bolts are tinted this colour, so the two sides' fire can be told apart.
const FOE_BOLT = '#ff8f7a';
// Meteors in a fight: how many looks there are, and the size of their pictures, tail included.
const ROCK_LOOKS = 3;
const ROCK_W = 120;
const ROCK_H = 44;
// A barrage's shots take turns in these.
const STORM_COLORS = ['#ff5a5a', '#ff9f43', '#ff6fae'];

// The tutorial's path from the ship to its ring: how faint it is at its strongest, the gap between
// dots and how fast they flow along it (px and px a second), their size, how high it arcs (px,
// plus a share of the distance), the ring's radius it stops short of, and how far off
// (px) the ship must stray to bring the path back once it has been lined up.
const STEER_PATH = { alpha: 0.42, gap: 11, speed: 26, dot: 2.1, rise: 26, bow: 0.3, ring: 30, near: 34, ease: 6 };
// the shortest an asteroid's health bar gets, and its outline each side
const BAR_MIN = 110;
const BAR_EDGE = 3;
// how quickly a pushed asteroid closes the gap to its new spot (per second; 20 leaves about an
// eighth of the way after 0.1 s)
const PUSH_EASE = 20;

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
  // the region's own drifting details (snow, embers, spores and so on)
  private motes = new Motes();
  private planetIn = 20;
  private planetStyle = 0;
  // the region the stars, clouds and planets on screen were made for (-1 before the first sky)
  private skyRegion = -1;
  // Where the current asteroid is drawn this frame.
  private ax = 0;
  private ay = 0;
  private ar = 0;
  private swayPhase = Math.random() * 10;
  private shipX = -1;
  private shipY = -1;
  private aimX = -1;
  // room kept clear beside the side menu: sideWidth while it is out, otherwise 0
  private inset = 0;
  // The region of space being shown (an index into REGIONS).
  region = 0;
  // how narrow the ship is drawn while banking, so its outer barrels move in with it
  private bankSquash = 1;
  private topFor: unknown = null;
  private topCache = 0;
  // Where the space just under the asteroid's health bar is, for the giant timer.
  barBelow = { x: 0, y: 0 };
  // The asteroid sways around swayC. When the side menu pushes it aside, the sway starts over
  // from where it is (swayT0), heading left or right at random (swayDir), and swayShift eases out
  // the difference so it never jumps. Once the menu is tucked away the asteroid only sways
  // outwards from where it stood and back (swayOut: 1 to the right, -1 to the left), never
  // further in, until it breaks.
  private pushedFor: unknown = null;
  private swayC = 0;
  private swayT0 = 0;
  private swayDir = 1;
  private swayLo = 0;
  private swayHi = 0;
  private swayShift = 0;
  private swayOut = 0;
  private swayW = 0;
  private sideOpen = false;
  // room the open side menu takes, its lock badges included; set by placeSide in main.ts
  sideWidth = 90;
  private aimY = -1;
  private aim = 0;
  private dragFrom: { x: number; y: number; sx: number; sy: number; id: number } | null = null;
  private twinkles: Twinkle[] = [];
  // the drifting aura around a legendary ship
  private aura: AuraBit[] = [];
  private auraIn = 0;
  private bolts: Bolt[] = [];
  private chips: Chip[] = [];
  private puffs: Puff[] = [];
  // a legendary asteroid's sparks; most fly behind the rock, a few in front of it
  private sparks: (Puff & { front: boolean; tw: number; ph: number })[] = [];
  private sparkStars: Record<string, HTMLCanvasElement> = {};
  private bursts: Burst[] = [];
  private floaters: Floater[] = [];
  private shards: Shard[] = [];
  // the current rock's crack network and the picture of it at the current damage
  private crackSet: { for: AsteroidSprite; set: CrackSet } | null = null;
  private crackLayer: CrackLayer | null = null;
  private shardSprite: AsteroidSprite | null = null;

  // Frees an asteroid image once nothing (the live asteroid, its shards, a fleeing giant) uses it.
  private drop(sp: AsteroidSprite | null) {
    if (sp && sp !== this.sprite && sp !== this.shardSprite && sp !== this.fleeing?.sprite) freeSprite(sp);
  }
  private sprite: AsteroidSprite | null = null;
  private spriteKey = '';
  // debris colours for a special asteroid's sprite, or null for the ordinary type palette
  private chipPal: { base: string; light: string; dark: string } | null = null;
  // a giant that got away, drifting off the top of the screen
  private fleeing: { sprite: AsteroidSprite; x: number; y: number; t: number } | null = null;
  private ship: ShipSprite | null = null;
  private shipKey = '';
  private droneSprites: (DroneSprite | null)[] = [null, null];
  private droneKeys = ['', ''];
  // how far out from the ship's centre each drone flies, and half the width of its art (px)
  private droneOut = [0, 0];
  private droneHalf = [0, 0];
  private fitKey = '';
  private wings: Wing[] = [{ x: -1, y: -1, aim: 0, recoil: 0 }, { x: -1, y: -1, aim: 0, recoil: 0 }];
  private beams: Beam[] = [0, 1, 2].map(() => ({ until: 0, acc: 0, accT: 0, weak: false, burstUntil: 0, fat: 1, from: 0, ox: 0, oy: 0, on: false }));
  private weakPulse = 0;
  // how far the weak spot has eased into its lined-up look, 0 to 1 (LOCK_FADE_S each way), and
  // how many lock rings it showed last, so the rings can fade out after the lock is lost
  private lockMix = 0;
  private lockRings: 1 | 2 = 1;
  // when the weak spot last appeared or moved, and when the lock ring last came on (for the pop)
  private spotKey = '';
  private spotAt = -1;
  private lockWas = false;
  private lockAt = -1;
  // Developer panel switch: draws the weak spot's hit area and where the ship's shots land.
  debug = { hitArea: false };
  private crystals: FlyingCrystal[] = [];
  // Where dropped Eon Crystals fly to (the crystal counter), and what happens when one lands.
  crystalTarget: () => { x: number; y: number } = () => ({ x: this.w - 40, y: 60 });
  onCrystalLanded: () => void = () => {};
  private shake = 0;
  // this frame's screen-shake offset, for effects that set the transform directly
  private offX = 0;
  private offY = 0;
  private hitFlash = 0;
  private wobble = 0;
  private recoil = 0;
  private time = 0;
  reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // player settings: screen shake, which damage numbers show, and how many chips fly
  // swipe: how far the ship moves per pixel swiped (1.3 = 30% further than the finger)
  // clean: one counter each for the ship and drones instead of a floating number per hit
  opts: { shake: boolean; numbers: 'all' | 'mine' | 'drones' | 'off'; effects: 'full' | 'reduced'; swipe: number; clean: boolean } = { shake: true, numbers: 'all', effects: 'full', swipe: 1.3, clean: false };
  private tallies: { ship: Tally | null; drone: Tally | null } = { ship: null, drone: null };
  // where the counters were last drawn, so they fade out in place after the asteroid breaks
  private tallyAt = { x: 0, y: 0 };

  // False while another screen (the colony) covers the field. Nothing is queued for it then,
  // so coming back never plays a backlog of shots and explosions all at once.
  private shown = true;

  private skyEl = document.getElementById('sky-bg') as HTMLCanvasElement | null;
  private cloudEl = document.getElementById('clouds-bg') as HTMLCanvasElement | null;
  private cloudAnim: Animation | null = null;

  // The play area comes from the page layout. Reading it forces the browser to lay the page
  // out, so it is read on resize and twice a second, not several times every frame.
  private areaNow: PlayArea | null = null;
  private areaAge = 0;
  private area(): PlayArea {
    if (!this.areaNow) this.areaNow = this.measureArea();
    return this.areaNow;
  }
  // The layout just changed (the cards slid out or away): measure again on the next frame, so
  // the fleet starts moving with it.
  refreshArea() {
    this.areaNow = null;
    this.areaAge = 0;
    this.sliding = SLIDE_WATCH;
  }
  // seconds left of watching a slide frame by frame
  private sliding = 0;

  constructor(private canvas: HTMLCanvasElement, private game: Game, private measureArea: () => PlayArea) {
    this.c = canvas.getContext('2d')!;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  private resize() {
    this.areaNow = null;
    const dpr = Math.min(window.devicePixelRatio || 1, this.eco ? ECO.maxDpr : 2);
    if (dpr !== this.dpr) {
      // pre-drawn images are made for one pixel density
      for (const c of this.chipSheets.values()) freeCanvas(c);
      this.chipSheets.clear();
      for (const c of Object.values(this.sparkStars)) freeCanvas(c);
      this.sparkStars = {};
      this.clearNumbers();
      for (const b of Object.values(this.bolts3)) freeCanvas(b.img);
      this.bolts3 = {};
      this.clearShells();
    }
    this.dpr = dpr;
    const r = this.canvas.getBoundingClientRect();
    // a canvas with no size yet (hidden, or still laying out) waits for the next resize
    if (r.width < 1 || r.height < 1) return;
    const oldW = this.w, oldH = this.h;
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // the region's sky, landmark, clouds, planets, drifting details and star colour
    const art = regionArt(this.region);
    const sky = offscreen(this.w, this.h, this.dpr);
    paintRegionSky(sky.g, this.w, this.h, this.region, false);
    // the picture from the last size is freed at once (phones reclaim them slowly otherwise)
    freeCanvas(this.sky);
    this.sky = sky.c;
    const sparse = this.eco || this.load >= 3;
    if (this.skyRegion === this.region && this.stars.length && oldW > 0 && oldH > 0) {
      // the same sky at a new size or sharpness: every star, cloud, planet and drifting detail
      // stays where it was on screen, so nothing jumps or appears from nowhere
      const sx = this.w / oldW, sy = this.h / oldH;
      for (const st of this.stars) {
        st.x *= sx;
        st.y *= sy;
      }
      for (const cl of this.clouds) {
        cl.x *= sx;
        cl.y *= sy;
        cl.size *= sx;
      }
      for (const pl of this.planets) {
        pl.x *= sx;
        pl.y *= sy;
      }
      this.motes.resize(this.w, this.h, art.hole, sparse);
      this.paintBackdrop();
    } else {
      this.skyRegion = this.region;
      for (const cl of this.clouds) freeCanvas(cl.img);
      for (const p of this.planets) freeCanvas(p.img);
      this.motes.reset(art.motes, this.w, this.h, art.hole, sparse);
      this.stars = [];
      const layers: [number, number, number, number][] = [[70, 14, 0.8, STAR_ALPHAS[0]], [45, 38, 1.4, STAR_ALPHAS[1]], [18, 90, 2.1, STAR_ALPHAS[2]]];
      for (const [n, speed, size, alpha] of layers) {
        for (let i = 0; i < n; i++) this.stars.push({ x: Math.random() * this.w, y: Math.random() * this.h, size: size * (0.7 + Math.random() * 0.6), speed: speed * (0.8 + Math.random() * 0.4), alpha });
      }
      const cloudColors = art.clouds;
      this.clouds = cloudColors.map((col, i) => {
        const size = this.w * (0.9 + Math.random() * 0.5);
        return { img: makeCloud(size, col, this.dpr), x: Math.random() * this.w - size / 2, y: (i / cloudColors.length) * (this.h + size) - size, size, speed: 6 + Math.random() * 6 };
      });
      this.paintBackdrop();
      this.planets = [];
      this.addPlanet(this.h * 0.45);
    }
    if (this.shipX < 0) {
      this.shipX = this.w / 2;
      this.shipY = this.homeY();
    }
    this.aimX = this.shipX;
    this.aimY = this.shipY;
    this.clampShip();
    this.shipKey = '';
    this.droneKeys = ['', ''];
    const old = this.sprite;
    this.sprite = null;
    this.spriteKey = '';
    this.drop(old);
    this.twinkles = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random() * 0.8, s: 1.5 + Math.random() * 2.5, p: Math.random() * 6 }));
  }

  // In a fight on a short field both fleets are drawn smaller (`duelFit`), so each has room.
  private duelFit = 1;
  private shipScale() {
    return Math.max(0.55, Math.min(0.85, this.w / 520)) * (this.duel ? this.duelFit : 1);
  }

  private homeY() {
    return this.area().floor - 70 * this.shipScale();
  }

  // Puts the fleet back in the middle of the screen at its resting height.
  recentre() {
    if (this.w <= 0) return;
    this.shipX = this.aimX = this.w / 2;
    this.shipY = this.aimY = this.homeY();
  }

  // The side menu coming out pushes the ship and the asteroid clear of it; tucking it away
  // gives the whole width back.
  setSideOpen(open: boolean) {
    this.sideOpen = open;
  }
  // which screen edge the side menu sits against (the Menu side setting)
  sideRight = false;
  // the room the menu takes on each edge right now
  private get leftIn() {
    return this.sideRight ? 0 : this.inset;
  }
  private get rightIn() {
    return this.sideRight ? this.inset : 0;
  }

  // How far the ship keeps from a screen edge: with a drone on that side, enough for the
  // drone to stay whole on screen, tucked in against the hull.
  private shipEdge(i: number) {
    const s = this.shipScale();
    return this.droneSprites[i] ? this.droneEdge(i) + 60 * s : 40 * s;
  }

  // The closest a drone's centre comes to a screen edge: all of its art stays on screen.
  private droneEdge(i: number) {
    const sp = this.droneSprites[i];
    return sp ? Math.max(sp.w * 0.42, this.droneHalf[i] + DRONE_SPOT.edge * this.shipScale()) : 0;
  }

  private clampShip() {
    const a = this.area();
    this.aimX = Math.max(this.leftIn + this.shipEdge(0), Math.min(this.w - this.rightIn - this.shipEdge(1), this.aimX));
    this.aimY = Math.max(a.top + (a.bottom - a.top) * 0.6, Math.min(this.homeY() + 10, this.aimY));
    this.aimY = Math.max(this.aimY, this.clearOfRock(this.aimX, 0, this.shipReach()));
    for (let i = 0; i < 2; i++) {
      const sp = this.droneSprites[i];
      if (!sp) continue;
      const d = this.droneHome(i, this.aimX, 0);
      this.aimY = Math.max(this.aimY, this.clearOfRock(d.x, d.y, this.droneReach(i)));
    }
  }

  // How far the ship and the drones keep from the asteroid: their centres stay at least the
  // rock's radius plus their own nose length (they always face it) plus ROCK_GAP away, so no
  // barrel, beam emitter or hull ever overlaps the rock, whatever its size or sway.
  private shipReach() {
    return Math.abs(this.ship?.noseY ?? -40) + 5 + 3;
  }
  private droneReach(i: number) {
    return Math.abs(this.droneSprites[i]?.noseY ?? -30) + 4 + 3;
  }
  // The lowest y a point at x (offset oy below the ship's centre) may sit at so that it keeps
  // `reach` plus the gap clear of the asteroid; -Infinity when it is off to the side of it.
  private clearOfRock(x: number, oy: number, reach: number) {
    // in a duel the fleet keeps to its own half of the field
    if (this.duel) return this.duel.floor + reach - oy;
    const R = this.game.asteroid ? this.ar : 0;
    if (!R) return -Infinity;
    const d = R * ROCK_EDGE + reach + ROCK_GAP * this.shipScale();
    const dx = x - this.ax;
    if (Math.abs(dx) >= d) return -Infinity;
    return this.ay + Math.sqrt(d * d - dx * dx) - oy;
  }
  // Where drone i sits beside a ship at (x, y): out to the side, a little lower, tucked in
  // behind the ship at a screen edge so it stays whole on screen.
  private droneHome(i: number, x: number, y: number) {
    const scale = this.shipScale();
    const sp = this.droneSprites[i];
    const side = i === 0 ? -1 : 1;
    const want = x + side * (sp ? this.droneOut[i] : DRONE_SPOT.out * scale);
    const edge = this.droneEdge(i);
    const hx = Math.max(this.leftIn + edge, Math.min(this.w - this.rightIn - edge, want));
    return { x: hx, y: y + DRONE_SPOT.drop * scale + Math.min(16 * scale, Math.abs(want - hx) * 0.4) };
  }

  // Measures the ship's and drones' art, rings included, and sets how far out each drone flies
  // so its art clears the ship's.
  private fitDrones() {
    const s = this.game.s;
    const scale = this.shipScale();
    const shipArt = makeShip(s.shipSkin, s.pilot, scale, 1);
    const ship = solidRows(shipArt);
    freeCanvas(shipArt.canvas);
    const sway = Math.ceil(DRONE_SPOT.sway * scale);
    for (let i = 0; i < 2; i++) {
      this.droneOut[i] = DRONE_SPOT.out * scale;
      this.droneHalf[i] = 0;
      if (!this.droneSprites[i]) continue;
      const art = makeDrone(s.droneSkin, scale, 1, i === 0);
      const drone = solidRows(art);
      freeCanvas(art.canvas);
      // the ship's side that faces this drone, and the drone's side that faces the ship
      const hull = i === 0 ? ship.left : ship.right;
      const inner = i === 0 ? drone.right : drone.left;
      const shift = Math.round(art.h / 2 - shipArt.h / 2 - DRONE_SPOT.drop * scale);
      let need = 0;
      for (let y = 0; y < hull.length; y++) {
        if (!hull[y]) continue;
        for (let dy = -sway; dy <= sway; dy++) {
          const reach = inner[y + shift + dy];
          if (reach) need = Math.max(need, hull[y] + reach);
        }
      }
      this.droneOut[i] = Math.max(this.droneOut[i], need + DRONE_SPOT.gap * scale);
      this.droneHalf[i] = Math.max(...drone.left, ...drone.right);
    }
  }

  // Paints the sky once, and the nebula clouds onto a strip twice the screen's height that
  // the compositor slides down and loops. Neither is redrawn while playing.
  private paintBackdrop() {
    if (!this.skyEl || !this.cloudEl || !this.sky) return;
    const dpr = this.dpr;
    this.skyEl.width = Math.round(this.w * dpr);
    this.skyEl.height = Math.round(this.h * dpr);
    this.skyEl.getContext('2d')!.drawImage(this.sky, 0, 0, this.skyEl.width, this.skyEl.height);
    const H = this.h;
    const cdpr = 1; // the clouds are soft gradients, so a lower resolution looks the same
    this.cloudEl.width = Math.round(this.w * cdpr);
    this.cloudEl.height = Math.round(H * 2 * cdpr);
    this.cloudEl.style.height = `${H * 2}px`;
    const g = this.cloudEl.getContext('2d')!;
    g.scale(cdpr, cdpr);
    for (const cl of this.clouds) {
      const y = ((cl.y % H) + H) % H;
      for (const off of [-H, 0, H, 2 * H]) g.drawImage(cl.img, cl.x, y + off, cl.size, cl.size);
    }
    // a repaint carries on from where the clouds had drifted to
    const drifted = this.cloudAnim?.currentTime ?? null;
    this.cloudAnim?.cancel();
    // one screen height every 110 seconds at full background speed
    this.cloudAnim = this.cloudEl.animate([{ transform: `translateY(${-H}px)` }, { transform: 'translateY(0px)' }], { duration: 110000 / BG_SPEED, iterations: Infinity });
    if (drifted !== null) this.cloudAnim.currentTime = drifted;
    this.cloudAnim.playbackRate = this.bgSpeed() / BG_SPEED;
  }

  // A bolt's look (glow, outline, colour and shine), drawn once per kind and then stamped.
  // One colour per shooter, wherever the bolt lands: the ship's are orange, drones' blue.
  private bolts3: Record<string, { img: HTMLCanvasElement; w: number; h: number }> = {};
  private boltSprite(tap: boolean, drone: boolean, tint?: string) {
    const key = `${tap ? 't' : ''}${drone ? 'd' : 's'}${tint ?? ''}`;
    const hit = this.bolts3[key];
    if (hit) return hit;
    const len = tap ? 34 : drone ? 20 : 26;
    const wid = tap ? 9 : drone ? 6 : 7;
    const col = tint ?? (drone ? BOLT_COLORS.drone : BOLT_COLORS.ship);
    const pad = 18;
    const w = len + 5 + pad * 2;
    const h = wid + 5 + pad * 2;
    const img = document.createElement('canvas');
    img.width = Math.ceil(w * this.dpr);
    img.height = Math.ceil(h * this.dpr);
    const g = img.getContext('2d')!;
    g.scale(this.dpr, this.dpr);
    g.translate(w / 2, h / 2);
    g.shadowColor = col;
    g.shadowBlur = 16;
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(-len / 2 - 2.5, -wid / 2 - 2.5, len + 5, wid + 5, wid);
    g.fill();
    g.shadowBlur = 0;
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(-len / 2, -wid / 2, len, wid, wid / 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(-len / 2 + 4, -wid / 4, len - 8, wid / 2, wid / 4);
    g.fill();
    return (this.bolts3[key] = { img, w, h });
  }

  // The tier aura as one image per tier, scaled each frame for the pulse.
  // Eon Crystals in flight are stamped from a drawing made once (with and without the glow),
  // turned and scaled, instead of being drawn from scratch every frame.
  private crystalImgs: Record<string, HTMLCanvasElement> = {};
  private stampCrystal(x: number, y: number, size: number, rot: number, glow: boolean) {
    const BASE = 16;
    const key = glow ? 'g' : 'p';
    let img = this.crystalImgs[key];
    if (!img) {
      const R = this.dpr * 1.5;
      const half = BASE * 1.6;
      img = document.createElement('canvas');
      img.width = img.height = Math.ceil(half * 2 * R);
      const g = img.getContext('2d')!;
      g.scale(R, R);
      drawEonCrystal(g, half, half, BASE, 0, glow);
      this.crystalImgs[key] = img;
    }
    const c = this.c;
    const half = BASE * 1.6 * (size / BASE);
    c.save();
    c.translate(x, y);
    if (rot) c.rotate(rot);
    c.drawImage(img, -half, -half, half * 2, half * 2);
    c.restore();
  }

  private auras: Record<string, HTMLCanvasElement> = {};
  // The legendary field: four offset glows merged once into one uneven shape, which the game
  // then turns and breathes, so it costs two stamps a frame instead of four.
  private lumpy: Record<string, HTMLCanvasElement> = {};
  private lumpySprite(tier: number, col: string) {
    const hit = this.lumpy[col];
    if (hit) return hit;
    const base = this.auraSprite(tier, col);
    const S = 320;
    const img = document.createElement('canvas');
    img.width = img.height = S;
    const g = img.getContext('2d')!;
    g.globalAlpha = 0.6;
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7;
      const k = (S / 2) * (0.74 + 0.08 * ((i * 7) % 3));
      const dx = Math.cos(a) * S * 0.07;
      const dy = Math.sin(a * 1.3) * S * 0.06;
      g.drawImage(base, S / 2 + dx - k, S / 2 + dy - k, k * 2, k * 2);
    }
    return (this.lumpy[col] = img);
  }
  private auraSprite(tier: number, col: string) {
    const hit = this.auras[tier + col];
    if (hit) return hit;
    const S = 256;
    const img = document.createElement('canvas');
    img.width = img.height = S;
    const g = img.getContext('2d')!;
    // inner edge where the aura starts, relative to its outer edge at the middle of the pulse
    const inner = 0.8 / (1.3 * (1.2 + 0.5 * (tier >= 3 ? 0.18 : 0.1)));
    const gr = g.createRadialGradient(S / 2, S / 2, (S / 2) * inner, S / 2, S / 2, S / 2);
    gr.addColorStop(0, hexA(col, tier >= 3 ? 0.65 : 0.6));
    gr.addColorStop(0.5, hexA(col, tier >= 3 ? 0.3 : 0.27));
    gr.addColorStop(1, hexA(col, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return (this.auras[tier + col] = img);
  }

  // Soft round glows (hits, breaks, the beam's contact point) stamped from one image per colour.
  private glows: Record<string, HTMLCanvasElement> = {};
  private glow(color: string) {
    const hit = this.glows[color];
    if (hit) return hit;
    const S = 64;
    const img = document.createElement('canvas');
    img.width = img.height = S;
    const g = img.getContext('2d')!;
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.4, color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return (this.glows[color] = img);
  }

  setShown(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.bolts = [];
    this.chips = [];
    this.puffs = [];
    this.sparks = [];
    this.bursts = [];
    this.floaters = [];
    this.tallies.ship = this.tallies.drone = null;
    for (const s of this.shards) freeCanvas(s.img);
    this.shards = [];
    this.crystals = [];
    if (this.comet) {
      this.comet = null;
      this.onCometGone();
    }
    this.shake = this.hitFlash = this.wobble = this.recoil = 0;
    this.beamsOff();
    // nobody is steering while away, so no weak-spot bonus
    this.game.weakAligned = false;
    this.weakDistance = Infinity;
  }

  // Eco mode (see Settings): a barely drifting background, fewer chips, fewer pixels.
  eco = false;
  setEco(on: boolean) {
    if (on === this.eco) return;
    this.eco = on;
    this.resize();
  }

  // The lag sweeper's load level: fewer passing effects from 1, fewer still from 2, fewer
  // drifting background details from 3.
  private load = 0;
  setLoad(level: number) {
    if (level === this.load) return;
    const was = this.load;
    this.load = level;
    if ((level >= 3) !== (was >= 3)) this.resize();
  }

  // One sweep: passing effects over the level's cap lose their oldest, and kept number
  // pictures are dropped once there are many. Returns how many things went.
  // How much the scene is holding right now, for the performance reports: passing effects,
  // then pictures kept for reuse.
  keeps(): string {
    const fx = this.chips.length + this.puffs.length + this.sparks.length + this.bursts.length + this.shards.length + this.aura.length + this.floaters.length + this.streaks.length;
    return `${fx} effects, ${this.numbers.size} numbers, ${this.chipSheets.size} chip sheets`;
  }
  sweep() {
    const k = LOAD_CAP_SCALE[this.load];
    const C = LOAD_CAPS;
    let n = 0;
    const cut = <T>(list: T[], cap: number, free?: (x: T) => void) => {
      const over = list.length - Math.floor(cap * k);
      if (over <= 0) return;
      if (free) for (const x of list.slice(0, over)) free(x);
      list.splice(0, over);
      n += over;
    };
    cut(this.chips, C.chips);
    cut(this.puffs, C.puffs);
    cut(this.sparks, C.sparks);
    cut(this.bursts, C.bursts);
    cut(this.shards, C.shards, (x) => freeCanvas(x.img));
    cut(this.aura, C.aura);
    cut(this.floaters, C.floaters);
    cut(this.streaks, C.streaks);
    if (this.numbers.size > 150) {
      n += this.numbers.size;
      this.clearNumbers();
    }
    return n;
  }

  // Moves the scene to another region: a fresh sky, clouds, planets and drifting details.
  setRegion(i: number) {
    if (i === this.region) return;
    this.region = i;
    this.planetStyle = 0;
    this.resize();
  }

  // The background's speed: full, slower with reduced motion, barely drifting in Eco mode.
  private bgSpeed() {
    return BG_SPEED * (this.eco ? SKY_PACE.eco : this.reduceMotion ? SKY_PACE.reduced : 1);
  }

  // ---- player steering (optional; the fleet aims on its own)
  // Steering starts only from a touch on the ship itself (a round area a little bigger than
  // the ship), and follows only that finger, so taps elsewhere never move it.
  shipGrabRadius() {
    return 62 * this.shipScale() + 26;
  }

  dragStart(x: number, y: number, id = 0): boolean {
    if (this.dragFrom) return false;
    if (Math.hypot(x - this.shipX, y - this.shipY) > this.shipGrabRadius()) return false;
    this.dragFrom = { x, y, sx: this.aimX, sy: this.aimY, id };
    return true;
  }

  // Forgets the finger that was steering, for when its lift may never be reported.
  dragDrop() {
    this.dragFrom = null;
  }

  dragMove(x: number, y: number, id = 0) {
    if (!this.dragFrom || this.dragFrom.id !== id) return;
    this.aimX = this.dragFrom.sx + (x - this.dragFrom.x) * this.opts.swipe;
    this.aimY = this.dragFrom.sy + (y - this.dragFrom.y) * this.opts.swipe;
    this.clampShip();
  }

  // Returns true when the pointer actually moved the ship (a steer, not just a tap).
  dragEnd(id = 0): boolean {
    if (!this.dragFrom || this.dragFrom.id !== id) return false;
    const moved = !!this.dragFrom && (Math.abs(this.aimX - this.dragFrom.sx) > 12 || Math.abs(this.aimY - this.dragFrom.sy) > 12);
    this.dragFrom = null;
    return moved;
  }

  // The weak spot's angle as shown and played: the game's own angle, pulled in when the ship
  // could not get far enough across to line up with it (a narrow screen, drones at the
  // edges, or the side menu taking room), so the spot can always be hit.
  private weakAngle(angle: number) {
    const dy = Math.max(1, this.homeY() - this.ay);
    const room = 6;
    const lo = Math.atan((this.leftIn + this.shipEdge(0) + room - this.ax) / dy);
    const hi = Math.atan((this.w - this.rightIn - this.shipEdge(1) - room - this.ax) / dy);
    return Math.max(Math.min(lo, 0), Math.min(Math.max(hi, 0), angle));
  }

  // Where the tutorial points: the ship, the asteroid, and the spot the ship would steer to
  // to line up on the weak spot (none until the asteroid has arrived).
  // Where the tutorial points, in window coordinates (the canvas is offset from the window's
  // corner on a computer, where the game sits in a centred column).
  tutorialPoints() {
    const a = this.game.asteroid;
    const off = this.canvas.getBoundingClientRect();
    const rock = a ? { x: off.left + this.ax, y: off.top + this.ay, r: this.ar } : null;
    let target: { x: number; y: number } | null = null;
    if (a && this.game.arriveLeft <= 0) {
      const x = this.ax + Math.tan(this.weakAngle(a.weakAngle)) * (this.aimY - this.ay);
      target = { x: off.left + Math.max(this.leftIn + this.shipEdge(0), Math.min(this.w - this.rightIn - this.shipEdge(1), x)), y: off.top + this.aimY };
    }
    return { ship: { x: off.left + this.shipX, y: off.top + this.shipY }, rock, target };
  }

  // The tutorial's faint dotted path: dots flow in a low arc from the ship's nose down into the
  // ring, growing in and fading out along the way. It fades away as the ship gets there. With
  // reduced motion the dots stand still.
  steerPath = false;
  private steerA = 0;
  private steerDone = false;
  private steerDots: HTMLCanvasElement | null = null;
  private drawSteerPath(dt: number) {
    const P = STEER_PATH;
    const a = this.game.asteroid;
    if (!this.steerPath && this.steerA < 0.01) {
      this.steerA = 0;
      return;
    }
    const x1 = a ? Math.max(this.leftIn + this.shipEdge(0), Math.min(this.w - this.rightIn - this.shipEdge(1), this.ax + Math.tan(this.weakAngle(a.weakAngle)) * (this.aimY - this.ay))) : this.shipX;
    const x0 = this.shipX;
    // on target, the path is done; the asteroid's sway alone doesn't bring it back
    if (this.game.weakAligned) this.steerDone = true;
    else if (Math.abs(x1 - x0) > P.near) this.steerDone = false;
    const want = this.steerPath && a && this.game.arriveLeft <= 0 && !this.steerDone ? 1 : 0;
    this.steerA += (want - this.steerA) * Math.min(1, dt * P.ease);
    if (this.steerA < 0.01) return;
    const y0 = this.shipY - 54 * this.shipScale();
    const y1 = this.aimY - P.ring;
    const d = Math.abs(x1 - x0);
    // the arc's control point: twice the rise, since a curve only reaches halfway to it
    const cx = (x0 + x1) / 2;
    const cy = Math.min(y0, y1) - 2 * (P.rise + d * P.bow) + Math.abs(y0 - y1) / 2;
    const at = (t: number) => {
      const u = 1 - t;
      return { x: u * u * x0 + 2 * u * t * cx + t * t * x1, y: u * u * y0 + 2 * u * t * cy + t * t * y1 };
    };
    // the curve measured in short pieces, so the dots keep even gaps along it
    const N = 24;
    const pts = [at(0)];
    const len = [0];
    for (let i = 1; i <= N; i++) {
      pts.push(at(i / N));
      len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    const L = len[N];
    if (!this.steerDots) {
      const { c: cv, g } = offscreen(16, 16, 3);
      const gl = g.createRadialGradient(8, 8, 0, 8, 8, 8);
      gl.addColorStop(0, 'rgba(255,214,110,0.55)');
      gl.addColorStop(1, 'rgba(255,214,110,0)');
      g.fillStyle = gl;
      g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#fff3cf';
      g.beginPath();
      g.arc(8, 8, 3.2, 0, Math.PI * 2);
      g.fill();
      this.steerDots = cv;
    }
    const c = this.c;
    c.save();
    let k = 0;
    for (let s = this.reduceMotion ? P.gap / 2 : (this.time * P.speed) % P.gap; s < L; s += P.gap) {
      while (k < N - 1 && len[k + 1] < s) k++;
      const f = (s - len[k]) / Math.max(0.001, len[k + 1] - len[k]);
      const x = pts[k].x + (pts[k + 1].x - pts[k].x) * f;
      const y = pts[k].y + (pts[k + 1].y - pts[k].y) * f;
      const t = s / L;
      // in over the first quarter, out over the last fifth, with a soft pulse running ahead of the dots
      const show = Math.min(1, t / 0.25, (1 - t) / 0.2);
      const pulse = this.reduceMotion ? 1 : 0.72 + 0.28 * Math.sin(this.time * 4.2 - t * 6);
      c.globalAlpha = P.alpha * this.steerA * show * pulse;
      const r = (P.dot / 3.2) * 8 * (0.7 + 0.45 * t);
      c.drawImage(this.steerDots, x - r, y - r, r * 2, r * 2);
    }
    c.restore();
  }

  // Moves the ship to where its shots land on the weak spot.
  lineUp() {
    const a = this.game.asteroid;
    if (!a) return;
    this.aimX = this.ax + Math.tan(this.weakAngle(a.weakAngle)) * (this.aimY - this.ay);
    this.clampShip();
  }

  nudge(dx: number, dy: number) {
    this.aimX += dx;
    this.aimY += dy;
    this.clampShip();
  }

  private addPlanet(y?: number) {
    const R = Math.min(this.w, this.h) * (0.08 + Math.random() * 0.14);
    const styles = regionArt(this.region).planets;
    const p = makePlanet(R, styles[this.planetStyle++ % styles.length], this.dpr);
    const left = Math.random() < 0.5;
    this.planets.push({
      img: p.canvas, size: p.size, speed: 8 + R * 0.06,
      x: left ? this.w * (0.02 + Math.random() * 0.15) : this.w * (0.83 + Math.random() * 0.15),
      y: y ?? -p.size / 2, spin: (Math.random() - 0.5) * 0.3,
    });
  }

  private target() {
    const a = this.area();
    // a very short window still gets a rock big enough to draw and tap
    const span = Math.max(a.bottom - a.top, 160);
    const base = Math.min(this.w * 0.24, span * 0.2);
    return { x: this.w / 2, y: a.top + span * 0.32, r: base };
  }

  // How far above the asteroid's centre its health bar starts. Crystal spikes stick out above
  // the rock, so their bar sits higher. A giant's bar leaves room for the countdown under it
  // and sits GIANT_BAR_PULL closer in, but never so close the countdown touches the rock's
  // outline; its crystals go behind the bar and countdown.
  private barOffset(a: { type: number; boss: boolean; seed: number }, R: number) {
    if (a.boss) return Math.max((R + 16 + TIMER_ROOM + 6) * (1 - GIANT_BAR_PULL), this.rockTop(a.seed, R) + 16 + TIMER_ROOM + 6);
    return R * (a.type % 6 === 3 ? 1.42 : 1) + 26;
  }

  // The highest point of the rock's outline above its centre, outline ink included, allowing
  // for its gentle rocking.
  private rockTop(seed: number, R: number) {
    const sp = this.sprite;
    if (!sp || !this.spriteKey.startsWith(seed + ':')) return R;
    if (this.topFor !== sp) {
      this.topFor = sp;
      let top = 0;
      for (const t of [-0.12, 0, 0.12]) for (const [x, y] of sp.shape) top = Math.max(top, -(y * Math.cos(t) + x * Math.sin(t)));
      this.topCache = top;
    }
    return this.topCache * (R / sp.radius) + 5;
  }

  // Asteroids drift in from above, settle where they used to sit, then sway with the fleet.
  private placeAsteroid() {
    const a = this.game.asteroid;
    const t = this.target();
    if (!a) return;
    const R = t.r * sizeOf(a);
    const k = 1 - Math.max(0, this.game.arriveLeft) / BALANCE.arriveSeconds;
    const e = 1 - (1 - k) * (1 - k);
    const maxX = this.w - 12 - R;
    const minX = 12 + R;
    const home = Math.max(minX, Math.min(maxX, t.x));
    // the open menu only pushes the asteroid when it would sit under the menu; a giant wider
    // than the room beside the menu stays against the other edge
    // a small rock's health bar is wider than the rock, so the bar has to clear the menu too
    const over = this.inset ? Math.max(0, BAR_MIN / 2 + BAR_EDGE - R) : 0;
    const clear = this.sideRight ? minX : Math.min(minX + over + this.inset + 10, Math.max(minX, maxX - over));
    const clearR = this.sideRight ? Math.max(maxX - over - this.inset - 10, Math.min(minX + over, maxX)) : Infinity;
    // reduced motion keeps the drift, at half the distance and a slower pace
    const [calm, at] = this.reduceMotion ? [0.5, this.time * 0.6] : [1, this.time];
    const bob = calm * Math.sin(at * 0.9 + this.swayPhase) * 8;
    const startY = -R * 1.6;
    // a giant sits low enough that its bar and countdown stay below the top of the play area
    const lowest = this.area().top + this.barOffset(a, R) + 8 + 8;
    const restY = a.boss ? Math.max(t.y, lowest) : t.y;
    // the room the asteroid may use right now: the screen, less the menu if it's out
    const lo = Math.min(clear, maxX);
    const hi = Math.max(lo, Math.min(maxX, clearR));
    const room = (c: number) => Math.max(0, Math.min(c - lo, hi - c, this.w * 0.2));
    const restart = (c: number) => {
      this.swayShift = this.ax - c;
      this.swayC = c;
      this.swayT0 = at;
      this.swayDir = Math.random() < 0.5 ? -1 : 1;
    };
    if (this.pushedFor !== a) {
      this.pushedFor = a;
      this.swayC = home;
      this.swayT0 = at - this.swayPhase * 5;
      this.swayDir = Math.random() < 0.5 ? -1 : 1;
      this.swayShift = 0;
      this.swayOut = 0;
      this.swayW = this.w;
      this.swayLo = lo;
      this.swayHi = hi;
    } else if (lo !== this.swayLo || hi !== this.swayHi) {
      const before = Math.max(0, Math.min(this.swayC - this.swayLo, this.swayHi - this.swayC, this.w * 0.2));
      if (this.ax < lo || this.ax > hi) {
        // pushed aside: it settles a little clear of the menu, with room to keep swaying
        const r = Math.min(this.w * 0.08, (hi - lo) / 2);
        this.swayOut = 0;
        restart(Math.max(lo + r, Math.min(hi - r, this.ax)));
      } else if (this.w === this.swayW && (lo < this.swayLo || hi > this.swayHi)) {
        // the menu was tucked away: from here on it never comes further in than it stands now
        this.swayOut = lo < this.swayLo ? 1 : -1;
        restart(this.ax);
      } else if (this.swayOut || Math.abs(room(this.swayC) - before) > 0.01) {
        // clear of the menu but its sway would grow or shrink: it carries on from where it stands
        restart(this.ax);
      }
      this.swayW = this.w;
      this.swayLo = lo;
      this.swayHi = hi;
    }
    // once pushed, an asteroid stays where it went (swaying around that spot) until it breaks
    const tau = at - this.swayT0;
    const sway = (calm * this.swayDir * (Math.sin(tau * 0.45) + 0.4 * Math.sin(tau * 0.21))) / 1.4;
    if (this.swayOut) {
      const out = Math.max(0, Math.min(this.swayOut > 0 ? hi - this.swayC : this.swayC - lo, this.w * 0.2));
      this.ax = this.swayC + (this.swayOut * calm * out * (1 - Math.cos(tau * 0.45))) / 2;
    } else this.ax = this.swayC + sway * room(this.swayC) * e + this.swayShift * Math.exp(-tau * PUSH_EASE);
    this.ay = startY + (restY + bob - startY) * e;
    this.ar = R;
  }

  // ---- events from the game
  // Where a shooter's nose is, in screen space.
  // It follows the same bob and recoil the sprite is drawn with, so shots leave the barrel itself.
  private muzzle(shooter: number) {
    if (shooter === 0) {
      const reach = (this.ship?.noseY ?? -40) + this.recoil * 5;
      return { x: this.shipX - Math.sin(this.aim) * reach, y: this.shipY + this.shipBob() + Math.cos(this.aim) * reach };
    }
    const i = shooter - 1;
    const wg = this.wings[i];
    const reach = (this.droneSprites[i]?.noseY ?? -24) + wg.recoil * 4;
    return { x: wg.x - Math.sin(wg.aim) * reach, y: wg.y + this.droneBob(i) + Math.cos(wg.aim) * reach };
  }

  // A raised shield holds the player's fleet still inside it: 1 while free to bob, 0 while held.
  private bobFree() {
    return this.duel ? 1 - shown(this.duel.guard) : 1;
  }
  private shipBob() {
    return this.reduceMotion ? 0 : Math.sin(this.time * 2.2) * 3 * this.bobFree();
  }

  private droneBob(i: number) {
    return this.reduceMotion ? 0 : Math.sin(this.time * 2.6 + i * 2) * 3 * this.bobFree();
  }

  // Shots land on the side of the asteroid that faces the fleet, or on the weak spot when lined up.
  private impactOffset(fromX: number, fromY: number, weak: boolean, jitter: number) {
    const R = this.ar || this.target().r;
    // Drones share the ship's lock: when it is lined up, every bolt goes into the spot. A drone
    // lined up by itself already lands on the spot from where it is.
    const p = weak && this.game.weakAligned ? this.shipImpact() : this.edgePoint(fromX, fromY);
    return { x: p.x + (Math.random() - 0.5) * jitter * R * 0.1, y: p.y + (Math.random() - 0.5) * jitter * R * 0.1 };
  }

  // The point on the asteroid's edge facing (fromX, fromY), relative to its centre.
  private edgePoint(fromX: number, fromY: number) {
    const R = this.ar || this.target().r;
    const face = Math.atan2(fromX - this.ax, fromY - this.ay);
    return { x: Math.sin(face) * R * WEAK_SPOT.edgeRadius, y: Math.cos(face) * R * WEAK_SPOT.edgeRadius };
  }

  private shipImpact() {
    return this.edgePoint(this.shipX, this.shipY);
  }

  // Where a beam lands. On the weak spot each drone takes its own side of the spot (the drone
  // on the left the left side, and so on) so the beams never cross; the ship's goes in the middle.
  private beamTarget(i: number, fromX: number, fromY: number, weak: boolean) {
    if (!weak || !this.game.weakAligned) return this.edgePoint(fromX, fromY);
    const R = this.ar || this.target().r;
    const a = Math.atan2(this.shipX - this.ax, this.shipY - this.ay);
    const side = i === 0 ? 0 : Math.sign(fromX - this.shipX) || (i === 1 ? -1 : 1);
    const at = a + side * BEAM_SPREAD;
    return { x: Math.sin(at) * R * WEAK_SPOT.edgeRadius, y: Math.cos(at) * R * WEAK_SPOT.edgeRadius };
  }

  private weakSpotPoint(angle: number) {
    const R = this.ar || this.target().r;
    return { x: Math.sin(angle) * R * WEAK_SPOT.edgeRadius, y: Math.cos(angle) * R * WEAK_SPOT.edgeRadius };
  }

  // How far the ship's impact point is from the weak spot, as a fraction of the asteroid's radius.
  weakDistance = Infinity;
  // drones flying this frame (set with the lock check)
  private flyingDrones = 0;

  // `split`: a Prism Splitter crit, each bolt fanning out into three coloured ones
  shot(shooter: number, tap: boolean, damage: number, bolts: number, weak: boolean, split = false) {
    if (!this.shown) return;
    const m = this.muzzle(shooter);
    const n = Math.max(1, bolts);
    const centre = this.impactOffset(m.x, m.y, weak, n > 1 ? 0 : 0.6);
    // Multi-shot bolts sit in separate lanes across the line of fire: wide apart as they
    // leave the ship, closing to a tighter group at the target so they still share the
    // weak spot. Works for any number of bolts.
    const dx = this.ax + centre.x - m.x;
    const dy = this.ay + centre.y - m.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const startGap = MULTI_SHOT.startGap;
    const endGap = MULTI_SHOT.endGap / Math.sqrt(Math.max(1, n - 1));
    // Bolts leave from the real barrels when the sprite has one per bolt.
    const sprite = shooter === 0 ? this.ship : this.droneSprites[shooter - 1];
    const aim = shooter === 0 ? this.aim : this.wings[shooter - 1].aim;
    const barrels = sprite && sprite.barrels.length === n ? sprite.barrels : null;
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      // a shorter barrel's bolt starts further back along the gun
      const back = barrels && shooter === 0 ? this.ship?.setback[i] ?? 0 : 0;
      const bx = barrels ? barrels[i] * (shooter === 0 ? this.bankSquash : 1) : 0;
      const sx = barrels ? m.x + Math.cos(aim) * bx - Math.sin(aim) * back : m.x + px * k * startGap;
      const sy = barrels ? m.y + Math.sin(aim) * bx + Math.cos(aim) * back : m.y + py * k * startGap;
      const ox = centre.x + px * k * endGap;
      const oy = centre.y + py * k * endGap;
      if (!split) {
        this.bolts.push({ x: sx, y: sy, ox, oy, tx: 0, ty: 0, t: 0, dur: 0.16, tap, damage, weak, drone: shooter > 0 });
        continue;
      }
      PRISM.forEach((tint, j) => {
        const spread = (j - 1) * PRISM_SPREAD;
        this.bolts.push({
          x: sx, y: sy, ox: ox + px * spread, oy: oy + py * spread, tx: 0, ty: 0,
          t: 0, dur: 0.16, tap, damage, weak, drone: shooter > 0, tint, quiet: j !== 1,
        });
      });
    }
    if (shooter === 0) this.recoil = 1;
    else this.wings[shooter - 1].recoil = 1;
  }

  // Letting go of the Eon Laser: the beam stays visible through the short firing pause and
  // shrinks smoothly back to its passive thickness instead of blinking out.
  laserReleased() {
    // with nothing left to cut, the beam just finishes its linger
    if (!this.shown || !this.game.asteroid) return;
    for (const b of this.beams) {
      if (b.until < this.time) continue;
      b.burstUntil = this.time;
      b.until = Math.max(b.until, this.time + 0.35);
    }
  }

  // Eon Laser ticks: keep the beam drawn and roll the damage up into one number every quarter
  // second, sooner while a fire rate boost has the beam hitting more often.
  beam(shooter: number, damage: number, weak: boolean, tap = false) {
    if (!this.shown) return;
    const b = this.beams[shooter];
    if (b.until < this.time) b.from = this.time;
    // A tapped burst keeps the beam on a little longer and draws it extra thick.
    b.until = Math.max(b.until, this.time + (tap ? 0.22 : 0.12));
    if (tap) {
      b.burstUntil = this.time + 0.22;
      if (shooter === 0) this.recoil = 1;
    }
    b.acc += damage;
    b.weak = weak;
  }

  // ---- Ondra's shuttle in the distance
  // Now and then her cargo lander crosses the sky far behind the asteroid, small and a little
  // faded, leaning into its flight with its engines flickering. Every FLYBY.every[0] to [1]
  // seconds; never with reduced motion.
  private flyby: { x: number; y: number; dir: number; t: number } | null = null;
  private flybyIn = FLYBY.first;
  private shuttleArt: HTMLCanvasElement | null = null;
  private drawFlyby(dt: number) {
    if (this.reduceMotion) return;
    if (!this.flyby) {
      this.flybyIn -= dt;
      if (this.flybyIn > 0) return;
      this.flybyIn = FLYBY.every[0] + Math.random() * (FLYBY.every[1] - FLYBY.every[0]);
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.flyby = { x: dir > 0 ? -60 : this.w + 60, y: this.h * (0.14 + Math.random() * 0.2), dir, t: 0 };
    }
    const f = this.flyby;
    f.t += dt;
    f.x += f.dir * (this.w + 120) / FLYBY.seconds * dt;
    // a gentle drift up and down as it goes
    const y = f.y + Math.sin(f.t * 1.6) * 6;
    if (!this.shuttleArt) {
      const { c: art, g } = offscreen(SHUTTLE_SIZE.w * FLYBY.scale, SHUTTLE_SIZE.h * FLYBY.scale, this.dpr);
      g.scale(FLYBY.scale, FLYBY.scale);
      g.translate(SHUTTLE_SIZE.w / 2, SHUTTLE_SIZE.h / 2);
      g.lineCap = 'round';
      paintShuttle(g);
      this.shuttleArt = art;
    }
    const w = SHUTTLE_SIZE.w * FLYBY.scale, h = SHUTTLE_SIZE.h * FLYBY.scale;
    const c = this.c;
    c.save();
    c.translate(f.x, y);
    c.scale(f.dir, 1);
    // leaning into its flight, engines firing down and back
    c.rotate(0.14);
    c.globalAlpha = FLYBY.alpha;
    c.save();
    c.scale(FLYBY.scale, FLYBY.scale);
    paintShuttleFlames(c, 0.8, f.t);
    c.restore();
    c.drawImage(this.shuttleArt, -w / 2, -h / 2, w, h);
    c.scale(FLYBY.scale, FLYBY.scale);
    paintShuttleLights(c, true);
    c.restore();
    if (f.x < -80 || f.x > this.w + 80) this.flyby = null;
  }

  // ---- crystal comets
  // A small comet with an Eon Crystal for a head crosses the upper part of the field. It is
  // caught by tapping it (cometAt / catchComet); onCometGone fires when it leaves or is caught.
  private comet: { x: number; y: number; vx: number; vy: number; t: number; spin: number } | null = null;
  onCometGone: () => void = () => {};

  cometActive(): boolean {
    return !!this.comet;
  }

  spawnComet(seconds: number) {
    if (!this.shown || this.comet) return;
    const a = this.area();
    const fromLeft = Math.random() < 0.5;
    const y0 = a.top + 10 + Math.random() * (a.bottom - a.top) * 0.25;
    const y1 = y0 + 40 + Math.random() * (a.bottom - a.top) * 0.2;
    const x0 = fromLeft ? -30 : this.w + 30;
    const x1 = fromLeft ? this.w + 30 : -30;
    this.comet = { x: x0, y: y0, vx: (x1 - x0) / seconds, vy: (y1 - y0) / seconds, t: 0, spin: 0 };
  }

  // The comet's position if (x, y) is on it (a generous circle for fingers), else null.
  cometAt(x: number, y: number): { x: number; y: number } | null {
    const k = this.comet;
    if (!k || Math.hypot(x - k.x, y - k.y) > 46) return null;
    return { x: k.x, y: k.y };
  }

  // Shatters the comet: a flash, a ring of crystal shards and sparkles, then its crystals fly
  // to the counter.
  catchComet(crystals: number) {
    const k = this.comet;
    if (!k) return;
    this.comet = null;
    this.bursts.push({ x: k.x, y: k.y, life: 0.3, size: 40, color: '#8ef0ff' });
    for (let i = 0; i < 14; i++) this.chip(k.x, k.y, ['#8ef0ff', '#b36bff', '#ffffff'][i % 3], 260);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      this.puff({ x: k.x + Math.cos(ang) * 6, y: k.y + Math.sin(ang) * 6, r: 2.5, vr: 9, life: 0.5, max: 0.5, color: i % 2 ? '#fff3b0' : '#bfeaff' });
    }
    this.crystalDrop(crystals, k.x, k.y, k.y - 30);
    this.onCometGone();
  }

  private drawComet(dt: number) {
    const k = this.comet;
    if (!k) return;
    k.t += dt;
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.spin += dt * 3;
    const c = this.c;
    // the tail: a tapering ribbon of glow streaming back from the head, with a bright core
    const sp = Math.hypot(k.vx, k.vy) || 1;
    const ux = -k.vx / sp;
    const uy = -k.vy / sp;
    const LEN = 110;
    for (let i = 14; i >= 1; i--) {
      const f = i / 14;
      const r = 16 * (1 - f) + 3;
      c.globalAlpha = (1 - f) * 0.6;
      c.drawImage(this.glow(i % 2 ? '#b36bff' : '#5ae0ff'), k.x + ux * LEN * f - r, k.y + uy * LEN * f - r, r * 2, r * 2);
    }
    const core = c.createLinearGradient(k.x, k.y, k.x + ux * LEN * 0.7, k.y + uy * LEN * 0.7);
    core.addColorStop(0, 'rgba(255,255,255,0.9)');
    core.addColorStop(1, 'rgba(142,240,255,0)');
    c.globalAlpha = 1;
    c.strokeStyle = core;
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(k.x, k.y);
    c.lineTo(k.x + ux * LEN * 0.7, k.y + uy * LEN * 0.7);
    c.stroke();
    c.globalAlpha = 1;
    if (!this.reduceMotion && Math.random() < dt * 25) {
      this.puff({ x: k.x - k.vx * 0.05, y: k.y - k.vy * 0.05, r: 1.6, vr: 3, life: 0.45, max: 0.45, color: Math.random() < 0.5 ? '#bfeaff' : '#fff3b0' });
    }
    const pulse = 1 + Math.sin(k.t * 8) * 0.08;
    c.drawImage(this.glow('#8ef0ff'), k.x - 26 * pulse, k.y - 26 * pulse, 52 * pulse, 52 * pulse);
    this.stampCrystal(k.x, k.y, 13, this.reduceMotion ? 0 : k.spin, true);
    const gone = k.vx > 0 ? k.x > this.w + 40 : k.x < -40;
    if (gone) {
      this.comet = null;
      this.onCometGone();
    }
  }

  // Legendary asteroids burst out Eon Crystals that then fly into the crystal counter.
  // (x, y) defaults to the asteroid; a crystal comet passes its own position.
  crystalDrop(n: number, x = this.ax, y = this.ay, labelY = this.ay - this.ar * 0.2 + 44) {
    if (!this.shown) return;
    // a "+5" with a crystal icon just under the credits popup
    this.floaters.push({ x, y: labelY, vy: -70, text: '+' + money(n), life: 1.3, kind: 'crystal' });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 160 + Math.random() * 120;
      this.crystals.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, t: -i * 0.06, fly: 0, sx: 0, sy: 0, spin: (Math.random() - 0.5) * 6 });
    }
  }

  private drawCrystals(dt: number) {
    if (!this.crystals.length) return;
    const keep: FlyingCrystal[] = [];
    const target = this.crystalTarget();
    for (const k of this.crystals) {
      k.t += dt;
      if (k.t < 0) {
        keep.push(k);
        continue;
      }
      let rot = k.t * k.spin;
      if (k.t < 0.45) {
        // burst outwards, slowing down
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        k.vx *= 0.9;
        k.vy *= 0.9;
        k.sx = k.x;
        k.sy = k.y;
      } else {
        // then sweep up into the counter
        k.fly = Math.min(1, k.fly + dt / 0.55);
        const e = k.fly * k.fly * (3 - 2 * k.fly);
        const arc = Math.sin(e * Math.PI) * 60;
        k.x = k.sx + (target.x - k.sx) * e - arc * 0.3;
        k.y = k.sy + (target.y - k.sy) * e - arc;
        rot *= 1 - e;
      }
      const size = 13 * (k.fly > 0 ? 1 - k.fly * 0.4 : 1);
      this.stampCrystal(k.x, k.y, size, rot, true);
      if (Math.random() < dt * 12) this.puff({ x: k.x, y: k.y, r: 1.5, vr: 4, life: 0.35, max: 0.35, color: '#bfeaff' });
      if (k.fly >= 1) this.onCrystalLanded();
      else keep.push(k);
    }
    this.crystals = keep;
  }

  // The giant ran out the timer: it pulls away upwards and fades instead of vanishing.
  // Floating text over the asteroid when a named perk does something (Time Spark, Surge Max).
  cue(text: string) {
    if (!this.shown) return;
    this.floaters.push({ x: this.ax, y: this.ay - this.ar * 0.9, vy: -60, text, life: 1.3, kind: 'cue' });
  }

  escaped() {
    if (this.shown && this.sprite) this.fleeing = { sprite: this.sprite, x: this.ax, y: this.ay, t: 0 };
    this.sprite = null;
    this.spriteKey = '';
  }

  private drawFleeing(dt: number) {
    const f = this.fleeing;
    if (!f) return;
    f.t += dt;
    const k = f.t / BALANCE.bossEscapeSeconds;
    if (k >= 1) {
      this.fleeing = null;
      this.drop(f.sprite);
      return;
    }
    const c = this.c;
    const sp = f.sprite;
    // a slow start, then it speeds away; reduced motion only fades it
    const move = this.reduceMotion ? 0 : k * k;
    c.save();
    c.globalAlpha = 1 - k * k;
    c.translate(f.x, f.y - move * (f.y + sp.size));
    c.rotate(this.reduceMotion ? 0 : Math.sin(this.time * 0.4) * 0.12 + move * 0.5);
    const size = sp.size * (1 - move * 0.35);
    c.drawImage(sp.canvas, -size / 2, -size / 2, size, size);
    c.restore();
  }

  broke(reward: number, boss: boolean, type: number) {
    if (!this.shown) {
      const old = this.sprite;
      this.sprite = null;
      this.spriteKey = '';
      this.drop(old);
      return;
    }
    const t = { x: this.ax, y: this.ay, r: this.ar / (boss ? BOSS_SCALE : 1) };
    const pal = this.chipPal ?? ASTEROID_PALETTES[type % ASTEROID_PALETTES.length];
    if (this.sprite) {
      const oldShards = this.shardSprite;
      this.shardSprite = this.sprite;
      this.drop(oldShards);
      // a ring of chunks round a middle one, each flying straight out from where it sat
      const n = boss ? 8 : 6;
      const R0 = this.sprite.radius;
      const off = Math.random() * Math.PI * 2;
      for (let i = 0; i <= n; i++) {
        const middle = i === n;
        const a = off + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
        const d = middle ? 0 : R0 * (0.5 + Math.random() * 0.08);
        const r = R0 * (middle ? 0.34 : boss ? 0.3 : 0.36) * (0.9 + Math.random() * 0.2);
        const sp = middle ? 40 : (boss ? 220 : 160) * (0.7 + Math.random() * 0.6);
        const cx = Math.cos(a) * d, cy = Math.sin(a) * d;
        // each of the rock's crystals goes with the outer piece nearest it, in the same place it grew
        const prisms: Shard['prisms'] = [];
        if (!middle) {
          for (const cr of this.sprite.crystals) {
            const gap = Math.abs(Math.atan2(Math.sin(cr.a - a), Math.cos(cr.a - a)));
            if (gap <= Math.PI / n) prisms.push(cr);
          }
        }
        const shard: Shard = { cx, cy, pts: chunkOutline(r), prisms, x: t.x + cx, y: t.y + cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, rot: 0, vr: (Math.random() - 0.5) * 6, life: 0.9 };
        this.bakeShard(shard, r);
        this.shards.push(shard);
      }
    }
    for (let i = 0; i < (boss ? 40 : 18); i++) this.chip(t.x, t.y, [pal.base, pal.light, pal.dark][i % 3], boss ? 320 : 230);
    for (let i = 0; i < (boss ? 10 : 6); i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * t.r * 0.6;
      this.puff({ x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d, r: t.r * 0.2, vr: t.r * (0.6 + Math.random()), life: 0.7, max: 0.7, color: pal.light });
    }
    this.bursts.push({ x: t.x, y: t.y, life: 0.25, size: t.r * (boss ? 1.4 : 0.9), color: '#fff6c9' });
    this.floaters.push({ x: t.x, y: t.y - t.r * 0.2, vy: -70, text: '+' + money(reward), life: 1.3, kind: boss ? 'boss' : 'cash' });
    if (this.opts.shake) this.shake = boss ? 16 : 7;
    this.beams.forEach((b, i) => {
      if (b.until < this.time) return;
      b.until = Math.max(b.until, this.time + BEAM_LINGER);
      // the last of its damage shows now, since the beam may be gone before its next number is due
      if (b.acc <= 0) return;
      const m = this.muzzle(i);
      const at = b.on ? { x: b.ox, y: b.oy } : this.beamTarget(i, m.x, m.y, b.weak);
      this.beamNumber(i, this.ax + at.x, this.ay + at.y);
    });
    this.sprite = null;
    this.spriteKey = '';
  }

  // A new asteroid: beams and bolts still on screen were meant for the last one, so beams switch
  // off and bolts carry on to where it was. The fleet opens fire on this one once it's close enough.
  spawned() {
    this.swayPhase = Math.random() * 10;
    this.beamsOff();
    for (const b of this.bolts) {
      // one fired this very frame hasn't been given its target yet
      if (b.t <= 0) Object.assign(b, { tx: this.ax + b.ox, ty: this.ay + b.oy });
      b.spent = true;
    }
    this.hitFlash = this.wobble = 0;
    this.tallies.ship = this.tallies.drone = null;
  }

  // Duels always use the counters, since loose numbers would pile up on the enemy's hull.
  private clean() {
    return this.opts.clean || !!this.duel;
  }

  private tally(drone: boolean, damage: number) {
    const key = drone ? 'drone' : 'ship';
    const t = this.tallies[key] ?? (this.tallies[key] = { text: '', n: 0, pop: 0, fade: 1 });
    t.text = fmt(damage);
    t.n++;
    t.pop = 0;
  }

  // The Clean counters sit in the middle of the rock, the ship's line above the drones'.
  private drawTallies(dt: number) {
    // a counter goes as soon as the settings stop showing it
    if (!this.clean() || !this.showNumber(false)) this.tallies.ship = null;
    if (!this.clean() || !this.showNumber(true)) this.tallies.drone = null;
    const lines = (['ship', 'drone'] as const).filter((k) => this.tallies[k]);
    if (!lines.length) return;
    const c = this.c;
    const foe = this.duel?.units[this.duel.focus];
    const live = !!this.game.asteroid || !!foe;
    // each line's two sprites (the number and its count), looked up once a frame
    const build = (k: 'ship' | 'drone') => {
      const num = this.numberSprite(this.tallies[k]!.text, k, false);
      const cnt = this.numberSprite('×' + this.tallies[k]!.n, k, false);
      return { num, cnt, cw: cnt.w * TALLY.countScale, ch: cnt.h * TALLY.countScale };
    };
    const built = { ship: this.tallies.ship ? build('ship') : null, drone: this.tallies.drone ? build('drone') : null };
    const parts = (k: 'ship' | 'drone') => built[k]!;
    let stack = TALLY.gap * (lines.length - 1);
    for (const k of lines) stack += parts(k).num.h;
    // In a duel the counters sit in the open space under the nose of the enemy being hit and its
    // shield, kept above the player's own flagship. Where that space is too short for them they
    // go to the sides, each under one of the enemy's drones.
    let sides: { x: number; y: number } | null = null;
    if (foe) {
      const nose = foe.ship ?? foe.drone;
      const f = nose && this.fit(nose);
      const at = this.ay - (foe.bob ?? 0);
      const under = at + (f ? (f.up - f.cy) * FX.shield.room + FX.shield.pad * this.shipScale() : foe.r);
      const roof = this.shipY - this.shipReach() - TALLY.clear;
      if (under + TALLY.near + stack > roof) sides = { x: Math.min(this.w * 0.29, 130) + TALLY.out, y: this.duel!.drones + parts(lines[0]).num.h * 0.5 + TALLY.near };
      this.tallyAt = { x: this.ax, y: Math.min(under + TALLY.near + stack / 2, (under + roof) / 2) };
    } else if (live) this.tallyAt = { x: this.ax, y: this.ay - this.ar * TALLY.lift };
    // the block of lines is centred a little above the rock's middle, clear of the hits along its near edge
    let y = this.tallyAt.y - stack / 2;
    for (const k of lines) {
      const t = this.tallies[k]!;
      t.pop += dt;
      if (!live) t.fade -= dt * 2.5;
      if (t.fade <= 0) {
        this.tallies[k] = null;
        continue;
      }
      const grow = t.pop < TALLY.pop ? 1 + TALLY.grow * Math.sin((t.pop / TALLY.pop) * Math.PI) : 1;
      const q = parts(k);
      const cnt = q.cnt;
      // at the sides, small enough to stand between the screen's edge and the player's shield
      let fit = 1;
      let room = 0;
      if (sides) {
        const o = this.dome();
        const up = o ? Math.min(1, Math.abs(o.y - sides.y) / o.up) : 1;
        const edge = o ? o.rx * Math.sqrt(1 - up * up) + TALLY.clear : 0;
        room = o ? (k === 'ship' ? o.x - edge : this.w - o.x - edge) - TALLY.clear : this.w / 2;
        fit = Math.max(TALLY.tight, Math.min(1, room / (q.num.w + q.cw)));
      }
      const num = { img: q.num.img, w: q.num.w * fit, h: q.num.h * fit };
      const cw = q.cw * fit;
      const ch = q.ch * fit;
      const w = num.w + cw;
      // the pair is centred on the rock; the number grows about its own centre on each hit
      const off = sides ? Math.max(0, Math.min(room - w, this.w / 2 - sides.x - w / 2 - TALLY.clear)) : 0;
      const left = !sides ? this.tallyAt.x - w / 2 : k === 'ship' ? TALLY.clear + off : this.w - TALLY.clear - off - w;
      const mid = sides ? sides.y : y + num.h / 2;
      c.globalAlpha = Math.max(0, Math.min(1, t.fade));
      c.drawImage(num.img, left + (num.w - num.w * grow) / 2, mid - (num.h * grow) / 2, num.w * grow, num.h * grow);
      c.drawImage(cnt.img, left + num.w, mid - ch / 2 + num.h * 0.08, cw, ch);
      y += num.h + TALLY.gap;
    }
    c.globalAlpha = 1;
  }

  // Reduced effects and Eco mode both drop about two of every three chips and dust puffs; the
  // lag sweeper drops some too at its higher load levels (LOAD.skipFx).
  private lessFx() {
    const skip = Math.max(this.opts.effects === 'reduced' || this.eco ? 0.65 : 0, LOAD.skipFx[this.load]);
    return skip > 0 && Math.random() < skip;
  }
  private puff(p: (typeof this.puffs)[number]) {
    if (!this.lessFx()) this.puffs.push(p);
  }

  private chip(x: number, y: number, color: string, speed: number) {
    if (this.lessFx()) return;
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.3 + Math.random() * 0.7);
    this.chips.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, life: 0.8, max: 0.8, color, size: 3 + Math.random() * 5 });
  }

  // ---- frame
  draw(dt: number) {
    this.time += dt;
    const inset = this.sideOpen ? this.sideWidth : 0;
    // the menu's room is taken the moment it opens; the ship flies there at its own pace and
    // the asteroid is pushed clear within about a tenth of a second
    if (this.inset !== inset) {
      this.inset = inset;
      this.clampShip();
    }
    if (this.sliding > 0) {
      this.sliding -= dt;
      this.areaNow = null;
    }
    this.areaAge += dt;
    if (this.areaAge > 0.5) {
      this.areaAge = 0;
      this.areaNow = null;
    }
    const c = this.c;
    if (this.cloudAnim || this.duel?.sky) c.clearRect(0, 0, this.w, this.h);
    c.save();
    let sx = 0;
    let sy = 0;
    this.offX = this.offY = 0;
    if (this.shake > 0) {
      // reduced motion keeps only a tenth of the shake
      const k = this.reduceMotion ? 0.1 : 1;
      sx = (Math.random() - 0.5) * this.shake * k;
      sy = (Math.random() - 0.5) * this.shake * k;
      c.translate(sx, sy);
      this.offX = sx;
      this.offY = sy;
      this.shake = Math.max(0, this.shake - dt * 45);
    }
    // a raid under a modifier is fought beneath that modifier's own sky
    if (this.duel?.sky) this.duel.sky.draw(c, this.w, this.h, dt, this.reduceMotion, this.eco || this.load > 1);
    else {
      this.drawSpace(dt);
      this.drawTwinkles();
    }
    if (this.duel) {
      // a duel: the other fleet flies where the asteroid would be
      this.drawFoes(dt);
      this.drawBolts(dt);
      this.drawFoeShots(dt);
      this.drawOverdriveGlow(dt);
      this.drawShip(dt);
      this.drawStorm(dt);
      this.drawRocks(dt);
      this.drawPuffs(dt);
      this.drawChips(dt);
      this.drawBursts(dt);
      this.drawDuelFx(dt);
      this.drawDuelBars(dt);
      c.restore();
      this.drawTallies(dt);
      this.drawFloaters(dt);
      return;
    }
    this.placeAsteroid();
    this.drawFleeing(dt);
    this.drawSparks(dt, false);
    this.drawAsteroid(dt);
    this.drawSparks(0, true);
    this.drawShards(dt);
    this.drawBolts(dt);
    this.drawShip(dt);
    this.drawSteerPath(dt);
    this.drawPuffs(dt);
    this.drawChips(dt);
    this.drawBursts(dt);
    this.drawComet(dt);
    c.restore();
    this.drawCrystals(dt);
    // numbers go on top of everything so the flying crystals never hide them
    this.drawTallies(dt);
    this.drawFloaters(dt);
  }

  // ---- duels (raids)
  // The other fleet takes the asteroid's place at the top of the field, noses down, and the
  // player's fleet flies and fires exactly as it does in play: its shots go to whichever enemy
  // is focused. duel.ts runs the fight and tells this what to show.
  private duel: {
    sky: RaidSky | null;
    units: FoeUnit[]; focus: number; t: number; floor: number; intro: number; foe: DuelFoe; size: number; fitted: boolean;
    storm: { left: number; due: number; gun: number; shots: StormShot[]; flashes: { x: number; y: number; t: number }[] };
    mine: number[]; mineDead: boolean[]; mineFlash: number[]; trail: Record<'mine' | 'foe', ({ at: number; seen: number; wait: number } | undefined)[]>; shots: FoeShot[]; lead: number; drones: number; blasts: GunBlast[]; kick: number[]; volley: number; rocks: FallingRock[]; od: boolean; odK: number;
    guard: Bubble; foeShield: Bubble; warn: boolean; warnT: number; warnFor: number; warnK: number; fired: number; mendMine: number[]; mendFoe: number[];
  } | null = null;

  dueling(): boolean {
    return !!this.duel;
  }

  // Both fleets fly in over `intro` seconds: the enemy from the top, the player's from below.
  // `size` scales the flagship (a dreadnought is drawn bigger).
  // `cond` is the modifier whose sky the fight is under, if any.
  duelBegin(foe: DuelFoe, intro: number, size = 1, cond = '') {
    // the percent's font is fetched while the fleets fly in
    void document.fonts?.load(`${HP_TEXT.weight} 10px ${HP_TEXT.face}`);
    this.clearFx();
    this.duel?.sky?.free();
    this.duel = null;
    this.duelFit = 1;
    const units = this.foeUnits(foe, size);
    this.duel = { sky: cond ? raidSky(cond) : null, units, focus: 0, t: 0, floor: 0, intro, foe, size, fitted: false, mine: [1, 1, 1], mineDead: [false, false, false], mineFlash: [0, 0, 0], trail: { mine: [], foe: [] }, shots: [], lead: 999, drones: 0, blasts: [], kick: [0, 0, 0, 0], volley: 0, rocks: [], storm: { left: 0, due: 0, gun: 0, shots: [], flashes: [] }, od: false, odK: 0, guard: bubble(), foeShield: bubble(), warn: false, warnT: 0, warnFor: 0, warnK: 0, fired: 0, mendMine: [0, 0, 0], mendFoe: [0, 0, 0] };
    this.aimX = this.w / 2;
    this.aimY = this.homeY();
    if (!this.reduceMotion) {
      this.shipX = this.w / 2;
      this.shipY = this.h + 160;
      for (const wg of this.wings) wg.x = -1;
    }
  }

  private freeUnit(u: FoeUnit) {
    freeCanvas(u.ship?.canvas ?? u.drone?.canvas);
    freeCanvas(u.dread?.bare);
    freeCanvas(u.dread?.gun);
  }

  // The enemy fleet's art at the fight's present size.
  private foeUnits(foe: DuelFoe, size: number): FoeUnit[] {
    const scale = this.shipScale();
    const dread = foe.skin === DREAD.skin ? makeDreadnought(scale * size, this.dpr) : undefined;
    const units: FoeUnit[] = [{ ship: dread ?? makeShip(foe.skin, foe.pilot, scale * size, this.dpr), dread, drone: null, x: 0, y: 0, r: 26 * scale * size, hp: 1, dead: false, recoil: 0, flash: 0 }];
    for (let i = 0; i < Math.min(2, foe.drones); i++) {
      units.push({ ship: null, drone: makeDrone(foe.drone, scale, this.dpr, i === 0), x: 0, y: 0, r: 17 * scale, hp: 1, dead: false, recoil: 0, flash: 0 });
    }
    return units;
  }

  // Once the fight's own bars are on screen: if the field between them is too short for both
  // fleets even at their closest, both are redrawn smaller, down to DUEL_FIT_MIN.
  private fitDuel() {
    const d = this.duel!;
    d.fitted = true;
    // measured afresh: the fight's bars have only just replaced the mining screen's
    this.areaNow = null;
    const a = this.area();
    const scale = this.shipScale();
    const need = (d.units[0].ship?.h ?? 0) * 0.45 + (DUEL_LEAD_MIN + DUEL_GAP_MIN + 70) * scale + this.shipReach();
    const fit = Math.max(DUEL_FIT_MIN, Math.min(1, (a.bottom - a.top) / need));
    if (fit > 0.98) return;
    this.duelFit = fit;
    for (const u of d.units) this.freeUnit(u);
    const fresh = this.foeUnits(d.foe, d.size);
    d.units.forEach((u, i) => Object.assign(u, { ship: fresh[i].ship, drone: fresh[i].drone, r: fresh[i].r }));
    this.refreshSprites();
    this.aimY = this.homeY();
  }

  duelEnd() {
    if (!this.duel) return;
    for (const u of this.duel.units) this.freeUnit(u);
    this.duel.sky?.free();
    this.duel = null;
    this.duelFit = 1;
    this.clearFx();
    this.recentre();
  }

  // Health left, as fractions: the enemy's units, then the player's ship and two drones.
  duelHealth(foe: number[], mine: number[]) {
    if (!this.duel) return;
    this.duel.units.forEach((u, i) => { u.hp = foe[i] ?? 0; });
    this.duel.mine = mine;
  }

  // The player's shield bubbles round the fleet for `secs` seconds.
  duelGuard(on: boolean, secs = 0) {
    if (this.duel) this.setBubble(this.duel.guard, on, secs);
  }

  // The enemy flagship charges a barrage for `secs` seconds; `fired` when the warning ends
  // with the volley.
  duelWarn(on: boolean, secs = 0, fired = false) {
    const d = this.duel;
    if (!d) return;
    if (on && !d.warn) {
      d.warnT = 0;
      d.warnFor = secs;
    }
    if (!on && d.warn && fired) {
      d.fired = FX.warn.flash;
      d.warnK = 0;
    }
    d.warn = on;
  }

  // The enemy's shield bubbles each of its units for `secs` seconds.
  duelFoeShield(on: boolean, secs = 0) {
    if (this.duel) this.setBubble(this.duel.foeShield, on, secs);
  }

  private setBubble(b: Bubble, on: boolean, secs: number) {
    if (on === b.on) {
      if (on && secs) b.left = secs;
      return;
    }
    b.on = on;
    if (on) {
      b.t = 0;
      b.left = secs || 99;
    } else b.gone = 0;
  }

  // A repaired unit draws in a green ring, flashes, and gives off rising plus signs.
  duelMend(side: 'mine' | 'foe', i: number) {
    if (this.duel) (side === 'mine' ? this.duel.mendMine : this.duel.mendFoe)[i] = FX.mend.secs;
  }

  // A shell drawn once for its size and colour: its glass (clear in the middle, tinted towards
  // the edge, with a honeycomb that fades inward) under its rim (a soft halo, the line itself
  // and a thin white edge inside it). It is drawn about the seam's centre, `m` wider all round.
  private shellArts = new Map<string, { img: HTMLCanvasElement; m: number }>();
  private clearShells() {
    for (const a of this.shellArts.values()) freeCanvas(a.img);
    this.shellArts.clear();
  }
  private shellArt(o: Shell, color: string) {
    // a shell cut short on a short field changes height as its ship bobs: whole pixels keep the set small
    const up = Math.round(o.up);
    const key = `${color} ${o.rx.toFixed(1)} ${up} ${o.down.toFixed(1)}`;
    const hit = this.shellArts.get(key);
    if (hit) return hit;
    if (this.shellArts.size > 40) this.clearShells();
    const m = 6;
    const make = () => {
      const img = document.createElement('canvas');
      img.width = Math.ceil((o.rx + m) * 2 * this.dpr);
      img.height = Math.ceil((up + o.down + m * 2) * this.dpr);
      const g = img.getContext('2d')!;
      g.scale(this.dpr, this.dpr);
      g.translate(o.rx + m, up + m);
      return { img, g };
    };
    const egg = (g: CanvasRenderingContext2D, add: number) => {
      g.beginPath();
      g.ellipse(0, 0, o.rx + add, up + add, 0, Math.PI, Math.PI * 2);
      g.ellipse(0, 0, o.rx + add, o.down + add, 0, 0, Math.PI);
      g.closePath();
    };
    // fills the shell with a gradient that runs from its middle (0) to its edge (1)
    const wash = (g: CanvasRenderingContext2D, stops: [number, string][]) => {
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, o.rx);
      for (const [at, col] of stops) grad.addColorStop(at, col);
      g.fillStyle = grad;
      // one half at a time, each kept to its own side of the seam
      for (const [ry, y] of [[up, -o.rx - 1], [o.down, 0]]) {
        g.save();
        g.scale(1, ry / o.rx);
        g.beginPath();
        g.rect(-o.rx - 1, y, o.rx * 2 + 2, o.rx + 1);
        g.clip();
        g.fillRect(-o.rx - 1, y, o.rx * 2 + 2, o.rx + 1);
        g.restore();
      }
    };
    const { img, g } = make();
    g.save();
    egg(g, 0);
    g.clip();
    g.strokeStyle = rgba(color, 0.7);
    g.lineWidth = 1.1;
    const a = FX.shield.cell * this.shipScale();
    const w = a * Math.sqrt(3);
    for (let row = Math.floor(-up / (a * 1.5)) - 1; row * a * 1.5 < o.down + a; row++) {
      for (let col = -Math.ceil(o.rx / w) - 1; col <= Math.ceil(o.rx / w) + 1; col++) {
        const x = col * w + (row % 2 ? w / 2 : 0);
        const y = row * a * 1.5;
        g.beginPath();
        for (let q = 0; q < 6; q++) {
          const an = (Math.PI / 3) * q + Math.PI / 6;
          if (q) g.lineTo(x + Math.cos(an) * a, y + Math.sin(an) * a);
          else g.moveTo(x + Math.cos(an) * a, y + Math.sin(an) * a);
        }
        g.closePath();
        g.stroke();
      }
    }
    g.globalCompositeOperation = 'destination-in';
    wash(g, [[0, 'rgba(0,0,0,0.04)'], [0.2, 'rgba(0,0,0,0.04)'], [0.7, 'rgba(0,0,0,0.4)'], [1, 'rgba(0,0,0,1)']]);
    g.globalCompositeOperation = 'source-over';
    wash(g, [[0, rgba(color, 0)], [0.4, rgba(color, 0)], [0.85, rgba(color, 0.16)], [1, rgba(color, 0.42)]]);
    g.restore();
    for (const [wd, col, add] of [[7, rgba(color, 0.3), 0], [3, color, 0], [1.2, 'rgba(255,255,255,0.85)', -2.5]] as [number, string, number][]) {
      g.lineWidth = wd;
      g.strokeStyle = col;
      egg(g, add);
      g.stroke();
    }
    const art = { img, m };
    this.shellArts.set(key, art);
    return art;
  }

  // The highlight on a shell's glass, drawn once: an arc and a dot at the top left of a ball.
  private glossImg: HTMLCanvasElement | null = null;
  private gloss() {
    if (this.glossImg) return this.glossImg;
    const S = 120;
    const img = document.createElement('canvas');
    img.width = img.height = S;
    const h = img.getContext('2d')!;
    h.translate(S / 2, S / 2);
    const R = S / 2;
    h.lineCap = 'round';
    h.strokeStyle = 'rgba(255,255,255,0.5)';
    h.lineWidth = 4.5;
    h.beginPath();
    h.arc(0, 0, R * 0.78, -2.55, -1.75);
    h.stroke();
    h.fillStyle = 'rgba(255,255,255,0.55)';
    h.beginPath();
    h.arc(Math.cos(-1.45) * R * 0.78, Math.sin(-1.45) * R * 0.78, 2.4, 0, Math.PI * 2);
    h.fill();
    return (this.glossImg = img);
  }

  // A sprite's outline, measured once: the first and last painted pixel of every other row, as
  // x, y pairs from the point the sprite is drawn about.
  private outlines = new WeakMap<HTMLCanvasElement, number[]>();
  private outline(sp: ShipSprite | DroneSprite) {
    const hit = this.outlines.get(sp.canvas);
    if (hit) return hit;
    const cv = sp.canvas;
    const k = sp.w / cv.width;
    // a ship is drawn about a point 55% down its sprite, a drone about its middle
    const seat = 'engines' in sp ? 0.55 : 0.5;
    const ox = cv.width / 2;
    const oy = cv.height * seat;
    let edge: number[] = [];
    try {
      const px = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
      for (let y = 0; y < cv.height; y += 2) {
        let x0 = 0;
        let x1 = cv.width - 1;
        while (x0 < cv.width && px[(y * cv.width + x0) * 4 + 3] < 90) x0++;
        if (x0 >= cv.width) continue;
        while (px[(y * cv.width + x1) * 4 + 3] < 90) x1--;
        edge.push((x0 - ox) * k, (y - oy) * k, (x1 - ox) * k, (y - oy) * k);
      }
    } catch {
      edge = [];
    }
    // a sprite that can't be read stands in as its whole box
    if (!edge.length) edge = [-ox * k, -oy * k, ox * k, -oy * k, -ox * k, (cv.height - oy) * k, ox * k, (cv.height - oy) * k];
    this.outlines.set(cv, edge);
    return edge;
  }

  // The smallest oval that holds a set of points (x, y pairs): its centre and half sizes. It is
  // tried wider, slimmer, higher and lower, and the one with the least area kept.
  private ovalFit(pts: number[]) {
    let l = Infinity;
    let r = -Infinity;
    let t = Infinity;
    let b = -Infinity;
    for (let q = 0; q < pts.length; q += 2) {
      l = Math.min(l, pts[q]);
      r = Math.max(r, pts[q]);
      t = Math.min(t, pts[q + 1]);
      b = Math.max(b, pts[q + 1]);
    }
    const mx = (l + r) / 2;
    const hw = Math.max(1, (r - l) / 2);
    const hh = Math.max(1, (b - t) / 2);
    let out = { cx: mx, cy: (t + b) / 2, rx: hw * 1.42, ry: hh * 1.42 };
    let best = Infinity;
    for (let wide = 0.7; wide <= 1.61; wide += 0.05) {
      for (let lift = -0.25; lift <= 0.251; lift += 0.05) {
        const my = (t + b) / 2 + lift * hh;
        let far = 0;
        for (let q = 0; q < pts.length; q += 2) far = Math.max(far, ((pts[q] - mx) / (hw * wide)) ** 2 + ((pts[q + 1] - my) / hh) ** 2);
        if (hw * wide * hh * far >= best) continue;
        best = hw * wide * hh * far;
        const grow = Math.sqrt(far);
        out = { cx: mx, cy: my, rx: hw * wide * grow, ry: hh * grow };
      }
    }
    return out;
  }

  // The bubble round one sprite, worked out once per sprite: the smallest oval that holds it, made
  // rounder where that is much longer one way than the other.
  private fits = new WeakMap<HTMLCanvasElement, { cx: number; cy: number; rx: number; up: number; down: number }>();
  private bubbleFit(pts: number[]) {
    const o = this.ovalFit(pts);
    const rx = Math.max(o.rx, o.ry * FX.shield.round);
    const ry = Math.max(o.ry, o.rx * FX.shield.round);
    return { cx: o.cx, cy: o.cy, rx, up: ry, down: ry };
  }
  private fit(sp: ShipSprite | DroneSprite) {
    let hit = this.fits.get(sp.canvas);
    if (!hit) this.fits.set(sp.canvas, (hit = this.bubbleFit(this.outline(sp))));
    return hit;
  }

  // The shell `pad` clear of a unit's hull (after making it `room` times bigger), for a unit drawn at (x, y) turned by `rot`.
  private shell(x: number, y: number, rot: number, sp: ShipSprite | DroneSprite | null, fallback: number, room = 1): Shell {
    if (!sp) return { x, y, rx: fallback, up: fallback, down: fallback, rot };
    const f = this.fit(sp);
    const pad = FX.shield.pad * this.shipScale();
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return { x: x + f.cx * cos - f.cy * sin, y: y + f.cx * sin + f.cy * cos, rx: f.rx * room + pad, up: f.up * room + pad, down: f.down * room + pad, rot };
  }
  private mineShell(i: number): Shell | null {
    const u = this.mineUnit(i);
    return u && this.shell(u.x, u.y, u.rot, u.sp, (i ? 30 : 50) * this.shipScale());
  }
  // One of the player's units as its shell sees it: where it rests (not where it has bobbed
  // to), turned in steps so a shell keeps its shape while the unit tracks a swaying target.
  private mineUnit(i: number) {
    if (this.duel!.mineDead[i] || !this.minePoint(i)) return null;
    const step = (a: number) => Math.round(a * 8) / 8;
    const wg = this.wings[i - 1];
    return i ? { x: wg.x, y: wg.y, rot: step(wg.aim), sp: this.droneSprites[i - 1] } : { x: this.shipX, y: this.shipY, rot: step(this.aim), sp: this.ship };
  }

  // The player's shield: one oval round every unit still flying and its health bar, worked out
  // once for the way they stand, `pad` clear of them all.
  private domes = new Map<string, { cx: number; cy: number; rx: number; ry: number }>();
  private dome(): Shell | null {
    const units = [0, 1, 2].map((i) => this.mineUnit(i)).filter((u): u is NonNullable<typeof u> => !!u && !!u.sp);
    if (!units.length) return null;
    const first = units[0];
    const half = (v: number) => Math.round(v * 2) / 2;
    const at = units.map((u) => ({ x: half(u.x - first.x), y: half(u.y - first.y), rot: u.rot, sp: u.sp! }));
    const key = at.map((u) => `${u.x} ${u.y} ${u.rot} ${u.sp.w.toFixed(1)}`).join() + ('engines' in first.sp! ? 's' : 'd');
    let f = this.domes.get(key);
    if (!f) {
      const pts: number[] = [];
      for (const u of at) {
        const edge = this.outline(u.sp);
        const cos = Math.cos(u.rot);
        const sin = Math.sin(u.rot);
        for (let q = 0; q < edge.length; q += 2) pts.push(u.x + edge[q] * cos - edge[q + 1] * sin, u.y + edge[q] * sin + edge[q + 1] * cos);
        // the unit's health bar, to its outer edge
        const bar = 'engines' in u.sp ? MY_BARS.ship : MY_BARS.drone;
        const top = u.y + bar.under * this.shipScale() - HP_BAR.rim;
        const half = (bar.w * this.shipScale()) / 2 + HP_BAR.rim - HP_BAR.h / 2;
        for (const side of [-1, 1]) pts.push(u.x + side * half, top, u.x + side * half, top + HP_BAR.h + HP_BAR.rim * 2);
      }
      if (this.domes.size > 24) this.domes.clear();
      this.domes.set(key, (f = this.ovalFit(pts)));
    }
    const pad = FX.shield.pad * this.shipScale();
    return { x: first.x + f.cx, y: first.y + f.cy, rx: f.rx + pad, up: f.ry + pad, down: f.ry + pad, rot: 0 };
  }
  // The circle about a shell's middle that covers it.
  private round(o: Shell) {
    const off = (o.down - o.up) / 2;
    return { x: o.x - off * Math.sin(o.rot), y: o.y + off * Math.cos(o.rot), r: Math.max(o.rx, (o.up + o.down) / 2) };
  }

  // A shield's shells. Each pops up with a ring thrown outward, a glint runs round its rim, it
  // pulses before it ends, and bursts outward as it drops.
  private drawShield(all: (Shell | null)[], color: string, b: Bubble) {
    const f = FX.shield;
    let size = 1;
    let alpha = 1;
    let pop = -1;
    if (b.on) {
      const k = Math.min(1, b.t / f.rise);
      // overshoots a little, then settles
      size = 0.55 + 0.45 * (1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2));
      alpha = k;
      if (k < 1) pop = k;
      else if (!this.reduceMotion) {
        // a slow shimmer while it holds, and a quicker pulse to say it is about to drop
        alpha = 0.94 + 0.06 * Math.sin(this.time * 3.1);
        if (b.left < f.blink) alpha *= 0.72 + 0.28 * Math.cos((f.blink - b.left) * 14);
      }
    } else if (b.gone < f.drop) {
      const k = b.gone / f.drop;
      size = 1 + 0.3 * k;
      alpha = 1 - k;
    } else return;
    if (this.reduceMotion) size = 1;
    alpha = Math.max(0, Math.min(1, alpha));
    const c = this.c;
    const gloss = this.gloss();
    for (const o of all) {
      if (!o) continue;
      const art = this.shellArt(o, color);
      const m = this.round(o);
      const gh = (o.up + o.down) / 2;
      const lay = (scale: number, a: number) => {
        c.globalAlpha = a;
        c.save();
        c.translate(m.x, m.y);
        c.scale(scale, scale);
        // the highlight stays at the top left whichever way the unit faces
        c.drawImage(gloss, -o.rx, -gh, o.rx * 2, gh * 2);
        c.translate(o.x - m.x, o.y - m.y);
        c.rotate(o.rot);
        c.drawImage(art.img, -o.rx - art.m, -Math.round(o.up) - art.m, art.img.width / this.dpr, art.img.height / this.dpr);
        c.restore();
      };
      lay(size, alpha);
      if (this.reduceMotion) continue;
      // the ring thrown out as it pops up: a fainter copy, growing
      if (pop >= 0) lay(1 + 0.3 * pop, (1 - pop) * 0.45);
      else if (b.on) {
        const cos = Math.cos(o.rot);
        const sin = Math.sin(o.rot);
        const from = this.time * f.sweep + o.x * 0.05;
        c.lineCap = 'round';
        c.globalAlpha = alpha * 0.65;
        c.lineWidth = 3;
        c.strokeStyle = '#ffffff';
        c.beginPath();
        for (let q = 0; q <= 8; q++) {
          const an = from + (q * f.glint) / 8;
          const lx = o.rx * Math.cos(an);
          const ly = (Math.sin(an) < 0 ? o.up : o.down) * Math.sin(an);
          if (q) c.lineTo(o.x + lx * cos - ly * sin, o.y + lx * sin + ly * cos);
          else c.moveTo(o.x + lx * cos - ly * sin, o.y + lx * sin + ly * cos);
        }
        c.stroke();
        c.lineCap = 'butt';
      }
    }
    c.globalAlpha = 1;
  }

  // The green plus sign a repair gives off, drawn once.
  private plusImg: HTMLCanvasElement | null = null;
  private plus() {
    if (this.plusImg) return this.plusImg;
    const S = 40;
    const img = document.createElement('canvas');
    img.width = img.height = S;
    const g = img.getContext('2d')!;
    const bar = (wd: number, len: number, col: string) => {
      g.fillStyle = col;
      g.fillRect(S / 2 - wd / 2, S / 2 - len / 2, wd, len);
      g.fillRect(S / 2 - len / 2, S / 2 - wd / 2, len, wd);
    };
    bar(16, 34, '#16324a');
    bar(10, 28, '#7ee8a0');
    bar(4, 22, '#d9ffe4');
    return (this.plusImg = img);
  }

  // A repair on one unit of half length r, `left` seconds from its end: a ring is drawn in to
  // the hull, the hull flashes green, and plus signs rise off it.
  private drawMend(x: number, y: number, r: number, left: number) {
    const f = FX.mend;
    const c = this.c;
    const e = f.secs - left;
    const green = '#7ee8a0';
    const k = Math.min(1, e / f.pull);
    const flash = e < f.pull ? k * 0.5 : Math.max(0, 1 - (e - f.pull) / 0.65);
    c.globalAlpha = flash * 0.85;
    c.drawImage(this.glow(green), x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
    if (this.reduceMotion) {
      c.globalAlpha = 1;
      return;
    }
    if (e < f.pull) {
      c.globalAlpha = k * 0.95;
      c.lineWidth = 2 + 2 * k;
      c.strokeStyle = green;
      c.beginPath();
      c.arc(x, y, r * (1.35 - 0.9 * k), 0, Math.PI * 2);
      c.stroke();
    }
    const img = this.plus();
    for (let j = 0; j < f.plus; j++) {
      const p = (e - f.pull * 0.7 - j * 0.09) / 0.7;
      if (p <= 0 || p >= 1) continue;
      // spread evenly across the hull, each a little apart from the last
      const side = ((j * 0.618 + 0.3) % 1) - 0.5;
      const size = r * (0.2 + (j % 3) * 0.05) * (0.75 + 0.25 * Math.sin(p * Math.PI));
      c.globalAlpha = Math.min(1, Math.sin(p * Math.PI) * 1.6);
      c.drawImage(img, x + side * r * 1.1 - size / 2, y + r * 0.3 - p * r * f.rise - size / 2, size, size);
    }
    c.globalAlpha = 1;
  }

  // Shields, repairs and the barrage warning, over both fleets.
  private drawDuelFx(dt: number) {
    const d = this.duel!;
    for (const b of [d.guard, d.foeShield]) {
      if (b.on) {
        b.t += dt;
        b.left -= dt;
      } else b.gone += dt;
    }
    const theirs = d.units.map((u) => (u.dead || u.flee ? null : this.shell(u.x, u.y, u.rot ?? Math.PI, u.ship ?? u.drone, u.r * 1.9, FX.shield.room)));
    const mine = [0, 1, 2].map((i) => this.mineShell(i));
    // on a short field the flagships fly nose to nose: each side's shield stops short of the
    // line halfway between them, taken from where the enemy rests
    const foe = theirs[0];
    const me = this.dome();
    const tip = foe ? foe.y - (d.units[0].bob ?? 0) + foe.up : 0;
    if (foe && me && tip > me.y - me.up - FX.shield.apart) {
      const line = (tip + me.y - me.up) / 2;
      foe.up = Math.max(1, line - FX.shield.apart / 2 - foe.y);
      me.up = Math.max(1, me.y - line - FX.shield.apart / 2);
    }
    this.drawShield(theirs, '#9fb8ff', d.foeShield);
    if (theirs[0]) this.drawBarrage(theirs[0], dt);
    this.drawShield([me], '#7df2d5', d.guard);
    // the glass flares over a unit that is hit under it
    if (d.guard.on) {
      const c = this.c;
      mine.forEach((o, i) => {
        if (!o || !(d.mineFlash[i] > 0)) return;
        const m = this.round(o);
        c.globalAlpha = Math.min(1, d.mineFlash[i]) * 0.5 * shown(d.guard);
        c.drawImage(this.glow('#7df2d5'), m.x - m.r * 1.2, m.y - m.r * 1.2, m.r * 2.4, m.r * 2.4);
      });
      c.globalAlpha = 1;
    }
    this.drawOverdriveArcs(mine[0]);
    const mend = (o: Shell | null, list: number[], i: number) => {
      if (!(list[i] > 0)) return;
      const m = o && this.round(o);
      if (m) this.drawMend(m.x, m.y, m.r, list[i]);
      list[i] = Math.max(0, list[i] - dt);
    };
    theirs.forEach((o, i) => mend(o, d.mendFoe, i));
    mine.forEach((o, i) => mend(o, d.mendMine, i));
  }

  // The enemy flagship charging a barrage: a red ring closes in on it and reaches the hull as
  // the volley fires, sparks stream inward, the hull glows hotter, and the shot goes off in a
  // burst.
  private drawBarrage(shell: Shell, dt: number) {
    const d = this.duel!;
    const c = this.c;
    const f = FX.warn;
    const red = '#ff5a5a';
    const o = this.round(shell);
    const R = o.r;
    const armed = d.units[0].dread ? d.units[0] : null;
    if (d.fired > 0 && armed) {
      // the four guns say it all
      d.fired = Math.max(0, d.fired - dt);
    } else if (d.fired > 0) {
      const k = 1 - d.fired / f.flash;
      d.fired = Math.max(0, d.fired - dt);
      c.globalAlpha = (1 - k) * 0.9;
      c.drawImage(this.glow('#ffd0c0'), o.x - R * 1.7, o.y - R * 1.7, R * 3.4, R * 3.4);
      if (!this.reduceMotion) {
        c.lineWidth = 4 * (1 - k) + 1;
        c.strokeStyle = '#ffd0c0';
        c.beginPath();
        c.arc(o.x, o.y, R * (f.to + 0.9 * k), 0, Math.PI * 2);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    // the warning fades in, and fades out if it is called off
    d.warnK = Math.max(0, Math.min(1, d.warnK + (d.warn ? dt : -dt) / f.fade));
    if (d.warnK <= 0) return;
    if (d.warn) d.warnT += dt;
    const show = d.warnK;
    const k = d.warnFor > 0 ? Math.min(1, d.warnT / d.warnFor) : 0.5;
    const beat = this.reduceMotion ? 0.5 : 0.5 + Math.sin(this.time * (8 + 10 * k)) * 0.5;
    if (armed) {
      this.drawGunCharge(armed, show, k, beat);
      return;
    }
    c.globalAlpha = show * (0.3 + 0.5 * k) * (0.7 + 0.3 * beat);
    c.drawImage(this.glow(red), o.x - R * 1.5, o.y - R * 1.5, R * 3, R * 3);
    const rad = R * (this.reduceMotion ? (f.from + f.to) / 2 : f.from + (f.to - f.from) * k);
    c.globalAlpha = show * (0.45 + 0.55 * k);
    c.lineWidth = 2.5 + 2.5 * k;
    c.strokeStyle = red;
    c.beginPath();
    c.arc(o.x, o.y, rad, 0, Math.PI * 2);
    c.stroke();
    // where the ring will land
    c.globalAlpha = show * 0.35;
    c.lineWidth = 1.5;
    c.setLineDash([5, 6]);
    c.beginPath();
    c.arc(o.x, o.y, R * f.to, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    if (!this.reduceMotion) {
      const mote = this.glow('#ffb0a0');
      for (let j = 0; j < f.motes; j++) {
        const ph = (this.time * 1.5 + j / f.motes) % 1;
        const an = (j / f.motes) * Math.PI * 2 + 0.4;
        const dist = R * (f.from - (f.from - 0.35) * ph);
        const sz = (5 + 5 * k) * this.shipScale();
        c.globalAlpha = show * Math.sin(ph * Math.PI) * (0.4 + 0.6 * k);
        c.drawImage(mote, o.x + Math.cos(an) * dist - sz, o.y + Math.sin(an) * dist - sz, sz * 2, sz * 2);
      }
    }
    c.globalAlpha = 1;
  }

  // A dreadnought charging its four guns: light is dragged into each muzzle, where a red-hot ball
  // swells and shudders as a ring closes on it, meeting it as they fire.
  private drawGunCharge(u: FoeUnit, show: number, k: number, beat: number) {
    const c = this.c;
    const S = u.dread!.scale;
    const calm = this.reduceMotion;
    for (let i = 0; i < 4; i++) {
      const at = this.gunPoint(u, i);
      const shiver = calm ? 0 : k * k * 1.6 * S;
      const x = at.x + (Math.random() - 0.5) * shiver;
      const y = at.y + 3 * S + (Math.random() - 0.5) * shiver;
      const r = (3 + 7.5 * k) * S * (0.94 + beat * 0.12);
      c.globalAlpha = show * (0.45 + 0.5 * k);
      c.drawImage(this.glow('#ff2a3f'), x - r * 3.4, y - r * 3.4, r * 6.8, r * 6.8);
      if (!calm) {
        c.lineCap = 'round';
        for (let j = 0; j < 6; j++) {
          const ph = (this.time * (1.5 + k) + j / 6 + i * 0.23) % 1;
          const a = j * 1.047 + i + this.time * 0.8;
          const far = r + (1 - ph) * 24 * S;
          c.globalAlpha = show * Math.sin(ph * Math.PI) * (0.4 + 0.6 * k);
          c.strokeStyle = j % 2 ? '#ff8a5a' : '#ffd0c0';
          c.lineWidth = (0.8 + k) * S;
          c.beginPath();
          c.moveTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
          c.lineTo(x + Math.cos(a) * (far + (3 + 5 * k) * S), y + Math.sin(a) * (far + (3 + 5 * k) * S));
          c.stroke();
        }
      }
      c.globalAlpha = show;
      for (const [q, col] of [[1, '#c4123a'], [0.72, '#ff5a3a'], [0.4, '#fff0d0']] as const) {
        c.fillStyle = col;
        c.beginPath();
        c.arc(x, y, r * q, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = show * (0.4 + 0.6 * k);
      c.strokeStyle = '#ff5a5a';
      c.lineWidth = (1 + k) * S;
      c.beginPath();
      c.arc(x, y, r + (calm ? 6 : 20 * (1 - k)) * S, 0, Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  // Overdrive: the fleet runs hot. A glow swells behind each unit as it starts and dies away
  // after; over the ship two rings of arcs spin opposite ways, a ring is thrown out at the
  // start, and embers fly off the hull.
  duelOverdrive(on: boolean) {
    if (this.duel) this.duel.od = on;
  }

  private drawOverdriveGlow(dt: number) {
    const d = this.duel!;
    d.odK = Math.max(0, Math.min(1, d.odK + (d.od ? dt / FX.od.rise : -dt / FX.od.fall)));
    if (d.odK <= 0) return;
    const c = this.c;
    const beat = this.reduceMotion ? 1 : 1 + Math.sin(this.time * 14) * 0.07;
    for (let i = 0; i < 3; i++) {
      const sh = this.mineShell(i);
      if (!sh) continue;
      const o = this.round(sh);
      const r = o.r * 1.4 * beat;
      c.globalAlpha = 0.8 * d.odK;
      c.drawImage(this.glow('#ff9f43'), o.x - r, o.y - r, r * 2, r * 2);
      c.globalAlpha = 0.5 * d.odK;
      c.drawImage(this.glow('#ffe08a'), o.x - r * 0.55, o.y - r * 0.55, r * 1.1, r * 1.1);
    }
    c.globalAlpha = 1;
  }

  private drawOverdriveArcs(shell: Shell | null) {
    const d = this.duel!;
    if (!shell || d.odK <= 0 || this.reduceMotion) return;
    const c = this.c;
    const f = FX.od;
    const scale = this.shipScale();
    const o = this.round(shell);
    const R = o.r;
    c.lineCap = 'round';
    for (const [rad, wd, col, dir, alpha] of [[0.8, 3.5, '#ffe08a', 1, 0.95], [1, 2.5, '#ff9f43', -0.7, 0.7]] as [number, number, string, number, number][]) {
      c.lineWidth = wd * scale;
      c.strokeStyle = col;
      c.globalAlpha = alpha * d.odK;
      for (let j = 0; j < f.arcs; j++) {
        const an = this.time * f.spin * dir + (j / f.arcs) * Math.PI * 2;
        c.beginPath();
        c.arc(o.x, o.y, R * rad * (0.85 + 0.15 * d.odK), an, an + 0.85);
        c.stroke();
      }
    }
    c.lineCap = 'butt';
    if (d.od && d.odK < 1) {
      c.globalAlpha = (1 - d.odK) * 0.9;
      c.lineWidth = 3 * scale;
      c.strokeStyle = '#fff0b8';
      c.beginPath();
      c.arc(o.x, o.y, R * (0.8 + 0.7 * d.odK), 0, Math.PI * 2);
      c.stroke();
    }
    const ember = this.glow('#ffd27a');
    for (let j = 0; j < f.embers; j++) {
      const ph = (this.time * 1.9 + j / f.embers) % 1;
      const an = j * 2.4 + ph * 1.2;
      const dist = R * (0.4 + 0.75 * ph);
      const sz = 5 * scale * (1 - ph * 0.5);
      c.globalAlpha = Math.sin(ph * Math.PI) * 0.9 * d.odK;
      c.drawImage(ember, o.x + Math.cos(an) * dist - sz, o.y + Math.sin(an) * dist - sz, sz * 2, sz * 2);
    }
    c.globalAlpha = 1;
  }

  duelFocus(i: number) {
    if (this.duel && this.duel.units[i] && !this.duel.units[i].dead) this.duel.focus = i;
  }

  // The enemy unit at a point on the canvas, or -1.
  duelPick(x: number, y: number): number {
    if (!this.duel) return -1;
    let best = -1;
    let bestD = Infinity;
    this.duel.units.forEach((u, i) => {
      const d = Math.hypot(x - u.x, y - u.y);
      if (!u.dead && d < u.r + 26 && d < bestD) {
        best = i;
        bestD = d;
      }
    });
    return best;
  }

  // Enemy unit `from` fires `bolts` bolts at the player's ship (0) or a drone (1, 2).
  duelFoeFire(from: number, to: number, bolts: number) {
    const d = this.duel;
    const u = d?.units[from];
    if (!d || !u || u.dead) return;
    const n = Math.max(1, bolts);
    // a dreadnought's guns take turns in pairs: the outer two, then the inner two
    if (u.dread) {
      for (const gun of d.volley++ % 2 ? [1, 2] : [0, 3]) {
        const at = this.gunPoint(u, gun);
        d.shots.push({ ...at, to, t: 0, dur: 0.26, drone: false, size: 1 });
        this.blast(gun, 0.8, 0.12);
      }
      u.recoil = 0.35;
      return;
    }
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      d.shots.push({ x: u.x + k * 9, y: u.y + u.r, to, t: 0, dur: 0.26, drone: !u.ship });
    }
    u.recoil = 1;
  }

  // Where one of a dreadnought's guns ends on screen.
  private gunPoint(u: FoeUnit, gun: number) {
    const [x, y] = u.dread!.guns[gun];
    const cos = Math.cos(u.rot ?? Math.PI), sin = Math.sin(u.rot ?? Math.PI);
    return { x: u.x + x * cos - y * sin, y: u.y + x * sin + y * cos };
  }

  // Fires one gun's flash and kicks it back. A gun already flashing starts again.
  private blast(gun: number, size: number, life: number) {
    const d = this.duel!;
    d.kick[gun] = 1;
    d.blasts = d.blasts.filter((b) => b.gun !== gun);
    d.blasts.push({ gun, t: 0, life, size, turn: (Math.random() - 0.5) * 7 });
  }

  // The flashes at the guns' ends, in the ship's own space.
  private drawBlasts(ship: Dreadnought, dt: number) {
    const d = this.duel!;
    const c = this.c;
    let n = 0;
    for (const b of d.blasts) {
      const k = b.t / b.life;
      b.t += dt;
      if (k >= 1) continue;
      const [x, y] = gunTip(ship, b.gun, d.kick[b.gun]);
      c.save();
      c.translate(x, y);
      drawMuzzleFlash(c, k, ship.scale * b.size * (this.reduceMotion ? 0.7 : 1), this.reduceMotion ? 0 : b.turn, this.glow('#ff5a3a'));
      c.restore();
      d.blasts[n++] = b;
    }
    d.blasts.length = n;
  }

  // The enemy fleet pours out a barrage for `secs` seconds; 0 stops it, and shots already in the
  // air fly on.
  duelStorm(secs: number) {
    const s = this.duel?.storm;
    if (!s) return;
    s.left = secs;
    s.due = secs > 0 ? 1 : 0;
  }

  // Sends off one shot of the barrage: the guns take turns, the flagship's two for every one of
  // a drone's.
  private stormShot() {
    const d = this.duel!;
    const f = FX.storm;
    const s = d.storm;
    const turn = [0, 1, 0, 2][s.gun % 4];
    const u = d.units[turn] && !d.units[turn].dead ? d.units[turn] : d.units[0];
    if (u.dead) return;
    const side = s.gun % 3 - 1;
    let x = u.x + side * u.r * 0.6;
    let y = u.y + u.r * 0.9;
    // a dreadnought's four guns take the storm in turn, each shot a great flash at its end
    if (u.dread) {
      const gun = [0, 2, 1, 3][s.gun % 4];
      ({ x, y } = this.gunPoint(u, gun));
      if (!d.blasts.some((b) => b.gun === gun && b.t < FX.storm.again)) {
        this.blast(gun, 1.25 + Math.random() * 0.35, 0.14);
        if (!this.reduceMotion && Math.random() < 0.4) this.puff({ x: x + (Math.random() - 0.5) * 26, y: y + 6, r: 3, vr: 26, vx: (Math.random() - 0.5) * 60, vy: 20 + Math.random() * 30, life: 0.5, max: 0.5, color: '#5a3a52', soft: true });
      }
    }
    const alive = [0, 1, 2].filter((i) => !d.mineDead[i] && this.minePoint(i));
    const wide = !alive.length || Math.random() < f.wide;
    const to = wide ? -1 : alive[s.gun % alive.length];
    let tx: number;
    let ty: number;
    if (wide) {
      tx = this.shipX + (Math.random() - 0.5) * 2 * f.drift * this.w * 0.8;
      ty = this.h + 40;
    } else {
      const at = this.minePoint(to)!;
      const r = (to ? 17 : 30) * this.shipScale() * f.spread;
      tx = at.x + (Math.random() - 0.5) * 2 * r;
      ty = at.y + (Math.random() - 0.5) * 1.4 * r;
    }
    const pick = (a: number[]) => a[0] + Math.random() * (a[1] - a[0]);
    s.shots.push({ x, y, tx, ty, to, t: 0, dur: pick(f.fly) * (wide ? 1.5 : 1), col: s.gun % STORM_COLORS.length, size: pick(f.size) * (u.dread ? 0.95 : f.fleet.size) });
    if (!u.dread) s.flashes.push({ x, y, t: 0 });
    s.gun++;
    u.recoil = Math.max(u.recoil, u.dread ? 0.4 : 0.7 * f.fleet.recoil);
  }

  // The barrage in the air. Shots burst on the hull they hit, or on the shield's glass when it is up.
  private drawStorm(dt: number) {
    const d = this.duel!;
    const s = d.storm;
    if (s.left <= 0 && !s.shots.length && !s.flashes.length) return;
    const f = FX.storm;
    const c = this.c;
    const dp = this.dpr;
    // an ordinary fleet's storm is a lighter one than a dreadnought's
    const boss = !!d.units[0].dread;
    if (s.left > 0) {
      s.left = Math.max(0, s.left - dt);
      s.due += dt * f.rate * (boss ? 1 : f.fleet.rate) * (this.reduceMotion || this.eco || this.opts.effects === 'reduced' || this.load > 1 ? f.calm : 1);
      while (s.due >= 1) {
        s.due -= 1;
        this.stormShot();
      }
      if (this.opts.shake) this.shake = Math.max(this.shake, f.shake * (boss ? 1 : f.fleet.shake));
    }
    const dome = d.guard.on ? this.dome() : null;
    let n = 0;
    for (const q of s.shots) {
      q.t += dt;
      const k = Math.min(1, q.t / q.dur);
      const x = q.x + (q.tx - q.x) * k;
      const y = q.y + (q.ty - q.y) * k;
      const glass = !!dome && ((x - dome.x) / dome.rx) ** 2 + ((y - dome.y) / (y < dome.y ? dome.up : dome.down)) ** 2 < 1;
      if (k >= 1 || glass) {
        if (q.to >= 0 || glass) {
          this.bursts.push({ x, y, life: 0.18, size: (glass ? 8 : 10) * (boss ? 1 : f.fleet.burst), color: glass ? '#b9fff0' : '#ffd0a0' });
          for (let i = boss ? 0 : 1; i < 2; i++) this.chip(x, y, glass ? '#7df2d5' : i ? '#ffb36b' : '#fff6c9', 170);
          if (q.to >= 0) d.mineFlash[d.mineDead[q.to] ? 0 : q.to] = glass ? 0.6 : 1;
        }
        continue;
      }
      const spr = this.boltSprite(false, false, STORM_COLORS[q.col]);
      const ang = Math.atan2(q.ty - q.y, q.tx - q.x);
      const z = dp * q.size;
      const cos = Math.cos(ang) * z;
      const sin = Math.sin(ang) * z;
      c.setTransform(cos, sin, -sin, cos, (x + this.offX) * dp, (y + this.offY) * dp);
      c.drawImage(spr.img, -spr.w / 2, -spr.h / 2, spr.w, spr.h);
      s.shots[n++] = q;
    }
    s.shots.length = n;
    c.setTransform(dp, 0, 0, dp, this.offX * dp, this.offY * dp);
    // the guns' flashes
    n = 0;
    const flash = this.glow('#ffd0a0');
    for (const m of s.flashes) {
      m.t += dt;
      if (m.t >= f.muzzle) continue;
      const r = 13 * f.fleet.flash * this.shipScale() * (1 - m.t / f.muzzle);
      c.globalAlpha = this.reduceMotion ? 0.4 : 0.9;
      c.drawImage(flash, m.x - r, m.y - r, r * 2, r * 2);
      s.flashes[n++] = m;
    }
    s.flashes.length = n;
    c.globalAlpha = 1;
  }

  // Meteors that will land in `secs` seconds, one for every unit still flying on both sides, with
  // a few smaller ones passing by; 0 calls them off.
  duelMeteors(secs: number) {
    const d = this.duel;
    if (!d) return;
    if (secs <= 0) {
      d.rocks = [];
      return;
    }
    const f = FX.rocks;
    let art = 0;
    const add = (side: FallingRock['side'], to: number, size: number, r: number) => {
      const late = Math.random() * f.stagger;
      d.rocks.push({ side, to, ox: (Math.random() - 0.5) * r * 0.6, oy: (Math.random() - 0.5) * r * 0.5, tx: 0, ty: 0, size, art: art++ % ROCK_LOOKS, t: f.fly - secs + late - f.stagger / 2, dur: f.fly, mark: secs });
    };
    d.units.forEach((u, i) => { if (!u.dead) add('foe', i, (i ? f.size.drone : f.size.ship) * (i ? 1 : d.size), u.r); });
    for (let i = 0; i < 3; i++) if (!d.mineDead[i] && this.minePoint(i)) add('mine', i, i ? f.size.drone : f.size.ship, (i ? 17 : 26) * this.shipScale());
    for (let i = this.lessFx() || this.reduceMotion ? f.looseCalm : f.loose; i > 0; i--) {
      add(null, 0, f.size.loose[0] + Math.random() * (f.size.loose[1] - f.size.loose[0]), 0);
      const q = d.rocks[d.rocks.length - 1];
      q.tx = Math.random() * this.w;
      q.ty = this.h + 60;
      q.t -= Math.random() * 0.4 - 0.2;
    }
  }

  // The meteors' pictures, one per look: a cracked rock flying right, its front glowing hot and a
  // tail of fire behind it.
  private rockArt: HTMLCanvasElement[] = [];
  private rockPic(i: number) {
    if (this.rockArt[i]) return this.rockArt[i];
    const { c: cv, g } = offscreen(ROCK_W, ROCK_H, this.dpr);
    const x = ROCK_W - 26;
    const y = ROCK_H / 2;
    const flame = (len: number, half: number, from: string, to: string) => {
      const gr = g.createLinearGradient(x, 0, x - len, 0);
      gr.addColorStop(0, from);
      gr.addColorStop(1, to);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(x + 4, y - half);
      g.quadraticCurveTo(x - len * 0.45, y - half * 0.9, x - len, y + (i - 1) * 3);
      g.quadraticCurveTo(x - len * 0.45, y + half * 0.9, x + 4, y + half);
      g.closePath();
      g.fill();
    };
    flame(86, 18, 'rgba(255,90,58,0.85)', 'rgba(255,70,70,0)');
    flame(62, 13, 'rgba(255,170,60,0.95)', 'rgba(255,120,50,0)');
    flame(38, 8, 'rgba(255,240,180,0.95)', 'rgba(255,200,90,0)');
    const n = 9;
    g.beginPath();
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const r = 15 * (0.86 + 0.2 * Math.abs(Math.sin(k * 2.3 + i * 1.7)));
      if (k) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      else g.moveTo(x + r, y);
    }
    g.closePath();
    const body = g.createLinearGradient(x - 14, 0, x + 14, 0);
    body.addColorStop(0, '#5a4038');
    body.addColorStop(0.6, '#8d6552');
    body.addColorStop(1, '#ffb36b');
    g.fillStyle = body;
    g.fill();
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = 'rgba(40,24,30,0.55)';
    for (const [dx, dy, r] of [[-5, -5, 3.4], [2, 5, 2.6], [-7, 4, 2]]) {
      g.beginPath();
      g.arc(x + dx, y + dy * (i % 2 ? -1 : 1), r, 0, Math.PI * 2);
      g.fill();
    }
    return (this.rockArt[i] = cv);
  }

  // Meteors in the air, each with a ring closing on the unit it will hit. They burst on the hull,
  // or on the shield's glass when one is up.
  private drawRocks(dt: number) {
    const d = this.duel!;
    if (!d.rocks.length) return;
    const f = FX.rocks;
    const c = this.c;
    const scale = this.shipScale();
    const dome = d.guard.on ? this.dome() : null;
    let n = 0;
    for (const q of d.rocks) {
      q.t += dt;
      const gone = q.side === 'foe' ? d.units[q.to].dead : q.side === 'mine' && d.mineDead[q.to];
      const at = q.side === 'foe' ? d.units[q.to] : q.side === 'mine' && !gone ? this.minePoint(q.to) : null;
      if (at && !gone) {
        q.tx = at.x + q.ox;
        q.ty = at.y + q.oy;
      }
      // its unit fell first: it carries on past where that was
      if (gone && q.t >= q.dur) continue;
      const k = q.t / q.dur;
      const r = q.side === 'foe' ? d.units[q.to].r : (q.to ? 17 : 26) * scale;
      if (at && !gone && k < 1) {
        // the ring comes in as the fall is called and meets the hull as it lands
        const gonePart = Math.min(1, Math.max(0, 1 - (q.dur - q.t) / q.mark));
        c.globalAlpha = Math.min(1, gonePart * 5) * 0.8;
        c.strokeStyle = '#ffb36b';
        c.lineWidth = 2.5;
        c.beginPath();
        c.arc(at.x, at.y, r * (this.reduceMotion ? 1.3 : f.ring - (f.ring - 1.1) * gonePart), 0, Math.PI * 2);
        c.stroke();
        c.globalAlpha = 1;
      }
      if (k < 0) {
        d.rocks[n++] = q;
        continue;
      }
      const drop = q.ty + 70;
      const x = q.tx + drop * f.slant * (1 - k);
      const y = q.ty - drop * (1 - k);
      const glass = q.side !== 'foe' ? !!dome && ((x - dome.x) / dome.rx) ** 2 + ((y - dome.y) / (y < dome.y ? dome.up : dome.down)) ** 2 < 1
        : q.side === 'foe' && d.foeShield.on && Math.hypot(x - q.tx, y - q.ty) < r * 1.5;
      if (k >= 1 || glass) {
        if (!q.side && !glass) continue;
        this.bursts.push({ x, y, life: 0.3, size: 26 * q.size * scale, color: glass ? (q.side !== 'foe' ? '#b9fff0' : '#bfe0ff') : '#fff6c9' });
        for (let i = this.lessFx() ? 5 : 11; i > 0; i--) this.chip(x, y, i % 3 ? '#8d6552' : '#ffb36b', 230);
        if (q.side === 'mine') d.mineFlash[q.to] = glass ? 0.6 : 1;
        else if (q.side && !glass) d.units[q.to].flash = 1;
        if (this.opts.shake && q.side === 'mine' && !glass) this.shake = Math.max(this.shake, f.shake);
        continue;
      }
      const pic = this.rockPic(q.art);
      const z = q.size * scale;
      c.save();
      c.globalAlpha = q.side ? 1 : 0.6;
      c.translate(x, y);
      c.rotate(Math.atan2(1, -f.slant));
      c.scale(z, z);
      c.drawImage(pic, -(ROCK_W - 26), -ROCK_H / 2, ROCK_W, ROCK_H);
      c.restore();
      d.rocks[n++] = q;
    }
    d.rocks.length = n;
  }

  // An enemy drone breaks off: it turns about and flies out over the top of the field.
  duelFlee(i: number) {
    const u = this.duel?.units[i];
    if (!u || u.dead) return;
    u.dead = true;
    u.flee = 0.001;
    if (this.duel!.focus === i) this.duel!.focus = Math.max(0, this.duel!.units.findIndex((x) => !x.dead));
  }

  // A unit is destroyed: it goes up in a burst of fire, sparks and smoke.
  duelDown(side: 'foe' | 'mine', i: number) {
    const d = this.duel;
    if (!d) return;
    const at = side === 'foe' ? d.units[i] : this.minePoint(i);
    if (!at) return;
    if (side === 'foe') d.units[i].dead = true;
    else d.mineDead[i] = true;
    if (side === 'foe' && d.focus === i) d.focus = Math.max(0, d.units.findIndex((u) => !u.dead));
    const big = i === 0;
    for (const [size, color] of [[big ? 46 : 30, '#fff6c9'], [big ? 34 : 22, '#ffb36b'], [big ? 22 : 14, '#ff6b6b']] as const) {
      this.bursts.push({ x: at.x + (Math.random() - 0.5) * 14, y: at.y + (Math.random() - 0.5) * 14, life: 0.45, size, color });
    }
    for (let k = 0; k < (this.lessFx() ? 8 : big ? 26 : 16); k++) this.chip(at.x, at.y, k % 3 ? '#ffb36b' : '#fff6c9', 240);
    if (!this.reduceMotion) {
      for (let k = 0; k < (big ? 9 : 5); k++) {
        this.puff({ x: at.x + (Math.random() - 0.5) * 30, y: at.y + (Math.random() - 0.5) * 30, r: 6 + Math.random() * 8, vr: 16, vx: (Math.random() - 0.5) * 50, vy: 20 + Math.random() * 40, life: 0.9, max: 0.9, color: '#8b84a8', soft: true });
      }
    }
    if (this.opts.shake) this.shake = Math.max(this.shake, big ? 12 : 7);
  }

  // Where the player's ship (0) or drone (1, 2) is right now.
  private minePoint(i: number): { x: number; y: number } | null {
    if (i === 0) return { x: this.shipX, y: this.shipY + this.shipBob() };
    const wg = this.wings[i - 1];
    return this.droneSprites[i - 1] && wg.x >= 0 ? { x: wg.x, y: wg.y + this.droneBob(i - 1) } : null;
  }

  private beamsOff() {
    for (const b of this.beams) Object.assign(b, { until: 0, acc: 0, accT: 0, burstUntil: 0, fat: 1, from: 0, on: false });
  }

  private clearFx() {
    this.bolts = [];
    this.chips = [];
    this.puffs = [];
    this.bursts = [];
    this.floaters = [];
    this.tallies.ship = this.tallies.drone = null;
    this.shake = this.hitFlash = this.wobble = this.recoil = 0;
    this.beamsOff();
  }

  private drawFoes(dt: number) {
    const d = this.duel!;
    const c = this.c;
    // sized on the second frame, once the fight's bars have settled
    if (!d.fitted && d.t > 0) this.fitDuel();
    d.t += dt;
    const a = this.area();
    const scale = this.shipScale();
    const span = Math.max(a.bottom - a.top, 160);
    const k = this.reduceMotion ? 1 : Math.min(1, d.t / d.intro);
    const ease = 1 - (1 - k) * (1 - k);
    // far enough down that the flagship's tail, flames and health bar clear the top of the field.
    // On a short field the two fleets close up, and the enemy sits nearer the top, before
    // the player's fleet is pushed off its resting place.
    const tail = (d.units[0].ship?.h ?? 0) * 0.45;
    const room = a.bottom - 70 * scale - this.shipReach() - a.top;
    const lead = Math.max(tail + DUEL_LEAD_MIN * scale, Math.min(Math.max(span * 0.2, tail + ((d.units[0].dread ? 82 : 74) + HP_TEXT_ROOM) * scale), room - DUEL_GAP_MIN * scale));
    d.lead = lead;
    // the foot of the drones' shields
    d.drones = a.top + lead + (44 + 42) * scale;
    const top = a.top + lead - (1 - ease) * (a.top + lead + 140);
    d.floor = a.top + lead + Math.max(DUEL_GAP_MIN * scale, Math.min(120 * scale, room - lead));
    const sway = this.reduceMotion ? 0 : Math.sin(this.time * 0.9) * this.w * 0.03;
    d.units.forEach((u, i) => {
      const side = i === 0 ? 0 : i === 1 ? -1 : 1;
      u.x = this.w / 2 + sway + side * Math.min(this.w * 0.29, 130);
      // a raised shield holds the fleet still inside it
      u.bob = this.reduceMotion ? 0 : Math.sin(this.time * 2.3 + i * 2) * 3 * (1 - shown(d.foeShield));
      u.y = top + (i ? 44 * scale : 0) + u.bob;
      u.recoil = Math.max(0, u.recoil - dt * 10);
      u.flash = Math.max(0, u.flash - dt * 6);
      if (u.dead && !u.flee) return;
      // noses down, turned a little towards the player's ship
      const lean = Math.max(-0.5, Math.min(0.5, Math.atan2(u.x - this.shipX, this.shipY - u.y) * 0.6));
      // a fleeing drone swings its nose round and runs for the top of the screen
      let turn = 1;
      if (u.flee) {
        u.flee += dt;
        turn = this.reduceMotion ? 0 : Math.max(0, 1 - u.flee * 3.5);
        u.y -= Math.max(0, u.flee - 0.2) ** 2 * 900;
        if (u.y < -80 || (this.reduceMotion && u.flee > 0.3)) {
          u.flee = 0;
          return;
        }
      }
      c.save();
      c.translate(u.x, u.y);
      u.rot = (Math.PI + lean) * turn;
      c.rotate(u.rot);
      c.translate(0, u.recoil * 4);
      if (u.dread) {
        const charge = d.warnFor > 0 ? d.warnK * Math.min(1, d.warnT / d.warnFor) : 0;
        drawDreadFire(c, u.dread, this.time, this.foeBarUp(u) - u.dread.engines[0][1] - 9, d.storm.left > 0 ? 1 : charge, this.glow('#ff2a3f'), this.reduceMotion, this.lessFx());
        d.kick.forEach((q, j) => (d.kick[j] = Math.max(0, q - dt * 9)));
        drawDreadnought(c, u.dread, d.kick);
        this.drawBlasts(u.dread, dt);
      } else if (u.ship) {
        this.flames(u.ship.engines, scale);
        c.drawImage(u.ship.canvas, -u.ship.w / 2, -u.ship.h * 0.55, u.ship.w, u.ship.h);
      } else if (u.drone) {
        this.flames([[-8 * scale, 16 * scale], [8 * scale, 16 * scale]], scale * 0.6);
        this.podFlames(u.drone.exhausts, scale, i);
        c.drawImage(u.drone.canvas, -u.drone.w / 2, -u.drone.h / 2, u.drone.w, u.drone.h);
      }
      c.restore();
      if (u.flash > 0) {
        c.globalAlpha = u.flash * 0.7;
        c.drawImage(this.glow('#ffffff'), u.x - u.r * 1.6, u.y - u.r * 1.6, u.r * 3.2, u.r * 3.2);
        c.globalAlpha = 1;
      }
    });
    // the player's shots all go to the focused enemy
    const f = d.units[d.focus];
    if (f && !f.dead) {
      this.ax = f.x;
      this.ay = f.y;
      this.ar = f.r;
      if (k >= 1 && d.units.reduce((n, u) => n + (u.dead ? 0 : 1), 0) > 1) this.drawLock(f.x, f.y, f.r * 1.5, 1, 0);
    }
  }

  private drawFoeShots(dt: number) {
    const d = this.duel!;
    const c = this.c;
    const dp = this.dpr;
    let n = 0;
    for (const s of d.shots) {
      s.t += dt;
      const at = this.minePoint(s.to) ?? this.minePoint(0)!;
      const k = Math.min(1, s.t / s.dur);
      const x = s.x + (at.x - s.x) * k;
      const y = s.y + (at.y - s.y) * k;
      const ang = Math.atan2(at.y - s.y, at.x - s.x);
      const spr = this.boltSprite(false, s.drone, FOE_BOLT);
      const cos = Math.cos(ang) * dp * (s.size ?? 1);
      const sin = Math.sin(ang) * dp * (s.size ?? 1);
      c.setTransform(cos, sin, -sin, cos, (x + this.offX) * dp, (y + this.offY) * dp);
      c.drawImage(spr.img, -spr.w / 2, -spr.h / 2, spr.w, spr.h);
      if (k < 1) {
        d.shots[n++] = s;
        continue;
      }
      this.bursts.push({ x: at.x, y: at.y - 8, life: 0.16, size: 6, color: '#ffb0a0' });
      for (let i = 0; i < 2; i++) this.chip(at.x, at.y - 8, i ? '#ffb36b' : '#fff6c9', 120);
      d.mineFlash[d.mineDead[s.to] ? 0 : s.to] = 1;
    }
    d.shots.length = n;
    c.setTransform(dp, 0, 0, dp, this.offX * dp, this.offY * dp);
    for (let i = 0; i < 3; i++) {
      const fl = d.mineFlash[i];
      if (fl <= 0) continue;
      d.mineFlash[i] = Math.max(0, fl - dt * 6);
      const at = d.mineDead[i] ? null : this.minePoint(i);
      if (!at) continue;
      const r = (i ? 26 : 40) * this.shipScale();
      c.globalAlpha = fl * 0.6;
      c.drawImage(this.glow('#ffffff'), at.x - r, at.y - r, r * 2, r * 2);
      c.globalAlpha = 1;
    }
  }

  // A health bar by every unit still flying: above the enemy's, under the player's.
  // How far over an enemy's middle its health bar sits: clear of its tail, flames and shield. A
  // dreadnought's burn longer, so its bar rises as far as the field above it allows.
  private foeBarUp(u: FoeUnit) {
    const scale = this.shipScale();
    const sp = u.ship ?? u.drone;
    // noses are down, so a bubble's foot is at the top
    const f = sp && this.fit(sp);
    // the bar stands clear of the hull's shield by its own height and the percent under it
    const words = Math.max(HP_TEXT.least, HP_TEXT.pc * scale) + HP_TEXT.gap;
    const over = f ? f.cy + f.down * FX.shield.room + FX.shield.pad * scale + HP_BAR.h + HP_BAR.rim + 8 + words : 0;
    if (!u.ship) return Math.max(over, u.r + 22 * scale);
    const tail = u.ship.h * 0.45;
    return tail + (u.dread ? Math.max(34 * scale, Math.min(66 * scale, this.duel!.lead - tail - 10)) : Math.max(over - tail, 40 * scale));
  }

  // One health bar, its middle at x and its top at y: a glossy strip in a dark, rounded case with a
  // notch at each quarter. What was just lost stays a moment as a pale trail, then runs down.
  private hpFills = new Map<string, CanvasGradient>();
  private hpBar(x: number, y: number, w: number, hp: number, side: 'mine' | 'foe', i: number, dt: number) {
    const c = this.c;
    const { h, rim } = HP_BAR;
    const k = Math.max(0, Math.min(1, hp));
    const t = (this.duel!.trail[side][i] ??= { at: k, seen: k, wait: 0 });
    if (k < t.seen - 0.001) t.wait = HP_BAR.hold;
    t.seen = k;
    if (t.wait > 0) t.wait -= dt;
    else t.at -= HP_BAR.fall * dt;
    t.at = Math.max(k, Math.min(1, t.at));
    const fill = (name: string, stops: string[]) => {
      let g = this.hpFills.get(name);
      if (!g) {
        g = c.createLinearGradient(0, 0, 0, h);
        stops.forEach((col, n) => g!.addColorStop(n / (stops.length - 1), col));
        this.hpFills.set(name, g);
      }
      return g;
    };
    const box = (left: number, top: number, wide: number, tall: number) => {
      c.beginPath();
      c.roundRect(left, top, wide, tall, tall / 2);
    };
    c.save();
    c.translate(x - w / 2, y);
    c.fillStyle = INK;
    box(-rim, -rim, w + rim * 2, h + rim * 2);
    c.fill();
    box(0, 0, w, h);
    c.fillStyle = fill('case', ['#1b1440', '#43366f']);
    c.fill();
    c.clip();
    if (t.at > k) {
      c.fillStyle = '#fff3d6';
      c.fillRect(0, 0, w * t.at, h);
    }
    if (k > 0) {
      c.fillStyle = fill(side, HP_BAR[side]);
      c.fillRect(0, 0, Math.max(3, w * k), h);
      c.fillStyle = 'rgba(255,255,255,0.45)';
      c.fillRect(0, 1.2, Math.max(3, w * k), 1.6);
      if (k < HP_BAR.low && !this.reduceMotion) {
        c.fillStyle = `rgba(255,255,255,${0.16 + 0.16 * Math.sin(this.time * 9)})`;
        c.fillRect(0, 0, w * k, h);
      }
    }
    c.fillStyle = 'rgba(29,20,51,0.42)';
    for (const q of [0.25, 0.5, 0.75]) c.fillRect(w * q - 0.6, 0, 1.2, h);
    c.restore();
  }

  // The words on an enemy's bar: a name over it (the flagship's only) and its health in percent
  // under it, outlined so they read over ships and sky.
  private hpWords(x: number, top: number, hp: number, name: string) {
    const c = this.c;
    const f = HP_TEXT;
    const scale = this.shipScale();
    const size = (px: number) => Math.max(f.least, px * scale);
    c.save();
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.strokeStyle = INK;
    c.lineWidth = f.ink;
    if (name) {
      c.font = `${size(f.name)}px 'Orbit Display', 'Arial Rounded MT Bold', sans-serif`;
      let text = name;
      while (text.length > 3 && c.measureText(text).width > f.nameMax * scale) text = `${text.slice(0, -2).trimEnd()}…`;
      c.textBaseline = 'alphabetic';
      c.strokeText(text, x, top - HP_BAR.rim - f.gap);
      c.fillStyle = f.nameCol;
      c.fillText(text, x, top - HP_BAR.rim - f.gap);
    }
    const pc = `${Math.ceil(Math.max(0, Math.min(1, hp)) * 100)}%`;
    c.font = `${f.weight} ${size(f.pc)}px ${f.face}`;
    c.textBaseline = 'top';
    const y = top + HP_BAR.h + HP_BAR.rim + f.gap - 1;
    c.strokeText(pc, x, y);
    c.fillStyle = f.pcCol;
    c.fillText(pc, x, y);
    c.restore();
  }

  private drawDuelBars(dt: number) {
    const d = this.duel!;
    if (d.t < d.intro) return;
    const scale = this.shipScale();
    d.units.forEach((u, i) => {
      if (u.dead) return;
      const top = u.y - this.foeBarUp(u);
      this.hpBar(u.x, top, (u.ship ? MY_BARS.ship.w : MY_BARS.drone.w) * scale, u.hp, 'foe', i, dt);
      this.hpWords(u.x, top, u.hp, i ? '' : d.foe.name);
    });
    for (let i = 0; i < 3; i++) {
      const at = d.mineDead[i] ? null : this.minePoint(i);
      const kind = i ? MY_BARS.drone : MY_BARS.ship;
      if (at && (d.mine[i] ?? 0) > 0) this.hpBar(at.x, at.y + kind.under * scale, kind.w * scale, d.mine[i], 'mine', i, dt);
    }
  }

  // The fleet is always flying forward, so every background layer scrolls down at its own speed.
  private drawSpace(dt: number) {
    const c = this.c;
    const m = dt * this.bgSpeed();
    if (this.cloudAnim) {
      const rate = this.bgSpeed() / BG_SPEED;
      if (this.cloudAnim.playbackRate !== rate) this.cloudAnim.playbackRate = rate;
      if (this.cloudAnim.playState === 'paused') this.cloudAnim.play();
    } else if (this.sky) {
      c.drawImage(this.sky, 0, 0, this.w, this.h);
    }
    // the landmark's moving part (auroras, the sun's rays): half speed in Eco Mode and with reduced motion
    drawLive(c, this.w, this.h, this.region, this.eco || this.reduceMotion ? this.time * 0.5 : this.time, this.reduceMotion ? this.time * 0.75 : this.time);
    this.planetIn -= m;
    if (this.planetIn <= 0 && this.planets.length < 2) {
      this.addPlanet();
      this.planetIn = 30 + Math.random() * 25;
    }
    for (const p of this.planets) {
      p.y += p.speed * m;
      c.drawImage(p.img, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    prune(this.planets, (p) => p.y - p.size / 2 < this.h || (freeCanvas(p.img), false));
    this.drawFlyby(dt);
    // stars are drawn in one batch per brightness, never over a black hole
    const hole = regionArt(this.region).hole;
    const hx = hole ? hole[0] * this.w : 0, hy = hole ? hole[1] * this.h : 0, hr = hole ? hole[2] * this.w * 1.15 : 0;
    for (const alpha of STAR_ALPHAS) {
      c.beginPath();
      for (const st of this.stars) {
        if (st.alpha !== alpha) continue;
        st.y += st.speed * m;
        if (st.y > this.h) {
          st.y -= this.h + 4;
          st.x = Math.random() * this.w;
        }
        if (hole && Math.hypot(st.x - hx, st.y - hy) < hr) continue;
        c.rect(st.x, st.y, st.size, st.speed > 60 ? st.size * 3 : st.size);
      }
      c.fillStyle = `rgba(235,240,255,${alpha})`;
      c.fill();
    }
    this.motes.draw(c, dt, this.bgSpeed(), this.time, this.reduceMotion);
    if (!this.eco && !this.reduceMotion && this.load < 3 && Math.random() < dt * 1.2) {
      this.streaks.push({ x: Math.random() * this.w, y: -60, len: 40 + Math.random() * 50, speed: 500 + Math.random() * 300, life: 2 });
    }
    c.strokeStyle = 'rgba(200,230,255,0.35)';
    c.lineWidth = 1.5;
    c.lineCap = 'round';
    for (const sk of this.streaks) {
      sk.y += sk.speed * dt * this.bgSpeed();
      sk.life -= dt;
      c.beginPath();
      c.moveTo(sk.x, sk.y);
      c.lineTo(sk.x, sk.y + sk.len);
      c.stroke();
    }
    prune(this.streaks, (sk) => sk.y < this.h && sk.life > 0);
  }

  private drawTwinkles() {
    const m = this.bgSpeed() / 60;
    const hole = regionArt(this.region).hole;
    for (const t of this.twinkles) {
      t.y += 0.0004 * m * 60;
      if (t.y > 1) t.y -= 1;
      // no stars shine through a black hole
      if (hole && Math.hypot((t.x - hole[0]) * this.w, (t.y - hole[1]) * this.h) < hole[2] * this.w * 1.3) continue;
      const a = 0.35 + 0.65 * Math.abs(Math.sin(this.time * 1.3 + t.p));
      this.c.globalAlpha = this.eco ? 0.8 : a;
      sparkle(this.c, t.x * this.w, t.y * this.h, t.s, regionArt(this.region).twinkle);
    }
    this.c.globalAlpha = 1;
  }

  private drawAsteroid(dt: number) {
    const a = this.game.asteroid;
    if (!a) return;
    const t = this.target();
    const R = t.r * sizeOf(a);
    const special = specialKind(a);
    const key = `${a.seed}:${a.tier}:${Math.round(R)}:${special ?? ''}`;
    if (key !== this.spriteKey) {
      const old = this.sprite;
      this.sprite = special
        ? makeSpecial(special, a.seed, R, a.boss, this.dpr, a.landmark ?? 0)
        : makeAsteroid(a.type, a.seed, R, a.boss, this.dpr, a.tier);
      this.spriteKey = key;
      this.chipPal = special ? specialChips(special, a.landmark ?? 0) : null;
      this.drop(old);
    }
    const sp = this.sprite!;
    const squash = 1 + this.wobble * (this.reduceMotion ? 0.006 : 0.06);
    this.wobble = Math.max(0, this.wobble - dt * 8);

    const c = this.c;
    const mark = a.landmark !== undefined ? LANDMARKS.list[a.landmark] : null;
    if (mark) this.drawAura(dt, R, 3, mark.color);
    else if (a.golden) this.drawAura(dt, R, 3);
    else if (a.tier >= 1) this.drawAura(dt, R, a.tier);
    c.save();
    c.translate(this.ax, this.ay);
    // a gentle rock from side to side, half as far and slower with reduced motion
    c.rotate(this.reduceMotion ? Math.sin(this.time * 0.25) * 0.06 : Math.sin(this.time * 0.4) * 0.12);
    c.scale(squash, 2 - squash);
    c.drawImage(sp.body, -sp.size / 2, -sp.size / 2, sp.size, sp.size);

    // cracks spread with damage (cracks.ts)
    const dmg = 1 - Math.max(0, a.hp) / a.maxHp;
    c.save();
    blob(c, sp.shape);
    c.clip();
    if (this.crackSet?.for !== sp) this.crackSet = { for: sp, set: makeCracks(sp.shape, sp.radius, a.seed, sp.cracks) };
    const plain = specialKind(a) !== null;
    const pal = ASTEROID_PALETTES[a.type % ASTEROID_PALETTES.length];
    this.crackLayer = paintCracks(this.crackLayer, this.crackSet.set, sp.size, this.dpr, dmg, plain ? null : CRACK_GLOW[a.type % 6] ?? null, plain ? SPECIAL_CRACK : pal) ?? this.crackLayer;
    if (dmg * 12 >= 1 && this.crackLayer?.set === this.crackSet.set) c.drawImage(this.crackLayer.canvas, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
    if (a.tier === 2 && !mark && !a.golden) this.drawSheen(sp.size, a.seed, EPIC_SHEEN);
    if (a.tier === 3 && !mark) {
      this.drawSheen(sp.size, a.seed, LEGEND_SWEEP);
      this.drawSheen(sp.size, a.seed, LEGEND_SHEEN);
    }
    if (this.hitFlash > 0) {
      c.globalAlpha = this.hitFlash * 0.45;
      c.fillStyle = '#ffffff';
      c.fillRect(-sp.size, -sp.size, sp.size * 2, sp.size * 2);
      c.globalAlpha = 1;
    }
    c.restore();
    // crystals in front of the rock stay clear of the flash and cracks
    if (sp.front) c.drawImage(sp.front, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
    if (a.tier >= 1 && !mark && !a.golden) this.drawGlints(R, a.seed, GLINT_TINTS[a.tier], GLINT_EVERY[a.tier]);
    c.restore();
    this.hitFlash = Math.max(0, this.hitFlash - dt * 8);
    // a rock about to break sheds sparks (or ice motes) from its glowing cracks
    const glow = specialKind(a) === null ? CRACK_GLOW[a.type % 6] : null;
    if (glow && !this.lessFx()) this.crackSparks(R, 1 - Math.max(0, a.hp) / a.maxHp, glow, a.seed);
    if (this.game.arriveLeft <= 0) this.drawWeakSpot(dt, R, this.weakAngle(a.weakAngle));

    // health bar
    const bw = Math.max(BAR_MIN, R * 1.3);
    const bh = a.boss ? 16 : 13;
    const bx = this.ax - bw / 2;
    const by = this.ay - this.barOffset(a, R);
    this.barBelow = { x: this.ax, y: by + bh + 4 };
    const frac = Math.max(0, a.hp) / a.maxHp;
    c.fillStyle = INK;
    c.beginPath();
    c.roundRect(bx - 3, by - 3, bw + 6, bh + 6, 8);
    c.fill();
    c.fillStyle = '#3a2f5c';
    c.beginPath();
    c.roundRect(bx, by, bw, bh, 5);
    c.fill();
    c.fillStyle = frac > 0.5 ? (this.colourBlind ? '#5cc8ff' : '#6ee86e') : frac > 0.25 ? '#ffd23c' : '#ff5a5a';
    if (frac > 0) {
      c.beginPath();
      c.roundRect(bx, by, Math.max(bh, bw * frac), bh, 5);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.beginPath();
      c.roundRect(bx + 3, by + 2, Math.max(0, bw * frac - 6), bh * 0.3, 3);
      c.fill();
    }
    const label = mark ? mark.name.toUpperCase() : a.golden ? 'GOLDEN GIANT' : a.tier > 0 ? TIERS[a.tier].name.toUpperCase() : '';
    if (label) {
      c.font = `${(a.tier === 3 || mark || a.golden ? 22 : 18) * this.textScale}px 'Orbit Display', 'Arial Rounded MT Bold', sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'bottom';
      c.lineJoin = 'round';
      c.strokeStyle = INK;
      c.lineWidth = 6;
      c.strokeText(label, this.ax, by - 6);
      c.fillStyle = mark ? mark.color : a.golden ? RARITY.legendary.color : RARITY[TIERS[a.tier].id].color;
      c.fillText(label, this.ax, by - 6);
    }
  }

  // Rare, epic and legendary asteroids glow in their rarity colour; legendary ones pulse harder and shed sparks.
  private drawAura(dt: number, R: number, tier: number, colour?: string) {
    const c = this.c;
    const col = colour ?? RARITY[TIERS[tier].id].color;
    const pulse = this.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * (tier >= 3 ? 4 : 3));
    const rad = R * (1.2 + pulse * (tier >= 3 ? 0.18 : 0.1));
    const out = rad * 1.3;
    if (tier >= 3) {
      // legendary glow: an uneven field that turns and breathes, plus one lobe drifting
      // against it, so the edge keeps shifting instead of being a clean circle
      const t = this.reduceMotion ? 0 : this.time;
      const field = this.lumpySprite(tier, col);
      const k = out * 1.25 * (0.94 + 0.06 * Math.sin(t * 1.3));
      c.save();
      c.translate(this.ax, this.ay);
      c.rotate(t * 0.35);
      c.drawImage(field, -k, -k, k * 2, k * 2);
      c.restore();
      const a = 1.7 + t * 0.6;
      const k2 = out * (0.78 + 0.14 * Math.sin(t * 2.1 + 2.1));
      c.save();
      c.globalAlpha = 0.45;
      c.drawImage(this.auraSprite(tier, col), this.ax + Math.cos(a) * R * 0.22 - k2, this.ay + Math.sin(a * 1.3) * R * 0.18 - k2, k2 * 2, k2 * 2);
      c.restore();
    } else c.drawImage(this.auraSprite(tier, col), this.ax - out, this.ay - out, out * 2, out * 2);
    // legendary sparks: uneven bursts at scattered distances, each drifting off its own way.
    // SPARKS.front of them fly in front of the rock; the rest start at its edge, behind it.
    // with reduced motion they still twinkle but drift off at half speed
    if (tier >= 3 && dt > 0 && !this.lessFx() && Math.random() < SPARKS.chance) {
      const n = Math.random() < 0.2 ? 2 + Math.floor(Math.random() * 3) : 1;
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const front = Math.random() < SPARKS.front;
        const spread = Math.random() * Math.random();
        const d = R * (front ? 0.7 + spread * 0.9 : SPARKS.behindFrom + spread * SPARKS.behindSpread);
        const calm = this.reduceMotion ? 0.5 : 1;
        const speed = (8 + Math.random() * 30) * calm;
        const side = (Math.random() - 0.5) * 36 * calm;
        const life = 0.35 + Math.random() * 0.9;
        this.sparks.push({
          x: this.ax + Math.cos(ang) * d + (Math.random() - 0.5) * 10,
          y: this.ay + Math.sin(ang) * d + (Math.random() - 0.5) * 10,
          r: SPARKS.size[0] + Math.random() * (SPARKS.size[1] - SPARKS.size[0]), vr: 0, life, max: life,
          tw: SPARKS.twinkle[0] + Math.random() * (SPARKS.twinkle[1] - SPARKS.twinkle[0]), ph: Math.random() * 6.3,
          vx: Math.cos(ang) * speed - Math.sin(ang) * side, vy: Math.sin(ang) * speed + Math.cos(ang) * side,
          color: Math.random() < 0.55 ? col : '#ffffff',
          front,
        });
      }
    }
  }

  // Epic and Legendary: every few seconds a soft diagonal band of light sweeps across the rock (already
  // clipped to its outline). Each asteroid starts at its own point in the cycle.
  private drawSheen(size: number, seed: number, sh: Sheen) {
    const t = (((this.time - (sh.shift ?? 0) + (seed % 1000) / 1000 * sh.every) % sh.every) + sh.every) % sh.every;
    if (t > sh.sweep) return;
    const k = t / sh.sweep;
    const c = this.c;
    const span = size * 0.9;
    const x = -span + k * span * 2;
    c.save();
    c.rotate(-0.6);
    const fade = Math.sin(k * Math.PI);
    // a wide soft band in the rarity's tint, then a narrow bright white streak down its middle
    const band = size * sh.width;
    const glow = c.createLinearGradient(x - band, 0, x + band, 0);
    glow.addColorStop(0, `rgba(${sh.tint},0)`);
    glow.addColorStop(0.5, `rgba(${sh.tint},${(sh.glow * fade).toFixed(3)})`);
    glow.addColorStop(1, `rgba(${sh.tint},0)`);
    c.fillStyle = glow;
    c.fillRect(x - band, -size, band * 2, size * 2);
    const core = band * 0.28;
    const streak = c.createLinearGradient(x - core, 0, x + core, 0);
    streak.addColorStop(0, 'rgba(255,255,255,0)');
    streak.addColorStop(0.5, `rgba(255,255,255,${(sh.core * fade).toFixed(3)})`);
    streak.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = streak;
    c.fillRect(x - core, -size, core * 2, size * 2);
    c.restore();
  }

  // The rarity glints: one pops up at a new spot on the upper half every `period` seconds, and
  // for Legendary a smaller one half a cycle later (see GLINT).
  private drawGlints(R: number, seed: number, tint: { glow: string; edge: string }, every: { period: number; second: boolean }) {
    for (const [shift, scale] of every.second ? [[0, 1], [0.5, GLINT.second]] : [[0, 1]]) {
      const cyc = this.time / every.period + shift + (seed % 97) / 97;
      const n = Math.floor(cyc);
      const k = (cyc - n) * every.period / GLINT.flash;
      if (k >= 1) continue;
      // a spot on the rock's upper half, just inside its edge, different every cycle
      const h = Math.sin(n * 12.9898 + seed * 0.731 + shift * 78.2) * 43758.5453;
      const f = h - Math.floor(h);
      const ang = -Math.PI * (0.12 + f * 0.76);
      const d = R * (0.55 + 0.25 * ((f * 7.3) % 1));
      const p = Math.sin(k * Math.PI);
      this.drawGlint(Math.cos(ang) * d, Math.sin(ang) * d, R * GLINT.size * scale * (0.25 + p * 0.95), p, this.reduceMotion ? 0 : (k - 0.5) * 1.6, tint);
    }
  }

  // One glint: a halo, long thin flare rays, and a four-pointed star (`p` its brightness, 0 to 1).
  private drawGlint(x: number, y: number, s: number, p: number, spin: number, tint: { glow: string; edge: string }) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    const glow = c.createRadialGradient(0, 0, 0, 0, 0, s * 3.2);
    glow.addColorStop(0, `rgba(${tint.glow},${(0.25 + p * 0.5).toFixed(3)})`);
    glow.addColorStop(1, `rgba(${tint.glow},0)`);
    c.fillStyle = glow;
    c.beginPath();
    c.arc(0, 0, s * 3.2, 0, Math.PI * 2);
    c.fill();
    c.rotate(spin);
    c.globalAlpha = 0.35 + p * 0.65;
    // thin flare rays reaching past the star at full brightness
    c.fillStyle = 'rgba(255,255,255,0.75)';
    for (const r of [0, Math.PI / 2]) {
      c.save();
      c.rotate(r);
      c.beginPath();
      c.ellipse(0, 0, s * (1.6 + p * 2.2), s * 0.09, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    sparkle(c, 0, 0, s * 1.4, tint.edge);
    sparkle(c, 0, 0, s, '#ffffff');
    c.restore();
  }

  // A spark's look, drawn once per colour: a soft glow, a four-pointed star in the colour and a
  // white one inside it, filling a square three spark radii across each way.
  private sparkStar(color: string) {
    const hit = this.sparkStars[color];
    if (hit) return hit;
    const S = 48;
    const { c: img, g } = offscreen(S, S, this.dpr);
    const m = S / 2;
    const glow = g.createRadialGradient(m, m, 0, m, m, m);
    glow.addColorStop(0, 'rgba(255,255,255,0.9)');
    glow.addColorStop(0.18, color);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = 0.55;
    g.fillStyle = glow;
    g.fillRect(0, 0, S, S);
    g.globalAlpha = 1;
    sparkle(g, m, m, S * 0.22, color);
    sparkle(g, m, m, S * 0.12, '#ffffff');
    return (this.sparkStars[color] = img);
  }

  // Moves the sparks once a frame (on the pass behind the asteroid) and draws one layer.
  private drawSparks(dt: number, front: boolean) {
    if (!this.sparks.length) return;
    const c = this.c;
    for (const p of this.sparks) {
      if (dt) {
        p.r += p.vr * dt;
        p.vr *= Math.pow(0.92, dt * 60);
        p.x += p.vx! * dt;
        p.y += p.vy! * dt;
        p.life -= dt;
      }
      if (p.front !== front || p.life <= 0) continue;
      // grows in, twinkles, and shrinks away at the end of its life
      const k = p.life / p.max;
      const tw = 0.55 + 0.45 * Math.sin(this.time * p.tw + p.ph);
      const half = p.r * 3 * Math.min(1, (1 - k) * 6) * Math.min(1, k * 2.5) * (0.7 + 0.5 * tw);
      if (half < 0.5) continue;
      c.globalAlpha = Math.min(1, 0.6 + 0.4 * tw);
      c.drawImage(this.sparkStar(p.color), p.x - half, p.y - half, half * 2, half * 2);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    if (dt) prune(this.sparks, lives);
  }

  // A glowing cracked spot on the asteroid's lower edge. It lights up and gets a lock ring
  // when the ship is lined up, so steering towards it is easy to read.
  private drawWeakSpot(dt: number, R: number, angle: number) {
    const c = this.c;
    const x = this.ax + Math.sin(angle) * R * WEAK_SPOT.edgeRadius;
    const y = this.ay + Math.cos(angle) * R * WEAK_SPOT.edgeRadius;
    // lined up: the ship (whose drones' shots follow it in) or a drone on its own
    const on = this.game.weakAligned || this.game.weakBy[1] || this.game.weakBy[2];
    // ease towards the lined-up look (or back) instead of switching in one frame
    const step = dt / LOCK_FADE_S;
    this.lockMix = on ? Math.min(1, this.lockMix + step) : Math.max(0, this.lockMix - step);
    const m = this.lockMix * this.lockMix * (3 - 2 * this.lockMix);
    this.weakPulse += dt * (4 + 5 * m);
    const p = this.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.weakPulse);
    // the spot pops in each time it appears or moves, and the lock ring with it or when it comes on
    const a = this.game.asteroid;
    const key = `${a?.seed}:${a?.weakAngle}`;
    if (key !== this.spotKey) { this.spotKey = key; this.spotAt = this.time; }
    if (on && !this.lockWas) this.lockAt = this.time;
    this.lockWas = on;
    const spotPop = this.pop(this.time - this.spotAt);
    const ringPop = Math.min(spotPop, this.pop(this.time - this.lockAt));
    const r = R * WEAK_SPOT.spotRadius * (1 + p * 0.15) * spotPop;
    if (r <= 0.5) return;
    c.save();
    // halo behind the spot (bigger, stronger and warmer when lined up), the two looks crossfaded
    const halo = r + 3 + 10 + 12 * m;
    const glowA = 0.6 + 0.3 * m;
    if (m < 1) {
      c.globalAlpha = glowA * (1 - m);
      c.drawImage(this.glow('#ffd23c'), x - halo, y - halo, halo * 2, halo * 2);
    }
    if (m > 0) {
      c.globalAlpha = glowA * m;
      c.drawImage(this.glow('#ff8a3d'), x - halo, y - halo, halo * 2, halo * 2);
    }
    c.globalAlpha = 1;
    c.fillStyle = INK;
    c.beginPath();
    c.arc(x, y, r + 3, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = mixHex('#ffb43c', '#ff8a3d', m);
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.restore();
    c.fillStyle = '#fff6c9';
    c.beginPath();
    c.arc(x, y, r * 0.45, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a2 = i * Math.PI / 2 + 0.4;
      c.beginPath();
      c.moveTo(x + Math.cos(a2) * r * 0.5, y + Math.sin(a2) * r * 0.5);
      c.lineTo(x + Math.cos(a2) * r * 1.6, y + Math.sin(a2) * r * 1.6);
      c.stroke();
    }
    if (this.debug.hitArea) {
      c.save();
      c.setLineDash([4, 4]);
      c.strokeStyle = '#ff5ad6';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(x, y, R * WEAK_SPOT.hitRadius, 0, Math.PI * 2);
      c.stroke();
      const hit = this.shipImpact();
      c.setLineDash([]);
      c.fillStyle = on ? '#8dff8a' : '#ff5ad6';
      c.beginPath();
      c.arc(this.ax + hit.x, this.ay + hit.y, 4, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    if (on && ringPop > 0.02) {
      // both rings once the whole fleet's shots land on the spot, one while only one gun's do
      const total = 1 + this.flyingDrones;
      const onSpot = this.game.weakAligned ? total : (this.game.weakBy[1] ? 1 : 0) + (this.game.weakBy[2] ? 1 : 0);
      this.lockRings = total > 1 && onSpot === total ? 2 : 1;
      this.drawLock(x, y, (r / spotPop) * ringPop, this.lockRings, this.game.weakSpent());
    } else if (!on && m > 0.01) {
      // lock lost: the rings fade out with the spot's glow rather than vanishing
      this.drawLock(x, y, r / spotPop, this.lockRings, this.game.weakSpent(), m);
    }
  }

  // A pop-in scale for something that appeared `age` seconds ago: 0 to a slight overshoot and
  // back to 1 over POP_SECONDS (straight to 1 with reduced motion).
  private pop(age: number): number {
    if (this.reduceMotion || age >= POP_SECONDS) return 1;
    if (age <= 0) return 0;
    const k = age / POP_SECONDS - 1;
    return 1 + 2.7 * k * k * k + 1.7 * k * k;
  }

  // The lock ring round the weak spot while it's being hit: two rings of three arcs turning
  // opposite ways when the whole fleet is on it, the inner ring alone while just the ship or a
  // drone is. On a giant it turns from cyan to amber to red as the spot nears moving
  // (`spent` 0 to 1) and flashes over the last stretch. r is the spot's radius.
  private drawLock(x: number, y: number, r: number, rings: 1 | 2, spent: number, fade = 1) {
    const c = this.c;
    const t = this.reduceMotion ? 0 : this.time;
    const col = spent < LOCK_LATE
      ? mixHex(LOCK_COLS[0], LOCK_COLS[1], (spent - LOCK_WARN) / LOCK_FADE)
      : mixHex(LOCK_COLS[1], LOCK_COLS[2], (spent - LOCK_LATE) / LOCK_FADE);
    const flash = !this.reduceMotion && spent > LOCK_FLASH ? 0.55 + 0.45 * Math.cos(this.time * 18) : 1;
    c.save();
    c.translate(x, y);
    c.lineCap = 'round';
    c.globalAlpha = flash * fade;
    for (const [rad, dir] of ([[r * 2.1, 1], [r * 2.6, -1]] as const).slice(0, rings)) {
      c.save();
      c.rotate(t * LOCK_SPIN * dir + (dir < 0 ? Math.PI / 3 : 0));
      for (let i = 0; i < 3; i++) {
        const a0 = (i / 3) * Math.PI * 2;
        c.beginPath();
        c.arc(0, 0, rad, a0, a0 + LOCK_ARC);
        c.strokeStyle = INK; c.lineWidth = 7; c.stroke();
        c.strokeStyle = col; c.lineWidth = 3.5; c.stroke();
      }
      c.restore();
    }
    c.restore();
  }

  // Each chunk is painted once, when the rock breaks, into its own small picture (its crystals
  // with their glow, the rock's face cut to the chunk, the inked broken edge); every frame after
  // that only moves and turns the picture.
  private bakeShard(s: Shard, r: number) {
    const sp = this.shardSprite;
    if (!sp) return;
    let ext = r * 1.2 + 4;
    for (const pr of s.prisms) ext = Math.max(ext, Math.hypot(Math.cos(pr.a) * (pr.from + pr.len) - s.cx, Math.sin(pr.a) * (pr.from + pr.len) - s.cy) + pr.w + 14);
    ext = Math.ceil(ext);
    const k = this.dpr;
    const img = document.createElement('canvas');
    img.width = img.height = Math.ceil(ext * 2 * k);
    const c = img.getContext('2d');
    if (!c) return;
    c.scale(k, k);
    c.translate(ext, ext);
    const chunk = () => {
      c.beginPath();
      c.moveTo(s.pts[0][0], s.pts[0][1]);
      for (const [px, py] of s.pts) c.lineTo(px, py);
      c.closePath();
    };
    // the rock's own crystals that grew on this piece, where they grew, their bases hidden by it
    if (sp.crystalPal && s.prisms.length) {
      c.save();
      c.translate(-s.cx, -s.cy);
      c.shadowColor = sp.crystalPal.glow ?? sp.crystalPal.accent;
      c.shadowBlur = 10;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      for (const pr of s.prisms) drawPrism(c, pr.a, pr.from, pr.len, pr.w, sp.crystalPal);
      c.restore();
    }
    // the rock's own picture under the chunk (without the crystals in front of it, which would
    // be cut in half), kept inside the rock's outline
    c.save();
    chunk();
    c.clip();
    c.translate(-s.cx, -s.cy);
    blob(c, sp.shape);
    c.clip();
    c.drawImage(sp.body, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
    c.restore();
    // the broken edges are inked only inside the rock's outline (its own edge is already drawn)
    c.save();
    c.translate(-s.cx, -s.cy);
    blob(c, sp.shape);
    c.translate(s.cx, s.cy);
    c.clip();
    chunk();
    c.strokeStyle = INK;
    c.lineWidth = 3;
    c.lineJoin = 'round';
    c.stroke();
    c.restore();
    s.img = img;
    s.ext = ext;
  }

  private drawShards(dt: number) {
    if (!this.shardSprite) return;
    if (!this.shards.length) {
      const old = this.shardSprite;
      this.shardSprite = null;
      this.drop(old);
      return;
    }
    const c = this.c;
    for (const s of this.shards) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 260 * dt;
      s.rot += s.vr * dt;
      s.life -= dt;
      if (!s.img || !s.ext) continue;
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, s.life * 2));
      c.translate(s.x, s.y);
      c.rotate(s.rot);
      c.drawImage(s.img, -s.ext, -s.ext, s.ext * 2, s.ext * 2);
      c.restore();
    }
    prune(this.shards, (s) => s.life > 0 || (freeCanvas(s.img), false));
  }

  private drawBolts(dt: number) {
    const c = this.c;
    const d = this.dpr;
    let n = 0;
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      b.t += dt;
      if (b.t < 0) {
        this.bolts[n++] = b;
        continue;
      }
      // Bolts home in on the asteroid as it sways.
      if (!b.spent && (this.duel || this.game.asteroid || b.t <= dt)) {
        b.tx = this.ax + b.ox;
        b.ty = this.ay + b.oy;
      }
      const k = Math.min(1, b.t / b.dur);
      const x = b.x + (b.tx - b.x) * k;
      const y = b.y + (b.ty - b.y) * k;
      const ang = Math.atan2(b.ty - b.y, b.tx - b.x);
      const spr = this.boltSprite(b.tap, b.drone, b.tint);
      const cos = Math.cos(ang) * d;
      const sin = Math.sin(ang) * d;
      c.setTransform(cos, sin, -sin, cos, (x + this.offX) * d, (y + this.offY) * d);
      c.drawImage(spr.img, -spr.w / 2, -spr.h / 2, spr.w, spr.h);
      if (k >= 1) this.impact(b);
      else this.bolts[n++] = b;
    }
    this.bolts.length = n;
    c.setTransform(d, 0, 0, d, this.offX * d, this.offY * d);
  }

  private impact(b: Bolt) {
    if (!b.spent) {
      this.hitFlash = Math.max(this.hitFlash, b.tap ? 1 : 0.5);
      this.wobble = Math.max(this.wobble, b.tap ? 1 : 0.5);
    }
    // in orbit only a breaking asteroid shakes the view; in a raid every hit does
    if (this.opts.shake && this.duel) this.shake = Math.max(this.shake, b.tap ? 4 : 2);
    this.bursts.push({ x: b.tx, y: b.ty, life: 0.16, size: b.weak || b.tap ? 8 : 6, color: b.drone ? '#c9f6ff' : '#ffe08a' });
    const a = this.game.asteroid;
    // a ship throws sparks where a rock throws chips of itself
    const pal = this.duel ? { light: '#fff6c9', base: '#ffb36b' } : this.chipPal ?? ASTEROID_PALETTES[(a?.type ?? 0) % ASTEROID_PALETTES.length];
    if (this.duel) {
      const u = this.duel.units[this.duel.focus];
      if (u) u.flash = 1;
    }
    for (let i = 0; i < (b.tap ? 5 : 3); i++) this.chip(b.tx, b.ty, i % 2 ? pal.light : pal.base, 140);
    if (!b.quiet && this.showNumber(b.drone) && this.clean()) this.tally(b.drone, b.damage);
    else if (!b.quiet && this.floaters.length < 40 && this.showNumber(b.drone)) {
      this.floaters.push({
        x: b.tx + (Math.random() - 0.5) * 30, y: b.ty - 10, vy: -55 - Math.random() * 30,
        text: fmt(b.damage), life: 0.8, kind: b.drone ? 'drone' : b.tap ? 'tap' : 'ship', weak: b.weak,
      });
    }
  }

  private showNumber(drone: boolean) {
    const n = this.opts.numbers;
    return n === 'all' || (n === 'mine' && !drone) || (n === 'drones' && drone);
  }

  // Rebuilds the ship and drone art when the skin, pilot or drone count changes.
  private refreshSprites() {
    const s = this.game.s;
    const key = `${s.shipSkin}:${s.pilot}:${this.shipScale()}`;
    if (key !== this.shipKey) {
      freeCanvas(this.ship?.canvas);
      this.ship = makeShip(s.shipSkin, s.pilot, this.shipScale(), this.dpr, true);
      this.shipKey = key;
    }
    for (let i = 0; i < 2; i++) {
      const dk = i < s.drones ? `${s.droneSkin}:${this.shipScale()}` : '';
      if (dk !== this.droneKeys[i]) {
        freeCanvas(this.droneSprites[i]?.canvas);
        this.droneSprites[i] = dk ? makeDrone(s.droneSkin, this.shipScale(), this.dpr, i === 0, true) : null;
        this.droneKeys[i] = dk;
        this.wings[i].x = -1;
      }
    }
    const fit = `${this.shipKey}|${this.droneKeys.join('|')}`;
    if (fit !== this.fitKey) {
      this.fitKey = fit;
      this.fitDrones();
    }
  }

  // The angle that points a ship's nose straight at the asteroid (or up the field when there is
  // none), so bolts leave the barrel in the direction it faces. Kept short of pointing backwards
  // so the turn never flips the long way round.
  private aimAt(fromX: number, fromY: number) {
    const tx = this.duel || this.game.asteroid ? this.ax : this.w / 2;
    const ty = this.duel || this.game.asteroid ? this.ay : this.area().top;
    return Math.max(-2.6, Math.min(2.6, Math.atan2(tx - fromX, fromY - ty)));
  }

  private drawShip(dt: number) {
    this.refreshSprites();
    if (!this.ship) return;
    const c = this.c;
    const sh = this.ship;
    // a ship shot down in a duel is gone, but its drones fight on
    const down = !!this.duel?.mineDead[0];
    const scale = this.shipScale();
    const follow = Math.min(1, dt * 8);
    const vx = (this.aimX - this.shipX) * follow;
    this.shipX += vx;
    this.shipY += (this.aimY - this.shipY) * follow;
    // cards sliding back up: the fleet is carried ahead of them, never caught by them
    if (this.sliding > 0 && !this.duel) {
      const a = this.area();
      if (a.slide !== undefined) this.shipY = Math.min(this.shipY, a.slide - 70 * scale + 10);
    }
    // the asteroid can sway or grow towards the ship: the fleet backs off to keep its distance
    this.clampShip();
    this.shipY = Math.max(this.shipY, this.clearOfRock(this.shipX, 0, this.shipReach()));

    // Always turn to face the asteroid; bank a little when moving sideways.
    this.aim += (this.aimAt(this.shipX, this.shipY) - this.aim) * Math.min(1, dt * 10);
    const bank = Math.max(-0.25, Math.min(0.25, vx * 0.04));
    const bob = this.shipBob();
    this.recoil = Math.max(0, this.recoil - dt * 10);

    // Lined up on the weak spot? The game reads this when it fires.
    const a = this.duel ? null : this.game.asteroid;
    if (a && this.game.arriveLeft <= 0) {
      const hit = this.shipImpact();
      const spot = this.weakSpotPoint(this.weakAngle(a.weakAngle));
      this.weakDistance = Math.hypot(hit.x - spot.x, hit.y - spot.y) / (this.ar || 1);
      this.game.weakAligned = this.weakDistance <= WEAK_SPOT.hitRadius;
      // each drone whose own shots land on the spot gets the bonus too, wherever the ship is
      this.flyingDrones = 0;
      for (let i = 1; i <= 2; i++) {
        const fly = i <= this.game.s.drones && this.game.s.slots[i] !== null;
        if (fly) this.flyingDrones++;
        const wg = fly ? this.wings[i - 1] : undefined;
        const dh = wg ? this.edgePoint(wg.x, wg.y) : null;
        this.game.weakBy[i] = !!dh && Math.hypot(dh.x - spot.x, dh.y - spot.y) / (this.ar || 1) <= WEAK_SPOT.hitRadius;
      }
    } else {
      this.game.weakAligned = false;
      this.game.weakBy = [false, false, false];
      this.weakDistance = Infinity;
    }

    if (!down) this.drawShipAura(dt, scale);
    this.drawDrones(dt, scale);
    this.drawBeams(dt);
    if (down) return;

    c.save();
    c.translate(this.shipX, this.shipY + bob);
    c.rotate(this.aim);
    c.translate(0, this.recoil * 5);
    this.bankSquash = 1 - Math.abs(bank) * 0.5;
    // a legendary ship's glow sits behind everything else, its engine flames included
    c.save();
    c.scale(this.bankSquash, 1);
    this.drawCrownLight(scale);
    c.restore();
    this.flames(sh.engines, scale, SHIP_SKINS.find((k) => k.id === this.game.s.shipSkin)?.rarity === 'legendary');
    // the muzzle flash sits behind the barrels; the Eon Laser has none, its beam is the flash
    if (this.recoil > 0.6 && SHIP_SKINS.find((k) => k.id === this.game.s.shipSkin)?.method !== 'laser') {
      c.globalAlpha = (this.recoil - 0.6) * 2.5;
      sh.barrels.forEach((bx, i) => sparkle(c, bx, sh.noseY + sh.setback[i] - 4, 7, '#fff6c9'));
      c.globalAlpha = 1;
    }
    c.save();
    c.scale(this.bankSquash, 1);
    c.drawImage(sh.canvas, -sh.w / 2, -sh.h * 0.55, sh.w, sh.h);
    this.drawCrownLight(scale, 'front');
    // wingtip lights blink in the ship's rarity colour (green for common)
    const on = Math.sin(this.time * 4) > 0;
    const rarity = SHIP_SKINS.find((k) => k.id === this.game.s.shipSkin)?.rarity ?? 'common';
    const lit = rarity === 'common' ? '#6ee86e' : RARITY[rarity].color;
    for (const side of [-1, 1]) {
      c.fillStyle = on ? lit : '#55606d';
      c.beginPath();
      c.arc(side * 56 * scale, 29 * scale, 2.6 * scale + 0.5, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    c.restore();
  }

  // The legendary ships' light behind the hull, breathing in size and brightness: Celestine's
  // gem ring, Solar Crown's corona with turning rays, Void Monarch's dark eclipse ring.
  private drawCrownLight(scale: number, half: 'back' | 'front' = 'back') {
    const kind = AURAS[this.game.s.shipSkin];
    if (!kind || (half === 'front' && kind !== 'celestine')) return;
    const c = this.c;
    const t = this.time;
    const p = this.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.2);
    c.save();
    c.scale(scale, scale);
    if (kind === 'celestine') {
      const k = 0.93 + 0.13 * p;
      // Celestine's ring circles the hull: its far half behind the ship, its near half in front.
      // It turns slowly and rocks from its resting lean to the same lean the other way and back.
      const tilt = HALO_TILT * Math.cos(t * 0.9);
      // the glow behind it swells and shrinks a little on its own slow loop, in every mode
      const ball = Math.sin(t * (this.reduceMotion ? 1.2 : 1.8));
      drawHalo(c, '#ffd27a', k, 0.5 + 1.8 * p, half, t, t * 0.45, tilt, ball);
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = hexA('#ffd27a', (0.12 + 0.4 * p) * (half === 'front' ? HALO_FRONT_ALPHA : 1));
      c.lineWidth = 7 + 5 * p;
      c.beginPath();
      c.ellipse(0, 4, 54 * k, 17 * k, tilt, half === 'front' ? 0 : Math.PI, half === 'front' ? Math.PI : Math.PI * 2);
      c.stroke();
    } else if (kind === 'solar') {
      const k = 0.92 + 0.14 * p;
      const r = 50 * k;
      c.globalCompositeOperation = 'lighter';
      const g = c.createRadialGradient(0, -2, r * 0.3, 0, -2, r * 1.35);
      g.addColorStop(0, hexA('#fff1a8', 0.1 + 0.22 * p));
      g.addColorStop(0.6, hexA('#ffb43c', 0.12 + 0.2 * p));
      g.addColorStop(1, 'rgba(255,122,42,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, -2, r * 1.35, 0, Math.PI * 2);
      c.fill();
      const spin = this.reduceMotion ? 0 : t * 0.35;
      c.fillStyle = hexA('#ffc93c', 0.16 + 0.3 * p);
      for (let i = 0; i < 12; i++) {
        const a = spin + (i / 12) * Math.PI * 2;
        // each ray reaches out and draws back on its own slow beat, like sunlight flaring
        const beat = this.reduceMotion ? 0 : Math.sin(t * RAY_SPEED[i] + i * 2.39);
        const len = r * ((i % 2 ? 1.25 : 1.45) + 0.16 * beat);
        // a rounded inner end, so each ray grows out of the ring instead of starting on a point
        c.beginPath();
        c.moveTo(Math.cos(a - 0.07) * r * 0.9, -2 + Math.sin(a - 0.07) * r * 0.9);
        c.lineTo(Math.cos(a) * len, -2 + Math.sin(a) * len);
        c.lineTo(Math.cos(a + 0.07) * r * 0.9, -2 + Math.sin(a + 0.07) * r * 0.9);
        c.quadraticCurveTo(Math.cos(a) * r * 0.78, -2 + Math.sin(a) * r * 0.78, Math.cos(a - 0.07) * r * 0.9, -2 + Math.sin(a - 0.07) * r * 0.9);
        c.fill();
      }
      c.strokeStyle = hexA('#ffe9a8', 0.3 + 0.55 * p);
      c.lineWidth = 2.5 + 2 * p;
      c.beginPath();
      c.arc(0, -2, r, 0, Math.PI * 2);
      c.stroke();
    } else {
      // soft rings with streaks of light spiralling in through them, like matter falling into a
      // black hole: each streak starts just outside the ring, curls inward as it fades, then starts again
      const still = this.reduceMotion;
      const drift = still ? 0.5 : 0.5 + 0.3 * Math.sin(t * 0.7) + 0.2 * Math.sin(t * 1.9 + 1.3);
      const r = 50 * (0.94 + 0.08 * drift);
      // now and then the darkness swells back in and ebbs away: a slow wave cubed, so it spends
      // most of its time low and rises smoothly, with a wobble so no two swells are alike
      const dark = still ? 0.4 : Math.pow(0.5 + 0.5 * Math.sin(t * 0.8 + 0.6 * Math.sin(t * 0.31)), 3);
      const g = c.createRadialGradient(0, -2, r * (0.4 - 0.15 * dark), 0, -2, r * 1.3);
      g.addColorStop(0, 'rgba(21,19,46,0)');
      g.addColorStop(0.45, hexA('#15132e', 0.15 + 0.13 * drift + 0.32 * dark));
      g.addColorStop(1, 'rgba(21,19,46,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, -2, r * 1.3, 0, Math.PI * 2);
      c.fill();
      // the dark ring eases in with it
      c.strokeStyle = hexA('#0d0c20', 0.6 * dark);
      c.lineWidth = 3 + 4 * dark;
      c.beginPath();
      c.arc(0, -2, r, 0, Math.PI * 2);
      c.stroke();
      c.globalCompositeOperation = 'lighter';
      const b1 = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.7);
      const b2 = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.6 + 1);
      c.strokeStyle = hexA('#9b8cff', 0.1 + 0.24 * b1);
      c.lineWidth = 2 + 1.2 * b1;
      c.beginPath();
      c.arc(0, -2, r, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = hexA('#8ef0ff', 0.06 + 0.2 * b2);
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(0, -2, r - 4, 0, Math.PI * 2);
      c.stroke();
      c.lineCap = 'round';
      for (const [i, sw] of VOID_SWIRL.entries()) {
        // 0 to 1 over the streak's fall, each on its own clock
        const fall = still ? 0.4 : (t / (2.2 + i * 0.37) + i * 0.29) % 1;
        const spin = sw.at + (still ? 0 : t * sw.speed) + fall * 1.6;
        const rr = r * (1.18 - 0.6 * fall);
        // fades in, then out as it nears the middle, so it never sits on a ring at full strength
        const glow = Math.sin(Math.PI * fall) * (0.75 + 0.25 * Math.sin(t * sw.beat + i));
        const len = sw.len * (1 - 0.45 * fall);
        for (const [w, al] of [[4, 0.08], [1.4, 0.36]] as [number, number][]) {
          c.strokeStyle = hexA(sw.col, al * glow);
          c.lineWidth = w * (1 - 0.4 * fall);
          c.beginPath();
          c.ellipse(0, -2, rr, rr * 0.92, 0, spin, spin + len);
          c.stroke();
        }
      }
    }
    c.restore();
  }

  // Side engine pods burn a small yellow-orange flame (blue on a Legendary drone).
  private podFlames(exhausts: [number, number][], scale: number, seed: number, blue = false) {
    const c = this.c;
    const [outer, core] = blue ? FLAME.blue : FLAME.pod;
    for (const [ex, ey] of exhausts) {
      const fl = (9 + Math.sin(this.time * 34 + ex + seed) * 2.5 + Math.random() * 2.5) * scale;
      const layers: [number, number, string][] = [[3.6, 1.9, INK], [2.6, 1.6, outer], [1.2, 0.9, core]];
      for (const [wdt, len, col] of layers) {
        c.beginPath();
        c.moveTo(ex - wdt * scale, ey);
        c.quadraticCurveTo(ex, ey + fl * len, ex + wdt * scale, ey);
        c.closePath();
        c.fillStyle = col;
        c.fill();
      }
    }
  }

  // `blue`: a Legendary ship or drone's blue flame
  private flames(engines: [number, number][], scale: number, blue = false) {
    const c = this.c;
    const [outer, core] = blue ? FLAME.blue : FLAME.warm;
    for (const [ex, ey] of engines) {
      const big = ex === 0 ? 1 : 0.8;
      const fl = (22 + Math.sin(this.time * 30 + ex) * 5 + Math.random() * 5) * scale * big;
      const layers: [number, number, string][] = [[7, 2.2, INK], [5, 1.9, outer], [2.5, 1.1, core]];
      for (const [wdt, len, col] of layers) {
        c.beginPath();
        c.moveTo(ex - wdt * scale * big, ey);
        c.quadraticCurveTo(ex, ey + fl * len, ex + wdt * scale * big, ey);
        c.closePath();
        c.fillStyle = col;
        c.fill();
      }
    }
  }

  // Legendary ships shed a themed aura: Solar Crown throws off embers and licks of flame, Void Monarch
  // draws dark wisps and stray starlight into itself, Celestine drifts in sparkles.
  private drawShipAura(dt: number, scale: number) {
    const kind = AURAS[this.game.s.shipSkin];
    const c = this.c;
    if (kind) {
      this.auraIn -= dt;
      const cap = this.game.s.settings.eco ? 20 : 40;
      while (this.auraIn <= 0) {
        this.auraIn += (this.game.s.settings.eco ? 2 : 1) * (kind === 'void' ? 0.04 : 0.05);
        if (this.aura.length >= cap) continue;
        const a = Math.random() * Math.PI * 2;
        const x = this.shipX;
        const y = this.shipY - 10 * scale;
        if (kind === 'solar') {
          // embers lift off the hull and drift upward; now and then a small lick of flame
          const flare = Math.random() < 0.25;
          const r = (18 + Math.random() * 26) * scale;
          this.aura.push({ kind, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 1.3, vx: Math.cos(a) * 14 * scale, vy: (-22 - Math.random() * 26) * scale, life: 1, age: 0.9 + Math.random() * 0.7, size: (flare ? 4.6 : 2 + Math.random() * 2.4) * scale, spin: a, form: flare ? 1 : 0 });
        } else if (kind === 'void') {
          // half are smoky wisps trailing behind, half are motes of light pulled in from outside
          const wisp = Math.random() < 0.5;
          const r = (wisp ? 14 + Math.random() * 22 : 62 + Math.random() * 20) * scale;
          this.aura.push({ kind, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * (wisp ? 1.4 : 1), vx: wisp ? (Math.random() - 0.5) * 8 * scale : 0, vy: wisp ? (16 + Math.random() * 18) * scale : 0, life: 1, age: wisp ? 1.3 + Math.random() * 0.8 : 1.1 + Math.random() * 0.5, size: (wisp ? 10 + Math.random() * 9 : 1.6 + Math.random() * 1.5) * scale, spin: a, form: wisp ? 0 : 1 });
        } else {
          // sparkles hang around the ship, twinkle and sink slowly
          const r = (20 + Math.random() * 46) * scale;
          this.aura.push({ kind, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 1.2, vx: (Math.random() - 0.5) * 6 * scale, vy: (5 + Math.random() * 9) * scale, life: 1, age: 0.9 + Math.random() * 0.9, size: (1.6 + Math.random() * 2.8) * scale, spin: Math.random() * 6, form: Math.floor(Math.random() * 3) });
        }
      }
    }
    if (!this.aura.length) return;
    c.save();
    for (const p of this.aura) {
      p.life -= dt / p.age;
      if (p.life <= 0) continue;
      const t = 1 - p.life;
      // fades in fast, out slowly
      const fade = Math.min(1, t * 6) * Math.min(1, p.life * 1.6);
      if (p.kind === 'void' && p.form === 1) {
        // pulled toward the ship on a tightening spiral
        const dx = this.shipX - p.x;
        const dy = this.shipY - 10 * scale - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const pull = (40 + t * 120) * scale;
        p.x += ((dx / d) * pull - (dy / d) * pull * 0.7) * dt;
        p.y += ((dy / d) * pull + (dx / d) * pull * 0.7) * dt;
        if (d < 14 * scale) p.life = 0;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      if (p.kind === 'solar') {
        p.vx *= 1 - dt * 1.5;
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = fade * 0.9;
        if (p.form === 1) {
          // a teardrop of flame, point up, that flickers and shrinks as it rises
          const r = p.size * (1 - t * 0.6) * (0.9 + 0.1 * Math.sin(this.time * 30 + p.spin));
          for (const [k, col] of [[1, '#ff8a2a'], [0.55, '#ffe9a8']] as [number, string][]) {
            const rr = r * k;
            const by = p.y + (1 - k) * r * 0.5;
            c.fillStyle = col;
            c.beginPath();
            c.moveTo(p.x, by - rr * 2.4);
            c.bezierCurveTo(p.x + rr * 0.5, by - rr * 1.2, p.x + rr, by - rr * 0.3, p.x + rr, by);
            c.arc(p.x, by, rr, 0, Math.PI);
            c.bezierCurveTo(p.x - rr, by - rr * 0.3, p.x - rr * 0.5, by - rr * 1.2, p.x, by - rr * 2.4);
            c.fill();
          }
        } else {
          c.fillStyle = t < 0.35 ? '#fff6d0' : t < 0.7 ? '#ffc93c' : '#ff7a2a';
          c.beginPath();
          c.arc(p.x, p.y, p.size * (1 - t * 0.5), 0, Math.PI * 2);
          c.fill();
        }
      } else if (p.kind === 'void') {
        c.globalCompositeOperation = p.form === 1 ? 'lighter' : 'source-over';
        if (p.form === 1) {
          c.globalAlpha = fade;
          c.fillStyle = t > 0.6 ? '#9b8cff' : '#8ef0ff';
          c.beginPath();
          c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          c.fill();
        } else {
          const r = p.size * (0.7 + t * 0.9);
          c.globalAlpha = fade;
          c.drawImage(this.voidPuff(), p.x - r, p.y - r, r * 2, r * 2);
        }
      } else {
        c.globalCompositeOperation = 'source-over';
        const tw = 0.6 + 0.4 * Math.sin(this.time * 9 + p.spin);
        c.globalAlpha = fade * tw;
        const col = p.form === 0 ? '#ffffff' : p.form === 1 ? '#ffd27a' : '#ff9ae0';
        if (p.size > 2.3 * scale) sparkle(c, p.x, p.y, p.size * 0.9 * tw, col);
        else {
          c.fillStyle = col;
          c.beginPath();
          c.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    c.restore();
    prune(this.aura, lives);
  }

  // Drones fly in formation either side of the ship, a little behind, and aim for themselves.
  // The Sentinel's gold ring, turning around the drone (drawn in the drone's own space).
  private sentinelRing(half: 'back' | 'front', scale: number, mirror: boolean) {
    const c = this.c;
    c.save();
    c.scale(scale, scale);
    c.lineJoin = 'round';
    orbitRing(c, half, mirror, this.time * 1.1);
    c.restore();
  }

  // A soft round light in one colour, painted once and scaled from there.
  private softGlows: Record<string, HTMLCanvasElement> = {};
  private softGlow(col: string): HTMLCanvasElement {
    const hit = this.softGlows[col];
    if (hit) return hit;
    const S = 64;
    const img = document.createElement('canvas');
    img.width = img.height = S;
    const g = img.getContext('2d')!;
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, col);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return (this.softGlows[col] = img);
  }

  // The Seraph's light behind it: a glow that breathes slowly.
  private seraphGlow(scale: number, i: number, col: string) {
    const c = this.c;
    const r = 46 * scale;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = SERAPH_SHINE.glow + (this.reduceMotion ? 0 : SERAPH_SHINE.breathe * Math.sin(this.time * 1.7 + i * 1.3));
    c.drawImage(this.softGlow(col), -r, -r, r * 2, r * 2);
    c.restore();
  }

  // Sparkles that come and go round the Seraph, each rising a little as it fades. Half as many in
  // Eco mode, none with reduced motion.
  private seraphSparkles(scale: number, i: number) {
    if (this.reduceMotion) return;
    const c = this.c;
    const step = this.game.s.settings.eco ? 2 : 1;
    SERAPH_SHINE.spots.forEach(([x, y], k) => {
      if (k % step) return;
      const u = (this.time / SERAPH_SHINE.every + k * 0.37 + i * 0.5) % 1;
      const tw = Math.sin(u * Math.PI);
      if (tw < 0.08) return;
      const s = (1 + (k % 3) * 0.45) * scale * tw;
      c.globalAlpha = tw;
      sparkle(c, x * scale, (y - u * SERAPH_SHINE.rise) * scale, s * 1.5, k % 2 ? '#ffd766' : '#fff6d0');
      sparkle(c, x * scale, (y - u * SERAPH_SHINE.rise) * scale, s, '#ffffff');
    });
    c.globalAlpha = 1;
  }

  // The Sentinel's dark air, behind it: a haze, wisps of smoke trailing back and motes of light
  // drawn in on a spiral. With reduced motion only the haze shows.
  private sentinelDark(scale: number, i: number) {
    const c = this.c;
    const D = SENTINEL_DARK;
    const puff = this.voidPuff();
    c.save();
    const hr = (38 + (this.reduceMotion ? 0 : Math.sin(this.time * 1.5 + i) * 2.5)) * scale;
    c.globalAlpha = D.haze;
    c.drawImage(puff, -hr, -hr, hr * 2, hr * 2);
    if (!this.reduceMotion) {
      const step = this.game.s.settings.eco ? 2 : 1;
      for (let k = 0; k < D.wisps; k += step) {
        const u = (this.time / D.wispLoop + k / D.wisps + i * 0.4) % 1;
        const r = (8 + u * 9) * scale;
        c.globalAlpha = Math.sin(u * Math.PI) * 0.6;
        c.drawImage(puff, Math.sin(k * 2.1 + i) * 15 * scale - r, (8 + u * 34) * scale - r, r * 2, r * 2);
      }
      c.globalCompositeOperation = 'lighter';
      for (let k = 0; k < D.motes; k += step) {
        const u = (this.time / D.moteLoop + k / D.motes + i * 0.3) % 1;
        const ang = k * 2.513 + u * 4.2 * (i ? 1 : -1);
        const rad = (D.from - (D.from - D.to) * u) * scale;
        c.globalAlpha = Math.min(1, u * 5) * Math.min(1, (1 - u) * 2.5);
        c.fillStyle = u > 0.6 ? '#9b8cff' : '#8ef0ff';
        c.beginPath();
        c.arc(Math.cos(ang) * rad, Math.sin(ang) * rad, (1 + (k % 2) * 0.5) * scale, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }

  // The Halo Warden's halo and glow behind it: the notches turn, light runs round the ring, its
  // gems bob and the glow pulses. With reduced motion it is drawn still.
  private wardenLight(scale: number, mirror: boolean) {
    const c = this.c;
    const art = DRONE_ART[this.game.s.droneSkin];
    const t = this.reduceMotion ? 0 : this.time;
    c.save();
    c.scale(scale, scale);
    c.lineJoin = 'round';
    wardenHalo(c, art, (mirror ? -t : t) * WARDEN_HALO.turn, t * WARDEN_HALO.bob, this.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * WARDEN_HALO.pulse));
    c.restore();
  }

  // The Seraph's diamonds, circling its barrel once every `SERAPH_TURN` seconds.
  private seraphOrbit(half: 'back' | 'front', scale: number, mirror: boolean) {
    const c = this.c;
    c.save();
    c.scale(scale, scale);
    c.lineJoin = 'round';
    seraphGems(c, half, mirror, (this.time / SERAPH_TURN) * Math.PI * 2);
    c.restore();
  }

  private drawDrones(dt: number, scale: number) {
    const c = this.c;
    for (let i = 0; i < 2; i++) {
      const sp = this.droneSprites[i];
      if (!sp || this.duel?.mineDead[i + 1]) continue;
      const wg = this.wings[i];
      // at a screen edge the drone tucks in behind the ship instead of flying off screen
      const { x: hx, y: hy } = this.droneHome(i, this.shipX, this.shipY);
      if (wg.x < 0) {
        wg.x = hx;
        wg.y = hy + 80;
      }
      const lag = Math.min(1, dt * 5);
      wg.x += (hx - wg.x) * lag;
      wg.y += (hy - wg.y) * lag;
      // never into the rock, even while catching up or as the asteroid sways
      wg.y = Math.max(wg.y, this.clearOfRock(wg.x, 0, this.droneReach(i)));
      wg.aim += (this.aimAt(wg.x, wg.y) - wg.aim) * Math.min(1, dt * 10);
      wg.recoil = Math.max(0, wg.recoil - dt * 10);
      const bob = this.droneBob(i);
      c.save();
      c.translate(wg.x, wg.y + bob);
      c.rotate(wg.aim);
      c.translate(0, wg.recoil * 4);
      const blue = DRONE_SKINS.find((k) => k.id === this.game.s.droneSkin)?.rarity === 'legendary';
      this.flames([[-8 * scale, 16 * scale], [8 * scale, 16 * scale]], scale * 0.6, blue);
      this.podFlames(sp.exhausts, scale, i, blue);
      const art = DRONE_ART[this.game.s.droneSkin];
      const ring = art?.style === 'sentinel';
      const gems = art?.style === 'seraph';
      if (art?.style === 'warden') this.wardenLight(scale, i === 0);
      if (ring) {
        this.sentinelDark(scale, i);
        this.sentinelRing('back', scale, i === 0);
      }
      if (gems) {
        this.seraphGlow(scale, i, art.accent);
        this.seraphOrbit('back', scale, i === 0);
      }
      c.drawImage(sp.canvas, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
      if (ring) this.sentinelRing('front', scale, i === 0);
      if (gems) {
        this.seraphOrbit('front', scale, i === 0);
        this.seraphSparkles(scale, i);
      }
      c.restore();
      // side pods puff a little smoke that trails behind as the fleet flies on
      for (const [ex, ey] of sp.exhausts) {
        if (this.reduceMotion || Math.random() > dt * 9) continue;
        const cos = Math.cos(wg.aim);
        const sin = Math.sin(wg.aim);
        const ly = ey + 6 * scale + wg.recoil * 4;
        this.puff({ x: wg.x + ex * cos - ly * sin, y: wg.y + bob + ex * sin + ly * cos, r: 1.4 * scale + 0.6, vr: 7, vx: (Math.random() - 0.5) * 10, vy: 55, life: 0.55, max: 0.55, color: '#d9d4ee', soft: true });
      }
    }
  }

  // Shows the damage a beam has done since its last number, and starts counting again.
  private beamNumber(i: number, x: number, y: number) {
    const b = this.beams[i];
    if (this.showNumber(i !== 0) && this.clean()) this.tally(i !== 0, b.acc);
    else if (this.showNumber(i !== 0)) this.floaters.push({ x: x + (Math.random() - 0.5) * 20, y: y - 14, vy: -60, text: fmt(b.acc), life: 0.8, kind: i === 0 ? 'ship' : 'drone', weak: b.weak });
    b.acc = 0;
    b.accT = 0;
  }

  private drawBeams(dt: number) {
    const c = this.c;
    for (let i = 0; i < 3; i++) {
      const b = this.beams[i];
      if (b.until < this.time) {
        b.acc = 0;
        b.accT = 0;
        b.fat = 1;
        b.on = false;
        continue;
      }
      const m = this.muzzle(i);
      const goal = this.beamTarget(i, m.x, m.y, b.weak);
      // a new beam starts on its target; after that it glides when the target changes
      const k = !b.on || this.reduceMotion ? 1 : Math.min(1, dt * 14);
      b.ox += (goal.x - b.ox) * k;
      b.oy += (goal.y - b.oy) * k;
      b.on = true;
      const off = { x: b.ox, y: b.oy };
      // the tip travels from the barrel to the rock when the beam switches on
      const reach = this.reduceMotion ? 1 : Math.min(1, (this.time - b.from) / BEAM_REACH);
      const tx = m.x + (this.ax + off.x - m.x) * reach;
      const ty = m.y + (this.ay + off.y - m.y) * reach;
      // sparks, the beam's shimmer and its damage numbers all keep pace with how often it hits
      const pace = this.game.boost('rate');
      const wob = this.reduceMotion ? 0 : Math.sin(this.time * 40 * pace) * 1.5;
      // The ship's Eon Laser takes its ship's colours (BEAM_THEMES); drones' beams keep the drones' blue.
      const theme = i === 0 ? BEAM_THEMES[this.game.s.shipSkin] ?? BEAM_THEMES.solar : DRONE_BEAM;
      const col = theme.glow;
      c.save();
      const target = b.burstUntil > this.time ? 1.8 : 1;
      b.fat += (target - b.fat) * Math.min(1, dt * (this.reduceMotion ? 30 : target > b.fat ? 10 : 7));
      // drones' beams are a quarter thinner than the ship's
      const fat = b.fat * (i === 0 ? 1 : 0.75);
      // the glow is two wide, faint strokes under the beam
      // Every beam's rounded end starts half a beam ahead of the barrel: the back of the curve,
      // black outline and all, touches the tip and nothing wraps behind it, however thick it gets.
      const ang = Math.atan2(ty - m.y, tx - m.x);
      // the ship's muzzle point is the top of its lens, and its beam starts on the lens itself
      const lead = Math.max(0, Math.min(Math.hypot(tx - m.x, ty - m.y), ((16 + wob) * fat) / 2 - (i === 0 ? SHIP_BEAM_TUCK : 0)));
      const sx = m.x + Math.cos(ang) * lead;
      const sy = m.y + Math.sin(ang) * lead;
      // the faint glow is wider than the beam, so it fades in from nothing at the barrel tip to
      // full strength a glow's width ahead, instead of spilling back over the ship or drone
      const fadeLen = (26 + wob) * fat;
      const fade = c.createLinearGradient(m.x, m.y, m.x + Math.cos(ang) * fadeLen, m.y + Math.sin(ang) * fadeLen);
      fade.addColorStop(0, hexA(col, 0));
      fade.addColorStop(0.35, hexA(col, 0.45));
      fade.addColorStop(1, col);
      c.fillStyle = fade;
      for (const [w, a] of [[(40 + wob) * fat, 0.12], [(26 + wob) * fat, 0.22]]) {
        c.globalAlpha = a;
        beamShape(c, sx, sy, tx, ty, w);
      }
      c.globalAlpha = 1;
      for (const [w, fill] of [[(16 + wob) * fat, INK], [(11 + wob) * fat, theme.body], [4 * fat, theme.core]] as [number, string][]) {
        c.fillStyle = fill;
        beamShape(c, sx, sy, tx, ty, w);
      }
      c.restore();
      // a soft glow where the beam meets the rock (once it has reached it)
      if (reach >= 1) {
        c.drawImage(this.glow(col), tx - 9 * fat, ty - 9 * fat, 18 * fat, 18 * fat);
        if (this.game.asteroid && Math.random() < dt * this.game.laserTicks()) this.chip(tx, ty, '#ffffff', 120);
        if (this.game.asteroid) this.hitFlash = Math.max(this.hitFlash, 0.25);
      }
      b.accT += dt;
      if (b.accT >= 0.25 / pace && b.acc > 0) {
        this.beamNumber(i, tx, ty);
      }
    }
  }

  private drawPuffs(dt: number) {
    const c = this.c;
    for (const p of this.puffs) {
      p.r += p.vr * dt;
      p.vr *= 0.92;
      if (p.vx) p.x += p.vx * dt;
      if (p.vy) p.y += p.vy * dt;
      p.life -= dt;
      const a = Math.max(0, p.life / p.max);
      c.globalAlpha = a * (p.soft ? 0.45 : 0.9);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
      if (p.soft) continue;
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.stroke();
    }
    c.globalAlpha = 1;
    prune(this.puffs, lives);
  }

  // Rock chips are stamped from a pre-drawn sheet per colour: 32 spin angles in three sizes,
  // each with its ink outline. Stamping from one image is far cheaper than drawing
  // hundreds of outlined shapes every frame.
  private chipSheets = new Map<string, HTMLCanvasElement>();
  private chipSheet(color: string) {
    let sheet = this.chipSheets.get(color);
    if (sheet) return sheet;
    const k = this.dpr;
    sheet = document.createElement('canvas');
    sheet.width = Math.ceil(CHIP_CELL * CHIP_SPINS * k);
    sheet.height = Math.ceil(CHIP_CELL * CHIP_SIZES.length * k);
    const g = sheet.getContext('2d')!;
    g.scale(k, k);
    g.lineJoin = 'round';
    g.fillStyle = color;
    g.strokeStyle = INK;
    g.lineWidth = 2;
    CHIP_SIZES.forEach((z, row) => {
      for (let i = 0; i < CHIP_SPINS; i++) {
        const rot = (i / CHIP_SPINS) * Math.PI * 2;
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const x = (i + 0.5) * CHIP_CELL;
        const y = (row + 0.5) * CHIP_CELL;
        g.beginPath();
        g.moveTo(x - z * cos + z * 0.4 * sin, y - z * sin - z * 0.4 * cos);
        g.lineTo(x + z * 0.3 * cos + z * sin, y + z * 0.3 * sin - z * cos);
        g.lineTo(x + z * cos - z * 0.5 * sin, y + z * sin + z * 0.5 * cos);
        g.lineTo(x - z * 0.4 * cos - z * 0.8 * sin, y - z * 0.4 * sin + z * 0.8 * cos);
        g.closePath();
        g.fill();
        g.stroke();
      }
    });
    this.chipSheets.set(color, sheet);
    return sheet;
  }

  private drawChips(dt: number) {
    const c = this.c;
    const k = this.dpr;
    const cell = CHIP_CELL * k;
    for (const p of this.chips) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
      p.vx *= 0.98;
      p.rot += p.vr * dt;
      p.life -= dt;
      if (p.life <= 0) continue;
      // nearest pre-drawn size, then scaled the small remaining difference
      let row = 0;
      for (let i = 1; i < CHIP_SIZES.length; i++) if (Math.abs(CHIP_SIZES[i] - p.size) < Math.abs(CHIP_SIZES[row] - p.size)) row = i;
      const spin = ((Math.round((p.rot / (Math.PI * 2)) * CHIP_SPINS) % CHIP_SPINS) + CHIP_SPINS) % CHIP_SPINS;
      const d = CHIP_CELL * (p.size / CHIP_SIZES[row]);
      c.globalAlpha = p.life / p.max;
      c.drawImage(this.chipSheet(p.color), spin * cell, row * cell, cell, cell, p.x - d / 2, p.y - d / 2, d, d);
    }
    c.globalAlpha = 1;
    prune(this.chips, lives);
  }

  // Hit and break flashes: soft round glows that swell slightly and fade (no star shapes).
  private drawBursts(dt: number) {
    const c = this.c;
    for (const b of this.bursts) {
      b.life -= dt;
      const k = Math.max(0, b.life);
      const r = b.size * (1.4 - k * 1.5);
      if (r <= 0) continue;
      c.globalAlpha = Math.min(1, k * 6);
      c.drawImage(this.glow(b.color), b.x - r, b.y - r, r * 2, r * 2);
    }
    c.globalAlpha = 1;
    prune(this.bursts, lives);
  }


  // Damage and reward numbers. The font is set once at a fixed size and each number is
  // scaled to its own size, which is far cheaper than changing the font for every number.
  // Damage and reward numbers. Each different number is drawn once (outline and fill) into a
  // small image at its largest size, then stamped and scaled for the pop: the same values
  // repeat constantly, and stamping is far cheaper than drawing text every frame.
  private numbers = new Map<string, { img: HTMLCanvasElement; w: number; h: number; tw: number }>();
  // the Text size setting, as a scale for text drawn in the play area
  private textScale = 1;
  // Colour-blind support: green signals (full health) turn sky blue
  colourBlind = false;
  setTextScale(k: number) {
    if (k === this.textScale) return;
    this.textScale = k;
    this.clearNumbers();
  }
  private clearNumbers() {
    for (const n of this.numbers.values()) freeCanvas(n.img);
    this.numbers.clear();
  }
  private numberSprite(text: string, kind: Floater['kind'], weak: boolean) {
    const key = `${kind}|${weak ? 1 : 0}|${text}`;
    const hit = this.numbers.get(key);
    if (hit) return hit;
    const S = (FLOAT_SIZE[kind] + (weak ? 4 : 0)) * this.textScale;
    const stroke = Math.max(4, S * 0.22);
    const font = `${S}px 'Orbit Display', 'Arial Rounded MT Bold', sans-serif`;
    const m = this.c;
    m.font = font;
    const tw = m.measureText(text).width;
    const w = tw + stroke + 6;
    const h = S * 1.3 + stroke;
    const R = this.dpr * 1.2;
    const img = document.createElement('canvas');
    img.width = Math.ceil(w * R);
    img.height = Math.ceil(h * R);
    const g = img.getContext('2d')!;
    g.scale(R, R);
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    g.lineWidth = stroke;
    g.strokeText(text, w / 2, h / 2);
    g.fillStyle = weak ? WEAK_TEXT : FLOAT_COLOR[kind];
    g.fillText(text, w / 2, h / 2);
    const out = { img, w, h, tw };
    // only keep it once the game font has loaded, so a fallback font is never cached
    if (document.fonts?.status === 'loaded') {
      if (this.numbers.size > 400) this.clearNumbers();
      this.numbers.set(key, out);
    }
    return out;
  }

  private drawFloaters(dt: number) {
    const c = this.c;
    for (const f of this.floaters) {
      f.y += f.vy * dt;
      f.vy *= 0.97;
      f.life -= dt;
      const age = (f.kind === 'cash' || f.kind === 'boss' || f.kind === 'crystal' || f.kind === 'cue' ? 1.3 : 0.8) - f.life;
      const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : Math.max(1, 1.2 - (age - 0.12) * 2);
      const sp = this.numberSprite(f.text, f.kind, !!f.weak);
      const size = (FLOAT_SIZE[f.kind] + (f.weak ? 4 : 0)) * pop;
      c.globalAlpha = Math.max(0, Math.min(1, f.life * 3));
      let x = f.x;
      if (f.kind === 'cash' || f.kind === 'boss' || f.kind === 'crystal') {
        const tw = sp.tw * pop;
        const cr = size * 0.42;
        x = f.x + cr;
        if (f.kind === 'crystal') this.stampCrystal(f.x - tw / 2 - cr * 0.2, f.y, cr * 1.1, 0, false);
        else this.coin(f.x - tw / 2 - cr * 0.2, f.y, cr);
        c.globalAlpha = Math.max(0, Math.min(1, f.life * 3));
      }
      const w = sp.w * pop;
      const h = sp.h * pop;
      c.drawImage(sp.img, x - w / 2, f.y - h / 2, w, h);
    }
    c.globalAlpha = 1;
    prune(this.floaters, lives);
  }

  private paintCoin(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
    c.fillStyle = INK;
    c.beginPath();
    c.arc(x, y + 1, r + 2.5, 0, Math.PI * 2);
    c.fill();
    // the face is lit from the top left, as on the coin icon in the menus
    const face = c.createRadialGradient(x - r * 0.36, y - r * 0.46, 0, x - r * 0.36, y - r * 0.46, r * 1.75);
    face.addColorStop(0, '#ffe48a');
    face.addColorStop(0.5, '#ffc93c');
    face.addColorStop(1, '#f0a41e');
    c.fillStyle = face;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#e8a21a';
    c.lineWidth = r * 0.25;
    c.beginPath();
    c.arc(x, y, r * 0.6, 0, Math.PI * 2);
    c.stroke();
    // a soft gloss near the top left
    const gx = x - r * 0.35, gy = y - r * 0.38;
    const gloss = c.createRadialGradient(gx, gy, 0, gx, gy, r * 0.42);
    gloss.addColorStop(0, 'rgba(255,251,230,0.85)');
    gloss.addColorStop(1, 'rgba(255,251,230,0)');
    c.save();
    c.translate(gx, gy);
    c.rotate(-0.66);
    c.scale(1, 0.58);
    c.translate(-gx, -gy);
    c.fillStyle = gloss;
    c.beginPath();
    c.arc(gx, gy, r * 0.42, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  // Sparks drifting up off a rock past 80% damage, each rising and fading on its own beat.
  private crackSparks(R: number, dmg: number, glow: readonly string[], seed: number) {
    if (dmg < 0.8) return;
    const c = this.c;
    const n = 8;
    const show = Math.min(1, (dmg - 0.8) * 8);
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const t = (this.time * (this.reduceMotion ? 0.25 : 0.55) + i / n + (seed % 7) * 0.13) % 1;
      const side = Math.sin(i * 2.4 + seed);
      const x = this.ax + side * R * 0.6 + Math.sin(this.time * 2 + i) * 4;
      const y = this.ay - R * (0.75 - Math.abs(side) * 0.3) - t * R * 0.55;
      const a = show * (1 - t);
      const s = 1.4 + (i % 3) * 0.7;
      c.globalAlpha = a * 0.35;
      c.fillStyle = glow[2];
      c.beginPath();
      c.arc(x, y, s * 2.4, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = a;
      c.fillStyle = glow[i % 2];
      c.beginPath();
      c.arc(x, y, s, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // a void puff's soft dark disc, painted once and scaled to each puff
  private voidImg: HTMLCanvasElement | null = null;
  private voidPuff(): HTMLCanvasElement {
    if (this.voidImg) return this.voidImg;
    const S = 64;
    const img = document.createElement('canvas');
    img.width = img.height = S;
    const g = img.getContext('2d')!;
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(8,4,24,0.85)');
    gr.addColorStop(0.55, 'rgba(70,45,160,0.5)');
    gr.addColorStop(1, 'rgba(110,80,220,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    this.voidImg = img;
    return img;
  }

  // the floating coin beside coin numbers, painted once at COIN_R and scaled from there
  private coinImg: HTMLCanvasElement | null = null;
  private coinDpr = 0;
  private coin(x: number, y: number, r: number) {
    const k = this.dpr;
    if (!this.coinImg || this.coinDpr !== k) {
      const img = document.createElement('canvas');
      img.width = img.height = Math.ceil(COIN_BOX * 2 * k);
      const g = img.getContext('2d');
      if (!g) return;
      g.scale(k, k);
      this.paintCoin(g, COIN_BOX, COIN_BOX, COIN_R);
      freeCanvas(this.coinImg);
      this.coinImg = img;
      this.coinDpr = k;
    }
    const f = r / COIN_R;
    this.c.drawImage(this.coinImg, x - COIN_BOX * f, y - COIN_BOX * f, COIN_BOX * 2 * f, COIN_BOX * 2 * f);
  }

}

// Drops finished effects in place, so the arrays aren't rebuilt every frame.
// Which legendary ships carry an aura, and of what sort.
// Ondra's shuttle flying past in the sky: seconds until the first pass, seconds between passes
// [min, max], seconds to cross, drawn size (share of its colony size) and opacity.
const FLYBY = { first: 45, every: [100, 200] as [number, number], seconds: 9, scale: 0.3, alpha: 0.85 };

// Solar Crown's rays: how fast each one pulses in and out (radians a second).
const RAY_SPEED = [0.9, 1.4, 0.7, 1.15, 1.6, 0.8, 1.25, 0.65, 1.5, 1.0, 0.75, 1.35];
const AURAS: Record<string, 'solar' | 'void' | 'celestine'> = { solar: 'solar', void: 'void', celestine: 'celestine' };
// Eon Laser colours for each ship that fires one: `glow` is the soft light around the beam and
// where it hits, `body` the beam itself, `core` the bright line down its middle.
interface BeamTheme { glow: string; body: string; core: string }
const BEAM_THEMES: Record<string, BeamTheme> = {
  solar: { glow: RARITY.legendary.color, body: RARITY.legendary.color, core: '#ffffff' },
  void: { glow: '#7f6bff', body: '#a08cff', core: '#efe9ff' },
  celestine: { glow: '#ffd27a', body: '#fff3d6', core: '#ffffff' },
};
const DRONE_BEAM: BeamTheme = { glow: '#6fc8ff', body: '#6fc8ff', core: '#ffffff' };
// Void Monarch's swirling streaks: where each starts (radians), how fast it turns, how long it is,
// how far out it runs (share of the aura's radius), its brightness beat and colour.
const VOID_SWIRL = [
  { at: 0, speed: 0.9, len: 1.3, reach: 1, beat: 1.7, col: '#9b8cff' },
  { at: 2.2, speed: 0.6, len: 0.8, reach: 0.86, beat: 2.3, col: '#8ef0ff' },
  { at: 4.1, speed: 1.25, len: 1, reach: 1.08, beat: 1.3, col: '#b9a8ff' },
  { at: 1.1, speed: 0.75, len: 0.55, reach: 0.93, beat: 2.9, col: '#8ef0ff' },
  { at: 3.3, speed: 1.05, len: 0.7, reach: 1.15, beat: 2, col: '#9b8cff' },
];

// `form` picks a variant within the kind (ember or flame lick, wisp or mote, sparkle colour).
interface AuraBit { kind: 'solar' | 'void' | 'celestine'; x: number; y: number; vx: number; vy: number; life: number; age: number; size: number; spin: number; form: number }

function prune<T>(list: T[], alive: (x: T) => boolean) {
  let n = 0;
  for (let i = 0; i < list.length; i++) if (alive(list[i])) list[n++] = list[i];
  list.length = n;
}
const lives = (x: { life: number }) => x.life > 0;

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// A beam w wide from (mx, my) to the tip (tx, ty), rounded at both ends.
// How far (px) the ship's Eon Laser starts behind its muzzle point, so the beam's rounded end rests
// on the emitter's lens.
const SHIP_BEAM_TUCK = 6;

function beamShape(c: CanvasRenderingContext2D, mx: number, my: number, tx: number, ty: number, w: number) {
  const h = w / 2;
  const a = Math.atan2(ty - my, tx - mx);
  const nx = -Math.sin(a) * h;
  const ny = Math.cos(a) * h;
  c.beginPath();
  c.moveTo(mx + nx, my + ny);
  c.lineTo(tx + nx, ty + ny);
  c.arc(tx, ty, h, a + Math.PI / 2, a - Math.PI / 2, true);
  c.lineTo(mx - nx, my - ny);
  c.arc(mx, my, h, a - Math.PI / 2, a + Math.PI / 2, true);
  c.closePath();
  c.fill();
}


// Which hand-made sprite an asteroid uses, if it isn't an ordinary rock.
function specialKind(a: { landmark?: number; golden?: boolean }): SpecialKind | null {
  if (a.landmark !== undefined) return 'landmark';
  if (a.golden) return 'golden';
  return null;
}
