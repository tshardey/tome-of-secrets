/**
 * Log a purchase (＋ sheet, layout overhaul stage 4): store, amount and date, written as a Fund
 * deduction through recordPurchase, the routine the Character tab's Fund form uses. So the
 * amount rule, the overdraft confirmation and the ledger write are the same in both places.
 * The store goes in the ledger entry's note.
 *
 * Markup: #purchase-sheet in _includes/shell/sheets.html. Nothing is written until Log purchase
 * succeeds; Cancel, Escape, the backdrop and a section change close without writing.
 */

import { Sheet } from './Sheet.js';
import { toast } from './toast.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import { formatCents, todayIsoDate } from '../services/FundLedgerService.js';
import { recordPurchase } from '../services/fundPurchase.js';

/** shellNav.js's LOG_PURCHASE_EVENT, repeated so the shell doesn't import this module (or vice versa). */
const LOG_PURCHASE_EVENT = 'tos:logPurchase';

let requestListener = null;
let tabListener = null;
let unsubscribeFund = null;

/**
 * @param {{ stateAdapter: Object, saveState: (form?: HTMLFormElement) => unknown, form?: HTMLFormElement|null }} deps
 * @returns {{ open: (trigger?: HTMLElement) => void, close: () => void, sheet: Sheet }|null}
 */
export function createPurchaseSheet({ stateAdapter, saveState, form = null }) {
    const root = document.getElementById('purchase-sheet');
    if (!root) return null;

    const balanceEl = root.querySelector('[data-purchase-balance]');
    const storeInput = root.querySelector('#purchase-store');
    const amountInput = root.querySelector('#purchase-amount');
    const dateInput = root.querySelector('#purchase-date');
    const errorEl = root.querySelector('#purchase-error');
    const submitBtn = root.querySelector('[data-purchase-submit]');

    const sheet = new Sheet(root);

    function showError(message) {
        if (!errorEl) return;
        errorEl.textContent = message;
        errorEl.hidden = !message;
        if (message) amountInput?.setAttribute('aria-invalid', 'true');
        else amountInput?.removeAttribute('aria-invalid');
    }

    function renderBalance() {
        if (!balanceEl) return;
        const cents = stateAdapter.getFundBalanceCents();
        balanceEl.textContent = formatCents(cents);
        balanceEl.classList.toggle('currency-negative', cents < 0);
    }

    /** Typed values aren't lost to a stray backdrop tap. */
    function updateDismiss() {
        sheet.dismissOnBackdrop = !(storeInput?.value.trim() || amountInput?.value.trim());
    }

    function open(trigger) {
        if (sheet.isOpen) return;
        if (storeInput) storeInput.value = '';
        if (amountInput) amountInput.value = '';
        if (dateInput) dateInput.value = todayIsoDate();
        showError('');
        renderBalance();
        updateDismiss();
        sheet.open(trigger);
        // Sheet focuses the first control (the header's ×); start on Store instead.
        storeInput?.focus();
    }

    function submit() {
        if (!sheet.isOpen) return;
        const store = storeInput?.value.trim() || '';
        const result = recordPurchase(stateAdapter, {
            amount: amountInput?.value,
            note: store,
            date: dateInput?.value
        });
        if (result.status === 'invalid') {
            showError(result.error);
            amountInput?.focus();
            return;
        }
        // Cancelled overdraft: nothing written; the sheet stays open with what was typed.
        if (result.status !== 'recorded') return;

        showError('');
        if (typeof saveState === 'function') void saveState(form);
        sheet.close();
        const amount = formatCents(result.entry.amountCents);
        toast.success(store ? `Logged ${amount} at ${store}` : `Logged ${amount}`);
    }

    root.addEventListener('input', updateDismiss);
    submitBtn?.addEventListener('click', submit);
    [storeInput, amountInput, dateInput].forEach((input) => {
        input?.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            submit();
        });
    });

    if (unsubscribeFund) unsubscribeFund();
    unsubscribeFund = typeof stateAdapter.on === 'function'
        ? stateAdapter.on(STATE_EVENTS.FUND_CHANGED, renderBalance)
        : null;

    // ＋ → Log a purchase (shellNav.js) asks through a window event.
    if (requestListener) window.removeEventListener(LOG_PURCHASE_EVENT, requestListener);
    requestListener = (event) => {
        if (event.detail) event.detail.handled = true;
        open(event.detail?.trigger || undefined);
    };
    window.addEventListener(LOG_PURCHASE_EVENT, requestListener);

    // Back/Forward to another section closes the sheet without writing.
    if (tabListener) window.removeEventListener('tos:tabChanged', tabListener);
    tabListener = () => { if (sheet.isOpen) sheet.close(); };
    window.addEventListener('tos:tabChanged', tabListener);

    return { open, close: () => sheet.close(), sheet };
}

/** Test hook: drop the window listeners and the Fund subscription (fixtures replace the DOM). */
export function resetPurchaseSheetForTests() {
    if (requestListener) window.removeEventListener(LOG_PURCHASE_EVENT, requestListener);
    if (tabListener) window.removeEventListener('tos:tabChanged', tabListener);
    if (unsubscribeFund) unsubscribeFund();
    requestListener = null;
    tabListener = null;
    unsubscribeFund = null;
}
