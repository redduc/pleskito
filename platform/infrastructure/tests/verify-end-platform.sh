#!/bin/bash

PASS=0
FAIL=0

PLESKITO_DOMAIN="pleskito.clip.ch"


check() {
    if eval "$2" >/dev/null 2>&1; then
        echo "✓ $1"
        ((PASS++))
    else
        echo "✗ $1"
        ((FAIL++))
    fi
}


echo
echo "========================================"
echo " Pleskito Platform Verification"
echo "========================================"
echo


# ============================================================
# Docker
# ============================================================

check "Docker running" \
      "systemctl is-active docker"

check "Pleskito network exists" \
      "docker network inspect pleskito-net"


# ============================================================
# Nginx
# ============================================================

check "Nginx running" \
      "systemctl is-active nginx"

check "Nginx configuration valid" \
      "sudo nginx -t"

check "Nginx listening on port 80" \
      "ss -lnt | grep -q ':80 '"

check "Nginx listening on port 443" \
      "ss -lnt | grep -q ':443 '"


# ============================================================
# MariaDB
# ============================================================

check "MariaDB container running" \
      "test \"\$(docker inspect -f '{{.State.Running}}' pleskito-mariadb)\" = true"

check "MariaDB responds" \
      "docker exec pleskito-mariadb mariadb-admin ping --silent"

check "MariaDB storage exists" \
      "test -d /srv/pleskito/databases/mariadb"


# ============================================================
# Core
# ============================================================

check "Pleskito Core container running" \
      "test \"\$(docker inspect -f '{{.State.Running}}' pleskito-core)\" = true"

check "Pleskito Core connected to network" \
      "docker inspect pleskito-core \
       --format '{{json .NetworkSettings.Networks}}' |
       grep -q 'pleskito-net'"

check "Pleskito Core health endpoint" \
      "curl --fail --silent http://localhost:4000/health"


# ============================================================
# Admin
# ============================================================

check "Pleskito Admin container exists" \
      "docker inspect pleskito-admin"

check "Pleskito Admin running" \
      "test \"\$(docker inspect -f '{{.State.Running}}' pleskito-admin)\" = true"

check "Pleskito Admin connected to network" \
      "docker inspect pleskito-admin \
       --format '{{json .NetworkSettings.Networks}}' |
       grep -q 'pleskito-net'"

check "Pleskito Admin responds locally" \
      "curl --fail --silent http://127.0.0.1:3000"

check "Admin can reach Core" \
      "docker exec pleskito-admin \
       wget -qO- http://pleskito-core:4000/health |
       grep -q 'ok'"


# ============================================================
# Nginx Integration
# ============================================================

check "Pleskito Nginx directory exists" \
      "test -d /srv/pleskito/config/nginx"

check "Pleskito Nginx sync installed" \
      "test -x /usr/local/bin/pleskito-nginx-sync"

check "Pleskito Nginx systemd service installed" \
      "test -f /etc/systemd/system/pleskito-nginx-sync.service"

check "Pleskito Nginx systemd path installed" \
      "test -f /etc/systemd/system/pleskito-nginx-sync.path"

check "Pleskito Nginx watcher active" \
      "systemctl is-active pleskito-nginx-sync.path"

check "Pleskito Nginx watcher enabled" \
      "systemctl is-enabled pleskito-nginx-sync.path"

check "Admin Nginx config exists" \
      "test -f /srv/pleskito/config/nginx/pleskito-admin.conf"

check "Admin Nginx config installed" \
      "test -f /etc/nginx/sites-enabled/pleskito-admin.conf"


# ============================================================
# Let's Encrypt
# ============================================================

check "Certbot installed" \
      "command -v certbot"

check "Certificate exists" \
      "sudo test -f /etc/letsencrypt/live/$PLESKITO_DOMAIN/fullchain.pem"

check "Private key exists" \
      "sudo test -f /etc/letsencrypt/live/$PLESKITO_DOMAIN/privkey.pem"

check "Certbot renewal timer active" \
      "systemctl is-active certbot.timer"


# ============================================================
# HTTP / HTTPS
# ============================================================

check "HTTP redirects to HTTPS" \
      "test \"\$(curl --silent \
       -o /dev/null \
       -w '%{http_code}' \
       http://$PLESKITO_DOMAIN)\" = '301'"

check "HTTPS responds" \
      "curl --fail --silent https://$PLESKITO_DOMAIN"

check "HTTPS serves Pleskito Admin" \
      "curl --silent https://$PLESKITO_DOMAIN |
       grep -q 'Simple Docker Hosting'"


# ============================================================
# Old Demo
# ============================================================

check "Old Pleskito demo container removed" \
      "! docker inspect pleskito-app-pleskito"

check "Old Pleskito demo config removed" \
      "test ! -f /srv/pleskito/config/nginx/pleskito-pleskito.conf"


# ============================================================
# Result
# ============================================================

echo
echo "----------------------------------------"
echo "$PASS passed / $FAIL failed"

if [ "$FAIL" -gt 0 ]; then
    exit 1
fi

