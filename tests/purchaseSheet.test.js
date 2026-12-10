/**
 * @jest-environment jsdom
 */
import { createPurchaseSheet, resetPurchaseSheetForTests } from '../assets/js/ui/purchaseSheet.js';
import { LOG_PURCHASE_EVENT } from '../assets/js/ui/shellNav.js';
import { INVALID_AMOUNT_MESSAGE } from '../assets/js/services/fundPurchase.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { todayIsoDate } from '../assets/js/services/FundLedgerService.js';
import { toast } from '../assets/js/ui/toast.js';

const $ = (selector) => document.querySelector(selector);
const sheetEl = () => document.getElementById('purchase-sheet');
const store = () => $('#purchase-store');
const amount = () => $('#purchase-amount');
const dateField = () => $('#purchase-date');
const errorEl = () => $('#purchase-error');

function type(input, value) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

function key(el, name) {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event;
}

describe('Log a purchase sheet', () => {
    let adapter;
    let saveState;
    let instance;
    let trigger;
    let successToast;
    let confirmSpy;

    beforeEach(() => {
        document.body.innerHTML = '<button type="button" id="opener">＋</button>';
        loadShellSheet('purchase-sheet');
        trigger = document.getElementById('opener');
        adapter = new StateAdapter(createEmptyCharacterState());
        adapter.addFunds(42);
        saveState = jest.fn();
        instance = createPurchaseSheet({ stateAdapter: adapter, saveState });
        successToast = jest.spyOn(toast, 'success').mockImplementation(() => () => {});
        confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    });

    afterEach(() => {
        instance?.close();
        resetPurchaseSheetForTests();
        successToast.mockRestore();
        confirmSpy.mockRestore();
    });

    const ledger = () => adapter.getFundLedger();

    function openSheet() {
        trigger.focus();
        instance.open(trigger);
    }

    it('opens with the balance, empty fields, today’s date and focus on Store', () => {
        store().value = 'stale';
        amount().value = '9';
        dateField().value = '2020-01-01';
        openSheet();
        expect(sheetEl().hidden).toBe(false);
        expect($('[data-purchase-balance]').textContent).toBe('$42');
        expect(store().value).toBe('');
        expect(amount().value).toBe('');
        expect(dateField().value).toBe(todayIsoDate());
        expect(document.activeElement).toBe(store());
        expect(errorEl().hidden).toBe(true);
    });

    it('logs a purchase: one ledger entry, one save, closes, toasts, returns focus', () => {
        openSheet();
        type(store(), 'Legendarium');
        type(amount(), '18.99');
        $('[data-purchase-submit]').click();

        expect(ledger()).toEqual([
            expect.objectContaining({ amountCents: 1899, note: 'Legendarium', date: todayIsoDate() })
        ]);
        expect(adapter.getFundBalanceCents()).toBe(4200 - 1899);
        expect(saveState).toHaveBeenCalledTimes(1);
        expect(sheetEl().hidden).toBe(true);
        expect(successToast).toHaveBeenCalledWith('Logged $18.99 at Legendarium');
        expect(document.activeElement).toBe(trigger);
        expect(confirmSpy).not.toHaveBeenCalled();
    });

    it('keeps the chosen date', () => {
        openSheet();
        type(amount(), '5');
        dateField().value = '2026-12-01';
        $('[data-purchase-submit]').click();
        expect(ledger()[0].date).toBe('2026-12-01');
    });

    it.each(['', 'abc', '0', '-5'])('an invalid amount %p shows the Fund form error and writes nothing', (raw) => {
        openSheet();
        type(store(), 'Legendarium');
        type(amount(), raw);
        $('[data-purchase-submit]').click();
        expect(errorEl().hidden).toBe(false);
        expect(errorEl().textContent).toBe(INVALID_AMOUNT_MESSAGE);
        expect(amount().getAttribute('aria-invalid')).toBe('true');
        expect(sheetEl().hidden).toBe(false);
        expect(document.activeElement).toBe(amount());
        expect(ledger()).toEqual([]);
        expect(adapter.getFundBalanceCents()).toBe(4200);
        expect(saveState).not.toHaveBeenCalled();
    });

    it('a declined overdraft keeps the sheet open with what was typed', () => {
        confirmSpy.mockReturnValue(false);
        openSheet();
        type(store(), 'Legendarium');
        type(amount(), '50');
        $('[data-purchase-submit]').click();
        expect(confirmSpy).toHaveBeenCalledTimes(1);
        expect(sheetEl().hidden).toBe(false);
        expect(store().value).toBe('Legendarium');
        expect(amount().value).toBe('50');
        expect(ledger()).toEqual([]);
        expect(adapter.getFundBalanceCents()).toBe(4200);
        expect(saveState).not.toHaveBeenCalled();
        expect(successToast).not.toHaveBeenCalled();

        confirmSpy.mockReturnValue(true);
        $('[data-purchase-submit]').click();
        expect(adapter.getFundBalanceCents()).toBe(-800);
        expect(ledger()).toHaveLength(1);
        expect(saveState).toHaveBeenCalledTimes(1);
    });

    it('the backdrop does not dismiss while Store or Amount has text', () => {
        openSheet();
        expect(instance.sheet.dismissOnBackdrop).toBe(true);
        type(store(), 'L');
        expect(instance.sheet.dismissOnBackdrop).toBe(false);
        $('#purchase-sheet .sheet__backdrop').click();
        expect(sheetEl().hidden).toBe(false);
        type(store(), '');
        type(amount(), '3');
        expect(instance.sheet.dismissOnBackdrop).toBe(false);
        type(amount(), '  ');
        expect(instance.sheet.dismissOnBackdrop).toBe(true);
        $('#purchase-sheet .sheet__backdrop').click();
        expect(sheetEl().hidden).toBe(true);
        expect(ledger()).toEqual([]);
    });

    it('Cancel and Escape write nothing', () => {
        openSheet();
        type(amount(), '10');
        $('#purchase-sheet .sheet__footer [data-sheet-close]').click();
        expect(sheetEl().hidden).toBe(true);
        expect(document.activeElement).toBe(trigger);

        openSheet();
        type(amount(), '10');
        key(amount(), 'Escape');
        expect(sheetEl().hidden).toBe(true);
        expect(ledger()).toEqual([]);
        expect(saveState).not.toHaveBeenCalled();
    });

    it('a section change (Back/Forward) closes it without writing', () => {
        openSheet();
        type(amount(), '10');
        window.dispatchEvent(new CustomEvent('tos:tabChanged', { detail: { tabId: 'quests' } }));
        expect(sheetEl().hidden).toBe(true);
        expect(ledger()).toEqual([]);
    });

    it('Enter in a field submits and is kept from the page form', () => {
        const form = document.createElement('form');
        const onSubmit = jest.fn((e) => e.preventDefault());
        form.addEventListener('submit', onSubmit);
        document.body.appendChild(form);
        openSheet();
        type(amount(), '2');
        const event = key(amount(), 'Enter');
        expect(event.defaultPrevented).toBe(true);
        expect(ledger()).toHaveLength(1);
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('the balance follows FUND_CHANGED and turns negative-styled below $0', () => {
        openSheet();
        adapter.setFundBalanceCents(-250);
        const balance = $('[data-purchase-balance]');
        expect(balance.textContent).toBe('-$2.50');
        expect(balance.classList.contains('currency-negative')).toBe(true);
        adapter.setFundBalanceCents(100);
        expect(balance.classList.contains('currency-negative')).toBe(false);
    });

    it('renders a store with markup as text in the ledger and toast', () => {
        openSheet();
        type(store(), '<img src=x onerror=alert(1)>');
        type(amount(), '1');
        $('[data-purchase-submit]').click();
        expect(ledger()[0].note).toBe('<img src=x onerror=alert(1)>');
        expect(document.querySelector('img')).toBeNull();
    });

    it('answers the ＋ request event and marks it handled', () => {
        const request = new CustomEvent(LOG_PURCHASE_EVENT, { detail: { trigger, handled: false } });
        window.dispatchEvent(request);
        expect(request.detail.handled).toBe(true);
        expect(sheetEl().hidden).toBe(false);
    });

    it('a second createPurchaseSheet leaves one request listener and one write', () => {
        instance = createPurchaseSheet({ stateAdapter: adapter, saveState });
        const request = new CustomEvent(LOG_PURCHASE_EVENT, { detail: { trigger, handled: false } });
        window.dispatchEvent(request);
        type(amount(), '3');
        $('[data-purchase-submit]').click();
        expect(ledger()).toHaveLength(1);
        expect(saveState).toHaveBeenCalledTimes(1);
        expect(sheetEl().hidden).toBe(true);
    });

    it('a fixed amount clears the error and aria-invalid on the next open', () => {
        openSheet();
        $('[data-purchase-submit]').click();
        expect(amount().getAttribute('aria-invalid')).toBe('true');
        instance.close();
        openSheet();
        expect(errorEl().hidden).toBe(true);
        expect(amount().hasAttribute('aria-invalid')).toBe(false);
    });
});
