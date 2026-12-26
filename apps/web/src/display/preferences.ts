import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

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

/** Storage may be blocked or full. Preferences then last until the page closes. */
const storage: StateStorage = {
  getItem(key) {
    try {
      const value = localStorage.getItem(key);
      // Rejects malformed content here, where it can be ignored.
      if (value !== null) JSON.parse(value);
      return value;
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn('Display preferences could not be saved', error);
    }
  },
  removeItem(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing was stored.
    }
  },
};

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
      storage: createJSONStorage(() => storage),
      partialize: ({ quality, renderScale, uiScale }) => ({ quality, renderScale, uiScale }),
      // `merge` validates whatever comes out, from any version.
      migrate: (stored) => stored as DisplayPreferences,
      merge: (stored, current) => ({ ...current, ...parsePreferences(stored) }),
    },
  ),
);
