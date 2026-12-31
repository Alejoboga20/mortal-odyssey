import { useInputState } from '../../hooks/use-input.ts';
import type { ScopeOwner } from '../navigation/navigation-system.ts';
import { useNavigationState } from '../navigation/use-navigation.ts';
import type { HintDevice } from './hint-controls.ts';

const CONTROLLER: HintDevice = { kind: 'gamepad', gamepadFamily: 'xbox' };

/**
 * The device whose controls to show. When only one player may act it is theirs, whatever the others
 * touch. Otherwise it is the one used last. It changes with presses only, so a drifting stick or a moved
 * mouse has no effect. Before any press, a controller, as the game is made for them.
 */
export function useHintDevice(owner: ScopeOwner = 'anyone'): HintDevice {
  const lastDevice = useNavigationState((state) => state.lastDevice);
  return useInputState(({ devices, assignments }) => {
    const only = owner !== 'anyone' && owner.length === 1 ? owner[0] : undefined;
    const own = only === undefined ? undefined : assignments[only]?.deviceId;
    return (
      devices.find(({ id }) => id === own) ??
      devices.find(({ id }) => id === lastDevice) ??
      CONTROLLER
    );
  });
}
