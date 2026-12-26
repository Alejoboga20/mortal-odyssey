import { Color, Mesh, Raycaster, Vector3, type BufferGeometry, type Material } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createBoardModel } from '../adapters/board-model.ts';
import { pathSegments } from '../overlays/path-segments.ts';
import { LabelSheet } from '../overlays/label-sheet.ts';
import { DIAGNOSTIC_BOARD_THEME } from '../theme.ts';
import type { HexTileView } from '../types.ts';
import { createBoardResources, createTilePrism } from './resources.ts';
import { explorationTints, placePrisms, resolveTile, TileInstances } from './tile-instances.ts';

const tile = (q: number, r: number, elevation = 0): HexTileView => ({
  coordinate: { q, r },
  terrainId: 'grass',
  elevation,
  traversable: true,
  movementCost: 1,
});
const model = createBoardModel({ tiles: [tile(0, 0), tile(-1, 0, 2), tile(2, -3, -1)] });
const resources = createBoardResources(DIAGNOSTIC_BOARD_THEME);
afterEach(() => {
  resources.dispose();
});

describe('tile geometry', () => {
  it('is a unit prism with corners at the north and south', () => {
    const prism = createTilePrism();
    prism.computeBoundingBox();
    const { min, max } = prism.boundingBox ?? {};
    expect([min?.y, max?.y]).toEqual([0, 1]);
    expect(max?.z).toBeCloseTo(1);
    expect(max?.x).toBeCloseTo(Math.sqrt(3) / 2);
  });

  it('has flat sides and a top that faces up', () => {
    const normals = createTilePrism().getAttribute('normal');
    for (let index = 0; index < normals.count; index += 1) {
      const y = Math.abs(normals.getY(index));
      expect(Math.min(y, 1 - y)).toBeCloseTo(0);
    }
  });

  it('draws flat overlays facing up', () => {
    const { hexagon, thinRing, thickRing, cross, disc, diamond } = resources.geometries;
    for (const geometry of [hexagon, thinRing, thickRing, cross, disc, diamond]) {
      expect(geometry.getAttribute('normal').getY(0)).toBeCloseTo(1);
    }
  });
});

describe('TileInstances', () => {
  const createTiles = () =>
    new TileInstances(
      resources.geometries.prism,
      resources.materials.fallbackTerrain,
      placePrisms(model.tiles, model),
      model.tiles,
      explorationTints(model.tiles, model),
    );

  it('resolves what a ray hits to its coordinate, with the surface at its height', () => {
    const instances = createTiles();
    for (const { view, surface } of model.tiles) {
      const ray = new Raycaster(new Vector3(surface.x, 50, surface.z), new Vector3(0, -1, 0));
      const [hit] = ray.intersectObject(instances);
      expect(hit?.point.y).toBeCloseTo(surface.y);
      expect(resolveTile(instances, hit?.instanceId)?.view).toBe(view);
    }
  });

  it('resolves nothing for other objects', () => {
    expect(resolveTile(new Mesh(), 0)).toBeNull();
    expect(resolveTile(createTiles(), undefined)).toBeNull();
    expect(resolveTile(createTiles(), 99)).toBeNull();
  });

  it('tints discovered tiles, and leaves unknown ones to their own material', () => {
    const explored = createBoardModel(
      { tiles: [tile(0, 0), tile(1, 0), tile(2, 0)] },
      {
        exploration: [
          { coordinate: { q: 0, r: 0 }, status: 'visible' },
          { coordinate: { q: 1, r: 0 }, status: 'discovered' },
        ],
      },
    );
    const { visible, discovered } = DIAGNOSTIC_BOARD_THEME.explorationTints;
    expect(explorationTints(explored.tiles, explored)).toEqual([
      new Color(visible),
      new Color(discovered),
      new Color('#ffffff'),
    ]);
  });
});

describe('resources', () => {
  it('are all disposed with the board', () => {
    const own = createBoardResources(DIAGNOSTIC_BOARD_THEME);
    const { terrain, decorations, overlays, ...materials } = own.materials;
    const all: (BufferGeometry | Material)[] = [
      ...Object.values(own.geometries),
      ...terrain.values(),
      ...Object.values(decorations),
      ...Object.values(overlays),
      ...Object.values(materials),
    ];
    const onDispose = vi.fn();
    for (const resource of all) {
      (resource as Material).addEventListener('dispose', onDispose);
    }
    own.dispose();
    expect(onDispose).toHaveBeenCalledTimes(all.length);
  });
});

describe('pathSegments', () => {
  const at = (x: number, y: number) => ({ x, y, z: 0 });
  const heights = (points: { x: number; y: number; z: number }[]) =>
    pathSegments(points, 1, 0).map((matrix) => new Vector3().setFromMatrixPosition(matrix).y);

  it('draws two flat halves per step, and a riser where the height changes', () => {
    expect(heights([at(0, 0), at(2, 0)])).toEqual([0, 0]);
    expect(heights([at(0, 0), at(2, 1), at(4, 1)])).toEqual([0, 1, 0.5, 1, 1]);
  });

  it('draws nothing without a step', () => {
    expect(pathSegments([], 1, 0)).toEqual([]);
    expect(pathSegments([at(0, 0)], 1, 0)).toEqual([]);
    expect(pathSegments([at(0, 0), at(0, 0)], 1, 0)).toEqual([]);
  });
});

describe('LabelSheet', () => {
  it('has one quad per label, around its place', () => {
    const position = { x: 3, y: 1, z: -2 };
    const sheet = new LabelSheet(
      [
        { text: 'a', position },
        { text: 'b', position },
      ],
      1,
    );
    sheet.face(new Mesh().quaternion);
    sheet.geometry.computeBoundingBox();
    const center = sheet.geometry.boundingBox?.getCenter(new Vector3());
    expect(center?.distanceTo(new Vector3(3, 1, -2))).toBeCloseTo(0);
    expect(sheet.geometry.index?.count).toBe(12);
    sheet.dispose();
    expect(new LabelSheet([], 1).geometry.index?.count).toBe(0);
  });
});
