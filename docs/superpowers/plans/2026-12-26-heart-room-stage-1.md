# Heart of the Library, Stage 1: The Room — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open the Heart of the Library as a real room that shows your actual repairs, plays each new one back once, and lets you start the next repair quest.

**Architecture:** A new character-sheet section (`#heart`) with no nav item, opened from the Restoration section. A data file holds layer names and positions; a pure view model turns the save into what to show; a scene component owns the pictures and camera; a controller joins them and runs the playback. Repairs are still completed only by `QuestController`. The room reads the result.

**Tech Stack:** Jekyll, vanilla ES modules, CSS, Jest + jsdom, Playwright, Supabase Storage for pictures.

**Spec:** `docs/superpowers/specs/2026-12-26-heart-of-the-library-design.md` (this is step 1 of its "Suggested order"). Look and motion reference: `docs/superpowers/mockups/heart-of-the-library/index.html`, called "the mockup" below.

**Not in this stage** (each gets its own plan after this merges): reading sprints, points, the reader and atmosphere objects; decorating and the wallpaper mask; the clickable map.

## Global Constraints

- No art in the repository, which is public. No `.webp`, `.png` or base64 pictures in any commit.
- No framework and no build step beyond `node scripts/generate-data.js`.
- Never call `RestorationController.completeRestorationProject`. Never mark a project complete or spend blueprints from the room.
- Pictures are 2048 × 2048 with zero offset. Positions are percentages from the mockup, stored in data, not code.
- Load one theme at a time. Dark is the default. The theme affects only this room.
- The room must stay usable when any or all pictures fail.
- Everything clickable in the picture is also a button in the list, works from the keyboard and shows focus.
- `prefers-reduced-motion`: repairs, camera and flicker switch instantly.
- 44 px targets; phone breakpoint 768 px; existing Dark Academia controls and fonts (Lora, Source Serif Pro).
- Run everything in Docker from this checkout: `docker compose -p tos-heart run --rm dev npm test -- <file>`. Its working directory is `tests/`.
- Work on branch `feature/heart-room`, cut from `docs/heart-of-the-library-design`. Open one PR; the maintainer merges.
- A separate subagent reviews the diff before handoff (AGENTS.md).

## Review Focus

1. **Every picture fails to load** (offline, not uploaded): a message appears and the project list still works. *Tasks 4, 6*
2. **You leave the room or reload mid-playback:** repairs not yet played wait for the next visit, and none plays twice. *Task 5*
3. **Two tabs open:** changing the theme in an old tab does not make seen repairs play again. *Task 1*
4. **A repair quest is started twice** (double tap, or once from the wing panel and once from the room): one quest exists. *Task 3*
5. **The theme is switched back and forth while pictures load:** the room settles on the last choice. *Task 4*

## Order, and running workers in parallel

1. Tasks **1** and **2** together.
2. Tasks **3** and **4** together, after 2.
3. Task **5**, after 1–4. Then **6**, then **7**. Task 7 step 1 (the uploader) can run at any time.

- Never run 2, 3 and 5 at the same time: all three edit `libraryRenderer.js`.
- Give each parallel worker its own worktree and branch, plus its own Docker project name (`-p`). The coordinator merges them into `feature/heart-room`. In a shared checkout only one agent may run git (AGENTS.md).
- `data.json-exports.js` is git-ignored, so it does not travel with a commit. Docker regenerates it on start; otherwise run `node scripts/generate-data.js`.
- Give every worker this header, their task and the spec.

## Files

| File | Responsibility |
|---|---|
| `assets/data/heartRoom.json` (new) | Layers, flames, cameras, outlines, pins, project-to-layer map |
| `assets/js/restoration/startProject.js` (new) | The one way to start a restoration quest |
| `assets/js/restoration/rewardText.js` (new) | What a project unlocks, in words (moved) |
| `assets/js/viewModels/heartRoomViewModel.js` (new) | Pure: save in, room description out |
| `assets/js/components/HeartRoomScene.js` (new) | Picture stack, camera, click outlines. No save access. |
| `assets/js/controllers/HeartRoomController.js` (new) | Opening, playback, project list, theme |
| `_includes/character-sheet/tabs/heart.html`, `assets/css/heart-room.css` (new) | Markup and styles |
| `storageKeys.js`, `dataValidator.js`, `dataMigrator.js`, `state.js`, `stateAdapter.js` | The `roomDecor` key |
| `scripts/upload-images-to-supabase.mjs` | Cache time and folder prefix |

