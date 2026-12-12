-- Task 3: tos_apply_change_set. Each block uses fresh users.

-- first_change_set_creates_save + projections_follow_rpc_write
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
  v_data jsonb;
  v_level text;
  v_rev bigint;
  v_schema int;
  v_hash text;
begin
  perform tests.as_user(a);
  res := public.tos_apply_change_set(
    '[{"part_key": "state.books", "base_revision": 0, "value": {"b1": {"title": "Dune"}}},
      {"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'dev-a', 20);
  assert res = '{"status": "applied", "revision": 1}'::jsonb,
    format('FAIL first_change_set_creates_save: %s', res);
  select data, revision, schema_version, snapshot_hash into v_data, v_rev, v_schema, v_hash
  from public.tos_saves where user_id = a;
  assert v_data->'data'->'formData'->>'level' = '3',
    format('FAIL first_change_set_creates_save: data %s', v_data);
  assert v_data->'data'->'characterState'->'books' = '{"b1": {"title": "Dune"}}'::jsonb,
    format('FAIL first_change_set_creates_save: books %s', v_data);
  assert v_data->'data'->'monthlyCompletedBooks' = '[]'::jsonb,
    'FAIL first_change_set_creates_save: monthlyCompletedBooks default';
  assert (v_data->>'version')::int = 20, 'FAIL first_change_set_creates_save: version';
  assert v_rev = 1 and v_schema = 20, 'FAIL first_change_set_creates_save: revision/schema';
  assert v_hash = md5((v_data->'data')::text), 'FAIL first_change_set_creates_save: hash';
  assert (select count(*) from public.tos_save_parts
          where user_id = a and revision = 1 and device_id = 'dev-a' and not deleted) = 2,
    'FAIL first_change_set_creates_save: parts not stamped r1 / dev-a';

  select level into v_level from public.tos_save_summary where user_id = a;
  assert v_level = '3', format('FAIL projections_follow_rpc_write: level %s', v_level);
  perform tests.as_owner();
end;
$$;

-- stale_base_after_other_write_is_rejected (two tabs/devices racing)
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'd1', 20);
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "4"}]', 'd1', 20);
  assert res = '{"status": "applied", "revision": 2}'::jsonb,
    format('FAIL stale_base_after_other_write_is_rejected: first %s', res);
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "5"}]', 'd2', 20);
  assert res->>'status' = 'conflict', format('FAIL stale_base_after_other_write_is_rejected: %s', res);
  assert (res->>'revision')::bigint = 2, format('FAIL stale_base_after_other_write_is_rejected: rev %s', res);
  assert res->'conflicts' = '[{"part_key": "form.level", "revision": 2, "value": "4", "deleted": false}]'::jsonb,
    format('FAIL stale_base_after_other_write_is_rejected: conflicts %s', res->'conflicts');
  assert (select data->'data'->'formData'->>'level' from public.tos_saves where user_id = a) = '4',
    'FAIL stale_base_after_other_write_is_rejected: level overwritten';
  assert (select revision from public.tos_saves where user_id = a) = 2,
    'FAIL stale_base_after_other_write_is_rejected: revision moved';
  perform tests.as_owner();
end;
$$;

-- conflict_applies_nothing_even_for_clean_parts
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set(
    '[{"part_key": "form.level", "base_revision": 0, "value": "3"},
      {"part_key": "state.books", "base_revision": 0, "value": {"b1": {}}}]', 'd1', 20);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "4"}]', 'd1', 20);
  res := public.tos_apply_change_set(
    '[{"part_key": "form.level", "base_revision": 1, "value": "9"},
      {"part_key": "state.books", "base_revision": 1, "value": {}}]', 'd2', 20);
  assert res->>'status' = 'conflict', format('FAIL conflict_applies_nothing_even_for_clean_parts: %s', res);
  assert jsonb_array_length(res->'conflicts') = 1 and res->'conflicts'->0->>'part_key' = 'form.level',
    format('FAIL conflict_applies_nothing_even_for_clean_parts: conflicts %s', res->'conflicts');
  assert (select value from public.tos_save_parts where user_id = a and part_key = 'state.books') = '{"b1": {}}'::jsonb
     and (select revision from public.tos_save_parts where user_id = a and part_key = 'state.books') = 1,
    'FAIL conflict_applies_nothing_even_for_clean_parts: state.books changed';
  assert (select data->'data'->'characterState'->'books' from public.tos_saves where user_id = a) = '{"b1": {}}'::jsonb,
    'FAIL conflict_applies_nothing_even_for_clean_parts: saved books changed';
  perform tests.as_owner();
