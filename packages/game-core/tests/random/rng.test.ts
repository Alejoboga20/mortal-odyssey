import { describe, expect, it } from 'vitest';

import { createRandom, RANDOM_ALGORITHM, RANDOM_VERSION, restoreRandom } from '../../src/index.js';

function fromState(...state: number[]) {
  return restoreRandom({ algorithm: RANDOM_ALGORITHM, version: RANDOM_VERSION, state });
}

function take<T>(count: number, draw: () => T): T[] {
  return Array.from({ length: count }, draw);
}

// Expected values come from compiling and running the authors' C code:
// https://prng.di.unimi.it/xoshiro128starstar.c
describe('reference vectors of xoshiro128** 1.1', () => {
  it.each([
    {
      initial: [1, 2, 3, 4],
      outputs: [
        11520, 0, 5927040, 70819200, 2031721883, 1637235492, 1287239034, 3734860849, 3729100597,
        4258142804,
      ],
      final: [939045227, 1864939416, 1451579149, 2199351389],
    },
    {
      initial: [0xffffffff, 0x80000000, 0xdeadbeef, 0x12345678],
      outputs: [
        576, 3132614827, 1717985378, 2143711093, 4231214605, 142852135, 535673858, 790128292,
        550632211, 3328991813,
      ],
      final: [1277658545, 3240868757, 1605698531, 1016525884],
    },
  ])('matches from state $initial', ({ initial, outputs, final }) => {
    const random = fromState(...initial);
    expect(take(10, () => random.nextUint32())).toEqual(outputs);
    expect(random.serialize().state).toEqual(final);
  });

  it('matches after a million steps', () => {
    const random = fromState(1, 2, 3, 4);
    for (let step = 0; step < 1_000_000; step++) random.nextUint32();
    expect(random.serialize().state).toEqual([2928258933, 4119544218, 1001204686, 2576016786]);
  });
});

describe('nextFloat', () => {
  it('combines the upper bits of two outputs', () => {
    const random = createRandom('float');
    const outputs = random.clone();
    const high = Math.floor(outputs.nextUint32() / 2 ** 5);
    const low = Math.floor(outputs.nextUint32() / 2 ** 6);
    expect(random.nextFloat()).toBe((high * 2 ** 26 + low) / 2 ** 53);
    expect(random.serialize()).toEqual(outputs.serialize());
  });

  it('stays in [0, 1) and averages about a half', () => {
    const random = createRandom('float-range');
    const values = take(100_000, () => random.nextFloat());
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    const mean = values.reduce((total, value) => total + value, 0) / values.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.006);
  });
});

