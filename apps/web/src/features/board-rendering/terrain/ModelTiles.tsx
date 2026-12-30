import { useMemo } from 'react';

import { Instances } from './Instances.tsx';
import { batchTiles, type ModelTile } from './model-tiles.ts';

/**
 * Terrain made of models, for `HexBoard`. One draw call per mesh of each model, however many tiles
 * use it. Keep the array's identity while nothing changes.
 */
export function ModelTiles({ tiles }: { tiles: readonly ModelTile[] }) {
  const batches = useMemo(() => batchTiles(tiles), [tiles]);
  return batches.map(({ mesh, material, placements, tiles: placed }) => (
    <Instances
      key={mesh.uuid}
      geometry={mesh.geometry}
      material={material}
      placements={placements}
      tiles={placed}
      hasShadow
    />
  ));
}
