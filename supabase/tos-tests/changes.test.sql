-- Task 4: tos_get_changes.

-- changes_since_returns_only_newer_parts / changes_since_current_is_empty /
-- changes_include_tombstones / changes_reset_when_client_ahead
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

  res := public.tos_get_changes(1);
  assert res = '{"revision": 2, "schema_version": 20, "reset": false,
                 "parts": [{"part_key": "form.level", "value": "4", "deleted": false, "revision": 2}]}'::jsonb,
    format('FAIL changes_since_returns_only_newer_parts: %s', res);

  res := public.tos_get_changes(2);
  assert res = '{"revision": 2, "schema_version": 20, "reset": false, "parts": []}'::jsonb,
    format('FAIL changes_since_current_is_empty: %s', res);

  res := public.tos_get_changes(0);
  assert jsonb_array_length(res->'parts') = 2
     and res->'parts'->0->>'part_key' = 'form.level'
     and res->'parts'->1->>'part_key' = 'state.books',
    format('FAIL changes_since_zero_returns_all_ordered: %s', res);

  perform public.tos_apply_change_set('[{"part_key": "state.books", "base_revision": 1, "deleted": true}]', 'd1', 20);
  res := public.tos_get_changes(2);
  assert res->'parts' = '[{"part_key": "state.books", "value": null, "deleted": true, "revision": 3}]'::jsonb
     and (res->>'revision')::bigint = 3,
    format('FAIL changes_include_tombstones: %s', res);

  res := public.tos_get_changes(99);
  assert (res->>'reset')::boolean and (res->>'revision')::bigint = 3
     and res->'parts' = '[{"part_key": "form.level", "value": "4", "deleted": false, "revision": 2},
                          {"part_key": "state.books", "value": null, "deleted": true, "revision": 3}]'::jsonb,
    format('FAIL changes_reset_when_client_ahead: %s', res);

  -- Empty-looking values come back as values, not as missing.
  perform public.tos_apply_change_set(
    '[{"part_key": "state.series", "base_revision": 0, "value": null},
      {"part_key": "form.keeperName", "base_revision": 0, "value": ""}]', 'd1', 20);
  res := public.tos_get_changes(3);
  assert res->'parts' = '[{"part_key": "form.keeperName", "value": "", "deleted": false, "revision": 4},
                          {"part_key": "state.series", "value": null, "deleted": false, "revision": 4}]'::jsonb,
    format('FAIL changes_keep_empty_looking_values: %s', res);

  res := public.tos_get_changes(null);
  assert jsonb_array_length(res->'parts') = 4 and not (res->>'reset')::boolean,
    format('FAIL changes_null_since_means_everything: %s', res);
  perform tests.as_owner();
end;
$$;

-- changes_no_save_at_all
do $$
declare
  a uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  res := public.tos_get_changes(0);
  assert res = '{"revision": 0, "schema_version": null, "reset": false, "parts": []}'::jsonb,
    format('FAIL changes_no_save_at_all: %s', res);
  res := public.tos_get_changes(5);
  assert res = '{"revision": 0, "schema_version": null, "reset": false, "parts": []}'::jsonb,
    format('FAIL changes_no_save_at_all (since 5): %s', res);
  perform tests.as_owner();
end;
$$;

-- changes_other_user_sees_nothing
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'd1', 20);
  perform tests.as_user(b);
  res := public.tos_get_changes(0);
  assert res = '{"revision": 0, "schema_version": null, "reset": false, "parts": []}'::jsonb,
    format('FAIL changes_other_user_sees_nothing: %s', res);
  perform tests.as_owner();
end;
$$;

-- anon_cannot_get_changes
do $$
begin
  perform tests.as_anon();
  begin
    perform public.tos_get_changes(0);
    raise exception 'FAIL anon_cannot_get_changes: anon call succeeded';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;

-- get_changes_no_uid_raises (authenticated role, no user id)
do $$
begin
  perform tests.as_user(gen_random_uuid());
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform public.tos_get_changes(0);
    raise exception 'FAIL get_changes_no_uid_raises: call succeeded';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'not_authenticated', 'FAIL get_changes_no_uid_raises: ' || sqlerrm;
  end;
  perform tests.as_owner();
end;
$$;

-- changes_both_users_with_saves_stay_separate
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  res jsonb;
begin
  perform tests.as_user(a);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 0, "value": "3"}]', 'a', 20);
  perform public.tos_apply_change_set('[{"part_key": "form.level", "base_revision": 1, "value": "4"}]', 'a', 20);
  perform tests.as_user(b);
  perform public.tos_apply_change_set('[{"part_key": "state.books", "base_revision": 0, "value": {}}]', 'b', 21);
  res := public.tos_get_changes(0);
  assert res = '{"revision": 1, "schema_version": 21, "reset": false,
                 "parts": [{"part_key": "state.books", "value": {}, "deleted": false, "revision": 1}]}'::jsonb,
    format('FAIL changes_both_users_with_saves_stay_separate: B got %s', res);
  perform tests.as_user(a);
  res := public.tos_get_changes(0);
  assert (res->>'revision')::bigint = 2
     and res->'parts' = '[{"part_key": "form.level", "value": "4", "deleted": false, "revision": 2}]'::jsonb,
    format('FAIL changes_both_users_with_saves_stay_separate: A got %s', res);
  perform tests.as_owner();
end;
$$;

-- get_changes_is_stable (one snapshot: the revision always matches the parts)
do $$
begin
  assert (select provolatile from pg_proc where oid = 'public.tos_get_changes(bigint)'::regprocedure) = 's',
    'FAIL get_changes_is_stable: tos_get_changes must stay STABLE';
end;
$$;
