import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';

import type { BoardCameraRig } from './board-camera-rig.ts';
import { attachPointerControls } from './pointer-controls.ts';

/** Mouse navigation: drag to pan, wheel to zoom, right or Shift drag to rotate. */
export function BoardPointerControls({ rig }: { rig: BoardCameraRig }) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => attachPointerControls(canvas, rig), [canvas, rig]);
  return null;
}
