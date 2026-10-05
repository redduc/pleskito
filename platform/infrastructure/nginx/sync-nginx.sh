#!/bin/bash
set -e

SOURCE="/srv/pleskito/config/nginx"
TARGET="/etc/nginx/sites-enabled"

mkdir -p "$SOURCE"

echo "Synchronizing Pleskito Nginx configuration..."

rm -f "$TARGET"/pleskito-*.conf

for FILE in "$SOURCE"/*.conf; do
    [ -e "$FILE" ] || continue

    NAME=$(basename "$FILE")
    cp "$FILE" "$TARGET/$NAME"
done

nginx -t
systemctl reload nginx

echo "✓ Nginx configuration synchronized"

