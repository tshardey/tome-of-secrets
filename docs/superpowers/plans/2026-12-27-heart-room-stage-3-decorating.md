# Heart of the Library, Stage 3: Decorating — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Spend the points earned by reading on wallpaper, rugs and booth leather, and choose the reader's skin tone, with every change shown in the room at once and no green paper left behind.

**Architecture:** A purchase is one record in a new IndexedDB-backed key, `roomPurchases`. That record is both the payment and the proof of ownership, so the two can never disagree, and the balance is always worked out from sprints minus purchases. What is on show (`inUse`, `skinTone`) stays in `roomDecor`. The scene colors the room with one tinted layer per group, cut to shape by masks, and picks the masks that match which pieces are repaired.

**Tech Stack:** Jekyll, vanilla ES modules, CSS masks and `mix-blend-mode: color`, Jest + jsdom, Playwright, IndexedDB and localStorage, Python with numpy and pillow for the masks, Supabase Storage for pictures.

**Spec:** `docs/superpowers/specs/2026-12-26-heart-of-the-library-design.md` (step 3 of its "Suggested order"; sections 6, 7, 8, 9 and 10 matter most). Look and behavior reference: `docs/superpowers/mockups/heart-of-the-library/index.html`, called "the mockup" below, from the comment "Decorate". **Where this plan and the spec differ, this plan wins.** The main difference: purchases are not inside `roomDecor`, for the reason given in Task 1.

**Not in this stage:** the clickable map (stage 4); removing the older room picture on Environment; new things to buy beyond the eight in the spec; moving furniture; hair or outfits; refunds; merging two devices' sprints after a sync clash.

## For the maintainer to confirm

