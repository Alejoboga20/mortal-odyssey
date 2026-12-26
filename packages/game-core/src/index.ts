/** Public entry point of the authoritative game rules. */
export * from './board/index.js';

/**
 * Only proves that both applications resolve this package. Delete it once they import something
 * else from here.
 */
export const GAME_CORE_PACKAGE = '@mortal-odyssey/game-core';
