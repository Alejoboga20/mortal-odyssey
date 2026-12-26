import { useMemo } from 'react';
import type { BufferGeometry, Material } from 'three';

import type { BoardTile } from '../adapters/board-model.ts';
import { useBoard } from '../components/board-context.ts';
import { Instances } from './Instances.tsx';
import { explorationTints, placeOnTiles } from './tile-instances.ts';

interface Props {
  readonly tiles: readonly BoardTile[];
}

export function ForestDecoration({ tiles }: Props) {
  const { geometries, materials } = useBoard().resources;
  const { trunk, canopy } = materials.decorations;
  return (
    <>
      <Decoration tiles={tiles} geometry={geometries.treeTrunks} material={trunk} />
      <Decoration tiles={tiles} geometry={geometries.treeCanopies} material={canopy} />
    </>
  );
}

export function MountainDecoration({ tiles }: Props) {
  const { geometries, materials } = useBoard().resources;
  return (
    <Decoration tiles={tiles} geometry={geometries.peaks} material={materials.decorations.rock} />
  );
}

function Decoration({
  tiles,
  geometry,
  material,
}: Props & { geometry: BufferGeometry; material: Material }) {
  const { model } = useBoard();
  const placements = useMemo(
    () => placeOnTiles(tiles, model.layout.tileRadius),
    [tiles, model.layout],
  );
  const tints = useMemo(() => explorationTints(tiles, model), [tiles, model]);
  return (
    <Instances
      geometry={geometry}
      material={material}
      placements={placements}
      tiles={tiles}
      tints={tints}
      hasShadow
    />
  );
}
