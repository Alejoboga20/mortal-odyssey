import type {
  ChangeHealthRequest,
  ChangeTraversalRequest,
  EndTraversalChangesRequest,
} from '../integration/index.js';
import { changeHealth } from './statistics.js';
import type { GameSession, SessionRules, SessionSuccess } from './types.js';
import { changeTraversal, endTraversalChanges } from './world.js';

/** The requests that ask for something that the session owns. */
export type SessionRequest =
  ChangeTraversalRequest | EndTraversalChangesRequest | ChangeHealthRequest;

/**
 * Carries out a request of another system.
 *
 * @throws RangeError when it names something that does not exist, or the health of an enemy, which
 * belongs to combat.
 */
export function applySessionRequest(
  session: GameSession,
  request: SessionRequest,
  rules: SessionRules,
): SessionSuccess {
  switch (request.type) {
    case 'change-traversal':
      return changeTraversal(session, request);
    case 'end-traversal-changes':
      return endTraversalChanges(session, request.cause);
    case 'change-health': {
      const { subject, amount, cause } = request;
      if (subject.kind !== 'character') {
        throw new RangeError('The session does not own the health of enemies');
      }
      const reason = `${cause.system}:${cause.id}`;
      return changeHealth(session, { characterId: subject.characterId, amount, reason }, rules);
    }
  }
}
