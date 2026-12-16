#!/usr/bin/env bash
set -euo pipefail
# Gemeinsame SSH-Argumente vor dem ersten Remote-Aufruf laden.
source "$(dirname "$0")/ssh-args.bash"
source "$(dirname "$0")/domain.bash"
ssh "${ssh_args[@]}" "sudo -n bash -se -- $domain" <<'REMOTE'
set -uo pipefail
source /etc/os-release
[[ $ID == ubuntu ]] || { echo 'Ubuntu erforderlich' >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y nginx postgresql certbot docker.io docker-buildx curl openssl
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
# Das Zertifikat bleibt auf dem Host. Nginx liefert nur das Ablaufdatum an das Dashboard.
certdir="/etc/letsencrypt/live/$1"
chain="$certdir/fullchain.pem"
key="$certdir/privkey.pem"
expiry=0
if [[ -e $certdir || -L $certdir ]]; then
    if [[ ! -s $chain || ! -s $key ]] || ! openssl x509 -in "$chain" -checkend 0 -noout; then
        echo "Unvollständiges oder abgelaufenes Zertifikat in $certdir" >&2
        exit 1
    fi
    names=$(openssl x509 -in "$chain" -noout -ext subjectAltName)
    for host in "$1" "*.$1"; do
        if ! tr ',' '\n' <<<"$names" | sed 's/^ *//' | grep -Fx "DNS:$host" >/dev/null; then
            echo "Zertifikat deckt $host nicht ab." >&2
            exit 1
        fi
    done
    end=$(openssl x509 -in "$chain" -enddate -noout)
    expiry=$(date -u -d "${end#notAfter=}" +%s)
elif [[ -f $site ]] && grep -q 'listen 443 ssl' "$site"; then
    echo 'Zertifikat fehlt. Bestehende HTTPS-Konfiguration bleibt erhalten.' >&2
    exit 1
fi

cat > "$tmp/site" <<'NGINX'
server {
    listen 127.0.0.1:8080;
    server_name localhost;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $http_host;
        proxy_hide_header X-Pleskito-Expiry;
        add_header X-Pleskito-Expiry CERT_EXPIRY always;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
    }
}

server {
    listen 80;
    server_name BASE_DOMAIN;
    return 404;
}

NGINX
if (( expiry > 0 )); then
    cat >> "$tmp/site" <<'NGINX'
server {
    listen 80;
    server_name *.BASE_DOMAIN;
    return 308 https://$host$request_uri;
}

server {
    listen 443 ssl;
    ssl_certificate /etc/letsencrypt/live/BASE_DOMAIN/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/BASE_DOMAIN/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    server_name BASE_DOMAIN *.BASE_DOMAIN;
NGINX
else
    cat >> "$tmp/site" <<'NGINX'
server {
    listen 80;
    server_name *.BASE_DOMAIN;
NGINX
fi
cat >> "$tmp/site" <<'NGINX'

    # Nur der interne Subrequest fragt den aktuellen Docker-Port ab.
    location = /_pleskito_lookup {
        internal;
        proxy_pass http://127.0.0.1:3000/api/routing;
        proxy_method GET;
        proxy_pass_request_body off;
        proxy_pass_request_headers off;
        proxy_set_header Content-Length "";
        proxy_set_header Host localhost;
        proxy_set_header X-Pleskito-Host $host;
        proxy_read_timeout 5s;
    }

    location / {
        auth_request /_pleskito_lookup;
        auth_request_set $app_port $upstream_http_x_pleskito_port;
        error_page 403 =404 @unpublished;
        proxy_pass http://127.0.0.1:$app_port;
        proxy_ignore_headers X-Accel-Redirect;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    location @unpublished { return 404; }
}
NGINX
sed -i "s/BASE_DOMAIN/$1/g; s/CERT_EXPIRY/$expiry/g" "$tmp/site"
install -m 644 "$tmp/site" "$site"
if ! nginx -t || ! systemctl reload nginx; then
    if [[ -f $tmp/previous ]]; then
        cp "$tmp/previous" "$site"
    else
        rm -f "$site"
    fi
    exit 1
fi
if (( expiry > 0 )); then
    echo "HTTPS aktiv für *.$1 bis ${end#notAfter=}. Zertifikat manuell erneuern."
else
    echo 'Kein Zertifikat vorhanden. Öffentliche Apps verwenden HTTP.'
fi
echo 'VM vorbereitet. Weiter mit deploy-pleskito.sh.'
REMOTE
