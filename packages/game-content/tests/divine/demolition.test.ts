import {
  BASIC_RESOURCES,
  createCharacter,
  createCharacterCatalog,
  createDivineCatalog,
  createDivineState,
  createGameSession,
  createHexBoard,
  createItemCatalog,
  createParty,
  distributeCharacters,
  divineCostMultiplier,
  divineModifiers,
  enemyWrathRequests,
  hexesInRadius,
  parseIntegrationMessage,
  PROVISIONAL_EQUIPMENT_SLOTS,
  PROVISIONAL_INVENTORY_CAPACITY,
  reactToDivineEvent,
  type IntegrationRequest,
} from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { CHARACTER_DEFINITIONS, DIVINE_DEFINITIONS } from '../../src/index.js';

/* The examples of docs/DIVINE_SYSTEM.md, with the real definitions. */

const rules = {
  characters: createCharacterCatalog(CHARACTER_DEFINITIONS),
  items: createItemCatalog(BASIC_RESOURCES, PROVISIONAL_EQUIPMENT_SLOTS),
  carryingCapacity: PROVISIONAL_INVENTORY_CAPACITY,
  turn: {
    movement: { id: 'test-movement', dice: { count: 1, sides: 6, modifier: 0 } },
    action: { id: 'test-action', points: 2 },
  },
  sightRadius: 1,
  actionCosts: { collect: 1, exchange: 0, storage: 0, equipment: 1 },
} as const;
const catalog = createDivineCatalog(DIVINE_DEFINITIONS, rules);
const ids = ['engineer', 'physician', 'soldier', 'priest'];
const settlement = { q: 0, r: 0 };
const session = createGameSession(
  {
    scenarioId: 'test',
    seed: 'test',
    party: createParty(
      rules.characters,
      ids.map((id) => createCharacter(rules.characters, { id, name: id, professionId: id })),
    ),
    ownership: distributeCharacters(ids, ['ana']),
    board: createHexBoard(
      hexesInRadius(settlement, 5).map((coordinate) => ({
        coordinate,
        terrainId: 'grass',
        elevation: 0,
        traversable: true,
        movementCost: 1,
      })),
    ),
    positions: Object.fromEntries(ids.map((id) => [id, settlement])),
    settlement,
  },
  rules,
);

/** The temple of a god is built and demolished. */
function abandon(god: string) {
  const building = {
    buildingId: `temple-${god}-1`,
    definitionId: `temple-of-${god}`,
    place: { kind: 'settlement', siteId: 'temple-site' },
  } as const;
  const built = reactToDivineEvent(
    createDivineState(session, catalog, { patrons: { soldier: 'apollo', physician: 'ares' } }),
    session,
    { type: 'building-completed', ...building, level: 1 },
    catalog,
  );
  const abandoned = reactToDivineEvent(
    built.state,
    session,
    { type: 'building-demolished', ...building },
    catalog,
  );
  return { built, abandoned };
}
const summary = (requests: readonly IntegrationRequest[]) =>
  requests.map((request) => {
    expect(parseIntegrationMessage(request)).toEqual(request);
    if (request.type === 'apply-effect') return [request.definitionId, request.duration?.rounds];
    if (request.type !== 'change-traversal') return [request.type];
    return [request.effect.kind, request.coordinates.length, request.rounds];
  });
const enemies = [{ participantId: 'bandit-1', definitionId: 'bandit' }];

it('lets Zeus send a storm', () => {
  const { built, abandoned } = abandon('zeus');
  expect(divineModifiers(built.state, catalog)('soldier')).toHaveLength(1);
  expect(divineModifiers(abandoned.state, catalog)('soldier')).toEqual([]);
  expect(summary(abandoned.requests)).toEqual([
    ...Array<unknown>(4).fill(['divine-zeus-storm-winds', 5]),
    ['block', 3, 3],
    ['cost', 6, 5],
  ]);
  expect(abandoned.state.patrons).toEqual(built.state.patrons);
});

it('lets Ares strengthen enemies and spare the characters', () => {
  const { abandoned } = abandon('ares');
  expect(abandoned.requests).toEqual([]);
  expect(
    summary(
      enemyWrathRequests(abandoned.state, session, catalog, { combatId: 'ambush-1', enemies }),
    ),
  ).toEqual([['divine-ares-enemy-fury', 5]]);
});

it('lets Hephaestus raise costs', () => {
  const { built, abandoned } = abandon('hephaestus');
  const cost = (state: typeof built.state) =>
    divineCostMultiplier(state, session, catalog, {
      category: 'construction',
      characterId: 'engineer',
    }).multiplier;
  expect([cost(built.state), cost(abandoned.state)]).toEqual([0.9, 1.25]);
  expect(abandoned.requests).toEqual([]);
});
