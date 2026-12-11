/**
 * Realistic character state for the desktop layout specs (layout overhaul stage 6):
 * three active quests (two of them restoration projects, one affordable and one short),
 * two active atmospheric buffs, three finished quests, two equipped items in three slots
 * (level 1), and a school, background and sanctum chosen. Seeded into localStorage
 * before the page loads, as phone-sections.spec.js does.
 */

function monthYear() {
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const now = new Date();
    return { month: months[now.getMonth()], year: String(now.getFullYear()) };
}

function book(id, title, extra = {}) {
    return {
        id, title, author: 'A. Writer', cover: null, pageCount: 320, status: 'reading', type: 'physical',
        tags: ['fantasy'], dateAdded: '2026-12-01T00:00:00.000Z', dateCompleted: null,
        links: { questIds: [], curriculumPromptIds: [] }, ...extra
    };
}

function quest(id, bookId, title, extra = {}) {
    return {
        id, type: '♥ Organize the Stacks', prompt: 'Fantasy: Read a fantasy book', book: title, bookId,
        ...monthYear(), dateAdded: '2026-12-01T00:00:00.000Z',
        rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], notes: '', ...extra
    };
}

function restoration(id, bookId, title, projectId, projectName, wingId, wingName, cost) {
    return quest(id, bookId, title, {
        type: '🔨 Restoration Project',
        prompt: 'Read a non-fiction book.',
        restorationData: { projectId, projectName, wingId, wingName, cost }
    });
}

const DESKTOP_STATE = {
    characterSheet: {
        keeperName: 'Wren',
        level: '1',
        wizardSchool: 'Divination',
        keeperBackground: 'archivist',
        librarySanctum: 'The Spire of Whispers',
    },
    books: {
        b1: book('b1', 'Piranesi'),
        b2: book('b2', 'The Name of the Wind'),
        b3: book('b3', 'The Library Book'),
        b4: book('b4', 'Project Hail Mary', { status: 'completed', dateCompleted: '2026-12-08T00:00:00.000Z' }),
        b5: book('b5', 'The Hobbit', { status: 'completed', dateCompleted: '2026-12-03T00:00:00.000Z' }),
        b6: book('b6', 'The Starless Sea', { status: 'completed', dateCompleted: '2026-11-20T00:00:00.000Z' }),
    },
    activeAssignments: [
        quest('q1', 'b1', 'Piranesi'),
        restoration('q2', 'b3', 'The Library Book', 'restore-card-catalog', 'Restore the Card Catalog System', '1', 'The Scholarly Archives', 25),
        restoration('q3', null, '', 'restore-protective-wards', 'Restore the Protective Wards', '5', 'Wing 5', 45),
    ],
    completedQuests: [
        { ...quest('c1', 'b4', 'Project Hail Mary'), type: '♣ The Lending Cart', dateCompleted: '2026-12-08', rewards: { xp: 15, dollars: 0, items: [] } },
        { ...quest('c2', 'b5', 'The Hobbit'), dateCompleted: '2026-12-03', rewards: { xp: 15, dollars: 0, items: [] } },
        { ...quest('c3', 'b6', 'The Starless Sea'), dateCompleted: '2026-11-20', rewards: { xp: 15, dollars: 0, items: [] } },
    ],
    atmosphericBuffs: {
        'the-candlight-study': { daysUsed: 3, isActive: true },
        'the-herbalists-nook': { daysUsed: 5, isActive: true },
    },
    inventoryItems: [{ name: "Librarian's Compass" }],
    equippedItems: [{ name: 'Scatter Brain Scarab' }, { name: 'Amulet of Duality' }],
    dustyBlueprints: 42,
    completedRestorationProjects: ['restore-grand-entrance'],
    // A returning player who already tidied their library (no tidy banner).
    bookTidy: { status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {} },
};

/** Seed once per test (a reload keeps what the page saved). */
async function seedDesktopState(page) {
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('desktop-state-seeded')) return;
        sessionStorage.setItem('desktop-state-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
    }, DESKTOP_STATE);
}

module.exports = { DESKTOP_STATE, seedDesktopState };
