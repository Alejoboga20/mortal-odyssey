import { describe, expect, it } from 'vitest';

import {
  aggregateCheckModifiers,
  calculateOutcomeProbabilities,
  createRandom,
  evaluateSkillCheck,
  MAX_CHECK_MODIFIERS,
  MAX_CHECK_VALUE,
  MAX_DIE_SIDES,
  parseSkillCheckSpecification,
  resolveSkillCheck,
} from '../../src/index.js';
import { attribute, cautiousPolicy, EXAMPLES, repairBridge } from './examples.js';

const withPolicy = (changes: object) => ({ policy: { ...cautiousPolicy, ...changes } });
const withModifier = (changes: object) => ({
  modifiers: [{ ...attribute('intellect', 1), ...changes }],
});

const INVALID: [string, object, typeof RangeError | typeof TypeError][] = [
  ['an empty id', { checkId: '' }, TypeError],
  ['a missing id', { checkId: undefined }, TypeError],

  ['no dice', { dice: null }, TypeError],
  ['two dice', { dice: { count: 2, sides: 6 } }, RangeError],
  ['no die in the dice', { dice: { count: 0, sides: 20 } }, RangeError],
  ['a die with one side', { dice: { count: 1, sides: 1 } }, RangeError],
  ['a fractional die', { dice: { count: 1, sides: 20.5 } }, RangeError],
  ['a huge die', { dice: { count: 1, sides: MAX_DIE_SIDES + 1 } }, RangeError],
  ['a hidden dice modifier', { dice: { count: 1, sides: 20, modifier: 2 } }, RangeError],

  ['a fractional difficulty', { difficulty: 12.5 }, RangeError],
  ['a NaN difficulty', { difficulty: Number.NaN }, RangeError],
  ['an infinite difficulty', { difficulty: Infinity }, RangeError],
  ['a difficulty as text', { difficulty: '15' }, RangeError],
  ['a huge difficulty', { difficulty: MAX_CHECK_VALUE + 1 }, RangeError],

  ['modifiers that are not a list', { modifiers: {} }, TypeError],
  ['a modifier that is not an object', { modifiers: [3] }, TypeError],
  ['a hole in the modifiers', { modifiers: new Array(1) }, TypeError],
  ['a modifier without id', withModifier({ id: '' }), TypeError],
  ['a modifier without label', withModifier({ label: undefined }), TypeError],
  ['an unknown source', withModifier({ source: 'atribute' }), RangeError],
  ['a fractional modifier', withModifier({ value: 0.5 }), RangeError],
  ['a NaN modifier', withModifier({ value: Number.NaN }), RangeError],
  ['a huge modifier', withModifier({ value: -MAX_CHECK_VALUE - 1 }), RangeError],
  [
    'a repeated modifier',
    { modifiers: [attribute('intellect', 1), attribute('intellect', 1)] },
    RangeError,
  ],
  [
    'too many modifiers',
    {
      modifiers: Array.from({ length: MAX_CHECK_MODIFIERS + 1 }, (_, i) => attribute(`${i}`, 0)),
    },
    RangeError,
  ],
  ['unknown stacking', { stacking: 'highest' }, RangeError],

  ['no policy', { policy: undefined }, TypeError],
  ['a policy without id', withPolicy({ id: '' }), TypeError],
  ['a rule left out', withPolicy({ partialSuccess: undefined }), TypeError],
  ['a partial range of 0', withPolicy({ partialSuccess: { maxShortfall: 0 } }), RangeError],
  [
    'a critical success beyond the die',
    withPolicy({ criticalSuccess: { naturalAtLeast: 21, condition: 'always' } }),
    RangeError,
  ],
  [
    'a critical success on every face',
    withPolicy({ criticalSuccess: { naturalAtLeast: 1, condition: 'always' } }),
    RangeError,
  ],
  [
    'a critical failure on no face',
    withPolicy({ criticalFailure: { naturalAtMost: 0, condition: 'always' } }),
    RangeError,
  ],
  [
    'a critical failure on every face',
    withPolicy({ criticalFailure: { naturalAtMost: 20, condition: 'always' } }),
    RangeError,
  ],
  [
    'an unknown condition',
    withPolicy({ criticalFailure: { naturalAtMost: 1, condition: 'sometimes' } }),
    RangeError,
  ],
  [
    'criticals that overlap',
    withPolicy({
      criticalFailure: { naturalAtMost: 10, condition: 'always' },
      criticalSuccess: { naturalAtLeast: 10, condition: 'always' },
    }),
    RangeError,
  ],
];

