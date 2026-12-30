import {
  PROVISIONAL_COMBAT_TURN_CONFIG,
  PROVISIONAL_INITIATIVE_POLICY,
  type CombatRules,
} from '@mortal-odyssey/game-core';

/**
 * PROVISIONAL: section 12 of the Game Design Document gives the budgets, the initiative roll, the
 * critical rolls and the minimum damage as examples for playtesting, and leaves everything else here
 * open. The others are the simplest policy that works, not decisions.
 */
export const PROVISIONAL_COMBAT_RULES: CombatRules = {
  turns: PROVISIONAL_COMBAT_TURN_CONFIG,
  // Open: ties.
  initiative: { policy: PROVISIONAL_INITIATIVE_POLICY, ties: 'highest-modifier' },
  attack: { sides: 20, missUpTo: 1, criticalFrom: 20, criticalDice: 2 },
  damage: {
    // Open: the formula of armor, and how resistances combine.
    armorReduces: ['physical'],
    order: 'percentages-first',
    percentages: 'multiply',
    rounding: 'down',
    minimum: 1,
  },
  // Open: occupancy, line of sight and cover.
  movement: { throughAllies: true, throughEnemies: false },
  sight: { blockedByParticipants: false },
  cover: ['ranged'],
  // Open: not mentioned in the document.
  mutualDefeat: 'victory',
};
