// Background music and colony sounds, synthesised like everything else.
// The music is generated as it plays. The colony has a warm, gently wandering tune over a looping
// chord progression. Out in the Belt a soundtrack of five pieces plays in turn (see ORBIT below),
// each bridging into the next. The colony also has its own
// sounds placed where they happen: the plaza fountain, chatter by the Cantina and the Depot,
// birds over the gardens, and the beacon at the docks. They get louder and move left or right as
// you scroll around, so you can hear where you are.
import { graph } from './audio';

type Scene = 'belt' | 'colony';

const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// Chords as MIDI notes, with a bass root. One chord a bar.
interface Song { bpm: number; bars: { pad: number[]; bass: number }[]; scale: number[]; level: number }
const COLONY_SONG: Song = {
  bpm: 78,
  level: 0.42,
  bars: [
    { pad: [53, 57, 60], bass: 41 }, // F
    { pad: [57, 60, 64], bass: 45 }, // Am
    { pad: [58, 62, 65], bass: 46 }, // Bb
    { pad: [55, 60, 64], bass: 48 }, // C
    { pad: [53, 57, 60], bass: 41 }, // F
    { pad: [57, 62, 65], bass: 38 }, // Dm
    { pad: [55, 58, 62], bass: 43 }, // Gm
    { pad: [55, 60, 64], bass: 48 }, // C
  ],
  // F major pentatonic, around the fifth octave
  scale: [65, 67, 69, 72, 74, 77, 79, 81, 84],
};

// Where colony sounds come from, in screen widths from the left edge of the colony.
const AT = { fountain: 0.7, cantina: 0.6, garden: 1.42, depot: 2.5, docks: 2.86 };

let scene: Scene = 'belt';
let musicOn = true;
let ambOn = true;
let listenX = 1.5;

interface Graph {
  ctx: BaseAudioContext;
  noise: AudioBuffer;
  musicBus: GainNode;
  dry: GainNode;
  send: GainNode;
  ambBus: GainNode;
  fountain: GainNode;
  fountainPan: StereoPannerNode;
  wind: GainNode;
}
let g: Graph | null = null;
let nextBeat = 0;
let beat = 0;
let note = 4;
let playing: Scene | null = null;
let last = 0;

function build(): Graph | null {
  const a = graph();
  return a ? buildOn(a.ctx, a.master, a.noise) : null;
}

function buildOn(ctx: BaseAudioContext, master: AudioNode, noise: AudioBuffer): Graph {
  const musicBus = ctx.createGain();
  musicBus.gain.value = 0;
  musicBus.connect(master);
  const dry = ctx.createGain();
  dry.connect(musicBus);
  // a soft echo the tunes are sent through
  const send = ctx.createGain();
  send.gain.value = 0.4;
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.42;
  const fb = ctx.createGain();
  fb.gain.value = 0.35;
  const damp = ctx.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 2200;
  send.connect(delay).connect(damp).connect(fb).connect(delay);
  damp.connect(musicBus);

  const ambBus = ctx.createGain();
  ambBus.gain.value = 0;
  ambBus.connect(master);
  const loop = (filter: BiquadFilterType, freq: number, q: number, offset: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f);
    src.start(0, offset);
    return f;
  };
  // the fountain: a bright splash over a softer body of water
  const fountain = ctx.createGain();
  fountain.gain.value = 0;
  const fountainPan = ctx.createStereoPanner();
  loop('bandpass', 1200, 1.3, 0.1).connect(fountain);
  const body = ctx.createGain();
  body.gain.value = 0.6;
  loop('lowpass', 450, 0.7, 0.55).connect(body).connect(fountain);
  fountain.connect(fountainPan).connect(ambBus);
  // a faint breeze everywhere
  const wind = ctx.createGain();
  wind.gain.value = 0;
  loop('lowpass', 320, 0.5, 0.3).connect(wind).connect(ambBus);
  return { ctx, noise, musicBus, dry, send, ambBus, fountain, fountainPan, wind };
}

// how near the listener is to a place (1 = right there, 0 = a screen and a bit away)
const near = (pos: number) => Math.max(0, 1 - Math.abs(pos - listenX) / 1.1) ** 1.5;
const panTo = (pos: number) => Math.max(-0.9, Math.min(0.9, (pos - listenX) / 0.8));

