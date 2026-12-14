/**
 * Backups in the Cloud sheet (cloud save sync, Stage 3).
 *
 * Lists the signed-in account's cloud backups (newest first: what clashed, what was replaced by
 * a restore, what an account switch set aside) and restores one. A restore asks first with an
 * in-row two-step button; Cancel changes nothing. Never a browser dialog.
 *
 * Markup (in _includes/shell/sheets.html): #cloud-backups (the section, hidden while signed
 * out), #cloud-backups-list, #cloud-backups-message. Rows are built with DOM APIs, never
 * innerHTML, so nothing from the server is parsed as markup.
 */
import { getDeviceId } from '../services/syncStore.js';

/** Labels for the server's backup reasons (plain words: no "collision" jargon). */
export const BACKUP_REASON_LABELS = Object.freeze({
  collision: 'Clash',
  before_restore: 'Before restore',
  account_switch: 'Account switch'
});

const MESSAGES = {
  empty: 'No backups yet. When your devices clash, or before a restore, your save is kept here.',
  offline: 'You’re offline. Your backups show here when you’re back online.',
  listError: 'Couldn’t load your backups. Try again later.',
  restoring: 'Restoring…',
  restored: 'Restored. Your previous save is kept as a backup.',
  restoreOffline: 'Couldn’t restore: you’re offline.',
  restoreBlocked: 'This backup was made by a newer version. Reload to update first.',
  restoreError: 'Couldn’t restore. Nothing was changed; try again in a moment.',
  restoreReload: 'Your save changed since this page opened. Close this and let the page reload, then restore.'
};

const RESTORE_MESSAGES = {
  restored: MESSAGES.restored,
  offline: MESSAGES.restoreOffline,
  blocked: MESSAGES.restoreBlocked,
  reload: MESSAGES.restoreReload
};

/**
 * What a backup row shows. Pure.
 * @param {{id: number, created_at: string, reason: string, device_id: string|null}} backup
 * @param {string} deviceId this browser's device id
 * @returns {{id: number, reason: string, device: string, when: string, datetime: string}}
 */
export function backupRowView(backup, deviceId) {
  const date = new Date(backup.created_at);
  return {
    id: backup.id,
    reason: BACKUP_REASON_LABELS[backup.reason] || 'Backup',
    device: backup.device_id && backup.device_id === deviceId ? 'This device' : 'Other device',
    when: Number.isNaN(date.getTime())
      ? String(backup.created_at || '')
      : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
    datetime: String(backup.created_at || '')
  };
}

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className) {
  const node = make('button', `auth-panel__button ${className}`, label);
  node.type = 'button';
  return node;
}

/**
 * Wire the Backups section.
 * @param {{ getEngine: () => ({ listBackups: Function, restoreBackup: Function }|null) }} options
 * @returns {{ setSignedIn(signedIn: boolean): void, refresh(): Promise<void>, destroy(): void }}
 */
