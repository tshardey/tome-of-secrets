/**
 * @jest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import {
    PART_KEY_RE,
    snapshotToParts,
    partsToSnapshot,
    partsEqual,
    diffParts,
    isSendablePartKey,
    keepLocalCovers
} from '../assets/js/services/saveParts.js';

// Shared with supabase/tos-tests/split-fixtures.test.sql (the server's tos_split_save).
const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'save-parts-cases.json'), 'utf8'));

describe('saveParts', () => {
    test('snapshot_to_parts_matches_fixtures', () => {
        expect(CASES.length).toBeGreaterThanOrEqual(6);
        for (const c of CASES) {
            expect({ name: c.name, parts: Object.fromEntries(snapshotToParts(c.snapshot)) })
                .toEqual({ name: c.name, parts: c.parts });
        }
    });

    test('empty_looking_values_are_parts_not_absent', () => {
        const parts = snapshotToParts(CASES.find(c => c.name === 'empty-looking values are values').snapshot);
        expect(parts.has('state.series')).toBe(true);
        expect(parts.get('state.series')).toBeNull();
        expect(parts.get('form.keeperName')).toBe('');
        expect(parts.get('state.dustyBlueprints')).toBe(0);
        expect(parts.get('state.flag')).toBe(false);
        expect(parts.get('state.completedWings')).toEqual([]);
    });

    test('parts_round_trip', () => {
        for (const c of CASES) {
            const parts = snapshotToParts(c.snapshot);
            const snap = partsToSnapshot(parts, 20);
            expect(snap.version).toBe(20);
            expect(Object.fromEntries(snapshotToParts(snap))).toEqual({
                // partsToSnapshot always writes monthlyCompletedBooks ([] when missing), as the server does
                monthlyCompletedBooks: [],
                ...Object.fromEntries(parts)
            });
        }
    });

    test('parts_to_snapshot_keeps_proto_named_keys_as_own_keys', () => {
        const snap = partsToSnapshot(new Map([['form.__proto__', 'x']]), 20);
        expect(Object.prototype.hasOwnProperty.call(snap.data.formData, '__proto__')).toBe(true);
        expect(Object.getPrototypeOf(snap.data.formData)).toBe(Object.prototype);
    });

    test('parts_to_snapshot_fills_missing_groups', () => {
        const snap = partsToSnapshot(new Map(), null);
        expect(snap.version).toBeNull();
        expect(snap.data).toEqual({ formData: {}, characterState: {}, monthlyCompletedBooks: [] });
    });

    test('diff_ignores_key_order_and_rewrites', () => {
        const a = new Map([['state.books', { b1: { title: 'Dune', status: 'reading' } }], ['form.level', '3']]);
        const b = new Map([['form.level', '3'], ['state.books', { b1: { status: 'reading', title: 'Dune' } }]]);
        expect(diffParts(a, b)).toEqual({ changed: [], deleted: [] });
    });

    test('diff_reports_changed_new_and_deleted_parts', () => {
        const current = new Map([['form.level', '4'], ['form.smp', '0'], ['state.series', null]]);
        const expected = new Map([['form.level', '3'], ['form.keeperName', 'K'], ['state.series', null], ['form.a', 1]]);
        expect(diffParts(current, expected)).toEqual({
            changed: ['form.level', 'form.smp'],
            deleted: ['form.a', 'form.keeperName']
        });
    });

    test('parts_equal_treats_undefined_as_absent', () => {
        expect(partsEqual(undefined, undefined)).toBe(true);
        expect(partsEqual(undefined, null)).toBe(false);
        expect(partsEqual(null, undefined)).toBe(false);
        expect(partsEqual('', 0)).toBe(false);
        expect(partsEqual([], {})).toBe(false);
        expect(partsEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    });

    test('snapshot_to_parts_flags_unsendable_keys', () => {
        expect(PART_KEY_RE.source).toBe('^(state\\.|form\\.)[^.]+$|^monthlyCompletedBooks$');
        expect(isSendablePartKey('form.a.b')).toBe(false);
        expect(isSendablePartKey('form.')).toBe(false);
        expect(isSendablePartKey('state.a.b')).toBe(false);
        expect(isSendablePartKey('state.')).toBe(false);
        expect(isSendablePartKey('evil')).toBe(false);
        expect(isSendablePartKey('form.xp-current')).toBe(true);
        expect(isSendablePartKey('state.books')).toBe(true);
        expect(isSendablePartKey('monthlyCompletedBooks')).toBe(true);
        // snapshotToParts still yields it; the engine is the one that leaves it out
        expect(snapshotToParts({ data: { formData: { 'a.b': '1' } } }).has('form.a.b')).toBe(true);
    });

    test('keep_local_covers_by_book_and_quest_id', () => {
        const dataUri = 'data:image/png;base64,xx';
        // books: kept on an id match
        const books = keepLocalCovers('state.books',
            { b1: { title: 'A', cover: null }, b2: { title: 'B', cover: null } },
            { b1: { title: 'old', cover: dataUri }, b3: { cover: dataUri } });
        expect(books).toEqual({ b1: { title: 'A', cover: dataUri }, b2: { title: 'B', cover: null } });
        // a non-data: local cover, or a non-null incoming cover, loses
        expect(keepLocalCovers('state.books', { b1: { cover: null } }, { b1: { cover: 'https://x/y.jpg' } }))
            .toEqual({ b1: { cover: null } });
        expect(keepLocalCovers('state.books', { b1: { cover: 'https://new' } }, { b1: { cover: dataUri } }))
            .toEqual({ b1: { cover: 'https://new' } });

        for (const key of ['state.activeAssignments', 'state.completedQuests', 'state.discardedQuests']) {
            const quests = keepLocalCovers(key,
                [{ id: 'q1', coverUrl: null }, { id: 'q2', coverUrl: null }],
                [{ id: 'q1', coverUrl: dataUri }, { id: 'q9', coverUrl: dataUri }]);
            expect(quests).toEqual([{ id: 'q1', coverUrl: dataUri }, { id: 'q2', coverUrl: null }]);
        }
        expect(keepLocalCovers('state.completedQuests', [{ id: 'q1', coverUrl: null }], [{ id: 'q1', coverUrl: 'https://x' }]))
            .toEqual([{ id: 'q1', coverUrl: null }]);

        // other parts come back unchanged
        const incoming = { cover: null };
        expect(keepLocalCovers('state.inventoryItems', incoming, { cover: dataUri })).toBe(incoming);
        expect(keepLocalCovers('state.books', null, { b1: { cover: dataUri } })).toBeNull();
    });
});
