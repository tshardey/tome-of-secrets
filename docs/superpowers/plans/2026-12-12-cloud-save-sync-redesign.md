# Cloud Save Sync Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Signed-in saves sync without the player ever choosing between copies. Stage 1 builds the server side: revisioned save parts, revision-checked RPCs, a compatibility trigger for old clients, server-side backups, and the backfill.

**Architecture:**
- The save is stored as parts in `public.tos_save_parts`, one row per state key and one per form field, each stamped with the save revision that last wrote it.
- `tos_apply_change_set` applies a change set only if every part is still at its base revision. It then rebuilds `tos_saves.data`, so the projection trigger and every existing reader keep working, and writes the sync log row itself.
- In Phase A, old clients that still upsert `tos_saves` directly are re-split into parts by a trigger.

**Tech Stack:**
- Postgres 17 (Supabase) with PL/pgSQL migrations in `supabase/migrations/`.
- SQL tests run against a throwaway `postgres:17` container through `docker compose`.
- Client stages: vanilla ES modules and Jest in Docker.

**Spec:** `docs/superpowers/specs/2026-12-12-cloud-save-sync-redesign-design.md` (approved).

**Spec correction:** the spec's "Migration baseline gap" note is wrong. `supabase/migrations/20260408015258_projections-foundation.sql` already creates `snapshot_hash`, `schema_version`, `saved_at`, `tos_sync_events` and the projection trigger. No baseline work is needed.

## Global Constraints

- **Migrations are idempotent:** `IF NOT EXISTS`, `OR REPLACE`, and `DROP ... IF EXISTS` before `CREATE POLICY` or `CREATE TRIGGER`.
- **Every new table has RLS on.** Clients get `SELECT` on their own rows only. There is no client `INSERT`, `UPDATE` or `DELETE` on new tables.
- **Every new function is `security definer`, `set search_path = ''`,** uses fully qualified names, and acts for `auth.uid()` only. It raises `not_authenticated` when `auth.uid()` is null.
- **Grants:** `revoke execute ... from public, anon` and `grant execute ... to authenticated` on every new RPC.
- **ToS owns the `tos_*` objects.** Don't touch the `library` schema.
- **No test signs in to, or writes to, the real Supabase project.** SQL tests run only in the local `testdb` container.
- **The maintainer applies migrations** with `supabase db push`. Agents never run `db push` and never call `apply_migration` against production.
- **Git:**
  - Commit on the feature branch only, never main, and never merge your own PR.
  - No Co-Authored-By trailer on commits, and no "Generated with Claude Code" footer on PRs.
- **Part keys (exact):**
  - `state.<storageKey>` for each key in `data.characterState`
  - `form.<fieldId>` for each key in `data.formData`
  - `monthlyCompletedBooks` for `data.monthlyCompletedBooks`
- **Snapshot shape (exact, unchanged):** `{ version: int|null, updatedAt: iso, data: { formData: {}, characterState: {}, monthlyCompletedBooks: [] } }`. Old clients store this in `tos_saves.data`, and the projection functions read `data->'data'->...` and `data->>'version'`.

## Review Focus

1. **Two writes racing for one user** (two tabs, or two devices at the same moment): the second call, made with the now-stale base revision, must be rejected with nothing applied. Never a silent overwrite. *(Task 3, test `stale_base_after_other_write_is_rejected`)*
2. **Values that look empty but aren't:** a form field set to `""`, a part whose value is JSON `null`, `0`, `false` or `[]`. These must round-trip exactly and are never confused with a deleted part. *(Task 2, test `split_assemble_round_trips_empty_values`)*
3. **An old cached client writing after new-client writes:** it replaces the whole save, as it does today. Only the parts whose values actually changed get a new revision, so a new client polling `tos_get_changes` sees just those. *(Task 5, test `legacy_upsert_bumps_only_changed_parts`)*
4. **A call by someone else, or not signed in:** an anonymous call raises an error. User A's call can never read or write user B's parts or backups. *(Tasks 3, 4 and 6, the `*_other_user_*` and `anon_*` tests)*
5. **An oversized change set** (a runaway client): it is refused with `too_large` before any write. *(Task 3, test `oversized_change_set_is_refused`)*

