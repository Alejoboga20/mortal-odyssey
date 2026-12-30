import { Matrix4, type Material, type Mesh, type Object3D } from 'three';

import { isMesh } from '../../../models/measure-model.ts';
import type { BoardTile } from '../adapters/board-model.ts';

export interface ModelTile {
  readonly tile: BoardTile;
  /** Of the pipeline, made for a tile of radius 1. The same object for equal tiles. */
  readonly model: Object3D;
  /** Sixths of a full turn, counter-clockwise seen from above. */
  readonly turns: number;
  /** Nodes that this tile goes without, such as its plants below a building. */
  readonly without?: readonly string[];
}

interface Batch {
  readonly mesh: Mesh;
  readonly material: Material;
  readonly placements: Matrix4[];
  readonly tiles: BoardTile[];
}

/** One batch per mesh of each model, with all tiles that show it. */
export function batchTiles(tiles: readonly ModelTile[]): Batch[] {
  const batches = new Map<Mesh, Batch>();
  const meshesOf = new Map<Object3D, Mesh[]>();
  for (const { tile, model, turns, without = [] } of tiles) {
    let meshes = meshesOf.get(model);
    if (!meshes) {
      meshes = [];
      model.updateMatrixWorld(true);
      model.traverse((object) => {
        if (isMesh(object)) meshes?.push(object);
      });
      meshesOf.set(model, meshes);
    }
    const { x, y, z } = tile.surface;
    const root = new Matrix4().makeRotationY((turns * Math.PI) / 3).setPosition(x, y, z);
    for (const mesh of meshes) {
      const [material] = [mesh.material].flat();
      if (!material || without.includes(mesh.name)) continue;
      let batch = batches.get(mesh);
      if (!batch) {
        batch = { mesh, material, placements: [], tiles: [] };
        batches.set(mesh, batch);
      }
      batch.placements.push(root.clone().multiply(mesh.matrixWorld));
      batch.tiles.push(tile);
    }
  }
  return [...batches.values()];
}
