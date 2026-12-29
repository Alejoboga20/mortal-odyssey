import { BoardCameraRig } from '../../features/board-rendering/index.ts';
import type { Framing } from './creature-review-store.ts';

/** As in the art review: the board's own camera, a little from the side. */
export const creatureCamera = new BoardCameraRig({
  maxZoom: 14,
  initialAzimuth: (-20 * Math.PI) / 180,
});

const VIEWS: Readonly<Record<Framing, { x: number; y: number; z: number; zoom: number }>> = {
  board: { x: 0, y: 0, z: 0, zoom: 1 },
  // The creature with every neighbouring tile, which a fight needs to show.
  combat: { x: 0.2, y: 0.5, z: 0, zoom: 1.9 },
  creature: { x: 0, y: 0.95, z: 0, zoom: 3.2 },
  head: { x: 0, y: 1.5, z: 0.35, zoom: 8 },
};

export function frame(framing: Framing): void {
  const { zoom, ...target } = VIEWS[framing];
  creatureCamera.reset();
  creatureCamera.focus(target);
  creatureCamera.zoomBy(zoom / creatureCamera.config.initialZoom);
}
