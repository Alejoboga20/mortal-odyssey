import { hexToWorld } from '@mortal-odyssey/game-core';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationMixer, Vector3, type AnimationAction } from 'three';

import { createBoardModel, DEFAULT_BOARD_LAYOUT } from '../../features/board-rendering/index.ts';
import { BoardCamera, BoardPointerControls } from '../../features/board-rendering/scene.ts';
import { attachToSocket } from '../../models/equipment.ts';
import { loadModel, type LoadedModel } from '../../models/load-model.ts';
import { isMesh } from '../../models/measure-model.ts';
import { DioramaLights } from '../../scenes/lighting/DioramaLights.tsx';
import { SceneCanvas } from '../../scenes/SceneCanvas.tsx';
import { assetUrl, fetchAssetLibrary } from '../../services/asset-library.ts';
import { frame, reviewCamera } from './review-camera.ts';
import {
  CHARACTERS,
  ITEMS,
  PAIR_OFFSET,
  SOLDIER,
  SOLDIER_EQUIPMENT,
  tileIds,
  TILES,
  TOKEN_SCALE,
} from './review-layout.ts';
import { usePhilosopherReviewStore } from './review-store.ts';

const { tileRadius } = DEFAULT_BOARD_LAYOUT;
/** The soldier brings copies of its own: an object can only be in one hand. */
const ofSoldier = (id: string) => `soldier/${id}`;
const WANTED: readonly (readonly [key: string, id: string])[] = [
  ...[...CHARACTERS, ...ITEMS.filter((id) => id !== 'none'), SOLDIER, ...tileIds].map(
    (id) => [id, id] as const,
  ),
  ...Object.values(SOLDIER_EQUIPMENT).map((id) => [ofSoldier(id), id] as const),
];
type Models = ReadonlyMap<string, LoadedModel>;

/** The exported files in the real renderer. A fixture for people to judge, without rules. */
export default function PhilosopherReviewScene() {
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
  const framing = usePhilosopherReviewStore((state) => state.framing);
  const isCompared = usePhilosopherReviewStore((state) => state.isCompared);
  useEffect(() => {
    // Also after the camera got its bounds, which frames the whole board.
    frame(framing, isCompared);
  }, [framing, isCompared, models]);

  return (
    <SceneCanvas>
      <color attach="background" args={['#b9c4c8']} />
      <BoardCamera rig={reviewCamera} bounds={board.bounds} />
      <BoardPointerControls rig={reviewCamera} />
      <DioramaLights
        reach={board.bounds.radius + 0.5}
        contact={{ position: [0, 0.018, 0], size: 2.4 }}
      />
      {models && (
        <>
          <Tiles models={models} />
          <Philosopher models={models} x={isCompared ? -PAIR_OFFSET : 0} />
          {isCompared && <Soldier models={models} />}
          <RenderSampler models={models} />
        </>
      )}
    </SceneCanvas>
  );
}

