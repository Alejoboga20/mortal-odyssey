import type { ExplorationStatus, TerrainId } from './types.ts';

export interface SurfaceStyle {
  readonly color: string;
  readonly roughness: number;
}

export interface TerrainStyle extends SurfaceStyle {
  /** Moves the surface up or down, in units of elevation. */
  readonly surfaceOffset?: number;
}

export interface OverlayStyle {
  readonly color: string;
  readonly opacity: number;
}

export type OverlayName =
  | 'hover'
  | 'selection'
  | 'cursor'
  | 'reachable'
  | 'blocked'
  | 'path'
  | 'pathStart'
  | 'destination'
  | 'marker';

/** Everything about the board's look that is not geometry. */
export interface BoardTheme {
  readonly background: string;
  readonly terrain: Readonly<Record<TerrainId, TerrainStyle>>;
  /** For terrain that has no style. */
  readonly fallbackTerrain: TerrainStyle;
  /** Covers unknown tiles, whatever their terrain. */
  readonly concealed: SurfaceStyle;
  /** Multiplies the colors of a tile and its decoration. */
  readonly explorationTints: Readonly<Record<Exclude<ExplorationStatus, 'unknown'>, string>>;
  readonly decorations: Readonly<Record<'canopy' | 'trunk' | 'rock', SurfaceStyle>>;
  readonly overlays: Readonly<Record<OverlayName, OverlayStyle>>;
  /** Pulls overlays towards the camera, in steps of the depth buffer, past uneven ground. 1 by default. */
  readonly overlayDepthBias?: number;
}

/** Technical placeholder. Not the game's look: see docs/art-direction/ART_DIRECTION_DOCUMENT.md. */
export const DIAGNOSTIC_BOARD_THEME: BoardTheme = {
  background: '#26282b',
  terrain: {
    grass: { color: '#7da35a', roughness: 0.95 },
    forest: { color: '#5c8248', roughness: 0.95 },
    mountain: { color: '#8c8a86', roughness: 0.9 },
    water: { color: '#3f7fae', roughness: 0.35, surfaceOffset: -0.4 },
    coast: { color: '#d3bf8b', roughness: 0.95, surfaceOffset: -0.15 },
  },
  fallbackTerrain: { color: '#b06fb0', roughness: 0.9 },
  concealed: { color: '#3a3d42', roughness: 1 },
  explorationTints: { visible: '#ffffff', discovered: '#6f6f78' },
  decorations: {
    canopy: { color: '#3f6b3a', roughness: 0.95 },
    trunk: { color: '#6b4f3a', roughness: 0.95 },
    rock: { color: '#a19e99', roughness: 0.9 },
  },
  overlays: {
    hover: { color: '#ffffff', opacity: 0.7 },
    selection: { color: '#ffd23f', opacity: 1 },
    cursor: { color: '#ffffff', opacity: 1 },
    reachable: { color: '#bfe8ff', opacity: 0.45 },
    blocked: { color: '#d1343a', opacity: 0.9 },
    path: { color: '#ff8c1a', opacity: 1 },
    pathStart: { color: '#ff8c1a', opacity: 1 },
    destination: { color: '#ff8c1a', opacity: 1 },
    marker: { color: '#e05cff', opacity: 1 },
  },
};
