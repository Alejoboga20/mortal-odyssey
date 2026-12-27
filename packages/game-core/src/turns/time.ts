import { checkedInteger } from './validation.js';

export type ClockKind = 'world' | 'combat';

/** Logical time, counted in completed rounds. It never reads a real clock. */
export interface RoundClock<Kind extends ClockKind = ClockKind> {
  readonly kind: Kind;
  readonly elapsedRounds: number;
}

export type WorldClock = RoundClock<'world'>;
/** Belongs to one combat and starts at 0 in each. */
export type CombatClock = RoundClock<'combat'>;

/** A number of rounds on one clock. Plain data for whoever needs to know when something ends. */
export interface RoundDuration<Kind extends ClockKind = ClockKind> {
  readonly clock: Kind;
  /** `elapsedRounds` when it began. */
  readonly startedAt: number;
  readonly rounds: number;
}

/** @throws RangeError unless `rounds` is a positive integer. */
export function startDuration<Kind extends ClockKind>(
  clock: RoundClock<Kind>,
  rounds: number,
): RoundDuration<Kind> {
  return {
    clock: clock.kind,
    startedAt: clock.elapsedRounds,
    rounds: checkedInteger('number of rounds', rounds, 1),
  };
}

/**
 * How many more rounds must be completed. 0 once the duration is over.
 *
 * @throws RangeError when the clock is of another kind or earlier than the start.
 */
export function remainingRounds<Kind extends ClockKind>(
  duration: RoundDuration<Kind>,
  clock: RoundClock<NoInfer<Kind>>,
): number {
  if (duration.clock !== clock.kind) {
    throw new RangeError(`A ${duration.clock} duration cannot use the ${clock.kind} clock`);
  }
  const elapsed = clock.elapsedRounds - duration.startedAt;
  if (elapsed < 0) throw new RangeError('The clock is earlier than the start of the duration');
  return Math.max(0, duration.rounds - elapsed);
}
