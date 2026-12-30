import type { CombatEffectApplication } from '@mortal-odyssey/game-core';

/**
 * The effects that the combat content names, from section 12 of the Game Design Document. What they
 * do is defined in the content of the effects system, which has to know every one of them.
 */
export const COMBAT_EFFECTS = {
  burning: 'burning',
  confused: 'confused',
  flammable: 'flammable',
  protected: 'protected',
} as const;

/** For some rounds of the combat clock. */
export const forRounds = (
  definitionId: (typeof COMBAT_EFFECTS)[keyof typeof COMBAT_EFFECTS],
  rounds: number,
): CombatEffectApplication => ({ definitionId, duration: { clock: 'combat', rounds } });
