#!/usr/bin/env bash
# Builds the game and publishes it to https://cruelwinter.org/orbit/ (the cruelwinter_site
# container serves /var/www/html; real folders there bypass the site's page routing).
# Files are written by the container's web user so ownership stays right. The phone apps update
# themselves from here too, but only to a higher versionCode (android/app/build.gradle).
set -euo pipefail
cd "$(dirname "$0")/.."
npx tsc --noEmit -p .
npx vite build
build=$(sed -n 's/.*versionCode \([0-9]*\).*/\1/p' android/app/build.gradle)
live=$(docker exec cruelwinter_site sh -c 'cat /var/www/html/orbit/version.json 2>/dev/null' | sed -n 's/.*"build":\([0-9]*\).*/\1/p')
if [ "${live:-0}" -ge "$build" ]; then echo "Note: build $live is already out, so phone apps won't pick this one up. Raise versionCode to send it to them."; fi
docker exec -u www-data cruelwinter_site mkdir -p /var/www/html/orbit
# replace the old build: clear the folder's contents, then unpack the new one
docker exec -u www-data cruelwinter_site find /var/www/html/orbit -mindepth 1 -delete
# version.json goes last, so nothing is told about a build before all of it is there
tar -C dist --exclude=./version.json -cf - . | docker exec -i -u www-data cruelwinter_site tar -C /var/www/html/orbit --no-same-owner -xf -
docker exec -i -u www-data cruelwinter_site sh -c 'cat > /var/www/html/orbit/.htaccess' < server/orbit.htaccess
docker exec -i -u www-data cruelwinter_site sh -c 'cat > /var/www/html/orbit/version.json' < dist/version.json
echo "Published to https://cruelwinter.org/orbit/"
python3 scripts/check-update.py
bash scripts/deploy-api.sh
if [ -f release/orbit-homestead.apk ]; then bash scripts/deploy-app.sh; fi
