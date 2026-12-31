import { discoverRadius, hexEquals, type HexCoordinate } from '../board/index.js';
import {
  applyLevelMilestone,
  partyLevel,
  type CharacterId,
  type MilestoneId,
} from '../characters/index.js';
import { advanceWorldClock, endTurn, setEligibility, type TurnSlot } from '../turns/index.js';
import { changeTurns, ofCharacter, runSteps, succeed } from './transitions.js';
import type { GameSession, SessionRules, SessionSuccess, SessionTransition } from './types.js';
import { updateVisibility } from './world.js';

/*
 * Steps for whoever coordinates several systems. No command of a player leads here directly: they
 * carry out what another system decided about something that the session owns.
 */

/**
 * Brings the turns of exploration up to date with who can go on, which the effects system knows.
 * Whoever loses eligibility in their own turn ends it, because they could not do so themselves. As in
 * `setEligibility`, passing on a turn can complete a round.
 *
 * Refused while exploration is suspended: call it after `resumeSession`.
 */
export const setSessionEligibility = (
  session: GameSession,
  slots: readonly TurnSlot[],
): SessionTransition =>
  runSteps(
    session,
    (current) => changeTurns(current, (turns) => setEligibility(turns, slots)),
    (current) => {
      const { turns } = current;
      if (turns.context !== 'exploration' || turns.phase.status !== 'turn-active') {
        return succeed(current);
      }
      const { participantId } = turns.phase;
      const isOut = turns.participants.some(
        (slot) => slot.participantId === participantId && !slot.eligible,
      );
      return isOut
        ? changeTurns(current, (running) => endTurn(running, participantId))
        : succeed(current);
    },
  );

/**
 * Raises the level of the party for a milestone of the main narrative. The same milestone again, or
 * one after the highest level, changes nothing: neither may undo the command that reached it.
 */
export function raisePartyLevel(
  session: GameSession,
  milestoneId: MilestoneId,
  { characters: catalog }: SessionRules,
): SessionSuccess {
  const { party } = session;
  const isHighest = partyLevel(party) >= catalog.rules.levels.length;
  if (isHighest || party.milestoneIds.includes(milestoneId)) return succeed(session);
  const raised = applyLevelMilestone(catalog, party, milestoneId);
  return succeed({ ...session, party: raised }, [
    { type: 'party-level-raised', milestoneId, level: partyLevel(raised) },
  ]);
}

/**
 * Puts a character on another tile without walking there: no turn, no points and no way. When that
 * happens is a decision of the caller.
 *
 * @param change.reason For the event. Nothing reads it.
 */
export function relocateCharacter(
  session: GameSession,
  {
    characterId,
    destination,
    reason,
  }: {
    readonly characterId: CharacterId;
    readonly destination: HexCoordinate;
    readonly reason: string;
  },
  rules: SessionRules,
): SessionSuccess {
  const from = ofCharacter(session.positions, characterId);
  if (hexEquals(from, destination)) return succeed(session);
  const moved: GameSession = {
    ...session,
    positions: { ...session.positions, [characterId]: destination },
    exploration: discoverRadius(session.exploration, session.board, destination, rules.sightRadius),
  };
  return succeed(updateVisibility(moved, rules), [
    { type: 'character-relocated', characterId, from, to: destination, reason },
  ]);
}

/** Lets rounds of the world pass without exploring them. Refused while exploration is suspended. */
export const passWorldRounds = (
  session: GameSession,
  rounds: number,
  reason: string,
): SessionTransition => changeTurns(session, (turns) => advanceWorldClock(turns, rounds, reason));
