import type { AssetMetadata } from '@mortal-odyssey/contracts';
import { create } from 'zustand';

import type { ModelMetrics } from '../models/measure-model.ts';
import type { AssetLibrary } from '../services/asset-library.ts';

export const STUDIO_BACKGROUNDS = ['dark', 'grey', 'light'] as const;
export type StudioBackground = (typeof STUDIO_BACKGROUNDS)[number];

export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export interface ClipInfo {
  name: string;
  durationSeconds: number;
  isPlayable: boolean;
}

/** What the viewer really loaded, as opposed to what the manifest says. */
export type ModelState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; metrics: ModelMetrics; clips: ClipInfo[] };

export type LibraryState =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  /** `revision` changes with every refresh, so that the model is loaded again. */
  | ({ status: 'ready'; revision: number } & AssetLibrary);

interface ViewOptions {
  arePanelsOpen: boolean;
  isGridVisible: boolean;
  areAxesVisible: boolean;
  isWireframe: boolean;
  isRotating: boolean;
  /** What a character carries by default. */
  isEquipped: boolean;
  background: StudioBackground;
}

interface Playback {
  clipName: string | null;
  status: 'playing' | 'paused' | 'finished';
  speed: PlaybackSpeed;
  isLooping: boolean;
  /** Incremented to start the clip again. */
  restarts: number;
}

interface AssetStudioState {
  library: LibraryState;
  selectedId: string | null;
  model: ModelState;
  view: ViewOptions;
  playback: Playback;
  /** Incremented to frame the model again. */
  cameraResets: number;

  setLibrary: (library: AssetLibrary) => void;
  failLibrary: (message: string) => void;
  select: (id: string | null) => void;
  setModel: (model: ModelState) => void;
  updateView: (changes: Partial<ViewOptions>) => void;
  resetCamera: () => void;
  updatePlayback: (changes: Partial<Pick<Playback, 'clipName' | 'speed' | 'isLooping'>>) => void;
  play: () => void;
  pause: () => void;
  restart: () => void;
  finish: () => void;
}

/** Shared by the panels (DOM) and the viewer (WebGL) of the Asset Studio. */
export const useAssetStudioStore = create<AssetStudioState>()((set) => {
  const setPlayback = (change: (playback: Playback) => Partial<Playback>) => {
    set(({ playback }) => ({ playback: { ...playback, ...change(playback) } }));
  };
  return {
    library: { status: 'loading' },
    selectedId: null,
    model: { status: 'none' },
    view: {
      arePanelsOpen: true,
      isGridVisible: true,
      areAxesVisible: false,
      isWireframe: false,
      isRotating: false,
      isEquipped: true,
      background: 'dark',
    },
    playback: { clipName: null, status: 'playing', speed: 1, isLooping: true, restarts: 0 },
    cameraResets: 0,

    setLibrary: (library) => {
      set((state) => {
        const previous = state.library.status === 'ready' ? state.library.revision : 0;
        return { library: { ...library, status: 'ready', revision: previous + 1 } };
      });
    },
    failLibrary: (message) => {
      set({ library: { status: 'failed', message } });
    },
    select: (selectedId) => {
      set({ selectedId });
    },
    setModel: (model) => {
      set({ model });
      if (model.status !== 'ready') return;
      const clipName = model.clips.find(({ isPlayable }) => isPlayable)?.name ?? null;
      setPlayback(() => ({ clipName, status: 'playing' }));
    },
    updateView: (changes) => {
      set(({ view }) => ({ view: { ...view, ...changes } }));
    },
    resetCamera: () => {
      set(({ cameraResets }) => ({ cameraResets: cameraResets + 1 }));
    },
    updatePlayback: (changes) => {
      setPlayback(() => changes);
    },
    play: () => {
      setPlayback(({ status, restarts }) => ({
        status: 'playing',
        restarts: status === 'finished' ? restarts + 1 : restarts,
      }));
    },
    pause: () => {
      setPlayback(() => ({ status: 'paused' }));
    },
    restart: () => {
      setPlayback(({ restarts }) => ({ status: 'playing', restarts: restarts + 1 }));
    },
    finish: () => {
      setPlayback(() => ({ status: 'finished' }));
    },
  };
});

export const selectedAsset = ({ library, selectedId }: AssetStudioState): AssetMetadata | null =>
  (library.status === 'ready' && library.assets.find(({ id }) => id === selectedId)) || null;
