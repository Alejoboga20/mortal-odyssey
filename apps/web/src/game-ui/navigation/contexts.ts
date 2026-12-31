import { createContext, useContext } from 'react';

export interface ScopeReference {
  readonly id: string;
  /** Ids of the scopes around it, from the outside, and its own. */
  readonly path: readonly string[];
}

export const ScopeContext = createContext<ScopeReference | null>(null);
export const RegionContext = createContext<string | null>(null);

/** The scope that a component belongs to. `GameScreen` and `Modal` bring one. */
export function useScope(): ScopeReference {
  const scope = useContext(ScopeContext);
  if (!scope) throw new Error('This component needs a FocusScope around it, such as a GameScreen');
  return scope;
}
