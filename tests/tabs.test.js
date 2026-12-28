/**
 * Tests for the tab navigation system
 */

import { initializeTabs, switchToTab, getActiveTab, DEFAULT_TAB } from '../assets/js/tabs.js';

// jsdom does not implement scrolling.
window.scrollTo = jest.fn();

describe('Tab Navigation System', () => {
    let mockLocalStorage;

    beforeEach(() => {
        // Clear the DOM and the URL (initializeTabs writes the section into the hash).
        document.body.innerHTML = '';
        history.replaceState(null, '', '/character-sheet.html');

        // Mock localStorage
        mockLocalStorage = {};
        Storage.prototype.getItem = jest.fn(key => mockLocalStorage[key] || null);
        Storage.prototype.setItem = jest.fn((key, value) => {
            mockLocalStorage[key] = value;
        });
        Storage.prototype.clear = jest.fn(() => {
            mockLocalStorage = {};
        });
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    describe('initializeTabs', () => {
        test('should do nothing if no tabs exist on page', () => {
            document.body.innerHTML = '<div>No tabs here</div>';
            
            expect(() => initializeTabs()).not.toThrow();
        });

        test('should activate the first tab by default if no localStorage', () => {
            document.body.innerHTML = `
                <nav class="tab-nav">
                    <button data-tab-target="tab1">Tab 1</button>
                    <button data-tab-target="tab2">Tab 2</button>
                </nav>
                <div data-tab-panel="tab1">Content 1</div>
                <div data-tab-panel="tab2">Content 2</div>
            `;

            initializeTabs();

            const tab1Button = document.querySelector('[data-tab-target="tab1"]');
            const tab1Panel = document.querySelector('[data-tab-panel="tab1"]');
            
            expect(tab1Button.classList.contains('active')).toBe(true);
            expect(tab1Panel.classList.contains('active')).toBe(true);
        });

        test('should activate the last active tab from localStorage', () => {
            mockLocalStorage['activeCharacterTab'] = 'tab2';
            
            document.body.innerHTML = `
                <nav class="tab-nav">
                    <button data-tab-target="tab1">Tab 1</button>
                    <button data-tab-target="tab2">Tab 2</button>
                </nav>
                <div data-tab-panel="tab1">Content 1</div>
                <div data-tab-panel="tab2">Content 2</div>
            `;

            initializeTabs();

            const tab2Button = document.querySelector('[data-tab-target="tab2"]');
            const tab2Panel = document.querySelector('[data-tab-panel="tab2"]');
            
            expect(tab2Button.classList.contains('active')).toBe(true);
            expect(tab2Panel.classList.contains('active')).toBe(true);
        });

        test('should set up click handlers for tab buttons', () => {
            document.body.innerHTML = `
                <nav class="tab-nav">
                    <button data-tab-target="tab1">Tab 1</button>
                    <button data-tab-target="tab2">Tab 2</button>
                </nav>
                <div data-tab-panel="tab1">Content 1</div>
                <div data-tab-panel="tab2">Content 2</div>
            `;

            initializeTabs();

            const tab2Button = document.querySelector('[data-tab-target="tab2"]');
            const tab2Panel = document.querySelector('[data-tab-panel="tab2"]');
            
            // Click tab 2
            tab2Button.click();

            expect(tab2Button.classList.contains('active')).toBe(true);
            expect(tab2Panel.classList.contains('active')).toBe(true);
        });
    });

    describe('switchToTab', () => {
        beforeEach(() => {
            document.body.innerHTML = `
                <nav class="tab-nav">
                    <button data-tab-target="character" class="active">Character</button>
                    <button data-tab-target="abilities">Abilities</button>
                    <button data-tab-target="inventory">Inventory</button>
                </nav>
                <div data-tab-panel="character" class="active">Character Content</div>
                <div data-tab-panel="abilities">Abilities Content</div>
                <div data-tab-panel="inventory">Inventory Content</div>
            `;
        });

        test('should switch active tab correctly', () => {
            switchToTab('abilities');

            const characterBtn = document.querySelector('[data-tab-target="character"]');
            const abilitiesBtn = document.querySelector('[data-tab-target="abilities"]');
            const characterPanel = document.querySelector('[data-tab-panel="character"]');
            const abilitiesPanel = document.querySelector('[data-tab-panel="abilities"]');

            expect(characterBtn.classList.contains('active')).toBe(false);
            expect(abilitiesBtn.classList.contains('active')).toBe(true);
            expect(characterPanel.classList.contains('active')).toBe(false);
            expect(abilitiesPanel.classList.contains('active')).toBe(true);
        });

        test('should save active tab to localStorage', () => {
            switchToTab('inventory');

            expect(localStorage.setItem).toHaveBeenCalledWith('activeCharacterTab', 'inventory');
        });

        test('should deactivate all other tabs when switching', () => {
            switchToTab('abilities');

            const allButtons = document.querySelectorAll('[data-tab-target]');
            const allPanels = document.querySelectorAll('[data-tab-panel]');

            let activeButtonCount = 0;
            let activePanelCount = 0;

            allButtons.forEach(btn => {
                if (btn.classList.contains('active')) activeButtonCount++;
            });

            allPanels.forEach(panel => {
                if (panel.classList.contains('active')) activePanelCount++;
            });

            expect(activeButtonCount).toBe(1);
            expect(activePanelCount).toBe(1);
        });

        test('should handle switching to non-existent tab gracefully', () => {
            expect(() => switchToTab('nonexistent')).not.toThrow();

            // An unknown id changes nothing: the current section stays visible (never a blank sheet).
            expect(getActiveTab()).toBe('character');
            expect(document.querySelector('[data-tab-target="character"]').classList.contains('active')).toBe(true);
        });
    });

    describe('getActiveTab', () => {
        test('should return the ID of the active tab', () => {
            document.body.innerHTML = `
                <div data-tab-panel="character">Character Content</div>
                <div data-tab-panel="abilities" class="active">Abilities Content</div>
                <div data-tab-panel="inventory">Inventory Content</div>
            `;

            expect(getActiveTab()).toBe('abilities');
        });

        test('should return null if no tab is active', () => {
            document.body.innerHTML = `
                <div data-tab-panel="character">Character Content</div>
                <div data-tab-panel="abilities">Abilities Content</div>
            `;

            expect(getActiveTab()).toBe(null);
        });
    });

    describe('Tab Integration with Character Sheet', () => {
        test('should work with all 6 character sheet tabs', () => {
            document.body.innerHTML = `
                <nav class="tab-nav">
                    <button data-tab-target="character">📊 Character</button>
                    <button data-tab-target="abilities">⚡ Abilities</button>
                    <button data-tab-target="inventory">🎒 Inventory</button>
                    <button data-tab-target="quests">📅 Quests</button>
                    <button data-tab-target="archived">📦 Archived</button>
                </nav>
                <div data-tab-panel="character">Character Tab</div>
                <div data-tab-panel="abilities">Abilities Tab</div>
                <div data-tab-panel="inventory">Inventory Tab</div>
                <div data-tab-panel="quests">Quests Tab</div>
                <div data-tab-panel="archived">Archived Tab</div>
            `;

            initializeTabs();

            // Test switching through all tabs
            const tabs = ['character', 'abilities', 'inventory', 'quests', 'archived'];
            
            tabs.forEach(tabId => {
                switchToTab(tabId);
                expect(getActiveTab()).toBe(tabId);
                expect(localStorage.setItem).toHaveBeenCalledWith('activeCharacterTab', tabId);
            });
        });

        test('should preserve form input values when switching tabs', () => {
            document.body.innerHTML = `
                <nav class="tab-nav">
                    <button data-tab-target="character">Character</button>
                    <button data-tab-target="abilities">Abilities</button>
                </nav>
                <div data-tab-panel="character" class="active">
                    <input type="text" id="keeperName" value="Test Keeper" />
                </div>
                <div data-tab-panel="abilities">
                    <select id="wizardSchool">
                        <option value="Abjuration" selected>Abjuration</option>
                    </select>
                </div>
            `;

            initializeTabs();

            const keeperNameInput = document.getElementById('keeperName');
            const wizardSchoolSelect = document.getElementById('wizardSchool');

            // Switch tabs
            switchToTab('abilities');
            switchToTab('character');

            // Values should be preserved
            expect(keeperNameInput.value).toBe('Test Keeper');
            expect(wizardSchoolSelect.value).toBe('Abjuration');
        });
    });

    describe('Accessibility', () => {
        test('tab buttons should have appropriate ARIA attributes', () => {
            document.body.innerHTML = `
                <nav class="tab-nav" role="tablist">
                    <button data-tab-target="tab1" role="tab" aria-selected="true">Tab 1</button>
                    <button data-tab-target="tab2" role="tab" aria-selected="false">Tab 2</button>
                </nav>
                <div data-tab-panel="tab1" role="tabpanel">Content 1</div>
                <div data-tab-panel="tab2" role="tabpanel">Content 2</div>
            `;

            const tab1Button = document.querySelector('[data-tab-target="tab1"]');
            const tab2Button = document.querySelector('[data-tab-target="tab2"]');

            expect(tab1Button.getAttribute('role')).toBe('tab');
            expect(tab2Button.getAttribute('role')).toBe('tab');
            expect(tab1Button.getAttribute('aria-selected')).toBe('true');
            expect(tab2Button.getAttribute('aria-selected')).toBe('false');
        });
    });
});

describe('Hash routing and shared nav state', () => {
    const PANELS = `
        <div data-tab-panel="tab1">Content 1</div>
        <div data-tab-panel="tab2">Content 2</div>`;

    let store;

    beforeEach(() => {
        // A fresh in-memory store (the suite above replaces Storage.prototype methods).
        store = {};
        Storage.prototype.getItem = jest.fn((key) => (key in store ? store[key] : null));
        Storage.prototype.setItem = jest.fn((key, value) => { store[key] = String(value); });
        Storage.prototype.clear = jest.fn(() => { store = {}; });
        history.replaceState(null, '', '/character-sheet.html');
        jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
        window.scrollTo.mockClear();
        document.body.innerHTML = '';
    });

    afterEach(() => {
        // initializeTabs adds document/window listeners; clear the DOM so stale ones find nothing.
        document.body.innerHTML = '';
        history.replaceState(null, '', '/character-sheet.html');
    });

    const activeId = () => document.querySelector('[data-tab-panel].active')?.dataset.tabPanel ?? null;

    test('initial tab comes from the hash', () => {
        history.replaceState(null, '', '#tab2');
        document.body.innerHTML = PANELS;
        initializeTabs();
        expect(activeId()).toBe('tab2');
    });

    test('unknown hash falls back to the stored tab, then the first panel', () => {
        history.replaceState(null, '', '#nope');
        localStorage.setItem('activeCharacterTab', 'tab2');
        document.body.innerHTML = PANELS;
        initializeTabs();
        expect(activeId()).toBe('tab2');
        // The stale hash was replaced with the real section.
        expect(location.hash).toBe('#tab2');

        history.replaceState(null, '', '#nope');
        localStorage.clear();
        document.body.innerHTML = PANELS;
        initializeTabs();
        expect(activeId()).toBe('tab1');
        expect(document.querySelectorAll('[data-tab-panel].active')).toHaveLength(1);
    });

    test('a magic-link sign-in in the hash is left for the auth client', () => {
        const callback = '#access_token=abc.def&expires_in=3600&refresh_token=r1&token_type=bearer&type=magiclink';
        history.replaceState(null, '', callback);
        document.body.innerHTML = `
            <div class="tab-panel" data-tab-panel="tab2">2</div>
            <div class="tab-panel" data-tab-panel="today">T</div>`;
        initializeTabs();
        expect(activeId()).toBe('today');
        expect(location.hash).toBe(callback);
        // A tap on a section before the auth client has loaded doesn't drop it either.
        switchToTab('tab2');
        expect(activeId()).toBe('tab2');
        expect(location.hash).toBe(callback);
    });

    test('a failed sign-in link (#error=…) is left in place too', () => {
        const callback = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid';
        history.replaceState(null, '', callback);
        document.body.innerHTML = PANELS;
        initializeTabs();
        expect(location.hash).toBe(callback);
    });

    test('once the auth client clears the hash, sections write it again', () => {
        history.replaceState(null, '', '#access_token=a&refresh_token=b');
        document.body.innerHTML = PANELS;
        initializeTabs();
        history.replaceState(null, '', '/character-sheet.html');
        switchToTab('tab2');
        expect(location.hash).toBe('#tab2');
    });

    test('lands on today even with a stored tab', () => {
        localStorage.setItem('activeCharacterTab', 'tab2');
        document.body.innerHTML = `
            <div class="tab-panel" data-tab-panel="tab2">2</div>
            <div class="tab-panel" data-tab-panel="today">T</div>`;
        initializeTabs();
        expect(DEFAULT_TAB).toBe('today');
        expect(activeId()).toBe('today');
        expect(location.hash).toBe('#today');
    });

    test('the body names the active section for page-level styling', () => {
        document.body.innerHTML = `
            <div class="tab-panel" data-tab-panel="today">T</div>
            <div class="tab-panel" data-tab-panel="tab2">2</div>`;
        initializeTabs();
        expect(document.body.dataset.section).toBe('today');
        switchToTab('tab2');
        expect(document.body.dataset.section).toBe('tab2');
        // An unknown section changes nothing.
        switchToTab('nope');
        expect(document.body.dataset.section).toBe('tab2');
    });

    test('an explicit hash still wins over today', () => {
        history.replaceState(null, '', '#tab2');
        localStorage.setItem('activeCharacterTab', 'tab1');
        document.body.innerHTML = `
            <div class="tab-panel" data-tab-panel="today">T</div>
            <div class="tab-panel" data-tab-panel="tab2">2</div>`;
        initializeTabs();
        expect(activeId()).toBe('tab2');
    });

    test('a stored tab whose panel no longer exists falls back to the first panel', () => {
        localStorage.setItem('activeCharacterTab', 'removed-section');
        document.body.innerHTML = PANELS;
        initializeTabs();
        expect(activeId()).toBe('tab1');
        expect(localStorage.getItem('activeCharacterTab')).toBe('tab1');
    });

    test('works with no legacy tab buttons at all', () => {
        document.body.innerHTML = PANELS;
        initializeTabs();
        expect(activeId()).toBe('tab1');
    });

    test('all controls for a tab become active', () => {
        document.body.innerHTML = `
            <nav><a id="side1" data-nav-section="tab1" href="x.html#tab1">1</a>
                 <a id="side2" data-nav-section="tab2" href="x.html#tab2">2</a></nav>
            <nav><a id="bar2" data-nav-section="tab2" href="x.html#tab2">2</a></nav>
            <button id="legacy1" data-tab-target="tab1">1</button>
            <button id="legacy2" data-tab-target="tab2">2</button>
            ${PANELS}`;
        initializeTabs();
        expect(switchToTab('tab2')).toBe(true);
        for (const id of ['side2', 'bar2', 'legacy2']) {
            const el = document.getElementById(id);
            expect(el.classList.contains('active')).toBe(true);
            expect(el.getAttribute('aria-current')).toBe('page');
        }
        for (const id of ['side1', 'legacy1']) {
            const el = document.getElementById(id);
            expect(el.classList.contains('active')).toBe(false);
            expect(el.hasAttribute('aria-current')).toBe(false);
        }
    });

    test('clicking a nav link switches in place', () => {
        document.body.innerHTML = `<a id="link" data-nav-section="tab2" href="x.html#tab2">2</a>${PANELS}`;
        initializeTabs();
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        document.getElementById('link').dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(activeId()).toBe('tab2');
        expect(location.hash).toBe('#tab2');
    });

    test('clicking a nav link moves focus to the main content', () => {
        document.body.innerHTML = `<a id="link" data-nav-section="tab2" href="x.html#tab2">2</a><main id="main" tabindex="-1">${PANELS}</main>`;
        initializeTabs();
        document.getElementById('link').focus();
        document.getElementById('link').click();
        expect(document.activeElement.id).toBe('main');
    });

    test('a nav link to a section with no panel is left alone', () => {
        document.body.innerHTML = `<a id="link" data-nav-section="today" href="x.html#today">t</a>${PANELS}`;
        initializeTabs();
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        document.getElementById('link').dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
    });

    test('modified clicks (new tab) are left to the browser', () => {
        document.body.innerHTML = `<a id="link" data-nav-section="tab2" href="x.html#tab2">2</a>${PANELS}`;
        initializeTabs();
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
        document.getElementById('link').dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
        expect(activeId()).toBe('tab1');
    });

    test('nav links are left alone on pages without panels', () => {
        document.body.innerHTML = '<a id="link" data-nav-section="tab2" href="character-sheet.html#tab2">2</a>';
        initializeTabs();
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        document.getElementById('link').dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
    });

    test('hashchange switches the panel', () => {
        document.body.innerHTML = PANELS;
        initializeTabs();
        history.replaceState(null, '', '#tab2');
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        expect(activeId()).toBe('tab2');
    });

    test('first load names its section in the hash without adding a history entry', () => {
        document.body.innerHTML = PANELS;
        const before = history.length;
        initializeTabs();
        expect(location.hash).toBe('#tab1');
        expect(history.length).toBe(before);
    });

    test('switching sections adds a history entry; re-selecting the current one does not', () => {
        document.body.innerHTML = PANELS;
        initializeTabs();
        const before = history.length;
        switchToTab('tab2');
        expect(location.hash).toBe('#tab2');
        expect(history.length).toBe(before + 1);
        switchToTab('tab2');
        expect(history.length).toBe(before + 1);
    });

    test('Back returns to the previous section', async () => {
        document.body.innerHTML = PANELS;
        initializeTabs();
        switchToTab('tab2');
        expect(activeId()).toBe('tab2');
        const changed = new Promise((resolve) => window.addEventListener('hashchange', resolve, { once: true }));
        history.back();
        await changed;
        expect(location.hash).toBe('#tab1');
        expect(activeId()).toBe('tab1');
    });

    test('Back restores the scroll position the section was left at', async () => {
        document.body.innerHTML = PANELS;
        initializeTabs();
        // The browser cuts the position off as soon as a shorter section is shown.
        Object.defineProperty(window, 'scrollY', { get: () => (activeId() === 'tab1' ? 300 : 40), configurable: true });
        try {
            switchToTab('tab2');
        } finally {
            delete window.scrollY;
        }
        window.scrollTo.mockClear();
        const changed = new Promise((resolve) => window.addEventListener('hashchange', resolve, { once: true }));
        history.back();
        await changed;
        expect(activeId()).toBe('tab1');
        expect(window.scrollTo).toHaveBeenCalledTimes(1);
        expect(window.scrollTo).toHaveBeenCalledWith({ top: 300, behavior: 'auto' });
    });

    test('an entry whose hash is not a section (skip link #main) is overwritten, not kept', () => {
        document.body.innerHTML = PANELS;
        initializeTabs();
        history.pushState(null, '', '#main');
        const before = history.length;
        switchToTab('tab2');
        expect(location.hash).toBe('#tab2');
        expect(history.length).toBe(before);
    });

    test('hashchange to an unknown id is ignored', () => {
        document.body.innerHTML = PANELS;
        initializeTabs();
        history.replaceState(null, '', '#nope');
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        expect(activeId()).toBe('tab1');
    });

    test('a percent-encoded hash is decoded; a malformed one falls back', () => {
        document.body.innerHTML = '<div data-tab-panel="a b">A</div><div data-tab-panel="c">C</div>';
        history.replaceState(null, '', '#a%20b');
        initializeTabs();
        expect(activeId()).toBe('a b');

        history.replaceState(null, '', '#%E0%A4%A');
        document.body.innerHTML = '<div data-tab-panel="a b">A</div><div data-tab-panel="c">C</div>';
        localStorage.clear();
        expect(() => initializeTabs()).not.toThrow();
        expect(activeId()).toBe('a b');
    });

    test('legacy role=tab buttons switch via delegation and get aria-selected, not aria-current', () => {
        document.body.innerHTML = `
            <button id="b1" data-tab-target="tab1" role="tab" aria-selected="true">1</button>
            <button id="b2" data-tab-target="tab2" role="tab" aria-selected="false">2</button>
            <a id="l1" data-nav-section="tab1" href="#tab1">1</a>
            ${PANELS}`;
        initializeTabs();
        expect(document.getElementById('l1').getAttribute('aria-current')).toBe('page');
        document.getElementById('b2').click();
        expect(activeId()).toBe('tab2');
        expect(document.getElementById('b2').getAttribute('aria-selected')).toBe('true');
        expect(document.getElementById('b1').getAttribute('aria-selected')).toBe('false');
        expect(document.getElementById('b2').hasAttribute('aria-current')).toBe(false);
        expect(document.getElementById('l1').hasAttribute('aria-current')).toBe(false);
    });

    test('the initial selection does not scroll; later switches do', () => {
        document.body.innerHTML = PANELS;
        initializeTabs();
        expect(window.scrollTo).not.toHaveBeenCalled();
        switchToTab('tab2');
        expect(window.scrollTo).toHaveBeenCalledTimes(1);
    });

    test('switchToTab updates the hash unless told not to', () => {
        document.body.innerHTML = PANELS;
        expect(switchToTab('tab2')).toBe(true);
        expect(location.hash).toBe('#tab2');
        expect(switchToTab('tab1', { updateHash: false })).toBe(true);
        expect(location.hash).toBe('#tab2');
    });

    test('switchToTab returns false for an unknown id and still dispatches nothing', () => {
        document.body.innerHTML = PANELS;
        const listener = jest.fn();
        window.addEventListener('tos:tabChanged', listener);
        expect(switchToTab('nonexistent')).toBe(false);
        expect(listener).not.toHaveBeenCalled();
        window.removeEventListener('tos:tabChanged', listener);
    });

    test('switchToTab dispatches tos:tabChanged and scrolls to the top', () => {
        document.body.innerHTML = PANELS;
        const listener = jest.fn();
        window.addEventListener('tos:tabChanged', listener);
        switchToTab('tab2');
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener.mock.calls[0][0].detail).toEqual({ tabId: 'tab2' });
        expect(window.scrollTo).toHaveBeenCalled();
        window.removeEventListener('tos:tabChanged', listener);
    });
});
