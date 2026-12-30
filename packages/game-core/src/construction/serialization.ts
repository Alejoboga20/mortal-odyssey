import { isRecord } from '../board/board.js';
import type { BuildingPlace } from '../integration/index.js';
import { getItemDefinition } from '../inventory/index.js';
import { restoreRandom } from '../random/index.js';
import { worldClock, type GameSession } from '../session/index.js';
import type { ConstructionMaterial } from './definitions.js';
import {
  blockKey,
  checkedPlace,
  definitionOf,
  levelOf,
  occupiedPlaces,
  placeKey,
  planOf,
  suitsPlace,
} from './state.js';
import type {
  Building,
  ConstructionBlock,
  ConstructionProject,
  ConstructionRules,
  ConstructionState,
  ConstructionTask,
} from './types.js';
import { assertDistinct, checkedId, checkedInteger } from './validation.js';

export const CONSTRUCTION_DATA_VERSION = 1;

/** The JSON-compatible form of the state. */
export interface ConstructionStateData extends ConstructionState {
  readonly version: typeof CONSTRUCTION_DATA_VERSION;
}

export const serializeConstructionState = (state: ConstructionState): ConstructionStateData => ({
  version: CONSTRUCTION_DATA_VERSION,
  ...state,
});

/**
 * Restores the state from parsed JSON, which is not trusted. Pays, rolls and publishes nothing: what
 * was paid or completed stays so.
 *
 * @param session The session that was saved together with it.
 * @throws RangeError or TypeError when the data is not consistent, by itself or with the session and
 * the content.
 */
export function deserializeConstructionState(
  data: unknown,
  session: GameSession,
  rules: ConstructionRules,
): ConstructionState {
  const saved = record('state', data);
  if (saved.version !== CONSTRUCTION_DATA_VERSION) {
    throw new RangeError(`Unsupported construction data ${JSON.stringify(saved.version)}`);
  }
  const { catalog } = rules;
  const projectCount = checkedInteger(saved.projectCount, 'number of projects', 0);
  const state: ConstructionState = {
    buildings: list('buildings', saved.buildings).map(building),
    projects: list('projects', saved.projects).map((each) => project(each, session, rules)),
    blocked: list('blocked attempts', saved.blocked).map(block),
    projectCount,
    random: restoreRandom(saved.random).serialize(),
  };

  const { buildings, projects } = state;
  assertDistinct(
    projects.map(({ projectId }) => projectId),
    'project',
  );
  for (const { projectId, task } of projects) {
    const number = numberOf(projectId, 'project', projectCount);
    if (task.kind === 'crafting') continue;
    if (task.level === 1) {
      if (numberOf(task.buildingId, 'building', projectCount) !== number) invalid('building id');
      continue;
    }
    const upgraded = buildings.find(({ buildingId }) => buildingId === task.buildingId);
    const fits =
      upgraded?.definitionId === task.definitionId &&
      placeKey(upgraded.place) === placeKey(task.place) &&
      upgraded.level === task.level - 1;
    if (!fits) invalid('upgrade');
  }
  assertDistinct(
    projects.flatMap(({ task }) => (task.kind === 'building' ? [task.buildingId] : [])),
    'project of a building',
  );

  const occupied = occupiedPlaces(state);
  for (const { buildingId, definitionId, place, level } of occupied) {
    numberOf(buildingId, 'building', projectCount);
    const definition = definitionOf(catalog, definitionId);
    levelOf(definition, level);
    if (!suitsPlace(definition, place, session, catalog)) invalid(`place of ${buildingId}`);
  }
  assertDistinct(
    occupied.map(({ buildingId }) => buildingId),
    'building',
  );
  assertDistinct(
    occupied.map(({ place }) => placeKey(place)),
    'place of a building',
  );
  const temples = occupied.filter(
    ({ definitionId }) => definitionOf(catalog, definitionId).category === 'temple',
  );
  if (temples.length > 1) invalid('more than one temple');

  for (const each of state.blocked) {
    if (each.kind === 'building') levelOf(definitionOf(catalog, each.definitionId), each.level);
    else if (!catalog.recipes.has(each.recipeId)) invalid('blocked recipe');
  }
  assertDistinct(state.blocked.map(blockKey), 'blocked attempt');
  return state;
}