---

### Task 1: Remember the theme and which repairs have been shown

**Files:**
- Modify: `assets/js/character-sheet/storageKeys.js`, `dataValidator.js`, `dataMigrator.js`, `state.js:137-142`, `stateAdapter.js`
- Modify: `tests/claimedCountries.test.js:22`, `tests/dataValidation.test.js:544` (both pin version 22), `tests/statePersistence.test.js:109` (leave `ROOM_DECOR` out beside `BOOK_TIDY`)
- Test: `tests/roomDecor.test.js`

**Interfaces — Produces:**
- `STORAGE_KEYS.ROOM_DECOR = 'roomDecor'`, in `CHARACTER_STATE_KEYS`, **not** in `LARGE_STATE_KEYS`
- `createDefaultRoomDecor(): { theme: 'dark', shownRepairs: [] }` in `storageKeys.js`
- `validateRoomDecor(raw): RoomDecor` in `dataValidator.js`; `theme` is `'dark' | 'light'`, `shownRepairs` a list of unique strings
- `stateAdapter.getRoomDecor(): RoomDecor`
- `stateAdapter.setRoomTheme(theme): RoomDecor | null`
- `stateAdapter.markRepairsShown(projectIds: string[]): RoomDecor | null` (`null` means the write was refused)
- `STATE_EVENTS.ROOM_DECOR_CHANGED = 'roomDecorChanged'`
- `SCHEMA_VERSION = 23`. Later stages add their fields under their own version, because a validator drops fields it does not know.

- [ ] **Step 1: Write the failing tests.** Two adapters with separate state objects stand in for two tabs, sharing jsdom's localStorage.

```js
test('defaults: dark, nothing shown', () => {
    expect(tabA.getRoomDecor()).toEqual({ theme: 'dark', shownRepairs: [] });
});
test('bad values fall back without losing good ones', () => {
    expect(validateRoomDecor({ theme: 'pink', shownRepairs: ['a', 'a', 7, 'b'] }))
        .toEqual({ theme: 'dark', shownRepairs: ['a', 'b'] });
});
test('an old tab changing the theme keeps repairs another tab has shown', () => {
    tabB.getRoomDecor();
    tabA.markRepairsShown(['repair-front-desk']);
    tabB.setRoomTheme('light');
    expect(tabA.getRoomDecor()).toEqual({ theme: 'light', shownRepairs: ['repair-front-desk'] });
});
test('the bulk save never writes roomDecor', async () => {
    tabA.markRepairsShown(['repair-front-desk']);
    characterState[STORAGE_KEYS.ROOM_DECOR] = { theme: 'dark', shownRepairs: [] };
    await saveState(form);
    expect(JSON.parse(localStorage.getItem('roomDecor')).shownRepairs).toEqual(['repair-front-desk']);
});
test('a reload keeps the theme and the shown repairs', async () => {
    // localStorage: schema version 23, roomDecor { theme: 'light', shownRepairs: ['repair-front-desk'] }
    await loadState();
    expect(JSON.parse(localStorage.getItem('roomDecor'))).toEqual({ theme: 'light', shownRepairs: ['repair-front-desk'] });
    expect(characterState.roomDecor).toEqual({ theme: 'light', shownRepairs: ['repair-front-desk'] });
});
test('a version 22 save gains the default and keeps its repairs', () => {
    const out = migrateToVersion23({ completedRestorationProjects: ['repair-front-desk'] });
    expect(out.roomDecor).toEqual({ theme: 'dark', shownRepairs: [] });
    expect(out.completedRestorationProjects).toEqual(['repair-front-desk']);
});
test('it survives a cloud round trip', () => { /* build a snapshot as effectCooldowns.test.js:286-290 does;
    expect the returned characterState.roomDecor toEqual({ theme: 'light', shownRepairs: ['repair-front-desk'] }) */ });
```

