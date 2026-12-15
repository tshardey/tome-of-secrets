-- Stage 4 (Phase C, 20261215184519_tos-saves-phase-c.sql): clients can no
-- longer write tos_saves directly; the RPC path is unaffected.
-- Replaces legacy.test.sql, which tested the dropped re-split trigger.


-- direct_writes_refused (insert, PostgREST-style upsert, update, delete; as the
-- owner of the row, so RLS alone would have allowed the first three before)
do $$
declare
  a uuid := tests.make_user();
  before_save jsonb;
  before_parts jsonb;
begin
  perform tests.as_user(a);
  begin
    insert into public.tos_saves (user_id, data) values (a, tests.legacy_snapshot('6', '{}'));
    raise exception 'FAIL direct_writes_refused: first insert succeeded';
  exception when insufficient_privilege then
    assert sqlerrm = 'permission denied for table tos_saves',
      format('FAIL direct_writes_refused: first insert error %s', sqlerrm);
  end;

  -- A save made the supported way.
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'new', 20);
  perform tests.as_owner();
  select to_jsonb(s) into before_save from public.tos_saves s where user_id = a;
  select jsonb_agg(to_jsonb(p) order by part_key) into before_parts from public.tos_save_parts p where user_id = a;

  perform tests.as_user(a);
  -- What an old cached client does: insert ... on conflict do update.
  begin
    perform tests.legacy_upsert(tests.legacy_snapshot('9', '{}'));
    raise exception 'FAIL direct_writes_refused: upsert succeeded';
  exception when insufficient_privilege then
    assert sqlerrm = 'permission denied for table tos_saves',
      format('FAIL direct_writes_refused: upsert error %s', sqlerrm);
  end;
  begin
    update public.tos_saves set data = tests.legacy_snapshot('9', '{}') where user_id = a;
    raise exception 'FAIL direct_writes_refused: update succeeded';
  exception when insufficient_privilege then
    assert sqlerrm = 'permission denied for table tos_saves',
      format('FAIL direct_writes_refused: update error %s', sqlerrm);
  end;
  begin
    update public.tos_saves set revision = 500 where user_id = a;
    raise exception 'FAIL direct_writes_refused: revision update succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.tos_saves where user_id = a;
    raise exception 'FAIL direct_writes_refused: delete succeeded';
  exception when insufficient_privilege then
    assert sqlerrm = 'permission denied for table tos_saves',
      format('FAIL direct_writes_refused: delete error %s', sqlerrm);
  end;

  -- anon is refused too. (tests.make_user is security definer, so it can
  -- create the target user while acting as anon.)
  perform tests.as_anon();
  begin
    insert into public.tos_saves (user_id, data) values (tests.make_user(), tests.legacy_snapshot('1', '{}'));
    raise exception 'FAIL direct_writes_refused: anon insert succeeded';
  exception when insufficient_privilege then
    assert sqlerrm = 'permission denied for table tos_saves',
      format('FAIL direct_writes_refused: anon insert error %s', sqlerrm);
  end;

  perform tests.as_owner();
  assert (select to_jsonb(s) from public.tos_saves s where user_id = a) = before_save,
    'FAIL direct_writes_refused: save changed';
  assert (select jsonb_agg(to_jsonb(p) order by part_key) from public.tos_save_parts p where user_id = a) = before_parts,
    'FAIL direct_writes_refused: parts changed';
end;
$$;

-- client_still_reads_only_its_own_save
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "4"}]', 'a', 20);
  perform tests.as_user(b);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "5"}]', 'b', 20);
  perform tests.as_user(a);
  assert (select count(*) from public.tos_saves) = 1
     and (select data->'data'->'formData'->>'level' from public.tos_saves where user_id = a) = '4',
    'FAIL client_still_reads_only_its_own_save: A';
  perform tests.as_anon();
  assert (select count(*) from public.tos_saves) = 0,
    'FAIL client_still_reads_only_its_own_save: anon saw rows';
  perform tests.as_owner();
end;
$$;

