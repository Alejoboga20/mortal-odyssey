import type { BoardBounds } from '../adapters/board-model.ts';
import type { ScreenVector, WorldPoint } from '../types.ts';

const DEGREES = Math.PI / 180;

/** Angles in radians. */
export interface BoardCameraConfig {
  /** Rotation around the board. At 0 the camera looks north, and it turns towards the east. */
  readonly initialAzimuth: number;
  /** Null allows every rotation. */
  readonly azimuthLimits: { readonly min: number; readonly max: number } | null;
  /** Rotation of one step. At 60 degrees the grid looks the same after each. */
  readonly rotationStep: number;
  /** Height of the camera above the horizon: 0 looks from the side, a right angle straight down. */
  readonly initialElevation: number;
  readonly minElevation: number;
  readonly maxElevation: number;
  /** 1 shows the whole board, 2 half of it per axis. */
  readonly initialZoom: number;
  readonly minZoom: number;
  readonly maxZoom: number;
  /** Share of the view that a framed board covers. */
  readonly framing: number;
  /** How far beyond the outermost tiles the target may go, in world units. */
  readonly panMargin: number;
  /** Share of the view, from its middle, where `keepInView` leaves the camera alone. */
  readonly comfortZone: number;
  /** How fast transitions end, per second. Higher is faster. */
  readonly responsiveness: number;
}

/** Diagnostic defaults. The final angle is an art direction decision. */
export const DEFAULT_BOARD_CAMERA: BoardCameraConfig = {
  initialAzimuth: 0,
  azimuthLimits: null,
  rotationStep: 60 * DEGREES,
  initialElevation: 45 * DEGREES,
  minElevation: 25 * DEGREES,
  maxElevation: 80 * DEGREES,
  initialZoom: 1,
  minZoom: 0.5,
  maxZoom: 8,
  framing: 0.92,
  panMargin: 1,
  comfortZone: 0.7,
  responsiveness: 14,
};

export interface CameraPose {
  /** The point in the middle of the view. */
  readonly target: WorldPoint;
  readonly azimuth: number;
  readonly elevation: number;
  readonly zoom: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const NO_BOUNDS: BoardBounds = {
  minX: 0,
  maxX: 0,
  minZ: 0,
  maxZ: 0,
  minY: 0,
  maxY: 0,
  radius: 1,
};

/**
 * Where the board camera is and where it is going. Plain numbers, without Three.js, React or
 * input: whoever controls the camera calls it, and `BoardCamera` applies the result each frame.
 */
export class BoardCameraRig {
  readonly config: BoardCameraConfig;
  #bounds = NO_BOUNDS;
  #viewport = { width: 1, height: 1 };
  #goal: CameraPose;
  #pose: CameraPose;

  constructor(config: Partial<BoardCameraConfig> = {}) {
    this.config = { ...DEFAULT_BOARD_CAMERA, ...config };
    this.#goal = this.#pose = this.#framed();
  }

  /** What the camera shows now. */
  get pose(): CameraPose {
    return this.#pose;
  }

  get bounds(): BoardBounds {
    return this.#bounds;
  }

  /** Screen pixels (CSS) per world unit, across the view. */
  get pixelsPerUnit(): number {
    return this.#pixelsPerUnit(this.#pose);
  }

  /** Frames a board at once. A board of the same extent leaves the view as it is. */
  setBounds(bounds: BoardBounds): void {
    const keys = Object.keys(bounds) as (keyof BoardBounds)[];
    if (keys.every((key) => bounds[key] === this.#bounds[key])) return;
    this.#bounds = bounds;
    this.#goal = this.#pose = this.#framed();
  }

  /** Zoom is relative to the view, so the same part of the board stays framed. */
  setViewport(width: number, height: number): void {
    this.#viewport = { width: Math.max(1, width), height: Math.max(1, height) };
  }

  get viewport(): { readonly width: number; readonly height: number } {
    return this.#viewport;
  }

  reset(): void {
    // The short way round, not back through every turn made before.
    const turns = Math.round((this.#pose.azimuth - this.config.initialAzimuth) / (2 * Math.PI));
    this.#pose = { ...this.#pose, azimuth: this.#pose.azimuth - turns * 2 * Math.PI };
    this.#goal = this.#framed();
  }

  /** Moves the view over the board by pixels, at once: x = right, y = up. */
  pan({ x, y }: ScreenVector): void {
    const shift = this.#toGround({ x, y }, this.#pose);
    const move = (pose: CameraPose) =>
      this.#constrain({
        ...pose,
        target: { x: pose.target.x + shift.x, y: pose.target.y, z: pose.target.z + shift.z },
      });
    this.#goal = move(this.#goal);
    this.#pose = move(this.#pose);
  }

  zoomBy(factor: number): void {
    this.#goal = this.#constrain({ ...this.#goal, zoom: this.#goal.zoom * factor });
  }

  /** Turns and tilts freely, at once. */
  orbit(azimuth: number, elevation: number): void {
    const turn = (pose: CameraPose) =>
      this.#constrain({
        ...pose,
        azimuth: pose.azimuth + azimuth,
        elevation: pose.elevation + elevation,
      });
    this.#goal = turn(this.#goal);
    this.#pose = turn(this.#pose);
  }

