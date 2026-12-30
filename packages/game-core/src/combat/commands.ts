import type { HexCoordinate } from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import { runCommand, type CommandAuthority, type GameSession } from '../session/index.js';
import { checkControl } from '../session/transitions.js';
import { moveCombatant, useCombatAbility } from './actions.js';
import { advanceEnemy } from './behavior.js';
import { beginCombatRound, endCombatantTurn, startCombatantTurn } from './lifecycle.js';
import { refuseCombat } from './targeting.js';
import type { CombatContext, CombatState, CombatTransition } from './types.js';

interface ByCharacter {
  /** Who acts. It must be their turn. */
  readonly characterId: CharacterId;
}

/** What players can do in a combat. Plain data: an intention, never a result. */
export type CombatCommand =
  /** By any player, as while exploring. */
  | { readonly type: 'begin-round' }
  /** Lets the enemy whose turn it is do one thing. By any player: nobody controls enemies. */
  | { readonly type: 'advance-enemy' }
  | (ByCharacter & { readonly type: 'start-turn' | 'end-turn' })
  | (ByCharacter & { readonly type: 'move'; readonly destination: HexCoordinate })
  | (ByCharacter & {
      readonly type: 'use-ability';
      readonly abilityId: string;
      /** The chosen hexagon. Ignored by abilities that are for oneself. */
      readonly target: HexCoordinate;
      readonly featureId?: string;
    });

/**
 * Carries out a command completely, or refuses it and changes nothing: no state, no points and no
 * random numbers. Raises the revision of the session by one.
 *
 * @throws RangeError when the command is malformed. Nothing changes then either.
 */
export const executeCombatCommand = (
  session: GameSession,
  state: CombatState,
  command: CombatCommand,
  authority: CommandAuthority,
  context: CombatContext,
): CombatTransition =>
  runCommand<CombatTransition>(session, authority, (current) =>
    stepOf(current, state, command, authority.playerId, context),
  );

function stepOf(
  session: GameSession,
  state: CombatState,
  command: CombatCommand,
  playerId: string,
  context: CombatContext,
): CombatTransition {
  if (state.outcome) return refuseCombat('combat-over');
  if (command.type === 'begin-round') return beginCombatRound(session, state, context);
  if (command.type === 'advance-enemy') return advanceEnemy(session, state, context);

  const { characterId } = command;
  const refusal = checkControl(session, playerId, characterId);
  if (refusal) return refusal;
  if (!state.characterIds.includes(characterId)) return refuseCombat('unknown-participant');
  switch (command.type) {
    case 'start-turn':
      return startCombatantTurn(session, state, characterId, context);
    case 'end-turn':
      return endCombatantTurn(session, state, characterId, context);
    case 'move':
      return moveCombatant(
        session,
        state,
        { participantId: characterId, destination: command.destination },
        context,
      );
    case 'use-ability': {
      const { abilityId, target, featureId } = command;
      return useCombatAbility(
        session,
        state,
        {
          participantId: characterId,
          abilityId,
          target,
          ...(featureId !== undefined && { featureId }),
        },
        context,
      );
    }
    default:
      // The types rule this out, but a command can come from JSON.
      throw new RangeError(`Unknown command ${JSON.stringify(command satisfies never)}`);
  }
}
