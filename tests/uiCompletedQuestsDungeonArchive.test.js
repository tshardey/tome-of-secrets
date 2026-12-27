/**
 * @jest-environment jsdom
 */

import * as ui from '../assets/js/character-sheet/ui.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';

describe('ui.renderCompletedQuests dungeon archive sections', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <select id="keeperBackground"></select>
      <select id="wizardSchool"></select>

      <div id="completed-quests-container">
        <h3 id="completed-summary"></h3>
        <div class="completed-quests-sections">
          <div class="dungeon-archive-section">
            <h4>Dungeon Rooms</h4>
            <div id="dungeon-rooms-archive-container" class="dungeon-archive-cards-grid"></div>
          </div>
          <div class="dungeon-archive-section">
            <h4>Dungeon Encounters</h4>
            <div id="dungeon-encounters-archive-container" class="dungeon-archive-cards-grid"></div>
          </div>
          <div class="other-quests-section">
            <h4>Other Quests</h4>
            <div class="quest-cards-container"></div>
          </div>
        </div>
      </div>
    `;

    characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [];
  });

  test('renders dungeon rooms + encounters into separate containers and keeps indices from original completed list', () => {
    const completed = [
      // originalIndex 0: non-dungeon
      {
        type: '♥ Organize the Stacks',
        prompt: 'Fantasy',
        book: 'A',
        month: 'Jan',
        year: '2024',
        rewards: { xp: 1, inkDrops: 0, paperScraps: 0, items: [] },
        buffs: [],
      },
      // originalIndex 1: dungeon room (challenge)
      {
        type: '♠ Dungeon Crawl',
        prompt: 'Room challenge',
        month: 'Jan',
        year: '2024',
        isEncounter: false,
        roomNumber: '1',
        rewards: { xp: 1, inkDrops: 0, paperScraps: 0, items: [] },
        buffs: [],
      },
      // originalIndex 2: dungeon encounter
      {
        type: '♠ Dungeon Crawl',
        prompt: 'Encounter prompt',
        month: 'Jan',
        year: '2024',
        isEncounter: true,
        roomNumber: '1',
        encounterName: 'Zombie',
        rewards: { xp: 1, inkDrops: 0, paperScraps: 0, items: [] },
        buffs: [],
      },
    ];

    characterState[STORAGE_KEYS.COMPLETED_QUESTS] = completed;

    ui.renderCompletedQuests();

    const rooms = document.querySelectorAll('#dungeon-rooms-archive-container .tome-card');
    const encounters = document.querySelectorAll('#dungeon-encounters-archive-container .tome-card');
    const otherCards = document.querySelectorAll('.other-quests-section .quest-cards-container .tome-card');

    expect(rooms).toHaveLength(1);
    expect(encounters).toHaveLength(1);
    expect(otherCards).toHaveLength(1);

    // Ensure indices preserved for delegated edit button routing
    expect(rooms[0].querySelector('.edit-quest-btn')?.dataset.index).toBe('1');
    expect(encounters[0].querySelector('.edit-quest-btn')?.dataset.index).toBe('2');
  });

  test('when grouping by quest type, renders flat list of cards (no month subgroups)', () => {
    const completed = [
      {
        type: '♥ Organize the Stacks',
        prompt: 'Fantasy',
        book: 'Book A',
        dateCompleted: '2026-01-15T12:00:00Z',
        rewards: { xp: 1, inkDrops: 0, paperScraps: 0, items: [] },
        buffs: [],
      },
      {
        type: '♥ Organize the Stacks',
        prompt: 'Mystery',
        book: 'Book B',
        dateCompleted: '2026-02-10T12:00:00Z',
        rewards: { xp: 1, inkDrops: 0, paperScraps: 0, items: [] },
        buffs: [],
      },
      {
        type: '♥ Organize the Stacks',
        prompt: 'Sci-Fi',
        book: 'Book C',
        dateCompleted: '2026-01-20T12:00:00Z',
        rewards: { xp: 1, inkDrops: 0, paperScraps: 0, items: [] },
        buffs: [],
      },
    ];

    characterState[STORAGE_KEYS.COMPLETED_QUESTS] = completed;

    ui.renderCompletedQuests();

    const monthHeadings = document.querySelectorAll('.other-quests-section .quest-cards-container .archive-month-heading');
    const cards = document.querySelectorAll('.other-quests-section .quest-cards-container .tome-card');

    expect(monthHeadings).toHaveLength(0);
    expect(cards).toHaveLength(3);
  });

  test('legacy quest with inkDrops/paperScraps renders XP and blueprints only', () => {
    const completed = [
      {
        type: '♣ Side Quest',
        prompt: 'An old side quest',
        book: 'Old Book',
        dateCompleted: '2025-06-15T12:00:00Z',
        rewards: { xp: 40, inkDrops: 25, paperScraps: 10, blueprints: 5, items: [], modifiedBy: [] },
        receipt: {
          base: { xp: 40, inkDrops: 25, paperScraps: 10, blueprints: 5 },
          modifiers: [],
          final: { xp: 40, inkDrops: 25, paperScraps: 10, blueprints: 5 }
        },
        buffs: [],
      },
      {
        type: '♠ Dungeon Crawl',
        prompt: 'Old room',
        dateCompleted: '2025-06-16T12:00:00Z',
        isEncounter: false,
        roomNumber: '1',
        rewards: { xp: 0, inkDrops: 0, paperScraps: 5, items: [] },
        buffs: [],
      },
    ];

    characterState[STORAGE_KEYS.COMPLETED_QUESTS] = completed;

    ui.renderCompletedQuests();

    const html = document.getElementById('completed-quests-container').innerHTML;
    const text = document.getElementById('completed-quests-container').textContent;
    expect(html).not.toMatch(/undefined|NaN|Ink/);
    expect(text).not.toMatch(/Paper|💧|📄/);
    expect(text).toContain('+40 XP');
    expect(text).toContain('+5 📜');
    // Legacy currency is hidden, never shown as dollars
    expect(text).not.toContain('$');
  });

  test('quest-completion receipt pop-up shows a single dollar line and no Ink/Paper', () => {
    ui.displayCalculationReceipt(
      {
        base: { xp: 15, dollars: 15, blueprints: 0 },
        modifiers: [{ source: "Librarian's Compass", type: 'effect:add_flat', value: 4, description: '+$4', currency: 'dollars' }],
        final: { xp: 15, dollars: 19, blueprints: 0 },
        items: [],
        modifiedBy: ["Librarian's Compass"]
      },
      '♥ Organize the Stacks',
      'Fantasy'
    );

    const text = document.body.textContent;
    expect(text).toContain('Fund: +$15');
    expect(text).toContain('+$4');
    expect(text).toContain('Fund: +$19');
    expect(text).not.toMatch(/Ink|Paper|undefined|NaN/);
  });

  test('receipt is styled by classes and its labelled close button removes the backdrop too', () => {
    const receipt = { base: { xp: 15, dollars: 0, blueprints: 0 }, modifiers: [], final: { xp: 15, dollars: 0, blueprints: 0 }, items: [] };
    ui.displayCalculationReceipt(receipt, '♥ Organize the Stacks', 'Fantasy');

    const box = document.querySelector('.calculation-receipt');
    expect(box.getAttribute('role')).toBe('dialog');
    expect(document.getElementById(box.getAttribute('aria-labelledby')).textContent).toBe('Reward Calculation Breakdown');
    expect(box.getAttribute('style')).toBeNull();
    expect(box.querySelector('[style]')).toBeNull();
    const close = box.querySelector('.calculation-receipt__close');
    expect(close.getAttribute('aria-label')).toBe('Close reward breakdown');
    expect(close.type).toBe('button');

    close.click();
    expect(document.querySelector('.calculation-receipt')).toBeNull();
    expect(document.querySelector('.calculation-receipt-backdrop')).toBeNull();

    ui.displayCalculationReceipt(receipt);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.calculation-receipt')).toBeNull();
    expect(document.querySelector('.calculation-receipt-backdrop')).toBeNull();
  });

  test('each way of closing a receipt says so once, after it is off the page', () => {
    jest.useFakeTimers();
    const receipt = { base: { xp: 15 }, modifiers: [], final: { xp: 15 }, items: [] };
    const openAtClose = [];
    const onClosed = () => openAtClose.push(ui.isCalculationReceiptOpen());
    document.addEventListener(ui.RECEIPT_CLOSED_EVENT, onClosed);
    try {
      const ways = [
        () => document.querySelector('.calculation-receipt__close').click(),
        () => document.querySelector('.calculation-receipt-backdrop').click(),
        () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
        () => jest.advanceTimersByTime(10000)
      ];
      ways.forEach((close, i) => {
        expect(ui.isCalculationReceiptOpen()).toBe(false);
        ui.displayCalculationReceipt(receipt);
        expect(ui.isCalculationReceiptOpen()).toBe(true);
        expect(openAtClose).toHaveLength(i);
        close();
        jest.advanceTimersByTime(10000);
        expect(openAtClose).toHaveLength(i + 1);
      });
      expect(openAtClose).toEqual([false, false, false, false]);
    } finally {
      document.removeEventListener(ui.RECEIPT_CLOSED_EVENT, onClosed);
      jest.useRealTimers();
    }
  });

  test('legacy receipt with only Ink/Paper base values shows no currency line', () => {
    ui.displayCalculationReceipt({
      base: { xp: 0, inkDrops: 10, paperScraps: 5, blueprints: 0 },
      modifiers: [],
      final: { xp: 0, inkDrops: 10, paperScraps: 5, blueprints: 0 },
      items: [],
      modifiedBy: []
    });

    const text = document.body.textContent;
    expect(text).toContain('No base rewards');
    expect(text).not.toMatch(/Ink|Paper|Fund|undefined|NaN/);
  });

  test('uses legacy month/year when dateCompleted is missing and renders flat list by type', () => {
    const completed = [
      {
        type: '♥ Organize the Stacks',
        prompt: 'Fantasy',
        book: 'Book A',
        month: 'November',
        year: '2025',
        rewards: { xp: 1, inkDrops: 0, paperScraps: 0, items: [] },
        buffs: [],
      },
      {
        type: '♥ Organize the Stacks',
        prompt: 'Mystery',
        book: 'Book B',
        month: 'Dec',
        year: '2025',
        rewards: { xp: 1, inkDrops: 0, paperScraps: 0, items: [] },
        buffs: [],
      },
    ];

    characterState[STORAGE_KEYS.COMPLETED_QUESTS] = completed;

    ui.renderCompletedQuests();

    const monthHeadings = document.querySelectorAll('.other-quests-section .quest-cards-container .archive-month-heading');
    const cards = document.querySelectorAll('.other-quests-section .quest-cards-container .tome-card');

    expect(monthHeadings).toHaveLength(0);
    expect(cards).toHaveLength(2);
  });
});

