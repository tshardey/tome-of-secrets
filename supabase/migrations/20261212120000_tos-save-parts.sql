-- Cloud save sync redesign, Phase A (Stage 1): revisioned save parts.
-- Spec: docs/superpowers/specs/2026-12-12-cloud-save-sync-redesign-design.md
-- Plan: docs/superpowers/plans/2026-12-12-cloud-save-sync-redesign.md
--
-- The save is stored as parts (one row per characterState key, one per form
-- field, one for monthlyCompletedBooks), each stamped with the save revision
-- that last wrote it. Clients write through revision-checked RPCs; the server
-- rebuilds tos_saves.data from the parts so the projection trigger and every
-- existing reader keep working. Old clients that still upsert tos_saves
-- directly are re-split into parts by a trigger (section 4).
--
-- Idempotent: safe to apply twice. Additive: rolling back means dropping the
-- trigger tos_saves_split_legacy_write; the new tables and the revision column
-- can stay.

-- ============================================================
-- Section 1: tos_save_parts, tos_saves.revision, split and assemble
-- ============================================================

alter table public.tos_saves
  add column if not exists revision bigint not null default 0;

comment on column public.tos_saves.revision is
  'Save revision: bumped by every applied change set (and by re-split legacy writes). Each part carries the revision that last wrote it.';

create table if not exists public.tos_save_parts (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  part_key   text        not null,
  value      jsonb,
  deleted    boolean     not null default false,
  revision   bigint      not null,
  updated_at timestamptz not null default now(),
  device_id  text,
  primary key (user_id, part_key),
  -- A live part always holds a JSON value (JSON null is 'null'::jsonb, not SQL NULL).
  constraint tos_save_parts_live_has_value check (deleted or value is not null)
);

create index if not exists idx_tos_save_parts_user_revision
  on public.tos_save_parts (user_id, revision);

comment on table public.tos_save_parts is
  'One row per save part (state.<key>, form.<field>, monthlyCompletedBooks). Written only by tos_* RPCs and triggers; clients read their own rows.';

alter table public.tos_save_parts enable row level security;

-- Clients read their own rows only; every write goes through the RPCs.
revoke all on public.tos_save_parts from public, anon, authenticated;
grant select on public.tos_save_parts to authenticated;

drop policy if exists "tos_save_parts_select_own" on public.tos_save_parts;
create policy "tos_save_parts_select_own"
  on public.tos_save_parts for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Snapshot -> parts. Pure. Keys: form.<field> for data.formData,
-- state.<key> for data.characterState, monthlyCompletedBooks. A snapshot
-- without data (or with a group that is not an object) yields no rows for it.
create or replace function public.tos_split_save(p_snapshot jsonb)
returns table (part_key text, value jsonb)
language sql
immutable
security definer
set search_path = ''
as $$
  select 'form.' || f.key, f.value
  from jsonb_each(
    case when jsonb_typeof(p_snapshot -> 'data' -> 'formData') = 'object'
         then p_snapshot -> 'data' -> 'formData' else '{}'::jsonb end) f
  union all
  select 'state.' || s.key, s.value
  from jsonb_each(
    case when jsonb_typeof(p_snapshot -> 'data' -> 'characterState') = 'object'
         then p_snapshot -> 'data' -> 'characterState' else '{}'::jsonb end) s
  union all
  select 'monthlyCompletedBooks', p_snapshot -> 'data' -> 'monthlyCompletedBooks'
  where jsonb_typeof(p_snapshot -> 'data') = 'object'
    and (p_snapshot -> 'data') ? 'monthlyCompletedBooks'
$$;

