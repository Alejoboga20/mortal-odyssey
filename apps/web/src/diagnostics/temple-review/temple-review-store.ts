import { create } from 'zustand';

import type { Layout, TempleId } from './temple-layout.ts';

/** The numbers are degrees that the ordinary board view is turned by. */
export const FRAMINGS = [
  'board',
  'board-90',
  'board-180',
  'board-270',
  'temple',
  'front',
  'rear',
  'roof',
  'soldier',
] as const;
export type Framing = (typeof FRAMINGS)[number];

/** What the renderer really did, measured in this browser. */
export interface RenderSample {
  readonly framesPerSecond: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly device: string;
}

interface TempleReviewState {
  status: string;
  layout: Layout;
  temple: TempleId;
  /** Hides the node `ornaments`, which leaves what all temples share. */
  hasOrnaments: boolean;
  hasSoldier: boolean;
  framing: Framing;
  arePanelsOpen: boolean;
  sample: RenderSample | null;
  update: (changes: Partial<Omit<TempleReviewState, 'update'>>) => void;
}

/** Shared by the panel (DOM) and the scene (WebGL) of the temple review. */
export const useTempleReviewStore = create<TempleReviewState>()((set) => ({
  status: 'loading',
  layout: 'single',
  temple: 'building-temple-base',
  hasOrnaments: true,
  hasSoldier: true,
  framing: 'board',
  arePanelsOpen: true,
  sample: null,
  update: (changes) => {
    set(changes);
  },
}));
