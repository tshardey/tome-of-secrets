/**
 * @jest-environment jsdom
 *
 * What a finished restoration project and a restored wing pay, and that nothing is paid twice.
 * That the Finished sheet's preview says the same is proven in tests/characterSheet.test.js. Rooms 7, 11 and 12
 * have no steps here (helpers/unbuiltRooms.js).
 */
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { restorationProjects, wings } from '../assets/js/character-sheet/data.js';
import { GAME_CONFIG } from '../assets/js/config/gameConfig.js';
import { QuestController } from '../assets/js/controllers/QuestController.js';
import { RestorationController } from '../assets/js/controllers/RestorationController.js';
import { payoutParts, projectPayout, questProjectPayText, wingPayout } from '../assets/js/restoration/restorationRewards.js';
import { getRewardText } from '../assets/js/restoration/rewardText.js';
import { createRestorationQuest } from '../assets/js/restoration/startProject.js';
import { computeQuestCompletion } from '../assets/js/services/completionCore.js';
import { validateDataWith } from './helpers/validateData.js';

jest.mock('../assets/js/restoration/rooms.js', () => jest.requireActual('./helpers/unbuiltRooms.js').roomsWithUnbuilt());

const [SWEEP, MEND, VAULT] = ['declutter-cursed-tome', 'repair-cursed-tome', 'seal-cursed-vault'];
const [HALL_SWEEP, HALL_MEND, FUSE] = ['declutter-hall-of-whispers', 'repair-hall-of-whispers', 'fuse-shattered-glass'];
const projectsOf = (wingId) => Object.keys(restorationProjects).filter((id) => restorationProjects[id].wingId === wingId);
const SHADOW = projectsOf('5');
const without = (ids, ...gone) => ids.filter((id) => !gone.includes(id));
const { monster } = GAME_CONFIG.rewards.encounter;
const MONSTER_XP = monster.xp;

let stateAdapter;
let controller;
let messages;
/** A save with these projects and wings finished, and the controller that finishes the next one. */
function play({ projects = [], completedWings = [], blueprints = 999 } = {}) {
    localStorage.clear();
    stateAdapter = new StateAdapter({
        ...createEmptyCharacterState(),
        [STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS]: [...projects],
        [STORAGE_KEYS.COMPLETED_WINGS]: [...completedWings],
        [STORAGE_KEYS.DUSTY_BLUEPRINTS]: blueprints
    });
    messages = [];
    controller = new QuestController(stateAdapter, document.createElement('form'), {});
    controller.updateCurrency = jest.fn();
    controller.showRewardNotification = (message) => messages.push(message);
}
const questFor = (id) => createRestorationQuest(id, restorationProjects[id].wingId);
const finish = (id) => controller.handleRestorationProjectCompletion(questFor(id));
const sum = (calls) => calls.reduce(
    (total, [{ xp, dollars }]) => ({ xp: total.xp + xp, dollars: total.dollars + dollars }), { xp: 0, dollars: 0 });
const paid = () => sum(controller.updateCurrency.mock.calls);

beforeEach(() => play());
afterEach(() => { monster.xp = MONSTER_XP; });

describe('projectPayout', () => {
    test("Declutter pays twice the monster's XP, whatever that is", () => {
        expect(projectPayout(restorationProjects[SWEEP].reward)).toEqual({ xp: 60, dollars: 0 });
        monster.xp = 7;
        expect(projectPayout(restorationProjects[SWEEP].reward)).toEqual({ xp: 14, dollars: 0 });
    });

    test('Repair pays $30', () => {
        expect(projectPayout(restorationProjects[MEND].reward)).toEqual({ xp: 0, dollars: 30 });
    });

    test('every other project pays nothing of its own', () => {
        for (const id of without(Object.keys(restorationProjects), SWEEP, MEND, HALL_SWEEP, HALL_MEND)) {
            expect(projectPayout(restorationProjects[id].reward)).toEqual({ xp: 0, dollars: 0 });
        }
        expect(projectPayout(undefined)).toEqual({ xp: 0, dollars: 0 });
        expect(projectPayout({ type: 'special', dollars: 5, monsterXp: 5 })).toEqual({ xp: 0, dollars: 0 });
    });
});