end;
$$;

-- different_parts_merge
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
  v_data jsonb;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set(
    '[{"part_key": "form.level", "base_revision": 0, "value": "3"},
      {"part_key": "form.smp", "base_revision": 0, "value": "1"}]', 'd1', 20);
  -- Device 1 changes the level, device 2 (still at r1) changes smp.
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "4"}]', 'd1', 20);
  assert res->>'status' = 'applied', format('FAIL different_parts_merge: d1 %s', res);
  res := public.tos_apply_change_set('[{"part_key": "form.smp", "base_revision": 1, "value": "2"}]', 'd2', 20);
  assert res = '{"status": "applied", "revision": 3}'::jsonb, format('FAIL different_parts_merge: d2 %s', res);
  select data into v_data from public.tos_saves where user_id = a;
  assert v_data->'data'->'formData' = '{"level": "4", "smp": "2"}'::jsonb,
    format('FAIL different_parts_merge: %s', v_data->'data'->'formData');
  perform tests.as_owner();
end;
$$;

-- delete_part (and a deleted part's base is its stored revision)
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
  r record;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set(
    '[{"part_key": "form.level", "base_revision": 0, "value": "3"},
      {"part_key": "form.smp", "base_revision": 0, "value": "1"}]', 'd1', 20);
  res := public.tos_apply_change_set('[{"part_key": "form.smp", "base_revision": 1, "deleted": true}]', 'd1', 20);
  assert res = '{"status": "applied", "revision": 2}'::jsonb, format('FAIL delete_part: %s', res);
  assert not ((select data->'data'->'formData' from public.tos_saves where user_id = a) ? 'smp'),
    'FAIL delete_part: smp still in formData';
  select * into r from public.tos_save_parts where user_id = a and part_key = 'form.smp';
  assert found and r.deleted and r.revision = 2 and r.value is null,
    format('FAIL delete_part: row %s', row_to_json(r));
  -- Re-creating it: base 0 conflicts (the tombstone is at r2), base 2 applies.
  res := public.tos_apply_change_set('[{"part_key": "form.smp", "base_revision": 0, "value": "5"}]', 'd1', 20);
  assert res->>'status' = 'conflict'
     and res->'conflicts'->0 = '{"part_key": "form.smp", "revision": 2, "value": null, "deleted": true}'::jsonb,
    format('FAIL delete_part: recreate at base 0 %s', res);
  res := public.tos_apply_change_set('[{"part_key": "form.smp", "base_revision": 2, "value": "5"}]', 'd1', 20);
  assert res->>'status' = 'applied', format('FAIL delete_part: recreate at base 2 %s', res);
  assert (select data->'data'->'formData'->>'smp' from public.tos_saves where user_id = a) = '5',
    'FAIL delete_part: recreated smp missing';
  perform tests.as_owner();
end;
$$;

-- empty_looking_values_are_values (JSON null, "", 0, false, [] are not deletes)
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
  v_data jsonb;
begin
  perform tests.as_user(a);
  res := public.tos_apply_change_set(
    '[{"part_key": "state.series", "base_revision": 0, "value": null},
      {"part_key": "form.keeperName", "base_revision": 0, "value": ""},
      {"part_key": "state.dustyBlueprints", "base_revision": 0, "value": 0},
      {"part_key": "state.flag", "base_revision": 0, "value": false},
      {"part_key": "state.completedWings", "base_revision": 0, "value": []}]', 'd1', 20);
  assert res->>'status' = 'applied', format('FAIL empty_looking_values_are_values: %s', res);
  select data into v_data from public.tos_saves where user_id = a;
  assert v_data->'data'->'characterState' =
    '{"series": null, "dustyBlueprints": 0, "flag": false, "completedWings": []}'::jsonb
    and v_data->'data'->'formData' = '{"keeperName": ""}'::jsonb,
    format('FAIL empty_looking_values_are_values: %s', v_data->'data');
  assert (select count(*) from public.tos_save_parts where user_id = a and not deleted) = 5,
    'FAIL empty_looking_values_are_values: a value was stored as deleted';
  perform tests.as_owner();
end;
$$;

-- schema_blocked_for_older_client
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
  n_before int;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'd1', 21);
  select count(*) into n_before from public.tos_sync_events where user_id = a;
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "4"}]', 'old', 20);
  assert res = '{"status": "schema_blocked", "schema_version": 21}'::jsonb,
    format('FAIL schema_blocked_for_older_client: %s', res);
  assert (select value from public.tos_save_parts where user_id = a and part_key = 'form.level') = '"3"'::jsonb,
    'FAIL schema_blocked_for_older_client: part written';
  assert (select revision from public.tos_saves where user_id = a) = 1,
    'FAIL schema_blocked_for_older_client: revision moved';
  assert (select count(*) from public.tos_sync_events where user_id = a) = n_before + 1
     and (select event_type from public.tos_sync_events where user_id = a order by id desc limit 1) = 'blocked',
    'FAIL schema_blocked_for_older_client: blocked event not logged';
  -- A newer client raises the save's schema version.
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "4"}]', 'new', 22);
  assert res->>'status' = 'applied'
     and (select schema_version from public.tos_saves where user_id = a) = 22
     and (select (data->>'version')::int from public.tos_saves where user_id = a) = 22,
    format('FAIL schema_blocked_for_older_client: newer client %s', res);
  perform tests.as_owner();