// One synth voice with an attack, a hold and a release.
function voice(t: number, freq: number, type: OscillatorType, level: number, attack: number, hold: number, release: number, opts: { cutoff?: number; echo?: number; detune?: number } = {}) {
  const { ctx, dry, send } = g!;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  if (opts.detune) o.detune.value = opts.detune;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(level, t + attack);
  env.gain.setValueAtTime(level, t + attack + hold);
  env.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  let out: AudioNode = o;
  if (opts.cutoff) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = opts.cutoff;
    out = out.connect(f);
  }
  out.connect(env);
  env.connect(dry);
  if (opts.echo) {
    const s = ctx.createGain();
    s.gain.value = opts.echo;
    env.connect(s).connect(send);
  }
  o.start(t);
  o.stop(t + attack + hold + release + 0.05);
}

function playBeat(song: Song, t: number) {
  const spb = 60 / song.bpm;
  const barIdx = Math.floor(beat / 4) % song.bars.length;
  const inBar = beat % 4;
  const bar = song.bars[barIdx];
  if (inBar === 0) {
    // the chord, two slightly detuned voices per note
    for (const m of bar.pad) {
      for (const dt of [-5, 5]) voice(t, midi(m), 'triangle', 0.016, 0.5, spb * 4 - 0.5, 1.4, { cutoff: 1300, detune: dt });
    }
    voice(t, midi(bar.bass), 'sine', 0.05, 0.02, 0.2, 1.2);
  }
  if (inBar === 2) voice(t, midi(bar.bass), 'sine', 0.035, 0.02, 0.15, 1);
  if (inBar === 3 && Math.random() < 0.3) voice(t + spb / 2, midi(bar.bass + 7), 'sine', 0.035, 0.02, 0.1, 0.6);

  // the tune: a little random walk over the scale, landing on chord tones at the start of a bar
  for (let k = 0; k < 2; k++) {
    const st = t + (k * spb) / 2;
    const odds = inBar === 0 && k === 0 ? 0.6 : 0.32;
    // the last bar of the loop breathes
    if (barIdx === song.bars.length - 1 && inBar >= 2) continue;
    if (Math.random() > odds) continue;
    const jump = [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)];
    note = Math.max(0, Math.min(song.scale.length - 1, note + jump));
    let m = song.scale[note];
    if (inBar === 0 && k === 0) {
      // snap to the nearest note of the chord, up an octave or two
      const tones = bar.pad.flatMap((p) => [p + 12, p + 24]);
      m = tones.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
    }
    voice(st, midi(m), 'sine', 0.05, 0.008, 0.05, 0.7, { echo: 0.6 });
    voice(st, midi(m + 12), 'triangle', 0.012, 0.008, 0.02, 0.3);
  }
}

// ---- the orbit soundtrack
// Five pieces play in turn out in the Belt, about two minutes each. Each piece has the same shape:
// a four-bar intro, its tune in six phrases (A B A C A B), a four-bar fade, then one bridging bar
// on a chord that leads into the next piece's first chord, so one runs into the next. A piece's
// tune is made once from its seed, so it is the same every time it comes round.
type Inst = 'glass' | 'keys' | 'bell' | 'flute' | 'pluck';
interface Chord { pad: number[]; bass: number }
interface Piece {
  name: string;
  bpm: number;
  // loudness of the whole piece
  level: number;
  // four bars, one chord each, round and round
  prog: Chord[];
  scale: number[];
  lead: Inst;
  // a broken chord under the tune: notes per beat and how many octaves above the pad
  arp?: { inst: Inst; per: number; up: number };
  // a soft heartbeat and shaker in the busier middle
  pulse?: boolean;
  pad: 'air' | 'warm';
  bass: 'long' | 'walk';
  seed: number;
}

