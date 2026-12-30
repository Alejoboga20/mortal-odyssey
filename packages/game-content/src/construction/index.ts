import type { ConstructionDefinitions } from '@mortal-odyssey/game-core';

import { BUILDINGS } from './buildings.js';
import { CRAFTING_QUALITIES, CRAFTING_RECIPES } from './recipes.js';

/**
 * Add the sites of a scenario and pass it to `createConstructionCatalog` of `game-core`, which
 * validates it. The item catalog has to contain `ITEMS`.
 */
export const CONSTRUCTION_DEFINITIONS: Omit<ConstructionDefinitions, 'sites'> = {
  recipes: CRAFTING_RECIPES,
  qualities: CRAFTING_QUALITIES,
  buildings: BUILDINGS,
};
