#!/usr/bin/env bash
# Turns the source songs in music/orbit/*.mp3 into the game's copies in public/music/*.m4a:
# AAC at 96 kbps, every song evened out to the same loudness so none jumps out over another.
# Run it again after adding or replacing a song.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p public/music
for src in music/orbit/*.mp3; do
  out="public/music/$(basename "$src" .mp3).m4a"
  ffmpeg -loglevel error -y -i "$src" -vn -map_metadata -1 -af loudnorm=I=-16:TP=-1.5:LRA=11 -ar 44100 -c:a aac -b:a 96k -movflags +faststart "$out"
  echo "$out"
done
