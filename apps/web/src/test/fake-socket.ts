import { vi } from 'vitest';

import type { RealtimeSocket } from '../services/realtime.ts';

type Listener = (...args: unknown[]) => void;

/** In-memory socket. `receive` simulates an event arriving from the server. */
export function createFakeSocket() {
  const listeners = new Map<string, Set<Listener>>();
  const fake = {
    connected: false,
    active: true,
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    on: (event: string, listener: Listener) => {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    off: (event: string, listener: Listener) => {
      listeners.get(event)?.delete(listener);
    },
  };

  const receive = (event: string, ...args: unknown[]) => {
    if (event === 'connect') fake.connected = true;
    if (event === 'disconnect') fake.connected = false;
    for (const listener of [...(listeners.get(event) ?? [])]) listener(...args);
  };

  return { socket: fake as unknown as RealtimeSocket, receive };
}
