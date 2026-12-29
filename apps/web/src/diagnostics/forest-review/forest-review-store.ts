import { create } from 'zustand';

export const FRAMINGS = ['board', 'soldier', 'transition', 'comparison'] as const;
export type Framing = (typeof FRAMINGS)[number];
export const TURNS = [0, 1, 2, 3, 4, 5] as const;

/** What the renderer really did, measured in this browser. */
export interface RenderSample {
  readonly framesPerSecond: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly device: string;
}

interface ForestReviewState {
  status: string;
  framing: Framing;
  /** Rotation of the camera, in sixths of a full turn. */
  turn: (typeof TURNS)[number];
  hasSoldier: boolean;
  isSelected: boolean;
  hasMovement: boolean;
  hasFog: boolean;
  arePanelsOpen: boolean;
  sample: RenderSample | null;
  update: (changes: Partial<Omit<ForestReviewState, 'update'>>) => void;
}

/** Shared by the panel (DOM) and the scene (WebGL) of the forest review. */
export const useForestReviewStore = create<ForestReviewState>()((set) => ({
  status: 'loading',
  framing: 'board',
  turn: 0,
  hasSoldier: true,
  isSelected: true,
  hasMovement: false,
  hasFog: false,
  arePanelsOpen: true,
  sample: null,
  update: (changes) => {
    set(changes);
  },
}));
