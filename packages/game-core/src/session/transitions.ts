import type { InventoryFailure } from '../inventory/index.js';
import { spendPoints, type ExplorationTurns, type TurnTransition } from '../turns/index.js';
import type {
  CharacterAction,
  CommandAuthority,
  GameSession,
  SessionEvent,
  SessionRefusal,
  SessionSuccess,
  SessionTransition,
} from './types.js';

type SimpleReason = Exclude<SessionRefusal['reason'], 'inventory' | 'insufficient-points'>;

export const refuse = (reason: SimpleReason): SessionRefusal => ({ ok: false, reason });

export const refuseItems = (failures: readonly InventoryFailure[]): SessionRefusal => ({
  ok: false,
  reason: 'inventory',
  failures,
});

export const succeed = (
  session: GameSession,
  events: readonly SessionEvent[] = [],
): SessionSuccess => ({ ok: true, session, events });

/**
 * Runs steps, each on the result of the one before, and joins their events. The first refusal is the
 * result, and nothing of the steps before it remains. This is what makes a command that touches
 * several modules atomic.
 */
export function runSteps(
  session: GameSession,
  ...steps: readonly ((session: GameSession) => SessionTransition)[]
): SessionTransition {
  let result = succeed(session);
  for (const step of steps) {
    const next = step(result.session);
    if (!next.ok) return next;
    result = succeed(next.session, [...result.events, ...next.events]);
  }
  return result;
}

/**
 * Runs one command: checks who issued it and for which revision, and counts it if it succeeds. Every
 * command of every system goes through here once, with whatever it does as the step.
 */
export function runCommand<
  Result extends { readonly ok: true; readonly session: GameSession } | { readonly ok: false } =
    SessionTransition,
>(
  session: GameSession,
  { playerId, expectedRevision }: CommandAuthority,
  step: (session: GameSession) => Result,
): Result | SessionRefusal {
  if (!session.ownership.playerIds.includes(playerId)) return refuse('unknown-player');
  if (expectedRevision !== session.revision) return refuse('stale-command');
  const result = step(session);
  if (!result.ok) return result;
  return { ...result, session: { ...result.session, revision: session.revision + 1 } };
}

/**
 * The first step of whatever a character does: their player issued it, it is their turn, it has
 * started, and it is paid for. Also needed when it costs nothing.
 *
 * @throws RangeError when the cost is invalid.
 */
export function payForAction(
  session: GameSession,
  { playerId, characterId, cost = {} }: CharacterAction,
): SessionTransition {
  return (
    checkControl(session, playerId, characterId) ??
    changeTurns(session, (turns) => spendPoints(turns, characterId, cost))
  );
}

/** Internal. Null when the player controls the character. */
export function checkControl(
  { ownership }: GameSession,
  playerId: string,
  characterId: string,
): SessionRefusal | null {
  if (!Object.hasOwn(ownership.owners, characterId)) return refuse('unknown-character');
  return ownership.owners[characterId] === playerId ? null : refuse('not-controlled-by-player');
}

/** Internal. */
export function changeTurns(
  session: GameSession,
  change: (turns: ExplorationTurns) => TurnTransition<ExplorationTurns>,
): SessionTransition {
  if (session.turns.context !== 'exploration') return refuse('exploration-suspended');
  const result = change(session.turns);
  return result.ok ? succeed({ ...session, turns: result.state }, result.events) : result;
}

/** Internal. For identifiers from code, not from players. @throws RangeError when it is missing. */
export function ofCharacter<T>(values: Readonly<Record<string, T>>, characterId: string): T {
  const value = Object.hasOwn(values, characterId) ? values[characterId] : undefined;
  if (value === undefined) throw new RangeError(`Unknown character "${characterId}"`);
  return value;
}
