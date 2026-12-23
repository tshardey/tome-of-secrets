/**
 * @jest-environment jsdom
 */

/**
 * #182: a real Sheet (and a real confirmDialog) opened over a real DrawerManager drawer.
 * The drawer's bubble-phase trap must yield to the modal on top, and focus must unwind
 * modal → drawer control → drawer opener as each layer closes.
 *
 * No app path opens a Sheet or confirm dialog from inside a drawer yet (Sheets open from shell
 * controls; confirmDialog only from LibraryTidyController); this guards the first one that does.
 */

import { DrawerManager } from '../assets/js/ui/DrawerManager.js';
import { Sheet } from '../assets/js/ui/Sheet.js';
import { confirmDialog } from '../assets/js/ui/confirmDialog.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]';

/** What the browser would focus next on an unhandled Tab: the next tabbable in document order. */
function nativeNext(shiftKey) {
    const all = Array.from(document.querySelectorAll(FOCUSABLE)).filter((el) =>
        el.getAttribute('tabindex') !== '-1'
        && !el.closest('[hidden], [inert], [style*="display: none"]'));
    const active = document.activeElement;
    // An element not in the list (e.g. a tabindex=-1 dialog) sits at its document position.
    const after = all.filter((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const before = all.filter((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING);
    return shiftKey ? before[before.length - 1] : after[0];
}

/** Press Tab like a user: the traps run first; if none of them took it, the browser moves focus. */
function tab({ shiftKey = false } = {}) {
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    (document.activeElement || document.body).dispatchEvent(event);
    if (!event.defaultPrevented) {
        const next = nativeNext(shiftKey);
        if (next) next.focus();
        else document.activeElement.blur(); // off the end of the page, into the browser chrome
    }
}

function escape() {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

const within = (id) => document.getElementById(id).contains(document.activeElement);

function expectCycleStaysIn(id, presses = 8) {
    const seen = new Set();
    for (const shiftKey of [false, true]) {
        for (let i = 0; i < presses; i += 1) {
            tab({ shiftKey });
            expect({ press: i + 1, shiftKey, inside: within(id), at: document.activeElement.id })
                .toEqual(expect.objectContaining({ inside: true }));
            seen.add(document.activeElement);
        }
    }
    return seen;
}

const ids = (els) => new Set([...els].map((el) => el.id));

describe('a modal over a drawer (#182)', () => {
    let manager;
    let sheet;

    beforeEach(() => {
        document.body.innerHTML = `
            <button id="page-before">Page control before</button>
            <button id="drawer-opener">Edit book</button>
            <div id="book-backdrop"></div>
            <div id="book-drawer" style="display: none;">
                <h2>Edit Book</h2>
                <button id="close-book">×</button>
                <input id="book-title">
                <button id="open-tags">Tags…</button>
                <button id="book-save">Save</button>
            </div>
            <button id="page-after">Page control after</button>
            <div id="tag-sheet" class="sheet" role="dialog" aria-modal="true" aria-labelledby="tag-sheet-title" hidden>
                <div class="sheet__backdrop"></div>
                <div class="sheet__panel">
                    <h2 id="tag-sheet-title">Tags</h2>
                    <input id="tag-search">
                    <button id="tag-add">Add</button>
                    <button id="tag-done" data-sheet-close>Done</button>
                </div>
            </div>`;
        manager = new DrawerManager({
            book: { backdrop: 'book-backdrop', drawer: 'book-drawer', closeBtn: 'close-book' }
        });
        sheet = Sheet.fromId('tag-sheet');
    });

    afterEach(() => {
        if (sheet.isOpen) sheet.close(); // module-level sheet stack and scroll lock
        manager.destroy();
        document.body.innerHTML = '';
        document.body.style.overflow = '';
    });

    function openDrawerFromOpener() {
        const opener = document.getElementById('drawer-opener');
        opener.focus();
        manager.open('book');
        expect(within('book-drawer')).toBe(true);
        return opener;
    }

    it('Sheet: traps Tab inside itself, then focus unwinds to the drawer and to the drawer opener', () => {
        const drawerOpener = openDrawerFromOpener();

        const sheetOpener = document.getElementById('open-tags');
        sheetOpener.focus();
        sheet.open(sheetOpener);
        expect(document.activeElement.id).toBe('tag-search');

        expect(ids(expectCycleStaysIn('tag-sheet'))).toEqual(new Set(['tag-search', 'tag-add', 'tag-done']));

        escape();
        expect(sheet.isOpen).toBe(false);
        expect(manager.isOpen('book')).toBe(true); // Escape closed only the sheet on top
        expect(document.activeElement).toBe(sheetOpener);

        expect(ids(expectCycleStaysIn('book-drawer')))
            .toEqual(new Set(['close-book', 'book-title', 'open-tags', 'book-save']));

        escape();
        expect(manager.isOpen('book')).toBe(false);
        expect(document.activeElement).toBe(drawerOpener);
    });

    it('Sheet: its close control also hands focus back to the control inside the drawer', () => {
        openDrawerFromOpener();
        const sheetOpener = document.getElementById('open-tags');
        sheetOpener.focus();
        sheet.open(sheetOpener);

        document.getElementById('tag-done').click();
        expect(sheet.isOpen).toBe(false);
        expect(document.activeElement).toBe(sheetOpener);
        tab();
        expect(within('book-drawer')).toBe(true);
    });

    it('confirmDialog: traps Tab inside itself, Escape answers false and focus returns into the drawer', async () => {
        const drawerOpener = openDrawerFromOpener();
        const asker = document.getElementById('book-save');
        asker.focus();

        const answer = confirmDialog({ title: 'Remove tag?', body: 'It leaves this book.', confirmLabel: 'Remove' });
        await new Promise((resolve) => setTimeout(resolve, 0)); // dialogs queue behind a promise
        const dialog = document.querySelector('.tos-confirm-dialog');
        dialog.id = 'confirm';
        expect(document.activeElement).toBe(dialog);

        // Both buttons are visited; nothing in the drawer or the page is.
        expect(expectCycleStaysIn('confirm')).toEqual(new Set(dialog.querySelectorAll('button')));

        escape();
        await expect(answer).resolves.toBe(false);
        expect(manager.isOpen('book')).toBe(true);
        expect(document.activeElement).toBe(asker);
        expect(expectCycleStaysIn('book-drawer').size).toBe(4);

        escape();
        expect(document.activeElement).toBe(drawerOpener);
    });
});
