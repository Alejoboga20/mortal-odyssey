import { hexToWorld } from '@mortal-odyssey/game-core';

import { BoardCameraRig } from '../../features/board-rendering/index.ts';
import { SOLDIER_TILE } from './forest-layout.ts';
import type { Framing } from './forest-review-store.ts';

/** As in the art review, so that both can be compared. */
const AZIMUTH = (-20 * Math.PI) / 180;

/** The board's own camera. Zoom 1 shows every tile. */
export const forestCamera = new BoardCameraRig({ maxZoom: 14, initialAzimuth: AZIMUTH });

const soldier = hexToWorld(SOLDIER_TILE, 1);
const between = (q: number, r: number) => hexToWorld({ q, r }, 1);
const VIEWS: Readonly<Record<Framing, { x: number; y: number; z: number; zoom: number }>> = {
  board: { x: 0, y: 0, z: 0, zoom: 1 },
  soldier: { ...soldier, y: 0.4, zoom: 3.6 },
  // Where the path goes from the plains into the wood.
  transition: { ...between(-2.5, 1), y: 0.2, zoom: 3 },
  // Plains without a path next to a forest without one.
  comparison: { ...between(1.5, 0), y: 0.2, zoom: 3.4 },
};

export function frame(framing: Framing, turn: number): void {
  const { zoom, ...target } = VIEWS[framing];
  forestCamera.reset();
  forestCamera.orbit((turn * Math.PI) / 3, 0);
  forestCamera.focus(target);
  forestCamera.zoomBy(zoom / forestCamera.config.initialZoom);
}
