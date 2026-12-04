#!/usr/bin/env bash
# Publishes the Android download page to https://cruelwinter.org/orbit-app/ with the APK in
# release/. The version shown comes from android/app/build.gradle. The iPhone build in release/,
# if there is one, goes alongside it at orbit-app/Orbit-Homestead.ipa (not linked from the page).
set -euo pipefail
cd "$(dirname "$0")/.."
apk=release/orbit-homestead.apk
[ -f "$apk" ] || { echo "No $apk. Build the APK first." >&2; exit 1; }
ver=$(sed -n 's/.*versionName "\(.*\)".*/\1/p' android/app/build.gradle)
size=$(awk -v b="$(stat -c %s "$apk")" 'BEGIN { printf "%.1f", b / 1048576 }')
dir=/var/www/html/orbit-app
docker exec -u www-data cruelwinter_site mkdir -p "$dir"
docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/orbit-homestead.apk.new && mv $dir/orbit-homestead.apk.new $dir/orbit-homestead.apk" < "$apk"
sed -e "s/__VERSION__/$ver/g" -e "s/__SIZE__/$size/g" server/orbit-app/index.html \
  | docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/index.html"
echo "Android $ver published to https://cruelwinter.org/orbit-app/"
ipa=release/Orbit-Homestead.ipa
if [ -f "$ipa" ]; then
  docker exec -i -u www-data cruelwinter_site sh -c "cat > $dir/Orbit-Homestead.ipa.new && mv $dir/Orbit-Homestead.ipa.new $dir/Orbit-Homestead.ipa" < "$ipa"
  echo "iPhone build at https://cruelwinter.org/orbit-app/Orbit-Homestead.ipa"
fi
