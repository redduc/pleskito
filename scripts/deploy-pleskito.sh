#!/usr/bin/env bash
set -euo pipefail
# Gemeinsame SSH-Argumente vor dem ersten Remote-Aufruf laden.
source "$(dirname "$0")/ssh-args.bash"
source "$(dirname "$0")/domain.bash"
cd "$(dirname "$0")/../admin"
# Nur die versionierten Build-Eingaben des aktuellen Grundgerüsts übertragen.
image=$(COPYFILE_DISABLE=1 tar -cf - Dockerfile package.json package-lock.json tsconfig.json app |
    ssh "${ssh_args[@]}" 'sudo -n docker buildx build --builder default --load -q -t pleskito-admin:candidate -')
[[ $image =~ ^sha256:[a-f0-9]{64}$ ]] || { echo 'Ungültige Image-ID' >&2; exit 1; }
ssh "${ssh_args[@]}" "sudo -n bash -se -- $image $domain" <<'REMOTE'
set -uo pipefail
exec 9>/run/lock/pleskito-deploy.lock
flock -n 9 || { echo 'Deployment läuft bereits.' >&2; exit 1; }
name=pleskito-admin
previous=$name-previous
image=$1
if docker container inspect "$previous" >/dev/null 2>&1; then
    echo "Bitte den vorherigen Container $previous prüfen." >&2
    exit 1
fi
test -S /var/run/docker.sock
socket_group=$(stat -c %g /var/run/docker.sock)
docker network inspect pleskito-management >/dev/null 2>&1 || docker network create pleskito-management
had_old=false
if docker container inspect "$name" >/dev/null 2>&1; then
    test "$(docker inspect -f '{{index .Config.Labels "pleskito.role"}}' "$name")" = admin
    docker rename "$name" "$previous"
    had_old=true
fi
rollback() {
    if [[ $(docker inspect -f '{{index .Config.Labels "pleskito.role"}}' "$name" 2>/dev/null || true) == admin ]]; then
        docker rm -f "$name"
    fi
    if $had_old; then
        docker rename "$previous" "$name"
        docker start "$name"
    fi
}
trap rollback EXIT
if $had_old; then docker stop "$previous"; fi
docker run -d --name "$name" --label pleskito.role=admin --restart unless-stopped \
    --group-add "$(stat -c %g /etc/pleskito)" \
    --mount type=bind,source=/var/lib/pleskito-monitor,target=/run/metrics,readonly \
    --mount type=bind,source=/etc/pleskito,target=/run/pleskito,readonly \
    --mount type=bind,source=/var/run/postgresql,target=/var/run/postgresql,readonly \
    --env "PLESKITO_DOMAIN=$2" --network pleskito-management --group-add "$socket_group" \
    --mount type=bind,source=/var/run/docker.sock,target=/var/run/docker.sock \
    -p 127.0.0.1:3000:3000 "$image"
for attempt in {1..30}; do
    if curl -fs --max-time 3 http://127.0.0.1:8080/ | grep -i 'pleskito' >/dev/null &&
       curl -fs --max-time 3 http://127.0.0.1:8080/api/health >/dev/null; then
        trap - EXIT
        if $had_old; then docker rm "$previous"; fi
        echo 'Pleskito antwortet über Nginx.'
        exit 0
    fi
    sleep 1
done
echo 'Startprüfung fehlgeschlagen.' >&2
exit 1
REMOTE
