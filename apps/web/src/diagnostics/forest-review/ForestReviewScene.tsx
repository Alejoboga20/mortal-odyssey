import { hexKey } from '@mortal-odyssey/game-core';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationMixer, Matrix4, type Mesh } from 'three';

import { BoardContext } from '../../features/board-rendering/components/board-context.ts';
import type { BoardModel, BoardTile } from '../../features/board-rendering/index.ts';
import {
  BoardCamera,
  BoardPointerControls,
  explorationTints,
  Instances,
  PathOverlay,
  ReachableOverlay,
  SelectionOverlay,
} from '../../features/board-rendering/scene.ts';
import {
  createBoardResources,
  type BoardResources,
} from '../../features/board-rendering/terrain/resources.ts';
import { placePrisms } from '../../features/board-rendering/terrain/tile-instances.ts';
import { attachToSocket } from '../../models/equipment.ts';
import { loadModel, type LoadedModel } from '../../models/load-model.ts';
import { isMesh } from '../../models/measure-model.ts';
import { DioramaLights } from '../../scenes/lighting/DioramaLights.tsx';
import { SceneCanvas } from '../../scenes/SceneCanvas.tsx';
import { assetUrl, fetchAssetLibrary } from '../../services/asset-library.ts';
import { TOKEN_SCALE } from '../art-review/review-layout.ts';
import { SelectionRing } from '../art-review/SelectionRing.tsx';
import { forestCamera, frame } from './forest-camera.ts';
import { BOARDS, MOVEMENT, SOLDIER_TILE, TILE_PATHS, TILES } from './forest-layout.ts';
import { useForestReviewStore } from './forest-review-store.ts';

type Models = ReadonlyMap<string, LoadedModel>;

const SOLDIER = 'character-soldier';
const EQUIPMENT = {
  socket_hand_r: 'weapon-hoplite-spear',
  socket_hand_l: 'shield-round-bronze',
  socket_head: 'helmet-corinthian',
} as const;
const assetIds = [SOLDIER, ...Object.values(EQUIPMENT), ...Object.keys(TILE_PATHS)];

/**
 * GR-04 in the real renderer, on a board of approved plains. A fixture for people to judge, not a
 * game scene, and not the integrated golden scene (GR-09).
 */
export default function ForestReviewScene() {
  const models = useModels();
  const { framing, turn, hasSoldier, isSelected, hasMovement, hasFog } = useForestReviewStore();
  const board = hasFog ? BOARDS.fog : BOARDS.visible;
  const resources = useMemo(() => createBoardResources(board.theme), [board.theme]);
  useEffect(
    () => () => {
      resources.dispose();
    },
    [resources],
  );
  const context = useMemo(() => ({ model: board, resources }), [board, resources]);
  useEffect(() => {
    // Also after the camera got its bounds, which frames the whole board.
    frame(framing, turn);
  }, [framing, turn, models]);

  return (
    <SceneCanvas>
      <color attach="background" args={['#b9c4c8']} />
      <BoardCamera rig={forestCamera} bounds={board.bounds} />
      <BoardPointerControls rig={forestCamera} />
      <DioramaLights
        reach={board.bounds.radius + 0.5}
        {...(hasSoldier && { contact: { position: [0, 0.018, 0] as const, size: 1.7 } })}
      />
      {models && (
        <BoardContext value={context}>
          <Tiles models={models} board={board} />
          <UnknownTiles board={board} resources={resources} />
          {hasSoldier && <Soldier models={models} />}
          {isSelected && !hasMovement && <SelectionRing radius={0.48} height={0.024} />}
          {hasMovement && (
            <>
              <ReachableOverlay coordinates={MOVEMENT.reachable} />
              <PathOverlay path={MOVEMENT.path} />
              <SelectionOverlay coordinate={SOLDIER_TILE} />
            </>
          )}
          <RenderSampler />
        </BoardContext>
      )}
    </SceneCanvas>
  );
}

