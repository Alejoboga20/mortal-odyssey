import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationMixer, Box3, LoopOnce, LoopRepeat, Sphere, Vector3, type Group } from 'three';

import { useGraphicsSettings } from '../../hooks/use-display.ts';
import { attachToSocket } from '../../models/equipment.ts';
import {
  isPlayable,
  loadModel,
  modelMaterials,
  type LoadedModel,
} from '../../models/load-model.ts';
import { gridCellSize, isMesh } from '../../models/measure-model.ts';
import { assetUrl } from '../../services/asset-library.ts';
import {
  selectedAsset,
  useAssetStudioStore,
  type StudioBackground,
} from '../../stores/asset-studio-store.ts';
import { ReflectionEnvironment, TrueColors } from '../lighting/ReflectionEnvironment.tsx';
import { SceneCanvas } from '../SceneCanvas.tsx';

const FIELD_OF_VIEW = 30;
/** From the model towards the camera: front, right and above, like the Blender previews. */
const VIEW_DIRECTION = new Vector3(0.75, 0.6, 1.2).normalize();
const BACKGROUNDS: Record<StudioBackground, string> = {
  dark: '#26282b',
  grey: '#808080',
  light: '#e8e8e8',
};

/** The viewer of the Asset Studio. Neutral lighting for inspection, not the game's look. */
export default function AssetStudioScene() {
  const asset = useAssetStudioStore(selectedAsset);
  const background = useAssetStudioStore((state) => state.view.background);
  const revision = useAssetStudioStore(({ library }) =>
    library.status === 'ready' ? library.revision : 0,
  );
  return (
    <SceneCanvas camera={{ fov: FIELD_OF_VIEW, position: [3, 2, 5] }}>
      <color attach="background" args={[BACKGROUNDS[background]]} />
      {/* Inertia would keep moving the camera after a reset. */}
      <OrbitControls makeDefault enableDamping={false} />
      {asset && (
        // A new key removes the previous model from the scene before it is disposed.
        <StudioModel key={`${asset.id}/${revision}`} url={assetUrl(asset.runtimePath)} />
      )}
    </SceneCanvas>
  );
}

function StudioModel({ url }: { url: string }) {
  const [model, setModel] = useState<LoadedModel | null>(null);

  useEffect(() => {
    const { setModel: report } = useAssetStudioStore.getState();
    const controller = new AbortController();
    let loaded: LoadedModel | null = null;
    report({ status: 'loading' });
    loadModel(url, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) {
          result.dispose();
          return;
        }
        loaded = result;
        setModel(result);
        report({
          status: 'ready',
          metrics: result.metrics,
          clips: result.clips.map((clip) => ({
            name: clip.name,
            durationSeconds: clip.duration,
            isPlayable: isPlayable(clip, result.scene),
          })),
        });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        report({
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
        });
      },
    );
    return () => {
      controller.abort();
      loaded?.dispose();
      report({ status: 'none' });
    };
  }, [url]);

  return model && <Stage model={model} />;
}

function Stage({ model }: { model: LoadedModel }) {
  const { isGridVisible, areAxesVisible, isWireframe } = useAssetStudioStore((state) => state.view);
  const turntable = useRef<Group>(null);
  const bounds = useMemo(
    () => new Box3().setFromObject(model.scene, true).getBoundingSphere(new Sphere()),
    [model],
  );
  const cell = gridCellSize(model.metrics.dimensions);

  useEffect(() => {
    model.scene.traverse((object) => {
      if (isMesh(object)) object.castShadow = object.receiveShadow = true;
    });
  }, [model]);
  useEffect(() => {
    for (const material of modelMaterials(model.scene)) {
      if ('wireframe' in material) material.wireframe = isWireframe;
    }
  }, [model, isWireframe]);

  const cameraResets = useAssetStudioStore((state) => state.cameraResets);
  useEffect(() => {
    turntable.current?.rotation.set(0, 0, 0);
  }, [cameraResets]);
  useFrame((_, delta) => {
    if (turntable.current && useAssetStudioStore.getState().view.isRotating) {
      turntable.current.rotation.y += delta * 0.6;
    }
  });

  return (
    <>
      <Lights radius={bounds.radius} />
      <CameraFraming bounds={bounds} />
      <Playback model={model} />
      <Equipment model={model} />
      <group ref={turntable}>
        <primitive object={model.scene} />
      </group>
      {isGridVisible && <gridHelper args={[cell * 20, 20, '#9a9a9a', '#5c5c5c']} />}
      {areAxesVisible && (
        // Drawn over everything: the X and Z axes coincide with lines of the grid.
        <axesHelper args={[bounds.radius * 1.5]} renderOrder={1} material-depthTest={false} />
      )}
    </>
  );
}

