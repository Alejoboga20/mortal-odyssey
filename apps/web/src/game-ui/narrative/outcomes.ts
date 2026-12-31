import type { CheckOutcome } from '@mortal-odyssey/game-core';

import type { IconName } from '../icons/Icon.tsx';

export const OUTCOMES: Record<CheckOutcome, { label: string; icon: IconName; color: string }> = {
  'critical-success': {
    label: 'Critical success',
    icon: 'divine',
    color: 'text-divine-text border-divine',
  },
  success: { label: 'Success', icon: 'check', color: 'text-success-text border-success' },
  'partial-success': {
    label: 'Partial success',
    icon: 'equal',
    color: 'text-accent-text border-bronze',
  },
  failure: { label: 'Failure', icon: 'cross', color: 'text-danger-text border-danger' },
  'critical-failure': {
    label: 'Critical failure',
    icon: 'warning',
    color: 'text-health-text border-health',
  },
};
