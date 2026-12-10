/**
 * @jest-environment jsdom
 */
import { FinishedListController, countLine } from '../assets/js/controllers/FinishedListController.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';

const genre = (book, dateCompleted, extra = {}) => ({
    id: `q-${book}`,
    type: '♥ Organize the Stacks',
    prompt: 'Fantasy: Read a fantasy book.',
    book,
    dateCompleted,
    ...extra
});

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const headings = () => $$('.finished-list__month-title').map((h) => h.firstChild.textContent.trim());
const books = () => $$('.today-done__book').map((p) => p.textContent);

function search(value) {
    const input = $('[data-finished-search]');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('FinishedListController', () => {
    let stateAdapter;
    let controller;

    beforeEach(() => {
        localStorage.clear();
        loadHTML('_includes/character-sheet/tabs/finished.html');
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [
            genre('The Starless Orchard', '2026-11-14'),
            genre('Piranesi', '2026-12-02'),
            genre('Legacy Book', undefined),
            genre('Wild Magic', '2026-12-08')
        ];
        characterState[STORAGE_KEYS.BOOKS] = {};
        stateAdapter = new StateAdapter(characterState);
        controller = new FinishedListController(stateAdapter, null, {});
        controller.initialize();
    });

    afterEach(() => controller.destroy());

    it('renders month headings newest first and the cards in each', () => {
        expect(headings()).toEqual(['December 2026', 'November 2026', 'Undated']);
        expect($$('.finished-list__month-count').map((s) => s.textContent)).toEqual(['(2)', '(1)', '(1)']);
        expect(books()).toEqual(['Wild Magic', 'Piranesi', 'The Starless Orchard', 'Legacy Book']);
        expect($('[data-finished-count]').textContent).toBe('4 finished quests');
        // Each month is a labelled section
        const section = $('.finished-list__month');
        expect(document.getElementById(section.getAttribute('aria-labelledby'))).not.toBeNull();
    });

    it('filters on input and updates the count', () => {
        search('pira');
        expect(books()).toEqual(['Piranesi']);
        expect(headings()).toEqual(['December 2026']);
        expect($('[data-finished-count]').textContent).toBe('1 of 4 finished quests');
    });

    it('shows the no-match message as text', () => {
        search('<b>nope</b>');
        expect($('[data-finished-list] b')).toBeNull();
        expect($('[data-finished-list]').textContent).toBe('No finished quests match “<b>nope</b>”.');
        expect($('[data-finished-count]').textContent).toBe('0 of 4 finished quests');
    });

    it('renders a book title with markup as text', () => {
        stateAdapter.addCompletedQuests(genre('<b>x</b>', '2026-12-09'));
        expect($('[data-finished-list] b')).toBeNull();
        expect(books()[0]).toBe('<b>x</b>');
    });

    it('re-renders on COMPLETED_QUESTS_CHANGED and keeps the search', () => {
        search('orchard');
        stateAdapter.addCompletedQuests(genre('Another Orchard', '2026-12-09'));
        expect($('[data-finished-search]').value).toBe('orchard');
        expect(books()).toEqual(['Another Orchard', 'The Starless Orchard']);
        expect($('[data-finished-count]').textContent).toBe('2 of 5 finished quests');
    });

    it('clearing the search restores every group', () => {
        search('pira');
        search('');
        expect(headings()).toEqual(['December 2026', 'November 2026', 'Undated']);
        expect($('[data-finished-count]').textContent).toBe('4 finished quests');
    });

    it('Enter in the search does not submit the page form', () => {
        const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        $('[data-finished-search]').dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
    });

    it('shows the empty state with no finished quests', () => {
        controller.destroy();
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [];
        controller = new FinishedListController(new StateAdapter(characterState), null, {});
        controller.initialize();
        expect($('[data-finished-list]').textContent).toBe('Nothing finished yet.');
        expect($('[data-finished-count]').textContent).toBe('');
    });

    it('does nothing without the panel', () => {
        document.body.innerHTML = '';
        const other = new FinishedListController(stateAdapter, null, {});
        expect(() => other.initialize()).not.toThrow();
        expect(() => other.render()).not.toThrow();
    });
});

describe('countLine', () => {
    it('counts with and without a search', () => {
        expect(countLine({ total: 1, matched: 1, query: '' })).toBe('1 finished quest');
        expect(countLine({ total: 40, matched: 12, query: 'x' })).toBe('12 of 40 finished quests');
    });
});
