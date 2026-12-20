import { safeGetJSON, safeSetJSON } from '../utils/storage.js';
import { STORAGE_KEYS } from './storageKeys.js';

/**
 * Per-device collapsed state, stored as `{ [panelKey]: true }` under STORAGE_KEYS.COLLAPSED_PANELS.
 * It is a UI preference: the key is not in CHARACTER_STATE_KEYS, so it never reaches cloud saves.
 * Callers that store many dynamic entries should namespace their keys (e.g. `curriculum:<id>`).
 */
function readCollapsedPanels() {
    const stored = safeGetJSON(STORAGE_KEYS.COLLAPSED_PANELS, {});
    // A corrupt value (string, array, null) is treated as "nothing collapsed".
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
}

export function isPanelCollapsed(panelKey) {
    return Boolean(readCollapsedPanels()[panelKey]);
}

/** Saves one entry; expanding deletes it, so the stored map only holds collapsed panels. */
export function setPanelCollapsed(panelKey, isCollapsed) {
    const next = { ...readCollapsedPanels() };
    if (isCollapsed) next[panelKey] = true;
    else delete next[panelKey];
    safeSetJSON(STORAGE_KEYS.COLLAPSED_PANELS, next);
}

export function initializeCollapsiblePanels() {
    const configs = [
        { buttonSelector: '.rpg-library-add-panel .panel-toggle-btn', storageKey: 'library-add-panel-body' },
        { buttonSelector: '.rpg-campaigns-add-panel .panel-toggle-btn', storageKey: 'campaigns-add-panel-body' },
        { buttonSelector: '.rpg-external-curriculum-add-panel .panel-toggle-btn', storageKey: 'external-curriculum-add-panel-body' },
        { buttonSelector: '.rpg-temporary-buffs-panel .panel-toggle-btn', storageKey: 'temporary-buffs-panel-body' },
        { buttonSelector: '.rpg-quest-card-draw-panel .panel-toggle-btn', storageKey: 'quest-card-draw-panel-body' },
        { buttonSelector: '.rpg-quest-draw-helpers-panel .panel-toggle-btn', storageKey: 'quest-draw-helpers-panel-body' }
    ];

    configs.forEach((cfg, index) => {
        const btn = document.querySelector(cfg.buttonSelector);
        if (!btn) return;
        const targetId = btn.getAttribute('data-panel-target');
        const body = targetId ? document.getElementById(targetId) : btn.closest('.rpg-panel')?.querySelector('.rpg-panel-body');
        if (!body) return;

        // Derive a stable storage key even if id/target attributes are missing
        const bodyKey = body.id || targetId || cfg.storageKey || `${cfg.buttonSelector || 'panel'}-${index}`;
        let collapsed = isPanelCollapsed(bodyKey);

        const applyState = () => {
            body.style.display = collapsed ? 'none' : '';
            btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            btn.textContent = collapsed ? 'Show' : 'Hide';
        };

        applyState();

        btn.addEventListener('click', () => {
            collapsed = !collapsed;
            setPanelCollapsed(bodyKey, collapsed);
            applyState();
        });
    });
}

export function initializeQuestDrawHelpersToggle() {
    const btn = document.getElementById('quest-draw-helpers-help-toggle');
    const details = document.getElementById('quest-draw-helpers-help-details');
    if (!btn || !details) return;

    btn.addEventListener('click', () => {
        const open = details.hasAttribute('hidden');
        if (open) {
            details.removeAttribute('hidden');
            btn.setAttribute('aria-expanded', 'true');
        } else {
            details.setAttribute('hidden', '');
            btn.setAttribute('aria-expanded', 'false');
        }
    });
}
