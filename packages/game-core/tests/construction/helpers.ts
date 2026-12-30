import {
  createConstructionCatalog,
  createConstructionState,
  createRandom,
  deliverReward,
  executeConstructionCommand,
  parseIntegrationMessage,
  PROVISIONAL_D20_OUTCOME_POLICY,
  type BuildingDefinition,
  type BuildingLevel,
  type ConstructionCommand,
  type ConstructionContext,
  type ConstructionDefinitions,
  type ConstructionEvent,
  type ConstructionPlan,
  type ConstructionRefusal,
  type ConstructionRules,
  type ConstructionState,
  type CraftingRecipe,
  type GameSession,
  type ItemEntry,
} from '../../src/index.js';
import { play, RIVER, RULES, stack, startedSession } from '../session/helpers.js';

/*
 * TEST FIXTURES with invented content. Everyone has +5 for smithing, so against 16 a natural roll of 11
 * succeeds and 8 is a partial success.
 */
export const ROLLS = {
  'critical-failure': 1,
  failure: 5,
  'partial-success': 9,
  success: 15,
  'critical-success': 20,
} as const;

const wood = (quantity: number) => ({ itemId: 'wood', quantity });

const PLAN = {
  cost: { materials: [wood(4)] },
  work: { sessions: 1, actionPoints: 1, sessionsPerRound: null },
  skillId: 'smithing',
  difficulty: 16,
  policy: PROVISIONAL_D20_OUTCOME_POLICY,
  facilities: [],
  essential: false,
} as const satisfies Partial<ConstructionPlan>;

const LEVEL: BuildingLevel = {
  ...PLAN,
  outcomes: {
    'critical-success': { result: { kind: 'complete' }, returnedPercent: 50 },
    success: { result: { kind: 'complete' } },
    'partial-success': { result: { kind: 'continue', sessions: 1 } },
    failure: { result: { kind: 'end', reattempt: true }, returnedPercent: 25 },
    'critical-failure': {
      result: { kind: 'end', reattempt: false },
      effects: [{ definitionId: 'test-injury', rounds: 3 }],
      recoveryIds: ['test-other-quarry'],
    },
  },
  capabilities: [],
};

export const recipe: CraftingRecipe = {
  ...PLAN,
  id: 'tongs',
  name: 'Tongs',
  location: 'anywhere',
  outcomes: {
    'critical-success': {
      result: { kind: 'complete' },
      returnedPercent: 50,
      outputs: [
        {
          itemId: 'test-tongs',
          quantity: 1,
          qualityId: 'fine',
          modifiers: [{ kind: 'skill', id: 'smithing', amount: 1 }],
        },
      ],
    },
    success: { result: { kind: 'complete' }, outputs: [{ itemId: 'test-tongs', quantity: 1 }] },
    'partial-success': {
      result: { kind: 'complete' },
      additionalCost: { materials: [], drachmas: 3 },
      outputs: [{ itemId: 'test-tongs', quantity: 1, qualityId: 'basic' }],
    },
    failure: { result: { kind: 'end', reattempt: true }, returnedPercent: 50 },
    'critical-failure': {
      result: { kind: 'end', reattempt: false },
      effects: [{ definitionId: 'test-injury', rounds: null }],
    },
  },
};

const settlement = (
  id: string,
  category: BuildingDefinition['category'],
  ...levels: readonly Partial<BuildingLevel>[]
): BuildingDefinition => ({
  id,
  name: id,
  category,
  placement: 'settlement',
  levels: levels.map((level) => ({ ...LEVEL, ...level })),
  demolition: { actionPoints: 1 },
});

export const bridge: BuildingDefinition = {
  ...settlement('bridge', 'travel', { traversal: { kind: 'open' } }),
  placement: 'field',
  terrainIds: ['water'],
};

export const DEFINITIONS: ConstructionDefinitions = {
  recipes: [
    recipe,
    { ...recipe, id: 'forged', facilities: ['forge'], location: 'settlement' },
    {
      ...recipe,
      id: 'planks',
      cost: { materials: [wood(1)], drachmas: 1 },
      work: { sessions: 3, actionPoints: 1, sessionsPerRound: 1 },
    },
    {
      ...recipe,
      id: 'much-wood',
      cost: { materials: [wood(1)] },
      outcomes: {
        ...recipe.outcomes,
        success: { result: { kind: 'complete' }, outputs: [{ itemId: 'wood', quantity: 30 }] },
      },
    },
  ],
  qualities: [
    { id: 'basic', name: 'Basic' },
    { id: 'fine', name: 'Fine' },
  ],
  buildings: [
    settlement('forge', 'service', { capabilities: ['forge'], assetId: 'test-forge' }),
    settlement(
      'wall',
      'defense',
      { capabilities: ['wall'] },
      { capabilities: ['wall', 'gate'], facilities: ['forge'] },
    ),
    settlement('temple-of-zeus', 'temple', {}),
    settlement('temple-of-ares', 'temple', {}),
    { ...settlement('monument', 'service', {}), demolition: null },
    settlement('slow-forge', 'service', {
      capabilities: ['forge'],
      work: { sessions: 2, actionPoints: 1, sessionsPerRound: null },
    }),
    bridge,
    {
      ...settlement(
        'dam',
        'defense',
        { traversal: { kind: 'block' } },
        { traversal: { kind: 'cost', amount: 2 } },
      ),
      placement: 'field',
    },
    { ...settlement('camp', 'recovery', { capabilities: ['rest'] }), placement: 'field' },
  ],
  sites: [{ id: 'hill' }, { id: 'square' }, { id: 'edge', categories: ['defense'] }],
};

