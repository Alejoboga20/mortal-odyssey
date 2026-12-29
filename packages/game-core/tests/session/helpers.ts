import {
  acquireItems,
  BASIC_RESOURCES,
  createCharacterInventory,
  createGameSession,
  createItemCatalog,
  distributeCharacters,
  executeSessionCommand,
  hexesInRadius,
  createHexBoard,
  PROVISIONAL_INVENTORY_CAPACITY,
  type CharacterInventory,
  type GameSession,
  type ItemDefinition,
  type ItemEntry,
  type SessionCommand,
  type SessionRefusal,
  type SessionRules,
  type SessionSuccess,
  type SessionTransition,
} from '../../src/index.js';
import { catalog, createTestParty, PARTY_IDS } from '../characters/helpers.js';

/*
 * TEST FIXTURES with invented numbers and items. Everyone is a smith: smithing 3, STR modifier +2,
 * two more inventory slots, 13 health.
 */

const ITEMS: readonly ItemDefinition[] = [
  ...BASIC_RESOURCES,
  {
    id: 'test-tongs',
    category: 'tool',
    name: 'Tongs',
    description: 'Two modifiers.',
    stackLimit: null,
    equipmentSlots: ['secondary'],
    modifiers: [
      { kind: 'skill', id: 'smithing', amount: 2 },
      { kind: 'movement', amount: 1 },
    ],
  },
  {
    id: 'test-belt',
    category: 'accessory',
    name: 'Belt',
    description: 'More strength, constitution and wood.',
    stackLimit: null,
    equipmentSlots: ['accessory'],
    modifiers: [
      { kind: 'attribute', id: 'STR', amount: 2 },
      { kind: 'attribute', id: 'CON', amount: 2 },
    ],
    capacityChanges: [{ kind: 'resource', itemId: 'wood', amount: 5 }],
  },
];

export const RULES: SessionRules = {
  characters: catalog,
  items: createItemCatalog(ITEMS, ['weapon', 'secondary', 'armor', 'accessory']),
  carryingCapacity: PROVISIONAL_INVENTORY_CAPACITY,
  turn: {
    movement: { id: 'test-movement', dice: { count: 1, sides: 4, modifier: 3 } },
    action: { id: 'test-action', points: 2 },
  },
  sightRadius: 1,
  actionCosts: { collect: 1, exchange: 0, storage: 0, equipment: 1 },
};

export const stack = (itemId: string, quantity: number) =>
  ({ kind: 'stack', itemId, quantity }) as const;
export const TONGS = { kind: 'instance', itemId: 'test-tongs', instanceId: 'tongs-1' } as const;
export const BELT = { kind: 'instance', itemId: 'test-belt', instanceId: 'belt-1' } as const;

const carrying = (characterId: string, items: readonly ItemEntry[]): CharacterInventory => ({
  ...acquireItems(
    createCharacterInventory(characterId),
    items,
    { catalog: RULES.items, capacity: RULES.carryingCapacity },
    'all-or-nothing',
  ).inventory,
  drachmas: 10,
});

/** Water that cannot be entered. */
export const RIVER = { q: 1, r: 0 };
export const PILE = { q: -1, r: 0 };

/**
 * Radius 4, every step costs 1. All stand at the settlement in the middle, except `d`, who is two
 * tiles to the west.
 */
export function createTestSession(players: readonly string[] = ['ana']): GameSession {
  return createGameSession(
    {
      scenarioId: 'test',
      seed: 'test seed',
      party: createTestParty(),
      ownership: distributeCharacters(PARTY_IDS, players),
      board: createHexBoard(
        hexesInRadius({ q: 0, r: 0 }, 4).map((coordinate) => {
          const isRiver = coordinate.q === RIVER.q;
          return {
            coordinate,
            terrainId: isRiver ? 'water' : 'grass',
            elevation: 0,
            traversable: !isRiver,
            movementCost: 1,
          };
        }),
      ),
      positions: {
        a: { q: 0, r: 0 },
        b: { q: 0, r: 0 },
        c: { q: 0, r: 0 },
        d: { q: -2, r: 0 },
      },
      settlement: { q: 0, r: 0 },
      inventories: { a: carrying('a', [TONGS, BELT, stack('wood', 4)]), b: carrying('b', []) },
      caches: [{ id: 'pile', position: PILE, items: [stack('wood', 30), stack('metal', 3)] }],
    },
    RULES,
  );
}

export const execute = (
  session: GameSession,
  command: SessionCommand,
  playerId = session.ownership.playerIds[0] ?? '',
  rules = RULES,
): SessionTransition =>
  executeSessionCommand(session, command, { playerId, expectedRevision: session.revision }, rules);

export function done(transition: SessionTransition): SessionSuccess {
  if (!transition.ok) throw new Error(`Refused: ${JSON.stringify(transition)}`);
  return transition;
}

export function refusal(transition: SessionTransition): SessionRefusal {
  if (transition.ok) throw new Error('Expected a refusal');
  return transition;
}

/** Each command by whoever controls its character. */
export function play(
  session: GameSession,
  commands: readonly SessionCommand[],
  rules = RULES,
): GameSession {
  return commands.reduce((current, command) => {
    const owner =
      'characterId' in command ? current.ownership.owners[command.characterId] : undefined;
    return done(execute(current, command, owner, rules)).session;
  }, session);
}

/** It is the turn of `a`, who has 4 to 7 movement points and 2 action points. */
export const startedSession = (players?: readonly string[], rules = RULES): GameSession =>
  play(
    createTestSession(players),
    [{ type: 'begin-round' }, { type: 'start-turn', characterId: 'a' }],
    rules,
  );