export const ORBIT: Piece[] = [
  {
    name: 'Drift', bpm: 64, level: 0.3, lead: 'glass', pad: 'air', bass: 'long', seed: 11,
    prog: [
      { pad: [53, 57, 60, 64], bass: 38 }, // Dm9
      { pad: [53, 57, 58, 62], bass: 34 }, // Bbmaj7
      { pad: [53, 55, 58, 62], bass: 43 }, // Gm7
      { pad: [52, 55, 57, 62], bass: 45 }, // A7sus4
    ],
    scale: [62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79],
  },
  {
    name: 'Glide', bpm: 80, level: 0.26, lead: 'keys', pad: 'warm', bass: 'walk', seed: 23, pulse: true,
    arp: { inst: 'pluck', per: 2, up: 1 },
    prog: [
      { pad: [53, 57, 60, 64], bass: 41 }, // Fmaj7
      { pad: [52, 55, 60, 64], bass: 45 }, // Am7
      { pad: [53, 57, 58, 62], bass: 46 }, // Bbmaj7
      { pad: [52, 55, 60, 62], bass: 48 }, // C6/9
    ],
    scale: [65, 67, 69, 72, 74, 76, 77, 79, 81],
  },
  {
    name: 'Nebula', bpm: 68, level: 0.28, lead: 'bell', pad: 'air', bass: 'long', seed: 37,
    arp: { inst: 'keys', per: 3, up: 0 },
    prog: [
      { pad: [52, 57, 59, 60], bass: 45 }, // Am(add9)
      { pad: [53, 57, 60, 64], bass: 41 }, // Fmaj7
      { pad: [52, 55, 59, 64], bass: 48 }, // Cmaj7
      { pad: [52, 55, 59, 62], bass: 43 }, // G6
    ],
    scale: [69, 71, 72, 74, 76, 79, 81, 83, 84],
  },
  {
    name: 'Starlight', bpm: 86, level: 0.25, lead: 'pluck', pad: 'warm', bass: 'walk', seed: 41, pulse: true,
    arp: { inst: 'bell', per: 2, up: 1 },
    prog: [
      { pad: [52, 55, 59, 64], bass: 36 }, // Cmaj7
      { pad: [54, 57, 62, 66], bass: 36 }, // D/C
      { pad: [52, 55, 59, 62], bass: 40 }, // Em7
      { pad: [55, 57, 60, 64], bass: 45 }, // Am7
    ],
    scale: [72, 74, 76, 78, 79, 81, 83, 84, 86],
  },
  {
    name: 'Homeward', bpm: 72, level: 0.28, lead: 'flute', pad: 'air', bass: 'long', seed: 59,
    arp: { inst: 'pluck', per: 1, up: 1 },
    prog: [
      { pad: [55, 59, 62, 66], bass: 43 }, // Gmaj7
      { pad: [54, 55, 59, 62], bass: 40 }, // Em9
      { pad: [52, 55, 59, 64], bass: 36 }, // Cmaj7
      { pad: [54, 57, 62, 64], bass: 38 }, // D6/9
    ],
    scale: [67, 69, 71, 74, 76, 78, 79, 81, 83],
  },
];

// The bars of a piece, in order: intro, the six phrases, the fade, the bridge.
const FORM: ('I' | 'A' | 'B' | 'C' | 'O' | 'T')[] = ['I', 'A', 'B', 'A', 'C', 'A', 'B', 'O'];
const PIECE_BARS = FORM.length * 4 + 1;

// eighth-note slots in a bar where a tune note starts; the last bar of a phrase settles
const RHYTHMS = [[0, 2, 4, 6], [0, 3, 4], [0, 4, 6], [0, 2, 3, 4], [0, 6], [0, 3, 6], [0, 1, 2, 4]];
const SETTLE = [[0], [0, 4], [0, 2]];

interface TuneNote { slot: number; len: number; deg: number }
type Phrase = TuneNote[][];

