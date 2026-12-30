/**
 * @jest-environment jsdom
 *
 * OtherQuestDeckController on the page's own markup: the Extra Credit deck, and the card that leads to
 * Library Restoration.
 */
import { OtherQuestDeckController } from '../assets/js/controllers/OtherQuestDeckController.js';
import { initializeTabs, switchToTab } from '../assets/js/tabs.js';
import { ignorePointerClicks } from '../assets/js/ui/ignorePointerClicks.js';

jest.mock('../assets/js/ui/ignorePointerClicks.js', () => ({ ignorePointerClicks: jest.fn() }));

const $ = (selector) => document.querySelector(selector);
const drawn = () => document.querySelectorAll('#extra-credit-drawn-card-display > *');

let controller;
let stateAdapter;
let dependencies;

function mount() {
    stateAdapter = { on: jest.fn(), addActiveQuests: jest.fn() };
    dependencies = { ui: { renderActiveAssignments: jest.fn() }, saveState: jest.fn(), updateDeckActionsLabel: jest.fn() };
    controller = new OtherQuestDeckController(stateAdapter, null, dependencies);
    controller.initialize();
}

beforeEach(() => {
    window.scrollTo = jest.fn();
    loadHTML('_includes/character-sheet/tabs/quests.html');
    mount();
});
afterEach(() => {
    controller.destroy();
    jest.clearAllMocks();
});

test('without its elements on the page it does nothing', () => {
    controller.destroy();
    document.body.innerHTML = '<div id="extra-credit-deck-container"></div>';
    mount();
    expect($('#extra-credit-deck-container').children).toHaveLength(0);
});

describe('Extra Credit', () => {
    test('each click on the deck draws one card and selects it', () => {
        $('#extra-credit-deck-container').click();
        expect(drawn()).toHaveLength(1);
        $('#extra-credit-deck-container').click();
        expect(drawn()).toHaveLength(2);
        expect([...controller.selectedIndicesExtraCredit]).toEqual([0, 1]);
    });

    test('the selected cards become quests, and the drawn ones are cleared', () => {
        $('#quest-year').add(new Option('2031'));
        $('#quest-month').value = 'March';
        $('#quest-year').value = '2031';
        $('#extra-credit-deck-container').click();
        $('#extra-credit-deck-container').click();
        controller.handleAddExtraCreditFromCard();
        expect(stateAdapter.addActiveQuests).toHaveBeenCalledTimes(1);
        const [added] = stateAdapter.addActiveQuests.mock.calls[0];
        const quest = expect.objectContaining({ type: '⭐ Extra Credit', month: 'March', year: '2031' });
        expect(added).toEqual([quest, quest]);
        expect(dependencies.saveState).toHaveBeenCalledTimes(1);
        expect(drawn()).toHaveLength(0);
        expect(controller.selectedIndicesExtraCredit.size).toBe(0);
    });

    test('Clear draw clears the cards and their selection', () => {
        $('#extra-credit-deck-container').click();
        controller.handleClearDraw();
        expect(drawn()).toHaveLength(0);
        expect(controller.selectedIndicesExtraCredit.size).toBe(0);
    });
});

describe('the restoration card', () => {
    const group = () => $('#restoration-deck-group');
    const card = () => group().querySelector('a');

    /** The three places of a visit; jsdom follows no Back, so the history entry is put back by hand. */
    function openPage() {
        const quests = document.body.innerHTML;
        controller.destroy();
        document.body.innerHTML = `<main id="main" tabindex="-1">${quests}
            <div data-tab-panel="restoration"><button type="button" id="on-the-map"></button></div>
            <div data-tab-panel="today"></div></main>`;
        mount();
        history.replaceState(null, '', '#quests');
        initializeTabs();
    }
    function backToQuests(state) {
        history.replaceState(state, '', '#quests');
        switchToTab('quests', { updateHash: false, scroll: false });
    }

    test('is one link to the section, with a name and a picture, and nothing to expand', () => {
        expect(group().querySelectorAll('a, button, [role="button"], [tabindex]')).toHaveLength(1);
        expect(card().dataset.navSection).toBe('restoration');
        expect(card().getAttribute('href')).toMatch(/character-sheet\.html#restoration$/);
        expect(card().hasAttribute('aria-expanded')).toBe(false);
        expect(card().querySelector('img').getAttribute('alt')).toBe(''); // the caption is the name
        expect(card().textContent).toBe('Open Library Restoration ›');
        expect(card().querySelector('[aria-hidden="true"]').textContent).toBe(' ›');
        expect(card().querySelector('img').getAttribute('src')).toContain('card-back-restoration.png');
        card().click();
        expect(group().querySelectorAll('img')).toHaveLength(1); // no wing and no project
        expect(document.querySelectorAll('[data-wing-id]')).toHaveLength(0);
    });

    test('a press opens the section and guards what is under the finger there', () => {
        openPage();
        card().click();
        expect($('[data-tab-panel="restoration"]').classList).toContain('active');
        expect(location.hash).toBe('#restoration');
        expect(ignorePointerClicks).toHaveBeenCalledTimes(1);
    });

    test.each(['ctrlKey', 'metaKey', 'shiftKey', 'altKey'])('a click with %s leaves this page as it is', (key) => {
        openPage();
        const before = history.state;
        card().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, [key]: true }));
        expect(history.state).toEqual(before);
        expect(location.hash).toBe('#quests');
        expect(ignorePointerClicks).not.toHaveBeenCalled();
    });

    test('Back to the entry it was pressed in gives it focus, once', async () => {
        openPage();
        const replaceState = jest.spyOn(history, 'replaceState');
        card().click();
        const left = replaceState.mock.calls.at(-1)[0]; // what tabs.js leaves in the entry
        replaceState.mockRestore();
        expect(left).toEqual({ leftByRestorationCard: true, tabScrollY: expect.any(Number) });

        $('#on-the-map').focus();
        switchToTab('quests'); // a project was started: a new entry, where nothing is given focus
        expect(document.activeElement).not.toBe(card());

        switchToTab('restoration');
        $('#on-the-map').focus();
        card().scrollIntoView = jest.fn();
        backToQuests(left);
        expect(document.activeElement).toBe(card());
        expect(card().scrollIntoView).not.toHaveBeenCalled(); // tabs.js scrolls after this
        await null;
        expect(card().scrollIntoView).toHaveBeenCalledTimes(1);
        expect(history.state).toEqual({ tabScrollY: left.tabScrollY });
    });

    test('Back takes focus from nothing that still has it, and other ways back do not move it', () => {
        openPage();
        $('#quest-month').focus();
        backToQuests({ leftByRestorationCard: true });
        expect(document.activeElement).toBe($('#quest-month'));

        switchToTab('today');
        $('#main').focus();
        backToQuests({ tabScrollY: 0 });
        expect(document.activeElement).toBe($('#main'));
    });
});
