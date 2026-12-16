#!/usr/bin/env bash
set -euo pipefail
# Gemeinsame SSH-Argumente vor dem ersten Remote-Aufruf laden.
source "$(dirname "$0")/ssh-args.bash"
ssh "${ssh_args[@]}" 'sudo -n bash -se' <<'REMOTE'
set -uo pipefail
source /etc/os-release
[[ $ID == ubuntu ]] || { echo 'Ubuntu erforderlich' >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y nginx postgresql certbot docker.io docker-buildx curl
docker buildx version
systemctl enable --now docker nginx postgresql
systemctl enable --now certbot.timer
runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'CREATE DATABASE pleskito'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'pleskito') \gexec
SQL

site=/etc/nginx/conf.d/pleskito.conf
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if [[ -f $site ]]; then cp "$site" "$tmp/previous"; fi
cat > "$site" <<'NGINX'
server {
    listen 127.0.0.1:8080;
    server_name localhost;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
NGINX
if ! nginx -t || ! systemctl reload nginx; then
    if [[ -f $tmp/previous ]]; then
        cp "$tmp/previous" "$site"
    else
        rm -f "$site"
    fi
    exit 1
fi
echo 'VM vorbereitet. Weiter mit deploy-pleskito.sh.'
REMOTE
