/**
 * @jest-environment jsdom
 */
import { createStepper } from '../assets/js/ui/Stepper.js';

describe('createStepper', () => {
    it('renders value and labelled buttons', () => {
        const stepper = createStepper({ value: 3, label: 'The Cozy Hearth' });
        expect(stepper.getAttribute('role')).toBe('group');
        expect(stepper.getAttribute('aria-label')).toBe('The Cozy Hearth');
        expect(stepper.querySelector('output.stepper__value').textContent).toBe('3');
        expect(stepper.querySelector('output').getAttribute('aria-live')).toBe('polite');
        const [minus, plus] = stepper.querySelectorAll('button.stepper__btn');
        expect(minus.type).toBe('button');
        expect(minus.dataset.step).toBe('-1');
        expect(minus.getAttribute('aria-label')).toBe('One fewer day: The Cozy Hearth');
        expect(plus.dataset.step).toBe('1');
        expect(plus.getAttribute('aria-label')).toBe('One more day: The Cozy Hearth');
        expect(minus.disabled).toBe(false);
        expect(plus.disabled).toBe(false);
        // Each button is described by the current count
        const outputId = stepper.querySelector('output').id;
        expect(outputId).toBeTruthy();
        expect(minus.getAttribute('aria-describedby')).toBe(outputId);
        expect(plus.getAttribute('aria-describedby')).toBe(outputId);
        expect(createStepper({ value: 1, label: 'y' }).querySelector('output').id).not.toBe(outputId);
    });

    it('disables − at min and + at max', () => {
        const atZero = createStepper({ value: 0, label: 'x' });
        expect(atZero.querySelector('[data-step="-1"]').disabled).toBe(true);
        expect(atZero.querySelector('[data-step="1"]').disabled).toBe(false);

        const atMax = createStepper({ value: 31, label: 'x' });
        expect(atMax.querySelector('[data-step="-1"]').disabled).toBe(false);
        expect(atMax.querySelector('[data-step="1"]').disabled).toBe(true);

        const custom = createStepper({ value: 5, min: 5, max: 5, label: 'x' });
        expect(custom.querySelectorAll('button:disabled')).toHaveLength(2);
    });

    it('copies dataset to both buttons', () => {
        const stepper = createStepper({ value: 1, label: 'x', dataset: { atmoKey: 'the-cozy-hearth' } });
        const buttons = stepper.querySelectorAll('button');
        expect(buttons).toHaveLength(2);
        buttons.forEach((b) => expect(b.dataset.atmoKey).toBe('the-cozy-hearth'));
    });

    it('treats a missing value as the minimum', () => {
        const stepper = createStepper({ value: undefined, label: 'x' });
        expect(stepper.querySelector('output').textContent).toBe('0');
    });
});
