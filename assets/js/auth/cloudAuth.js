import { getSupabaseConfig } from '../services/siteConfig.js';
import { getSupabaseClient } from '../services/supabaseClient.js';
import { beginInitialPullGate, retireSyncSwitch } from '../services/syncBoot.js';
import { createSyncEngine } from '../services/syncEngine.js';
import { setActiveSyncEngine, getActiveSyncEngine } from '../services/syncEngineRegistry.js';
import { initCloudBackups } from '../ui/cloudBackups.js';

/**
 * The engine's status, for the pill and the hint (the Stage 3 pill table). Never "Synced"
 * while changes wait: a `synced` status with changes waiting shows as `saving`.
 * - synced → signed-in, saving → saving, offline → offline (with the waiting count),
 *   reloading → reloading, blocked or action-needed → action-needed, anything else → error.
 * @param {{state: string, waiting: number}} status
 * @returns {{pill: 'signed-in'|'saving'|'offline'|'reloading'|'action-needed'|'error', hint: string|null, waiting: number}}
 */
function engineStatusView({ state, waiting = 0 }) {
  const changes = waiting === 1 ? '1 change' : `${waiting} changes`;
  const view = (pill, hint = null) => ({ pill, hint, waiting });
  switch (state) {
    case 'synced':
      return view(waiting > 0 ? 'saving' : 'signed-in');
    case 'saving':
      return view('saving');
    case 'reloading':
      // No hint of its own: a clash hint set just before the reload stays readable.
      return view('reloading');
    case 'offline':
      return view('offline', waiting > 0
        ? `Offline · ${changes} waiting. They upload when you’re back online.`
        : 'Offline. Cloud sync resumes when you’re back online.');
    case 'blocked':
    case 'action-needed':
      return view('action-needed',
        'This save was made by a newer Tome of Secrets, or changed in another tab. Reload to update; cloud sync is paused until then.');
    default:
      return view('error',
        `Cloud sync hit a problem${waiting > 0 ? ` (${changes} waiting)` : ''}. Your changes are kept on this device and sync retries. See the console for details.`);
  }
}

const COLLISION_HINT = 'This device’s changes clashed with your other device’s; they’re saved as a cloud backup.';
const REMOTE_PENDING_HINT = 'Updated on another device. This page reloads when you finish editing.';

function getRedirectTo() {
  // For magic links, Supabase is very strict: `emailRedirectTo` must be allowlisted
  // and should match the current environment (localhost vs production).
  //
  // Using the exact current page URL (minus hash) keeps the redirect on whatever
  // origin and path the player is on (localhost or the production domain), with
  // or without a `baseurl`.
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

/** Short labels for the header's Cloud Save pill, by state (the Stage 3 pill table). */
const CLOUD_PILL_LABELS = {
  'signed-in': 'Synced',
  saving: 'Saving…',
  offline: 'Offline',
  reloading: 'Updated · reloading',
  'action-needed': 'Action needed',
  error: 'Sync error',
  'signed-out': 'Sign in',
  disabled: 'Off',
};

/**
 * The one place cloud-save status is written: the Cloud sheet's `#auth-status` line and
 * the header pill `#cloud-pill` (its `data-state`, short label and accessible name).
 * @param {string} text full status, e.g. "Signed in as reader@example.com"
 * @param {'signed-in'|'saving'|'offline'|'reloading'|'action-needed'|'error'|'signed-out'|'disabled'} state
 * @param {{ waiting?: number }} [options] changes waiting to upload: "Offline · N" (omitted at 0)
 */
export function setCloudStatus(text, state, { waiting = 0 } = {}) {
  setText('auth-status', text);
  const pill = el('cloud-pill');
  if (!pill) return;
  let label = CLOUD_PILL_LABELS[state] || CLOUD_PILL_LABELS['signed-out'];
  if (state === 'offline' && waiting > 0) label = `${label} · ${waiting}`;
  pill.dataset.state = state;
  // The accessible name leads with the visible label (WCAG 2.5.3) so "Saving…" and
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
  // The old engine's per-browser switch (`tos_sync_v2`, `?sync=`) is gone: forget it.
  retireSyncSwitch();
  // The sheet waits for the first sync before it renders. The gate goes up before any await
  // (main.js starts the sheet right after this call) and opens in every path below.
  const gate = beginInitialPullGate();
  try {
    return await initializeCloudAuthInner();
  } finally {
    gate.settle();
  }
}

async function initializeCloudAuthInner() {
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
  // Cloud › Backups: listed fresh each time the sheet opens, while signed in.
  const backups = initCloudBackups({ getEngine: getActiveSyncEngine });

  // The sync engine: one per signed-in user.
  let engine = null;
  let engineUserId = null;
  let engineListeners = null;
  // True once the current engine's start() finished: until then the pill says Saving….
  let engineReady = false;
  // The full "Signed in as …" line, kept so the pill can show syncing/error and come back.
  let signedInText = 'Signed in';
  let signedIn = false;
  // Sync progress only shows while signed in: a sync that finishes after sign-out must not
  // flip the pill back to "Synced".
  function setSyncState(state, waiting = 0) {
    if (signedIn) setCloudStatus(signedInText, state, { waiting });
  }

  function applyEngineStatus(status) {
    const view = engineStatusView(status);
    setSyncState(view.pill, view.waiting);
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
    setSyncState('saving');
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
      stopEngine();
      backups.setSignedIn(false);
      return;
    }

    const username = session.user?.user_metadata?.user_name || session.user?.email || 'Signed in';
    signedInText = `Signed in as ${username}`;
    signedIn = true;
    // The engine's status decides the pill (never "Synced" before the first sync). On a token
    // refresh for the same account the engine keeps running, and the pill keeps its state.
    const view = engine && engineReady ? engineStatusView(engine.getStatus()) : { pill: 'saving', waiting: 0 };
    setCloudStatus(signedInText, view.pill, { waiting: view.waiting });
    if (!engine) setHint('Sync writes a single “cloud save” per account. Local-first; you can keep playing offline.');
    setEnabled('auth-sync-now', true);
    setEnabled('auth-sign-out', true);
    backups.setSignedIn(true);
    await startEngine(session.user.id);
    // The sheet may already be open (signed in from another tab): fill the list now.
    if (el('cloud-sheet') && !el('cloud-sheet').hidden) void backups.refresh();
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

      setHint('Magic link sent. Open it to finish signing in; your save syncs on its own after that.');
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
    if (!engine) return;
    const current = engine;
    try {
      setHint('Syncing…');
      setSyncState('saving');
      const status = await current.syncNow();
      if (engine !== current) return;
      applyEngineStatus(status);
      if (status.state === 'synced') setHint('Synced.');
    } catch (e) {
      console.error(e);
      if (engine !== current) return;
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


