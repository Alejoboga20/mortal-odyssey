import {
  BINARY_OUTCOME_POLICY,
  type CombatAbilityDefinition,
  type CombatTargeting,
} from '@mortal-odyssey/game-core';

import { COMBAT_EFFECTS, forRounds } from './effects.js';

const ONE_ENEMY: CombatTargeting = {
  mode: 'participant',
  range: { minimum: 1, maximum: 1 },
  needsSight: true,
  area: { shape: 'single' },
  affects: { self: false, allies: false, enemies: true },
};
const within = (minimum: number, maximum: number): CombatTargeting => ({
  ...ONE_ENEMY,
  range: { minimum, maximum },
});
const SELF: CombatTargeting = {
  mode: 'self',
  range: { minimum: 0, maximum: 0 },
  needsSight: false,
  area: { shape: 'single' },
  affects: { self: true, allies: false, enemies: false },
};
const AUTOMATIC = { kind: 'automatic' } as const;

/**
 * What everyone can do. The costs are those of section 12 of the Game Design Document.
 * PROVISIONAL: the improvised strike, which the document does not mention. It keeps characters without
 * a weapon in the fight.
 */
const UNIVERSAL_ABILITIES: readonly CombatAbilityDefinition[] = [
  {
    id: 'improvised-strike',
    name: 'Improvised Strike',
    cost: { action: 1 },
    targeting: ONE_ENEMY,
    resolution: {
      kind: 'attack',
      attack: 'melee',
      attributeId: 'STR',
      skillId: 'melee',
      modifier: 0,
    },
    damage: { dice: { count: 1, sides: 2 }, attributeId: null, type: 'physical' },
  },
  {
    id: 'defend',
    name: 'Defend',
    cost: { action: 1 },
    targeting: SELF,
    resolution: AUTOMATIC,
    effectsOnTarget: [forRounds(COMBAT_EFFECTS.protected, 1)],
  },
  {
    id: 'sprint',
    name: 'Sprint',
    cost: { action: 1 },
    targeting: SELF,
    resolution: AUTOMATIC,
    grants: { movement: 2 },
  },
  {
    id: 'stabilize',
    name: 'Stabilize',
    cost: { action: 1 },
    targeting: {
      ...ONE_ENEMY,
      affects: { self: false, allies: true, enemies: false },
      condition: 'downed',
    },
    resolution: AUTOMATIC,
    stabilizes: true,
  },
];

/**
 * Dice and attributes are the examples of section 12. PROVISIONAL: ranges, skills, and that the
 * attribute is added to the damage too.
 */
const EQUIPMENT_ABILITIES: readonly CombatAbilityDefinition[] = [
  {
    id: 'sword-slash',
    name: 'Slash',
    cost: { action: 1 },
    targeting: ONE_ENEMY,
    resolution: {
      kind: 'attack',
      attack: 'melee',
      attributeId: 'STR',
      skillId: 'melee',
      modifier: 0,
    },
    damage: { dice: { count: 1, sides: 8 }, attributeId: 'STR', type: 'physical' },
  },
  {
    id: 'spear-thrust',
    name: 'Thrust',
    cost: { action: 1 },
    targeting: within(1, 2),
    resolution: {
      kind: 'attack',
      attack: 'melee',
      attributeId: 'STR',
      skillId: 'melee',
      modifier: 0,
    },
    damage: { dice: { count: 1, sides: 8 }, attributeId: 'STR', type: 'physical' },
  },
  {
    id: 'bow-shot',
    name: 'Shot',
    cost: { action: 1 },
    targeting: within(2, 5),
    resolution: {
      kind: 'attack',
      attack: 'ranged',
      attributeId: 'DEX',
      skillId: 'marksmanship',
      modifier: 0,
    },
    damage: { dice: { count: 1, sides: 6 }, attributeId: 'DEX', type: 'physical' },
  },
  {
    id: 'tome-strike',
    name: 'Forceful Argument',
    cost: { action: 1 },
    targeting: ONE_ENEMY,
    resolution: {
      kind: 'attack',
      attack: 'melee',
      attributeId: 'INT',
      skillId: 'philosophy',
      modifier: 0,
    },
    damage: { dice: { count: 1, sides: 6 }, attributeId: 'INT', type: 'physical' },
  },
  {
    // PROVISIONAL: invented, because the document has no action for shields.
    id: 'raise-shield',
    name: 'Raise Shield',
    cost: { action: 1 },
    targeting: SELF,
    resolution: AUTOMATIC,
    effectsOnTarget: [forRounds(COMBAT_EFFECTS.protected, 2)],
  },
];

/**
 * Five of the eight techniques in `TECHNIQUES`, one for each thing that the engine can do. Costs,
 * cooldowns and uses are the examples of section 12 where it has one. PROVISIONAL: everything else.
 */
