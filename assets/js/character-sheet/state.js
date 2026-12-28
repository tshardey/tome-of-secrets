import { STORAGE_KEYS, CHARACTER_STATE_KEYS, createEmptyCharacterState } from './storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../utils/storage.js';
import {
    validateCharacterState,
    validateFormDataSafe,
    saveSchemaVersion,
    getStoredSchemaVersion,
    rememberLoadedSchemaVersion,
    isSchemaWriteSafe,
    announceSchemaChangedElsewhere,
    validateAtmosphericBuffs,
    validateReadingSprints,
    validateRoomPurchases,
    SCHEMA_VERSION
} from './dataValidator.js';
import { migrateState, stripRetiredFormFields, purgeRetiredStateKeys, RETIREMENT_SCHEMA_VERSION } from './dataMigrator.js';
import { LARGE_STATE_KEYS, getStateKey, setStateKey, updateStateKeys } from './persistence.js';
import { buildFormBlob } from './formBlob.js';
import { healTidyStatus } from '../services/LibraryTidyService.js';
import { waitForInitialPull } from '../services/syncBoot.js';

export const characterState = createEmptyCharacterState();
export let isStateLoaded = false;

/** For tests: reset so the next loadState() will run again. */
export function resetStateLoadedForTests() {
    isStateLoaded = false;
}

/**
 * Load state from localStorage with validation and migration
 * This ensures data consistency and handles old save formats gracefully
 * 
 * **CRITICAL:** Never loses player data. Invalid data is fixed or uses safe defaults.
 */
export async function loadState(form = null) {
    // With cloud sync v2 on and signed in, render the save as it stands after the first pull
    // (resolves at once when no gate is installed).
    await waitForInitialPull();

    // Record the save's version first: the write gate compares against it before every write.
    rememberLoadedSchemaVersion();

    // Load and validate form data only if a form is provided
    if (form) {
        const storedFormData = safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, null);
        if (storedFormData) {
            // Drop retired fields (Ink Drops, Paper Scraps, journaling) and write the cleaned blob back
            const characterData = stripRetiredFormFields(storedFormData);
            if (Object.keys(characterData).length !== Object.keys(storedFormData).length && isSchemaWriteSafe()) {
                safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, characterData);
            }
            const validatedFormData = validateFormDataSafe(characterData);
            for (const key in validatedFormData) {
                const el = form.elements[key];
                if (el && el.type !== 'file') {
                    el.value = validatedFormData[key];
                }
            }
        }
    }
    
    // Load state, then migrate/validate (migration is synchronous but our storage reads may not be)
    const empty = createEmptyCharacterState();
    const loadedState = {};

    // Load all state keys (some from IndexedDB, some from localStorage fallback)
    for (const key of CHARACTER_STATE_KEYS) {
        // bookTidy has no default here: when a pre-v20 save has none, the v20 migration
        // decides whether the review starts pending (validation fills the default after).
        const defaultValue = key === STORAGE_KEYS.BOOK_TIDY ? null : empty[key];
        loadedState[key] = await getStateKey(key, defaultValue);
    }

    // Read before migrateState(), which bumps the stored version
    const storedVersion = getStoredSchemaVersion();
    const migratedState = migrateState(loadedState);
    if (storedVersion === null || storedVersion < RETIREMENT_SCHEMA_VERSION) {
        // v18 retired some keys; they are not in CHARACTER_STATE_KEYS so they were never loaded,
        // but old copies may still sit in localStorage or IndexedDB.
        await purgeRetiredStateKeys();
    }
    // The review can never be hidden for good (D9): an Unsorted book keeps it pending. Same
    // object when nothing changed, so a healthy save writes nothing extra.
    const validatedState = healTidyStatus(validateCharacterState(migratedState));
    
    // Copy validated state to characterState
    // This ensures all keys are properly set, including ACTIVE_ASSIGNMENTS
    Object.keys(validatedState).forEach(key => {
        characterState[key] = validatedState[key];
    });
    
    // Ensure ACTIVE_ASSIGNMENTS is always an array (safety check)
    if (!Array.isArray(characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS])) {
        console.warn('ACTIVE_ASSIGNMENTS was not an array after loadState, fixing...');
        characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = [];
    } else {
        console.log(`loadState: Loaded ${characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS].length} active assignments`);
    }

    isStateLoaded = true;
    
    // If state was migrated or validated, save it back to ensure consistency
    // This is safe because we only save validated data
    // A run that migrated has already stored the new schema version, so whatever the migration
    // added (e.g. v20's pending bookTidy) must be written now even when it already equals the
    // validated state: the next load no longer migrates and would fall back to the default.
    const didMigrate = storedVersion === null || storedVersion < SCHEMA_VERSION;
    const needsSave = didMigrate || Object.keys(validatedState).some(key => {
        const original = migratedState[key];
        const validated = validatedState[key];
        return JSON.stringify(original) !== JSON.stringify(validated);
    });
    
    // A save from a newer build (or one another tab changed while this tab loaded) stays as it
    // is on disk: RAM is populated for display, but nothing is written back.
    if (!isSchemaWriteSafe()) {
        announceSchemaChangedElsewhere();
        return;
    }

    // Persist:
    // - Always persist LARGE_STATE_KEYS (this performs the one-time migration localStorage -> IndexedDB)
    // - Persist small keys only if we had to fix/migrate/validate them
    // - readingSprints, roomPurchases and atmosphericBuffs: repair what is stored now, never write
    //   this tab's copy (except migrated atmospheres, which only this tab's copy has)
    for (const key of CHARACTER_STATE_KEYS) {
        if (key === STORAGE_KEYS.READING_SPRINTS) {
            await loadAsStored(key, [], validateReadingSprints);
            continue;
        }
        if (key === STORAGE_KEYS.ROOM_PURCHASES) {
            await loadAsStored(key, [], validateRoomPurchases);
            continue;
        }
        if (key === STORAGE_KEYS.ATMOSPHERIC_BUFFS && !didMigrate) {
            await loadAsStored(key, {}, validateAtmosphericBuffs);
            continue;
        }
        if (LARGE_STATE_KEYS.has(key) || needsSave) {
            await setStateKey(key, characterState[key]);
        }
    }
}