function rng(seed: number) {
  let a = seed * 2654435761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The scale step nearest to `deg` that is a note of the chord.
function chordStep(p: Piece, chord: Chord, deg: number) {
  const pcs = chord.pad.map((m) => m % 12);
  let best = deg;
  let dist = 99;
  p.scale.forEach((m, i) => {
    if (pcs.includes(m % 12) && Math.abs(i - deg) < dist) {
      dist = Math.abs(i - deg);
      best = i;
    }
  });
  return best;
}

function makePhrase(p: Piece, r: () => number, start: number): Phrase {
  let deg = start;
  const out: Phrase = [];
  for (let b = 0; b < 4; b++) {
    const pick = b === 3 ? SETTLE : RHYTHMS;
    const slots = pick[Math.floor(r() * pick.length)];
    const bar: TuneNote[] = [];
    slots.forEach((slot, k) => {
      const step = [-2, -1, -1, 0, 1, 1, 2][Math.floor(r() * 7)];
      deg = Math.max(0, Math.min(p.scale.length - 1, deg + step));
      // start each bar, and end the phrase, on a note of the chord
      if (k === 0 || (b === 3 && k === slots.length - 1)) deg = chordStep(p, p.prog[b], deg);
      const next = slots[k + 1] ?? 8;
      bar.push({ slot, len: b === 3 && k === slots.length - 1 ? 8 - slot + 2 : next - slot, deg });
    });
    out.push(bar);
  }
  return out;
}

const TUNES = ORBIT.map((p) => {
  const r = rng(p.seed);
  const mid = Math.floor(p.scale.length / 2);
  return { A: makePhrase(p, r, mid), B: makePhrase(p, r, mid + 2), C: makePhrase(p, r, mid - 1) };
});

// One note on one of the soundtrack's instruments. dur is how long it is held, in seconds.
function play(inst: Inst, t: number, m: number, dur: number, lv: number) {
  const { ctx, dry, send } = g!;
  const f = midi(m);
  const env = ctx.createGain();
  env.connect(dry);
  const echo = ctx.createGain();
  echo.gain.value = { glass: 1, keys: 0.35, bell: 0.6, flute: 0.5, pluck: 0.4 }[inst];
  env.connect(echo).connect(send);
  const osc = (type: OscillatorType, freq: number) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    return o;
  };
  const shape = (attack: number, hold: number, release: number) => {
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(lv, t + attack);
    env.gain.setValueAtTime(lv, t + attack + hold);
    env.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    return t + attack + hold + release + 0.05;
  };
  // a sine whose pitch is wobbled by another sine: bright at the strike, mellowing as it rings
  const fm = (ratio: number, index: number, fall: number, end: number) => {
    const c = osc('sine', f);
    const mod = osc('sine', f * ratio);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(f * index, t);
    depth.gain.exponentialRampToValueAtTime(f * 0.02, t + fall);
    mod.connect(depth).connect(c.frequency);
    c.connect(env);
    for (const o of [c, mod]) {
      o.start(t);
      o.stop(end);
    }
  };
  if (inst === 'glass') {
    const end = shape(0.02, Math.min(dur, 0.3), 2.2);
    const a = osc('sine', f);
    const b = osc('sine', f * 2);
    const bl = ctx.createGain();
    bl.gain.value = 0.18;
    a.connect(env);
    b.connect(bl).connect(env);
    for (const o of [a, b]) {
      o.start(t);
      o.stop(end);
    }
  } else if (inst === 'keys') {
    fm(1, 1.4, 0.5, shape(0.006, Math.max(0.05, dur - 0.1), 0.9));
  } else if (inst === 'bell') {
    fm(3.5, 2.2, 1.1, shape(0.003, 0.05, 2.4));
  } else if (inst === 'flute') {
    const end = shape(0.09, Math.max(0.05, dur - 0.1), 0.45);
    const a = osc('sine', f);
    const b = osc('triangle', f);
    const bl = ctx.createGain();
    bl.gain.value = 0.25;
    // a gentle vibrato that comes in once the note has settled
    const lfo = osc('sine', 5.2);
    const wob = ctx.createGain();
    wob.gain.setValueAtTime(0, t);
    wob.gain.linearRampToValueAtTime(f * 0.004, t + 0.35);
    lfo.connect(wob);
    wob.connect(a.frequency);
    wob.connect(b.frequency);
    a.connect(env);
    b.connect(bl).connect(env);
    for (const o of [a, b, lfo]) {
      o.start(t);
      o.stop(end);
    }
  } else {
    // pluck: a bright string that darkens quickly
    const end = shape(0.003, 0.02, 0.9 + Math.min(dur, 0.6));
    const a = osc('triangle', f);
    const b = osc('sawtooth', f);
    const bl = ctx.createGain();
    bl.gain.value = 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3800, t);
    lp.frequency.exponentialRampToValueAtTime(600, t + 0.4);
    a.connect(lp);
    b.connect(bl).connect(lp);
    lp.connect(env);
    for (const o of [a, b]) {
      o.start(t);
      o.stop(end);
    }
  }
}

