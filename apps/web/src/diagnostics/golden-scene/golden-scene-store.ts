import type { HexCoordinate } from '@mortal-odyssey/game-core';
import { create } from 'zustand';

import type { VisualContext } from '../../features/board-rendering/context-scale.ts';
import type { LoadReport } from '../../hooks/use-models.ts';
import { DEFAULT_ATMOSPHERE, type AtmosphereId } from '../../scenes/lighting/atmospheres.ts';
import type { Stage, Standing } from './exploration-layout.ts';
import type { Action, Equipment, FigureId, PartySize } from './figures.ts';

export const FRAMINGS = [
  'exploration overview',
  'active character',
  'character inspection',
  'architecture',
  'combat overview',
  'creature comparison',
] as const;
export type Framing = (typeof FRAMINGS)[number];

export const TEMPLES = [
  'building-temple-base',
  'building-temple-zeus',
  'building-temple-ares',
  'building-temple-unfinished',
] as const;

/** What the renderer really did, measured in this browser. */
export interface RenderSample {
  readonly framesPerSecond: number;
  /** Time between pictures: the middle one, and the one that 95 of 100 stay below. */
  readonly medianMilliseconds: number;
  readonly slowMilliseconds: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly materials: number;
  readonly programs: number;
  readonly textures: number;
  readonly geometries: number;
  readonly shadowCasters: number;
  readonly skinnedMeshes: number;
  readonly device: string;
}

interface GoldenSceneState extends Equipment {
  load: LoadReport;
  mode: VisualContext;
  framing: Framing;
  /** Sixths of a full turn of the camera. */
  turn: number;
  atmosphere: AtmosphereId;
  stage: Stage;
  standing: Standing;
  hasOcclusion: boolean;
  hasMovement: boolean;
  hasIndicators: boolean;
  selected: FigureId;
  selectedTile: HexCoordinate | null;
  party: PartySize;
  action: Action;
  isPlaying: boolean;
  /** Of the clip, in percent, while it does not play. */
  moment: number;
  temple: (typeof TEMPLES)[number];
  arePanelsOpen: boolean;
  sample: RenderSample | null;
  update: (changes: Partial<Omit<GoldenSceneState, 'update'>>) => void;
  frameBy: (framing: Framing) => void;
}

/** Shared by the panel (DOM) and the scene (WebGL). Presentation only: there is no game behind it. */
export const useGoldenSceneStore = create<GoldenSceneState>()((set) => ({
  load: { status: 'loading' },
  mode: 'exploration',
  framing: 'exploration overview',
  turn: 0,
  atmosphere: DEFAULT_ATMOSPHERE,
  stage: 'whole board',
  standing: 'road',
  hasOcclusion: true,
  hasMovement: false,
  hasIndicators: true,
  selected: 'soldier',
  selectedTile: null,
  party: 'pair',
  soldierWeapon: 'weapon-hoplite-spear',
  hasShield: true,
  hasHelmet: true,
  philosopherItem: 'weapon-philosophical-tome',
  hasAxe: true,
  action: 'idle',
  isPlaying: true,
  moment: 0,
  temple: 'building-temple-base',
  arePanelsOpen: true,
  sample: null,
  update: (changes) => {
    set(changes);
  },
  frameBy: (framing) => {
    set((state) => ({ framing, mode: MODES[framing] ?? state.mode, selectedTile: null }));
  },
}));

/** The others show whatever mode is on. */
const MODES: Partial<Record<Framing, VisualContext>> = {
  'exploration overview': 'exploration',
  architecture: 'exploration',
  'combat overview': 'combat',
  'creature comparison': 'combat',
};
