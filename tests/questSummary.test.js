import { describeQuest, finishedWhen, sortFinishedNewestFirst } from '../assets/js/viewModels/questSummary.js';
import * as data from '../assets/js/character-sheet/data.js';

describe('describeQuest', () => {
    it('a dungeon room uses the room name', () => {
        const room = data.dungeonRooms['2'];
        const summary = describeQuest({
            type: '♠ Dungeon Crawl',
            roomNumber: '2',
            isEncounter: false,
            prompt: room.challenge,
            book: 'Piranesi'
        });
        expect(summary.typeIcon).toBe('♠');
        expect(summary.typeLabel).toBe('Dungeon Crawl');
        expect(summary.specific).toBe(room.name);
        expect(summary.prompt).toBe(room.challenge);
        expect(summary.book).toBe('Piranesi');
        expect(summary.bookId).toBeNull();
        expect(summary.dateCompleted).toBeNull();
    });

    it('a befriended encounter is prefixed', () => {
        const encounterName = Object.keys(data.dungeonRooms['2'].encounters)[0];
        const befriended = describeQuest({
            type: '♠ Dungeon Crawl',
            roomNumber: '2',
            isEncounter: true,
            encounterName,
            isBefriend: true,
            prompt: data.dungeonRooms['2'].encounters[encounterName].befriend
        });
        expect(befriended.specific).toBe(`Befriended ${encounterName}`);

        const defeated = describeQuest({
            type: '♠ Dungeon Crawl', roomNumber: '2', isEncounter: true, encounterName, isBefriend: false, prompt: 'x'
        });
        expect(defeated.specific).toBe(`Defeated ${encounterName}`);
    });

    it('a legacy encounter without isBefriend gets its prefix from the prompt', () => {
        const encounterName = Object.keys(data.dungeonRooms['2'].encounters)[0];
        const encounter = data.dungeonRooms['2'].encounters[encounterName];
        const summary = describeQuest({
            type: '♠ Dungeon Crawl', roomNumber: '2', isEncounter: true, encounterName, prompt: encounter.befriend
        });
        expect(summary.specific).toBe(`Befriended ${encounterName}`);
    });

    it('an encounter with no name is not prefixed and its prompt is not repeated', () => {
        const summary = describeQuest({
            type: '♠ Dungeon Crawl', isEncounter: true, isBefriend: true, prompt: 'Read a book with a dragon.'
        });
        expect(summary.specific).toBe('Read a book with a dragon.');
        expect(summary.prompt).toBe('');
    });

    it('a genre quest uses the genre', () => {
        const summary = describeQuest({ type: '♥ Organize the Stacks', prompt: 'Fantasy: Read a fantasy book.' });
        expect(summary.typeIcon).toBe('♥');
        expect(summary.typeLabel).toBe('Organize the Stacks');
        expect(summary.specific).toBe('Fantasy');
        expect(summary.prompt).toBe('Fantasy: Read a fantasy book.');
    });

    it('a side quest includes its branch', () => {
        const summary = describeQuest({
            type: '♣ Side Quest',
            prompt: 'The Arcane Grimoire: Read the book on your TBR the longest.',
            branchName: 'The Long Road'
        });
        expect(summary.typeIcon).toBe('♣');
        expect(summary.specific).toBe('The Arcane Grimoire · The Long Road');
    });

    it('a side quest whose prompt is only its name does not repeat it', () => {
        const summary = describeQuest({ type: '♣ Side Quest', prompt: 'The Arcane Grimoire' });
        expect(summary.specific).toBe('The Arcane Grimoire');
        expect(summary.prompt).toBe('');
    });

    it('a restoration project uses the project name', () => {
        const summary = describeQuest({
            type: '🔨 Restoration Project',
            prompt: 'Read a non-fiction book.',
            restorationData: { projectName: 'Restore the Card Catalog System', cost: 25 }
        });
        expect(summary.typeIcon).toBe('🔨');
        expect(summary.typeLabel).toBe('Restoration Project');
        expect(summary.specific).toBe('Restore the Card Catalog System');
        expect(summary.prompt).toBe('Read a non-fiction book.');
    });

    it('extra credit has no specific and no prompt', () => {
        const summary = describeQuest({ type: '⭐ Extra Credit', prompt: 'anything', book: 'Dune' });
        expect(summary.typeIcon).toBe('⭐');
        expect(summary.typeLabel).toBe('Extra Credit');
        expect(summary.specific).toBe('');
        expect(summary.prompt).toBe('');
        expect(summary.book).toBe('Dune');
    });

    it('a book title from getBook overrides a stale quest.book', () => {
        const getBook = (id) => (id === 'b1' ? { id: 'b1', title: 'The Left Hand of Darkness' } : null);
        const summary = describeQuest(
            { type: '⭐ Extra Credit', bookId: 'b1', book: 'old title', dateCompleted: '2026-12-08' },
            { getBook }
        );
        expect(summary.book).toBe('The Left Hand of Darkness');
        expect(summary.bookId).toBe('b1');
        expect(summary.dateCompleted).toBe('2026-12-08');
    });

    it('falls back to quest.book when the record is gone', () => {
        const summary = describeQuest({ type: '⭐ Extra Credit', bookId: 'gone', book: 'Kept' }, { getBook: () => null });
        expect(summary.book).toBe('Kept');
    });

    it('an unknown type or a missing quest does not throw', () => {
        expect(describeQuest({ type: 'Mystery', prompt: 'p' })).toMatchObject({ typeIcon: '', typeLabel: 'Mystery', specific: '', prompt: 'p' });
        expect(describeQuest(null)).toEqual({
            typeIcon: '', typeLabel: '', specific: '', prompt: '', book: '', bookId: null, dateCompleted: null
        });
    });
});

