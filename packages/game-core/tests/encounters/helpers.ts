import { expect } from 'vitest';

import {
  BINARY_OUTCOME_POLICY,
  createEncounterCatalog,
  createEncounters,
  createRandom,
  parseIntegrationMessage,
  PROVISIONAL_D20_OUTCOME_POLICY,
  executeEncounterCommand,
  updateEncounters,
  type CombatEndedEvent,
  type EncounterChoiceDefinition,
  type EncounterCombatDefinition,
  type EncounterCommand,
  type EncounterConsequence,
  type EncounterContent,
  type EncounterContext,
  type EncounterDefinition,
  type EncounterOutcomeDefinition,
  type EncounterParticipation,
  type EncounterPlacement,
  type EncounterRefusal,
  type EncounterState,
  type EncounterSuccess,
  type EncounterTransition,
  type EncounterWorld,
  type GameSession,
  type QuestDefinition,
  type QuestObjectiveDefinition,
  type SkillCheckResult,
  type StartCombatRequest,
} from '../../src/index.js';
import { RULES, startedSession } from '../session/helpers.js';

/* TEST CONTENT with invented numbers. Each helper fills in what a test does not care about. */

export const HERE = { q: 0, r: 0 };

export const outcome = (
  id: string,
  consequences: readonly EncounterConsequence[] = [],
  then: EncounterOutcomeDefinition['then'] = { kind: 'resolved' },
): EncounterOutcomeDefinition => ({ id, narrative: `Story of ${id}.`, consequences, then });

export const choice = (
  id: string,
  resolution: EncounterChoiceDefinition['resolution'] | EncounterOutcomeDefinition,
  change: Partial<EncounterChoiceDefinition> = {},
): EncounterChoiceDefinition => ({
  id,
  title: id,
  description: id,
  requirements: [],
  actionPoints: 1,
  cost: null,
  risks: [],
  maximumAttempts: null,
  resolution: 'kind' in resolution ? resolution : { kind: 'automatic', outcome: resolution },
  ...change,
});

/** Lore, difficulty 11. A smith has INT 4, so the modifier is -1. */
export const check = (
  outcomes: Extract<EncounterChoiceDefinition['resolution'], { kind: 'check' }>['outcomes'],
): EncounterChoiceDefinition['resolution'] => ({
  kind: 'check',
  check: {
    skillId: 'lore',
    attributeId: null,
    difficulty: 11,
    policy: 'critical-success' in outcomes ? PROVISIONAL_D20_OUTCOME_POLICY : BINARY_OUTCOME_POLICY,
    situation: [],
  },
  outcomes,
});

export const encounter = (
  id: string,
  choices: readonly EncounterChoiceDefinition[],
  change: Partial<EncounterDefinition> = {},
): EncounterDefinition => ({
  id,
  title: id,
  description: id,
  tags: [],
  location: { kind: 'tile', radius: 0, terrainIds: null },
  discovery: { kind: 'tile', status: 'discovered', conditions: [] },
  availability: [],
  participants: { minimum: 1, maximum: 4, maximumDistance: null },
  stages: [{ id: 'start', description: 'The start.', choices }],
  combats: [],
  repeatability: { maximum: 1, afterRounds: 0 },
  deadline: null,
  ...change,
});

export const combat = (
  id: string,
  outcomes: Partial<EncounterCombatDefinition['outcomes']> = {},
): EncounterCombatDefinition => ({
  id,
  arenaId: 'test-arena',
  enemyDefinitionIds: ['test-bandit', 'test-bandit'],
  outcomes: {
    victory: outcome(`${id}-won`),
    defeat: outcome(`${id}-lost`, [], { kind: 'failed' }),
    withdrawal: outcome(`${id}-left`, [], { kind: 'stage', stageId: 'start' }),
    ...outcomes,
  },
});

export const objective = (
  id: string,
  goal: QuestObjectiveDefinition['goal'] = { kind: 'narrative' },
  after: QuestObjectiveDefinition['after'] = [],
): QuestObjectiveDefinition => ({ id, title: id, description: id, after, goal });

export const quest = (
  id: string,
  objectives: readonly QuestObjectiveDefinition[],
  change: Partial<QuestDefinition> = {},
): QuestDefinition => ({
  id,
  line: 'side',
  title: id,
  description: id,
  tags: [],
  prerequisites: [],
  activation: 'automatic',
  objectives,
  routes: [objectives.map((each) => each.id)],
  deadlineRounds: null,
  milestones: [],
  rewards: [],
  onSuccess: [],
  onFailure: [],
  ...change,
});

export const reward = (
  id: string,
  quantity: number,
  recipient: 'chosen' | 'each-participant' = 'chosen',
): EncounterConsequence => ({
  kind: 'reward',
  reward: { id, recipient, items: [{ itemId: 'metal', quantity }], drachmas: 0 },
});

export const EMPTY_WORLD: EncounterWorld = {
  buildings: [],
  facts: [],
  authorizedCharacterIds: ['a', 'b', 'c', 'd'],
};

export const catalogOf = (content: Partial<EncounterContent>) =>
  createEncounterCatalog({ encounters: [], quests: [], tables: [], ...content }, RULES);

export interface TestGame {
  readonly state: EncounterState;
  readonly session: GameSession;
  readonly context: EncounterContext;
}

