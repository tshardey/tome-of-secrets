# Two-session race checks, sourced by scripts/test-db.sh after the *.test.sql
# files. Each case runs two real connections at once: session 1 writes and
# holds its transaction open for 1.5 s; session 2 writes 0.5 s in. These
# commit to the throwaway test cluster (fine: it is discarded after the run).
#
# In every case the second writer must either get a conflict or be serialised
# behind the first. Nothing may be silently overwritten, and nothing may fail
# with a deadlock or other error.

race_sql() { # <sql> -> last non-empty output line
  psql -X -q -tA -v ON_ERROR_STOP=1 -U postgres -c "$1" 2>&1 | sed '/^$/d' | tail -n1
}

race_fail=0
race_report() { # <case> ok|fail <detail>
  if [ "$2" = "ok" ]; then
    echo "ok race.sh: $1"
  else
    echo "FAIL race.sh: $1: $3"
    race_fail=1
  fi
}

# SQL fragments, run as user <u> inside an explicit transaction.
rpc_sql() { # <u> <changes-json> <device>
  printf "begin; select tests.as_user('%s'); select public.tos_apply_change_set('%s'::jsonb, '%s', 20);" "$1" "$2" "$3"
}
plain_update_sql() { # <u> <level>  (a direct UPDATE: no upsert, so no BEFORE INSERT firing)
  printf "begin; select tests.as_user('%s'); update public.tos_saves set data = tests.legacy_snapshot('%s', '{}') where user_id = auth.uid(); select 'legacy-ok';" "$1" "$2"
}
legacy_sql() { # <u> <level>  (an old client upserting the whole save)
  printf "begin; select tests.as_user('%s'); select tests.legacy_upsert(tests.legacy_snapshot('%s', '{}')); select 'legacy-ok';" "$1" "$2"
}

# Runs <s1-sql> (held open) and <s2-sql> concurrently; sets S1 and S2 to each
# session's last output line (an error message if one failed).
race_pair() { # <s1-sql> <s2-sql>
  local s1_out="/tmp/tos-testdb/race-s1.out"
  { psql -X -q -tA -v ON_ERROR_STOP=1 -U postgres -c "$1 select pg_sleep(1.5); commit;" 2>&1 \
      | sed '/^$/d' > "$s1_out"; } &
  local s1_pid=$!
  sleep 0.5
  S2=$(race_sql "$2 commit;")
  wait "$s1_pid" || true
  # The first non-empty line is the write's result (or the error, if it failed).
  S1=$(head -n1 "$s1_out")
}

save_state() { # <u> -> "revision|level"
  race_sql "select revision || '|' || coalesce(data->'data'->'formData'->>'level', '') from public.tos_saves where user_id = '$1'"
}