describe('finishedWhen', () => {
    it('reads a bare dateCompleted as a local calendar day', () => {
        // Local midnight, not UTC midnight. Jest can't change TZ (its process.env is a sandbox copy
        // and the container is UTC), so tests/e2e/finished-list.spec.js checks this west of UTC.
        const when = finishedWhen({ dateCompleted: '2026-12-01' });
        expect(when.monthKey).toBe('2026-12');
        expect(when.monthLabel).toBe('December 2026');
        expect(when.label).toBe('Dec 1');
        expect(when.time).toBe(new Date(2026, 11, 1).getTime());
    });

    it('falls back to the quest month and year', () => {
        const when = finishedWhen({ month: 'March', year: '2025' });
        expect(when.monthKey).toBe('2025-03');
        expect(when.monthLabel).toBe('March 2025');
        expect(when.label).toBe('Mar 2025');
    });

    it('falls back to dateAdded when there is no dateCompleted', () => {
        expect(finishedWhen({ dateAdded: '2026-11-20T10:00:00Z' }).monthKey).toBe('2026-11');
    });

    it('prefers dateCompleted over dateAdded and month', () => {
        expect(finishedWhen({ dateCompleted: '2026-12-08', dateAdded: '2026-10-01', month: 'May', year: '2020' }).label)
            .toBe('Dec 8');
    });

    it('an undated quest has no month and sorts last', () => {
        expect(finishedWhen({})).toEqual({ time: -Infinity, monthKey: '', monthLabel: '', label: '' });
        expect(finishedWhen(null)).toEqual({ time: -Infinity, monthKey: '', monthLabel: '', label: '' });
        expect(finishedWhen({ dateCompleted: 'not a date', month: 'Smarch', year: '2026' }).label).toBe('');
        expect(finishedWhen({ month: 'March', year: 'abc' }).monthKey).toBe('');
        expect(finishedWhen({ month: 'March', year: '0' }).monthKey).toBe('');
    });

    it('reads a date-time in local time', () => {
        const instant = '2026-12-08T23:30:00-07:00';
        const local = new Date(instant);
        const when = finishedWhen({ dateCompleted: instant });
        expect(when.time).toBe(local.getTime());
        expect(when.label).toBe(`${local.toLocaleString('en-US', { month: 'short' })} ${local.getDate()}`);
    });
});

describe('sortFinishedNewestFirst', () => {
    it('sorts newest first and the later list position wins a tie', () => {
        const quests = [
            { id: 'a', dateCompleted: '2026-10-05' },
            { id: 'b', dateCompleted: '2026-12-08' },
            { id: 'c' },
            { id: 'd', dateCompleted: '2026-11-01' },
            { id: 'e', dateCompleted: '2026-12-08' }
        ];
        const sorted = sortFinishedNewestFirst(quests);
        expect(sorted.map(({ quest }) => quest.id)).toEqual(['e', 'b', 'd', 'a', 'c']);
        expect(sorted[0].when).toEqual(finishedWhen(quests[4]));
    });

    it('does not reorder its input and tolerates a missing list', () => {
        const quests = [{ id: 'a', dateCompleted: '2026-10-05' }, { id: 'b', dateCompleted: '2026-12-08' }];
        sortFinishedNewestFirst(quests);
        expect(quests.map((q) => q.id)).toEqual(['a', 'b']);
        expect(sortFinishedNewestFirst(undefined)).toEqual([]);
    });
});
