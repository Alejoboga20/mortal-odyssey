import { hexCoordinate, hexDistance, hexEquals, hexKey } from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import type { BuildingPlace } from '../integration/index.js';
import { createRandomStream } from '../random/index.js';
import type { GameSession } from '../session/index.js';
import { ofCharacter } from '../session/transitions.js';
import type { ConstructionCatalog } from './catalog.js';
import type { BuildingDefinition, BuildingLevel, ConstructionPlan } from './definitions.js';
import type {
  Building,
  ConstructionBlock,
  ConstructionContext,
  ConstructionProject,
  ConstructionRules,
  ConstructionState,
  ConstructionTask,
} from './types.js';
import { checkedId } from './validation.js';

/** Nothing is built yet. @param seed That of the session. */
export const createConstructionState = (seed: string): ConstructionState => ({
  buildings: [],
  projects: [],
  blocked: [],
  projectCount: 0,
  random: createRandomStream(seed, ['construction']).serialize(),
});

/** What a building is and does now. The asset is only its picture. */
export interface BuildingInspection {
  readonly building: Building;
  readonly definition: BuildingDefinition;
  readonly level: BuildingLevel;
  readonly capabilities: readonly string[];
  readonly assetId: string | null;
  /** Null at the highest level. */
  readonly nextLevel: BuildingLevel | null;
  /** The upgrade in progress. The building keeps its level until it is completed. */
  readonly upgrade: ConstructionProject | null;
}

/** Null when no such building stands. */
export function inspectBuilding(
  state: ConstructionState,
  buildingId: string,
  catalog: ConstructionCatalog,
): BuildingInspection | null {
  const building = state.buildings.find((each) => each.buildingId === buildingId);
  if (!building) return null;
  const definition = definitionOf(catalog, building.definitionId);
  const level = levelOf(definition, building.level);
  return {
    building,
    definition,
    level,
    capabilities: level.capabilities,
    assetId: level.assetId ?? null,
    nextLevel: definition.levels[building.level] ?? null,
    upgrade: upgradeOf(state, buildingId) ?? null,
  };
}

/** What a character can use where they are: of the buildings in reach, and what `context` adds. */
export function constructionFacilities(
  { buildings }: ConstructionState,
  session: GameSession,
  characterId: CharacterId,
  rules: ConstructionRules,
  { facilities }: Pick<ConstructionContext, 'facilities'>,
): ReadonlySet<string> {
  const reached = buildings.filter(({ place }) => isInReach(session, characterId, place, rules));
  return new Set([
    ...facilities,
    ...reached.flatMap(
      ({ definitionId, level }) =>
        levelOf(definitionOf(rules.catalog, definitionId), level).capabilities,
    ),
  ]);
}

/**
 * Lets something be tried again that an outcome had ruled out: one of the ways to recover that a
 * campaign can offer. Changes nothing when it was not ruled out.
 */
export const allowConstructionReattempt = (
  state: ConstructionState,
  block: ConstructionBlock,
): ConstructionState => ({
  ...state,
  blocked: state.blocked.filter((each) => blockKey(each) !== blockKey(block)),
});

/** Internal. */
export const upgradeOf = ({ projects }: ConstructionState, buildingId: string) =>
  projects.find(({ task }) => task.kind === 'building' && task.buildingId === buildingId);

/** Internal. Its sites are not on the overworld, where the settlement is one tile. */
export const isAtSettlement = (
  { positions, settlement }: GameSession,
  characterId: CharacterId,
): boolean => hexEquals(ofCharacter(positions, characterId), settlement);

/** Internal. */
export const isInReach = (
  session: GameSession,
  characterId: CharacterId,
  place: BuildingPlace,
  { fieldReach }: ConstructionRules,
): boolean =>
  place.kind === 'settlement'
    ? isAtSettlement(session, characterId)
    : hexDistance(ofCharacter(session.positions, characterId), place.coordinate) <= fieldReach;

/** Internal. @throws RangeError when content no longer has it. */
export function definitionOf(catalog: ConstructionCatalog, id: string): BuildingDefinition {
  const definition = catalog.buildings.get(id);
  if (!definition) throw new RangeError(`Unknown building definition "${id}"`);
  return definition;
}

/** Internal. @throws RangeError */
export function levelOf({ id, levels }: BuildingDefinition, level: number): BuildingLevel {
  const found = levels[level - 1];
  if (!found) throw new RangeError(`"${id}" has no level ${String(level)}`);
  return found;
}

/** Internal. @throws RangeError */
export function planOf(catalog: ConstructionCatalog, task: ConstructionTask): ConstructionPlan {
  if (task.kind === 'building') {
    return levelOf(definitionOf(catalog, task.definitionId), task.level);
  }
  const recipe = catalog.recipes.get(task.recipeId);
  if (!recipe) throw new RangeError(`Unknown recipe "${task.recipeId}"`);
  return recipe;
}

/** Internal. A checked copy, because places come from players and saves. @throws RangeError */
export function checkedPlace(place: BuildingPlace): BuildingPlace {
  const { kind } = place;
  if (kind === 'settlement') return { kind, siteId: checkedId(place.siteId, 'site') };
  // The types rule other kinds out, but JSON does not.
  if ((kind as string) !== 'field') throw new RangeError('Invalid place');
  return { kind, coordinate: hexCoordinate(place.coordinate.q, place.coordinate.r) };
}

/** Internal. Equal for the same place. */
export const placeKey = (place: BuildingPlace): string =>
  place.kind === 'settlement' ? `site ${place.siteId}` : `tile ${hexKey(place.coordinate)}`;

/** Internal. */
export const blockOf = (task: ConstructionTask): ConstructionBlock => {
  if (task.kind === 'crafting') return { kind: task.kind, recipeId: task.recipeId };
  const { kind, definitionId, place, level } = task;
  return { kind, definitionId, place, level };
};

/** Internal. Equal for blocks of the same thing. */
export const blockKey = (block: ConstructionBlock): string =>
  block.kind === 'crafting'
    ? `recipe ${block.recipeId}`
    : `building ${block.definitionId} ${block.level} ${placeKey(block.place)}`;

/** Internal. Every place in use, by buildings and by the projects of new ones. */
export const occupiedPlaces = ({ buildings, projects }: ConstructionState) => [
  ...buildings,
  ...projects.flatMap(({ task }) => (task.kind === 'building' && task.level === 1 ? [task] : [])),
];

/** Internal. Whether a definition may be at a place at all, whatever is there now. */
export function suitsPlace(
  { category, placement, terrainIds }: BuildingDefinition,
  place: BuildingPlace,
  { board, settlement }: GameSession,
  { sites }: ConstructionCatalog,
): boolean {
  if (placement !== place.kind) return false;
  if (place.kind === 'settlement') {
    const site = sites.get(place.siteId);
    return site !== undefined && (site.categories?.includes(category) ?? true);
  }
  const tile = board.tiles.get(hexKey(place.coordinate));
  if (!tile || hexEquals(tile.coordinate, settlement)) return false;
  return terrainIds?.includes(tile.terrainId) ?? true;
}
