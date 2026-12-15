# Supabase Cloud Save (Magic Link Email)

This project is **local-first** (IndexedDB + localStorage). Supabase is optional and provides **cross-device sync**.

## 1) Create a Supabase project

- Create a project in Supabase.
- Copy:
  - **Project URL**
  - **Publishable key** (Supabase’s public browser key; formerly “anon”)

Add them to an environment-specific config (recommended):

- **Local dev**: copy `_config.supabase.yml.example` → `_config.supabase.yml` (git-ignored)
- **GitHub Pages**: store them as GitHub Actions secrets (see below)

If you really want to, you *can* put them in `_config.yml`, but that commits your instance details to git.

Keys:

- `supabase_url`
- `supabase_publishable_key` (preferred) or `supabase_anon_key` (legacy)

## 2) Enable Magic Link in Supabase

- In Supabase Dashboard → **Authentication → Providers → Email**:
  - Ensure Email provider is enabled
  - Ensure “Magic Link” is enabled (Supabase Email OTP / Magic Link)

Configure **redirect URLs** in Supabase Auth settings to include your site URLs, e.g.:

- Local dev: `http://localhost:4000/character-sheet.html`
- If you browse locally with a baseurl in the path: `http://localhost:4000/tome-of-secrets/character-sheet.html`
- GitHub pages: `https://<user>.github.io/<repo>/character-sheet.html`

Tip: this code uses the **exact current page URL** as `emailRedirectTo`, so you must allowlist the URL you see in your browser’s address bar.

## 3) Create the save table + RLS

Run this SQL in Supabase (SQL Editor):

```sql
create table if not exists public.tos_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace function public.tos_set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists tos_saves_set_updated_at on public.tos_saves;
create trigger tos_saves_set_updated_at
before update on public.tos_saves
for each row execute function public.tos_set_updated_at();

alter table public.tos_saves enable row level security;

drop policy if exists "tos_saves_select_own" on public.tos_saves;
create policy "tos_saves_select_own"
on public.tos_saves
for select
using (auth.uid() = user_id);

drop policy if exists "tos_saves_insert_own" on public.tos_saves;
create policy "tos_saves_insert_own"
on public.tos_saves
for insert
with check (auth.uid() = user_id);

drop policy if exists "tos_saves_update_own" on public.tos_saves;
create policy "tos_saves_update_own"
on public.tos_saves
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
```

> **Phase C (2026-12-15):** the insert and update policies above are historical. `supabase/migrations/20261215184519_tos-saves-phase-c.sql` drops them and revokes `insert, update, delete` on `tos_saves` from `anon` and `authenticated`; clients write through the `tos_apply_change_set` RPC and only read `tos_saves`.

> **CLI baseline:** the block above is also committed as `supabase/migrations/20260407000000_baseline-tos-saves.sql`, so `supabase start` can replay migrations on an empty local database. The remote project already has this table, so mark the baseline as applied before the next `db push`: `supabase migration repair --status applied 20260407000000`.

## 4) Use it

Once configured, you’ll see a **Cloud Save** panel in the sidebar:

- Enter email + **Send magic link**
- **Sync now**
- **Sign out**

Sync stores **one** cloud snapshot per user.

Notes:

- We don’t sync UI-only state like the last active tab; it’s intentionally local to avoid noisy “newer cloud changes” prompts when multiple windows are open.
- Auto-sync may **pull** newer cloud data only when the local device has no unsynced changes (safe fast-forward). In that case the page reloads to apply the update.

## 5) Projections and observability migration

After the initial `tos_saves` table is set up (step 3), run the projections migration to enable observability and downstream features:

```
-- In Supabase SQL Editor, run the contents of:
sql/001-projections-foundation.sql
```

This migration:
- Adds `snapshot_hash`, `schema_version`, `saved_at` columns to `tos_saves`
- Creates `tos_sync_events` table (append-only sync audit log)
- Creates projection tables: `tos_save_summary`, `tos_inventory`, `tos_quests`
- Installs a dispatcher trigger on `tos_saves` that will populate projections on each save

All statements are idempotent (safe to re-run). Projection functions start as no-op stubs; later migrations replace them with real logic.

**New tables:**

| Table | Purpose | Rows per user |
|-------|---------|---------------|
| `tos_sync_events` | Audit log of sync operations | Many (append-only) |
| `tos_save_summary` | Headline stats (name, level, counts) | 1 |
| `tos_inventory` | Equipped + inventory items | N |
| `tos_quests` | Active, completed, discarded quests | N |

All tables have RLS (users can only read their own rows). Projection tables are written by server-side trigger functions, not client inserts.

## 6) Library schema (tos-personal-library)

The separate household book-catalog app, tos-personal-library, shares this Supabase project. Its tables live in a dedicated `library` schema, created by `supabase/migrations/20261103000000_library-schema.sql` (households, household_members, books, copies, plus the `is_member`, `create_household` and `join_household` RPCs). Every ToS player can sign in, so RLS restricts all `library` data to household members, and `anon` has no access. RLS tests live in `supabase/tests/database/library_rls.test.sql` (run with `supabase test db`).

`supabase db push` applies the migration, but two settings are not carried by migrations and must be set by hand on the remote project:

1. **Dashboard → Project Settings → API → Exposed schemas:** add `library` (keep `public` and `graphql_public`). Without this, PostgREST rejects every `library` request.
2. **Dashboard → Authentication → URL Configuration → Redirect URLs:** add the Pages URL `https://<user>.github.io/tos-personal-library/` so magic links from the library app can redirect back to it.

After changing `[api] schemas` in `config.toml`, restart the local stack (`supabase stop` / `supabase start`); `supabase db reset` alone does not reload it and requests fail with PGRST106.

Locally, `supabase/config.toml` already exposes `library` and allows `http://127.0.0.1:5173/tos-personal-library/` as a redirect URL.

## GitHub Pages (GitHub Actions) production setup

This repo builds via `.github/workflows/jekyll.yml`. Configure these **repository secrets**:

- `SUPABASE_URL` = your Supabase project URL (e.g. `https://<ref>.supabase.co`)
- `SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key (`sb_publishable_...`)

Optional (for serving images from a CDN / Supabase Storage public bucket):

- `IMAGES_CDN_BASE` = repository **variable** (not secret), e.g. `https://<ref>.supabase.co/storage/v1/object/public/tome-of-secrets-images`

The workflow writes a temporary `_config.supabase.yml` during the build and runs:

- `bundle exec jekyll build --config _config.yml,_config.supabase.yml`
