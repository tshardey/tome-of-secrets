/**
 * @jest-environment jsdom
 *
 * Every save announces its part (cloud save sync, Stage 3 Task 1).
 *
 * The sync engine stamps a part as this tab's write when it sees the part's
 * `tos:localStateChanged` event. A state key that fires nothing can never be stamped, so the
 * allowlist in storage.js is derived from CHARACTER_STATE_KEYS instead of a hand list that
 * drifted (`series`, `claimedCountries` and `effectCooldowns` used to fire nothing).
 *
 * jsdom has no IndexedDB, so the IndexedDB-backed keys take setStateKey's localStorage path
 * here: that path must announce them too.
 */
import { setStateKey, LARGE_STATE_KEYS as PERSISTENCE_LARGE_KEYS } from '../assets/js/character-sheet/persistence.js';
import { CHARACTER_STATE_KEYS, LARGE_STATE_KEYS, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeSetJSON } from '../assets/js/utils/storage.js';
import { resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';

function recordEvents() {
    const events = [];
    const listener = (event) => events.push(event.detail);
    window.addEventListener('tos:localStateChanged', listener);
    return { events, stop: () => window.removeEventListener('tos:localStateChanged', listener) };
}

describe('storage events', () => {
    let recorder;

    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        recorder = recordEvents();
    });

    afterEach(() => recorder.stop());

    test.each([...CHARACTER_STATE_KEYS])('every_character_state_key_announces_its_key: %s', async (key) => {
        await setStateKey(key, { sample: key });
        expect(recorder.events).toHaveLength(1);
        expect(recorder.events[0].key).toBe(key);
    });

    test.each([...CHARACTER_STATE_KEYS])('suppressed_writes_stay_silent: %s', async (key) => {
        await setStateKey(key, { sample: key }, true);
        expect(recorder.events).toHaveLength(0);
    });

    test('small state keys written with safeSetJSON announce themselves', () => {
        const small = CHARACTER_STATE_KEYS.filter(key => !LARGE_STATE_KEYS.has(key));
        expect(small).toEqual(expect.arrayContaining([
            STORAGE_KEYS.SERIES, STORAGE_KEYS.CLAIMED_COUNTRIES, STORAGE_KEYS.EFFECT_COOLDOWNS
        ]));
        for (const key of small) safeSetJSON(key, 1);
        expect(recorder.events.map(e => e.key)).toEqual(small);
    });

    test('the form and the monthly books still announce; other keys do not', () => {
        safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
        safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, []);
        safeSetJSON(STORAGE_KEYS.ARCHIVE_GROUP_BY, 'month');
        expect(recorder.events.map(e => e.key)).toEqual([
            STORAGE_KEYS.CHARACTER_SHEET_FORM, STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS
        ]);
    });

    test('LARGE_STATE_KEYS lives in storageKeys.js and persistence.js re-exports it', () => {
        expect(PERSISTENCE_LARGE_KEYS).toBe(LARGE_STATE_KEYS);
        expect(LARGE_STATE_KEYS.has(STORAGE_KEYS.BOOKS)).toBe(true);
    });
});
