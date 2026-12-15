/**
 * @jest-environment jsdom
 *
 * The "Tidy your ToS library" review screen (Plan 4, Task 10): the panel, its rows, apply
 * and restore, the simple version, and the reminder banner (D9, D10). All titles, authors
 * and ids are invented.
 */
jest.mock('../assets/js/services/LibraryTidyService.js', () => {
  const actual = jest.requireActual('../assets/js/services/LibraryTidyService.js');
  return {
    ...actual,
    applyTidy: jest.fn((...args) => actual.applyTidy(...args)),
    restoreRemovedBooks: jest.fn((...args) => actual.restoreRemovedBooks(...args))
  };
});
jest.mock('../assets/js/character-sheet/persistence.js', () => {
  const actual = jest.requireActual('../assets/js/character-sheet/persistence.js');
  return { ...actual, setStateKey: jest.fn((...args) => actual.setStateKey(...args)) };
});
jest.mock('../assets/js/ui/confirmDialog.js', () => ({
  confirmDialog: jest.fn(() => Promise.resolve(true))
}));
jest.mock('../assets/js/tabs.js', () => ({
  switchToTab: jest.fn()
}));

import { applyTidy, restoreRemovedBooks } from '../assets/js/services/LibraryTidyService.js';
import { setStateKey } from '../assets/js/character-sheet/persistence.js';
import { confirmDialog } from '../assets/js/ui/confirmDialog.js';
import { setActiveSyncEngine } from '../assets/js/services/syncEngineRegistry.js';
import { switchToTab } from '../assets/js/tabs.js';
import { LibraryTidyController, TIDY_REMIND_AFTER_DAYS, tidyConfirmBody } from '../assets/js/controllers/LibraryTidyController.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { SCHEMA_VERSION } from '../assets/js/character-sheet/dataValidator.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-11-11T12:00:00.000Z');
const HOUSEHOLD = '00000000-0000-4000-8000-0000000000aa';
const USER = '00000000-0000-4000-8000-0000000000bb';
const pad = (n) => String(n).padStart(12, '0');
const bookId = (n) => `10000000-0000-4000-8000-${pad(n)}`;
const libId = (n) => `20000000-0000-4000-8000-${pad(n)}`;
const FIRST = ['Salt', 'Glass', 'Amber', 'Cinder', 'Hollow', 'Lantern', 'Willow', 'Ember', 'Raven', 'Marble'];
const SECOND = ['Road', 'Orchard', 'Tide', 'Crown', 'Garden', 'Harbour'];
const titleFor = (n) => `${FIRST[n % 10]} ${SECOND[Math.floor(n / 10) % 6]}`;

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
async function settle() {
  for (let i = 0; i < 8; i += 1) await flush();
}

function makeBook(n, extra = {}) {
  return {
    id: bookId(n),
    title: titleFor(n),
    author: 'Member A',
    cover: null,
    pageCount: null,
    status: 'reading',
    dateAdded: '2026-01-01T00:00:00.000Z',
    dateCompleted: null,
    links: { questIds: [], curriculumPromptIds: [] },
    tags: [],
    type: 'unsorted',
    libraryBookId: null,
    libraryTagsBase: null,
    shelfMatchDismissed: null,
    ...extra
  };
}

function makeLibraryBook(n, extra = {}) {
  return {
    id: libId(n),
    title: titleFor(n),
    authors: ['Member A'],
    coverUrl: null,
    pageCount: null,
    seriesName: null,
    seriesVolume: null,
    editionLabels: [],
    tags: [],
    ...extra
  };
}

function makeCatalog(libraryBooks) {
  return { status: 'ready', userId: USER, householdId: HOUSEHOLD, books: libraryBooks, tagsAvailable: true, fetchedAt: 1 };
}

const range = (from, to) => Array.from({ length: to - from }, (_, i) => from + i);

function makeAdapter(books, tidy = {}, extra = {}) {
  const state = createEmptyCharacterState();
  state[STORAGE_KEYS.BOOKS] = Object.fromEntries(books.map(b => [b.id, b]));
  state[STORAGE_KEYS.BOOK_TIDY] = { status: 'pending', postponedAt: null, completedAt: null, removedBooks: {}, ...tidy };
  Object.assign(state, extra);
  localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
  for (const [key, value] of Object.entries(state)) localStorage.setItem(key, JSON.stringify(value));
  return new StateAdapter(state);
}

function signedInClient() {
  return { auth: { getSession: jest.fn(() => Promise.resolve({ data: { session: { user: { id: USER } } }, error: null })) } };
}

function signedOutClient() {
  return { auth: { getSession: jest.fn(() => Promise.resolve({ data: { session: null }, error: null })) } };
}

function makeCatalogService(catalog) {
  return {
    getCatalog: jest.fn(() => Promise.resolve(catalog)),
    peek: jest.fn(() => catalog),
    addTags: jest.fn(() => Promise.resolve())
  };
}

function setupDom() {
  document.body.innerHTML = `
    <div id="library-tidy-banner" class="library-tidy-banner" hidden>
      <span id="library-tidy-banner-text"></span>
      <button type="button" id="library-tidy-banner-open">Open</button>
      <button type="button" id="library-tidy-banner-later">Later</button>
    </div>
    <form id="character-sheet">
      <div data-tab-panel="library">
        <div id="library-tidy-panel" class="rpg-panel" hidden>
          <div class="rpg-panel-header"><h2 class="rpg-panel-title">Tidy your ToS library</h2></div>
          <div class="rpg-panel-body">
            <div id="library-tidy-body"></div>
            <div id="library-tidy-message" role="status"></div>
          </div>
        </div>
      </div>
    </form>`;
  document.getElementById('library-tidy-panel').scrollIntoView = jest.fn();
}

let controller = null;

async function start(adapter, { client = signedOutClient(), catalogService = null, now = () => NOW } = {}) {
  controller = new LibraryTidyController(adapter, document.getElementById('character-sheet'), {
    libraryCatalog: catalogService,
    getSupabaseClient: () => Promise.resolve(client),
    now
  });
  await controller.initialize();
  await settle();
  return controller;
}

const panel = () => document.getElementById('library-tidy-panel');
const banner = () => document.getElementById('library-tidy-banner');
// The signed-in account's sync engine (only its deliberate-change methods are used here).
const checkReadyForDeliberateChange = jest.fn(() => Promise.resolve({ ok: true }));
const pushDeliberateChange = jest.fn(() => Promise.resolve(true));

const row = (id) => document.querySelector(`.library-tidy-row[data-book-id="${id}"]`);
const message = () => document.getElementById('library-tidy-message').textContent.trim();
const applyBtn = () => document.querySelector('.library-tidy-apply-btn');

beforeEach(() => {
  localStorage.clear();
  setupDom();
  jest.clearAllMocks();
  confirmDialog.mockImplementation(() => Promise.resolve(true));
  checkReadyForDeliberateChange.mockImplementation(() => Promise.resolve({ ok: true }));
  pushDeliberateChange.mockImplementation(() => Promise.resolve(true));
  setActiveSyncEngine({ prepareDeliberateChange: checkReadyForDeliberateChange, pushDeliberateChange });
  const actual = jest.requireActual('../assets/js/services/LibraryTidyService.js');
  applyTidy.mockImplementation((...args) => actual.applyTidy(...args));
  restoreRemovedBooks.mockImplementation((...args) => actual.restoreRemovedBooks(...args));
  const persistence = jest.requireActual('../assets/js/character-sheet/persistence.js');
  setStateKey.mockImplementation((...args) => persistence.setStateKey(...args));
});

