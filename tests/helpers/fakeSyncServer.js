/**
 * A fake Supabase client for the change-set sync engine: the Stage 1 RPCs, with their
 * semantics copied from supabase/migrations/20261212120000_tos-save-parts.sql.
 *
 *   tos_apply_change_set(p_changes, p_device, p_client_schema)
 *   tos_get_changes(p_since)
 *   tos_create_backup(p_snapshot, p_reason, p_device)
 *   tos_list_backups()
 *   tos_get_backup(p_id)
 *
 * Arguments go through a JSON round trip, as on the wire (so `undefined` keys vanish).
 * What it can't model: Postgres numeric text forms (1.0), concurrent transactions (calls run
 * one at a time, in call order), and the legacy re-split trigger (use otherDevice instead).
 */

const MAX_BYTES = 4194304;
const MAX_ENTRIES = 500;
const PART_KEY_RE = /^(state\.|form\.)[^.]+$|^monthlyCompletedBooks$/;
const BACKUP_REASONS = new Set(['collision', 'before_restore', 'account_switch']);

// PostgREST picks a function by its exact argument-name set (none of these have defaults):
// a missing (undefined, so dropped from the body) or extra key never reaches the SQL.
const RPC_ARGS = {
  tos_apply_change_set: ['p_changes', 'p_client_schema', 'p_device'],
  tos_get_changes: ['p_since'],
  tos_create_backup: ['p_device', 'p_reason', 'p_snapshot'],
  tos_list_backups: [],
  tos_get_backup: ['p_id']
};

const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** jsonb::text, as Postgres prints it (", " and ": " separators), for the size checks. */
function jsonbText(value) {
  if (Array.isArray(value)) return `[${value.map(jsonbText).join(', ')}]`;
  if (isObject(value)) {
    return `{${Object.keys(value).map(k => `${JSON.stringify(k)}: ${jsonbText(value[k])}`).join(', ')}}`;
  }
  return JSON.stringify(value);
}
// UTF-8 byte length (jsdom has no TextEncoder)
const byteLength = (value) => unescape(encodeURIComponent(jsonbText(value))).length;

/**
 * @param {{ userId?: string, schemaVersion?: number }} [options] schemaVersion is the cloud
 *   save's schema once it exists (a save created by an apply takes the client's).
 */