*(planner's call)* in the tasks marks these and smaller choices. Every one can be answered yes or no.

**Confirmed by the maintainer on 2026-12-27: yes to all ten.**

1. **Are the spec's prices right: wallpaper 60 points, rugs 40, booth leather 50, 410 for all eight?** Recommended: yes. A full 25-minute sprint earns 30, so the first rug takes two sprints.
2. **Should all eight go on sale at once?** Recommended: yes. They are colors over existing art, so holding some back saves nothing.
3. **Is it right that a purchase is final, with no refund?** Recommended: yes. You see the item in the room before buying, and the button names the price.
4. **Is it fine that Buy does not ask "Are you sure?"** Recommended: yes. Trying an item is free, and Buy is a separate button that never appears where you just tapped.
5. **Should Decorate be closed during a reading sprint?** Recommended: yes. The sprint has the room; the button returns when the finished screen closes.
6. **Should a finished repair wait to play until you close Decorate?** Recommended: yes. Otherwise the camera moves while you compare colors.
7. **Should the reader stand in the room the whole time Decorate is open?** Recommended: yes. You can then see skin tones and leather together.
8. **Should decorations show only in the new room, not in the older picture on Environment?** Recommended: yes. That picture is separate art, and removing it stays its own small PR.
9. **If you restore an old backup on one device while another device buys something offline, may the balance show 0 until new points cover the gap?** Recommended: yes. It needs two rare events together, you keep what you bought, and the balance never shows a minus.
10. **May the 15 new mask files join `heart/v1/` under new names, about 0.5 MB?** Recommended: yes. No existing file changes. You will be asked again, with the list, before anything is uploaded.

**Generated art: none.** The masks are cut by script from pictures already on disk, so the Gemini key is not needed. If Task 2 finds it cannot meet its "accept when" that way, it stops and reports instead of generating.

## Global Constraints

- No art in the repository, which is public: no `.webp`, `.png` or base64 pictures in any commit. (The 1 × 1 test pixel, a byte array in the e2e code, stays.)
- No framework and no build step beyond `node scripts/generate-data.js`.
- **Points never become dollars, XP or blueprints, or the reverse.** Prices and purchases stay off the ADR-003 pipeline, because it resolves catalog effects into those currencies, and a fixed price that nothing modifies has no effect to resolve.
- **A purchase is never paid for twice, never lost while its points stay spent, and the balance never shows below zero.**
- Prices, names, colors and unlock rules live only in `assets/js/config/decorConfig.js`. Mask files and positions live only in `assets/data/heartRoom.json`.
- Skin tones: Deep, Umber, Brown (default), Tan, Honey, Fair. They are free and come first under Decorate.
- Unlocks count repairs **the room has shown**: wallpaper 3, rug 2, leather once `create-cozy-nooks` is shown.
- Trying an item writes nothing to the save.
- Decorate, buying and sprints must work fully when every picture fails to load. If a mask fails, the original look stays.
- **Controls in the room sit inside `<form id="character-sheet">`.** Every button needs `type="button"`. No Decorate control may have an `id`: the form saves every element with one, and it would reach the cloud save.
- Escape everything that reaches `innerHTML` with `escapeHtml`, or use `textContent`.
- 44 px targets; phone breakpoint 768 px; check a phone 650 px high or less; nothing may need hover. Existing Dark Academia controls and fonts (Lora, Source Serif Pro). `prefers-reduced-motion` switches everything instantly.
- Never call `RestorationController.completeRestorationProject`.
- Run everything in Docker from your own checkout: `docker compose -p <your-project> run --rm dev npm test -- <file>`. Its working directory is `tests/`. Playwright: the same with `npx playwright test e2e/<file>`.
- **One Playwright container at a time, across all workers.** Before any Playwright run, `mkdir C:/Users/tierr/orca/workspaces/tome-of-secrets/.playwright-lock`; if that fails, another worker has it, so wait. `rmdir` it afterwards, also when the run fails. Jest needs no lock.
- Each task needs Jest **and** Playwright coverage, except Task 2, which has no page code. Playwright runs on both projects, `chrome` and `phone`, unless a case says otherwise.
- Tests that depend on the date fake the clock and set a time zone.
- Work on a branch cut from `feature/heart-decorating`. The coordinator merges into it and opens one PR; the maintainer merges that. Never commit to or push `main`. No `Co-Authored-By` trailer.
- **Do not edit this plan while building.** Report a newly found limit to the coordinator, who adds it. Two builders editing "Known limits, accepted" caused merge conflicts twice in stage 2.
- A separate reviewer checks each task, and the whole branch before handoff (AGENTS.md).

## Review Focus

The reviewer must try these, and also break the code on purpose (remove a guard, flip a comparison) to prove a test fails.

1. **The same points are spent twice:** two tabs buy at the same moment, or Buy is double-tapped or held with Enter. Expected: one purchase per item, and only as many purchases as the points cover. *Tasks 1, 4*
2. **The cloud save arrives, clashes, is restored or belongs to another account while a purchase is made.** Expected: either the item is owned and paid for, or it is not owned and the points are back. A tab still showing the old save buys nothing with the new one. *Task 1*
3. **A double tap where the screen changes:** Decorate, Done, Spend points, Buy, and an item that makes the Buy button appear. Expected: only the first tap counts. Trying colors quickly must still work, so the tap guard is not used there; the layout must hold still instead. *Task 4*
4. **Three or four repairs, with broken pieces still in the room.** Expected: no green paper beside a broken piece, and no color on torn plaster, broken candles or boards. *Tasks 2, 3, 5*
5. **A sprint starts, ends or is running, or a repair is waiting, while Decorate opens or is open.** Expected: the sprint wins, a repair is never marked shown unseen, and an item being tried is put back. *Task 4*
6. **Every picture fails, or only a mask fails.** Expected: buying, owning and choosing all work, the original look stays, and the room is not marked as missing its art because of a mask. *Tasks 3, 4*

## Order, and running workers in parallel

| Wave | Tasks | Why |
|---|---|---|
| 1 | **1**, **2** and **3** together | No shared files |
| 2 | **4**, after 1 and 3 | Uses both. It does not need Task 2's pictures. |
| 3 | **5**, after all | Real pictures, upload, whole suite |

- Give each parallel worker its own worktree, branch and Docker project name (`tos-decor-1`, `tos-decor-2`, …). The coordinator merges. In a shared checkout only one agent may run git.
- `heart-room.css` is edited by Tasks 3 and 4, which do not run together.
- Task 3 uses file names and boxes fixed in this plan ("The masks", below), so it does not wait for Task 2.
- `data.json-exports.js` is git-ignored and regenerated when the container starts. After editing JSON in a running container, run `node scripts/generate-data.js` from the repository root.
- Baseline on `main` at `46a3b36`: Jest 3944 pass, 1 skip (159 suites); `validate-data` clean; e2e 541 pass, 83 skip. Only the coordinator runs the whole e2e suite, after each wave.
- Give every worker this document down to the end of "The masks", their own task and the spec.

## Files

| File | Responsibility | Task |
|---|---|---|
| `assets/js/config/decorConfig.js` (new) | Groups, items, prices, colors, unlock rules, skin tones | 1 |
| `assets/js/services/decorRules.js` (new) | Pure: what is unlocked, owned and on show | 1 |
| `storageKeys.js`, `dataValidator.js`, `dataMigrator.js`, `state.js`, `stateAdapter.js` (in `assets/js/character-sheet/`) | Schema 25, and the purchase itself | 1 |
| `sprintRules.js`, `syncEngine.js`, `saveSnapshot.js` (in `assets/js/services/`) | Balance; protecting a fresh purchase from a pull | 1 |
| `scripts/heart-art/export_masks.py` (new) | The 15 masks and their contact sheets | 2 |
| `assets/data/heartRoom.json`, `heartRoomViewModel.js`, `HeartRoomScene.js`, `heart-room.css` | Tints and skin tones in the picture | 3 |
| `scripts/validateHeartRoom.js` (new), `scripts/validate-data.js` | Reads `heartRoom.json` at last (issue #234) | 3 |
| `assets/js/components/DecoratePanel.js` (new) | The Decorate screen | 4 |
| `HeartRoomController.js`, `SprintPanel.js`, `heart.html`, `heart-room.css`, `shellNav.js`, `TodayController.js` | Opening it, "Spend points", sprint and playback together | 4 |
| `scripts/heart-art/README.md`, `EXTENDING-THE-CODEBASE.md` | Docs | 5 |

## The masks

**What is wrong with `tint-walls.webp`,** measured on 2026-12-27 by laying it over the real pictures the way the page would:

1. **A green strip about 30 px wide between the card catalog, the framed print and the bookcase,** the full height of the bookcase, and another at its right edge. The hand-drawn outlines of the furniture are looser than the furniture. About 7% of the visible paper is missed in all.
2. **Thin green edges around the door arch and the window,** from the same cause.
3. **A yellow-green ring around every candle.** Candlelight turns the paper too yellow for the search for green.
4. **Pink or blue crystal drops** on the chandelier, because glass over green paper looks green to that search.
5. **One mask cannot fit a half-repaired room.** The spec does not mention this. Next to a piece not yet repaired the page shows the ruined picture's wall, where the chandelier hangs differently and has fewer candles, and plaster shows through. At three or four repairs that leaves large green patches around the wrecked chandelier. The wallpaper unlocks at three.

`tint-booth.webp` has smaller faults: two orange spots stay in the leather, and color spills onto the wooden rail above it. `tint-rug.webp` is good in both themes.

**What "fixed" looks like:** the spec's test. In both themes, at 3, 4 and 5 repairs and in every zoom, no green paper is visible, and no color lies on candles, frames, wood, stone, metal, glass or bare plaster.

**How:** the paper's outer edges come from `grand-dark-shell.png`, the same hall with no furniture. A test on 2026-12-27 showed that this closes faults 1 and 2 with no hand-drawn wall outline. Furniture is then taken away, from the finished picture and from the ruined one separately. The light pictures line up with the dark ones, so **one set of masks serves both themes**.

| File (`heart/v1/`) | Shown | Box in the room: left, top, width, height in % |
|---|---|---|
| `paper-walls` | Always, with a wallpaper on | `[6.25, 7.1, 87.6, 65.6]` |
| `paper-<piece>` for `doors`, `catalog`, `bookcase`, `chandelier`, `hearth`, `nook` | That piece is repaired | The box of the same name in `heartRoom.layers` |
| `paper-<piece>-ruined` for the same six | It is not | The same box |
| `tint-rug` (existing file) | A paid rug is on | `[28.906, 70.166, 38.721, 22.754]` |
| `leather-booth` | A paid leather is on | The box of `nook` in `heartRoom.layers` |

`paper-walls` holds all paper outside the six pieces' areas and, inside them, the paper that both pictures share. The piece masks overlap it. Overlap is harmless, since the masks are added together in one layer; a gap would show as a green seam.

---

### Task 1: Owning things, and paying exactly once

**Files:**
- Create: `assets/js/config/decorConfig.js`, `assets/js/services/decorRules.js`
- Modify: `assets/js/character-sheet/storageKeys.js`, `dataValidator.js`, `dataMigrator.js`, `state.js`, `stateAdapter.js`; `assets/js/services/sprintRules.js`, `syncEngine.js`, `saveSnapshot.js`
- Modify, because they pin schema version 24: `tests/restoration.test.js:40`, `tests/claimedCountries.test.js:21-22`, `tests/dataValidation.test.js:543-544`, `tests/e2e/sprint-save.spec.js:46-58` (the stored version after an upgrade). `tests/e2e/sprint-session.spec.js:22` seeds version 24 and should pass unchanged.
- Modify, because they pin the shape: `tests/roomDecor.test.js` (`roomDecor` gains two fields), `tests/statePersistence.test.js:108-111` (leave out the new key), `tests/sprintRules.test.js:26-28`
- Test: `tests/roomPurchases.test.js`, `tests/decorRules.test.js`, `tests/roomPurchasesSync.test.js`, `tests/e2e/room-purchases.spec.js` (all new)

**Why purchases get their own key.** The spec puts `owned` in `roomDecor`. That key is in localStorage and sprints are in IndexedDB, so checking the balance and recording the purchase could not be one step, and two tabs could spend the same points. As a second `LARGE_STATE_KEYS` entry, `updateStateKeys` reads both and writes one in a single transaction. `readingSprints` is only read. There is no stored total to drift.

**Interfaces — Produces:**

```js
// decorConfig.js
export const DECOR_GROUPS = Object.freeze([
  { id: 'walls', name: 'Wallpaper', needs: { repairs: 3 }, original: { name: 'Original green', swatch: '#2f5a45' }, items: [
      { id: 'walls-midnight-blue', name: 'Midnight blue', price: 60, swatch: '#25365f', tint: '#47597f' },
      { id: 'walls-burgundy', name: 'Burgundy', price: 60, swatch: '#5b222b', tint: '#7d4a50' },
      { id: 'walls-plum', name: 'Plum', price: 60, swatch: '#4a2d57', tint: '#67506f' }] },
  { id: 'rug', name: 'Rug', needs: { repairs: 2 }, original: { name: 'Persian red', swatch: '#8a2f33' }, items: [
      { id: 'rug-emerald', name: 'Emerald', price: 40, swatch: '#1f5a40', tint: '#40705a' },
      { id: 'rug-sapphire', name: 'Sapphire', price: 40, swatch: '#27457f', tint: '#465f91' }] },
  { id: 'booth', name: 'Booth leather', needs: { project: 'create-cozy-nooks' }, original: { name: 'Original', swatch: '#8a2f35' }, items: [
      { id: 'booth-forest-green', name: 'Forest green', price: 50, swatch: '#28543c', tint: '#41684f' },
      { id: 'booth-navy', name: 'Navy', price: 50, swatch: '#2a3f6b', tint: '#465a80' },
      { id: 'booth-aubergine', name: 'Aubergine', price: 50, swatch: '#55305f', tint: '#694c72' }] }
]);
export const ORIGINAL = 'original';           // the free look of every group
export const SKIN_TONES = Object.freeze([     // [id, name, swatch], darkest first
  ['deep', 'Deep', '#4f3024'], ['umber', 'Umber', '#6f4530'], ['brown', 'Brown', '#8f5c3e'],
  ['tan', 'Tan', '#ad774f'], ['honey', 'Honey', '#c9946a'], ['fair', 'Fair', '#e6b996']]);
export const DEFAULT_SKIN_TONE = 'brown';

// decorRules.js (pure)
findItem(itemId): { group: string, id, name, price, swatch, tint } | null
isGroupUnlocked(groupId, repairedIds: string[]): boolean      // repairs counted for the Heart's five projects
lookOf({ inUse, ownedIds, preview, repairedIds }): { walls: string|null, rug: string|null, booth: string|null }
//   A tint color, or null for the original. `preview` is { group, itemId } | null and wins over inUse.
//   Null for a locked group, an unknown item, and an inUse item that is not owned.

// dataValidator.js
/** RoomPurchase: { id: string, price: integer >= 0, boughtAt: ISO string | null } */
validateRoomPurchases(raw): RoomPurchase[]
// roomDecor: { theme, shownRepairs, inUse: { walls, rug, booth }, skinTone }

// sprintRules.js: replaces pointBalance(sprints)
pointBalance(sprints, purchases = []): number                 // never below 0

// stateAdapter.js
getRoomPurchases(): RoomPurchase[]
getPointBalance(): number                                     // unchanged name, now minus purchases
buyDecoration(itemId): Promise<{ ok: true, bought: boolean } | { ok: false, reason: 'locked'|'short'|'changed'|'storage'|'unknown' }>
setDecorInUse(groupId, itemId | 'original'): RoomDecor | null // null: refused, as setRoomTheme
setSkinTone(tone): RoomDecor | null
reloadSprintData()                                            // now also re-reads roomPurchases
STATE_EVENTS.ROOM_PURCHASES_CHANGED = 'roomPurchasesChanged'
```

- `STORAGE_KEYS.ROOM_PURCHASES = 'roomPurchases'`, in `CHARACTER_STATE_KEYS` **and** `LARGE_STATE_KEYS`; default `[]`. `SCHEMA_VERSION = 25`; `migrateToVersion25(state)`.
- `validateRoomPurchases` drops an entry with no text `id`, keeps the first of two with one id, **keeps an id the shop no longer sells**, turns a bad price into 0 and a bad date into `null`.
- `validateRoomDecor` gives `ORIGINAL` for an unknown item or one from another group, and `brown` for an unknown tone. It cannot see purchases, so an unowned item stays stored and `lookOf` ignores it.
- `migrateToVersion25` adds `roomPurchases: []`, and `inUse` and `skinTone` to a `roomDecor` that is present. An absent `roomDecor` stays absent, because sync migrates incoming parts one by one.

**The purchase:**

```js
async buyDecoration(itemId) {
    const item = findItem(itemId);
    if (!item) return { ok: false, reason: 'unknown' };
    const { READING_SPRINTS, ROOM_PURCHASES } = STORAGE_KEYS;
    // What this tab is showing. If the stored save lacks any of it, the save was replaced (another
    // account, a restored backup, a sync clash), and the player has not seen the new one.
    const seen = [READING_SPRINTS, ROOM_PURCHASES].map((key) => [key, this.state[key].map(({ id }) => id)]);
    let outcome = 'storage';
    const { ok } = await updateStateKeys({ [READING_SPRINTS]: [], [ROOM_PURCHASES]: [] }, (stored) => {
        const ids = (key) => new Set(stored[key].map((entry) => entry?.id));
        if (seen.some(([key, list]) => list.some((id) => !ids(key).has(id)))) { outcome = 'changed'; return null; }
        if (ids(ROOM_PURCHASES).has(itemId)) { outcome = 'owned'; return null; }
        if (pointBalance(stored[READING_SPRINTS], stored[ROOM_PURCHASES]) < item.price) { outcome = 'short'; return null; }
        outcome = 'bought';
        return { [ROOM_PURCHASES]: [...stored[ROOM_PURCHASES],
            { id: itemId, price: item.price, boughtAt: new Date().toISOString() }] };
    });
    if (!ok) return { ok: false, reason: 'storage' };
    await this._reloadAfterSprintWrite(); // memory follows storage, whatever happened
    return ['short', 'changed'].includes(outcome) ? { ok: false, reason: outcome } : { ok: true, bought: outcome === 'bought' };
}
```

Read stored values defensively: treat anything that is not an array as `[]`, as `creditSprint` does.

**The rules in plain words:**

| Situation | What happens |
|---|---|
| Two tabs buy | IndexedDB runs the two transactions one after the other. The second sees the first: already owned, or too few points. |
| The page closes mid-purchase | The record was stored or it was not. There is no state in between. |
| Two devices buy before syncing | The later one to sync clashes on `state.roomPurchases`. The cloud's copy wins and the other save is kept as a backup. The losing item is gone, and so is its price. |
| A pull arrives mid-purchase and does not touch purchases | The purchase stays: `leaveUnchangedCredits` must leave `roomPurchases` as stored, like the two sprint keys. |
| A pull brings other purchases at that same instant | The new item can be lost, and its points return. The player buys it again. |
| An older backup is restored | Sprints and purchases both come from the backup, so they fit each other. |
| Another account signs in | The whole save is replaced. A tab still showing the old one gets `'changed'` and spends nothing. |

- [ ] **Step 1: Write the failing Jest tests.**

```js
// decorRules.test.js
test('the eight items cost 410 and every id is unique', () => { /* */ });
test.each([['walls', 2, false], ['walls', 3, true], ['rug', 1, false], ['rug', 2, true]])('%s at %i repairs: %s', () => { /* */ });
test('leather needs the nook, however many others are done', () => { /* four without it → false */ });
test('a preview wins; locked, unknown and unowned items show the original', () => { /* four cases → null */ });

// roomPurchases.test.js: two adapters with separate state objects stand in for two tabs
const BLUE = 'walls-midnight-blue', PLUM = 'walls-plum';   // 60 each
test('buying records the price paid and lowers the balance', async () => { /* 90 points → 30 left */ });
test('buying the same item again costs nothing', async () => { /* { ok: true, bought: false }, one record, balance 30 */ });
test('59 points do not buy a 60-point item; 60 do, and leave 0', async () => { /* 'short', nothing written; then ok */ });
test('two tabs with 60 points buy different items at once: one succeeds, one is short', async () => { /* */ });
test('a later price change does not change what was paid', () => { /* pointBalance uses the stored price */ });
test('the balance never shows below zero', () => { expect(pointBalance([{ points: 30 }], [{ price: 60 }])).toBe(0); });
test('a tab showing a save that was replaced buys nothing', async () => {
    // memory: sprint s1 (90 points); storage replaced by another account's sprint x1 (90 points)
    // → reason 'changed', stored purchases [], and getReadingSprints() is now [x1]
});
test('an item no longer sold stays owned and its price stays spent', () => { /* */ });
test('the bulk save never writes roomPurchases', async () => { /* as for readingSprints */ });
test('loading keeps a purchase another tab made after this tab read its copy', async () => { /* */ });
test('a version 24 save gains the new fields and loses nothing', () => { /* twice gives the same; roomDecor alone; absent roomDecor stays absent */ });
test('setDecorInUse, setSkinTone, setRoomTheme and markRepairsShown keep each other’s fields across two tabs', () => { /* */ });
test('both keys survive a cloud round trip', () => { /* as roomDecor.test.js does */ });

// roomPurchasesSync.test.js: real engine and adapter with helpers/fakeSyncServer.js, as sprintSyncClash.test.js
test('a purchase made while a pull writes other keys is kept', async () => { /* */ });
test('two devices buy with the same 60 points: one item, balance 0, a collision backup with the other', async () => { /* */ });
test('a sprint on one device and a purchase on the other both survive', async () => { /* no backup made */ });
test('after an older backup is restored, purchases and points are both the backup’s', async () => { /* */ });
test('restored on one device, bought offline on the other: the balance shows 0 and the item is kept', async () => { /* the accepted limit */ });
test('after an account switch the first account’s purchases are not in the second save', async () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- decorRules roomPurchases`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Follow `readingSprints` everywhere it appears (`git grep -n READING_SPRINTS -- assets`): `loadAsStored` in `loadState`, the skip in `saveState`, the `loadAndMigrateState` list and the validator's version comment. Rename `SPRINT_CREDIT_KEYS` to `TRANSACTION_KEYS`, add `ROOM_PURCHASES`, and rename `leaveUnchangedCredits` to `leaveUnchangedTransactions`, with comments that say why purchases are there. `reloadSprintData` emits the new event too. Setters of `roomDecor` write only when the value changes.
- [ ] **Step 4: Update the pinned tests** listed under Files, then run `npm test`. Expected: PASS.
- [ ] **Step 5: Write the browser tests** in `room-purchases.spec.js`. jsdom has no IndexedDB, so only these prove the transaction.
  - Two tabs of one context with 60 points each call `buyDecoration` for a different item in the same moment, 20 times over with fresh saves: always exactly one purchase.
  - Two tabs buy the same item together with 120 points: one record, 60 left.
  - A tab opened before a purchase submits the sheet: the purchase is still stored.
  - A version 24 save opens, is stored as version 25, and keeps its sprints, theme and shown repairs after a reload.
- [ ] **Step 6: Run** `npx playwright test e2e/room-purchases.spec.js e2e/sprint-save.spec.js e2e/sprint-session.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: room purchases, paid for in one transaction (schema v25)`

**Accept when:** the two-tab test fails if `buyDecoration` reads with `getStateKey` and writes with `setStateKey`; the account test fails without the `seen` check; and the pull test fails if `ROOM_PURCHASES` leaves `TRANSACTION_KEYS`. No Supabase migration is needed: the server stores each state key as an opaque part.

---

### Task 2: Masks that fit the furniture

**Files:**
- Create: `scripts/heart-art/export_masks.py`
- Modify: `scripts/heart-art/export_hall.py` (remove `tints()`, its job, its output lines and the `test-tint.png` check; the new script replaces them)
- Output, never committed: 14 new files in `.superpowers/heart-of-the-library/hall/` in the **main** checkout, and contact sheets in `source/`

Work on the script in your own worktree and run it from the main checkout's root, because the paths are relative to it: `python <your worktree>/scripts/heart-art/export_masks.py`. Run no git command in the main checkout. It needs Python 3 with `numpy` and `pillow`; if they are missing, make a virtual environment outside both checkouts. Do not run `export_hall.py`, which would overwrite pictures that are already online.

**Interfaces — Produces:** the files in the table under "The masks", each WebP with black color and the mask in its alpha channel, cropped to exactly its box. `tint-rug.webp` is kept byte for byte.

**What is known to work** (tried on 2026-12-27; coordinates are on the 1932 px view that `export_hall.py` uses):

```python
def hall():
    """Everywhere the empty hall has wallpaper: True or False per pixel."""
    r, g, b = np.moveaxis(pic("grand-dark-shell"), 2, 0)
    wall = [(124, 606), (966, 142), (1809, 606), (1809, 1222), (1112, 842), (820, 842), (124, 1222)]
    green = ((g > r * 1.02) & (g > b * 1.02)) * shape([*wall])
    return grey_filter(green, MaxFilter(9), MinFilter(9), MinFilter(5), MaxFilter(5)) > .5

def not_paper(picture, t):   # t: 1.12 for the finished picture, 1.10 for the ruined one
    """Wood, brass, wax and leather: redder than any wallpaper, also in candlelight."""
    q = blur(picture, 1); r, g = q[..., 0], q[..., 1]
    return grey_filter((r > g * t) & (q.max(-1) > 24), MaxFilter(3), MinFilter(3), MinFilter(3), MaxFilter(3)) > .5
```

`grey_filter` stands for applying pillow filters to a 0..1 array, as `filt` in `export_figures.py` does. This alone closed the gap by the bookcase and most of the door edge. **It still left these, which need outlines traced by hand:**

- Colored that should not be: the marble bust and the candles on the mantel; every crystal drop and bead; wax and cups on the chandelier; the grey metal, cobwebs and candle stubs of the wrecked chandelier; the pale stone of the arch; torn plaster in the ruined picture.
- Not colored that should be: a few squares at the top left of the left wall, where the paper is nearly black (fill holes in `hall()`), and bits of the ring around the candles.
- Green books, the mirror's glass and the framed prints pass for paper. Take away a traced shape for each (`GLASS`, `OBJECTS` and `frames` in `export_hall.py` are a start).

Paper next to a flame counts as paper up to the flame's own edge. The color layer keeps brightness, so the glow stays. If a ring still shows, widen the mask toward the flame; do not fade it out, which brings the green back.

- [ ] **Step 1: Write the script** with the two functions above, traced shapes for the finished and the ruined picture, and the split into files:
  - `P(finished)` and `P(ruined)` are the full paper masks of the two pictures.
  - A piece's area is the polygon `export_hall.py` cuts its layer with, widened to where that layer is fully transparent. For `hearth` and `nook` include `AROUND`; `nook` is booth and table.
  - `paper-walls` is `P(finished)` outside every area and `min(P(finished), P(ruined))` inside. `paper-<piece>` is `P(finished)` within its area, `paper-<piece>-ruined` is `P(ruined)` within it.
  - `leather-booth` is a traced outline of the leather, minus the pillows, the blanket and the wood, with no color test, so no orange spot remains.
  - Soften every mask by 0.8 px.
- [ ] **Step 2: Add a check the script prints for each stage and theme:** build the room as the page stacks it, apply the masks, and count pixels inside `hall()` that are still green, and pixels outside the masks that changed. It finds regressions; it does not replace looking.
- [ ] **Step 3: Add the contact sheets.** For burgundy, blue and plum, both themes, and these seven stages: all five repairs; all but the chandelier; all but the doors; desk + nook + catalog; doors + desk + chandelier; doors + catalog + chandelier; nook + catalog + chandelier. For each: the whole room, and enlarged squares of the chandelier, the doors, the bookcase with the catalog, and the mantel. One more sheet for leather and rugs. Use the color formula of CSS `mix-blend-mode: color` (the tint's hue and saturation, the picture's brightness, with brightness = .3 R + .59 G + .11 B).
- [ ] **Step 4: Look at every sheet** at full size, fix the outlines and run again until the "accept when" holds. Expect several rounds, most of them at the two chandeliers.
- [ ] **Step 5: Check sizes and boxes.** The 15 files together stay under 0.6 MB; each picture's size matches its box within 1 px at 2048; no other file in `hall/` changed (compare checksums from before and after).
- [ ] **Step 6: Commit the scripts only:** `feat: wallpaper masks that fit the furniture, repaired or not`. Report the sheets' paths to the coordinator, who shows the maintainer.

**Accept when:** on the sheets, in both themes and at all seven stages, no green paper can be seen, and no color lies on candles, frames, wood, stone, metal, glass or bare plaster. The reviewer looks at the sheets, not only at the counts, and proves the count works by using the old `tint-walls.webp`, which must fail it. If one stage cannot be met by tracing, stop and report which, with a picture.

---

### Task 3: Colors and skin tones in the picture

**Files:**
- Create: `scripts/validateHeartRoom.js`
- Modify: `assets/data/heartRoom.json`, `assets/js/viewModels/heartRoomViewModel.js`, `assets/js/components/HeartRoomScene.js`, `assets/css/heart-room.css`, `scripts/validate-data.js`
- Test: `tests/heartRoomViewModel.test.js`, `tests/heartRoomScene.test.js`, `tests/e2e/heart-room.spec.js`; `tests/heartRoomData.test.js` (new)

**Interfaces:**
- Consumes: nothing from other tasks. The look arrives as plain colors.
- Produces, in `heartRoom.json`:

```json
"tints": {
  "walls": { "always": "paper-walls", "pieces": ["doors", "catalog", "bookcase", "chandelier", "hearth", "nook"] },
  "rug": { "always": "tint-rug" },
  "booth": { "always": "leather-booth" }
},
"masks": {
  "paper-walls": [6.25, 7.1, 87.6, 65.6],
  "tint-rug": [28.906, 70.166, 38.721, 22.754],
  "leather-booth": [36.621, 42.822, 26.855, 24.17]
}
```

  A piece's masks are `paper-<piece>` and `paper-<piece>-ruined`, in the box of that name in `layers`, so no box is written twice.
- Produces, in the same file: figures `skin-deep`, `skin-umber`, `skin-tan`, `skin-honey` and `skin-fair`, with `skin-brown`'s box; and six objects directly after `reader`, for example `{ "id": "skin-tan", "files": ["skin-tan"], "needs": "reader", "skin": "tan", "standIn": "skin-brown" }`. `skin-brown` leaves `reader`'s files and is its own object, without `standIn`. A tone that fails to load therefore shows Brown.
- Produces: `createHeartRoomViewModel({ …, look = { walls: null, rug: null, booth: null }, skinTone = 'brown' })`, which adds `tints: Array<{ group: string, color: string, masks: string[] }>`, one entry per group whose color is not null. For `walls`, `masks` is `paper-walls` plus one file per piece: the repaired one when `layers` has that piece, otherwise the ruined one.
- `reader` accepts `'choosing'` besides `'reading'` and `'finished'`: the reader is there and the cat is awake.
- Produces: `createHeartRoomScene({ frame, onSelect, onTint = () => {} })`. `onTint(group, isShown)` is called when a wanted tint has appeared, or could not.

**Scene behavior:**
- One `<div class="heart-tint" data-tint="walls|rug|booth">` per group, over the whole room, above both themes and below every object. `themeFor` inserts a theme before the first object today; it must insert before the first tint, or a theme loaded later covers the color.
- Its `mask-image` lists all its masks, added together, each placed by `mask-position` and `mask-size` in percent. CSS measures a position against the free space, so `x = left / (100 - width) * 100`, and the same for `y`. Set the `-webkit-` forms too.
- Masks are requested the first time they are wanted, each through an `Image` with `crossOrigin = 'anonymous'`: a CSS mask from another site is fetched that way, so the browser reuses the download. The tint appears once **all** its masks have loaded.
- When the masks change (a repair played), the old set stays until the new one has loaded. When only the color changes, it changes at once.
- A failed mask leaves the original look, never marks the frame `.heart-frame--no-art`, never delays `show()` and never changes `hasLoaded()`. The next `show()` tries again.

**CSS:** `.heart-tint` has `position: absolute; inset: 0; pointer-events: none; mix-blend-mode: color; opacity: 0`, and 1 with `.on`; it fades opacity and `background-color` in .5 s. Put the visible rule inside `@supports (mix-blend-mode: color) and ((mask-image: none) or (-webkit-mask-image: none))`: without masks a tint would be a solid block over the room.

- [ ] **Step 1: Write the failing tests.**

```js
// heartRoomViewModel.test.js
test('with the original look there are no tints', () => { /* */ });
test('wallpaper uses the ruined mask beside each piece not yet repaired', () => {
    // DESK, NOOK, CATALOG repaired → paper-walls, paper-catalog, paper-hearth, paper-nook,
    // paper-doors-ruined, paper-bookcase-ruined, paper-chandelier-ruined
});
test('at four repairs the bookcase mask changes, at five every mask is the repaired one', () => { /* */ });
test('one skin tone at a time, only with the reader; an unknown one shows brown', () => { /* */ });
test('someone choosing leaves the cat awake', () => { /* */ });
// heartRoomScene.test.js
test('a tint is above both themes and below the objects, also when the second theme loads later', () => { /* */ });
test('a tint waits for all its masks, then says so', async () => { /* onTint('walls', true) */ });
test('a failed mask keeps the original look, says so, and is tried again by the next show', async () => { /* and no no-art mark */ });
test('changing masks keeps the old ones until the new have loaded', async () => { /* */ });
test('nothing is requested before it is wanted', () => { /* no paper-, leather-, tint- or other skin- file */ });
test('a skin tone that fails shows brown', async () => { /* */ });
// heartRoomData.test.js: runs validateHeartRoom from scripts/validateHeartRoom.js
test('the real file is valid', () => { /* */ });
test.each([/* one broken copy each */])('%s is reported', () => {
    /* an object's file without a figure; an unknown buff, item or project id; a `needs` or `standIn` that names no
       object; a tint piece without a layer; a tint file without a box; a box outside 0 to 100; an unknown camera */
});
```

- [ ] **Step 2: Run** `npm test -- heartRoom`. Expected: FAIL.
- [ ] **Step 3: Implement** the data, view model, scene and CSS, and update the scene's header comment. Export `validateHeartRoom(heartRoom, { items, atmosphericBuffs, restorationProjects }): string[]` from the new `scripts/validateHeartRoom.js`, and call it from `validateAll()` in `validate-data.js`. It is its own module, like `catalogBans.js`, because `validate-data.js` runs the whole check as soon as it is imported.
- [ ] **Step 4: Run** `npm test -- heartRoom dataContracts` and `npm run validate-data`. Expected: PASS, 0 errors.
- [ ] **Step 5: Add browser tests** to `heart-room.spec.js`, with its `openScene` helper:
  - With a mid-grey picture for the room (build its bytes in the test, as `PIXEL` is) and a burgundy look, a screenshot pixel on the wall turns reddish, and one outside the masks' boxes does not change. This is the only test that proves masks and blending really work.
  - With `paper-doors` aborted, the wall pixel stays grey and the no-picture message stays hidden.
  - Switch the theme with a tint on: the new theme is tinted too.
  - Reduced motion: no transition on `.heart-tint`.
- [ ] **Step 6: Run** `npx playwright test e2e/heart-room.spec.js e2e/heart-sprint.spec.js`. Expected: PASS, with no change to earlier cases except the ones naming `skin-brown`.
- [ ] **Step 7: Commit:** `feat: wallpaper, rug, leather and skin tones in the Heart room`

**Accept when:** the pixel test fails if `mix-blend-mode` or the masks are removed, and the layer-order test fails if a theme is inserted before the first object instead of the first tint.

---

### Task 4: The Decorate screen

**Files:**
- Create: `assets/js/components/DecoratePanel.js`
- Modify: `_includes/character-sheet/tabs/heart.html`, `assets/css/heart-room.css`, `assets/js/controllers/HeartRoomController.js`, `assets/js/components/SprintPanel.js`, `assets/js/ui/shellNav.js`, `assets/js/controllers/TodayController.js` (redraw the point total on `ROOM_PURCHASES_CHANGED`)
- Test: `tests/decoratePanel.test.js`, `tests/e2e/heart-decorate.spec.js` (both new), `tests/heartRoomController.test.js`, `tests/sprintPanel.test.js`, `tests/shellNav.test.js`, `tests/todayController.test.js`

**Interfaces:**
- Consumes, from Task 1: `DECOR_GROUPS`, `ORIGINAL`, `SKIN_TONES`; `findItem`, `isGroupUnlocked`, `lookOf`; `stateAdapter.getRoomPurchases()`, `getPointBalance()`, `buyDecoration(itemId)`, `setDecorInUse(groupId, itemId)`, `setSkinTone(tone)`, `reloadSprintData()`, `getRoomDecor()` with `inUse` and `skinTone`, `STATE_EVENTS.ROOM_PURCHASES_CHANGED`
- Consumes, from Task 3: `look`, `skinTone` and `reader: 'choosing'` in `createHeartRoomViewModel`; `onTint(group, isShown)` in `createHeartRoomScene`
- **How `onTint` behaves, as Task 3 built it** *(added after Task 3's review)*: `onTint(group, true)` is called once when a tint goes from hidden to shown. `onTint(group, false)` is called after every `show()` that wanted the tint and could not have it, including when a mask has not answered after 8 seconds. Either call can arrive **during** `show()`, and `true` can follow an earlier `false` when a slow mask arrives. So: never call `show()`, or anything that redraws the picture, from `onTint`; redraw only the panel. Keep one failure flag per group, use it only while that group's look is not the original, and if you clear it yourself, clear it before `show()`, not after.
- **Skin tones, as Task 3 built them:** the reader, shadow and toe wait for a skin. The old tone stays while a new one loads. A tone that fails or takes 8 seconds brings Brown; if Brown also fails, the reader shows without a skin overlay.
- Produces: `createDecoratePanel({ root, getView, onTone, onPick, onBuy, onPutBack, onClose }): { render(), focusHeading(), destroy() }`, a renderer that never touches the save. `getView()` returns:

```js
{ balance: number, skinTone: string,
  groups: [{ id, name, lockedText: string|null, tintFailed: boolean,
             items: [{ id, name, swatch, price, state: 'in-use'|'owned'|'for-sale', isShown: boolean }],  // the original first, price 0
             trying: { itemId, name, price, missingPoints: number } | null,
             message: string|null }],
  buying: boolean }
```

- Produces: `createSprintPanel({ …, onSpend })`, and markup `<section data-heart="decorate" aria-label="Decorate the room" hidden>` after the sprint section in `.heart-room__side`.

**Getting in and out**
- **Decorate** is a button in the bar beside the theme switch, marked `data-heart-rest`, so a sprint hides it.
- **Spend points** is on the finished screen, after **Read again**, as a secondary button. It sets Decorate as the mode **first** and dismisses the finished sprint second; the other way round, the change to setup would start repair playback.
- While Decorate is open, the sprint section, the project list and the Decorate button are hidden. The theme switch and Look closer stay, and the outlines in the picture cannot be selected.
- **Done** closes it, and so does leaving the section. Closing drops anything being tried and returns the camera to `room`. Done and leaving are the only ways out besides a sprint.
- ＋ **Start a reading sprint** with Decorate open must show the setup: `shellNav` dispatches `tos:readingSprintAsked` on `window` before it looks for the heading, and the controller closes Decorate at once.

**Decorate, sprints and playback** (in `HeartRoomController`)
- The order is **sprint, then Decorate, then repair playback.** `play()` returns without playing while Decorate is open, as it does during a sprint.
- Opening Decorate during playback works like starting a sprint: `stopPlayback()`; a repair already marked stays shown, and the rest wait unrecorded. They play when Decorate closes.
- A sprint that starts in another tab closes Decorate and drops what is being tried.
- A purchase that finishes after Decorate closed still counts and is still put in use.

**The screen,** top to bottom:
- Heading **Decorate** (`<h3 tabindex="-1">`), `N points`, and **Done** beside them.
- **Your reader's skin tone:** six round swatches, at least 44 px, as `aria-pressed` buttons with the tone's name as label, and the chosen name in text below, so color is not the only sign. A tap saves at once and moves the camera to `nook`.
- Then Wallpaper, Rug and Booth leather, as two-column buttons: swatch, name, and `In use`, `Owned` or `60 points`. `aria-pressed` marks the one on show.
- **Locked** groups show one line and no buttons: `Finish 3 repairs to clean the walls first. You have 2.`, `Finish 2 repairs to clean the floor first. You have 1.`, `Restore the Cozy Reading Nooks to choose the leather.` If finished repairs not yet played would unlock it: `Press Done to see your finished repair first.`
- Under each open group is **one row that is always there and never changes height**, so nothing below it moves. It holds, in this order of preference: what is being tried; the last message; a hint.
  - Trying, with enough points: **Buy Burgundy for 60 points** and **Put it back**. With too few: `Burgundy needs 12 more points.` and **Put it back**.
  - After buying: `Burgundy is yours.` Otherwise the hint: `Tap one to try it in the room.`
  - `tintFailed` adds: `The color can't be shown right now. You can still buy and use it.`

**Picking and buying**
- The original or an owned item: put in use at once, and any preview ends. An item for sale: shown in the room, nothing saved. Only one item is tried at a time. The camera goes to `nook` for leather and `room` for wallpaper and rugs.
- **Buy:** set `buying`, which makes Buy ignore further presses (`aria-disabled`, not `disabled`, which would drop focus). Then `buyDecoration`, then `setDecorInUse`, then end the preview, move focus to the item's button and call `ignorePointerClicks()`. If it is bought but `setDecorInUse` is refused, keep it owned and show `It's yours. Tap it to put it up.`

| `buyDecoration` says | What the player sees |
|---|---|
| `bought: true` | `Burgundy is yours.` Announced: `Bought Burgundy. 30 points left.` |
| `bought: false` | `You already own Burgundy.` It is put in use, and nothing is paid. |
| `short` | `Burgundy needs 12 more points.`, from the balance just read |
| `changed` | `Your save changed in another tab. Check your points and try again.` Nothing is paid. |
| `storage` | `toast.error("The purchase couldn't be saved. No points were spent.")`; the preview stays |
| `locked` | `Burgundy is not unlocked yet.` Nothing is paid. *(Added after Task 1's review: `buyDecoration` itself refuses an item whose group is not unlocked. A repair counts when it is finished **and** the room has shown it, so browser tests must seed `completedRestorationProjects` as well as `shownRepairs`. `changed` can also mean this tab was showing fewer points than are stored; memory is already reloaded, so pressing Buy again works.)* |

- On opening Decorate, on return to the tab, and on a `storage` event for `roomDecor` from another tab, call `reloadSprintData()`, so the balance and owned items are current. Buying is safe without this; it only avoids showing old numbers.
- Purchases are announced through the room's live region (`data-heart="live"`). Trying an item is not announced: the pressed button says it.

**Taps and focus**
- Call `ignorePointerClicks()` when Decorate opens and closes, on Spend points and after Buy. **Do not call it when an item is picked:** it would swallow quick taps on the next color for half a second. There the fixed row keeps Buy from ever appearing under the finger.
- Opening moves focus to the heading, so a held Enter presses nothing. Done returns focus to the Decorate button.
- Redraws update elements in place, as `SprintPanel` does. On the phone, the heading lands below the pinned picture.

- [ ] **Step 1: Write the failing tests.**

```js
// decoratePanel.test.js
test('no control has an id, and every button has type="button"', () => { /* */ });
test('trying an item replaces no element and changes no row count', () => { /* same nodes before and after */ });
test('each locked group says what it needs and offers nothing', () => { /* the four texts */ });
test('too few points: the number missing, and no Buy button', () => { /* */ });
// heartRoomController.test.js
test('trying writes nothing; Put it back, Done and leaving all restore the look', async () => { /* three ways */ });
test('buying puts it in use, lowers the balance and announces it', async () => { /* */ });
test('two presses on Buy before the first answer make one purchase', async () => { /* */ });
test.each(['short', 'changed', 'storage'])('%s: its own message, nothing in use', async () => { /* */ });
test('an owned item is put up in one tap and costs nothing', async () => { /* */ });
test('opening Decorate during playback keeps the unplayed repair for Done', async () => {
    // DESK marked and fading, NOOK waiting → open → shown is [DESK] → Done → shown is [DESK, NOOK]
});
test('Spend points closes the sprint, opens Decorate and plays no repair', async () => { /* */ });
test('a sprint started in another tab closes Decorate and drops the preview', async () => { /* */ });
test('an item in use that a sync clash took away shows the original', () => { /* */ });
test('with no pictures, tones, trying, buying and Done all work', async () => { /* */ });
// sprintPanel, shellNav, todayController
test('the finished screen offers Spend points after Read again', () => { /* */ });
test('reading-sprint from ＋ closes Decorate and focuses the setup', () => { /* */ });
test('Today shows the new total after a purchase', () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- decoratePanel heartRoomController sprintPanel shellNav todayController`. Expected: FAIL.
- [ ] **Step 3: Implement** the panel, controller, markup and styles.
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Write the browser tests** in `heart-decorate.spec.js`, with `seed` and `serveArt` from `helpers/heartRoom.js`. Seed sprints through its `extra`, and give the page a fixed clock.
  - Finish a sprint, press Spend points, try burgundy, buy it, reload: still up, and the balance is right on Today and in the room.
  - Try blue, Put it back; try blue, Done; try blue, leave: the bought look each time, and the stored save is unchanged.
  - Change the skin tone: only that `skin-` file is requested, and it is still chosen in the next sprint after a reload.
  - Two tabs with 60 points: buy in one, press Buy in the other. One purchase, and the second says how many points are missing.
  - `dblclick` on Decorate, Spend points, Buy, Done, and on every item for sale: exactly one step each, and never a purchase from an item. Hold Enter (`keyboard.down` twice) on Decorate and on Buy.
  - Tap three colors within one second: the third is on show.
  - All pictures aborted: try, buy, use, change tone, Done, then a whole sprint.
  - Masks aborted only: the line `The color can't be shown right now` appears, and buying works.
  - 3 repairs shown and 1 waiting: Decorate opens without playing it; Done plays it once.
  - The keyboard alone chooses a tone, tries, buys and leaves, with visible focus. `chrome` only.
  - Submit the sheet with Decorate open: the stored `characterSheet` record has no Decorate field.
  - `phone`: every control at least 44 px; no sideways overflow; at 390 × 650 and 320 × 568 an item and its Buy row can both be scrolled into view between the pinned picture and the bottom bar.
- [ ] **Step 6: Run** `npx playwright test e2e/heart-decorate.spec.js e2e/heart-sprint.spec.js e2e/heart-room.spec.js e2e/sprint-entry.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: decorate the Heart room with the points you earn`

**Accept when:** Review Focus 1, 3, 5 and 6 are each caught by a test when their guard is removed.

---

### Task 5: Real pictures, by eye and online

**Files:**
- Modify: `scripts/heart-art/README.md`, `project-docs/EXTENDING-THE-CODEBASE.md`, `AGENTS.md`
- Test: the whole Jest and Playwright suites

**What to upload: 15 files, about 0.5 MB,** into `heart/v1/`, with `imageBase` unchanged: the 14 files Task 2 makes, and the existing `tint-rug`. All five other skin tones are already online (checked with real downloads on 2026-12-27); no mask is. `tint-walls` and `tint-booth` are never uploaded.

- [ ] **Step 1: Bring in the art.** Copy `hall/*.webp` from the **main** checkout's `.superpowers/heart-of-the-library/` into this checkout's git-ignored `assets/images/heart/v1/`, without `tint-walls`, `tint-booth`, `hearth.webp`, `hearth-shadow.webp`, `clouds-*` (except `clouds-shadow`) and `gnome-stone*`. That makes 79 files.
- [ ] **Step 2: Serve it from disk,** on port 4001:

  `docker compose -p tos-decor-5 run --rm -p 4001:4000 jekyll bundle exec jekyll serve --config _config.yml --host 0.0.0.0 --port 4000 --force_polling`
- [ ] **Step 3: Look,** in the real page, at 1280 × 800 and 390 × 844. Task 2's sheets imitate the browser; this is the real thing.
  - Each wallpaper, in both themes, at 3, 4 and 5 repairs, using Task 2's seven stages, in the whole room and in every camera view (`nook`, `entrance`, `desk`, `catalog`, `chandelier`).
  - Each leather and rug, in both themes, with the reader and the cat on the booth.
  - The maintainer's usual two or three atmospheres over a paid wallpaper: hearth + tea + candle; music + wanderer + nature; clouds + excavation. Also the gnome, the moth and the painting: no prop may take on the wall's color.
  - All six skin tones in both themes, in the reading view.
  - A repair playing with a paid wallpaper on: no flash of green longer than the fade itself.
  - Trying colors on a slowed processor (Chrome's 4× setting) at phone size: no visible stutter in the camera move. If there is, report it with a recording; do not redesign here.

  Save the screenshots outside the repository and show the maintainer. Fix edges only in `export_masks.py`.
- [ ] **Step 4: Update the docs.** README: the new script, the 15 files, the seven stages, and the "Known flaw" section replaced by how the masks work. EXTENDING: how a purchase is written and why purchases have their own key; how to add an item to `decorConfig.js` (a new color needs no art); and a short entry on `heartRoom.json`, `HeartRoomController` and `HeartRoomScene`, which issue #234 asks for. AGENTS.md: add `heartRoom.json` to the data file list.
- [ ] **Step 5: STOP: ask the maintainer before uploading.** The upload is public and cached for a year. List the 15 files and the target. They run it, or say yes to it being run on their machine.
- [ ] **Step 6: Upload,** once per file, from a `docker compose run --rm dev` shell in `/workspace`:

  ```bash
  supabase storage cp assets/images/heart/v1/<name>.webp ss:///tome-of-secrets-images/heart/v1/<name>.webp \
    --remote --experimental --yes --cache-control "max-age=31536000"
  ```

  `KeyAlreadyExists` means stop and report; do not remove anything. **A mask that must change after this needs a new file name**, because browsers keep the old one for a year.
- [ ] **Step 7: Check all 15 online** with a real download, not `curl -I`, which reports the wrong cache header: `curl -s -o /dev/null -D - -H "Origin: https://tome-of-secrets.com" <images_cdn_base>/heart/v1/paper-walls.webp`. Expected: `200`, `image/webp`, `max-age=31536000`, and `Access-Control-Allow-Origin`, without which browsers refuse a mask. Compare checksums with the local files. Then open the local site **with** `_config.supabase.yml` and see a paid wallpaper with masks from the bucket.
- [ ] **Step 8: Run everything:** `npm test`, `npm run validate-data`, then `npm run test:e2e` with the lock held. Expected: no failures, and more passes than the baseline.
- [ ] **Step 9: Confirm the branch adds no art:** `git diff --name-only origin/main | grep -iE '\.(png|jpe?g|webp|gif)$'` prints nothing.
- [ ] **Step 10: Commit** `docs: masks for decorating are online`. Review the whole branch and fix what it finds. The PR notes that **the upload must be done before merging**, links the decisions above, and lists what was not tested: Safari, Firefox, a real iPhone, a screen reader, sync against the real cloud. Masks and color blending differ most between browsers, so ask the maintainer to open Decorate once on their phone.

**Accept when:** the maintainer has seen the screenshots, the 15 files answer online, and both suites pass.

## Follow-ups on issue #234

- **Fixed here:** `validate-data` never reads `heartRoom.json` (Task 3), and the docs do not mention the room (Task 5).
- **Left, on purpose:** merging `readingSprints` by id after a sync clash. It is safe for sprints, but doing the same for purchases could spend points twice, so it needs its own design. The other items do not touch this stage.

## Known limits, accepted

- Two devices that both buy something before syncing: the cloud's copy wins. The other item is gone and its points are back; the losing save is kept as a collision backup.
- Two devices that both change the look, the theme or the skin tone before syncing also clash, as the theme does today. **A clash replaces everything this device has not yet synced,** not only the look; the backup holds it. Decorating makes this a little more likely.
- A purchase made in the same instant that the cloud brings other purchases, or replaces the whole save, can be lost. Its points come back with it.
- An older backup restored on one device, while another device buys offline, can leave more spent than earned. The balance then shows 0, the item is kept, and new points cover the gap first.
- The stage 2 limits still hold. When a sprint is lost to a clash, its points are too, so the balance can drop without a purchase.
- If IndexedDB exists but fails to open, sprints cannot be read, so the balance looks lower and Buy refuses. No points are spent.
- A tab on an older cached version of the site cannot write the save after the upgrade to version 25; it asks for a reload, as with every earlier version.
- A mask that has not answered after 8 seconds counts as failed. On a slow connection the message that the color cannot be shown appears and then goes away when the masks arrive. If a repair's new mask takes longer than 8 seconds, the wall shows its original color in between.
- If the chosen skin tone and Brown both never answer, the reader appears after 16 seconds without a skin overlay. The sprint works meanwhile.
- A group whose repairs are finished but could not be shown or saved as shown (a refused save, or every picture failing before the repairs ever played) appears locked in Decorate, with a line saying to come back later. An item already owned in such a group is hidden until the repairs are saved as shown.
- If IndexedDB exists but fails to open, sprints read in that session go to localStorage and could be spent there. Very rare.
- Today in another tab shows the old point total until that tab is shown again; two windows side by side do not update each other. A purchase always reads the save again, so nothing can be overspent.
- A cloud change that reloads the page closes Decorate and drops the item being tried.
- "Spend points" closes the finished sprint, so that sprint cannot be credited again after a sync clash. A clash after an offline sprint and purchase removes both, with one backup; the balance stays consistent.
- For 0.8 seconds after a tap on a color, Buy ignores taps and clicks, also on desktop, and shows nothing for the ignored press. Keyboard presses are never ignored.
- On short phones (about 390 x 664 and smaller) the scroll that brings Buy into view can hide the color just tapped behind the picture.
