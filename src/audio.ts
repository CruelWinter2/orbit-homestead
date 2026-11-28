// All sounds are synthesised, so the game ships with no audio files.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
// While the player is in the colony, mining sounds are muted so it stays calm.
let beltMuted = false;

export function setBeltMuted(m: boolean) {
  beltMuted = m;
  if (m) setLaserSound('off');
}
let lastShot = 0;

export function setSound(on: boolean) {
  enabled = on;
  if (master) master.gain.value = on ? 0.6 : 0;
}

// Browsers only allow audio after a user gesture; call this from one.
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.6 : 0;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function ready(): boolean {
  return !!ctx && !!master && enabled && ctx.state === 'running';
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(type: OscillatorType, from: number, to: number, peak: number, decay: number, delay = 0) {
  if (!ready()) return;
  const t = ctx!.currentTime + delay;
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + decay);
  env(g, t, peak, 0.005, decay);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + decay + 0.05);
}

function burst(filter: BiquadFilterType, freq: number, q: number, peak: number, decay: number, delay = 0) {
  if (!ready() || !noise) return;
  const t = ctx!.currentTime + delay;
  const src = ctx!.createBufferSource();
  src.buffer = noise;
  const f = ctx!.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx!.createGain();
  env(g, t, peak, 0.003, decay);
  src.connect(f).connect(g).connect(master!);
  src.start(t, Math.random() * 0.5);
  src.stop(t + decay + 0.05);
}

export function sfxShot(tap: boolean, drone = false, weak = false) {
  if (beltMuted) return;
  const now = performance.now();
  // At high fire rates the auto shots are thinned so they don't drone.
  if (!tap && now - lastShot < 90) return;
  lastShot = now;
  if (drone) tone('triangle', 1600, 700, 0.025, 0.07);
  else tone('square', tap ? 1400 : 1100, tap ? 300 : 420, tap ? 0.08 : 0.04, 0.09);
  burst('bandpass', 2500, 2, 0.03, 0.04);
  // Weak-spot hits ring a little higher so they can be heard.
  if (weak) tone('sine', 1760, 1760, 0.05, 0.08, 0.04);
}

// Rarer asteroids announce themselves with a rising chime.
export function sfxTier(tier: number) {
  if (beltMuted) return;
  const runs = [[], [784, 988], [784, 988, 1175], [523, 659, 784, 1047, 1319, 1568]][tier] ?? [];
  runs.forEach((f, i) => tone('triangle', f, f, 0.1, 0.35, i * 0.09));
}

export function sfxCrate() {
  burst('lowpass', 800, 1, 0.3, 0.15);
  [659, 880, 1175].forEach((f, i) => tone('sine', f, f, 0.1, 0.3, 0.12 + i * 0.07));
}

export function sfxMerge() {
  tone('sine', 300, 900, 0.12, 0.25);
  [1047, 1568].forEach((f, i) => tone('triangle', f, f, 0.08, 0.3, 0.2 + i * 0.08));
}

