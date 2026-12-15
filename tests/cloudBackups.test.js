/**
 * @jest-environment jsdom
 *
 * Backups in the Cloud sheet (cloud save sync, Stage 3 Task 8): the list, and a restore that
 * asks first with an in-sheet two-step button (never a browser dialog).
 */
import { initCloudBackups, BACKUP_REASON_LABELS } from '../assets/js/ui/cloudBackups.js';
import { getDeviceId } from '../assets/js/services/syncStore.js';

const SECTION = `
    <section class="cloud-backups" id="cloud-backups" hidden>
        <h3 class="cloud-backups__title">Backups</h3>
        <ul class="cloud-backups__list" id="cloud-backups-list"></ul>
        <div class="auth-panel__hint" id="cloud-backups-message" aria-live="polite"></div>
    </section>`;

const THIS_DEVICE = () => getDeviceId();
const BACKUPS = () => [
    { id: 3, created_at: '2026-12-14T18:30:00.000Z', reason: 'before_restore', device_id: THIS_DEVICE(), bytes: 2048 },
    { id: 9, created_at: '2026-12-14T20:05:00.000Z', reason: 'collision', device_id: 'phone-123', bytes: 4096 },
    { id: 1, created_at: '2026-12-01T09:00:00.000Z', reason: 'account_switch', device_id: null, bytes: 1024 }
];

function fakeEngine(listResult = { status: 'ok', backups: BACKUPS() }) {
    return {
        listBackups: jest.fn(async () => listResult),
        restoreBackup: jest.fn(async () => ({ status: 'restored' }))
    };
}

const rows = () => [...document.querySelectorAll('.cloud-backups__item')];
const message = () => document.getElementById('cloud-backups-message').textContent;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const button = (row, text) => [...row.querySelectorAll('button')].find(b => b.textContent === text);

let engine;
let backups;

async function open(result) {
    engine = fakeEngine(result);
    backups = initCloudBackups({ getEngine: () => engine });
    backups.setSignedIn(true);
    await backups.refresh();
}

beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = SECTION;
    jest.spyOn(window, 'confirm').mockImplementation(() => true);
});

afterEach(() => {
    if (backups) backups.destroy();
    jest.restoreAllMocks();
});

describe('the Backups list', () => {
    test('lists_newest_first_with_reason_and_device_labels', async () => {
        await open();
        expect(document.getElementById('cloud-backups').hidden).toBe(false);
        expect(rows().map(r => r.dataset.backupId)).toEqual(['9', '3', '1']);
        expect(rows().map(r => r.querySelector('.cloud-backups__reason').textContent)).toEqual(['Clash', 'Before restore', 'Account switch']);
        expect(rows().map(r => r.querySelector('.cloud-backups__device').textContent)).toEqual(['Other device', 'This device', 'Other device']);
        const time = rows()[0].querySelector('time');
        expect(time.getAttribute('datetime')).toBe('2026-12-14T20:05:00.000Z');
        expect(time.textContent).toBe(new Date('2026-12-14T20:05:00.000Z').toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }));
        expect(BACKUP_REASON_LABELS).toEqual({ collision: 'Clash', before_restore: 'Before restore', account_switch: 'Account switch' });
        expect(message()).toBe('');
    });

    test('empty_list_says_no_backups_yet', async () => {
        await open({ status: 'ok', backups: [] });
        expect(rows()).toHaveLength(0);
        expect(message()).toBe('No backups yet. When your devices clash, or before a restore, your save is kept here.');
    });

    test('offline_list_shows_message_not_error_dump', async () => {
        await open({ status: 'offline' });
        expect(rows()).toHaveLength(0);
        expect(message()).toBe('You’re offline. Your backups show here when you’re back online.');
    });

    test('a failed list says so plainly', async () => {
        await open({ status: 'error' });
        expect(message()).toBe('Couldn’t load your backups. Try again later.');
    });

    test('signed out: hidden, and nothing is asked of the engine', async () => {
        engine = fakeEngine();
        backups = initCloudBackups({ getEngine: () => engine });
        backups.setSignedIn(false);
        await backups.refresh();
        expect(document.getElementById('cloud-backups').hidden).toBe(true);
        expect(engine.listBackups).not.toHaveBeenCalled();
    });

    test('opening the Cloud sheet refreshes the list', async () => {
        document.body.innerHTML += '<button data-sheet-open="cloud-sheet" id="pill">Cloud</button>';
        await open();
        expect(engine.listBackups).toHaveBeenCalledTimes(1);
        document.getElementById('pill').click();
        await flush();
        expect(engine.listBackups).toHaveBeenCalledTimes(2);
    });
});

