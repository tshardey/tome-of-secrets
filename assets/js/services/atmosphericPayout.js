/**
 * atmosphericPayout - the one place that works out what End of Month pays for
 * atmospheric buffs and trackable atmospheric items.
 *
 * End of Month pays `reward` and resets with `forcedBuffNames`; the Today page shows
 * `reward.dollars` as its "Pays $N at month end" preview. Both read the same function,
 * so the preview cannot drift from the payout.
 */

import { RewardCalculator } from './RewardCalculator.js';
import { EffectRegistry } from './EffectRegistry.js';
import { buildEffectContext } from './effectContext.js';
import { getAtmosphericDailyBonusSources, getTrackableAtmosphericItemValues } from './AtmosphericBuffService.js';
import * as data from '../character-sheet/data.js';
import { parseIntOr } from '../utils/helpers.js';

function findField(form, id) {
    const doc = form?.ownerDocument || (typeof document !== 'undefined' ? document : null);
    return form?.querySelector?.(`#${id}`) ?? doc?.getElementById(id) ?? null;
}

/**
 * @param {import('../character-sheet/stateAdapter.js').StateAdapter} stateAdapter
 * @param {HTMLFormElement|null} form - the character sheet form (sanctum, background, school, level)
 * @returns {{ reward: import('./RewardCalculator.js').Reward, forcedBuffNames: string[] }}
 */
export function computeAtmosphericPayout(stateAdapter, form = null) {
    const selectedSanctum = findField(form, 'librarySanctum')?.value || '';
    const associatedBuffs = selectedSanctum
        ? (data.getSanctumBenefit(selectedSanctum)?.associatedBuffs || [])
            .map((nameOrId) => data.getAtmosphericBuff(nameOrId)?.id || nameOrId)
        : [];
    const atmosphericBuffs = stateAdapter.getAtmosphericBuffs() || {};
    const forcedBuffNames = EffectRegistry.getForcedAtmosphericBuffNames(
        buildEffectContext(stateAdapter, form),
        data
    );

    // Current level (Focused Atmosphere and similar per-day bonuses read it).
    const level = Math.max(1, parseIntOr(findField(form, 'level')?.value, 1));
    const dailyBonuses = getAtmosphericDailyBonusSources(stateAdapter.state, { level });
    const trackableItemValues = getTrackableAtmosphericItemValues(stateAdapter.state);

    const reward = RewardCalculator.calculateAtmosphericBuffRewards(
        atmosphericBuffs,
        associatedBuffs,
        forcedBuffNames,
        { dailyBonuses, trackableItemValues }
    );
    return { reward, forcedBuffNames };
}
