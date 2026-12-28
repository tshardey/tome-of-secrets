# Heart of the Library, Stage 2: Reading Sprints — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Start a reading timer in the room, see this month's atmospheres and the reader around it, and be credited once with points and atmosphere days, whatever happens to the page meanwhile.

**Architecture:** One small record in localStorage says a sprint is running; the time is always worked out from its start time. When it ends, one IndexedDB transaction saves the finished sprint and its atmosphere days together, keyed by the sprint's id, so no reload or second tab can credit it twice. A session object owns that record; the room, a small clock, Today and the ＋ sheet only read it.

**Tech Stack:** Jekyll, vanilla ES modules, CSS, Jest + jsdom, Playwright, IndexedDB and localStorage, Supabase Storage for pictures.

**Spec:** `docs/superpowers/specs/2026-12-26-heart-of-the-library-design.md` (step 2 of its "Suggested order"; sections 4, 5, 6, 9 and 10 matter most). Look and motion reference: `docs/superpowers/mockups/heart-of-the-library/index.html`, called "the mockup" below. **Where this plan and the spec differ, this plan wins.** Two spec passages are out of date: all eight atmospheres now have pictures, so nothing is marked "No picture yet", and no atmosphere waits for a repair (the mockup still makes the fire and tea wait).

**Not in this stage:** spending points, wallpaper, rugs and booth leather, the skin tone picker (all stage 3); the clickable map (stage 4); pause, sound, notifications; reading time per book.

## Confirmed by the maintainer