  /** Turns to the next or previous multiple of the rotation step. */
  rotateStep(direction: 1 | -1): void {
    const { initialAzimuth, rotationStep } = this.config;
    const steps = (this.#goal.azimuth - initialAzimuth) / rotationStep;
    // Not affected by rounding when already at a step.
    const next = direction > 0 ? Math.floor(steps + 1e-6) + 1 : Math.ceil(steps - 1e-6) - 1;
    this.#goal = this.#constrain({
      ...this.#goal,
      azimuth: initialAzimuth + next * rotationStep,
    });
  }

  /** Brings a point to the middle. Orientation and zoom stay. */
  focus(target: WorldPoint): void {
    this.#goal = this.#constrain({ ...this.#goal, target });
  }

  /** Moves as little as needed to show a point away from the edges. */
  keepInView(point: WorldPoint): void {
    const { target, azimuth, elevation } = this.#goal;
    const scale = this.#pixelsPerUnit(this.#goal);
    const [x, z] = [point.x - target.x, point.z - target.z];
    const right = (x * Math.cos(azimuth) - z * Math.sin(azimuth)) * scale;
    const up =
      ((-x * Math.sin(azimuth) - z * Math.cos(azimuth)) * Math.sin(elevation) +
        (point.y - target.y) * Math.cos(elevation)) *
      scale;
    const limitX = (this.#viewport.width / 2) * this.config.comfortZone;
    const limitY = (this.#viewport.height / 2) * this.config.comfortZone;
    const shift = this.#toGround(
      { x: right - clamp(right, -limitX, limitX), y: up - clamp(up, -limitY, limitY) },
      this.#goal,
    );
    this.focus({ x: target.x + shift.x, y: target.y, z: target.z + shift.z });
  }

  /** Continues transitions. The result does not depend on how the time is divided. */
  advance(seconds: number): void {
    const [from, to] = [this.#pose, this.#goal];
    if (from === to) return;
    const remaining = Math.exp(-this.config.responsiveness * seconds);
    const mix = (a: number, b: number) => b + (a - b) * remaining;
    const pose: CameraPose = {
      target: {
        x: mix(from.target.x, to.target.x),
        y: mix(from.target.y, to.target.y),
        z: mix(from.target.z, to.target.z),
      },
      azimuth: mix(from.azimuth, to.azimuth),
      elevation: mix(from.elevation, to.elevation),
      zoom: mix(from.zoom, to.zoom),
    };
    const distance =
      Math.abs(pose.target.x - to.target.x) +
      Math.abs(pose.target.y - to.target.y) +
      Math.abs(pose.target.z - to.target.z) +
      Math.abs(pose.azimuth - to.azimuth) +
      Math.abs(pose.elevation - to.elevation) +
      Math.abs(pose.zoom - to.zoom);
    this.#pose = distance < 1e-3 ? to : pose;
  }

  #framed(): CameraPose {
    const { minX, maxX, minZ, maxZ } = this.#bounds;
    return this.#constrain({
      target: { x: (minX + maxX) / 2, y: 0, z: (minZ + maxZ) / 2 },
      azimuth: this.config.initialAzimuth,
      elevation: this.config.initialElevation,
      zoom: this.config.initialZoom,
    });
  }

  #constrain(pose: CameraPose): CameraPose {
    const { azimuthLimits, minElevation, maxElevation, minZoom, maxZoom, panMargin } = this.config;
    const { minX, maxX, minZ, maxZ } = this.#bounds;
    return {
      target: {
        x: clamp(pose.target.x, minX - panMargin, maxX + panMargin),
        y: pose.target.y,
        z: clamp(pose.target.z, minZ - panMargin, maxZ + panMargin),
      },
      azimuth: azimuthLimits
        ? clamp(pose.azimuth, azimuthLimits.min, azimuthLimits.max)
        : pose.azimuth,
      elevation: clamp(pose.elevation, minElevation, maxElevation),
      zoom: clamp(pose.zoom, minZoom, maxZoom),
    };
  }

  /** At zoom 1 the board fits however it is turned. Tilting does not change the scale. */
  #pixelsPerUnit({ zoom }: CameraPose): number {
    const { radius, minY, maxY } = this.#bounds;
    const { framing, initialElevation } = this.config;
    const height =
      2 * radius * Math.sin(initialElevation) + (maxY - minY) * Math.cos(initialElevation);
    const { width: viewWidth, height: viewHeight } = this.#viewport;
    return Math.min(viewWidth / (2 * radius), viewHeight / height) * framing * zoom;
  }

  /** The movement on the ground that looks like a movement on the screen. */
  #toGround({ x, y }: ScreenVector, pose: CameraPose): { x: number; z: number } {
    const scale = this.#pixelsPerUnit(pose);
    const right = x / scale;
    // The ground is foreshortened.
    const forward = y / (scale * Math.sin(pose.elevation));
    const [sin, cos] = [Math.sin(pose.azimuth), Math.cos(pose.azimuth)];
    return { x: right * cos - forward * sin, z: -right * sin - forward * cos };
  }
}
