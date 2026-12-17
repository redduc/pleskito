#!/usr/bin/env bash
set -euo pipefail
# Gemeinsame SSH-Argumente vor dem ersten Remote-Aufruf laden.
source "$(dirname "$0")/ssh-args.bash"
source "$(dirname "$0")/domain.bash"
ssh "${ssh_args[@]}" 'sudo -n install -m 0755 /dev/stdin /usr/local/sbin/pleskito-monitor' < "$(dirname "$0")/monitor.py"
ssh "${ssh_args[@]}" "sudo -n bash -se -- $domain" <<'REMOTE'
set -uo pipefail
source /etc/os-release
[[ $ID == ubuntu ]] || { echo 'Ubuntu erforderlich' >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y nginx postgresql certbot docker.io docker-buildx curl openssl fail2ban python3-systemd iptables
docker buildx version
systemctl enable --now docker nginx postgresql
systemctl enable --now certbot.timer
runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'CREATE DATABASE pleskito'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'pleskito') \gexec
SQL

# Host-Schlüssel bleiben ausserhalb von Docker-Images, Git und PostgreSQL.
proxy=/usr/lib/systemd/systemd-socket-proxyd
[[ -x $proxy ]] || proxy=/lib/systemd/systemd-socket-proxyd
test -x "$proxy" || { echo "systemd-socket-proxyd fehlt." >&2; exit 1; }
getent group pleskito-keys >/dev/null || groupadd --system pleskito-keys
keys=/etc/pleskito
if [[ ! -s $keys/key ]] && [[ $(runuser -u postgres -- psql -XAt -d pleskito -c "SELECT to_regclass('public.administrator') IS NOT NULL") == t ]]; then
    echo 'Bestehende Datenbank ohne Schlüssel. /etc/pleskito aus Sicherung wiederherstellen.' >&2
    exit 1
fi
install -d -m 0750 -o root -g pleskito-keys "$keys"
install -d -m 0700 /srv/pleskito/volumes
for file in key pg; do
    if [[ ! -e $keys/$file ]]; then
        (umask 077; openssl rand -hex 32 > "$keys/$file")
    fi
    grep -Eq '^[0-9a-f]{64}$' "$keys/$file"
    chown root:pleskito-keys "$keys/$file"
    chmod 0640 "$keys/$file"
done
export PL_PG="$(cat "$keys/pg")"
runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -d pleskito <<'SQL'
\getenv secret PL_PG
SET password_encryption = 'scram-sha-256';
SELECT 'CREATE ROLE pleskito_mgr LOGIN CREATEDB CREATEROLE'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='pleskito_mgr') \gexec
ALTER ROLE pleskito_mgr PASSWORD :'secret';
REVOKE ALL ON DATABASE pleskito FROM PUBLIC;
GRANT CONNECT ON DATABASE pleskito TO pleskito_mgr;
GRANT USAGE, CREATE ON SCHEMA public TO pleskito_mgr;
SQL
unset PL_PG
hba=$(runuser -u postgres -- psql -XAt -c 'SHOW hba_file')
if ! grep -q '^# Pleskito access v1$' "$hba"; then
    rules=$(mktemp)
    cat > "$rules" <<'RULES'
# Pleskito access v1
local pleskito pleskito_mgr scram-sha-256
host all pleskito_mgr all reject
host sameuser /^pl_[a-f0-9]{32}$ 127.0.0.1/32 scram-sha-256
host all /^pl_[a-f0-9]{32}$ all reject
RULES
    cat "$hba" >> "$rules"
    cp -p "$hba" "$hba.pleskito.bak"
    cat "$rules" > "$hba"
    rm "$rules"
    if [[ $(runuser -u postgres -- psql -XAt -c 'SELECT count(*) FROM pg_hba_file_rules WHERE error IS NOT NULL') != 0 ]]; then
        cp -p "$hba.pleskito.bak" "$hba"
        echo 'PostgreSQL-Zugriffsregeln ungültig.' >&2
        exit 1
    fi
    runuser -u postgres -- psql -XAt -c 'SELECT pg_reload_conf()'
