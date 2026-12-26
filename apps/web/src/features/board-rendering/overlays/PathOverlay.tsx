import { useMemo } from 'react';

import { findTiles } from '../adapters/board-model.ts';
import { useBoard } from '../components/board-context.ts';
import { Instances } from '../terrain/Instances.tsx';
import type { HexCoordinate } from '../types.ts';
import { OVERLAY_LIFT } from './layers.ts';
import { pathSegments } from './path-segments.ts';
import { TileShape } from './TileOverlays.tsx';

interface Props {
  /** From start to destination. Empty shows nothing. Coordinates off the board are skipped. */
  path: readonly HexCoordinate[];
}

/** A line along the tiles, a disc at the start and a pin at the destination. */
export function PathOverlay({ path }: Props) {
  const { model, resources } = useBoard();
  const { geometries, materials } = resources;
  const { tileRadius } = model.layout;
  const segments = useMemo(() => {
    const points = findTiles(model, path).map(({ surface }) => surface);
    return pathSegments(points, tileRadius, OVERLAY_LIFT.path * tileRadius);
  }, [model, path, tileRadius]);
  const start = path[0] ?? null;
  const destination = path.length > 1 ? (path.at(-1) ?? null) : null;
  return (
    <>
      <Instances
        geometry={geometries.box}
        material={materials.overlays.path}
        placements={segments}
      />
      <TileShape
        coordinate={start}
        geometry={geometries.disc}
        material={materials.overlays.pathStart}
        lift={OVERLAY_LIFT.pathDisc + 0.05}
      />
      <TileShape
        coordinate={destination}
        geometry={geometries.pin}
        material={materials.overlays.destination}
      />
    </>
  );
}