---

## Stage 1: Phase A migration and RPC tests (this PR)

### File structure
- **Create `supabase/migrations/20261212120000_tos-save-parts.sql`.** This is Stage 1's only migration. Tasks 2–7 each add one clearly headed section to it.
- **Create `supabase/tos-tests/bootstrap.sql`.** It stands in for Supabase's `auth` schema and roles in plain Postgres.
- **Create `supabase/tos-tests/helpers.sql`:** test helpers in a `tests` schema.
- **Create `supabase/tos-tests/*.test.sql`:** one file per task, each run in its own transaction and rolled back.
  - *Deviation from the first draft:* these live in `supabase/tos-tests/`, not `supabase/tests/`, because `supabase test db` runs pg_prove over everything under `supabase/tests/` (the pgTAP library tests live there) and would execute these non-pgTAP files. The runner connects as a **non-superuser** `postgres` (bootstrap runs as `supabase_admin`), like hosted Supabase, so missing grants fail locally too.
- **Create `scripts/test-db.sh`.** It starts Postgres inside the container, applies the bootstrap, the `tos` migrations and the helpers, then runs every test file.
- **Modify `docker-compose.yml`:** add a `testdb` service (profile `tools`).
- **Modify `AGENTS.md`:** one line under Testing on how to run the DB tests.

### Task 1: DB test harness

**Files:**
- Create: `supabase/tos-tests/bootstrap.sql`, `supabase/tos-tests/helpers.sql`, `supabase/tos-tests/harness.test.sql`, `scripts/test-db.sh`
- Modify: `docker-compose.yml`, `AGENTS.md`

**Interfaces:**
- Produces:
  - Run with `docker compose run --rm testdb`. It exits 0 only when every test file passes, and prints `ok <file>` or `FAIL <file>: <message>` for each.
  - `tests.as_user(p_user uuid)` sets role `authenticated`, and sets `request.jwt.claim.sub` so that `auth.uid()` returns `p_user`.
  - `tests.as_anon()` sets role `anon` with no subject.
  - `tests.make_user() returns uuid` inserts into `auth.users`.
  - `tests.legacy_snapshot(p_level text, p_books jsonb) returns jsonb` builds an exact snapshot shape (Global Constraints) with a given form level and books.
- **Test style:** each test is a `do $$ ... $$` block that `raise exception 'FAIL <test_name>: ...'` on failure, using `assert`. The runner wraps each file in `begin; ... rollback;`.

- [ ] **Step 1: Write `supabase/tos-tests/bootstrap.sql`.**
  - Create the roles `anon`, `authenticated` and `service_role` if missing.
  - Create schema `auth` and table `auth.users(id uuid primary key, email text)`.
  - Create `auth.uid()` returning `nullif(current_setting('request.jwt.claim.sub', true), '')::uuid`.
  - Grant usage on schemas `public` and `auth` to `anon` and `authenticated`.
- [ ] **Step 2: Write `scripts/test-db.sh`** (bash, `set -euo pipefail`).
  - Initialise and start a cluster in the container with `pg_ctl`, using `PGDATA` under `/tmp`.
  - Apply `bootstrap.sql`.
  - Apply `supabase/migrations/*.sql` in name order, **excluding files whose name contains `library-`**.
  - Apply `helpers.sql`.
  - Run each `supabase/tos-tests/*.test.sql` inside `begin; ... rollback;` (piped to `psql -v ON_ERROR_STOP=1`; `-1` would commit), and report.