run_race_checks() {
  local u

  # 1. First-ever write for a user (no tos_saves row yet), two RPCs at base 0.
  u=$(race_sql "select tests.make_user()")
  race_pair "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"s1"}]' s1)" \
            "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"s2"}]' s2)"
  if [[ "$S1" == *'"applied"'* && "$S2" == *'"conflict"'* && "$(save_state "$u")" == "1|s1" ]]; then
    race_report "first_write_two_rpcs_second_conflicts" ok
  else race_report "first_write_two_rpcs_second_conflicts" fail "s1=$S1 s2=$S2 save=$(save_state "$u")"; fi

  # 2. Existing save at r1, two RPCs at base 1 (two tabs or two devices).
  u=$(race_sql "select tests.make_user()")
  race_sql "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"r1"}]' setup) commit;" >/dev/null
  race_pair "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":1,"value":"s1"}]' s1)" \
            "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":1,"value":"s2"}]' s2)"
  if [[ "$S1" == *'"applied"'* && "$S2" == *'"conflict"'* && "$(save_state "$u")" == "2|s1" ]]; then
    race_report "stale_base_two_rpcs_second_conflicts" ok
  else race_report "stale_base_two_rpcs_second_conflicts" fail "s1=$S1 s2=$S2 save=$(save_state "$u")"; fi

  # 3. Existing save at r1; an old client's upsert holds, then an RPC at base 1.
  u=$(race_sql "select tests.make_user()")
  race_sql "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"r1"}]' setup) commit;" >/dev/null
  race_pair "$(legacy_sql "$u" old)" \
            "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":1,"value":"new"}]' s2)"
  if [[ "$S1" == "legacy-ok" && "$S2" == *'"conflict"'* && "$(save_state "$u")" == "2|old" ]]; then
    race_report "legacy_then_rpc_rpc_conflicts" ok
  else race_report "legacy_then_rpc_rpc_conflicts" fail "s1=$S1 s2=$S2 save=$(save_state "$u")"; fi

  # 4. Existing save at r1; an RPC holds, then an old client's upsert (it
  #    replaces the whole save, as today, after the RPC: serialised, no error).
  u=$(race_sql "select tests.make_user()")
  race_sql "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"r1"}]' setup) commit;" >/dev/null
  race_pair "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":1,"value":"new"}]' s1)" \
            "$(legacy_sql "$u" old)"
  if [[ "$S1" == *'"applied"'* && "$S2" == "legacy-ok" && "$(save_state "$u")" == "3|old" ]]; then
    race_report "rpc_then_legacy_serialised" ok
  else race_report "rpc_then_legacy_serialised" fail "s1=$S1 s2=$S2 save=$(save_state "$u")"; fi

  # 5. First-ever write: an old client's insert holds, then an RPC at base 0.
  u=$(race_sql "select tests.make_user()")
  race_pair "$(legacy_sql "$u" old)" \
            "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"new"}]' s2)"
  if [[ "$S1" == "legacy-ok" && "$S2" == *'"conflict"'* && "$(save_state "$u")" == "1|old" ]]; then
    race_report "first_write_legacy_then_rpc_rpc_conflicts" ok
  else race_report "first_write_legacy_then_rpc_rpc_conflicts" fail "s1=$S1 s2=$S2 save=$(save_state "$u")"; fi

  # 6. First-ever write: an RPC holds, then an old client's upsert.
  u=$(race_sql "select tests.make_user()")
  race_pair "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"new"}]' s1)" \
            "$(legacy_sql "$u" old)"
  if [[ "$S1" == *'"applied"'* && "$S2" == "legacy-ok" && "$(save_state "$u")" == "2|old" ]]; then
    race_report "first_write_rpc_then_legacy_serialised" ok
  else race_report "first_write_rpc_then_legacy_serialised" fail "s1=$S1 s2=$S2 save=$(save_state "$u")"; fi

  # 7. Existing save at r1; a plain UPDATE holds, then an RPC at base 1.
  u=$(race_sql "select tests.make_user()")
  race_sql "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"r1"}]' setup) commit;" >/dev/null
  race_pair "$(plain_update_sql "$u" old)"             "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":1,"value":"new"}]' s2)"
  if [[ "$S1" == "legacy-ok" && "$S2" == *'"conflict"'* && "$(save_state "$u")" == "2|old" ]]; then
    race_report "plain_update_then_rpc_rpc_conflicts" ok
  else race_report "plain_update_then_rpc_rpc_conflicts" fail "s1=$S1 s2=$S2 save=$(save_state "$u")"; fi

  # 8. Existing save at r1; an RPC holds, then a plain UPDATE.
  u=$(race_sql "select tests.make_user()")
  race_sql "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":0,"value":"r1"}]' setup) commit;" >/dev/null
  race_pair "$(rpc_sql "$u" '[{"part_key":"form.level","base_revision":1,"value":"new"}]' s1)"             "$(plain_update_sql "$u" old)"
  if [[ "$S1" == *'"applied"'* && "$S2" == "legacy-ok" && "$(save_state "$u")" == "3|old" ]]; then
    race_report "rpc_then_plain_update_serialised" ok
  else race_report "rpc_then_plain_update_serialised" fail "s1=$S1 s2=$S2 save=$(save_state "$u")"; fi

  return $race_fail
}
