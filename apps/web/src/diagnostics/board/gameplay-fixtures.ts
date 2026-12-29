import { CHARACTER_DEFINITIONS } from '@mortal-odyssey/game-content';
import {
  createCharacterCatalog,
  createDiagnosticCapacity,
  createDiagnosticCatalog,
  createItemCatalog,
  PROVISIONAL_D20_OUTCOME_POLICY,
  PROVISIONAL_EXPLORATION_TURN_CONFIG,
  type CheckOutcome,
  type HexCoordinate,
  type ItemCache,
  type ItemCost,
  type ItemDefinition,
  type ItemEntry,
  type SessionRules,
  type SkillId,
} from '@mortal-odyssey/game-core';

import { CROSSING, type BoardFixture } from './fixtures.ts';
import type { CharacterId } from './party.ts';

/*
 * DIAGNOSTIC CONTENT AND SETTINGS of the sandbox. Nothing here is content of the game, and every
 * number is invented to exercise the systems. Where the Game Design Document leaves a decision open,
 * the setting here is only one that makes the sandbox work: see
 * docs/GAMEPLAY_SANDBOX_INTEGRATION.md#diagnostic-settings.
 */

/** Gives a bonus to a skill that has a place to use it. */
const TOOLKIT: ItemDefinition = {
  id: 'diagnostic-toolkit',
  category: 'tool',
  name: 'Diagnostic toolkit',
  description: 'A tool that helps with engineering.',
  stackLimit: null,
  equipmentSlots: ['secondary'],
  modifiers: [{ kind: 'skill', id: 'engineering', amount: 2 }],
};

const diagnosticItems = createDiagnosticCatalog();
const ITEMS = createItemCatalog(
  [...diagnosticItems.items.values(), TOOLKIT],
  diagnosticItems.equipmentSlots,
);

export const CHARACTERS = createCharacterCatalog(CHARACTER_DEFINITIONS);

export const itemName = (itemId: string): string => ITEMS.items.get(itemId)?.name ?? itemId;

/** Everything except sight, which the sandbox can change. */
export const DIAGNOSTIC_RULES: Omit<SessionRules, 'sightRadius'> = {
  characters: CHARACTERS,
  items: ITEMS,
  carryingCapacity: createDiagnosticCapacity(),
  turn: PROVISIONAL_EXPLORATION_TURN_CONFIG,
  // DIAGNOSTIC: the design does not say what these cost.
  actionCosts: { collect: 0, exchange: 0, storage: 0, equipment: 0 },
};
/** DIAGNOSTIC: action points for one attempt at an interaction. */
const INTERACTION_COST = 1;
export const DEFAULT_SIGHT_RADIUS = 2;
export const DEFAULT_GAME_SEED = 'gameplay sandbox';
export const DEFAULT_PROFESSIONS = ['engineer', 'physician', 'philosopher', 'soldier'] as const;

/** DIAGNOSTIC: what whoever has a place in the party begins with, whatever their profession. */
export const STARTING_ITEMS: Readonly<Record<CharacterId, readonly ItemEntry[]>> = {
  'character-1': [
    { kind: 'instance', itemId: TOOLKIT.id, instanceId: 'toolkit-1' },
    { kind: 'stack', itemId: 'wood', quantity: 6 },
  ],
  'character-2': [{ kind: 'stack', itemId: 'diagnostic-potion', quantity: 2 }],
  'character-3': [
    { kind: 'instance', itemId: 'diagnostic-ring', instanceId: 'ring-1' },
    { kind: 'instance', itemId: 'diagnostic-letter', instanceId: 'letter-1' },
  ],
  'character-4': [
    { kind: 'instance', itemId: 'diagnostic-sword', instanceId: 'sword-1' },
    { kind: 'instance', itemId: 'diagnostic-armor', instanceId: 'armor-1' },
  ],
};
export const STARTING_DRACHMAS = 10;
/** DIAGNOSTIC: the fourth character begins hurt, so that there is something to treat. */
export const STARTING_INJURY = { characterId: 'character-4', amount: -6 } as const;

