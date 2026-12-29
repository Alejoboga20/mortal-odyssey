import {
  acquireItems,
  addDrachmas,
  ATTRIBUTE_IDS,
  changeHealth,
  changeTraversal,
  createCharacter,
  createCharacterInventory,
  createExploration,
  createGameSession,
  createParty,
  deliverReward,
  deserializeSession,
  endTraversalChanges,
  executeSessionCommand,
  explorationStatus,
  getPartyCharacter,
  hexEquals,
  payForAction,
  payItemCost,
  resolveCheck,
  revealTiles,
  runCommand,
  runSteps,
  serializeSession,
  updateHexTiles,
  updateVisibility,
  type AttributeId,
  type Cause,
  type CharacterCheck,
  type CharacterOwnership,
  type CheckOutcome,
  type CommandAuthority,
  type GameSession,
  type HexTileUpdate,
  type SessionCommand,
  type SessionEvent,
  type SessionRefusal,
  type SessionRules,
  type SessionTransition,
} from '@mortal-odyssey/game-core';

import { BOARD_FIXTURES, type BoardFixture } from './fixtures.ts';
import {
  CHARACTERS,
  DIAGNOSTIC_RULES,
  gameplayOf,
  INTERACTION_POLICY,
  STARTING_DRACHMAS,
  STARTING_INJURY,
  STARTING_ITEMS,
  type Consequence,
  type Interaction,
} from './gameplay-fixtures.ts';
import { CHARACTER_IDS, type CharacterId } from './party.ts';

/*
 * What the sandbox plays: the session of game-core, and beside it the state of the diagnostic
 * interactions. Another system would join a campaign in the same way, with its own state next to the
 * session. Plain data and pure functions, without devices, React or rendering.
 */

/** Enough to begin the same game again. */
export interface GameSetup {
  readonly fixtureId: BoardFixture['id'];
  readonly professions: Readonly<Record<CharacterId, string>>;
  readonly seed: string;
  readonly ownership: CharacterOwnership;
  readonly sightRadius: number;
}

export interface DiagnosticGame {
  readonly setup: GameSetup;
  readonly session: GameSession;
  /** Of interactions, in the order in which they were completed. */
  readonly completed: readonly string[];
  readonly sightRadius: number;
}

export type DiagnosticCommand =
  | SessionCommand
  | {
      readonly type: 'interact';
      readonly characterId: CharacterId;
      readonly interactionId: string;
    }
  /** Tools of the developer. No character does these. */
  | { readonly type: 'debug-change-tile'; readonly update: HexTileUpdate }
  | { readonly type: 'debug-set-sight-radius'; readonly radius: number }
  | { readonly type: 'debug-reset-exploration' };

export type DiagnosticEvent =
  | SessionEvent
  | {
      readonly type: 'interaction-resolved';
      readonly characterId: string;
      readonly interactionId: string;
      readonly outcome: CheckOutcome;
      readonly text: string;
      readonly isCompleted: boolean;
    }
  | { readonly type: 'debug-changed'; readonly what: string };

export type DiagnosticRefusal =
  | SessionRefusal
  | {
      readonly ok: false;
      readonly reason: 'unknown-interaction' | 'not-at-interaction' | 'interaction-completed';
    };

export interface DiagnosticSuccess {
  readonly ok: true;
  readonly game: DiagnosticGame;
  readonly events: readonly DiagnosticEvent[];
}

export type DiagnosticTransition = DiagnosticSuccess | DiagnosticRefusal;

export const rulesOf = ({ sightRadius }: Pick<DiagnosticGame, 'sightRadius'>): SessionRules => ({
  ...DIAGNOSTIC_RULES,
  sightRadius,
});

export function fixtureOf({ fixtureId }: Pick<GameSetup, 'fixtureId'>): BoardFixture {
  const fixture = BOARD_FIXTURES.find(({ id }) => id === fixtureId);
  if (!fixture) throw new RangeError(`Unknown board fixture "${fixtureId}"`);
  return fixture;
}

