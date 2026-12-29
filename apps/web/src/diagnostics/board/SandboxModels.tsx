import { hexKey } from '@mortal-odyssey/game-core';
import { useEffect, useMemo, useState } from 'react';
import { MathUtils, Matrix4, type Mesh } from 'three';

import type { BoardTile } from '../../features/board-rendering/index.ts';
import { explorationTints, Instances, useBoard } from '../../features/board-rendering/scene.ts';
import { loadModel, type LoadedModel } from '../../models/load-model.ts';
import { isMesh } from '../../models/measure-model.ts';
import { assetUrl, fetchAssetLibrary } from '../../services/asset-library.ts';
import { useBoardSandboxStore } from './board-sandbox-store.ts';
import { fixtureOf } from './diagnostic-game.ts';
import type { ModelPlacement } from './fixtures.ts';

/**
 * Models of the asset registry on the tiles of the fixture. A decoration of the board renderer, so
 * it gets known tiles only, and pointing at a model points at its tile.
 */
export function SandboxModels({ tiles }: { readonly tiles: readonly BoardTile[] }) {
  const placements = useBoardSandboxStore(({ game }) => fixtureOf(game.setup).models);
  const models = useModels(placements);
  return [...models].map(([assetId, model]) => (
    <ModelInstances
      key={assetId}
      model={model}
      placements={placements}
      assetId={assetId}
      tiles={tiles}
    />
  ));
}

const NO_MODELS: ReadonlyMap<string, LoadedModel> = new Map();

/** Loads each model once, however often it is placed. */
function useModels(placements: readonly ModelPlacement[]): ReadonlyMap<string, LoadedModel> {
  const [loaded, setLoaded] = useState({ placements, models: NO_MODELS });

  useEffect(() => {
    const report = useBoardSandboxStore.getState().setModelStatus;
    const ids = [...new Set(placements.map(({ assetId }) => assetId))];
    if (ids.length === 0) return;
    const controller = new AbortController();
    const models = new Map<string, LoadedModel>();
    const dispose = () => {
      for (const model of models.values()) model.dispose();
    };

    const load = async () => {
      const { assets } = await fetchAssetLibrary(controller.signal);
      await Promise.all(
        ids.map(async (id) => {
          const asset = assets.find((each) => each.id === id);
          if (!asset) throw new Error(`The asset registry has no "${id}"`);
          models.set(id, await loadModel(assetUrl(asset.runtimePath), controller.signal));
        }),
      );
    };
    report('loading');
    load().then(
      () => {
        if (controller.signal.aborted) {
          dispose();
          return;
        }
        setLoaded({ placements, models });
        report(`${placements.length} instances of ${models.size} models`);
      },
      (error: unknown) => {
        dispose();
        if (controller.signal.aborted) return;
        report(`failed: ${error instanceof Error ? error.message : String(error)}`);
      },
    );
    return () => {
      controller.abort();
      dispose();
      report('none');
    };
  }, [placements]);

  // Those of the previous fixture are disposed.
  return loaded.placements === placements ? loaded.models : NO_MODELS;
}

interface InstancesProps {
  readonly model: LoadedModel;
  readonly assetId: string;
  readonly placements: readonly ModelPlacement[];
  readonly tiles: readonly BoardTile[];
}

/** One draw call per mesh of the model. */
function ModelInstances({ model, assetId, placements, tiles }: InstancesProps) {
  const { model: board } = useBoard();
  const { standing, tints } = useMemo(() => {
    const tilesByKey = new Map(tiles.map((tile) => [hexKey(tile.view.coordinate), tile]));
    const found = placements.flatMap((placement) => {
      const tile = tilesByKey.get(hexKey(placement.coordinate));
      return tile && placement.assetId === assetId ? [{ tile, placement }] : [];
    });
    const onTiles = found.map(({ tile }) => tile);
    return {
      standing: { tiles: onTiles, placements: found },
      tints: explorationTints(onTiles, board),
    };
  }, [assetId, placements, tiles, board]);

  const meshes = useMemo(() => {
    model.scene.updateMatrixWorld(true);
    const result: Mesh[] = [];
    model.scene.traverse((object) => {
      if (isMesh(object)) result.push(object);
    });
    const { tileRadius } = board.layout;
    const roots = standing.placements.map(({ tile, placement }) => {
      const { x, y, z } = tile.surface;
      const scale = placement.scale * tileRadius;
      // The origin of a model is where it touches the ground: see docs/ASSET_PIPELINE.md.
      return new Matrix4()
        .makeTranslation(x, y, z)
        .multiply(new Matrix4().makeRotationY(MathUtils.degToRad(placement.degrees)))
        .multiply(new Matrix4().makeScale(scale, scale, scale));
    });
    return result.flatMap((mesh) => {
      const [material] = [mesh.material].flat();
      const matrices = roots.map((root) => root.clone().multiply(mesh.matrixWorld));
      return material ? [{ mesh, material, matrices }] : [];
    });
  }, [model, standing, board]);

  return meshes.map(({ mesh, material, matrices }) => (
    <Instances
      key={mesh.uuid}
      geometry={mesh.geometry}
      material={material}
      placements={matrices}
      tiles={standing.tiles}
      tints={tints}
      hasShadow
    />
  ));
}
