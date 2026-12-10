import { questLine, renderFinishedCard } from '../assets/js/ui/finishedCard.js';

function summary(overrides = {}) {
    return {
        typeIcon: '♠',
        typeLabel: 'Dungeon Crawl',
        specific: 'The Glimmering Pools',
        prompt: 'Read a book with a body of water on the cover.',
        book: 'Piranesi',
        bookId: null,
        dateCompleted: '2026-12-08',
        dateLabel: 'Dec 8',
        ...overrides
    };
}

describe('questLine', () => {
    it('joins the icon and the specific title', () => {
        expect(questLine(summary())).toBe('♠ The Glimmering Pools');
    });

    it('falls back to the quest type', () => {
        expect(questLine(summary({ specific: '' }))).toBe('♠ Dungeon Crawl');
        expect(questLine(summary({ specific: '', typeIcon: '' }))).toBe('Dungeon Crawl');
    });
});

describe('renderFinishedCard', () => {
    it('renders the book, prompt and meta line', () => {
        const item = renderFinishedCard(summary());
        expect(item.tagName).toBe('LI');
        expect(item.className).toBe('today-done');
        expect(Array.from(item.children).map((p) => p.className))
            .toEqual(['today-done__book', 'today-done__prompt', 'today-done__meta']);
        expect(item.querySelector('.today-done__book').textContent).toBe('Piranesi');
        expect(item.querySelector('.today-done__meta').textContent).toBe('♠ The Glimmering Pools · Dec 8');
    });

    it('renders markup in a book title as text', () => {
        const book = '<img src=x onerror=alert(1)>';
        const item = renderFinishedCard(summary({ book, prompt: '<b>bold</b>' }));
        expect(item.querySelector('img')).toBeNull();
        expect(item.querySelector('b')).toBeNull();
        expect(item.textContent).toContain(book);
    });

    it('falls back to the quest line with no book', () => {
        const item = renderFinishedCard(summary({ book: '' }));
        expect(item.querySelector('.today-done__book').textContent).toBe('♠ The Glimmering Pools');
    });

    it('has no prompt paragraph without a prompt', () => {
        expect(renderFinishedCard(summary({ prompt: '' })).querySelector('.today-done__prompt')).toBeNull();
    });

    it('drops the date from the meta line when there is none', () => {
        const item = renderFinishedCard(summary({ dateLabel: '' }));
        expect(item.querySelector('.today-done__meta').textContent).toBe('♠ The Glimmering Pools');
    });
});