afterEach(() => {
  if (controller) controller.destroy();
  controller = null;
});

describe('panel visibility', () => {
  test('shows while the status is not done', async () => {
    await start(makeAdapter([makeBook(1)]));
    expect(panel().hidden).toBe(false);
    expect(document.getElementById('library-tidy-body').textContent).toContain('1 book to sort.');
  });

  test('shows while postponed', async () => {
    await start(makeAdapter([makeBook(1)], { status: 'postponed', postponedAt: new Date(NOW).toISOString() }));
    expect(panel().hidden).toBe(false);
  });

  test('hides when done', async () => {
    await start(makeAdapter([makeBook(1, { type: 'ebook' })], { status: 'done' }));
    expect(panel().hidden).toBe(true);
  });

  test('hides once the last Unsorted book is sorted', async () => {
    const adapter = makeAdapter([makeBook(1)]);
    await start(adapter);
    row(bookId(1)).querySelector('.library-tidy-type-btn[data-type="ebook"]').click();
    applyBtn().click();
    await settle();
    expect(adapter.getBookTidy().status).toBe('done');
    expect(panel().hidden).toBe(true);
  });
});

describe('banner', () => {
  test('shows on load when pending', async () => {
    await start(makeAdapter([makeBook(1), makeBook(2)]));
    expect(banner().hidden).toBe(false);
    expect(document.getElementById('library-tidy-banner-text').textContent).toBe('Tidy your ToS library — 2 books to sort.');
  });

  test('stays hidden when done', async () => {
    await start(makeAdapter([makeBook(1, { type: 'ebook' })], { status: 'done' }));
    expect(banner().hidden).toBe(true);
  });

  test('Later sets postponed and postponedAt, and hides the banner', async () => {
    const adapter = makeAdapter([makeBook(1)]);
    await start(adapter);
    document.getElementById('library-tidy-banner-later').click();
    await settle();
    const tidy = adapter.getBookTidy();
    expect(tidy.status).toBe('postponed');
    expect(tidy.postponedAt).toBe(new Date(NOW).toISOString());
    expect(banner().hidden).toBe(true);
    // The panel still shows: postponing never hides the review.
    expect(panel().hidden).toBe(false);
  });

  test(`stays hidden at day 6 and shows again at day ${TIDY_REMIND_AFTER_DAYS}`, async () => {
    expect(TIDY_REMIND_AFTER_DAYS).toBe(7);
    const postponedAt = new Date(NOW).toISOString();
    await start(makeAdapter([makeBook(1)], { status: 'postponed', postponedAt }), { now: () => NOW + 6 * DAY_MS });
    expect(banner().hidden).toBe(true);
    controller.destroy();

    setupDom();
    await start(makeAdapter([makeBook(1)], { status: 'postponed', postponedAt }), { now: () => NOW + 7 * DAY_MS });
    expect(banner().hidden).toBe(false);
  });

  test('Open switches to the Library tab and scrolls to the panel', async () => {
    await start(makeAdapter([makeBook(1)]));
    document.getElementById('library-tidy-banner-open').click();
    expect(switchToTab).toHaveBeenCalledWith('library');
    expect(panel().scrollIntoView).toHaveBeenCalled();
  });

  test('there is no control that sets done without sorting', async () => {
    const adapter = makeAdapter([makeBook(1), makeBook(2)]);
    await start(adapter);
    const labels = [...document.querySelectorAll('#library-tidy-banner button, .library-tidy-footer button')]
      .map(button => button.textContent.trim());
    expect(labels.filter(label => /never|skip|dismiss|don't|hide|done/i.test(label))).toEqual([]);
    for (const id of ['library-tidy-banner-open', 'library-tidy-banner-later']) {
      document.getElementById(id).click();
      await settle();
      expect(adapter.getBookTidy().status).not.toBe('done');
    }
    document.querySelector('.library-tidy-later-btn').click();
    await settle();
    expect(adapter.getBookTidy().status).toBe('postponed');
    // Apply with nothing chosen changes nothing.
    expect(applyBtn().disabled).toBe(true);
    applyBtn().click();
    await settle();
    expect(applyTidy).not.toHaveBeenCalled();
    expect(adapter.getBookTidy().status).not.toBe('done');
  });
});

describe('rows (signed in, library ready)', () => {
  function scenario52() {
    // 52 Unsorted books; the first 45 are on our shelf under the same title and author.
    const books = range(0, 52).map(n => makeBook(n));
    const catalog = makeCatalog(range(0, 45).map(n => makeLibraryBook(n)));
    return { adapter: makeAdapter(books), catalogService: makeCatalogService(catalog) };
  }

  test('a preselected row renders checked with the removal outcome line', async () => {
    const { adapter, catalogService } = scenario52();
    await start(adapter, { client: signedInClient(), catalogService });
    const r = row(bookId(3));
    const box = r.querySelector('input.library-tidy-preselect');
    expect(box.checked).toBe(true);
    expect(r.textContent).toContain(`On our shelf: ${titleFor(3)}`);
    expect(r.querySelector('.library-tidy-outcome').textContent).toBe('Will be removed from ToS (stays in the library)');
    expect(applyBtn().textContent).toBe('Apply 45 choices');
  });

  test('a protected preselected row says it will link and keep its quests, and has no Drop', async () => {
    const books = [makeBook(1, { status: 'completed', dateCompleted: '2026-02-01' }), makeBook(2)];
    const adapter = makeAdapter(books);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(1)]));
    await start(adapter, { client: signedInClient(), catalogService });
    expect(row(bookId(1)).querySelector('.library-tidy-outcome').textContent).toBe('Will link to the library (keeps its quests)');
    // Unchecking reveals the type buttons, still with no Drop.
    const box = row(bookId(1)).querySelector('input.library-tidy-preselect');
    box.checked = false;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(row(bookId(1)).querySelectorAll('.library-tidy-type-btn')).toHaveLength(4);
    expect(row(bookId(1)).querySelector('.library-tidy-drop-btn')).toBeNull();
    expect(row(bookId(1)).querySelector('[title="Can\'t drop a book with quest history"]')).not.toBeNull();
    // The unprotected, unmatched row offers Drop.
    expect(row(bookId(2)).querySelector('.library-tidy-drop-btn')).not.toBeNull();
  });

  test('weak candidates ask "Is it one of these?", and None of these reveals the type buttons', async () => {
    // No ToS author: an equal title is only a weak candidate (D8).
    const adapter = makeAdapter([makeBook(1, { author: '' })]);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(1)]));
    await start(adapter, { client: signedInClient(), catalogService });
    const r = row(bookId(1));
    expect(r.textContent).toContain('Is it one of these?');
    expect(r.querySelectorAll('input.library-tidy-candidate')).toHaveLength(2);
    expect(r.querySelector('.library-tidy-type-btn')).toBeNull();
    const none = r.querySelector('input.library-tidy-candidate[value=""]');
    expect(none.closest('label').textContent).toContain('None of these');
    none.checked = true;
    none.dispatchEvent(new Event('change', { bubbles: true }));
    const after = row(bookId(1));
    expect(after.querySelectorAll('.library-tidy-type-btn')).toHaveLength(4);
    expect(after.querySelector('.library-tidy-find-btn').textContent).toBe('Find it in the library…');
    expect(after.querySelector('.library-tidy-drop-btn')).not.toBeNull();
    expect(after.querySelector('input.library-tidy-candidate[value=""]').checked).toBe(true);
  });

  test('choosing a weak candidate links it', async () => {
    const adapter = makeAdapter([makeBook(1, { author: '' })]);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(1)]));
    await start(adapter, { client: signedInClient(), catalogService });
    const pick = row(bookId(1)).querySelector(`input.library-tidy-candidate[value="${libId(1)}"]`);
    pick.checked = true;
    pick.dispatchEvent(new Event('change', { bubbles: true }));
    expect(row(bookId(1)).querySelector('.library-tidy-outcome').textContent).toBe('Will be removed from ToS (stays in the library)');
    applyBtn().click();
    await settle();
    expect(applyTidy.mock.calls[0][0].decisions).toEqual([{ bookId: bookId(1), kind: 'link', libraryBookId: libId(1) }]);
  });

  test('Find it in the library links by hand', async () => {
    const adapter = makeAdapter([makeBook(1)]);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(30)]));
    await start(adapter, { client: signedInClient(), catalogService });
    row(bookId(1)).querySelector('.library-tidy-find-btn').click();
    const input = row(bookId(1)).querySelector('.library-tidy-search-input');
    input.value = titleFor(30).slice(0, 5);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    row(bookId(1)).querySelector(`.library-tidy-search-result[data-library-book-id="${libId(30)}"]`).click();
    expect(row(bookId(1)).textContent).toContain(`On our shelf: ${titleFor(30)}`);
    applyBtn().click();
    await settle();
    expect(applyTidy.mock.calls[0][0].decisions).toEqual([{ bookId: bookId(1), kind: 'link', libraryBookId: libId(30) }]);
  });

  describe('unhauled books (Plan 6, D10)', () => {
    // 40: unhauled, unlinked. 41: unhauled, linked through a shelf record to an active quest.
    function unhauledScenario() {
      const shelf = makeBook(90, { type: 'shelf', libraryBookId: libId(41), status: 'reading' });
      const adapter = makeAdapter([makeBook(1, { title: titleFor(40) }), makeBook(2, { title: titleFor(41) }), shelf]);
      adapter.addActiveQuests({ id: 'q-1', type: 'Organize the Stacks', prompt: 'Fantasy', book: shelf.title, bookId: shelf.id, buffs: [] });
      adapter.linkQuestToBook(shelf.id, 'q-1');
      const catalogService = makeCatalogService(makeCatalog([
        makeLibraryBook(40, { unhauled: true }),
        makeLibraryBook(41, { unhauled: true })
      ]));
      return { adapter, catalogService };
    }

    test('an Unsorted book whose only strong match is an unlinked unhauled book gets no candidate or preselection', async () => {
      const { adapter, catalogService } = unhauledScenario();
      await start(adapter, { client: signedInClient(), catalogService });
      expect(row(bookId(1)).innerHTML).not.toContain(libId(40));
      expect(controller._plan.find(r => r.bookId === bookId(1))).toEqual(expect.objectContaining({ candidates: [], preselected: null }));
    });

    test('searching an unlinked unhauled title finds nothing', async () => {
      const { adapter, catalogService } = unhauledScenario();
      await start(adapter, { client: signedInClient(), catalogService });
      row(bookId(1)).querySelector('.library-tidy-find-btn').click();
      const input = row(bookId(1)).querySelector('.library-tidy-search-input');
      input.value = titleFor(40).slice(0, 5);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(row(bookId(1)).querySelector('.library-tidy-search-result')).toBeNull();
    });

    test('an Unsorted book matching a quest-linked unhauled book gets it as a candidate', async () => {
      const { adapter, catalogService } = unhauledScenario();
      await start(adapter, { client: signedInClient(), catalogService });
      const plan = controller._plan.find(r => r.bookId === bookId(2));
      expect(plan.candidates.map(c => c.libraryBookId || c.id)).toContain(libId(41));
    });
  });

  test('Apply passes exactly the chosen decisions, and confirm states the counts', async () => {
    const { adapter, catalogService } = scenario52();
    await start(adapter, { client: signedInClient(), catalogService });
    applyBtn().click();
    await settle();
    expect(applyTidy).toHaveBeenCalledTimes(1);
    const args = applyTidy.mock.calls[0][0];
    expect(args.decisions).toEqual(range(0, 45).map(n => ({ bookId: bookId(n), kind: 'link', libraryBookId: libId(n) })));
    expect(args.stateAdapter).toBe(adapter);
    expect(args.service).toBe(catalogService);
    expect(confirmDialog).toHaveBeenCalledTimes(1);
    const dialog = confirmDialog.mock.calls[0][0];
    expect(dialog.confirmLabel).toBe('Remove 45 books');
    expect(dialog.body).toBe('Remove 45 books from Tome of Secrets. They stay in the household library. Your save goes from 52 to 7 books. You can restore them from this panel.');
    expect(dialog.cancelLabel).toBeTruthy();
    expect(checkReadyForDeliberateChange).toHaveBeenCalledTimes(1);
    expect(pushDeliberateChange).toHaveBeenCalledWith({ reason: 'library-tidy', booksBefore: 52, booksAfter: 7 });
    expect(Object.keys(adapter.state[STORAGE_KEYS.BOOKS])).toHaveLength(7);
    expect(message()).toBe('Done. 45 removed, 0 linked to the library, 0 typed.');
    expect(document.querySelectorAll('.library-tidy-row')).toHaveLength(7);
    expect(document.querySelector('.library-tidy-restore-btn').textContent).toBe('Restore removed books (45)');
  });

  test('signed in with no sync engine running yet, a removal is blocked as offline and nothing changes', async () => {
    setActiveSyncEngine(null);
    const { adapter, catalogService } = scenario52();
    await start(adapter, { client: signedInClient(), catalogService });
    applyBtn().click();
    await settle();
    expect(confirmDialog).not.toHaveBeenCalled();
    expect(Object.keys(adapter.state[STORAGE_KEYS.BOOKS])).toHaveLength(52);
    expect(message()).toBe("You're offline. Nothing was changed; removals need a connection. Your choices are still here.");
  });

  test('a mix of choices: typed and kept rows, with only the chosen ones applied', async () => {
    const { adapter, catalogService } = scenario52();
    await start(adapter, { client: signedInClient(), catalogService });
    // Untick all but book 0; type book 50; leave the rest.
    for (const n of range(1, 45)) {
      const box = row(bookId(n)).querySelector('input.library-tidy-preselect');
      box.checked = false;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    row(bookId(50)).querySelector('.library-tidy-type-btn[data-type="audiobook"]').click();
    expect(applyBtn().textContent).toBe('Apply 2 choices');
    applyBtn().click();
    await settle();
    expect(applyTidy.mock.calls[0][0].decisions).toEqual([
      { bookId: bookId(0), kind: 'link', libraryBookId: libId(0) },
      { bookId: bookId(50), kind: 'type', type: 'audiobook' }
    ]);
    expect(confirmDialog.mock.calls[0][0].confirmLabel).toBe('Remove 1 book');
    expect(message()).toBe('Done. 1 removed, 0 linked to the library, 1 typed.');
  });

  test('a cancelled confirm changes nothing and keeps the choices', async () => {
    confirmDialog.mockImplementation(() => Promise.resolve(false));
    const { adapter, catalogService } = scenario52();
    await start(adapter, { client: signedInClient(), catalogService });
    applyBtn().click();
    await settle();
    expect(Object.keys(adapter.state[STORAGE_KEYS.BOOKS])).toHaveLength(52);
    expect(pushDeliberateChange).not.toHaveBeenCalled();
    expect(applyBtn().textContent).toBe('Apply 45 choices');
  });

  test('a push that cannot go up says it will upload with the next sync', async () => {
    pushDeliberateChange.mockImplementation(() => Promise.resolve(false));
    const { adapter, catalogService } = scenario52();
    await start(adapter, { client: signedInClient(), catalogService });
    applyBtn().click();
    await settle();
    expect(message()).toContain('Done. 45 removed, 0 linked to the library, 0 typed.');
    expect(message()).toContain('Saved on this device. It will upload with your next sync.');
  });

  test('typing only never asks to confirm or touches the cloud', async () => {
    const { adapter, catalogService } = scenario52();
    await start(adapter, { client: signedInClient(), catalogService });
    for (const n of range(0, 45)) {
      const box = row(bookId(n)).querySelector('input.library-tidy-preselect');
      box.checked = false;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    row(bookId(50)).querySelector('.library-tidy-type-btn[data-type="ebook"]').click();
    applyBtn().click();
    await settle();
    expect(confirmDialog).not.toHaveBeenCalled();
    expect(checkReadyForDeliberateChange).not.toHaveBeenCalled();
    expect(pushDeliberateChange).not.toHaveBeenCalled();
    expect(message()).toBe('Done. 0 removed, 0 linked to the library, 1 typed.');
  });
});

