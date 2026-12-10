import { recordPurchase, INVALID_AMOUNT_MESSAGE, OVERDRAFT_MESSAGE } from '../assets/js/services/fundPurchase.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { todayIsoDate } from '../assets/js/services/FundLedgerService.js';

describe('recordPurchase', () => {
    let adapter;
    let confirmOverdraft;

    beforeEach(() => {
        adapter = new StateAdapter(createEmptyCharacterState());
        confirmOverdraft = jest.fn(() => true);
    });

    const unchanged = (cents) => {
        expect(adapter.getFundBalanceCents()).toBe(cents);
        expect(adapter.getFundLedger()).toEqual([]);
    };

    it.each(['', 'abc', '0', '-5', undefined])('rejects %p and writes nothing', (amount) => {
        adapter.addFunds(5);
        const events = jest.fn();
        adapter.on('fundChanged', events);
        expect(recordPurchase(adapter, { amount }, { confirmOverdraft }))
            .toEqual({ status: 'invalid', error: INVALID_AMOUNT_MESSAGE });
        unchanged(500);
        expect(events).not.toHaveBeenCalled();
        expect(confirmOverdraft).not.toHaveBeenCalled();
    });

    it('records "$12.50" with the note trimmed and the given date', () => {
        adapter.addFunds(20);
        const result = recordPurchase(adapter, { amount: '$12.50', note: '  Legendarium ', date: '2026-12-03' },
            { confirmOverdraft });
        expect(result.status).toBe('recorded');
        expect(result.entry).toEqual(expect.objectContaining({ amountCents: 1250, note: 'Legendarium', date: '2026-12-03' }));
        expect(adapter.getFundLedger()).toEqual([result.entry]);
        expect(adapter.getFundBalanceCents()).toBe(750);
        expect(confirmOverdraft).not.toHaveBeenCalled();
    });

    it('accepts "12.5" as parseDollarInput does, and defaults the date to today', () => {
        adapter.addFunds(20);
        const { entry } = recordPurchase(adapter, { amount: '12.5' }, { confirmOverdraft });
        expect(entry).toEqual(expect.objectContaining({ amountCents: 1250, note: '', date: todayIsoDate() }));
    });

    it('an overdraft the player declines is cancelled with zero writes', () => {
        adapter.addFunds(5);
        confirmOverdraft.mockReturnValue(false);
        expect(recordPurchase(adapter, { amount: '10', note: 'x' }, { confirmOverdraft })).toEqual({ status: 'cancelled' });
        expect(confirmOverdraft).toHaveBeenCalledTimes(1);
        expect(confirmOverdraft).toHaveBeenCalledWith(OVERDRAFT_MESSAGE);
        unchanged(500);
    });

    it('a confirmed overdraft records and the balance goes negative', () => {
        adapter.addFunds(5);
        const result = recordPurchase(adapter, { amount: '10' }, { confirmOverdraft });
        expect(result.status).toBe('recorded');
        expect(confirmOverdraft).toHaveBeenCalledTimes(1);
        expect(adapter.getFundBalanceCents()).toBe(-500);
        expect(adapter.getFundLedger()).toHaveLength(1);
    });

    it('a balance exactly equal to the amount records without asking', () => {
        adapter.addFunds(10);
        expect(recordPurchase(adapter, { amount: '10' }, { confirmOverdraft }).status).toBe('recorded');
        expect(confirmOverdraft).not.toHaveBeenCalled();
        expect(adapter.getFundBalanceCents()).toBe(0);
    });

    it('asks window.confirm by default', () => {
        const spy = jest.spyOn(window, 'confirm').mockReturnValue(false);
        try {
            expect(recordPurchase(adapter, { amount: '1' }).status).toBe('cancelled');
            expect(spy).toHaveBeenCalledWith(OVERDRAFT_MESSAGE);
            unchanged(0);
        } finally {
            spy.mockRestore();
        }
    });
});
