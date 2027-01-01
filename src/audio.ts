// All sounds are synthesised, so the game ships with no audio files.

let ctx: AudioContext | null = null;
// `master` carries every game sound and the colony's sounds (the Sounds volume); `out` is the
// final output (the Master volume), which the music joins directly.
let master: GainNode | null = null;
let out: GainNode | null = null;
let soundsVolume = 1;
let noise: AudioBuffer | null = null;
let enabled = true;
// While the player is in the colony, mining sounds are muted so it stays calm.
let beltMuted = false;

export function setBeltMuted(m: boolean) {
  beltMuted = m;
  if (m) setLaserSound('off');
}
let lastShot = 0;

// The final output level at 100% Master volume. A limiter after it catches the loudest moments
// (a giant breaking over music) so they never crackle: LIMIT.threshold in dB, then how hard it holds.
const OUT_LEVEL = 1.125;
// The Sounds and Music sliders go past 100% up to this (1.5 = 150%); the limiter catches peaks.
export const SOUNDS_MAX = 1.5;
// The sound engine always runs at this rate (Hz). Left to itself it takes the phone's current
// output rate, and one opened while a Bluetooth car kit or headset is in hands-free (call) mode
// stays at that narrow call quality after the stereo music link comes back.
const ENGINE_RATE = 48000;
const LIMIT = { threshold: -2, knee: 2, ratio: 20, attack: 0.003, release: 0.2 };

// Sound groups the player can switch off separately, and the Master volume (0 to 1).
export const groups = { ship: true, drone: true, asteroid: true, ui: true };
let volume = 1;

export function setGroups(g: Partial<typeof groups>) {
  Object.assign(groups, g);
}

export function setVolume(v: number) {
  volume = Math.max(0, Math.min(1, v));
  if (out) out.gain.value = enabled ? OUT_LEVEL * volume : 0;
}

// The Sounds volume (0 to 1): game and colony sounds only, under the Master volume.
export function setSoundsVolume(v: number) {
  soundsVolume = Math.max(0, Math.min(SOUNDS_MAX, v));
  if (master) master.gain.value = soundsVolume;
}

// Mono audio setting: the final mix is folded to one channel and played in both ears.
let mono = false;
function applyMono() {
  if (!out) return;
  out.channelCount = mono ? 1 : 2;
  out.channelCountMode = 'explicit';
  out.channelInterpretation = 'speakers';
}
export function setMono(on: boolean) {
  mono = on;
  applyMono();
}

export function setSound(on: boolean) {
  enabled = on;
  if (out) out.gain.value = on ? OUT_LEVEL * volume : 0;
}

// Browsers only allow audio after a user gesture; call this from one.
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC({ sampleRate: ENGINE_RATE });
    } catch {
      ctx = new AC();
    }
    out = ctx.createGain();
    out.gain.value = enabled ? OUT_LEVEL * volume : 0;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = LIMIT.threshold;
    limit.knee.value = LIMIT.knee;
    limit.ratio.value = LIMIT.ratio;
    limit.attack.value = LIMIT.attack;
    limit.release.value = LIMIT.release;
    gate = ctx.createGain();
    out.connect(limit).connect(gate).connect(ctx.destination);
    applyMono();
    master = ctx.createGain();
    master.gain.value = soundsVolume;
    master.connect(out);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // build the blast reverb now, between taps, rather than on the first asteroid break
    const c = ctx;
    const m = master;
    setTimeout(() => blastBus(c, m), 0);
    setTimeout(loadHurry, 0);
    // the phone can pause audio on its own (a call, another app); pick it back up while visible
    c.addEventListener('statechange', () => {
      if (c.state !== 'running' && !document.hidden && !away) resumeAudio();
    });
  }
  resumeAudio();
}

// The shared audio context, outputs and noise buffer, for the music and colony sounds (null until
// the first tap allows sound). Music goes to `master` (the Master volume only); colony sounds go
// to `sounds`, which the Sounds volume also sets.
export function graph(): { ctx: AudioContext; master: GainNode; sounds: GainNode; noise: AudioBuffer } | null {
  return ctx && out && master && noise ? { ctx, master: out, sounds: master, noise } : null;
}

