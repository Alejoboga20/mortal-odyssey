import { BoardCameraRig } from '../../features/board-rendering/index.ts';
import { PAIR_OFFSET, VIEWS, type Framing } from './review-layout.ts';

const DEGREES = Math.PI / 180;

/** The board's own camera, which may also look from the side here. */
export const reviewCamera = new BoardCameraRig({
  maxZoom: 20,
  minElevation: 5 * DEGREES,
  initialAzimuth: VIEWS.board.azimuth * DEGREES,
});

export function frame(framing: Framing, isCompared: boolean): void {
  const { azimuth, elevation, y, zoom } = VIEWS[framing];
  const isAlone = framing !== 'board' && framing !== 'pair';
  reviewCamera.reset();
  reviewCamera.focus({ x: isCompared && isAlone ? -PAIR_OFFSET : 0, y, z: 0 });
  reviewCamera.zoomBy(zoom / reviewCamera.config.initialZoom);
  // From the initial angles, which the reset is heading for.
  const { initialAzimuth, initialElevation } = reviewCamera.config;
  reviewCamera.orbit(azimuth * DEGREES - initialAzimuth, elevation * DEGREES - initialElevation);
}
