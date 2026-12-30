/**
 * @jest-environment jsdom
 *
 * updateCurrency and the XP bar: every XP reward (quests, books, projects, buffs, dungeons, series)
 * goes through it. The real bar and Level Up are tested in characterSheet.test.js.
 */
import { createUpdateCurrency } from '../assets/js/character-sheet/currencyService.js';

let barShows;
let updateCurrency;
beforeEach(() => {
    document.body.innerHTML = '<input id="xp-current" value="40">';
    barShows = [];
    const ui = { updateXpProgressBar: () => barShows.push(document.getElementById('xp-current').value) };
    updateCurrency = createUpdateCurrency({ addFunds: jest.fn() }, ui, {});
});

test('a reward with XP draws the bar once, with the new XP', () => {
    updateCurrency({ xp: 60, dollars: 5, items: [] });
    expect(barShows).toEqual(['100']);
});

test.each([[{ xp: 0, dollars: 5, items: [] }], [{ dollars: 5 }], [null]])('%j leaves the bar alone', (reward) => {
    updateCurrency(reward);
    expect(barShows).toEqual([]);
});
