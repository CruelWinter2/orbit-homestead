#!/usr/bin/env python3
"""Turns the source songs in music/orbit/*.mp3 into the game's copies in public/music/*.m4a
(AAC 96 kbps), evened out so one song flows into the next without a jump in feel:

- a slow leveler lifts long quiet stretches part of the way (it follows the song over about
  12 seconds, so it never pumps, and never turns anything down);
- light compression on drum hits, firmer for songs with punchy drums;
- a gentle bass trim for songs much bassier than the rest;
- a slow built-in fade-in (INTRO) is shortened;
- then each song is set to the same loudness, with drum-heavy songs a touch under it.

Run it again after adding or replacing a song. Needs ffmpeg and numpy.
Usage: scripts/encode-music.py [song-id ...] [--out DIR]   (no ids: every song)
"""
import json, pathlib, subprocess, sys
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'music/orbit'

# Loudness every song is set to (LUFS), how much quieter the punchiest songs go, and the
# highest true peak allowed (dBTP).
LOUDNESS, PUNCH_TRIM, PEAK = -16.0, 1.2, -1.5
# Bass above this level (dB under the whole song, below 120 Hz) is trimmed back, by at most BASS_MAX dB.
BASS_LIMIT, BASS_MAX = -3.5, 2.5
# The leveler: a quiet stretch is lifted by LEVEL_SHARE of its gap to the song's loud parts
# (their 90th percentile), at most LEVEL_MAX dB. Loudness is measured every 0.5 s and smoothed
# over LEVEL_SECONDS either side; anything more than LEVEL_FLOOR dB under the loud parts
# (silence, a fade) is left alone.
LEVEL_SHARE, LEVEL_MAX, LEVEL_SECONDS, LEVEL_FLOOR = 0.5, 8.0, 6.0, 30.0
# Songs whose recording fades in too slowly: the fade is shortened so the song reaches its normal
# level (3 dB under its median) by this many seconds, still starting INTRO_DEPTH dB under it.
INTRO = {'nostalgia': 4.0}
INTRO_DEPTH = 24.0
RATE = 44100


def pcm(path, extra=()):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), *extra, '-ac', '1', '-ar', '22050', '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32)


def db(x):
    return 20 * np.log10(np.maximum(x, 1e-9))


def traits(path):
    """Bass weight (dB) and punch: how far 50 ms bursts rise over the second around them."""
    x = pcm(path)
    low = pcm(path, ['-af', 'lowpass=f=120,lowpass=f=120'])
    bass = db(np.sqrt(np.mean(low ** 2))) - db(np.sqrt(np.mean(x ** 2)))
    s = int(0.05 * 22050)
    m = len(x) // s
    rr = np.sqrt((x[: m * s].reshape(m, s) ** 2).mean(1))
    around = np.convolve(rr, np.ones(20) / 20, 'same')
    punch = float(np.percentile(db(rr) - db(around), 95))
    return float(bass), punch


def level(x):
    """Lifts the quiet stretches of stereo samples x (n by 2) towards the loud parts."""
    step = RATE // 2
    n = len(x) // step
    if n < 4:
        return x
    loud = db(np.sqrt((x[: n * step] ** 2).mean(1).reshape(n, step).mean(1)))
    ref = np.percentile(loud, 90)
    sigma = LEVEL_SECONDS * 2
    k = np.exp(-0.5 * (np.arange(-3 * sigma, 3 * sigma + 1) / sigma) ** 2)
    k /= k.sum()
    pad = len(k) // 2
    smooth = np.convolve(np.pad(loud, pad, mode='reflect'), k, 'valid')[:n]
    gap = ref - smooth
    lift = np.where(gap > LEVEL_FLOOR, 0.0, np.clip(gap * LEVEL_SHARE, 0.0, LEVEL_MAX))
    gain = 10 ** (np.interp(np.arange(len(x)), np.arange(n) * step + step / 2, lift) / 20)
    return (x * gain[:, None]).astype(np.float32)


def shorten_intro(x, secs):
    """Lifts a slow built-in fade-in so it rises over `secs` seconds instead."""
    step = RATE // 4
    n = len(x) // step
    loud = db(np.sqrt((x[: n * step] ** 2).mean(1).reshape(n, step).mean(1)))
    goal = np.median(loud) - 3
    reached = next((k for k in range(n) if loud[k] >= goal), 0)
    t = (np.arange(n) + 0.5) / 4
    want = goal - INTRO_DEPTH * np.clip(1 - t / secs, 0, 1)
    lift = np.where(np.arange(n) < reached, np.clip(want - loud, 0, 30), 0.0)
    lift = np.convolve(lift, np.ones(3) / 3, 'same')
    gain = 10 ** (np.interp(np.arange(len(x)), np.arange(n) * step + step / 2, lift) / 20)
    return (x * gain[:, None]).astype(np.float32)


def run(args, data=None, text=False):
    return subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *args], input=data, capture_output=True, check=True, text=text)


def encode(song, out_dir):
    src = SRC / f'{song}.mp3'
    bass, punch = traits(src)
    shelf = f'lowshelf=f=120:g={-min(BASS_MAX, bass - BASS_LIMIT):.2f}' if bass > BASS_LIMIT else 'anull'
    raw = ['-f', 'f32le', '-ar', str(RATE), '-ac', '2']
    x = np.frombuffer(run(['-v', 'error', '-i', str(src), '-af', shelf, *raw, '-']).stdout, np.float32).reshape(-1, 2)
    x = level(x)
    if song in INTRO:
        x = shorten_intro(x, INTRO[song])
    data = x.tobytes()
    ratio = 1.5 + min(1.2, max(0.0, punch - 3.0) * 0.45)
    comp = f'acompressor=threshold=0.125:ratio={ratio:.2f}:attack=8:release=150:knee=4'
    target = LOUDNESS - min(PUNCH_TRIM, max(0.0, punch - 3.5) * 0.6)
    norm = f'I={target:.1f}:TP={PEAK}:LRA=20'
    err = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *raw, '-i', '-', '-af', f'{comp},loudnorm={norm}:print_format=json', '-f', 'null', '-'], input=data, capture_output=True).stderr.decode()
    m = json.loads(err[err.rindex('{'):err.rindex('}') + 1])
    measured = ':'.join(f'measured_{k}={m["input_" + k.lower()]}' for k in ('I', 'TP', 'LRA')) + f':measured_thresh={m["input_thresh"]}:offset={m["target_offset"]}'
    out = out_dir / f'{song}.m4a'
    run(['-loglevel', 'error', '-y', *raw, '-i', '-', '-af', f'{comp},loudnorm={norm}:linear=true:{measured}',
         '-ar', '44100', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', str(out)], data)
    print(f'{out.name}  bass {bass:.1f} dB  punch {punch:.1f}  target {target:.1f} LUFS')


if __name__ == '__main__':
    args = sys.argv[1:]
    out_dir = ROOT / 'public/music'
    if '--out' in args:
        i = args.index('--out')
        out_dir = pathlib.Path(args[i + 1])
        del args[i:i + 2]
    out_dir.mkdir(parents=True, exist_ok=True)
    for song in args or sorted(p.stem for p in SRC.glob('*.mp3')):
        encode(song, out_dir)
