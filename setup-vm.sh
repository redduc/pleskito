#!/bin/bash
set -e

source secrets/server.env

KEY="secrets/pleskito_vm"
ENV="secrets/platform.env"

SERVER="${SERVER_USER}@${SERVER_IP}"

echo
echo "========================================"
echo " Pleskito VM Setup"
echo "========================================"
echo


# ============================================================
# 0. Verify local configuration
# ============================================================

echo "[0] Verifying local configuration..."

FILES=(
  "platform/infrastructure/tests/verify-vm.sh"
  "platform/docker/system/mariadb/compose.yaml"
  "platform/infrastructure/nginx/sync-nginx.sh"
  "platform/infrastructure/nginx/pleskito-nginx-sync.service"
  "platform/infrastructure/nginx/pleskito-nginx-sync.path"
  "platform/core/Dockerfile"
  "platform/core/src/server.ts"
  "platform/admin/Dockerfile"
  "platform/admin/package.json"
  "platform/admin/app/layout.tsx"
  "platform/admin/app/page.tsx"
  "platform/admin/app/globals.css"
)

for FILE in "${FILES[@]}"; do
  if [ ! -f "$FILE" ]; then
    echo "✗ Missing file: $FILE"
    exit 1
  fi
done

if [ -z "$PLESKITO_DOMAIN" ]; then
  echo "✗ PLESKITO_DOMAIN missing"
  exit 1
fi

if [ -z "$LETSENCRYPT_EMAIL" ]; then
  echo "✗ LETSENCRYPT_EMAIL missing"
  exit 1
fi

echo "✓ Local configuration verified"
echo


# ============================================================
# 1. Verify base VM
# ============================================================

echo "[1] Verifying base VM..."

ssh -i "$KEY" "$SERVER" \
  'bash -s' < platform/infrastructure/tests/verify-vm.sh

echo "✓ Base VM verified"
echo


# ============================================================
# 2. Upload secrets
# ============================================================

echo "[2] Uploading platform secrets..."

scp -i "$KEY" \
  "$ENV" \
  "$SERVER:/srv/pleskito/config/platform.env"

ssh -i "$KEY" "$SERVER" \
  'chmod 600 /srv/pleskito/config/platform.env'

echo "✓ Secrets installed"
echo


# ============================================================
# 3. Deploy MariaDB
# ============================================================

echo "[3] Deploying MariaDB..."

ssh -i "$KEY" "$SERVER" \
  'mkdir -p /srv/pleskito/config/mariadb'

scp -i "$KEY" \
  platform/docker/system/mariadb/compose.yaml \
  "$SERVER:/srv/pleskito/config/mariadb/compose.yaml"

ssh -i "$KEY" "$SERVER" \
  'docker compose \
     --env-file /srv/pleskito/config/platform.env \
     -f /srv/pleskito/config/mariadb/compose.yaml \
     up -d'

echo "✓ MariaDB deployed"
echo


# ============================================================
# 4. Prepare infrastructure
# ============================================================

echo "[4] Preparing infrastructure..."

ssh -i "$KEY" "$SERVER" \
  'sudo mkdir -p /srv/pleskito/config/nginx &&
   sudo mkdir -p /var/www/letsencrypt &&
   sudo chown -R deploy:deploy /srv/pleskito/config/nginx &&
   sudo chown -R deploy:deploy /var/www/letsencrypt'

echo "✓ Infrastructure ready"
echo


# ============================================================
# 5. Deploy Core
# ============================================================

echo "[5] Deploying Pleskito Core..."

docker build \
  --platform linux/amd64 \
  -t pleskito-core:latest \
  platform/core

docker save pleskito-core:latest | gzip | \
  ssh -i "$KEY" "$SERVER" \
  'gunzip | docker load'

ssh -i "$KEY" "$SERVER" \
  'docker rm -f pleskito-core 2>/dev/null || true'

ssh -i "$KEY" "$SERVER" \
  'docker run -d \
    --name pleskito-core \
    --restart unless-stopped \
    --network pleskito-net \
    -p 127.0.0.1:4000:4000 \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v /srv/pleskito/apps:/srv/pleskito/apps \
    -v /srv/pleskito/config/nginx:/srv/pleskito/config/nginx \
    pleskito-core:latest'

sleep 3

ssh -i "$KEY" "$SERVER" \
  'curl --fail --silent http://localhost:4000/health >/dev/null'

echo "✓ Pleskito Core deployed"
echo


# ============================================================
# 6. Install Nginx integration
# ============================================================

echo "[6] Installing Nginx integration..."

scp -i "$KEY" \
  platform/infrastructure/nginx/sync-nginx.sh \
  "$SERVER:/tmp/pleskito-nginx-sync"

scp -i "$KEY" \
  platform/infrastructure/nginx/pleskito-nginx-sync.service \
  "$SERVER:/tmp/pleskito-nginx-sync.service"

scp -i "$KEY" \
  platform/infrastructure/nginx/pleskito-nginx-sync.path \
  "$SERVER:/tmp/pleskito-nginx-sync.path"

ssh -i "$KEY" "$SERVER" \
  'sudo mv /tmp/pleskito-nginx-sync /usr/local/bin/pleskito-nginx-sync &&
   sudo chmod 755 /usr/local/bin/pleskito-nginx-sync &&
   sudo mv /tmp/pleskito-nginx-sync.service /etc/systemd/system/pleskito-nginx-sync.service &&
   sudo mv /tmp/pleskito-nginx-sync.path /etc/systemd/system/pleskito-nginx-sync.path &&
   sudo systemctl daemon-reload &&
   sudo systemctl enable --now pleskito-nginx-sync.path'