- [ ] **Step 2: Run** `npm test -- roomDecor.test.js`. Expected: FAIL, `validateRoomDecor` is not exported.
- [ ] **Step 3: Implement,** copying the `bookTidy` pattern: `getBookTidy` / `_storedBookTidy` / `setBookTidy` in `stateAdapter.js`. Both setters read the stored record first; `markRepairsShown` adds to the stored list; writes go through `setSaveJSON`. Add the default to `createEmptyCharacterState()` and a `validateRoomDecor` line to `validateCharacterState()`: without that line, **every reload writes the default over the saved value**. In `saveState`, skip this key where `BOOK_TIDY` is skipped. In `dataMigrator.js`, add `migrateToVersion23`, its `case 23`, the key in the `stateKeys` list and its default. Add the "Version 23" line to the validator's version comment.
- [ ] **Step 4: Update the two pinned version tests to 23 and the `statePersistence` exclusion, then run the whole suite:** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat: remember the Heart room's theme and shown repairs (schema v23)`

---

### Task 2: Room data and the rules for what shows

**Files:**
- Create: `assets/data/heartRoom.json`, `assets/js/viewModels/heartRoomViewModel.js`, `assets/js/restoration/rewardText.js`
- Modify: `scripts/generate-data.js` (add `'heartRoom.json': 'heartRoom'`), `assets/js/character-sheet/data.js` (import and re-export), `assets/js/page-renderers/libraryRenderer.js` (import `getRewardText`), `assets/js/services/RoomVisualizationService.js` (export `getEquippedOrDisplayedItemNames`)
- Generated: `assets/js/character-sheet/data.json-exports.js`
- Test: `tests/heartRoomViewModel.test.js`

**Interfaces — Produces:**

```json
{
  "imageBase": "assets/images/heart/v1/",
  "layers": { "doors": [7.178, 33.203, 18.408, 39.062] },
  "figures": { "cat-awake": [], "cat-awake-shadow": [] },
  "flames": [[0, 0]],
  "cameras": { "room": [320, 320, 1] },
  "projects": {
    "restore-grand-entrance": { "camera": "entrance", "pin": [106, 203], "outline": "" }
  }
}
```

- `visibleLayers(shownProjectIds: string[]): Set<string>`
- `pendingRepairs(completed: string[], shown: string[]): string[]` — Heart projects only, in the order completed
- `createHeartRoomViewModel({ completed, shown, blueprints, activeQuests, itemNames, theme }): { theme, layers: Set<string>, pending: string[], catAwake: boolean, repairedCount: number, projects: Array<{ id, name, description, cost, completionPrompt, rewardText, state: 'repaired'|'waiting'|'in-progress'|'ready'|'short', missingBlueprints: number, camera, pin, outline }> }`

`repaired`, `repairedCount`, the layers and the cat all follow `completed` **and** `shown`, so the list never gets ahead of the picture during playback. A project that is completed but not yet shown is `waiting`.

- [ ] **Step 1: Create the data file** from the mockup's constants, with these conversions and no others:
  - `layers`: `LAYERS` without the three `tint-*` entries. `figures`: the two `cat-awake` entries of `FIGURES`. `cameras`: `CAMS` as is.
  - `flames`: the 15 results of the `FLAMES` `.map(...)`, rounded to 3 decimals, in the same order.
  - `outline`: the matching `HIT` value after its `view()` conversion, so it is in the same 640-unit space as cameras and `PINS`.
  - Project keys: `entrance` → `restore-grand-entrance`, `desk` → `repair-front-desk`, `nook` → `create-cozy-nooks`, `catalog` → `restore-main-catalog`, `chandelier` → `polish-grand-chandelier`. Names, costs and prompts are **not** copied; they come from `restorationProjects`.
- [ ] **Step 2: Run** `node scripts/generate-data.js` from the repository root.
- [ ] **Step 3: Write the failing tests.**

