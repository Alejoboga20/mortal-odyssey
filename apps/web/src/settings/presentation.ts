import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { preferenceStorage } from '../lib/preference-storage.ts';

/** `system` follows the operating system. */
export const MOTION_CHOICES = ['system', 'reduced', 'full'] as const;
/** Factors. PROVISIONAL, for playtesting. */
export const ANIMATION_SPEEDS = [1, 1.5, 2] as const;
export const VOLUMES = [0, 0.25, 0.5, 0.75, 1] as const;

export const PRESENTATION_KEY = 'mortal-odyssey.presentation';

const volume = z.literal(VOLUMES);
const settingsSchema = z.object({
  motion: z.enum(MOTION_CHOICES).catch('system'),
  animationSpeed: z.literal(ANIMATION_SPEEDS).catch(1),
  masterVolume: volume.catch(1),
  /** There is no music yet. */
  musicVolume: volume.catch(0.5),
  effectsVolume: volume.catch(0.5),
});

/**
 * How the game is presented on this device. Nothing here may change a result, the length of a turn or any
 * other rule. Resolution, quality and interface scale are in src/display/preferences.ts.
 */
export type PresentationSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_PRESENTATION: PresentationSettings = settingsSchema.parse({});

/** Keeps every valid field, so one outdated value does not discard the others. */
function parseSettings(stored: unknown): PresentationSettings {
  const result = settingsSchema.safeParse(stored);
  return result.success ? result.data : DEFAULT_PRESENTATION;
}

interface PresentationState extends PresentationSettings {
  update: (changes: Partial<PresentationSettings>) => void;
  reset: () => void;
}

export const usePresentationSettings = create<PresentationState>()(
  persist(
    (set) => ({
      ...DEFAULT_PRESENTATION,
      update: (changes) => {
        set(changes);
      },
      reset: () => {
        set(DEFAULT_PRESENTATION);
      },
    }),
    {
      name: PRESENTATION_KEY,
      version: 1,
      storage: createJSONStorage(() => preferenceStorage),
      partialize: ({ update: _update, reset: _reset, ...settings }) => settings,
      migrate: (stored) => stored as PresentationSettings,
      merge: (stored, current) => ({ ...current, ...parseSettings(stored) }),
    },
  ),
);
