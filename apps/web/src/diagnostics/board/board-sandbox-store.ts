import { create } from 'zustand';

import { isSameHex, type HexCoordinate } from '../../features/board-rendering/index.ts';
import type { LocalPlayerSlot } from '../../input/index.ts';
import { DEFAULT_FIXTURE, type BoardFixture } from './fixtures.ts';

/** What directions on the keyboard, the directional pad and the left stick move. */
export const DIRECTION_MODES = ['cursor', 'camera'] as const;
export type DirectionMode = (typeof DIRECTION_MODES)[number];

export interface SandboxView {
  readonly arePanelsOpen: boolean;
  readonly coordinates: boolean;
  readonly costs: boolean;
  readonly selection: boolean;
  readonly reachability: boolean;
  readonly path: boolean;
  readonly exploration: boolean;
  readonly decorations: boolean;
  readonly markers: boolean;
}

/** Sampled from the renderer and the camera a few times per second, never per frame. */
export interface SceneSample {
  readonly tileCount: number;
  readonly framesPerSecond: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly zoom: number;
  readonly azimuthDegrees: number;
  readonly elevationDegrees: number;
}

interface BoardSandboxState {
  fixture: BoardFixture;
  /** The local player whose device moves the cursor and the camera. Not a turn. */
  activeSlot: LocalPlayerSlot;
  directionMode: DirectionMode;
  hovered: HexCoordinate | null;
  selected: HexCoordinate | null;
  /** Where the active player's device is on the board. Null until it is used. */
  cursor: HexCoordinate | null;
  view: SandboxView;
  /** Null while nothing is rendered. */
  sample: SceneSample | null;

  chooseFixture: (fixture: BoardFixture) => void;
  setActiveSlot: (slot: LocalPlayerSlot) => void;
  setDirectionMode: (mode: DirectionMode) => void;
  hover: (coordinate: HexCoordinate | null) => void;
  select: (coordinate: HexCoordinate | null) => void;
  moveCursor: (coordinate: HexCoordinate) => void;
  updateView: (changes: Partial<SandboxView>) => void;
  setSample: (sample: SceneSample | null) => void;
}

/** Shared by the panels (DOM), the scene (WebGL) and the controls of the Board Sandbox. */
export const useBoardSandboxStore = create<BoardSandboxState>()((set, get) => ({
  fixture: DEFAULT_FIXTURE,
  activeSlot: 1,
  directionMode: 'cursor',
  hovered: null,
  selected: null,
  cursor: null,
  view: {
    arePanelsOpen: true,
    coordinates: false,
    costs: true,
    selection: true,
    reachability: true,
    path: true,
    exploration: false,
    decorations: true,
    markers: false,
  },
  sample: null,

  chooseFixture: (fixture) => {
    set({ fixture, hovered: null, selected: null, cursor: null });
  },
  setActiveSlot: (activeSlot) => {
    set({ activeSlot });
  },
  setDirectionMode: (directionMode) => {
    set({ directionMode });
  },
  hover: (hovered) => {
    // The pointer reports every movement within a tile.
    if (!isSameHex(get().hovered, hovered)) set({ hovered });
  },
  select: (selected) => {
    // The cursor continues from there.
    set(selected ? { selected, cursor: selected } : { selected });
  },
  moveCursor: (cursor) => {
    set({ cursor });
  },
  updateView: (changes) => {
    set(({ view }) => ({ view: { ...view, ...changes } }));
  },
  setSample: (sample) => {
    set({ sample });
  },
}));
