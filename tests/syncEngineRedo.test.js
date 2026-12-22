/**
 * @jest-environment jsdom
 *
 * Redoing an edit after a collision (2026-12-14 production bug).
 *
 * A collision remembers each value the cloud overwrote (record.replaced), so that a stale page
 * writing it back later can only clash, never silently revert the newer cloud value. Before
 * this fix the check matched values alone: a player on the reloaded, up-to-date page who made
 * the same edit again (the same book linked to the same quest) produced a byte-identical value,
 * which went up on the old revision and collided again, with a second identical backup.
 *
 * The rule now: a remembered value goes up on the current revision only when the queueing page
 * wrote that part itself (its own `tos:localStateChanged` event) and is current for it.
 * Anything else (a stale page, a write another tab or a closed tab left in storage) still
 * clashes and is backed up.
 *
 * Every engine here shares one jsdom window, so an event reaches every running engine. Real
 * tabs each have their own window; the tests keep only the writing page's engine running
 * when they dispatch an event.
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests } from '../assets/js/services/syncBoot.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import { loadSyncRecord, __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

const FORM = { keeperName: 'Keeper', level: '3', 'xp-current': '10', smp: '2' };
const QUEST = { name: 'Organize the Stacks', prompt: 'A book with a map', month: 'December', year: '2026', bookId: null, status: 'active' };
const LINKED_QUEST = { ...QUEST, bookId: 'b1', book: 'Piranesi' };
const BOOK = { id: 'b1', title: 'Piranesi', status: 'reading', links: [] };
const LINKED_BOOK = { ...BOOK, links: ['quest:Organize the Stacks'] };

const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
const applyCalls = (server) => server.calls.filter(c => c.name === 'tos_apply_change_set');
const lastChange = (server, key) => {
    const calls = applyCalls(server);
    return calls[calls.length - 1].args.p_changes.find(c => c.part_key === key);
};

/** The form autosave (formPersistence): the whole form, then a `source: 'form'` event. */
function writeForm(patch) {
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { ...form(), ...patch }, true);
    window.dispatchEvent(new CustomEvent('tos:localStateChanged', { detail: { source: 'form' } }));
}

/**
 * setStateKey for an IndexedDB-backed key: jsdom has no IndexedDB, so the value goes to
 * localStorage (where getStateKey reads it), and the event is the one the IndexedDB path fires.
 */
function writeLargeState(key, value) {
    safeSetJSON(key, value, true);
    window.dispatchEvent(new CustomEvent('tos:localStateChanged', { detail: { source: 'indexedDB', key } }));
}

/** setStateKey for a localStorage key: safeSetJSON fires `{ source: 'localStorage', key }`. */
function writeSmallState(key, value) {
    safeSetJSON(key, value);
}

/** The same value, written by another tab (or a page that has closed): no event in this window. */
function writeFromElsewhere(storageKey, value) {
    safeSetJSON(storageKey, value, true);
}

/** Part kinds: how a page writes each one, and how it reads back. */
const PARTS = {
    form: {
        key: 'form.level',
        write: (v) => writeForm({ level: v }),
        writeElsewhere: (v) => writeFromElsewhere(STORAGE_KEYS.CHARACTER_SHEET_FORM, { ...form(), level: v }),
        read: () => form().level,
        values: ['4', '5', '6']
    },
    assignments: {
        key: 'state.activeAssignments',
        write: (v) => writeLargeState(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, v),
        writeElsewhere: (v) => writeFromElsewhere(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, v),
        read: () => safeGetJSON(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, []),
        values: [[QUEST], [LINKED_QUEST], [QUEST, LINKED_QUEST]]
    },
    genres: {
        key: 'state.selectedGenres',
        write: (v) => writeSmallState(STORAGE_KEYS.SELECTED_GENRES, v),
        writeElsewhere: (v) => writeFromElsewhere(STORAGE_KEYS.SELECTED_GENRES, v),
        read: () => safeGetJSON(STORAGE_KEYS.SELECTED_GENRES, []),
        values: [['Fantasy'], ['Mystery'], ['Fantasy', 'Horror']]
    },
    monthly: {
        key: 'monthlyCompletedBooks',
        write: (v) => writeSmallState(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, v),
        writeElsewhere: (v) => writeFromElsewhere(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, v),
        read: () => safeGetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, []),
        values: [['b1'], ['b2'], ['b1', 'b2']]
    }
};