function useReviewModels(): Models | null {
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    const { update } = usePhilosopherReviewStore.getState();
    const controller = new AbortController();
    const loaded = new Map<string, LoadedModel>();
    const dispose = () => {
      for (const model of loaded.values()) model.dispose();
    };
    const load = async () => {
      const { assets } = await fetchAssetLibrary(controller.signal);
      await Promise.all(
        WANTED.map(async ([key, id]) => {
          const asset = assets.find((each) => each.id === id);
          if (!asset) throw new Error(`The asset registry has no "${id}"`);
          const model = await loadModel(assetUrl(asset.runtimePath), controller.signal);
          model.scene.traverse((object) => {
            if (!isMesh(object)) return;
            object.castShadow = object.receiveShadow = true;
            // Animation moves skinned meshes out of the bounds of their rest pose.
            if ('isSkinnedMesh' in object) object.frustumCulled = false;
          });
          loaded.set(key, model);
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

function Tiles({ models }: { models: Models }) {
  const tiles = useMemo(
    () =>
      TILES.flatMap(({ coordinate, assetId, turns }) => {
        // A clone shares geometry and materials with the model, which frees them.
        const tile = models.get(assetId)?.scene.clone();
        if (!tile) return [];
        const { x, z } = hexToWorld(coordinate, tileRadius);
        tile.position.set(x, 0, z);
        tile.rotation.y = (turns * Math.PI) / 3;
        return [tile];
      }),
    [models],
  );
  return tiles.map((tile) => <primitive key={tile.uuid} object={tile} dispose={null} />);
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

/**
 * Plays a clip, or shows one moment of it. shareAt is asked every frame: null while it plays,
 * otherwise a share of the clip from 0 to 1.
 */
function useClip(character: LoadedModel | undefined, name: string, shareAt: () => number | null) {
  const mixer = useMemo(() => character && new AnimationMixer(character.scene), [character]);
  const current = useRef<AnimationAction>(null);
  useEffect(() => {
    const clip = character?.clips.find((each) => each.name === name);
    if (!mixer || !clip) return;
    const action = mixer.clipAction(clip).reset().play();
    current.current = action;
    return () => {
      action.stop();
      current.current = null;
    };
  }, [character, mixer, name]);
  useFrame((_, delta) => {
    const action = current.current;
    if (!mixer || !action) return;
    const share = shareAt();
    if (share !== null) action.time = action.getClip().duration * share;
    mixer.update(share === null ? Math.min(delta, 0.1) : 0);
  });
}

function chosenShare(): number | null {
  const { isPlaying, moment } = usePhilosopherReviewStore.getState();
  return isPlaying ? null : Math.min(moment, 99.9) / 100;
}
/** Stands still together with the philosopher, for pictures that can be compared. */
const firstMoment = () => (usePhilosopherReviewStore.getState().isPlaying ? null : 0);

function Philosopher({ models, x }: { models: Models; x: number }) {
  const id = usePhilosopherReviewStore((state) => state.character);
  const item = usePhilosopherReviewStore((state) => state.item);
  const clip = usePhilosopherReviewStore((state) => state.clip);
  const character = models.get(id);
  useSocket(character, 'socket_hand_r', models.get(item));
  useClip(character, clip, chosenShare);
  if (!character) return null;
  return (
    <group position={[x, 0, 0]} scale={TOKEN_SCALE * tileRadius}>
      <primitive key={id} object={character.scene} dispose={null} />
    </group>
  );
}

function Soldier({ models }: { models: Models }) {
  const soldier = models.get(SOLDIER);
  useSocket(soldier, 'socket_hand_r', models.get(ofSoldier(SOLDIER_EQUIPMENT.socket_hand_r)));
  useSocket(soldier, 'socket_hand_l', models.get(ofSoldier(SOLDIER_EQUIPMENT.socket_hand_l)));
  useSocket(soldier, 'socket_head', models.get(ofSoldier(SOLDIER_EQUIPMENT.socket_head)));
  useClip(soldier, 'idle', firstMoment);
  if (!soldier) return null;
  return (
    <group position={[PAIR_OFFSET, 0, 0]} scale={TOKEN_SCALE * tileRadius}>
      <primitive object={soldier.scene} dispose={null} />
    </group>
  );
}

const SAMPLE_SECONDS = 1;
/** Corners of a cube of one metre around the item's origin: they also show a wrong turn or scale. */
const PROBES = [-0.5, 0.5].flatMap((x) =>
  [-0.5, 0.5].flatMap((y) => [-0.5, 0.5].map((z) => new Vector3(x, y, z))),
);

/** Reports once per second what the renderer really did, and how well the item stayed on its socket. */
function RenderSampler({ models }: { models: Models }) {
  const gl = useThree((state) => state.gl);
  const now = useRef({ seconds: 0, frames: 0, held: '', offSocket: 0 });
  const [here, there] = useMemo(() => [new Vector3(), new Vector3()], []);
  const device = useMemo(() => {
    const context = gl.getContext();
    const info = context.getExtension('WEBGL_debug_renderer_info');
    return String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
  }, [gl]);
  useFrame((_, delta) => {
    const state = now.current;
    const { character, update } = usePhilosopherReviewStore.getState();
    // Matrices are those of the last picture.
    const socket = models.get(character)?.scene.getObjectByName('socket_hand_r');
    const items = socket ? ITEMS.filter((id) => models.get(id)?.scene.parent === socket) : [];
    const held = items.join(' and ') || 'nothing';
    if (held !== state.held) Object.assign(state, { held, offSocket: 0 });
    else {
      for (const id of items) {
        const item = models.get(id)?.scene;
        if (!item || !socket) continue;
        for (const probe of PROBES) {
          item.localToWorld(here.copy(probe));
          socket.localToWorld(there.copy(probe));
          state.offSocket = Math.max(state.offSocket, here.distanceTo(there) * 1000);
        }
      }
    }
    state.seconds += delta;
    state.frames += 1;
    if (state.seconds < SAMPLE_SECONDS) return;
    const { calls, triangles } = gl.info.render;
    update({
      sample: {
        framesPerSecond: Math.round(state.frames / state.seconds),
        drawCalls: calls,
        triangles,
        device,
        held,
        offSocket: state.offSocket,
      },
    });
    state.seconds = state.frames = 0;
    // Before contact shadows, which render too: the counters still hold the last whole picture.
  }, -1);
  return null;
}