-- Parts -> snapshot, from the user's live (non-deleted) parts. A missing group
-- becomes {} / {} / [].
create or replace function public.tos_assemble_save(p_user uuid, p_version int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'version', p_version,
    'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'data', jsonb_build_object(
      'formData', coalesce((
        select jsonb_object_agg(substr(p.part_key, 6), p.value)
        from public.tos_save_parts p
        where p.user_id = p_user and not p.deleted and left(p.part_key, 5) = 'form.'
      ), '{}'::jsonb),
      'characterState', coalesce((
        select jsonb_object_agg(substr(p.part_key, 7), p.value)
        from public.tos_save_parts p
        where p.user_id = p_user and not p.deleted and left(p.part_key, 6) = 'state.'
      ), '{}'::jsonb),
      'monthlyCompletedBooks', coalesce((
        select p.value
        from public.tos_save_parts p
        where p.user_id = p_user and not p.deleted and p.part_key = 'monthlyCompletedBooks'
      ), '[]'::jsonb)
    )
  )
$$;

-- Internal helpers: not callable by clients, so they take no auth.uid() check;
-- the client-facing RPCs below do that and pass the caller's id in.
revoke execute on function public.tos_split_save(jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.tos_assemble_save(uuid, int) from public, anon, authenticated, service_role;

-- ============================================================
-- Section 2: tos_apply_change_set (revision-checked writes)
-- ============================================================
-- p_changes: [{part_key, base_revision, value}] or [{part_key, base_revision,
-- deleted: true}]. base_revision 0 means "I believe this part doesn't exist";
-- a deleted part's base is its stored (tombstone) revision. All or nothing:
-- if any part is not at its base revision, nothing is written.
--
-- Returns exactly one of:
--   {"status":"applied","revision":N}
--   {"status":"conflict","revision":N,"conflicts":[{part_key,revision,value,deleted}]}
--     (a part that doesn't exist is reported as revision 0, value null, deleted false;
--      a refused first call creates no save row)
--   {"status":"schema_blocked","schema_version":S}   p_client_schema < the save's
--   {"status":"too_large"}   over 4194304 bytes or 500 entries
--   {"status":"invalid"}     not a non-empty array, a malformed entry, a bad or
--                            duplicate part_key, a non-array monthlyCompletedBooks
--                            value, or a null p_client_schema
-- invalid and too_large are decided before any write or lock and log nothing.
-- applied, conflict and schema_blocked each log one tos_sync_events row.
--
-- Concurrency: every write to a user's parts (this RPC, the legacy trigger,
-- the backfill) first takes that user's save lock (tos_lock_save, a
-- transaction-scoped advisory lock), so the base-revision check and the write
-- are atomic with respect to racing calls, including a user's very first write
-- when no tos_saves row exists yet to lock.
--
-- p_device is stored truncated to 200 characters.

