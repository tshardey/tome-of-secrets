/**
 * @jest-environment jsdom
 *
 * `form.previousLevel` churn (2026-12-14 production sync data).
 *
 * previousLevel lives in the form blob but has no form element. CharacterController added it on
 * every page load when missing, and both form writers (the autosave and saveState) rebuilt the
 * blob from form elements only, so every form save deleted it again. Cloud sync v2 stores each
 * form field as its own part: two devices kept flipping `form.previousLevel` between a value
 * and deleted, and each flip that crossed the other device's write was a collision (a backup
 * and a reload).
 *
 * Two devices here take turns on the real sheet code (loadState, CharacterController, the form
 * autosave) and the real engine. Each device has its own localStorage and sync record; a
 * "visit" is one page load on one device. Changes queued at pagehide go up on the next visit,
 * on the revisions that page loaded with, so the devices' writes cross.
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests, beginInitialPullGate } from '../assets/js/services/syncBoot.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import { __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { loadState, saveState, characterState, resetStateLoadedForTests } from '../assets/js/character-sheet/state.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { CharacterController } from '../assets/js/controllers/CharacterController.js';
import { initializeFormPersistence } from '../assets/js/character-sheet/formPersistence.js';
import * as data from '../assets/js/character-sheet/data.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

const FORM = { keeperName: 'Keeper', level: '4', 'xp-current': '10', smp: '2', keeperBackground: '', previousLevel: '4' };

const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});

function memoryBackend() {
    const records = new Map();
    return {
        async get(userId) { return records.has(userId) ? JSON.parse(records.get(userId)) : undefined; },
        async put(record) { records.set(record.userId, JSON.stringify(record)); }
    };
}

/** A browser: its own localStorage contents and sync record store. */
function device() {
    return { storage: null, backend: memoryBackend() };
}

let current = null;
function switchTo(next) {
    if (current) {
        current.storage = Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]));
    }
    localStorage.clear();
    for (const [k, v] of Object.entries(next.storage || {})) localStorage.setItem(k, v);
    __setSyncStoreBackendForTests(next.backend);
    resetSchemaWriteGateForTests();
    __resetInitialPullGateForTests();
    resetStateLoadedForTests();
    current = next;
}

let engines;
async function startEngine(client) {
    const reload = jest.fn();
    const engine = createSyncEngine({ supabase: client, userId: 'u1', reload, debounceMs: 60000, pollMs: 600000 });
    engines.push(engine);
    expect(await engine.start()).toBe('ready');
    return engine;
}

/** The sheet's page load: loadState fills the form, CharacterController, the form autosave. */
async function loadSheet() {
    document.body.innerHTML = `
        <form id="character-sheet">
            <input type="text" id="keeperName" />
            <input type="number" id="level" />
            <input type="number" id="xp-current" />
            <input type="number" id="smp" />
            <select id="keeperBackground"><option value="">--</option></select>
        </form>`;
    const sheet = document.getElementById('character-sheet');
    await loadState(sheet);
    const controller = new CharacterController(new StateAdapter(characterState), sheet, {
        // the sheet's renderers are out of scope here: every ui call is a no-op
        ui: new Proxy({}, { get: () => () => {} }), data, saveState: () => saveState(sheet)
    });
    controller.initialize();
    initializeFormPersistence(sheet, 0);
    return sheet;
}

/** The player types into a field; the autosave runs. */
async function edit(id, value) {
    const input = document.getElementById(id);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await tick(5);
}

/** One page load on `dev`: sync at start, load the sheet, edit, then sync now or leave it queued. */
async function visit(dev, client, { field, value, leave }) {
    switchTo(dev);
    // As cloudAuth does: the gate holds the sheet until the first pull, so the page captures
    // the revisions it loads with.
    const gate = beginInitialPullGate();
    const engine = await startEngine(client);
    gate.settle();
    await loadSheet();
    await edit(field, value);
    if (leave === 'syncNow') {
        await engine.syncNow();
    } else {
        // The tab closes: its changes are queued on its revisions, sent at the next visit.
        window.dispatchEvent(new Event('pagehide'));
        await tick(); await tick();
    }
    engine.stop();
}

beforeEach(() => {
    localStorage.clear();
    engines = [];
    current = null;
    jest.spyOn(window, 'confirm').mockImplementation(() => { throw new Error('unexpected prompt'); });
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    engines.forEach(e => e.stop());
    __setSyncStoreBackendForTests(null);
    __resetInitialPullGateForTests();
    jest.restoreAllMocks();
});

test('two devices loading the sheet and editing never delete form.previousLevel or collide', async () => {
    const pc = device();
    const phone = device();
    const { client, server } = createFakeSyncServer();

    // Both devices synced the same save (r1), previousLevel included.
    switchTo(pc);
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, FORM, true);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
    const shared = Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]));
    server.otherDevice(Object.fromEntries(snapshotToParts(await buildLocalSnapshot())));
    (await startEngine(client)).stop();
    phone.storage = shared;
    switchTo(phone);
    (await startEngine(client)).stop();

    await visit(phone, client, { field: 'xp-current', value: '20' });
    await visit(pc, client, { field: 'keeperName', value: 'Keeper!', leave: 'syncNow' });
    await visit(phone, client, { field: 'smp', value: '3' });
    await visit(pc, client, { field: 'xp-current', value: '30' });
    await visit(phone, client, { field: 'keeperName', value: 'Keeper?', leave: 'syncNow' });
    await visit(pc, client, { field: 'smp', value: '4', leave: 'syncNow' });

    const sent = server.calls
        .filter(c => c.name === 'tos_apply_change_set')
        .flatMap(c => c.args.p_changes)
        .filter(c => c.part_key === 'form.previousLevel');
    expect(sent.filter(c => c.deleted)).toEqual([]);
    expect(server.backups).toHaveLength(0);
    expect(server.liveParts()['form.previousLevel']).toBe('4');
    expect(form().previousLevel).toBe('4');
    // every edit landed
    expect(server.liveParts()).toEqual(expect.objectContaining({
        'form.keeperName': 'Keeper?',
        'form.xp-current': '30',
        'form.smp': '4'
    }));
});
