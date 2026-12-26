import { SYSTEM_PING, SYSTEM_PONG } from '@mortal-odyssey/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSocket } from '../test/fake-socket.ts';
import { connectRealtime, measureLatency } from './realtime.ts';

describe('connectRealtime', () => {
  it('follows the connection through a drop and a reconnection', () => {
    const { socket, receive } = createFakeSocket();
    const onStatusChange = vi.fn();
    const stop = connectRealtime(socket, onStatusChange);

    receive('connect');
    receive('disconnect', 'transport close');
    receive('connect');
    stop();

    expect(onStatusChange.mock.calls.flat()).toEqual([
      'connecting',
      'connected',
      'reconnecting',
      'connected',
      'disconnected',
    ]);
    expect(socket.disconnect).toHaveBeenCalledOnce();
  });

  it('reconnects explicitly after a server-initiated disconnect', () => {
    const { socket, receive } = createFakeSocket();
    connectRealtime(socket, vi.fn());
    receive('disconnect', 'io server disconnect');
    expect(socket.connect).toHaveBeenCalledTimes(2);
  });
});

describe('measureLatency', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ignores pongs that answer another ping', async () => {
    const { socket, receive } = createFakeSocket();
    receive('connect');
    const latency = measureLatency(socket, 1_000);
    const [, ping] = vi.mocked(socket.emit).mock.calls[0] as unknown as [string, { id: string }];
    expect(socket.emit).toHaveBeenCalledWith(SYSTEM_PING, ping);

    const serverTime = new Date().toISOString();
    vi.advanceTimersByTime(10);
    receive(SYSTEM_PONG, { id: 'other', serverTime });
    vi.advanceTimersByTime(20);
    receive(SYSTEM_PONG, { id: ping.id, serverTime });

    await expect(latency).resolves.toBe(30);
  });

  it('rejects when no pong arrives', async () => {
    const { socket, receive } = createFakeSocket();
    receive('connect');
    const latency = measureLatency(socket, 1_000);
    vi.advanceTimersByTime(1_000);
    await expect(latency).rejects.toThrow('No pong');
  });

  it('rejects while disconnected', async () => {
    await expect(measureLatency(createFakeSocket().socket)).rejects.toThrow('Not connected');
  });
});
