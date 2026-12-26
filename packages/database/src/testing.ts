import { checkDatabaseConnection, createPrismaClient } from './client.js';

const TEST_SUFFIX = '_test';

/**
 * Returns the URL of the isolated test database: `TEST_DATABASE_URL` when set,
 * otherwise `DATABASE_URL` with `_test` appended to the database name.
 *
 * Refuses names without that suffix, so tests never touch development data.
 */
export function resolveTestDatabaseUrl(env: Record<string, string | undefined>): string {
  const explicit = env['TEST_DATABASE_URL'];
  const source = explicit || env['DATABASE_URL'];
  if (!source) {
    throw new Error('Set DATABASE_URL or TEST_DATABASE_URL (run "pnpm setup" to create .env).');
  }

  const url = new URL(source);
  if (!explicit && !url.pathname.endsWith(TEST_SUFFIX)) url.pathname += TEST_SUFFIX;
  if (!url.pathname.endsWith(TEST_SUFFIX)) {
    throw new Error(`The test database name must end in "${TEST_SUFFIX}".`);
  }
  return url.toString();
}

/** Creates the database named in `testUrl` if it does not exist. */
export async function ensureDatabaseExists(testUrl: string): Promise<void> {
  const name = decodeURIComponent(new URL(testUrl).pathname.slice(1));
  const maintenanceUrl = new URL(testUrl);
  maintenanceUrl.pathname = '/postgres';

  const client = createPrismaClient(maintenanceUrl.toString());
  try {
    await checkDatabaseConnection(client);
    const existing = await client.$queryRaw<unknown[]>`
      SELECT 1 FROM pg_database WHERE datname = ${name}`;
    if (existing.length === 0) {
      // Identifiers cannot be bound as parameters, so quote the name instead.
      await client.$executeRawUnsafe(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
    }
  } finally {
    await client.$disconnect();
  }
}
