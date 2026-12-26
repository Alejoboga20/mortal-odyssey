import { useMemo } from 'react';
import type { BufferGeometry, Material } from 'three';

import { findTile, findTiles } from '../adapters/board-model.ts';
import { useBoard } from '../components/board-context.ts';
import { Instances } from '../terrain/Instances.tsx';
import { placeOnTiles } from '../terrain/tile-instances.ts';
import type { HexCoordinate } from '../types.ts';
import { OVERLAY_LIFT } from './layers.ts';

interface TileProps {
  /** Nothing is drawn for null, or for a coordinate that is not on the board. */
  coordinate: HexCoordinate | null;
}
interface TilesProps {
  /** Keep the array's identity while it does not change. */
  coordinates: readonly HexCoordinate[];
}

/** Thin outline. */
export function HoverOverlay({ coordinate }: TileProps) {
  const { geometries, materials } = useBoard().resources;
  return (
    <TileShape
      coordinate={coordinate}
      geometry={geometries.thinRing}
      material={materials.overlays.hover}
      lift={OVERLAY_LIFT.hover}
    />
  );
}

/** Thick outline. */
export function SelectionOverlay({ coordinate }: TileProps) {
  const { geometries, materials } = useBoard().resources;
  return (
    <TileShape
      coordinate={coordinate}
      geometry={geometries.thickRing}
      material={materials.overlays.selection}
      lift={OVERLAY_LIFT.selection}
    />
  );
}

/** Thin outline, and a pointer above the tile that decorations do not hide. */
export function CursorOverlay({ coordinate }: TileProps) {
  const { geometries, materials } = useBoard().resources;
  return (
    <>
      <TileShape
        coordinate={coordinate}
        geometry={geometries.thinRing}
        material={materials.overlays.cursor}
        lift={OVERLAY_LIFT.cursor}
      />
      <TileShape
        coordinate={coordinate}
        geometry={geometries.pointer}
        material={materials.overlays.cursor}
      />
    </>
  );
}

/** Filled hexagons. */
export function ReachableOverlay({ coordinates }: TilesProps) {
  const { geometries, materials } = useBoard().resources;
  return (
    <TileShapes
      coordinates={coordinates}
      geometry={geometries.hexagon}
      material={materials.overlays.reachable}
      lift={OVERLAY_LIFT.reachable}
    />
  );
}

/** Crosses. */
export function BlockedOverlay({ coordinates }: TilesProps) {
  const { geometries, materials } = useBoard().resources;
  return (
    <TileShapes
      coordinates={coordinates}
      geometry={geometries.cross}
      material={materials.overlays.blocked}
      lift={OVERLAY_LIFT.blocked}
    />
  );
}

/** Diamonds, for anything worth pointing out while debugging. */
export function MarkerOverlay({ coordinates }: TilesProps) {
  const { geometries, materials } = useBoard().resources;
  return (
    <TileShapes
      coordinates={coordinates}
      geometry={geometries.diamond}
      material={materials.overlays.marker}
      lift={OVERLAY_LIFT.marker}
    />
  );
}

interface ShapeProps {
  geometry: BufferGeometry;
  material: Material;
  lift?: number;
}

/** One shape on one tile. Moving it changes only its position. */
export function TileShape({ coordinate, geometry, material, lift = 0 }: TileProps & ShapeProps) {
  const { model } = useBoard();
  const tile = coordinate && findTile(model, coordinate);
  if (!tile) return null;
  const { x, y, z } = tile.surface;
  const { tileRadius } = model.layout;
  return (
    <mesh
      geometry={geometry}
      material={material}
      position={[x, y + lift * tileRadius, z]}
      scale={tileRadius}
      // Both are shared, and belong to the board.
      dispose={null}
    />
  );
}

function TileShapes({ coordinates, geometry, material, lift = 0 }: TilesProps & ShapeProps) {
  const { model } = useBoard();
  const { tileRadius } = model.layout;
  const placements = useMemo(
    () => placeOnTiles(findTiles(model, coordinates), tileRadius, lift * tileRadius),
    [model, coordinates, tileRadius, lift],
  );
  return <Instances geometry={geometry} material={material} placements={placements} />;
}
