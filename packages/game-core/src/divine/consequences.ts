import {
  compareHexes,
  hexDistance,
  hexEquals,
  hexKey,
  tilesInRadius,
  type HexCoordinate,
} from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import type { IntegrationRequest, TraversalEffect } from '../integration/index.js';
import {
  restoreRandom,
  sampleWithoutReplacement,
  type SerializedRandomState,
} from '../random/index.js';
import { currentBoard, type GameSession } from '../session/index.js';
import type { DivineArea, DivineConsequence } from './definitions.js';
import { invalid } from './validation.js';

/**
 * Internal. The tiles that an effect on this area could change now, in an order that depends only on
 * the coordinates.
 *
 * @throws RangeError when content names a tile that is not on the board.
 */
export function divineTiles(
  session: GameSession,
  area: DivineArea,
  effect: TraversalEffect,
  origin: HexCoordinate,
): readonly HexCoordinate[] {
  const board = currentBoard(session);
  if (area.kind === 'tiles') {
    const missing = area.coordinates.find((coordinate) => !board.tiles.has(hexKey(coordinate)));
    if (missing) invalid('divine area', `there is no tile at ${hexKey(missing)}`);
    return area.coordinates;
  }
  const { minimumDistance, maximumDistance } = area;
  const isOccupied = (coordinate: HexCoordinate) =>
    Object.values(session.positions).some((position) => hexEquals(position, coordinate));
  return tilesInRadius(board, origin, maximumDistance)
    .filter(
      ({ coordinate, traversable }) =>
        hexDistance(origin, coordinate) >= minimumDistance &&
        traversable === (effect.kind !== 'open') &&
        !(effect.kind === 'block' && isOccupied(coordinate)),
    )
    .map(({ coordinate }) => coordinate)
    .sort(compareHexes);
}

/**
 * Internal. Turns consequences into requests, all with one cause. Changes nothing itself: the systems
 * that receive them do. Areas in which nothing can change are left out.
 */
export function requestConsequences(
  session: GameSession,
  randomState: SerializedRandomState,
  {
    consequences,
    causeId,
    characterIds,
    origin,
  }: {
    readonly consequences: readonly DivineConsequence[];
    readonly causeId: string;
    readonly characterIds: readonly CharacterId[];
    readonly origin: HexCoordinate;
  },
): {
  readonly requests: readonly IntegrationRequest[];
  readonly random: SerializedRandomState;
} {
  const random = restoreRandom(randomState);
  const cause = { system: 'divine', id: causeId } as const;
  // The place in the party instead of the name keeps the identifiers short enough.
  const party = session.party.characters.map(({ id }) => id);

  const requests = consequences.flatMap((consequence, index): IntegrationRequest[] => {
    const requestId = `divine:${causeId}:${index}`;
    if (consequence.kind === 'traversal') {
      const { area, effect, rounds } = consequence;
      const tiles = divineTiles(session, area, effect, origin);
      const count = area.kind === 'around' ? area.count : null;
      const coordinates =
        count !== null && count < tiles.length
          ? sampleWithoutReplacement(random, tiles, count).sort(compareHexes)
          : tiles;
      if (coordinates.length === 0) return [];
      return [
        { type: 'change-traversal', changeId: requestId, cause, coordinates, effect, rounds },
      ];
    }
    return characterIds.map((characterId): IntegrationRequest => {
      const subject = { kind: 'character', characterId } as const;
      switch (consequence.kind) {
        case 'effect':
          return {
            type: 'apply-effect',
            effectId: `${requestId}:${party.indexOf(characterId)}`,
            definitionId: consequence.definitionId,
            subject,
            cause,
            duration: { clock: 'world', rounds: consequence.rounds },
          };
        case 'remove-effects':
          return {
            type: 'remove-effects',
            select: { by: 'definition', definitionId: consequence.definitionId, subject },
            cause,
          };
        case 'health':
          return { type: 'change-health', subject, amount: consequence.amount, cause };
      }
    });
  });
  return { requests, random: random.serialize() };
}
