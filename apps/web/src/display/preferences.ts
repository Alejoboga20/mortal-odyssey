import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { preferenceStorage } from '../lib/preference-storage.ts';
import { GRAPHICS_QUALITIES, RENDER_SCALES } from './graphics.ts';

export const UI_SCALES = [1, 1.25, 1.5, 2] as const;

export const PREFERENCES_KEY = 'mortal-odyssey.display';

const preferencesSchema = z.object({
  quality: z.enum(GRAPHICS_QUALITIES).catch('medium'),
  renderScale: z.literal(RENDER_SCALES).catch(1),
  /** Multiplies the size of the whole interface. */
  uiScale: z.literal(UI_SCALES).catch(1),
});

/** What someone chose for this device. Current facts belong in display-system.ts. */
export type DisplayPreferences = z.infer<typeof preferencesSchema>;

export const DEFAULT_PREFERENCES: DisplayPreferences = preferencesSchema.parse({});

/** Keeps every valid field, so one outdated value does not discard the others. */
export function parsePreferences(stored: unknown): DisplayPreferences {
  const result = preferencesSchema.safeParse(stored);
  return result.success ? result.data : DEFAULT_PREFERENCES;
}

interface PreferencesState extends DisplayPreferences {
  update: (changes: Partial<DisplayPreferences>) => void;
  reset: () => void;
}

export const useDisplayPreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      ...DEFAULT_PREFERENCES,
      update: (changes) => {
        set(changes);
      },
      reset: () => {
        set(DEFAULT_PREFERENCES);
      },
    }),
    {
      name: PREFERENCES_KEY,
      version: 1,
      storage: createJSONStorage(() => preferenceStorage),
      partialize: ({ quality, renderScale, uiScale }) => ({ quality, renderScale, uiScale }),
      // `merge` validates whatever comes out, from any version.
      migrate: (stored) => stored as DisplayPreferences,
      merge: (stored, current) => ({ ...current, ...parsePreferences(stored) }),
    },
  ),
);