export function initCloudBackups({ getEngine }) {
  const section = document.getElementById('cloud-backups');
  const list = document.getElementById('cloud-backups-list');
  const messageNode = document.getElementById('cloud-backups-message');
  let signedIn = false;
  let busy = false;
  /** A restore succeeded: the page reloads in a moment, and nothing more can be asked of it. */
  let restored = false;
  let loadToken = 0;

  const setMessage = (text) => {
    if (messageNode) messageNode.textContent = text || '';
  };

  const setButtonsDisabled = (disabled) => {
    if (!list) return;
    list.querySelectorAll('button').forEach((b) => { b.disabled = disabled; });
  };

  /** Put a row's actions back to a single Restore button (named for its row). */
  function showRestoreButton(row) {
    const actions = row.querySelector('.cloud-backups__actions');
    const restore = button('Restore', 'cloud-backups__restore');
    if (row.dataset.label) restore.setAttribute('aria-label', `Restore: ${row.dataset.label}`);
    actions.replaceChildren(restore);
    return restore;
  }

  /** The second step: ask in the row itself. */
  function askInRow(row) {
    list.querySelectorAll('.cloud-backups__item').forEach((other) => {
      if (other !== row && other.querySelector('.cloud-backups__ask')) showRestoreButton(other);
    });
    const actions = row.querySelector('.cloud-backups__actions');
    const ask = make('p', 'cloud-backups__ask', 'Restore this backup? Your current save is backed up first.');
    ask.id = `cloud-backups-ask-${row.dataset.backupId}`;
    const confirm = button('Yes, restore', 'cloud-backups__confirm');
    if (row.dataset.label) confirm.setAttribute('aria-label', `Yes, restore: ${row.dataset.label}`);
    confirm.setAttribute('aria-describedby', ask.id);
    actions.replaceChildren(ask, confirm, button('Cancel', 'cloud-backups__cancel'));
    actions.querySelector('.cloud-backups__confirm').focus();
  }

  async function restore(row) {
    const engine = getEngine();
    busy = true;
    setButtonsDisabled(true);
    setMessage(MESSAGES.restoring);
    let status = 'error';
    try {
      if (engine) status = (await engine.restoreBackup(Number(row.dataset.backupId)))?.status || 'error';
    } catch (err) {
      console.error('Cloud backups: the restore failed.', err);
    }
    busy = false;
    setMessage(RESTORE_MESSAGES[status] || MESSAGES.restoreError);
    // Restored: the page reloads in a moment; until then nothing more can be asked of it.
    if (status === 'restored') {
      restored = true;
      return;
    }
    setButtonsDisabled(false);
    showRestoreButton(row).focus();
  }

  function onListClick(event) {
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    const row = target ? target.closest('.cloud-backups__item') : null;
    if (!row || busy || restored) return;
    if (target.classList.contains('cloud-backups__restore')) askInRow(row);
    else if (target.classList.contains('cloud-backups__cancel')) {
      showRestoreButton(row);
      row.querySelector('.cloud-backups__restore').focus();
    } else if (target.classList.contains('cloud-backups__confirm')) void restore(row);
  }

  function render(backups) {
    const deviceId = getDeviceId();
    const rows = [...backups]
      .sort((a, b) => b.id - a.id)
      .map((backup) => {
        const view = backupRowView(backup, deviceId);
        const row = make('li', 'cloud-backups__item');
        row.dataset.backupId = String(view.id);
        row.dataset.label = `${view.reason}, ${view.device}, ${view.when}`;
        const label = make('div', 'cloud-backups__label');
        label.append(
          make('span', 'cloud-backups__reason', view.reason),
          ' · ',
          make('span', 'cloud-backups__device', view.device)
        );
        const meta = make('div', 'auth-panel__meta cloud-backups__when');
        const time = make('time', '', view.when);
        time.setAttribute('datetime', view.datetime);
        meta.append(time);
        const actions = make('div', 'cloud-backups__actions');
        row.append(label, meta, actions);
        showRestoreButton(row);
        return row;
      });
    list.replaceChildren(...rows);
  }

  /** Load and show the list (only while signed in). */
  async function refresh() {
    if (!section || !list) return;
    section.hidden = !signedIn;
    if (!signedIn || busy || restored) return;
    const engine = getEngine();
    if (!engine) return;
    const token = ++loadToken;
    let result;
    try {
      result = await engine.listBackups();
    } catch (err) {
      console.error('Cloud backups: listing failed.', err);
      result = { status: 'error' };
    }
    // A newer load, a sign-out, or a restore started meanwhile: this answer is stale.
    if (token !== loadToken || !signedIn || busy || restored) return;
    if (result && result.status === 'ok') {
      render(result.backups || []);
      setMessage(result.backups && result.backups.length > 0 ? '' : MESSAGES.empty);
    } else {
      list.replaceChildren();
      setMessage(result && result.status === 'offline' ? MESSAGES.offline : MESSAGES.listError);
    }
  }

  // The Cloud sheet opens from any [data-sheet-open="cloud-sheet"] control: show it fresh.
  const onDocumentClick = (event) => {
    const opener = event.target instanceof Element ? event.target.closest('[data-sheet-open="cloud-sheet"]') : null;
    if (opener) void refresh();
  };
  list?.addEventListener('click', onListClick);
  document.addEventListener('click', onDocumentClick);

  return {
    setSignedIn(next) {
      signedIn = Boolean(next);
      if (section) section.hidden = !signedIn;
      if (!signedIn) {
        loadToken += 1;
        list?.replaceChildren();
        setMessage('');
      }
    },
    refresh,
    destroy() {
      list?.removeEventListener('click', onListClick);
      document.removeEventListener('click', onDocumentClick);
    }
  };
}
