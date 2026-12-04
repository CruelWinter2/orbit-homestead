#!/usr/bin/env python3
# Renders the giant asteroid's "10 seconds left" jingle to public/sfx/giant-hurry.m4a: a bouncy
# chiptune riff, then the same riff a step higher, ending on a held, wobbling top note.
# Everything sits on a grid of STEP-long beats: each riff takes BAR steps, drums hit every
# other step, the bass changes every four, and the echo is one step long.
# Needs numpy and ffmpeg. Run from anywhere: python3 scripts/sounds/giant-hurry.py
import os, subprocess, tempfile, wave
import numpy as np

SR = 44100
STEP = 0.1           # seconds per step (an eighth note at 150 bpm)
BAR = 8              # steps per riff
ROOTS = (67, 69)     # MIDI root of each pass (G4, then A4)
RIFF = [(0, 0, 1), (7, 1, 1), (12, 2, 1), (7, 3, 1), (10, 4, 1)]  # (semitones, start, length) in steps
LOWPASS = 3300       # Hz: everything above this is rolled off to soften the bright retro tone
HOLD = 7             # length of the last riff's top note, in steps (it starts on step 5)
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'sfx', 'giant-hurry.m4a')

def t_(d): return np.arange(int(SR * d)) / SR
def midi(n): return 440 * 2 ** ((n - 69) / 12)
def env(n, attack, decay):
    t = np.arange(n) / SR
    return np.clip(t / attack, 0, 1) * np.exp(-np.maximum(t - attack, 0) / decay)
def edges(n, rel=0.02):
    g = np.ones(n); a = int(0.003 * SR); r = int(rel * SR)
    g[:a] = np.linspace(0, 1, a); g[-r:] = np.linspace(1, 0, r); return g
def pulse(f, d, duty, vib=0.0):
    t = t_(d); ff = f * (1 + vib * np.sin(2 * np.pi * 6 * t) * np.clip((t - 0.08) / 0.1, 0, 1))
    return np.where((np.cumsum(ff) / SR) % 1 < duty, 1.0, -1.0)
def tri(f, d): return 2 / np.pi * np.arcsin(np.sin(2 * np.pi * f * t_(d)))
def hit():
    x = np.random.default_rng(3).standard_normal(int(0.06 * SR)); return x * env(len(x), 0.001, 0.02)
def put(buf, x, at):
    i = int(at * SR); buf[i:i + len(x)] += x[:len(buf) - i]

buf = np.zeros(int(3 * SR)); at = 0.0
for k, root in enumerate(ROOTS):
    last = k == len(ROOTS) - 1
    notes = RIFF + [(12, 5, HOLD if last else 2)]
    for n, s, l in notes:
        d = l * STEP; vib = 0.012 if last and s == 5 else 0
        x = 0.22 * pulse(midi(root + n), d * 0.92, 0.5, vib) + 0.06 * pulse(midi(root + n + 12), d * 0.92, 0.125, vib)
        put(buf, x * edges(len(x)), at + s * STEP)
    span = 5 + HOLD if last else BAR
    for s in range(0, span, 4):
        n = root - 24 if (s // 4) % 2 == 0 else root - 19
        x = 0.35 * tri(midi(n), min(4, span - s) * STEP * 0.9); put(buf, x * edges(len(x)), at + s * STEP)
    for s in range(0, span, 2): put(buf, 0.22 * hit(), at + s * STEP)
    at += span * STEP
buf = buf[: int((at + 0.1) * SR)]
out = buf.copy()
for k in (1, 2):
    d = int(STEP * k * SR); out[d:] += buf[:-d] * 0.15 ** k
out = out / np.abs(out).max() * 0.8
out = np.concatenate([out, np.zeros(int(0.1 * SR))])

with tempfile.TemporaryDirectory() as tmp:
    wav = os.path.join(tmp, 'j.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out * 32767).astype(np.int16).tobytes())
    # two passes of a two-pole low-pass give a steep, smooth roll-off, then the level is restored
    soft = f'lowpass=f={LOWPASS}:poles=2,lowpass=f={LOWPASS}:poles=2,loudnorm=I=-15:TP=-2:linear=true'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-af', soft, '-ar', str(SR), '-c:a', 'aac', '-b:a', '96k', OUT], check=True)
print(os.path.normpath(OUT))
