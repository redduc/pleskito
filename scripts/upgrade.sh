#!/usr/bin/env bash
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
source "$dir/domain.bash"
"$dir/setup-vm.sh" "$@"
"$dir/deploy-pleskito.sh" "$@"
"$dir/verify-vm.sh" "$@"
source "$dir/ssh-args.bash"
if ssh "${ssh_args[@]}" "sudo -n test -s /etc/letsencrypt/live/$domain/fullchain.pem"; then
    code=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "https://$domain/")
    [[ $code == 404 || $code == 200 ]] || { echo "HTTPS-Prüfung fehlgeschlagen ($code)" >&2; exit 1; }
    echo "HTTPS extern geprüft ($code). Vor der Kontoeinrichtung ist 404 erwartet."
fi
echo 'Verwaltung unter http://127.0.0.1:8080 öffnen. Tunnel mit Ctrl+C schliessen.'
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:8080:127.0.0.1:8080 "${ssh_args[@]}"
