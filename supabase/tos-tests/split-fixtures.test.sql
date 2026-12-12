-- Stage 2 Task 2: the server's tos_split_save and the client's snapshotToParts
-- (assets/js/services/saveParts.js) agree on every case in the shared fixtures
-- file tests/fixtures/save-parts-cases.json (also checked by tests/saveParts.test.js).
-- TESTDB_ROOT is exported by scripts/test-db.sh (the repo root, /workspace).

\set cases `cat "${TESTDB_ROOT:-/workspace}/tests/fixtures/save-parts-cases.json"`
select set_config('tests.split_cases', :'cases', true);

-- split_fixtures
do $$
declare
  cases jsonb := current_setting('tests.split_cases')::jsonb;
  c     jsonb;
  got   jsonb;
  n     int := 0;
begin
  assert jsonb_typeof(cases) = 'array' and jsonb_array_length(cases) > 0,
    'FAIL split_fixtures: no cases loaded';
  for c in select * from jsonb_array_elements(cases) loop
    select coalesce(jsonb_object_agg(s.part_key, s.value), '{}'::jsonb) into got
    from public.tos_split_save(c -> 'snapshot') s;
    assert got = c -> 'parts',
      format('FAIL split_fixtures: %s: got %s', c ->> 'name', got);
    n := n + 1;
  end loop;
  assert n = jsonb_array_length(cases), 'FAIL split_fixtures: not every case ran';
end;
$$;