// The engine's sample rate, for the Developer Panel (0 before the first tap).
export function audioRate(): number {
  return ctx ? ctx.sampleRate : 0;
}

export function audioRunning(): boolean {
  return !!ctx && ctx.state === 'running';
}

// Coming back to the app: the system pauses audio in the background ("suspended", or
// "interrupted" on iPhone). Resuming can be refused until the next tap, which calls this again.
// Leaving the app (or the screen turning off): stop all sound processing until it comes back.
// while the player is away the sound stays asleep, even if the phone wakes it
let away = false;

// The last step before the speakers. Sound stopped or started mid-wave makes a click, so it
// fades out over `out` seconds before the engine sleeps, and on waking stays silent for `hold`
// seconds and rises over `in`.
const GATE = { out: 0.03, hold: 0.08, in: 0.3 };
// how long after the fade starts the engine is put to sleep, and players can stop, in ms
export const FADE_OUT_MS = 80;
let gate: GainNode | null = null;
let gateShut = false;
let sleepTimer = 0;

export function suspendAudio() {
  away = true;
  if (!ctx || !gate || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const from = gate.gain.value;
  gateShut = true;
  gate.gain.cancelScheduledValues(t);
  gate.gain.setValueAtTime(from, t);
  gate.gain.linearRampToValueAtTime(0, t + GATE.out);
  window.clearTimeout(sleepTimer);
  sleepTimer = window.setTimeout(() => {
    if (away && ctx?.state === 'running') ctx.suspend().catch(() => {});
  }, FADE_OUT_MS);
}

export function resumeAudio() {
  away = false;
  window.clearTimeout(sleepTimer);
  if (!ctx || !gate || (ctx.state as string) === 'closed') return;
  const asleep = ctx.state !== 'running';
  // an engine that has never run has nothing to fade, so its first sound plays in full
  if (ctx.currentTime > 0 && (asleep || gateShut)) {
    const t = ctx.currentTime;
    // still awake: rise from wherever the fade out had got to
    const from = asleep ? 0 : gate.gain.value;
    gateShut = false;
    gate.gain.cancelScheduledValues(t);
    gate.gain.setValueAtTime(from, t);
    if (asleep) gate.gain.setValueAtTime(0, t + GATE.hold);
    gate.gain.linearRampToValueAtTime(1, t + (asleep ? GATE.hold : 0) + GATE.in);
  }
  if (asleep) ctx.resume().catch(() => {});
}

function ready(): boolean {
  return !!ctx && !!master && enabled && ctx.state === 'running';
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

// Every sound effect plays through its own channel. Starting a sound again fades the copy still
// playing out over VOICE_FADE seconds first, so the same sound never overlaps itself.
const VOICE_FADE = 0.03;
const voices = new Map<string, GainNode>();
function voice(key: string, to: AudioNode = master!): GainNode {
  const t = ctx!.currentTime;
  const old = voices.get(key);
  if (old) {
    old.gain.cancelScheduledValues(t);
    old.gain.setValueAtTime(old.gain.value, t);
    old.gain.linearRampToValueAtTime(0, t + VOICE_FADE);
    window.setTimeout(() => old.disconnect(), 200);
  }
  const g = ctx!.createGain();
  g.connect(to);
  voices.set(key, g);
  return g;
}

// where tone() and burst() send their sound: the channel of the effect being played
let channel: AudioNode | null = null;
function play(key: string, make: () => void) {
  if (!ready()) return;
  const prev = channel;
  channel = voice(key);
  try {
    make();
  } finally {
    channel = prev;
  }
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
  o.connect(g).connect(channel ?? master!);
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
  src.connect(f).connect(g).connect(channel ?? master!);
  src.start(t, Math.random() * 0.5);
  src.stop(t + decay + 0.05);
}

export function sfxShot(tap: boolean, drone = false, weak = false) {
  if (beltMuted) return;
  const now = performance.now();
  // At high fire rates the auto shots are thinned so they don't drone.
  if (!tap && now - lastShot < 90) return;
  lastShot = now;
  if (drone ? groups.drone : groups.ship) {
    play(drone ? 'drone-shot' : 'ship-shot', () => {
      if (drone) tone('triangle', 1600, 700, 0.045, 0.07);
      else tone('square', tap ? 1400 : 1100, tap ? 300 : 420, tap ? 0.08 : 0.04, 0.09);
      burst('bandpass', 2500, 2, drone ? 0.053 : 0.03, 0.04);
    });
  }
  // Weak-spot hits ring a little higher so they can be heard (an asteroid sound).
  if (weak && groups.asteroid) play('weak-hit', () => tone('sine', 1760, 1760, 0.05, 0.08, 0.04));
}

// Rarer asteroids announce themselves with a rising chime.
export function sfxTier(tier: number) {
  if (!groups.asteroid) return;
  if (beltMuted) return;
  const runs = [[], [784, 988], [784, 988, 1175], [523, 659, 784, 1047, 1319, 1568]][tier] ?? [];
  play('tier', () => runs.forEach((f, i) => tone('triangle', f, f, 0.1, 0.35, i * 0.09)));
}

export function sfxCrate() {
  if (!groups.ui) return;
  play('crate', () => {
    burst('lowpass', 800, 1, 0.3, 0.15);
    [659, 880, 1175].forEach((f, i) => tone('sine', f, f, 0.1, 0.3, 0.12 + i * 0.07));
  });
}

// A hammer blow on the building site: a dull thud with a short ring of metal.
export function sfxHammer() {
  if (!groups.ui) return;
  play('hammer', () => {
    burst('lowpass', 520, 1, 0.34, 0.08);
    tone('square', 1500, 950, 0.05, 0.1);
    tone('triangle', 2200, 2100, 0.09, 0.08, 0.01);
  });
}

export function sfxMerge() {
  if (!groups.ui) return;
  play('merge', () => {
    tone('sine', 300, 900, 0.12, 0.25);
    [1047, 1568].forEach((f, i) => tone('triangle', f, f, 0.08, 0.3, 0.2 + i * 0.08));
  });
}

// Breaking an asteroid: a deep thump, a low rumble of rock, a sharp crack and a rattle of
// falling debris, with each asteroid type's own flavour on top. Giants are bigger and longer.
// Common and rare asteroids, which break constantly, have their deepest lows turned well down;
// epic, legendary and giant breaks (landmarks included) only a little.
export function buildBreak(a: BaseAudioContext, dest: AudioNode, t: number, type: number, boss: boolean, noiseBuf: AudioBuffer, tier = 0, tailTo?: AudioNode) {
  const big = boss ? 1.5 : 1;
  // A compressor keeps the blast loud and punchy without distorting, and a reverb send gives
  // it the long rolling tail of a real explosion.
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 12;
  comp.ratio.value = 5;
  comp.attack.value = 0.003;
  comp.release.value = 0.4;
  const level = a.createGain();
  level.gain.value = boss ? BREAK_LEVEL.giant : tier >= 2 ? BREAK_LEVEL.big : BREAK_LEVEL.common;
  comp.connect(level).connect(dest);
  const out = a.createGain();
  out.gain.value = 0.9;
  // every break runs through a low shelf: deep for everyday breaks, light for the big ones
  const mix = a.createBiquadFilter();
  mix.type = 'lowshelf';
  mix.frequency.value = BREAK_LOW_CUT.freq;
  mix.gain.value = !boss && tier < 2 ? BREAK_LOW_CUT.db : BREAK_LOW_CUT.bigDb;
  out.connect(mix);
  mix.connect(comp);
  // the tail goes to one shared reverb, scaled to this blast's level
  const send = a.createGain();
  send.gain.value = (boss ? 0.28 : 0.2) * level.gain.value;
  mix.connect(send).connect(tailTo ?? blastBus(a, dest));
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

  // the blast: a wide crack, a deep boom that drops away, and a long rolling rumble
  hiss('bandpass', 1400, 0.9, 0.5, 0.09);
  hiss('lowpass', 2500, 0.5, 0.35, 0.25, 0, 0.002);
  osc('sine', 130, 34, 1, 0.9 * big);
  osc('sine', 70, 26, 0.75, 1.3 * big, 0.01);
  hiss('lowpass', 260, 0.8, 0.85, 1.8 * big, 0, 0.01);
  hiss('lowpass', 140, 0.7, 0.6, 2.2 * big, 0.05, 0.05);
  hiss('lowpass', 700, 0.6, 0.35, 0.7 * big, 0.02);
  // debris raining down for about a second
  for (let i = 0; i < (boss ? 26 : 16); i++) {
    hiss('bandpass', 900 + Math.random() * 2600, 2.5, 0.04 + Math.random() * 0.07, 0.04 + Math.random() * 0.05, 0.08 + Math.random() * 1.0 * big);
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

// A long, dark reverb tail made once per audio context: decaying noise that loses its
// highs over about two seconds.
const reverbs = new WeakMap<BaseAudioContext, AudioBuffer>();
function blastReverb(a: BaseAudioContext) {
  let b = reverbs.get(a);
  if (b) return b;
  const len = Math.floor(a.sampleRate * 2.2);
  b = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const k = i / len;
      // low-pass the noise more as it decays, so the tail darkens like distant rumble
      const alpha = 0.25 - k * 0.2;
      lp += alpha * (Math.random() * 2 - 1 - lp);
      d[i] = lp * Math.pow(1 - k, 2.4) * 2.2;
    }
  }
  reverbs.set(a, b);
  return b;
}

// One reverb per output, shared by every blast. Setting up a convolver takes several
// milliseconds on the main thread, far too slow to do for each asteroid.
const buses = new WeakMap<AudioNode, AudioNode>();
function blastBus(a: BaseAudioContext, dest: AudioNode) {
  let bus = buses.get(dest);
  if (bus) return bus;
  const verb = a.createConvolver();
  verb.buffer = blastReverb(a);
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 12;
  comp.ratio.value = 5;
  comp.attack.value = 0.003;
  comp.release.value = 0.4;
  verb.connect(comp).connect(dest);
  buses.set(dest, verb);
  return verb;
}

// Low-end cut on asteroid breaks: a low shelf at `freq` Hz, `db` decibels down for common and
// rare asteroids and `bigDb` for epic, legendary and giant ones (-5 dB is about 45% quieter).
const BREAK_LOW_CUT = { freq: 180, db: -15, bigDb: -5 };
// Blast loudness for common and rare breaks, epic and legendary ones, and giants. The bigger
// breaks sit only a couple of decibels above the everyday ones.
const BREAK_LEVEL = { common: 0.62, big: 0.43, giant: 0.39 };

export function sfxBreak(type: number, boss: boolean, tier = 0) {
  if (!groups.asteroid) return;
  if (beltMuted || !ready() || !noise) return;
  // the blast and its send to the shared reverb both stop when the next break starts
  buildBreak(ctx!, voice('break'), ctx!.currentTime, type, boss, noise, tier, voice('break-tail', blastBus(ctx!, master!)));
}

export function sfxBossStart() {
  if (!groups.asteroid) return;
  if (beltMuted) return;
  play('boss-start', () => [0, 0.25].forEach((d) => tone('sawtooth', 440, 330, 0.225, 0.22, d)));
}

// The giant's "10 seconds left" jingle is a recorded file (made by scripts/sounds/giant-hurry.py),
// loaded the first time sound starts. HURRY_LEVEL sets its loudness against the other sounds.
const HURRY_URL = 'sfx/giant-hurry.m4a';
const HURRY_LEVEL = 0.146;
let hurry: AudioBuffer | null = null;
let hurryLoading = false;
function loadHurry() {
  if (hurry || hurryLoading || !ctx) return;
  hurryLoading = true;
  fetch(HURRY_URL)
    .then((r) => r.arrayBuffer())
    .then((b) => ctx!.decodeAudioData(b))
    .then((buf) => (hurry = buf))
    .catch(() => (hurryLoading = false));
}

export function sfxBossWarn() {
  if (!groups.asteroid) return;
  if (beltMuted || !ready()) return;
  loadHurry();
  if (!hurry) return;
  const src = ctx!.createBufferSource();
  src.buffer = hurry;
  const g = ctx!.createGain();
  g.gain.value = HURRY_LEVEL;
  src.connect(g).connect(voice('boss-warn'));
  src.start();
}

export function sfxBossFail() {
  if (!groups.asteroid) return;
  if (beltMuted) return;
  play('boss-fail', () => [392, 330, 262].forEach((f, i) => tone('triangle', f, f * 0.97, 0.12, 0.3, i * 0.15)));
}

// One note of a jingle, on any audio context so the jingles can also be rendered to a file.
function note(a: BaseAudioContext, dest: AudioNode, type: OscillatorType, from: number, to: number, peak: number, attack: number, decay: number, t: number) {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
  env(g, t, peak, attack, decay);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + attack + decay + 0.05);
}

// Broke the giant with a second or two to spare: a quick rising fanfare that lands on a
// bright held chord with a sparkle on top.
export function buildCloseWin(a: BaseAudioContext, dest: AudioNode, t: number) {
  const run: [number, number][] = [[392, 0], [523.25, 0.09], [659.25, 0.18], [783.99, 0.27]];
  for (const [f, d] of run) {
    note(a, dest, 'triangle', f, f, 0.13, 0.008, 0.13, t + d);
    note(a, dest, 'square', f, f, 0.035, 0.008, 0.1, t + d);
  }
  for (const f of [523.25, 659.25, 783.99, 1046.5]) {
    note(a, dest, 'triangle', f, f, 0.1, 0.012, 0.75, t + 0.4);
    note(a, dest, 'sine', f * 2, f * 2, 0.025, 0.012, 0.6, t + 0.4);
  }
  note(a, dest, 'square', 1046.5, 1046.5, 0.03, 0.012, 0.3, t + 0.4);
  [1568, 2093, 2637].forEach((f, i) => note(a, dest, 'sine', f, f, 0.04, 0.005, 0.22, t + 0.52 + i * 0.07));
}

// The giant slipped away with only a sliver left: two hopeful notes up, then a sagging
// slide down that ends on a soft low note.
export function buildCloseFail(a: BaseAudioContext, dest: AudioNode, t: number) {
  note(a, dest, 'triangle', 440, 440, 0.12, 0.008, 0.12, t);
  note(a, dest, 'triangle', 523.25, 523.25, 0.12, 0.008, 0.14, t + 0.12);
  note(a, dest, 'triangle', 493.88, 311.13, 0.13, 0.02, 0.5, t + 0.3);
  note(a, dest, 'sine', 246.94, 155.56, 0.07, 0.02, 0.5, t + 0.3);
  note(a, dest, 'triangle', 196, 185, 0.11, 0.015, 0.45, t + 0.84);
  note(a, dest, 'sine', 98, 92.5, 0.08, 0.015, 0.45, t + 0.84);
}

export function sfxCloseWin() {
  if (!groups.asteroid || beltMuted || !ready()) return;
  const v = voice('close-win');
  v.gain.value = 0.73;
  buildCloseWin(ctx!, v, ctx!.currentTime + 0.18);
}

export function sfxCloseFail() {
  if (!groups.asteroid || beltMuted || !ready()) return;
  buildCloseFail(ctx!, voice('close-fail'), ctx!.currentTime);
}

export function sfxUpgrade() {
  if (!groups.ui) return;
  play('upgrade', () => tone('triangle', 660, 990, 0.25, 0.12));
}

// An upgrade reaching its top level: a quick rising fanfare that ends on a held chord.
export function sfxMaxed() {
  if (!groups.ui) return;
  play('maxed', () => {
    [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.09, 0.16, i * 0.08));
    [1047, 1319, 1568].forEach((f) => tone('sine', f, f, 0.07, 0.5, 0.26));
  });
}