/** @throws RangeError when the seed or a profession is invalid. */
export function createDiagnosticGame(setup: GameSetup): DiagnosticGame {
  const fixture = fixtureOf(setup);
  const { settlement, caches } = gameplayOf(fixture);
  const { seed, ownership, sightRadius } = setup;
  const rules = rulesOf(setup);
  const session = createGameSession(
    {
      scenarioId: fixture.id,
      seed,
      party: createParty(
        CHARACTERS,
        CHARACTER_IDS.map((id) => createMember(id, setup.professions)),
      ),
      ownership,
      board: fixture.board,
      positions: fixture.start,
      settlement,
      inventories: Object.fromEntries(CHARACTER_IDS.map((id) => [id, startingInventory(id)])),
      caches,
    },
    rules,
  );
  const injury = { ...STARTING_INJURY, reason: 'diagnostic start' };
  return {
    setup,
    session: changeHealth(session, injury, rules).session,
    completed: [],
    sightRadius,
  };
}

/** Carries out a command completely, or refuses it and changes nothing. */
export function executeDiagnosticCommand(
  game: DiagnosticGame,
  command: DiagnosticCommand,
  authority: CommandAuthority,
): DiagnosticTransition {
  const rules = rulesOf(game);
  const { session } = game;
  const debug = (what: string, change: Partial<DiagnosticGame>): DiagnosticTransition => {
    const result = runCommand(session, authority, () => ({
      ok: true as const,
      session: change.session ?? session,
    }));
    if (!result.ok) return result;
    return {
      ok: true,
      game: { ...game, ...change, session: result.session },
      events: [{ type: 'debug-changed', what }],
    };
  };
  switch (command.type) {
    case 'interact':
      return interact(game, command, authority, rules);
    case 'debug-change-tile':
      return debug('a tile', {
        session: { ...session, board: updateHexTiles(session.board, [command.update]) },
      });
    case 'debug-set-sight-radius': {
      const sightRadius = checkedRadius(command.radius);
      return debug('sight', {
        sightRadius,
        // Forgets nothing: what is out of sight stays discovered.
        session: updateVisibility(session, rulesOf({ sightRadius })),
      });
    }
    case 'debug-reset-exploration':
      return debug('exploration', {
        session: updateVisibility({ ...session, exploration: createExploration() }, rules),
      });
    default: {
      const result = executeSessionCommand(session, command, authority, rules);
      if (!result.ok) return result;
      return { ok: true, game: { ...game, session: result.session }, events: result.events };
    }
  }
}

/** Interactions on tiles that the party knows. */
export const knownInteractions = ({ setup, session }: DiagnosticGame): readonly Interaction[] =>
  gameplayOf(fixtureOf(setup)).interactions.filter(
    ({ position }) => explorationStatus(session.exploration, position) !== 'unknown',
  );

export const checkOf = (
  { id, skillId, difficulty }: Interaction,
  characterId: string,
): CharacterCheck => ({
  checkId: id,
  characterId,
  skillId,
  difficulty,
  policy: INTERACTION_POLICY,
});

