// Background music and colony sounds, synthesised like everything else.
// The colony's music is generated as it plays: a warm, gently wandering tune over a looping chord
// progression. Out in orbit the soundtrack's songs play instead (jukebox.ts). The colony also has its own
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
  level: 0.83,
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
// the Music volume setting, 0 to 1
let musicVol = 1;
let ambOn = true;
let listenX = 1.5;

interface Graph {
  ctx: AudioContext;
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
  if (!a) return null;
  const { ctx, master, sounds, noise } = a;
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
  ambBus.connect(sounds);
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
// A bird sings about every BIRD_EVERY seconds and is heard within BIRD_REACH districts of it.
const BIRD_EVERY = 16;
const BIRD_REACH = 0.6;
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

let beaconIn = 0;
function tick() {
  const now = performance.now();
  const dt = Math.min(0.5, (now - last) / 1000);
  last = now;
  if (document.hidden) return;
  if (!g) g = build();
  if (!g || g.ctx.state !== 'running') return;
  const { ctx } = g;
  const song = COLONY_SONG;

  // the colony's tune starts from its first bar each visit and is silent everywhere else
  const want = musicOn && scene === 'colony' ? song.level * musicVol : 0;
  if (playing !== scene) {
    playing = scene;
    beat = 0;
    note = Math.floor(song.scale.length / 2);
    nextBeat = ctx.currentTime + 0.6;
    g.musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    g.musicBus.gain.setTargetAtTime(want, ctx.currentTime + 0.5, 0.8);
  } else g.musicBus.gain.setTargetAtTime(want, ctx.currentTime, 0.5);
  if (!musicOn || scene !== 'colony') nextBeat = Math.max(nextBeat, ctx.currentTime + 0.2);
  else {
    // after a long pause (the app in the background), pick up from now
    if (nextBeat < ctx.currentTime - 1) nextBeat = ctx.currentTime + 0.1;
    while (nextBeat < ctx.currentTime + 0.5) {
      playBeat(song, nextBeat);
      nextBeat += 60 / song.bpm;
      beat++;
    }
  }

  // colony sounds
  const amb = ambOn && scene === 'colony';
  g.ambBus.gain.setTargetAtTime(amb ? 1.6 : 0, ctx.currentTime, 0.6);
  if (!amb) return;
  const fn = near(AT.fountain);
  g.fountain.gain.setTargetAtTime(0.0175 * fn + 0.001, ctx.currentTime, 0.3);
  g.fountainPan.pan.setTargetAtTime(panTo(AT.fountain), ctx.currentTime, 0.3);
  g.wind.gain.setTargetAtTime(0.02 + 0.015 * Math.sin(now / 4000), ctx.currentTime, 1);
  if (fn > 0.05 && Math.random() < 5 * dt * fn) droplet(0.0125 * fn, panTo(AT.fountain));
  // birds sing over the gardens only, now and then, and can't be heard from the other districts
  if (Math.random() < dt / BIRD_EVERY) {
    const where = AT.garden + (Math.random() - 0.5) * 0.5;
    const lv = 0.04 * Math.max(0, 1 - Math.abs(where - listenX) / BIRD_REACH);
    if (lv > 0) chirps(lv, panTo(where));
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

export function setMusicVolume(v: number) {
  musicVol = v;
}

export function setAmbience(on: boolean) {
  ambOn = on;
}

// The colony listener's position, in screen widths from the colony's left edge.
export function setListener(x: number) {
  listenX = x;
}
