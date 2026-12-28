import { create } from 'zustand';

import { ATTACKS, type ClipName, type PrimaryItem } from './review-layout.ts';

export const FRAMINGS = ['board', 'soldier', 'amphora'] as const;
export type Framing = (typeof FRAMINGS)[number];

/** What the renderer really did, measured in this browser. */
export interface RenderSample {
  readonly framesPerSecond: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly device: string;
}

interface ArtReviewState {
  status: string;
  clip: ClipName;
  isPlaying: boolean;
  /** Share of the clip that is shown while it does not play, from 0 to 100. */
  moment: number;
  primary: PrimaryItem;
  hasShield: boolean;
  hasHelmet: boolean;
  isSelected: boolean;
  framing: Framing;
  arePanelsOpen: boolean;
  sample: RenderSample | null;
  update: (changes: Partial<Omit<ArtReviewState, 'update' | 'hold'>>) => void;
  /** Changes the item in the primary hand. An attack changes to the one of the new item. */
  hold: (primary: PrimaryItem) => void;
}

/** Shared by the panel (DOM) and the scene (WebGL) of the art review. */
export const useArtReviewStore = create<ArtReviewState>()((set) => ({
  status: 'loading',
  clip: 'idle',
  isPlaying: true,
  moment: 0,
  primary: 'weapon-bronze-xiphos',
  hasShield: true,
  hasHelmet: true,
  isSelected: true,
  framing: 'board',
  arePanelsOpen: true,
  sample: null,
  update: (changes) => {
    set(changes);
  },
  hold: (primary) => {
    set(({ clip }) => {
      const attack = ATTACKS[primary];
      const isAttacking = Object.values(ATTACKS).includes(clip);
      return { primary, clip: attack && isAttacking ? attack : clip };
    });
  },
}));
