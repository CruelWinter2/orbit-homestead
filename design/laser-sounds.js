// Three candidate Eon Laser sounds. Each builds onto any AudioContext and has a passive
// (dulled) level and a held (full) level with a charge-up and a power-down.
// Used to render samples for the owner; the chosen one moves into src/audio.ts.

function noiseBuffer(a) {
  const b = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

// A: Warm Beam. A soft triangle chord through a gentle low-pass, slowly swept by a phaser,
// with a quiet sine shimmer an octave up. Smooth and round.
function warmBeam(a, dest, t, level) {
  const out = a.createGain();
  out.gain.value = 0;
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = level === 'held' ? 2200 : 900;
  lp.Q.value = 0.7;
  lp.connect(out).connect(dest);
  // phaser: two all-pass stages swept slowly
  const ap1 = a.createBiquadFilter();
  const ap2 = a.createBiquadFilter();
  ap1.type = ap2.type = 'allpass';
  ap1.frequency.value = ap2.frequency.value = 700;
  const sweep = a.createOscillator();
  sweep.frequency.value = 0.6;
  const sweepDepth = a.createGain();
  sweepDepth.gain.value = 400;
  sweep.connect(sweepDepth);
  sweepDepth.connect(ap1.frequency);
  sweepDepth.connect(ap2.frequency);
  const mix = a.createGain();
  mix.gain.value = 0.5;
  mix.connect(ap1).connect(ap2).connect(lp);
  mix.connect(lp);
  const oscs = [[220, 0.32], [330, 0.2], [440, 0.12]].map(([f, g]) => {
    const o = a.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const og = a.createGain();
    og.gain.value = g;
    o.connect(og).connect(mix);
    return o;
  });
  const shimmer = a.createOscillator();
  shimmer.type = 'sine';
  shimmer.frequency.value = 880;
  const vib = a.createOscillator();
  vib.frequency.value = 5;
  const vibD = a.createGain();
  vibD.gain.value = 6;
  vib.connect(vibD).connect(shimmer.frequency);
  const shG = a.createGain();
  shG.gain.value = level === 'held' ? 0.07 : 0.025;
  shimmer.connect(shG).connect(lp);
  const all = [...oscs, shimmer, vib, sweep];
  all.forEach((o) => o.start(t));
  return { out, all, pitch: [...oscs, shimmer] };
}

// B: Plasma Hum. A low, buttery hum like a sci-fi energy blade: a filtered square at 110 Hz
// over a sine sub-bass, its filter breathing slowly, with a hint of airy noise.
function plasmaHum(a, dest, t, level) {
  const out = a.createGain();
  out.gain.value = 0;
  out.connect(dest);
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 3;
  lp.frequency.value = level === 'held' ? 750 : 420;
  const wob = a.createOscillator();
  wob.frequency.value = level === 'held' ? 3.2 : 1.6;
  const wobD = a.createGain();
  wobD.gain.value = level === 'held' ? 260 : 120;
  wob.connect(wobD).connect(lp.frequency);
  lp.connect(out);
  const sq = a.createOscillator();
  sq.type = 'square';
  sq.frequency.value = 110;
  const sqG = a.createGain();
  sqG.gain.value = 0.16;
  sq.connect(sqG).connect(lp);
  const sq2 = a.createOscillator();
  sq2.type = 'square';
  sq2.frequency.value = 110.7;
  const sq2G = a.createGain();
  sq2G.gain.value = 0.1;
  sq2.connect(sq2G).connect(lp);
  const sub = a.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = 55;
  const subG = a.createGain();
  subG.gain.value = 0.35;
  sub.connect(subG).connect(out);
  const air = a.createBufferSource();
  air.buffer = noiseBuffer(a);
  air.loop = true;
  const airF = a.createBiquadFilter();
  airF.type = 'bandpass';
  airF.frequency.value = 1800;
  airF.Q.value = 0.8;
  const airG = a.createGain();
  airG.gain.value = level === 'held' ? 0.035 : 0.012;
  air.connect(airF).connect(airG).connect(out);
  const all = [sq, sq2, sub, wob, air];
  all.forEach((o) => o.start(t));
  return { out, all, pitch: [sq, sq2, sub] };
}

// C: Crystal Ray. A bright but soft chime-like beam: sine partials of a major chord, gently
// chorused and pulsing slowly, with soft sparkles. Magical rather than mechanical.
function crystalRay(a, dest, t, level) {
  const out = a.createGain();
  out.gain.value = 0;
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = level === 'held' ? 5000 : 1800;
  lp.connect(out).connect(dest);
  const pulse = a.createOscillator();
  pulse.frequency.value = level === 'held' ? 6 : 3;
  const pulseD = a.createGain();
  pulseD.gain.value = 0.18;
  const body = a.createGain();
  body.gain.value = 0.5;
  pulse.connect(pulseD).connect(body.gain);
  body.connect(lp);
  const oscs = [];
  for (const [f, g] of [[392, 0.3], [588, 0.18], [784, 0.12], [1176, 0.05]]) {
    for (const det of [-3, 3]) {
      const o = a.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.detune.value = det;
      const og = a.createGain();
      og.gain.value = g / 2;
      o.connect(og).connect(body);
      oscs.push(o);
    }
  }
  const sparkle = a.createBufferSource();
  sparkle.buffer = noiseBuffer(a);
  sparkle.loop = true;
  const spF = a.createBiquadFilter();
  spF.type = 'highpass';
  spF.frequency.value = 6000;
  const spG = a.createGain();
  spG.gain.value = level === 'held' ? 0.018 : 0.006;
  sparkle.connect(spF).connect(spG).connect(lp);
  const all = [...oscs, pulse, sparkle];
  all.forEach((o) => o.start(t));
  return { out, all, pitch: oscs };
}

const VARIANTS = { warmBeam, plasmaHum, crystalRay };

// Plays the passive beam from `t0`, the held beam from `t1` to `t2`, then powers down.
function renderSequence(a, dest, name, t0, t1, t2) {
  const build = VARIANTS[name];
  const idle = build(a, dest, t0, 'idle');
  idle.out.gain.setValueAtTime(0, t0);
  idle.out.gain.linearRampToValueAtTime(0.35, t0 + 0.2);
  idle.out.gain.setValueAtTime(0.35, t1 - 0.05);
  idle.out.gain.linearRampToValueAtTime(0, t1 + 0.1);
  idle.all.forEach((o) => o.stop(t1 + 0.15));
  const held = build(a, dest, t1, 'held');
  // charge-up: a smooth pitch rise into the beam
  for (const o of held.pitch) {
    const f = o.frequency.value;
    o.frequency.setValueAtTime(f * 0.6, t1);
    o.frequency.exponentialRampToValueAtTime(f, t1 + 0.25);
  }
  held.out.gain.setValueAtTime(0, t1);
  held.out.gain.linearRampToValueAtTime(0.75, t1 + 0.2);
  held.out.gain.setValueAtTime(0.75, t2);
  // power-down: a gentle downward glide
  for (const o of held.pitch) {
    o.frequency.setValueAtTime(o.frequency.value, t2);
    o.frequency.exponentialRampToValueAtTime(o.frequency.value * 0.5, t2 + 0.4);
  }
  held.out.gain.linearRampToValueAtTime(0, t2 + 0.4);
  held.all.forEach((o) => o.stop(t2 + 0.45));
  // the passive beam returns after the short pause
  const back = build(a, dest, t2 + 0.6, 'idle');
  back.out.gain.setValueAtTime(0, t2 + 0.6);
  back.out.gain.linearRampToValueAtTime(0.35, t2 + 0.8);
  back.all.forEach((o) => o.stop(t2 + 2));
  back.out.gain.setValueAtTime(0.35, t2 + 1.8);
  back.out.gain.linearRampToValueAtTime(0, t2 + 1.98);
}

if (typeof window !== 'undefined') window.laserSounds = { VARIANTS, renderSequence };