-- Internal: serialises all writes to one user's save parts.
create or replace function public.tos_lock_save(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tos_save:' || p_user::text, 0))
$$;

revoke execute on function public.tos_lock_save(uuid) from public, anon, authenticated, service_role;

create or replace function public.tos_apply_change_set(
  p_changes jsonb, p_device text, p_client_schema int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_device    text := left(p_device, 200);
  v_prev_flag text;
  v_save      public.tos_saves%rowtype;
  v_n         int;
  v_conflicts jsonb;
  v_new_rev   bigint;
  v_schema    int;
  v_data      jsonb;
  v_hash      text;
  v_has_save  boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Validate everything before taking a lock or writing.
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or p_client_schema is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if octet_length(p_changes::text) > 4194304 or jsonb_array_length(p_changes) > 500 then
    return jsonb_build_object('status', 'too_large');
  end if;
  v_n := jsonb_array_length(p_changes);
  if v_n = 0 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_changes) e
    where not coalesce(
      jsonb_typeof(e) = 'object'
      and jsonb_typeof(e -> 'part_key') = 'string'
      and (e ->> 'part_key') ~ '^(state\.|form\.)[^.]+$|^monthlyCompletedBooks$'
      and jsonb_typeof(e -> 'base_revision') = 'number'
      and (e ->> 'base_revision') ~ '^[0-9]{1,18}$'
      and (not (e ? 'deleted') or jsonb_typeof(e -> 'deleted') = 'boolean')
      -- A live part needs a value key; JSON null is a value, a missing key is not.
      and ((e -> 'deleted') = 'true'::jsonb or e ? 'value')
      -- The projections read monthlyCompletedBooks as an array.
      and ((e -> 'deleted') = 'true'::jsonb
           or e ->> 'part_key' <> 'monthlyCompletedBooks'
           or jsonb_typeof(e -> 'value') = 'array'),
      false)
  ) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if (select count(distinct e ->> 'part_key') from jsonb_array_elements(p_changes) e) <> v_n then
    return jsonb_build_object('status', 'invalid');
  end if;

  -- Writes below are this RPC's own: the legacy re-split trigger skips them.
  -- Transaction-local, and restored before returning.
  v_prev_flag := current_setting('tos.rpc_write', true);
  perform set_config('tos.rpc_write', 'on', true);

  perform public.tos_lock_save(v_uid);

  select * into v_save
  from public.tos_saves s
  where s.user_id = v_uid
  for update;
  v_has_save := found;

  if not v_has_save then
    -- First write for this user. The save row is created only if the change
    -- set applies (the save lock above already serialises a racing first
    -- write), so a refused first call leaves nothing behind for old clients.
    -- Revision 0 normally; above any surviving parts' revisions if a save row
    -- was ever deleted while its parts remained, so revisions never repeat.
    v_save.user_id  := v_uid;
    v_save.revision := coalesce((select max(p.revision) from public.tos_save_parts p
                                 where p.user_id = v_uid), 0);
  end if;

  if v_save.schema_version is not null and p_client_schema < v_save.schema_version then
    insert into public.tos_sync_events (user_id, event_type, snapshot_hash, schema_version, detail)
    values (v_uid, 'blocked', v_save.snapshot_hash, p_client_schema,
            format('schema %s < save schema %s from %s', p_client_schema, v_save.schema_version,
                   coalesce(v_device, 'unknown device')));
    perform set_config('tos.rpc_write', coalesce(v_prev_flag, ''), true);
    return jsonb_build_object('status', 'schema_blocked', 'schema_version', v_save.schema_version);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'part_key', c.part_key,
           'revision', coalesce(p.revision, 0),
           'value',    p.value,
           'deleted',  coalesce(p.deleted, false)) order by c.part_key), '[]'::jsonb)
  into v_conflicts
  from (
    select e ->> 'part_key' as part_key, (e ->> 'base_revision')::bigint as base_revision
    from jsonb_array_elements(p_changes) e
  ) c
  left join public.tos_save_parts p
    on p.user_id = v_uid and p.part_key = c.part_key
  where coalesce(p.revision, 0) <> c.base_revision;

  if jsonb_array_length(v_conflicts) > 0 then
    insert into public.tos_sync_events (user_id, event_type, snapshot_hash, schema_version, detail)
    values (v_uid, 'conflict', v_save.snapshot_hash, p_client_schema,
            format('conflict on %s of %s parts at r%s from %s', jsonb_array_length(v_conflicts), v_n,
                   v_save.revision, coalesce(v_device, 'unknown device')));
    perform set_config('tos.rpc_write', coalesce(v_prev_flag, ''), true);
    return jsonb_build_object('status', 'conflict', 'revision', v_save.revision,
                              'conflicts', v_conflicts);
  end if;

  v_new_rev := v_save.revision + 1;

  insert into public.tos_save_parts as p
    (user_id, part_key, value, deleted, revision, updated_at, device_id)
  select v_uid,
         e ->> 'part_key',
         case when (e -> 'deleted') = 'true'::jsonb then null else e -> 'value' end,
         coalesce((e -> 'deleted') = 'true'::jsonb, false),
         v_new_rev,
         now(),
         v_device
  from jsonb_array_elements(p_changes) e
  on conflict (user_id, part_key) do update
    set value      = excluded.value,
        deleted    = excluded.deleted,
        revision   = excluded.revision,
        updated_at = excluded.updated_at,
        device_id  = excluded.device_id;

  v_schema := greatest(v_save.schema_version, p_client_schema);
  v_data   := public.tos_assemble_save(v_uid, v_schema);
  -- A server hash of the assembled data; the old client's djb2 isn't reproduced.
  v_hash   := md5((v_data -> 'data')::text);

  if v_has_save then
    update public.tos_saves s
    set revision       = v_new_rev,
        schema_version = v_schema,
        data           = v_data,
        snapshot_hash  = v_hash,
        saved_at       = now()
    where s.user_id = v_uid;
  else
    insert into public.tos_saves (user_id, data, revision, schema_version, snapshot_hash, saved_at)
    values (v_uid, v_data, v_new_rev, v_schema, v_hash, now());
  end if;

  insert into public.tos_sync_events (user_id, event_type, snapshot_hash, schema_version, detail)
  values (v_uid, 'push', v_hash, p_client_schema,
          format('applied %s parts at r%s from %s', v_n, v_new_rev, coalesce(v_device, 'unknown device')));

  perform set_config('tos.rpc_write', coalesce(v_prev_flag, ''), true);
  return jsonb_build_object('status', 'applied', 'revision', v_new_rev);
