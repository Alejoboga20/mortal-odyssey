import { expect, it } from 'vitest';

import { GAME_CORE_PACKAGE } from '../src/index.js';

it('exposes its public entry point', () => {
  expect(GAME_CORE_PACKAGE).toBe('@mortal-odyssey/game-core');
});
