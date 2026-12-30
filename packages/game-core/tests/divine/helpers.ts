import {
  applySessionRequest,
  BINARY_OUTCOME_POLICY,
  advanceWorldClock,
  createDivineCatalog,
  createDivineState,
  executeDivineCommand,
  parseIntegrationMessage,
  reactToDivineEvent,
  type BuildingCompletedEvent,
  type BuildingDemolishedEvent,
  type DivineCatalog,
  type DivineCommand,
  type DivineConsequence,
  type DivineDefinitions,
  type DivinePlace,
  type DivineSetup,
  type DivineState,
  type DivineSuccess,
  type DivineTransition,
  type GameSession,
  type IntegrationEvent,
  type IntegrationRequest,
  type InterventionDefinition,
  type SessionEvent,
} from '../../src/index.js';
import { createTestEffects, templeCompleted } from '../integration/fixtures.js';
import { RIVER, RULES, stack, startedSession } from '../session/helpers.js';

/*
 * TEST FIXTURES with invented gods and numbers. `a` has 4 wood, everyone in reach has 10 Drachmas, and
 * all are smiths.
 */

const ANYWHERE = { places: [], actionCost: 0, cost: { items: [] } } as const;

const intervention = (
  id: string,
  consequence: DivineConsequence,
  more: Partial<InterventionDefinition> = {},
): InterventionDefinition => ({
  ...ANYWHERE,
  id,
  name: id,
  favorCost: 10,
  limit: null,
  target: { kind: 'self' },
  consequences: [consequence],
  ...more,
});

const effect = (definitionId: string, rounds: number): DivineConsequence => ({
  kind: 'effect',
  definitionId,
  rounds,
});

export const DEFINITIONS: DivineDefinitions = {
  rules: {
    favor: { minimum: 0, maximum: 100 },
    patronage: { initialFavor: 20, favorAfterChange: 5, actionCost: 1, places: ['sanctuary'] },
  },
  deities: [
    {
      id: 'sky',
      name: 'Sky',
      domain: 'Storms',
      favorThresholds: [
        {
          favor: 25,
          modifiers: [
            { target: { type: 'skill', id: 'lore' }, value: 1 },
            { target: { type: 'statistic', id: 'defense' }, value: 1 },
          ],
        },
        { favor: 50, modifiers: [{ target: { type: 'skill', id: 'lore' }, value: 2 }] },
      ],
      offerings: [
        {
          id: 'wood-for-sky',
          name: 'Wood',
          places: ['temple', 'sanctuary'],
          actionCost: 1,
          cost: { items: [stack('wood', 2)], drachmas: 3 },
          favor: { check: null, result: 10 },
          limit: { uses: 1, everyRounds: 2 },
        },
        {
          id: 'song-for-sky',
          name: 'Song',
          ...ANYWHERE,
          favor: {
            check: { skillId: 'lore', difficulty: 11, policy: BINARY_OUTCOME_POLICY },
            results: { success: 7 },
          },
          limit: { uses: 2, everyRounds: null },
        },
        {
          id: 'secret-of-sky',
          name: 'Secret',
          ...ANYWHERE,
          cost: { items: [], drachmas: 1 },
          opportunityId: 'sky-secret',
          favor: { check: null, result: 1 },
          limit: { uses: 1, everyRounds: null },
        },
      ],
      interventions: [
        intervention('shield', effect('test-shield', 2), { target: { kind: 'party' } }),
        intervention(
          'heal',
          { kind: 'health', amount: 5 },
          { target: { kind: 'character', maximumDistance: 1 } },
        ),
        intervention(
          'cleanse',
          { kind: 'remove-effects', definitionId: 'test-weakened' },
          { favorCost: 0, limit: { uses: 1, everyRounds: null } },
        ),
        intervention('ford', {
          kind: 'traversal',
          effect: { kind: 'open' },
          area: { kind: 'around', minimumDistance: 1, maximumDistance: 1, count: 1 },
          rounds: 1,
        }),
        intervention('great-shield', effect('test-shield', 9), { favorCost: 90 }),
      ],
      temple: {
        buildingDefinitionIds: ['test-temple-of-sky'],
        blessing: { modifiers: [{ target: { type: 'skill', id: 'lore' }, value: 3 }] },
      },
      wrath: {
        name: 'Storm',
        rounds: 4,
        whenRepeated: 'coexist',
        consequences: [
          effect('test-winds', 4),
          {
            kind: 'traversal',
            effect: { kind: 'block' },
            area: { kind: 'tiles', coordinates: [RIVER] },
            rounds: 2,
          },
          {
            kind: 'traversal',
            effect: { kind: 'block' },
            area: { kind: 'around', minimumDistance: 1, maximumDistance: 3, count: 3 },
            rounds: 2,
          },
        ],
      },
      appeasements: [
        {
          kind: 'offering',
          id: 'calm-sky',
          name: 'Calm',
          ...ANYWHERE,
          cost: { items: [], drachmas: 4 },
          ends: { check: null, result: ['effects', 'traversal'] },
        },
        {
          kind: 'offering',
          id: 'clear-sky',
          name: 'Clear',
          ...ANYWHERE,
          cost: { items: [], drachmas: 1 },
          ends: { check: null, result: ['traversal'] },
        },
        {
          kind: 'milestone',
          id: 'sky-story',
          name: 'Story',
          questId: 'test-sky-quest',
          milestoneId: 'test-forgiven',
          ends: ['effects', 'traversal'],
        },
      ],
    },
    {
      id: 'war',
      name: 'War',
      domain: 'War',
      patronOpportunityId: 'war-calls',
      favorThresholds: [],
      offerings: [],
      interventions: [],
      temple: { buildingDefinitionIds: ['test-temple-of-war'], blessing: {} },
      wrath: {
        name: 'Fury',
        rounds: 3,
        whenRepeated: 'replace',
        consequences: [],
        enemyEffectIds: ['test-enemy-fury'],
      },
      appeasements: [],
    },
    {
      id: 'forge',
      name: 'Forge',
      domain: 'Creation',
      favorThresholds: [{ favor: 10, costChanges: [{ category: 'crafting', percent: 50 }] }],
      offerings: [],
      interventions: [],
      temple: {
        buildingDefinitionIds: ['test-temple-of-forge'],
        blessing: { costChanges: [{ category: 'crafting', percent: 90 }] },
      },
      wrath: {
        name: 'Cold forge',
        rounds: 2,
        whenRepeated: 'coexist',
        consequences: [],
        costChanges: [{ category: 'crafting', percent: 125 }],
      },
      appeasements: [],
    },
    // The temple of the shared fixtures.
    {
      id: 'sea',
      name: 'Sea',
      domain: 'Sea',
      favorThresholds: [],
      offerings: [],
      interventions: [],
      temple: { buildingDefinitionIds: [templeCompleted.definitionId], blessing: {} },
      wrath: null,
      appeasements: [],
    },
  ],
  rewards: [
    {
      id: 'anchor',
      trigger: {
        type: 'quest-milestone-reached',
        questId: 'test-lost-anchor',
        milestoneId: 'test-anchor-found',
      },
      deityId: 'sky',
      favor: 15,
      opportunityIds: ['sky-secret', 'war-calls'],
    },
    {
      id: 'victory',
      trigger: { type: 'combat-ended', outcome: 'victory' },
      deityId: 'sky',
      favor: 5,
    },
    {
      id: 'other-ambush',
      trigger: {
        type: 'combat-ended',
        outcome: 'victory',
        cause: { system: 'encounters', id: 'another-ambush' },
      },
      deityId: 'sky',
      favor: 50,
    },
  ],
};

