import 'reflect-metadata';

import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';
import type { Env } from './config/env.js';
import { configureApp } from './configure-app.js';

const app = await NestFactory.create(AppModule, {
  // Readable output in development, one JSON object per line in production.
  logger: new ConsoleLogger({ json: process.env['NODE_ENV'] === 'production' }),
});
configureApp(app);
app.enableShutdownHooks();

const config = app.get<ConfigService<Env, true>>(ConfigService);
await app.listen(
  config.get('SERVER_PORT', { infer: true }),
  config.get('SERVER_HOST', { infer: true }),
);
