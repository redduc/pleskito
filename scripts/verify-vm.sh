#!/usr/bin/env bash
set -euo pipefail
# Gemeinsame SSH-Argumente vor dem ersten Remote-Aufruf laden.
source "$(dirname "$0")/ssh-args.bash"
source "$(dirname "$0")/domain.bash"
ssh "${ssh_args[@]}" "sudo -n bash -s -- $domain" <<'REMOTE'
set -uo pipefail
failed=0
check() {
    local title=$1
    shift
    if "$@" >/dev/null; then
        echo "OK   $title"
    else
        echo "FAIL $title" >&2
        failed=1
    fi
}
check Docker docker info
check Buildx docker buildx version
check Nginx nginx -t
check SSH-Schutz fail2ban-client status sshd
check Login-Schutz fail2ban-client status pleskito
check Monitoring systemctl is-active pleskito-monitor.timer
check Messwerte python3 -c 'import json,time,sys; d=json.load(open("/var/lib/pleskito-monitor/metrics.json")); sys.exit(not (0<=time.time()-d["time"]<120 and all(d["jails"].values()) and d["containers"] is not None))'
check PostgreSQL runuser -u postgres -- psql -X -d pleskito -c 'SELECT 1'
check Certbot certbot --version
check Certbot-Timer systemctl is-active certbot.timer
check Verwaltungsapp curl -fsS --max-time 5 http://127.0.0.1:3000/
check Reverse-Proxy curl -fsS --max-time 5 http://127.0.0.1:8080/
check Verwaltung-DB-Docker curl -fsS --max-time 5 http://127.0.0.1:8080/api/health
check App-Datenbankzugang systemctl is-active pleskito-db.socket
bridge_check() {
    local image
    image=$(docker inspect -f '{{.Image}}' pleskito-admin) || return 1
    docker run --rm --network bridge --add-host pleskito-db:host-gateway "$image" node -e '
        const socket = require("node:net").connect(15432, "pleskito-db", () => {
            socket.write(Buffer.from([0,0,0,8,4,210,22,47]))
        })
        socket.setTimeout(5000, () => process.exit(1))
        socket.on("error", () => process.exit(1))
        socket.on("end", () => process.exit(1))
        socket.once("data", data => process.exit(["N","S"].includes(data.toString()) ? 0 : 1))
    '
}
check PostgreSQL-Bridge bridge_check
unauthenticated() {
    [[ $(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/api/containers) == 401 ]]
}
check Anmeldeschutz unauthenticated
# Die reservierte Subdomain hat keine App und muss nach dem Routing 404 liefern.
reserved_host() {
    local protocol=$1 port=$2 host=admin.$3 code
    code=$(curl --noproxy '*' --resolve "$host:$port:127.0.0.1" -sS --max-time 5 -o /dev/null -w '%{http_code}' "$protocol://$host/") || return 1
    [[ $code == 404 ]]
}
redirect() {
    local result
    result=$(curl --noproxy '*' -sS --max-time 5 -o /dev/null -w '%{http_code} %{redirect_url}' -H "Host: admin.$1" 'http://127.0.0.1/test?q=1') || return 1
    [[ $result == "308 https://admin.$1/test?q=1" ]]
}
chain="/etc/letsencrypt/live/$1/fullchain.pem"
if [[ -s $chain ]]; then
    check HTTP-Redirect redirect "$1"
    check HTTPS-Routing reserved_host https 443 "$1"
    check Zertifikat openssl x509 -in "$chain" -noout -checkend 0
    if ! openssl x509 -in "$chain" -noout -checkend 2592000 >/dev/null; then
        echo 'WARN Zertifikat innerhalb von 30 Tagen fällig oder abgelaufen. Manuell erneuern.'
    fi
else
    check HTTP-Routing reserved_host http 80 "$1"
fi
exit "$failed"
REMOTE