describe('nextInt', () => {
  it.each([
    [1, 6],
    [-3, 2],
    [-9, -5],
    [Number.MAX_SAFE_INTEGER - 2, Number.MAX_SAFE_INTEGER],
    [Number.MIN_SAFE_INTEGER, Number.MIN_SAFE_INTEGER + 2],
  ])('reaches every integer from %d to %d and no other', (min, max) => {
    const random = createRandom('range');
    const seen = new Set(take(500, () => random.nextInt(min, max)));
    expect([...seen].sort((a, b) => a - b)).toEqual(
      Array.from({ length: max - min + 1 }, (_, index) => min + index),
    );
  });

  it('draws once for a single value', () => {
    const random = createRandom('single');
    const expected = random.clone();
    expected.nextUint32();
    expect(random.nextInt(7, 7)).toBe(7);
    expect(random.serialize()).toEqual(expected.serialize());
  });

  it('supports exactly 2^32 values', () => {
    const random = createRandom('full');
    const outputs = random.clone();
    expect(random.nextInt(-(2 ** 31), 2 ** 31 - 1)).toBe(outputs.nextUint32() - 2 ** 31);
    expect(() => random.nextInt(0, 2 ** 32)).toThrow(RangeError);
    expect(() => random.nextInt(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toThrow(
      RangeError,
    );
  });

  // A range of 2^31 + 1 values only accepts the outputs below it: almost half are rejected, while a
  // modulo would keep them and favour low results.
  it('rejects outputs from the incomplete last group instead of reducing them', () => {
    const size = 2 ** 31 + 1;
    const random = createRandom('rejection');
    const outputs = random.clone();
    const drawn = take(1_000, () => outputs.nextUint32());
    const accepted = drawn.filter((output) => output < size);
    expect(accepted.length).toBeLessThan(600);
    expect(accepted.map(() => random.nextInt(0, size - 1))).toEqual(accepted);
  });

  // Statistical smoke test. 20.5 is the 0.1% critical value of chi-squared with 5 degrees of
  // freedom; the fixed seed makes the outcome constant.
  it('rolls six values about equally often', () => {
    const random = createRandom('chi-squared');
    const counts = [0, 0, 0, 0, 0, 0];
    for (let trial = 0; trial < 60_000; trial++) {
      const value = random.nextInt(0, 5);
      counts[value] = (counts[value] ?? 0) + 1;
    }
    const chiSquared = counts.reduce((sum, count) => sum + (count - 10_000) ** 2 / 10_000, 0);
    expect(chiSquared).toBeLessThan(20.5);
  });

  it.each([
    [2, 1],
    [0.5, 2],
    [0, 1.5],
    [Number.NaN, 1],
    [0, Infinity],
    [-Infinity, 0],
    [0, Number.MAX_SAFE_INTEGER + 1],
  ])('rejects bounds %d and %d without drawing', (min, max) => {
    const random = createRandom('seed');
    const before = random.serialize();
    expect(() => random.nextInt(min, max)).toThrow(RangeError);
    expect(random.serialize()).toEqual(before);
  });
});

describe('state', () => {
  it('continues exactly after a JSON round trip', () => {
    const random = createRandom('saved');
    take(100, () => random.nextUint32());
    const restored = restoreRandom(JSON.parse(JSON.stringify(random.serialize())));
    expect(take(100, () => restored.nextFloat())).toEqual(take(100, () => random.nextFloat()));
  });

  it('takes snapshots that later draws do not change', () => {
    const random = createRandom('snapshot');
    const saved = random.serialize();
    const copy = jsonCopy(saved);
    random.nextUint32();
    expect(saved).toEqual(copy);
    expect(random.serialize()).not.toEqual(copy);
  });

  it('clones into an independent generator', () => {
    const random = createRandom('clone');
    random.nextUint32();
    const clone = random.clone();
    const fromClone = take(10, () => clone.nextUint32());
    expect(take(10, () => random.nextUint32())).toEqual(fromClone);
  });

  it.each([
    { algorithm: 'xoshiro128**', version: 2, state: [1, 2, 3, 4] },
    { algorithm: 'pcg32', version: 1, state: [1, 2, 3, 4] },
  ])('rejects the unsupported $algorithm version $version', (serialized) => {
    expect(() => restoreRandom(serialized)).toThrow(RangeError);
  });

  it.each([null, undefined, 'state', 1, {}, [], { algorithm: 'xoshiro128**', version: '1' }])(
    'rejects malformed data %j',
    (serialized) => {
      expect(() => restoreRandom(serialized)).toThrow(TypeError);
    },
  );

  it.each([
    [undefined],
    ['1,2,3,4'],
    [[1, 2, 3]],
    [[1, 2, 3, 4, 5]],
    [[0, 0, 0, 0]],
    [[1, 2, 3, -1]],
    [[1, 2, 3, 0.5]],
    [[1, 2, 3, 2 ** 32]],
    [[1, 2, 3, null]],
    [[1, 2, 3, '4']],
    [new Array(4)],
  ])('rejects the invalid state %j', (state) => {
    const serialized = { algorithm: RANDOM_ALGORITHM, version: RANDOM_VERSION, state };
    expect(() => restoreRandom(serialized)).toThrow(TypeError);
  });
});

function jsonCopy(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}
