#!/bin/bash

PASS=0
FAIL=0

CORE_URL="http://localhost:4000"

TEST_CONTAINER="pleskito-core-test"
TEST_APP="test-app"
TEST_DOMAIN="test.pleskito.local"
TEST_APP_CONTAINER="pleskito-app-$TEST_APP"


check() {
    if eval "$2" >/dev/null 2>&1; then
        echo "✓ $1"
        ((PASS++))
    else
        echo "✗ $1"
        ((FAIL++))
    fi
}


echo
echo "========================================"
echo " Pleskito Core Verification"
echo "========================================"
echo


# ============================================================
# Cleanup
# ============================================================

docker rm -f "$TEST_CONTAINER" >/dev/null 2>&1 || true
docker rm -f "$TEST_APP_CONTAINER" >/dev/null 2>&1 || true

rm -rf "/srv/pleskito/apps/$TEST_APP"
rm -f "/srv/pleskito/config/nginx/pleskito-$TEST_APP.conf"

mkdir -p "/srv/pleskito/apps/$TEST_APP"


# ============================================================
# Core
# ============================================================

check "Core health endpoint" \
  "curl --fail --silent $CORE_URL/health"


# ============================================================
# Container API
# ============================================================

check "Create test container" \
  "docker run -d --name $TEST_CONTAINER nginx:alpine"

sleep 1

check "Core lists test container" \
  "curl --silent $CORE_URL/containers | grep -q '$TEST_CONTAINER'"

check "Core stops test container" \
  "curl --fail --silent -X POST \
   $CORE_URL/containers/$TEST_CONTAINER/stop"

sleep 1

check "Test container stopped" \
  "test \"\$(docker inspect -f '{{.State.Running}}' $TEST_CONTAINER)\" = false"

check "Core starts test container" \
  "curl --fail --silent -X POST \
   $CORE_URL/containers/$TEST_CONTAINER/start"

sleep 1

check "Test container running" \
  "test \"\$(docker inspect -f '{{.State.Running}}' $TEST_CONTAINER)\" = true"

check "Core restarts test container" \
  "curl --fail --silent -X POST \
   $CORE_URL/containers/$TEST_CONTAINER/restart"

sleep 1

check "Test container running after restart" \
  "test \"\$(docker inspect -f '{{.State.Running}}' $TEST_CONTAINER)\" = true"


# ============================================================
# Application API
# ============================================================

check "Core creates application" \
  "curl --fail --silent \
   -X POST \
   -H 'Content-Type: application/json' \
   -d '{\"name\":\"$TEST_APP\",\"domain\":\"$TEST_DOMAIN\"}' \
   $CORE_URL/apps"

sleep 2

check "Application container exists" \
  "docker inspect $TEST_APP_CONTAINER"

check "Application is running" \
  "test \"\$(docker inspect -f '{{.State.Running}}' $TEST_APP_CONTAINER)\" = true"


# ============================================================
# Application HTTP
# ============================================================

APP_PORT=$(docker inspect \
  -f '{{(index (index .NetworkSettings.Ports "80/tcp") 0).HostPort}}' \
  "$TEST_APP_CONTAINER")

check "Application HTTP responds" \
  "curl --fail --silent http://127.0.0.1:$APP_PORT"

check "Core lists application" \
  "curl --silent $CORE_URL/apps | grep -q '$TEST_APP'"

check "Core returns application domain" \
  "curl --silent $CORE_URL/apps | grep -q '$TEST_DOMAIN'"


# ============================================================
# Nginx Configuration
# ============================================================

NGINX_CONFIG="/srv/pleskito/config/nginx/pleskito-$TEST_APP.conf"

check "Nginx config created" \
  "test -f '$NGINX_CONFIG'"

check "Nginx config contains domain" \
  "grep -q 'server_name $TEST_DOMAIN' '$NGINX_CONFIG'"

check "Nginx config contains application port" \
  "grep -q '127.0.0.1:$APP_PORT' '$NGINX_CONFIG'"


# ============================================================
# Stop Application
# ============================================================

check "Core stops application" \
  "curl --fail --silent \
   -X POST \
   $CORE_URL/apps/$TEST_APP/stop"

sleep 1

check "Application stopped" \
  "test \"\$(docker inspect -f '{{.State.Running}}' $TEST_APP_CONTAINER)\" = false"


# ============================================================
# Start Application
# ============================================================

check "Core starts application" \
  "curl --fail --silent \
   -X POST \
   $CORE_URL/apps/$TEST_APP/start"

sleep 1

check "Application running" \
  "test \"\$(docker inspect -f '{{.State.Running}}' $TEST_APP_CONTAINER)\" = true"


# ============================================================
# Delete Application
# ============================================================

check "Core deletes application" \
  "curl --fail --silent \
   -X DELETE \
   $CORE_URL/apps/$TEST_APP"

sleep 1

check "Application removed" \
  "! docker inspect $TEST_APP_CONTAINER"

check "Nginx config removed" \
  "test ! -f '$NGINX_CONFIG'"


# ============================================================
# Cleanup
# ============================================================

docker rm -f "$TEST_CONTAINER" >/dev/null 2>&1 || true
docker rm -f "$TEST_APP_CONTAINER" >/dev/null 2>&1 || true

rm -rf "/srv/pleskito/apps/$TEST_APP"
rm -f "$NGINX_CONFIG"


# ============================================================
# Result
# ============================================================

echo
echo "----------------------------------------"
echo "$PASS passed / $FAIL failed"

if [ "$FAIL" -gt 0 ]; then
    exit 1
fi
