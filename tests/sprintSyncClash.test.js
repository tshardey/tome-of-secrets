/**
 * @jest-environment jsdom
 *
 * A sprint read on one device while another device changes atmospheres or sprints. The credit is
 * uploaded on the revision the page loaded with, so it clashes: the cloud's copy wins, the page
 * reloads, and the finished sprint is credited again onto that copy. Real engine, session and
 * adapter, against the fake sync server.
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests, beginInitialPullGate } from '../assets/js/services/syncBoot.js';
import { __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState, loadState, resetStateLoadedForTests } from '../assets/js/character-sheet/state.js';
import { createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

const MINUTE = 60_000;
const HEARTH = 'the-cozy-hearth';
const CANDLES = 'the-candlight-study';
const DAY = '2026-12-26';
const EVENING = new Date(2026, 11, 26, 20, 0);
const OTHER_SPRINT = {
    id: 'laptop', startedAt: '2026-12-26T12:00:00.000Z', plannedMinutes: 15, minutes: 15, finished: true,
    points: 20, atmospheres: [CANDLES], bookId: null, bookTitle: null
};
const active = (daysUsed, loggedOn = []) => ({ daysUsed, isActive: true, loggedOn });
const stored = (key) => JSON.parse(localStorage.getItem(key));

let phone;
let visibility;
const run = (ms = 5000) => jest.advanceTimersByTimeAsync(ms);

/**
 * Open the sheet as main.js does: the first sync, then the save, then the session.
 * `slow`: the first sync has not answered when the page stops waiting for it.
 */
async function openPhone({ client }, { slow = false } = {}) {
    closePhone();
    const reload = jest.fn();
    const engine = createSyncEngine({ supabase: client, userId: 'user-1', reload });
    const gate = beginInitialPullGate(60 * MINUTE);
    const started = engine.start();
    if (!slow) await started;
    gate.settle();
    resetStateLoadedForTests();
    await loadState();
    const adapter = new StateAdapter(characterState);
    const session = createSprintSession({ stateAdapter: adapter, getForcedBuffIds: () => [] });
    phone = { engine, adapter, session, reload, started };
}

function closePhone() {
    phone?.engine.stop();
    phone?.session.destroy();
    phone = null;
}

/** Let the phone sync, and reload it as often as its engine asks. */
async function letItSync(cloud) {
    await run();
    for (let i = 0; i < 5 && phone.reload.mock.calls.length > 0; i += 1) {
        await openPhone(cloud);
        await run();
    }
    expect(phone.reload).not.toHaveBeenCalled();
}

function show(state) {
    visibility.mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
}

/** The sprint and its day are in the cloud and on the phone, and both show the same. */
function expectSavedEverywhere(server, { sprints, buffs }) {
    const cloud = server.liveParts();
    expect(cloud['state.readingSprints'].map(({ id, points }) => [id, points])).toEqual(sprints);
    expect(cloud['state.atmosphericBuffs']).toEqual(buffs);
    expect(stored('readingSprints')).toEqual(cloud['state.readingSprints']);
    expect(stored('atmosphericBuffs')).toEqual(buffs);
    expect(phone.adapter.getReadingSprints()).toEqual(stored('readingSprints'));
}

let cloud;
beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(EVENING);
    localStorage.clear();
    resetSchemaWriteGateForTests();
    __setSyncStoreBackendForTests(null);
    __resetInitialPullGateForTests();
    Object.assign(characterState, createEmptyCharacterState());
    visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    ['error', 'warn', 'log'].forEach((name) => jest.spyOn(console, name).mockImplementation(() => {}));

    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    localStorage.setItem('atmosphericBuffs', JSON.stringify({ [HEARTH]: active(4), [CANDLES]: active(2) }));
    cloud = createFakeSyncServer({ userId: 'user-1' });
    await openPhone(cloud);
    await letItSync(cloud);
    expect(cloud.server.liveParts()['state.atmosphericBuffs'][HEARTH]).toEqual(active(4));
    phone.session.start({ plannedMinutes: 25, atmospheres: [HEARTH], book: null });
    await run();
});

