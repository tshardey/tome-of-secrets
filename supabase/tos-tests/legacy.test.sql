-- Task 5: direct tos_saves writes from old clients are re-split into parts.
-- Old clients write with PostgREST upsert, i.e. INSERT ... ON CONFLICT DO UPDATE;
-- tests.legacy_upsert (helpers.sql) does exactly that, as the signed-in user.


-- legacy_insert_creates_parts
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{"b1": {}}'));
  res := public.tos_get_changes(0);
  assert (res->>'revision')::bigint = 1, format('FAIL legacy_insert_creates_parts: %s', res);
  assert res->'parts' @> '[{"part_key": "form.level", "value": "6", "deleted": false, "revision": 1},
                           {"part_key": "state.books", "value": {"b1": {}}, "deleted": false, "revision": 1}]'::jsonb,
    format('FAIL legacy_insert_creates_parts: parts %s', res->'parts');
  -- The saved data is the client's, untouched; projections still run.
  assert (select data->'data' from public.tos_saves where user_id = a) =
         tests.legacy_snapshot('6', '{"b1": {}}')->'data',
    'FAIL legacy_insert_creates_parts: data changed';
  assert (select snapshot_hash from public.tos_saves where user_id = a) = 'client-hash',
    'FAIL legacy_insert_creates_parts: client hash replaced';
  assert (select level from public.tos_save_summary where user_id = a) = '6',
    'FAIL legacy_insert_creates_parts: projection';
  perform tests.as_owner();
  assert (select count(*) from public.tos_save_parts where user_id = a and device_id = 'legacy' and revision = 1) =
         (select count(*) from public.tos_split_save(tests.legacy_snapshot('6', '{"b1": {}}'))),
    'FAIL legacy_insert_creates_parts: not every part written as legacy at r1';
end;
$$;

-- legacy_upsert_bumps_only_changed_parts (Review Focus 3)
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{"b1": {}}'));
  perform tests.legacy_upsert(tests.legacy_snapshot('7', '{"b1": {}}'));
  res := public.tos_get_changes(1);
  assert res = '{"revision": 2, "schema_version": 20, "reset": false,
                 "parts": [{"part_key": "form.level", "value": "7", "deleted": false, "revision": 2}]}'::jsonb,
    format('FAIL legacy_upsert_bumps_only_changed_parts: %s', res);
  assert (select revision from public.tos_save_parts where user_id = a and part_key = 'state.books') = 1,
    'FAIL legacy_upsert_bumps_only_changed_parts: unchanged part re-stamped';
  perform tests.as_owner();
end;
$$;

-- legacy_plain_update_is_resplit (an UPDATE, not an upsert)
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{}'));
  update public.tos_saves set data = tests.legacy_snapshot('8', '{}') where user_id = a;
  res := public.tos_get_changes(1);
  assert (res->>'revision')::bigint = 2
     and res->'parts' = '[{"part_key": "form.level", "value": "8", "deleted": false, "revision": 2}]'::jsonb,
    format('FAIL legacy_plain_update_is_resplit: %s', res);
  perform tests.as_owner();
end;
$$;

-- legacy_noop_upsert_keeps_revision
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{"b1": {}}'));
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{"b1": {}}'));
  res := public.tos_get_changes(1);
  assert res = '{"revision": 1, "schema_version": 20, "reset": false, "parts": []}'::jsonb,
    format('FAIL legacy_noop_upsert_keeps_revision: %s', res);
  perform tests.as_owner();
end;
$$;

-- legacy_drop_marks_deleted
do $$
declare
  a uuid := tests.make_user();
  snap jsonb := tests.legacy_snapshot('6', '{}');
  res jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(snap);
  perform tests.legacy_upsert(jsonb_set(snap, '{data,formData}', (snap->'data'->'formData') - 'smp'));
  res := public.tos_get_changes(1);
  assert res = '{"revision": 2, "schema_version": 20, "reset": false,
                 "parts": [{"part_key": "form.smp", "value": null, "deleted": true, "revision": 2}]}'::jsonb,
    format('FAIL legacy_drop_marks_deleted: %s', res);
  -- Bringing it back revives the tombstone.
  perform tests.legacy_upsert(snap);
  res := public.tos_get_changes(2);
  assert res->'parts' = '[{"part_key": "form.smp", "value": "1", "deleted": false, "revision": 3}]'::jsonb,
    format('FAIL legacy_drop_marks_deleted: revive %s', res);
  perform tests.as_owner();
end;
$$;

