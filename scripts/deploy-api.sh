#!/usr/bin/env bash
# Publishes the account and leaderboard server to https://cruelwinter.org/orbit-api/. Only its code
# files and the list names are checked against are replaced; orbit-api/data (closed to the web) holds the accounts, the scores and
# the Google and Apple keys, and is left alone.
set -euo pipefail
cd "$(dirname "$0")/.."
docker exec -u www-data cruelwinter_site mkdir -p /var/www/html/orbit-api/data
for f in index.php back.php names.json; do
  docker exec -i -u www-data cruelwinter_site sh -c "cat > /var/www/html/orbit-api/$f" < "server/orbit-api/$f"
done
docker exec -u www-data cruelwinter_site sh -c 'echo "Require all denied" > /var/www/html/orbit-api/data/.htaccess'
echo "Leaderboard published to https://cruelwinter.org/orbit-api/"