end;
$$;

-- oversized_change_set_is_refused
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
  big jsonb;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'd1', 20);
  select jsonb_agg(jsonb_build_object('part_key', 'state.k' || i, 'base_revision', 0, 'value', i))
    into big from generate_series(1, 501) i;
  res := public.tos_apply_change_set(big, 'd1', 20);
  assert res = '{"status": "too_large"}'::jsonb, format('FAIL oversized_change_set_is_refused: count %s', res);
  -- Over 4 MiB in one entry.
  res := public.tos_apply_change_set(jsonb_build_array(jsonb_build_object(
    'part_key', 'state.big', 'base_revision', 0, 'value', repeat('x', 4194304))), 'd1', 20);
  assert res = '{"status": "too_large"}'::jsonb, format('FAIL oversized_change_set_is_refused: bytes %s', res);
  assert (select revision from public.tos_saves where user_id = a) = 1,
    'FAIL oversized_change_set_is_refused: revision moved';
  assert (select count(*) from public.tos_save_parts where user_id = a) = 1,
    'FAIL oversized_change_set_is_refused: parts written';
  -- Exactly 500 entries is allowed.
  select jsonb_agg(jsonb_build_object('part_key', 'state.k' || i, 'base_revision', 0, 'value', i))
    into big from generate_series(1, 500) i;
  res := public.tos_apply_change_set(big, 'd1', 20);
  assert res = '{"status": "applied", "revision": 2}'::jsonb, format('FAIL oversized_change_set_is_refused: 500 %s', res);
  perform tests.as_owner();
end;
$$;

-- invalid_part_key_is_refused (and other malformed input)
do $$
declare
  a uuid := tests.make_user();
  bad jsonb;
  res jsonb;
