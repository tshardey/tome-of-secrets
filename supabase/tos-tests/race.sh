# Two-session race checks, sourced by scripts/test-db.sh after the *.test.sql
# files. Each case runs two real connections at once: session 1 writes and
# holds its transaction open; session 2 writes while it is held. These commit
# to the throwaway test cluster (fine: it is discarded after the run).
#
# Every case: session 2 must get a conflict (or be serialised behind session 1)
# and nothing may be silently overwritten.

race_sql() { # <sql...> -> last non-empty output line
  psql -X -q -tA -v ON_ERROR_STOP=1 -U postgres -c "$1" 2>&1 | sed '/^$/d' | tail -n1
}

race_fail=0
race_report() { # <case> <condition-result> <detail>
  if [ "$2" = "ok" ]; then
    echo "ok race.sh: $1"
  else
    echo "FAIL race.sh: $1: $3"
    race_fail=1
  fi
}

race_apply_sql() { # <user> <changes-json> <device> -> sql that applies as user
  printf "begin; select tests.as_user('%s'); select public.tos_apply_change_set('%s'::jsonb, '%s', 20);" "$1" "$2" "$3"
}

# Session 1 applies, then holds its transaction for 1.5 s; session 2 applies 0.5 s in.
race_two_rpcs() { # <case> <user> <s1-changes> <s2-changes>
  local s1_out="/tmp/tos-testdb/race-s1.out"
  { psql -X -q -tA -v ON_ERROR_STOP=1 -U postgres -c \
      "$(race_apply_sql "$2" "$3" s1) select pg_sleep(1.5); commit;" 2>&1 \
      | sed '/^$/d' > "$s1_out"; } &
  local s1_pid=$!
  sleep 0.5
  local s2
  s2=$(race_sql "$(race_apply_sql "$2" "$4" s2) commit;")
  wait "$s1_pid"
  local s1
  s1=$(head -n1 "$s1_out")
  local level
  level=$(race_sql "select data->'data'->'formData'->>'level' from public.tos_saves where user_id = '$2'")
  if [[ "$s1" == *'"applied"'* && "$s2" == *'"conflict"'* && "$level" == "s1" ]]; then
    race_report "$1" ok
  else
    race_report "$1" fail "s1=$s1 s2=$s2 level=$level"
  fi
}

run_race_checks() {
  local u
  # First-ever write for a user (no tos_saves row yet), both sessions at base 0.
  u=$(race_sql "select tests.make_user()")
  race_two_rpcs "first_write_race_second_conflicts" "$u" \
    '[{"part_key":"form.level","base_revision":0,"value":"s1"}]' \
    '[{"part_key":"form.level","base_revision":0,"value":"s2"}]'

  # Existing save at r1, both sessions at base 1 (two tabs or two devices).
  u=$(race_sql "select tests.make_user()")
  race_sql "$(race_apply_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"r1"}]' setup) commit;" >/dev/null
  race_two_rpcs "stale_base_race_second_conflicts" "$u" \
    '[{"part_key":"form.level","base_revision":1,"value":"s1"}]' \
    '[{"part_key":"form.level","base_revision":1,"value":"s2"}]'

  return $race_fail
}