- [ ] **Step 3: Add the `testdb` service** to `docker-compose.yml`: image `postgres:17`, profile `tools`, the repo mounted at `/workspace`, `entrypoint: ["bash", "/workspace/scripts/test-db.sh"]`, and user `postgres`.
- [ ] **Step 4: Write `harness.test.sql`.** It pins the existing behaviour the later tasks rely on:
  - `projection_trigger_runs_on_legacy_upsert`: as user A, insert into `public.tos_saves` with `tests.legacy_snapshot('6', '{}')`. Assert `tos_save_summary.level = '6'` for A.
  - `anon_cannot_read_saves`: after A's insert, `tests.as_anon()`. Assert `select count(*) from public.tos_saves = 0`.
- [ ] **Step 5: Run `docker compose run --rm testdb`.** Expected: `ok harness.test.sql`, exit 0.
- [ ] **Step 6: Add the run command to `AGENTS.md`** §3 Testing, then commit: `test(db): local Postgres harness for tos migrations`.

### Task 2: Parts schema, split and assemble

**Files:**
- Create: `supabase/migrations/20261212120000_tos-save-parts.sql` (section 1), `supabase/tos-tests/parts.test.sql`

**Interfaces:**
- Produces:
  - Table `public.tos_save_parts`:
    - Columns: `user_id uuid not null references auth.users(id) on delete cascade`, `part_key text not null`, `value jsonb`, `deleted boolean not null default false`, `revision bigint not null`, `updated_at timestamptz not null default now()`, `device_id text`.
    - Primary key `(user_id, part_key)`, plus an index on `(user_id, revision)`.
    - RLS select-own only.
  - Column `public.tos_saves.revision bigint not null default 0`.
  - `public.tos_split_save(p_snapshot jsonb) returns table(part_key text, value jsonb)` is pure. It maps a snapshot to parts using the exact keys in Global Constraints. A snapshot missing `data` yields no rows.
  - `public.tos_assemble_save(p_user uuid, p_version int) returns jsonb` builds a snapshot from the user's non-deleted parts:
    - `version = p_version`
    - `updatedAt = now()` as ISO
    - `data` = `{ formData, characterState, monthlyCompletedBooks }`; a missing group becomes `{}`, `{}` or `[]` respectively.
  - Both helpers are `security definer`, with execute revoked from `public`, `anon` and `authenticated`. They are internal.

- [ ] **Step 1: Write the failing tests in `parts.test.sql`:**
  - `split_assemble_round_trips`: for a snapshot with two form fields, three state keys and `monthlyCompletedBooks`, insert the split rows as parts for A at revision 1. Then `tos_assemble_save(A, 20)->'data' = original->'data'` and `->>'version' = '20'`.
  - `split_assemble_round_trips_empty_values`: the same, with form `{ "keeperName": "", "smp": "0" }` and state `{ "books": {}, "series": null, "dustyBlueprints": 0, "completedWings": [] }`. Assert exact jsonb equality, and that `state.series` exists as a row whose value is JSON `null` (not SQL `NULL`, not deleted).
  - `split_uses_exact_part_keys`: assert the set of keys equals `{form.keeperName, form.smp, state.books, state.series, state.dustyBlueprints, state.completedWings, monthlyCompletedBooks}`.
  - `parts_rls_other_user_cannot_read`: parts inserted for A are not visible as B (count 0).
