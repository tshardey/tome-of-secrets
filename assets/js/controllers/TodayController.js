/**
 * TodayController - renders the Today landing section.
 *
 * Thin: shapes data with buildTodayViewModel and draws it. It owns no game logic:
 * - Finished (`.finish-quest-btn`, opens the Finished sheet) and Link book (`.edit-quest-btn`)
 *   are routed by the delegated click handler to QuestController.
 * - Atmosphere steppers are the shared atmosphere rows; BuffController handles their clicks.
 * - The reading sprint's box only shows the session; its link is a quick action (ui/shellNav.js), to
 *   the room of the sprint in progress.
 * - The month-end line is computeAtmosphericPayout, the same function End of Month pays with.
 * It re-renders on the state events and form fields it reads.
 */

import { BaseController } from './BaseController.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { safeGetJSON } from '../utils/storage.js';
import { parseIntOr } from '../utils/helpers.js';
import { buildTodayViewModel } from '../viewModels/todayViewModel.js';
import { createInventoryViewModel } from '../viewModels/inventoryViewModel.js';
import { computeAtmosphericPayout } from '../services/atmosphericPayout.js';
import { renderAtmosphereRows } from '../ui/atmosphereRows.js';
import { sectionOrHeart } from '../restoration/rooms.js';
import { getActiveTab, pointLinkAt } from '../tabs.js';
import { toLocalOrCdnUrl } from '../utils/imageCdn.js';
import { questLine, renderFinishedCard } from '../ui/finishedCard.js';
import { count, formatClock, outcomeText } from '../services/sprintRules.js';

const RERENDER_EVENTS = [
    'ACTIVE_ASSIGNMENTS_CHANGED',
    'COMPLETED_QUESTS_CHANGED',
    'ATMOSPHERIC_BUFFS_CHANGED',
    'DUSTY_BLUEPRINTS_CHANGED',
    'COMPLETED_RESTORATION_PROJECTS_CHANGED',
    'COMPLETED_WINGS_CHANGED',
    'EQUIPPED_ITEMS_CHANGED',
    'PASSIVE_ITEM_SLOTS_CHANGED',
    'PASSIVE_FAMILIAR_SLOTS_CHANGED',
    'BOOKS_CHANGED'
];

const RERENDER_FIELDS = new Set([
    'level', 'keeperBackground', 'wizardSchool', 'librarySanctum',
    'books-completed-month', 'wearable-slots', 'non-wearable-slots', 'familiar-slots'
]);

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
}