-- legacy_empty_looking_values_are_values (JSON null, "", 0, false, [] vs a missing key)
do $$
declare
  a uuid := tests.make_user();
  snap jsonb := tests.legacy_snapshot('6', '{}');
  res jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(snap);
  snap := jsonb_set(snap, '{data,characterState}', (snap->'data'->'characterState')
            || '{"series": null, "flag": false, "completedWings": []}'::jsonb);
  snap := jsonb_set(snap, '{data,formData,keeperName}', '""');
  perform tests.legacy_upsert(snap);
  res := public.tos_get_changes(1);
  assert res->'parts' = '[{"part_key": "form.keeperName", "value": "", "deleted": false, "revision": 2},
                          {"part_key": "state.completedWings", "value": [], "deleted": false, "revision": 2},
                          {"part_key": "state.flag", "value": false, "deleted": false, "revision": 2},
                          {"part_key": "state.series", "value": null, "deleted": false, "revision": 2}]'::jsonb,
    format('FAIL legacy_empty_looking_values_are_values: %s', res->'parts');
  perform tests.as_owner();
end;
$$;

-- legacy_client_cannot_set_revision
do $$
declare
  a uuid := tests.make_user();
begin
  perform tests.as_user(a);
  insert into public.tos_saves (user_id, data, revision) values (a, tests.legacy_snapshot('6', '{}'), 999);
  assert (select revision from public.tos_saves where user_id = a) = 1,
    'FAIL legacy_client_cannot_set_revision: insert kept client revision';
  update public.tos_saves set revision = 500 where user_id = a;
  assert (select revision from public.tos_saves where user_id = a) = 1,
    'FAIL legacy_client_cannot_set_revision: update kept client revision';
  update public.tos_saves set revision = 500, data = tests.legacy_snapshot('7', '{}') where user_id = a;
  assert (select revision from public.tos_saves where user_id = a) = 2,
    'FAIL legacy_client_cannot_set_revision: update with data change';
  perform tests.as_owner();
end;
$$;

-- rpc_write_not_resplit
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{}'));
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "7"}]', 'new-client', 20);
  assert res = '{"status": "applied", "revision": 2}'::jsonb, format('FAIL rpc_write_not_resplit: %s', res);
  assert (select device_id from public.tos_save_parts where user_id = a and part_key = 'form.level') = 'new-client',
    'FAIL rpc_write_not_resplit: part re-stamped by the trigger';
  assert (select revision from public.tos_save_parts where user_id = a and part_key = 'form.level') = 2,
    'FAIL rpc_write_not_resplit: part revision';
  assert (select count(*) from public.tos_save_parts where user_id = a and revision = 2) = 1,
    'FAIL rpc_write_not_resplit: other parts re-stamped';
  -- The flag is cleared again after the RPC: a later direct write in the
  -- same transaction is still re-split.
  perform tests.legacy_upsert(tests.legacy_snapshot('9', '{}'));
  assert (select revision from public.tos_saves where user_id = a) = 3
     and (select device_id from public.tos_save_parts where user_id = a and part_key = 'form.level') = 'legacy',
    'FAIL rpc_write_not_resplit: later legacy write skipped';
  perform tests.as_owner();
end;
$$;

-- legacy_then_rpc_with_old_base_conflicts
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set(
    '[{"part_key": "form.level", "base_revision": 0, "value": "3"},
      {"part_key": "form.smp", "base_revision": 0, "value": "1"}]', 'new', 20);   -- r1, the new client's base
  -- An old cached client replaces the whole save with a different level.
  perform tests.legacy_upsert(jsonb_set(
    (select data from public.tos_saves where user_id = a), '{data,formData,level}', '"5"'));
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "4"}]', 'new', 20);
  assert res->>'status' = 'conflict'
     and res->'conflicts' = '[{"part_key": "form.level", "revision": 2, "value": "5", "deleted": false}]'::jsonb,
    format('FAIL legacy_then_rpc_with_old_base_conflicts: %s', res);
  -- A part the old client did not change still merges.
  res := public.tos_apply_change_set('[{"part_key": "form.smp", "base_revision": 1, "value": "2"}]', 'new', 20);
  assert res = '{"status": "applied", "revision": 3}'::jsonb
     and (select data->'data'->'formData' from public.tos_saves where user_id = a) = '{"level": "5", "smp": "2"}'::jsonb,
    format('FAIL legacy_then_rpc_with_old_base_conflicts: merge %s', res);
  perform tests.as_owner();
end;
$$;

