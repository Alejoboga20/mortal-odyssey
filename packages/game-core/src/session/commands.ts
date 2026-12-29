import type { HexCoordinate } from '../board/index.js';
import {
  CharacterError,
  deserializeOwnership,
  type CharacterId,
  type CharacterOwnership,
} from '../characters/index.js';
import type { ItemSelection, QuantityPolicy } from '../inventory/index.js';
import { restoreRandom } from '../random/index.js';
import {
  beginRound,
  endTurn,
  resumeExploration,
  startExplorationTurn,
  suspendExploration,
} from '../turns/index.js';
import {
  collectItems,
  depositInStorage,
  equip,
  giveDrachmas,
  giveItems,
  unequip,
  withdrawFromStorage,
} from './items.js';
import { characterStatistics } from './statistics.js';
import {
  changeTurns,
  checkControl,
  payForAction,
  refuse,
  runCommand,
  runSteps,
  succeed,
} from './transitions.js';
import type {
  CommandAuthority,
  GameSession,
  SessionRules,
  SessionSuccess,
  SessionTransition,
} from './types.js';
import { dropExpiredTraversalChanges, moveCharacter } from './world.js';

interface ByCharacter {
  /** Who acts. It must be their turn, except to start it. */
  readonly characterId: CharacterId;
}

/** What players can do while exploring. Plain data: an intention, never a result. */
export type SessionCommand =
  /** By any player. */
  | { readonly type: 'begin-round' }
  /** By any player, for now: who may hand over characters is an open decision. */
  | { readonly type: 'assign-characters'; readonly ownership: CharacterOwnership }
  | (ByCharacter & { readonly type: 'start-turn' | 'end-turn' })
  | (ByCharacter & { readonly type: 'move-character'; readonly destination: HexCoordinate })
  | (ByCharacter & {
      readonly type: 'collect-items';
      readonly cacheId: string;
      readonly policy: QuantityPolicy;
    })
  | (ByCharacter & {
      readonly type: 'give-items';
      readonly toCharacterId: CharacterId;
      readonly items: readonly ItemSelection[];
      readonly policy: QuantityPolicy;
    })
  | (ByCharacter & {
      readonly type: 'give-drachmas';
      readonly toCharacterId: CharacterId;
      readonly amount: number;
    })
  | (ByCharacter & {
      readonly type: 'deposit-items';
      readonly items: readonly ItemSelection[] | 'all-resources';
      readonly policy: QuantityPolicy;
    })
  | (ByCharacter & {
      readonly type: 'withdraw-items';
      readonly items: readonly ItemSelection[];
      readonly policy: QuantityPolicy;
    })
  | (ByCharacter & {
      readonly type: 'equip-item';
      readonly instanceId: string;
      readonly equipmentSlot: string;
    })
  | (ByCharacter & { readonly type: 'unequip-item'; readonly equipmentSlot: string });

/**
 * Carries out a command completely, or refuses it and changes nothing: no state, no points and no
 * random numbers.
 *
 * @throws RangeError when the command is malformed, such as a negative quantity or an unknown item.
 * Nothing changes then either.
 */
export const executeSessionCommand = (
  session: GameSession,
  command: SessionCommand,
  authority: CommandAuthority,
  rules: SessionRules,
): SessionTransition =>
  runCommand(session, authority, (current) => stepOf(current, command, authority.playerId, rules));

/** Puts exploration on hold for something else, such as a combat. Its commands are refused then. */
export function suspendSession(session: GameSession, reason: string): SessionTransition {
  if (session.turns.context !== 'exploration') return refuse('exploration-suspended');
  const { state, events } = suspendExploration(session.turns, reason);
  return succeed({ ...session, turns: state }, events);
}

/** Continues exactly where `suspendSession` was called. */
export function resumeSession(session: GameSession): SessionTransition {
  if (session.turns.context === 'exploration') return refuse('exploration-not-suspended');
  const { state, events } = resumeExploration(session.turns);
  return succeed({ ...session, turns: state }, events);
}