describe('a choice keeps the player\'s place (the rows scroll in their own box)', () => {
  // jsdom has no layout, so scrollTop is always 0: give elements a settable one.
  const scrollTops = new WeakMap();
  let original;
  beforeAll(() => {
    original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(Element.prototype, 'scrollTop', {
      configurable: true,
      get() { return scrollTops.get(this) || 0; },
      set(value) { scrollTops.set(this, value); }
    });
  });
  afterAll(() => {
    if (original) Object.defineProperty(Element.prototype, 'scrollTop', original);
    else delete Element.prototype.scrollTop;
  });

  const rowsBox = () => document.querySelector('.library-tidy-rows');
  const focusKey = () => document.activeElement && document.activeElement.dataset.focusKey;

  async function startScrolled() {
    // 50 unmatched books, so every row offers the type buttons and the library search.
    const adapter = makeAdapter(range(0, 50).map(n => makeBook(n)));
    const catalogService = makeCatalogService(makeCatalog(range(100, 110).map(n => makeLibraryBook(n))));
    await start(adapter, { client: signedInClient(), catalogService });
    rowsBox().scrollTop = 2400;
    return rowsBox();
  }

  test('picking a library book keeps the scroll position and focuses that row\'s new shelf tick', async () => {
    await startScrolled();
    row(bookId(30)).querySelector('.library-tidy-find-btn').click();
    const input = row(bookId(30)).querySelector('.library-tidy-search-input');
    expect(focusKey()).toBe(`${bookId(30)}:search`);
    input.value = titleFor(104);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const result = row(bookId(30)).querySelector(`.library-tidy-search-result[data-library-book-id="${libId(104)}"]`);
    result.focus();
    result.click();

    expect(row(bookId(30)).textContent).toContain(`On our shelf: ${titleFor(104)}`);
    expect(rowsBox().scrollTop).toBe(2400);
    expect(focusKey()).toBe(`${bookId(30)}:hand`);
    expect(panel().scrollIntoView).not.toHaveBeenCalled();
  });

  test('a pick still focuses the shelf tick when the search box kept focus (no focus on click)', async () => {
    await startScrolled();
    row(bookId(30)).querySelector('.library-tidy-find-btn').click();
    const input = row(bookId(30)).querySelector('.library-tidy-search-input');
    input.value = titleFor(104);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    row(bookId(30)).querySelector('.library-tidy-search-result').click();
    expect(focusKey()).toBe(`${bookId(30)}:hand`);
    expect(rowsBox().scrollTop).toBe(2400);
  });

  test('a type choice, a Drop and Later keep the scroll position and the focus', async () => {
    await startScrolled();
    const type = row(bookId(30)).querySelector('.library-tidy-type-btn[data-type="ebook"]');
    type.focus();
    type.click();
    expect(row(bookId(30)).querySelector('.library-tidy-type-btn[data-type="ebook"]').getAttribute('aria-pressed')).toBe('true');
    expect(rowsBox().scrollTop).toBe(2400);
    expect(focusKey()).toBe(`${bookId(30)}:type:ebook`);

    const drop = row(bookId(31)).querySelector('.library-tidy-drop-btn');
    drop.focus();
    drop.click();
    expect(rowsBox().scrollTop).toBe(2400);
    expect(focusKey()).toBe(`${bookId(31)}:drop`);

    const later = document.querySelector('.library-tidy-later-btn');
    later.focus();
    later.click();
    await settle();
    expect(rowsBox().scrollTop).toBe(2400);
    expect(focusKey()).toBe('later');
    expect(panel().scrollIntoView).not.toHaveBeenCalled();
  });

  test('unticking a hand link moves focus to another control in the same row', async () => {
    await startScrolled();
    row(bookId(30)).querySelector('.library-tidy-find-btn').click();
    const input = row(bookId(30)).querySelector('.library-tidy-search-input');
    input.value = titleFor(104);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    row(bookId(30)).querySelector('.library-tidy-search-result').click();
    const hand = row(bookId(30)).querySelector('input.library-tidy-hand');
    hand.checked = false;
    hand.dispatchEvent(new Event('change', { bubbles: true }));
    expect(row(bookId(30)).querySelector('input.library-tidy-hand')).toBeNull();
    // The first control left in the row.
    expect(focusKey()).toBe(`${bookId(30)}:type:${row(bookId(30)).querySelector('.library-tidy-type-btn').dataset.type}`);
    expect(rowsBox().scrollTop).toBe(2400);
  });

  test('searching up one of the row\'s own candidates focuses that candidate', async () => {
    // No ToS author: the equal title is a weak candidate (D8), with a second library book.
    const adapter = makeAdapter([makeBook(1, { author: '' })]);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(1), makeLibraryBook(2)]));
    await start(adapter, { client: signedInClient(), catalogService });
    const none = row(bookId(1)).querySelector('input.library-tidy-candidate[value=""]');
    none.checked = true;
    none.dispatchEvent(new Event('change', { bubbles: true }));
    row(bookId(1)).querySelector('.library-tidy-find-btn').click();
    const input = row(bookId(1)).querySelector('.library-tidy-search-input');
    input.value = titleFor(1);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    row(bookId(1)).querySelector(`.library-tidy-search-result[data-library-book-id="${libId(1)}"]`).click();
    expect(row(bookId(1)).querySelector(`input.library-tidy-candidate[value="${libId(1)}"]`).checked).toBe(true);
    expect(focusKey()).toBe(`${bookId(1)}:cand:${libId(1)}`);
  });

  test('a redraw never takes focus from outside the panel', async () => {
    await startScrolled();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    controller.render();
    expect(document.activeElement).toBe(outside);
    expect(rowsBox().scrollTop).toBe(2400);
  });
});