// a held chord for one bar
function orbitPad(p: Piece, t: number, notes: number[], bar: number, lv: number) {
  for (const m of notes) {
    for (const dt of [-6, 6]) {
      if (p.pad === 'air') voice(t, midi(m), 'triangle', 0.014 * lv, 1.1, bar - 0.9, 1.8, { cutoff: 1500, detune: dt });
      else voice(t, midi(m), 'sawtooth', 0.0075 * lv, 0.7, bar - 0.6, 1.6, { cutoff: 850, detune: dt });
    }
  }
}

function heartbeat(t: number, lv: number) {
  const { ctx, dry } = g!;
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(lv, t + 0.01);
  e.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(e).connect(dry);
  o.start(t);
  o.stop(t + 0.35);
}

function shaker(t: number, lv: number) {
  const { ctx, dry, noise } = g!;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 6500;
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(lv, t + 0.008);
  e.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  src.connect(hp).connect(e).connect(dry);
  src.start(t, Math.random() * 0.8);
  src.stop(t + 0.1);
}

// The chord that leads into a piece: a suspended chord on the fifth above its first chord's root.
function bridgeChord(next: Piece): Chord {
  const bass = 36 + ((((next.prog[0].bass + 7 - 36) % 12) + 12) % 12);
  let base = 48 + ((((bass - 48) % 12) + 12) % 12);
  if (base < 50) base += 12;
  return { bass, pad: [base, base + 5, base + 7, base + 10] };
}

// where the soundtrack is: which piece, which bar of it and which beat of the bar
const orbit = { piece: Math.floor(Math.random() * ORBIT.length), bar: 0, beat: 0 };

// Plays one beat of the soundtrack at time t and returns how long the beat lasts.
function orbitBeat(t: number): number {
  const p = ORBIT[orbit.piece];
  const next = ORBIT[(orbit.piece + 1) % ORBIT.length];
  const bridge = orbit.bar === PIECE_BARS - 1;
  // the bridge eases towards the next piece's speed
  const spb = 60 / (bridge ? (p.bpm + next.bpm) / 2 : p.bpm);
  const part = bridge ? 'T' : FORM[Math.floor(orbit.bar / 4)];
  const inPhrase = orbit.bar % 4;
  const chord = bridge ? bridgeChord(next) : p.prog[inPhrase];
  const b = orbit.beat;
  // the intro swells in and the fade winds down
  const lv = part === 'I' ? 0.55 + 0.12 * inPhrase : part === 'O' ? 0.95 - 0.15 * inPhrase : part === 'T' ? 0.6 : part === 'C' ? 1.08 : 1;

  if (b === 0) {
    orbitPad(p, t, chord.pad, spb * 4, lv);
    if (p.bass === 'long' || bridge) voice(t, midi(chord.bass), 'sine', 0.07 * lv, 0.04, spb * 2.5, 1.6);
  }
  if (p.bass === 'walk' && !bridge) {
    const walk = [chord.bass, 0, chord.bass + 7, chord.bass + 12][b];
    if (walk) voice(t, midi(walk), 'sine', 0.065 * lv, 0.02, spb * 0.7, 0.5);
  }

  // the broken chord, thinner in the intro and the fade
  if (p.arp && !bridge) {
    const tones = chord.pad.map((m) => m + 12 * p.arp!.up);
    const ring = [...tones, ...tones.slice(1, -1).reverse()];
    for (let k = 0; k < p.arp.per; k++) {
      if ((part === 'I' || part === 'O') && k > 0) continue;
      const i = (b * p.arp.per + k) % ring.length;
      play(p.arp.inst, t + (k * spb) / p.arp.per, ring[i], spb / p.arp.per, 0.022 * lv);
    }
  }

  if (p.pulse && (part === 'A' || part === 'B' || part === 'C') && orbit.bar >= 8) {
    if (b === 0 || b === 2) heartbeat(t, 0.07);
    shaker(t + spb / 2, 0.012 + Math.random() * 0.004);
  }

  // the tune
  if (part === 'A' || part === 'B' || part === 'C') {
    const phrase = TUNES[orbit.piece][part];
    for (const n of phrase[inPhrase]) {
      if (Math.floor(n.slot / 2) !== b) continue;
      // the third and fifth times round the tune lift an octave
      const lift = part === 'C' || (part === 'A' && orbit.bar >= 20) ? 12 : 0;
      const at = t + ((n.slot % 2) * spb) / 2;
      const len = (n.len * spb) / 2;
      play(p.lead, at, p.scale[n.deg] + lift, len, 0.05);
      // in the lifted parts a soft glass voice doubles the tune
      if (lift && p.lead !== 'glass') play('glass', at, p.scale[n.deg], len, 0.014);
    }
  }
  // the bridge climbs up its chord into the next piece
  if (bridge) {
    for (let k = 0; k < 2; k++) {
      const i = b * 2 + k;
      let m = chord.pad[i % 4] + 12 * (1 + Math.floor(i / 4));
      if (m > 86) m -= 12;
      play('glass', t + (k * spb) / 2, m, spb / 2, 0.03);
    }
  }

  orbit.beat++;
  if (orbit.beat === 4) {
    orbit.beat = 0;
    orbit.bar++;
    if (orbit.bar === PIECE_BARS) {
      orbit.bar = 0;
      orbit.piece = (orbit.piece + 1) % ORBIT.length;
    }
  }
  return spb;
}

