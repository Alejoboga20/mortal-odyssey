import { describe, expect, it } from 'vitest';

import {
  checkProbability,
  createRandom,
  pickRandom,
  pickWeighted,
  type RandomSource,
  sampleWithoutReplacement,
  shuffle,
} from '../../src/index.js';

const items = Object.freeze(['a', 'b', 'c', 'd', 'e']);

/** A source whose floats are always the given value. */
function fixedFloat(value: number): RandomSource {
  const unexpected = () => {
    throw new Error('Unexpected draw');
  };
  return { nextFloat: () => value, nextInt: unexpected, nextUint32: unexpected };
}

/** The largest result of nextFloat(). */
const LARGEST_FLOAT = 1 - 2 ** -53;

describe('checkProbability', () => {
  it('is never true at 0 and always true at 1', () => {
    expect(checkProbability(fixedFloat(0), 0)).toBe(false);
    expect(checkProbability(fixedFloat(LARGEST_FLOAT), 1)).toBe(true);
  });

  it('compares strictly', () => {
    expect(checkProbability(fixedFloat(0.25), 0.25)).toBe(false);
    expect(checkProbability(fixedFloat(0.25 - 2 ** -53), 0.25)).toBe(true);
  });

  it('draws the same amount whatever the probability', () => {
    const states = [0, 0.5, 1].map((probability) => {
      const random = createRandom('seed');
      checkProbability(random, probability);
      return random.serialize();
    });
    expect(states[1]).toEqual(states[0]);
    expect(states[2]).toEqual(states[0]);
  });

  it.each([-0.1, 1.1, Number.NaN, Infinity])('rejects %d', (probability) => {
    expect(() => checkProbability(createRandom('seed'), probability)).toThrow(RangeError);
  });
});

describe('pickRandom', () => {
  it('reaches every element', () => {
    const random = createRandom('pick');
    const seen = new Set(Array.from({ length: 200 }, () => pickRandom(random, items)));
    expect([...seen].sort()).toEqual(items);
  });

  it('rejects an empty collection', () => {
    expect(() => pickRandom(createRandom('seed'), [])).toThrow(RangeError);
  });
});

describe('shuffle', () => {
  it('returns a deterministic permutation and leaves the input alone', () => {
    const shuffled = shuffle(createRandom('seed'), items);
    expect(shuffled).not.toBe(items);
    expect([...shuffled].sort()).toEqual(items);
    expect(shuffle(createRandom('seed'), items)).toEqual(shuffled);
  });

  it('accepts empty and single collections', () => {
    expect(shuffle(createRandom('seed'), [])).toEqual([]);
    expect(shuffle(createRandom('seed'), ['a'])).toEqual(['a']);
  });

  // Statistical smoke test: fixed seed, wide tolerance (about six standard deviations).
  it('gives the six orders of three elements about equally often', () => {
    const random = createRandom('shuffle-distribution');
    const counts = new Map<string, number>();
    for (let trial = 0; trial < 60_000; trial++) {
      const order = shuffle(random, ['a', 'b', 'c']).join('');
      counts.set(order, (counts.get(order) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const count of counts.values()) expect(Math.abs(count - 10_000)).toBeLessThan(550);
  });
});

describe('sampleWithoutReplacement', () => {
  it('never takes a position twice', () => {
    const random = createRandom('sample');
    for (let count = 0; count <= items.length; count++) {
      const sample = sampleWithoutReplacement(random, items, count);
      expect(sample).toHaveLength(count);
      expect(new Set(sample).size).toBe(count);
    }
  });

  it.each([-1, 6, 1.5, Number.NaN])('rejects a count of %d from five elements', (count) => {
    expect(() => sampleWithoutReplacement(createRandom('seed'), items, count)).toThrow(RangeError);
  });
});

describe('pickWeighted', () => {
  const entries = [
    { value: 'never first', weight: 0 },
    { value: 'a', weight: 1 },
    { value: 'never middle', weight: 0 },
    { value: 'b', weight: 3 },
    { value: 'never last', weight: 0 },
  ];

  it('selects by cumulative weight, in order', () => {
    expect(pickWeighted(fixedFloat(0), entries)).toBe('a');
    expect(pickWeighted(fixedFloat(0.25 - 2 ** -53), entries)).toBe('a');
    expect(pickWeighted(fixedFloat(0.25), entries)).toBe('b');
    expect(pickWeighted(fixedFloat(LARGEST_FLOAT), entries)).toBe('b');
  });

  it('never selects weight zero, even when rounding reaches the total', () => {
    const tiny = [
      { value: 'a', weight: Number.MIN_VALUE },
      { value: 'never', weight: 0 },
    ];
    expect(pickWeighted(fixedFloat(LARGEST_FLOAT), tiny)).toBe('a');
  });

  it('is deterministic', () => {
    const pickMany = () => {
      const random = createRandom('weighted');
      return Array.from({ length: 50 }, () => pickWeighted(random, entries));
    };
    expect(pickMany()).toEqual(pickMany());
  });

  // Statistical smoke test: fixed seed, wide tolerance (about six standard deviations).
  it('follows the weights approximately', () => {
    const random = createRandom('weighted-distribution');
    let a = 0;
    for (let trial = 0; trial < 100_000; trial++) {
      if (pickWeighted(random, entries) === 'a') a++;
    }
    expect(Math.abs(a - 25_000)).toBeLessThan(850);
  });

  it.each([
    ['no entries', []],
    ['a negative weight', [1, -1]],
    ['NaN', [1, Number.NaN]],
    ['an infinite weight', [1, Infinity]],
    ['only zero weights', [0, 0]],
    ['a total that overflows', [Number.MAX_VALUE, Number.MAX_VALUE]],
  ])('rejects %s without drawing', (_name, weights) => {
    const random = createRandom('seed');
    const before = random.serialize();
    const invalid = weights.map((weight) => ({ value: 'x', weight }));
    expect(() => pickWeighted(random, invalid)).toThrow(RangeError);
    expect(random.serialize()).toEqual(before);
  });
});