function formatDollars(amount) {
    const n = Number(amount) || 0;
    return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

function emptyState(message, linkText, linkAttrs = {}) {
    const p = el('p', 'today-empty', message);
    if (linkText) {
        const link = el('a', 'today-empty__link', linkText);
        Object.entries(linkAttrs).forEach(([name, value]) => link.setAttribute(name, value));
        p.append(' ', link);
    }
    return p;
}

export class TodayController extends BaseController {
    initialize() {
        this.panel = document.querySelector('[data-tab-panel="today"]');
        if (!this.panel) return;

        const { stateAdapter } = this;
        this.unsubscribers = [];
        const rerender = () => this.render();
        RERENDER_EVENTS.forEach((name) => {
            const event = STATE_EVENTS[name];
            if (event && typeof stateAdapter.on === 'function') {
                this.unsubscribers.push(stateAdapter.on(event, rerender));
            }
        });

        // The clock ticks every second: only the sprint's own box follows it, never render().
        this.unsubscribers.push(
            this.dependencies.sprintSession.subscribe((snapshot) => this.renderSprint(snapshot)),
            stateAdapter.on(STATE_EVENTS.READING_SPRINTS_CHANGED, () => this.renderSprint()),
            stateAdapter.on(STATE_EVENTS.ROOM_PURCHASES_CHANGED, () => this.renderSprint())
        );

        this.addEventListener(this.form, 'change', (e) => {
            if (e.target && RERENDER_FIELDS.has(e.target.id)) this.render();
        });
        this.addEventListener(window, 'tos:tabChanged', (e) => {
            if (e.detail?.tabId === 'today') this.render();
        });

        // Another tab may have spent or earned points. Not on window focus: that comes with the click
        // that returns here, and drawing the cards again would lose it.
        this.addEventListener(document, 'visibilitychange', () => {
            if (document.hidden || getActiveTab() !== 'today') return;
            stateAdapter.reloadSprintData().catch((error) => console.error('The points could not be read again.', error));
        });

        this.render();
    }

    destroy() {
        (this.unsubscribers || []).forEach((off) => { if (typeof off === 'function') off(); });
        this.unsubscribers = [];
        super.destroy();
    }

    body(name) {
        return this.panel?.querySelector(`[data-today-body="${name}"]`) || null;
    }

    fieldValue(id) {
        return document.getElementById(id)?.value || '';
    }

    buildViewModel() {
        const { stateAdapter } = this;
        const { ui } = this.dependencies;
        const state = stateAdapter.state || {};

        const inventoryVm = createInventoryViewModel(
            state,
            safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {}),
            document.getElementById('wearable-slots'),
            document.getElementById('non-wearable-slots'),
            document.getElementById('familiar-slots')
        );

        return buildTodayViewModel({
            activeQuests: stateAdapter.getActiveAssignments?.() || [],
            completedQuests: stateAdapter.getCompletedQuests?.() || [],
            getBook: (id) => stateAdapter.getBook?.(id) || null,
            getCoverUrl: (quest) => ui?.getEffectiveQuestCoverUrl?.(quest) || null,
            atmosphereRows: ui?.buildAtmosphereRows?.() || [],
            payout: computeAtmosphericPayout(stateAdapter, this.form).reward,
            blueprints: stateAdapter.getDustyBlueprints?.() || 0,
            completedProjects: stateAdapter.getCompletedRestorationProjects?.() || [],
            completedWings: stateAdapter.getCompletedWings?.() || [],
            inventoryVm,
            keeper: {
                school: this.fieldValue('wizardSchool'),
                background: this.fieldValue('keeperBackground'),
                sanctum: this.fieldValue('librarySanctum'),
                booksThisMonth: parseIntOr(this.fieldValue('books-completed-month'), 0)
            }
        });
    }

    render() {
        if (!this.panel) return;
        this.renderSprint();
        const vm = this.buildViewModel();
        this.renderReading(vm);
        this.renderAtmosphere(vm);
        this.renderRecent(vm);
        this.renderRestoration(vm);
        this.renderLoadout(vm);
        this.renderKeeper(vm);
    }

    renderSprint(snapshot = this.dependencies.sprintSession.snapshot()) {
        const { status, link } = this.sprintText(snapshot);
        const partOf = (part) => this.panel.querySelector(`[data-today-sprint="${part}"]`);
        const write = (part, text) => {
            const node = partOf(part);
            if (node && node.textContent !== text) node.textContent = text;
        };
        write('status', status);
        write('link', link);
        if (partOf('link')) pointLinkAt(partOf('link'), sectionOrHeart(snapshot.running?.room));
    }

    sprintText({ phase, running, secondsLeft }) {
        switch (phase) {
            case 'running': return { status: `${formatClock(secondsLeft)} left`, link: 'Back to the room' };
            case 'saving': return { status: 'Saving your sprint…', link: 'Back to the room' };
            case 'unsaved': return { status: 'Your sprint is not saved yet.', link: 'Back to the room' };
            case 'finished': return { status: outcomeText(running.result), link: 'See your sprint' };
            default: {
                return { status: `${count(this.stateAdapter.getPointBalance(), 'point')} saved`, link: 'Start a reading sprint' };
            }
        }
    }

    renderReading(vm) {
        const container = this.body('reading');
        if (!container) return;
        // A Finished press removes its card: keep keyboard users in the list, not on <body>.
        const focusedIndex = container.contains(document.activeElement)
            ? Number(document.activeElement.closest('.today-card')?.dataset.cardIndex)
            : null;
        container.replaceChildren();

        if (vm.isEmpty.readingNow) {
            container.appendChild(emptyState('No active quests.', 'Draw a quest ›', {
                href: this.sectionHref('quests'),
                'data-quick-action': 'draw-quest'
            }));
        } else {
            const list = el('ul', 'today-list');
            vm.readingNow.forEach((card) => list.appendChild(this.readingCard(card)));
            container.appendChild(list);
        }

        if (focusedIndex !== null && Number.isFinite(focusedIndex)) {
            const buttons = container.querySelectorAll('.today-card__action');
            const next = buttons[Math.min(focusedIndex, buttons.length - 1)];
            if (next) {
                next.focus({ preventScroll: true });
            } else {
                // The heading carries tabindex="-1" in today.html so it can take focus here.
                this.panel.querySelector('#today-reading-title')?.focus({ preventScroll: true });
            }
        }
    }

    readingCard({ index, questId, summary, coverUrl, hasBook, blueprintsShort }) {
        const item = el('li', 'today-card');
        item.dataset.cardIndex = String(index);

        if (coverUrl) {
            const img = el('img', 'today-card__cover');
            img.src = toLocalOrCdnUrl(coverUrl);
            img.alt = '';
            img.loading = 'lazy';
            item.appendChild(img);
        } else {
            const placeholder = el('div', 'today-card__cover today-card__cover--empty', summary.typeIcon || '📖');
            placeholder.setAttribute('aria-hidden', 'true');
            item.appendChild(placeholder);
        }

        const info = el('div', 'today-card__info');
        info.appendChild(el('p', 'today-card__book', summary.book || 'No book linked yet'));
        info.appendChild(el('p', 'today-card__quest', questLine(summary)));
        if (summary.prompt) info.appendChild(el('p', 'today-card__prompt', summary.prompt));
        if (blueprintsShort > 0) {
            info.appendChild(el('p', 'today-card__warning',
                `Needs ${blueprintsShort} more blueprint${blueprintsShort === 1 ? '' : 's'}`));
        }
        item.appendChild(info);

        const button = el('button', 'rpg-btn today-card__action');
        button.type = 'button';
        button.dataset.index = String(index);
        const name = summary.book || questLine(summary);
        if (hasBook && questId) {
            // Opens the Finished sheet for this quest id (QuestController.handleClick)
            button.classList.add('rpg-btn-primary', 'finish-quest-btn');
            button.dataset.questId = questId;
            button.textContent = 'Finished';
            button.setAttribute('aria-label', `Finished: ${name}`);
        } else {
            button.classList.add('rpg-btn-secondary', 'edit-quest-btn');
            button.dataset.list = 'activeAssignments';
            button.textContent = 'Link book';
            button.setAttribute('aria-label', `Link book: ${name}`);
        }
        item.appendChild(button);
        return item;
    }

    renderAtmosphere(vm) {
        const container = this.body('atmosphere');
        if (!container) return;
        const total = this.panel.querySelector('[data-today-month-end]');
        // aria-live: write only on a real change so unrelated re-renders don't re-announce it.
        const dollars = formatDollars(vm.atmosphere.monthEndDollars);
        if (total && total.textContent !== dollars) total.textContent = dollars;

        let empty = container.previousElementSibling?.classList.contains('today-empty')
            ? container.previousElementSibling
            : null;
        if (vm.isEmpty.atmosphere && !empty) {
            // Atmospheric buffs are drawn (♦) from the Quests card draw.
            empty = emptyState('No atmospheric buffs active this month.', 'Draw a card ›', {
                href: this.sectionHref('quests'),
                'data-quick-action': 'draw-quest'
            });
            container.before(empty);
        } else if (!vm.isEmpty.atmosphere && empty) {
            empty.remove();
        }

        renderAtmosphereRows(container, vm.atmosphere.rows, { foldInactive: true });
    }

    renderRecent(vm) {
        const container = this.body('recent');
        if (!container) return;
        container.replaceChildren();
        if (vm.isEmpty.recentlyFinished) {
            container.appendChild(emptyState('Nothing finished yet. Finished quests show up here.'));
            return;
        }
        const list = el('ul', 'today-list');
        vm.recentlyFinished.forEach((summary) => list.appendChild(renderFinishedCard(summary)));
        container.appendChild(list);
    }

    renderRestoration(vm) {
        const container = this.body('restoration');
        if (!container) return;
        const r = vm.restoration;
        container.replaceChildren();

        if (r.projects.length > 0) {
            const list = el('ul', 'today-list today-list--compact');
            r.projects.forEach((p) => {
                const item = el('li', 'today-project');
                item.appendChild(el('span', 'today-project__name', p.name));
                const status = p.short > 0 ? `needs ${p.short} more` : 'ready';
                item.appendChild(el('span', 'today-project__cost', `${p.cost} blueprints · ${status}`));
                item.appendChild(this.projectBar(p));
                list.appendChild(item);
            });
            container.appendChild(list);
        }

        // The mockup's one summary line under the bars (this box is desktop-only).
        container.appendChild(el('p', 'today-restoration__meta',
            `${r.wingsRestored} of ${r.totalWings} wings restored · `
            + `${r.projectsDone} of ${r.totalProjects} projects · 📜 ${r.blueprints} on hand`));
    }

    /** Blueprints toward one project: the Restoration section's bar (library.css), dark track. */
    projectBar({ name, onHand, cost }) {
        const bar = el('div', 'progress-bar-container progress-bar-container--dark today-project__bar');
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuenow', String(onHand));
        bar.setAttribute('aria-valuemax', String(cost));
        bar.setAttribute('aria-label', `${name} blueprints`);
        const fill = el('div', 'progress-bar');
        fill.style.width = `${cost > 0 ? (onHand / cost) * 100 : 0}%`;
        bar.appendChild(fill);
        return bar;
    }

    renderLoadout(vm) {
        const container = this.body('loadout');
        if (!container) return;
        const { loadout } = vm;
        container.replaceChildren();
        container.appendChild(el('p', 'today-loadout__slots', `${loadout.used} of ${loadout.total} slots equipped`));
        if (vm.isEmpty.loadout) {
            container.appendChild(emptyState('Nothing equipped.', 'Open inventory ›', {
                href: this.sectionHref('inventory'),
                'data-nav-section': 'inventory'
            }));
            return;
        }
        const list = el('ul', 'today-slots');
        loadout.items.forEach((item) => {
            const tile = el('li', 'today-slot', item.name);
            if (item.type) tile.title = item.type;
            list.appendChild(tile);
        });
        // The "N of M" line above says it in words; the dashed tiles are decoration.
        for (let i = 0; i < loadout.emptySlots; i += 1) {
            const tile = el('li', 'today-slot today-slot--empty', 'empty');
            tile.setAttribute('aria-hidden', 'true');
            list.appendChild(tile);
        }
        container.appendChild(list);
    }

    renderKeeper(vm) {
        const container = this.body('keeper');
        if (!container) return;
        const k = vm.keeper;
        container.replaceChildren();
        const stats = el('dl', 'today-stats');
        [
            ['School', k.school || 'Not chosen'],
            ['Background', k.background || 'Not chosen'],
            ['Sanctum', k.sanctum || 'Not chosen'],
            ['Books this month', `${k.booksThisMonth} of ${k.booksCap}`]
        ].forEach(([label, value]) => {
            const row = el('div', 'today-stats__row');
            row.dataset.keeper = label;
            row.append(el('dt', '', label), el('dd', '', value));
            stats.appendChild(row);
        });
        container.appendChild(stats);
    }

    sectionHref(section) {
        const base = this.panel?.querySelector('.today-box__more[data-nav-section]')?.getAttribute('href') || '';
        const page = base.includes('#') ? base.slice(0, base.indexOf('#')) : 'character-sheet.html';
        return `${page}#${section}`;
    }
}