echo "✓ Nginx integration installed"
echo


# ============================================================
# 7. Install Certbot
# ============================================================

echo "[7] Installing Let's Encrypt..."

ssh -i "$KEY" "$SERVER" \
  'if ! command -v certbot >/dev/null 2>&1; then
      sudo apt-get update -qq
      sudo apt-get install -y certbot
   fi'

echo "✓ Certbot installed"
echo


# ============================================================
# 8. Remove old Pleskito demo application
# ============================================================

# ============================================================
# 8. Remove old Pleskito demo application
# ============================================================

echo "[8] Removing old Pleskito demo..."

ssh -i "$KEY" "$SERVER" \
  'docker rm -f pleskito-app-pleskito 2>/dev/null || true
   sudo rm -rf /srv/pleskito/apps/pleskito
   rm -f /srv/pleskito/config/nginx/pleskito-pleskito.conf'

echo "✓ Old demo removed"
echo


# ============================================================
# 9. Build Admin
# ============================================================

echo "[9] Building Pleskito Admin..."

docker build \
  --platform linux/amd64 \
  -t pleskito-admin:latest \
  platform/admin

echo "✓ Admin image built"
echo


# ============================================================
# 10. Transfer Admin
# ============================================================

echo "[10] Transferring Pleskito Admin..."

docker save pleskito-admin:latest | gzip | \
  ssh -i "$KEY" "$SERVER" \
  'gunzip | docker load'

echo "✓ Admin image transferred"
echo


# ============================================================
# 11. Start Admin
# ============================================================

echo "[11] Starting Pleskito Admin..."

ssh -i "$KEY" "$SERVER" \
  'docker rm -f pleskito-admin 2>/dev/null || true'

ssh -i "$KEY" "$SERVER" \
  'docker run -d \
    --name pleskito-admin \
    --restart unless-stopped \
    --network pleskito-net \
    -p 127.0.0.1:3000:3000 \
    -e PLESKITO_CORE_URL=http://pleskito-core:4000 \
    pleskito-admin:latest'

sleep 3

ssh -i "$KEY" "$SERVER" \
  'curl --fail --silent http://127.0.0.1:3000 >/dev/null'

echo "✓ Pleskito Admin running"
echo


# ============================================================
# 12. Configure HTTP
# ============================================================

echo "[12] Configuring HTTP..."

ssh -i "$KEY" "$SERVER" \
  "cat > /srv/pleskito/config/nginx/pleskito-admin.conf <<EOF
server {
    listen 80;
    server_name $PLESKITO_DOMAIN;

    location /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;

        proxy_set_header Host \\\$host;
        proxy_set_header X-Real-IP \\\$remote_addr;
        proxy_set_header X-Forwarded-For \\\$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \\\$scheme;
    }
}
EOF"

sleep 3

echo "✓ HTTP configured"
echo


# ============================================================
# 13. Certificate
# ============================================================

echo "[13] Configuring certificate..."

CERT_EXISTS=$(ssh -i "$KEY" "$SERVER" \
  "sudo test -f /etc/letsencrypt/live/$PLESKITO_DOMAIN/fullchain.pem &&
   echo yes || echo no")

if [ "$CERT_EXISTS" = "no" ]; then

  ssh -i "$KEY" "$SERVER" \
    "sudo certbot certonly \
      --webroot \
      --webroot-path /var/www/letsencrypt \
      --non-interactive \
      --agree-tos \
      --email '$LETSENCRYPT_EMAIL' \
      -d '$PLESKITO_DOMAIN'"

  echo "✓ Certificate created"

else

  echo "✓ Certificate already exists"

fi

echo


# ============================================================
# 14. Configure HTTPS
# ============================================================

echo "[14] Configuring HTTPS..."

ssh -i "$KEY" "$SERVER" \
  "cat > /srv/pleskito/config/nginx/pleskito-admin.conf <<EOF
server {
    listen 80;
    server_name $PLESKITO_DOMAIN;

    location /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
    }

    location / {
        return 301 https://\\\$host\\\$request_uri;
    }
}

server {
    listen 443 ssl;
    server_name $PLESKITO_DOMAIN;

    ssl_certificate /etc/letsencrypt/live/$PLESKITO_DOMAIN/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$PLESKITO_DOMAIN/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;

        proxy_set_header Host \\\$host;
        proxy_set_header X-Real-IP \\\$remote_addr;
        proxy_set_header X-Forwarded-For \\\$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \\\$scheme;
    }
}
EOF"

sleep 3

echo "✓ HTTPS configured"
echo


# ============================================================
# 15. Certificate renewal
# ============================================================

echo "[15] Enabling certificate renewal..."

ssh -i "$KEY" "$SERVER" \
  'sudo systemctl enable --now certbot.timer >/dev/null 2>&1 || true'

echo "✓ Certificate renewal enabled"
echo


# ============================================================
# 16. Verify deployment
# ============================================================

echo "[16] Verifying deployment..."

curl --fail --silent \
  "https://$PLESKITO_DOMAIN" \
  >/dev/null

ssh -i "$KEY" "$SERVER" \
  'curl --fail --silent http://localhost:4000/health >/dev/null'

echo "✓ Deployment verified"
echo


echo "========================================"
echo " Pleskito setup completed"
echo "========================================"
echo
echo "https://$PLESKITO_DOMAIN"
echo

