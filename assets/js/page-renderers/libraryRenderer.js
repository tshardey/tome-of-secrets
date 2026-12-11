/**
 * Library Restoration section renderer (character sheet, section `restoration`).
 *
 * Renders the wing map, the overall progress bar and a wing's detail panel (rooms and
 * restoration projects), and starts a restoration project as an active quest. It runs
 * on the sheet's own StateAdapter and saveState; markup is
 * _includes/character-sheet/tabs/restoration.html (elements found by data-restoration).
 */

import { wings, restorationProjects, allItems } from '../character-sheet/data.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import { RestorationController } from '../controllers/RestorationController.js';
import { questBookName } from '../utils/questLinkRules.js';
import { escapeHtml } from '../utils/sanitize.js';
import { toast } from '../ui/toast.js';

/**
 * State changes that alter the map, the progress bar or an open wing's projects.
 * Completed quests drive room progress (restoration/wingProgress.js) and the
 * "Completed with" book line.
 */
const RERENDER_EVENTS = [
    STATE_EVENTS.COMPLETED_QUESTS_CHANGED,
    STATE_EVENTS.DUSTY_BLUEPRINTS_CHANGED,
    STATE_EVENTS.COMPLETED_RESTORATION_PROJECTS_CHANGED,
    STATE_EVENTS.COMPLETED_WINGS_CHANGED,
    STATE_EVENTS.ACTIVE_ASSIGNMENTS_CHANGED,
];

const WING_ORDER = ['1', '2', '3', '4', '5', '6'];

export const RESTORATION_QUEST_TYPE = '🔨 Restoration Project';

/**
 * Safe percent for wing progress bars.
 * Prevents NaN% when a wing has zero rooms.
 * @param {{ completedCount?: number, totalRooms?: number }} progress
 * @returns {number}
 */
export function calculateWingProgressPercent(progress) {
    const total = Number(progress?.totalRooms) || 0;
    const completed = Number(progress?.completedCount) || 0;
    if (total <= 0) return 0;
    return Math.max(0, Math.min(100, (completed / total) * 100));
}

/** "📜 42 Dusty Blueprints" (📜 as on Today's Restoration box; singular for 1). */
export function blueprintCountText(count) {
    const n = Math.max(0, Number(count) || 0);
    return `📜 ${n} Dusty Blueprint${n === 1 ? '' : 's'}`;
}

function getStatusIcon(status) {
    switch (status) {
        case 'completed': return '✨';
        case 'ready': return '🔧';
        case 'locked': return '🔒';
        default: return '📖';
    }
}

function getRewardText(reward) {
    if (!reward) return 'Unknown reward';
    switch (reward.type) {
        case 'passiveItemSlot':
            return 'Unlock a display slot';
        case 'passiveFamiliarSlot':
            return 'Unlock an adoption slot';
        case 'special':
            return reward.description || 'Special reward';
        default:
            return reward.type ? `Unlock ${reward.type}` : 'Special reward';
    }
}

function renderRoomCard(room) {
    const statusClass = room.completion.isCompleted ? 'completed' :
        room.completion.challengeCompleted ? 'partial' : 'locked';
    const statusIcon = room.completion.isCompleted ? '✓' :
        room.completion.challengeCompleted ? '◐' : '○';

    return `
        <div class="room-card ${statusClass}">
            <div class="room-number">${room.roomNumber}</div>
            <div class="room-name">${room.roomData.name}</div>
            <div class="room-status">
                <span class="status-icon">${statusIcon}</span>
                ${room.completion.challengeCompleted ? '<span class="challenge-done">Challenge ✓</span>' : ''}
                ${room.completion.encountersCompleted > 0 ? `<span class="encounters-done">${room.completion.encountersCompleted} encounter(s) ✓</span>` : ''}
            </div>
        </div>
    `;
}

/**
 * Build a restoration project's active quest (the shape the quest system expects).
 * @returns {Object|null}
 */
export function createRestorationQuest(projectId, wingId, now = new Date()) {
    const project = restorationProjects[projectId];
    const wing = wings[wingId];
    if (!project || !wing) return null;

    return {
        month: String(now.getMonth() + 1),
        year: String(now.getFullYear()),
        type: RESTORATION_QUEST_TYPE,
        prompt: `${project.name}: ${project.completionPrompt}`,
        book: '',
        bookAuthor: '',
        notes: '',
        status: 'active',
        rewards: {
            xp: 0,
            dollars: 0,
            blueprints: 0,
            items: []
        },
        buffs: [],
        restorationData: {
            wingId,
            wingName: wing?.name || '',
            projectId,
            projectName: project.name,
            cost: project.cost || 0,
            rewardType: project.reward?.type || null,
            rewardSuggestedItems: project.reward?.suggestedItems || []
        }
    };
}

