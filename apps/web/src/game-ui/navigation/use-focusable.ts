import {
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type RefObject,
} from 'react';

import { emitFeedback } from '../../audio/feedback.ts';
import { LOCAL_PLAYER_SLOTS, type LocalPlayerSlot } from '../../input/index.ts';
import type { Direction, UiCommand } from './commands.ts';
import { RegionContext, useScope } from './contexts.ts';
import { navigation, type Neighbors, type Press } from './navigation-system.ts';
import { useNavigationState } from './use-navigation.ts';

export interface FocusableOptions {
  /** Unique in the scope. Needed to name the element from elsewhere, or to find it after a change. */
  id?: string | undefined;
  /** Takes the element out of the navigation. To explain why something cannot be done, block it instead. */
  isDisabled?: boolean | undefined;
  /** Can have the focus, but not be pressed: unavailable, or still working on the last press. */
  isBlocked?: boolean | undefined;
  neighbors?: Neighbors | undefined;
  onPress?: ((press: Press) => void) | undefined;
  /** Returns whether it used the direction. Otherwise the focus moves on. */
  onNavigate?: ((direction: Direction, element: HTMLElement) => boolean) | undefined;
  /** Commands that only count while this element has the focus. */
  commands?: Partial<Record<UiCommand, (press: Press) => void>> | undefined;
}

export interface Focusable<E extends HTMLElement> {
  id: string;
  isFocused: boolean;
  /** Whose focus it is, in scopes with a cursor for each player. */
  focusedBy: readonly LocalPlayerSlot[];
  ref: RefObject<E | null>;
  /** For the element, next to `ref`. */
  props: {
    'data-focus-id': string;
    'data-focused': true | undefined;
    tabIndex: number;
    onClick: () => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
}

/**
 * Makes an element part of the navigation. `FocusableButton` and `FocusableCard` use it, and a new kind of
 * control may too. Give the element the class `focus-frame` and a role.
 */
export function useFocusable<E extends HTMLElement>(options: FocusableOptions): Focusable<E> {
  const generatedId = useId();
  const id = options.id ?? generatedId;
  const scope = useScope();
  const region = useContext(RegionContext);
  const ref = useRef<E>(null);

  // First, so that the effects below and any press see the current values.
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    return navigation.addItem(scope.id, {
      id,
      region,
      element,
      isDisabled: () => latest.current.isDisabled ?? false,
      neighbors: () => latest.current.neighbors,
      press(press) {
        const { isBlocked, onPress } = latest.current;
        if (!onPress) return;
        emitFeedback(isBlocked ? 'invalid' : 'confirm');
        if (!isBlocked) onPress(press);
      },
      navigate: (direction) => latest.current.onNavigate?.(direction, element) ?? false,
      command: (command) => latest.current.commands?.[command],
    });
  }, [scope.id, id, region]);

  const isDisabled = options.isDisabled ?? false;
  useLayoutEffect(() => {
    navigation.refresh();
  }, [isDisabled]);

  // A text, because a new list each time would render again and again.
  const marks = useNavigationState(({ live, cursors }) => {
    const own = live.includes(scope.id) ? cursors[scope.id] : undefined;
    return own
      ? (['shared', ...LOCAL_PLAYER_SLOTS] as const).filter((key) => own[key] === id).join()
      : '';
  });

  return {
    id,
    isFocused: marks !== '',
    focusedBy: LOCAL_PLAYER_SLOTS.filter((slot) => marks.includes(String(slot))),
    ref,
    props: {
      'data-focus-id': id,
      'data-focused': marks === '' ? undefined : true,
      tabIndex: isDisabled ? -1 : 0,
      onClick: () => {
        navigation.click(scope.id, id);
      },
      onKeyDown: (event) => {
        // Browsers turn Enter and Space into a click on real buttons only.
        if (event.currentTarget instanceof HTMLButtonElement || event.repeat) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        navigation.click(scope.id, id);
      },
    },
  };
}
