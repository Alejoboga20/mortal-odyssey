import { hexToWorld, type HexCoordinate } from '@mortal-odyssey/game-core';

import { BoardCameraRig, type WorldPoint } from '../../features/board-rendering/index.ts';
import { MINOTAUR, partyPlacements } from './combat-layout.ts';
import { TEMPLE_TILE } from './exploration-layout.ts';
import type { Framing } from './golden-scene-store.ts';

const DEGREES = Math.PI / 180;

/** The board's own camera, turned as in the reviews of the single references. Zoom 1 shows every tile. */
export const goldenCamera = new BoardCameraRig({ maxZoom: 16, initialAzimuth: -20 * DEGREES });

interface View {
  readonly target: WorldPoint;
  readonly zoom: number;
  /** Above the horizon. The Art Direction Document allows 40 to 55 for play. */
  readonly elevation?: number;
}

const placeOf = (coordinate: HexCoordinate, y: number): WorldPoint => ({
  ...hexToWorld(coordinate, 1),
  y,
});

function viewOf(framing: Framing, active: HexCoordinate): View {
  switch (framing) {
    case 'exploration overview':
      return { target: { x: 0, y: 0.15, z: 0 }, zoom: 0.98 };
    case 'combat overview':
      return { target: { x: 0, y: 0.75, z: 0 }, zoom: 0.92 };
    case 'active character':
      return { target: placeOf(active, 0.4), zoom: 2.6 };
    case 'character inspection':
      return { target: placeOf(active, 0.55), zoom: 7, elevation: 30 };
    case 'architecture':
      return { target: placeOf(TEMPLE_TILE, 0.6), zoom: 3.4 };
    case 'creature comparison': {
      const [soldier] = partyPlacements('pair');
      const [a, b] = [
        placeOf(MINOTAUR.coordinate, 0.75),
        placeOf(soldier?.coordinate ?? active, 0.75),
      ];
      return {
        target: { x: (a.x + b.x) / 2, y: 0.75, z: (a.z + b.z) / 2 },
        zoom: 2.9,
        elevation: 32,
      };
    }
  }
}

/** Moves to a view. The mouse goes on from there. */
export function frame(framing: Framing, active: HexCoordinate, turn: number): void {
  const { target, zoom, elevation = 45 } = viewOf(framing, active);
  goldenCamera.reset();
  const { initialElevation } = goldenCamera.config;
  goldenCamera.orbit((turn * Math.PI) / 3, elevation * DEGREES - initialElevation);
  goldenCamera.focus(target);
  goldenCamera.zoomBy(zoom);
}
