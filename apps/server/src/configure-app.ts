import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ApiExceptionFilter } from './common/api-exception.filter.js';
import type { Env } from './config/env.js';
import { SocketIoAdapter } from './realtime/socket-io.adapter.js';

/** HTTP and WebSocket configuration shared by `main.ts` and the integration tests. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const allowedOrigins = config.get('CORS_ORIGINS', { infer: true });

  app.setGlobalPrefix('api');
  app.enableCors({ origin: allowedOrigins });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useWebSocketAdapter(new SocketIoAdapter(app, allowedOrigins));
}
