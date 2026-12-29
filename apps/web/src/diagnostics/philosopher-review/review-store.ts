import { create } from 'zustand';

import type { CharacterId, ClipName, Framing, Item } from './review-layout.ts';

/** What the renderer really did, measured in this browser. */
export interface RenderSample {
  readonly framesPerSecond: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly device: string;
  /** What hangs on socket_hand_r in the scene, or "nothing". */
  readonly held: string;
  /** Farthest that it was from its socket in any frame since it was taken, in millimetres. */
  readonly offSocket: number;
}

interface PhilosopherReviewState {
  status: string;
  character: CharacterId;
  item: Item;
  clip: ClipName;
  isPlaying: boolean;
  /** Share of the clip that is shown while it does not play, from 0 to 100. */
  moment: number;
  isCompared: boolean;
  framing: Framing;
  sample: RenderSample | null;
  update: (changes: Partial<Omit<PhilosopherReviewState, 'update'>>) => void;
}

/** Shared by the panel (DOM) and the scene (WebGL) of the page. */
export const usePhilosopherReviewStore = create<PhilosopherReviewState>()((set) => ({
  status: 'loading',
  character: 'character-philosopher',
  item: 'weapon-philosophical-tome',
  clip: 'idle',
  isPlaying: true,
  moment: 0,
  isCompared: true,
  framing: 'pair',
  sample: null,
  update: (changes) => {
    set(changes);
  },
}));