describe('simple version', () => {
  test('signed out: no candidate UI, type buttons only, and no getCatalog call', async () => {
    const adapter = makeAdapter([makeBook(1), makeBook(2, { status: 'completed', dateCompleted: '2026-02-01' })]);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(1)]));
    await start(adapter, { client: signedOutClient(), catalogService });
    expect(catalogService.getCatalog).not.toHaveBeenCalled();
    const body = document.getElementById('library-tidy-body');
    expect(body.textContent).toContain('Sign in and join your household to match books with the library.');
    expect(body.querySelector('.library-tidy-preselect, .library-tidy-candidate, .library-tidy-find-btn')).toBeNull();
    expect(row(bookId(1)).querySelectorAll('.library-tidy-type-btn')).toHaveLength(4);
    expect(row(bookId(1)).querySelector('.library-tidy-drop-btn')).not.toBeNull();
    expect(row(bookId(2)).querySelector('.library-tidy-drop-btn')).toBeNull();
  });

  test('without Supabase configured: the simple version, no request', async () => {
    const adapter = makeAdapter([makeBook(1)]);
    controller = new LibraryTidyController(adapter, document.getElementById('character-sheet'), {
      libraryCatalog: null,
      getSupabaseClient: () => Promise.resolve(null),
      now: () => NOW
    });
    await controller.initialize();
    await settle();
    expect(document.getElementById('library-tidy-body').textContent).toContain('Sign in and join your household');
  });

  test('signed in without a household: the simple version', async () => {
    const adapter = makeAdapter([makeBook(1)]);
    const catalogService = makeCatalogService({ status: 'no-household', userId: USER, householdId: null, books: [], tagsAvailable: false, fetchedAt: null });
    await start(adapter, { client: signedInClient(), catalogService });
    expect(document.getElementById('library-tidy-body').textContent).toContain('Sign in and join your household to match books with the library.');
    expect(document.querySelector('.library-tidy-preselect, .library-tidy-candidate')).toBeNull();
  });

  test('library unavailable: the note with Retry, which forces a reload', async () => {
    const adapter = makeAdapter([makeBook(1)]);
    const unavailable = { status: 'unavailable', userId: null, householdId: null, books: [], tagsAvailable: false, fetchedAt: null };
    const catalogService = makeCatalogService(unavailable);
    await start(adapter, { client: signedInClient(), catalogService });
    expect(document.getElementById('library-tidy-body').textContent).toContain('The household library is unavailable right now.');
    catalogService.getCatalog.mockImplementation(() => Promise.resolve(makeCatalog([makeLibraryBook(1)])));
    document.querySelector('.library-tidy-retry-btn').click();
    await settle();
    expect(catalogService.getCatalog).toHaveBeenLastCalledWith({ force: true });
    expect(row(bookId(1)).querySelector('input.library-tidy-preselect').checked).toBe(true);
  });

  test('signed_out_tidy_unchanged: a drop confirms in-page and removes the book without any cloud call', async () => {
    const adapter = makeAdapter([makeBook(1), makeBook(2)]);
    await start(adapter, { client: signedOutClient() });
    row(bookId(1)).querySelector('.library-tidy-drop-btn').click();
    applyBtn().click();
    await settle();
    expect(confirmDialog).toHaveBeenCalledTimes(1);
    expect(applyTidy.mock.calls[0][0].cloud).toBeNull();
    expect(checkReadyForDeliberateChange).not.toHaveBeenCalled();
    expect(pushDeliberateChange).not.toHaveBeenCalled();
    expect(adapter.state[STORAGE_KEYS.BOOKS][bookId(1)]).toBeUndefined();
    expect(message()).toBe('Done. 1 removed, 0 linked to the library, 0 typed.');
  });
});