// Breaking an asteroid: a deep thump, a low rumble of rock, a sharp crack and a rattle of
// falling debris, with each asteroid type's own flavour on top. Giants are bigger and longer.
export function buildBreak(a: BaseAudioContext, dest: AudioNode, t: number, type: number, boss: boolean, noiseBuf: AudioBuffer) {
  const big = boss ? 1.7 : 1;
  const out = a.createGain();
  out.gain.value = boss ? 0.62 : 0.55;
  out.connect(dest);
  const osc = (kind: OscillatorType, from: number, to: number, peak: number, decay: number, delay = 0, attack = 0.004) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = kind;
    o.frequency.setValueAtTime(from, t + delay);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + delay + decay);
    g.gain.setValueAtTime(0.0001, t + delay);
    g.gain.exponentialRampToValueAtTime(peak, t + delay + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + attack + decay);
    o.connect(g).connect(out);
    o.start(t + delay);
    o.stop(t + delay + attack + decay + 0.05);
  };
  const hiss = (kind: BiquadFilterType, freq: number, q: number, peak: number, decay: number, delay = 0, attack = 0.003) => {
    const src = a.createBufferSource();
    src.buffer = noiseBuf;
    const f = a.createBiquadFilter();
    f.type = kind;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t + delay);
    g.gain.exponentialRampToValueAtTime(peak, t + delay + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + attack + decay);
    src.connect(f).connect(g).connect(out);
    src.start(t + delay, Math.random() * 0.5);
    src.stop(t + delay + attack + decay + 0.05);
  };

  // the body of the break
  osc('sine', 120, 36, 0.9, 0.45 * big);
  osc('sine', 72, 28, 0.6 * big, 0.6 * big, 0.01);
  hiss('lowpass', 240, 0.8, 0.75, 0.7 * big);
  hiss('lowpass', 600, 0.6, 0.35, 0.35 * big, 0.02);
  hiss('bandpass', 1400, 1.2, 0.35, 0.07);
  // debris rattling down
  for (let i = 0; i < (boss ? 16 : 10); i++) {
    hiss('bandpass', 1500 + Math.random() * 2500, 3, 0.05 + Math.random() * 0.07, 0.03, 0.06 + Math.random() * 0.45 * big);
  }

  // each type's flavour
  switch (type % 6) {
    case 1: // icy: glassy shatter
      hiss('highpass', 4000, 0.8, 0.18 * big, 0.35);
      [1760, 2350, 2790].forEach((f, i) => osc('sine', f, f * 0.98, 0.05, 0.45, 0.02 + i * 0.03));
      break;
    case 2: // metallic: a deep clang
      [196, 294, 467, 701].forEach((f) => osc('sine', f, f * 0.99, 0.08 * big, 0.8 * big));
      break;
    case 3: // crystal: a soft chime
      [1047, 1319, 1568].forEach((f, i) => osc('sine', f, f, 0.05, 0.5, 0.03 + i * 0.05));
      break;
    case 4: // molten: a hissing pop of magma
      hiss('bandpass', 900, 0.7, 0.25 * big, 0.6 * big, 0.02);
      osc('triangle', 90, 40, 0.18 * big, 0.35);
      break;
    case 5: // void: a falling, hollow tone
      osc('sine', 220, 55, 0.22 * big, 0.7 * big);
      break;
    default: // rocky: an extra crumble
      hiss('lowpass', 400, 1, 0.25, 0.5 * big, 0.08);
  }
  if (boss) [523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, f, 0.1, 0.3, 0.3 + i * 0.08));
}

export function sfxBreak(type: number, boss: boolean) {
  if (beltMuted || !ready() || !noise) return;
  buildBreak(ctx!, master!, ctx!.currentTime, type, boss, noise);
}

export function sfxBossStart() {
  if (beltMuted) return;
  [0, 0.25].forEach((d) => tone('sawtooth', 440, 330, 0.12, 0.22, d));
}

export function sfxBossWarn() {
  if (beltMuted) return;
  [0, 0.15, 0.3].forEach((d) => tone('square', 880, 880, 0.06, 0.08, d));
}

export function sfxBossFail() {
  if (beltMuted) return;
  [392, 330, 262].forEach((f, i) => tone('triangle', f, f * 0.97, 0.12, 0.3, i * 0.15));
}

export function sfxUpgrade() {
  tone('triangle', 660, 990, 0.1, 0.12);
}

export function sfxDenied() {
  tone('square', 160, 140, 0.06, 0.12);
}

export function sfxCollect() {
  [784, 988, 1175, 1568].forEach((f, i) => tone('sine', f, f, 0.1, 0.25, i * 0.06));
}

// One Eon Crystal landing in the counter: a short glassy ping.
export function sfxCrystal() {
  const f = 1568 + Math.random() * 200;
  tone('sine', f, f, 0.08, 0.25);
  tone('triangle', f * 2, f * 2, 0.03, 0.18, 0.02);
}

// ---------------------------------------------------------------- Eon Laser
// "Plasma Hum": a low, buttery hum like a sci-fi energy blade. A filtered pair of slightly
// detuned square waves at 110 Hz over a sine sub-bass, the filter breathing slowly, with a
// touch of airy noise. The passive beam plays it muffled and quiet; holding plays it full,
// with a pitch rise as it charges and a downward glide when let go.

