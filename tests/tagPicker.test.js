/**
 * @jest-environment jsdom
 *
 * The chip tag picker (utils/tagPicker.js) and the tag sheet (ui/tagSheet.js).
 */
import * as data from '../assets/js/character-sheet/data.js';
import { renderTagPicker, readTagPicker, applyTagPickerChanges, TAG_PICKER_CHANGE } from '../assets/js/utils/tagPicker.js';
import { openTagSheet } from '../assets/js/ui/tagSheet.js';

const chip = (root, id) => root.querySelector(`.tag-chip[data-tag="${id}"]`);

describe('renderTagPicker (chips)', () => {
    let container;

    beforeEach(() => {
        document.body.innerHTML = '<div id="picker" class="library-tag-picker"></div>';
        container = document.getElementById('picker');
    });

    test('chips toggle aria-pressed and readTagPicker returns the pressed ids', () => {
        renderTagPicker(container, ['fantasy']);
        expect(chip(container, 'fantasy').getAttribute('aria-pressed')).toBe('true');
        expect(chip(container, 'epistolary').getAttribute('aria-pressed')).toBe('false');
        expect(chip(container, 'epistolary').type).toBe('button');

        const changes = jest.fn();
        const plainChange = jest.fn();
        container.addEventListener(TAG_PICKER_CHANGE, changes);
        container.addEventListener('change', plainChange);
        chip(container, 'epistolary').click();
        chip(container, 'fantasy').click();
        expect(chip(container, 'epistolary').getAttribute('aria-pressed')).toBe('true');
        expect(readTagPicker(container)).toEqual(['epistolary']);
        expect(changes).toHaveBeenCalledTimes(2);
        // Not a form `change`: the character sheet's form persistence must not see chip toggles
        expect(plainChange).not.toHaveBeenCalled();
    });

    test('re-rendering the same container keeps one toggle per click', () => {
        renderTagPicker(container, []);
        renderTagPicker(container, []);
        chip(container, 'fantasy').click();
        expect(readTagPicker(container)).toEqual(['fantasy']);
    });

    test('search filters chips by label and keeps pressed ones visible', () => {
        renderTagPicker(container, ['fantasy']);
        const search = container.querySelector('.tag-picker__search');
        expect(search.getAttribute('aria-label')).toBe('Search tags');
        const epistolary = data.bookTags.find(tag => tag.id === 'epistolary');
        search.value = epistolary.label.slice(0, 5);
        search.dispatchEvent(new Event('input'));
        expect(chip(container, 'epistolary').hidden).toBe(false);
        expect(chip(container, 'fantasy').hidden).toBe(false); // pressed
        expect(chip(container, 'cozy').hidden).toBe(true);
        // a group with nothing visible hides with its heading
        expect(Array.from(container.querySelectorAll('.tag-picker__group')).some(group => group.hidden)).toBe(true);

        search.value = '';
        search.dispatchEvent(new Event('input'));
        expect(container.querySelectorAll('.tag-chip[hidden]')).toHaveLength(0);
    });

    test('rewarding tags are marked', () => {
        renderTagPicker(container, [], new Set(['series']));
        expect(chip(container, 'series').classList.contains('tag-chip--rewarding')).toBe(true);
        expect(chip(container, 'series').querySelector('.tag-chip__reward')).toBeTruthy();
        expect(chip(container, 'fantasy').classList.contains('tag-chip--rewarding')).toBe(false);
    });

    test('the Blood Fury Tattoo tag can be picked', () => {
        renderTagPicker(container, []);
        const tag = chip(container, 'rage-retribution');
        expect(tag.textContent).toContain('Rage / Retribution of the Oppressed');
        tag.click();
        expect(readTagPicker(container)).toEqual(['rage-retribution']);
    });

    test('reader-scope note', () => {
        renderTagPicker(container, []);
        expect(chip(container, 'new-author').querySelector('.tag-chip__note').textContent).toBe('just you');
        expect(chip(container, 'fantasy').querySelector('.tag-chip__note')).toBeNull();
    });

    test('type-derived ids are not rendered as toggles', () => {
        renderTagPicker(container, ['audio']);
        expect(chip(container, 'audio')).toBeNull();
        // In the tag sheet they show pressed and fixed, and are never read back
        renderTagPicker(container, [], new Set(), { readOnly: new Set(['audio']) });
        expect(chip(container, 'audio').disabled).toBe(true);
        expect(chip(container, 'audio').getAttribute('aria-pressed')).toBe('true');
        chip(container, 'audio').click();
        expect(readTagPicker(container)).toEqual([]);
    });

    test('labels go in as text, never markup', () => {
        const original = data.bookTags.splice(0, data.bookTags.length,
            { id: 'fx-xss', label: '<img src=x onerror="window.__xss=1">', category: 'genre' });
        try {
            renderTagPicker(container, []);
            expect(container.querySelector('img')).toBeNull();
            expect(chip(container, 'fx-xss').textContent).toContain('<img');
        } finally {
            data.bookTags.splice(0, data.bookTags.length, ...original);
        }
    });

    test('applyTagPickerChanges semantics are unchanged (D4, D12)', () => {
        expect(applyTagPickerChanges(['a', 'refresh'], ['a'], ['b'])).toEqual(['refresh', 'b']);
    });
});