// ---- colony sound events
function droplet(level: number, pan: number) {
  const { ctx, ambBus } = g!;
  const t = ctx.currentTime + Math.random() * 0.1;
  const f = 1400 + Math.random() * 1800;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.04);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(level, t + 0.005);
  e.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  o.connect(e).connect(p).connect(ambBus);
  o.start(t);
  o.stop(t + 0.08);
}

function chirps(level: number, pan: number) {
  const { ctx, ambBus } = g!;
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  p.connect(ambBus);
  const base = 2600 + Math.random() * 1600;
  const n = 2 + Math.floor(Math.random() * 4);
  let t = ctx.currentTime + 0.05;
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    const f = base * (0.9 + Math.random() * 0.25);
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * (1.3 + Math.random() * 0.4), t + 0.05);
    o.frequency.exponentialRampToValueAtTime(f * 0.95, t + 0.09);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(level, t + 0.01);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(e).connect(p);
    o.start(t);
    o.stop(t + 0.12);
    t += 0.1 + Math.random() * 0.12;
  }
}

// Distant voices: filtered breath shaped into syllables, too soft to make out words.
function murmur(level: number, pan: number) {
  const { ctx, ambBus, noise } = g!;
  const t0 = ctx.currentTime + 0.05;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f1 = ctx.createBiquadFilter();
  f1.type = 'bandpass';
  f1.frequency.value = 420 + Math.random() * 300;
  f1.Q.value = 4;
  const f2 = ctx.createBiquadFilter();
  f2.type = 'bandpass';
  f2.frequency.value = 1100 + Math.random() * 500;
  f2.Q.value = 6;
  const mix = ctx.createGain();
  mix.gain.value = 1;
  src.connect(f1).connect(mix);
  src.connect(f2).connect(mix);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t0);
  let t = t0;
  const syll = 3 + Math.floor(Math.random() * 6);
  for (let i = 0; i < syll; i++) {
    const len = 0.1 + Math.random() * 0.14;
    e.gain.exponentialRampToValueAtTime(level * (0.6 + Math.random() * 0.6), t + len * 0.35);
    e.gain.exponentialRampToValueAtTime(level * 0.08, t + len);
    t += len;
  }
  e.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  mix.connect(e).connect(p).connect(ambBus);
  src.start(t0, Math.random() * 0.5);
  src.stop(t + 0.15);
}

function beacon(level: number, pan: number) {
  const { ctx, ambBus } = g!;
  const t = ctx.currentTime + 0.02;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = 1320;
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(level, t + 0.01);
  e.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  o.connect(e).connect(p).connect(ambBus);
  o.start(t);
  o.stop(t + 0.3);
}

// Plays the next beat of whichever music belongs to the scene, returning its length.
function step(t: number): number {
  if (scene !== 'colony') return orbitBeat(t);
  playBeat(COLONY_SONG, t);
  beat++;
  return 60 / COLONY_SONG.bpm;
}

