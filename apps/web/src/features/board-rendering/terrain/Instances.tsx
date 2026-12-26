import { useEffect, useMemo } from 'react';
import type { BufferGeometry, Color, Material, Matrix4 } from 'three';

import type { BoardTile } from '../adapters/board-model.ts';
import { TileInstances } from './tile-instances.ts';

interface Props {
  geometry: BufferGeometry;
  material: Material;
  placements: readonly Matrix4[];
  /** In the order of the placements, for shapes that can be pointed at. */
  tiles?: readonly BoardTile[];
  tints?: readonly Color[];
  hasShadow?: boolean;
  renderOrder?: number;
}

/**
 * Draws a `TileInstances`. Its arrays must keep their identity between renders. A `primitive`,
 * because React Three Fiber would otherwise dispose the shared geometry and material with it.
 */
export function Instances({
  geometry,
  material,
  placements,
  tiles,
  tints,
  hasShadow = false,
  renderOrder = 0,
}: Props) {
  const mesh = useMemo(
    () => new TileInstances(geometry, material, placements, tiles, tints),
    [geometry, material, placements, tiles, tints],
  );
  useEffect(
    () => () => {
      mesh.dispose();
    },
    [mesh],
  );
  if (placements.length === 0) return null;
  return (
    <primitive
      object={mesh}
      castShadow={hasShadow}
      receiveShadow={hasShadow}
      renderOrder={renderOrder}
    />
  );
}
