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
check PostgreSQL runuser -u postgres -- psql -X -d pleskito -c 'SELECT 1'
check Certbot certbot --version
check Erneuerung systemctl is-active certbot.timer
check Verwaltungsapp curl -fsS --max-time 5 http://127.0.0.1:3000/
check Reverse-Proxy curl -fsS --max-time 5 http://127.0.0.1:8080/
check Container-API curl -fsS --max-time 5 http://127.0.0.1:8080/api/containers
reserved_host() {
    [[ $(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -H "Host: admin.$1" http://127.0.0.1/) == 404 ]]
}
check HTTP-Routing reserved_host "$1"
exit "$failed"
REMOTE
