/** Public entry point of the declarative game definitions. */
export * from './campaign/index.js';
export * from './characters/index.js';
export * from './effects/index.js';
export * from './construction/index.js';
export * from './combat/index.js';
export * from './items.js';
export * from './divine/index.js';
export * from './encounters/index.js';

/** Proves that both applications resolve this package. Delete it once they use a real export. */
export const GAME_CONTENT_PACKAGE = '@mortal-odyssey/game-content';
