#!/usr/bin/env python3
# Renders the giant asteroid's "10 seconds left" jingle to public/sfx/giant-hurry.m4a: a soft,
# filtered arcade arpeggio with a light tick on every note, played three times, each pass a step
# higher, over a quiet space pad. After the last note the echoes and the pad die away for TAIL
# seconds, and the last FADE seconds fade out to silence.
# Needs numpy and ffmpeg. Run from anywhere: python3 scripts/sounds/giant-hurry.py
import os, subprocess, tempfile, wave
import numpy as np

SR = 44100
STEP = 0.068                # seconds per arpeggio note
ROOTS = (62, 64, 67)        # MIDI root of each pass (D4, E4, G4)
ARP = [0, 7, 12, 16, 19, 16, 12, 7]   # semitones above the root, one per step
PAD = (50, 57, 62)          # the pad's chord under it all
PAD_LEVEL = 0.025           # how loud the pad sits under the arpeggio
CUTOFF = 2600               # Hz: the notes' low-pass, to soften the bright square wave
ECHO = (STEP * 2, 0.25, 3)  # delay (s), feedback, repeats
TAIL = 0.45                 # seconds after the last note for the echoes and pad to die away
FADE = 0.1                  # seconds of fade-out at the very end
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'sfx', 'giant-hurry.m4a')

def t_(d): return np.arange(int(SR * d)) / SR
def midi(n): return 440 * 2 ** ((n - 69) / 12)
def env(d, attack, decay):
    t = t_(d)
    return np.clip(t / attack, 0, 1) * np.exp(-np.maximum(t - attack, 0) / decay)
def sine(f, d): return np.sin(2 * np.pi * f * t_(d))
def square(f, d, duty): return np.where((f * t_(d)) % 1 < duty, 1.0, -1.0)
def put(buf, x, at):
    i = int(at * SR); n = min(len(x), len(buf) - i); buf[i:i + n] += x[:n]
def lowpass(x, fc):
    # two passes of a one-pole filter
    a = np.exp(-2 * np.pi * fc / SR)
    for _ in range(2):
        y = np.empty_like(x); p = 0.0
        for i in range(len(x)):
            p = (1 - a) * x[i] + a * p; y[i] = p
        x = y
    return x

notes_end = len(ROOTS) * len(ARP) * STEP
L = notes_end + TAIL
buf = np.zeros(int(SR * L))

# the pad swells in, then eases out across the tail
t = t_(L)
pad = sum(sine(midi(n + det), L) + 0.3 * sine(midi(n + 12 + det), L) for n in PAD for det in (-0.12, 0.12))
put(buf, PAD_LEVEL * pad * np.clip(t / 0.4, 0, 1) * np.clip((L - t) / TAIL, 0, 1), 0)

at = 0.0
for root in ROOTS:
    for i, s in enumerate(ARP):
        d = STEP * 0.9
        put(buf, lowpass(0.16 * square(midi(root + s), d, 0.25) * env(d, 0.003, d * 0.7), CUTOFF), at + i * STEP)
        tick = np.random.default_rng(i).standard_normal(int(0.02 * SR)) * env(0.02, 0.001, 0.006)
        put(buf, 0.05 * tick, at + i * STEP)
    at += len(ARP) * STEP

out = buf.copy()
delay, fb, reps = ECHO
s = int(delay * SR)
for k in range(1, reps + 1):
    out[s * k:] += buf[:-s * k] * fb ** k
out = out / np.abs(out).max() * 0.8
f = int(FADE * SR)
out[-f:] *= np.linspace(1, 0, f)

with tempfile.TemporaryDirectory() as tmp:
    wav = os.path.join(tmp, 'j.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out * 32767).astype(np.int16).tobytes())
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-af', 'loudnorm=I=-15:TP=-2:linear=true', '-ar', str(SR), '-c:a', 'aac', '-b:a', '96k', OUT], check=True)
print(os.path.normpath(OUT))
