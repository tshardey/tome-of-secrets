/**
 * FinishedListController - the All-finished section (`[data-tab-panel="finished"]`):
 * every completed quest grouped by month, newest first, with a search box.
 *
 * Thin: buildFinishedListViewModel shapes the data and renderFinishedCard draws each card
 * (the same card as Today's Recently finished). Text only, never innerHTML.
 */

import { BaseController } from './BaseController.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import { buildFinishedListViewModel } from '../viewModels/finishedListViewModel.js';
import { renderFinishedCard } from '../ui/finishedCard.js';

const RERENDER_EVENTS = ['COMPLETED_QUESTS_CHANGED', 'BOOKS_CHANGED'];

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
}

/** "40 finished quests", or "12 of 40 finished quests" while searching. */
export function countLine({ total, matched, query }) {
    const all = `${total} finished quest${total === 1 ? '' : 's'}`;
    return query ? `${matched} of ${all}` : all;
}

export class FinishedListController extends BaseController {
    initialize() {
        this.panel = document.querySelector('[data-tab-panel="finished"]');
        if (!this.panel) return;
        this.listEl = this.panel.querySelector('[data-finished-list]');
        this.countEl = this.panel.querySelector('[data-finished-count]');
        this.searchInput = this.panel.querySelector('[data-finished-search]');
        if (!this.listEl) return;

        const { stateAdapter } = this;
        this.unsubscribers = [];
        const rerender = () => this.render();
        RERENDER_EVENTS.forEach((name) => {
            const event = STATE_EVENTS[name];
            if (event && typeof stateAdapter.on === 'function') {
                this.unsubscribers.push(stateAdapter.on(event, rerender));
            }
        });

        this.addEventListener(this.searchInput, 'input', rerender);
        // Enter would submit the character-sheet form around this panel.
        this.addEventListener(this.searchInput, 'keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) e.preventDefault();
        });

        this.render();
    }

    destroy() {
        (this.unsubscribers || []).forEach((off) => { if (typeof off === 'function') off(); });
        this.unsubscribers = [];
        super.destroy();
    }

    render() {
        if (!this.listEl) return;
        const { stateAdapter } = this;
        const vm = buildFinishedListViewModel({
            completedQuests: stateAdapter.getCompletedQuests?.() || [],
            getBook: (id) => stateAdapter.getBook?.(id) || null,
            query: this.searchInput?.value || ''
        });

        // role="status": write only on a real change so unrelated re-renders don't re-announce it.
        const count = vm.total === 0 ? '' : countLine(vm);
        if (this.countEl && this.countEl.textContent !== count) this.countEl.textContent = count;

        this.listEl.replaceChildren();
        if (vm.total === 0) {
            this.listEl.appendChild(el('p', 'today-empty', 'Nothing finished yet.'));
            return;
        }
        if (vm.groups.length === 0) {
            this.listEl.appendChild(el('p', 'today-empty', `No finished quests match “${vm.query}”.`));
            return;
        }

        vm.groups.forEach((group) => {
            const section = el('section', 'finished-list__month');
            const headingId = `finished-month-${group.monthKey || 'undated'}`;
            section.setAttribute('aria-labelledby', headingId);
            const heading = el('h3', 'finished-list__month-title');
            heading.id = headingId;
            heading.append(group.monthLabel, ' ', el('span', 'finished-list__month-count', `(${group.count})`));
            section.appendChild(heading);
            const list = el('ul', 'today-list');
            group.items.forEach((summary) => list.appendChild(renderFinishedCard(summary)));
            section.appendChild(list);
            this.listEl.appendChild(section);
        });
    }
}
