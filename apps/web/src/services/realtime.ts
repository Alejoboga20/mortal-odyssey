import {
  type ClientToServerEvents,
  type ServerToClientEvents,
  SYSTEM_PING,
  SYSTEM_PONG,
  systemPongSchema,
} from '@mortal-odyssey/contracts';
import { io, type Socket } from 'socket.io-client';

export type RealtimeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

/** Creates a socket for the page's own origin, unless VITE_SOCKET_URL says otherwise. */
export function createRealtimeSocket(): RealtimeSocket {
  const options = { autoConnect: false };
  const url = import.meta.env.VITE_SOCKET_URL;
  return url ? io(url, options) : io(options);
}

/** Connects and reports status changes until the returned function is called. */
export function connectRealtime(
  socket: RealtimeSocket,
  onStatusChange: (status: RealtimeStatus) => void,
): () => void {
  const handleConnect = () => {
    onStatusChange('connected');
  };
  const handleConnectError = () => {
    onStatusChange(socket.active ? 'reconnecting' : 'disconnected');
  };
  const handleDisconnect = (reason: Socket.DisconnectReason) => {
    onStatusChange('reconnecting');
    // Socket.IO retries by itself, except when the server closed the socket on purpose.
    if (reason === 'io server disconnect') socket.connect();
  };

  socket.on('connect', handleConnect);
  socket.on('connect_error', handleConnectError);
  socket.on('disconnect', handleDisconnect);
  onStatusChange('connecting');
  socket.connect();

  return () => {
    socket.off('connect', handleConnect);
    socket.off('connect_error', handleConnectError);
    socket.off('disconnect', handleDisconnect);
    socket.disconnect();
    onStatusChange('disconnected');
  };
}

let nextPingId = 1;

/** Sends a ping and resolves with the round-trip time in milliseconds. */
export function measureLatency(socket: RealtimeSocket, timeoutMs = 5_000): Promise<number> {
  return new Promise((resolve, reject) => {
    if (!socket.connected) {
      reject(new Error('Not connected'));
      return;
    }

    // Not crypto.randomUUID(): it is missing on plain-HTTP origins such as a homelab hostname.
    const id = String(nextPingId++);
    const startedAt = performance.now();

    const handlePong = (payload: unknown) => {
      const pong = systemPongSchema.safeParse(payload);
      if (!pong.success || pong.data.id !== id) return;
      stop();
      resolve(performance.now() - startedAt);
    };
    const stop = () => {
      clearTimeout(timer);
      socket.off(SYSTEM_PONG, handlePong);
    };
    const timer = setTimeout(() => {
      stop();
      reject(new Error('No pong received in time'));
    }, timeoutMs);

    socket.on(SYSTEM_PONG, handlePong);
    socket.emit(SYSTEM_PING, { id });
  });
}
