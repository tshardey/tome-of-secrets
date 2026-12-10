import { buildFinishedListViewModel } from '../assets/js/viewModels/finishedListViewModel.js';
import { describeQuest } from '../assets/js/viewModels/questSummary.js';
import * as data from '../assets/js/character-sheet/data.js';

const genre = (overrides = {}) => ({
    type: '♥ Organize the Stacks',
    prompt: 'Fantasy: Read a fantasy book.',
    book: '',
    ...overrides
});

const QUESTS = [
    genre({ id: 'nov', book: 'The Starless Orchard', dateCompleted: '2026-11-14' }),
    genre({ id: 'dec1', book: 'Piranesi (Reissue)', dateCompleted: '2026-12-02' }),
    genre({ id: 'old', book: 'Legacy Book' }),
    genre({ id: 'dec2', bookId: 'b1', prompt: 'Read a book with .* in the title', dateCompleted: '2026-12-08' })
];
const BOOKS = { b1: { id: 'b1', title: 'Wild Magic' } };
const getBook = (id) => BOOKS[id] || null;

const build = (query) => buildFinishedListViewModel({ completedQuests: QUESTS, getBook, query });
const books = (vm) => vm.groups.flatMap((g) => g.items.map((item) => item.book));

describe('buildFinishedListViewModel', () => {
    it('groups by month, newest first, with the undated group last', () => {
        const vm = build('');
        expect(vm.groups.map((g) => g.monthKey)).toEqual(['2026-12', '2026-11', '']);
        expect(vm.groups.map((g) => g.count)).toEqual([2, 1, 1]);
        expect(vm.groups.map((g) => g.monthLabel)).toEqual(['December 2026', 'November 2026', 'Undated']);
        expect(vm.total).toBe(4);
        expect(vm.matched).toBe(4);
        expect(books(vm)).toEqual(['Wild Magic', 'Piranesi (Reissue)', 'The Starless Orchard', 'Legacy Book']);
    });

    it('each item is describeQuest plus the date label', () => {
        const vm = build('');
        expect(vm.groups[0].items[0]).toEqual({ ...describeQuest(QUESTS[3], { getBook }), dateLabel: 'Dec 8' });
        expect(vm.groups[2].items[0]).toEqual({ ...describeQuest(QUESTS[2], { getBook }), dateLabel: '' });
    });

    it('matches a trimmed query in any case', () => {
        const vm = build('  STARLESS ');
        expect(books(vm)).toEqual(['The Starless Orchard']);
        expect(vm.query).toBe('STARLESS');
        expect(vm.matched).toBe(1);
        expect(vm.total).toBe(4);
    });

    it('treats regex characters literally', () => {
        expect(() => build('(')).not.toThrow();
        expect(books(build('('))).toEqual(['Piranesi (Reissue)']);
        expect(books(build('.*'))).toEqual(['Wild Magic']);
        expect(build('[').matched).toBe(0);
    });

    it('matches a prompt with no book', () => {
        const vm = buildFinishedListViewModel({
            completedQuests: [genre({ prompt: 'Read a book about dragons', dateCompleted: '2026-12-01' })],
            query: 'dragons'
        });
        expect(vm.matched).toBe(1);
        expect(vm.groups[0].items[0].book).toBe('');
    });

    it('matches the specific name (an encounter) that is in neither the book nor the prompt', () => {
        const room = data.dungeonRooms['2'];
        const encounterName = Object.keys(room.encounters)[0];
        const quest = { type: '♠ Dungeon Crawl', roomNumber: '2', isEncounter: true, encounterName, isBefriend: true,
            prompt: room.encounters[encounterName].befriend, book: 'Piranesi', dateCompleted: '2026-12-01' };
        const summary = describeQuest(quest);
        expect(summary.specific).toBe(`Befriended ${encounterName}`);
        expect(`${summary.book} ${summary.prompt}`.toLowerCase()).not.toContain('befriended');
        const vm = buildFinishedListViewModel({ completedQuests: [quest, ...QUESTS], getBook, query: 'BEFRIENDED' });
        expect(books(vm)).toEqual(['Piranesi']);
    });

    it('gives no groups when nothing matches', () => {
        const vm = build('zzz no such book');
        expect(vm.groups).toEqual([]);
        expect(vm.matched).toBe(0);
        expect(vm.total).toBe(4);
    });

    it('handles no quests', () => {
        expect(buildFinishedListViewModel()).toEqual({ groups: [], total: 0, matched: 0, query: '' });
    });
});
