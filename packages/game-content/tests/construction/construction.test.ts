import {
  BASIC_RESOURCES,
  createCharacter,
  createCharacterCatalog,
  createConstructionCatalog,
  createGameSession,
  createHexBoard,
  createItemCatalog,
  createParty,
  distributeCharacters,
  previewConstruction,
  PROVISIONAL_EQUIPMENT_SLOTS,
  PROVISIONAL_EXPLORATION_TURN_CONFIG,
  PROVISIONAL_INVENTORY_CAPACITY,
  type SessionRules,
} from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { CHARACTER_DEFINITIONS, CONSTRUCTION_DEFINITIONS, CRAFTED_ITEMS } from '../../src/index.js';

const session: SessionRules = {
  characters: createCharacterCatalog(CHARACTER_DEFINITIONS),
  items: createItemCatalog([...BASIC_RESOURCES, ...CRAFTED_ITEMS], PROVISIONAL_EQUIPMENT_SLOTS),
  carryingCapacity: PROVISIONAL_INVENTORY_CAPACITY,
  turn: PROVISIONAL_EXPLORATION_TURN_CONFIG,
  sightRadius: 1,
  actionCosts: { collect: 0, exchange: 0, storage: 0, equipment: 0 },
};
const catalog = createConstructionCatalog({ ...CONSTRUCTION_DEFINITIONS, sites: [] }, session);

it('defines the reference buildings', () => {
  expect([...catalog.buildings.keys()]).toEqual([
    'forge',
    'clinic',
    'harbor',
    'defensive-wall',
    'temple-of-zeus',
    'temple-of-ares',
    'field-bridge',
    'field-camp',
  ]);
});

it('is plain data', () => {
  expect(JSON.parse(JSON.stringify(CONSTRUCTION_DEFINITIONS))).toEqual(CONSTRUCTION_DEFINITIONS);
});

it('marks everything as provisional', () => {
  for (const { metadata } of [...catalog.recipes.values(), ...catalog.buildings.values()]) {
    expect(metadata?.balance).toBe('provisional');
  }
});

it('has a building that provides each facility that something needs', () => {
  const levels = [...catalog.buildings.values()].flatMap((building) => building.levels);
  const provided = new Set(levels.flatMap(({ capabilities }) => capabilities));
  for (const { facilities } of [...catalog.recipes.values(), ...levels]) {
    for (const facility of facilities) expect(provided).toContain(facility);
  }
});

it('gives the sword the costs of the example in the GDD', () => {
  const professions = ['engineer', 'soldier', 'physician', 'priest'];
  const party = createParty(
    session.characters,
    professions.map((id) =>
      createCharacter(session.characters, { id, name: id, professionId: id }),
    ),
  );
  const origin = { q: 0, r: 0 };
  const game = createGameSession(
    {
      scenarioId: 'test',
      seed: 'test',
      party,
      ownership: distributeCharacters(professions, ['ana']),
      board: createHexBoard([
        {
          coordinate: origin,
          terrainId: 'grass',
          elevation: 0,
          traversable: true,
          movementCost: 1,
        },
      ]),
      positions: Object.fromEntries(professions.map((id) => [id, origin])),
      settlement: origin,
    },
    session,
  );
  const sword = catalog.recipes.get('bronze-sword');
  if (!sword) throw new Error('No sword');
  const costs = professions.map((id) =>
    previewConstruction(
      game,
      id,
      sword,
      { session, catalog, fieldReach: 1, costRounding: 'up', cancelReturnPercent: 0 },
      {
        facilities: [],
        costMultipliers: [],
        storageSpendingApproved: false,
        approvedDemolitionId: null,
      },
    ).cost.materials.map(({ quantity }) => quantity),
  );
  expect(costs).toEqual([
    [3, 2],
    [4, 3],
    [5, 3],
    [5, 3],
  ]);
});
