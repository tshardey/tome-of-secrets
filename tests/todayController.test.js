/**
 * @jest-environment jsdom
 */
import { initializeCharacterSheet } from '../assets/js/character-sheet.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { StateAdapter, STATE_EVENTS } from '../assets/js/character-sheet/stateAdapter.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { computeAtmosphericPayout } from '../assets/js/services/atmosphericPayout.js';
import { TodayController } from '../assets/js/controllers/TodayController.js';
import * as ui from '../assets/js/character-sheet/ui.js';
import * as data from '../assets/js/character-sheet/data.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const makeBook = (id, title) => ({
    id, title, author: '', cover: null, pageCount: null, status: 'reading',
    dateAdded: new Date().toISOString(), dateCompleted: null,
    links: { questIds: [], curriculumPromptIds: [] }
});

const quest = (overrides = {}) => ({
    id: `q-${Math.random().toString(36).slice(2)}`,
    type: '♥ Organize the Stacks',
    prompt: 'Fantasy: Read a fantasy book.',
    month: 'December',
    year: '2026',
    dateAdded: new Date().toISOString(),
    book: '',
    bookId: null,
    rewards: { xp: 0, dollars: 0, blueprints: 0, items: [] },
    buffs: [],
    ...overrides
});

/** Today's Finished opens the Finished sheet; its Complete runs the real completion. */
function finishThrough(button) {
    button.click();
    document.querySelector('#finished-sheet [data-finished-complete]').click();
}

