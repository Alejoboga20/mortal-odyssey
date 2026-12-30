import type { EffectsDefinitions } from '@mortal-odyssey/game-core';

import { DIVINE_EFFECTS } from '../divine/effects.js';
import { EFFECTS } from './effects.js';
import { CONDITION_POLICY, FATIGUE_RULES, RECOVERY_PROCEDURES } from './recovery.js';

/**
 * Pass it to `createEffectsRules` of `game-core`, which validates it. Other systems add their own list
 * of effects here.
 */
export const EFFECTS_DEFINITIONS: EffectsDefinitions = {
  effects: [...EFFECTS, ...DIVINE_EFFECTS],
  procedures: RECOVERY_PROCEDURES,
  conditions: CONDITION_POLICY,
  fatigue: FATIGUE_RULES,
};
