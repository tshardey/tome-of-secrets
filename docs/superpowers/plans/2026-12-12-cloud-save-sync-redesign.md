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

## Stage 1: Phase A migration and RPC tests (merged in #213, applied 2026-12-12)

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

## Stage 2: client engine behind a flag

**Status:** Stage 1 merged (PR #213) and applied to production on 2026-12-12. All 3 saves were split at revision 1, and the parts reassemble to the stored data exactly.

**Goal:** a new sync engine (revisioned change sets, an outbox, a pull before render, collisions to backups), switched on per browser by `localStorage['tos_sync_v2'] = '1'`. With the flag off, nothing changes for players: the old `cloudSync.js` path stays the default until Stage 3.

### Stage 2 decisions (mine, inside the spec)

- **Dirty detection needs no new persistence hooks.** The engine listens for the existing `tos:localStateChanged` event (fired by `setStateKey`, `safeSetJSON` and the form autosave). After 2000 ms of quiet it builds the local snapshot and diffs every part against its expected value. Writes from one player action fire within milliseconds of each other, so the debounce never splits an action. Diffing everything also catches rewrites that changed nothing (they diff equal) and edits that never reached the outbox because the tab closed. This replaces the outline's "hooks report written keys".
- **Expected value** = the part's base value (the cloud value this device last saw), overlaid in order by the values in the outbox's change sets. A part differs from expected → it goes into a new change set.
- **Page-scoped revisions (the stale-page guard):** the engine keeps `pageRevisions`, the part revisions this page loaded with. It updates them only for this page's own accepted pushes, and for pulled parts whose value already matched. A new change set takes `base_revision` from `pageRevisions`, not from the shared record. A part that is still in an earlier, unsent change set gets `after: <that set's id>` instead. When that set is accepted with revision R, every `after` pointing at it is rewritten to `base_revision: R`.
- **Overwritten values are remembered (added after the whole-branch review):** page revisions live only in each page's memory, so a value a pull overwrote could come back through shared storage (a stale tab's autosave, or a write inside the debounce of a page that then closed) and be queued by a fresher page with fresh revisions, silently reverting the newer value. So whenever the engine overwrites a local part (a pull, a collision, the first run), the record keeps the overwritten value with the base revision it was based on: `replaced[partKey]` is a list of `{ revision, value }`, newest last, at most 3 per key (an older stale page may still hold a value from before an earlier pull). When queueing, a current value equal to any entry is sent with that entry's revision as `base_revision`, so it can only clash: a collision with a backup, never an overwrite. A key's list is cleared when our own push for it is accepted, or when it is queued with a value matching no entry. ~~Known, harmless false positive: deliberately setting a part back to exactly a value a pull replaced becomes a collision with a backup.~~ **Amended 2026-12-14:** that "harmless" case was not harmless. In production, a player redid an edit a collision had dropped (the same book linked to the same quest), and each redo collided again with an identical backup. Now a matching value goes up on the current revision when two things hold. First, the queueing page wrote that part itself: its own `tos:localStateChanged` event is kept as an in-memory own-write mark, spent by the queue that reads it. Second, the page is current for the part: it is not waiting to reload, and its page revision equals the base's. A stale page fails the second test. A write left in storage by another tab, or by a page that closed in its debounce, fails the first, because events are per window. What remains is a narrow race. If a stale, mid-edit tab writes the same part after the current page's own write and before that page's queue (within the 2 s debounce), the stale value goes up as the current page's own edit. The form autosave's event names no field, so for `form.*` that race covers any field of a stale whole-form write, not only the field the page edited. State keys that fire no `tos:localStateChanged` (neither in `LARGE_STATE_KEYS` nor in `storage.js`'s allowlist, e.g. `series`, `claimedCountries`, `effectCooldowns`) never get an own-write mark, so a redo of those still collides once, safely (follow-up).
- **Outbox sets are pushed strictly in order,** one at a time, inside `runExclusiveSync` (the existing cross-tab Web Lock). **Every read-modify-write of the sync record happens inside that lock** and re-reads the record first, because other tabs share it.
- **Conflict handling:**
  - A conflicting part whose cloud value equals ours (canonical JSON, with `deleted` counting as a value) is rebased: its `base_revision` becomes the cloud's revision and the set is retried, at most 3 times.
  - Any other conflict is a collision: back up, then take the cloud.
  - Parts the outbox touches are never overwritten by a pull. They are left for the flush, where the revision check turns them into a conflict.
- **Collision:**
  1. Back up `buildLocalSnapshot()` with `tos_create_backup(snapshot, 'collision', deviceId)`.
  2. Only after the backup succeeds, clear the outbox, fetch `tos_get_changes(0)`, and write the whole cloud save locally (keeping local `data:` covers).
  3. If the backup call fails, stop with the outbox intact. Never discard an un-backed-up change.
- **First run behind the flag** (no sync record for this user). This is a simple, safe rule; Stage 3 replaces it with the `lastSyncedHash` classification:
  - **The cloud has no parts:** upload every local part as one change set at base 0.
  - **Otherwise:** if any local part differs from the cloud's, back up the local save (`'collision'`). Then take the cloud for every part it has, and upload the local-only parts.
- **Another account:** if `tos_sync_lastUserId` is set and differs from the signed-in user, the Stage 2 engine doesn't start. Its status is `action-needed`, and nothing is read or written. Stage 3 adds account switching.
- **Refreshing a page whose storage changed under it:**
  - Before the first render: nothing to do.
  - Hidden tab: reload when it next becomes visible.
  - Mid-edit: show the notice, then reload as soon as the player is no longer mid-edit.
  - Otherwise: reload now.
  - "Mid-edit" means a focused text-type `input`, `textarea`, `select` or `[contenteditable]`, or an open sheet (`.sheet[role="dialog"]:not([hidden])`).
- **Pill and hints (minimal, Stage 3 does the real ones):**
  - Engine status `synced` → pill state `signed-in`.
  - `saving` → `syncing`.
  - `offline`, `blocked`, `error` and `action-needed` → `error`, with a hint that names the cause.
  - It never shows `signed-in` while the outbox is non-empty.

### File structure

- **Create:**
  - `assets/js/services/saveSnapshot.js`: building, stripping and writing the whole local save, moved out of `cloudSync.js`.
  - `assets/js/services/saveParts.js`: pure. Snapshot ⇄ parts, diff, cover keeping.
  - `assets/js/services/syncStore.js`: the per-user sync record in IndexedDB, plus the device id and last user id.
  - `assets/js/services/syncEngine.js`: the engine.
  - `assets/js/services/syncBoot.js`: the pre-render gate and the flag.
  - `tests/fixtures/save-parts-cases.json`
  - `tests/helpers/fakeSyncServer.js`
  - `tests/saveSnapshot.test.js`, `tests/saveParts.test.js`, `tests/syncStore.test.js`, `tests/syncEngine.test.js`, `tests/syncEngineLifecycle.test.js`, `tests/syncEngineRepro.test.js`
  - `supabase/tos-tests/split-fixtures.test.sql`
- **Modify:**
  - `assets/js/services/cloudSync.js`: import the moved helpers. No behaviour change.
  - `assets/js/character-sheet/state.js`: `loadState` awaits the gate.
  - `assets/js/auth/cloudAuth.js`: the flag branch.
  - `scripts/test-db.sh`: only if the fixtures path needs exporting.

### Global constraints added for Stage 2

- **Client stack:** vanilla ES modules, no build step, and no new npm runtime dependencies.
- **No `window.confirm` / `alert`** anywhere in the new engine.
- **RPC calls use exactly the Stage 1 signatures:**
  - `rpc('tos_apply_change_set', { p_changes, p_device, p_client_schema: SCHEMA_VERSION })`
  - `rpc('tos_get_changes', { p_since })`
  - `rpc('tos_create_backup', { p_snapshot, p_reason, p_device })`
- **The engine writes local storage only through `writeSnapshotLocally`** (suppressed events, schema write gate respected). It must never trigger its own `tos:localStateChanged` loop.
- **Flag off ⇒ the old engine is byte-for-byte the code path it is today.** Every existing sync test stays green unchanged, apart from import paths.
- **Jest baseline:** 127 suites, 2683 passed, 1 skipped, plus the new tests.

### Stage 2 Review Focus

1. **A part edited on this device while it was offline, which the other device also changed:** the pull before render must not overwrite it. It stays in the outbox, its base stays old, and the flush turns it into a collision with a backup. *(Task 4, `pull_skips_parts_the_outbox_touches`, and Task 5, `offline_edit_to_same_part_becomes_backup_not_overwrite`)*
2. **An edit that never reached the outbox** (the tab closed inside the 2 s debounce) and a newer cloud value for the same part: the next load must queue the local edit before pulling, so the result is a collision and not a silent overwrite. *(Task 5, `start_queues_unsent_local_edits_before_pulling`)*
3. **A response that arrives long after it was sent** (frozen background tab): a `tos_get_changes` result older than the record's `knownRevision`, or a part older than its base, changes nothing. *(Task 4, `stale_pull_result_is_ignored`)*
4. **The backup call fails during a collision:** the outbox is kept, nothing is overwritten, and the status is `error`. *(Task 5, `collision_keeps_outbox_when_backup_fails`)*
5. **A form field id the server's part-key pattern rejects** (contains a `.`): it is left out of change sets with a console warning, rather than making every change set `invalid` forever. *(Task 2, `snapshot_to_parts_flags_unsendable_keys`, and Task 4, `unsendable_part_is_skipped_not_fatal`)*

---

### Task 1: Move the snapshot helpers to `saveSnapshot.js`

**Files:**
- Create: `assets/js/services/saveSnapshot.js`
- Modify: `assets/js/services/cloudSync.js`
- Test: `tests/saveSnapshot.test.js`

**Interfaces:**
- Produces:
  - `canonicalJSON(value) → string`: today's `stableStringify`.
  - `stripInlineImages(stateData) → object`: unchanged.
  - `buildLocalSnapshot({ stripImages = true } = {}) → Promise<Snapshot>`: today's function. `stripImages: false` returns local `data:` covers intact, which the engine needs for merging.
  - `writeSnapshotLocally(snapshot) → Promise<void>`: the body of today's `applySnapshot` after its guards. It covers the form (retired fields stripped), the monthly books, migrating from `snapshot.version`, `healTidyStatus`, `saveSchemaVersion`, `purgeRetiredStateKeys`, and `setStateKey(…, true)` plus the `characterState` clone. It throws `newer_schema` under the same gate.
- `cloudSync.js` re-exports `buildLocalSnapshot` (existing importers keep working), and `applySnapshot` becomes the guard plus `writeSnapshotLocally`.

- [ ] **Step 1:** Write `tests/saveSnapshot.test.js`:
  - `canonical_json_sorts_keys_recursively`: `canonicalJSON({b:1,a:{d:1,c:2}}) === '{"a":{"c":2,"d":1},"b":1}'`.
  - `build_without_strip_keeps_data_covers`: a book with `cover: 'data:image/png;base64,xx'` gives `null` by default and the data URI with `{ stripImages: false }`.
  - `write_snapshot_locally_suppresses_events`: no `tos:localStateChanged` fires, and `characterState` matches the written state.
- [ ] **Step 2:** Run `docker compose run --rm dev npm test -- saveSnapshot`. Expected: FAIL (module not found).
- [ ] **Step 3:** Move the code. Don't change behaviour.
- [ ] **Step 4:** Run `docker compose run --rm dev npm test`. Expected: the new tests pass, and every existing suite, including `cloudSync*`, is unchanged.
- [ ] **Step 5:** Commit: `refactor(sync): move snapshot helpers to saveSnapshot.js`.

### Task 2: Pure parts module and the shared fixtures

**Files:**
- Create: `assets/js/services/saveParts.js`
- Create: `tests/fixtures/save-parts-cases.json`
- Create: `supabase/tos-tests/split-fixtures.test.sql`
- Test: `tests/saveParts.test.js`

**Interfaces:**
- Produces:
  - `PART_KEY_RE = /^(state\.|form\.)[^.]+$|^monthlyCompletedBooks$/`: the server's pattern, copied exactly.
  - `snapshotToParts(snapshot) → Map<string, any>`: mirrors `tos_split_save`. It gives `form.<k>` and `state.<k>` for each key when the group is an object, and `monthlyCompletedBooks` only when `data` has that key.
  - `partsToSnapshot(parts: Map, version: number|null) → Snapshot`: missing groups become `{}`, `{}` and `[]`.
  - `partsEqual(a, b) → boolean`: by `canonicalJSON`. `undefined` is only equal to `undefined`.
  - `diffParts(current: Map, expected: Map) → { changed: string[], deleted: string[] }`: both sorted. A key in `expected` but not in `current` is deleted.
  - `isSendablePartKey(key) → boolean`
  - `keepLocalCovers(partKey, incoming, local) → any`:
    - For `state.books`: per book id, a `null` incoming `cover` with a local `data:` cover keeps the local cover.
    - For `state.activeAssignments`, `state.completedQuests` and `state.discardedQuests`: per quest `id`, the same for `coverUrl`.
    - Anything else comes back as `incoming`.
- **Fixtures:** `[{ "name", "snapshot", "parts": { "<partKey>": <value> } }]`. Cover at least:
  - empty-looking values: `""`, `0`, `false`, `[]`, `{}` and JSON `null`
  - a missing `monthlyCompletedBooks` (no part)
  - `formData` that isn't an object (no form parts)
  - nested objects whose key order differs from the expected parts

- [ ] **Step 1:** Write `tests/saveParts.test.js`:
  - `snapshot_to_parts_matches_fixtures`: for each fixture case, `Object.fromEntries(snapshotToParts(c.snapshot))` deep-equals `c.parts`.
  - `parts_round_trip`: `snapshotToParts(partsToSnapshot(snapshotToParts(s), 20))` deep-equals `snapshotToParts(s)` for every fixture.
  - `diff_ignores_key_order_and_rewrites`: same values with reordered keys give `{changed:[], deleted:[]}`.
  - `diff_reports_deleted_parts`
  - `snapshot_to_parts_flags_unsendable_keys`: `isSendablePartKey('form.a.b') === false`.
  - `keep_local_covers_by_book_and_quest_id`: kept on an id match. On an id mismatch, or a non-`data:` local cover, the incoming value wins.
- [ ] **Step 2:** Write `supabase/tos-tests/split-fixtures.test.sql`. It loads the same JSON file with psql, `\set cases \`cat <root>/tests/fixtures/save-parts-cases.json\``. Export the root from `test-db.sh` if needed; the testdb container mounts the repo at `/workspace`. For each case, assert that `jsonb_object_agg` over `public.tos_split_save(case->'snapshot')` equals `case->'parts'`. Fail with `FAIL split_fixtures: <name>`.
- [ ] **Step 3:** Run both suites (`npm test -- saveParts`, and `docker compose run --rm testdb`). Expected: FAIL.
- [ ] **Step 4:** Implement `saveParts.js`.
- [ ] **Step 5:** Run both. Expected: PASS, and every testdb file `ok`.
- [ ] **Step 6:** Commit: `feat(sync): pure save-parts module with fixtures shared with the SQL split`.

### Task 3: Sync record store and the fake server

**Files:**
- Create: `assets/js/services/syncStore.js`
- Create: `tests/helpers/fakeSyncServer.js`
- Test: `tests/syncStore.test.js`

**Interfaces:**
- Produces, from `syncStore.js`:
  - `SyncRecord = { userId, knownRevision: number, schemaVersion: number|null, base: { [partKey]: { revision: number, value: any, deleted?: true } }, outbox: ChangeSet[], replaced?: { [partKey]: Array<{ revision: number, value: any }> } }` (`replaced` is optional; absent means `{}`; see "Overwritten values are remembered" in the Stage 2 decisions)
  - `ChangeSet = { id: string, createdAt: string, parts: { [partKey]: { base_revision?: number, after?: string, value?: any, deleted?: true } } }`
  - `loadSyncRecord(userId) → Promise<SyncRecord>`: an empty record when none exists, with `knownRevision: 0, schemaVersion: null, base: {}, outbox: []` and an extra `isNew: true`.
  - `saveSyncRecord(record) → Promise<void>`: `isNew` is not stored.
  - `getDeviceId() → string`: `localStorage['tos_sync_deviceId']`, created once with `crypto.randomUUID()`, with a time-plus-random fallback.
  - `getLastSyncedUserId() → string|null` and `setLastSyncedUserId(id)`: stored in `localStorage['tos_sync_lastUserId']`.
  - `__setSyncStoreBackendForTests(backend|null)`
  - **Storage:** IndexedDB database `tomeOfSecretsSync` v1, store `users` with keyPath `userId`. It is separate from `tomeOfSecrets`, so that database's version is untouched. When `indexedDB` is undefined (jsdom), it falls back to an in-memory map.
- Produces, from `fakeSyncServer.js`: `createFakeSyncServer({ userId = 'u1', schemaVersion = 20 })` returns `{ client, server }`.
  - `client` provides:
    - `auth.getSession()`
    - `rpc(name, args)`, returning `{ data, error }` for the three RPCs above
    - `from('tos_sync_events').insert()`, which is a no-op
  - Semantics are copied from `20261212120000_tos-save-parts.sql`:
    - Validation errors give `invalid`.
    - Over 4194304 bytes or 500 entries gives `too_large`.
    - `schema_blocked` when `p_client_schema < schemaVersion`.
    - Conflicts are sorted by part key, as `{part_key, revision, value, deleted}`.
    - `applied` bumps the revision by 1.
    - `tos_get_changes` returns `reset` when `p_since > revision`.
    - Backups keep the newest 10.
  - `server` provides:
    - `revision`
    - `parts` (a Map)
    - `backups`
    - `calls`
    - `otherDevice(changes)`, which applies as another device and ignores the base check
    - `setOffline(bool)`: RPCs reject with `TypeError('Failed to fetch')`
    - `hold(name)`, which returns `release()` and makes the next call of that RPC wait until released

- [ ] **Step 1:** Write `tests/syncStore.test.js`:
  - `new_user_record_is_empty_and_flagged_new`
  - `records_are_per_user`: saving u1 doesn't change u2.
  - `device_id_is_stable`
  - `fake_server_rejects_stale_base`: an apply with `base_revision` 0 after `otherDevice` returns `conflict` with the current value.
  - `fake_server_too_large`: 501 entries.
- [ ] **Step 2:** Run `npm test -- syncStore`. Expected: FAIL.
- [ ] **Step 3:** Implement both.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(sync): per-user sync record store and a fake server for the Stage 1 RPCs`.

### Task 4: Engine core (queue, flush, pull, collision)

**Files:**
- Create: `assets/js/services/syncEngine.js`
- Test: `tests/syncEngine.test.js`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces: `createSyncEngine({ supabase, userId, reload = () => location.reload(), debounceMs = 2000, pollMs = 180000 })` returns an engine with:
  - `queueLocalChanges() → Promise<ChangeSet|null>`: diffs current against expected. It skips unsendable keys with `console.warn`, and appends one change set when anything differs.
  - `pull() → Promise<{ status: 'ok'|'offline'|'blocked', changedLocal: boolean }>`
  - `flush() → Promise<{ status: 'idle'|'applied'|'offline'|'collision'|'blocked'|'error' }>`
  - `syncNow() → Promise<…>`: queue, then pull, then flush.
  - `getStatus() → { state: 'synced'|'saving'|'offline'|'blocked'|'error'|'action-needed', waiting: number }`
- Events on `window`:
  - `tos:syncStatus`, whose `detail` is `getStatus()`, fired on every change.
  - `tos:syncNotice`, with `detail { kind: 'collision', backupId }` or `{ kind: 'remote-update-pending' }`.
- **Pull rules:**
  - A result whose `revision` < `record.knownRevision` is ignored.
  - `schema_version > SCHEMA_VERSION` gives `blocked`, with nothing written.
  - `reset` clears `record.base` first.
  - A part is skipped if the outbox touches it, or if its revision ≤ its base revision.
  - The incoming parts are merged over `snapshotToParts(buildLocalSnapshot({stripImages:false}))` with `keepLocalCovers`. The merge is written with `writeSnapshotLocally(partsToSnapshot(merged, res.schema_version))` only when some incoming value differs from local.
  - Then `base` and `knownRevision` are updated.
  - `changedLocal` reports whether anything was written.
- **Flush rules:**
  - An `applied` revision that isn't `knownRevision + 1` triggers a pull afterwards.
  - A `TypeError` or network failure gives `offline`, with the outbox kept.
  - `too_large` and `invalid` give `error`, with the outbox kept and a `console.error` naming the status.

- [ ] **Step 1:** Write `tests/syncEngine.test.js`. Each test uses the fake server and seeds local storage through the existing test helpers. Assert on `server.calls`, `server.parts`, the record, and storage.
  - `rewrite_without_change_queues_nothing`: `saveState` with an unchanged form gives `queueLocalChanges() === null`.
  - `changed_part_goes_up_with_page_revision`: after a pull at r1, editing `form.level` makes the apply carry `[{part_key:'form.level', base_revision:1, value:'5'}]`. The record's base becomes r2.
  - `second_set_chains_after_first`: two queued sets touch the same part. The second has `after`. After the first is applied at R, the second is sent with `base_revision: R`.
  - `stale_page_cannot_overwrite_newer_part`: another tab updates the record's base for `state.books` to r3 while the page loaded at r1. The page's change to `state.books` is sent with base 1, gets a conflict, and becomes a collision. A backup exists, and local `state.books` equals the cloud's.
  - `equal_value_conflict_rebases`: the cloud changed the part to the same value we have. The retry is applied, and there's no backup.
  - `pull_skips_parts_the_outbox_touches`: `form.xp-current` is queued while offline, and the cloud also changes it. After the pull, local and base keep our value and the old revision.
  - `stale_pull_result_is_ignored`: a held `tos_get_changes` resolves after a newer pull. Storage and the record are unchanged by the late result.
  - `pull_keeps_local_data_covers`
  - `newer_cloud_schema_blocks_without_writing`
  - `offline_keeps_outbox_and_reports_waiting`: the status is `{state:'offline', waiting:1}`.
  - `unsendable_part_is_skipped_not_fatal`
  - `collision_backs_up_whole_run_then_takes_cloud`: two queued sets, and the first collides. There is one backup whose snapshot contains both sets' values. The outbox is empty, and local equals the cloud.
- [ ] **Step 2:** Run `npm test -- syncEngine.test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Each public operation runs inside `runExclusiveSync`, re-reads the record, and saves it before releasing.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(sync): change-set engine with revision checks, rebase and collision backups`.

### Task 5: Lifecycle (start, boot gate, triggers, refresh, tabs)

**Files:**
- Create: `assets/js/services/syncBoot.js`
- Modify: `assets/js/services/syncEngine.js`
- Modify: `assets/js/character-sheet/state.js`: the first line of `loadState` is `await waitForInitialPull();`.
- Test: `tests/syncEngineLifecycle.test.js`

**Interfaces:**
- Produces, from `syncBoot.js`:
  - `isSyncV2Enabled() → boolean`: `localStorage['tos_sync_v2'] === '1'`, wrapped in try/catch.
  - `beginInitialPullGate(timeoutMs = 3000) → { settle(): void }`: installs a gate that resolves on `settle()` or on the timeout, whichever comes first.
  - `waitForInitialPull() → Promise<void>`: the gate, or resolved immediately when none is installed.
- Produces, on the engine:
  - `start() → Promise<'ready'|'offline'|'blocked'|'action-needed'>`:
    1. Check the account (the `tos_sync_lastUserId` rule).
    2. If the record is new, take the first-run path.
    3. Otherwise run `queueLocalChanges`, then `pull`, then `flush`.
    4. Capture `pageRevisions` from the record.
    5. Install the triggers.
  - `stop()`: removes every listener, timer and channel.
- **Triggers:**
  - `tos:localStateChanged`: debounce `debounceMs`, then queue and flush.
  - `visibilitychange`: when hidden, queue immediately; when visible, run `syncNow`, and apply any pending reload.
  - `pagehide`: queue immediately.
  - `online`: flush.
  - every `pollMs`: `syncNow`.
  - After an applied push, broadcast `{type:'changed', userId, tabId}` on `BroadcastChannel('tos-sync')`, if it exists. Do the same after a pull or collision that changed local storage.
  - Receiving a message for the same user from another tab → the refresh rule.
- **Refresh rule:** see "Stage 2 decisions". `reload` is injected. The pending reload fires on `focusout` or `click`, once the player is no longer mid-edit.

- [ ] **Step 1:** Write `tests/syncEngineLifecycle.test.js`, using Jest fake timers:
  - `gate_resolves_on_timeout_when_cloud_never_answers`: `waitForInitialPull()` resolves by 3000 ms with no `settle()`.
  - `loadState_waits_for_gate`
  - `start_queues_unsent_local_edits_before_pulling`: the base for `form.level` is r1 with value `'4'`, local is `'5'` and not in the outbox, and the cloud has `'6'` at r2. `start()` ends in a collision with a backup holding `'5'`, and local is `'6'`. **Never local `'6'` with no backup.**
  - `offline_edit_to_same_part_becomes_backup_not_overwrite`
  - `collision_keeps_outbox_when_backup_fails`: `tos_create_backup` errors. The outbox and local are unchanged, and the status is `error`.
  - `first_run_with_empty_cloud_uploads_everything`
  - `first_run_with_cloud_backs_up_differing_local_then_takes_cloud`
  - `other_account_does_not_start`: the status is `action-needed`, and there are no RPC calls.
  - `debounce_groups_writes_of_one_action`: three `tos:localStateChanged` events 100 ms apart give one change set.
  - `remote_change_reloads_unless_mid_edit`:
    - With a focused `textarea`, `reload` isn't called and a `remote-update-pending` notice fires.
    - After a blur, `reload` is called once.
  - `hidden_tab_reloads_when_visible`
  - `broadcast_from_other_tab_triggers_refresh`: mock `BroadcastChannel`.
- [ ] **Step 2:** Run `npm test -- syncEngineLifecycle`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the whole suite. Expected: the new tests pass, and the baseline is unchanged. `loadState` with no gate installed must not slow existing tests.
- [ ] **Step 5:** Commit: `feat(sync): engine lifecycle, pre-render pull gate, tab coordination`.

### Task 6: The flag in `cloudAuth.js`, and the repro tests ported

**Files:**
- Modify: `assets/js/auth/cloudAuth.js`
- Test: `tests/syncEngineRepro.test.js`
- Test: extend `tests/cloudAuth.test.js`

**Interfaces:**
- Consumes: `isSyncV2Enabled`, `beginInitialPullGate` and `createSyncEngine`.
- **Wiring:**
  - Call `beginInitialPullGate()` as the first statement of `initializeCloudAuth`, before any `await`, when the flag is on. `main.js` starts `initializeCharacterSheet` right after, so the gate must already exist.
  - `settle()` it in every path: not configured, no client, signed out, `start()` finished, or an error (use `try/finally`).
  - In `refreshUI`, when signed in and the flag is on: create and `start()` the engine instead of `startAutoSync()`. `stopAutoSync` also stops the engine.
  - **Sync now** runs `engine.syncNow()`.
  - Map `tos:syncStatus` to the pill and hints as in "Stage 2 decisions". Map `tos:syncNotice` of kind `collision` to the hint: "This device's changes clashed with your other device's; they're saved as a cloud backup."
  - With the flag off, every line of today's path runs unchanged.

- [ ] **Step 1:** Port the repro tests from the stash. Read them with `git show 'stash@{0}^3:tests/cloudSyncStaleDevice.repro.test.js'` and `git stash show -p stash@{0}` (the `cloudAuth.test.js` hunk). Rewrite each one against the v2 engine and the fake server:
  - `stale_phone_shows_newer_save_before_render`: the 2026-12-11 scenario. The cloud is at r2 with a completed book, and local is at r1. After `initializeCloudAuth` and `loadState`, `characterState` has the book, with no confirm and no reload.
  - `background_pull_refreshes_the_page`: replaces "Sync now still refreshes the stale page".
  - `stale_form_fields_are_not_pushed_over_newer_cloud`
  - `pill_never_says_synced_with_waiting_changes`: replaces the false-"Synced" repro.
- [ ] **Step 2:** Add these to `tests/cloudAuth.test.js`:
  - `flag_off_uses_old_engine`: `syncAuto` is called and `createSyncEngine` isn't.
  - `flag_on_settles_gate_when_signed_out`
- [ ] **Step 3:** Run them. Expected: FAIL.
- [ ] **Step 4:** Implement the wiring.
- [ ] **Step 5:** Run the full Jest suite, plus `docker compose run --rm dev npm run test:e2e`. Expected: all green, and the e2e count unchanged with the flag off.
- [ ] **Step 6:** Commit: `feat(sync): opt-in v2 engine behind tos_sync_v2, repro scenarios ported`.
- [ ] **Step 7:** Final whole-branch review, then open the PR. The body says:
  - how to turn the flag on (`localStorage.setItem('tos_sync_v2','1')` in the console, then reload)
  - that it is off for everyone else
  - what Stage 3 will change: the legacy first-run classification, the real pill, Backups UI, account switching, the library tidy, and removing `window.confirm`

**Manual check for the maintainer after merge (not automated):** turn the flag on for the PC and phone browsers only.
- Complete a quest on the PC, then open the phone: the quest shows before you touch anything.
- Edit the same field on both while the phone is offline, then reconnect the phone: you get one notice, and a backup row appears in `tos_save_backups`.

## Stage 3: switch-over (outline)

- **Make v2 the default,** and remove the old engine's prompts (`window.confirm`).
- **Legacy first run,** classified by `tos_cloud_lastSyncedHash` per the spec, replacing Stage 2's simple first-run rule. That includes "both differ" producing a backup, never a prompt.
- **Pill states** in `cloudAuth.js`: Synced, Saving…, Offline · N waiting, Updated · reloading, Action needed. Every outcome is logged.
- **Cloud sheet › Backups:** list and restore. A restore first backs up the current save with `before_restore`.
- **Account switch** handling, per user id.
- **Library tidy:** `checkCloudBaseline` and the deliberate push become a change set.

## Stage 4: Phase C migration (outline, after one deploy cycle)

- **Drop the `tos_saves` insert and update policies** and the legacy re-split trigger. Old clients then get a clear error, which the pill shows as "Reload to update".
- **DB tests:** a direct client upsert is refused, and the RPC path is unaffected.
