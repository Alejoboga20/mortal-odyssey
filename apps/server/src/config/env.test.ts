import { describe, expect, it } from 'vitest';

import { validateEnv } from './env.js';

const DATABASE_URL = 'postgresql://user:hunter2@localhost:5433/app';

describe('validateEnv', () => {
  it('applies safe defaults', () => {
    expect(validateEnv({ DATABASE_URL })).toEqual({
      NODE_ENV: 'development',
      SERVER_HOST: '127.0.0.1',
      SERVER_PORT: 3000,
      CORS_ORIGINS: [],
      DATABASE_URL,
    });
  });

  it('parses ports and origin lists', () => {
    const env = validateEnv({
      DATABASE_URL,
      SERVER_PORT: '4000',
      CORS_ORIGINS: 'http://a.test:5173, https://b.test',
    });
    expect(env.SERVER_PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toEqual(['http://a.test:5173', 'https://b.test']);
  });

  it('names the missing variable and where to set it', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL: is required[\s\S]*\.env\.example/);
  });

  it('rejects wildcard and non-origin CORS entries', () => {
    expect(() => validateEnv({ DATABASE_URL, CORS_ORIGINS: '*' })).toThrow('CORS_ORIGINS');
    expect(() => validateEnv({ DATABASE_URL, CORS_ORIGINS: 'http://a.test/' })).toThrow(
      'CORS_ORIGINS',
    );
  });

  it('does not leak received values', () => {
    expect(() => validateEnv({ DATABASE_URL: 'mysql://user:hunter2@localhost/app' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('hunter2') as string }),
    );
  });
});
