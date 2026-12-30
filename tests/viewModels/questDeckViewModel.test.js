/**
 * @jest-environment jsdom
 *
 * Tests for the Extra Credit deck view models in questDeckViewModel.js
 */

jest.mock('../../assets/js/utils/questCardImage.js', () => ({
    getExtraCreditCardImage: jest.fn(() => '/img/extra-credit.png'),
    getExtraCreditCardbackImage: jest.fn(() => '/img/extra-credit-back.png')
}));

import {
    createExtraCreditViewModel,
    createExtraCreditDeckViewModel
} from '../../assets/js/viewModels/questDeckViewModel.js';

describe('questDeckViewModel - Extra Credit', () => {
    describe('createExtraCreditViewModel', () => {
        test('returns object with cardImage', () => {
            const vm = createExtraCreditViewModel();
            expect(vm).toEqual({ cardImage: '/img/extra-credit.png' });
        });
    });

    describe('createExtraCreditDeckViewModel', () => {
        test('returns deck and drawnCards with empty drawn list', () => {
            const vm = createExtraCreditDeckViewModel([]);
            expect(vm.deck).toBeDefined();
            expect(vm.deck.available).toBe(true);
            expect(vm.deck.availableCount).toBe(1);
            expect(vm.deck.cardbackImage).toBe('/img/extra-credit-back.png');
            expect(vm.drawnCards).toEqual([]);
        });

        test('maps drawn cards to objects with cardImage', () => {
            const drawn = [
                { cardImage: '/img/extra-credit.png' },
                { cardImage: '/custom.png' }
            ];
            const vm = createExtraCreditDeckViewModel(drawn);
            expect(vm.drawnCards).toHaveLength(2);
            expect(vm.drawnCards[0].cardImage).toBe('/img/extra-credit.png');
            expect(vm.drawnCards[1].cardImage).toBe('/custom.png');
        });

        test('handles non-array drawnCards by treating as empty', () => {
            const vm = createExtraCreditDeckViewModel(null);
            expect(vm.drawnCards).toEqual([]);
        });
    });
});
