import { expect, it } from 'vitest';

import { GAME_CONTENT_PACKAGE } from '../src/index.js';

it('exposes its public entry point', () => {
  expect(GAME_CONTENT_PACKAGE).toBe('@mortal-odyssey/game-content');
});
