-- Task 6: server-side save backups (newest 5 per user since
-- 20261215175424_tos-backups-keep-five; it was 10).

-- backup_round_trip
do $$
declare
  a uuid := tests.make_user();
  snap jsonb := tests.legacy_snapshot('6', '{"b1": {"title": "", "n": 0, "x": null}}');
  id bigint;
  r record;
begin
  perform tests.as_user(a);
  id := public.tos_create_backup(snap, 'collision', 'phone');
  assert id is not null, 'FAIL backup_round_trip: no id';
  assert public.tos_get_backup(id) = snap, 'FAIL backup_round_trip: snapshot differs';
  select * into r from public.tos_list_backups();
  assert r.id = id and r.reason = 'collision' and r.device_id = 'phone'
     and r.bytes = octet_length(snap::text) and r.created_at is not null,
    format('FAIL backup_round_trip: list %s', row_to_json(r));
  perform tests.as_owner();
end;
$$;

-- backups_all_reasons_accepted
do $$
declare
  a uuid := tests.make_user();
begin
  perform tests.as_user(a);
  perform public.tos_create_backup('{}'::jsonb, 'collision', null);
  perform public.tos_create_backup('{}'::jsonb, 'before_restore', null);
  perform public.tos_create_backup('{}'::jsonb, 'account_switch', null);
  assert (select count(*) from public.tos_list_backups()) = 3, 'FAIL backups_all_reasons_accepted';
  perform tests.as_owner();
end;
$$;

-- backups_capped_at_five (newest first)
do $$
declare
  a uuid := tests.make_user();
  ids bigint[] := '{}';
  listed bigint[];
begin
  perform tests.as_user(a);
  for i in 1..7 loop
    ids := ids || public.tos_create_backup(jsonb_build_object('n', i), 'collision', 'd');
  end loop;
  select array_agg(l.id) into listed from public.tos_list_backups() l;
  assert cardinality(listed) = 5, format('FAIL backups_capped_at_five: %s listed', cardinality(listed));
  assert listed = (select array_agg(x order by x desc) from unnest(ids[3:7]) x),
    format('FAIL backups_capped_at_five: wrong ones kept %s', listed);
  assert public.tos_get_backup(ids[1]) is null and public.tos_get_backup(ids[2]) is null,
    'FAIL backups_capped_at_five: oldest two still readable';
  perform tests.as_owner();
  assert (select count(*) from public.tos_save_backups where user_id = a) = 5,
    'FAIL backups_capped_at_five: rows not deleted';
end;
$$;

-- backups_trim_closed_to_clients
do $$
begin
  perform tests.as_user(tests.make_user());
  begin
    perform public.tos_trim_backups(gen_random_uuid());
    raise exception 'FAIL backups_trim_closed_to_clients: authenticated ran it';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;

-- backup_cap_is_per_user
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
begin
  perform tests.as_user(b);
  perform public.tos_create_backup('{"b": 1}'::jsonb, 'collision', 'b');
  perform tests.as_user(a);
  for i in 1..6 loop
    perform public.tos_create_backup(jsonb_build_object('n', i), 'collision', 'a');
  end loop;
  perform tests.as_user(b);
  assert (select count(*) from public.tos_list_backups()) = 1,
    'FAIL backup_cap_is_per_user: B lost a backup to A''s cap';
  perform tests.as_owner();
end;
$$;

-- backup_invalid_reason_raises
do $$
declare
  a uuid := tests.make_user();
  bad text;
begin
  perform tests.as_user(a);
  foreach bad in array array['oops', '', 'COLLISION'] loop
    begin
      perform public.tos_create_backup('{}'::jsonb, bad, 'd');
      raise exception 'FAIL backup_invalid_reason_raises: % accepted', bad;
    exception when others then
      if sqlerrm like 'FAIL%' then raise; end if;
      assert sqlerrm = 'invalid_reason', 'FAIL backup_invalid_reason_raises: ' || sqlerrm;
    end;
  end loop;
  begin
    perform public.tos_create_backup('{}'::jsonb, null, 'd');
    raise exception 'FAIL backup_invalid_reason_raises: null accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'invalid_reason', 'FAIL backup_invalid_reason_raises: null -> ' || sqlerrm;
  end;
  assert (select count(*) from public.tos_list_backups()) = 0, 'FAIL backup_invalid_reason_raises: row written';
  perform tests.as_owner();
