import { create } from 'zustand';

import type { Arrangement, ClipName } from './creature-review-layout.ts';

export const FRAMINGS = ['board', 'combat', 'creature', 'head'] as const;
export type Framing = (typeof FRAMINGS)[number];

/** What the renderer really did, measured in this browser. */
export interface RenderSample {
  readonly framesPerSecond: number;
  readonly drawCalls: number;
  readonly triangles: number;
}

interface CreatureReviewState {
  status: string;
  clip: ClipName;
  isPlaying: boolean;
  /** Share of the clip that is shown while it does not play, from 0 to 100. */
  moment: number;
  hasAxe: boolean;
  hasOverlays: boolean;
  arrangement: Arrangement;
  /** Sixths of a full turn that the Minotaur looks away from where it would look. */
  facing: number;
  framing: Framing;
  arePanelsOpen: boolean;
  sample: RenderSample | null;
  update: (changes: Partial<Omit<CreatureReviewState, 'update'>>) => void;
}

/** Shared by the panel (DOM) and the scene (WebGL) of the creature review. */
export const useCreatureReviewStore = create<CreatureReviewState>()((set) => ({
  status: 'loading',
  clip: 'idle',
  isPlaying: true,
  moment: 0,
  hasAxe: true,
  hasOverlays: true,
  arrangement: 'side by side',
  facing: 0,
  framing: 'combat',
  arePanelsOpen: true,
  sample: null,
  update: (changes) => {
    set(changes);
  },
}));
