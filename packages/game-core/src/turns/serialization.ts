import { isRecord } from '../board/board.js';
import {
  MAX_DICE_COUNT,
  MAX_DICE_MODIFIER,
  MAX_DIE_SIDES,
  sumOf,
  type DiceRollResult,
} from '../dice/index.js';
import {
  checkedLimits,
  checkedModifiers,
  checkedRestrictions,
  resolve,
  totalOf,
  type PointAllocation,
  type PointRestriction,
  type TurnModifier,
} from './allocation.js';
import type { PointBudget } from './budgets.js';
import { EXPLORATION_PARTY_SIZE } from './exploration.js';
import type { InitiativeResult } from './initiative.js';
import {
  TURN_DATA_VERSION,
  type RunningTurns,
  type SuspendedExploration,
  type TurnPhase,
  type TurnSlot,
} from './types.js';
import { assertParticipantIds, checkedInteger, checkedText } from './validation.js';

type Data = Record<string, unknown>;

/**
 * Restores a state from parsed JSON, which is not trusted. The states are plain data, so
 * `JSON.stringify(state)` is all it takes to save one. Nothing is rolled again.
 *
 * @throws RangeError when the data is not a consistent state of a supported version.
 */
export function deserializeTurns(data: unknown): RunningTurns | SuspendedExploration {
  const state = record('turn data', data);
  if (state.context !== 'suspended-exploration') return runningTurns(state);
  const exploration = runningTurns(record('suspended turns', state.exploration));
  if (exploration.context !== 'exploration') return invalid('suspended turns');
  return {
    context: 'suspended-exploration',
    reason: checkedText('reason', state.reason),
    exploration,
  };
}

function runningTurns(data: Data): RunningTurns {
  if (data.version !== TURN_DATA_VERSION) {
    throw new RangeError(`Unsupported turn data version ${JSON.stringify(data.version)}`);
  }
  const { context } = data;
  if (context !== 'exploration' && context !== 'combat') return invalid('context');
  const participants = list('participants', data.participants).map(slot);
  assertParticipantIds(participants.map(({ participantId }) => participantId));
  const phase = turnPhase(record('phase', data.phase), participants, context);
  const isBetweenRounds = phase.status === 'between-rounds';
  const round = count('round', data.round, isBetweenRounds ? 0 : 1);
  const completed = isBetweenRounds ? round : round - 1;
  const clock = record('clock', data.clock);
  const elapsedRounds = count('elapsed rounds', clock.elapsedRounds, completed);
  const shared = { version: TURN_DATA_VERSION, participants, round, phase } as const;

  if (context === 'exploration') {
    if (clock.kind !== 'world') return invalid('clock');
    if (participants.length !== EXPLORATION_PARTY_SIZE) return invalid('number of characters');
    return { ...shared, context, clock: { kind: 'world', elapsedRounds } };
  }
  // Only the world clock can advance without rounds.
  if (clock.kind !== 'combat' || elapsedRounds !== completed) return invalid('clock');
  const initiative = initiativeResult(record('initiative', data.initiative));
  const isSameOrder =
    participants.length > 0 &&
    participants.length === initiative.entries.length &&
    participants.every(
      ({ participantId }, index) => initiative.entries[index]?.participantId === participantId,
    );
  if (!isSameOrder) return invalid('initiative order');
  return { ...shared, context, clock: { kind: 'combat', elapsedRounds }, initiative };
}

function slot(data: unknown): TurnSlot {
  const { participantId, eligible } = record('participant', data);
  if (typeof eligible !== 'boolean') return invalid('eligibility');
  return { participantId: checkedText('participant identifier', participantId), eligible };
}