end;
$$;

revoke execute on function public.tos_apply_change_set(jsonb, text, int) from public, anon;
grant execute on function public.tos_apply_change_set(jsonb, text, int) to authenticated;

-- ============================================================
-- Section 3: tos_get_changes (read what changed since a revision)
-- ============================================================
-- Returns {"revision":N,"schema_version":S,"reset":bool,"parts":[{part_key,
-- value,deleted,revision}]}: every part (live or tombstone) with revision >
-- p_since, ordered by part_key. When p_since > N the cloud was reset or
-- replaced: reset is true and every part is returned, so the client rebuilds.
-- With no save at all: {"revision":0,"schema_version":null,"reset":false,"parts":[]}.
-- A null p_since is treated as 0 (everything).
--
-- STABLE, so the save row and the parts are read from one snapshot and the
-- revision returned always matches the parts returned (pinned by a test).

create or replace function public.tos_get_changes(p_since bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_since  bigint := coalesce(p_since, 0);
  v_rev    bigint;
  v_schema int;
  v_reset  boolean;
  v_parts  jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select s.revision, s.schema_version into v_rev, v_schema
  from public.tos_saves s
  where s.user_id = v_uid;

  if not found then
    return jsonb_build_object('revision', 0, 'schema_version', null,
                              'reset', false, 'parts', '[]'::jsonb);
  end if;

  v_reset := v_since > v_rev;

  select coalesce(jsonb_agg(jsonb_build_object(
           'part_key', p.part_key,
           'value',    p.value,
           'deleted',  p.deleted,
           'revision', p.revision) order by p.part_key), '[]'::jsonb)
  into v_parts
  from public.tos_save_parts p
  where p.user_id = v_uid
    and (v_reset or p.revision > v_since);

  return jsonb_build_object('revision', v_rev, 'schema_version', v_schema,
                            'reset', v_reset, 'parts', v_parts);
end;
$$;

revoke execute on function public.tos_get_changes(bigint) from public, anon;
grant execute on function public.tos_get_changes(bigint) to authenticated;

-- ============================================================
-- Section 4: re-split direct tos_saves writes from old clients (Phase A only)
-- ============================================================
-- Old cached clients still upsert the whole save into tos_saves. This BEFORE
-- trigger compares the new data with the user's parts:
--   changed or new keys      -> upsert at the new revision, device 'legacy'
--   parts missing from data  -> tombstoned at the new revision
--   NEW.revision             -> old revision + 1 if anything changed, else unchanged
--                               (a client-supplied revision is always ignored)
-- NEW.data is left untouched, and the AFTER projection trigger runs as before.
-- Writes made by the tos_* RPCs set tos.rpc_write = 'on' and are skipped.
--
-- Old clients write with INSERT ... ON CONFLICT DO UPDATE, which fires the
-- BEFORE INSERT trigger for the proposed row even when the save exists; the
-- INSERT branch then backs off and the BEFORE UPDATE firing does the work.
--
-- Locking: an UPDATE already holds the save's row lock when this runs, and
-- every other part writer takes that row lock too. The INSERT branch has no
-- row to lock yet, so it takes the per-user save lock (tos_lock_save), as the
-- RPC does before creating a save. (The UPDATE branch must not take it: the
-- RPC takes it before the row lock, so doing so here would invert the order.)
--
-- Legacy writes keep today's rules for values (e.g. a non-array
-- monthlyCompletedBooks is stored as sent; the RPC would refuse it). A
-- user_id change on UPDATE is refused.
--
-- Phase C drops this trigger together with the client insert/update policies.

