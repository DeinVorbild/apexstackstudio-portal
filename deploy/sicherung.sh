#!/usr/bin/env bash
# Tägliche Sicherung der Panel-Datenbank (Konten, verschlüsselte Kundenschlüssel, Sitzungen, Protokoll).
# Läuft auf dem Root-Server per cron (03:30). Nutzt die SQLite-Sicherungs-API im Container (konsistent auch im Betrieb).
# Bewahrt 14 Tage auf. Ohne APEX_CC_KEY_SECRET (/root/apex-portal-sicherung/) sind die Kundenschlüssel darin wertlos.
#
# Einrichten (einmal, als root):
#   (crontab -l 2>/dev/null; echo "30 3 * * * /opt/apex-portal/deploy/sicherung.sh >> /var/log/apex-portal-sicherung.log 2>&1") | crontab -
set -euo pipefail
ZIEL=/var/backups/apex-portal
mkdir -p "$ZIEL"; chmod 700 "$ZIEL"
STAMP=$(date +%Y%m%d-%H%M)
docker exec apex-portal node -e "
const D=require('better-sqlite3');
new D('/data/portal.db',{readonly:true}).backup('/data/sicherung-tmp.db').then(()=>process.exit(0)).catch(e=>{console.error(e.message);process.exit(1)});"
mv /var/lib/apex-portal/sicherung-tmp.db "$ZIEL/portal-$STAMP.db"
gzip -f "$ZIEL/portal-$STAMP.db"
chmod 600 "$ZIEL/portal-$STAMP.db.gz"
# nur Sicherungen dieses Skripts, älter als 14 Tage
find "$ZIEL" -name 'portal-*.db.gz' -mtime +14 -delete
echo "Sicherung ok: $ZIEL/portal-$STAMP.db.gz"
