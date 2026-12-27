import { describe, expect, it } from 'vitest';

import {
  BINARY_OUTCOME_POLICY,
  type CheckOutcome,
  evaluateSkillCheck,
  type OutcomePolicy,
  PROVISIONAL_D20_OUTCOME_POLICY,
  supportedOutcomes,
} from '../../src/index.js';
import { attribute, cautiousPolicy, EXAMPLES, repairBridge } from './examples.js';

const FACES = Array.from({ length: 20 }, (_, index) => index + 1);
const LETTERS: Record<CheckOutcome, string> = {
  'critical-failure': 'F',
  failure: 'f',
  'partial-success': 'p',
  success: 's',
  'critical-success': 'S',
};

/** One letter per face, from 1 to 20. */
function outcomes(policy: OutcomePolicy, modifier: number, difficulty: number): string {
  const modifiers = [attribute('any', modifier)];
  return FACES.map(
    (roll) =>
      LETTERS[evaluateSkillCheck({ ...repairBridge, policy, modifiers, difficulty }, roll).outcome],
  ).join('');
}

describe('evaluateSkillCheck', () => {
  it('explains the example of the design document', () => {
    expect(evaluateSkillCheck(repairBridge, 11)).toEqual({
      checkId: 'example.repair-bridge',
      dice: { count: 1, sides: 20, rolls: [11], subtotal: 11, modifier: 0, total: 11 },
      naturalRoll: 11,
      modifiers: {
        stacking: 'additive',
        entries: repairBridge.modifiers,
        attribute: 1,
        skill: 4,
        additional: 2,
        total: 7,
      },
      total: 18,
      difficulty: 15,
      margin: 3,
      outcome: 'success',
      decidedBy: 'total',
      policy: PROVISIONAL_D20_OUTCOME_POLICY,
    });
  });

  // Every face of the die, for representative policies.
  it.each<[string, OutcomePolicy, number, number, string]>([
    ['binary', BINARY_OUTCOME_POLICY, 7, 15, 'fffffffsssssssssssss'],
    ['binary, negative modifier', BINARY_OUTCOME_POLICY, -3, 15, 'fffffffffffffffffsss'],
    ['binary, certain', BINARY_OUTCOME_POLICY, 7, 5, 'ssssssssssssssssssss'],
    ['binary, impossible', BINARY_OUTCOME_POLICY, 0, 21, 'ffffffffffffffffffff'],
    ['provisional', PROVISIONAL_D20_OUTCOME_POLICY, 7, 15, 'FfffpppssssssssssssS'],
    ['provisional, certain by total', PROVISIONAL_D20_OUTCOME_POLICY, 7, 5, 'FssssssssssssssssssS'],
    ['provisional, high difficulty', PROVISIONAL_D20_OUTCOME_POLICY, 0, 40, 'FffffffffffffffffffS'],
    ['qualifying', cautiousPolicy, 2, 12, 'FFfffffppsssssssssSS'],
    // 1 and 2 are not failures by total, so they are not critical.
    ['qualifying, low difficulty', cautiousPolicy, 2, 5, 'ppssssssssssssssssSS'],
    // 19 and 20 fall short, so they are not critical.
    ['qualifying, high difficulty', cautiousPolicy, 0, 21, 'FFffffffffffffffffpp'],
    [
      'wide criticals',
      {
        id: 'wide',
        criticalFailure: { naturalAtMost: 3, condition: 'always' },
        partialSuccess: null,
        criticalSuccess: { naturalAtLeast: 18, condition: 'always' },
      },
      0,
      10,
      'FFFffffffssssssssSSS',
    ],
    [
      'only a critical failure',
      { ...BINARY_OUTCOME_POLICY, criticalFailure: { naturalAtMost: 1, condition: 'always' } },
      0,
      10,
      'Fffffffffsssssssssss',
    ],
    [
      'wider partial range',
      { ...BINARY_OUTCOME_POLICY, partialSuccess: { maxShortfall: 5 } },
      0,
      10,
      'ffffpppppsssssssssss',
    ],
  ])('classifies every roll: %s', (_, policy, modifier, difficulty, expected) => {
    expect(outcomes(policy, modifier, difficulty)).toBe(expected);
  });

  it('says whether the natural roll decided', () => {
    const decidedBy = (roll: number, difficulty: number) =>
      evaluateSkillCheck({ ...repairBridge, difficulty }, roll).decidedBy;
    expect(decidedBy(1, 5)).toBe('natural-roll');
    expect(decidedBy(20, 15)).toBe('natural-roll');
    expect(decidedBy(2, 5)).toBe('total');
  });

  it('keeps a negative total', () => {
    const modifiers = [attribute('any', -10)];
    const result = evaluateSkillCheck({ ...repairBridge, modifiers }, 4);
    expect(result).toMatchObject({ total: -6, margin: -21, outcome: 'failure' });
  });

  it('accepts other dice', () => {
    const result = evaluateSkillCheck(
      {
        ...repairBridge,
        dice: { count: 1, sides: 100 },
        difficulty: 60,
        policy: BINARY_OUTCOME_POLICY,
      },
      53,
    );
    expect(result).toMatchObject({ total: 60, outcome: 'success' });
  });

  it.each([0, 21, -1, 10.5, Number.NaN])('rejects a natural roll of %d', (roll) => {
    expect(() => evaluateSkillCheck(repairBridge, roll)).toThrow(RangeError);
  });
});

describe('supportedOutcomes', () => {
  it('follows the rules that exist', () => {
    expect(supportedOutcomes(BINARY_OUTCOME_POLICY)).toEqual(['failure', 'success']);
    expect(supportedOutcomes(PROVISIONAL_D20_OUTCOME_POLICY)).toEqual([
      'critical-failure',
      'failure',
      'partial-success',
      'success',
      'critical-success',
    ]);
  });

  it.each(EXAMPLES)('covers every outcome of $checkId', (example) => {
    // Every difficulty around the reachable totals, so that each rule comes into play.
    for (let difficulty = -10; difficulty <= 40; difficulty++) {
      for (const roll of FACES) {
        const { outcome } = evaluateSkillCheck({ ...example, difficulty }, roll);
        expect(supportedOutcomes(example.policy)).toContain(outcome);
      }
    }
  });
});