let engines;
function makeEngine(client) {
    const reload = jest.fn();
    const engine = createSyncEngine({ supabase: client, userId: 'u1', reload });
    engines.push(engine);
    return { engine, reload };
}

/** A page load: a fresh engine, started (it syncs once, then captures its page revisions). */
async function openPage(client) {
    const page = makeEngine(client);
    expect(await page.engine.start()).toBe('ready');
    return page;
}

/** A device that synced the save at r1 in an earlier visit (record present, cloud = local). */
async function syncedDevice() {
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, FORM, true);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
    safeSetJSON(STORAGE_KEYS.BOOKS, { b1: BOOK }, true);
    const { client, server } = createFakeSyncServer();
    server.otherDevice(Object.fromEntries(snapshotToParts(await buildLocalSnapshot())));
    const first = makeEngine(client);
    expect(await first.engine.start()).toBe('ready');
    first.engine.stop();
    return { client, server };
}

/**
 * Another device writes `winning` to the part while this page (which hasn't pulled) makes its
 * own edit to `losing`: a collision. The page reloads; the reloaded page is returned.
 */
async function collide({ client, server }, part, losing, winning) {
    const backupsBefore = server.backups.length;
    const page = await openPage(client);
    server.otherDevice({ [part.key]: winning });
    part.write(losing);
    await page.engine.syncNow();
    expect(server.backups).toHaveLength(backupsBefore + 1);
    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(part.read()).toEqual(winning);
    page.engine.stop();
    return await openPage(client);
}

/** Queue this page's edits, then one flush. */
async function queueAndFlush(engine) {
    await engine.queueLocalChanges();
    return await engine.flush();
}

let notices;
const onNotice = (e) => notices.push(e.detail);

