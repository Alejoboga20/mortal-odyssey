import { useMemo } from 'react';
import type { Material } from 'three';

import type { BoardTile } from '../adapters/board-model.ts';
import { useBoard } from '../components/board-context.ts';
import type { DecorationComponent } from './decorations.ts';
import { Instances } from './Instances.tsx';
import { explorationTints, placePrisms } from './tile-instances.ts';

interface Props {
  /** By terrain. Terrain without one shows only its surface. */
  decorations: Readonly<Record<string, DecorationComponent>>;
}

/** Every tile, with one draw call per kind of terrain. */
export function Terrain({ decorations }: Props) {
  const { model, resources } = useBoard();
  const { concealed, byTerrain } = useMemo(() => groupTiles(model.tiles), [model]);
  const { terrain, fallbackTerrain, concealed: concealedMaterial } = resources.materials;
  return (
    <>
      <Prisms tiles={concealed} material={concealedMaterial} />
      {[...byTerrain].map(([terrainId, tiles]) => {
        const Decoration = Object.hasOwn(decorations, terrainId) ? decorations[terrainId] : null;
        return (
          <group key={terrainId}>
            <Prisms tiles={tiles} material={terrain.get(terrainId) ?? fallbackTerrain} />
            {Decoration && <Decoration tiles={tiles} />}
          </group>
        );
      })}
    </>
  );
}

function Prisms({ tiles, material }: { tiles: readonly BoardTile[]; material: Material }) {
  const { model, resources } = useBoard();
  const placements = useMemo(() => placePrisms(tiles, model), [tiles, model]);
  const tints = useMemo(() => explorationTints(tiles, model), [tiles, model]);
  return (
    <Instances
      geometry={resources.geometries.prism}
      material={material}
      placements={placements}
      tiles={tiles}
      tints={tints}
      hasShadow
    />
  );
}

/** Unknown tiles are drawn alike and without decoration, whatever they are. */
function groupTiles(tiles: readonly BoardTile[]) {
  const concealed: BoardTile[] = [];
  const byTerrain = new Map<string, BoardTile[]>();
  for (const tile of tiles) {
    if (tile.status === 'unknown') {
      concealed.push(tile);
      continue;
    }
    const group = byTerrain.get(tile.view.terrainId);
    if (group) group.push(tile);
    else byTerrain.set(tile.view.terrainId, [tile]);
  }
  return { concealed, byTerrain };
}
