-- Task 6: server-side save backups (last 10 per user).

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

-- backups_capped_at_ten (newest first)
do $$
declare
  a uuid := tests.make_user();
  ids bigint[] := '{}';
  listed bigint[];
begin
  perform tests.as_user(a);
  for i in 1..12 loop
    ids := ids || public.tos_create_backup(jsonb_build_object('n', i), 'collision', 'd');
  end loop;
  select array_agg(l.id) into listed from public.tos_list_backups() l;
  assert cardinality(listed) = 10, format('FAIL backups_capped_at_ten: %s listed', cardinality(listed));
  assert listed = (select array_agg(x order by x desc) from unnest(ids[3:12]) x),
    format('FAIL backups_capped_at_ten: wrong ones kept %s', listed);
  assert public.tos_get_backup(ids[1]) is null and public.tos_get_backup(ids[2]) is null,
    'FAIL backups_capped_at_ten: oldest two still readable';
  perform tests.as_owner();
  assert (select count(*) from public.tos_save_backups where user_id = a) = 10,
    'FAIL backups_capped_at_ten: rows not deleted';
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
  for i in 1..11 loop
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
