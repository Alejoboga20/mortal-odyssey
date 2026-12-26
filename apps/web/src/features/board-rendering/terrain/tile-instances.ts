import {
  Color,
  InstancedMesh,
  Matrix4,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';

import type { BoardModel, BoardTile } from '../adapters/board-model.ts';

/** One draw call for many equal shapes. Knows which tile each of them belongs to. */
export class TileInstances extends InstancedMesh {
  readonly tiles: readonly BoardTile[];

  constructor(
    geometry: BufferGeometry,
    material: Material,
    placements: readonly Matrix4[],
    tiles: readonly BoardTile[] = [],
    tints?: readonly Color[],
  ) {
    super(geometry, material, placements.length);
    this.tiles = tiles;
    for (const [index, placement] of placements.entries()) this.setMatrixAt(index, placement);
    for (const [index, tint] of (tints ?? []).entries()) this.setColorAt(index, tint);
  }
}

/** The tile behind a hit of the raycaster, if the object belongs to one. */
export function resolveTile(object: Object3D, instanceId: number | undefined): BoardTile | null {
  if (!(object instanceof TileInstances) || instanceId === undefined) return null;
  return object.tiles[instanceId] ?? null;
}

/** Prisms from below the lowest tile up to each surface, so that no gap shows at a slope. */
export function placePrisms(tiles: readonly BoardTile[], model: BoardModel): Matrix4[] {
  const { tileRadius, tileInset, tileThickness } = model.layout;
  const radius = tileRadius - tileInset;
  const base = model.bounds.minY - tileThickness;
  return tiles.map(({ surface }) =>
    new Matrix4()
      .makeScale(radius, surface.y - base, radius)
      .setPosition(surface.x, base, surface.z),
  );
}

/** Shapes that stand or lie on the surface. */
export function placeOnTiles(tiles: readonly BoardTile[], tileRadius: number, lift = 0): Matrix4[] {
  return tiles.map(({ surface }) =>
    new Matrix4()
      .makeScale(tileRadius, tileRadius, tileRadius)
      .setPosition(surface.x, surface.y + lift, surface.z),
  );
}

export function explorationTints(tiles: readonly BoardTile[], model: BoardModel): Color[] {
  const { visible, discovered } = model.theme.explorationTints;
  const colors = { visible: new Color(visible), discovered: new Color(discovered) };
  const untinted = new Color('#ffffff');
  return tiles.map(({ status }) => (status === 'unknown' ? untinted : colors[status]));
}