describe('the session and the cloud (fix round 1)', () => {
  function slowSessionClient() {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const client = {
      auth: {
        getSession: jest.fn(async () => {
          await gate;
          return { data: { session: { user: { id: USER } } }, error: null };
        })
      }
    };
    return { client, release };
  }

  test('Apply stays disabled while the session is being read', async () => {
    const { client, release } = slowSessionClient();
    const adapter = makeAdapter([makeBook(50), makeBook(51)]);
    controller = new LibraryTidyController(adapter, document.getElementById('character-sheet'), {
      libraryCatalog: makeCatalogService(makeCatalog([])),
      getSupabaseClient: () => Promise.resolve(client),
      now: () => NOW
    });
    const loaded = controller.initialize();
    await settle();
    row(bookId(50)).querySelector('.library-tidy-drop-btn').click();
    expect(applyBtn().textContent).toBe('Apply 1 choice');
    expect(applyBtn().disabled).toBe(true);
    applyBtn().click();
    await settle();
    expect(applyTidy).not.toHaveBeenCalled();
    release();
    await loaded;
    await settle();
    expect(applyBtn().disabled).toBe(false);
    applyBtn().click();
    await settle();
    expect(checkReadyForDeliberateChange).toHaveBeenCalledTimes(1);
    expect(pushDeliberateChange).toHaveBeenCalledTimes(1);
  });

  test('an apply started before the session settles waits for it, then prechecks the cloud', async () => {
    const { client, release } = slowSessionClient();
    const adapter = makeAdapter([makeBook(50), makeBook(51)]);
    controller = new LibraryTidyController(adapter, document.getElementById('character-sheet'), {
      libraryCatalog: makeCatalogService(makeCatalog([])),
      getSupabaseClient: () => Promise.resolve(client),
      now: () => NOW
    });
    void controller.initialize();
    await settle();
    row(bookId(50)).querySelector('.library-tidy-drop-btn').click();
    const applying = controller.handleApply();
    await settle();
    expect(applyTidy).not.toHaveBeenCalled();
    release();
    await applying;
    expect(applyTidy.mock.calls[0][0].cloud).not.toBeNull();
    expect(applyTidy.mock.calls[0][0].decisions).toEqual([{ bookId: bookId(50), kind: 'drop' }]);
    expect(checkReadyForDeliberateChange).toHaveBeenCalledTimes(1);
  });

  test('a session error blocks removals as offline and writes nothing', async () => {
    const client = { auth: { getSession: jest.fn(() => Promise.reject(Object.assign(new Error('x'), { name: 'AuthRetryableFetchError' }))) } };
    const adapter = makeAdapter([makeBook(50), makeBook(51)]);
    const catalogService = makeCatalogService(makeCatalog([]));
    await start(adapter, { client, catalogService });
    expect(catalogService.getCatalog).not.toHaveBeenCalled();
    const before = JSON.stringify(adapter.state[STORAGE_KEYS.BOOKS]);
    const tidyBefore = localStorage.getItem('bookTidy');
    row(bookId(50)).querySelector('.library-tidy-drop-btn').click();
    applyBtn().click();
    await settle();
    expect(applyTidy.mock.calls[0][0].cloud).not.toBeNull();
    expect(confirmDialog).not.toHaveBeenCalled();
    expect(message()).toBe("You're offline. Nothing was changed; removals need a connection. Your choices are still here.");
    expect(JSON.stringify(adapter.state[STORAGE_KEYS.BOOKS])).toBe(before);
    expect(localStorage.getItem('bookTidy')).toBe(tidyBefore);
  });

  test('a session error still lets the player type books', async () => {
    const client = { auth: { getSession: jest.fn(() => Promise.resolve({ data: null, error: { name: 'AuthError' } })) } };
    const adapter = makeAdapter([makeBook(50), makeBook(51)]);
    await start(adapter, { client });
    row(bookId(50)).querySelector('.library-tidy-type-btn[data-type="ebook"]').click();
    applyBtn().click();
    await settle();
    expect(adapter.state[STORAGE_KEYS.BOOKS][bookId(50)].type).toBe('ebook');
  });

  test('signing in after the page loaded reloads the library and the cloud', async () => {
    let session = null;
    let onChange = null;
    const unsubscribe = jest.fn();
    const client = {
      auth: {
        getSession: jest.fn(() => Promise.resolve({ data: { session }, error: null })),
        onAuthStateChange: jest.fn((fn) => { onChange = fn; return { data: { subscription: { unsubscribe } } }; })
      }
    };
    const adapter = makeAdapter([makeBook(1)]);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(1)]));
    await start(adapter, { client, catalogService });
    expect(catalogService.getCatalog).not.toHaveBeenCalled();
    expect(row(bookId(1)).querySelector('.library-tidy-preselect')).toBeNull();
    // A token refresh for the same (signed-out) user does nothing.
    onChange('TOKEN_REFRESHED', null);
    await settle();
    expect(client.auth.getSession).toHaveBeenCalledTimes(1);
    session = { user: { id: USER } };
    onChange('SIGNED_IN', session);
    await settle();
    expect(catalogService.getCatalog).toHaveBeenCalledTimes(1);
    expect(row(bookId(1)).querySelector('input.library-tidy-preselect').checked).toBe(true);
    expect(client.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
    controller.destroy();
    expect(unsubscribe).toHaveBeenCalled();
    controller = null;
  });
});