end;
$$;

-- backup_too_large_raises (and a null snapshot is refused)
do $$
declare
  a uuid := tests.make_user();
begin
  perform tests.as_user(a);
  begin
    perform public.tos_create_backup(jsonb_build_object('x', repeat('x', 4194304)), 'collision', 'd');
    raise exception 'FAIL backup_too_large_raises: accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'too_large', 'FAIL backup_too_large_raises: ' || sqlerrm;
  end;
  begin
    perform public.tos_create_backup(null, 'collision', 'd');
    raise exception 'FAIL backup_too_large_raises: null snapshot accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'invalid_snapshot', 'FAIL backup_too_large_raises: null -> ' || sqlerrm;
  end;
  begin
    perform public.tos_create_backup('"a string"'::jsonb, 'collision', 'd');
    raise exception 'FAIL backup_too_large_raises: non-object snapshot accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'invalid_snapshot', 'FAIL backup_too_large_raises: string -> ' || sqlerrm;
  end;
  -- Exactly at the limit is accepted (jsonb text {"x": "..."} adds 9 bytes).
  perform public.tos_create_backup(jsonb_build_object('x', repeat('x', 4194304 - 9)), 'collision', 'd');
  assert (select bytes from public.tos_list_backups()) = 4194304,
    'FAIL backup_too_large_raises: boundary size';
  assert (select count(*) from public.tos_list_backups()) = 1, 'FAIL backup_too_large_raises: oversized row written';
  perform tests.as_owner();
end;
$$;

-- backups_table_closed_to_clients (anon has no select; nobody can truncate)
do $$
declare
  n int;
begin
  perform tests.as_anon();
  begin
    select count(*) into n from public.tos_save_backups;
    raise exception 'FAIL backups_table_closed_to_clients: anon select';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_user(tests.make_user());
  begin
    truncate public.tos_save_backups;
    raise exception 'FAIL backups_table_closed_to_clients: truncate';
  exception when insufficient_privilege then null;
  end;
  begin
    truncate public.tos_save_parts;
    raise exception 'FAIL backups_table_closed_to_clients: truncate parts';
  exception when insufficient_privilege then null;
  end;
  perform tests.as_owner();
end;
$$;

-- backup_other_user_cannot_get
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  id bigint;
  n int;
begin
  perform tests.as_user(a);
  id := public.tos_create_backup('{"secret": 1}'::jsonb, 'collision', 'a');
  perform tests.as_user(b);
  assert public.tos_get_backup(id) is null, 'FAIL backup_other_user_cannot_get: B read A''s backup';
  assert (select count(*) from public.tos_list_backups()) = 0, 'FAIL backup_other_user_cannot_get: B listed A''s';
  select count(*) into n from public.tos_save_backups;
  assert n = 0, 'FAIL backup_other_user_cannot_get: B selected A''s row';
  perform tests.as_user(a);
  select count(*) into n from public.tos_save_backups;
  assert n = 1, 'FAIL backup_other_user_cannot_get: A cannot select own row';
  assert public.tos_get_backup(-1) is null, 'FAIL backup_other_user_cannot_get: missing id';
  perform tests.as_owner();
end;
$$;

-- backups_no_client_writes
do $$
declare
  a uuid := tests.make_user();
  id bigint;
  n int;
begin
  perform tests.as_user(a);
  id := public.tos_create_backup('{"v": 1}'::jsonb, 'collision', 'a');
  begin
    insert into public.tos_save_backups (user_id, snapshot, reason) values (a, '{}', 'collision');
    raise exception 'FAIL backups_no_client_writes: insert';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.tos_save_backups set snapshot = '{}' where true;
    raise exception 'FAIL backups_no_client_writes: update';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.tos_save_backups where true;
    raise exception 'FAIL backups_no_client_writes: delete';
  exception when insufficient_privilege then null;
  end;
  assert public.tos_get_backup(id) = '{"v": 1}'::jsonb, 'FAIL backups_no_client_writes: changed';
  perform tests.as_owner();
