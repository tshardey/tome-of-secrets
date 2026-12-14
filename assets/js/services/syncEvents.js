/**
 * Best-effort client log of sync outcomes in `tos_sync_events` (RLS lets a user insert their
 * own rows). Never throws and never waits on a retry: logging must not break sync.
 */
const SYNC_EVENTS_TABLE = 'tos_sync_events';

/**
 * @param {Object} supabase a Supabase client
 * @param {string} userId
 * @param {string} eventType e.g. 'push', 'offline', 'blocked', 'action_needed', 'error'
 * @param {{ snapshotHash?: string|null, schemaVersion?: number|null, detail?: string|null }} [fields]
 * @returns {Promise<void>}
 */
export async function logSyncEvent(supabase, userId, eventType, { snapshotHash, schemaVersion, detail } = {}) {
  try {
    await supabase.from(SYNC_EVENTS_TABLE).insert({
      user_id: userId,
      event_type: eventType,
      snapshot_hash: snapshotHash ?? null,
      schema_version: schemaVersion ?? null,
      detail: detail ?? null
    });
  } catch (_e) {
    // Intentionally swallowed: logging must never break sync.
  }
}
