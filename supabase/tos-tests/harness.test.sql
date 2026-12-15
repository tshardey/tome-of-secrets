-- Pins the existing tos_saves behaviour the save-parts migration relies on.
-- The runner wraps this file in begin; ... rollback;

-- projection_trigger_runs_on_insert (written as the owner: since Phase C,
-- clients cannot write tos_saves directly; see phase-c.test.sql)
do $$
declare
  a uuid := tests.make_user();
  v_level text;
begin
  insert into public.tos_saves (user_id, data)
  values (a, tests.legacy_snapshot('6', '{}'));
  select level into v_level from public.tos_save_summary where user_id = a;
  assert v_level = '6',
    format('FAIL projection_trigger_runs_on_insert: level %s', v_level);
end;
$$;

-- anon_cannot_read_saves
do $$
declare
  a uuid := tests.make_user();
  n int;
begin
  insert into public.tos_saves (user_id, data)
  values (a, tests.legacy_snapshot('2', '{}'));
  perform tests.as_anon();
  select count(*) into n from public.tos_saves;
  assert n = 0, format('FAIL anon_cannot_read_saves: anon saw %s rows', n);
  perform tests.as_owner();
end;
$$;

-- harness_as_user_sets_uid (the helpers themselves)
do $$
declare
  a uuid := tests.make_user();
begin
  perform tests.as_user(a);
  assert auth.uid() = a, 'FAIL harness_as_user_sets_uid: auth.uid() mismatch';
  assert current_user = 'authenticated', 'FAIL harness_as_user_sets_uid: role ' || current_user;
  perform tests.as_anon();
  assert auth.uid() is null, 'FAIL harness_as_user_sets_uid: anon has a uid';
  assert current_user = 'anon', 'FAIL harness_as_user_sets_uid: role ' || current_user;
  perform tests.as_owner();
end;
$$;

-- harness_runs_as_non_superuser_postgres (like Supabase, so missing grants fail here)
do $$
begin
  assert session_user = 'postgres', 'FAIL harness_runs_as_non_superuser_postgres: ' || session_user;
  assert not (select rolsuper from pg_roles where rolname = 'postgres'),
    'FAIL harness_runs_as_non_superuser_postgres: postgres is a superuser';
end;
$$;
