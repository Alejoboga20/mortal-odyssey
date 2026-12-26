import { describe, expect, it } from 'vitest';

import {
  apiErrorSchema,
  livenessResponseSchema,
  readinessResponseSchema,
  systemPingSchema,
  systemPongSchema,
} from '../src/index.js';

const timestamp = '2026-01-01T00:00:00.000Z';

describe('health contracts', () => {
  it('accepts a liveness response', () => {
    expect(livenessResponseSchema.safeParse({ status: 'ok', timestamp }).success).toBe(true);
  });

  it('accepts ready and not-ready responses', () => {
    for (const [status, database] of [
      ['ready', 'up'],
      ['not_ready', 'down'],
    ]) {
      const body = { status, timestamp, dependencies: { database } };
      expect(readinessResponseSchema.safeParse(body).success).toBe(true);
    }
  });

  it('rejects an unknown dependency status', () => {
    const body = { status: 'ready', timestamp, dependencies: { database: 'maybe' } };
    expect(readinessResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe('error contract', () => {
  it('rejects a success status code', () => {
    const body = { statusCode: 200, message: 'OK', path: '/', timestamp };
    expect(apiErrorSchema.safeParse(body).success).toBe(false);
  });
});

describe('realtime contracts', () => {
  it('accepts valid ping and pong payloads', () => {
    expect(systemPingSchema.safeParse({ id: '1' }).success).toBe(true);
    expect(systemPongSchema.safeParse({ id: '1', serverTime: timestamp }).success).toBe(true);
  });

  it.each([undefined, {}, { id: '' }, { id: 'x'.repeat(65) }, { id: 1 }])(
    'rejects invalid ping payload %j',
    (payload) => {
      expect(systemPingSchema.safeParse(payload).success).toBe(false);
    },
  );
});
