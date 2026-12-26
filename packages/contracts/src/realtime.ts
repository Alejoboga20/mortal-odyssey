import { z } from 'zod';

/** Socket.IO event names, formatted as `<area>:<event>`. */
export const SYSTEM_PING = 'system:ping';
export const SYSTEM_PONG = 'system:pong';

export const systemPingSchema = z.object({
  /** Chosen by the client and echoed back, to match a pong to its ping. */
  id: z.string().min(1).max(64),
});
export type SystemPing = z.infer<typeof systemPingSchema>;

export const systemPongSchema = z.object({
  id: z.string(),
  serverTime: z.iso.datetime(),
});
export type SystemPong = z.infer<typeof systemPongSchema>;

export interface ClientToServerEvents {
  [SYSTEM_PING]: (payload: SystemPing) => void;
}

export interface ServerToClientEvents {
  [SYSTEM_PONG]: (payload: SystemPong) => void;
}