export const TEST_RULES: ConstructionRules = {
  session: RULES,
  catalog: createConstructionCatalog(DEFINITIONS, RULES),
  fieldReach: 1,
  costRounding: 'up',
  cancelReturnPercent: 50,
};

export const CONTEXT: ConstructionContext = {
  facilities: [],
  costMultipliers: [],
  storageSpendingApproved: false,
  approvedDemolitionId: null,
};

export interface Game {
  readonly state: ConstructionState;
  readonly session: GameSession;
}

/** The next check of the session has this natural roll. The engine still makes it. */
export function rolling(game: Game, naturalRoll: number): Game {
  for (let seed = 0; ; seed += 1) {
    const random = createRandom(`roll ${seed}`);
    const checks = random.serialize();
    if (random.nextInt(1, 20) !== naturalRoll) continue;
    return { ...game, session: { ...game.session, random: { ...game.session.random, checks } } };
  }
}

/** It is the turn of `a`, at the settlement, with 2 action points, 10 Drachmas and this much wood. */
export function begin(woodCarried = 20): Game {
  const session = startedSession();
  const { inventories } = session;
  const own = inventories.a;
  if (!own) throw new Error('No inventory');
  const empty = { ...session, inventories: { ...inventories, a: { ...own, slots: [] } } };
  return {
    state: createConstructionState(session.seed),
    session: woodCarried === 0 ? empty : give(empty, [stack('wood', woodCarried)]),
  };
}

export const give = (session: GameSession, items: readonly ItemEntry[]): GameSession =>
  deliverReward(session, { rewardId: `gift-${session.revision}`, characterId: 'a', items }, RULES)
    .session;

/** Everything `a` carries goes to the storage. */
export const deposited = ({ state, session }: Game): Game => ({
  state,
  session: play(session, [
    { type: 'deposit-items', characterId: 'a', items: 'all-resources', policy: 'all-or-nothing' },
  ]),
});

/** Ends the round, and starts the next turn of `a`. */
export function nextRound({ state, session }: Game): Game {
  const others = ['b', 'c', 'd'].flatMap((characterId) => [
    { type: 'start-turn' as const, characterId },
    { type: 'end-turn' as const, characterId },
  ]);
  return {
    state,
    session: play(session, [
      { type: 'end-turn', characterId: 'a' },
      ...others,
      { type: 'begin-round' },
      { type: 'start-turn', characterId: 'a' },
    ]),
  };
}

export const run = (
  { state, session }: Game,
  command: ConstructionCommand,
  context: Partial<ConstructionContext> = {},
  rules = TEST_RULES,
) =>
  executeConstructionCommand(
    state,
    session,
    command,
    { playerId: 'ana', expectedRevision: session.revision },
    rules,
    { ...CONTEXT, ...context },
  );

type Done = Extract<ReturnType<typeof run>, { readonly ok: true }>;

/** Also checks that every message for others is a valid one. */
export function ran(...parameters: Parameters<typeof run>): Done {
  const result = run(...parameters);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  for (const message of [...result.requests, ...lifecycle(result.events)]) {
    if (JSON.stringify(parseIntegrationMessage(message)) !== JSON.stringify(message)) {
      throw new Error(`Not in the form of the contract: ${JSON.stringify(message)}`);
    }
  }
  return result;
}

export function refused(...parameters: Parameters<typeof run>): ConstructionRefusal {
  const result = run(...parameters);
  if (result.ok) throw new Error('Expected a refusal');
  return result;
}

/** What other systems see. */
export const lifecycle = (events: readonly ConstructionEvent[]) =>
  events.filter(({ type }) => type === 'building-completed' || type === 'building-demolished');

export const craft = (recipeId: string): ConstructionCommand => ({
  type: 'start-crafting',
  characterId: 'a',
  recipeId,
  source: 'inventory',
});

export const build = (
  definitionId: string,
  siteId: string,
  source: 'inventory' | 'storage' = 'inventory',
): ConstructionCommand => ({
  type: 'start-building',
  characterId: 'a',
  definitionId,
  place: { kind: 'settlement', siteId },
  source,
});

export const buildInField = (definitionId: string, coordinate = RIVER): ConstructionCommand => ({
  type: 'start-building',
  characterId: 'a',
  definitionId,
  place: { kind: 'field', coordinate },
  source: 'inventory',
});

export const upgrade = (buildingId: string): ConstructionCommand => ({
  type: 'start-upgrade',
  characterId: 'a',
  buildingId,
  source: 'inventory',
});

export const continueWork = (projectId: string): ConstructionCommand => ({
  type: 'work-on-project',
  characterId: 'a',
  projectId,
  source: 'inventory',
});

export const demolish = (buildingId: string): ConstructionCommand => ({
  type: 'demolish-building',
  characterId: 'a',
  buildingId,
});

export const cancel = (projectId: string): ConstructionCommand => ({
  type: 'cancel-project',
  characterId: 'a',
  projectId,
});

/** A game in which `a` has just completed this, and then begun a new round. */
export const withBuilt = (game: Game, ...commands: readonly ConstructionCommand[]): Game =>
  commands.reduce((current, command) => {
    const result = ran(rolling(current, ROLLS.success), command);
    return nextRound({ state: result.state, session: result.session });
  }, game);
