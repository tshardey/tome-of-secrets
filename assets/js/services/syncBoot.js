/**
 * The v2 sync flag and the pre-render pull gate (cloud save sync, Stage 2).
 *
 * When the flag is on and a player is signed in, cloudAuth installs the gate before the
 * character sheet starts loading; loadState waits for it, so the sheet renders the save as it
 * stands after the first pull. The gate opens when the pull settles or after a short timeout,
 * whichever is first. With no gate installed (flag off, or any page that never installs one)
 * waitForInitialPull resolves at once.
 *
 * No imports: state.js imports this module, so it must not pull in the sync engine.
 */

const FLAG_KEY = 'tos_sync_v2';

let gate = null;

/** True when this browser opted into the v2 engine (`localStorage['tos_sync_v2'] === '1'`). */
export function isSyncV2Enabled() {
  try {
    return localStorage.getItem(FLAG_KEY) === '1';
  } catch (_e) {
    return false;
  }
}

/**
 * Let a phone (no console) switch engines from the address bar: `?sync=v2` turns the v2
 * engine on for this browser, `?sync=v1` turns it off. The parameter is then removed from the
 * address so a bookmark or reload doesn't repeat it. Any other value is left alone.
 * @returns {void}
 */
export function applySyncFlagFromUrl() {
  try {
    const url = new URL(window.location.href);
    const choice = url.searchParams.get('sync');
    if (choice !== 'v2' && choice !== 'v1') return;
    if (choice === 'v2') localStorage.setItem(FLAG_KEY, '1');
    else localStorage.removeItem(FLAG_KEY);
    url.searchParams.delete('sync');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch (_e) {
    // No URL, history or storage access: leave the flag as it is.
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
