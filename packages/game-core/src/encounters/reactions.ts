import { getHexTile, type HexCoordinate } from '../board/index.js';
import { isSameCause, type CombatEndedEvent, type IntegrationEvent } from '../integration/index.js';
import { pickWeighted, restoreRandom } from '../random/index.js';
import type { GameSession, SessionEvent } from '../session/index.js';
import { getEncounterDefinition } from './catalog.js';
import { refuseEncounter } from './commands.js';
import { checkPlacement, newEncounter } from './create.js';
import type { EncounterTableDefinition } from './definitions.js';
import { encounterCause, EncounterProgress, type EncounterSuccess } from './progress.js';
import { invalid } from './reader.js';
import { areRequirementsMet } from './requirements.js';
import type { EncounterContext, EncounterState, EncounterTransition } from './types.js';

/** Events of the session after which something can be discovered, completed or over. */
const RELEVANT_EVENTS: ReadonlySet<SessionEvent['type']> = new Set<SessionEvent['type']>([
  'character-moved',
  'character-relocated',
  'tiles-discovered',
  'items-collected',
  'items-given',
  'items-deposited',
  'items-withdrawn',
  'item-equipped',
  'item-unequipped',
  'cost-paid',
  'reward-delivered',
]);

/**
 * What follows from an event of another system or of the session. Never refuses, and ignores events
 * that do not concern it or that it has already answered.
 *
 * `session` and `context.world` are those after the event.
 */
export function handleEncounterEvent(
  state: EncounterState,
  session: GameSession,
  event: IntegrationEvent | SessionEvent,
  context: EncounterContext,
): EncounterSuccess {
  const { world } = context;
  const others = (buildingId: string) =>
    world.buildings.filter((building) => building.buildingId !== buildingId);
  // The event counts even if the projection has not caught up with it.
  const withBuildings = (buildings: typeof world.buildings): EncounterContext => ({
    ...context,
    world: { ...world, buildings },
  });
  switch (event.type) {
    case 'combat-ended':
      return endCombat(state, session, event, context);
    case 'building-completed': {
      const { buildingId, definitionId, level } = event;
      const buildings = [...others(buildingId), { buildingId, definitionId, level }];
      return updateEncounters(state, session, withBuildings(buildings));
    }
    case 'building-demolished':
      return updateEncounters(state, session, withBuildings(others(event.buildingId)));
    case 'clock-advanced':
      return event.clock === 'world'
        ? updateEncounters(state, session, context)
        : unchanged(state, session);
    case 'quest-milestone-reached':
      return unchanged(state, session);
    default:
      return RELEVANT_EVENTS.has(event.type)
        ? updateEncounters(state, session, context)
        : unchanged(state, session);
  }
}

/**
 * Discoveries, deadlines, repetitions and quests as they follow from the current states. For the
 * beginning, and whenever `context.world` changes without an event. Doing it again changes nothing.
 */
export function updateEncounters(
  state: EncounterState,
  session: GameSession,
  context: EncounterContext,
): EncounterSuccess {
  const progress = new EncounterProgress(state, session, context);
  progress.run();
  return progress.result();
}

/** Makes an encounter known because of something in the world, whatever its conditions. */
export function announceEncounter(
  state: EncounterState,
  session: GameSession,
  encounterId: string,
  context: EncounterContext,
): EncounterTransition {
  const encounter = state.encounters.find((each) => each.encounterId === encounterId);
  if (!encounter) return refuseEncounter('unknown-encounter');
  if (encounter.status !== 'undiscovered') return refuseEncounter('encounter-already-known');
  const progress = new EncounterProgress(state, session, context);
  progress.discover(encounterId, 'encounter-discovered');
  progress.run();
  return progress.result();
}

/**
 * Draws from a table: an encounter that is available at once, or nothing. How often this happens is up
 * to the caller. It uses the generator of this system, and only if there is something to draw.
 *
 * @param coordinate Where it would take place. Encounters without a tile ignore it.
 * @throws RangeError when the table does not exist, or the encounter does not fit on the board.
 */
