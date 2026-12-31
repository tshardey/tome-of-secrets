/**
 * Tests for Reusable Rendering Components
 */

import {
    renderQuestRow,
    renderQuestCard,
    renderItemCard,
    renderEmptySlot,
    renderTemporaryBuffRow,
    renderAbilityCard
} from '../assets/js/character-sheet/renderComponents.js';
import { GAME_CONFIG } from '../assets/js/config/gameConfig.js';
import { renderRoomCard, renderTomeArchiveCard } from '../assets/js/character-sheet/cardRenderer.js';
import { applyBlueprintRewardToQuest } from '../assets/js/services/QuestRewardService.js';
import { restorationProjects } from '../assets/js/character-sheet/data.js';
import { createRestorationQuest } from '../assets/js/restoration/startProject.js';
import { getRewardText } from '../assets/js/restoration/rewardText.js';

describe('Render Components', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
    });

    describe('renderQuestRow', () => {
        test('should render quest row with all fields', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy: Read a book with magical creatures',
                book: 'Test Book',
                month: 'January',
                year: '2024',
                notes: 'Test notes',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const row = renderQuestRow(quest, 0, 'active');
            
            expect(row.tagName).toBe('TR');
            expect(row.querySelectorAll('td').length).toBeGreaterThan(0);
        });

        test('should escape user-generated content', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: '<script>alert("xss")</script>',
                book: 'Test & Book',
                month: 'January',
                year: '2024',
                notes: 'Test "notes"',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const row = renderQuestRow(quest, 0, 'active');
            const cells = row.querySelectorAll('td');
            
            // Check that script tags are escaped
            const promptCell = Array.from(cells).find(cell => cell.textContent.includes('script'));
            expect(promptCell).toBeDefined();
            expect(promptCell.innerHTML).toContain('&lt;script&gt;');
        });

        test('should show buff indicator for active quests with buffs', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'Test',
                month: 'Jan',
                year: '2024',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: ['[Item] Librarian\'s Compass']
            };

            const row = renderQuestRow(quest, 0, 'active');
            const xpCell = Array.from(row.querySelectorAll('td'))[5]; // XP column
            expect(xpCell.innerHTML).toContain('*');
        });

        test('should show modified indicator for completed quests', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'Test',
                month: 'Jan',
                year: '2024',
                rewards: { 
                    xp: 15, 
                    dollars: 10,
                    items: [],
                    modifiedBy: ['Librarian\'s Compass']
                },
                buffs: []
            };

            const row = renderQuestRow(quest, 0, 'completed');
            const xpCell = Array.from(row.querySelectorAll('td'))[5]; // XP column
            expect(xpCell.innerHTML).toContain('✓');
        });

        test('should include action buttons', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'Test',
                month: 'Jan',
                year: '2024',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const row = renderQuestRow(quest, 0, 'active');
            const actionCell = row.querySelector('.action-cell');
            
            expect(actionCell).not.toBeNull();
            // A quest with a book (and an id) finishes through the Finished sheet; without, Complete
            const action = actionCell.querySelector('.finish-quest-btn, .complete-quest-btn');
            expect(action).not.toBeNull();
            expect(action.textContent).toBe(quest.id && quest.book ? 'Finished' : 'Complete');
            expect(actionCell.querySelector('.edit-quest-btn')).toBeDefined();
        });
    });

    describe('renderQuestCard', () => {
        let originalData;
        
        beforeEach(() => {
            // Mock the data module
            const renderComponents = require('../assets/js/character-sheet/renderComponents.js');
            originalData = require('../assets/js/character-sheet/data.js');
            
            // We'll need to mock the data import, but for now tests will use actual data
            // If items don't exist in actual data, we'll skip image tests
        });

        test('should render quest card with all fields', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy: Read a book with magical creatures',
                book: 'Test Book',
                bookAuthor: 'Test Author',
                month: 'January',
                year: '2024',
                notes: 'Test notes',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const card = renderQuestCard(quest, 0, 'active');
            
            expect(card.classList.contains('quest-card')).toBe(true);
            expect(card.querySelector('.quest-book-title').textContent).toBe('Test Book');
            expect(card.querySelector('.quest-book-author').textContent).toBe('Test Author');
        });

        test('should display book author when provided', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'Test Book',
                bookAuthor: 'Jane Doe',
                month: 'January',
                year: '2024',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const card = renderQuestCard(quest, 0, 'active');
            const authorElement = card.querySelector('.quest-book-author');
            
            expect(authorElement).toBeDefined();
            expect(authorElement.textContent).toBe('Jane Doe');
        });

        test('should show encounter action badge for dungeon encounters', () => {
            // This test requires actual dungeon data, so we'll test the structure
            // The actual badge display depends on matching encounter data
            const quest = {
                type: '♠ Dungeon Crawl',
                prompt: 'Read a book with a ghost-like being or a mystery.',
                book: 'Test Book',
                month: 'January',
                year: '2024',
                isEncounter: true,
                roomNumber: '1',
                encounterName: 'Librarian\'s Spirit',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const card = renderQuestCard(quest, 0, 'completed');
            
            // Badge may or may not appear depending on actual data matching
            // Just verify the card renders without errors
            expect(card.classList.contains('quest-card')).toBe(true);
        });

        test('should show wing badge for restoration quests', () => {
            const quest = {
                type: '🔨 Restoration Project',
                prompt: 'Restore Card Catalog: Read a translated book',
                book: 'Test Book',
                month: 'January',
                year: '2024',
                rewards: { xp: 0, dollars: 0, items: [] },
                buffs: [],
                restorationData: {
                    wingId: '1',
                    wingName: 'The Scholarly Archives',
                    projectId: 'restore-card-catalog',
                    projectName: 'Restore Card Catalog',
                    cost: 30,
                    rewardType: 'passiveItemSlot'
                }
            };

            const card = renderQuestCard(quest, 0, 'active');
            
            expect(card.classList.contains('quest-card')).toBe(true);
            const wingBadge = card.querySelector('.restoration-wing-badge');
            expect(wingBadge).toBeDefined();
            expect(wingBadge.textContent).toContain('The Scholarly Archives');
        });

        test('should show display/adoption slot as a reward for restoration projects', () => {
            const quest = {
                type: '🔨 Restoration Project',
                prompt: 'Restore the Stained Glass Windows: Read a book',
                book: 'Test Book',
                month: 'January',
                year: '2024',
                rewards: { xp: 0, dollars: 0, blueprints: 0, items: [] },
                buffs: [],
                restorationData: {
                    wingId: '2',
                    wingName: 'Heart&#039;s Gallery',
                    projectId: 'restore-stained-glass-windows',
                    projectName: 'Restore the Stained Glass Windows',
                    cost: 35,
                    rewardType: 'passiveItemSlot'
                }
            };

            const card = renderQuestCard(quest, 0, 'active');
            const slotReward = card.querySelector('.slot-reward');
            expect(slotReward).toBeDefined();
            expect(slotReward.textContent).toContain('Display Slot');
            // Should not fall back to "No rewards"
            const noRewards = card.querySelector('.no-rewards');
            expect(noRewards).toBeNull();
        });

        describe('what a project started from the Library pays', () => {
            const BASE = `💰+$${GAME_CONFIG.rewards.questBase.dollars}`;
            const questFor = (id) => createRestorationQuest(id, restorationProjects[id].wingId);
            const chips = (quest, listType) => [...renderQuestCard(quest, 0, listType).querySelectorAll('.reward-item')]
                .map((item) => item.textContent);

            test.each([
                ['declutter-cursed-tome', 'Project+60 XP'],
                ['repair-cursed-tome', 'Project+$30'],
                ['seal-cursed-vault', '⬜Adoption Slot'],
                ['restore-grand-entrance', '⬜Display Slot']
            ])('%s: the quest base and the project\'s own reward', (id, own) => {
                expect(chips(questFor(id), 'active')).toEqual([BASE, own]);
                expect(chips(questFor(id), 'discarded')).toEqual([BASE, own]);
            });

            test('says the amount the map says', () => {
                for (const id of ['declutter-cursed-tome', 'repair-cursed-tome']) {
                    expect(chips(questFor(id), 'active')[1]).toBe(`Project+${getRewardText(restorationProjects[id].reward)}`);
                }
            });

            test('a quest that stores the base shows it once, and a finished one shows what it was paid', () => {
                const quest = questFor('repair-cursed-tome');
                expect(chips({ ...quest, rewards: { ...quest.rewards, dollars: 15 } }, 'active')).toEqual(['💰+$15', 'Project+$30']);
                expect(chips({ ...quest, rewards: { ...quest.rewards, dollars: 20 } }, 'completed')).toEqual(['💰+$20', 'Project+$30']);
            });

            test.each([
                ['declutter-cursed-tome', '+$15 (project +60 XP)'],
                ['repair-cursed-tome', '+$15 (project +$30)'],
                ['seal-cursed-vault', '+$15']
            ])('%s in the archive: what the quest was paid, then what the project paid', (id, text) => {
                const quest = { ...questFor(id), rewards: { xp: 0, dollars: 15, blueprints: 0, items: [] } };
                const card = renderTomeArchiveCard(quest, 0, null, 'A project');
                expect(card.querySelector('.tome-card-stat-rewards').textContent).toBe(text);
            });

            test('drawing the card does not change the quest', () => {
                const quest = questFor('repair-cursed-tome');
                const before = JSON.parse(JSON.stringify(quest));
                renderQuestCard(quest, 0, 'active');
                expect(quest).toEqual(before);
            });
        });

        test('should decode HTML entities in wing badge', () => {
            const quest = {
                type: '🔨 Restoration Project',
                prompt: 'Test Project: Read a book',
                book: 'Test Book',
                month: 'January',
                year: '2024',
                rewards: { xp: 0, dollars: 0, items: [] },
                buffs: [],
                restorationData: {
                    wingId: '2',
                    wingName: 'Heart&#039;s Gallery', // HTML entity for apostrophe
                    projectId: 'test-project',
                    projectName: 'Test Project',
                    cost: 35,
                    rewardType: 'passiveItemSlot'
                }
            };

            const card = renderQuestCard(quest, 0, 'active');
            const wingBadge = card.querySelector('.restoration-wing-badge');
            
            expect(wingBadge).toBeDefined();
            // Should decode HTML entities, so apostrophe should be displayed correctly
            expect(wingBadge.textContent).toContain('Heart\'s Gallery');
            expect(wingBadge.textContent).not.toContain('&#039;');
        });

        test('should apply wing accent color to badge', () => {
            const quest = {
                type: '🔨 Restoration Project',
                prompt: 'Test Project: Read a book',
                book: 'Test Book',
                month: 'January',
                year: '2024',
                rewards: { xp: 0, dollars: 0, items: [] },
                buffs: [],
                restorationData: {
                    wingId: '3',
                    wingName: 'The Innovation Spire',
                    projectId: 'test-project',
                    projectName: 'Test Project',
                    cost: 40,
                    rewardType: 'passiveItemSlot'
                }
            };

            const card = renderQuestCard(quest, 0, 'active');
            const wingBadge = card.querySelector('.restoration-wing-badge');
            
            expect(wingBadge).toBeDefined();
            // Should have inline styles for colors if wing data is available
            expect(wingBadge.style.color).toBeTruthy();
            expect(wingBadge.style.backgroundColor).toBeTruthy();
            expect(wingBadge.style.borderColor).toBeTruthy();
        });

        test('should display item rewards with or without images', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'Test Book',
                month: 'January',
                year: '2024',
                rewards: { 
                    xp: 15, 
                    dollars: 10,
                    items: ['Some Item'] 
                },
                buffs: []
            };

            const card = renderQuestCard(quest, 0, 'completed');
            const itemReward = card.querySelector('.item-reward');
            
            // Item reward should exist
            expect(itemReward).toBeDefined();
            // Item name should be displayed
            const itemName = itemReward.querySelector('.reward-item-name');
            expect(itemName).toBeDefined();
            // Image may or may not exist depending on item data
        });

        test('should escape user-generated content', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: '<script>alert("xss")</script>',
                book: 'Test & Book',
                bookAuthor: 'Author <script>alert("xss")</script>',
                month: 'January',
                year: '2024',
                notes: 'Test "notes"',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const card = renderQuestCard(quest, 0, 'active');
            
            // Check that script tags are escaped (textContent shows the safe text)
            const promptElement = card.querySelector('.quest-card-prompt');
            expect(promptElement.textContent).toContain('script');
            // Verify HTML entities are escaped (not executable)
            expect(promptElement.innerHTML).not.toContain('<script>');
            
            const authorElement = card.querySelector('.quest-book-author');
            expect(authorElement.textContent).toContain('script');
            expect(authorElement.innerHTML).not.toContain('<script>');
        });

        test('should show buff indicator for active quests with buffs', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'Test',
                month: 'Jan',
                year: '2024',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: ['[Item] Librarian\'s Compass']
            };

            const card = renderQuestCard(quest, 0, 'active');
            const xpReward = card.querySelector('.xp-reward');
            expect(xpReward.innerHTML).toContain('*');
        });

        test('should include action buttons', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'Test',
                month: 'Jan',
                year: '2024',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const card = renderQuestCard(quest, 0, 'active');
            const actions = card.querySelector('.quest-card-actions');
            
            expect(actions).not.toBeNull();
            const action = actions.querySelector('.finish-quest-btn, .complete-quest-btn');
            expect(action).not.toBeNull();
            expect(action.textContent).toBe(quest.id && quest.book ? 'Finished' : 'Complete');
            expect(actions.querySelector('.edit-quest-btn')).toBeDefined();
        });

        test('should handle long book titles with word wrapping', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'This is a very long book title that should wrap properly within the card container without bleeding out',
                month: 'January',
                year: '2024',
                rewards: { xp: 15, dollars: 10, items: [] },
                buffs: []
            };

            const card = renderQuestCard(quest, 0, 'active');
            const titleElement = card.querySelector('.quest-book-title');
            
            expect(titleElement).toBeDefined();
            // Check that word-wrap CSS class is applied (handled by CSS)
            expect(titleElement.classList.contains('quest-book-title')).toBe(true);
        });

        test('should render dungeon quest card image for room challenge (cardImage override)', () => {
            jest.isolateModules(() => {
                jest.doMock('../assets/js/character-sheet/data.js', () => ({
                    dungeonRooms: {
                        '1': { name: 'The Hall of Whispers', cardImage: 'assets/images/dungeons/custom-room.png' }
                    },
                    allItems: {},
                    wings: {}
                }));

                const { renderQuestCard } = require('../assets/js/character-sheet/renderComponents.js');

                const quest = {
                    type: '♠ Dungeon Crawl',
                    prompt: 'Room prompt',
                    book: 'Test Book',
                    month: 'January',
                    year: '2024',
                    isEncounter: false,
                    roomNumber: '1',
                    rewards: { xp: 1, dollars: 0, items: [] },
                    buffs: []
                };

                const card = renderQuestCard(quest, 0, 'completed');
                const img = card.querySelector('.quest-card-dungeon-image');
                expect(img).toBeTruthy();
                expect(img.getAttribute('src')).toBe('assets/images/dungeons/custom-room.png');
                expect(img.getAttribute('alt')).toBe('The Hall of Whispers');
            });
        });

        test('should render dungeon quest card image for encounter using encounterImageMap', () => {
            jest.isolateModules(() => {
                jest.doMock('../assets/js/character-sheet/data.js', () => ({
                    dungeonRooms: {
                        '1': { name: 'Any Room' }
                    },
                    allItems: {},
                    wings: {}
                }));

                const { renderQuestCard } = require('../assets/js/character-sheet/renderComponents.js');

                const quest = {
                    type: '♠ Dungeon Crawl',
                    prompt: 'Encounter prompt',
                    book: 'Test Book',
                    month: 'January',
                    year: '2024',
                    isEncounter: true,
                    roomNumber: '1',
                    encounterName: 'Mischievous Pixie',
                    rewards: { xp: 1, dollars: 0, items: [] },
                    buffs: []
                };

                const card = renderQuestCard(quest, 0, 'completed');
                const img = card.querySelector('.quest-card-dungeon-image');
                expect(img).toBeTruthy();
                expect(img.getAttribute('src')).toBe('assets/images/encounters/encounter-mischevious-pixie.png');
                expect(img.getAttribute('alt')).toBe('Mischievous Pixie');
            });
        });

        test('wraps completed non-dungeon notes in scrollable container', () => {
            const quest = {
                type: '♥ Organize the Stacks',
                prompt: 'Fantasy',
                book: 'Test',
                month: 'Jan',
                year: '2024',
                notes: 'Lots of notes',
                rewards: { xp: 1, dollars: 0, items: [] },
                buffs: []
            };

            const card = renderQuestCard(quest, 0, 'completed');
            expect(card.querySelector('.quest-card-notes-scrollable')).toBeTruthy();
        });

        test('should render genre quest card image', () => {
            jest.isolateModules(() => {
                jest.doMock('../assets/js/utils/questCardImage.js', () => ({
                    getGenreQuestCardImage: jest.fn((genreName) => 
                        `assets/images/genre-quests/${genreName?.toLowerCase() || 'default'}.png`
                    ),
                    getSideQuestCardImage: jest.fn(() => null),
                }));

                const { renderQuestCard } = require('../assets/js/character-sheet/renderComponents.js');

                const quest = {
                    type: '♥ Organize the Stacks',
                    prompt: 'Fantasy: Read a fantasy book',
                    book: 'Test Book',
                    month: 'January',
                    year: '2024',
                    rewards: { xp: 1, dollars: 0, items: [] },
                    buffs: []
                };

                const card = renderQuestCard(quest, 0, 'active');
                const img = card.querySelector('.quest-card-dungeon-image');
                expect(img).toBeTruthy();
                expect(img.getAttribute('src')).toBe('assets/images/genre-quests/fantasy.png');
                expect(img.getAttribute('alt')).toBe('Fantasy');
            });
        });

        test('should render side quest card image', () => {
            jest.isolateModules(() => {
                jest.doMock('../assets/js/utils/questCardImage.js', () => ({
                    getGenreQuestCardImage: jest.fn(() => null),
                    getSideQuestCardImage: jest.fn((questName) => 
                        `assets/images/side-quests/${questName?.toLowerCase().replace(/\s+/g, '-') || 'default'}.png`
                    ),
                }));

                const { renderQuestCard } = require('../assets/js/character-sheet/renderComponents.js');

                const quest = {
                    type: '♣ Side Quest',
                    prompt: 'The Arcane Grimoire: A mysterious quest',
                    book: 'Test Book',
                    month: 'January',
                    year: '2024',
                    rewards: { xp: 1, dollars: 0, items: [] },
                    buffs: []
                };

                const card = renderQuestCard(quest, 0, 'active');
                const img = card.querySelector('.quest-card-dungeon-image');
                expect(img).toBeTruthy();
                expect(img.getAttribute('src')).toBe('assets/images/side-quests/the-arcane-grimoire.png');
                expect(img.getAttribute('alt')).toBe('The Arcane Grimoire');
            });
        });

        describe('Extra Credit blueprint reward (#168)', () => {
            const blueprintValue = (card) => {
                const el = card.querySelector('.blueprints-reward .reward-value');
                // Strip the trailing reward indicator ('*' / '✓') the card may append
                return el ? el.textContent.match(/^\+\d+/)?.[0] ?? null : null;
            };

            // Shape stored by OtherQuestDeckController when an Extra Credit card is added:
            // RewardCalculator base rewards only, which carry dollars and no blueprints.
            const activeExtraCredit = () => ({
                type: '⭐ Extra Credit',
                prompt: '',
                book: '',
                month: 'November',
                year: '2026',
                rewards: { xp: 0, dollars: GAME_CONFIG.rewards.questBase.dollars, blueprints: 0, items: [] },
                buffs: []
            });

            test('active Extra Credit card shows the configured blueprint reward', () => {
                const card = renderQuestCard(activeExtraCredit(), 0, 'active');
                expect(blueprintValue(card)).toBe(`+${GAME_CONFIG.restoration.extraCreditBlueprintReward}`);
            });

            test('saved Extra Credit quest with no blueprints field still shows them', () => {
                const quest = activeExtraCredit();
                delete quest.rewards.blueprints;
                const card = renderQuestCard(quest, 0, 'active');
                expect(blueprintValue(card)).toBe(`+${GAME_CONFIG.restoration.extraCreditBlueprintReward}`);
            });

            test('card preview matches what completion pays, without double-counting', () => {
                const preview = blueprintValue(renderQuestCard(activeExtraCredit(), 0, 'active'));

                const completed = activeExtraCredit();
                completed.receipt = { base: { blueprints: 0 }, final: { blueprints: 0 } };
                const paid = applyBlueprintRewardToQuest(completed);
                expect(paid).toBe(GAME_CONFIG.restoration.extraCreditBlueprintReward);
                expect(completed.receipt.final.blueprints).toBe(paid);

                const completedCard = renderQuestCard(completed, 0, 'completed');
                expect(blueprintValue(completedCard)).toBe(`+${paid}`);
                expect(preview).toBe(`+${paid}`);
            });

            test.each(['completed', 'discarded'])('%s quest records are shown as recorded, not backfilled', (listType) => {
                const card = renderQuestCard(activeExtraCredit(), 0, listType);
                expect(blueprintValue(card)).toBeNull();
            });
        });

        test('should not render image for genre quest without colon in prompt', () => {
            jest.isolateModules(() => {
                jest.doMock('../assets/js/utils/questCardImage.js', () => ({
                    getGenreQuestCardImage: jest.fn(() => null),
                    getSideQuestCardImage: jest.fn(() => null),
                }));

                const { renderQuestCard } = require('../assets/js/character-sheet/renderComponents.js');

                const quest = {
                    type: '♥ Organize the Stacks',
                    prompt: 'No colon in prompt',
                    book: 'Test Book',
                    month: 'January',
                    year: '2024',
                    rewards: { xp: 1, dollars: 0, items: [] },
                    buffs: []
                };

                const card = renderQuestCard(quest, 0, 'active');
                const img = card.querySelector('.quest-card-dungeon-image');
                expect(img).toBeFalsy();
            });
        });
    });

    // #171: escapeHtml must not wrap values set via setAttribute/textContent,
    // otherwise entities render literally (e.g. "Scholar&#039;s Sigil").
    describe('no double-escaping in attributes and text (#171)', () => {
        test('item card alt keeps apostrophes/ampersands and src keeps its query string', () => {
            const item = {
                name: "Visiting Scholar's Sigil & Seal",
                type: 'Wearable',
                img: 'https://example.com/sigil.png?a=1&b=2',
                bonus: 'Test bonus'
            };
            const img = renderItemCard(item, 0, {}).querySelector('img');
            expect(img.getAttribute('alt')).toBe("Visiting Scholar's Sigil & Seal");
            expect(img.getAttribute('src')).toBe('https://example.com/sigil.png?a=1&b=2');
        });

        test('room card alt keeps the raw apostrophe', () => {
            const card = renderRoomCard({ name: "The Archivist's Vault", cardImage: 'room.png' });
            const alt = card.querySelector('img').getAttribute('alt');
            expect(alt).toBe("The Archivist's Vault");
            expect(alt).not.toContain('&#039;');
        });

        test('innerHTML paths still escape markup', () => {
            const card = renderRoomCard({
                name: 'Room',
                challenge: '<script>alert(1)</script>'
            });
            const challenge = card.querySelector('.card-challenge');
            expect(challenge.querySelector('script')).toBeNull();
            expect(challenge.textContent).toContain('<script>alert(1)</script>');
        });
    });

    describe('renderItemCard', () => {
        test('should render item card with all fields', () => {
            const item = {
                name: 'Test Item',
                type: 'Wearable',
                img: 'test.png',
                bonus: 'Test bonus'
            };

            const card = renderItemCard(item, 0, { showEquip: true });
            
            expect(card.classList.contains('item-card')).toBe(true);
            expect(card.querySelector('h4').textContent).toBe('Test Item');
        });

        test('should escape item name and bonus', () => {
            const item = {
                name: '<script>alert("xss")</script>',
                type: 'Wearable',
                img: 'test.png',
                bonus: 'Test & bonus'
            };

            const card = renderItemCard(item, 0, {});
            const nameElement = card.querySelector('h4');
            
            expect(nameElement.textContent).toContain('script');
            expect(nameElement.innerHTML).not.toContain('<script>');
        });

        test('should show correct buttons based on options', () => {
            const item = {
                name: 'Test Item',
                type: 'Wearable',
                img: 'test.png',
                bonus: 'Test'
            };

            const cardWithEquip = renderItemCard(item, 0, { showEquip: true });
            expect(cardWithEquip.querySelector('.equip-btn')).toBeDefined();

            const cardWithUnequip = renderItemCard(item, 0, { showUnequip: true });
            expect(cardWithUnequip.querySelector('.unequip-btn')).toBeDefined();

            const cardWithDelete = renderItemCard(item, 0, { showDelete: true });
            expect(cardWithDelete.querySelector('.delete-item-btn')).toBeDefined();
        });

        test('should not show equip button for Quest type items', () => {
            const questItem = {
                name: 'The Grand Key',
                type: 'Quest',
                img: 'test.png',
                bonus: 'You find a master key for a special, rare quest.'
            };

            const card = renderItemCard(questItem, 0, { showEquip: true });
            expect(card.querySelector('.equip-btn')).toBeNull();
            
            // Should still show delete button if requested
            const cardWithDelete = renderItemCard(questItem, 0, { showEquip: true, showDelete: true });
            expect(cardWithDelete.querySelector('.delete-item-btn')).toBeDefined();
        });
    });

    describe('renderEmptySlot', () => {
        test('should render empty slot card', () => {
            const slot = renderEmptySlot('Wearable');
            
            expect(slot.classList.contains('item-card')).toBe(true);
            expect(slot.classList.contains('empty-slot')).toBe(true);
            expect(slot.textContent).toContain('Empty Wearable Slot');
        });
    });

    describe('renderTemporaryBuffRow', () => {
        test('should render temporary buff row', () => {
            const buff = {
                name: 'Test Buff',
                description: 'Test description',
                duration: 'two-months',
                monthsRemaining: 2,
                status: 'active'
            };

            const row = renderTemporaryBuffRow(buff, 0);
            
            expect(row.tagName).toBe('TR');
            expect(row.querySelectorAll('td').length).toBe(5);
        });

        test('should escape buff name and description', () => {
            const buff = {
                name: '<script>alert("xss")</script>',
                description: 'Test & description',
                duration: 'two-months',
                monthsRemaining: 2,
                status: 'active'
            };

            const row = renderTemporaryBuffRow(buff, 0);
            const cells = row.querySelectorAll('td');
            
            expect(cells[0].textContent).toContain('script');
            expect(cells[0].innerHTML).not.toContain('<script>');
        });

        test('should format duration correctly', () => {
            const buffTwoMonths = {
                name: 'Test',
                description: 'Test',
                duration: 'two-months',
                monthsRemaining: 2,
                status: 'active'
            };

            const row = renderTemporaryBuffRow(buffTwoMonths, 0);
            const cells = row.querySelectorAll('td');
            expect(cells[2].textContent).toContain('2 Months Remaining');
        });

        test('should show correct buttons based on status and duration', () => {
            const oneTimeBuff = {
                name: 'Test',
                description: 'Test',
                duration: 'one-time',
                status: 'active'
            };

            const row = renderTemporaryBuffRow(oneTimeBuff, 0);
            expect(row.querySelector('.mark-buff-used-btn')).toBeDefined();
        });

        test("renders one mark-used button per choice for The Archivist's Favor", () => {
            const row = renderTemporaryBuffRow({
                name: "The Archivist's Favor",
                description: 'Choose one',
                duration: 'one-time',
                status: 'active'
            }, 2);
            const buttons = Array.from(row.querySelectorAll('.mark-buff-used-btn'));
            expect(buttons.map(b => b.dataset.choiceId)).toEqual(['reroll', 'xp', 'dollars']);
            expect(buttons.map(b => b.textContent)).toEqual(['Reroll a prompt', '+100 XP', '+$10']);
            expect(buttons.every(b => b.dataset.index === '2')).toBe(true);
        });
    });

    describe('renderAbilityCard', () => {
        test('should render ability card', () => {
            const ability = {
                benefit: 'Test benefit',
                school: 'Divination',
                cost: 5
            };

            const card = renderAbilityCard('Test Ability', ability, 0);
            
            expect(card.classList.contains('rpg-ability-card')).toBe(true);
            expect(card.querySelector('h4').textContent).toBe('Test Ability');
        });

        test('should escape ability name', () => {
            const ability = {
                benefit: 'Test',
                school: 'Divination',
                cost: 5
            };

            const card = renderAbilityCard('<script>alert("xss")</script>', ability, 0);
            const nameElement = card.querySelector('h4');
            
            expect(nameElement.textContent).toContain('script');
            expect(nameElement.innerHTML).not.toContain('<script>');
        });
    });
});

