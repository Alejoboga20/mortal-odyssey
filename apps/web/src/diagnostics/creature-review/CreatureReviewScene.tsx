import { hexKey, hexToWorld, type HexCoordinate } from '@mortal-odyssey/game-core';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationMixer, Matrix4, type AnimationAction, type Mesh } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

import { createBoardModel, DEFAULT_BOARD_LAYOUT } from '../../features/board-rendering/index.ts';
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
import { SOLDIER, TILES, TOKEN_SCALE } from '../art-review/review-layout.ts';
import { SelectionRing } from '../art-review/SelectionRing.tsx';
import { creatureCamera, frame } from './creature-review-camera.ts';
import {
  AXE,
  MINOTAUR,
  NEIGHBOURS,
  reviewAssetIds,
  SCENES,
  SOLDIER_EQUIPMENT,
  type Placement,
} from './creature-review-layout.ts';
import { useCreatureReviewStore } from './creature-review-store.ts';

type Models = ReadonlyMap<string, LoadedModel>;

const { tileRadius } = DEFAULT_BOARD_LAYOUT;
const board = createBoardModel({
  // The renderer's contract asks for rules too. Nothing here reads them.
  tiles: TILES.map(({ coordinate }) => ({
    coordinate,
    terrainId: 'plains',
    elevation: 0,
    traversable: true,
    movementCost: 1,
  })),
});

/**
 * GR-06: the exported files in the real renderer, next to the approved soldier. A fixture to judge size,
 * material and silhouette. It is neither combat nor the integrated golden scene (GR-09).
 */
export default function CreatureReviewScene() {
  const models = useReviewModels();
  const arrangement = useCreatureReviewStore((state) => state.arrangement);
  const facing = useCreatureReviewStore((state) => state.facing);
  const hasOverlays = useCreatureReviewStore((state) => state.hasOverlays);
  const { minotaurTurn, soldiers } = SCENES[arrangement];

  return (
    <SceneCanvas>
      <color attach="background" args={['#b9c4c8']} />
      <BoardCamera rig={creatureCamera} bounds={board.bounds} />
      <BoardPointerControls rig={creatureCamera} />
      <DioramaLights
        reach={board.bounds.radius + 0.5}
        contact={{ position: [0, 0.018, 0], size: 4.6 }}
      />
      {models && (
        <>
          <Tiles models={models} />
          <Minotaur models={models} turn={minotaurTurn + (facing * Math.PI) / 3} />
          {soldiers.map((placement) => (
            <Soldier key={hexKey(placement.coordinate)} models={models} placement={placement} />
          ))}
          {hasOverlays && (
            <>
              <SelectionRing radius={0.7} height={0.024} />
              {NEIGHBOURS.map((coordinate) => (
                <TileIndicator key={hexKey(coordinate)} coordinate={coordinate} />
              ))}
            </>
          )}
          <Framing />
          <RenderSampler />
        </>
      )}
    </SceneCanvas>
  );
}

/** Only once the scene exists: the camera frames the whole board when it gets its bounds. */
function Framing() {
  const framing = useCreatureReviewStore((state) => state.framing);
  useEffect(() => {
    frame(framing);
  }, [framing]);
  return null;
}

