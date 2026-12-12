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
revoke execute on function public.tos_split_save(jsonb) from public, anon, authenticated;
revoke execute on function public.tos_assemble_save(uuid, int) from public, anon, authenticated;
