-- What the migration (its in-migration backfill, and a second apply when
-- TESTDB_APPLY_TWICE=1) made of the pre-existing saves in
-- seed-before-save-parts.sql. This is the production `db push` path.

do $$
declare
  a uuid := '5eed0000-0000-0000-0000-00000000000a';
  b uuid := '5eed0000-0000-0000-0000-00000000000b';
  c uuid := '5eed0000-0000-0000-0000-00000000000c';
  res jsonb;
begin
  -- Saved data, hash and schema untouched.
  assert (select data->'data'->'formData' from public.tos_saves where user_id = a)
         = '{"level": "6", "keeperName": "", "smp": "0"}'::jsonb
     and (select snapshot_hash from public.tos_saves where user_id = a) = 'djb2-a'
     and (select schema_version from public.tos_saves where user_id = a) = 20,
    'FAIL seeded_saves_untouched: A';
  assert (select data from public.tos_saves where user_id = c) = '{}'::jsonb,
    'FAIL seeded_saves_untouched: C';

  -- Backfilled at revision 1; the empty save left at 0.
  assert (select revision from public.tos_saves where user_id = a) = 1
     and (select revision from public.tos_saves where user_id = b) = 1
     and (select revision from public.tos_saves where user_id = c) = 0,
    'FAIL seeded_revisions';
  assert not exists (select 1 from public.tos_save_parts
                     where user_id in (a, b, c) and (revision <> 1 or device_id <> 'backfill' or deleted)),
    'FAIL seeded_parts_stamped';
  assert (select count(*) from public.tos_save_parts where user_id = a) = 9
     and (select count(*) from public.tos_save_parts where user_id = b) = 1
     and (select count(*) from public.tos_save_parts where user_id = c) = 0,
    'FAIL seeded_part_counts';

  -- The parts rebuild exactly the saved data (A), and the missing group
  -- defaults for B.
  assert public.tos_assemble_save(a, 20)->'data' = (select data->'data' from public.tos_saves where user_id = a),
    'FAIL seeded_round_trip: A';
  assert public.tos_assemble_save(b, null)->'data'
         = '{"formData": {"level": "1"}, "characterState": {}, "monthlyCompletedBooks": []}'::jsonb,
    'FAIL seeded_round_trip: B';

  -- Odd shapes: nothing raised, data untouched. D and F have nothing to split
  -- (revision 0); E has only monthlyCompletedBooks (JSON null) to split.
  assert (select data from public.tos_saves where user_id = '5eed0000-0000-0000-0000-00000000000d') = '{"version": 20, "data": [1, 2]}'::jsonb
     and (select revision from public.tos_saves where user_id = '5eed0000-0000-0000-0000-00000000000d') = 0
     and (select data from public.tos_saves where user_id = '5eed0000-0000-0000-0000-00000000000f') = 'null'::jsonb
     and (select revision from public.tos_saves where user_id = '5eed0000-0000-0000-0000-00000000000f') = 0,
    'FAIL seeded_odd_shapes: D/F';
  assert (select revision from public.tos_saves where user_id = '5eed0000-0000-0000-0000-00000000000e') = 1
     and (select jsonb_agg(jsonb_build_array(part_key, value)) from public.tos_save_parts
          where user_id = '5eed0000-0000-0000-0000-00000000000e') = '[["monthlyCompletedBooks", null]]'::jsonb
     and (select data->'data' from public.tos_saves where user_id = '5eed0000-0000-0000-0000-00000000000e')
         = '{"formData": null, "characterState": [1], "monthlyCompletedBooks": null}'::jsonb,
    'FAIL seeded_odd_shapes: E';
  -- The backfill re-ran the projections for A.
  assert (select level from public.tos_save_summary where user_id = a) = '6',
    'FAIL seeded_projection: A';

  -- A new client picks up from there: get_changes, then a revision-checked write.
  perform tests.as_user(a);
  res := public.tos_get_changes(0);
  assert (res->>'revision')::bigint = 1 and jsonb_array_length(res->'parts') = 9,
    format('FAIL seeded_new_client_reads: %s', res);
  res := public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "7"}]', 'new', 20);
  assert res = '{"status": "applied", "revision": 2}'::jsonb, format('FAIL seeded_new_client_writes: %s', res);
  -- An old cached client's next upsert is refused (Phase C) and changes nothing.
  begin
    perform tests.legacy_upsert(jsonb_set((select data from public.tos_saves where user_id = a),
                                          '{data,formData,smp}', '"1"'));
    raise exception 'FAIL seeded_old_client_refused: upsert succeeded';
  exception when insufficient_privilege then null;
  end;
  res := public.tos_get_changes(2);
  assert res = '{"revision": 2, "schema_version": 20, "reset": false, "parts": []}'::jsonb,
    format('FAIL seeded_old_client_refused: %s', res);
  perform tests.as_owner();
end;
$$;