-- legacy_other_user_cannot_write
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  n int;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{}'));
  perform tests.as_user(b);
  update public.tos_saves set data = tests.legacy_snapshot('1', '{}') where user_id = a;
  get diagnostics n = row_count;
  assert n = 0, 'FAIL legacy_other_user_cannot_write: B updated A';
  begin
    insert into public.tos_saves (user_id, data) values (a, tests.legacy_snapshot('1', '{}'));
    raise exception 'FAIL legacy_other_user_cannot_write: B inserted for A';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
  assert (select value from public.tos_save_parts where user_id = a and part_key = 'form.level') = '"6"'::jsonb
     and (select revision from public.tos_saves where user_id = a) = 1,
    'FAIL legacy_other_user_cannot_write: A parts changed';
end;
$$;

-- legacy_insert_for_other_user_leaves_no_parts
-- RLS WITH CHECK runs after BEFORE triggers, so the (security definer) trigger
-- does run for B's forged insert; the RLS error must roll its part writes back.
do $$
declare
  b uuid := tests.make_user();
  c uuid := tests.make_user();
begin
  perform tests.as_user(b);
  begin
    insert into public.tos_saves (user_id, data) values (c, tests.legacy_snapshot('1', '{}'));
    raise exception 'FAIL legacy_insert_for_other_user_leaves_no_parts: insert succeeded';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
  assert not exists (select 1 from public.tos_save_parts where user_id = c),
    'FAIL legacy_insert_for_other_user_leaves_no_parts: parts written for C';
  assert not exists (select 1 from public.tos_saves where user_id = c),
    'FAIL legacy_insert_for_other_user_leaves_no_parts: save written for C';
end;
$$;

-- forged_writes_onto_other_users_save_change_nothing
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  before_parts jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{}'));
  perform tests.as_owner();
  select jsonb_agg(to_jsonb(p) order by part_key) into before_parts from public.tos_save_parts p where user_id = a;

  perform tests.as_user(b);
  perform tests.legacy_upsert(tests.legacy_snapshot('2', '{}'));
  -- B upserts onto A's existing save (ON CONFLICT DO UPDATE).
  begin
    insert into public.tos_saves (user_id, data) values (a, tests.legacy_snapshot('1', '{}'))
    on conflict (user_id) do update set data = excluded.data;
    raise exception 'FAIL forged_writes_onto_other_users_save_change_nothing: upsert succeeded';
  exception when insufficient_privilege then null;
  end;
  -- B moves its own save onto A.
  begin
    update public.tos_saves set user_id = a, data = tests.legacy_snapshot('1', '{}') where user_id = b;
    raise exception 'FAIL forged_writes_onto_other_users_save_change_nothing: user_id move succeeded';
  exception when insufficient_privilege then null;
  end;
  -- anon inserts for a user with no save.
  perform tests.as_anon();
  begin
    insert into public.tos_saves (user_id, data) values (tests.make_user(), tests.legacy_snapshot('1', '{}'));
    raise exception 'FAIL forged_writes_onto_other_users_save_change_nothing: anon insert succeeded';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
  assert (select jsonb_agg(to_jsonb(p) order by part_key) from public.tos_save_parts p where user_id = a) = before_parts
     and (select revision from public.tos_saves where user_id = a) = 1,
    'FAIL forged_writes_onto_other_users_save_change_nothing: A parts changed';
  -- Even the owner (bypassing RLS) cannot move a save to another user.
  begin
    update public.tos_saves set user_id = a where user_id = b;
    raise exception 'FAIL forged_writes_onto_other_users_save_change_nothing: owner user_id move succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- revisions_never_repeat_after_save_row_deleted
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('6', '{}'));
  perform tests.legacy_upsert(tests.legacy_snapshot('7', '{}'));
  perform tests.as_owner();
  delete from public.tos_saves where user_id = a;   -- admin action; parts remain at r1/r2
  perform tests.as_user(a);
  perform tests.legacy_upsert(tests.legacy_snapshot('8', '{}'));
  assert (select revision from public.tos_saves where user_id = a) = 3,
    'FAIL revisions_never_repeat_after_save_row_deleted: legacy restart';
  -- Same through the RPC.
  perform tests.as_user(b);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "1"}]', 'd', 20);
  perform tests.as_owner();
  delete from public.tos_saves where user_id = b;
  perform tests.as_user(b);
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "2"}]', 'd', 20);
  assert res = '{"status": "applied", "revision": 2}'::jsonb,
    format('FAIL revisions_never_repeat_after_save_row_deleted: rpc restart %s', res);
  perform tests.as_owner();
end;
$$;

-- trigger_order (re-split BEFORE, projection AFTER)
do $$
begin
  assert exists (select 1 from pg_trigger
                 where tgrelid = 'public.tos_saves'::regclass and tgname = 'tos_saves_split_legacy_write'
                   and (tgtype & 2) = 2),  -- BEFORE
    'FAIL trigger_order: tos_saves_split_legacy_write missing or not BEFORE';
end;
$$;
