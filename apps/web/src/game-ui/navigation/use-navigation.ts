import { useEffect, useLayoutEffect, useRef } from 'react';
import { useStore } from 'zustand';

import { useScope } from './contexts.ts';
import type { UiCommand } from './commands.ts';
import {
  navigation,
  type NavigationState,
  type Press,
  type ScopeOwner,
} from './navigation-system.ts';

/** Observes focus and scopes, which change with a press at most. */
export function useNavigationState<T>(selector: (state: NavigationState) => T): T {
  return useStore(navigation.store, selector);
}

/**
 * Runs `handler` when an owner of the scope uses the command, whatever has the focus. `null` turns it off.
 * With an `owner` of its own, the command is open to other players than the scope: pausing, for example.
 */
export function useCommand(
  command: UiCommand,
  handler: ((press: Press) => void) | null | undefined,
  owner: ScopeOwner | null = null,
): void {
  const { id } = useScope();
  const latest = useRef({ handler, owner });
  useLayoutEffect(() => {
    latest.current = { handler, owner };
  });
  const isEnabled = Boolean(handler);
  useLayoutEffect(() => {
    if (!isEnabled) return;
    return navigation.addCommand(id, {
      command,
      owner: () => latest.current.owner,
      run: (press) => latest.current.handler?.(press),
    });
  }, [id, command, isEnabled]);
}

/** Starts the navigation for the whole session. For the application shell only. */
export function useNavigationSystem(): void {
  useEffect(() => navigation.start(), []);
}