describe('openTagSheet', () => {
    beforeEach(() => {
        document.body.innerHTML = '<button id="trigger">Edit</button>';
        loadShellSheet('tag-sheet');
        localStorage.clear();
    });

    test('resolves the picked ids on Done and null on Cancel, writes nothing', async () => {
        const setItem = jest.spyOn(Storage.prototype, 'setItem');
        try {
            const trigger = document.getElementById('trigger');
            const root = document.getElementById('tag-sheet');

            const done = openTagSheet({ selected: ['fantasy'], applicable: new Set(['series']), trigger });
            expect(root.hidden).toBe(false);
            chip(root, 'series').click();
            root.querySelector('[data-tag-sheet-done]').click();
            expect((await done).sort()).toEqual(['fantasy', 'series']);
            expect(root.hidden).toBe(true);

            const cancelled = openTagSheet({ selected: ['fantasy'], trigger });
            chip(root, 'cozy').click();
            root.querySelector('.sheet__footer [data-sheet-close]').click();
            await expect(cancelled).resolves.toBeNull();

            const escaped = openTagSheet({ selected: [], trigger });
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            await expect(escaped).resolves.toBeNull();
            expect(document.activeElement).toBe(trigger);

            expect(setItem).not.toHaveBeenCalled();
        } finally {
            setItem.mockRestore();
        }
    });

    test('a second open resolves the first with null', async () => {
        const first = openTagSheet({ selected: ['fantasy'] });
        const second = openTagSheet({ selected: ['cozy'] });
        await expect(first).resolves.toBeNull();
        document.querySelector('#tag-sheet [data-tag-sheet-done]').click();
        await expect(second).resolves.toEqual(['cozy']);
    });

    test('Enter in the search box does not submit a surrounding form', () => {
        openTagSheet({ selected: [] });
        const search = document.querySelector('#tag-sheet .tag-picker__search');
        const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        search.dispatchEvent(enter);
        expect(enter.defaultPrevented).toBe(true);
        document.querySelector('#tag-sheet [data-sheet-close]').click();
    });

    test('read-only chips are shown but never returned', async () => {
        const root = document.getElementById('tag-sheet');
        const picked = openTagSheet({ selected: ['fantasy'], readOnly: new Set(['audio']) });
        expect(chip(root, 'audio').disabled).toBe(true);
        root.querySelector('[data-tag-sheet-done]').click();
        await expect(picked).resolves.toEqual(['fantasy']);
    });
});

