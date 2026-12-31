import type { StateStorage } from 'zustand/middleware';

/**
 * Where choices for this browser are kept. Storage may be blocked or full. Preferences then last until
 * the page closes.
 */
export const preferenceStorage: StateStorage = {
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
      console.warn('Preferences could not be saved', error);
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