beforeEach(() => {
    localStorage.clear();
    resetSchemaWriteGateForTests();
    __setSyncStoreBackendForTests(null);
    __resetInitialPullGateForTests();
    engines = [];
    notices = [];
    window.addEventListener('tos:syncNotice', onNotice);
    document.body.innerHTML = '<textarea id="notes"></textarea>';
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    engines.forEach(e => e.stop());
    window.removeEventListener('tos:syncNotice', onNotice);
    __resetInitialPullGateForTests();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe('redoing an edit after a collision', () => {
    test('production_2026_12_14_relinking_the_same_book_after_a_collision_applies', async () => {
        const { client, server } = await syncedDevice();

        // Device A (v2) creates a quest: r2.
        const before = await openPage(client);
        writeLargeState(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST]);
        await before.engine.syncNow();
        expect(server.liveParts()['state.activeAssignments']).toEqual([QUEST]);
        expect(server.revision).toBe(2);

        // An old-build device writes the whole save; until Stage 4, tos_saves_split_legacy_write
        // re-split it into a new revision of the list (r3), by device 'legacy'. Here it stands in
        // for any other-device write.
        server.otherDevice({ 'state.activeAssignments': [QUEST] }, 'legacy');
        expect(server.revision).toBe(3);

        // A, on the page that hasn't pulled r3, links a book: the list and the book (2 parts).
        writeLargeState(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [LINKED_QUEST]);
        writeLargeState(STORAGE_KEYS.BOOKS, { b1: LINKED_BOOK });
        await before.engine.syncNow();
        expect(server.backups).toHaveLength(1); // conflict on 1 of 2 parts at r3: collision
        expect(before.reload).toHaveBeenCalledTimes(1);
        expect(safeGetJSON(STORAGE_KEYS.ACTIVE_ASSIGNMENTS)).toEqual([QUEST]);
        before.engine.stop();

        // The reloaded page, up to date, links the same book again: byte-identical values.
        const after = await openPage(client);
        writeLargeState(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [LINKED_QUEST]);
        writeLargeState(STORAGE_KEYS.BOOKS, { b1: LINKED_BOOK });
        expect(await queueAndFlush(after.engine)).toEqual({ status: 'applied' });

        expect(lastChange(server, 'state.activeAssignments').base_revision).toBe(3);
        expect(server.liveParts()['state.activeAssignments']).toEqual([LINKED_QUEST]);
        expect(server.liveParts()['state.books']).toEqual({ b1: LINKED_BOOK });
        expect(server.backups).toHaveLength(1); // no second identical backup
        expect(after.reload).not.toHaveBeenCalled();
        expect(notices.filter(n => n.kind === 'collision')).toHaveLength(1);
        const record = await loadSyncRecord('u1');
        expect(record.outbox).toHaveLength(0);
        expect(record.replaced['state.activeAssignments']).toBeUndefined();
        expect(record.replaced['state.books']).toBeUndefined();
    });

    test.each([
        ['state.*', PARTS.assignments],
        ['form.*', PARTS.form]
    ])('redo_of_the_identical_value_applies (%s)', async (_label, part) => {
        const device = await syncedDevice();
        const [losing, winning] = part.values;
        const page = await collide(device, part, losing, winning);

        part.write(losing); // the player makes the same edit again
        expect(await queueAndFlush(page.engine)).toEqual({ status: 'applied' });
        expect(device.server.liveParts()[part.key]).toEqual(losing);
        expect(part.read()).toEqual(losing);
        expect(device.server.backups).toHaveLength(1);
        expect(page.reload).not.toHaveBeenCalled();
    });

    test.each([
        ['state.*', PARTS.assignments],
        ['form.*', PARTS.form]
    ])('redo_with_a_different_value_applies (%s)', async (_label, part) => {
        const device = await syncedDevice();
        const [losing, winning, other] = part.values;
        const page = await collide(device, part, losing, winning);

        part.write(other);
        expect(await queueAndFlush(page.engine)).toEqual({ status: 'applied' });
        expect(device.server.liveParts()[part.key]).toEqual(other);
        expect(device.server.backups).toHaveLength(1);
        expect((await loadSyncRecord('u1')).replaced?.[part.key]).toBeUndefined();
    });
});

describe('a stale write of an overwritten value still clashes', () => {
    test('stale_page_waiting_to_reload_writing_the_replaced_value_collides', async () => {
        const { client, server } = await syncedDevice();
        const page = await openPage(client);
        document.getElementById('notes').focus(); // mid-edit: the reload waits
        server.otherDevice({ 'form.level': '9' }); // r2
        await page.engine.syncNow(); // pulled: storage 9, the page still shows 3
        expect(page.reload).not.toHaveBeenCalled();

        // The stale form autosaves its own DOM (level 3): this page's own write, but stale.
        writeForm({ level: '3' });
        await page.engine.syncNow();
        expect(server.liveParts()['form.level']).toBe('9');
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.formData.level).toBe('3');
        expect(applyCalls(server).every(c => !c.args.p_changes.some(p => p.part_key === 'form.level' && p.base_revision === 2))).toBe(true);
        expect(form().level).toBe('9');
    });

    test('current_page_waiting_to_reload_does_not_vouch_for_its_own_write', async () => {
        // pageRevisions are current (no pull moved them); only the pending reload makes it stale.
        const device = await syncedDevice();
        const [losing, winning] = PARTS.assignments.values;
        const page = await collide(device, PARTS.assignments, losing, winning);
        document.getElementById('notes').focus(); // mid-edit
        page.engine._internal.hooks.onLocalChanged(); // another tab's change: the reload waits
        expect(page.reload).not.toHaveBeenCalled();

        PARTS.assignments.write(losing);
        const result = await queueAndFlush(page.engine);
        expect(result.status).toBe('collision');
        expect(device.server.liveParts()['state.activeAssignments']).toEqual(winning);
        expect(device.server.backups).toHaveLength(2);
    });

    test.each(Object.entries(PARTS))('stale_page_unaware_of_the_pull_writing_the_replaced_value_collides (%s)', async (_label, part) => {
        const { client, server } = await syncedDevice();
        const initial = part.read();
        const stale = makeEngine(client); // tab B: loaded at r1, never hears of r2 (no channel)
        await stale.engine.start();

        server.otherDevice({ [part.key]: part.values[1] }); // r2
        const tabA = makeEngine(client); // tab A pulls r2, remembering B's value, and goes away
        await tabA.engine.start();
        tabA.engine.stop();
        expect(part.read()).toEqual(part.values[1]);
        expect((await loadSyncRecord('u1')).replaced[part.key]).toEqual([{ revision: 1, value: initial }]);

        // Tab B writes its old value back, as its own edit: its page revision (r1) is behind.
        part.write(initial);
        const result = await queueAndFlush(stale.engine);
        expect(result.status).toBe('collision');
        expect(server.liveParts()[part.key]).toEqual(part.values[1]);
        expect(server.backups).toHaveLength(1);
        expect(part.read()).toEqual(part.values[1]);
    });

    test('closed_tab_debounce_write_queued_by_a_fresh_page_collides', async () => {
        const { client, server } = await syncedDevice();
        const page = await openPage(client);
        server.otherDevice({ 'form.level': '9' });
        await page.engine.syncNow(); // pulled: the reload is on its way
        writeForm({ level: '3' }); // the stale form autosaves inside the debounce...
        page.engine.stop(); // ...and the tab is gone before it queued anything

        const next = await openPage(client); // a fresh page queues what was left
        expect(server.liveParts()['form.level']).toBe('9');
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.formData.level).toBe('3');
        expect(form().level).toBe('9');
        expect(next.reload).toHaveBeenCalledTimes(1);
    });

    test('a_fresh_page_editing_another_part_does_not_vouch_for_a_left_behind_write', async () => {
        const { client, server } = await syncedDevice();
        server.otherDevice({ 'state.activeAssignments': [LINKED_QUEST] }); // r2
        const pulling = await openPage(client); // pulls r2: remembers [] as overwritten
        pulling.engine.stop();
        expect((await loadSyncRecord('u1')).replaced['state.activeAssignments']).toEqual([{ revision: 1, value: [] }]);

        const fresh = await openPage(client);
        // A stale tab (loaded at r1) writes its old list and closes; this page then makes its own
        // edit to another part before its next queue.
        PARTS.assignments.writeElsewhere([]);
        PARTS.genres.write(['Fantasy']);
        const result = await queueAndFlush(fresh.engine);

        expect(result.status).toBe('collision');
        expect(server.liveParts()['state.activeAssignments']).toEqual([LINKED_QUEST]);
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.characterState.activeAssignments).toEqual([]);
        expect(server.backups[0].snapshot.data.characterState.selectedGenres).toEqual(['Fantasy']);
    });

    test('own_write_marks_are_spent_by_the_queue_that_reads_them', async () => {
        const { client, server } = await syncedDevice();
        const [losing, winning] = PARTS.assignments.values;
        const page = await collide({ client, server }, PARTS.assignments, losing, winning);

        // This page rewrites the list unchanged: its own write, read by a queue that finds
        // nothing to send. The mark is spent with it.
        PARTS.assignments.write(winning);
        expect(await queueAndFlush(page.engine)).toEqual({ status: 'idle' });

        // Then a closing stale tab leaves the overwritten list behind: no own write vouches for it.
        PARTS.assignments.writeElsewhere(losing);
        const result = await queueAndFlush(page.engine);
        expect(result.status).toBe('collision');
        expect(server.liveParts()['state.activeAssignments']).toEqual(winning);
        expect(server.backups).toHaveLength(2);
    });
});

