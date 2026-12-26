import { expect, it } from 'vitest';

import {
  checkProbability,
  createRandom,
  pickRandom,
  pickWeighted,
  rollDice,
  sampleWithoutReplacement,
  shuffle,
} from '../../src/index.js';

// Fixes what every function gives for one seed. When this fails, existing saves and replays would
// give other results: undo the change, or increase RANDOM_VERSION or SEED_VERSION on purpose.
it('keeps producing the results of version 1', () => {
  const random = createRandom('golden');
  const letters = ['a', 'b', 'c', 'd', 'e', 'f'];
  const results = {
    uint32: random.nextUint32(),
    float: random.nextFloat(),
    int: random.nextInt(-1_000_000, 1_000_000),
    probability: [0.2, 0.5, 0.8].map((probability) => checkProbability(random, probability)),
    pick: pickRandom(random, letters),
    shuffle: shuffle(random, letters).join(''),
    sample: sampleWithoutReplacement(random, letters, 3).join(''),
    weighted: Array.from({ length: 8 }, () =>
      pickWeighted(random, [
        { value: 'x', weight: 1 },
        { value: 'y', weight: 2 },
      ]),
    ).join(''),
    dice: rollDice(random, { count: 6, sides: 20, modifier: -2 }),
    state: random.serialize().state,
  };
  expect(results).toMatchInlineSnapshot(`
    {
      "dice": {
        "count": 6,
        "modifier": -2,
        "rolls": [
          7,
          14,
          8,
          10,
          20,
          17,
        ],
        "sides": 20,
        "subtotal": 76,
        "total": 74,
      },
      "float": 0.8407982315324588,
      "int": -283971,
      "pick": "b",
      "probability": [
        false,
        true,
        true,
      ],
      "sample": "cab",
      "shuffle": "abfcde",
      "state": [
        1892906610,
        3079027207,
        1327012731,
        2388252324,
      ],
      "uint32": 3943221883,
      "weighted": "yxyyyyyy",
    }
  `);
});