// One beat of a countdown.
// An enemy barrage: a rattle of cannon fire `secs` long, `BARRAGE_SHOTS` a second, over a low rumble.
const BARRAGE_SHOTS = 13;
export function sfxBarrage(secs: number) {
  if (!groups.ship) return;
  play('barrage', () => {
    burst('lowpass', 220, 0.8, 0.3, secs + 0.35);
    const n = Math.round(secs * BARRAGE_SHOTS);
    for (let i = 0; i < n; i++) {
      const at = (i + Math.random() * 0.4) / BARRAGE_SHOTS;
      const f = 620 + Math.random() * 320;
      tone('sawtooth', f, f * 0.22, 0.055, 0.09, at);
      burst('bandpass', 900 + Math.random() * 900, 1.2, 0.09, 0.07, at);
    }
  });
}

// Meteors falling through a fight: a whistle dropping for `secs`, then a heavy double thud as they land.
export function sfxMeteors(secs: number) {
  if (!groups.asteroid) return;
  play('meteors', () => {
    tone('sine', 1500, 260, 0.06, secs);
    tone('triangle', 1120, 190, 0.035, secs, 0.05);
    burst('bandpass', 700, 0.8, 0.05, secs);
    for (const at of [secs - 0.02, secs + 0.08]) {
      tone('sine', 130, 42, 0.26, 0.32, at);
      burst('lowpass', 420, 0.8, 0.22, 0.28, at);
    }
  });
}

