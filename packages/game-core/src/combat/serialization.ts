import { isRecord } from '../board/board.js';
import {
  deserializeHexBoard,
  hasHexTile,
  hexCoordinate,
  hexKey,
  serializeHexBoard,
  type HexBoardData,
  type HexCoordinate,
} from '../board/index.js';
import { parseIntegrationMessage } from '../integration/index.js';
import { restoreRandom } from '../random/index.js';
import type { GameSession } from '../session/index.js';
import { deserializeTurns, startDuration, type RoundDuration } from '../turns/index.js';
import type { CombatCatalog } from './catalog.js';
import {
  COMBAT_DATA_VERSION,
  type CombatAbilityOwner,
  type CombatState,
  type CombatTerrainChange,
} from './types.js';
import { checkedDistinct, checkedId, checkedNumber, invalidCombat } from './validation.js';

type Data = Record<string, unknown>;

/** The JSON-compatible form of a combat. */
export interface CombatStateData extends Omit<CombatState, 'board'> {
  readonly board: HexBoardData;
}

export const serializeCombat = (state: CombatState): CombatStateData => ({
  ...state,
  board: serializeHexBoard(state.board),
});

/**
 * Restores a combat from parsed JSON, which is not trusted. Rolls nothing: initiative stays as it was
 * and the generator continues where it stopped.
 *
 * @param session The restored session that the combat belongs to.
 * @throws RangeError or TypeError when the data is not a consistent combat of a supported version.
 */
export function deserializeCombat(
  data: unknown,
  session: GameSession,
  catalog: CombatCatalog,
): CombatState {
  const combat = record('state', data);
  if (combat.version !== COMBAT_DATA_VERSION) {
    throw new RangeError(`Unsupported combat data version ${JSON.stringify(combat.version)}`);
  }
  const healths = records('enemies', combat.enemies).map(({ health }) => health);
  // The identifiers follow the rules of the request that they came from.
  const request = parseIntegrationMessage({ ...combat, type: 'start-combat' });
  if (request.type !== 'start-combat') return invalidCombat('request');
  const { combatId, cause, arenaId, characterIds } = request;
  if (!catalog.arenas.has(arenaId)) invalidCombat(`unknown arena ${arenaId}`);
  for (const id of characterIds) {
    if (!Object.hasOwn(session.positions, id)) invalidCombat(`unknown character ${id}`);
  }
  const enemies = request.enemies.map(({ participantId, definitionId }, index) => {
    if (!catalog.enemies.has(definitionId)) invalidCombat(`unknown enemy ${definitionId}`);
    const health = checkedNumber(`health of ${participantId}`, healths[index], 0);
    return { participantId, definitionId, health };
  });
  const ids = [...characterIds, ...enemies.map(({ participantId }) => participantId)];

  const board = deserializeHexBoard(combat.board);
  const onBoard = (value: unknown): HexCoordinate => {
    const { q, r } = record('coordinate', value);
    const coordinate = hexCoordinate(q as number, r as number);
    if (!hasHexTile(board, coordinate)) invalidCombat(`there is no tile at ${hexKey(coordinate)}`);
    return coordinate;
  };
  const places = record('positions', combat.positions);
  if (!isSameSet(Object.keys(places), ids)) invalidCombat('positions');
  const positions = Object.fromEntries(
    Object.entries(places).map(([id, place]) => [id, onBoard(place)]),
  );
  const standing = enemies.filter(({ health }) => health > 0);
  checkedDistinct(
    'position of an enemy',
    standing.map(({ participantId }) => hexKey(onBoard(places[participantId]))),
  );

  const turns = deserializeTurns(combat.turns);
  if (turns.context !== 'combat') return invalidCombat('turns');
  const order = turns.participants.map(({ participantId }) => participantId);
  if (!isSameSet(order, ids)) invalidCombat('participants of the turns');

  const outcome = outcomeOf(combat.outcome);
  if (outcome === 'victory' ? standing.length > 0 : !outcome && standing.length === 0) {
    invalidCombat('outcome');
  }
  const eligible = turns.participants.filter((slot) => slot.eligible);
  for (const { participantId, health } of outcome ? [] : enemies) {
    if (eligible.some((slot) => slot.participantId === participantId) !== health > 0) {
      invalidCombat(`eligibility of ${participantId}`);
    }
  }

  const duration = (value: unknown): RoundDuration<'combat'> => {
    const { clock, startedAt, rounds } = record('duration', value);
    if (clock !== 'combat') return invalidCombat('clock');
    const elapsedRounds = checkedNumber('start', startedAt, 0, turns.clock.elapsedRounds);
    return startDuration({ kind: 'combat', elapsedRounds }, rounds as number);
  };
  const featureIds = (catalog.arenas.get(arenaId)?.features ?? []).map(({ id }) => id);
  const ownerAndAbility = (entry: Data) => {
    const { kind, id } = record('owner', entry.owner);
    if (kind !== 'participant' && kind !== 'feature') return invalidCombat('owner');
    const owner: CombatAbilityOwner = { kind, id: checkedId('owner', id) };
    if (!(kind === 'feature' ? featureIds : ids).includes(owner.id)) invalidCombat('owner');
    const abilityId = checkedId('ability', entry.abilityId);
    if (!catalog.abilities.has(abilityId)) invalidCombat(`unknown ability ${abilityId}`);
    return { owner, abilityId };
  };
  const once = <T extends ReturnType<typeof ownerAndAbility>>(what: string, entries: T[]): T[] => {
    checkedDistinct(
      what,
      entries.map(({ owner, abilityId }) => JSON.stringify([owner.kind, owner.id, abilityId])),
    );
    return entries;
  };

  return {
    version: COMBAT_DATA_VERSION,
    combatId,
    cause,
    arenaId,
    board,
    terrainChanges: records('terrain changes', combat.terrainChanges).map(
      (change): CombatTerrainChange => {
        if (typeof change.traversable !== 'boolean') return invalidCombat('terrain change');
        return {
          useId: checkedId('use', change.useId),
          coordinate: onBoard(change.coordinate),
          terrainId: checkedId('terrain', change.terrainId),
          traversable: change.traversable,
          movementCost: checkedNumber('movement cost', change.movementCost, 0),
          duration: change.duration === null ? null : duration(change.duration),
        };
      },
    ),
    characterIds,
    enemies,
    positions,
    turns,
    cooldowns: once(
      'cooldown',
      records('cooldowns', combat.cooldowns).map((entry) => ({
        ...ownerAndAbility(entry),
        duration: duration(entry.duration),
      })),
    ),
    uses: once(
      'uses',
      records('uses', combat.uses).map((entry) => ({
        ...ownerAndAbility(entry),
        count: checkedNumber('uses', entry.count, 1),
      })),
    ),
    actionCount: checkedNumber('number of actions', combat.actionCount, 0),
    random: restoreRandom(combat.random).serialize(),
    outcome,
  };
}

function outcomeOf(value: unknown): CombatState['outcome'] {
  if (value === null || value === 'victory' || value === 'defeat' || value === 'withdrawal') {
    return value;
  }
  return invalidCombat('outcome');
}

const isSameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && b.every((id) => a.includes(id));

const record = (name: string, value: unknown): Data =>
  isRecord(value) ? value : invalidCombat(name);

const records = (name: string, value: unknown): Data[] =>
  Array.isArray(value) ? value.map((entry: unknown) => record(name, entry)) : invalidCombat(name);
