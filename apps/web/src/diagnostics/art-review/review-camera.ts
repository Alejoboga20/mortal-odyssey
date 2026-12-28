import { hexToWorld } from '@mortal-odyssey/game-core';

import { BoardCameraRig } from '../../features/board-rendering/index.ts';
import type { Framing } from './art-review-store.ts';
import { AMPHORA_OFFSET, AMPHORA_TILE } from './review-layout.ts';

/** Seen a little from the side, so that a shield does not hide its bearer. */
const AZIMUTH = (-20 * Math.PI) / 180;

/** The board's own camera. Zoom 1 shows every tile. */
export const reviewCamera = new BoardCameraRig({ maxZoom: 14, initialAzimuth: AZIMUTH });

const amphora = hexToWorld(AMPHORA_TILE, 1);
const VIEWS: Readonly<Record<Framing, { x: number; y: number; z: number; zoom: number }>> = {
  board: { x: 0, y: 0, z: 0, zoom: 1 },
  soldier: { x: 0, y: 0.58, z: 0, zoom: 4.4 },
  amphora: {
    x: amphora.x + AMPHORA_OFFSET.x,
    y: 0.2,
    z: amphora.z + AMPHORA_OFFSET.z,
    zoom: 9,
  },
};

export function frame(framing: Framing): void {
  const { zoom, ...target } = VIEWS[framing];
  reviewCamera.reset();
  reviewCamera.focus(target);
  reviewCamera.zoomBy(zoom / reviewCamera.config.initialZoom);
}