export function sfxCount() {
  if (!groups.ui) return;
  play('count', () => tone('sine', 660, 660, 0.12, 0.14));
}

// A resident touched in the colony: two soft notes, the second higher.
export function sfxHello() {
  if (!groups.ui) return;
  play('hello', () => {
    tone('sine', 520, 620, 0.09, 0.1);
    tone('sine', 780, 880, 0.08, 0.14, 0.09);
  });
}

export function sfxDenied() {
  if (!groups.ui) return;
  play('denied', () => tone('square', 160, 140, 0.14, 0.12));
}

export function sfxCollect() {
  if (!groups.ui) return;
  play('collect', () => [784, 988, 1175, 1568].forEach((f, i) => tone('sine', f, f, 0.1, 0.25, i * 0.06)));
}

// A crystal comet streaking in: a soft rising shimmer.
export function sfxCometAppear() {
  if (!groups.asteroid || beltMuted) return;
  play('comet', () => {
    burst('highpass', 5000, 0.7, 0.05, 0.5);
    [1319, 1568, 2093].forEach((f, i) => tone('sine', f, f * 1.02, 0.035, 0.35, i * 0.08));
  });
}

// Catching a crystal comet: a glassy shatter, a sparkling run and a bright chime.
export function sfxCometBreak() {
  if (!groups.asteroid || beltMuted) return;
  play('comet-break', () => {
    burst('highpass', 3500, 0.8, 0.17, 0.25);
    burst('bandpass', 1800, 1.5, 0.09, 0.12);
    for (let i = 0; i < 6; i++) {
      const f = 2000 + Math.random() * 2400;
      tone('sine', f, f * 0.98, 0.04, 0.12, 0.04 + i * 0.035);
    }
    [1568, 2093, 2637].forEach((f, i) => tone('triangle', f, f, 0.07, 0.4, 0.06 + i * 0.07));
  });
}

