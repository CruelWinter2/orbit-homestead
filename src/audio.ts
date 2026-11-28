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
// While the player holds, a sustained laser plays. Its core is FM synthesis (a sine carrier
// whose pitch is modulated at audio rate), which gives the bright, metallic ring of a sci-fi
// beam; a slow vibrato makes it shimmer. On top, short falling "pew" chirps repeat about
// twelve times a second so it reads as a laser firing, and a high whine pulses with it.
// Pressing starts with a rising charge; letting go powers it down.
let holdNodes: { stop: (t: number) => void } | null = null;

export function buildLaserHold(a: BaseAudioContext, dest: AudioNode, t: number) {
  const out = a.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.22, t + 0.1);
  out.connect(dest);

  // charge-up: a sine sweeping up with a quick FM sparkle
  const charge = a.createOscillator();
  const chargeGain = a.createGain();
  charge.type = 'sine';
  charge.frequency.setValueAtTime(300, t);
  charge.frequency.exponentialRampToValueAtTime(2400, t + 0.18);
  chargeGain.gain.setValueAtTime(0.35, t);
  chargeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  charge.connect(chargeGain).connect(out);
  charge.start(t);
  charge.stop(t + 0.25);

  // FM beam core
  const carrier = a.createOscillator();
  carrier.type = 'sine';
  carrier.frequency.value = 620;
  const mod = a.createOscillator();
  mod.type = 'sine';
  mod.frequency.value = 930;
  const modDepth = a.createGain();
  modDepth.gain.value = 520;
  mod.connect(modDepth).connect(carrier.frequency);
  const vib = a.createOscillator();
  vib.frequency.value = 7;
  const vibDepth = a.createGain();
  vibDepth.gain.value = 18;
  vib.connect(vibDepth).connect(carrier.frequency);
  // a fast tremolo gives the beam its pulsing energy
  const trem = a.createOscillator();
  trem.frequency.value = 24;
  const tremDepth = a.createGain();
  tremDepth.gain.value = 0.25;
  const coreGain = a.createGain();
  coreGain.gain.value = 0.45;
  trem.connect(tremDepth).connect(coreGain.gain);
  const bright = a.createBiquadFilter();
  bright.type = 'highpass';
  bright.frequency.value = 220;
  carrier.connect(coreGain).connect(bright).connect(out);

  // high whine an octave and a fifth up, softly
  const whine = a.createOscillator();
  whine.type = 'sine';
  whine.frequency.value = 2790;
  const whineGain = a.createGain();
  whineGain.gain.value = 0.05;
  trem.connect(tremDepth);
  whine.connect(whineGain).connect(out);

  const loop = [carrier, mod, vib, trem, whine];
  loop.forEach((o) => o.start(t));

  // repeating "pew" chirps, scheduled ahead in small batches
  let next = t + 0.12;
  let stopped = false;
  const chirps: OscillatorNode[] = [];
  const schedule = (until: number) => {
    while (next < until) {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(2200, next);
      o.frequency.exponentialRampToValueAtTime(480, next + 0.07);
      g.gain.setValueAtTime(0.0001, next);
      g.gain.exponentialRampToValueAtTime(0.16, next + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, next + 0.075);
      o.connect(g).connect(out);
      o.start(next);
      o.stop(next + 0.09);
      chirps.push(o);
      next += 0.085;
    }
  };
  schedule(t + 0.6);
  const timer = typeof window !== 'undefined' && a instanceof AudioContext
    ? window.setInterval(() => { if (!stopped) schedule(a.currentTime + 0.4); }, 200)
    : 0;

  return {
    schedule,
    stop(at: number) {
      stopped = true;
      if (timer) clearInterval(timer);
      // power down: the beam's pitch falls away as it fades
      carrier.frequency.cancelScheduledValues(at);
      carrier.frequency.setValueAtTime(carrier.frequency.value, at);
      carrier.frequency.exponentialRampToValueAtTime(140, at + 0.3);
      whine.frequency.exponentialRampToValueAtTime(600, at + 0.3);
      out.gain.cancelScheduledValues(at);
      out.gain.setValueAtTime(0.22, at);
      out.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
      loop.forEach((o) => o.stop(at + 0.35));
      for (const o of chirps) {
        try {
          o.stop(at + 0.02);
        } catch {
          // already finished
        }
      }
    },
  };
}

export function laserHoldStart() {
  if (!ready() || beltMuted || holdNodes) return;
  holdNodes = buildLaserHold(ctx!, master!, ctx!.currentTime);
}

export function laserHoldStop() {
  if (!holdNodes || !ctx) return;
  holdNodes.stop(ctx.currentTime);
  holdNodes = null;
}