```js
const [DOORS, DESK, NOOK, CATALOG, LIGHT] = ['restore-grand-entrance', 'repair-front-desk',
    'create-cozy-nooks', 'restore-main-catalog', 'polish-grand-chandelier'];
const layers = (...ids) => [...visibleLayers(ids)].sort();
const flames = Array.from({ length: 15 }, (_, i) => `flame${i}`);

test.each([
    ['nothing', [], ['rundown']],
    ['one repair leaves the floor dirty', [DESK], ['desk', 'rundown']],
    ['the nook brings the fireplace', [NOOK], ['hearth', 'nook', 'rundown']],
    ['two repairs clean the floor', [DESK, NOOK],
        ['desk', 'deskclean', 'floor', 'hearth', 'hearthclean', 'nook', 'nookclean', 'rundown']],
    ['three clean the walls', [DOORS, DESK, CATALOG],
        ['catalog', 'desk', 'deskclean', 'doors', 'floor', 'rundown', 'walls']],
    ['the chandelier alone', [LIGHT], ['chandelier', 'rundown', 'unlit', ...flames].sort()],
])('%s', (_name, ids, expected) => expect(layers(...ids)).toEqual(expected));

test('four repairs restore the bookcase; five show the finished room', () => {
    expect(visibleLayers([DOORS, DESK, NOOK, CATALOG]).has('bookcase')).toBe(true);
    expect(visibleLayers([DOORS, DESK, NOOK, CATALOG]).has('full')).toBe(false);
    expect(visibleLayers([DOORS, DESK, NOOK, CATALOG, LIGHT]).has('full')).toBe(true);
});
test('pending keeps completion order and ignores other wings', () => {
    expect(pendingRepairs([LIGHT, 'restore-card-catalog', DOORS, DESK], [DOORS])).toEqual([LIGHT, DESK]);
});
test('a repair the save no longer has is not shown', () => {
    expect(model({ completed: [], shown: [DESK] }).repairedCount).toBe(0);
});
test('project states', () => {
    // 22 blueprints; the desk (25) already has an active restoration quest
    const m = model({ blueprints: 22, activeQuests: [questFor(DESK)] });
    expect(stateOf(m, DOORS)).toBe('ready');                    // costs 20
    expect(stateOf(m, DESK)).toBe('in-progress');
    expect(m.projects.find((p) => p.id === NOOK)).toMatchObject({ state: 'short', missingBlueprints: 8 });
});
test('a finished repair that has not been shown is waiting, never startable', () => {
    expect(stateOf(model({ completed: [DOORS], shown: [], blueprints: 0 }), DOORS)).toBe('waiting');
    expect(stateOf(model({ completed: [DOORS], shown: [], blueprints: 99 }), DOORS)).toBe('waiting');
});
test('the cat needs the Tome-Bound Cat and the nook', () => {
    expect(model({ itemNames: ['Tome-Bound Cat'] }).catAwake).toBe(false);
    expect(model({ completed: [NOOK], shown: [NOOK] }).catAwake).toBe(false);
    expect(model({ completed: [NOOK], shown: [NOOK], itemNames: ['Tome-Bound Cat'] }).catAwake).toBe(true);
});
test('every Heart project in wings data has room data, and every layer has a place', () => { /*
    expect(Object.keys(heartRoom.projects).sort()).toEqual(ids of restorationProjects with wingId '6', sorted);
    every name visibleLayers can return, except 'rundown', 'full' and 'flameN', is a key of heartRoom.layers */ });
```