let beaconIn = 0;
function tick() {
  const now = performance.now();
  const dt = Math.min(0.5, (now - last) / 1000);
  last = now;
  if (!g) g = build();
  if (!g || g.ctx.state !== 'running') return;
  const { ctx } = g;

  // music: fade between the colony's tune and the soundtrack, starting each from the top
  const want = musicOn ? (scene === 'colony' ? COLONY_SONG.level : ORBIT[orbit.piece].level) : 0;
  if (playing !== scene) {
    playing = scene;
    beat = 0;
    note = Math.floor(COLONY_SONG.scale.length / 2);
    orbit.bar = 0;
    orbit.beat = 0;
    nextBeat = ctx.currentTime + 0.6;
    g.musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    g.musicBus.gain.setTargetAtTime(want, ctx.currentTime + 0.5, 0.8);
  } else g.musicBus.gain.setTargetAtTime(want, ctx.currentTime, 0.5);
  if (!musicOn) nextBeat = Math.max(nextBeat, ctx.currentTime + 0.2);
  else {
    // after a long pause (the app in the background), pick up from now
    if (nextBeat < ctx.currentTime - 1) nextBeat = ctx.currentTime + 0.1;
    while (nextBeat < ctx.currentTime + 0.5) nextBeat += step(nextBeat);
  }

  // colony sounds
  const amb = ambOn && scene === 'colony';
  g.ambBus.gain.setTargetAtTime(amb ? 1.6 : 0, ctx.currentTime, 0.6);
  if (!amb) return;
  const fn = near(AT.fountain);
  g.fountain.gain.setTargetAtTime(0.035 * fn + 0.002, ctx.currentTime, 0.3);
  g.fountainPan.pan.setTargetAtTime(panTo(AT.fountain), ctx.currentTime, 0.3);
  g.wind.gain.setTargetAtTime(0.02 + 0.015 * Math.sin(now / 4000), ctx.currentTime, 1);
  if (fn > 0.05 && Math.random() < 5 * dt * fn) droplet(0.025 * fn, panTo(AT.fountain));
  // birds favour the gardens but sing anywhere
  if (Math.random() < dt / 6) {
    const where = Math.random() < 0.6 ? AT.garden + (Math.random() - 0.5) : Math.random() * 3;
    const lv = 0.012 + 0.03 * near(where);
    chirps(lv, panTo(where));
  }
  for (const where of [AT.cantina, AT.depot]) {
    const nr = near(where);
    if (nr > 0.05 && Math.random() < (dt / 2.5) * nr) murmur(0.09 * nr, panTo(where + (Math.random() - 0.5) * 0.3));
  }
  beaconIn -= dt;
  if (beaconIn <= 0) {
    beaconIn = 2.5;
    const nd = near(AT.docks);
    if (nd > 0.05) beacon(0.025 * nd, panTo(AT.docks));
  }
}

let timer = 0;
export function initMusic() {
  if (!timer) timer = window.setInterval(tick, 150);
}

export function setScene(s: Scene) {
  scene = s;
}

export function setMusic(on: boolean) {
  musicOn = on;
}

export function setAmbience(on: boolean) {
  ambOn = on;
}

// The colony listener's position, in screen widths from the colony's left edge.
export function setListener(x: number) {
  listenX = x;
}

// Renders music without playing it, for listening to offline: `seconds` of the colony tune or of
// the soundtrack starting at piece `from`. Returns the sound as a buffer.
export async function renderMusic(which: Scene, seconds: number, from = 0): Promise<AudioBuffer> {
  const off = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
  const out = off.createGain();
  out.gain.value = 0.6;
  out.connect(off.destination);
  const nb = off.createBuffer(1, off.sampleRate, off.sampleRate);
  const d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const live = { g, scene, beat, note, orbit: { ...orbit } };
  g = buildOn(off, out, nb);
  scene = which;
  beat = 0;
  orbit.piece = from;
  orbit.bar = 0;
  orbit.beat = 0;
  let t = 0.1;
  const level = () => (which === 'colony' ? COLONY_SONG.level : ORBIT[orbit.piece].level);
  while (t < seconds) {
    g.musicBus.gain.setTargetAtTime(level(), t, 0.5);
    t += step(t);
  }
  g = live.g;
  scene = live.scene;
  beat = live.beat;
  note = live.note;
  Object.assign(orbit, live.orbit);
  return off.startRendering();
}