describe('questProjectPayText', () => {
    test("a restoration quest says its project's pay", () => {
        expect(questProjectPayText(questFor(SWEEP))).toBe('+60 XP');
        expect(questProjectPayText(questFor(MEND))).toBe('+$30');
        expect(questProjectPayText(questFor(VAULT))).toBe('');
    });

    test('another type of quest says nothing, even with restorationData', () => {
        expect(questProjectPayText({ ...questFor(MEND), type: '♣ Side Quest' })).toBe('');
    });

    test('an unknown project or missing restorationData says nothing', () => {
        const quest = questFor(MEND);
        expect(questProjectPayText({ ...quest, restorationData: { projectId: 'no-such-project' } })).toBe('');
        expect(questProjectPayText({ type: quest.type })).toBe('');
        expect(questProjectPayText(undefined)).toBe('');
    });
});

test('wingPayout: the Shadow Quarter pays 500 XP and $100, every other wing 75 XP and $25', () => {
    for (const wingId of Object.keys(wings)) {
        expect(wingPayout(wingId)).toEqual(wingId === '5' ? { xp: 500, dollars: 100 } : { xp: 75, dollars: 25 });
    }
});

describe('finishing a project', () => {
    test.each([
        [SWEEP, { xp: 60, dollars: 0 }, '+60 XP'],
        [MEND, { xp: 0, dollars: 30 }, '+$30'],
        [VAULT, { xp: 0, dollars: 0 }, 'Unlocked an adoption slot'],
        [HALL_SWEEP, { xp: 60, dollars: 0 }, '+60 XP'],
        [HALL_MEND, { xp: 0, dollars: 30 }, '+$30'],
        [FUSE, { xp: 0, dollars: 0 }, 'Unlocked a display slot']
    ])('%s pays, spends its blueprints and says so', (id, payout, text) => {
        play({ blueprints: 50 });
        expect(finish(id)).toBe(true);
        expect(paid()).toEqual(payout);
        expect(stateAdapter.getDustyBlueprints()).toBe(50 - restorationProjects[id].cost);
        expect(messages).toEqual([`Restoration Project Complete! ${text}`]);
    });

    test.each([SWEEP, MEND, HALL_SWEEP, HALL_MEND])('%s pays on top of the quest base', (id) => {
        const { completedQuest } = computeQuestCompletion(questFor(id), { stateAdapter, background: '', wizardSchool: '' });
        expect(completedQuest.rewards).toMatchObject({ xp: 0, dollars: GAME_CONFIG.rewards.questBase.dollars });
        controller.handleRestorationProjectCompletion(completedQuest);
        expect(paid()).toEqual(projectPayout(restorationProjects[id].reward));
        // The quest keeps its own reward: the project's is not mixed into what the quest pays
        expect(completedQuest.rewards).toMatchObject({ xp: 0, dollars: GAME_CONFIG.rewards.questBase.dollars });
    });

    test.each([SWEEP, MEND, HALL_SWEEP, HALL_MEND])('%s finished a second time pays nothing more, and does not say it did', (id) => {
        finish(id);
        const once = paid();
        messages.length = 0;
        finish(id);
        expect(paid()).toEqual(once);
        expect(stateAdapter.getCompletedRestorationProjects()).toEqual([id]);
        expect(messages).toEqual(['Restoration Project Complete! Its reward was already claimed.']);
    });

    test('one that is short of blueprints pays nothing', () => {
        play({ blueprints: 5 });
        expect(finish(SWEEP)).toBe(false);
        expect(paid()).toEqual({ xp: 0, dollars: 0 });
        expect(stateAdapter.getCompletedRestorationProjects()).toEqual([]);
    });
});

