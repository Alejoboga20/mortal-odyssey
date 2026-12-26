import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from './generated/prisma/client.js';

/** Bounds how long callers wait when PostgreSQL is unreachable or unresponsive. */
const CONNECTION_TIMEOUT_MS = 3_000;
const QUERY_TIMEOUT_MS = 10_000;

/** Creates a client that connects on first use. Callers own it and must `$disconnect()` it. */
export function createPrismaClient(connectionString: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
  });
  return new PrismaClient({ adapter });
}

/** Runs a trivial query. Rejects when the database cannot answer it. */
export async function checkDatabaseConnection(client: PrismaClient): Promise<void> {
  await client.$queryRaw`SELECT 1`;
}