create or replace function public.tos_split_legacy_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_rev  bigint;
  v_new_rev  bigint;
  v_keys     text[];
  v_upserted int;
  v_deleted  int;
begin
  -- Set only by this migration's own functions. PostgREST sets nothing but
  -- request.* settings, so API clients cannot reach this skip.
  if current_setting('tos.rpc_write', true) = 'on' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    perform public.tos_lock_save(new.user_id);
    if exists (select 1 from public.tos_saves s where s.user_id = new.user_id) then
      -- An upsert onto an existing save: handled by the BEFORE UPDATE firing.
      return new;
    end if;
    -- Normally 0. If a save row was ever deleted while its parts remained,
    -- continue above their revisions so revisions never repeat.
    v_old_rev := coalesce((select max(p.revision) from public.tos_save_parts p
                           where p.user_id = new.user_id), 0);
  else
    if new.user_id is distinct from old.user_id then
      raise exception 'tos_saves.user_id is immutable' using errcode = '42501';
    end if;
    v_old_rev := old.revision;
  end if;
  v_new_rev := v_old_rev + 1;
  select coalesce(array_agg(s.part_key), '{}') into v_keys from public.tos_split_save(new.data) s;

  insert into public.tos_save_parts as p
    (user_id, part_key, value, deleted, revision, updated_at, device_id)
  select new.user_id, s.part_key, s.value, false, v_new_rev, now(), 'legacy'
  from public.tos_split_save(new.data) s
  left join public.tos_save_parts cur
    on cur.user_id = new.user_id and cur.part_key = s.part_key
  where cur.part_key is null
     or cur.deleted
     or cur.value is distinct from s.value
  on conflict (user_id, part_key) do update
    set value      = excluded.value,
        deleted    = false,
        revision   = excluded.revision,
        updated_at = excluded.updated_at,
        device_id  = excluded.device_id;
  get diagnostics v_upserted = row_count;

  update public.tos_save_parts p
  set deleted    = true,
      value      = null,
      revision   = v_new_rev,
      updated_at = now(),
      device_id  = 'legacy'
  where p.user_id = new.user_id
    and not p.deleted
    and p.part_key <> all (v_keys);
  get diagnostics v_deleted = row_count;

  new.revision := case when v_upserted + v_deleted > 0 then v_new_rev else v_old_rev end;
  return new;
end;
$$;

revoke execute on function public.tos_split_legacy_write() from public, anon, authenticated, service_role;

-- BEFORE, so it always runs ahead of the AFTER projection trigger
-- tos_saves_project_on_upsert. Its order against the other BEFORE trigger,
-- tos_saves_set_updated_at, doesn't matter.
drop trigger if exists tos_saves_split_legacy_write on public.tos_saves;
create trigger tos_saves_split_legacy_write
  before insert or update on public.tos_saves
  for each row
  execute function public.tos_split_legacy_write();