describe('PR review fixes (R31)', () => {
  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  test('a session read that never settles times out: type-only applies, a drop is blocked offline', async () => {
    const client = { auth: { getSession: jest.fn(() => new Promise(() => {})) } };
    const adapter = makeAdapter([makeBook(50), makeBook(51)]);
    const catalogService = makeCatalogService(makeCatalog([]));
    controller = new LibraryTidyController(adapter, document.getElementById('character-sheet'), {
      libraryCatalog: catalogService,
      getSupabaseClient: () => Promise.resolve(client),
      now: () => NOW,
      sessionTimeoutMs: 30
    });
    await controller.initialize();
    await settle();
    expect(catalogService.getCatalog).not.toHaveBeenCalled();
    expect(document.getElementById('library-tidy-body').textContent).toContain('The household library is unavailable right now.');

    row(bookId(50)).querySelector('.library-tidy-type-btn[data-type="ebook"]').click();
    row(bookId(51)).querySelector('.library-tidy-drop-btn').click();
    expect(applyBtn().disabled).toBe(false);
    applyBtn().click();
    await settle();
    expect(message()).toBe("You're offline. Nothing was changed; removals need a connection. Your choices are still here.");
    expect(adapter.state[STORAGE_KEYS.BOOKS][bookId(51)]).toBeDefined();

    // Without the drop, the type-only choice goes through.
    row(bookId(51)).querySelector('.library-tidy-drop-btn').click();
    applyBtn().click();
    await settle();
    expect(adapter.state[STORAGE_KEYS.BOOKS][bookId(50)].type).toBe('ebook');
    expect(message()).toBe('Done. 0 removed, 0 linked to the library, 1 typed.');
  });

  test('the default session bound is the library read timeout', async () => {
    const { LIBRARY_TIMEOUT_MS } = jest.requireActual('../assets/js/services/LibraryCatalogService.js');
    const adapter = makeAdapter([makeBook(1)]);
    const c = new LibraryTidyController(adapter, document.getElementById('character-sheet'), { libraryCatalog: null });
    expect(c._sessionTimeoutMs).toBe(LIBRARY_TIMEOUT_MS);
  });

  test('a sign-in while the session is being read reloads once the read settles', async () => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let session = null;
    let onChange = null;
    const client = {
      auth: {
        getSession: jest.fn(async () => {
          const answer = { data: { session }, error: null };
          await gate;
          return answer;
        }),
        onAuthStateChange: jest.fn((fn) => { onChange = fn; return { data: { subscription: { unsubscribe: jest.fn() } } }; })
      }
    };
    const adapter = makeAdapter([makeBook(50), makeBook(51)]);
    const catalogService = makeCatalogService(makeCatalog([]));
    controller = new LibraryTidyController(adapter, document.getElementById('character-sheet'), {
      libraryCatalog: catalogService,
      getSupabaseClient: () => Promise.resolve(client),
      now: () => NOW
    });
    const loaded = controller.initialize();
    await settle();
    // getSession has already read "signed out"; the player signs in before it returns.
    session = { user: { id: USER } };
    onChange('SIGNED_IN', session);
    release();
    await loaded;
    await settle();
    expect(client.auth.getSession).toHaveBeenCalledTimes(2);
    expect(catalogService.getCatalog).toHaveBeenCalledTimes(1);
    row(bookId(50)).querySelector('.library-tidy-drop-btn').click();
    applyBtn().click();
    await settle();
    expect(applyTidy.mock.calls[0][0].cloud).not.toBeNull();
    expect(checkReadyForDeliberateChange).toHaveBeenCalledTimes(1);
    expect(pushDeliberateChange).toHaveBeenCalledTimes(1);
  });

  test('the books write fails after the bookTidy write: the panel stays, storage message, status ends pending', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const adapter = makeAdapter([makeBook(1)]);
    await start(adapter);
    setStateKey.mockImplementation(async (key) => {
      if (key === STORAGE_KEYS.BOOKS) throw new Error('disk');
      return true;
    });
    row(bookId(1)).querySelector('.library-tidy-type-btn[data-type="ebook"]').click();
    applyBtn().click();
    await settle();
    await wait(5);
    await settle();
    expect(message()).toBe("This browser's storage is full, so nothing was changed. Free some space, or remove uploaded covers, and try again.");
    expect(panel().hidden).toBe(false);
    expect(adapter.state[STORAGE_KEYS.BOOKS][bookId(1)].type).toBe('unsorted');
    expect(adapter.getBookTidy().status).toBe('pending');
    expect(JSON.parse(localStorage.getItem('bookTidy')).status).toBe('pending');
    warn.mockRestore();
  });

  test('a protected block where no chosen book became protected says the library changed', async () => {
    const adapter = makeAdapter([makeBook(1), makeBook(2)]);
    await start(adapter);
    row(bookId(1)).querySelector('.library-tidy-drop-btn').click();
    applyTidy.mockImplementation(async () => ({ status: 'blocked', reason: 'protected', pushed: false }));
    applyBtn().click();
    await settle();
    expect(message()).toBe('Your library changed while the dialog was open. Nothing was changed; check your choices and apply again.');
  });

  test('a link that became protected names the book', async () => {
    const adapter = makeAdapter([makeBook(1)]);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(1)]));
    await start(adapter, { client: signedInClient(), catalogService });
    applyTidy.mockImplementation(async () => {
      adapter.state[STORAGE_KEYS.BOOKS][bookId(1)].links.questIds = ['q-1'];
      return { status: 'blocked', reason: 'protected', pushed: false };
    });
    applyBtn().click();
    await settle();
    expect(message()).toBe(`${titleFor(1)} now has quest history, so it can't be dropped. Nothing was changed.`);
  });

  test('candidate rows show each candidate cover, with the URL attribute-escaped and unsafe schemes left out', async () => {
    const adapter = makeAdapter([makeBook(1, { author: '' }), makeBook(2, { cover: 'https://covers.example.test/a.jpg?x=1&y="2"' })]);
    const catalogService = makeCatalogService(makeCatalog([
      makeLibraryBook(1, { coverUrl: 'https://covers.example.test/b.jpg?q="x"&z=1' }),
      makeLibraryBook(1, { id: libId(91), authors: ['Member B'], coverUrl: 'javascript:alert(1)' })
    ]));
    await start(adapter, { client: signedInClient(), catalogService });
    const covers = row(bookId(1)).querySelectorAll('.library-tidy-candidate-cover');
    expect(covers).toHaveLength(1);
    expect(covers[0].getAttribute('src')).toBe('https://covers.example.test/b.jpg?q="x"&z=1');
    expect(row(bookId(1)).querySelectorAll('input.library-tidy-candidate')).toHaveLength(3);
    expect(row(bookId(2)).querySelector('img.library-tidy-cover').getAttribute('src')).toBe('https://covers.example.test/a.jpg?x=1&y="2"');
  });
});