interface Hum { out: GainNode; all: AudioScheduledSourceNode[]; pitch: OscillatorNode[] }

export function buildPlasmaHum(a: BaseAudioContext, dest: AudioNode, t: number, held: boolean): Hum {
  const out = a.createGain();
  out.gain.value = 0;
  out.connect(dest);
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 3;
  lp.frequency.value = held ? 750 : 420;
  const wob = a.createOscillator();
  wob.frequency.value = held ? 3.2 : 1.6;
  const wobD = a.createGain();
  wobD.gain.value = held ? 260 : 120;
  wob.connect(wobD).connect(lp.frequency);
  lp.connect(out);
  const pitch: OscillatorNode[] = [];
  for (const [f, gain] of [[110, 0.16], [110.7, 0.1]]) {
    const o = a.createOscillator();
    o.type = 'square';
    o.frequency.value = f;
    const g = a.createGain();
    g.gain.value = gain;
    o.connect(g).connect(lp);
    pitch.push(o);
  }
  const sub = a.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = 55;
  const subG = a.createGain();
  subG.gain.value = 0.35;
  sub.connect(subG).connect(out);
  pitch.push(sub);
  const air = a.createBufferSource();
  air.buffer = noise ?? makeNoise(a);
  air.loop = true;
  const airF = a.createBiquadFilter();
  airF.type = 'bandpass';
  airF.frequency.value = 1800;
  airF.Q.value = 0.8;
  const airG = a.createGain();
  airG.gain.value = held ? 0.035 : 0.012;
  air.connect(airF).connect(airG).connect(out);
  const all: AudioScheduledSourceNode[] = [...pitch, wob, air];
  all.forEach((o) => o.start(t));
  return { out, all, pitch };
}

function makeNoise(a: BaseAudioContext) {
  const b = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

const PASSIVE_LEVEL = 0.12;
const HELD_LEVEL = 0.26;
type LaserSound = 'off' | 'passive' | 'held';
let laserState: LaserSound = 'off';
let laserHum: Hum | null = null;
let chargeNext = false;

function fadeOut(h: Hum, secs: number, glide = false) {
  const a = ctx!;
  const t = a.currentTime;
  if (glide) {
    for (const o of h.pitch) {
      o.frequency.cancelScheduledValues(t);
      o.frequency.setValueAtTime(o.frequency.value, t);
      o.frequency.exponentialRampToValueAtTime(o.frequency.value * 0.5, t + secs);
    }
  }
  h.out.gain.cancelScheduledValues(t);
  h.out.gain.setValueAtTime(h.out.gain.value, t);
  h.out.gain.linearRampToValueAtTime(0, t + secs);
  h.all.forEach((o) => o.stop(t + secs + 0.05));
}

// The player just pressed: the next held hum starts with a charge-up.
export function laserPressed() {
  chargeNext = true;
}

// Called every frame with whether an Eon Laser is firing right now and whether it is held.
// The hum only plays while a beam is actually firing.
export function setLaserSound(state: LaserSound) {
  if (!ready() || beltMuted) state = 'off';
  if (state === laserState) {
    if (state !== 'held') chargeNext = false;
    return;
  }
  const from = laserState;
  laserState = state;
  if (laserHum && ctx) {
    // letting go glides down; anything else just fades quickly
    fadeOut(laserHum, from === 'held' && state !== 'held' ? 0.3 : 0.08, from === 'held' && state === 'off');
    laserHum = null;
  }
  if (state === 'off') return;
  const t = ctx!.currentTime;
  laserHum = buildPlasmaHum(ctx!, master!, t, state === 'held');
  if (state === 'held' && chargeNext) {
    for (const o of laserHum.pitch) {
      const f = o.frequency.value;
      o.frequency.setValueAtTime(f * 0.6, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.25);
    }
  }
  chargeNext = false;
  laserHum.out.gain.setValueAtTime(0, t);
  laserHum.out.gain.linearRampToValueAtTime(state === 'held' ? HELD_LEVEL : PASSIVE_LEVEL, t + (state === 'held' ? 0.15 : 0.12));
}
