import { create } from 'zustand';

import type { RealtimeStatus } from '../services/realtime.ts';

interface ConnectionState {
  status: RealtimeStatus;
  setStatus: (status: RealtimeStatus) => void;
}

/** State of the application's WebSocket connection. */
export const useConnectionStore = create<ConnectionState>()((set) => ({
  status: 'disconnected',
  setStatus: (status) => {
    set({ status });
  },
}));
