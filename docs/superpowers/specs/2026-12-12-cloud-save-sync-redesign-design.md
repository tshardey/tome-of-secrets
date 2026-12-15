# Cloud save: sync without refereeing

**Status:** design, for review
**Date:** 2026-12-12
**Related:** #200 (the Cloud pill), the 2026-12-11 sync investigation (below)

## Why

The maintainer plays on a PC and checks progress on a phone. On 2026-12-11 the phone showed yesterday afternoon's save. "Sync now" said "Synced", and reloading didn't help. What actually happened, from `tos_sync_events` and the save:

- The PC finished a book at 23:57:08 and uploaded it at 23:57:12. The cloud held it all night.
- The phone had last downloaded the save at 13:47 the day before. At 14:39 its sync compared its own copy with a *stale* copy of the cloud save, and logged "Already in sync". After that it logged nothing. The most likely explanation is a sync frozen mid-check when the phone tab was backgrounded, finishing a day later, but that isn't proven.
- Its later attempts (the "Sync now" press, the reload) left no trace. A **blocked** result isn't logged, and since #200 it shows "Synced" anyway.
- A day later, "Sync now" asked "keep or override" with an OK/Cancel dialog. Cancel overwrites the cloud with the stale phone copy.

The code review behind that investigation found more of the same kind of problem:

- An automatic sync can pull a newer save into storage without refreshing the page. The page then keeps showing, and later re-saves, the old values (the form, the header stats).
- A stale device can push its old form fields over newer cloud data without asking.
- Every upload is last-writer-wins. Nothing on the server checks what an upload was based on.
- A dismissed or suppressed dialog chooses the destructive option.
- Sync log entries are written by the client after the fact, so they can be lost.

**Root problem:** Tome of Secrets is local-first with whole-save reconciliation. Each device plays from its own full copy, and every so often a sync compares the whole thing with the cloud and guesses who wins. Neither side records which version a copy was based on. So the code can't tell "this device is just behind" from "both devices changed", and it hands that guess to the player.

The maintainer's other apps don't have this problem. tos-personal-library writes each change to its row, with an `updated_at` guard. kinetic-campaigns loads from and saves to Supabase, with local storage as a fallback. Both make the server the source of truth, and both refuse writes based on old data.

## Goal

A signed-in player never has to think about which copy wins:

- Opening the sheet on any device shows the latest save.
- Changes made on one device show up on the other without a decision.
- A device that is behind can never overwrite newer data.
- Play keeps working offline and catches up when the connection returns.

## Decisions the maintainer made

1. **Option 1: the cloud is in charge when signed in.** It is revision-checked: every save has a revision number, and an upload applies only if the cloud is still at the revision the upload was based on.
2. **Option 2: the save is split into parts, each with its own revision.** Changes to different parts merge automatically. Only edits to the same part on two devices can collide.
3. **No full rewrite into normalized tables** like the library app. It's overkill for one player.
4. **Signed-in play still works offline,** and catches up later.
5. **Fold in the bug fixes from the investigation** where they make sense (listed under "Also fixed").

## Non-goals

- Live push updates through Supabase Realtime. Checking on open, on focus and on a timer is enough. (A builder may add Realtime later; nothing here should prevent it.)
- Sharing one save between accounts. The partner's account stays separate.
- Changing how a signed-out player saves. Local-only play is untouched.
- Changing the game-state shapes inside each part.

## Anti-goals (a failure even if it "works")

- Any path where the player picks between copies with OK/Cancel, or where dismissing something destroys data.
- A device silently showing old data while the pill says "Synced".
- Losing a change the player made, even one that loses a collision. It must stay recoverable.
- Breaking the projections (`tos_save_summary`, `tos_inventory`, `tos_quests`), which are built from `tos_saves.data`.

## Design

### Parts