-- ============================================================
-- Section 5: server-side save backups (last 10 per user)
-- ============================================================
-- A collision loser, a save about to be replaced by a restore, or a local
-- save displaced by an account switch is kept here, so both devices can see
-- and restore it. Clients read their own rows; every write goes through
-- tos_create_backup, which keeps only the newest 10 per user.

create table if not exists public.tos_save_backups (
  id         bigint      generated always as identity primary key,
  user_id    uuid        not null references auth.users(id) on delete cascade,
  snapshot   jsonb       not null,
  reason     text        not null,
  device_id  text,
  created_at timestamptz not null default now()
);

create index if not exists idx_tos_save_backups_user_id
  on public.tos_save_backups (user_id, id desc);

comment on table public.tos_save_backups is
  'Full save snapshots kept for recovery (collision, before_restore, account_switch); newest 10 per user. Written only by tos_create_backup.';

alter table public.tos_save_backups enable row level security;

revoke all on public.tos_save_backups from public, anon, authenticated;
grant select on public.tos_save_backups to authenticated;
revoke all on sequence public.tos_save_backups_id_seq from public, anon, authenticated;

drop policy if exists "tos_save_backups_select_own" on public.tos_save_backups;
create policy "tos_save_backups_select_own"
  on public.tos_save_backups for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Stores a backup for the caller and returns its id. Raises not_authenticated,
