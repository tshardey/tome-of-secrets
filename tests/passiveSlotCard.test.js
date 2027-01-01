/**
 * @jest-environment jsdom
 *
 * The cards of the passive slots: where a slot is, and filling the one the player chose. The real
 * renderer, click handler, controller and StateAdapter work together here.
 */
import { InventoryController } from '../assets/js/controllers/InventoryController.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import * as ui from '../assets/js/character-sheet/ui.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { initializeDelegatedClickHandler } from '../assets/js/character-sheet/delegatedClickHandler.js';
import { buildFormBlob } from '../assets/js/character-sheet/formBlob.js';
import { slotPlace } from '../assets/js/restoration/slotPlace.js';
import { UNBUILT } from './helpers/unbuiltRooms.js';

jest.mock('../assets/js/restoration/rooms.js', () => jest.requireActual('./helpers/unbuiltRooms.js').roomsWithUnbuilt());

const CAT = 'Tome-Bound Cat';
const DRAGON = 'Pocket Dragon';
const PAINTING = 'Gilded Painting';
const COMPASS = "Librarian's Compass";

const slot = (slotId, unlockedFrom, itemName = null) => ({ slotId, unlockedFrom, itemName });
const VAULT = slot('f-vault', 'seal-cursed-vault');
const CHANDELIER = slot('f-chandelier', 'polish-grand-chandelier');

let form;
let stateAdapter;
let saveState;
let controller;

/** Start the inventory section on this save. */
function open({ inventory = [], equipped = [], itemSlots = [], familiarSlots = [] }) {
    document.body.innerHTML = `
        <form id="character-sheet">
            <input id="keeperName" value="Wren" />
            <input id="wearable-slots" type="number" value="3" />
            <input id="non-wearable-slots" type="number" value="3" />
            <input id="familiar-slots" type="number" value="3" />
            <select id="item-select"><option value="${DRAGON}">${DRAGON}</option></select>
            <button type="button" id="add-item-button"></button>
            <div id="equipped-items-list"></div>
            <div id="inventory-list"></div>
            <div id="passive-item-slots-character-sheet"></div>
            <div id="passive-familiar-slots-character-sheet"></div>
        </form>`;
    form = document.getElementById('character-sheet');
    Object.assign(characterState, createEmptyCharacterState(), {
        [STORAGE_KEYS.INVENTORY_ITEMS]: inventory.map((name) => ({ name })),
        [STORAGE_KEYS.EQUIPPED_ITEMS]: equipped.map((name) => ({ name })),
        [STORAGE_KEYS.PASSIVE_ITEM_SLOTS]: itemSlots.map((one) => ({ ...one })),
        [STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS]: familiarSlots.map((one) => ({ ...one }))
    });
    stateAdapter = new StateAdapter(characterState);
    saveState = jest.fn();
    controller = new InventoryController(stateAdapter, form, { ui, saveState });
    controller.initialize();
    initializeDelegatedClickHandler(form, { ability: {}, inventory: controller, quest: {}, buff: {} }, ui);
    controller.renderLoadout();
}

const card = (slotId) => form.querySelector(`.passive-slot-card[data-slot-id="${slotId}"]`);
const list = (slotId) => card(slotId).querySelector('select');
const choices = (slotId) => [...list(slotId).options].map(({ value }) => value).filter(Boolean);
const names = (items) => items.map(({ name }) => name);
const inSlots = (slots) => Object.fromEntries(slots.map(({ slotId, itemName }) => [slotId, itemName]));

function choose(slotId, name) {
    list(slotId).value = name;
}

function put(slotId) {
    card(slotId).querySelector('.fill-slot-btn').click();
}

beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = jest.fn();
});

