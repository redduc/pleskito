# Gemeinsame Basisdomain für Setup, Deployment und Prüfung.
domain=pleskito.clip.ch
if [[ ! $domain =~ ^([a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$ || ${#domain} -gt 212 ]]; then
    echo 'Ungültige Basisdomain.' >&2
    exit 2
fi
