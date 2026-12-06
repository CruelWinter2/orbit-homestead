#!/usr/bin/env bash
# Publishes the Android download page to https://cruelwinter.org/orbit-app/ with the APK in
# release/, the page's screenshots and the game's fonts. The version shown comes from
# android/app/build.gradle. The iPhone build in release/, if there is one, goes alongside it at
# orbit-app/Orbit-Homestead.ipa (not linked from the page).
set -euo pipefail
cd "$(dirname "$0")/.."
apk=release/orbit-homestead.apk
[ -f "$apk" ] || { echo "No $apk. Build the APK first." >&2; exit 1; }
ver=$(sed -n 's/.*versionName "\(.*\)".*/\1/p' android/app/build.gradle)
size=$(awk -v b="$(stat -c %s "$apk")" 'BEGIN { printf "%.1f", b / 1048576 }')
dir=/var/www/html/orbit-app
docker exec -u www-data cruelwinter_site mkdir -p "$dir"
docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/orbit-homestead.apk.new && mv $dir/orbit-homestead.apk.new $dir/orbit-homestead.apk" < "$apk"
# the page's screenshots and the game's own fonts (Orbit Display and Fredoka)
docker exec -u www-data cruelwinter_site mkdir -p "$dir/fonts"
for f in server/orbit-app/*.webp; do
  docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/$(basename "$f")" < "$f"
done
docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/fonts/orbit-display.woff2" < src/fonts/orbit-display.woff2
docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/fonts/OFL.txt" < src/fonts/OFL.txt
docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/fonts/fredoka-600.woff2" < node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff2
sed -e "s/__VERSION__/$ver/g" -e "s/__SIZE__/$size/g" server/orbit-app/index.html \
  | docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/index.html"
echo "Android $ver published to https://cruelwinter.org/orbit-app/"
ipa=release/Orbit-Homestead.ipa
if [ -f "$ipa" ]; then
  docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/Orbit-Homestead.ipa.new && mv $dir/Orbit-Homestead.ipa.new $dir/Orbit-Homestead.ipa" < "$ipa"
  echo "iPhone build at https://cruelwinter.org/orbit-app/Orbit-Homestead.ipa"
fi
