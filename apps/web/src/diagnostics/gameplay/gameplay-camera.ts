import { BoardCameraRig } from '../../features/board-rendering/index.ts';
import type { VisualContext } from '../../features/board-rendering/context-scale.ts';

/** Turned as in the Golden Scene. */
const INITIAL_AZIMUTH = (-20 * Math.PI) / 180;

/** One for each board, so that a combat does not move the view of the map. */
export const gameplayCameras: Readonly<Record<VisualContext, BoardCameraRig>> = {
  // The party knows little of the map at first.
  exploration: new BoardCameraRig({
    maxZoom: 16,
    initialZoom: 1.7,
    initialAzimuth: INITIAL_AZIMUTH,
  }),
  combat: new BoardCameraRig({ initialAzimuth: INITIAL_AZIMUTH }),
};
