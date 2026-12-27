/**
 * The one way to start a restoration project: it becomes an active quest that a book finishes.
 * Blueprints are checked here but spent only when the quest is completed (QuestController).
 */

import { restorationProjects, wings } from '../character-sheet/data.js';
import { RESTORATION_QUEST_TYPE } from '../services/completionCore.js';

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
 * The restoration quest for a project, or null when the list has none.
 * @param {Array<Object>} [activeQuests]
 * @param {string} projectId
 * @returns {Object|null}
 */
export function findActiveRestorationQuest(activeQuests, projectId) {
    return (activeQuests || []).find((quest) =>
        quest?.type === RESTORATION_QUEST_TYPE && quest.restorationData?.projectId === projectId) || null;
}

/**
 * Add a project's quest unless it is finished, already active or unaffordable. The caller saves
 * and reports. It does not check that the project's wing is unlocked: offer only unlocked ones.
 * @param {Object} options
 * @param {string} options.projectId
 * @param {import('../character-sheet/stateAdapter.js').StateAdapter} options.stateAdapter
 * @returns {{ ok: true, quest: Object }
 *   | { ok: false, reason: 'unknown'|'completed'|'in-progress'|'blueprints', missing?: number }}
 */
export function startRestorationProject({ projectId, stateAdapter }) {
    const project = restorationProjects[projectId];
    const quest = createRestorationQuest(projectId, project?.wingId);
    if (!quest) return { ok: false, reason: 'unknown' };
    if (stateAdapter.isRestorationProjectCompleted(projectId)) return { ok: false, reason: 'completed' };
    if (findActiveRestorationQuest(stateAdapter.getActiveAssignments(), projectId)) {
        return { ok: false, reason: 'in-progress' };
    }
    const missing = (project.cost || 0) - stateAdapter.getDustyBlueprints();
    if (missing > 0) return { ok: false, reason: 'blueprints', missing };

    stateAdapter.addActiveQuests([quest]);
    return { ok: true, quest };
}