function Lights({ radius }: { radius: number }) {
  const { shadowsEnabled, shadowMapSize } = useGraphicsSettings();
  const reach = radius * 2;
  return (
    <>
      <TrueColors />
      <ReflectionEnvironment intensity={0.6} />
      <hemisphereLight args={['#ffffff', '#8a8a8a', 1.1]} />
      <directionalLight
        // Three.js never resizes an existing shadow map, so a new size needs a new light.
        key={shadowMapSize}
        position={[reach * 0.9, reach * 1.2, reach * 0.7]}
        intensity={2}
        castShadow={shadowsEnabled}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-normalBias={radius * 0.01}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-reach, reach, reach, -reach, radius * 0.1, radius * 8]}
        />
      </directionalLight>
    </>
  );
}

/** Hangs the default equipment on the sockets of a character. The geometry table leaves it out. */
function Equipment({ model }: { model: LoadedModel }) {
  const isEquipped = useAssetStudioStore((state) => state.view.isEquipped);
  useEffect(() => {
    const state = useAssetStudioStore.getState();
    const equipment = selectedAsset(state)?.equipment;
    if (!isEquipped || !equipment || state.library.status !== 'ready') return;
    const { assets } = state.library;
    const controller = new AbortController();
    const undo: (() => void)[] = [];
    for (const { socket, asset: id } of equipment) {
      const item = assets.find((each) => each.id === id);
      if (!item) continue;
      loadModel(assetUrl(item.runtimePath), controller.signal).then(
        (loaded) => {
          if (controller.signal.aborted) {
            loaded.dispose();
            return;
          }
          loaded.scene.traverse((object) => {
            if (isMesh(object)) object.castShadow = object.receiveShadow = true;
          });
          undo.push(attachToSocket(model.scene, socket, loaded.scene), loaded.dispose);
        },
        (error: unknown) => {
          if (!controller.signal.aborted) console.error(`Equipment "${id}" was left out`, error);
        },
      );
    }
    return () => {
      controller.abort();
      for (const each of undo) each();
    };
  }, [model, isEquipped]);
  return null;
}

/** Frames the model when it appears and on request, whatever its size. */
function CameraFraming({ bounds }: { bounds: Sphere }) {
  const cameraResets = useAssetStudioStore((state) => state.cameraResets);
  const get = useThree((state) => state.get);

  useEffect(() => {
    const { camera, controls, size } = get();
    const vertical = (FIELD_OF_VIEW / 2) * (Math.PI / 180);
    const horizontal = Math.atan(Math.tan(vertical) * (size.width / Math.max(1, size.height)));
    const distance = (bounds.radius / Math.sin(Math.min(vertical, horizontal))) * 1.1;
    camera.position.copy(bounds.center).addScaledVector(VIEW_DIRECTION, distance);
    if ('near' in camera) Object.assign(camera, { near: distance / 100, far: distance * 100 });
    camera.lookAt(bounds.center);
    camera.updateProjectionMatrix();
    const orbit = controls as { target: Vector3; update: () => void } | null;
    orbit?.target.copy(bounds.center);
    orbit?.update();
  }, [get, bounds, cameraResets]);
  return null;
}

/** Plays one clip. Not a base for gameplay animation. */
function Playback({ model }: { model: LoadedModel }) {
  const clipName = useAssetStudioStore((state) => state.playback.clipName);
  const restarts = useAssetStudioStore((state) => state.playback.restarts);
  const mixer = useRef<AnimationMixer>(null);

  useEffect(() => {
    const clip = model.clips.find(({ name }) => name === clipName);
    if (!clip) return;
    const current = new AnimationMixer(model.scene);
    const action = current.clipAction(clip);
    action.clampWhenFinished = true;
    action.play();
    current.addEventListener('finished', useAssetStudioStore.getState().finish);
    mixer.current = current;
    return () => {
      mixer.current = null;
      // Also puts the model back into its original pose.
      current.stopAllAction();
      current.uncacheRoot(model.scene);
    };
  }, [model, clipName, restarts]);

  useFrame((_, delta) => {
    const { status, speed, isLooping } = useAssetStudioStore.getState().playback;
    if (!mixer.current || status !== 'playing') return;
    const clip = model.clips.find(({ name }) => name === clipName);
    if (clip) {
      mixer.current
        .existingAction(clip)
        ?.setLoop(isLooping ? LoopRepeat : LoopOnce, isLooping ? Infinity : 1);
    }
    mixer.current.update(delta * speed);
  });
  return null;
}