function turnPhase(
  data: Data,
  participants: readonly TurnSlot[],
  context: RunningTurns['context'],
): TurnPhase {
  const { status } = data;
  if (status === 'between-rounds') return { status };
  const current = participants.find(({ participantId }) => participantId === data.participantId);
  if (!current) return invalid('current participant');
  const { participantId, eligible } = current;
  if (status === 'awaiting-turn') {
    return eligible ? { status, participantId } : invalid('current participant');
  }
  if (status !== 'turn-active') return invalid('phase');

  const allocations = record('allocations', data.allocations);
  const movement = allocation(record('movement allocation', allocations.movement));
  const action = allocation(record('action allocation', allocations.action));
  const isRolled = movement.roll !== null;
  if (isRolled !== (context === 'exploration') || action.roll) return invalid('allocation');
  const budgets = record('budgets', data.budgets);
  return {
    status,
    participantId,
    budgets: {
      movement: budget(record('movement budget', budgets.movement), movement),
      action: budget(record('action budget', budgets.action), action),
    },
    allocations: { movement, action },
  };
}

function budget(data: Data, { points }: PointAllocation): PointBudget {
  // Points granted during the turn only increase the capacity.
  const capacity = count('capacity', data.capacity, points);
  return { capacity, remaining: checkedInteger('remaining points', data.remaining, 0, capacity) };
}

function allocation(data: Data): PointAllocation {
  const roll = data.roll === null ? null : diceRoll(record('roll', data.roll));
  const base = roll?.total ?? checkedInteger('fixed points', data.base, 0);
  const result = resolve({
    policyId: checkedText('policy identifier', data.policyId),
    roll,
    base,
    modifiers: modifiers(data.modifiers),
    limits: checkedLimits(record('limits', data.limits)),
    restrictions: checkedRestrictions(
      records('restrictions', data.restrictions) as unknown as PointRestriction[],
    ),
  });
  return data.base === base && data.points === result.points ? result : invalid('allocation');
}

function initiativeResult(data: Data): InitiativeResult {
  const entries = records('initiative entries', data.entries).map((entry) => {
    const roll = diceRoll(record('roll', entry.roll));
    const applied = modifiers(entry.modifiers);
    const total = roll.total + totalOf(applied);
    if (entry.total !== total) return invalid('initiative total');
    const participantId = checkedText('participant identifier', entry.participantId);
    return { participantId, roll, modifiers: applied, total };
  });
  const isSorted = entries.every(
    ({ total }, index) => total <= (entries[index - 1]?.total ?? total),
  );
  if (!isSorted) return invalid('initiative order');
  return { policyId: checkedText('policy identifier', data.policyId), entries };
}

function diceRoll(data: Data): DiceRollResult {
  const sides = checkedInteger('sides', data.sides, 1, MAX_DIE_SIDES);
  const rolls = list('rolls', data.rolls).map((roll) => checkedInteger('die', roll, 1, sides));
  const modifier = checkedInteger(
    'dice modifier',
    data.modifier,
    -MAX_DICE_MODIFIER,
    MAX_DICE_MODIFIER,
  );
  const subtotal = sumOf(rolls);
  const total = subtotal + modifier;
  const isConsistent =
    data.count === checkedInteger('number of dice', rolls.length, 1, MAX_DICE_COUNT) &&
    data.subtotal === subtotal &&
    data.total === total;
  if (!isConsistent) return invalid('roll');
  return { count: rolls.length, sides, rolls, subtotal, modifier, total };
}

const modifiers = (data: unknown): TurnModifier[] =>
  checkedModifiers(records('modifiers', data) as unknown as TurnModifier[]);

const count = (name: string, value: unknown, min: number): number =>
  checkedInteger(name, value, min, Number.MAX_SAFE_INTEGER);

function record(name: string, value: unknown): Data {
  return isRecord(value) ? value : invalid(name);
}

function list(name: string, value: unknown): unknown[] {
  return Array.isArray(value) ? Array.from<unknown>(value) : invalid(name);
}

const records = (name: string, value: unknown): Data[] =>
  list(name, value).map((item) => record(name, item));

function invalid(name: string): never {
  throw new RangeError(`Invalid turn data: ${name}`);
}