describe('where a slot is', () => {
    test('in a room that is built', () => {
        expect(slotPlace(slot('a', 'restore-grand-entrance'))).toEqual({
            text: 'In the Heart of the Library, from Restore the Grand Entrance', note: null
        });
    });

    test('in a room that is not built yet', () => {
        expect(slotPlace(slot('a', UNBUILT[7]))).toEqual({
            text: 'In the Neglected Archives, from Cleanse the Darkened Stacks',
            note: 'Can be shown in the Heart until that room opens.'
        });
    });

    test('in a wing, when its project has no room', () => {
        expect(slotPlace(slot('a', 'restore-card-catalog')).text)
            .toBe('In the Scholarly Archives, from Restore the Card Catalog System');
        expect(slotPlace(slot('a', 'restore-stained-glass')).text)
            .toBe("In Heart's Gallery, from Restore the Stained Glass Windows");
        expect(slotPlace(slot('a', 'restore-card-catalog')).note).toBeNull();
    });

    test('from the expedition, or from nothing known', () => {
        expect(slotPlace(slot('a', 'series-expedition')).text).toBe('From the Expedition');
        expect(slotPlace(slot('a', null)).text).toBe('From: Unknown');
        expect(slotPlace(slot('a', 'constructor')).text).toBe('From: Unknown');
    });

    test('stands on the card, empty or filled', () => {
        open({ familiarSlots: [CHANDELIER, { ...VAULT, itemName: CAT }] });
        expect(card('f-chandelier').textContent)
            .toContain('In the Heart of the Library, from Polish the Grand Chandelier');
        expect(card('f-vault').textContent).toContain('from Seal the Cursed Vault');
        expect(form.textContent).not.toContain('seal-cursed-vault');
    });
});

describe('the list of an empty slot', () => {
    test('holds the familiars, or the other items, that lie in the inventory', () => {
        open({
            inventory: [CAT, PAINTING, COMPASS, 'The Grand Key', 'Something Renamed'],
            equipped: [DRAGON],
            familiarSlots: [CHANDELIER],
            itemSlots: [slot('i-doors', 'restore-grand-entrance')]
        });
        expect(choices('f-chandelier')).toEqual([CAT]);
        expect(choices('i-doors')).toEqual([PAINTING, COMPASS]);
    });

    test('names a thing once, and leaves out copies of what is equipped or in a slot', () => {
        open({
            inventory: [CAT, DRAGON, PAINTING, PAINTING, COMPASS],
            equipped: [COMPASS],
            familiarSlots: [CHANDELIER, { ...VAULT, itemName: CAT }],
            itemSlots: [slot('i-doors', 'restore-grand-entrance')]
        });
        expect(choices('f-chandelier')).toEqual([DRAGON]);
        expect(choices('i-doors')).toEqual([PAINTING]);
    });

    test('says so when there is nothing to put in', () => {
        open({ inventory: [PAINTING], familiarSlots: [CHANDELIER] });
        expect(list('f-chandelier')).toBeNull();
        expect(card('f-chandelier').querySelector('button')).toBeNull();
        expect(card('f-chandelier').textContent).toContain('No familiar in your inventory');
    });

    test('is not on a filled slot', () => {
        open({ inventory: [DRAGON], familiarSlots: [{ ...VAULT, itemName: CAT }] });
        expect(list('f-vault')).toBeNull();
    });

    test('follows the inventory, and keeps what was chosen', () => {
        open({ inventory: [CAT], familiarSlots: [CHANDELIER, VAULT] });
        choose('f-vault', CAT);
        document.getElementById('add-item-button').click();
        expect(choices('f-chandelier')).toEqual([CAT, DRAGON]);
        expect(list('f-vault').value).toBe(CAT);
        expect(list('f-chandelier').value).toBe('');
    });

    test('has a label, a group named after the place, and a button that does not submit', () => {
        open({ inventory: [CAT], familiarSlots: [CHANDELIER] });
        expect(card('f-chandelier').getAttribute('role')).toBe('group');
        expect(card('f-chandelier').getAttribute('aria-label')).toBe(slotPlace(CHANDELIER).text);
        expect(card('f-chandelier').querySelector('.fill-slot-btn').type).toBe('button');
        expect(list('f-chandelier').labels[0].textContent).toContain('Choose a familiar');
    });
});

