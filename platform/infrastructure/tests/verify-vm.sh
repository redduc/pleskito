    #!/bin/bash

PASS=0
FAIL=0

check() {
    if eval "$2" >/dev/null 2>&1; then
        echo "✓ $1"
        ((PASS++))
    else
        echo "✗ $1"
        ((FAIL++))
    fi
}

echo "Pleskito VM verification"
echo "------------------------"

check "Docker installed"       "docker --version"
check "Docker running"         "systemctl is-active docker"
check "Nginx installed"        "nginx -v"
check "Nginx running"          "systemctl is-active nginx"
check "UFW active"             "sudo ufw status | grep -q 'Status: active'"

check "apps directory"         "test -d /srv/pleskito/apps"
check "databases directory"    "test -d /srv/pleskito/databases"
check "backups directory"      "test -d /srv/pleskito/backups"
check "config directory"       "test -d /srv/pleskito/config"

check "Docker access"          "docker ps"

echo "------------------------"
echo "$PASS passed / $FAIL failed"

exit $FAIL