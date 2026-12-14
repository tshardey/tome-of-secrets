/**
 * The page's running sync engine, for features that change the save deliberately (the
 * library tidy). cloudAuth.js sets it when the signed-in account's engine starts and clears
 * it on sign-out; null means signed out (or not started yet).
 */
let activeEngine = null;

/** @param {Object|null} engine */
export function setActiveSyncEngine(engine) {
  activeEngine = engine || null;
}

/** @returns {Object|null} */
export function getActiveSyncEngine() {
  return activeEngine;
}
