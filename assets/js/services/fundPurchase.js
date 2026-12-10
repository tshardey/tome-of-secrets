/**
 * fundPurchase - the one way to record a real-dollar purchase from the Fund.
 *
 * Shared by the Character tab's deduct form (FundController) and the ＋ Log a purchase sheet
 * (ui/purchaseSheet.js): one amount rule (parseDollarInput), one overdraft confirmation and
 * one ledger write (stateAdapter.deductFunds). Saving stays with the caller.
 */

import { parseDollarInput } from './FundLedgerService.js';

export const INVALID_AMOUNT_MESSAGE = 'Enter an amount greater than $0.';
export const OVERDRAFT_MESSAGE = 'This will take your Fund below $0. Continue?';

/**
 * @param {Object} stateAdapter - needs getFundBalanceCents() and deductFunds()
 * @param {{ amount: string, note?: string, date?: string }} purchase - amount is the raw input
 * @param {{ confirmOverdraft?: (message: string) => boolean }} [options]
 * @returns {{ status: 'invalid'|'cancelled'|'recorded', error?: string, entry?: Object }}
 *   'invalid' and 'cancelled' write nothing.
 */
export function recordPurchase(stateAdapter, { amount, note = '', date } = {},
    { confirmOverdraft = (message) => window.confirm(message) } = {}) {
    const amountCents = parseDollarInput(amount);
    if (amountCents === null) return { status: 'invalid', error: INVALID_AMOUNT_MESSAGE };

    if (stateAdapter.getFundBalanceCents() - amountCents < 0 && !confirmOverdraft(OVERDRAFT_MESSAGE)) {
        return { status: 'cancelled' };
    }

    const entry = stateAdapter.deductFunds({ amountCents, note, date });
    // deductFunds refuses only a non-positive amount, which parseDollarInput already rejects.
    if (!entry) return { status: 'invalid', error: INVALID_AMOUNT_MESSAGE };
    return { status: 'recorded', entry };
}
