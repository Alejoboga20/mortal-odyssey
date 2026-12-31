import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AnimationMixer, SkinnedMesh, Vector3, type AnimationAction, type Group } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

import type { WorldPoint } from '../../features/board-rendering/index.ts';
import type { Models } from '../../hooks/use-models.ts';
import { attachToSocket } from '../../models/equipment.ts';

const FADE_SECONDS = 0.18;
/** World units per second. A move is shown as a straight line, whatever its way was. */
const SPEED = 2.6;
const MAX_FRAME_SECONDS = 0.1;

interface Props {
  readonly models: Models;
  readonly assetId: string;
  /** By socket. Keep the identity while it does not change. */
  readonly items: Readonly<Record<string, string>>;
  readonly position: WorldPoint;
  readonly scale: number;
  readonly isDown: boolean;
  /** Goes along at its feet, without its scale or direction. */
  readonly children?: ReactNode;
}

/** An approved miniature that walks to where the campaign says it is. */
export function Miniature({ models, assetId, items, position, scale, isDown, children }: Props) {
  const source = models.get(assetId);
  const figure = useMemo(() => {
    if (!source) return null;
    const scene = clone(source.scene);
    return { scene, mixer: new AnimationMixer(scene) };
  }, [source]);

  const worn = JSON.stringify(items);
  useEffect(() => {
    if (!figure) return;
    const detach = Object.entries(JSON.parse(worn) as Record<string, string>).flatMap(
      ([socket, item]) => {
        const model = models.get(item);
        return model ? [attachToSocket(figure.scene, socket, model.scene.clone())] : [];
      },
    );
    return () => {
      for (const each of detach) each();
    };
  }, [figure, models, worn]);
  useEffect(
    () => () => {
      if (!figure) return;
      figure.mixer.stopAllAction();
      figure.mixer.uncacheRoot(figure.scene);
      figure.scene.traverse((object) => {
        if (object instanceof SkinnedMesh) object.skeleton.dispose();
      });
    },
    [figure],
  );

  const group = useRef<Group>(null);
  const body = useRef<Group>(null);
  const isPlaced = useRef(false);
  const current = useRef<{ name: string; action: AnimationAction } | null>(null);
  useEffect(
    () => () => {
      current.current = null;
    },
    [figure],
  );
  useFrame((_, delta) => {
    if (!group.current || !body.current || !figure || !source) return;
    const seconds = Math.min(delta, MAX_FRAME_SECONDS);
    const goal = new Vector3(position.x, position.y, position.z);
    const place = group.current.position;
    if (!isPlaced.current) {
      place.copy(goal);
      isPlaced.current = true;
    }
    const way = goal.clone().sub(place);
    const distance = way.length();
    const isWalking = distance > 0.01;
    if (isWalking) {
      body.current.rotation.y = Math.atan2(way.x, way.z);
      place.addScaledVector(way, Math.min(1, (SPEED * seconds) / distance));
    }
    const name = isWalking ? 'walk' : 'idle';
    if (current.current?.name !== name) {
      const clip = source.clips.find((each) => each.name === name);
      if (clip) {
        const action = figure.mixer.clipAction(clip);
        action.reset().play();
        if (current.current) action.crossFadeFrom(current.current.action, FADE_SECONDS, false);
        current.current = { name, action };
      }
    }
    // Whoever is down lies still.
    if (!isDown) figure.mixer.update(seconds);
  });

  if (!figure) return null;
  return (
    <group ref={group}>
      <group ref={body} scale={scale}>
        <group rotation-x={isDown ? -Math.PI / 2 : 0} position-y={isDown ? 0.15 : 0}>
          {/* What it shares belongs to the loaded models. */}
          <primitive object={figure.scene} dispose={null} />
        </group>
      </group>
      {children}
    </group>
  );
}