/** What an outcome does. A fixed list, not a scripting language. */
export type Consequence =
  | { readonly type: 'reveal'; readonly coordinates: readonly HexCoordinate[] }
  /** @property rounds Of the world clock, or null for good. */
  | {
      readonly type: 'open';
      readonly coordinates: readonly HexCoordinate[];
      readonly rounds: number | null;
    }
  /** Damage leaves at least one point: what happens at 0 belongs to another system. */
  | {
      readonly type: 'health';
      readonly amount: number;
      readonly of: 'actor' | 'everyone-here';
    }
  | { readonly type: 'reward'; readonly items: readonly ItemEntry[]; readonly drachmas: number };

export interface InteractionOutcome {
  readonly text: string;
  readonly consequences: readonly Consequence[];
  /** Whether it is over. Otherwise it can be tried again. */
  readonly completes: boolean;
}

/** A place where one check can be made. */
export interface Interaction {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly position: HexCoordinate;
  readonly skillId: SkillId;
  readonly difficulty: number;
  readonly actionPoints: number;
  /** Paid by whoever tries, for every attempt. */
  readonly cost?: ItemCost;
  readonly outcomes: Readonly<Record<CheckOutcome, InteractionOutcome>>;
}

export const INTERACTION_POLICY = PROVISIONAL_D20_OUTCOME_POLICY;

const nothing = (text: string): InteractionOutcome => ({
  text,
  consequences: [],
  completes: false,
});
const completes = (text: string, ...consequences: Consequence[]): InteractionOutcome => ({
  text,
  consequences,
  completes: true,
});
const goesOn = (text: string, ...consequences: Consequence[]): InteractionOutcome => ({
  text,
  consequences,
  completes: false,
});

/** Around the cache on the east bank. */
const REVEALED = [
  { q: 3, r: -1 },
  { q: 3, r: 0 },
  { q: 2, r: 0 },
  { q: 4, r: -1 },
  { q: 2, r: 1 },
];

