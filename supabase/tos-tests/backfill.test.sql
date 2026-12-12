-- Task 7: backfill parts for saves written before the migration.

-- backfill_splits_existing_saves / backfill_preserves_data / backfill_is_idempotent
do $$
declare
  a uuid := tests.make_user();       -- a pre-migration save
  b uuid := tests.make_user();       -- already has parts (new client): skipped
  c uuid := tests.make_user();       -- a pre-migration save with nothing to split
  snap jsonb := tests.legacy_snapshot('6', '{"b1": {"title": "", "n": 0, "c": null}}');
  b_parts jsonb;
  n int;
begin
  alter table public.tos_saves disable trigger tos_saves_split_legacy_write;
  insert into public.tos_saves (user_id, data, snapshot_hash, schema_version)
  values (a, snap, 'client-hash', 20),
         (c, '{"version": 20}'::jsonb, 'h', 20);
  alter table public.tos_saves enable trigger tos_saves_split_legacy_write;

  perform tests.as_user(b);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "2"}]', 'new', 20);
  perform tests.as_owner();
  select jsonb_agg(to_jsonb(p) order by part_key) into b_parts from public.tos_save_parts p where user_id = b;

  assert not exists (select 1 from public.tos_save_parts where user_id = a),
    'FAIL backfill_splits_existing_saves: setup already has parts';

  perform public.tos_backfill_parts();

  assert (select revision from public.tos_saves where user_id = a) = 1,
    'FAIL backfill_splits_existing_saves: save revision';
  assert (select count(*) from public.tos_save_parts where user_id = a) =
         (select count(*) from public.tos_split_save(snap))
     and not exists (select 1 from public.tos_save_parts
                     where user_id = a and (revision <> 1 or device_id <> 'backfill' or deleted)),
    'FAIL backfill_splits_existing_saves: parts not at r1 / backfill';
  assert (select data from public.tos_saves where user_id = a) = snap
     and (select snapshot_hash from public.tos_saves where user_id = a) = 'client-hash',
    'FAIL backfill_splits_existing_saves: saved data or hash changed';
  assert public.tos_assemble_save(a, 20)->'data' = snap->'data',
    'FAIL backfill_preserves_data: assembled data differs';
  assert (select jsonb_agg(to_jsonb(p) order by part_key) from public.tos_save_parts p where user_id = b) = b_parts
     and (select revision from public.tos_saves where user_id = b) = 1,
    'FAIL backfill_splits_existing_saves: user with parts was touched';
  assert (select revision from public.tos_saves where user_id = c) = 0
     and not exists (select 1 from public.tos_save_parts where user_id = c),
    'FAIL backfill_splits_existing_saves: empty save changed';
  -- The trigger did not also run (it would have stamped device 'legacy').
  assert not exists (select 1 from public.tos_save_parts where device_id = 'legacy'),
    'FAIL backfill_splits_existing_saves: legacy trigger re-split the backfill';
  -- The flag is cleared again afterwards.
  assert coalesce(current_setting('tos.rpc_write', true), '') <> 'on',
    'FAIL backfill_splits_existing_saves: tos.rpc_write left on';

  -- A new client can now read A's save through the RPCs.
  perform tests.as_user(a);
  assert (public.tos_get_changes(0)->>'revision')::bigint = 1
     and jsonb_array_length(public.tos_get_changes(0)->'parts') = (select count(*) from jsonb_object_keys(snap->'data'->'formData'))
       + (select count(*) from jsonb_object_keys(snap->'data'->'characterState')) + 1,
    'FAIL backfill_splits_existing_saves: get_changes';
  perform tests.as_owner();

  -- backfill_is_idempotent
  perform public.tos_backfill_parts();
  assert (select count(*) from public.tos_save_parts where user_id = a) =
         (select count(*) from public.tos_split_save(snap))
     and (select revision from public.tos_saves where user_id = a) = 1
     and (select count(*) from public.tos_save_parts where revision <> 1) = 0,
    'FAIL backfill_is_idempotent: second run changed parts';
  assert (select revision from public.tos_saves where user_id = c) = 0,
    'FAIL backfill_is_idempotent: empty save changed';
end;
$$;

-- backfill_not_callable_by_clients
do $$
begin
  perform tests.as_user(tests.make_user());
  begin
    perform public.tos_backfill_parts();
    raise exception 'FAIL backfill_not_callable_by_clients: authenticated ran it';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_anon();
  begin
    perform public.tos_backfill_parts();
    raise exception 'FAIL backfill_not_callable_by_clients: anon ran it';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;