function interact(
  game: DiagnosticGame,
  { characterId, interactionId }: Extract<DiagnosticCommand, { type: 'interact' }>,
  authority: CommandAuthority,
  rules: SessionRules,
): DiagnosticTransition {
  const refuse = (
    reason: 'unknown-interaction' | 'not-at-interaction' | 'interaction-completed',
  ): DiagnosticRefusal => ({ ok: false, reason });

  const result = runCommand(
    game.session,
    authority,
    (session): (DiagnosticSuccess & { readonly session: GameSession }) | DiagnosticRefusal => {
      const interaction = gameplayOf(fixtureOf(game.setup)).interactions.find(
        ({ id }) => id === interactionId,
      );
      if (!interaction) return refuse('unknown-interaction');
      const { position, actionPoints, cost, outcomes } = interaction;
      const { playerId } = authority;
      // Whose turn it is comes first, then the place, then the price.
      const acting = payForAction(session, { playerId, characterId });
      if (!acting.ok) return acting;
      if (!hexEquals(session.positions[characterId] ?? session.settlement, position)) {
        return refuse('not-at-interaction');
      }
      if (game.completed.includes(interactionId)) return refuse('interaction-completed');
      const paid = runSteps(
        session,
        (current) =>
          payForAction(current, { playerId, characterId, cost: { action: actionPoints } }),
        (current) =>
          payItemCost(current, { characterId, source: 'inventory', cost: cost ?? { items: [] } }),
      );
      if (!paid.ok) return paid;

      // Nothing after the roll can be refused, so a refusal never uses a random number.
      const check = resolveCheck(paid.session, checkOf(interaction, characterId), rules);
      const { outcome } = check.result;
      const { text, consequences, completes } = outcomes[outcome];
      const after = runSteps(
        check.session,
        ...consequences.map(
          (consequence) => (current: GameSession) =>
            applyConsequence(current, consequence, { interactionId, characterId }, rules),
        ),
      );
      if (!after.ok) return after;
      return {
        ok: true,
        session: after.session,
        game: {
          ...game,
          completed: completes ? [...game.completed, interactionId] : game.completed,
        },
        events: [
          ...paid.events,
          ...check.events,
          ...after.events,
          {
            type: 'interaction-resolved',
            characterId,
            interactionId,
            outcome,
            text,
            isCompleted: completes,
          },
        ],
      };
    },
  );
  if (!result.ok) return result;
  const { session, events } = result;
  return { ok: true, game: { ...result.game, session }, events };
}

function applyConsequence(
  session: GameSession,
  consequence: Consequence,
  { interactionId, characterId }: { interactionId: string; characterId: string },
  rules: SessionRules,
): SessionTransition {
  switch (consequence.type) {
    case 'reveal':
      return revealTiles(session, consequence.coordinates);
    case 'open': {
      const cause: Cause = { system: 'exploration', id: interactionId };
      return runSteps(
        session,
        // A lasting repair replaces a provisional one.
        (current) => endTraversalChanges(current, cause),
        (current) =>
          changeTraversal(current, {
            changeId: interactionId,
            cause,
            coordinates: consequence.coordinates,
            effect: { kind: 'open' },
            rounds: consequence.rounds,
          }),
      );
    }
    case 'health': {
      const { positions } = session;
      const here = positions[characterId];
      const affected =
        consequence.of === 'actor'
          ? [characterId]
          : CHARACTER_IDS.filter((id) => {
              const position = positions[id];
              return here && position && hexEquals(here, position);
            });
      return runSteps(
        session,
        ...affected.map((id) => (current: GameSession) => {
          const { currentHealth } = getPartyCharacter(current.party, id);
          const amount = Math.max(consequence.amount, Math.min(0, 1 - currentHealth));
          return changeHealth(current, { characterId: id, amount, reason: interactionId }, rules);
        }),
      );
    }
    case 'reward': {
      const { items, drachmas } = consequence;
      // Interactions with a reward are completed by it, so the identifier is used once.
      return deliverReward(
        session,
        { rewardId: interactionId, characterId, items, drachmas },
        rules,
      );
    }
  }
}

export interface LoggedCommand {
  readonly playerId: string;
  readonly command: DiagnosticCommand;
}

/**
 * Plays the same commands again from the beginning. The result must be the same game.
 *
 * @throws Error when a command is refused this time.
 */
export const replay = (setup: GameSetup, log: readonly LoggedCommand[]): DiagnosticGame =>
  log.reduce((game, { playerId, command }) => {
    const result = executeDiagnosticCommand(game, command, {
      playerId,
      expectedRevision: game.session.revision,
    });
    if (!result.ok) throw new Error(`The replay refused ${command.type}: ${result.reason}`);
    return result.game;
  }, createDiagnosticGame(setup));

/** Compares everything that is saved. The order of keys says nothing, and loading can change it. */
export const isSameGame = (a: DiagnosticGame, b: DiagnosticGame): boolean =>
  canonicalText(a) === canonicalText(b);

