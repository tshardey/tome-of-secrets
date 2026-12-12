-- Task 2: tos_save_parts, tos_split_save, tos_assemble_save.

-- split_assemble_round_trips
do $$
declare
  a uuid := tests.make_user();
  snap jsonb := jsonb_build_object(
    'version', 20, 'updatedAt', '2026-12-12T00:00:00.000Z',
    'data', jsonb_build_object(
      'formData', '{"level": "4", "keeperName": "Ada"}'::jsonb,
      'characterState', '{"books": {"b1": {"title": "Dune", "status": "reading"}}, "completedQuests": [{"id": "q1"}], "dustyBlueprints": 7}'::jsonb,
      'monthlyCompletedBooks', '["b0"]'::jsonb));
  got jsonb;
begin
  insert into public.tos_save_parts (user_id, part_key, value, revision)
  select a, s.part_key, s.value, 1 from public.tos_split_save(snap) s;
  got := public.tos_assemble_save(a, 20);
  assert got->'data' = snap->'data',
    format('FAIL split_assemble_round_trips: %s', got->'data');
  assert got->>'version' = '20', 'FAIL split_assemble_round_trips: version ' || (got->>'version');
  assert (got->>'updatedAt') ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d',
    'FAIL split_assemble_round_trips: updatedAt ' || (got->>'updatedAt');
end;
$$;

-- split_assemble_round_trips_empty_values
do $$
declare
  a uuid := tests.make_user();
  snap jsonb := jsonb_build_object(
    'version', 20, 'updatedAt', '2026-12-12T00:00:00.000Z',
    'data', jsonb_build_object(
      'formData', '{"keeperName": "", "smp": "0"}'::jsonb,
      'characterState', '{"books": {}, "series": null, "dustyBlueprints": 0, "completedWings": [], "flag": false}'::jsonb,
      'monthlyCompletedBooks', '[]'::jsonb));
  got jsonb;
  r record;
begin
  insert into public.tos_save_parts (user_id, part_key, value, revision)
  select a, s.part_key, s.value, 1 from public.tos_split_save(snap) s;
  got := public.tos_assemble_save(a, 20);
  assert got->'data' = snap->'data',
    format('FAIL split_assemble_round_trips_empty_values: %s', got->'data');
  select * into r from public.tos_save_parts where user_id = a and part_key = 'state.series';
  assert found, 'FAIL split_assemble_round_trips_empty_values: state.series row missing';
  assert r.value is not null and r.value = 'null'::jsonb,
    'FAIL split_assemble_round_trips_empty_values: state.series is not JSON null';
  assert not r.deleted, 'FAIL split_assemble_round_trips_empty_values: state.series deleted';
  assert (got->'data'->'characterState') ? 'series',
    'FAIL split_assemble_round_trips_empty_values: series key dropped';
end;
$$;

-- split_uses_exact_part_keys
do $$
declare
  snap jsonb := jsonb_build_object(
    'version', 20, 'updatedAt', '2026-12-12T00:00:00.000Z',
    'data', jsonb_build_object(
      'formData', '{"keeperName": "", "smp": "0"}'::jsonb,
      'characterState', '{"books": {}, "series": null, "dustyBlueprints": 0, "completedWings": []}'::jsonb,
      'monthlyCompletedBooks', '[]'::jsonb));
  keys text[];
begin
  select array_agg(part_key order by part_key) into keys from public.tos_split_save(snap);
  assert keys = array['form.keeperName', 'form.smp', 'monthlyCompletedBooks', 'state.books',
                      'state.completedWings', 'state.dustyBlueprints', 'state.series']::text[],
    format('FAIL split_uses_exact_part_keys: %s', keys);
end;
$$;

-- split_without_data_yields_nothing (and missing groups assemble to empty defaults)
do $$
declare
  a uuid := tests.make_user();
  n int;
  got jsonb;
begin
  select count(*) into n from public.tos_split_save('{"version": 20}'::jsonb);
  assert n = 0, 'FAIL split_without_data_yields_nothing: rows ' || n;
  select count(*) into n from public.tos_split_save('{}'::jsonb);
  assert n = 0, 'FAIL split_without_data_yields_nothing: rows for {} ' || n;
  select count(*) into n from public.tos_split_save(null);
  assert n = 0, 'FAIL split_without_data_yields_nothing: rows for NULL ' || n;
  got := public.tos_assemble_save(a, null);
  assert got->'data' = '{"formData": {}, "characterState": {}, "monthlyCompletedBooks": []}'::jsonb,
    format('FAIL split_without_data_yields_nothing: assembled %s', got->'data');
  assert got->'version' = 'null'::jsonb, 'FAIL split_without_data_yields_nothing: version';
end;
$$;

-- assemble_skips_deleted_parts
do $$
declare
  a uuid := tests.make_user();
  got jsonb;
