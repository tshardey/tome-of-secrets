import { buildTodayViewModel } from '../assets/js/viewModels/todayViewModel.js';
import * as data from '../assets/js/character-sheet/data.js';

const finished = (n, extra = {}) => ({
    type: '♥ Organize the Stacks',
    prompt: `Genre${n}: read`,
    book: `Book ${n}`,
    ...extra
});

describe('buildTodayViewModel', () => {
    it('recently finished is newest-first and capped at 5', () => {
        const completed = [
            finished(1, { dateCompleted: '2026-12-01T10:00:00.000Z' }),
            finished(2, { dateCompleted: '2026-12-05T10:00:00.000Z' }),
            finished(3, { dateAdded: '2026-12-07T10:00:00.000Z' }), // no dateCompleted: sorts by dateAdded
            finished(4, { dateCompleted: '2026-12-03T10:00:00.000Z' }),
            finished(5, { dateCompleted: '2026-11-20T10:00:00.000Z' }),
            finished(6, { month: 'October', year: '2026' }), // month/year only: oldest
            finished(7, { dateCompleted: '2026-12-08' })
        ];
        const vm = buildTodayViewModel({ completedQuests: completed });
        expect(vm.recentlyFinished.map((q) => q.book)).toEqual(['Book 7', 'Book 3', 'Book 2', 'Book 4', 'Book 1']);
        expect(vm.recentlyFinished[0].dateLabel).toBe('Dec 8');
        expect(vm.recentlyFinished[0].specific).toBe('Genre7');
    });

    it('honours recentLimit and keeps list order on equal dates', () => {
        const same = '2026-12-05T10:00:00.000Z';
        const completed = [finished(1, { dateCompleted: same }), finished(2, { dateCompleted: same }), finished(3, { dateCompleted: same })];
        expect(buildTodayViewModel({ completedQuests: completed, recentLimit: 2 }).recentlyFinished.map((q) => q.book))
            .toEqual(['Book 3', 'Book 2']);
        expect(buildTodayViewModel({ completedQuests: completed, recentLimit: 0 }).recentlyFinished).toEqual([]);
    });

    it('a month-only quest gets a month label', () => {
        const vm = buildTodayViewModel({ completedQuests: [finished(1, { month: 'October', year: '2026' })] });
        expect(vm.recentlyFinished[0].dateLabel).toBe('Oct 2026');
    });

    it('reading-now keeps array indexes', () => {
        const active = [finished(1), finished(2, { bookId: 'b2' }), finished(3)];
        const vm = buildTodayViewModel({ activeQuests: active, getBook: () => ({ title: 'Linked' }) });
        expect(vm.readingNow.map((r) => r.index)).toEqual([0, 1, 2]);
        expect(vm.readingNow[1].summary.book).toBe('Linked');
    });

    it('a quest without a book has hasBook false', () => {
        const vm = buildTodayViewModel({ activeQuests: [finished(1, { book: '' }), finished(2)] });
        expect(vm.readingNow[0].hasBook).toBe(false);
        expect(vm.readingNow[1].hasBook).toBe(true);
        // A link to a deleted book with no stored title can't be completed: offer Link book.
        const gone = buildTodayViewModel({ activeQuests: [finished(1, { book: '', bookId: 'deleted' })] });
        expect(gone.readingNow[0].hasBook).toBe(false);
    });

    it('passes cover urls through getCoverUrl', () => {
        const vm = buildTodayViewModel({
            activeQuests: [finished(1)],
            getCoverUrl: (q) => (q.book === 'Book 1' ? 'https://covers/1.jpg' : null)
        });
        expect(vm.readingNow[0].coverUrl).toBe('https://covers/1.jpg');
    });

    it('a restoration quest reports blueprints short', () => {
        const restoration = {
            type: '🔨 Restoration Project',
            prompt: 'Read a non-fiction book.',
            book: 'Index',
            restorationData: { projectId: 'restore-card-catalog', projectName: 'Restore the Card Catalog System', wingName: 'Wing 1', cost: 25 }
        };
        const vm = buildTodayViewModel({ activeQuests: [restoration, finished(2)], blueprints: 10 });
        expect(vm.readingNow[0].isRestoration).toBe(true);
        expect(vm.readingNow[0].blueprintsShort).toBe(15);
        expect(vm.readingNow[1].blueprintsShort).toBe(0);
        expect(vm.restoration.blueprints).toBe(10);
        expect(vm.restoration.projects).toEqual([
            { name: 'Restore the Card Catalog System', wingName: 'Wing 1', cost: 25, short: 15, onHand: 10 }
        ]);

        const enough = buildTodayViewModel({ activeQuests: [restoration], blueprints: 30 });
        expect(enough.readingNow[0].blueprintsShort).toBe(0);
    });

    it('restoration progress counts come from the catalog', () => {
        const vm = buildTodayViewModel({ completedProjects: ['restore-card-catalog'], completedWings: [] });
        expect(vm.restoration.projectsDone).toBe(1);
        expect(vm.restoration.totalProjects).toBe(Object.keys(data.restorationProjects).length);
        expect(vm.restoration.wingsRestored).toBe(0);
        expect(vm.restoration.totalWings).toBe(Object.keys(data.wings).length);
    });

    it('month-end total comes from the payout passed in', () => {
        const rows = [{ key: 'a', name: 'A', isActive: true, daysUsed: 2, total: 2 }];
        const vm = buildTodayViewModel({ atmosphereRows: rows, payout: { dollars: 17 } });
        expect(vm.atmosphere.monthEndDollars).toBe(17);
        expect(vm.atmosphere.rows).toBe(rows);
        expect(vm.isEmpty.atmosphere).toBe(false);
    });

    it('only inactive buffs count as an empty atmosphere', () => {
        const vm = buildTodayViewModel({
            atmosphereRows: [
                { key: 'a', isActive: false },
                { key: 'cat', isActive: true, isModifierItem: true }
            ]
        });
        expect(vm.isEmpty.atmosphere).toBe(true);
    });

    it('loadout and keeper use display names', () => {
        const backgroundKey = Object.keys(data.keeperBackgrounds).find((k) => k);
        const sanctumKey = Object.keys(data.sanctumBenefits)[0];
        const vm = buildTodayViewModel({
            inventoryVm: {
                equippedItems: [{ name: 'Tome-Bound Cat', type: 'Familiar', img: 'cat.png', extra: 1 }],
                totalEquippedSlots: 1,
                expectedTotalSlots: 3
            },
            keeper: { school: 'Divination', background: backgroundKey, sanctum: sanctumKey, booksThisMonth: '4' }
        });
        expect(vm.loadout).toEqual({ items: [{ name: 'Tome-Bound Cat', type: 'Familiar', img: 'cat.png' }], used: 1, total: 3, emptySlots: 2 });
        expect(vm.keeper).toEqual({
            school: 'Divination',
            background: data.keeperBackgrounds[backgroundKey].name,
            sanctum: data.getSanctumBenefit(sanctumKey).name,
            booksThisMonth: 4,
            booksCap: 10
        });
        expect(vm.isEmpty.loadout).toBe(false);
    });

    it('restoration projects carry the blueprints on hand, capped at each cost', () => {
        const project = (name, cost) => ({
            type: '🔨 Restoration Project',
            restorationData: { projectId: name, projectName: name, cost }
        });
        const vm = buildTodayViewModel({ activeQuests: [project('Nook', 60), project('Lamp', 30)], blueprints: 40 });
        expect(vm.restoration.projects.map((p) => [p.name, p.onHand, p.cost])).toEqual([
            ['Nook', 40, 60],
            ['Lamp', 30, 30]
        ]);
    });

    it('loadout counts empty slots, never negative', () => {
        const emptySlots = (used, total) => buildTodayViewModel({
            inventoryVm: { equippedItems: [], totalEquippedSlots: used, expectedTotalSlots: total }
        }).loadout.emptySlots;
        expect(emptySlots(2, 4)).toBe(2);
        expect(emptySlots(5, 3)).toBe(0);
        expect(emptySlots(0, 0)).toBe(0);
    });

    it('empty everything', () => {
        const vm = buildTodayViewModel({});
        expect(vm.isEmpty).toEqual({ readingNow: true, recentlyFinished: true, atmosphere: true, loadout: true });
        expect(vm.atmosphere.monthEndDollars).toBe(0);
        expect(vm.keeper).toEqual({ school: '', background: '', sanctum: '', booksThisMonth: 0, booksCap: 10 });
        expect(vm.loadout).toEqual({ items: [], used: 0, total: 0, emptySlots: 0 });
        const json = JSON.stringify(vm);
        expect(json).not.toMatch(/undefined|NaN/);
        expect(json).not.toMatch(/null,"used"/);
    });

    it('survives garbage inputs', () => {
        const vm = buildTodayViewModel({
            activeQuests: null,
            completedQuests: 'nope',
            payout: { dollars: NaN },
            blueprints: 'x',
            completedProjects: null,
            atmosphereRows: [null]
        });
        expect(vm.atmosphere.monthEndDollars).toBe(0);
        expect(vm.restoration.blueprints).toBe(0);
        expect(JSON.stringify(vm)).not.toMatch(/undefined|NaN/);
    });
});
