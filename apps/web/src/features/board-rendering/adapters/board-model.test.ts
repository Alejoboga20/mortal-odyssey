import { HEX_DIRECTIONS, hexKey, hexToWorld, worldToHex } from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { DIAGNOSTIC_BOARD_THEME } from '../theme.ts';
import type { HexCoordinate, HexTileView } from '../types.ts';
import { createBoardModel, findTile, findTiles } from './board-model.ts';
import { DEFAULT_BOARD_LAYOUT, isSameHex } from './hex-layout.ts';

const tile = (q: number, r: number, changes: Partial<HexTileView> = {}): HexTileView => ({
  coordinate: { q, r },
  terrainId: 'grass',
  elevation: 0,
  traversable: true,
  movementCost: 1,
  ...changes,
});

describe('layout', () => {
  it('places pointy-top hexagons, also at negative coordinates', () => {
    expect(hexToWorld({ q: 0, r: 0 }, 2)).toEqual({ x: 0, z: 0 });
    expect(hexToWorld({ q: 1, r: 0 }, 2).x).toBeCloseTo(2 * Math.sqrt(3));
    const { x, z } = hexToWorld({ q: -2, r: -3 }, 1);
    expect(x).toBeCloseTo(-3.5 * Math.sqrt(3));
    expect(z).toBeCloseTo(-4.5);
  });

  it('puts all six neighbours at the same distance, so that tiles touch', () => {
    for (const offset of HEX_DIRECTIONS) {
      const { x, z } = hexToWorld(offset, 1);
      expect(Math.hypot(x, z)).toBeCloseTo(Math.sqrt(3));
    }
  });

  it('compares coordinates by value', () => {
    expect(isSameHex({ q: 1, r: 2 }, { q: 1, r: 2 })).toBe(true);
    expect(isSameHex({ q: 1, r: 2 }, { q: 2, r: 1 })).toBe(false);
    expect(isSameHex(null, null)).toBe(true);
    expect(isSameHex(null, { q: 0, r: 0 })).toBe(false);
  });
});

describe('createBoardModel', () => {
  it('keeps the view, and derives the surface from elevation and terrain', () => {
    const hill = tile(-1, 2, { elevation: 2 });
    const water = tile(0, 0, { terrainId: 'water' });
    const model = createBoardModel({ tiles: [hill, water] });
    expect(findTile(model, { q: -1, r: 2 })?.view).toBe(hill);
    expect(findTile(model, { q: -1, r: 2 })?.surface.y).toBeCloseTo(
      2 * DEFAULT_BOARD_LAYOUT.elevationStep,
    );
    expect(findTile(model, { q: 0, r: 0 })?.surface.y).toBeLessThan(0);
    expect(findTile(model, { q: 9, r: 9 })).toBeUndefined();
  });

  it('accepts terrain without a style, and draws a coordinate once', () => {
    const first = tile(0, 0, { terrainId: 'constructor' });
    const model = createBoardModel({ tiles: [first, tile(0, 0)] });
    expect(model.tiles).toHaveLength(1);
    expect(model.tiles[0]?.view).toBe(first);
    expect(model.tiles[0]?.surface.y).toBe(0);
  });

  it('finds tiles in the given order, without those off the board', () => {
    const model = createBoardModel({ tiles: [tile(0, 0), tile(1, 0)] });
    const wanted: HexCoordinate[] = [
      { q: 1, r: 0 },
      { q: 5, r: 5 },
      { q: 0, r: 0 },
    ];
    expect(findTiles(model, wanted).map(({ view }) => hexKey(view.coordinate))).toEqual([
      '1,0',
      '0,0',
    ]);
  });

  it('shows every tile unless exploration is supplied', () => {
    const board = { tiles: [tile(0, 0), tile(1, 0, { elevation: 3 }), tile(2, 0)] };
    expect(createBoardModel(board).tiles.map(({ status }) => status)).toEqual([
      'visible',
      'visible',
      'visible',
    ]);
    const explored = createBoardModel(board, {
      exploration: [
        { coordinate: { q: 0, r: 0 }, status: 'discovered' },
        { coordinate: { q: 2, r: 0 }, status: 'visible' },
      ],
    });
    expect(explored.tiles.map(({ status }) => status)).toEqual([
      'discovered',
      'unknown',
      'visible',
    ]);
    // Its height would say something about it.
    expect(explored.tiles[1]?.surface.y).toBe(0);
  });

  it('measures the board alike, whatever is explored', () => {
    const board = { tiles: [tile(-2, 0, { elevation: 3 }), tile(2, 0, { elevation: -1 })] };
    const { bounds } = createBoardModel(board);
    expect(createBoardModel(board, { exploration: [] }).bounds).toEqual(bounds);
    expect(bounds.maxX).toBeCloseTo(2 * Math.sqrt(3));
    expect(bounds.radius).toBeCloseTo(2 * Math.sqrt(3) + 1);
    expect(bounds.minY).toBeLessThan(0);
    expect(createBoardModel({ tiles: [] }).bounds.radius).toBe(1);
  });

  it('places tiles where the engine finds them again', () => {
    const { tiles, layout } = createBoardModel({ tiles: [tile(-3, 5), tile(4, -2), tile(7, 7)] });
    for (const { view, surface } of tiles) {
      expect(worldToHex(surface, layout.tileRadius)).toEqual(view.coordinate);
    }
  });

  it('uses a supplied extent, so that a view without heights does not move the camera', () => {
    const { bounds } = createBoardModel({ tiles: [tile(0, 0, { elevation: 4 })] });
    expect(createBoardModel({ tiles: [tile(0, 0)] }, { bounds }).bounds).toBe(bounds);
  });

  it('follows a different layout and theme', () => {
    const theme = {
      ...DIAGNOSTIC_BOARD_THEME,
      terrain: { grass: { color: '#fff', roughness: 1, surfaceOffset: 1 } },
    };
    const layout = { ...DEFAULT_BOARD_LAYOUT, tileRadius: 3, elevationStep: 2 };
    const model = createBoardModel({ tiles: [tile(1, 0, { elevation: 1 })] }, { theme, layout });
    expect(model.tiles[0]?.surface).toMatchObject({ x: 3 * Math.sqrt(3), y: 4, z: 0 });
  });
});
