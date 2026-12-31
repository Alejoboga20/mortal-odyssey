/**
 * Public entry point of the authoritative game rules. README.md lists the document of each module.
 */
export * from './board/index.js';
export * from './campaign/index.js';
export * from './characters/index.js';
export * from './construction/index.js';
export * from './combat/index.js';
export * from './dice/index.js';
export * from './effects/index.js';
export * from './divine/index.js';
export * from './encounters/index.js';
export * from './integration/index.js';
export * from './inventory/index.js';
export * from './random/index.js';
export * from './session/index.js';
export * from './skill-checks/index.js';
export * from './turns/index.js';

/** Proves that both applications resolve this package. Delete it once they use a real export. */
export const GAME_CORE_PACKAGE = '@mortal-odyssey/game-core';