/**
 * Validate a key as it is stored at this moment, and take it into memory. Another tab may have
 * finished a sprint or bought a decoration since this one read its copy; writing that copy back,
 * as is done for the other large keys, would lose the sprint, its points, its atmosphere day or
 * the purchase.
 */
async function loadAsStored(key, defaultValue, validate) {
    const { ok, values } = await updateStateKeys({ [key]: defaultValue }, (stored) => {
        const valid = validate(stored[key]);
        return JSON.stringify(valid) === JSON.stringify(stored[key]) ? null : { [key]: valid };
    });
    if (ok) characterState[key] = values[key];
}

/** Keys saveState never writes: each has writers of its own, which start from what is stored. */
const NOT_BULK_SAVED = new Set([
    // Only stateAdapter.setBookTidy, which merges the stored removedBooks: this tab's RAM copy may
    // predate another tab's tidy and would drop them.
    STORAGE_KEYS.BOOK_TIDY,
    // Only StateAdapter's roomDecor setters, so a stale copy can't make repairs another tab has
    // shown play again, or undo its choice of decorations.
    STORAGE_KEYS.ROOM_DECOR,
    // Only through updateStateKeys: a stale copy would drop a sprint finished in another tab,
    STORAGE_KEYS.READING_SPRINTS,
    // or a decoration bought there.
    STORAGE_KEYS.ROOM_PURCHASES
]);

export async function saveState(form) {
    // Never overwrite or relabel a save written by a newer build or changed by another tab.
    if (!isSchemaWriteSafe()) {
        announceSchemaChangedElsewhere();
        return;
    }
    // Element values, plus the stored values no element backs (previousLevel): see formBlob.js
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, buildFormBlob(form, safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {})));
    for (const key of CHARACTER_STATE_KEYS) {
        if (NOT_BULK_SAVED.has(key)) continue;
        await setStateKey(key, characterState[key]);
    }
    // Save schema version to ensure future loads know the data format
    saveSchemaVersion();
}