begin
  perform tests.as_user(a);
  foreach bad in array array[
    '[{"part_key": "evil"}]',
    '[{"part_key": "evil", "base_revision": 0, "value": 1}]',
    '[{"part_key": "state.a.b", "base_revision": 0, "value": 1}]',
    '[{"part_key": "state.", "base_revision": 0, "value": 1}]',
    '[{"base_revision": 0, "value": 1}]',
    '[{"part_key": 5, "base_revision": 0, "value": 1}]',
    '[{"part_key": "form.x", "value": 1}]',
    '[{"part_key": "form.x", "base_revision": -1, "value": 1}]',
    '[{"part_key": "form.x", "base_revision": 1.5, "value": 1}]',
    '[{"part_key": "form.x", "base_revision": "0", "value": 1}]',
    '[{"part_key": "form.x", "base_revision": 0}]',
    '[{"part_key": "form.x", "base_revision": 0, "deleted": "yes"}]',
    '[{"part_key": "monthlyCompletedBooks", "base_revision": 0, "value": {"x": 1}}]',
    '[{"part_key": "monthlyCompletedBooks", "base_revision": 0, "value": null}]',
    '[{"part_key": "form.x", "base_revision": 0, "value": 1}, {"part_key": "form.x", "base_revision": 0, "value": 2}]',
    '[1]',
    '[]',
    '{"part_key": "form.x", "base_revision": 0, "value": 1}',
    'null'
  ]::jsonb[] loop
    res := public.tos_apply_change_set(bad, 'd1', 20);
    assert res = '{"status": "invalid"}'::jsonb, format('FAIL invalid_part_key_is_refused: %s -> %s', bad, res);
  end loop;
  res := public.tos_apply_change_set(null, 'd1', 20);
  assert res = '{"status": "invalid"}'::jsonb, format('FAIL invalid_part_key_is_refused: SQL NULL -> %s', res);
  res := public.tos_apply_change_set('[{"part_key": "form.x", "base_revision": 0, "value": 1}]', 'd1', null);
  assert res = '{"status": "invalid"}'::jsonb, format('FAIL invalid_part_key_is_refused: null schema -> %s', res);
  assert not exists (select 1 from public.tos_saves where user_id = a),
    'FAIL invalid_part_key_is_refused: a save row was created';
  perform tests.as_owner();
  assert not exists (select 1 from public.tos_sync_events where user_id = a),
    'FAIL invalid_part_key_is_refused: an event was logged';
end;
$$;

-- event_logged_on_apply (and on conflict)
do $$
declare
  a uuid := tests.make_user();
  e record;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set(
    '[{"part_key": "form.level", "base_revision": 0, "value": "3"},
      {"part_key": "form.smp", "base_revision": 0, "value": "1"}]', 'pc', 20);
  assert (select count(*) from public.tos_sync_events where user_id = a) = 1,
    'FAIL event_logged_on_apply: not exactly one event';
  select * into e from public.tos_sync_events where user_id = a;
  assert e.event_type = 'push' and e.schema_version = 20
     and e.snapshot_hash = (select snapshot_hash from public.tos_saves where user_id = a)
     and e.detail like '%2 parts%r1%pc%',
    format('FAIL event_logged_on_apply: %s', row_to_json(e));
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "9"}]', 'phone', 20);
  assert (select event_type from public.tos_sync_events where user_id = a order by id desc limit 1) = 'conflict',
    'FAIL event_logged_on_apply: conflict not logged';
  perform tests.as_owner();
end;
$$;

-- anon_cannot_apply
do $$
begin
  perform tests.as_anon();
  begin
    perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'd', 20);
    raise exception 'FAIL anon_cannot_apply: anon call succeeded';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;

-- unauthenticated_role_without_uid_raises (authenticated role, no sub claim)
do $$
begin
  perform tests.as_user(gen_random_uuid());
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'd', 20);
    raise exception 'FAIL unauthenticated_role_without_uid_raises: call succeeded';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'not_authenticated', 'FAIL unauthenticated_role_without_uid_raises: ' || sqlerrm;
  end;
  perform tests.as_owner();
end;
$$;