The maintainer answered yes to all ten on 2026-12-27, so each recommended answer below is the decision. *(planner's call)* in the tasks marks these and smaller choices; the smaller ones are still open to change in review.

1. **Should the finished screen leave out "Spend points" until there is something to buy?** Recommended: yes. It shows your point total instead, and stage 3 adds the button.
2. **May the reader stay at the default Brown until stage 3 adds the skin tone picker?** Recommended: yes. The spec puts the picker in Decorate.
3. **May the 14 new prop files join `heart/v1/` under new names, instead of a new `v2` folder?** Recommended: yes. No existing file changes, and a `v2` would make every visitor download about 4 MB again.
4. **Should the garden gnome, moth and painting also appear in the room now, when equipped or displayed?** Recommended: yes. Their art is ready and they use the cat's rule, without its need for the nook.
5. **Should the older room picture on Environment stay for now?** Recommended: yes. The spec allows removing it once all this art is in; do that in its own small PR after you have used the new room.
6. **When a sprint and repair playback meet, should the sprint win?** Recommended: yes. Repairs not yet played wait until the finished screen is closed.
7. **Should the book list put books on an active quest first, then all other unfinished books?** Recommended: yes. "Reading" in the save means every unfinished book, so the plain list may be long.
8. **Is it right that Today and ＋ open the room's setup, rather than starting a sprint at once?** Recommended: yes. One more tap, but no accidental sprints.
9. **May the small clock appear on every section of the character sheet, but not on the separate Rules pages?** Recommended: yes. Those pages do not load the game; the sprint keeps running and is credited when you return.
10. **Is End early fine without an "Are you sure?"?** Recommended: yes. It keeps the minutes and costs only the 5 bonus points.

Still to come: before the stage 2 PR merges the maintainer must approve the upload in Task 7 (14 files, about 0.3 MB).

## Global Constraints

- No art in the repository, which is public: no `.webp`, `.png` or base64 pictures in any commit. (The 1 × 1 test pixel, a byte array in the e2e code, stays.)
- No framework and no build step beyond `node scripts/generate-data.js`.
- Points: **1 per whole minute, plus 5 for finishing**. Ending early keeps the minutes and loses only the 5. Under one minute earns, logs and saves nothing.
- **Points never become dollars, XP or blueprints, or the reverse.** They stay off the ADR-003 pipeline, because that resolves catalog effects into those currencies, and points are a flat timer rule that nothing modifies.
- Lengths are 15, 25, 45 and 60 minutes, 25 by default. No pause, sound or notification.
- Time left always comes from the saved start time and `Date.now()`, never from counting ticks.
- One atmosphere day per buff per local calendar date from sprints. A sprint counts for the day it **started**.
- Every atmosphere shows as soon as it is chosen, whatever has been repaired.
- A sprint never changes a book. Never call `RestorationController.completeRestorationProject`.
- The sprint must work fully when every picture fails to load.
- **Controls in the room sit inside `<form id="character-sheet">`.** Every button needs `type="button"`. No sprint control may have an `id`: the form saves every element with one, and it would reach the cloud save.
- Escape everything that reaches `innerHTML` with `escapeHtml` (book titles are user text), or use `textContent`.
- 44 px targets; phone breakpoint 768 px; existing Dark Academia controls and fonts (Lora, Source Serif Pro). `prefers-reduced-motion` switches everything instantly.
- Run everything in Docker from your own checkout: `docker compose -p <your-project> run --rm dev npm test -- <file>`. Its working directory is `tests/`. Playwright: the same with `npx playwright test e2e/<file>`.
- Each task needs Jest **and** Playwright coverage. Playwright runs on both projects, `chrome` and `phone`, unless a case says otherwise.
- Work on a branch cut from `feature/heart-sprints`. The coordinator merges into it and opens one PR; the maintainer merges that. Never commit to or push `main`. No `Co-Authored-By` trailer.
- A separate reviewer checks each task, and the whole branch before handoff (AGENTS.md).

## Review Focus

The reviewer must try these, and also break the code on purpose (remove a guard, flip a comparison) to prove a test fails.

1. **The sprint is credited twice or never:** two tabs open when it ends, or a reload during the save. Expected: one record, one set of points, one day per buff. *Tasks 1, 3*
2. **The page was closed, the date changed or End of Month ran before it was credited.** Expected: full credit; the day goes to the start date, only for buffs still Active. *Task 3*
3. **A double tap on a button that changes under the finger:** Start reading becomes End early; End early becomes Read again; the ＋ action lands on Start reading. Expected: only the first tap counts (`ui/ignorePointerClicks.js`). Holding Enter must not press the next button either. *Tasks 5, 6*
4. **A repair is waiting or playing when a sprint starts, runs or ends.** Expected: the sprint wins; no repair is marked shown without being seen; the rest play later, once. *Task 5*
5. **An old tab saves over a sprint finished in another tab.** Expected: the sprint and its points survive. *Tasks 1, 3*
6. **Every picture fails, or an atmosphere's picture arrives late.** Expected: setup, clock and finished screen all work. A failed prop never marks the room as missing its art or holds up repairs. *Tasks 4, 5*

## Order, and running workers in parallel

| Wave | Tasks | Why |
|---|---|---|
| 1 | **1**, **2** and **4** together | No shared files |
| 2 | **3**, after 1 and 2 | Uses both |
| 3 | **5** (after 3 and 4) and **6** (after 3), together | No shared files |
| 4 | **7**, after all | Real pictures, upload, whole suite |

- Give each parallel worker its own worktree, branch and Docker project name (`tos-sprint-1`, `tos-sprint-2`, …). The coordinator merges. In a shared checkout only one agent may run git.
- `character-sheet.js` is edited by Tasks 3 and 6 only, and `heart-room.css` by 4 and 5 only. Neither pair runs together.
- **Run only one Playwright container at a time, across all workers.** Several at once caused false `waitForAppReady` timeouts in stage 1. Jest may run in parallel. Only the coordinator runs the whole e2e suite, after each wave.
- `data.json-exports.js` is git-ignored and regenerated when the container starts. After editing JSON in a running container, run `node scripts/generate-data.js` from the repository root.
- Baseline before this stage: Jest 3570 pass, 1 skip on `41843a1` (measured 2026-12-27); e2e about 346 pass, 78 skip (quoted from stage 1, not re-measured).
- Give every worker this document down to "Files", their own task and the spec.

## Files

| File | Responsibility | Task |
|---|---|---|
| `storageKeys.js`, `dataValidator.js`, `dataMigrator.js`, `state.js` (in `assets/js/character-sheet/`) | Schema 24: `readingSprints`, `loggedOn` | 1 |
| `assets/js/character-sheet/persistence.js` | `updateStateKeys`: read, change and write in one transaction | 1 |
| `assets/js/services/atmosphereDays.js` (new) | The one "log a day" rule | 2 |
| `assets/js/controllers/BuffController.js` | The stepper uses that rule | 2 |
| `assets/js/services/sprintRules.js` (new) | Pure: time, minutes, points, balance | 3 |
| `assets/js/services/sprintStore.js` (new) | The two device-only records | 3 |
| `assets/js/services/sprintSession.js` (new) | Start, end, credit and announce a sprint | 3 |
| `assets/js/character-sheet/stateAdapter.js` | Credit a sprint, change its book | 3 |
| `assets/data/heartRoom.json`, `heartRoomViewModel.js`, `HeartRoomScene.js` | Objects in the room | 4 |
| `assets/js/components/SprintPanel.js` (new) | Setup, running and finished screens | 5 |
| `HeartRoomController.js`, `heart.html`, `heart-room.css` | The panel in the room; sprint and playback together | 5 |
| `assets/js/components/SprintClock.js` (new) | Small clock, page title, announcement | 6 |
| Today, the ＋ sheet, `shellNav.js` | Entry points | 6 |

---

### Task 1: Save format 24, and a write that cannot lose another tab's sprint

**Files:**
- Modify: `assets/js/character-sheet/storageKeys.js`, `dataValidator.js`, `dataMigrator.js`, `state.js` (`loadState`'s last loop and `saveState`'s skip), `persistence.js`
- Modify: `tests/restoration.test.js:40`, `tests/claimedCountries.test.js:21-22` and `tests/dataValidation.test.js:543-544` (all three pin version 23), `tests/statePersistence.test.js:108-110` (leave out the new key). `tests/questListStatus.test.js` uses the version too; it should pass unchanged.
- Test: `tests/readingSprints.test.js`, `tests/e2e/sprint-save.spec.js` (both new)

**Interfaces — Produces:**
- `STORAGE_KEYS.READING_SPRINTS = 'readingSprints'`, in `CHARACTER_STATE_KEYS` **and** `LARGE_STATE_KEYS` (so it lives in IndexedDB); default `[]`
- `STORAGE_KEYS.RUNNING_SPRINT = 'runningSprint'` and `STORAGE_KEYS.SPRINT_SETUP = 'sprintSetup'`, in **neither** list: device-only and never synced
- `validateReadingSprints(raw): ReadingSprint[]`, exported from `dataValidator.js`
- `atmosphericBuffs[id].loggedOn: string[]`, kept by `validateAtmosphericBuffs`: valid `YYYY-MM-DD` strings (`isIsoDate` in `services/FundLedgerService.js`), unique, sorted; `[]` when absent
- `migrateToVersion24(state)`; `SCHEMA_VERSION = 24`
- `updateStateKeys(defaults, update, suppressEvents = false): Promise<{ ok: boolean, values: Object | null }>` in `persistence.js`

```js
/** @typedef {Object} ReadingSprint
 *  id: string            startedAt: ISO string     plannedMinutes: positive integer
 *  minutes: integer from 1 to plannedMinutes        finished: boolean
 *  points: integer >= 0  atmospheres: string[] (unique buff ids the player chose)
 *  bookId: string|null   bookTitle: string|null */
```

The validator drops an entry with no `id`, a bad `startedAt`, or `minutes` or `plannedMinutes` out of range; it keeps the first of two with one id, and any unknown book or buff id.

- [ ] **Step 1: Write the failing Jest tests** in `readingSprints.test.js`.

```js
const SPRINT = { id: 's1', startedAt: '2026-12-27T18:00:00.000Z', plannedMinutes: 25, minutes: 25,
    finished: true, points: 30, atmospheres: ['the-cozy-hearth'], bookId: 'b1', bookTitle: 'The Star Garden' };
test('a good sprint is unchanged, also with no book or a deleted one', () => {
    const list = [SPRINT, { ...SPRINT, id: 's2', bookId: null, bookTitle: null }, { ...SPRINT, id: 's3', bookId: 'gone' }];
    expect(validateReadingSprints(list)).toEqual(list);
});
test('bad entries are dropped and good ones kept', () => {
    expect(validateReadingSprints([SPRINT, null, { ...SPRINT }, { ...SPRINT, id: 'x', startedAt: 'soon' },
        { ...SPRINT, id: 'y', minutes: 0 }, { ...SPRINT, id: 'z', minutes: 26 }])).toEqual([SPRINT]);
    expect(validateReadingSprints('no')).toEqual([]);
});
test('loggedOn survives validation; bad and repeated dates go', () => {
    const buffs = { 'the-cozy-hearth': { daysUsed: 3, isActive: true, loggedOn: ['2026-12-27', 'x', '2026-12-26', '2026-12-27'] } };
    expect(validateCharacterState({ atmosphericBuffs: buffs }).atmosphericBuffs['the-cozy-hearth'])
        .toEqual({ daysUsed: 3, isActive: true, loggedOn: ['2026-12-26', '2026-12-27'] });
});
test('a version 23 save gains both fields and loses nothing', () => { /* migrateToVersion24 on
    { atmosphericBuffs: { a: { daysUsed: 4, isActive: true } }, roomDecor } → a keeps 4 and true and gains
    loggedOn [], readingSprints is [], roomDecor is unchanged; running it twice gives the same result */ });
test('both survive a cloud round trip', () => { /* as roomDecor.test.js does */ });
test('the bulk save never writes readingSprints', async () => { /* stored [SPRINT], RAM [] →
    after saveState(form) the stored value is still [SPRINT] */ });
test('loading keeps a sprint stored after this tab read its copy', async () => { /* store [SPRINT] while
    loadState() is waiting on a later key; afterwards storage and characterState both hold it */ });
test('updateStateKeys changes several keys, announces each and returns the new values', async () => { /* */ });
test('updateStateKeys writes nothing when update returns null, or when the schema gate is closed', async () => {
    /* null → { ok: true, values: the stored ones }, no event. Gate closed → { ok: false, values: null } */ });
```

- [ ] **Step 2: Run** `npm test -- readingSprints.test.js`. Expected: FAIL, `validateReadingSprints` is not exported.
- [ ] **Step 3: Implement `updateStateKeys`.** `defaults` maps each key to its default. `update(values)` is synchronous and returns an object with only the changed keys, or `null`. Everything between read and write must happen inside IndexedDB callbacks: an `await` there closes the transaction.

```js
export async function updateStateKeys(defaults, update, suppressEvents = false) {
    if (!canWriteSave()) return { ok: false, values: null };
    const keys = Object.keys(defaults);
    let db = null;
    if (isIndexedDBAvailable()) {
        try { db = await openDB(); } catch (error) { console.warn('IndexedDB unavailable, using localStorage.', error); }
    }
    let values = null;
    let changed = null;
    if (!db) {
        values = Object.fromEntries(keys.map((key) => [key, safeGetJSON(key, defaults[key])]));
        changed = update(values);
        // In the order `update` lists them, so its caller decides what a half-finished write leaves.
        for (const key of Object.keys(changed || {})) {
            if (!safeSetJSON(key, changed[key], true)) return { ok: false, values: null };
        }
    } else {
        try {
            await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                const store = tx.objectStore(STORE_NAME);
                const found = {};
                let left = keys.length;
                tx.oncomplete = resolve;           // committed, not only requested
                tx.onabort = tx.onerror = () => reject(tx.error || new Error('IndexedDB update failed.'));
                keys.forEach((key) => {
                    const request = store.get(key);
                    request.onsuccess = () => {
                        found[key] = request.result === undefined ? safeGetJSON(key, defaults[key]) : request.result;
                        left -= 1;
                        if (left > 0) return;
                        try {
                            values = found;
                            changed = update(found);
                            Object.entries(changed || {}).forEach(([k, value]) => store.put(value, k));
                        } catch (error) { console.error(error); tx.abort(); }
                    };
                });
            });
        } catch (error) {
            console.error('Failed to update the save.', error);
            return { ok: false, values: null };
        }
        Object.keys(changed || {}).forEach((key) => safeRemoveJSON(key)); // a leftover pre-IndexedDB copy
    }
    if (!suppressEvents) Object.keys(changed || {}).forEach((key) => announceStateKey(db ? 'indexedDB' : 'localStorage', key));
    return { ok: true, values: { ...values, ...(changed || {}) } };
}
```

- [ ] **Step 4: Implement the rest,** following `roomDecor` at every place it appears (`git grep -n "ROOM_DECOR\|RoomDecor"`), including the `loadAndMigrateState` list and the "Version 24" line in the validator's version comment. In `saveState`, skip `READING_SPRINTS`. In `loadState`'s last loop, which today **always rewrites every large key from memory**, handle `READING_SPRINTS` apart: call `updateStateKeys` with an update that validates the *stored* value and returns `null` when nothing changed, then copy the returned value into `characterState`.
- [ ] **Step 5: Write the browser tests** in `sprint-save.spec.js`. jsdom has no IndexedDB, so only these prove the transaction. Import the site's modules with `page.evaluate(() => import('/assets/js/character-sheet/persistence.js'))`.
  - An existing version 23 save with two buffs opens, is stored as version 24, and keeps its days and Active flags after a reload.
  - Two tabs of one context each append 20 entries with `updateStateKeys` at the same time: all 40 are stored.
  - An `update` that throws leaves both keys as they were and returns `ok: false`.
  - Tab B is open on Today; tab A stores a sprint; tab B saves the sheet (submit the form): the sprint is still stored.
- [ ] **Step 6: Set the three pinned versions to 24, then run** `npm test`, and `npx playwright test e2e/sprint-save.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: save format for reading sprints and logged atmosphere days (schema v24)`

**Accept when:** the 40-entry test fails if `updateStateKeys` is replaced by `getStateKey` followed by `setStateKey`, and passes as written. No Supabase migration is needed: the server stores each state key as an opaque part.

---

### Task 2: One rule for logging an atmosphere day

**Files:**
- Create: `assets/js/services/atmosphereDays.js`
- Modify: `assets/js/controllers/BuffController.js` (`handleAtmosphericStep`)
- Test: `tests/atmosphereDays.test.js` (new), `tests/controllers.test.js` ("BuffController steppers"), `tests/endOfMonthDates.test.js` (new), `tests/e2e/today.spec.js`

**Every writer of `atmosphericBuffs` today**, all through `stateAdapter.updateAtmosphericBuff`:

| Writer | Writes | Change |
|---|---|---|
| `BuffController.handleAtmosphericStep` | `daysUsed` ± 1 | Uses the shared rule |
| `BuffController.handleAtmosphericBuffToggle` | `isActive` | None |
| `AtmosphericBuffDeckController.handleActivateBuff` | `isActive: true` | None |
| `EndOfMonthController` | `daysUsed: 0`, `isActive` | None: it merges fields, so `loggedOn` survives. Pin that with a test. |
| `dataMigrator` (old saves), `state.js`, `saveSnapshot.js` | Whole value | None here (Task 1) |

**Interfaces — Produces:**
- `logAtmosphereDay(entry, date, { repeat = false } = {}): { entry, outcome: 'logged' | 'already' | 'full' }`, pure. `entry` is `{ daysUsed, isActive, loggedOn }` and may be `undefined` or lack `loggedOn`; the input is not changed.
  - Without `repeat` (a sprint): when `loggedOn` has the date, `'already'` and no day.
  - With `repeat` (the ＋ button): always adds a day, and the date if missing.
  - At 31 days (`STEPPER_MAX` in `ui/Stepper.js`): `'full'`, no day, but the date is recorded.
  - Never changes `isActive`. Keeps the 62 most recent dates, plus the date being logged if it is older than those (a count, not a distance: a wrong future date from a bad device clock then takes one place and cannot drop real dates). Throws a `TypeError` if `date` is not in `YYYY-MM-DD` form, so callers check it first.
- `BuffController`: ＋ uses `repeat: true` with `todayIsoDate()` (`services/FundLedgerService.js`, the local date). − keeps today's arithmetic and leaves `loggedOn` alone.

- [ ] **Step 1: Write the failing tests.**

```js
const DAY = '2026-12-27';
test('the first sprint of a day adds one day and the date', () => {
    expect(logAtmosphereDay({ daysUsed: 4, isActive: true, loggedOn: ['2026-12-26'] }, DAY))
        .toEqual({ outcome: 'logged', entry: { daysUsed: 5, isActive: true, loggedOn: ['2026-12-26', DAY] } });
});
test('a second sprint the same day adds nothing', () => { /* 'already', entry equal to the input */ });
test('＋ counts every tap but keeps the date once', () => { /* repeat twice: +2 days, one date */ });
test('＋ then a sprint is one day', () => { /* repeat, then not: 'already', daysUsed 1 */ });
test('a sprint credited late is still checked against its own date', () => { /* loggedOn has 26 and 27;
    logging the 26th gives 'already' */ });
test('31 days is the most', () => { /* 'full', daysUsed 31, date recorded */ });
test('only the 62 most recent dates are kept, plus the one being logged', () => { /* */ });
test('a buff with no entry starts from zero and stays inactive', () => { /* undefined → 1 day, isActive false */ });
// controllers.test.js
it('+ records today; − leaves the dates alone', () => { /* fake time 23:30 local: the local date, not the UTC one */ });
// endOfMonthDates.test.js: run EndOfMonthController for real
test('End of Month resets the count and keeps the dates', () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- atmosphereDays controllers endOfMonthDates`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Compare dates as local calendar days built from the string's parts, not with `new Date('YYYY-MM-DD')`, which is UTC.
- [ ] **Step 4: Run them again.** Expected: PASS, including every existing stepper test.
- [ ] **Step 5: Extend `today.spec.js`:** ＋ on Today twice, then − once: the count shows 1 and the stored `loggedOn` holds today once. The same row on Environment shows the same count. (The reload check belongs to Task 3: this branch lacks Task 1's validator.)
- [ ] **Step 6: Commit:** `feat: one shared rule for logging an atmosphere day`

**Accept when:** nothing outside `atmosphereDays.js` adds one to `daysUsed`.

---

### Task 3: The sprint itself

**Files:**
- Create: `assets/js/services/sprintRules.js`, `sprintStore.js`, `sprintSession.js`
- Modify: `assets/js/config/gameConfig.js`, `assets/js/character-sheet/stateAdapter.js`, `assets/js/character-sheet.js` (create the session once, before the controllers, and add it to `dependencies` as `sprintSession`)
- Test: `tests/sprintRules.test.js`, `tests/sprintSession.test.js`, `tests/e2e/sprint-session.spec.js` (all new)

**Interfaces:**
- Consumes: Task 1's `updateStateKeys`, keys, `ReadingSprint` and `validateReadingSprints`; Task 2's `logAtmosphereDay`
- Produces, in `GAME_CONFIG`: `sprints: { lengths: [15, 25, 45, 60], defaultLength: 25, pointsPerMinute: 1, finishBonus: 5 }`
- Produces, in `sprintRules.js` (pure):
  - `sprintProgress(running, nowMs): { ended: boolean, finished: boolean, minutes: number, secondsLeft: number }`. Elapsed time is clamped between 0 and the planned length, so a clock set back cannot give a negative time or extra minutes. `secondsLeft` rounds up. `ended` is true when `endedAt` is set or the time is up; `finished` only when the full length passed.
  - `sprintPoints(minutes, finished): number`, 0 under one minute; `pointBalance(sprints): number`; `formatClock(seconds): string` (`'25:00'`, `'0:09'`, `'60:00'`)
- Produces, in `stateAdapter.js`:
  - `getReadingSprints(): ReadingSprint[]`; `getPointBalance(): number`
  - `creditSprint(sprint: ReadingSprint, { date: string, forcedBuffIds: string[] }): Promise<{ ok: true, credited: boolean, logged: string[], already: string[], full: string[], inactive: string[] } | { ok: false }>`
  - `setSprintBook(sprintId, { id, title } | null): Promise<boolean>`
  - `reloadSprintData(): Promise<void>`, which re-reads `readingSprints` and `atmosphericBuffs` from storage into memory and emits both events
  - `STATE_EVENTS.READING_SPRINTS_CHANGED = 'readingSprintsChanged'`
- Produces, in `sprintSession.js`: `createSprintSession({ stateAdapter, getForcedBuffIds: () => string[], now = Date.now }): SprintSession`

```js
session.snapshot()  // { phase, running, secondsLeft, setup }
//   phase: 'setup' | 'running' | 'saving' | 'unsaved' | 'finished'
//   running: RunningSprint | null, below
//   setup: { plannedMinutes, atmospheres: string[], bookId: string|null }, the last choices on this device
session.saveSetup(partial): void
session.start({ plannedMinutes, atmospheres, book }): { ok: true } | { ok: false, reason: 'running' | 'storage' }
session.endEarly(): Promise<void>
session.retry(): Promise<void>           // from 'unsaved'
session.setBook(book | null): Promise<boolean>   // finished sprints only
session.dismiss(): void                  // finished → setup
session.subscribe((snapshot) => void): () => void   // on a phase change, a new second or saved setup
session.destroy(): void

// localStorage 'runningSprint'
/** RunningSprint: { id, startedAt: ISO, date: 'YYYY-MM-DD', plannedMinutes, atmospheres, bookId, bookTitle,
 *    endedAt: ISO | null,
 *    result: null | { minutes, finished, points, logged, already, full, inactive } }
 *  `date` is the local start date, fixed at the start, so a time zone change cannot move it.
 *  In `result`, the four lists are null when another tab credited the sprint and its lists are unknown. */
```

**Behavior the tests and spec fix:**
- `start` reads storage first and refuses when a sprint with no `result` is there. It replaces a finished one. A failed write gives `'storage'` and starts nothing. Make ids with the adapter's `_generateId` pattern: `crypto.randomUUID` is missing on plain-HTTP pages.
- `endEarly` writes `endedAt` first and then credits, so a reload in between keeps the right minutes. After the time is up it counts as finished.
- Crediting runs when the time is up or `endedAt` is set: on a timer check every 250 ms while running, on `visibilitychange`, `pageshow` and `focus`, and once at creation (the page was closed). One attempt at a time per tab. A `false` result gives phase `'unsaved'` and keeps the record; the next visit, `retry()` or a return to the tab tries again.
- Under one minute, nothing is credited or saved; `result` has 0 minutes, 0 points and empty lists.
- `creditSprint` is one `updateStateKeys` call over `atmosphericBuffs` and `readingSprints`. If the stored list already has the id, it changes nothing and returns `credited: false`. Otherwise, for each chosen buff: neither stored `isActive` nor in `forcedBuffIds` → `inactive`, no day and no date; else `logAtmosphereDay(entry, date)`. List `atmosphericBuffs` before `readingSprints` in the returned object: without IndexedDB they are written in that order, and a retry is then safe.
- After the commit, `creditSprint` calls `reloadSprintData()`, which reads both keys again instead of using the transaction's values. A stepper tap or End of Month in the same instant is then never undone in memory.
- The tab that credited writes `result` with its lists. A tab told `credited: false` reads the record again and writes a result (lists `null`) only if there still is none.
- A `storage` event for `runningSprint` updates the other tab; when the event brings a `result`, that tab also calls `reloadSprintData()`, so its next save does not put old atmosphere days back.
- `sprintStore.js` treats an unreadable or incomplete record as none.
- `getForcedBuffIds` comes from `ui.buildAtmosphereRows()`: the `key` of rows with `isGroveBuff`.

- [ ] **Step 1: Write the failing tests** with `jest.useFakeTimers()` and `jest.setSystemTime`. Two adapters with separate state objects stand in for two tabs.

```js
test.each([[25, true, 30], [60, true, 65], [24, false, 24], [1, false, 1], [0, false, 0]])(
    '%i minutes, finished %s: %i points', (minutes, finished, points) => expect(sprintPoints(minutes, finished)).toBe(points));
test('ending at 0:59 earns, logs and saves nothing; at 1:00 it earns 1 and logs', async () => { /* */ });
test('a clock set back shows the full time, never more, and earns nothing yet', () => { /* */ });
test('a reload at 10 minutes shows 15:00 left', () => { /* new session over the same storage */ });
test('a sprint that ended while the page was closed is credited in full, for its start date', async () => {
    // start 25 minutes on Dec 26 at 20:00; the next session is created on Dec 28
    // → 30 points, loggedOn ['2026-12-26']
});
test('started 23:50, finished 00:15: the day is the first one', async () => { /* */ });
test('End of Month in between: the day goes to the new count, and only for a buff still Active', async () => {
    // two chosen; after the reset one is active again → it has daysUsed 1; the other is in `inactive`,
    // with daysUsed 0 and no date
});
test('a buff forced on by Grove Tender counts though its flag is off', async () => { /* */ });
test('two tabs reach zero together: one sprint, 30 points, one day', async () => { /* */ });
test('a second tab cannot start while one runs, and shows the same sprint', () => { /* */ });
test('a reload between End early and the save keeps the minutes', async () => { /* endedAt set, no result */ });
test('a refused save keeps the sprint and a retry credits it once', async () => { /* phase 'unsaved', then 'finished' */ });
test('a refused start leaves the phase at setup', () => { /* setItem throws → reason 'storage' */ });
test('＋ today, then a sprint: no second day, and `already` names the buff', async () => { /* */ });
test('changing the book on the finished sprint changes the saved record and no points', async () => { /* book, then null */ });
test('the title stays when the book is deleted later', () => { /* */ });
test('a broken runningSprint record is ignored', () => { /* '{', '[]', no startedAt */ });
test('setup choices are remembered on this device and are in no cloud snapshot', async () => { /* buildLocalSnapshot
    has neither runningSprint nor sprintSetup */ });
test('a finished sprint changes no dollars, XP or blueprints', async () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- sprintRules sprintSession`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** the four modules' interfaces and the wiring.
- [ ] **Step 4: Run them again, then** `npm test`. Expected: PASS.
- [ ] **Step 5: Write the browser tests.** There is no screen yet, so start a sprint by writing a `runningSprint` record whose `startedAt` lies in the past, relative to the page's own `Date.now()`.
  - Opening the sheet with an expired sprint credits it: the sprint is stored in IndexedDB, and Today's atmosphere row shows one more day.
  - Two tabs open on one running sprint, both clocks moved past the end (`page.clock.install()` before the first `goto`, then `page.clock.fastForward`): one stored sprint, one day. Then save the sheet in the tab that did not credit it: the day and the sprint are still there.
  - Reload right after the end, several times: still one sprint.
  - ＋ on Today, reload, then credit a sprint for that buff: the day is not added twice.
- [ ] **Step 6: Run** `npx playwright test e2e/sprint-session.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: reading sprints that survive reloads and are credited once`

**Accept when:** removing the "already has this id" check, or the re-read after the commit, makes a named test fail.

---

### Task 4: The reader, the atmospheres and the item props in the picture

**Files:**
- Modify: `assets/data/heartRoom.json`, `assets/js/viewModels/heartRoomViewModel.js`, `assets/js/components/HeartRoomScene.js` (and its header comment, which is the contract with the stylesheet), `assets/css/heart-room.css`
- Create: `tests/e2e/helpers/heartRoom.js`, moving `serveArt`, `PIXEL` and `seed` out of `tests/e2e/heart-room.spec.js`; give `seed` an optional `extra` object of further storage keys
- Test: `tests/heartRoomViewModel.test.js`, `tests/heartRoomScene.test.js`, `tests/heartRoomController.test.js` (its two `catAwake` assertions), `tests/e2e/heart-room.spec.js`

**Interfaces — Produces:**
- `heartRoom.figures`: these positions, `[left, top, width, height]` in percent. They come from the export reports and match every picture's proportions. **Do not take the mockup's** for `fire`, `candle`, `tea` and `music`: those pictures were cut again.

```json
{
  "reader": [44.242, 43.283, 7.507, 13.785], "reader-shadow": [43.692, 42.916, 8.397, 14.544],
  "reader-toe": [49.526, 56.545, 0.785, 0.419], "skin-brown": [46.465, 44.721, 4.185, 5.807],
  "cat": [52.952, 49.979, 3.819, 2.302], "cat-shadow": [52.455, 49.456, 4.735, 3.27],
  "cat-awake": [53.135, 49.534, 3.636, 2.668], "cat-awake-shadow": [52.612, 49.064, 4.604, 3.662],
  "fire": [28.662, 54.688, 3.662, 5.357],
  "candle": [44.399, 37.031, 11.222, 4.578], "candle-shadow": [44.32, 38.208, 11.614, 3.819],
  "tea": [48.27, 58.167, 3.662, 1.936], "tea-shadow": [48.035, 57.617, 4.342, 2.982],
  "music": [58.759, 52.699, 4.708, 11.196], "music-shadow": [58.21, 52.176, 5.807, 11.98],
  "excavation": [35.678, 47.799, 6.618, 12.32], "excavation-shadow": [35.102, 47.302, 7.874, 13.445],
  "nature": [22.599, 61.584, 12.111, 11.196], "nature-shadow": [21.945, 60.8, 13.393, 12.687],
  "wanderer": [52.654, 59.675, 6.984, 8.527], "wanderer-shadow": [51.948, 59.047, 8.318, 9.6],
  "clouds": [37.408, 57.924, 11.122, 16.051], "clouds-shadow": [36.088, 56.254, 13.573, 19.148],
  "painting": [25.241, 27.396, 6.513, 9.129], "painting-shadow": [24.534, 26.821, 7.847, 10.359],
  "gnome": [48.762, 35.086, 2.982, 6.592], "gnome-shadow": [48.029, 34.563, 4.264, 7.847],
  "moth": [60.009, 62.63, 3.557, 3.704], "moth-shadow": [60.427, 62.839, 2.699, 2.741]
}
```

- `heartRoom.objects`: an array in paint order, back to front, `{ id, files, buff? | item? }`. `files` lists the picture and, if it has one, its shadow. The order is the one the approved contact sheets used:

| `id` | Shown for |
|---|---|
| `painting` | item `Gilded Painting` |
| `gnome` | item `Garden Gnome` |
| `excavation` | buff `the-excavation` |
| `fire` (no shadow) | buff `the-cozy-hearth` |
| `candle` | buff `the-candlight-study` (the save's own spelling) |
| `reader` (files `reader-shadow`, `reader`, `skin-brown`) | a sprint |
| `reader-toe` (no shadow) | the reader, while the nook is not repaired |
| `cat` / `cat-awake` | item `Tome-Bound Cat`, once the nook is repaired |
| `tea` | buff `the-herbalists-nook` |
| `music` | buff `the-soundscape-spire` |
| `clouds` | buff `head-in-the-clouds` |
| `nature` | buff `the-soaking-in-nature` |
| `wanderer` | buff `the-wanderers-path` |
| `moth` | item `Mystical Moth` |

- `heartRoom.effects`, from the mockup's `PROP`, in the 640-unit space: `fire` has embers `[196, 368, 24, 24]` and `[212, 392, 52, 24]` (cx, cy, rx, ry); `candle` has embers `[295, 247, 20, 20]` and `[344, 247, 20, 20]`; `tea` has steam at `[310, 370]`; `music` has notes at `[377, 338]`, scale `0.42`.
- `createHeartRoomViewModel({ …as today, atmospheres = [], reader = null })`, where `reader` is `null`, `'reading'` or `'finished'`. It returns `objects: Set<string>` **in place of** `catAwake`. The cat is `cat` while `reader === 'reading'`, else `cat-awake`.
- `scene.show(view)` draws `view.objects` and accepts `view.selectable` (default `true`). When `false`, the outlines take no pointer events and leave the tab order and the accessibility tree.

**Behavior:**
- One flat list of images inside `.heart-cam`, where `.heart-cat` is today: **all shadows first, then the pictures**, each `img.heart-object[data-object]`. Shadows are first so that the armchair's falls behind the cleaning box, as in the approved sheets.
- A picture is requested the first time its object is shown, and fades in (0.8 s) once loaded. A failed one stays hidden and is tried again on the next `show()`. It never sets `heart-frame--no-art`, never delays `show()` and does not affect `hasLoaded`.
- Effects are SVG groups under the outlines, `aria-hidden`, present only while their object is shown **and its picture loaded**, so no steam rises from a missing teapot. Animations are the mockup's `.steam` and `.flame`; none under reduced motion.
- `.sunny` warms every object, not only the cat.

- [ ] **Step 1: Write the failing tests.**

```js
test('every buff has exactly one object, and every object a place', () => { /* the ids of atmosphericBuffs equal the
    objects' `buff` values, sorted; each `item` is a key of allItems; each file is a key of heartRoom.figures */ });
test('a chosen atmosphere shows in the ruined room', () => {
    expect([...model({ completed: [], shown: [], atmospheres: ['the-cozy-hearth', 'the-herbalists-nook'] }).objects].sort())
        .toEqual(['fire', 'tea']);
});
test('the reader comes with a sprint; the toe only before the nook is repaired', () => { /* */ });
test('the cat sleeps while you read and wakes when it ends', () => { /* 'reading' → cat; 'finished' and null → cat-awake;
    without the nook neither */ });
test('gnome, moth and painting follow the item, not the repairs', () => { /* */ });
test('an unknown atmosphere id is ignored', () => { /* */ });
// heartRoomScene.test.js
test('shadows are painted before every picture, and pictures in data order', async () => { /* */ });
test('an object is requested only once it is shown', async () => { /* no 'fire.webp' in any src before */ });
test('a missing prop marks nothing, blocks nothing and is tried again', async () => { /* no heart-frame--no-art; hasLoaded(['desk'])
    still true; show() resolves; the next show() sets src again */ });
test('steam waits for the teapot', async () => { /* */ });
test('selectable: false takes the outlines out of the tab order, and back', async () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- heartRoom`. Expected: FAIL.
- [ ] **Step 3: Implement,** then update the scene's header comment and the CSS.
- [ ] **Step 4: Run** `npm test -- heartRoom dataContracts` and `npm run validate-data`. Expected: PASS.
- [ ] **Step 5: Add browser tests** to `heart-room.spec.js`:
  - With the gnome displayed and the painting equipped, both appear (opacity 1) in the ruined room, and `moth.webp` is never requested.
  - With `gnome.webp` aborted, the no-picture message stays hidden, and a waiting repair plays and is recorded.
- [ ] **Step 6: Run** `npx playwright test e2e/heart-room.spec.js`. Expected: PASS, with no other change to stage 1's cases.
- [ ] **Step 7: Commit:** `feat: reader, atmospheres and item props in the Heart room`

**Accept when:** all stage 1 playback tests still pass. How it looks is judged in Task 7.

---

### Task 5: Reading in the room

**Files:**
- Create: `assets/js/components/SprintPanel.js`
- Modify: `_includes/character-sheet/tabs/heart.html`, `assets/css/heart-room.css`, `assets/js/controllers/HeartRoomController.js`
- Test: `tests/sprintPanel.test.js`, `tests/e2e/heart-sprint.spec.js` (both new), `tests/heartRoomController.test.js`

**Interfaces:**
- Consumes: `dependencies.sprintSession` (Task 3, including `RunningSprint`), `dependencies.ui.buildAtmosphereRows()`, `stateAdapter.getPointBalance()`, `getBooksByStatus('reading')`, `isBookOnActiveQuest(book)`, `ignorePointerClicks()`; Task 4's `atmospheres`, `reader` and `selectable`
- Produces: `createSprintPanel({ root, session, getAtmospheres, getBooks, getBalance }): { render(), focusHeading(), destroy() }`, where `getAtmospheres(): [{ id, name, description, loggedToday }]` and `getBooks(): [{ id, title, onQuest }]`
- Produces markup: `<section data-heart="sprint">` first in `.heart-room__side`, holding `<h3 data-sprint="heading" tabindex="-1">`. Everything else in the room that hides during a sprint sits in elements marked `data-heart-rest`.

**Setup screen**
- Heading **Read here**. Four length buttons with `aria-pressed`.
- **This month's atmospheres:** rows from `buildAtmosphereRows()` that are `isActive` and neither `isTrackableItem` nor `isModifierItem`. Each is a full-width button with `aria-pressed`, its name, and `Already logged today` or its description from `atmosphericBuffs.json`. Two or three are usual, so they are plain stacked rows; all eight must also fit without scrolling sideways.
- None active: `No atmospheres active this month.` with the link **Draw a card ›** (`href="#quests" data-quick-action="draw-quest"`).
- Nothing is chosen the first time *(planner's call: preselecting would log things you did not do)*. Later the last choices return, minus buffs no longer active.
- **What are you reading?** is a native `<select>` inside its `<label>`, with **No book** first, then the groups "On a quest" and "Other unfinished books" (leave out an empty group). It starts on the last book used if that is still unfinished. With no unfinished books it is hidden.
- **Start reading** (primary), then `N points saved`.

**Running screen:** the clock (`role="timer"`, `aria-live="off"`), `Enjoy your book.` and **End early**. Everything marked `data-heart-rest` is hidden: the project list, the theme switch, Look closer and Skip. The site's own header and navigation stay *(planner's call)*, since the sprint follows you to other sections.

**Finished screen**
- `You read for 25 minutes` (or `1 minute`), `+30 points`, and `25 for time, 5 for finishing.` (when ended early, `One for each minute.`). Under a minute: `Sprint ended`, and `Less than a minute, so nothing was logged.`
- `Logged for today: …`, or `Logged for Dec 26: …` when the sprint's `date` is not today. Then, only for non-empty lists: `Already logged that day: …`, `Already at 31 days: …`, `No longer active: …`. Show no lists when they are `null`.
- The book choice again, unless nothing was saved. Then **Read again** and `N points saved`. No Spend points button in this stage.
- Phase `'saving'`: `Saving your sprint…`. Phase `'unsaved'`: `Your sprint is finished but could not be saved yet.` with **Try again**.

**Sprint and playback together** (all in `HeartRoomController`)
- **The sprint wins.** `play()` returns at once unless the phase is `'setup'`. A repair finished meanwhile stays `waiting` and is not marked shown.
- Starting a sprint during playback calls `stopPlayback()` and clears `playing`. A repair already marked shown stays shown; the others wait. Then the camera goes to `nook`.
- While the phase is not `'setup'`: `selectable: false`, camera `nook`, reader visible.
- **Read again** dismisses the finished sprint, returns the camera to `room` and plays waiting repairs. Leaving the section dismisses it too, but only when the finished screen was on show; a reload keeps it.
- Choosing an atmosphere draws the scene at once, even during playback, as the theme switch already does.
- Entering the section with a sprint running goes straight to `nook`, with no playback.
- During `'setup'` the room shows the chosen atmospheres; afterwards, the sprint's own.

**Taps, focus and redraws**
- Call `ignorePointerClicks()` after Start reading, End early, Read again and Try again, and when the timer itself changes the screen while the room is visible.
- After each screen change caused by the player, focus goes to the heading, never to the next button, so a held Enter cannot press it. When the timer ends the sprint, move focus only if it was inside the panel.
- Each second changes only the clock's text; redrawing the panel would drop focus.
- On the phone, bring the panel's heading below the pinned picture when the screen changes.
- `start()` refused for `'storage'`: `toast.error("The sprint couldn't start: this browser's storage is full.")`. For `'running'`: show the running sprint.

- [ ] **Step 1: Write the failing tests** with a fake session in `sprintPanel.test.js` and the real one in the controller tests.

```js
test('offers only active buffs, with Grove Tender’s and without item rows', () => { /* */ });
test('none active: a link to the decks, and Start still works', () => { /* */ });
test('remembered choices drop a buff no longer active and a finished book', () => { /* */ });
test('no unfinished books hides the book choice; a title with <b> stays text', () => { /* */ });
test('no control has an id, and every button has type="button"', () => { /* in all five phases */ });
test('a tick changes the clock text and replaces no element', () => { /* same button node before and after */ });
test('finished: minutes, points, each non-empty list, the book, the balance', () => { /* */ });
test('credited by another tab: no lists', () => { /* */ });
// heartRoomController.test.js
test('starting a sprint during playback keeps the unplayed repair for later', async () => {
    complete(DESK, NOOK); await openAtRest(); await advance(1100);   // DESK is marked and fading
    clickStart(); await runPlayback();
    expect(shown()).toEqual([DESK]); expect(camerasSeen().at(-1)).toBe('nook');
    endEarly(); clickReadAgain(); await runPlayback();
    expect(shown()).toEqual([DESK, NOOK]);
});
test('a repair finished during a sprint waits, unmarked', async () => { /* */ });
test('opening the room mid-sprint plays nothing and looks at the nook', async () => { /* */ });
test('leaving closes a finished sprint; a reload does not', async () => { /* */ });
test('choosing an atmosphere draws it at once, also during playback', async () => { /* and no repair is shown early */ });
test('with no pictures the whole sprint works', async () => { /* picturesFail: start, end early, finished screen */ });
```

- [ ] **Step 2: Run** `npm test -- sprintPanel heartRoomController`. Expected: FAIL.
- [ ] **Step 3: Implement** the markup, panel, controller rules and styles.
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Write the browser tests** in `heart-sprint.spec.js`, with `page.clock.install()` before the first `goto` and `serveArt` from the helper. If the faked clock does not survive a reload or a closed page, write `startedAt` into the stored `runningSprint` instead, relative to the page's `Date.now()`.
  - Choose 15 minutes, two atmospheres and a book; both props appear before starting; start; the project list is hidden and the cat asleep; move the clock 15 minutes: `+20 points`, both days logged, the book named; the record is in IndexedDB.
  - Reload 5 minutes in: `10:00` left, same props, no Skip button.
  - Close the page mid-sprint and open the room after its end: the finished screen, credited in full.
  - Start at 23:50, finish after midnight: `Logged for <the first date>`.
  - End of Month during a sprint (the real button, from another section): the day lands on the new count for a buff still active, and `No longer active` names the other.
  - Two tabs: the second shows the same clock; ending in one shows the finished screen in both; one sprint is stored.
  - `dblclick` on Start reading: still running. `dblclick` on End early: still on the finished screen. Hold Enter on Start (`keyboard.down` twice): still running.
  - All pictures aborted: the whole flow works.
  - Two repairs waiting: Skip is offered; Start wins; after Read again the rest play once.
  - The keyboard alone sets up, starts, ends and closes a sprint, with visible focus. `chrome` only.
  - Reduced motion: camera, props and steam have no animation.
  - Submit the sheet with the panel open: the stored `characterSheet` record has no sprint field.
  - `phone`: all controls at least 44 px; no sideways overflow with all eight buffs active; End early visible without scrolling at 390 × 844.
- [ ] **Step 6: Run** `npx playwright test e2e/heart-sprint.spec.js e2e/heart-room.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: read in the Heart room with a timer and your atmospheres`

**Accept when:** Review Focus 3, 4 and 6 are each caught by a test when their guard is removed.

---

### Task 6: The clock that follows you, Today and ＋

**Files:**
- Create: `assets/js/components/SprintClock.js`, `_includes/character-sheet/sprint-clock.html`, `assets/css/sprint-clock.css`
- Modify: `character-sheet.md` (include it **after** `</form>`), `_layouts/default.html` (stylesheet after `heart-room.css`), `assets/js/character-sheet.js`, `_includes/character-sheet/tabs/today.html`, `assets/js/controllers/TodayController.js`, `assets/css/today.css`, `_includes/shell/sheets.html`, `assets/js/ui/shellNav.js`
- Test: `tests/sprintClock.test.js`, `tests/e2e/sprint-entry.spec.js` (both new), `tests/todayController.test.js`, `tests/shellNav.test.js`

**Interfaces:**
- Consumes: `sprintSession.snapshot()` and `.subscribe()`, `formatClock`, `stateAdapter.getPointBalance()`, `ignorePointerClicks()`. From Task 5, only the selector `[data-tab-panel="heart"] [data-sprint="heading"]`; until the branches merge, fall back to `#heart-title`.
- Produces: `createSprintClock({ root, session }): { destroy() }`; the quick action `reading-sprint`

**Behavior:**
- **The small clock** is a link, `<a href="#heart" data-nav-section="heart">`, fixed at the lower right, above the phone's bottom bar and below open sheets (`shell.css`: bottom bar z-index 900, sheets above it). It shows on every section except the room. Running: `12:34`. Finished: `Sprint finished`. Unsaved: `Sprint not saved`. Its accessible name is `Reading sprint, 13 minutes left. Go to the room`, updated once a minute. While it shows, the page gets enough bottom space that it never covers the last control.
- **Page title:** `12:34 · Reading` while running, `Sprint finished` until the finished screen is closed, then the original title again.
- **Announcements:** `SprintClock` owns the only live region for sprints, on every section and in the room: `Reading sprint started, 25 minutes.` and `Sprint finished. 25 minutes read, 30 points.` Never each second. Only a visible tab announces, and never again after a reload.
- **Today:** a box `#today-sprint`, first in the left column and first on the phone (order 0) *(planner's call)*. In setup, a **Start a reading sprint** button-styled link and `N points saved`. Running, the time left and **Back to the room**. Finished, **See your sprint**. It subscribes to the session and changes only its own text each second; `TodayController.render()` must not run per tick.
- **＋ sheet:** the first item *(planner's call)*, icon ⏳, title **Start a reading sprint**, hint `Read in the Heart of the Library`, linking to `character-sheet.html#heart`. While a sprint runs it does the same, and the room shows the clock.
- Both use `data-quick-action="reading-sprint"`: `switchToTab('heart', { scroll: false })`, bring the panel into view, focus its heading, then `ignorePointerClicks()`, or a double tap would press Start reading. From a Rules page the link navigates normally.

- [ ] **Step 1: Write the failing tests.**

```js
test('hidden in setup and in the room; shown on other sections while running', () => { /* */ });
test('the title follows the sprint and comes back exactly', () => { /* */ });
test('announces the start and the end once, not each second, and not after a reload', () => { /* */ });
test('the accessible name changes once a minute', () => { /* */ });
test('a sprint credited in another tab reads finished here', () => { /* */ });
// todayController.test.js
test('a tick updates the sprint box only', () => { /* the reading list's nodes are the same objects */ });
// shellNav.test.js
test('reading-sprint opens the room, focuses the panel and ignores the second tap', () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- sprintClock todayController shellNav`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Write the browser tests** in `sprint-entry.spec.js`, setting the stored `runningSprint` as in Task 3:
  - From Today's box and from ＋ on another section, the room opens and Back returns to where you were.
  - `dblclick` on the ＋ action and on Today's link: the room is open and no sprint has started.
  - ＋ on `rewards.html` leads to `#heart`.
  - A sprint ends while on Quests: the clock says finished, the title changes, and clicking it opens the room.
  - `phone`: the clock is above the bottom bar, at least 44 px high, and does not cover the last button on Quests or Library when scrolled to the end. With a sheet open it is behind it.
  - All pictures aborted: the clock and Today's box still work.
- [ ] **Step 6: Run** `npx playwright test e2e/sprint-entry.spec.js e2e/today.spec.js e2e/shell.spec.js e2e/phone-sections.spec.js e2e/desktop-sections.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: start a sprint from Today or ＋, and a small clock that follows you`

---

### Task 7: Real pictures, by eye and online

**Files:**
- Modify: `scripts/heart-art/README.md`, `project-docs/EXTENDING-THE-CODEBASE.md` (one short entry: `readingSprints` and `atmosphericBuffs` are credited through `updateStateKeys`, and why)
- Test: the whole Jest and Playwright suites

**What is already online.** All 50 files in the README are in `heart/v1/`. The reader, sleeping cat, fire, candle, tea and music pictures (13 files checked) match the current local files byte for byte. The README's sentence that seven of them "need a `v2`" is out of date: they were replaced online the same day.

**What to upload: 14 new files, about 0.3 MB,** into `heart/v1/` under new names, with `imageBase` unchanged: `excavation`, `nature`, `wanderer`, `clouds`, `gnome`, `moth`, `painting`, each with its `-shadow`. Never overwrite a file that is already there; if one must change later, the README's `v2` step applies.

- [ ] **Step 1: Bring in the art.** Copy `hall/*.webp` from the **main** checkout's `.superpowers/heart-of-the-library/` into this checkout's git-ignored `assets/images/heart/v1/`, without `tint-*`, `hearth*`, `clouds-*` (except `clouds-shadow`) and `gnome-stone*`. Check that `clouds.webp` equals `clouds-angled-d.webp` and `clouds-shadow.webp` equals `clouds-angled-d-shadow.webp`: re-running an export script puts the wrong chair back.
- [ ] **Step 2: Serve it from disk,** on port 4001:

  `docker compose -p tos-sprint-7 run --rm -p 4001:4000 jekyll bundle exec jekyll serve --config _config.yml --host 0.0.0.0 --port 4000 --force_polling`
- [ ] **Step 3: Look,** at 1280 × 800 and 390 × 844, in both themes, for the ruined, nook-only and finished room, in the whole room and the reading view:
  - Each of the eight atmospheres alone, over the ruined room too: no pale edges, floating objects or patches of the other theme.
  - The usual two or three together: hearth + tea + candle; music + wanderer + nature; and **clouds + excavation**, where the armchair hides about a quarter of the cleaning box. The maintainer accepted that overlap; check that the broom, duster and handle still read as cleaning things.
  - All eight with gnome, moth, painting, reader and cat: the reader's face, book, fire, tea and cat stay visible. Compare with `contact-dark-chair-angles-reading-v4.png`, panel D, in the main checkout.
  - The reader on the ruined booth (with the toe) and the repaired one, and steam, notes and glow in the right places.

  Save the screenshots outside the repository and show the maintainer. Fix positions only in `heartRoom.json`.
- [ ] **Step 4: Correct `scripts/heart-art/README.md`:** the seven files that no longer need a `v2`, the "Not loaded yet" list, and which 14 files are added.
- [ ] **Step 5: STOP: ask the maintainer before uploading.** The upload is public and cached for a year. List the 14 files and the target. They run it, or say yes to it being run on their machine.
- [ ] **Step 6: Upload,** once per file, from a `docker compose run --rm dev` shell in `/workspace` (this CLI command worked for stage 1 and needs no storage key):

  ```bash
  supabase storage cp assets/images/heart/v1/<name>.webp ss:///tome-of-secrets-images/heart/v1/<name>.webp \
    --remote --experimental --yes --cache-control "max-age=31536000"
  ```

  `KeyAlreadyExists` means stop and report; do not remove anything.
- [ ] **Step 7: Check all 14 online** with a real download, not `curl -I`, which reports the wrong cache header: `curl -s -o /dev/null -D - <images_cdn_base>/heart/v1/clouds.webp`. Expected: `200`, `image/webp`, `max-age=31536000`. Compare checksums with the local files.
- [ ] **Step 8: Run everything:** `npm test`, `npm run validate-data`, then `npm run test:e2e` with no other container running. Expected: no failures, and more passes than the baseline.
- [ ] **Step 9: Confirm the branch adds no art:** `git diff --name-only origin/main | grep -iE '\.(png|jpe?g|webp|gif)$'` prints nothing.
- [ ] **Step 10: Commit** `docs: room art for sprints is online`. Review the whole branch and fix what it finds. The PR notes that **the upload must be done before merging**, links the decisions above, and lists what was not tested (a real iPhone, Safari, live cloud sync).

**Accept when:** the maintainer has seen the screenshots, the 14 files answer online, and both suites pass.

## Known limits, accepted

- `atmosphericBuffs` is still part of the bulk save. A tab that missed the credit, for example one the phone had frozen, can put back an older day count; the sprint and its points survive. The spec calls this separate work.
- Two devices that change sprints or atmosphere days before syncing: the cloud's copy wins and the other save is kept as a collision backup. The sprint is then credited again, onto the cloud's copy, but only while its finished screen is still open on this device.
- A sprint whose finished screen was already closed before the clash, for example the earlier ones of several sprints read offline, is still lost to it. It survives only in the collision backup.
- Restoring an older backup, on any device, while a finished screen is open here credits that sprint again, with its points and its day, though the backup did not have it.
- When the cloud itself brings a newer `readingSprints` or `atmosphericBuffs`, or replaces the whole save (a sync clash, a restored backup, an account switch), a sprint credited on this device in that same instant can be lost from the save. It is credited again after the reload if its finished screen is still open, except after an account switch. If the cloud brings only one of the two keys, only that one can be lost; a pull that brings neither leaves both alone.
- If IndexedDB exists but fails to open, the credit goes to localStorage. The next normal load prefers IndexedDB, so it does not see that sprint when IndexedDB already holds an older list, unless its finished screen is still open: then that load credits the sprint again, into IndexedDB.
