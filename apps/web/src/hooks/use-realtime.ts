import { useEffect, useState } from 'react';

import {
  connectRealtime,
  createRealtimeSocket,
  type RealtimeSocket,
} from '../services/realtime.ts';
import { useConnectionStore } from '../stores/connection-store.ts';

/** Keeps a socket connected while mounted and mirrors its status in the connection store. */
export function useRealtime(): RealtimeSocket {
  const [socket] = useState(createRealtimeSocket);
  const setStatus = useConnectionStore((state) => state.setStatus);

  useEffect(() => connectRealtime(socket, setStatus), [socket, setStatus]);

  return socket;
}
