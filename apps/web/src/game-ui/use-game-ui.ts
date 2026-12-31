import { useEffect } from 'react';

import { startInterfaceSounds } from '../audio/interface-sounds.ts';
import { startMotionSettings } from '../settings/motion.ts';
import { useNavigationSystem } from './navigation/use-navigation.ts';

/** Everything the game's interface needs for the whole session. For the application shell only. */
export function useGameUi(): void {
  useNavigationSystem();
  useEffect(() => startMotionSettings(), []);
  useEffect(() => startInterfaceSounds(), []);
}
