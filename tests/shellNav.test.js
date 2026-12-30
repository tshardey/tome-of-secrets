/**
 * @jest-environment jsdom
 */

import fs from 'fs';
import path from 'path';
import {
    initializeShellNav,
    resetShellNavForTests,
    SIDEBAR_COLLAPSED_KEY,
    PHONE_QUERY,
    READING_SPRINT_EVENT,
} from '../assets/js/ui/shellNav.js';
import { createPurchaseSheet, resetPurchaseSheetForTests } from '../assets/js/ui/purchaseSheet.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { initializeTabs, switchToTab } from '../assets/js/tabs.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// Mirrors _includes/shell/* as rendered (Liquid isn't available in Jest).
function navLink(section, label, extra = '') {
    return `<a class="nav-link ${extra}" href="/character-sheet.html#${section}" data-nav-section="${section}" aria-label="${label}"><span class="nav-link__icon" aria-hidden="true">•</span><span class="nav-link__label">${label}</span></a>`;
}

const SHELL = `
    <button type="button" id="sidebar-toggle" aria-expanded="true">«</button>
    <nav id="sidebar">
        ${navLink('quests', 'Quests')}
        ${navLink('library', 'Library')}
        ${navLink('archived', 'Archive')}
        <a class="nav-link" href="/core-mechanics.html" aria-label="Core Mechanics"><span class="nav-link__label">Core Mechanics</span></a>
    </nav>
    <nav class="bottom-bar">
        ${navLink('quests', 'Quests', 'bottom-bar__item')}
        <button type="button" id="plus-btn" class="bottom-bar__plus" aria-label="Quick actions" aria-expanded="false" data-sheet-open="plus-sheet">＋</button>
        <button type="button" id="more-btn" class="nav-link bottom-bar__item" aria-label="More" aria-expanded="false" data-sheet-open="more-sheet">More</button>
    </nav>
    <div id="more-sheet" class="sheet" role="dialog" aria-modal="true" aria-labelledby="more-t" hidden>
        <div class="sheet__backdrop"></div>
        <div class="sheet__panel">
            <h2 id="more-t">More</h2>
            <button type="button" data-sheet-close aria-label="Close">×</button>
            ${navLink('archived', 'Archive')}
        </div>
    </div>
    <div id="plus-sheet" class="sheet" role="dialog" aria-modal="true" aria-labelledby="plus-t" hidden>
        <div class="sheet__backdrop"></div>
        <div class="sheet__panel">
            <h2 id="plus-t">Quick actions</h2>
            <button type="button" data-sheet-close aria-label="Close">×</button>
            <a id="qa-atmo" class="quick-action" href="/character-sheet.html#today" data-quick-action="log-atmosphere">Log today's atmosphere</a>
            <a id="qa-draw" class="quick-action" href="/character-sheet.html#quests" data-quick-action="draw-quest">Draw a quest</a>
            <a id="qa-book" class="quick-action" href="/character-sheet.html#library" data-quick-action="add-book">Add a book</a>
        </div>
    </div>`;

const PANELS = `
    <div class="tab-panel" data-tab-panel="character">C</div>
    <div class="tab-panel" data-tab-panel="quests">
        <div class="rpg-panel rpg-quest-card-draw-panel">Draw</div>
    </div>
    <div class="tab-panel" data-tab-panel="library">
        <div class="rpg-panel rpg-library-add-panel">
            <button type="button" class="panel-toggle-btn" aria-expanded="false">Show</button>
        </div>
    </div>
    <div class="tab-panel" data-tab-panel="archived">A</div>`;

function click(el, init = {}) {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(event);
    return event;
}

const storedPanels = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.COLLAPSED_PANELS) || '{}');
const activePanel = () => document.querySelector('[data-tab-panel].active')?.dataset.tabPanel ?? null;

