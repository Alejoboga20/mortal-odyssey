import type { Cause, IntegrationRequest } from '../integration/index.js';
import { worldClock, type GameSession } from '../session/index.js';
import { remainingRounds, startDuration } from '../turns/index.js';
import { getDeity, wrathParts, type DivineCatalog } from './catalog.js';
import type { WrathDefinition, WrathPart } from './definitions.js';
import { requestConsequences } from './consequences.js';
import { takeCause, unchanged } from './state.js';
import type {
  DivineEvent,
  DivineState,
  DivineSuccess,
  DivineWrath,
  TempleAllegiance,
} from './types.js';
import { invalid } from './validation.js';

/** The cause of everything that a wrath asked for. */
export const wrathCause = ({ id }: Pick<DivineWrath, 'id'>): Cause => ({ system: 'divine', id });

/** The wraths that are not over yet, from old to new. */
export function activeWraths(state: DivineState, session: GameSession): readonly DivineWrath[] {
  const clock = worldClock(session);
  return state.wraths.filter(({ duration }) => remainingRounds(duration, clock) > 0);
}

/** Internal. @throws RangeError when the god has none. */
export const wrathDefinition = (
  catalog: DivineCatalog,
  { deityId }: Pick<DivineWrath, 'deityId'>,
): WrathDefinition => getDeity(catalog, deityId).wrath ?? invalid('wrath', `"${deityId}" has none`);

/** Internal. The parts that have not been appeased. */
export const remainingParts = (catalog: DivineCatalog, wrath: DivineWrath): readonly WrathPart[] =>
  wrathParts(wrathDefinition(catalog, wrath)).filter((part) => !wrath.endedParts.includes(part));

/** Internal. What follows when a god loses their temple. Nothing for gods without a wrath. */
export function startWrath(
  state: DivineState,
  session: GameSession,
  catalog: DivineCatalog,
  { deityId, buildingId }: TempleAllegiance,
): DivineSuccess {
  const definition = getDeity(catalog, deityId).wrath;
  if (!definition) return unchanged(session, state);

  const replaced =
    definition.whenRepeated === 'replace'
      ? activeWraths(state, session).filter((wrath) => wrath.deityId === deityId)
      : [];
  const { id, state: numbered } = takeCause(state, 'wrath');
  const wrath: DivineWrath = {
    id,
    deityId,
    buildingId,
    duration: startDuration(worldClock(session), definition.rounds),
    endedParts: [],
  };
  const { requests, random } = requestConsequences(session, state.random, {
    consequences: definition.consequences,
    causeId: id,
    characterIds: session.party.characters.map((character) => character.id),
    origin: session.settlement,
  });
  return {
    ok: true,
    session,
    state: {
      ...numbered,
      random,
      wraths: [...state.wraths.filter((each) => !replaced.includes(each)), wrath],
    },
    events: [
      ...replaced.map((each): DivineEvent => ({
        type: 'wrath-ended',
        wrathId: each.id,
        deityId,
        reason: 'replaced',
      })),
      { type: 'wrath-started', wrath },
    ],
    requests: [
      ...replaced.flatMap((each) =>
        endRequests(each, remainingParts(catalog, each), wrathCause(wrath)),
      ),
      ...requests,
    ],
  };
}

/** Internal. Ends parts of one wrath, by its own cause, so that no other wrath is touched. */
export function endWrathParts(
  state: DivineState,
  session: GameSession,
  catalog: DivineCatalog,
  wrath: DivineWrath,
  parts: readonly WrathPart[],
  cause: Cause,
): DivineSuccess {
  const remaining = remainingParts(catalog, wrath);
  const ended = remaining.filter((part) => parts.includes(part));
  if (ended.length === 0) return unchanged(session, state);
  const isOver = ended.length === remaining.length;
  const { id: wrathId, deityId } = wrath;
  return {
    ok: true,
    session,
    state: {
      ...state,
      wraths: state.wraths.flatMap((each) => {
        if (each.id !== wrathId) return [each];
        return isOver ? [] : [{ ...each, endedParts: [...each.endedParts, ...ended] }];
      }),
    },
    events: [
      isOver
        ? { type: 'wrath-ended', wrathId, deityId, reason: 'appeased' }
        : { type: 'wrath-mitigated', wrathId, deityId, parts: ended },
    ],
    requests: endRequests(wrath, ended, cause),
  };
}

/**
 * Internal. Forgets wraths that are over. Asks for nothing: effects and traversal changes have the
 * same clock and end by themselves.
 */
export function forgetExpiredWraths(state: DivineState, session: GameSession): DivineSuccess {
  const active = activeWraths(state, session);
  if (active.length === state.wraths.length) return unchanged(session, state);
  return {
    ...unchanged(session, { ...state, wraths: active }),
    events: state.wraths
      .filter((wrath) => !active.includes(wrath))
      .map(({ id: wrathId, deityId }) => ({
        type: 'wrath-ended',
        wrathId,
        deityId,
        reason: 'expired',
      })),
  };
}

/** Costs need no request: they are only a projection of the state. */
function endRequests(
  wrath: DivineWrath,
  parts: readonly WrathPart[],
  cause: Cause,
): readonly IntegrationRequest[] {
  const ofWrath = wrathCause(wrath);
  const requests: IntegrationRequest[] = [];
  if (parts.includes('effects')) {
    requests.push({ type: 'remove-effects', select: { by: 'cause', cause: ofWrath }, cause });
  }
  if (parts.includes('traversal')) {
    requests.push({ type: 'end-traversal-changes', cause: ofWrath });
  }
  return requests;
}