-- rpc_path_unaffected (parts, revision, tos_saves and the projections hanging off it)
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  res := public.tos_apply_change_set(
    '[{"part_key": "form.level", "base_revision": 0, "value": "5"},
      {"part_key": "state.equippedItems", "base_revision": 0, "value": [{"name": "Lantern"}]}]', 'new', 20);
  assert res = '{"status": "applied", "revision": 1}'::jsonb, format('FAIL rpc_path_unaffected: first %s', res);
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "6"}]', 'new', 20);
  assert res = '{"status": "applied", "revision": 2}'::jsonb, format('FAIL rpc_path_unaffected: second %s', res);
  -- A stale base still conflicts and writes nothing.
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "x"}]', 'other', 20);
  assert res->>'status' = 'conflict', format('FAIL rpc_path_unaffected: stale %s', res);

  res := public.tos_get_changes(1);
  assert res = '{"revision": 2, "schema_version": 20, "reset": false,
                 "parts": [{"part_key": "form.level", "value": "6", "deleted": false, "revision": 2}]}'::jsonb,
    format('FAIL rpc_path_unaffected: get_changes %s', res);
  perform tests.as_owner();

  assert (select revision from public.tos_saves where user_id = a) = 2
     and (select data->'data'->'formData'->>'level' from public.tos_saves where user_id = a) = '6'
     and (select data->'data'->'characterState'->'equippedItems' from public.tos_saves where user_id = a)
         = '[{"name": "Lantern"}]'::jsonb,
    'FAIL rpc_path_unaffected: tos_saves';
  assert (select device_id from public.tos_save_parts where user_id = a and part_key = 'form.level') = 'new'
     and (select revision from public.tos_save_parts where user_id = a and part_key = 'state.equippedItems') = 1,
    'FAIL rpc_path_unaffected: parts';
  assert (select level from public.tos_save_summary where user_id = a) = '6'
     and (select items_count from public.tos_save_summary where user_id = a) = 1
     and exists (select 1 from public.tos_inventory where user_id = a and item_key = 'Lantern'),
    'FAIL rpc_path_unaffected: projections';
end;
$$;

-- revisions_never_repeat_after_save_row_deleted (RPC half; the legacy half went with the trigger)
do $$
declare
  b uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(b);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "1"}]', 'd', 20);
  perform tests.as_owner();
  delete from public.tos_saves where user_id = b;   -- admin action; parts remain at r1
  perform tests.as_user(b);
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "2"}]', 'd', 20);
  assert res = '{"status": "applied", "revision": 2}'::jsonb,
    format('FAIL revisions_never_repeat_after_save_row_deleted: %s', res);
  perform tests.as_owner();
end;
$$;

-- phase_c_catalog: what was dropped is gone, what is kept is there
do $$
begin
  assert (select relrowsecurity from pg_class where oid = 'public.tos_saves'::regclass),
    'FAIL phase_c_catalog: RLS off on tos_saves';
  assert (select array_agg(policyname::text order by policyname) from pg_policies
          where schemaname = 'public' and tablename = 'tos_saves') = array['tos_saves_select_own'],
    format('FAIL phase_c_catalog: policies %s', (select array_agg(policyname) from pg_policies
          where schemaname = 'public' and tablename = 'tos_saves'));
  assert (select array_agg(tgname::text order by tgname) from pg_trigger
          where tgrelid = 'public.tos_saves'::regclass and not tgisinternal)
         = array['tos_saves_project_on_upsert', 'tos_saves_set_updated_at'],
    format('FAIL phase_c_catalog: triggers %s', (select array_agg(tgname) from pg_trigger
          where tgrelid = 'public.tos_saves'::regclass and not tgisinternal));
  assert to_regprocedure('public.tos_split_legacy_write()') is null,
    'FAIL phase_c_catalog: tos_split_legacy_write still exists';
  assert has_table_privilege('authenticated', 'public.tos_saves', 'select')
     and not has_table_privilege('authenticated', 'public.tos_saves', 'insert')
     and not has_table_privilege('authenticated', 'public.tos_saves', 'update')
     and not has_table_privilege('authenticated', 'public.tos_saves', 'delete')
     and not has_table_privilege('anon', 'public.tos_saves', 'insert')
     and not has_table_privilege('anon', 'public.tos_saves', 'update')
     and not has_table_privilege('anon', 'public.tos_saves', 'delete'),
    'FAIL phase_c_catalog: grants';
  -- No column-level write grant either, and the rest of the default grants are gone.
  assert not has_any_column_privilege('authenticated', 'public.tos_saves', 'insert')
     and not has_any_column_privilege('authenticated', 'public.tos_saves', 'update')
     and not has_any_column_privilege('anon', 'public.tos_saves', 'insert')
     and not has_any_column_privilege('anon', 'public.tos_saves', 'update')
     and not has_table_privilege('authenticated', 'public.tos_saves', 'truncate')
     and not has_table_privilege('authenticated', 'public.tos_saves', 'references')
     and not has_table_privilege('authenticated', 'public.tos_saves', 'trigger')
     and not has_table_privilege('anon', 'public.tos_saves', 'truncate'),
    'FAIL phase_c_catalog: column or other grants';
  -- service_role (admin tooling) is untouched.
  assert has_table_privilege('service_role', 'public.tos_saves', 'insert')
     and has_table_privilege('service_role', 'public.tos_saves', 'update')
     and has_table_privilege('service_role', 'public.tos_saves', 'delete'),
    'FAIL phase_c_catalog: service_role grants changed';
  -- The client-facing RPCs are still callable by signed-in users only.
  assert has_function_privilege('authenticated', 'public.tos_apply_change_set(jsonb, text, int)', 'execute')
     and has_function_privilege('authenticated', 'public.tos_get_changes(bigint)', 'execute')
     and not has_function_privilege('anon', 'public.tos_apply_change_set(jsonb, text, int)', 'execute'),
    'FAIL phase_c_catalog: RPC grants';
end;
$$;