/** Each encounter is placed once where the party stands, under its own name, unless said otherwise. */
export function start(
  content: Partial<EncounterContent>,
  {
    placements,
    world = {},
    session = startedSession(),
  }: {
    readonly placements?: readonly EncounterPlacement[];
    readonly world?: Partial<EncounterWorld>;
    readonly session?: GameSession;
  } = {},
): TestGame {
  const catalog = catalogOf(content);
  const context: EncounterContext = {
    catalog,
    rules: RULES,
    world: { ...EMPTY_WORLD, ...world },
    actionCosts: { acceptQuest: 0, claimReward: 0 },
  };
  const placed =
    placements ??
    [...catalog.encounters.values()].map(({ id, location }) => ({
      encounterId: id,
      definitionId: id,
      coordinate: location.kind === 'tile' ? HERE : null,
    }));
  const state = createEncounters(session, placed, catalog);
  return after({ state, session, context }, updateEncounters(state, session, context));
}

export const after = (game: TestGame, { state, session }: EncounterSuccess): TestGame => ({
  ...game,
  state,
  session,
});

export const inWorld = (game: TestGame, world: Partial<EncounterWorld>): TestGame => ({
  ...game,
  context: { ...game.context, world: { ...game.context.world, ...world } },
});

export const alone = (characterId: string): EncounterParticipation => ({
  characterId,
  performerId: characterId,
  recipientId: characterId,
  participantIds: [characterId],
});

export const execute = (
  { state, session, context }: TestGame,
  command: EncounterCommand,
  playerId = 'ana',
): EncounterTransition =>
  executeEncounterCommand(
    state,
    session,
    command,
    { playerId, expectedRevision: session.revision },
    context,
  );

export const choose = (
  game: TestGame,
  encounterId: string,
  choiceId: string,
  participation: Partial<EncounterParticipation> = {},
): EncounterTransition =>
  execute(game, {
    type: 'choose-in-encounter',
    encounterId,
    choiceId,
    ...alone('a'),
    ...participation,
  });

/** Also checks that every message of the result is one that other systems accept. */
export function ok(transition: EncounterTransition): EncounterSuccess {
  if (!transition.ok) throw new Error(`Refused: ${JSON.stringify(transition)}`);
  for (const request of transition.requests) {
    expect(parseIntegrationMessage(JSON.parse(JSON.stringify(request)))).toEqual(request);
  }
  for (const event of transition.events) {
    if (event.type !== 'quest-milestone-reached') continue;
    expect(parseIntegrationMessage(JSON.parse(JSON.stringify(event)))).toEqual(event);
  }
  return transition;
}

export function refused(transition: EncounterTransition): EncounterRefusal {
  if (transition.ok) throw new Error('Expected a refusal');
  expect(transition).not.toHaveProperty('state');
  expect(transition).not.toHaveProperty('session');
  return transition;
}

/** The kinds of what is in the way of a choice. */
export function obstacles(transition: EncounterTransition): readonly string[] {
  const refusal = refused(transition);
  return refusal.reason === 'choice-unavailable'
    ? refusal.obstacles.map(({ kind }) => kind)
    : [refusal.reason];
}

export const typesOf = ({ events }: EncounterSuccess) => events.map(({ type }) => type);

export const encounterOf = ({ state }: { readonly state: EncounterState }, id: string) => {
  const found = state.encounters.find(({ encounterId }) => encounterId === id);
  if (!found) throw new Error(`No encounter ${id}`);
  return found;
};

export const questOf = ({ state }: { readonly state: EncounterState }, id: string) => {
  const found = state.quests.find(({ questId }) => questId === id);
  if (!found) throw new Error(`No quest ${id}`);
  return found;
};

/** The same game, whose next check has this natural roll. */
export function withRoll(game: TestGame, naturalRoll: number): TestGame {
  for (let seed = 0; ; seed++) {
    const random = createRandom(`roll ${seed}`);
    const checks = random.serialize();
    if (random.nextInt(1, 20) !== naturalRoll) continue;
    return { ...game, session: { ...game.session, random: { ...game.session.random, checks } } };
  }
}

export function rolled({ events }: EncounterSuccess): SkillCheckResult {
  const event = events.find(({ type }) => type === 'check-resolved');
  if (event?.type !== 'check-resolved') throw new Error('Nothing was rolled');
  return event.result;
}

export function combatRequest({ requests }: EncounterSuccess): StartCombatRequest {
  const request = requests.find(({ type }) => type === 'start-combat');
  if (request?.type !== 'start-combat') throw new Error('No combat was requested');
  return request;
}

/** What combat would answer. */
export const answer = (
  { combatId, cause, characterIds, enemies }: StartCombatRequest,
  outcomeOfCombat: CombatEndedEvent['outcome'],
): CombatEndedEvent => ({
  type: 'combat-ended',
  combatId,
  cause,
  outcome: outcomeOfCombat,
  rounds: 3,
  characterIds,
  defeatedEnemyIds:
    outcomeOfCombat === 'victory' ? enemies.map(({ participantId }) => participantId) : [],
});

/** The world some rounds later, and the event that reports it. */
export function later(game: TestGame, rounds: number) {
  const { turns } = game.session;
  if (turns.context !== 'exploration') throw new Error('Exploration is suspended');
  const from = turns.clock.elapsedRounds;
  const clock = { kind: 'world', elapsedRounds: from + rounds } as const;
  return {
    game: { ...game, session: { ...game.session, turns: { ...turns, clock } } },
    event: {
      type: 'clock-advanced',
      clock: 'world',
      from,
      to: from + rounds,
      reason: 'round-completed',
    } as const,
  };
}