describe('confirm body (R28)', () => {
  test('no drops: D10 verbatim', () => {
    expect(tidyConfirmBody({ remove: 45, dropped: 0, booksBefore: 52, booksAfter: 7 })).toBe(
      'Remove 45 books from Tome of Secrets. They stay in the household library. Your save goes from 52 to 7 books. You can restore them from this panel.'
    );
  });

  test('links and drops: how many stay and how many are dropped', () => {
    expect(tidyConfirmBody({ remove: 45, dropped: 5, booksBefore: 52, booksAfter: 7 })).toBe(
      'Remove 45 books from Tome of Secrets. 40 stay in the household library; 5 are dropped. Your save goes from 52 to 7 books. You can restore them from this panel.'
    );
  });

  test('drops only: the "stay" clause is left out', () => {
    expect(tidyConfirmBody({ remove: 3, dropped: 3, booksBefore: 10, booksAfter: 7 })).toBe(
      'Remove 3 books from Tome of Secrets. 3 are dropped. Your save goes from 10 to 7 books. You can restore them from this panel.'
    );
  });

  test('R34: links and types are stated, so removed + linked + typed add up', () => {
    expect(tidyConfirmBody({ remove: 45, dropped: 5, shelf: 3, typed: 4, booksBefore: 52, booksAfter: 7 })).toBe(
      'Remove 45 books from Tome of Secrets. 40 stay in the household library; 5 are dropped. ' +
      '3 link to the library and keep their history; 4 get a type. Your save goes from 52 to 7 books. You can restore them from this panel.'
    );
    expect(tidyConfirmBody({ remove: 2, dropped: 0, shelf: 1, typed: 1, booksBefore: 9, booksAfter: 7 })).toBe(
      'Remove 2 books from Tome of Secrets. They stay in the household library. ' +
      '1 links to the library and keeps its history; 1 gets a type. Your save goes from 9 to 7 books. You can restore them from this panel.'
    );
  });

  test('R34: a clause whose count is 0 is left out', () => {
    expect(tidyConfirmBody({ remove: 2, dropped: 0, shelf: 0, typed: 3, booksBefore: 9, booksAfter: 7 })).toBe(
      'Remove 2 books from Tome of Secrets. They stay in the household library. 3 get a type. Your save goes from 9 to 7 books. You can restore them from this panel.'
    );
    expect(tidyConfirmBody({ remove: 1, dropped: 1, shelf: 2, typed: 0, booksBefore: 9, booksAfter: 8 })).toBe(
      'Remove 1 book from Tome of Secrets. 1 is dropped. 2 link to the library and keep their history. Your save goes from 9 to 8 books. You can restore them from this panel.'
    );
  });

  test('R34: the dialog for a mixed apply states removals, links and types', async () => {
    // Book 0 links (removed), book 1 is completed and links (kept as a shelf record), book 2 is dropped, book 3 gets a type.
    const books = [makeBook(0), makeBook(1, { status: 'completed', dateCompleted: '2026-02-01' }), makeBook(2), makeBook(3)];
    const adapter = makeAdapter(books);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(0), makeLibraryBook(1)]));
    await start(adapter, { client: signedInClient(), catalogService });
    row(bookId(2)).querySelector('.library-tidy-drop-btn').click();
    row(bookId(3)).querySelector('.library-tidy-type-btn[data-type="ebook"]').click();
    expect(applyBtn().textContent).toBe('Apply 4 choices');
    applyBtn().click();
    await settle();
    const dialog = confirmDialog.mock.calls[0][0];
    expect(dialog.confirmLabel).toBe('Remove 2 books');
    expect(dialog.body).toBe(
      'Remove 2 books from Tome of Secrets. 1 stays in the household library; 1 is dropped. ' +
      '1 links to the library and keeps its history; 1 gets a type. Your save goes from 4 to 2 books. You can restore them from this panel.'
    );
    expect(message()).toBe('Done. 2 removed, 1 linked to the library, 1 typed.');
  });

  test('R33: the edition-suffixed duplicate is not preselected; the plain one is', async () => {
    const adapter = makeAdapter([
      makeBook(1, { title: 'The Salt Road' }),
      makeBook(2, { title: 'The Salt Road (Ebook Edition)' })
    ]);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(9, { title: 'The Salt Road' })]));
    await start(adapter, { client: signedInClient(), catalogService });
    expect(row(bookId(1)).querySelector('input.library-tidy-preselect').checked).toBe(true);
    const duplicate = row(bookId(2));
    expect(duplicate.querySelector('.library-tidy-preselect')).toBeNull();
    expect(duplicate.textContent).toContain('Is it one of these?');
    expect(duplicate.querySelector(`input.library-tidy-candidate[value="${libId(9)}"]`).checked).toBe(false);
    expect(applyBtn().textContent).toBe('Apply 1 choice');
  });

  test('the dialog gets the drop wording and keeps the Remove label', async () => {
    const books = range(0, 4).map(n => makeBook(n));
    const adapter = makeAdapter(books);
    const catalogService = makeCatalogService(makeCatalog([makeLibraryBook(0), makeLibraryBook(1)]));
    await start(adapter, { client: signedInClient(), catalogService });
    row(bookId(2)).querySelector('.library-tidy-drop-btn').click();
    applyBtn().click();
    await settle();
    const dialog = confirmDialog.mock.calls[0][0];
    expect(dialog.confirmLabel).toBe('Remove 3 books');
    expect(dialog.body).toBe('Remove 3 books from Tome of Secrets. 2 stay in the household library; 1 is dropped. Your save goes from 4 to 1 books. You can restore them from this panel.');
  });
});

describe('write failures (R30)', () => {
  test('Later that cannot be saved says nothing was changed', async () => {
    const adapter = makeAdapter([makeBook(1)]);
    await start(adapter);
    const spy = jest.spyOn(adapter, 'setBookTidy').mockReturnValue(null);
    document.querySelector('.library-tidy-later-btn').click();
    await settle();
    expect(message()).toBe("Couldn't save that. Nothing was changed.");
    expect(adapter.getBookTidy().status).toBe('pending');
    spy.mockRestore();
  });

  test('a restore that brought nothing back says nothing was changed', async () => {
    const removedBooks = { [bookId(1)]: makeBook(1) };
    const adapter = makeAdapter([makeBook(2, { type: 'ebook' })], { status: 'done', removedBooks });
    await start(adapter);
    restoreRemovedBooks.mockImplementation(async () => 0);
    document.querySelector('.library-tidy-restore-btn').click();
    await settle();
    expect(message()).toBe("Couldn't save that. Nothing was changed.");
  });
});

