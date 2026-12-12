/**
 * @jest-environment jsdom
 */
import {
    canonicalJSON,
    buildLocalSnapshot,
    writeSnapshotLocally
} from '../assets/js/services/saveSnapshot.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';

describe('saveSnapshot', () => {
    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    });

    test('canonical_json_sorts_keys_recursively', () => {
        expect(canonicalJSON({ b: 1, a: { d: 1, c: 2 } })).toBe('{"a":{"c":2,"d":1},"b":1}');
        expect(canonicalJSON([{ y: 1, x: [{ b: 2, a: 1 }] }])).toBe('[{"x":[{"a":1,"b":2}],"y":1}]');
    });

    test('build_without_strip_keeps_data_covers', async () => {
        const dataCover = 'data:image/png;base64,xx';
        safeSetJSON(STORAGE_KEYS.BOOKS, { b1: { id: 'b1', title: 'A', cover: dataCover } }, true);
        safeSetJSON(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [{ id: 'q1', coverUrl: dataCover }], true);

        const stripped = await buildLocalSnapshot();
        expect(stripped.data.characterState.books.b1.cover).toBeNull();
        expect(stripped.data.characterState.activeAssignments[0].coverUrl).toBeNull();

        const kept = await buildLocalSnapshot({ stripImages: false });
        expect(kept.data.characterState.books.b1.cover).toBe(dataCover);
        expect(kept.data.characterState.activeAssignments[0].coverUrl).toBe(dataCover);
        expect(kept.version).toBe(SCHEMA_VERSION);
    });

    test('write_snapshot_locally_suppresses_events', async () => {
        const listener = jest.fn();
        window.addEventListener('tos:localStateChanged', listener);
        try {
            await writeSnapshotLocally({
                version: SCHEMA_VERSION,
                updatedAt: new Date().toISOString(),
                data: {
                    formData: { level: '7', keeperName: 'K' },
                    characterState: { [STORAGE_KEYS.SELECTED_GENRES]: ['Fantasy'], [STORAGE_KEYS.DUSTY_BLUEPRINTS]: 4 },
                    monthlyCompletedBooks: ['x']
                }
            });
        } finally {
            window.removeEventListener('tos:localStateChanged', listener);
        }

        expect(listener).not.toHaveBeenCalled();
        expect(safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {})).toEqual({ level: '7', keeperName: 'K' });
        expect(safeGetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [])).toEqual(['x']);
        expect(characterState[STORAGE_KEYS.SELECTED_GENRES]).toEqual(['Fantasy']);
        expect(characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS]).toBe(4);
        expect(safeGetJSON(STORAGE_KEYS.DUSTY_BLUEPRINTS, null)).toBe(4);
    });

    test('write_snapshot_locally_refuses_a_newer_schema', async () => {
        await expect(writeSnapshotLocally({
            version: SCHEMA_VERSION + 1,
            data: { formData: { level: '9' }, characterState: {}, monthlyCompletedBooks: [] }
        })).rejects.toThrow('newer_schema');
        expect(safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, null)).toBeNull();
    });
});
