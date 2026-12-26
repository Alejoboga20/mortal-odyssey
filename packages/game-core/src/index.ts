/**
 * Public entry point of the authoritative game rules. It holds no game rules yet, only the
 * foundations they will use: see docs/HEX_BOARD_ENGINE.md and docs/RANDOMNESS_AND_DICE.md.
 */
export * from './board/index.js';
export * from './dice/index.js';
export * from './random/index.js';

/** Proves that both applications resolve this package. Delete it once they use a real export. */
export const GAME_CORE_PACKAGE = '@mortal-odyssey/game-core';
