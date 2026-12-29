import { hexKey, hexToWorld } from '@mortal-odyssey/game-core';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationMixer, Matrix4, type Mesh } from 'three';

import {
  createBoardModel,
  DEFAULT_BOARD_LAYOUT,
  type BoardModel,
} from '../../features/board-rendering/index.ts';
import {
  BoardCamera,
  BoardPointerControls,
  Instances,
} from '../../features/board-rendering/scene.ts';
import { attachToSocket } from '../../models/equipment.ts';
import { loadModel, type LoadedModel } from '../../models/load-model.ts';
import { isMesh } from '../../models/measure-model.ts';
import { DioramaLights } from '../../scenes/lighting/DioramaLights.tsx';
import { SceneCanvas } from '../../scenes/SceneCanvas.tsx';
import { assetUrl, fetchAssetLibrary } from '../../services/asset-library.ts';
import { frame, templeCamera } from './temple-camera.ts';
import {
  BOARD_SCALE,
  FACING,
  isBuiltOn,
  reviewAssetIds,
  SOLDIER,
  SOLDIER_ITEMS,
  SOLDIER_TILE,
  templePlacements,
  TILE_IDS,
  TILES,
  type TemplePlacement,
} from './temple-layout.ts';
import { useTempleReviewStore } from './temple-review-store.ts';

type Models = ReadonlyMap<string, LoadedModel>;

const { tileRadius } = DEFAULT_BOARD_LAYOUT;
const placeOf = ({ coordinate }: Pick<TemplePlacement, 'coordinate'>) => {
  const { x, z } = hexToWorld(coordinate, tileRadius);
  return [x, 0, z] as const;
};

/** The exported temples on the approved terrain, in the real renderer. A fixture for people to judge. */
export default function TempleReviewScene() {
  const models = useReviewModels();
  const board = useMemo(
    () =>
      createBoardModel({
        // The renderer's contract asks for rules too. Nothing here reads them.
        tiles: TILES.map(({ coordinate }) => ({
          coordinate,
          terrainId: 'plains',
          elevation: 0,
          traversable: true,
          movementCost: 1,
        })),
      }),
    [],
  );
  const layout = useTempleReviewStore((state) => state.layout);
  const temple = useTempleReviewStore((state) => state.temple);
  const temples = useMemo(() => templePlacements(layout, temple), [layout, temple]);
  const hasSoldier = useTempleReviewStore((state) => state.hasSoldier);
  const framing = useTempleReviewStore((state) => state.framing);
  useEffect(() => {
    // Also after the camera got its bounds, which frames the whole board.
    frame(framing);
  }, [framing, models]);

  return (
    <SceneCanvas>
      <color attach="background" args={['#b9c4c8']} />
      <BoardCamera rig={templeCamera} bounds={board.bounds} />
      <BoardPointerControls rig={templeCamera} />
      <DioramaLights reach={board.bounds.radius + 0.5} />
      {models && (
        <>
          <Tiles models={models} board={board} temples={temples} />
          {temples.map((placement) => (
            <Temple key={hexKey(placement.coordinate)} models={models} placement={placement} />
          ))}
          {hasSoldier && <Soldier models={models} />}
          <RenderSampler />
        </>
      )}
    </SceneCanvas>
  );
}

function useReviewModels(): Models | null {
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    const { update } = useTempleReviewStore.getState();
    const controller = new AbortController();
    const loaded = new Map<string, LoadedModel>();
    const dispose = () => {
      for (const model of loaded.values()) model.dispose();
    };
    const load = async () => {
      const { assets } = await fetchAssetLibrary(controller.signal);
      await Promise.all(
        reviewAssetIds.map(async (id) => {
          const asset = assets.find((each) => each.id === id);
          if (!asset) throw new Error(`The asset registry has no "${id}"`);
          const model = await loadModel(assetUrl(asset.runtimePath), controller.signal);
          model.scene.traverse((object) => {
            if (!isMesh(object)) return;
            object.castShadow = object.receiveShadow = true;
            // Animation moves skinned meshes out of the bounds of their rest pose.
            if ('isSkinnedMesh' in object) object.frustumCulled = false;
          });
          loaded.set(id, model);
        }),
      );
    };
    update({ status: 'loading' });
    load().then(
      () => {
        if (controller.signal.aborted) {
          dispose();
          return;
        }
        setModels(loaded);
        update({ status: 'ready' });
      },
      (error: unknown) => {
        dispose();
        if (controller.signal.aborted) return;
        update({ status: `failed: ${error instanceof Error ? error.message : String(error)}` });
      },
    );
    return () => {
      controller.abort();
      setModels(null);
      dispose();
    };
  }, []);
  return models;
}

