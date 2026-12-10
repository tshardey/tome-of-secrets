/**
 * Stepper - a "− value +" control for small counts (atmospheric days today).
 *
 * Pure markup: it attaches no listeners. The owner delegates clicks on
 * `[data-step]` buttons, writes state and re-renders. Buttons at their bound are
 * disabled; `dataset` is copied onto both buttons so the click handler knows
 * which record to change.
 */

export const STEPPER_MIN = 0;
export const STEPPER_MAX = 31;

let nextId = 0;

function makeButton(step, text, ariaLabel, disabled, dataset) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'stepper__btn';
    button.dataset.step = String(step);
    Object.entries(dataset).forEach(([key, value]) => {
        button.dataset[key] = String(value);
    });
    button.setAttribute('aria-label', ariaLabel);
    button.textContent = text;
    button.disabled = disabled;
    return button;
}

/**
 * @param {{ value: number, min?: number, max?: number, label: string, dataset?: Object<string, string> }} options
 * @returns {HTMLElement}
 */
export function createStepper({ value, min = STEPPER_MIN, max = STEPPER_MAX, label, dataset = {} }) {
    const current = Number.isFinite(Number(value)) ? Number(value) : min;

    const group = document.createElement('div');
    group.className = 'stepper';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);

    const output = document.createElement('output');
    output.className = 'stepper__value';
    output.setAttribute('aria-live', 'polite');
    output.textContent = String(current);
    // Rows re-render on every press, so the live region is a new node each time and may not
    // be announced. The buttons are described by the count, so focusing them reads it.
    nextId += 1;
    output.id = `stepper-value-${nextId}`;

    const minus = makeButton(-1, '−', `One fewer day: ${label}`, current <= min, dataset);
    const plus = makeButton(1, '+', `One more day: ${label}`, current >= max, dataset);
    minus.setAttribute('aria-describedby', output.id);
    plus.setAttribute('aria-describedby', output.id);
    group.append(minus, output, plus);
    return group;
}