**A part is one storage key**, one of the keys `buildLocalSnapshot` collects (`CHARACTER_STATE_KEYS`), plus `monthlyCompletedBooks`, **except the character form**.
- *My call:* one part per key. It's the finest grain the code already writes at (`setStateKey`, `setSaveJSON`), and it merges the most.
- *My call:* the character form (`characterSheet`) is split into **one part per form field** (`form.level`, `form.xp-current`, `form.keeperName`, …). The form is one blob that almost every action rewrites, so as a single part it would collide on nearly any two-device edit. The server rebuilds the `formData` object from these parts.
- *My call:* a part counts as changed only when its value **differs from its base value**. `saveState()`, `loadState()` and the form debounce rewrite keys that didn't change, and those rewrites must not be uploaded or counted as edits. (Today they make a freshly loaded phone look as if it has "local changes".)
- UI-only keys stay out of sync, as today (`activeCharacterTab`, and the collapsed-panel and archive view preferences that aren't in the snapshot).
- Inline images are still stripped from covers before upload (`stripInlineImages`).

**One player action changes several parts together.** Completing a quest, for example, moves it between quest lists, changes the book, adds XP to the form, and changes the blueprints. Those parts form a **change set**, and a change set goes up as one unit: all of it applies or none of it does. This keeps the game consistent across parts. A device never ends up with the quest marked complete and the XP missing.
- *My call:* a change set is every part written by one save of the page (one `saveState`, one adapter mutation and its persist), collected over a short debounce (~2 s).
- **The builder decides** how to group them exactly. The invariant is that writes made by one player action are never split.

### Server (Supabase, one migration set)

- **New table `tos_save_parts`:** `user_id`, `part_key`, `value jsonb`, `revision bigint`, `updated_at`, `device_id`, with primary key `(user_id, part_key)`.
  - RLS: a user may only select their own rows. Clients cannot insert, update or delete directly; all writes go through the RPC below.
- **`tos_saves` gains `revision bigint`,** the save's overall revision. `tos_saves.data` stays and **is rebuilt by the server** from the parts on every applied change. The projection trigger, and anything else that reads `data`, keep working unchanged.
- **RPC `tos_apply_change_set(p_changes jsonb, p_device text, p_client_schema int)`:**
  - The input is a list of `{ part_key, base_revision, value }`.
  - It runs as one transaction. If any part's current revision ≠ its `base_revision`, **nothing is applied**, and it returns the conflicting parts with their current values and revisions.
  - Otherwise it bumps `tos_saves.revision`, stamps each written part with that new revision, rebuilds `tos_saves.data` (and `snapshot_hash` and `schema_version`), and returns the new revision.
  - It refuses a client whose `p_client_schema` is older than the save's schema version (the "newer build" gate, enforced on the server).
  - **It writes the `tos_sync_events` row itself,** so the log can't be lost by a client reload.
- **RPC `tos_get_changes(p_since_revision bigint)`** returns every part with `revision > p_since_revision`, plus the save's current revision and schema version. A device that is current gets an empty list, which is cheap.
- **Backfill:** split every existing `tos_saves.data` into parts at revision 1.

**Rollout must not break a phone still running cached old JavaScript.**
1. **Phase A (migration):** add the table, the column, the RPCs and the backfill. Add a trigger so a *direct* `tos_saves` write from an old client re-splits into parts and bumps the revision. Old and new clients then interoperate.
2. **Phase B:** deploy the new client.
3. **Phase C (a later migration, after a deploy cycle):** drop the old clients' direct-write path. Remove the `tos_saves` insert and update policies, and with them the re-split trigger. An old cached client then gets a clear error, which the pill shows as "Reload to update", never a silent overwrite. *(Done 2026-12-15 in `20261215184519_tos-saves-phase-c.sql`: clients also lose the `insert, update, delete` grants, so a direct write fails with a permission error.)*

### Client

**Local state.** Storage is unchanged (localStorage plus IndexedDB). It gains three things:
- each part's **base revision**: the cloud revision this device's copy of that part came from
- the save's **known revision**
- a durable **outbox** of change sets not yet accepted by the cloud, stored in IndexedDB so it survives reloads and offline periods

**On page load (signed in):**
1. Before the sheet renders, call `tos_get_changes(known revision)` with a short timeout (*my call:* about 3 s).
2. For each incoming part:
   - If the outbox doesn't touch it, write it locally and update its base revision.
   - If the outbox does touch it, it's a collision (see Collisions).
3. Then render. This is what makes "open the phone, see the latest" true, with no reload needed, because it happens before anything is drawn.
4. If the call times out or the device is offline, render the local copy and show "Offline". The fetch is retried in the background, and its result is applied as described next.

**While the page is open,** a check runs on focus or visibility change, on a timer (keep the 3-minute fallback), and after every push.
- If remote changes arrive, apply them to storage, then **refresh the page**: reload, or re-hydrate state and re-render if the builder prefers.
- *My call:* reload immediately unless the player is mid-edit (a focused text input or an open sheet). In that case show a quiet "Updated on another device · Reload" notice, and reload when the edit ends (blur, or the sheet closes).
- **Stale-page guard** (*my call*): each page remembers the base revisions it **loaded with**, not the ones in storage. Anything a stale page saves goes up as a change set based on those older revisions.
  - Where it touches only parts nobody else changed, it applies normally. Typing in progress is never refused or dropped.
  - Where it touches a part that changed remotely, the revision check rejects it. It becomes a collision, so it ends up a backup at worst.
  - An old form re-saved from memory can never overwrite newer parts.
- **Keep this device's inline covers** (*my call*): when an incoming `books` or quest part has a `null` cover (stripped for upload) where the local copy has a `data:` cover for the same book or quest id, keep the local cover. Otherwise a cover photo uploaded on one device would vanish there the next time the other device edits any book.

**Saving.**
- Each change set goes into the outbox, then is pushed with `tos_apply_change_set`.
- **Accepted:** update the base revisions and clear it from the outbox.
- **Rejected for conflict:** fetch the changes, rebase the change set, and retry:
  - If only *other* parts changed remotely, apply those, and the change set's own parts still match their bases, so retry with the new revisions.
  - If one of its own parts changed remotely, it's a real collision.
- **Offline:** change sets wait in the outbox, and the pill says "Offline · N changes waiting". Pushes are in order when back online.

**Collisions** (the same part changed on two devices before either synced). This should be rare for one player.
Two offline sessions on two devices will almost always collide, because both change XP and the quest lists. Ordinary back-and-forth play never does.

- **Rule (the maintainer chose "cloud wins"):** whichever device synced first keeps its changes.
- **What becomes the backup:** on the losing device, the first colliding change set **and every later change set in its outbox**. Change sets hold whole part values, so the later ones already contain the earlier ones' effects.
  - That run is saved as **one backup**: a full copy of the device's save as it stood.
  - The losing device then takes the cloud state.
- **What still merges:** change sets that went up before the first collision are already merged. Inside the losing run, nothing is merged part by part, so the all-or-nothing rule holds.
- **Where backups live** (*my call*): on the server, in a new `tos_save_backups` table so both devices can see them. RLS limits it to the owner, writes go through an RPC, and the server keeps the last 5 per user (10 until `20261215175424_tos-backups-keep-five`; no age limit, so an old backup survives a long quiet spell). The Backups list shows the newest 3, with Show all.
- **Restoring a backup:** swaps it in as the save. The current save is backed up first, so restoring never loses anything either. A restore is a deliberate action from Cloud › Backups. It goes up as a change set over the current revisions, and merging the two copies is not attempted.
- **Notice:** one non-blocking message, e.g. "This phone's offline changes clashed with your other device's; they're saved under Cloud › Backups."
- **No OK/Cancel prompt anywhere.**

**Another account on the same browser** (*my call*; the maintainer's partner also plays):
- Base revisions, the known revision and the outbox are stored **per `user_id`**.
- When an account signs in on a browser whose local save last synced with a *different* account, that account's cloud save is loaded and replaces the local one. The local save is never uploaded into it.
- The previous local save is kept as a backup of the account it belonged to.
- A browser that has never synced uploads its local save only to the first account that signs in, and only if that account has no cloud save yet.

**Multiple tabs on one device.**
- Tabs share storage, so they coordinate with the existing Web Lock (`syncLock.js`) and a `BroadcastChannel`.
- When one tab applies remote changes, the others are told to refresh.
- The existing schema write gate (`dataValidator.js`) stays. The stale-page guard covers content changes made by another tab.

**First run on the new client (a legacy device).** Use the stored `tos_cloud_lastSyncedHash` to classify each device without a prompt:
- **Local matches the last sync and the cloud doesn't:** the device is behind. Take the cloud.
- **The cloud matches the last sync and local doesn't:** the device has unsynced changes. Upload the parts that differ, as a change set based on the current revisions.
- **Both differ:** compare part by part. Matching parts are fine, and differing parts follow the collision rule, with backups.
- **No last-synced hash** (a device that never synced): the cloud wins any part it has. Local parts the cloud lacks are uploaded.

### Also fixed (from the investigation)

- **Truthful pill** (`cloudAuth.js` `setSyncState`):
  - "Synced" only when the outbox is empty and the page shows the cloud's revision.
  - New states: "Saving…", "Offline · N waiting", "Updated · reloading", and "Action needed" (a newer build, or a reload needed).
  - Blocked results never read "Synced".
- **Every outcome is logged,** including blocked and skipped ones. Writes are logged server-side by the RPC. Client-only outcomes (blocked, offline) are logged by the client on a best-effort basis.
- **No result older than its request:** every apply goes through revision checks. A fetch that resolves long after it was sent, such as a frozen background tab, can't make the device believe it's current. If its revision is behind, the next check fetches again.
- **No `window.confirm` in sync.** Collisions follow the rule above, so a dismissed or suppressed dialog can't destroy data.
- **The contradictory `syncAuto` comment** goes away with the old engine.
- **The library tidy's cloud baseline check (D10, `checkCloudBaseline`) and its deliberate push** become an ordinary change set. Revision checks give the same guarantee. The builder should keep its "nothing removed unless the cloud is current" behaviour.

## Constraints

- **Static site on GitHub Pages:** vanilla ES modules, Supabase JS from the CDN, and no build step for the client.
- **Migrations live in `supabase/migrations/`** and are idempotent (`IF NOT EXISTS`, `OR REPLACE`). RLS is on for every new table, and SECURITY DEFINER functions check `auth.uid()`. Migrations are applied by the maintainer with `supabase db push`.
- **The Supabase project is shared with tos-personal-library.** ToS owns the `tos_*` migrations. Don't touch the `library` schema.
- **Tests:** Jest in Docker. Use a fake Supabase client for the sync engine. **No test signs in to the real cloud or writes to the real project.** Server functions should be tested against a local Supabase (`supabase start`) if the builder sets it up. Otherwise they should be reviewed carefully, with their behaviour pinned by client tests against a faithful fake.
- **Migration baseline gap:** `tos_saves.snapshot_hash`, `schema_version` and `saved_at`, the `tos_sync_events` table, and the projection trigger exist only in the legacy `sql/001-projections-foundation.sql`. The baseline under `supabase/migrations/` doesn't create them. The Phase A migration must work against production, and should also add those objects idempotently so that a local `supabase start` stack matches production.
- **Starting tests:** the investigation left four failing repro tests in `git stash@{0}` on branch `investigate/cloud-sync`, also saved as a patch file. They capture the stale-device, stale-form-push and false-"Synced" cases, and are a good starting point. They'll need adapting to the new engine.
- **Scope:** the engine (`cloudSync.js`), auth and pill (`cloudAuth.js`), the lock (`syncLock.js`), the persistence hooks that mark parts dirty (`persistence.js`, `state.js`, `formPersistence.js`), and the library tidy's cloud check. Avoid drive-by refactors elsewhere.

## Left to the builder

- **Change-set grouping and debounce,** within the invariant that one player action is never split.
- **Refreshing the page:** a reload, or re-hydrating state and re-rendering. A reload is simplest and matches today's behaviour.
- **The exact pill wording and the Backups UI** in the Cloud sheet. Match the Dark Academia sheet style.
- **Whether to add Supabase Realtime** for instant updates. Optional.
- **The Backups list design** in the Cloud sheet (the cap is fixed above: the last 5).
- **Stage order.** A natural split is:
  1. Phase A migration plus RPC tests
  2. the client engine behind a flag
  3. the switch-over, the legacy first-run path and the pill
  4. the Phase C migration

## Success looks like

- **The 2026-12-11 scenario:** the PC finishes a book, the phone is opened the next day, and the phone shows the finished book before the player touches anything, with no prompt.
- **Different parts merge:** the PC completes a quest while the phone is offline and the phone changes a setting. Both changes end up everywhere, with no prompt.
- **Same part on two devices:** the PC and the phone both complete quests offline. The cloud's wins, the phone's change set is a restorable backup, and the player sees one notice.
- **A stale or old-build device can't overwrite newer data,** in any order of events.
- **The pill never says "Synced"** unless it is.