function useModels(): Models | null {
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    const { update } = useForestReviewStore.getState();
    const controller = new AbortController();
    const loaded = new Map<string, LoadedModel>();
    const dispose = () => {
      for (const model of loaded.values()) model.dispose();
    };
    const load = async () => {
      const { assets } = await fetchAssetLibrary(controller.signal);
      await Promise.all(
        assetIds.map(async (id) => {
          const asset = assets.find((each) => each.id === id);
          if (!asset) throw new Error(`The asset registry has no "${id}"`);
          const model = await loadModel(assetUrl(asset.runtimePath), controller.signal);
          model.scene.traverse((object) => {
            if (!isMesh(object)) return;
            object.castShadow = object.receiveShadow = true;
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

/** Known tiles, with one draw call per part of each variant, and the tints of the board renderer. */
function Tiles({ models, board }: { models: Models; board: BoardModel }) {
  const parts = useMemo(
    () =>
      Object.keys(TILE_PATHS).flatMap((assetId) => {
        const model = models.get(assetId);
        if (!model) return [];
        const tiles: BoardTile[] = [];
        const roots: Matrix4[] = [];
        for (const placement of TILES) {
          const tile = board.tilesByKey.get(hexKey(placement.coordinate));
          if (placement.assetId !== assetId || !tile || tile.status === 'unknown') continue;
          const { x, y, z } = tile.surface;
          const turned = new Matrix4().makeRotationY((placement.turns * Math.PI) / 3);
          tiles.push(tile);
          roots.push(new Matrix4().makeTranslation(x, y, z).multiply(turned));
        }
        const tints = explorationTints(tiles, board);
        model.scene.updateMatrixWorld(true);
        const meshes: Mesh[] = [];
        model.scene.traverse((object) => {
          if (isMesh(object)) meshes.push(object);
        });
        return meshes.flatMap((mesh) => {
          const [material] = [mesh.material].flat();
          const matrices = roots.map((root) => root.clone().multiply(mesh.matrixWorld));
          return material ? [{ mesh, material, matrices, tiles, tints }] : [];
        });
      }),
    [models, board],
  );
  return parts.map(({ mesh, material, matrices, tiles, tints }) => (
    <Instances
      key={mesh.uuid}
      geometry={mesh.geometry}
      material={material}
      placements={matrices}
      tiles={tiles}
      tints={tints}
      hasShadow
    />
  ));
}

/** As the board renderer draws them: alike, whatever they are. */
function UnknownTiles({ board, resources }: { board: BoardModel; resources: BoardResources }) {
  const placements = useMemo(
    () =>
      placePrisms(
        board.tiles.filter(({ status }) => status === 'unknown'),
        board,
      ),
    [board],
  );
  return (
    <Instances
      geometry={resources.geometries.prism}
      material={resources.materials.concealed}
      placements={placements}
      hasShadow
    />
  );
}

/** Stands still, so that pictures can be compared. */
function Soldier({ models }: { models: Models }) {
  const soldier = models.get(SOLDIER);
  useEffect(() => {
    if (!soldier) return;
    const detach = Object.entries(EQUIPMENT).map(([socket, id]) => {
      const item = models.get(id);
      return item && attachToSocket(soldier.scene, socket, item.scene);
    });
    const mixer = new AnimationMixer(soldier.scene);
    const idle = soldier.clips.find(({ name }) => name === 'idle');
    if (idle) mixer.clipAction(idle).play();
    mixer.update(0);
    return () => {
      mixer.stopAllAction();
      for (const each of detach) each?.();
    };
  }, [models, soldier]);
  if (!soldier) return null;
  return (
    <group scale={TOKEN_SCALE}>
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
    useForestReviewStore.getState().update({
      sample: {
        framesPerSecond: Math.round(now.frames / now.seconds),
        drawCalls: calls,
        triangles,
        device,
      },
    });
    elapsed.current = { seconds: 0, frames: 0 };
    // Before contact shadows, which render too: the counters still hold the last whole picture.
  }, -1);
  return null;
}
