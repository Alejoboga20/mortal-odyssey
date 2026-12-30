import { hexesInRadius, hexKey, hexToWorld, type HexCoordinate } from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { createBoardModel } from '../adapters/board-model.ts';
import type { ExplorationStatus } from '../types.ts';
import { ExplorationField } from './exploration-field.ts';

const coordinates = hexesInRadius({ q: 0, r: 0 }, 2);
const modelWith = (
  statusOf: (coordinate: HexCoordinate) => ExplorationStatus,
  terrainId = 'plains',
) =>
  createBoardModel(
    {
      tiles: coordinates.map((coordinate) => ({
        coordinate,
        terrainId,
        elevation: 0,
        traversable: true,
        movementCost: 1,
      })),
    },
    {
      exploration: coordinates.map((coordinate) => ({ coordinate, status: statusOf(coordinate) })),
    },
  );
const byColumn = modelWith(({ q }) => {
  if (q < 0) return 'visible';
  return q === 0 ? 'discovered' : 'unknown';
});

/** Red and green, from 0 to 1, at a place on the ground. */
function read({ area, size, pixels }: ExplorationField, x: number, z: number) {
  const column = Math.floor(((x - area.minX) / area.width) * size.columns);
  const row = Math.floor(((z - area.minZ) / area.depth) * size.rows);
  const at = (row * size.columns + column) * 4;
  return { unknown: (pixels[at] ?? 0) / 255, remembered: (pixels[at + 1] ?? 0) / 255 };
}

describe('ExplorationField', () => {
  it('holds the status of every tile at its middle', () => {
    const field = new ExplorationField(byColumn);
    for (const { view, status } of byColumn.tiles) {
      const { x, z } = hexToWorld(view.coordinate, 1);
      expect(read(field, x, z), hexKey(view.coordinate)).toEqual({
        unknown: status === 'unknown' ? 1 : 0,
        remembered: status === 'discovered' ? 1 : 0,
      });
    }
  });

  it('is soft between tiles, and empty away from the board', () => {
    const field = new ExplorationField(byColumn);
    const border = hexToWorld({ q: 0.5, r: 0 }, 1);
    expect(read(field, border.x, border.z).unknown).toBeGreaterThan(0.2);
    expect(read(field, border.x, border.z).unknown).toBeLessThan(0.8);
    expect(read(field, field.area.minX + 0.01, field.area.minZ + 0.01)).toEqual({
      unknown: 0,
      remembered: 0,
    });
  });

  it('knows nothing about terrain', () => {
    const status = () => 'unknown' as const;
    expect(new ExplorationField(modelWith(status, 'forest')).pixels).toEqual(
      new ExplorationField(modelWith(status, 'plains')).pixels,
    );
  });

  it('follows a change gradually, and then rests', () => {
    const field = new ExplorationField(modelWith(() => 'unknown'));
    expect(field.advance(1)).toBe(false);
    field.show(modelWith(() => 'visible'));
    expect(field.advance(0.1)).toBe(true);
    const { unknown } = read(field, 0, 0);
    expect(unknown).toBeGreaterThan(0.3);
    expect(unknown).toBeLessThan(0.9);
    for (let step = 0; step < 40; step += 1) field.advance(0.1);
    expect(read(field, 0, 0).unknown).toBe(0);
    expect(field.advance(0.1)).toBe(false);
  });
});