const INTERACTIONS: readonly Interaction[] = [
  {
    id: 'inscriptions',
    name: 'Ancient inscriptions',
    description: 'Weathered letters on a stone. Reading them can reveal a place.',
    position: { q: 0, r: -2 },
    skillId: 'research',
    difficulty: 12,
    actionPoints: INTERACTION_COST,
    outcomes: {
      'critical-failure': nothing('The letters make no sense at all.'),
      failure: nothing('The meaning stays hidden.'),
      'partial-success': goesOn('One line mentions a place across the river.', {
        type: 'reveal',
        coordinates: REVEALED.slice(0, 1),
      }),
      success: completes('They describe a store across the river.', {
        type: 'reveal',
        coordinates: REVEALED,
      }),
      'critical-success': completes(
        'They describe a store, and coins lie behind the stone.',
        {
          type: 'reveal',
          coordinates: REVEALED,
        },
        { type: 'reward', items: [], drachmas: 5 },
      ),
    },
  },
  {
    id: 'bridge',
    name: 'Damaged bridge',
    description: 'Repairing it opens the way across the river. Every attempt uses wood.',
    position: { q: 0, r: 1 },
    skillId: 'engineering',
    difficulty: 14,
    actionPoints: INTERACTION_COST,
    cost: { items: [{ kind: 'stack', itemId: 'wood', quantity: 3 }] },
    outcomes: {
      'critical-failure': goesOn('A beam falls on you.', {
        type: 'health',
        amount: -3,
        of: 'actor',
      }),
      failure: nothing('The repair does not hold.'),
      'partial-success': goesOn('It will hold for two rounds.', {
        type: 'open',
        coordinates: [CROSSING],
        rounds: 2,
      }),
      success: completes('The bridge is safe.', {
        type: 'open',
        coordinates: [CROSSING],
        rounds: null,
      }),
      'critical-success': completes(
        'The bridge is safe, and some wood is left.',
        {
          type: 'open',
          coordinates: [CROSSING],
          rounds: null,
        },
        {
          type: 'reward',
          items: [{ kind: 'stack', itemId: 'wood', quantity: 2 }],
          drachmas: 0,
        },
      ),
    },
  },
  {
    id: 'injury',
    name: 'Healing spring',
    description: 'A place to treat a minor injury of everyone who stands here.',
    position: { q: -2, r: 1 },
    skillId: 'medicine',
    difficulty: 11,
    actionPoints: INTERACTION_COST,
    outcomes: {
      'critical-failure': goesOn('The treatment hurts.', {
        type: 'health',
        amount: -1,
        of: 'actor',
      }),
      failure: nothing('It does not help.'),
      'partial-success': goesOn('It helps a little.', {
        type: 'health',
        amount: 2,
        of: 'everyone-here',
      }),
      success: completes('The wounds close.', {
        type: 'health',
        amount: 6,
        of: 'everyone-here',
      }),
      'critical-success': completes('The wounds close completely.', {
        type: 'health',
        amount: 99,
        of: 'everyone-here',
      }),
    },
  },
  {
    id: 'traveler',
    name: 'Traveler',
    description: 'Can be persuaded to share supplies, once.',
    position: { q: -2, r: -2 },
    skillId: 'persuasion',
    difficulty: 13,
    actionPoints: INTERACTION_COST,
    outcomes: {
      'critical-failure': completes('The traveler leaves, offended.'),
      failure: nothing('The traveler is not convinced.'),
      'partial-success': completes('The traveler shares a little.', {
        type: 'reward',
        items: [{ kind: 'stack', itemId: 'herbs', quantity: 3 }],
        drachmas: 0,
      }),
      success: completes('The traveler shares supplies.', {
        type: 'reward',
        items: [{ kind: 'stack', itemId: 'herbs', quantity: 12 }],
        drachmas: 8,
      }),
      'critical-success': completes('The traveler shares everything.', {
        type: 'reward',
        items: [
          { kind: 'stack', itemId: 'herbs', quantity: 12 },
          { kind: 'stack', itemId: 'diagnostic-potion', quantity: 2 },
        ],
        drachmas: 15,
      }),
    },
  },
];

export interface Gameplay {
  readonly settlement: HexCoordinate;
  readonly caches: readonly ItemCache[];
  readonly interactions: readonly Interaction[];
}

const INTEGRATION: Gameplay = {
  settlement: { q: -1, r: 0 },
  caches: [
    {
      id: 'wood-pile',
      position: { q: -1, r: -1 },
      // More than one character can carry.
      items: [{ kind: 'stack', itemId: 'wood', quantity: 25 }],
    },
    {
      id: 'garden',
      position: { q: -1, r: 2 },
      items: [
        { kind: 'stack', itemId: 'textiles', quantity: 8 },
        { kind: 'stack', itemId: 'herbs', quantity: 6 },
      ],
    },
    {
      id: 'quarry',
      position: { q: -2, r: -1 },
      items: [
        { kind: 'stack', itemId: 'stone', quantity: 20 },
        { kind: 'stack', itemId: 'metal', quantity: 12 },
      ],
    },
    {
      id: 'hidden-store',
      position: { q: 3, r: 0 },
      items: [
        { kind: 'instance', itemId: 'diagnostic-backpack', instanceId: 'backpack-1' },
        { kind: 'stack', itemId: 'metal', quantity: 5 },
      ],
    },
  ],
  interactions: INTERACTIONS,
};

/** The other boards test the renderer, so they only have a settlement and something to carry. */
export const gameplayOf = ({ id, start }: Pick<BoardFixture, 'id' | 'start'>): Gameplay =>
  id === 'integration'
    ? INTEGRATION
    : {
        settlement: start['character-1'],
        caches: [
          {
            id: 'wood-pile',
            position: start['character-2'],
            items: [{ kind: 'stack', itemId: 'wood', quantity: 25 }],
          },
        ],
        interactions: [],
      };
