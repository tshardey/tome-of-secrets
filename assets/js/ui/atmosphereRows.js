/**
 * atmosphereRows - the one renderer for atmospheric buff rows, used by both the
 * Environment section and the Today page.
 *
 * Input is the output of createAtmosphericBuffViewModel (via ui.buildAtmosphereRows).
 * Each buff or trackable item gets a card row with a day Stepper, its month total and
 * an Active toggle; modifier rows (Tome-Bound Cat, Focused Atmosphere) render as a note.
 * No listeners here: BuffController delegates clicks on `[data-atmo-key][data-step]`
 * and `[data-atmo-toggle]` and is the only writer of atmospheric state.
 */

import { createStepper } from './Stepper.js';

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
}

function formatDailyValue(row) {
    return typeof row.dailyValue === 'number' ? `$${row.dailyValue}/day` : String(row.dailyValue ?? '');
}

function toggleTitle(row) {
    if (!row.isDisabled) return '';
    if (row.isTrackableItem) return 'Active while equipped or displayed';
    if (row.isGroveBuff) return 'Always active (Grove Tender)';
    return '';
}

function buildRow(row) {
    const key = row.key || row.name;
    const item = el('div', 'atmo-row');
    item.dataset.atmoRow = key;
    if (row.isHighlighted) item.classList.add('atmo-row--highlight');
    if (row.isTrackableItem) item.classList.add('atmo-row--item');
    if (!row.isActive && !row.isTrackableItem) item.classList.add('atmo-row--inactive');

    const info = el('div', 'atmo-row__info');
    const title = el('div', 'atmo-row__title');
    title.appendChild(el('span', 'atmo-row__name', row.name));
    if (row.isGroveBuff) {
        const star = el('span', 'atmo-row__star', '★');
        star.title = 'Always active (Grove Tender)';
        star.setAttribute('role', 'img');
        star.setAttribute('aria-label', 'Always active');
        title.appendChild(star);
    }
    info.appendChild(title);

    const meta = el('div', 'atmo-row__meta');
    meta.appendChild(el('span', 'atmo-row__value', formatDailyValue(row)));
    if (row.isAssociated) meta.appendChild(el('span', 'atmo-row__badge', 'Sanctum'));
    if (row.isTrackableItem) {
        const badge = el('span', 'atmo-row__badge', 'From item');
        if (row.bonus) badge.title = row.bonus;
        meta.appendChild(badge);
    }
    info.appendChild(meta);
    item.appendChild(info);

    const controls = el('div', 'atmo-row__controls');
    controls.appendChild(createStepper({
        value: row.daysUsed,
        label: row.name,
        dataset: { atmoKey: key }
    }));

    const total = el('span', 'atmo-row__total', `$${row.total}`);
    total.dataset.total = String(row.total);
    if (!row.isCounted && row.daysUsed > 0) {
        total.title = 'Not counted: turn on Active to include these days at End of Month';
    }
    controls.appendChild(total);

    const toggle = el('button', 'atmo-row__toggle', 'Active');
    toggle.type = 'button';
    toggle.dataset.atmoToggle = key;
    toggle.setAttribute('aria-pressed', row.isActive ? 'true' : 'false');
    toggle.setAttribute('aria-label', `Active this month: ${row.name}`);
    toggle.disabled = !!row.isDisabled;
    const tip = toggleTitle(row);
    if (tip) toggle.title = tip;
    controls.appendChild(toggle);

    item.appendChild(controls);
    return item;
}

function buildNote(row) {
    const note = el('p', 'atmo-note');
    note.dataset.atmoNote = row.key || row.name;
    note.appendChild(el('span', 'atmo-note__name', row.name));
    note.appendChild(document.createTextNode(` · ${row.total}`));
    if (row.bonus) note.title = row.bonus;
    return note;
}

/** Remember which control had focus so a re-render can hand it back. */
function captureFocus(container) {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    if (!active || !container.contains(active)) return null;
    if (active.dataset?.atmoToggle !== undefined) return { toggle: active.dataset.atmoToggle };
    if (active.dataset?.atmoKey !== undefined && active.dataset.step !== undefined) {
        return { key: active.dataset.atmoKey, step: active.dataset.step };
    }
    if (active.closest?.('.atmo-rows__inactive') && active.tagName === 'SUMMARY') return { summary: true };
    return null;
}

function focusTarget(target) {
    if (!target) return;
    // A control inside a closed fold can't take focus: give it to the fold's summary.
    const fold = target.closest?.('details');
    if (fold && !fold.open && target.tagName !== 'SUMMARY') {
        fold.querySelector('summary')?.focus({ preventScroll: true });
        return;
    }
    target.focus({ preventScroll: true });
}

function restoreFocus(container, saved) {
    if (!saved) return;
    if (saved.summary) {
        focusTarget(container.querySelector('.atmo-rows__inactive > summary'));
        return;
    }
    const buttons = Array.from(container.querySelectorAll('button'));
    if (saved.toggle !== undefined) {
        focusTarget(buttons.find((b) => b.dataset.atmoToggle === saved.toggle));
        return;
    }
    const rowButtons = buttons.filter((b) => b.dataset.atmoKey === saved.key && b.dataset.step !== undefined);
    const same = rowButtons.find((b) => b.dataset.step === saved.step);
    // At a bound the pressed button is disabled: hand focus to the other one, not <body>.
    const target = same && !same.disabled ? same : rowButtons.find((b) => b !== same && !b.disabled) || same;
    focusTarget(target);
}

/**
 * @param {HTMLElement} container
 * @param {Array<Object>} rows - atmospheric buff view models
 * @param {{ foldInactive?: boolean }} [options] - fold rows not active this month into a <details>
 */
export function renderAtmosphereRows(container, rows = [], { foldInactive = false } = {}) {
    if (!container) return;
    const saved = captureFocus(container);
    const wasOpen = !!container.querySelector('details.atmo-rows__inactive')?.open;

    container.replaceChildren();
    container.classList.add('atmo-rows');

    const list = Array.isArray(rows) ? rows : [];
    const notes = [];
    const folded = [];
    list.forEach((row) => {
        if (row.isModifierItem) {
            notes.push(row);
        } else if (foldInactive && !row.isActive && !row.isTrackableItem) {
            folded.push(row);
        } else {
            container.appendChild(buildRow(row));
        }
    });
    notes.forEach((row) => container.appendChild(buildNote(row)));

    if (folded.length > 0) {
        const details = el('details', 'atmo-rows__inactive');
        details.open = wasOpen;
        details.appendChild(el('summary', 'atmo-rows__summary', `Not active this month (${folded.length})`));
        folded.forEach((row) => details.appendChild(buildRow(row)));
        container.appendChild(details);
    }

    restoreFocus(container, saved);
}
