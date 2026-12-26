import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { LivenessResponse, ReadinessResponse } from '@mortal-odyssey/contracts';
import type { Response } from 'express';

import { DatabaseService } from '../../database/database.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  getLiveness(): LivenessResponse {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Get('ready')
  async getReadiness(@Res({ passthrough: true }) response: Response): Promise<ReadinessResponse> {
    const databaseUp = await this.database.isAvailable();
    response.status(databaseUp ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return {
      status: databaseUp ? 'ready' : 'not_ready',
      timestamp: new Date().toISOString(),
      dependencies: { database: databaseUp ? 'up' : 'down' },
    };
  }
}