function project(
  data: unknown,
  session: GameSession,
  { catalog, session: { items } }: ConstructionRules,
): ConstructionProject {
  const {
    projectId,
    task: savedTask,
    paid,
    sessions,
    attempts,
    lastWork,
  } = record('project', data);
  const ofProject = task(savedTask);
  if (
    ofProject.kind === 'crafting' &&
    !session.party.characters.some(({ id }) => id === ofProject.crafterId)
  ) {
    invalid('crafter');
  }
  const { work } = planOf(catalog, ofProject);
  const { round, sessions: inRound } = record('last work', lastWork);
  const materials = list('paid materials', paid).map((each): ConstructionMaterial => {
    const { itemId, quantity } = record('material', each);
    const id = checkedId(itemId, 'material');
    if (getItemDefinition(items, id).stackLimit === null) invalid('material');
    return {
      itemId: id,
      quantity: checkedInteger(quantity, 'paid quantity', 1, Number.MAX_SAFE_INTEGER),
    };
  });
  assertDistinct(
    materials.map(({ itemId }) => itemId),
    'paid material',
  );
  return {
    projectId: checkedId(projectId, 'project'),
    task: ofProject,
    paid: materials,
    // The last session ends in a check, so it is never waiting.
    sessions: checkedInteger(sessions, 'sessions', 0, work.sessions - 1),
    attempts: checkedInteger(attempts, 'attempts', 0),
    lastWork: {
      round: checkedInteger(round, 'round of work', 0, worldClock(session).elapsedRounds),
      sessions: checkedInteger(inRound, 'sessions of a round', 1),
    },
  };
}

function task(data: unknown): ConstructionTask {
  const saved = record('task', data);
  if (saved.kind === 'crafting') {
    return {
      kind: saved.kind,
      recipeId: checkedId(saved.recipeId, 'recipe'),
      crafterId: checkedId(saved.crafterId, 'crafter'),
    };
  }
  return saved.kind === 'building' ? { kind: saved.kind, ...building(saved) } : invalid('task');
}

function building(data: unknown): Building {
  const { buildingId, ...kind } = record('building', data);
  return { buildingId: checkedId(buildingId, 'building'), ...kindOfBuilding(kind) };
}

function block(data: unknown): ConstructionBlock {
  const saved = record('blocked attempt', data);
  if (saved.kind === 'crafting') {
    return { kind: saved.kind, recipeId: checkedId(saved.recipeId, 'recipe') };
  }
  return saved.kind === 'building'
    ? { kind: saved.kind, ...kindOfBuilding(saved) }
    : invalid('block');
}

function kindOfBuilding({ definitionId, place, level }: Record<string, unknown>) {
  const at = record('place', place);
  if (at.kind === 'field') record('coordinate', at.coordinate);
  return {
    definitionId: checkedId(definitionId, 'building definition'),
    place: checkedPlace(at as unknown as BuildingPlace),
    level: checkedInteger(level, 'level', 1),
  };
}

/** The number in an identifier of this system. New ones must not repeat it. */
function numberOf(id: string, kind: 'project' | 'building', projectCount: number): number {
  const number = Number(id.slice(kind.length + 1));
  const isOurs = id === `${kind}-${number}` && Number.isSafeInteger(number);
  return isOurs && number >= 1 && number <= projectCount ? number : invalid(`${kind} id`);
}

function record(name: string, value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : invalid(name);
}

function list(name: string, value: unknown): unknown[] {
  return Array.isArray(value) ? Array.from<unknown>(value) : invalid(name);
}

function invalid(name: string): never {
  throw new RangeError(`Invalid construction data: ${name}`);
}