const TECHNIQUE_ABILITIES: readonly CombatAbilityDefinition[] = [
  {
    id: 'hoplite-formation',
    name: 'Hoplite Formation',
    cost: { action: 2 },
    cooldownRounds: 3,
    targeting: {
      ...SELF,
      area: { shape: 'radius', radius: 1 },
      affects: { self: true, allies: true, enemies: false },
    },
    resolution: AUTOMATIC,
    effectsOnTarget: [forRounds(COMBAT_EFFECTS.protected, 2)],
  },
  {
    id: 'existential-crisis',
    name: 'Existential Crisis',
    cost: { action: 1 },
    cooldownRounds: 2,
    targeting: within(1, 3),
    resolution: {
      kind: 'check',
      skillId: 'philosophy',
      difficulty: 12,
      policy: BINARY_OUTCOME_POLICY,
      worksOn: ['success'],
    },
    effectsOnTarget: [forRounds(COMBAT_EFFECTS.confused, 2)],
  },
  {
    id: 'improvised-defense',
    name: 'Improvised Defense',
    cost: { action: 1 },
    cooldownRounds: 2,
    targeting: { ...within(1, 2), mode: 'tile' },
    resolution: AUTOMATIC,
    terrain: { terrainId: 'barricade', traversable: false, movementCost: 1, rounds: 2 },
  },
  {
    id: 'divine-judgment',
    name: 'Divine Judgment',
    cost: { action: 2 },
    usesPerCombat: 1,
    targeting: within(1, 4),
    resolution: {
      kind: 'attack',
      attack: 'ranged',
      attributeId: 'WIS',
      skillId: 'religion',
      modifier: 0,
    },
    damage: { dice: { count: 2, sides: 8 }, attributeId: 'WIS', type: 'divine' },
  },
  {
    id: 'man-overboard',
    name: 'Man Overboard',
    cost: { action: 1 },
    cooldownRounds: 2,
    targeting: ONE_ENEMY,
    resolution: {
      kind: 'attack',
      attack: 'melee',
      attributeId: 'WIS',
      skillId: 'navigation',
      modifier: 0,
    },
    displacement: { direction: 'away', distance: 2 },
  },
];

/** DIAGNOSTIC: to prove the engine. Not the design of these creatures or objects. */
const DIAGNOSTIC_ABILITIES: readonly CombatAbilityDefinition[] = [
  {
    id: 'bandit-stab',
    name: 'Stab',
    cost: { action: 1 },
    targeting: ONE_ENEMY,
    resolution: {
      kind: 'attack',
      attack: 'melee',
      attributeId: 'STR',
      skillId: 'melee',
      modifier: 0,
    },
    damage: { dice: { count: 1, sides: 6 }, attributeId: null, type: 'physical' },
  },
  {
    id: 'minotaur-axe',
    name: 'Axe',
    cost: { action: 1 },
    targeting: ONE_ENEMY,
    resolution: {
      kind: 'attack',
      attack: 'melee',
      attributeId: 'STR',
      skillId: 'melee',
      modifier: 0,
    },
    damage: { dice: { count: 1, sides: 10 }, attributeId: 'STR', type: 'physical' },
  },
  {
    // Allows friendly fire: it does not care who stands there.
    id: 'minotaur-sweep',
    name: 'Sweep',
    cost: { action: 2 },
    cooldownRounds: 2,
    targeting: {
      ...SELF,
      area: { shape: 'radius', radius: 1 },
      affects: { self: false, allies: true, enemies: true },
    },
    resolution: {
      kind: 'attack',
      attack: 'melee',
      attributeId: 'STR',
      skillId: 'melee',
      modifier: -2,
    },
    damage: { dice: { count: 1, sides: 8 }, attributeId: 'STR', type: 'physical' },
    displacement: { direction: 'away', distance: 1 },
  },
  {
    id: 'topple-brazier',
    name: 'Topple the Brazier',
    // "Interact with environment" of section 12.
    cost: { action: 1 },
    usesPerCombat: 1,
    targeting: {
      ...SELF,
      area: { shape: 'radius', radius: 1 },
      affects: { self: false, allies: true, enemies: true },
    },
    resolution: AUTOMATIC,
    damage: { dice: { count: 1, sides: 6 }, attributeId: null, type: 'fire' },
    effectsOnTarget: [forRounds(COMBAT_EFFECTS.burning, 2)],
  },
];

export const COMBAT_UNIVERSAL_ABILITY_IDS = UNIVERSAL_ABILITIES.map(({ id }) => id);

export const COMBAT_ABILITIES: readonly CombatAbilityDefinition[] = [
  ...UNIVERSAL_ABILITIES,
  ...EQUIPMENT_ABILITIES,
  ...TECHNIQUE_ABILITIES,
  ...DIAGNOSTIC_ABILITIES,
];
