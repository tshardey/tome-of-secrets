import { getSupabaseConfig } from '../services/siteConfig.js';
import { getSupabaseClient } from '../services/supabaseClient.js';
import { runExclusiveSync } from '../services/syncLock.js';
import { getLastSyncedAt, getLastSyncedSource, syncAuto, syncNow } from '../services/cloudSync.js';
import { AutoSyncScheduler } from './autoSyncScheduler.js';
import { STORAGE_KEYS, CHARACTER_STATE_KEYS } from '../character-sheet/storageKeys.js';
import { LARGE_STATE_KEYS } from '../character-sheet/persistence.js';
import { isSyncV2Enabled, beginInitialPullGate, applySyncFlagFromUrl } from '../services/syncBoot.js';
import { createSyncEngine } from '../services/syncEngine.js';
import { setActiveSyncEngine } from '../services/syncEngineRegistry.js';

/**
 * The v2 engine's status, for the pill and the hint (Stage 2 minimal version; Stage 3 adds
 * the real pill states). Never "Synced" while changes wait: the engine reports `saving` then.
 * @param {{state: string, waiting: number}} status
 * @returns {{pill: 'signed-in'|'syncing'|'error', hint: string|null}}
 */
function engineStatusView({ state, waiting }) {
  const changes = waiting === 1 ? '1 change' : `${waiting} changes`;
  switch (state) {
    case 'synced':
      return { pill: 'signed-in', hint: null };
    case 'saving':
      return { pill: 'syncing', hint: null };
    case 'offline':
      return {
        pill: 'error',
        hint: waiting > 0
          ? `Offline · ${changes} waiting. They upload when you’re back online.`
          : 'Offline. Cloud sync resumes when you’re back online.'
      };
    case 'blocked':
      return {
        pill: 'error',
        hint: 'This save was made by a newer Tome of Secrets, or changed in another tab. Reload to update; cloud sync is paused until then.'
      };
    case 'action-needed':
      return {
        pill: 'error',
        hint: 'This browser’s save belongs to another account, so cloud sync is paused for this one. Sign in with that account to sync it.'
      };
    default:
      return {
        pill: 'error',
        hint: `Cloud sync hit a problem${waiting > 0 ? ` (${changes} waiting)` : ''}. Your changes are kept on this device and sync retries. See the console for details.`
      };
  }
}

const COLLISION_HINT = 'This device’s changes clashed with your other device’s; they’re saved as a cloud backup.';
const REMOTE_PENDING_HINT = 'Updated on another device. This page reloads when you finish editing.';

function getRedirectTo() {
  // For magic links, Supabase is very strict: `emailRedirectTo` must be allowlisted
  // and should match the current environment (localhost vs production).
  //
  // Using the exact current page URL (minus hash) avoids baseurl/path mismatches
  // when running locally with a GitHub Pages `baseurl` configured.
  const url = new URL(window.location.href);
  url.hash = '';
  return url.toString();
}

function el(id) {
  return document.getElementById(id);
}

function setText(id, text) {
  const node = el(id);
  if (node) node.textContent = text;
}

/** Short labels for the header's Cloud Save pill, by state. */
const CLOUD_PILL_LABELS = {
  disabled: 'Off',
  'signed-out': 'Sign in',
  'signed-in': 'Synced',
  syncing: 'Syncing…',
  error: 'Sync error',
};

/**
 * The one place cloud-save status is written: the Cloud sheet's `#auth-status` line and
 * the header pill `#cloud-pill` (its `data-state`, short label and accessible name).
 * @param {string} text full status, e.g. "Signed in as reader@example.com"
 * @param {'disabled'|'signed-out'|'signed-in'|'syncing'|'error'} state
 */
