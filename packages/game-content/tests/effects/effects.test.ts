import {
  applyEffectsRequest,
  BASIC_RESOURCES,
  createCharacter,
  createCharacterCatalog,
  createEffectProvider,
  createEffectsRules,
  createEffectsState,
  createGameSession,
  createHexBoard,
  createItemCatalog,
  createParty,
  characterStatistics,
  distributeCharacters,
  createEffectsModifierProvider,
  PROVISIONAL_EQUIPMENT_SLOTS,
  PROVISIONAL_EXPLORATION_TURN_CONFIG,
  PROVISIONAL_INVENTORY_CAPACITY,
  type SessionRules,
} from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { CHARACTER_DEFINITIONS, EFFECTS_DEFINITIONS } from '../../src/index.js';

const SESSION_RULES: SessionRules = {
  characters: createCharacterCatalog(CHARACTER_DEFINITIONS),
  items: createItemCatalog(BASIC_RESOURCES, PROVISIONAL_EQUIPMENT_SLOTS),
  carryingCapacity: PROVISIONAL_INVENTORY_CAPACITY,
  turn: PROVISIONAL_EXPLORATION_TURN_CONFIG,
  sightRadius: 1,
  actionCosts: { collect: 0, exchange: 0, storage: 0, equipment: 0 },
};
const rules = createEffectsRules(EFFECTS_DEFINITIONS, SESSION_RULES);
const effectIds = EFFECTS_DEFINITIONS.effects.map(({ id }) => id);

const professions = ['physician', 'soldier', 'priest', 'merchant'];
const origin = { q: 0, r: 0 };
const session = createGameSession(
  {
    scenarioId: 'content',
    seed: 'content',
    party: createParty(
      SESSION_RULES.characters,
      professions.map((professionId) =>
        createCharacter(SESSION_RULES.characters, {
          id: professionId,
          name: professionId,
          professionId,
        }),
      ),
    ),
    ownership: distributeCharacters(professions, ['ana']),
    board: createHexBoard([
      { coordinate: origin, terrainId: 'x', elevation: 0, traversable: true, movementCost: 1 },
    ]),
    positions: Object.fromEntries(professions.map((id) => [id, origin])),
    settlement: origin,
  },
  SESSION_RULES,
);

it('is plain data, and marks every definition as provisional', () => {
  expect(JSON.parse(JSON.stringify(EFFECTS_DEFINITIONS))).toEqual(EFFECTS_DEFINITIONS);
  const { effects, procedures } = EFFECTS_DEFINITIONS;
  expect(new Set([...effects, ...procedures].map(({ metadata }) => metadata.balance))).toEqual(
    new Set(['provisional']),
  );
});

it('covers the reference set', () => {
  expect(effectIds).toEqual(
    expect.arrayContaining([
      'burning',
      'poisoned',
      'wet',
      'flammable',
      'confused',
      'immobilized',
      'vulnerable',
      'protected',
      'blessed',
      'cursed',
      'injured',
    ]),
  );
});

it('lets every profession stabilize, with an advantage for physicians', () => {
  const stabilize = rules.procedures.get('stabilize');
  expect(stabilize?.professionIds).toBeNull();
  expect(stabilize?.check?.professionModifiers?.physician).toBeGreaterThan(0);
});

it('offers whoever is incapacitated a way back without a check', () => {
  const ways = EFFECTS_DEFINITIONS.procedures.filter(({ patients }) =>
    patients.includes('incapacitated'),
  );
  expect(ways.length).toBeGreaterThan(0);
  for (const { performer, results } of ways) {
    expect(performer).toBe('facility');
    expect(results.success?.condition).toBe('able');
  }
});

const forCharacters = EFFECTS_DEFINITIONS.effects.flatMap(({ id, subjects }) =>
  subjects.includes('character') ? [id] : [],
);

it.each(forCharacters)('applies "%s" to a character whose statistics can be resolved', (id) => {
  const durations = rules.effects.get(id)?.durations ?? [];
  const { state } = applyEffectsRequest(
    createEffectsState(),
    session,
    {
      type: 'apply-effect',
      effectId: 'effect-1',
      definitionId: id,
      subject: { kind: 'character', characterId: 'soldier' },
      cause: { system: 'encounters', id: 'test' },
      duration: durations.includes('world') ? { clock: 'world', rounds: 1 } : null,
    },
    rules,
  );
  const subject = { kind: 'character', characterId: 'soldier' } as const;
  expect(createEffectProvider(state, rules)(subject).definitionIds).toEqual([id]);
  const modifiersOf = createEffectsModifierProvider(state, rules);
  expect(() =>
    characterStatistics(session, 'soldier', { ...SESSION_RULES, modifiersOf }),
  ).not.toThrow();
});