function stepOf(
  session: GameSession,
  command: SessionCommand,
  playerId: string,
  rules: SessionRules,
): SessionTransition {
  switch (command.type) {
    case 'begin-round':
      return runSteps(
        session,
        (current) => changeTurns(current, beginRound),
        dropExpiredTraversalChanges,
      );
    case 'assign-characters':
      return assignCharacters(session, command.ownership);
    case 'start-turn':
      return (
        checkControl(session, playerId, command.characterId) ??
        startTurn(session, command.characterId, rules)
      );
    case 'end-turn':
      return (
        checkControl(session, playerId, command.characterId) ??
        changeTurns(session, (turns) => endTurn(turns, command.characterId))
      );
    case 'move-character':
      return moveCharacter(
        session,
        { playerId, characterId: command.characterId },
        command.destination,
        rules,
      );
  }

  const { characterId } = command;
  const { actionCosts } = rules;
  const act = (action: number, step: (paid: GameSession) => SessionTransition) =>
    runSteps(
      session,
      (current) => payForAction(current, { playerId, characterId, cost: { action } }),
      step,
    );
  switch (command.type) {
    case 'collect-items':
      return act(actionCosts.collect, (paid) =>
        collectItems(paid, characterId, command.cacheId, command.policy, rules),
      );
    case 'give-items':
      return act(actionCosts.exchange, (paid) =>
        giveItems(paid, characterId, command.toCharacterId, command.items, command.policy, rules),
      );
    case 'give-drachmas':
      return act(actionCosts.exchange, (paid) =>
        giveDrachmas(paid, characterId, command.toCharacterId, command.amount),
      );
    case 'deposit-items':
      return act(actionCosts.storage, (paid) =>
        depositInStorage(paid, characterId, command.items, command.policy, rules),
      );
    case 'withdraw-items':
      return act(actionCosts.storage, (paid) =>
        withdrawFromStorage(paid, characterId, command.items, command.policy, rules),
      );
    case 'equip-item':
      return act(actionCosts.equipment, (paid) =>
        equip(paid, characterId, command.instanceId, command.equipmentSlot, rules),
      );
    case 'unequip-item':
      return act(actionCosts.equipment, (paid) =>
        unequip(paid, characterId, command.equipmentSlot, rules),
      );
    default:
      // The types rule this out, but a command can come from JSON.
      throw new RangeError(`Unknown command ${JSON.stringify(command satisfies never)}`);
  }
}

/** Rolls the movement of the turn. The generator is only kept if the turn starts. */
function startTurn(
  session: GameSession,
  characterId: CharacterId,
  rules: SessionRules,
): SessionTransition {
  const { movementModifier, actionModifier } = characterStatistics(session, characterId, rules);
  const random = restoreRandom(session.random.movement);
  const started = changeTurns(session, (turns) =>
    startExplorationTurn(
      turns,
      {
        participantId: characterId,
        config: rules.turn,
        movement: { modifiers: [{ source: 'character', amount: movementModifier }] },
        action: { modifiers: [{ source: 'character', amount: actionModifier }] },
      },
      random,
    ),
  );
  if (!started.ok) return started;
  return succeed(
    {
      ...started.session,
      random: { ...started.session.random, movement: random.serialize() },
    },
    started.events,
  );
}

/** Changes who controls whom, and nothing about the characters or their turns. */
function assignCharacters(
  session: GameSession,
  wanted: CharacterOwnership,
): SessionSuccess | ReturnType<typeof refuse> {
  try {
    const ownership = deserializeOwnership(
      session.party.characters.map(({ id }) => id),
      wanted,
    );
    return succeed({ ...session, ownership }, [{ type: 'ownership-changed', ownership }]);
  } catch (error) {
    if (error instanceof CharacterError) return refuse('invalid-ownership');
    throw error;
  }
}
