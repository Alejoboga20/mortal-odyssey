import { describe, expect, it } from 'vitest';

import {
  calculateOutcomeProbabilities,
  CHECK_OUTCOMES,
  createRandom,
  evaluateSkillCheck,
  resolveSkillCheck,
  restoreRandom,
  rollDie,
} from '../../src/index.js';
import { EXAMPLES, interpretRitual, repairBridge, treatInjury } from './examples.js';

describe('resolveSkillCheck', () => {
  it('uses the existing dice, one roll per check', () => {
    const random = createRandom('checks');
    const dice = createRandom('checks');
    for (let index = 0; index < 50; index++) {
      const result = resolveSkillCheck(random, repairBridge);
      expect(result).toEqual(evaluateSkillCheck(repairBridge, rollDie(dice, 20)));
    }
    expect(random.serialize()).toEqual(dice.serialize());
  });

  it('repeats a sequence from the same seed, and from a saved state', () => {
    const play = (random: ReturnType<typeof createRandom>) =>
      EXAMPLES.map((example) => resolveSkillCheck(random, example));
    const random = createRandom('sequence');
    const first = play(random);
    const saved = JSON.stringify(random.serialize());
    const second = play(random);

    expect(play(createRandom('sequence'))).toEqual(first);
    expect(play(restoreRandom(JSON.parse(saved)))).toEqual(second);
  });

  it('draws the same whatever the modifiers, difficulty and policy', () => {
    const states = EXAMPLES.map((example) => {
      const random = createRandom('same');
      resolveSkillCheck(random, example);
      return random.serialize();
    });
    expect(new Set(states.map((state) => JSON.stringify(state))).size).toBe(1);
  });

  it('returns frozen data that survives JSON and can be evaluated again without rolling', () => {
    const result = resolveSkillCheck(createRandom('record'), treatInjury);
    const restored = JSON.parse(JSON.stringify(result)) as typeof result;
    expect(restored).toEqual(result);

    const { checkId, dice, difficulty, modifiers, policy, naturalRoll } = restored;
    const specification = {
      checkId,
      dice: { count: dice.count, sides: dice.sides },
      difficulty,
      modifiers: modifiers.entries,
      stacking: modifiers.stacking,
      policy,
    };
    expect(evaluateSkillCheck(specification, naturalRoll)).toEqual(result);

    for (const part of [result, result.dice, result.dice.rolls, result.modifiers, result.policy]) {
      expect(Object.isFrozen(part)).toBe(true);
    }
  });

  it('does not change or share its input', () => {
    const input = JSON.parse(JSON.stringify(repairBridge)) as typeof repairBridge;
    const result = resolveSkillCheck(createRandom('input'), input);
    expect(input).toEqual(repairBridge);
    expect(result.modifiers.entries[0]).not.toBe(input.modifiers[0]);
    expect(Object.isFrozen(input.modifiers)).toBe(false);
  });
});

describe('calculateOutcomeProbabilities', () => {
  it('gives the exact distribution of the design document example', () => {
    expect(calculateOutcomeProbabilities(repairBridge)).toEqual({
      checkId: 'example.repair-bridge',
      supportedOutcomes: CHECK_OUTCOMES,
      possibleRolls: 20,
      rollsByOutcome: {
        'critical-failure': 1,
        failure: 3,
        'partial-success': 3,
        success: 12,
        'critical-success': 1,
      },
      byOutcome: {
        'critical-failure': 0.05,
        failure: 0.15,
        'partial-success': 0.15,
        success: 0.6,
        'critical-success': 0.05,
      },
      fullSuccess: 0.65,
      partialSuccess: 0.15,
      anyFailure: 0.2,
    });
  });

  it('leaves a natural critical as the only way through an impossible total', () => {
    const { rollsByOutcome, fullSuccess } = calculateOutcomeProbabilities(interpretRitual);
    expect(rollsByOutcome.success).toBe(0);
    expect(fullSuccess).toBe(0.05);
  });

  it.each(EXAMPLES)('matches the evaluation of every roll of $checkId', (example) => {
    for (let difficulty = -10; difficulty <= 40; difficulty++) {
      const specification = { ...example, difficulty };
      const chances = calculateOutcomeProbabilities(specification);
      const rolled = Array.from(
        { length: 20 },
        (_, index) => evaluateSkillCheck(specification, index + 1).outcome,
      );
      for (const outcome of CHECK_OUTCOMES) {
        const count = rolled.filter((candidate) => candidate === outcome).length;
        expect(chances.rollsByOutcome[outcome]).toBe(count);
        expect(chances.byOutcome[outcome]).toBe(count / 20);
        if (!chances.supportedOutcomes.includes(outcome)) expect(count).toBe(0);
      }
      const { byOutcome, fullSuccess, partialSuccess, anyFailure } = chances;
      expect(Object.values(byOutcome).reduce((sum, value) => sum + value)).toBeCloseTo(1, 12);
      expect(fullSuccess + partialSuccess + anyFailure).toBeCloseTo(1, 12);
    }
  });

  it('works for any die that a check accepts', () => {
    const { possibleRolls, byOutcome } = calculateOutcomeProbabilities({
      ...repairBridge,
      dice: { count: 1, sides: 4 },
      modifiers: [],
      difficulty: 3,
      policy: { ...repairBridge.policy, criticalSuccess: null },
    });
    expect(possibleRolls).toBe(4);
    expect(byOutcome).toMatchObject({
      'critical-failure': 0.25,
      'partial-success': 0.25,
      success: 0.5,
    });
  });
});
