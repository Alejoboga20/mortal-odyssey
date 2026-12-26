import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiError } from '@mortal-odyssey/contracts';
import type { Request, Response } from 'express';

/** Turns every REST failure into an `ApiError`, hiding details of unexpected ones. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    // Not `request.path`, which lacks the prefix the router is mounted on.
    const path = http.getRequest<Request>().originalUrl.split('?')[0] ?? '';

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      message = exception.message;
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : exception);
    }

    if (response.headersSent) {
      response.end();
      return;
    }
    const body: ApiError = { statusCode, message, path, timestamp: new Date().toISOString() };
    response.status(statusCode).json(body);
  }
}
