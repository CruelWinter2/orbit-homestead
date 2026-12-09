#!/usr/bin/env bash
# Puts the iPhone build for the pushed commit into release/Orbit-Homestead.ipa (unsigned), from
# the "iOS build" GitHub workflow. Waits for that commit's run to finish first. Run it after
# pushing and before deploy-app.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
sha=$(git rev-parse HEAD)
id=""
for _ in $(seq 1 60); do
  id=$(gh run list --workflow ios.yml --commit "$sha" -L 1 --json databaseId -q '.[0].databaseId' || true)
  [ -n "$id" ] && break
  sleep 10
done
[ -n "$id" ] || { echo "No iOS build started for $sha." >&2; exit 1; }
gh run watch "$id" --exit-status > /dev/null
tmp=$(mktemp -d "$HOME/.cache/orbit-ipa.XXXXXX")
gh run download "$id" -n Orbit-Homestead-unsigned -D "$tmp"
mv "$tmp/Orbit-Homestead-unsigned.ipa" release/Orbit-Homestead.ipa
rm -rf "$tmp"
echo "iPhone build for $sha is in release/Orbit-Homestead.ipa"