export function setCloudStatus(text, state) {
  setText('auth-status', text);
  const pill = el('cloud-pill');
  if (!pill) return;
  const label = CLOUD_PILL_LABELS[state] || CLOUD_PILL_LABELS['signed-out'];
  pill.dataset.state = state;
  // The accessible name leads with the visible label (WCAG 2.5.3) so "Syncing…" and
  // "Sync error" are announced, then adds the full line when it says more.
  const name = text && text !== label ? `Cloud save: ${label}. ${text}` : `Cloud save: ${label}`;
  pill.setAttribute('aria-label', name);
  pill.title = name;
  const labelNode = pill.querySelector('.cloud-pill__label');
  if (labelNode) labelNode.textContent = label;
}

function setHint(text) {
  setText('auth-hint', text);
}

function setMeta(text) {
  setText('auth-last-sync', text);
}

function setEnabled(id, enabled) {
  const node = el(id);
  if (node) node.disabled = !enabled;
}

function formatAuthError(e) {
  const raw =
    (e && typeof e === 'object' && 'message' in e && e.message)
      ? String(e.message)
      : String(e);

  // Browser network errors are often opaque. Provide a human hint.
  const looksLikeNetworkError =
    raw.includes('Failed to fetch') ||
    raw.includes('NetworkError') ||
    raw.includes('Load failed') ||
    raw.includes('The Internet connection appears to be offline');

  if (looksLikeNetworkError) {
    const offlineHint = (typeof navigator !== 'undefined' && navigator.onLine === false)
      ? 'You appear to be offline.'
      : 'This looks like a network error.';

    return `${offlineHint} Make sure you’re connected to the internet (and DevTools “Offline” is disabled), then try again.`;
  }

  return raw;
}

export async function initializeCloudAuth() {
  // Cloud sync v2 (opt-in, localStorage tos_sync_v2 = '1'): the sheet waits for the first pull
  // before it renders. The gate goes up before any await (main.js starts the sheet right
  // after this call) and opens in every path below.
  applySyncFlagFromUrl();
  if (!isSyncV2Enabled()) return await initializeCloudAuthWith(false);
  const gate = beginInitialPullGate();
  try {
    return await initializeCloudAuthWith(true);
  } finally {
    gate.settle();
  }
}

/**
 * @param {boolean} syncV2 true: the change-set engine; false: today's engine, unchanged
 */
