import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@mortal-odyssey/database';

import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PRISMA_CLIENT } from '../src/database/database.service.js';

/** Builds the real application, optionally with another database client. */
export async function createTestApp(prisma?: PrismaClient): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (prisma) builder.overrideProvider(PRISMA_CLIENT).useValue(prisma);

  const module = await builder.compile();
  const app = module.createNestApplication({ logger: false });
  configureApp(app);
  return app;
}
