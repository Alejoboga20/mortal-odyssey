import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AnimationMixer, SkinnedMesh, type AnimationAction } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

import type { WorldPoint } from '../../features/board-rendering/index.ts';
import type { Models } from '../../hooks/use-models.ts';
import { attachToSocket } from '../../models/equipment.ts';
import { clipOf, equipmentOf, FIGURES, type FigureId } from './figures.ts';
import { useGoldenSceneStore } from './golden-scene-store.ts';

const FADE_SECONDS = 0.18;

interface Props {
  id: FigureId;
  models: Models;
  position: WorldPoint;
  /** Degrees, counter-clockwise seen from above. */
  turn: number;
  scale: number;
}

/** A miniature with its equipment. A copy that shares geometry and materials with the loaded file. */
export function Figure({ id, models, position, turn, scale }: Props) {
  const source = models.get(FIGURES[id].assetId);
  const figure = useMemo(() => {
    if (!source) return null;
    const scene = clone(source.scene);
    return { scene, mixer: new AnimationMixer(scene) };
  }, [source]);
  // As text, so that it only changes when the items of this figure do.
  const equipment = useGoldenSceneStore((state) => JSON.stringify(equipmentOf(id, state)));
  useEffect(() => {
    if (!figure) return;
    const items = Object.entries(JSON.parse(equipment) as Record<string, string>);
    const detach = items.flatMap(([socket, item]) => {
      const model = models.get(item);
      return model ? [attachToSocket(figure.scene, socket, model.scene.clone())] : [];
    });
    return () => {
      for (const each of detach) each();
    };
  }, [figure, models, equipment]);

  const clip = useGoldenSceneStore((state) => clipOf(id, state.action, equipmentOf(id, state)));
  const current = useRef<AnimationAction>(null);
  useEffect(() => {
    const found = source?.clips.find(({ name }) => name === clip);
    if (!figure || !found) return;
    const next = figure.mixer.clipAction(found);
    next.reset().play();
    if (current.current && current.current !== next) {
      next.crossFadeFrom(current.current, FADE_SECONDS, false);
    }
    current.current = next;
  }, [figure, source, clip]);
  useEffect(
    () => () => {
      current.current = null;
      figure?.mixer.stopAllAction();
      if (!figure) return;
      figure.mixer.uncacheRoot(figure.scene);
      // The bones of a copy are its own, with a texture for each mesh that they move.
      figure.scene.traverse((object) => {
        if (object instanceof SkinnedMesh) object.skeleton.dispose();
      });
    },
    [figure],
  );
  useFrame((_, delta) => {
    const action = current.current;
    if (!figure || !action) return;
    const { isPlaying, moment } = useGoldenSceneStore.getState();
    if (isPlaying) {
      figure.mixer.update(Math.min(delta, 0.1));
      return;
    }
    // Shows exactly this moment, without what remains of a transition.
    figure.mixer.stopAllAction();
    action.reset().play();
    action.time = (action.getClip().duration * Math.min(moment, 99.9)) / 100;
    figure.mixer.update(0);
  });
  if (!figure) return null;
  return (
    <group
      position={[position.x, position.y, position.z]}
      rotation-y={(turn * Math.PI) / 180}
      scale={scale}
    >
      {/* What it shares belongs to the loaded models. */}
      <primitive object={figure.scene} dispose={null} />
    </group>
  );
}
