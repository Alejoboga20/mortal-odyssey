import { addHexes, getHexTile, hexKey, type HexBoard, type HexCoordinate } from '../board/index.js';
import { createRandomStream } from '../random/index.js';
import type { GameSession } from '../session/index.js';
import { getEncounterDefinition, type EncounterCatalog } from './catalog.js';
import type { EncounterDefinition } from './definitions.js';
import { assertDistinct, invalid, readContentId } from './reader.js';
import { conditionsOf, consequencesOf } from './structure.js';
import type { EncounterInstance, EncounterState } from './types.js';

/** Where a campaign puts an encounter. Several can share a definition. */
export interface EncounterPlacement {
  /** Lower-case words joined by hyphens, and different from every quest. */
  readonly encounterId: string;
  readonly definitionId: string;
  /** Null exactly when the definition has no tile. */
  readonly coordinate: HexCoordinate | null;
}

/**
 * The state at the beginning of a campaign. Nothing is discovered and no quest is active yet: call
 * `updateEncounters` for what is known from the start.
 *
 * @throws RangeError when a placement does not fit the board or its definition, or the content needs
 * more encounters than were placed and can be drawn.
 */
export function createEncounters(
  session: Pick<GameSession, 'seed' | 'board'>,
  placements: readonly EncounterPlacement[],
  catalog: EncounterCatalog,
): EncounterState {
  assertDistinct('placements', [
    ...placements.map(({ encounterId }) => readContentId(encounterId, 'encounter id')),
    ...catalog.quests.keys(),
  ]);
  checkBoard(catalog, session.board);
  checkSupply(catalog, placements);
  return {
    encounters: placements.map((placement) => {
      const definition = getEncounterDefinition(catalog, placement.definitionId);
      checkPlacement(definition, placement, session.board);
      return newEncounter(definition, placement);
    }),
    quests: [...catalog.quests.values()].map(({ id, objectives }) => ({
      questId: id,
      status: 'unavailable',
      objectives: objectives.map((objective) => ({ objectiveId: objective.id, status: 'locked' })),
      deadline: null,
      characterIds: [],
      reachedMilestoneIds: [],
      rewards: [],
    })),
    draws: [...catalog.tables.keys()].map((tableId) => ({ tableId, count: 0 })),
    random: createRandomStream(session.seed, ['encounters']).serialize(),
  };
}

/** Internal. */
export const newEncounter = (
  { id, stages }: EncounterDefinition,
  { encounterId, coordinate }: EncounterPlacement,
): EncounterInstance => ({
  encounterId,
  definitionId: id,
  coordinate,
  status: 'undiscovered',
  stageId: stages[0]?.id ?? invalid(`encounter "${id}" has no stage`),
  deadline: null,
  step: 0,
  endings: [],
  choices: [],
  combat: null,
  deliveries: [],
});

/** Internal. @throws RangeError */
export function checkPlacement(
  definition: EncounterDefinition,
  { encounterId, coordinate }: EncounterPlacement,
  board: HexBoard,
): void {
  const { location } = definition;
  if (location.kind === 'anywhere') {
    if (coordinate !== null) invalid(`"${encounterId}" is not tied to a tile`);
    return;
  }
  const at = coordinate ?? invalid(`"${encounterId}" needs a tile`);
  const tile = getHexTile(board, at) ?? invalid(`"${encounterId}" has no tile at ${hexKey(at)}`);
  if (location.terrainIds && !location.terrainIds.includes(tile.terrainId)) {
    invalid(`"${encounterId}" cannot be on ${tile.terrainId}`);
  }
  for (const consequence of consequencesOf(definition)) {
    // The session refuses to change tiles that do not exist. Revealing ignores them.
    if (consequence.kind !== 'change-traversal' || consequence.area.origin === 'board') continue;
    for (const offset of consequence.area.coordinates) assertTile(board, addHexes(at, offset));
  }
}

/** Internal. Every tile that the content names. @throws RangeError */
export function checkBoard(catalog: EncounterCatalog, board: HexBoard): void {
  for (const condition of conditionsOf(catalog)) {
    if ('coordinate' in condition) assertTile(board, condition.coordinate);
  }
  const consequences = [
    ...[...catalog.encounters.values()].flatMap(consequencesOf),
    ...[...catalog.quests.values()].flatMap((quest) => [...quest.onSuccess, ...quest.onFailure]),
  ];
  for (const consequence of consequences) {
    if (!('area' in consequence) || consequence.area.origin !== 'board') continue;
    for (const coordinate of consequence.area.coordinates) assertTile(board, coordinate);
  }
}

/** A quest must not wait for encounters that do not exist. */
function checkSupply(catalog: EncounterCatalog, placements: readonly EncounterPlacement[]): void {
  const supply = (definitionId: string) => {
    const { repeatability } = getEncounterDefinition(catalog, definitionId);
    let count = placements.filter((each) => each.definitionId === definitionId).length;
    for (const { maximumEncounters, entries } of catalog.tables.values()) {
      const entry = entries.find((each) => each.definitionId === definitionId);
      count += Math.min(maximumEncounters, entry?.maximum ?? 0);
    }
    return count * repeatability.maximum;
  };
  for (const condition of conditionsOf(catalog)) {
    if (condition.kind !== 'encounter') continue;
    const { definitionId, count } = condition;
    if (supply(definitionId) < count) {
      invalid(`the content needs ${count} of "${definitionId}", but there cannot be as many`);
    }
  }
}

function assertTile(board: HexBoard, coordinate: HexCoordinate): void {
  if (!getHexTile(board, coordinate)) invalid(`there is no tile at ${hexKey(coordinate)}`);
}