afterEach(() => {
    closePhone();
    __resetInitialPullGateForTests();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

const onOtherDevice = {
    'a + tap': {
        parts: { 'state.atmosphericBuffs': { [HEARTH]: active(4), [CANDLES]: active(3, [DAY]) } },
        others: []
    },
    'a finished sprint': {
        parts: {
            'state.atmosphericBuffs': { [HEARTH]: active(4), [CANDLES]: active(3, [DAY]) },
            'state.readingSprints': [OTHER_SPRINT]
        },
        others: [['laptop', 20]]
    }
};

describe.each(Object.entries(onOtherDevice))('%s on the other device during the sprint', (_name, { parts, others }) => {
    const saved = (id) => ({
        sprints: [...others, [id, 30]],
        buffs: { [HEARTH]: active(5, [DAY]), [CANDLES]: active(3, [DAY]) }
    });

    test('the phone was locked until after the end', async () => {
        const { id } = stored('runningSprint');
        show('hidden');
        await run(0);
        cloud.server.otherDevice(parts);
        jest.setSystemTime(EVENING.getTime() + 40 * MINUTE);
        show('visible');
        await letItSync(cloud);

        // It did clash: without that, this test proves nothing.
        expect(cloud.server.backups.map(({ reason }) => reason)).toEqual(['collision']);
        expectSavedEverywhere(cloud.server, saved(id));
        expect(stored('runningSprint').result).toMatchObject({ minutes: 25, points: 30, logged: [HEARTH] });
    });

    test('the page was closed, and the next load did not wait for a slow network', async () => {
        const { id } = stored('runningSprint');
        closePhone();
        cloud.server.otherDevice(parts);
        jest.setSystemTime(EVENING.getTime() + 40 * MINUTE);
        const answer = cloud.server.hold('tos_get_changes');
        await openPhone(cloud, { slow: true });
        await run(1000);
        expect(phone.session.snapshot().phase).toBe('finished'); // credited on the old copy
        answer();
        await phone.started;
        await run(3 * MINUTE); // a credit from before the engine listened goes up with its next poll
        await letItSync(cloud);

        expect(cloud.server.backups.map(({ reason }) => reason)).toEqual(['collision']);
        expectSavedEverywhere(cloud.server, saved(id));
    });
});

test('without a clash the sprint is credited once, and a later load does not credit it again', async () => {
    const { id } = stored('runningSprint');
    const credit = jest.spyOn(StateAdapter.prototype, 'creditSprint');
    jest.setSystemTime(EVENING.getTime() + 25 * MINUTE);
    await letItSync(cloud);
    await openPhone(cloud);
    await letItSync(cloud);
    expect(credit).toHaveBeenCalledTimes(1);
    expect(cloud.server.backups).toEqual([]);
    expectSavedEverywhere(cloud.server, {
        sprints: [[id, 30]], buffs: { [HEARTH]: active(5, [DAY]), [CANDLES]: active(2) }
    });
});

test('a finished screen closed before the clash: the sprint is only in the backup (a known limit)', async () => {
    const { id } = stored('runningSprint');
    cloud.server.setOffline(true);
    jest.setSystemTime(EVENING.getTime() + 25 * MINUTE);
    await run();
    phone.session.dismiss();
    cloud.server.otherDevice(onOtherDevice['a + tap'].parts);
    cloud.server.setOffline(false);
    window.dispatchEvent(new Event('online'));
    await letItSync(cloud);
    expect(stored('readingSprints')).toEqual([]);
    expect(cloud.server.backups[0].snapshot.data.characterState.readingSprints.map((sprint) => sprint.id)).toEqual([id]);
});

test('restoring an older backup with the finished screen open credits the sprint again (a known limit)', async () => {
    const { id } = stored('runningSprint');
    const { data: backupId } = await cloud.client.rpc('tos_create_backup', {
        p_snapshot: { version: SCHEMA_VERSION, data: {
            formData: {}, monthlyCompletedBooks: [],
            characterState: { ...createEmptyCharacterState(), atmosphericBuffs: { [HEARTH]: active(1) } }
        } },
        p_reason: 'before_restore', p_device: 'phone'
    });
    jest.setSystemTime(EVENING.getTime() + 25 * MINUTE);
    await letItSync(cloud);
    expect(await phone.engine.restoreBackup(backupId)).toEqual({ status: 'restored' });
    await letItSync(cloud);
    expectSavedEverywhere(cloud.server, { sprints: [[id, 30]], buffs: { [HEARTH]: active(2, [DAY]) } });
});
