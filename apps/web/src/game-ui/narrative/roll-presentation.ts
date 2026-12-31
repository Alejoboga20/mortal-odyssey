import { useCallback, useEffect, useState } from 'react';

import { presentationDuration } from '../../settings/motion.ts';

/**
 * `ready`: nothing was thrown yet. `rolling`: the result exists, but is not shown. `revealed`: the die is
 * shown. `completed`: so is everything that follows from it.
 */
export type RollPhase = 'ready' | 'rolling' | 'revealed' | 'completed';

/** PROVISIONAL. The Art Direction Document suggests 600 to 1200 ms for dice. */
const ROLL_MS = 900;
const REVEAL_MS = 500;

/**
 * Leads through the phases of showing a result that the game has already decided. It only takes time:
 * less with faster animations, none with reduced motion. `skip` ends it at once.
 */
export function useRollPresentation() {
  const [phase, setPhase] = useState<RollPhase>('ready');
  const start = useCallback(() => {
    setPhase(presentationDuration(ROLL_MS) === 0 ? 'completed' : 'rolling');
  }, []);
  const skip = useCallback(() => {
    setPhase('completed');
  }, []);
  const reset = useCallback(() => {
    setPhase('ready');
  }, []);

  useEffect(() => {
    if (phase !== 'rolling' && phase !== 'revealed') return;
    const timer = setTimeout(
      () => {
        setPhase(phase === 'rolling' ? 'revealed' : 'completed');
      },
      presentationDuration(phase === 'rolling' ? ROLL_MS : REVEAL_MS),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [phase]);

  return { phase, start, skip, reset };
}
