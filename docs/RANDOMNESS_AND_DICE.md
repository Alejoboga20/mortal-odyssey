# Randomness and dice

Deterministic random numbers and dice for future game rules, in `packages/game-core/src/random` and
`packages/game-core/src/dice`. They produce numbers and never decide what a number means: there are no
critical results, difficulty classes, skill checks or tables here. Checks are in
[SKILL_CHECK_AND_OUTCOME_SYSTEM.md](SKILL_CHECK_AND_OUTCOME_SYSTEM.md).

```ts
import { createRandom, parseDiceNotation, rollDice, rollDie } from '@mortal-odyssey/game-core';

const random = createRandom('my seed');
rollDie(random, 20); // an integer from 1 to 20
rollDice(random, { count: 3, sides: 8, modifier: 2 }); // { rolls, subtotal, modifier, total, ... }
rollDice(random, parseDiceNotation('2d10-1'));
```

## Algorithm

[xoshiro128\*\* 1.1](https://prng.di.unimi.it/xoshiro128starstar.c) by David Blackman and Sebastiano Vigna,
described in [Scrambled Linear Pseudorandom Number Generators](https://arxiv.org/abs/1805.01407).

- **State:** four unsigned 32-bit integers, not all zero.
- **Period:** 2^128 − 1.
- **Numbers:** only 32-bit operations (`Math.imul`, shifts, XOR), which ECMAScript defines exactly.
- **Limitations:** not cryptographic. A few outputs reveal the state and every future result. A shuffle
  can only reach as many orders as there are states, fewer than the orders of 35 or more elements.

Try it in the [Interactive Board Sandbox](INTERACTIVE_BOARD_SANDBOX.md#dice-tester). The decision is recorded in [ADR 11](adr/0011-deterministic-randomness.md).

## Seeds

`createRandom(seed)` accepts any string that is not empty and has no unpaired surrogates. Others throw:
an empty seed is more likely a missing value than a choice. Seeds are compared exactly, so case, spaces and
Unicode composition matter. Normalize first if people type them.

The seed is encoded as its length (32 bits) and its UTF-16 code units, all little-endian, and hashed with
[MurmurHash3 x86_128](https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp), using
`SEED_VERSION` as the hash's own seed. The 128 bits are the initial state. An all-zero result, which would
break the generator, is replaced by the state 1, 2, 3, 4.

Different seeds can collide, although it is very unlikely by accident. A seed is neither an identity nor a
secret.

## Named streams

```ts
const weather = createRandomStream(rootSeed, ['campaign', 'weather']);
```

- A stream depends only on the root seed and the path. It is hashed like a seed, with every name preceded
  by its length, so `['ab', 'c']`, `['a', 'bc']` and `['ab/c']` are different streams.
- Creating a stream uses no other generator, so the order of creation does not matter and nothing is
  consumed. Draws from one stream do not affect another.
- **Creating the same stream again starts it from the beginning**, repeating its results. Create it once,
  then keep and save its state. For something that repeats, put a counter in the path:
  `['encounter', String(turn)]`.
- Streams start at positions chosen by a hash. An overlap is extremely unlikely, not impossible, and
  statistical independence is not proven.

## Random functions

`RandomSource` is the interface that rules should accept. Every call advances it.

| Call                                             | Result                                              | Draws               |
| ------------------------------------------------ | --------------------------------------------------- | ------------------- |
| `random.nextUint32()`                            | Integer in [0, 2^32 − 1]                            | 1                   |
| `random.nextFloat()`                             | Multiple of 2^-53 in [0, 1)                         | 2                   |
| `random.nextInt(min, max)`                       | Integer in [min, max], both inclusive               | 1, more if rejected |
| `checkProbability(random, probability)`          | True with that probability; never at 0, always at 1 | 1 float             |
| `pickRandom(random, items)`                      | One element                                         | 1 integer           |
| `shuffle(random, items)`                         | A shuffled copy (Fisher-Yates)                      | 1 integer each      |
| `sampleWithoutReplacement(random, items, count)` | `count` elements from different positions           | 1 integer each      |
| `pickWeighted(random, entries)`                  | One value, by weight                                | 1 float             |

`nextInt` needs safe integers and a range of at most 2^32 values. It discards outputs from the incomplete
last group instead of applying a plain modulo, so no value is favoured. Less than half of the outputs are
discarded in the worst case. A range with one value still draws.

Invalid input throws `RangeError` and is never corrected. Functions validate before drawing. None changes
the collections it receives.

### Weighted selection

```ts
pickWeighted(random, [
  { value: 'first', weight: 3 },
  { value: 'second', weight: 1 },
]);
```

Weights are finite, not negative and relative to each other. Entries of weight 0 are never selected.
Empty collections, a total of zero and a total that overflows throw. The order of the entries is part of
the input: build them from arrays, not from data whose order can vary.

Weights are added as doubles and compared with a 53-bit number. Integer weights with a total up to 2^53
are added exactly. An entry whose share is near or below 2^-53 of the total may never be selected.

## Dice

| Function                                          | Result                                              |
| ------------------------------------------------- | --------------------------------------------------- |
| `rollDie(random, sides)`                          | An integer from 1 to `sides`                        |
| `rollDice(random, { count, sides, modifier })`    | Every die in order, `subtotal`, `modifier`, `total` |
| `parseDiceNotation('3d8+2')`                      | `{ count: 3, sides: 8, modifier: 2 }`               |
| `highestOf`, `lowestOf`, `sumOf`                  | One number from a collection                        |
| `keepHighest(values, n)`, `keepLowest(values, n)` | `n` values, in their original order                 |

Any number of sides works, with no special case for common dice. Limits are technical, to keep mistakes and
untrusted input cheap: 1,000 dice, 1,000,000 sides, modifiers up to 1,000,000 either way. The modifier is
added once to the sum. Results are frozen, plain data.

Notation is `[count]d<sides>[+modifier|-modifier]`, in either case and without spaces. Other text throws
`SyntaxError`; numbers outside the limits throw `RangeError`.

The selection functions only do arithmetic on finished rolls. Whether the game uses such mechanics is
undecided.

## Saving and restoring

```ts
const saved = random.serialize();
// { algorithm: 'xoshiro128**', version: 1, state: [ ...four integers ] }

const restored = restoreRandom(JSON.parse(JSON.stringify(saved)));
// `restored` and `random` now give the same results.
```

`restoreRandom` accepts unknown data. It throws `TypeError` when the data is malformed and `RangeError` when
the algorithm or version is not supported. `clone()` copies a generator, for example to simulate an action
without advancing the real one.

**Future:** a saved game could contain the serialized state of each stream in use, by path, inside its own
versioned snapshot. The root seed is needed only to create further streams.

### Versions

- `RANDOM_VERSION` covers everything between a state and a result: the generator, and how many numbers each
  function draws and in which order. Changing any of it needs a new version, even when the new results are
  equally random. The golden test in `tests/random` fails when this happens.
- `SEED_VERSION` covers the way seeds and paths become states.

Only the current version is supported. A future change has to decide whether to keep the old behaviour or to
migrate old saves.

## Determinism

The same seed or state, versions and sequence of calls with the same arguments give the same results in
every conforming JavaScript engine. The module reads no clock, creates no identifiers and holds no global
state.

It cannot protect callers from their own nondeterminism: unordered data, the clock, or drawing from one
generator in an order that depends on timing. Adding a draw changes every later result from the same
generator, which is a reason to give unrelated systems separate streams.

## Use in future rules

```text
current state + command + random source  →  new state + recorded outcomes
```

- Accept a `RandomSource` as a parameter. Never call `Math.random` or keep a generator in a module.
- Restore the generator from the state, resolve the command, and store the new generator state in the
  resulting state.
- Record outcomes, such as the whole `DiceRollResult`, not only the seed. History then stays readable after
  the algorithm changes. For replays, also record `RANDOM_VERSION`, `SEED_VERSION` and the state before the
  command.
- In tests, use a fixed seed, or a small object that implements `RandomSource` and returns chosen numbers.

To investigate a result, restore the state saved before it, repeat the calls and compare the outcomes.

## Multiplayer

Not implemented. When it is:

- The server resolves all randomness that affects the game. Clients display confirmed results.
- Seeds and generator states stay on the server. Anyone who has them can predict every future result, so
  they must not appear in contracts, client logs or synchronized state.
- Clients use a separate generator for visual effects, so rendering never affects the game.
- The generator is no defence against a determined player, who could work out the state from enough results.
  If that matters, it needs a cryptographic design.

## Tests

- **Exact:** the generator and the hash are compared with output of the authors' C and C++ code. Golden
  values fix the results of the public functions. Rejection in `nextInt` is checked at its boundary.
- **Statistical smoke tests:** fixed seeds and wide tolerances. They always give the same answer. They catch
  gross mistakes and prove nothing about quality, which rests on the published analysis of the algorithm.

```bash
pnpm --filter @mortal-odyssey/game-core test
```

`packages/game-core/benchmarks/random.mjs` measures common operations on the built package. Its header says
how to run it. It is not part of any check.
