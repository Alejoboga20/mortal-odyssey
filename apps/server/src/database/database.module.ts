import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPrismaClient } from '@mortal-odyssey/database';

import type { Env } from '../config/env.js';
import { DatabaseService, PRISMA_CLIENT } from './database.service.js';

@Module({
  providers: [
    {
      provide: PRISMA_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        createPrismaClient(config.get('DATABASE_URL', { infer: true })),
    },
    DatabaseService,
  ],
  exports: [DatabaseService],
})
export class DatabaseModule {}
