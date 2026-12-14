import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const logQueries = process.env.PRISMA_LOG_QUERIES === 'true';

    super({
      log: logQueries
        ? [{ emit: 'event', level: 'query' }, 'warn', 'error']
        : ['warn', 'error'],
    });

    if (logQueries) {
      // $on is not typed when the log config is a runtime value.
      (this as unknown as {
        $on: (event: 'query', callback: (event: Prisma.QueryEvent) => void) => void;
      }).$on('query', (event) => {
        this.logger.debug(`[${event.duration}ms] ${event.query}`);
      });
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.logger.log('Закриваю зʼєднання з базою…');
    await this.$disconnect();
  }

  async transactionWithRetry<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options: { maxAttempts?: number; isolationLevel?: Prisma.TransactionIsolationLevel } = {},
  ): Promise<T> {
    const maxAttempts = options.maxAttempts ?? 3;
    // Serialization failure and deadlock.
    const retryableCodes = new Set(['40001', '40P01']);

    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await this.$transaction(fn, {
          isolationLevel: options.isolationLevel,
          maxWait: 5_000,
          timeout: 10_000,
        });
      } catch (error) {
        lastError = error;

        const code =
          error instanceof Prisma.PrismaClientKnownRequestError
            ? (error.meta?.['code'] as string | undefined) ?? error.code
            : undefined;

        if (!code || !retryableCodes.has(code) || attempt === maxAttempts) {
          throw error;
        }

        const backoffMs = 2 ** attempt * 10 + Math.random() * 20;
        this.logger.warn(
          `Конфлікт транзакції (${code}), спроба ${attempt}/${maxAttempts}, чекаю ${Math.round(backoffMs)}мс`,
        );
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    throw lastError;
  }
}
