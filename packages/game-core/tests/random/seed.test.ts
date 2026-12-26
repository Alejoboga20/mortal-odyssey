import { describe, expect, it } from 'vitest';

import { createRandom, createRandomStream } from '../../src/index.js';
import { murmurHash3 } from '../../src/random/murmur-hash.js';
import { replaceZeroState } from '../../src/random/seed.js';

const TEXT = 'The quick brown fox jumps over the lazy dog';

// Expected values come from compiling and running the author's C++ code, over the first `length`
// bytes of TEXT: https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp
describe('reference vectors of MurmurHash3 x86_128', () => {
  it.each([
    [0, 0x1, [2294590956, 1423049145, 1423049145, 1423049145]],
    [0, 0x9747b28c, [4156478881, 1532455452, 1532455452, 1532455452]],
    [1, 0x1, [1311831424, 2713531104, 2713531104, 2713531104]],
    [1, 0x9747b28c, [4000656212, 3230331913, 3230331913, 3230331913]],
    [4, 0x1, [4116459278, 3983805758, 3983805758, 3983805758]],
    [4, 0x9747b28c, [328052215, 1769690606, 1769690606, 1769690606]],
    [5, 0x1, [2843979138, 703582837, 4270337256, 4270337256]],
    [5, 0x9747b28c, [3090899921, 2096595631, 2176787705, 2176787705]],
    [8, 0x1, [2924832205, 1705374187, 2930498503, 2930498503]],
    [8, 0x9747b28c, [2014498742, 2023943008, 75342192, 75342192]],
    [9, 0x1, [2274113056, 2109978124, 3480584567, 4196660924]],
    [9, 0x9747b28c, [4191165102, 525214481, 3905447331, 2547908787]],
    [12, 0x1, [3641272232, 191647786, 2186644073, 3056454254]],
    [12, 0x9747b28c, [1566124035, 1547746944, 1312479855, 2615725454]],
    [13, 0x1, [4188417032, 990864409, 3815788035, 2290372811]],
    [13, 0x9747b28c, [793135275, 1816093266, 2014037574, 3651559426]],
    [15, 0x1, [2307123391, 3691151234, 2352621087, 2500921409]],
    [15, 0x9747b28c, [3658138418, 2848703063, 3105013444, 2397110748]],
    [16, 0x1, [3799874977, 1387643856, 2076311981, 4043429983]],
    [16, 0x9747b28c, [133805685, 747863285, 4042388750, 428054635]],
    [17, 0x1, [2320580732, 2678417232, 3056332001, 1317934968]],
    [17, 0x9747b28c, [1475968036, 1792533221, 604396440, 500944472]],
    [31, 0x1, [2341196901, 189101670, 1183498931, 3673536050]],
    [31, 0x9747b28c, [311598987, 802706744, 2627861086, 3141238111]],
    [32, 0x1, [3578591801, 4174636601, 588335183, 2084120277]],
    [32, 0x9747b28c, [3902037708, 2932519634, 2705901574, 3814779305]],
    [43, 0x1, [3584344605, 872838123, 732888925, 2675879577]],
    [43, 0x9747b28c, [2329204062, 1287151985, 2393324188, 3451287870]],
  ])('matches for %i bytes and seed %i', (length, seed, expected) => {
    const bytes = Uint8Array.from(TEXT.slice(0, length), (character) => character.charCodeAt(0));
    expect(murmurHash3(bytes, seed)).toEqual(expected);
  });
});

describe('createRandom', () => {
  // Computed with the reference hash from an encoding written separately in C++.
  it.each([
    ['odyssey', [42568684, 2714122881, 2424252475, 4168613914]],
    ['Ὀδυσσεύς 🎲', [949496860, 3249136988, 1208297752, 2787855744]],
  ])('turns the seed %s into a fixed state', (seed, state) => {
    expect(createRandom(seed).serialize()).toEqual({
      algorithm: 'xoshiro128**',
      version: 1,
      state,
    });
  });

  it('distinguishes case, spaces and Unicode composition', () => {
    const seeds = ['seed', 'Seed', 'seed ', '\u00e9', 'e\u0301'];
    const states = seeds.map((seed) => createRandom(seed).serialize().state.join());
    expect(new Set(states).size).toBe(seeds.length);
  });

  it.each(['', '\ud800', 'a\udc00b'])('rejects the invalid seed %j', (seed) => {
    expect(() => createRandom(seed)).toThrow(RangeError);
    expect(() => createRandomStream('root', [seed])).toThrow(RangeError);
  });

  it('rejects values that are not strings', () => {
    expect(() => createRandom(42 as unknown as string)).toThrow(TypeError);
  });

  it('never uses an all-zero state', () => {
    expect(replaceZeroState([0, 0, 0, 0])).toEqual([1, 2, 3, 4]);
    expect(replaceZeroState([0, 0, 0, 1])).toEqual([0, 0, 0, 1]);
  });
});

describe('createRandomStream', () => {
  it('turns a seed and a path into a fixed state', () => {
    expect(createRandomStream('odyssey', ['campaign', 'loot']).serialize().state).toEqual([
      1827733964, 3836908333, 3871959450, 4036601145,
    ]);
  });

  it('does not depend on the order of creation or on other draws', () => {
    const first = createRandomStream('root', ['a']);
    const second = createRandomStream('root', ['b']);
    const secondStart = second.serialize();
    for (let draw = 0; draw < 10; draw++) first.nextUint32();
    expect(second.serialize()).toEqual(secondStart);
    expect(createRandomStream('root', ['b']).serialize()).toEqual(secondStart);
  });

  it('starts a repeated stream from the beginning, without sharing state', () => {
    const first = createRandomStream('root', ['a']);
    const value = first.nextUint32();
    expect(createRandomStream('root', ['a']).nextUint32()).toBe(value);
  });

  it('keeps similar paths, and the root itself, apart', () => {
    const generators = [
      createRandom('root'),
      createRandomStream('root', ['ab', 'c']),
      createRandomStream('root', ['a', 'bc']),
      createRandomStream('root', ['abc']),
      createRandomStream('root', ['ab/c']),
      createRandomStream('root', ['c', 'ab']),
      createRandomStream('roota', ['b', 'c']),
    ];
    const states = generators.map((random) => random.serialize().state.join());
    expect(new Set(states).size).toBe(generators.length);
  });

  it('rejects an empty path', () => {
    expect(() => createRandomStream('root', [])).toThrow(RangeError);
  });
});
