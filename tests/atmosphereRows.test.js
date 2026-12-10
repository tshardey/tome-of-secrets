/**
 * @jest-environment jsdom
 */
import { renderAtmosphereRows } from '../assets/js/ui/atmosphereRows.js';

const buff = (overrides = {}) => ({
    key: 'the-cozy-hearth',
    name: 'The Cozy Hearth',
    dailyValue: 1,
    daysUsed: 2,
    isActive: true,
    total: 2,
    isHighlighted: false,
    isGroveBuff: false,
    isAssociated: false,
    isDisabled: false,
    isCounted: true,
    ...overrides
});

const modifier = {
    key: 'Tome-Bound Cat',
    name: 'Tome-Bound Cat',
    dailyValue: '+$1/day',
    daysUsed: 0,
    isActive: true,
    total: '+$1 per paying day',
    isDisabled: true,
    isModifierItem: true,
    modifierBonusPerDay: 1
};

describe('renderAtmosphereRows', () => {
    let container;
    beforeEach(() => {
        document.body.innerHTML = '<div id="rows"></div>';
        container = document.getElementById('rows');
    });

    it('one row per buff with stepper, total and Active toggle', () => {
        renderAtmosphereRows(container, [
            buff(),
            buff({ key: 'the-candlight-study', name: 'The Candlight Study', dailyValue: 2, isAssociated: true, isHighlighted: true, daysUsed: 3, total: 6 })
        ]);
        const rows = container.querySelectorAll('.atmo-row');
        expect(rows).toHaveLength(2);
        const candle = rows[1];
        expect(candle.querySelector('.atmo-row__name').textContent).toBe('The Candlight Study');
        expect(candle.querySelector('.atmo-row__value').textContent).toBe('$2/day');
        expect(candle.querySelector('.atmo-row__badge').textContent).toBe('Sanctum');
        expect(candle.classList.contains('atmo-row--highlight')).toBe(true);
        expect(candle.querySelector('.stepper__value').textContent).toBe('3');
        expect(candle.querySelectorAll('[data-atmo-key="the-candlight-study"][data-step]')).toHaveLength(2);
        expect(candle.querySelector('.atmo-row__total').textContent).toBe('$6');
        const toggle = candle.querySelector('.atmo-row__toggle');
        expect(toggle.dataset.atmoToggle).toBe('the-candlight-study');
        expect(toggle.getAttribute('aria-pressed')).toBe('true');
        expect(toggle.type).toBe('button');
    });

    it('a forced or trackable row has a disabled toggle', () => {
        renderAtmosphereRows(container, [
            buff({ isGroveBuff: true, isDisabled: true }),
            buff({ key: 'Garden Gnome', name: 'Garden Gnome', isTrackableItem: true, isDisabled: true })
        ]);
        const toggles = container.querySelectorAll('.atmo-row__toggle');
        expect(toggles[0].disabled).toBe(true);
        expect(toggles[0].title).toMatch(/Grove Tender/);
        expect(toggles[1].disabled).toBe(true);
        expect(container.querySelectorAll('.atmo-row')[0].textContent).toContain('★');
    });

    it('modifier rows have no stepper', () => {
        renderAtmosphereRows(container, [buff(), modifier]);
        expect(container.querySelectorAll('.atmo-row')).toHaveLength(1);
        const note = container.querySelector('.atmo-note');
        expect(note.textContent).toBe('Tome-Bound Cat · +$1 per paying day');
        expect(note.querySelector('.stepper')).toBeNull();
    });

    it('marks an inactive row with uncounted days', () => {
        renderAtmosphereRows(container, [buff({ isActive: false, isCounted: false, total: 0, daysUsed: 4 })]);
        const row = container.querySelector('.atmo-row');
        expect(row.classList.contains('atmo-row--inactive')).toBe(true);
        expect(row.querySelector('.atmo-row__toggle').getAttribute('aria-pressed')).toBe('false');
        expect(row.querySelector('.atmo-row__total').title).toMatch(/Not counted/);
    });

    it('foldInactive puts inactive rows in a closed details with a count', () => {
        renderAtmosphereRows(container, [
            buff(),
            buff({ key: 'a', name: 'A', isActive: false, total: 0 }),
            buff({ key: 'b', name: 'B', isActive: false, total: 0 }),
            buff({ key: 'Garden Gnome', name: 'Garden Gnome', isTrackableItem: true, isActive: true, isDisabled: true })
        ], { foldInactive: true });
        const details = container.querySelector('details.atmo-rows__inactive');
        expect(details).not.toBeNull();
        expect(details.open).toBe(false);
        expect(details.querySelector('summary').textContent).toBe('Not active this month (2)');
        expect(details.querySelectorAll('.atmo-row')).toHaveLength(2);
        // Active and trackable rows stay outside the fold
        expect(container.querySelectorAll(':scope > .atmo-row')).toHaveLength(2);
    });

    it('without foldInactive, inactive rows stay in order and there is no fold', () => {
        renderAtmosphereRows(container, [buff({ isActive: false }), buff({ key: 'b', name: 'B' })]);
        expect(container.querySelector('details')).toBeNull();
        expect(container.querySelectorAll('.atmo-row')).toHaveLength(2);
    });

    it('details stays open across re-render', () => {
        const rows = [buff(), buff({ key: 'a', name: 'A', isActive: false })];
        renderAtmosphereRows(container, rows, { foldInactive: true });
        container.querySelector('details').open = true;
        renderAtmosphereRows(container, rows, { foldInactive: true });
        expect(container.querySelector('details').open).toBe(true);
    });

    it('focus returns to the pressed + after re-render', () => {
        renderAtmosphereRows(container, [buff({ daysUsed: 2 })]);
        container.querySelector('[data-atmo-key="the-cozy-hearth"][data-step="1"]').focus();
        renderAtmosphereRows(container, [buff({ daysUsed: 3 })]);
        const active = document.activeElement;
        expect(active.dataset.atmoKey).toBe('the-cozy-hearth');
        expect(active.dataset.step).toBe('1');
        expect(container.contains(active)).toBe(true);
    });

    it('focus moves to − when + becomes disabled at 31', () => {
        renderAtmosphereRows(container, [buff({ daysUsed: 30 })]);
        container.querySelector('[data-step="1"]').focus();
        renderAtmosphereRows(container, [buff({ daysUsed: 31 })]);
        expect(document.activeElement.dataset.step).toBe('-1');
        expect(document.activeElement).not.toBe(document.body);
    });

    it('focus moves to + when − becomes disabled at 0', () => {
        renderAtmosphereRows(container, [buff({ daysUsed: 1 })]);
        container.querySelector('[data-step="-1"]').focus();
        renderAtmosphereRows(container, [buff({ daysUsed: 0 })]);
        expect(document.activeElement.dataset.step).toBe('1');
    });

    it('focus follows the Active toggle when its row moves out of the fold', () => {
        renderAtmosphereRows(container, [buff({ isActive: false })], { foldInactive: true });
        container.querySelector('details').open = true;
        container.querySelector('[data-atmo-toggle="the-cozy-hearth"]').focus();
        renderAtmosphereRows(container, [buff({ isActive: true })], { foldInactive: true });
        expect(document.activeElement.dataset.atmoToggle).toBe('the-cozy-hearth');
    });

    it('a toggle that moves into a closed fold hands focus to the summary', () => {
        renderAtmosphereRows(container, [buff(), buff({ key: 'b', name: 'B', isActive: false })], { foldInactive: true });
        container.querySelector('[data-atmo-toggle="the-cozy-hearth"]').focus();
        renderAtmosphereRows(container, [buff({ isActive: false }), buff({ key: 'b', name: 'B', isActive: false })], { foldInactive: true });
        expect(document.activeElement.tagName).toBe('SUMMARY');
    });

    it('does not steal focus when nothing inside had it', () => {
        document.body.insertAdjacentHTML('beforeend', '<button id="elsewhere">x</button>');
        document.getElementById('elsewhere').focus();
        renderAtmosphereRows(container, [buff()]);
        expect(document.activeElement.id).toBe('elsewhere');
    });

    it('renders names as text, not HTML', () => {
        renderAtmosphereRows(container, [buff({ name: '<img src=x onerror=alert(1)>' })]);
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('.atmo-row__name').textContent).toBe('<img src=x onerror=alert(1)>');
    });
});
