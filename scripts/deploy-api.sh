#!/usr/bin/env bash
# Publishes the leaderboard endpoint to https://cruelwinter.org/orbit-api/. Only index.php is
# replaced; the scores in orbit-api/data (closed to the web) are left alone.
set -euo pipefail
cd "$(dirname "$0")/.."
docker exec -u www-data cruelwinter_site mkdir -p /var/www/html/orbit-api/data
docker exec -i -u www-data cruelwinter_site sh -c 'cat > /var/www/html/orbit-api/index.php' < server/orbit-api/index.php
docker exec -u www-data cruelwinter_site sh -c 'echo "Require all denied" > /var/www/html/orbit-api/data/.htaccess'
echo "Leaderboard published to https://cruelwinter.org/orbit-api/"
