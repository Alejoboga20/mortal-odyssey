import {
  CHECK_OUTCOMES,
  type CheckOutcome,
  type CriticalCondition,
  type OutcomePolicy,
  type SkillCheckResult,
} from './types.js';
import { MAX_CHECK_VALUE, readInteger, readObject, readOneOf, readText } from './validation.js';

const CRITICAL_CONDITIONS: readonly CriticalCondition[] = ['always', 'with-qualifying-total'];

/** Success or failure, by the total alone. */
export const BINARY_OUTCOME_POLICY: OutcomePolicy = Object.freeze({
  id: 'binary',
  criticalFailure: null,
  partialSuccess: null,
  criticalSuccess: null,
});

/**
 * The illustrative D20 model of section 08 of the Game Design Document. PROVISIONAL: its numbers
 * await playtesting. Nothing uses it unless a specification names it.
 */
export const PROVISIONAL_D20_OUTCOME_POLICY: OutcomePolicy = Object.freeze({
  id: 'provisional-d20',
  criticalFailure: Object.freeze({ naturalAtMost: 1, condition: 'always' }),
  partialSuccess: Object.freeze({ maxShortfall: 3 }),
  criticalSuccess: Object.freeze({ naturalAtLeast: 20, condition: 'always' }),
});

/** The outcomes that a policy can produce, from worst to best. */
export function supportedOutcomes(policy: OutcomePolicy): readonly CheckOutcome[] {
  const disabled = new Set<CheckOutcome>();
  if (!policy.criticalFailure) disabled.add('critical-failure');
  if (!policy.partialSuccess) disabled.add('partial-success');
  if (!policy.criticalSuccess) disabled.add('critical-success');
  return Object.freeze(CHECK_OUTCOMES.filter((outcome) => !disabled.has(outcome)));
}

/**
 * Internal. The only place that decides an outcome, for rolls and for probabilities. Needs a
 * validated policy.
 */
export function classify(
  policy: OutcomePolicy,
  naturalRoll: number,
  margin: number,
): Pick<SkillCheckResult, 'outcome' | 'decidedBy'> {
  const byTotal = classifyMargin(policy, margin);
  const { criticalFailure, criticalSuccess } = policy;

  // The ranges of the two rules never overlap, so their order does not matter.
  if (
    criticalFailure &&
    naturalRoll <= criticalFailure.naturalAtMost &&
    (criticalFailure.condition === 'always' || byTotal === 'failure')
  ) {
    return { outcome: 'critical-failure', decidedBy: 'natural-roll' };
  }
  if (
    criticalSuccess &&
    naturalRoll >= criticalSuccess.naturalAtLeast &&
    (criticalSuccess.condition === 'always' || byTotal === 'success')
  ) {
    return { outcome: 'critical-success', decidedBy: 'natural-roll' };
  }
  return { outcome: byTotal, decidedBy: 'total' };
}

function classifyMargin({ partialSuccess }: OutcomePolicy, margin: number): CheckOutcome {
  if (margin >= 0) return 'success';
  return partialSuccess && margin >= -partialSuccess.maxShortfall ? 'partial-success' : 'failure';
}

/** Internal. A frozen copy, checked against the die it will be used with. */
export function parsePolicy(data: unknown, sides: number): OutcomePolicy {
  const policy = readObject('An outcome policy', data);
  const id = readText('Outcome policy id', policy.id);

  const criticalFailure = readRule('criticalFailure', policy.criticalFailure, (rule) => ({
    // A rule that covers no face, or all of them, is a mistake: null disables it.
    naturalAtMost: readInteger('naturalAtMost', rule.naturalAtMost, 1, sides - 1),
    condition: readOneOf('criticalFailure condition', rule.condition, CRITICAL_CONDITIONS),
  }));
  const partialSuccess = readRule('partialSuccess', policy.partialSuccess, (rule) => ({
    maxShortfall: readInteger('maxShortfall', rule.maxShortfall, 1, MAX_CHECK_VALUE),
  }));
  const criticalSuccess = readRule('criticalSuccess', policy.criticalSuccess, (rule) => ({
    naturalAtLeast: readInteger('naturalAtLeast', rule.naturalAtLeast, 2, sides),
    condition: readOneOf('criticalSuccess condition', rule.condition, CRITICAL_CONDITIONS),
  }));

  if (
    criticalFailure &&
    criticalSuccess &&
    criticalFailure.naturalAtMost >= criticalSuccess.naturalAtLeast
  ) {
    throw new RangeError(
      `Critical failure (up to ${criticalFailure.naturalAtMost}) and critical success ` +
        `(from ${criticalSuccess.naturalAtLeast}) must not share a natural roll`,
    );
  }
  return Object.freeze({ id, criticalFailure, partialSuccess, criticalSuccess });
}

/** Null disables a rule. A missing one is rejected, since it is more likely a mistake. */
function readRule<T extends object>(
  name: string,
  data: unknown,
  read: (rule: Record<string, unknown>) => T,
): Readonly<T> | null {
  if (data === null) return null;
  return Object.freeze(read(readObject(`Outcome policy rule ${name} (or null)`, data)));
}