- [ ] **Step 4: Run** `npm test -- heartRoomViewModel.test.js`. Expected: FAIL, module not found.
- [ ] **Step 5: Implement.** The layer rules are the first eight lines of the mockup's `renderHall()`. Move `getRewardText` out of `libraryRenderer.js` into the new `assets/js/restoration/rewardText.js` and import it in both places.
- [ ] **Step 6: Run** `npm test -- heartRoomViewModel.test.js restorationSection.test.js dataContracts.test.js` and `npm run validate-data`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: Heart room data and view model`

---

### Task 3: One way to start a repair quest

**Files:**
- Create: `assets/js/restoration/startProject.js`
- Modify: `assets/js/page-renderers/libraryRenderer.js` (`createRestorationQuest`, `startProject`, `renderProjectCard`), `assets/js/controllers/OtherQuestDeckController.js:304-309`
- Test: `tests/startRestorationProject.test.js`, `tests/restorationSection.test.js`

**Interfaces — Produces:**
- `createRestorationQuest(projectId, wingId, now?)` — moved here unchanged; `libraryRenderer.js` re-exports it and `RESTORATION_QUEST_TYPE` (which already lives in `services/completionCore.js`; import that one)
- `findRestorationQuest(quests, projectId): Object | null` (renamed in review: it is also used over completed quests)
- `startFailureMessage(result, project): { level, text }` (added in review: one mapping from a failed start to its toast)
- `startRestorationProject({ projectId, stateAdapter }): { ok: true, quest } | { ok: false, reason: 'unknown'|'completed'|'in-progress'|'blueprints', missing?: number }`

- [ ] **Step 1: Write the failing tests.**

```js
test('starting twice makes one quest', () => {
    expect(startRestorationProject({ projectId: DOORS, stateAdapter }).ok).toBe(true);
    expect(startRestorationProject({ projectId: DOORS, stateAdapter })).toEqual({ ok: false, reason: 'in-progress' });
    expect(stateAdapter.getActiveAssignments()).toHaveLength(1);
});
test('too few blueprints says how many are missing and spends none', () => {
    // 5 blueprints, project costs 20
    expect(startRestorationProject({ projectId: DOORS, stateAdapter })).toEqual({ ok: false, reason: 'blueprints', missing: 15 });
    expect(stateAdapter.getDustyBlueprints()).toBe(5);
});
test('a finished project cannot be started', () => { /* reason 'completed' */ });
// restorationSection.test.js
test('the wing panel shows In progress in place of the button once started', () => {
    click(wingCard(HEART)); click(startButton());
    expect(startButton()).toBeNull();
    expect(projectCard().textContent).toContain('In progress');
});
```

- [ ] **Step 2: Run both files.** Expected: FAIL.
- [ ] **Step 3: Implement.** The wing panel's click handler calls `startRestorationProject`, then `saveState`, and keeps today's toast text for `blueprints`. The deck controller uses `findRestorationQuest` for its duplicate check and is otherwise unchanged.
- [ ] **Step 4: Run** `npm test -- startRestorationProject restorationSection otherQuestDeckController`. Expected: PASS.
- [ ] **Step 5: Commit:** `refactor: one shared way to start a restoration project`

---

### Task 4: The picture

**Files:**
- Create: `assets/js/components/HeartRoomScene.js`
- Test: `tests/heartRoomScene.test.js`

**Interfaces:**
- Consumes: `heartRoom` data and the `layers`, `projects`, `catAwake` and `theme` fields from Task 2
- Produces: `createHeartRoomScene({ frame, onSelect }): Scene`, where `onSelect(projectId)` fires on click, Enter or Space
  - `scene.show({ theme, layers, projects, catAwake, selectedId }, { lightChandelier = false } = {}): Promise<void>` — normally resolves once the theme's pictures have loaded or failed. With `lightChandelier`, it sets the delays and toggles **all** the layers in one pass, so the candles catch one by one and anything else that changed (floor, walls, bookcase, `full`) fades with them, then resolves at 5.6 s. Any later `show()` or `destroy()` clears the delays and resolves the earlier promise.
  - `scene.lookAt(cameraName: string): void`
  - `scene.destroy(): void`

Structure inside `frame`: `.heart-cam` holds one `.heart-theme[data-theme]` per loaded theme, the cat, and one `<svg viewBox="0 0 640 640">` with an outline group (`role="button"`, `data-project-id`) per project and a pin on each that is not repaired. Pictures have `alt=""`. URLs come from `toLocalOrCdnUrl(imageBase + '<theme>-<layer>.webp')`; the cat's have no theme prefix. `rundown` and `full` fill the frame. A `flameN` layer is the theme's `chandelier` picture seen through a radial mask, built as in the mockup's `themeSet()`.

The mockup's light effects are part of the picture too: the desk glow (once the desk is repaired) and the chandelier glow (once lit, warming up with the candles) from `renderRoom()`, both drawn in the SVG; `.sunny` on the camera in the light theme, which warms the cat; and the frame color per theme from `renderHall()`.

- [ ] **Step 1: Write the failing tests.** jsdom loads no pictures, so stub `HTMLImageElement.prototype.decode` per test.

```js
test('loads only the chosen theme', async () => {
    await scene.show(view({ theme: 'dark' }));
    const srcs = [...frame.querySelectorAll('img')].map((i) => i.src);
    expect(srcs.some((s) => s.includes('dark-rundown.webp'))).toBe(true);
    expect(srcs.some((s) => s.includes('light-'))).toBe(false);
});
test('visible layers carry .on and nothing else does', async () => { /* layers rundown + desk:
    expect the sorted data-layer of '.heart-theme img.on' toEqual(['desk', 'rundown']) */ });
