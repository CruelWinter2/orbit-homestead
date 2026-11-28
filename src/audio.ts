// All sounds are synthesised, so the game ships with no audio files.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
// While the player is in the colony, mining sounds are muted so it stays calm.
let beltMuted = false;

export function setBeltMuted(m: boolean) {
  beltMuted = m;
  if (m) laserHoldStop();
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

let lastBeam = 0;
// The beam hums; held (boosted) it hums lower and louder.
export function sfxBeam(boosted = false) {
  if (beltMuted) return;
  const now = performance.now();
  if (now - lastBeam < 110) return;
  lastBeam = now;
  tone('sawtooth', (boosted ? 150 : 220) + Math.random() * 30, boosted ? 130 : 200, boosted ? 0.06 : 0.03, 0.13);
  burst('bandpass', boosted ? 800 : 1200, 3, boosted ? 0.04 : 0.02, 0.1);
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

// Each asteroid type breaks with its own sound so it can be told apart by ear.
export function sfxBreak(type: number, boss: boolean) {
  if (beltMuted) return;
  const big = boss ? 1.8 : 1;
  switch (type % 6) {
    case 0: // rocky: low crumble
      burst('lowpass', 500, 1, 0.5 * big, 0.35 * big);
      tone('sine', 120, 50, 0.3 * big, 0.25 * big);
      break;
    case 1: // icy: bright shatter
      burst('highpass', 3500, 1, 0.35 * big, 0.3 * big);
      [1760, 2350, 2790].forEach((f, i) => tone('triangle', f, f * 0.98, 0.08, 0.4, i * 0.03));
      break;
    case 2: // metallic: clang
      [310, 467, 701, 1013].forEach((f) => tone('sine', f, f * 0.995, 0.1 * big, 0.6 * big));
      burst('bandpass', 1800, 4, 0.2, 0.12);
      break;
    case 3: // crystal: chime run
      [1047, 1319, 1568, 2093].forEach((f, i) => tone('sine', f, f, 0.1, 0.45, i * 0.05));
      burst('highpass', 5000, 1, 0.12, 0.15);
      break;
    case 4: // molten: hiss and pop
      burst('bandpass', 900, 0.7, 0.45 * big, 0.5 * big);
      tone('sawtooth', 90, 40, 0.15 * big, 0.3);
      break;
    default: // void: falling hum
      tone('sine', 220, 55, 0.3 * big, 0.6 * big);
      tone('triangle', 330, 82, 0.12, 0.6 * big);
      break;
  }
  if (boss) [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.12, 0.3, 0.25 + i * 0.08));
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

// ---------------------------------------------------------------- Eon Laser hold
// While the player holds, a sustained sci-fi beam plays: it charges up with a rising sweep,
// then holds a deep, detuned saw hum that warbles quickly, with a bright whine on top and a
// crackle of filtered noise. Letting go powers it down with a falling sweep.
let holdNodes: { stop: (t: number) => void } | null = null;

export function laserHoldStart() {
  if (!ready() || beltMuted || holdNodes) return;
  const a = ctx!;
  const t = a.currentTime;
  const out = a.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.16, t + 0.12);
  out.connect(master!);

  // charge-up sweep
  const sweep = a.createOscillator();
  const sweepGain = a.createGain();
  sweep.type = 'sawtooth';
  sweep.frequency.setValueAtTime(180, t);
  sweep.frequency.exponentialRampToValueAtTime(1400, t + 0.22);
  sweepGain.gain.setValueAtTime(0.5, t);
  sweepGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  sweep.connect(sweepGain).connect(out);
  sweep.start(t);
  sweep.stop(t + 0.3);

  // body: two detuned saws through a resonant low-pass, warbled by a fast LFO
  const filter = a.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1500;
  filter.Q.value = 9;
  const lfo = a.createOscillator();
  const lfoGain = a.createGain();
  lfo.frequency.value = 17;
  lfoGain.gain.value = 420;
  lfo.connect(lfoGain).connect(filter.frequency);
  const saws = [110, 110.9, 220.6].map((f) => {
    const o = a.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const g = a.createGain();
    g.gain.value = f > 200 ? 0.18 : 0.35;
    o.connect(g).connect(filter);
    return o;
  });
  filter.connect(out);

  // bright whine with a slow shimmer
  const whine = a.createOscillator();
  whine.type = 'sine';
  whine.frequency.setValueAtTime(1760, t);
  const vib = a.createOscillator();
  const vibGain = a.createGain();
  vib.frequency.value = 6;
  vibGain.gain.value = 22;
  vib.connect(vibGain).connect(whine.frequency);
  const whineGain = a.createGain();
  whineGain.gain.value = 0.05;
  whine.connect(whineGain).connect(out);

  // crackle
  const crackle = a.createBufferSource();
  crackle.buffer = noise;
  crackle.loop = true;
  const cf = a.createBiquadFilter();
  cf.type = 'bandpass';
  cf.frequency.value = 3200;
  cf.Q.value = 2;
  const cg = a.createGain();
  cg.gain.value = 0.06;
  crackle.connect(cf).connect(cg).connect(out);

  const sources = [lfo, vib, whine, ...saws];
  sources.forEach((o) => o.start(t));
  crackle.start(t);

  holdNodes = {
    stop(at: number) {
      // power down: everything falls in pitch and fades
      for (const o of [...saws, whine]) o.frequency.exponentialRampToValueAtTime(Math.max(30, o.frequency.value * 0.35), at + 0.25);
      out.gain.cancelScheduledValues(at);
      out.gain.setValueAtTime(out.gain.value, at);
      out.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      sources.forEach((o) => o.stop(at + 0.3));
      crackle.stop(at + 0.3);
    },
  };
}

export function laserHoldStop() {
  if (!holdNodes || !ctx) return;
  holdNodes.stop(ctx.currentTime);
  holdNodes = null;
}