end;
$$;

-- anon_cannot_backup
do $$
begin
  perform tests.as_anon();
  begin
    perform public.tos_create_backup('{}'::jsonb, 'collision', 'd');
    raise exception 'FAIL anon_cannot_backup: create';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.tos_list_backups();
    raise exception 'FAIL anon_cannot_backup: list';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.tos_get_backup(1);
    raise exception 'FAIL anon_cannot_backup: get';
  exception when insufficient_privilege then null;
  end;
  -- Authenticated role, no user id.
  perform tests.as_user(gen_random_uuid());
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform public.tos_create_backup('{}'::jsonb, 'collision', 'd');
    raise exception 'FAIL anon_cannot_backup: no-uid create';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'not_authenticated', 'FAIL anon_cannot_backup: no-uid ' || sqlerrm;
  end;
  begin
    perform * from public.tos_list_backups();
    raise exception 'FAIL anon_cannot_backup: no-uid list';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'not_authenticated', 'FAIL anon_cannot_backup: no-uid list ' || sqlerrm;
  end;
  begin
    perform public.tos_get_backup(1);
    raise exception 'FAIL anon_cannot_backup: no-uid get';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    assert sqlerrm = 'not_authenticated', 'FAIL anon_cannot_backup: no-uid get ' || sqlerrm;
  end;
  perform tests.as_owner();
end;
$$;


-- backups_keep_five_one_time_trim: the migration trims existing backups to the
-- newest 5 per user (by id), leaves users at or under 5 alone, and a second
-- run changes nothing. Rows are inserted as the owner, past the cap, as
-- production holds them before the migration; then the migration file itself
-- is applied again.
create temp table keep_five_fixture (who text, user_id uuid, ids bigint[]) on commit drop;
do $$
declare
  a uuid := tests.make_user();
  b uuid := tests.make_user();
  c uuid := tests.make_user();
  new_id bigint;
  ids bigint[];
begin
  perform tests.as_owner();
  -- A: 10 backups, inserted out of created_at order to prove "newest" is by id.
  ids := '{}';
  for i in 1..10 loop
    insert into public.tos_save_backups (user_id, snapshot, reason, created_at)
    values (a, jsonb_build_object('n', i), 'collision', now() - make_interval(days => i))
    returning id into new_id;
    ids := ids || new_id;
  end loop;
  insert into keep_five_fixture values ('a', a, ids);
  -- B: 3 backups. C: exactly 5.
  ids := '{}';
  for i in 1..3 loop
    insert into public.tos_save_backups (user_id, snapshot, reason)
    values (b, jsonb_build_object('n', i), 'before_restore') returning id into new_id;
    ids := ids || new_id;
  end loop;
  insert into keep_five_fixture values ('b', b, ids);
  ids := '{}';
  for i in 1..5 loop
    insert into public.tos_save_backups (user_id, snapshot, reason)
    values (c, jsonb_build_object('n', i), 'account_switch') returning id into new_id;
    ids := ids || new_id;
  end loop;
  insert into keep_five_fixture values ('c', c, ids);
end;
$$;

\set keep_five_migration `ls "${TESTDB_ROOT:-/workspace}"/supabase/migrations/*_tos-backups-keep-five.sql`
\set QUIET on
set client_min_messages = warning;
\i :keep_five_migration
\i :keep_five_migration
reset client_min_messages;

do $$
declare
  f record;
  kept bigint[];
begin
  for f in select * from keep_five_fixture loop
    select array_agg(b.id order by b.id desc) into kept from public.tos_save_backups b where b.user_id = f.user_id;
    if f.who = 'a' then
      assert kept = (select array_agg(x order by x desc) from unnest(f.ids[6:10]) x),
        format('FAIL backups_keep_five_one_time_trim: A kept %s', kept);
    else
      assert kept = (select array_agg(x order by x desc) from unnest(f.ids) x),
        format('FAIL backups_keep_five_one_time_trim: %s changed to %s', f.who, kept);
    end if;
  end loop;
end;
$$;
