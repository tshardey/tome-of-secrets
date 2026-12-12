-- Section 7: the projection functions are trigger-only.

-- projection_functions_not_callable_by_clients
do $$
declare
  victim uuid := tests.make_user();
  fn text;
begin
  foreach fn in array array['tos_project_save_summary', 'tos_project_inventory', 'tos_project_quests'] loop
    perform tests.as_anon();
    begin
      execute format('select public.%I($1, $2)', fn) using victim, '{}'::jsonb;
      raise exception 'FAIL projection_functions_not_callable_by_clients: anon ran %', fn;
    exception when insufficient_privilege then null;
    end;
    perform tests.as_user(tests.make_user());
    begin
      execute format('select public.%I($1, $2)', fn) using victim, '{}'::jsonb;
      raise exception 'FAIL projection_functions_not_callable_by_clients: authenticated ran %', fn;
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform tests.as_owner();
  assert not exists (select 1 from public.tos_save_summary where user_id = victim),
    'FAIL projection_functions_not_callable_by_clients: victim summary written';
end;
$$;

-- projections_still_follow_writes (trigger path unaffected; search_path pinned)
do $$
declare
  a uuid := tests.make_user();
begin
  perform tests.as_user(a);
  perform tests.legacy_upsert(jsonb_set(tests.legacy_snapshot('4', '{}'), '{data,characterState,equippedItems}',
                                        '[{"name": "Lantern"}]'));
  perform tests.as_owner();
  assert (select level from public.tos_save_summary where user_id = a) = '4'
     and (select items_count from public.tos_save_summary where user_id = a) = 1
     and exists (select 1 from public.tos_inventory where user_id = a and item_key = 'Lantern'),
    'FAIL projections_still_follow_writes';
  assert (select count(*) from pg_proc
          where proname in ('tos_project_save_summary', 'tos_project_inventory', 'tos_project_quests',
                            'tos_projection_dispatcher')
            and pronamespace = 'public'::regnamespace
            and proconfig @> array['search_path=""']) = 4,
    'FAIL projections_still_follow_writes: search_path not pinned';
end;
$$;
