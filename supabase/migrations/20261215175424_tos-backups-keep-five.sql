-- Keep the newest 5 server-side save backups per user (was 10).
--
-- The cap now lives in one place, public.tos_trim_backups. tos_create_backup
-- calls it after each insert, and this migration calls it once per user to
-- trim the backups that already exist. "Newest" means highest id, as before
-- (ids follow commit order per user; see 20261212120000_tos-save-parts.sql).
--
-- No age-based deletion: the newest 5 are kept however old they are, because
-- after a long quiet spell an old backup is the one you'd need.
--
-- Idempotent: create or replace, and the trim deletes nothing on a second run.

-- Internal: deletes the user's backups beyond the newest 5. The caller holds
-- that user's save lock (tos_lock_save). Security invoker and closed to the
-- API roles: only the owner (tos_create_backup, this migration) runs it.
create or replace function public.tos_trim_backups(p_user uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_keep constant int := 5;
begin
  delete from public.tos_save_backups b
  where b.user_id = p_user
    and b.id not in (
      select k.id from public.tos_save_backups k
      where k.user_id = p_user
      order by k.id desc
      limit v_keep);
end;
$$;

revoke execute on function public.tos_trim_backups(uuid) from public, anon, authenticated, service_role;

-- Stores a backup for the caller and returns its id. Raises not_authenticated,
-- invalid_reason (not collision / before_restore / account_switch),
-- invalid_snapshot (null or not a JSON object) or too_large (over 4194304
-- bytes, measured as the stored jsonb text, the same measure list reports as
-- bytes). p_device is stored truncated to 200 characters. Keeps the newest 5
-- (tos_trim_backups).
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
  -- calls can't both trim against a stale view of the newest backups.
  perform public.tos_lock_save(v_uid);

  insert into public.tos_save_backups (user_id, snapshot, reason, device_id, created_at)
  values (v_uid, p_snapshot, p_reason, left(p_device, 200), clock_timestamp())
  returning id into v_id;

  perform public.tos_trim_backups(v_uid);

  return v_id;
end;
$$;

revoke execute on function public.tos_create_backup(jsonb, text, text) from public, anon;
grant execute on function public.tos_create_backup(jsonb, text, text) to authenticated;

comment on table public.tos_save_backups is
  'Full save snapshots kept for recovery (collision, before_restore, account_switch); newest 5 per user. Written only by tos_create_backup.';

-- One-time trim of the backups that already exist, each user under their save
-- lock (the same lock tos_create_backup takes).
do $$
declare
  v_user uuid;
  v_before bigint;
  v_after bigint;
begin
  select count(*) into v_before from public.tos_save_backups;
  for v_user in select distinct b.user_id from public.tos_save_backups b loop
    perform public.tos_lock_save(v_user);
    perform public.tos_trim_backups(v_user);
  end loop;
  select count(*) into v_after from public.tos_save_backups;
  raise notice 'tos_backups_keep_five: % backups trimmed, % kept', v_before - v_after, v_after;
end;
$$;
