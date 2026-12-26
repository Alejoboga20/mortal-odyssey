import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { checkDatabaseConnection, type PrismaClient } from '@mortal-odyssey/database';

export const PRISMA_CLIENT = Symbol('PRISMA_CLIENT');

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);

  constructor(@Inject(PRISMA_CLIENT) readonly client: PrismaClient) {}

  async isAvailable(): Promise<boolean> {
    try {
      await checkDatabaseConnection(this.client);
      return true;
    } catch (error) {
      // The error's name and code are enough to diagnose; its message may contain the host.
      const { name, code } = error as { name?: string; code?: string };
      this.logger.warn(`Database check failed: ${name ?? 'Error'} ${code ?? ''}`.trim());
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