- [ ] **Step 2: Run `docker compose run --rm testdb`.** Expected: `FAIL parts.test.sql` (the relation or function doesn't exist).
- [ ] **Step 3: Write migration section 1:** the table, the column, RLS and policies, `tos_split_save` and `tos_assemble_save`, with the revokes.
- [ ] **Step 4: Run.** Expected: all `ok`.
- [ ] **Step 5: Commit** `feat(db): tos_save_parts with split/assemble`.

### Task 3: `tos_apply_change_set`

**Files:**
- Modify: the migration (section 2)
- Create: `supabase/tos-tests/apply.test.sql`

**Interfaces:**
- Consumes: Task 2's table and helpers.
- Produces: `public.tos_apply_change_set(p_changes jsonb, p_device text, p_client_schema int) returns jsonb`.
  - **Input:** `p_changes` is a JSON array of `{ part_key: text, base_revision: bigint, value: jsonb }` or `{ part_key, base_revision, deleted: true }`. `base_revision = 0` means "I believe this part doesn't exist".
  - **Returns exactly one of:**
    - `{ "status": "applied", "revision": N }`
    - `{ "status": "conflict", "revision": N, "conflicts": [ { "part_key", "revision", "value", "deleted" } ] }`, where `revision` is the save's current revision and each conflict carries the part's current state
    - `{ "status": "schema_blocked", "schema_version": S }` when `p_client_schema < tos_saves.schema_version`
    - `{ "status": "too_large" }` when `octet_length(p_changes::text) > 4194304` or the array holds more than 500 entries
    - `{ "status": "invalid" }` for a malformed entry: not an array, a missing `part_key`, a key not matching `^(state\.|form\.)[^.]+$|^monthlyCompletedBooks$`, or a duplicate `part_key`
  - **Behaviour:**
    1. First, `set_config('tos.rpc_write', 'on', true)` (transaction-local), so Task 5's trigger skips every write this call makes. Then lock the user's `tos_saves` row `for update`, inserting `{revision 0, data '{}'::jsonb, schema_version p_client_schema}` if it's missing.
    2. Compare each entry's `base_revision` with the part's current revision. A missing part counts as revision 0, and a deleted part counts as its stored revision.
    3. On any mismatch, apply nothing.
    4. On success:
       - `new_revision = revision + 1`.
       - Upsert each part with `revision = new_revision`, `deleted` set, `device_id = p_device` and `updated_at = now()`.
       - Set `tos_saves.revision = new_revision`.
       - `schema_version = greatest(schema_version, p_client_schema)`.
       - `data = tos_assemble_save(uid, that schema_version)`.
       - `snapshot_hash = md5(data->'data'::text)` (*a server hash; the old client's djb2 isn't reproduced*).
       - `saved_at = now()`.
    5. Insert one `tos_sync_events` row: `event_type` is `'push'` when applied, `'conflict'` on conflict, or `'blocked'` when schema-blocked; plus `schema_version = p_client_schema`, `snapshot_hash` and `detail` (e.g. `'applied 3 parts at r7 from <device>'`).

- [ ] **Step 1: Write the failing tests in `apply.test.sql`** (as user A unless stated):
  - `first_change_set_creates_save`: apply `[{state.books, 0, {"b1":{...}}}, {form.level, 0, "3"}]` with schema 20. Assert `status = applied`, `revision = 1`, and `tos_saves.data->'data'->'formData'->>'level' = '3'`.
  - `projections_follow_rpc_write`: after the above, assert `tos_save_summary.level = '3'`.
  - `stale_base_after_other_write_is_rejected`:
    - Apply `form.level` base 1 → `"4"` (revision 2).
    - Apply `form.level` base 1 → `"5"`.
    - Assert `status = conflict`, `conflicts[0].value = "4"`, the saved level is still `'4'`, and `revision = 2`.
  - `conflict_applies_nothing_even_for_clean_parts`:
    - Apply `[form.level base 1 → "9", state.books base 1 → {}]` while `form.level` is at revision 2.
    - Assert `status = conflict`, `state.books` is unchanged, and the conflicts list holds only `form.level`.
  - `different_parts_merge`: two change sets touching different parts, each with its own correct base, both apply. The assembled data contains both.
  - `delete_part`: `{form.smp, base, deleted: true}` makes `smp` absent from `formData`, and the row stays with `deleted = true`.
  - `schema_blocked_for_older_client`: with the save at schema 21, a call with 20 returns `schema_blocked` and writes no parts. One `blocked` event is logged.
  - `oversized_change_set_is_refused`: 501 entries returns `too_large`, and the revision is unchanged.
  - `invalid_part_key_is_refused`: `{ "part_key": "evil" }` returns `invalid`.
  - `event_logged_on_apply`: an applied call adds exactly one `tos_sync_events` row with `event_type = 'push'`.
  - `anon_cannot_apply`: `tests.as_anon()` → the call raises.
  - `apply_is_scoped_to_caller`: B's apply never changes A's parts or revision.
- [ ] **Step 2: Run.** Expected: `FAIL apply.test.sql`.
- [ ] **Step 3: Write migration section 2,** with the grants.
- [ ] **Step 4: Run.** Expected: all `ok`.
- [ ] **Step 5: Commit** `feat(db): revision-checked tos_apply_change_set`.

### Task 4: `tos_get_changes`

**Files:**
- Modify: the migration (section 3)
- Create: `supabase/tos-tests/changes.test.sql`

**Interfaces:**
- Produces: `public.tos_get_changes(p_since bigint) returns jsonb`. It returns `{ "revision": N, "schema_version": S, "reset": bool, "parts": [ { "part_key", "value", "deleted", "revision" } ] }`.
  - `parts` holds every part with `revision > p_since`, ordered by `part_key`.
  - `reset = true`, with **all** parts, when `p_since > N`. That means the cloud was reset or replaced, and the client must rebuild from the parts.
  - With no save at all, it returns `{ "revision": 0, "schema_version": null, "reset": false, "parts": [] }`.

- [ ] **Step 1: Write the failing tests:**
  - `changes_since_returns_only_newer_parts`: after r1 (`form.level`, `state.books`) and r2 (`form.level`), `tos_get_changes(1)` returns only `form.level`, with `revision = 2`.
  - `changes_since_current_is_empty`: `tos_get_changes(2)` returns `parts = []`.
  - `changes_include_tombstones`: a deleted part appears with `deleted = true`.
  - `changes_reset_when_client_ahead`: `tos_get_changes(99)` returns `reset = true` with all non-deleted and deleted parts.
  - `changes_other_user_sees_nothing`: B gets revision 0 and empty parts.
  - `anon_cannot_get_changes`: raises.
- [ ] **Step 2: Run.** Expected: `FAIL changes.test.sql`.
- [ ] **Step 3: Write migration section 3,** with the grants.
- [ ] **Step 4: Run.** Expected: all `ok`.
- [ ] **Step 5: Commit** `feat(db): tos_get_changes`.

### Task 5: Compatibility trigger for old clients

**Files:**
- Modify: the migration (section 4)
- Create: `supabase/tos-tests/legacy.test.sql`

**Interfaces:**
- Consumes: `tos_split_save`, and the `tos.rpc_write` GUC from Task 3.
- Produces: trigger `tos_saves_split_legacy_write`, `BEFORE INSERT OR UPDATE ON public.tos_saves FOR EACH ROW`, calling `public.tos_split_legacy_write()`. It **returns immediately when `current_setting('tos.rpc_write', true) = 'on'`**.
  - Otherwise it compares `tos_split_save(NEW.data)` with the user's current parts.
  - **Changed or new keys:** upsert with `revision = coalesce(OLD.revision, 0) + 1`, `deleted = false` and `device_id = 'legacy'`.
  - **Keys present as parts but absent from `NEW.data`:** mark `deleted = true` at the new revision.
  - **When anything changed:** `NEW.revision = coalesce(OLD.revision, 0) + 1`. Otherwise `NEW.revision = coalesce(OLD.revision, 0)`.
  - It must run **before** the existing `tos_saves_project_on_upsert`, and leave `NEW.data` untouched.

- [ ] **Step 1: Write the failing tests:**
  - `legacy_insert_creates_parts`: a direct insert of `tests.legacy_snapshot('6', {"b1":{}})` results in `tos_get_changes(0)` containing `form.level = "6"` and `state.books`, with `revision = 1`.
  - `legacy_upsert_bumps_only_changed_parts`: a direct update changing only the level makes `tos_get_changes(1)` return just `form.level`, with `revision = 2`.
  - `legacy_noop_upsert_keeps_revision`: an update with identical data leaves the revision unchanged and returns `parts = []` since the current revision.
  - `legacy_drop_marks_deleted`: an update whose `formData` lacks `smp` makes `form.smp` come back with `deleted = true`.
  - `rpc_write_not_resplit`: after an RPC apply, the parts carry the RPC's `device_id`, not `'legacy'`, and the revision rose by exactly 1.
  - `legacy_then_rpc_with_old_base_conflicts`:
    - The new client's base is r1.
    - An old client then writes directly, so `form.level` goes to r2.
    - An RPC with `form.level` base 1 returns `conflict`.
- [ ] **Step 2: Run.** Expected: `FAIL legacy.test.sql`.
- [ ] **Step 3: Write migration section 4.** The projection trigger is `AFTER INSERT OR UPDATE`, so this `BEFORE` trigger always runs first. Its order relative to the other `BEFORE` trigger, `tos_saves_set_updated_at`, doesn't matter.
- [ ] **Step 4: Run.** Expected: all `ok`, including Task 1–4 files.
- [ ] **Step 5: Commit** `feat(db): re-split direct tos_saves writes from old clients`.

### Task 6: Server-side backups

**Files:**
- Modify: the migration (section 5)
- Create: `supabase/tos-tests/backups.test.sql`

**Interfaces:**
- Produces:
  - Table `public.tos_save_backups`: `id bigint generated always as identity primary key`, `user_id uuid not null references auth.users(id) on delete cascade`, `snapshot jsonb not null`, `reason text not null`, `device_id text`, `created_at timestamptz not null default now()`. RLS select-own, no client writes.
  - `public.tos_create_backup(p_snapshot jsonb, p_reason text, p_device text) returns bigint`:
    - `p_reason` must be one of `'collision'`, `'before_restore'` or `'account_switch'`; otherwise raise `invalid_reason`.
    - It inserts the backup, then deletes the user's backups beyond the newest 10, and returns the new id.
    - It refuses a snapshot over 4194304 bytes (`too_large`).
  - `public.tos_list_backups() returns table(id bigint, created_at timestamptz, reason text, device_id text, bytes int)` returns the caller's backups, newest first.
  - `public.tos_get_backup(p_id bigint) returns jsonb` returns the caller's snapshot, or null if the id isn't theirs.

- [ ] **Step 1: Write the failing tests:**
  - `backup_round_trip`: create, then get, gives the same snapshot. `list` shows it with `reason = 'collision'`.
  - `backups_capped_at_ten`: after 12 creates, `list` returns 10 and the two oldest are gone.
  - `backup_invalid_reason_raises`.
  - `backup_other_user_cannot_get`: B's `tos_get_backup(A's id)` is null, and B's `list` is empty.
  - `anon_cannot_backup`: raises.
- [ ] **Step 2: Run.** Expected: `FAIL backups.test.sql`.
- [ ] **Step 3: Write migration section 5,** with the grants.
- [ ] **Step 4: Run.** Expected: all `ok`.
- [ ] **Step 5: Commit** `feat(db): server-side save backups (last 10)`.

### Task 7: Backfill, and the PR

**Files:**
- Modify: the migration (section 6)
- Create: `supabase/tos-tests/backfill.test.sql`

**Interfaces:**
- Produces: `public.tos_backfill_parts()`, internal and not granted.
  - For each `tos_saves` row with **no** parts, it inserts `tos_split_save(data)` at revision 1, with `device_id = 'backfill'`, and sets `revision = 1` with `tos.rpc_write = 'on'`, so the trigger doesn't run twice.
  - The migration calls it once at the end. It's idempotent: users who already have parts are skipped.
  - *As built:* a save with nothing to split (no data groups) gets no parts and stays at revision 0, so a re-run changes nothing; revision 0 consistently means "no parts yet". The migration also raises a notice with the number of saves whose parts don't rebuild their data exactly.

- [ ] **Step 1: Write the failing tests:**
  - `backfill_splits_existing_saves`: insert a save while the trigger is disabled (`alter table ... disable trigger tos_saves_split_legacy_write`), re-enable it, and call `tos_backfill_parts()`. Assert the parts exist at revision 1 and `tos_saves.revision = 1`.
  - `backfill_is_idempotent`: a second call changes nothing.
  - `backfill_preserves_data`: `tos_assemble_save(user, version)->'data'` equals the original `data->'data'`.
- [ ] **Step 2: Run.** Expected: `FAIL backfill.test.sql`.
- [ ] **Step 3: Write migration section 6** (the function plus `select public.tos_backfill_parts();`).
- [ ] **Step 4: Run the whole suite twice in a row** (the migration applied twice, to prove idempotency): `docker compose run --rm testdb`, with the runner applying migrations twice when `TESTDB_APPLY_TWICE=1`. Add that flag in this task. Expected: all `ok` both ways.
- [ ] **Step 5: Run `docker compose run --rm dev npm test`.** Expected: green and unchanged, because no client code changed.
- [ ] **Step 6: Commit** `feat(db): backfill save parts`. Push the branch and open a PR. The body must include:
  - the spec link
  - "**Apply:** maintainer runs `supabase db push`. Old clients keep working (the trigger re-splits their writes); nothing visible changes until Stage 3."
  - the test output
  - the rollback note: dropping the trigger restores the old behaviour, and the parts tables are additive

---

## Stage 2: client engine behind a flag (outline; detailed plan written after Stage 1 merges)

- **`assets/js/services/saveParts.js`** (pure):
  - `snapshotToParts(snapshot) → Map<partKey, value>`, mirroring `tos_split_save` exactly. A shared fixture test proves it against the same fixtures as `parts.test.sql`.
  - `partsToSnapshot(parts, version)`.
  - `diffParts(current, base) → partKey[]`, by value equality, so rewrites that didn't change anything aren't changes.
- **`assets/js/services/syncOutbox.js`:** an IndexedDB store keyed by `user_id`, holding the ordered change sets `{ id, parts: {key: {base_revision, value|deleted}} , createdAt }`, plus `baseRevisions` and `knownRevision` per user.
- **`assets/js/services/syncEngine.js`:**
  - `loadLatest()`: `tos_get_changes` before render, with a 3 s timeout.
  - `applyRemote(parts)`, including keeping local `data:` covers.
  - `queueChangeSet(changedKeys)`, debounced ~2 s, never splitting one action.
  - `flush()`: apply, rebase when other parts changed, and handle a collision by backing up the losing run with `tos_create_backup('collision')` and taking the cloud.
  - Page-scoped base revisions for the stale-page guard.
  - `BroadcastChannel('tos-sync')` to tell other tabs to refresh.
  - The `syncLock.js` Web Lock around flushes.
- **Hooks:** `persistence.js`, `state.js` and `formPersistence.js` report written keys, and the engine diffs them.
- **Flag:** `localStorage['tos_sync_v2'] === '1'`, off by default. Old `cloudSync.js` stays the default.
- **Tests:** Jest with a fake Supabase that implements the RPC contract from Stage 1. Port the four repro tests from `stash@{0}` (`investigate/cloud-sync`) to the new engine.

## Stage 3: switch-over (outline)

- **Make v2 the default,** and remove the old engine's prompts (`window.confirm`).
- **Legacy first run,** classified by `tos_cloud_lastSyncedHash` per the spec. That includes "both differ" producing a backup, never a prompt.
- **Pill states** in `cloudAuth.js`: Synced, Saving…, Offline · N waiting, Updated · reloading, Action needed. Every outcome is logged.
- **Cloud sheet › Backups:** list and restore. A restore first backs up the current save with `before_restore`.
- **Account switch** handling, per user id.
- **Library tidy:** `checkCloudBaseline` and the deliberate push become a change set.

## Stage 4: Phase C migration (outline, after one deploy cycle)

- **Drop the `tos_saves` insert and update policies** and the legacy re-split trigger. Old clients then get a clear error, which the pill shows as "Reload to update".
- **DB tests:** a direct client upsert is refused, and the RPC path is unaffected.
