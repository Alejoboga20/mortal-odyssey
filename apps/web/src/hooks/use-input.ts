import { useEffect } from 'react';
import { useStore } from 'zustand';

import { inputSystem, type InputState } from '../input/index.ts';

/** Reads input while mounted. */
export function useInputSystem(): void {
  useEffect(() => inputSystem.start(), []);
}

/** Observes devices and player assignments, which change rarely. */
export function useInputState<T>(selector: (state: InputState) => T): T {
  return useStore(inputSystem.store, selector);
}
