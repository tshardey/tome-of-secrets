-- Stand-in for the parts of Supabase that the tos_* migrations rely on, so they
-- can be applied to a plain postgres:17 cluster. Run once, as the cluster
-- superuser (supabase_admin), before any migration. Never applied to a real
-- Supabase project.
--
-- As in hosted Supabase, the migrations and tests then run as `postgres`,
-- which is NOT a superuser: it has bypassrls and createrole, owns `public`,
-- and is granted the API roles. So a security definer function that needs a
-- grant `postgres` lacks fails here as it would in production.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'postgres') then
    create role postgres login nosuperuser createrole createdb bypassrls;
  end if;
end;
$$;

grant anon, authenticated, service_role to postgres;
alter schema public owner to postgres;
grant create on database postgres to postgres;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key,
  email text
);

-- Same definitions as Supabase's auth.uid(), auth.role() and auth.jwt().
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

grant usage on schema auth to anon, authenticated, service_role, postgres;
grant all on auth.users to postgres;
grant execute on all functions in schema auth to anon, authenticated, service_role, postgres;
grant usage on schema public to anon, authenticated, service_role;

-- Supabase grants everything that `postgres` creates in public to the API
-- roles by default, and relies on RLS and explicit revokes. Mirror that, so a
-- missing revoke or policy in a migration shows up here as in production.
alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on functions to anon, authenticated, service_role;