const canonicalText = (game: DiagnosticGame): string =>
  JSON.stringify(JSON.parse(saveGame(game, [])), (_, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

const SAVE_VERSION = 1;

/** The game as JSON text, with the commands that led to it. */
export const saveGame = (game: DiagnosticGame, log: readonly LoggedCommand[]): string =>
  JSON.stringify({
    version: SAVE_VERSION,
    ...game,
    session: serializeSession(game.session),
    log,
  });

/**
 * Restores a game without rolling or resolving anything again.
 *
 * @throws Error when the text is not a saved game.
 */
export function loadGame(text: string): {
  readonly game: DiagnosticGame;
  readonly log: readonly LoggedCommand[];
} {
  const data = JSON.parse(text) as Partial<Record<string, unknown>> | null;
  if (typeof data !== 'object' || data?.version !== SAVE_VERSION) {
    throw new RangeError('This is not a saved game of the sandbox');
  }
  const setup = data.setup as GameSetup;
  const sightRadius = checkedRadius(data.sightRadius);
  const interactionIds = gameplayOf(fixtureOf(setup)).interactions.map(({ id }) => id);
  const { completed, log } = data;
  if (
    !Array.isArray(completed) ||
    new Set(completed).size !== completed.length ||
    !completed.every((id) => interactionIds.includes(id as string)) ||
    !Array.isArray(log)
  ) {
    throw new RangeError('The saved game is damaged');
  }
  // Throws for a setup that cannot begin.
  createDiagnosticGame(setup);
  return {
    game: {
      setup,
      session: deserializeSession(data.session, rulesOf({ sightRadius })),
      completed: completed as string[],
      sightRadius,
    },
    log: log as LoggedCommand[],
  };
}

function checkedRadius(radius: unknown): number {
  if (!Number.isSafeInteger(radius) || (radius as number) < 0) {
    throw new RangeError(`Invalid sight radius ${String(radius)}`);
  }
  return radius as number;
}

/** Named after the profession, because names of people would look like content. */
function createMember(id: CharacterId, professions: GameSetup['professions']) {
  const professionId = professions[id];
  const profession = CHARACTERS.professions.get(professionId);
  if (!profession) throw new RangeError(`Unknown profession "${professionId}"`);
  const isRepeated = CHARACTER_IDS.some(
    (other) => other !== id && professions[other] === professionId,
  );
  return createCharacter(CHARACTERS, {
    id,
    name: isRepeated ? `${profession.name} ${CHARACTER_IDS.indexOf(id) + 1}` : profession.name,
    professionId,
    allocation: { attributes: allocatePoints(profession) },
  });
}

/** DIAGNOSTIC: spends every point on the attributes of affinity first. Players would choose. */
function allocatePoints({
  baseAttributes,
  affinities,
}: {
  readonly baseAttributes: Readonly<Record<AttributeId, number>>;
  readonly affinities: { readonly attributeIds: readonly AttributeId[] };
}): Partial<Record<AttributeId, number>> {
  const [level] = CHARACTERS.rules.levels;
  const allocated: Partial<Record<AttributeId, number>> = {};
  let points = level?.attributePoints ?? 0;
  for (const id of new Set([...affinities.attributeIds, ...ATTRIBUTE_IDS])) {
    const free = Math.max(0, (level?.attributeMaximum ?? 0) - baseAttributes[id]);
    const spent = Math.min(points, free);
    if (spent > 0) allocated[id] = spent;
    points -= spent;
  }
  return allocated;
}

const startingInventory = (id: CharacterId) =>
  addDrachmas(
    acquireItems(
      createCharacterInventory(id),
      STARTING_ITEMS[id],
      { catalog: DIAGNOSTIC_RULES.items, capacity: DIAGNOSTIC_RULES.carryingCapacity },
      'all-or-nothing',
    ).inventory,
    STARTING_DRACHMAS,
  );
