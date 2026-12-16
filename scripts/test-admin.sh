#!/usr/bin/env bash
# Start a disposable PostgreSQL cluster. Never use a configured production database.
set -euo pipefail
cd "$(dirname "$0")/../admin"
export PGHOST=127.0.0.1 PGPORT=57329 PLESKITO_TEST=1
unset PGSERVICE PGSERVICEFILE PGOPTIONS PGDATABASE PGUSER
tmp=$(mktemp -d)
export PLESKITO_KEYS="$tmp"
cleanup() {
    if [[ -f $tmp/data/postmaster.pid ]]; then
        pg_ctl -D "$tmp/data" -m immediate stop
    fi
    rm -rf "$tmp"
}
trap cleanup EXIT
openssl rand -hex 32 > "$tmp/pg"
openssl rand -hex 32 > "$tmp/key"
openssl rand -hex 32 > "$tmp/postgres"
export PGPASSWORD="$(cat "$tmp/postgres")"
initdb -D "$tmp/data" -U postgres --pwfile="$tmp/postgres" -A scram-sha-256 --no-locale -E UTF8 >/dev/null
# Test the same app role restrictions. The test admin uses TCP on loopback instead of a host socket.
sed -n '/^host sameuser /p; /^host all \/\^pl_/p' ../scripts/setup-vm.sh > "$tmp/access"
cat "$tmp/data/pg_hba.conf" >> "$tmp/access"
cat "$tmp/access" > "$tmp/data/pg_hba.conf"
pg_ctl -D "$tmp/data" -l "$tmp/log" -o '-k "" -p 57329 -h 127.0.0.1' start
node - <<'JS'
const {Client}=require('pg')
const password=require('node:fs').readFileSync(process.env.PLESKITO_KEYS+'/pg','utf8').trim()
async function prepare(){
 const admin=new Client({user:'postgres',database:'postgres'})
 await admin.connect()
 await admin.query('create database pleskito')
 await admin.query("create role pleskito_mgr login createdb createrole password '"+password+"'")
 await admin.end()
 const db=new Client({user:'postgres',database:'pleskito'})
 await db.connect()
 await db.query('GRANT CREATE, USAGE ON SCHEMA public TO pleskito_mgr')
 await db.end()
}
prepare()
JS
unset PGPASSWORD
node --test tests/containers.mjs
