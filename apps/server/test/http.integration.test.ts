import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  livenessResponseSchema,
  readinessResponseSchema,
} from '@mortal-odyssey/contracts';
import { createPrismaClient } from '@mortal-odyssey/database';
import { GAME_CONTENT_PACKAGE } from '@mortal-odyssey/game-content';
import { GAME_CORE_PACKAGE } from '@mortal-odyssey/game-core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DatabaseService } from '../src/database/database.service.js';
import { createTestApp } from './create-test-app.js';

describe('HTTP API', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    app = await createTestApp();
    await app.init();
    server = app.getHttpServer() as Server;
  });
  afterAll(async () => {
    await app.close();
  });

  it('reports liveness', async () => {
    const response = await request(server).get('/api/health').expect(200);
    expect(livenessResponseSchema.parse(response.body).status).toBe('ok');
  });

  it('reports readiness when PostgreSQL is available', async () => {
    const response = await request(server).get('/api/health/ready').expect(200);
    expect(readinessResponseSchema.parse(response.body)).toMatchObject({
      status: 'ready',
      dependencies: { database: 'up' },
    });
  });

  it('uses the isolated test database', async () => {
    const [row] = await app.get(DatabaseService).client.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(row?.name).toMatch(/_test$/);
  });

  it('answers unknown routes with the shared error contract', async () => {
    const response = await request(server).get('/api/unknown').expect(404);
    expect(apiErrorSchema.parse(response.body).path).toBe('/api/unknown');
  });

  it('answers malformed JSON with a client error', async () => {
    const response = await request(server)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400);
    expect(apiErrorSchema.parse(response.body).statusCode).toBe(400);
  });

  it('only allows configured CORS origins', async () => {
    const allowed = await request(server).get('/api/health').set('Origin', 'http://allowed.test');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://allowed.test');

    const denied = await request(server).get('/api/health').set('Origin', 'http://evil.test');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('resolves the shared game packages', () => {
    expect(GAME_CORE_PACKAGE).toBe('@mortal-odyssey/game-core');
    expect(GAME_CONTENT_PACKAGE).toBe('@mortal-odyssey/game-content');
  });
});

describe('HTTP API without PostgreSQL', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    // Nothing listens on port 1, so connections are refused.
    app = await createTestApp(createPrismaClient('postgresql://user:hunter2@127.0.0.1:1/none'));
    await app.init();
    server = app.getHttpServer() as Server;
  });
  afterAll(async () => {
    await app.close();
  });

  it('stays alive', async () => {
    await request(server).get('/api/health').expect(200);
  });

  it('reports 503 without leaking connection details', async () => {
    const response = await request(server).get('/api/health/ready').expect(503);
    expect(readinessResponseSchema.parse(response.body)).toMatchObject({
      status: 'not_ready',
      dependencies: { database: 'down' },
    });
    expect(response.text).not.toMatch(/hunter2|127\.0\.0\.1|stack/);
  });
});
