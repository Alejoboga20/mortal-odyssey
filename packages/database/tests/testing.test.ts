import { describe, expect, it } from 'vitest';

import { resolveTestDatabaseUrl } from '../src/testing.js';

const development = 'postgresql://user:secret@localhost:5433/app';

describe('resolveTestDatabaseUrl', () => {
  it('derives an isolated database from DATABASE_URL', () => {
    expect(resolveTestDatabaseUrl({ DATABASE_URL: development })).toBe(`${development}_test`);
  });

  it('prefers TEST_DATABASE_URL', () => {
    const url = 'postgresql://user:secret@localhost:5433/other_test';
    expect(resolveTestDatabaseUrl({ DATABASE_URL: development, TEST_DATABASE_URL: url })).toBe(url);
  });

  it('refuses a database that is not marked as a test database', () => {
    expect(() => resolveTestDatabaseUrl({ TEST_DATABASE_URL: development })).toThrow('_test');
  });

  it('explains what to do when nothing is configured', () => {
    expect(() => resolveTestDatabaseUrl({})).toThrow('DATABASE_URL');
  });
});