describe('Today section', () => {
    let todayRender;
    let todayController;

    beforeEach(async () => {
        localStorage.clear();
        characterState.inventoryItems = [];
        characterState.equippedItems = [];
        characterState.activeAssignments = [];
        characterState.completedQuests = [];
        characterState.discardedQuests = [];
        characterState.atmosphericBuffs = {};
        characterState[STORAGE_KEYS.BOOKS] = {};
        loadHTML('character-sheet.md');
        loadShellSheet('finished-sheet');
        loadShellSheet('tag-sheet');
        // Capture the controller the sheet builds so tests can re-render after seeding state.
        const original = TodayController.prototype.initialize;
        jest.spyOn(TodayController.prototype, 'initialize').mockImplementation(function patched(...args) {
            todayRender = () => this.render();
            todayController = this;
            return original.apply(this, args);
        });
        await initializeCharacterSheet();
        TodayController.prototype.initialize.mockRestore();
    });

    // Or it would still answer the document's events in the next test, on the same characterState.
    afterEach(() => todayController.destroy());

    it('renders all six boxes, empty states for a new player, month-end $0', () => {
        ['#today-reading', '#today-atmosphere', '#today-recent', '#today-restoration', '#today-loadout', '#today-keeper']
            .forEach((id) => expect($(id)).not.toBeNull());
        expect($('[data-tab-panel="today"]').classList.contains('active')).toBe(true);
        expect($('[data-tab-panel="character"]').classList.contains('active')).toBe(false);

        expect($('#today-reading').textContent).toContain('No active quests.');
        const draw = $('#today-reading [data-quick-action="draw-quest"]');
        expect(draw.textContent).toBe('Draw a quest ›');
        expect($('#today-recent').textContent).toContain('Nothing finished yet');
        expect($('#today-atmosphere').textContent).toContain('No atmospheric buffs active this month.');
        expect($('[data-today-month-end]').textContent).toBe('$0');
        expect($('#today-loadout').textContent).toContain('Nothing equipped.');
        expect($('#today-keeper').textContent).toContain('Books this month');

        const text = $('[data-tab-panel="today"]').textContent;
        expect(text).not.toMatch(/undefined|NaN|\[object/);

        // Inactive buffs are folded, not offered as active
        const fold = $('#today-atmosphere details.atmo-rows__inactive');
        expect(fold).not.toBeNull();
        expect(fold.open).toBe(false);
        expect(fold.querySelector('summary').textContent).toMatch(/^Not active this month \(\d+\)$/);
    });

    it('reading now shows Finished for a linked quest and Link book otherwise', () => {
        characterState[STORAGE_KEYS.BOOKS] = { b1: makeBook('b1', 'Piranesi') };
        characterState.activeAssignments.push(
            quest({ book: 'Piranesi', bookId: 'b1' }),
            quest({ type: '♣ Side Quest', prompt: 'The Arcane Grimoire: Read the book on your TBR the longest.' })
        );
        todayRender();

        const cards = $$('#today-reading .today-card');
        expect(cards).toHaveLength(2);
        const finished = cards[0].querySelector('button');
        expect(finished.classList.contains('finish-quest-btn')).toBe(true);
        expect(finished.classList.contains('complete-quest-btn')).toBe(false);
        expect(finished.dataset.index).toBe('0');
        expect(finished.dataset.questId).toBe(characterState.activeAssignments[0].id);
        expect(finished.textContent).toBe('Finished');
        expect(cards[0].textContent).toContain('Piranesi');
        expect(cards[0].textContent).toContain('♥ Fantasy');

        const link = cards[1].querySelector('button');
        expect(link.classList.contains('edit-quest-btn')).toBe(true);
        expect(link.dataset.list).toBe('activeAssignments');
        expect(link.dataset.index).toBe('1');
        expect(link.textContent).toBe('Link book');
        expect(cards[1].textContent).toContain('♣ The Arcane Grimoire');
    });

    it('Link book opens the existing quest edit drawer for that quest', () => {
        characterState.activeAssignments.push(quest());
        todayRender();
        const drawer = document.getElementById('quest-edit-drawer');
        expect(drawer.style.display).toBe('none');
        $('#today-reading .edit-quest-btn').click();
        expect(drawer.style.display).toBe('flex');
        expect(document.getElementById('quest-edit-backdrop').classList.contains('active')).toBe(true);
    });

    it('a restoration quest short of blueprints warns', () => {
        characterState.activeAssignments.push(quest({
            type: '🔨 Restoration Project',
            prompt: 'Read a non-fiction book.',
            book: 'Index',
            restorationData: { projectId: 'restore-card-catalog', projectName: 'Restore the Card Catalog System', cost: 25 }
        }));
        todayRender();
        expect($('#today-reading .today-card__warning').textContent).toMatch(/^Needs \d+ more blueprints?$/);
        expect($('#today-restoration').textContent).toContain('Restore the Card Catalog System');
    });

    it('Finished completes that quest through the normal path', () => {
        characterState[STORAGE_KEYS.BOOKS] = { b1: makeBook('b1', 'Piranesi') };
        characterState.activeAssignments.push(quest({ book: 'Piranesi', bookId: 'b1' }));
        todayRender();

        $('#today-reading .finish-quest-btn').click();
        // Today Finished opens the sheet for that quest id
        expect(document.getElementById('finished-sheet').hidden).toBe(false);
        expect(document.querySelector('#finished-sheet .finished-sheet__title').textContent).toBe('Piranesi');
        document.querySelector('#finished-sheet [data-finished-complete]').click();

        expect(characterState.activeAssignments).toHaveLength(0);
        expect(characterState.completedQuests).toHaveLength(1);
        expect(characterState.completedQuests[0].book).toBe('Piranesi');
        expect($('#today-reading').textContent).toContain('No active quests.');
        expect($$('#today-recent .today-done')).toHaveLength(1);
        expect($('#today-recent').textContent).toContain('Piranesi');
    });

    it('Finished updates the Keeper box book count, and End of Month resets it', () => {
        characterState[STORAGE_KEYS.BOOKS] = { b1: makeBook('b1', 'Piranesi') };
        characterState.activeAssignments.push(quest({ book: 'Piranesi', bookId: 'b1' }));
        todayRender();
        const count = () => $('#today-keeper [data-keeper="Books this month"] dd').textContent;
        expect(count()).toBe('0 of 10');

        finishThrough($('#today-reading .finish-quest-btn'));
        expect(document.getElementById('books-completed-month').value).toBe('1');
        expect(count()).toBe('1 of 10');

        $('.end-of-month-button').click();
        expect(count()).toBe('0 of 10');
    });

    it('indexes stay right after a completion', () => {
        characterState[STORAGE_KEYS.BOOKS] = { b1: makeBook('b1', 'First Book'), b2: makeBook('b2', 'Second Book') };
        characterState.activeAssignments.push(
            quest({ book: 'First Book', bookId: 'b1' }),
            quest({ book: 'Second Book', bookId: 'b2', type: '♣ Side Quest', prompt: 'The Arcane Grimoire: Read.' })
        );
        todayRender();

        finishThrough($$('#today-reading .finish-quest-btn')[0]);

        const remaining = $$('#today-reading .finish-quest-btn');
        expect(remaining).toHaveLength(1);
        expect(remaining[0].dataset.index).toBe('0');
        expect(remaining[0].closest('.today-card').textContent).toContain('Second Book');

        finishThrough(remaining[0]);
        expect(characterState.activeAssignments).toHaveLength(0);
        expect(characterState.completedQuests.map((q) => q.book)).toEqual(['First Book', 'Second Book']);
    });

    it('a completion on Quests re-renders Today with fresh indexes', () => {
        characterState[STORAGE_KEYS.BOOKS] = { b1: makeBook('b1', 'First Book'), b2: makeBook('b2', 'Second Book') };
        characterState.activeAssignments.push(
            quest({ book: 'First Book', bookId: 'b1' }),
            quest({ book: 'Second Book', bookId: 'b2' })
        );
        ui.renderActiveAssignments();
        todayRender();

        // Complete the first quest from the Quests section's own button
        const questsButton = $$('[data-tab-panel="quests"] .finish-quest-btn').find((b) => b.dataset.index === '0');
        expect(questsButton).toBeTruthy();
        finishThrough(questsButton);

        const todayButtons = $$('#today-reading .finish-quest-btn');
        expect(todayButtons).toHaveLength(1);
        expect(todayButtons[0].dataset.index).toBe('0');
        expect(todayButtons[0].closest('.today-card').textContent).toContain('Second Book');
    });

    it('a + on Today updates Environment and vice versa', () => {
        const key = data.getAtmosphericBuff('The Cozy Hearth').id;
        characterState.atmosphericBuffs = { [key]: { daysUsed: 0, isActive: true } };
        todayRender();
        ui.renderAtmosphericBuffs(document.getElementById('librarySanctum'));

        const todayPlus = () => $(`#today-atmosphere [data-atmo-key="${key}"][data-step="1"]`);
        const envPlus = () => $(`#atmospheric-buffs-body [data-atmo-key="${key}"][data-step="1"]`);
        const value = (button) => button.closest('.stepper').querySelector('.stepper__value').textContent;

        // Active buffs sit above the fold on Today
        expect(todayPlus().closest('details')).toBeNull();

        todayPlus().click();
        expect(value(envPlus())).toBe('1');
        expect(value(todayPlus())).toBe('1');

        envPlus().click();
        expect(value(todayPlus())).toBe('2');
        expect(characterState.atmosphericBuffs[key].daysUsed).toBe(2);
    });

    it('activating a folded buff on Today moves it out of the fold', () => {
        const key = data.getAtmosphericBuff('The Cozy Hearth').id;
        todayRender();
        const toggle = $(`#today-atmosphere [data-atmo-toggle="${key}"]`);
        expect(toggle.closest('details')).not.toBeNull();
        toggle.click();
        const moved = $(`#today-atmosphere [data-atmo-toggle="${key}"]`);
        expect(moved.closest('details')).toBeNull();
        expect(moved.getAttribute('aria-pressed')).toBe('true');
        expect($('#today-atmosphere').textContent).not.toContain('No atmospheric buffs active');
    });

    it('month-end line equals computeAtmosphericPayout after steps', () => {
        const sanctum = document.getElementById('librarySanctum');
        sanctum.value = 'The Spire of Whispers';
        sanctum.dispatchEvent(new Event('change', { bubbles: true }));
        characterState.equippedItems = [{ name: 'Tome-Bound Cat' }];
        const candle = data.getAtmosphericBuff('The Candlight Study').id;
        const hearth = data.getAtmosphericBuff("The Herbalist's Nook").id;
        characterState.atmosphericBuffs = {
            [candle]: { daysUsed: 0, isActive: true },
            [hearth]: { daysUsed: 0, isActive: true }
        };
        todayRender();

        const plus = (key) => $(`#today-atmosphere [data-atmo-key="${key}"][data-step="1"]`);
        plus(candle).click();
        plus(candle).click();
        plus(hearth).click();

        const form = document.getElementById('character-sheet');
        const expected = computeAtmosphericPayout(new StateAdapter(characterState), form).reward.dollars;
        // Candlight 2 × ($2 sanctum + $1 Cat) + Nook 1 × ($1 + $1 Cat) = 8
        expect(expected).toBe(8);
        expect($('[data-today-month-end]').textContent).toBe(`$${expected}`);
    });

    it('recently finished shows the room name and prompt for a dungeon quest', () => {
        const room = data.dungeonRooms['2'];
        characterState.completedQuests.push(quest({
            type: '♠ Dungeon Crawl',
            roomNumber: '2',
            isEncounter: false,
            prompt: room.challenge,
            book: 'The Hobbit',
            dateCompleted: '2026-12-03'
        }));
        todayRender();
        const card = $('#today-recent .today-done');
        expect(card.querySelector('.today-done__book').textContent).toBe('The Hobbit');
        expect(card.querySelector('.today-done__prompt').textContent).toBe(room.challenge);
        expect(card.querySelector('.today-done__meta').textContent).toBe(`♠ ${room.name} · Dec 3`);
    });

    it('keeper box reflects a sanctum change', () => {
        const sanctum = document.getElementById('librarySanctum');
        sanctum.value = 'The Verdant Athenaeum';
        sanctum.dispatchEvent(new Event('change', { bubbles: true }));
        const row = $('#today-keeper [data-keeper="Sanctum"] dd');
        expect(row.textContent).toBe(data.getSanctumBenefit('The Verdant Athenaeum').name);
    });

    it('focus stays in the list after Finished, then moves to the heading', () => {
        characterState[STORAGE_KEYS.BOOKS] = { b1: makeBook('b1', 'First Book'), b2: makeBook('b2', 'Second Book') };
        characterState.activeAssignments.push(
            quest({ book: 'First Book', bookId: 'b1' }),
            quest({ book: 'Second Book', bookId: 'b2' })
        );
        todayRender();
        const first = $('#today-reading .finish-quest-btn');
        first.focus();
        finishThrough(first);
        expect(document.activeElement.classList.contains('finish-quest-btn')).toBe(true);
        expect(document.activeElement.closest('.today-card').textContent).toContain('Second Book');

        finishThrough(document.activeElement);
        expect(document.activeElement.id).toBe('today-reading-title');
    });

    it('drawing again gives focus back without scrolling to it', () => {
        characterState[STORAGE_KEYS.BOOKS] = { b1: makeBook('b1', 'First Book') };
        characterState.activeAssignments.push(quest({ book: 'First Book', bookId: 'b1' }));
        todayRender();
        const focus = jest.spyOn(HTMLElement.prototype, 'focus');
        for (const control of ['#today-reading .finish-quest-btn', '#today-atmosphere summary']) {
            $(control).focus();
            focus.mockClear();
            todayRender();
            expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
            expect(document.activeElement).toBe($(control));
        }
        focus.mockRestore();
    });

    it('loadout lists equipped items and restoration shows its counts', () => {
        characterState.equippedItems = [{ name: 'Tome-Bound Cat' }];
        todayRender();
        expect($$('#today-loadout .today-slot:not(.today-slot--empty)').map((c) => c.textContent)).toEqual(['Tome-Bound Cat']);
        expect($('#today-loadout .today-loadout__slots').textContent).toMatch(/^1 of \d+ slots equipped$/);
        expect($('#today-restoration .today-restoration__meta').textContent)
            .toMatch(/^0 of \d+ wings restored · 0 of \d+ projects · 📜 0 on hand$/);
    });

    it('restoration draws one labelled progress bar per active project', () => {
        const project = (name, cost) => quest({
            type: '🔨 Restoration Project',
            restorationData: { projectId: name, projectName: name, cost }
        });
        characterState.activeAssignments.push(project('Reading Nook', 60), project('Lamp Room', 30));
        characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 40;
        try {
            todayRender();
        } finally {
            delete characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS];
        }
        const bars = $$('#today-restoration [role="progressbar"]');
        expect(bars.map((b) => b.getAttribute('aria-valuenow'))).toEqual(['40', '30']);
        expect(bars.map((b) => b.getAttribute('aria-valuemax'))).toEqual(['60', '30']);
        expect(bars.map((b) => b.getAttribute('aria-valuemin'))).toEqual(['0', '0']);
        expect(bars.map((b) => b.getAttribute('aria-label'))).toEqual(['Reading Nook blueprints', 'Lamp Room blueprints']);
        // The Restoration section's bar classes (library.css), not a second bar style.
        expect(bars[0].classList.contains('progress-bar-container')).toBe(true);
        expect(bars[0].classList.contains('progress-bar-container--dark')).toBe(true);
        expect(bars[0].querySelector('.progress-bar').style.width).toBe(`${(40 / 60) * 100}%`);
        expect(bars[1].querySelector('.progress-bar').style.width).toBe('100%');
        expect($('#today-restoration').textContent).toContain('needs 20 more');
        expect($('#today-restoration').textContent).toContain('ready');
    });

    it('a project with no cost draws an empty bar', () => {
        characterState.activeAssignments.push(quest({
            type: '🔨 Restoration Project',
            restorationData: { projectId: 'free', projectName: 'Free Project', cost: 0 }
        }));
        todayRender();
        const bar = $('#today-restoration [role="progressbar"]');
        expect(bar.getAttribute('aria-valuemax')).toBe('0');
        expect(bar.querySelector('.progress-bar').style.width).toBe('0%');
    });

    it('loadout draws a tile per item and a hidden dashed tile per empty slot', () => {
        characterState.equippedItems = [{ name: '<img src=x>', type: 'Wearable' }, { name: 'Tome-Bound Cat', type: 'Familiar' }];
        // Pin the slot counts (the form's slot fields decide them in the real sheet).
        const original = todayController.buildViewModel.bind(todayController);
        todayController.buildViewModel = () => {
            const vm = original();
            vm.loadout = { ...vm.loadout, used: 2, total: 4, emptySlots: 2 };
            return vm;
        };
        todayRender();
        const tiles = $$('#today-loadout .today-slot');
        expect(tiles).toHaveLength(4);
        const empty = $$('#today-loadout .today-slot--empty');
        expect(empty).toHaveLength(2);
        empty.forEach((tile) => {
            expect(tile.getAttribute('aria-hidden')).toBe('true');
            expect(tile.textContent).toBe('empty');
        });
        expect($('#today-loadout img')).toBeNull();
        expect(tiles[0].textContent).toBe('<img src=x>');
        expect(tiles[0].title).toBe('Wearable');
        expect($('#today-loadout .today-loadout__slots').textContent).toBe('2 of 4 slots equipped');
    });

    it('an empty loadout keeps the empty state and draws no tiles', () => {
        characterState.equippedItems = [];
        todayRender();
        expect($('#today-loadout').textContent).toContain('Nothing equipped. Open inventory ›');
        expect($$('#today-loadout .today-slot')).toHaveLength(0);
    });

    it('re-renders when Today is shown and stops after destroy', () => {
        characterState.activeAssignments.push(quest({ book: 'Late Book' }));
        window.dispatchEvent(new CustomEvent('tos:tabChanged', { detail: { tabId: 'today' } }));
        expect($('#today-reading').textContent).toContain('Late Book');

        todayController.destroy();
        characterState.activeAssignments.length = 0;
        window.dispatchEvent(new CustomEvent('tos:tabChanged', { detail: { tabId: 'today' } }));
        new StateAdapter(characterState).setAtmosphericBuffDaysUsed('the-cozy-hearth', 1);
        expect($('#today-reading').textContent).toContain('Late Book');
    });

    describe('the reading sprint box', () => {
        const sprintBox = () => $('#today-sprint');
        const status = () => sprintBox().querySelector('.today-sprint__status').textContent;
        const link = () => sprintBox().querySelector('a');
        const session = () => todayController.dependencies.sprintSession;
        const begin = () => session().start({ plannedMinutes: 25, atmospheres: [], book: null });

        beforeEach(() => {
            characterState.readingSprints = [];
            jest.useFakeTimers();
        });
        afterEach(() => {
            session().destroy();
            jest.useRealTimers();
        });

        it('comes first, links to the room as a quick action, and shows the points', () => {
            expect($('.today__col--left > .today-box').id).toBe('today-sprint');
            expect(link().dataset.quickAction).toBe('reading-sprint');
            expect(link().getAttribute('href')).toMatch(/#heart$/);
            characterState.readingSprints = [{ id: 'a', points: 30 }, { id: 'b', points: 12 }];
            todayRender();
            expect(status()).toBe('42 points saved');
            expect(link().textContent).toBe('Start a reading sprint');
            characterState.readingSprints = [{ id: 'a', points: 1 }];
            todayRender();
            expect(status()).toBe('1 point saved');
        });

        it('a tick updates the sprint box only', () => {
            characterState.activeAssignments.push(quest({ book: 'Piranesi' }));
            todayRender();
            const card = $('#today-reading .today-card');
            const anchor = link();
            const render = jest.spyOn(todayController, 'render');
            begin();
            expect(status()).toBe('25:00 left');
            expect(link().textContent).toBe('Back to the room');
            jest.advanceTimersByTime(3000);
            expect(status()).toBe('24:57 left');
            expect(render).not.toHaveBeenCalled();
            expect($('#today-reading .today-card')).toBe(card);
            expect(link()).toBe(anchor);
        });

        it('leads to the room of the sprint, and to the Heart without one', () => {
            const at = (room) => {
                todayController.renderSprint({ phase: 'running', secondsLeft: 60, setup: {}, running: { id: 's', room } });
                return link().getAttribute('href');
            };
            link().setAttribute('href', '/character-sheet.html#elsewhere');
            for (const room of ['heart', '99', null, undefined]) expect(at(room)).toBe('/character-sheet.html#heart');
            link().setAttribute('href', '/character-sheet.html#elsewhere');
            todayRender(); // no sprint
            expect(link().getAttribute('href')).toBe('/character-sheet.html#heart');
        });

        it('finished, then closed: the way to the result, then the new balance', async () => {
            begin();
            jest.setSystemTime(Date.now() + 25 * 60_000);
            await jest.advanceTimersByTimeAsync(1000);
            expect(status()).toBe('Sprint finished');
            expect(link().textContent).toBe('See your sprint');
            session().dismiss();
            expect(status()).toBe('30 points saved');
            expect(link().textContent).toBe('Start a reading sprint');
        });

        it('a sprint under a minute has ended, not finished, as the room says', () => {
            begin();
            jest.setSystemTime(Date.now() + 20_000);
            session().endEarly();
            expect(status()).toBe('Sprint ended');
            expect(link().textContent).toBe('See your sprint');
        });

        it('new points without news from the session still show', () => {
            const render = jest.spyOn(todayController, 'render');
            characterState.readingSprints = [{ id: 'a', points: 30 }];
            todayController.stateAdapter.emit(STATE_EVENTS.READING_SPRINTS_CHANGED, characterState.readingSprints);
            expect(status()).toBe('30 points saved');
            expect(render).not.toHaveBeenCalled();
        });

        it('shows the new total after a purchase', () => {
            const render = jest.spyOn(todayController, 'render');
            characterState.readingSprints = [{ id: 'a', points: 90 }];
            characterState.roomPurchases = [{ id: 'walls-plum', price: 60, boughtAt: '2026-12-27T00:00:00.000Z' }];
            todayController.stateAdapter.emit(STATE_EVENTS.ROOM_PURCHASES_CHANGED, characterState.roomPurchases);
            characterState.roomPurchases = [];
            expect(status()).toBe('30 points saved');
            expect(render).not.toHaveBeenCalled();
        });

        describe('back from another tab', () => {
            let hidden;
            const comeBack = async () => {
                document.dispatchEvent(new Event('visibilitychange'));
                for (let i = 0; i < 20; i += 1) await Promise.resolve();
            };
            beforeEach(() => {
                hidden = false;
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
                localStorage.setItem(STORAGE_KEYS.READING_SPRINTS, JSON.stringify([{ id: 'other-tab', points: 90 }]));
                localStorage.setItem(STORAGE_KEYS.ROOM_PURCHASES, JSON.stringify([{ id: 'walls-plum', price: 60 }]));
            });
            afterEach(() => {
                delete document.hidden;
                characterState.readingSprints = [];
                characterState.roomPurchases = [];
            });

            it('reads the points again', async () => {
                expect(status()).toBe('0 points saved');
                await comeBack();
                expect(status()).toBe('30 points saved');
            });

            it('draws no card again when only the points changed', async () => {
                const render = jest.spyOn(todayController, 'render');
                await comeBack();
                await comeBack();
                expect(render).not.toHaveBeenCalled();
            });

            it('reads nothing while hidden, on another section or after destroy', async () => {
                const reload = jest.spyOn(todayController.stateAdapter, 'reloadSprintData');
                hidden = true;
                await comeBack();
                hidden = false;
                $('[data-tab-panel="today"]').classList.remove('active');
                await comeBack();
                $('[data-tab-panel="today"]').classList.add('active');
                todayController.destroy();
                await comeBack();
                expect(reload).not.toHaveBeenCalled();
            });

            it('keeps the old points when the read fails', async () => {
                const error = jest.spyOn(console, 'error').mockImplementation(() => {});
                jest.spyOn(todayController.stateAdapter, 'reloadSprintData').mockRejectedValue(new Error('no'));
                await comeBack();
                expect(status()).toBe('0 points saved');
                expect(error).toHaveBeenCalled();
                error.mockRestore();
            });
        });

        it('says when the sprint is not saved', () => {
            const snapshot = { phase: 'unsaved', running: null, secondsLeft: 0 };
            todayController.renderSprint(snapshot);
            expect(status()).toBe('Your sprint is not saved yet.');
            todayController.renderSprint({ ...snapshot, phase: 'saving' });
            expect(status()).toBe('Saving your sprint…');
            expect(link().textContent).toBe('Back to the room');
        });

        it('stops after destroy', () => {
            todayController.destroy();
            begin();
            expect(link().textContent).toBe('Start a reading sprint');
        });
    });

    it('state strings are rendered as text', () => {
        characterState.activeAssignments.push(quest({ book: '<img src=x onerror=alert(1)>' }));
        todayRender();
        expect($('#today-reading img')).toBeNull();
        expect($('#today-reading .today-card__book').textContent).toBe('<img src=x onerror=alert(1)>');
    });
});
