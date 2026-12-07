#!/usr/bin/env bash
# Spielt das Panel auf den Root-Server: Code nach /opt/apex-portal, Image bauen, Container neu starten,
# danach Gesundheitsprüfung über https. Geheimnisse liegen nur auf dem Server (/etc/apex-portal/env).
set -euo pipefail
HOST="${PORTAL_HOST:-root@45.93.250.166}"
DIR=/opt/apex-portal
cd "$(dirname "$0")/.."

echo "→ Code hochladen nach $HOST:$DIR"
rsync -az --delete \
  --exclude node_modules --exclude '.next*' --exclude .data --exclude '.env*' \
  --exclude tests --exclude '*.tsbuildinfo' --exclude .git --exclude .DS_Store \
  ./ "$HOST:$DIR/"

echo "→ Image bauen und Container starten"
ssh "$HOST" "cd $DIR/deploy && docker compose build --pull && docker compose up -d && docker image prune -f >/dev/null"

echo "→ Warten auf den Start"
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' https://portal.apexstackstudio.com/prijava || true)
  [ "$code" = "200" ] && { echo "✓ https://portal.apexstackstudio.com/prijava antwortet 200"; exit 0; }
  sleep 3
done
echo "✗ Panel antwortet nicht – Protokoll: ssh $HOST 'docker logs --tail 80 apex-portal'" >&2
exit 1
