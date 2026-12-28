import { hexKey, hexToWorld } from '@mortal-odyssey/game-core';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationMixer, Matrix4, type AnimationAction, type Mesh } from 'three';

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
import { useArtReviewStore } from './art-review-store.ts';
import { frame, reviewCamera } from './review-camera.ts';
import {
  AMPHORA,
  AMPHORA_OFFSET,
  AMPHORA_TILE,
  HELMET,
  PROP_SCALE,
  reviewAssetIds,
  SHIELD,
  SOLDIER,
  TILES,
  TOKEN_SCALE,
} from './review-layout.ts';
import { SelectionRing } from './SelectionRing.tsx';

type Models = ReadonlyMap<string, LoadedModel>;

const { tileRadius } = DEFAULT_BOARD_LAYOUT;

/**
 * First quality gate: the real files in the real renderer. A fixture for people to judge, not a
 * game scene. The integrated golden scene (GR-09) comes later.
 */
export default function ArtReviewScene() {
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
  const isSelected = useArtReviewStore((state) => state.isSelected);
  const framing = useArtReviewStore((state) => state.framing);
  useEffect(() => {
    // Also after the camera got its bounds, which frames the whole board.
    frame(framing);
  }, [framing, models]);

  return (
    <SceneCanvas>
      <color attach="background" args={['#b9c4c8']} />
      <BoardCamera rig={reviewCamera} bounds={board.bounds} />
      <BoardPointerControls rig={reviewCamera} />
      <DioramaLights
        reach={board.bounds.radius + 0.5}
        contact={{ position: [0, 0.018, 0], size: 1.7 }}
      />
      {models && (
        <>
          <Tiles models={models} board={board} />
          <Soldier models={models} />
          <Amphora models={models} />
          {isSelected && <SelectionRing radius={0.48} height={0.024} />}
          <RenderSampler />
        </>
      )}
    </SceneCanvas>
  );
}

function useReviewModels(): Models | null {
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    const { update } = useArtReviewStore.getState();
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

/** Every tile at its place on the board, with one draw call per part of each variant. */
function Tiles({ models, board }: { models: Models; board: BoardModel }) {
  const parts = useMemo(() => {
    const variants = [...new Set(TILES.map(({ assetId }) => assetId))];
    return variants.flatMap((assetId) => {
      const placements = TILES.filter((tile) => tile.assetId === assetId);
      const model = models.get(assetId);
      if (!model) return [];
      const roots = placements.flatMap(({ coordinate, turns }) => {
        const tile = board.tilesByKey.get(hexKey(coordinate));
        if (!tile) return [];
        const { x, y, z } = tile.surface;
        const turned = new Matrix4().makeRotationY((turns * Math.PI) / 3);
        return [new Matrix4().makeTranslation(x, y, z).multiply(turned)];
      });
      model.scene.updateMatrixWorld(true);
      const meshes: Mesh[] = [];
      model.scene.traverse((object) => {
        if (isMesh(object)) meshes.push(object);
      });
      return meshes.map((mesh) => ({
        mesh,
        matrices: roots.map((root) => root.clone().multiply(mesh.matrixWorld)),
      }));
    });
  }, [models, board]);
  return parts.flatMap(({ mesh, matrices }) => {
    const [material] = [mesh.material].flat();
    if (!material) return [];
    return (
      <Instances
        key={mesh.uuid}
        geometry={mesh.geometry}
        material={material}
        placements={matrices}
        hasShadow
      />
    );
  });
}

const FADE_SECONDS = 0.18;

function Soldier({ models }: { models: Models }) {
  const soldier = models.get(SOLDIER);
  const primary = useArtReviewStore((state) => state.primary);
  const hasShield = useArtReviewStore((state) => state.hasShield);
  const hasHelmet = useArtReviewStore((state) => state.hasHelmet);
  useSocket(soldier, 'socket_hand_r', models.get(primary));
  useSocket(soldier, 'socket_hand_l', hasShield ? models.get(SHIELD) : undefined);
  useSocket(soldier, 'socket_head', hasHelmet ? models.get(HELMET) : undefined);

  const clip = useArtReviewStore((state) => state.clip);
  const mixer = useMemo(() => soldier && new AnimationMixer(soldier.scene), [soldier]);
  const current = useRef<AnimationAction>(null);
  useEffect(() => {
    const found = soldier?.clips.find(({ name }) => name === clip);
    if (!mixer || !found) return;
    const next = mixer.clipAction(found);
    next.reset().play();
    if (current.current && current.current !== next) {
      next.crossFadeFrom(current.current, FADE_SECONDS, false);
    }
    current.current = next;
  }, [mixer, soldier, clip]);
  useEffect(
    () => () => {
      current.current = null;
      mixer?.stopAllAction();
    },
    [mixer],
  );
  useFrame((_, delta) => {
    if (!mixer || !current.current) return;
    const { isPlaying, moment } = useArtReviewStore.getState();
    if (isPlaying) {
      mixer.update(Math.min(delta, 0.1));
      return;
    }
    // Shows exactly this moment, without what remains of a transition.
    const shown = current.current;
    mixer.stopAllAction();
    shown.reset().play();
    shown.time = (shown.getClip().duration * Math.min(moment, 99.9)) / 100;
    mixer.update(0);
  });
  if (!soldier) return null;
  return (
    <group scale={TOKEN_SCALE * tileRadius}>
      <primitive object={soldier.scene} />
    </group>
  );
}

function useSocket(
  character: LoadedModel | undefined,
  socket: string,
  item: LoadedModel | undefined,
) {
  useEffect(() => {
    if (!character || !item) return;
    return attachToSocket(character.scene, socket, item.scene);
  }, [character, socket, item]);
}

function Amphora({ models }: { models: Models }) {
  const amphora = models.get(AMPHORA);
  if (!amphora) return null;
  const { x, z } = hexToWorld(AMPHORA_TILE, tileRadius);
  return (
    <group position={[x + AMPHORA_OFFSET.x, 0, z + AMPHORA_OFFSET.z]} scale={PROP_SCALE}>
      <primitive object={amphora.scene} />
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
    useArtReviewStore.getState().update({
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
