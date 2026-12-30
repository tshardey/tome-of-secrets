/**
 * The one way to start a restoration project: it becomes an active quest that a book finishes.
 * Blueprints are checked here but spent only when the quest is completed (QuestController).
 */

import { inTrackerPeriod } from '../character-sheet/calendarPeriod.js';
import { restorationProjects, wings } from '../character-sheet/data.js';
import { RESTORATION_QUEST_TYPE } from '../services/completionCore.js';
import { closedText, gateSaveOf } from './projectGate.js';

/**
 * Build a restoration project's active quest, in the month and year chosen in the Monthly Tracker.
 * StateAdapter.addActiveQuests() gives it its id and status.
 * @returns {Object|null}
 */
export function createRestorationQuest(projectId, wingId, now = new Date()) {
    const project = restorationProjects[projectId];
    const wing = wings[wingId];
    if (!project || !wing) return null;

    return inTrackerPeriod({
        type: RESTORATION_QUEST_TYPE,
        prompt: `${project.name}: ${project.completionPrompt}`,
        book: '',
        bookAuthor: '',
        bookId: null,
        dateAdded: now.toISOString(),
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
    });
}

/**
 * The restoration quest for a project, or null when the list has none.
 * @param {Array<Object>} [quests] - Active or completed quests
 * @param {string} projectId
 * @returns {Object|null}
 */
export function findRestorationQuest(quests, projectId) {
    return (quests || []).find((quest) =>
        quest?.type === RESTORATION_QUEST_TYPE && quest.restorationData?.projectId === projectId) || null;
}

/**
 * Add a project's quest unless it is finished, already active, not open yet (projectGate.js) or
 * unaffordable. The caller saves and reports.
 * @param {Object} options
 * @param {string} options.projectId
 * @param {import('../character-sheet/stateAdapter.js').StateAdapter} options.stateAdapter
 * @returns {{ ok: true, quest: Object }
 *   | { ok: false, reason: 'unknown'|'completed'|'in-progress'|'closed'|'blueprints', missing?: number, text?: string }}
 *   `missing` comes with 'blueprints', `text` with 'closed': what the player still has to do
 */
export function startRestorationProject({ projectId, stateAdapter }) {
    const project = restorationProjects[projectId];
    const quest = createRestorationQuest(projectId, project?.wingId);
    if (!quest) return { ok: false, reason: 'unknown' };
    if (stateAdapter.isRestorationProjectCompleted(projectId)) return { ok: false, reason: 'completed' };
    if (findRestorationQuest(stateAdapter.getActiveAssignments(), projectId)) {
        return { ok: false, reason: 'in-progress' };
    }
    const text = closedText(projectId, gateSaveOf(stateAdapter));
    if (text !== null) return { ok: false, reason: 'closed', text };
    const missing = (project.cost || 0) - stateAdapter.getDustyBlueprints();
    if (missing > 0) return { ok: false, reason: 'blueprints', missing };

    stateAdapter.addActiveQuests([quest]);
    return { ok: true, quest };
}

/**
 * What to tell the player when startRestorationProject refuses.
 * @param {{ reason: string, missing?: number, text?: string }} result - The failed result
 * @param {{ name: string, cost: number }} [project] - Absent when the project is unknown
 * @returns {{ level: 'error'|'warning', text: string }}
 */
export function startFailureMessage({ reason, missing, text }, project) {
    switch (reason) {
        case 'closed':
            return { level: 'warning', text };
        case 'blueprints':
            return {
                level: 'error',
                text: `You need ${missing} more Dusty Blueprint${missing === 1 ? '' : 's'} to start this project. (Cost: ${project.cost}, You have: ${project.cost - missing})`
            };
        case 'in-progress':
            return { level: 'warning', text: `"${project.name}" is already in your quest log.` };
        case 'completed':
            return { level: 'warning', text: `"${project.name}" is already restored.` };
        default:
            return { level: 'error', text: 'Failed to create quest. Please try again.' };
    }
}