describe('shellNav', () => {
    beforeEach(() => {
        localStorage.clear();
        history.replaceState(null, '', '/character-sheet.html');
        document.body.className = '';
        resetShellNavForTests();
        Element.prototype.scrollIntoView = jest.fn();
    });

    afterEach(() => {
        resetShellNavForTests();
        document.body.innerHTML = '';
    });

    function boot(withPanels = true) {
        document.body.innerHTML = SHELL + (withPanels ? PANELS : '');
        initializeShellNav();
        initializeTabs();
    }

    test('PHONE_QUERY is the one breakpoint the CSS uses', () => {
        expect(PHONE_QUERY).toBe('(max-width: 768px)');
        expect(read('assets/css/shell.css')).toContain('@media (max-width: 768px)');
    });

    describe('sidebar collapse', () => {
        test('persists, restores on init, and clears when toggled back', () => {
            boot();
            const toggle = document.getElementById('sidebar-toggle');
            toggle.click();
            expect(document.body.classList.contains('sidebar-collapsed')).toBe(true);
            expect(toggle.getAttribute('aria-expanded')).toBe('false');
            expect(storedPanels()[SIDEBAR_COLLAPSED_KEY]).toBe(true);

            // A fresh page load with that storage starts collapsed.
            document.body.className = '';
            resetShellNavForTests();
            boot();
            const reloaded = document.getElementById('sidebar-toggle');
            expect(document.body.classList.contains('sidebar-collapsed')).toBe(true);
            expect(reloaded.getAttribute('aria-expanded')).toBe('false');

            reloaded.click();
            expect(document.body.classList.contains('sidebar-collapsed')).toBe(false);
            expect(reloaded.getAttribute('aria-expanded')).toBe('true');
            expect(SIDEBAR_COLLAPSED_KEY in storedPanels()).toBe(false);
        });

        test('merging into COLLAPSED_PANELS keeps other panels\' entries', () => {
            localStorage.setItem(STORAGE_KEYS.COLLAPSED_PANELS, JSON.stringify({ 'library-add-panel-body': true }));
            boot();
            const toggle = document.getElementById('sidebar-toggle');
            toggle.click();
            expect(storedPanels()).toEqual({ 'library-add-panel-body': true, [SIDEBAR_COLLAPSED_KEY]: true });
            toggle.click();
            expect(storedPanels()).toEqual({ 'library-add-panel-body': true });
        });

        test('the layout restores the collapsed class before first paint with the same key', () => {
            const layout = read('_layouts/default.html');
            expect(layout).toContain(`localStorage.getItem('${STORAGE_KEYS.COLLAPSED_PANELS}')`);
            expect(layout).toContain(`['${SIDEBAR_COLLAPSED_KEY}']`);
        });
    });

    test('collapsed links keep accessible names', () => {
        boot();
        const links = document.querySelectorAll('.nav-link');
        expect(links.length).toBeGreaterThan(0);
        links.forEach((link) => {
            expect((link.getAttribute('aria-label') || '').trim()).not.toBe('');
        });
    });

    test('the real nav-link include always renders an aria-label', () => {
        const include = read('_includes/shell/nav-link.html');
        const anchors = include.match(/<a [^>]*>/g);
        expect(anchors).toHaveLength(2);
        anchors.forEach((a) => expect(a).toContain('aria-label="{{ nav_item.label }}"'));
    });

    test('the sidebar Quick actions button opens the ＋ sheet through data-sheet-open', () => {
        const sidebar = read('_includes/shell/sidebar.html');
        const button = sidebar.match(/<button[^>]*shell-sidebar__quick[^>]*>[\s\S]*?<\/button>/);
        expect(button).not.toBeNull();
        expect(button[0]).toContain('data-sheet-open="plus-sheet"');
        // Its name is the label text, which the collapsed rail clips but never removes.
        expect(button[0]).toMatch(/<span class="nav-link__label">Quick actions<\/span>/);

        // The same opener path, mounted in the fixture.
        boot();
        const quick = document.createElement('div');
        quick.innerHTML = button[0];
        document.body.prepend(quick);
        const opener = quick.querySelector('button');
        opener.focus();
        click(opener);
        expect(document.getElementById('plus-sheet').hidden).toBe(false);
        expect(opener.getAttribute('aria-expanded')).toBe('true');
    });

    test('data-sheet-open opens its sheet and focus returns on close', () => {
        boot();
        const more = document.getElementById('more-btn');
        more.focus();
        click(more);
        const sheet = document.getElementById('more-sheet');
        expect(sheet.hidden).toBe(false);
        expect(more.getAttribute('aria-expanded')).toBe('true');
        expect(sheet.contains(document.activeElement)).toBe(true);

        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(sheet.hidden).toBe(true);
        expect(document.activeElement).toBe(more);
        expect(more.getAttribute('aria-expanded')).toBe('false');
    });

    test('a nav link in the More sheet closes the sheet and switches the tab', () => {
        boot();
        click(document.getElementById('more-btn'));
        const link = document.querySelector('#more-sheet a.nav-link');
        const event = click(link);
        expect(document.getElementById('more-sheet').hidden).toBe(true);
        expect(event.defaultPrevented).toBe(true);
        expect(activePanel()).toBe('archived');
        expect(location.hash).toBe('#archived');
        expect(document.body.style.overflow).toBe('');
    });

    test('Back/Forward to another section closes an open sheet', () => {
        boot();
        const more = document.getElementById('more-btn');
        click(more);
        expect(document.getElementById('more-sheet').hidden).toBe(false);
        const target = activePanel() === 'quests' ? 'archived' : 'quests';
        // What the browser does on Back: the hash changes, then hashchange fires.
        history.replaceState(null, '', `#${target}`);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        expect(activePanel()).toBe(target);
        expect(document.getElementById('more-sheet').hidden).toBe(true);
        expect(more.getAttribute('aria-expanded')).toBe('false');
        expect(document.body.style.overflow).toBe('');
    });

    test('the draw-quest quick action switches to quests and closes the ＋ sheet', () => {
        boot();
        click(document.getElementById('plus-btn'));
        const event = click(document.getElementById('qa-draw'));
        expect(event.defaultPrevented).toBe(true);
        expect(document.getElementById('plus-sheet').hidden).toBe(true);
        expect(activePanel()).toBe('quests');
        expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
        expect(Element.prototype.scrollIntoView.mock.instances[0])
            .toBe(document.querySelector('.rpg-quest-card-draw-panel'));
    });

    describe('reading-sprint quick action', () => {
        const ACTION = '<a id="qa-sprint" href="/character-sheet.html#heart" data-quick-action="reading-sprint">Start a reading sprint</a>';
        const ROOM = `<div class="tab-panel" data-tab-panel="heart" data-room="heart" aria-labelledby="heart-title">
            <h3 data-sprint="heading" tabindex="-1">Read here</h3><button type="button" id="start">Start reading</button>
            <h2 id="heart-title">Heart of the Library</h2></div>`;

        function bootRoom(room = ROOM) {
            document.body.innerHTML = SHELL + PANELS + room;
            document.querySelector('#plus-sheet .sheet__panel').insertAdjacentHTML('beforeend', ACTION);
            initializeShellNav();
            initializeTabs();
        }

        test('reading-sprint opens the room, focuses the panel and ignores the second tap', () => {
            jest.useFakeTimers();
            const scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
            try {
                bootRoom();
                const started = jest.fn();
                const start = document.getElementById('start');
                start.addEventListener('click', started);
                const plus = document.getElementById('plus-btn');
                plus.focus();
                click(plus);

                const event = click(document.getElementById('qa-sprint'), { detail: 1 });
                expect(event.defaultPrevented).toBe(true);
                expect(document.getElementById('plus-sheet').hidden).toBe(true);
                expect(activePanel()).toBe('heart');
                expect(location.hash).toBe('#heart');
                expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
                expect(document.activeElement).toBe(document.querySelector('[data-sprint="heading"]'));

                click(start, { detail: 2 });
                expect(started).not.toHaveBeenCalled();
                jest.advanceTimersByTime(600);
                click(start, { detail: 1 });
                expect(started).toHaveBeenCalledTimes(1);
            } finally {
                jest.runOnlyPendingTimers();
                jest.useRealTimers();
                scrollTo.mockRestore();
            }
        });

        test('reading-sprint from ＋ asks once, in the open room and before it looks for the heading', () => {
            const scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
            bootRoom(ROOM.replace('data-sprint="heading"', 'data-other'));
            const asked = jest.fn(() => {
                expect(activePanel()).toBe('heart');
                // As the controller does: only now is the setup there to focus.
                document.querySelector('[data-other]').dataset.sprint = 'heading';
            });
            window.addEventListener(READING_SPRINT_EVENT, asked);
            click(document.getElementById('qa-sprint'));
            window.removeEventListener(READING_SPRINT_EVENT, asked);
            expect(READING_SPRINT_EVENT).toBe('tos:readingSprintAsked');
            expect(asked).toHaveBeenCalledTimes(1);
            expect(document.activeElement).toBe(document.querySelector('[data-sprint="heading"]'));
            scrollTo.mockRestore();
        });

        test('without the sprint panel it focuses the room title, never the ＋ button', () => {
            bootRoom('<div class="tab-panel" data-tab-panel="heart" aria-labelledby="heart-title"><h2 id="heart-title">Heart</h2></div>');
            const plus = document.getElementById('plus-btn');
            plus.focus();
            click(plus);
            click(document.getElementById('qa-sprint'));
            expect(document.activeElement.id).toBe('heart-title');
        });

        describe('with a second room', () => {
            const SECOND = `<div class="tab-panel" data-tab-panel="test-room" data-room="4" aria-labelledby="test-title">
                <h3 data-sprint="heading" tabindex="-1">Read here</h3><h2 id="test-title">The Test Chamber</h2></div>`;
            const sprintFrom = (section, change = () => {}) => {
                bootRoom(ROOM + SECOND);
                change(document.querySelector('[data-tab-panel="test-room"]'));
                switchToTab(section);
                click(document.getElementById('qa-sprint'));
                return [activePanel(), location.hash, document.activeElement.closest('[data-tab-panel]')?.dataset.tabPanel];
            };

            test('in a room it stays there', () => {
                expect(sprintFrom('test-room')).toEqual(['test-room', '#test-room', 'test-room']);
            });

            test.each(['heart', 'quests'])('from %s it opens the Heart', (section) => {
                expect(sprintFrom(section)).toEqual(['heart', '#heart', 'heart']);
            });

            test('in a room that is still locked it opens the Heart', () => {
                expect(sprintFrom('test-room', (panel) => { panel.dataset.roomLocked = ''; })).toEqual(['heart', '#heart', 'heart']);
            });

            test('the line below it names the Heart, except in another open room', () => {
                bootRoom(ROOM + SECOND);
                const link = document.getElementById('qa-sprint');
                link.innerHTML = 'Start a reading sprint<span class="quick-action__hint">Read in the Heart of the Library</span>';
                const hintIn = (section) => {
                    switchToTab(section);
                    click(document.getElementById('plus-btn'));
                    return link.querySelector('.quick-action__hint').textContent;
                };
                expect(hintIn('test-room')).toBe('Read in this room');
                for (const section of ['heart', 'quests']) expect(hintIn(section)).toBe('Read in the Heart of the Library');
                document.querySelector('[data-tab-panel="test-room"]').dataset.roomLocked = '';
                expect(hintIn('test-room')).toBe('Read in the Heart of the Library');
            });

            test('a link that names another room opens that one, from outside', () => {
                bootRoom(ROOM + SECOND);
                switchToTab('quests');
                const link = document.getElementById('qa-sprint');
                link.setAttribute('href', '/character-sheet.html#test-room');
                click(link);
                expect(activePanel()).toBe('test-room');
            });
        });

        test('on a page without sections the link navigates', () => {
            boot(false);
            document.body.insertAdjacentHTML('beforeend', ACTION);
            const link = document.getElementById('qa-sprint');
            let prevented;
            window.addEventListener('click', (event) => { prevented = event.defaultPrevented; event.preventDefault(); }, { once: true });
            click(link);
            expect(prevented).toBe(false);
        });
    });

    test('log-atmosphere quick action opens Today and focuses the first +', () => {
        document.body.innerHTML = SHELL + PANELS + `
            <div class="tab-panel" data-tab-panel="today">
                <section id="today-atmosphere">
                    <div class="atmo-row"><button class="stepper__btn" data-step="-1" disabled>−</button><button id="first-plus" class="stepper__btn" data-step="1">+</button></div>
                    <details class="atmo-rows__inactive"><summary>Not active this month (1)</summary>
                        <div class="atmo-row"><button class="stepper__btn" data-step="1">+</button></div>
                    </details>
                </section>
            </div>`;
        history.replaceState(null, '', '#quests');
        initializeShellNav();
        initializeTabs();
        expect(activePanel()).toBe('quests');

        click(document.getElementById('plus-btn'));
        const event = click(document.getElementById('qa-atmo'));
        expect(event.defaultPrevented).toBe(true);
        expect(document.getElementById('plus-sheet').hidden).toBe(true);
        expect(activePanel()).toBe('today');
        expect(Element.prototype.scrollIntoView.mock.instances.at(-1)).toBe(document.getElementById('today-atmosphere'));
        expect(document.activeElement.id).toBe('first-plus');
    });

    test('log-atmosphere focuses the fold summary when no buff is active', () => {
        document.body.innerHTML = SHELL + PANELS + `
            <div class="tab-panel" data-tab-panel="today">
                <section id="today-atmosphere">
                    <details class="atmo-rows__inactive"><summary id="fold">Not active this month (1)</summary>
                        <div class="atmo-row"><button class="stepper__btn" data-step="1">+</button></div>
                    </details>
                </section>
            </div>`;
        initializeShellNav();
        initializeTabs();
        click(document.getElementById('plus-btn'));
        click(document.getElementById('qa-atmo'));
        expect(document.activeElement.id).toBe('fold');
    });

    test('log-atmosphere falls back to the box heading when no + can take focus', () => {
        document.body.innerHTML = SHELL + PANELS + `
            <div class="tab-panel" data-tab-panel="today">
                <section id="today-atmosphere">
                    <h2 id="today-atmosphere-title" tabindex="-1">Today's atmosphere</h2>
                    <div class="atmo-row"><button class="stepper__btn" data-step="1" disabled>+</button></div>
                </section>
            </div>`;
        initializeShellNav();
        initializeTabs();
        click(document.getElementById('plus-btn'));
        click(document.getElementById('qa-atmo'));
        expect(document.activeElement.id).toBe('today-atmosphere-title');
    });

    test('the add-book quick action opens Library and expands a collapsed Add a Book panel', () => {
        boot();
        const toggle = document.querySelector('.rpg-library-add-panel .panel-toggle-btn');
        const toggleClicks = jest.fn(() => toggle.setAttribute('aria-expanded', 'true'));
        toggle.addEventListener('click', toggleClicks);

        click(document.getElementById('plus-btn'));
        click(document.getElementById('qa-book'));
        expect(activePanel()).toBe('library');
        expect(toggleClicks).toHaveBeenCalledTimes(1);
        expect(document.getElementById('plus-sheet').hidden).toBe(true);

        // Already expanded: not toggled shut again.
        click(document.getElementById('plus-btn'));
        click(document.getElementById('qa-book'));
        expect(toggleClicks).toHaveBeenCalledTimes(1);
    });

    test('quick actions and nav links navigate normally on pages without panels', () => {
        boot(false);
        click(document.getElementById('plus-btn'));
        const quick = click(document.getElementById('qa-draw'));
        expect(quick.defaultPrevented).toBe(false);
        const nav = click(document.querySelector('#sidebar a[data-nav-section="quests"]'));
        expect(nav.defaultPrevented).toBe(false);
    });

    describe('log-purchase quick action', () => {
        function bootWithPurchaseAction() {
            boot();
            const link = document.createElement('a');
            link.id = 'qa-purchase';
            link.className = 'quick-action';
            link.href = '/character-sheet.html#character';
            link.dataset.quickAction = 'log-purchase';
            document.querySelector('#plus-sheet .sheet__panel').appendChild(link);
            return link;
        }

        afterEach(() => resetPurchaseSheetForTests());

        test('with no purchase sheet it falls back to the link (the Fund form on #character)', () => {
            const link = bootWithPurchaseAction();
            click(document.getElementById('plus-btn'));
            click(link);
            expect(document.getElementById('plus-sheet').hidden).toBe(true);
            expect(location.hash).toBe('#character');
        });

        test('closes the ＋ sheet and opens the purchase sheet, focus on Store', () => {
            const link = bootWithPurchaseAction();
            loadShellSheet('purchase-sheet');
            const adapter = new StateAdapter(createEmptyCharacterState());
            const purchase = createPurchaseSheet({ stateAdapter: adapter, saveState: jest.fn() });
            click(document.getElementById('plus-btn'));
            const event = click(link);
            expect(event.defaultPrevented).toBe(true);
            expect(document.getElementById('plus-sheet').hidden).toBe(true);
            expect(document.getElementById('purchase-sheet').hidden).toBe(false);
            expect(document.activeElement).toBe(document.getElementById('purchase-store'));
            expect(activePanel()).toBe('character'); // no section switch

            purchase.close();
            // Focus returns to the ＋ button the action came from
            expect(document.activeElement).toBe(document.getElementById('plus-btn'));
        });
    });
});