describe('filling a slot', () => {
    test('fills the slot whose button was pressed, not the first', () => {
        open({ inventory: [CAT, DRAGON], familiarSlots: [CHANDELIER, VAULT] });
        choose('f-vault', DRAGON);
        put('f-vault');
        expect(inSlots(stateAdapter.getPassiveFamiliarSlots())).toEqual({ 'f-chandelier': null, 'f-vault': DRAGON });
        expect(choices('f-chandelier')).toEqual([CAT]);
        expect(saveState).toHaveBeenCalledTimes(1);
    });

    test('fills an item slot the same way', () => {
        open({
            inventory: [PAINTING],
            itemSlots: [slot('i-doors', 'restore-grand-entrance'), slot('i-desk', 'repair-front-desk')]
        });
        choose('i-desk', PAINTING);
        put('i-desk');
        expect(inSlots(stateAdapter.getPassiveItemSlots())).toEqual({ 'i-doors': null, 'i-desk': PAINTING });
    });

    test('the thing leaves the inventory once', () => {
        open({ inventory: [CAT, DRAGON, PAINTING], familiarSlots: [CHANDELIER, VAULT] });
        choose('f-vault', DRAGON);
        const button = card('f-vault').querySelector('.fill-slot-btn');
        button.click();
        button.click(); // no longer on the page
        expect(names(stateAdapter.getInventoryItems())).toEqual([CAT, PAINTING]);
    });

    test('equipping it clears the slot', () => {
        open({ inventory: [CAT], familiarSlots: [CHANDELIER, VAULT] });
        choose('f-vault', CAT);
        put('f-vault');
        card('f-vault').querySelector('.equip-from-passive-btn').click();
        expect(inSlots(stateAdapter.getPassiveFamiliarSlots())).toEqual({ 'f-chandelier': null, 'f-vault': null });
        expect(names(stateAdapter.getEquippedItems())).toEqual([CAT]);
        expect(stateAdapter.getInventoryItems()).toEqual([]);
    });

    test('asks for a choice first, on the card itself', () => {
        open({ inventory: [CAT], familiarSlots: [CHANDELIER, VAULT] });
        put('f-vault');
        expect(card('f-vault').querySelector('[role="alert"]').textContent).toBe('Choose a familiar first.');
        expect(card('f-chandelier').querySelector('[role="alert"]')).toBeNull();
        expect(names(stateAdapter.getInventoryItems())).toEqual([CAT]);
        expect(saveState).not.toHaveBeenCalled();
    });

    test('never replaces what is in the slot by now', () => {
        open({ inventory: [CAT, DRAGON], familiarSlots: [VAULT] });
        choose('f-vault', DRAGON);
        characterState[STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS][0].itemName = CAT;
        put('f-vault');
        expect(inSlots(stateAdapter.getPassiveFamiliarSlots())).toEqual({ 'f-vault': CAT });
        expect(names(stateAdapter.getInventoryItems())).toEqual([CAT, DRAGON]);
        expect(card('f-vault').querySelector('h4').textContent).toContain(CAT); // redrawn
    });

    test('puts nothing in when the thing has left the inventory by now', () => {
        open({ inventory: [CAT, DRAGON], familiarSlots: [VAULT] });
        choose('f-vault', DRAGON);
        characterState[STORAGE_KEYS.INVENTORY_ITEMS].pop();
        // Called directly: jsdom would only log what a click handler throws.
        controller.fillChosenSlot(card('f-vault').querySelector('.fill-slot-btn'));
        expect(inSlots(stateAdapter.getPassiveFamiliarSlots())).toEqual({ 'f-vault': null });
        expect(choices('f-vault')).toEqual([CAT]);
        expect(saveState).not.toHaveBeenCalled();
    });

    test('keeps the keyboard at the slot, and not on one of its buttons', () => {
        open({ inventory: [CAT], familiarSlots: [CHANDELIER, VAULT] });
        choose('f-vault', CAT);
        put('f-vault');
        expect(document.activeElement).toBe(card('f-vault'));
    });

    test('the select never reaches the saved form', () => {
        open({ inventory: [CAT], familiarSlots: [CHANDELIER] });
        choose('f-chandelier', CAT);
        const select = list('f-chandelier');
        expect(select.hasAttribute('id')).toBe(false);
        expect(select.hasAttribute('name')).toBe(false);
        const blob = buildFormBlob(form, {});
        expect(blob.keeperName).toBe('Wren');
        expect(Object.values(blob)).not.toContain(CAT);
        expect([...new FormData(form).values()]).not.toContain(CAT);
    });
});

describe('Adopt and Display', () => {
    test('still use the first empty slot', () => {
        open({
            inventory: [CAT, PAINTING],
            familiarSlots: [CHANDELIER, VAULT],
            itemSlots: [slot('i-full', 'repair-front-desk', COMPASS), slot('i-doors', 'restore-grand-entrance')]
        });
        form.querySelector('.adopt-familiar-btn').click();
        form.querySelector('.display-item-btn').click();
        expect(inSlots(stateAdapter.getPassiveFamiliarSlots())).toEqual({ 'f-chandelier': CAT, 'f-vault': null });
        expect(inSlots(stateAdapter.getPassiveItemSlots())).toEqual({ 'i-full': COMPASS, 'i-doors': PAINTING });
        expect(stateAdapter.getInventoryItems()).toEqual([]);
        expect(saveState).toHaveBeenCalledTimes(2);
    });
});