-- apply_is_scoped_to_caller
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'a', 20);
  perform tests.as_user(b);
  -- B writes the same key at base 0: B has no parts, so it applies to B only.
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "99"}]', 'b', 20);
  assert res = '{"status": "applied", "revision": 1}'::jsonb, format('FAIL apply_is_scoped_to_caller: %s', res);
  perform tests.as_owner();
  assert (select value from public.tos_save_parts where user_id = a and part_key = 'form.level') = '"3"'::jsonb
     and (select revision from public.tos_saves where user_id = a) = 1
     and (select data->'data'->'formData'->>'level' from public.tos_saves where user_id = a) = '3',
    'FAIL apply_is_scoped_to_caller: A changed';
  assert (select data->'data'->'formData'->>'level' from public.tos_saves where user_id = b) = '99',
    'FAIL apply_is_scoped_to_caller: B not written';
end;
$$;

-- too_large_leaves_no_trace (no save row, no event, for a user with no save)
do $$
declare
  a uuid := tests.make_user();
  big jsonb;
  res jsonb;
begin
  select jsonb_agg(jsonb_build_object('part_key', 'state.k' || i, 'base_revision', 0, 'value', i))
    into big from generate_series(1, 501) i;
  perform tests.as_user(a);
  res := public.tos_apply_change_set(big, 'd1', 20);
  assert res = '{"status": "too_large"}'::jsonb, format('FAIL too_large_leaves_no_trace: %s', res);
  perform tests.as_owner();
  assert not exists (select 1 from public.tos_saves where user_id = a),
    'FAIL too_large_leaves_no_trace: save row created';
  assert not exists (select 1 from public.tos_sync_events where user_id = a),
    'FAIL too_large_leaves_no_trace: event logged';
end;
$$;

-- delete_of_missing_part_writes_tombstone
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
  r record;
begin
  perform tests.as_user(a);
  res := public.tos_apply_change_set('[{"part_key": "form.ghost", "base_revision": 0, "deleted": true}]', 'd1', 20);
  assert res = '{"status": "applied", "revision": 1}'::jsonb, format('FAIL delete_of_missing_part_writes_tombstone: %s', res);
  select * into r from public.tos_save_parts where user_id = a and part_key = 'form.ghost';
  assert found and r.deleted and r.revision = 1 and r.value is null,
    'FAIL delete_of_missing_part_writes_tombstone: no tombstone';
  perform tests.as_owner();
end;
$$;

-- first_call_conflict_leaves_no_save
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 3, "value": "1"}]', 'd1', 20);
  assert res = '{"status": "conflict", "revision": 0, "conflicts": [{"part_key": "form.level", "revision": 0, "value": null, "deleted": false}]}'::jsonb,
    format('FAIL first_call_conflict_leaves_no_save: %s', res);
  assert not exists (select 1 from public.tos_saves where user_id = a),
    'FAIL first_call_conflict_leaves_no_save: a save row was created';
  assert public.tos_get_changes(0) = '{"revision": 0, "schema_version": null, "reset": false, "parts": []}'::jsonb,
    'FAIL first_call_conflict_leaves_no_save: get_changes';
  -- The same user's first good write still creates the save at r1.
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "1"}]', 'd1', 20);
  assert res = '{"status": "applied", "revision": 1}'::jsonb
     and (select data->'data'->'formData'->>'level' from public.tos_saves where user_id = a) = '1',
    format('FAIL first_call_conflict_leaves_no_save: then applied %s', res);
  perform tests.as_owner();
end;
$$;

-- device_id_is_capped
do $$
declare
  a uuid := tests.make_user();
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "1"}]', repeat('d', 5000), 20);
  assert (select length(device_id) from public.tos_save_parts where user_id = a and part_key = 'form.level') = 200,
    'FAIL device_id_is_capped';
  perform tests.as_owner();
end;
$$;

-- lock_helper_not_callable_by_clients
do $$
begin
  perform tests.as_user(gen_random_uuid());
  begin
    perform public.tos_lock_save(gen_random_uuid());
    raise exception 'FAIL lock_helper_not_callable_by_clients';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;