test('the last theme chosen wins, whichever loads first', async () => {
    // light's decode() resolves only after dark has been asked for again
    const light = scene.show(view({ theme: 'light' }));
    const dark = scene.show(view({ theme: 'dark' }));
    releaseLight(); await Promise.all([light, dark]);
    expect(frame.querySelector('.heart-theme.on').dataset.theme).toBe('dark');
});
test('a failed picture marks the frame and the outlines still work', async () => {
    rejectAllDecodes();
    await scene.show(view({}));
    expect(frame.classList.contains('heart-frame--no-art')).toBe(true);
    press(outline('repair-front-desk'), 'Enter');
    expect(onSelect).toHaveBeenCalledWith('repair-front-desk');
});
test('outlines are named with their state', async () => { /* aria-label
    'Repair the Front Desk, needs repair' | '…, in progress' | '…, repaired' */ });
test('lookAt sets the camera transform', () => {
    scene.lookAt('nook');
    expect(cam.style.transform).toBe('translate(-45.484%, -54.344%) scale(2.1)');
});
test('with reduced motion the chandelier lights at once', async () => { /* matchMedia matches;
    show(view, { lightChandelier: true }) resolves without advancing fake timers */ });
test('a later show() ends the lighting', async () => {
    const lighting = scene.show(allFive, { lightChandelier: true });
    await scene.show(allFive);
    await lighting;                                   // resolved, no timers advanced
    expect([...frame.querySelectorAll('img')].every((i) => i.style.transitionDelay === '')).toBe(true);
});
```

- [ ] **Step 2: Run** `npm test -- heartRoomScene.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Camera math is the mockup's `goTo()`, with percentages rounded to 3 decimals. Chandelier times are `LIGHTING` (first flame 1.1 s, 0.2 s apart, full light 4.3 s) and it resolves at 5.6 s; clear the per-picture delays afterwards. Layers are created once per theme and only toggle `.on`, so nothing flickers. A theme becomes visible after its pictures settle (`Promise.allSettled`); use a request counter so an older request cannot win. `heart-frame--no-art` is set when `rundown` or any layer meant to be visible fails, and cleared by a later success.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: Heart room picture stack and camera`

---

### Task 5: The room section, project list and playback

**Files:**
- Create: `_includes/character-sheet/tabs/heart.html`, `assets/css/heart-room.css`, `assets/js/controllers/HeartRoomController.js`
- Modify: `character-sheet.md` (include after `restoration.html`), `_layouts/default.html` (stylesheet after `today.css`), `assets/js/character-sheet.js` (create it beside `initializeRestorationSection`, with the same `onQuestStarted`; initialize after `todayController`), `assets/js/page-renderers/libraryRenderer.js` and `_includes/character-sheet/tabs/restoration.html` (the entry), `.gitignore`
- Test: `tests/heartRoomController.test.js`

**Interfaces:**
- Consumes: Task 1's adapter methods, Task 2's view model, Task 3's `startRestorationProject`, Task 4's scene
- Produces: `class HeartRoomController extends BaseController`, with `dependencies.createScene` (defaults to `createHeartRoomScene`) and `dependencies.onQuestStarted`

**Behavior the tests and spec fix:**
- Nothing loads until the section is first shown: check `getActiveTab()` at start, then listen for `tos:tabChanged`.
- On entry, first `await scene.show(...)` with only the repairs already shown, so nothing plays before the pictures are visible. Then take a snapshot of the pending list and play each one: look at its camera, wait 1000 ms, call `markRepairsShown([id])`, show it, wait 2200 ms (for the chandelier, `show(view, { lightChandelier: true })` and its promise instead), go to the next, and finish on `room`. Marking comes **before** the fade, so leaving mid-fade never replays it.
- While playback runs, state events update **only the list**; playback alone calls `scene.show`. `markRepairsShown` emits synchronously, so without this the repair would appear before its own animation.
- If `markRepairsShown` returns `null` (storage full, or another tab changed the save version), keep the id in a set for this visit, treat it as shown and carry on. It may play again another day.
- **Skip** marks everything pending and shows the final room. Leaving the section stops the playback and resets the camera to `room`; the rest stays pending. Hide Skip when nothing is playing.
- With reduced motion, everything pending is shown at once.
- A live region (`aria-live="polite"`) says `Repaired: Repair the Front Desk.` per repair, or once with all the names when skipped or reduced.
- Re-render on completed projects, active quests, blueprints, equipped items, both passive-slot events and `ROOM_DECOR_CHANGED`, but only while the section is visible.
- List rows are buttons with `aria-expanded`; opening one shows description, `To complete: …`, `Unlocks: …`, then by state: a **Start this repair** button; `You need N more Dusty Blueprints.`; or, for `waiting`, `Finished. Watch the room.` with no button; or `In progress` with a link `<a href="#quests" data-nav-section="quests">See it in Quests</a>`; or `Repaired`. Selecting an outline opens and scrolls to the same row.
- Above the list: `N of 5 projects repaired`, from `repairedCount`.
- The section sits inside `<form id="character-sheet">`, whose submit saves the sheet, so every button needs `type="button"`.
- Other controls: **Back to Restoration** (link to `#restoration`), **Light theme** / **Dark theme**, and **Look closer** / **Whole room** (nook camera).
- No-picture message: `The room's pictures didn't load. You can still see and start repairs here.`
- Entry: an **Enter the room** link to `#heart` (`data-nav-section="heart"`) in the Restoration header and at the top of wing 6's detail panel.