describe('an invalid specification', () => {
  it.each(INVALID)('with %s is rejected without using randomness', (_, changes, error) => {
    const specification = { ...repairBridge, ...changes };
    const random = createRandom('seed');
    const before = random.serialize();
    expect(() => resolveSkillCheck(random, specification)).toThrow(error);
    expect(random.serialize()).toEqual(before);
    expect(() => evaluateSkillCheck(specification, 10)).toThrow(error);
    expect(() => calculateOutcomeProbabilities(specification)).toThrow(error);
  });

  it.each([null, undefined, 'text', []])('that is %j is rejected', (data) => {
    expect(() => parseSkillCheckSpecification(data)).toThrow(TypeError);
  });
});

describe('parseSkillCheckSpecification', () => {
  it.each(EXAMPLES)('restores $checkId from JSON', (example) => {
    expect(parseSkillCheckSpecification(JSON.parse(JSON.stringify(example)))).toEqual({
      ...example,
      stacking: 'additive',
    });
  });

  it('returns a frozen copy without unknown fields', () => {
    const parsed = parseSkillCheckSpecification({ ...repairBridge, extra: true });
    expect(parsed).not.toHaveProperty('extra');
    expect(parsed.modifiers[0]).not.toBe(repairBridge.modifiers[0]);
    for (const part of [
      parsed,
      parsed.dice,
      parsed.modifiers,
      parsed.modifiers[0],
      parsed.policy,
      parsed.policy.criticalSuccess,
    ]) {
      expect(Object.isFrozen(part)).toBe(true);
    }
  });

  it('accepts the extreme values and keeps their sums exact', () => {
    const modifiers = Array.from({ length: MAX_CHECK_MODIFIERS }, (_, index) =>
      attribute(`${index}`, MAX_CHECK_VALUE),
    );
    const result = evaluateSkillCheck(
      { ...repairBridge, modifiers, difficulty: -MAX_CHECK_VALUE },
      1,
    );
    expect(result.margin).toBe(MAX_CHECK_MODIFIERS * MAX_CHECK_VALUE + 1 + MAX_CHECK_VALUE);
  });
});

describe('aggregateCheckModifiers', () => {
  it('separates attribute, skill and the rest, and keeps every entry in order', () => {
    const modifiers = [
      { id: 'wound', source: 'injury', label: 'wound', value: -3 },
      { id: 'engineering', source: 'skill', label: 'engineering', value: 4 },
      { id: 'tools', source: 'equipment', label: 'tools', value: 2 },
      { id: 'rain', source: 'environment', label: 'rain', value: 0 },
      { id: 'intellect', source: 'attribute', label: 'intellect', value: -1 },
    ] as const;
    expect(aggregateCheckModifiers(modifiers)).toEqual({
      stacking: 'additive',
      entries: modifiers,
      attribute: -1,
      skill: 4,
      additional: -1,
      total: 2,
    });
  });

  it('gives zeros without modifiers', () => {
    expect(aggregateCheckModifiers([])).toEqual({
      stacking: 'additive',
      entries: [],
      attribute: 0,
      skill: 0,
      additional: 0,
      total: 0,
    });
  });

  it('has the same total in any order', () => {
    const { modifiers } = repairBridge;
    expect(aggregateCheckModifiers([...modifiers].reverse()).total).toBe(
      aggregateCheckModifiers(modifiers).total,
    );
  });

  it('turns -0 into 0, as JSON does', () => {
    const { entries } = aggregateCheckModifiers([attribute('intellect', -0)]);
    expect(entries[0]?.value).toBe(0);
  });

  it('rejects repeated identifiers and unknown stacking', () => {
    const repeated = [attribute('intellect', 1), attribute('intellect', 2)];
    expect(() => aggregateCheckModifiers(repeated)).toThrow(/"attribute.intellect" is repeated/);
    expect(() => aggregateCheckModifiers([], 'highest' as 'additive')).toThrow(RangeError);
  });
});
