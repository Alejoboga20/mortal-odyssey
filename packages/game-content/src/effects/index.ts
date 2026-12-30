import type { EffectsDefinitions } from '@mortal-odyssey/game-core';

import { EFFECTS } from './effects.js';
import { CONDITION_POLICY, FATIGUE_RULES, RECOVERY_PROCEDURES } from './recovery.js';

/**
 * Pass it to `createEffectsRules` of `game-core`, which validates it. Other systems add effects by
 * joining their own list to `effects` first.
 */
export const EFFECTS_DEFINITIONS: EffectsDefinitions = {
  effects: EFFECTS,
  procedures: RECOVERY_PROCEDURES,
  conditions: CONDITION_POLICY,
  fatigue: FATIGUE_RULES,
};
