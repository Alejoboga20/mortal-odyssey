/**
 * Entry point of the board renderer. It draws supplied board views, paths and exploration, and
 * contains no rules. See docs/BOARD_RENDERING.md.
 */
export type * from './types.ts';
export { DEFAULT_BOARD_LAYOUT, isSameHex, type BoardLayout } from './adapters/hex-layout.ts';
export {
  createBoardModel,
  findTile,
  type BoardBounds,
  type BoardModel,
  type BoardModelOptions,
  type BoardTile,
} from './adapters/board-model.ts';
export { createExploredBoardModel } from './adapters/explored-board.ts';
export { DIAGNOSTIC_BOARD_THEME, type BoardTheme } from './theme.ts';
export {
  BoardCameraRig,
  DEFAULT_BOARD_CAMERA,
  type BoardCameraConfig,
  type CameraPose,
} from './camera/board-camera-rig.ts';
export { closestTile, hasTile, stepCursor } from './interaction/cursor.ts';