describe('consecutive collisions on one part', () => {
    test('two_collisions_then_a_redo_of_each_losing_value_applies', async () => {
        const device = await syncedDevice();
        const { server } = device;
        const part = PARTS.form;

        // Collision 1: this device's 4 loses to 5.
        let page = await collide(device, part, '4', '5');
        expect((await loadSyncRecord('u1')).replaced['form.level']).toEqual([{ revision: 1, value: '4' }]);
        page.engine.stop();
        // Collision 2: this device's 6 loses to 7 (queued as a new value, so 4 is forgotten).
        page = await collide(device, part, '6', '7');
        expect((await loadSyncRecord('u1')).replaced['form.level']).toEqual([{ revision: 2, value: '6' }]);
        expect(server.backups).toHaveLength(2);

        // The player redoes the second losing value, then the first.
        part.write('6');
        expect(await queueAndFlush(page.engine)).toEqual({ status: 'applied' });
        expect(server.liveParts()['form.level']).toBe('6');
        part.write('4');
        expect(await queueAndFlush(page.engine)).toEqual({ status: 'applied' });
        expect(server.liveParts()['form.level']).toBe('4');
        expect(server.backups).toHaveLength(2);
        expect(page.reload).not.toHaveBeenCalled();
    });

    test('replaced_list_stays_capped_and_own_redos_of_any_entry_apply', async () => {
        const { client, server } = await syncedDevice();
        // Four overwrites of form.level by pulls (each page pulls, then goes away).
        for (const value of ['5', '6', '7', '8']) {
            server.otherDevice({ 'form.level': value });
            const page = await openPage(client);
            page.engine.stop();
        }
        const replaced = (await loadSyncRecord('u1')).replaced['form.level'];
        expect(replaced.map(e => e.value)).toEqual(['5', '6', '7']); // the newest 3; '3' dropped

        // A write of a remembered value left by another tab still clashes...
        writeFromElsewhere(STORAGE_KEYS.CHARACTER_SHEET_FORM, { ...form(), level: '6' });
        const page = await openPage(client);
        expect(server.liveParts()['form.level']).toBe('8');
        expect(server.backups).toHaveLength(1);
        page.engine.stop();

        // ...while the player's own redo of each remembered value, on a current page, applies.
        for (const value of ['5', '6', '7']) {
            const current = await openPage(client);
            PARTS.form.write(value);
            expect(await queueAndFlush(current.engine)).toEqual({ status: 'applied' });
            expect(server.liveParts()['form.level']).toBe(value);
            current.engine.stop();
        }
        expect(server.backups).toHaveLength(1);
    });
});

describe('property: after a collision, the next own edit on a fresh current page applies in one flush', () => {
    const cases = [];
    for (const [label, part] of Object.entries(PARTS)) {
        cases.push([label, 'the losing value', part, (vals) => vals[0]]);
        cases.push([label, 'a new value', part, (vals) => vals[2]]);
        cases.push([label, 'the winning value', part, (vals) => vals[1]]);
    }

    test.each(cases)('%s, redo with %s', async (_label, _what, part, pick) => {
        const device = await syncedDevice();
        const [losing, winning] = part.values;
        const page = await collide(device, part, losing, winning);
        const backups = device.server.backups.length;

        const edit = pick(part.values);
        part.write(edit);
        const result = await queueAndFlush(page.engine);
        // Writing the cloud's own value back changes nothing, so nothing is queued.
        expect(result.status).toBe(edit === winning ? 'idle' : 'applied');
        expect(device.server.liveParts()[part.key]).toEqual(edit);
        expect(device.server.backups).toHaveLength(backups);
        expect(page.reload).not.toHaveBeenCalled();
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(0);
    });
});
