import { describe, expect, it } from 'vitest';

import {
  createBoardModel,
  findTile,
  hexKey,
  type HexCoordinate,
} from '../../features/board-rendering/index.ts';
import { HEX_NEIGHBORS } from '../../features/board-rendering/adapters/hex-layout.ts';
import { BOARD_FIXTURES } from './fixtures.ts';

const isNeighbor = (a: HexCoordinate, b: HexCoordinate) =>
  HEX_NEIGHBORS.some(({ q, r }) => a.q + q === b.q && a.r + r === b.r);

describe.each(BOARD_FIXTURES.map((fixture) => [fixture.id, fixture] as const))(
  'fixture %s',
  (_, fixture) => {
    const model = createBoardModel(fixture.board);
    const onBoard = (coordinate: HexCoordinate) => findTile(model, coordinate) !== undefined;

    it('is plain data without repeated coordinates', () => {
      expect(model.tiles).toHaveLength(fixture.board.tiles.length);
      expect(JSON.parse(JSON.stringify(fixture.board))).toEqual(fixture.board);
    });

    it('has a connected path with one cost per tile', () => {
      expect(fixture.pathCosts).toHaveLength(fixture.path.length);
      expect(fixture.path.every(onBoard)).toBe(true);
      for (const [index, tile] of fixture.path.entries()) {
        const previous = fixture.path[index - 1];
        if (previous) expect(isNeighbor(previous, tile)).toBe(true);
      }
    });

    it('describes only its own tiles', () => {
      const reachable = fixture.reachable.map(({ coordinate }) => coordinate);
      for (const coordinate of [...reachable, ...fixture.blocked, ...fixture.markers]) {
        expect(onBoard(coordinate), hexKey(coordinate)).toBe(true);
      }
      const keys = new Set(reachable.map(hexKey));
      expect(fixture.blocked.some((coordinate) => keys.has(hexKey(coordinate)))).toBe(false);
      if (fixture.exploration) {
        expect(fixture.exploration.map(({ coordinate }) => hexKey(coordinate)).sort()).toEqual(
          [...model.tilesByKey.keys()].sort(),
        );
      }
    });
  },
);
