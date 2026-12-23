/**
 * @jest-environment jsdom
 */

import { DrawerManager } from '../assets/js/ui/DrawerManager.js';
import { switchToTab } from '../assets/js/tabs.js';

function createDrawerDOM(id) {
    const backdrop = document.createElement('div');
    backdrop.id = `${id}-backdrop`;
    document.body.appendChild(backdrop);

    const drawer = document.createElement('div');
    drawer.id = `${id}-drawer`;
    drawer.style.display = 'none';
    document.body.appendChild(drawer);

    const closeBtn = document.createElement('button');
    closeBtn.id = `close-${id}`;
    drawer.appendChild(closeBtn);

    return { backdrop, drawer, closeBtn };
}

describe('DrawerManager', () => {
    let manager;

    afterEach(() => {
        if (manager) manager.destroy();
        document.body.innerHTML = '';
        document.body.style.overflow = '';
    });

    describe('open and close', () => {
        it('should open a drawer by showing it and activating backdrop', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.open('test');

            expect(document.getElementById('test-drawer').style.display).toBe('flex');
            expect(document.getElementById('test-backdrop').classList.contains('active')).toBe(true);
            expect(document.body.style.overflow).toBe('hidden');
        });

        it('should close a drawer by hiding it and deactivating backdrop', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.open('test');
            manager.close('test');

            expect(document.getElementById('test-drawer').style.display).toBe('none');
            expect(document.getElementById('test-backdrop').classList.contains('active')).toBe(false);
            expect(document.body.style.overflow).toBe('');
        });

        it('should do nothing when opening an unknown drawer id', () => {
            manager = new DrawerManager({});
            manager.open('nonexistent');
            expect(document.body.style.overflow).toBe('');
        });

        it('should do nothing when closing an unknown drawer id', () => {
            manager = new DrawerManager({});
            manager.close('nonexistent');
            expect(document.body.style.overflow).toBe('');
        });

        it('should use custom displayStyle when configured', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test', displayStyle: 'block' }
            });

            manager.open('test');

            expect(document.getElementById('test-drawer').style.display).toBe('block');
        });
    });

    describe('isOpen', () => {
        it('should return true when drawer is open', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.open('test');
            expect(manager.isOpen('test')).toBe(true);
        });

        it('should return false when drawer is closed', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            expect(manager.isOpen('test')).toBe(false);
        });

        it('should return false for unknown drawer id', () => {
            manager = new DrawerManager({});
            expect(manager.isOpen('nonexistent')).toBe(false);
        });
    });

    describe('single-drawer constraint', () => {
        it('should close the current drawer when opening a different one', () => {
            createDrawerDOM('alpha');
            createDrawerDOM('beta');
            manager = new DrawerManager({
                alpha: { backdrop: 'alpha-backdrop', drawer: 'alpha-drawer', closeBtn: 'close-alpha' },
                beta: { backdrop: 'beta-backdrop', drawer: 'beta-drawer', closeBtn: 'close-beta' }
            });

            manager.open('alpha');
            manager.open('beta');

            expect(document.getElementById('alpha-drawer').style.display).toBe('none');
            expect(document.getElementById('alpha-backdrop').classList.contains('active')).toBe(false);
            expect(document.getElementById('beta-drawer').style.display).toBe('flex');
            expect(document.getElementById('beta-backdrop').classList.contains('active')).toBe(true);
            expect(manager.isOpen('alpha')).toBe(false);
            expect(manager.isOpen('beta')).toBe(true);
        });

        it('should not re-close when opening the same drawer that is already open', () => {
            const onAfterClose = jest.fn();
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test', onAfterClose }
            });

            manager.open('test');
            manager.open('test');

            expect(onAfterClose).not.toHaveBeenCalled();
            expect(manager.isOpen('test')).toBe(true);
        });

        it('should not call onBeforeOpen again when drawer is already open', () => {
            const onBeforeOpen = jest.fn();
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test', onBeforeOpen }
            });

            manager.open('test');
            expect(onBeforeOpen).toHaveBeenCalledTimes(1);

            manager.open('test');
            expect(onBeforeOpen).toHaveBeenCalledTimes(1);
        });
    });

    describe('closeAll', () => {
        it('should close the active drawer', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.open('test');
            manager.closeAll();

            expect(manager.isOpen('test')).toBe(false);
            expect(document.getElementById('test-drawer').style.display).toBe('none');
        });

        it('should do nothing when no drawer is open', () => {
            manager = new DrawerManager({});
            manager.closeAll(); // should not throw
        });
    });

    describe('lifecycle hooks', () => {
        it('should call onBeforeOpen with the drawer element', () => {
            const onBeforeOpen = jest.fn();
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test', onBeforeOpen }
            });

            manager.open('test');

            expect(onBeforeOpen).toHaveBeenCalledTimes(1);
            expect(onBeforeOpen).toHaveBeenCalledWith(document.getElementById('test-drawer'));
        });

        it('should call onBeforeOpen before the drawer becomes visible', () => {
            let displayAtCallTime;
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: {
                    backdrop: 'test-backdrop',
                    drawer: 'test-drawer',
                    closeBtn: 'close-test',
                    onBeforeOpen: (el) => { displayAtCallTime = el.style.display; }
                }
            });

            manager.open('test');

            expect(displayAtCallTime).toBe('none');
        });

        it('should call onAfterClose with the drawer element', () => {
            const onAfterClose = jest.fn();
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test', onAfterClose }
            });

            manager.open('test');
            manager.close('test');

            expect(onAfterClose).toHaveBeenCalledTimes(1);
            expect(onAfterClose).toHaveBeenCalledWith(document.getElementById('test-drawer'));
        });

        it('should call onAfterClose after the drawer is hidden', () => {
            let displayAtCallTime;
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: {
                    backdrop: 'test-backdrop',
                    drawer: 'test-drawer',
                    closeBtn: 'close-test',
                    onAfterClose: (el) => { displayAtCallTime = el.style.display; }
                }
            });

            manager.open('test');
            manager.close('test');

            expect(displayAtCallTime).toBe('none');
        });
    });

    describe('Escape key', () => {
        it('should close the active drawer on Escape', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.open('test');
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

            expect(manager.isOpen('test')).toBe(false);
            expect(document.getElementById('test-drawer').style.display).toBe('none');
        });

        it('should do nothing on Escape when no drawer is open', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            expect(manager.isOpen('test')).toBe(false);
        });
    });

    describe('backdrop click', () => {
        it('should close the drawer when backdrop is clicked', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.open('test');
            document.getElementById('test-backdrop').click();

            expect(manager.isOpen('test')).toBe(false);
            expect(document.getElementById('test-drawer').style.display).toBe('none');
        });
    });

    describe('close button', () => {
        it('should close the drawer when close button is clicked', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.open('test');
            document.getElementById('close-test').click();

            expect(manager.isOpen('test')).toBe(false);
            expect(document.getElementById('test-drawer').style.display).toBe('none');
        });

        it('should work without a closeBtn configured', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer' }
            });

            manager.open('test');
            expect(manager.isOpen('test')).toBe(true);

            manager.close('test');
            expect(manager.isOpen('test')).toBe(false);
        });
    });

    describe('destroy', () => {
        it('should stop responding to Escape after destroy', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.open('test');
            manager.destroy();

            // Re-open manually to test Escape no longer works
            const drawer = document.getElementById('test-drawer');
            drawer.style.display = 'flex';

            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            // Drawer stays visible because manager is destroyed
            expect(drawer.style.display).toBe('flex');
        });

        it('should stop responding to backdrop click after destroy', () => {
            createDrawerDOM('test');
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' }
            });

            manager.destroy();

            // Manually show drawer
            const drawer = document.getElementById('test-drawer');
            drawer.style.display = 'flex';

            document.getElementById('test-backdrop').click();
            expect(drawer.style.display).toBe('flex');
        });
    });

    describe('lazy DOM resolution', () => {
        it('should resolve elements lazily on first open', () => {
            // Create manager before DOM elements exist
            manager = new DrawerManager({
                lazy: { backdrop: 'lazy-backdrop', drawer: 'lazy-drawer' }
            });

            // Elements don't exist yet — open should be a no-op
            manager.open('lazy');
            expect(manager.isOpen('lazy')).toBe(false);

            // Now add elements to the DOM
            createDrawerDOM('lazy');

            // Open should work now
            manager.open('lazy');
            expect(manager.isOpen('lazy')).toBe(true);
            expect(document.getElementById('lazy-drawer').style.display).toBe('flex');

            // Backdrop click should also work after lazy resolution
            document.getElementById('lazy-backdrop').click();
            expect(manager.isOpen('lazy')).toBe(false);
            expect(document.getElementById('lazy-drawer').style.display).toBe('none');
        });

        it('should wire close button handlers after lazy resolution', () => {
            manager = new DrawerManager({
                lazy: { backdrop: 'lazy-backdrop', drawer: 'lazy-drawer', closeBtn: 'close-lazy' }
            });

            createDrawerDOM('lazy');

            manager.open('lazy');
            expect(manager.isOpen('lazy')).toBe(true);

            document.getElementById('close-lazy').click();
            expect(manager.isOpen('lazy')).toBe(false);
        });
    });

    // Regression for #169: switching tabs (keyboard or programmatic) left the drawer and its
    // full-page backdrop over the new tab, so the first click there only dismissed the drawer.
    describe('tab change', () => {
        function createTabsDOM() {
            const nav = document.createElement('nav');
            nav.innerHTML = `
                <button data-tab-target="quests" class="active">Quests</button>
                <button data-tab-target="library">Library</button>`;
            document.body.appendChild(nav);
            ['quests', 'library'].forEach((id) => {
                const panel = document.createElement('div');
                panel.dataset.tabPanel = id;
                if (id === 'quests') panel.classList.add('active');
                panel.scrollIntoView = () => {};
                document.body.appendChild(panel);
            });
        }

        it('closes the open drawer when the active tab changes', () => {
            createTabsDOM();
            const { backdrop, drawer } = createDrawerDOM('test');
            const onAfterClose = jest.fn();
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', onAfterClose }
            });
            manager.open('test');

            switchToTab('library');

            expect(manager.isOpen('test')).toBe(false);
            expect(drawer.style.display).toBe('none');
            expect(backdrop.classList.contains('active')).toBe(false);
            expect(document.body.style.overflow).toBe('');
            expect(onAfterClose).toHaveBeenCalledTimes(1);
        });

        it('does nothing on tab change when no drawer is open', () => {
            createTabsDOM();
            createDrawerDOM('test');
            const onAfterClose = jest.fn();
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', onAfterClose }
            });

            switchToTab('library');

            expect(onAfterClose).not.toHaveBeenCalled();
        });

        it('stops listening for tab changes after destroy', () => {
            createTabsDOM();
            createDrawerDOM('test');
            const onAfterClose = jest.fn();
            manager = new DrawerManager({
                test: { backdrop: 'test-backdrop', drawer: 'test-drawer', onAfterClose }
            });
            manager.open('test');
            manager.destroy();
            manager = null;

            switchToTab('library');

            expect(onAfterClose).not.toHaveBeenCalled();
        });
    });

    // #182: drawers are modal — keyboard focus stays inside while one is open.
    describe('focus trap', () => {
        const CONFIG = { test: { backdrop: 'test-backdrop', drawer: 'test-drawer', closeBtn: 'close-test' } };
        let opener;
        let behind;
        let field;
        let save;

        function press(shiftKey = false) {
            const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
            (document.activeElement || document.body).dispatchEvent(event);
            return event;
        }

        beforeEach(() => {
            opener = document.createElement('button');
            opener.id = 'opener';
            document.body.appendChild(opener);
            const { drawer } = createDrawerDOM('test');
            const heading = document.createElement('h2');
            heading.textContent = 'Editing Quest';
            drawer.prepend(heading);
            field = document.createElement('input');
            save = document.createElement('button');
            save.id = 'save';
            drawer.append(field, save);
            behind = document.createElement('button');
            behind.id = 'behind';
            document.body.appendChild(behind);
            manager = new DrawerManager(CONFIG);
        });

        it('marks the drawer as a modal dialog labelled by its heading', () => {
            manager.open('test');
            const drawer = document.getElementById('test-drawer');
            expect(drawer.getAttribute('role')).toBe('dialog');
            expect(drawer.getAttribute('aria-modal')).toBe('true');
            const label = document.getElementById(drawer.getAttribute('aria-labelledby'));
            expect(label.textContent).toBe('Editing Quest');
        });

        it('keeps an existing heading id as the label', () => {
            document.querySelector('#test-drawer h2').id = 'my-title';
            manager.open('test');
            expect(document.getElementById('test-drawer').getAttribute('aria-labelledby')).toBe('my-title');
        });

        it('moves focus to the first control when it opens', () => {
            opener.focus();
            manager.open('test');
            expect(document.activeElement.id).toBe('close-test');
        });

        it('focuses the drawer itself when it has no controls', () => {
            document.getElementById('close-test').remove();
            field.remove();
            save.remove();
            manager.open('test');
            expect(document.activeElement.id).toBe('test-drawer');
            const event = press();
            expect(event.defaultPrevented).toBe(true);
            expect(document.activeElement.id).toBe('test-drawer');
        });

        it('wraps Tab from the last control to the first', () => {
            manager.open('test');
            save.focus();
            const event = press();
            expect(event.defaultPrevented).toBe(true);
            expect(document.activeElement.id).toBe('close-test');
        });

        it('wraps Shift+Tab from the first control to the last', () => {
            manager.open('test');
            const event = press(true);
            expect(event.defaultPrevented).toBe(true);
            expect(document.activeElement).toBe(save);
        });

        it('leaves Tab between controls inside the drawer to the browser', () => {
            manager.open('test');
            field.focus();
            expect(press().defaultPrevented).toBe(false);
        });

        it('pulls stray focus back into the drawer', () => {
            manager.open('test');
            behind.focus();
            press();
            expect(document.activeElement.id).toBe('close-test');
        });

        it('skips hidden controls when finding the ends', () => {
            const hiddenBtn = document.createElement('button');
            hiddenBtn.hidden = true;
            document.getElementById('test-drawer').appendChild(hiddenBtn);
            manager.open('test');
            save.focus();
            press();
            expect(document.activeElement.id).toBe('close-test');
        });

        it('returns focus to the opener when it closes', () => {
            opener.focus();
            manager.open('test');
            manager.close('test');
            expect(document.activeElement).toBe(opener);
        });

        it('returns focus to the opener on Escape', () => {
            opener.focus();
            manager.open('test');
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            expect(manager.isOpen('test')).toBe(false);
            expect(document.activeElement).toBe(opener);
        });

        it('does not steal focus the user moved outside the drawer before it closed', () => {
            opener.focus();
            manager.open('test');
            behind.focus(); // e.g. a tab-bar button whose click closed the drawer
            manager.close('test');
            expect(document.activeElement).toBe(behind);
        });

        it('skips the opener when it left the page while the drawer was open', () => {
            opener.focus();
            manager.open('test');
            opener.remove();
            manager.close('test');
            expect(document.activeElement).not.toBe(opener);
        });

        it('returns focus to the re-rendered twin of an opener a Save replaced', () => {
            const list = document.createElement('div');
            list.innerHTML = '<button class="edit-quest-btn" data-list="activeAssignments" data-index="0">Edit</button>'
                + '<button class="edit-quest-btn" data-list="activeAssignments" data-index="1">Edit</button>';
            document.body.appendChild(list);
            list.children[1].focus();
            manager.open('test');
            list.innerHTML = list.innerHTML; // the save handler re-renders the list
            manager.close('test');
            expect(document.activeElement).toBe(list.children[1]);
        });

        it('skips controls the browser does not render (display: none)', () => {
            const hiddenSection = document.createElement('div');
            hiddenSection.style.display = 'none';
            const hiddenBtn = document.createElement('button');
            hiddenSection.appendChild(hiddenBtn);
            document.getElementById('test-drawer').appendChild(hiddenSection);
            // jsdom has no layout or checkVisibility; stand in for the browser's answer.
            HTMLElement.prototype.checkVisibility = function () { return !this.closest('[style*="display: none"]'); };
            try {
                manager.open('test');
                save.focus();
                expect(press().defaultPrevented).toBe(true);
                expect(document.activeElement.id).toBe('close-test');
            } finally {
                delete HTMLElement.prototype.checkVisibility;
            }
        });

        it('keeps a popover rendered inside the drawer reachable', () => {
            manager.open('test');
            // e.g. the book selector dropdown (appendTo: 'container')
            const dropdown = document.createElement('div');
            const option = document.createElement('button');
            option.id = 'option';
            dropdown.appendChild(option);
            document.getElementById('test-drawer').appendChild(dropdown);
            save.focus();
            expect(press().defaultPrevented).toBe(false); // the browser moves on to the option
            option.focus();
            press();
            expect(document.activeElement.id).toBe('close-test');
        });

        it('includes open toasts in the cycle', () => {
            manager.open('test');
            const container = document.createElement('div');
            container.id = 'toast-container';
            const dismiss = document.createElement('button');
            dismiss.className = 'toast-close';
            container.appendChild(dismiss);
            document.body.appendChild(container);

            save.focus();
            press();
            expect(document.activeElement).toBe(dismiss);
            press();
            expect(document.activeElement.id).toBe('close-test');
            press(true);
            expect(document.activeElement).toBe(dismiss);
            press(true);
            expect(document.activeElement).toBe(save);
        });

        it('yields Tab to a modal opened over the drawer', () => {
            manager.open('test');
            const dialog = document.createElement('div');
            dialog.setAttribute('aria-modal', 'true');
            const a = document.createElement('button');
            const b = document.createElement('button');
            dialog.append(a, b);
            document.body.appendChild(dialog);
            b.focus();
            const event = press();
            expect(event.defaultPrevented).toBe(false);
            expect(document.activeElement).toBe(b);
        });

        it('ignores Tab once a capture-phase trap has handled it', () => {
            manager.open('test');
            behind.focus();
            const capture = (e) => e.preventDefault();
            document.addEventListener('keydown', capture, true);
            press();
            document.removeEventListener('keydown', capture, true);
            expect(document.activeElement).toBe(behind);
        });

        it('does not trap Tab when no drawer is open', () => {
            behind.focus();
            expect(press().defaultPrevented).toBe(false);
            expect(document.activeElement).toBe(behind);
        });

        it('stops trapping after destroy', () => {
            // destroy() also clears the active drawer, so a leftover listener would sit idle and a
            // behaviour-only check could not see it: assert the trap handler itself is removed.
            const removeSpy = jest.spyOn(document, 'removeEventListener');
            const trapHandler = manager._onTrapTab;
            try {
                manager.open('test');
                manager.destroy();
                expect(removeSpy).toHaveBeenCalledWith('keydown', trapHandler);
            } finally {
                removeSpy.mockRestore();
            }
            save.focus();
            expect(press().defaultPrevented).toBe(false);
            expect(document.activeElement).toBe(save);
        });
    });
});
