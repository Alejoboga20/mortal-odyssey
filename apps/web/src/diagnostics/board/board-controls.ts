import type { HexCoordinate } from '@mortal-odyssey/game-core';

import {
  closestTile,
  findTile,
  hasTile,
  isSameHex,
  stepCursor,
  type BoardCameraRig,
  type BoardModel,
  type ScreenVector,
} from '../../features/board-rendering/index.ts';
import type { AnalogInput, InputAction, InputReader } from '../../input/index.ts';
import type { DirectionMode } from './board-sandbox-store.ts';

/**
 * What the sandbox does with semantic actions. For this page only, not gameplay bindings.
 * `select` on the selected tile confirms the movement there.
 * `PRIMARY_ACTION` and `SECONDARY_ACTION` are triggers on a controller, so they are analog.
 */
export const SANDBOX_BINDINGS = {
  select: 'CONFIRM',
  deselect: 'CANCEL',
  zoomIn: 'PRIMARY_ACTION',
  zoomOut: 'SECONDARY_ACTION',
  rotateLeft: 'PREVIOUS_TAB',
  rotateRight: 'NEXT_TAB',
  resetCamera: 'MENU',
  nextCharacter: 'PAUSE',
} as const satisfies Record<string, InputAction>;
const DIRECTIONS: AnalogInput = 'NAVIGATION';
const PAN: AnalogInput = 'SECONDARY';

/** Heights of the view per second, with the stick at its edge. */
const PAN_SPEED = 0.9;
/** Factor per second. */
const ZOOM_SPEED = 3;
/** Two directions held at once repeat separately. Together they are still one movement. */
const MIN_REPEAT_SECONDS = 0.1;
const STICK_THRESHOLD = 0.5;

/** The state that controls act on. */
export interface ControlledBoard {
  readonly model: BoardModel;
  readonly camera: BoardCameraRig;
  readonly directionMode: DirectionMode;
  readonly cursor: HexCoordinate | null;
  readonly selected: HexCoordinate | null;
  readonly moveCursor: (coordinate: HexCoordinate) => void;
  readonly select: (coordinate: HexCoordinate | null) => void;
  /** Moves the active character to the selected tile, if that is possible. */
  readonly confirmMove: () => void;
  /** Changes to another character of the same player. */
  readonly nextCharacter: () => void;
}

export class BoardControls {
  #secondsSinceStep = Infinity;

  /** Applies one update of the active player's input. Call it once per input update. */
  update(input: InputReader, board: ControlledBoard, seconds: number): void {
    this.#secondsSinceStep += seconds;
    this.#updateCamera(input, board, seconds);
    if (board.directionMode === 'cursor') this.#updateCursor(input, board);

    if (input.phase(SANDBOX_BINDINGS.select) === 'pressed' && board.cursor) {
      if (isSameHex(board.cursor, board.selected)) board.confirmMove();
      else board.select(board.cursor);
    }
    if (input.phase(SANDBOX_BINDINGS.deselect) === 'pressed') board.select(null);
    if (input.phase(SANDBOX_BINDINGS.nextCharacter) === 'pressed') board.nextCharacter();
  }

  #updateCamera(input: InputReader, board: ControlledBoard, seconds: number): void {
    const { camera } = board;
    const distance = PAN_SPEED * camera.viewport.height * seconds;
    const pan = (direction: ScreenVector) => {
      if (direction.x === 0 && direction.y === 0) return;
      camera.pan({ x: direction.x * distance, y: direction.y * distance });
    };
    pan(input.analog(PAN));
    if (board.directionMode === 'camera') pan(heldDirection(input));

    const zoom = input.value(SANDBOX_BINDINGS.zoomIn) - input.value(SANDBOX_BINDINGS.zoomOut);
    if (zoom !== 0) camera.zoomBy(ZOOM_SPEED ** (zoom * seconds));

    if (input.phase(SANDBOX_BINDINGS.rotateLeft) === 'pressed') camera.rotateStep(-1);
    if (input.phase(SANDBOX_BINDINGS.rotateRight) === 'pressed') camera.rotateStep(1);
    if (input.phase(SANDBOX_BINDINGS.resetCamera) === 'pressed') camera.reset();
  }

  #updateCursor(input: InputReader, board: ControlledBoard): void {
    const triggered = NAVIGATION_ACTIONS.filter((action) => input.isTriggered(action));
    if (triggered.length === 0) return;
    const isNewPress = triggered.some((action) => input.phase(action) === 'pressed');
    if (!isNewPress && this.#secondsSinceStep < MIN_REPEAT_SECONDS) return;
    this.#secondsSinceStep = 0;

    const { model, camera, cursor } = board;
    // The first press shows the cursor, where the camera looks.
    const next = cursor
      ? stepCursor(cursor, heldDirection(input), camera.pose.azimuth, hasTile(model))
      : (board.selected ?? closestTile(model, camera.pose.target));
    if (!next) return;
    board.moveCursor(next);
    const tile = findTile(model, next);
    if (tile) camera.keepInView(tile.surface);
  }
}

export function focusTile(
  { model, camera }: Pick<ControlledBoard, 'model' | 'camera'>,
  coordinate: HexCoordinate | null,
): void {
  const tile = coordinate && findTile(model, coordinate);
  if (tile) camera.focus(tile.surface);
}

const NAVIGATION_ACTIONS = [
  'NAVIGATE_UP',
  'NAVIGATE_DOWN',
  'NAVIGATE_LEFT',
  'NAVIGATE_RIGHT',
] as const satisfies readonly InputAction[];

/** The stick can point at each of six neighbours. The directional pad only has eight ways. */
function heldDirection(input: InputReader): ScreenVector {
  const stick = input.analog(DIRECTIONS);
  if (Math.hypot(stick.x, stick.y) >= STICK_THRESHOLD) return stick;
  const [up, down, left, right] = NAVIGATION_ACTIONS.map((action) =>
    input.isActive(action) ? 1 : 0,
  ) as [number, number, number, number];
  const [x, y] = [right - left, up - down];
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}
