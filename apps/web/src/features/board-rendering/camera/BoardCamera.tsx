import { OrthographicCamera } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import type { OrthographicCamera as ThreeOrthographicCamera } from 'three';

import type { BoardBounds } from '../adapters/board-model.ts';
import type { BoardCameraRig } from './board-camera-rig.ts';

/** After a stall, such as a hidden tab, transitions must not jump. */
const MAX_FRAME_SECONDS = 0.1;

interface Props {
  rig: BoardCameraRig;
  bounds: BoardBounds;
}

/** Makes the scene's camera follow a rig. */
export function BoardCamera({ rig, bounds }: Props) {
  const camera = useRef<ThreeOrthographicCamera>(null);

  useLayoutEffect(() => {
    rig.setBounds(bounds);
  }, [rig, bounds]);

  useFrame(({ size }, delta) => {
    if (!camera.current) return;
    rig.setViewport(size.width, size.height);
    rig.advance(Math.min(delta, MAX_FRAME_SECONDS));
    applyPose(camera.current, rig);
  });

  return <OrthographicCamera ref={camera} makeDefault />;
}

function applyPose(camera: ThreeOrthographicCamera, rig: BoardCameraRig): void {
  const { target, azimuth, elevation } = rig.pose;
  // An orthographic picture does not depend on the distance. It only has to clear the board.
  const distance = rig.bounds.radius * 3 + (rig.bounds.maxY - rig.bounds.minY) + 10;
  camera.position.set(
    target.x + distance * Math.cos(elevation) * Math.sin(azimuth),
    target.y + distance * Math.sin(elevation),
    target.z + distance * Math.cos(elevation) * Math.cos(azimuth),
  );
  camera.lookAt(target.x, target.y, target.z);
  camera.zoom = rig.pixelsPerUnit;
  camera.near = 0.1;
  camera.far = distance * 2;
  camera.updateProjectionMatrix();
}
