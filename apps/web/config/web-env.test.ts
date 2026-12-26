import { describe, expect, it } from 'vitest';

import { parseWebEnv } from './web-env.ts';

describe('parseWebEnv', () => {
  it('stays on loopback unless configured otherwise', () => {
    expect(parseWebEnv({})).toEqual({
      host: '127.0.0.1',
      port: 5173,
      allowedHosts: [],
      backendUrl: 'http://127.0.0.1:3000',
    });
  });

  it('parses allowed hosts and proxies a wildcard backend through loopback', () => {
    const env = parseWebEnv({ WEB_ALLOWED_HOSTS: 'homelab, h.example.ts.net', SERVER_HOST: '::' });
    expect(env.allowedHosts).toEqual(['homelab', 'h.example.ts.net']);
    expect(env.backendUrl).toBe('http://127.0.0.1:3000');
  });

  it('names the invalid variable', () => {
    expect(() => parseWebEnv({ WEB_PORT: 'abc' })).toThrow('WEB_PORT');
  });
});