/**
 * Mount the Restoration section.
 * @param {Object} options
 * @param {HTMLElement} options.root - The section element (`[data-tab-panel="restoration"]`).
 * @param {import('../character-sheet/stateAdapter.js').StateAdapter} options.stateAdapter - The sheet's adapter.
 * @param {() => void} options.saveState - Persist the sheet (already bound to its form).
 * @param {() => void} [options.onQuestStarted] - Called after a project's quest is added and saved.
 * @returns {{ destroy(): void }}
 */
export function initializeRestorationSection({ root, stateAdapter, saveState, onQuestStarted } = {}) {
    if (!root || !stateAdapter) return { destroy() {} };

    const controller = new RestorationController(stateAdapter, null, {
        data: { allItems },
        // BaseController passes its (null) form; the sheet's saveState is already bound.
        saveState: () => saveState?.()
    });

    const part = (name) => root.querySelector(`[data-restoration="${name}"]`);
    let openWingId = null;
    let lastWingCard = null;

    function getCompletedBookInfo(projectId) {
        const completed = stateAdapter.getCompletedQuests() || [];
        const quest = completed.find((q) =>
            q.type === RESTORATION_QUEST_TYPE && q.restorationData?.projectId === projectId);
        if (!quest) return null;
        const title = questBookName(quest, (id) => stateAdapter.getBook?.(id));
        if (!title) return null;
        const author = quest.bookAuthor ? ` by ${escapeHtml(quest.bookAuthor)}` : '';
        return `<em>${escapeHtml(title)}</em>${author}`;
    }

    function renderProjectCard(project, isWingReady, blueprints) {
        const canAfford = blueprints >= project.cost;
        const statusClass = project.isCompleted ? 'completed' :
            !isWingReady ? 'locked' :
            canAfford ? 'available' : 'unaffordable';
        const completedBookInfo = project.isCompleted ? getCompletedBookInfo(project.id) : null;

        return `
            <div class="project-card ${statusClass}" data-project-id="${project.id}">
                <div class="project-header">
                    <h4>${project.name}</h4>
                    <span class="project-cost">
                        <span class="blueprint-icon" aria-hidden="true">📜</span> ${project.cost}
                    </span>
                </div>
                <p class="project-description">${project.description}</p>
                <div class="project-prompt">
                    <strong>To Complete:</strong> ${project.completionPrompt}
                </div>
                <div class="project-reward">
                    <strong>Reward:</strong> ${getRewardText(project.reward)}
                </div>
                ${!project.isCompleted && isWingReady ? `
                    <button type="button" class="add-to-quest-tracker-btn"
                            data-project-id="${project.id}"
                            data-wing-id="${project.wingId}">
                        Add to Quest Tracker
                    </button>
                ` : ''}
                ${project.isCompleted ? `
                    <div class="completed-badge">✓ Completed</div>
                    ${completedBookInfo ? `
                        <div class="completed-book-info">
                            <strong>Completed with:</strong> ${completedBookInfo}
                        </div>
                    ` : ''}
                ` : ''}
            </div>
        `;
    }

    function renderProgressBar(state) {
        const { overallProgress } = state;
        const blueprints = part('blueprints');
        if (blueprints) blueprints.textContent = blueprintCountText(stateAdapter.getDustyBlueprints?.() || 0);
        const bar = part('progress-bar');
        if (bar) bar.style.width = `${overallProgress.percentComplete}%`;
        const projects = part('progress-projects');
        if (projects) projects.textContent = `${overallProgress.completedProjectCount}/${overallProgress.totalProjects}`;
        const wingsText = part('progress-wings');
        if (wingsText) wingsText.textContent = `${overallProgress.completedWingCount}/${overallProgress.totalWings}`;
    }

    function renderMap(state) {
        const map = part('map');
        if (!map) return;

        let html = '<div class="wing-grid">';
        for (const wingId of WING_ORDER) {
            const wingData = state.wingsData[wingId];
            if (!wingData) continue;

            // Wings with alwaysAccessible=true are open by default; the others unlock
            // once every dungeon room in the wing is complete.
            const isLocked = !wingData.alwaysAccessible && !wingData.isReadyForRestoration;
            const statusClass = wingData.isComplete ? 'completed' :
                wingData.isReadyForRestoration ? 'ready' :
                isLocked ? 'locked' : 'in-progress';

            const progress = wingData.progress;
            const projectsCompleted = wingData.projects.filter((p) => p.isCompleted).length;
            // Unlocked wings open their details: a keyboard-operable control.
            const control = isLocked
                ? 'aria-disabled="true"'
                : `role="button" tabindex="0" aria-label="${escapeHtml(wingData.name)}: open wing details"`;

            html += `
                <div class="wing-card ${statusClass}" data-wing-id="${wingId}" ${control}
                     style="--wing-primary: ${wingData.colorPalette.primary}; --wing-secondary: ${wingData.colorPalette.secondary}; --wing-accent: ${wingData.colorPalette.accent}">
                    <div class="wing-card-header">
                        <span class="wing-number">${wingId}</span>
                        <span class="wing-status-icon" aria-hidden="true">${getStatusIcon(statusClass)}</span>
                    </div>
                    <h3 class="wing-name">${wingData.name}</h3>
                    <p class="wing-genres">${wingData.genres.slice(0, 3).join(' • ')}</p>
                    <div class="wing-progress">
                        <div class="wing-progress-bar">
                            <div class="wing-progress-fill" style="width: ${calculateWingProgressPercent(progress)}%"></div>
                        </div>
                        <span class="wing-progress-text">${progress.completedCount}/${progress.totalRooms} rooms</span>
                    </div>
                    <div class="wing-projects-status">
                        <span class="projects-text">${projectsCompleted}/${wingData.projects.length} projects</span>
                    </div>
                    ${isLocked ? '<div class="wing-locked-overlay"><span>🔒 Complete all dungeon rooms to unlock</span></div>' : ''}
                </div>
            `;
        }
        html += '</div>';
        map.innerHTML = html;
    }

    function renderWingDetail(wingId, state) {
        const panel = part('detail');
        const content = part('detail-content');
        const wingData = state.wingsData[wingId];
        if (!panel || !content || !wingData) return false;

        const progress = wingData.progress;
        content.innerHTML = `
            <div class="wing-detail-header" style="--wing-primary: ${wingData.colorPalette.primary}; --wing-accent: ${wingData.colorPalette.accent}">
                <h2 id="wing-detail-title">${wingData.name}</h2>
                <p class="wing-theme">${wingData.theme}</p>
                <div class="wing-genres-list">
                    ${wingData.genres.map((g) => `<span class="genre-tag">${g}</span>`).join('')}
                </div>
            </div>

            <div class="wing-rooms-section">
                <h3>Dungeon Rooms</h3>
                <div class="rooms-grid">
                    ${progress.rooms.map(renderRoomCard).join('')}
                </div>
            </div>

            <div class="wing-projects-section">
                <h3>Restoration Projects</h3>
                ${wingData.isReadyForRestoration
                    ? '<p class="projects-available">All rooms complete! Restoration projects are available.</p>'
                    : wingData.alwaysAccessible
                    ? '<p class="projects-available">Restoration projects are available.</p>'
                    : '<p class="projects-locked">Complete all dungeon rooms in this wing to unlock restoration projects.</p>'
                }
                <div class="projects-grid">
                    ${wingData.projects.map((project) => renderProjectCard(project, wingData.isReadyForRestoration, state.blueprints)).join('')}
                </div>
            </div>
        `;
        panel.hidden = false;
        return true;
    }

    function render() {
        const state = controller.getLibraryState();
        renderMap(state);
        renderProgressBar(state);
        if (openWingId !== null) renderWingDetail(openWingId, state);
    }

    function openWing(card) {
        if (card.classList.contains('locked')) return;
        if (!renderWingDetail(card.dataset.wingId, controller.getLibraryState())) return;
        openWingId = card.dataset.wingId;
        lastWingCard = card.dataset.wingId;
        part('detail')?.focus();
    }

    function closeWing() {
        const panel = part('detail');
        if (!panel || panel.hidden) return;
        panel.hidden = true;
        openWingId = null;
        // The map re-renders, so return focus to the current card for that wing.
        root.querySelector(`.wing-card[data-wing-id="${lastWingCard}"]`)?.focus();
    }

    function startProject(button) {
        const { projectId, wingId } = button.dataset;
        const blueprints = controller.getLibraryState().blueprints;
        const cost = restorationProjects[projectId]?.cost || 0;
        if (blueprints < cost) {
            toast.error(`You need ${cost - blueprints} more Dusty Blueprints to start this project. (Cost: ${cost}, You have: ${blueprints})`);
            return;
        }

        const quest = createRestorationQuest(projectId, wingId);
        if (!quest) {
            toast.error('Failed to create quest. Please try again.');
            return;
        }
        stateAdapter.addActiveQuests([quest]);
        saveState?.();
        if (onQuestStarted) onQuestStarted(quest);
        else toast.success('Restoration quest added to your active quests');
    }

    function onClick(event) {
        const target = event.target instanceof Element ? event.target : null;
        if (!target) return;
        const start = target.closest('.add-to-quest-tracker-btn');
        if (start) {
            startProject(start);
            return;
        }
        if (target.closest('[data-restoration="close"]')) {
            closeWing();
            return;
        }
        const card = target.closest('.wing-card');
        if (card) openWing(card);
    }

    function onKeydown(event) {
        if (event.key === 'Escape' && !part('detail')?.hidden) {
            event.preventDefault();
            closeWing();
            return;
        }
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const card = event.target instanceof Element ? event.target.closest('.wing-card[role="button"]') : null;
        if (!card || event.target !== card) return;
        event.preventDefault();
        openWing(card);
    }

    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKeydown);
    const unsubscribers = RERENDER_EVENTS.map((name) => stateAdapter.on(name, render));

    render();

    return {
        destroy() {
            root.removeEventListener('click', onClick);
            root.removeEventListener('keydown', onKeydown);
            unsubscribers.forEach((off) => off());
        }
    };
}
