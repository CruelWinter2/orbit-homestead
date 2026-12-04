#!/usr/bin/env bash
# Turns the source songs in music/orbit/*.mp3 into the game's copies in public/music/*.m4a:
# AAC at 96 kbps, each set to the same loudness (-16 LUFS) so no song is louder than another.
# Two passes: the first measures the song, the second applies one steady change in volume
# (no squashing of loud and quiet parts). Run it again after adding or replacing a song.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p public/music
target='I=-16:TP=-1.5:LRA=20'
for src in music/orbit/*.mp3; do
  out="public/music/$(basename "$src" .mp3).m4a"
  m=$(ffmpeg -hide_banner -nostats -i "$src" -af "loudnorm=$target:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
  get() { echo "$m" | python3 -c "import json,sys; print(json.load(sys.stdin)['$1'])"; }
  ffmpeg -loglevel error -y -i "$src" -vn -map_metadata -1 -map_chapters -1 \
    -af "loudnorm=$target:linear=true:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset)" \
    -ar 44100 -c:a aac -b:a 96k -movflags +faststart "$out"
  echo "$out"
done
