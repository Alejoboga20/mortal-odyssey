/**
 * Public entry point of the authoritative game rules. So far it holds their foundations and
 * the resolution of checks: see docs/HEX_BOARD_ENGINE.md, docs/RANDOMNESS_AND_DICE.md and
 * docs/SKILL_CHECK_AND_OUTCOME_SYSTEM.md.
 */
export * from './board/index.js';
export * from './dice/index.js';
export * from './random/index.js';
export * from './skill-checks/index.js';

/** Proves that both applications resolve this package. Delete it once they use a real export. */
export const GAME_CORE_PACKAGE = '@mortal-odyssey/game-core';
