/**
 * @jest-environment jsdom
 */

import { Sheet, lockScroll, unlockScroll } from '../assets/js/ui/Sheet.js';

function sheetMarkup(id) {
    return `
        <div id="${id}" class="sheet" role="dialog" aria-modal="true" aria-labelledby="${id}-t" hidden>
            <div class="sheet__backdrop"></div>
            <div class="sheet__panel">
                <h2 id="${id}-t">T</h2>
                <button id="${id}-a">A</button>
                <button id="${id}-b" data-sheet-close>Close</button>
            </div>
        </div>`;
}

function press(key, { shiftKey = false } = {}) {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(event);
    return event;
}

describe('Sheet', () => {
    let sheets;

    beforeEach(() => {
        document.body.innerHTML = `<button id="trigger">Open</button>${sheetMarkup('s')}${sheetMarkup('s2')}`;
        document.body.style.overflow = '';
        sheets = [];
    });

    afterEach(() => {
        // Close anything a test left open so the module-level stack and lock reset.
        sheets.reverse().forEach((sheet) => { if (sheet.isOpen) sheet.close(); });
    });

    function make(id, options) {
        const sheet = Sheet.fromId(id, options);
        sheets.push(sheet);
        return sheet;
    }

    test('opens and closes', () => {
        const sheet = make('s');
        const root = document.getElementById('s');
        sheet.open();
        expect(root.hidden).toBe(false);
        expect(sheet.isOpen).toBe(true);
        sheet.close();
        expect(root.hidden).toBe(true);
        expect(sheet.isOpen).toBe(false);
    });

    test('fromId returns null for a missing element', () => {
        expect(Sheet.fromId('nope')).toBeNull();
    });

    test('moves focus in and returns it', () => {
        const sheet = make('s');
        const trigger = document.getElementById('trigger');
        trigger.focus();
        sheet.open(trigger);
        expect(document.activeElement.id).toBe('s-a');
        sheet.close();
        expect(document.activeElement).toBe(trigger);
    });

    test('Escape closes and onClose is called once', () => {
        const onClose = jest.fn();
        const sheet = make('s', { onClose });
        sheet.open(document.getElementById('trigger'));
        press('Escape');
        expect(sheet.isOpen).toBe(false);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('only the topmost sheet handles Escape', () => {
        const a = make('s');
        const b = make('s2');
        a.open(document.getElementById('trigger'));
        b.open(document.getElementById('s-a'));
        press('Escape');
        expect(b.isOpen).toBe(false);
        expect(a.isOpen).toBe(true);
        expect(document.activeElement.id).toBe('s-a');
    });

    test('traps Tab', () => {
        const sheet = make('s');
        sheet.open(document.getElementById('trigger'));
        document.getElementById('s-b').focus();
        const forward = press('Tab');
        expect(forward.defaultPrevented).toBe(true);
        expect(document.activeElement.id).toBe('s-a');
        const back = press('Tab', { shiftKey: true });
        expect(back.defaultPrevented).toBe(true);
        expect(document.activeElement.id).toBe('s-b');
    });

    test('dismissOnBackdrop is read at click time (a live property)', () => {
        const sheet = make('s');
        sheet.open();
        sheet.dismissOnBackdrop = false;
        document.querySelector('#s .sheet__backdrop').click();
        expect(sheet.isOpen).toBe(true);
        sheet.dismissOnBackdrop = true;
        document.querySelector('#s .sheet__backdrop').click();
        expect(sheet.isOpen).toBe(false);
    });

    test('backdrop click closes unless dismissOnBackdrop is false', () => {
        const dismissable = make('s');
        const sticky = make('s2', { dismissOnBackdrop: false });
        sticky.open();
        document.querySelector('#s2 .sheet__backdrop').click();
        expect(sticky.isOpen).toBe(true);
        sticky.close();

        dismissable.open();
        document.querySelector('#s .sheet__backdrop').click();
        expect(dismissable.isOpen).toBe(false);
    });

    test('[data-sheet-close] closes', () => {
        const sheet = make('s');
        sheet.open();
        document.getElementById('s-b').click();
        expect(sheet.isOpen).toBe(false);
    });

    test('opening twice is a no-op and keeps the original trigger', () => {
        const sheet = make('s');
        const trigger = document.getElementById('trigger');
        sheet.open(trigger);
        sheet.open(document.getElementById('s-a'));
        sheet.close();
        expect(document.activeElement).toBe(trigger);
        expect(document.body.style.overflow).toBe('');
    });

    test('Escape on a sheet over a drawer leaves the drawer open', () => {
        const { DrawerManager } = require('../assets/js/ui/DrawerManager.js');
        document.body.insertAdjacentHTML('beforeend', '<div id="bd"></div><div id="dr"><button id="in-drawer">x</button></div>');
        const drawers = new DrawerManager({ d: { backdrop: 'bd', drawer: 'dr' } });
        drawers.open('d');
        const sheet = make('s');
        sheet.open(document.getElementById('in-drawer'));
        press('Escape');
        expect(sheet.isOpen).toBe(false);
        expect(drawers.isOpen('d')).toBe(true);
        press('Escape');
        expect(drawers.isOpen('d')).toBe(false);
        drawers.destroy();
    });

    test('skips tabindex=-1 and hidden controls when trapping Tab', () => {
        const panel = document.querySelector('#s .sheet__panel');
        panel.insertAdjacentHTML('beforeend', '<button id="s-skip" tabindex="-1">skip</button><div hidden><button>gone</button></div>');
        const sheet = make('s');
        sheet.open();
        document.getElementById('s-b').focus();
        press('Tab');
        expect(document.activeElement.id).toBe('s-a');
        press('Tab', { shiftKey: true });
        expect(document.activeElement.id).toBe('s-b');
    });

    test('close when not open is a no-op', () => {
        const onClose = jest.fn();
        const sheet = make('s', { onClose });
        sheet.close();
        expect(onClose).not.toHaveBeenCalled();
        expect(document.body.style.overflow).toBe('');
    });

    test('a trigger removed before close does not throw', () => {
        const sheet = make('s');
        const trigger = document.getElementById('trigger');
        sheet.open(trigger);
        trigger.remove();
        expect(() => sheet.close()).not.toThrow();
    });

    test('nested scroll lock', () => {
        const a = make('s');
        const b = make('s2');
        a.open();
        b.open();
        expect(document.body.style.overflow).toBe('hidden');
        b.close();
        expect(document.body.style.overflow).toBe('hidden');
        a.close();
        expect(document.body.style.overflow).toBe('');
    });

    test('lockScroll / unlockScroll are counter-based and never go negative', () => {
        lockScroll();
        lockScroll();
        unlockScroll();
        expect(document.body.style.overflow).toBe('hidden');
        unlockScroll();
        expect(document.body.style.overflow).toBe('');
        unlockScroll();
        lockScroll();
        expect(document.body.style.overflow).toBe('hidden');
        unlockScroll();
        expect(document.body.style.overflow).toBe('');
    });
});
