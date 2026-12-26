import type { DependencyStatus } from '@mortal-odyssey/contracts';
import { useEffect, useState } from 'react';

import { fetchLiveness, fetchReadiness } from '../services/health-api.ts';

export interface Health {
  backend: 'checking' | 'up' | 'down';
  database: 'checking' | 'unknown' | DependencyStatus;
}

const POLL_INTERVAL_MS = 5_000;

async function checkHealth(signal: AbortSignal): Promise<Health> {
  try {
    await fetchLiveness(signal);
  } catch {
    return { backend: 'down', database: 'unknown' };
  }
  try {
    const { dependencies } = await fetchReadiness(signal);
    return { backend: 'up', database: dependencies.database };
  } catch {
    return { backend: 'up', database: 'unknown' };
  }
}

/** Polls the backend health endpoints while mounted. */
export function useHealth(): Health {
  const [health, setHealth] = useState<Health>({ backend: 'checking', database: 'checking' });

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      const result = await checkHealth(controller.signal);
      if (controller.signal.aborted) return;
      setHealth(result);
      timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    };
    void poll();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  return health;
}