/** One draw call per part of each variant. Tiles with a building have no plants and stones. */
function Tiles({
  models,
  board,
  temples,
}: {
  models: Models;
  board: BoardModel;
  temples: readonly TemplePlacement[];
}) {
  const parts = useMemo(
    () =>
      TILE_IDS.flatMap((assetId) => {
        const model = models.get(assetId);
        if (!model) return [];
        const placed = TILES.filter((tile) => tile.assetId === assetId).flatMap(
          ({ coordinate, turns }) => {
            const tile = board.tilesByKey.get(hexKey(coordinate));
            if (!tile) return [];
            const { x, y, z } = tile.surface;
            const turned = new Matrix4().makeRotationY((turns * Math.PI) / 3);
            const root = new Matrix4().makeTranslation(x, y, z).multiply(turned);
            return [{ root, isBuilt: isBuiltOn(coordinate, temples) }];
          },
        );
        model.scene.updateMatrixWorld(true);
        const meshes: Mesh[] = [];
        model.scene.traverse((object) => {
          if (isMesh(object)) meshes.push(object);
        });
        return meshes.map((mesh) => ({
          mesh,
          matrices: placed
            .filter(({ isBuilt }) => !(isBuilt && mesh.name === 'decorations'))
            .map(({ root }) => root.clone().multiply(mesh.matrixWorld)),
        }));
      }),
    [models, board, temples],
  );
  return parts.flatMap(({ mesh, matrices }) => {
    const [material] = [mesh.material].flat();
    if (!material || matrices.length === 0) return [];
    return (
      <Instances
        // Instanced meshes cannot grow, so another number needs another one.
        key={`${mesh.uuid} ${matrices.length}`}
        geometry={mesh.geometry}
        material={material}
        placements={matrices}
        hasShadow
      />
    );
  });
}

/** Every variant stands at the same place, turned and scaled alike. Only the file changes. */
function Temple({ models, placement }: { models: Models; placement: TemplePlacement }) {
  const model = models.get(placement.assetId);
  const hasOrnaments = useTempleReviewStore((state) => state.hasOrnaments);
  useEffect(() => {
    const ornaments = model?.scene.getObjectByName('ornaments');
    if (ornaments) ornaments.visible = hasOrnaments;
  }, [model, hasOrnaments]);
  if (!model) return null;
  return (
    <group
      position={[...placeOf(placement)]}
      rotation={[0, FACING, 0]}
      scale={BOARD_SCALE * tileRadius}
    >
      <primitive object={model.scene} />
    </group>
  );
}

/** Stands still in the first moment of `idle`, so that pictures can be compared. */
function Soldier({ models }: { models: Models }) {
  const soldier = models.get(SOLDIER);
  useEffect(() => {
    if (!soldier) return;
    const taken = SOLDIER_ITEMS.map(([socket, id]) => {
      const item = models.get(id);
      return item && attachToSocket(soldier.scene, socket, item.scene);
    });
    const mixer = new AnimationMixer(soldier.scene);
    const idle = soldier.clips.find(({ name }) => name === 'idle');
    if (idle) mixer.clipAction(idle).play();
    mixer.update(0);
    return () => {
      mixer.stopAllAction();
      for (const take of taken) take?.();
    };
  }, [models, soldier]);
  if (!soldier) return null;
  return (
    <group position={[...placeOf({ coordinate: SOLDIER_TILE })]} scale={BOARD_SCALE * tileRadius}>
      <primitive object={soldier.scene} />
    </group>
  );
}

const SAMPLE_SECONDS = 1;

/** Reports what the renderer really did, once per second. */
function RenderSampler() {
  const gl = useThree((state) => state.gl);
  const elapsed = useRef({ seconds: 0, frames: 0 });
  const device = useMemo(() => {
    const context = gl.getContext();
    const info = context.getExtension('WEBGL_debug_renderer_info');
    return String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
  }, [gl]);
  useFrame((_, delta) => {
    const now = elapsed.current;
    now.seconds += delta;
    now.frames += 1;
    if (now.seconds < SAMPLE_SECONDS) return;
    const { calls, triangles } = gl.info.render;
    useTempleReviewStore.getState().update({
      sample: {
        framesPerSecond: Math.round(now.frames / now.seconds),
        drawCalls: calls,
        triangles,
        device,
      },
    });
    elapsed.current = { seconds: 0, frames: 0 };
  });
  return null;
}
