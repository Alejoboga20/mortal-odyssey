/**
 * Components for scenes. Apart from index.ts, because they bring Three.js along: import them
 * only from lazily loaded scenes.
 */
export { BoardCamera } from './camera/BoardCamera.tsx';
export { BoardPointerControls } from './camera/BoardPointerControls.tsx';
export { BoardLights } from './components/BoardLights.tsx';
export { HexBoard } from './components/HexBoard.tsx';
export { useBoard } from './components/board-context.ts';
export { PathOverlay } from './overlays/PathOverlay.tsx';
export { TileLabels, type TileLabel } from './overlays/TileLabels.tsx';
export {
  BlockedOverlay,
  CursorOverlay,
  HoverOverlay,
  MarkerOverlay,
  ReachableOverlay,
  SelectionOverlay,
} from './overlays/TileOverlays.tsx';
export { Instances } from './terrain/Instances.tsx';
export { explorationTints } from './terrain/tile-instances.ts';
export {
  NO_DECORATIONS,
  PLACEHOLDER_DECORATIONS,
  type DecorationComponent,
} from './terrain/decorations.ts';