describe('restore', () => {
  test('Restore removed books (45) calls restoreRemovedBooks and the panel returns to pending', async () => {
    const kept = range(45, 52).map(n => makeBook(n, { type: 'ebook' }));
    const removedBooks = Object.fromEntries(range(0, 45).map(n => [bookId(n), makeBook(n)]));
    const adapter = makeAdapter(kept, { status: 'done', completedAt: new Date(NOW).toISOString(), removedBooks });
    await start(adapter);
    expect(panel().hidden).toBe(false);
    const restore = document.querySelector('.library-tidy-restore-btn');
    expect(restore.textContent).toBe('Restore removed books (45)');
    restore.click();
    await settle();
    expect(restoreRemovedBooks).toHaveBeenCalledWith(adapter);
    expect(adapter.getBookTidy().status).toBe('pending');
    expect(document.querySelectorAll('.library-tidy-row')).toHaveLength(45);
    expect(document.querySelector('.library-tidy-restore-btn')).toBeNull();
    expect(panel().hidden).toBe(false);
  });

  test('books back but the bookTidy write failed: no "0 restored", the panel renders from state', async () => {
    const removedBooks = { [bookId(1)]: makeBook(1) };
    const adapter = makeAdapter([makeBook(2, { type: 'ebook' })], { status: 'done', removedBooks });
    await start(adapter);
    restoreRemovedBooks.mockImplementation(async (sa) => {
      // The books write landed; the bookTidy write did not.
      await sa.applyBookTidy({ ...sa.state[STORAGE_KEYS.BOOKS], [bookId(1)]: makeBook(1) }, sa.getBookTidy(), { booksFirst: true });
      return 0;
    });
    document.querySelector('.library-tidy-restore-btn').click();
    await settle();
    expect(message()).not.toMatch(/\b0\b/);
    expect(row(bookId(1))).not.toBeNull();
  });
});

describe('apply messages', () => {
  const PROTECTED_TITLE = titleFor(2);
  const cases = [
    ['unsynced', 'Your cloud save changed on another device. Use Sync now first, then apply.'],
    ['offline', "You're offline. Nothing was changed; removals need a connection. Your choices are still here."],
    ['newer-schema', 'Tome of Secrets was updated. Reload this tab, then apply.'],
    ['library', "Couldn't reach the household library. Nothing was changed."],
    ['protected', `${PROTECTED_TITLE} now has quest history, so it can't be dropped. Nothing was changed.`],
    ['storage', "This browser's storage is full, so nothing was changed. Free some space, or remove uploaded covers, and try again."]
  ];

  test.each(cases)('blocked %s renders its sentence and keeps the choices', async (reason, sentence) => {
    const adapter = makeAdapter([makeBook(1), makeBook(2)]);
    await start(adapter);
    row(bookId(1)).querySelector('.library-tidy-type-btn[data-type="ebook"]').click();
    row(bookId(2)).querySelector('.library-tidy-drop-btn').click();
    applyTidy.mockImplementation(async () => {
      if (reason === 'protected') {
        // Book 2 gained quest history while the panel was open.
        adapter.state[STORAGE_KEYS.BOOKS][bookId(2)].links.questIds = ['q-1'];
      }
      return { status: 'blocked', reason, pushed: false };
    });
    applyBtn().click();
    await settle();
    expect(message()).toBe(sentence);
    expect(row(bookId(1)).querySelector('.library-tidy-type-btn[data-type="ebook"]').getAttribute('aria-pressed')).toBe('true');
    if (reason === 'protected') {
      // The row is redrawn as protected: no Drop, and the refused drop is no longer a choice.
      expect(row(bookId(2)).querySelector('.library-tidy-drop-btn')).toBeNull();
      expect(applyBtn().textContent).toBe('Apply 1 choice');
    } else {
      expect(row(bookId(2)).querySelector('.library-tidy-drop-btn').getAttribute('aria-pressed')).toBe('true');
      expect(applyBtn().textContent).toBe('Apply 2 choices');
    }
  });
});

describe('two tabs over one save (bookTidy is read from storage)', () => {
  const storedTidy = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.BOOK_TIDY));
  const staleTidy = { status: 'pending', postponedAt: null, completedAt: null, removedBooks: {} };

  test('a stale tab pressing Later and reconciling keeps every book the other tab removed', async () => {
    const books = range(0, 50).map(n => makeBook(n));
    const tabA = makeAdapter(books);
    const tabB = makeAdapter(books);
    await start(tabA);

    // Tab B drops 45 books; tab A's RAM still holds the bookTidy it loaded.
    const dropped = range(0, 45).map(bookId);
    const result = await applyTidy({
      stateAdapter: tabB,
      decisions: dropped.map(id => ({ bookId: id, kind: 'drop' })),
      catalog: null,
      service: null,
      cloud: null,
      confirm: async () => true
    });
    expect(result.status).toBe('applied');
    expect(Object.keys(storedTidy().removedBooks)).toHaveLength(45);
    expect(tabA.state[STORAGE_KEYS.BOOK_TIDY].removedBooks).toEqual({});

    await controller.handleLater();
    controller._reconcileStatus();
    await settle();

    const stored = storedTidy();
    expect(stored.status).toBe('postponed');
    expect(Object.keys(stored.removedBooks).sort()).toEqual([...dropped].sort());
    // Tab A's RAM follows the stored record.
    expect(Object.keys(tabA.getBookTidy().removedBooks)).toHaveLength(45);
  });

  test('tab A restores entries that tab B removed, and only those leave removedBooks', async () => {
    const books = range(0, 5).map(n => makeBook(n));
    const tabA = makeAdapter(books);
    const tabB = makeAdapter(books);
    const dropped = [bookId(0), bookId(1), bookId(2)];
    await applyTidy({
      stateAdapter: tabB,
      decisions: dropped.map(id => ({ bookId: id, kind: 'drop' })),
      catalog: null, service: null, cloud: null, confirm: async () => true
    });
    // Tab A has B's books (re-read), but its RAM bookTidy is the one it loaded.
    tabA.state[STORAGE_KEYS.BOOKS] = JSON.parse(JSON.stringify(tabB.state[STORAGE_KEYS.BOOKS]));
    tabA.state[STORAGE_KEYS.BOOK_TIDY] = { ...staleTidy };

    await expect(restoreRemovedBooks(tabA, [bookId(0), bookId(1)])).resolves.toBe(2);

    expect(Object.keys(storedTidy().removedBooks)).toEqual([bookId(2)]);
    expect(tabA.getBook(bookId(0))).toBeTruthy();
    expect(tabA.getBook(bookId(1))).toBeTruthy();
    expect(tabA.getBook(bookId(2))).toBeFalsy();
  });

  test('setBookTidy never drops a stored removed entry, unless it is one the restore put back', () => {
    const removedBooks = { [bookId(1)]: makeBook(1), [bookId(2)]: makeBook(2) };
    const adapter = makeAdapter([makeBook(3)], { removedBooks });
    adapter.state[STORAGE_KEYS.BOOK_TIDY] = { ...staleTidy };

    expect(adapter.setBookTidy({ ...staleTidy, status: 'postponed' })).toBeTruthy();
    expect(Object.keys(storedTidy().removedBooks).sort()).toEqual([bookId(1), bookId(2)].sort());
    expect(storedTidy().status).toBe('postponed');

    expect(adapter.setBookTidy({ ...staleTidy }, { restoredIds: [bookId(1)] })).toBeTruthy();
    expect(Object.keys(storedTidy().removedBooks)).toEqual([bookId(2)]);
    expect(Object.keys(adapter.state[STORAGE_KEYS.BOOK_TIDY].removedBooks)).toEqual([bookId(2)]);
  });
});