async function initializeCloudAuthWith(syncV2) {
  const panel = el('auth-panel');
  if (!panel) return;

  const { url, publishableKey } = getSupabaseConfig();
  const configured = Boolean(url) && Boolean(publishableKey);

  if (!configured) {
    setCloudStatus('Cloud save disabled', 'disabled');
    setHint('Set Supabase config in _config.yml (supabase_url and supabase_publishable_key), then restart Jekyll to enable cloud save.');
    setEnabled('auth-sign-in', false);
    setEnabled('auth-sync-now', false);
    setEnabled('auth-sign-out', false);
    return;
  }

  // The page's one client: cloud save and the household library share its auth session.
  const supabase = await getSupabaseClient();
  if (!supabase) return;

  const signInBtn = el('auth-sign-in');
  const syncBtn = el('auth-sync-now');
  const signOutBtn = el('auth-sign-out');
  const emailInput = el('auth-email');

  setEnabled('auth-sign-in', true);

  let autoSyncTimer = null;
  let autoSyncVisibilityHandler = null;
  let autoSyncStorageHandler = null;
  let autoSyncLocalStateHandler = null;
  let syncScheduler = null;
  let lastAutoStatus = '';
  // v2 engine (only when syncV2): one per signed-in user.
  let engine = null;
  let engineUserId = null;
  let engineListeners = null;
  // True once the current engine's start() finished: until then the pill says Syncing….
  let engineReady = false;
  // The full "Signed in as …" line, kept so the pill can show syncing/error and come back.
  let signedInText = 'Signed in';
  let signedIn = false;
  // Sync progress only shows while signed in: a sync that finishes after sign-out must not
  // flip the pill back to "Synced".
  function setSyncState(state) {
    if (signedIn) setCloudStatus(signedInText, state);
  }
  
  // Allowlist for storage event filtering (localStorage keys that trigger sync)
  const CLOUD_SYNCED_KEYS = new Set([
    STORAGE_KEYS.CHARACTER_SHEET_FORM,
    STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS,
    // Small character state keys (not in LARGE_STATE_KEYS, stored in localStorage)
    ...CHARACTER_STATE_KEYS.filter(key => !LARGE_STATE_KEYS.has(key))
  ]);

  function updateLastSyncedUI() {
    const at = getLastSyncedAt();
    const source = getLastSyncedSource();
    if (!at) {
      setMeta('');
      return;
    }
    const when = new Date(at);
    const label = isNaN(when.getTime()) ? at : when.toLocaleString();
    const sourceLabel = source ? ` (${source})` : '';
    setMeta(`Last synced: ${label}${sourceLabel}`);
  }

  // A tab loaded before v2 was switched on (in another tab, or from ?sync=v2) still runs the
  // old engine. It must not sync any more: it would upload its whole save over the v2 engine's
  // changes. It stops and asks for a reload, which starts the v2 engine.
  const SWITCHED_TO_V2 = Object.freeze({ action: 'switched', detail: '' });
  function stopIfSwitchedToV2() {
    if (!isSyncV2Enabled()) return false;
    stopAutoSync();
    setSyncState('error');
    setHint('Cloud sync was upgraded in another tab. Reload this tab to keep syncing.');
    return true;
  }

  async function runAutoSyncOnce() {
    if (stopIfSwitchedToV2()) return;
    try {
      // Waits for any sync (manual, auto or the book review) in this or another tab, then
      // builds its snapshot from what that one left behind.
      const result = await runExclusiveSync(() => {
        // Checked again inside the lock: the wait may have been for the v2 engine.
        if (isSyncV2Enabled()) return SWITCHED_TO_V2;
        setSyncState('syncing');
        return syncAuto(supabase);
      });
      if (result === SWITCHED_TO_V2) {
        stopIfSwitchedToV2();
        return;
      }
      setSyncState('signed-in');
      // Only surface useful info; avoid spamming.
      if (result.action === 'push') {
        setHint('Auto-synced to cloud.');
        updateLastSyncedUI();
        lastAutoStatus = 'push';
      } else if (result.action === 'pull') {
        // Safe auto-pull only happens when local is unchanged since last sync.
        setHint('Auto-pulled newer cloud save. Reload recommended to refresh the UI.');
        updateLastSyncedUI();
        lastAutoStatus = 'pull';
      } else if (result.action === 'blocked') {
        // A newer Tome of Secrets wrote this save (or the cloud's). Say so once.
        if (lastAutoStatus !== 'blocked') {
          setHint(`${result.detail}`);
          lastAutoStatus = 'blocked';
        }
      } else if (result.action === 'manual_required') {
        // Nudge once per state to avoid spam.
        if (lastAutoStatus !== 'manual_required') {
          setHint(`${result.detail}`);
          lastAutoStatus = 'manual_required';
        }
      }
    } catch (e) {
      console.error(e);
      setSyncState('error');
      // Don't spam errors; just show a gentle message.
      if (lastAutoStatus !== 'error') {
        setHint(`Auto-sync paused: ${formatAuthError(e)}`);
        lastAutoStatus = 'error';
      }
    }
  }

  function applyEngineStatus(status) {
    const view = engineStatusView(status);
    setSyncState(view.pill);
    if (view.hint) {
      setHint(view.hint);
    } else if (status.state === 'synced') {
      setMeta(`Last synced: ${new Date().toLocaleString()}`);
    }
  }

  async function startEngine(userId) {
    if (engine && engineUserId === userId) return;
    stopEngine();
    engineUserId = userId;
    engineReady = false;
    engine = createSyncEngine({ supabase, userId });
    setActiveSyncEngine(engine);
    // During start() a passing 'synced' (e.g. after the pull, before the flush) isn't final.
    const onStatus = (e) => {
      if (!engineReady && e.detail?.state === 'synced') return;
      applyEngineStatus(e.detail);
    };
    const onNotice = (e) => {
      if (e.detail?.kind === 'collision') setHint(COLLISION_HINT);
      else if (e.detail?.kind === 'remote-update-pending') setHint(REMOTE_PENDING_HINT);
    };
    window.addEventListener('tos:syncStatus', onStatus);
    window.addEventListener('tos:syncNotice', onNotice);
    engineListeners = () => {
      window.removeEventListener('tos:syncStatus', onStatus);
      window.removeEventListener('tos:syncNotice', onNotice);
    };
    setSyncState('syncing');
    const current = engine;
    try {
      await current.start();
    } catch (e) {
      console.error(e);
    }
    if (engine === current) {
      engineReady = true;
      applyEngineStatus(current.getStatus());
    }
  }

  function stopEngine() {
    if (engine) engine.stop();
    setActiveSyncEngine(null);
    if (engineListeners) engineListeners();
    engine = null;
    engineUserId = null;
    engineListeners = null;
    engineReady = false;
  }

  function startAutoSync() {
    // Prevent duplicate listeners: check if scheduler already exists
    if (syncScheduler) return;
    
    // Create sync scheduler with 3 second debounce
    syncScheduler = new AutoSyncScheduler(runAutoSyncOnce, 3000);
    
    // Event-driven sync: local state changes
    autoSyncLocalStateHandler = (e) => {
      syncScheduler.requestSync(`local_change:${e.detail?.source || 'unknown'}`);
    };
    window.addEventListener('tos:localStateChanged', autoSyncLocalStateHandler);
    
    // Cross-tab localStorage changes
    autoSyncStorageHandler = (e) => {
      if (e.key && CLOUD_SYNCED_KEYS.has(e.key)) {
        syncScheduler.requestSync(`storage_event:${e.key}`);
      }
    };
    window.addEventListener('storage', autoSyncStorageHandler);
    
    // Visibility change: immediate sync (catches stale sessions)
    autoSyncVisibilityHandler = () => {
      if (document.visibilityState === 'visible' && syncScheduler) {
        void syncScheduler.immediateSync();
      }
    };
    document.addEventListener('visibilitychange', autoSyncVisibilityHandler);
    
    // Fallback polling: reduced frequency (3 minutes) for edge cases
    autoSyncTimer = window.setInterval(() => {
      if (syncScheduler) {
        syncScheduler.requestSync('polling_fallback');
      }
    }, 180_000); // 3 minutes
  }

  function stopAutoSync() {
    stopEngine();
    if (autoSyncTimer) {
      window.clearInterval(autoSyncTimer);
      autoSyncTimer = null;
    }
    if (autoSyncVisibilityHandler) {
      document.removeEventListener('visibilitychange', autoSyncVisibilityHandler);
      autoSyncVisibilityHandler = null;
    }
    if (autoSyncStorageHandler) {
      window.removeEventListener('storage', autoSyncStorageHandler);
      autoSyncStorageHandler = null;
    }
    if (autoSyncLocalStateHandler) {
      window.removeEventListener('tos:localStateChanged', autoSyncLocalStateHandler);
      autoSyncLocalStateHandler = null;
    }
    if (syncScheduler) {
      syncScheduler.cancelPendingSync();
      syncScheduler = null;
    }
  }

  async function refreshUI() {
    const { data } = await supabase.auth.getSession();
    const session = data?.session || null;

    if (!session) {
      signedIn = false;
      setCloudStatus('Signed out', 'signed-out');
      setHint('Enter your email to get a magic link for cloud sync.');
      setMeta('');
      setEnabled('auth-sync-now', false);
      setEnabled('auth-sign-out', false);
      stopAutoSync();
      return;
    }

    const username = session.user?.user_metadata?.user_name || session.user?.email || 'Signed in';
    const nextText = `Signed in as ${username}`;
    // onAuthStateChange also fires on token refresh: keep a showing Syncing…/Sync error
    // for the same account instead of snapping back to Synced.
    const pillState = el('cloud-pill')?.dataset.state;
    const keepSyncState = signedIn && nextText === signedInText
      && (pillState === 'syncing' || pillState === 'error');
    signedInText = nextText;
    signedIn = true;
    if (syncV2) {
      // The engine's status decides the pill (never "Synced" before the first sync).
      setCloudStatus(signedInText, engine && engineReady ? engineStatusView(engine.getStatus()).pill : 'syncing');
      if (!engine) setHint('Sync writes a single “cloud save” per account. Local-first; you can keep playing offline.');
      setEnabled('auth-sync-now', true);
      setEnabled('auth-sign-out', true);
      await startEngine(session.user.id);
      return;
    }
    if (!keepSyncState) setCloudStatus(signedInText, 'signed-in');
    setHint('Sync writes a single “cloud save” per account. Local-first; you can keep playing offline.');
    updateLastSyncedUI();
    setEnabled('auth-sync-now', true);
    setEnabled('auth-sign-out', true);
    // A token refresh must not restart the old engine in a tab that v2 has since replaced.
    if (stopIfSwitchedToV2()) return;
    startAutoSync();
  }

  signInBtn?.addEventListener('click', async () => {
    try {
      const email = (emailInput?.value || '').trim();
      if (!email) {
        setHint('Enter an email address first.');
        return;
      }

      setHint('Sending magic link… check your email.');
      const emailRedirectTo = getRedirectTo();
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo }
      });
      if (error) throw error;

      setHint('Magic link sent. Open it to finish signing in, then come back and click “Sync now”.');
    } catch (e) {
      console.error(e);
      setHint(`Failed to send magic link: ${formatAuthError(e)}`);
    }
  });

  signOutBtn?.addEventListener('click', async () => {
    try {
      await supabase.auth.signOut();
      await refreshUI();
    } catch (e) {
      console.error(e);
      setHint('Failed to sign out. Check console.');
    }
  });

  syncBtn?.addEventListener('click', async () => {
    if (syncV2) {
      if (!engine) return;
      const current = engine;
      try {
        setHint('Syncing…');
        setSyncState('syncing');
        const status = await current.syncNow();
        if (engine !== current) return;
        applyEngineStatus(status);
        if (status.state === 'synced') setHint('Synced.');
      } catch (e) {
        console.error(e);
        setSyncState('error');
        setHint(`Sync failed: ${formatAuthError(e)}`);
      }
      return;
    }
    if (stopIfSwitchedToV2()) return;
    try {
      setHint('Syncing…');
      
      // Cancel any pending debounced auto-sync (manual sync takes priority)
      if (syncScheduler) {
        syncScheduler.cancelPendingSync();
      }
      
      // Run manual sync (can prompt for conflicts) once any sync in flight, in this or
      // another tab, has finished.
      setSyncState('syncing');
      const result = await runExclusiveSync(() => (isSyncV2Enabled() ? SWITCHED_TO_V2 : syncNow(supabase)));
      if (result === SWITCHED_TO_V2) {
        stopIfSwitchedToV2();
        return;
      }
      setSyncState('signed-in');
      setHint(result.detail + (result.action === 'pull' ? ' Reload the page to apply UI updates.' : ''));
      updateLastSyncedUI();
      if (result.action === 'pull') {
        // The underlying storage is updated; a reload is the simplest way to refresh all controllers/pages.
        // Give the user a moment to read the hint.
        setTimeout(() => window.location.reload(), 250);
      }
    } catch (e) {
      console.error(e);
      setSyncState('error');
      setHint(`Sync failed: ${formatAuthError(e)}`);
    }
  });

  supabase.auth.onAuthStateChange(() => {
    void refreshUI();
  });

  // Initial UI state
  await refreshUI();
}


