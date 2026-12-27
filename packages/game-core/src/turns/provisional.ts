/*
 * PROVISIONAL values of the game design document, sections 06 and 12, pending playtesting. The engine
 * never reads them: callers pass a configuration to every operation that needs one.
 */
import type { CombatTurnConfig } from './combat.js';
import type { ExplorationTurnConfig } from './exploration.js';
import type { InitiativePolicy } from './initiative.js';

/** "D6-based movement" and the two action points of the diagnostic example. */
export const PROVISIONAL_EXPLORATION_TURN_CONFIG: ExplorationTurnConfig = {
  movement: { id: 'provisional-exploration-movement', dice: { count: 1, sides: 6 } },
  action: { id: 'provisional-exploration-action', points: 2 },
};

/** Three movement points and two action points, refreshed every turn. */
export const PROVISIONAL_COMBAT_TURN_CONFIG: CombatTurnConfig = {
  movement: { id: 'provisional-combat-movement', points: 3 },
  action: { id: 'provisional-combat-action', points: 2 },
};

/** D20. The Dexterity modifier is one of the modifiers of each participant. */
export const PROVISIONAL_INITIATIVE_POLICY: InitiativePolicy = {
  id: 'provisional-initiative',
  dice: { count: 1, sides: 20 },
};
