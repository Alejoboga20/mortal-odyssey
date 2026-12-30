import type { TechniqueDefinition } from '@mortal-odyssey/game-core';

/**
 * One example per profession from section 09 of the Game Design Document. References only: what
 * some of them do in combat is in `COMBAT_DEFINITIONS`. PROVISIONAL: the levels, because no unlock
 * schedule is decided.
 */
export const TECHNIQUES: readonly TechniqueDefinition[] = [
  { id: 'improvised-defense', name: 'Improvised Defense', minimumLevel: 1 },
  { id: 'emergency-stabilization', name: 'Emergency Stabilization', minimumLevel: 1 },
  { id: 'existential-crisis', name: 'Existential Crisis', minimumLevel: 1 },
  { id: 'hoplite-formation', name: 'Hoplite Formation', minimumLevel: 1 },
  { id: 'predator-instinct', name: 'Predator Instinct', minimumLevel: 1 },
  { id: 'divine-judgment', name: 'Divine Judgment', minimumLevel: 1 },
  { id: 'premium-pepper', name: 'Premium Pepper', minimumLevel: 1 },
  { id: 'man-overboard', name: 'Man Overboard', minimumLevel: 1 },
];