- [ ] **Step 1: Write the failing tests** with fake timers and a fake scene that records its calls.

```js
test('does not build the scene until the section opens', () => {
    expect(createScene).not.toHaveBeenCalled(); open(); expect(createScene).toHaveBeenCalledTimes(1);
});
test('an existing save plays every earned repair once, in order', async () => {
    complete(DESK, NOOK); open(); await runPlayback();
    expect(camerasSeen()).toEqual(['desk', 'nook', 'room']);
    expect(shown()).toEqual([DESK, NOOK]);
    leave(); open(); await runPlayback();
    expect(camerasSeen().filter((c) => c !== 'room')).toEqual(['desk', 'nook']);  // nothing replayed
});
test('nothing plays or is marked until the pictures are ready', async () => {
    complete(DESK); holdSceneShow(); open(); await advance(5000);
    expect(shown()).toEqual([]);
    releaseSceneShow(); await runPlayback();
    expect(shown()).toEqual([DESK]);
});
test('marking a repair does not redraw the room by itself', async () => {
    complete(DESK); open(); await runPlayback();
    // the scene is shown twice only: before the repair, then with it
    expect(scene.show).toHaveBeenCalledTimes(2);
});
test('a refused write still plays the room to the end', async () => { /* markRepairsShown returns null:
    playback finishes on 'room' and both repairs are drawn */ });
test('leaving after the first repair keeps the second for next time', async () => {
    complete(DESK, NOOK); open(); await advance(1000); leave(); await runPlayback();
    expect(shown()).toEqual([DESK]);
});
test('Skip shows and records everything', async () => { /* click Skip after 100 ms:
    shown() toEqual([DESK, NOOK]); Skip is hidden; last camera is 'room' */ });
test('reduced motion shows everything at once and announces it', async () => { /* shown() has both without advancing
    timers; live region contains both project names */ });
test('a repair finished while elsewhere plays on the next visit', async () => { /* open, leave,
    stateAdapter.completeRestorationProject(DOORS), open → 'entrance' camera seen */ });
test('Start this repair adds the quest, saves and calls onQuestStarted once', () => { /* two clicks → one quest */ });
test('a project in progress links to Quests', () => { /* a[data-nav-section="quests"] in its row, no start button */ });
test('switching theme saves it', () => { /* getRoomDecor().theme === 'light'; button now reads 'Dark theme' */ });
```

