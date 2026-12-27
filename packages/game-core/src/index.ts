/**
 * Public entry point of the authoritative game rules. So far it holds their foundations: see
 * docs/HEX_BOARD_ENGINE.md, docs/RANDOMNESS_AND_DICE.md and docs/INVENTORY_AND_RESOURCE_SYSTEM.md.
 */
export * from './board/index.js';
export * from './dice/index.js';
export * from './inventory/index.js';
export * from './random/index.js';

/** Proves that both applications resolve this package. Delete it once they use a real export. */
export const GAME_CORE_PACKAGE = '@mortal-odyssey/game-core';