export const CATALOG = createDivineCatalog(DEFINITIONS, RULES);

export const SANCTUARY: DivinePlace = { kind: 'sanctuary', deityId: 'sky' };

export const EFFECTS = {
  'test-shield': [{ target: { type: 'statistic', id: 'defense' }, value: 2 }],
  'test-winds': [{ target: { type: 'statistic', id: 'movementModifier' }, value: -1 }],
  'test-enemy-fury': [{ target: { type: 'skill', id: 'smithing' }, value: 2 }],
  'test-weakened': [{ target: { type: 'statistic', id: 'defense' }, value: -2 }],
} as const;

export interface World {
  readonly session: GameSession;
  readonly state: DivineState;
}

/** It is the turn of `a`, who follows `sky` with 20 favor. The others have no patron. */
export function createWorld(setup: DivineSetup = { patrons: { a: 'sky' } }): World {
  const session = startedSession();
  return { session, state: createDivineState(session, CATALOG, setup) };
}

export const command = (
  { session, state }: World,
  wanted: DivineCommand,
  places: readonly DivinePlace[] = [],
  catalog: DivineCatalog = CATALOG,
): DivineTransition =>
  executeDivineCommand(state, session, wanted, {
    authority: { playerId: 'ana', expectedRevision: session.revision },
    rules: RULES,
    catalog,
    places,
  });

export function granted(transition: DivineTransition): DivineSuccess {
  if (!transition.ok) throw new Error(`Refused: ${JSON.stringify(transition)}`);
  return transition;
}

export const react = (
  { state, session }: World,
  event: IntegrationEvent | SessionEvent,
  catalog: DivineCatalog = CATALOG,
): DivineSuccess => reactToDivineEvent(state, session, event, catalog);

export const completed = (god: string, buildingId = `${god}-1`): BuildingCompletedEvent => ({
  ...templeCompleted,
  buildingId,
  definitionId: `test-temple-of-${god}`,
});
export const demolished = (god: string, buildingId = `${god}-1`): BuildingDemolishedEvent => ({
  type: 'building-demolished',
  buildingId,
  definitionId: `test-temple-of-${god}`,
  place: templeCompleted.place,
});

/** Builds and demolishes a temple. */
export function abandon(world: World, god: string, buildingId?: string): DivineSuccess {
  const built = react(world, completed(god, buildingId));
  return react(built, demolished(god, buildingId));
}

export const withFavor = (world: World, favor: number): World => ({
  ...world,
  state: { ...world.state, patrons: { ...world.state.patrons, a: { deityId: 'sky', favor } } },
});

/** World rounds pass. */
export function after<T extends World>(world: T, rounds: number): T {
  const { turns } = world.session;
  if (turns.context !== 'exploration') throw new Error('Suspended');
  const { state } = advanceWorldClock(turns, rounds, 'test');
  return { ...world, session: { ...world.session, turns: state } };
}

/** What a coordinator does with requests, with the test adapter in place of the effects system. */
export function carryOut(
  session: GameSession,
  requests: readonly IntegrationRequest[],
  effects = createTestEffects(EFFECTS),
) {
  let current = session;
  for (const request of requests) {
    parseIntegrationMessage(request);
    if (request.type === 'apply-effect' || request.type === 'remove-effects') {
      effects.receive(request);
    } else if (request.type === 'start-combat') {
      throw new Error('Gods start no combats');
    } else {
      current = applySessionRequest(current, request, RULES).session;
    }
  }
  return { session: current, effects };
}
