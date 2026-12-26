// Measures the built package. Run: pnpm --filter @mortal-odyssey/game-core build
//                             then: node packages/game-core/benchmarks/random.mjs
import {
  createRandom,
  createRandomStream,
  pickWeighted,
  rollDice,
  rollDie,
  shuffle,
} from '../dist/index.js';

const random = createRandom('benchmark');
const entries = Array.from({ length: 20 }, (_, index) => ({ value: index, weight: index + 1 }));
const items = Array.from({ length: 52 }, (_, index) => index);

/** @type {[string, number, (iteration: number) => unknown][]} */
const workloads = [
  ['nextUint32', 20_000_000, () => random.nextUint32()],
  ['nextFloat', 20_000_000, () => random.nextFloat()],
  ['rollDie(20)', 20_000_000, () => rollDie(random, 20)],
  ['rollDice(3d8+2)', 2_000_000, () => rollDice(random, { count: 3, sides: 8, modifier: 2 }).total],
  ['pickWeighted, 20 entries', 2_000_000, () => pickWeighted(random, entries)],
  ['shuffle, 52 items', 200_000, () => shuffle(random, items)[0]],
  [
    'createRandomStream',
    200_000,
    (index) => createRandomStream('root', [`s${index}`]).nextUint32(),
  ],
];

for (const [name, iterations, run] of workloads) {
  let sink = 0;
  for (let index = 0; index < iterations / 10; index++) sink += Number(run(index));
  const start = performance.now();
  for (let index = 0; index < iterations; index++) sink += Number(run(index));
  const seconds = (performance.now() - start) / 1000;
  // Printing the sum keeps the engine from removing the work.
  const rate = (iterations / seconds / 1e6).toFixed(2);
  console.log(`${name.padEnd(26)} ${rate.padStart(8)} million/s   (checksum ${sink})`);
}