fi
# Nur über die lokale Docker-Bridge. PostgreSQL bleibt auf Loopback.
gateway=$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}')
[[ $gateway =~ ^[0-9.]+$ ]]
cat > /etc/systemd/system/pleskito-db.socket <<UNIT
[Unit]
After=docker.service
Requires=docker.service
[Socket]
ListenStream=$gateway:15432
BindToDevice=docker0
[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/systemd/system/pleskito-db.service <<UNIT
[Unit]
After=postgresql.service
Requires=pleskito-db.socket
[Service]
ExecStart=$proxy 127.0.0.1:5432
DynamicUser=yes
NoNewPrivileges=yes
UNIT
systemctl daemon-reload
systemctl enable --now pleskito-db.socket

# Parse only the dedicated Nginx log of failed public logins.
touch /var/log/nginx/pleskito-auth.log
chmod 0640 /var/log/nginx/pleskito-auth.log
cat >/etc/fail2ban/filter.d/pleskito.conf <<'FILTER'
[Definition]
failregex = ^\s*<HOST> pleskito-login (?:401|429)\s*$
ignoreregex =
FILTER
ssh_port=$(sshd -T | awk '$1=="port"{print $2}' | paste -sd, -)
[[ $ssh_port =~ ^[0-9]+(,[0-9]+)*$ ]]
cat >/etc/fail2ban/jail.d/pleskito.local <<JAIL
[sshd]
enabled = true
backend = systemd
port = $ssh_port
maxretry = 5
findtime = 10m
bantime = 15m

[pleskito]
enabled = true
filter = pleskito
port = 443
backend = polling
logpath = /var/log/nginx/pleskito-auth.log
maxretry = 7
findtime = 10m
bantime = 10m
JAIL
fail2ban-client -t
systemctl enable --now fail2ban
for attempt in {1..10}; do
    if fail2ban-client ping >/dev/null 2>&1; then break; fi
    sleep 1
done
fail2ban-client reload

install -d -m 0750 -o root -g pleskito-keys /var/lib/pleskito-monitor
cat >/etc/systemd/system/pleskito-monitor.service <<'UNIT'
[Unit]
Description=Pleskito host metrics
After=docker.service fail2ban.service postgresql.service
[Service]
Type=oneshot
ExecStart=/usr/bin/python3 /usr/local/sbin/pleskito-monitor
TimeoutStartSec=65
Nice=10
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/pleskito-monitor
NoNewPrivileges=true
UNIT
cat >/etc/systemd/system/pleskito-monitor.timer <<'UNIT'
[Unit]
Description=Collect Pleskito host metrics
[Timer]
OnBootSec=20s
OnUnitActiveSec=30s
AccuracySec=2s
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now pleskito-monitor.timer
systemctl start pleskito-monitor.service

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
map "$request_method:$uri:$status" $pleskito_failed {
    default 0;
    "POST:/api/auth:401" 1;
    "POST:/api/auth:429" 1;
}
log_format pleskito_auth '$time_iso8601 $remote_addr pleskito-login $status';
server {
    listen 127.0.0.1:8080;
    server_name localhost;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $http_host;
        proxy_read_timeout 300s;
        add_header X-Frame-Options DENY always;
        proxy_hide_header X-Pleskito-Expiry;
        add_header X-Pleskito-Expiry CERT_EXPIRY always;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
    }
}


NGINX
if (( expiry > 0 )); then
    cat >> "$tmp/site" <<'NGINX'
server {
    listen 80;
    server_name BASE_DOMAIN;
    return 308 https://BASE_DOMAIN$request_uri;
}

server {
    listen 443 ssl;
    ssl_certificate /etc/letsencrypt/live/BASE_DOMAIN/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/BASE_DOMAIN/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    server_name BASE_DOMAIN;
    access_log /var/log/nginx/pleskito-auth.log pleskito_auth if=$pleskito_failed;
    if ($host != BASE_DOMAIN) { return 404; }
    add_header X-Frame-Options DENY always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Pleskito-Expiry CERT_EXPIRY always;
    location = /_account {
        internal;
        proxy_pass http://127.0.0.1:3000/api/ready;
        proxy_method GET;
        proxy_pass_request_headers off;
        proxy_pass_request_body off;
        proxy_set_header Content-Length "";
        proxy_set_header Host localhost;
    }
    location / {
        auth_request /_account;
        error_page 403 =404 @locked;
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host BASE_DOMAIN;
        proxy_set_header X-Forwarded-Host BASE_DOMAIN;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_read_timeout 300s;
    }
    location @locked { return 404; }
}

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
    server_name *.BASE_DOMAIN;
NGINX
else
    cat >> "$tmp/site" <<'NGINX'
server {
    listen 80;
    server_name BASE_DOMAIN;
    return 404;
}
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
