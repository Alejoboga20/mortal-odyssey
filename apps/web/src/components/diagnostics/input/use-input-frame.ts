import { useEffect, useEffectEvent } from 'react';

import { inputSystem } from '../../../input/index.ts';

/** Runs after every input update. Write to the DOM through refs in it: do not set state. */
export function useInputFrame(callback: () => void): void {
  const onUpdate = useEffectEvent(callback);
  useEffect(
    () =>
      inputSystem.onUpdate(() => {
        onUpdate();
      }),
    [],
  );
}
