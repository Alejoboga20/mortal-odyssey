import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { validateEnv } from './config/env.js';
import { ENV_FILE_PATH } from './config/env-file.js';
import { HealthModule } from './modules/health/health.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ENV_FILE_PATH, validate: validateEnv }),
    HealthModule,
    RealtimeModule,
  ],
})
export class AppModule {}
