#!/usr/bin/env bash
# Einmalige Einrichtung auf dem Root-Server (als root ausführen). Legt fehlende Einstellungen an,
# erzeugt das Geheimnis für die Kundenschlüssel (wird NIE ausgegeben), holt das Zertifikat und
# richtet nginx ein. Mehrfach ausführbar: Vorhandenes bleibt, wie es ist.
set -euo pipefail
ENV=/etc/apex-portal/env
DOMAIN=portal.apexstackstudio.com

mkdir -p /opt/apex-portal /var/lib/apex-portal /root/apex-portal-sicherung
chown 1000:1000 /var/lib/apex-portal
chmod 700 /var/lib/apex-portal /root/apex-portal-sicherung
touch "$ENV"; chmod 600 "$ENV"

add() { grep -q "^$1=" "$ENV" || echo "$1=$2" >> "$ENV"; }
add PORTAL_ORIGIN "https://$DOMAIN"
add PORTAL_TRUST_PROXY 1
add MAIL_DRIVER controlCenter
if ! grep -q '^APEX_CC_KEY_SECRET=' "$ENV"; then
  echo "APEX_CC_KEY_SECRET=$(openssl rand -base64 32)" >> "$ENV"
  echo "  neues APEX_CC_KEY_SECRET erzeugt"
fi
# Sicherung: Ohne dieses Geheimnis sind alle gespeicherten Kundenschlüssel unbrauchbar.
grep '^APEX_CC_KEY_SECRET=' "$ENV" > /root/apex-portal-sicherung/APEX_CC_KEY_SECRET
chmod 600 /root/apex-portal-sicherung/APEX_CC_KEY_SECRET

# nginx: zuerst nur Port 80 (für das Zertifikat), dann die volle Seite
SITE=/etc/nginx/sites-available/apex-portal
if [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  cat > "$SITE" <<NGX
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    location /.well-known/acme-challenge/ { root /var/www/letsencrypt; }
    location / { return 404; }
}
NGX
  ln -sf "$SITE" /etc/nginx/sites-enabled/apex-portal
  nginx -t && systemctl reload nginx
  certbot certonly --webroot -w /var/www/letsencrypt -d "$DOMAIN" --key-type ecdsa --non-interactive --keep-until-expiring
fi
cp /opt/apex-portal/deploy/nginx-portal.conf "$SITE"
ln -sf "$SITE" /etc/nginx/sites-enabled/apex-portal
nginx -t && systemctl reload nginx
echo "✓ Einrichtung fertig"
