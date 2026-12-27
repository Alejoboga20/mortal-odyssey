import {
  beginRound,
  createCombatTurns,
  createExplorationTurns,
  createRandom,
  currentParticipant,
  endTurn,
  startCombatTurn,
  startExplorationTurn,
  type CombatParticipant,
  type CombatTurnConfig,
  type CombatTurns,
  type ExplorationTurnConfig,
  type ExplorationTurns,
  type RandomSource,
  type RunningTurns,
  type TurnSuccess,
  type TurnTransition,
} from '../../src/index.js';

// Arbitrary values, different from the provisional ones: the engine must not depend on those.
export const EXPLORATION: ExplorationTurnConfig = {
  movement: { id: 'test-movement', dice: { count: 2, sides: 6 } },
  action: { id: 'test-action', points: 4 },
};
export const COMBAT: CombatTurnConfig = {
  movement: { id: 'test-combat-movement', points: 5 },
  action: { id: 'test-combat-action', points: 1 },
};
export const INITIATIVE = { id: 'test-initiative', dice: { count: 1, sides: 20 } };

export const PARTY = ['ana', 'bruno', 'carla', 'dario'];
export const slots = (ids: readonly string[], ineligible: readonly string[] = []) =>
  ids.map((participantId) => ({ participantId, eligible: !ineligible.includes(participantId) }));

/** The success, or a failure of the test. */
export function done<State>(transition: TurnTransition<State>): TurnSuccess<State> {
  if (!transition.ok) throw new Error(`Rejected: ${transition.reason}`);
  return transition;
}

export const newRound = (ineligible: readonly string[] = []): ExplorationTurns =>
  done(beginRound(createExplorationTurns(slots(PARTY, ineligible)))).state;

export const start = (
  state: ExplorationTurns,
  participantId: string,
  random: RandomSource = createRandom('turns'),
) => startExplorationTurn(state, { participantId, config: EXPLORATION }, random);

export const startedTurn = (): ExplorationTurns => done(start(newRound(), 'ana')).state;

export const newCombat = (participants: readonly CombatParticipant[], seed = 'combat') =>
  createCombatTurns(participants, INITIATIVE, createRandom(seed)).state;

/** Starts and ends every turn of the current round. Returns who took part, in order. */
export function playRound<State extends RunningTurns>(
  state: State,
  startCurrent: (state: State, participantId: string) => TurnTransition<State>,
): { state: State; acted: string[] } {
  const acted: string[] = [];
  let current = done(beginRound(state)).state;
  for (let id = currentParticipant(current); id; id = currentParticipant(current)) {
    current = done(endTurn(done(startCurrent(current, id)).state, id)).state;
    acted.push(id);
  }
  return { state: current, acted };
}

export const playCombatRound = (state: CombatTurns) =>
  playRound(state, (current, participantId) =>
    startCombatTurn(current, { participantId, config: COMBAT }),
  );
