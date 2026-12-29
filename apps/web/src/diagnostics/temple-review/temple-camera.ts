import { hexToWorld } from '@mortal-odyssey/game-core';

import { BoardCameraRig } from '../../features/board-rendering/index.ts';
import { FACING, SOLDIER_TILE } from './temple-layout.ts';
import type { Framing } from './temple-review-store.ts';

const DEGREES = Math.PI / 180;
/** As in the art review. */
const AZIMUTH = -20 * DEGREES;

/** The board's own camera. Zoom 1 shows every tile. */
export const templeCamera = new BoardCameraRig({ maxZoom: 14, initialAzimuth: AZIMUTH });

interface View {
  readonly target: { readonly x: number; readonly y: number; readonly z: number };
  readonly zoom: number;
  readonly azimuth?: number;
  readonly elevation?: number;
}
const soldier = hexToWorld(SOLDIER_TILE, 1);
const temple = { x: 0, y: 0.6, z: 0 };
const board: View = { target: { x: 0, y: 0.2, z: 0 }, zoom: 1 };
/** The same zoom, aimed higher: from these sides a temple stands at the upper edge. */
const turned: View = { ...board, target: { x: 0, y: 0.45, z: 0 } };
const VIEWS: Readonly<Record<Framing, View>> = {
  board,
  'board-90': { ...turned, azimuth: AZIMUTH + 90 * DEGREES },
  'board-180': { ...turned, azimuth: AZIMUTH + 180 * DEGREES },
  'board-270': { ...turned, azimuth: AZIMUTH + 270 * DEGREES },
  temple: { target: temple, zoom: 3.1 },
  // The lowest that this camera goes.
  front: { target: temple, zoom: 3.3, azimuth: FACING, elevation: 25 * DEGREES },
  rear: { target: temple, zoom: 3.1, azimuth: FACING + 150 * DEGREES },
  roof: { target: temple, zoom: 3.1, elevation: 65 * DEGREES },
  soldier: { target: { x: soldier.x / 2, y: 0.55, z: soldier.z / 2 }, zoom: 2.5 },
};

export function frame(framing: Framing): void {
  const { target, zoom, azimuth = AZIMUTH, elevation } = VIEWS[framing];
  templeCamera.reset();
  // From where the camera goes after a reset, not from where it still is.
  const { initialAzimuth, initialElevation } = templeCamera.config;
  templeCamera.orbit(azimuth - initialAzimuth, (elevation ?? initialElevation) - initialElevation);
  templeCamera.focus(target);
  templeCamera.zoomBy(zoom);
}