describe('restoring a wing', () => {
    test('the eighth project of the Shadow Quarter pays 500 XP and $100, the seventh nothing', () => {
        expect(SHADOW).toHaveLength(8);
        const slots = without(SHADOW, SWEEP, MEND, HALL_SWEEP, HALL_MEND);
        slots.forEach(finish);
        expect(paid()).toEqual({ xp: 0, dollars: 0 });
        [HALL_SWEEP, HALL_MEND].forEach(finish);
        expect(paid()).toEqual({ xp: 60, dollars: 30 });
        finish(SWEEP); // the seventh: its own 60 XP and no more
        expect(paid()).toEqual({ xp: 120, dollars: 30 });
        expect(stateAdapter.isWingCompleted('5')).toBe(false);
        messages.length = 0;
        finish(MEND);
        expect(paid()).toEqual({ xp: 620, dollars: 160 });
        expect(stateAdapter.isWingCompleted('5')).toBe(true);
        expect(messages).toEqual(['Wing Restored! +500 XP, +$100', 'Restoration Project Complete! +$30']);
    });

    test('a wing already completed is not paid again: only the two new steps pay', () => {
        play({ projects: without(SHADOW, SWEEP, MEND), completedWings: ['5'] });
        finish(SWEEP);
        finish(MEND);
        expect(paid()).toEqual({ xp: 60, dollars: 30 });
        expect(stateAdapter.getCompletedWings()).toEqual(['5']);
    });

    test('its last project finished a second time pays the wing no second time', () => {
        play({ projects: without(SHADOW, SWEEP) });
        finish(SWEEP);
        finish(SWEEP);
        expect(paid()).toEqual({ xp: 560, dollars: 100 });
    });

    test.each(without(Object.keys(wings), '5'))('wing %s still pays 75 XP and $25', (wingId) => {
        const projects = projectsOf(wingId);
        play({ projects: projects.slice(1) });
        finish(projects[0]);
        expect(paid()).toEqual({ xp: 75, dollars: 25 });
        expect(messages[0]).toBe('Wing Restored! +75 XP, +$25');
    });
});

test("RestorationController's own path pays the same, and once", () => {
    play({ projects: without(SHADOW, SWEEP) });
    const updateCurrency = jest.fn();
    const path = new RestorationController(stateAdapter, null, { updateCurrency, saveState() {} });
    expect(path.completeRestorationProject(SWEEP).success).toBe(true);
    expect(sum(updateCurrency.mock.calls)).toEqual({ xp: 560, dollars: 100 });
    expect(path.completeRestorationProject(SWEEP).success).toBe(false);
    expect(sum(updateCurrency.mock.calls)).toEqual({ xp: 560, dollars: 100 });
});

describe('validate-data', () => {
    test.each([
        ['a misspelled amount', { type: 'resources', dollar: 30 }, 'pays "dollar", which nothing pays out'],
        ['a misspelled amount beside a right one', { type: 'resources', monsterXp: 2, xp: 5 }, 'pays "xp", which nothing pays out'],
        ['no amount at all', { type: 'resources' }, 'pays nothing'],
        ['an amount of nothing', { type: 'resources', monsterXp: 0 }, 'needs a positive number as its monsterXp'],
        ['a negative amount', { type: 'resources', dollars: -30 }, 'needs a positive number as its dollars'],
        ['an amount that is text', { type: 'resources', dollars: '30' }, 'needs a positive number as its dollars']
    ])('refuses a `resources` reward with %s', (_name, reward, problem) => {
        const { status, stdout } = validateDataWith('restorationProjects.json', (projects) => { projects[HALL_MEND].reward = reward; });
        expect(status).toBe(1);
        expect(stdout).toContain(`Restoration project "${HALL_MEND}" has a resources reward that ${problem}`);
    });

    test.each([
        ['a misspelled type', { type: 'resource', dollars: 30 }, 'has a reward of unknown type "resource"'],
        ['no type', { dollars: 30 }, 'has a reward without a type'],
        ['no reward', null, 'has no reward'],
        ['money beside a display slot', { type: 'passiveItemSlot', dollars: 30 }, 'has a passiveItemSlot reward with dollars, which only a resources reward pays'],
        ['XP beside an adoption slot', { type: 'passiveFamiliarSlot', monsterXp: 2 }, 'has a passiveFamiliarSlot reward with monsterXp, which only a resources reward pays']
    ])('refuses a project with %s', (_name, reward, problem) => {
        const { status, stdout } = validateDataWith('restorationProjects.json', (projects) => { projects[HALL_MEND].reward = reward; });
        expect(status).toBe(1);
        expect(stdout).toContain(`Restoration project "${HALL_MEND}" ${problem}`);
    });
});

test('the rewards in words', () => {
    expect(getRewardText(restorationProjects[SWEEP].reward)).toBe('60 XP');
    expect(getRewardText(restorationProjects[MEND].reward)).toBe('$30');
    expect(getRewardText({ type: 'resources', monsterXp: 1, dollars: 5 })).toBe('30 XP and $5');
    expect(payoutParts({ xp: 0, dollars: 0 })).toEqual([]);
});