export function createFakeSyncServer({ userId = 'u1', schemaVersion = 20 } = {}) {
  const server = {
    userId,
    hasSave: false,
    revision: 0,
    schemaVersion,
    /** @type {Map<string, {value: any, deleted: boolean, revision: number, device_id: string|null}>} */
    parts: new Map(),
    backups: [],
    calls: [],
    events: [],
    offline: false,
    offlineMode: 'throw',
    nextBackupId: 1,
    failures: new Map(),
    holds: new Map(),
    /** Rows the client inserted into tos_sync_events. */
    clientEvents: []
  };

  /** Live parts as a plain object { partKey: value }. */
  server.liveParts = () => {
    const out = {};
    for (const [key, p] of [...server.parts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (!p.deleted) out[key] = copy(p.value);
    }
    return out;
  };

  /**
   * Apply changes as another device, without a base check. Creates the save if needed.
   * @param {Object|Array} changes { partKey: value } or [{ part_key, value?, deleted? }]
   * @returns {number} the new revision
   */
  server.otherDevice = (changes, device = 'other-device') => {
    const list = Array.isArray(changes)
      ? changes
      : Object.entries(changes).map(([part_key, value]) => ({ part_key, value }));
    if (!server.hasSave) {
      server.hasSave = true;
      if (!Number.isInteger(server.schemaVersion)) server.schemaVersion = 20;
    }
    server.revision += 1;
    for (const c of list) {
      server.parts.set(c.part_key, {
        value: c.deleted ? null : copy(c.value),
        deleted: Boolean(c.deleted),
        revision: server.revision,
        device_id: device
      });
    }
    return server.revision;
  };

  /**
   * While offline, RPCs reject with TypeError('Failed to fetch') (mode 'throw'), or resolve
   * with { data: null, error: { message: 'TypeError: Failed to fetch' } } as supabase-js v2
   * usually does (mode 'error').
   */
  server.setOffline = (offline, mode = 'throw') => {
    server.offline = Boolean(offline);
    server.offlineMode = mode;
  };

  /**
   * Make the next call of an RPC wait until released. Its result is decided when it is
   * called (the server has already answered); only the response is late.
   * @returns {() => void} release
   */
  server.hold = (name) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    if (!server.holds.has(name)) server.holds.set(name, []);
    server.holds.get(name).push(gate);
    return () => release();
  };

  /** Every call of this RPC returns { data: null, error } until cleared with failRpc(name, null). */
  server.failRpc = (name, error = { message: 'boom' }) => {
    if (error) server.failures.set(name, error);
    else server.failures.delete(name);
  };

  function applyChangeSet({ p_changes, p_device, p_client_schema }) {
    if (!Array.isArray(p_changes) || p_client_schema === null || p_client_schema === undefined) {
      return { status: 'invalid' };
    }
    if (byteLength(p_changes) > MAX_BYTES || p_changes.length > MAX_ENTRIES) return { status: 'too_large' };
    if (p_changes.length === 0) return { status: 'invalid' };
    for (const e of p_changes) {
      const ok = isObject(e)
        && typeof e.part_key === 'string' && PART_KEY_RE.test(e.part_key)
        && typeof e.base_revision === 'number' && /^[0-9]{1,18}$/.test(String(e.base_revision))
        && (!has(e, 'deleted') || typeof e.deleted === 'boolean')
        && (e.deleted === true || has(e, 'value'))
        && (e.deleted === true || e.part_key !== 'monthlyCompletedBooks' || Array.isArray(e.value));
      if (!ok) return { status: 'invalid' };
    }
    if (new Set(p_changes.map(e => e.part_key)).size !== p_changes.length) return { status: 'invalid' };

    const device = typeof p_device === 'string' ? p_device.slice(0, 200) : null;
    if (server.hasSave && Number.isInteger(server.schemaVersion) && p_client_schema < server.schemaVersion) {
      server.events.push({ event_type: 'blocked', device });
      return { status: 'schema_blocked', schema_version: server.schemaVersion };
    }

    const conflicts = p_changes
      .map(e => ({ e, p: server.parts.get(e.part_key) }))
      .filter(({ e, p }) => (p ? p.revision : 0) !== e.base_revision)
      .sort((a, b) => (a.e.part_key < b.e.part_key ? -1 : a.e.part_key > b.e.part_key ? 1 : 0))
      .map(({ e, p }) => ({
        part_key: e.part_key,
        revision: p ? p.revision : 0,
        value: p ? copy(p.value) : null,
        deleted: p ? p.deleted : false
      }));
    if (conflicts.length > 0) {
      server.events.push({ event_type: 'conflict', device });
      return { status: 'conflict', revision: server.revision, conflicts };
    }

    const newRevision = server.revision + 1;
    for (const e of p_changes) {
      server.parts.set(e.part_key, {
        value: e.deleted === true ? null : copy(e.value),
        deleted: e.deleted === true,
        revision: newRevision,
        device_id: device
      });
    }
    server.revision = newRevision;
    // greatest(null, x) = x in Postgres
    server.schemaVersion = server.hasSave && Number.isInteger(server.schemaVersion)
      ? Math.max(server.schemaVersion, p_client_schema)
      : p_client_schema;
    server.hasSave = true;
    server.events.push({ event_type: 'push', device });
    return { status: 'applied', revision: newRevision };
  }

  function getChanges({ p_since }) {
    if (!server.hasSave) return { revision: 0, schema_version: null, reset: false, parts: [] };
    const since = p_since === null || p_since === undefined ? 0 : p_since;
    const reset = since > server.revision;
    const parts = [...server.parts]
      .filter(([, p]) => reset || p.revision > since)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([part_key, p]) => ({ part_key, value: copy(p.value), deleted: p.deleted, revision: p.revision }));
    return {
      revision: server.revision,
      schema_version: Number.isInteger(server.schemaVersion) ? server.schemaVersion : null,
      reset,
      parts
    };
  }

  function createBackup({ p_snapshot, p_reason, p_device }) {
    if (!BACKUP_REASONS.has(p_reason)) throw { message: 'invalid_reason', code: '22023' };
    if (!isObject(p_snapshot)) throw { message: 'invalid_snapshot', code: '22023' };
    if (byteLength(p_snapshot) > MAX_BYTES) throw { message: 'too_large', code: '54000' };
    const id = server.nextBackupId++;
    server.backups.push({
      id,
      snapshot: copy(p_snapshot),
      reason: p_reason,
      device_id: typeof p_device === 'string' ? p_device.slice(0, 200) : null,
      created_at: new Date().toISOString()
    });
    // The server keeps the newest 5 (tos_trim_backups, 20261215175424_tos-backups-keep-five).
    server.backups = server.backups.sort((a, b) => b.id - a.id).slice(0, 5).sort((a, b) => a.id - b.id);
    return id;
  }

  /** Newest first, with the snapshot's jsonb text length as `bytes`. */
  function listBackups() {
    return [...server.backups]
      .sort((a, b) => b.id - a.id)
      .map(b => ({ id: b.id, created_at: b.created_at, reason: b.reason, device_id: b.device_id, bytes: byteLength(b.snapshot) }));
  }

  /** The snapshot, or null when the id isn't one of this user's backups (or is gone). */
  function getBackup({ p_id }) {
    const found = server.backups.find(b => b.id === p_id);
    return found ? copy(found.snapshot) : null;
  }

  const handlers = {
    tos_apply_change_set: applyChangeSet,
    tos_get_changes: getChanges,
    tos_create_backup: createBackup,
    tos_list_backups: listBackups,
    tos_get_backup: getBackup
  };

  const client = {
    auth: {
      getSession: jest.fn(async () => ({ data: { session: { user: { id: server.userId } } }, error: null })),
      onAuthStateChange: jest.fn(),
      signOut: jest.fn(),
      signInWithOtp: jest.fn()
    },
    rpc: jest.fn(async (name, rawArgs) => {
      const args = copy(rawArgs || {});
      server.calls.push({ name, args });
      const gate = server.holds.get(name)?.shift();
      if (server.offline) {
        if (gate) await gate;
        if (server.offlineMode === 'error') {
          return { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } };
        }
        throw new TypeError('Failed to fetch');
      }
      let response;
      const expectedArgs = RPC_ARGS[name];
      const argNames = Object.keys(args).sort();
      if (!expectedArgs || argNames.join(',') !== expectedArgs.join(',')) {
        response = { data: null, error: { message: `Could not find the function public.${name}(${argNames.join(', ')})`, code: 'PGRST202' } };
      } else if (server.failures.has(name)) {
        response = { data: null, error: server.failures.get(name) };
      } else {
        try {
          response = { data: copy(handlers[name](args)), error: null };
        } catch (err) {
          response = { data: null, error: err };
        }
      }
      if (gate) await gate;
      return response;
    }),
    from: jest.fn((table) => {
      if (table === 'tos_sync_events') {
        // Client-logged events (RLS lets a user insert their own rows), kept for assertions.
        return {
          insert: jest.fn(async (row) => {
            if (server.offline) throw new TypeError('Failed to fetch');
            server.clientEvents.push(copy(row));
            return { error: null };
          })
        };
      }
      throw new Error(`fake sync server: unexpected table ${table}`);
    })
  };

  return { client, server };
}
