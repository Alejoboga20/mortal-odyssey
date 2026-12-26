import type { AddressInfo } from 'node:net';
import { once } from 'node:events';

import type { INestApplication } from '@nestjs/common';
import {
  type ClientToServerEvents,
  type ServerToClientEvents,
  SYSTEM_PING,
  SYSTEM_PONG,
  systemPongSchema,
} from '@mortal-odyssey/contracts';
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp } from './create-test-app.js';

async function listen(port = 0) {
  const app = await createTestApp();
  await app.listen(port, '127.0.0.1');
  const address = (app.getHttpServer() as { address(): AddressInfo }).address();
  return { app, port: address.port };
}

describe('Socket.IO gateway', () => {
  let app: INestApplication;
  let port: number;
  let socket: Socket<ServerToClientEvents, ClientToServerEvents>;

  beforeEach(async () => {
    ({ app, port } = await listen());
    socket = io(`http://127.0.0.1:${port}`, { reconnectionDelay: 50, reconnectionDelayMax: 100 });
    await once(socket as never, 'connect');
  });
  afterEach(async () => {
    socket.disconnect();
    await app.close();
  });

  it('answers system:ping with system:pong', async () => {
    const pong = once(socket as never, SYSTEM_PONG);
    socket.emit(SYSTEM_PING, { id: 'abc' });
    expect(systemPongSchema.parse((await pong)[0]).id).toBe('abc');
  });

  it('rejects an invalid payload without dropping the connection', async () => {
    const exception = once(socket as never, 'exception');
    socket.emit(SYSTEM_PING, { id: '' });
    expect((await exception)[0]).toMatchObject({ message: 'Invalid system:ping payload' });
    expect(socket.connected).toBe(true);
  });

  it('notifies clients on shutdown and lets them reconnect', async () => {
    const disconnected = once(socket as never, 'disconnect');
    await app.close();
    await disconnected;
    expect(socket.connected).toBe(false);

    const reconnected = once(socket as never, 'connect');
    ({ app } = await listen(port));
    await reconnected;

    const pong = once(socket as never, SYSTEM_PONG);
    socket.emit(SYSTEM_PING, { id: 'after' });
    expect(systemPongSchema.parse((await pong)[0]).id).toBe('after');
  });
});
