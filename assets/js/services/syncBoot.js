/**
 * The pre-render pull gate (cloud save sync).
 *
 * When a player is signed in, cloudAuth installs the gate before the character sheet starts
 * loading; loadState waits for it, so the sheet renders the save as it stands after the first
 * sync. The gate opens when that sync settles or after a short timeout, whichever is first.
 * With no gate installed (a page that never installs one) waitForInitialPull resolves at once.
 *
 * No imports: state.js imports this module, so it must not pull in the sync engine.
 */

/** The old engine's per-browser switch (Stage 2), retired in Stage 3. */
const RETIRED_FLAG_KEY = 'tos_sync_v2';

let gate = null;

/**
 * Forget the retired engine switch: remove `tos_sync_v2` from storage, and strip a `?sync=`
 * parameter (once the way to flip it on a phone) from the address. Both are ignored now.
 * @returns {void}
 */
export function retireSyncSwitch() {
  try {
    if (localStorage.getItem(RETIRED_FLAG_KEY) !== null) localStorage.removeItem(RETIRED_FLAG_KEY);
  } catch (_e) {
    // Storage unavailable: nothing to forget.
  }
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('sync')) return;
    url.searchParams.delete('sync');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch (_e) {
    // No URL or history access: leave the address as it is.
  }
}

/**
 * Install the gate. It opens on settle() or after timeoutMs, whichever comes first.
 * @param {number} [timeoutMs]
 * @returns {{ settle(): void }}
 */
export function beginInitialPullGate(timeoutMs = 3000) {
  let open;
  const promise = new Promise((resolve) => { open = resolve; });
  const current = { promise, pending: true, timedOut: false, timer: null };
  const finish = (byTimeout) => {
    if (!current.pending) return;
    current.pending = false;
    current.timedOut = byTimeout;
    if (current.timer !== null) clearTimeout(current.timer);
    open();
  };
  current.timer = setTimeout(() => finish(true), timeoutMs);
  gate = current;
  return { settle: () => finish(false) };
}

/** Resolves when the installed gate opens; at once when none is installed. */
export function waitForInitialPull() {
  return gate ? gate.promise : Promise.resolve();
}

/**
 * True while an installed gate is still closed: the sheet hasn't loaded its save yet, so a
 * pull may still change what it will show without refreshing anything.
 */
export function isInitialPullPending() {
  return Boolean(gate && gate.pending);
}

/** For tests: forget any installed gate. */
export function __resetInitialPullGateForTests() {
  if (gate && gate.timer !== null) clearTimeout(gate.timer);
  gate = null;
}