// One Eon Crystal landing in the counter: a short glassy ping.
export function sfxCrystal() {
  if (!groups.ui) return;
  const f = 1568 + Math.random() * 200;
  play('crystal', () => {
    tone('sine', f, f, 0.095, 0.25);
    tone('triangle', f * 2, f * 2, 0.036, 0.18, 0.02);
  });
}

// ---------------------------------------------------------------- Eon Laser
// "Plasma Hum": a low, buttery hum like a sci-fi energy blade. A filtered pair of slightly
// detuned square waves at 110 Hz over a sine sub-bass, the filter breathing slowly, with a
// touch of airy noise. The passive beam plays it muffled and quiet; holding plays it full,
// with a pitch rise as it charges and a downward glide when let go.

interface Hum { out: GainNode; all: AudioScheduledSourceNode[]; pitch: OscillatorNode[]; lp: BiquadFilterNode; wob: OscillatorNode; wobD: GainNode; airG: GainNode }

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
  return { out, all, pitch, lp, wob, wobD, airG };
}

function makeNoise(a: BaseAudioContext) {
  const b = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

// One hum plays for as long as a beam fires. Holding and letting go don't restart it: its
// level, brightness, breathing speed and air all glide between the passive and held settings.
const LEVELS = {
  passive: { gain: 0.12, cutoff: 420, wob: 1.6, wobDepth: 120, air: 0.012, pitch: 1 },
  held: { gain: 0.18, cutoff: 750, wob: 3.2, wobDepth: 260, air: 0.035, pitch: 1.06 },
};
const RISE = 0.25;
const FALL = 0.35;
// A fire rate boost has the beam hitting more often: the hum breathes that much faster and its
// pitch lifts by this share of the boost (a +25% boost raises it 3%).
const PACE_LIFT = 0.12;
let laserPace = 1;
type LaserSound = 'off' | 'passive' | 'held';
let laserState: LaserSound = 'off';
let laserHum: Hum | null = null;
let basePitch: number[] = [];

// Kept so a press can be marked; the transition itself now carries the charge-up feel.
export function laserPressed() {}

function glideTo(h: Hum, level: 'passive' | 'held', secs: number) {
  const t = ctx!.currentTime;
  const L = LEVELS[level];
  const go = (p: AudioParam, v: number) => {
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(v, t + secs);
  };
  go(h.out.gain, L.gain);
  go(h.lp.frequency, L.cutoff);
  go(h.wob.frequency, L.wob * laserPace);
  go(h.wobD.gain, L.wobDepth);
  go(h.airG.gain, L.air);
  h.pitch.forEach((o, i) => go(o.frequency, basePitch[i] * L.pitch * (1 + PACE_LIFT * (laserPace - 1))));
}

// Called every frame with how much more often than usual the beam is hitting (1 with no boost).
export function setLaserPace(pace: number) {
  if (pace === laserPace) return;
  laserPace = pace;
  if (laserHum && ctx && laserState !== 'off') glideTo(laserHum, laserState, 0.4);
}

// Called every frame with whether an Eon Laser is firing right now and whether it is held.
// The hum starts when a beam starts, glides between passive and held, and stops only when
// no beam is firing.
export function setLaserSound(state: LaserSound) {
  if (!ready() || beltMuted) state = 'off';
  if (state === laserState) return;
  const from = laserState;
  laserState = state;
  if (state === 'off') {
    if (laserHum && ctx) {
      const t = ctx.currentTime;
      const h = laserHum;
      // fade out, gliding down a little if it was running at full power
      if (from === 'held') h.pitch.forEach((o) => {
        o.frequency.cancelScheduledValues(t);
        o.frequency.setValueAtTime(o.frequency.value, t);
        o.frequency.exponentialRampToValueAtTime(o.frequency.value * 0.6, t + 0.25);
      });
      h.out.gain.cancelScheduledValues(t);
      h.out.gain.setValueAtTime(h.out.gain.value, t);
      h.out.gain.linearRampToValueAtTime(0, t + 0.18);
      h.all.forEach((o) => o.stop(t + 0.3));
    }
    laserHum = null;
    return;
  }
  if (!laserHum) {
    // a beam has just started: begin at the passive settings, fading in
    const t = ctx!.currentTime;
    laserHum = buildPlasmaHum(ctx!, master!, t, false);
    basePitch = laserHum.pitch.map((o) => o.frequency.value);
    laserHum.out.gain.setValueAtTime(0, t);
  }
  glideTo(laserHum, state, from === 'off' ? 0.12 : state === 'held' ? RISE : FALL);
}