begin
  insert into public.tos_save_parts (user_id, part_key, value, deleted, revision) values
    (a, 'form.level', '"3"', false, 1),
    (a, 'form.smp', null, true, 2),
    (a, 'monthlyCompletedBooks', null, true, 2);
  got := public.tos_assemble_save(a, 20);
  assert got->'data' = '{"formData": {"level": "3"}, "characterState": {}, "monthlyCompletedBooks": []}'::jsonb,
    format('FAIL assemble_skips_deleted_parts: %s', got->'data');
end;
$$;

-- parts_rls_other_user_cannot_read
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  n int;
begin
  insert into public.tos_save_parts (user_id, part_key, value, revision)
  values (a, 'form.level', '"3"', 1);
  perform tests.as_user(b);
  select count(*) into n from public.tos_save_parts;
  assert n = 0, 'FAIL parts_rls_other_user_cannot_read: B saw ' || n;
  perform tests.as_user(a);
  select count(*) into n from public.tos_save_parts;
  assert n = 1, 'FAIL parts_rls_other_user_cannot_read: A saw ' || n;
  perform tests.as_anon();
  begin
    select count(*) into n from public.tos_save_parts;
    raise exception 'FAIL parts_rls_other_user_cannot_read: anon could select (% rows)', n;
  exception when insufficient_privilege then null; -- anon has no grant at all
  end;
  perform tests.as_owner();
end;
$$;

-- parts_no_client_writes
do $$
declare
  a uuid := tests.make_user();
begin
  perform tests.as_user(a);
  begin
    insert into public.tos_save_parts (user_id, part_key, value, revision)
    values (a, 'form.level', '"9"', 99);
    raise exception 'FAIL parts_no_client_writes: client insert succeeded';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;

-- helpers_not_callable_by_clients
do $$
declare
  a uuid := tests.make_user();
begin
  perform tests.as_user(a);
  begin
    perform public.tos_assemble_save(gen_random_uuid(), 20);
    raise exception 'FAIL helpers_not_callable_by_clients: authenticated ran tos_assemble_save';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.tos_split_save('{}'::jsonb);
    raise exception 'FAIL helpers_not_callable_by_clients: authenticated ran tos_split_save';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_anon();
  begin
    perform public.tos_assemble_save(gen_random_uuid(), 20);
    raise exception 'FAIL helpers_not_callable_by_clients: anon ran tos_assemble_save';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;

-- revision_column_on_saves
do $$
declare
  a uuid := tests.make_user();
  r bigint;
begin
  insert into public.tos_saves (user_id, data) values (a, '{}'::jsonb);
  select revision into r from public.tos_saves where user_id = a;
  assert r = 0, 'FAIL revision_column_on_saves: default ' || coalesce(r::text, 'NULL');
end;
$$;

-- split_assemble_odd_shapes: JSON-null monthlyCompletedBooks round-trips as null
-- (an exact round-trip, not the [] default for a missing group); dotted and
-- empty field ids survive; a non-object group yields no rows.
do $$
declare
  a uuid := tests.make_user();
  snap jsonb := '{"version": 20, "updatedAt": "x", "data": {"formData": {"a.b": "1", "": "e"}, "characterState": {"k": false}, "monthlyCompletedBooks": null}}'::jsonb;
  got jsonb;
  n int;
begin
  insert into public.tos_save_parts (user_id, part_key, value, revision)
  select a, s.part_key, s.value, 1 from public.tos_split_save(snap) s;
  got := public.tos_assemble_save(a, 20);
  assert got->'data' = snap->'data', format('FAIL split_assemble_odd_shapes: %s', got->'data');
  assert got->'data'->'monthlyCompletedBooks' = 'null'::jsonb,
    'FAIL split_assemble_odd_shapes: monthlyCompletedBooks not JSON null';
  select count(*) into n from public.tos_split_save(
    '{"data": {"characterState": "x", "formData": [1], "other": 1}}'::jsonb);
  assert n = 0, 'FAIL split_assemble_odd_shapes: non-object groups gave rows ' || n;
end;
$$;

-- assemble_skips_deleted_part_with_value
do $$
declare
  a uuid := tests.make_user();
  got jsonb;
begin
  insert into public.tos_save_parts (user_id, part_key, value, deleted, revision) values
    (a, 'state.books', '{"b1": {}}', true, 2);
  got := public.tos_assemble_save(a, 20);
  assert not (got->'data'->'characterState' ? 'books'),
    'FAIL assemble_skips_deleted_part_with_value: deleted part assembled';
end;
$$;

-- anon_cannot_call_split
do $$
begin
  perform tests.as_anon();
  begin
    perform * from public.tos_split_save('{}'::jsonb);
    raise exception 'FAIL anon_cannot_call_split: anon ran tos_split_save';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;
