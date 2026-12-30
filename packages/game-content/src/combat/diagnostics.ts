import {
  hexesInRadius,
  hexKey,
  type CombatArenaDefinition,
  type CombatBehaviorDefinition,
  type CombatEnemyDefinition,
  type CombatTerrainDefinition,
} from '@mortal-odyssey/game-core';

/*
 * DIAGNOSTIC: two enemies and an arena to try the engine with. All numbers are invented. Neither the
 * Minotaur of the campaign nor any encounter is designed here.
 */

const BEHAVIOR: CombatBehaviorDefinition = {
  approach: 'nearest',
  weights: { damage: 1, defeat: 5, effect: 2, healing: 1, friendlyFire: 2 },
};

export const DIAGNOSTIC_COMBAT_ENEMIES: readonly CombatEnemyDefinition[] = [
  {
    id: 'diagnostic-bandit',
    name: 'Diagnostic bandit',
    attributes: { STR: 6, DEX: 6, CON: 5, INT: 4, WIS: 4, CHA: 4 },
    skills: { melee: 2 },
    maximumHealth: 12,
    defense: 10,
    armor: 0,
    movementModifier: 0,
    actionModifier: -1,
    initiativeModifier: 0,
    abilityIds: ['bandit-stab'],
    behavior: { ...BEHAVIOR, approach: 'weakest' },
  },
  {
    id: 'diagnostic-minotaur',
    name: 'Diagnostic Minotaur',
    attributes: { STR: 11, DEX: 4, CON: 10, INT: 2, WIS: 3, CHA: 2 },
    skills: { melee: 3 },
    maximumHealth: 60,
    defense: 11,
    armor: 2,
    movementModifier: 1,
    actionModifier: 0,
    initiativeModifier: -1,
    damageTaken: { psychic: 150 },
    abilityIds: ['minotaur-axe', 'minotaur-sweep'],
    behavior: BEHAVIOR,
  },
];

export const COMBAT_TERRAINS: readonly CombatTerrainDefinition[] = [
  { terrainId: 'rock', blocksSight: true },
  { terrainId: 'forest', cover: 2 },
  { terrainId: 'barricade', blocksSight: true },
];

const ROCKS = ['0,-1', '1,1'];
const TREES = ['-1,-1', '0,2'];

/** Radius 3, the larger of the two compact sizes of section 12. */
export const DIAGNOSTIC_COMBAT_ARENAS: readonly CombatArenaDefinition[] = [
  {
    id: 'diagnostic-clearing',
    tiles: hexesInRadius({ q: 0, r: 0 }, 3).map((coordinate) => {
      const isRock = ROCKS.includes(hexKey(coordinate));
      const isTree = TREES.includes(hexKey(coordinate));
      return {
        coordinate,
        terrainId: isRock ? 'rock' : isTree ? 'forest' : 'grass',
        elevation: 0,
        traversable: !isRock,
        movementCost: isTree ? 2 : 1,
      };
    }),
    characterSpawns: [
      { q: -3, r: 1 },
      { q: -3, r: 2 },
      { q: -2, r: 0 },
      { q: -3, r: 3 },
    ],
    enemySpawns: [
      { q: 3, r: -1 },
      { q: 3, r: -2 },
      { q: 2, r: 0 },
      { q: 3, r: -3 },
    ],
    features: [{ id: 'brazier', coordinate: { q: 1, r: -1 }, abilityId: 'topple-brazier' }],
  },
];
