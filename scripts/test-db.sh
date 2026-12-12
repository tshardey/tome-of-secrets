#!/usr/bin/env bash
# Local DB tests for the tos_* migrations. Runs inside the postgres:17 `testdb`
# service (docker compose run --rm testdb); never touches a real Supabase project.
#
#   1. start a throwaway cluster under /tmp
#   2. apply supabase/tos-tests/bootstrap.sql (stand-in auth schema and roles)
#   3. apply supabase/migrations/*.sql in name order, skipping library-*
#   4. apply supabase/tos-tests/helpers.sql
#   5. run each supabase/tos-tests/*.test.sql inside begin; ... rollback;
#
# Prints "ok <file>" or "FAIL <file>: <message>" per test file and exits 0
# only when every file passes.
set -euo pipefail

ROOT="${TESTDB_ROOT:-/workspace}"
TEST_DIR="$ROOT/supabase/tos-tests"
MIGRATIONS_DIR="$ROOT/supabase/migrations"
export PGDATA="/tmp/tos-testdb/data"
SOCKET_DIR="/tmp/tos-testdb"
export PGHOST="$SOCKET_DIR"
export PGDATABASE="postgres"
export PGUSER="${PGUSER:-postgres}"

mkdir -p "$SOCKET_DIR"
rm -rf "$PGDATA"
initdb --username="$PGUSER" --auth=trust --no-sync -D "$PGDATA" >/dev/null
pg_ctl -D "$PGDATA" -w -s \
  -o "-c listen_addresses='' -c unix_socket_directories=$SOCKET_DIR -c fsync=off" \
  -l /tmp/tos-testdb/server.log start
trap 'pg_ctl -D "$PGDATA" -m immediate -s stop >/dev/null 2>&1 || true' EXIT

psql_quiet() {
  psql -X -q -v ON_ERROR_STOP=1 "$@"
}

apply_file() {
  if ! out=$(psql_quiet -f "$1" 2>&1); then
    echo "FAIL setup $(basename "$1"):"
    echo "$out"
    exit 1
  fi
}

apply_migrations() {
  local f
  for f in $(ls "$MIGRATIONS_DIR"/*.sql | sort); do
    case "$(basename "$f")" in
      *library-*) continue ;;
    esac
    apply_file "$f"
  done
}

apply_file "$TEST_DIR/bootstrap.sql"
apply_migrations
apply_file "$TEST_DIR/helpers.sql"

status=0
shopt -s nullglob
for t in "$TEST_DIR"/*.test.sql; do
  name="$(basename "$t")"
  if out=$({ echo 'begin;'; cat "$t"; echo; echo 'rollback;'; } | psql_quiet 2>&1); then
    echo "ok $name"
  else
    msg=$(printf '%s\n' "$out" | grep -m1 -oE 'FAIL [^ ].*' || true)
    if [ -z "$msg" ]; then
      msg=$(printf '%s\n' "$out" | grep -m1 -E 'ERROR' || printf '%s' "$out" | head -n1)
    fi
    echo "FAIL $name: $msg"
    status=1
  fi
done

exit $status