function useReviewModels(): Models | null {
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    const { update } = useCreatureReviewStore.getState();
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
function Tiles({ models }: { models: Models }) {
  const parts = useMemo(() => {
    const variants = [...new Set(TILES.map(({ assetId }) => assetId))];
    return variants.flatMap((assetId) => {
      const model = models.get(assetId);
      if (!model) return [];
      model.scene.updateMatrixWorld(true);
      const meshes: Mesh[] = [];
      model.scene.traverse((object) => {
        if (isMesh(object)) meshes.push(object);
      });
      const roots = TILES.filter((tile) => tile.assetId === assetId).map(
        ({ coordinate, turns }) => {
          const { x, z } = hexToWorld(coordinate, tileRadius);
          const turned = new Matrix4().makeRotationY((turns * Math.PI) / 3);
          return new Matrix4().makeTranslation(x, 0, z).multiply(turned);
        },
      );
      return meshes.map((mesh) => ({
        mesh,
        matrices: roots.map((root) => root.clone().multiply(mesh.matrixWorld)),
      }));
    });
  }, [models]);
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

function Minotaur({ models, turn }: { models: Models; turn: number }) {
  const minotaur = models.get(MINOTAUR);
  const axe = models.get(AXE);
  const hasAxe = useCreatureReviewStore((state) => state.hasAxe);
  useEffect(() => {
    if (!minotaur || !axe || !hasAxe) return;
    return attachToSocket(minotaur.scene, 'socket_hand_r', axe.scene);
  }, [minotaur, axe, hasAxe]);

  const clip = useCreatureReviewStore((state) => state.clip);
  const mixer = useMemo(() => minotaur && new AnimationMixer(minotaur.scene), [minotaur]);
  const current = useRef<AnimationAction>(null);
  useEffect(() => {
    const found = minotaur?.clips.find(({ name }) => name === clip);
    if (!mixer || !found) return;
    const next = mixer.clipAction(found);
    next.reset().play();
    if (current.current && current.current !== next) {
      next.crossFadeFrom(current.current, FADE_SECONDS, false);
    }
    current.current = next;
  }, [mixer, minotaur, clip]);
  useEffect(
    () => () => {
      current.current = null;
      mixer?.stopAllAction();
    },
    [mixer],
  );
  useFrame((_, delta) => {
    if (!mixer || !current.current) return;
    const { isPlaying, moment } = useCreatureReviewStore.getState();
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
  if (!minotaur) return null;
  return (
    <group scale={TOKEN_SCALE * tileRadius} rotation-y={turn}>
      <primitive object={minotaur.scene} />
    </group>
  );
}

/** A copy that shares geometry and materials with the loaded soldier. It stands in its idle pose. */
function Soldier({ models, placement }: { models: Models; placement: Placement }) {
  const soldier = useMemo(() => {
    const original = models.get(SOLDIER);
    if (!original) return null;
    const copy = clone(original.scene);
    for (const [socket, id] of Object.entries(SOLDIER_EQUIPMENT)) {
      const item = models.get(id);
      if (item) attachToSocket(copy, socket, item.scene.clone());
    }
    const mixer = new AnimationMixer(copy);
    const idle = original.clips.find(({ name }) => name === 'idle');
    if (idle) mixer.clipAction(idle).play();
    mixer.update(0);
    return { copy, mixer };
  }, [models]);
  useFrame((_, delta) => {
    if (useCreatureReviewStore.getState().isPlaying) soldier?.mixer.update(Math.min(delta, 0.1));
  });
  if (!soldier) return null;
  const { x, z } = hexToWorld(placement.coordinate, tileRadius);
  return (
    <group position={[x, 0, z]} rotation-y={placement.turn} scale={TOKEN_SCALE * tileRadius}>
      <primitive object={soldier.copy} />
    </group>
  );
}

/** Stands for any mark that a fight may put on a tile, to see whether the creature hides it. */
function TileIndicator({ coordinate }: { coordinate: HexCoordinate }) {
  const { x, z } = hexToWorld(coordinate, tileRadius);
  return (
    <mesh position={[x, 0.024, z]} rotation-x={-Math.PI / 2}>
      <ringGeometry args={[0.8 * tileRadius, 0.86 * tileRadius, 6, 1, Math.PI / 6]} />
      <meshBasicMaterial
        color="#e9f6ff"
        toneMapped={false}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-1}
      />
    </mesh>
  );
}

const SAMPLE_SECONDS = 1;

/** Reports what the renderer really did, once per second. */
function RenderSampler() {
  const gl = useThree((state) => state.gl);
  const elapsed = useRef({ seconds: 0, frames: 0 });
  useFrame((_, delta) => {
    const now = elapsed.current;
    now.seconds += delta;
    now.frames += 1;
    if (now.seconds < SAMPLE_SECONDS) return;
    const { calls, triangles } = gl.info.render;
    useCreatureReviewStore.getState().update({
      sample: {
        framesPerSecond: Math.round(now.frames / now.seconds),
        drawCalls: calls,
        triangles,
      },
    });
    elapsed.current = { seconds: 0, frames: 0 };
    // Before contact shadows, which render too: the counters still hold the last whole picture.
  }, -1);
  return null;
}