describe('restoring a backup', () => {
    test('restore_needs_two_clicks_and_cancel_changes_nothing', async () => {
        await open();
        const row = rows()[0];
        button(row, 'Restore').click();
        expect(engine.restoreBackup).not.toHaveBeenCalled();
        expect(row.querySelector('.cloud-backups__ask').textContent).toBe('Restore this backup? Your current save is backed up first.');
        expect(button(row, 'Yes, restore')).toBeDefined();

        button(row, 'Cancel').click();
        expect(engine.restoreBackup).not.toHaveBeenCalled();
        expect(row.querySelector('.cloud-backups__ask')).toBeNull();
        expect(button(row, 'Restore')).toBeDefined();

        button(row, 'Restore').click();
        button(row, 'Yes, restore').click();
        await flush();
        expect(engine.restoreBackup).toHaveBeenCalledWith(9);
        expect(window.confirm).not.toHaveBeenCalled();
    });

    test('asking on one row puts any other row back', async () => {
        await open();
        button(rows()[0], 'Restore').click();
        button(rows()[1], 'Restore').click();
        expect(rows()[0].querySelector('.cloud-backups__ask')).toBeNull();
        expect(rows()[1].querySelector('.cloud-backups__ask')).not.toBeNull();
    });

    test.each([
        ['restored', 'Restored. Your previous save is kept as a backup.'],
        ['offline', 'Couldn’t restore: you’re offline.'],
        ['blocked', 'This backup was made by a newer version. Reload to update first.'],
        ['error', 'Couldn’t restore. Nothing was changed; try again in a moment.'],
        ['reload', 'Your save changed since this page opened. Close this and let the page reload, then restore.']
    ])('restore_shows_result_message (%s)', async (status, text) => {
        await open();
        engine.restoreBackup.mockResolvedValue({ status });
        const row = rows()[1];
        button(row, 'Restore').click();
        button(row, 'Yes, restore').click();
        expect(message()).toBe('Restoring…');
        expect([...document.querySelectorAll('.cloud-backups__item button')].every(b => b.disabled)).toBe(true);
        await flush();
        expect(message()).toBe(text);
        expect(engine.restoreBackup).toHaveBeenCalledWith(3);
        if (status !== 'restored') {
            expect([...document.querySelectorAll('.cloud-backups__item button')].some(b => b.disabled)).toBe(false);
        }
    });

    test('a restore that throws is reported, not left hanging', async () => {
        await open();
        engine.restoreBackup.mockRejectedValue(new Error('boom'));
        jest.spyOn(console, 'error').mockImplementation(() => {});
        button(rows()[0], 'Restore').click();
        button(rows()[0], 'Yes, restore').click();
        await flush();
        expect(message()).toBe('Couldn’t restore. Nothing was changed; try again in a moment.');
    });

    test('no engine (signed out meanwhile): nothing happens', async () => {
        await open();
        engine = null;
        button(rows()[0], 'Restore').click();
        button(rows()[0], 'Yes, restore').click();
        await flush();
        expect(message()).toBe('Couldn’t restore. Nothing was changed; try again in a moment.');
    });
});

describe('backups: review follow-ups', () => {
    test('a list answer arriving during a restore is dropped, and none after a success', async () => {
        await open();
        let finishRestore;
        engine.restoreBackup.mockImplementation(() => new Promise((resolve) => { finishRestore = resolve; }));
        let finishList;
        engine.listBackups.mockImplementation(() => new Promise((resolve) => { finishList = resolve; }));
        const late = backups.refresh(); // started before the click
        button(rows()[0], 'Restore').click();
        button(rows()[0], 'Yes, restore').click();
        finishList({ status: 'ok', backups: BACKUPS() });
        await late;
        expect([...document.querySelectorAll('.cloud-backups__item button')].every(b => b.disabled)).toBe(true);

        finishRestore({ status: 'restored' });
        await flush();
        engine.listBackups.mockResolvedValue({ status: 'ok', backups: BACKUPS() });
        await backups.refresh(); // the sheet opened again before the reload
        expect([...document.querySelectorAll('.cloud-backups__item button')].every(b => b.disabled)).toBe(true);
        expect(message()).toBe('Restored. Your previous save is kept as a backup.');
    });

    test('focus: Yes, restore on asking, back to Restore on Cancel and after a failure', async () => {
        await open();
        button(rows()[0], 'Restore').click();
        expect(document.activeElement.textContent).toBe('Yes, restore');
        expect(document.activeElement.getAttribute('aria-label')).toMatch(/^Yes, restore: Clash, Other device, /);
        button(rows()[0], 'Cancel').click();
        expect(document.activeElement.textContent).toBe('Restore');
        engine.restoreBackup.mockResolvedValue({ status: 'offline' });
        button(rows()[0], 'Restore').click();
        button(rows()[0], 'Yes, restore').click();
        await flush();
        expect(document.activeElement.textContent).toBe('Restore');
    });

    test('server strings stay text', async () => {
        await open({ status: 'ok', backups: [{ id: 2, created_at: '<b>x</b>', reason: '<img src=x onerror=alert(1)>', device_id: '<i>d</i>', bytes: 1 }] });
        expect(document.querySelector('.cloud-backups__item img')).toBeNull();
        expect(document.querySelector('.cloud-backups__item b')).toBeNull();
        expect(rows()[0].querySelector('.cloud-backups__reason').textContent).toBe('Backup');
    });

    test('a stale answer after sign-out shows nothing', async () => {
        await open();
        let finishList;
        engine.listBackups.mockImplementation(() => new Promise((resolve) => { finishList = resolve; }));
        const pending = backups.refresh();
        backups.setSignedIn(false);
        finishList({ status: 'ok', backups: BACKUPS() });
        await pending;
        expect(rows()).toHaveLength(0);
    });
});
