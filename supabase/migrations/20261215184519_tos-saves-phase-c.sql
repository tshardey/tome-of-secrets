-- Cloud save sync redesign, Phase C (Stage 4): close the old clients' direct
-- write path to tos_saves.
-- Spec: docs/superpowers/specs/2026-12-12-cloud-save-sync-redesign-design.md (Phase A/B/C)
-- Plan: docs/superpowers/plans/2026-12-12-cloud-save-sync-redesign.md (Stage 4)
--
-- Since Stage 3 every client writes through tos_apply_change_set (SECURITY
-- DEFINER, so it writes tos_saves as the owner, not through these grants or
-- policies). Only cached pre-Stage-2 pages still upserted tos_saves directly,
-- and 20261212120000_tos-save-parts.sql re-split those writes into parts with
-- the trigger tos_saves_split_legacy_write. This removes that path:
--
--   * the client INSERT and UPDATE policies on tos_saves are dropped;
--   * anon and authenticated lose INSERT, UPDATE and DELETE on tos_saves, so a
--     direct write fails with "permission denied for table tos_saves" (42501)
--     instead of being silently filtered by RLS. TRUNCATE, REFERENCES and
--     TRIGGER (from Supabase's default grants; never reachable through the API)
--     go too. SELECT stays; service_role is untouched;
--   * the re-split trigger and its function are dropped.
--
-- Kept: RLS on tos_saves, tos_saves_select_own (clients still read their own
-- row), tos_saves_set_updated_at, tos_saves_project_on_upsert (projections),
-- and every tos_* RPC. tos_apply_change_set and tos_backfill_parts still set
-- the transaction-local tos.rpc_write flag; nothing reads it any more, so it is
-- left as an inert no-op rather than re-creating both functions.
--
-- Idempotent: safe to apply twice. Rollback SQL is in the Stage 4 PR body.

drop policy if exists "tos_saves_insert_own" on public.tos_saves;
drop policy if exists "tos_saves_update_own" on public.tos_saves;

revoke insert, update, delete, truncate, references, trigger on public.tos_saves from anon, authenticated;

drop trigger if exists tos_saves_split_legacy_write on public.tos_saves;
drop function if exists public.tos_split_legacy_write();

-- Unchanged, restated so this file alone shows the table stays protected.
alter table public.tos_saves enable row level security;

comment on table public.tos_saves is
  'One assembled save per user, rebuilt from tos_save_parts by the tos_* RPCs. Clients read their own row; they cannot write it directly (Phase C, 20261215184519).';