- [ ] **Step 2: Run** `npm test -- heartRoomController.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement the markup, controller and wiring.** Escape everything that reaches `innerHTML` with `escapeHtml`. Guard playback with a run token so a stale timer from an earlier visit does nothing.
- [ ] **Step 4: Style it.** Desktop: picture beside the list, `minmax(0,1.5fr) minmax(300px,1fr)`. Phone (`max-width: 768px`): one column with the picture `position: sticky` under the site header. Fades 1 s, camera 1.1 s `cubic-bezier(.45,0,.2,1)`, pins bob; all off under reduced motion. Add the glow, `.sunny` and frame colors from Task 4.
- [ ] **Step 5: Add to `.gitignore`:** `/assets/images/heart/`, with the comment `# Room art is served from Supabase Storage and never committed (scripts/heart-art/README.md)`.
- [ ] **Step 6: Run the whole suite:** `npm test`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: Heart of the Library room section`

---

### Task 6: Browser tests

**Files:**
- Create: `tests/e2e/heart-room.spec.js`
- Modify: the `SECTIONS` list in `tests/e2e/desktop-sections.spec.js` and `tests/e2e/phone-sections.spec.js` (add `'heart'`), `tests/e2e/restoration.spec.js`

The repository has no art, so route `**/assets/images/heart/v1/**` to a 1 × 1 PNG made in the test from a byte array. Seed state as `restoration.spec.js` does.

- [ ] **Step 1: Write these tests,** on `chrome` and `phone` unless noted:
  - Restoration → **Enter the room** → URL ends `#heart`; browser Back returns to `#restoration`.
  - Seeded with all five repairs: playback ends with the `full` layer on and `5 of 5 projects repaired`; it takes about 20 s, so give this test a 60 s timeout and that assertion 40 s; after a reload no Skip button appears.
  - **Skip** during playback, then reload: nothing replays.
  - Pictures aborted (`route.abort()`): the message shows and a repair can still be started, landing on Quests.
  - Start the front desk repair, link a book, complete it through the normal quest flow, return: the desk repair plays once and blueprints dropped by exactly 25.
  - Theme choice survives a reload, and only that theme's pictures were requested.
  - `chrome`: Tab to an outline, press Enter, and its row opens. `phone`: while the list scrolls, the picture's top stays below the header and its controls are at least 44 px.
- [ ] **Step 2: Run** `npx playwright test e2e/heart-room.spec.js`, then `npm run test:e2e`. Expected: PASS.
- [ ] **Step 3: Commit:** `test: Heart room in the browser`

---

### Task 7: Real pictures, by eye and online

**Files:**
- Modify: `scripts/upload-images-to-supabase.mjs`, `scripts/heart-art/README.md`

- [ ] **Step 1: Teach the uploader two options:** `CACHE_CONTROL` (sent as the `cache-control` header) and `OBJECT_PREFIX` (prepended to each object path, slashes trimmed). With neither set, requests are the same as today. `DRY_RUN=1` prints both.
- [ ] **Step 2: Look at it with the real art.** Copy `hall/*.webp` from the **main** checkout's `.superpowers/heart-of-the-library/` (it is not in any worktree) into this checkout's git-ignored `assets/images/heart/v1/`, leaving out `tint-*`. Serve with `_config.yml` only, so pictures come from disk, on port 4001 so no other server has to stop:

  `docker compose -p tos-heart run --rm -p 4001:4000 jekyll bundle exec jekyll serve --config _config.yml --host 0.0.0.0 --port 4000 --force_polling`
- [ ] **Step 3: Compare with the mockup** at 1280 × 800 and 390 × 844, both themes: ruins; after each single repair; all five; the chandelier sequence; the nook view; the cat. Expected: no seams, jumps or flicker, and nothing reads as different from the mockup. Save the screenshots outside the repository and show the maintainer.
- [ ] **Step 4: Document the upload** in `scripts/heart-art/README.md`: `LOCAL_IMAGES_DIR` = that `v1` folder, `OBJECT_PREFIX=heart/v1`, `CACHE_CONTROL=max-age=31536000`. A changed picture goes to `v2` and `imageBase` changes with it, because browsers keep `v1` for a year.
- [ ] **Step 5: STOP: ask the maintainer.** The upload is public and needs their storage key. They run it, or say yes to it being run on their machine. Dry run first. Expected: only `heart/v1/*.webp`, no source PNGs.
- [ ] **Step 6: Check it online.** `curl -sI <images_cdn_base>/heart/v1/dark-rundown.webp` should show `200`, `content-type: image/webp` and the year-long `max-age`. If the cache header is still `no-cache`, report it rather than working around it.
- [ ] **Step 7: Confirm this branch adds no art:** `git diff --name-only origin/main | grep -iE '\.(png|jpe?g|webp|gif)$'` prints nothing. (Eight unrelated PNGs were already tracked.)
- [ ] **Step 8: Commit** `chore: upload options for versioned room art`. Run the review subagent over the branch and fix what it finds. Open the PR only with the maintainer's go-ahead, and note in it that **the upload must be done before merging**.
