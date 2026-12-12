#!/usr/bin/env bash
# Local DB tests for the tos_* migrations. Runs inside the postgres:17 `testdb`
# service (docker compose run --rm testdb); never touches a real Supabase project.
#
#   1. start a throwaway cluster under /tmp (superuser: supabase_admin)
#   2. apply supabase/tos-tests/bootstrap.sql as supabase_admin (stand-in auth
#      schema, the API roles, and a non-superuser `postgres` like Supabase's)
#   3. apply supabase/migrations/*.sql in name order as postgres, skipping library-*
#      (TESTDB_APPLY_TWICE=1 applies them a second time, to prove idempotency)
#   4. apply supabase/tos-tests/helpers.sql as postgres
#   5. run each supabase/tos-tests/*.test.sql as postgres inside begin; ... rollback;
#      (test files must not contain their own begin/commit/rollback)
#   6. run the two-session race checks in supabase/tos-tests/race.sh (these commit;
#      the cluster is thrown away afterwards)
#
# Prints "ok <file>" or "FAIL <file>: <message>" per test file and exits 0
# only when every file passes.
set -euo pipefail
export LC_ALL=C

ROOT="${TESTDB_ROOT:-/workspace}"
# Test files read shared fixtures from the repo (split-fixtures.test.sql).
export TESTDB_ROOT="$ROOT"
TEST_DIR="$ROOT/supabase/tos-tests"
MIGRATIONS_DIR="$ROOT/supabase/migrations"
SOCKET_DIR="/tmp/tos-testdb"
export PGDATA="$SOCKET_DIR/data"
export PGHOST="$SOCKET_DIR"
export PGDATABASE="postgres"
ADMIN="supabase_admin"

mkdir -p "$SOCKET_DIR"
rm -rf "$PGDATA"
initdb --username="$ADMIN" --auth=trust --no-sync -D "$PGDATA" >/dev/null
pg_ctl -D "$PGDATA" -w -s \
  -o "-c listen_addresses='' -c unix_socket_directories=$SOCKET_DIR -c fsync=off" \
  -l "$SOCKET_DIR/server.log" start \
  || { cat "$SOCKET_DIR/server.log"; exit 1; }
trap 'pg_ctl -D "$PGDATA" -m immediate -s stop >/dev/null 2>&1 || true' EXIT

psql_quiet() {
  psql -X -q -v ON_ERROR_STOP=1 "$@"
}

apply_file() { # <role> <file>
  if ! out=$(psql_quiet -U "$1" -f "$2" 2>&1); then
    echo "FAIL setup $(basename "$2"):"
    echo "$out"
    exit 1
  fi
  # Surface the migration's own report (what `db push` would print).
  printf '%s
' "$out" | grep -E 'NOTICE: +tos_' | sed "s|^|  $(basename "$2"): |" || true
}

# Pre-existing saves are committed just before the save-parts migration, as
# production has them when the maintainer runs `supabase db push`
# (checked by seeded.test.sql). Seeded once, on the first pass only.
SEED_BEFORE="20261212120000_tos-save-parts.sql"
seeded=0
apply_migrations() {
  local f
  for f in "$MIGRATIONS_DIR"/*.sql; do
    case "$(basename "$f")" in
      *library-*) continue ;;
    esac
    if [ "$seeded" = 0 ] && [ "$(basename "$f")" = "$SEED_BEFORE" ]; then
      apply_file postgres "$TEST_DIR/seed-before-save-parts.sql"
      seeded=1
    fi
    apply_file postgres "$f"
  done
}

apply_file "$ADMIN" "$TEST_DIR/bootstrap.sql"
apply_migrations
if [ "${TESTDB_APPLY_TWICE:-}" = "1" ]; then
  echo "applying migrations a second time (TESTDB_APPLY_TWICE=1)"
  apply_migrations
fi
apply_file postgres "$TEST_DIR/helpers.sql"

shopt -s nullglob
tests=("$TEST_DIR"/*.test.sql)
if [ "${#tests[@]}" -eq 0 ]; then
  echo "FAIL no test files in $TEST_DIR"
  exit 1
fi

status=0
for t in "${tests[@]}"; do
  name="$(basename "$t")"
  if grep -qiE '^[[:space:]]*(begin|commit|rollback|start[[:space:]]+transaction)[[:space:]]*;' "$t"; then
    echo "FAIL $name: test files must not contain transaction control"
    status=1
    continue
  fi
  if out=$({ echo 'begin;'; cat "$t"; echo; echo 'rollback;'; } | psql_quiet -U postgres 2>&1); then
    echo "ok $name"
  else
    msg=$(printf '%s\n' "$out" | grep -m1 -oE 'ERROR: +FAIL .*' | sed -E 's/^ERROR: +//' || true)
    if [ -z "$msg" ]; then
      msg=$(printf '%s\n' "$out" | grep -m1 -E 'ERROR' || printf '%s' "$out" | head -n1)
    fi
    echo "FAIL $name: $msg"
    status=1
  fi
done

# shellcheck source=../supabase/tos-tests/race.sh
source "$TEST_DIR/race.sh"
run_race_checks || status=1

exit $status