-- invalid_reason (not collision / before_restore / account_switch),
-- invalid_snapshot (null or not a JSON object) or too_large (over 4194304
-- bytes, measured as the stored jsonb text, the same measure list reports as
-- bytes). p_device is stored truncated to 200 characters.
--
-- "Newest" means highest id: ids are assigned under the per-user lock, so they
-- follow commit order per user even when created_at (stamped with
-- clock_timestamp() after the lock) would tie.
create or replace function public.tos_create_backup(p_snapshot jsonb, p_reason text, p_device text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id  bigint;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('collision', 'before_restore', 'account_switch') then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' then
    raise exception 'invalid_snapshot' using errcode = '22023';
  end if;
  if octet_length(p_snapshot::text) > 4194304 then
    raise exception 'too_large' using errcode = '54000';
  end if;

  -- Serialise with the user's other backup (and save) writes, so two racing
  -- calls can't both trim against a stale view of the newest 10.
  perform public.tos_lock_save(v_uid);

  insert into public.tos_save_backups (user_id, snapshot, reason, device_id, created_at)
  values (v_uid, p_snapshot, p_reason, left(p_device, 200), clock_timestamp())
  returning id into v_id;

  delete from public.tos_save_backups b
  where b.user_id = v_uid
    and b.id not in (
      select k.id from public.tos_save_backups k
      where k.user_id = v_uid
      order by k.id desc
      limit 10);

  return v_id;
end;
$$;

-- The caller's backups, newest first (bytes = size of the snapshot as text).
create or replace function public.tos_list_backups()
returns table (id bigint, created_at timestamptz, reason text, device_id text, bytes int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  return query
    select b.id, b.created_at, b.reason, b.device_id, octet_length(b.snapshot::text)
    from public.tos_save_backups b
    where b.user_id = v_uid
    order by b.id desc;
end;
$$;

-- The caller's backup snapshot, or null if the id isn't theirs (or is gone).
create or replace function public.tos_get_backup(p_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  return (select b.snapshot from public.tos_save_backups b
          where b.id = p_id and b.user_id = v_uid);
end;
$$;

revoke execute on function public.tos_create_backup(jsonb, text, text) from public, anon;
revoke execute on function public.tos_list_backups() from public, anon;
revoke execute on function public.tos_get_backup(bigint) from public, anon;
grant execute on function public.tos_create_backup(jsonb, text, text) to authenticated;
grant execute on function public.tos_list_backups() to authenticated;
grant execute on function public.tos_get_backup(bigint) to authenticated;

-- ============================================================
-- Section 6: backfill parts for existing saves
-- ============================================================
-- Splits every tos_saves row that has no parts yet into parts at revision 1
-- (device 'backfill') and sets its revision to 1. tos_saves.data and
-- snapshot_hash are left as they are. Users who already have parts are
-- skipped, and a save with nothing to split (no data groups) is left at
-- revision 0, so running it again changes nothing. Internal: not granted.
--
-- The tos_saves update bumps updated_at (existing trigger) and re-runs the
-- projections with the same data; tos.rpc_write keeps the re-split trigger out.
-- Returns the number of saves backfilled.
--
-- Meant to run inside this migration's transaction, where the DDL above holds
-- an exclusive lock on tos_saves. Run by hand it is still safe: a save that
-- gains parts concurrently is skipped (on conflict do nothing).

create or replace function public.tos_backfill_parts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev_flag text := current_setting('tos.rpc_write', true);
  v_count     integer;
begin
  perform set_config('tos.rpc_write', 'on', true);

  with targets as (
    select s.user_id, s.data
    from public.tos_saves s
    where not exists (select 1 from public.tos_save_parts p where p.user_id = s.user_id)
    for update of s
  ),
  inserted as (
    insert into public.tos_save_parts (user_id, part_key, value, deleted, revision, updated_at, device_id)
    select t.user_id, sp.part_key, sp.value, false, 1, now(), 'backfill'
    from targets t
    cross join lateral public.tos_split_save(t.data) sp
    on conflict (user_id, part_key) do nothing
    returning user_id
  ),
  bumped as (
    update public.tos_saves s
    set revision = 1
    where s.user_id in (select distinct i.user_id from inserted i)
    returning 1
  )
  select count(*) into v_count from bumped;

  perform set_config('tos.rpc_write', coalesce(v_prev_flag, ''), true);
  return v_count;
end;
$$;

revoke execute on function public.tos_backfill_parts() from public, anon, authenticated, service_role;

do $$
declare
  v_backfilled integer := public.tos_backfill_parts();
  v_odd        integer;
begin
  -- Saves whose parts don't rebuild everything in their data (a non-object
  -- group, extra keys under data): their first new-client write would drop or
  -- change those fields. A group the rebuild only adds as a default ({} / [])
  -- doesn't count. Reported so the maintainer sees it in the `db push` output.
  select count(*) into v_odd
  from public.tos_saves s
  where exists (select 1 from public.tos_save_parts p where p.user_id = s.user_id)
    and not ((public.tos_assemble_save(s.user_id, s.schema_version) -> 'data') @> (s.data -> 'data'));
  raise notice 'tos_save_parts: backfilled % saves; % saves would lose or change fields on their first new-client write',
    v_backfilled, v_odd;
end;
$$;

-- ============================================================
-- Section 7: close direct calls to the projection functions (existing hole)
-- ============================================================
-- tos_project_save_summary / _inventory / _quests (20260421000000) and the
-- dispatcher are SECURITY DEFINER and were left executable by every API role,
-- so anyone with the anon key could call
--   rpc/tos_project_save_summary(<any user id>, <forged snapshot>)
-- and rewrite that user's projection rows. Only the projection trigger needs
-- them, and it runs as the owner, so revoking client execute changes nothing
-- for saves. Also pin their search_path, as every security definer should.
-- Data is untouched. Any later CREATE OR REPLACE of these four functions must
-- carry `set search_path = ''` itself (projections.test.sql checks it).

alter function public.tos_project_save_summary(uuid, jsonb) set search_path = '';
alter function public.tos_project_inventory(uuid, jsonb) set search_path = '';
alter function public.tos_project_quests(uuid, jsonb) set search_path = '';
alter function public.tos_projection_dispatcher() set search_path = '';

revoke execute on function public.tos_project_save_summary(uuid, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.tos_project_inventory(uuid, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.tos_project_quests(uuid, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.tos_projection_dispatcher() from public, anon, authenticated, service_role;