export function drawEncounter(
  state: EncounterState,
  session: GameSession,
  {
    tableId,
    coordinate,
  }: {
    readonly tableId: string;
    readonly coordinate: HexCoordinate | null;
  },
  context: EncounterContext,
): EncounterTransition {
  const { catalog } = context;
  const table = catalog.tables.get(tableId) ?? invalid(`unknown table "${tableId}"`);
  const count = state.draws.find((each) => each.tableId === tableId)?.count ?? 0;
  const entries = eligibleEntries(table, state, session, coordinate, context);
  if (count >= table.maximumEncounters || entries.length === 0) {
    return refuseEncounter('no-encounter-left');
  }

  const random = restoreRandom(state.random);
  const definitionId = pickWeighted<string | null>(random, [
    { value: null, weight: table.nothingWeight },
    ...entries.map((entry) => ({ value: entry.definitionId, weight: entry.weight })),
  ]);
  const drawn = { ...state, random: random.serialize() };
  const found = definitionId !== null;
  if (!found) {
    const nothing = unchanged(drawn, session);
    return { ...nothing, events: [{ type: 'encounter-table-drawn', tableId, found }] };
  }

  const definition = getEncounterDefinition(catalog, definitionId);
  const encounterId = drawnEncounterId(tableId, count + 1);
  const hasTile = definition.location.kind === 'tile';
  const placement = { encounterId, definitionId, coordinate: hasTile ? coordinate : null };
  checkPlacement(definition, placement, session.board);
  const progress = new EncounterProgress(
    {
      ...drawn,
      encounters: [...state.encounters, newEncounter(definition, placement)],
      draws: state.draws.map((each) =>
        each.tableId === tableId ? { tableId, count: count + 1 } : each,
      ),
    },
    session,
    context,
  );
  progress.record({ type: 'encounter-table-drawn', tableId, found });
  progress.discover(encounterId, 'encounter-discovered');
  progress.run();
  return progress.result();
}

/** Internal. A colon, which the identifiers of placed encounters cannot have. */
export const drawnEncounterId = (tableId: string, number: number) => `${tableId}:${number}`;

function eligibleEntries(
  { id, entries }: EncounterTableDefinition,
  state: EncounterState,
  session: GameSession,
  coordinate: HexCoordinate | null,
  context: EncounterContext,
) {
  const drawn = state.encounters.filter(({ encounterId }) => encounterId.startsWith(`${id}:`));
  return entries.filter(({ definitionId, maximum, conditions }) => {
    const { location } = getEncounterDefinition(context.catalog, definitionId);
    if (drawn.filter((each) => each.definitionId === definitionId).length >= maximum) return false;
    if (location.kind === 'tile') {
      const tile = coordinate && getHexTile(session.board, coordinate);
      if (!tile) return false;
      if (location.terrainIds && !location.terrainIds.includes(tile.terrainId)) return false;
    }
    return areRequirementsMet(conditions, { state, session, context });
  });
}

/** Only the encounter that asked for this combat answers, and only while it waits for it. */
function endCombat(
  state: EncounterState,
  session: GameSession,
  event: CombatEndedEvent,
  context: EncounterContext,
): EncounterSuccess {
  const instance = state.encounters.find(
    ({ encounterId, combat }) =>
      combat?.combatId === event.combatId && isSameCause(event.cause, encounterCause(encounterId)),
  );
  if (!instance?.combat) return unchanged(state, session);
  const { encounterId, definitionId, combat } = instance;
  const { combats } = getEncounterDefinition(context.catalog, definitionId);
  const definition =
    combats.find(({ id }) => id === combat.definitionId) ??
    invalid(`unknown combat "${combat.definitionId}"`);
  const progress = new EncounterProgress(state, session, context);
  progress.settle(encounterId, definition.outcomes[event.outcome], combat);
  progress.run();
  return progress.result();
}

const unchanged = (state: EncounterState, session: GameSession): EncounterSuccess => ({
  ok: true,
  session,
  state,
  events: [],
  requests: [],
});
