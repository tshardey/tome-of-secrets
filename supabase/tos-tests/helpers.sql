-- Test helpers for the tos_* DB tests. Applied after the migrations, as
-- `postgres` (not a superuser; see bootstrap.sql). Test-only: never part of a migration.

create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

-- Act as a signed-in user for the rest of the transaction: role authenticated,
-- and auth.uid() = p_user.
create or replace function tests.as_user(p_user uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

-- Act as a visitor who is not signed in: role anon, auth.uid() is null.
create or replace function tests.as_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end;
$$;

-- Back to `postgres`, the role the runner connected as (for setup and inspection
-- that RLS would hide).
create or replace function tests.as_owner()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- A fresh row in auth.users. Security definer so it works whichever role the
-- test is currently acting as.
create or replace function tests.make_user()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (v_id, v_id::text || '@tos.test');
  return v_id;
end;
$$;

-- A save in the exact shape old clients upload to tos_saves.data.
create or replace function tests.legacy_snapshot(p_level text, p_books jsonb)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'version', 20,
    'updatedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'data', jsonb_build_object(
      'formData', jsonb_build_object('level', p_level, 'keeperName', 'Tester', 'smp', '1'),
      'characterState', jsonb_build_object(
        'books', coalesce(p_books, '{}'::jsonb),
        'completedQuests', '[]'::jsonb,
        'dustyBlueprints', 0
      ),
      'monthlyCompletedBooks', '[]'::jsonb
    )
  )
$$;

-- What an old client does: PostgREST upsert of the whole save, as the
-- signed-in user (INSERT ... ON CONFLICT DO UPDATE). Since Phase C this is
-- refused; tests use it to prove that.
create or replace function tests.legacy_upsert(p_data jsonb)
returns void
language sql
as $$
  insert into public.tos_saves (user_id, data, snapshot_hash, schema_version, saved_at)
  values (auth.uid(), p_data, 'client-hash', (p_data->>'version')::int, now())
  on conflict (user_id) do update
    set data = excluded.data, snapshot_hash = excluded.snapshot_hash,
        schema_version = excluded.schema_version, saved_at = excluded.saved_at
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;
