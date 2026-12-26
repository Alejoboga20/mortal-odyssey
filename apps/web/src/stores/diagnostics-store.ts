import { create } from 'zustand';

interface DiagnosticsState {
  isRotating: boolean;
  toggleRotation: () => void;
}

/** Shared by the diagnostics controls (DOM) and the diagnostic scene (WebGL). */
export const useDiagnosticsStore = create<DiagnosticsState>()((set) => ({
  isRotating: true,
  toggleRotation: () => {
    set((state) => ({ isRotating: !state.isRotating }));
  },
}));
