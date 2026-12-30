import { hexKey } from '@mortal-odyssey/game-core';
import { Matrix4, type Material, type Mesh } from 'three';

import type { ContextScale } from '../../features/board-rendering/context-scale.ts';
import { findTile, type BoardModel } from '../../features/board-rendering/index.ts';
import type { ModelTile } from '../../features/board-rendering/terrain/model-tiles.ts';
import type { Models } from '../../hooks/use-models.ts';
import { isMesh } from '../../models/measure-model.ts';
import * as combat from './combat-layout.ts';
import * as exploration from './exploration-layout.ts';
import { FIGURE_ASSETS } from './figures.ts';
import { TEMPLES } from './golden-scene-store.ts';
import { TILE_PATHS, type PropPlacement, type TilePlacement } from './placement.ts';

/*
 * From placements to what is really drawn. The board model decides what may be: whatever stands on a tile
 * that it calls unknown is left out here, so there is nothing below the fog that could cast a shadow,
 * be pointed at or shine through.
 */

export const GOLDEN_ASSETS: readonly string[] = [
  ...FIGURE_ASSETS,
  ...Object.keys(TILE_PATHS),
  ...TEMPLES,
  ...new Set([...exploration.PROPS, ...combat.PROPS].map(({ assetId }) => assetId)),
];

/** Terrain of the known tiles. */
export function modelTiles(
  models: Models,
  board: BoardModel,
  tiles: readonly TilePlacement[],
  props: readonly PropPlacement[],
): readonly ModelTile[] {
  const built = new Set(
    props
      .filter(({ scaleOf }) => scaleOf === 'building')
      .map(({ coordinate }) => hexKey(coordinate)),
  );
  return tiles.flatMap(({ coordinate, assetId, turns, isBare }) => {
    const tile = findTile(board, coordinate);
    const model = models.get(assetId)?.scene;
    if (!tile || tile.status === 'unknown' || !model) return [];
    // Plants would grow through the steps of a building.
    return [
      {
        tile,
        model,
        turns,
        without: isBare || built.has(hexKey(coordinate)) ? ['decorations'] : [],
      },
    ];
  });
}

/** Everything that stands on known tiles, with one batch per mesh of each model. */
export function batchProps(
  models: Models,
  board: BoardModel,
  scales: ContextScale,
  placements: readonly PropPlacement[],
) {
  const batches = new Map<Mesh, { mesh: Mesh; material: Material; matrices: Matrix4[] }>();
  for (const placement of placements) {
    const { assetId, node, coordinate, offset = [0, 0], turn = 0, scaleOf, size = 1 } = placement;
    const tile = findTile(board, coordinate);
    const scene = models.get(assetId)?.scene;
    if (!tile || tile.status === 'unknown' || !scene) continue;
    const root = node ? scene.getObjectByName(node) : scene;
    if (!root) throw new Error(`${assetId} has no node "${node ?? ''}"`);
    scene.updateMatrixWorld(true);
    const toOrigin = root.matrixWorld.clone().invert();
    const { tileRadius } = board.layout;
    const scale = scales[scaleOf] * size * tileRadius;
    const { x, y, z } = tile.surface;
    const place = new Matrix4()
      .makeTranslation(x + offset[0] * tileRadius, y, z + offset[1] * tileRadius)
      .multiply(new Matrix4().makeRotationY((turn * Math.PI) / 180))
      .multiply(new Matrix4().makeScale(scale, scale, scale))
      .multiply(toOrigin);
    root.traverse((mesh) => {
      if (!isMesh(mesh)) return;
      const [material] = [mesh.material].flat();
      if (!material) return;
      const batch = batches.get(mesh) ?? { mesh, material, matrices: [] };
      batches.set(mesh, batch);
      batch.matrices.push(place.clone().multiply(mesh.matrixWorld));
    });
  }
  return [...batches.values()];
}
