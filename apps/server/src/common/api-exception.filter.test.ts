import { type ArgumentsHost, Logger, NotFoundException } from '@nestjs/common';
import { apiErrorSchema } from '@mortal-odyssey/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiExceptionFilter } from './api-exception.filter.js';

function handle(exception: unknown) {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ originalUrl: '/api/example?token=secret' }),
      getResponse: () => ({ headersSent: false, status }),
    }),
  } as unknown as ArgumentsHost;
  new ApiExceptionFilter().catch(exception, host);
  return apiErrorSchema.parse(json.mock.calls[0]?.[0]);
}

describe('ApiExceptionFilter', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes HTTP exceptions through', () => {
    expect(handle(new NotFoundException('Nope'))).toMatchObject({
      statusCode: 404,
      message: 'Nope',
      path: '/api/example',
    });
  });

  it('hides the details of unexpected errors but logs them', () => {
    const body = handle(new Error('password=hunter2'));
    expect(body).toMatchObject({ statusCode: 500, message: 'Internal server error' });
    expect(Logger.prototype.error).toHaveBeenCalledOnce();
  });
});
